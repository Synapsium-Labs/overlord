# Plan: a restart ends only the conversation that was checked (host half)

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670), [host half #6032](https://github.com/Synapsium-Labs/overlord/issues/6032) · [Specification](../specs/2027-01-01-restart-host-identity-guard-design.md)

Live renewal stays off, and no server code sends the new flag.

## Slices

```horkos-slices
slice: restart-identity
  scenarios: TBD-restart-named-conversation, TBD-restart-plain-resumed, TBD-restart-other-refused, TBD-restart-record-unproven, TBD-restart-lock-refused, TBD-restart-old-supervisor, TBD-late-writer-skips, TBD-restart-name-moved, TBD-restart-put-back-unproven, TBD-restart-back-retry, TBD-restart-back-asleep, TBD-create-refused-retries, TBD-create-undone
```

## Delivery

Three pull requests, each from `main` after the one before it has merged.

1. **Specification and plan**, with no code and no tests.
2. **Tests only.** `server/test/ccd-hibernate-expect-uuid.test.ts` as strict expected failures, fixture homes only, with the slice's Promise delta and its IDs. Without the markers, each scenario fails on `main` for the missing behaviour, and its controls pass.
3. **Implementation**, in `ccd/ccd`:
   1. `_conv_lock`, `_conv_unlock` and `_conv_name`, and every line that wrote the name moved onto `_conv_name`. Each caller reads the name before its source and gives `_conv_name` the check of that source.
   2. `cmd_ws_add` and `cmd_start` take the lock before they create anything, and undo only their own work when the name cannot be written. `cmd_ws_add` asks again under the lock that the slug is free, and removes a worktree only after it has proved that it is its own and holds nothing, ignored files included. Every hop of the tick compares the end of the transcript again under the lock. The three later refusals of `cmd_ws_add` about the account stay as they are.
   3. `--expect-uuid` in `cmd_hibernate`, the check that the active unit's main process is a supervisor that takes the lock, and the last comparison with its strict reading of the live record. `cmd_supervise` records itself when it starts.
   4. The last answer: the name asked again after the wake, the put-back read back, and exit 8 or 5 when anything is not proven. An account that another command moved meanwhile stays, in every arm. A plain `--roll` asks for no receipt.
   5. The capability word, the journal word and its sentence, and the functions' rows and edges in the context map.
   6. The three refusal words in `server/test/continuity-owed-check.test.ts`, for both roles: additions only, in a commit of their own.
   7. Fault checks: each rule, each writer's lock and each second check removed one at a time. Every removal turns a case red.
   8. The growth waiver, the Promise sync, and the expected-failure markers removed.

The server half is a later pull request. It sends the flag with the conversation the renewal began with, requires the capability word, names the three new refusal words, ends the renewal on exit 4, no longer says for exit 7 that the session keeps working on its old conversation, and stores exit 8 as an answer that is never tried again. Both halves are needed before any live renewal, and so is a host whose supervisors were all restarted on the new code, with the evidence for each session that section 2b of the specification names.

## Deviations found

- **D-10089** — The growth waiver for `ccd/ccd`. The implementation adds more net code lines than the limit of 40. The guard, and its receipt, success and put-back arms, must sit in the verb that stops and starts the session, and the lock must sit in the functions that write the name. The waiver is `server/test/growth-waivers/D-10089-ccd-ccd.json`. It comes with the implementation and covers exactly the count of that pull request's final head.
