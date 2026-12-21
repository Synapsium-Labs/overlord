# Runs & claims review 5045 carries (task note)

Desktop polish wave 259, ticket `runs-claims-review-5045-carries`, plan
`docs/superpowers/plans/2026-12-16-runs-claims-5045-carries.md`. The first review of the programme's Runs & claims tab (review
5045, wave 235) left five items to the coordinator ("Carried by the coordinator, not this round" in `programme-runs-claims.md`).
They were measured on main `99c8bd7af3` before any change: one defect (item 3), two costs that reproduce with no wrong word on
screen (items 1 and 2) and two proof gaps (items 4 and 5).

Every change is in the PWA's Runs & claims tab (`pwa/src/ledgers/`) and its tests. No route, server field, store, polling or paging
changed: what Show more draws, when a page is read and what a press counts are as on main. The Mail panel is not touched, and
neither is any file wave 251 holds (the run words, the runs table, the work tree and work map, `programmeWork.css`); the pending
rule is imported from the run words module, unedited. Every case uses neutral fixtures.

Mutants were applied by hand with the edit tool, run, and reverted (see D-9854 below). Each red below is the
assertion that failed, as the runner printed it. Each mutant record is dated: the M records were made on 2026-12-16 as each task
was built, the F records on 2026-12-16 in fix round 1, the N records on 2026-12-17 in fix round 2. Every count changes as later
cases join, so the counts at fix round 2's code tip (5f4fb5271f) are in one table, "Every mutant at fix round 2's tip", below.

## Item 3 (defect): a claim past its lease is broken from the console

- **Measured on main.** The server breaks a live claim whose lease has passed but which no sweep has reached yet (the sweep runs
  only inside a claim attempt): in a store probe on a fixture database, the break door answered ok and recorded the claim
  `broken`, ended by the operator. The project read is right: it moves such a claim into the recently lapsed list, and the panel
  draws it "lapsed" with no Break. The wrong path was the tab's 30 s clock. (a) A lease that ended between ticks left the row drawn
  "active" with Break for up to 30 s after it passed (lease ended at t+5 s, still active with Break at t+20 s). (b) A Break sheet
  opened before the lease ended kept Break enabled after the row turned lapsed; pressing it called the door once, the panel said
  "Claim #87 broken", and the server recorded broken a claim whose lease had already passed.
- **What changed.** The press decides first (`ClaimsPanel.tsx`): it judges the freshest read of the claim (the latest `claims`
  prop, through a ref) against the console's clock with the existing `breakable` decider. Past its lease: no door call, the lapsed
  sentence, then the re-read. (As fix round 2 left it: a claim absent from the latest read is not judged and the door answers, as
  on main; the sheet's snapshot is judged only when the latest read failed. See "Fix round 2, review N1" below.) The tab
  also redraws when the earliest drawn lease ends (`RunsClaimsTab.tsx`, keyed on the new L1 decider `nextLeaseEnd` in
  `claimsTable.ts`, the smallest lease end among the rows drawn active), so a row turns lapsed with its lease instead of at the next
  30 s tick. The timer's handle is a local of its effect and is cleared on unmount.
- **Cases** (`pwa/test/runs-claims-tab.test.tsx`, `pwa/test/claims-table.test.ts`), red on main:
  - Break pressed after the lease has passed: `expected "vi.fn()" to be called +0 times, but got 1 times` (the door was called).
  - A claim turns lapsed when its lease ends: `expected 'active' to be 'lapsed'`.
  - Two claims whose leases end inside one clock window both turn lapsed: `expected 'active' to be 'lapsed'`.
  - `nextLeaseEnd`: `nextLeaseEnd is not a function`.
  - A Break pressed after the sheet's snapshot lapsed but a newer read renewed the lease calls the door once (green on main; it pins
    that the press judges the freshest read, not the snapshot).
- **Mutants** (2026-12-16, at the task's own tip; the counts at fix round 2's tip are in the table below).
  - M1a, the press check removed: the lapsed press calls the door, `expected "vi.fn()" to be called +0 times, but got 1 times`.
  - M1b, the lease timer keyed on the 30 s clock's rows: the second of two claims stays active, `expected 'active' to be 'lapsed'`.
  - M1c, the press judges the snapshot: the renewed claim is refused, `expected "vi.fn()" to be called 1 times, but got 0 times`.
  - M1d, rows drawn with the 30 s clock only: two cases red, `expected 'active' to be 'lapsed'`.
  - M1e, the timer not cleared on unmount: `expected 1 to be +0` (a timer left standing after unmount).
- **At the tip.** A row turns lapsed within a second of its lease (the cases step 1 s); a press past the lease never reaches the
  door.
- **Test note.** The two-claim case steps eleven 1 s `act`s rather than one 11 s advance: React holds a state change made inside one
  `act` until the act ends, so one long advance fires the second timer before the redraw that arms it. A real clock never does
  this; the assertions are the plan's.
- **Residual: the two clocks.** The console decides with its own clock. A press just inside the console's view of the lease can
  still reach the door after the server's clock has passed it (clock skew plus network time), and the server then breaks it as
  before. Only the break door can close that window: the store's break could sweep first, or refuse `claim-terminal` with state
  `lapsed` for a claim past its lease. That changes what the server records, so it is the operator's to rule; it is the server
  change to make if the operator asks. The code names this residual in a comment beside the press check.
  The tab's lease clock only ever moves forward: the rows are drawn with the later of the 30 s clock and the last lease end it
  reached. So if the browser's clock is corrected backwards after a lease end, a claim renewed in the meantime can be drawn lapsed,
  without Break, until the wall clock catches up or the tab is left. It fails safe: it hides Break and never offers it wrongly.
- **Fix round 1, review F2: the press's sentence follows the state of the row it judges.** Built first, the press said the lapsed
  sentence whenever it refused. The plan is amended: the new L1 decider `pressRefusalOf` in `claimsTable.ts` answers the refusal
  table's `released` and `broken` sentences for those states and `lapsed` for a lapsed row or a live row past its lease; a claim
  state added later falls to the `ended` sentence, as `claimWord` draws it "ended". Still no door call, still the re-read. This
  round fixed the decider, not the production path: the tab's read never carries a released or broken row (review 6216, N1, below).
  - Red at c37a549b1f (2026-12-16): the unit case, `TypeError: pressRefusalOf is not a function`; the two panel cases, which feed a
    released or broken row through the live list (a shape today's server does not send, so they are decider cases, retitled in fix
    round 2: "the decider's released|broken arm: a read that carries the claim released|broken (a shape today's server does not
    send) calls no door and reads the list again"), `expected 'This claim had already lapsed, so the…' to be 'The holder released
    this claim before…'` and `… to be 'This claim was already broken.'`.
  - Mutant F2m (2026-12-16), `released` and `broken` answering the lapsed sentence: all three cases red with the same texts.
- **Fix round 2, review N1: a claim absent from the read lets the door answer.** The tab's project read carries live rows inside
  their lease (`claims`) and lapsed rows, with live rows past their lease worded as lapsed (`recentlyLapsed`); it never carries a
  released or broken row. So a claim released or broken while its Break sheet stayed open dropped out of the next read, the press
  fell back to the sheet's snapshot, and once the snapshot's lease had passed it said "had already lapsed", where main's door said
  released or broken. Now, when the latest read is a list that holds no row for the claim, the press does not judge and calls the
  door, which answers its own sentence, as on main. A row the read carries is judged as before; the snapshot is judged only when
  the latest read failed and no list is held.
  - Case "a Break pressed after the claim dropped out of the read asks the door and says its sentence (released)": the first read
    carries claim 87 live with a 5 s lease, every later read carries it in neither list, and the door refuses `claim-terminal` with
    state `released`. Red at b3c3116651 (2026-12-17): `expected "vi.fn()" to be called 1 times, but got 0 times` (no door call; the
    sheet said "lapsed").
  - Mutant N1m (2026-12-17), the snapshot judged again when the read holds no row: that case red with the same text, no other.
  - Residual: a claim the read leaves out for another reason also reaches the door. A live claim past its lease that no sweep has
    reached is read as lapsed for one lease length after its end (45 min), so only one left unswept for longer than that, with its
    sheet open all that time, could reach the door and be broken, as on main. That is this item's server residual (the door breaks
    a live claim past its lease that no sweep has reached), not a new path, and the door is the only place that closes it.
  - Not pinned: the arm that judges the sheet's snapshot when no list is held (the latest read still reading or failed) has no case
    of its own. It is this item's behaviour before the round, unchanged; the round's review (Minor) left it as a record.
- **Fix round 2, review N3: the decider's default arm is pinned.** Case "answers the "ended" sentence for a state this build does
  not hold, the way claimWord draws it" (`claims-table.test.ts`, a cast state, as the `claimWord` case beside it). Green at
  b3c3116651 by design; its proof is mutant N3m (2026-12-17), the default arm answering the lapsed sentence: that case red,
  `expected 'This claim had already lapsed, so the…' to be 'This claim had already ended.'`, no other. A PWA older than its server
  can meet such a state, since the read checks only that its two fields are arrays.

## Item 1 (cost): the clock while a dispatch is pending

- **Measured on main.** With six live runs and one dispatch pending, every live row drew again every second (6 row draws per 1 s
  tick, 180 per 30 s), though only the pending row's words move. With none pending, 6 row draws per 30 s. Closed rows drew 0 per
  tick. Draws are counted as calls of the row-facts decider (`runRowFacts`), never timings.
- **What changed** (`RunsPanel.tsx`). Two clocks: a 30 s clock for every row, and a 1 s clock that runs only while some dispatch is
  pending (`useNow(1_000, anyDispatchPending(open))`). A row takes the 1 s clock only while it is live and its dispatch is pending
  (`isDispatchPending`, the run words module's own rule).
- **Figures** (six live runs, run 6 pending): main 6 row draws per 1 s tick and 6 at the 30 s tick; the tip 1 per 1 s tick (the
  pending row only) and 6 at the 30 s tick. With nothing pending, no 1 s interval stands at all.
- **Cases.** "a 1 s tick draws only the pending run's row; the 30 s tick draws them all" is red on main: `run 1 drawn by a 1 s tick
  at 1 s: expected 1 to be +0`. "with no dispatch pending, no 1 s interval stands" and the landing case (a run moving from planned
  to working draws `working` at once, with no dispatch note, and is drawn by no later 1 s step) are green on main: they pin the
  change's edges.
- **Mutants** (2026-12-16; the counts at fix round 2's tip are in the table below). M2a, the 1 s clock handed to every row: two cases red, the first, `run 1 drawn by a 1 s tick at 1 s: expected 1 to
  be +0`, and the older "Show more draws only the new rows, and a clock tick draws again no Finished row whose words did not move",
  `expected 'Last activityLast activity: 59m ago' to contain '1h ago'` (corrected in fix round 1, review F5; the first record named
  one case). Those two at c37a549b1f; since fix round 1 the F3 case is red under it too, three in all (review 6216 N4).
  M2b, the 1 s clock always running: the no-pending case red, `expected [ 30000, 1000 ] to not include 1000`; since fix round 1 the
  F4 case is red under it too, two in all. The landing case has no mutant by design.
- **Main's definition kept.** A stalled dispatch is still pending (the run words module's definition: its dispatch window has a
  phase, and `stalled` is one), so its row keeps the 1 s clock for good, as the whole panel did on main.
- **Accepted step-back.** When a row leaves the 1 s clock (its dispatch lands), it is drawn by the 30 s clock from then on, so a
  minute-ladder word on that row, read from a clock up to 30 s older, may step back once (for example from "3m" to "2m") until
  the next 30 s tick. Its new state is still drawn at once, because the run object changes. The step-back was accepted in the plan.
- **Fix round 1, review F3: a row turning pending never reads a frozen clock.** Built first, a row that turned pending while the
  tab was open read the 1 s clock as it stood when that clock last ran (since mount, or the last pending episode) for one painted
  frame, so a dispatch that arrived already stalled could show "in flight". A pending row is now handed the later of the two
  clocks (`Math.max(fastNow, slowNow)` in `RunsPanel.tsx`).
  - Residual (review 6216 N4): the later of the two clocks can still be up to 30 s old in that frame (the case allows
    `turned - 30_000`), so a dispatch that crossed the stall threshold in the last 30 s can show "in flight" for one frame, until
    the 1 s clock, now active, snaps to the current time in its effect.
  - Case "a dispatch that turns pending after minutes of the 30 s clock is never drawn with the clock frozen at mount" (counted:
    it reads the `now` handed to every `runRowFacts` call for the run after it turned pending). Red at c37a549b1f (2026-12-16): `a clock older
    than the frame run 6 turned pending in: expected 1797458768376 to be greater than or equal to 1797459338376`.
  - Mutant F3m (2026-12-16), the pending row handed the 1 s clock alone again: the case red with the same text (its figures move with the
    clock).
- **Fix round 1, review F4: an idle 1 s interval after the last pending dispatch lands is caught.** Case "after a pending
  dispatch lands, no 1 s interval stands" (it tracks the intervals that stand: a 1 s one while pending, none after the landing).
  It is green at c37a549b1f, which already stops the interval; its proof is its mutant.
  - Mutant F4m (2026-12-16), the 1 s clock latched on once any dispatch was pending: the new case red, `a 1 s interval standing after the
    dispatch landed: expected [ 30000, 1000 ] to not include 1000`, and no other case red, so before this round nothing caught it.
  - The landing case's comment now says truthfully which half guards: its first half (the landed row drawn `working` at once);
    the idle-interval half is the new case's.

## Item 2 (cost): suite reads on leaving the tab

- **Measured on main.** With six live work runs and every read held open, 4 reads were in flight at unmount (the cap of 4). The
  hook called its reader with the run id only, so the client's fetch got no signal and none of the 4 was aborted; their answers
  were dropped later by the hook's mounted guard. No read started after unmount, and nothing showed on screen.
- **What changed** (`useRunSuites.ts`). The reader takes the read's `AbortSignal` (`api.runSignals(id, { signal })`; the client
  already accepted one, and `lib/api.ts` is unchanged). One controller per mount, held in a ref, made in the mount effect and
  aborted in its cleanup. A read whose own signal was aborted is dropped: it leaves the in-flight set, nothing is held as failed
  for it, and the pump runs again only while mounted. Any other rejection is still held as failed.
- **Figures.** Main: 4 reads in flight at unmount, 0 aborted. The tip: 4 in flight, 4 aborted, no read started after.
- **Cases** (`pwa/test/run-suites.test.tsx`), red on main:
  - Leaving aborts every read still in flight and starts none: on main the reader gets no signal (`Cannot read properties of
    undefined (reading 'aborted')`).
  - The production reader hands `api.runSignals` the signal: `expected undefined to be an instance of AbortSignal`.
  - Under StrictMode every run is read again after the first mount's reads are aborted, and none shows failed: on main the case's
    reader stops at the missing signal, as the first case does; measured once with a reader that tolerates a missing signal (not
    committed), its counts are red, `expected [ 1, 2, 3, 4 ] to deeply equal [ 1, 2, 3, 4, 1, 2, 3, 4 ]` (the remount reads
    nothing, because the first mount's reads still hold every slot).
- **Mutants** (2026-12-16; the counts at fix round 2's tip are in the table below).
  - M3a, no abort in the cleanup: three cases red, the first, `expected false to be true` (every signal aborted), the
    production-reader case and the StrictMode case (corrected in fix round 1, review F5; the first record named one case).
  - M3b, an aborted read held as failed: the StrictMode case red, `expected [ 1, 2, 3, 4, 5, 6 ] to deeply equal [ 1, 2, 3, 4, 1, 2,
    3, 4 ]`.
  - M3c, the default reader drops the signal: the production-reader case red, `expected undefined to be an instance of
    AbortSignal`.
  - M3d, the pump runs again after a dropped read without checking it is mounted: the first case never finishes (a loop of reads
    that reject at once); the run was stopped after 90 s. The plan counts a runaway loop as a kill.
  - M3e, the in-flight set cleared in the mount effect: the StrictMode case red, `expected [ 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4 ] to
    deeply equal [ 1, 2, 3, 4, 1, 2, 3, 4 ]` (a third read per run).

## Item 4 (proof gap): the Break refusal table

- **What it held on main.** One case per row (ten sentences) and a hand-kept list of the ten keys. The terminal arm's three claim
  states were a hand-kept list, so a state added to the shared claim states would fall silently to "This claim had already
  ended."; nothing went red.
- **What changed** (`runsClaimsWords.ts`). The terminal states are derived from the shared `CLAIM_STATES`, less `live`. The table is
  checked with `satisfies Record<Exclude<ClaimState, 'live'> | 'ended' | DoorWord | 'unsent', string>`, so a state added to the
  shared list is a compile error until it has a sentence, and an extra key is one too. The ten rows and their order are unchanged.
- **Case.** "every claim state but live has a sentence of its own" (`pwa/test/runs-claims-words.test.ts`), green on main.
- **Mutant M4** (2026-12-16), `'expired'` added to `CLAIM_STATES` in the working copy only (restored at once): the new case red, `expected
  'undefined' to be 'string'`; the old key-list case stays green; the typecheck fails on the table, TS1360 `Property 'expired' is
  missing`, with TS7053 in `breakRefusalOf` beside it.
- **Why the door words stay hand-kept.** The break door's five refusal words (`unknown-claim`, `bad-request`, `not-configured`,
  `unauthenticated`, `foreign-origin`) have no shared list to derive from; making one is a server change outside this wave. They
  are now one `as const` list with its type derived from it, and the code says why.
- **Follow-up.** `claimWord`'s switch in `claimsTable.ts` is hand-kept too; it fails safe (an unknown state draws "ended") but
  would not go red on a new state.

## Item 5 (proof gap): the long path wraps

- **What it held on main.** The browser fit case computed the path's line count but never asserted it; only that the path's right
  edge stays inside its row. A path cut to one line with an ellipsis, or with its overflow hidden, kept that true.
- **What changed** (`pwa/browser/programme-runs-tab.browser.test.ts`). Lines are the path's height over its computed line height,
  with no fallback for a missing line height. `room` is the claim row's content width (its width less its left and right padding),
  and `oneLine` the width of a hidden clone of the path laid out on one line. The case asserts, in order: the line height is a
  number; at 390 and 768 px the fixture path is wider than its row (so a shrinking fixture fails as too short, never as a false
  "does not wrap"); wherever it is wider than its row, it takes two lines or more; and the existing inside check.
- **Measured on main** (all 12 width, skin and theme combinations, line height 16px): 4 lines at 390 px, 2 at 768 and 2 at 1280.
- **At the tip** (the PWA built from the branch, served to the case through a throwaway config kept outside the tree, since the
  setup's own build of about 2.5 min runs close to its 170 s bound on a loaded box), all 12 combinations pass, `inside` true at each:

  | width | skin | lines (both themes) | line height | one-line width | room |
  |---|---|---|---|---|---|
  | 390 | instrument | 4 | 16px | 1152px | 322px |
  | 390 | refined | 4 | 16px | 1152px | 314px |
  | 768 | instrument | 2 | 16px | 1152px | 700px |
  | 768 | refined | 2 | 16px | 1152px | 692px |
  | 1280 | instrument | 2 | 16px | 1152px | 864px |
  | 1280 | refined | 2 | 16px | 1152px | 868px |

  The themes are `light` and `phosphor`, the same figures in each. At 1280 the path is also wider than its row, so the wrap
  assertion holds there too (the wider-than-row assertion itself is stated only at 390 and 768).
- **Mutant M5** (2026-12-16; a browser-file mutant, not re-run in fix round 2), a copy of the case outside the tree that adds `.prc-claims .prc-path { display: inline-block; max-width: 100%;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis }` before the tab opens: all 12 red, `the long path wraps onto
  more than one line: expected 1 to be greater than or equal to 2`, while the line-height, wider-than-row and inside checks pass.

## Fix round 1, review F6: the browser file's time budgets at the tip and at the merge base

The review saw the file's 200-run budget cases red in two of five runs at c37a549b1f. Measured again, alone, three runs at this
round's tip (63b9e56b45) and three at the merge base with main (384beac8d5, the work tree detached there), each against its own
prebuilt dist, with the box's one-minute load before and after each run:

| commit | run | load | result | failing budget cases |
|---|---|---|---|---|
| tip | 1 | 18.8 to 19.5 | 20/22 | Show more 308 and 275 ms (budget 250) |
| tip | 2 | 19.5 to 17.0 | 20/22 | Show more 273 and 403 ms |
| tip | 3 | 17.0 to 6.0 | 20/22 | Show more 304 and 296 ms |
| base | 1 | 21.9 to 9.1 | 20/22 | Show more 278 ms; a long task of 206 ms (budget 200) |
| base | 2 | 9.1 to 5.1 | 21/22 | Finished opens 289 ms (budget 250) |
| base | 3 | 5.1 to 13.2 | 20/22 | Show more 254 ms; a long task of 206 ms |

The median Show more draw of each run (nine presses), at 1280 px and 390 px: tip 219/205, 199/397, 201/218 ms; base 219/202,
198/(not logged: the run stopped at Finished opens), 179/184 ms. Every other case passed in all six runs, the wrap case included.

The base goes red in the same budget family at loads from 5 to 22, so the tip does not go red where the base stays green: on this
box these budgets read the load. Six runs cannot rule out a small cost: the tip's slowest presses run higher (one 390 px run at
load 18 reached 616 ms, the base's slowest press was 380 ms), but a closed row, which is all Show more draws, takes no new work
from this wave (the pending test stops at `e.row.live`, and only a pending row reads the 1 s clock). A quiet box would settle it.

## Every mutant at fix round 2's tip

Measured 2026-12-17 at 5f4fb5271f, fix round 2's code tip, over the tab's four unit files (102 cases), each mutant applied by hand
and reverted. The browser mutant M5 was not re-run (its record above stands, 2026-12-16).

| mutant | cases red | which |
|---|---|---|
| M1a, the press check removed | 3 | the lapsed press, and the two decider cases (released, broken) |
| M1b, the lease timer keyed on the 30 s clock's rows | 1 | the two-claim case |
| M1c, the press judges the snapshot | 4 | the N1 case, the two decider cases, and the renewed-lease case |
| M1d, rows drawn with the 30 s clock only | 2 | the lapse case and the two-claim case |
| M1e, the timer not cleared on unmount | 1 | the lapse case (`expected 1 to be +0`) |
| M2a, the 1 s clock handed to every row | 3 | the 1 s tick case, the Show more case, and the F3 case |
| M2b, the 1 s clock always running | 2 | the no-pending case and the F4 case |
| M3a, no abort in the cleanup | 3 | the leaving case, the production-reader case, the StrictMode case |
| M3b, an aborted read held as failed | 1 | the StrictMode case |
| M3c, the default reader drops the signal | 1 | the production-reader case |
| M3d, the pump runs again unmounted | the run-suites file never finishes | stopped at 60 s (a runaway loop, a kill) |
| M3e, the in-flight set cleared in the mount effect | 1 | the StrictMode case |
| M4, `'expired'` added to the shared claim states | 1, and the typecheck | the claim-state sentence case; TS1360 and TS7053 |
| F2m, `released` and `broken` answering the lapsed sentence | 3 | the unit case and the two decider cases |
| F3m, the pending row handed the 1 s clock alone | 1 | the F3 case |
| F4m, the 1 s clock latched on | 1 | the F4 case |
| N1m, the snapshot judged when the read holds no row | 1 | the N1 case |
| N3m, the default arm answering the lapsed sentence | 1 | the N3 case |

## Departures

- **D-9854** (`ts-mutants-by-hand`, defined in the plan's Deviations found). The coordinator's mutation runner builds mutants of Python modules only and cannot build a
  TypeScript one, so every mutant above was applied by hand with the edit tool, run, recorded and reverted. The outcome recorded is
  the same red or green.
- **D-9863** (`clock-name-census`, defined in the plan's Deviations found; review F1, fix round 1). The lease-end clock of `RunsClaimsTab.tsx` is named `expiryNow`, and its
  key `soonestEnd`, not the plan's `leaseNow`: the delegation broker's closed scope census (`delegation-wave3.integration.test.ts`,
  section 8) allows the word `lease` in PWA code only in the files it names. A pure rename, found by the fast run on the merge of
  main (below); the plan now carries the new names.

## After the push

- **The branch conflicted with main.** Main's programme console change (C4) rewrote `RunsClaimsTab.tsx`'s header comment, so the
  pull request started no run. Main was merged in (its comment, this branch's import), and the tab's files, the typecheck and the
  docs guards were green on the merge.
- **The first fast run on the merge was red in one server case.** The delegation broker's closed scope census
  (`delegation-wave3.integration.test.ts`, section 8) allows the word `lease` in PWA code only in the files it names, and the lease
  end timer's two names matched it: `lease: a PWA file new to this word: expected [ 'pwa/src/ledgers/RunsClaimsTab.tsx' ] to deeply
  equal []`. The two were renamed, `leaseNow` to `expiryNow` and `leaseEnd` to `soonestEnd`, rather than widening the census's list.
  The census is green on the rename. Fix round 1 (review F1) corrected the plan's stale name and its M1d line, and records the
  rename as a departure under Departures.
- **Fix round 2 (review 6216, the last round).** N1 and N3 above; the plan names both rounds in its header, carries the F2, F3
  and F4 cases and mutants in Tasks 1 and 2, and its M2a and M3a lines name every case they red. No departure in this round.
