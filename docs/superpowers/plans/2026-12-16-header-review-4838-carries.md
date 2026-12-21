# The session header's review 4838 carries (desktop polish wave 264) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the header items of review 4838 (G2 to G12) that still hold on main: the title stops being a toggle
where the heading is not cut (it is one where the heading is cut: the title, or Instrument's in-heading crumb, D-9895),
the title's text can be selected, a long project name can no longer squeeze the title to nothing, and the proof gaps get
cases that can fail.

**Architecture:** `HeaderTitleText` (`pwa/src/session/SessionHeader.tsx`) draws the native button only while the title
is cut, open or focused, and a plain box otherwise. The choice is a pure decision in the header's view module (L1), and
whether the title is cut is measured in the browser by a small hook that reuses the Docs head's sub-pixel cut read, moved
into `lib/`. The stylesheet lets the title's text be selected, keeps the button's pointer and touch reach on the button
alone, and gives Instrument's title a floor of its row so a long crumb gives way only below it. Each change is proved red
first in a real Chrome (the repo's browser leg) and, where jsdom can hold it, in a unit file.

**Tech Stack:** React 19, TypeScript, CSS (container query units); vitest (jsdom) and the browser leg
(`vitest.browser.config.ts`, playwright-core over the production build).

**Spec:** the measurement mailed to the coordinator for run 6198 (`measured`, 2026-12-16), which re-measured review
4838's findings on main 7a330d6fd2; the coordinator's rulings, call 6039 (scope), call 6044 (the previous revision's
changes, C1 to C15 and the nits), call 6047 (points 1 to 10) and call 6056 (the go, with this amendment's points 1 to
9); the wave 229 task note `docs/superpowers/programs/desktop-polish/visual-polish-round-2-header.md`
(sections 1, 2 and 7) and the wave 231 note `docs/superpowers/programs/desktop-polish/card-trim-tasks-worktrees.md`
(carry G4) say what is settled.

## Global Constraints

- Keep what waves 229 and 231 settled: the title's toggle where it is cut (a native `<button type="button">` with
  `aria-expanded`, class `chat-title-text`, written as a literal `<button>` in `SessionHeader.tsx`, never a dynamic tag,
  so the control census entry stands), the header's height at each width (the session-header file's `HEAD_1280_PX` 65.5
  and `HEAD_900_PX` 84, and the session-polish height figures), the doors row, G4's coarse-pointer hit area (padding and
  negative margin, `overflow: clip visible` on the heading) on the button, and the contrast gate's pass.
- The title stays one line, cut with an ellipsis, while closed; the hover `title` stays on the title's box while it is a
  button.
- No new token, theme seed, font, keyframe, animation or transition; no package or lockfile change.
- Fixtures use made-up values and neutral names only (`project-a`, `lane-a`, `ws-a`).
- A browser case changes a session's title through the harness's fleet frame (`opened.send('/ws/fleet',
  fleetFrame([...]))`, `browser/app.ts`) or a fixture, never by editing a DOM text node: the span and the button are two
  elements, so React remounts the title on the swap and an edited node is lost (call 6044 C2, C15). The one exception
  (call 6056 point 9): the role-fact name-length sweep edits the button's text node in place, as now, inside one
  synchronous evaluate, so no observer callback runs between its lengths; it starts from a title the fleet frame made cut.
  A case that lengthens a name through the fleet frame waits for `button.chat-title-text` whose text is the whole new name
  (the rename types into the span; the swap to the button remounts the label, which draws the name whole).
- Every test and typecheck runs through `ccrc test -- <command>` in the foreground, vitest with `--maxWorkers=2`, from
  inside `pwa/`, except Task 5's two server guards, which run from inside `server/` (call 6056 point 9); the browser leg
  with `CCRC_CHROME` set to a Chrome or Chromium binary; the typecheck with the package's own binary,
  `ccrc test -- ./node_modules/.bin/tsc --noEmit`.
- A box is whole when both of the cut read's checks say so: `scrollWidth <= clientWidth` (the integer read) and its text's
  width (a `Range` over its contents) no more than 0.01 px past its box's width (the sub-pixel read), that is
  `!textCut(el)`; it is cut when either says otherwise (call 6056 point 5). Every "whole" and "cut" below, and every
  measured trigger, means that.
- Do not edit `pwa/test/control-census.test.ts` or `pwa/test/markup-census.test.ts` (another run holds them). If either
  reds, stop and report it; do not edit it.
- No picture is committed. A source comment that cites code cites it by anchor or symbol, never by line.

## Review Focus

- A title that becomes cut after it is drawn (a longer name from the fleet, a narrower window): it must turn into the
  button without a reload. Task 1 pins both, through the fleet frame and the viewport.
- A keyboard user whose focus sits on the cut title when the window widens: focus must stay on the button, drawn as
  focused, and the title becomes plain text only once focus leaves. Task 1 pins it (C3).
- A tap that closes an open title on a browser that does not focus a tapped button (Safari): the title must stay the
  button, not read uncut from its open shape. Task 1 holds the last closed measure while open (C9).
- A drag that ends inside the cut title must select, not toggle; a plain click, Enter and Space must still toggle, a
  selection elsewhere or not. Task 2 pins all four (C12).
- A long project name in Instrument beside a short title: its crumb stays whole wherever the row leaves the title its
  floor, and gives way below that, at a desk too: the detail pane's row at 900 is 372 px, so a 59-character crumb
  (389 px) is cut there, and the title floor wins (call 6039, call 6047 point 1). Task 3 pins 320, 390, 900 and 1280 around
  the measured trigger.

## Amended at the go (call 6056)

| Point | Where |
|---|---|
| 1 the role-fact coordinator is a workspace session | Task 1 "Intended changes", the role-fact sweep (its name, not its project, lengthened) and the long-name picture |
| 2 the observer rebuilt at each toggle | Task 1 Interfaces (`useTitleCut`: no observer and no read while open) and step 1 (the stub drops a callback on disconnect) |
| 3 step 0 is a move with a rename and a fold | Task 1 step 0 (said plainly; no new test in it) and step 1 (`text-cut.test.ts` lands with Task 1) |
| 4 the note's four triggers | Task 5 step 1 (900 added) |
| 5 two figures re-measured, "whole" defined | Global Constraints (whole by both checks); the measured table and its note below; Task 3 step 1; Deviations found |
| 6 the Tab walk's start | Task 1 step 3 (from the last element before the title's row, Back where drawn; 10 presses) |
| 7 the step 2 wording | Task 1 step 2 |
| 8 the cut read's mutants | Task 1 step 7, mutants (m) and (n) |
| 9 the two exceptions | Global Constraints (the sweep's in-place edit; the server guards from `server/`) |

## Changes in the previous revision (call 6047)

| Point | Where |
|---|---|
| 1 the row at 900 | Measured (below); Task 3 (the long crumb cut at 900, a fitting crumb whole at 900, the trigger table); Deviations found |
| 2 the no-container mutant at the trigger | Task 3 step 1 (the cut crumb's width is the row less 5rem, within 1 px) and step 6 |
| 3 a case only the open arm holds | Task 1 step 1 and mutant (d) |
| 4 open, widen, close | Task 1 Interfaces (a read when `open` turns false), step 1 and mutant (j) |
| 5 the window losing focus | Task 1 Interfaces (`onBlur` ignored while the document has no focus), step 1 and mutant (k) |
| 6 the uncut Tab read | Task 1 step 3 (Tab into the header's actions) |
| 7 the coarse pointer on the span | Task 1 step 3b and mutants (i), (l) |
| 8 the cut-test move first | Task 1 step 0; `docsHeadWords.ts` in Files and Claims |
| 9 G7 and G8 by line | Task 5 step 1 |
| 10 nits | Task 1 step 1 (one stub story); Task 3 Interfaces (the badge inside the floor; the open crumb wraps at its hyphens) and step 1 (the floor assertion derived); Task 5 step 2 (the server guards) |
| Found while measuring | Task 1 "Intended changes" (carry G4's hit-area case reads an uncut title and would red; it is made cut through the fleet frame) |

The row, measured on main 7a330d6fd2 (Chromium, Instrument, phosphor, a session of the 59-character project, with Task 3's
two rules injected into the page for the "with the floor" columns; 1rem is 16 px):

| Width | Title row (`.chat-title-wrap`) | Title on main | Crumb cap (row less 5rem) | Title with the floor | Trigger (characters) | Without `container-type`: cap, trigger |
|---|---|---|---|---|---|---|
| 320 | 300 px | 0 px | 220 px | 62.98 px | 33 | 240 px, 36 |
| 390 | 370 px | 0 px | 290 px | 62.98 px | 43 | 310 px, 46 |
| 900 | 372.19 px | 0 px | 292.19 px | 62.98 px | 44 | 820 px (the viewport less 5rem), 124 |
| 1280 | 698.34 px | 171 px | 618.34 px | 171 px | 93 | 1200 px (the viewport less 5rem), more than 179 |

The trigger is the longest project name of the case's letters whose crumb stays whole by both checks (Global
Constraints); it does not move with the title (the same figures beside `ws-c-a-branch-title` and beside `ws-e`). The
title's floor is 5rem less the separator (9.02 px) and the heading's two gaps around it (8 px): 62.98 px. On main the title
is 0 px at 900 beside any title, as at 320 and 390.

Re-measured at the go (call 6056 point 5), on main 7a330d6fd2 with the rules injected, each check read at the trigger
and one past it (text width by a `Range`, box width by `getBoundingClientRect`):
- 390: 43 characters are whole (text 283.81 px in its box); 44 are 290.41 px of text in a 290 px box, whole to the
  integer read only (scroll and client both 290), so cut. The trigger is 43; the previous revision's 44 was the integer
  read's. Without `container-type` likewise: 46 whole (303.61 px), 47 cut by the sub-pixel read (310.20 px in 310).
- 1280 without `container-type`: the document is 1280 px wide (`clientWidth` equals `innerWidth`, no scrollbar), so the
  cap is 1200 px. The case's letters end at 179 characters (the 59-character project three times with two hyphens),
  whose text is 1181.39 px, still whole under that cap, so 179 was where the letters ran out, not a trigger; the trigger
  lies past it. At the per-character advance (about 6.6 px) the 18.6 px left fit about two more characters. With the
  rules, 93 at 1280 is 613.80 px whole in a 618.34 px cap and 94 is 620.41 px, cut.
- 320 and 900 are unchanged by the second check: 33 (217.81 px; 34 is 224.41 px in 220) and 44 (290.41 px in a
  292.19 px box; 45 is 297.00 px), and 36 and 124 without the container.

## Folded earlier (call 6044 and call 6039)

| Point | Where |
|---|---|
| C1 the crumb rule, D-9876 | Task 3 (the title's floor of its row; cases at 1280 and 900; the trigger pair at 390); Deviations found |
| C2 late-cut cases | Task 1 step 3 (fleet frame, a real 40-character name, a plain span asserted first) |
| C3 the focused arm | Task 1 step 3 and mutant (c) |
| C4 assertions Task 1 turns | Task 1 "Intended changes to existing cases"; the coordinator badge file added to Files and claims |
| C5 Task 3's Tab read | Task 3 step 1 (only where the title is cut) |
| C6 the ellipsis case's text loop | Task 3 step 2 |
| C7 the open-title unit case | Task 1 step 1 (a capturing `ResizeObserver` stub) and mutant (d) |
| C8 the heading observer | Task 1 Interfaces (one observer, on the title's own box) and mutant (b) |
| C9 typed label, stale close | Task 1 Interfaces (the hold; the typed label's jump accepted) and mutant (g) |
| C10 the cut read, the observer | Task 1 (`lib/textCut.ts` from the Docs head's `nameCut`; why not `useMeasured`; the decision in L1) |
| C11 pointer and reach on the button | Task 1 step 5 and the G4 status-wrap case |
| C12 the guard on pointer clicks | Task 2 Interfaces and step 1 |
| C13 Chromium selects in a button | Measured (below) |
| C14 the badge pin | Task 4 step 3 |
| C15 the open wrap by fixture | Task 4 step 2 |
| Nits | Global Constraints (literal button, tsc binary); Task 1 mutants (e), (f); Task 4 step 1 (the surface token); Task 5 (G7 and G8 by file and line); claims |
| 6039: the narrower trigger | Task 3 (crumb gives way only below the title's floor) |
| 6039: D-9876 in a Deviations found section | Deviations found |
| 6039: G3's pin is Chromium's | Task 1 step 3 |

C13, measured on main 7a330d6fd2 before this revision (Chromium, the title a button in every view): with `user-select:
text` on `.chat-title-text`, a mouse drag across the title selected `ws-b` and a prefix of the long title in all eight
views (Refined and Instrument, phosphor and light, 390 and 1280); without it, `""`. The fallback, should the build's run
read otherwise: the name's text in a `<span>` inside the button carries the `user-select`, and the button's own rule
stays as now.

---

### Task 1: The title is a toggle only where the heading is cut (G2, G3's pin, G12a, G4's case; D-9895)

**Files:**
- Create: `pwa/src/lib/textCut.ts`, `pwa/src/session/useTitleCut.ts`, `pwa/test/text-cut.test.ts`
- Modify: `pwa/src/docs/DocsHead.tsx` (`nameCut` moves out; `rowFits` imports `textCut`), `pwa/src/docs/docsHeadWords.ts`
  (its head comment, which says the two DOM readers `nameCut` and `rowFits` stay in DocsHead.tsx: now `rowFits` stays and
  the cut read is `lib/textCut.ts`'s), `pwa/src/session/sessionHeaderView.ts`
  (`titleToggle`), `pwa/src/session/SessionHeader.tsx` (`HeaderTitleText` and its doc comment), `pwa/src/session/chat.css`
  (the pointer and the touch reach on the button)
- Test: `pwa/test/header.test.tsx`, `pwa/test/coordinator-badge.test.tsx`, `pwa/browser/session-polish.browser.test.ts`
  (the describe "round 2, the session header: one line of title, and no PR door"), `pwa/browser/session-header.browser.test.ts`
  (the carry G4 describe and the status-wrap describe), `pwa/browser/role-fact.browser.test.ts` (the name-length sweep and the long-name picture)

**Interfaces:**
- Produces: `textCut(el: HTMLElement): boolean` in `lib/textCut.ts` (L4, a DOM reader): `el.scrollWidth > el.clientWidth`,
  or its text's own width (a `Range` over its contents) more than 0.01 px past its box's, which still draws an ellipsis
  while the integer widths agree; no `Range` geometry (jsdom): the integer read alone. The Docs head's `nameCut`, moved
  with its comment; `rowFits` calls `textCut(here)` in place of its two reads. A move: `docs-desk-head.test.tsx`,
  `browser/docs-compact-head.browser.test.ts` and `browser/docs-drawer-ways-in.browser.test.ts` pass unchanged.
- Produces: `titleToggle(s: { open: boolean; cut: boolean; focused: boolean }): boolean` in `sessionHeaderView.ts` (L1):
  `open || cut || focused`. Where the heading is cut (D-9895): `cut` is true when the title's box is cut or Instrument's
  in-heading crumb (`.chat-title > .chat-crumb`) is, so a cut crumb beside a whole title still gives the toggle that opens it.
- Produces: `useTitleCut(el: HTMLElement | null, open: boolean): boolean` in `session/useTitleCut.ts` (L4): `textCut(el)`
  read in a layout effect when `el` changes and on every callback of one `ResizeObserver` on `el`, the title's own box
  (and, since D-9895, the heading's own crumb, read and observed the same way under the same open and close rule).
  That one observer is enough: an uncut title's box is its text's width, so a longer text, or a narrower row, resizes the
  box at the moment it becomes cut, and a cut box resizes when the row widens or the text shortens below it. No heading
  observer and no `MutationObserver` (C8). While `open`, a read is skipped and the last closed reading stands (C9: open,
  the title wraps and reads uncut, and a tap that closes it without focusing it, as Safari's, must not swap the button for
  a span and back, losing the node, in the frame it closes). The layout effect's dependencies are `[el, open]`, so it also
  reads when `open` turns false, in the closed shape, before paint (call 6047 point 4: cut, open, widen until the text
  fits, close; the open and the closed boxes are the same size, so no observer fires, and without that read an uncut
  title stays a button). False while `el` is null; disconnects on cleanup. Said outright (call 6056 point 2): when `open`
  turns true the effect's cleanup disconnects the closed observer, and the new run makes no read and installs no observer,
  so nothing can read the open shape; when `open` turns false the new run reads once and installs a fresh observer. No
  callback reads `open` through a closure or a ref: an observer exists only while closed. Why not `useMeasured`
  (`lib/useMeasured.ts`), recorded in the hook's comment: that observer hands a reader one element's width through a ref
  that never changes, and this decision needs the text's width against the box, follows an element React replaces (span
  and button), and holds while open; it decides one control's shape, not a layout from a width.
- Produces: `HeaderTitleText` keeps `wholeFor` (as now), the element (a callback ref into state, since it changes between
  span and button) and `focused` (`onFocus` sets; `onBlur` clears, except while `document.hasFocus()` is false: when the
  window loses focus the button is blurred but keeps focus within the document, and dropping it there would turn an uncut
  title into a span and leave focus on the body when the window comes back; call 6047 point 5). `const cut = useTitleCut(el, whole)`;
  `titleToggle({ open: whole, cut, focused })` true: the existing literal `<button type="button" className="chat-title-text"
  title={view.title} aria-expanded={whole} onClick=… onFocus=… onBlur=…>`; false: `<span className="chat-title-text">{name}</span>`
  with no `title`, no `aria-expanded`, no tab stop. The badge after it is unchanged. The swap remounts the typed label
  (`TypedLabel`): a rename typing into a title that becomes cut mid-way shows the rest of the name at once. Accepted, and
  said in the doc comment: the typing is a flourish under a second long, and the name is whole either way.

**Intended changes to existing cases** (C4; jsdom measures every title uncut, so the title there is the plain box):
- `header.test.tsx`, the crumb-and-title case ("The crumb is drawn first …"): `toHaveAttribute('title', 'ws/quiet-basin')`
  becomes `not.toHaveAttribute('title')` with the tag `SPAN`; the names and descriptions read stays.
- `header.test.tsx`, "a main checkout's title is plain text …": both `toHaveAttribute('title', …)` reads become
  `not.toHaveAttribute('title')`; the typed label still sits inside `.chat-title-text`.
- `header.test.tsx`, "the title is a button that shows the whole title …": runs under the cut stub (step 1), so its reads
  stand.
- `coordinator-badge.test.tsx`, "the session header draws the badge on the title line …": `name.getAttribute('title')`
  is read under that file's own three-line cut stub (step 1 says why it is its own), so the whole name on hover stays
  pinned where the title is a button.
- `session-polish.browser.test.ts`, "a tap on the cut title …": after `go(NONE_PR.id)` the wait is on the title's text
  `ws-c` (not its `title` attribute) and the read is the tag `SPAN` with `aria-expanded` null; the return to `SESSION`
  still waits on `title === TITLE` and reads `'false'`.
- `session-header.browser.test.ts`, the status-wrap case (G4's, C11): the cut title is made through the fleet frame (a
  name of 130 characters of the case's words), the case waits for `button.chat-title-text` and asserts it, then hit-tests
  as now; the in-place length loop goes. Its "off" control style keeps its selector (it still matches the button).
- `session-header.browser.test.ts`, carry G4's hit-area case ("taller than the drawn title, the closed header no taller,
  the doors still reachable"), missed by the previous revision and found while measuring for this one: its session,
  `WS_DESK` (`header-height`), is uncut at 390, so its title becomes the span and the grown hit area, which is the
  button's alone (C11), would red it. Before its reads the case sends the fleet frame with `WS_DESK`'s name set to 130
  characters of the status-wrap case's words, waits for `button.chat-title-text`, and asserts the tag; its reads, the
  CONTROL that some point under the line is no status's, and its "off" style stand. The closed header height it compares
  is the same page's, so a long name changes no pinned figure.
- `role-fact.browser.test.ts`, the name-length sweep: before the sweep the coordinator's title is made cut through the
  fleet frame: its session's name set to 130 characters of the sweep's words (call 6056 point 1: the fixture's
  coordinator, `head-coord`, is a workspace session, so its title is its name and its project is the crumb; a longer
  project would lengthen the crumb, which before Task 3 pushes the badge past the heading in Instrument and leaves
  Refined's title uncut). The case waits for `button.chat-title-text` with that whole name; the sweep then edits that
  button's text node inside its one synchronous evaluate, as now, so it measures the button at every length (the one
  exception in Global Constraints). The long-name picture sends its long name as the session's name through the fleet
  frame too, and waits for `.chat-title-text`'s text to be that whole name (a picture asserts nothing about its tag).

- [ ] **Step 0: Move the cut read, alone, first** (call 6047 point 8). `nameCut` and its comment move from DocsHead.tsx to
  `lib/textCut.ts` as `textCut`, its body joined to the integer read `rowFits` makes beside it (`el.scrollWidth >
  el.clientWidth ||` the moved body), so `rowFits`'s line becomes `if (textCut(here)) return false;`, the same boolean;
  DocsHead.tsx changes only that line, the removed function and an import. `docsHeadWords.ts`'s head comment says the cut
  read now lives in `lib/textCut.ts`. Said plainly (call 6056 point 3): this commit is a move with a rename (`nameCut`
  to `textCut`) and a fold (the integer read joins the function; the one caller's boolean is unchanged), and it adds no
  test. Its characterization is the Docs head's own cases, green before and after it with no edit: `docs-desk-head`, and
  the browser files `docs-compact-head` and `docs-drawer-ways-in`; run all three. The new pin of the moved reader,
  `text-cut.test.ts`, cannot be green against the old code (`nameCut` is not exported), so it lands in Task 1's commit
  (step 1), where its mutants, (h), (m) and (n), prove it. Commit `refactor(console): the Docs head's cut read moves to lib/textCut.ts
  (no behaviour change)`.
- [ ] **Step 1: Write the failing unit cases.** A helper in `header.test.tsx`, `stubTitleCut(cut: boolean): () => void`,
  defines `scrollWidth` and `clientWidth` getters on `HTMLElement.prototype` (400 and 100 for a `.chat-title-text` when
  cut, else the original), returning the restore; and `captureResizeObservers()`, which installs a `ResizeObserver` stub
  that records its callbacks and returns `fire()` (calls each with `[]` inside `act`). The stub drops an observer's
  callback on `disconnect()`, as a real observer stops delivering, so `fire()` reaches only connected observers and a
  callback built before a toggle can never read for a harness reason (call 6056 point 2). Each case that blurs spies
  `document.hasFocus` to return true (jsdom's answer around a blur is not relied on), except the window case, which returns
  false. One stub story (call 6047 point 10): the coordinator badge file needs one cut title for one read, so it defines its
  own three-line stub with the same two getters rather than importing from a test file or adding a shared helper module
  for one use; the header file's helper is the one the toggle's cases use.
  - `it('an uncut title is plain text: no button, no tab stop, no aria-expanded, no hover title')`: no stub. Expect
    `within(h1).queryByRole('button')` null, `.chat-title-text` `tagName` `'SPAN'`, no `aria-expanded`, `title` or
    `tabindex`, and the heading's name still the title once.
  - Amend "the title is a button …": run under `stubTitleCut(true)`; between the third `fireEvent.click(toggle)` and the
    `rerender`, `expect(toggle, 'whole after the third tap').toHaveAttribute('aria-expanded', 'true')` (G12a).
  - `it('an open title stays a button when it no longer measures cut, and closing reads it again')`:
    `captureResizeObservers()`, `stubTitleCut(true)`, render, click (open); swap to `stubTitleCut(false)`, `fire()`: still
    a `BUTTON` with `aria-expanded="true"` (C7). Click (close), no `fire()`: a `SPAN` (the read when `open` turns false;
    point 4).
  - `it('closing a title that still measures cut keeps the same button')`: cut stub, click (open); swap to uncut,
    `fire()` (skipped while open); swap back to cut; click (close): `h1.querySelector('.chat-title-text')` is the same node
    as `toggle` (`toBe`), a `BUTTON`, `'false'` (the hold, C9: without it the close renders a span and the read brings a new
    button).
  - `it('an open title stays a button when it is neither cut nor focused')` (point 3): cut stub, `toggle.focus()`; swap
    to uncut, `fire()`: a `BUTTON` (focus holds it); click (open); `toggle.blur()`: still a `BUTTON`, `aria-expanded`
    `'true'` (only the open arm holds it).
  - `it('a focused title stays a button until focus leaves')`: cut stub, `toggle.focus()`, swap to uncut, `fire()`: still
    a `BUTTON` and `document.activeElement` is it; `toggle.blur()`: a `SPAN`.
  - `it('a focused title stays a button while the window is away')` (point 5): cut stub, `toggle.focus()`, swap to uncut,
    `fire()`; `document.hasFocus` returns false, `fireEvent.blur(toggle)`: still a `BUTTON`; `hasFocus` true again,
    `toggle.blur()`: a `SPAN`.
  - `text-cut.test.ts` (new in this commit, not step 0's; call 6056 point 3): `textCut` true for scroll 101 over client 100; false for 100 and 100 with no `Range` geometry; with
    `Range.prototype.getBoundingClientRect` and the element's `getBoundingClientRect` stubbed (text 100.4 wide, box 100):
    true; (text 100.005, box 100): false.
- [ ] **Step 2: Run them and see them fail.** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2
  test/header.test.tsx`. Expected: the uncut case, the first open-title case ("… closing reads it again", the one that
  ends on a `SPAN`), the focused case and the window case fail (a `BUTTON` today, the title never a span); the same-node
  and open-arm cases end on a button, pass on main (each title is always a button there) and are proved by their mutants,
  (g) and (d) (call 6056 point 7). `text-cut.test.ts` passes from its first run (a pin of moved code; mutants (h), (m),
  (n)).
- [ ] **Step 3: Write the failing browser cases** in session-polish's round-2 describe. Fixtures: `NO_PR` (`ws-b`, short)
  as now, and `MID` (`project-a-ws-d`, workspace `ws-d`, name `ws-d-a-session-name-of-about-forty-characters` padded to 48
  characters, idle: whole at 1280 and cut at 360 in both skins, which the case asserts before relying on it); add `MID` to
  `HEADER_FIXTURE`.
  - `the uncut title is plain text and no stop on the way to the actions (${named(view)})`, `views([390, 1280])`, `NO_PR`:
    tag `SPAN`, no `aria-expanded`; focus the last drawn, focusable element before `.chat-title-wrap` in document order
    (Back at 390, where it is drawn; at 1280, where the desk hides Back, the element before the head; call 6056 point 6:
    a walk from the body would spend its budget on the skip link, the bar, the banners and the fleet column), then Tab
    until focus is inside `.chat-head-actions` or 10 presses, recording each stop: focus reached the actions (the CONTROL,
    so the walk passed the title's place), and no stop was `.chat-title-text` (call 6047 point 6: Back comes before the
    title, so stopping at the first header element could not fail).
  - In "the long title is one line, cut …", the description read through Chromium's own tree (`ctx.newCDPSession(page)`,
    `DOM.getDocument`, `DOM.querySelector` for `.chat-head .chat-title-text`, `Accessibility.getPartialAXTree({ nodeId,
    fetchRelatives: false })`): `name.value` is `TITLE` and `description` absent or empty. Its comment says this is
    Chromium's reading only; Firefox and WebKit are unmeasured (G3).
  - `a title that comes to be cut becomes the toggle (${named(view)})`, both skins, phosphor, 1280: (i) open `NO_PR`,
    assert tag `SPAN`; send the fleet frame with `NO_PR`'s name set to `TITLE`; expect within 5 s (`expect.poll`) a
    `BUTTON` with `aria-expanded="false"` and `title` `TITLE`. (ii) Fresh page, open `MID` at 1280, assert `SPAN`;
    `page.setViewportSize` to 360 wide (844 tall); expect the `BUTTON` the same way.
  - `a focused cut title stays the button as the window widens, then is text once focus leaves (${named(view)})`, both
    skins, phosphor: open `MID` at 360, assert `BUTTON`; focus it by keyboard (focus it, Shift+Tab, Tab); widen to 1280;
    `document.activeElement` is the `.chat-title-text` `BUTTON` and matches `:focus-visible`; Tab: it is a `SPAN` and
    focus is on the next control (C3).
- [ ] **Step 3b: The coarse pointer's reach is the button's only** (call 6047 point 7), in session-header's carry G4
  describe, `views([390])` (a coarse pointer, which the hit-area case asserts): `the uncut title takes no reach and no
  pointer cursor on a phone (${named(view)})`, `WS_DESK` as the fixture draws it (uncut): the title is a `SPAN`, its computed
  `padding-block-start` is `'0px'` and its `margin-block-start` `'0px'`, and its computed `cursor` is not `'pointer'`.
- [ ] **Step 4: Run them and see them fail.** `CCRC_CHROME=<chrome> ccrc test -- ./node_modules/.bin/vitest run
  --maxWorkers=2 --config vitest.browser.config.ts browser/session-polish.browser.test.ts
  browser/session-header.browser.test.ts`. Expected red on main: the uncut case, both late-cut cases, the focus case and
  the coarse span case (each asserts a `SPAN` that main never draws); the description read passes (a pin; its mutant is
  (e)).
- [ ] **Step 5: Implement** `titleToggle`, `useTitleCut` and the `HeaderTitleText` change as the
  Interfaces say. In chat.css: `.chat-title-text { text-align: start; }` and `button.chat-title-text { cursor: pointer; }`;
  the coarse-pointer padding and negative margin move to `.chat-title > button.chat-title-text` (C11). Rewrite the doc
  comment's "THE WHOLE TITLE ON A TAP" paragraph and chat.css's to say the box is a button only while cut, open or focused.
  Make the intended changes to the existing cases listed above.
- [ ] **Step 6: Run** the unit files (`header`, `text-cut`, `coordinator-badge`, `typed-label`, `skin-switch`,
  `docs-desk-head`, `shape-census`) and the browser files (`session-polish`, `session-header`, `role-fact`,
  `docs-compact-head`, `docs-drawer-ways-in`); all pass. If `shape-census` reds on the moved selectors, update that entry's
  key and reason in the same commit.
- [ ] **Step 7: Mutants** (each on the tree, restored after, figures into the task note): (a) `titleToggle` returns true:
  the uncut unit and browser cases red; (b) no `ResizeObserver` in `useTitleCut`: the narrowing case and the
  focused unit case (at its blur, the uncut reading never taken) red; (c) `titleToggle` without `focused`: the focus unit and browser cases red;
  (d) without `open`: the open-arm unit case red (point 3); (e) `title={`${view.title}.`}` on the button: the G3
  description pin red; (f) the third click does not toggle (a click counter that ignores the third): the G12a read red;
  (g) no hold while open: the same-node unit case red; (h) `textCut` without its `Range` arm: the sub-pixel `text-cut`
  case red; (i) the coarse padding and margin on `.chat-title > .chat-title-text` again (both elements): the coarse span
  case red (point 7); (j) the layout effect's dependencies without `open` (no read at close): the first open-title unit
  case red at its close (point 4); (k) `onBlur` clears `focused` whatever `document.hasFocus()` says: the window case red
  (point 5); (l) `cursor: pointer` on `.chat-title-text` again: the coarse span case red on its cursor; (m) `textCut`
  without its `el.scrollWidth > el.clientWidth` check: the integer `text-cut` case (scroll 101 over client 100, no
  `Range` geometry) red; (n) the tolerance 0.01 set to 0: the tolerance `text-cut` case (text 100.005, box 100) red
  (call 6056 point 8).
- [ ] **Step 8: Commit** `fix(console): the session title is a toggle only where it is cut (review 4838 G2)`.

### Task 2: The title's text can be selected (G5)

**Files:**
- Modify: `pwa/src/session/chat.css` (the `.chat-title-text` rule), `pwa/src/session/SessionHeader.tsx` (the button's
  `onClick`)
- Test: `pwa/test/header.test.tsx`, `pwa/browser/session-polish.browser.test.ts`

**Interfaces:**
- Consumes: Task 1's `HeaderTitleText` (the button exists only while cut, open or focused).
- Produces: `.chat-title-text { … user-select: text; -webkit-user-select: text; }`. The button's `onClick(e)` returns
  without toggling when `e.detail > 1`, or when `e.detail >= 1` (a pointer's click; Enter and Space click with detail 0)
  and `getSelection()` is not collapsed with its `anchorNode` or `focusNode` inside the button (C12).

- [ ] **Step 1: Unit cases** (cut stub): `it('a click that ends a selection inside the title does not toggle it')`: a
  `Range` over the button's text added to `getSelection()`, `fireEvent.click(toggle, { detail: 1 })`: `aria-expanded`
  stays `'false'`; clear the selection, click with detail 1: `'true'`. `fireEvent.click(toggle, { detail: 2 })` does not
  toggle. `it('Enter and Space still toggle while a selection sits in the title')`: the same selection,
  `fireEvent.click(toggle, { detail: 0 })` toggles.
- [ ] **Step 2: Browser case** in the round-2 describe, `views([390, 1280])`:
  `a drag across the title selects its text and does not open it (${named(view)})`: for `SESSION` (cut, a button) and
  `NO_PR` (plain), drag with the mouse from 2 px inside the title box's start to 2 px inside its end at its vertical middle
  (`page.mouse.move/down/move(steps 8)/up`); expect `getSelection().toString()` non-empty and a prefix of the title, and for
  `SESSION` `aria-expanded` still `'false'`. Then a plain click on `SESSION`'s title still opens it.
- [ ] **Step 3: Run both; they fail** (the selection is `""` in the button, and the drag opens the title).
- [ ] **Step 4: Implement** the rule and the guard. The chat.css comment says why (a button's text is not selectable in
  Chromium without it; the name shows only here for a named session).
- [ ] **Step 5: Run both files; pass.** Run `test/shape-census.test.ts` too and update an entry the rule moves.
- [ ] **Step 6: Mutants:** drop `user-select: text` (the drag case reds on its selection); drop the selection guard (the
  drag case reds on `aria-expanded`); drop the `detail > 1` guard (the unit case reds); the selection guard on every click,
  `detail` ignored (the Enter case reds).
- [ ] **Step 7: Commit** `fix(console): the session title's text can be selected, and a drag does not open it (review 4838 G5)`.

### Task 3: A long project name gives way only below the title's floor (G6's F4 half, G10)

**Files:**
- Modify: `pwa/src/session/chat.css` (`.chat-title-wrap`, a new `.chat-title > .chat-crumb` rule, the comment "ONE LINE,
  CUT")
- Test: `pwa/browser/session-header.browser.test.ts`

**Interfaces:**
- Produces: `.chat-title-wrap { container-type: inline-size; }` and `.chat-title > .chat-crumb { max-width: calc(100cqi -
  5rem); min-width: 0; overflow: hidden; text-overflow: ellipsis; }` (Instrument's crumb, inside the heading; Refined's is
  outside it and untouched). It outranks the later `.chat-crumb { overflow: visible; text-overflow: clip; }` by
  specificity. `100cqi` is the title's row (`.chat-title-wrap`), whose width the header gives it and no content sets, so
  the floor does not move with the title's own length: the crumb is whole wherever the row leaves the title at least
  5rem less the separator and the heading's two gaps around it (62.98 px measured, about six characters), at any width
  beside any title, and gives way below that; at 900 the detail pane's row is 372 px, so a crumb past 44 characters is
  cut there (call 6047 point 1, the measured table above). No ancestor of the row is a query container, so `100cqi`
  resolves to it; without `container-type` it falls back to the small viewport (20 px wider than the row at 320 and 390,
  528 px at 900). A coordinator's badge (`.chat-title-role`, `flex: none`) sits after the title inside the same 5rem, so
  beside a badge the title's own floor is 5rem less the separator, the gaps and the badge (call 6047 point 10); the badge
  stays drawn and the title gives way first, which G12c's case reads. While the title is open the heading wraps
  (`white-space: normal`, the `aria-expanded` rule), so the capped crumb wraps at its hyphens inside its cap and shows
  whole, over more than one line; the build records that once at 390 in the note.
  Why not a `min-width` on the title, as call 6044 C1 put it: a floor that is "a few characters or the title's own width,
  whichever is less" is not expressible on the title in CSS every engine reads (an intrinsic size inside `min()` is
  invalid; `calc-size()` is Chromium's alone), and a fixed `min-width: 5rem` widens every shorter title's box (`ws-b` is
  36 px), which moves a coordinator's badge off the name and grows the button's reach. The floor is the title's, held on
  the row; the trade, said in the note: a crumb just past the trigger beside a short title is cut by at most the floor
  less that title.
- `.chat-title-wrap` is a flex item of `flex: 1` (its width never came from its content), so its size containment changes
  no width; the build measures that the header heights (`HEAD_1280_PX`, `HEAD_900_PX`, the session-polish figures) and the
  role-fact sweep are unchanged.

- [ ] **Step 1: Re-measure the trigger, then write the browser cases** in the session-header file, a new describe. The
  plan's table was measured on main with the two rules injected; the build re-measures it on its own tree, in scratch
  (never committed), in Instrument (phosphor) at 320, 390, 900 and 1280 (the longest project name of the case's letters
  whose crumb is whole by both checks beside `ws-c-a-branch-title`, read at the trigger and one past it, with the text
  and box widths), and the note records the four. `TRIGGER_390` and `TRIGGER_900` go into the file as constants with
  their measured date (43 and 44 in the table, call 6056 point 5; a build figure that differs is used and said in the
  note). Fixtures: `LONG_CRUMB` (project `project-a-with-a-very-long-project-name-that-fills-the-line`, 59
  characters, workspace `ws-c`, name `ws-c-a-branch-title`), `LONG_CRUMB_SHORT` (the same project, workspace and name
  `ws-e`), `UNDER` and `OVER` (projects of `TRIGGER_390 - 2` and `TRIGGER_390 + 3` characters, name
  `ws-c-a-branch-title`), `FITS_SHORT` (a project of `TRIGGER_900 - 2` characters, workspace and name `ws-e`); add the
  projects to the fixture's `/api/projects`. Two helpers read in the page: `floorOf()`, the title's derived floor, `80 -
  sep.width - (sep.left - crumb.right) - (title.left - sep.right)` (5rem less the separator and the two gaps, 62.98 px in
  the table; call 6047 point 10), and `capOf()`, the row's width (`.chat-title-wrap`'s box) less 80.
  - `a long project name leaves the title its floor, and nothing overflows the heading (${named(view)})`,
    `views([320, 390, 900, 1280])`, `LONG_CRUMB`: the title box's width at least `floorOf() - 0.5` (Instrument; in Refined,
    whose crumb is outside the heading, at least 60 px); the heading's `scrollWidth <= clientWidth + 1`. Where the title
    reads cut (`textCut`'s two reads, done in the page), one Tab from the element before it focuses the title's `BUTTON`,
    matching `:focus-visible`, at least that floor wide (C5); where it is not cut, the title is a `SPAN`. In Instrument at
    320, 390 and 900 the crumb is cut (`scrollWidth > clientWidth`, computed `text-overflow: ellipsis`) and its box's
    width is `capOf()` within 1 px (call 6047 point 2: under the no-container mutant it is 20 px wider at 320 and 390 and
    whole at 900); in Refined at every width and in Instrument at 1280 it is whole.
  - `a long project name beside a short title is cut at 900 and whole at 1280 (${named(view)})`, `views([900, 1280])`,
    `LONG_CRUMB_SHORT`: in Instrument at 900 the crumb is cut, its width `capOf()` within 1 px, and the title `ws-e` whole
    (by both checks, read in the page); at 1280, and in Refined at both, the crumb whole by both checks and its text the
    project (C1; the title floor wins at 900, call 6047 point 1).
  - `a project name that fits the row less the floor stays whole beside a short title at 900 (${named(view)})`,
    `views([900])`, `FITS_SHORT`: the crumb whole by both checks, its text the project; the title `ws-e` whole.
  - `a project name just under the trigger stays whole at 390, and just over it gives way (${named(view)})`, Instrument,
    both palettes, 390: `UNDER`'s crumb whole and the title at least `floorOf() - 0.5`; `OVER`'s crumb cut and its width
    `capOf()` within 1 px.
- [ ] **Step 2: Amend the ellipsis case** "no chip text is ellipsized …": in Instrument the header's allowed ellipsis
  boxes become `['chat-crumb', 'chat-title-text']`, in Refined `['chat-title-text']`; the per-text loop's `texts` list
  keeps `.chat-head .chat-crumb` and its own `scrollWidth > clientWidth` check, which keeps the crumb uncut for the
  fixture's names (C6); add the heading's own overflow read, `.chat-head .chat-title` `scrollWidth <= clientWidth + 1`
  (G10). The case's comment names why.
- [ ] **Step 3: Run; the new cases fail** on main in Instrument at 320, 390 and 900 (title 0 px, the heading overflowing,
  the long crumb whole; `OVER`'s crumb whole), and pass at 1280, in Refined, and for `FITS_SHORT` and `UNDER`'s crumb.
- [ ] **Step 4: Implement** the two rules and the comment.
- [ ] **Step 5: Run the session-header file whole** (the heights, the ellipsis case, the status-wrap case), the
  session-polish and role-fact files; all pass. Run `test/shape-census.test.ts` and `test/contrast*.test.ts`; if the crumb's
  rule forms or joins a census cluster, add or update its entry with the reason, and reword the title's entry ("the crumb
  … keep their width") to the floor.
- [ ] **Step 6: Mutants:** drop `max-width` (Instrument at 320, 390 and 900 red); `max-width: calc(100% - 5rem)`, a
  percentage of the heading (the `FITS_SHORT` case and `LONG_CRUMB_SHORT` at 1280 red: the heading is as wide as its
  content, so beside a short title the cap shrinks below the crumb, C1's point, recorded with its figures; `UNDER` sits
  beside a long title, which fills the row, so it does not tell the two apart); drop `container-type` (`cqi` then reads the
  small viewport: the width-equals-cap reads red at 320, 390 and the `OVER` case, and the long crumb is whole at 900); drop
  `text-overflow: ellipsis` (the crumb-cut read red).
- [ ] **Step 7: Commit** `fix(console): a long project name leaves the session title a floor (review 4838 G6, G10)`.

### Task 4: The proof gaps (G6's ring, G12b, G12c)

**Files:**
- Test: `pwa/browser/session-polish.browser.test.ts` (round-2 describe)

**Interfaces:**
- Consumes: Tasks 1 to 3.

- [ ] **Step 1: The ring** `the title's focus ring draws on all four sides inside its box, at 3:1 (${named(view)})`,
  `views([390, 1280])`, `SESSION` (a button): focus the title by keyboard (focus it, Shift+Tab, Tab; assert
  `:focus-visible`), read `outline-color` and the box; take a page screenshot clipped to the box plus 6 px; at each side's
  midpoint, 1 px inside the box edge, the pixel is within 60 (sum of absolute RGB differences) of the outline colour.
  The ground is the header's surface token, read as `.chat-head`'s computed `background-color`, and the outline colour's
  contrast against it is at least 3 (WCAG relative luminance, computed in the case). Before the focus, the same four pixels
  are not the outline colour (the control).
- [ ] **Step 2: The open title wraps without hyphens (G12b)** `an open title of one unbroken run wraps inside the
  header (${named(view)})`, `views([390])`: a fixture session `UNBROKEN` (workspace `ws-f`, name `ws-` and 90 `a`s);
  open it, expect more than one line (`Range.getClientRects` tops), `scrollWidth <= clientWidth`, and no sideways page
  scroll (C15).
- [ ] **Step 3: The badge while open (G12c)** `a coordinator's badge stays after the name while the title is open
  (${named(view)})`, `views([390, 1280])`: a fixture session `COORD` (`role: 'coordinator'`, a main checkout, its project
  130 characters, since its title is its project, C14); open the title; expect `.chat-title-role` drawn, its box inside the
  header's box (left, right, top, bottom), and its left edge at or after the name's box's left and its index in the heading
  right after the name's box: after the name's box, inside the header (the heading aligns on the baseline, so the badge
  sits on the open title's first line, which the case records and does not pin).
- [ ] **Step 4: Run; these pass on the tree** (they are pins), and record it.
- [ ] **Step 5: Mutants:** `outline-offset: 2px` on `.chat-title-text:focus-visible` (the ring reds at 1280, where the
  heading clips); `outline: none` (reds everywhere); drop `overflow-wrap: anywhere` (G12b reds); `.chat-title-role {
  display: none }` (G12c reds on drawn); `order: -1` on `.chat-title-role` (reds on its place).
- [ ] **Step 6: Commit** `test(console): the title's ring, its open wrap and a coordinator's badge, read in a browser (review 4838 G6, G12)`.

### Task 5: The task note, and the whole-tree guards

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/header-review-4838-carries.md`

- [ ] **Step 1: Write the note**: the measurement (each of G2 to G12: holds, where, the evidence, its class), the four
  tasks with the before and after figures (title box widths, the selection strings, the heading's scroll and client
  widths, the measured triggers at 320, 390, 900 and 1280 (call 6056 point 4), the ring's pixels and contrast), the red-first counts and the
  mutant table, G7 and G8 closed with their evidence by file and line at 7a330d6fd2 (call 6047 point 9: the session door
  hook, `pwa/src/inspector/sessionDoor.ts` line 23, `export function useSessionDoor`; the History section's two lines,
  `pwa/src/inspector/HistorySection.tsx` line 5, its import, and line 11, `useSessionDoor('open-history')`; the Inspector
  sections' two lines, `pwa/src/inspector/InspectorSections.tsx` line 12, the import of `HistorySection`, and line 26,
  `<HistorySection />`, a module only suites call; the card's PR section's removal in wave 232,
  `pwa/src/session/prCap.ts` lines 3 to 8), G9's corrections to the wave
  229 note's figures (16 to 20 under the flex mutant; the PR row's red-first count as the review read it), G11 unmeasured
  with the reason (WebKit's MiniBrowser lacks a system library on this box), G3's pin as Chromium's reading only, the
  typed label's jump on the swap (accepted), and the departure D-9876.
- [ ] **Step 2: Typecheck and the guards.** From `pwa/`: `ccrc test -- ./node_modules/.bin/tsc --noEmit`; the unit files
  touched; `test/shape-census.test.ts`, the contrast gate, `test/control-census.test.ts` and `test/markup-census.test.ts`
  (read only); the word censuses and the private-name scan over the tree. From `server/`: `ccrc test --
  ./node_modules/.bin/vitest run --maxWorkers=2 test/anchors.test.ts test/citations.test.ts` (call 6047 point 10).
- [ ] **Step 3: Commit** `docs(desktop-polish): wave 264 task note (review 4838 carries)`.

## Claims

Claimed before the first source edit, after re-reading the claims list: `pwa/src/lib/textCut.ts`,
`pwa/src/session/useTitleCut.ts`, `pwa/src/docs/DocsHead.tsx`, `pwa/src/docs/docsHeadWords.ts`, `pwa/src/session/sessionHeaderView.ts`,
`pwa/src/session/SessionHeader.tsx`, `pwa/src/session/chat.css`, `pwa/test/header.test.tsx`, `pwa/test/text-cut.test.ts`,
`pwa/test/coordinator-badge.test.tsx`, `pwa/browser/session-polish.browser.test.ts`,
`pwa/browser/session-header.browser.test.ts`, `pwa/browser/role-fact.browser.test.ts`, and `pwa/test/shape-census.test.ts`
only if it reds. The plan and the task note are held already (claim 11180). The control and markup censuses are another
run's (claim 11158) and are not edited.

## Deviations found

- **D-9876** — the session title keeps a floor of its row, and a long project name gives way below it. Wave 229 drew Instrument's crumb whole at every width
  (`.chat-title > *` never shrinks; D-5545's `.chat-crumb` rule), so a project name of 59 characters at 390 left the title
  0 px, focusable and drawn as nothing (review 4838 G6, F4). Now the title keeps a floor of its row: the crumb is whole
  wherever the title's row leaves the title at least 5rem less the separator and its gaps (62.98 px), and gives way, cut
  with an ellipsis at the row's width less 5rem, below that, in Instrument only (Refined's crumb has a line of its own).
  The trigger does not depend on the title's length. Measured on main 7a330d6fd2 with the rules injected, whole by both of
  the cut read's checks (the table under "Changes in the previous revision", re-measured at the go, call 6056 point 5):
  33 characters at 320 (row 300 px), 43 at 390 (row 370 px), 44 at 900 (the detail pane's
  row, 372 px) and 93 at 1280 (row 698 px). At 900 a 59-character project's crumb (389 px) is therefore cut beside any
  title, the title floor winning as call 6039 ruled (call 6047 point 1); on main the title there is 0 px. The build
  re-measured the four widths on its own tree and they match: 33 at 320, 43 at 390, 44 at 900 and 93 at 1280.
- **D-9895** — the session title is a toggle wherever the heading is cut, the title or Instrument's in-heading crumb. The
  final review's I-1 found that a crumb cut beside an uncut title (D-9876's ellipsis) had no way to be read whole: the
  title was a plain span, so there was no tap and no hover title, a regression against main, where the crumb was never
  cut. The coordinator ruled the cure in call 6140: `useTitleCut` reads `textCut` on the title and on the heading's own
  crumb (`.chat-title > .chat-crumb`, absent in Refined) and observes both boxes under the same rule (no read and no
  observer while open, one read and fresh observers on close), so a cut crumb makes the title the button, and opening it
  wraps the crumb whole. A title and a crumb that are both whole stay a plain span.
