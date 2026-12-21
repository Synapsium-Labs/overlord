#!/usr/bin/env bash
# set-webhook.sh — point the App's webhook at the runners' endpoint (README, step 7), once `terraform apply` with
# runners_enabled has created it. Operator-run, from deploy/ci-runners/ with TF_DATA_DIR and AWS_PROFILE set. The
# App's webhook secret is the one GitHub made from the manifest and store-app.sh put in SSM, so only the URL changes.
#
# Authenticates as the App itself (PATCH /app/hook/config takes an App JWT): it reads the App's id and key from SSM
# into files only you can read, signs a 9-minute JWT with openssl, and passes it to curl in a header file, never on a
# command line. Prints no secret.
set -euo pipefail
prefix="${CI_RUNNERS_PREFIX:-ci-runners}"
P="/github-action-runners/$prefix/app"
url="$(terraform output -raw webhook_endpoint)"
case "$url" in https://*) ;; *) echo "set-webhook.sh: no webhook endpoint yet (apply with runners_enabled first)" >&2; exit 1 ;; esac

umask 077
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }

aws ssm get-parameter --with-decryption --name "$P/github_app_id" --query Parameter.Value --output text > "$T/id"
aws ssm get-parameter --with-decryption --name "$P/github_app_key_base64" --query Parameter.Value --output text \
  | openssl base64 -d -A > "$T/key.pem"

now="$(date +%s)"
header="$(printf '{"alg":"RS256","typ":"JWT"}' | b64url)"
payload="$(printf '{"iat":%d,"exp":%d,"iss":"%s"}' "$((now - 60))" "$((now + 540))" "$(cat "$T/id")" | b64url)"
signature="$(printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -sign "$T/key.pem" -binary | b64url)"
printf 'Authorization: Bearer %s.%s.%s\n' "$header" "$payload" "$signature" > "$T/auth"

jq -n --arg url "$url" '{url: $url, content_type: "json", insecure_ssl: "0"}' > "$T/body.json"
curl --fail --silent --show-error -X PATCH -H @"$T/auth" -H 'Accept: application/vnd.github+json' \
  --data @"$T/body.json" https://api.github.com/app/hook/config > /dev/null
echo "set-webhook.sh: the App's webhook now points at the runners' endpoint"
