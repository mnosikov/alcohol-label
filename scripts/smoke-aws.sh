#!/usr/bin/env bash
# Smoke AWS Elastic Beanstalk free-sandbox API (OAuth-aware).
set -euo pipefail

BASE_URL="${BASE_URL:?Set BASE_URL e.g. http://label-sandbox-env.eba-xxxx.us-east-1.elasticbeanstalk.com}"
BASE_URL="${BASE_URL%/}"

echo "health"
curl --fail --silent --show-error "$BASE_URL/api/health" | tee /tmp/label-aws-health.json
echo

echo "config"
curl --fail --silent --show-error "$BASE_URL/api/config" | tee /tmp/label-aws-config.json
echo

echo "cases unauthenticated (expect 401 when auth_required)"
status="$(curl --silent --output /tmp/label-aws-cases.json --write-out '%{http_code}' "$BASE_URL/api/cases" || true)"
echo "status=$status"
if [[ "$status" != "401" && "$status" != "200" ]]; then
  echo "Unexpected /api/cases status: $status" >&2
  cat /tmp/label-aws-cases.json >&2 || true
  exit 1
fi
if [[ "$status" == "200" ]]; then
  echo "WARNING: /api/cases returned 200 — PUBLIC_REVIEW or OAuth may be misconfigured for AWS"
fi

echo "login redirect (expect 302 to Google when OAuth configured)"
login_status="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  --max-redirs 0 "$BASE_URL/api/auth/login" || true)"
echo "login_status=$login_status"
if [[ "$login_status" != "302" && "$login_status" != "303" && "$login_status" != "503" ]]; then
  echo "Unexpected /api/auth/login status: $login_status" >&2
  exit 1
fi

echo "AWS smoke OK against $BASE_URL"
