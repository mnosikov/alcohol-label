#!/usr/bin/env bash
# Smoke Azure App Service free-sandbox API (OAuth-aware).
set -euo pipefail

BASE_URL="${BASE_URL:?Set BASE_URL e.g. https://app-label-sandbox-xxxx.azurewebsites.net}"
BASE_URL="${BASE_URL%/}"

echo "health"
curl --fail --silent --show-error "$BASE_URL/api/health" | tee /tmp/label-health.json
echo

echo "config"
curl --fail --silent --show-error "$BASE_URL/api/config" | tee /tmp/label-config.json
echo

echo "cases unauthenticated (expect 401 when auth_required)"
status="$(curl --silent --output /tmp/label-cases.json --write-out '%{http_code}' "$BASE_URL/api/cases" || true)"
echo "status=$status"
if [[ "$status" != "401" && "$status" != "200" ]]; then
  echo "Unexpected /api/cases status: $status" >&2
  cat /tmp/label-cases.json >&2 || true
  exit 1
fi
if [[ "$status" == "200" ]]; then
  echo "WARNING: /api/cases returned 200 — PUBLIC_REVIEW or OAuth may be misconfigured for Azure"
fi

echo "login redirect (expect 302 to Google when OAuth configured)"
login_status="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  --max-redirs 0 "$BASE_URL/api/auth/login" || true)"
echo "login_status=$login_status"
if [[ "$login_status" != "302" && "$login_status" != "303" && "$login_status" != "503" ]]; then
  echo "Unexpected /api/auth/login status: $login_status" >&2
  exit 1
fi

echo "Azure smoke OK against $BASE_URL"
