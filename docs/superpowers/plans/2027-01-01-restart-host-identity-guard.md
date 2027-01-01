# Plan: a restart ends only the conversation that was checked (host half)

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670) · Design: [spec](../specs/2027-01-01-restart-host-identity-guard-design.md)

One pull request, `ccd/ccd` and its tests. Live renewal stays off, and no server code sends the new flag.

1. **Red tests** in `server/test/ccd-hibernate-expect-uuid.test.ts`, fixture homes only: the cases of the spec's section 6, red on `main` with their controls green.
2. **The lock and the one writer** in `ccd/ccd`: `_conv_lock`, `_conv_unlock` and `_conv_name`, and every line that wrote the name moved onto `_conv_name`. Old lock files go with the other per-session locks.
3. **The guard** in `cmd_hibernate`: `--expect-uuid`, and `_conv_expect` right before the journal row.
4. **The last answer** in `cmd_hibernate`: `_conv_own` before the new name is written and again after the wake, with exit 8 for a caller that passed the flag and exit 5 for one that did not.
5. **The registrations:** the capability word, the journal word and its sentence, and the functions' rows and edges in the context map.
6. **Fault checks:** each guard, and each writer's lock, removed one at a time; every removal turns a case red.

The server half is a later pull request, after #6019: it sends the flag, requires the capability word and stores exit 8 as an answer that is never tried again. Both halves are needed before any live renewal.

## Deviations found

- **D-10089** — The growth waiver for `ccd/ccd`. The change adds 60 net code lines against a limit of 40. The guard, and its receipt, success and put-back arms, must sit in the verb that stops and starts the session. The waiver is `server/test/growth-waivers/D-10089-ccd-ccd.json` and covers exactly that count.
