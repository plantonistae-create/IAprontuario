#!/usr/bin/env bash
# Offline Gate C handler-authority harness (S90). No network: --no-remote --no-lock, --deny-net.
# Deno path: $DENO_BIN, else `deno` on PATH, else the scratch install.
set -euo pipefail
cd "$(dirname "$0")/.."
DENO="${DENO_BIN:-$(command -v deno || echo /private/tmp/claude-501/-Users-perigod-Documents-NEXA/4db6a6a9-e321-4d83-9dcf-23e9e7a33fef/scratchpad/deno-bin/deno)}"
export DENO_NO_UPDATE_CHECK=1
"$DENO" run --no-check --no-prompt --no-remote --no-lock --deny-net --deny-run --allow-read --allow-write=tests/s90-handler/lab tests/s90-handler/make-lab.ts
exec "$DENO" test --no-check --no-prompt --import-map=tests/s90-handler/import_map.json \
  --no-remote --no-lock --allow-read --allow-env --deny-net --deny-run --deny-write "$@" tests/s90-handler/
