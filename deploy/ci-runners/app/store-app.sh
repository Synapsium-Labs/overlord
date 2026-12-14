#!/usr/bin/env bash
# store-app.sh <code> — exchange the manifest code for the new App's credentials and write them straight into the
# three SSM parameters Terraform created with a placeholder (README, step 5). Operator-run, from your own shell, with
# AWS_PROFILE naming the runners' account and `gh` logged in. Prints no secret: the App's id, key and webhook secret
# go from GitHub's answer into files only you can read, from there into SSM, and the files are deleted.
set -euo pipefail
code="${1:?usage: store-app.sh <code from the redirect address>}"
prefix="${CI_RUNNERS_PREFIX:-ci-runners}"
P="/github-action-runners/$prefix/app"
command -v jq >/dev/null || { echo "store-app.sh: jq is required" >&2; exit 2; }

umask 077
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

gh api -X POST "app-manifests/$code/conversions" > "$T/app.json"
jq -er .id "$T/app.json" | tr -d '\n' > "$T/id"
jq -er .pem "$T/app.json" | openssl base64 -A > "$T/key"
jq -er .webhook_secret "$T/app.json" | tr -d '\n' > "$T/webhook-secret"

aws ssm put-parameter --overwrite --name "$P/github_app_id" --type SecureString --value "file://$T/id" >/dev/null
aws ssm put-parameter --overwrite --name "$P/github_app_key_base64" --type SecureString --value "file://$T/key" >/dev/null
aws ssm put-parameter --overwrite --name "$P/github_app_webhook_secret" --type SecureString --value "file://$T/webhook-secret" >/dev/null

slug="$(jq -r .slug "$T/app.json")"
echo "store-app.sh: wrote $P/github_app_id, github_app_key_base64 and github_app_webhook_secret"
echo "store-app.sh: now install the App on the one repository: https://github.com/apps/$slug/installations/new"
