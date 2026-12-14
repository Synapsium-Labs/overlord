# Finished rereads: drawn rows through a reread, and the focus through a shrink (task note)

Desktop polish wave 244, run 5877, plan task 6e (`runs-claims-review-round-3-carries`) in
`docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`, as committed on `main` at `2a5cda561b`. Built on `main` at
`4e55247441`, which holds #4318 (`b831e6a90c`) and #4816 (`2a5cda561b`). No deviation number was assigned. Fix round 3's tip
departed from the plan's "No new read or operator action": after a press that drew carried rows settled early, it read the
next page one press before the base read it (review 5900 F1). This note said then that the wave had found no deviation, which
was wrong. Fix round 4 removes the departure, so none is known at its tip. Fix round 1 answers review 5886 (findings F1 to F8)
under the coordinator's call 5355. Fix round 2 answers review 5896 (findings F1 to F7) under the coordinator's second
fix-round mail. Fix round 3 answers review 5899 (F1, the K2 measurement and F4, with evidence for F2, F3, F5 and F6) under the
coordinator's third, bounded, fix-round mail. Fix round 4 answers review 5900 (F1 to F3, with F4 to F10 taken as listed below)
under the coordinator's fourth fix-round mail and the operator's ruling of 2026-12-14: press-by-press parity with the base,
without dropping shown rows. Fix round 5 answers review 5971 (F2, F3, F5 and F6) with tests and this note only, under the
coordinator's last fix-round mail (calls 5533 and 5534). Call 5533 reads parity as the page read at each press, the presses
taken or ignored and Show more's busy flag, which review 5971 measured equal to the base's on 13 schedules, and accepts three
differences of rows and words as known limits (F1, F4 and F5, under Limits). That reading is the coordinator's, not an
operator ruling.

## In short

Both reported edges reproduce on the base. A passive reread of the closed runs (a run leaves the live frame, or Refresh)
replaced every held row with the new first page, so Finished rows drawn past the first 50 vanished until the panel's
auto-load read the next page and brought them back. A reread that shrank the list, or failed, could take away a focused Show
more, and the focus fell to the page.

The fix keeps the one read owner, `useClosedWaves` in `ProgrammeRuns.tsx`. When a reread's first page has a next cursor and
leaves out rows that were exposed before, it keeps those rows, at the end of the list, until a page read returns each of them
or a page read reaches the end of the pages. A count proves nothing (fix round 2): new runs on top can bring the measured runs
to the number exposed before while older drawn runs are still unread. A first page that answers the end drops them at once.
**The kept rows never read a page.** Every next-page read is still the panel's own auto-load or Try again. The auto-load
compares the drawn count with the rows actually measured, never the kept ones, so it reads at exactly the moments the base
read (fix round 1, F1). Fix round 2 measured the read sequences on the base and on the fix under the same schedules, with
pages a real `find` can answer. Fix round 3 closes the two press schedules where the carry still differed: a page is read only
from the current reread's own chain, never from the cursor a superseded chain left (F1), and whether a press waits on a page,
or does nothing after a failed one, is decided on the measured rows, as the base decides it (K2). Fix round 4 closes the last
one: a press that drew carried rows and then settled early (its page failed, or the fold closed while it waited) is cut back
to the measured rows as the base cuts it, while the rows it drew stay on screen, so the next page is read at the press the base
reads it (review 5900 F1).

`RunsPanel.tsx` hands the focus of a Show more that left to the nearest surviving control in the Finished section. Neither
path writes the status, so a passive reread announces nothing. `StuckBand.tsx` changes one comment.

## The causes

- **The drop.** `useClosedWaves` re-reads the first page whenever its key moves (the programme's open run ids) or on Refresh,
  and the answer replaced `runs`. With 60 rows drawn from two pages, the first page's answer left 50 held, so the panel drew
  50 and marked Show more busy (`shown` 60 is past what was held). Its auto-load effect then read the next page from the new
  cursor, and the rows came back. Measured in jsdom: 60, then 50, then 60, with nothing said.
- **The focus.** Show more renders only while more rows remain. A reread that answers no more than what is drawn (or a failed
  reread, which replaces the fold body with the failed line) unmounts it. Nothing moved the focus, so a focused Show more left
  it on the page. The press path already moved focus to the first new row, but only when a press was recorded and that row
  was there.

## The fix

- **`useClosedWaves` (`ProgrammeRuns.tsx`): a carry.**
  - **When it is made.** A reread's first page with a next cursor, which leaves out at least one run that was exposed before,
    carries those runs. A first page of the same length counts too: a newly closed run that pushes one old run off the first
    page carries that old run.
  - **What is exposed.** The measured runs, then the carried runs the measured ones do not hold, uncut. The `ok` read gains an
    optional `carried` count of the runs at the end that are carried, not measured. With no carry, the exposed read is the
    state's own object, so row identities and render counts are as before.
  - **How it ends.** Each page read that lands keeps only the carried runs no page has returned yet (fix round 2: by id, not by
    count). A page read that lands with no next cursor resolves the carry: then only what the reads measured is exposed, so a
    run that was really removed goes. A failed page keeps the carry. A first page that answers the end carries nothing.
  - **What it does not do.** The hook makes no page read of its own.
  - **Which chain a page is read from** (fix round 3, review 5899 F1). The held read records the reread whose first page it
    starts from. While a reread's first page is out, the cursor held is the superseded chain's, so `more()` reads nothing; the
    first page brings the new cursor and the panel's auto-load reads from it then. A page of a superseded chain still changes
    nothing when it lands, so its end releases no carried run.
  - **Who sees the carried runs** (review 5896 F3). Every reader of the exposed runs sees them as it saw them before the
    reread: the drawn Finished rows, the fold heading's count, the Claims panel's project list and run scope
    (`RunsClaimsTab.tsx`), and the head's Resume target (`newestRun`). Read from the code, not measured: the Claims scope keeps
    what it had instead of dipping and regrowing as on the base. Only the panel's page reads and its press decisions count the measured rows alone. No test
    pins the heading count or the Claims scope while a carry is held. How long a carry can last is under Limits.
- **`RunsPanel.tsx`: eligibility on the measured rows.** The auto-load's condition is the base's, with the drawn count
  compared with the rows of the measured runs (`measuredRows`). Since fix round 3, so are the two press decisions: a press
  waits on a page (and Show more reads `aria-busy`) when the drawn count is past the measured rows, and a press after a failed
  page does nothing when every measured row is drawn (review 5899 K2). Each is the same as before whenever nothing is carried,
  so a carried row never makes a press eligible by itself.
- **`RunsPanel.tsx`: the rows on screen apart from the press count** (fix round 4, review 5900 F1). The panel keeps two
  counts. `shown` is the base's press count, and every paging decision reads it: the auto-load, a press waiting on a page,
  the refusal after a failed page, and when a press is drawn. When a press settles early (a failed page, or the fold closed
  while it waited), `settle` cuts `shown` back to the measured rows, as the base does. `kept` is how far that cut-back would
  otherwise have pulled rows off the screen: the rows that press drew from a carry. The rows drawn are the larger of the two,
  and Show more is drawn while that is short of the exposed rows or a page is left. A later press draws only the rows past
  the kept ones, and says that count. With nothing carried the two counts are equal, so nothing changes from the base.
- **`RunsPanel.tsx`: the focus.**
  - **The record.** Show more takes a stable callback ref. React detaches a ref before it removes the node, so when the ref
    is detached while the button is the active element, the panel records that the focus left with it. An attach clears the
    record: a suspending boundary that hides the panel detaches the ref and attaches it again when it shows the panel, and that
    is no removal (pinned since fix round 4).
  - **Where it is consumed.** With no press recorded, the layout effect of the commit that removed the button hands the focus
    on. With a press recorded, `settle` (task 6f's one decider) reads and clears the record when that press settles. A press's
    button stays while its page is awaited, and a fold that closes or a reread that fails settles the press in the passive
    effect after the commit that removed the button, not in that commit. In `settle`'s early branch (a closed fold or a failed
    page) it hands the focus on too, but only when the focus is still on the page (fix round 3, review 5899 F4). Otherwise,
    when the row it wanted to focus is not there, it falls back to the same hand-off, under the same check.
  - **Where the focus goes.** The nearest control the Finished section still has (`focusSurvivor`): Try again on a failed
    line, else the last drawn row's run link, else the fold's toggle.
  - **No stealing.** A focus that was anywhere else when the button went never sets the record, so it is never moved. A
    focus moved to another control after the button went and before the press settles stays there too.
- **`StuckBand.tsx`.** The `StuckRow` comment named the programme page as a caller. The Runs & claims tab's Runs panel draws a
  stuck row's Abandon itself, so the comment now names the Stuck band alone.

There is no new route, fetch, poll, timer, button, operator action, word or layout. On every schedule measured, each action
starts the page read the base starts, at the same press. Before fix round 3, two presses on a carry could read one page more
(review 5899 K2). Before fix round 4, a press that drew carried rows and settled early moved the next page's read one press
earlier (review 5900 F1). The one read the base makes that the fix does not is the read of a superseded chain's cursor, from a
press in a reread's window (F1). Task 6f's press ordering, the one stable polite region with a fresh node per saying, the partial-failure count, Try
again and cancellation are unchanged.

### What fix round 1 changed, and why (review 5886)

| Finding | Ruling (call 5355) | What changed |
|---|---|---|
| F1: the hook's refill read pages the base did not (20 drawn of 50; fold closed; another tab) | No next-page request where the landed path makes none | The refill effect is deleted; the panel's auto-load counts measured rows only |
| F2: the in-flight guard and its reset had no red case | Pin them, or remove them with evidence | Removed: with the refill gone the page-read callers are the base's again, and the base's `more === 'reading'` guard governs. Two characterisations pin it: a superseding reread, and a press or Try again during a page read |
| F3: the carry's stop term had no red case | Prove it with a non-null cursor at the target | Pinned then by a count target. Superseded by fix round 2: a count proves no run, so the case now pins the opposite, and its "no further read" could not fail for the stop term (review 5896 F4: only 60 of 100 measured rows were drawn, so no read was eligible either way) |
| F4: the press-path hand-off had no red case | Drive a real focus, a pending press and a shrink with no first new row | Pinned, with its no-steal twin |
| F5: a new run displaced the last carried row; Show more busy (advisory) | Measure; address only within F1 and task 6e | The exposure is no longer cut, so no old row leaves (measured below). Show more is busy then because the base's own auto-load reads that page at that moment |
| F6: `focusSurvivor`'s on-the-page check had no red case | Pin it, or remove it | Removed: the record is set only when the removed button held the focus, and it is consumed in that commit (or, with a press waiting, when the press settles, which a removal of its button forces at once) |
| F7: the ref comment claimed an effect no test showed | Remove or narrow | Reworded to what is true |
| F8: the carry's length term had no red case | Pin it, if it stays | Replaced by "the first page leaves out a run exposed before", pinned by a new run pushing an old run off a same-length first page |

The removed settle-early-branch hand-off of `da2af7f5b6` is back, because review 5886 found the schedule that reaches it. A
press waits on its page while Show more holds the focus, and a live run arriving folds the Finished list: the fold follows
`finishedStartsOpen` until the operator toggles it. It is now pinned by its own case.

### What fix round 2 changed, and why (review 5896)

| Finding | What changed |
|---|---|
| F1: with new runs on top, the carry ended when the measured count reached the count exposed before, while older drawn runs were still unread, so a page with a cursor dropped them until the next page | The carry keeps each run until a page returns that run's id, or a page answers the end. Reproduced first on the reviewed tip: run 51 left at R4's third page, and in the press case 20 rows a press had drawn left at the second page |
| F2: R4's third page held 51 runs with no cursor, which a real `find` cannot answer, and R4 watched only a count | R4, R6 and the press case answer every read as the real `find` does (at most 50 runs, a cursor only when more remain) and record, at each answered boundary, the cursor read, the previously drawn ids not drawn, the drawn count and the carried count. The read sequences were measured on the base, not inferred |
| F3: the carry was called "on screen only" while the heading count, the Claims scope and Resume read it | The comments and this note name every reader (above). No reader gained a scope it did not have before the reread: each keeps what it had instead of dipping and regrowing |
| F4: F3's "no further read" could not fail for the stop term; schedule (e) had no case | Schedule (e) is covered in two parts. With every measured row drawn and a cursor left, the base's own auto-load reads the next page: R4's third page, for a run leaving the live frame, shows the fix making exactly that read and no other. With fewer drawn, R6 shows on Refresh the carry ending on a page that still has a cursor, the measured rows exceeding the 120 drawn, and no read following. F3 is rewritten for the new rule |
| F5: the test file's base matrix said A' next-page was green on the base | Corrected: red on both triggers since fix round 1 added its first-moment assertion |
| F6: the note said every remaining guard fails when deleted, but the ref's attach branch has no red case | Corrected below: the attach branch (`else moreLeftFocused.current = false`) is a defensive reset with no red case; deleting it leaves the files green, and no reachable schedule needing it was found |
| F7: an unconfirmed schedule (a failed reread whose passive effect runs a task later, with a click in the gap) | Not traced and not reproduced, so no product change. Superseded by fix round 3: review 5899 reproduced it (F4, below) |

### What fix round 3 changed, and why (review 5899)

| Finding | What changed |
|---|---|
| F1: a press in a reread's window read the superseded chain's cursor under the new reread; when that read answered the end before the new chain's page, it released the carry and 31 drawn runs left (not a regression: the base reads and loses the same) | The held read records the reread it starts from, and `more()` reads nothing while a reread's first page is out. The press still draws the rows held and says so; the auto-load reads from the new cursor once the first page lands |
| K2 (killed as important, measured): two presses on a carried Refresh were taken and read one page more than the base | Whether a press waits on a page, or does nothing after a failed one, is decided on the measured rows. Round 2's press case changes with it: the press now waits, as on the base |
| F4: a focus moved to another control between the fold's commit and the press's passive settle was taken by the early branch's hand-off | The early branch hands the focus on only when it is still on the page, as the other branch already did |
| F2 (minor): the carry rule is decision logic inside the L4 hook | Not extracted this round (the coordinator's ruling); the base paged inside the same hook. Listed under Limits |
| F3 (minor): a press can draw carried rows that a later page proves gone | Disclosed under Limits; no test covers it |
| F5 (minor): stale comments, counts and wording | Corrected: the test header's "rows on screen" and its edge A base line, the panel header's "end of what is held", R6's oldest held run (71, not 51), the settle comment's "in the commit", and this note's "now", case counts and the auto-load mutant's count |
| F6 (minor): with the fold closed a carry outlives a reread | Disclosed under Limits, with the readers that see it |

### What fix round 4 changed, and why (review 5900)

| Finding | What changed |
|---|---|
| F1 (accepted, must fix): after a press that drew carried rows settled early, by a failed page and Try again or by the fold closing while it waited, the next page was read one press before the base read it | The panel keeps the base's press count for every paging decision, cut back on an early settle as the base cuts it, and a separate count of the rows that cut-back kept on screen. The header's "no deviation" and the old "without a failed page they agree" are corrected; both early-settle paths were measured |
| F2 (accepted, must fix): five one-edit mutants of guards survived | Each now has a red case: the early branch with nothing focused; the fallback with nothing focused; a focus moved on the fallback path between the commit and the settle; a suspending boundary that hides and shows Show more again (the attach branch, which is reachable and stays); and a page of another programme. The slug test inside the page's landing could never decide, since the state's programme changes only by a first read, which is a newer chain, so it is removed and the epoch check it duplicated is pinned by the new case (4 red when deleted) |
| F3 (accepted, must fix): the failure-then-Try-again schedule and the fold-closed one had no committed case | Two committed cases trace each action: the reads it started and Show more's busy flag, which equal the base's (measured on the base's product files), and the rows and status, with the base's beside them |
| F4 (minor): the slug term had no red case | As F2 |
| F5 (minor): Try again in a reread's window reads nothing | Left as disclosed under Limits; no case added |
| F6 (minor): the carry's other readers are unpinned | Left as disclosed under Limits. The line that said the Claims scope "keeps what it had" now says it is read from the code |
| F7 (minor): carried rows carry no mark, and press-drawn carried rows can leave silently | Left as disclosed under Limits |
| F8 (minor): decision logic in L4 with no named follow-up | A follow-up is named under Limits and asked of the coordinator to file |
| F9 (minor): stale text and incomplete mutant tables | The test header's "never busy" is corrected; the file counts are named; this round's mutant table includes the guards that already had red cases (the failed page's two carry pass-throughs, the first page's cursor term) |
| F10 (minor): the order cases, the control and the browser runs prove less than they seem | Disclosed: unchanged this round (see Limits); no browser case drives an early settle (this row said "a press or a settle" until review 5971 F6) |
| Advisory: the F4 synthetic case did not record the order at the move | Both synthetic cases now record the status and the active element at the move, so a scheduler that settled first would turn them red |

### What fix round 5 changed, and why (review 5971)

No product file changed in this round: the coordinator scoped it to tests and this note.

| Finding | What changed |
|---|---|
| F1 (important; accepted as a known limit by call 5533): a press draws 160 rows where the base draws 150, and says "10 more" where the base says "20 more", for one press | Named under Limits with the reviewer's figures |
| F2: the two traced cases run 5 to 6.4 s and timed out at vitest's 5 s default under load | Each has an explicit 60 s limit, as other slow pwa cases do, and so do this round's two new cases |
| F3 (important as to guard strength): three one-edit mutants of the two counts survived (N2, N14, N6) | Two committed cases for the reviewer's schedules S11 and S12. Each asserts the reads equal the base's at every action (the next page's cursor, the finds left out, Show more's busy flag; a press the base takes is taken here too, or every later read would move by a press) and that no drawn row leaves the page, since no page proves a run gone. Neither asserts what a press draws or says while the rows kept stand above the press count. N2, N14 and N6 are each red against them (table under Evidence) |
| F4 (minor; accepted as a known limit by call 5533): after an early settle with the rows kept far above the press count, up to seven taken presses draw nothing and say nothing | Named under Limits with the reviewer's figures. No case pins it as required: S11 and S12 assert the rows and the reads only |
| F5 (minor; accepted as a known limit by call 5533): the positions case | The Limits wording now says it happens only on the last page, and that the server has no path today for a closed run to leave the closed read |
| F6 (minor): the browser sentence was inaccurate | Corrected: the keyboard, scripted-press and passive-reread browser cases press Show more and settle presses that waited on a page; none drives an early settle |
| N10 (`mine = epoch.current` in `more()`) | No change: it is equivalent, as the review says, since the guard before it has already returned unless the two are equal |

## Evidence

Every run is through `ccrc test` from `pwa/`, with package-local binaries and bounded workers. The real-Chrome runs used the
Playwright Chromium build (`CCRC_CHROME` pointed at it), since the default Chrome path is absent on this box. "main" below is
`4e55247441`'s product code and "round 0" is the first pushed tip `47d80e8905`. Each section names its own tip: "now" in fix
round 1's table is fix round 1's tip (`5f1cbed0fe`), in fix round 2's tables fix round 2's (`76b1e461a4`), in fix round 3's
fix round 3's (`19c804b23f`), and in fix round 4's this round's.

**Red first, on main** (the first build):

- `test/finished-reread.test.tsx` (new, `--maxWorkers=2`): 20 cases, 8 red and 12 green. Each edge runs once per trigger
  (a run leaves the live frame, Refresh).
  - Red: the drawn rows survive the reread (`expected 50 to be greater than or equal to 60`, and Show more read busy); a
    failed page keeps the drawn rows, both at the failure and while Try again re-reads (`expected 50 …`); Show more removed by
    a shrink hands the focus to the last drawn row's link, and a failed reread hands it to Try again (both
    `expected <body> not to be <body>`).
  - Green, and they must stay green: a first page that answers the end drops to exactly what it measured; a page read that
    answers the end leaves exactly what was measured, with no obsolete row; no focus is taken from the fold toggle, from a
    control outside the panel, or when nothing is focused; a focused Show more that stays on the page keeps the focus.
- `browser/programme-runs-tab.browser.test.ts`, two new cases (`--maxWorkers=1`): a passive reread sent as a runs frame on
  the fleet socket, with the next page held until released, was red at `expected 50 to be greater than or equal to 60`.
  A shrink that removed a focused Show more was red at `the focus fell to the page`. The other 16 cases in the file were
  green.

**Fix round 1, red first.** 15 new cases, measured on main, on round 0 and at fix round 1's tip (35 cases in the file then,
all green). In each, the `find` fake records every next-page read with its cursor.

| Case | main | round 0 | now |
|---|---|---|---|
| R1: 20 drawn of 50; the reread answers 40 with a next cursor: zero next-page reads (both triggers) | green | red (reads one) | green |
| R2: the fold closed: zero reads while closed; opening it reads one page, from the 50th run (both) | green | red | green |
| R3: the hook alone (another tab), 70 held, a shrinking reread: zero reads | green | red | green |
| R4 as fix round 1 wrote it: 150 runs over three pages, all drawn: two reads, from the 50th and 100th runs; the drawn count never below 150 (both). **Superseded by fix round 2**: for a run leaving the live frame its third page held 51 runs with no cursor, which a real `find` cannot answer, and it watched a count, not ids | count green, rows red (fall to 50) | green | green |
| R5: 60 drawn; the next page ends short: the 60 stay at the first answer, exactly the measured rows at the end, one read (both) | red at the first answer | red (no `carried`), as fix round 1 recorded it; review 5899's reproduction lens measured edge A' next page green on round 0's product, with edge A the case red for the missing count. Not re-measured here | green |
| F3: 100 held, 50 carried; one page read reaches the target with a next cursor and leaves out one carried run: it is gone, `carried` is 0, no further read | red | red | green |
| F8: 50 runs all drawn; a new run pushes one old run off a same-length first page: no old row leaves, one read, 51 at the end | red | red (the 50th old row leaves) | green |
| F5: 70 runs all drawn; a new run and 49 old on the first page: no old row leaves; 71 at the end | red | red | green |
| F2 (a): a reread supersedes a page read in flight: the stale answer changes nothing, no duplicates, paging still works | green | green | green |
| F2 (b): during a page read, Show more, the read itself and Try again start no second read | green | green | green |
| F4: focused Show more, a pending press, a shrink below the press's first new row: the focus on the last drawn row, nothing counted said, one read; and its no-steal twin | red; twin green | green | green |
| Early branch: focused Show more, a pending press, a live run folds the list: the focus on the toggle, one read | red | green | green |

Fix round 1 said R4's two reads were the base's own for both triggers. That held only for its fixture: with real pages, a run
leaving the live frame takes three (fix round 2, below). F2's cases are characterisations, green everywhere, which show the
removed in-flight guard is not needed. On main, 17 of fix round 1's 35 cases are red.

**Fix round 2, red first and the read sequences.** Every page in R4, R6 and the press case is one a real `find` answers (at
most 50 runs; a cursor only when more remain). "Reviewed tip" is `5f1cbed0fe`'s product code under the new tests; "main" is
`4e55247441`'s, run in a scratch worktree with the new tests (removed afterwards). The cursor named is the run whose id the read
starts after, counted from the top of the reread's first page.

| Case | Next-page reads, main | Next-page reads, now | Rows: main | Rows: reviewed tip | Rows: now |
|---|---|---|---|---|---|
| R4, a run leaves the live frame: 150 old runs, all drawn (three pages, the third with no cursor); the reread's pages are 50, 50, 50 with a cursor, and 1 | 50th, 100th, 150th | 50th, 100th, 150th | drop to 50, 100, 150, then 151 | run 51 missing at the third page (150 drawn, carried 0) | 151 drawn at every answer; carried 101, 51, 1, 0 |
| R4, Refresh: the same 150 runs; pages 50, 50, 50 with no cursor | 50th, 100th | 50th, 100th | drop to 50, 100, then 150 | green | 150 at every answer; carried 100, 50, 0 |
| R6, Refresh: 170 closed, 120 drawn of 150 held; the reread's third page has a cursor (schedule (e) with fewer rows drawn than measured) | 50th, 100th | 50th, 100th | rows drop | green | no drawn run leaves; the carry ends on that page with a cursor; no read after |
| R6, a run leaves the live frame: the same, 171 closed | 50th, 100th | 50th, 100th | not reached: red first at the carried count | red (the oldest held run, unread, is not carried; it was below the drawn rows) | the oldest held run stays carried below the drawn rows and causes no read |
| The press case: 100 old runs all drawn, 25 runs leave the live frame, Show more pressed while the second page is out | 50th, 100th | 50th, 100th | the press draws nothing: the base is already waiting on a page then (100 shown, 50 measured), so it ignores the press; 100 drawn at the end | 20 rows the press drew leave at the second page (it brings the measured runs to 100, with a cursor) | 120 drawn throughout; the press says "20 more" once; the focus stays on Show more. Superseded by fix round 3: the press now waits as on the base, 100 drawn throughout, nothing said |
| F3 (rewritten): a carried run no page returns stays carried while a cursor remains; the page that answers the end drops it | not measured (red at its first carry assertion) | 2 | n/a | red | green |

The final true shrink is tested separately and unchanged: a first page that answers the end, and a next page that answers
the end with fewer rows (edge A'), drop to exactly what was measured. On the reviewed tip 4 cases of the new file are red (R4
and R6 for a run leaving the live frame, F3, the press case). On main 20 of 38 are red. In R4 and R6 the read-sequence
assertions pass there. The press case's hard row assertion fails on main before its read assertions run, so its main sequence
was measured in a scratch copy with that assertion softened (100 drawn, reads from the 50th and 100th run). The sequences above
are measured, not inferred. The file had 38 cases at fix round 2's tip, all green.

**Fix round 2, the stop rule's mutants** (one edit at a time in the scratch worktree, the three focused files each time):

| Edit | Red |
|---|---|
| The reviewed tip's count rule (its product file) | 4: R4 and R6 for a run leaving the live frame (R4 on row presence: run 51 missing at the third page), F3, the press case (on row presence: 20 drawn rows leave) |
| The end-of-pages term deleted (the carry outlives a page that answers the end) | 3: edge A' next page (both triggers), F3 |
| Any page read ends the carry | 6: R4 and R6 (both triggers), F3, the press case |
| The emptiness term deleted (an empty carry is kept) | 0: equivalent, since an empty carry appends nothing; not claimed as pinned |

No mutant changed a read sequence.

**Fix round 3, red first and the read sequences.** Six new cases (the F1 press in both answer orders, the F1 control, the two
K2 cases, the F4 synthetic focus move), and round 2's press case and edge A's busy assertion changed. "Reviewed tip" is
`76b1e461a4`'s two product files under the new tests, "main" is `4e55247441`'s, both in a scratch worktree removed afterwards.
The read sequences on main and the reviewed tip were measured with every assertion of the new cases softened, so each mismatch
printed what was received. A cursor below is the id the read starts after. F1's schedule: 150 closed (ids 200 to 51), 100 held,
80 drawn; a run (300) leaves the live frame, so the closed runs are 151; Show more pressed once before the reread's first page
answers. K2's: 150 closed (250 to 101), 100 held, 60 drawn; Refresh; two presses while the second page is out.

| Case | main | reviewed tip | now |
|---|---|---|---|
| F1, the superseded read answered before the first page | reads 101 at the press, then 152 and 102 (three); drawn 100, 50, 100, 100 at the answers: drawn runs missing at an answer (the base's own drop) | reads 101 at the press, then 152 and 102 (three); 100 drawn at every answer, none leaves; one run still carried at the end | no read at the press; 152 and 102, both started after the first page lands; 100 drawn at every answer, none leaves; the press draws the 20 held rows and says so once; the focus stays on Show more |
| F1, the first page answered before the superseded read | reads 101 at the press, then 152 (two); drawn 50, 100, 100; 31 runs drawn before the reread (151 to 121) leave; the focus falls to the page | reads 101, then 152 (two); the superseded read's end releases the carry, so the 31 drawn runs 151 to 121 leave until the new chain's page lands; the focus falls to the page | as above: 152 and 102; none leaves |
| F1 control: a page read made before the reread answers the end after the first page | red at the carried count (main carries nothing) | green | green: the superseded end releases nothing, 51 stay carried |
| K2: two presses while the second page is out | one read, from 201; both presses ignored, nothing said; the rows fall to 50 (the base's own drop) | reads 201 and 151; both presses taken (60 to 100), "20 more finished runs shown" said | one read, from 201; both presses wait; nothing said; 60 drawn throughout; the focus stays on Show more |
| K2 after a failed page: a press with every measured row drawn | the press does nothing, nothing said; the rows fall to 50; Try again reads from the 50th run | the press draws 10 carried rows and says "10 more finished runs shown" | the press does nothing and says nothing; Try again reads from the 50th run; 60 drawn |
| F4: the focus moved to another control between the fold's commit and the press's passive settle | green (main has no hand-off) | red: the fold's toggle takes the focus | green |
| Round 2's press case, now asserting the base's waiting press | red (its own drop) | red (the press draws 20 and says so) | green |
| Edge A, now asserting Show more busy while the auto-load's page is read (both triggers) | red (its own drop and carried count; busy as asserted) | red (not busy) | green |

On the reviewed tip 8 of 44 cases are red; on main 25 of 44. The F4 case is driven outside `act`: inside `act` React runs the
passive effects in the commit's own task, so a microtask cannot fall between them (a first version inside `act` stayed green on
the reviewed tip and was rewritten).

**Fix round 3, its guards' mutants** (one edit at a time in the scratch worktree, the three focused files, 102 cases each):

| Edit | Red |
|---|---|
| The reread-window term deleted (`more()` reads from a superseded chain's cursor again) | 2: the F1 press, both orders |
| Waiting on a page decided on the exposed rows again | 4: edge A (both triggers, on the busy flag), K2's two presses, round 2's press case |
| The failed page's press refusal decided on the exposed rows again | 1: K2 after a failed page |
| The early branch's on-the-page term deleted | 1: the F4 synthetic focus move |
| The auto-load back to the exposed rows | 19 |

**F5, measured** (70 runs all drawn, a run leaves the live frame, the first page holds it and 49 old runs with a next
cursor): the drawn rows never fell below 70 and no old row left; at the first page's answer 71 rows are drawn (50 measured,
21 carried). Show more reads `aria-busy` true then. This is because 80 rows are asked for and 71 are exposed, and the panel's
auto-load reads the next page at that moment, as main's does (on main the rows also fall to 50 then). At the end, 71 are
drawn: the new run and the 70 old ones.

**Fix round 1's guards and their red cases** (one edit at a time at fix round 1's tip `5f1cbed0fe`,
`test/finished-reread.test.tsx`, restored after). Not every
guard had one then: the ref's attach branch (`else moreLeftFocused.current = false`) had none. Deleting it left this file and
`runs-claims-tab.test.tsx` green (review 5896 F6). It was called a defensive reset with no reachable schedule found; fix round 4
found one (a suspending boundary) and pins it. The layout effect's
`pressedAt.current === null` term is pinned by two `runs-claims-tab.test.tsx` cases, not by this file. The first row's stop
term is the count target fix round 2 replaced (its mutants are above).

| Deleted or changed | Red |
|---|---|
| The carry's stop term (`runs.length < carry.target`, fix round 1) | 1 (F3) |
| The carry term back to `prev.length > answered.length` | 1 (F8) |
| `settle`'s fallback when the first new row is not there | 1 (F4) |
| `settle`'s early-branch hand-off | 1 (early branch) |
| The layout effect's hand-off | 4 (edge B's hand-off and failed-reread cases, both triggers) |
| The auto-load back to the exposed rows | 11 at fix round 1's tip (edge A, A', A'', R2, F3, the focused-Show-more edge A case). Review 5899's reproduction lens measured 14 at fix round 2's tip (R6 twice and the press case added); at fix round 3's tip it is 19 (below) |

**Real Chrome at fix round 1's tip.** In the passive-reread case, the page counts every next-page request after the reread. It waits 300 ms
after the page lands, then asserts exactly one request, from the 50th run's id. The file passes 18 of 18.

**Other checks at fix round 1's tip.** `tsc --noEmit -p .` is clean. The files matching `test/programme`, `test/runs` and `test/stuck`, plus
`finished-reread`, pass: 23 files, 761 tests. The three focused files pass 93 of 93.

**At the fix round's tip, before the push** (after renaming the tests' "refill" to the next page's read, and narrowing the
panel's comment on when the focus record is consumed):

- The three focused files: 93 of 93, with no type errors. `tsc --noEmit -p .`: clean.
- The pwa census files and the guards that read the browser folder (16 files, 216 tests, at load about 14, with a 60 s
  per-case limit).
- `anchors`, `citations`, `delegation-census` and `hibernate-census` (67 of 67), and `topology-clean` and `deviation-refs`
  (100 of 100, local).
- `browser/programme-runs-tab.browser.test.ts`: 18 of 18. Two earlier tries at this tip found no test file at all: the
  shared test slice was at its memory cap, with other runs in it, and killed the run's startup. The third, once the slice
  had drained, ran the file.

**At fix round 2's tip, before the push** (each through `ccrc test`, in the foreground):

- The three focused files: 96 of 96. `tsc --noEmit -p .`: clean.
- The files matching `test/programme`, `test/runs` and `test/stuck`, plus `finished-reread`: 23 files, 764 tests.
- The pwa census files and the guards that read the browser folder: 16 files, 216 tests (60 s per-case limit).
- `anchors`, `citations`, `delegation-census` and `hibernate-census` (67 of 67), and `topology-clean` and `deviation-refs`
  (100 of 100, local).
- `browser/programme-runs-tab.browser.test.ts` in real Chrome: 18 of 18, at its first start (load about 4). Its passive-reread
  case still counts exactly one next-page request. That case reads one page, so it does not exercise the id rule.

**At fix round 3's tip, before the push** (each through `ccrc test`, in the foreground):

- The three focused files: 102 of 102 (44 in `finished-reread`, 53 in `runs-claims-tab`, 5 in `programme-runs-answered`).
  `tsc --noEmit -p .`: clean.
- The files matching `test/programme`, `test/runs` and `test/stuck`, plus `finished-reread`: 23 files, 770 tests.
- The pwa census files and the guards that read the browser folder: 16 files, 216 tests (60 s per-case limit).
- `anchors`, `citations`, `delegation-census` and `hibernate-census` (67 of 67), and `topology-clean` and `deviation-refs`
  (100 of 100, local).
- `browser/programme-runs-tab.browser.test.ts` in real Chrome: 18 of 18, at its first start (load about 5). No browser case
  drives this round's schedules: the F1 press, K2 and the F4 focus move are jsdom only.
- A merge-tree probe against `origin/HEAD`: clean.
- A task review of this round's diff (one Sonnet reviewer, spec ✅, approved, four minors, none important). Its first
  minor is the measured conflict under Limits. Two others became comments: the F1 order cases run alike with the fix,
  and only the press's settle empties the status the F4 case waits on. Its fourth: it re-ran none of the counts. The
  focused files were re-run after those comments (102 of 102); the wording changes had no second review.

**Fix round 4, red first and the traces.** Ten new cases: the two traced early-settle cases, the cut-back case once per kind
of failed page (rejected, answered without runs), four focus cases (nothing focused on the early branch and on the fallback, a
focus moved on the fallback path, the suspending boundary) and the slug change in two answer orders. "Reviewed tip" is
`19c804b23f`'s two product files under the new tests; "main" is `4e55247441`'s, both in a scratch worktree removed afterwards.
On the reviewed tip 2 of 54 cases are red, the two traces; the other new cases pin behaviour the reviewed tip already had,
and exist to kill mutants. On main 29 of 54 are red. The traces' setup asserts the carry main does not make, so main's trace
was measured in a scratch copy with those assertions softened. The schedule: 300 old closed runs (400 to 101), 120 drawn of
150 held, 25 runs (525 to 501) leave the live frame, and the reread's pages from runs 376 and 326 leave 25 old runs carried
below the 150 measured; then:

| Action | Page reads started: main | reviewed tip | now | Rows drawn: main / now |
|---|---|---|---|---|
| Press 1 | none | none | none | 140 / 140 |
| Press 2 | from 276 | from 276 | from 276 | 150 / 160 (10 carried) |
| Its page fails, or the fold is closed | none | none | none | 150 / 160 (0 / 0 with the fold closed) |
| Try again (failure path) | from 276, Show more not busy | from 276, Show more busy | from 276, not busy | 150 / 160 |
| The page lands, and the fold is opened (fold path) | none | none | none | 150 / 160 |
| Press 3 | none | none | none | 170 / 170 |
| Press 4 | none | **from 226** | none | 190 / 190 |
| Press 5 | from 226 | none | from 226 | 200 / 200, then 210 |

Main says "10 more finished runs shown" after the failed page and "20 more" at press 3; the fix says "20 more" and then "10
more", since its press 2 drew the 10 carried rows that main's press 3 draws. With the fold closed, the status says nothing
either way.

**Fix round 4, the guards' mutants** (one edit at a time in a scratch worktree at the round's last test commit, the three
focused files, 112 cases each; the unmutated tree is 112 of 112 at the same commit, and each mutant's own run is restored after):

| Edit | Red |
|---|---|
| The early branch's `left` term deleted (review 5900 M1) | 1: the early branch with nothing focused |
| The fallback's `else if (left)` made `else` (M2) | 1: the fallback with nothing focused |
| The success path's outer on-the-page term deleted (M4) | 1: the focus moved on the fallback path |
| The page landing's epoch check deleted (what M5's removed slug term duplicated) | 4: the slug change answered after the new first page, the F1 control, F2 (a) and F4 |
| The ref's attach branch deleted (M6) | 1: the suspending boundary |
| The cut-back on the exposed rows again | 2: both traces |
| `kept` never set (the rows are cut back with the count) | 4: both traces and both cut-back cases |
| Show more drawn on the press count rather than the rows drawn | 2: both cut-back cases (Show more stays with every exposed row drawn) |
| A page answered without runs drops the carry | 1: the cut-back case for that kind |
| A rejected page drops the carry | 5 |
| A first page carries with no cursor | 14 |
| Fix round 3's reread-window term deleted | 2 |
| Waiting on a page decided on the exposed rows | 6 |
| The failed page's press refusal on the exposed rows | 1 |
| The auto-load on the exposed rows | 21 |
| `kept` bounded by the press count on an early settle (review 5971 N2; measured at fix round 5) | 1: S12, whose second early settle takes rows 1190 to 1101 off the page |
| `kept` cleared on a successful settle (N14; fix round 5) | 2: S11 and S12, 130 drawn rows taken off at press 1 |
| The auto-load on the drawn rows (N6; fix round 5) | 2: S11 and S12, on the reads: pages read right after Try again with no press |

**At fix round 4's tip, before the push** (each through `ccrc test`, in the foreground):

- The three focused files: 112 of 112 (54, 53 and 5). `tsc --noEmit -p .`: clean.
- The files matching `test/programme`, `test/runs` and `test/stuck`, plus `finished-reread`: 23 files, 780 tests.
- The pwa census files and the guards that read the browser folder: 16 files, 216 tests (60 s per-case limit).
- `anchors`, `citations`, `delegation-census` and `hibernate-census` (67 of 67), and `topology-clean` and `deviation-refs`
  (100 of 100, local).
- `browser/programme-runs-tab.browser.test.ts` in real Chrome: 18 of 18, at its first start (load about 5). Its keyboard
  Show more, scripted-press and passive-reread cases press Show more and settle presses that waited on a page, but none drives
  an early settle (a failed page, Try again, a fold closed while a press waits, or a press that draws carried rows), so this
  round's schedules are jsdom only (review 5900 F10; this sentence said "no browser case drives a press, a settle" until
  review 5971 F6).
- A merge-tree probe against `origin/HEAD`: clean. A scan of the diff and the commit messages for private names: clean.
- A task review of this round's diff (one Sonnet reviewer): spec ✅ on the operator's ruling and F1 to F3, approved, no
  critical or important finding. Its minors: `kept` is not cleared when the carry resolves (disclosed under Limits); the slug
  term's removal is sound; the slug case's red under the epoch check's deletion was not shown to it (it is in the mutant table
  above: 4 red); the status differs from main's after a cut-back (disclosed). It re-ran no counts. The text added after it
  had no second review.
- One slip: the round's first test additions were appended to the test file with a shell heredoc, not the file tools.

**Fix round 5, the reviewer's schedules S11 and S12.** The setup: 300 closed runs (1300 to 1001), 200 drawn, the auto-load's
read of the fifth page out, then a press to 220 that waits on it, and Refresh. The new first page carries the 150 runs below
it; the stale fifth page lands on nothing; the new second page fails; Try again's page lands. S11 then presses twelve times;
S12 presses twice, then a third press waits on a page that fails, and Try again's page lands, then seven more presses. Run on
`4e55247441`'s two product files in a scratch worktree (removed afterwards), with the one assertion of the carry, which main
does not make, taken out of the copy: the reads, the finds left out and Show more's busy flag equal the committed literals at
every action (S11: pages from 1251 at the first page and again at Try again, 1201 at press 3, 1151 at press 5, 1101 at press 8,
1051 at press 10; S12: 1251 twice, 1201 at press 3 and again at Try again, 1151 at press 6, 1101 at press 8), and both cases are
red there on the rows only: 150 drawn rows leave the page at the first page's answer. At this tip both are green, no drawn row
leaves, and from press 10 (S11) and press 9 (S12) the rows drawn are main's. The three mutants are in the table above; each
mutant run was the three focused files, 114 cases, in a scratch worktree at fix round 4's tip with S11 and S12 as committed
(the older cases' 60 s limits and the header paragraph came after), restored after, and the unmutated tree there was 114 of
114 (load about 10). Review 5971's N10 is equivalent and was not run.

**At fix round 5's tip, before the push** (each through `ccrc test`, in the foreground, the load being the one-minute average
read before and after the run):

- The three focused files: 114 of 114 (56, 53 and 5), at load 18 falling to 7, with the per-case timings read: the two
  review 5900 traces 7.6 s and 7.5 s, S11 12.9 s, S12 9.7 s, R4 4.1 s per trigger, F1 with a press 3.9 s. Again after the
  last test edit: 114 of 114, at load 27 falling to 13. `tsc --noEmit -p .`: clean, twice.
- The 23 files matching `test/programme`, `test/runs` and `test/stuck`, plus `finished-reread`: first 780 of 782 at load 18
  falling to 6: R4 (a run leaves the live frame) timed out at the 5 s default, and R6 for that trigger failed after it, its
  rows read while R4's timed-out case was still running. The cases that ran about 2 s or more under load (R4, R6, edge A's
  first case, F1 with a press, review 5899's F1 cases, its control and K2's first case) then took the same 60 s limit as the
  traces. Again: 782 of 782, at load 5 rising to 27.
- The four pwa census files that review 5971 could not load (`markup-census`, `control-census`, `literal-census`,
  `browser-theme-ids`): 45 of 45 (60 s per-case limit, load about 5).
- `anchors`, `citations`, `delegation-census` and `hibernate-census`: 67 of 67 (load about 4). `topology-clean` and
  `deviation-refs` (after one `git fetch origin`): 100 of 100, before and after this note's commit.
- The browser file was not re-run: this round changes no product file and no browser case.

**What a guard's red case is.** Each guard was measured red on main or on round 0, as listed, and by deleting it. The cases
that guard against over-retention, against extra reads and against stealing the focus were measured green on main, and they
must stay green.

## Limits

- The evidence is DOM and keyboard focus in jsdom and in headless Chrome. Nothing here measured actual speech from a screen
  reader, and nothing was tried signed in on an installed console. "Says nothing" means no node was added to the status region.
- The reread is triggered in jsdom by re-rendering with a different live list or calling the view's reload, and in Chrome by
  a runs frame on the fleet socket. Refresh in Chrome was not driven.
- Carried rows are drawn as they were last read until a page read returns each of them or reaches the end of the pages. A run
  that was really removed stays drawn until then, in its place by close time, and the fold's count includes it. If the drawn
  rows never reach the measured ones (fewer drawn, the fold closed, another tab), nothing is read, so the carry stays held:
  R6 measures one such run, the oldest held, carried below the drawn rows with a cursor left and no read. Rows beyond what is
  drawn are not on screen, but the fold's count (and its "+"), the Claims panel's projects and run scope, and the head's
  Resume target include them. A page read settles a carried run; a reread settles it only if its own first page returns the
  run or answers the end, and otherwise carries it forward (review 5899 F6).
- **How long a closed-fold carry lasts** (review 5899 F6). While the fold is closed (its default whenever a live run exists)
  no page is read, so a carry lasts as long as the page stays open with the fold closed, and each later reread carries the
  same runs forward. Review 5899 measured it: the fold closed, 60 of 100 drawn, a Refresh: 51 carried, no read, the same zero
  reads as main; opening the fold reads one page, as main does. The views that read it meanwhile are the fold heading's
  count, the Claims panel's projects and run scope, and Resume's target. No test pins the count or the scope under a carry.
- New runs on top push the oldest drawn rows below the number shown, as on the base once its pages are read: the press case
  shows 100, so 25 new runs push 25 old rows below the fold. Only rows within the number shown are kept drawn.
- A press is taken or refused exactly when the base takes or refuses it (fix round 3). A taken press that asks for more rows
  than are measured can still draw carried rows at once, in the same act in which the auto-load reads the next page, as the
  base would read it. It is counted and said by the rows it drew. If a later page that answers the end proves some of those
  rows gone, they leave without a word, and a focus on one of their run links falls to the page (`focusSurvivor` covers only a
  removed Show more). No test covers that disappearance (review 5899 F3).
- **A press that drew carried rows and settled early** (review 5900 F1; fix round 3 recorded only the failed-page path, as
  a conflict, and guessed wrongly that the fold-closed path agreed). Since fix round 4 both paths read every page at the press
  main reads it, measured action by action in two committed cases, and fix round 5 adds two more (S11 and S12, below). What
  still differs is what is on screen and said. The coordinator's call 5533 accepts the three differences below as known limits,
  on its reading that parity means the reads, the presses taken or ignored and Show more's busy flag; that is not an operator
  ruling. When a later page answers the end with every exposed row already on screen, Show more is gone, where main still shows
  it and its next press draws the rows the fix already shows; no page is left to read either way. Early settles other than
  those in the committed cases were not driven.
- **Known limit, review 5971 F1: one press draws ten rows more than main, and says a different number.** In the reviewer's S1
  (300 earlier rows, 120 of 150 drawn, 25 runs leave the live frame), press 2 draws 160 rows (525 to 266) where main draws 150
  (525 to 276). Runs 275 to 266 were held before the reread but never on screen, and the press draws them from the carry. The
  cut-back keeps them, so after the early settle the fix says "20 more" where main says "10 more", and the first later press
  draws 10 rows and says "10 more" where main draws and says 20. From the second later press on, the rows and the words equal
  main's (S1 to S10, line by line).
- **Known limit, review 5971 F4: taken presses that draw nothing and say nothing.** When an early settle leaves the rows kept
  far above the press count, the presses that bring the count back up are taken, as main takes them, but draw no row. In the
  reviewer's S11 (200 drawn, a press to 220 waiting on the fifth page, Refresh, the new second page fails, Try again's page
  lands), presses 1 to 7 are taken and draw nothing; press 3 shows "Reading more finished runs…" while its page is read, then
  the status empties; press 8 first draws (10 rows). Main drops from 200 to 50 rows at the first page and every press then
  draws 20 and says "20 more". The reads are main's at every action. S11 and S12 pin the reads and the rows, not this
  silence: a different design that drew past the kept rows could change it.
- **Known limit, review 5971 F5: the positions case, on the last page only.** `kept` counts rows, not runs, and is not cleared
  when the carry resolves (fix round 4's task review): clearing it would pull rows off the screen that were shown. A page that
  still has a cursor keeps every carried run, so only the page that answers the end can prove a kept carried run gone. When it
  does, other runs fill those places at once, with no press and no word. The reviewer drove it synthetically (S13): an end page
  that proves the 10 kept carried runs (275 to 266) gone leaves exactly those rows, and runs 265 to 256, never drawn before,
  appear in their places (160 drawn where main draws 150; main's next press says "20 more", the fix's "10 more"). The rows that
  leave are proven gone, so no shown row is taken back without proof. The server has no path today for a closed run to leave
  the closed read: as read from the code, `done` and `failed` have no outgoing state edge, and nothing in `server/src` deletes
  a run or clears its `closedAt`. No committed case drives it.
- A press made while a reread's first page is out draws what is held and says so, as on the base, but reads no page (F1). A
  Try again pressed in that window reads nothing either; the first page clears the failed page, and the auto-load reads
  from the new cursor if the drawn rows reach the measured ones. No case drives Try again in that window.
- Show more is busy whenever the drawn rows are past the measured rows while the next page is read, as on main: after a
  reread with fewer measured rows than drawn (edge A), and when every row is drawn and a newly closed run joins the first
  page (F5). Fix rounds 0 to 2 counted the carried rows there and read not busy.
- Review 5896 F7's schedule is reproduced since fix round 3 as review 5899 F4, synthetically: a mutation observer moves the
  focus on the microtask after the commit that folds the list, before the press's passive settle, with the update made
  outside `act`. The early branch now leaves such a focus where it is. Whether a real key or pointer press can fall in that
  gap is unmeasured; the layout effect's hand-off runs inside the commit and has no such gap. General focus ownership of
  removed row links was not widened.
- The carry rule is decided inside `useClosedWaves`, an L4 hook, and the panel decides `measuredRows` and `focusSurvivor` in
  its own body, though its header says it decides nothing (review 5899 F2). Since fix round 4 it also keeps the two counts
  there. The base paged inside the same hook; extracting the rule into a pure L1 function was ruled out of fix rounds 3 and 4.
  Follow-up (review 5900 F8), asked of the coordinator to file: move the carry rule, the measured-rows count, the two press
  counts and the press decisions into one pure L1 module of the Runs & claims context, with characterization cases first.
- The two F1 answer-order cases run one schedule on the fix, since only the first page is out at once; their orders differ on
  main and on fix round 2's tip only. The order no case drives is a page read in flight when a reread starts, answered before
  the reread's first page (the F1 control answers it after). The control pins the land's epoch check, not the reread-window
  term (review 5900 F10).
- Other browsers, human key timing, StrictMode's double effects and the other Runs & claims carry tickets were not in scope.
