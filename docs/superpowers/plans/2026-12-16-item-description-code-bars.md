# The choices' description without a code block's bar words: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a decide item, the choices' accessible description (the recommendation's drawn why) stops carrying a fenced
block's bar words (its language label and Copy), while the visible why, its bar and its Copy stay as they are.

**Architecture:** No ARIA attribute can take a visible, reachable descendant out of an `aria-describedby` traversal, so the
description moves to a hidden twin of the why. The twin is drawn by the same item renderer (`ItemMarkdown`, same link rule)
with one item-profile option, `codeBar: false`, under which a fenced block draws its code only. The shared `CodeBlock`,
`SHARED_COMPONENTS` and `CHAT_COMPONENTS` do not change, so the session transcript and the Docs reader draw, announce and
copy exactly what they do on main.

**Tech Stack:** React 19, react-markdown, vitest + jsdom (dom-accessibility-api), vitest browser leg (playwright-core, Chrome
over CDP).

**Spec:** the wave brief (run 6191, programme desktop-polish, wave 261, ticket `item-description-code-bars`) and the task
note `docs/superpowers/programs/desktop-polish/item-view-reading.md` (the paragraph on the choices' accessible description;
wave 200's row for review 4219 F7). The measured report is mail 65090.

## Measured on main (384beac8d5)

Decide item, recommendation's why `Run this first:` + a fenced `npm test` + `Then land it.`:

| reader | with a language (`bash`) | without a language |
|---|---|---|
| Chrome 1243, group "Your decision", description (both skins) | `Run this first: BASH Copy code npm test Then land it.` | `Run this first: TEXT Copy code npm test Then land it.` |
| jsdom, `computeAccessibleDescription(group)` | `Run this first: bash Copy npm test Then land it.` | `Run this first: text Copy npm test Then land it.` |

jsdom reads the button's text (`Copy`), Chrome its `aria-label` (`Copy code`); a case refuses both. The transcript, the Docs
reader and the summary projection put no bar words in any accessible name or description. Selected text across a code block
carries the bar's words in every reader (`BASH\nCOPY`); that is out of this wave (it would change the transcript's and the
Docs reader's copy, the coordinator's to rule).

## Global Constraints

- The description stays the drawn why under the item's own link rule: a worded outside link's host is carried, the address a
  link opens is named (wave 200, review 4236 U6, review 4292 F3).
- A summary keeps its marks; the choices' name, order and act do not change.
- The session transcript and the Docs reader are unchanged: `CodeBlock`, `SharedPre`, `SHARED_COMPONENTS`, `CHAT_COMPONENTS`,
  the golden files and `ui/src/components/prose.css` are not edited.
- Fixtures are made-up values with neutral names (`lane-a`, `project-a`, `example.com` hosts).
- Tests and typechecks run only through `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the
  foreground. The browser leg needs `TMPDIR` set to a short folder under `~/.cc-tmp` (Chrome refuses a long socket path) and
  `CCRC_CHROME` naming the Chrome 1243 binary.
- The repository is public: no private names, hosts, absolute paths or tracker ids in code, commits, notes or the PR.

## Review Focus

1. A why with a fenced block inside a list item or a blockquote: the twin draws the same nesting, so the description reads the
   code without the bar. Pinned in Task 1 (`nested` case).
2. A why with a worded outside link AND a fenced block: the description carries the host and the code, no bar words. Task 1.
3. A why too long for the main thread (over `CHAT_SYNC_MAX_BYTES`, the worker path): the twin takes the same option there,
   through `ITEM_RENDER`'s bar-less twin. Task 1 (`worker path` case, with a stub parser as the existing tests use).
4. Page-wide queries meeting the twin: the hidden twin holds anchors and text a `document.querySelectorAll` would count
   twice. The twin sits outside the `Why it is recommended` region and carries no class the item's own queries select; Task 2
   runs every item-view file whole and scopes a query, never weakens one.
5. Copy still reachable: the visible why keeps its bar, label and a button named `Copy code` in the accessibility tree.
   Task 2 (jsdom) and Task 3 (Chrome, both skins).

---

### Task 1: The item profile's bar-less code block

**Files:**
- Modify: `pwa/src/lib/markdown.tsx` (the item profile section: `ITEM_COMPONENTS`, `SyncItemMarkdown`, `ITEM_RENDER`,
  `AsyncItemMarkdown`, `ItemMarkdownProps`, `ItemMarkdown`)
- Create: `pwa/test/item-description-code-bars.test.tsx`

**Interfaces:**
- Produces: `ItemMarkdownProps.codeBar?: boolean` (default `true`; `false` draws each fenced block as `<pre><code>{raw}</code></pre>`
  with `raw` from `codeBlockParts`, no bar, no button, no highlight request). `ITEM_DESCRIPTION_COMPONENTS: Components`
  (exported) = `{ ...ITEM_COMPONENTS, pre: <bar-less pre> }`. `CHAT_COMPONENTS`, `SHARED_COMPONENTS` and `ITEM_COMPONENTS`
  keep their `pre`.

- [ ] **Step 1: Write the failing tests** in `pwa/test/item-description-code-bars.test.tsx`, rendering `ItemMarkdown`
  directly (wrap in the same providers the item-view tests need, if any):
  - `codeBar false draws a fenced block as its code only`: text ``'Run this first:\n\n```bash\nnpm test\n```\n\nThen land it.'``
    with `codeBar={false}`, drawn inside `<div id="d">` beside a probe `<div role="group" aria-label="g" aria-describedby="d">`:
    `computeAccessibleDescription(probe)` is exactly `'Run this first: npm test Then land it.'`; the container holds no
    `.code-block-bar`, no `button` and one `pre`. Same for a fence with no language and for ``'```made-up-lang'``.
  - `nested`: a fence inside `- step\n\n  ```bash\n  npm test\n  ```` and inside `> ```bash` draws its code with no bar.
  - `links keep the item rule`: ``'Read [the runbook](https://runbooks.example.com/x) first.\n\n```bash\nnpm test\n```'`` with a
    `links` splitter (the one item-view tests build; reuse it): description is `'Read the runbook (runbooks.example.com) first. npm test'`.
  - `worker path`: a text over `CHAT_SYNC_MAX_BYTES` with a fence, a stub `parser` that answers a tree (as
    `item-markdown.test.tsx` does): no `.code-block-bar` under `codeBar={false}`.
  - `the default and the other readers keep the bar` (readers-unchanged pin): `ItemMarkdown` without `codeBar` and
    `ChatMarkdown` each draw `.code-block-bar` with the label and a button named `Copy code`; `CHAT_COMPONENTS.pre` and
    `ITEM_COMPONENTS.pre` are `SHARED_COMPONENTS.pre`.
- [ ] **Step 2: Run** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/item-description-code-bars.test.tsx`.
  Expected: the `codeBar` cases FAIL (the prop does not exist, the bar is drawn); the readers-unchanged case PASSES.
- [ ] **Step 3: Implement** in `markdown.tsx`: a bar-less `pre` component (`ItemDescribedPre({ children })`, drawing
  `<pre><code>{codeBlockParts(children).raw}</code></pre>`), `ITEM_DESCRIPTION_COMPONENTS`, and a second render options
  constant beside `ITEM_RENDER` for the worker path; thread `codeBar` through `SyncItemMarkdown` and `AsyncItemMarkdown`,
  choosing the components by it. One comment at the new component naming wave 261 and why (the description must not read
  the bar; the transcript and the Docs reader never take this path).
- [ ] **Step 4: Run** the new file, then `test/item-markdown.test.tsx`, `test/markdown-golden.test.tsx`,
  `test/code-block.test.tsx`, `test/docs-markdown.test.tsx`, `test/item-parity.test.tsx`. Expected: all PASS; no golden file changes.
- [ ] **Step 5: Commit** `feat(item): the item renderer draws a fenced block without its bar on request (desktop polish wave 261)`.

### Task 2: The choices are described by the bar-less twin

**Files:**
- Modify: `pwa/src/ledgers/ItemView.tsx` (the `wi-why-rec` section and the `RadioFieldset`'s `describedBy`)
- Modify: `pwa/test/item-view.test.tsx` (the recommendation `describe` block)

**Interfaces:**
- Consumes: `ItemMarkdown`'s `codeBar` (Task 1).

- [ ] **Step 1: Write the failing tests** in `item-view.test.tsx`'s recommendation block:
  - `the choices' description carries a fenced block's code, never its bar words (wave 261)`: for a why with a `bash` fence
    and one with no language, `computeAccessibleDescription(group)` is exactly `'Run this first: npm test Then land it.'`
    and contains none of `bash`, `text`, `Copy`; the region `Why it is recommended` still holds `.code-block-bar` and a button
    named `Copy code`; the radios' names are unchanged.
  - Amend `the choices' description is the drawn reasons: a link whose words are another address reads the address it opens`:
    keep its description text assertions; replace `described?.contains(link)` by: the described element is hidden, holds one
    anchor whose `href` equals the visible link's (`https://evil.example/x`). Say in a comment that the description is the
    why drawn again, bar-less (wave 261), and drop the "stated limit" sentence above it.
- [ ] **Step 2: Run** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/item-view.test.tsx`. Expected: the new
  case FAILS with main's `'Run this first: bash Copy npm test Then land it.'`; the amended case FAILS (no hidden twin).
- [ ] **Step 3: Implement** in `ItemView.tsx`: the visible why loses its `id`; after the `wi-why-rec` section (outside it, so
  the region's text and the item's own selectors are unchanged) draw `<div id={whyId} hidden><ItemMarkdown text={rec.why}
  links={links} codeBar={false} /></div>`, no class. `describedBy` keeps `whyId`. Update the comment above the section.
- [ ] **Step 4: Run** every item file: `test/item-view.test.tsx`, `test/item-*.test.tsx`, `test/item-*.test.ts`,
  `test/waiting*.test.tsx`, then `npx tsc --noEmit` (pwa), `test/markup-census.test.ts`, `test/control-census.test.ts`,
  `test/role-census.test.ts`, `test/literal-census.test.ts`. Expected: all PASS; a page-wide query that now meets the twin is
  scoped to the visible why, never loosened.
- [ ] **Step 5: Mutants** (record red in the task note): (a) `codeBar={false}` removed from the twin, (b) the bar-less `pre`
  replaced by `SharedPre` in `ITEM_DESCRIPTION_COMPONENTS`, (c) `describedBy` pointed back at the visible why. Each turns the
  wave-261 case red.
- [ ] **Step 6: Commit** `fix(item): the choices' description reads a fenced block's code without its bar words (desktop polish wave 261)`.

### Task 3: Chrome reads the same, in both skins; the task note

**Files:**
- Modify: `pwa/browser/item-reading.browser.test.ts` (a new item in `ITEMS`, a new `describe.each([REFINED, INSTRUMENT])`)
- Create: `docs/superpowers/programs/desktop-polish/item-description-code-bars.md`

- [ ] **Step 1: Write the failing case**: add item 6, a decide item whose `recommendedWhy` is
  ``'Run this first:\n\n```bash\nnpm test\n```\n\nThen land it.'``; open it with `picture = false`; read the full
  accessibility tree over CDP (as `landing-line.browser.test.ts`'s `axUnder` does); the unignored node named
  `Your decision` has description `'Run this first: npm test Then land it.'`; a button named `Copy code` is in the tree;
  the visible `.wi-why-rec .code-block-bar` is drawn. Name: `wave 261: the choices' description reads the code, not the bar`.
- [ ] **Step 2: Run** on main's code (stash nothing: run before Task 2's commit, or with Task 2 reverted in a scratch tree).
  Expected: FAIL with `'Run this first: BASH Copy code npm test Then land it.'` in both skins.
- [ ] **Step 3: Run** at the tip. Expected: PASS in both skins; the whole file PASSES (its pictures unchanged: item 6 takes none).
- [ ] **Step 4: Write the task note**: what was measured (the table above, Chrome and jsdom), the cure and why it sits in the
  item profile and the item screen (the three rejected placements, one line each), the readers-unchanged pin, the before and
  after figures, the mutants and their red, the selected-text finding left out of the wave, and any `D-TBD-<slug>` departure.
- [ ] **Step 5: Commit** `test(item): Chrome reads the choices' description without a code bar, in both skins; the task note`.

## Deviations found

None yet. A departure goes in the task note as `D-TBD-<slug>` with its reason.
