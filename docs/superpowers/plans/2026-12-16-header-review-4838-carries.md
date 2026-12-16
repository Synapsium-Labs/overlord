# The session header's review 4838 carries (desktop polish wave 264) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the header items of review 4838 (G2 to G12) that still hold on main: the uncut title stops being a toggle,
the title's text can be selected, a long project name can no longer squeeze the title to nothing, and the proof gaps get
cases that can fail.

**Architecture:** `HeaderTitleText` (`pwa/src/session/SessionHeader.tsx`) draws the native button only while the title
is cut, open or focused, and a plain box otherwise; whether it is cut is measured in the browser by a small hook of its
own. The stylesheet lets the title's text be selected and caps Instrument's crumb inside the heading so the title keeps
a width. Each change is proved red first in a real Chrome (the repo's browser leg) and, where jsdom can hold it, in the
header unit file.

**Tech Stack:** React 19, TypeScript, CSS; vitest (jsdom) and the browser leg (`vitest.browser.config.ts`, playwright-core
over the production build).

**Spec:** the measurement mailed to the coordinator for run 6198 (`measured`, 2026-12-16), which re-measured review
4838's findings on main 7a330d6fd2; the wave 229 task note
`docs/superpowers/programs/desktop-polish/visual-polish-round-2-header.md` (sections 1, 2 and 7) and the wave 231 note
`docs/superpowers/programs/desktop-polish/card-trim-tasks-worktrees.md` (carry G4) say what is settled.

## Global Constraints

- Keep what waves 229 and 231 settled: the title's toggle where it is cut (a native `<button type="button">` with
  `aria-expanded`, class `chat-title-text`), the header's height at each width (the session-header file's
  `HEAD_1280_PX` 65.5 and `HEAD_900_PX` 84, and the session-polish height figures), the doors row, G4's coarse-pointer hit
  area (padding and negative margin, `overflow: clip visible` on the heading), and the contrast gate's pass.
- The title stays one line, cut with an ellipsis, while closed; the hover `title` stays on the title's box while it is cut.
- No new token, theme seed, font, keyframe, animation or transition; no package or lockfile change.
- Fixtures use made-up values and neutral names only (`project-a`, `lane-a`, `ws-a`).
- Every test and typecheck runs through `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the
  foreground; the browser leg with `CCRC_CHROME` set to a Chrome or Chromium binary.
- Do not edit `pwa/test/control-census.test.ts` or `pwa/test/markup-census.test.ts` (another run holds them): the title
  stays a `<button>` with the same class in the same file, so its census entry stands. If either census reds, stop and
  report it; do not edit it.
- No picture is committed. A comment that cites code cites it by anchor or symbol, never by line.

## Review Focus

- A title that becomes cut after it is drawn (a rename typing in through `TypedLabel`, a narrower window): it must turn
  into the button without a reload. Task 1 pins the resize and the late text.
- A keyboard user whose focus sits on the title when the window widens: focus must not fall to the page. Task 1 keeps the
  button while it has focus.
- A drag that ends inside the cut title must select, not toggle; a plain click must still toggle. Task 2 pins both.
- A long project name in Refined: its crumb is on a line of its own and must stay whole and uncut. Task 3 reads Refined
  beside Instrument.
- A coordinator's badge while the title is open: it must stay on screen, after the name. Task 4 pins it.

---

### Task 1: The title is a toggle only where it is cut (G2, G3's pin, G12a)

**Files:**
- Create: `pwa/src/session/useTitleCut.ts`
- Modify: `pwa/src/session/SessionHeader.tsx` (`HeaderTitleText` and its doc comment)
- Test: `pwa/test/header.test.tsx`, `pwa/browser/session-polish.browser.test.ts` (the describe "round 2, the session
  header: one line of title, and no PR door")

**Interfaces:**
- Produces: `useTitleCut(el: HTMLElement | null, text: string): boolean` in `useTitleCut.ts`: true while `el`'s
  `scrollWidth` exceeds its `clientWidth`. Measured in a layout effect when `el` or `text` changes, again on a
  `ResizeObserver` callback for `el` and for `el.parentElement` (the heading), and on a `MutationObserver` over `el`'s
  subtree (`childList`, `characterData`, `subtree`), so a `TypedLabel` that types in re-measures. Returns false while
  `el` is null. Observers are disconnected on cleanup.
- Produces: `HeaderTitleText` keeps one piece of state per concern: `wholeFor` (as now), the element (a callback ref
  into state, since the element changes between span and button), and `focused` (set by `onFocus`, cleared by
  `onBlur`). `const toggle = whole || cut || focused`. While `toggle`: the existing `<button type="button"
  className="chat-title-text" title={view.title} aria-expanded={whole} onClick=…>`. Otherwise:
  `<span className="chat-title-text">{name}</span>`, with no `title`, no `aria-expanded`, no tab stop. The badge after it
  is unchanged.

- [ ] **Step 1: Write the failing unit cases** in `header.test.tsx`, beside "the title is a button …":
  - `it('an uncut title is plain text: no button, no tab stop, no aria-expanded, no hover title')`: render a workspace
    session with jsdom's widths (0 and 0: not cut). Expect `within(h1).queryByRole('button')` null, the
    `.chat-title-text` element's `tagName` `'SPAN'`, no `aria-expanded`, no `title`, no `tabindex`, and the heading's
    name still holds the title once (the existing names/descriptions read).
  - Amend "the title is a button …": stub the title box as cut for the case (`Object.defineProperty` on
    `HTMLElement.prototype` for `scrollWidth` 400 and `clientWidth` 100 when `this.classList.contains('chat-title-text')`,
    restored in a `finally`), and add `expect(toggle, 'whole after the third tap').toHaveAttribute('aria-expanded',
    'true')` between the third `fireEvent.click(toggle)` and the `rerender` (G12a).
  - `it('an open title stays a button when it no longer measures cut')`: cut stub, click, then switch the stub to not
    cut and fire the `ResizeObserver` (or re-render): the button is still there with `aria-expanded="true"`.
- [ ] **Step 2: Run it and see it fail.** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2
  test/header.test.tsx`. Expected: the uncut case fails (a `BUTTON` today).
- [ ] **Step 3: Write the failing browser cases** in session-polish's round-2 describe, at 390 and 1280 in both skins
  and both palettes (`views([390, 1280])`):
  - `the uncut title is plain text and no stop on the way to the doors (${named(view)})`: open `NO_PR` (`ws-b`, short).
    Expect `.chat-head .chat-title-text` tag `SPAN`, no `aria-expanded`, and that Tab from the Back door (or from the
    page's start at 1280, where `.chat-back` may be absent: focus `document.body`, then Tab until a `.chat-head`
    element has focus) never puts focus on `.chat-title-text`.
  - In the existing "the long title is one line, cut …" case, add the button's accessible description read through the
    browser's own tree: `const cdp = await ctx.newCDPSession(page)`, `DOM.getDocument`, `DOM.querySelector` for
    `.chat-head .chat-title-text`, `Accessibility.getPartialAXTree({ nodeId, fetchRelatives: false })`; expect the
    node's `name.value` to be `TITLE` and its `description` absent or empty (G3).
  - `a title that comes to be cut becomes the toggle (${named(view)})`, Refined and Instrument, phosphor, at 1280: open
    `NO_PR`; (i) set the title's text to a long run in the page (as the status-wrap case in the session-header file
    does, through the name's first text node) and expect the button within 5 s (`expect.poll`), `aria-expanded="false"`;
    (ii) in a fresh page, narrow the viewport with `page.setViewportSize` until the plain title measures cut (a title of
    about 40 characters, set the same way, at 1280, then the viewport at 900) and expect the button the same way.
- [ ] **Step 4: Run them and see them fail.** `CCRC_CHROME=<chrome> ccrc test -- ./node_modules/.bin/vitest run
  --maxWorkers=2 --config vitest.browser.config.ts browser/session-polish.browser.test.ts`. Expected: the uncut case and
  the two late-cut cases fail; the description read passes already (it is a pin; its mutant is in step 7).
- [ ] **Step 5: Implement** `useTitleCut` and the `HeaderTitleText` change as the Interfaces say. Rewrite the doc
  comment's "THE WHOLE TITLE ON A TAP" paragraph to say the box is a button only while the title is cut, open or
  focused (focused, so a widening window never drops a keyboard user's focus), and plain text otherwise.
- [ ] **Step 6: Run the unit file and the browser file;** both pass. Also run the session-header browser file (its
  status-wrap case reads the title's first text node) and `test/coordinator-badge.test.tsx`.
- [ ] **Step 7: Mutants** (each on the tree, restored after, results into the task note): (a) `const toggle = true`
  turns the uncut unit and browser cases red; (b) `useTitleCut` with no `MutationObserver` turns the late-cut case red
  (if it does not, the case is not reading what it claims: fix the case); (c) no `ResizeObserver` on the heading turns
  the narrowing case red; (d) `aria-description={view.title}` on the button turns the G3 description pin red.
- [ ] **Step 8: Commit** `fix(console): the session title is a toggle only where it is cut (review 4838 G2)`.

### Task 2: The title's text can be selected (G5)

**Files:**
- Modify: `pwa/src/session/chat.css` (the `.chat-title-text` rule), `pwa/src/session/SessionHeader.tsx` (the button's
  `onClick`)
- Test: `pwa/test/header.test.tsx`, `pwa/browser/session-polish.browser.test.ts`

**Interfaces:**
- Consumes: Task 1's `HeaderTitleText` (the button exists only while cut, open or focused).
- Produces: `.chat-title-text { … user-select: text; -webkit-user-select: text; }`. The button's `onClick(e)` returns
  without toggling when `e.detail > 1`, or when `getSelection()` is not collapsed and its `anchorNode` or `focusNode`
  is inside the button.

- [ ] **Step 1: Unit case** `it('a click that ends a selection inside the title does not toggle it')`: cut stub, make a
  `Range` over the button's text, `getSelection().addRange(range)`, `fireEvent.click(toggle)`: `aria-expanded` stays
  `'false'`; clear the selection and click: `'true'`. And `fireEvent.click(toggle, { detail: 2 })` does not toggle.
- [ ] **Step 2: Browser case** in the round-2 describe, `views([390, 1280])`:
  `a drag across the title selects its text and does not open it (${named(view)})`: for `SESSION` (cut) and `NO_PR`
  (plain), drag with the mouse from 2 px inside the title box's start to 2 px inside its end at its vertical middle
  (`page.mouse.move/down/move(steps 8)/up`); expect `getSelection().toString()` non-empty and a prefix of the title, and
  for `SESSION` `aria-expanded` still `'false'`. Then a plain click on `SESSION`'s title still opens it.
- [ ] **Step 3: Run both; they fail** (the selection is `""`, and the drag opens the title).
- [ ] **Step 4: Implement** the rule and the guard. Say in the chat.css comment above the rule why (a button's text is
  not selectable in Chromium without it; the name shows only here for a named session).
- [ ] **Step 5: Run both files; pass.** Run `test/shape-census.test.ts` too: if the title's rule joining
  `user-select` moves it out of its census cluster, update that entry's key and reason in the same commit.
- [ ] **Step 6: Mutants:** drop `user-select: text` (the drag case reds on its selection); drop the selection guard
  (the drag case reds on `aria-expanded`); drop the `detail` guard (the unit case reds).
- [ ] **Step 7: Commit** `fix(console): the session title's text can be selected, and a drag does not open it (review 4838 G5)`.

### Task 3: A long project name never squeezes the title away (G6's F4 half, G10)

**Files:**
- Modify: `pwa/src/session/chat.css` (a new rule after `.chat-title > .chat-title-text`), the chat.css comment
  "ONE LINE, CUT" (the crumb is drawn whole up to its cap)
- Test: `pwa/browser/session-header.browser.test.ts`

**Interfaces:**
- Produces: `.chat-title > .chat-crumb { max-width: 60%; overflow: hidden; text-overflow: ellipsis; }` (Instrument's
  crumb, inside the heading; Refined's crumb is outside it and is untouched). It outranks the later
  `.chat-crumb { overflow: visible; text-overflow: clip; }` by specificity.

- [ ] **Step 1: Browser case** in the session-header file, a new describe, `views([320, 390, 1280])`:
  `a long project name leaves the title a width, cut, and nothing overflows the heading (${named(view)})`, with a new
  fixture session `LONG_CRUMB` (project `project-a-with-a-very-long-project-name-that-fills-the-line`, workspace `ws-c`,
  name `ws-c-a-branch-title`; add the project to the fixture's `/api/projects`). Expect: the title box's width at least
  40 px; the heading's `scrollWidth <= clientWidth + 1`; one Tab from the element before the title focuses it and it
  matches `:focus-visible` with a width of at least 40 px. In Instrument at 320 and 390 also expect the crumb cut
  (`scrollWidth > clientWidth`, computed `text-overflow: ellipsis`); in Refined at every width, and in Instrument at
  1280, expect the crumb not cut.
- [ ] **Step 2: Amend the ellipsis case** "no chip text is ellipsized …": the allowed list of the header's ellipsis
  boxes becomes `['chat-crumb', 'chat-title-text']` in Instrument and `['chat-title-text']` in Refined (the crumb's own
  `scrollWidth > clientWidth` check, already in `texts`, keeps it uncut for the fixture's names), and add the heading's
  own overflow read: `.chat-head .chat-title` `scrollWidth <= clientWidth + 1` (G10). Name the reason in the case's
  comment.
- [ ] **Step 3: Run; the new case fails** in Instrument at 320 and 390 (title 0 px, heading overflowing).
- [ ] **Step 4: Implement** the rule and the comment.
- [ ] **Step 5: Run the session-header file whole** (the heights, the ellipsis case, the status-wrap case) and the
  session-polish file; both pass. Run `test/shape-census.test.ts` and `test/contrast*.test.ts`; if the crumb's rule
  forms or joins a census cluster, add or update its entry with the reason.
- [ ] **Step 6: Mutants:** drop `max-width` (the new case reds in Instrument at 320 and 390); `max-width: 100%` (reds the
  same); drop `text-overflow: ellipsis` (the crumb-cut read reds).
- [ ] **Step 7: Commit** `fix(console): a long project name leaves the session title a width (review 4838 G6, G10)`.

### Task 4: The proof gaps (G6's ring, G12b, G12c)

**Files:**
- Test: `pwa/browser/session-polish.browser.test.ts` (round-2 describe)

**Interfaces:**
- Consumes: Tasks 1 to 3.

- [ ] **Step 1: The ring** `the title's focus ring draws on all four sides inside its box, at 3:1 (${named(view)})`,
  `views([390, 1280])`, `SESSION`: focus the title by keyboard (focus it, Shift+Tab, Tab; assert `:focus-visible`),
  read `outline-color` and the box; take a page screenshot clipped to the box plus 6 px; at each side's midpoint, 1 px
  inside the box edge, the pixel is within 60 (sum of absolute RGB differences) of the outline colour; and the contrast
  of the outline colour against the pixel 4 px outside the box at the same point (the header's ground) is at least 3.
  Compute relative luminance in the case (WCAG formula). Before the focus, the same four pixels are not the outline
  colour (the control).
- [ ] **Step 2: The open title wraps without hyphens (G12b)** `an open title of one unbroken run wraps inside the
  header (${named(view)})`, `views([390])`: replace the name's text node with `ws-` plus 90 `a`s (no hyphen after the
  first), open it, expect more than one line (`Range.getClientRects` tops), `scrollWidth <= clientWidth`, and no
  sideways page scroll.
- [ ] **Step 3: The badge while open (G12c)** `a coordinator's badge stays after the name while the title is open
  (${named(view)})`, `views([390, 1280])`: a new fixture session `COORD` (`role: 'coordinator'`, a long name), open the
  title; expect `.chat-title-role` drawn, inside the header's box (left, right, top, bottom), its left edge at or after
  the left of the title's last line box, and its top within the last line's top and bottom.
- [ ] **Step 4: Run; these pass on the tree** (they are pins), and record it.
- [ ] **Step 5: Mutants:** `outline-offset: 2px` on `.chat-title-text:focus-visible` (the ring reds at 1280, where the
  heading clips); `outline: none` (reds everywhere); drop `overflow-wrap: anywhere` (G12b reds); `.chat-title-role {
  display: none }`… (G12c reds on drawn); `flex-basis: 100%` on `.chat-title-role` (reds on its place).
- [ ] **Step 6: Commit** `test(console): the title's ring, its open wrap and a coordinator's badge, read in a browser (review 4838 G6, G12)`.

### Task 5: The task note, and the whole-tree guards

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/header-review-4838-carries.md`

- [ ] **Step 1: Write the note**: the measurement (each of G2 to G12: holds, where, the evidence, its class), the four
  tasks with the before and after figures (title box widths, the selection strings, the heading's scroll and client
  widths, the ring's pixels and contrast), the red-first counts and the mutant table, G7 and G8 closed with their
  evidence, G9's corrections to the wave 229 note's figures (16 to 20 under the flex mutant; the PR row's red-first
  count as the review read it), G11 unmeasured with the reason, and one departure: `D-TBD-crumb-cap` (wave 229 chose a
  crumb that is never cut; it is now cut past 60% of the heading, in Instrument, so the title keeps a width).
- [ ] **Step 2: Typecheck and the guards.** From `pwa/`: `ccrc test -- npx tsc --noEmit`; the unit files touched;
  `test/shape-census.test.ts`, the contrast gate, `test/control-census.test.ts` and `test/markup-census.test.ts` (read
  only); the word censuses and the private-name scan over the tree; `server/`'s `test/anchors.test.ts` and
  `test/citations.test.ts`.
- [ ] **Step 3: Commit** `docs(desktop-polish): wave 264 task note (review 4838 carries)`.
