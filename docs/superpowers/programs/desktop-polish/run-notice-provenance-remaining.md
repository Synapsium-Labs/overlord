# Run notice provenance, the remaining notices (desktop polish wave 272)

Task note for the build of `docs/superpowers/specs/2026-12-16-run-notice-provenance-remaining-design.md`, approved for build on
2026-12-18 with its four decisions and six helper changes. The ledger learns from this note; the ledger itself is not edited here.

## 0. Plan

- Plan: `docs/superpowers/plans/2026-12-18-run-notice-provenance-remaining.md`, first committed as `36ce58635c`.
- Amended for the coordinator's go (call 6427) in commit `e7580bdf5a`, one commit of its own, before any source edit: changes
  S1 to S9 and M1 to M8 of an independent read, and the two-PR shape.
- PR A is every task but Task 9. PR B is Task 9 alone (the advance refusal, the withdraw and the decline), built after the kit
  run that holds the coordination routes file and the ledgers routes file lands.
- Base: main `96ad42eeff`.

## 1. Carried findings (F-6 to F-17 of the second draft's review)

Each was re-read against the spec as approved and against main at `96ad42eeff`. "Measured" means read in the code or spec at
that commit; "inferred" means argued from what was read, not run.

| Finding | Class | Answer | Basis |
|---|---|---|---|
| F-6 duplicate outcome in the landing verdict | Plan task (Task 6), proposed answer accepted | The mail fact has three words, `sent`, `held` and `duplicate`. `duplicate` ends as `sent` does: the record, then the latch. It is its own word so the verdict stays total and never reads a duplicate as a hold. | measured |
| F-7 the anchor form opens no transaction | Plan task (Task 4), proposed answer accepted | `sendRunNoticeTx` opens none; each caller holds the one transaction. | measured |
| F-8 order of a mismatch and a missing transition row | Plan task (Task 4), proposed answer accepted | `run-gone`, then `recipient-changed`, then `no-witness`, decided in one pure function. | measured |
| F-9 the `dequeued:#` survivor at `planned` | Plan task (Task 6) | The survivor's run is bound to the dequeued session with `setSession` (a run is bound by `setSession`, not at open). | measured |
| F-10 wave N+1's brief cannot be a duplicate | Plan task (Tasks 4, 5) | Task 5 keeps the two-runs case as a CONTROL; the same-run duplicate is Task 4's helper case, since a second dispatch of one run is refused. | measured |
| F-11 the read must reach `queueSystemMail`'s port | Plan task (Task 3) | A `CoordStore` method and a watcher port member; the binding carries its own handle. | measured |
| F-12 "routes answer an error with nothing kept" | Plan task (Tasks 9, 10) | Fault rows are per-producer characterisations, first measured on main with the mail insert made to throw. The rejection audit row and the dispatch commit stand as today. | measured |
| F-13 the abandon's expected programme | Already answered by the spec | "none: it would be the run row". | measured |
| F-14 "`claimedBy` has several writers" | Note only | On main one statement writes `claimedBy` on an existing run (the programme reclaim's update), reached by the hand-over, the release and the reclaim, plus the open's insert. No build consequence. | measured |
| F-15 "no arm admits the states" | Already answered by the spec | The abandon's journal row is written after the abandon commits, inside a `try` that only warns. | measured |
| F-16 one compare mechanism; a derived unbound list | Plan task (Tasks 2, 3), proposed answer accepted | One pure decider, `runIdentityDiff`; `observedRunMatches` deleted; `UNBOUND_REASONS` derived from the stall write misses less `duplicate`, plus one exported `NO_WITNESS`. | measured |
| F-17 "several awaits"; the `briefQueued` gate | Plan task (Task 5) | One await sits between the dispatch commit and the send (the skill state read). A `briefQueued: false` case sends nothing. | measured |

## 2. Answers section 9 asked for

- **The stale child at `planned`** is built at the stale child's told step, called directly with a stale word other than
  `run-absent`, not driven through the sweep. Its reachability on main (only a dispatch that minted the child and then did not
  commit leaves its run at `planned`) is **inferred**, not reproduced.
- **"Moved after the decision"** is built with a fake fleet call in the close deps. The io fakes pass the tip check, so the fake
  fleet call is the first fleet call; it advances the run into `working` and then answers a refusing measurement.

## 3. What landed

(Filled at the end of PR A.)

## 4. Red first

- Characterisation before any source edit: the first half's provenance, lanes and faults files and the admission wake
  provenance file, 4 files and 89 tests, all pass on the base.

## 5. Deletion-sensitive proof

(Filled by Task 10.)

## 6. Departures

- `D-TBD-word-home`: the two withdraw notice words are a runtime const in `shared/landingLine.ts`, which already spells both,
  instead of the spec's home, `LandingWithdrawNotice`'s word in `landingWrites.ts`. The coordinator chose this home (call 6427).
- The Overlord authority witness also spells `no-witness` (`overlordAuthorityWitness.ts`). That word is legitimately different:
  another context, with no shared reader. The run notice files take theirs from the one constant in `stall.ts`.

## 7. Verification

(Filled at the end of PR A.)
