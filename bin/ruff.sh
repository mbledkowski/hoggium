#!/bin/bash
if [ -z "$VIRTUAL_ENV" ]; then
    if [ -d ".venv" ]; then
        source .venv/bin/activate
    elif [ -d "env" ]; then
        source env/bin/activate
    elif [ -d ".hoggium-dev/venv" ]; then
        source .hoggium-dev/venv/bin/activate
    fi
fi

python -m ruff "$@" 
