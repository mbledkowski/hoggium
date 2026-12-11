#!/usr/bin/env bash
# Creates the topics a local stack needs before its consumers start, and verifies the PersonHog
# changelog's shape. Runs as the `kafka-init` one-shot inside the apache/kafka image (the Kafka
# distribution lives at /opt/kafka there), with the shared list at docker/kafka/topics.txt.
#
# Re-running it against a started stack is a no-op apart from the verification: existing topics are
# not touched again, and the changelog checks fail the container if it drifted.
set -euo pipefail

BOOTSTRAP=${KAFKA_BOOTSTRAP_SERVERS:-kafka:9092}
TOPICS_FILE=${TOPICS_FILE:-/topics.txt}
PERSONHOG_TOPIC=${PERSONHOG_UPDATES_TOPIC:-personhog_updates}
PERSONHOG_PARTITIONS=${PERSONHOG_UPDATES_PARTITIONS:-1}
# Hobby runs a changelog relay that parks undeliverable records in its own dead-letter topic; the
# dev stack runs no relay, so it leaves this empty.
RELAY_DLQ_TOPIC=${RELAY_DLQ_TOPIC:-}

TOPICS=/opt/kafka/bin/kafka-topics.sh
CONFIGS=/opt/kafka/bin/kafka-configs.sh
# Each create is its own JVM (about 2s), and a fresh stack needs sixty of them, so create a few at
# a time. The CLI defaults to a 256 MiB heap.
CREATE_WORKERS=4

# `--list` is a single broker round trip, so looping it is also the readiness probe, and its output
# is the "already there" set the creation loop below skips. The 60 second budget covers a cold JVM
# start on a loaded laptop without hanging a stuck boot.
deadline=$((SECONDS + 60))
while :; do
    if existing=$("$TOPICS" --bootstrap-server "$BOOTSTRAP" --list 2>/dev/null); then
        break
    fi
    if ((SECONDS >= deadline)); then
        echo "Kafka at $BOOTSTRAP did not accept requests within 60s" >&2
        exit 1
    fi
    echo "Waiting for Kafka at $BOOTSTRAP..."
    sleep 2
done

# A failed create cannot fail the background job's exit status directly (the job records the topic
# instead), so failures are collected in this file and turned into the script's failure below.
failures=$(mktemp)

# create_missing <partitions> <topic>...: creates the topics that are not there yet, a few at a
# time, since each call is its own JVM.
create_missing() {
    local partitions=$1 running=0 topic
    shift
    for topic in "$@"; do
        if printf '%s\n' "$existing" | grep -qxF -- "$topic"; then
            continue
        fi
        (
            if ! "$TOPICS" --bootstrap-server "$BOOTSTRAP" --create --if-not-exists \
                --topic "$topic" --partitions "$partitions" --replication-factor 1 > /dev/null; then
                echo "Failed to create topic $topic" >&2
                printf '%s\n' "$topic" >> "$failures"
            fi
        ) &
        running=$((running + 1))
        if ((running >= CREATE_WORKERS)); then
            wait -n
            running=$((running - 1))
        fi
    done
    wait
}

listed=()
while IFS= read -r topic; do
    case $topic in
        '' | '#'*) continue ;;
    esac
    listed+=("$topic")
done < "$TOPICS_FILE"

create_missing 1 "${listed[@]}"
# The changelog's partition count has to equal the one seeded into etcd, or the PersonHog leader
# refuses to start. Dev and Hobby both seed one; the input lets a stack that seeds more say so.
create_missing "$PERSONHOG_PARTITIONS" "$PERSONHOG_TOPIC"
if [[ -n "$RELAY_DLQ_TOPIC" ]]; then
    create_missing 1 "$RELAY_DLQ_TOPIC"
fi

if [[ -s "$failures" ]]; then
    echo "could not create: $(tr '\n' ' ' < "$failures")" >&2
    exit 1
fi

# The leader keys the changelog by person, so compaction keeps only the latest record per person.
# The bracket form is how kafka-configs.sh groups a value that itself contains a comma.
"$CONFIGS" --bootstrap-server "$BOOTSTRAP" --entity-type topics \
    --entity-name "$PERSONHOG_TOPIC" --alter --add-config 'cleanup.policy=[compact,delete]'

# `--create --if-not-exists` happily accepts an existing topic with the wrong partition count or
# cleanup policy, and that only shows up later as a personhog-leader crash loop. Read the topic
# back and fail here instead.
state=$("$TOPICS" --bootstrap-server "$BOOTSTRAP" --describe --topic "$PERSONHOG_TOPIC")
partitions=$(printf '%s\n' "$state" | sed -n 's/.*PartitionCount: \([0-9]*\).*/\1/p' | head -n 1)
if [[ "${partitions:-0}" != "$PERSONHOG_PARTITIONS" ]]; then
    echo "topic $PERSONHOG_TOPIC has '${partitions:-no}' partitions, expected $PERSONHOG_PARTITIONS" >&2
    exit 1
fi
if ! printf '%s\n' "$state" | grep -q 'cleanup.policy=compact,delete'; then
    echo "topic $PERSONHOG_TOPIC is not compacted; its description is:" >&2
    printf '%s\n' "$state" >&2
    exit 1
fi

echo "Kafka topics ready"
