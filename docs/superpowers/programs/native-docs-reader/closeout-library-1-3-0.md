# Wave 130: the console on the reader library 1.3.0 (native Docs reader)

The task note of wave 130 (run 6364): option C's console half of the fragment-mark plan,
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

The pin's provenance step and the registry signature audit read the lock (the provenance script takes the version and integrity
from it, and the pipeline runs the audit after the console's install), so CI measures them on every run whose console leg is not
skipped, this branch's included; they are not recorded by hand here (fix round 1, review 6398 F6).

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

## Point 3: the arrival is the library's (D-9950, D-9951)

The bridge (`pwa/src/docs/reader/bridge.ts`) opens every frame at the fragment as handed, an anchor included, and sends no `goto`
at a frame's `ready`; at `ready` it delivers the command held for it, if any, and tells the input. The opening travels as a hash
(`Opening`, `NO_OPENING`): a frame replaced before its `ready` hands its hash to the next, an anchor riding reader mode's swap opens
the frame the swap mounts, and a frame replaced after its `ready` opens with none, so the stored place wins. `frameArrival`,
`FrameArrival`, `NO_ARRIVAL` and their regular expressions are deleted from `pwa/src/docs/fragmentMark.ts`, which keeps the plain
view's decoder, target and mark. Two comments in `pwa/src/docs/ReaderFrame.tsx` that said the bridge flashes at `ready` say what is
true now (comments only; the file was claimed for them).

A held Back (D-9951): the library marks the opening place while the document opens, and the held Back then moves the reader away.
D-9533 kept the place being left unmarked by sending the Back instead of the console's flash; the console sends no flash now, and
the library offers no option to withhold its opening mark (the frame's seed takes a closed set of keys). Reasoned, not measured:
a held-Back row in a later Step 0 is ticketed, `close-fu-mark-held-back-and-reader-mode-rows` (see "Known limits").

**Removed cases, and what pins the behaviour now.** From `pwa/test/docs-fragment-mark.test.ts`, the describe "the reader frame's
arrival (plan §3, option A, D-9348)", ten cases, with `frameArrival`: "a comment anchor under a heading opens AND flashes the
heading, so the frame lands on it once"; "a heading id opens as written and flashes itself"; "a lone anchor, one in a list item or
a quote, and one with nothing after it open as before and flash nothing"; "CONTROL: a fragment that names nothing opens as before
(decoded once) and flashes nothing"; "a percent-encoded anchor under a heading opens the heading by its own id"; "reads the
library's own form as text: escaped heading text, a look-alike in code, a footnote, a quote, the first id"; "an anchor under a
heading whose slug is empty (`## ???` is `id=""`) opens as before and flashes nothing"; "an anchor under a heading whose id is
outside the fragment grammar opens at the anchor, as before, and flashes nothing"; "a heading id written percent-encoded in the
address is found by its decoded id, and flashed by it"; "no script in the html runs while it is read". From
`pwa/test/docs-fragment-mark-frame.test.tsx`: "an anchor under a heading whose id is outside the library's grammar opens at the
anchor and sends no goto" (review 5001 G1), since no grammar reaches an opening now. What pins it now: the landing and the mark
are the library's, pinned in the wave's browser file (`pwa/browser/docs-fragment-mark.browser.test.ts`: a heading id, an anchor
under a heading, a lone anchor, the drawer, reduced motion, a same-page link); the console's side, that every frame opens at the
hash as handed and is sent no `goto` at `ready`, is pinned by the frame file's cases on the real bridge (ten of its twelve; two
mount a stub handle); decoding once
stays pinned by "the one decoder" and the frame file's body cases.

**Changed cases.** The frame file's cases now expect the hash as handed (`g-2`, never `goal-two`) and no `goto` at any `ready`; "a
held Back the frame refuses" now expects nothing after it. In the browser file: reduced motion now pins the mark showing, held
still (D-9347's limit is lifted); a same-page link to an anchor pins its heading landed on and marked, not the anchor's span; new,
a lone anchor marks the paragraph after it (that paragraph ends the document, so it lands at about 543 px with the scroll at the
document's end, which the case pins), and at 650 px an arrival leaves the frame's bar alone, against a CONTROL that names nothing.

**Mutation rows of the plan's §6.** Retired with the code they guarded: M4 to M9 and M33 (the arrival decision and the grammar
handed to it), M20, M22, M23, M25, M34 and M35 (the console's flash at `ready`, held until `ready`, riding a swap, before a held
command, and on both arms of a swap that does not mount). What pins each behaviour now: M4 and M5, the library (the browser file's
anchor and heading cases) and, for the console, the frame file's first case; M6, reversed by 1.3.0, the browser file's lone-anchor
case; M20, M22, M23, M25, M34 and M35, the frame file's "no `goto` at `ready`" cases, with the held-Back pair; M7, M8, M9 and
M33, nothing in the console, which reads no html and hands no grammar now: the library's own opening decides (its tests), and the
browser file's CONTROL `#no-such-place` pins that nothing is marked. M21, M24, M26, M27 and M28 are re-measured at the new tip in
"Fix round 1" below (M28's case shows less than its row said). Two new mutants of the bridge, each measured on the frame file and restored from git: a
`goto` of the opening's hash sent at `ready` with nothing held, red, 7 failed of 12; the first frame opened at the heading's id
for an anchor (`goal-two` for `g-2`), red, 3 failed of 12. Against the old bridge and fragment mark the new frame file fails 9 of
12, and the browser file fails 1 of 21, the 650 px bar case; the lone-anchor, link-to-anchor and reduced-motion cases pass on the
old bridge too, because they pin the library's 1.3.0 behaviour, which the old jump only repeated.

## Point 4: `{ holdBar: false }`

No change. After point 3 the only `goto`s the console sends are a Back and a Forward, which return the reader to a place and mark
none, so no surviving host jump marks a place, and 1.3.0's `goto(id, from, { holdBar: false })` is used nowhere.

## Point 5: the focus back on the link (D-9278)

1.3.0 gives the focus back to a link the reader activated with the keyboard once the host's link sheet is cancelled. Measured on
the pin before any edit: the drawer's case "a link opened with Enter inside the frame, which holds the focus: no focus moves
before the sheet, and after Cancel the frame has it" (`pwa/browser/docs-drawer-ways-in.browser.test.ts`) failed at both widths at
its last read, `expected 'outside' to be 'body'`: the frame's own active element after Cancel was the link. The console has no
workaround of its own for D-9278 to remove (wave 89 measured it and changed nothing; `focusIfAway` is D-9277's fix for another race
and stays). The case is re-pinned to the library's give-back: while the sheet is open the frame's own active element is still its
body (Chrome's focusout at the sheet's open, unchanged), now asserted; after Cancel it is the link. With the old last expectation the
case fails 2 of 2 (both widths); re-pinned it passes 2 of 2, and the file 116 of 116.

## Point 6: Mermaid for a page (D-9952)

`MOCKUP_MERMAID_FRONT` (`pwa/src/docs/mockup/modules.ts`) is `mermaidPageModule(MOCKUP_MERMAID_BUILD_KEY)`, the library's text for
the build's key (786 characters, plain ASCII, no `<`); the console's own module text is deleted, and `MOCKUP_MERMAID_FRONT_CHARS`
is still its length. The coordinator's six conditions (call 6472), as built:

1. The Docs scans' library-homes row for the frame entry (`pwa/test/docs-scans.test.ts`, `LIBRARY_HOMES`) admits that one file by
   exact path. A planted frame import in `load.ts`, a sibling file, `exportMockup.ts` or `MockupView.tsx` is red (`library:/frame`).
2. In that file the frame entry gives the one value name, `mermaidPageModule`: a new rule, `library:frame-names`, refuses every
   other form of import from it. As built first, its eleven planted forms were added after the real import, so the rule's
   "second use" check answered for all of them and its per-form checks went unmeasured (review 6398 F1); fix round 1 rebuilt the
   case, below, where the measured table is. The first measurement stands for what it says: with the rule off, 1 of the 3 then
   new cases failed; with the home row removed, all 3.
3. `pwa/test/mockup-load.test.ts`'s case that pinned the console's text verbatim now pins that the constant equals the library's
   function for the key, that the length constant is derived, and that the text is plain ASCII with no `<`; with the old text put
   back it fails, 1 of 127. The case that pinned the old text is removed with that text; the library's own tests hold its text.
4. The main bundle. The mockup code is the `load` chunk, which the entry chunk imports statically, so it is part of the main
   bundle. Built before and after point 6 (the same tree but for that commit): the entry chunk is 799 311 bytes in both; the `load`
   chunk grows from 50 727 to 51 723 bytes, +996 (gzip 18 154 to 18 508); everything the entry reaches statically (47 chunks) grows
   from 2 893 803 to 2 894 799 bytes, +996 (gzip 929 785 to 930 145, +360). The library code kept is `mermaid-page.js` alone, the
   function and its text: the frame entry's appearance module, which the package declares as having side effects, is not in it
   (none of its names or frozen tables are in the chunk, and the lazy bridge chunk moved by 1 byte). The import alone, bundled by itself from
   the installed package, is 1 383 bytes, 683 gzipped; in the chunk it replaces the console's own module text. No size check
   bounds the main bundle (see "For the ledger"), so none moved and none was added.
5. D-9952 records the departure from the W8a plan's "Library imports" constraint. What stays true: the library's host entry and its
   asset strings reach the main bundle only through `ReaderFrame.tsx`'s two dynamic imports, and the scans' "Library imports" case
   still pins that.
6. The scans file was claimed for the row.

In the browser (`pwa/browser/docs-mockup-libraries.browser.test.ts`, "Mermaid's defaults in the frame"): the five cases there pass
unchanged on the library's module, "the import alone draws" (drawing on load, `dagre` read back from Mermaid's configuration)
among them, and the `elk` page still gets the build's own error, word for word. New: a mindmap keeps its own layout (cose-bilkent;
drawn as mindmap nodes, with none of the dagre graph's groups) while the site configuration says `dagre`; a swimlane-beta keeps its
own swimlane layout (a swimlane cluster drawn); the page's options win (a flowchart that names `swimlane` is drawn with it, one that
names `dagre` keeps it). The mindmap and swimlane cases fail against the console's old text, which put `dagre` into the page's own
options and so overrode their layouts: with the old text put back, 2 of the file's 24 cases fail (the mindmap and the
swimlane-beta cases), and the page-wins case and the five existing cases pass on both texts. The page-wins case passes on both and
pins the library's behaviour, not this change.

No cap charges the module's length beyond the build's charge for each write: `frameCap.ts` carries no listed term since D-9485.

## Point 7: budgets

One budget moved, by the release's own growth only. `BASE_SRCDOC_CHARS` in `pwa/browser/frame-cost.browser.test.ts`, the reader
frame's size at the library's pin with no hosted appearance, goes from 840 371 to 852 527. The arithmetic: 1.3.0's frame growth
is the bootstrap 54 + the default enhance bundle 1 670 + the reader stylesheet 10 432 = 12 156, and the library's own
`frameDocument` over one document, built from the 1.2.0 and the 1.3.0 package, grows by exactly that for the default layout (and by
exactly each layout's own sum for the other four: classic 12 109, editorial 12 120, guided 12 123, review 12 148; the frame's
policy and the guard do not change). The console's growth budget over it (`MAX_SRCDOC_GROWTH`, the faces and the appearance) does
not move, and each layout's BASE stays derived. The ten srcdoc budget rows pass. No other budget or cap reads the library's
assets.

## Known limits

- A held Back (D-9951): the place just jumped to is marked from landing until the held Back moves the reader away; the tail shows
  only if that place is still on screen after the Back. Reasoned from the code, not measured.
- Reader mode (D-9950): the host stays hidden until `ready` and two more animation frames, and the library starts its mark at
  landing, so an arrival in reader mode can lose the start of the fade. Reasoned from the order of the bootstrap, not measured.
- Both are to be measured as rows of a later Step 0, ticketed `close-fu-mark-held-back-and-reader-mode-rows`.

## For the ledger

- The library's changelog for 1.3.0 states the enhance bundles' growth as 2 179 to 2 226 bytes; the published files grow by
  1 623 to 1 670, each 556 under, the size of the grammar growth its 1.2.0 section describes. Recorded for the library's next
  change (the coordinator filed the ticket).
- D-9951 departs from D-9533: read the spec's `goto` row with the dated paragraph of 2026-12-18 (the opening place is marked while
  a held Back is waiting).
- Wave 97's merged note, `docs/superpowers/programs/native-docs-reader/w97-fragment-arrival-mark.md`, is not edited. Its
  corrections: its reduced-motion limit (D-9347) and its two limits on a lone anchor and on a same-page link to an anchor are
  lifted by 1.3.0; the console's flash at `ready` it describes is gone (D-9950).
- No size check bounds the console's main bundle; point 6 adds 996 bytes to it. None was added.
- `pwa/src/lib/printAllow.ts` names 1.2.0 as the source of the print vocabulary it copies. Left as it is: that is still where it
  came from, the file is outside this wave, and 1.3.0 did not move `print.css`.
- Outside this wave's bounds, each left as it is and each now stale in one sentence:
  - `docs/superpowers/specs/2026-11-20-native-docs-reader-mode-design.md`, "The default layout, always": it says the frame
    "opens where that frame was going, the arrival's flash with it" (amended 2026-12-04; wave 97). The hash travels now and the
    console sends no flash (D-9950).
  - `docs/superpowers/specs/2026-11-03-reader-lab-design.md`, row A17: it says the lab's files sit "under `docs/reader/` because
    that is `./frame`'s one home (M8.10)". D-9952 adds a home outside `docs/reader/`, `docs/mockup/modules.ts`.
  - `docs/superpowers/plans/2026-10-31-native-docs-reader-w8a-reader-frame-core.md`, the "Library imports" constraint
    ("`/frame` only under `docs/reader/`"): D-9952 names the departure there, but this list did not.
  - `pwa/browser/reader-mode.browser.test.ts`: its header and its describe ("screen pages, on the real 1.2.0 release (XR2.3)")
    name 1.2.0 as the release the cases run on; they run on 1.3.0 now.
  - `pwa/browser/reader-mode-lab.browser.test.ts`: a describe titled "... on the 1.2.0 release" is a historical Step 0 title and
    can stay.
  - `pwa/browser/reader-attempts.ts` and `pwa/test/reader-attempts.test.ts` describe "pinax-lib 1.2.0"'s font wait. That is
    history, and its text was not re-checked at 1.3.0, whose bootstrap and enhance bundles moved.
  - `pwa/browser/reader-frame.browser.test.ts`: the comment over its font-wait case names "pinax-lib 1.2.0"; the same as the
    line above, not re-checked at 1.3.0.
  - `docs/superpowers/programs/native-docs-reader/lib1-libraries.md`, "Mermaid": the front module it describes (an `initialize`
    at import with `layout` and `state.layout` set to `dagre`, `dagre` added to a later `initialize` where the page named no
    layout, and `init` and `mermaidAPI.initialize` meeting the ELK error) is gone. The library's `mermaidPageModule` sets the
    site configuration instead, so a mindmap and a swimlane-beta keep their own layouts and the page's options still win (D-9952).
  - `docs/superpowers/programs/native-docs-reader/closeout-programme-documents-and-place.md`, "The held Back" (D-9533): it
    describes the held Back sent instead of the console's flash, so the place being left is not marked. Since D-9951 the
    library marks the opening place while the document opens, then the Back moves the reader away. Read it beside the spec's
    dated paragraph of 2026-12-18.
- The package declares the frame entry's appearance module as having side effects, and the bundler still leaves it out of a chunk
  that imports only `mermaidPageModule`; the narrower entry the coordinator filed for the library would remove the
  question.

## Fix round 1 (review 6398)

The review read `377601d0d5` ("can land: yes", 1 Important, 6 Minor); the coordinator sent back F1, F3 to F7 and accepted F2 as
D-9951 records it.

- **F1, the planted forms (point 6, condition 2).** In `pwa/test/docs-scans.test.ts` each planted form now REPLACES the modules
  file's one frame import line (the line is asserted to occur once), so each is the file's first use of the frame entry and the
  rule's own checks decide it; each form is its own case. Eighteen forms, the first the real line growing a second name
  (`import { mermaidPageModule, parseAppearance } …`); the others: a second name first, another name alone, an empty list, a
  side-effect import, a namespace, a default alone, a default and the name, a type import of another name, a type import of the
  one name, the one name as a type element, the name aliased, another name aliased to the one name, an import-equals, a re-export,
  a star re-export, a type re-export and a dynamic import. The unaliased duplicate (the real line, then the same line again) is a
  case of its own, and the file as it stands, copied, is clean in a third. Measured on the first shape of the rule, five checks
  no form reached: `!use.value` and `use.dynamic` (each only repeated a later check: an `import type` is the clause's type-only
  flag, and `export type` and `import()` are not import declarations), `clause.isTypeOnly` behind `!use.value`, `bindings ===
  undefined` behind the default-name check, and `el === undefined` behind the length check. The first two are deleted with their
  comment; the default-name check now follows the bindings check; the length check and its index read are one destructure,
  `[el, ...more]`. The rule answers the same for every input, the home row is not widened, and no check is loosened. Each check
  then deleted alone, on the 22 cases of the point 6 group (each mutant restored, the file confirmed unchanged by git after):

  | Check in `frameNamesHit` | Mutant | Red of 22 | The case red |
  |---|---|---|---|
  | `!firstUse` | never true | 1 | the duplicate after the real import |
  | `!ts.isImportDeclaration(n)` | the node cast instead | 0 | none: an equivalent mutant (a node of another kind has no import clause, so the next check answers the same); kept to narrow the type for the checker, and its comment says so |
  | `clause === undefined` | deleted | 1 | a side-effect import (the scan throws) |
  | `clause.isTypeOnly` | deleted | 1 | a type import of the one name |
  | `bindings === undefined` | deleted | 1 | a default alone (the scan throws) |
  | `!ts.isNamedImports(bindings)` | deleted | 1 | a namespace (the scan throws) |
  | `clause.name !== undefined` | deleted | 1 | a default and the name |
  | `el === undefined` | deleted | 1 | an empty list (the scan throws) |
  | `more.length > 0` | deleted | 1 | the real import growing a second name |
  | `el.isTypeOnly` | deleted | 1 | the one name as a type element |
  | `el.propertyName !== undefined` | deleted | 1 | another name aliased to the one name |
  | `el.name.text !== …` | deleted | 1 | another name alone |

  Where the scan throws, the case is red by the throw rather than by a wrong answer. The whole file: 225 of 225.
- **F3, reader mode.** D-9950's entry in the plan now says what a person sees in reader mode, reasoned and not measured; one line
  under "Known limits" here names the ticket.
- **F4, three ledger lines.** Added under "For the ledger": the libraries note's Mermaid sentences, the reader-frame browser file's
  1.2.0 font-wait comment, and the programme-documents note's held Back. No merged note is edited.
- **F5, the rows that stayed.** Re-measured on the frame file's 12 cases at the new tip, each mutant restored:

  | Row | Mutant at the new tip | Red of 12 |
  |---|---|---|
  | M24, a frame replaced before its `ready` hands its hash on | the replacement opens with no hash (`asked ?? NO_OPENING`) | 1 |
  | M26, the opening is spent at `ready` | not spent (`unreached = null` deleted) | 1 |
  | M21, the first frame opens at the input's hash | the old mutant (the document mounted as it came) is now the shipped code; the mutant now is the first frame opened at no hash | 5 |
  | M27, a same-page reopening opens at the anchor as handed | the old mutant is now the shipped code; the mutant now is the reopening opened at no hash | 1 |
  | M28, a mount with no `onPlace` sends no `goto` | the `onPlace` check in `send` deleted | 0 |

  M28's case can show now only that a mount with no `onPlace` opens at the hash as handed and is sent no `goto` at `ready`, which
  is true of every mount; it never calls `goto`. The `onPlace` check in `send` is pinned by `pwa/test/reader-bridge.test.ts`
  instead: with that mutant, 2 of 105 red. The case is unchanged. The plan's §9 says the same.
- **F6, provenance.** One line under "The contract": CI measures the provenance step and the signature audit from the lock.
- **F7, `deliver`.** It returns nothing now, and the comment that excused the boolean is gone. No behaviour changed; the frame
  file's 12 cases, `reader-bridge`'s 105 and `reader-frame`'s 99 pass.
- **F2** stands as D-9951 says; its row and F3's are ticketed for a later Step 0, `close-fu-mark-held-back-and-reader-mode-rows`.
- **The red browser shard** of the first push (the Runs and claims tab's two long-task cases, 224 and 302 ms against 200): the
  review found no path from this change to that screen, and the coordinator read the same 390 px case red on `main`'s merge queue
  on 2026-12-10 without it. The case and its budget are untouched; this round's push runs the full suite again, and the wave-done
  says what it measured.

## What ran

**Before the second push (fix round 1), on its last code commit**, the same set again, each file alone through `ccrc test`,
`--maxWorkers=2`, with CPU pressure on the box between about 5 and 80% and the shared test slice at its memory cap:

- All 57 unit files of the set passed. Among them: `docs-scans` 225 (19 new cases), `docs-fragment-mark-frame` 12,
  `reader-bridge` 105, `reader-frame` 99, `mockup-load` 127, `mockup-policy` 156, `delegation-words` 18 and
  `refusal-literal-ratchet` 2. The one exception was `reader-lab-scans`, which failed 3 of 34 three times. Each failure was a 5 s
  case timeout on its three whole-tree parses, with the file taking 43 to 57 s against 7.7 s before. With a 60 s case timeout it
  passed 34 of 34. A control on the previous tip's tree, in scratch, run alternately with the new tip:
  - previous tip: 3 failed at 35 s, CPU pressure 48%;
  - new tip: 34 passed at 12 s, CPU pressure 28%;
  - previous tip: 34 passed at 7 s;
  - new tip: 34 passed at 9 s.
  So the failure follows the box's load, not the change.
- The browser files of the set passed, with the same counts as before. `docs-mockup-libraries` failed to start once, when the slice's
  memory cap killed a process ("no test files found"); alone it passed 24 of 24.
- `tsc --noEmit` in the console was clean.
- The whole-tree guards passed, with the same counts as before. Two exceptions, each passing on its re-run:
  - `deviation-refs` ran after this round's one fetch of `origin/main`, at `055060f4a6`.
  - `single-definition` failed 1 of 2 035, a 20 s timeout in `advance-switches`, which passed 53 of 53 alone.
  - `rings` was killed by the slice's memory cap, and its twelve files then passed one by one.

**Before the first push**, on that push's last commit, each file alone through `ccrc test`, `--maxWorkers=2`, in the foreground, with
the box's load between about 7 and 23.

- The console's unit files (jsdom), every file touched and every reader and mockup file: `reader-pin` 6, `docs-fragment-mark` 7,
  `docs-fragment-mark-frame` 12, `docs-fragment-mark-leaf` 8, `reader-bridge` 105, `reader-frame` 99, `mockup-load` 127,
  `mockup-export` 77, `mockup-libraries` 14, the other eleven mockup files and the thirty-three other reader files, all green, the
  two built-output files (`reader-built` 9, `mockup-libraries-built` 5), and `docs-scans` 206. One red on a first run: `mockup-policy`
  failed 2 of 156, both timing cases (P4's 2 s bound at 2 257 ms, and P1 reversed at the 5 s case timeout) at load 17; alone, 156
  of 156.
- The browser files: `docs-fragment-mark` 21, `docs-drawer-ways-in` 116, `reader-frame` 61, `reader-places` 10, `frame-cost` 19
  passed with 1 expected fail and 42 skipped (the measured-only rows), `docs-mockup-libraries` 24, `docs-mockup` 23,
  `docs-mockup-export` 20, `docs-mockup-worst-case` 3 passed with 2 skipped (the rows that run only while the cap is grown),
  `mockup-loader` 6. `reader-layouts` failed 1 of 74 on its first run, a page load past its 90 s wait (`loadLeaf`); that case alone
  passed, and the whole file again passed 60 with 14 skipped.
- The console's compile check (`tsc --noEmit`): clean.
- The whole-tree guards: in the console, `delegation-words` 18 and `refusal-literal-ratchet` 2; in the server, `deviation-refs` 35
  (after one fetch of `origin/main`), `anchors` 9, `citations` 4, `topology-clean` 65, `ownership` 15, `oss-metadata` 30,
  `module-format` 4, `hibernate-census` 13, `delegation-census` 41, `coord-policy-rings` 25, `growth-check` 63 with 3 skipped,
  `ccd-line-citations` 2, `single-definition` and `rings` as directories. Those two directories failed on their first run, 6 of
  2 035 and 2 of 138, every one a test or hook timeout at load 23; the seven files alone passed (`advance-switches` 53,
  `docs-ring` 89, `relay-callers` 11, `vocabularies` 176, `watcher-store-port` 23, `fastify-l4` 5, `outward-edges` 8). The ledger
  guard, run locally against `origin/main`, passes (its layout arm included).

## What a person sees

Opening a link to a place in a document, on the Docs page or in the session drawer, lands on that place and marks it once, as
before; a link to a comment anchor lands on its heading, as before. Now it also does what it did not: a link to a lone anchor marks
the paragraph after it; with reduced motion turned on the mark shows, held still, instead of nothing; a same-page link inside a
document to an anchor lands on its heading instead of leaving the heading just above the window; and at a width between 600 and
700 px the reader's bar no longer pops up and stays up after the document opens. After a keyboard-opened link's sheet is cancelled,
the focus is back on the link. An interactive page that draws Mermaid diagrams draws them as before, and a mind map or a swimlane
diagram now keeps its own layout instead of being drawn as a flowchart.
