# Finished Show more: a press between a page's draw and its effects (task note)

Desktop polish wave 243, run 5869, plan task 6f (`runs-claims-show-more-ordering-carry`) in
`docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`, as committed on `main` at `bc0656029a`. Reported on #4318.
No deviation number was assigned, and this wave found no deviation from the plan.

## In short

On `main` at `bc0656029a`, a Finished Show more press that lands after a page answer's rows are drawn, but before that draw's
effects run, adds rows without a word in the status. A press that waits on the page loses its count, and so does the press that
lands in the window. The fix is in `RunsPanel.tsx`: such a press first settles the earlier press, through the same decision
the effect uses, and the effect skips a press its render has not drawn yet. The failed-answer variant is not reproducible on
this base: the same window around a failed page answer was measured green before the fix.

## The cause

`RunsPanel` recorded a press's start in one ref (`pressedAt`), and an effect settled the press once its rows were drawn. A
page answer lands as a state update from a promise, so React draws it in one task and runs its effects in a later one. A
click in between ran `pressMore`, which overwrote the ref with the new press's start. React then ran the pending effect, just
before the click's own draw. That effect read the new start, counted 0, emptied the status and cleared the ref, so the click's
own draw found no press to settle.

## The fix

- `settle(from)` holds the effect's old settling body unchanged: a failed page or a closed fold trims the unfilled part of the
  press and says what it drew; otherwise it says what it added, and moves the focus when the button has left.
- A press records `{ from, upTo }`, where `upTo` is how far it draws.
- `pressMore` first settles a press that is still recorded (the guard above it has already ruled out a waiting render), with
  this render's values, which are the values that press's pending effect would read. Then it records its own press.
- The effect returns early for a press its render has not drawn yet (`shown < upTo`, with the fold open and the page not
  failed). The render that draws that press settles it.

The polite region, its fresh node per saying, the reading word, the failed-page alert with Try again, and cancellation are
unchanged. There is no new read, word or layout.

A press in the window after a failed answer never reaches the new settle in `pressMore`. The guard above it returns first,
because a press waits only when it asks past the held rows, and a failed answer adds none. The two failure cases therefore
prove that the guard ignores such a press and that the effect still settles the earlier press as before. The failed-page
branch of `settle` is reached only from the effect; the task reviewer could not construct a schedule that reaches it from a
press.

## Evidence

### Scripted timing, jsdom (`pwa/test/runs-claims-tab.test.tsx`, "a press after a page answer draws but before its effects settle")

The answer lands as the read lands it: a state update outside `act` and outside any event. A `MutationObserver` on the
Finished list (for a failed answer, on the fold's own children, where the alert goes) clicks Show more natively in the
microtask after the answer's draw commits. No timer or sleep decides the order. Each case first asserts that the press
landed in the window (the status still said the page was reading). The cases then wait inside `act` on an idle-priority task
of React's own `scheduler`.

| Case | Red on `bc0656029a` (test commit `c482a81926`) | After the fix |
|---|---|---|
| Success: the waiting press and the next press each say 20, in fresh nodes | red: nothing said, 80 rows drawn | green |
| Success: a press that draws the last held rows says 10, and focus goes to the first new row | red: nothing said | green |
| Success: a press whose rows need the following page says it is reading, then its rows | red: the reading word never said | green |
| Failure: a press after a failed answer draws and says nothing; alert and Try again stay | green | green |
| Failure: a press that drew held rows before its page failed still says them (10) | green | green |

Red was measured twice: first with the test's original observer, then with the final test against the old `RunsPanel.tsx`
put back for the run. Both times the result was 3 failed and 2 passed.

### Scripted timing, real Chrome (`pwa/browser/programme-runs-tab.browser.test.ts`, "a scripted press between a page answer's draw and its effects")

The second page is held while a press waits on it. Once it is let go, an in-page `MutationObserver` on the Finished list
clicks Show more in the microtask after the page's rows commit. With the old `RunsPanel.tsx`, the case was red: the click
landed in the window (the status still said it was reading, and 60 rows were drawn at the click), the press drew 80 rows, and
nothing was said. With the fix it is green: each press said 20, in fresh nodes.

### Ordinary input

The existing keyboard case presses Enter through every page boundary of 188 closed runs, with later pages held. It is green
with the fix, as are the 200-run timing case and every layout case: 16 of 16 in the browser file, in headless Chromium on the
fleet box.

### Other checks (with the fix)

- `runs-claims-tab.test.tsx` and `programme-screen.test.tsx`: 166 of 166. This includes the screen's failed-page integration
  case (review 5061 R3-F1), whose assertions are unchanged.
- `runs-claims-words`, `programme-runs-answered`, `quiet-control`, and the browser-folder guards (`browser-dist`,
  `browser-leg`, `browser-theme-ids`): green.
- PWA typecheck (`tsc --noEmit -p .`): clean.
- A Sonnet task reviewer traced the success window, the last held rows, a still-waiting answer, the fold closed in the window,
  a failed page, the reach of `upTo`, ordinary presses, focus and Retry. It found no defect, and it re-ran the tab suite
  (53 of 53). It did not run the browser file.

## Not measured

- Human timing and key repeat. The window is only microtasks wide, so a human press landing in it was not reproduced, only
  scripted ones.
- Other browsers than Chromium, and assistive technology output. The tests assert the status region's nodes, not what a
  screen reader speaks. When two presses settle in one task, the region says two counts back to back, and a screen reader
  may speak only the last.
- Signed-in production use, and any deployment. Neither was in scope.
