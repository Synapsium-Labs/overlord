#!/usr/bin/env bash
# new-app.sh <org> — open GitHub's "create an App from a manifest" page for <org> with manifest.json, in your browser.
# Operator-run, from your own machine (README, step 2). Nothing secret passes through this script.
#
# After you confirm on GitHub, it redirects to a local address nothing listens on, so the browser shows an error page
# whose address holds `?code=…`. Copy that code (it is valid for one hour and is exchangeable for the App's private key,
# which is why the redirect goes nowhere but your own browser) and run store-app.sh with it.
set -euo pipefail
org="${1:?usage: new-app.sh <org>}"
here="$(cd "$(dirname "$0")" && pwd)"
command -v jq >/dev/null || { echo "new-app.sh: jq is required" >&2; exit 2; }

umask 077
page="$(mktemp -d)/new-app.html"
manifest="$(jq -c . "$here/manifest.json" | sed -e 's/&/\&amp;/g' -e 's/"/\&quot;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g')"
cat > "$page" <<HTML
<!doctype html>
<meta charset="utf-8">
<title>Create the spot runners' GitHub App</title>
<form id="f" method="post" action="https://github.com/organizations/$org/settings/apps/new">
  <input type="hidden" name="manifest" value="$manifest">
  <button type="submit">Create the App on GitHub</button>
</form>
<script>document.getElementById('f').submit()</script>
HTML
echo "new-app.sh: opening $page"
if command -v open >/dev/null; then open "$page"; elif command -v xdg-open >/dev/null; then xdg-open "$page"; else echo "open $page in your browser"; fi
