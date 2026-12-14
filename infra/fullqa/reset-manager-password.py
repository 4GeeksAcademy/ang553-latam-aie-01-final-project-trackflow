"""Reset the Full QA manager password interactively."""
import os
import sys
from getpass import getpass
from urllib.parse import urlsplit

EMAIL = "fullqa-knowledge@example.invalid"


def main():
    """Reset password for the existing manager account."""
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
    from tinydb import Query
    from services.api.auth_database import auth_storage_access, users
    from services.api.auth_models import Role
    from services.api.auth_security import hash_password

    with auth_storage_access():
        UserQuery = Query()
        existing = users.get(UserQuery.email == EMAIL)
        if existing is None:
            raise SystemExit(f"Account {EMAIL} does not exist")
        if existing.get("role") != Role.manager.value:
            raise SystemExit(f"Account {EMAIL} is not a manager")
        if not existing.get("is_active"):
            raise SystemExit(f"Account {EMAIL} is inactive")

        print(f"Resetting password for {EMAIL}")
        print()

        new_password = getpass("Enter new password (16-72 UTF-8 bytes): ").rstrip("\r")
        if not 16 <= len(new_password.encode("utf-8")) <= 72:
            raise SystemExit("Use 16 to 72 UTF-8 bytes for the password")

        confirm = getpass("Confirm new password: ").rstrip("\r")
        if new_password != confirm:
            raise SystemExit("Passwords differ")

        # Update the password
        hashed = hash_password(new_password)
        users.update(
            {"hashed_password": hashed},
            UserQuery.id == existing["id"]
        )

    print(f"✓ Password reset successfully for {EMAIL}")
    print()
    print("You can now log in with the new password.")


if __name__ == "__main__":
    main()
