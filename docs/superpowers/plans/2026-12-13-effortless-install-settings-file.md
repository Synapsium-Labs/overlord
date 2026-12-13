# One settings file: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement your wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** Every setting a person can change, as one JSON document: export it, paste one back, check it, and apply each
change through its owner's own door. Box files, the Overlord's proposals and the installer's `--settings <file>` use the
same catalogue and the same planner.

**Architecture:** One L0 catalogue (`shared/settingsCatalogue.ts`) names every key, its owner, its door, its check, its
default and its class. One L1 planner on the server turns a pasted document into plan lines. An L2 port, `SettingWriter`,
is declared by the planner. Each owning context fills it from its own door's body, lifted out of the route handler so the
route and Apply call the same function. The file never becomes a store (D1 of the spec): nothing reads it to run.

**Tech stack:** TypeScript (shared, server, agent, PWA), bash 4.4+ for `ccd/ccrc` and the session hook, bash 3.2 for
`install.sh`, vitest, the existing agent link.

**Spec:** `docs/superpowers/specs/2026-12-08-settings-file-design.md` (approved 2026-12-09, D1 to D8). Its D7 is superseded:
the operator ruled on 2026-12-13 that this programme builds it (item 1075, goals modification 219). Programme ledger:
`docs/superpowers/programs/effortless-install.md`. Task note for this plan: `docs/superpowers/programs/effortless-install/settings-plan.md`.
Measured against `main` at `30405740d7`.

## In short

- **Seven build waves, S1 to S7, plus D2 for the defaults rest** (section 2). The spec's five become seven. Its second wave
  splits in two, because every coordination setting decides inside its route handler today. Its third splits in two,
  because a new operator-only verb needs the guard sweep, which last time took a follow-up of its own.
- **S1 and S4 start together.** S1 builds the catalogue, the document and Export, and writes nothing. S4 builds `ccrc
  settings set` and its guards in bash and the hook. They share no file.
- **The writer table grows one context per wave.** S2 plans every key and applies the coordination rows. S3 adds
  accounts, projects and the test box. S5 adds box files. S6 adds the Overlord's own authority rows. Until a key's writer
  exists, its plan line says "Do it there" and names its Settings card. So every wave ships working software.
- **S6 needs the `overlord` programme's coordinator's agreement before dispatch.** It adds the `change-setting` act kind,
  a compensator, a ceiling group, a door row and the propose door (section 6).
- **S7 waits for #4861** (wave 13, `install.sh`) and for S5's `settings apply --box-only`.
- **`defaults-1` is met by #4522** (wave 6). Its census already holds every reader, and its owed rows are `defaults-2`'s
  work. S1's census adds "every catalogue entry has a defined default", which is the part of the ruling this programme's
  document owns. **`defaults-2` stays a wave of its own (D2), after wave 14**, because it changes `ccd/ccd`, the history
  library and two server readers, none of which a settings wave touches (section 5).
- **Three departures from the spec**, each a deviation:
  - D-9650: the release mirror is a per-box key;
  - D-9651: the box op carries a compare-and-set, not a minted token;
  - D-9652: the console reaches `ccrc settings set` with `--from console`, not through the terminal-only entry.

## Global Constraints

- The repository is public: no private names, hosts, paths or tracker ids in code, fixtures, docs, commits or PRs.
  Fixtures use `node-1`, `node-2`, `lane-a`, `pool-a`, `project-a`.
- Secrets never enter the document, a request body, a log line, a feed row or the clipboard (spec D3). `secrets.*` is
  `{ "set": true }` or `{ "set": false }` only.
- Each setting keeps its one owner (spec D1). No wave adds a second writer of any fact. A writer is the owning door's own
  body, called in-process. Never a copy of it.
- Decide in L1, act in L4 (CLAUDE.md, Rings). The planner and the direction decider make no I/O. Routes make no
  decision. The agent op is an adapter that keeps every distinction it receives.
- `shared/*.ts` imports nothing outside `shared/`, and no `node:*` module.
- A new guard ships with a test that goes red when the guard is removed (mutation discipline), red first.
- No new `ccd` verb for coordination mutation. `ccrc settings set` is a ccrc verb on a box file, not a coordination write.
- Additive wire only. Do not bump `FLEET_PROTO`. A new agent op is tolerated as absent by an older agent (`unsupported`).
- Every new route joins its census in `server/test/box-token-census.test.ts`. Every new door sentence goes into CLAUDE.md's
  box-token bullet in the same PR. The census reads that sentence in both directions.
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
   line and leaves every other key alone. A key set to `null` returns to its default. A missing account or project is
   left alone and never removed. (S2.)
4. **A write that fails halfway**: the third of five lines refused by its owner at write time, for example an account
   disabled between Check and Apply. Lines 1 and 2 stay applied. Lines 4 and 5 still run when independent. The answer
   shows each line's own outcome beside the new live document. Nothing claims an undo. (S2, S3.)
5. **A box value that moved between Check and Apply**, an operator's hand edit of `ccrc.env`. The box op refuses `moved`.
   The plan line says so and the file is unchanged. (S5, D-9651.)

---

## 1. What `main` holds, and where the spec no longer matches it

Measured on `main` at `30405740d7`, rather than taken from the spec.

| Fact | Measured |
|---|---|
| `CCRC_SETTINGS` (`ccd/ccrc`) | 105 keys (the spec said about 110). `BOX_SETTINGS_TABLE` gives each a display class: 60 `value`, 1 `origin` (`CCRC_RELEASE_BASE_URL`), 12 `is-set`, 32 `omit` (the test box's). Its TS mirror is `BOX_SETTING_TABLE` in `shared/api.ts`, held equal by `box-settings-table.test.ts` |
| Choice words of a box key | `BOX_SETTING_VALUE_WORDS` (`ccd/ccrc`), five keys |
| The box view | `ccrc settings [--json] [--write]` records `~/.ccrc/box-settings.json` every five minutes; the server reads it in `server/src/update/boxSettingsLane.ts` |
| The settings audit | No "How to ship it" step has merged. Every setting it removes is still read |
| The switchboard | `shared/switches.ts#SWITCHES`: 52 operator switches (registry markers, `coord.db` setting columns, `~/.ccrc` touch files), each with its storage, default, owning context and writer |
| The Automation doors | `POST /api/coord/{stall-watch,roll-idle,plain-auto-memory,coordinator-advisor,dispatch-abandon,run-close,collect-lane,scope-sweep,delegation-adopt,lane-arm,pane-scope-stop,caps}` and `POST /api/coord/renewal-mode` each validate, write their store and record a feed row inline, in the route handler |
| The Overlord's settings | `POST /api/overlord/{rung,model,account-set,designate}` (step-up on a widening) and `POST /api/decision-model/rows/:id/{arm,off}`; directions decided by `server/src/coord/overlordAuthority.ts#authorityDirection` |
| The act catalogue | `shared/overlord.ts#OVERLORD_ACT_KINDS`, pinned whole by `server/test/overlord-act-catalogue.test.ts` (its `TABLE_4`). Rungs are `off`, `chat`, `advise`, `full`. Compensators are four. There is no `propose-dispatch-cap` |
| Items that carry an act | `ItemAction` (`shared/ledgers.ts`). The precedent is the switch item: one tap performs a Shadow lanes change through that door's own decision (`server/src/coord/switchItem.ts`) |
| Agent ops that run a ccrc verb | `account` (`agent/src/accountop.ts`) and `models` (`agent/src/modelsop.ts`): argv from a shared builder, the absolute launcher, an explicit `{HOME, PATH, LANG}`, no terminal |
| Operator-only speed bumps | `_ccrc_operator_only` = `_ccrc_session_refuse` (Claude Code session, `cc-*` pane) plus a terminal on stdin |
| PWA editor dependency | None. `highlight.js` only |

*Table 1. The facts this plan builds on.*

Where the spec is silent or no longer matches `main`, this plan reads it as follows. A reading that departs from the spec
is a deviation (section "Deviations found"). The rest only fill a silence.

| # | Gap | Reading |
|---|---|---|
| G1 | The spec names an `autonomous` rung | No such rung. "At every rung" means `off`, `chat`, `advise` and `full` |
| G2 | Spend changes go "as `propose-dispatch-cap`, R22" | That kind does not exist. Spend changes become a settings item (S6), as every non-narrowing change does |
| G3 | "Calls the existing door's own decision in-process" | No door has a callable decision. Each wave lifts its doors' bodies into a function the route and the writer share, behind characterization tests first (CLAUDE.md) |
| G4 | `privacy.historyCapture` | Its only switch is `~/.ccrc/history-off` on the fleet box, a hand file with no door and no server reader. Left out of version 1 as a named exclusion, until the audit's Privacy toggle ships |
| G5 | `fleet.approvalsOnSingleBox` | The hand file `~/.ccrc/approvals-single-box` on the server box, read by `server/src/coord/approvalsign.ts`. Shown, read only, "Do it there" (the box's terminal), class widening and yours alone |
| G6 | `fleet.publishToVendorApp` | `~/.ccrc/remote-control` on the fleet box, seeded by install, with no door and no server reader. Named exclusion in version 1 |
| G7 | `accounts.<id>.fastTier` | A second-provider lane's file read by the bridge, with no door. Named exclusion in version 1 |
| G8 | `fleet.releaseMirror` | Each box reads its own `CCRC_RELEASE_BASE_URL`, so the key is `boxes.<node>.releaseMirror`, shown as its origin, "Do it there" (D-9650) |
| G9 | "A token the server mints and the box re-proves" | A compare-and-set: the op carries the old value the plan read, and the box refuses `moved` when its file differs (D-9651) |
| G10 | The verb "refuses without a terminal", yet the agent op runs it | `ccrc settings set --from console` runs the session refusals (`_ccrc_session_refuse`) and skips only the terminal test. `--from` names the console as the caller, the way `ccrc update --from pwa` does (D-9652) |
| G11 | The bounded context of the document | Server `settings/**` and shared `settingsCatalogue.ts` and `settingsDoc.ts` are context K. The reason is recorded in S1: the document is a view over every context's owners and holds no rule of its own. That is the same reason `screens/settings/**` is K in the PWA |
| G12 | The editor (CodeMirror 6, "the plan measures it") | A plain `<textarea>` with the shared checker's errors by line and column, and no new dependency. The page copies a document out and pastes one in, and every check it needs is the catalogue's. Not a deviation: the spec named a likely choice and left it to the plan |
| G13 | Check while sign-in is dark | `POST /api/settings/plan` answers dark (it changes nothing). `POST /api/settings/apply` refuses `auth-off` dark |
| G14 | The Overlord reads the document | Through a reader door of its own in S6 (attributed, under a read ceiling), as its other reader doors do. Never the console's `GET /api/settings` |

*Table 2. Gaps and the readings chosen.*

## 2. The wave split

| Wave | Ticket | Scope | Needs | Runs beside |
|---|---|---|---|---|
| S1 | `settings-1` | The catalogue, its census, the composed document and its revision, `GET /api/settings`, Edit as JSON with Copy all and Download | none | S4, D2 |
| S2 | `settings-2` | The planner, `POST /api/settings/plan` and `/apply`, Paste, Check, Apply, Format and Reset; writers for the Automation rows, the workers cap and the update channel | S1 | S4, D2 |
| S3 | `settings-2b` (new) | Writers for accounts (on or off, pool, costliest class), projects (pool, treat as public) and the test box (ssh port, login user) | S2 | S4, S5, D2 |
| S4 | `settings-3` | `ccrc settings set` (and `--from console`), its guards: classifier, child deny, hook, SAFETY | none | S1, S2, S3, D2 |
| S5 | `settings-3b` (new) | The `settings` agent op (`show`, `set`) and its local arm, the box writer and the fresh box read, the box keys in the editor, `settings export` and `settings apply --box-only` | S2, S4 | S3 |
| S6 | `settings-4` | Writers for the Overlord's authority rows; the `change-setting` act kind; the Overlord's settings reader and propose doors; the `settings` item action | S2; the `overlord` coordinator's agreement | S3, S5 |
| S7 | `settings-5` | The bootstrap's `--settings <file>` | S5; #4861 merged | none |
| D2 | `defaults-2` | The defaults rest (section 5) | programme wave 14 (`ccd/ccd`) | S1 to S6 |

*Table 3. The waves. Two tickets are new (`settings-2b`, `settings-3b`); the coordinator adds them on the plan record.*

```mermaid
flowchart LR
  S1["S1 catalogue<br/>and Export"] --> S2["S2 planner<br/>and Apply"]
  S2 --> S3["S3 accounts,<br/>projects, test box"]
  S2 --> S5["S5 box op<br/>and CLI"]
  S4["S4 settings set<br/>and guards"] --> S5
  S2 --> S6["S6 the Overlord"]
  AG["overlord coordinator<br/>agrees"] -.-> S6
  S5 --> S7["S7 install<br/>--settings"]
  PR["#4861 merged"] -.-> S7
  W14["programme wave 14"] -.-> D2["D2 defaults rest"]
```

*Figure 1. What each wave waits for. Dotted edges are outside this plan.*

Files more than one wave touches, and how they meet:

| File | Waves | How |
|---|---|---|
| `server/src/server.ts` (route registration) | S1, S2, S6 | Each adds one `register…` call; S1 → S2 → S6 run in order |
| `pwa/src/lib/api.ts` | S1, S2, S5 | New methods only; in order |
| `CLAUDE.md` | S1, S2, S4, S6 | S1 and S2 add door sentences, S4 a SAFETY bullet, S6 a door sentence. S4 runs beside S1 and S2, so the second to land merges `main` |
| `server/test/box-token-census.test.ts` | S1, S2, S6 | In order |
| `ccd/ccrc` | S4, S5, D2 | S4 adds the verb, S5 the two sub-words after S4 lands; D2 touches `_launchd_class` and `_inst_agent_env`, other hunks |
| `shared/api.ts` | S4 (`childDenyRules`), S5 (op types) | Different hunks |
| `server/test/settings-defaults-census.test.ts` | D2; #4861 | D2 is dispatched after #4861 lands |

*Table 4. Shared files.*

## 3. Interfaces later waves rely on

S1 and S2 fix these names. A later wave consumes them as written here; changing one is a deviation.

**`shared/settingsCatalogue.ts` (S1; L0, K).**

```ts
export type SettingClass = 'narrowing' | 'ordinary' | 'spend' | 'widening' | 'yours-alone' | 'secret';
export type SettingSection = 'fleet' | 'boxes' | 'security' | 'privacy' | 'overlord' | 'decisionModel' | 'accounts'
  | 'projects' | 'integrations' | 'secrets' | 'retiring' | 'stops' | 'measured';
export type SettingValue =
  | { kind: 'choice'; words: readonly string[] }        // ordered narrowest first when the class is by direction
  | { kind: 'int'; min: number; max: number }
  | { kind: 'size' }                                     // the box tables' size grammar, e.g. 12G
  | { kind: 'bool' }
  | { kind: 'pools' }                                    // a list of pool names (POOL_NAME_RE)
  | { kind: 'text'; max: number }                        // shown only; never on a write path
  | { kind: 'status' };                                  // secrets: { set: boolean }
export type SettingDefault =
  | { kind: 'value'; value: string | number | boolean | null }
  | { kind: 'auto' }                                     // measured or derived; "auto" in the document
  | { kind: 'switch'; name: SwitchName }                 // the switchboard row's default, never restated
  | { kind: 'box' };                                     // the box's own default, read from box-settings.json
export type SettingDirection =
  | { kind: 'fixed'; cls: SettingClass }
  | { kind: 'order' }                                    // a move later in `words`, or a larger number, widens
  | { kind: 'authority'; move: 'rung' | 'account-set' | 'model-class' | 'decision-row' | 'designation' };
export interface SettingEntry {
  readonly path: string;            // e.g. 'boxes.<node>.sessionSliceMemoryMax', 'accounts.<id>.pool', 'retiring.automation.stallWatch'
  readonly section: SettingSection;
  readonly owner: SwitchOwner;      // the owning context, shared/switches.ts's words
  readonly door: string;            // 'POST /api/coord/roll-idle', 'ccrc settings set', or 'do-it-there: <place>'
  readonly value: SettingValue;
  readonly default: SettingDefault;
  readonly direction: SettingDirection;
  readonly write: 'apply' | 'do-it-there' | 'read-only';
  readonly restart?: string;        // the service whose next start applies it (BOX_SETTING_TABLE's 'update' rows: the next update)
  readonly box?: CcrcSettingName;   // a box key's CCRC name; BOX_SETTING_TABLE supplies its class
  readonly switch?: SwitchName;     // a switchboard row; its storage and default are read from SWITCHES
  readonly auditStep?: number;      // retiring only: the settings audit's "How to ship it" step that removes it
}
export const SETTINGS_CATALOGUE: readonly SettingEntry[];
export const NAMED_EXCLUSIONS: Readonly<Record<string, string>>;   // a key or CCRC name -> why it is not in the document
export function entryFor(path: string): SettingEntry | null;       // matches the placeholders <node>, <id>, <name>, <row>
```

**`shared/settingsDoc.ts` (S1; L0, K).**

```ts
export const SETTINGS_DOC_VERSION = 1;
export type SettingsDocument = { version: 1; revision: string } & Record<SettingSection, unknown>;
export interface DocProblem { readonly path: string; readonly word: 'not-json' | 'version' | 'unknown-key' | 'bad-value' | 'secret-value' | 'secret-shape'; readonly at?: { line: number; column: number } }
export function checkDocumentText(text: string): { ok: true; doc: SettingsDocument } | { ok: false; problems: DocProblem[] };
export interface Change { readonly path: string; readonly from: unknown; readonly to: unknown }
export function changesOf(live: SettingsDocument, pasted: SettingsDocument): Change[];   // patch: present and different only; stops and measured skipped
export type PlanVerdict = 'applies' | 'confirm' | 'restart' | 'do-it-there' | 'refused';
export interface PlanLine { readonly path: string; readonly from: unknown; readonly to: unknown; readonly verdict: PlanVerdict; readonly cls: SettingClass; readonly why: string | null; readonly place: string | null }
export interface SettingsPlan { readonly revision: string; readonly stale: { readonly moved: readonly string[] | null } | null; readonly lines: readonly PlanLine[]; readonly stepUp: boolean }
export type ApplyOutcome = 'applied' | 'unchanged' | 'refused' | 'unmeasured' | 'skipped';
export interface ApplyLine { readonly path: string; readonly outcome: ApplyOutcome; readonly detail: string | null }
export interface SettingsApplyAnswer { readonly lines: readonly ApplyLine[]; readonly live: SettingsDocument }
```

`checkDocumentText` is the browser's check and the server's first check: JSON, `version`, every key known to the
catalogue, each value's shape, `secrets.*` status only, and no string value that `redactCount` counts as a secret. It
never echoes a value.

**`server/src/settings/ports.ts` (S2; L2, K).** Declared by the planner, the consumer:

```ts
export type WriteResult =
  | { kind: 'applied' } | { kind: 'unchanged' }
  | { kind: 'refused'; word: string; detail: string }    // the owner's own refusal word, unchanged
  | { kind: 'unmeasured'; why: string };                 // the owner could not tell; never folded into refused
export interface SettingWriter {
  /** The owner's own check of one change, reading nothing it would not read itself; null when it would accept. */
  check(change: Change): Promise<{ word: string; detail: string } | null>;
  write(change: Change, actor: RecordedActor): Promise<WriteResult>;
}
/** One writer per catalogue path pattern. A path with no writer plans as 'do-it-there'. */
export type SettingWriters = ReadonlyMap<string, SettingWriter>;
```

**`server/src/settings/planner.ts` (S2; L1, K).**
`planSettings(live: SettingsDocument, pasted: SettingsDocument, writers: ReadonlySet<string>, ownerChecks: ReadonlyMap<string, { word: string; detail: string } | null>, held: (revision: string) => SettingsDocument | null): SettingsPlan`
and `applyOrder(plan: SettingsPlan): readonly PlanLine[]` (narrowing first, then the rest, each group in catalogue order).
`settingDirection(entry: SettingEntry, from: unknown, to: unknown): 'narrows' | 'widens'` lives beside it
(`server/src/settings/direction.ts`, L1). For `authority` it builds the move and calls `authorityDirection`; it never
restates that rule.

**`server/src/settings/revision.ts` (S1; L1, K).** `revisionOf(doc: SettingsDocument): string`: the first 8 hex of
sha-256 over the canonical JSON of every key whose entry `write` is not `read-only`. Stops and measured values are
excluded by construction.

## 4. The waves

Each wave lists the files its worker claims, its new files with ring and context, the interfaces it fixes, and its tasks.
Each test named below is written first and seen red. A guard's test also reds under a mutation of the guard.

### S1. The catalogue, the document and Export (`settings-1`)

**Claims:** `shared/settingsCatalogue.ts`, `shared/settingsDoc.ts`, `server/src/settings/compose.ts`,
`server/src/settings/revision.ts`, `server/src/settings/readings.ts`, `server/src/settings/routes.ts`,
`server/src/server.ts`, `pwa/src/screens/settings/EditAsJsonSection.tsx`, `pwa/src/screens/settings/editAsJsonWords.ts`,
`pwa/src/screens/settings/SettingsIndex.tsx`, `pwa/src/lib/api.ts`, `server/test/box-token-census.test.ts`, `CLAUDE.md`,
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` (the K row gains `settings/**`), the new tests below.

| New file | Ring | Context |
|---|---|---|
| `shared/settingsCatalogue.ts`, `shared/settingsDoc.ts` | L0 | K |
| `server/src/settings/compose.ts`, `revision.ts` | L1 | K |
| `server/src/settings/readings.ts` (reads each owner's existing reader: the coordination store's getters, the roster, the update intent, `box-settings.json` through `boxSettingsLane`'s reader, the decision model rows, the Overlord's settings) | L3 | K |
| `server/src/settings/routes.ts` | L4 | K |
| `pwa/src/screens/settings/editAsJsonWords.ts` | L1 | K |
| `pwa/src/screens/settings/EditAsJsonSection.tsx` | L4 | K |

The "legitimately different" record for the catalogue, stated in its header comment: `SWITCHES` and `BOX_SETTING_TABLE`
own each switch's storage and default and each box key's display class. The catalogue owns only what neither holds: the
document path, the class, the door and the audit step. Where a switch or a box key is behind an entry, the entry names it
and derives the rest. A census pins that no entry restates a default its switch row holds.

- [ ] **Task 1: the catalogue and its census.** Write `server/test/settings-catalogue-census.test.ts` first, with six arms:
  (a) every `box` in the catalogue is in `CCRC_SETTINGS` (read with `ccrcSettingsNames`, `server/test/ccrcSettingsLine.ts`);
  (b) every `CCRC_SETTINGS` key is a kept entry, a `retiring` entry or a `NAMED_EXCLUSIONS` key;
  (c) every setting the audit keeps (a hand list `AUDIT_KEPT` in the test, from the audit's "Set-up (once)" and "Kept with a default" tables) has an entry or a named exclusion;
  (d) every entry has a `default` and a `direction`, and a `switch` entry's default is `{ kind: 'switch' }`, never a value;
  (e) every `retiring` entry has an `auditStep` from 1 to 12;
  (f) an entry with `write: 'apply'` and a `box` has `BOX_SETTING_TABLE` class `value`; `is-set` and `origin` box keys are `read-only` or `do-it-there`.
  Mutations to show red: drop one CCRC key from the catalogue; give a switch entry a literal default; mark an `origin`
  key `apply`. Then write the catalogue: every Table 4 row of the spec, with G4 to G8 applied, and every remaining
  `CCRC_SETTINGS` key under `retiring.<node>` by its own name. The test box's 32 `omit` keys go under
  `retiring.testBox` with `auditStep: 8`, `write: 'do-it-there'` until S3.
- [ ] **Task 2: the document's check.** Cases in `server/test/settings-doc-check.test.ts`:
  `checkDocumentText('{')` answers `not-json` with line 1; an unknown key answers `unknown-key` naming its path; `secrets.x =
  {"set":"yes"}` answers `secret-value`; a fixture token shape in `projects.project-a.pool` answers `secret-shape` and the
  answer's JSON does not contain the token; `changesOf` returns only keys present and different, and none under `stops`
  or `measured`.
- [ ] **Task 3: composition and revision.** `composeDocument(readings: SettingsReadings): SettingsDocument` in
  `compose.ts`, a pure function over what `readings.ts` gathered; an unreadable owner shows its keys as `null` plus a
  `measured.unreadable` list, never as a default. Tests: a fixture of readings composes Example 1 of the spec (with G4
  to G8 applied); moving a stop or a measured value leaves `revisionOf` unchanged; moving `overlord.rung` changes it.
- [ ] **Task 4: `GET /api/settings`.** Session or box token (the CLI of S5 calls it through `ccrc-api`), the dual-credential
  shape of `GET /api/landing`. It answers the document and holds the revision's snapshot in a bounded in-process map (16
  entries), which S2's stale answer reads. Add the door to the census and the sentence to CLAUDE.md's box-token bullet in
  the same commit. Test: armed with no credential, 401; with a session, 200 and a document `checkDocumentText` accepts.
- [ ] **Task 5: Edit as JSON, read only.** The page shows the live document in a read-only `<textarea>`, with Copy all and
  Download (`overlord-settings.json`), and states which sections apply in this build. A PWA test renders it from a
  fixture, and checks that Copy all writes exactly the fetched text. A second test checks that the page offers no Paste
  yet.

**Produces:** the catalogue, `checkDocumentText`, `changesOf`, `composeDocument`, `revisionOf`, the held-snapshot map's
`held(revision)`, `GET /api/settings`.

### S2. The planner, Check and Apply, and the coordination rows (`settings-2`)

**Claims:** `server/src/settings/{ports,planner,direction,applyRoutes}.ts`, `server/src/coord/settingWriters.ts`,
`server/src/coord/routes.ts`, `server/src/continuity/routes.ts` (renewal mode), `server/src/update/routes.ts` (the channel),
`server/src/server.ts`, `pwa/src/screens/settings/EditAsJsonSection.tsx`, `editAsJsonWords.ts`, `pwa/src/lib/api.ts`,
`server/test/box-token-census.test.ts`, `CLAUDE.md`, tests.

| New file | Ring | Context |
|---|---|---|
| `server/src/settings/ports.ts` | L2 | K |
| `server/src/settings/planner.ts`, `direction.ts` | L1 | K |
| `server/src/settings/applyRoutes.ts` | L4 | K |
| `server/src/coord/settingWriters.ts` (the C5 writers: each wraps a lifted door body) | L4 | C5 |
| `server/src/update/settingWriters.ts` (the channel) | L4 | C7 |

- [ ] **Task 1: characterization first.** For each door this wave lifts, pin today's answers before moving anything. The
  doors: stall watch, roll idle, plain auto memory, coordinator advisor, dispatch abandon, run close (three), collect lane,
  renewal mode, the caps, the update intent's `channel`. The test is `server/test/settings-door-characterization.test.ts`:
  for each door, a good body, a bad body, and the feed row's text. It runs green on `main` before any move. The move
  commit changes only imports.
- [ ] **Task 2: lift each body.** Each door's validate-write-record becomes one exported function in its own context, for
  example `applyRollTargets(coord, targets, actor, notify): RollIdleView`. The route calls it. Nothing else changes, and
  the characterization test stays green unchanged.
- [ ] **Task 3: the planner.** `server/test/settings-planner.test.ts`, red first, with these cases:
  - a revision mismatch gives `stale` with `moved` from `held`, or `moved: null` when nothing is held;
  - a value the owner check refuses gives `refused` with the owner's words;
  - a path with no writer gives `do-it-there` with its card;
  - a narrowing gives `applies`;
  - `updateChannel` `stable` to `dev` gives `confirm` and `stepUp: true`;
  - the workers cap up gives `confirm` (spend);
  - `null` gives the entry's default;
  - `applyOrder` puts narrowing lines first.

  `settingDirection` cases include one authority move, a rung `advise` to `chat`, which reads `narrows` through
  `authorityDirection`.
- [ ] **Task 4: `POST /api/settings/plan` and `POST /api/settings/apply`.** Plan: session-gated, answers while sign-in is
  dark, runs `checkDocumentText` and then the planner. Apply: re-plans under the coordination serialiser and refuses
  `auth-off` while sign-in is dark. It refuses `has-refused` while any line is refused. It asks the account gate's step-up
  once when `stepUp`. It writes in `applyOrder` and answers `SettingsApplyAnswer` with the live document re-read. A failed
  line does not undo earlier lines (Review Focus 4). Both doors join the census, with their CLAUDE.md sentence.
  Tests: `settings-apply-route.test.ts` (dark, armed, step-up asked once, a mid-run refusal) and
  `settings-apply-stale.test.ts`.
- [ ] **Task 5: the editor.** Paste, Format, Check, Apply and Reset. The browser runs `checkDocumentText` before any
  request and refuses a secret by key name. The plan list shows the five verdicts in the spec's words. Apply shows the
  step-up once. PWA tests: a pasted secret sends no request; Check renders each verdict; Apply's answer replaces the text
  with the live document.

**Produces:** `SettingWriter`, `SettingWriters`, `planSettings`, `applyOrder`, `settingDirection`, the two doors, the
registry function `registerSettingWriters(map, writers)` that each later wave calls from the composition root.

### S3. Accounts, projects and the test box (`settings-2b`)

**Claims:** `server/src/accounts/settingWriters.ts`, `server/src/accounts/routes.ts`, `server/src/linking/settingWriters.ts`,
`server/src/linking/routes.ts`, `server/src/settingWritersFleet.ts` (project pool, account pool), `server/src/server.ts`,
`server/src/testboxAdmin.ts`, tests.

| New file | Ring | Context |
|---|---|---|
| `server/src/accounts/settingWriters.ts` (on or off through the `account` op, `fableBilling` through `set`) | L4 | C1 |
| `server/src/settingWritersFleet.ts` (account pool through the pool edge writer, project pool through its ccd verb) | L4 | C1 |
| `server/src/linking/settingWriters.ts` (treat as public through the linking door's override) | L4 | C4 |
| `server/src/testboxSettingWriters.ts` (ssh port and login user through `testbox-admin`'s `settings-fleet`) | L4 | C2 |

- [ ] **Task 1: characterization** of `POST /api/accounts/:id/{enable,disable,set}`, `POST /api/pools/accounts/:id`,
  `POST /api/projects/:project/pool`, `POST /api/projects/:project/linking` and the test box's `settings-fleet` sub,
  green on `main`.
- [ ] **Task 2: lift and register** each body as S2 did. An account or a project missing from the live document plans
  `do-it-there` ("add it in Accounts", "Add project"), never a removal. Turning an account on is `yours-alone`, so it plans
  `confirm`. An unrostered pool name keeps the door's warning as the line's `why`, not a refusal.
- [ ] **Task 3: the test box's keys.** `integrations.testBox.sshPort` and `loginUser` become `apply`. The 32 `retiring.testBox`
  keys become `apply` through `settings-fleet` or `settings-box`, whichever the key's side names.
  `integrations.testBox.address` stays `do-it-there` (an address).
  Test: a write of the ssh port runs one `settings-fleet` op with that field alone.

### S4. `ccrc settings set` and its guards (`settings-3`)

**Claims:** `ccd/ccrc`, `ccd/session-hook.sh`, `server/src/coord/approvalguard.ts`, `shared/api.ts` (`childDenyRules`),
`server/test/fixtures/approvals/guard-corpus.json`, `server/test/approvalguard.test.ts`,
`server/test/session-hook-approval-deny.test.ts`, `server/test/ccrc-settings-verb.test.ts`,
`server/test/ccrc-settings-set.test.ts` (new), `CLAUDE.md` (SAFETY), `docs/manual/README.md`, growth waivers if
`growth-check` asks (run it armed, `GROWTH_CHECK=1`, before the push).

No new TS file. The verb lives beside `cmd_settings` in `ccd/ccrc`.

- [ ] **Task 1: the verb, red first.** `ccrc settings set <KEY> <VALUE> [--expect <old>] [--from console]`, in
  `server/test/ccrc-settings-set.test.ts` on a fixture HOME. Cases:
  - a key outside the closed list (any `BOX_SETTINGS_TABLE` class but `value`) is refused by name;
  - a value its check refuses is refused with `_set_says`'s words, and the file is unchanged;
  - a good value replaces the key's line in place and keeps the comment above it, or appends a line when none names it;
  - `--expect` that differs from the file's value is refused `moved`, and nothing is written;
  - the write is atomic (`_tmp_guard`, temp and rename) and holds `~/.ccrc/update.lock`;
  - `settings set` refuses inside a Claude Code session, in a `cc-*` pane, and with no terminal;
  - `--from console` refuses the first two but not the third (D-9652);
  - `--from console` without `--expect` is refused.

  The closed list is `BOX_SETTINGS_TABLE`'s `value` rows, never a second list.
- [ ] **Task 2: the guards.** The classifier's forbidden row (`FORBIDDEN_PATTERNS`, `server/src/coord/approvalguard.ts`),
  the child deny file (`childDenyRules`, `shared/api.ts`) and the hook's verb row (`ccd/session-hook.sh`, the sizing rows'
  pattern and their command-position reading) all name `settings set` under both names, `ccrc` and `overlord`. Bare
  `ccrc settings` and `settings export` stay open. Guard corpus rows for each form, with must-allow rows for the reads.
  Mutation: deleting each row reds its own test.
- [ ] **Task 3: SAFETY.** One CLAUDE.md bullet in the shape of the sizing-apply bullet, plus the manual's verb list. A
  session never runs `ccrc settings set` or `overlord settings set`. The console reaches it through the `settings` agent
  op (S5) only.

**Produces:** the verb and its `--from console --expect` form, which S5's op runs.

### S5. The box op, the box keys and the command line (`settings-3b`)

**Claims:** `shared/agent-protocol.ts`, `agent/src/settingsOp.ts` (new), `agent/src/server.ts`, `server/src/io.ts` (the
local arm), `server/src/update/settingWriters.ts`, `server/src/settings/readings.ts`, `ccd/ccrc`, `ccd/ccrc-api`,
`pwa/src/screens/settings/EditAsJsonSection.tsx`, `pwa/src/lib/api.ts`, tests.

| New file | Ring | Context |
|---|---|---|
| `agent/src/settingsOp.ts` (the spawn port, `modelsop.ts`'s shape) | L3 | (agent) |
| `server/src/update/boxSettingWriter.ts` | L4 | C7 |

- [ ] **Task 1: the op.** `SettingsOpReq { op: 'settings'; sub: 'show' | 'set'; key?: string; value?: string; expect?: string }`
  in `shared/agent-protocol.ts`, with `buildSettingsArgv` in the same file. `show` runs `ccrc settings --json`. `set`
  runs `ccrc settings set <KEY> <VALUE> --expect <old> --from console`. Both use the absolute launcher and an explicit
  `{HOME, PATH, LANG}`, and stderr is dropped. The outcome keeps `refused` (with the verb's word), `moved`, `timeout`,
  `too-large` and `unsupported` apart: an older agent answers `unsupported`, and the planner reads that as
  `do-it-there`. Tests: `agent/test/settings-op.test.ts` with a recorder spawn; the server's local arm runs the same
  module.
- [ ] **Task 2: the box writer and the fresh read.** The writer's `check` asks `show` fresh, never the five-minute file.
  Its `write` runs `set` with `expect` set to the value Check read, then asks `show` again for the answer. `restart`
  comes from `BOX_SETTING_TABLE`'s `applies`: `update` reads "takes effect at the next update". Test: `moved` becomes a
  plan line the browser shows (Review Focus 5).
- [ ] **Task 3: the command line.** `ccrc settings export` prints `GET /api/settings` through a new `ccrc-api` row
  (`settings show`), and only reads. `ccrc settings apply <file> --box-only` is operator only. It runs the built
  catalogue's `checkDocumentText` and `changesOf` with the private Node (`$CCRC_NODE`) on the placed tree's
  `server/dist/shared/` modules, then `settings set` for this node's box keys. It prints the rest of the plan as "apply
  this in the console". Tests: export prints a document the checker accepts; `--box-only` writes only this node's keys.
- [ ] **Task 4: the editor's box keys.** `boxes.<node>.*` and `retiring.<node>.*` keys of class `value` become `apply`.

### S6. The Overlord (`settings-4`): needs the `overlord` programme's coordinator's agreement before dispatch

**Claims:** `shared/overlord.ts`, `shared/ledgers.ts` (`ItemAction`), `server/src/coord/overlordDoors.ts`,
`server/src/coord/overlordSettingsRoutes.ts` (new), `server/src/coord/overlordSettingWriters.ts` (new),
`server/src/coord/overlordRoutes.ts`, `server/src/coord/decisionModelRoutes.ts`, `server/src/coord/ledgersRoutes.ts`,
`server/src/coord/settingsItem.ts` (new), `server/test/overlord-act-catalogue.test.ts`,
`server/test/overlord-act-compensators.test.ts`, `server/test/overlord-act-ceiling.test.ts`,
`server/test/box-token-census.test.ts`, `CLAUDE.md`, `ccd/overlord-skill/SKILL.md` only if its coordinator asks,
`pwa/src/ledgers/**` (the item's tap), tests.

| New file | Ring | Context |
|---|---|---|
| `server/src/coord/overlordSettingWriters.ts` (rung, model class, account set, retire, decision gates: each the lifted door body) | L4 | C5 |
| `server/src/coord/settingsItem.ts` (the item's verdict: actors, done note, decline note; `switchItem.ts`'s shape) | L1 | C5 |
| `server/src/coord/overlordSettingsRoutes.ts` (the reader and propose doors) | L4 | C5 |

The interface the `overlord` coordinator agrees to, in one place:
- **Act row.** `'change-setting'`: class none (`classes: []`), `reversibility: 'compensable'`, a new compensator
  `'operator-setting'` whose door is `POST /api/settings/apply`, `rungs: ADVISE_UP` (refuse at `off` and `chat`, allow at
  `advise` and `full`), a new ceiling group `setting` with `perProgramme: null` and `all: 6`, `leastStrength: 'attributed'`.
  It performs a narrowing change only. The door refuses any other class before the cell is asked.
- **Doors.** `GET /api/overlord/settings`, a reader door (act `read`, not fenced, under a read ceiling). `POST
  /api/overlord/settings/propose`, a write door with its own fenced row: the box token in its own `onRequest`, then the
  Overlord gate with `act: 'change-setting'`. Both rows are added to `OVERLORD_DOORS`, both are named in the census, and
  both get a CLAUDE.md sentence.
- **Item action.** `{ verb: 'settings'; changes: Change[]; revision: string }`, raised by the propose door for every
  non-narrowing line. The operator's tap on Waiting on you re-plans it, then applies it through `POST /api/settings/apply`'s
  own body, with the step-up when the plan widens. The decline closes the item with a note. A `secret` line raises a
  `secret` item instead, and nothing else.

- [ ] **Task 1: the catalogue row, red first.** Add `change-setting` to `TABLE_4` in `overlord-act-catalogue.test.ts`, the
  compensator and the ceiling group to their tests, then to `shared/overlord.ts`. D-8126's test holds unchanged.
- [ ] **Task 2: the authority writers.** Characterization of the four Overlord doors and the two decision-model doors,
  then lift their bodies. They become `apply` from the editor. Anything on the critical list (§7.5.1 of the Overlord
  design) keeps its widening class whatever the direction.
- [ ] **Task 3: the two doors and the item.** Tests:
  - a token holder that is not the Overlord is refused `not-the-overlord`;
  - at `chat` a narrowing is refused by the cell;
  - at `advise` a narrowing is applied and journalled as a `change-setting` act;
  - an ordinary, spend or widening change raises one `settings` item and applies nothing;
  - the operator's tap applies it, with one step-up for a widening;
  - a proposal for a key with no writer raises a "do it there" item.

### S7. The installer reads a settings file (`settings-5`)

Planned against `main` after #4861 lands. #4861 changes `install.sh`'s profile step (`_bs_profile`) and its final doctor
step (step 10). S7 adds a flag beside `--yes` and a step after the install, so it rebases onto those lines rather than
conflicting with them.

**Claims:** `install.sh`, `ccd/ccrc` (`cmd_install` passes the file on), `server/test/install-bootstrap.test.ts`,
`server/test/install-settings-file.test.ts` (new), `docs/manual/README.md`.

- [ ] **Task 1: the flag.** `--settings <file>` (bash 3.2): read once, before the plan. The bootstrap asks no question the
  file answers: `boxes.<this node>.role` answers `--role`, and the other box's `address` answers the pairing question. An
  unreadable file or a bad document stops before any change (exit 2), naming the problem and never a value. Test with a
  pty: a file with a role asks no role question.
- [ ] **Task 2: the box keys.** After the install converges and before the finish, run `ccrc settings apply <file>
  --box-only`. Every console-side line is printed as "apply this in the console once you have signed in". Sign-in is
  dark on a fresh box, so Apply would refuse there (G13). Test: a fixture file sets this box's session slice memory and
  leaves the rest for the console.
- [ ] **Task 3: the bash 3.2 scan** (`install.sh`'s scan test) passes with the new code.

### D2. The defaults rest (`defaults-2`)

**Claims:** `ccd/ccd` and `ccd/ccrc` (the byte-identical `_launchd_class`, `_project_origins_dir`, `_inst_agent_env`),
`ccd/history/lib.mjs` (through the history coordinator: it is gate code), `server/src/coord/digest.ts`,
`server/src/coord/hibernate.ts`, `ccd/ccrc-doctor-checks` (snapshot posture), `deploy/` templates,
`server/test/settings-defaults-census.test.ts`.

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
| `defaults-1` | Met by #4522 (wave 6). No settings wave carries it. S1's census arm (d) adds the one part this programme's document owns: every catalogue entry has a defined default | Wave 6 shipped its ruling's text: a census of every file a reader reads (`settings-defaults-census.test.ts`, about 160 names), a commented `ccrc.env` with every default, and `ccclip.env`. Its owed rows were split off as `defaults-2` by the coordinator's call 4036. The coordinator closes the ticket on that evidence |
| `defaults-2` | A wave of its own, D2, after programme wave 14 | Its files are `ccd/ccd`, `ccd/ccrc`'s install and platform regions, the history library (gate code, through the history coordinator) and two server readers. No settings wave touches any of them except `ccd/ccrc`, in other hunks. Folding it into S1 would make S1 wait for wave 14 and the history coordinator, for no shared interface. The five hand files it templates are settings the audit removes or derives. They are named exclusions in the catalogue, since no door writes them |

*Table 5. The defaults tickets.*

## 6. Coordination outside this programme

- **S6 and the `overlord` programme.** Before S6 is dispatched, this programme's coordinator mails that programme's
  coordinator with S6's interface block (section 4, S6). It asks for agreement on three changes:
  - the act row, the compensator and the ceiling group (values `null` and 6);
  - the two door rows;
  - the `settings` item action.

  S6 also changes `overlordRoutes.ts` and `decisionModelRoutes.ts`, where that programme's waves are often in flight. The
  dispatch waits for its claims to clear.
- **S7 and wave 13 (#4861).** S7 is dispatched only after #4861 merges, against that `main`. It depends on #4861's
  `_bs_profile` and step 10 only by position. If #4861 changes shape before merging, S7's brief re-reads it.
- **D2 and wave 14.** D2 is dispatched after wave 14, since both change `ccd/ccd`.

## Deviations found

- **D-9650** (the spec's Example 1 and Table 4, `fleet.releaseMirror`). The release mirror is `boxes.<node>.releaseMirror`,
  one per box, shown as its origin and changed there. Measured: `CCRC_RELEASE_BASE_URL` is a per-box key in `CCRC_SETTINGS`
  (`BOX_SETTINGS_TABLE` class `origin`), read by each box's own updater. A fleet key would need a second writer to keep
  two files equal, which D1 rules out. The spec's §6 already keeps an address off the closed list, so the key stays
  "Do it there".
- **D-9651** (the spec's §6, "a token the server mints and the box re-proves"). The `settings` op carries the value Check
  read (`--expect`). The box refuses `moved` when its file holds anything else. The agent link already authenticates the
  server. What needs re-proving at write time is the value, not the caller. A minted token would add a second secret on
  each box and prove nothing more. Reviewers check that no write runs without `--expect`; S4's test pins the refusal.
- **D-9652** (the spec's §6, the verb "refuses ... without a terminal" and is reached "through the installed direct
  entry"). The installed direct entry is `ccd`'s, and `settings set` is a `ccrc` verb. The agent op runs it the way it runs
  `ccrc account` and `ccrc models`: the absolute launcher, no terminal, with `--from console`. That form keeps both session
  refusals (`_ccrc_session_refuse`), drops only the terminal test of `_ccrc_operator_only`, and requires `--expect`.
  `--from` names the caller, as `ccrc update --from pwa` names the console. The
  classifier, the child deny file and the hook still refuse `settings set` in every form to every session. Like every
  operator-only check, this is a speed bump, not a wall.

## Where things stand

### Agreed

- The spec, D1 to D8, approved 2026-12-09; D7 superseded by item 1075 (this programme builds it).

### Waiting on you

- Nothing for the operator in this plan. The coordinator adds tickets `settings-2b` and `settings-3b`, closes `defaults-1`
  on #4522's evidence, and asks the `overlord` coordinator about S6.

### Later

- The Overlord applying ordinary changes itself at `full`, by its own ruling (spec, Later).
- `privacy.historyCapture`, `fleet.publishToVendorApp` and an account's fast tier join the document when each gets a
  door (G4, G6, G7).
- Rebasing a stale paste onto the live document; a history of applied documents.
