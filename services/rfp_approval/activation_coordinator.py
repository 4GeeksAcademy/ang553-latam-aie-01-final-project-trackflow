"""Durable orchestration of explicitly authorized RFP activation."""

import json

from datetime import datetime, timezone
from uuid import UUID, NAMESPACE_URL, uuid5

from sqlalchemy import text

from services.api.auth_security import _find_user_by_id

from services.rfp_approval.identity import ResolvedIdentity

from services.rfp_approval.authorization import (
    AuthorizationDenied,
    AuthorizationReference,
    AuthorizationTarget,
    resolve_effective_authorization,
)

from services.rfp_approval.run_coordinator import (
    initialize_approval_run_from_handoff,
)

from services.rfp_approval.assessment_coordinator import (
    assess_and_release_initial_revisions,
)

from services.rfp_approval.store import ApprovalStoreError


def delegated_identity(row):
    user = _find_user_by_id(row["trackflow_user_id"])

    if (
        user is None
        or not user.is_active
        or user.role.value != row["general_role"]
        or row["general_role"] != "manager"
    ):
        raise AuthorizationDenied("delegated_manager_inactive")

    return ResolvedIdentity._from_persisted_binding(
        environment=row["environment"],
        auth_source=row["auth_source"],
        issuer=row["issuer"],
        subject=row["subject"],
        trackflow_user_id=row["trackflow_user_id"],
        general_role=row["general_role"],
        principal_id=UUID(str(row["principal_id"])),
        binding_id=UUID(str(row["binding_id"])),
        responsible_code=row["responsible_code"],
        synthetic=bool(row["synthetic"]),
    )


def prepare_next_activation(session, *, environment):
    if environment not in {"qa", "production"}:
        raise ValueError("Invalid activation environment")

    row = session.execute(
        text("""
            SELECT a.*, r.status AS response_status
            FROM rfp_approval_activation_requests a
            JOIN rfp_response_runs r
              ON r.run_id = a.response_run_id
             AND r.ticket_id = a.ticket_id
            WHERE a.environment = :environment
              AND a.status = 'bound'
              AND a.activation_phase = 'pending'
              AND r.status IN (
                  'ready_for_part3',
                  'needs_human_review',
                  'technical_failure'
              )
            ORDER BY a.authorized_at
            LIMIT 1
            FOR UPDATE OF a SKIP LOCKED
        """),
        {"environment": environment},
    ).mappings().one_or_none()

    if row is None:
        return None

    row = dict(row)
    ticket_id = UUID(str(row["ticket_id"]))

    def block(reason):
        session.execute(
            text("""
                UPDATE rfp_approval_activation_requests
                SET activation_phase = 'blocked',
                    activation_detail = :reason
                WHERE ticket_id = CAST(:ticket_id AS uuid)
            """),
            {
                "ticket_id": str(ticket_id),
                "reason": reason,
            },
        )

        return "blocked"

    if row["response_status"] == "technical_failure":
        return block("response_technical_failure")

    try:
        with session.begin_nested():
            identity = delegated_identity(row)

            authorization = resolve_effective_authorization(
                session,
                identity=identity,
                target=AuthorizationTarget(
                    permission="manage_approval_run",
                    target_policy="run",
                ),
                reference=AuthorizationReference(
                    UUID(str(row["authorization_id"])),
                    row["authorization_version"],
                ),
                lock_rows=True,
            )

            initialized = initialize_approval_run_from_handoff(
                session,
                ticket_id=ticket_id,
                response_run_id=UUID(str(row["response_run_id"])),
                identity=identity,
                authorization=authorization,
                idempotency_key=UUID(str(row["idempotency_key"])),
                requested_at=datetime.now(timezone.utc),
                automate_proposal_materialization=True,
            )

            assessed = assess_and_release_initial_revisions(
                session,
                approval_run_id=initialized.approval_run_id,
                ticket_id=ticket_id,
                identity=identity,
                authorization=authorization,
                execution_id=uuid5(
                    NAMESPACE_URL,
                    f"trackflow:activation:{row['idempotency_key']}",
                ),
            )

            ready = [
                {
                    "department": getattr(department, "value", department),
                    "revision_id": str(revision_id),
                    "validation_bundle_id": str(bundle_id),
                }
                for department, revision_id, bundle_id
                in assessed.ready_revisions
            ]

            complete = (
                len(ready) == len(initialized.revisions)
                and not assessed.missing_input_codes
            )

            phase = "checkpoints_pending" if ready else "blocked"

            session.execute(
                text("""
                    UPDATE rfp_approval_activation_requests
                    SET activation_phase = :phase,
                        approval_run_id = CAST(:run_id AS uuid),
                        ready_revisions = CAST(:ready AS jsonb),
                        activation_detail = :detail
                    WHERE ticket_id = CAST(:ticket_id AS uuid)
                """),
                {
                    "phase": phase,
                    "run_id": str(initialized.approval_run_id),
                    "ready": json.dumps(ready),
                    "detail": None if complete else "assessment_incomplete",
                    "ticket_id": str(ticket_id),
                },
            )

            return phase

    except AuthorizationDenied as error:
        return block(error.code)

    except ApprovalStoreError as error:
        return block(error.code)
