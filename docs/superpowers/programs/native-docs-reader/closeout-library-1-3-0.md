# Wave 130: the console on the reader library 1.3.0 (native Docs reader)

The task note of wave 130 (run 6364, ticket `close-e13-reader-library-1-3-0`): option C's console half of the fragment-mark plan,
`docs/superpowers/plans/2026-12-04-docs-fragment-arrival-mark.md` §3. Base: `main` at `5ac27f7135`. Every test ran through
`ccrc test`, one file at a time, `--maxWorkers=2`; the browser files ran in the box's shared Chrome over the production build.

## The contract: the library's changelog

The published package carries no changelog file (its `files` list names none), so section 1.3.0 was read whole from the
library's public repository at the signed tag `v1.3.0`. Checked against the installed manifest (`assets/assets.json`) and
against the 1.2.0 package's manifest, fetched beside it:

- The eight hashes the changelog names as moved are the eight that moved: `frame/bootstrap.js`, the five enhance bundles
  (`frame/enhance.js`, `-classic`, `-editorial`, `-guided`, `-review`), `frame/reader.css` and `reader.css`. Every other entry
  (the guard, the layout sheets, `print.css`, the faces, both Mermaid builds) is byte for byte as at 1.2.0.
- The growth it states holds for the bootstrap (54 bytes, 32 681 to 32 735) and both reader sheets (10 432 bytes each). For the
  enhance bundles it states 2 179 (`enhance-classic.js`) to 2 226 bytes (`enhance.js`); the manifest and the files measure
  1 623 to 1 670 (classic 1 623, editorial 1 634, guided 1 637, review 1 662, default 1 670): each 556 bytes under the
  changelog's figure. The budgets below are re-pinned to the measured bytes, which are inside the changelog's numbers.

## Step 0: what the library's opening does alone, and what the console's jump at ready adds

Measured on the built console (1.3.0 pinned), in the box's Chrome, by a probe of 27 rows that asserts nothing and was removed
after (it is not committed). Two builds of the same tree: **A**, the console as on `main` (the bridge opens a frame at
`frameArrival`'s answer and sends `goto(id)` at that frame's `ready`), and **B**, the library alone (the bridge opens every frame
at the fragment as written and sends no `goto` at `ready`: one local edit of the bridge, restored from git after the run). The
document: thirty goals, each `## Goal n` with `<!-- id:g-n -->` on the next line, a lone anchor before the last paragraph, a link
to another document and a link to this very page spelled with its file name. Samples every 50 ms for 2.6 s from the frame's
first drawn heading: `h` the heading's top in the frame's window, `y` the frame's scroll, in px.

| Row | Width | Library alone (B) | What the console's jump at ready adds (A against B) |
|---|---|---|---|
| A heading id, `#goal-20`, a direct load | 1280 | lands: h 62, y 5547; the heading marked once (the `flash` class, about 1.7 s); no focus; address `#goal-20`; no history entry | repeats the jump to the same place: no movement (one `y`), no second mark (one period), no focus, no history entry |
| | 390 | h 14, y 6442; marked once | the same: nothing added |
| A comment anchor under a heading, `#g-20` | 1280 | opens at `#g-20` and lands **on the heading** (h 62, the anchor at 131), the heading marked once; address `#g-20` | opens at `#goal-20` instead (D-9348's rule) and jumps there again: the same landing, the same one mark |
| | 390 | h 14 (the anchor at 74), y 6442 | the same: nothing added |
| A lone anchor, `#lone` | 1280 | opens at it; **the paragraph after it is marked** (top 543), y 7678 | nothing: the console sends no jump for a lone anchor |
| | 390 | the paragraph marked (top 627), y 8940 | nothing |
| The drawer, a session link at `#g-20` | 1280 | h 62, y 5553; the heading marked once | the same landing and mark: nothing added |
| | 390 | h 14, y 6469 | nothing added |
| A same-page reopening (`goals.md#g-5` inside the frame) | 1280 | the new frame lands on the heading (h 62, the anchor at 131), y 1568; marked once; address `#g-5` | the same: nothing added |
| | 390 | h 14, y 1731 | nothing added |
| The drawer's Previous, back to `#g-20` from another document | 1280 | re-arrives: h 62, y 5553; marked once | the same: nothing added |
| | 390 | h 14, y 6469 | nothing added |
| The page's Back to an arrival's place | 1280 | restores h 62, y 5547; nothing marked | the same |
| | 390 | restores h 14, y 6442; nothing marked | the same |
| Each row above with reduced motion | 1280, 390 | the same landings, and **the mark shows**: the heading (the paragraph, for the lone anchor) holds the library's tint still, a ground and an 8 px ring of the same colour (`color(srgb 0.921 0.945 0.925)` in the light skin), then it goes; the page's Back marks nothing | the same: nothing added |
| The bar, a heading id and an anchor, scrolled 400 px at 0.4 s and again at 2.4 s | 650 | the frame's bar stays hidden at both scrolls (the opening holds nothing) | **the bar is shown at about 0.15 s and held**: the scroll at 0.4 s leaves it shown, the one at 2.4 s hides it. This is the bar hold of the console's `goto` (review 4954 F8) |
| CONTROL, `#no-such-place` | 650 | nothing marked; the first scroll hides the bar (at 0.45 s and 0.59 s in the two runs) | nothing |

At 1280 and 390 no row shows the bar hold: the page and the drawer draw ccrc's bar there, and the frame draws none (as wave 97
measured).

So the library alone gives the plan's result on every row, and where the plan had limits it now gives more: a lone anchor's
place is marked, and reduced motion shows the mark. The console's jump at ready repeats a jump the library has already made and
adds one thing a person can see, the bar held at a width between 600 and 700 px. No row differs from the plan in what a person
sees, so no stop was mailed.
