# Run 5820 (`w8-capture-fixture`): the attached-issues read, recorded and wired

Linear hierarchy wave 8, the follow-up that closes Task 8.3 ("Attached issues as evidence", D-8808; Refs #3123). The
attached-issues read was built and held off until one live capture of Linear's answer existed (`w8-attached-capture.md`).
That capture has been taken, once, through its door, and scrubbed by the server (#4759, #4782, #4792). This run records it
as the read's fixture, wires the read into the team link, lifts the off guard deliberately, and fixes review 5817's F1.

## What the live answer showed

The capture was read in place, outside every work tree, and was not copied into the repository. Before anything was built
from it, every string it holds was checked against the stand-in shapes by a script: `project-N`, `session-N`,
`workspace-N`, `issue-N`, `id-N`, `TEAM-<L>`, `TEAM-<L>-<n>`, and this repository's own pull request URLs. Nothing else
was found, so nothing needed to go to the coordinator.

| Fact | Measured |
|---|---|
| Calls | 20: ten URLs (this repository's ten most recent merged pull requests, kept because the repository is measured public), each asked of two slots. Every call a success. |
| Slot 1, `workspace-1` | 11 team keys; an empty node list (`data.attachmentsForURL.nodes: []`) for every URL |
| Slot 2, `workspace-2` | 6 team keys; one node per URL, ten distinct issues, all of team `TEAM-M` |
| A node | `{issue: {id, identifier, team: {key}}}`, exactly the query's selection |
| A shared key | `TEAM-J` is among both slots' team keys |

**What it decides.** With this answer, the team link reads `TEAM-M` in `workspace-2` as decisive `pr-attachments`
evidence: ten attached issues of ten, which clears both of the decider's bars (`TEAM_LINK_MIN_IDS` = 3, and
`TEAM_LINK_MIN_SHARE` = 0.8 of every attached issue). Slot 1's empty lists add nothing to the total. The wiring test
"the live answer whole is decisive" pins it: the project is linked `auto`, in the second workspace, with evidence
`{kind: 'pr-attachments', ids: 10, of: 10}`.

On the live box this changes nothing today. This repository's project has a team key the operator set (`linking show`:
keyed, source `manual`), and the read never asks a keyed project, because the team link keeps no candidates for one.

## The fixture

`server/test/fixtures/linking/attached-issues-live.json`, loaded only by `server/test/attachedLiveFixture.ts`
(`LIVE`, `liveAnswer(slot, url)`, `LIVE_TEAM`). It holds the capture's URLs, its two slots' team keys, and each call's
status and body, in the order the capture asked them. That is enough to answer the read at `callLinear`'s FetchLike as
Linear answered the capture.

**The stand-ins had to be mapped.** The scrub's stand-ins are not Linear-shaped: `issue-1` is not a UUID, and `TEAM-M`
and `TEAM-M-1` carry a hyphen that Linear's team key grammar (`LINEAR_TEAM_KEY_SHAPE`) and its identifier grammar
(`LINEAR_IDENTIFIER_SHAPE`) refuse. A body copied as stored would be refused by the read's shaper (`attachmentRecord`,
`hierarchyOps.ts`), and the read would answer `unmeasured`. A reader test pins that ("the capture's own stand-ins are not
Linear-shaped"). So each stand-in is mapped one to one to a fixture value, and the fixture's own `mapping` field says how:

| Stand-in | Fixture value |
|---|---|
| `TEAM-<L>` | `TEAM<L>` (`TEAM-M` is `TEAMM`) |
| `TEAM-<L>-<n>` | `TEAM<L>-<n>` |
| `issue-<n>` | `00000000-0006-4000-8000-0000000000<40+n>`: kind word 6 (an issue) of `fixtures/linear/README.md`'s UUID vocabulary, with serials from 41, so none meets the constructed fixture's |
| `workspace-1`, `workspace-2` | kept; each test seeds its own slot for each |

Each success's status is 200. The capture keeps a status on failures only, and it had none.

It is not a record of `fixtures/linear/`, the directory of Linear recordings, for two reasons. The capture kept none of a
record's headers or clock. And its twenty calls are one fixture, not one answer per file. That directory's README now
says the capture was taken, answered in the shape the constructed file assumed, and where its answers live. The
constructed file and its `AWAITING_RECAPTURE` row stay, for the failure cases.

**Shapes the live answer showed that the constructed fixture lacked**, and whether the reader handles each:

| Shape | Handled | Pinned by |
|---|---|---|
| A whole workspace answering an empty node list for every URL | yes: a measured zero, never `unmeasured` (`attachedAnswer` counts an empty answer as answered) | reader case "a workspace that answered an empty list for every URL" |
| One node per URL across ten URLs, ten distinct issues | yes: ten distinct issues of one pair | reader case "counts the ten issues one workspace attached"; "the first three URLs are three issues" |
| Every attached issue in one workspace of two | yes: the pair names the workspace | wiring cases |
| A team key listed by both workspaces (`TEAM-J`) | yes: the decider looks a pair up by key AND workspace. No attached issue is of `TEAM-J`, so the wiring test makes the decisive key a shared one (it adds `TEAMM` to slot 1's keys) | wiring case "attached issues name the workspace of a key two workspaces share" |
| The scrub's stand-ins | no, by design: they are not Linear-shaped, so the shaper refuses them, hence the mapping | reader case "the capture's own stand-ins are not Linear-shaped" |

The constructed fixture's answer has two nodes of two teams on one URL. The live answer has none of that, so those
cases stay as they were. **The live answer has no failure**: the reader's failure cases (a rate-limited slot, an answer
out of shape, a partial tally) stay on the constructed fixture and the hand-built answers.

## The wiring

| Piece | Where | Ring | What it does |
|---|---|---|---|
| The cadence | `server/src/linking/policy.ts`, `attachedReadDue`, `AttachedReadMark` | L1 | Picks the one project the read asks next, with its URLs, on the visibility reading's cadence. It is built on `visibilityDue`, so it adds no second scheduler. A project never read goes first, then the oldest due one. A measured read is due again after `VISIBILITY_MAX_AGE_MS` (a day), an unmeasured one after `VISIBILITY_RETRY_MS`. A read of other URLs than the sweep now holds counts as never read, so a new merged pull request is asked at once. A project with a key is never asked (the team link keeps no candidates for one), and neither is a project the sweep has read no merged pull request of. |
| The read step | `server/src/watch.ts`, `readAttached` | L4 | Runs in `measureVisibility`, after the visibility tick and before `linkTeams`. It asks `attachedReadDue`, reads the Linear store, and calls `readAttachedIssues` over `routableSlots(store)` and the due project's URLs (`mergedPulls`, the PR sweep's list, `mergedPullUrls` and `ATTACHED_URLS_MAX`). That is the reader's own ask (`attachmentsAsk`), through `runCcrcOp` and the one rate service, as the ccrc actor: the same call deps the capture door is given (`linearRate`, `linearJournal`, `linearPolicy`, `linear.fetch`). It keeps the answer. It never names `captureAttached`. |
| The input | `watch.ts`, `teamLinkInputs` | L4 | `attached: (project) => attachedTallies.get(project) ?? null` |

What the read keeps, in memory:

- `attachedTallies`: the last MEASURED tally per project. An unmeasured read keeps the tally before it. No tally (`null`)
  is "never measured", and then the decision is exactly as it is without the read.
- `attachedReads`: the cadence's input.
- `attachedReading`: one read at a time.

A restarted server reads each project again.

Nothing is asked without the Linear services or a coordination store. While the Linear store cannot be listed, nothing
is marked, so the next pass asks again.

**What a read costs is an estimate, not a measurement** (review 5894's A2). Counted from the code: a read asks each
workspace once per URL, so at most ten calls a workspace (twenty on the fixture), for one project a pass. A workspace
stops at its first failure word. Every call is a `sync`-lane ask of that workspace's slot
(`LINEAR_LANE_CALLS_PER_HOUR.sync`, 200 an hour, 50 after a restart). So in the worst case, where every pass finds a
project due, the PR sweep's two-minute beat could ask up to 300 calls a slot an hour, and its 30 s beat while any open
pull request has pending checks up to about 1200 (review 5897's F1). That is more than the lane holds,
and the rate service would then refuse the surplus, which the read keeps as unmeasured. In steady state a project is due
once a day, or when its ten newest merged URLs change, so the expected spend is far lower. No live read has run (the live
project is keyed), so neither number is measured. To measure it, run the read on a box with an unkeyed project and Linear
connected, and read the rate service's `sync` lane for each slot before and after a pass: the level its `take` refills
and spends, against `LINEAR_LANE_CALLS_PER_HOUR.sync`. Over an hour, also count the admitted and refused takes for the
read's ask (`op: 'attachmentsForUrl'`, `pass: 'team-link'`).

## Red, then green

Every run went through the fleet test slice from `server/`, with `--maxWorkers=2`.

| Run | Result |
|---|---|
| The wiring suite (`linking-attached-wiring.test.ts`, new), before the wiring | 10 failed, 1 passed. Each of the four live-answer cases waited for a link that never came (`teamKey: null`). The refused-read case waited for a call that never came (`expected 0 to be greater than 0`). The five cadence cases failed with `attachedReadDue is not a function`. The one pass is "no Linear services", which holds with or without the wiring. |
| The same, with the wiring | 11 of 11 |
| The off guard (`linking-attached-off.test.ts`, as on main), with the wiring | both pins red, as their message intends: `readAttachedIssues` named by `watch.ts` too, and `watch.ts` passing an `attached` input. The capture's reach pin (`linking-attached-capture-reach.test.ts`) stayed green: 6 of 6. |
| The reader suite (`linking-attached-issues.test.ts`) with the live cases | 13 of 13 (8 as before, 5 on the live fixture). These are characterizations of a reader that already existed, so they are green on first run. |

The named tests of Task 8.3's Step 1 (`three attached issues of one team link a public repository`; `attached issues
name the workspace of a key two workspaces share`; `with the read off, the decision is today's`) already existed at the
decider (`linking-team-link.test.ts`, from the wave that built the read). This run wrote them again at the watcher, under
the same names, red first and on the live fixture. The first takes the first three of the live URLs, so the team holds
exactly the bar's three issues.

Mutations, each applied by hand, run and restored (`git diff` clean against the commit afterwards):

| Mutant | Red |
|---|---|
| `teamLinkInputs` passes no `attached` | 5: the four live-answer wiring cases, and the new guard's "only watch.ts passes an attached input" |
| A second call of `readAttachedIssues` in `watch.ts`, outside `readAttached` | the new guard's "calls it once, inside its read step" |
| A mention of `readAttachedIssues` in `visibilityLane.ts` | the new guard's "no server/src file but its own and watch.ts names it" |
| `attachedReadDue` ignores the key | its "a project with a key … is never asked" |
| `attachedReadDue` ignores a change of URLs | its "a measured read of the same URLs waits a day; new URLs are due at once" |

## The off guard

The go-ahead commit (`feat(linking): the team link weighs the issues Linear attaches to merged pull requests`) lifts both
pins of `server/test/linking-attached-off.test.ts` deliberately, as their message asked. It replaces them with what is now
true. The file keeps its name, because it is the guard the earlier notes and comments cite:

1. `readAttachedIssues` is named by `server/src/linking/attachedIssues.ts` and `server/src/watch.ts` only.
2. `watch.ts` calls it once, inside its read step `readAttached`.
3. The only file that builds the team link's inputs and passes an `attached` input is `watch.ts`.
4. The guard still sees `watch.ts` among the files it scans.

`linking-attached-capture-reach.test.ts` is unchanged and green: the capture is still reached from its door only.
The comments that said the read was off or unwired now say what is true: the reader's head (`attachedIssues.ts`),
`TeamLinkInputs.attached` (`visibilityLane.ts`), the URL source's head (`attachedUrls.ts`) and the capture's head
(`attachedCapture.ts`).

## Review 5817's F1

The comment above the `a team key first met in a later call (review 5797's A2)` describe said the first two cases red
when the codes are scrubbed inside their own call again. Re-measured at this branch's tip (`cceebe9bba`), with the
deferral reverted locally (`scrubCall` scrubbing its codes at once, as before `w8-capture-second-pass.md`):
`linking-attached-capture.test.ts` had 4 failed and 21 passed, as review 5817 measured. The four:

- the key met in a later call's node;
- the key met only in a later call's body string;
- the key met in a later slot's call;
- the late key that is the longer of two words.

The case whose code holds a word known earlier passes either way, as it pins. The policy file was restored and checked
byte-equal, and the comment now names all four. Comment only.

## Fix round 1 (review 5894)

The review found two cases in `linking-attached-wiring.test.ts` that could not go red. The wired behaviour was right,
but the cases would not have caught a break. It also gave four smaller points. The coordinator ruled that a
watcher-level "asked once" pin is wanted, because the watcher's own keyed projection and its tally keeping can be reached
only through the watcher, not from the L1 cadence cases.

The rig fakes only `Date` (`vi.useFakeTimers({ toFake: ['Date'] })`). The PR lane's clock (`monotonicMs`, which
`withFakeClock` reads from `Date.now`) and the pass's own `now` then move together when a case moves them past
`PR_SWEEP_MS`, so the next tick really reaches `readAttached`, and every timer stays real. The rig can also change the URL
list the next sweep reads and how Linear answers, and it counts the sweep's reads of the project, so a case knows a pass
reached the visibility step.

| Point | What changed |
|---|---|
| F1 | "a project whose URLs were read is not asked again on the next sweep" is replaced. Its second tick never reached the read, and its project was keyed by then. The new case is "an unkeyed project is asked once, again after the measured day, and at once when its URLs change". It uses two of the live answer's issues, one team's, below `TEAM_LINK_MIN_IDS`, so the project stays unkeyed and is only offered. The project is asked 4 calls, then not again on a pass two minutes later, asked again (8) after the day, and asked again (12) at once when the URL list changes, for the new URLs. |
| F2 | "a read Linear refused is unmeasured, never zero" now asserts what tells unmeasured from a measured zero. Nothing links, a pass before the retry interval asks nothing, and a pass after `VISIBILITY_RETRY_MS` (far short of a day) asks again. |
| A4 | New: "a keyed project is never asked through the watcher, a day later or with new URLs". |
| A5 | New: "a refused read after a measured one keeps the measured tally, never a zero". The project is offered the team at 2 of 2; then Linear refuses a read of new URLs, and the offer stands. |
| A1 | The `asked` assertion in the no-services case is dropped. It could not fail, because with no services the rig installs no Linear fetch to count an ask. The case now says it pins the decision only. |
| A3 | The decider's `attached` comment (`teamLink.ts`) now says what the watcher passes: the last measured tally, which an unmeasured read keeps, never a zero; null only when never measured. |
| A6 | The `teamId` comment's serials are corrected: `10`..`1a` for the first slot's eleven keys (`1b` when the shared-key case adds a twelfth), `20`..`25` for the second slot's six. |
| A2 | No measurement (none was asked). The note now says plainly that the cost is an estimate, and how to measure it (above, under the wiring). |

Each mutant was applied by hand, the wiring suite run, and the mutant restored (`git diff` clean against the commit
afterwards). M2 to M5 were green on the tip the review read; M1 already turned the three L1 cadence cases red there (3
failed, 8 passed of 11), and only the watcher-level cases stayed green (review 5897's F4). The suite was green, 13 of 13, before
the mutants and again after every restore:

| Mutant | Wiring suite |
|---|---|
| Every project due (`at: null` for every row in `attachedReadDue`) | 5 failed, 8 passed: F1's case, F2's case, and the three L1 cadence cases that read the mark |
| The refused answer stored as a zero tally (`attachedTallies.set(…, { total: 0, pairs: [] })`) | 1 failed, 12 passed: A5's case |
| The refused read marked `measured: true` | 1 failed, 12 passed: F2's case (asked again only after a day, not after the retry interval) |
| `keyed: false` at the watcher's projection | 1 failed, 12 passed: A4's case |
| `attachedTallies.delete` on an unmeasured read | 1 failed, 12 passed: A5's case |

Suites run for this round, from `server/`, through the fleet test slice with `--maxWorkers=2`:

| Run | Result |
|---|---|
| `linking-attached-wiring` | 13 of 13 |
| Every `linking-*` and `watch*` suite (22 test files; `watcherTeardown.ts` is a helper), `linking-team-link`, `deviation-refs`, `anchors`, `citations`, `dtbd`, `topology-clean`, `linear-fixtures`, `linear-key-containment`, `test/single-definition/` and `test/rings/`, in one run | 104 files, 2950 passed, 1 skipped, in 344 s at a load average near 6.5. Review 5897 counts 103 files in the named set (its F5), and its run of the set gave 103 files, 2949 passed, with one load timeout that passed alone |
| `npx tsc --noEmit -p tsconfig.json` | exit 0, no `error TS` line |
| `npx tsc --noEmit -p test/tsconfig.tests.json` | exit 0, no `error TS` line, no memory kill this time |
| `node .github/ci/ledger-guard.mjs --base origin/main` | passes: no existing programme or plan file is edited, and the layout holds |

## Departures from the brief

The coordinator defines a number for any of these it takes as a departure; none is written here.

- **A cadence the plan did not name.** Task 8.3's Files line names the lane's inputs but no cadence. Asking every
  project on every PR pass would spend up to twenty Linear calls a project a pass. So the read asks one due project a
  pass, by `attachedReadDue` (L1), built on the visibility reading's own `visibilityDue` rather than a scheduler of its
  own. It skips a keyed project.
- **The manual's paragraph edited under another run's claim.** `docs/manual/README.md` ("Linking PRs to Linear", the
  paragraph that opened "The team link will one day also weigh") said the read waited for the capture. Another run
  held the file, so this run sent its holder a one-paragraph diff. The holder agreed: its own changes to the manual sit
  far from this paragraph and the two merge cleanly whichever lands first. The paragraph now says what the read does,
  how often it asks, what is decisive, and that the fixture comes from the one capture.
- **`fixtures/linear/README.md` edited.** Not named in the brief. Its two sentences said the constructed answer awaited
  the live capture, which is no longer true.

## Suites run

From `server/`, through the fleet test slice (`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <files>`), after
`git fetch origin`. The first full run came after the build was complete; it is the suite word in the wave-done.

| Run | Result |
|---|---|
| First full run, 106 files in one run: every `linking-*` suite (the seven `linking-attached-*` ones: `-capture`, `-capture-door`, `-capture-reach`, `-issues`, `-off`, `-urls` and the new `-wiring`; `linking-team-link` and `linking-visibility-lane`, which are the team link and visibility lane suites; `linking-visibility-watch`; and the rest), the `watch*` suites (`watcher-facts`, `watcher-live-ask`, `watcher-quiet-census`, `watcherTeardown`), `deviation-refs`, `anchors`, `citations`, `dtbd`, `topology-clean`, `linear-fixtures`, `linear-key-containment`, `growth-caps`, `growth-check`, `ownership`, `test/single-definition/` and `test/rings/` | **Red**: 3014 passed, 13 failed, 13 skipped, in 943 s at a load average near 9. Every failure was a timeout (`Test timed out in 20000ms`, and one `Hook timed out in 60000ms`), with no assertion failed. The files: `growth-caps`, `growth-check`, six in `rings/` (`watcher-store-port`, `fastify-l4`, `outward-edges`, `host-imports`, `held-by-leaf`, `pwa-one-owner`) and five in `single-definition/` (`advance-switches`, `caller-identity`, `docs-ring`, `name-list-key`, `overlord-may-act`). |
| The six `rings/` files again, alone | 6 files, 88 passed. These include the import-direction guards for the two imports `watch.ts` gained (`linear/store.js`, `linear/route.js`). |
| The seven other files again, alone | 7 files, 292 passed, 3 skipped |
| `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| `npx tsc --noEmit -p test/tsconfig.tests.json` | exit 0, no `error TS` line. Four earlier tries were killed by the shared test slice's memory cap (exit 143, no type error printed); the fifth was not. During it the slice killed another run's process, and the typecheck still exited 0 |
| The suites that read the manual, after its paragraph changed: `manual-links`, `manual-pointers`, `manual-readers`, `anchors`, `citations`, `box-token-census`, `worker-skill`, `coordinator-skill`, `overlord-skill`, `expiry-lane-prose`, `topology-clean`, `single-definition/docs-command-names`, `readme-holds`, `crossrepo-prose` | 14 files, 677 passed |
| `node .github/ci/ledger-guard.mjs --base origin/main` | passes: no existing programme or plan file is edited, so no `Ledger-Edit` trailer is owed, and the new note takes the layout |

The manual's paragraph was edited after the first full run, with its holder's agreement. The suites that read the
manual ran green afterwards (above).
