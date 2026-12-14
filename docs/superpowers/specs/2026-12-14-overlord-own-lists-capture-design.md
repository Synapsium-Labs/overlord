# Claude Code's own lists, captured per build on the test box

**Spec** · 2026-12-14 · Status: Proposed (research wave 380; nothing built) · Owner: the Overlord programme's coordinator · Linear: none (Refs #4932) · Related:
[build capture runner](2026-11-22-build-capture-runner-design.md),
[new build capture plan](../plans/2026-11-11-new-build-capture.md),
[test box](2026-10-28-test-box-design.md),
[test box managed node](2026-11-22-test-box-managed-node-design.md),
[Overlord design](2026-11-09-overlord-design.md),
[W1 sandbox load path](../plans/2026-11-14-overlord-w1/w1-sandbox/load-path.md),
[W1 sandbox PR B note](../programs/overlord/w1-sandbox-b.md)

## In short

The Overlord cannot go live because its sandbox check has no list of the skills and agent types Claude Code itself
offers. The table that should hold them, `shared/overlord-sandbox.ts#CLAUDE_CODE_OWN_LISTS`, is empty on purpose: names
read from an account's sessions are that account's inventory, not proof of what the build ships. **The lead holds.** The
build capture runner already starts every new build on the test box in a home it creates empty, with its environment
built from empty, no account and a stand-in Messages API. A fourth capture recipe, `own-lists`, can launch the build
with the Overlord's own flags, settings and environment, prove the home empty, read the start's `skill_listing` and
`agent_listing_delta` attachments from the capture's own transcript, and send the two lists to the server. The server
stores them in a new `coord.db` table keyed by build and profile digest. The sandbox check reads that table in place of
the constant, so a new build gets its lists with no ccrc release, and a build with no capture still reads `unmeasured`.
**Check two things:** the provenance rule in section 2 (decision D1), and the one open edge, account-gated bundled skills
(section 6), which the first live attempt after the build measures without any session running a build.

## 1. Context

This section says what blocks the Overlord today and what the capture runner already does.

The sandbox check (`server/src/continuity/sandboxCheck.ts#sandboxVerdict`) allows a start's skills and agent types only
when each is a profile name or in the report build's own lists. Its `listed` helper reads `ownLists[build]`, and a build
with no entry reads `unmeasured` with the detail "Claude Code <build> has no measured own lists". The table lists no
build (review 3325 F4, row `own-lists-list-no-build` of the W1 sandbox PR B note). So `skills` and `agents` read
`unmeasured` on every build, `engaged` is never true, and every designation attempt ends `overlord-sandbox-unmet`. Even
with a listed build, a new Claude Code build would wait for a ccrc release that edits the table (review 3346 F7).

The build capture runner (spec 2026-11-22, plan 2026-11-11, D-8289) runs each build the fleet runs, once, on the test
box, as ccrc's automatic act. It has three recipes today (`shared/claudeBuildCapture.ts#CaptureRecipe`): `build-trust`
(the `claude_builds` verdict), `delivery` and `frames`. Each recipe beyond build trust has its own drive, its own result
reader in `shared/`, its own `coord.db` table and its own pass in `server/src/buildCaptureLane.ts#BuildCaptureLane`.
Nothing in any of them records skills or agent types (measured by reading `agent/src/testbox/capture*.ts`,
`shared/claudeBuildCapture.ts` and the four capture specs and plans, 2026-12-14).

## 2. The provenance rule

This section states the criterion each listed name must meet, as one testable sentence (brief question 1).

> **D1.** A name is in Claude Code's own lists for build *B* under launch profile digest *P* exactly when build *B* listed
> it at the start of a session that ccrc launched with *P*'s flags, settings and environment, in a home, config
> directory, work folder and parent-folder chain that the runner proved held nothing but the files it wrote itself
> (which name no skill, agent, plugin or marketplace), with no managed settings file on the machine and no account
> signed in.

Each clause is checkable by the runner before or after the launch, and none rests on trusting the build's own words. The
rule is strictly stronger than "under the same setting sources the Overlord uses": with every source empty, the setting
sources cannot add a name, and the profile's own flags are applied anyway so the build lists what it lists under the
profile. A name the profile itself supplies (the reader type from `--agents`, a staged skill) is subtracted by the server,
never stored as the build's.

## 3. The capture home today

This section answers brief question 2: what the test box home holds when a capture runs, and what would make it provably
empty.

| Place | What a capture puts there today | Who writes it | Can it supply a skill or agent name? |
|---|---|---|---|
| `HOME` | Nothing: a fresh `<capture>/home` | `captureRunner.ts`, `mkdirSync` per capture | No, it is empty (not asserted) |
| `CLAUDE_CONFIG_DIR` | `settings.json` (permission mode, every hook event and the status line pointed at ccrc's recorder) and `.claude.json` (onboarding done, the work folder trusted) | `capture.ts#captureSettings`, `capture.ts#captureClaudeJson` | No: neither names a skill, agent, plugin or marketplace |
| Work folder | One empty `sub` folder | `captureRunner.ts` | No `.claude` folder, no `CLAUDE.md` |
| Parent folders of the work folder | Whatever the box holds above the capture root | The box's install | Not checked today |
| Environment | Built from empty (`capture.ts#captureEnv`): `PATH`, `LANG`, `TERM`, `HOME`, `CLAUDE_CONFIG_DIR`, tmux and temp folders, the stand-in's address and a placeholder token, `DISABLE_AUTOUPDATER`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, the recording path | `capture.ts#captureEnv` | No |
| Account | None: `ANTHROPIC_AUTH_TOKEN` is a placeholder no service accepts; the model is the loopback stand-in (`captureStub.ts`) | ccrc | No account, so no account features |
| Managed settings | Not checked today | The box's operating system | Could enable plugins or marketplaces if present |

Sourced from `agent/src/testbox/capture.ts`, `agent/src/testbox/captureRunner.ts#capturePaneCommand` and the runner's
`run`, read 2026-12-14. Each capture gets a new `<root>/captures/<captureId>/`, removed in the run's `finally` and swept at
service start, so nothing persists between captures except the build file itself (copied from the fleet and hashed at both
ends). No file is copied from any fleet account home, and the box's write guard refuses the fleet accounts' config folders.

**What makes it provable.** The home is empty by construction today, but nothing asserts it. The `own-lists` recipe adds
one check, before the launch, that fails the recipe closed (no lists sent) unless all of these hold:

1. `HOME` holds nothing; the config folder holds exactly the files the recipe wrote (section 4.2 says which);
2. the work folder holds only what the runner made, and no folder from the work folder up to the root holds a `.claude`
   folder or a `CLAUDE.md` (so no project or parent source exists);
3. none of the managed settings paths Claude Code documents for Linux exists on the box;
4. the environment is exactly the recipe's list, with nothing inherited.

The check's answer travels in the result as an evidence list, so the server stores lists only from a run that proved
itself clean.

## 4. Design

This section answers brief questions 3 and 4: what a capture can see, how the lists reach the server, and how the check
reads them.

### 4.1 Which record lists skills and agents

The fleet hook reads a start's lists from its transcript, not from a hook payload or the status file
(`ccd/session-hook.sh#_hook_start_loads`, through `start_loads` in `ccd/lib/transcript.jq`):

- **Skills** come from the newest `skill_listing` attachment's `names` (a flat list of strings).
- **Agent types** come from folding the `agent_listing_delta` attachments from the newest `isInitial` one (`addedTypes`
  in, `removedTypes` out).

The fields those attachments carry (the 2.1.323 and 2.1.325 fixtures under `server/test/fixtures/start-loads/`):

| Attachment | Fields | A per-name source? |
|---|---|---|
| `skill_listing` | `content`, `digests`, `isInitial`, `names`, `skillCount`, `type` | **No.** `digests` is a parallel list of 16-hex values whose input is not measured; a plugin's name carries a `plugin:` prefix, a naming convention only |
| `agent_listing_delta` | `addedLines`, `addedTypes`, `builtInPluginTypes`, `builtInTypes`, `isInitial`, `removedTypes`, `showConcurrencyNote`, `type` | **Partly.** `builtInTypes` is the build's own marking of its built-in agent types (`Explore`, `general-purpose`, `Plan` in the rig, load-path.md M5); skills have nothing like it |

The hook payloads carry no lists (a `SubagentStart` payload names one `agent_type`), and the status file carries none.
So provenance cannot come per name from a fleet start's own report: skills have no source field at all, and an agent
type's `builtInTypes` marking is the build's word about itself inside an account's session, the inventory review 3325 F4
ruled out. The capture is where provenance comes from, because there the home itself is proved empty (D1).

The capture's own transcript holds the same two attachments. The runner today reads only its hook recording
(`recording.jsonl`) and never the transcript, but the transcript lies inside the capture's own config folder and can be
read before the folder is removed.

### 4.2 The `own-lists` recipe

```mermaid
flowchart TD
  A["Server lane: a build with no own-lists row<br/>for the current profile digest"] --> B["Submit: build, recipe own-lists,<br/>the profile's flags, settings and env"]
  B --> C{"Box: home, config, work,<br/>parents and managed paths clean?"}
  C -- "no" --> R["Result: refused, word unclean,<br/>evidence list; no names sent"]
  C -- "yes" --> D["Launch the build in the capture pane<br/>with the profile's flags"]
  D --> E["Type one prompt; wait for the stand-in's<br/>first main-thread request"]
  E --> F["Type /exit; read the capture's transcript:<br/>skill_listing and agent_listing_delta"]
  F --> G{"Any plugin-prefixed skill or<br/>builtInPluginTypes entry?"}
  G -- "yes" --> P["Result: refused, word plugin-name"]
  G -- "no" --> H["Result: skills, agents, builtInTypes,<br/>recipe version, clean evidence"]
  H --> S["Server: check again, subtract the profile's<br/>own names, store the row"]
  R --> S2["Server: store the refusal; check reads unmeasured"]
  P --> S2
```
*Figure 1. One own-lists capture, from the lane's job to the stored row. Every refusal stores no names, so the check keeps
reading `unmeasured` for that build.*

- **The launch.** The server composes the submit from `server/src/continuity/launchProfile.ts#launchRowOf`, the one
  composer of the profile, so the box never restates the profile: its `flags` (`--setting-sources project`, `--tools
  Agent,Skill`, `--strict-mcp-config`, `--agents` with the reader type), its `settings` and `surfaceSettings` with the
  hook and status line commands replaced by the recorder's (they name ccrc's files, which the box does not hold), and its
  `env`. The config folder then holds `.claude.json` and the settings the recipe wrote, and nothing else. The skill
  staging and the constitution are not placed: the profile's own names are subtracted on the server anyway, and placing
  them would add a project source.
- **The drive.** Shorter than build trust's: start, one prompt, wait until the stand-in has received the first
  main-thread request (the start attachments are written just before it, load-path.md M4), `/exit`. No tool call, no
  subagent, no compaction.
- **The read.** A pure reader in `shared/` (`ownListsOfTranscript`, new) parses the transcript text into the two lists,
  with the same rules as `start_loads`: the newest `skill_listing`'s names, the folded agent deltas. A shape it does not
  know reads `unmeasured`, never an empty list.
- **Two parsers, legitimately different.** The fleet hook's jq reader and this TypeScript reader run on different hosts
  in different processes, and the hook cannot run TypeScript. One parity suite runs both over the same start-loads
  fixtures and requires equal answers, so they cannot drift.
- **The plugin edge.** A `plugin:`-prefixed skill or a non-empty `builtInPluginTypes` in a clean home can only be a
  plugin the build ships itself. The recipe refuses it (`plugin-name`) rather than store it, so a ruling decides
  whether such a name may ever be an own name (section 5).

### 4.3 Keying, freshness and the one writer and reader

```mermaid
flowchart LR
  subgraph BOX["Test box (agent)"]
    R1["own-lists recipe<br/>(captureRunner)"]
  end
  subgraph SRV["Server"]
    L["BuildCaptureLane<br/>ownListsPass"] --> W["CoordStore delegates<br/>claudeBuildOwnListsStore<br/>(the one writer)"]
    W --> DB[("coord.db<br/>claude_build_own_lists<br/>key: build + digest")]
    DB --> RD["claudeBuildOwnLists<br/>(the one reader)"]
    RD --> X["overlordExpectedSurface<br/>(one helper)"]
    X --> C["sandboxVerdict<br/>(pure, L1)"]
  end
  L -- "testbox-capture op" --> R1
  R1 -- "result" --> L
```
*Figure 2. Where the lists live. The lane is the table's only caller of its writers; the check reads the table through one
helper that every caller of the expected surface uses.*

- **The table.** `claude_build_own_lists`, a migration of its own: `build`, `digest` (the profile digest the capture ran),
  `role`, `version` (the recipe's version), `word` (`listed`, `unclean`, `plugin-name`, `unmeasured`), `skills` and
  `agents` (JSON lists, the profile's names already subtracted), `builtInTypes`, `evidence`, `at`, `attempts`,
  `lastAttemptAt`, `notSent`. It never touches `claude_builds`, `claude_build_deliveries` or `claude_build_frames`.
- **The one writer.** `server/src/coord/claudeBuildOwnListsStore.ts` (new), in the frames store's idiom: synchronous,
  `CoordStore` keeps one-line delegates, and the capture lane is their only caller.
- **The job.** A new pass in `BuildCaptureLane`, after build trust and before delivery and frames (the Overlord waits on
  it): a pure decider `nextOwnListsJob` picks a build some session runs whose row for each surfaced role's current
  digest is missing, or refused with a retry due. A release that changes a profile changes its digest, so the lane
  captures again by itself.
- **The one reader.** `claudeBuildOwnLists` answers `ClaudeCodeOwnLists` for one digest, built only from `listed` rows of
  the current recipe version. A new helper, `overlordExpectedSurface(coord)`, reads it and calls
  `expectedSurfaceOf('overlord', lists)`. The three callers that build the expected surface today (`server/src/server.ts`'s
  settle wiring, `server/src/coord/overlordLadderRead.ts`, `server/src/continuity/generationsLane.ts`) go through it.
- **The constant goes.** `CLAUDE_CODE_OWN_LISTS` is deleted, so the table is the fact's one owner and no release-time
  list can disagree with it. `expectedSurfaceOf` keeps its `ownLists` parameter, now required, and tests keep passing their
  isolated fixture lists through it and through `deps.overlordSandbox.ownLists`.
- **Fail closed.** A build with no row, a row of another digest, a refused row, an older recipe version or an unreadable
  table all leave the build out of the map, so `listed` reads `unmeasured` exactly as today. The `sandboxVerdict` decider
  does not change.

### 4.4 The fleet start, unchanged

The hook, the start loads door and the stored report do not change. A fleet start still reports names only, and the
check compares them against the captured lists. A name the Overlord's start lists that the capture did not is `failed`
with `fromAccount`, as today.

## 5. The plugin and account edge

This section answers brief question 5.

**The brief's premise, corrected:** the Overlord's profile pins `--setting-sources project`, not `project,local`
(`shared/fleetRoles.ts`, `settingSources: ['project']` on the Overlord's surface and the research body's; the Kit
live compose in `ccd/ccd` is the one that passes `project,local`).

| Source | Under the profile, measured? | In a clean capture | What the design does |
|---|---|---|---|
| An account's enabled plugin (user settings) | Measured not loaded: no skill, command, agent or hook of it, on 2.1.323 and 2.1.325 (load-path.md M8) | Absent: no user settings name a plugin | Nothing to list. A later build that loads one shows its prefixed name in the Overlord's start, and the check fails it |
| An account's own skill (`skills` in the config folder) | Measured not listed (M1) | Absent | Same |
| An installed but not enabled marketplace | Not measured | Absent | Same |
| A plugin the build ships | Not measured; `builtInPluginTypes` was empty in the rig | Would show prefixed or in `builtInPluginTypes` | Refused by the recipe (`plugin-name`); a ruling may later list it in the profile, never in the own lists |
| Managed settings on the machine | Not measured on the fleet | Asserted absent on the box (section 3) | The box refuses to capture if present |

## 6. The open edge: account-gated bundled skills

This section names the one thing the capture cannot see, and how it is measured without any session running a build.

Load-path.md M5 records that a live session on 2.1.325 listed bundled skills that the no-account rig did not (`schedule`
and three `artifact-*` skills), which an account's features appear to gate. A capture also runs with no account, so it
will list the base set only. If an Overlord start on a real account lists such a name, its `skills` property reads
`failed` naming it, and the attempt ends `overlord-sandbox-unmet` with the account held, fail closed.

**How it is measured.** No session runs a build for it. Once wave 3 (section 8) lands, the operator's next Start of the
Overlord is the measurement: its verdict detail names every extra name. Until then nothing is decided. If extras appear,
three ways on, for the operator:

| Way | What it takes | Meets D1? |
|---|---|---|
| A. An account-backed own-lists capture on the test box | A real account signed in on the box, egress and model spend; the capture spec ruled both out ("no new egress and no model spend") | Partly: the names still come from a clean home, but which features an account has is that account's |
| B. The profile turns the gated skills off | A setting Claude Code documents for this, if one exists (not read here) | Yes: nothing extra is listed |
| C. A profile list of allowed-if-present names | A ccrc release per change; names from public documentation | No: not keyed by build, and a name the account supplies with the same spelling passes |

Recommendation: wait for the measurement; if extras appear, B if such a setting exists, otherwise A as an operator
ruling.

## 7. Alternatives, briefly

This section answers brief question 6. Neither displaces the lead.

| Alternative | Why it meets or fails D1 | Status |
|---|---|---|
| Anthropic's public documentation of built-in subagents and bundled skills | Fails. It is not keyed by build, it trails releases, it says nothing about a build under these flags, and a ccrc release would still carry the list | Rejected |
| An Overlord start's own report, less its configuration sources | Fails for skills: the listing carries no per-name source. For agents, `builtInTypes` is the build's own marking, but read in an account's session, which review 3325 F4 ruled out as inventory | Rejected as the source; Later as a cross-check |

## 8. Waves

This section answers brief question 7: the build, by wave. Two to four waves are left; the fourth only if section 6's
measurement shows extras.

```mermaid
flowchart LR
  W1["Wave 1, box side:<br/>recipe, clean check,<br/>transcript reader, parity suite"] --> W2["Wave 2, server side:<br/>table, store, lane pass,<br/>builds read"]
  W2 --> W3["Wave 3, reader switch:<br/>one helper, constant deleted"]
  W3 --> M{"Operator starts the Overlord:<br/>extra skills named?"}
  M -- "no" --> Done["Overlord can go live"]
  M -- "yes" --> W4["Wave 4 (if ruled):<br/>way A or B"]
```
*Figure 3. The waves in order. Waves 1 and 2 can merge into one if the coordinator prefers fewer, larger PRs.*

| Wave | Files | Suites | Operator? |
|---|---|---|---|
| 1. Box side | `shared/claudeBuildCapture.ts` (the recipe word), `shared/ownListsResult.ts` (new: result, words, version, reader), `shared/ownListsTranscript.ts` (new: pure transcript reader), `agent/src/testbox/capture.ts` and `captureRunner.ts` (the clean check, the drive, the read) | Agent capture suites with a fake launcher and transcript fixtures; a new parity suite (jq reader against TypeScript reader over `server/test/fixtures/start-loads/`) | No |
| 2. Server side | `server/src/coord/schema.ts` (migration), `server/src/coord/claudeBuildOwnListsStore.ts` (new), `server/src/coord/store.ts` (delegates), `server/src/buildCaptureLane.ts` (the pass and `nextOwnListsJob`), `server/src/testboxCapture.ts` (the recipe's mapping), the builds read route | Store, lane and decider suites; `single-definition` (one writer); schema migration suites | No |
| 3. Reader switch | `shared/overlord-sandbox.ts` (constant deleted), `server/src/continuity/sandboxCheck.ts` (`ownLists` required), the new helper, the three callers | `sandbox-check`, `sandbox-ladder-input`, the decider cases (`sandboxCases`), a guard that no second own-lists source exists | No |
| 4. Gated skills (if needed) | Depends on the way ruled | Depends | Yes: way A is a credential, egress and spend on the test box |

The capture itself needs nothing from the operator: it runs as ccrc's act whenever the test box answers, and the test
box follows the fleet's release (managed node design), so it gains the recipe with the release that carries it. The operator's acts are the Start of the Overlord after wave 3 (or its Try
again), and a ruling only if section 6 shows extras. No wave edits `ccd/ccd`.

## 9. Testing and proof

This section says how each wave proves itself.

- Wave 1: a capture over a fixture home planted with one extra file in each checked place refuses `unclean`, one case
  per place; the transcript reader answers `unmeasured` for an unknown shape; the parity suite reds when either reader's
  rule is mutated.
- Wave 2: the lane stores nothing for a refused, unclean, plugin-named or other-version result; a profile digest change
  queues a new job; a red case when the lane writes outside the store.
- Wave 3: with an empty table every build reads `unmeasured` (the current pin, kept); a `listed` row of another digest
  reads `unmeasured`; a `listed` row of the current digest holds when the report's names are within it.
- Live: the first own-lists row appears on the builds read for the fleet's build, and the operator's next Start settles
  or names its extras.

## 10. Promise delta

This repository's review judge requires the block below in every spec. This spec ships no behaviour.

```promise-delta
none - a design spec that ships no behaviour; its build pull requests carry any Promise change
```

## 11. Departures from the brief, for the ledger

This section records, by slug, where the findings differ from what the brief assumed. The brief asked for them in a
separate task note. The review judge refuses a new spec's pull request that holds any file besides the spec, so they
live here instead (slug `task-note-folded-into-spec`). No deviation number was taken: the wave's allocated block stays unused.
Base: main `fd938dae94`.

| Slug | The brief said | What was found |
|---|---|---|
| `overlord-setting-sources-is-project` | The Overlord runs with `--setting-sources project,local` | Its profile pins `project` only (`shared/fleetRoles.ts`, both surfaced roles); `project,local` is the Kit live compose's. Section 5 uses the real value |
| `no-per-name-source-in-the-listing` | Provenance might come per name from the start report | `skill_listing` carries no per-name source; `agent_listing_delta` marks built-in agent types only inside an account's session, which review 3325 F4 ruled out (section 4.1) |
| `capture-home-empty-but-unasserted` | The capture home is set up by ccrc | Empty by construction, but nothing asserts it, parents and managed settings go unchecked, and no `--setting-sources` is passed. The recipe adds the check and fails closed (section 3) |
| `gated-bundled-skills-unmeasurable-on-the-box` | (not asked) | A capture has no account, so it cannot list account-gated bundled skills. The first Start after wave 3 measures it, fail closed (section 6) |
| `own-lists-keyed-by-digest-too` | The table is keyed by build | Keyed by build and profile digest, so a profile change captures again by itself (section 4.3) |
| `task-note-folded-into-spec` | A task note under the programme folder | Folded into this section, because the judge's rule for a new spec's pull request allows the spec alone |

For the ledger's row `own-lists-list-no-build`: the "queued capture inventory" it names is this design, and it also
answers review 3346 F7 (a new build needs no ccrc release).

## Where things stand

### Agreed

- The brief's lead: the test box capture is where built-in provenance comes from (brief, wave 380).

### Waiting on you

- **D1, the provenance rule** (section 2): approve it, or say what it should also exclude.
- **The waves** (section 8): two to four, and whether waves 1 and 2 merge.
- **The plugin edge** (section 5): a plugin the build ships is refused, not listed, until a ruling. Confirm.

### Later

- Account-gated bundled skills (section 6): measured by the first Start after wave 3; ways A to C come back only if
  extras appear.
- Skill and agent digests: comparing `skill_listing.digests` and each agent's description hash between the capture and
  the fleet start would catch an account name that shadows a built-in one. Comes back once a capture measures whether the
  digests are stable across homes for one build.
- `builtInTypes` as a cross-check of the captured agent list against each fleet start.

---

*Written by Claude for the Overlord programme's coordinator. Diagrams are Mermaid text; the figures are unchecked on the
rendered page.*
