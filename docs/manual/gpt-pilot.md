# GPT lane diagnostics and offline comparisons

Use **Accounts → GPT lane diagnostics** on a managed ChatGPT lane. Open that lane’s
`bridge.stats.json` locally. The viewer checks the lane ID and snapshot version. It
does not upload the file. Keep the raw file private even though it excludes messages.
The snapshot is cumulative across restarts. Check the timestamp before comparing two
exports. Older bridges do not collect all counters.

A replay hit means the store found reasoning for a historical call or text item.
An empty text row had no reasoning to replay. A miss can mean an expired entry,
an unreadable entry or a tool call that had no attached reasoning. A local hit
does not guarantee that the upstream retained the reasoning. The viewer counts
prefix and model mismatch removals separately. Several removals can occur in
one response. The input change rate counts each affected response once.
Reported service tiers describe replies, independently of requested markers. A successful compaction counts
a request with the compaction marker that completed successfully.

## Interpreting failures

After three continuations, a fourth unfinished response ends the request with
`continuation-cap`. A streaming client keeps the text already sent and gets an error
frame without a normal stop. A buffered client gets HTTP 502 with retries disabled.
Check the worker’s last verified step before resuming. The bridge counts one failed
message and one cap event. The per-request record retains the cap reason.

The reader queues up to 64 chunks of at most 16 KiB. `feed-backpressure` counts
upstream responses where the reader waited for space. `feed-half-full` counts
responses that reached half capacity without waiting. These bounds apply to the
queue alone. A large individual event or buffered response can still need more memory.

## Context experiment

The estimator compares observed input with the pre-update prediction. It skips
images, continued turns, and samples below 1,000 tokens. Counters group actual
input as below 95%, within 95–105%, above 105% through 120%, or above 120%
of predicted input. The comparison always uses the unguarded estimate.

An optional file named `bridge-context-guard` in the direct lane directory enables
a margin on count and overflow estimates. After eight eligible samples, the
bridge uses the 90th percentile of the last 32 actual-to-predicted ratios per
route and model, bounded between 1 and 1.25. The sample history resets at restart.
Remove the marker to restore the ordinary estimate. Compare refusals, compactions
and accepted task cost on an evaluation lane before changing any fleet defaults.

## Offline pilot

`deploy/gpt_pilot.py` prepares jobs and scores exported observations. It has no
launcher or credential access. Use a manifest such as this one with immutable
task snapshot IDs and a model and wrapper from the evaluation environment.

```json
{"tasks":["snapshot-1","snapshot-2"],"model":"fixture-model","wrapper":"fixture-lane","effort":"high","seed":42,"guidance":true}
```

```sh
python3 deploy/gpt_pilot.py manifest.json > jobs.jsonl
python3 deploy/gpt_pilot.py manifest.json --runs runs.jsonl
```

Each task has three slots. A uses native Codex with its default effort. B uses
the lane’s explicit effort. The optional guided arm adds a short instruction
about tool use, verification and handoffs. Each job has an argument vector
and correlation ID. Native jobs use the ID externally. Lane jobs pass it to
the client. The evaluation host must provide identical prompts on stdin,
independent clean worktrees, isolation, pinned clients and external grading.

Supply one JSON object per job in `runs.jsonl` with the job’s `session` and
`model`, booleans `passed` (tests) and `reviewed` (independent approval),
nonnegative `wallMs`, `weeklyPoints` (percentage points consumed),
`toolErrors`, `compactions`, and an `events` array. For A use the native
exec JSON events. For B and guided use the session’s ordered version-1
bridge request rows from the opt-in request record. Keep exports private.
Never enter zero for an unknown measurement. The report counts wins and
losses against A within each slot and charges rejected runs to the arm’s
total cost. Missing usage and unverified lane settings limit interpretation.

The report is descriptive. It cannot certify parity. For live runs follow the
[approved evaluation design](../superpowers/specs/2026-11-13-gpt-lane-parity-eval-design.md),
including account isolation, signed window, spend limits and stop rules.
A working production lane alone does not establish these controls.
