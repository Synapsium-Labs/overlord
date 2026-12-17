# Chat review 4857 carries: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the eight carries of review run 4857 (desktop polish wave 228, round 2) that still reproduce on main: pin
the in-place ask outcome and the fetched-card growth, mark an image-only paragraph in the renderer and select the mark in
the stylesheet, tighten two loose browser checks, give the in-place cards stories, drop the in-place card's idle clock,
and correct three comments.

**Architecture:** Every change stays in its present owner. The image decision is one predicate in `pwa/src/lib/markdown.tsx`
beside `isImageUrl` and `isRefusedChatImageSrc`, read by chat's `a` arm and by a new `p` arm in `CHAT_COMPONENTS`, which both
render paths (react-markdown on the main thread, `renderHast` for the worker's tree) already pass. The stylesheet selects the
paragraph's class instead of its children. The in-place card's row becomes its own small component that owns the row's clock,
so a card drawn in place runs one clock, the body's.

**Tech Stack:** React 19, react-markdown 10 with hast, vitest (jsdom), the browser leg (vitest + playwright-core, Chrome),
Storybook stories typechecked by `ui`'s `npm test`.

**Spec:** the wave brief (run 6251, delivery 65909) and the programme ledger `docs/superpowers/programs/desktop-polish.md`
(wave 228 review round 2, run 4857; call 3227); the measurement mailed as `measured` (mail 65924). Measured base: main
`9eaddc37e313aee5ea6f40b72025b9013ee94450`.

## Measured on main (the base)

| Carry | On main | This plan |
|---|---|---|
| F1 | reproduces: `AskOutcome`'s `useState(inPlace)` mutated to `useState(false)` leaves `tool-activity` and `ask-live` green (83 cases) | Task 2 |
| F2 | reproduces: `p:has(> .msg-img-link, > .msg-img)` frees a sentence with an inline image and misses a linked image (`p > a > img.msg-img`) | Task 1 |
| F3 | half closed: the desk views hold `stretch - well <= 40` since wave 237; 768 still holds only `well > proseWidth`; the 320 and 390 case has no lines premise | Task 4 |
| F4 | reproduces: no case opens a one-call fetch stretch and then lets its fetched card join | Task 2 |
| F5 | reproduces: no story passes `inPlace` | Task 3 |
| F6 | reproduces: `GenericToolCard` calls `useCallClock` in place, where no row draws its clock | Task 3 |
| F7, F8 | reproduce: three comments | Task 3 |

## Global Constraints

- Every test and typecheck runs as `ccrc test -- <command>` from inside the package, vitest with `--maxWorkers=2`, in the
  foreground. The browser leg needs a short temp root: `TMPDIR=$HOME/.cc-tmp/r268` (Chrome refuses the session's temp root as
  a socket path too long). Never bare `npx vitest`.
- No change of look except the image-only paragraph: a paragraph with text keeps the reading measure; an image-only paragraph
  takes the column, as today. The one widening: a linked image alone in its paragraph, which today reads at the measure, takes
  the column like the plain image (F2(b)). The one narrowing: a sentence with an inline image, which today is freed to the
  column, goes back to the reading measure (F2(a)). Both are the coordinator's ruled look (call 6161) and the note names both.
- The markdown goldens are never regenerated. The one reviewed change is `pwa/test/golden/markdown/images-https.html` lines 1
  and 2 (the two image-only paragraphs gain the class), edited by hand and named in `markdown-golden.test.tsx`'s header.
- Red first: each cure's case is red on the base and green at the tip, and a named mutant of the cure turns it red. Record red,
  green and every mutant in the task note `docs/superpowers/programs/desktop-polish/chat-review-4857-carries.md`.
- Every mutant runs in a scratch clone under the session temp root, never in the worktree (call 6161): after the task's
  commit, `git clone` this branch to `$TMPDIR/mut268` (the session temp root, not the short browser root), `npm ci` in its
  `ui/` then its `pwa/`, apply each mutant there, run its file there through `ccrc test`, revert it there with
  `git checkout -- <literal path>`, and remove the clone by its literal path when the task's mutants are done. (Measurement's
  F1 mutant ran in the worktree before this rule; it was reverted, nothing was committed, and the note records it once.)

## Order (call 6161)

Another wave of this programme changes `pwa/src/session/chat.css` and `pwa/browser/session-polish.browser.test.ts`. Until
the coordinator mails that it has landed, build Task 2, Task 3 and Task 1's renderer half (Steps 1, 2, 3, 5 and the jsdom
arms of Step 8's M2a and M2c) only, and claim and edit neither of those files nor `pwa/test/chat-width.test.ts`. On that mail:
`git merge` main into this branch, claim those three paths, then Task 1 Steps 4 and 6 with the rest of Step 8, then Task 4.
Reaching that point before the mail, mail the coordinator a wait question rather than editing them. F3's desk half is closed
by wave 237 (measured: `stretch - well` 38 px in every desk view), and the note records it so; Task 4 builds only the 768
bound and the narrow-pane premise.
- Edit tree files only through the file tools (Edit/Write), never a shell rewrite. Commit on `ws/polish-chat-4857-carries-268`.
- Public repository: no private names, hosts, absolute paths or tracker ids in code, comments, commits or the note.
- A departure is written in the task note as `D-TBD-<short-slug>` with its reason; no number is invented.
- Every subagent brief carries, word for word: "Remove only literal paths you have written out, never a path held in a
  variable or built by a command, a glob after a `cd`, or a path inside `bash -c`. Leave temporary directories to the reaper,
  or name them in full." and "The approval surface's deny matches names in plain prose, not only commands, so a note, a
  heredoc or a mail never names the approval files (the verifier script, the signing keys, the approval client verb or the
  approvals route): describe them in words."

## Review Focus

1. Two images in one paragraph, separated by a hard break or a space: image-only, so the column (Task 1 case).
2. A refused image alone (a relative or `data:` source), which chat draws as link text or alt text: not an image, so the
   paragraph keeps the measure (Task 1 case).
3. A link whose text is words and an image (`[see ![i](https://e/i.png)](https://e/p)`): not image-only (Task 1 case).
4. A message over `CHAT_SYNC_MAX_BYTES`, drawn from the worker's tree through `renderHast`: marked exactly as the main-thread
   path marks it (Task 1 case).
5. An in-place running call whose result arrives: its one clock stops, no interval left behind (Task 3 case).

---

### Task 1: F2, the renderer marks an image-only paragraph and the stylesheet selects the mark

**Files:**
- Modify: `pwa/src/lib/markdown.tsx` (beside `isImageUrl`; `CHAT_COMPONENTS`)
- Modify: `pwa/src/session/chat.css` (the rule after the prose measure rule, `.chat-item .msg-assist > p:has(...)`, and its comment)
- Create: `pwa/test/chat-image-paragraph.test.tsx`
- Modify: `pwa/test/chat-width.test.ts` (the case "a paragraph holding an image keeps the column")
- Modify: `pwa/test/golden/markdown/images-https.html`, `pwa/test/markdown-golden.test.tsx` (header comment only)
- Modify: `pwa/browser/session-polish.browser.test.ts` (`measureReading`, the wave 228 measure case)

**Interfaces:**
- Produces, in `pwa/src/lib/markdown.tsx`:
  - `export const IMAGE_ONLY_PARAGRAPH = 'msg-img-only'` (the class).
  - `export function drawsAsImageLink(href: string | undefined): href is string`: `isImageUrl(href) && !isRefusedChatImageSrc(href)`.
    Chat's `a` arm calls it in place of its inline condition (one decision, two readers).
  - `export function isImageOnlyParagraph(node: HastElement): boolean`: true when the paragraph has at least one image child
    and every child is an image, whitespace-only text, or a `br`. An image child is one of: an `img` the `img` arm draws as an
    image (`!isRefusedChatImageSrc(src)`, `src` read as the arm reads it); an `a` whose `href` `drawsAsImageLink`; an `a` whose
    children, whitespace text aside, are exactly one such `img` (a linked image). Pure; reads only `node`.
  - `CHAT_COMPONENTS.p`: `p({ node, ...props })` returns `<p {...props} />` unchanged, or with `IMAGE_ONLY_PARAGRAPH` added to
    `className` when `node !== undefined && isImageOnlyParagraph(node)`. No other paragraph's markup changes.

- [ ] **Step 1: Write the failing cases** in `pwa/test/chat-image-paragraph.test.tsx`, rendering through `MessageBubble` under
  `withSyncHighlight` as `markdown-golden.test.tsx` does and reading each `.msg-assist > p`:
  - `'a plain image alone is marked'`: `![a chart](https://example.com/chart.png)` → `p.msg-img-only`.
  - `'a bare image address alone is marked'`: `https://example.com/shot.png` → marked.
  - `'a link whose address is an image is marked'`: `[the render](https://example.com/r.png)` → marked.
  - `'a linked image alone is marked'`: `[![badge](https://example.com/b.svg)](https://example.com/page)` → marked.
  - `'two images on two lines are one image-only paragraph'`: two plain images joined by a hard break (`\\` then newline), and
    joined by a space → marked.
  - `'a sentence with an inline image is not marked'`: `See ![icon](https://example.com/i.webp) in prose.` → no class.
  - `'a refused image alone is not marked'`: `![x](x.png)` and `![x](data:image/png;base64,AA)` → no class.
  - `'a link with words and an image is not marked'`: `[see ![i](https://example.com/i.png)](https://example.com/p)` → no class.
  - `'a paragraph of text is unchanged'`: `Just words.` renders `<p>Just words.</p>`.
  - `'the worker path marks it the same'`: the plain image and the sentence, each padded past `CHAT_SYNC_MAX_BYTES` the way
    `chat-links.test.tsx` drives its over-threshold case, give the same class decisions.
- [ ] **Step 2: Run** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/chat-image-paragraph.test.tsx` from
  `pwa/`. Expected: the five marked cases red (no class), the unmarked ones green. Record in the note.
- [ ] **Step 3: Implement** the Interfaces above in `markdown.tsx`; the `a` arm's condition becomes `drawsAsImageLink(href)`.
- [ ] **Step 4: Change the stylesheet rule** to `.chat-item .msg-assist > p.msg-img-only { max-width: none; }`, same place
  (after the prose rule), its comment saying the renderer marks an image-only paragraph (`isImageOnlyParagraph`) and that a
  paragraph with text keeps the measure. Update `chat-width.test.ts`'s case to the new selector and title ("an image-only
  paragraph keeps the column").
- [ ] **Step 5: Goldens.** Hand-edit `images-https.html` lines 1 and 2 to `<p class="msg-img-only">`; line 3 (the sentence)
  stays. Add one sentence to `markdown-golden.test.tsx`'s header: this wave's reviewed list is that one file, two paragraphs.
- [ ] **Step 6: Browser.** In `measureReading`, replace the hand-built figure with the renderer's own markup: node-side, render
  four paragraphs (plain image, bare address, linked image, the sentence) with `renderToStaticMarkup` of `MessageBubble`
  under `withSyncHighlight` (imported from `../test/highlightTestStore`), pass the HTML strings into `page.evaluate`, parse each
  in a `<template>`, remove every `src` and set `width=2400 height=8` on each `img` (nothing is fetched), append the paragraph
  to the reply, measure its width, remove it. `Reading` gains `images: { plain, bare, linked, sentence }` widths. In the
  768/1280/1440 case: each of `plain`, `bare`, `linked` within 1 px of `column`; `sentence` within 1 px of `proseWidth`. The
  sentence check discriminates only where the prose is narrower than the column: keep the existing 768 premise
  (`proseWidth < column - 40`) and add the sentence check there; in the desk views assert it too (it is the cap either way).
  The old `image` field goes.
- [ ] **Step 7: Run** the jsdom file, `chat-width`, `markdown-golden`, `render-hast`, `chat-links`, `markup-census`,
  `control-census`, then the browser file filtered `-t "measure"` with the short temp root. Expected: all green.
- [ ] **Step 8: Mutants** (after the commit, in the scratch clone of Global Constraints: each applied there, its file run
  there, reverted there; the clone removed by its literal path afterwards): M2a the `p` arm returns `<p {...props} />`
  always → the five marked jsdom cases and the browser `plain`/`bare`/`linked` checks red; M2b the stylesheet rule back to
  `p:has(> .msg-img-link, > .msg-img)` → `chat-width` and the browser `sentence` and `linked` checks red; M2c the linked-image
  arm dropped from `isImageOnlyParagraph` → `'a linked image alone is marked'` and the browser `linked` check red. Record.
- [ ] **Step 9: Commit** `fix(chat): mark an image-only paragraph in the renderer, and free only that from the measure (desktop polish wave 268)`.

### Task 2: F1 and F4, pin the in-place outcome and the fetched-card join

**Files:**
- Modify: `pwa/test/tool-activity.test.tsx` (beside the case "a declined question alone in its stretch draws its outcome in place")
- Modify: `pwa/test/mail-rows.test.tsx` (in "a fetched card belongs with its fetch", per skin)

**Interfaces:** consumes the existing helpers (`transcript()`, `list`, `rowsOf` in `tool-activity`; `fetchMail`, `envelopeOf`,
`user` in `mail-rows`). No source change.

- [ ] **Step 1: F1 case** `'an opened declined question alone in its stretch keeps its outcome open, on the same nodes, when a second call joins (review 4857 F1)'`:
  the declined ask (`t.call('AskUserQuestion', …, true)`), rendered busy, row opened; read the `.tool-ask-well` element; then
  `t.call('Read', …)` and rerender. Assert: the row is still `aria-expanded="true"`; the ask's outcome row is now a button with
  `aria-expanded="true"`; the well read before is still connected and its text unchanged.
- [ ] **Step 2: F4 case**, per skin, `'${skin}: an opened stretch of one fetch keeps its output, and its focus, when the fetched card joins (review 4857 F4)'`:
  events `user`, then the fetch call's `tool_use` alone (no result) rendered busy through `ChatListInner`; open the row; focus
  the input well; then add the `tool_result` whose text is `envelopeOf()` and rerender. Assert: the row stays open; the call's
  card now draws its own `.tool-row` with `aria-expanded="true"`; the input well read before is connected and still
  `document.activeElement`; one `.mail-card` is in `.tool-activity-body`.
- [ ] **Step 3: Run** both files. Expected: green on the base (these are pins of present behaviour; their red is the mutant).
- [ ] **Step 4: Mutants** (after the commit, in the scratch clone of Global Constraints: applied there, run there, reverted
  there; the clone removed by its literal path afterwards): M1 `AskOutcome`'s `useState(inPlace)` → `useState(false)` (in `ui/src/components/tool-card.tsx`) →
  the F1 case red, then reverted; M4 `oneCall` drops `&& item.mail.length === 0` (`pwa/src/session/toolActivity.ts`) → the F4
  cases red, then reverted. Also record which existing cases each mutant reds, to show the new case is the one that pins it.
- [ ] **Step 5: Commit** `test(chat): pin the in-place ask outcome and the fetched card's join on growth (desktop polish wave 268)`.

### Task 3: F5, F6, F7 and F8, the in-place card's clock, its stories and three comments

**Files:**
- Modify: `ui/src/components/tool-card.tsx` (`GenericToolCard`; `ToolCard`'s `inPlace` doc)
- Modify: `ui/src/components/tool-card.css` (the `.tool-ask-outrow--in-place` comment)
- Modify: `ui/src/components/tool-card.stories.tsx`
- Modify: `pwa/src/session/toolActivity.ts` (header, the line on a stretch of one call)
- Create: `pwa/test/tool-card-in-place.test.tsx`

**Interfaces:**
- Produces, inside `tool-card.tsx` (not exported): `function ToolCallRow({ use, result, settled, expanded, onToggle }: { use: ToolUseEvent; result?: ToolResultEvent; settled: boolean; expanded: boolean; onToggle: () => void }): ReactNode`,
  the row button moved out of `GenericToolCard` unchanged in markup, owning its `useCallClock`. `GenericToolCard` keeps its
  `expanded` state and draws `<ToolCallRow>` only when not in place; it no longer calls `useCallClock`.
- Stories: `InPlace` (a finished Bash call, `inPlace: true`) and `AskNoAnswerInPlace` (`AskNoAnswer`'s args plus `inPlace: true`).

- [ ] **Step 1: Failing cases** in `pwa/test/tool-card-in-place.test.tsx`:
  - `'a running call drawn in place runs one clock (review 4857 F6)'`: under `vi.useFakeTimers()`, render `<ToolCard use inPlace />`
    with no result and record `vi.getTimerCount()`; render the same call with a result in place and record it; assert the
    difference is 1 (base: 2).
  - `'a call drawn in place stops its clock when its result arrives'`: rerender the running in-place card with its result;
    the count falls to the finished card's.
  - `'the ordinary card keeps its row clock'`: the closed, running, not-in-place card's count minus the finished one's is 1, and
    its row still shows the elapsed label.
  - `'the stories draw both in-place cards (review 4857 F5)'`: read `ui/src/components/tool-card.stories.tsx` as text; the
    export blocks `InPlace` and `AskNoAnswerInPlace` each exist and hold `inPlace: true`, the second an `AskUserQuestion` use
    with a result.
- [ ] **Step 2: Run** the file. Expected: F6's first case red (difference 2), the stories case red; the others green.
- [ ] **Step 3: Implement** `ToolCallRow` and the two stories (each with a CHECK doc line, as the file's other stories have:
  no row, the body or the outcome open, no second disclosure).
- [ ] **Step 4: Comments (F7, F8).** `toolActivity.ts` header: an opened stretch of one call draws the call in place, its
  card with no row of its own: a call's input and result, an answered ask's card, or an unanswered ask's outcome. `tool-card.css`:
  the in-place outcome row is a label, not a control: no hover, no focus ring, the default cursor, and it keeps
  `.tool-ask-outrow`'s tap-height line so the outcome sits where its row would. `tool-card.tsx` `inPlace` doc: drop "again"
  ("once the host draws it as an ordinary card, `inPlace` false, when a second member joins").
- [ ] **Step 5: Run** the new file, `tool-activity`, `tool-well`, `ask-live`, `design-system-boundary`, `control-census`,
  `contrast`; then `ccrc test -- npm test` in `ui/` (its typecheck over the stories). Expected: green.
- [ ] **Step 6: Mutants** (after the commit, in the scratch clone of Global Constraints: applied there, run there, reverted
  there; the clone removed by its literal path afterwards): M6 `GenericToolCard` calls `useCallClock` again (result unused) → the F6 case red; M5 the
  `InPlace` story's `inPlace: true` removed → the stories case red. Revert each; record.
- [ ] **Step 7: Commit** `fix(ui): an in-place tool card runs one clock, and both in-place cards have stories (desktop polish wave 268)`.

### Task 4: F3, the two loose browser checks

**Files:**
- Modify: `pwa/browser/session-polish.browser.test.ts` (the wave 228 measure case and the narrow-pane case)

- [ ] **Step 1:** In the 768/1280/1440 case, hold every view to `m.stretch - m.well <= 40` (measured 38 px in all twelve
  views), removing the 768 arm's `well > proseWidth`. In the 320/390 case add the premise
  `expect(m.lines, 'not vacuous: the paragraph wraps').toBeGreaterThan(3)` before the width checks (measured 17 and 14).
- [ ] **Step 2: Run** the browser file `-t "measure"` with the short temp root. Expected: green.
- [ ] **Step 3: Mutants** (after the commit, in the scratch clone of Global Constraints, browser runs with the short temp
  root: applied there, run there, reverted there; the clone removed by its literal path afterwards): M3a a stylesheet line capping the tool well short of the stretch but wider than the prose at 768
  (`.tool-activity .well { max-width: calc(100% - 60px); }`, measured to land between the two) → the 768 views red where the
  old check stayed green (record both runs); M3b the fixture `PARAGRAPH` cut to eight words → the narrow-pane case red on its
  premise. Revert each; record.
- [ ] **Step 4: Commit** `test(chat): the tool well takes the stretch at every width, and the narrow case proves its paragraph wraps (desktop polish wave 268)`.

### Task 5: the note, the whole run, one push

- [ ] **Step 1:** Complete `docs/superpowers/programs/desktop-polish/chat-review-4857-carries.md`: the measured table, per
  carry the red and green evidence and its mutants, the reviewed golden change, any `D-TBD-<slug>`.
- [ ] **Step 2:** From `pwa/`: the full jsdom suite (`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2`), the PWA
  typecheck (`ccrc test -- npx tsc --noEmit`), the contrast gate file, and `session-polish.browser.test.ts` whole with the
  short temp root; from `ui/`: `ccrc test -- npm test`. Record the first full run's word for the wave-done's `suite:` line.
- [ ] **Step 3:** Commit the note; push once; open the draft PR naming the ticket `visual-polish-r2-chat-review-4857-carries`
  in words.

## Deviations found

- **D-9911** (m3a-cap-value): Task 4's mutant M3a, `calc(100% - 60px)`, capped the tool well below the prose width at 768,
  so the old check failed as well and the mutant could not tell the two checks apart. It ran as `calc(100% - 20px)`, between
  the prose width and the stretch less 40px. Only the mutant's value changed: no product or test code moved for it. The task
  note, `docs/superpowers/programs/desktop-polish/chat-review-4857-carries.md`, holds both runs.
