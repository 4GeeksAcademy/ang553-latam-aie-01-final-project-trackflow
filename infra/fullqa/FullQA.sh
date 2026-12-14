#!/bin/bash
# TrackFlow Full QA · Demo Readiness (Bash version for Linux/macOS)
# Usage: ./FullQA.sh -a <action> [-s <scenario>] [-e <env-file>] [-c <docker-context>]

set -euo pipefail

case "${FULLQA_PROJECT_NAME:-trackflow-demo-fullqa}" in
    trackflow-demo-fullqa|trackflow-rc1-cleanqa)
        ;;
    *)
        echo "Invalid Full QA project name." >&2
        exit 1
        ;;
esac


# Default values
ACTION=""
SCENARIO="Knowledge"
ENV_FILE=""
DOCKER_CONTEXT="desktop-linux"

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Parse command-line arguments
parse_args() {
    while [[ $# -gt 0 ]]; do
        case $1 in
            -a|--action)
                ACTION="$2"
                shift 2
                ;;
            -s|--scenario)
                SCENARIO="$2"
                shift 2
                ;;
            -e|--env-file)
                ENV_FILE="$2"
                shift 2
                ;;
            -c|--docker-context)
                DOCKER_CONTEXT="$2"
                shift 2
                ;;
            -h|--help)
                print_usage
                exit 0
                ;;
            *)
                echo "Unknown option: $1" >&2
                print_usage
                exit 1
                ;;
        esac
    done
}

print_usage() {
    cat << 'EOF'
TrackFlow Full QA - Demo Readiness

Usage: ./FullQA.sh -a <action> [options]

Required:
  -a, --action <action>           Action to perform:
                                   - Validate
                                   - Build
                                   - StartDependencies
                                   - InitializeKnowledge
                                   - InitializeSupport
                                   - InitializeIntegralSchema
                                   - InitializeIntegralIdentities
                                   - InitializeIntegralOperations
                                   - InitializeIntegralKnowledge
                                   - InitializeIntegralKeycloak
                                   - ResetManagerPassword
                                   - Start
                                   - Status
                                   - Logs
                                   - Stop

Options:
  -s, --scenario <scenario>       Scenario (default: Knowledge)
                                   - Knowledge
                                   - RFP
                                   - Support
                                   - Integral
  -e, --env-file <path>           Absolute path to private .env file (required except for Validate)
  -c, --docker-context <context>  Docker context (default: desktop-linux)
  -h, --help                      Show this help message

Examples:
  ./FullQA.sh -a Validate
  ./FullQA.sh -a Build -s Knowledge -e /path/to/knowledge.env
  ./FullQA.sh -a Start -s Knowledge -e /path/to/knowledge.env
  ./FullQA.sh -a ResetManagerPassword -s Knowledge -e /path/to/knowledge.env
  ./FullQA.sh -a Status -e /path/to/knowledge.env
  ./FullQA.sh -a Stop -e /path/to/knowledge.env
EOF
}

error() {
    echo -e "${RED}Error: $1${NC}" >&2
    exit 1
}

info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

# Validate inputs
validate_inputs() {
    if [[ -z "$ACTION" ]]; then
        error "Action is required. Use -h for help."
    fi

    # Validate action
    case "$ACTION" in
        Validate|Build|StartDependencies|InitializeKnowledge|InitializeSupport|InitializeIntegralSchema|InitializeIntegralIdentities|InitializeIntegralOperations|InitializeIntegralKnowledge|InitializeIntegralKeycloak|Start|Status|Logs|Stop|ResetManagerPassword)
            : # Valid action
            ;;
        *)
            error "Invalid action: $ACTION"
            ;;
    esac

    # Validate scenario
    case "$SCENARIO" in
        Knowledge|RFP|Support|Integral)
            : # Valid scenario
            ;;
        *)
            error "Invalid scenario: $SCENARIO"
            ;;
    esac

    # Validate env-file for all actions except Validate
    if [[ "$ACTION" != "Validate" ]]; then
        if [[ -z "$ENV_FILE" ]]; then
            error "Env file is required for action $ACTION. Use -h for help."
        fi

        # Check if path is absolute
        if [[ ! "$ENV_FILE" = /* ]]; then
            error "Env file must be an absolute path, got: $ENV_FILE"
        fi

        # Check if file exists
        if [[ ! -f "$ENV_FILE" ]]; then
            error "Env file not found: $ENV_FILE"
        fi

        # Check if it's not a directory
        if [[ -d "$ENV_FILE" ]]; then
            error "Env file cannot be a directory: $ENV_FILE"
        fi

        # Check if file is outside the repository
        SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
        REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

        # Get absolute path of env file
        ENV_FILE="$(cd "$(dirname "$ENV_FILE")" && pwd)/$(basename "$ENV_FILE")"

        # Check if env file is outside repo
        if [[ "$ENV_FILE" == "$REPO_ROOT"/* ]]; then
            error "The private environment file must live outside this repository."
        fi
    fi
}

# Get script directory
get_script_dir() {
    cd "$(dirname "${BASH_SOURCE[0]}")" && pwd
}

# Build docker compose command
build_compose_cmd() {
    local script_dir="$1"
    local compose_cmd=(
        docker --context "$DOCKER_CONTEXT" compose
        --project-name "${FULLQA_PROJECT_NAME:-trackflow-demo-fullqa}"
        --env-file "$ENV_FILE"
        -f "$script_dir/compose.yml"
    )

    if [[ "$SCENARIO" != "Integral" ]]; then
        compose_cmd+=(-f "$script_dir/priority.yml")
    fi

    compose_cmd+=(--profile jobs)

    echo "${compose_cmd[@]}"
}

# Invoke docker compose
invoke_compose() {
    local script_dir="$1"
    shift

    local compose_cmd=($(build_compose_cmd "$script_dir"))

    "${compose_cmd[@]}" "$@"
    if [[ $? -ne 0 ]]; then
        error "Docker Compose command failed: $*"
    fi
}

# Check environment variables
check_env_variables() {
    local variables=(
        'FULLQA_POSTGRES_PASSWORD'
        'FULLQA_REPORTING_PASSWORD'
        'FULLQA_KEYCLOAK_ADMIN_PASSWORD'
        'FULLQA_JWT_SECRET'
        'FULLQA_MCP_CLIENT_SECRET'
        'FULLQA_PIPELINE_FINGERPRINT'
        'FULLQA_PIPELINE_RULES_VERSION'
    )

    for var in "${variables[@]}"; do
        if [[ -v "$var" ]]; then
            error "Unset process variable $var before using the private environment file."
        fi
    done
}

# Action handlers
action_validate() {
    local script_dir="$1"
    info "Validating Full QA setup..."
    bash "$script_dir/Validate-FullQA.sh" --docker-context "$DOCKER_CONTEXT"
}

action_build() {
    local script_dir="$1"

    declare -A builds_map
    builds_map[Knowledge]='backoffice'
    builds_map[RFP]='backoffice worker'
    builds_map[Support]='backoffice mcp'
    builds_map[Integral]='backoffice mcp worker'

    declare -A dependencies
    dependencies[Knowledge]='postgres simulator qdrant gateway gateway-access'
    dependencies[RFP]='postgres redis simulator gateway gateway-access'
    dependencies[Support]='postgres report-db simulator qdrant keycloak gateway gateway-access'
    dependencies[Integral]='postgres report-db redis simulator qdrant keycloak gateway gateway-access'

    local service

    for service in ${dependencies[$SCENARIO]}; do
        info "Preparing dependency image: $service"
        invoke_compose "$script_dir" pull --policy missing "$service"
    done

    for service in api ${builds_map[$SCENARIO]}; do
        info "Building configured image: $service"
        invoke_compose "$script_dir" build "$service"
    done
}

action_start_dependencies() {
    local script_dir="$1"

    declare -A dependencies
    dependencies[Knowledge]='postgres simulator qdrant'
    dependencies[RFP]='postgres redis simulator'
    dependencies[Support]='postgres simulator qdrant keycloak'
    dependencies[Integral]='postgres report-db redis qdrant simulator keycloak'

    local selected=${dependencies[$SCENARIO]}

    info "Starting dependencies for scenario: $SCENARIO"
    invoke_compose "$script_dir" up -d --wait --wait-timeout 120 --no-build --pull never $selected
}

action_initialize_knowledge() {
    local script_dir="$1"

    if [[ "$SCENARIO" != "Knowledge" ]]; then
        error "Select the Knowledge scenario for this initialization."
    fi

    info "Checking if API is running..."
    local api_running

    if ! api_running=$(invoke_compose "$script_dir" ps --status running --quiet api 2>&1); then
        error "Unable to verify API status."
    fi

    if [[ -n "$api_running" ]]; then
        error "The API must be stopped for the one-time manager seed."
    fi

    info "Seeding knowledge user..."
    invoke_compose "$script_dir" run --rm --no-deps --pull never --env PYTHONPATH=/app api python /qa/seed-knowledge-user.py

    info "Indexing RAG corpus..."
    invoke_compose "$script_dir" run --rm --pull never -T api python -m pipelines.rag
}

action_initialize_support() {
    local script_dir="$1"

    if [[ "$SCENARIO" != "Support" ]]; then
        error "Select the Support scenario for this initialization."
    fi

    local sql_file
    for sql_file in \
        "$script_dir/../sql/incident_query_security.sql" \
        "$script_dir/../sql/agent_memory.sql" \
        "$script_dir/../sql/chat_websocket.sql"; do
        info "Applying $(basename "$sql_file")..."
        invoke_compose "$script_dir" exec -T postgres \
            psql -v ON_ERROR_STOP=1 -U fullqa_operational -d fullqa_operational \
            < "$sql_file"
    done
}

action_initialize_integral_schema() {
    local script_dir="$1"

    if [[ "$SCENARIO" != "Integral" ]]; then
        error "Select Integral for this initialization."
    fi

    local operational_sql=(
        incident_query_security.sql
        agent_memory.sql
        chat_websocket.sql
        rfp_intake.sql
        rfp_sse.sql
        rfp_response_generation.sql
        rfp_approval.sql
        rfp_approval_extension.sql
        rfp_approval_monthly_storage_volume.sql
        rfp_approval_indicative_validation_bundle.sql
        rfp_approval_activation.sql
        telemetry_events.sql
        inventory_event_outbox.sql
        inventory_business_event_contract.sql
        job_runs.sql
        rfp_sse_commercial.sql
    )

    local reporting_sql=(
        reporting_weekly_warehouse_client_performance.sql
        reporting_pipeline_control.sql
        reporting_async_tasks.sql
        telemetry_events.sql
    )

    local file
    for file in "${operational_sql[@]}" "${reporting_sql[@]}"; do
        [[ -r "$script_dir/../sql/$file" ]] ||
            error "Missing migration: $file"
    done

    # Require infrastructure-only startup.
    local running
    running=$(invoke_compose "$script_dir" ps --status running --services)

    local service
    for service in $running; do
        case "$service" in
            postgres|report-db|redis|qdrant|simulator|keycloak)
                ;;
            *)
                error "Application service is running: $service"
                ;;
        esac
    done

    # Fresh database guard. Never replay migrations over existing data.
    local db_service db_name result

    for db_service in postgres report-db; do
        if [[ "$db_service" == "postgres" ]]; then
            db_name=fullqa_operational
        else
            db_name=fullqa_reporting
        fi

        result=$(invoke_compose "$script_dir" exec -T "$db_service" \
            psql -X -At -v ON_ERROR_STOP=1 \
            -U "$db_name" -d "$db_name" -c "
            SELECT CASE
                WHEN current_database() <> '$db_name'
                  OR current_user <> '$db_name'
                    THEN 'WRONG_DATABASE'
                WHEN EXISTS (
                    SELECT 1
                    FROM pg_class c
                    JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname <> 'information_schema'
                      AND n.nspname !~ '^pg_'
                      AND c.relkind IN ('r','p','v','m','S','f')
                )
                    THEN 'NOT_EMPTY'
                ELSE 'EMPTY'
            END;
        ")

        [[ "$result" == "EMPTY" ]] ||
            error "Refusing initialization of $db_service: $result"
    done

    info "Creating base inventory schema..."

    invoke_compose "$script_dir" run \
        --rm --no-deps --pull never -T \
        --env PYTHONPATH=/app api python -c '
import os
from urllib.parse import urlsplit

database = urlsplit(os.environ["DATABASE_URL"])

if (
    os.environ.get("TRACKFLOW_ENVIRONMENT") != "qa"
    or database.hostname != "postgres"
    or database.port != 5432
    or database.path != "/fullqa_operational"
):
    raise SystemExit("Unexpected database environment")

from services.api.database import create_db_and_tables
create_db_and_tables()
print("BASE INVENTORY SCHEMA READY")
'

    for file in "${operational_sql[@]}"; do
        info "Operational migration: $file"

        invoke_compose "$script_dir" exec -T postgres \
            psql -X -v ON_ERROR_STOP=1 \
            -U fullqa_operational -d fullqa_operational \
            < "$script_dir/../sql/$file"
    done

    for file in "${reporting_sql[@]}"; do
        info "Reporting migration: $file"

        invoke_compose "$script_dir" exec -T report-db \
            psql -X -v ON_ERROR_STOP=1 \
            -U fullqa_reporting -d fullqa_reporting \
            < "$script_dir/../sql/$file"
    done

    info "INTEGRAL SCHEMA INITIALIZED"
}

require_integral_initialization() {
    local script_dir="$1"

    [[ "$SCENARIO" == "Integral" ]] ||
        error "Select the Integral scenario."

    local running
    running=$(invoke_compose "$script_dir" ps --status running --services)

    local service

    for service in $running; do
        case "$service" in
            postgres|report-db|redis|qdrant|simulator|keycloak)
                ;;
            *)
                error "Application service is running: $service"
                ;;
        esac
    done

    for service in postgres report-db redis qdrant simulator keycloak; do
        if ! grep -Fxq "$service" <<< "$running"; then
            error "Required dependency is not running: $service"
        fi
    done
}

action_initialize_integral_identities() {
    local script_dir="$1"

    require_integral_initialization "$script_dir"

    invoke_compose "$script_dir" run \
        --rm --no-deps --pull never \
        --env PYTHONPATH=/app \
        api python /qa/seed-integral-identities.py
}

action_initialize_integral_operations() {
    local script_dir="$1"

    require_integral_initialization "$script_dir"

    invoke_compose "$script_dir" run \
        --rm --no-deps --pull never -T \
        --env PYTHONPATH=/app \
        api python /qa/seed-integral-operations.py
}

action_initialize_integral_knowledge() {
    local script_dir="$1"

    require_integral_initialization "$script_dir"

    invoke_compose "$script_dir" run \
        --rm --no-deps --pull never -T \
        api python -m pipelines.rag
}

action_initialize_integral_keycloak() {
    local script_dir="$1"

    require_integral_initialization "$script_dir"

    FULLQA_ENV_FILE="$ENV_FILE" \
    FULLQA_DOCKER_CONTEXT="$DOCKER_CONTEXT" \
    FULLQA_SCENARIO="$SCENARIO" \
        bash "$script_dir/seed-keycloak-realm.sh"
}

action_reset_manager_password() {
    local script_dir="$1"

    if [[ "$SCENARIO" != "Knowledge" ]]; then
        error "Select the Knowledge scenario for this operation."
    fi

    info "Checking if API is running..."
    local api_running

    if ! api_running=$(invoke_compose "$script_dir" ps --status running --quiet api 2>&1); then
        error "Unable to verify API status."
    fi

    if [[ -n "$api_running" ]]; then
        error "The API must be stopped before resetting the manager password."
        error "Run: ./FullQA.sh -a Stop -e $ENV_FILE"
        error "Then: ./FullQA.sh -a ResetManagerPassword -s Knowledge -e $ENV_FILE"
    fi

    info "Resetting manager password for Full QA..."
    info "The password reset script will run interactively."
    echo ""

    invoke_compose "$script_dir" run --rm --no-deps --pull never -it --env PYTHONPATH=/app api python /qa/reset-manager-password.py
}

action_start() {
    local script_dir="$1"

    declare -A dependencies
    dependencies[Knowledge]='postgres simulator qdrant'
    dependencies[RFP]='postgres redis simulator'
    dependencies[Support]='postgres simulator qdrant keycloak'
    dependencies[Integral]='postgres report-db redis qdrant simulator keycloak'

    declare -A apps
    apps[Knowledge]='api backoffice gateway-access'
    apps[RFP]='api backoffice gateway-access worker rfp-relay'
    apps[Support]='api backoffice gateway-access mcp'
    apps[Integral]='api backoffice gateway-access mcp prefect worker rfp-relay reporting-relay'

    local selected="${dependencies[$SCENARIO]} ${apps[$SCENARIO]}"

    info "Starting scenario: $SCENARIO"
    invoke_compose "$script_dir" up -d --wait --wait-timeout 180 --no-build --pull never $selected
}

action_status() {
    local script_dir="$1"
    info "Checking status..."
    invoke_compose "$script_dir" ps --all
}

action_logs() {
    local script_dir="$1"
    info "Fetching last 100 lines of logs..."
    invoke_compose "$script_dir" logs --tail 100
}

action_stop() {
    local script_dir="$1"
    info "Stopping services..."
    invoke_compose "$script_dir" stop
}

# Main execution
main() {
    parse_args "$@"
    validate_inputs

    local script_dir
    script_dir=$(get_script_dir)

    if [[ "${CODESPACES:-}" == "true" ]]; then
        FULLQA_PUBLIC_ORIGIN="$(
            python3 - <<'PY'
import os
import re

name = os.environ.get("CODESPACE_NAME", "")
domain = os.environ.get("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN", "")
label = f"{name}-23012"
if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", name):
    raise SystemExit("CODESPACE_NAME is missing or unsafe.")
if not domain or any(
    not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", part)
    for part in domain.split(".")
):
    raise SystemExit("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN is missing or unsafe.")
if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label):
    raise SystemExit("Codespaces public host is unsafe.")
print(f"https://{label}.{domain}")
PY
        )"
        export FULLQA_PUBLIC_ORIGIN
        export FULLQA_PUBLIC_HOST="${FULLQA_PUBLIC_ORIGIN#https://}"
    else
        export FULLQA_PUBLIC_ORIGIN="${FULLQA_PUBLIC_ORIGIN:-http://127.0.0.1:23012}"
        export FULLQA_PUBLIC_HOST="${FULLQA_PUBLIC_HOST:-127.0.0.1:23012}"
    fi

    # For non-Validate actions, check environment variables
    if [[ "$ACTION" != "Validate" ]]; then
        check_env_variables
    fi

    info "Action: $ACTION"
    info "Scenario: $SCENARIO"
    [[ -n "$ENV_FILE" ]] && info "Env file: $ENV_FILE"
    info "Docker context: $DOCKER_CONTEXT"
    echo ""

    case "$ACTION" in
        Validate)
            action_validate "$script_dir"
            ;;
        Build)
            action_build "$script_dir"
            ;;
        StartDependencies)
            action_start_dependencies "$script_dir"
            ;;
        InitializeKnowledge)
            action_initialize_knowledge "$script_dir"
            ;;
        InitializeSupport)
            action_initialize_support "$script_dir"
            ;;
        InitializeIntegralSchema)
            action_initialize_integral_schema "$script_dir"
            ;;
        InitializeIntegralIdentities)
            action_initialize_integral_identities "$script_dir"
            ;;
        InitializeIntegralOperations)
            action_initialize_integral_operations "$script_dir"
            ;;
        InitializeIntegralKnowledge)
            action_initialize_integral_knowledge "$script_dir"
            ;;
        InitializeIntegralKeycloak)
            action_initialize_integral_keycloak "$script_dir"
            ;;
        Start)
            action_start "$script_dir"
            ;;
        Status)
            action_status "$script_dir"
            ;;
        Logs)
            action_logs "$script_dir"
            ;;
        Stop)
            action_stop "$script_dir"
            ;;
        ResetManagerPassword)
            action_reset_manager_password "$script_dir"
            ;;
    esac

    echo ""
    info "Action $ACTION completed successfully"
}

main "$@"
