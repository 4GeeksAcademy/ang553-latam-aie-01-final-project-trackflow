import unittest

from dataclasses import dataclass, replace
from datetime import datetime, timezone, timedelta
from types import SimpleNamespace

from pipelines.dependency_fingerprint import (
    build_dependency_fingerprint,
)


@dataclass(frozen=True)
class Metadata:
    extracted_at: datetime
    event_count: int


class FingerprintTests(unittest.TestCase):

    def setUp(self):
        self.extracted = SimpleNamespace(
            events=(
                {"id": "event-1", "units": 15},
                {"id": "event-2", "units": 4},
            ),
            metadata=Metadata(
                datetime.now(timezone.utc), 2
            ),
            movement_week_evidence={
                ("inbound", "movement-1"): True
            },
            movement_occurrences=(),
            commercial_order_evidence={
                "order-1": {"dispatch_count": 1}
            },
        )

        self.coverage = frozenset({
            "inbound",
            "outbound",
        })

    def fingerprint(self, rules="v1"):
        return build_dependency_fingerprint(
            self.extracted,
            coverage=self.coverage,
            rules_version=rules,
        )

    def test_identical_data(self):
        self.assertEqual(
            self.fingerprint(), self.fingerprint()
        )

    def test_extraction_time_does_not_change_hash(self):
        before = self.fingerprint()
        self.extracted.metadata = replace(
            self.extracted.metadata,
            extracted_at=datetime.now(timezone.utc)
            + timedelta(hours=1),
        )
        self.assertEqual(before, self.fingerprint())

    def test_event_order_independent(self):
        before = self.fingerprint()
        self.extracted.events = tuple(
            reversed(self.extracted.events)
        )
        self.assertEqual(before, self.fingerprint())

    def test_changed_telemetry(self):
        before = self.fingerprint()
        self.extracted.events[0]["units"] = 20
        self.assertNotEqual(before, self.fingerprint())

    def test_changed_movement_evidence(self):
        before = self.fingerprint()
        self.extracted.movement_week_evidence[
            ("inbound", "movement-1")
        ] = False
        self.assertNotEqual(before, self.fingerprint())

    def test_changed_dispatch(self):
        before = self.fingerprint()
        self.extracted.commercial_order_evidence[
            "order-1"
        ]["dispatch_count"] = 2
        self.assertNotEqual(before, self.fingerprint())

    def test_changed_coverage(self):
        before = self.fingerprint()
        self.coverage = frozenset({"inbound"})
        self.assertNotEqual(before, self.fingerprint())

    def test_changed_rules(self):
        self.assertNotEqual(
            self.fingerprint("v1"),
            self.fingerprint("v2"),
        )


if __name__ == "__main__":
    unittest.main()
