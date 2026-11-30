#!/bin/sh
# Runs the NEXA Core offline test suite (plus the pre-existing V5.23 eligibility test, to prove it is untouched).
# There is no system node on this machine; the bundled Node 24 is used. No network, no installs.
#   core/run-tests.sh          run all tests
#   core/run-tests.sh --count  also print the number of assertion calls executed per test process
set -eu
NODE="${NEXA_NODE:-/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [ "${1:-}" = "--count" ]; then
  exec "$NODE" --import ./core/count-assertions.mjs --test tests/core/*.test.mjs tests/nexa-core-capture-eligibility.V523.test.mjs
fi
exec "$NODE" --test tests/core/*.test.mjs tests/nexa-core-capture-eligibility.V523.test.mjs
