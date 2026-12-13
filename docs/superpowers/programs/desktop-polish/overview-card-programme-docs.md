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

Red first: the new suite failed to load (the words module missing) before the build.

Local, through `ccrc test`:

- PENDING (filled in at the push).

## Mutation table

PENDING (filled in at the push).

## Reach

The change reaches the PWA (jsdom suite whole) and one server test file (the single-definition guard's display list), so the
browser cases it can reach are the new file and the card's existing browser files that draw a session in a programme.

## Deviations found

None. Nothing differs from the plan's Task 6c or the brief.
