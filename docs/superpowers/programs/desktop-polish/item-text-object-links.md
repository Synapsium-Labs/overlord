# Item text references open their objects (desktop polish wave 275)

Ticket: item text object links. Run 6451. Plan: `docs/superpowers/plans/2026-12-19-item-text-object-links.md`.
Coordinator calls: 6653 (the scope), 6719 (qualified references), 6721 (go with changes); in fix round 1, after review 6470:
6790 (the grammar), 6789 (chat marks) and 6791 (a refused link's words).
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
  4. a repository name before a reference, as words;
  5. pull and run heads;
  6. bare `#N`;
  7. commits.

  A deny word (`BARE_NUMBER_DENY_WORDS`: call, wave, issue, D, note, mail, claim and the rest of call 6721's list) heads a number list that stays words: "calls #6719 and #6721". A qualified reference links only to a measured slug and never to the home repository.
- In fix round 1 (call 6790), a link leads to the object its words name, so a reference that could name another stays words:
  - after a singular head, a list goes on only with a `#` ("PR #12 and #13"), so the `2` of "PR #12, 2 files changed", the `3` of "PR #12 and 3 others" and the `3` of "run 7, 3 times" are words (D-10002);
  - a plural head before one number is words ("the suite runs 10 tests", "it reviews 3 files", "Runs #7"), and before a list it links every number ("reviews 6408 and 6431") (D-10003);
  - a repository name before a reference, apart by white space or a pull head, keeps it words, measured or not: `owner-b/repo-b #12`, `owner-b/repo-b PR 12`, `owner-b/repo-b <sha>` (D-10004).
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
  - autolinks stay as `itemPlainText` keeps them.
- Text that names another repository never opens the home one:
  - a hash glued on its left to a name (`github.com/owner-b/repo-b@<sha>`, `name@<sha>`) stays words;
  - a qualified span with a name the address builders refuse (`owner-b/..#12`) is held as words;
  - an address the splitter refuses (`http://…`, an unrouted path) is searched for item references only, as on main, so `?sha=<hash>` inside it links nothing.
- The 7 to 40 hex rule is written once in `shared/release-notes.ts`, and the splitter reads it from there.

## One rule for the list and the page

Every link either surface draws leads to the object its words name. The two surfaces differ in what they link, as follows.
- **The list links some references the page does not.** The page splits each text node of the Markdown alone, while the list reads the row's flattened prose. So where emphasis cuts a reference, the list links it and the page does not: `run **7** passed` gives run 7, and `item **5** and PR #6` gives item 5.
- **The list leaves out a writer's own links.** A writer's own Markdown link (a document, an `https` page) is left out of the list, which drops it whole, while the page keeps it. The page splits a refused link's words for addresses only (call 6791), and the list drops the link, so neither surface links a reference in those words.
- **Change from main:** main's list read the raw text, so it listed an `item N` inside code or inside a link's words. The list does not list them now.

## Deviations

- D-9977: object references widen the spec's D27 (plan, "Deviations found").
- D-9978: a writer's link to a pull, run or commit reference stays words (plan; amended for call 6791).
- D-9979: the list's `Mentions` line lists the links in the row's prose (plan; amended in fix round 1).
- D-10002: a later number of a pull or run list needs `#` after a singular head (plan).
- D-10003: a plural head before one number stays words (plan).
- D-10004: a repository name before a reference keeps it words (plan).

## Measured during the build

- `[x](<item 12>)` was already words on main. Its address reaches the guard percent-encoded (`item%2012`), which is not an item reference. The plan first said it was a link, and its sentence was corrected in the build (mail 68033).
- So the narrow D-9978 guard is pinned with a stub splitter. It hands the guard an item-reference run, which is kept, and a run-reference run, which is refused.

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

Fix round 1's own red-first runs used the code at `dae9d4700d` (the round's start), not the base:
- in `ledger-links`, `item-markdown` and `waiting-routes`, 21 of the round's new words cases were red (F1 7, F2 3, F3 4, F4 7);
- in `item-markdown` and `item-view`, the eight F1 page cases were red, and the four pinned address cases stayed green;
- the two route cases of F7 were green at `dae9d4700d`, and are red under the route mutant O3d.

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

Of the six that went red again alone, the four tree scanners were also run in a clone, one file at a time. `build-and-spend`, `lane-order` and `icon` timed out at both `dae9d4700d` (load 5.9) and this head (load 11.6), and `accounts-one-poll` and `chat-repo-refs` passed at both. So the repeat reds are this box's speed today, not the branch: the same files time out at the commit the review read. Call 6801 ruled that the census timeout is a load flake. CI's whole pwa run on the pull request is the arbiter.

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
| M13 | a qualified span with a refused name is skipped, not held | `ledger-links`, `owner-b/..#12` |
| M14 | a refused address is searched for object references | `ledger-links`, "a refused address candidate holds no object reference" |
| M15 | a later number after a singular head links with no `#` | `ledger-links`, the three singular-head counts (D-10002) |
| M16 | a plural head before one number links | `ledger-links`, the four plural-head cases (D-10003) |
| M17 | the spaced repository spans dropped | `ledger-links`, the seven repository-name cases (D-10004) |
| M18 | a refused link's words split for references again | `item-markdown`, the seven refused-link cases (call 6791) |
| O3d | the item route borrows the first measured repository | `waiting-routes`, the two unmeasured-home cases |

M11 to M14 come from the whole-branch review's fix wave, and M15 to M18 and O3d come from fix round 1. M5 and M5b were re-aimed at the guard the fix wave rewrote, and M7 at the deny-word line fix round 1 rewrote. O3d is the review's own route mutant.

## Item text and chat marks (call 6789)

`pwa/src/lib/chatMarks.ts` (D-8172) recognises the same kinds of reference in chat prose. It is a separate mechanism for a different text, and each of these differences was measured on the same strings, at `3a304e16e6`:

| text | chat marks | item splitter |
|---|---|---|
| `item #12` | pull request `#12` | item 12 (items claim first) |
| `PRs 12 and 13`, `pull request 12`, `items 12 and 13`, `runs 5 and 6` | nothing (no heads or lists) | each number |
| `calls #6719 and #6721` | two pull requests | words (deny words) |
| `see name@<sha>` | a commit | words (a glued `@`) |
| `owner-b/repo-b #12` | pull request `#12` | words (D-10004) |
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
- A two-part name with a slash before a reference keeps it words, whether or not it is a repository: `and/or #12` and `see pwa/src #12` stay words (D-10004).
- An `@` after punctuation leaves a hash a home commit: `(@abc1234)` and `:@abc1234` link.

Other edges:
- "No repository given" differs by surface. The list still links runs, while an item page shown with no repository information links none. Every route passes the information today, so no screen shows the difference.
- The project list is read once per mount and never retried. After a failed read, pull request and commit references stay words until the page is opened again. The desktop item route reads the list twice, once for the page and once for its list column, which the plan allows.
- An address that the splitter refuses, which starts `docs/` and looks like `owner/repo#N`, stays words even when `docs/repo` is a measured repository. This is contrived.

## Process slips

- One implementer appended a block of `mentionLinks` tests to `ledger-links.test.ts` through a shell heredoc instead of the file tools. Its content was reviewed and is correct, and every other edit went through the file tools.
- `pwa/test/waiting-routes.test.tsx` was edited in Tasks 4 and 5 while no claim covered it. It was claimed before fix round 1 edited it.
