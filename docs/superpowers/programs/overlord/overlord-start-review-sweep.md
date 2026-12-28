# Overlord wave 406: the wave 404 and wave 405 reviews swept

Task note for the Overlord programme. It sweeps the findings of the wave 404 review (F1 to F8) and the wave 405 review (F1,
F2, F4, F5, F7 and F8, as ruled). The Overlord's own start line and mail notice were first built on this branch too; they
landed on main by their own spec and plan (#5842, #5851, #5860, #5876), and nothing of them is left here. The ledger fold is
the coordinator's. The wave 404 note (`overlord-start-no-ccrc-mount.md`) and the wave 405 note
(`overlord-first-prompt-before-go-live.md`) are not edited; their corrections are below. Issued deviation numbers: 10005 and
10006. Neither was needed.

## Task 1: the wave 404 review

- **F1, kept on purpose.** The scenario `kit-w3-overlord-live` (the M9 case of `delegation-rig-w0`) still carries the ccrc
  package's `--plugin-dir` pair. M9 is the by-hand measurement capture: its argv was written by hand from a measured launch,
  and its own print-launch case asserts that ccd's composition is not run. The argv that tracks ccd is the other Overlord
  scenario, `kit-w3-live-overlord`, which `kit-live-argv-scenario` holds equal to ccd's composed argv. A comment in M9's case
  now says so. The capture stays as measured until it is measured again.
- **F2, the rig's skill probe.** The scripted `Skill` call in `kit-w3-live-overlord` named `ccrc-reviewer`, which the row no
  longer mounts. It now names `kit-w2-pkga-skill`, the pinned `pkg-a`'s skill, which the launch mounts as its one
  `--plugin-dir`. The Overlord scenario case in `delegation-rig-w0` pins the name and that its `SKILL.md` is staged in the
  fixture home. The Kit W3 reading "`ccrc:<skill>` listed (six skills): on" for the Overlord (`kit/w3-all-lanes.md`, its
  readings table) is superseded since wave 404: an Overlord launch lists no `ccrc:*` skill. Its `pkg-a` readings stand.
- **F3, the shadow count.** `_kit_spawn_compose`'s shadow record now prints `would carry <n> packages` with `<n>` the count of
  the `--plugin-dir` directories it names, as `_kit_live_compose`'s live journal (`KIT_LIVE_NOTE`) counts them. So for a row
  that keeps its own sources both say one package where it has one pinned package. The live count itself changed in wave
  404, unrecorded there: the Overlord's live journal said two packages before wave 404 and says one since. The shadow line
  said the route's entries (two) after wave 404 and says the directories (one) now. The two counts also part for any row whose
  route holds a gateway service's entry (`ccrc-linear=builtin`): the old shadow line counted it, and it has no directory, so
  the new line does not, as the live journal never did. No shadow case has a service entry. `ccd-kit-roles`' Overlord shadow
  case (F3) asserts the count. No reader parses either line.
- **F4, comments.** `ccd/ccd`'s live arm header and the comment above the drop now say the launch settings are still required
  and read, and that their hooks and status line yield to the row's own; they no longer say the settings are merged in.
- **F5, comments.** The ccrc package's skills are named as six (`ccd/lib/kit-ccrc.json`'s list) in `ccd/ccd` and in
  `ccd-kit-roles`' comment.
- **F6, comments.** `ccd/ccd`'s header says the rule covers "the Overlord's, and the researcher's once it has a route".
- **F7 and F8** are corrections to the wave 404 note (below).

## Task 2: the wave 405 review

- **F1, a rebind's pending body is held too, by ruling, while its generation is still `carded`.** The hold of a pending
  `carded` generation applies to whatever attempt the designation row waits on, a rebind included. A designate body's card
  reads are refused until go-live; a rebind body's are served, so two paths follow. If the lane applies the read before the
  go-live, the generation is `probing` with its own deadline running, the go-live restarts nothing and no line is typed. If the
  go-live comes first, the clock restarts and the first prompt is typed again, into a body that did read its card; that second
  line is wave 405's behaviour, for the coordinator's follow-up list, and is not changed or pinned here. The attempt's own
  deadline bounds the hold, and the deadline sweep acts on it only while renewal is live (in shadow it only records). Three
  comments say so now (`renewalFeed.ts#FeedFacts`'s `pending`, `renewalFeed.ts#goLivePromptOwed` and
  `continuityStore.ts#restampOverlordGeneration`, plus the hold's own comment in `renewalFeed.ts#renewalFeed`). Two new cases
  in `overlord-first-prompt-go-live` run a rebind's body through the lane. "F1: a rebind's pending body is held too": no
  re-nudge and no deadline while pending, and its go-live restarts the clock and types the first prompt once. "F1: a rebind's
  pending body whose card read the lane applied before go-live is held no longer": its go-live keeps its clock and types no
  line. The rig's own comment now says that only a designate body's reads are refused.
- **F2, fail-open, by ruling.** A pass that cannot read the designation holds nothing. A comment at the `pending:` line in
  `generationsLane.ts#generationsPass` now says what that costs: such a pass at or after the `carded` deadline feeds the
  deadline, the body degrades, and the go-live cannot undo it. Holding on an unreadable read would hold every `carded`
  generation of every session, and before wave 405 every pass fed the deadline, so this is no regression. One new case ("F2")
  pins it: a pass at the deadline with an unreadable designation degrades the pending body, and the go-live leaves it so.
- **F4, the restamp's shadow arm.** One new case ("F4") runs a shadow walk: the go-live restarts the shadow column's
  `carded` clock (`shadowDeadlineAt` and its entry time move to the go-live, the re-nudge is unspent) and types nothing.
  Its mutant is M7 below.
- **F8, comments.** `continuityStore.ts#stepGeneration`'s ruling I2 note now names the one writer outside the steps that sets
  a deadline for a state the row is already in, the go-live's re-stamp, and cites 9994. The re-stamp's clock write cites
  9994 at the line.
- **F5 and F7** are corrections to the wave 405 note (below), and F8's ledger half is under "For the ledger fold".

## Red-first runs

All through `ccrc test --`, vitest `--maxWorkers=2`.

| task | run on | result |
|---|---|---|
| 1 (F3) | the count assertion against `ccd/ccd` as main had it (`ccd-kit-roles`, `-t F3`) | 1 failed (the Overlord shadow record), 2 passed |
| 2 | the four new cases pin behaviour wave 405 shipped, so they pass on main; each goes red under its mutant (M5 to M7, M10) | |
| 1 (F2) | the rig's probe pins a fixture; it goes red under M8 | |

## Mutant table

Measured again after this wave's review: one mutant at a time, its file restored after. The baseline was green, 264 passed and 1
skipped (`overlord-first-prompt-go-live`, `ccd-kit-roles`, `delegation-rig-w0`). M9 is left out: it is a case's name in the rig.

| id | mutant | killed by |
|---|---|---|
| M4 | the shadow line counts the route's entries again | the Overlord shadow record's count (1) |
| M5 | the hold narrowed to a designate attempt | F1's rebind case (1) |
| M6 | an unreadable designation holds | F2's case and the re-nudge given back at go-live (2) |
| M7 | the restamp's shadow arm never matches | F4's shadow case (1) |
| M8 | the Overlord's probe names a ccrc skill again | the Overlord scenario case of `delegation-rig-w0` (1) |
| M10 | the go-live restarts a live walk's clock past `carded` (`probing` too) | F1's applied-read case and wave 405's "already took its card" case (2) |

## Corrections to the wave 404 note

- Its first paragraph of "What changed and why" names the package's skills as "a worker's, a coordinator's and a
  reviewer's". The package stages six: `ccrc-coordinator`, `ccrc-history`, `ccrc-linear`, `ccrc-reviewer`, `ccrc-worker` and
  `graphify` (`ccd/lib/kit-ccrc.json`).
- "the Overlord and the researcher": a researcher is given no kit route today, so the rule reaches it only once it has one.
- "What still holds": the launch settings are still required and read, but for these rows their hooks and status line
  yield to the row's own, so nothing of them reaches the merged file; what is left is the `ccrc-package-absent` refusal.
- "Red first" reports `ccd-kit-roles` only. With only the fixture change on main's `ccd/ccd`, the Overlord case of
  `kit-live-argv-scenario` goes red too.
- The mutant table's M1 row names "claude flags equal the scenario's launch.args", the title of the worker and plain case.
  The case M1 turns red is the Overlord one, whose title begins "the claude flags (the profile's own, the arm's settings
  file and plugin directories)".
- The table does not say that `delegation-rig-w0`'s changed case pins the fixture as data, and that
  `kit-live-argv-scenario` is the case that checks ccd's argv against it.
- M5's "three more cases" are the argv comparisons for the reviewer (case "a." of the argv scenario), the worker and the plain
  role.
- M9 (`kit-w3-overlord-live`) was left with the ccrc pair on purpose, as the by-hand capture (task 1, F1). The live count in
  the journal changed from two packages to one (task 1, F3).
- Known limits: the note restates only the one the brief asked for. Wave 402's note (`overlord-start-profile-skew.md`,
  "Known limits") has four more that this patch does not touch: easel kept off is unproven on a signed-in start; the source in
  the build of the three `artifact-*` names is unmeasured; the signed-in list is fixed, so a skill a later build lists fails the
  check until it is named; and whether the own lists hold a capture for build 2.1.352 is unmeasured, and without one a start on
  that build reads skills and agents as unmeasured.

## Corrections to the wave 405 note

- **The hold covers a rebind's body too (wave 405 review F1).** "What changed and why" item 1 gives the card door's refusal
  as the reason for the hold. That is true of a designate attempt only; a rebind body's reads are served. Holding a rebind
  body's clock while its generation is still `carded` is intended (task 2, F1).
- **Fail-open is a ruling (F2).** An unreadable designation holds nothing, at or after the deadline too (task 2, F2).
- **The case table's row for "the authority journal refused"** says "The mint's clock stays held while the attempt is still
  pending". The case checks only that a refused go-live moves no clock; no lane pass follows it. The shadow arm of the
  re-stamp was pinned by no case until task 2's F4 case, so "every part of the fix is killed by a mutant" was not true
  before this wave.
- **The early operator signal is gone (F5).** With the hold, a body that never goes live no longer degrades at 45 s and
  raises no `carded` item. Its first failure shows only when its attempt's deadline ends it (300 s, `PENDING_DEADLINE_MS`;
  only while renewal is live), and the operator's stop item only after three failed starts under standing consent
  (`AUTOSTART_FAILED_STARTS_MAX`). Meanwhile the readiness word reads the minted generation as `renewing`, with the stale
  `until` of the mint's 45 s mark, which the hold never moves. Item 1's "the Overlord's readiness already reads that deadline
  while the body is unbound" is true only before a generation is minted (`overlordReadiness.ts#generationOf`, its
  no-generation branch).
- **The timing table under 9995 (F7).** For a go-live x seconds after a lane pass with x from 16 to 29, the re-nudge lands
  60 − x seconds after go-live: 31 to 44 s, not 35 to 44. The table leaves out x = 0 (the read lands exactly on the deadline,
  does not count, and degrades) and x = 15 (in time). The "1 to 14" and "16 to 29" outcomes are right.
- **Task 1's map (F7).** Its times count from the minting pass. The "45 s" row is the deadline; the pass that applied it came
  at 60 s.
- **Unmentioned edits (F8).** Wave 405 also made one-line edits to `overlord-designation-store` and `overlord-rebind` tests
  (each now expects `recarded: null`).

## Departures

- `shellcheck-ratchet` was killed by the test slice's memory cap twice (exit 143), so it was not run here. CI ran it on the
  reviewed head and it passed (shard `server 7/12`, 29 tests).

## For the ledger fold

- Waves 404 and 405's reviews are swept: wave 404's F1 to F8, wave 405's F1, F2, F4, F5, F7 and F8. Wave 405's F3 and F6 and
  the held `server.ts` hunk (9995) are not this wave's.
- 9994 has a follow-up to file: the re-stamp's `CASE` for which walk is `carded` is a second statement of
  `effectiveGeneration`'s walk-to-column mapping, in the same family as `clearShadowWalk`'s `atRest`. Straightening it means
  one owner for that mapping. Not done here (no behaviour change was in scope).
- 10005 and 10006 were not needed.

## Waves left

0 in this thread. The review of this wave asked for one fix round, and this note holds it.
