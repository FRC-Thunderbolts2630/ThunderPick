#!/usr/bin/env bash
# Lists picklists left behind by QA runs (names starting with "__qa__").
# Pass --delete to remove them. Never touches other picklists.
set -eu
port=${QA_PORT:-3123}
base="http://localhost:$port/api/picklists"
json=$(curl -sf "$base") || { echo "cannot reach $base (is pnpm dev running?)"; exit 1; }
ids=$(printf '%s' "$json" | python3 -c 'import sys,json
for p in json.load(sys.stdin)["picklists"]:
    if p["name"].startswith("__qa__"): print(p["id"], p["name"])')
total=$(printf '%s' "$json" | python3 -c 'import sys,json;print(len(json.load(sys.stdin)["picklists"]))')
if [ -z "$ids" ]; then echo "no QA leftovers ($total picklist(s) in the database, none from QA)"; exit 0; fi
echo "QA leftovers:"; echo "$ids"
if [ "${1:-}" = "--delete" ]; then
  printf '%s\n' "$ids" | while read -r id _; do curl -sf -X DELETE "$base/$id" >/dev/null && echo "deleted $id"; done
fi
