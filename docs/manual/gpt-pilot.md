# GPT lane diagnostics and offline comparisons

Use **Accounts → GPT lane diagnostics** on a managed ChatGPT lane. Open that lane’s
`bridge.stats.json` locally. The viewer checks the lane ID and snapshot version. It
does not upload the file. Keep the raw file private even though it excludes messages.
The snapshot is cumulative across restarts. Check the timestamp before comparing two
exports. Older bridges do not collect all counters.

A replay hit means the store found reasoning for a historical call or text item.
The bridge scopes text and phase by session and, when present, Claude Code agent ID.
This keeps identical replies from a parent and its subagents separate. Calls still
use their unique call IDs. Older shared text rows remain readable by the parent
until replaced or expired. Subagents start with cold text lookups after upgrade
because the old rows cannot be attributed to a specific agent.
If a response ends with reasoning and asks to continue, the bridge waits
for the next visible text or tool call in that client message before saving
the pending items. An interrupted attempt with no subsequent visible block
creates no replay entry for those items.
An empty text row had no reasoning to replay. A miss can mean an expired entry,
an unreadable entry or a tool call that had no attached reasoning. A local hit
does not guarantee that the upstream retained the reasoning. The viewer counts
prefix and model mismatch removals separately. Several removals can occur in
one response. The input change rate counts each affected response once.
Reported service tiers describe replies, independently of requested markers. A successful compaction counts
a request with the compaction marker that completed successfully.

## Checking a slow compaction

Compare changes in `outcomes` between two snapshots of the same lane. The
counters below overlap. Counting them together would inflate the failure rate.

* `compact-guide:applied` counts recognized Claude Code summary requests that
  received a soft 28,000-character target. `compact-guide:unmatched` counts
  other requests with the broader compaction marker. Check coverage after
  client upgrades. The bridge never clips a summary to meet the target.
* `compact-guide:within-target` and `compact-guide:over-target` count guided
  normal stops by total emitted text, including analysis and continuations.
  Explicit limits, tool use and refusals have separate stop counters.
  `compact-guide:empty` counts rejected empty handoffs. Review the resumed
  task for missing constraints even when the summary fits the target.
* `compact-failure:before-output` and `compact-failure:after-output` distinguish
  compaction errors counted as 5xx before and after the first text delta,
  including failures at the continuation limit. Buffered text counts too.
  Pings and empty continuations do not count as text.
* For a failed final stream after an upstream 2xx, `compact-stream:idle`
  indicates the bridge idle bound, `compact-stream:eof` an end without a
  terminal event, `compact-stream:read-error` a reader exception and
  `compact-stream:terminal-error` a terminal event the bridge treated as an
  error. These counters exclude recovered attempts and client disconnects.
  A suffix of `:near-900s` replaces the unsuffixed count when the final
  upstream attempt lasted 870 through 930 seconds. This timing alone cannot
  identify which service closed the connection.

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

## Investigating reasoning removals

The optional `bridge-prefix-probe` marker in a direct lane directory enables
an observation for each POST that starts while the marker exists. The bridge
compares the inputs before a replayed reasoning item with the request that
originally produced it. Only the first output item can establish a baseline,
and only if it is encrypted reasoning with an ID. The bridge keeps up to 4,096
keyed fingerprints in memory. They are scoped by cache key and model. No
fingerprint, prompt, item ID or response body is written by the probe.

Each comparison counts the first difference in this order.

1. **Instructions** covers the developer message and top-level instructions.
2. **Tools** covers definitions, tool choice and parallel calling.
3. **History** covers earlier messages, tool calls and results in wire order.
4. **Reasoning** means earlier reasoning content or its position changed.
5. **Stable** means these inputs matched. Other backend inputs can still differ.

**Unknown** means the original fingerprint was unavailable. **Unlinked**
means a reported removal could not be matched by item ID. A missing
transformation array supplies no comparisons. For each group the viewer shows
items reported removed for prefix mismatch over all comparable items in that
group. Other removal reasons can occur in the denominator. These are repeated
observations of items, not independent trials or evidence of causality.

**Probed responses with prefix removals** counts each observed upstream
response once, including responses with unlinked removals. One response can
remove several items. **First / repeat** counts only items with known origins.
The first removal of a tracked item increments the first counter. Subsequent
removals of that same item increment the repeat counter until eviction or
restart. A high repeat count can reflect one old item replayed many times.
These counters cannot establish how many user turns were affected.

**Replay responses with prefix removals** separates compaction requests
from ordinary requests using the bridge's compaction marker. Each denominator
includes only responses with a transformation list whose input carried at
least one encrypted reasoning item with an ID. Each response with a reported
prefix removal counts once, even if the removal cannot be linked to an item.
An empty list counts as an observation without reported removals. A missing
list supplies no evidence. Compare these groups before attributing losses
on long summary requests to ordinary tool use.

**Removals with both instructions and tools changed** is a subset of the
instructions group. Check this overlap before attributing losses to a prompt
change alone. The viewer omits these rows when no counts are available.

The probe adds a pass over input items and CPU cost for hashing. Removing
the marker stops new observations. Existing fingerprints expire on eviction
or process exit. Compare counter deltas for the observation window.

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
including the signed window, spend limits and stop rules. Section 3.5 allows
the small supervised pilot on an existing lane with a separate native sign-in,
fresh worktrees, source restricted to server/src and agent/src, and session
and time filtering of shared traffic. A full evaluation requires isolation
under section 3.4. This offline tool expects prefiltered exports.
