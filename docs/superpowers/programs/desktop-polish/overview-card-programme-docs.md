# Overview card: the programme's documents (task note)

Desktop polish wave 242, run 5854, work ticket overview-card-programme-docs (completion Task 6c in
[the completion plan](../../plans/2026-11-23-desktop-polish-completion.md)). The design is
[the Overview card spec, section 2.8](../../specs/2026-11-29-session-overview-card-design.md) ("Docs becomes a section of the
programme's documents"). The interface is the Docs reader's hand-over,
[`w101-programme-key-docs-hand-over.md`](../native-docs-reader/w101-programme-key-docs-hand-over.md). The Work map's panel,
whose read this wave shares, is [`programme-docs-panel.md`](programme-docs-panel.md).

## State

- 2026-12-13: brief acked; claims taken; the read characterized, then moved unchanged; the section built red first; local
  fixture verification in jsdom and a real Chrome. No signed-in live acceptance in this wave (the brief keeps rollout and the
  drawer's breadcrumb and title evidence separate, after landing).

## What it is

A Docs section in the session Overview card, drawn only for a session in a programme. It folds from its heading like the
card's other sections, folded by default, its pill the count of the programme's full list of documents. Open, it shows under
two small labels, Specs then Plans, the first key document of each in the helper's rank order: an icon and the title, cut with
an ellipsis on one line, the full title and the row's one fact (only on a branch, or on none) on hover and to a screen reader.
A row with an address is an in-app link; a row without one is text. Then See all, an in-app link to the programme's full list.
Under the session screen a plain click on either opens the Docs drawer there (the existing `useTabLink` navigation).

While the section is drawn, the Overview section's Docs door gives way to it. A session in no programme keeps that door to its
project's docs, and no programme read is made. The command palette's Docs act is untouched.

## Commits

| Commit | What |
|---|---|
| `test(programme-docs): pin the key documents read's default reader before extraction` | Characterization, green on main's code: with no reader handed in, the hook reads `api.docs.programme(project, slug, null)`. The existing panel suite already pinned the rest of the read (one read, a new epoch, the one ask again, never a third read, client cases, no project, a throw, a held answer for another programme or project, a malformed ok answer, no ask again after cleanup). |
| `refactor(programme-docs): move the key documents read into its own file, unchanged` | `useProgrammeKeyDocs`, `KeyDocsReader` and the answer shaping move from `ProgrammeDocsPanel.tsx` to `ledgers/useProgrammeKeyDocs.ts`, byte for byte. The panel, the programme screen and the test change only their imports. The guard's display list names the read's new file. |
| `test(overview): the card's Docs section, red first` | The new suite, measured red (the words module missing). |
| `feat(overview): the card's Docs section …` | The section, the one read in the card, the door, the project, the pins that name the card's sections, the census rows, the CSS, the browser file and this note. |

## Files

| File | Ring, context | What it holds |
|---|---|---|
| `pwa/src/ledgers/useProgrammeKeyDocs.ts` (new, moved) | L4, C5 | The one key documents read, shared by the Work map's panel and the card. On the guard's display-only list. |
| `pwa/src/ledgers/ProgrammeDocsPanel.tsx` | L4, C5 | The panel alone now; unchanged behaviour. |
| `pwa/src/inspector/overviewDocsWords.ts` (new) | L1, C3 | The section's view of a read (pill, body, See all), the preview rule, its own sentences, and `sessionDocsProject`. It asks the panel's `docsPanelView` for the count, the failure sentences and See all's name, so the two never disagree. |
| `pwa/src/inspector/OverviewDocsSection.tsx` (new) | L4, C3 | Draws the section from the read the card hands it; reads nothing. |
| `pwa/src/inspector/OverviewCard.tsx` | L4, C3 | Holds the one read, above the column, the float and the sheet. |
| `pwa/src/inspector/OverviewSections.tsx`, `OverviewDoorsSection.tsx`, `overviewWords.ts` | L4, L4, L1 | The section's place (after Work state), the door giving way, the fold default (`docs: true`). |
| `pwa/src/screens/SessionScreen.tsx` | L4 | Hands the card the project from the row and the runs it holds. |
| `pwa/src/inspector/overview.css` | | The labels, the plain row, the note and See all, existing tokens and inks. |

No server field, route or permission; no change to the Docs drawer, the Docs reader or `pwa/src/lib/api.ts` (a peer's claim).

## Decisions (mine, as the brief and the hand-over allow)

- **One read, above the placements.** The card calls the shared hook once (`epoch` 0, no Refresh on the card), so the folded
  heading has its count on arrival and no fold, closed float or sheet, or crossing between them reads again. The card is keyed
  by the session, so the next session reads afresh. With no programme the hook is not ready and asks nothing.
- **The project.** The programme screen's own choice (`keyDocsProject`) with the session itself as the session whose project
  stands in: the programme's home project when a run of it names one (`homeProjectOf`), else the project on the session's own
  fleet row, never one parsed from the session id. Both come from the screen's measured row and runs.
- **The preview.** The first key document of the Specs group and of the Plans group, by `section`, in the helper's order,
  whether or not it has an address; Specs before Plans whatever their ranks. No other group, so no Notes (the helper never makes
  a note key) and no Design.
- **States.** An ok answer with no keys is empty whatever `keyFrom` says, heading included, with See all. Unmeasured keys say
  their own sentence (the panel's says "Refresh may find them"; the card has no Refresh, so its own says See all lists every
  document), with See all. Keys with no spec or plan among them say so, with See all. A failed read says the panel's sentence for
  its word, "not read" on the heading, and offers no See all. Reading shows no pill.
- **Place and fold.** After Work state, before the Landing slot (Work state follows Programme, spec section 2.9), folded by
  default, its fold remembered with the card's others (`sectionFold.ts`).
- **The row's form.** The Overview rows' own (`insp-doors` / `insp-link`), so the truncation, highlight and tap floor are the
  card's existing ones.

## Verification

Red first: `test/overview-docs-section.test.tsx` was committed before the code and failed to load (the words module missing).
The characterization case was green on main's code before the move, and the panel's suites stayed green across the move.

Local, through `ccrc test` with package-local binaries and bounded workers, at the build commit:

| What | Result |
|---|---|
| The panel's and its words' suites, before and after the move | 38 passed, both times |
| The programme screen's suites (`test/programme-screen*`) after the move | 113 passed |
| The server's single-definition guard file holding the display list (`roster-bash`) | 127 passed |
| The new suite, then with the section-order, fold-default and census pins | 21 passed; with the pins, 4 files, 113 passed |
| The PWA unit suite whole (`--maxWorkers=4`), which typechecks too | 832 files, 27742 passed, 1 expected fail, 2 skipped; no type errors |
| PWA typecheck (`tsc --noEmit`) | clean |
| Server ring, single-definition, growth, file-split, anchor and citation guards | 2228 passed and 3 timed out at 20 s while the PWA suite ran beside them (outward edges, advance switches, docs ring); those 3 files alone: 150 passed |
| Whole-tree guards: build-dist, delegation words (PWA), hibernation and delegation censuses (server) | 39 and 54 passed; no case-only name clash among tracked files (measured on `git ls-files`) |
| The new browser file (both skins at 390, 1280 and 1920 px) | first run red at every view: the long title was clipped, not cut (its grid tracks sized to the title's one line); fixed in the CSS (`minmax(0, 1fr)` tracks, `min-width: 0` boxes); then 6 passed |

## Mutation table

22 mutants, each applied to a scratch copy of the tree (`git archive`), never to this checkout, and run against the new
suite, the fold-default pins and the section-order pins (46 cases; green unmutated). All 22 killed.

| Id | Mutant | Cases red |
|---|---|---|
| M1 | the last key of each group, not the first | 6 |
| M2 | Plans before Specs | 4 |
| M3 | the first ranked row skipped when it has no address | 2 |
| M4 | a row with no address drawn as a link | 1 |
| M5 | other groups previewed (Design, Notes) | 5 |
| M6 | the pill counts the keys, not the full list | 5 |
| M7 | See all dropped on empty keys | 3 |
| M8 | unmeasured keys drawn as the empty state | 1 |
| M9 | a failed read drawn in the empty sentence | 2 |
| M10 | a failed read offering See all | 2 |
| M11 | the read in the section (one per placement), not the card | 6 |
| M12 | a read with no programme | 1 |
| M13 | the section drawn with no programme | 1 |
| M14 | the Docs door kept beside the section | 1 |
| M15 | the door filter ignores the section | 1 |
| M16 | a row link bypasses the Docs navigation | 1 |
| M17 | See all bypasses the Docs navigation | 1 |
| M18 | the project read off the session id | 1 |
| M19 | the home project ignored | 1 |
| M20 | the card ignores the project the screen hands it | 1 |
| M21 | the card reads again on every render | 11 |
| M22 | the section starts open | 8 |

## Reach

The change reaches the PWA (its jsdom suite, run whole above) and one server test file (the single-definition guard's display
list, run above). A pull request's fast run does not run the browser leg; the merge queue is its arbiter. Locally I ran the
browser cases the change can reach: the new file, every existing browser file that opens the card with a session in a programme
(`overview-card`, `one-waiting-page`, `row-fit`, `delegation-rows`, `archive-claims-sheet`, `refined-phone`), the Work state
section's file (the section now sits after it) and the Docs drawer's ways in (the card's Docs door for a session in no
programme). Result, with the CSS fix: 9 files, 522 passed. After the CSS fix, the PWA tests that read the browser folder or
`overview.css` from disk: 59 files, 2512 passed, 2 skipped. I made no isolated comparison against main, because nothing
reached was red.

## Routing

The brief routed implementation to Sonnet implementers. The chain was short and each step depended on the one before (pin,
move, red, build), so I wrote it in the main thread, test first, and measured it with the mutants above. A Sonnet (high) task
reviewer read the whole diff against Task 6c, the spec section and the brief. It found nothing blocking. Its one medium, the
CSS fix and this note not yet committed, is closed by the push. It raised two points within the brief's scope, recorded here
for the review run to rule on:

- **The door gives way in every state of the section.** That includes a failed read and no project, where the section offers no
  See all. So a session in a programme whose read fails has no Docs link on the card; the command palette still has one. The
  brief says to replace the door when the programme section is present, so I built that. Keeping the door unless the read
  answered is the one-line alternative (`programmeDocs` in `OverviewSections.tsx`).
- **The card never reads again while it stays mounted.** It has no Refresh and does not poll, as the brief asks, so a key
  document changed while the card is open shows on the next session open.

The independent review is the review run.

## Deviations found

None. Nothing differs from the plan's Task 6c or the brief.
