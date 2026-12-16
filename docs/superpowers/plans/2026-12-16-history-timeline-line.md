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
4. A focused row: the focus ring (`outline-offset: 2px`, outside the control) must not be crossed by the line now that
   the line paints above the row's ground. Inferred clear (the line is 4 px inside the control's left edge); the Task 3
   pictures include one focused row to show it.
5. An intent row: its dot is a hollow ring the line must not run through. Task 1 reads the intent dot's centre pixel.

---

### Task 1: The line drawn once

**Files:**
- Modify: `pwa/src/session/history-timeline.css` (the header comment's line paragraph, the "The line" block, the dot
  rule, the day heading rules)
- Modify: `pwa/browser/app.ts` (`AppView` gains `readonly scale?: number`, the device scale factor, and `openApp` passes
  `deviceScaleFactor: view.scale ?? 1` to `newContext`; absent, every existing case is unchanged)
- Test: `pwa/browser/history-timeline.browser.test.ts`

**Interfaces:**
- Produces: `AppView.scale?: number` (device pixels per CSS pixel; absent means 1).
- Produces: a module-level helper in the browser file, `lineColumn(page: Page): Promise<LineColumn>`, with
  `interface LineColumn { breaks: { at: number; length: number; where: Where }[]; seams: { at: number }[];
  firstLine: number; lastLine: number; firstRowTop: number; lastRowBottom: number; dashGaps: number }` and
  `type Where = 'between days' | 'under an opened panel' | 'between rows'` (all positions in device pixels of the
  timeline's content). Task 2 does not use it.

- [ ] **Step 1: Write the failing case and its helper**

`lineColumn`'s approach (the one algorithm the plan fixes): read the line's x and width from the element that draws it
(`.htl::before` when its `content` is not `none`, else the first `.htl-event::before`), its colour from that
pseudo-element's `border-left-color`, and the ground from a `--bg-sheet` probe (the file's own `tone` helper). Scroll the
`.htl-scroll` through its height in steps of its client height less 40 px; at each step take
`page.screenshot({ clip })` of the line's column (its x less 2 to its x plus its width plus 2, the scroller's client box),
decode it in the page with an `Image` and a canvas, and give each device row a line-ness `t`, the projection of its most
line-like pixel onto the ground-to-line colour vector. Skip rows within 1.5 px of any `.htl-dot` box; a row inside a
`.htl-gap` box, or within one device pixel of its edge, belongs to the dashed stretch (that edge is the stretch's own
antialiased start). Between the first and the last row with `t >= 0.85`: a run with `t < 0.5` in the dashed stretch
counts toward `dashGaps`; any other run with `t < 0.5` is a break, labelled `between days` when the rows above and
below it are in different `.htl-days > li`, `under an opened panel` when the row above holds a `.htl-detail`, else
`between rows`; a row with `0.5 <= t < 0.85` outside the dashed stretch is a seam.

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
  // each .htl-day's text (a Range over its text node) starts at least 8 CSS px right of the line's right edge:
  //   'a day heading's text is clear of the line'
  // the intent row's dot: its centre pixel is the sheet's ground: 'the line does not run through an intent ring'
  // open the disagreeing swap and the gap, pointer off the sheet, read again:
  expect.soft(kind(opened, 'under an opened panel'), '(b) the line runs under an opened row').toEqual([]);
  // at a desk (width >= 900): hover the second event's control, read that row's column from one screenshot:
  //   every device row outside its dot has t >= 0.85: '(c) the line is drawn under the pointer'
  // then hover the gap's control: at least 3 dash gaps, none reading the sheet's ground ('a hovered gap stays dashed')
});
```

In the `with everything fitting` case add: `expect((await lineColumn(page)).breaks, 'one stretch when everything fits').toEqual([])`.

In the first case, replace the per-row block ("The line: every event row draws its stretch of it") with: `.htl::before`
is `solid`, `2px` wide and taller than the sum of the rows' heights less 1, and no `.htl-event` draws a `::before`
(`content` is `none`). The gap row's `::before` stays `dashed` (that assertion is unchanged).

- [ ] **Step 2: Run it on main's stylesheet and watch it fail**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 --config vitest.browser.config.ts browser/history-timeline.browser.test.ts`
Expected, from the measurement: (a) and (b) FAIL in all six line views, both skins; (c) FAILS at 1280, both skins;
(d) FAILS at 390 and scale 1 in both skins and at scale 1.5 in Instrument (Refined measured no seam at 1.5x, so its
1.5x view fails on (a) and (b) only). The first case FAILS on `.htl::before`. Record each failure line, by view, for
the task note.

- [ ] **Step 3: Draw the line once in `history-timeline.css`**

The values (prototyped and measured):
- `.htl` gains `position: relative`; `.htl::before` is the line: `content: ''`, `position: absolute`, `top: 0`,
  `bottom: 0`, `left: calc(var(--htl-dot) / 2 - 1px)`, `border-left: 2px solid var(--edge-strong)`, `z-index: 1`.
- `.htl-event` draws no `::before` and needs no `position` of its own any more; `.htl-gap` keeps `position: relative`.
- `.htl-gap::before` keeps its stretch, dashed, and gains `background: var(--bg-sheet)` and `z-index: 1`, so its dash
  gaps mask the line. Inside the existing `@media (hover: hover)` block,
  `.htl .htl-gap:has(> .htl-head:hover)::before { background: var(--bg-hover); }`; beside the `:active` rule,
  `.htl .htl-gap:has(> .htl-head:active)::before { background: var(--bg-pressed); }`.
- `.htl .htl-dot` gains `position: relative; z-index: 2`, so a dot (and the intent and gap rings' ground fill) sits
  over the line.
- `.htl .htl-day` gains `background: var(--bg-sheet)` beside its colour. The first day's heading masks the line
  beside it: `.htl > li:first-child .htl-day` gains `position: relative; z-index: 2; margin-bottom: 0;
  padding-bottom: var(--sp-1)` (its `margin-top: 0` stays), so the line shows from the first row's top as today.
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
| M33 | the line back on each row: `.htl::before` → `.htl-event::before, .htl-gap::before`, `top: 0` kept | (a), (b) and (d) |
| M34 | the line under the row's ground: drop `z-index: 1` from `.htl::before` | (c) `the line is drawn under the pointer` |
| M35 | the first heading's mask gone: drop `z-index: 2` from the first heading rule | `the line starts at the first row` |
| M43 | a day heading's text on the line: `padding-inline-start` of `.htl .htl-day` → `0` | `a day heading's text is clear of the line` |
| M44 | a hovered gap's dash gaps in the sheet's ground: drop the `:has(> .htl-head:hover)` rule | `a hovered gap stays dashed` |
| M36 | the gap's mask gone: drop `background: var(--bg-sheet)` from `.htl-gap::before` | `the gap is still a dashed stretch` |
| M37 | the dot under the line: drop `z-index: 2` from `.htl .htl-dot` | `the line does not run through an intent ring` |
| M38 | Declared hidden: `.htl-dec` gains `visibility: hidden` | `Declared is drawn where a person can see it` |
| M39 | Declared in no ink: `.htl-dec` colour `transparent` | `Declared is in the secondary ink` |
| M40 | an opened panel stops wrapping: `.htl-detail p` gains `white-space: nowrap` | `neither the timeline nor the sheet scrolls sideways` (390) |
| M41 | the dense rows on any desk: `(min-width: 900px) and (pointer: fine)` → `(min-width: 900px)` | `a touch screen at a desk keeps the tap floor` |
| M42 | the gap row's floor lost on a phone: `calc(var(--tap-min) + var(--sp-3))` → `var(--tap-min)` | the gap control at least 56 px |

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
reason. One is known now: `D-TBD-line-drawn-once`, wave 230's first case asserted that every event row draws its own
stretch; that assertion is the defect's mechanism and is replaced, not kept.

```bash
git add docs/superpowers/programs/desktop-polish/history-timeline-line.md
git commit -m "docs(desktop-polish): wave 262 task note, the timeline's line drawn once"
```

Then push once (code, cases and note together), open the draft PR naming the ticket key in words, and measure the
wave-done fingerprint after the PR's fast run on the exact tip.
