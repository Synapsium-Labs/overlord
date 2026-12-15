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
built from empty, no account and a stand-in Messages API. A fourth capture recipe, `own-lists`, works from one role
word the server sends. The box composes the Overlord's launch row from its own release, renders it the way `ccd`
renders it, and adds the recipe's named switches. It proves the home empty, reads the start's `skill_listing` and
`agent_listing_delta` attachments from the capture's own transcript, and checks that the config folder took no plugin
during the run. It then sends the two lists to the server with the digest of the row it ran. The server stores them in a
new `coord.db` table keyed by build and profile digest, but only when that digest equals its own. The sandbox check
reads that table in place of the constant, so a new build gets its lists with no ccrc release, and a build with no
capture still reads `unmeasured`. **Check two things:** the provenance rule in section 2 (decision D1), and the one open
edge, account-gated bundled skills (section 6). The first live attempt after the build measures that edge without any
worker or research session.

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
> it at the start of a session launched with *P*'s row as `ccd` renders it, plus the recipe's named additions
> (section 4.2), less staging. That session ran in a home, config directory, work folder and parent-folder chain that
> the runner reported held nothing but the files it wrote itself (which name no skill, agent, plugin or marketplace),
> both before the launch and, for the config folder, after the exit. There was no managed settings file on the machine
> and no account signed in.

Each clause is checkable by the runner before or after the launch, and none rests on trusting the build's own words. The
rule is strictly stronger than "under the same setting sources the Overlord uses": with every source empty, the setting
sources cannot add a name, and the profile's own flags are applied anyway so the build lists what it lists under the
profile. A name the profile itself supplies (the reader type from `--agents`, a staged skill) is subtracted by the server,
never stored as the build's.

"As `ccd` renders it" has a precise meaning. The settings are merged into one `--settings` value in `ccd`'s order. The
environment words are the row's `env` plus the auto-memory switch `ccd` derives from `autoMemory`. The flag words are
the row's `flags`, with the `--agents` value quoted. Section 4.2 lists every way the capture's launch differs from a fleet
launch of the same row, and why none of them can add a name.

## 3. The capture home today

This section answers brief question 2: what the test box home holds when a capture runs, and what would make it provably
empty.

| Place | What a capture puts there today | Who writes it | Can it supply a skill or agent name? |
|---|---|---|---|
| `HOME` | Nothing: a fresh `<capture>/home` | `captureRunner.ts`, `mkdirSync` per capture | No, it is empty (not asserted) |
| `CLAUDE_CONFIG_DIR` | `settings.json` (permission mode, every hook event and the status line pointed at ccrc's recorder) and `.claude.json` (onboarding done, the work folder trusted) | `capture.ts#captureSettings`, `capture.ts#captureClaudeJson` | No: neither names a skill, agent, plugin or marketplace |
| Work folder | One empty `sub` folder | `captureRunner.ts` | No `.claude` folder, no `CLAUDE.md` |
| Parent folders of the work folder | Whatever the box holds above the capture root | The box's install | Not checked today |
| Environment | Built from empty (`capture.ts#captureEnv`): `PATH`, `LANG`, `TERM`, `HOME`, `CLAUDE_CONFIG_DIR`, tmux and temp folders, the stand-in's address and a placeholder token, `DISABLE_AUTOUPDATER`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, the recording path | `capture.ts#captureEnv` | Not by itself, but the environment does not close every path. With these two switches set, the build still tries the official marketplace's auto-install and falls back to GitHub (measured by hand on the rig, `docs/superpowers/programs/overlord/w317-guards.md`, "Harness facts"). The box's egress allows GitHub on 443. Section 4.2 closes this path |
| Account | None: `ANTHROPIC_AUTH_TOKEN` is a placeholder no service accepts; the model is the loopback stand-in (`captureStub.ts`) | ccrc | No account, so no account features |
| Managed settings | Not checked today. On Linux, Claude Code reads `/etc/claude-code/managed-settings.json` and the folder `/etc/claude-code/managed-settings.d/` (the paths `ccd/history/sweep.mjs#MANAGED_SETTINGS` reads; the lossless history design's RC14) | The box's operating system | Could enable plugins or marketplaces if present |

Sourced from `agent/src/testbox/capture.ts`, `agent/src/testbox/captureRunner.ts#capturePaneCommand` and the runner's
`run`, read 2026-12-14. Each capture gets a new `<root>/captures/<captureId>/`, removed in the run's `finally` and swept at
service start, so nothing persists between captures except the build file itself (copied from the fleet and hashed at both
ends). No file is copied from any fleet account home, and the box's write guard refuses the fleet accounts' config folders.

**What makes it provable.** The home is empty by construction today, but nothing asserts it. The test box is Linux (its
install preflight requires the fleet host's distribution, systemd's `NFTSet=` and nftables: the test box connect design,
2026-11-07), so the Linux paths and `/proc` apply. The `own-lists` recipe adds checks that fail the recipe closed (no
lists sent) unless all of these hold:

1. `HOME` holds nothing, and before the launch the config folder holds exactly `.claude.json`, the one file the recipe
   writes there (section 4.2);
2. the work folder holds only what the runner made, and no folder from the work folder up to the root holds a `.claude`
   folder or a `CLAUDE.md` (so no project or parent source exists);
3. neither managed settings path above exists on the box (asserting the whole `/etc/claude-code` folder absent is an
   optional, cheaper unit);
4. once the build has started, its process environment (read from `/proc/<pid>/environ`) equals the rendered list of
   section 4.2 plus tmux's named markers (`TMUX`, `TMUX_PANE`, and the `TERM` and `SHELL` tmux sets). Its command line
   (`/proc/<pid>/cmdline`) equals the composed argv word for word;
5. after the exit, the config folder holds no `plugins/`, `skills/` or `agents/` entry. The build writes its own state
   there (its transcript under `projects/`, among others), so the audit names those three entries rather than requiring
   the folder unchanged.

Checks 1 to 3 run before the launch, 4 just after it, and 5 after the exit. Their answers travel in the result as an
evidence list, so the server stores lists only from a run that reported itself clean.

**A stated limit: the server checks shape only.** The server cannot measure the box's own home. It checks that the
evidence list is complete for the current recipe version, that each check answered clean, and the `plugin-name` rule,
and then trusts the box's report. Every other recipe trusts the box the same way: identity on the fleet is attribution,
not authentication.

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
| `skill_listing` | `content`, `digests`, `isInitial`, `names`, `skillCount`, `type` | **No.** `digests` is a parallel list of 16-hex values whose input is not measured. A plugin's name carries a `plugin:` prefix: M8's control measured it once (`rig-plugin:w0-plugin-cmd`, load-path.md). That is one observation of a convention, not a guarantee |
| `agent_listing_delta` | `addedLines`, `addedTypes`, `builtInPluginTypes`, `builtInTypes`, `isInitial`, `removedTypes`, `showConcurrencyNote`, `type` | **Partly.** `builtInTypes` is the build's own marking of its built-in agent types (`Explore`, `general-purpose`, `Plan` in the rig, load-path.md M5); skills have nothing like it |

The hook payloads carry no lists (a `SubagentStart` payload names one `agent_type`). The committed full payloads carry
no list field (`server/test/fixtures/delegation/2.1.319/agent-iso-bg.json`,
`server/test/fixtures/approvals/captures/2.1.302/permission-main.json`). The status file carries none either. That half
rests on its readers' field list, since no full sample of it is committed.
So provenance cannot come per name from a fleet start's own report: skills have no source field at all, and an agent
type's `builtInTypes` marking is the build's word about itself inside an account's session, the inventory review 3325 F4
ruled out. The capture is where provenance comes from, because there the home itself is proved empty (D1).

The capture's own transcript holds the same two attachments. The runner today reads only its hook recording
(`recording.jsonl`) and never the transcript. The transcript lies inside the capture's own config folder, at
`<config>/projects/<munged work folder>/<session id>.jsonl` (the layout `ccd/ccd#_transcript_path` reads on the fleet),
and can be read before the folder is removed.

### 4.2 The `own-lists` recipe

```mermaid
flowchart TD
  A["Server lane: a trusted build with no own-lists<br/>row for the Overlord's current digest"] --> B["Submit: build, recipe own-lists,<br/>role word overlord (nothing else)"]
  B --> C{"Box: home, config, work,<br/>parents and managed paths clean?"}
  C -- "no" --> R["Result: refused, word unclean,<br/>evidence list; no names sent"]
  C -- "yes" --> K["Box composes the row from its own release,<br/>renders it as ccd does, adds the recipe's switches"]
  K --> D["Launch the build in the capture pane;<br/>check its argv and environment in /proc"]
  D --> E["Type one prompt; wait for the stand-in's<br/>first main-thread request"]
  E --> F["Type /exit; wait for the build to be gone;<br/>audit the config folder; read the transcript"]
  F --> G{"Any plugin-prefixed skill or<br/>builtInPluginTypes entry?"}
  G -- "yes" --> P["Result: refused, word plugin-name"]
  G -- "no" --> H["Result: skills, agents, builtInTypes, the digest<br/>of the row it ran, recipe version, evidence"]
  H --> S["Server: digest equals its own launchDigestOf?<br/>evidence complete? subtract the profile's names, store"]
  D -- "argv or environment differs" --> R
  F -- "a plugins, skills or agents entry" --> R
  R --> S2["Server: store the refusal; check reads unmeasured"]
  P --> S2
```
*Figure 1. One own-lists capture, from the lane's job to the stored row. Every refusal stores no names, and so does a
digest that differs from the server's, so the check keeps reading `unmeasured` for that build.*

- **What the server sends: one role word (ruled, call 5601).** The submit carries the build, the recipe `own-lists`
  and the role word `overlord`, and nothing else: no flag, setting or environment value crosses the wire. The box
  composes the row for that role from `shared/fleetRoles.ts` at its own release. It hashes the row exactly as
  `server/src/continuity/launchProfile.ts#launchDigestOf` does (the sha256 of the sorted row's JSON and a newline) and
  echoes that digest in the result. The server stores the result only when the digest equals its own
  `launchDigestOf('overlord')`. So a box on another release than the server reads `unmeasured` until a rollout puts
  them on the same release. That is the fail-closed direction, and the lane captures again on its next pass.
- **The row's composer moves to `shared/`.** `launchRowOf` is pure, but it lives in a server file that imports
  `node:crypto`, and the agent's tsconfig takes only `agent/src` and `shared/`. Wave 1 moves the row composer (and its
  helpers) to a new pure `shared/launchRow.ts` file, characterization tests first. `launchDigestOf` stays on the server,
  and the box hashes the same bytes with its own sha256. These are two digest functions, legitimately different
  because they run on another host. A parity case requires equal digests for every surfaced role, and any drift reads
  `unmeasured`, never `listed`.
- **The op's boundary holds.** Today the `testbox-capture` op's build "is used only inside the one `capture.submit`
  frame and reaches no spawn and no path" (`agent/src/server.ts#handleReq`, `agent/CLAUDE.md`). The role word is a
  closed vocabulary, checked in `validateReq` against the roles that have a surface, like the build is checked with
  `isClaudeVersion`. It picks a row from the box's own table, and no value the server sends reaches the build's argv or
  environment. So the fleet agent still spawns nothing new, and the box spawns only what its own release composes.
  `agent/CLAUDE.md` gains one sentence naming the new field.
- **The launch: one `--settings` value, in `ccd`'s merge order.** The box renders the row the way `ccd/ccd`'s
  `PROFILE_ROW_JQ` does, as follows:
  - The settings are the row's `settings`, then its `surfaceSettings` (permissions' deny list), merged into one
    `--settings` value. The recorder's hooks and status line replace the surface's hook and status line commands, and
    ride the same value (those commands name ccrc's files, which the box does not hold).
  - The environment words are the row's `env` plus `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` (the Overlord row is
    `autoMemory: 'off'`).
  - The flag words are the row's `flags`, as words of their own.

  The config folder then holds `.claude.json` only: the recipe no longer writes `<config>/settings.json`. That file is
  the user source, and `--setting-sources project` excludes it, so recorder hooks placed there would not run. Skill
  staging and the constitution are not placed. The profile's own names are subtracted on the server anyway, and placing
  them would add a project source.
- **The argv field and its word grammar.** Today the pane command is exactly two words, `/usr/bin/env` and the build
  (`agent/src/testbox/captureRunner.ts#capturePaneCommand`). `CaptureLaunchSpec` has no argv, and both rest on a
  deliberate grammar (reviews 3687 F1 and 3765 F5). The spec gains an `argv` field: the words after the build, checked
  one by one.
  - A flag word keeps `PROFILE_ROW_JQ`'s shape (`[A-Za-z0-9,._-]+`).
  - The `--agents` and `--settings` values are JSON, refused if they carry a quote that would break `ccd`'s single
    quoting or any control character.
  - Any word ending `;` is refused, since tmux reads that as a command separator.
  - The build's start is still `/usr/bin/env`, the build, then the argv words, with no shell.

  After the start, check 4 reads the build's `/proc/<pid>/cmdline` and requires it to equal the composed argv. This
  changes existing pins: the two-word pane shape in the capture runner's suite (`agent/test/testbox-capture-runner.test.ts`),
  `capturePaneCommand`'s return type, and every launcher fake that builds a `CaptureLaunchSpec`.
- **The recipe's named additions (ruled, call 5600, for the marketplace switch).** These are the environment words
  added on top of the rendered row:
  - `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL=1`, which stops the auto-install and its GitHub fallback
    (`w317-guards.md`). The research body's row sets it, and the Overlord row does not.
  - `DISABLE_AUTOUPDATER=1` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`.
  - `ANTHROPIC_BASE_URL` (the loopback stand-in) and `ANTHROPIC_AUTH_TOKEN` (the placeholder).
  - `CCRC_CAPTURE_RECORDING`.
  - The fixed words of `captureEnv`: `PATH`, `LANG`, `TERM`, `HOME`, `CLAUDE_CONFIG_DIR`, `TMUX_TMPDIR` and `TMPDIR`.

  The recipe's `version` is a fingerprint of the recipe's own inputs: the clean-check list, these additions and the
  argv rule. That is the same idea as `shared/deliveryCapture.ts#deliveryRecipeVersionOf`, so a change to any of them
  captures again.
- **Every difference from a fleet launch of the same row, and why none can add a name.**

  | Difference | Fleet launch | Capture | Why it cannot add a name |
  |---|---|---|---|
  | Account | The account wrapper (`$WRAPPER_DIR/<wrapper>`), its config folder and credential | None; a placeholder token | No account means no account features, plugins or skills; it can only remove names (section 6) |
  | The two capture switches | Unset | `DISABLE_AUTOUPDATER`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` | They stop the self-update and nonessential network traffic. Neither is a source of names; the second may hide gated skills (section 6), which fails closed |
  | The marketplace switch | Unset on the Overlord row | Set | It stops an install; it can only keep a name out |
  | The auto-memory switch | `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, from `autoMemory` | The same, rendered alike | Equal |
  | Fleet pins | `FLEET_SPAWN_PINS` merged into `--settings` first | Absent | Usage-limit, inbound and idle-compaction behaviour only |
  | Compaction | `compactionSettings` and `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, only while continuity is live | Absent | Compaction timing only |
  | Permissions | `--dangerously-skip-permissions` | The recipe's permission setting | Permission mode lists nothing |
  | Hooks and status line | ccrc's hook and status line | The recorder's | A hook runs a command; it lists no skill or agent |
  | Launch words | `--session-id`, `COLORTERM`, `CCRC_LAUNCH_PROFILE`, `CCRC_LAUNCH_RC` | Absent | Identity and terminal words |
  | tmux's markers | `TMUX`, `TMUX_PANE`, `TERM`, `SHELL` | The same names, on a private tmux server | Terminal words |
  | Staging | Staged skills and the constitution in the work folder | Not placed | The profile's own names, subtracted on the server anyway |
  | The renderer | `ccd/ccd`'s `PROFILE_ROW_JQ` | The box's TypeScript renderer | Legitimately different: another host, and the box has no `ccd`. A parity case in wave 1 runs both over every surfaced row and requires equal settings, environment and flag words |

- **The drive.** Shorter than build trust's: start, then one prompt. Wait until the stand-in has received the first
  main-thread request (the start attachments are written just before it, load-path.md M4), then type `/exit`. No tool
  call, no subagent, no compaction. The transcript lags the hooks (M4), so the read waits for the runner's `SessionEnd`
  wait and for the build's life to read `gone` before it opens the transcript.
- **The read.** A pure reader in `shared/` (`ownListsOfTranscript`, new) parses the transcript text into the two lists,
  with the same rules as `start_loads`: the newest `skill_listing`'s names and the folded agent deltas. It requires the
  main-thread request marker after the attachments, and without it answers `unmeasured`, as `start_loads`' wait state
  does. Where `skillCount` is present it may also require `skillCount == names.length`. A shape it does not know reads
  `unmeasured`, never an empty list.
- **Two parsers, legitimately different.** The fleet hook's jq reader and this TypeScript reader run on different hosts
  in different processes, and the hook cannot run TypeScript. One parity suite runs both over the same start-loads
  fixtures and requires equal answers, so they cannot drift.
- **The plugin edge, a second layer.** The marketplace switch and the post-exit audit (check 5) are the first layer. A
  `plugin:`-prefixed skill or a non-empty `builtInPluginTypes` in a home that passed both can only be a plugin the
  build ships itself. The recipe refuses it (`plugin-name`) rather than store it, so a ruling decides whether such a
  name may ever be an own name (section 5).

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

- **The table.** `claude_build_own_lists`, a migration of its own: `build`, `digest` (the profile digest the capture ran,
  `launchDigestOf(role)`, the sha256 of `launchRowOf`'s row),
  `role`, `version` (the recipe's version), `word` (`listed`, `unclean`, `plugin-name`, `unmeasured`), `skills` and
  `agents` (JSON lists, the profile's names already subtracted), `builtInTypes`, `evidence`, `at`, `attempts`,
  `lastAttemptAt`, `notSent`. It never touches `claude_builds`, `claude_build_deliveries` or `claude_build_frames`.
- **The one writer.** `server/src/coord/claudeBuildOwnListsStore.ts` (new), in the frames store's idiom: synchronous,
  `CoordStore` keeps one-line delegates, and the capture lane is their only caller.
- **The job.** A new pass in `BuildCaptureLane`, after build trust and before delivery and frames (the Overlord waits on
  it). Its decider, `nextOwnListsJob`, is pure and lives in a new L1 file, `shared/ownListsLane.ts`, beside
  `shared/framesLane.ts` (whose `nextFramesJob` it mirrors). The L4 lane file only acts on its answer. The lane passes
  in the current profile digests, since `launchDigestOf` uses `node:crypto` and cannot live in a `shared/*.ts` file.
  The decider works only on builds that passed build trust, newest first, as delivery's `newestTrustedBuild` does: a
  build with no trust verdict is never captured. It picks a build whose row for the Overlord's current digest is
  missing, or refused with a retry due. A release that changes the profile changes its digest, so the lane captures
  again by itself.
- **Only the Overlord's row.** The research body is a sandbox role too (`shared/overlord-sandbox.ts`), but only the
  Overlord has a reader, and every production caller passes `'overlord'`. So the lane captures the Overlord's row only.
  A research-body row is added when something reads it, through the same table.
- **The one reader.** `claudeBuildOwnLists` answers `ClaudeCodeOwnLists` for one digest, built only from `listed` rows of
  the current recipe version. A new helper, `overlordExpectedSurface`, reads it and calls
  `expectedSurfaceOf('overlord', lists)`. The three callers that build the expected surface today (`server/src/server.ts`'s
  settle wiring, `server/src/coord/overlordLadderRead.ts`, `server/src/continuity/generationsLane.ts`) go through it.
  `sandboxCheck.ts` is pure, so the helper cannot live there. It is an L3 reader in a file of its own, taking
  `Pick<CoordStore, 'claudeBuildOwnLists'>` and the settle wiring's optional override (`deps.overlordSandbox.ownLists`).
  The callers' narrower ports (in `generationsLane.ts` and `server/src/continuity/routes.ts`) widen to carry that
  pick.
- **The constant goes.** `CLAUDE_CODE_OWN_LISTS` is deleted, so the table is the fact's one owner and no release-time
  list can disagree with it. `expectedSurfaceOf` keeps its `ownLists` parameter, now required, and tests keep passing their
  isolated fixture lists through it and through `deps.overlordSandbox.ownLists`. Making it required breaks the calls in
  the researcher-surface, renewal-holds, sandbox-check and sandbox-ladder-input suites and in `server/test/sim/sandboxSets.ts`.
  It also breaks the `own ?? fixture` mocks in the sandbox-ladder-input and constitution-predecessor suites. Wave 3
  updates them all, along with the stale comments in `server/src/deps.ts` and `server/src/continuity/routes.ts`.
- **Fail closed.** A build with no row, a row of another digest, a refused row, an older recipe version or an unreadable
  table all leave the build out of the map, so `listed` reads `unmeasured` exactly as today. The `sandboxVerdict` decider
  does not change.
- **A refusal that never clears.** An `unclean` from a managed settings file, or a box on an older release, is retried
  every `BUILD_CAPTURE_RETRY_MS` (one hour, `shared/claudeBuildTrust.ts`) with no ceiling, item or push. The verdict's
  detail does not say why. The delivery and frames passes have the same shape, and the failure shows at the operator's
  next Start. Wave 2 exposes the stored word additively on the builds read (`GET /api/testbox/builds`). An operator view
  of it and any give-up item are a follow-up (Later).
- **The wire, every change additive.** The role word and the recipe touch these files:
  - the agent op's admitted fields and recipes (`agent/src/server.ts#validateReq`, which today admits `build`, `recipe`
    and `part` and only the recipes `delivery` and `frames`);
  - `TestboxCaptureReq` and its reply reader `readTestboxCaptureReply` (`shared/agent-protocol.ts`);
  - `readCaptureSubmit` (`shared/testbox.ts`) and `CaptureSubmit` (`shared/claudeBuildCapture.ts`);
  - the frame builder, `callBoxCapture`, and the op `captureTestbox` (`agent/src/testboxOp.ts`);
  - the port signatures (the `testboxCapture` member of `FleetIO` in `server/src/io.ts`, its local arm, and the
    remote arm in `server/src/remote/io.ts`);
  - the per-recipe `not-taken` mapping in `server/src/remote/io.ts`;
  - the capture desk's runner seam and its recipe gate (`agent/src/testbox/captureDesk.ts`).

  An older agent answers the new recipe `bad-request`. Without an own-lists arm that would read `unanswered` and count
  as an attempt every hour, so the remote arm maps it to `not-taken` with its own detail, beside the delivery and frames
  details, and counts no attempt. An older box behind a newer agent answers whatever its desk answers for an unknown
  recipe (not read here). Wave 1 pins that answer and maps it to `not-taken` too.

### 4.4 The fleet start, unchanged

The hook, the start loads door and the stored report do not change. A fleet start still reports names only, and the
check compares them against the captured lists. A name the Overlord's start lists that the capture did not is `failed`
with `fromAccount`, as today.

## 5. The plugin and account edge

This section answers brief question 5.

**The brief's premise, corrected:** the Overlord's profile pins `--setting-sources project`, not `project,local`
(`shared/fleetRoles.ts`, `settingSources: ['project']` on the Overlord's surface and the research body's). The Kit live
compose in `ccd/ccd` (`_kit_live_compose`) adds `project,local` only for a row that names no `--setting-sources` of its
own. The Overlord's row names `project`, so it keeps `project`.

| Source | Under the profile, measured? | In a clean capture | What the design does |
|---|---|---|---|
| An account's enabled plugin (user settings) | Measured not loaded: no skill, command, agent or hook of it, on 2.1.323 and 2.1.325 (load-path.md M8) | Absent: no user settings name a plugin | Nothing to list. A later build that loads one shows its prefixed name in the Overlord's start, and the check fails it |
| An account's own skill (`skills` in the config folder) | Measured not listed (M1) | Absent | Same |
| An installed but not enabled marketplace | Not measured | Could be installed during the start by the official marketplace's auto-install, which the box's egress allows (section 3). The recipe sets `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL`, and the post-exit audit reads any `plugins/` entry `unclean` | Closed by the switch; anything that lands anyway refuses the run |
| A Kit package (`--plugin-dir`) | Not loaded today: the Overlord's kit launch is shadow by default (row `kit-launch-overlord`); a Live flip also needs the fleet `ccd`'s kit capabilities | Absent: the capture runs kit-free | Out of scope. A kit-live Overlord would list the package's skills, which are neither the profile's nor the build's. The check would read them `failed`, and the sandbox check models no kit at all |
| A plugin the build ships | Not measured; `builtInPluginTypes` was empty in the rig | Would show prefixed or in `builtInPluginTypes` | Refused by the recipe (`plugin-name`); a ruling may later list it in the profile, never in the own lists |
| Managed settings on the machine | Not measured on the fleet | Asserted absent on the box (section 3) | The box refuses to capture if present |

## 6. The open edge: account-gated bundled skills

This section names the one thing the capture cannot see, and how it is measured without any worker or research session.

Load-path.md M5 records that a live session on 2.1.325 listed bundled skills that the no-account rig did not (`schedule`
and three `artifact-*` skills). Two candidate causes cannot be told apart from the checkout. One is an account's
features, which appear to gate them. The other is the nonessential-traffic switch, which the capture sets and a fleet
start does not. (The rig used a billed key, M6, while the capture uses a placeholder token.) A capture runs with no
account and with that switch, so it is expected to list the base set only. That is a prediction, not a measurement. A
shorter list fails closed. If an Overlord start on a real account lists such a name, its `skills` property reads
`failed` naming it, and the attempt ends `overlord-sandbox-unmet` with the account held.

**How it is measured.** No worker or research session runs a build for it. Once wave 3 (section 8) lands, the operator's
next Start of the Overlord is the measurement: its verdict detail names every extra name. Until then nothing is decided.
Because M5 already saw extra names, that first Start will very likely hold the account's lane. Clearing the hold is the
operator's act, and a Try again could hold the next account the same way. If extras appear, there are three ways on, for
the operator:

| Way | What it takes | Meets D1? |
|---|---|---|
| A. An account-backed own-lists capture on the test box | A real account signed in on the box, egress and model spend; the capture spec ruled both out ("no new egress and no model spend") | Partly: the names still come from a clean home, but which features an account has is that account's |
| B. The profile turns the gated skills off | A setting Claude Code documents for this, if one exists (not read here). If the traffic switch turns out to be the cause, the Overlord row setting it is this way | Yes: nothing extra is listed |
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
  W1["Wave 1, box side:<br/>row composer to shared, renderer,<br/>role word, clean checks, reader, parity"] --> W2["Wave 2, server side:<br/>table, store, L1 decider,<br/>lane pass, builds read"]
  W2 --> W3["Wave 3, reader switch:<br/>one helper, constant deleted"]
  W3 --> M{"Operator starts the Overlord:<br/>extra skills named?"}
  M -- "no" --> Done["Overlord can go live"]
  M -- "yes" --> W4["Wave 4 (if ruled):<br/>way A or B"]
```
*Figure 3. The waves in order. Waves 1 and 2 can merge into one if the coordinator prefers fewer, larger PRs.*

| Wave | Files | Suites | Operator? |
|---|---|---|---|
| 1. Box side | `shared/claudeBuildCapture.ts` (the recipe word, `CaptureSubmit`), `shared/launchRow.ts` (new: the pure row composer, moved from `launchProfile.ts`), `shared/ownListsResult.ts` (new: result, words, version, reader), `shared/ownListsTranscript.ts` (new: pure transcript reader), `shared/agent-protocol.ts` and `shared/testbox.ts` (the role word and recipe on the request, the submit and their readers), `agent/src/server.ts` (`validateReq`), `agent/src/testboxOp.ts` (the frame builder), `agent/src/testbox/captureDesk.ts`, `capture.ts` and `captureRunner.ts` (the renderer, the argv field and its grammar, the clean checks before, during and after, the drive, the read), `agent/CLAUDE.md` (one sentence) | Characterization tests of `launchRowOf` before the move; agent capture suites with a fake launcher and transcript fixtures (the two-word pane pins change); a parity suite of the transcript readers (jq against TypeScript over `server/test/fixtures/start-loads/`); a parity case of the renderer against `PROFILE_ROW_JQ` over every surfaced row, and of the box's digest against `launchDigestOf` | No |
| 2. Server side | `server/src/coord/schema.ts` (migration), `server/src/coord/claudeBuildOwnListsStore.ts` (new), `server/src/coord/store.ts` (delegates), `server/src/coord/ports.ts` (the lane's port), `shared/ownListsLane.ts` (new, L1: `nextOwnListsJob`), `server/src/buildCaptureLane.ts` (the pass, passing in the current digests), `server/src/testboxCapture.ts` (the recipe's mapping), `server/src/io.ts` and `server/src/remote/io.ts` (the port signatures and the `not-taken` arm), the builds read route (the stored word, additive) | Store, lane and decider suites; `single-definition` (one writer, and the `HANDLE_HOLDERS` list in its core vocabulary area); the migration-number suites (`coord-db`, `limit-samples-store` and its hand-dropped-table emulation, `run-close-switch`) | No |
| 3. Reader switch | `shared/overlord-sandbox.ts` (constant deleted), `server/src/continuity/sandboxCheck.ts` (`ownLists` required), the new L3 helper, the three callers and the ports they hold, `server/src/deps.ts` (comment) | `sandbox-check`, `sandbox-ladder-input`, `researcher-surface`, `continuity-renewal-holds`, `overlord-constitution-predecessor`, `server/test/sim/sandboxSets.ts`, the decider cases (`sandboxCases`), a guard that no second own-lists source exists | No |
| 4. Gated skills (if needed) | Depends on the way ruled | Depends | Yes: way A is a credential, egress and spend on the test box |

The capture itself needs nothing from the operator. It runs as ccrc's act whenever the test box answers, and the test
box follows the fleet's release (managed node design), so it gains the recipe with the release that carries it.

**Rollout order.** The first capture needs wave 1 on the fleet node (and so on the test box) and wave 2 on the server.
A stored row matters only once wave 3 is on the server, and the server stores a row only when the box's digest equals
its own, so the two must be on the same release for the Overlord's row. The operator's acts are the Start of the
Overlord after wave 3 (or its Try again), and a ruling only if section 6 shows extras. No wave edits `ccd/ccd`.

## 9. Testing and proof

This section says how each wave proves itself.

- Wave 1: a capture over a fixture home planted with one extra file in each checked place refuses `unclean`, one case
  per place, including a `plugins/` entry that appears in the config folder during the run. An argv word ending `;`
  and a JSON value with a quote are refused. A build whose command line or environment differs from the composed one
  refuses. The transcript reader answers `unmeasured` for an unknown shape and without the request marker. Each parity
  suite reds when either side's rule is mutated.
- Wave 2: the lane stores nothing for a refused, unclean, plugin-named or other-version result, nor for a digest other
  than the server's. A profile digest change queues a new job. An older agent's `bad-request` reads `not-taken` with no
  attempt counted. A red case when the lane writes outside the store.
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
| `overlord-setting-sources-is-project` | The Overlord runs with `--setting-sources project,local` | Its profile pins `project` only (`shared/fleetRoles.ts`, both surfaced roles). The Kit live compose adds `project,local` only for a row that names no setting sources of its own, so the Overlord keeps `project`. Section 5 uses the real value |
| `no-per-name-source-in-the-listing` | Provenance might come per name from the start report | `skill_listing` carries no per-name source; `agent_listing_delta` marks built-in agent types only inside an account's session, which review 3325 F4 ruled out (section 4.1) |
| `capture-home-empty-but-unasserted` | The capture home is set up by ccrc | Empty by construction, but nothing asserts it, parents and managed settings go unchecked, and no `--setting-sources` is passed. The recipe adds the check and fails closed (section 3) |
| `gated-bundled-skills-unmeasurable-on-the-box` | (not asked) | A capture has no account, so it cannot list account-gated bundled skills. The first Start after wave 3 measures it, fail closed (section 6) |
| `own-lists-keyed-by-digest-too` | The table is keyed by build | Keyed by build and profile digest, so a profile change captures again by itself (section 4.3) |
| `task-note-folded-into-spec` | A task note under the programme folder | Folded into this section, because the judge's rule for a new spec's pull request allows the spec alone |
| `own-lists-box-composes-launch` | (the first draft) The server composes the launch's flags, settings and environment and sends them to the box | Ruled (call 5601): the server sends one role word only. The box composes the row from `shared/fleetRoles.ts` at its own release, renders it as `ccd` does, and echoes the row's digest. The server stores a result only when that digest equals its own `launchDigestOf`, so a box on another release reads `unmeasured` until rollout converges. The op's boundary holds, and every wire change is additive (sections 4.2 and 4.3) |
| `own-lists-marketplace-switch-and-audit` | (the first draft) The environment cannot supply a name, and an installed marketplace is absent | Ruled (call 5600): with the capture's two switches set, the build still tries the official marketplace's auto-install, and the box's egress allows its GitHub fallback. The recipe sets `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL` as a named addition and audits the config folder after the exit. The `plugin-name` refusal stays as a second layer. Whether the Overlord row sets the same switch is in Later (sections 3, 4.2 and 5) |

For the ledger's row `own-lists-list-no-build`: the "queued capture inventory" it names is this design, and it also
answers review 3346 F7 (a new build needs no ccrc release).

## Where things stand

### Agreed

- The brief's lead: the test box capture is where built-in provenance comes from (brief, wave 380).

### Waiting on you

- **D1, the provenance rule** (section 2): the capture's launch is the Overlord's row as `ccd` renders it, plus the
  recipe's named additions, less staging. The home is reported clean before the launch, and the config folder after
  the exit. Approve it, or say what it should also exclude. Section 4.2's table lists every difference from a fleet
  launch.
- **The waves** (section 8): two to four, and whether waves 1 and 2 merge.
- **The plugin edge** (section 5): a plugin the build ships is refused, not listed, until a ruling. Confirm.

Two rulings are already recorded (section 11): the server sends a role word only (call 5601), and the recipe sets the
marketplace switch and audits the config folder (call 5600).

### Later

- Account-gated bundled skills (section 6): measured by the first Start after wave 3; ways A to C come back only if
  extras appear.
- Skill and agent digests: comparing `skill_listing.digests` and each agent's description hash between the capture and
  the fleet start would catch an account name that shadows a built-in one. Comes back once a capture measures whether the
  digests are stable across homes for one build.
- `builtInTypes` as a cross-check of the captured agent list against each fleet start.
- The Overlord row sets `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL` too, as the research body's does. That is
  not in this design's waves: it changes the profile's digest and the fleet launch, not the capture.
- An operator view of the stored own-lists word, and a give-up item for a refusal that never clears (section 4.3).
- A research-body own-lists row, once something reads it (section 4.3).
- A kit-live Overlord: the sandbox check models no Kit package (section 5).

---

*Written by Claude for the Overlord programme's coordinator. Diagrams are Mermaid text; the figures are unchecked on the
rendered page.*
