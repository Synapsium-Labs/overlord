# Runs & claims review carries (task note)

Desktop polish wave 252. Completion plan `docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`, Task 6b, ticket
`runs-claims-review-round-2-carries`: the carries the second review of the Runs & claims tab (#4318, wave 235) left for a later
wave. They are R1 (the wide layout's picture and measurement), A4 (the focus when a review nests under an already drawn parent),
P4 (Break pressed twice), A2 (Cancel while a break is in flight), A6 (Cancel before a refusal's re-read lands) and A5 (a failed
Copy after a "Copied"), as `programme-runs-claims.md` lists them under its second fix round.

No layout, route or server field changed. Paging is untouched: what Show more draws, when a page is read and what a press counts
are as on main. The separate Mail panel is not part of this task. Every case is on neutral fixtures.

## Step 1: the wide layout, measured

- **What was missing.** The header row and the nine-column grid are drawn only once the Runs panel is at least 64rem wide (a
  container query on the panel, not the window). The browser case measured three windows, 390, 768 and 1280, and asserted that the
  header row is drawn exactly when the panel is wide enough. At 1280 the panel is 912px against the threshold's 1024px (measured in
  all four skin and palette views), so the wide branch was never laid out in any case, and that assertion held on the stacked
  branch alone.
- **The case** (`pwa/browser/programme-runs-tab.browser.test.ts`, "the Runs panel's wide layout", in both skins and both palettes)
  opens the tab at a 1600px window, opens Finished, and first proves the panel crosses its threshold, so it can never pass on the
  stacked branch. It then measures both header rows (over the live rows and over Finished): drawn, nine tracks, the nine column
  names in order; and every drawn row (12 live, 4 of them reviews, and the first Finished rows): nine tracks, its cells in the
  header's order, no stacked label shown, no overflow, inside the window; and each top-level row's cells starting within 2px of
  their column's name (the header has no border, the rows a 1px one). A review nested under its work run is indented by its own
  margin, so it is checked for the indent and not against the header's x positions.
- **Red first.** There was no product defect to fix: the wide branch draws what it should. The red-first evidence is the same case at
  1280, red in all four views on the threshold line (`expected 912 to be greater than or equal to 1024`), and two mutants of the
  stylesheet's wide rule on a rebuilt PWA, each red in all four views: removing the header row's `display: grid` (`the header row
  is drawn: expected false to be true`) and removing the rows' cells from the nine-track grid (`run 1907: nine tracks: expected 1
  to be 9`). The stylesheet is unchanged on the branch.
- **Pictures.** `CCRC_SHOTS=<dir>` keeps one picture per skin and palette of the Runs panel with Finished open, taken after the
  measurement in a window tall enough for the whole panel. They were taken from the neutral fixture, kept under the session's temp
  root and not committed.

## Step 2: focus after a nested review, and Break's edges

Cases in `pwa/test/runs-claims-carries.test.tsx` (jsdom). Each was measured red on the code before the fix unless it says
characterization.

- **A review nested under an already drawn parent (A4).** Finished rows are ordered with each review directly under its work
  run. When the page a press waits on brings a review of a work run that is already drawn, the review is put above the rows the
  press drew, so the press's "first new row", read as the row at the press's count, was an old row: the focus went to the run
  drawn just before the press. The press record now keeps the ids of the Finished rows drawn at the press and the ids of the open
  runs the panel was handed from the press on, and the focus goes to the first row in reading order whose id is in neither set (and that sits from the first
  row drawn at the press on), the nested review. Red before: the focus was on `Open run 81`, an old row, where `Open run 200`, the
  review, was expected. The count said is unchanged (10 rows, a fresh node). Characterization: a press that does not draw the last
  rows leaves the focus on Show more. (Fix round 1 below changed which runs count as added; the first wording here named drawn rows
  only.)
- **Break pressed twice (P4).** A second submit while a break is in flight sends nothing: a synchronous guard, since two submits
  in one batch both ran before the button's disabled state was drawn (red before: 2 calls where 1 was expected). Two separate
  clicks already sent one, because the button disables between them (characterization).
- **Cancel while a break is in flight (A2).** The panel now owns the break in flight. Cancel closes the sheet and cannot recall
  the request. While a break is in flight, Break is disabled in any claim's sheet, so reopening the same claim or opening another
  cannot send a second one. When the answer comes:
  - with the sheet still open on that claim, everything is as before (success closes it, says "Claim #N broken" and puts the
    focus on the heading; a refusal stays in the sheet);
  - with the sheet closed, or open on another claim, the outcome is said in the panel's polite status, a refusal as
    "Break of claim #N: <its sentence>" (`breakRefusedWords`), the list is read again, and nothing else moves: another claim's
    open sheet stays open with no refusal in it, and the focus stays inside it.
  Red before: another claim's Break was enabled while the first was in flight; a refusal after Cancel was said nowhere (the
  status was empty); the same claim reopened could send a second break.
- **Cancel before a refusal's re-read removes the opener (A6).** After a refusal the panel reads the list again. If the operator
  presses Cancel first, the sheet gives the focus back to the row's Break (measured in jsdom, not assumed). When the re-read then
  drops that claim, the focus fell to the page. Each Break now has a stable ref, as Show more has, so a Break removed while it
  holds the focus is recorded, and the panel puts the focus on its heading, the same place a settled break puts it. Red before:
  the focus was on the page's body. Characterization: a Break removed while the focus is elsewhere moves nothing.
- **Mutants**, each reverted by hand and restored: the first-new-row choice back to the row at the count; the in-flight guard
  removed; Break disabled only for the claim in flight; the answer treating the sheet as always still open; the opener's focus
  move removed. Each turned a named case red.
- **Left as they are:** the per-claim Break refs are kept for every claim drawn, never pruned (bounded, harmless). Two more are the
  worker's own reading of the plan, not rulings. The cross-claim lock (Break disabled in every sheet while any break is in flight)
  is the worker's reading of carry A2, which the coordinator accepted as built; the plan does not ask for it. Words for a Break
  that is disabled by another claim's break stay a parked item: the plan did not ask for them, so a disabled Break says nothing
  about why. The refusal sentence of `breakRefusedWords` is pinned by a case that writes it out in full (fix round 1, F3).

## Step 3: Copy's failure, held and said again

Copy sits beside a live run's hand-off commit. Read the plan's "intended duration" as: the failure sentence stays until the next
press, as main draws a failure on its own, and nothing left over from an earlier press may take it away. "Copied" is still emptied
after its hold (`SAID_HOLD_MS`, 3 s).

- **A failure cut short (A5).** A Copy that took the clipboard starts a hold that empties "Copied" 3 s later. A second press within
  those 3 s that failed showed the failure, and the first press's hold then emptied it. A press now cancels any hold first. Red
  before: the status was empty where the failure was expected, once the first press's hold had run out.
- **A repeated failure said again.** The status is now one mounted polite region holding a fresh child node per outcome, keyed by a
  counter, as Show more's status is; when nothing is said it has no child, so its `:empty` rule still collapses it. Before, a
  second failure with no clipboard at all (a synchronous failure) set the same text in the same batch, so nothing in the page
  changed and nothing was announced. Red before: no child node after the second failure. The same case with a refused write (an
  asynchronous failure) was also red before, only because the old region had no child node; the press's own empty render already
  replaces the node on that path, so that case cannot prove the key. The synchronous case is the key's guard.
- **Only the latest press is said** (found by this step's review). Presses can overlap when the clipboard answers late, as behind a
  browser's permission prompt. An earlier press's late answer then replaced the later press's outcome: a refusal arriving after a
  later press had copied turned a true "Copied" into the failure. Each press now takes a number, and an answer from a press that
  is no longer the latest says nothing; the number moves on unmount too, so a late answer after the row has gone starts no timer.
  Red before: the failure sentence where "Copied" was expected, "Copied" where the failure was expected (the other order), and one
  timer left after unmount where none was expected.
- **Mutants**, each reverted by hand and restored: the press-time hold cancel removed (the cut-short case red); the node key
  removed (the synchronous repeat red); the latest-press check removed (all three ordering and unmount cases red).
- Characterization: "Copied" is emptied after exactly its hold, and the region then has no child.

## The whole-branch review's round

A review of the whole branch, before the push, found one gap of this wave's own making and three small ones. Each fix has its case,
red before the fix, and a mutant that turns it red again.

- **An outcome said behind another claim's sheet was never spoken.** Step 2 said the answer to a cancelled break in the panel's
  status. While a sheet is open on another claim, the dialog hides everything outside it from assistive technology, so those words
  were never read, and when the sheet closed they were already there, so they were not read then either. Now such an outcome is
  held while that sheet is open and said when it closes, and the panel's status is a fresh node per thing said, as Copy's and Show
  more's are, with no child when quiet. If the open sheet's own break settles first, the held outcome is said before it, in the
  same node, as two sentences (`saidTogether`, in the words module; for example "Claim #87 broken. Claim #88 broken"). The list is
  still read again at once. A case pins that arm: replacing the join with the sheet's own words alone, or with the first version's
  bare-space join, turns it red. Red before: the words were already in the hidden status while the other sheet
  was open.
- **A run that closed while a press waited took the focus.** A run that closes while Show more waits on a page enters Finished above
  every drawn row, and it was not drawn at the press, so it counted as the press's first new row. As this round left it, the first
  new row was the first undrawn row at or after the first row drawn at the press, so a nested review qualified and a newly closed
  run at the top did not. Fix round 1 (below) narrowed that: a nested review the panel saw live no longer qualifies. Red before:
  the focus on the newly closed run instead of the nested review.
- A test assertion that counted every fake timer while the panel was mounted is dropped (fragile against unrelated timers), and the
  wide case's comment now says a nested review is checked for its indent, not for column alignment.
- The first version put a held outcome in the status in the same render that closes the sheet, before the dialog library shows the
  rest of the page to assistive technology again, and the own-sheet success path had said its words that way since #4318. Fix round 1
  (F2, below) fixed both.

## Fix round 1 (review 6118)

The review of the pushed branch found six things. The coordinator ruled that all six be fixed in one round. A seventh (a real-browser
press onto a nested review) and the 200-run timing case need no action. Measured red before each fix on the code as it stood; the
F1 and F2 reds are the failure text of the new case run against the old code or the mutant that restores it.

- **F1: a review that was live at the press took the focus.** A closed review is placed under its work run wherever its own close
  falls, so a review that was live at the press and closed while the page was awaited landed right under a drawn work run and was
  taken for an added row (the earlier comment, "it sits above every drawn row", held for a closed work run only). The press
  record now keeps the live runs' ids beside the drawn rows' ids, and a row counts as added only when its id is in neither. The
  live set starts as the open runs at the press and takes in every open run the panel is handed while the press is recorded (each
  time `open` changes), so a review dispatched after the press and closed before the page arrives is skipped too. The slice from
  the first drawn row stays: it leaves out a WORK run the panel never saw (opened and closed between two renders), which neither
  set holds and which enters above every drawn row; the existing case of a newly closed run at the top pins it. **The remaining
  edge** (corrected in fix round 2): a REVIEW of a drawn work run that is neither a drawn row at the press nor an open run at
  any render while the press is recorded nests under that run past the first drawn row and can still take the focus. That is a
  review that opens and closes entirely between two renders, so the panel never sees it live, and also one the panel did see live
  that left the open runs before the press while the closed re-read was still out, when the press then waits on a page: the
  re-read brings it in under its drawn work run. Nothing in the press record tells it from a row the page added. The edge is
  accepted as it stands (call 5850); closing it, with a case, is a recorded carry.
  Cases: "a review that was live at the press and closes while the page is awaited, under a drawn work run, does not take
  the focus" and, from the follow-up, "a review that appears live after the press, then closes before the page arrives, under a
  drawn work run, does not take the focus". Red before (the first): `expected <a …> to be <a …>`, the focus on `Open run 201` (the
  review) where `Open run 80`, the first row the press drew, was expected. Red under the press-time-only live set (the second): the
  same text. Green after.
- **F2: the said outcome was written while the status was still hidden.** The status text was written in the same commit that closes
  the sheet, while the panel was inside the dialog library's `aria-hidden` subtree; text already in a region when it is exposed is
  not announced. The order was measured in jsdom with a probe that wrapped the status's child insertion and the removal of
  `aria-hidden`: the node went in while hidden and the un-hide came after. Now every sentence the panel says is kept pending while any
  ancestor of the status carries `aria-hidden="true"`, and a `MutationObserver` on the page (subtree, `aria-hidden` only) writes it
  the first time the status is exposed, then disconnects; it is written at once when the status is already exposed, and the
  observer is disconnected on unmount. The held outcome and the sheet's own success share the one path, so the own-sheet path
  (which had said its words that way since #4318) is fixed too, and the earlier known limit is gone. The cases record the order with
  a wrap of the status's `appendChild` and `insertBefore` and of `removeAttribute`, and expect `['exposed', 'inserted']`: the held
  cases (a) and (b) through `expectHeldThenSaid`, and "the sheet's own success is said only after the page is exposed again, the
  same order as a held outcome". Red before (with the sentence written at once): `expected [ 'inserted while hidden', 'exposed' ] to
  deeply equal [ 'exposed', 'inserted' ]`, in all three. Two more cases guard the new code: "a sentence is said at once when nothing
  hides the status" and "the watcher for an exposed status is disconnected when the panel unmounts". Cases that read the status
  right after the dialog left now wait for the words. No screen reader was run; the claim is the measured order plus the platform
  rule that a region reports changes made while it is exposed.
- **F3: the refusal sentence and the join were not pinned by a literal.** Case (b) built its expected text by calling
  `breakRefusedWords`, so a change to the format changed both sides. It now expects
  `Break of claim #87: This claim had already lapsed, so there was nothing to break.` written out. New case (e) holds a sentence that
  already ends in a full stop (`breakMaybeLandedWords`, the unreadable 2xx) behind another claim's sheet and joins it with that
  sheet's own answer; it expects `The break of claim #87 may have landed; the list is read again. Claim #88 broken` written out.
  Red with each mutant of F3 below. The words suite has no case of its own for either, so these two cases are their pin.
- **F4: the focus check on a Break's removal had no case.** The case "an opener that does not hold the focus goes while the focus is
  on the page: the heading does not take it" puts the focus on the body, removes a Break that does not hold it by a re-read, and
  expects the focus still on the body. Red with the check removed: `expected <h2 class="pv-h" tabindex="-1"> to be <body …>`.
- **F5** is the wording change under "Left as they are", in Step 2. **F6** moves the wide-layout block above the keyboard Show more
  case's header comment in the browser file, so each comment heads its own `describe`; content unchanged, typecheck only.
- **Mutants of this round**, each run, red as named, and restored:
  - F1: the old drawn-only rule restored (a row counts as added when its id is not among the drawn rows) turns the F1 case red
    (`expected <a …> to be <a …>`, the focus on the review).
  - F1 follow-up: the live set frozen at the press (no growth when `open` changes while the press is recorded) turns "a review that
    appears live after the press, then closes before the page arrives, under a drawn work run, does not take the focus" red
    (`expected <a …> to be <a …>`, the focus on the review); the first F1 case stays green under it.
  - F2: the sentence written at once whatever hides the status turns (a), (b) and the own-success case red
    (`[ 'inserted while hidden', 'exposed' ]` against `[ 'exposed', 'inserted' ]`) and the watcher case red (no watcher made);
    the watcher not disconnected on unmount turns the watcher case red (`expected [...] to include <Anonymous Class>{}`); a sentence
    never written at once turns "a sentence is said at once…" red (`expected '' to be 'Claim #87 broken'`).
  - F3: the refusal format with the `#` dropped, with the colon dropped, and with the `Break of` prefix changed each turn (b) red
    (`expected 'Break of claim 87: …' to be 'Break of claim #87: …'`, and the like); `saidTogether` always appending a full stop turns
    (e) red (`expected 'The break of claim #87 may have lande…' to be …`).
  - F4: the `document.activeElement === was` check removed turns the new case red.

## Gates run before the push

All on the fleet box through the test slice, at the branch's last code commit, on neutral fixtures.

- `pwa/test/runs-claims-carries.test.tsx` (new, 26 cases after fix round 1 and its follow-up; 19 before), `runs-claims-tab`, `programme-screen` and
  `runs-claims-words`: green (206 tests: 26 + 53 + 113 + 14), re-measured in fix round 2 on the tree of b3a4d4e12c plus fix round
  2's wording change, which touches no case. The pwa typecheck: no errors. The figures below this line, from the first round of
  gates, were not re-measured in fix rounds 1 and 2.
- The guards that read the browser folder (`browser-dist`, `browser-leg`, `browser-theme-ids`, `browser-tools`): 75 of 75. The server's
  hibernation and delegation censuses: 54 of 54.
- The browser file, whole: 21 of 22, every wide-layout, fit and keyboard case green. The red one is the 200-run timing case, on a time
  bound each time (a long task of 216 ms against 200; one Show more at 265 and 296 ms against 250). It was measured at load averages of
  9 to 16 on a shared box. Run alone, it passed on the base (6591da4a01, load 15) and on this branch once the load fell (load 7), and
  failed on this branch at load 14. The branch adds to each Show more press one set of at most 188 run ids and, when the press settles,
  one read of each drawn row's run number, which forces no layout; in the 200-run fixture the focus goes to the same row as on the
  base, because its closed runs have no reviews. Read as load, not a regression; the merge queue's browser shards measure it on a quiet
  runner.
- The pwa suite, whole: 14 files and 30 cases red of 27,990, every one a timeout (5 s or 30 s), a spawn timeout or a time budget, at
  a load average of 16; none in a file this branch touches. Re-run alone at load 18 to 20 they still time out, and one of them
  (`icon.test.tsx`, its whole-tree emoji census) times out the same way on a clean checkout of `main`. An earlier full run, started
  while a fix round was being written, also caught that round's new cases before their fix; it measured no single head.
- Slip: two import lines in the browser test were added with a script rather than the file tools.

