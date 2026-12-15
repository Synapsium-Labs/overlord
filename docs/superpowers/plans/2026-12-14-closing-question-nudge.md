# The closing-question nudge

## Why

A fleet coordinator that ends its turn with a question in its pane leaves the question where nobody reads it, then sits
until the next mail arrives. Measured on one fleet over seven days: 53 turns of one lane's sessions ended with a question
to the operator and no Waiting-on-you item, followed by 85 idle hours; 33 of them came from one coordinator. The same
measure on the other lanes: 10 turns, 1.6 hours.

## Change

- `ccd/lib/transcript.jq` gains `turn_close_ask`. It reads the turn the newest main-thread prompt opened (`tr_find`), takes
  the closing paragraph of the turn's last assistant text, with trailing blanks and markup cut, and answers one of four
  words: `ask` (it ends with `?` and no Bash call of the turn ran `ccrc-api` to raise an item or send mail), `answered`
  (it ends with `?` and the turn did one of those), `no`, or `unmeasured` (no prompt in the window).
- `ccd/session-hook.sh` gains `_hook_ask_nudge`, called after the turn-end report at a main-thread `Stop`. Its gate: a
  registry `profile` of `coordinator`, `worker` or `reviewer`; no door (the Overlord has its own reply arm); the row
  stands; not already continuing from a Stop block (`stop_hook_active`); and no `$REG/ask-nudge-off`. On `ask` it prints one
  Stop block, so Claude Code continues the same turn with its reason:
  - a coordinator: raise it as a Waiting-on-you item (`ccrc-api items raise <programme>`, with options and a
    recommendation), or mail it to a peer, then end the turn;
  - a worker or reviewer: mail it to the coordinator, then end the turn.
- The read is the turn-end arm's: `tail -c REPLY_READ_MAX_BYTES` of the transcript, each step bounded by
  `REPORT_TIMEOUT_S`. Every other path prints nothing.
- A question that went by mail is answered, so it is never nudged. A paragraph that asks and answers itself does not end
  with `?`, so it is not nudged.

## Deviations found

- **D-9721** (`closing-question-nudge`): the session hook printed on SessionStart, PreToolUse, PreCompact and two
  UserPromptSubmit arms only. It now also prints one Stop block, at a fleet coordinator's or child's main-thread Stop,
  when the turn ends with a question that neither an item nor a mail carried. `$REG/ask-nudge-off` turns it off.
