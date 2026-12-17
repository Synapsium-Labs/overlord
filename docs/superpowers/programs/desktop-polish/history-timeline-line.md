# Wave 262: the History timeline's line drawn once, and three proof gaps

Task note for desktop-polish wave 262, the carries of the History timeline review (review 4817, items 1 and 2). Plan:
`docs/superpowers/plans/2026-12-16-history-timeline-line.md`. Claims are labelled **measured** (run here) or **read**
(from the code).

## 1. In short

- **The line no longer breaks.** Before, each row drew its own stretch of the line. The line stopped at each day's heading,
  under an opened row's panel and under a hovered or pressed row, and it showed a faint seam where two rows met at 1x
  and 1.5x. Now the list draws it once (`.htl::before`): above a row's ground, below its dot, its mark and a focused
  control. The gap keeps its dashed stretch, drawn over a mask in the sheet's ground. The first day's heading carries the
  sheet's ground, so the line still starts at the first row's top. Its extents, width, colour and position are
  unchanged.
- **The three proof gaps are closed.** Declared is named in the browser (visible, its text, its ink). Nothing scrolls
  sideways with an event and the gap open. The tap floor is read at every row and every width, plus a touch screen at a
  desk.
- **Proof.** A browser case is red on main and green at the tip for each break: (a) past the day headings, (b) under an
  opened row, (c) under the pointer and a pressed row, and (d) row-to-row seams. The line case runs in both skins at
  390 and 1280 at 1x, and at 390 at 1.5x; the hover reads run at 1280; the pressed reads run at 390. Twenty-six mutants are each killed by a named assertion,
  six of them added in review fix round 1.
- **Kept from wave 230 (measured).** The contrast gate reads ALL 15372 PASS, uncovered 181 (main 181). The dots' tones,
  the gap's dashed stretch, the mark and its ring, the sheet body's zero overflow and the scroll padding are unchanged.
  The characters drawn at rest are 402 at the tip and 402 on main, measured in the same hour (section 6).

## 2. What changed

| File | Change |
|---|---|
| `pwa/src/session/history-timeline.css` | `.htl` gets `position: relative; isolation: isolate`. The line is `.htl::before` at `z-index: 1`. `.htl-gap::before` is the dashed stretch over `background: var(--bg-sheet)` (`--bg-hover` and `--bg-pressed` under a hovered or pressed gap). The dot is at `z-index: 2`, the mark at `z-index: 3`, and `.htl .htl-head:focus-visible` at `z-index: 3`. The first day's heading is at `z-index: 2` on the sheet's ground. No event row draws a `::before` of its own; the gap row's `::before` is its dashed stretch, not a stretch of the solid line. |
| `pwa/browser/app.ts` | `AppView.scale?`, passed as the context's `deviceScaleFactor` only when it is set. Absent gives a device scale of 1, which is asserted. |
| `pwa/browser/history-timeline.browser.test.ts` | The line case (pixels down the line's column, every row, closed and with rows open), the pressed case, the focus case, the mark's ring between mark and dot, the Declared, sideways and tap-floor checks, a touch-at-desk case, and the focused picture. Review fix round 1 adds: every case asserts the page's device scale is its view's (in `openHistory`); the tap floor allows a float hair of 0.01 px (`TAP_HAIR`, section 5); the line case pins the line's tone (`--edge-strong`) and its centre on the dots' centre. |

## 3. Before and after (measured)

Main is `384beac8d5`; the plan's table holds its full measurement. The tip is this branch's head.

| Break | Main | Tip |
|---|---|---|
| (a) between two days | 34 CSS px gap in Refined, 32.5 in Instrument, at both day changes, in every view | none |
| (b) under an opened row | 8 CSS px under each opened row, every view | none |
| (c) under the pointer, a pressed row | the hover or pressed ground replaces the line for the row's height (1280, and a pressed row at 390) | the line is drawn over the ground; a hovered or pressed gap keeps its dashes |
| (d) row to row | faint seams at 1x and 1.5x (worst line-ness 0.51 to 0.82 by view; Phosphor 1x 0.64, light 1x 0.68) | none below `SEAM_T` |

**The seam threshold (S6).** `SEAM_T` is 0.85. The plan's rule set 0.9 unless some view's lowest line-ness at the tip
fell below 0.92. Three of the six measured views did:

| View | Tip `lowestT` | Tip edge seams (t) | Main's (d) |
|---|---|---|---|
| Refined 390 | 0.902 | 1 (0.794) | 20 seams |
| Refined 1280 | 1.000 | 1 (0.843) | none at 1280 |
| Instrument 390 | 0.902 | 1 (0.794) | 20 seams |
| Instrument 1280 | 0.912 | 1 (0.824) | none at 1280 |
| Refined 390, 1.5x | 1.000 | none | no seam (D-9872) |
| Instrument 390, 1.5x | 1.000 | 1 (0.736) | 11 seams |

Main's worst seam, 0.82, still fails 0.85. **Edge seams** are residuals of (d). Each is the one anti-aliased device pixel at
a gap box's edge, where the dashed stretch begins or ends on a half device pixel. An edge row is exempt only as a seam,
never as a break, and every edge seam must hold `t >= 0.6`.

## 4. Red first (measured)

The cases at `18947ba262` were run against main's stylesheet (restored byte for byte from the plan commit). Result: 20
failed, 10 passed, 1 skipped.

| View | Failing messages |
|---|---|
| Refined 390 | (a) the line runs past the day headings; (b) the line runs under an opened row; (d) no seam where two rows meet; the line covers the rows outright; the line is 2px wide; the line covers the rows outright when everything fits; the line is drawn under a pressed row; a pressed gap stays dashed; the focus ring is whole across the line (first row) and (a middle row) |
| Instrument 390 | the same set |
| Refined 1280 | (a); (b); the line covers the rows outright; (c) the line is drawn under the pointer; a hovered gap stays dashed; the line is 2px wide; the focus ring (both) |
| Instrument 1280 | the same set as Refined 1280 |
| Refined 390, 1.5x | (a); (b); the line covers the rows outright; the focus ring (both). No (d): see D-9872 |
| Instrument 390, 1.5x | (a); (b); (d) no seam where two rows meet; the line covers the rows outright; the focus ring (both) |

The table lists only the messages that failed in every run. The figures inside them move from run to run: the coverage
counts by one or two rows (577 or 578 against 664, 917 or 919 against 1018), the seam counts and the `t` values with
the scroll steps. In the review's re-run of this case file (at `18947ba262`), "the line ends at the last row" also
failed in three 390 views. The final case file did not raise it in fix round 1's run on main's stylesheet (section 6). A reader repeating the run should expect the listed
messages, not the exact figures.

**The focus case is red on main, though the plan expected it green there (D-9892).** On main, the next row's own
stretch of line is positioned and later in tree order than the focused control, so it paints over the ring's outer
band: the pixel 3 px below the control is the line's exact colour, and the ring's top stroke is whole.
`.htl-head:focus-visible { z-index: 3 }` cures it, and M46 below proves that rule guards it.

## 5. Mutants (measured)

Run on a scratch clone, one exact text replacement at a time, against the tip's browser file. The unmutated clone was
green first (32 passed, 1 skipped). Every kill below failed on a named assertion.

| Mutant | Replacement | Killed by (measured) |
|---|---|---|
| M33 | The whole line block, as main has it: the per-row `::before` pair with the rows positioned. The first heading's ground goes and `.htl::before` is removed. | (a) the line runs past the day headings; (b) the line runs under an opened row; (c) the line is drawn under the pointer; (d) no seam where two rows meet; a hovered gap stays dashed; a pressed gap stays dashed; the line covers the rows outright; the line is 2px wide; the line is drawn under a pressed row |
| M33b | The per-row `::before` appended without the event's `position` | no event row draws a stretch of the line of its own |
| M34 | `z-index: 1` dropped from `.htl::before` | (c) the line is drawn under the pointer; the line is drawn under a pressed row |
| M35 | `z-index: 2` dropped from the first heading | the line starts at the first row |
| M36 | `background: var(--bg-sheet)` dropped from `.htl-gap::before` | the gap is still a dashed stretch |
| M37 | `z-index: 2` dropped from `.htl .htl-dot` | the line does not run through an intent ring |
| M38 | `.htl-detail .htl-dec { visibility: hidden; }` before `.htl-detail .htl-label {` | Declared is drawn where a person can see it |
| M39 | `.htl-detail .htl-dec { color: transparent; }` at the same place | Declared is in the secondary ink |
| M40 | `.htl-detail p` gains `white-space: nowrap` | with an event and the gap open, neither the timeline nor the sheet scrolls sideways (after the fixture fix below) |
| M41 | `(min-width: 900px) and (pointer: fine)` → `(min-width: 900px)` | every event control is at least 44px tall (touch screen at 1280, both skins) |
| M42 | the gap's phone floor `calc(var(--tap-min) + var(--sp-3))` → `var(--tap-min)` | the gap control is at least 56px tall (44) |
| M43 | `padding-inline-start` of `.htl .htl-day` → `0` | a day heading's text is clear of the line |
| M44 | the hovered gap's `:has(> .htl-head:hover)` rule dropped | a hovered gap stays dashed |
| M45 | `z-index: 3` dropped from the mark's `::after` | the mark's ring stays between the mark and its dot |
| M46 | `.htl .htl-head:focus-visible { z-index: 3; }` dropped | the focus ring is whole across the line (first row) and (a middle row) |
| M47 | the pressed gap's `:has(> .htl-head:active)` rule dropped | a pressed gap stays dashed |
| M48 | the desk's event floor `min-height: 32px` → `0` | every event control is at least 32px tall (30.5 Refined, 27.5 Instrument) |
| M49 | the desk's gap floor `min-height: 48px` → `0` | the gap control is at least 48px tall (30.5, 27.5) |
| M50 | `.htl .htl-event:not([data-corr='disagrees']) .htl-head { min-height: 0; }` appended | every event control is at least 44px tall (390) and 32px (1280): the every-row read, where the old one-row check on the swap row stayed green |
| M51 | `.htl .htl-head:focus-visible { background: var(--bg-hover); }` after the focus rule (added after the final review) | the line runs through a focused row (t 0.195, all six line views) |
| M52 (review X6) | the browser harness's `deviceScaleFactor` spread dropped (`pwa/browser/app.ts`) | the device scale is the view's: expected 1 to be 1.5, in both 1.5x views (four cases) |
| M53 | the phone's event floor `min-height: var(--tap-min)` → `calc(var(--tap-min) - 1px)` | every event control is at least 44px tall: expected 43 to be >= 43.99, at 390 and on a touch screen at 1280, both skins |
| M54 | the phone's gap floor `calc(var(--tap-min) + var(--sp-3))` → `… - 1px` | the gap control is at least 56px tall: expected 55 to be >= 55.99, at 390 and on a touch screen at 1280, both skins |
| M55 (review X1) | the line's `var(--edge-strong)` → `var(--edge-subtle)` (the line only) | the line is drawn in the strong edge tone (all six line views) |
| M56 (review X5b) | the line's `left` 1 px right (the line only) | the line's centre is the dots' centre (all six line views), with the gap's dashed-stretch reads |
| M57 | the line's `left` 1 px left (the line only) | the line's centre is the dots' centre (all six line views), with the gap's dashed-stretch reads |

**M40 survived its first run.** The fixture's gap detail ("generation shrank below its cursor; re-read from 0") fitted
one line of a phone's panel, so a panel that stopped wrapping changed nothing. The browser fixture's detail is now
longer than a phone's line (`c7815d6c44`). Measured on the clone: the unmutated file stayed green, and M40 was killed by
the sideways check. Only the browser file's fixture changed; the jsdom fixture is untouched.

**M51 and the focused-row read.** The read leaves out the outermost device row at each end of the focused control. Its
first green run failed three views at t 0.74 to 0.77, from the first row's top edge on a half device pixel. M51 was then
run at the final tip, with that trim in place. Every view still failed, with the covered interior at about 0.2.

**Fix round 1's guards (review 6228).** M52 to M57 ran on a scratch clone of the fix round's head, each filtered to the
cases it can reach. The unmutated clone was green first on those cases (14 passed). Before the fix round, M55 to M57
were caught only by neighbouring assertions (the review's X1, X5b); each is now caught by its own named guard.

**The tap floor's float hair (F2).** The review's lens read a gap control at 55.99999237 against its 56 px floor once in
four runs, while a box is laid out in 1/64 px units and read back through float32. The floor now allows 0.01 px
(`TAP_HAIR`), less than one layout unit (0.0156 px), so a box a single layout unit short still fails, and M53 and M54
(1 px short) are red. A settled read was not chosen: the reading is a rounding of a whole value, not a motion still
running. Measured on the clone: ten openings per skin at 390, every control read at open and again 1 s later; every
reading was exactly 44 and 56, so the reds were 0 of 20 under the old exact rule and 0 of 20 under the new one. The
hair did not reproduce here; the tolerance is kept so the lens's reading cannot redden a queue run.

**Natural heights (S8).** These are measured with `min-height: 0`, the event and the gap control alike: 30.5 CSS px in
Refined at 390 and 1280, 30.5 in Instrument at 390, and 27.5 in Instrument at 1280. No floor (32, 44, 48, 56) is met by
content alone, so every floor is guarded by its assertion and no mutant is left out.

**Isolation (unguarded).** `isolation: isolate` on `.htl` has no mutant. Nothing outside the timeline sits under it, so
removing it changes no pixel of this sheet. It keeps the timeline's z-indexes inside the timeline for later neighbours.

## 6. The gate, the suites and the pictures (measured)

- Contrast gate (`node design/contrast-check.mjs`): ALL 15372 PASS, 181 uncovered (main 181).
- Each of these files was run alone through the fleet test wrapper: `history-tab`, `journal-words`, `contrast`,
  `review-contrast`, `role-census`, `control-census`, `tap-targets`, `hover-states`, `shape-census`, `css-vars`,
  `utility-pairs`, `base-defaults`, `focus-ring`, `motion-reduced`, `skin-axis-census`, `sheet-ring-room`,
  `hook-class-collision`, `browser-dist`, `browser-theme-ids` and `fleet-list-memo`. All twenty are green.
  `hook-class-collision` timed out once, at 5319 ms against its 5000 ms bound, at a load average of 22. Re-run alone at a
  load of 7, it passed 13 of 13. Its only failure was the timeout, never an assertion.
- pwa `tsc --noEmit`: clean.
- The browser file at the tip, with pictures: 33 passed. Pictures (closed, opened, focused; both skins, both palettes,
  390 and 1280) stay in the session's temp root; none is committed.
- Review fix round 1, at its head: the browser file 32 passed, 1 skipped; the same file on the merge base's stylesheet
  20 failed, 12 passed, 1 skipped, with the same messages as section 4 (the new tone, centre and device-scale guards
  pass on main, as they should: main draws its line in the same tone and place, and the views keep their scale); pwa
  `tsc --noEmit` clean; `history-tab`, `journal-words`, `hover-states`, `tap-targets`, `focus-ring`, `sheet-ring-room`
  and `css-vars` 208 of 208. Three browser runs of the round died at start-up with "No test files found" under a load of
  about 20 (most likely the production build timing out, not confirmed); each passed or was killed as recorded when re-run.
- **Characters drawn at rest: 402 at the tip, 402 on main.** Both were measured within the same hour, in every one of the
  eight views. The plan's 401 came from wave 230's run at another hour. The fixture's times are relative to the clock,
  so a short time can gain or lose a character. The count is unchanged by this wave.

## 7. Limits

- **A row that is focused and also hovered or pressed covers the line for its height.** The focused control is lifted
  to `z-index: 3`, above the line, and its hover or pressed ground is opaque. The plan states this limit (call 6022); no
  case reads it. Fixing it would mean narrowing that ground off the line's column, which is a design change.
- **A gap row that is focused and also hovered loses its dashes for its control's height.** The same mechanism as the
  limit above: the focused control's opaque hover ground is lifted over the dashed stretch. It ends when the pointer or
  the focus moves, and no case reads it.
- **Hovering or pressing an opened gap tints the whole gap row's mask.** That includes the stretch beside its panel, so
  the dash gaps beside the panel show the hover or pressed ground while the ground around them is the sheet's. A person
  meets it on every mouse open of a gap, since the pointer is still on the control just clicked, but it is barely
  visible: a 2px column of dash gaps a few colour steps off the sheet. Curing it would split the mask in two (control
  and panel), which is a design change, so it is a stated limit, and no case reads it (the hover and pressed reads take
  the gap closed).
- **A browser without `:has()` keeps the sheet's ground under a hovered or pressed gap.** The hover and pressed masks
  are `:has()` rules, so there the dash gaps show the sheet's ground inside the tinted control. It is cosmetic: the
  dashes and the line are whole.
- The line-end check assumes a solid end. A dashed stretch at the very end of the list would read as a short line.
- Dot rows are skipped by the line-ness reads. The dot and its ring are checked by their own cases.

## 8. Deviations

Defined in the wave plan's "Deviations found" section, `docs/superpowers/plans/2026-12-16-history-timeline-line.md`.

- D-9871 (`line-drawn-once`): wave 230's first case asserted that every event row draws its own stretch of the line. That
  assertion was the defect's mechanism, so it is replaced by "no event row draws a stretch of the line of its own" and
  a check of the list's own `::before`.
- D-9872 (`refined-1p5x-no-seam`): Refined at 1.5x shows no seam on main, so (d) has no red first in that view. Breaks (a)
  and (b) and the coverage count hold that view red.
- D-9892 (`focus-red-on-main`): the plan predicted the focus case passes on main and is red only through its mutant.
  Measured, it is red on main in all six line views, because the next row's own stretch paints over the ring's outer
  band (section 4).
