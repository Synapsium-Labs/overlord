#!/usr/bin/env bash
# The spot runner's pre-job hook (ACTIONS_RUNNER_HOOK_JOB_STARTED, set in the runner's .env by provision.sh). The rule
# is job-policy.mjs's, baked from main into the image; the expected repository is the file provision.sh wrote, so no
# variable a workflow sets can move it. The runner does not use the line above: it starts this file with `bash -e`.
#
# A refusal STOPS the job, by killing this script's parent, the runner's worker process (same user). Exiting 1 is not
# enough: it marks the job failed, but the runner goes on to later steps with `if: always()` or `if: failure()`, and to
# actions' `pre:` scripts, so a refused workflow would still run its code. Only the policy's exit code 0 together with
# its admitted line lets the job go on: Node also exits 0 for an empty policy file, which decides nothing.
# No `-e`, whatever the runner passes: a failing command must not end this script before the kill. Nor must a signal.
set +e
trap '' HUP INT TERM PIPE
unset CCRC_POLICY_EXPECTED_FILE
# A child, never `exec`: this script must outlive the policy.
out="$(/opt/ccrc-ci/node/bin/node /opt/ccrc-ci/job-policy.mjs hook)"
code=$?
[ -n "$out" ] && printf '%s\n' "$out"
[[ "$code" -eq 0 && "$out" == 'ci-runners job policy: admitted: '* ]] && exit 0
# The policy prints its own refusal; when it could not, this does.
case "$out" in
  'ci-runners job policy: refused: '*) ;;
  *) printf 'ci-runners job policy: refused: the policy ended with status %s and gave no verdict\n' "$code" ;;
esac
# Time for the runner to upload the line above before its worker dies.
/usr/bin/sleep 5
kill -KILL "$PPID"
exit 1
