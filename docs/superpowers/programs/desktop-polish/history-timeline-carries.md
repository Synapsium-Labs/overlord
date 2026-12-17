# History timeline carries (reviews 4848 and 4861): desktop polish wave 269

Plan: `docs/superpowers/plans/2026-12-17-history-timeline-carries.md` (plan of record f619bff647, the coordinator's go of
calls 6213 and 6214). Measured base: c13fd26a6f. Tickets `history-timeline-review-4848-carries` and
`history-timeline-review-4861-carries`.

## In short

Four defects a person met in the session's History sheet timeline are cured, each red on main first in every view it
names and green at the tip:

- **F14:** a row passing under the sheet's title no longer ends sliced at the timeline's edge. It fades into the edge over
  12 px while the timeline is scrolled away from its top.
- **F21:** the disagreement mark is a solid 7 px disc, with no hole at its centre.
- **F23:** the mark's ring takes the ground of a hovered or pressed row.
- **F26:** in forced colours the mark stays apart from its dot.

Four proof gaps are closed (F16a, F17, F22, F25). The wording items are fixed: F16b, F24, and F20, a new spoken word at
rest. F18 and F19 no longer reproduce, and the corrections are recorded below. No new token, theme value, font, package
or drawn text.

## What changed

| File | Change |
|---|---|
| `pwa/src/session/history-timeline.css` | The mark: filled by an inset box-shadow layer, with its ring in `--htl-ring`. `--htl-ring` is the sheet's ground on `.htl`, the hover ground on a hovered control and the pressed ground on a pressed one. In forced colours a Canvas outline and a 4 px border keep the disc filled and apart from its dot. The scroller: `scroll-padding` is 16 px at the top (the fade plus the focus ring's reach) and 4 px on the other sides. It also has an alpha-only top mask while `data-scrolled='true'`, none in forced colours. Header comments say "disc", not "notch". |
| `pwa/src/session/HistoryTab.tsx` | One boolean of presentational state: the scroller carries `data-scrolled="true"` while its `scrollTop > 0`. It is set after the opening scroll and kept by `onScroll`. The at-rest screen-reader span reads `HISTORY_WORDS.saidDisagrees`. |
| `pwa/src/session/journalWords.ts` | `HISTORY_WORDS.saidDisagrees: 'observed and declared disagree'`. The opened chip keeps `CORROBORATION_WORD.disagrees` ('disagrees'). |
| `pwa/test/history-tab.test.tsx` | New case: opening scrolls the timeline, and only it, to its end, and marks it scrolled until it is back at the top (F17). The spoken word at rest and the chip's word. The exact-time case calls `exactWhen` (F16b). |
| `pwa/test/journal-words.test.ts` | Pins `saidDisagrees` beside `CORROBORATION_WORD.disagrees`. |
| `pwa/browser/history-timeline.browser.test.ts` | The mark case (six views). The fade case (four views). The scroll case reads all four scroll-padding sides, the foot's padding and the ring's reach. `lineColumn` skips the faded band. `tone()` asserts the token is defined (F16a). The fitting case asserts the title in view and no fade (F25). Header and case comments are fixed (F24). |

## Measured, before and after

16 views on main: Refined and Instrument, Phosphor and light, 390 and 1280, 1x and 2x. The browser cases run the four
`VIEWS` (both skins, Phosphor, 390 and 1280), and the mark case adds both skins at 390 on a 2x screen.

| Item | Class | Main (c13fd26a6f) | Tip |
|---|---|---|---|
| F14 | defect | At open the scroller's clip top slices a row: 17-18 of 44 px at 390, 17.5-20 of 32 at 1280, in every view. | The cut row fades into the edge. Each device row in the 2 px under the clip holds at most the mask's alpha share of its unfaded ink, plus 12. The mask is on while scrolled, off at the top, off when everything fits, and off in forced colours. |
| F21 | defect | The 3.5 px border computes as 3 px at 1x and 2x, leaving a 1 CSS px hole. Centre pixels read e.g. 134,107,50 (Refined 390), 79,67,37 (1280), and four pixels at 2x. | Every device pixel within 1.5 CSS px of the centre is within 24 of the attention tone, in all six views. |
| F23 | defect | On a hovered (1280) or pressed row the ring reads the sheet's ground: a halo 11-35 RGB units off the row's ground. | The ring reads the hovered and the pressed row's ground on both marked rows (done and refused). |
| F26 | defect | In forced colours the box-shadow ring is dropped, and the mark and dot are both CanvasText and touch. | The pixel halfway between mark and dot reads Canvas, and the mark's centre reads CanvasText, in all six views. |
| F16a | proof gap | `tone()` cannot tell an undefined token, so `.htl { --ink-secondary: initial }` survives. | `tone()` asserts the token is defined; the mutant is killed (M70). |
| F16b | duplication | The jsdom exact-time case copied the formatter. | It calls `exactWhen`. The literal format stays pinned in journal-words. |
| F17 | proof gap | No jsdom check of the opening scroll. | Writes are exactly `[['htl-scroll', 640]]`. The scrolled marker is set at open and cleared at the top. |
| F22 | proof gap | `scroll-padding >= 3`, top only. | Top >= 16 (fade 12 + ring 4). Right, bottom, left and the foot's padding >= 4. The ring's reach is read live and pinned at 4. |
| F25 | proof gap | The fitting case named the title but did not assert it, and summed a redundant `scrolled`. | The title is in view (`checkVisibility` with the CSS-visibility and opacity checks, height, within the body). `scrolled` is dropped, and nothing fades. |
| F24 | wording | "notch" and "one disagreement" in the stylesheet and browser headers and one case comment. | They say "disc", and name two disagreements (a done row and a refused one). |
| F20 | wording | The at-rest spoken word was "disagrees". | It is "observed and declared disagree" (spoken only; the opened chip keeps "disagrees"). |
| F18, F19 | no longer reproduce | See Corrections. | No change. |

## Red first, per view

- **Mark case** (main's stylesheet, tests only changed): 6 of 6 views failed.
  - Solid disc failed in all six, both rows.
  - The hovered ring failed at 1280 (hover runs at a desk only).
  - The pressed ring failed in all six.
  - Forced colours "stays apart from its dot" (`expected 'ink' to be 'canvas'`) and "is drawn" failed in all six.
- **Fade case:**
  - The preconditions held in all four views: scrolled at open, a row cut at the clip.
  - On main's CSS the case failed in all four views on the edge read and the mask read.
  - The first form of the edge read failed at 366.6 (Phosphor 390) against a bound of 12; see the first deviation.
  - The final form was re-proven red by neutralising the fade (-316.1, -32.8, -293.9, -266.8).
- **Scroll case:** red in all four views on `a row brought in at the top is clear of the fade and its ring: expected 4 to be >= 16`.
- **jsdom:** the new case was red on `a timeline scrolled off its top says so: expected null to be 'true'`. The write
  assertion passed on main, as planned: F17 is a gap, not a defect.
- **F20:** both spoken-word cases were red: `expected 'disagrees' to be 'observed and declared disagree'`.

## Mutants

Run in a scratch clone of the tip under the session's temp root. Each mutant was applied and reverted one at a time, with
the unmutated clone green first. Mutant numbers are labels in this note, continuing wave 262's M57; they are not
D-numbers.

| Mutant | Replacement | Killed by |
|---|---|---|
| M58 | the mark's fill removed | `the mark is a solid disc (no hole at its centre)`, six views (re-run on the final inset fill: six views) |
| M59 | `--htl-ring: var(--bg-hover)` removed | `the mark's ring takes the hovered row's ground`, 1280 views |
| M60 | `--htl-ring: var(--bg-pressed)` removed | `the mark's ring takes the pressed row's ground`, six views |
| M61 | the mark's forced-colours rule removed | `in forced colours the mark stays apart from its dot` and `… is drawn`, six views (re-proven on the final rule: its outline alone, and its border alone, each red in six views) |
| M62 | the scrolled fade rule removed | `a row cut at the top edge fades into it …`, four views |
| M63 | the fade rule without `[data-scrolled='true']` | `at its top the timeline does not fade`, four views |
| M64 | `onScroll` removed | jsdom: `back at its top it does not` |
| M65 | the layout effect's scrolled read removed | jsdom: `a timeline scrolled off its top says so` |
| M66 | a second write `el.scrollTop = 0` after the opening scroll | jsdom: `only the timeline is scrolled, once, to its end` |
| M67 | `scroll-padding: var(--sp-1)` (main's value) | `a row brought in at the top is clear of the fade and its ring`, four views |
| M68 | scroll padding bottom 0 | `the timeline keeps a focus ring of room on every side …`, four views |
| M69 | scroller padding bottom 0 | `the timeline's foot keeps a ring's room`, four views |
| M70 | `.htl { --ink-secondary: initial }` appended | `--ink-secondary is defined in the timeline`, four views (survived on main) |
| M71 | the sheet's title `visibility: hidden` | `the sheet's title is in view when everything fits`, four views (`opacity: 0` also red) |
| M72 | `saidDisagrees` back to 'disagrees' | jsdom and journal-words spoken word |
| M73 | the forced-colours `mask-image: none` removed | `in forced colours the timeline's edge does not fade`, four views |
| M74 | the fade's opaque stop 8 px instead of 12 | `the fade runs 12px of the edge`, three views; the edge read first in the fourth |

17 of 17 killed, none survived.

## Gates at the tip

- **Contrast gate** (`node design/contrast-check.mjs` in `pwa/`): `ALL 15384 PASS`, uncovered 181, the same as main.
  - The 12 measured mark rows (`.htl … .htl-head::after [in .htl]`, the attention tone on the sheet's ground) are
    present in both.
  - The plan quoted main as 15372 PASS. That was a misread: main reads 15384.
- **`tsc --noEmit` in `pwa/`:** clean.
- **jsdom suites, each run alone:** `history-tab`, `journal-words`, `contrast`, `role-census`, `control-census`,
  `hover-states`, `focus-ring`, `css-vars`, `motion-reduced`, `sheet-ring-room`, `tap-targets` and `base-defaults` all
  pass.
- **Browser-folder guards:** `browser-dist`, `browser-leg` and `browser-theme-ids` all pass.
- **Whole-tree guards:** `dtbd`, `anchors`, `citations`, `topology-clean`, `hibernate-census`, `deviation-refs` and the
  delegation census all pass.
- **The whole browser file**, with pictures in the session's temp root: 43 of 43. Characters at rest are 402 in every
  view, as on main.
- **The sheet body** has zero overflow, and the line, dot, gap and focus-ring cases are unchanged.
- **Load:** some browser runs were killed by the shared test slice's memory cap, or hit a transient "No test files found"
  at start. Each was load and was re-run alone, green.

## How the contrast gate treats the faded band (a stated limit)

The gate measures declared ink against a recovered ground. The fade is a mask whose stops are alpha only, so it declares
no colour, adds no pair and no uncovered rule, and leaves every pair the gate measured before unchanged. That is all the
gate's pass says.

Text inside the 12 px band is below its measured contrast by design, and the gate does not measure it. This is a stated
limit, not a pass the gate proved. The band shows only while the timeline is scrolled away from its top, for a row that
is leaving view. A row brought in by Tab or by its scroll padding lands 16 px below the edge, clear of the band, and
every row reads at full contrast once out of it. A row half under the edge was clipped on main, so nothing readable is
taken away.

## Corrections

- **F18:** wave 230's note records the characters drawn at rest as 401. Wave 262's note already records 402 at its tip
  and on main, and why. 402 is measured again at this wave's tip.
- **F19:** the sentence the review quoted ("no second byte formatter anywhere in `pwa/src/session`") is gone from the
  tree. The attach-image hook's MB formatter stands: it serves its own refusal message.
- **Plan:** Task 4 named the contrast gate under `ui/`. It lives in `pwa/design/`.

## Limits

- The fade is at the top only. A row cut at the foot after scrolling up is not faded.
- The scrolled marker follows a scroll event, so the fade appears on the frame after a scroll starts.
- In forced colours the mark is an 8 px disc (a 4 px border closes it there), 1 px wider than at rest.
- The fade-length assertion reads Chrome's serialisation of the computed mask. A change in that string fails loudly.

## Deviations found

- **D-9916, the fade case's edge bound.** The plan's bound ("every device pixel in the 2 px under the clip top within 12
  of the sheet's ground") cannot pass with the plan's own 12 px linear mask. The first 2 px pass up to 1/6 of the ink,
  measured 16.8 to 75.6.
  - The CSS is as planned. The assertion now compares each device row's faded peak with the same pixels' unfaded peak
    (mask forced off), within the mask's alpha share plus 12. It requires real ink there (above 36).
  - A per-pixel form flaked under load, because anti-aliasing falls on different pixels with and without a mask, so the
    case compares row peaks.
  - It is red with the fade absent (M62) or shortened (M74). A separate assertion pins the 12 px stop.
- **D-9917, the mark's fill is not a background.** The plan's fill was `background: currentColor`, with
  `background: CanvasText` in forced colours.
  - That turned the contrast gate red. A rule that sets both a colour and a paint is self-grounded to the auditor, so it
    raised 24 unparsed-colour failures and dropped main's 12 measured mark rows.
  - The fill is now an inset box-shadow layer with the border at 0, because a 3.5 px border still left a part-tinted
    centre pixel.
  - In forced colours, where shadows are dropped, a 4 px border closes the disc.
  - No `forced-color-adjust` and no auditor change. The older ring assertion reads the ring from the last shadow layer.

A Canvas and CanvasText separation check was added to the mark case, so its forced-colours reads cannot pass vacuously.
