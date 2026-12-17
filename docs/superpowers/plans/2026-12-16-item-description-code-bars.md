# The choices' description without a code block's bar words: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a decide item, the choices' accessible description (the recommendation's drawn why) stops carrying a fenced
block's bar words (its language label and Copy), while the visible why, its bar and its Copy stay as they are.

**Architecture:** No ARIA attribute can take a visible, reachable descendant out of an `aria-describedby` traversal, so the
description moves to a hidden twin of the why (the coordinator's ruling, call 6013, option (c)). `ItemMarkdown` takes one
block-text option, `twinId`: it then draws the why's one parse outcome twice, once as today and once, after it, inside
`<div id={twinId} hidden>` through a component table whose fenced block draws its code only. One parse feeds both drawings on
every path (call 6015, M2), so the twin cannot disagree with the visible why. The shared `CodeBlock`, `SHARED_COMPONENTS`,
`CHAT_COMPONENTS` and `DOC_COMPONENTS` do not change, so the session transcript and the Docs reader draw, announce and copy
exactly what they do on main.

**Tech Stack:** React 19, react-markdown 10.1, unified, vitest + jsdom (dom-accessibility-api), vitest browser leg
(playwright-core, Chrome 1243 over CDP).

**Spec:** the wave brief (run 6191, programme desktop-polish, wave 261, ticket `item-description-code-bars`), the coordinator's
rulings (call 6013: the cure and its pins; call 6015: M1, M2, S1 to S8), and the task note
`docs/superpowers/programs/desktop-polish/item-view-reading.md` (the paragraph on the choices' accessible description;
wave 200's row for review 4219 F7). The measured report is mail 65090.

## Measured on main (384beac8d5)

Decide item, recommendation's why `Run this first:` + a fenced `npm test` + `Then land it.`:

| reader | with a language (`bash`) | without a language |
|---|---|---|
| Chrome 1243, group "Your decision", description (both skins) | `Run this first: BASH Copy code npm test Then land it.` | `Run this first: TEXT Copy code npm test Then land it.` |
| jsdom, `computeAccessibleDescription(group)` | `Run this first: bash Copy npm test Then land it.` | `Run this first: text Copy npm test Then land it.` |

jsdom reads the button's text (`Copy`), Chrome its `aria-label` (`Copy code`), and Chrome applies the bar's upper case to the
label; every description case refuses all four (`bash`/`BASH`, `text`/`TEXT`, `Copy`, `Copy code`). The transcript, the Docs
reader and the summary projection put no bar words in any accessible name or description.

Measured before this amendment, on a scratch page (not a build step): a group described by a `hidden` div holding
`<p>Run this first:</p><pre><code>npm test</code></pre><p>Then land it.</p>` reads `Run this first: npm test Then land it.`
in Chrome 1243 and in jsdom (blocks joined by a space in both); the hidden div's computed `display` is `none`, and
`window.find('land it')` finds nothing in it.

**Observation, out of this wave (call 6013, point 2):** text selected across the visible why carries the bar's words
(Chrome: `Run this first:\n\nBASH\nCOPY\nnpm test\nThen land it.`). It is the same in the transcript and the Docs reader, so a
cure would change their copy; the task note records the measurement and the inference.

## Cost (S1)

- Main thread (a why of at most `CHAT_SYNC_MAX_BYTES`): one parse, memoised on the text and the splitter, and one extra render
  of that tree. A why with no twin (every other item text) keeps react-markdown's `<Markdown>` exactly as today.
- Worker path (a longer why): one job, as today; the settled tree is rendered twice. No second job, no second budget.

## Global Constraints

- The description stays the drawn why under the item's own link rule: a worded outside link's host is carried, the address a
  link opens is named (wave 200, review 4236 U6, review 4292 F3). The twin keeps its anchors (call 6015, M1 ruling).
- A summary keeps its marks; the choices' name, order and act do not change; the group's name stays `Your decision`.
- The session transcript and the Docs reader are unchanged: `CodeBlock`, `SharedPre`, `SHARED_COMPONENTS`, `CHAT_COMPONENTS`,
  `DOC_COMPONENTS`, `ChatMarkdown`, the golden files and `ui/src/components/prose.css` are not edited.
- The twin's `hidden` is the boolean attribute (empty value), never `until-found`.
- Choosing a component table by a prop is drawing, not policy: `markdown.tsx` stays L4 (a component module), and no ring is
  bent (S8).
- Fixtures are made-up values with neutral names (`lane-a`, `project-a`, `example.com` hosts).
- Tests and typechecks run only through `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the
  foreground. The browser leg needs `TMPDIR` set to a short folder under `~/.cc-tmp` (Chrome refuses a long socket path) and
  `CCRC_CHROME` naming the Chrome 1243 binary.
- Red first for every case below: each is run and seen red before the code that turns it green.
- The repository is public: no private names, hosts, absolute paths or tracker ids in code, commits, notes or the PR.
- A departure is written `D-TBD-<slug>` in the task note; the coordinator allocates.

## Review Focus

1. A why whose fenced block sits inside an ordered-list item (block quotes are off in the item profile, S3): the twin draws
   the same nesting and reads the code without the bar. Task 1 (`nested`).
2. A why with a worded outside link AND a fenced block: the description carries the host and the code, no bar words, and the
   twin's link is never reachable or announced. Tasks 1, 2 and 3.
3. A why too long for the main thread (the worker path): one job feeds both drawings, and a changed why moves both. Task 1
   (`worker path`, `one parse`, `follows`), Task 2 (the item page's long why).
4. Page-wide queries meeting the twin: it sits inside the visible why's box, after the text, so the region's `textContent`
   holds the why twice. Every item file runs whole; a query that meets the twin is scoped, never loosened (role queries skip
   hidden nodes by default).
5. Copy still reachable exactly once: the visible why keeps its bar, label and one button named `Copy code`; the twin adds
   none. Tasks 2 (jsdom) and 3 (Chrome, both skins).

**Execution order (S2):** Task 3 Steps 1 and 2 (the Chrome cases, red on main) come first, then Tasks 1 and 2, then the
rest of Task 3.

---

### Task 1: `ItemMarkdown` draws a bar-less twin from the same parse

**Files:**
- Modify: `pwa/src/lib/markdown.tsx` (the item section: its header comment, `ITEM_COMPONENTS`'s neighbours,
  `SyncItemMarkdown`, `ITEM_RENDER`, `AsyncItemMarkdown`, `ItemMarkdownProps`, `ItemMarkdown`)
- Create: `pwa/test/item-description-code-bars.test.tsx`

**Interfaces:**
- Produces:
  - `ItemMarkdownProps.twinId?: string`: for a block text, `ItemMarkdown` also draws, after the text and inside the same
    highlight store, `<div id={twinId} hidden>` holding the same outcome drawn through `ITEM_TWIN_COMPONENTS`; a plain-text
    fallback (pre-scan refusal, too wide, a worker outcome that is not a tree) is drawn the same in both. Ignored for an inline
    text (say so in the prop's comment). Absent: the drawing is byte for byte today's.
  - `ITEM_TWIN_COMPONENTS: Components` (exported) = `{ ...ITEM_COMPONENTS, pre: ItemTwinPre }`, where `ItemTwinPre({ children })`
    draws `<pre><code>{codeBlockParts(children).raw}</code></pre>`: no bar, no button, no highlight request.
  - The main-thread twin path: one memoised hast tree from react-markdown's own pipeline (`unified().use(remarkParse)
    .use(ITEM_REMARK_PLUGINS).use(remarkRehype, { allowDangerousHtml: true }).use(<the link step>)`, `runSync(parse(text))`,
    then each `raw` node becomes a `text` node of its value, as react-markdown's `post()` does), keyed on `[text, rehype]`,
    rendered by `renderHast` with `ITEM_RENDER` and with `{ components: ITEM_TWIN_COMPONENTS, urlTransform:
    defaultUrlTransform }`. The pre-scan and the cell bound run once, before it, as in `SyncItemMarkdown`.
  - The worker twin path: `AsyncItemMarkdown`'s one `linked` tree (or its one plain outcome) drawn twice.

- [ ] **Step 1: Write the failing tests** in `pwa/test/item-description-code-bars.test.tsx`. Draw through `withSyncHighlight`
  (`test/highlightTestStore`), inside a container beside a probe `<div role="group" aria-label="g" aria-describedby="d">`, with
  `twinId="d"`. Let `BAR_WORDS = ['bash', 'BASH', 'text', 'TEXT', 'Copy', 'Copy code']`; every description assertion is
  exact and also refuses each of them. `FENCE = 'Run this first:\n\n```bash\nnpm test\n```\n\nThen land it.'`.
  - `the twin draws a fenced block as its code only`: for `FENCE`, for the same with no language and with
    ```` ```made-up-lang ````: `computeAccessibleDescription(probe)` is `'Run this first: npm test Then land it.'`; the twin
    holds no `.code-block-bar`, no `button` and exactly one `pre`, whose text is `npm test`; the twin's `hidden` attribute is
    `''`; the visible drawing before it still holds one `.code-block-bar` and one button named `Copy code`.
  - `the visible drawing is unchanged by the twin` (the parity pin for the new main-thread path): for each of `FENCE`, a worded
    outside link plus a fence, raw HTML (`<b>x</b> and <script>y</script>`), a two-column table, a list, a setext heading and a
    `#` line, an image, an autolink, the container's HTML with `twinId` and the twin element removed equals the container's
    HTML without `twinId`.
  - `nested` (S3): `'1. Run it:\n\n   ```bash\n   npm test\n   ```\n'`: the twin holds exactly one `pre` whose text is
    `npm test` and no `.code-block-bar`; the same text without `twinId` draws one `.code-block-bar` labelled `bash`.
  - `links keep the item rule`: `'Read [the runbook](https://runbooks.example.com/x) first.\n\n```bash\nnpm test\n```'` with
    a local copy of `item-markdown.test.tsx`'s `httpsOnly` splitter (it is not exported; that file is not edited): the description is `'Read the runbook (runbooks.example.com) first. npm test'`; the twin holds one anchor
    whose `href` equals the visible one; `getAllByRole('link')` over the container returns one link (S6's twin, M1's count).
  - `the twin table differs from the item table only in its code block` (S6): every key of `ITEM_TWIN_COMPONENTS` except `pre`
    is the same reference as `ITEM_COMPONENTS`'s, the key sets are equal, and `ITEM_TWIN_COMPONENTS.pre !==
    SHARED_COMPONENTS.pre`.
  - `worker path` (S4): a why over `CHAT_SYNC_MAX_BYTES` (`'é'.repeat(1400)` before `FENCE`), with the real parser wrapped
    (`vi.fn<MarkdownParser>(async (src, opts) => parseMarkdown(src, opts.profile))`, as `item-markdown.test.tsx` does): after
    it settles, the description is the long run then `'Run this first: npm test Then land it.'` exactly, the twin holds one
    `pre` with `npm test` and no bar, and the visible drawing holds one bar.
  - `one parse` (M2): on the worker path the wrapped parser is called once per text with a twin, never twice; on the main
    thread a spy on the link splitter sees one run per text, never two.
  - `the description follows the why` (M2, call 6013): re-render with a changed why, on both paths (short, then long): the
    description is the new text, never the old one.
  - `the default and the other readers keep the bar` (readers-unchanged pin, S5): `ItemMarkdown` without `twinId`,
    `ChatMarkdown`, and react-markdown over `DOC_COMPONENTS` (`src/docs/DocMarkdown.tsx`, inside a highlight store) each draw
    `.code-block-bar` with the label and one button named `Copy code`; `CHAT_COMPONENTS.pre`, `ITEM_COMPONENTS.pre` and
    `DOC_COMPONENTS.pre` are `SHARED_COMPONENTS.pre`.
  - `inline text ignores the twin` (S8): `<ItemMarkdown text="a `b`" inline twinId="d" />` draws no element with id `d`.
- [ ] **Step 2: Run** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/item-description-code-bars.test.tsx`.
  Expected: every twin case FAILS (no twin is drawn; `ITEM_TWIN_COMPONENTS` is not exported, so the file fails to import:
  first run it with that import stubbed to `ITEM_COMPONENTS` to see each case red one by one, and record the reds); the
  readers-unchanged case PASSES.
- [ ] **Step 3: Implement** in `markdown.tsx`, as the Interfaces block says. One comment at `ItemTwinPre` naming wave 261 and
  why (the description must not read the bar; the transcript and the Docs reader never take this path). Amend the item
  section's header comment (S7) to name the twin. No new provider: the twin sits inside `ItemMarkdown`'s own highlight store
  and needs none of its own (S8).
- [ ] **Step 4: Run** the new file, then `test/item-markdown.test.tsx`, `test/markdown-golden.test.tsx`,
  `test/code-block.test.tsx`, `test/docs-markdown.test.tsx`, `test/item-parity.test.tsx`, `test/render-hast.test.tsx`.
  Expected: all PASS. Then `git status --short -- pwa/test` lists no golden file (the measured empty diff, S5).
- [ ] **Step 5: Mutants**, each recorded red against a named case: (a) `ItemTwinPre` replaced by `SharedPre` in
  `ITEM_TWIN_COMPONENTS` (bar drawn in the twin again); (b) the twin table without the link components (`{ ...SHARED_COMPONENTS,
  pre: ItemTwinPre }`); (c) the twin keeps a stale text (its memo keyed without `text`, or the worker twin drawn from
  `lastGood` while the visible draws the settled tree); (d) the worker twin with its own `useParsedMarkdown` (two jobs).
- [ ] **Step 6: Commit** `feat(item): the item renderer draws a text's hidden, bar-less twin from the same parse (desktop polish wave 261)`.

### Task 2: The choices are described by the twin

**Files:**
- Modify: `pwa/src/ledgers/ItemView.tsx` (the `wi-why-rec` section; the `RadioFieldset`'s `describedBy`)
- Modify: `pwa/test/item-view.test.tsx` (the recommendation `describe` block)
- Modify: `docs/superpowers/programs/desktop-polish/item-view-reading.md` (S7: the "stated limit (review 4219 F7)" sentence
  only), with a `Ledger-Edit:` trailer naming D-9862 on the head commit of the push

**Interfaces:**
- Consumes: `ItemMarkdownProps.twinId` (Task 1).

- [ ] **Step 1: Write the failing tests** in `item-view.test.tsx`'s recommendation block, `FENCE` and `BAR_WORDS` as in Task 1:
  - `the choices' description carries a fenced block's code, never its bar words (wave 261)`: for a `bash` fence and one with
    no language, `computeAccessibleDescription(group)` is `'Run this first: npm test Then land it.'` and holds none of
    `BAR_WORDS`; the described node is hidden (`hidden === ''`) and holds no `button` and no `.code-block-bar`; the region
    `Why it is recommended` holds one `.code-block-bar` and `getAllByRole('button', { name: 'Copy code' })` has length 1; the
    radios' names are exactly `['Library first', 'Keep the order Recommended', 'Split the wave', 'Your own answer']` and the
    group's name is `Your decision` (S5).
  - `the twin is never a second copy` (M1): with `'Read [the runbook](https://runbooks.example.com/x) first.\n\n' + FENCE`:
    `getAllByRole('link')` has length 1 and is the region's link; the twin holds one anchor with the same `href`; every anchor in it has
    the twin as a `hidden` ancestor, and it holds no `button`. (jsdom lays nothing out, so the tab order itself is measured in
    Chrome, Task 3.)
  - `a long why takes the worker and is described the same` (M2): a why of `'é'.repeat(1400) + FENCE` with
    `vi.spyOn(chatRunner, 'parse')` wrapping `parseMarkdown`: the parse runs once; after it settles the description ends
    `'Run this first: npm test Then land it.'`; then a re-render with another why moves the description to it.
  - Amend `the choices' description is the drawn reasons: a link whose words are another address reads the address it opens`:
    keep its description text assertions; replace `described?.contains(link)` with: the described node is hidden, is inside
    the region's box, and holds one anchor whose `href` is `https://evil.example/x`. Replace the comment's "stated limit"
    sentence with one line: the description is the why drawn again, hidden and without a code bar (wave 261).
- [ ] **Step 2: Run** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/item-view.test.tsx`. Expected: the new
  cases FAIL (main's `'Run this first: bash Copy npm test Then land it.'`; the described node is visible), the amended case
  FAILS (no hidden twin).
- [ ] **Step 3: Implement** in `ItemView.tsx`: the visible why's `div` loses `id={whyId}`; its `ItemMarkdown` takes
  `twinId={whyId}`. `describedBy` keeps `whyId`. The twin is inside the `rec !== null` guard by construction (S8). Update the
  comment above the section.
- [ ] **Step 4: Amend the task note's sentence** (S7) in `item-view-reading.md`: the description reads a hidden twin of the
  drawn why, drawn without a code block's bar (wave 261); the plain-text fallbacks (a pre-scan refusal, too wide, a worker
  outcome that is not a tree) still carry a fence's language word into the description, which is not a bar word and stays out
  of this wave. Touch no other line.
- [ ] **Step 5: Run** every item file: `test/item-view.test.tsx`, `test/item-*.test.tsx`, `test/item-*.test.ts`,
  `test/waiting*.test.tsx`, then `npx tsc --noEmit` (pwa), `test/markup-census.test.ts`, `test/control-census.test.ts`,
  `test/role-census.test.ts`, `test/literal-census.test.ts`, `test/contrast.test.ts`. Expected: all PASS; a query that meets
  the twin is scoped to the visible drawing, never loosened. If a census needs a row, name the file to the coordinator before
  editing it (another programme holds the PWA control and markup census files).
- [ ] **Step 6: Mutants**, recorded red: (a) `twinId` removed from the why (describedBy points at nothing, or back at the
  visible why); (b) `hidden` removed from the twin (M1: two links by role, two `Copy code`-free copies of the text visible);
  (c) `describedBy` pointed at the visible why.
- [ ] **Step 7: Commit** `fix(item): the choices' description reads a fenced block's code without its bar words (desktop polish wave 261)`.

### Task 3: Chrome reads the same, in both skins; the task note

**Files:**
- Modify: `pwa/browser/item-reading.browser.test.ts` (two new items in `ITEMS`, a new `describe.each([REFINED, INSTRUMENT])`)
- Create: `docs/superpowers/programs/desktop-polish/item-description-code-bars.md`

- [ ] **Step 1: Write the failing cases first, before Task 1's code is built** (S2): run them on main's code, then keep them
  through the build. Item 6: a decide item whose `recommendedWhy` is
  `'Read [the runbook](https://runbooks.example.com/x) first.\n\n' + FENCE` (a worded outside link, M1); item 7: the same with a
  fence with no language (S5). Each opens with `picture = false`, reads `Accessibility.getFullAXTree` over CDP (as
  `landing-line.browser.test.ts`'s `axUnder` does), and asserts, named `wave 261: …`:
  - the unignored node named `Your decision` has description exactly
    `'Read the runbook (runbooks.example.com) first. Run this first: npm test Then land it.'` and none of `BAR_WORDS`;
  - the radios' names, in order, are the fixture's options with ` Recommended` after the recommended one, then
    `Your own answer` (S5);
  - the twin (`#` + the group's `aria-describedby`) has `hidden === ''` and computed `display` `none`; resolving its subtree's
    backend node ids (`DOM.getDocument`, `DOM.querySelector`, `DOM.describeNode` with `depth: -1`), no unignored AX node has
    one of them;
  - the tree holds exactly one unignored button named `Copy code` and one unignored link named `the runbook`;
  - focus on the visible link, then `Tab` until focus reaches a radio: `document.activeElement` is never inside the twin;
  - `window.find('land it')` from the top of the page, repeated until false, finds exactly one match (the visible why's).
  If Chrome joins the twin's blocks with no space, report it to the coordinator; never edit the expected string to match.
- [ ] **Step 2: Run on main's code** (before Task 1 is built). Expected: FAIL in both skins with
  `'… first. Run this first: BASH Copy code npm test Then land it.'` (and `TEXT` for item 7); the twin checks fail (no twin).
- [ ] **Step 3: Run at the tip.** Expected: PASS in both skins; the whole file PASSES (its pictures unchanged: items 6 and 7
  take none). Run `browser/item-nav.browser.test.ts` and `browser/item-wrap.browser.test.ts` as checks (S8). Mutant "hidden
  removed" (Task 2 Step 6 (b)) is also run here and recorded red.
- [ ] **Step 4: Write the task note**: what was measured (the tables above, Chrome and jsdom), the cure and why it sits in the
  item renderer and the item screen (options (a) and (d) rejected, call 6013), the cost (S1), the readers-unchanged pin, the
  before and after figures, every mutant and its red, the measured empty golden diff, the selection observation with its
  measurement and inference, the plain-text fallbacks' language word (S7), and each `D-TBD-<slug>` departure.
- [ ] **Step 5: Commit** `test(item): Chrome reads the choices' description without a code bar, in both skins; the task note`,
  with the `Ledger-Edit:` trailer (Task 2) on whichever commit is the head of the push, in the trailer block right above
  `Co-Authored-By` (no blank line between them).

## Deviations found

- **D-9862** (`item-view-reading-limit-sentence`): the brief keeps existing files under `docs/superpowers/programs/`
  untouched; the coordinator's ruling S7 (call 6015, accepted in call 6017) asks for the stale sentence in
  `item-view-reading.md` to be amended, so this wave edits that one sentence under a `Ledger-Edit:` trailer.
- **D-9882** (`jsdom-host-space`): Task 1's `links keep the item rule` names the exact description
  `Read the runbook (runbooks.example.com) first. npm test`, with a space before the bracket. jsdom's accessible-name
  library trims each child's text before it joins them, so it drops the host span's leading space, which Chrome keeps. The
  jsdom cases that carry a host therefore match the description with an optional space before the bracket, and they pin the
  space itself in the DOM text. Chrome pins the exact string with the space (`EXPECTED_DESCRIPTION`, the browser case). Found
  by review run 6207 (F5); the coordinator issued the number in fix round 1 (call 6086).
