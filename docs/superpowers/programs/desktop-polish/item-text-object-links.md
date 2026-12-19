# Item text references open their objects (desktop polish wave 275)

Ticket: item text object links. Run 6451. Plan: `docs/superpowers/plans/2026-12-19-item-text-object-links.md`.
Coordinator calls: 6653 (the scope), 6719 (qualified references), 6721 (go with changes); in fix round 1, after review 6470:
6790 (the grammar), 6789 (chat marks) and 6791 (a refused link's words); in fix round 2, after review 6476: 6821 (a
name before a reference, and one context for the list and the page) and 6822 (the list grammar from one source).
The spec's D27 rewrite is the coordinator's, on ledger pull request #5327.

## What was measured before the build

- **Surfaces.**
  - Only the item page sent item text through the splitter (`linkRuns`).
  - On the Waiting on you list, a row's title, why and note sit inside one button, so they cannot hold a link. The `Mentions` line under the row was the only place a row had links, and it listed item references only.
  - Phone and desktop use the same components.
- **Shapes.** On main, none of these linked: `PR #N`, `PR N`, a bare `#N`, `run N`, `review N`, `review run N`, a commit hash. Document paths, with and without `?ref=`, already linked.
- **The three document cases need no change.** These are a branch deleted after merge, a branch name holding a slash, and a branch-only path with no `?ref=`. The Docs reader's branch fallback already opens each at the right branch with a note.
- **Repository.** A pull request or commit opens in the programme's home project repository. That is the project list's measured linking slug, the read the epic page already made. When the slug is unknown, the reference stays words.
- **Commits.** The console has no commit page, so a commit opens on the code host.
- **Review runs.** A review run opens the ordinary run page, which serves any run. For an unknown id it says there is no such run.
- **Server checks.** The server's raise and return checks are unchanged: they refuse addresses, and a reference is not an address.

## What changed

- `shared/release-notes.ts`:
  - `repoSourceOf` splits `owner/repo` once.
  - `commitUrl` builds beside `pullUrl`.
  - Both builders ask one private source check.
  - The epic page's evidence link uses `repoSourceOf` instead of its own split.
- `pwa/src/ledgers/ledgerLinks.ts`, the one splitter, learns these references in the words between addresses:
  - pull request (`PR #12`, `PRs #12 and #13`, `pull request 12`, bare `#14`);
  - run (`run 7`, `review 7`, `review run 7`, `runs 5 and 6`);
  - commit (7 to 40 lowercase hex holding a digit and a letter, also after `@`);
  - qualified `owner/repo#N` and `owner/repo@<sha>`.

  The precedence is:
  1. items;
  2. refused address candidates, as words;
  3. qualified references;
  4. a reference with a name before it, as words (D-10009);
  5. pull and run heads;
  6. bare `#N`;
  7. commits.

  A deny word (`BARE_NUMBER_DENY_WORDS`: call, wave, issue, D, note, mail, claim and the rest of call 6721's list) heads a number list that stays words: "calls #6719 and #6721". A qualified reference links only to a measured slug and never to the home repository.
- In fix round 1 (call 6790), a link leads to the object its words name, so a reference that could name another stays words:
  - after a singular head, a list goes on only with a `#` ("PR #12 and #13"), so the `2` of "PR #12, 2 files changed", the `3` of "PR #12 and 3 others" and the `3` of "run 7, 3 times" are words (D-10002);
  - a plural head before one number is words ("the suite runs 10 tests", "it reviews 3 files", "Runs #7"), and before a list it links every number ("reviews 6408 and 6431") (D-10003);
  - a repository name before a reference, apart by white space or a pull head, keeps it words, measured or not: `owner-b/repo-b #12`, `owner-b/repo-b PR 12`, `owner-b/repo-b <sha>` (D-10004, replaced in fix round 2 by D-10009).
- In fix round 2 (calls 6821 and 6822), every cure fails toward words:
  - a pull reference or a commit is words when the text before it ends in a two-part name (`owner-b/repo-b`, `shared/api.ts`) or in the mark the list's prose leaves for inline code, a writer's link or an image, and between them stands only white space, punctuation other than `#`, or inline formatting: `owner-b/repo-b: #12`, `owner-b/repo-b (#12)`, `owner-b/repo-b, PR 12`, `see owner-b/repo-b @<sha>`, `` `owner-b/repo-b` #12 ``. A word between them frees it (`owner-b/repo-b and PR 12` links), and a run or an item is never held (D-10009, replacing D-10004);
  - the page splits the Markdown's prose once, as the one text the list reads, and gives each text node its share, so the two surfaces judge every reference in the same context (D-10010);
  - every list form (`NUMBER`, `LIST_SEPARATOR`) is written once in the splitter and every head, list and bare rule is built from it (review 6476 F8, under D-10002).
- `pwa/src/lib/hastLinkRuns.ts`:
  - a writer's Markdown link whose address the splitter reads as a pull, run or commit reference stays words;
  - the guard fails closed: a writer's link is kept only with no reference or an item reference, so a reference kind added later is refused;
  - when the guard refuses a writer's link, its words are split into address links only, each drawn as where it opens, and every reference in them is words (call 6791). So `[PR #12](#99)`, `[PR #12](javascript:alert(1))` and `[<sha>](http://…)` are words on the item page.
  - **Change from main:** an item reference in a refused link's words (`[item 12](javascript:…)`) is now words; main linked it.
- `pwa/src/ledgers/useRepoSlug.ts` reads the project list once per mount. Two pure functions decide from it: `repoSlugOf` and `measuredSlugsOf`.
  - The item page passes the home repository and the measured slugs to its splitter.
  - The list passes them to `Mentions`.
  - An item whose home project the list does not measure gets no repository, never another measured one: its pull and commit references stay words, and its runs link.
- `Mentions` draws the links the splitter finds in the prose of a row's title, why and note (`mentionLinks`, pure): each address once, and the row's own item page left out. External links open in a new tab with no opener. Internal links follow the tab-link rule. The line stays outside the row's button.
- The list splits the row's prose, not its raw Markdown. `shared/itemText.ts`, the one item-text scanner, gains a sibling projection, `itemProseText`, beside `itemPlainText`, whose answers are unchanged:
  - it drops code (inline spans and fenced blocks) and a writer's own link or image, words and address;
  - an inline code span, a writer's link and an image leave one private-use mark between spaces (`PROSE_DROPPED`), which D-10009 reads; a fenced block leaves nothing;
  - autolinks stay as `itemPlainText` keeps them.
- Text that names another repository stays words in the forms the cases pin:
  - a hash glued on its left to a name (`github.com/owner-b/repo-b@<sha>`, `name@<sha>`) stays words;
  - a qualified span with a name the address builders refuse (`owner-b/..#12`, `owner-b/.#12`) is held as words;
  - an address the splitter refuses (`http://…`, an unrouted path) is searched for item references only, as on main, so `?sha=<hash>` inside it links nothing.
- The 7 to 40 hex rule is written once in `shared/release-notes.ts`, and the splitter reads it from there.

## The list and the page

Since fix round 2 the two surfaces judge every reference in the same context (D-10010). The page joins the Markdown's prose in reading order into the one text the list reads, splits it once, and gives each text node its share:
- emphasis runs on with the words beside it, so `run **7** passed` links run 7 on both, drawn on the page as its two pieces, each opening run 7;
- between two blocks and after a hard break the parse writes a line break text of its own, which the join keeps, so a list across paragraphs reads alike: `waits on runs 5\n\nand 6` links runs 5 and 6 on both;
- a link, an image, inline code and `kbd` stand as the mark the list's prose leaves, so `` `owner-b/repo-b` #12 `` is words on both, and a fenced block adds nothing.

`item-markdown` pins this agreement on eighteen strings, comparing the page's links with the list's.

What still differs:
- **The list leaves out a writer's own links.** A writer's own Markdown link (a document, an `https` page) is left out of the list, which drops it whole, while the page keeps it. The page splits a refused link's words for addresses only (call 6791), and the list drops the link, so neither surface links a reference in those words.
- **Change from main:** main's list read the raw text, so it listed an `item N` inside code or inside a link's words. The list does not list them now.

## Deviations

- D-9977: object references widen the spec's D27 (plan, "Deviations found").
- D-9978: a writer's link to a pull, run or commit reference stays words (plan; amended for call 6791).
- D-9979: the list's `Mentions` line lists the links in the row's prose (plan; amended in fix round 1).
- D-10002: a later number of a pull or run list needs `#` after a singular head (plan).
- D-10003: a plural head before one number stays words (plan).
- D-10004: a repository name before a reference keeps it words (plan; replaced in fix round 2 by D-10009).
- D-10009: a reference with a name, or the dropped mark, and only spacing, punctuation or formatting before it is words (plan, fix round 2, call 6821).
- D-10010: the page judges each text node with the item's whole prose, as the list does (plan, fix round 2, call 6821).

## Measured during the build

- `[x](<item 12>)` was already words on main. Its address reaches the guard percent-encoded (`item%2012`), which is not an item reference. The plan first said it was a link, and its sentence was corrected in the build (mail 68033).
- So the narrow D-9978 guard is pinned with a stub splitter. It hands the guard an item-reference run, which is kept, and a run-reference run, which is refused.
- Fix round 2: a probe over every block form the item profile draws (paragraphs, lists, quotes, tables, task lists, headings, rules, fenced blocks, hard breaks) found no two block elements side by side without a text node between them. The page's join therefore adds no break of its own, and a mutant that adds one (M24) reds `see #**12** landed`.
- Fix round 2: a probe of D-10009's edges on both surfaces found one disagreement, which the round fixed. With 65 spaces between `owner-b/repo-b` and `#12`, the list, which reads white space collapsed, held the reference, while the page, under a 64-character gap, linked it. White space in the gap is now read however long it runs, and only the punctuation marks, which a name's characters share, are bounded (pinned, and red under M27).
- The look back is bounded: on texts of 120,000 to 680,000 characters built to stress it (4,000 long names each followed by 64 dots and dashes and a reference, 200,000 spaces before one reference, 40,000 bare references), each split took 7 to 49 ms at load 6.7.

## Before and after

Every figure names the commit it was measured at. The eight test files this branch changed or added were taken at the round's code tip, `3a304e16e6`, and run twice: against the base's source (`b00b4ab4a0`, `pwa/src` and `shared` checked out in a clone), and at the tip.

| test file (at `3a304e16e6`) | red against base source | at `3a304e16e6` |
|---|---|---|
| `code-host-urls.test.ts` (new) | 20 of 20 | 0 of 20 |
| `ledger-links.test.ts` | 35 of 86 | 0 of 86 |
| `item-markdown.test.tsx` | 5 of 74 | 0 of 74 |
| `item-view.test.tsx` | 3 of 129 | 0 of 129 |
| `item-text.test.ts` | 5 of 46 | 0 of 46 |
| `ledger-words.test.ts` | 3 of 87 | 0 of 87 |
| `waiting-routes.test.tsx` | 6 of 90 | 0 of 90 |
| `waiting-screen.test.tsx` | 8 of 103 | 0 of 103 |
| all eight | 85 of 635 | 0 of 635 |

The review measured the same files at `dae9d4700d` as 73 red of 605. Fix round 1 added 30 cases: 12 are red against the base, and 18 pass there.

Fix round 1's own red-first runs used the code at `dae9d4700d` (the round's start), not the base (corrected in fix round 2, review 6476 F6):
- 21 of the round's new words cases were red: F1's 7 in `item-markdown`, and F2's 3, F3's 4 and F4's 7 (14) in `ledger-links`; none of them is in `waiting-routes`;
- in `item-markdown` and `item-view`, the eight F1 page cases were red, and the four pinned address cases stayed green;
- the two route cases of F7 were green at `dae9d4700d`, and are red under the route mutant O3d.

**Fix round 2** ran the eight files at the round's head, `ccda646bd0`, with that head's tests against three sources (`pwa/src` and `shared` checked out in a clone):

| test file (tests at `ccda646bd0`) | red against base source (`b00b4ab4a0`) | red against fix round 1 (`4d89ebf55c`) | at `ccda646bd0` |
|---|---|---|---|
| `code-host-urls.test.ts` | 20 of 20 | 0 of 20 | 0 of 20 |
| `ledger-links.test.ts` | 42 of 114 | 10 of 114 | 0 of 114 |
| `item-markdown.test.tsx` | 25 of 94 | 16 of 94 | 0 of 94 |
| `item-view.test.tsx` | 3 of 129 | 0 of 129 | 0 of 129 |
| `item-text.test.ts` | 5 of 46 | 2 of 46 | 0 of 46 |
| `ledger-words.test.ts` | 3 of 87 | 0 of 87 | 0 of 87 |
| `waiting-routes.test.tsx` | 6 of 90 | 0 of 90 | 0 of 90 |
| `waiting-screen.test.tsx` | 8 of 103 | 0 of 103 | 0 of 103 |
| all eight | 112 of 683 | 28 of 683 | 0 of 683 |

Of the 28 red against fix round 1's source:
- every F1 and F2 string the review reported, on both surfaces, the reverse direction `waits on runs 5\n\nand 6` included, with this round's further strings of the same two rules: 8 in `ledger-links` and 14 in `item-markdown`;
- the two pieces and address cases in `item-markdown`;
- the two `item-text` cases that pin the dropped mark, an intended change of `itemProseText`'s answer;
- the address-before case and the bounds case in `ledger-links`.

The cases that pin a mutant, the F3 and F5 limits, the separator forms and the word-between cases pass against fix round 1's source, as intended: they change no behaviour, and each is shown red under its mutant below. The review reported every F1 and F2 string red at `4d89ebf55c`, and each was, so no mail was needed before the code changed.

Browser, `item-object-links` at 390 and 1280: 4 of 4 fail against main's source and 4 of 4 pass at the tip. Fix round 1 did not change that file.

**The whole pwa suite at `a172bcd566`** ran in six shards on a loaded box. Shards 1, 5 and 6 were green. Shards 2 to 4 had ten reds, one case each, in files this branch does not touch:

| shard | file, case | how it failed | alone |
|---|---|---|---|
| 2 | `app`, every ROUTES row is reached by a probe | timed out, 5000 ms | green at load 5.4 |
| 2 | `highlight-measure`, R19 reads the corpus through projects, tree and file only | timed out, 5000 ms | green at load 5.4; red at the same bound at `dae9d4700d` and at this head when run back to back at load 5.8 |
| 2 | `ink-tiers`, a stale exception is itself a FAIL row | timed out, 30000 ms | green at load 5.4 |
| 2 | `collect-lane-section`, each of the six states shows its one Now line | a `getByText` found the previous state's line | green alone at load 12 |
| 3 (load 15.9) | `markup-census`, reads markup at all | timed out, 5000 ms | green, all 11, at load 16.1; `control-census` green, all 14 |
| 3 | `chat-repo-refs`, review 1800 F5-gap stays linear | 1602 ms against a 1500 ms bound | red again alone, at load 6.7 |
| 3 | `accounts-one-poll`, no module but the fleet store calls the accounts read | timed out, 5000 ms | red again alone, at load 6.7 |
| 3 | `lane-order`, bindingWindow is defined once | timed out, 5000 ms | red again alone, at load 6.7 |
| 3 | `build-and-spend`, the coordinator word has one home | timed out, 5000 ms | red again alone, at load 6.7 |
| 4 (load 7.8) | `icon`, the colour-emoji census | timed out, 5000 ms | red again alone, at load 6.7 |

The five files the table marks red again alone were also run in a clone, one file at a time (corrected in fix round 2, review 6476 F6: this sentence counted six and called them four tree scanners). `build-and-spend`, `lane-order` and `icon` timed out at both `dae9d4700d` (load 5.9) and this head (load 11.6), and `accounts-one-poll` and `chat-repo-refs` passed at both. So the repeat reds are this box's speed today, not the branch: the same files time out at the commit the review read. Call 6801 ruled that the census timeout is a load flake. CI's whole pwa run on the pull request is the arbiter.

**Kept as on main.** "Item link kept (stub splitter)" and `[x](<run 7>)` are green on main and at the tip, because the encoded space keeps the latter words.

**Mutants.** Each ran alone in a clone under the temp root, never in the work tree, at `3a304e16e6`. First, the clone's four guard files ran green there (392 tests: `ledger-links` 86, `item-markdown` 74, `item-view` 129, `waiting-screen` 103). Every mutant went red on the case it names:

| mutant | change | red in |
|---|---|---|
| M1 | a number linked with no repository known (a guessed slug) | `ledger-links`, "no repository" |
| M2 | a hex word linked that is not a commit shape | `ledger-links`, "looks like a commit but is not one" |
| M3 | a reference inside a code span split | `item-markdown`, inline code and fenced block |
| M4 | a D-number read as a pull request | `ledger-links`, "another kind of reference stays text" |
| M5 | the writer's link guard dropped | `item-markdown`, seven cases at `3a304e16e6` (six at `dae9d4700d`; the seventh is `[PR #12](#99)`) |
| M5b | the guard refuses any reference, items too | `item-markdown`, "Item link kept (stub splitter)" |
| M6 | items reserved only when an item page is known | `ledger-links`, "an item reference always wins" |
| M7 | the deny-word lists dropped | `ledger-links`, denied words and the walk over the list |
| M8 | an address not taken first, so its words are searched for references | `ledger-links`, "no reference is found inside one", plus the address cases |
| M9 | `Mentions` drawn inside the row's button | `waiting-screen`, two cases |
| M10 | an unmeasured qualified reference resolved against the home repository | `ledger-links`, "qualified, unmeasured" |
| M11 | the list splits the raw Markdown instead of its prose | `ledger-links`, code, fence and writer's link name nothing |
| M12 | a hash glued to a name on its left links | `ledger-links`, three glued forms |
| M13 | a qualified span with a refused name is skipped, not held | `ledger-links`, `owner-b/..#12` (since fix round 2, `owner-b/.#12`, below) |
| M14 | a refused address is searched for object references | `ledger-links`, "a refused address candidate holds no object reference" |
| M15 | a later number after a singular head links with no `#` | `ledger-links`, the three singular-head counts (D-10002) |
| M16 | a plural head before one number links | `ledger-links`, the four plural-head cases (D-10003) |
| M17 | the spaced repository spans dropped | `ledger-links`, the seven repository-name cases (D-10004) |
| M18 | a refused link's words split for references again | `item-markdown`, the seven refused-link cases (call 6791), and `item-view`, one case (corrected in fix round 2, review 6476 F6) |
| O3d | the item route borrows the first measured repository | `waiting-routes`, the two unmeasured-home cases |

M11 to M14 come from the whole-branch review's fix wave, and M15 to M18 and O3d come from fix round 1. M5 and M5b were re-aimed at the guard the fix wave rewrote, and M7 at the deny-word line fix round 1 rewrote. O3d is the review's own route mutant.

**Fix round 2's mutants** ran the same way, in a clone, one at a time. Every mutant above was run again at `410f63bebb`, after the regular expressions and the page's split they reach were rewritten, and each was red on its cases except M13; four needed new aim or a new case:
- M4 was re-aimed at the rebuilt `BARE_NUMBER` (2 red), M17 now drops the named tier (21 red), and M18 was re-aimed at the narrowed splitter's new line (7 red in `item-markdown`, 1 in `item-view`);
- M13 went green once D-10009 held `owner-b/..#12` by itself. `owner-b/.#12`, whose one `.` cannot be both a name and the gap, is pinned for it at `91c723e0b3` and is red under it.

Review 6476 F4's six mutants and this round's own:

| mutant | change | measured at | red in |
|---|---|---|---|
| X2a | the list separator without its `&` forms | `410f63bebb` | `ledger-links`, 4: the item-list case and three denied-word cases |
| X2b | the list separator without `or` | `410f63bebb` | `ledger-links`, 2 denied-word cases |
| X2c | the list separator without a conjunction after a comma | `410f63bebb` | `ledger-links`, 3 denied-word lists (`, and`, `, or`, `, &`) |
| X3a | a plural head matched in lower case only | `410f63bebb` | `ledger-links`, `PRS 12 and 13` and `RUNS 5 and 6` |
| X4b | D-10009 asked of the words between addresses, not the whole text | `410f63bebb` | `ledger-links`, the address-before case |
| X4d | D-10009's gap white space only | `ccda646bd0` | `ledger-links`, 9 punctuation cases |
| M19 | the page splits each text node alone again | `410f63bebb` | `item-markdown`, 12 cases |
| M20 | D-10009 without the dropped mark | `ccda646bd0` | `item-markdown`, 3: inline code, a writer's link, and the address case |
| M21 | `itemProseText` leaves a space for a dropped span | `410f63bebb` | `item-markdown`, inline code and a writer's link |
| M22 | the page's join leaves a space for a dropped span | `410f63bebb` | `item-markdown`, 3 cases |
| M23 | a cut link's edge spaces kept inside the anchor | `410f63bebb` | `item-markdown`, the pieces case |
| M24 | every element's text set apart by spaces | `410f63bebb` | `item-markdown`, `see #**12** landed` |
| M26 | a fenced block stands as the dropped mark | `410f63bebb` | `item-markdown`, the fenced block then `PR #12` |
| M27 | the gap's white space bounded at 64 again | `ccda646bd0` | `item-markdown`, 65 spaces between a name and `#12` |

The separator survived F4's first cases because, after a singular head, a later pull number carries its own `#`, which the bare `#N` rule links by itself: there no separator form changes a link, so a mutant of it is equivalent for a pull list. The separator is one source (`LIST_SEPARATOR`) that an item list and a denied word's list read too, and there each form decides, so the cases that kill X2a, X2b and X2c are written there.

## Item text and chat marks (call 6789)

`pwa/src/lib/chatMarks.ts` (D-8172) recognises the same kinds of reference in chat prose. It is a separate mechanism for a different text, and each of these differences was measured on the same strings, at `3a304e16e6`:

| text | chat marks | item splitter |
|---|---|---|
| `item #12` | pull request `#12` | item 12 (items claim first) |
| `PRs 12 and 13`, `pull request 12`, `items 12 and 13`, `runs 5 and 6` | nothing (no heads or lists) | each number |
| `calls #6719 and #6721` | two pull requests | words (deny words) |
| `see name@<sha>` | a commit | words (a glued `@`) |
| `owner-b/repo-b #12` | pull request `#12` | words (D-10009) |
| `#1234567` | words (six digits at most) | pull request 1234567 |

The repository and the objects that can link differ too:
- **Chat** reads the repository from the message's own evidence and the session's project (`chatRefs.ts`, `chatRepoEvidence.ts`), and links a run or item of fewer than three digits only when the console holds it (`SMALL_ID_DIGITS`).
- **The splitter** reads the programme's home repository and the project list's measured slugs, and links any run.

Item text is a coordinator's record of a programme, and chat is a session's own conversation, so the two answer to different repositories and different evidence. That is the recorded reason for two mechanisms. No consolidation was done in this wave.

## Left as words, and why

- **Option labels.** An option's words sit inside its radio's label, which takes inline marks only and no link (desktop polish wave 186). A link there would be a control inside a control.
- **The Decisions tab's proposal title.** It is itself a link to the proposal's page, and a link never holds a link.
- **The programme screen's "Asked for by" label.** In the stored-secrets list it names the asking item by its title alone, as plain words in a one-line row. The same title links its references on the item's own page and in the list's Mentions line.

## Known edges

These are stated limits of the ruled grammar, measured at `6eddfb3100`:
- `run 3 times` links run 3, `review 1` links run 1 and `re-run 2` links run 2. The run page says when there is no such run.
- `#1 priority` links pull request 1.
- Numbered options: in `Options: #1 merge now, #2 wait` the `#1` stays words after the deny word `option`, and `#2` links pull request 2 by the bare `#N` rule.
- `PR: #12` links its `#12` by the bare `#N` rule, which is correct.
- Words made only of hex with a digit and a letter link as commits: `e2e1234`, `added12`, `facade1` and `12345678a`.
- After a deny word, a list keeps every number as words, so in "wave 275 and #7" the `#7` stays words.
- An `@` after punctuation, with no name before it, leaves a hash a home commit: `(@abc1234)` and `:@abc1234` link.

Measured at `ccda646bd0`, on the list and on the page alike (fix round 2, review 6476 F3 and F5, and the round's own probe):
- A two-part name with a slash before a reference keeps it words, whether or not it is a repository or a file: `and/or #12`, `see pwa/src #12`, `See shared/api.ts. PR #12` and `in shared/api.ts, PR #12 follows` stay words (D-10009). So does a date or an address written the same way: `on 12/19, PR #12 merged` and `/runs/12 #5` keep the reference words (the address `/runs/12` links).
- Inline code or a writer's link, then only punctuation, keeps a reference words: `` Run `npm test`: PR #12 `` and `See [the plan](…): PR #12` do; `` Run `npm test`, then PR #12 `` links, because a word stands between.
- D-10009 holds pull references and commits only: `owner-b/repo-b run 7` links run 7, and `owner-b/repo-b item 4` links item 4.
- D-10009's bounds: a name's last part over 100 characters, or more than 64 punctuation marks between the name and the reference, frees the reference, which then links. White space is read however long it runs.
- After a plural head, two counts read as a list: `it runs 10 and 12 tests` links runs 10 and 12.
- A colon after a plural head makes no head: `PRs: 12 and 13` is words.
- A first number past the safe-integer range drops the whole list: `runs 9999999999999999 and 7` is words.

Other edges:
- "No repository given" differs by surface. The list still links runs, while an item page shown with no repository information links none. Every route passes the information today, so no screen shows the difference.
- The project list is read once per mount and never retried. After a failed read, pull request and commit references stay words until the page is opened again. The desktop item route reads the list twice, once for the page and once for its list column, which the plan allows.
- An address that the splitter refuses, which starts `docs/` and looks like `owner/repo#N`, stays words even when `docs/repo` is a measured repository. This is contrived.

## Process slips

- One implementer appended a block of `mentionLinks` tests to `ledger-links.test.ts` through a shell heredoc instead of the file tools. Its content was reviewed and is correct, and every other edit went through the file tools.
- `pwa/test/waiting-routes.test.tsx` was edited in Tasks 4 and 5 while no claim covered it. It was claimed before fix round 1 edited it.
- Fix round 2 first wrote D-10009's gap as 64 characters of white space or punctuation, in code and in the plan. The round's own probe found that the list and the page disagreed past that bound, and the round corrected both before its push.
