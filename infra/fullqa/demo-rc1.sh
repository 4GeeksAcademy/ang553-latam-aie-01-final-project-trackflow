#!/usr/bin/env bash

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

RELEASE_ENV="$HOME/.trackflow-qa/rc1-release.env"

if [[ ! -r "$RELEASE_ENV" ]]; then
    echo "Missing private RC1 configuration."
    echo "Consult README_DEMO.md."
    exit 1
fi

while IFS='=' read -r key value; do
    if [[ "$key" =~ ^FULLQA_[A-Z0-9_]+$ ]]; then
        unset "$key"
    fi
done < "$RELEASE_ENV"

export FULLQA_PROJECT_NAME=trackflow-rc1-cleanqa

case "${1:-}" in
    start)
        ORIGINAL=$(docker --context default ps -q \
            --filter label=com.docker.compose.project=trackflow-demo-fullqa)

        if [[ -n "$ORIGINAL" ]]; then
            echo "V3 is running. Stop it before starting RC1."
            exit 1
        fi

        for volume in operational-data reporting-data \
            accounts broker-data vectors identity-data \
            rfp-files checkpoints; do

            docker --context default volume inspect \
                "trackflow-rc1-cleanqa_${volume}" \
                > /dev/null || {
                    echo "Required RC1 volume missing: $volume"
                    exit 1
                }
        done

        ./infra/fullqa/FullQA.sh \
            -a Start \
            -s Integral \
            -e "$RELEASE_ENV" \
            -c default

        echo ""
        echo "Checking web application readiness..."

        curl --retry 12 \
            --retry-connrefused \
            --retry-delay 2 \
            --retry-max-time 60 \
            --max-time 10 \
            -fsS -o /dev/null \
            http://127.0.0.1:23012/login

        echo "WEB APPLICATION READY"
        echo "TRACKFLOW RC1 STARTED"
        echo "Open private Codespaces port 23012."
        ;;

    status)
        ./infra/fullqa/FullQA.sh \
            -a Status \
            -s Integral \
            -e "$RELEASE_ENV" \
            -c default
        ;;

    stop)
        docker --context default compose \
            --project-name "$FULLQA_PROJECT_NAME" \
            --env-file "$RELEASE_ENV" \
            -f infra/fullqa/compose.yml \
            --profile jobs stop

        echo "TRACKFLOW STOPPED. DATA PRESERVED."
        ;;

    *)
        echo "Usage: demo-rc1.sh start|status|stop"
        exit 1
        ;;
esac
