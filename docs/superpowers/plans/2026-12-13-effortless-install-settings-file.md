# One settings file: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement your wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** Every setting a person can change, as one JSON document: export it, paste one back, check it, and apply each
change through its owner's own door. Box files, the Overlord's proposals and the installer's `--settings <file>` use the
same catalogue and the same planner.

**Architecture:** One L0 catalogue (`shared/settingsCatalogue.ts`) names every key, its door, its check, its default and
its class, and derives the rest from the switchboard and the box table. One L1 planner on the server turns a pasted
document into plan lines. An L2 port, `SettingWriter`, is declared by the planner. Each owning context fills it from its
own door: a door that already has a pure decider keeps it, and the writer reuses it; a door that decides inline is
lifted into a pure L1 validator and an L4 act. The route, Check and Apply share both. The file never becomes a store
(spec D1): nothing reads it to run.

**Tech stack:** TypeScript (shared, server, agent, PWA), bash 4.4+ for `ccd/ccrc` and the session hook, bash 3.2 for
`install.sh`, vitest, the existing agent link.

**Spec:** `docs/superpowers/specs/2026-12-08-settings-file-design.md` (approved 2026-12-09, D1 to D8). Its D7 is superseded:
the operator ruled on 2026-12-13 that this programme builds it (item 1075, goals modification 219). Programme ledger:
`docs/superpowers/programs/effortless-install.md`. Task note for this plan: `docs/superpowers/programs/effortless-install/settings-plan.md`.
Measured against `main` at `30405740d7`. Revised after review 5926 (fix round 1).

## In short

- **Nine build waves, S1 to S9, plus D2 for the defaults rest** (section 2). The spec's five become nine:
  - Its second wave is three waves (S2, S3, S4). Some of the doors Apply needs already have a pure decider, which the
    writer reuses; nine decide inline in their route handler and are lifted first, under characterization tests (G3).
    Every door's act is still inline, and each is extracted behind those tests.
  - Its third wave is two (S5, S6). A new operator-only verb needs the guard sweep, which last time took a follow-up of
    its own.
  - Its fourth wave is two (S7, S8). Only S8, the act kinds and the Overlord's settings doors, needs the `overlord`
    programme's agreement.
- **S1 and S5 start together.** S1 builds the catalogue, the document and Export, and writes nothing. S5 builds `ccrc
  settings set` and its guards in bash and the hook. They share no file but CLAUDE.md, in other paragraphs.
- **The writer table grows one context per wave, and the catalogue does not change for it.** A key is writable or not in
  the catalogue. Whether Apply writes it today depends only on whether its writer is registered. Until then, its plan
  line says "Do it there" and names its Settings card, so every wave ships working software.
- **S8 needs the `overlord` programme's coordinator's agreement before dispatch** (section 6). That coordinator has
  already ruled on its four open questions (call 5428), each on the narrow reading, and S8 is written to those rulings.
- **S9 waits for #4861** (wave 13, `install.sh`) and for S6's `settings apply --box-only`.
- **`defaults-1` is met by #4522** (wave 6). S1's census adds "every catalogue entry has a defined default", which is the
  part of the ruling this programme's document owns. **`defaults-2` stays a wave of its own (D2), after wave 14 and
  #4861** (section 5).
- **Eight departures from the spec**, each a deviation (section "Deviations found"):
  - D-9650: the release mirror is a per-box key;
  - D-9651: the box op carries a compare-and-set, not a minted token;
  - D-9652: the console reaches `ccrc settings set` with `--from console`, not through the terminal-only entry;
  - D-9653: decision gates take `main`'s direction rule, not Table 8's examples;
  - D-9654: the test box's connection keys stay "Do it there";
  - D-9655: approvals on a single box is "Do it there";
  - D-9656: Check answers while sign-in is dark;
  - D-9657: history capture, publish to the vendor's app and an account's fast tier are left out of version 1.

## Global Constraints

- The repository is public: no private names, hosts, paths or tracker ids in code, fixtures, docs, commits or PRs.
  Fixtures use `node-1`, `node-2`, `lane-a`, `pool-a`, `project-a`.
- Secrets never enter the document, a request body, a log line, a feed row or the clipboard (spec D3). `secrets.*` is
  `{ "set": true }` or `{ "set": false }` only.
- Each setting keeps its one owner (spec D1). No wave adds a second writer of any fact, or a second copy of a door's rule.
  A writer is the owning door's own decider and act, called in-process.
- Decide in L1, act in L4 (CLAUDE.md, Rings). The planner, the direction decider and every decider make no I/O. Routes
  make no decision. The agent op is an adapter that keeps every distinction it receives. A file has one ring: a door's
  decider and its act are two files when both are new.
- `shared/*.ts` imports nothing outside `shared/`, and no `node:*` module.
- Moving a door's body is a characterization test first, green on `main`, then a move commit that changes only the test's
  imports (CLAUDE.md).
- A new guard ships with a test that goes red when the guard is removed (mutation discipline), red first.
- No new `ccd` verb. `ccrc settings set` is a ccrc verb on a box file, not a coordination write.
- Additive wire only. Do not bump `FLEET_PROTO`. A new agent op is tolerated as absent by an older agent (`unsupported`).
- Every new route joins its census in `server/test/box-token-census.test.ts`. Every new door sentence goes into CLAUDE.md's
  box-token bullet in the same PR. The census reads that sentence in both directions.
- Every new top-level `server/src` file, and every new file in a directory with no row, gets a file row in the
  architecture spec's ring-context table in the same PR (`server/test/rings/totality.test.ts`).
- Node floor `>=22.16.0`, unchanged.
- Push once per round (D-8397). Each wave is one draft PR on its own workspace branch.

## Review Focus

1. **A paste of yesterday's export after the Overlord changed one key.** Apply refuses `stale`. It lists the key that
   moved when that export's snapshot is still held. After a server restart it says what moved can no longer be listed.
   It never applies over the change. (S2: `settings-apply-stale.test.ts`.)
2. **A secret pasted into a non-secret key** (a token typed into `releaseMirror` or a project name). The browser
   refuses any string the shared masker (`shared/redact.ts`, `redactCount`) counts as a secret, naming the key and never
   the value. The server refuses it again, and its refusal echoes no value. (S1 browser check, S2 server check.)
3. **A partial paste**: a document holding only `{"version":1,"revision":"…","overlord":{"rung":"chat"}}`. It plans one
   line and leaves every other key alone. A key set to `{"reset":true}` returns to its default. A key set to `null` is
   refused `bad-value`, because `null` in an export means "unreadable". A missing account or project is left alone and
   never removed. (S2, S4.)
4. **A write that fails halfway**: the third of five lines refused by its owner at write time, for example an account
   disabled between Check and Apply. Lines 1 and 2 stay applied. Lines 4 and 5 still run. The answer shows each line's
   own outcome beside the new live document. Nothing claims an undo. (S2, S4.)
5. **A box value that moved between Check and Apply**, an operator's hand edit of `ccrc.env`. The box op refuses `moved`.
   The plan line says so and the file is unchanged. (S6, D-9651.)

---

## 1. What `main` holds, and where the spec no longer matches it

Measured on `main` at `30405740d7`, rather than taken from the spec.

| Fact | Measured |
|---|---|
| `CCRC_SETTINGS` (`ccd/ccrc`) | 105 keys (the spec said about 110). `BOX_SETTINGS_TABLE` gives each a display class: 60 `value`, 1 `origin` (`CCRC_RELEASE_BASE_URL`), 12 `is-set`, 32 `omit` (the test box's). Its TS mirror is `BOX_SETTING_TABLE` in `shared/api.ts` (its key type `BoxSettingName`, each row with a `family`), held equal by `box-settings-table.test.ts` |
| The test box's keys | `shared/testbox-admin.ts`: `TESTBOX_HOST_KEYS` (16 fleet-host keys, family `testbox`, four of them the pairing keys) and `TESTBOX_BOX_KEYS` (the 32 box-side `omit` keys). The 12 fleet-host keys are written by the `settings-fleet` sub into `~/.ccrc/testbox.env`, the box-side keys by `settings-box`, the pairing keys by Connect, Replace and Disconnect only. The ssh port and the login are fields of the `key` sub, a step-up `connect` act. `settings-fleet` refuses `key-in-ccrc-env` for a key `ccrc.env` names |
| Choice words of a box key | `BOX_SETTING_VALUE_WORDS` (`ccd/ccrc`, mirrored in `shared/api.ts`), five keys |
| The box view | `ccrc settings [--json] [--write]` records `~/.ccrc/box-settings.json` every five minutes; the server reads it in `server/src/update/boxSettingsLane.ts` (L4, a class) |
| The settings audit | No "How to ship it" step has merged. Every setting it removes is still read |
| The switchboard | `shared/switches.ts#SWITCHES`: 51 operator switches (registry markers, `coord.db` setting columns, `~/.ccrc` touch files), each with its storage, default, owning context and writer; 34 are `hand-only`. A setting-column row's `default` is a value word; a marker row's is prose (`absent: …`) |
| The Automation doors | `POST /api/coord/{stall-watch,roll-idle,plain-auto-memory,coordinator-advisor,dispatch-abandon,run-close,collect-lane,scope-sweep,delegation-adopt,lane-arm,pane-scope-stop,caps,review-cap,reclaim-pause}` (`server/src/coord/routes.ts`) and `POST /api/coord/renewal-mode` (`server/src/continuity/routes.ts`). Their acts differ: most write a store and a feed row in the handler; `lane-arm`'s feed row is inside its shared act `writeLaneArm`; `scope-sweep` and `delegation-adopt` run a ccd verb behind `ccdCan`, re-measure and answer the real state; `pane-scope-stop` runs a ccd verb, records no feed row and answers `requested` |
| Doors that already decide in L1 | `decideStallSettings`, `decideCollectLaneBody` and `decideCollectLanePost`, `decideLaneArmBody` and `decideLaneArmPost` (act `writeLaneArm`, shared by the route, the switch item and the quiz baseline door), `decideCaps`, `rungMoveVerdict`, `modelClassVerdict`, `accountSetVerdict`, `decideRowArm`, `decideRowOff` and `decideRowCeiling`, `consentDoorVerdict` (auto start), `decideDefault` (the default flow). Nine doors have none: roll idle, plain auto memory, coordinator advisor, dispatch abandon, run close, scope sweep, delegation adopt, pane scope stop, renewal mode |
| Other Settings doors | The update intent (`server/src/update/routes.ts`, body keys `scope`, `channel`, `pinnedTag`, `auto`, `notify`); accounts (`server/src/accounts/routes.ts`); the account and project pool doors (inline in `server/src/server.ts`); linking (`server/src/linking/routes.ts`); the renewal backstop (`POST /api/continuity/renewal-backstop`); the test box's remote switch (`POST /api/testbox/switch`) and its `testbox-admin` subs; the default flow (`PUT /api/flows/default`) |
| The Overlord's settings | `POST /api/overlord/{rung,model,account-set,auto-start}`, `POST` and `DELETE /api/overlord/designate`, and `POST /api/decision-model/rows/:id/{arm,off,ceiling}`. Designate and retire ask the step-up every time. The rung door decides with `rungMoveVerdict`; the authority journal's direction is `server/src/coord/overlordAuthority.ts#authorityDirection`, which reads a decision row through `server/src/coord/decisionLines.ts#decisionRowDirection`. A decision door's step-up is `decisionStepUp`: `arm` and a key put always ask, `off` and `ceiling` ask when the move widens |
| The act catalogue | `shared/overlord.ts#OVERLORD_ACT_KINDS`, pinned whole by `server/test/overlord-act-catalogue.test.ts` (its `TABLE_4`); the ceiling groups' table `TABLE_5` is in `server/test/sim/actCatalogueSets.ts`. Rung cells are `chat`, `advise` and `full`; every act is refused at `off`. Compensators are four. Every `propose-*` row, `escalate` and `raise-item` are `ADVISE_UP`. There is no `propose-dispatch-cap`. The `live-box-act` row refuses at every rung (D-8126's O1) |
| The Overlord's door table | `server/src/coord/overlordDoors.ts#OVERLORD_DOORS`: one act and one server word per row (`overlord-v1`, or `overlord-readers-v1` for the reader doors) |
| Items that carry an act | `ItemAction` (`shared/ledgers.ts`). The precedent is the switch item: one tap performs a Shadow lanes change through that door's own decision (`server/src/coord/switchItem.ts`) |
| Agent ops that run a ccrc verb | `account` (`agent/src/accountop.ts`), `models` (`agent/src/modelsop.ts`) and `testbox-admin` (`agent/src/testboxAdminOp.ts`, which already tags `--from agent`): argv from a shared builder, the absolute launcher, an explicit `{HOME, PATH, LANG}`, no terminal. Their outcomes keep `unsupported` and `lost` apart |
| Operator-only speed bumps | `_ccrc_operator_only` = `_ccrc_session_refuse` (Claude Code session, `cc-*` pane) plus a terminal on stdin. `cmd_settings` already takes `--from timer`, and its flag loop dies on any other word |
| A box's node id | `~/.ccrc/node-id`, a uuid minted once by `_inst_node_id` inside `ccrc install` (`install.sh`'s step 8). `$CCRC_NODE` is the private Node binary, not the id |
| PWA editor dependency | None. `highlight.js` only |

*Table 1. The facts this plan builds on.*

Where the spec is silent or no longer matches `main`, this plan reads it as follows. A reading that departs from the spec
is a deviation (section "Deviations found"). The rest only fill a silence.

| # | Gap | Reading |
|---|---|---|
| G1 | The spec names an `autonomous` rung | No such rung. "At every rung" means `chat`, `advise` and `full`, the rungs an act row has cells for. Every act is refused at `off` |
| G2 | Spend changes go "as `propose-dispatch-cap`, R22" | That kind does not exist. A spend change becomes a settings item through `propose-setting` (S8), as every non-narrowing change does |
| G3 | "Calls the existing door's own decision in-process" | The doors Table 1 names under "Doors that already decide in L1" have a pure decider; their writer reuses it and only the act is extracted. Nine decide inline; each is lifted into a pure L1 validator and an L4 act, behind characterization tests first. Never a second copy of a door's rule |
| G4 | `privacy.historyCapture` | Its only switch is `~/.ccrc/history-off` on the fleet box, a hand file with no door and no server reader. Left out of version 1 (D-9657), until the audit's Privacy toggle ships |
| G5 | `fleet.approvalsOnSingleBox` | The hand file `~/.ccrc/approvals-single-box` on the server box, read by `server/src/coord/approvalsign.ts`, with no door. Shown, "Do it there" (the box's terminal), widening and yours alone (D-9655) |
| G6 | `fleet.publishToVendorApp` | `~/.ccrc/remote-control` on the fleet box (ccd's `_rc_enabled`), seeded by install, with no door. The server's only remote-control reading is a session's launch record, not this file. Left out of version 1 (D-9657) |
| G7 | `accounts.<id>.fastTier` | A second-provider lane's request marker `bridge-service-tier-fast`, read by the bridge (`ccd/codexbridge/server.py`), with no door. Left out of version 1 (D-9657) |
| G8 | `fleet.releaseMirror` | Each box reads its own `CCRC_RELEASE_BASE_URL`, so the key is `boxes.<node>.releaseMirror`, shown as its origin, "Do it there" (D-9650) |
| G9 | "A token the server mints and the box re-proves" | A compare-and-set: the op carries the old value the plan read, and the box refuses `moved` when its file differs (D-9651) |
| G10 | The verb "refuses without a terminal", yet the agent op runs it | `ccrc settings set --from console` runs the session refusals (`_ccrc_session_refuse`) and skips only the terminal test. `--from` names the console as the caller, the way `ccrc update --from pwa` does (D-9652) |
| G11 | The bounded context of the document | Server `settings/**` and shared `settingsCatalogue.ts` and `settingsDoc.ts` are context K. The reason is recorded in S1: the document is a view over every context's owners and holds no rule of its own. That is the same reason `screens/settings/**` is K in the PWA |
| G12 | The editor (CodeMirror 6, "the plan measures it") | A plain `<textarea>` with the shared checker's errors by line and column, and no new dependency. Measured by what the page must do, not by CodeMirror's size: copy a document out, paste one in, and show the catalogue's problems at their line and column, which a `<textarea>` and `checkDocumentText`'s `at` give. S2's editor test pins each. Not a deviation: the spec named a likely choice and left it to the plan |
| G13 | Check while sign-in is dark | `POST /api/settings/plan` answers dark, because it changes nothing. `POST /api/settings/apply` refuses `auth-off` dark (D-9656) |
| G14 | The Overlord reads the document | Through a reader door of its own in S8 (attributed, under a read ceiling), as its other reader doors do. Never the console's `GET /api/settings` |
| G15 | Two Automation doors that are not settings | `review-cap` lifts the cap for one run: the live state of one object (spec Table 5), so it is a named exclusion. `reclaim-pause` is a stop, so it is `stops.reclaimPaused`, read only. Neither is an S3 writer |
| G16 | Table 8's decision-gate examples | `main`'s `decisionRowDirection` governs: arming a gate narrows what passes, and a gate back to `shadow` or `off` widens. A decision line's step-up is its door's own rule (`decisionStepUp`), never derived from direction alone (D-9653) |
| G17 | The test box's keys in the document | The 12 fleet-host keys, the four pairing keys, the ssh port, the login and the 32 box-side keys are shown read-only, each with its value or `{set}` as today, and "Do it there" on the Test box card (D-9654) |
| G18 | Which box entry a settings file's box keys are for (S9) | After install, the entry keyed by this box's node id (`~/.ccrc/node-id`) wins. Before install, or when no entry carries that id, the single entry whose `role` equals the install's role. Zero or several matches refuse, naming the entries, and the person passes `--box <key>`. Fills a silence |
| G19 | The Overlord's critical list (spec §5, "anything on the critical list") | No such list exists in code yet: the Overlord design's §7.5.1 (C81) puts it in `shared/overlord.ts` as `OVERLORD_CRITICAL`, shipping with the autonomy rung (R23). Until it ships, every entry of a kind C81 counts critical is yours alone in the catalogue: every dispatch cap and workers cap change and every spend entry (O2), secrets and access, accounts, and anything irreversible. A census arm lists them (call 5428). Fills a silence |
| G20 | Table 8's "a one-tap proposal at every rung" | Read as R22 reads the dispatch cap: at any rung where the Overlord acts, `advise` and `full`, it never does more than propose. `propose-setting` is refused at `chat`, like every `propose-*` row (call 5428). Fills a silence |

*Table 2. Gaps and the readings chosen.*

## 2. The wave split

| Wave | Ticket | Scope | Needs | Runs beside |
|---|---|---|---|---|
| S1 | `settings-1` | The catalogue, its census, the composed document and its revision, `GET /api/settings`, Edit as JSON with Copy all and Download | none | S5, D2 |
| S2 | `settings-2` | The port, the planner, the direction decider, `POST /api/settings/plan` and `/apply`, Paste, Check, Apply, Format and Reset; one writer, roll idle, to prove the path | S1 | S5, D2 |
| S3 | `settings-2b` (new) | The other Automation rows, the workers cap, the update intent's fleet fields and the renewal backstop | S2 | S4, S5, S6, S7, D2 |
| S4 | `settings-2c` (new) | Accounts (on or off, pool, costliest class) and projects (pool, treat as public) | S2 | S3, S5, S6, S7, D2 |
| S5 | `settings-3` | `ccrc settings set` (and `--from console`) and its guards: classifier, child deny, hook, SAFETY, for `settings set` and `settings apply` | none | S1 to S4, D2 |
| S6 | `settings-3b` (new) | The `settings` agent op (`show`, `set`) and its local arm, the box writer and the fresh box read, `settings export` and `settings apply --box-only` | S2, S5 | S3, S4, S7 |
| S7 | `settings-4a` (new) | Writers for the Overlord's authority rows: rung, model class, account set, designate and retire, auto start, decision gates (arm, off, ceiling) | S2 | S3, S4, S6 |
| S8 | `settings-4` | The `change-setting` and `propose-setting` act kinds; the Overlord's settings doors; the `settings` item action | S7; the `overlord` coordinator's agreement | S3, S4, S6 |
| S9 | `settings-5` | The bootstrap's `--settings <file>` | S6; #4861 merged | none |
| D2 | `defaults-2` | The defaults rest (section 5) | programme wave 14 (`ccd/ccd`); #4861 merged | S1 to S8 |

*Table 3. The waves. Four tickets are new (`settings-2b`, `settings-2c`, `settings-3b`, `settings-4a`); the coordinator
adds them on the plan record.*

```mermaid
flowchart LR
  S1["S1 catalogue<br/>and Export"] --> S2["S2 planner<br/>and Apply"]
  S2 --> S3["S3 Automation<br/>rows"]
  S2 --> S4["S4 accounts<br/>and projects"]
  S2 --> S6["S6 box op<br/>and CLI"]
  S5["S5 settings set<br/>and guards"] --> S6
  S2 --> S7["S7 authority<br/>writers"]
  S7 --> S8["S8 act kinds and<br/>settings doors"]
  AG["overlord coordinator<br/>agrees"] -.-> S8
  S6 --> S9["S9 install<br/>--settings"]
  PR["#4861 merged"] -.-> S9
  PR -.-> D2["D2 defaults rest"]
  W14["programme wave 14"] -.-> D2
```

*Figure 1. What each wave waits for. Dotted edges are outside this plan.*

Files more than one wave touches, and how they meet:

| File | Waves | How |
|---|---|---|
| `server/src/server.ts` | S1, S2, S3, S4, S6, S7, S8 | S1 and S2 register routes. Each writer wave adds one `register…Writers` call line of its own, and S4 also lifts the two pool doors' acts out of it. Parallel waves (S3, S4, S6, S7) conflict at most on adjacent call lines: the second to land merges `main` |
| `server/src/coord/routes.ts` | S2 (roll idle), S3 | In order |
| `server/src/settings/readings.ts` | S1, S6 | In order |
| `shared/switches.ts`, `server/test/switches.test.ts` | S2 | One wave |
| `pwa/src/lib/api.ts` | S1, S2 | In order |
| `CLAUDE.md` | S1, S2, S5, S8 | S1 and S2 add door sentences, S5 a SAFETY bullet, S8 door sentences. S5 runs beside S1 and S2, so the second to land merges `main` |
| `docs/manual/README.md` | S1, S5, S6, S8, S9 | S1 and S8 the auth paragraph's exempt-but-authenticated names; S5 and S6 the verb list; S9 the bootstrap's flags. Different paragraphs |
| `server/src/auth/gate.ts`, `server/test/auth-gate.test.ts` | S1, S8 | In order: each adds its `EXEMPT` rows |
| `server/test/box-token-census.test.ts` | S1, S2, S8 | In order |
| `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` | S1, S2, S4 | S1 the `settings/**` row, S2 and S4 file rows. In order where they meet; S4 merges `main` |
| `ccd/ccrc` | S5, S6, D2; #4861 | S5 adds the verb, S6 the two sub-words after S5 lands; D2 touches `_launchd_class` and `_inst_agent_env`, other hunks. #4861 changes `ccd/ccrc` too: whichever lands after it merges `main` |
| `ccd/ccd`, `ccd/contexts.tsv` | D2; #4861 | D2 is dispatched after #4861 lands |
| `shared/api.ts` | S5 (`childDenyRules`) | One wave |
| `shared/agent-protocol.ts` | S6 | One wave |
| `server/test/settings-defaults-census.test.ts` | D2; #4861 | D2 is dispatched after #4861 lands |

*Table 4. Shared files. `shared/settingsCatalogue.ts` is S1's alone: later waves register writers and never edit it.*

## 3. Interfaces later waves rely on

S1 and S2 fix these names. A later wave consumes them as written here; changing one is a deviation.

**`shared/settingsCatalogue.ts` (S1; L0, K).**

```ts
export type SettingClass = 'narrowing' | 'ordinary' | 'spend' | 'widening' | 'secret';
export type SettingSection = 'fleet' | 'boxes' | 'security' | 'privacy' | 'overlord' | 'decisionModel' | 'accounts'
  | 'projects' | 'integrations' | 'secrets' | 'retiring' | 'stops' | 'measured';
export type SettingValue =
  | { kind: 'choice'; words: readonly string[] }        // ordered narrowest first when the direction is 'order'
  | { kind: 'box-choice' }                               // a box key's words, read from BOX_SETTING_VALUE_WORDS
  | { kind: 'switch-choice' }                            // a setting-column switch's words, read from its owner's type
  | { kind: 'int'; min: number; max: number }
  | { kind: 'size' }                                     // the box tables' size grammar, e.g. 12G
  | { kind: 'bool' }
  | { kind: 'pools' }                                    // a list of pool names (POOL_NAME_RE)
  | { kind: 'text'; max: number }                        // shown only; never on a write path
  | { kind: 'status' };                                  // secrets: { set: boolean }
export type SettingDefault =
  | { kind: 'value'; value: string | number | boolean }  // a literal; a marker switch's entry uses this (absent = false)
  | { kind: 'auto' }                                     // measured or derived; "auto" in the document
  | { kind: 'switch' }                                   // a setting-column switch row's value word, read from SWITCHES
  | { kind: 'box' };                                     // the box's own default, read from box-settings.json
export type SettingDirection =
  | { kind: 'fixed'; cls: SettingClass }
  | { kind: 'order' }                                    // a move later in the words, or a larger number, widens
  | { kind: 'designation' }                              // designate widens, retire narrows
  | { kind: 'authority'; move: 'rung' | 'account-set' | 'model-class' | 'decision-row' };
export interface SettingEntry {
  readonly path: string;            // e.g. 'boxes.<node>.sessionSliceMemoryMax', 'accounts.<id>.pool', 'retiring.automation.stallWatch'
  readonly section: SettingSection;
  readonly owner?: SwitchOwner;     // only when no `switch` names it; a switch's owner is read from SWITCHES
  readonly door: string;            // the door that writes it today, 'POST /api/coord/roll-idle' or 'ccrc settings set'
  readonly place: string;           // where a person changes it by hand: a Settings card, a page, or a terminal verb
  readonly value: SettingValue;
  readonly default: SettingDefault;
  readonly direction: SettingDirection;
  /** Spec Table 8's "yours alone": a writer no session may run. The editor confirms only a widening; the Overlord never acts. */
  readonly yoursAlone: boolean;
  /** 'read-only': stops, measured and the read-only retiring rows, ignored by Apply. 'never': never from the file (an
   *  address, a port, sign-in, a secret, a test box key). 'writable': Apply writes it once its writer is registered, and
   *  plans "Do it there" until then. */
  readonly write: 'writable' | 'never' | 'read-only';
  readonly box?: BoxSettingName;    // shared/api.ts's `keyof typeof BOX_SETTING_TABLE`; that table supplies its class and `applies`
  readonly switch?: SwitchName;     // a switchboard row; its storage, owner and default are read from SWITCHES
  readonly auditStep?: number;      // retiring only: the settings audit's "How to ship it" step that removes it
}
export const SETTINGS_CATALOGUE: readonly SettingEntry[];
export const NAMED_EXCLUSIONS: Readonly<Record<string, string>>;   // a key, a CCRC name, a switch or a door -> why it is not in the document
export const RESET: { readonly reset: true };                       // the pasted value that returns a key to its default
export function entryFor(path: string): SettingEntry | null;       // matches the placeholders <node>, <id>, <name>, <row>
export function ownerOf(entry: SettingEntry): SwitchOwner;          // the entry's owner, or its switch row's
export function restartOf(entry: SettingEntry): string | null;      // from BOX_SETTING_TABLE's `applies` for a box key
```

**`shared/settingsDoc.ts` (S1; L0, K).**

```ts
export const SETTINGS_DOC_VERSION = 1;
/** An export: every section present. `null` in it means "unreadable", and the unreadable paths are under `measured`. */
export type SettingsDocument = { version: 1; revision: string } & Record<SettingSection, unknown>;
/** A paste: any subset of sections, with or without the revision. `null` is refused; `{"reset":true}` is RESET. */
export type SettingsPaste = { version: 1; revision?: string } & Partial<Record<SettingSection, unknown>>;
/** A changes file (S8's item, S9's console-side lines): each change guarded by its own `from`. */
export type SettingsChanges = { version: 1; changes: readonly Change[] };
export interface DocProblem { readonly path: string; readonly word: 'not-json' | 'version' | 'unknown-key' | 'bad-value' | 'secret-value' | 'secret-shape'; readonly at?: { line: number; column: number } }
export function checkDocumentText(text: string): { ok: true; paste: SettingsPaste } | { ok: true; changes: SettingsChanges } | { ok: false; problems: DocProblem[] };
export interface Change { readonly path: string; readonly from: unknown; readonly to: unknown }   // `to` may be RESET
export function changesOf(live: SettingsDocument, paste: SettingsPaste): Change[];   // present and different only; stops and measured skipped
export type PlanVerdict = 'applies' | 'confirm' | 'restart' | 'do-it-there' | 'refused' | 'moved';
export interface PlanLine { readonly path: string; readonly from: unknown; readonly to: unknown; readonly verdict: PlanVerdict; readonly cls: SettingClass; readonly yoursAlone: boolean; readonly stepUp: boolean; readonly why: string | null; readonly warning: string | null; readonly place: string | null }
export interface SettingsPlan { readonly revision: string; readonly stale: { readonly moved: readonly string[] | null } | null; readonly lines: readonly PlanLine[]; readonly stepUp: boolean }
export type ApplyOutcome = 'applied' | 'unchanged' | 'refused' | 'moved' | 'unmeasured' | 'skipped';
export interface ApplyLine { readonly path: string; readonly outcome: ApplyOutcome; readonly detail: string | null }
export interface SettingsApplyAnswer { readonly lines: readonly ApplyLine[]; readonly live: SettingsDocument }
```

`checkDocumentText` is the browser's check and the server's first check: JSON, `version`, every key known to the
catalogue, each value's shape, `null` refused in a paste, `secrets.*` status only, and no string value that
`redactCount` counts as a secret. It never echoes a value.

**Two guards against a moved key.** A paste carries the whole-document revision: Apply refuses `stale` on a mismatch
(Review Focus 1). A changes file carries no revision: each line is guarded by its own `from`, and a line whose key's live
value is not its `from` plans `moved`, naming that key, while the other lines go on. S8's item and S9's console-side
lines use the changes file; the console's paste keeps the revision.

**The writer contract (S2 and every writer wave).** A writer wraps its door:
- its decider, pure and L1: the door's existing decider where Table 1 names one, reused as it is; otherwise a lifted
  `decide<Door>(body: unknown, live: <the store's view>): { ok: true; next: <value> } | { ok: false; word: string; detail: string }`;
- its act, L4: `apply<Door>(deps, next, actor): Promise<<the door's answer>>`, extracted from the route, which writes the
  store and records the feed row the door records today (or runs its ccd verb and re-measures, for a verb-backed door);
- its step-up rule: the door's own (for example `decisionStepUp`, designate's always), as a pure function of the change.

**`server/src/settings/ports.ts` (S2; L2, K).** Declared by the planner, the consumer:

```ts
export type WriteResult =
  | { kind: 'applied' } | { kind: 'unchanged' }
  | { kind: 'refused'; word: string; detail: string }    // the owner's own refusal word, unchanged
  | { kind: 'moved'; detail: string }                    // the live value is no longer the change's `from`
  | { kind: 'unmeasured'; why: string };                 // the owner could not tell (a verb-backed door not yet re-measured); never folded into refused
export interface OwnerCheck { readonly refusal: { word: string; detail: string } | null; readonly warning: string | null }
export interface SettingWriter {
  /** The owner's decider over one change, with the live view the writer reads. A warning is not a refusal: it becomes the line's `warning`. */
  check(change: Change): Promise<OwnerCheck>;
  /** The door's own step-up rule for this change. The planner ORs it with the direction's; direction never lowers it. */
  stepUp(change: Change): boolean;
  /** Writes one change through the door's act. Refuses `moved` when the live value is not `change.from`, checked inside the door's own hold. */
  write(change: Change, actor: RecordedActor): Promise<WriteResult>;
}
/** One writer per catalogue path pattern. A writable path with no writer plans as 'do-it-there'. */
export type SettingWriters = ReadonlyMap<string, SettingWriter>;
export function registerSettingWriters(into: Map<string, SettingWriter>, add: ReadonlyMap<string, SettingWriter>): void;   // refuses a path registered twice
```

`RecordedActor` is `server/src/auth/callerIdentity.ts`'s.

**The serialiser contract (S2).** Apply holds the coordination serialiser for the re-plan only, then releases it. Each
writer's act takes the serialiser itself when its door does today (the caps door, the Overlord doors), so no hold is
nested inside another (`CoordMutex.run` is not re-entrant). A box round trip (S6's fresh `show`, `set`, `show`) never runs
inside a hold.

**`server/src/settings/planner.ts` (S2; L1, K).**
`planSettings(input: { live: SettingsDocument; body: SettingsPaste | SettingsChanges; written: ReadonlySet<string>; checks: ReadonlyMap<string, OwnerCheck>; stepUps: ReadonlyMap<string, boolean>; held: (revision: string) => SettingsDocument | null; authority: AuthorityView; decisionRows: DecisionRowsView }): SettingsPlan`
and `applyOrder(plan: SettingsPlan): readonly PlanLine[]` (narrowing first, then the rest, each group in catalogue order).
L4 gathers `checks` and `stepUps` by calling each writer, whose deciders are the owners' L1 rules. The planner decides on
those verdicts and makes no call of its own. It decides a line in this order: the class from the catalogue and the
direction, then the writer. A `confirm` line with no writer plans `do-it-there` with `stepUp` still shown, and Apply
reports it `skipped` with its place, never drops it.

**`server/src/settings/direction.ts` (S2; L1, K).** `settingDirection(entry: SettingEntry, from: unknown, to: unknown, authority: AuthorityView, decisionRows: DecisionRowsView): 'narrows' | 'widens' | 'unmeasured'`.
- `designation` is fixed: designate widens, retire narrows.
- `authority` builds the move and calls `authorityDirection`; it never restates that rule. For a decision row that is
  `decisionRowDirection`'s six rules: a ceiling raised widens; a row leaving `off` widens; an armed or held gate moved to
  `shadow` or `off` widens; a held gate let through widens; an armed line moved to one that is not strictly stricter
  widens; everything else, `shadow` to `armed` included, narrows (D-9653).
- A decision row takes its `gate` and its sides from the authority view's row, with the pasted field in place, as
  `authorityAgainstFold` does. A row the fold has not named takes them from the decision model's own live read
  (`decisionRows`). A row neither can measure answers `unmeasured`, and its line is refused `unmeasured`; never a
  guessed default.
- The class a plan line shows comes from `fixed`, or from the direction: narrowing when it narrows, the entry's widening
  class otherwise.

**`server/src/settings/revision.ts` (S1; L1, K).** `revisionOf(doc: SettingsDocument): string`: the first 8 hex of
sha-256 over the canonical JSON of every key whose entry `write` is not `read-only`. Stops and measured values are
excluded by construction.

## 4. The waves

Each wave lists the files its worker claims, its new files with ring and context, the interfaces it fixes, and its tasks.
Each test named below is written first and seen red. A guard's test also reds under a mutation of the guard. A writer
wave's tasks are always the same three steps: characterize, extract (the act, and the decider where none exists),
register. Its tests are the characterization test (green on `main`, unchanged by the move) and one planner case per key
through the real writer.

### S1. The catalogue, the document and Export (`settings-1`)

**Claims:** `shared/settingsCatalogue.ts`, `shared/settingsDoc.ts`, `server/src/settings/compose.ts`,
`server/src/settings/revision.ts`, `server/src/settings/readings.ts`, `server/src/settings/routes.ts`,
`server/src/server.ts`, `server/src/auth/gate.ts` (the `EXEMPT` row), `server/test/auth-gate.test.ts`,
`pwa/src/screens/settings/EditAsJsonSection.tsx`, `pwa/src/screens/settings/editAsJsonWords.ts`,
`pwa/src/screens/settings/SettingsIndex.tsx`, `pwa/src/lib/api.ts`, `server/test/box-token-census.test.ts`, `CLAUDE.md`,
`docs/manual/README.md` (the auth paragraph), `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` (the K
row gains `settings/**`), the new tests below.

| New file | Ring | Context |
|---|---|---|
| `shared/settingsCatalogue.ts`, `shared/settingsDoc.ts` | L0 | K |
| `server/src/settings/compose.ts`, `revision.ts` | L1 | K |
| `server/src/settings/readings.ts`. It reads each owner's existing reader: the coordination store's getters, the roster, the update intent, the decision model rows and the Overlord's settings. It declares a port, `BoxSettingsSource`, which `server.ts` fills from `boxSettingsLane`; it never imports the L4 lane's value | L3 | K |
| `server/src/settings/routes.ts` | L4 | K |
| `pwa/src/screens/settings/editAsJsonWords.ts` | L1 | K |
| `pwa/src/screens/settings/EditAsJsonSection.tsx` | L4 | K |

The "legitimately different" record for the catalogue, stated in its header comment: `SWITCHES` and `BOX_SETTING_TABLE`
own each switch's storage, owner and default and each box key's display class, words and `applies`. The catalogue owns
only what neither holds: the document path, the class, the door, the place, yours alone and the audit step. Where a
switch or a box key is behind an entry, the entry names it and derives the rest (`ownerOf`, `restartOf`, `box-choice`,
`{ kind: 'switch' }`). A census pins that no entry restates what its switch row or box row holds.

- [ ] **Task 1: the catalogue and its census.** Write `server/test/settings-catalogue-census.test.ts` first, with these arms:
  - (a) every `box` in the catalogue is in `CCRC_SETTINGS` (read with `ccrcSettingsNames`, `server/test/ccrcSettingsLine.ts`);
  - (b) every `CCRC_SETTINGS` key is a kept entry, a `retiring` entry or a `NAMED_EXCLUSIONS` key;
  - (c) every setting the audit keeps has an entry or a named exclusion. `AUDIT_KEPT` is a hand list in the test, taken
    from the audit's "Set-up (once)" and "Kept with a default" tables;
  - (d) every entry has a `default` and a `direction`. An entry on a setting-column switch row has `{ kind: 'switch' }`,
    never a literal; an entry on a marker switch row has a literal `{ kind: 'value' }`, and the arm lists those entries
    by name as the one exception, because a marker row's default is prose. An entry with a `switch` carries no `owner`;
    an entry with a `box` uses `box-choice` for words and has no `restart` of its own;
  - (e) every `retiring` entry has an `auditStep` from 1 to 12, except the read-only hand-file rows of D2, which name
    `defaults-2` instead;
  - (f) a `writable` entry with a `box` has `BOX_SETTING_TABLE` class `value` and a family other than `testbox`; every
    `is-set`, `origin` and `omit` box key, and every key of `TESTBOX_HOST_KEYS` and `TESTBOX_BOX_KEYS`, is `never`, and
    each of those test box keys has an entry (G17);
  - (g) every row of `shared/switches.ts#SWITCHES` is named by an entry's `switch` or is a `NAMED_EXCLUSIONS` key, and
    every Settings door in the test's hand list `SETTINGS_DOORS` (the session-gated operator switches CLAUDE.md lists,
    the Overlord's settings doors, the decision-model row doors, the update intent, the renewal backstop, the test box's
    remote switch, the default flow, the accounts, pool and linking doors) is some entry's `door` or a named exclusion;
  - (h) every entry with a `box`, and every account, sign-in, sizing and update entry, is `yoursAlone`;
  - (i) the critical entries of G19 are `yoursAlone`: every dispatch cap and workers cap entry, every entry of class
    `spend` or `secret`, every sign-in and box-token entry, every account entry, and every irreversible entry. The arm
    holds the cap and irreversible paths as a hand list, `CRITICAL_UNTIL_LISTED`, and its comment
    names `OVERLORD_CRITICAL` in `shared/overlord.ts` (Overlord design §7.5.1, C81, shipping with the autonomy rung, R23)
    as the list the arm is re-pointed at once it exists.

  Mutations to show red: drop one CCRC key from the catalogue; give a setting-column switch entry a literal default; mark
  an `origin` key `writable`; drop the entry of one switch row; clear `yoursAlone` on one box entry; clear it on the
  workers cap.

  Then write the catalogue:
  - every row of the spec's Table 4, with G4 to G8, G15, G17 and G19 applied;
  - every remaining `CCRC_SETTINGS` key under `retiring.<node>`, by its own name;
  - the test box's keys under `integrations.testBox.*` (`never`, "Do it there", the Test box card);
  - the placements of Table 6 below.

| Switch or door | Placement |
|---|---|
| `overlord-auto-start` (`POST /api/overlord/auto-start`) | `overlord.autoStart`, writable, S7 |
| The decision-model row ceiling (`POST /api/decision-model/rows/:id/ceiling`) | `decisionModel.<row>.ceiling`, writable, S7 |
| The update intent's `channel`, `auto`, `notify` and `pinnedTag` at fleet scope | `fleet.update.{channel,auto,notify,pinnedTag}`, writable, S3, yours alone |
| The update intent's per-node rows (`scope` other than the fleet) | Named exclusion: a per-node intent is one node's update state, set on the Updates screen |
| The renewal backstop hour (`POST /api/continuity/renewal-backstop`) | `retiring.continuity.renewalBackstopHour`, writable, S3. Not yours alone: it is the "retiring timing number" Table 8 names as Ordinary |
| The test box's remote switch (`testbox-remote-live`, `POST /api/testbox/switch`) | `retiring.testBox.remote`, writable with no writer in version 1, so it plans "Do it there" (the Test box card) |
| The default flow (`PUT /api/flows/default`) | Named exclusion: it names a flow by this server's own record id, so a document from another install would name another flow; set on the Flows page |
| `hand-only` switches the audit removes | `retiring.<switch>`, `read-only`, by their own names |
| `hand-only` switches that are stops (`coordinator-paused`, `mail-disabled` and their kind) | `stops.*`, read only |
| D2's five hand files (launchd class, project origins, history size, digest hour, hibernate after) | `retiring.handFiles.*`, `read-only` (spec D8: still read, removed by the audit) |

*Table 6. Placements for the switches and doors the spec's Table 4 does not name. Every other switch is named by
arm (g).*

- [ ] **Task 2: the document's check.** Cases in `server/test/settings-doc-check.test.ts`:
  - `checkDocumentText('{')` answers `not-json` with line 1;
  - an unknown key answers `unknown-key`, naming its path;
  - `secrets.x = {"set":"yes"}` answers `secret-value`;
  - a fixture token shape in `projects.project-a.pool` answers `secret-shape`, and the answer's JSON does not contain the
    token;
  - a paste with one section types as `SettingsPaste` and is accepted;
  - `null` in a paste answers `bad-value`; `{"reset":true}` is accepted as `RESET`;
  - a `SettingsChanges` body is accepted as changes;
  - `changesOf` returns only keys present and different, and none under `stops` or `measured`.
- [ ] **Task 3: composition and revision.** `composeDocument(readings: SettingsReadings): SettingsDocument` in
  `compose.ts`, a pure function over what `readings.ts` gathered. An unreadable owner shows its keys as `null` plus a
  `measured.unreadable` list, never as a default. Box values come from the `BoxSettingsSource` port, which in S1 is the
  five-minute file. Tests:
  - a fixture of readings composes Example 1 of the spec, with G4 to G8 and G17 applied;
  - moving a stop or a measured value leaves `revisionOf` unchanged;
  - moving `overlord.rung` changes it.
- [ ] **Task 4: `GET /api/settings`.** It takes a session or the box token (the CLI of S6 calls it through `ccrc-api`), the
  dual-credential shape of `GET /api/landing`, with its row in `auth/gate.ts`'s `EXEMPT` table. It answers the document
  and holds the revision's snapshot in a bounded in-process map (16 entries), which S2's stale answer reads. In the same
  commit: the census reads `server/src/settings/routes.ts` as a lane source of its own and keeps the door in a hand-kept
  `SETTINGS_DOORS`, checked in both directions; CLAUDE.md's box-token bullet gains the sentence; the manual's auth
  paragraph names the route as exempt but authenticated. Tests: armed with no credential, 401; with a session, 200 and a
  document `checkDocumentText` accepts; armed with the box token and no session, 200.
- [ ] **Task 5: Edit as JSON, read only.** The page shows the live document in a read-only `<textarea>`, with Copy all and
  Download (`overlord-settings.json`). A PWA test renders it from a fixture and checks that Copy all writes exactly the
  fetched text. A second test checks that the page offers no Paste yet.

**Produces:** the catalogue, `RESET`, `ownerOf`, `restartOf`, `checkDocumentText`, `changesOf`, `composeDocument`,
`revisionOf`, the `BoxSettingsSource` port, the held-snapshot map's `held(revision)`, `GET /api/settings`.

### S2. The planner, Check and Apply (`settings-2`)

**Claims:** `server/src/settings/{ports,planner,direction,applyRoutes}.ts`, `server/src/coord/rollIdleDecide.ts` (new),
`server/src/coord/rollIdleAct.ts` (new), `server/src/coord/routes.ts` (the roll idle door only), `server/src/server.ts`,
`shared/switches.ts` (the `roll-idle-targets` row), `server/test/switches.test.ts`,
`pwa/src/screens/settings/EditAsJsonSection.tsx`, `editAsJsonWords.ts`, `pwa/src/lib/api.ts`,
`server/test/box-token-census.test.ts`, `CLAUDE.md`, `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`
(two file rows), tests.

| New file | Ring | Context |
|---|---|---|
| `server/src/settings/ports.ts` | L2 | K |
| `server/src/settings/planner.ts`, `direction.ts` | L1 | K |
| `server/src/settings/applyRoutes.ts` | L4 | K |
| `server/src/coord/rollIdleDecide.ts` (the roll idle validator; file row, C4, ahead of `coord/**`) | L1 | C4 |
| `server/src/coord/rollIdleAct.ts` (its act; file row, C4) | L4 | C4 |

- [ ] **Task 1: the roll idle row's default.** `SWITCHES['roll-idle-targets'].default` reads `coordinators`, but the
  default in force is `'all'` (`CLAUDE_ROLL_TARGETS_DEFAULT`, D-8276). Add a `switches.test.ts` arm, red first, that the
  row's default equals `CLAUDE_ROLL_TARGETS_DEFAULT`, then correct the row. The migration's seed still spells
  `coordinators`; it needs no change, because `rollTargetsOf` reads a seeded row (never written by an operator) as the
  default.
- [ ] **Task 2: roll idle, the proving writer.** Characterize `POST /api/coord/roll-idle`: a good body, a bad body and
  the feed row's text, green on `main`. Lift it into `decideRollTargets` (`rollIdleDecide.ts`) and `applyRollTargets`
  (`rollIdleAct.ts`). Register its writer for `retiring.automation.rollIdle`.
- [ ] **Task 3: the planner.** `server/test/settings-planner.test.ts`, red first, with these cases:
  - a revision mismatch gives `stale` with `moved` from `held`, or `moved: null` when nothing is held;
  - a changes body whose one line's `from` is not the live value plans that line `moved`, naming the key, and plans the
    other lines as usual;
  - a value the owner check refuses gives `refused` with the owner's words;
  - an owner check with a warning and no refusal gives `applies` with the warning on the line;
  - a writable path with no writer gives `do-it-there` with its `place`;
  - a `never` entry gives `do-it-there` with its `place`;
  - a narrowing gives `applies`;
  - `fleet.update.channel` `stable` to `dev` gives `do-it-there` with `stepUp: true` and class `widening` while no
    writer exists (class first, then writer);
  - a yours-alone narrowing gives `applies`, and a yours-alone widening gives `confirm`;
  - a writer whose `stepUp` says true makes the line ask the step-up even when the direction narrows;
  - `RESET` gives the entry's default;
  - `applyOrder` puts narrowing lines first.

  `settingDirection` cases, red first, one per `decisionRowDirection` rule through `authorityDirection`: a decision gate
  `shadow` to `armed` narrows; a ceiling raised widens; `off` to `shadow` widens; `armed` to `shadow` widens; a held
  gate let through widens; an armed line moved to one not strictly stricter widens. Also: a rung `advise` to `chat`
  narrows; retire narrows; a decision row neither the fold nor the decision model's read can measure answers
  `unmeasured`.
- [ ] **Task 4: `POST /api/settings/plan` and `POST /api/settings/apply`.**
  - Plan is session-gated, answers while sign-in is dark (D-9656), and runs `checkDocumentText` and then the planner.
  - Apply holds the coordination serialiser for the re-plan only, then releases it. It refuses `auth-off` while sign-in
    is dark. It refuses `has-refused` while any line is refused or `moved`, and asks the account gate's step-up once
    when `stepUp`. It writes in `applyOrder`, outside the hold, and answers `SettingsApplyAnswer`, with the live
    document re-read. A `do-it-there` line is reported `skipped` with its place. A failed line does not undo earlier
    lines (Review Focus 4).
  - Both doors join the census's `SETTINGS_DOORS`, with `server/src/settings/applyRoutes.ts` read as a lane source, and
    their CLAUDE.md sentence.

  Tests: `settings-apply-route.test.ts` (dark, armed, step-up asked once, a mid-run refusal, a `confirm` line with no
  writer reported `skipped`), `settings-apply-stale.test.ts`, and `settings-apply-serial.test.ts`: a fake writer whose
  act takes the coordination serialiser completes inside a bounded time, so Apply never nests a hold.
  `settings-writers-census.test.ts` pins that every registered path is a `writable` entry, so no writer can register a
  `never` or `read-only` key.
- [ ] **Task 5: the editor.** Paste, Format, Check, Apply and Reset. The browser runs `checkDocumentText` before any
  request and refuses a secret by key name. The plan list shows the six verdicts in the spec's words, and a line's
  warning beside its why. Apply shows the step-up once. PWA tests: a pasted secret sends no request; a problem shows at
  its line and column; Check renders each verdict; Apply's answer replaces the text with the live document.

**Produces:** `SettingWriter`, `OwnerCheck`, `SettingWriters`, `registerSettingWriters`, `planSettings`, `applyOrder`,
`settingDirection`, the two doors, the serialiser contract and the writer contract for every later writer wave.

### S3. The Automation rows, the workers cap, the update intent and the renewal backstop (`settings-2b`)

**Claims:** `server/src/coord/routes.ts`, `server/src/continuity/routes.ts` (renewal mode and the backstop),
`server/src/update/routes.ts` (the intent's fleet fields), `server/src/coord/automationSettings.ts` (new),
`server/src/update/updateIntentSetting.ts` (new), `server/src/continuity/renewalSettings.ts` (new), `server/src/server.ts`
(one registration line), tests.

| New file | Ring | Context |
|---|---|---|
| `server/src/coord/automationSettings.ts` (the acts of the coordination doors, and the deciders of those with none) | L4 | C5 |
| `server/src/update/updateIntentSetting.ts` | L4 | C7 |
| `server/src/continuity/renewalSettings.ts` | L4 | C3 |

A door whose decider is pure and new is split into its own L1 file beside the act, named `<door>Decide.ts`, under its
directory's row.

The doors: stall watch, plain auto memory, coordinator advisor, dispatch abandon, run close (three choices), collect
lane, scope sweep, delegation adopt, Shadow lanes rows (`lane-arm`), pane scope stop, renewal mode, the renewal backstop
hour, the caps' workers cap, and the update intent's `channel`, `auto`, `notify` and `pinnedTag` at fleet scope. Each
keeps its own gate: a door that refuses `live` while sign-in is dark refuses it from Apply too, through its own decider.
Renewal mode and the backstop hour have no switch row, so their entries carry a literal default: the value their store
answers when no row is written, which the characterization test pins.

- [ ] **Task 1: characterize** every door above in `server/test/settings-automation-characterization.test.ts`, green on
  `main`.
- [ ] **Task 2: extract.** Reuse the existing decider (`decideStallSettings`, `decideCollectLaneBody` and
  `decideCollectLanePost`, `decideLaneArmBody` and `decideLaneArmPost`, `decideCaps`) and extract only the act; for
  `lane-arm` the act is `writeLaneArm` already. Lift a decider only for the doors with none (plain auto memory,
  coordinator advisor, dispatch abandon, run close, scope sweep, delegation adopt, pane scope stop, renewal mode, the
  backstop). The workers cap's act keeps the caps door's read-modify-write inside its own hold. A verb-backed writer
  (scope sweep, delegation adopt, pane scope stop) answers `applied` only for a state it re-measured, and `unmeasured`
  for `requested`.
- [ ] **Task 3: register** each writer. Planner cases through the real writers:
  - collect lane `off` to `live` while sign-in is dark gives `refused` with the door's own words;
  - the workers cap up gives `confirm` (spend, yours alone);
  - `fleet.update.channel` to `dev` applies after the step-up;
  - pane scope stop to `live` answers `unmeasured` until the marker is measured.

### S4. Accounts and projects (`settings-2c`)

**Claims:** `server/src/accounts/routes.ts`, `server/src/accounts/settingWriters.ts` (new), `server/src/server.ts` (the
two pool doors, and one registration line), `server/src/poolSettingDecide.ts` (new), `server/src/poolSettingWriters.ts`
(new), `server/src/linking/routes.ts`, `server/src/linking/settingWriters.ts` (new),
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` (two file rows), tests.

| New file | Ring | Context |
|---|---|---|
| `server/src/accounts/settingWriters.ts`: on or off through the `account` op, `fableBilling` through `set` | L4 | C1 |
| `server/src/poolSettingDecide.ts`: the account pool's and the project pool's validators (file row, C1) | L1 | C1 |
| `server/src/poolSettingWriters.ts`: the account pool through the pool edge writer, the project pool through its ccd verb (file row, C1) | L4 | C1 |
| `server/src/linking/settingWriters.ts`: treat as public through the linking door's override | L4 | C4 |

The test box's keys have no writer in version 1 (D-9654): they stay with their own doors, so no second writer of
`testbox.env` or `ccrc.env` exists.

- [ ] **Task 1: characterize** these doors, green on `main`:
  - `POST /api/accounts/:id/{enable,disable,set}`;
  - `POST /api/pools/accounts/:id` and `POST /api/projects/:project/pool`;
  - `POST /api/projects/:project/linking`.
- [ ] **Task 2: extract and register.** An account or a project missing from the live document plans `do-it-there` ("add
  it in Accounts", "Add project"), never a removal. Turning an account on is yours alone and widening, so it plans
  `confirm`. Turning one off applies. An unrostered pool name gives the door's warning as the line's `warning`, not a
  refusal (`OwnerCheck.warning`).

### S5. `ccrc settings set` and its guards (`settings-3`)

**Claims:** `ccd/ccrc`, `ccd/session-hook.sh`, `server/src/coord/approvalguard.ts`, `shared/api.ts` (`childDenyRules`),
`server/test/fixtures/approvals/guard-corpus.json`, `server/test/approvalguard.test.ts`,
`server/test/session-hook-approval-deny.test.ts`, `server/test/ccrc-settings-verb.test.ts`,
`server/test/ccrc-settings-set.test.ts` (new), `CLAUDE.md` (SAFETY), `docs/manual/README.md`, and growth waivers if
`growth-check` asks. Run it armed, `GROWTH_CHECK=1`, before the push.

No new TS file. The verb lives in `cmd_settings` in `ccd/ccrc`: the sub-words `set`, `export` and `apply` are dispatched
on the first argument, before the existing flag loop, which keeps `--from timer` for the bare form. `--from console` is
a second word for `--from`, accepted after `set` only.

- [ ] **Task 1: the verb, red first.** `ccrc settings set <KEY> <VALUE> [--expect <old>] [--from console]`, in
  `server/test/ccrc-settings-set.test.ts` on a fixture HOME. Cases:
  - a key outside the closed list is refused by name: any `BOX_SETTINGS_TABLE` class but `value`, and any key of family
    `testbox`;
  - a value its check refuses is refused with `_set_says`'s words, and the file is unchanged;
  - a good value replaces the key's line in place and keeps the comment above it, or appends a line when none names it;
  - `--expect` that differs from the file's value is refused `moved`, and nothing is written;
  - the write is atomic (`_tmp_guard`, temp and rename) and holds `~/.ccrc/update.lock`;
  - `settings set` refuses inside a Claude Code session, in a `cc-*` pane, and with no terminal;
  - `--from console` refuses the first two but not the third (D-9652);
  - `--from console` without `--expect` is refused;
  - bare `ccrc settings --from timer` still runs, and `--from console` with no `set` is refused.

  The closed list is `BOX_SETTINGS_TABLE`'s `value` rows less family `testbox`, read from the table, never a second list.
- [ ] **Task 2: the guards.** The classifier's forbidden row (`FORBIDDEN_PATTERNS`, `server/src/coord/approvalguard.ts`),
  the child deny file (`childDenyRules`, `shared/api.ts`) and the hook's verb row (`ccd/session-hook.sh`, the sizing rows'
  pattern and their command-position reading) all name `settings set` and `settings apply` (its `--box-only` form
  included) under both names, `ccrc` and `overlord`. Bare `ccrc settings` and `settings export` stay open. Guard corpus
  rows for each form, with must-allow rows for the reads. Mutation: deleting each row reds its own test.
- [ ] **Task 3: SAFETY.** One CLAUDE.md bullet in the shape of the sizing-apply bullet, plus the manual's verb list, for
  both verbs. A session never runs `ccrc settings set`, `ccrc settings apply` or their `overlord` forms. The console
  reaches `settings set` through the `settings` agent op (S6) only.

**Produces:** the verb and its `--from console --expect` form, which S6's op runs; the guard rows `settings apply` needs.

### S6. The box op, the box keys and the command line (`settings-3b`)

**Claims:** `shared/agent-protocol.ts`, `agent/src/settingsOp.ts` (new), `agent/src/server.ts`, `server/src/io.ts` (the
local arm), `server/src/update/boxSettingWriter.ts` (new), `server/src/update/boxSettingsFresh.ts` (new),
`server/src/settings/readings.ts`, `server/src/server.ts` (one registration line), `ccd/ccrc`, `ccd/ccrc-api`,
`docs/manual/README.md` (the verb list), tests.

| New file | Ring | Context |
|---|---|---|
| `agent/src/settingsOp.ts` (the spawn port, `modelsop.ts`'s shape) | L3 | (agent) |
| `server/src/update/boxSettingWriter.ts` | L4 | C7 |
| `server/src/update/boxSettingsFresh.ts` (fills `BoxSettingsSource` from a fresh `show` per box) | L3 | C7 |

- [ ] **Task 1: the op.** `SettingsOpReq { op: 'settings'; sub: 'show' | 'set'; key?: string; value?: string; expect?: string }`
  in `shared/agent-protocol.ts`, with `buildSettingsArgv` in the same file.
  - `show` runs `ccrc settings --json`.
  - `set` runs `ccrc settings set <KEY> <VALUE> --expect <old> --from console`.
  - Both use the absolute launcher and an explicit `{HOME, PATH, LANG}`, and stderr is dropped.
  - The outcome keeps `refused` (with the verb's word), `moved`, `timeout`, `too-large`, `unsupported` and `lost` (the
    frame left and no answer came) apart. An older agent answers `unsupported`, and the planner reads that as
    `do-it-there`. `lost` is `unmeasured`.

  Tests: `agent/test/settings-op.test.ts` with a recorder spawn; the server's local arm runs the same module.
- [ ] **Task 2: the fresh read.** From this wave on, the box arm of the document comes from a fresh `show` per box in
  Check and Apply (and Apply's re-read), through `boxSettingsFresh.ts` filling S1's `BoxSettingsSource`; the five-minute
  file stays the source of `GET /api/settings`'s first view only. A box that does not answer composes as unreadable.
  Each round trip runs outside the coordination serialiser. Test: an Apply of a box key followed by a re-read shows the
  new value, and a paste of that answer is not refused `stale`.
- [ ] **Task 3: the box writer.** The writer's `check` asks `show` fresh, never the five-minute file. Its `write` runs
  `set` with `expect` set to the change's `from`, then asks `show` again for the answer. `restart` comes from
  `restartOf`: `update` reads "takes effect at the next update". It registers every `boxes.<node>.*` and
  `retiring.<node>.*` writable key, which arm (f) keeps free of the test box's keys. Test: `moved` becomes a plan line
  the browser shows (Review Focus 5).
- [ ] **Task 4: the command line.**
  - `ccrc settings export` prints `GET /api/settings` through a new `ccrc-api` row (`settings show`), and only reads.
  - `ccrc settings apply <file> --box-only` is operator only (S5's guards). It runs the built catalogue's
    `checkDocumentText` and `changesOf` with the private Node on the placed tree's `server/dist/shared/` modules. It picks
    this box's entry by G18's rule, then runs `settings set` for that entry's box keys, and writes the rest as a
    `SettingsChanges` file to apply in the console.

  Tests: export prints a document the checker accepts; `--box-only` writes only the selected entry's keys; two entries
  of the same role refuse, naming both.

### S7. The Overlord's authority writers (`settings-4a`)

**Claims:** `server/src/coord/overlordRoutes.ts`, `server/src/coord/decisionModelRoutes.ts`,
`server/src/coord/overlordSettingWriters.ts` (new), `server/src/server.ts` (one registration line), tests. These files
are the `overlord` programme's hot paths. The dispatch waits for that programme's claims on them to clear. It needs no
agreement on the act catalogue.

| New file | Ring | Context |
|---|---|---|
| `server/src/coord/overlordSettingWriters.ts`: rung, model class, account set, designate and retire, auto start, decision gates arm, off and ceiling. Each wraps the door's existing decider and its extracted act | L4 | C5 |

- [ ] **Task 1: characterize** `POST /api/overlord/{rung,model,account-set,auto-start}`, `POST` and
  `DELETE /api/overlord/designate` and `POST /api/decision-model/rows/:id/{arm,off,ceiling}`, each with its step-up
  behaviour, green on `main`.
- [ ] **Task 2: extract and register.** Reuse `rungMoveVerdict`, `modelClassVerdict`, `accountSetVerdict`,
  `consentDoorVerdict`, `decideRowArm`, `decideRowOff` and `decideRowCeiling`; extract only the acts, each of which takes
  the serialiser itself as its door does.
  - `overlord.running`: designate takes `model` and `accountPools` from the paste's `overlord.modelClass` and
    `overlord.accountSet`, or the live values when the paste leaves them out; the door mints the workspace id itself.
    Designate widens and retire narrows (`designation`). Both ask the step-up every time, and keep it. Both are yours
    alone, so neither is ever an Overlord act.
  - `overlord.autoStart`: on asks the step-up; off narrows.
  - Each writer's `stepUp` is its door's rule: `decisionStepUp` for the decision doors (arm always), the rung door's for
    a rung.

  Planner cases through the real writers: a rung down applies with no step-up; a rung up needs `confirm`; arming a gate
  narrows and still asks the step-up; a ceiling raised widens; retire asks the step-up.

### S8. The Overlord's acts and its settings doors (`settings-4`): needs the `overlord` coordinator's agreement before dispatch

**Claims:** `shared/overlord.ts`, `shared/ledgers.ts` (`ItemAction`), `server/src/coord/overlordDoors.ts`,
`server/src/coord/overlordSettingsRoutes.ts` (new), `server/src/coord/settingsItem.ts` (new),
`server/src/coord/ledgersRoutes.ts`, `server/src/server.ts` (registration), `server/src/auth/gate.ts` (`EXEMPT` rows),
`server/test/auth-gate.test.ts`, `server/test/overlord-act-catalogue.test.ts`,
`server/test/overlord-act-compensators.test.ts`, `server/test/overlord-act-ceiling.test.ts`,
`server/test/sim/actCatalogueSets.ts` (`TABLE_5`), `server/test/overlord-doors-census.test.ts`,
`server/test/overlord-op-key-no-header.test.ts`, `server/test/box-token-census.test.ts`, `ccd/ccrc-api` (the Overlord's
rows), `CLAUDE.md`, `docs/manual/README.md` (the auth paragraph), `pwa/src/ledgers/**` (the item's tap), tests.
`ccd/overlord-skill/SKILL.md` only if that programme's coordinator asks. Not the `overlord-v1` word tests: that word
does not change.

| New file | Ring | Context |
|---|---|---|
| `server/src/coord/settingsItem.ts` (the item's verdict: actors, done note, decline note; `switchItem.ts`'s shape) | L1 | C5 |
| `server/src/coord/overlordSettingsRoutes.ts` (the reader, propose and change doors) | L4 | C5 |

The interface below is the one the `overlord` coordinator ruled on in its call 5428, which answered the four questions
this plan had put to it (the proposal rung, `change-setting` and O1, the doors' shape, the critical list). Each answer
took the narrow reading, so nothing below is conditional.

- **Act rows.**
  - `'propose-setting'` asks the operator for a settings change. `routeOrPropose`'s shape with `rungs: ADVISE_UP`, like
    every `propose-*` row: refused at `chat`, a one-tap proposal at `advise` and `full`. Its ceiling group is `proposal`.
    Table 8's "a one-tap proposal at every rung" is read as R22 reads the dispatch cap: at any rung where the Overlord
    acts, it never does more than propose (G20; call 5428). A reading, not a departure.
  - `'change-setting'` performs one narrowing change. Its fields: class none (`classes: []`),
    `reversibility: 'compensable'`, a new compensator `'operator-setting'` whose door is `POST /api/settings/apply`,
    `rungs: ADVISE_UP`, a new ceiling group `setting` with `perProgramme: null` and `all: 6`, and
    `leastStrength: 'attributed'`; every act is journalled. Class none holds only because the act's reach is narrow
    (call 5428): an entry that is not under D-8126's O1, not on the critical list (G19) and not yours alone. So it
    excludes every Automation row (stall watch, collect lane, scope sweep, delegation adopt, `lane-arm`, pane scope stop
    and the rest of `retiring.automation.*`), which the Overlord design reads as O1's "writing live box config"; every
    change whose writer's `stepUp` is true; and every yours-alone entry. A narrowing of any of them raises an item.
    Item 1167, raised to the operator and not blocking, asks whether the Automation exclusion stands, and recommends that
    it does. It is the one thing that could widen this act in a later wave; this plan builds no branch for it.
- **Doors.** One act per door (call 5428): the propose door journals only `propose-setting` rows, the change door only
  `change-setting` rows, and no door journals a second kind. A new server word, `overlord-settings-v1`, which no existing
  door uses, gates the settings doors; `overlord-v1` does not change.
  - `GET /api/overlord/settings` is a reader door (act `read`, not fenced, under a read ceiling).
  - `POST /api/overlord/settings/propose` is a write door with its own fenced row, act `propose-setting`.
  - `POST /api/overlord/settings/change` is a write door with its own fenced row, act `change-setting`, one change per
    call.
  - Each checks the box token in its own `onRequest`, checks attribution, then asks the Overlord gate with its row's
    key. Each row goes into `server/src/coord/overlordDoors.ts#OVERLORD_DOORS`, `TABLE_5` and the two door censuses,
    with an `EXEMPT` row in `auth/gate.ts`. The box-token census reads `overlordSettingsRoutes.ts` as a lane source of
    its own, with a hand-kept `OVERLORD_SETTINGS_LANES`, checked in both directions, and CLAUDE.md gains the sentence.
    `ccd/ccrc-api`'s overlord group gains one box-token row per door: `overlord settings show`,
    `overlord settings propose` and `overlord settings change`.
- **Per line.** The Overlord plans a proposal with S2's planner (through its reader door), then:
  - a narrowing line on an entry `change-setting` admits goes to the change door, and is applied as an act when the
    cell allows it;
  - every other line goes to the propose door, which raises one `settings` item: ordinary, spend, widening, yours alone
    in either direction, an Automation row, a line whose door asks the step-up, and a narrowing the cell refused;
  - a `secret` line raises a `secret` item and nothing else.
- **Item action.** `{ verb: 'settings'; changes: SettingsChanges }`. The operator's tap plans it as a changes body, each
  line guarded by its own `from`, then applies it through Apply's own body, with the step-up when the plan asks it. A line
  whose key moved since the proposal is reported `moved` and the rest apply. The decline closes the item with a note.

- [ ] **Task 1: the catalogue rows, red first.** Add `propose-setting` and `change-setting` to `TABLE_4` in
  `overlord-act-catalogue.test.ts`, the compensator to its test, and the ceiling group to `TABLE_5` in
  `server/test/sim/actCatalogueSets.ts`. Then add them to `shared/overlord.ts`. D-8126's class test holds unchanged.
- [ ] **Task 2: the three doors and the item.** Tests:
  - a token holder that is not the Overlord is refused `not-the-overlord`;
  - at `chat` the propose door is refused, like every `propose-*` row;
  - at `advise` a narrowing on an admitted entry is applied and journalled as a `change-setting` act;
  - a narrowing of the stall watch becomes an item;
  - `change-setting-reach.test.ts`: no Automation row, no yours-alone entry and no entry whose writer asks the step-up is
    reachable by the change door. It walks the catalogue, so a new Automation entry that the act admits reds it;
  - the propose door writes no `change-setting` row and the change door no `propose-setting` row;
  - an account pool narrowing, which is yours alone, becomes an item;
  - arming a decision gate, which narrows but asks the step-up, becomes an item;
  - an ordinary, spend or widening change raises one `settings` item and applies nothing;
  - the operator's tap applies the item, with one step-up for a widening;
  - a key that moved between the proposal and the tap is reported `moved` and the other lines apply;
  - a proposal for a key with no writer raises a "do it there" item.

### S9. The installer reads a settings file (`settings-5`)

Planned against `main` after #4861 lands. #4861 changes `install.sh`'s profile step (`_bs_profile`) and its final doctor
step (step 10). S9 adds a flag beside `--yes` and a step after the install, so it rebases onto those lines rather than
conflicting with them.

**Claims:** `install.sh`, `ccd/ccrc` (`cmd_install` passes the file on), `server/test/install-bootstrap.test.ts`,
`server/test/install-settings-file.test.ts` (new), `docs/manual/README.md`.

- [ ] **Task 1: the flag.** `--settings <file>` and `--box <key>` (bash 3.2): read once, before the plan. The bootstrap
  asks no question the file answers. Before install no node id exists, so the box entry is chosen by G18's role rule:
  the single entry whose `role` equals `--role`, or, with no `--role`, the single entry in the file. Its `role` answers
  `--role`, and the other box's `address` answers the pairing question. Zero or several matches stop with exit 2, naming
  the entries. An unreadable file or a bad document stops before any change (exit 2), naming the problem and never a
  value. Tests with a pty: a file with one entry asks no role question; two entries of one role refuse, naming both;
  `--box` picks one.
- [ ] **Task 2: the box keys.** After the install converges and before the finish, run `ccrc settings apply <file>
  --box-only` with the same `--box` when one was given, which now resolves by node id first (G18). The console-side
  lines are written as a `SettingsChanges` file, each `from` the catalogue's default (a fresh box holds the defaults),
  and printed as "apply this in the console once you have signed in". Sign-in is dark on a fresh box, so Apply would
  refuse there. Test: a fixture file sets this box's session slice memory and leaves the rest in the changes file.
- [ ] **Task 3: the bash 3.2 scan** (`install.sh`'s scan test) passes with the new code.

### D2. The defaults rest (`defaults-2`)

**Claims:** `ccd/ccd` and `ccd/ccrc`. In them: `_launchd_class`, byte-identical in both; `_project_origins_dir`, in
`ccd/ccd`; `_inst_agent_env`, in `ccd/ccrc`. Also `ccd/history/lib.mjs` (through the history coordinator: it is gate
code), `server/src/coord/digest.ts`, `server/src/coord/hibernate.ts`, `ccd/ccrc-doctor-checks` (snapshot posture),
`deploy/` templates and `server/test/settings-defaults-census.test.ts`.

Its seven items are wave 6's carry list (`docs/superpowers/programs/effortless-install/bundles-2.md`, "Carried to
defaults-2"). Each item is red first in `settings-defaults-census.test.ts`. An item leaves the `OWED` list when install
writes its file, and the pinned list moves with it.
1. `launchd-class` and `project-origins`: readers skip comment lines, then install templates them.
2. `history-max-gb`: the history library skips comments. The history coordinator rules on the change first.
3. `digest-hour` and `hibernate-after-hours`: the server readers read an all-commented file as absent, then install
   templates them.
4. `snapshot-posture`: a commented template, and an all-commented file reads as "not stated" (WARN, never FAIL).
5. `agent.env` on a fleet install with no terminal: written token-less, and doctor and the agent read a token-less file as
   "not paired", never as a crash.
6. `deploy.env`: `rollout` seeds a commented template on the deploying machine.
7. The server's own `$REG` value files: a census over `shared/switches.ts` and the `*_FILE` constants joins the scan.

## 5. The two defaults tickets

| Ticket | Decision | Why |
|---|---|---|
| `defaults-1` | Met by #4522 (wave 6). No settings wave carries it. S1's census arm (d) adds the one part this programme's document owns: every catalogue entry has a defined default | Wave 6 shipped its ruling's text: a census of every file a reader reads (`settings-defaults-census.test.ts`, about 170 names), a commented `ccrc.env` with every default, and `ccclip.env`. Its owed rows were split off as `defaults-2` by the coordinator's call 4036. The coordinator closes the ticket on that evidence |
| `defaults-2` | A wave of its own, D2, after programme wave 14 and #4861 | Its files are `ccd/ccd`, `ccd/ccrc`'s install and platform regions, the history library (gate code, through the history coordinator) and two server readers. No settings wave touches any of them except `ccd/ccrc`, in other hunks. #4861 changes `settings-defaults-census.test.ts`, `ccd/ccd` and `ccd/ccrc`, so D2 waits for it. Folding it into S1 would make S1 wait for wave 14 and the history coordinator, for no shared interface. The five hand files it templates are still read and removed by the audit, so the catalogue keeps them under `retiring.handFiles.*`, read only (spec D8) |

*Table 5. The defaults tickets.*

## 6. Coordination outside this programme

- **S7, S8 and the `overlord` programme.**
  - S7 changes `overlordRoutes.ts` and `decisionModelRoutes.ts`, where that programme's waves are often in flight. Its
    dispatch waits for those claims to clear, and needs no other agreement.
  - That programme's coordinator ruled on S8's four open questions in its call 5428: `propose-setting` refused at
    `chat`; the Automation rows excluded from `change-setting` (item 1167 asks the operator, without blocking, whether
    that stands); two write doors with one act each and a new server word; the interim critical list. Before S8 is
    dispatched, this programme's coordinator sends that coordinator the final S8 block (section 4, S8) for agreement on
    the rest: the two act rows, the compensator, the ceiling group (values `null` and 6), the three door rows, their
    `ccrc-api` rows and the `settings` item action.
  - The critical list (G19): when `OVERLORD_CRITICAL` ships, a later wave re-points S1's arm (i) at it.
- **S9 and wave 13 (#4861).** S9 is dispatched only after #4861 merges, against that `main`. It depends on #4861's
  `_bs_profile` and step 10 only by position. If #4861 changes shape before merging, S9's brief re-reads it.
- **D2, wave 14 and #4861.** D2 is dispatched after both, since all three change `ccd/ccd`, and #4861 also changes the
  defaults census.

## Deviations found

- **D-9650** (the spec's Example 1 and Table 4, `fleet.releaseMirror`). The release mirror is
  `boxes.<node>.releaseMirror`, one per box, shown as its origin and changed there.
  - Measured: `CCRC_RELEASE_BASE_URL` is a per-box key in `CCRC_SETTINGS` (`BOX_SETTINGS_TABLE` class `origin`), read by
    each box's own updater.
  - A fleet key would need a second writer to keep two files equal, which D1 rules out.
  - The spec's §6 already keeps an address off the closed list, so the key stays "Do it there".
- **D-9651** (the spec's §6, "a token the server mints and the box re-proves"). The `settings` op carries the value Check
  read (`--expect`). The box refuses `moved` when its file holds anything else.
  - The agent link already authenticates the server. What needs re-proving at write time is the value, not the caller.
  - The precedent tokens, the `ws-*` ones, are state bindings minted by a read-only audit verb on the box: the same
    compare-and-set shape as `--expect`. A server-minted secret the box could check would be the box token itself.
  - Reviewers check that no write runs without `--expect`. S5's test pins the refusal.
- **D-9652** (the spec's §6, the verb "refuses ... without a terminal" and is reached "through the installed direct
  entry"). The installed direct entry is `ccd`'s, and `settings set` is a `ccrc` verb. The agent op runs it the way it
  runs `ccrc account`, `ccrc models` and the test box's admin verb: the absolute launcher, no terminal, with
  `--from console`.
  - That form keeps both session refusals (`_ccrc_session_refuse`), drops only the terminal test of
    `_ccrc_operator_only`, and requires `--expect`. `account`, `models` and `update --from pwa` carry no in-verb session
    refusal at all, so this form is stricter than they are.
  - `--from` names the caller, as `ccrc update --from pwa` names the console.
  - The classifier, the child deny file and the hook still refuse `settings set` and `settings apply` in every form to
    every session. Like every operator-only check, this is a speed bump, not a wall.
- **D-9653** (the spec's Table 8, its decision-gate examples: "a decision gate back to shadow" narrowing, "a gate armed"
  widening). `main`'s `server/src/coord/decisionLines.ts#decisionRowDirection` governs, all six rules, through
  `authorityDirection`: arming a gate narrows what passes, and an armed or held gate back to `shadow` or `off` widens.
  - The spec also says gates go through `authorityDirection` and never a second rule, so it cannot hold both; `main`'s
    rule is the one the Overlord's journal already decides with.
  - A decision line's step-up is its door's own rule (`decisionStepUp`: arm and a key put always ask; off and ceiling
    ask when the move widens). Direction never lowers it, so arming keeps its step-up, and a change whose door asks the
    step-up is never an Overlord act (S8).
- **D-9654** (the spec's Table 4 and §6, the test box's connection settings as file keys). In version 1 the 12 fleet-host
  keys, the ssh port and the login (the `key` sub, a step-up connect act) and the 32 box-side keys (`settings-box`) stay
  with their existing doors, "Do it there". Export shows them read-only, with their values or `{set}` as today, and the
  census names every one.
  - A file write of a fleet-host key would land in `ccrc.env`, which wins over `testbox.env` and makes `settings-fleet`
    refuse `key-in-ccrc-env`: a second writer that silently disables the card's own door (D1).
- **D-9655** (the spec's Table 8, approvals on a single box as a widening that "Needs your confirmation", and §4's closed
  "Do it there" list, which does not name it). `fleet.approvalsOnSingleBox` is shown and planned "Do it there".
  - Its only switch is the hand file `~/.ccrc/approvals-single-box`, read by `approvalsign.ts`, with no door. A writer
    would be a new writer of a file whose only writer today is the operator's own hand on that box.
- **D-9656** (the spec's §4, "the page refuses while sign-in is dark"). Check, `POST /api/settings/plan`, answers while
  sign-in is dark; Apply refuses `auth-off`.
  - Check changes nothing and reads only what `GET /api/settings` already shows. Refusing it would hide the plan of a
    fresh box, where sign-in is dark until the operator arms it.
- **D-9657** (the spec's Table 4, Example 1 and Table 8: `privacy.historyCapture`, `fleet.publishToVendorApp` and
  `accounts.<id>.fastTier`). The three are left out of version 1 as named exclusions.
  - Each is a hand file or marker with no door: `~/.ccrc/history-off` and `~/.ccrc/remote-control` on the fleet box, and
    a lane's `bridge-service-tier-fast` marker. None has a server reader, so not even a read-only line could show it
    truthfully. Each joins the document when its door ships (the audit's toggles).

## Where things stand

### Agreed

- The spec, D1 to D8, approved 2026-12-09; D7 superseded by item 1075 (this programme builds it).
- Review 5926's rulings (fix round 1): `main`'s decision-gate direction, the test box's keys, approvals on a single box,
  Check while dark and the three exclusions are recorded as D-9653 to D-9657.
- The `overlord` coordinator's call 5428 on S8: the proposal rung, `change-setting`'s reach, the doors' shape and the
  interim critical list.

### Waiting on you

- Item 1167 (not blocking): whether the Automation rows stay out of the Overlord's `change-setting`. The plan builds the
  exclusion.
- The coordinator:
  - adds the four new tickets;
  - closes `defaults-1` on #4522's evidence;
  - sends the `overlord` coordinator the final S8 block for agreement before dispatch.

### Later

- The Overlord applying ordinary changes itself at `full`, by its own ruling (spec, Later).
- `privacy.historyCapture`, `fleet.publishToVendorApp` and an account's fast tier join the document when each gets a
  door (D-9657).
- The test box's keys get a writer through their own door (D-9654).
- Rebasing a stale paste onto the live document; a history of applied documents.
