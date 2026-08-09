#!/usr/bin/env bash
# OAuth-aware local smoke (replaces assumption that /api/cases is public).
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8000}"
BASE_URL="${BASE_URL%/}"

curl --fail --silent --show-error "$BASE_URL/api/health"
echo
curl --fail --silent --show-error "$BASE_URL/api/config"
echo

status="$(curl --silent --output /dev/null --write-out '%{http_code}' "$BASE_URL/api/cases" || true)"
echo "cases_status=$status"
if [[ "$status" != "401" && "$status" != "200" ]]; then
  echo "Unexpected /api/cases status: $status" >&2
  exit 1
fi

echo "local smoke OK"
