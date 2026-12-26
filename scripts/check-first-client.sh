#!/usr/bin/env bash
# Run from the repo root with the disposable Compose agenthub_test DB available.
set -euo pipefail
unset TEST_DATABASE_URL
export NO_PROXY="${NO_PROXY:-},localhost,127.0.0.1,www.googleapis.com,oauth2.googleapis.com"
export no_proxy="$NO_PROXY"
pnpm test tests/unit/mfa.test.ts tests/unit/livekit-cost.test.ts
pnpm test:int tests/int/livekit.test.ts tests/int/workspaces-api.test.ts tests/int/retention.test.ts tests/int/chat.test.ts tests/int/booking-api.test.ts
(cd worker && uv run --locked python -m pytest -q)
echo "Mock checks complete. Run the human checks in docs/FIRST_CLIENT.md before outreach."
