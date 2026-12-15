# Wave 385 (coordinator unattended work, wave C1): compaction first for coordinators

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave C1,
Task C1-1, after three Step 0 follow-ups. Spec: §9.1, §9.4 and §9.5. Spec modification: 210 (Q4, recorded before this
wave opened). Deviation: D-9614 (the plan's) and D-9774 (this wave's, the Overlord rows it changes).

## Step 0

Each its own commit, before C1-1.

- **`uw-m2-coordinator-side-words`** (`continuity-renewal-momentum.test.ts`). M2's gate argued two of M2-3's four
  coordinator-side words. They are now pass-driven: K1 (`coordinator-unmeasured`, a live word with no stamp) and K2
  (`limit`, the session stranded) each run the unattended stall pass, then the coordinator goes idle to the wake, with
  no thread note so the ready steps are the block's only work. K3 drives `busy` the same way, and a control has no
  word. In each, the ready step still counts and the wake types one. The gate fixture
  (`helpers/unattendedGateFixture.ts`) gains a stranded record per session, with its marker in the registry names.
  - **Measured while building them:** the stalls lane runs at most once a sweep (`STALL_SWEEP_MS`, on the faked clock),
    so the gate's own stall passes inside the walk and the probe turn were skipped and never judged `busy` or
    `renewing`. Each new case judges its word one whole sweep after the last pass, and asserts that the programme's
    `lastJudgedAt` is that pass. M3's comment now says so.
  - **Left open:** `renewing` is still driven by no case through the pass (its window is the walk, which the gate
    crosses inside one sweep). A follow-up, if the coordinator wants it.
  - **Mutants:** the stranded word added to the wake's holds reds K2; the coordinator word put on the step side
    (`suspensionsOf`) reds K1 to K3, which is the witness that each pass read its word.
- **`uw-wake-facts-reads`** (`generationsLane.ts#wakeFactsOf`, `continuity-renewal-wake.test.ts`).
  - **F4:** the queued hold filtered the coordinator's newest 100 deliveries of any state, so a delivery still queued
    behind 100 newer ones was missed. It now reads `outstandingMailFor`, whose state test is in the query. No
    `store.ts` change. Its window is still 100 outstanding rows (queued, delivered and abandoned), filtered to `queued`
    in the lane: a queued delivery behind 100 newer outstanding ones would still be missed. That needs a reader with
    `state = 'queued'` in its query, which is `store.ts`'s, held by another programme.
  - **F5:** `WakeProgramme.moved` and `WakeFacts.queued` declared an `unmeasured` arm that the producer never set, and a
    failed read threw the whole wake away. Each read now answers `unmeasured` and logs its reason, and `wakeOwed` holds
    on it with that detail.
  - **Cases:** a queued delivery behind 101 newer acked ones types nothing (control: all acked, one nudge); a failed
    history read holds `moved` unmeasured; a failed mail read holds `queued` unmeasured (control: both read). Red first:
    3 red, 2 controls green. Mutants: the history reader put back (2 red), the move's catch rethrowing (1 red), a
    failed mail read folded to `false` (1 red).
- **Review 6046 F3, second half** (`continuity-launch-profile.test.ts`): the loop that ran `launchRowCases` "through
  the server's re-export" compared one binding with itself, so it could not red, and doubled the jq spawns. It is
  **replaced**, by one assertion that every binding of `shared/launchRow.ts` is the server file's same binding. Mutant:
  `launchRowOf` as a local `JSON.parse` copy in `launchProfile.ts` reds it.

## What C1-1 built

- `shared/fleetRoles.ts#LONG_LIVED_COMPACTION` is split by role: the Overlord `+10`, the coordinator `-10`.
- `launchProfile.ts#compactThresholdFor` gains a floor, `COMPACT_PCT_MIN` (10): under it the answer is null, so the
  route carries no compact window and the hard cap is the only trigger. Its header restates the band per role.
- `precompact.ts#precompactField(role, count)` answers `refuse` only for a role whose `RENEWAL_ROWS[role]` holds
  `compaction-refused`: the Overlord alone. No second list of roles. The lane's one caller passes `g.role`.
- `renewalDue.ts#RENEWAL_ROWS.coordinator` loses `two-compactions` and `compaction-refused`.
- `ccd/lib/launch-profiles.json` and the literal digests in `launch-row-characterization.test.ts` do not move
  (`aboveHardCapPts` is not in the projection; both suites green, the file unchanged).
- The Overlord spec is amended: C39 (its heading, the lowered window, the PreCompact bullet, the two-compactions line
  and its row in the decision table), C50 (its triggers bullet and its row), Table 3.3.11b's two rows and its caption,
  and M13, each with an Amended note naming the unattended-work spec and modification 210.

## Figures, re-measured on this branch

Through the real `compactThresholdFor`, over every window from 1,000 to 12,000,000 tokens, one token apart (a script
under the session's temp root, run through `ccrc test`):

| Window | Coordinator (`-10`) | Overlord (`+10`) |
|---|---|---|
| 56,666 | null | null |
| 56,667 | 40, 100,000 | null |
| 84,999 | 40, 100,000 | null |
| 85,000 | 40, 100,000 | 60, 100,000 |
| 100,000 | 40, 100,000 | 60, 100,000 |
| 200,000 | 40, 114,000 | 60, 154,000 |
| 333,333 | 40, 167,334 | 60, 234,000 |
| 400,000 | 40, 194,000 | 60, 274,000 |
| 750,000 | 24, 214,000 | 44, 364,000 |
| 1,000,000 | 15, 184,000 | 35, 384,000 |
| 1,250,000 | 10, 159,000 | 30, 409,000 |
| 1,315,789 | 10, 165,579 | 30, 428,737 |
| 1,315,790 | null | 29, 415,580 |
| 2,000,000 | null | 23, 494,000 |
| 6,900,000 | null | 14, 1,000,000 |

- **Coordinator band:** 56,667 to 1,315,789, one run, no gap; the percent falls monotonically; Claude Code never fires
  before the point. It fires above the hard cap only from 67,001 to 132,999 with the oracle's buffer (33,500), and from
  68,001 to 131,999 with the code's (34,000). The cases pin the oracle's.
- **Overlord band:** 85,000 to 6,900,000, unchanged; above the cap everywhere in it.
- **The route** (`continuity-profile-lane.test.ts`, through `profilePass`): a coordinator on a 200,000-token window is
  written `compact=40` and `compactwindow=114000` (was 60 and 154000).

Every figure matches the plan's, which were measured on older `main`.

## Floors

| Key | Before | After |
|---|---|---|
| `launchProfile.ts#compactThresholdFor` | 1 (12 mutants) | 1 (14 mutants: T13 floor dropped, T14 floor moved by one, all killed) |
| `precompact.ts#precompactField` | no entry | 1 (5 mutants, all killed) |
| `launchProfile.ts#launchRowOf` | 1 | 1 (unchanged) |
| `renewalDue.ts#renewalDue` | 1 | 1 (D5 re-anchored on `new-install`, since its old text named the removed row) |

`precompactField`'s cases are written once, in `sim/compactionSets.ts` (`precompactFieldCases`), and run against the
real module in `continuity-compaction-first.test.ts`. The direct-call describe of `continuity-precompact-field.test.ts`
gave way to them, so the cases do not run twice (review 6046 F3's point).

## Mutants (the plan's eight, and one more)

| Mutant | Where | Result |
|---|---|---|
| The role ignored | `precompactField` (set F1) | killed |
| The coordinator's step back to `+10` | `fleetRoles.ts`, by hand | killed: 10 cases in 4 files |
| A removed row restored (`two-compactions`) | `renewalDue.ts`, by hand | killed: 4 cases |
| The floor dropped | `compactThresholdFor` (set T13) | killed |
| The floor moved by one | `compactThresholdFor` (set T14) | killed |
| One `COMPACT_AT` map for both roles | `launchProfileSets.ts`, by hand | killed: the exhaustive readings case (in `continuity-profile-lane.test.ts`) |
| The oracle's fixture back on the coordinator | `launchProfileSets.ts`, by hand | killed: 5 Overlord cases |
| The coordinator set's inverted check back to `firesAt > cap(w)` | `launchProfileSets.ts`, by hand | killed |
| The lane's caller passes `'overlord'` for every role | `generationsLane.ts`, by hand | killed: 2 coordinator lane cases |

Each by-hand mutant: a saved copy under the session's temp root, one edit, the named suite through `ccrc test`, the
file restored from the copy and checked with `cmp`. None was committed.

## Departures, by slug

- **`amend-only-what-lands`** (D-9774): Table 3.3.11b's `new-install` and `wave-boundary` rows do not gain the
  coordinator's wait here; wave C2 builds it and amends them. M13 names the resumption measure as reported in shadow
  from wave A1.
- **`precompact-field-cases-in-compaction-sets`:** the plan lists no sim file for `precompactField`. Its mutant set
  needed cases written once, so they live beside `precompactDecision`'s in `sim/compactionSets.ts`.
- **`headroom-and-lane-cases-move-to-the-overlord`:** `renewal-headroom.test.ts` and `continuity-generations-lane.test.ts`
  pinned `two-compactions` and `compaction-refused` on a coordinator. Those cases now run on the Overlord (in the lane,
  a generation whose role reads `overlord`), and a coordinator twin pins that two compactions fire nothing.
- **`generation-day-waves-end-more-often`:** the first fast run was red on one case. The generation day's budget mutant
  (`generation-day.test.ts`, the G2 case) found no red in the 200 CI seeds and timed out after 300 s. The day's coordinator
  drew its live soft renewals from `two-compactions`, which it no longer has. Putting the two rows back made the case pass
  in 235 s; without them it timed out in 351 s. So the day's world now ends a wave about once in fifty minutes (chance 0.01
  a beat, from 0.003), and the coordinator's soft renewals come from the wave boundary. Measured on this branch: the
  mutant is red by seed 8 (33 s), every other mutation and control case passes, and all 200 seeds hold G1 to G12 (in
  three runs, so CI measures the pooled edge check).

## Waves left for unattended work after this one

C2 and U5 (order 6), A1 (order 7, which now also takes `uw-wake-durable-once`) and U6 (order 8): **4**.
