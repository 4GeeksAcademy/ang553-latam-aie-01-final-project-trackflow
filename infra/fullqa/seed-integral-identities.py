"""Provision synthetic identities for a fresh TrackFlow Integral QA."""

import os
import sys

from datetime import datetime, timezone, timedelta
from getpass import getpass
from hashlib import sha256
from urllib.parse import urlsplit
from uuid import uuid4

from sqlalchemy import insert, select, func, text


def verify_environment():
    database = urlsplit(os.environ.get("DATABASE_URL", ""))

    if (
        os.environ.get("TRACKFLOW_ENVIRONMENT") != "qa"
        or database.scheme != "postgresql"
        or database.hostname != "postgres"
        or database.port != 5432
        or database.path != "/fullqa_operational"
        or os.environ.get("TRACKFLOW_AUTH_DATABASE_PATH")
        != "/app/services/api/data/fullqa-auth.json"
    ):
        raise SystemExit("Expected the isolated Full QA environment")

    if not sys.stdin.isatty():
        raise SystemExit("Interactive terminal required")


def main():
    verify_environment()
    os.umask(0o077)

    from services.api.auth_database import (
        auth_storage_access,
        users,
    )

    from services.api.auth_models import Role, UserInDB

    from services.api.auth_security import (
        hash_password,
        verify_password,
    )

    from services.api.database import open_db_session

    from services.rfp_approval.models import (
        rfp_principals,
        rfp_identity_bindings,
        rfp_authorizations,
    )

    accounts = {
        "admin": (
            "academic-admin@trackflow.test",
            Role.admin,
        ),
        "miguel": (
            "academic-miguel@trackflow.test",
            Role.manager,
        ),
        "ana": (
            "academic-ana@trackflow.test",
            Role.user,
        ),
        "sofia": (
            "academic-sofia@trackflow.test",
            Role.user,
        ),
        "knowledge": (
            "fullqa-knowledge@example.invalid",
            Role.manager,
        ),
        "knowledge2": (
            "fullqa-knowledge2@example.invalid",
            Role.user,
        ),
    }

    grants = (
        (
            "miguel",
            "miguel_torres",
            "manage_approval_run",
            None,
            "run",
        ),
        (
            "ana",
            "ana_whitfield",
            "approve_department",
            "warehouse",
            "department_exact",
        ),
        (
            "sofia",
            "sofia_ramos",
            "approve_department",
            "reverse",
            "department_exact",
        ),
    )

    def ensure_empty(session):
        for table in (
            rfp_principals,
            rfp_identity_bindings,
            rfp_authorizations,
        ):
            count = session.execute(
                select(func.count()).select_from(table)
            ).scalar_one()

            if count:
                raise SystemExit(
                    f"Existing identities in {table.name}"
                )

    with auth_storage_access():
        if users.all():
            raise SystemExit("Auth store is not empty")

    with open_db_session() as session:
        ensure_empty(session)

    prepared = {}

    for key, (email, role) in accounts.items():
        print(f"\nAccount: {email} | Role: {role.value}")

        password = getpass("New password: ")
        confirmation = getpass("Confirm password: ")

        if password != confirmation:
            raise SystemExit("Passwords differ")

        if not 16 <= len(password.encode("utf-8")) <= 72:
            raise SystemExit("Password must contain 16-72 UTF-8 bytes")

        hashed = hash_password(password)

        if not verify_password(password, hashed):
            raise SystemExit("Password verification failed")

        prepared[key] = UserInDB(
            id=str(uuid4()),
            email=email,
            hashed_password=hashed,
            is_active=True,
            role=role,
        )

        del password, confirmation, hashed

    with auth_storage_access():
        if users.all():
            raise SystemExit("Auth store changed during preparation")

        with open_db_session() as session, session.begin():
            session.execute(text("""
                SELECT pg_advisory_xact_lock(
                    hashtext('trackflow:rc1:identity-seed')
                )
            """))

            ensure_empty(session)

            for actor, responsible, permission, department, target in grants:
                user = prepared[actor]

                principal_id = uuid4()
                binding_id = uuid4()
                authorization_id = uuid4()

                session.execute(
                    insert(rfp_principals).values(
                        principal_id=principal_id,
                        environment="qa",
                        trackflow_user_id=user.id,
                        responsible_code=responsible,
                        synthetic=True,
                    )
                )

                session.execute(
                    insert(rfp_identity_bindings).values(
                        binding_id=binding_id,
                        principal_id=principal_id,
                        environment="qa",
                        auth_source="local",
                        issuer="urn:trackflow:qa:local",
                        subject=user.id,
                    )
                )

                session.execute(
                    insert(rfp_authorizations).values(
                        authorization_id=authorization_id,
                        principal_id=principal_id,
                        environment="qa",
                        permission=permission,
                        department_scope=department,
                        target_policy=target,
                        scope_fingerprint=sha256(
                            f"rc1:{authorization_id}".encode()
                        ).hexdigest(),
                        authorization_version=1,
                        active_from=datetime.now(timezone.utc)
                        - timedelta(minutes=1),
                        granted_by_principal_id=principal_id,
                    )
                )

            users.insert_multiple([
                user.model_dump(mode="json")
                for user in prepared.values()
            ])

    for user in prepared.values():
        print(f"READY: {user.email} | {user.role.value}")

    print("INTEGRAL IDENTITIES INITIALIZED")


if __name__ == "__main__":
    main()
