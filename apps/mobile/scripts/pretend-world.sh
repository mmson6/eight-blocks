#!/usr/bin/env bash
# The pretend world for a simulated phone on GitHub: the stage, and in front of it the small server that passes the calls on. No website.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
logs="${RUNNER_TEMP:-/tmp}"
mkdir -p "$here/dist/browser"
[ -f "$here/dist/browser/index.html" ] || echo "Only for a simulated phone." > "$here/dist/browser/index.html"
(cd "$here/../stage" && PORT=4000 WEB_URL=http://localhost:3000 WORKER_MS=2000 nohup pnpm exec tsx src/main.ts > "$logs/stage.log" 2>&1 &)
(cd "$here" && PORT=3000 API_URL=http://127.0.0.1:4000 FOR_A_PHONE=yes nohup node scripts/serve.mjs > "$logs/serve.log" 2>&1 &)
for _ in $(seq 1 90); do
  if curl -fsS http://localhost:3000/v1/shop/status > /dev/null 2>&1; then
    echo "The pretend world is there."
    exit 0
  fi
  sleep 2
done
tail -n 80 "$logs/stage.log" "$logs/serve.log"
exit 1
