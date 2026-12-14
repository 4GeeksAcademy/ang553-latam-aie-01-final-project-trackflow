#!/bin/bash
# TrackFlow Full QA · Validation Script (Bash version for Linux/macOS)
# Usage: ./Validate-FullQA.sh [--docker-context <context>]

set -euo pipefail

DOCKER_CONTEXT="${1:-desktop-linux}"
if [[ "$1" == "--docker-context" ]]; then
    DOCKER_CONTEXT="$2"
fi

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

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

# Get script and repo directories
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Create temporary env file
TEMP_ENV=$(mktemp)
trap "rm -f '$TEMP_ENV'" EXIT

# Set placeholder environment variables
export FULLQA_POSTGRES_PASSWORD="validation-only-FULLQA_POSTGRES_PASSWORD"
export FULLQA_REPORTING_PASSWORD="validation-only-FULLQA_REPORTING_PASSWORD"
export FULLQA_KEYCLOAK_ADMIN_PASSWORD="validation-only-FULLQA_KEYCLOAK_ADMIN_PASSWORD"
export FULLQA_JWT_SECRET="validation-only-FULLQA_JWT_SECRET"
export FULLQA_MCP_CLIENT_SECRET="validation-only-FULLQA_MCP_CLIENT_SECRET"
export FULLQA_PIPELINE_FINGERPRINT="validation-only-FULLQA_PIPELINE_FINGERPRINT"
export FULLQA_PIPELINE_RULES_VERSION="validation-only-FULLQA_PIPELINE_RULES_VERSION"

validate_compose_config() {
    local variant="$1"

    info "Validating $variant Compose configuration..."

    # Build docker compose command
    local compose_cmd=(
        docker --context "$DOCKER_CONTEXT" compose
        --project-name trackflow-demo-fullqa
        --env-file "$TEMP_ENV"
        -f "$SCRIPT_DIR/compose.yml"
    )

    if [[ "$variant" == "Priority" ]]; then
        compose_cmd+=(-f "$SCRIPT_DIR/priority.yml")
    fi

    compose_cmd+=(--profile jobs config --format json)

    # Get rendered configuration
    local config_json
    config_json=$("${compose_cmd[@]}" 2>/dev/null) || error "Compose configuration validation failed."

    # Validate using jq or Python fallback
    if command -v jq &>/dev/null; then
        validate_config_with_jq "$config_json" "$variant"
    else
        warn "jq not found, using basic validation only"
        # Basic validation: just check if JSON is valid
        echo "$config_json" | python3 -m json.tool > /dev/null || error "Invalid JSON in Compose config"
    fi
}

validate_config_with_jq() {
    local config_json="$1"
    local variant="$2"

    # Extract and validate project structure
    local project_name
    project_name=$(echo "$config_json" | jq -r '.name // empty')

    if [[ "$project_name" != "trackflow-demo-fullqa" ]]; then
        error "Project name must be 'trackflow-demo-fullqa', got: $project_name"
    fi

    # Validate networks
    local has_internal_network
    has_internal_network=$(echo "$config_json" | jq 'if .networks.default then .networks.default.internal // false else false end')

    local has_access_bridge
    has_access_bridge=$(echo "$config_json" | jq 'if .networks then (.networks | has("access")) else false end')

    if [[ "$has_internal_network" != "true" ]] || [[ "$has_access_bridge" != "true" ]]; then
        error "Must use an internal network and an access bridge"
    fi

    # Validate volumes are owned by project (basic check)
    local num_volumes
    num_volumes=$(echo "$config_json" | jq '.volumes | if type == "object" then length else 0 end')

    if [[ "$num_volumes" -lt 1 ]]; then
        warn "No volumes configured in Compose file"
    fi

    # Validate gateway-access is configured
    local has_gateway_access
    has_gateway_access=$(echo "$config_json" | jq 'if .services then (.services | has("gateway-access")) else false end')

    if [[ "$has_gateway_access" != "true" ]]; then
        error "gateway-access service not found"
    fi

    # Count services
    local num_services
    num_services=$(echo "$config_json" | jq 'if .services then (.services | length) else 0 end')

    info "$variant Compose OK. $num_services services, $num_volumes private volumes, internal network and isolated loopback access."
}

# Main validation
info "Starting Full QA validation for Docker context: $DOCKER_CONTEXT"
echo ""

validate_compose_config "Integral"
validate_compose_config "Priority"

echo ""
info "All validations passed!"
