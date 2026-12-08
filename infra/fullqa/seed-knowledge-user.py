"""Seed the local manager before the FULLQA API starts."""
import os
from getpass import getpass
from uuid import uuid4
from urllib.parse import urlsplit

EMAIL = "fullqa-knowledge@example.invalid"


def main():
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
        raise SystemExit("Expected the isolated Full QA operational environment")

    os.umask(0o077)
    from services.api.auth_database import auth_storage_access, users
    from services.api.auth_models import Role, UserInDB
    from services.api.auth_security import hash_password

    with auth_storage_access():
        existing = next((user for user in users.all() if user["email"] == EMAIL), None)
        if existing is not None:
            if existing.get("role") != Role.manager.value or not existing.get("is_active"):
                raise SystemExit("Existing Full QA account has an unexpected state")
            print(f"Full QA manager already exists: {EMAIL}")
            return
        password = getpass("Password for the local Full QA manager: ").rstrip("\r")
        if not 16 <= len(password.encode("utf-8")) <= 72:
            raise SystemExit("Use 16 to 72 UTF-8 bytes for the password")
        if password != getpass("Confirm password: ").rstrip("\r"):
            raise SystemExit("Passwords differ")
        users.insert(
            UserInDB(
                id=str(uuid4()),
                email=EMAIL,
                hashed_password=hash_password(password),
                is_active=True,
                role=Role.manager,
            ).model_dump(mode="json")
        )
    print(f"Full QA manager ready: {EMAIL}")


if __name__ == "__main__":
    main()
