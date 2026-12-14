# TrackFlow Integral RC1

## Release scope

Integrated logistics platform for QA and professional
demonstrations. Not certified for enterprise production.

## Architecture

15 integrated services:

- FastAPI and Backoffice
- Gateway and Gateway Access
- Operational PostgreSQL and Reporting PostgreSQL
- Redis and Qdrant
- Keycloak and MCP Server
- Prefect and Celery Worker
- RFP Relay and Reporting Relay
- Deterministic AI Simulator

## Functional capabilities

- Knowledge Base and RAG
- Customer Support Agent
- WebSocket communication
- OAuth2 and Token Exchange
- MCP operational tools
- Tenant-aware inventory and incidents
- Agent Memory with human consent
- RFP intake and response generation
- Human-in-the-loop approvals
- Final document consultation
- Asynchronous weekly reporting
- Transactional Outbox
- Dependency fingerprint and publication idempotency

## Requirements

- Linux or GitHub Codespaces
- Docker Engine and Docker Compose
- Bash and Python 3
- Private environment file outside the repository

Validated environment: approximately 8 GiB RAM and 32 GB storage.

## Fresh installation

These instructions are exclusively for a new installation.
Never initialize an existing project containing business data.

Create a private configuration file:

    mkdir -p "$HOME/.trackflow-qa"
    chmod 700 "$HOME/.trackflow-qa"

    export RC1_ENV="$HOME/.trackflow-qa/new-rc1.env"

    python3 - <<'PY'
    import os
    import secrets
    from pathlib import Path

    os.umask(0o077)
    path = Path(os.environ["RC1_ENV"])

    values = {
        key: secrets.token_hex(32)
        for key in (
            "FULLQA_POSTGRES_PASSWORD",
            "FULLQA_REPORTING_PASSWORD",
            "FULLQA_KEYCLOAK_ADMIN_PASSWORD",
            "FULLQA_JWT_SECRET",
            "FULLQA_MCP_CLIENT_SECRET",
        )
    }

    values.update({
        "FULLQA_API_IMAGE": "trackflow-demo-fullqa-api:integral-rc1",
        "FULLQA_UI_IMAGE": "trackflow-demo-fullqa-ui:integral-rc1",
        "FULLQA_TASK_IMAGE": "trackflow-demo-fullqa-tasks:integral-rc1",
        "FULLQA_MCP_IMAGE": "trackflow-demo-fullqa-mcp:integral-rc1",
        "FULLQA_RFP_AUTO_ACTIVATION": "true",
        "FULLQA_PIPELINE_FINGERPRINT": "auto-extracted-v1",
        "FULLQA_PIPELINE_RULES_VERSION": "weekly-performance-v1",
    })

    with path.open("x") as file:
        for key, value in values.items():
            file.write(f"{key}={value}\n")

    path.chmod(0o600)
    PY

Use a clean Docker environment. Verify that the selected
project has no existing containers, networks or volumes.

    export FULLQA_PROJECT_NAME=trackflow-rc1-cleanqa

    docker compose ls -a

    while IFS='=' read -r key value; do
        unset "$key"
    done < "$RC1_ENV"

    run_rc1() {
        ./infra/fullqa/FullQA.sh \
            -a "$1" \
            -s Integral \
            -e "$RC1_ENV" \
            -c default
    }

Execute the following actions in order.
Stop and investigate if any action fails.

    run_rc1 Build
    run_rc1 StartDependencies
    run_rc1 InitializeIntegralSchema
    run_rc1 InitializeIntegralIdentities
    run_rc1 InitializeIntegralOperations
    run_rc1 InitializeIntegralKnowledge
    run_rc1 InitializeIntegralKeycloak
    run_rc1 Start
    run_rc1 Status

Initialization is not a database upgrade procedure.

## Demo identities

| Account | Role |
|---|---|
| academic-admin@trackflow.test | Admin |
| academic-miguel@trackflow.test | Manager |
| academic-ana@trackflow.test | User |
| academic-sofia@trackflow.test | User |
| fullqa-knowledge@example.invalid | Manager |
| fullqa-knowledge2@example.invalid | User |
| fullqa-support@example.invalid | Keycloak identity |

Passwords are supplied interactively.
There are no predefined passwords.

The Support identity is linked to the local Knowledge manager.

## Resume the validated RC1 installation

    export FULLQA_PROJECT_NAME=trackflow-rc1-cleanqa

    ./infra/fullqa/FullQA.sh \
        -a Start \
        -s Integral \
        -e "$HOME/.trackflow-qa/rc1-release.env" \
        -c default

Open the private Codespaces forwarding URL for port 23012.

Do not rebuild or initialize merely to resume the installation.

Only one TrackFlow project may publish port 23012 at a time.

## Validation evidence

- 15 running services.
- 20 SQL migration executions.
- Six local accounts with UUID identifiers.
- Keycloak identity binding and MCP identity mapper.
- 14 indexed knowledge fragments.
- Eight authentic operational outbox events.
- Inventory and incident isolation.
- Reporting publication and idempotent replay.
- Knowledge retrieval and abstention.
- Support Agent and MCP queries.
- Agent Memory consent and retrieval.
- RFP intake and manager authorization.
- Four application images built from source.
- Six activation runner unit tests passed.
- Eight dependency fingerprint unit tests passed.
- Selected final-document authorization mock tests passed.
- Agent Memory presentation tests passed.
- Authenticated final-document listing verified.
- Reporting and RFP authorization persistence verified.
- Final RC1 application images activated successfully.

## Security and limitations

- Uses a deterministic local AI simulator.
- Real LLM behavior remains unvalidated.
- Docker publishes only the loopback gateway port.
- Codespaces forwarding must remain private.
- Credentials must remain outside version control.
- Exact credential scan found no matches in 874 scanned files.
- Historical secrets and vulnerabilities were not exhaustively audited.
- Selected authorization tests use mocks.
- Complete RFP approval and finalization were validated in V3.
- RC1 repeated intake and manager authorization only.
- Final-document listing works; populated document download
  in the updated RC1 interface remains unverified.
- Corrected operations seed was validated through partial recovery.
- Fresh installation with all final images was not repeated end to end.
- SQL backup catalogs were verified; full restoration was not tested.

## Release policy

RC1 freezes functional scope.

Future changes should prioritize defects, regression tests,
security and operational reliability.
