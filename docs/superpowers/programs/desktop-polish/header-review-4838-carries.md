# Task note: the session header's review 4838 carries (desktop polish wave 264, D-9876)

The note for wave 264, written by its worker for the coordinator to fold into the ledger. The wave closes the header items
of review 4838's carries (G2 to G12) that still held on main 7a330d6fd2, and records the two that no longer do. Each claim
says whether it was **measured** (read on the tree, in a real Chromium or in a test run by this wave) or **inferred**.
The plan is `docs/superpowers/plans/2026-12-16-header-review-4838-carries.md`; it was amended at the go (call 6056, commit
3f4c56f0f4, sha256 62cd7e3f910726ed7e22aeaf142b88cc318a3757e578cedc5d79aa3925c76eef). Commits on top of it:
440e1c97d5 (Task 1's move), 79cac91151 and 0552b0fcb1 (Task 1), 5dfcc7e417 (Task 2), 3350be261f (Task 3),
08e5dba26b and 5b4901788f (Task 4).

## 1. The measurement, G2 to G12, on main 7a330d6fd2

All **measured**, in Chromium over the production build (Refined and Instrument, phosphor and light, at 390 with a
touch pointer and at 1280), the accessible name and description read through the browser's own accessibility tree.

| Item | Holds? | Where and evidence | Class |
|---|---|---|---|
| G2 | yes | An uncut title was still a button with a tab stop and `aria-expanded=false`; a tap set it true and changed nothing drawn (header pictures byte-identical, height 61 to 61 in Refined, 87.75 to 87.75 in Instrument at 390), in all 8 views | defect |
| G3 | no, in Chromium | The button's accessible description is null in all 32 readings (Chromium drops a `title` equal to the name); the name is the whole title. Firefox and WebKit unmeasured | proof gap (a browser pin) |
| G5 | yes | A drag across the title selected `""` in all 8 views, and the drag's click opened the title; a double click selected nothing and toggled twice | defect |
| G6 ring | visible where the title has width | Tab gives `:focus-visible`, `outline 2px solid` accent, offset -2px, in all 8 views; no browser case read it | proof gap |
| G6, F4 half | yes | Instrument at 390, a 59-character project name: the crumb drew 389 px, the title's button 0 px, focusable and drawn as nothing; the heading's scroll width was 402 over a client width of 370. Not at 1280, not in Refined (its crumb has a row of its own) | defect |
| G10 | yes, in the F4 case | the heading overflowed its own box (402 over 370); no case read the heading's overflow | proof gap |
| G12a | yes | `header.test.tsx`, "the title is a button ...": no true read between the third click and the rerender | proof gap |
| G12b | yes | `overflow-wrap: anywhere` was held by the stylesheet pin only | proof gap |
| G12c | yes | no browser case read a coordinator badge's place while the title is open | proof gap |
| G7 | gone | see section 6 | closed |
| G8 | gone | see section 6 | closed |
| G9 | wording | see section 7 | corrected |
| G11 | unmeasured | see section 8 | open, unmeasured |

## 2. Task 1: the title is a toggle only where the heading is cut (G2, G3's pin, G12a, G4's case)

Since the final review fix wave (section 11, D-9895) the title is the toggle wherever the heading draws an ellipsis: its own
box is cut, or Instrument's in-heading crumb is. The Task 1 lines below say "cut" for the title's own box, as built then.

- **Step 0, 440e1c97d5 (measured).** `nameCut` moved from the Docs head to `lib/textCut.ts` as `textCut`, with the integer
  read (`scrollWidth > clientWidth`) folded in; `rowFits` calls it. A move with a rename and a fold, no new test (call 6056
  point 3). Its characterization is the Docs head's own cases, green before and after with no edit: `docs-desk-head`
  108 passed, the browser pair `docs-compact-head` and `docs-drawer-ways-in` 282 passed and 1 skipped (a standing skip),
  `shape-census` 7 passed, `tsc --noEmit` clean.
- **Built, 79cac91151 (measured).** `titleToggle({ open, cut, focused })` is `open || cut || focused` (L1,
  `sessionHeaderView.ts`). `useTitleCut` (L4) reads `textCut` in a layout effect on `[el, open]` and from one
  `ResizeObserver` on the title's own box; while `open` it reads nothing and holds no observer, so the last closed reading
  stands. `HeaderTitleText` draws the literal `<button>` while the title is cut, open or focused, and a `<span>` with no
  `title`, `aria-expanded` or tab stop otherwise; `onBlur` clears focus except while the document has none. The title's
  pointer cursor and the coarse-pointer reach moved to `button.chat-title-text`.
- **Red first (measured).** Unit, before the change: 6 failed of 139 across `header`, `text-cut` and `coordinator-badge`
  (the four expected cases, plus the two intended-change cases that now assert a span). The same-node and open-arm cases
  passed on main and are held by mutants (g) and (d), as the plan said (call 6056 point 7). Browser, before the change:
  16 failed of 226 across `session-polish` and `session-header` (uncut x4, late-cut x2, focused x2, coarse span x4, and the
  intended-change "tap on the cut title" x4).
- **Green (measured).** `tsc --noEmit` rc 0; unit files pass; browser `role-fact` 66 passed; `session-polish`,
  `session-header`, `docs-compact-head` and `docs-drawer-ways-in` 508 passed and 1 skipped.
- **Accepted (inferred from the design, said in the component's comment).** The swap between span and button remounts the
  typed label, so a rename that types into a title which becomes cut mid-way shows the rest of the name at once. The typing
  is a flourish under a second long and the name is whole either way.
- **G3's pin is Chromium's reading only (measured).** The case reads the description through Chromium's accessibility tree
  and its comment says so; Firefox and WebKit are unmeasured.

### Mutants, Task 1 (each applied by edit, run, restored; none committed; all measured)

| Mutant | Edit | Cases red |
|---|---|---|
| (a) | `titleToggle` returns true | unit 6 (uncut, open-title, two focus, crumb-and-title, main checkout); browser 12 (uncut x4, late-cut x2, focused x2, coarse span x4) |
| (b) | no `ResizeObserver` | unit 2 (focus-until-leaves, window); browser 4 (late-cut x2, focused x2) |
| (c) | `titleToggle` without `focused` | unit 3 (neither-cut-nor-focused, focus, window); browser 2 (focused x2) |
| (d) | `titleToggle` without `open` | unit 1 (neither cut nor focused: the open arm alone) |
| (e) | `title={title + "."}` on the button | browser 22: the hover assertion reds first in 16, then late-cut x2 and coarse span x4 (combined with (i)); the description pin sits after the hover read and is masked |
| (e') | added; `aria-description` = title + "." with the title kept | browser 1 (the description pin alone, on its own assertion) |
| (f) | the third click does not toggle | unit 2 (the G12a read; the same-node case incidentally, the counter being global) |
| (g) | no hold while open | unit 1 (same-node) |
| (h) | `textCut` without its `Range` arm | `text-cut` 1 (100.4 over 100) |
| (i) | coarse padding and margin on `.chat-title > .chat-title-text` again | browser 4 (coarse span x4) |
| (j) | effect dependencies `[el]` without `open` | see the proof gap below |
| (k) | `onBlur` always clears | unit 1 (the window case) |
| (l) | `cursor: pointer` on `.chat-title-text` again | browser 4 (coarse span x4, on the cursor) |
| (m) | `textCut` without the integer check | `text-cut` 1 (scroll 101 over client 100) |
| (n) | tolerance 0.01 set to 0 | `text-cut` 1 (text 100.005, box 100) |

**Proof gap closed, mutant (j), commit 0552b0fcb1 (measured).** On the first commit, (j) reddened only the same-node case:
the first open-title case did not red. That case fired the observers after swapping to the uncut stub, so under (j) a
leaked observer made the read the case then attributed to the close; the real code stands no observer while open, so the
`fire()` was a no-op there and hid the missing read. The second commit drops that `fire()`; (j) now reds the first
open-title case at its close and the same-node case.

## 3. Task 2: the title's text can be selected (G5)

- **Built, 5dfcc7e417 (measured).** `.chat-title-text { user-select: text; -webkit-user-select: text; }`. The button's
  `onClick` asks an L1 decider, `titleClickToggles({ detail, selectionInTitle })` (a ruling of the build: the decision
  lives in L1 and the component only reads the DOM). It refuses `detail > 1`, and refuses `detail >= 1` while a non-collapsed
  selection has its anchor or focus inside the button; Enter and Space click with detail 0 and still toggle.
- **Selection strings (measured).** Before: `""` in all 8 views. With the rule and the guard, a drag across the title
  selects a non-empty prefix of the title in all 8 views, and for the cut title `aria-expanded` stays `'false'`; a plain
  click on it then opens it. The Chromium probe on main (before the plan) had selected `ws-b` and a prefix of the long
  title in all eight views with only the `user-select` rule.
- **Red first (measured).** Unit, 3 of 122 failed (the selection click, a no-selection double click, the decider case).
  Browser, the drag case failed in all 8 views with `expected '' not to be ''`.
- **Green (measured).** `header` and `shape-census` 129 passed; the browser drag case 8 passed; the whole
  `session-polish` file 130 of 130 on the controller's run.
- **Mutants (measured).** Drop `user-select: text`: the drag case reds in all 8 views on its selection. Drop the selection
  guard (pass `selectionInTitle: false`): the drag case reds in all 8 views on `aria-expanded`, and the selection unit
  case reds. Drop the `detail > 1` line: the no-selection double-click unit case and the decider case red; the plan's own
  case (detail 2 with a selection) stays green under it because the selection guard also refuses it, so the added
  no-selection case is what kills it. Selection guard on every click, `detail` ignored: the Enter-and-Space unit case and
  the decider case red.

## 4. Task 3: a long project name gives way only below the title's floor (G6's F4 half, G10) and the departure

- **Built, 3350be261f (measured).** `.chat-title-wrap { container-type: inline-size; }` and `.chat-title > .chat-crumb {
  max-width: calc(100cqi - 5rem); min-width: 0; overflow: hidden; text-overflow: ellipsis; }`, Instrument only. The
  `shape-census` entry for the title was reworded to say the crumb gives way only below the title's floor; no entry was
  added. The ellipsis case now allows `chat-crumb` and `chat-title-text` as the header's ellipsis boxes in Instrument and
  reads the heading's own overflow (G10). The header heights (`HEAD_1280_PX` 65.5, `HEAD_900_PX` 84, the session-polish
  figures) and the role-fact sweep are unchanged and green with the container on the row.
- **The four triggers on the build's tree (measured, Instrument, phosphor, whole = `!textCut`, both checks).**

| Width | Row | Cap (row less 5rem) | Trigger | Text over box at the trigger | One past the trigger |
|---|---|---|---|---|---|
| 320 | 300 px | 220 px | 33 | 217.81 over 217.81 (scroll 218, client 218) | 34: 224.41 over 220, cut |
| 390 | 370 px | 290 px | 43 | 283.81 over 283.81 (284, 284) | 44: 290.41 over 290 (scroll 290, client 290: whole to the integer read only), cut |
| 900 | 372.19 px | 292.19 px | 44 | 290.41 over 290.41 (290, 290) | 45: 297 over 292.19, cut |
| 1280 | 698.34 px | 618.34 px | 93 | 613.80 over 613.80 (614, 614) | 94: 620.41 over 618.34, cut |

  They equal the plan's re-measured table (call 6056 point 5), so `TRIGGER_390 = 43` and `TRIGGER_900 = 44` stand. The 390
  row is why the cut read has two checks. The title keeps its floor of 62.98 px (5rem less the separator, 9.02 px, and the
  heading's two gaps, 8 px) beside any title.
- **Before and after, the 59-character project at 390 (measured).** On main the title was 0 px and the heading's scroll
  width 402 over 370; with the rules the title is 62.98 px (the floor case asserts it at least 62.48) and the heading does
  not overflow (scroll at most client plus 1).
- **Red first (measured).** 22 cases of 132 red before the CSS: the floor case in Instrument at 320, 390 and 900 in both
  palettes (6, title 0 where at least 62.48 was wanted); the short-title case in Instrument at 900 (2, `ws-e` cut to
  nothing); the trigger case in Instrument at 390 (2, `OVER`'s crumb whole); the ellipsis case in Instrument for a
  workspace at every width in both palettes (12, red on main because the allowed list now names the crumb). The cases at
  1280, in Refined, for `FITS_SHORT` and for `UNDER`'s crumb passed.
- **Green (measured).** `session-header` and `session-polish` 262 passed (132 and 130 on the controller's run);
  `role-fact` 66 passed; `shape-census`, `contrast` and `review-contrast` 404 passed; `tsc --noEmit` rc 0.
- **Mutants (measured, `-t "project name"`, 28 cases).**

| Mutant | Cases red |
|---|---|
| drop `max-width` | 10: the floor case in Instrument at 320, 390 and 900 (x2 palettes), the short-title case at 900 (x2), the trigger case at 390 (x2); title 0 px, `ws-e` cut, `OVER` whole |
| `max-width: calc(100% - 5rem)` (the heading's percentage) | 4: `FITS_SHORT` at 900 (x2; crumb box 250.23 px against text 277.20 px, cut) and `LONG_CRUMB_SHORT` in Instrument at 1280 (x2; box 362.44 px against a row less 5rem of 618.34 px). The floor and `UNDER`/`OVER` cases stay green: a long title fills the row, so they do not tell the two apart (call 6044 C1's point) |
| drop `container-type` | 10, the same set as the first: `100cqi` reads the small viewport (title 42.98 px at 390, needing 62.48; the crumb whole at 900; `OVER` whole) |
| drop `text-overflow: ellipsis` | 6: the floor case in Instrument at 320, 390 and 900 (x2), `expected 'clip' to be 'ellipsis'` |

  Every mutant reds a case; no proof gap.
- **The trade (inferred from the rule, said in the plan).** The floor is the title's, held on the row, not a `min-width` on
  the title: a floor of "a few characters or the title's own width, whichever is less" is not expressible in CSS every
  engine reads, and a fixed `min-width` would widen every short title's box and move a coordinator's badge. So a crumb just
  past the trigger beside a short title is cut by at most the floor less that title's width. At 900 the detail pane's row is
  372 px, so a crumb past 44 characters is cut there, the title floor winning (call 6039, call 6047 point 1).
- **Observation, the open title at 390 (measured, Instrument, phosphor, `LONG_CRUMB`).** Closed: the crumb is one line (box
  290 px, text 389 px, cut), the title button 62.98 px, the header 102.75 px. Open, the heading wraps, so the capped crumb
  wraps at its hyphens to two lines inside its 290 px cap and shows whole (scroll width 290, scroll height 28 equals client
  height), the title stays a 62.98 px wide box and wraps to 91 px tall, the heading is 75 px high and the header 159 px,
  with the heading's scroll width 370 equal to its client width. So opening the title at 390 wraps the capped crumb and
  grows the header; it overflows nothing.

### The departure, D-9876

Wave 229 drew Instrument's crumb whole at every width (`.chat-title > *` never shrinks; D-5545's `.chat-crumb` rule), so
a 59-character project name at 390 left the title 0 px. Now the title keeps a floor of its row: the crumb is whole wherever
the row leaves the title at least 5rem less the separator and its gaps (62.98 px), and gives way, cut with an ellipsis at
the row's width less 5rem, below that, in Instrument only. The trigger does not depend on the title's length. The build's
measured triggers are 33 at 320, 43 at 390, 44 at 900 and 93 at 1280 (the table above), which match the plan. At 900 a
59-character project's crumb (389 px) is cut beside any title; on main the title there is 0 px. The departure is defined
once, in the plan's Deviations found section, and was issued by the coordinator.

## 5. Task 4: the proof gaps (G6's ring, G12b, G12c)

All in `pwa/browser/session-polish.browser.test.ts`, commits 08e5dba26b and 5b4901788f. They are pins: they passed on the
tree when written (20 new cases, 8 ring, 4 G12b, 8 G12c; the whole file 150 of 150; `tsc --noEmit` rc 0). All figures
**measured**.

- **The ring.** The pixel read at each side's midpoint, 1 px inside the box edge, differs from the outline colour by 0, 0,
  0 and 0 (top, bottom, left, right) in all 8 views; before focus the same pixels differ by more than 60 (the control).
  Contrast of the ring against `.chat-head`'s background: 9.61 in phosphor (ring 69,214,126 on 20,23,21) and 5.35 in light
  (ring 14,123,63 on 255,255,255), the same at 390 and 1280; the case asks 3.
- **G12b.** A 93-character unbroken name opened at 390: Refined draws 5 lines (scroll width 263 equals client 263),
  Instrument 4 lines (294 equals 294); no sideways scroll.
- **G12c.** The coordinator's badge (15 by 15) sits 4 px after the open name's right edge, on the title's first line, in all
  four views, inside the header: for example Refined at 390, name 60 to 304 by 4 to 132.5 and badge 308 to 323 by 8.9 to
  23.9. The first commit asserted "after the name's box" too loosely. **Proof gap closed, 5b4901788f:** the second asserts the
  badge's left at or after the name's right edge and its vertical span inside the name's height. The controller ruled to
  keep that pin: the open name wraps over several lines, so its box's vertical span covers them all and the pin does not
  choose the line (the first line is recorded, not pinned).

### Mutants, Task 4 (measured; none committed)

| Mutant | Cases red | Evidence |
|---|---|---|
| `outline-offset: 2px` on `.chat-title-text:focus-visible` | the 8 ring cases | side differences 345 (phosphor) and 565 (light) on top and bottom everywhere; left 226 and 104 (Refined), 155 and 321 (Instrument) at 1280 |
| `outline: none` on the focus-visible rule | the 8 ring cases | the outline falls back to the text colour, whose contrast is 15.68 and 16.58, so the contrast read alone still passes; the pixel read (648 phosphor, 680 light off) kills it |
| drop `overflow-wrap: anywhere` | the 4 G12b cases | 2 lines, scroll 810 over client 263 (Refined) and 294 (Instrument) |
| `.chat-title-role { display: none }` | the 8 G12c cases | badge box 0 by 0 |
| `.chat-title-role { order: -1 }` | the 8 G12c cases | badge left 64 under name left 79 (Refined 390); 340 under 355 (Refined 1280) |

Two observations for the record. `outline-offset` reds at 390 as well as at 1280: with the offset outside the box the pixels
1 px inside are the ground at both widths, so the control is stronger than the plan expected ("at 1280, where the heading
clips"). And `outline: none` is killed only by the pixel read, never by the contrast read.

## 6. G7 and G8, closed with their evidence by file and line at 7a330d6fd2

Both **measured** by reading the tree at 7a330d6fd2 (lines re-read on this tree, where these files are untouched).

- **G7.** The door hook is `pwa/src/inspector/sessionDoor.ts` line 23, `export function useSessionDoor`. Its only user is the
  History section: `pwa/src/inspector/HistorySection.tsx` line 5 (the import) and line 11
  (`useSessionDoor('open-history')`). The History section is mounted only by the Inspector sections:
  `pwa/src/inspector/InspectorSections.tsx` line 12 (the import of `HistorySection`) and line 26 (`<HistorySection />`), a
  module only suites call. The card's PR section and its door went in wave 232 (`pwa/src/session/prCap.ts` lines 3 to 8
  say so). The overview card's rows are command doors, never inert. Nothing a person can meet.
- **G8.** The two "opens the PR sheet" cases are gone from `inspector.test.tsx` (0 matches), with the door.

## 7. G9's corrections to the wave 229 note's figures

The wave 229 note (`visual-polish-round-2-header.md`) is merged and not edited; the corrections are recorded here.
- The flex mutant (the title's box never shrinks, `flex: 0 0 auto`; the note's section 7 mutant table) reads "red, 16
  failed". 16 is the one-line cases only: the review ran the whole session-polish file under that mutant and it fails
  **20**, those 16 and the 4 tap cases. **Inferred** here from the review's verified count; this wave did not re-run
  that mutant on main. The `white-space: nowrap` row (section 4 row 7) is not corrected: the review named no other
  figure for it.
- The note's section 7 red-first reads "the PR row 3 of 4". The review's lens counted 5 cases in that describe and 4 red
  on the first round's source (the three numberless cases and the 44 px width rule), and did not reproduce it: "not
  wrong, short". **Inferred** from the review's reading; this wave did not re-run the first round's source.

## 8. G11, unmeasured

G11 (the ellipsis on the button in WebKit) is **unmeasured**: WebKit cannot launch on the fleet's test slots (its binary
lacks a system library, and the cache holds an older WebKit than the harness asks for). Chromium draws the ellipsis on the
button. No defect was measured, so no change was planned; the item stays open as unmeasured.

## 9. Where each point of call 6056's amendment landed

| Point | Landed |
|---|---|
| 1 the role-fact coordinator is a workspace session | Task 1: the role-fact sweep and the long-name picture rename the coordinator's name (not its project) to 130 characters through the fleet frame (`role-fact.browser.test.ts`) |
| 2 the observer rebuilt at each toggle | `useTitleCut`: no read and no observer while open, a fresh read and observer when `open` turns false; the unit stub drops a callback on disconnect (`header.test.tsx`) |
| 3 step 0 is a move with a rename and a fold | 440e1c97d5 adds no test; `text-cut.test.ts` landed with Task 1's 79cac91151 |
| 4 the note's four triggers | section 4 of this note: 33, 43, 44 and 93 |
| 5 two figures re-measured, "whole" defined | whole is `!textCut` (both checks) in `TRIGGER_390 = 43`, `TRIGGER_900 = 44`, the cases and the table in section 4 |
| 6 the Tab walk's start | the uncut-title case walks from the last focusable element before the title's row, at most 10 presses (`session-polish.browser.test.ts`) |
| 7 the step 2 wording | section 2: the same-node and open-arm cases pass on main and are held by (g) and (d) |
| 8 the cut read's mutants | (m) and (n) on `textCut` (section 2), each reds one `text-cut` case |
| 9 the two exceptions | the role-fact sweep edits the button's text node in place inside one synchronous evaluate, from a title the fleet frame made cut; Task 5's server guards run from `server/` |

## 10. Observations on the run

- **The censuses time out at 5 s under load (measured).** `control-census` and `markup-census` (another run's files, read
  only) timed out at their default 5 s at load 12 to 14 even run alone, and passed 25 of 25 with a 120 s timeout. The
  assertions are green; the cost is the cold parse. Nothing in either file was edited.
- **The typecheck can queue (measured).** Task 2's `tsc --noEmit` ran after a queue of about 12000 s, rc 0 with no output, at
  5dfcc7e417; Task 3 and Task 4 each ran it again, rc 0.
- **Load flakes (measured).** `docs-desk-head` failed one early case ("Unable to find role=button Export") in three runs at
  load 8 to 27 and passed 108 of 108 alone, and with the pre-move source, so it is a first-test timing flake, not step 0.
- **The browser CLI (measured, environment).** In the build's late hours the browser command answered "No test files found"
  for Task 3's file; the controller's later run of the same file through the CLI at 3350be261f passed 132 of 132, so the box,
  not the tree, was at fault; the build had meanwhile run the file through the runner's node API with the same
  configuration.
- **Not run by this task, left to the controller's guards (step 2).** The whole-tree guards (the censuses, the word
  censuses, `anchors`, `citations`, the ring totality tests, `deviation-refs`, the private-name scan) are the controller's.

## 11. Final review fix wave (D-9895)

- **I-1, the finding.** Task 3's crumb ellipsis (D-9876) and Task 1's toggle together left a crumb cut beside an uncut title
  with no way to be read: the title was a plain span, with no tap and no hover title. On main the crumb was never cut, so
  this was a regression. The coordinator ruled the cure in call 6140 and issued D-9895.
- **I-1, the cure (measured).** The title is the toggle wherever the heading draws an ellipsis: the title's own box, or
  Instrument's in-heading crumb (`.chat-title > .chat-crumb`, absent in Refined). `useTitleCut` reads `textCut` on both
  and observes both with one `ResizeObserver`, under the same discipline: no read and no observer while open, one read and
  a fresh observer on close. `titleToggle` is unchanged; its `cut` now means the heading's. The crumb counts because its
  ellipsis would otherwise have no way to be read. Opening wraps the crumb whole (Task 3's observation, two lines at 390).
- **I-1, red first (measured).** At FIX_BASE cb91253f4f the new cases failed: unit 2 of 124 in `header.test.tsx` (a cut
  crumb beside an uncut title gives a button; a crumb that becomes cut on a resize), browser 4 of 134 in
  `session-header` (the short-title case at 900 in both themes, and the new 390 case with `OVER_SHORT`, a project just over
  the trigger beside `ws-e`, in both themes). Green after the change: unit 152 of 152 over `header`, `text-cut`,
  `coordinator-badge` and `shape-census`; browser 284 of 284 over `session-header` and `session-polish`.
- **Mutants (measured, none committed).** (1) The hook ignores the crumb (reads the title only): unit 2 of 124 red, browser
  4 of 134 red, the same cases as red first. (2) The crumb is observed but not read after a resize: unit 1 of 124 red
  (the narrowing case); the browser cases read it at mount, so they stay green by design.
- **Assertions changed deliberately.** Task 3's first browser case said a whole title is a SPAN; it now says so only
  where nothing in the heading is cut, and a BUTTON where the Instrument crumb is cut beside a whole title. The short-title
  case at 900 asserted a span and now asserts the button and the open crumb whole (both checks); at 1280 and in Refined it
  still asserts a span. The unit stub `stubTitleCut` takes a second argument naming the crumb. Every other uncut-heading
  case still reads a plain span in both skins (the suites above are green).
- **M-1.** The `titleClickToggles` comment and the unit message now say the first click of a mouse double click toggles and
  the second does not, so a double click opens a cut title and selects the word; a fast second tap on Android inside the
  double-tap interval is ignored. No behaviour change.
- **M-2.** The test comment now reads "the row's width less 5rem".
- **M-3.** D-5545's comment block in `chat.css` names `.chat-title > .chat-crumb` as the exception since D-9876.
- **M-5.** `installReads`'s comment says it mirrors `pwa/src/lib/textCut.ts#textCut`, so the tolerance changes in both.
- **M-6.** The two long comment lines in `chat.css` are rewrapped.
- **M-4, a follow-up candidate (not done).** The open title beside a capped crumb is a narrow column at 390, because the
  heading never wraps its items. Candidate: `flex-wrap: wrap` on the heading while it is open.
- **Concern, corrected in section 12.** This bullet first said that a crumb replaced while the title stays is mended by the
  title's own observer or the next close read. That was false: both read the crumb the effect captured, a detached node
  after the replacement. See N-1 in section 12, found and cured.

## 12. Residual round (the scoped re-review's N-1 to N-3 and O-1)

- **N-1, found and cured (measured).** `useTitleCut` looked the crumb up only when `el` or `open` changed. On a cold deep
  link the header draws from the fallback (no row, so `renames` is false and the crumb is a plain span, or absent before
  the projects load); the row's arrival replaces the crumb with a typed label, or inserts it, while the title's node stays.
  The hook then read a detached node, whose `textCut` is false, and a crumb cut beside a whole title stayed unreadable
  until the screen remounted. The cure: the hook takes a `crumbKey` dependency, which `HeaderTitleText` builds from
  `view.renames` and whether the view has a crumb, so the effect looks the crumb up again. No `MutationObserver`; the hook
  still only reads the DOM. Case: `a crumb node replaced when the row arrives is read and observed` (`header.test.tsx`):
  render with no session and a fallback crumb, re-render with the row, stub the new crumb cut, fire the crumb's
  observation, expect the button. Red at f8ad937072: 1 failed of 125. The stub now treats a detached element as uncut, so
  a stale node reads as the browser reads it. Mutant: the `crumbKey` dependency dropped from the effect's list: red 1 of
  125, green restored.
- **N-2, the crumb's observation pinned (measured).** The unit stub records what each observer observes, and
  `fire('chat-crumb')` calls only the observers that observe a crumb; "a crumb that becomes cut when the row narrows" and
  the N-1 case use it. Mutant: the `ro.observe(crumb)` line deleted: red 2 of 125 (the narrowing case and the N-1 case),
  green restored. Green after the round: `header.test.tsx` 125 of 125, `session-header` 136 of 136, `session-polish` 150 of
  150, `tsc` clean (a first two-file browser run died in vitest's own error printer, a source-map `TypeError`, and the
  two files then passed alone).
- **N-3.** The fix wave's long lines in `chat.css`, the hook, the component's comment and the browser file are wrapped, and
  the stale `chat.css` comment ("a button only while it is cut") and the component's "no hover title" sentence now say
  where the heading is cut and that a crumb-only button's hover title repeats the title.
- **O-1, the open crumb wraps anywhere (measured).** The open heading's crumb had no `overflow-wrap`, so a project name
  with no hyphen stayed cut when opened. One rule, `.chat-title:has(> .chat-title-text[aria-expanded='true']) >
  .chat-crumb { overflow-wrap: anywhere; }`, changes nothing closed. Case: `an unbreakable project name reads whole when
  the title is opened at 390` (Instrument, `project_alpha_beta_…`, both themes); red at f8ad937072, 2 failed of 136.
