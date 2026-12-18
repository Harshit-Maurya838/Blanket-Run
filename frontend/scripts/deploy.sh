#!/usr/bin/env bash
# Build the static site and upload it to Amplify (manual deploy). Run from anywhere: frontend/scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
INFRA=../infra
APP_ID=$(terraform -chdir="$INFRA" output -raw amplify_app_id)
export NEXT_PUBLIC_API_URL=$(terraform -chdir="$INFRA" output -raw api_url)

rm -rf out && npm run build
ZIP=$(mktemp -d)/site.zip
(cd out && zip -qr "$ZIP" .)

read -r JOB_ID URL < <(aws amplify create-deployment --app-id "$APP_ID" --branch-name main \
  --query '[jobId,zipUploadUrl]' --output text)
curl -sf -X PUT -H "Content-Type: application/zip" --upload-file "$ZIP" "$URL"
aws amplify start-deployment --app-id "$APP_ID" --branch-name main --job-id "$JOB_ID" >/dev/null

while :; do
  STATUS=$(aws amplify get-job --app-id "$APP_ID" --branch-name main --job-id "$JOB_ID" --query 'job.summary.status' --output text)
  case $STATUS in SUCCEED) break ;; FAILED|CANCELLED) echo "Deploy $STATUS" >&2; exit 1 ;; esac
  sleep 5
done
echo "Deployed: $(terraform -chdir="$INFRA" output -raw amplify_url)"
