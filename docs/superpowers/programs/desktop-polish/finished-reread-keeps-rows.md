# Finished rereads keep the rows they drew (Task 6s, wave 253)

The completion plan's Task 6s closes two limits that review 5978 of the Task 6e change left open:

- **F8:** a failed first-page reread dropped the Finished rows already drawn.
- **F1:** the carry of exposed runs into a second reread had no failing case.

Plan: `docs/superpowers/plans/2026-12-16-finished-reread-keeps-rows.md`. Its first version is `9b79b55cd7`, and the
coordinator's go with changes (call 5878) amended it in `715fd467db`, before any source edit. Base: `47b4b5154f`.

## In short

- A reread of the first page that fails now keeps every closed run already held when this programme's held answer has at
  least one run. It also keeps the carry. `useClosedWaves` stays the one owner. One pure decider, `keptThroughFailedReread`,
  holds the rule and both failure arms call it: a rejection, and an answer without `runs`. The kept read is marked
  `reread: 'failed'` and keeps the old epoch, so no page is read from the old cursor until a reread lands.
- The Runs panel keeps the drawn rows. It says "Could not load closed waves again; showing the ones loaded before. Try again."
  (`CLOSED_REREAD_FAILED`), and that line's Try again re-reads the first page. Show more is hidden while the mark stands.
- A single failed-line slot switches its text and retry on the same node. A failed page's Try again that holds the focus
  therefore keeps the focus when a reread then fails, and a repeated failure keeps the same node.
- `settle` has a reread-failed arm. It says the rows the press drew, and hands the focus to Try again when Show more left
  holding it. It does not cut `shown` back, which matches the base.
- Every reader keeps the closed runs through a failed reread: the rows, the fold heading's count, the Claims scope and the
  head's Resume target. Case RS1 (R1 in the plan) pins the Resume target.

## Parity with the base

Parity is read as the coordinator did in call 5533: the page read at each press, the presses taken or ignored, and Show more's
busy flag. The plan's table gives each concern side by side.

- **Show more.** On the base a failed reread removed Show more. Here it is hidden, so no press is possible where the base had
  none.
- **Page reads.** No page is read until Try again, as on the base.
- **Try again.** It re-reads the first page, as on the base.
- **T1's measured reads after Try again.** These are the same on both sides. When a run leaves the live frame they are
  `[151, 152]`, and after a Refresh they are `[151, 151]`. The base figures came from a throwaway case that ran T1's schedule
  on the base product, which was then deleted.

## Red on the base

Command: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/finished-reread.test.tsx`. It ran with the
new cases on the base product. Every new case was red under both triggers, except Z1, which pins the unchanged "nothing to
keep" path, and C1, which pins carry behaviour the base already has (see F1 below).

| Case | Red line on the base |
|---|---|
| edge B (re-pinned) | `the drawn rows stay: expected [] to deeply equal [ 200, 199, 198, ...(14) ]` |
| H1 (rejected; answered without runs) | `the held runs are kept, not replaced by a failure: expected 'failed' to be 'ok'` |
| H2 | `the stale page lands on nothing: expected [] to deeply equal [ 200, 199, ...(44) ]` |
| D1 | `expected [] to deeply equal [ 200, 199, ...(54) ]` |
| T1 | `the rows stay drawn while the line stands: expected [] to deeply equal [ 200, ...(54) ]` |
| P1 | `expected [] to deeply equal [ 200, ...(34) ]` |
| P2 | `expected [] to deeply equal [ 200, ...(44) ]` |
| K1 | `expected 'Could not load closed waves. Try agai...' to include undefined` (the new constant does not exist on the base) |
| J1 | `the same Try again element: expected <button ...> to be <button ...>` |
| I1 | `expected undefined to be 'failed'` |
| RS1 | `the sheet names run 200: expected 'Outside the panelRunsNo run is open.F...' to contain 'claims run 200 '` |
| C2 (F8 evidence: a carry lost through a failed reread) | `after the failed Refresh: expected +0 to be 21` |

The same run also had two failures in the existing block "the carry": F3 timed out and F8 failed as a result. That run hit a
memory-cap kill in the test slice. Both cases pass alone and in every later full run of the file.

## Green

| Check | Result |
|---|---|
| `finished-reread.test.tsx` | 80 tests passed after Task 1, and 81 after Task 2 (C1) |
| `runs-claims-tab`, `runs-claims-carries`, `programme-screen`, `programme-runs-answered` | 199 tests passed |
| `control-census` | 14 tests passed |
| `tsc --noEmit` | exit 0 |

## Mutation proofs

Each mutation was applied on the committed tree, its cases were run, and the tree was restored. The extra red cases a mutation
causes are listed in the build report and are not repeated here.

| Id | Mutation | Red line |
|---|---|---|
| M1 | The rejection arm returns `FAILED` without the decider | H1 (rejected): `expected 'failed' to be 'ok'` |
| M1b | The non-array arm returns `FAILED` without the decider | H1 (answered without runs): same line |
| M2 | Both arms spread the decider's answer with `epoch: mine` | H2: `no second page read from the old cursor: expected [ 151, 151 ] to deeply equal [ 151 ]` |
| M3 | The decider drops the "at least one run" condition | Z1: `no run to keep: the read fails: expected 'ok' to be 'failed'` |
| M10 | The decider sets `carry: null` | C2: `after the failed Refresh: expected +0 to be 21` |
| M5 | `moreToCome` without `&& !rereadFailed` | D1: `Show more waits for a reread that lands: expected <button> to be null` |
| M6 | `waitingOnPage` without `&& !rereadFailed` | P1: `the status is empty, with no count: expected 'Reading more finished runs…' to be ''` |
| M7 | The reread line's retry is `moreClosed` | T1: `Try again makes one read: expected +0 to be 1`; K1 shows the same line |
| M8 | The reread line says `CLOSED_FAILED` | D1: `expected 'Could not load closed waves. Try agai...' to contain 'Could not load closed waves again; sh...'` |
| M9 | The decider keeps `s.read.more` | K1: `the failed page is no longer marked: its Try again would read nothing: expected 'failed' to be 'idle'` |
| M11 | Delete `settle`'s reread-failed arm | P2: `the focus is on Try again: expected <a ...> to be <button ...>` |
| M12 | Two separate failed-line conditionals instead of one slot | J1: `the same Try again element: expected <button> to be <button>` |
| M4 (F1) | The success arm computes `prev` as `s.read.runs` instead of through `withCarry` | C1: `after the second reread's first page: expected +0 to be 21`; C2: `after Try again's first page: expected +0 to be 21` |

**F1.** C1 pins the carry into a second reread whose first page succeeds, and C2 pins it through a failed reread and Try
again. C1 is green on the base, because it pins behaviour the base already has. Its proof is M4, which turns both cases red.

M9 is proven through the hook's `more` word, not through "two alerts" as the plan's table said. With one failed-line slot the
reread line always wins the slot, so two alerts cannot happen. K1 and H1 assert that `closed.more` is `'idle'` after the failed
reread, which is the design's stated rule: a failed page's own Try again would read nothing.

## Fix round 1 (review 6143, call 5920)

Review 6143 found three rules of the reread-failed arm with no case behind them. Its mutants X5, X1 and X2 each left all 81
cases green. Each rule now has a case, and each case is proved by its mutant: red with it, green without it. The mutants were
applied and restored with the file tools, and `git diff` was clean on the product files after each. NC1 and CF1 run under both
triggers. The file has 86 cases.

| Case | Rule it pins | Mutant | Red line |
|---|---|---|---|
| NC1 | The arm cuts nothing back: a press that waited keeps its 60 rows, and Try again's auto-load reads the page from the 50th run once (F1) | X5: the arm also runs `setShown((n) => Math.min(n, Math.max(FINISHED_FOLD, measuredRows)))` | `the press's 60 stand: nothing was cut back to the 50 measured: expected [ 200, 199, 198, 197, 196, 195, …(44) ] to deeply equal [ 200, 199, 198, 197, 196, 195, …(54) ]` |
| CF1 | A fold closed in the same commit as the failure leaves the press to the base's cut-back, so the 50 stand and the status said no count (F2) | X1: the arm's condition drops `&& isOpen` | `the closed fold cut the press back to the 50 measured, as the base does: expected [ 200, 199, 198, 197, 196, 195, …(54) ] to deeply equal [ 200, 199, 198, 197, 196, 195, …(44) ]` |
| PG1 | The keep rule is for the same programme: another programme's failed first page is the failed read (F3) | X2: `keptThroughFailedReread` drops its `s.slug !== slug` half | `the held rows are another programme's: the read fails: expected 'loading' to be 'failed'` |

NC1's reads were measured at the tip before its expectations were written: after Try again, the next-page reads are exactly
`[151]`, the page from the 50th run, once, and the 60 stand once it lands. CF1 needs one commit that holds both the failure
and the closed fold. Clicking the toggle first does not make it: the click commits alone, settles the press through the closed-fold
cut-back, and the failure lands on a settled press, so X1 stays green. Rejecting the read first in the same `act`, then clicking,
puts both in one commit (measured with a throwaway log of `settle`'s inputs, removed: `rereadFailed` true, `isOpen` false). A
live run entering the frame cannot stand in for the click, because it moves the hook's key and a new first-page read supersedes the
failing one. Under X2, PG1 reads `loading`, not `ok`: the kept state names prog-a, so the view for prog-b shows it as loading.

## Deviations

- D-9834 (`reread-press-says-its-rows`, defined in the wave's dated plan): a press that drew rows the hook already held, then waited on a page that a failed reread
  made stale, keeps those rows and says them (`moreShownWords(n)`). This is the same rule by which partial failure says the rows
  of a press whose page failed. The base drew nothing and said nothing. `shown` is not cut back, which matches the base, so after
  Try again the auto-load fills the rest silently. The reads, the presses and the busy flag are the base's. Source: call 5878,
  decision 2, and item 1156.

## Limits

- The closed fold's heading now keeps its count through a failed reread, with its unread-cursor mark (`+`) while Show more is
  hidden. The base read `Finished · 0`. Runs held past the drawn rows cannot be drawn while the mark stands, because Show more
  waits for a reread that lands, so the heading can count more runs than are shown.
- The Claims scope and the head's Resume target keep the closed runs through a failed reread, where the base lost them. Resume
  can therefore name an older run while the mark stands. For example, when a run that left the live frame has not been read yet,
  Resume names the newest run read before it. The base had the same staleness while a reread was in flight; here it lasts until a
  reread lands. The coordinator the sheet acts on still comes from the programme's row.
- While the fold is closed, nothing says the list is stale: the alert is inside the fold body, as the base's alert was.
- `settle`'s reread-failed arm is guarded by `isOpen`, so a closed fold keeps the base's cut-back branch. The half matters only
  when the fold closes and the reread fails in the same commit, because a fold closed on its own settles its press first. CF1
  pins it, and goes red without it (mutant X1).
- No screen reader's speech was measured. The cases run in jsdom only.
- The decider `keptThroughFailedReread` lives in the hook file (L4) beside `withCarry`. That bends the rings. Task 6e's
  recorded follow-up (`finished-reread-focus.md`) moves the carry rule into an L1 module, and this decider should move with it.

## Process notes

- During the build, a throwaway measurement case was added to the test file with a shell heredoc instead of the file tools. It
  was removed again with the file tools before the commit, so it never entered history.
