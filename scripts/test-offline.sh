#!/bin/bash
# General OFFLINE unit tests (no Postgres, no browser, no network). Lab tests that need the isolated PostgreSQL runner (*.lab.test.*) are NOT removed:
# they run via scripts/test-pg-lab.sh. Set NEXA_NODE to an absolute node path if node is not on PATH.
set -euo pipefail
cd "$(dirname "$0")/.."
NODE="${NEXA_NODE:-node}"
files=$(ls tests/*.test.mjs tests/*.test.cjs tests/core/*.test.mjs tests/preservation/*.test.mjs 2>/dev/null | grep -v '\.lab\.test\.' || true)
exec "$NODE" --test $files
