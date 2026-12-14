#!/usr/bin/env bash

set -Eeuo pipefail

case "${FULLQA_PROJECT_NAME:-trackflow-demo-fullqa}" in
    trackflow-demo-fullqa|trackflow-rc1-cleanqa)
        ;;
    *)
        echo "Invalid Full QA project name." >&2
        exit 1
        ;;
esac

umask 077

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${FULLQA_ENV_FILE:-${HOME}/.trackflow-qa/knowledge.env}"
COMPOSE=(docker --context "${FULLQA_DOCKER_CONTEXT:-default}" compose
  --project-name "${FULLQA_PROJECT_NAME:-trackflow-demo-fullqa}"
  --env-file "${ENV_FILE}"
  -f "${SCRIPT_DIR}/compose.yml")

if [[ "${FULLQA_SCENARIO:-Support}" != "Integral" ]]; then
    COMPOSE+=(-f "${SCRIPT_DIR}/priority.yml")
fi

COMPOSE+=(--profile jobs)

fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[[ -r "${ENV_FILE}" ]] || fail "Private Full QA environment file is missing."
REQUESTED_ORIGIN="${FULLQA_PUBLIC_ORIGIN:-}"

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

FULLQA_PUBLIC_ORIGIN="${REQUESTED_ORIGIN:-${FULLQA_PUBLIC_ORIGIN:-}}"

[[ -n "${FULLQA_PUBLIC_ORIGIN:-}" ]] || fail "Set FULLQA_PUBLIC_ORIGIN before provisioning."
[[ "${FULLQA_PUBLIC_ORIGIN}" =~ ^https://[a-z0-9.-]+$|^http://127\.0\.0\.1:23012$ ]] ||
  fail "FULLQA_PUBLIC_ORIGIN is not a valid local or Codespaces origin."

# Compose trims CRLF from --env-file values; normalize the shell copy too.
FULLQA_KEYCLOAK_ADMIN_PASSWORD="${FULLQA_KEYCLOAK_ADMIN_PASSWORD//$'\r'/}"
FULLQA_MCP_CLIENT_SECRET="${FULLQA_MCP_CLIENT_SECRET//$'\r'/}"
export FULLQA_KEYCLOAK_ADMIN_PASSWORD FULLQA_MCP_CLIENT_SECRET

read -r -s -p "Synthetic Support user password (16-72 UTF-8 bytes): " FULLQA_SUPPORT_PASSWORD
printf '\n'
read -r -s -p "Confirm synthetic Support user password: " FULLQA_SUPPORT_PASSWORD_CONFIRM
printf '\n'
[[ "${FULLQA_SUPPORT_PASSWORD}" == "${FULLQA_SUPPORT_PASSWORD_CONFIRM}" ]] ||
  fail "Passwords differ."
[[ ${#FULLQA_SUPPORT_PASSWORD} -ge 16 && ${#FULLQA_SUPPORT_PASSWORD} -le 72 ]] ||
  fail "Password must contain 16-72 characters."

export FULLQA_PUBLIC_ORIGIN FULLQA_SUPPORT_PASSWORD
"${COMPOSE[@]}" run --rm --no-deps --pull never -T \
  --env FULLQA_KEYCLOAK_ADMIN_PASSWORD \
  --env FULLQA_MCP_CLIENT_SECRET \
  --env FULLQA_PUBLIC_ORIGIN \
  --env FULLQA_SUPPORT_PASSWORD \
  api python - <<'PY'
import hashlib
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

base_url = "http://keycloak:8080"
realm = "demo-fullqa"
origin = os.environ["FULLQA_PUBLIC_ORIGIN"].rstrip("/")
admin_password = os.environ["FULLQA_KEYCLOAK_ADMIN_PASSWORD"]
support_password = os.environ["FULLQA_SUPPORT_PASSWORD"]


def request(path, *, method="GET", data=None, token=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if data is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(data).encode()
    request = urllib.request.Request(
        f"{base_url}{path}", data=data, headers=headers, method=method
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            body = response.read()
            return response.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode(errors="replace")


form = urllib.parse.urlencode(
    {
        "grant_type": "password",
        "client_id": "admin-cli",
        "username": "fullqa-realm-admin",
        "password": admin_password,
    }
).encode()
token_request = urllib.request.Request(
    f"{base_url}/realms/master/protocol/openid-connect/token",
    data=form,
    headers={"Content-Type": "application/x-www-form-urlencoded"},
    method="POST",
)
with urllib.request.urlopen(token_request, timeout=20) as response:
    admin_token = json.loads(response.read())["access_token"]

status, existing = request(f"/admin/realms/{realm}", token=admin_token)
if status not in (404, 200):
    raise SystemExit(
        f"Refusing to overwrite existing realm {realm} (HTTP {status})."
    )
realm_exists = status == 200

auth_file = Path("/app/services/api/data/fullqa-auth.json")
users = json.loads(auth_file.read_text(encoding="utf-8")).get("users", {})
manager = next(
    (
        user
        for user in users.values()
        if user.get("email") == "fullqa-knowledge@example.invalid"
    ),
    None,
)
if not manager:
    raise SystemExit("Existing Full QA manager identity was not found.")

if (
    os.environ.get("TRACKFLOW_ENVIRONMENT") != "qa"
    or not manager.get("is_active")
    or manager.get("role") != "manager"
):
    raise SystemExit("Expected an active Full QA manager.")

scopes = [
    "incidents:create",
    "incidents:read",
    "incidents:status",
    "inventory:read",
]
scope_objects = [
    {
        "name": name,
        "protocol": "openid-connect",
        "attributes": {
            "include.in.token.scope": "true",
            "display.on.consent.screen": "false",
        },
    }
    for name in scopes
]
subject_scope = {
    "name": "trackflow-sub",
    "protocol": "openid-connect",
    "attributes": {
        "include.in.token.scope": "false",
        "display.on.consent.screen": "false",
    },
    "protocolMappers": [
        {
            "name": "subject",
            "protocol": "openid-connect",
            "protocolMapper": "oidc-sub-mapper",
            "config": {
                "access.token.claim": "true",
                "id.token.claim": "true",
                "introspection.token.claim": "true",
            },
        }
    ],
}
identity_mapper = {
    "name": "trackflow-user-id",
    "protocol": "openid-connect",
    "protocolMapper": "oidc-usermodel-attribute-mapper",
    "config": {
        "user.attribute": "trackflow_user_id",
        "claim.name": "trackflow_user_id",
        "jsonType.label": "String",
        "multivalued": "false",
        "access.token.claim": "true",
        "id.token.claim": "false",
        "userinfo.token.claim": "false",
    },
}
payload = {
    "realm": realm,
    "enabled": True,
    "sslRequired": "external",
    "registrationAllowed": False,
    "accessTokenLifespan": 300,
    "clientScopes": [subject_scope, *scope_objects],
    "clients": [
        {
            "clientId": "fullqa-backoffice",
            "enabled": True,
            "protocol": "openid-connect",
            "publicClient": True,
            "standardFlowEnabled": True,
            "implicitFlowEnabled": False,
            "directAccessGrantsEnabled": False,
            "serviceAccountsEnabled": False,
            "fullScopeAllowed": False,
            "attributes": {"pkce.code.challenge.method": "S256"},
            "redirectUris": [f"{origin}/backoffice/support"],
            "webOrigins": [origin],
            "defaultClientScopes": ["trackflow-sub"],
            "optionalClientScopes": ["incidents:read", "inventory:read"],
            "protocolMappers": [
                {
                    "name": "trackflow-mcp-audience",
                    "protocol": "openid-connect",
                    "protocolMapper": "oidc-audience-mapper",
                    "config": {
                        "included.client.audience": "trackflow-mcp",
                        "access.token.claim": "true",
                        "id.token.claim": "false",
                    },
                },
                identity_mapper,
            ],
        },
        {
            "clientId": "trackflow-mcp",
            "enabled": True,
            "protocol": "openid-connect",
            "publicClient": False,
            "clientAuthenticatorType": "client-secret",
            "secret": os.environ["FULLQA_MCP_CLIENT_SECRET"],
            "standardFlowEnabled": False,
            "implicitFlowEnabled": False,
            "directAccessGrantsEnabled": False,
            "serviceAccountsEnabled": False,
            "authorizationServicesEnabled": False,
            "fullScopeAllowed": False,
            "attributes": {"standard.token.exchange.enabled": "true"},
            "defaultClientScopes": ["trackflow-sub"],
            "optionalClientScopes": scopes,
            "protocolMappers": [
                {
                    "name": "trackflow-api-audience",
                    "protocol": "openid-connect",
                    "protocolMapper": "oidc-audience-mapper",
                    "config": {
                        "included.client.audience": "trackflow-api",
                        "access.token.claim": "true",
                        "id.token.claim": "false",
                    },
                },
                identity_mapper,
            ],
        },
        {
            "clientId": "trackflow-api",
            "enabled": True,
            "protocol": "openid-connect",
            "bearerOnly": True,
            "fullScopeAllowed": False,
        },
    ],
    "users": [
        {
            "username": "fullqa-support",
            "enabled": True,
            "email": "fullqa-support@example.invalid",
            "emailVerified": True,
            "attributes": {"trackflow_user_id": [manager["id"]]},
            "credentials": [
                {"type": "password", "value": support_password, "temporary": False}
            ],
        }
    ],
}

# Provision the managed identity attribute before creating the user.
support_user = payload.pop("users")[0]

if not realm_exists:
    status, body = request("/admin/realms", method="POST", data=payload, token=admin_token)
    if status not in (201, 204):
        raise SystemExit(f"Keycloak realm provisioning failed (HTTP {status}).")

status, discovery = request(f"/realms/{realm}/.well-known/openid-configuration")
expected_issuer = f"{origin}/realms/{realm}"
if status != 200 or discovery.get("issuer") != expected_issuer:
    raise SystemExit("OIDC discovery issuer verification failed.")

admin_prefix = f"/admin/realms/{realm}"

def checked(path, method="GET", data=None):
    status, body = request(
        path, method=method, data=data, token=admin_token
    )
    if status not in (200, 201, 204):
        raise SystemExit(f"Keycloak provisioning failed (HTTP {status}).")
    return body


# Verify the exact client before changing its identity mapper.
def client_path(client_id):
    query = urllib.parse.urlencode({"clientId": client_id})
    clients = checked(f"{admin_prefix}/clients?{query}")
    matches = [c for c in clients if c["clientId"] == client_id]

    if len(matches) != 1:
        raise SystemExit("Unexpected Keycloak client identity.")

    return f"{admin_prefix}/clients/{matches[0]['id']}"


suffix = "/protocol-mappers/models"

def identity_mappers(items):
    return [
        item for item in items
        if item.get("config", {}).get("claim.name")
        == "trackflow_user_id"
    ]


def verify_mapper(mapper):
    if mapper["protocolMapper"] != identity_mapper["protocolMapper"]:
        raise SystemExit("Unexpected identity mapper type.")

    for key, value in identity_mapper["config"].items():
        if mapper["config"].get(key) != value:
            raise SystemExit("Unexpected identity mapper configuration.")


browser = client_path("fullqa-backoffice")
browser_mappers = identity_mappers(checked(browser + suffix))

if len(browser_mappers) != 1:
    raise SystemExit("Browser identity mapper requires review.")

verify_mapper(browser_mappers[0])

mcp = client_path("trackflow-mcp")

for scope_type in ("default-client-scopes", "optional-client-scopes"):
    for scope in checked(mcp + "/" + scope_type):
        scoped = checked(
            admin_prefix + "/client-scopes/" + scope["id"] + suffix
        )
        if identity_mappers(scoped):
            raise SystemExit("Scoped identity mapper requires review.")

existing = identity_mappers(checked(mcp + suffix))

if not existing:
    checked(mcp + suffix, "POST", identity_mapper)

verified = identity_mappers(checked(mcp + suffix))

if len(verified) != 1:
    raise SystemExit("MCP identity mapper verification failed.")

verify_mapper(verified[0])
print("MCP IDENTITY MAPPER VERIFIED")


# Only administrators may edit the local identity binding.
profile_path = admin_prefix + "/users/profile"
profile = checked(profile_path)

managed = [
    item for item in profile["attributes"]
    if item["name"] == "trackflow_user_id"
]

if not managed:
    profile["attributes"].append({
        "name": "trackflow_user_id",
        "displayName": "TrackFlow User ID",
        "permissions": {
            "view": ["admin"],
            "edit": ["admin"],
        },
        "multivalued": False,
    })
    checked(profile_path, "PUT", profile)

profile = checked(profile_path)

managed = [
    item for item in profile["attributes"]
    if item["name"] == "trackflow_user_id"
]

if len(managed) != 1:
    raise SystemExit("Managed identity attribute missing.")

permissions = managed[0].get("permissions", {})

if (
    set(permissions.get("edit", [])) != {"admin"}
    or set(permissions.get("view", [])) != {"admin"}
    or managed[0].get("multivalued", False)
):
    raise SystemExit("Unsafe identity attribute permissions.")

print("MANAGED IDENTITY ATTRIBUTE VERIFIED")


# Reuse an existing Support identity without resetting its password.
users_path = admin_prefix + "/users"

query = urllib.parse.urlencode({
    "username": "fullqa-support",
    "exact": "true",
})

matches = checked(users_path + "?" + query)

if not matches:
    checked(users_path, "POST", support_user)
    matches = checked(users_path + "?" + query)

if len(matches) != 1:
    raise SystemExit("Unexpected Support identity count.")

user_path = users_path + "/" + matches[0]["id"]
user = checked(user_path)

if (
    user["username"] != "fullqa-support"
    or user["email"] != "fullqa-support@example.invalid"
    or not user["enabled"]
):
    raise SystemExit("Unexpected Support identity.")

attributes = user.get("attributes") or {}
linked = attributes.get("trackflow_user_id", [])

if linked not in ([], [manager["id"]]):
    raise SystemExit("Conflicting identity binding.")

if not linked:
    attributes["trackflow_user_id"] = [manager["id"]]

    update = {
        key: user[key]
        for key in (
            "username", "email", "firstName",
            "lastName", "enabled", "emailVerified"
        )
        if key in user
    }

    update["attributes"] = attributes

    checked(user_path, "PUT", update)

verified = checked(user_path)

if verified.get("attributes", {}).get(
    "trackflow_user_id"
) != [manager["id"]]:
    raise SystemExit("Support identity verification failed.")

print("SUPPORT IDENTITY BINDING VERIFIED")

print(f"Keycloak realm provisioned: {expected_issuer}")
print(f"Backoffice callback: {origin}/backoffice/support")
PY
