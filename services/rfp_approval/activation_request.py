"""Explicit manager authorization for automatic RFP approval activation."""

import os
from uuid import uuid4

from sqlalchemy import text

from services.rfp_approval.authorization import (
    AuthorizationDenied,
    AuthorizationReference,
    AuthorizationTarget,
    resolve_effective_authorization,
)


def activation_enabled():
    return os.getenv(
        "TRACKFLOW_RFP_AUTO_ACTIVATION", "false"
    ).strip().lower() == "true"


class ActivationRequestConflict(RuntimeError):
    pass


def lock_ticket(session, ticket_id):
    return session.execute(
        text("""
            SELECT status
            FROM rfp_tickets
            WHERE ticket_id = CAST(:ticket_id AS uuid)
            FOR UPDATE
        """),
        {"ticket_id": str(ticket_id)},
    ).scalar_one_or_none()


def authorize_activation(
    session, *, ticket_id, identity, authorization
):
    if identity.general_role != "manager":
        raise AuthorizationDenied("manager_required")

    ticket_status = lock_ticket(session, ticket_id)

    if ticket_status is None:
        raise ActivationRequestConflict("ticket_not_found")

    effective = resolve_effective_authorization(
        session,
        identity=identity,
        target=AuthorizationTarget(
            permission="manage_approval_run",
            target_policy="run",
        ),
        reference=AuthorizationReference(
            authorization.authorization_id,
            authorization.authorization_version,
        ),
        lock_rows=True,
    )

    existing = session.execute(
        text("""
            SELECT *
            FROM rfp_approval_activation_requests
            WHERE ticket_id = CAST(:ticket_id AS uuid)
        """),
        {"ticket_id": str(ticket_id)},
    ).mappings().one_or_none()

    if existing is not None:
        matches = (
            str(existing["principal_id"]) == str(identity.principal_id)
            and str(existing["binding_id"]) == str(identity.binding_id)
            and str(existing["authorization_id"]) ==
                str(effective.authorization_id)
            and existing["authorization_version"] ==
                effective.authorization_version
            and existing["environment"] == identity.environment
            and existing["trackflow_user_id"] == identity.trackflow_user_id
            and existing["auth_source"] == identity.auth_source
            and existing["issuer"] == identity.issuer
            and existing["subject"] == identity.subject
            and existing["responsible_code"] == identity.responsible_code
            and existing["synthetic"] == identity.synthetic
            and existing["general_role"] == identity.general_role
        )

        if not matches:
            raise ActivationRequestConflict("delegation_mismatch")

        return {
            "ticket_id": str(ticket_id),
            "status": existing["status"],
        }

    if ticket_status != "analisis_completo":
        raise ActivationRequestConflict("ticket_not_eligible")

    response_exists = session.execute(
        text("""
            SELECT EXISTS (
                SELECT 1 FROM rfp_response_runs
                WHERE ticket_id = CAST(:ticket_id AS uuid)
            )
        """),
        {"ticket_id": str(ticket_id)},
    ).scalar_one()

    if response_exists:
        raise ActivationRequestConflict("response_already_exists")

    session.execute(
        text("""
            INSERT INTO rfp_approval_activation_requests (
                ticket_id, idempotency_key, environment,
                principal_id, binding_id, authorization_id,
                authorization_version, general_role,
                trackflow_user_id, auth_source, issuer,
                subject, responsible_code, synthetic
            ) VALUES (
                CAST(:ticket_id AS uuid),
                CAST(:idempotency_key AS uuid),
                :environment,
                CAST(:principal_id AS uuid),
                CAST(:binding_id AS uuid),
                CAST(:authorization_id AS uuid),
                :authorization_version,
                :general_role,
                :trackflow_user_id,
                :auth_source,
                :issuer,
                :subject,
                :responsible_code,
                :synthetic
            )
        """),
        {
            "ticket_id": str(ticket_id),
            "idempotency_key": str(uuid4()),
            "environment": identity.environment,
            "principal_id": str(identity.principal_id),
            "binding_id": str(identity.binding_id),
            "authorization_id": str(effective.authorization_id),
            "authorization_version": effective.authorization_version,
            "general_role": identity.general_role,
            "trackflow_user_id": identity.trackflow_user_id,
            "auth_source": identity.auth_source,
            "issuer": identity.issuer,
            "subject": identity.subject,
            "responsible_code": identity.responsible_code,
            "synthetic": identity.synthetic,
        },
    )

    return {
        "ticket_id": str(ticket_id),
        "status": "authorized",
    }


def bind_response_run(session, *, ticket_id, response_run_id):
    session.execute(
        text("""
            UPDATE rfp_approval_activation_requests
            SET response_run_id = CAST(:run_id AS uuid),
                status = 'bound'
            WHERE ticket_id = CAST(:ticket_id AS uuid)
              AND status = 'authorized'
              AND EXISTS (
                  SELECT 1
                  FROM rfp_response_runs
                  WHERE run_id = CAST(:run_id AS uuid)
                    AND ticket_id = CAST(:ticket_id AS uuid)
              )
        """),
        {
            "ticket_id": str(ticket_id),
            "run_id": str(response_run_id),
        },
    )
