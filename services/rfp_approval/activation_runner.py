"""Background execution and recovery of authorized RFP activation."""

import logging

from threading import Event, Thread
from uuid import UUID

from sqlalchemy import text

from pipelines.rfp_approval.hitl import (
    DepartmentId,
    DepartmentApprovalTarget,
)

from services.api.database import open_db_session

from services.rfp_approval.activation_coordinator import (
    prepare_next_activation,
    delegated_identity,
)

from services.rfp_approval.authorization import (
    AuthorizationDenied,
    AuthorizationReference,
    AuthorizationTarget,
    resolve_effective_authorization,
)

from services.rfp_approval.runtime import (
    open_approval_workflow,
)

logger = logging.getLogger(__name__)


def checkpoint_ready(snapshot, target):
    values = snapshot.values

    if not values:
        return False

    if values.get("target") != target.model_dump(mode="json"):
        return False

    if any(task.interrupts for task in snapshot.tasks):
        return True

    application = values.get("application") or {}

    return application.get("processing_status") == "applied"


def block_activation(session, row, reason):
    session.execute(
        text("""
            UPDATE rfp_approval_activation_requests
            SET activation_phase = 'blocked',
                activation_detail = :reason
            WHERE ticket_id = CAST(:ticket_id AS uuid)
        """),
        {
            "ticket_id": str(row["ticket_id"]),
            "reason": reason,
        },
    )

    return "blocked"


def start_pending_checkpoints(session, *, environment):
    row = session.execute(
        text("""
            SELECT *
            FROM rfp_approval_activation_requests
            WHERE environment = :environment
              AND status = 'bound'
              AND activation_phase = 'checkpoints_pending'
            ORDER BY authorized_at
            LIMIT 1
            FOR UPDATE SKIP LOCKED
        """),
        {"environment": environment},
    ).mappings().one_or_none()

    if row is None:
        return None

    try:
        identity = delegated_identity(row)

        resolve_effective_authorization(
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

    except AuthorizationDenied as error:
        return block_activation(session, row, error.code)

    ready = row["ready_revisions"]

    if not isinstance(ready, list) or not ready:
        raise RuntimeError("Invalid checkpoint activation record")

    with open_approval_workflow() as workflow:
        for item in ready:
            target = DepartmentApprovalTarget(
                approval_run_id=UUID(str(row["approval_run_id"])),
                ticket_id=UUID(str(row["ticket_id"])),
                revision_id=UUID(item["revision_id"]),
                department=DepartmentId(item["department"]),
            )

            snapshot = workflow.state(target.thread_id)

            if not snapshot.values:
                workflow.start(target)
                snapshot = workflow.state(target.thread_id)

            if not checkpoint_ready(snapshot, target):
                return block_activation(
                    session,
                    row,
                    "checkpoint_requires_recovery",
                )

    phase = (
        "blocked"
        if row["activation_detail"] == "assessment_incomplete"
        else "activated"
    )

    session.execute(
        text("""
            UPDATE rfp_approval_activation_requests
            SET activation_phase = :phase
            WHERE ticket_id = CAST(:ticket_id AS uuid)
        """),
        {
            "phase": phase,
            "ticket_id": str(row["ticket_id"]),
        },
    )

    return phase


def activation_tick(*, environment):
    operations = (
        prepare_next_activation,
        start_pending_checkpoints,
    )

    for operation in operations:
        try:
            with open_db_session() as session:
                result = operation(
                    session,
                    environment=environment,
                )
                session.commit()

                if result is not None:
                    logger.info(
                        "RFP activation: %s -> %s",
                        operation.__name__,
                        result,
                    )

        except Exception as error:
            logger.warning(
                "RFP activation retry: %s (%s)",
                operation.__name__,
                type(error).__name__,
            )


class ActivationRunner:
    def __init__(self, *, environment):
        if environment not in {"qa", "production"}:
            raise ValueError("Invalid activation environment")

        self.environment = environment
        self.stop_event = Event()

        self.thread = Thread(
            target=self._run,
            name="rfp-activation-runner",
            daemon=True,
        )

    def _run(self):
        while not self.stop_event.is_set():
            activation_tick(environment=self.environment)
            self.stop_event.wait(5)

    def start(self):
        self.thread.start()

    def stop(self):
        self.stop_event.set()
        self.thread.join(timeout=10)
