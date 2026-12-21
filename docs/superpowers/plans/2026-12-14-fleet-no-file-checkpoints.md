# Fleet roles launch without file checkpoints

## Why

Claude Code writes a `file-history-snapshot` record into the transcript at every prompt. Each record carries the
session's whole tracked-file map, so a long-lived session's transcript grows with every prompt times every file it has
ever touched. Measured on one fleet over seven days: 3.3 GB of such records in the transcripts of one lane's sessions;
the largest transcript was 2.19 GB, with 3,983 snapshots of about 278 KB, each tracking about 1,059 files. Every resume
and renewal reads the transcript back, and every account swap carries it.

The records exist for `/rewind`, which no fleet session is given. Nothing in ccrc reads file history.

## Change

`shared/fleetRoles.ts` gives the coordinator, worker, reviewer, auditor and replay rows
`CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING=1` in their launch profile's `env`; `ccd/lib/launch-profiles.json` is the
projection, regenerated. ccd already renders a row's `env` at every spawn whose route names a `profile`, so ccd's code
does not change.

- `plain` keeps checkpointing, for an operator's own session and its `/rewind`.
- The Overlord and the research body edit nothing (their surfaces deny the edit tools), so their rows, and the digests
  the sandbox check pins, stay as they are.

Measured with Claude Code 2.1.347 in print mode with SDK checkpointing on: an edit wrote one `file-history-snapshot`
record; with `CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING=1` as well, it wrote none.

A session takes the change at its next spawn. Existing transcripts are not touched.

## Not changed

The swap's transcript carry still copies. Its rule is deliberate (`ccd/ccd#_swap_carry_jsonl`): the transcript is the one
file that is appended to, so a link would grow a conversation in the source account, and a rename would move the file
before the swap is proven. With snapshots gone, what it copies stops growing.

## Deviations found

- **D-9720** (`fleet-no-file-checkpoints`): the launch profiles' short-lived rows were "auto memory off and nothing else"
  (H14), and the coordinator's row set no environment. They now also turn file checkpointing off, because its snapshots
  grew long-lived transcripts without bound. `plain`, the Overlord and the research body are unchanged.
