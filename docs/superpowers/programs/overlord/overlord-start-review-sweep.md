# Overlord wave 406: the wave 404 and wave 405 reviews swept, the Overlord's start line and its mail nudge

Task note for the Overlord programme. It sweeps the findings of the wave 404 review (F1 to F8) and the wave 405 review (F1,
F2, F4, F5, F7 and F8, as ruled), and fixes two lines an Overlord body is typed that name things it does not have: the start
hook's role line and the mail nudge. The ledger fold is the coordinator's. The wave 404 note
(`overlord-start-no-ccrc-mount.md`) and the wave 405 note (`overlord-first-prompt-before-go-live.md`) are not edited; their
corrections are below. Issued deviation numbers: 10005 and 10006. Neither was needed.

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
  said the route's entries (two) after wave 404 and says the directories (one) now. `ccd-kit-roles`' Overlord shadow case
  (F3) asserts the count. No reader parses either line.
- **F4, comments.** `ccd/ccd`'s live arm header and the comment above the drop now say the launch settings are still required
  and read, and that their hooks and status line yield to the row's own; they no longer say the settings are merged in.
- **F5, comments.** The ccrc package's skills are named as six (`ccd/lib/kit-ccrc.json`'s list) in `ccd/ccd` and in
  `ccd-kit-roles`' comment.
- **F6, comments.** `ccd/ccd`'s header says the rule covers "the Overlord's, and the researcher's once it has a route".
- **F7 and F8** are corrections to the wave 404 note (below).

## Task 2: the wave 405 review

- **F1, a rebind's pending body is held too, by ruling.** The hold of a pending `carded` generation applies to whatever
  attempt the designation row waits on, a rebind included. A designate body's card reads are refused until go-live; a
  rebind body's are served, but its clock is held all the same, bounded by the attempt's own deadline. Three comments say
  so now (`renewalFeed.ts#FeedFacts`'s `pending`, `renewalFeed.ts#goLivePromptOwed` and
  `continuityStore.ts#restampOverlordGeneration`, plus the hold's own comment in `renewalFeed.ts#renewalFeed`). One new case
  (`overlord-first-prompt-go-live`, "F1: a rebind's pending body is held too") runs a rebind's body through the lane: no
  re-nudge and no deadline while pending, and its go-live restarts the clock and types the first prompt once.
- **F2, fail-open, by ruling.** A pass that cannot read the designation holds nothing. A comment at the `pending:` line in
  `generationsLane.ts#generationsPass` now says what that costs: such a pass at or after the `carded` deadline feeds the
  deadline, the body degrades, and the go-live cannot undo it. Holding on an unreadable read would hold every `carded`
  generation of every session, and main fed the deadline on every pass, so this is no regression. One new case ("F2")
  pins it: a pass at the deadline with an unreadable designation degrades the pending body, and the go-live leaves it so.
- **F4, the restamp's shadow arm.** One new case ("F4") runs a shadow walk: the go-live restarts the shadow column's
  `carded` clock (`shadowDeadlineAt` and its entry time move to the go-live, the re-nudge is unspent) and types nothing.
  Its mutant is M7 below.
- **F8, comments.** `continuityStore.ts#stepGeneration`'s ruling I2 note now names the one writer outside the steps that sets
  a deadline for a state the row is already in, the go-live's re-stamp, and cites 9994. The re-stamp's clock write cites
  9994 at the line.
- **F5 and F7** are corrections to the wave 405 note (below), and F8's ledger half is under "For the ledger fold".

## Task 3: the start hook's role line

Measured: an Overlord body is made by the designation's own workspace add, with no `.child` marker and no hold, so the
session hook's role card (`_hook_role_card`, `ccd/session-hook.sh`) took the coordinator's arm and told it to load the
`ccrc-coordinator` skill, which its launch row does not stage (its tools are `Agent`, `Skill` and the door's; its staged
skill is `ccrc-overlord`). The role card now reads the launch profile's role word (`${CCRC_LAUNCH_PROFILE%%:*}`, the form the
hook's other profile readers use) and gives an Overlord body its own line:

- a fresh start: "You are the Overlord. Load the `ccrc-overlord` skill now, before anything else, and act as it says: read
  your card, then take your work from your inbox door, in its order.";
- a resume, a fork or a compact: "You are still the Overlord. If the `ccrc-overlord` skill is not loaded in this context, load
  it now."

Every other row's line is unchanged. The silences hold as before (the card-off marker, a child, a hold). No spec change was
needed: the Overlord design names its skill and its inbox door. Cases in `session-hook-role-card`: the two lines, a plain
profile and a look-alike role word keeping the coordinator's line, a held row silent, and the length bound.

## Task 4: the mail nudge

Measured: the generic nudge (`renderMailNudge`) tells its reader to run the `ccrc-api` client's mail commands. The Overlord
has no shell and no mail verb (the Overlord design, §3.8; its skill's `starting.md`: "`inbox` is your own door"), so the line
names commands it cannot run. The mail lane now chooses the nudge by the recipient's role: when the recipient is the
designated session, a mail the fixed-line table has no row for types `renderOverlordMailNudge()`:

> ccrc-mail: you have new mail. You have no mail verb: take your work from your inbox door, in its order.

The role is read through the reader the table's `designatedOnly` rows already use, the sweep's designation read
(`SweepDesignation`); its one test is now named, `isDesignatedRecipient`, and both the table and the nudge ask it. No second
reader. The line keeps the generic head, so the lane's 24-character echo needle and the prefix resume (`resumeRuleOf`) treat
it as they treat the generic nudge. Every other recipient's text, under any designation, is byte for byte the generic one:
`injected-prompts-characterization` pins both texts whole.

The Overlord's fixtures were changed deliberately in a commit of their own, before the code: seven cases in
`overlord-timer-line-lane`, `fixed-line-mail` (through `sim/fixedLineMailSets.ts`) and `mail-prompt-forms` that typed an
ordinary mail to the designated session. The full run of the `overlord*` suites found an eighth, case 4a of
`overlord-report-hold`, which a second fixture-only commit changes the same way.

## Red-first runs

All through `ccrc test --`, vitest `--maxWorkers=2`.

| task | run on | result |
|---|---|---|
| 3 | the new role-card cases against main's `ccd/session-hook.sh` | 2 failed, 15 passed: a fresh start and a resume got the coordinator's line |
| 1 (F3) | the count assertion against main's `ccd/ccd` (`ccd-kit-roles`, `-t F3`) | 1 failed (the Overlord shadow record), 2 passed |
| 4 | the fixture commit and the new cases against main's `envelope.ts` | 9 failed, 53 passed: the seven moved fixtures and two new cases |
| 4 | `overlord-report-hold` with the code but not its fixture | 1 failed (case 4a), found by the full `overlord*` run |
| 2 | the three new cases pin behaviour wave 405 shipped, so they pass on main; each goes red under its mutant (M5 to M7) | |
| 1 (F2) | the rig's probe pins a fixture; it goes red under M8 | |

## Mutant table

Each mutant was made in a scratch worktree at this branch's tip, one at a time, its file restored after. The baselines were
green: 112 passed (the role card, mail, lane and go-live files) and 240 passed, 1 skipped (`ccd-kit-roles`,
`delegation-rig-w0`).

| id | mutant | killed by |
|---|---|---|
| M1 | the role card never takes the Overlord's branch | the fresh-start and the resume cases (2) |
| M2 | the generic nudge for every recipient | the seven moved fixtures and two new cases (9) |
| M3 | any designation reads every recipient as the Overlord | the coordinator's own timer mail; the `designatedOnly` rows (timer, pair, spot probe, wake) for another session; the three new task 4 cases (9) |
| M4 | the shadow line counts the route's entries again | the Overlord shadow record's count (1) |
| M5 | the hold narrowed to a designate attempt | F1's rebind case (1) |
| M6 | an unreadable designation holds | F2's case and the re-nudge given back at go-live (2) |
| M7 | the restamp's shadow arm never matches | F4's shadow case (1) |
| M8 | the Overlord's probe names a ccrc skill again | the Overlord scenario case of `delegation-rig-w0` (1) |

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
- M5's "three more cases" are the argv comparisons for the reviewer, the worker and the plain role, plus case "a." of the
  argv scenario.
- M9 (`kit-w3-overlord-live`) was left with the ccrc pair on purpose, as the by-hand capture (task 1, F1). The live count in
  the journal changed from two packages to one (task 1, F3).
- Known limits: the note restates only the one the brief asked for. Wave 402's note (`overlord-start-profile-skew.md`,
  "Known limits") lists the others this patch does not touch: whether the own lists hold a capture for build 2.1.352 is
  unmeasured (a start there reads skills and agents as unmeasured), and easel kept off is unproven on a signed-in start.

## Corrections to the wave 405 note

- **The hold covers a rebind's body too (wave 405 review F1).** "What changed and why" item 1 gives the card door's refusal
  as the reason for the hold. That is true of a designate attempt only; a rebind body's reads are served. Holding a rebind
  body's clock is intended (task 2, F1).
- **Fail-open is a ruling (F2).** An unreadable designation holds nothing, at or after the deadline too (task 2, F2).
- **The case table's row for "the authority journal refused"** says "The mint's clock stays held while the attempt is still
  pending". The case checks only that a refused go-live moves no clock; no lane pass follows it. The shadow arm of the
  re-stamp was pinned by no case until task 2's F4 case, so "every part of the fix is killed by a mutant" was not true
  before this wave.
- **The early operator signal is gone (F5).** With the hold, a body that never goes live no longer degrades at 45 s and raises
  no `carded` item. Its first failure shows only when its attempt's deadline ends it (300 s, `PENDING_DEADLINE_MS`), and the
  operator's stop item only after three failed starts under standing consent (`AUTOSTART_FAILED_STARTS_MAX`). Meanwhile the
  readiness word reads the minted generation as `renewing`, with the stale `until` of the mint's 45 s mark, which the hold
  never moves. Item 1's "the Overlord's readiness already reads that deadline while the body is unbound" is true only before
  a generation is minted (`overlordReadiness.ts#generationOf`, its no-generation branch).
- **The timing table under 9995 (F7).** For a go-live x seconds after a lane pass with x from 16 to 29, the re-nudge lands
  60 − x seconds after go-live: 31 to 44 s, not 35 to 44. The table leaves out x = 0 (the read lands exactly on the deadline,
  does not count, and degrades) and x = 15 (in time). The "1 to 14" and "16 to 29" outcomes are right.
- **Task 1's map (F7).** Its times count from the minting pass. The "45 s" row is the deadline; the pass that applied it came
  at 60 s.
- **Unmentioned edits (F8).** Wave 405 also made one-line edits to `overlord-designation-store` and `overlord-rebind` tests
  (each now expects `recarded: null`).

## Departures

- One edit to `ccd/session-hook.sh` (the role card's `local lp` line) was made with a short script rather than the file
  tools. The result was read back and is the line shown in the commit.
- Task 4 leaves one pre-existing limit as it was: a generic mail to the Overlord still cannot be acknowledged by the Overlord
  (it has no mail verb), so it is replayed until the replay cap parks it, as before this wave. The line now tells it where
  its work is instead of naming commands it cannot run.
- The task 3 and task 4 lines are the Overlord's only; no spec change was needed and none was made.
- The run/session census (ARCH-62) pins the designated-recipient comparison by its text. The comparison moved into
  `isDesignatedRecipient`, so its row's text and reason now name the moved site. Its count is unchanged (one), and no row
  was added.
- The mutation floors' set for `fixedLineMailOf` named the same comparison by its text, and the pull request's first CI run
  found it: its mutants F2 to F8 were refused as invalid, their old text gone. They now name the moved text, the recipient
  test in `isDesignatedRecipient` and its one call in `fixedLineMailOf`: the same seven mutants, every one killed, and the
  floor unchanged. The local runs had not included the mutation floors suite.
- `shellcheck-ratchet` was killed by the test slice's memory cap twice (exit 143) and is unmeasured here; shellcheck on the
  hook, this branch against main, reports the same four findings, shifted by the new hunk. The `ccd/ccd` change adds no
  construct.

## For the ledger fold

- Waves 404 and 405's reviews are swept: wave 404's F1 to F8, wave 405's F1, F2, F4, F5, F7 and F8. Wave 405's F3 and F6 and
  the held `server.ts` hunk (9995) are not this wave's.
- 9994 has a follow-up to file: the re-stamp's `CASE` for which walk is `carded` is a second statement of
  `effectiveGeneration`'s walk-to-column mapping, in the same family as `clearShadowWalk`'s `atRest`. Straightening it means
  one owner for that mapping. Not done here (no behaviour change was in scope).
- An Overlord body is now told to load its own skill at start (task 3) and is typed a mail line naming its inbox door
  (task 4). Both reach the live Overlord only once a build carrying them is on both boxes (the hook on the fleet box, the
  nudge on the server box), and the operator renews or restarts it.
- 10005 and 10006 were not needed.

## Waves left

0 in this thread, unless a review of this wave asks for a fix round.
