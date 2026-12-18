# History timeline carries (reviews 4848 and 4861) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cure the four defects a person meets in the session's History sheet timeline (F14, F21, F23, F26), close
the four proof gaps (F16a, F17, F22, F25), and fix the wording items (F16b, F20, F24), each defect red on main first.

**Architecture:** CSS-only cures for the disagreement mark (a filled disc, a ring in its row's ground, a ring that
survives forced colours). The cut row under the title is cured by a fade of the timeline scroller's top edge, shown only
while the scroller is away from its top; `HistoryTab` keeps one boolean of presentational state for that and marks the
scroller with `data-scrolled`. The spoken word at rest gets its own entry in the words module. Tests: the timeline's
browser file (real Chrome over the production build) and the jsdom component file.

**Tech Stack:** React, CSS, vitest (jsdom and the browser config), playwright-core over Chromium.

**Spec:** the wave brief (desktop-polish wave 269, tickets `history-timeline-review-4848-carries` and
`history-timeline-review-4861-carries`) and its measurement, mailed as `measured` (figures restated in "Measured on
main" below), and the coordinator's rulings on it (call 6213): F14's fade allowed only while scrolled from the top,
none at rest, when everything fits or in forced colours, 12 px, from the sheet's own ground; F20 spoken only; F21 a
filled 7 px disc; F23 a custom property; F26 an outline in Canvas; F16b calls the shared formatter. The operator's
decision behind it: item 1270, the closing waves of
`docs/superpowers/programs/desktop-polish/closeout-carries.md`. Prior plans this keeps: wave 230's timeline and wave 262's
`docs/superpowers/plans/2026-12-16-history-timeline-line.md`.

## Global Constraints

- Keep what waves 230 and 262 settled: the one continuous line (`.htl::before`), the characters drawn at rest (402 on
  the browser fixture), the dots' tones, the gap's dashed stretch, the mark's ring, the contrast gate's pass and its
  uncovered count not rising (main 181), the sheet body's zero overflow, and the scroll padding.
- No new colour token, theme seed, font or package. The mark stays a 7 px disc in `--status-attention-text`.
- No new text drawn at rest. The one new spoken word is F20's: "observed and declared disagree".
- Every test and typecheck runs through `~/.local/bin/ccrc test -- <command>` from inside `pwa/`, vitest with
  `--maxWorkers=2`, in the foreground. Browser runs need a short temp root for Chrome's socket and the cached Chromium:
  `TMPDIR=$HOME/.cc-tmp/r269 CCRC_CHROME=$HOME/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome`.
- Scratch (red-first runs, mutants) lives in a clone under the session's temp root, never in the work tree. No picture
  is committed.
- Fixtures: made-up values only, neutral names (`lane-a`, `project-a`). Public repository: no private names, hosts,
  absolute paths or tracker ids in code, commits or notes.
- Existing files under `docs/superpowers/programs/` and `docs/superpowers/plans/` are not edited; corrections go in the
  new task note.

## Measured on main (c13fd26a6f)

16 views: Refined and Instrument, Phosphor and light, 390 and 1280, 1x and 2x.

| Item | Class | What a person meets today |
|---|---|---|
| F14 | defect | At open the scroller's top edge slices a row under the title: 17-18 of 44 px at 390, 17.5-20 of 32 at 1280, every view. Title to scroller 12 px. |
| F21 | defect | The mark's 3.5 px border computes as 3 px at 1x and 2x: a 1 CSS px hole at the 7 px disc's centre (one device px at 1x, 2x2 at 2x). |
| F23 | defect | On a hovered (1280) or pressed (390, 1280) disagreeing row the ring stays `--bg-sheet`: a halo 11-35 RGB units off the row's ground. |
| F26 | defect | Forced colours drop the box-shadow ring; mark and dot are both CanvasText and touch: a bump on the dot. |
| F16a | proof gap | `tone()` cannot tell an undefined token: both sides fall back to the inherited ink. |
| F16b | duplication | The jsdom exact-time case copies `exactWhen`'s formula; journal-words already pins the format literally. |
| F17 | proof gap | No jsdom check that opening takes the timeline's own scroller, and only it, to its end. |
| F22 | proof gap | Scroll padding asserted `>= 3` on the top only; the ring reaches 4 px; the foot's padding is not pinned. |
| F25 | proof gap | The fitting case's name says "the title in view" but asserts none; its summed `scrolled` is redundant. |
| F24 | wording | Stale "notch" and "one disagreement" in the stylesheet header, the browser header and one case comment. |
| F20 | wording | The at-rest spoken word is "disagrees". |
| F18, F19 | no longer reproduce | Wave 262's note already records 402 and why; the quoted "no second byte formatter" sentence is gone. Recorded in this wave's note. |

## Review Focus

1. A Tab into a row near the top while the fade shows: its focus ring must sit clear of the fade (scroll padding top is
   the fade plus the ring's reach, 16 px). Pinned in Task 2's browser case.
2. Scrolling back to the very top must remove the fade, so the first day heading is drawn whole. Pinned in Task 2 (jsdom
   and browser).
3. A row both focused and hovered: the ring follows the hover ground (the hover rule sets it); no new case, the hover
   read covers the variable.
4. Forced colours with a light and a dark system palette: the cure uses only `Canvas` and `CanvasText`, so either
   palette separates mark and dot. Task 1's case reads the emulated palette's own Canvas.
5. The line-column reads scroll the timeline step by step; with the fade, the top band of every scrolled step is faded by
   design and must not read as a break. Task 2 drops that band from each step (the steps overlap by 40 px, more than the
   band, so no row goes unread).

---

### Task 1: The disagreement mark: a solid disc, ringed in its row's ground, separate in forced colours (F21, F23, F26)

**Files:**
- Modify: `pwa/src/session/history-timeline.css` (the mark's rule, the hover and pressed rules, `.htl`, a new
  forced-colours block; the header comment's "notch" sentence, F24)
- Test: `pwa/browser/history-timeline.browser.test.ts` (one new case per mark view)

**Interfaces:**
- Produces: the custom property `--htl-ring` on `.htl` (default `var(--bg-sheet)`), set to `var(--bg-hover)` by
  `.htl .htl-head:hover` and to `var(--bg-pressed)` by `.htl .htl-head:active`; the mark's `box-shadow` reads it.

- [ ] **Step 1: Write the failing browser case**

`const MARK_VIEWS: AppView[] = [...VIEWS, ...[REFINED, INSTRUMENT].map((skin) => ({ skin, theme: PHOSPHOR, width: 390, scale: 2 }))];`
and, for each, `it(\`${named(view)}: the disagreement mark is a solid disc, ringed in its row's ground, and stays apart from its dot in forced colours\`)`, for each of the two marked rows (done, refused), scrolled to the centre with the pointer off the sheet:
- **solid (F21):** every device pixel within 1.5 CSS px of the mark's centre (centre = head rect + the `::after`'s
  `left`/`top` + half its width) has `distance(px, attention) <= 24`. Message: `the mark is a solid disc (no hole at its centre)`.
- **ring on its row's ground (F23):** at 1280 only, hover the swap row's control (60% across, mid-height), wait 250 ms;
  then at every view press it with the existing `press` helper. In each state read the pixel 0.75 CSS px right of the
  mark's right edge at its vertical centre and `nearest(px, { sheet, row })` where `row` is `--bg-hover` or
  `--bg-pressed`; expect `'row'`. Precondition: `distance(sheet, row) >= 6`. Messages: `the mark's ring takes the
  hovered row's ground`, `the mark's ring takes the pressed row's ground`.
- **forced colours (F26):** `page.emulateMedia({ forcedColors: 'active' })`, wait 200 ms; read `Canvas` and `CanvasText`
  off a probe in `.htl` (`color: Canvas` / `color: CanvasText`); for each mark, the pixel halfway between the mark's
  centre and its dot's centre has `nearest(px, { canvas, ink }) === 'canvas'`; message `in forced colours the mark
  stays apart from its dot`. The mark's centre has `nearest(...) === 'ink'`; message `in forced colours the mark is
  drawn`. Reset with `forcedColors: 'none'`.

- [ ] **Step 2: Run it on main's stylesheet to see it red**

Run (from `pwa/`): `TMPDIR=$HOME/.cc-tmp/r269 CCRC_CHROME=… ~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 --config vitest.browser.config.ts browser/history-timeline.browser.test.ts -t "the disagreement mark is a solid disc"`
Expected: FAIL in all six views on "no hole at its centre", "takes the pressed row's ground" (and "hovered" at 1280),
and "stays apart from its dot". Record each view's messages for the note.

- [ ] **Step 3: Implement in `history-timeline.css`**

- The mark's rule: add `background: currentColor` (fills whatever the border rounds to); `box-shadow: 0 0 0 1.5px var(--htl-ring)`.
- `.htl`: declare `--htl-ring: var(--bg-sheet)`.
- In `@media (hover: hover)` `.htl .htl-head:hover` add `--htl-ring: var(--bg-hover)`; `.htl .htl-head:active` add
  `--htl-ring: var(--bg-pressed)`.
- `@media (forced-colors: active)`: the mark's selector gets `outline: 1.5px solid Canvas` (call 6213, the fleet
  stylesheet's forced-colours precedent: an outline survives where the box-shadow is dropped). If the case reads a hole
  at the mark's centre in forced colours (its `background: currentColor` forced to Canvas), add `background: CanvasText`
  in the same block; `forced-color-adjust: none` is not used.
- Rewrite the header comment's sentence "A disagreement is marked at rest by a notch in the attention tone at the dot's
  corner" to describe the disc and its ring (F24); add one comment line on the ring's ground and on forced colours.

- [ ] **Step 4: Run the new case, then the whole browser file**

Expected: the new case PASSES in all six views; the whole file passes (existing ring assertion "the mark's ring is drawn
in the sheet's ground" still holds at rest).

- [ ] **Step 5: Commit** — `fix(pwa): the History timeline's disagreement mark is a solid disc, ringed in its row's ground, apart from its dot in forced colours`

### Task 2: The cut row under the title fades into the edge (F14), with the jsdom scroll check (F17) and the padding read (F22)

**Files:**
- Modify: `pwa/src/session/HistoryTab.tsx` (state, scroller attribute and handler; its header comment)
- Modify: `pwa/src/session/history-timeline.css` (`.htl-scroll` scroll padding, the fade rule; the header comment's
  scroller paragraph)
- Test: `pwa/test/history-tab.test.tsx` (one new case), `pwa/browser/history-timeline.browser.test.ts` (one new case,
  `lineColumn`'s band, the scroll case's padding assertions)

**Interfaces:**
- Produces: `.htl-scroll` carries `data-scrolled="true"` while its `scrollTop > 0`, and no attribute otherwise.
  `FADE_PX = 12` (the fade's height, `--sp-3`) and `RING_REACH = 4` in the browser file.

- [ ] **Step 1: Write the failing jsdom case (F17, and the fade's marker)**

`it('opens with the timeline, and only it, at its end, and marks it scrolled until it is back at the top')`: before
render, replace `Element.prototype`'s `scrollTop` (a get/set pair backed by a `WeakMap`, recording each write's element
class) and `scrollHeight` (640 for `.htl-scroll`, else 0); restore both descriptors in `finally`. Stub two events and
render the tab. Expect: the writes are exactly `[['htl-scroll', 640]]`; `.htl-scroll` has `data-scrolled="true"`.
Then set its `scrollTop = 0` and `fireEvent.scroll(scroller)`: the attribute is gone.
Run: `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/history-tab.test.tsx` — Expected:
FAIL on the attribute (main has none). The scroll write passes on main (F17 is a gap, not a defect).

- [ ] **Step 2: Write the failing browser case (F14)**

For each of `VIEWS`: `it(\`${named(view)}: a row passing under the title fades into the timeline's edge, never sliced\`)`:
- At open: precondition `scrollTop > 0` and at least one row (`.htl-day` or a control) straddles the scroller's clip top
  (the padding box top, `rect.top + clientTop`), message `a row is cut at the top edge at open (the fixture still
  exercises it)`.
- Screenshot the scroller's full width, the 2 CSS px just under its clip top; every device pixel's distance to the
  sheet's ground is `<= 12`. Message: `a row cut at the top edge fades into it (nothing drawn at full ink on the edge)`.
- `getComputedStyle(scroller).maskImage !== 'none'`; scroll to 0 and wait two frames: `maskImage === 'none'` and no
  `data-scrolled`. Messages: `the timeline's top edge fades while scrolled`, `at its top the timeline does not fade`.
- Forced colours (call 6213: the edge is plain there): scroll back to the end, `emulateMedia({ forcedColors: 'active' })`,
  `maskImage === 'none'` with `data-scrolled` still set. Message: `in forced colours the timeline's edge does not fade`.
- The fitting case (Task 3 touches it too) also asserts `maskImage === 'none'`: `when everything fits nothing fades`.

- [ ] **Step 3: Strengthen the scroll case's padding read (F22)**

In "opens scrolled to the newest event…": read all four `scroll-padding-*` sides and `padding-bottom`; expect top `>=
FADE_PX + RING_REACH` (message `a row brought in at the top is clear of the fade and its ring`), right, bottom and left
`>= RING_REACH` (`… a focus ring of room on every side`), and `padding-bottom >= RING_REACH` (`the timeline's foot keeps
a ring's room`). `RING_REACH` is read, not assumed: focus the first control with `el.focus({ focusVisible: true })` and
sum `outlineWidth + outlineOffset` (4 today, base.css); assert that read `=== 4` once so a change of the shared ring shows.

- [ ] **Step 4: Teach `lineColumn` the fade band**

In each scroll step with `scrollTop > 0`, start the read at `clientTop + FADE_PX` (rounded up to an even CSS px) instead
of `clientTop`. Comment: the band is faded by design; steps overlap by 40 px, so every row in it was read unfaded by the
step before.

- [ ] **Step 5: Run both new cases on main's component and stylesheet to see them red**

Expected: jsdom red on the attribute; browser red in all four views on "fades into it" and "fades while scrolled".

- [ ] **Step 6: Implement**

- `HistoryTab.tsx`: `const [scrolled, setScrolled] = useState(false)`; in the existing layout effect, after the scroll
  write, `setScrolled(el.scrollTop > 0)`; the scroller gets `data-scrolled={scrolled ? 'true' : undefined}` and
  `onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}`. Header comment: one sentence on the fade.
- `history-timeline.css`: `.htl-scroll { scroll-padding: calc(var(--sp-3) + var(--sp-1)) var(--sp-1) var(--sp-1); }`
  and `.htl-scroll[data-scrolled='true'] { mask-image: linear-gradient(to bottom, transparent, black var(--sp-3)); }`,
  and in `@media (forced-colors: active)` the same selector gets `mask-image: none`. The mask's stops are alpha only (no
  colour reaches the screen): the band shows the sheet's own ground behind the scroller, with no new token or theme
  value. Rewrite the header's scroller paragraph to say so.
- **How the contrast gate reads the band.** The gate (`pwa/design/contrast-check.mjs`) measures each rule's declared
  ink against its recovered ground; a mask declares no colour, so it adds no pair and no uncovered rule, and every pair
  it measured before is unchanged. Inside the 12 px band, text is deliberately faded toward the ground as it leaves
  view, as a row half under the edge is clipped today; no row is meant to be read there: a row reached by Tab is
  scrolled in 16 px below the edge, under the band, and every row reads at full contrast once out of it. Task 4 records
  the gate's ALL PASS and its uncovered count (main 181) at the tip.

- [ ] **Step 7: Run the jsdom file, the whole browser file, and the focus case alone**

Expected: all pass; the focus case's "first row" ring is whole (it is reached by Tab and scrolled in with 16 px of
padding). If any line-column case reads a break inside the top band, Step 4's band is wrong; never loosen `SEAM_T`.

- [ ] **Step 8: Commit** — `fix(pwa): a History row passing under the sheet's title fades into the timeline's edge`

### Task 3: Words and test strength (F20, F16a, F16b, F25, F24)

**Files:**
- Modify: `pwa/src/session/journalWords.ts` (`HISTORY_WORDS.saidDisagrees`)
- Modify: `pwa/src/session/HistoryTab.tsx` (the at-rest sr-only span reads it)
- Test: `pwa/test/history-tab.test.tsx`, `pwa/test/journal-words.test.ts`, `pwa/browser/history-timeline.browser.test.ts`

**Interfaces:**
- Produces: `HISTORY_WORDS.saidDisagrees: 'observed and declared disagree'`. `CORROBORATION_WORD.disagrees` stays
  "disagrees" (the opened chip).

- [ ] **Step 1: Failing tests (F20)**

jsdom "marks a disagreement at rest…": the spoken text is `'observed and declared disagree'`, and the opened chip still
reads `'disagrees'`. journal-words: `expect(HISTORY_WORDS.saidDisagrees).toBe('observed and declared disagree')`. Run:
both red on main.

- [ ] **Step 2: Implement** the entry and use it in `Row`'s sr-only span. Run: green.

- [ ] **Step 3: F16a, F16b, F25, F24 in the test files**

- `tone()` (browser): before reading, assert the token is defined in the timeline:
  `getComputedStyle(htl).getPropertyValue(t).trim() !== ''`, failing with `${t} is defined in the timeline`.
- jsdom exact-time case: drop the `stamp` copy; expect `exactWhen(T0)` and `exactWhen(T0 + 60_000)` (journal-words
  pins the literal format).
- The fitting case: assert the title is in view (`checkVisibility()`, height > 0, within the sheet body), message
  `the sheet's title is in view when everything fits`; drop `scrolled` from its `toEqual`. Use `checkVisibility()` in
  the scroll case's title read too.
- Browser header: two disagreements (a done row and a refused one), the mark a disc; the case comment "draws a notch"
  becomes "draws a disc … on each disagreeing row".

- [ ] **Step 4: Run** the jsdom file, journal-words and the whole browser file: green. **Commit** —
  `test(pwa): the History timeline's spoken disagreement says what disagrees; tone, title and stamp checks tightened`

### Task 4: Mutants, gates and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/history-timeline-carries.md`

- [ ] **Step 1: Mutants**, on a scratch clone of the tip under the session's temp root, one exact replacement at a
time, each run against the cases it can reach, the unmutated clone green first. Each must turn its named case red:

| Mutant | Replacement | Expected kill |
|---|---|---|
| M58 | drop the mark's `background: currentColor` | no hole at its centre (1x and 2x) |
| M59 | drop `--htl-ring: var(--bg-hover)` | the mark's ring takes the hovered row's ground |
| M60 | drop `--htl-ring: var(--bg-pressed)` | … the pressed row's ground |
| M61 | drop the forced-colours block | in forced colours the mark stays apart from its dot |
| M62 | drop the `[data-scrolled='true']` fade rule | fades into it; fades while scrolled |
| M63 | the fade rule's selector without `[data-scrolled='true']` | at its top the timeline does not fade |
| M64 | `onScroll` handler removed | jsdom: the attribute is gone after scrolling to the top |
| M65 | the layout effect's `setScrolled` removed | jsdom: `data-scrolled="true"` at open |
| M66 | the layout effect's write `el.scrollTop = 0` | jsdom: writes are `[['htl-scroll', 640]]` |
| M67 | `scroll-padding: var(--sp-1)` (the old value) | clear of the fade and its ring |
| M68 | `scroll-padding: … var(--sp-1) 0 var(--sp-1)` (bottom 0) | a focus ring of room on every side |
| M69 | `.htl-scroll` `padding: var(--sp-1) var(--sp-1) 0` | the timeline's foot keeps a ring's room |
| M70 | `.htl { --ink-secondary: initial }` appended | `--ink-secondary is defined in the timeline` (survives on main: "Declared is in the secondary ink" passes) |
| M71 | the sheet's title `visibility: hidden` (`.sheet-panel h2`) | the title is in view when everything fits |
| M72 | `saidDisagrees` back to `'disagrees'` | jsdom and journal-words spoken word |
| M73 | drop the forced-colours `mask-image: none` | in forced colours the timeline's edge does not fade |

Mutant numbers are labels inside this wave's note, continuing wave 262's M57; they are not D-numbers.

- [ ] **Step 2: Gates**: contrast gate (`node design/contrast-check.mjs` in `ui/`: ALL PASS, uncovered not above 181);
pwa `tsc --noEmit`; each alone: `history-tab`, `journal-words`, `contrast`, `role-census`, `control-census`,
`hover-states`, `focus-ring`, `css-vars`, `motion-reduced`, `sheet-ring-room`, `tap-targets`, `base-defaults`; the whole
browser file with `CCRC_SHOTS=<temp root dir>` (characters at rest still 402; pictures kept in the temp root). A load
flake is re-run alone before it is called a break.

- [ ] **Step 3: The task note**: in short; what changed (file table); measured before and after per item (the table
above, and the tip's figures); red first per view; the mutant table with measured kills; the gates; F18 and F19
corrections (wave 230's note row "401" is superseded by wave 262's 402; the attach-image hook's MB formatter stands for
its refusal message); limits (the fade is top only: a row cut at the foot after scrolling up is not faded; the fade
follows a scroll event, so it appears on the frame after a scroll starts); deviations as `D-TBD-<slug>` with reasons.
Commit: `docs(desktop-polish): wave 269's task note, the History timeline carries`.

## Deviations found

Each number was issued by the allocator for this wave's run. The task note holds the full account of each.

- **D-9916** (fade-edge-bound): Task 2's edge bound (every device pixel in the 2 px under the clip top within 12 of the
  sheet's ground) cannot pass with the plan's own 12 px linear mask, whose first 2 px pass up to a sixth of the ink. The
  CSS is as planned; the case compares each device row's faded peak with the same pixels unfaded (mask forced off),
  within the mask's alpha share plus 12. That edge read catches an absent fade, a stop up to about 6 px and a shifted
  fade, not the 12 px length (an 8 px stop passed it in three views of four, a 10 px stop in all four). The separate
  stop assertion carries the length; the mask's size, position, origin, repeat and composite are a recorded proof gap
  (fix round 1, F2, accepted with no new bound).
- **D-9917** (mark-fill-not-background): Task 1's fill, `background: currentColor` (and `CanvasText` in forced colours),
  turned the contrast gate red and dropped main's 12 measured mark rows. The fill is an inset box-shadow layer with the
  border at 0, and in forced colours, where shadows are dropped, a 4 px border closes the disc. So in forced colours the
  mark is an 8 px disc, departing from the Global Constraint that it stays a 7 px disc: a border is the one fill forced
  colours keep, and its width rounds to whole pixels, so 3.5 px left a hole (fix round 1, F5).
- **D-9918** (m66-form): Task 4's M66 ("the layout effect's write `el.scrollTop = 0`") was run as an added second write of
  0 after the opening scroll; no reason was recorded, and the wording reads both ways. The plan's form, the write to the
  end replaced by a write of 0, was measured in fix round 1: killed by the same assertion as the form run (F6).
