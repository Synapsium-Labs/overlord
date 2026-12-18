# Start-lane follow-ups: what two reviews left (Overlord wave 397, run 6319)

Ticket `overlord-failed-start-leftovers`. No spec and no plan of its own: the brief, the two review reports (review 6204 of
wave 392, #5157; review 6273 of wave 394) and the code's comments are the plan. The issued block is 9923 to 9928; this wave
uses one number, 9923, below. Departures that change nothing a reader sees are named by slug only. Where a report and the
shipped code differ, the code governs, and each place is said below.

## What was built

### Review 6204

- **F1, a body whose stop is still owed keeps its row** (the coordinator's ruling, call 6323). Before: `fleetListed`
  (`server/src/roleOf.ts#fleetListed`) listed an Overlord body only while the designation bound it or waited on it, so a body
  whose stop had failed, and which may still be running, had no row in `GET /api/fleet` or `/ws/fleet`. After: it also lists a
  body the designation still owes a stop (`stopsOwed` on the designation row). It hides only a body the designation neither
  binds, nor waits on, nor owes a stop. The Settings card and Retire are unchanged; no file outside `roleOf.ts` decides it.
  How (9923, slug `owed-ids-ride-the-fact`): the decider reads only the designation fact the console's list already passes it
  (`server.ts#consoleListed` calls `fleetListed` with `readDesignationOnce`'s fact), so the fact carries the owed ids. The row
  arm of `DesignationFact` gains a required `stopsOwed`, filled by its one narrowing, `designationFactFrom`, from the row as
  read. Required, not optional, so every hand-built fact had to say it: the type checker named six test files, each given
  `stopsOwed: []` (one of them, `server/test/sim/renewalDeciderSets.ts`, claimed by wave 396, after a peer packet its holder
  answered yes). No other reader of the fact reads the new field, so every other lane, the gate included, decides as before.
  Red first: two cases in `server/test/overlord-fleet-rows.test.ts` (the decider, and a running, unheld body with its stop owed
  through `GET /api/fleet` and `/ws/fleet`) were red on `main`, 2 of 17.
- **F5, every arm of `GET /api/fleet`.** Three test-only cases in `overlord-fleet-rows.test.ts` reach the arms the earlier
  case did not: the link-down snapshot, the served watcher listing, and the unlistable registry (which serves the last-known
  snapshot). Each is fed rows that hold every body and must answer the coordinator and the bound body only; each also checks
  it is the arm it names (`stale` with `downSince`, `ageMs`, `stale` with neither). The route has no other arm: a link down with
  no snapshot falls to the arms below it. `server/src/server.ts` is not edited.
- **F7.** The lost space in `roleOf.ts` is back.
- **F8, one owner for the title.** `server/src/coord/overlordBody.ts` imports `OVERLORD_TITLE` from
  `shared/overlord-designation.ts` and its private copy is gone. The guard is a block in
  `server/test/single-definition/core-vocab.test.ts`: the title is declared in one file of the four source trees, the adapter
  imports it and passes it to the named create, and a control plants a copy and sees it.
- **F9, the Rebind body's first prompt.** A test-only case in `server/test/overlord-start-card-order.test.ts`: a body bound,
  a rebind attempt written through the store's own writers, its start reported, then two generations-lane passes. The first
  pass mints and plans exactly one `first-prompt` act, for the new body, and types it once; the second mints nothing and plans
  no first prompt. `generationsLane.ts` is not edited. Slug `rebind-pin-by-act-kind`: the second pass does type a second line,
  the lane's `renudge-card` act (the body never read its card in the case), so the case counts the `first-prompt` acts a pass
  plans rather than the lines typed.

### Review 6273 (none blocking)

- **F1.** The describe title and comment in `server/test/ccd-launch-surface.test.ts` now name the union arm of
  `SETTINGS_UNION_JQ` and the order the composers run in (browser lane first, the row merged over it). The comment cites the
  reviewer's base-wins measurement rather than claiming one of mine.
- **F3.** "As the fleet launches it" is gone from `server/test/delegation-rig/README.md` and the case title and comment in
  `server/test/delegation-rig-w0.test.ts`, and the comment in `server/test/kit-live-argv-scenario.test.ts` says why ccd's list
  there is the row's alone (the harness pins the browser default on). Each now says "the row's plugin keep-off".
- **F4.** The lost space in `delegation-rig-w0.test.ts` is back.
- **F5.** The `RESEARCHER_SURFACE` comment in `shared/fleetRoles.ts` says `pluginsOff` is below, not on the next line.

## Findings kept, with the reason

- Review 6204 F2, F3, F4 and F6: known limits, as ruled (call 6063).
- Review 6273 F8: accepted, as ruled (call 6215).
- Review 6273 F2, F6 and F7: note corrections, written below for the fold; the wave-394 note and plan are not edited here.

## Mutant table

Each mutant was applied alone and the tree restored exactly (`git diff` of the file empty afterwards); suites ran through the
fleet's test wrapper with two workers.

| Mutant | Suite | Red |
| --- | --- | --- |
| `fleetListed` ignores the owed ids (the decider as on `main`) | `overlord-fleet-rows` | 2 of 17, the two F1 cases, measured before the change |
| `designationFactFrom` drops the owed ids (`stopsOwed: []` always) | `overlord-fleet-rows`, `role-of` | 2 of 74: the narrowing case and the HTTP case (the decider's own cases build their facts by hand) |
| `GET /api/fleet` without its `preSerialization` hook, its last `return` filtered instead | `overlord-fleet-rows` | 3 of 20, the three arm cases |
| the private title copy back in `overlordBody.ts` | `single-definition/core-vocab`, the title block | 3 of 3 (the control too: it then counts two) |
| the lane plans no first prompt for a body whose identity is its own id and whose role is `overlord` (a rebind body) | `overlord-start-card-order` | 1 of 4, the rebind case only |

The two source mutants in files this wave may not edit (`server.ts`, `generationsLane.ts`) were made in place for one run each
and restored with `git checkout`; neither file is in the diff.

## Suites run before the push

Through the fleet's test wrapper, two workers, from `server/`, at the commit pushed:

- Every suite this wave touches, the Overlord start, restart, designate, rebind, auto-start, gate and body suites, the
  continuity generations suites and every suite that imports a changed set file: 65 files, 2142 passed, 1 skipped.
- `test/sim`, `test/rings`, `test/single-definition`: 84 files, 2887 passed, 1 skipped, 4 red. Two were 20 s timeouts under load
  (`single-definition/advance-switches` and `docs-ring`, one whole-tree scan each) and pass alone, 142 of 142. Two are the
  `pwa/src/face/mood.ts` mutation floors, which cannot load `@overlord/ui` in a worktree with no ui install: unmeasured here,
  and no PWA file is in the diff.
- `growth-caps`, `growth-check`, `anchors`, `citations`, `oss-metadata`, `ccd-contexts`, `deviation-refs` (after fetching
  `main`): green. `typecheck-tests` cannot load `typescript` on this box: unmeasured here, left to CI.
- Typechecks of the server and the server tests: no error outside `agent/src`, whose lines are the missing agent install's.
  The PWA typecheck was not run here (no ui or pwa install); CI's runs it.

The pull request's first run was red on one suite this list did not run: `watcher-quiet-census` (D-8140) found that the
served arm's case built a fleet watcher without quieting it. The case now registers `quietAtTestEnd`, and the census and
`overlord-fleet-rows` pass together, 24 of 24.

## Departures by slug

- `owed-ids-ride-the-fact` (9923): above.
- `rebind-pin-by-act-kind`: above.
- `arm-cases-feed-whole-rows`: each arm case feeds the arm rows that hold every body (a saved snapshot, a mocked listing), so a
  filter left off that arm is seen; the served arm's listing is the watcher's own fresh tick with its rows replaced.

## Slips

- `roleOf.ts` was first edited by a scripted rewrite rather than the file tools; the result is the same diff, and every later
  edit went through the file tools.

## For the ledger fold

- **Review 6273 F2.** In the wave-394 note, the second F1 mutant (the plugin set to `true` in both committed rows) reds at
  each new case's own row precondition, so it proves the committed row, not ccd's composition. Only the union-arm mutant proves
  the composition. The new cases' `enabledPlugins` and skip-env assertions repeat the earlier Overlord case's; what is new is
  the researcher's row-to-line check and the browser-servers assertion.
- **Review 6273 F6.** In the wave-394 note's re-measured table: the launch-env switch mutant also reds the two Overlord cases
  of `kit-live-argv-scenario`, which run the rig's print-launch and so validate the scenario; that suite is outside the eight
  the table measured, and it is the one CI showed red. The per-mutant totals count those eight suites only. The base-wins
  variant of the union arm was not written down; the reviewer's first-list-wins variant gave the same 2 of 76.
- **Review 6273 F7.** "The row's settings merge last" holds among the settings composers that run before the row's. The kit
  composer runs after it in `_spawn_start` and merges hooks, the status line and env over it, but neither `enabledPlugins` nor
  `deniedMcpServers`, so the conclusion stands.
- **Review 6204 F1, the hide rule D-9848 states.** It now reads: a body the designation neither binds, nor waits on, nor owes
  a stop has no row; a body owed a stop keeps its row until the stop is done (9923).

## Known limits

- A body owed a stop is listed whether it is running or not: the list does not read liveness, as before. Its row shows what
  the assembly measures (a dead pane reads dead) until the stop is done and its id leaves `stopsOwed`.
- The F5 cases pin the four arms the route has today. A fifth arm added later is covered by the hook, not by a case.
- The typecheck of the server tests also compiles `agent/src`, which reports missing modules in a worktree with no agent
  install; those lines are this worktree's, not the change's, and CI's install has them.

## Waves left

None from this wave.
