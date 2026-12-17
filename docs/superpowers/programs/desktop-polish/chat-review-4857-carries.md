# Chat review 4857 carries

**Task note** · 2026-12-17 · Programme desktop-polish · wave 268 · ticket `visual-polish-r2-chat-review-4857-carries` ·
[Plan](../../plans/2026-12-17-chat-review-4857-carries.md)

The second review round of wave 228 (review run 4857, call 3227) left eight carries, F1 to F8. This wave re-measured each
on main, then closed the ones that still reproduce. This note keeps the evidence: what was measured, what each cure's case
read before and after, and the mutant that proves the case pins the cure.

## Measured on main

Base: main `9eaddc37e3`.

| Carry | On main |
|---|---|
| F1 | Reproduces. Mutating `AskOutcome`'s `useState(inPlace)` to `useState(false)` left the tool-activity and ask-live files green (83 cases). The one declined-ask case never grows its stretch. |
| F2 | Reproduces, both halves. The rule `p:has(> .msg-img-link, > .msg-img)` frees a sentence with an inline image (`p > text, a.msg-img-link, text`) and misses a linked image alone (`p > a > img.msg-img`, the link without the class). A plain image, a bare image address and a link to an image address all render `p > a.msg-img-link > img` and are freed correctly. |
| F3 | Half closed. Wave 237 holds the desk views to `stretch - well <= 40` (38 px in every desk view). The 768 view still checks only `well > proseWidth` (570 > 537). The 320 and 390 case has no premise that its paragraph wraps (17 and 14 lines). |
| F4 | Reproduces. No case opens a stretch of one mail fetch and then lets its fetched card join. |
| F5 | Reproduces. None of the 14 tool card stories passes `inPlace`. |
| F6 | Reproduces. `GenericToolCard` runs `useCallClock` in place, where no row draws it, beside the body's own clock. |
| F7, F8 | Reproduce. Three comments: the tool activity header, the in-place outcome row's stylesheet comment, and `ToolCard`'s `inPlace` doc ("again"). |

The measurement's F1 mutant was applied in the worktree itself, before the coordinator's rule that every mutant runs in a
scratch clone (call 6161). It was reverted by `git checkout` and nothing was committed. Every later mutant ran in a scratch
clone under the session temp root.

## Look changes

The coordinator ruled both (call 6161):

- A linked image alone in its paragraph takes the column, as a plain image does. Before, it read at the reading measure.
- A sentence with an inline image keeps the reading measure. Before, the whole sentence was freed to the column.

No other paragraph changes width. The markdown goldens change in one file, by hand: `images-https.html` lines 1 and 2,
the two image-only paragraphs, gain the class. Line 3, the sentence, is unchanged.

## Evidence

### F1 and F4: the in-place outcome and the fetched card's join

Both cases pin behaviour that main already has, so they are green on the base. What proves them is the mutant. Each
case runs in both skins, Refined and Instrument.

- F1, in `tool-activity.test.tsx`: "an opened declined question alone in its stretch keeps its outcome open, on the same
  nodes, when a second call joins (review 4857 F1)".
- F4, in `mail-rows.test.tsx`: "an opened stretch of one fetch keeps its output, and its focus, when the fetched card joins
  (review 4857 F4)".

Green at the tip: `tool-activity` and `mail-rows` together pass 160 cases.

Mutants, each run in the scratch clone over `tool-activity`, `ask-live` and `mail-rows` (176 cases):

- **M1:** `AskOutcome`'s `useState(inPlace)` becomes `useState(false)`. Two cases go red: the new F1 case, in both skins,
  and nothing else. Before this wave the same mutant left all 83 cases of `tool-activity` and `ask-live` green.
- **M4:** `oneCall` drops `&& item.mail.length === 0`. Four cases go red: the new F4 case in both skins, and the existing
  "every mail line, closed and open, single and a run, holds the words it shows in its name" in both skins.

### F5, F6, F7 and F8: the in-place card's clock, its stories and three comments

The row of `GenericToolCard` moved into `ToolCallRow` with its markup unchanged. `ToolCallRow` owns the row's clock, so a
card drawn in place no longer runs a clock for a row it does not draw. The new cases are in `tool-card-in-place.test.tsx`.

Red on the base: 3 failed and 1 passed.

- The F6 case failed with `expected 2 to be 1`: a running in-place card ran two timers more than a finished one.
- The stories case failed: no `InPlace` story existed.
- The third red was the draft of the case "a call drawn in place stops its clock when its result arrives". It asserted
  a difference of 1, so it read 2 on the base. As committed, the case pins the count before the result at exactly
  `finished + 1` and the count after it at exactly `finished`.
- The ordinary card's case passed, as a pin should.

Green at the tip:

- The new file passes 4 of 4.
- `tool-activity`, `tool-well`, `ask-live` and `design-system-boundary` pass.
- `contrast` passes 390. In the seven-file batch it failed once, at load near 12, on the case "a callout variant's label
  hue is made invisible against its own tint", and passed when run alone.
- `ui`'s `npm test` (tsc over the stories) exits 0.
- `control-census` passes in the scratch clone, which has the server package installed.

Mutants:

- **M6:** `GenericToolCard` calls `useCallClock` again, its result unused. Measured at `b0c5d6c7d3`, over the new file,
  `tool-activity`, `tool-well` and `ask-live` (107 cases). Two cases go red: the F6 case, and "the ordinary card keeps its
  row clock".
- **M5:** the `InPlace` story loses `inPlace: true`. One case goes red: "the stories draw both in-place cards (review 4857
  F5)".

The comments:

- The tool activity header says an opened stretch of one call draws its card in place, with no row of its own. That card
  is a call's input and result, an answered ask's card, or an unanswered ask's outcome.
- The in-place outcome row's stylesheet comment says it is a label, not a control: no hover, no focus ring, the default
  cursor, and the tap-height line kept.
- `ToolCard`'s `inPlace` doc no longer says "again".

### F2, the renderer half: an image-only paragraph is marked

`CHAT_COMPONENTS` gains a `p` arm. It adds the class `msg-img-only` to a paragraph whose children are all images, by
`isImageOnlyParagraph`. The paragraph may also hold whitespace and hard breaks. The image decision is one predicate,
`drawsAsImageLink`, which chat's `a` arm and the new paragraph check both read. Both render paths pass the same
components: the main thread's react-markdown, and `renderHast` for a message over the sync size. The item renderer does
not change.

The new cases are in `chat-image-paragraph.test.tsx`.

Red on the base: 8 failed and 4 passed.

- Failed: the class name's export, a plain image, a bare image address, a link to an image address, a linked image, two
  images on two lines, the image-only paragraph of a mixed reply, and the worker path.
- Passed: the sentence with an inline image, a refused image, a link with words and an image, and a paragraph of text.

Green at the tip: 12 of 12, then a worker-path linked-image case added after review.

The golden:

- With the cure in place and the golden not yet edited, `markdown-golden` failed on `images-https` at exactly lines 1 and
  2. Each read `<p>` where the renderer now writes `<p class="msg-img-only">`.
- Both lines were edited by hand, and the test's header names the change. It is green after the edit.
- No golden was regenerated.

Other checks:

- `render-hast` and `chat-links` pass.
- `tsc --noEmit` in `pwa` exits 0.
- `literal-census` and `markup-census` pass in the scratch clone. `markup-census`'s "reads markup at all" timed out twice
  at load near 12. It passed alone on the base, and at the tip at load near 4.5.

Mutants, over `chat-image-paragraph` and `markdown-golden` (186 cases):

- **M2a:** the `p` arm always returns a plain paragraph. Nine cases go red: every case that expects the mark, and the
  `images-https` golden.
- **M2c:** `isImageOnlyParagraph` stops counting a linked image. Two cases go red: "a linked image alone is marked" and
  "a linked image alone is marked on the worker path too".

The stylesheet half is held until another wave of this programme lands its change to the same files. It covers the rule
that selects the class, the chat-width case, and the browser measures with M2b. Until then the old rule in `chat.css`
still applies, so no width changes yet.

<!-- filled task by task -->
