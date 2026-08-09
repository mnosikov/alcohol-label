#!/usr/bin/env bash
# Deploy the API container image to Azure App Service (Linux).
#
# Prerequisites:
#   az login
#   az acr login --name "$ACR_NAME"   # if using ACR
#
# Required env:
#   ACR_NAME              e.g. acrlabelsandbox
#   IMAGE_NAME            e.g. alcohol-label-verifier
#   RESOURCE_GROUP        e.g. rg-label-sandbox
#   WEBAPP_NAME           e.g. app-label-sandbox-xxxx
#
# Optional:
#   IMAGE_TAG             default: git short SHA or "latest"
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

: "${ACR_NAME:?Set ACR_NAME}"
: "${RESOURCE_GROUP:?Set RESOURCE_GROUP}"
: "${WEBAPP_NAME:?Set WEBAPP_NAME}"
IMAGE_NAME="${IMAGE_NAME:-alcohol-label-verifier}"
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse --short HEAD 2>/dev/null || echo latest)}"
FULL_IMAGE="${ACR_NAME}.azurecr.io/${IMAGE_NAME}:${IMAGE_TAG}"

echo "Building ${FULL_IMAGE} (local docker — ACR Tasks often blocked on free subs)"
if ! command -v docker >/dev/null 2>&1; then
  echo "docker is required (az acr build may be TasksOperationsNotAllowed)" >&2
  exit 1
fi
az acr login --name "$ACR_NAME"
docker build -t "$FULL_IMAGE" -t "${ACR_NAME}.azurecr.io/${IMAGE_NAME}:latest" --file Dockerfile .
docker push "$FULL_IMAGE"
docker push "${ACR_NAME}.azurecr.io/${IMAGE_NAME}:latest"

echo "Configuring webapp container"
az webapp config container set \
  --resource-group "$RESOURCE_GROUP" \
  --name "$WEBAPP_NAME" \
  --container-image-name "$FULL_IMAGE" \
  --container-registry-url "https://${ACR_NAME}.azurecr.io"

echo "Restarting ${WEBAPP_NAME}"
az webapp restart --resource-group "$RESOURCE_GROUP" --name "$WEBAPP_NAME"

echo "Deployed. Smoke with:"
echo "  BASE_URL=https://${WEBAPP_NAME}.azurewebsites.net bash scripts/smoke-azure.sh"
