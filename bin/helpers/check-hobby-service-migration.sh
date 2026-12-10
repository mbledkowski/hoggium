#!/usr/bin/env bash
# Refuses a Hoggium version whose Compose files cannot take over the data of a stack that already
# exists on this Docker host: Apache Kafka cannot read a Redpanda data directory, and dropping the
# Elasticsearch service leaves its Temporal visibility index behind. The script reads Docker and
# the Compose files. It stops, replaces and removes nothing, and it offers no migration.
#
# Usage, from the install directory that holds the stack's docker-compose.yml:
#   check-hobby-service-migration.sh <Compose file of the version to install>...
# The caller provides access to Docker: an installer that reaches Docker as root runs the script
# with sudo.
#
# Never trust an ambient COMPOSE_PROJECT_NAME. Existing installations must identify their
# project explicitly because Compose may have been started with a different project flag.
#
# Exit 0 when the version can take over the stack. Exit 1 when it cannot, or when Docker could not
# be asked. The reason goes to stdout, so that the Go installer can show it as the error of its
# step. bin/deploy-hobby, bin/upgrade-hobby and checkServiceMigration in
# bin/hobby-installer/core/install.go run this file from the version being installed.
set -euo pipefail

readonly default_compose_project=hoggium-hobby
compose_project="${HOGGIUM_COMPOSE_PROJECT:-}"
if [ -z "$compose_project" ] && [ -f .env ]; then
    compose_project="$(sed -n 's/^COMPOSE_PROJECT_NAME=//p' .env | tail -n 1 | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^["'\'']//' -e 's/["'\'']$//')"
fi
if [ -f docker-compose.yml ] && [ -z "$compose_project" ]; then
    echo "Cannot determine the existing Compose project. Set COMPOSE_PROJECT_NAME in .env to the project used by this installation before retrying."
    exit 1
fi
compose_project="${compose_project:-$default_compose_project}"
case "$compose_project" in
    [!a-z0-9]*|*[!a-z0-9_-]*|"")
        echo "🛑 Refusing: the installed Compose project name '$compose_project' is not a valid Compose project name, so the existing stack cannot be inspected safely. Fix COMPOSE_PROJECT_NAME in .env. Nothing was stopped, replaced or removed."
        exit 1
        ;;
esac


# Prints each argument as a line and exits 1.
refuse() {
    printf '\n%s\n' "$@"
    exit 1
}

# Succeeds when the pattern matches a line of any file. grep exits 1 without a match, and with 2 or
# more when it cannot read a file. That fails the check: an unread version must not pass for one
# that changes nothing.
contains() {
    local pattern="$1" status=0
    shift
    grep -qE -- "$pattern" "$@" || status=$?
    if [ "$status" -gt 1 ]; then
        refuse "Could not read the Compose files of the version to install: $*"
    fi
    [ "$status" -eq 0 ]
}

if [ "$#" -eq 0 ]; then
    echo "Usage: $0 <Compose file of the version to install>..." >&2
    exit 1
fi

installs_kafka=false
if contains '^[[:space:]]*image:[[:space:]]*["'"'"']?[^[:space:]]*apache/kafka' "$@"; then
    installs_kafka=true
fi
removes_elasticsearch=false
if ! contains '^[[:space:]]{4}elasticsearch:' "$@"; then
    removes_elasticsearch=true
fi


# A directory with no docker-compose.yml is a fresh install. If this host already has containers
# or volumes for the project, installing here would adopt or overwrite that stack's data, so
# refuse before anything is written or stopped. The operator either uses the existing directory
# or a separate Docker host/context for the fresh install.
fresh_install=false
if [ ! -f docker-compose.yml ]; then
    fresh_install=true
fi


docker_errors="$(mktemp)"
trap 'rm -f "$docker_errors"' EXIT
docker_output=""

# Runs a read-only Docker query and leaves its output in docker_output. A Docker that cannot answer
# fails the check: an unreadable daemon must not pass for a host without the service.
docker_query() {
    local status=0
    docker_output="$(docker "$@" 2> "$docker_errors")" || status=$?
    if [ "$status" -ne 0 ]; then
        mapfile -t docker_error_lines < <(sed 's/^/   /' "$docker_errors")
        refuse \
            "🛑 Could not ask Docker whether this install ran Redpanda or Elasticsearch: docker $* failed." \
            "   Nothing was stopped, replaced or removed. Fix Docker and run again." \
            "${docker_error_lines[@]}"
    fi
}
if [ "$fresh_install" = true ]; then
    docker_query ps -a \
        --filter "label=com.docker.compose.project=$compose_project" \
        --format '{{.Image}}'
    if [ -n "$docker_output" ]; then
        refuse \
            "🛑 A Compose stack for project '$compose_project' already exists on this Docker host, so a fresh install in this directory would adopt or overwrite its data." \
            "   Nothing was stopped, replaced or removed. Use the existing install directory, or install on a separate Docker host or context."
    fi
    docker_query volume ls --format '{{.Name}}'
    if printf '%s\n' "$docker_output" | grep -q "^${compose_project}_"; then
        refuse \
            "🛑 Data volumes for Compose project '$compose_project' already exist on this Docker host, so a fresh install in this directory would adopt or overwrite that data." \
            "   Nothing was stopped, replaced or removed. Use the existing install directory, or install on a separate Docker host or context."
    fi
fi

# Compose creates an empty compatibility volume on new installs. Its label distinguishes it
# from a Redpanda volume after `docker compose down` removes the broker container.
ran_redpanda=false
if [ "$installs_kafka" = true ]; then
    docker_query ps -a \
        --filter "label=com.docker.compose.project=$compose_project" \
        --filter label=com.docker.compose.service=kafka \
        --format '{{.Image}}'
    kafka_images="$docker_output"
    case "$kafka_images" in
        *redpanda*) ran_redpanda=true ;;
    esac
    if [ "$ran_redpanda" = false ]; then
        docker_query volume ls --format '{{.Name}}'
        legacy_volume="${compose_project}_redpanda-data"
        if printf '%s\n' "$docker_output" | grep -Fxq "$legacy_volume"; then
            docker_query volume inspect --format '{{ index .Labels "io.hoggium.kafka-guard" }}' "$legacy_volume"
            [ "$docker_output" = true ] || ran_redpanda=true
        fi
    fi
fi
if [ "$ran_redpanda" = true ]; then
    refuse \
        "🛑 This install ran Redpanda as its message broker, and the version being installed" \
        "   replaces it with Apache Kafka, which cannot read Redpanda's data directory." \
        "   No containers or volumes were stopped or removed." \
        "   Plan the broker migration before retrying. Keep this install and its Redpanda" \
        "   volume intact. A fresh install must use a separate Docker host or context."
fi

if [ "$removes_elasticsearch" = true ]; then
    docker_query ps -a \
        --filter "label=com.docker.compose.project=$compose_project" \
        --filter label=com.docker.compose.service=elasticsearch \
        --format '{{.ID}} ({{.Status}})'
    if [ -n "$docker_output" ]; then
        elasticsearch_containers="$(printf '%s\n' "$docker_output" | paste -sd ',' -)"
        refuse \
            "This install still has an Elasticsearch container ($elasticsearch_containers)." \
            "The version being installed removes the container and uses PostgreSQL for Temporal visibility." \
            "No containers or volumes were stopped or removed. Back up or migrate the visibility" \
            "data and decommission the old Elasticsearch service before retrying."
    fi
fi
