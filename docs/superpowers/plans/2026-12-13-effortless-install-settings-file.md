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
Measured against `main` at `30405740d7`. Revised after review 5926 (fix round 1) and review 5931 (fix round 2), whose
facts were re-measured on `main` at `531b51092d`.

## In short

- **Nine build waves, S1 to S9, plus D2 for the defaults rest** (section 2). The spec's five become nine:
  - Its second wave is three waves (S2, S3, S4). Some of the doors Apply needs already have a pure decider, which the
    writer reuses; thirteen decide inline in their route handler and are lifted first, under characterization tests
    (G3, Table 1). Most doors' acts are inline too, and each is extracted behind those tests; `lane-arm`'s act,
    `writeLaneArm`, is already shared and is reused as it is.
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
- **Eleven departures from the spec**, each a deviation (section "Deviations found"):
  - D-9650: the release mirror is a per-box key;
  - D-9651: the box op carries a compare-and-set, not a minted token;
  - D-9652: the console reaches `ccrc settings set` with `--from console`, not through the terminal-only entry;
  - D-9653: decision gates take `main`'s direction rule, not Table 8's examples;
  - D-9654: the test box's keys have no reader in version 1: Export points to the Test box card;
  - D-9655: approvals on a single box is "Do it there";
  - D-9656: Check answers while sign-in is dark;
  - D-9657: history capture, publish to the vendor's app and an account's fast tier are left out of version 1;
  - D-9658: two key paths follow `main`'s names where the spec's differ, and five keys `main` already owns are added;
  - D-9659: a stale answer's list of what moved is unknown once that export's snapshot is gone;
  - D-9676: marking a project public confirms, as making it private does, until S7 adds a reversed direction.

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
   moved when that export's snapshot is still held; once the snapshot has left the held map, or after a server restart,
   the list is unknown (D-9659), and Apply still refuses. A paste whose `revision` was deleted is refused
   `revision-missing`. It never applies over the change. (S2: `settings-apply-stale.test.ts`.)
2. **A secret pasted into a non-secret key** (a token typed into `releaseMirror` or a project name). The browser
   refuses any string the shared masker (`shared/redact.ts`, `redactCount`) counts as a secret, naming the key and never
   the value. The server refuses it again, and its refusal echoes no value. (The check is built in S1, run in the
   browser from S2; server check in S2.)
3. **A partial paste**: a document holding only `{"version":1,"revision":"…","overlord":{"rung":"chat"}}`. It plans one
   line and leaves every other key alone. A key set to `null` returns to its default (spec Table 3). A key set to
   `{"unreadable":true}`, an export's mark for a value it could not read, is refused `bad-value`. A missing account or
   project is left alone and never removed. (S2, S4.)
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
| The test box's keys | `shared/testbox-admin.ts`: `TESTBOX_HOST_KEYS` (16 fleet-host keys, family `testbox`, four of them the pairing keys) and `TESTBOX_BOX_KEYS` (the 32 box-side `omit` keys). The 12 fleet-host keys are written by the `settings-fleet` sub into `~/.ccrc/testbox.env`, the box-side keys by `settings-box`, the pairing keys by Connect, Replace and Disconnect only. The ssh port and the login are fields of the `key` sub, a step-up `connect` act. `settings-fleet` refuses `key-in-ccrc-env` for a key `ccrc.env` names. Their values are read only through the `testbox-admin` op's `status` sub (`server/src/testboxAdmin.ts`), which the Test box card asks. The 32 box-side keys are class `omit` with `roles: []`, and `cmd_settings` skips every `omit` row, so `box-settings.json` never holds them |
| Choice words of a box key | `BOX_SETTING_VALUE_WORDS` (`ccd/ccrc`, mirrored in `shared/api.ts`), five keys |
| The box view | `ccrc settings [--json] [--write]` records `~/.ccrc/box-settings.json` every five minutes; the server reads it in `server/src/update/boxSettingsLane.ts` (L4, a class) |
| The settings audit | No "How to ship it" step has merged. Every setting it removes is still read |
| The switchboard | `shared/switches.ts#SWITCHES`: 51 operator switches (registry markers, `coord.db` setting columns, `~/.ccrc` touch files), each with its storage, default, owning context and writer; 34 are `hand-only`. A setting-column row's `default` is a value word, except `overlord-auto-start`'s, which is prose ("on, unconfirmed until the operator confirms it"); a marker row's is prose (`absent: …`). The consent's stored states are `on` and `off`, and its read adds `unconfirmed` and `unmeasured` (`shared/overlord-consent.ts`); no door writes `unconfirmed` |
| The Automation doors | `POST /api/coord/{stall-watch,roll-idle,plain-auto-memory,coordinator-advisor,dispatch-abandon,run-close,collect-lane,scope-sweep,delegation-adopt,lane-arm,pane-scope-stop,caps,review-cap,reclaim-pause}` (`server/src/coord/routes.ts`) and `POST /api/coord/renewal-mode` (`server/src/continuity/routes.ts`). Their acts differ: most write a store and a feed row in the handler; `lane-arm`'s feed row is inside its shared act `writeLaneArm`; `scope-sweep` and `delegation-adopt` run a ccd verb behind `ccdCan`, re-measure and answer the real state; `pane-scope-stop` runs a ccd verb, records no feed row and answers `requested` |
| Doors that already decide in L1 | `decideStallSettings`, `decideCollectLaneBody` and `decideCollectLanePost`, `decideLaneArmBody` and `decideLaneArmPost`, `decideCaps`, `rungMoveVerdict`, `modelClassVerdict`, `accountSetVerdict`, `decideRowArm`, `decideRowOff` and `decideRowCeiling`, `consentDoorVerdict` (auto start), `decideDefault` (the default flow), `server/src/update/routes.ts#parseIntentBody` (the update intent) and `parseLinkingWrite` (`server/src/linking/policy.ts`; the linking route still refuses `override-private-public` inline) |
| Doors that decide inline | Thirteen: roll idle, plain auto memory, coordinator advisor, dispatch abandon, run close, scope sweep, delegation adopt, pane scope stop and renewal mode; the renewal backstop (`server/src/continuity/routes.ts`); the account pool door and the project pool door (`server/src/server.ts`); and the account `set` door's body check (`server/src/accounts/routes.ts`). The account `enable` and `disable` doors decide on the box, in the `account` op's verb |
| Where a door's act is | Inline in the route for most: a store write and a feed row. `lane-arm`'s act is already shared, `writeLaneArm`, which the route, the switch item and the quiz baseline door call |
| Other Settings doors | The update intent (`POST /api/updates/intent`, body keys `scope`, `channel`, `pinnedTag`, `auto`, `notify`); accounts (`server/src/accounts/routes.ts`); the account and project pool doors (inline in `server/src/server.ts`; the account door takes `pools`, and the store refuses more than one, `multi-pool-not-supported`); linking (`server/src/linking/routes.ts`); the renewal backstop (`POST /api/continuity/renewal-backstop`); the test box's remote switch (`POST /api/testbox/switch`) and its `testbox-admin` subs; the default flow (`PUT /api/flows/default`). An account's costliest class is the roster fact `fableBilling`, `included` or `credits` (`shared/rosterFacts.ts#FABLE_BILLINGS`) |
| The renewal settings | Renewal mode (`POST /api/coord/renewal-mode`, `{mode}`) defaults to `shared/continuity.ts#RENEWAL_MODE_DEFAULT` (`when-away`) when no row is written. The backstop door takes `{hour, zone}`, both required; a missing row reads `unavailable` (`server/src/continuity/continuityStore.ts#backstopRead`); its default is the migration-seeded row, `shared/renewal-readings.ts#BACKSTOP_DEFAULT` (hour 4, zone UTC) |
| The Overlord's settings | `POST /api/overlord/{rung,model,account-set,auto-start}`, `POST` and `DELETE /api/overlord/designate`, and `POST /api/decision-model/rows/:id/{arm,off,ceiling}`. The account-set door's field is `accountPools`. The model and account-set doors answer `not-found` when no designation row exists. A decision row's doors take `mode` (`shadow` or `armed`) with an optional `line`, `off`, and `ceiling`. Designate and retire ask the step-up every time. The rung door decides with `rungMoveVerdict`; the authority journal's direction is `server/src/coord/overlordAuthority.ts#authorityDirection`, which reads a decision row through `server/src/coord/decisionLines.ts#decisionRowDirection`. A decision door's step-up is `decisionStepUp`: `arm` and a key put always ask, `off` and `ceiling` ask when the move widens |
| The act catalogue | `shared/overlord.ts#OVERLORD_ACT_KINDS`, pinned whole by `server/test/overlord-act-catalogue.test.ts` (its `TABLE_4`); the ceiling groups' table `TABLE_5` is in `server/test/sim/actCatalogueSets.ts`. Rung cells are `chat`, `advise` and `full`; every act is refused at `off`. Compensators are four. Every `propose-*` row, `escalate` and `raise-item` are `ADVISE_UP`. There is no `propose-dispatch-cap`. The `live-box-act` row refuses at every rung (D-8126's O1) |
| The Overlord's door table | `server/src/coord/overlordDoors.ts#OVERLORD_DOORS`: one act and one server word per row (`overlord-v1` for most, `overlord-readers-v1` for the reader doors, and `continuity-v1`, `timers-v1` and `overlord-route-v1` for one row each; measured by S1, review 5935's A3) |
| How the Overlord reaches a door | It has no shell. The door process (`ccd/door-process.mjs`, its `DOOR_TOOLS`) gives it one tool per `ccrc-api` verb, and hands the fenced act key only to a fenced tool's child. A server word is spelled once, in `ServerCap` and `SERVER_CAP_MAP` (`shared/api.ts`). A reader door has a `READ_DOOR_MAP` row (`shared/operatorMessages.ts`) and a `READ_CEILINGS` row (`shared/overlordInbox.ts`) |
| The sizing precedent at install | `cmd_install` decides once whether this run is a box's first install (`INST_FRESH`: none of the install record, the build stamp and the tree). `_inst_sizing` writes `sized.env` on a first install (and re-derives one that exists), through `_sizing_write`, the same writer the operator-only `ccrc sizing apply` (`ccd/ccrc-sizing`) calls after its guard. On a box never sized it writes nothing and prints one line naming `sizing apply` |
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
| G3 | "Calls the existing door's own decision in-process" | The doors Table 1 names under "Doors that already decide in L1" have a pure decider; their writer reuses it and only the act is extracted. The thirteen it names under "Doors that decide inline" (and linking's one inline refusal) are each lifted into a pure L1 validator and an L4 act, behind characterization tests first. Never a second copy of a door's rule |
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
| G16 | Table 8's decision-gate examples | `main`'s `decisionRowDirection` governs: arming a gate from `shadow` narrows what passes; a row leaving `off` widens, so `off` to `armed` widens; an armed or held gate back to `shadow` or `off` widens. A decision line's step-up is its door's own rule (`decisionStepUp`), never derived from direction alone (D-9653). The gate's value is its row's mode, at the spec's `decisionModel.gates.<row>`; its ceiling is `decisionModel.ceilings.<row>` (D-9658). The armed line is not a key: arming from the document sends no `line`, so the door arms on the row's current admitted line or keeps the armed one (`decideRowArm`), and a line is changed on the Decision model card |
| G17 | The test box's keys in the document | No reader in version 1, and Export makes no test-box round trip. Export leaves out the 12 fleet-host keys, the four pairing keys, the ssh port, the login and the 32 box-side keys, and writes one "Do it there" pointer at `integrations.testBox` naming the console's Test box card. A paste naming any of them plans `do-it-there` (D-9654) |
| G18 | Which box entry a settings file's box keys are for (S9) | After install, the entry keyed by this box's node id (`~/.ccrc/node-id`) wins. Before install, or when no entry carries that id, the single entry whose `role` equals the install's role. Zero or several matches refuse, naming the entries, and the person passes `--box <key>`. Fills a silence |
| G19 | The Overlord's critical list (spec §5, "anything on the critical list") | No such list exists in code yet: the Overlord design's §7.5.1 (C81) puts it in `shared/overlord.ts` as `OVERLORD_CRITICAL`, shipping with the autonomy rung (R23). Until it ships, every entry of a kind C81 counts critical is yours alone in the catalogue: every dispatch cap and workers cap change and every spend entry (O2), secrets and access, accounts, and anything irreversible. S1's census arm (i) holds them, on the interim list call 5428 agreed. Fills a silence |
| G20 | Table 8's "a one-tap proposal at every rung" | The rungs a proposal can happen at are the rungs the Overlord acts at, `advise` and `full`; at `chat` it only talks. So `propose-setting` is refused at `chat` like every other `propose-*` row, as call 5428 agreed, and at `advise` and `full` it proposes and never applies. This fills a silence in Table 8 and departs from nothing |
| G21 | The spec's key names against `main`'s | A path keeps the spec's name unless `main`'s own door, switch or route forces another, and a key is added only where `main` already has an owner and a door for it (D-9658, which lists each). The rest keep the spec's names: `overlord.accountPools` (the account-set door's own field), `stops.coordinationPaused`, `stops.mailStopped`, `decisionModel.gates.<row>`, `accounts.<id>.costliestClassIncluded` (the roster's `fableBilling`, `included` as true) and `integrations.testBox`, and the agent op is `settings-write` |
| G22 | A stale answer whose snapshot is gone | The answer's `moved` is `null`, unknown, once the revision's snapshot has left the held map or the server has restarted. Apply still refuses `stale`: only the list is unknown, never the guard (D-9659) |
| G23 | A paste with no `revision` | Refused `revision-missing`: the spec's rule that Apply refuses a document whose revision is not the live one, read plainly. `SettingsPaste.revision` is required. Only a `SettingsChanges` body is guarded per key instead. Fills a silence |
| G24 | A value Export cannot read | Written `{"unreadable":true}`, with its path listed under `measured.unreadable`; that shape is refused in a paste. `null` keeps its one meaning, the default (spec Table 3). Fills a silence |
| G25 | The Overlord's account set in the document (S7's writer) | The designation stores `{pools, untagged}`. `overlord.accountPools` exports the named pools whenever the set holds any, untagged or not, and `"auto"` only for an untagged set with no named pools. A pasted list sets `pools` and leaves `untagged` as stored (carry 5924-r3 F8(c)), so the list Export shows is the list a paste round-trips (S1 as built, review 5952's F8). A pasted `null` or `"auto"` returns the set to its derived value, `{pools: [], untagged: true}` (spec Table 3); when that widens the pools, the line plans `confirm`, "Needs your confirmation" (spec Table 8). The coordinator struck this row's earlier "Do it there" half as a departure from those two tables (call 5496, review 5961's F5), so the departure count stays eleven. The revision cannot see an `untagged` flip: `{pools: [a], untagged: true}` and `{pools: [a], untagged: false}` export the same value (review 5959's F3). Fills a silence |

*Table 2. Gaps and the readings chosen.*

## 2. The wave split

| Wave | Ticket | Scope | Needs | Runs beside |
|---|---|---|---|---|
| S1 | `settings-1` | The catalogue, its census, the composed document and its revision, `GET /api/settings`, Edit as JSON with Copy all and Download | none | S5, D2 |
| S2 | `settings-2` | The port, the planner, the direction decider, `POST /api/settings/plan` and `/apply`, Paste, Check, Apply, Format and Reset; one writer, roll idle, to prove the path | S1 | S5, D2 |
| S3 | `settings-2b` (new) | The other Automation rows, the workers cap, the update intent's fleet fields and the renewal backstop | S2 | S4, S5, S6, S7, D2 |
| S4 | `settings-2c` (new) | Accounts (on or off, pool, costliest class) and projects (pool, treat as public) | S2 | S3, S5, S6, S7, D2 |
| S5 | `settings-3` | `ccrc settings set` (and `--from console`) and its guards: classifier, child deny, hook, SAFETY, for `settings set` and `settings apply` | none | S1 to S4, D2 |
| S6 | `settings-3b` (new) | The `settings-write` agent op (`show`, `set`) and its local arm, the box writer and the fresh box read (Export's too), `settings export` and `settings apply --box-only` | S2, S5 | S3, S4, S7 |
| S7 | `settings-4a` (new) | Writers for the Overlord's authority rows: rung, model class, account pools, designate and retire, auto start, decision gates (arm, off, ceiling) | S2 | S3, S4, S6 |
| S8 | `settings-4` | The `change-setting` and `propose-setting` act kinds; the Overlord's settings doors and their door tools; the `settings` item action | S6 (`ccd/ccrc-api`'s row count), S7; the `overlord` coordinator's agreement; act journal B's adoption and the act-writer caller table, both on `main` | S3, S4 |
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
  S6 --> S8
  AG["overlord coordinator<br/>agrees"] -.-> S8
  AJ["act journal B adopted<br/>and the act-writer caller table,<br/>both on main"] -.-> S8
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
| `server/src/settings/readings.ts` | S1, S2, S3, S4, S6, S7 | Each writer wave adds its owners' readers in their own section of `gatherReadings` (D-9665); S7 makes the account set's `untagged` part of the revised document (review 5961's F6). S3, S4, S6 and S7 run side by side, so the second to land merges `main` |
| `server/src/settings/direction.ts` | S2, S7 | In order: S2 builds it, S7 adds the reversed direction D-9676 allows (review 5961's F6) |
| `server/src/settings/routes.ts` | S1, S6 | In order: S1 registers `GET /api/settings` and the held snapshots; S6 reads them for its CLI |
| `shared/switches.ts`, `server/test/switches.test.ts` | S3 | One wave: moved from S2, call 5572 |
| `pwa/src/lib/api.ts`, `pwa/src/screens/settings/EditAsJsonSection.tsx`, `pwa/src/screens/settings/editAsJsonWords.ts` | S1, S2 | In order: S1 makes the page read only, S2 adds Paste, Check and Apply |
| `CLAUDE.md` | S1, S2, S5, S8 | S1 and S2 add door sentences, S5 a SAFETY bullet, S8 door sentences and the lane count words. S5 runs beside S1 and S2, so the second to land merges `main` |
| `docs/manual/README.md` | S1, S5, S6, S8, S9 | S1 and S8 the auth paragraph's exempt-but-authenticated names, S8 its lane count words; S5 and S6 the verb list; S9 the bootstrap's flags. Different paragraphs |
| `server/src/auth/gate.ts`, `server/test/auth-gate.test.ts` | S1, S2, S8 | In order. Each adds its route file to the test's `ROUTES` hand list and moves its `ROUTES.length` pin (422 on `main`); S1 and S8 add `EXEMPT` rows (S1's beside `GET /api/landing` in `EXEMPT_BUT_AUTHENTICATED`), S2 adds Apply to `FLAG_AWARE`, and S8 moves the lane count words in the test's title and `gate.ts`'s comments |
| `server/test/box-token-census.test.ts` | S1, S2, S8 | In order: S1 and S2 add `SETTINGS_DOORS`, which joins neither `SESSION_ONLY` nor the lane totals; S8 adds `OVERLORD_SETTINGS_LANES` to the lane lists, which moves the lane total from 135 to 138 |
| `server/test/rings/fastify-l4.data.ts` | S1, S2, S8 | In order: each new routes file gets its entry |
| `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` | S1, S2, S3, S4 | S1 the `settings/**` rows; S2, S3 and S4 file rows under their owners' contexts. In order where they meet; the later wave merges `main` |
| `ccd/ccrc` | S5, S6, S9, D2; #4861 | S5 adds the verb, S6 the two sub-words and the box write function after S5 lands, S9 `_inst_settings` and `cmd_install`'s flag after S6; D2 touches `_launchd_class` and `_inst_agent_env`, other hunks. #4861 changes `ccd/ccrc` too: whichever lands after it merges `main` |
| `ccd/ccrc-api`, `server/test/ccrc-api.test.ts` | S6, S8 | In order, S6 then S8 (Table 3). Both add rows to the one `ROUTES` table and move the test's row count (131 on `main`) and the table's own count words; S8 also adds its word's gate arm |
| `ccd/ccd`, `ccd/contexts.tsv` | D2; #4861 | D2 is dispatched after #4861 lands |
| `shared/api.ts` | S5 (`childDenyRules`), S8 (`ServerCap`, `SERVER_CAP_MAP`) | In order: S8 comes after S6, which comes after S5. Different hunks |
| `shared/agent-protocol.ts` | S6 | One wave |
| `server/test/settings-defaults-census.test.ts` | D2; #4861 | D2 is dispatched after #4861 lands |

*Table 4. Shared files. `shared/settingsCatalogue.ts` is S1's alone: later waves register writers and never edit it,
except S7's one edit, the reversed direction D-9676 allows (review 5959's F4).*

The counts this plan calls "on `main`" were measured at `764d9f1eab` (review 5935's A2): `ROUTES.length` 422, the
`ccrc-api` rows 131, the census's lane total 135 and the door tools 29. S1 measured all four again at its own base,
`1f4c44aae8`, and found them unchanged; S1 moves `ROUTES.length` to 423 and none of the other three. A later wave
re-measures each at its own base before it moves one.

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
  | { kind: 'pool' }                                     // as built (D-9666): one pool name or null, an account's or a project's
  | { kind: 'pools' }                                    // a list of pool names (POOL_NAME_RE)
  | { kind: 'release-tag' }                              // as built (D-9666): the update intent's pinned tag (`isReleaseTag`)
  | { kind: 'text'; max: number }                        // shown only; never on a write path
  | { kind: 'status' }                                   // secrets, and an is-set box key as built (D-9666): { set: boolean }
  | { kind: 'backstop' }                                 // { hour: 0..23, zone: an IANA name }, the backstop door's whole body
  | { kind: 'elsewhere' };                               // no reader in version 1: Export writes {"doItThere": place} (G17)
export type SettingLiteral = string | number | boolean | null | Readonly<Record<string, string | number>>;   // `null` as built: a pool's "none"
export type SettingDefault =
  | { kind: 'value'; value: SettingLiteral }             // a literal: a marker switch's entry (absent = false), the two
                                                         // listed setting-column exceptions of arm (d), renewal mode
                                                         // (`RENEWAL_MODE_DEFAULT`) and the backstop (`BACKSTOP_DEFAULT`)
  | { kind: 'auto' }                                     // measured or derived; "auto" in the document; every box key (F4)
  | { kind: 'switch' };                                  // a setting-column switch row's value word, read from SWITCHES
export type SettingDirection =
  | { kind: 'fixed'; cls: SettingClass }
  | { kind: 'order'; widening: SettingClass }            // a move later in the words, or a larger number, widens
  | { kind: 'designation'; widening: SettingClass }      // designate widens, retire narrows
  | { kind: 'authority'; move: 'rung' | 'account-set' | 'model-class' | 'decision-row'; widening: SettingClass };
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
export const UNREADABLE: { readonly unreadable: true };             // an export's mark for a value it could not read (G24)
export function entryFor(path: string): SettingEntry | null;       // matches the placeholders <node>, <id>, <name>, <row>;
                                                                    // any path under an `elsewhere` entry answers that entry
export function widestClassOf(entry: SettingEntry): SettingClass;   // `cls` for a fixed entry, its `widening` otherwise
export function ownerOf(entry: SettingEntry): SwitchOwner;          // the entry's owner, or its switch row's
export function restartOf(entry: SettingEntry): string | null;      // from BOX_SETTING_TABLE's `applies` for a box key
```

As built in S1: each literal union has its `Record<X, true>` map and derived list beside it (`SETTING_CLASSES`,
`SETTING_SECTIONS`; in `settingsDoc.ts` `DOC_PROBLEM_WORDS`, `PLAN_VERDICTS`, `APPLY_OUTCOMES`), as the wire-totality
ring requires; `SWITCH_CHOICE_WORDS` holds each setting-column switch's words, and the stall watch's include `follow`, its
default; `wordsOf(entry)` answers an entry's words for every word kind.

**`shared/settingsDoc.ts` (S1; L0, K).**

```ts
export const SETTINGS_DOC_VERSION = 1;
/** An export: every section present. `null` means the key holds its default (spec Table 3). A value Export could not read
 *  is `{"unreadable":true}` (`UNREADABLE`), and its path is also listed under `measured.unreadable`. */
export type SettingsDocument = { version: 1; revision: string } & Record<SettingSection, unknown>;
/** A paste: any subset of sections, and the revision of the export it came from, which is required (G23). `null` returns
 *  a key to its default; `{"unreadable":true}` is refused `bad-value`, unless the live value is that mark (D-9690). */
export type SettingsPaste = { version: 1; revision: string } & Partial<Record<SettingSection, unknown>>;
/** A changes file (S8's item, S9's console-side lines): no revision; each change guarded by its own `from`. */
export type SettingsChanges = { version: 1; changes: readonly Change[] };
export interface DocProblem { readonly path: string; readonly word: 'not-json' | 'version' | 'revision-missing' | 'unknown-key' | 'bad-value' | 'secret-value' | 'secret-shape' | 'too-large'; readonly at?: { line: number; column: number } }   // `too-large`: D-9689
export function checkDocumentText(text: string, live?: SettingsDocument): { ok: true; paste: SettingsPaste } | { ok: true; changes: SettingsChanges } | { ok: false; problems: DocProblem[]; more?: number };   // `live`, `more`: D-9690, D-9689
export interface Change { readonly path: string; readonly from: unknown; readonly to: unknown }   // `to` may be `null`: back to the default
export function changesOf(live: SettingsDocument, paste: SettingsPaste): Change[];   // present and different only; stops, measured and an `elsewhere` pointer skipped
/** The resolver, pure: `null` (and `"auto"` on an `auto` entry, F2) becomes the entry's default before any writer's
 *  `check` and `stepUp` run. L4 calls it first; no writer re-derives a default. A box key is an `auto` entry (F4), so no
 *  default is read and nothing is unmeasured. */
export type Resolved = { readonly value: unknown } | { readonly clear: true };   // `clear`: an `auto` entry's override removed
export interface ResolvedChange { readonly path: string; readonly from: unknown; readonly to: Resolved }
export function resolveChange(change: Change, entry: SettingEntry): ResolvedChange;
export type PlanVerdict = 'applies' | 'confirm' | 'restart' | 'do-it-there' | 'refused' | 'moved';
/** `from` and `to` as built (review 5989's F2): only a line that will write carries them, `applies`, `confirm` and
 *  `restart` (`WRITTEN_VERDICTS`, `server/src/settings/planner.ts`); a `refused`, `moved` or `do-it-there` line carries
 *  neither, so no refusal echoes a pasted value. */
export interface PlanLine { readonly path: string; readonly from?: unknown; readonly to?: Resolved; readonly verdict: PlanVerdict; readonly cls: SettingClass; readonly yoursAlone: boolean; readonly stepUp: boolean; readonly why: string | null; readonly warning: string | null; readonly place: string | null }
/** `stale.moved` is `null` when the list is unknown: the revision's snapshot has left the held map, or the server restarted (D-9659). */
export interface SettingsPlan { readonly revision: string; readonly stale: { readonly moved: readonly string[] | null } | null; readonly lines: readonly PlanLine[]; readonly stepUp: boolean }
export type ApplyOutcome = 'applied' | 'unchanged' | 'refused' | 'moved' | 'unmeasured' | 'skipped';
export interface ApplyLine { readonly path: string; readonly outcome: ApplyOutcome; readonly detail: string | null }
export interface SettingsApplyAnswer { readonly lines: readonly ApplyLine[]; readonly live: SettingsDocument }
```

`checkDocumentText` is the browser's check and the server's first check: JSON, `version`, a paste's `revision` present
(`revision-missing`), every key known to the catalogue, each value's shape, `{"unreadable":true}` refused in a paste
where the live value reads,
`secrets.*` status only, and no string value that `redactCount` counts as a secret. It never echoes a value. With `live`
(D-9690), a key the live document holds skips the key scan, a value equal to the live value skips the value scan, and
`{"unreadable":true}` is accepted where the live value is that same mark; a text past a size, depth or width cap (a key's
own path, a string's length and a whitespace run in a key or a string included) is refused `too-large` before the walk and
before any masker call, in two passes over the text and one over the changes lines' paths, and the check keeps the first
100 problems it found and counts the rest in `more` (D-9689).

`documentValue(entry, v)`, beside `resolveChange` in `shared/settingsDoc.ts`, is the one reader of "`null` means the entry's
default": a `value` entry's literal, a `switch` entry's row default from `SWITCHES`, and `"auto"` for an `auto` entry.
`resolveChange`, the planner, the direction, the export's `defaultOf` and the roll idle writer call it, and none of them
spells the rule (review 5989's F5, call 5594; a single-definition case reds on a second spelling).

`resolveChange(change, entry)` turns a `null` into the entry's default: a `value` entry's literal, a `switch` entry's row
default from `SWITCHES`, and an `auto` entry's `{clear:true}` (for `null` and for `"auto"` alike), which its writer turns
into its own act (for a box key, the line is removed from `ccrc.env`, so the sized layer or the built-in default answers
again). It reads no box default, so nothing it answers is unmeasured (review 5935's F4, as built in S1). A resolved change
whose value equals the live one is dropped: it plans no line.

**Two guards against a moved key, and which body each governs.**
- A paste (`SettingsPaste`) carries the revision of the export it came from. Apply refuses the whole paste `stale` when
  that is not the live revision (listing what moved when it can, D-9659) and `revision-missing` when there is none. It
  then plans line by line, and refuses `has-refused` while any line is refused.
- A changes body (`SettingsChanges`: S8's item, S9's console-side lines) carries no revision. Each line is guarded by its
  own `from`: a line whose key's live value is not its `from` is reported as its own `moved` outcome, a line its owner
  refuses as its own `refused` outcome, and every other line applies. `has-refused` is a paste's refusal only.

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
  /** The owner's decider over one resolved change, with the live view the writer reads. A warning is not a refusal: it becomes the line's `warning`. */
  check(change: ResolvedChange): Promise<OwnerCheck>;
  /** The door's own step-up rule for this change. The planner ORs it with the direction's; direction never lowers it. */
  stepUp(change: ResolvedChange): boolean;
  /** Writes one change through the door's act. Refuses `moved` when the live value is not `change.from`, checked inside the door's own hold. */
  write(change: ResolvedChange, actor: RecordedActor): Promise<WriteResult>;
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
`planSettings(input: { live: SettingsDocument; body: SettingsPaste | SettingsChanges; changes: readonly ResolvedChange[]; written: ReadonlySet<string>; checks: ReadonlyMap<string, OwnerCheck>; stepUps: ReadonlyMap<string, boolean>; held: (revision: string) => SettingsDocument | undefined; authority: AuthorityView; decisionRows: DecisionRowsView }): SettingsPlan`
and `applyOrder(plan: SettingsPlan): readonly PlanLine[]` (narrowing first, then the rest, each group in catalogue order).
The catalogue lists `overlord.modelClass` and `overlord.accountPools` before `overlord.running`, so a paste that changes
them and starts the Overlord applies them first, and designate reads them live (S7).
L4 takes the changes (`changesOf` for a paste, the body's own for a changes file), resolves each with
`resolveChange(change, entry)`, which reads no default from a box, and gathers `checks` and `stepUps` by calling each
writer on the resolved change; the writers' deciders are the owners' L1 rules. The planner decides on
those verdicts and makes no call of its own. It decides a line in this order: an unreadable live value plans `refused`,
why `unmeasured` (review 5989's F4), then the class from the catalogue and the direction, then the writer. A `confirm`
line with no writer plans `do-it-there` with `stepUp` still shown, and Apply reports it `skipped` with its place, never
drops it.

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
- The class a plan line shows comes from `fixed`, or from the direction: narrowing when it narrows, the entry's `widening`
  class otherwise (`widestClassOf`).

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
`server/src/server.ts`, `server/src/auth/gate.ts` (the `EXEMPT` row), `server/test/auth-gate.test.ts` (`ROUTES`, its
`ROUTES.length` pin and `EXEMPT_BUT_AUTHENTICATED`), `server/test/rings/fastify-l4.data.ts`,
`pwa/src/screens/settings/EditAsJsonSection.tsx`, `pwa/src/screens/settings/editAsJsonWords.ts`,
`pwa/src/screens/settings/SettingsIndex.tsx`, `pwa/src/lib/routes.ts` (`SETTINGS_SECTIONS` gains the page),
`pwa/test/settings-frame.test.tsx`, `pwa/test/settings-screen.test.tsx`, `pwa/test/command-registry.test.ts` (their
section, row and `go-settings-*` lists), `pwa/src/lib/api.ts`, `server/test/box-token-census.test.ts`, `CLAUDE.md`,
`docs/manual/README.md` (the auth paragraph and its dual-credential reads), `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`
(the K row gains `settings/**`), the new tests below.

As built (review 5952's F23), S1 also changed files this list did not name, each under one of the wave's claims:
- the console's source: `pwa/src/fleet/settingsText.ts`, `pwa/src/screens/settings/SettingsFrame.tsx`, `sectionStatus.ts`
  and `settings.css` (the page's section id, and the document box's three-floor minimum);
- the console's pin tests: `pwa/test/app.test.tsx`, `command-layer.test.tsx`, `control-census.test.ts`,
  `literal-census.test.ts`, `settings-integrations.test.tsx` and `tap-targets.test.tsx`;
- the server's holder pins: `server/test/landing-words.test.ts`, `plain-auto-memory-route.test.ts`, `testbox-pins.test.ts`
  (also held by another run's claim; the task note) and four `server/test/single-definition/` area files
  (`switches-history`, `late-census`, `child-reclaim`, `ask-digest`).

| New file | Ring | Context |
|---|---|---|
| `shared/settingsCatalogue.ts`, `shared/settingsDoc.ts` | L0 | K |
| `server/src/settings/compose.ts`, `revision.ts` | L1 | K |
| `server/src/settings/readings.ts`. It reads each owner's existing reader: the coordination store's getters, the roster, the update intent, the decision model rows and the Overlord's settings. It declares a port, `BoxSettingsSource` (each box key's value and its `from` word, review 5935's F4: no default is read, because every box key's default is `{ kind: 'auto' }`), which `server.ts` fills from `boxSettingsLane`'s held reads (`boxSourceOf`); it never imports the L4 lane's value. It has no test box reader (G17), so Export makes no test-box round trip | L3 | K |
| `server/src/settings/routes.ts` | L4 | K |
| `pwa/src/screens/settings/editAsJsonWords.ts` | L1 | K |
| `pwa/src/screens/settings/EditAsJsonSection.tsx` | L4 | K |

The "legitimately different" record for the catalogue, stated in its header comment: `SWITCHES` and `BOX_SETTING_TABLE`
own each switch's storage, owner and default and each box key's display class, words and `applies`. The catalogue owns
only what neither holds: the document path, the class, the door, the place, yours alone and the audit step. Where a
switch or a box key is behind an entry, the entry names it and derives the rest (`ownerOf`, `restartOf`, `box-choice`,
`{ kind: 'switch' }`). A census pins that no entry restates what its switch row or box row holds.

- [x] **Task 1: the catalogue and its census.** Write `server/test/settings-catalogue-census.test.ts` first, with these arms:
  - (a) every `box` in the catalogue is in `CCRC_SETTINGS` (read with `ccrcSettingsNames`, `server/test/ccrcSettingsLine.ts`);
  - (b) every `CCRC_SETTINGS` key is a kept entry, a `retiring` entry or a `NAMED_EXCLUSIONS` key;
  - (c) every setting the audit keeps has an entry or a named exclusion. `AUDIT_KEPT` is a hand list in the test, taken
    from the audit's "Set-up (once)" and "Kept with a default" tables;
  - (d) every entry has a `default` and a `direction`, and every `order`, `designation` and `authority` direction has a
    `widening` class. An entry on a setting-column switch row has `{ kind: 'switch' }`, never a literal, with two
    exceptions the arm lists by name. First, an entry on a marker switch row has a literal `{ kind: 'value' }` (absent is
    `false`), because a marker row's default is prose. Second, `overlord.autoStart`, on the setting-column row
    `overlord-auto-start`, has the literal `"unconfirmed"`, which reads "on, unconfirmed until the operator confirms it":
    that row's default on `main` is prose too (`shared/switches.ts`), and this plan does not change the row. An entry
    with a `switch` carries no `owner`; an entry with a `box` uses `box-choice` for words and has no `restart` of its own.
    Every entry with a `box` has the default `{ kind: 'auto' }` (review 5935's F4: there is no `{ kind: 'box' }` default
    and no `boxDefault`), and the `box` keys of the entries the sizing layer fills are exactly `SIZED_KEYS`
    (`shared/sizing.mjs`); mutation: a sized key given a literal default reds it;
  - (e) every `retiring` entry has an `auditStep` from 1 to 12, except the read-only hand-file rows of D2, which name
    `defaults-2` instead;
  - (f) a `writable` entry with a `box` has `BOX_SETTING_TABLE` class `value` and a family other than `testbox`; every
    `is-set`, `origin` and `omit` box key is `never` or a named exclusion; every key of `TESTBOX_HOST_KEYS` and
    `TESTBOX_BOX_KEYS`, the ssh port and the login is a `NAMED_EXCLUSIONS` key whose reason names the Test box card, and
    the one `integrations.testBox` entry is `elsewhere` and `never` (G17);
  - (g) every row of `shared/switches.ts#SWITCHES` is named by an entry's `switch` or is a `NAMED_EXCLUSIONS` key, and
    every Settings door in the test's hand list `SETTINGS_DOORS` (the session-gated operator switches CLAUDE.md lists,
    the Overlord's settings doors, the decision-model row doors, the update intent, the renewal backstop, the test box's
    remote switch, the default flow, the accounts, pool and linking doors) is some entry's `door` or a named exclusion;
  - (h) every entry with a `box`, and every account, sign-in, sizing and update entry, is `yoursAlone`;
  - (i) the critical entries of G19 are `yoursAlone`: every dispatch cap and workers cap entry, every entry whose
    `widestClassOf` is `spend` or `secret`, every sign-in and box-token entry, every account entry, and every
    irreversible entry. The arm
    holds the cap and irreversible paths as a hand list, `CRITICAL_UNTIL_LISTED`, and its comment
    names `OVERLORD_CRITICAL` in `shared/overlord.ts` (Overlord design §7.5.1, C81, shipping with the autonomy rung, R23)
    as the list the arm is re-pointed at once it exists.

  Mutations to show red: drop one CCRC key from the catalogue; give a setting-column switch entry other than
  `overlord.autoStart` a literal default; mark an `origin` key `writable`; drop the entry of one switch row; clear
  `yoursAlone` on one box entry; clear it on the workers cap; give the workers cap's `order` direction the `widening`
  `ordinary`, which drops it out of arm (i)'s spend entries; drop one test box key from the named exclusions.

  Then write the catalogue:
  - every row of the spec's Table 4, with G4 to G8, G15, G17, G19 and G21 applied, in the spec's order, so
    `overlord.modelClass` and `overlord.accountPools` come before `overlord.running`;
  - every remaining `CCRC_SETTINGS` key under `retiring.<node>`, by its own name;
  - the test box as one `integrations.testBox` entry (`elsewhere`, `never`, the Test box card), and its keys as named
    exclusions (G17);
  - the placements of Table 6 below.

| Switch or door | Placement |
|---|---|
| `overlord-auto-start` (`POST /api/overlord/auto-start`) | `overlord.autoStart`, writable, S7 (D-9658). Its words are the consent's read, `on`, `off` and `unconfirmed`; its literal default is `"unconfirmed"` (arm (d)'s second exception). No door writes `unconfirmed`, so a `null` or `"unconfirmed"` pasted over `on` or `off` plans "Do it there" on the Overlord card, never a guessed `on` |
| The decision-model row ceiling (`POST /api/decision-model/rows/:id/ceiling`) | `decisionModel.ceilings.<row>`, writable, S7 (D-9658). The row's mode stays at the spec's `decisionModel.gates.<row>` |
| The update intent's `channel`, `auto`, `notify` and `pinnedTag` at fleet scope | `fleet.update.{channel,auto,notify,pinnedTag}`, writable, S3, yours alone (D-9658: each is a field of `POST /api/updates/intent`, `parseIntentBody`) |
| The update intent's per-node rows (`scope` other than the fleet) | Named exclusion: a per-node intent is one node's update state, set on the Updates screen |
| The renewal backstop (`POST /api/continuity/renewal-backstop`) | `retiring.continuity.renewalBackstop`, a `backstop` value `{ "hour": 4, "zone": "UTC" }`, writable, S3. Both fields go in one write, as the door requires. Not yours alone: it is the "retiring timing number" Table 8 names as Ordinary |
| The test box's remote switch (`testbox-remote-live`, `POST /api/testbox/switch`) | `retiring.testBox.remote`, writable with no writer in version 1, so it plans "Do it there" (the Test box card) |
| The default flow (`PUT /api/flows/default`) | Named exclusion: it names a flow by this server's own record id, so a document from another install would name another flow; set on the Flows page |
| `hand-only` switches the audit removes | `retiring.<switch>`, `read-only`, by their own names |
| `hand-only` switches that are stops (`coordinator-paused`, `mail-disabled` and their kind) | `stops.*`, read only: the spec's `stops.coordinationPaused` and `stops.mailStopped`, and `stops.reclaimPaused` for `reclaim-paused` (D-9658), each other stop by its marker's name |
| D2's five hand files (launchd class, project origins, history size, digest hour, hibernate after) | `retiring.handFiles.*`, `read-only` (spec D8: still read, removed by the audit) |

*Table 6. Placements for the switches and doors the spec's Table 4 does not name. Every other switch is named by
arm (g).*

- [x] **Task 2: the document's check.** Cases in `server/test/settings-doc-check.test.ts`:
  - `checkDocumentText('{')` answers `not-json` with line 1;
  - an unknown key answers `unknown-key`, naming its path;
  - `secrets.x = {"set":"yes"}` answers `secret-value`;
  - a fixture token shape in `projects.project-a.pool` answers `secret-shape`, and the answer's JSON does not contain the
    token;
  - a paste with one section and a revision types as `SettingsPaste` and is accepted;
  - a paste with no `revision` answers `revision-missing`;
  - `null` in a paste is accepted (back to the default); `{"unreadable":true}` in a paste answers `bad-value`;
  - an export's `integrations.testBox` pointer pasted back unchanged is accepted and plans nothing;
  - a `SettingsChanges` body is accepted as changes, with no revision;
  - `changesOf` returns only keys present and different, and none under `stops` or `measured`;
  - `resolveChange(change, entry)` turns `null` into a `value` entry's literal, a `switch` entry's row default, and an
    `auto` entry's `{clear:true}`; a `box` entry is an `auto` entry (F4), so it reads no default and nothing in it is
    unmeasured;
  - Export's spelling of a derived value is `"auto"` (review 5935's F2): `"auto"` is accepted on an `auto` entry and
    answers `bad-value` on any other, and `null` and `"auto"` on an `auto` entry, a box key included, both resolve to
    `{clear:true}`;
  - a test box key in a paste (`integrations.testBox.sshPort`, `retiring.node-1.CCRC_TESTBOX_POLL`) is accepted, and
    `changesOf` returns a change whose catalogue entry is the one `integrations.testBox` entry, `elsewhere` and `never`
    (F3 (v); D-9654 names the route).

  Mutations shown red: the secret-shape scan removed; `{"unreadable":true}` accepted; the revision made optional;
  `"auto"` accepted on any entry; `"auto"` not resolved to `{clear:true}`; a secret accepted in any shape; read-only
  rows planned as changes.
- [x] **Task 3: composition and revision.** `composeDocument(readings: SettingsReadings): SettingsDocument` in
  `compose.ts`, a pure function over what `readings.ts` gathered. An unreadable owner shows its keys as
  `{"unreadable":true}` plus a `measured.unreadable` list, never as a default and never as `null`. Box values come from
  the `BoxSettingsSource` port, which in S1 is the five-minute file. Tests:
  - a fixture of readings composes Example 1 of the spec, with G4 to G8, G17 and G21 applied (`null` where the spec's
    example holds a default);
  - moving a stop or a measured value leaves `revisionOf` unchanged;
  - moving `overlord.rung` changes it.

  As built (D-9665): `readings.ts` reads the owners listed in its header; a key whose owner it cannot call yet answers
  `unreadable` with the reason "no reader for it in this build (settings S1)", so Export shows `{"unreadable":true}` and
  lists it, never a guessed default. Mutations shown red: a default not exported as `null`; a derived value not exported
  as `"auto"`; a value outside its check passed through; a literal entry with no reader exported as `null`; the revision
  over stops; the revision's leaves unsorted.
- [x] **Task 4: `GET /api/settings`.** It takes a session or the box token (the CLI of S6 calls it through `ccrc-api`), the
  dual-credential shape of `GET /api/landing`, with its row in `auth/gate.ts`'s `EXEMPT` table. It answers the document
  and holds the revision's snapshot in a bounded in-process map (16 entries), which S2's stale answer reads. In the same
  commit: the census reads `server/src/settings/routes.ts` as a lane source of its own and keeps the door in a hand-kept
  `SETTINGS_DOORS`, checked in both directions, which joins neither `SESSION_ONLY` nor the lane totals; CLAUDE.md's
  box-token bullet gains the sentence among the dual-credential reads; the manual's auth paragraph names the route as
  exempt but authenticated; `auth-gate.test.ts` reads `settings/routes.ts` in `ROUTES`, moves `ROUTES.length` and lists
  the route in `EXEMPT_BUT_AUTHENTICATED`; `fastify-l4.data.ts` gains the file. Tests: armed with no credential, 401;
  with a session, 200 and a document `checkDocumentText` accepts; armed with the box token and no session, 200.
  As built (D-9664): CLAUDE.md's sentence stands beside the Kit doors' sentence in the box-token bullet, after "What does
  need saying here", not among the dual-credential reads, because the census reads every route named in that list as a
  counted box-token lane. Mutations shown red: the credential check removed; the snapshot not held; the held map
  unbounded.
- [x] **Task 5: Edit as JSON, read only.** The page shows the live document in a read-only `<textarea>`, with Copy all and
  Download (`overlord-settings.json`). A PWA test renders it from a fixture and checks that Copy all writes exactly the
  fetched text. A second test checks that the page offers no Paste yet.
  *As built (settings S1):* `pwa/src/screens/settings/EditAsJsonSection.tsx` (L4) and `editAsJsonWords.ts` (L1), section
  id `edit-as-json` just before Debug. A failed read, or an answer with no document, shows an error line and Retry, never
  an empty box. `pwa/test/edit-as-json.test.tsx` has five cases: Copy all, Download, no Paste, failed read, no document.
  The new section id also touched `settingsText.ts`, `SettingsFrame.tsx`, `sectionStatus.ts` and `settings.css`.

**Produces:** the catalogue, `UNREADABLE`, `ownerOf`, `restartOf`, `widestClassOf`, `checkDocumentText`, `changesOf`,
`resolveChange`, `composeDocument`, `revisionOf`, the `BoxSettingsSource` port, the held-snapshot map's
`held(revision)`, `GET /api/settings`.

### S2. The planner, Check and Apply (`settings-2`)

**Claims:** `server/src/settings/{ports,planner,direction,applyRoutes}.ts`, `server/src/coord/rollIdleDecide.ts` (new),
`server/src/coord/rollIdleAct.ts` (new), `server/src/coord/routes.ts` (the roll idle door only), `server/src/server.ts`,
`server/src/settings/readings.ts` (roll idle's reader, D-9665),
`pwa/src/screens/settings/EditAsJsonSection.tsx`, `editAsJsonWords.ts`, `pwa/src/lib/api.ts`,
`server/test/box-token-census.test.ts`, `server/test/auth-gate.test.ts` (`ROUTES`, its `ROUTES.length` pin, and Apply in
`FLAG_AWARE`), `server/test/rings/fastify-l4.data.ts`, `CLAUDE.md`,
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` (two file rows under C4), tests.

| New file | Ring | Context |
|---|---|---|
| `server/src/settings/ports.ts` | L2 | K |
| `server/src/settings/planner.ts`, `direction.ts` | L1 | K |
| `server/src/settings/applyRoutes.ts` | L4 | K |
| `server/src/coord/rollIdleDecide.ts` (the roll idle validator; a file row under C4, the owner `shared/switches.ts` names, beside `coord/rollTarget.ts`) | L1 | C4 |
| `server/src/coord/rollIdleAct.ts` (its act; a file row under C4) | L4 | C4 |

- **Task 1: moved to S3, its first task (call 5572).** `consolidation-path-guard.test.ts` (D-5855) refuses a diff that
  touches `shared/switches.ts` beside a `pwa/` path, and that guard is another programme's rule, so S2's PR, which carries
  Task 5's editor, does not edit the switch row. Until S3 lands, the row's default still reads `coordinators`: the
  document shows a seeded row as `all` (not `null`), and a `null` `from` means `coordinators` to both the planner and the
  roll idle writer (`decideRollWrite` reads the switch row's default, as the planner does). The S2 tests derive that word
  from the row, so they hold before and after S3's change.
- [x] **Task 2: roll idle, the proving writer.** Characterize `POST /api/coord/roll-idle`: a good body, a bad body and
  the feed row's text, green on `main`. Lift it into `decideRollTargets` (`rollIdleDecide.ts`) and `applyRollTargets`
  (`rollIdleAct.ts`). Register its writer for `retiring.automation.rollIdle`.
  - Add the reader for this wave's key in `readings.ts`, with a test that reds before it (D-9665, review 5959's F7).
- [x] **Task 3: the planner.** `server/test/settings-planner.test.ts`, red first, with these cases:
  - a revision mismatch gives `stale` with `moved` from `held`, or `moved: null` (unknown, D-9659) when nothing is held;
  - a changes body whose one line's `from` is not the live value plans that line `moved`, naming the key, and plans the
    other lines as usual;
  - a `null` or `"auto"` at an `auto` box key resolves to `{clear:true}` and plans one line, with no box read (the
    resolver reads no default, so no change is unmeasured);
  - a value the owner check refuses gives `refused` with the owner's words;
  - an owner check with a warning and no refusal gives `applies` with the warning on the line;
  - a writable path with no writer gives `do-it-there` with its `place`;
  - a `never` entry gives `do-it-there` with its `place`;
  - a narrowing gives `applies`;
  - `fleet.update.channel` `stable` to `dev` gives `do-it-there` with `stepUp: true` and class `widening` while no
    writer exists (class first, then writer);
  - a yours-alone narrowing gives `applies`, and a yours-alone widening gives `confirm`;
  - a writer whose `stepUp` says true makes the line ask the step-up even when the direction narrows;
  - a workers cap raised shows class `spend`, its entry's `widening`;
  - `applyOrder` puts narrowing lines first, and puts `overlord.modelClass` and `overlord.accountPools` before
    `overlord.running` when all three widen.

  `settingDirection` cases, red first, one per `decisionRowDirection` rule through `authorityDirection`; every gate
  fixture names the side it starts from: a decision gate `shadow` to `armed` narrows; `off` to `armed` widens; a ceiling
  raised widens; `off` to `shadow` widens; `armed` to `shadow` widens; a held gate let through widens; an armed line
  moved to one not strictly stricter widens. Also: a rung `advise` to `chat` narrows; retire narrows; a decision row
  neither the fold nor the decision model's read can measure answers `unmeasured`.
- [x] **Task 4: `POST /api/settings/plan` and `POST /api/settings/apply`.**
  - Plan is session-gated, answers while sign-in is dark (D-9656), and runs `checkDocumentText` and then the planner.
  - Apply holds the coordination serialiser for the re-plan only, then releases it. It refuses `auth-off` while sign-in
    is dark. It asks the account gate's step-up once when `stepUp`. It writes in `applyOrder`, outside the hold, and
    answers `SettingsApplyAnswer`, with the live document re-read. A `do-it-there` line is reported `skipped` with its
    place. A failed line does not undo earlier lines (Review Focus 4).
  - What Apply refuses depends on the body (section 3, the two guards). A paste is refused whole: `revision-missing`
    with no revision, `stale` on a mismatch, `has-refused` while any line is refused. A changes body is never refused
    whole for a line: a moved line is reported `moved`, a refused line `refused`, and the other lines apply.
  - Both doors join the census's `SETTINGS_DOORS`, with `server/src/settings/applyRoutes.ts` read as a lane source,
    `auth-gate.test.ts`'s `ROUTES` (Apply also in `FLAG_AWARE`, since it refuses `auth-off` dark; Plan answers dark and
    does not join it), `fastify-l4.data.ts`, and their CLAUDE.md sentence.

  Tests: `settings-apply-route.test.ts` (dark, armed, step-up asked once, a mid-run refusal, a `confirm` line with no
  writer reported `skipped`; a paste with one refused line is refused `has-refused` and writes nothing; a paste with no
  revision is refused `revision-missing`; a changes body with one moved line and one refused line applies the others
  and reports `moved` and `refused`), `settings-apply-stale.test.ts` (the moved key listed while its snapshot is held;
  after a seventeenth export evicts it, `moved` is `null` and Apply still refuses `stale`), and
  `settings-apply-serial.test.ts`: a fake writer whose act takes the coordination serialiser completes inside a bounded
  time, so Apply never nests a hold.
  `settings-writers-census.test.ts` pins that every registered path is a `writable` entry, so no writer can register a
  `never` or `read-only` key.
- [x] **Task 5: the editor.** Paste, Format, Check, Apply and Reset. The browser runs `checkDocumentText` before any
  request and refuses a secret by key name. The plan list shows the six verdicts in the spec's words, and a line's
  warning beside its why. Apply shows the step-up once. PWA tests: a pasted secret sends no request; a problem shows at
  its line and column; Check renders each verdict; Apply's answer replaces the text with the live document.
- **Known limits (review 6018's F5, F6 and F7, written down and not fixed).**
  - F5: the late census's literal-default arm (`server/test/single-definition/late-census.test.ts`) sees
    `entry.default.value` and a name bound to `entry.default`, but not `const { value } = entry.default`,
    `entry.default['value']`, or a default bound to a name and then indexed (`const d = entry.default; d['value']`). A
    second reader of "`null` means the entry's default" spelled one of those ways would pass it. S3 carries it as a
    must-close.
  - F6: `locate` places an array element at its first copy and an object key at its last, while `JSON.parse` keeps a
    repeated key's last copy. So a problem inside a repeated key's array can be placed at the line and column of the
    copy `JSON.parse` dropped. It is placement only: the problem's path and word are right, and nothing is echoed.
  - F7: a JWT split so that its header and payload make one dotted key, with the signature as that key's string value,
    is never read whole, since the key's path has no third dot and the value alone is the signature. The paste is
    refused `unknown-key`, not `secret-shape`, and the problem's path carries the header and payload unmasked (the
    answer hook's backstop reads the same `jwt` shape and does not mask them either). The signature, the secret half,
    never comes back. A JWT split across two keys, the split the spec names, is found and masked.

**Produces:** `SettingWriter`, `OwnerCheck`, `SettingWriters`, `registerSettingWriters`, `planSettings`, `applyOrder`,
`settingDirection`, the two doors, the serialiser contract and the writer contract for every later writer wave.

### S3. The Automation rows, the workers cap, the update intent and the renewal backstop (`settings-2b`)

**Claims:** `server/src/coord/routes.ts`, `server/src/continuity/routes.ts` (renewal mode and the backstop),
`server/src/update/routes.ts` (the intent's fleet fields), the new files below, `server/src/server.ts` (one registration
line), `server/src/settings/readings.ts` (the readers of the Automation and continuity rows it writes, the Shadow lanes
rows included, D-9665), `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` (file rows under C2, C3 and
C4), `shared/switches.ts` (the `roll-idle-targets` row, moved from S2 by call 5572), `server/test/switches.test.ts`, tests.
S3's PR touches no `pwa/` path, because `consolidation-path-guard.test.ts` refuses `shared/switches.ts` beside one.

One rule for S2 and S3: a new decider is its own L1 file, `<door>Decide.ts`, and its act is in an L4 file. Each file's
context is its door's owner on `main` (the owner `shared/switches.ts` names, or the directory's own context). A file in
`coord/` whose owner is not C5 gets a file row under its owner's context, as `coord/rollTarget.ts` has under C4.

| New file | Ring | Context |
|---|---|---|
| `server/src/coord/plainAutoMemoryDecide.ts`, `coordinatorAdvisorDecide.ts` (file rows) | L1 | C3 |
| `server/src/coord/launchSettingActs.ts`: the two acts above (file row) | L4 | C3 |
| `server/src/coord/scopeSweepDecide.ts` (file row) | L1 | C4 |
| `server/src/coord/workspaceSettingActs.ts`: the collect lane's act and the scope sweep's (file row) | L4 | C4 |
| `server/src/coord/paneScopeStopDecide.ts` (file row) | L1 | C2 |
| `server/src/coord/paneScopeStopAct.ts` (file row) | L4 | C2 |
| `server/src/coord/dispatchAbandonDecide.ts`, `runCloseDecide.ts`, `delegationAdoptDecide.ts` (under `coord/**`) | L1 | C5 |
| `server/src/coord/coordSettingActs.ts`: the stall watch's, dispatch abandon's, run close's, delegation adopt's and the workers cap's acts, and the `lane-arm` writer around `writeLaneArm` (under `coord/**`) | L4 | C5 |
| `server/src/continuity/renewalModeDecide.ts`, `renewalBackstopDecide.ts` (under `continuity/**`) | L1 | C3 |
| `server/src/continuity/renewalSettings.ts`: their acts (under `continuity/**`) | L4 | C3 |
| `server/src/update/updateIntentSetting.ts`: the intent's act; its decider is `parseIntentBody`, reused (under `update/**`) | L4 | C7 |

The doors: stall watch, plain auto memory, coordinator advisor, dispatch abandon, run close (three choices), collect
lane, scope sweep, delegation adopt, Shadow lanes rows (`lane-arm`), pane scope stop, renewal mode, the renewal
backstop, the caps' workers cap, and the update intent's `channel`, `auto`, `notify` and `pinnedTag` at fleet scope.
Each keeps its own gate: a door that refuses `live` while sign-in is dark refuses it from Apply too, through its own
decider. Renewal mode and the backstop have no switch row, so their entries carry a literal default:
`RENEWAL_MODE_DEFAULT` (`when-away`) for renewal mode, and for the backstop `BACKSTOP_DEFAULT`, `{hour 4, zone UTC}`, the
row the migration seeds. The backstop's entry is the door's whole body, `{hour, zone}`, both required, written in one
call. A missing backstop row reads `unavailable`, which composes as `{"unreadable":true}`, never as the default. The
characterization test pins all three.

- [x] **Task 0 (moved from S2, call 5572): the roll idle row's default.** `SWITCHES['roll-idle-targets'].default` reads
  `coordinators`, but the default in force is `'all'` (`CLAUDE_ROLL_TARGETS_DEFAULT`, D-8276). Add a `switches.test.ts`
  arm, red first, that the row's default equals `CLAUDE_ROLL_TARGETS_DEFAULT`, then correct the row. The migration's seed
  still spells `coordinators`; it needs no change, because `rollTargetsOf` reads a seeded row (never written by an
  operator) as the default. S2's roll idle tests derive the default from the row, so they stay green across the change
  (a seeded row then composes as `null`). Do this first: S2's commit `32efc2be08`, reverted on its branch, is the change.
- [x] **Task 1: characterize** every door above in `server/test/settings-automation-characterization.test.ts`, green on
  `main`.
- [x] **Task 2: extract.** Reuse the existing decider (`decideStallSettings`, `decideCollectLaneBody` and
  `decideCollectLanePost`, `decideLaneArmBody` and `decideLaneArmPost`, `decideCaps`) and extract only the act; for
  `lane-arm` the act is `writeLaneArm` already; for the update intent the decider is `parseIntentBody`. Lift a decider
  only for the doors with none (plain auto memory, coordinator advisor, dispatch abandon, run close, scope sweep,
  delegation adopt, pane scope stop, renewal mode, the backstop). The workers cap's act keeps the caps door's
  read-modify-write inside its own hold. A verb-backed writer
  (scope sweep, delegation adopt, pane scope stop) answers `applied` only for a state it re-measured, and `unmeasured`
  for `requested`.
- [x] **Task 3: register** each writer. Planner cases through the real writers:
  - collect lane `off` to `live` while sign-in is dark gives `refused` with the door's own words;
  - the workers cap up gives `confirm` (class `spend` from its `order` direction's `widening`, yours alone);
  - `fleet.update.channel` to `dev` applies after the step-up;
  - pane scope stop to `live` answers `unmeasured` until the marker is measured;
  - the backstop `{hour: 23, zone: "UTC"}` applies; a value with no `zone` is refused with the door's own words;
  - `null` on the backstop resolves to `BACKSTOP_DEFAULT`.
- [x] **Task 4: the readers.** Add the reader for this wave's keys in `readings.ts`, with a test that reds before it
  (D-9665, review 5959's F7).
- **The default census (review 6005's F5 (i)).** This wave adds its own writer files (its deciders and acts above) to the
  file list of the census that keeps one reader of "`null` means the entry's default"
  (`server/test/single-definition/late-census.test.ts`), and claims that file for the line.
- **Must close (review 6018's F5, carried from S2's known limits).** The census's literal-default arm also sees
  `const { value } = entry.default`, `entry.default['value']` and a default bound to a name and then indexed
  (`const d = entry.default; d['value']`), each with a CONTROL case that reds under the arm it adds.

### S4. Accounts and projects (`settings-2c`)

**Claims:** `server/src/accounts/routes.ts`, `server/src/accounts/rosterFactsDecide.ts` (new),
`server/src/accounts/settingWriters.ts` (new), `server/src/server.ts` (the two pool doors, and one registration line),
`server/src/poolSettingDecide.ts` (new), `server/src/poolSettingWriters.ts` (new), `server/src/linking/routes.ts`,
`server/src/linking/policy.ts`, `server/src/linking/settingWriters.ts` (new), `server/src/settings/readings.ts` (an
account's enabled and costliest-class readers and the projects' readers, D-9665),
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` (two file rows), tests.

| New file | Ring | Context |
|---|---|---|
| `server/src/accounts/rosterFactsDecide.ts`: the `set` door's body check, lifted (under `accounts/**`) | L1 | C1 |
| `server/src/accounts/settingWriters.ts`: on or off through the `account` op, whose verb decides on the box, so the writer's `check` has nothing to ask and a refusal is the line's write-time outcome; `accounts.<id>.costliestClassIncluded` through `set` as `fableBilling` (`true` is `included`, `false` is `credits`) | L4 | C1 |
| `server/src/poolSettingDecide.ts`: the account pool's and the project pool's validators (file row, C1) | L1 | C1 |
| `server/src/poolSettingWriters.ts`: the account pool through the pool edge writer, the project pool through its ccd verb (file row, C1) | L4 | C1 |
| `server/src/linking/settingWriters.ts`: treat as public through the linking door's override. Its decider is `parseLinkingWrite`, reused, and the route's one inline refusal (`override-private-public`) is lifted into `policy.ts` beside it | L4 | C4 |

The test box's keys have no reader and no writer in version 1 (D-9654): they stay with their own doors, so no second
writer of `testbox.env` or `ccrc.env` exists.

- [x] **Task 1: characterize** these doors, green on `main`:
  - `POST /api/accounts/:id/{enable,disable,set}`;
  - `POST /api/pools/accounts/:id` and `POST /api/projects/:project/pool`;
  - `POST /api/projects/:project/linking`.
- [x] **Task 2: extract and register.** An account or a project missing from the live document plans `do-it-there` ("add
  it in Accounts", "Add project"), never a removal. Turning an account on is yours alone and widening, so it plans
  `confirm`. Turning one off applies. An unrostered pool name gives the door's warning as the line's `warning`, not a
  refusal (`OwnerCheck.warning`). The account pool is one name or `null` in the document, as in the spec, and the writer
  sends the door's `pools` list of one or none.
- [x] **Task 3: the readers.** Add the reader for this wave's keys in `readings.ts`, with a test that reds before it
  (D-9665, review 5959's F7).
- **A caller of the check (review 5989's F8, D-9690).** A project or account name can look like a secret to the key scan
  (an `npm_…` or `sk-…` id). Every caller that checks a text holding this wave's sections passes the live document as
  `checkDocumentText(text, live)`, so a key the live document holds skips the key scan; a caller that passes none refuses
  such a name `secret-shape`.
- **Must close (review 6005's F2, carried).** A mark on any ancestor of a change's path (`projects`, `boxes`,
  `accounts`) plans `refused`, with why `unmeasured`, for both body shapes. It never plans `moved` or `applies`. S4 adds a
  test for each body shape with its writers registered.
- **The default census (review 6005's F5 (i)).** This wave adds its own writer files (the new files above) to the file
  list of the census that keeps one reader of "`null` means the entry's default"
  (`server/test/single-definition/late-census.test.ts`), and claims that file for the line.

### S5. `ccrc settings set` and its guards (`settings-3`)

**Claims:** `ccd/ccrc`, `ccd/session-hook.sh`, `server/src/coord/approvalguard.ts`, `shared/api.ts` (`childDenyRules`),
`server/test/fixtures/approvals/guard-corpus.json`, `server/test/approvalguard.test.ts`,
`server/test/session-hook-approval-deny.test.ts`, `server/test/ccd-spawn-child-settings.test.ts` (the child deny rules'
literal list), `server/test/ccrc-settings-verb.test.ts`, `server/test/box-settings-read.test.ts` (it cuts `cmd_settings`'
body out and reads its words), `server/test/ccrc-settings-set.test.ts` (new), `CLAUDE.md` (SAFETY),
`docs/manual/README.md`, and growth waivers if `growth-check` asks. Run it armed, `GROWTH_CHECK=1`, before the push.

No new TS file. The verb lives in `cmd_settings` in `ccd/ccrc`: the sub-words `set`, `export` and `apply` are dispatched
on the first argument, before the existing flag loop, which keeps `--from timer` for the bare form. The sub-words
call functions of their own, and add no `s_`, `f_` or `r_` assignment to the body `box-settings-read.test.ts` reads. `--from console` is a second word
for `--from`, accepted after `set` only.

- [x] **Task 1: the verb, red first.** `ccrc settings set <KEY> <VALUE> [--expect <old>] [--from console]`, and
  `ccrc settings set <KEY> --unset [--expect <old>] [--from console]`, which removes the key's line so the layer below
  it (the sized layer, or the built-in default) answers again: the box writer's act for a `null` on an `auto` box key.
  In `server/test/ccrc-settings-set.test.ts` on a fixture HOME. Cases:
  - a key outside the closed list is refused by name: any `BOX_SETTINGS_TABLE` class but `value`, and any key of family
    `testbox`;
  - a value its check refuses is refused with `_set_says`'s words, and the file is unchanged;
  - a good value replaces the key's line in place and keeps the comment above it, or appends a line when none names it;
  - `--unset` removes only the key's line, keeps the comment above it, and is a no-op on a file that does not name it;
  - `--expect` that differs from the file's value is refused `moved`, and nothing is written;
  - the write is atomic (`_tmp_guard`, temp and rename) and holds `~/.ccrc/update.lock`;
  - `settings set` refuses inside a Claude Code session, in a `cc-*` pane, and with no terminal;
  - `--from console` refuses the first two but not the third (D-9652);
  - `--from console` without `--expect` is refused;
  - bare `ccrc settings --from timer` still runs, and `--from console` with no `set` is refused.

  The closed list is `BOX_SETTINGS_TABLE`'s `value` rows less family `testbox`, read from the table, never a second list.
- [x] **Task 2: the guards.** The classifier's forbidden row (`FORBIDDEN_PATTERNS`, `server/src/coord/approvalguard.ts`),
  the child deny file (`childDenyRules`, `shared/api.ts`) and the hook's verb row (`ccd/session-hook.sh`, the sizing rows'
  pattern and their command-position reading) all name `settings set` and `settings apply` (its `--box-only` form
  included) under both names, `ccrc` and `overlord`. Bare `ccrc settings` and `settings export` stay open. Guard corpus
  rows for each form, with must-allow rows for the reads. Mutation: deleting each row reds its own test.
- [x] **Task 3: SAFETY.** One CLAUDE.md bullet in the shape of the sizing-apply bullet, plus the manual's verb list, for
  both verbs. A session never runs `ccrc settings set`, `ccrc settings apply` or their `overlord` forms. The console
  reaches `settings set` through the `settings-write` agent op (S6) only.

**Produces:** the verb and its `--from console --expect` form, which S6's op runs; the guard rows `settings apply` needs.

### S6. The box op, the box keys and the command line (`settings-3b`)

**Claims:** `shared/agent-protocol.ts` (the op's request type and constant), `agent/src/settingsOp.ts` (new),
`agent/src/server.ts` (the op's dispatch and the ready frame's op list), `agent/test/malformed.test.ts`, and the tests
that pin the ready frame's op list: `agent/test/account-op.test.ts`, `token-sync-op.test.ts`, `update-op.test.ts`,
`models-op.test.ts` and `overlord-history-op.test.ts` (`BASE_OPS`), and `server/test/remote-connect.test.ts`,
`update-inventory.test.ts` and `delegation-wave3.integration.test.ts`; `server/src/io.ts` and `server/src/remote/io.ts`
(the local and remote arms), `server/src/update/boxSettingWriter.ts` (new), `server/src/update/boxSettingsFresh.ts`
(new), `server/src/settings/readings.ts`, `server/src/settings/routes.ts` (Export's fresh read), `server/src/server.ts`
(one registration line), `ccd/ccrc`, `ccd/ccrc-api` and `server/test/ccrc-api.test.ts` (one row, and the row count and
count words move from 131 to 132), `docs/manual/README.md` (the verb list), tests.

| New file | Ring | Context |
|---|---|---|
| `agent/src/settingsOp.ts` (the spawn port, `modelsop.ts`'s shape) | L3 | (agent) |
| `server/src/update/boxSettingWriter.ts` | L4 | C7 |
| `server/src/update/boxSettingsFresh.ts` (fills `BoxSettingsSource` from a fresh `show` per box) | L3 | C7 |

- [ ] **Task 1: the op.** The spec's name, `settings-write` (G21): `SettingsWriteReq { op: 'settings-write'; sub: 'show' | 'set'; key?: string; value?: string; unset?: true; expect?: string }`
  in `shared/agent-protocol.ts`, with `buildSettingsWriteArgv` in the same file. Its `show` sub is the fresh read the
  spec's revision rule asks for ("Check reads box values fresh from the box"); no op on `main` reads `ccrc settings`.
  - `show` runs `ccrc settings --json`.
  - `set` runs `ccrc settings set <KEY> <VALUE> --expect <old> --from console`, or `--unset` in place of the value.
  - Both use the absolute launcher and an explicit `{HOME, PATH, LANG}`, and stderr is dropped.
  - The outcome keeps `refused` (with the verb's word), `moved`, `timeout`, `too-large`, `unsupported` and `lost` (the
    frame left and no answer came) apart. An older agent answers `unsupported`, and the planner reads that as
    `do-it-there`. `lost` is `unmeasured`.

  Tests: `agent/test/settings-write-op.test.ts` with a recorder spawn; the server's local arm runs the same module. The
  ready frame lists the op after the twelve fixed words, `witness` and `overlord-history`, and every test that pins
  that list moves with it.
- [ ] **Task 2: the fresh read.** From this wave on, the box arm of the document comes from a fresh `show` per box in
  Export (`GET /api/settings`), Check and Apply (and Apply's re-read), through `boxSettingsFresh.ts` filling S1's
  `BoxSettingsSource`. So `ccrc settings export` and the console's Export carry the same box values and revision that
  Check and Apply use. The five-minute file stays only for the console's other reads (the Box settings card). A box that
  does not answer composes as `{"unreadable":true}`. Each round trip runs outside the coordination serialiser. Tests: an
  Apply of a box key followed by a re-read shows the new value, and a paste of that answer is not refused `stale`; an
  export taken right after a box write, pasted back unchanged, plans no line and refuses nothing.
- [ ] **Task 3: the box writer.** The writer's `check` asks `show` fresh, never the five-minute file. `show` runs with
  `{HOME, PATH, LANG}` only, so it reads the file layer, the view `_settings_file_json` gives (`ccrc.env`, else the sized
  file, else the default), which the verb's `--expect` compares (D-9962). Its `write` runs
  `set` with `expect` set to the change's `from` (`unset` for a resolved `{clear:true}`), then asks `show` again for
  the answer. `restart` comes from
  `restartOf`: `update` reads "takes effect at the next update". It registers every `boxes.<node>.*` and
  `retiring.<node>.*` writable key, which arm (f) keeps free of the test box's keys. Test: `moved` becomes a plan line
  the browser shows (Review Focus 5).
- [x] **Task 4: the command line.**
  - `ccrc settings export` prints `GET /api/settings` through a new `ccrc-api` row (`settings show`), and only reads.
  - `ccrc settings apply <file> --box-only` is operator only: it calls `_ccrc_operator_only` (S5's guards), then the one
    box-settings write function, `_settings_box_apply <file> [<box>]`, which S9's install step calls too (the
    `_sizing_write` precedent). That function runs the built catalogue's `checkDocumentText`, `changesOf` and
    `resolveChange` with the private Node on the placed tree's `server/dist/shared/` modules, against this box's file
    layer, `_settings_file_json` (the bare view read with `KNOB_FILE_ONLY=1`: the operator's shell may carry a `CCRC_*`
    variable, and each `--expect` is compared with the file layer, D-9962; review 6428's F7). A file with no `revision`
    is refused `revision-missing` before any change, and the message
    says to take the file from an export, or Check it in the console, first. It picks this box's entry by G18's rule,
    runs `settings set` for that entry's box keys (each `--expect` the value it just read), and writes the rest as a
    `SettingsChanges` file to apply in the console. The box compares no whole-document revision: it holds none, and each
    key is guarded by its `--expect`.
  - Check (the console's and `--box-only`'s) reports a box key whose value the view calls `refused` as needing a hand
    repair, and writes nothing for it: `--expect` cannot compare a refused value (D-9962, the coordinator's call 6658), so
    the line says to set it with the plain form, `ccrc settings set <KEY> <VALUE>`, on the box's own terminal.

  Tests: export prints a document the checker accepts; `--box-only` writes only the selected entry's keys; two entries
  of the same role refuse, naming both; a file with no `revision` is refused and writes nothing.

  **Open for this wave (review 5989's F8, D-9690).** The box-only path runs `checkDocumentText` with no `live`: it reads
  only this box's settings, not the console's document. So a project or account key that looks like a secret (`npm_…`,
  `sk-…`) still fails `secret-shape` there. This wave decides: pass the box's own keys as a partial `live`, or refuse
  those sections in a box-only file with a sentence that points to the console. **Decided** (the coordinator's call
  6733): refuse. A box-only file whose sections outside this box's own keys hold a name or value that looks like a secret
  is refused whole, with a sentence that points to the console's Check. No partial `live` is passed, the check is not
  skipped, and the same file without that value is applied.

### S7. The Overlord's authority writers (`settings-4a`)

**Claims:** `server/src/coord/overlordRoutes.ts`, `server/src/coord/decisionModelRoutes.ts`,
`server/src/coord/overlordSettingWriters.ts` (new), `server/src/server.ts` (one registration line),
`shared/settingsCatalogue.ts` and `server/src/settings/direction.ts` (the reversed direction D-9676 allows, review 5959's
F4), `server/src/settings/readings.ts` (the account set's `untagged`, so the revision sees it; review 5961's F6), tests.
These files
are the `overlord` programme's hot paths. The dispatch waits for that programme's claims on them to clear. It needs no
agreement on the act catalogue.

| New file | Ring | Context |
|---|---|---|
| `server/src/coord/overlordSettingWriters.ts`: rung, model class, account pools, designate and retire, auto start, decision gates arm, off and ceiling. Each wraps the door's existing decider and its extracted act | L4 | C5 |

- [ ] **Task 1: characterize** `POST /api/overlord/{rung,model,account-set,auto-start}`, `POST` and
  `DELETE /api/overlord/designate` and `POST /api/decision-model/rows/:id/{arm,off,ceiling}`, each with its step-up
  behaviour, green on `main`.
- [ ] **Task 2: extract and register.** Reuse `rungMoveVerdict`, `modelClassVerdict`, `accountSetVerdict`,
  `consentDoorVerdict`, `decideRowArm`, `decideRowOff` and `decideRowCeiling`; extract only the acts, each of which takes
  the serialiser itself as its door does.
  - `overlord.running`: designate uses only the live values of `overlord.modelClass` and `overlord.accountPools`, read
    when it writes; the door mints the workspace id itself. `applyOrder` writes those two keys before `overlord.running`
    (section 3), so a paste that changes them and starts the Overlord takes effect in that order. With no designation
    row, the model and account-pools doors answer `not-found`, so those lines are refused with the door's words, and
    designate has no live values to use: its line plans "Do it there" on the Overlord card. Designate widens and retire
    narrows (`designation`). Both ask the step-up every time, and keep it. Both are yours alone, so neither is ever an
    Overlord act.
  - `overlord.accountPools` (G25): Export shows the set's named pools whenever it holds any, untagged or not, and
    `"auto"` only for an untagged set with no named pools. The writer sends a pasted list as `pools` and leaves
    `untagged` as stored, so the list Export shows is the list a paste round-trips. A pasted `null` or `"auto"` returns
    the set to its derived value, `{pools: [], untagged: true}` (spec Table 3), and when that widens the pools the line
    plans `confirm`, "Needs your confirmation" (spec Table 8; call 5496, review 5961's F5). Tests: `{pools: [a],
    untagged: false}` to `"auto"` plans `confirm`; and the revision is made to see `untagged`, which S1's cannot (G25,
    review 5959's F3), through `server/src/settings/readings.ts` (claimed above, review 5961's F6).
  - `overlord.autoStart`: `on` asks the step-up; `off` narrows; `unconfirmed` over `on` or `off` plans "Do it there"
    (Table 6).
  - `projects.<name>.treatAsPublic` is S4's writer, but its direction is S7's to widen: both moves confirm until S7 adds a
    reversed form, if the Overlord is to mark a project public without a confirmation (D-9676).
  - `decisionModel.gates.<row>`: `shadow` and `armed` go to the arm door with no `line`, `off` to the off door; each
    sends the live row side as `expected`. `decisionModel.ceilings.<row>` goes to the ceiling door.
  - Each writer's `stepUp` is its door's rule: `decisionStepUp` for the decision doors (arm always), the rung door's for
    a rung.

  Planner cases through the real writers: a rung down applies with no step-up; a rung up needs `confirm`; arming a gate
  from `shadow` narrows and still asks the step-up; arming a gate from `off` widens and asks the step-up; a ceiling
  raised widens; retire asks the step-up; a paste that sets `overlord.modelClass` and `overlord.accountPools` and
  `overlord.running: true` writes the two first, and designate is called with the values just written.
- **Must close (review 5989's A5, carried).** The composition root hands `settingDirection` the authority journal's
  records and folds an unreadable journal into "no records", so a move the records would mark is read as unmarked. This
  wave makes an unreadable journal answer `unmeasured` from `settingDirection`, a line the planner then refuses, with a
  test that reds while the fold stands.
- **The default census (review 6005's F5 (i)).** This wave adds its own writer file (`overlordSettingWriters.ts`) to the
  file list of the census that keeps one reader of "`null` means the entry's default"
  (`server/test/single-definition/late-census.test.ts`), and claims that file for the line.

### S8. The Overlord's acts and its settings doors (`settings-4`): needs the `overlord` coordinator's agreement before dispatch

**Claims.** S8 claims these files, grouped by what forces each:
- The act rows and the item: `shared/overlord.ts`, `shared/ledgers.ts` (`ItemAction`), `server/src/coord/askClass.ts`
  and `server/test/server-item-class.test.ts` (the verb's class), `server/src/coord/settingsItem.ts` (new),
  `server/src/coord/ledgersRoutes.ts`, `pwa/src/ledgers/**` (the item's tap), `server/test/overlord-act-catalogue.test.ts`,
  `server/test/overlord-act-compensators.test.ts`, `server/test/overlord-act-ceiling.test.ts` (its word lists),
  `server/test/overlord-act-classes.test.ts`, `server/test/sim/actCatalogueSets.ts` (`TABLE_5`), and
  `server/test/overlord-act-writers.test.ts` (S8's one row in its caller table; see the dispatch condition below).
- The new server word: `shared/api.ts` (`ServerCap` and `SERVER_CAP_MAP`), and `ccd/ccrc-api` (the word's gate arm).
- The three doors: `server/src/coord/overlordDoors.ts`, `server/src/coord/overlordSettingsRoutes.ts` (new),
  `server/src/server.ts` (registration), `server/src/auth/gate.ts` (`EXEMPT` rows, and its lane count comments),
  `server/test/auth-gate.test.ts` (`ROUTES`, `ROUTES.length`, the lane count words in its title),
  `server/test/rings/fastify-l4.data.ts`, `server/test/overlord-doors-census.test.ts` (`FILES`, `SERVER_WORDS`, the
  door key list), `server/test/overlord-gate.test.ts` (`notStart`), `server/test/overlord-gate-census.test.ts`
  (`SCANNED`), `server/test/overlord-rung-cells-characterization.test.ts` (`DOOR_ACTS`, `GATE_AT`),
  `server/test/overlord-op-key-no-header.test.ts`, `server/test/box-token-census.test.ts` (the lane lists and their
  total, 135 to 138), `CLAUDE.md` and `docs/manual/README.md` (the door sentences and the lane count words).
- The reader door's read ceiling (G14): `shared/operatorMessages.ts` (`READ_DOOR_MAP`) with
  `server/test/operator-messages-moves.test.ts`, and `shared/overlordInbox.ts` (`READ_CEILINGS`) with
  `server/test/overlord-inbox-vocab.test.ts`.
- The door tools, one per door: `ccd/door-process.mjs` (`DOOR_TOOLS`), `server/test/door-tools.test.ts` and
  `server/test/door-tools-argv.test.ts` (their tool lists, 29 names on `main`), the Overlord skill's door list
  (`ccd/overlord-skill/SKILL.md` and `references/starting.md`'s door table) with `server/test/overlord-skill.test.ts`,
  and the rows that test reads in the Overlord design's Tables 11.1d and 11.1e
  (`docs/superpowers/specs/2026-11-09-overlord-design.md`).
- `ccd/ccrc-api` and `server/test/ccrc-api.test.ts`: three rows, and the row count and count words move from 132 (after
  S6) to 135.

The door tools, the read doors, the skill and the Overlord design's tables belong to the `overlord` programme, and its
coordinator agrees them with the final S8 block (section 6). Not the `overlord-v1` word's tests
(`ccrc-api-overlord-word.test.ts` among them): that word does not change, and its census covers its own word only.

**Dispatch condition: the act writer's caller rule.** On `main`, `overlord-act-writers.test.ts` admits one production
caller of the act writer, the request doors file, whose every row carries `overlord-route-v1`, a word no server ships:
no act writer may write on a running server before act journal B's adoption is on `main`. S8's propose and change doors
write acts. So S8 is dispatched only once act journal B's adoption and the act-writer caller table are both on `main`
(Table 3, Figure 1, section 6). The caller table is the `overlord` programme's (call 5436, ticket
`act-writer-caller-table`): it replaces the single-word rule with rows of (door file, server word), each row's door
registrations carrying that row's word, gate first. S8 does not write the table. It adds one row, its door file under
`overlord-settings-v1`, keeps the gate before the writer, and passes the writer an allow from `mayActW2` in the same
function, as the census asks of every caller; the `overlord` programme reviews that edit. If S8 is ready first, that
programme sequences its table wave ahead of it.

| New file | Ring | Context |
|---|---|---|
| `server/src/coord/settingsItem.ts` (the item's verdict: actors, done note, decline note; `switchItem.ts`'s shape) | L1 | C5 |
| `server/src/coord/overlordSettingsRoutes.ts` (the reader, propose and change doors) | L4 | C5 |

The interface below follows call 5428, the `overlord` coordinator's answers to this plan's four questions: the rung a
proposal needs, how far `change-setting` reaches, how the doors are shaped, and the critical list. Each answer took the
narrow reading, so nothing below is conditional.

- **Act rows.**
  - `'propose-setting'` asks the operator for a settings change. `routeOrPropose`'s shape with `rungs: ADVISE_UP`, like
    every `propose-*` row: refused at `chat`, a one-tap proposal at `advise` and `full`. Its ceiling group is `proposal`.
    G20 gives the reading of Table 8 this rests on; it fills a silence and needs no deviation.
  - `'change-setting'` performs one narrowing change. Its fields: class none (`classes: []`),
    `reversibility: 'compensable'`, a new compensator `'operator-setting'` whose door is `POST /api/settings/apply`,
    `rungs: ADVISE_UP`, a new ceiling group `setting` with `perProgramme: null` and `all: 6`, and
    `leastStrength: 'attributed'`; every act is journalled. The act can stay class none because it reaches few entries:
    only one that D-8126's O1 does not cover, that G19 does not count critical, and that is not yours alone. It never
    reaches an Automation row (stall watch, collect lane, scope sweep, delegation adopt, `lane-arm`, pane scope stop
    and the rest of `retiring.automation.*`), since the Overlord design counts those as O1's live box configuration; nor
    a change whose writer's `stepUp` is true; nor a yours-alone entry. Narrowing any of those raises an item instead.
    Item 1167 asks the operator, without blocking, whether the Automation rows stay out; it recommends that they do.
    Only a "no" there would widen the act, in a later wave, and this plan builds nothing for that case.
- **Doors.** Each door records one kind of act: the propose door journals only `propose-setting` rows, the change door
  only `change-setting` rows. A new server word, `overlord-settings-v1`, spelled once in `ServerCap` and
  `SERVER_CAP_MAP`, gates the three settings doors and no other door; `overlord-v1` does not change.
  - `GET /api/overlord/settings` is a reader door (act `read`, not fenced, under a read ceiling: its `READ_DOOR_MAP`
    and `READ_CEILINGS` rows).
  - `POST /api/overlord/settings/propose` is a write door with its own fenced row, act `propose-setting`.
  - `POST /api/overlord/settings/change` is a write door with its own fenced row, act `change-setting`, one change per
    call.
  - Each checks the box token in its own `onRequest`, checks attribution, then asks the Overlord gate with its row's
    key. Each row goes into `server/src/coord/overlordDoors.ts#OVERLORD_DOORS`, `TABLE_5` and the two door censuses,
    with an `EXEMPT` row in `auth/gate.ts`. The box-token census reads `overlordSettingsRoutes.ts` as a lane source of
    its own, with a hand-kept `OVERLORD_SETTINGS_LANES`, checked in both directions, and CLAUDE.md gains the sentence.
    `ccd/ccrc-api`'s overlord group gains one box-token row per door: `overlord settings show`,
    `overlord settings propose` and `overlord settings change`, and a gate arm for the new word.
  - The Overlord has no shell, so each door gets one door tool in `ccd/door-process.mjs`'s `DOOR_TOOLS`, calling its
    `ccrc-api` row: `settings` (the reader, unfenced), `propose_setting` and `change_setting` (each fenced, so only its
    child holds the act key). The Overlord skill's door list names the three.
- **Per line.** The Overlord plans a proposal with S2's planner (through its reader door), then:
  - a narrowing line on an entry `change-setting` admits goes to the change door, and is applied as an act when the
    cell allows it;
  - every other line goes to the propose door, which raises one `settings` item: ordinary, spend, widening, yours alone
    in either direction, an Automation row, a line whose door asks the step-up, and a narrowing the cell refused;
  - a `secret` line raises a `secret` item and nothing else.
- **Item action.** `{ verb: 'settings'; changes: SettingsChanges }`, with its class in `askClass.ts`. The operator's tap
  plans it as a changes body, each line guarded by its own `from`, then applies it through Apply's own body, with the
  step-up when the plan asks it. A changes body is never refused whole for a line (section 3, the two guards): a line
  whose key moved since the proposal is reported `moved`, a line its owner refuses is reported `refused`, and the rest
  apply. The decline closes the item with a note.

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
  - arming a decision gate from `shadow`, which narrows but asks the step-up, becomes an item;
  - an ordinary, spend or widening change raises one `settings` item and applies nothing;
  - the operator's tap applies the item, with one step-up for a widening;
  - a key that moved between the proposal and the tap is reported `moved` and the other lines apply;
  - each door tool reaches its door through the real `ccrc-api` (`door-tools-argv.test.ts`), and only the two fenced
    tools' children hold the act key;
  - a proposal for a key with no writer raises a "do it there" item.

### S9. The installer reads a settings file (`settings-5`)

Planned against `main` after #4861 lands. #4861 changes `install.sh`'s profile step (`_bs_profile`) and its final doctor
step (step 10). S9 adds a flag beside `--yes` and a step after the install, so it rebases onto those lines rather than
conflicting with them.

**Claims:** `install.sh`, `ccd/ccrc` (`cmd_install`'s `--settings` and `--box` flags, and the new step
`_inst_settings` in its spine, `CCRC_INST_SPINE`), `server/test/install-bootstrap.test.ts` (its `-h` flag list),
`server/test/ccrc-install-versioned.test.ts` (the ordered `_inst_*` list), `server/test/install-settings-file.test.ts`
(new), `docs/manual/README.md`, and growth waivers if `growth-check` asks (`install.sh` and `ccd/ccrc` are listed).

- [ ] **Task 1: the flag.** `--settings <file>` and `--box <key>` (bash 3.2): read once, before the plan. The bootstrap
  asks no question the file answers. Before install no node id exists, so the box entry is chosen by G18's role rule:
  the single entry whose `role` equals `--role`, or, with no `--role`, the single entry in the file. Its `role` answers
  `--role`, and the other box's `address` answers the pairing question. Zero or several matches stop with exit 2, naming
  the entries. An unreadable file or a bad document, a file with no `revision` included (G23: the file is an export),
  stops before any change (exit 2), naming the problem and never a value. Tests with a pty: a file with one entry asks
  no role question; two entries of one role refuse, naming both; `--box` picks one.
- [ ] **Task 2: the box keys, on the sizing precedent.** The bootstrap passes `--settings <file>` (and `--box`) on to
  `ccrc install`. A new install step, `_inst_settings`, beside `_inst_sizing` in `CCRC_INST_SPINE`, reads `cmd_install`'s
  existing first-install decision, `INST_FRESH`, as `_inst_sizing` does:
  - On a first install it calls the one box-settings write function, `_settings_box_apply` (S6), the same function
    `ccrc settings apply --box-only` calls after `_ccrc_operator_only`. The install calls it from its own spine, so no
    `--from` word is added, the terminal test has no exception, and no word a session could type gets past the guard.
    A fresh box holds the defaults, so nothing can have moved.
  - On any other install it writes nothing and prints one line naming `settings apply`, run from the operator's own
    terminal (export, edit, apply), as `_inst_sizing` does for `sizing apply`.
  - A failed write is a degraded step, not a die, as for sizing.

  The spec says the bootstrap "asks only what the file leaves out" and is silent on a re-run; writing nothing on a re-run
  fills that silence, so no deviation.

  The console-side lines are written as a `SettingsChanges` file, each `from` the catalogue's default, and printed as
  "apply this in the console once you have signed in": sign-in is dark on a fresh box, so Apply would refuse there.
  Tests: an unattended first install with stdin from `/dev/null` writes this box's keys (the session slice memory in the
  fixture) and leaves the rest in the changes file; a re-run install writes none and prints the line;
  `ccrc settings apply --box-only` with no terminal is still refused.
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
  - Call 5428 settled S8's four open questions, each on the narrow reading: no proposal at `chat`; no Automation row
    within `change-setting`'s reach (item 1167 to the operator, not blocking); a write door per act kind on a new
    server word; the interim critical list. Before S8 is dispatched, this programme's coordinator sends that coordinator
    the final S8 block (section 4, S8) for agreement on the rest: the two act rows, the compensator, the ceiling group
    (values `null` and 6), the three door rows, their `ccrc-api` rows and door tools, the read door's ceiling rows, the
    skill's door list and the Overlord design's table rows, and the `settings` item action.
  - S8 also waits for act journal B's adoption and that programme's act-writer caller table, both on `main` (call
    5436; S8's dispatch condition). S8 adds its one row to the table in `overlord-act-writers.test.ts`.
  - S8 comes after S6, because both add `ccrc-api` rows and move the same row count.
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
- **D-9651** (the spec's §6, "a token the server mints and the box re-proves"). The `settings-write` op carries the value Check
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
  - The classifier's row, the child deny file and the hook's verb row name `settings set` and `settings apply` in every
    form under both names. A dispatched child is refused them by its deny file and the hook. A top-level session runs with
    permissions bypassed, so neither fires for it: it is held by the verb's own operator-only checks and by convention
    (review 6418's F3). Like every operator-only check, these are speed bumps, not walls.
- **D-9653** (the spec's Table 8, its decision-gate examples: "a decision gate back to shadow" narrowing, "a gate armed"
  widening). `main`'s `server/src/coord/decisionLines.ts#decisionRowDirection` governs, all six rules, through
  `authorityDirection`: arming a gate from `shadow` narrows what passes; a row leaving `off` widens, so `off` to
  `armed` widens; an armed or held gate back to `shadow` or `off` widens.
  - The spec also says gates go through `authorityDirection` and never a second rule, so it cannot hold both; `main`'s
    rule is the one the Overlord's journal already decides with.
  - A decision line's step-up is its door's own rule (`decisionStepUp`: arm and a key put always ask; off and ceiling
    ask when the move widens). Direction never lowers it, so arming from `shadow` keeps its step-up, and a change whose
    door asks the step-up is never an Overlord act (S8).
- **D-9654** (the spec's Table 4, `integrations.testBox` with the address, ssh port and login user in the file, and
  Table 8's Ordinary row, spec line 257, which names the test box's ssh port as an ordinary change). In version 1 the
  test box's keys have no reader and no writer in the document. Export leaves out the 12 fleet-host keys, the four
  pairing keys, the ssh port, the login and the 32 box-side keys, and writes one "Do it there" pointer at
  `integrations.testBox` naming the console's Test box card. A paste naming any of them plans `do-it-there`: the
  catalogue's `entryFor` answers every test box key, under `integrations.testBox` or under `retiring.<node>`, with the
  one `integrations.testBox` entry (`elsewhere`, `never`). So `changesOf` returns keys pasted under the pointer as one
  change at `integrations.testBox`, carrying what was pasted there (`{sshPort: …}`), and a key pasted under
  `retiring.<node>` as a change at its own path; the planner reads that one entry for both (S1's
  `settings-doc-check.test.ts` pins both routes, review 5935's F3 (v); review 5952's F24 corrected this sentence). Export makes no
  test-box round trip (in S1 it reads only the held box-settings files). The census names every key, as a named
  exclusion. The test box's remote switch, `retiring.testBox.remote` (`testbox-remote-live`), is in the document for the
  same reason and has no writer in version 1: it plans "Do it there" on the Test box card (review 5935's F13 (b)).
  - The test box's own controls stay its own, one owner: the remote switch's door is the card's, so a second writer in
    the settings file would be a parallel mechanism beside it.
  - No reader exists to give: their values are read only through the `testbox-admin` op's `status` sub, which the Test
    box card asks, and the 32 box-side keys are class `omit` with `roles: []`, which `cmd_settings` skips, so
    `box-settings.json` never holds them. A reader would make the document's read depend on an agent op.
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
- **D-9658** (the spec's Table 4 and Example 1, key paths). The document's key paths follow `main`'s names where the
  spec's name differs, and five keys `main` already owns are added. Every other key keeps the spec's name (G21).
  - `fleet.update.channel` for the spec's `fleet.updateChannel`: the channel is one field of the update intent, beside
    `auto`, `notify` and `pinnedTag`, all four taken by one door (`POST /api/updates/intent`,
    `server/src/update/routes.ts#parseIntentBody`). The added `fleet.update.auto`, `fleet.update.notify` and
    `fleet.update.pinnedTag` are its other three fleet-scope fields: each has that owner and that door.
  - `stops.reclaimPaused` for the spec's `stops.cleanupPaused`: the stop is the marker
    `shared/switches.ts#RECLAIM_PAUSE_MARKER` (`reclaim-paused`), set through `POST /api/coord/reclaim-pause` and
    `ccd reclaim-pause`; `main` has no "cleanup" stop.
  - `decisionModel.ceilings.<row>`, added: a decision row's ceiling has its own door,
    `POST /api/decision-model/rows/:id/ceiling`, apart from the mode at `decisionModel.gates.<row>`.
  - `overlord.autoStart`, added: the start consent has its own door, `POST /api/overlord/auto-start`, and its own
    switch row, `overlord-auto-start`.
- **D-9659** (the spec's revision rule: "Apply refuses a stale paste and names what moved"). A stale answer's `moved`
  is `null`, meaning unknown, once that export's snapshot has left the held map (sixteen newer exports evict it) or the server
  has restarted. Apply still refuses `stale` (G22).
  - Naming what moved needs the exported values, and the server keeps them only in memory, sixteen at most: a
    durable copy of every export would be a store of every setting value for no other reader. The browser says "Export
    again, then make your changes" either way.
- **D-9664** (S1 Task 4, "CLAUDE.md's box-token bullet gains the sentence among the dual-credential reads"). The sentence
  for `GET /api/settings` stands later in the same bullet, beside the Kit doors' sentence, after "What does need saying
  here", and says the read is dual-credential, in `EXEMPT`, and outside the coordination-write counts and the lane totals.
  - Measured: `box-token-census.test.ts`'s "CLAUDE.md's box-token bullet is TRUE" reads every route named before that
    anchor as a counted box-token lane (`ALL_LANES`), and went red on the sentence in the dual-credential list. Counting
    the read as a lane would move the lane total from 135, which this plan keeps for S8 (Table 4). The Kit's hand-run read
    (`GET /api/kit/route`), also a box-token read outside the counts, is worded in the same place.
- **D-9665** (S1's `readings.ts` row: "It reads each owner's existing reader"). In S1 the readings read the coordination
  store's caps, update intent, stall watch, dispatch abandon and run-close rows, the roster with its resolved pools, the
  Overlord's designation (running, model class and account set), its operator rung (`CoordStore.ladderRungRead`, the
  ladder store's own read, which the board and the rung door share) and its start consent, the decision model's rows,
  each box's held box-settings read, sign-in, and the registry markers and `~/.ccrc` switch files. Every other key answers
  `unreadable` with the reason "no reader for it in this build (settings S1)", and a collection S1 cannot list (the
  projects, the Shadow lanes rows, the Linear secret slots) is marked unreadable whole: Export shows `{"unreadable":true}`
  and lists the path under `measured.unreadable` (review 5952's F11).
  - S1 does not read the rest. A key a wave of this plan writes is read by that wave, so a reader and its writer land and
    are reviewed together; a guessed value would export a default as fact, which G24 forbids. Each owner wave has a task
    step that adds its keys' reader in `readings.ts`, with a test that reds before it (review 5959's F7):
    - S2: roll idle (`retiring.automation.rollIdle`), the planner's first writer;
    - S3: plain auto memory, the coordinator advisor and its cap, the collector, the scope sweep, the pane-scope stop,
      delegation adopt, the Shadow lanes rows, and the renewal mode and backstop;
    - S4: an account's enabled and costliest-class facts, and the projects (pool, treat as public).
  - No wave of this plan owns a reader for these, which stay unreadable in version 1, a residual in S1's task note:
    - the secrets' slot metadata (the four secrets and the Linear slots). The Linear slots export under one stand-in key,
      `secrets["linear:<name>"]`, which is not a slot's name and is listed under `measured.unreadable`; a paste of it is
      refused `bad-value`, and the wave that adds a real slot reader removes it (review 5959's F12);
    - each box's address, public name, ports and proxy bind. These `never` keys are written only by install and
      `overlord expose`, not by a wave of this plan, and carry no `box` key, so S6's fresh read of each box (`show`)
      cannot supply them (review 5959's F7);
    - the hand files (`retiring.handFiles.*`, D2's), `fleet.approvalsOnSingleBox` (D-9655) and `retiring.testBox.remote`
      (D-9654).
  - `fleet.workersCap` and `measured.workersCap` are read from the cap's one reader, `capNow` (`coord/dispatch.ts`,
    D-8920), handed to Export as a port: in automatic mode the setting exports `"auto"`, under an override the operator's
    number, which is the cap's ceiling (`caps.ts#ceilingOf`), and the measured row is the cap in force, which a live
    adaptive block may lower beneath the ceiling (review 5952's F1). Export never reads the stored number or the mode
    itself (`run-cap-derived.test.ts`). The first build read the stored number, which the PR's first fast run caught.
  - An is-set box key's `{"set": …}` is its `from` word alone (`file` or `environment` set it): a version-2 box's is-set
    row carries no value (review 5952's F2).
  - The first build marked the rung unreadable on the stated reason that no reader existed; one did (review 5952's F3),
    and the rung's revision leaf was constant, so a rung move never made a paste stale.
- **D-9666** (section 3's `SettingValue` and `SettingLiteral`). The catalogue as built adds three value kinds, `pool` (one
  pool name or `null`), `release-tag` (the pinned tag, `isReleaseTag`) and `status` reused for an is-set box key, and lets
  a literal be `null`.
  - An account's and a project's pool are one name or none, not a list, and the update intent's tag has its own grammar;
    neither fits `pools` or `text`. An is-set box key shows whether it is set and never its value, which is the secrets'
    `{ "set": boolean }` shape.
  - An is-set key is set when its `from` is `file` or `environment`; `default`, `empty` and `sized` export
    `{"set": false}`. The box CLI prints "set" for a sized key, so the two disagree on `sized`; no is-set key is sized
    today (review 5959's F18).
  - Tests (review 5952's F10): `settings-doc-check.test.ts` sends a release tag through the check both ways, and
    `settings-route.test.ts` feeds `boxSourceOf` version-2 is-set rows for the `status` kind. An account centrally tagged
    into several pools exports `{"unreadable":true}`, because `pool` holds one name (F18, carried to S4).
- **D-9676** (the spec's Table 8, which lists "a project marked public" as a narrowing the Overlord may make as a journalled
  act). `projects.<name>.treatAsPublic` is `fixed('widening')`, so both of its moves ask a confirmation, the move to public
  included.
  - The direction type cannot say that `true` narrows while `false` widens: `order` reads `false` to `true` as widening,
    the wrong way for this key, and a `fixed` class is one class for both moves. The catalogue errs to widening both ways,
    which fails closed.
  - S7, the Overlord's journalled acts, owns adding a reversed form, if the Overlord is to mark a project public without a
    confirmation (review 5952's F6).
- **D-9689** (section 3's `DocProblem` word list; S2). The check adds one problem word, `too-large`, for a text longer than
  `SETTINGS_DOC_MAX_CHARS` (256 KiB) or a value nested deeper than `SETTINGS_DOC_MAX_DEPTH` (12 keys), each refused before
  the check walks the document (review 5961's F10, which measured the per-key path scan going quadratic in depth: 300 KB at
  1,500 deep took 11.9 s).
  - None of the seven words says it: `not-json` would tell a person their valid JSON is broken, and `bad-value` names a
    key's value, while a size cap is the whole text's. The word is additive, so S1's readers are unchanged.
  - A depth problem names its path, masked, and no line and column: finding one would walk the text as deep as it nests,
    which is the work the cap refuses.
  - **Amended (review 5989's F3): size, depth and width caps.** The reviewer measured two shapes under the size cap that
    still ran for seconds: one very long key holding many children, and a changes body of many-segment paths. So the
    check also refuses `too-large`, before the walk, a key longer than `SETTINGS_DOC_MAX_KEY_CHARS` (256 characters), more
    than `SETTINGS_DOC_MAX_KEYS` (4096) keys and array elements in all, and a changes `path` of more than
    `SETTINGS_DOC_MAX_PATH_SEGMENTS` (32) segments or `SETTINGS_DOC_MAX_PATH_CHARS` (1024) characters. Each problem names
    the object or the changes element that holds it. It keeps the first `SETTINGS_DOC_MAX_PROBLEMS` (100) problems it found
    and counts the rest as `more`, an additive field of the refusal that the 400 `bad-document` body carries and the page
    shows as "And N more". Both shapes at the 256 KiB cap answer in under 2 s under `ccrc test`, each pinned by a timing
    test, and each cap by a refusal test.
  - **Amended again (review 6005's F1 and F4): size, depth and width caps, a key's own path among them, before any masker
    call.**
    The reviewer measured three shapes the caps still let run for seconds: a chain of dotted keys over 4000 leaves (13 s
    at 41 KB), keys of 255 dots (17 s), and a key of N dots before a depth refusal (16.5 s at N = 32 000, quadratic). Each
    rescanned what a cap should have stopped. So a key's own path, the dotted path of the keys above it and its own,
    split on `.`, has the caps a changes line's `path` has, at most 32 segments and 1024 characters, and over either it
    is refused `too-large`, naming the object that holds the key. Every structural cap (size, depth, key length, key count
    and a key's path) runs before the walk and before any secret scan or refusal names a path: two passes over the text in
    `tooLarge`, then a pass over the changes lines' paths, all before any masker call (review 6018's F4 corrects this
    round's "one pass");
    the key-length cap is met before the depth cap's refusal names a path, so no refusal hands the masker an unbounded
    string. The secret scan does linear work in the text: a key's scan reads its own segments and its bounded path once,
    never its ancestors' segments again, and a refusal's path is masked in one pass. What it finds is unchanged: a JWT
    split across two keys is still found, pinned at the tip and after the change. A copy of a repeated key that
    `JSON.parse` dropped is read by the same pass, so a deep one is refused `too-large`, and the locator walks the text
    without recursion (F4). One scaling test pins it: a hostile shape at 2N costs under 3 times the N run, in time and in
    the masker's calls (measured 2.0 and 1.9; with the old rescan, 2.9 and 3.4).
  - **Amended a third time (review 6018's F1, F2 and F4; ruling 63091): every text the masker reads is bounded first.**
    - What was open. A string scalar had no length cap, wherever it stood: a `revision`, a changes line's `path`, `from`
      and `to`, an array's element, a leaf under an unknown, `elsewhere` or `retiring` key. The masker's header rule costs
      time quadratic in a run of whitespace after a header's name (`X-Key:`, a run of spaces, then a quote). The review
      measured one such string of 8, 16, 32 and 64 KiB at 0.2, 0.9, 3.3 and 13.5 s, four times for each doubling. Keys
      and paths were not closed either, though each was within its caps: a run in an ancestor key, or in a changes line's
      `path`, is read again in every path below it. Four keys of 250 characters over 4000 leaves cost 3.9 s, and one
      changes path over 4000 keys under its `from` 13.9 s, on 40 KB texts.
    - So the check refuses `too-large`, in `tooLarge`'s second pass and before any masker call, a string longer than
      `SETTINGS_DOC_MAX_STRING_CHARS` (L, 1024 characters), and a key or a string holding a run of more than
      `SETTINGS_DOC_MAX_WHITESPACE_RUN` (R, 16) whitespace characters. Both are counted once the text's escapes are read,
      as the masker reads it, and with the masker's own `\s` class, one character at a time in one linear scan, so the
      check's own reading cannot backtrack. The problem names the object that holds the key or the string. Paths join
      keys on dots, so no run spans two keys, and a changes line's `path` is a string, held by both caps.
    - The invariant, per input to the masker. A key is at most 256 characters, a string at most L, and a path at most
      1024: every path the walk reads, and every path a problem names, is within the path caps, and within twice the caps
      for a changes line, since a secret in its `from` or `to` is read and named below the change's own `path`, which the
      caps bound apart from the keys below it (F2). The caps count an array's index as a segment, so the longest path read
      below a change is 1024 + 1 + 1009 = 2034 characters. With a live document (D-9690) a key it holds is read as `held` in
      the paths below it, at most three characters more a segment, so a walk's path stays under 1120 characters. No input
      holds a run over R. So one masker call costs at most a fixed amount, and the check's total work is at most linear in
      the text, times that fixed cap. The per-call pin
      (`settings-doc-scaling.test.ts`) wraps the masker and holds every input of every hostile shape, at the caps and past
      them, to its class's cap and to R: it reds with L removed and with R removed (the task note's mutant table).
    - L's derivation. L is the path-character cap, so a changes line's `path` needs no exemption. A text at the size cap
      packed with strings of L characters, each one run, checked in 0.21 s at L = 256, 0.39 to 0.42 s at 512, 0.82 to
      0.91 s at 1024 and 1.5 to 1.7 s at 2048, before R. With R it checks in 14 to 22 ms. L must not refuse a value the
      catalogue admits: the longest string any row admits or defaults to is 480 characters (an origin box key,
      `retiring.handFiles.projectOrigins`, `measured.unreadable`), and a census in `settings-doc-check.test.ts` reads each
      kind's longest admitted string off its own check and holds it under L.
    - R's derivation. Measured at a8d44c36d5 before this round's code, in the test slice at load 8 to 11, the fastest of
      three, with every run in shape C's keys and shape E's changes path held to R (back-to-back header tokens, 40 KB texts
      over 4000 leaves): C took 0.79 s at R = 16, 1.0 s at 32 and 1.5 s at 64, and E 0.51 s at 16; with no run at all,
      C took 395 ms and E 283 ms. A string cap alone cannot close E: with the changes path held to 512 characters, one
      run, it still took 3.2 s. R = 16 costs about twice the floor, and 32 leaves room if 16 proves tight. On the
      legitimate side, no catalogue word and no value a written row admits holds whitespace at all: words, pool names,
      sizes, time zones and release tags admit none, and the census probes each kind's check with one space. No literal
      default holds any today either, and the census holds every default's runs to R. Only a text row admits whitespace,
      and a text row is shown only; its check holds it to R too (below).
    - The joint bound. 4000 leaves was only the shape first tried: the structural cap is `SETTINGS_DOC_MAX_KEYS`, 4096
      keys and array elements in all. Under all caps together the check hands the masker, over its two profiles, at
      most 2 × (4096 × 2048 for every key's joined path, at most twice the path cap below a change; + 2 × 262 144 for
      every key whole and by segment, every string, and a change's path whole and by segment, each at most twice the
      text; + 101 × 4 × 2112 for the hundred problems and the too-large refusal, each read four times to mask it) =
      19 532 288 characters, with no live document. A live document skips the keys and values it holds, and adds at most
      three characters to a changes line's path whose name it holds, which the check reads twice in each profile: at most
      1024 lines (four keys and elements each) × 3 × 2 × 2 = 12 288 characters more. The pin measures every shape against
      it: shape E at the size cap hands the masker 17 102 516 characters in 24 540 calls, the most any shape does; C
      9 586 950, P 3 148 050, D2 1 830 912, K 1 249 560 and packed strings 522 338. At the 256 KiB size cap, every leaf a string that fills the text and every run at R,
      the check took C 207 to 313 ms, E 251 to 404 ms, D2 33 to 48 ms, P 83 to 84 ms, K 34 to 56 ms and packed strings 14
      to 22 ms (the test slice at load 5, and the test box). Each is pinned under 2 s by a timing case, and each with longer
      runs is refused in under 100 ms.
    - Export. The text kind's check holds a text to R as well as to its length, so Export spells a text read with a
      longer run `{"unreadable":true}` and lists its path, and never exports a value the paste check would refuse whole.
      An Export-to-Check round trip, every text row read at its longest with its runs at R, is pinned. Export's keys are
      node ids (`NODE_ID_RE`) and account ids (the roster's `ID_RE`), which hold no whitespace.
    - What R refuses that a person may paste. `too-large` refuses the whole document: the check answers that one problem
      and reads nothing past it. So a text row being shown only does not protect a file whose value carries an indented
      multi-line run: a line break followed by 16 spaces of indentation (`"a\n                b"`, the escaped line break
      counts), a value padded with spaces to line up columns, or a run of tabs. None is a value Apply writes. The
      problem's words name the cause: the editor's sentence for `too-large` lists every cap, the run among them with its
      number ("more than 16 spaces, tabs or line breaks in a row"), and the problem's path names the object that holds
      it. The word is unchanged, and no word was added.
    - Two value kinds have no length bound of their own, which the census names: a release tag (`isReleaseTag`'s
      `v<n>.<n>.<n>`, `fleet.update.pinnedTag`) and the test box pointer (`integrations.testBox` and anything under it,
      which accepts anything and Apply ignores). L bounds both in a paste; a released tag is short, and Export writes the
      pointer's place, a fixed sentence.
    - Not this cap's: the masker's header rule itself (item 1228, with the operator). `shared/redact.mjs` is unchanged.
  - The route's body limit is derived from the character cap: `SETTINGS_DOC_MAX_CHARS` times 6 bytes, plus a 4 KiB
    envelope (review 5989's A3). The ruling's sum used 3 bytes, the most a UTF-16 unit takes in UTF-8. But the body is the
    text inside a JSON string, and `JSON.stringify` writes a control character or a lone surrogate as a six-byte `\u`
    escape, so 3 would answer a 413 for a text under the cap. With 6, a text up to the cap reaches the check whatever its
    characters, and one just over it is refused `too-large`; a text far enough past the derived limit still gets
    Fastify's 413 before the check reads it (review 6005's F6).
- **D-9690** (section 3's `settingDirection` and `planSettings` signatures; S2). Two additive parameters.
  - `settingDirection(entry, path, from, to, authority, decisionRows)` takes the change's concrete path after the entry.
    The entry of a decision-model key is the pattern `decisionModel.gates.<row>`, so the row whose side the move starts
    from is named only by the path. S7 calls it the same way.
  - `planSettings`'s input takes an optional `maskedLive`, the live document as the answer hook masks it, for S1's carried
    F17: a pasted value holding the mask word is no change when it equals the masked live value, and is refused
    `bad-value` otherwise. Absent, every such value is refused. `OwnerCheck` is declared in `planner.ts`, its consumer,
    and `ports.ts` re-exports it, so no import points from the policy file to the port.
  - **Amended (review 5989's F8): `checkDocumentText(text, live?)`.** The check takes the live document as an optional
    third input, which S2 added without naming it here. With it, two exemptions hold: a key the live document holds
    skips the key scan, so a project or account named like a token is not refused `secret-shape`; and a value equal to
    the live value at its path skips the value scan, so an exported value pastes back. A `{"unreadable":true}` mark is
    accepted where the live value is that same mark (review 5989's F1), so an export with marks checks against itself;
    pasted where the live value reads, it is refused `bad-value`. Without `live`, neither exemption holds and every mark
    is refused. The browser and both doors pass it. S4's readers must pass it (its caller note), and S6's box-only path
    calls the check without it, so S6 decides what that path does with such a key (its note).
- **D-9691** (section 3's planner rules; S2). A body that sets one key more than once plans every line for that key
  `refused`, `repeated-key: this key is set more than once; keep one`; the other lines plan as usual.
  - The case: two changes lines for one path, or a paste that spells one key both nested and dotted with two values
    that differ from the live one. The owner check, the step-up and the write were keyed by path, so the last change
    won: a line was planned against one value and written with another (the S2 review's finding 1, reproduced).
  - A paste with such a key is then refused whole (`has-refused`); a changes body writes its other lines. A spelling
    equal to the live value is no change (`changesOf`), so it never makes a key repeated.
  - With it, a changes line's `from` reads `null` as the default in force on both sides of the `moved` test, as
    `unchanged` already did (the review's nit 2).
- **D-9851** (S3's file table). Three L1 files the table does not name, each so that an act and a door share one decider
  without importing each other:
  - `server/src/coord/coordSettingWriteDecide.ts` (L1, C5): the stall watch's, the workers cap's and the Shadow lanes
    rows' write decisions (the moved and unchanged test against the live row), beside their reused door deciders.
  - `server/src/update/intentBody.ts` (L1, C7): `parseIntentBody`, `INTENT_BODY_KEYS` and `ParsedIntentBody`, moved
    verbatim out of `update/routes.ts` and re-exported from it, so the intent's act file and the routes do not import
    each other. It imports the `UpdateIntentPatch` type from `coord/store.ts`, as the routes did.
  - `server/src/collectLaneSettingDecide.ts` (L1, C4): the collect lane entry and its write decision, kept out of
    `collectLane.ts`, which is growth-capped; `collectLaneSignInRefusal` stays in `collectLane.ts` beside the door's body
    decider, which the door calls. It takes a file row under C4 in the architecture spec.
  - Since S3's fix round 1 (review 6231 F1), `intentBody.ts` also holds the update intent writers' write decision,
    `decideUpdateIntentWrite`, with its moved check `updateIntentMoved`, which the act asks again right before
    `setIntent`.
  - S3 also edits four files the plan's claim list leaves out (review 6231 F9), for the same reason: the door and the
    writer share one decider.
    - `server/src/coord/laneArm.ts`: `laneArmRefusalOf`, the Shadow lanes refusal's words.
    - `server/src/coord/laneArmAnswer.ts`: `laneArmVerdictOf`, `LANE_ARM_DEGRADED`, and `sendLaneArmRefusal`, rewritten
      over `laneArmRefusalOf`.
    - `server/src/collectLane.ts`: `collectLaneSignInRefusal`, and the two helpers it now exports, `collectBoundedWords`
      and `COLLECT_LANE_WORD_MAX`.
    - `server/src/coord/routes.ts`: the Shadow lanes door, which now asks `laneArmVerdictOf` for its verdict.
- **D-9896** (S4's claim list). S4 edits `server/src/settings/planner.ts`, S2's file, which the list leaves out, for two
  planner rules that hold for every writer and so belong to the planner, not to one writer's `check` (whose
  `OwnerCheck` can refuse or warn, never plan "Do it there"):
  - a mark on any ancestor of a change's path (a section, one account, one project, one box) plans `refused`, why
    `unmeasured`, for both body shapes, before any other test of the line (the must-close carried from review 6005's
    F2). `liveValueAt` answers nothing below a mark, so before this rule such a line read as a default and planned
    `applies`, and a changes line `moved`;
  - an account or a project the live document does not hold plans "Do it there", why `not in the live document: add
    it in Accounts` (place `the Accounts screen`) or `not in the live document: Add project` (place `Add project`), with
    no value, in a paste and in a changes body, never a write and never a removal. The ancestor rule comes first, so an
    unread section is never read as an absent account or project.
- **D-9897** (S4's claim list, the rest). S4 also changes files the list leaves out:
  - `server/src/limits.ts`: `disabledLanesOf`, the one narrowing of the registry listing to the accounts turned off,
    which `readLaneStates`, `readLimits`, the on-or-off writer and the reader all use;
  - `server/src/accounts/opOutcome.ts` (new, L1, C1, under `accounts/**`): `routeOutcomeOf`, `RouteOutcome` and
    `answerOf`, moved out of `accounts/routes.ts` so the account acts read an op's result without importing the routes
    file;
  - `server/src/server.ts`, beyond the two pool doors and one registration line: three registration lines, the account
    routes' op arm and lane reader shared with the writers, and the readings' `ProjectsSource`, which reads pools through
    one bounded reader (`settingsPoolsRead`);
  - `server/test/routes.test.ts`, whose pool-reader census counts that reader as a sixth consumer on the routes' budget,
    `server/test/settings-writers-census.test.ts`, which pins the three factories, and
    `server/test/consolidationCensus.ts`, whose `RAN_TABLE` follows the project pool's verb to its act.

  Fix round 1 (review 6268's F1, call 6401) added `server/src/settings/projectsListing.ts` (new, L1, under
  `settings/**`): `projectsListingVerdict`, which the `server.ts` projects closure calls.
- **D-9898** (Task 2's pool sentence). Two readings of it:
  - the unrostered pool name's warning (`unknown-pool`) is the project pool door's. The account pool door never sends
    it, so an account pool line carries only that door's `unknown-account` warning;
  - a clear (`null`) of an account's pool over a pool the accounts file declares is refused, word `declared-pool`, in
    the writer's `check` and again in its `write`. The door would delete the central edges, but the resolved pool then
    falls back to the declared one, so the document can never read `null`. Each Apply would write the pool journal and
    move the epoch to no end, and over a different central pool would move the account to the declared one, which is
    neither the line's `from` nor its `to`. Writing the declared pool's own name stays a write.
- **D-9961** (S5's claim list). S5 also changes five files the list leaves out:
  - `ccd/install-session-hooks.sh`: the bash twin of `childDenyRules`, which writes the child deny file on a box and is held
    equal to it by iteration, so naming both verbs in the deny file needs both copies;
  - `server/test/rebrand-command-names.test.ts`: it pins the `overlord` twins of the `ccrc` deny rules as a literal list;
  - `server/test/session-hook-atcmd-linear.test.ts`: its cost payloads name each command-position literal, so the hook's
    settings row is run by its linearity cases only once `settings` is among them;
  - `server/test/ccrc-settings-census.test.ts`: its C4 pins every `_ccrc_knob` call that passes a key in a variable, and
    the verb's measure of the one key it was handed (`_settings_measured`, before the write and on the read-back) is a
    fifth;
  - `server/test/raw-spawn-census.test.ts`: it places every program a script-naming spawn uses, and the verb's busy case
    runs it under `flock`, a runner.
- **D-9962** (S5 Task 1, the verb's contract). Five readings S6's op relies on, and one the guards add:
  - `--expect` compares the value the FILE LAYER gives the key, not the raw line of the file: the box's own view read with
    `KNOB_FILE_ONLY=1` (`_settings_file_json`), so `ccrc.env`, else the layers below it (the sized file, the built-in
    default), never the process environment. The write rewrites the file, so its compare reads the same layer: a hand
    edit of `ccrc.env` answers `moved` for the six `updates`-family keys too, which the bare view reads environment first
    (the coordinator's call 6623 on review 6418's F2). A layer that shows the key `refused` or `unmeasured` answers
    `unmeasured`. A refused value stays uncomparable, because comparing its raw text would put that text on the wire, and
    it may be a secret pasted into a non-secret key; the plain form on the box's terminal (`ccrc settings set <KEY>
    <VALUE>`, no `--expect`) is its repair (the coordinator's call 6658 on review 6428's F3). The op passes a change's
    `from`, which is the document's value, so a key the file does not name is compared against its sized or built-in
    value. S6's Check reads the same file layer;
  - the write measures the key in `ccrc.env` alone (`_settings_measured`), before it and again from the temp file before
    the rename: a line of the sized file it cannot read refuses no write, and a key that does not read back as the value
    written (an appended line a backslash or an open quote above it would swallow) answers `unmeasured` with the file
    unchanged (review 6418's F1 and F4). A line the rewrite would replace or drop that ends in a backslash, with a line
    after it, answers `unmeasured` with the file unchanged, since systemd reads that next line as part of it and the
    rewrite would bring it to life (review 6428's F1); so does a `ccrc.env` with no write bit for its owner when a write
    would replace it (F5);
  - the answer is one line on stdout, `<word>: <sentence>`, because the op reads stdout only. `written`, `removed` and
    `unchanged` exit 0; `not-settable`, `bad-value`, `moved`, `busy` and `unmeasured` exit 1; a usage refusal exits 2 on
    stderr. A byte-equal file answers `unchanged` and rewrites nothing; a rewrite that only normalises the file (a final
    newline added, a quoted value made plain) answers `written` (the coordinator's call 6659 on review 6428's F2).
    `removed` says the layer below answers again, or, when that layer cannot be measured for the key, that the view will
    read the key unmeasured (review 6428's F4);
  - a value passes the box settings view's envelope (`_set_fits`) as well as the table's own check, so the line reads back
    whole;
  - `settings export` and `settings apply` are dispatched on the first argument and refused "not in this build of ccrc
    yet" until S6 builds them; `--from console` with no `set`, and `settings set … --from timer`, are refused;
  - the guards' expansion arm, sizing's, refuses `ccrc settings --from $R`, a read with a variable operand (a safe-direction
    over-refusal). `--from timer` written out stays open.
- **D-9963** (S5, the growth waiver). `ccd/ccrc` grows +127 net code lines, measured armed against the merge-base:
  +110 for the verb's functions beside `cmd_settings` and its dispatch, +7 for the usage text, +6 in fix round 1
  (review 6418): `_settings_file_json` and `_settings_measured`, one line each, and the five lines of the read-back
  before the rename, less one line where the answer word is set beside the act's name, and +4 in fix round 2 (review
  6428): the awk's backslash rule (F1), the line that keeps the layer below's refusal and the unset sentence's own arm
  (F4), and the read-only refusal (F5). The waiver was 117 at the wave's hand-off, 123 after fix round 1, and is raised
  to 127 for fix round 2's four lines. The waiver is `server/test/growth-waivers/D-9963-ccd-ccrc.json`.
- **D-9990** (S6, the planner reads a box key's writer first). S6 adds a field to the planner's `OwnerCheck` and changes
  `server/src/settings/planner.ts`, which S6's claim list leaves out:
  - `OwnerCheck` gains an optional `place`. A writer that cannot write the key from the console names where a person sets
    it, and the line plans "Do it there" there. The box writer answers it for a box whose agent predates the
    `settings-write` op, at the box's own terminal. Task 1's "the planner reads `unsupported` as `do-it-there`" needs this
    field.
  - A key whose live value the export could not read (`{"unreadable":true}`) now asks its writer's check before it is
    refused `unmeasured`. The check's `place` plans "Do it there". Its refusal is the line, in the writer's words. The box
    writer refuses a key the box's own check calls `refused` with the hand-repair sentence (the coordinator's call
    6658). With neither, the line is `unmeasured` as before. An unread section above the key still wins.
- **D-9991** (S6, the op's words in a file of their own, and the claims beyond the list). The op's request, its argv
  builder, its bounds, the reader of its answer and the reader of the verb's one-line `set` answer live in
  `shared/settings-write.ts` (the `shared/account-argv.ts` shape), not in `shared/agent-protocol.ts`. This let the op be
  built before another wave's change to that file landed. `agent-protocol.ts` only adds the request to its union, its
  check and the ready ops. S6 also changes:
  - `server/src/settings/planner.ts` (D-9990);
  - `server/src/settings/applyRoutes.ts`, for Check's and Apply's fresh read;
  - the settings test fixtures (`settingsFixture.ts`, `settingsApplyFixture.ts`, the new `settingsFakeBox.ts`) and the
    route and writer tests built on them;
  - `deploy/settings-op.mjs`, new: the Node helper `ccrc settings export` and `_settings_box_apply` run on the placed
    tree's built modules.
- **D-9992** (S6 Task 4, the growth waiver). `ccd/ccrc` grows +65 net code lines, measured armed against the
  merge-base:
  - `_settings_export`;
  - `_settings_apply` and its usage line;
  - `_settings_box_apply`, the one box-settings write function S9's install step calls with no terminal, so it holds no
    guard of its own.

  `_settings_set` is split, with no change of behaviour, into its guards and `_settings_set_core`, so the box write never
  reaches `_ccrc_operator_only`. The decisions (G18's pick, the checker, F8's refusal, the resolver) live in
  `deploy/settings-op.mjs`, on the built shared modules. The waiver is `server/test/growth-waivers/D-9992-ccd-ccrc.json`.
- **D-9993** (S6 Task 3, the check reads the newest fresh read). Task 3 says the box writer's `check` asks `show` fresh.
  Apply runs every check inside its re-plan, under the coordination serialiser, and plan section 3 keeps every box round
  trip out of a hold. So Apply (and Check) take one fresh read of every box before the hold
  (`FreshBoxSettings.read()`). The check reads the newest read taken (`latest()`): that Apply's own read or a newer one.
  It is never the five-minute file. A write's answer is a new fresh read, after the write and outside the hold.

## Where things stand

### Agreed

- The spec, D1 to D8, approved 2026-12-09; D7 superseded by item 1075 (this programme builds it).
- Review 5926's rulings (fix round 1): `main`'s decision-gate direction, the test box's keys, approvals on a single box,
  Check while dark and the three exclusions are recorded as D-9653 to D-9657.
- Review 5931's rulings (fix round 2): `null` is the default in a paste and an export, and an unreadable value is
  `{"unreadable":true}`; a paste with no revision is refused `revision-missing`; the key paths `main` forces and the keys
  it adds (D-9658); `moved` unknown once a snapshot is gone (D-9659); the test box out of the document (D-9654,
  amended); the installer writes box keys on a first install only, on the sizing precedent.
- The `overlord` coordinator's call 5428 on S8: the proposal rung, `change-setting`'s reach, the doors' shape and the
  interim critical list.

### Waiting on you

- Item 1167 (not blocking): whether the Automation rows stay out of the Overlord's `change-setting`. The plan builds the
  exclusion.
- The coordinator:
  - adds the four new tickets;
  - closes `defaults-1` on #4522's evidence;
  - sends the `overlord` coordinator the final S8 block for agreement before dispatch;
  - dispatches S8 only once act journal B's adoption and the act-writer caller table are both on `main`.

### Later

- The Overlord applying ordinary changes itself at `full`, by its own ruling (spec, Later).
- `privacy.historyCapture`, `fleet.publishToVendorApp` and an account's fast tier join the document when each gets a
  door (D-9657).
- The test box's keys join the document with a reader and a writer through their own door (D-9654).
- Rebasing a stale paste onto the live document; a history of applied documents.
