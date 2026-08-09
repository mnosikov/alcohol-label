#!/usr/bin/env bash
# Provision AWS free-sandbox skeleton: ECR + (optional) create-db guidance helpers.
# Full RDS/EB create is interactive — prefer console for Free-tier toggles; this script
# creates ECR and prints the next CLI commands with your account id filled in.
#
# Usage:
#   export AWS_REGION=us-east-1
#   bash scripts/provision-aws-sandbox.sh
set -euo pipefail

: "${AWS_REGION:=us-east-1}"
ECR_REPO="${ECR_REPO:-alcohol-label-verifier}"
EB_APP_NAME="${EB_APP_NAME:-label-sandbox}"
EB_ENV_NAME="${EB_ENV_NAME:-label-sandbox-env}"

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
echo "account=${ACCOUNT_ID} region=${AWS_REGION}"

aws ecr describe-repositories --repository-names "$ECR_REPO" --region "$AWS_REGION" >/dev/null 2>&1 \
  || aws ecr create-repository --repository-name "$ECR_REPO" --region "$AWS_REGION"
echo "ecr_ok ${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}"

aws elasticbeanstalk describe-applications --application-names "$EB_APP_NAME" --region "$AWS_REGION" \
  --query 'Applications[0].ApplicationName' --output text 2>/dev/null | grep -q "$EB_APP_NAME" \
  || aws elasticbeanstalk create-application --application-name "$EB_APP_NAME" \
       --description "Alcohol Label Verifier free sandbox" --region "$AWS_REGION"
echo "eb_app_ok ${EB_APP_NAME}"

cat <<EOF

Next (console recommended for Free-tier RDS + single-instance EB):
1. Create RDS PostgreSQL db.t3.micro Single-AZ, DB name label, SG allow your IP + EB SG on 5432.
2. Create EB environment ${EB_ENV_NAME} on app ${EB_APP_NAME}: Docker, single instance t3.micro, no LB.
3. Set EB env properties (DATABASE_URL, OAuth, SESSION_SECRET, OAUTH_REDIRECT_BASE_URL, WORKER_TOKEN, UPLOAD_DIR=/var/app/uploads, STATIC_DIR=/app/frontend/dist).
4. Add Google redirect: https://<eb-cname>/api/auth/callback
5. Deploy:
   export AWS_REGION=${AWS_REGION} AWS_ACCOUNT_ID=${ACCOUNT_ID}
   export EB_APP_NAME=${EB_APP_NAME} EB_ENV_NAME=${EB_ENV_NAME} ECR_REPO=${ECR_REPO}
   bash scripts/deploy-aws-eb.sh

EOF
