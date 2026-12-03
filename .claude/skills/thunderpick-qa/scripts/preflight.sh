#!/usr/bin/env bash
# Checks everything the ThunderPick QA run needs, without printing secrets.
# Usage: bash .claude/skills/thunderpick-qa/scripts/preflight.sh   (from the repo root)
set -u
ok=1
pass() { echo "  ok    $1"; }
fail() { echo "  FAIL  $1"; ok=0; }

echo "ThunderPick QA preflight"

[ -f package.json ] && grep -q '"test:e2e"' package.json && pass "repo root with test:e2e script" || fail "run from the repo root (package.json with test:e2e)"

if [ -f .env.local ]; then
  for v in SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY; do
    if grep -qE "^${v}=.+" .env.local && ! grep -qE "^${v}=PASTE_" .env.local; then pass "$v set in .env.local"; else fail "$v missing or placeholder in .env.local"; fi
  done
else
  fail ".env.local not found (copy .env.example and fill in the Supabase values)"
fi

[ -d node_modules/@playwright/test ] && pass "@playwright/test installed" || fail "dependencies missing: run pnpm install"
command -v google-chrome >/dev/null 2>&1 && pass "Google Chrome found" || fail "Google Chrome not found (playwright.config.ts uses channel: 'chrome')"

for f in season-2026.csv season-2026-update.csv edge-cases.csv; do
  [ -f "e2e/fixtures/$f" ] && pass "fixture $f" || fail "fixture e2e/fixtures/$f missing"
done

port=${QA_PORT:-3123}
if curl -s -o /dev/null -m 3 "http://localhost:$port/api/picklists"; then
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 5 "http://localhost:$port/api/picklists")
  [ "$code" = "200" ] && pass "dev server on :$port reachable and talking to Supabase" || fail "dev server on :$port returns $code for /api/picklists (check Supabase env / project paused?)"
else
  echo "  info  no server on :$port yet; Playwright will start pnpm dev"
fi

[ $ok = 1 ] && echo "preflight passed" || { echo "preflight FAILED"; exit 1; }
