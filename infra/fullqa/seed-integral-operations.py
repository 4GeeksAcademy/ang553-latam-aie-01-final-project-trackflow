"""Generate authentic synthetic inventory events for Integral QA."""

import os
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from sqlalchemy import select, func


def main():
    if sys.argv[1:] not in ([], ["--resume-preinventory"]):
        raise SystemExit("Invalid initialization arguments")

    resume = sys.argv[1:] == ["--resume-preinventory"]

    database = urlsplit(os.environ.get("DATABASE_URL", ""))

    if (
        os.environ.get("TRACKFLOW_ENVIRONMENT") != "qa"
        or database.hostname != "postgres"
        or database.port != 5432
        or database.path != "/fullqa_operational"
        or os.environ.get("TRACKFLOW_AUTH_DATABASE_PATH")
        != "/app/services/api/data/fullqa-auth.json"
    ):
        raise SystemExit("Expected isolated Full QA environment")

    os.umask(0o077)

    from services.api.auth_database import auth_storage_access, users
    from services.api.auth_models import UserInDB, Role
    from services.api.database import open_db_session

    from services.api.access_control import (
        register_verified_client,
        assign_user_to_client,
        build_access_context,
    )

    from services.incidents.models import (
        clients,
        user_client_memberships,
    )

    from services.incidents.contracts import (
        IncidentCreate,
        SourceChannel,
    )

    from services.incidents.service import (
        create_incident,
        read_incident,
        IncidentNotFound,
    )

    import services.api.inventory_service as inventory

    from services.api.inventory_models import (
        SKU,
        StockEntry,
        StockExit,
        CommercialOrder,
        InventoryPhysicalCount,
    )

    from services.api.inventory_outbox import (
        inventory_event_outbox,
    )

    from services.api.inventory_schemas import (
        StockEntryCreate,
        CommercialOrderCreate,
        CommercialOrderDispatchAppend,
        InventoryPhysicalCountCreate,
    )

    def require_user(email, role):
        matches = [
            user for user in accounts
            if user["email"] == email
        ]

        if len(matches) != 1:
            raise SystemExit(f"Missing or duplicate account: {email}")

        user = UserInDB.model_validate(matches[0])

        if user.role != role or not user.is_active:
            raise SystemExit(f"Unexpected account state: {email}")

        UUID(user.id)
        return user

    with auth_storage_access():
        accounts = users.all()

    admin = require_user(
        "academic-admin@trackflow.test", Role.admin
    )

    manager = require_user(
        "fullqa-knowledge@example.invalid", Role.manager
    )

    reader = require_user(
        "fullqa-knowledge2@example.invalid", Role.user
    )

    today = datetime.now(timezone.utc).date()

    week_start = today - timedelta(
        days=today.weekday() + 7
    )

    event_time = datetime.combine(
        week_start + timedelta(days=1),
        datetime.min.time(),
        tzinfo=timezone.utc,
    )

    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            if tz is None:
                return event_time.replace(tzinfo=None)
            return event_time.astimezone(tz)

    with open_db_session() as session:

        def count(table):
            return session.execute(
                select(func.count()).select_from(table)
            ).scalar_one()

        for table in (
            StockEntry.__table__,
            StockExit.__table__,
            CommercialOrder.__table__,
            InventoryPhysicalCount.__table__,
            inventory_event_outbox,
        ):
            if count(table):
                raise SystemExit(
                    f"Existing operations in {table.name}"
                )

        if resume:
            if (
                count(clients) != 2
                or count(user_client_memberships) != 2
                or count(SKU.__table__) != 2
            ):
                raise SystemExit("Unexpected partial seed state")

            existing = {
                row.display_name: str(row.client_id)
                for row in session.execute(
                    select(clients).where(
                        clients.c.is_active.is_(True)
                    )
                )
            }

            if set(existing) != {
                "Part 2 client A",
                "Part 2 client B",
            }:
                raise SystemExit("Unexpected clients")

            client_a = existing["Part 2 client A"]
            client_b = existing["Part 2 client B"]

            products = {
                item.sku: item
                for item in session.execute(
                    select(SKU)
                ).scalars()
            }

            if set(products) != {
                "FULLQA-REPORT-LA",
                "FULLQA-REPORT-ZGZ",
            }:
                raise SystemExit("Unexpected products")

            sku_la = products["FULLQA-REPORT-LA"]
            sku_zgz = products["FULLQA-REPORT-ZGZ"]

            if (
                str(sku_la.client_id) != client_a
                or str(sku_zgz.client_id) != client_b
                or sku_la.warehouse != "LA"
                or sku_zgz.warehouse != "ZGZ"
                or sku_la.minimum_stock_threshold != 3
            ):
                raise SystemExit("Unexpected product configuration")

            print("EXISTING CLIENTS AND PRODUCTS VERIFIED")

        else:
            for table in (
                clients,
                user_client_memberships,
                SKU.__table__,
            ):
                if count(table):
                    raise SystemExit(
                        f"Non-empty table: {table.name}"
                    )

            client_a = str(uuid4())
            client_b = str(uuid4())

            register_verified_client(
                session,
                client_id=client_a,
                display_name="Part 2 client A",
                actor_user_id=admin.id,
            )

            register_verified_client(
                session,
                client_id=client_b,
                display_name="Part 2 client B",
                actor_user_id=admin.id,
            )

            assign_user_to_client(
                session,
                user_id=manager.id,
                client_id=client_a,
                can_view_sensitive=False,
                actor_user_id=admin.id,
            )

            assign_user_to_client(
                session,
                user_id=reader.id,
                client_id=client_b,
                can_view_sensitive=False,
                actor_user_id=admin.id,
            )

            access_a = build_access_context(session, manager)
            access_b = build_access_context(session, reader)

            assert access_a.allowed_client_ids == {client_a}
            assert access_b.allowed_client_ids == {client_b}
            assert not access_a.can_access_client(client_b)
            assert not access_b.can_access_client(client_a)

            sku_la = SKU(
                name="Part 2 LA SKU",
                sku="FULLQA-REPORT-LA",
                client_name="Part 2 client A",
                client_id=client_a,
                category="electronics",
                warehouse="LA",
                minimum_stock_threshold=3,
            )

            sku_zgz = SKU(
                name="Part 2 ZGZ SKU",
                sku="FULLQA-REPORT-ZGZ",
                client_name="Part 2 client B",
                client_id=client_b,
                category="electronics",
                warehouse="ZGZ",
            )

            session.add_all([sku_la, sku_zgz])
            session.commit()
            session.refresh(sku_la)
            session.refresh(sku_zgz)

        access_a = build_access_context(session, manager)
        access_b = build_access_context(session, reader)
        admin_access = build_access_context(session, admin)

        assert admin_access.global_access
        assert access_a.allowed_client_ids == {client_a}
        assert access_b.allowed_client_ids == {client_b}
        assert not access_a.can_access_client(client_b)
        assert not access_b.can_access_client(client_a)
        assert not access_a.sensitive_client_ids
        assert not access_b.sensitive_client_ids

        la_id = int(sku_la.id)
        zgz_id = int(sku_zgz.id)

        incident_payloads = [
            IncidentCreate(
                client_id=client_a,
                incident_date=today,
                country="ES",
                customer_type="B2B",
                tracking_number="FULLQA-LA-1",
                carrier="SEUR",
                category="DELAYED_DELIVERY",
                description="Synthetic delayed delivery for client A.",
                source_channel=SourceChannel.backoffice,
                source_reference="FULLQA-SUPPORT-LA-001",
            ),
            IncidentCreate(
                client_id=client_b,
                incident_date=today,
                country="ES",
                customer_type="B2B",
                tracking_number="FULLQA-SUPPORT-ZGZ-001",
                carrier="SEUR",
                category="DELAYED_DELIVERY",
                description="Synthetic delayed delivery for client B.",
                source_channel=SourceChannel.backoffice,
                source_reference="FULLQA-SUPPORT-ZGZ-001",
            ),
        ]

        original_datetime = inventory.datetime
        inventory.datetime = FrozenDateTime

        try:
            def inbound(sku_id, quantity, warehouse, reference):
                return inventory.create_stock_entry(
                    session,
                    StockEntryCreate(
                        sku_id=sku_id,
                        quantity=quantity,
                        warehouse=warehouse,
                        reference=reference,
                    ),
                    user_uuid=admin.id,
                    access=admin_access,
                )

            def physical_count(sku_id, quantity, warehouse):
                return inventory.confirm_inventory_physical_count(
                    session,
                    InventoryPhysicalCountCreate(
                        count_id=uuid4(),
                        sku_id=sku_id,
                        observed_quantity=quantity,
                        warehouse=warehouse,
                    ),
                    user_uuid=admin.id,
                    access=admin_access,
                )

            def dispatch(quantity, tracking):
                return {
                    "dispatch_id": uuid4(),
                    "sku_id": la_id,
                    "quantity": quantity,
                    "tracking_number": tracking,
                }

            inbound(la_id, 10, "LA", "FULLQA-LA-IN-1")

            order_id = uuid4()

            inventory.create_commercial_order(
                session,
                CommercialOrderCreate(
                    order_id=order_id,
                    client_id=client_a,
                    warehouse="LA",
                    dispatches=[
                        dispatch(3, "FULLQA-LA-1"),
                        dispatch(4, "FULLQA-LA-2"),
                    ],
                ),
                user_uuid=admin.id,
                access=admin_access,
            )

            inbound(la_id, 5, "LA", "FULLQA-LA-IN-2")

            inventory.append_commercial_order_dispatches(
                session,
                CommercialOrderDispatchAppend(
                    order_id=order_id,
                    dispatches=[
                        dispatch(5, "FULLQA-LA-3"),
                    ],
                ),
                user_uuid=admin.id,
                access=admin_access,
            )

            physical_count(la_id, 2, "LA")

            inbound(zgz_id, 4, "ZGZ", "FULLQA-ZGZ-IN-1")

            physical_count(zgz_id, 4, "ZGZ")
            physical_count(zgz_id, 3, "ZGZ")

        finally:
            inventory.datetime = original_datetime

        assert inventory.get_current_stock(
            session, la_id, "LA"
        ) == 3

        assert inventory.get_current_stock(
            session, zgz_id, "ZGZ"
        ) == 4

        events = Counter(
            session.execute(
                select(inventory_event_outbox.c.event_type)
            ).scalars().all()
        )

        expected = {
            "inbound_order_created": 3,
            "outbound_order_created": 1,
            "stock_threshold_triggered": 2,
            "inventory_discrepancy_detected": 2,
        }

        assert dict(events) == expected, events

        admin_access = build_access_context(session, admin)

        incident_a, incident_b = [
            create_incident(session, payload, admin_access)
            for payload in incident_payloads
        ]

        for incident, access in (
            (incident_a, access_a),
            (incident_b, access_b),
        ):
            result = read_incident(
                session, incident.incident_id, access
            )

            assert result.status == "OPEN"
            assert result.version == 1
            assert len(result.history) == 1
            assert result.history[0].event_type == "CREATED"

        for incident, access in (
            (incident_a, access_b),
            (incident_b, access_a),
        ):
            try:
                read_incident(
                    session, incident.incident_id, access
                )
            except IncidentNotFound:
                pass
            else:
                raise RuntimeError(
                    "Cross-client incident isolation failed"
                )

        print("INCIDENT A:", incident_a.incident_id)
        print("INCIDENT B:", incident_b.incident_id)
        print("INCIDENT HISTORY VERIFIED")
        print("BIDIRECTIONAL INCIDENT ISOLATION VERIFIED")

        print("CLIENT ISOLATION VERIFIED")
        print("INVENTORY STOCK VERIFIED")
        print("AUTHENTIC OUTBOX EVENTS:", sum(events.values()))
        print("REPORTING WEEK:", week_start.isoformat())
        print("CLIENT A:", client_a)
        print("CLIENT B:", client_b)
        print("PRODUCT LA:", la_id)
        print("PRODUCT ZGZ:", zgz_id)

    print("INTEGRAL OPERATIONS INITIALIZED")


if __name__ == "__main__":
    main()
