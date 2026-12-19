# Item text references open their objects (desktop polish wave 275)

Ticket: item text object links. Run 6451. Plan: `docs/superpowers/plans/2026-12-19-item-text-object-links.md`.
Coordinator calls: 6653 (the scope), 6719 (qualified references), 6721 (go with changes).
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
  - run (`run 7`, `review 7`, `review run 7`);
  - commit (7 to 40 lowercase hex holding a digit and a letter, also after `@`);
  - qualified `owner/repo#N` and `owner/repo@<sha>`.

  Precedence is items, then qualified references, then heads, then bare `#N`, then commits. A deny word (`BARE_NUMBER_DENY_WORDS`: call, wave, issue, D, note, mail, claim and the rest of call 6721's list) heads a number list that stays words: "calls #6719 and #6721". A qualified reference links only to a measured slug and never to the home repository.
- `pwa/src/lib/hastLinkRuns.ts`: a writer's Markdown link whose address the splitter reads as a pull, run or commit reference stays words.
- `pwa/src/ledgers/useRepoSlug.ts` reads the project list once per mount. Two pure functions decide from it: `repoSlugOf` and `measuredSlugsOf`.
  - The item page passes the home repository and the measured slugs to its splitter.
  - The list passes them to `Mentions`.
- `Mentions` draws every link the splitter finds in a row's title, why and note (`mentionLinks`, pure): each address once, the row's own item left out. External links open in a new tab with no opener. Internal links follow the tab-link rule. The line stays outside the row's button.

## Deviations

- **D-9977.** The spec's D27 had three link kinds. This wave adds object references: pull request, run and review, commit, and the two qualified forms. Calls, waves and D-numbers stay words, and so does a number after a deny word.
- **D-9978.** A writer's link whose address the splitter reads as a pull, run or commit reference stays words. An item-reference run keeps today's judgement.
  - Measured during the build: `[x](<item 12>)` was already words on main. Its address reaches the guard percent-encoded (`item%2012`), which is not an item reference. The plan first said it was a link; the plan's sentence was corrected in the build (mail 68033).
  - The narrow guard is pinned with a stub splitter: it hands the guard an item-reference run, which is kept, and a run-reference run, which is refused.
- **D-9979.** The list's `Mentions` line now lists every link in the row's text, not only items. The row's text sits inside a button, so this line is the one place a list row can offer links.

## Before and after

Red first means red on the base before the change and green at the tip:

| check | before | after |
|---|---|---|
| `code-host-urls.test.ts` (new) | 17 failed | green |
| `ledger-links.test.ts`, object references | 14 failed of 49 | green |
| the same, deny-word lists (fix round) | 2 failed | green |
| `item-markdown.test.tsx`, writer's link guard | 5 failed of 66 | green |
| item view and ledger links, repository read | 6 failed | green |
| list Mentions, the words and the pure links | 12 failed | green |
| browser, `item-object-links` at 390 and 1280 | 4 of 4 failed on main | 4 of 4 pass |

**Kept as on main.** "Item link kept (stub splitter)" and `[x](<run 7>)` are green on main and at the tip, because the encoded space keeps the latter words.

**Mutants.** Each ran alone in a clone under the temp root, never in the work tree, after the clone's four guard files ran green (353 tests). Every one went red on the case it names:

| mutant | change | red in |
|---|---|---|
| M1 | a number linked with no repository known (a guessed slug) | `ledger-links`, "no repository" |
| M2 | a hex word linked that is not a commit shape | `ledger-links`, "looks like a commit but is not one" |
| M3 | a reference inside a code span split | `item-markdown`, inline code and fenced block |
| M4 | a D-number read as a pull request | `ledger-links`, "another kind of reference stays text" |
| M5 | the writer's link guard dropped | `item-markdown`, five cases |
| M5b | the guard refuses any reference, items too | `item-markdown`, "Item link kept (stub splitter)" |
| M6 | items reserved only when an item page is known | `ledger-links`, "an item reference always wins" |
| M7 | the deny-word lists dropped | `ledger-links`, denied words and the walk over the list |
| M8 | an address not taken first, so its words are searched for references | `ledger-links`, "no reference is found inside one", plus the address cases |
| M9 | `Mentions` drawn inside the row's button | `waiting-screen`, two cases |
| M10 | an unmeasured qualified reference resolved against the home repository | `ledger-links`, "qualified, unmeasured" |

## Left as words, and why

- **Option labels.** An option's words sit inside its radio's label, which takes inline marks only and no link (desktop polish wave 186). A link there would be a control inside a control.
- **The Decisions tab's proposal title.** It is itself a link to the proposal's page, and a link never holds a link.
- **The programme screen's "Asked for by" label.** In the stored-secrets list it names the asking item by its title alone, as plain words in a one-line row. The same title links its references on the item's own page and in the list's Mentions line.

## Known edges

- Prose such as "run 3 times" or "#1 priority" links. This follows from the ruled grammar, which item references share. The worst case is a run page saying there is no such run, or a pull request page that does not exist.
- After a deny word, a list keeps every number as words, so in "wave 275 and #7" the `#7` stays words.

## Process slip

One implementer appended a block of `mentionLinks` tests to `ledger-links.test.ts` through a shell heredoc instead of the file tools. Its content was reviewed and is correct, and every other edit went through the file tools.
