#!/bin/bash
# Isolated PostgreSQL lab runners (S6.3 / S6.4): throw-away cluster on a private unix socket, no network. Requires Homebrew PostgreSQL 16 on macOS.
set -euo pipefail
cd "$(dirname "$0")/.."
export NEXA_S63_NODE="${NEXA_S63_NODE:-${NEXA_NODE:-node}}" NEXA_S64_NODE="${NEXA_S64_NODE:-${NEXA_NODE:-node}}"
/bin/bash tests/security/run-nexa-s63-isolated.lab.sh
/bin/bash tests/security/run-nexa-s64-isolated.lab.sh
