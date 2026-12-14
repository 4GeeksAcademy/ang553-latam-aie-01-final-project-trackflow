"""Deterministic fingerprint of extracted reporting dependencies."""

import json

from collections.abc import Mapping
from dataclasses import fields, is_dataclass
from datetime import date, datetime, timezone
from decimal import Decimal
from enum import Enum
from hashlib import sha256
from uuid import UUID


AUTO_FINGERPRINT = "auto-extracted-v1"


def _encode(value):
    return json.dumps(
        value,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    )


def _normalize(value):
    if isinstance(value, Enum):
        return _normalize(value.value)

    if isinstance(value, datetime):
        if value.tzinfo is None:
            raise ValueError("Naive fingerprint timestamp")

        return value.astimezone(timezone.utc).isoformat()

    if isinstance(value, (date, Decimal, UUID)):
        return str(value)

    if value is None or isinstance(
        value, (str, bool, int, float)
    ):
        return value

    if is_dataclass(value):
        return _normalize({
            field.name: getattr(value, field.name)
            for field in fields(value)
        })

    if isinstance(value, Mapping):
        pairs = [
            [_normalize(key), _normalize(item)]
            for key, item in value.items()
        ]
        return sorted(pairs, key=_encode)

    if isinstance(value, (set, frozenset)):
        return sorted(
            (_normalize(item) for item in value),
            key=_encode,
        )

    if isinstance(value, (tuple, list)):
        return [_normalize(item) for item in value]

    raise TypeError("Unsupported fingerprint dependency")


def _digest(value):
    return sha256(
        _encode(_normalize(value)).encode("utf-8")
    ).hexdigest()


def build_dependency_fingerprint(
    extracted, *, coverage, rules_version
):
    if not rules_version or not rules_version.strip():
        raise ValueError("Rules version is required")

    metadata = {
        field.name: getattr(extracted.metadata, field.name)
        for field in fields(extracted.metadata)
        if field.name != "extracted_at"
    }

    telemetry = _digest({
        "events": sorted(
            (_normalize(row) for row in extracted.events),
            key=_encode,
        ),
        "metadata": metadata,
    })

    movements = _digest({
        "evidence": extracted.movement_week_evidence,
        "occurrences": sorted(
            (
                _normalize(item)
                for item in extracted.movement_occurrences
            ),
            key=_encode,
        ),
    })

    stockexit = _digest({
        "commercial_orders": extracted.commercial_order_evidence,
        "coverage": coverage,
    })

    rules = _digest({
        "version": rules_version,
        "fingerprint_schema": AUTO_FINGERPRINT,
    })

    return (
        f"telemetry={telemetry};"
        f"movements={movements};"
        f"stockexit={stockexit};"
        f"rules={rules}"
    )
