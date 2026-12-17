# The History timeline's line, drawn once (desktop polish wave 262) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The History sheet's timeline draws one unbroken line down the left, and the browser cases that hold the sheet
catch the three test-strength gaps carried from review 4817 (ticket `history-timeline-review-4817-carries`).

**Architecture:** Today every row draws its own stretch of the line (`.htl-event::before`, `.htl-gap::before`), so the
line stops at each day heading, under each opened panel's margin and under a hovered or pressed row, and seams faintly
between rows at 1x. The cure draws the line once, as the timeline list's own `::before`, painted above a row's ground
and below its dot; the gap row keeps its dashed stretch by drawing the dashes over a mask of the row's ground. Stylesheet
only: no component, word, token or markup change.

**Tech Stack:** CSS in `pwa/src/session/history-timeline.css`; the real-browser leg (vitest + playwright-core over the
production build) in `pwa/browser/history-timeline.browser.test.ts`.

**Spec:** the brief of run 6193 (wave 262) and the carry's row in `docs/superpowers/programs/desktop-polish/closeout-carries.md`
("history timeline", `history-timeline-review-4817-carries`); wave 230's design is section 2.8 of
`docs/superpowers/specs/2026-11-29-session-overview-card-design.md`, and its task note
`docs/superpowers/programs/desktop-polish/history-timeline.md` (sections 1, 3 and 5) records what is settled.

## What was measured (main 384beac8d5, mail 65114)

A scratch browser case (temp root, never committed) read the line two ways, each row's `::before` box and the real
pixels down the line's column scrolled through the whole timeline, in 24 views (Refined and Instrument, Phosphor and
light, 390 and 1280 px, device scale 1, 1.5 and 2), each closed and with three rows opened, plus a hovered row at 1280.

| Break | Size | Where |
|---|---|---|
| Between days (the day heading) | 34 px Refined, 32.5 px Instrument; 34/51/68 device px at 1x/1.5x/2x | every view |
| Under an opened event or gap (the panel's bottom margin collapses out of the row) | 8 px | every view |
| Under a hovered row (desk) or a pressed row (phone, inferred): the row's ground paints over the line | the row's height | every 1280 view |
| Row to row, a sub-pixel seam: the line dims to about 0.8 of its contrast | 1-2 device px | at 1x and 1.5x, mostly Phosphor; none at 2x |

The cure below, injected into the same scratch case, measured no break and no faint pixel outside the gap's own dashes
in 20 of the 24 views; in the other four (Instrument at 1.5x) one device pixel at the top edge of the gap's dashed
stretch is faint, which is the stretch's own antialiased edge. A hovered event row keeps its line; in a hovered gap row
the dash gaps take the hover ground.

The seam (d) by view on main: at 1x at 390 in both skins (Phosphor, every row boundary; light, a few), none at 1280;
at 1.5x in Instrument at 390 and 1280; none at 1.5x in Refined, and none at 2x.

**The coordinator's ruling (call 6018, mail 65118):** no design change. The line running beside the day headings is
item 1's own cure; keep the headings' text clear of the line and legible in both skins. Build all three proof gaps.
Each of breaks (a) to (d) has a case red on main and green at the tip, in both skins, (d) pinned at 1x and 1.5x, and
each mutant of the cure that turns a case red is named.

**The plan review (call 6022, mail 65141): go with changes, folded here.**
- B1: the raised dot would paint over the disagreement mark's ring, so the mark is raised too, z-index 3.
- B2 and B3: the first heading's mask and the line would cover the focus ring's strokes. A row control with
  `:focus-visible` is lifted to z-index 3, as the docs bar's precedent does.
- B4: the mark-off-the-line check now reads the line from `.htl::before`.
- S1 to S8 and the minor points are folded into Task 1's algorithm and assertions and into Task 3's mutant table.
- The B1 and B3 geometry was read from the stylesheet. The mark sits 8.5 px from its dot's centre, so its 1.5 px
  ring overlaps the 5 px dot by about 1.5 px. The outline paints in the control's own layer, which is below a z-index 1
  line. Each claim is proved by a case and its mutant, not taken as read.

## Global Constraints

- Keep what wave 230 settled: the characters drawn at rest (401 on the fixture), the dots' tones, the gap's dashed
  stretch where the gap was recorded, the mark and its ring of the sheet's ground, the sheet body's zero overflow and the
  timeline's scroll padding.
- The contrast gate (`node design/contrast-check.mjs`, from `pwa/`) reads ALL PASS, and its uncovered census does not
  rise above main's 181.
- No new colour token, no `tokens.css` edit; the line stays `2px solid var(--edge-strong)` at
  `left: calc(var(--htl-dot) / 2 - 1px)`.
- The line's extents stay as today: from the first row's top to the last row's bottom.
- Fixtures: made-up values, neutral names (`project-a`, `lane-a`). No picture is committed; pictures stay in the
  session's temp root.
- Every test and typecheck runs through `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`,
  in the foreground. The browser file runs with the browser config:
  `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 --config vitest.browser.config.ts browser/history-timeline.browser.test.ts`.
- Edits go through the file tools. This repository is public: no private names, hosts, absolute paths or tracker ids.

## Review Focus

1. A journal that fits without scrolling (the four-event fixture): the line is still one stretch from the first row to
   the last. Task 1 runs the line check on that fixture too.
2. The first row of the first day: the line must not start beside the first day heading (the heading's mask). Task 1
   pins the line's top to the first row's top within one device pixel.
3. The gap row hovered at a desk: its dashes must stay dashes, not turn solid and not show the sheet's ground as a
   lighter or darker strip. Task 1 reads the hovered gap row's column.
4. A focused row: the focus ring (2 px at `outline-offset: 2px`, outside the control) is not crossed by the line
   (B3), and the first row's ring is not covered by the first heading's mask (B2). Task 1 reads the ring's top and
   bottom strokes at the line's column, on the first row and on a middle row.
5. An intent row: its dot is a hollow ring the line must not run through. Task 1 reads the intent dot's centre pixel.
6. The refused disagreeing row: the mark's ring of the sheet's ground stays between the amber mark and the amber dot
   (B1). Task 1 reads the pixel between the two centres.
7. A pressed row on a phone: the pressed ground does not cover the line, and a pressed gap keeps its dashes (S2). Task 1
   holds the mouse down on an event and on the gap at 390.

**Limits, stated rather than fixed:**
- A row that is focused and hovered (or pressed) at once is lifted with its control, so its hover or pressed ground
  covers the line in that row while both states hold.
- The line-end check assumes the timeline ends in a solid stretch, which means the newest row is an event. Every
  fixture here ends that way.
- The dot sits over the line, so the line-ness read skips the rows within 1.5 px of a dot.

---

### Task 1: The line drawn once

**Files:**
- Modify: `pwa/src/session/history-timeline.css` (the header comment's line paragraph, the "The line" block, the dot
  rule, the day heading rules)
- Modify: `pwa/browser/app.ts`. `AppView` gains `readonly scale?: number`, the device scale factor. `openApp` adds
  `deviceScaleFactor` to `newContext`'s options only when `view.scale` is set
  (`...(view.scale === undefined ? {} : { deviceScaleFactor: view.scale })`), so every existing case's context is
  built exactly as today.
- Test: `pwa/browser/history-timeline.browser.test.ts`

**Interfaces:**
- Produces: `AppView.scale?: number` (device pixels per CSS pixel; absent means 1).
- Produces: a module-level helper in the browser file, `lineColumn(page: Page): Promise<LineColumn>`, with
  `interface LineColumn { breaks: { at: number; length: number; where: Where }[]; seams: { at: number; t: number }[];
  edgeSeams: { at: number; t: number }[]; firstLine: number; lastLine: number; firstRowTop: number;
  lastRowBottom: number; dashGaps: number; lineRows: number; spanRows: number; lowestT: number }` and
  `type Where = 'between days' | 'under an opened panel' | 'between rows'`. All positions are in device pixels of the
  timeline's content. `lowestT` is the lowest line-ness outside the dashed stretch and its edges, recorded for the note
  (S6). Task 2 does not use it.
- Produces: `named(view)` appends `, <scale>x` only when `view.scale` is set (S3), so no existing case's title changes.
- Produces: `pixelAt(page, x, y): Promise<[number, number, number]>`, one device pixel at a CSS point in the page,
  read from a 3 by 3 CSS px `page.screenshot({ clip })`. `nearest(rgb, named: Record<string, string>)` returns the
  name of the closest colour by RGB distance. Every pixel assertion below uses this pair.

- [ ] **Step 1: Write the failing case and its helper**

`lineColumn`'s approach (the one algorithm the plan fixes): read the line's x and width from the element that draws it
(`.htl::before` when its `content` is not `none`, else the first `.htl-event::before`), its colour from that
pseudo-element's `border-left-color`, and the ground from a `--bg-sheet` probe (the file's own `tone` helper). Scroll the
`.htl-scroll` through its height in steps of its client height less 40 px; at each step take
`page.screenshot({ clip })` of the line's column (its x less 2 to its x plus its width plus 2, the scroller's client box),
decode it in the page with an `Image` and a canvas, and give each device row a line-ness `t`, the projection of its most
line-like pixel onto the ground-to-line colour vector.

**The scroll steps (minor point):**
- The step is the scroller's client height less 40 px, rounded down to an even number of CSS px, so that at 1x and
  1.5x a step lands on a whole device pixel. The last step is the scroller's greatest `scrollTop`.
- After each scroll, the case reads `scrollTop` back and maps a screenshot row to the content row
  `round((scrollTop + clipY) * scale) + i`.
- A content row seen by two steps keeps the lower of its two readings. The two device rows at each edge of a clip are
  not used.

**What a row is:**
- Rows within 1.5 px of any `.htl-dot` box are skipped.
- A row inside a `.htl-gap` box is in the dashed stretch.
- `SEAM_T` is a named constant, 0.9 (S6). A row with `t >= SEAM_T` is line.

**Between the first and the last line row:**
- In the dashed stretch, a run with `t < 0.5` counts toward `dashGaps` only when its length is at most
  `round(4 * scale) + 1` device px. 4 CSS px is the dash gap measured on main at 1x, 1.5x and 2x (S4). A longer run there
  is a break.
- Outside the stretch, a run with `t < 0.5` is a break. It is labelled `between days` when the rows above and below
  it are in different `.htl-days > li`, `under an opened panel` when the row above holds a `.htl-detail`, and
  `between rows` otherwise.
- A row with `0.5 <= t < SEAM_T` outside the stretch is a seam.
- A seam within one device pixel of a gap box's top or bottom edge goes to `edgeSeams`, not `seams` (S4). The faint
  edge pixel measured at Instrument 1.5x is a (d) residual of the same sub-pixel mechanism, and the note records it as
  that. An edge row with `t < 0.5` is never exempt: it is a break.

**The counts:**
- `lineRows` counts the rows with `t >= SEAM_T`.
- `spanRows` counts the device rows from `firstRowTop` to `lastRowBottom`, less the skipped dot rows and the dashed
  stretch.
- `lowestT` is the lowest `t` among the rows outside the stretch and its edges.

**Choosing `SEAM_T`:** run Step 4 at the tip first. If any view's `lowestT` falls below 0.92, `SEAM_T` drops to 0.85,
the measured setting, and the note says so. Main's worst seam measured 0.51 to 0.82 by view, so either threshold
fails main.

The line case runs in `LINE_VIEWS`: the existing `VIEWS` (both skins, Phosphor, 390 and 1280, scale 1) plus both skins
at `{ width: 390, theme: PHOSPHOR, scale: 1.5 }`, where (d) was measured. Each break kind is its own soft assertion
(`expect.soft`), so red first shows every kind a view fails:

```ts
it(`${named(view)}: one line runs unbroken from the first row to the last, past the days, under an opened row and the pointer`, async () => {
  const closed = await lineColumn(page);            // at rest, pointer off the sheet
  const kind = (c: LineColumn, w: Where) => c.breaks.filter((b) => b.where === w);
  expect.soft(kind(closed, 'between days'), '(a) the line runs past the day headings').toEqual([]);
  expect.soft(closed.seams, '(d) no seam where two rows meet').toEqual([]);
  expect.soft(kind(closed, 'between rows'), 'no other break in the line').toEqual([]);
  expect.soft(Math.abs(closed.firstLine - closed.firstRowTop), 'the line starts at the first row').toBeLessThanOrEqual(1);
  expect.soft(Math.abs(closed.lastLine - closed.lastRowBottom), 'the line ends at the last row').toBeLessThanOrEqual(1);
  expect.soft(closed.dashGaps, 'the gap is still a dashed stretch').toBeGreaterThanOrEqual(3);
  expect.soft(closed.lineRows, 'the line covers the rows outright').toBeGreaterThanOrEqual(closed.spanRows - 2);
  // each .htl-day's text (a Range over its text node) starts at least 8 CSS px right of the line's right edge:
  //   'a day heading's text is clear of the line'
  // the intent row's dot: its centre pixel is the sheet's ground: 'the line does not run through an intent ring'
  // B1, the refused disagreeing row (data-corr disagrees, data-outcome refused): the pixel on the segment from the
  //   dot's centre to the mark's centre, at half their distance, is nearest the sheet's ground of
  //   { ground: --bg-sheet, attention: --status-attention-text }: 'the mark's ring stays between the mark and its dot'
  // open the disagreeing swap and the gap, pointer off the sheet, read again:
  expect.soft(kind(opened, 'under an opened panel'), '(b) the line runs under an opened row').toEqual([]);
  // at a desk (width >= 900): hover the second event's control, read that row's column from one screenshot:
  //   every device row outside its dot has t >= SEAM_T: '(c) the line is drawn under the pointer'
  // then hover the gap's control, the gap closed (S7). First assert that the sheet's ground and the hover ground
  //   differ in this view (an RGB distance of at least 6): 'the hover ground is not the sheet's ground here'.
  //   Then every pixel of every dash-gap run is nearest the hover ground of { sheet: --bg-sheet, hover: --bg-hover },
  //   with at least 3 runs: 'a hovered gap stays dashed'
});
```

**The pressed case (S2).** At 390 only, both skins, scale 1. `page.mouse.down()` on the second event's control, with
the pointer held, then read that row's column: every device row outside its dot has `t >= SEAM_T`, 'the line is drawn
under a pressed row'. Then `mouse.up()`, move the pointer off, and press on the gap's control (closed). At least 3
dash-gap runs, every pixel of each nearest the pressed ground of `{ sheet: --bg-sheet, pressed: --bg-pressed }`, after
asserting that the two differ: 'a pressed gap stays dashed'. If `:active` does not hold under a touch context's mouse
press (check `head.matches(':active')` first), the case says so and holds the press through the touchscreen instead.

**The focus case (B2, B3).** Every `LINE_VIEWS` view. Focus the first row's control by keyboard, which means
pressing Tab from the sheet's close control until it is the active element. Assert
`head.matches(':focus-visible')`. Read the ring's top stroke at `y = headTop - 3` and its bottom stroke at
`y = headBottom + 3`, at the line's column centre `x`. Each is nearest the focus colour of
`{ ring: --accent, line: --edge-strong, ground: --bg-sheet }`: 'the focus ring is whole across the line (first row)'.
Then do the same for the 8th event's control, focused with `focus()` after a key press:
'the focus ring is whole across the line (a middle row)'.

**The harness (minor point).** The first case adds
`expect(await page.evaluate(() => devicePixelRatio), 'the device scale is the view's').toBe(view.scale ?? 1)`. It runs
in `VIEWS`, which sets no scale, so this proves that an absent scale gives 1.

In the `with everything fitting` case add: `expect((await lineColumn(page)).breaks, 'one stretch when everything fits').toEqual([])`
and `lineRows >= spanRows - 2`.

**The first case's line checks:**
- Replace the per-row block ("The line: every event row draws its stretch of it") with three checks:
  - `.htl::before` is `solid`, `2px` wide, and taller than the sum of the rows' heights less 1;
  - no `.htl-event` draws a `::before` (its `content` is `none`);
  - the gap row's `::before` stays `dashed` (that assertion is unchanged).
- B4: in the mark-and-ring check, `lineRight` is read from the timeline's own line:
  `htl.getBoundingClientRect().left + parseFloat(getComputedStyle(htl, '::before').left) + parseFloat(... .borderLeftWidth)`,
  with `htl` the event's `closest('.htl')`. A row's own `::before` no longer draws, so its `left` would read `auto`
  and the sum would be NaN.

- [ ] **Step 2: Run it on main's stylesheet and watch it fail**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 --config vitest.browser.config.ts browser/history-timeline.browser.test.ts`
Expected, from the measurement:
- (a), (b) and 'the line covers the rows outright' FAIL in all six line views, in both skins.
- (c) FAILS at 1280, in both skins.
- (d) FAILS at 390 at scale 1, in both skins, and at scale 1.5 in Instrument.
- The pressed case FAILS in both skins: the pressed ground covers the line, and a pressed gap draws no dashes.
- The first case FAILS on `.htl::before`.
- The mark case (B1) and the focus case (B2, B3) PASS on main. Their red is their mutants', in Task 3. (Measured
  otherwise for the focus case: it is red on main, D-9892.)

Record each failure line, by view, for the task note. Refined at 1.5x has no seam on main, so that view is red only
through (a) and (b). The note records that as D-9872 (S5): (d) is pinned red-first at 1x in
Refined and at 1x and 1.5x in Instrument.

- [ ] **Step 3: Draw the line once in `history-timeline.css`**

The values (prototyped and measured):
- `.htl` gains `position: relative; isolation: isolate`, so its z-indexes stay inside the timeline.
- `.htl::before` is the line: `content: ''`, `position: absolute`, `top: 0`,
  `bottom: 0`, `left: calc(var(--htl-dot) / 2 - 1px)`, `border-left: 2px solid var(--edge-strong)`, `z-index: 1`.
- `.htl-event` draws no `::before` and needs no `position` of its own any more; `.htl-gap` keeps `position: relative`.
- `.htl-gap::before` keeps its stretch, dashed, and gains `background: var(--bg-sheet)` and `z-index: 1`, so its dash
  gaps mask the line. Inside the existing `@media (hover: hover)` block,
  `.htl .htl-gap:has(> .htl-head:hover)::before { background: var(--bg-hover); }`; beside the `:active` rule,
  `.htl .htl-gap:has(> .htl-head:active)::before { background: var(--bg-pressed); }`.
- `.htl .htl-dot` gains `position: relative; z-index: 2`, so a dot (and the intent and gap rings' ground fill) sits
  over the line.
- The disagreement mark, `.htl .htl-event[data-corr='disagrees'] .htl-head::after`, gains `z-index: 3`, so its ring
  of the sheet's ground stays above the raised dot (B1).
- A focused row control is lifted over the line and the first heading's mask (B2, B3):
  `.htl .htl-head:focus-visible { z-index: 3; }`, beside the `:active` rule. The control is already
  `position: relative`.
- The first day's heading masks the line beside it: `.htl > li:first-child .htl-day` gains
  `position: relative; z-index: 2; margin-bottom: 0; padding-bottom: var(--sp-1); background: var(--bg-sheet)`. Its
  `margin-top: 0` stays, so the line shows from the first row's top as today. Only that heading carries the ground:
  the other headings sit beside the line, which paints above them anyway (minor point). The rule sets no ink, so the
  contrast gate's uncovered count does not move. Task 3 re-runs the gate.
- Rewrite the header comment's line paragraph to say the line is drawn once, above a row's ground and below its dot,
  and the gap draws its dashes over a mask of the row's ground; keep the rest of the comment.

- [ ] **Step 4: Run it and watch it pass**

Run: the browser file, as in Step 2. Expected: PASS, every case (the picture case skips).

- [ ] **Step 5: Commit**

```bash
git add pwa/src/session/history-timeline.css pwa/browser/app.ts pwa/browser/history-timeline.browser.test.ts
git commit -m "fix(history): the timeline's line is drawn once, unbroken past days, opened rows and the pointer (desktop polish wave 262)"
```

### Task 2: The three proof gaps

**Files:**
- Test: `pwa/browser/history-timeline.browser.test.ts`

**Interfaces:**
- Consumes: the file's `openHistory`, `tone`, `named`, `VIEWS`, `REFINED`, `INSTRUMENT`, `PHOSPHOR`.

- [ ] **Step 1: Declared, named in the browser**

In the tap case, after the side-by-side checks:
```ts
const declared = swap.locator('.htl-dec');
expect(await declared.isVisible(), 'Declared is drawn where a person can see it').toBe(true);
expect(await declared.textContent(), 'Declared reads its label and the declaration').toBe('Declaredpwa');
expect(await declared.evaluate((el) => getComputedStyle(el).color), 'Declared is in the secondary ink').toBe(await tone(page, '--ink-secondary'));
```

- [ ] **Step 2: Nothing scrolls sideways once rows are open**

In the tap case, with the swap opened, also open the gap; then:
```ts
const across = await sheet.evaluate((el) => {
  const t = el.querySelector('.htl-scroll')!; const b = el.querySelector('.sheet-body')!;
  return { timeline: t.scrollWidth - t.clientWidth, body: b.scrollWidth - b.clientWidth };
});
expect(across, 'with an event and the gap open, neither the timeline nor the sheet scrolls sideways').toEqual({ timeline: 0, body: 0 });
```

- [ ] **Step 3: The tap floor at every row and width**

Replace the one-row phone check with every row: below 900 px, every `.htl-event .htl-head` is at least 44 px tall and
the `.htl-gap .htl-head` at least 56 px (44 + 12); at 1280 with a mouse (the existing views), every event control at
least 32 px and the gap's at least 48 px. Add one case outside the `VIEWS` loop, for both skins at
`{ width: 1280, theme: PHOSPHOR, touch: true }`: "a touch screen at a desk keeps the tap floor", every event control at
least 44 px and the gap's at least 56 px.

- [ ] **Step 4: Run the file**

Run: the browser file, as in Task 1. Expected: PASS (these assertions hold on the cured sheet; Task 3 proves each kills
its mutant).

- [ ] **Step 5: Commit**

```bash
git add pwa/browser/history-timeline.browser.test.ts
git commit -m "test(history): name Declared, check sideways scroll with rows open, read the tap floor at every row and width (desktop polish wave 262)"
```

### Task 3: Mutants, the gate, the suites, the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/history-timeline-line.md`

- [ ] **Step 1: Red first on main, recorded**

Already measured in Task 1 Step 2; copy the failing case names and messages into the note.

- [ ] **Step 2: The mutants**

On a scratch clone under the session's temp root (never the work tree; `node_modules` linked from the work tree), one
exact text replacement at a time in the cured tree, the browser file run against each with the unmutated clone green
first. Each kill must fail on a named assertion, not a file that does not load.

| Mutant | Replacement | Killed by |
|---|---|---|
| M33 | the whole "The line" block back as main has it (S1): `.htl-event, .htl-gap { position: relative; }` and the per-row `::before` pair, with `.htl::before` removed | (a), (b), (d) and the first case's `.htl::before` check |
| M33b | the per-row `::before` back without the event's `position` (S1): `.htl-event::before { content: ''; … }` as main draws it, appended | the first case's `no .htl-event draws a ::before` (each pseudo resolves against the timeline and draws a full line, so the pixel cases stay green) |
| M34 | the line under the row's ground: drop `z-index: 1` from `.htl::before` | (c) `the line is drawn under the pointer`, `the line is drawn under a pressed row` |
| M35 | the first heading's mask gone: drop `z-index: 2` from the first heading rule | `the line starts at the first row` |
| M43 | a day heading's text on the line: `padding-inline-start` of `.htl .htl-day` → `0` | `a day heading's text is clear of the line` |
| M44 | a hovered gap's dash gaps in the sheet's ground: drop the `:has(> .htl-head:hover)` rule | `a hovered gap stays dashed` (nearest of sheet and hover ground, gap closed, the two grounds asserted different, S7) |
| M45 | the mark under the raised dot (B1): drop `z-index: 3` from the mark's `::after` | `the mark's ring stays between the mark and its dot` |
| M46 | a focused row under the line (B2, B3): drop the `.htl .htl-head:focus-visible { z-index: 3; }` rule | `the focus ring is whole across the line (first row)` and `(a middle row)` |
| M47 | a pressed gap's dash gaps in the sheet's ground (S2): drop the `:has(> .htl-head:active)` rule | `a pressed gap stays dashed` |
| M36 | the gap's mask gone: drop `background: var(--bg-sheet)` from `.htl-gap::before` | `the gap is still a dashed stretch` |
| M37 | the dot under the line: drop `z-index: 2` from `.htl .htl-dot` | `the line does not run through an intent ring` |
| M38 | Declared hidden: insert `.htl-detail .htl-dec { visibility: hidden; }` before `.htl-detail .htl-label {` (Observed and Declared share one rule, so the mutant is a later rule of the same weight) | `Declared is drawn where a person can see it` |
| M39 | Declared in no ink: insert `.htl-detail .htl-dec { color: transparent; }` before `.htl-detail .htl-label {` | `Declared is in the secondary ink` |
| M40 | an opened panel stops wrapping: `.htl-detail p` gains `white-space: nowrap` | `neither the timeline nor the sheet scrolls sideways` (390) |
| M41 | the dense rows on any desk: `(min-width: 900px) and (pointer: fine)` → `(min-width: 900px)` | `a touch screen at a desk keeps the tap floor` |
| M42 | the gap row's floor lost on a phone: `calc(var(--tap-min) + var(--sp-3))` → `var(--tap-min)` | the gap control at least 56 px |
| M48 | the desk's event floor lost (S8): in the `(pointer: fine)` block, `.htl .htl-head { min-height: 32px; }` → `min-height: 0` | every event control at least 32 px (1280) |
| M49 | the desk's gap floor lost (S8): in that block, `min-height: 48px` → `min-height: 0` | the gap control at least 48 px (1280) |
| M50 | the floor kept on the disagreeing rows only (S8): append `.htl .htl-event:not([data-corr='disagrees']) .htl-head { min-height: 0; }` | every event control at least 44 px (390): the old one-row check, on the swap row, stays green |

**When a floor is not a guard (S8):** before M48 to M50, the case's own run records the natural height of an event
control and of the gap control at 390 and 1280. That is the control's height with `min-height: 0`, read under the
mutant. A floor the natural height already meets is not guarded by its assertion. The note says so for that floor and
leaves its mutant out, rather than counting a survivor as a kill.

**Isolation:** `isolation: isolate` on `.htl` has no mutant. Nothing outside the timeline sits under it, so removing
it changes no pixel in this sheet. It is containment for later neighbours, and the note states it as unguarded.

- [ ] **Step 3: The gate and the suites, each file alone**

From `pwa/`: `node design/contrast-check.mjs` (ALL PASS; uncovered at most 181), and through `ccrc test --`:
`history-tab`, `journal-words`, `contrast`, `review-contrast`, `role-census`, `control-census`, `tap-targets`,
`hover-states`, `shape-census`, `css-vars`, `utility-pairs`, `base-defaults`, `focus-ring`, `motion-reduced`,
`skin-axis-census`, `sheet-ring-room`, `hook-class-collision`, the hermetic readers of the browser harness
(`browser-dist`, `browser-theme-ids`, `fleet-list-memo`), pwa `tsc --noEmit` (browser files included), and the
browser file. A known load flake is re-run alone before it is called a break.

- [ ] **Step 4: Pictures and characters**

In the picture case, after the opened picture, fold the swap with Enter on its focused control and take one more
picture, `history-<tag>-focused.png` (the focus ring beside the line). Run the browser file with
`CCRC_SHOTS=<a directory in the temp root>` on main and at the tip; record the characters drawn at rest (401 expected,
unchanged), and keep the pictures in the temp root.

- [ ] **Step 5: Write the task note and commit**

`history-timeline-line.md`: what changed, the before and after figures (this plan's measured table against the
tip's, per view), red first, the mutant table with results, the suites, and any `D-TBD-<slug>` departure with its
reason. Two are known now, D-9871 and D-9872 (see "Deviations found" below).

The note also records, per view:
- main's worst seam value and the tip's `lowestT`, with the `SEAM_T` chosen (S6);
- the tip's edge seams, as residuals of (d);
- the natural control heights measured for S8.

```bash
git add docs/superpowers/programs/desktop-polish/history-timeline-line.md
git commit -m "docs(desktop-polish): wave 262 task note, the timeline's line drawn once"
```

Then push once (code, cases and note together), open the draft PR naming the ticket key in words, and measure the
wave-done fingerprint after the PR's fast run on the exact tip.

## Deviations found

Numbers D-9871 and D-9872 were issued to this wave by the coordinator, and D-9892 in review fix round 1.

- **D-9871** (`line-drawn-once`): wave 230's first case asserted that every event row draws its own stretch of the
  line. That assertion was the defect's mechanism, so it is replaced by "no event row draws a stretch of the line of
  its own" and a check of the list's own `::before`, not kept.
- **D-9872** (`refined-1p5x-no-seam`): Refined at 1.5x measured no row-to-row seam on main, so (d) has no red first in
  that view. Breaks (a) and (b) and the coverage count hold that view red; (d) is red first at 1x in both skins and at
  1.5x in Instrument.
- **D-9892** (`focus-red-on-main`): the plan predicted the focus case (B2, B3) passes on main and gets its red only from
  its mutant. Measured, it is red on main in all six line views (`expected 'line' to be 'ring'` at the bottom stroke):
  the next row's own `::before` stretch is positioned and later in tree order than the focused control, so it paints
  over the ring's outer band. The cure's `.htl .htl-head:focus-visible { z-index: 3; }` holds the ring whole, and M46
  guards that rule.
