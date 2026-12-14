# The Overlord's start loads the constitution alone (#4932)

Ticket `overlord-start-ancestor-instructions` (epic `follow-ups`). Every start of the Overlord ended `overlord-sandbox-unmet`:
its loads report named three instruction files, `<home>/.claude/CLAUDE.md` (read as an ancestor project file, because the
workspace lies under `<home>`), a file that one imports with `@`, and the workspace's own `CLAUDE.md` (the constitution). The
sandbox check wants the constitution alone, so `instructions` failed ("3 instruction files") and so did `workspace` ("an
instruction file lies outside the workspace"). This wave keeps every instruction file outside the workspace out of the start,
and makes the start lane's stop item say why the latest start failed. No deviation number was used.

**The Overlord still does not go live after this wave** (review 5992 F3, a known limit). `shared/overlord-sandbox.ts`'s
`CLAUDE_CODE_OWN_LISTS` is empty by an earlier ruling (`w1-sandbox-b.md`, `own-lists-list-no-build`), and the composition
root passes no own lists, so `skills` and `agents` read `unmeasured` for every Claude Code build, and the settle fails any
start with a property not held. The next real start therefore still ends `overlord-sandbox-unmet`. Follow-up
`overlord-own-lists-capture` (filed by the coordinator) carries it, and #4932 stays open until then.

## 1. The fix: `claudeMdExcludes` in the Overlord's launch row

`shared/fleetRoles.ts#ANCESTOR_INSTRUCTION_EXCLUDES` is the list, carried by a new `LaunchSurface` field,
`instructionExcludes`. `server/src/continuity/launchProfile.ts#launchRowOf` renders it into the row's `surfaceSettings` as
`claudeMdExcludes` (an empty list renders no key), and `ccd/lib/launch-profiles.json` carries the projection, byte for byte, as
`launch-profiles-file.test.ts` requires. ccd already merges a surfaced row's `surfaceSettings` into the one `--settings` it
passes (`ccd/ccd#_profile_spawn_compose`), whenever the route carries `profiledigest`, which every Overlord start does. No
ccd code changed.

The list is two workspace-independent patterns: `**/.claude*/CLAUDE.md` and `**/.claude*/rules/**`. No pattern can match a
plain `CLAUDE.md` in any directory, so the constitution always loads.

### What Claude Code does with the setting (measured on 2.1.335, UNMEASURED on 2.1.346)

Read with grep from the build's own text (no copy of the build, and no build run):

- The setting's patterns are matched with picomatch, `{dot: true}`, against each file's absolute path, for the User,
  Project and Local types only. An absolute pattern also gets its link-resolved twin. Which settings sources the patterns are
  gathered from is not in the text read (review 5992 F11; the flag source's question is below).
- A file is skipped when it, or any file in the chain that `@`-imported it, matches. So an excluded file's imports go with
  it, which is what removes the third file of the report.
- The ancestor walk reads, in each directory above the working directory, `CLAUDE.md`, `.claude/CLAUDE.md`,
  `.claude/rules/**` and, only with the local source on, `CLAUDE.local.md`.

In 2.1.346 the setting's name appears only in compiled string tables, so its matching rule could not be read there. This
wave takes the documented behaviour, the same as the one measured on 2.1.335, and marks it UNMEASURED for 2.1.346.

Two questions the review asked of the same 2.1.335 text (review 5982 F5), answered from that text only, with no new read of
any build:

- **Does an excluded file's `@` imports go with it?** Yes. The walk that filters the loaded files follows each file's
  `parent` link (the file that imported it) up the chain, and skips the file when any file on that chain matches an exclude.
- **Does the `--settings` flag source pass the launch-folder key filter, or drop `claudeMdExcludes`?** UNMEASURED. The text
  read holds the list the key belongs to and the filter's head: it calls a per-source `launchFolderKeysFrom` callback,
  defaulting to "as_read", and returns the source unfiltered when the answer is "as_read". The callback's body (which sources
  it answers otherwise) and the reader that gathers `claudeMdExcludes` from the merged sources are not in the text read, so
  whether the flag source keeps the key cannot be settled from it. Nothing in that text shows the flag source dropping it.

Known limit `excludes-flag-layer-unmeasured`: the public memory documentation says `claudeMdExcludes` patterns are matched
against absolute paths with glob syntax, that the arrays merge across the settings layers, and that a managed `CLAUDE.md`
cannot be excluded. It names the user, project, local and managed policy layers, but not the `--settings` flag layer, which
is the one ccd merges the row into. It also does not say in so many words that an excluded file's imports are dropped with
it. The coordinator ruled that the wave ships on the documented behaviour. No start goes live yet (the paragraph at the
top), so no live start measures it. What does: the stop item names every property that is not held, so a start after this
ships measures the exclusion by whether `instructions` is absent from that line, even though the start still fails on
`skills` and `agents`.

### Which carrier, and why

1. **A per-start value from the server through an input ccd already accepts: does not exist.** ccd's route fields are a
   closed list (`ROUTE_FIELDS`), and none carries per-start settings. A new one would be a ccd edit, which this wave may not
   make.
2. **A workspace-independent pattern in the static row: taken** (the coordinator's ruling). Pinned both ways with mutants
   (§3).

### Departures

- `plain-claude-md-left-to-ccd`: a plain `CLAUDE.md` or `CLAUDE.local.md` in a directory above the workspace gets no
  pattern. ccd already refuses that spawn, "a CLAUDE.md stands above the workspace" (`ccd/ccd#_profile_workspace`), pinned
  in `server/test/ccd-launch-surface.test.ts` by the cases "a CLAUDE.md in a directory above the workspace" and "a
  CLAUDE.local.md in a directory above the workspace". A pattern that matched a plain `CLAUDE.md` could also match the
  constitution, and the excludes test refuses one.
- `config-dir-pattern-widened`: the patterns read `.claude*`, not `.claude`. Measured on one fleet's roster (17 accounts):
  each account's config directory is `<home>/<its config dir>`; one is named exactly `.claude` and holds a `CLAUDE.md`, and
  sixteen are named `.claude<suffix>`, six of which hold a `CLAUDE.md` (four of those are links). The `.claude<suffix>`
  files load only as User memory, which the Overlord's `--setting-sources project` drops, so they did not reach the
  measured reports. The wider pattern also excludes them, and their `rules/`, should the user source ever be on. The
  fixture carries such a directory (`<home>/.claude-lane-a`).
- `researcher-row-unchanged`: the researcher's row keeps an empty list. It has the same exposure. Follow-up
  `researcher-start-ancestor-instructions`.
- `excludes-test-models-the-walk`: the pin cannot run a Claude Code build, so it models the walk and the matching measured
  above, over a fixture tree of stand-in paths, and pins the model against the list the row and the file carry.

## 2. The pins

`server/test/overlord-start-instruction-excludes.test.ts`, committed red alone first (3 failed, 3 passed), then the fix:

- the walk over the fixture tree loads the workspace's `CLAUDE.md` and no ancestor file;
- with no list, it loads every one of the ten files in the fixture (listed in the test);
- each pattern is needed;
- no pattern can match a plain `CLAUDE.md` in any directory;
- the list is the one `FLEET_ROLES.overlord` carries, in the row and in `ccd/lib/launch-profiles.json`;
- the sandbox check over the measured report fails `instructions` with "3 instruction files" and `workspace` with "an
  instruction file lies outside the workspace". The held case already existed, "a held report holds every property, in the
  board order, and is engaged" (`server/test/sim/sandboxSets.ts`), so no other `sandboxVerdict` case was added.

## 3. The mutants

| Mutant | Killed by |
|---|---|
| drop the `CLAUDE.md` pattern | the walk loads the workspace's `CLAUDE.md` and no ancestor file; the list is the one the row carries |
| drop the `rules/**` pattern | the same two cases |
| exclude the workspace's file too (`**/CLAUDE.md`) | the walk case; no pattern can match a plain `CLAUDE.md` |
| narrow `.claude*` to `.claude` | the walk case (the lane's own config directory loads) |
| the lane write drops the failure on its way to the item | a stop stored with a failure handed in raises one item whose why names it |
| the item input ignores the failure | that case, and "with a failure, the why is the stop's own words and then the failure's line" |
| the pass never keeps the failed create (both arms; re-measured in review 5992's round) | the five pass cases on a create: the body answers made no; the set write failed; #4932's own case; the lost answer; the rebind |
| the pass never reads the failed start's report again | a start the sandbox check failed |
| the rebind arm alone never keeps its failed create (review 5982 F8) | a rebind whose create ccd refused |
| the instruction-file sentence is not recognised (falls to the launch-profile phrase; re-measured in review 5992's round) | ccd's real refusal line becomes the server's phrase; each refusal word has its fixed sentence; a create that failed after ccd made the session; the two read apart; the made-no, #4932's own and rebind pass cases (7 cases) |
| an unread report reads as read with nothing to name | a report not read again says so, and a report read again with every property held says that |
| only failed properties are named, unmeasured ones dropped | #4932's report; the workspace-only failure; the unmeasured-only failure; the lane's one write; the pass's sandbox case (5 cases) |
| a step after the create says ccd did not create the session | a create that failed after ccd made the session says ccd made it |
| `createBody` always answers that ccd made nothing (re-measured in review 5992's round) | #4932's own case (ccd refuses at the spawn, after its row exists); the lost answer |
| at the create step, made yes is worded as definite ("ccd made … but did not start it", review 5992 F4) | at the create step, made yes is "ccd may have made its session" (cases a, b and c); a create that failed after ccd made the session; #4932's own case (3 cases) |
| the decider does not hand `ran` to `classifyAddFailure` (review 5992 F7) | words that did not come from ccd are never read as its refusal; the pass's lost answer (2 cases) |
| the pass keeps `ran` as true whatever the body answered | the pass's lost answer |
| `createBody` drops the body's `lost` | the pass's lost answer |
| the body's lost-answer arm drops `lost` | the body test: a ws-add that did not run or whose answer was lost is marked lost |

The launch-profile family's second arm, `launch profile refused, ` after `ccd: error: <id>: `, matched no real ccd line: the
spawn's `die` prints `ccd: <id>: launch profile refused, no pane started …`, with no `error:`, and the body keeps ccd's first
line, which is `_profile_refused`'s. So the arm was removed, not killed (review 5992 F5), and the die line alone is pinned to
read `other`.

## 4. The profile digest moves: what each reader makes of the old one

The row changed, so `launchDigestOf('overlord')` changed. A start made before the rollout carries the old digest, both in its
loads report and in its registry route (`$REG/<id>.profiledigest`).

| Reader | What a start under the old digest reads |
|---|---|
| `renewalReadings.ts#startDigestDiffersOf`, folded into `renewalReadings.ts#overlordInstallBehindOf` | a live body: `installBehind` true while the builds agree, so the soft `new-install` renewal is due; unmeasured `build skew` while they differ |
| `renewalReadings.ts#holdOfStart` | the `profile` property not held: settled with no account hold |
| `sandboxCheck.ts#sandboxVerdict` | a start still pending at the rollout fails `profile` (it would also fail `instructions` under the old row) |
| the start lane's own digest (`overlordAutoStart.ts`'s `autoStartDigestOf`, which covers the profile digest) | a fresh count: the first pass that sees the new digest resets the wait and lifts a stored `third`. A stored `ceiling` stands until Try again |
| the launch-profile lane (`continuity/profileFor.ts#profileDigestWriteOf`, applied by `continuity/profileLane.ts`) | the route's old digest is rewritten to the new `launchDigestOf` once the fleet node's build equals the server's (`write`); while the builds differ or the inventory is unmeasured it holds the old value (`hold`). In shadow the lane only counts the write and sends nothing |
| the launch-profile lane's skew notice (`continuity/profileLane.ts`'s `skewPass`, deciding by `skewNoticeOf`) | the designated body is down while its route carries a digest and the two boxes run different builds: one notice, once per session and build pair; it reads no refusal and changes no route |
| ccd's spawn check (`ccd/ccd#_profile_digest_ok`, through `_profile_launch_ok`) | a respawn, start, swap or restart of a session whose route holds the old digest is refused: "row overlord does not hash to profiledigest" |

The launch-profile lane is the existing writer that replaces an old route digest. So a restart under an old digest can
still happen while that lane leaves the route unwritten (review 5992 F10). That is, read in `continuity/profileLane.ts`:
- while its row is in shadow;
- while the builds are skewed, or their inventory is unmeasured;
- for a route it cannot read, or an id it refuses;
- for a role it cannot measure;
- for a row marked steered, or not yet proven unmarked;
- for a write past its per-pass cap (`PROFILE_WRITES_PER_PASS`);
- on a ccd without the route verb, or with no fleet;
- after a failed write, until the next pass retries it;
- in the window between a rollout and the lane's first pass.

The last row is a residual: `restart-under-old-digest-refused`. A bound body made under an old digest that is stopped (not
absent), while the lane has not rewritten its route, is answered `restart` by the start lane, and ccd refuses that restart,
so it counts as a failed start rather than reading as a renewal; three in 24 hours stop the lane `ceiling`. A body that is
gone absent is rebound, and the rebind's create writes the new digest. A live body reads a renewal due; whether that renewal ever respawns the pane under the old route digest
was not traced (UNMEASURED). Nothing in this wave changes any of this, and it holds
for every change of the row, not only this one. On the fleet the ticket measured, no start ever went live, so no bound body
carries the old digest there. The coordinator accepted it as a residual and filed follow-up ticket
`restart-under-old-digest-refused`, which carries both fixes (the lane answers rebind, or the restart rewrites the route's
digest first) and the untraced question about the live body's renewal. A fix that rewrites the route's digest must go through
the launch-profile lane's writer (`profileDigestWriteOf`, whose one recorded second writer is the designation's create), never
add a second writer of that field. Also for that ticket (review 5982 F4, a known limit ruled with it): a stop raised by a
failed restart (`overlordAutoStartStore.ts#recordRestartOutcomeInTx`) passes no failure, so its item names none, and that is
the very stop this residual produces.

What the operator sees after the rollout: a lane stopped `third` starts again by itself; a lane stopped `ceiling` (three
failures in the 24-hour window, which the ticket's fleet reached) waits for Try again.

## 5. The stop item names the latest failed start

"Three starts of the Overlord failed" now adds one line after its own words. `overlordAutoStart.ts#autoStartLastFailureOf`
decides it and `overlordAutoStart.ts#autoStartLastFailureLine` words it:

- the sandbox check failed, its stored report read again: every property that is not held, with its state and detail. For
  #4932's report the real line is "The latest start (`<id>`) failed the sandbox check: instructions failed: 3 instruction
  files; skills unmeasured: Claude Code `<build>` has no measured own lists; agents unmeasured: Claude Code `<build>` has no
  measured own lists; workspace unmeasured: not read by the start lane." (`skills` and `agents` read unmeasured for every
  build: the paragraph at the top, review 5992 F3.) A report that could not be read again says so ("its report could not be
  read again"), and a report read again with every property held says that instead; the two never share a line (review 5982
  F2).
- ccd's create failed: the item never carries ccd's own line (review 5982 F1). ccd's real refusal ends in an absolute path,
  `ws-add exited 1: ccd: error: <id>: launch profile refused: a CLAUDE.md stands above the workspace: /<home>/<dir>/CLAUDE.md`,
  and its account refusal names a lane. `overlordAutoStart.ts#autoStartCreateRefusalOf` reads the line for one closed word,
  by ccd's fixed sentences (the launch-profile family by its `ccd: error: <id>: launch profile refused` prefix; the account
  and the workspace name through `workspaceCreate.ts#classifyAddFailure`, the workspace create's one reader of ccd's `ws-add`
  refusals), and the line keeps only the server's phrase. ccd raises #4932's refusal at the spawn, after the registry row is
  written, so the body re-reads the row and answers that ccd may have made the session, and the real line is "The latest
  start's create step failed: its launch profile was refused because an instruction file stands above the workspace; ccd may
  have made its session (`<id>`)." (review 5992 F5). The words are `AUTOSTART_CREATE_REFUSAL_MAP`'s. Words that did not come
  from ccd, a `ws-add` that did not run or whose answer was lost, are never read for a refusal: the body marks them `lost`,
  `createBody` hands that on as `ran`, the decider passes `ran` to `classifyAddFailure`, and the phrase is "ccd gave no answer"
  (review 5992 F7). Every other failure, ccd's own answer or the server's step around it, is "its reason is not one this item
  names", which claims no answer of ccd's.
- the line also says whether ccd made the session (review 5982 F6): `createBody` now answers which step failed and its own
  `owes` as `made`. After the bind, set or awake step the session exists: "ccd made the latest start's session (`<id>`), but
  writing its account set failed." At the create step `yes` is the body's "may have made" (review 5992 F4): a `ws-add` that
  exited 0 whose generation read failed, an account refusal that left a worktree but no row, and a lost answer re-read to a
  row all answer it, so the line is "The latest start's create step failed: …; ccd may have made its session (`<id>`)." Then
  "ccd did not create the latest start's session (`<id>`): …", "… whether ccd made its session (`<id>`) is not known", or,
  when the pass did not keep them, "why, and whether ccd made its session, were not kept".
- any other failing outcome: its meaning from `ATTEMPT_OUTCOME_MAP`.

So the operator can tell a start the sandbox check refused from one ccd refused. Neither line carries a path, home text or
a lane name. Known limit `sandbox-detail-names-account-inventory` (review 5992 F2): a sandbox property's detail can name
skills, agents, tools and tool servers the start loaded (`not in the profile: <names>`, `servers: <names>`), which an
account's own configuration can supply. The item is the operator's only: the console, and the Overlord's item door as
untrusted text; a push carries the title alone.
`overlordAutoStartStore.ts#autoStartFailedItemInput` puts the line after the stop's words, and the lane's one write hands the
failure to it. Pinned in a new file, `server/test/overlord-autostart-failed-property.test.ts` (the item test file stays
untouched). The decider's match of ccd's kept words to the last start's session is a comparison the run/session census
counts, so it is named in `server/test/runSessionCensus.ts`'s `NOT_BINDING_SITES` beside the start lane's other
attempt-id matches: it reads no run. The PR's first fast run was red on that census; the entry is the fix.
The second round's fast run was red on two more whole-tree guards, which the round had not run before its push. First,
the coordination directory's kebab-token census (`mail-routes.test.ts`): the refusal words of
`AUTOSTART_CREATE_REFUSAL_MAP` are now admitted through `overlordAutoStart.ts#isStartLaneKebab`, read from the map
itself. Second, the ws-add refusal disposition list (`ccd-workspaces.test.ts`): the stop-item test's one stubbed
`slug in use:` detail now has its own entry, beside the Overlord body adapter's.

Departures:

- `create-words-in-memory`: the create's step, whether ccd made the session and ccd's words (read only for the refusal word)
  are kept only in the pass's memory, for the create this process made; no column was added. After a server restart, the item
  says its cause was not kept.
- `recheck-uses-current-surface` (review 5982 F7, a known limit): the pass re-checks the stored report against this server's
  surface (`expectedSurfaceOf('overlord')`) and the default own lists, not the surface and own lists the settle used. A
  sandbox failure settled before a rollout, folded into a stop on the first pass after it, can name a `profile` mismatch the
  start never had, and different own lists can change the `skills` and `agents` details.
- `stop-item-names-instructions-not-workspace`: the pass re-runs the sandbox check over the stored report without reading
  the workspace (the settle reads it, the start lane does not), so the workspace property always reads unmeasured, and the
  item names it so ("workspace unmeasured: not read by the start lane") beside the properties the report alone decides. For
  the ticket's failure that is `instructions failed: 3 instruction files`, with `skills` and `agents` unmeasured beside it
  (the real line in the first bullet above). A failure on the workspace alone reads as that unmeasured property only.

## 6. Does a failed sandbox check leave no live generation, so that the first card read is refused `stale-designation`?

Read from the code; nothing was run against a fleet.

**The order.** The start's own steps (`overlordStartSteps.ts#createBody`) create the body and then type its first prompt at
once, before any start or loads report exists. The body's session hook then reports its start and its loads. The loads door
answers 202 and only then queues the settle on the serialiser (`continuity/routes.ts#settleLoads`). The generations lane
mints the start's generation on the watcher's next pass, from the start row (`continuity/generationsLane.ts#generationsPass`).
The settle is event-driven and the mint is periodic, and neither waits for the other, so the code fixes no order between
them; which comes first on a fleet is UNMEASURED.

**A failed check does leave no live generation.** The settle's failure is recorded by
`overlordDesignationStore.ts#failPending`, which clears the pending attempt and, in the same transaction, ends every
generation of that session under the identity `overlord` or its own id (`continuity/continuityStore.ts#endOverlordGeneration`).
A mint after that is made under the session's own id (`roleOf.ts#identityOf`: no longer pending).

**But that is not what refuses the card.** The card is read through two doors: `card` (a read) and `card-record` (the page
that completes the read, a fenced write). Only the write runs the gate's step 5, the term (`overlordGate.ts#fenceVerdict`),
and it refuses `stale-designation`, "no live generation for this identity", when the caller's identity has no live
generation (`overlordGateRun.ts#callerGenerationOf`).

- While the attempt is pending (a designate), the body's identity is `overlord`. A first card read that completes before
  the generations lane has minted the start is refused `stale-designation` at step 5, whatever the sandbox check will say.
  That race between the first prompt and the mint is follow-up `overlord-start-card-before-generation`.
- After a failed check the body is no longer pending, so step 1 reads it as another session, and the continuity doors send
  another session down the hook path (`others: 'hook'`). Its card read is not refused `stale-designation`, and the settle
  then stops the body.

A lead for the same follow-up, not measured: a pending rebind's body mints under its own id with the lane's default term
(`GENERATIONS_TERM`, 1), and step 5 compares that with the designation's term, so its `card-record` may be refused
`stale-designation` even after the mint when the designation's term is above 1.

## Follow-ups

- `researcher-start-ancestor-instructions` (filed by the coordinator): the researcher's row, the same exclusion.
- `overlord-start-card-before-generation`: §6.
- `restart-under-old-digest-refused` (filed by the coordinator): §4's residual.
- `overlord-own-lists-capture` (filed by the coordinator): the measured own lists, without which `skills` and `agents` read
  unmeasured and no start goes live (the paragraph at the top).
