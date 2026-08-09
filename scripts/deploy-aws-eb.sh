#!/usr/bin/env bash
# Build/push API image to ECR and deploy to Elastic Beanstalk (Docker, single-instance).
#
# Prerequisites:
#   aws login (aws configure / SSO)
#   docker
#
# Required env:
#   AWS_REGION          e.g. us-east-1
#   AWS_ACCOUNT_ID      12-digit account id
#   EB_APP_NAME         e.g. label-sandbox
#   EB_ENV_NAME         e.g. label-sandbox-env
#   ECR_REPO            e.g. alcohol-label-verifier
#
# Optional:
#   IMAGE_TAG           default: git short SHA or "latest"
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

: "${AWS_REGION:?Set AWS_REGION}"
: "${AWS_ACCOUNT_ID:?Set AWS_ACCOUNT_ID}"
: "${EB_APP_NAME:?Set EB_APP_NAME}"
: "${EB_ENV_NAME:?Set EB_ENV_NAME}"
: "${ECR_REPO:?Set ECR_REPO}"
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse --short HEAD 2>/dev/null || echo latest)}"
IMAGE_URI="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}:${IMAGE_TAG}"
LATEST_URI="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}:latest"

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is required" >&2
  exit 1
fi
if ! command -v aws >/dev/null 2>&1; then
  echo "aws CLI is required" >&2
  exit 1
fi

echo "Ensuring ECR repository ${ECR_REPO}"
aws ecr describe-repositories --repository-names "$ECR_REPO" --region "$AWS_REGION" >/dev/null 2>&1 \
  || aws ecr create-repository --repository-name "$ECR_REPO" --region "$AWS_REGION" >/dev/null

echo "Logging in to ECR"
aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

echo "Building ${IMAGE_URI}"
docker build -t "$IMAGE_URI" -t "$LATEST_URI" --file Dockerfile .
docker push "$IMAGE_URI"
docker push "$LATEST_URI"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
sed "s|{{IMAGE_URI}}|${IMAGE_URI}|g" deploy/aws/Dockerrun.aws.json.template \
  > "${STAGE}/Dockerrun.aws.json"
if command -v zip >/dev/null 2>&1; then
  (
    cd "$STAGE"
    zip -q Dockerrun.zip Dockerrun.aws.json
  )
else
  python - <<PY
import zipfile
from pathlib import Path
stage = Path(r"""${STAGE}""")
with zipfile.ZipFile(stage / "Dockerrun.zip", "w", zipfile.ZIP_DEFLATED) as zf:
    zf.write(stage / "Dockerrun.aws.json", arcname="Dockerrun.aws.json")
PY
fi

VERSION_LABEL="label-${IMAGE_TAG}-$(date +%Y%m%d%H%M%S)"
S3_BUCKET="$(aws elasticbeanstalk create-storage-location --region "$AWS_REGION" --query S3Bucket --output text)"
S3_KEY="${EB_APP_NAME}/${VERSION_LABEL}.zip"

echo "Uploading bundle s3://${S3_BUCKET}/${S3_KEY}"
aws s3 cp "${STAGE}/Dockerrun.zip" "s3://${S3_BUCKET}/${S3_KEY}" --region "$AWS_REGION"

echo "Creating application version ${VERSION_LABEL}"
aws elasticbeanstalk create-application-version \
  --application-name "$EB_APP_NAME" \
  --version-label "$VERSION_LABEL" \
  --source-bundle "S3Bucket=${S3_BUCKET},S3Key=${S3_KEY}" \
  --region "$AWS_REGION" >/dev/null

echo "Updating environment ${EB_ENV_NAME}"
aws elasticbeanstalk update-environment \
  --application-name "$EB_APP_NAME" \
  --environment-name "$EB_ENV_NAME" \
  --version-label "$VERSION_LABEL" \
  --region "$AWS_REGION" >/dev/null

CNAME="$(aws elasticbeanstalk describe-environments \
  --application-name "$EB_APP_NAME" \
  --environment-names "$EB_ENV_NAME" \
  --region "$AWS_REGION" \
  --query 'Environments[0].CNAME' \
  --output text)"

echo "Deployed version ${VERSION_LABEL}."
echo "Smoke with:"
echo "  BASE_URL=http://${CNAME} bash scripts/smoke-aws.sh"
echo "(Prefer HTTPS if you terminate TLS in front of EB; free single-instance often uses http://*.elasticbeanstalk.com)"
