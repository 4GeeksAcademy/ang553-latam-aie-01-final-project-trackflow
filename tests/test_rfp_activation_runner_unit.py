import unittest

from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import uuid4

from services.rfp_approval import activation_runner as runner
from services.rfp_approval.authorization import AuthorizationDenied


class ActivationRunnerTests(unittest.TestCase):

    def setUp(self):
        self.target = Mock()
        self.target.model_dump.return_value = {
            "revision_id": "test-revision"
        }

    def snapshot(self, values, interrupted=False):
        return SimpleNamespace(
            values=values,
            tasks=[
                SimpleNamespace(
                    interrupts=["review"] if interrupted else []
                )
            ],
        )

    def test_empty_checkpoint(self):
        self.assertFalse(
            runner.checkpoint_ready(
                self.snapshot({}),
                self.target,
            )
        )

    def test_interrupted_checkpoint(self):
        self.assertTrue(
            runner.checkpoint_ready(
                self.snapshot(
                    {"target": self.target.model_dump()},
                    interrupted=True,
                ),
                self.target,
            )
        )

    def test_incomplete_checkpoint(self):
        self.assertFalse(
            runner.checkpoint_ready(
                self.snapshot({
                    "target": self.target.model_dump(),
                    "status": "starting",
                }),
                self.target,
            )
        )

    def test_wrong_target(self):
        self.assertFalse(
            runner.checkpoint_ready(
                self.snapshot(
                    {"target": {"revision_id": "wrong"}},
                    interrupted=True,
                ),
                self.target,
            )
        )

    def test_applied_decision(self):
        self.assertTrue(
            runner.checkpoint_ready(
                self.snapshot({
                    "target": self.target.model_dump(),
                    "application": {
                        "processing_status": "applied"
                    },
                }),
                self.target,
            )
        )

    def test_revoked_authorization(self):
        session = Mock()

        session.execute.return_value.mappings.return_value \
            .one_or_none.return_value = {
                "ticket_id": uuid4(),
                "authorization_id": uuid4(),
                "authorization_version": 1,
            }

        with patch.object(
            runner, "delegated_identity"
        ), patch.object(
            runner,
            "resolve_effective_authorization",
            side_effect=AuthorizationDenied("authorization_revoked"),
        ), patch.object(
            runner, "open_approval_workflow"
        ) as workflow:

            result = runner.start_pending_checkpoints(
                session,
                environment="qa",
            )

            self.assertEqual(result, "blocked")
            workflow.assert_not_called()


if __name__ == "__main__":
    unittest.main()
