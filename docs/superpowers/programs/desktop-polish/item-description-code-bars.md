# Item description without code bars (desktop polish wave 261)

On a decide item, the choices' accessible description is the recommendation's drawn why. Until this wave, a fenced block in
that why put its bar words into the description: the language label and the Copy button's name. This wave moves the
description to a hidden twin of the why that draws a fenced block as its code only. The visible why, its bar and its Copy
button are unchanged, and so are the session transcript and the Docs reader.

Each claim says whether it was **measured** (a test run, or a read in Chrome) or **inferred**.

## 1. What was measured on `main` (before)

A decide item whose recommendation's why is `Run this first:`, a fenced `npm test`, then `Then land it.`

| Reader | Fence with a language (`bash`) | Fence with no language |
|---|---|---|
| Chrome 1243, group "Your decision", description (both skins) | `Run this first: BASH Copy code npm test Then land it.` | `Run this first: TEXT Copy code npm test Then land it.` |
| jsdom, the group's accessible description | `Run this first: bash Copy npm test Then land it.` | `Run this first: text Copy npm test Then land it.` |

jsdom reads the Copy button's text (`Copy`), Chrome its `aria-label` (`Copy code`), and Chrome applies the bar's upper case
to the label. The transcript, the Docs reader and the summary projection put no bar words in any accessible name or
description (measured).

With a worded outside link in the same why, `main` already carried the link's host in the description (wave 200), and the
Chrome red on `main` read `Read the runbook (runbooks.example.com) first. Run this first: BASH Copy code npm test Then land it.`
(measured, both skins).

## 2. After

| Reader | Description (both fences) |
|---|---|
| Chrome 1243, both skins | `Read the runbook (runbooks.example.com) first. Run this first: npm test Then land it.` |
| jsdom | `Run this first: npm test Then land it.`; with a worded outside link, `Read the runbook(runbooks.example.com) first. …` (the quirk below) |

Measured: the Chrome cases below assert the exact string and none of `bash`, `BASH`, `text`, `TEXT`, `Copy`, `Copy code`.

The jsdom quirk: jsdom's accessible-name library trims each child's text before it joins them, so it drops the leading space
of the host span and reads `Read the runbook(runbooks.example.com) first.`. Chrome keeps the space. The jsdom cases that carry
a host therefore match with an optional space before the bracket, and the DOM text beside them pins the space. This is a
library artefact, never the rule (measured in both). It departs from the plan's exact string, so it is recorded as D-9882
(section 11).

## 3. The cure, and where it sits

No ARIA attribute takes a visible, reachable descendant out of an `aria-describedby` traversal, so a description that is
read from the visible why reads its bar. The coordinator's ruling (call 6013) took the hidden twin and rejected two other
placements:

- `aria-hidden` on the shared code block's bar or label: it would take the language and Copy out of the accessibility tree
  for every reader, so the transcript and the Docs reader would announce less and a screen reader could not reach Copy;
- an `aria-description` built from the drawn page: an ARIA 1.3 draft attribute with uneven support, and a walk of the page
  in delivery code.

The shared code block, which the transcript and the Docs reader also draw, stays as it is.

- `ItemMarkdown` (`pwa/src/lib/markdown.tsx`) takes one option, `twinId`. For a block text it draws the why's one parse outcome
  twice: once as today, then once inside `<div id={twinId} hidden>` through `ITEM_TWIN_COMPONENTS`, which is
  `ITEM_COMPONENTS` with one change: its `pre` draws `<pre><code>` of the code only, with no bar, no button and no highlight
  request. Every other component, anchors included, is the same reference as the item's (pinned).
- One parse feeds both drawings on both paths (call 6015, M2): on the main thread one memoised tree is rendered twice; on the
  worker path the one settled outcome is drawn twice, with no second job. A plain-text fallback (a pre-scan refusal, a text
  too wide, a worker outcome that is not a tree, a long why's first frame before the worker's first outcome) is drawn the
  same in both.
- The item screen (`pwa/src/ledgers/ItemView.tsx`) gives the id to the twin (`twinId={whyId}`) instead of the visible div;
  the choices' `aria-describedby` keeps pointing at it. The twin sits inside the `rec !== null` guard by construction.
- The main-thread tree is built by the same steps react-markdown takes (the same plugin list, the link step, then the raw step),
  and the raw-to-text walk is `rawToText`, which `markdownParse.ts` already owned and now exports. One owner of "raw HTML is
  drawn as text" stays (review round 1 of Task 1).
- The twin's `hidden` is the boolean attribute, never `until-found`.

Markdown is not a ring change: choosing a component table by a prop is drawing, so `markdown.tsx` stays a component module
(L4). Its new imports (`unified`, `remark-parse`, `remark-rehype`, and `rawToText` from `markdownParse.ts`) all point
inward or to libraries react-markdown already uses. The main thread builds the why's tree with react-markdown's own chain
rather than calling `parseMarkdown`, because react-markdown runs the link step before the raw step and `parseMarkdown`'s
measuring step can refuse a text the main thread draws today; the raw step itself stays `rawToText`'s.

## 4. The region holds the why twice, and why that is safe

The twin sits inside the visible why's box, after the text, so the region's raw text (`textContent`) holds the why twice, once
drawn with its bar and once as code only. It is safe because the twin is `hidden`:

- its computed `display` is `none` in both skins (measured in Chrome);
- it is not drawn, so it is not selected and `window.find` does not find it (measured: `land it` is found once);
- it is not in the accessibility tree: no unignored AX node has a backend id from its subtree (measured);
- it is not focusable: Tab from the visible link to a radio never lands inside it (measured);
- role queries skip hidden nodes by default, so the tree holds one `Copy code` button and one link named `the runbook`
  (measured, Chrome and jsdom).

Only a raw text read sees it, and no shipped code reads the region's text. Measured by a search: `ItemView.tsx` and
`markdown.tsx` read no `textContent` or `innerText`, and the region's class is named only by `ItemView.tsx` and the
stylesheet. Tests that read the region's text are scoped to the visible drawing, and no assertion was loosened.

## 5. Cost (S1)

- Main thread (a why of at most `CHAT_SYNC_MAX_BYTES`): one parse, memoised on the text and the splitter, and one extra render
  of that tree. A text with no twin (every other item text) keeps react-markdown's `<Markdown>` exactly as today.
- Worker path (a longer why): one job, as today; the settled tree is rendered twice. No second job, no second budget.

## 6. Readers unchanged

The pin: `ItemMarkdown` without `twinId`, `ChatMarkdown` and react-markdown over `DOC_COMPONENTS` each draw the bar with its
label and one `Copy code` button, and `CHAT_COMPONENTS.pre`, `ITEM_COMPONENTS.pre` and `DOC_COMPONENTS.pre` are
`SHARED_COMPONENTS.pre` (measured, `item-description-code-bars.test.tsx`, passes before and after the build). A parity case
also draws eleven samples (a fence, a worded outside link, raw HTML, a table, a list, a setext heading, an image, an autolink,
raw HTML in a list item, a top-level HTML block, an unsafe link with no splitter) with and without `twinId` and compares the
visible drawing byte for byte.

The golden diff is empty (measured): `git diff --stat 384beac8d5..HEAD -- pwa/test` lists two files only, the new
`pwa/test/item-description-code-bars.test.tsx` (291 lines) and `pwa/test/item-view.test.tsx` (86 lines changed). No golden file
and no census file is among them (the markdown golden test and its golden folder are untouched). `CodeBlock`, `SharedPre`,
`SHARED_COMPONENTS`, `CHAT_COMPONENTS`, `DOC_COMPONENTS`, `ChatMarkdown` and `ui/src/components/prose.css` are not edited.

## 7. Tests

| File | What | Result |
|---|---|---|
| `pwa/test/item-description-code-bars.test.tsx` (new) | the twin, parity, nested fence, links, table, worker path, one parse, follows the why, readers unchanged, inline | 36 passed. The first build's 31 were 24 red and 7 green before the code (review run 6207's reproduction on the merge base's source; the 21 this row once gave counted an earlier 28-case version). Fix round 1 added five, each red under its own mutant (section 8) |
| `pwa/test/item-view.test.tsx` | the choices' description, the twin is never a second copy, a long why, the amended link case | 123 passed (5 red before the screen edit); fix round 1 pins the radios' names in order in the two `wave 261` cases |
| `pwa/browser/item-reading.browser.test.ts` | six `wave 261:` cases per item, per skin; fix round 1's two-line fence (item 8), per skin | 68 of 68 passed at fix round 1's tip (66 before it); on `main` the first build's 66 were 12 failed and 54 passed |
| `pwa/browser/item-nav.browser.test.ts`, `item-wrap.browser.test.ts` | checks (S8) | 70 passed, 2 files (one run) |
| every `item-*`, `waiting*` file, `tsc --noEmit`, the markup, control, role, literal and contrast censuses | Task 2, Step 5 | passed (430 tests in the five census files) |

The Chrome cases, in both skins, for two items (a fence with `bash`, a fence with no language), each with a worded outside
link:
1. the description is exactly the string in section 2;
2. the radios' names are the options, ` Recommended` after the recommended one, then `Your own answer`;
3. the twin has `hidden === ''`, computed `display` `none`, and no unignored AX node has a backend id inside it;
4. exactly one unignored `Copy code` button and one unignored link named `the runbook`;
5. Tab from the visible link to a radio is never inside the twin;
6. `window.find('land it')` finds one match.

Cases 2, 4 and 6 are **pins**, green on `main` already (the radio names, one Copy code and one link, and `window.find`
described what must stay true, not what was broken); they were not red first and were accepted as pins. The three red-first
cases on `main` were the description, the twin's `hidden`, and the Tab walk; each runs for items 6 and 7 in both skins, so
3 × 2 × 2 = 12 red (review run 6207 reproduced the 12 failed and 54 passed on the merge base's source).

## 8. Mutants, each red (measured), each reverted

| # | Mutant | Red cases |
|---|---|---|
| T1 a | `pre: SharedPre` in the twin table (the bar drawn again) | 9: the fence cases (3), nested, links, the table pin, the long why, both "follows" cases |
| T1 b | the twin table from `SHARED_COMPONENTS` (no link components) | 2: links, table |
| T1 c | the twin's memo without `text` in its keys | 1: the description follows the text, main thread |
| T1 c | the worker twin frozen on its first settled tree | 1: the description follows the text, worker path |
| T1 d | a second `useParsedMarkdown` in `AsyncItemMarkdown` | 1: one parse, worker path (`called 2 times`) |
| T2 a | `twinId` removed from the item screen (the description points at nothing) | 6 in `item-view.test.tsx` |
| T2 b | `hidden` removed from the twin (jsdom) | 4: the amended link case, the bash and no-language fences, the M1 case (`expected 2 links to have a length of 1`) |
| T2 c | the description pointed back at the visible why | 5 in `item-view.test.tsx` |
| Chrome | `hidden` removed from the twin (`<div id={twinId}>`) | 16 of the 24 `wave 261` runs, below |

Chrome, `hidden` removed, `-t "wave 261"`: 16 failed, 8 passed. In both skins, items 6 and 7:
- the twin case: `the twin carries the hidden attribute: {..."hidden":null,"display":"block"}: expected null to be ''`;
- the Copy and link case: `unignored links named "the runbook": expected 2 to be 1`;
- the Tab case: Playwright's strict mode, the visible link's locator `resolved to 2 elements` (the twin's anchor is now in the tree);
- the `window.find` case: `matches of "land it" found from the top of the page: expected 2 to be 1`.

The description and radio-name cases stay green under this mutant, as they should: a visible twin still reads the same. The
four guards above are what catch it.

Fix round 1 (call 6086) wrote one case against each mutant review run 6207 found uncaught. Each mutant was applied with
the file tools, measured, and reverted, and each case was green again at the tip (jsdom 159 of 159 in the two files, Chrome
68 of 68):

| # | Mutant | Case written against it | Red under it |
|---|---|---|---|
| X1 | the raw step (`rawToText`) before the link step in `itemHast` | a parity sample whose why holds an address inside an HTML block, drawn through a splitter that finds addresses inside text (F1) | 1 of 159 |
| X2 | the twin's memo keyed `[note, text]`, without the link step | a rerender with the same text and a new splitter (F3) | 1 of 159 |
| X3 | the worker path's twin drawn from the tree before the link step | the worker path with a link splitter and a worded outside link, the description compared exactly (F2) | 1 of 159 |
| Y1 | `ITEM_TWIN_RENDER` without `urlTransform` | an unsafe link beside a safe one; the twin's anchors and URLs equal the visible ones (F4b) | 1 of 159 |
| Y2 | `ItemTwinPre` draws only the first code line | a two-line fence, both lines kept in order: jsdom (F4a) and Chrome item 8 | 1 of 159; Chrome 2 of 68 (one per skin) |
| F8 | the drawn options reversed in `ItemView.tsx` | the radios' names pinned in order, by index | 5 of 159 (the two `wave 261` cases, which only the new pin fails, and three older cases that also see the order) |

Two measured details. `httpsOnly` refuses a `javascript:` address itself, so Y1's case draws through a permissive test
splitter (`everyAddress`), leaving the twin's URL transform as the only guard. jsdom keeps the two-line fence's line break
in the description (`Run this first: npm ci\nnpm test Then land it.`), while Chrome reads it as a space
(`Run this first: npm ci npm test Then land it.`); each test pins its own engine's string.

## 9. Selection

Measurement: in Chrome, a selection over the visible why reads `Run this first:\n\nBASH\nCOPY\nnpm test\nThen land it.`

Inference: the bar is selectable text in every reader that draws it, so a person copying a selection from the transcript or the
Docs reader copies the same bar words. A cure changes that copy, so it is the coordinator's to rule, and it is out of this wave
(call 6013, point 2). Nothing here changes it.

## 10. The plain-text fallbacks

When a why falls back to plain text, the fence's text is drawn as written, so the fence's **language word** (`bash`) is
still part of the description. It is not a bar word: the bar is not drawn. There are four such states:
1. a pre-scan refusal;
2. a text too wide;
3. a worker outcome that is not a tree;
4. a long why's first frame, on the worker path before its first outcome settles (no last good tree yet). There
   `AsyncItemMarkdown` draws the bare plain text in both places, so for that frame the description is the raw Markdown, fence
   line included. It is transient, and no case holds that frame (review run 6207, F7). The sentence in `item-view-reading.md` says so, and it stays out of this wave (ruling S7, call 6015).

## 11. Departures

| Slug | What | Why |
|---|---|---|
| D-9862 (`item-view-reading-limit-sentence`) | this wave edits one sentence of `docs/superpowers/programs/desktop-polish/item-view-reading.md` (the "stated limit" sentence on the choices' description) | the brief keeps existing files under `docs/superpowers/programs/` untouched; ruling S7 (call 6015) asked for that one stale sentence to be amended, accepted in call 6017. Carried by a `Ledger-Edit:` trailer on the head commit of the push |
| D-9882 (`jsdom-host-space`) | the jsdom cases that carry a worded outside link's host match the description with an optional space before the bracket, where the plan names the exact string with the space | jsdom's accessible-name library drops the host span's leading space, and Chrome keeps it (section 2). The DOM text pins the space in jsdom, and Chrome pins the exact string. Found by review run 6207 (F5) |

The coordinator issued D-9862 and D-9882 (the latter in fix round 1, call 6086); the plan's Deviations found section defines
both.

### Other measured deviations from the brief

- A why of `'é'.repeat(1400)` is 2800 bytes, under `CHAT_SYNC_MAX_BYTES` (4096), so the long-why fixtures use characters of
  three bytes (`'€'.repeat(1400)`, 4200 bytes) or 2100 of two bytes, and the tests assert the byte length.
- `dom-accessibility-api` is not a declared dependency, so the tests use jest-dom's `toHaveAccessibleDescription`.
