# Kit wave 23 (5a.1): the gateway's twg arm

**Task note** · 2026-12-19 · Run 6455 (PR A) · Plan: `docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md` · Spec:
`docs/superpowers/specs/2026-11-27-kit-design.md` (K17, §5, §5.1) · Earlier note: `docs/superpowers/programs/kit/w5a-twg-measure.md`

## In short

The coordinator approved the plan with ten amendments (mail 68037), and they are folded into the plan. Three later mails
changed two of them and named two departures (68045, 68059, 68065). The wave is three pull requests and one staging run.
This run, 6455, is PR A (the server and the console). PR B (test box) and PR C (fleet box) are runs of their own under wave
23. All three land Shadow; only the Live arm of the new row, `kit-gateway-cli`, waits for the staging run.

## For the ledger

- Deviations defined: D-9982 (the server parses argv), D-9983 (the cli service's package is a store package), D-9984 (no
  credential where sessions run: local mode, or an agent link measured `same-host`), D-9985 (the server checks the reviewed
  pin; the test box checks the release), D-9986 (the forwarding command's `PATH` is measured first), D-9987 (staging on the
  test box, not server-side). The block's last two numbers, 9988 and 9989, are unused so far.
- Named departures, ruled by the coordinator, no number: `twg-host-reads-link-kernel` (mail 68065) and
  `twg-release-address-in-pr-b` (mail 68059). Both are written out in the plan's Deviations section.
- A8 is amended (mail 68045): the platform is measured at run time (`process.platform` and `process.arch`), with no box read
  beforehand. `twg-platform-unsupported` refuses on any box that is not `linux-x64`.
- The coordinator raised the seven staging acts (plan, Point 8) as one operator item on 2026-12-19.
- The journal (Decision 9, amended by A5) is a new table, `kit_gateway_calls`, written from the gateway record's one record
  point, with its "legitimately different" reason against the Linear write journal recorded in the plan. Its migration is
  appended at the end of `MIGRATIONS` at build time (A6).
- Measured while folding A1: `node-pty` 1.1.0 always adds `PWD` and `TERM` to its child's environment. Every run of the
  binary, the runner's and the sign-in's alike, goes through one exec form (`twgExecOf`): the system's `env` program with `-i`,
  `-C` the call directory, and the seven names. Under a real pty, the binary sees exactly the seven, with no `PWD` and no
  `TERM` (`twg-sign-in.test.ts`). Whether the real `twg login` works without `TERM` is a staging question (§4.1).
- Measured at build: the spawner census holds `server/src` at eight spawners, and the count may only fall. So the sign-in
  adds no `node-pty` call. `server/src/pty.ts`'s one call moved into `ptySpawn`, which the drawer's `attachPty` and the
  sign-in both use, and the census row moved with it.
- Measured at build: the release's download address is not in the repository (wave 22's note writes it as `…/cli/…`). PR A's
  placement takes it as an argument, and PR B pins it.
- Measured at build: the isolation word's `hostRelation` answers only `same-host` or `unmeasured`. So the arm reads the link
  kernel instead (`twgHostOf`). `unproven` and `forwarded` mean "the agent is not on this box's addresses", never a proof of
  another host.

## Mutants

Measured on 2026-12-19 on the committed tree (0558d01494). Each mutant was applied with the edit tool, its suites run through
`ccrc test`, and the original restored before the next. 43 mutants: 42 planned, plus S1b. 42 killed and one equivalent.
- Killed: the parse (file options, path prefixes, heads outside the table, empty text), the grant (hand write, role), the exec
  form (`-i`), the environment (an eighth name), the outcome classes (AUTH_REQUIRED against AUTH_INVALID), the projection
  (`remediation` kept), the mask, the device prompt (origin, extra query, a differing code), `twgRunAnswerOf`, `twgCheckOf`,
  the verdict (grant, tool, parse word), the budget (`run` spending), the door (its own lane, help from the manifest, its own
  ring), the placement (redirect off origin, SHA-256, streamed cap, platform), the binary check (write bit), the slot
  (loose mode), the runner (call directory removed, busy, invalidate), the sign-in (cancel stops the group; `n` sent once),
  the arm (manifest id, unmeasured host, unpassed staging), the doors (step-up, the pre-check), and the spawner's stderr cap.
- X5 (the binary check's symbolic-link line) survived the first pass, because the not-a-file check behind it also refuses a
  link. The test now asserts the reason word, and the mutant is killed (1 failed of 42).
- Equivalent: S1. The `n` guard's `!nSent` is redundant behind the early return for a sent `n`. Removing both (S1b) is killed.
- `if (false && fileOptions.includes(flag))` was mutant P1, applied for one run and restored. The invariant the background
  security review suggested, that no manifest input flag is a file option, is already pinned by `twg-vocab.test.ts`.

## Slips

- Two tree edits went around the file tools: this run's own edit of `continuity-generations-store.test.ts`' pinned lane
  list (a python rewrite), and a subagent's edit of two JSON literals in `twg-routes.test.ts` (`sed`). Both were reviewed in
  the diff and are tested.

## Gaps named for the Live switch item

- `unproven` arms Live: the agent is not on this box's addresses, but no separate kernel is proven (ruling F1 stands).
- The real `twg login` without `TERM`, and the release address, are staging's and PR B's to measure.

## Where things stand

**Done in PR A (committed)**
- Task 1: the vocabulary (`shared/twgManifest.ts`, the `twg` gateway row, `TWG_REFUSALS`, the `kit-gateway-cli` lane row).
- Tasks 2 and 3: the parse, grant, argv, environment, exec form and help (`twgPolicy.ts`); the outcome classes, the answer,
  the projection and mask, the update policy and the contract check (`twgOutcome.ts`).
- Task 4: the stdin spawner keeps stderr up to an optional cap; the runner (`twgRunner.ts`).
- Task 5: the slot, the binary's check and the placement (`twgBinary.ts`), with the address left to PR B.
- Task 6: the sign-in step decider and the sign-in under the pty (`twgSession.ts`), through the one pty spawner.
- Task 7 (in part): the gateway verdict's cli order, the call door's cli arm and its own ring, a run spending the budget.
- Task 8 (in part): the arm decider (`twgArm.ts`), the sign-in door's pre-check, Check's reading, and the doors file.

**Waiting on wave 25 (#5318, claim 11498; A7, mail 68066)**
- The journal's migration and `GatewayJournal` (Task 7), the doors' registration in `server.ts` and their census set
  `KIT_TWG_DOORS` (Task 8), the Services row (`shared/kit.ts`, Task 9), and `kitWords.ts` (wave 25's claim 11499, Task 9).

**Later**
- PR B's and PR C's tasks are expanded in their own runs once PR A lands (A9).
