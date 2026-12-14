#!/usr/bin/env bash
# Deploys KIKI's API (backend/) to Google Cloud Run, built from source with backend/Dockerfile.
#
# Usage: GCP_PROJECT=my-project GCP_REGION=us-central1 ./scripts/deploy-api.sh
#
# Settings and secrets (DATABASE_URL, STRIPE keys, ANTHROPIC_API_KEY…) are set once in Cloud Run (see LAUNCH.md §3)
# and kept on every deploy; this script never sees them.
#
# Built in:
# - --session-affinity: a team's KIKI Studio live-editing connections (WebSockets) land on the same instance, so
#   everyone in a site shares one "room" (app/api/studio_live.py).
# - --timeout 3600: WebSocket connections may stay open up to 60 minutes (Studio reconnects by itself after that).
set -euo pipefail
: "${GCP_PROJECT:?Set GCP_PROJECT}"
: "${GCP_REGION:?Set GCP_REGION (e.g. us-central1)}"
SERVICE="${SERVICE:-kiki-api}"

cd "$(dirname "$0")/../backend"
gcloud run deploy "$SERVICE" \
  --project "$GCP_PROJECT" \
  --region "$GCP_REGION" \
  --source . \
  --session-affinity \
  --timeout 3600 \
  --concurrency 80 \
  --cpu 1 --memory 1Gi \
  --min-instances 1 \
  --allow-unauthenticated   # the API does its own sign-in; Cloudflare stays in front (LAUNCH.md)
gcloud run services describe "$SERVICE" --project "$GCP_PROJECT" --region "$GCP_REGION" \
  --format='value(spec.template.metadata.annotations."run.googleapis.com/sessionAffinity",spec.template.spec.timeoutSeconds)'
