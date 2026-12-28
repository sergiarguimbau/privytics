#!/usr/bin/env bash
#
# Installs Privytics the way a person would, with self-hosting/install.sh, and
# then uses it: signs up, creates a project, sends a visit and waits for it to
# reach ClickHouse. Run it only on a throwaway machine: ports 80 and 443 must be
# free, and it leaves the install running.
#
# The images must be on the machine as ghcr.io/sergiarguimbau/privytics-*:1.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
# As a person would type it. The installer completes it.
export PRIVYTICS_URL=localhost
url=http://localhost
export PRIVYTICS_DIR="${PRIVYTICS_DIR:-$HOME/privytics-server}"
export PRIVYTICS_SOURCE="file://$root/self-hosting"
tmp="$(mktemp -d)"

fail() {
  echo "::error::$*"
  cd "$PRIVYTICS_DIR" && docker compose ps -a && docker compose logs --no-color --tail 100
  exit 1
}

call() {
  curl -sS --fail-with-body --max-time 30 -b "$tmp/cookies" -c "$tmp/cookies" \
    -H "origin: $url" -H 'content-type: application/json' "$@"
}

value() {
  python3 -c "import json,sys; d=json.load(sys.stdin); print(d$1)"
}

sh "$root/self-hosting/install.sh" || fail "install.sh failed"
cd "$PRIVYTICS_DIR"

echo "==> pages"
page="$(curl -fsS --max-time 30 "$url/login")" || fail "/login does not answer"
case "$page" in *"<html"*) ;; *) fail "/login did not render" ;; esac
curl -fsS -o "$tmp/op1.js" "$url/op1.js" || fail "/op1.js does not answer"
[ -s "$tmp/op1.js" ] || fail "/op1.js is empty"

echo "==> first account"
call -o /dev/null -X POST "$url/api/api/auth/sign-up/email" \
  -d '{"name":"Ada Lovelace","email":"ada@example.com","password":"smoke-test-password"}' ||
  fail "the first account could not sign up"

echo "==> second account needs an invitation"
status="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$url/api/api/auth/sign-up/email" \
  -H "origin: $url" -H 'content-type: application/json' \
  -d '{"name":"Eve","email":"eve@example.com","password":"smoke-test-password"}')"
[ "$status" -ge 400 ] || fail "a second account signed up without an invitation (HTTP $status)"

echo "==> project"
project="$(call -X POST "$url/api/trpc/onboarding.project" \
  -d '{"json":{"organization":"Smoke","project":"Smoke","domain":"https://example.com","cors":["https://example.com"],"website":true,"app":false,"backend":false}}')" ||
  fail "the project could not be created: $project"
client="$(value "['result']['data']['json']['id']" <<<"$project")"

echo "==> visit"
curl -fsS -X POST "$url/api/track" -H 'content-type: application/json' \
  -H 'origin: https://example.com' -H "openpanel-client-id: $client" \
  -H 'user-agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' \
  -H 'x-client-ip: 81.2.69.142' \
  -d '{"type":"track","payload":{"name":"screen_view","properties":{"__path":"https://example.com/pricing"}}}' ||
  fail "the visit was refused"
for _ in $(seq 1 45); do
  row="$(docker compose exec -T clickhouse clickhouse-client --query \
    "SELECT path, country FROM openpanel.events WHERE name = 'screen_view' LIMIT 1")"
  [ -z "$row" ] || break
  sleep 2
done
[ -n "$row" ] || fail "the visit never reached ClickHouse"
echo "  stored: $row"

echo "==> a made-up address does not get around the sign-in limit"
for attempt in 1 2 3 4 5; do
  status="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$url/api/api/auth/sign-in/email" \
    -H "origin: $url" -H 'content-type: application/json' \
    -H "x-real-ip: 8.8.4.$attempt" -H "cf-connecting-ip: 8.8.4.$attempt" \
    -d '{"email":"ada@example.com","password":"wrong-password"}')"
done
[ "$status" = 429 ] || fail "the fifth wrong password in a row was not refused with 429 (HTTP $status)"

echo "==> logs"
if docker compose logs --no-color api worker dashboard |
  grep -E "is not a function|Cannot find (module|package)|ERR_MODULE_NOT_FOUND|command not found"; then
  fail "a service could not load part of its code"
fi
echo "==> smoke passed"
