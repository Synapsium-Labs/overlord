# Finished runs are read in closing order

[Specification](../specs/2026-12-24-finished-runs-index-design.md) · [Issue #5739](https://github.com/Synapsium-Labs/overlord/issues/5739)

## Slices

```horkos-slices
slice: closing-order
  scenarios: TBD-finished-walk, TBD-finished-same, TBD-finished-filters
```

## Delivery

Each step starts from the latest main, after the one before it has merged.

1. **Specification.** Merge this specification and plan under the confirmed Vision revision.
2. **Tests PR.** Three strict expected failures (`it.fails`), the slice's delta and its IDs. No other file.
3. **Implementation PR.** `server/src/coord/runFind.ts`, the three markers removed, and the generated Promise update. No other product file.

No step changes a limit, an existing test, an index, a migration, the route or the console.

## Step 2: the tests PR

**Files**
- Modify: `server/test/run-find.test.ts`. Add one `describe` with the three tests after the existing one.
- Create: `docs/superpowers/plans/2026-12-24-finished-runs-index--closing-order.delta.md`.
- Create, with the pinned kit: `docs/superpowers/specs/2026-12-24-finished-runs-index-design.promise-ids.json`. Never number by hand.

The file already has what the tests need: `coord` on a real database, `seed`, and `find` through the route. The kit allows no new import, hook or shared helper there, so each test holds its own. Every existing line stays as it is, the 20 ms case included.

**How a test reads the plan.** It puts a recorder in place of `coord.db.prepare`, asks for a page, and puts the original back in a `finally`. Exactly one recorded statement must hold `ORDER BY r.closedAt DESC`. The test runs `EXPLAIN QUERY PLAN` on that text, with one value for each `?`. Every failure message carries the plan and `sqlite_version()`, so a red on another Node version explains itself.

- [ ] **TBD-finished-walk.** 40 finished runs. Six pages through `find`: no filter, `scope=closed` and `closedSince`, each without and with a cursor from the middle. Each plan contains `USING INDEX runs_by_closed_at` and no `TEMP B-TREE`, and with a cursor also `closedAt<?`. Without that bound a page would read down from the newest run: no sort, but slower the further back it is.
- [ ] **TBD-finished-same.** At least 200 runs, with closing times out of id order and in groups of seven, one open run that has a closing time and one finished run that has none. Those two belong to a programme whose finished runs fill no page, because a run without a closing time can only show on a first page that is not full. Walk `scope=closed` with no filter, `closedSince`, `closedBy`, `program`, a text and a run number, 3 and 30 runs a page, through `coord.findRuns` (the route allows 120 requests a minute). Each page's ids and `next` equal a filter and sort of the seeded rows written in the test. At least one page ends between two runs with the same closing time. The seeded rows say how many pages there are, so a broken cursor cannot loop. The plan of the pages with no filter sorts nothing; this assertion comes last.
- [ ] **TBD-finished-filters.** The plans of a text, a run number and `closedBy` name `runs_by_state`, and those of `program`, alone and with `closedBy`, name `runs_by_program`, each without and with a cursor. The plan of the page with none of them names `runs_by_closed_at`; this assertion comes last.

**What can only be green before the change.** Today's answers are right and today's filters use the right index. So the page comparison and the filter plans pass on main, and must. The kit accepts only strict expected failures in this PR, so a test that passes on main cannot be in it. Each of those two scenarios therefore ends with the one part that does change, and fails there on main. An `it.fails` test hides which line failed, so three proofs run in a scratch copy and are reported in the PR body:

| Proof | TBD-finished-walk | TBD-finished-same | TBD-finished-filters |
|---|---|---|---|
| On main, without the marker | fails: `runs_by_state` and a sort | fails at its last assertion only | fails at its last assertion only |
| On main, without the marker and that last assertion | not applicable | passes | passes |
| With the change, without the marker | passes | passes | passes |

- [ ] **Show that each part can fail.** Make each mutant below in a scratch copy of the changed read, without the markers. For the mutants of the page comparison, also take out that test's plan assertion, so that the comparison itself must catch them.

| Mutant | Must turn red |
|---|---|
| `r.state` without the `+` | walk, on all six pages |
| the old cursor with `OR` | walk, on the three pages with a cursor |
| `runs_by_closed_at` dropped from the test's database | walk, on all six pages |
| the `+` missing with `closedSince` | walk, on the two pages with it |
| the cursor no longer bounds the index (`+r.closedAt`) | walk, on the three pages with a cursor |
| the `+` no longer depends on `q` | filters, for the text |
| the `+` also with a run number | filters, for the run number |
| the `+` no longer depends on `closedBy` | filters, for `closedBy` |
| `INDEXED BY runs_by_closed_at` when a programme is named | filters, for `program` |
| `r.closedAt < ?` in place of `<=` | same: runs lost between equal closing times |
| `<=` in place of `<` on the pair | same: the last run of a page repeated |
| `beforeAt` and `beforeId` swapped | same |
| `r.id ASC` in the order | same |
| no state condition | same: the open run appears |
| no `r.closedAt IS NOT NULL` | same: the run without a closing time appears |

A mutant that stays green means a test to repair in this PR. After it merges, only the markers may change.

- [ ] **Try the whole route first.** In a scratch repository from the latest main, before this PR is pushed: allocate the IDs there only, add the change of step 3, run the kit's `promise sync`, and then its round trip, which must report no difference, and its preflight on each step. The kit does not check a scenario's name before the sync: each name is at most 120 characters and unique in its requirement.
- [ ] Run `run-find.test.ts`, the test typecheck and the pinned kit's preflight. Push once, as a draft.

## Step 3: the implementation PR

**Files**
- Modify: `server/src/coord/runFind.ts`, in `runFind` only.
- Modify: `server/test/run-find.test.ts`, the three markers only.
- Generated: the Promise update for this slice, by `promise sync` from the updated main.

- [ ] Change the two conditions as section 2.2 of the specification has them. The cursor keeps its three values in their order: `beforeAt`, `beforeAt`, `beforeId`. The state condition gets its `+` only when `q` and `closedBy` are both absent. Keep both halves of the new cursor: only that form was timed.
- [ ] Correct the comment above the statement. It says today that the order walks the index, which is not true yet. It should say why the `+` is there and when it is left out.
- [ ] Change `it.fails` to `it` three times, and nothing else in the file.
- [ ] Run `run-find`, `coord-db`, `coord-store`, `auth-gate`, `coordinator-skill`, `lifecycle-store`, `peer-bound` and `coord-run-series-index`, the whole-tree guards, the server typecheck and the test typecheck. With the measured version of this change, all of these passed without an edit except the test typecheck, which was not run.
- [ ] Sync the Promise with the pinned kit, run its preflight, and push once, as a draft.
- [ ] **Node 22.** Read `run-find.test.ts` in the hosted server shard's log and record its result, with the Node version, in the PR body. This is the first proof in CI on Node 22: on the tests PR an expected failure looks the same whatever its reason. If a plan differs there, stop and bring the plan and the SQLite version to the operator. Do not loosen the check.
- [ ] The merge queue runs the whole server suite, which has not been run with this change.

**If it has to be undone:** revert this one PR. No stored data, index or schema version changes, so an older build reads the same file.

## Not covered

- The CI job on the lowest supported Node, 22.16.0, runs a fixed list of files, and `run-find.test.ts` is not on it. The check runs on the current Node 22 of the server shards. Adding it to that list changes `.github/`, so it would be a separate PR.
- One 20 ms sample can still be held up by its machine. If that check goes red again, compare its time with the read's usual time before changing anything.
