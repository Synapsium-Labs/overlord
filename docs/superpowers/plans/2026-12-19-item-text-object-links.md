# Item text object links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reference in an item's text opens the object it names. A pull request number opens the pull request, a run or review number opens the run page and a commit opens its commit. This works on the item page and on the Waiting on you list, through the one splitter, `linkRuns`.

**Architecture:** `pwa/src/ledgers/ledgerLinks.ts` (L1, pure) learns four reference kinds: item (existing), pull, run and commit. They are found only in the words between address candidates, as item references are today, and each link run carries what it refers to (`ref`). A pull request or commit link needs the programme's repository. The route reads it once from the project list's measured linking cell, the read `EpicBody` already makes. With no repository, those references stay text. The item page passes the repository into its splitter. The list's `Mentions` line, the one place a list row can hold links, draws every link the splitter finds in the row's text.

**Tech Stack:** TypeScript, React, vitest (jsdom), playwright-core browser leg (`vitest.browser.config.ts`).

**Spec:** `docs/superpowers/specs/2026-10-31-programme-ledgers-design.md` (D27, D28), widened by D-9977 below. The coordinator's rewrite of D27 is on ledger pull request #5327 (branch `ledger/desktop-polish-20261219a`) until it merges; this plan does not edit the spec. Brief: run 6451, desktop-polish wave 275, ticket `item-text-object-links`. Measured base: `b00b4ab4a03ccbe0ce0ddb316b7f7a4b21d0496b`. The measurement went to the coordinator as mail 68004. Rulings folded in: call 6719 (qualified references) and call 6721 (go with changes).

## Global Constraints

- One splitter: every link in item text is decided by `linkRuns`. No second parser of item text anywhere.
- Kept as they are: the three address kinds and their refusals (`https`, a routed console path, a repository document path), item references (D-8194), the `?ref=` reading (`docPathHref`), the outside-document rule (`linksDocumentOutside`), external links opening in a new tab with no opener, internal links following the console's tab-link rule (`useTabLink`), and code (inline code, fenced blocks, `kbd`, `pre`) never split.
- Calls, waves and D-numbers stay text.
- A pull request or commit reference with no known repository stays text. The repository is never guessed. A qualified reference (`owner/repo#N`, `owner/repo@<sha>`) links only when its slug is a measured linking slug in the project list, and never falls back to the home repository.
- If `control-census` or `markup-census` goes red in the whole-suite run, stop and mail the coordinator. Both files are under another session's live claim and are not edited here.
- No new store, polling, colour token, route, server field or package. The server's raise and return checks do not change: a reference is not an address. That was measured; see the task note.
- Ring rules: `ledgerLinks.ts`, `ledgerWords.ts` and `shared/release-notes.ts` stay pure, `hastLinkRuns.ts` stays pure, and hooks and components decide nothing.
- Fixtures use made-up values only: `project-a`, `owner-a/repo-a`, `lane-a`. Never copy real item text into the repository.
- Tests and typechecks run only as `ccrc test -- <command>` from inside the package, vitest with `--maxWorkers=2`, in the foreground.
- No picture is committed.

## Deviations found

- **D-9977** (allocated by the coordinator, run 6451). The programme ledgers spec's D27 fixed the item link set at three kinds: an `https` address, a console path and a repository document path. This wave widens it with object references, which are references rather than addresses:
  - `PR #N`, `PR N`, `PRs #N and #M`, `pull request #N` and a bare `#N` open the pull request on the code host, in the programme's home project repository;
  - `run N`, `runs N and M`, `review N` and `review run N` open the console's run page, `/runs/<N>`;
  - a 7 to 40 character lowercase hex word holding at least one digit and one letter opens its commit on the code host;
  - a qualified `owner/repo#N` opens that repository's pull request and `owner/repo@<sha>` that repository's commit, only when the slug is a measured linking slug in the project list (call 6719); otherwise the whole span stays text.

  Calls, waves and D-numbers stay text, and so does a bare `#N` after a deny cue word (call 6721). A writer's own Markdown link whose address is a pull, run or commit reference stays words (D-9978). `ledgerLinks.ts`'s header comment cites this number.
- **D-9978** (allocated by the coordinator, call 6721). `hastLinkRuns`' `judgeAnchor` and `judgeImage` keep a writer's link only when the splitter reads its whole address as one link. Once `#N` and a hex word are references, `[x](#12)` would become a pull request link. The guard refuses a link run whose `ref` is a pull, run or commit reference. An item-reference run keeps today's judgement. Measured during the build: `[x](<item 12>)` was already words on main, because its address reaches the guard percent-encoded (`item%2012`), which is not an item reference; so the narrow guard is pinned with a stub splitter that hands it an item-reference run (kept) and a run-reference run (refused). `hastLinkRuns.ts` names this number at the guard. Amended in fix round 1 (call 6791, narrowing review 6470 F1): when the guard refuses a writer's link, its words are split into address links only, each drawn as where it opens, and every reference in them (item, pull, run, commit) is drawn as its words; a nested anchor or image is judged by that narrowed splitter, so it too is kept only as an address (corrected in fix round 2, review 6476 F7).
- **D-9979** (allocated by the coordinator, call 6721). The list's `Mentions` line (D-8194) listed item references only. It now lists the links the splitter finds in the PROSE of the row's title, why and sent-back note (`itemProseText`: code spans, fenced blocks and a writer's own Markdown links and images dropped, so a writer's own link is not listed): items, pull requests, runs, commits, document paths, console paths and `https` addresses, each once. Amended in fix round 1 (review 6470 F6, F10): the build read the prose from the whole-branch review's fix wave on, and this entry said the raw text until then. The row's text sits inside one button and cannot hold a link. That makes this line the only place a list row's links can be made clickable, which is the operator's request.
- **D-10002** (`list-continuation`, allocated by the coordinator, fix round 1 of run 6451, review 6470 F2). A later number of a pull request or run list links only when it is written with `#` ("PR #12 and #13"), or when the list's head is plural (`PRs`, `pull requests`, `runs`, `reviews`, `review runs`: "PRs 12 and 13", "runs 5 and 6"). So a count after a reference stays text: the `2` of "PR #12, 2 files changed", the `3` of "PR #12 and 3 others" and of "run 7, 3 times". Item lists keep main's grammar (D-8194, `REF_MORE`), and so do a deny word's lists. This departs from Task 2's "reuse `REF_MORE`" for pull and run lists after a singular head. `ledgerLinks.ts` names this number at `REF_MORE_HASH`. Fix round 2 (call 6822, review 6476 F8): `REF_MORE_HASH` is built from `REF_MORE`'s own separator and number sources (`LIST_SEPARATOR`, `NUMBER`), so no separator or number is spelled twice.
- **D-10003** (`plural-head`, allocated by the coordinator, fix round 1 of run 6451, review 6470 F3). A plural head followed by one number is a verb or a count ("the suite runs 10 tests", "it reviews 3 files"), so it stays text, held whole, so that a `#N` in it ("Runs #7") is not taken as a bare pull request number. A plural head followed by a list of two or more links every number ("runs 5 and 6", "reviews 6408 and 6431"). `ledgerLinks.ts` names this number at `objectListSpansIn`.
- **D-10004** (`spaced-repository`, allocated by the coordinator, fix round 1 of run 6451, review 6470 F4). A repository-shaped `owner/repo` name before a pull request number or a commit, apart from it only by white space or a pull head ("owner-b/repo-b #12", "owner-b/repo-b PR 12", "owner-b/repo-b <hash>"), keeps that reference text, with any list after it, whether or not the name is a measured slug: the name says where the reference lives, in a form the qualified grammar does not take, so it never opens the home repository. A run after such a name still links. Replaced in fix round 2 by D-10009, one rule that covers these spellings; `ledgerLinks.ts` names this number at `NAMED_BEFORE`.
- **D-10009** (`named-before`, allocated by the coordinator, fix round 2 of run 6451, review 6476 F1; call 6821). A pull request reference (a pull head or a bare `#N`) or a commit is words, with any list after it, when the text before it ends in a repository-shaped name (two names joined by `/`, so also an address or a path that ends in one: `owner-b/repo-b`, `github.com/owner-b/repo-b`, `https://github.com/owner-b/repo-b`, `shared/api.ts`) or in an inline span the prose dropped (a code span, a writer's own link or image), followed by nothing but spacing or punctuation other than `#` (`: `, ` (`, `, `, ` @`, a paragraph break). Inline formatting is no gap at all, since both surfaces read the prose without its marks (D-10010). The text before is read in the whole item text, so an address link just before counts. White space in the gap is read however long it runs, as the list reads it collapsed; its punctuation marks, which a name's characters share, are read up to 64, and the name's last part up to 100 characters, which bounds the look back. A run or item reference after a name still links: neither is a repository's object. The reference is found by its owners' own expressions (`PULL_HEAD`, `BARE_NUMBER`, `COMMIT`), never a second spelling of them (review 6476 F8). Each dropped inline span leaves a mark between spaces in the list's prose (`PROSE_DROPPED`, `shared/itemText.ts`), and the page leaves the same mark, so a reference right after one reads alike on both surfaces. A fenced block leaves none. `ledgerLinks.ts` names this number at `NAMED_BEFORE`.
- **D-10010** (`same-context`, allocated by the coordinator, fix round 2 of run 6451, review 6476 F2; call 6821). The page splits the Markdown's prose once, as one text in reading order. Every element's text runs on with the words beside it: emphasis is part of its sentence, and the parse writes a line break text of its own between two blocks and after a hard break (measured over paragraphs, lists, quotes, tables, task lists, headings, rules, fenced blocks and hard breaks). A link, an image, inline code and `kbd` stand as the dropped mark (D-10009), and a fenced block adds nothing. Each text node then draws its share of the runs. So each node is judged in the context of the whole prose, both before it and after it, as the list's Mentions line judges the item's prose, and emphasis or a paragraph break never changes what a reference opens. A link cut by emphasis (`run **7**`) is drawn as its pieces, each opening the one object, with any space at a piece's edge left as words. A writer's link's own words are still split alone (D-9978). `hastLinkRuns.ts` names this number at `linkProseRuns`.

## Review Focus

1. **A bare `#N` in an item list** ("items #12 and #13"): `#13` is an item reference, never a pull request, even when the page cannot link that item (`itemHref` absent or answering null). Owned by Task 2.
2. **A hex word that is not a commit**: a uuid's first group (`469c7f13-…`), a file name (`abc1234.md`), a 10-digit timestamp, `deadbeef`, uppercase hex, 41 or more hex characters and a branch name's tail all stay text. Owned by Task 2.
3. **Repository unknown**: the project list is unread, failed or unmeasured, or the programme has no home project. A pull request or commit reference stays text, a run reference still links, and nothing throws. A qualified reference to an unmeasured slug stays text whole, and its `#N` or `@<sha>` never opens the home repository. Owned by Tasks 2, 4 and 5.
4. **A reference inside a writer's link, a code span or a fenced block** stays as written: a link never holds a link and code is never split. Owned by Task 3.
5. **The list with several programmes**: each row's pull request links use its own programme's repository, and the list reads the project list once, not once per row. Owned by Task 5.

---

### Task 1: Code host addresses: `commitUrl` and `repoSourceOf`

**Files:**
- Modify: `shared/release-notes.ts` (beside `pullUrl`)
- Modify: `pwa/src/ledgers/EpicBody.tsx` (the evidence's inline `owner/repo` split becomes `repoSourceOf`)
- Test: `pwa/test/code-host-urls.test.ts` (new)

**Interfaces:**
- Produces: `repoSourceOf(slug: string | null): { owner: string; repo: string } | null`. It answers `owner/repo` split once, and null for null, no `/`, more than one `/`, or a part `isReleaseSourceName` refuses.
- Produces: `commitUrl(source: { owner?: unknown; repo?: unknown } | null | undefined, sha: string): string | null`, giving `https://github.com/<owner>/<repo>/commit/<sha>`. It is null when the source is unusable, as for `pullUrl`, or when `sha` is not 7 to 40 lowercase hex.

- [ ] **Step 1: Write the failing tests** in `pwa/test/code-host-urls.test.ts`:
  - `repoSourceOf('owner-a/repo-a')` → `{ owner: 'owner-a', repo: 'repo-a' }`;
  - `repoSourceOf(null)`, `('repo-a')`, `('a/b/c')`, `('/repo-a')`, `('owner-a/')`, `('owner-a/..')` → `null`;
  - `commitUrl({ owner: 'owner-a', repo: 'repo-a' }, 'b00b4ab4a0')` → `'https://github.com/owner-a/repo-a/commit/b00b4ab4a0'`;
  - `commitUrl(…, 'B00B4AB')`, `('abc12')`, `('a'.repeat(41))`, `('b00b4ab4a0x')` → `null`;
  - `commitUrl(null, 'b00b4ab4a0')` → `null`;
  - `pullUrl(repoSourceOf('owner-a/repo-a'), 12)` → `'https://github.com/owner-a/repo-a/pull/12'`.
- [ ] **Step 2: Run and see it fail.** From `pwa/`: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/code-host-urls.test.ts`. Expected: FAIL, `repoSourceOf` and `commitUrl` are not exported.
- [ ] **Step 3: Implement both functions** in `shared/release-notes.ts`, under `pullUrl`, with the doc comments above. `shared/*.ts` imports nothing.
- [ ] **Step 4: Change `EpicBody.tsx`'s `Evidence`** to `pullUrl(repoSourceOf(repo), e.pr)`, deleting the `indexOf('/')` split.
- [ ] **Step 5: Run the new test and `test/epic-screen.test.tsx`.** Both must pass; the epic's `PR #42` case pins EpicBody.
- [ ] **Step 6: Commit.** `git add shared/release-notes.ts pwa/src/ledgers/EpicBody.tsx pwa/test/code-host-urls.test.ts`, message "Build commit and repository addresses beside pullUrl (desktop polish wave 275)".

### Task 2: The splitter's object references (D-9977)

**Files:**
- Modify: `pwa/src/ledgers/ledgerLinks.ts`
- Test: `pwa/test/ledger-links.test.ts` (new `describe` blocks; the two existing item-reference `toEqual`s gain `ref`)

**Interfaces:**
- Consumes: `pullUrl`, `commitUrl`, `repoSourceOf` (Task 1), `runPath` (`lib/routes.ts`).
- Produces:
  - `export type TextRef = { kind: 'item'; id: number } | { kind: 'pull'; id: number; repo?: string } | { kind: 'run'; id: number } | { kind: 'commit'; id: string; repo?: string }`. `repo` is present only on a qualified reference and holds the slug as written.
  - `LinkRun`'s link arm gains `readonly ref?: TextRef`. It is present on every reference link, items included, and absent on address links.
  - `export interface ObjectLinks { readonly repo: string | null; readonly measured: readonly string[] }`. `repo` is the home project's `owner/repo`; `measured` holds every measured linking slug in the project list, the home one included, and is empty when the list is unread.
  - `linkRuns(text, homeProject, itemHref?, objects?: ObjectLinks)`. When `objects` is absent, no pull, run or commit reference links, qualified or not, so every caller that passes nothing is unchanged. When `objects.repo` is null, run references link and unqualified pull and commit references stay text. A qualified reference links only when its slug equals an entry of `objects.measured`, compared case-insensitively; the address is built from the measured entry's spelling.
  - `export function objectRefsIn(text: string): readonly { start: number; text: string; ref: TextRef }[]`, giving the qualified, pull, run and commit references of a text in order.

The grammar is decided here; the implementer writes the regexes.
- **Pull:** a head `PR`, `PRs`, `pull request` or `pull requests` (any case), white space, then `#?N`, followed by later numbers of the same list. Later numbers use the same continuation grammar as `REF_MORE` (", #M", " and M", " or M", " & M"); reuse it, do not copy it. Also a bare `#N` that is not preceded by a word character, `&`, `/` or `-`. Amended in fix round 1: after a singular head a later number needs its `#` (D-10002), and a plural head before one number stays text (D-10003).
- **Run:** a head `run`, `runs`, `review`, `reviews`, `review run` or `review runs`, white space, then `#?N`, followed by the same list continuation, under the same two amendments.
- **Numbers:** no leading zero, safe integer only, and not glued to a following word character (the existing `refId` rule).
- **Commit:** `[0-9a-f]{7,40}` holding at least one digit and one letter. It is not preceded by `[A-Za-z0-9_./#-]`, so `@<sha>` links. It is not followed by `[A-Za-z0-9_/-]`, nor by a `.` that is followed by a letter or digit. Added by the whole-branch review's fix wave (I2): after an `@` it is a commit unless the `@` is glued on its left to a word character, `/`, `.` or `-` (`name@<sha>` and `host/owner/repo@<sha>` stay text; `(@<sha>)` and `:@<sha>` link).
- **Qualified (call 6719):** `owner/repo#N` or `owner/repo@<sha>`, where `owner` and `repo` are each `[A-Za-z0-9_.-]+` names that `isReleaseSourceName` accepts, the span is not preceded by a word character, `/`, `.` or `-`, `N` follows the number rule and `<sha>` the commit rule (shape and tail). The link's text is the whole span. It is one function's extra case: the same scan, one more pattern, and a slug lookup in `objects.measured`.
- **Stays text:** a bare `#N` whose preceding word is one of these, singular or plural, case-insensitive: `call`, `wave`, `issue`, `D`, `note`, `mail`, `claim`, `entry`, `delivery`, `timer`, `ask`, `block`, `task`, `step`, `option`, `phase`, `round`, `finding`, `modification`, `ticket`, `checkpoint`, `epic` (call 6721; plurals `entries`, `deliveries` included). The list is one exported constant, `BARE_NUMBER_DENY_WORDS`. D-numbers (`D-9977`) never match: the `-` before the digits, and no `#`.
- **Precedence inside the words between address candidates:**
  1. item references are reserved first, whether or not `itemHref` links them;
  2. then the address candidates `linkOf` refused, as words (added by the whole-branch review's fix wave: a refused address is searched for item references only);
  3. then qualified references, reserved whether or not their slug is measured, so an unmeasured `owner-b/repo-b@<sha>` never yields a home commit; a qualified span whose name `isReleaseSourceName` refuses is reserved as words (fix wave, I2);
  4. then a pull request or commit reference that a name or a dropped inline span holds, with only spacing or punctuation between, held as words (D-10004, replaced in fix round 2 by D-10009);
  5. then pull and run heads;
  6. then bare `#N`;
  7. then commits.

  A later span that overlaps an earlier one is dropped.

- [ ] **Step 1: Write the failing tests.** Each is red on main and green at the tip. `HOME = 'project-a'`, `OBJ = { repo: 'owner-a/repo-a', measured: ['owner-a/repo-a', 'owner-c/repo-c'] }` and `item = (id) => '/waiting/' + id`.
  - `'Landed in PR #12.'` → link `{ text: 'PR #12', href: 'https://github.com/owner-a/repo-a/pull/12', external: true, ref: { kind: 'pull', id: 12 } }`, then text `'.'`.
  - `'PR 12'`, `'pull request #12'`, `'PRs #12 and #13'` (two pull links, `'PR #12'` and `'#13'`), and `'see #14'` (pull link `'#14'`).
  - `'run 6451'`, `'review 6408'` and `'review run 6431'`. Each gives an internal link to `runPath(n)` with `ref: { kind: 'run', id: n }`. `'runs 5 and 6'` gives two run links.
  - `'at b00b4ab4a0'` and `'tip @f83da62754'`: a commit link to `commitUrl`, external, `ref: { kind: 'commit', id }`, whose text is the hex alone.
  - **Qualified, measured**: `'see owner-c/repo-c#12'` gives one link, text `'owner-c/repo-c#12'`, `href` `https://github.com/owner-c/repo-c/pull/12`, `ref: { kind: 'pull', id: 12, repo: 'owner-c/repo-c' }`. `'at owner-c/repo-c@b00b4ab4a0'` gives one link to `https://github.com/owner-c/repo-c/commit/b00b4ab4a0`. `'Owner-C/Repo-C#12'` links to the measured spelling `owner-c/repo-c`.
  - **Qualified, unmeasured**: `'see owner-b/repo-b#12'` and `'at owner-b/repo-b@b00b4ab4a0'` give no link at all; in particular no link whose `href` names `owner-a/repo-a`.
  - **No repository**: `linkRuns('PR #12 and b00b4ab4a0, run 7', HOME, undefined, { repo: null, measured: [] })` gives one link only, the run.
  - **No objects**: `linkRuns('PR #12 run 7 b00b4ab4a0', HOME)` gives no link (callers that pass nothing are unchanged).
  - **Item wins**: `linkRuns('items #12 and #13', HOME, item, OBJ)` gives two item links. `linkRuns('items #12 and #13', HOME, () => null, OBJ)` and `linkRuns('items #12 and #13', HOME, undefined, OBJ)` give no link.
  - **Non-commit hex, all stay text**: `deadbeef`, `1797679200`, `abc12`, `ABCDEF1`, `'a1'.repeat(21)` (42 characters), `469c7f13-2b72-4e1a`, `abc1234.md`, `ws/polish-item-links-275`, `x_abc1234`.
  - **Collisions, all stay text**: `'D-9977'`, `'call 6653'`, `'call #6653'`, `'wave 275'`, `'wave #275'`, `'issue #5'`, `'task #3'`, `'step #2'`, `'claim #11'`, `'note #5'`, `'Deliveries #4'`, `'&#123;'` and `'a#12'`. One more case walks `BARE_NUMBER_DENY_WORDS` and asserts `'<word> #5'` gives no link for each entry.
  - **Inside an address**: `'https://example.com/pull/12#34'` and `'/runs/12'` stay one link each, and no reference is found inside them. In `'docs/superpowers/plans/2026-12-19-x.md'` no commit or number is found.
  - **Item refs carry `ref`**: update the two existing item-reference expectations to include `ref: { kind: 'item', id }`.
  - **Round trip**: for every case above, `joined(runs) === text`, and no two text runs are adjacent.
- [ ] **Step 2: Run and see them fail.** From `pwa/`: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/ledger-links.test.ts`. Expected: the new cases fail (no `ref`, no object links) and the old ones pass.
- [ ] **Step 3: Implement.** Add `TextRef`, `ObjectLinks`, `BARE_NUMBER_DENY_WORDS` and `objectRefsIn`. Give `linkRuns` its fourth parameter. Rewrite `pushWords` to merge item references, which are always reserved, with object references by the precedence above. Each reference's `href` comes from `itemHref`, `runPath`, `pullUrl(repoSourceOf(slug), id)` or `commitUrl(repoSourceOf(slug), sha)`, where `slug` is `objects.repo` for an unqualified reference and the matching `objects.measured` entry for a qualified one (never `objects.repo`); a null `href` leaves the words as text. Extend the header comment with an "OBJECT REFERENCES (D-9977)" paragraph that says the grammar, the precedence, the qualified form and that no repository means text.
- [ ] **Step 4: Run** `test/ledger-links.test.ts` and `test/ledger-links-programs.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** Message "Link pull request, run, review and commit references in item text (desktop polish wave 275, D-9977)".

### Task 3: A writer's link whose address is a reference stays words

**Files:**
- Modify: `pwa/src/lib/hastLinkRuns.ts`
- Test: `pwa/test/item-markdown.test.tsx`

**Interfaces:**
- Consumes: `LinkRun.ref` (Task 2).
- Produces: `TextLinkRun`'s link arm gains `readonly ref?: { readonly kind: string }`. `judgeAnchor` and `judgeImage` refuse a link whose `ref` kind is `pull`, `run` or `commit`; a run with no `ref` or an `item` ref is judged as today (D-9978).

- [ ] **Step 1: Write the failing tests.** Render `ItemMarkdown` with the splitter `(t) => linkRuns(t, 'project-a', (id) => '/waiting/' + id, { repo: 'owner-a/repo-a', measured: ['owner-a/repo-a'] })`:
  - `'[see this](#12)'` draws no anchor; the words "see this" remain.
  - `'[x](b00b4ab4a0)'`, `'[x](<run 7>)'` and `'[x](<owner-a/repo-a#12>)'` draw no anchor.
  - `'![alt](#12)'` draws the text "alt" and no image or anchor.
  - **Item link kept (stub splitter)**: a stub splitter answers `x-item` with one link run carrying `ref: { kind: 'item', id: 12 }`, and `'[x](x-item)'` draws one anchor named "x" (green on main and at the tip; it pins the narrow guard). Its twin, **Run ref refused (stub splitter)**, carries `ref: { kind: 'run', id: 12 }` and draws no anchor (red on main). `'[x](<run 7>)'` draws no anchor on main and at the tip (the encoded space), kept as a regression case.
  - `` '`PR #12` and `b00b4ab4a0`' `` draws two code elements and no anchor.
  - A fenced block holding `PR #12 run 7` draws no anchor.
  - `'Read PR #12 now'` draws one external anchor, `href` `https://github.com/owner-a/repo-a/pull/12`, `target="_blank"`, `rel` containing `noopener`.
  - `'Read run 7 now'` draws one internal anchor with `href` `/runs/7`.
- [ ] **Step 2: Run and see it fail.** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/item-markdown.test.tsx`. Expected: the first three cases fail (anchors drawn) on Task 2's tip without this task.
- [ ] **Step 3: Implement** the `ref` field and the two guards. Add a comment line naming D-9978. If the narrow guard cannot keep the item link for a reason that can be shown, mail the coordinator before widening it.
- [ ] **Step 4: Run** `test/item-markdown.test.tsx`, `test/item-description-code-bars.test.tsx` and `test/untrusted-build-item-link.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** Message "A writer's link to a reference stays words (desktop polish wave 275)".

### Task 4: The programme's repository, read once, and the item page

**Files:**
- Create: `pwa/src/ledgers/useRepoSlug.ts`. `useRepoSlug` moves here from `EpicBody.tsx`, and `useRepoSlugs` is added beside it.
- Modify: `pwa/src/ledgers/ledgerLinks.ts`, adding `repoSlugOf`, which is pure.
- Modify: `pwa/src/ledgers/EpicBody.tsx`, which imports `useRepoSlug` from its new home.
- Modify: `pwa/src/ledgers/ItemView.tsx`. The `programme` prop gains `repo?: string | null` and `measuredRepos?: readonly string[]`, and `useItemLinks(home, itemHref, objects)` passes `{ repo, measured }`.
- Modify: `pwa/src/ledgers/WaitingRoutes.tsx`. The item page's route passes `repo: slugs.repoOf(homeProjectOf(item.program, runs ?? []))` and `measuredRepos: slugs.measured`.
- Test: `pwa/test/item-view.test.tsx` and `pwa/test/ledger-links.test.ts` (for `repoSlugOf` and `measuredSlugsOf`)

**Interfaces:**
- Produces: `repoSlugOf(projects: readonly ProjectRow[], project: string | null): string | null`. It answers the measured `linking.measured.slug` of the row named `project`, and null when the project is null, absent or unmeasured. This is the decision `useRepoSlug` made inline.
- Produces: `measuredSlugsOf(projects: readonly ProjectRow[]): readonly string[]`, every row's measured slug, through the same per-row decision as `repoSlugOf`.
- Produces: `useRepoSlugs(active: boolean): { repoOf: (project: string | null) => string | null; measured: readonly string[] }`. It makes one `loadProjects()` read per mount while `active`, and answers null and `[]` before, or without, a successful read. `useRepoSlug(project)` becomes `useRepoSlugs(project !== null).repoOf(project)`, with the same answers as before.
- `ItemView`'s `programme.repo`: `owner/repo`, or null or absent, in which case unqualified pull and commit references stay text. `programme.measuredRepos` absent means `[]`.

- [ ] **Step 1: Characterization first.** Run `test/epic-screen.test.tsx` on the current tip and confirm it is green; its `PR #42` case pins `useRepoSlug`'s answer.
- [ ] **Step 2: Write the failing tests.**
  - `repoSlugOf`:
    - a measured row gives its slug;
    - an `unmeasured` row, a `failed` row, a missing row and a null project each give `null`.
  - `measuredSlugsOf` over one measured, one unmeasured and one failed row gives the one slug.
  - `item-view.test.tsx`, with `programme: { …PROG, repo: 'owner-a/repo-a' }` and `why: 'Landed in PR #12 at b00b4ab4a0; review run 31 passed.'`:
    - a link named `PR #12` with `href` `https://github.com/owner-a/repo-a/pull/12`, `target="_blank"` and `rel` containing `noopener`;
    - a link named `b00b4ab4a0` with `href` `…/commit/b00b4ab4a0`;
    - a link named `review run 31` with `href` `/runs/31`.
  - With `repo: null`: no `PR #12` and no commit link, but the run link remains.
  - With `measuredRepos: ['owner-a/repo-a', 'owner-c/repo-c']` and `owner-c/repo-c#9` in the why: a link with `href` `https://github.com/owner-c/repo-c/pull/9`.
  - `call 6653`, `wave 275` and `D-9977` in the same why draw no link.
- [ ] **Step 3: Run and see them fail.** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/item-view.test.tsx test/ledger-links.test.ts`.
- [ ] **Step 4: Implement.** Move the hook, keeping EpicBody's behaviour, and add `useRepoSlugs`. Add `programme.repo`, `programme.measuredRepos` and `useItemLinks`' third argument. In `WaitingRoutes`, the item page's component calls `useRepoSlugs(true)` once and passes `repo` for the shown item's home project and `measuredRepos`.
- [ ] **Step 5: Run** `test/item-view.test.tsx`, `test/ledger-links.test.ts`, `test/epic-screen.test.tsx`, `test/waiting-routes.test.tsx` and `test/item-parity.test.tsx`. Expected: PASS.
- [ ] **Step 6: Commit.** Message "Item page: references open their objects in the programme's repository (desktop polish wave 275)".

### Task 5: The Waiting on you list: Mentions lists every link

**Files:**
- Modify: `pwa/src/ledgers/WaitingScreen.tsx` (`Mentions`, `ItemRow`, `ItemRows`/`ListGroup` props)
- Modify: `pwa/src/ledgers/ledgerWords.ts` (`mentionWord`)
- Modify: `pwa/src/ledgers/WaitingRoutes.tsx` (passes `repoSlugs` to the list and to the desktop list column)
- Test: `pwa/test/waiting-screen.test.tsx`, `pwa/test/ledger-words.test.ts`

**Interfaces:**
- Consumes: `linkRuns`, `TextRef`, `ObjectLinks` and `homeProjectOf` (Task 2), and `useRepoSlugs` (Task 4).
- Produces: `mentionWord(run: { text: string; ref?: TextRef }): string`, which gives:
  - `item N` (today's `itemRefWord`, kept) for an item;
  - `PR #N` for a pull request, `<owner/repo>#N` for a qualified one;
  - `run N` for a run;
  - `commit <first 7 hex>` for a commit, `commit <owner/repo>@<first 7 hex>` for a qualified one;
  - the link's text as written for any address.
- Produces: the `WaitingScreen`, `ItemRows` and `ListGroup` props gain `repoSlugs?: { repoOf: (project: string | null) => string | null; measured: readonly string[] }` (the value `useRepoSlugs` answers). When it is absent, the list links no pull or commit reference, so other callers are unchanged.
- `Mentions` draws the link runs of `mentionLinks`, which asks `linkRuns(itemProseText(text), home, itemHref ?? undefined, { repo, measured })` over the title, the why and the sent-back note (amended in fix round 1 to the prose read the fix wave built: D-9979), where `home = homeProjectOf(item.program, runs)`, `repo = repoSlugs?.repoOf(home) ?? null` and `measured = repoSlugs?.measured ?? []`:
  - each href appears once, in first-named order, and the item's own reference is excluded;
  - external links are drawn as `<TextLink href target="_blank" rel="noopener noreferrer" onClick={(e) => openExternal(e, href)}>`;
  - internal links are drawn through `useTabLink()`;
  - nothing is drawn when there is no link.

- [ ] **Step 1: Write the failing tests** in `waiting-screen.test.tsx`. Use a row whose why is `'Merged as PR #12 (review run 31) at b00b4ab4a0; see item 4 and docs/superpowers/specs/a.md'`, a `runs` list giving the programme home `project-a`, and `repoSlugs = { repoOf: () => 'owner-a/repo-a', measured: ['owner-a/repo-a'] }`:
  - the row's Mentions line holds the links `PR #12` (external, `…/pull/12`, new tab and no opener), `run 31` (`/runs/31`), `commit b00b4ab` (`…/commit/b00b4ab4a0`), `item 4` and `a.md`'s link text, in that order;
  - none of these links is inside the row's button (`closest('button')` is null);
  - with `repoSlugs` absent there is no PR and no commit link, while the run, item and document links remain;
  - a why holding only `call 6653, wave 275, D-9977` draws no Mentions line;
  - repeating `PR #12` twice in the title and the why gives one link.
- [ ] **Step 2: Run and see them fail.** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/waiting-screen.test.tsx`.
- [ ] **Step 3: Write the `mentionWord` tests and see them fail**, one case per kind.
- [ ] **Step 4: Implement** `mentionWord`, then `Mentions` over `linkRuns`. In `WaitingRoutes`, call `useRepoSlugs(true)` once in the list route and once in the item route's list column, and pass `repoSlugs` down. That is one read per mounted route.
- [ ] **Step 5: Run** `test/waiting-screen.test.tsx`, `test/waiting-routes.test.tsx`, `test/coordinator-waiting-screen.test.tsx` and the words test. Expected: PASS.
- [ ] **Step 6: Commit.** Message "Waiting on you rows list every link their text names (desktop polish wave 275)".

### Task 6: Browser proof on the item page at 390 and 1280

**Files:**
- Create: `pwa/browser/item-object-links.browser.test.ts`
- Test: itself

**Interfaces:**
- Consumes: `openApp`, `serveDist` and `sharedDist` (`browser/app.ts`) and `resolveChrome` (`browser/harness.ts`), as `item-reading.browser.test.ts` uses them.

The fixture is one item of programme `prog-a`:
- `why`: `'Landed in PR #12 at b00b4ab4a0. Review run 31 read it; run 30 built it. Notes: docs/superpowers/specs/a.md'`;
- a `runs` frame with runs 30 and 31 (`homeProject: 'project-a'`);
- `/api/projects` answering `project-a` with `linking.measured = { state: 'measured', slug: 'owner-a/repo-a', … }`;
- `/api/runs/30/record` and `/api/runs/31/record` answering minimal records;
- docs routes answering `specs/a.md`, copied from `docs-branch-fallback.browser.test.ts`'s rig.

- [ ] **Step 1: Write the test.** For each width in `[390, 1280]`:
  - open `/waiting/<id>`;
  - for the `PR #12` and `b00b4ab4a0` links, assert `href` (`https://github.com/owner-a/repo-a/pull/12` and `…/commit/b00b4ab4a0`), `target` `_blank` and `rel` containing `noopener`;
  - click each code host link with the context's `page` event captured, assert a new page opened whose `window.opener` is null, then route the outside host to an empty 200 page so nothing leaves the box (amended in fix round 1: the build measured that Chrome drops the new tab on a 204, so the tab could not be asserted; the browser file's comment says so);
  - assert the item page's URL did not change;
  - follow `Review run 31`, `run 30` and the document link each in turn: click, assert the location is `/runs/31`, `/runs/30` and `/docs/project-a/specs/a.md`, then go back.
- [ ] **Step 2: Run it** on the branch tip. From `pwa/`: `ccrc test -- env CCRC_CHROME=<chrome> ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/item-object-links.browser.test.ts`. The build comes from `sharedDist()`. Expected: PASS.
- [ ] **Step 3: Run it against main's `pwa/src`** in the clone under the temp root, with only this test file copied in. Expected: FAIL (no such links). Record both figures in the task note.
- [ ] **Step 4: Commit.** Message "Browser proof: item references open their objects at 390 and 1280 (desktop polish wave 275)".

### Task 7: Mutants, the whole suite and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/item-text-object-links.md`

- [ ] **Step 1: Set up the clone.** In the clone under `$TMPDIR` (never the work tree), check out the branch tip and run the four guard files green first: `test/ledger-links.test.ts`, `test/item-markdown.test.tsx`, `test/item-view.test.tsx` and `test/waiting-screen.test.tsx`.
- [ ] **Step 2: Run each named mutant** on its own: edit, run the named file, record red or green, then `git checkout -- <file>`.
  - M1 *bare number linked with no repository known*: the pull arm builds from `repoSourceOf(repo ?? homeProject + '/' + homeProject)`. Expect `ledger-links` red ("No repository").
  - M2 *hex word linked that is not a commit shape*: drop the digit-and-letter condition. Expect `ledger-links` red (`deadbeef`, `1797679200`).
  - M3 *reference inside a code span linked*: remove `'code'` from `NEVER_SPLIT`. Expect `item-markdown` red.
  - M4 *D-number linked*: add `D-` to the run head's words. Expect `ledger-links` red.
  - M5 *writer's link to a reference kept*: drop the `ref` guard in `judgeAnchor`. Expect `item-markdown` red.
  - M6 *item list number read as a pull request*: reserve item references only when `itemHref` is present. Expect `ledger-links` red ("Item wins").
  - M5 also has a narrow twin, M5b *item link refused*: make the guard refuse any `ref`. Expect `item-markdown` red ("Item link kept").
  - M7 *call number linked*: drop the deny cue words. Expect `ledger-links` red (`call #6653`, `task #3`, `step #2`, `claim #11`, `note #5` and the list walk).
  - M8 *reference inside an address*: search object references over the whole text instead of between candidates. Expect `ledger-links` red.
  - M9 *list link inside the button*: Mentions moved inside `BareRow`. Expect `waiting-screen` red.
  - M10 *unmeasured qualified commit opens the home repository*: resolve a qualified reference whose slug is not in `measured` against `objects.repo`. Expect `ledger-links` red ("Qualified, unmeasured").
- [ ] **Step 3: Run the whole pwa suite once,** then `npx tsc --noEmit` in `pwa/` and `ui/`, then `shared`'s typecheck through the server's `npx tsc --noEmit -p test/tsconfig.tests.json` (shared changed), all through `ccrc test --`. Re-run any known load flake alone before calling it a break. If `control-census` or `markup-census` is red, stop and mail the coordinator; do not edit either file.
- [ ] **Step 4: Run the whole-tree guards** before the push: the server's `single-definition`, `deviation-refs` (after `git fetch origin main`), `anchors` and `citations` suites, and `topology-clean --local`.
- [ ] **Step 5: Write the task note.** It holds:
  - the measurement, in short (surfaces, the shapes the item read held as counts only, the three document cases and why they need no change, the repository source, the server checks unchanged);
  - the before and after figures (cases red on main and green at the tip; browser red on main and green at the tip; each mutant's red);
  - D-9977, D-9978 and D-9979;
  - what was left out: option labels, ProgrammeScreen's "asked by" label and DecisionsTab's title link, with the reason for each.
- [ ] **Step 6: Commit, push once, open the PR as a draft.** Commit the note, push once, and open one draft PR from `ws/polish-item-links-275` that names the ticket `item-text-object-links` in words. Then measure the wave-done fingerprint.
