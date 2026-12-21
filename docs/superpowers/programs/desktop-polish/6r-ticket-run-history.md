# Task 6r (wave 251): a ticket's row lists every run that worked on it

Task note for desktop-polish Task 6r, wave 251, ticket `programme-screen-ticket-run-history`. Before this wave a ticket row in
the Work map tab drew at most two run pills: its current run and its last failed run. A ticket that several runs worked on
(a first attempt that failed, a retry) hid the rest. Review runs hold no ticket and are left out of the list. Now the server's plan read carries, on each ticket, the
list of every run that held it, and the console draws the newest twelve as pills and counts the others as "+n earlier runs".

## 1. What is built

- **Wire (commit `bb96570fc7`).** `WorkItemView.runHistory?: WorkItemRun[]` in `shared/plan.ts`, each entry
  `{ runId, wave, state, closedBy, closeDetail }`, oldest first, filled by `workMapOf` (`server/src/coord/workMap.ts`). The
  wire carries every run; nothing is cut there.
- **Reader and bound (commit `1cca4ff80f`).** `pwa/src/ledgers/workTree.ts` owns `runHistoryOf` (the one reader of the field,
  null for an absent or malformed one, so an older server draws as before) and `TICKET_PILLS_MAX = 12`. `pillsOf` draws the
  newest twelve, or eleven plus the ticket's current run added back when the history lacks it, and `TreeTicket.earlierRuns`
  counts the runs not drawn. The Runs & claims join (`runsTable.ts`) reads the same reader.
- **The row.** `WorkMapTab.tsx`'s `TicketRow` draws `<span class="pw-earlier">+3 earlier runs</span>` before the
  pills (see `D-9822`), inside `.pw-pills`, when `earlierRuns > 0`. The words are `earlierRunsWords` in `workTreeWords.ts`
  ("+1 earlier run", "+3 earlier runs"). `.pw-map .pw-earlier` joins the secondary-ink selector group in `programmeWork.css`
  (no new colour or token) and has its own small rule, `align-self: center`.

## 2. Where the run-to-ticket link is read from, and the bound

The link is `runs.ticketId`, read through the existing `programmeWorkRuns`: no new read, no new column. A run's ticket key is
folded through the same `canonical` as the rest of the read, so an auto ticket folded into a plan ticket lists its runs under
the plan ticket. The bound of twelve pills is a display limit in the console only. The wire carries every run, so another
reader (the Runs & claims join, a later screen) is not limited by it.

## 3. Red-first evidence, by commit

- **`bb96570fc7` (server).** Before the implementation `test/work-map.test.ts` was `7 failed | 97 passed (104)` (H1, H2, H3, H4,
  H4b, H5, H7; H6 pins what stays and passed), e.g. `expected undefined to deeply equal [ { runId: 3, wave: 3, ...(3) }, ... ]`.
  Green after: `Test Files 2 passed, Tests 165 passed` (`work-map`, `plan-phases`).
- **`1cca4ff80f` (console reader and bound).** Before: `Tests 10 failed | 52 passed (62)` over `work-tree` and `runs-table`
  (P1 to P8, R1, R2; P5 `TypeError: runHistoryOf is not a function`), and the server's single-definition case S1 red
  (`expected [] to deeply equal [ 'pwa/src/ledgers/workTree.ts' ]`). Green after: `Test Files 4 passed, Tests 271 passed`, S1
  `Tests 6 passed`.
- **This commit (row).** Case T1 (`test/work-map-tab.test.tsx`, "a ticket whose history lists 15 runs draws the newest 12 ...")
  was red before the row change: `expected undefined to be '+3 earlier runs'`, `Tests 1 failed | 97 passed (98)`; the case
  beside it (exactly 12 runs, no such text) passed already, as it pins what must stay. Green after, with
  `programme-screen`, `contrast`, `runs-claims-tab` and `work-tree`: `Test Files 5 passed, Tests 694 passed`.

## 4. Mutants and the cases that killed them

Server (`WORK_MAP_SET`, run by `mutation-floors -t workMap`, every one killed; the kills as review 6125 measured them on the tip):

| id | change | killed by |
|---|---|---|
| RH-1 | the history pass removed | H1 "lists every work run that held it, oldest first", H2, H3, H4, H4b, H5, H7 |
| RH-2 | `canonical(...)` dropped from the key | H4 "a folded auto ticket's run is listed", H4b |
| RH-3 | sort removed | H1, H2, H3, H4b |
| RH-4 | sort reversed | H1, H2, H3, H4b |
| RH-5 | close facts fixed at null | H7 "a run's close facts ride its entry" |
| RH-6 | the pass reads `input.runs` (review runs admitted) | H5 "only this programme's work runs ..." |

Console, M1 to M9 on the reader and M10 to M12 on the row, applied and reverted by hand:

| # | change | killed by |
|---|---|---|
| M1 | history branch of `pillsOf` removed | P1, P2, P3, P4, P6, P7, P8 |
| M2 | frame-first fact order swapped | P2 |
| M3 | "history governs" replaced by a union with the last failed run | P3 |
| M4 | the slice keeps the oldest twelve | P4, P6 |
| M5 | current-run add-back removed | P6 |
| M6 | `runHistoryOf`'s fallback to null removed | P5 |
| M7 | numeric `wave` check removed | P5 |
| M8 | `runStateWord(r)` replaced by the bare state table | P7 |
| M9 | `ticketsByRun`'s history branch removed | R1, R2 |
| M10 | the `.pw-earlier` span removed from the row | T1 "a ticket whose history lists 15 runs ..." (`expected undefined to be '+3 earlier runs'`, the red of section 3) |
| M11 | the count moved back after the pills | T1 (its order assertions: the count is the pills' first child and precedes the first run link) |
| M12 | `.pw-map .pw-earlier` removed from the secondary-ink selector group | the CSS pin beside the `.pw-carried` pins, "the tree's own rules use tokens only ..." (measured red: that one case failed, `Tests 1 failed | 97 passed (98)`; green again once the selector was put back) |

## 5. Who reads the last failed run in the Work map tab

The first draft of the plan named the "last run failed" link as a fact of the plan tree's rows. That was wrong. There are two
readers, and they are not the same:

- **The tree's Failed filter**, `STATE_TEST.failed` in `pwa/src/ledgers/workTree.ts`, which reads `lastFailedRunId`.
- **The no-plan list's row**, `WorkMapTab.tsx#RunRow`, which draws the "last run failed" link, and only for the
  `source: 'runs'` fallback (a programme with no plan). The plan tree's ticket rows do not draw it.

`lastFailedRunId` is unchanged by this wave: a ticket with a history still carries it, and the history governs which pills
are drawn (case P3).

## 6. The pictures

Taken in a local Chromium over the production build, from the browser case "a busy ticket draws its newest runs and wraps
them in its row (Task 6r)", at 360px and 1280px, in both skins (Refined and Instrument), light theme, with the page's
sample plan plus one ticket (`t-6`) that fifteen runs worked on (states failed, done, working). They were kept under
`$TMPDIR/shots-6r` (`busy-<skin>-<width>.png`), never in the repository. They were taken again after the count was moved before
the pills (`D-9822`): the four cases passed (`Tests 5 passed | 24 skipped`, the fifth being the fixture's own
consistency case), the case now also asserting that the count is the pills' first child. The first run of the cases was with the
row change already in the tree, so they could not be run red first.
What the two pictures read (one phone, one desk) show:

- **Phone, 360px, Refined.** The row is one column: status, key and title, the "moved 2m ago" fact, then the pills, which wrap
  two to a line down the row's width, oldest drawn first (W4 #104) to newest last (W15 #115, working). "+3 earlier runs" stands
  in the secondary ink at the head of the first line, just left of the oldest pill drawn (W4 #104), so it reads as naming the
  runs before it. The failed pill (W7 #107) wears the danger ink. Nothing runs past the row's edge and the page does not scroll
  sideways.
- **Desk, 1280px, Instrument.** The row is three columns and the pills fill the third, right-aligned, two to a line, so a busy
  ticket's row is taller than its neighbours, which is the intended cost. "+3 earlier runs" sits on the first line, left of the
  oldest pill (W4 #104), centred on that pill's height (the `align-self: center` rule), in the same quiet ink. The title column
  keeps its room.

## 7. Departures

- `D-9823`: the plan named the coordinator's mutation tool for the console mutants. It runs Python modules, not
  TypeScript, so the twelve console mutants (M1 to M12; M13 to M15b of section 9 too) were applied and reverted by hand, each run through the fleet runner, the file
  compared byte for byte with a clean copy after each revert.
- `D-9824`: the plan said both `plan show` pin items gain an empty history. The pinned test's own worker
  run holds `t1`, so `t1` lists that run and `f1` is empty, derived from the fixture.
- `D-9825`: the characterization values were derived from the test's fixture before that file
  was run red. The green run against the derived values is the proof, and the review confirmed the derivation.
- `D-9826`: `pwa/src/ledgers/runsClaimsWords.ts` was held by another wave's claim. Its holder agreed in
  writing to the two-line edit, which is the only change made to it.

- `D-9822`: the plan said the "+n earlier runs" count goes after the pills. It goes before the oldest pill
  drawn, because the pills run oldest first and a person read the count after the newest as attached to it (the whole-branch
  review). The T1 case pins the order (the count is the pills' first child and precedes the first run link), and the browser
  case checks it too.

## 8. What the ledger should learn

A bound on a list belongs in the one reader that draws it, with the full list on the wire: the console can show twelve while
every other reader still sees all of them. And a plan's claim about where a link is drawn is worth one grep before it is
written down (section 5).

## 9. Review 6125, fix round 1

- **F1, an abandoned run's tone (D-9832).** An abandoned run's pill read "closed by you" but drew in the danger tone, while
  the Runs & claims tab drew the same run neutral. Now one predicate, `runWords.ts#endedBySomeone` (a closed run someone
  ended, `closeWords(run) !== null`), decides both: `runsTable.ts#stateOf` asks it in its two places, and `workTree.ts`'s one
  tone-key helper answers `closed` (neutral in `STATE_TONE`) for it, ahead of stuck and the run's state, on the history pill
  and on the frame-held fact (`runFactsOf`), so a row never shows one run in two tones. The pill's state is read only for its
  tone (`WorkMapTab.tsx`'s `data-tone`); no filter reads it. Red first: P7, changed to pin `state: 'closed'`, and the new P7b
  "an abandoned run the runs frame holds takes the same neutral tone, in its fact and on the pill" failed on the old code
  (`Tests 2 failed | 40 passed (42)`, each `- "state": "closed"` against `+ "state": "failed"`); green after, with
  `runs-table`, `work-map-tab` and `runs-claims-tab` (4 files, 214 passed), and the console typecheck clean. Mutants, by hand,
  each reverted:

  | # | change | killed by |
  |---|---|---|
  | M13 | the history pill's tone key back to the run's state | P7 |
  | M14 | the ended arm dropped from `runFactsOf` | P7b |
  | M15 | `endedBySomeone` always false | P7, P7b, and runs-table's "draws a closed run with its close word, ..." |
  | M15b | only the live-row place of `stateOf` stops asking it | runs-table's "reads a stuck run as stuck in danger, ...", which gained one assertion for it (a live abandoned row reads "closed by you" in the neutral tone); before that assertion this mutant survived, a gap older than this wave |

- **F2, the dash's title.** `NO_TICKET_TITLE.none` now reads "No ticket in the plan read lists this run.", true on the
  history join and on an older server's join, which knows only a ticket's current and last failed run. The holder of the
  file's claim agreed to the one line in writing; the cases read the title through the constant.
- **F3, the one-reader guard has teeth.** `server/test/single-definition/ledgers-console.test.ts` gains "the Work map's run
  history is read through workTree.ts's runHistoryOf alone (Task 6r, review F3)" and a control beside its pattern: the files
  that read `runHistory` (a property access, an indexed read or a destructure, comments excluded) are `workTree.ts` alone,
  the server's writer and the type's file excepted. Measured: a planted second reader in `runsTable.ts` turned it red
  (`expected [ Array(2) ] to deeply equal [ 'pwa/src/ledgers/workTree.ts' ]`, the planted file listed); reverted, green
  (8 passed).
- **F4, this note.** The server table above now lists the kills review 6125 measured, and D-9823 counts the twelve console
  mutants of section 4.

## 10. The merge queue's red, and the live chip

The merge queue removed the pull request: its browser leg failed the busy-ticket case at every width and skin with
`twelve run pills: expected 11 to be 12`. The cause is main's work map live chips (programme console C5), which landed
after this branch's base: where the screen gives a run drawer, the ticket's current run is drawn as a chip (a button,
`.pw-chip`, naming its run in `data-chip`) instead of a link, and the case counted links only. The row still drew twelve
pills; only the case's count was wrong, and the pull request's own run does not run the browser cases, so nothing saw it
before the queue.

Measured locally, the case alone and then the whole browser file:

| tree | the case before the fix | after the fix |
|---|---|---|
| this branch alone | green (5 passed) | green (the file, 29 passed) |
| this branch merged with the queue's main | red (4 failed, `expected 11 to be 12`) | green (the file, 29 passed) |

The fix is in the case alone: a run pill is a link or the chip, each named by its run, read from the pills row that is not
the blocking-badges row, and the chip is held inside the row as the links are. No product file changed, and main was not
merged into this branch: the merges above are throwaway commits on no branch. The console typecheck is clean on both, and
the guard tests that read the browser folder pass (4 files, 71 passed).
