// The settings catalogue (settings plan 2026-12-13, wave S1; spec 2026-12-08 §2.3): every key the one settings document
// may hold, its door, its place, its check, its default and its class. L0, context K: it imports nothing outside
// `shared/` and no `node:*` module, so the console and the server read the same table.
//
// The "legitimately different" record (consolidation spec 2026-10-19). `SWITCHES` (`shared/switches.ts`) owns each
// switch's storage, owner and default, and `BOX_SETTING_TABLE` (`shared/api.ts`) owns each box key's display class,
// family, words and `applies`. This catalogue owns only what neither holds: the document path, the class, the door, the
// place, "yours alone" and the settings audit's step. Where a switch or a box key is behind an entry, the entry names it
// (`switch`, `box`) and derives the rest: `ownerOf` reads the switch row's owner, `restartOf` the box row's `applies`,
// `{ kind: 'box-choice' }` the box key's words and `{ kind: 'switch' }` the switch row's default. A census
// (`server/test/settings-catalogue-census.test.ts`) pins that no entry restates what its switch row or box row holds.
//
// The document is a view over every context's owners and holds no rule of its own (spec D1), which is why it is context
// K, as `screens/settings/**` is in the console.
import {
  AUTO_MODES, BOX_SETTING_TABLE, BOX_SETTING_VALUE_WORDS, COLLECT_LANE_CHOICES, NOTIFY_MODES, STALL_LEVELS, UPDATE_CHANNELS,
  type BoxSettingName, type StallLevelChoice,
} from './api.js';
import { CLAUDE_ROLL_TARGETS } from './claudeVersion.js';
import { RENEWAL_MODES, RENEWAL_MODE_DEFAULT } from './continuity.js';
import { ADVISOR_CAP_DEFAULT, ADVISOR_CAP_MAX, ADVISOR_CAP_MIN, ADVISOR_CHOICES } from './coordinatorAdvisor.js';
import {
  DECISION_CEILING_DEFAULT, DECISION_CEILING_MAX, DECISION_CEILING_MIN, DECISION_ROW_DEFAULT, DECISION_ROW_MODES,
} from './decisionModel.js';
import { DISPATCH_ABANDON_CHOICES } from './dispatch-abandon.js';
import { LANE_ARM_CHOICES } from './lane-arm.js';
import { NODE_ROLES } from './node-role.js';
import { OVERLORD_MODEL_CLASSES } from './overlord-designation.js';
import { RUNGS } from './overlord-ladder.js';
import { PLAIN_AUTO_MEMORY_CHOICES } from './plainAutoMemory.js';
import { BACKSTOP_DEFAULT } from './renewal-readings.js';
import { RUN_CLOSE_CHOICES } from './run-close.js';
import {
  ASKS_DISABLED_MARKER, AUTOCOMPACT_DISABLED_MARKER, CCRC_CARD_OFF_FILE, CHILD_RECLAIM_DISABLED_MARKER,
  CHILD_STALE_RECLAIM_LIVE_MARKER, CHILD_SUPERSEDED_RECLAIM_LIVE_MARKER, COLLECT_LANE_LIVE_MARKER, COLLECT_LOOSE_LIVE_MARKER,
  COMPACT_CARD_OFF_FILE, COORDINATOR_PAUSE_MARKER, COORDINATOR_ROSTER_CARD_LIVE_MARKER, DEAD_COORDINATOR_LANE_LIVE_MARKER,
  DELEGATION_ADOPT_MARKER, DEPS_SHED_LIVE_MARKER, DRIFT_PUSH_LIVE_MARKER, EXPIRE_CHILD_LIVE_MARKER, EXPIRE_LANE_LIVE_MARKER,
  GRAPH_GATE_OFF_FILE, HIBERNATE_DISABLED_MARKER, HIBERNATE_LIVE_MARKER, IDLE_NUDGE_DISABLED_MARKER, LANDING_CHECKS_LIVE_MARKER,
  LANDING_DISABLED_MARKER, MAIL_DISABLED_MARKER, MAIL_GATE_BUSY_MARKER, MAIL_GATE_BUSY_SHADOW_MARKER, MAIL_GATE_STRICT_MARKER,
  NESTED_RESCUE_LIVE_MARKER, ORPHAN_TREE_LIVE_MARKER, ORPHAN_TREE_RESCUE_LIVE_MARKER, PANE_SCOPE_STOP_LIVE_MARKER,
  RECLAIM_PAUSE_MARKER, RUNS_EXPIRE_COORDINATOR_GONE_MARKER, RUNS_EXPIRE_NEVER_STARTED_MARKER, SCOPE_SWEEP_BUSY_LIVE_MARKER,
  SCOPE_SWEEP_LIVE_MARKER, STALE_ARCHIVE_LIVE_MARKER, STALL_WATCH_DISABLED_MARKER, STOP_DONE_DISABLED_MARKER, SWITCHES,
  TESTBOX_REMOTE_LIVE_MARKER, type SettingSwitchName, type SwitchName, type SwitchOwner,
} from './switches.js';
import { TESTBOX_BOX_KEYS, TESTBOX_HOST_KEYS } from './testbox-admin.js';

export type SettingClass = 'narrowing' | 'ordinary' | 'spend' | 'widening' | 'secret';
const SETTING_CLASS_MAP: Record<SettingClass, true> = { narrowing: true, ordinary: true, spend: true, widening: true, secret: true };
export const SETTING_CLASSES: readonly SettingClass[] = Object.keys(SETTING_CLASS_MAP) as SettingClass[];
export type SettingSection = 'fleet' | 'boxes' | 'security' | 'privacy' | 'overlord' | 'decisionModel' | 'accounts'
  | 'projects' | 'integrations' | 'secrets' | 'retiring' | 'stops' | 'measured';
/** Written in the order an export writes the sections: the derived list keeps it. */
const SETTING_SECTION_MAP: Record<SettingSection, true> = {
  fleet: true, boxes: true, security: true, privacy: true, overlord: true, decisionModel: true, accounts: true, projects: true,
  integrations: true, secrets: true, retiring: true, stops: true, measured: true,
};
/** The document's sections, in the order an export writes them. */
export const SETTING_SECTIONS: readonly SettingSection[] = Object.keys(SETTING_SECTION_MAP) as SettingSection[];
export type SettingValue =
  | { kind: 'choice'; words: readonly string[] }        // ordered narrowest first when the direction is 'order'
  | { kind: 'box-choice' }                               // a box key's words, read from BOX_SETTING_VALUE_WORDS
  | { kind: 'switch-choice' }                            // a setting-column switch's words, read from its owner's type
  | { kind: 'int'; min: number; max: number }
  | { kind: 'size' }                                     // the box tables' value envelope (BOX_SETTING_VALUE_SHAPE), e.g. 12G
  | { kind: 'bool' }
  | { kind: 'pool' }                                     // one pool name (POOL_NAME_RE), or null for untagged (S1, as built)
  | { kind: 'pools' }                                    // a list of pool names (POOL_NAME_RE)
  | { kind: 'release-tag' }                              // a release tag (`isReleaseTag`), or null (S1, as built)
  | { kind: 'text'; max: number }                        // shown only; never on a write path
  | { kind: 'status' }                                   // { set: boolean }: a secret, or a box key shown only as set
  | { kind: 'backstop' }                                 // { hour: 0..23, zone: an IANA name }, the backstop door's whole body
  | { kind: 'elsewhere' };                               // no reader in version 1: Export writes {"doItThere": place} (G17)
/** A literal default. `null` is "not set" (an untagged pool, no pinned tag): S1 as built. */
export type SettingLiteral = string | number | boolean | null | Readonly<Record<string, string | number>>;
/** S1 as built (review 5935's F4): no `{ kind: 'box' }`. Every box key's default is `auto`: the box's own layers (the sized
 *  layer, then the built-in default) answer when the operator's line is removed, so no box default needs a reader. */
export type SettingDefault =
  | { kind: 'value'; value: SettingLiteral }             // a literal: a marker switch's entry, the two listed setting-column
                                                         // exceptions of the census's arm (d), and every entry with no switch
  | { kind: 'auto' }                                     // measured or derived; "auto" in the document when no override stands
  | { kind: 'switch' };                                  // a setting-column switch row's value word, read from SWITCHES
export type SettingDirection =
  | { kind: 'fixed'; cls: SettingClass }
  | { kind: 'order'; widening: SettingClass; words?: readonly string[] } // a move later in the words (its own, narrowest
                                                         // first, else the value's), a larger number, or false to true widens
  | { kind: 'designation'; widening: SettingClass }      // designate widens, retire narrows
  | { kind: 'authority'; move: 'rung' | 'account-set' | 'model-class' | 'decision-row'; widening: SettingClass };
export interface SettingEntry {
  readonly path: string;            // e.g. 'boxes.<node>.sessionSliceMemoryMax', 'accounts.<id>.pool', 'retiring.automation.stallWatch'
  readonly section: SettingSection;
  readonly owner?: SwitchOwner;     // only when no `switch` names it; a switch's owner is read from SWITCHES
  readonly door: string;            // the door that writes it today; several are joined by ' and '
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

/** An export's mark for a value it could not read (G24). Refused in a paste. */
export const UNREADABLE: { readonly unreadable: true } = Object.freeze({ unreadable: true as const });

/** The words of each setting-column switch the catalogue names with `switch-choice`, read from each owner's own type. A
 *  setting row that is not here takes another value kind. */
export const SWITCH_CHOICE_WORDS: Readonly<Partial<Record<SettingSwitchName, readonly string[]>>> = {
  'stall-watch-level': ['follow', ...STALL_LEVELS] satisfies readonly StallLevelChoice[],
  'collect-lane-choice': COLLECT_LANE_CHOICES,
  'roll-idle-targets': CLAUDE_ROLL_TARGETS,
  'dispatch-abandon-choice': DISPATCH_ABANDON_CHOICES,
  'run-close-never-started-choice': RUN_CLOSE_CHOICES,
  'run-close-claimant-crashed-choice': RUN_CLOSE_CHOICES,
  'run-close-claimant-gone-choice': RUN_CLOSE_CHOICES,
  'plain-auto-memory': PLAIN_AUTO_MEMORY_CHOICES,
  'coordinator-advisor': ADVISOR_CHOICES,
  'overlord-rung': RUNGS,
};

// ── Places ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const AT_BOX = "the box's terminal (ccrc.env)";
const AT_INSTALLER = 'the installer';
const AT_EXPOSE = "the box's terminal (ccrc expose)";
const AT_SECURITY = 'Settings › Security';
const AT_ACCOUNTS = 'the Accounts screen';
const AT_PROJECTS = "the project's page";
const AT_UPDATES = 'Updates';
const AT_RUNS = 'Runs (the workers cap)';
const AT_OVERLORD = 'the Overlord card';
const AT_DECISIONS = 'the Decision model card';
const AT_AUTOMATION = 'Settings › Automation';
// The Shadow lanes card renders on the Debug page (`pwa/src/screens/settings/DebugSection.tsx`), so Check and Apply send a
// person there (settings S3, the coordinator's addition).
const AT_SHADOW_LANES = 'Settings › Debug › Shadow lanes';
const AT_TESTBOX = 'the Test box card';
const AT_STOP = 'the Stop panel';
const AT_FLEET_TERMINAL = "the fleet box's terminal";
const AT_SERVER_TERMINAL = "the server box's terminal";
const AT_MEASURED = 'measured by the fleet; not a choice';

const BY_HAND_FLEET = 'by hand on the fleet box';

// ── Builders ───────────────────────────────────────────────────────────────────────────────────────────────────────
const fixed = (cls: SettingClass): SettingDirection => ({ kind: 'fixed', cls });
const order = (widening: SettingClass, words?: readonly string[]): SettingDirection =>
  (words === undefined ? { kind: 'order', widening } : { kind: 'order', widening, words });
const lit = (value: SettingLiteral): SettingDefault => ({ kind: 'value', value });
const AUTO: SettingDefault = { kind: 'auto' };
const SWITCH_DEFAULT: SettingDefault = { kind: 'switch' };

/** The two box keys the spec keeps (Table 4): the release mirror (D-9650) and the session slice's memory ceiling. */
const KEPT_BOX_PATHS: Readonly<Partial<Record<BoxSettingName, string>>> = {
  CCRC_RELEASE_BASE_URL: 'boxes.<node>.releaseMirror',
  CCRC_SESSION_SLICE_MEMORY_MAX: 'boxes.<node>.sessionSliceMemoryMax',
};

/** The test box's keys: no reader and no writer in the document in version 1 (G17, D-9654). */
const TESTBOX_KEYS: ReadonlySet<string> = new Set([...TESTBOX_HOST_KEYS, ...TESTBOX_BOX_KEYS]);

/** A box key's value kind: its words when it has some, the value envelope for a shown value, status for an is-set key. */
const boxValue = (k: BoxSettingName): SettingValue => {
  const cls = BOX_SETTING_TABLE[k].cls;
  if (cls === 'is-set') return { kind: 'status' };
  if (cls === 'origin') return { kind: 'text', max: 480 };
  return BOX_SETTING_VALUE_WORDS[k] ? { kind: 'box-choice' } : { kind: 'size' };
};

/** The settings audit's step that removes a box key (audit "How to ship it"): browser tools in step 3, every other env
 *  line in step 7, the env-file purge. */
const boxAuditStep = (k: BoxSettingName): number => (BOX_SETTING_TABLE[k].family === 'browser-tools' ? 3 : 7);

/** The box keys whose words open or close a protection, narrowest first (settings-3b): a move to a later word, or a clear
 *  back to the default where the default is the open word, widens, so Apply asks the step-up for it. `CCRC_ADMIN_MERGE`'s
 *  `auto` (ccd's default) lets the admin-merge door merge past review; `off` stops it. Every other box key is ordinary. */
const BOX_PROTECTION_ORDER: Readonly<Partial<Record<BoxSettingName, readonly string[]>>> = { CCRC_ADMIN_MERGE: ['off', 'auto'] };
const boxDirection = (k: BoxSettingName): SettingDirection => {
  const words = BOX_PROTECTION_ORDER[k];
  return words === undefined ? fixed('ordinary') : order('widening', words);
};

/** Every box key the spec does not keep and the test box does not own, under `retiring.<node>`, by its own name. */
const retiringBoxEntries = (): SettingEntry[] => (Object.keys(BOX_SETTING_TABLE) as BoxSettingName[])
  .filter((k) => KEPT_BOX_PATHS[k] === undefined && !TESTBOX_KEYS.has(k))
  .map((k): SettingEntry => {
    const shown = BOX_SETTING_TABLE[k].cls === 'value';
    return {
      path: `retiring.<node>.${k}`, section: 'retiring', owner: 'C7', door: shown ? 'ccrc settings set' : 'ccrc.env by hand',
      place: AT_BOX, value: boxValue(k), default: AUTO, direction: boxDirection(k), yoursAlone: true,
      write: shown ? 'writable' : 'never', box: k, auditStep: boxAuditStep(k),
    };
  });

/** A hand-only switch the audit removes: shown read only, by its own name (Table 6). */
const retiringSwitch = (name: SwitchName, auditStep: number): SettingEntry => ({
  path: `retiring.${name}`, section: 'retiring', door: BY_HAND_FLEET, place: AT_FLEET_TERMINAL, value: { kind: 'bool' },
  default: lit(false), direction: fixed('ordinary'), yoursAlone: false, write: 'read-only', switch: name, auditStep,
});

/** A stop: shown read only (spec D4). The spec's names where it has one, else the marker's own name (D-9658). */
const stop = (path: string, name: SwitchName, door: string): SettingEntry => ({
  path, section: 'stops', door, place: AT_STOP, value: { kind: 'bool' }, default: lit(false), direction: fixed('narrowing'),
  yoursAlone: false, write: 'read-only', switch: name,
});

/** A switch row's door, read from its own `writer` (the fast run on PR #4907: a door spelled here as well was copy that
 *  drifts). A setting-column row's writer is its door; a verb-backed row's reads `ccd <verb>, through <door>`. */
const THROUGH = ', through ';
export const switchDoor = (name: SwitchName): string => {
  const writer = SWITCHES[name].writer;
  const at = writer.indexOf(THROUGH);
  return at < 0 ? writer : writer.slice(at + THROUGH.length);
};

/** A setting-column Automation row the audit removes; writable through its door, its switch row's writer. */
const automation = (path: string, name: SettingSwitchName, auditStep: number): SettingEntry => ({
  path, section: 'retiring', door: switchDoor(name), place: AT_AUTOMATION, value: { kind: 'switch-choice' },
  default: SWITCH_DEFAULT, direction: fixed('ordinary'), yoursAlone: false, write: 'writable', switch: name, auditStep,
});

const secret = (path: string, owner: SwitchOwner, place: string): SettingEntry => ({
  path, section: 'secrets', owner, door: place, place, value: { kind: 'status' }, default: lit(false),
  direction: fixed('secret'), yoursAlone: true, write: 'never',
});

/**
 * Every key, in the spec's Table 4 order with G4 to G8, G15, G17, G19 and G21 applied, then the retiring, stop and
 * measured rows. `overlord.modelClass` and `overlord.accountPools` come before `overlord.running`, so a paste that changes
 * them and starts the Overlord applies them first (S7).
 */
export const SETTINGS_CATALOGUE: readonly SettingEntry[] = [
  // Each box's role and the other box's address: shown, changed by the installer.
  { path: 'boxes.<node>.role', section: 'boxes', owner: 'C7', door: 'ccrc install', place: AT_INSTALLER,
    value: { kind: 'choice', words: NODE_ROLES }, default: AUTO, direction: fixed('widening'), yoursAlone: true, write: 'never' },
  { path: 'boxes.<node>.address', section: 'boxes', owner: 'C7', door: 'ccrc install', place: AT_INSTALLER,
    value: { kind: 'text', max: 255 }, default: AUTO, direction: fixed('widening'), yoursAlone: true, write: 'never' },
  // Public access: the public name and sign-in are shown and changed on the box; the DNS secret is status only.
  { path: 'boxes.<node>.publicName', section: 'boxes', owner: 'C8', door: 'ccrc expose', place: AT_EXPOSE,
    value: { kind: 'text', max: 255 }, default: AUTO, direction: fixed('widening'), yoursAlone: true, write: 'never' },
  { path: 'security.signIn', section: 'security', owner: 'C8', door: 'ccrc auth on and ccrc auth off', place: AT_EXPOSE,
    value: { kind: 'bool' }, default: AUTO, direction: fixed('widening'), yoursAlone: true, write: 'never' },
  secret('secrets.dnsSecret', 'C8', AT_EXPOSE),
  secret('secrets.consolePassphrase', 'C8', AT_INSTALLER),
  // Server and agent ports and the proxy bind address: shown, changed by the installer.
  { path: 'boxes.<node>.serverPort', section: 'boxes', owner: 'C7', door: 'ccrc install', place: AT_INSTALLER,
    value: { kind: 'int', min: 1, max: 65535 }, default: lit(7788), direction: fixed('widening'), yoursAlone: true, write: 'never' },
  { path: 'boxes.<node>.agentPort', section: 'boxes', owner: 'C7', door: 'ccrc install', place: AT_INSTALLER,
    value: { kind: 'int', min: 1, max: 65535 }, default: lit(7789), direction: fixed('widening'), yoursAlone: true, write: 'never' },
  { path: 'boxes.<node>.proxyBind', section: 'boxes', owner: 'C7', door: 'ccrc install', place: AT_INSTALLER,
    value: { kind: 'text', max: 255 }, default: lit('*'), direction: fixed('widening'), yoursAlone: true, write: 'never' },
  // Accounts: on or off, pool, the costliest class (G7: the fast tier is left out, D-9657).
  { path: 'accounts.<id>.enabled', section: 'accounts', owner: 'C1',
    door: 'POST /api/accounts/:id/enable and POST /api/accounts/:id/disable', place: AT_ACCOUNTS, value: { kind: 'bool' },
    default: lit(true), direction: order('widening'), yoursAlone: true, write: 'writable' },
  { path: 'accounts.<id>.pool', section: 'accounts', owner: 'C1', door: 'POST /api/pools/accounts/:id', place: AT_ACCOUNTS,
    value: { kind: 'pool' }, default: lit(null), direction: fixed('ordinary'), yoursAlone: true, write: 'writable' },
  { path: 'accounts.<id>.costliestClassIncluded', section: 'accounts', owner: 'C1', door: 'POST /api/accounts/:id/set',
    place: AT_ACCOUNTS, value: { kind: 'bool' }, default: lit(false), direction: order('spend'), yoursAlone: true,
    write: 'writable' },
  // Projects: pool tag, treat as public. Both moves of treat as public confirm (D-9676): spec Table 8 lists marking a project
  // public as a narrowing, but the direction type cannot say that true narrows while false widens, so the entry errs to
  // widening both ways. S7 owns a reversed form, if the Overlord is to mark a project public without a confirmation.
  { path: 'projects.<name>.pool', section: 'projects', owner: 'C1', door: 'POST /api/projects/:project/pool',
    place: AT_PROJECTS, value: { kind: 'pool' }, default: lit(null), direction: fixed('ordinary'), yoursAlone: false,
    write: 'writable' },
  { path: 'projects.<name>.treatAsPublic', section: 'projects', owner: 'C4', door: 'POST /api/projects/:project/linking',
    place: AT_PROJECTS, value: { kind: 'bool' }, default: lit(false), direction: fixed('widening'), yoursAlone: false,
    write: 'writable' },
  // Approvals on a single box: shown, "Do it there" (G5, D-9655).
  { path: 'fleet.approvalsOnSingleBox', section: 'fleet', owner: 'C5', door: 'by hand on the server box',
    place: AT_SERVER_TERMINAL, value: { kind: 'bool' }, default: lit(false), direction: order('widening'), yoursAlone: true,
    write: 'never' },
  // The update intent's fleet-scope fields (D-9658) and the release mirror, one per box (G8, D-9650).
  { path: 'fleet.update.channel', section: 'fleet', owner: 'C7', door: 'POST /api/updates/intent', place: AT_UPDATES,
    value: { kind: 'choice', words: UPDATE_CHANNELS }, default: lit('stable'), direction: order('widening'), yoursAlone: true,
    write: 'writable' },
  { path: 'fleet.update.auto', section: 'fleet', owner: 'C7', door: 'POST /api/updates/intent', place: AT_UPDATES,
    value: { kind: 'choice', words: AUTO_MODES }, default: lit('off'), direction: order('widening'), yoursAlone: true,
    write: 'writable' },
  { path: 'fleet.update.notify', section: 'fleet', owner: 'C7', door: 'POST /api/updates/intent', place: AT_UPDATES,
    value: { kind: 'choice', words: NOTIFY_MODES }, default: lit('channel'), direction: fixed('ordinary'), yoursAlone: true,
    write: 'writable' },
  { path: 'fleet.update.pinnedTag', section: 'fleet', owner: 'C7', door: 'POST /api/updates/intent', place: AT_UPDATES,
    value: { kind: 'release-tag' }, default: lit(null), direction: fixed('widening'), yoursAlone: true, write: 'writable' },
  { path: KEPT_BOX_PATHS.CCRC_RELEASE_BASE_URL!, section: 'boxes', owner: 'C7', door: 'ccrc.env by hand', place: AT_BOX,
    value: boxValue('CCRC_RELEASE_BASE_URL'), default: AUTO, direction: fixed('widening'), yoursAlone: true, write: 'never',
    box: 'CCRC_RELEASE_BASE_URL' },
  // The workers cap and the session slice's memory ceiling: derived, with an override.
  { path: 'fleet.workersCap', section: 'fleet', owner: 'C5', door: 'POST /api/coord/caps', place: AT_RUNS,
    value: { kind: 'int', min: 1, max: 64 }, default: AUTO, direction: order('spend'), yoursAlone: true, write: 'writable' },
  { path: KEPT_BOX_PATHS.CCRC_SESSION_SLICE_MEMORY_MAX!, section: 'boxes', owner: 'C7', door: 'ccrc settings set',
    place: AT_BOX, value: boxValue('CCRC_SESSION_SLICE_MEMORY_MAX'), default: AUTO, direction: fixed('ordinary'),
    yoursAlone: true, write: 'writable', box: 'CCRC_SESSION_SLICE_MEMORY_MAX' },
  // The Overlord: model class and account pools before running (S7), then the rung and the start consent (D-9658).
  { path: 'overlord.modelClass', section: 'overlord', owner: 'C5', door: 'POST /api/overlord/model', place: AT_OVERLORD,
    value: { kind: 'choice', words: OVERLORD_MODEL_CLASSES }, default: lit('opus'),
    direction: { kind: 'authority', move: 'model-class', widening: 'widening' }, yoursAlone: false, write: 'writable' },
  { path: 'overlord.accountPools', section: 'overlord', owner: 'C5', door: 'POST /api/overlord/account-set',
    place: AT_OVERLORD, value: { kind: 'pools' }, default: AUTO,
    direction: { kind: 'authority', move: 'account-set', widening: 'widening' }, yoursAlone: false, write: 'writable' },
  { path: 'overlord.running', section: 'overlord', owner: 'C5',
    door: 'POST /api/overlord/designate and DELETE /api/overlord/designate', place: AT_OVERLORD, value: { kind: 'bool' },
    default: lit(false), direction: { kind: 'designation', widening: 'widening' }, yoursAlone: false, write: 'writable' },
  { path: 'overlord.rung', section: 'overlord', door: 'POST /api/overlord/rung', place: AT_OVERLORD,
    value: { kind: 'switch-choice' }, default: SWITCH_DEFAULT,
    direction: { kind: 'authority', move: 'rung', widening: 'widening' }, yoursAlone: false, write: 'writable',
    switch: 'overlord-rung' },
  // The consent's read words, narrowest first; no door writes `unconfirmed` (Table 6), and its row's default is prose,
  // so the entry carries the literal (the census's arm (d), second exception).
  { path: 'overlord.autoStart', section: 'overlord', door: 'POST /api/overlord/auto-start', place: AT_OVERLORD,
    value: { kind: 'choice', words: ['off', 'unconfirmed', 'on'] }, default: lit('unconfirmed'), direction: order('widening'),
    yoursAlone: false, write: 'writable', switch: 'overlord-auto-start' },
  // Decision model gates: the row's mode, and its ceiling (D-9658). The armed line is not a key (G16).
  { path: 'decisionModel.gates.<row>', section: 'decisionModel', owner: 'C5',
    door: 'POST /api/decision-model/rows/:id/arm and POST /api/decision-model/rows/:id/off', place: AT_DECISIONS,
    value: { kind: 'choice', words: DECISION_ROW_MODES }, default: lit(DECISION_ROW_DEFAULT.mode),
    direction: { kind: 'authority', move: 'decision-row', widening: 'widening' }, yoursAlone: false, write: 'writable' },
  { path: 'decisionModel.ceilings.<row>', section: 'decisionModel', owner: 'C5',
    door: 'POST /api/decision-model/rows/:id/ceiling', place: AT_DECISIONS,
    value: { kind: 'int', min: DECISION_CEILING_MIN, max: DECISION_CEILING_MAX }, default: lit(DECISION_CEILING_DEFAULT),
    direction: { kind: 'authority', move: 'decision-row', widening: 'spend' }, yoursAlone: true, write: 'writable' },
  // The test box: one pointer to its own card (G17, D-9654).
  { path: 'integrations.testBox', section: 'integrations', owner: 'C2', door: 'the Test box card', place: AT_TESTBOX,
    value: { kind: 'elsewhere' }, default: AUTO, direction: fixed('ordinary'), yoursAlone: false, write: 'never' },
  // The optional secrets, status only.
  secret('secrets.linear:<name>', 'C1', AT_SECURITY),
  secret('secrets.decisionModelKey', 'C5', AT_DECISIONS),
  secret('secrets.cloudApiToken', 'C8', AT_SECURITY),

  // ── retiring: every setting still read today that the audit removes (spec D8) ────────────────────────────────────
  ...retiringBoxEntries(),
  automation('retiring.automation.stallWatch', 'stall-watch-level', 4),
  automation('retiring.automation.rollIdle', 'roll-idle-targets', 3),
  automation('retiring.automation.plainAutoMemory', 'plain-auto-memory', 3),
  automation('retiring.automation.coordinatorAdvisor', 'coordinator-advisor', 3),
  { path: 'retiring.automation.coordinatorAdvisorCap', section: 'retiring', owner: 'C3',
    door: switchDoor('coordinator-advisor'), place: AT_AUTOMATION,
    value: { kind: 'int', min: ADVISOR_CAP_MIN, max: ADVISOR_CAP_MAX }, default: lit(ADVISOR_CAP_DEFAULT),
    direction: order('spend'), yoursAlone: true, write: 'writable', auditStep: 3 },
  automation('retiring.automation.dispatchAbandon', 'dispatch-abandon-choice', 3),
  automation('retiring.automation.runClose.neverStarted', 'run-close-never-started-choice', 11),
  automation('retiring.automation.runClose.claimantCrashed', 'run-close-claimant-crashed-choice', 11),
  automation('retiring.automation.runClose.claimantGone', 'run-close-claimant-gone-choice', 11),
  automation('retiring.automation.collectLane', 'collect-lane-choice', 11),
  // The verb-backed Automation doors (review 5935's F13 (a)): scope sweep's door takes `{on}`, pane scope stop's
  // `{state: 'live' | 'shadow'}`, delegation adopt's `{state: 'on' | 'off'}`.
  { path: 'retiring.automation.scopeSweep', section: 'retiring', door: switchDoor(SCOPE_SWEEP_BUSY_LIVE_MARKER), place: AT_AUTOMATION,
    value: { kind: 'bool' }, default: lit(false), direction: fixed('ordinary'), yoursAlone: false, write: 'writable',
    switch: SCOPE_SWEEP_BUSY_LIVE_MARKER, auditStep: 11 },
  { path: 'retiring.automation.paneScopeStop', section: 'retiring', door: switchDoor(PANE_SCOPE_STOP_LIVE_MARKER),
    place: AT_AUTOMATION, value: { kind: 'choice', words: ['shadow', 'live'] }, default: lit('shadow'),
    direction: fixed('ordinary'), yoursAlone: false, write: 'writable', switch: PANE_SCOPE_STOP_LIVE_MARKER, auditStep: 5 },
  { path: 'retiring.automation.delegationAdopt', section: 'retiring', door: switchDoor(DELEGATION_ADOPT_MARKER),
    place: AT_AUTOMATION, value: { kind: 'bool' }, default: lit(false), direction: fixed('ordinary'), yoursAlone: false,
    write: 'writable', switch: DELEGATION_ADOPT_MARKER, auditStep: 3 },
  { path: 'retiring.lanes.<row>', section: 'retiring', owner: 'C5', door: 'POST /api/coord/lane-arm', place: AT_SHADOW_LANES,
    value: { kind: 'choice', words: LANE_ARM_CHOICES }, default: lit('shadow'), direction: order('widening'),
    yoursAlone: false, write: 'writable', auditStep: 12 },
  { path: 'retiring.continuity.renewalMode', section: 'retiring', owner: 'C3', door: 'POST /api/coord/renewal-mode',
    place: AT_AUTOMATION, value: { kind: 'choice', words: RENEWAL_MODES }, default: lit(RENEWAL_MODE_DEFAULT),
    direction: fixed('ordinary'), yoursAlone: false, write: 'writable', auditStep: 3 },
  { path: 'retiring.continuity.renewalBackstop', section: 'retiring', owner: 'C3',
    door: 'POST /api/continuity/renewal-backstop', place: AT_AUTOMATION, value: { kind: 'backstop' },
    default: lit(BACKSTOP_DEFAULT), direction: fixed('ordinary'), yoursAlone: false, write: 'writable', auditStep: 12 },
  // The test box's remote switch: writable with no writer in version 1, so it plans "Do it there" (D-9654).
  { path: 'retiring.testBox.remote', section: 'retiring', door: 'POST /api/testbox/switch', place: AT_TESTBOX,
    value: { kind: 'bool' }, default: lit(false), direction: fixed('ordinary'), yoursAlone: false, write: 'writable',
    switch: TESTBOX_REMOTE_LIVE_MARKER, auditStep: 8 },
  // Hand-only switches the audit removes, by their own names (Table 6).
  // Named by the switchboard's own constants: a marker's name is spelled once, in `shared/switches.ts` (single-definition).
  retiringSwitch(ASKS_DISABLED_MARKER, 5),
  retiringSwitch(STOP_DONE_DISABLED_MARKER, 5),
  retiringSwitch(HIBERNATE_DISABLED_MARKER, 5),
  retiringSwitch(HIBERNATE_LIVE_MARKER, 5),
  retiringSwitch(EXPIRE_LANE_LIVE_MARKER, 11),
  retiringSwitch(EXPIRE_CHILD_LIVE_MARKER, 11),
  retiringSwitch(STALE_ARCHIVE_LIVE_MARKER, 5),
  retiringSwitch(COLLECT_LANE_LIVE_MARKER, 11),
  retiringSwitch(ORPHAN_TREE_LIVE_MARKER, 5),
  retiringSwitch(ORPHAN_TREE_RESCUE_LIVE_MARKER, 11),
  retiringSwitch(COLLECT_LOOSE_LIVE_MARKER, 11),
  retiringSwitch(DEAD_COORDINATOR_LANE_LIVE_MARKER, 11),
  retiringSwitch(RUNS_EXPIRE_NEVER_STARTED_MARKER, 11),
  retiringSwitch(RUNS_EXPIRE_COORDINATOR_GONE_MARKER, 11),
  retiringSwitch(NESTED_RESCUE_LIVE_MARKER, 5),
  retiringSwitch(DRIFT_PUSH_LIVE_MARKER, 5),
  retiringSwitch(CHILD_RECLAIM_DISABLED_MARKER, 5),
  retiringSwitch(CHILD_STALE_RECLAIM_LIVE_MARKER, 5),
  retiringSwitch(DEPS_SHED_LIVE_MARKER, 5),
  retiringSwitch(CHILD_SUPERSEDED_RECLAIM_LIVE_MARKER, 5),
  retiringSwitch(IDLE_NUDGE_DISABLED_MARKER, 5),
  retiringSwitch(GRAPH_GATE_OFF_FILE, 3),
  retiringSwitch(CCRC_CARD_OFF_FILE, 3),
  retiringSwitch(COMPACT_CARD_OFF_FILE, 3),
  retiringSwitch(MAIL_GATE_BUSY_MARKER, 4),
  retiringSwitch(MAIL_GATE_BUSY_SHADOW_MARKER, 4),
  retiringSwitch(COORDINATOR_ROSTER_CARD_LIVE_MARKER, 3),
  retiringSwitch(LANDING_DISABLED_MARKER, 5),
  retiringSwitch(LANDING_CHECKS_LIVE_MARKER, 5),
  retiringSwitch(SCOPE_SWEEP_LIVE_MARKER, 5),
  // D2's five hand files (spec D8): still read, removed by `defaults-2`, not by an audit step.
  { path: 'retiring.handFiles.launchdClass', section: 'retiring', owner: 'C7', door: `${BY_HAND_FLEET} (removed by defaults-2)`,
    place: AT_FLEET_TERMINAL, value: { kind: 'text', max: 64 }, default: AUTO, direction: fixed('ordinary'), yoursAlone: true,
    write: 'read-only' },
  { path: 'retiring.handFiles.projectOrigins', section: 'retiring', owner: 'C4',
    door: `${BY_HAND_FLEET} (removed by defaults-2)`, place: AT_FLEET_TERMINAL, value: { kind: 'text', max: 480 },
    default: AUTO, direction: fixed('ordinary'), yoursAlone: false, write: 'read-only' },
  { path: 'retiring.handFiles.historySize', section: 'retiring', owner: 'C3', door: `${BY_HAND_FLEET} (removed by defaults-2)`,
    place: AT_FLEET_TERMINAL, value: { kind: 'text', max: 64 }, default: AUTO, direction: fixed('ordinary'), yoursAlone: false,
    write: 'read-only' },
  { path: 'retiring.handFiles.digestHour', section: 'retiring', owner: 'C6', door: `${BY_HAND_FLEET} (removed by defaults-2)`,
    place: AT_FLEET_TERMINAL, value: { kind: 'text', max: 64 }, default: AUTO, direction: fixed('ordinary'), yoursAlone: false,
    write: 'read-only' },
  { path: 'retiring.handFiles.hibernateAfter', section: 'retiring', owner: 'C4',
    door: `${BY_HAND_FLEET} (removed by defaults-2)`, place: AT_FLEET_TERMINAL, value: { kind: 'text', max: 64 },
    default: AUTO, direction: fixed('ordinary'), yoursAlone: false, write: 'read-only' },

  // ── stops: read only (spec D4) ─────────────────────────────────────────────────────────────────────────────────
  stop('stops.coordinationPaused', COORDINATOR_PAUSE_MARKER, 'POST /api/coord/pause'),
  stop('stops.mailStopped', MAIL_DISABLED_MARKER, BY_HAND_FLEET),
  stop('stops.reclaimPaused', RECLAIM_PAUSE_MARKER, 'POST /api/coord/reclaim-pause'),
  stop(`stops.${MAIL_GATE_STRICT_MARKER}`, MAIL_GATE_STRICT_MARKER, BY_HAND_FLEET),
  stop(`stops.${STALL_WATCH_DISABLED_MARKER}`, STALL_WATCH_DISABLED_MARKER, BY_HAND_FLEET),
  stop(`stops.${AUTOCOMPACT_DISABLED_MARKER}`, AUTOCOMPACT_DISABLED_MARKER, BY_HAND_FLEET),

  // ── measured: what the derived values are now; read only ──────────────────────────────────────────────────────
  { path: 'measured.workersCap', section: 'measured', owner: 'C5', door: 'measured', place: AT_MEASURED,
    value: { kind: 'int', min: 0, max: 1_000_000 }, default: AUTO, direction: fixed('ordinary'), yoursAlone: false,
    write: 'read-only' },
  { path: 'measured.<node>.sessionSliceMemoryMax', section: 'measured', owner: 'C7', door: 'measured', place: AT_MEASURED,
    value: { kind: 'size' }, default: AUTO, direction: fixed('ordinary'), yoursAlone: false, write: 'read-only' },
  { path: 'measured.unreadable', section: 'measured', owner: 'C5', door: 'measured', place: AT_MEASURED,
    value: { kind: 'text', max: 480 }, default: AUTO, direction: fixed('ordinary'), yoursAlone: false, write: 'read-only' },
];

/**
 * A key, a `CCRC_*` name, a switch or a door that is not in the document, and why. The test box's keys name the Test
 * box card (G17, D-9654).
 */
export const NAMED_EXCLUSIONS: Readonly<Record<string, string>> = {
  ...Object.fromEntries([...TESTBOX_HOST_KEYS, ...TESTBOX_BOX_KEYS].map((k) => [k,
    'A test box key: no reader and no writer in the document in version 1; set it on the Test box card (D-9654).'])),
  'integrations.testBox.sshPort': 'The test box ssh port: a field of the Test box card\'s Connect; set it on the Test box card (D-9654).',
  'integrations.testBox.loginUser': 'The test box login: a field of the Test box card\'s Connect; set it on the Test box card (D-9654).',
  'privacy.historyCapture': 'A hand file on the fleet box with no door and no server reader; joins the document with its Privacy toggle (D-9657).',
  'fleet.publishToVendorApp': 'A hand file on the fleet box with no door and no server reader; joins the document with its toggle (D-9657).',
  'accounts.<id>.fastTier': 'A second-provider lane\'s request marker with no door and no server reader; joins the document with its toggle (D-9657).',
  'POST /api/coord/review-cap': 'Lifts the review-round cap for one run: the live state of one object (spec Table 5, G15).',
  'PUT /api/flows/default': 'Names a flow by this server\'s own record id, so another install\'s document would name another flow; set on the Flows page.',
  'POST /api/updates/intent (a node scope)': 'A per-node intent is one node\'s update state, set on the Updates screen; the fleet scope is fleet.update.',
  'POST /api/coord/coordinator-advisor (its coordinator list)': 'Names sessions of this fleet, which another install does not have; set on the coordinator advisor card.',
  // What the settings audit keeps that is an act or one object's state, not a fleet setting (spec Table 5).
  'passkeys': 'Adding or revoking a passkey is an act on one device, in Security.',
  'account add, sign in again and remove': 'Adding an account needs a sign-in and removing one is not undoable: the Accounts screen (spec Table 3).',
  'project add': 'Adding a project names a repository: Add project (spec Table 3).',
  'approval signing key': 'Accepting a new signing key is one confirm in Security, never a value in a file.',
  'linear reshape confirm': 'A one-time confirm that arrives as a Waiting on you item.',
  'rollout coordinates': 'They live on the operator\'s own machine, not on a box (spec Table 5).',
  'screenshot helper address': 'The Mac screenshot helper\'s own file on the operator\'s machine.',
  'history store prune': 'A one-tap act offered at the history store\'s cap (audit ruling 6).',
  'release promotion': 'The publisher\'s git, never a user\'s box.',
  'install and update buttons': 'Acts on the Updates screen, not settings.',
  'organization label': 'Nothing reads it yet; it goes when the measured arm is built.',
  'cross-pool override': 'One session\'s placement act, chosen when a session starts.',
  'session model class': 'Live state of one session, changed from the session menu (spec Table 5).',
  'workspace hold': 'Live state of one workspace (spec Table 5).',
  'history recall for one session': 'Live state of one session (spec Table 5).',
  'per-device view state': 'It belongs to one browser, not to the fleet (spec Table 5).',
};

// ── Lookups ────────────────────────────────────────────────────────────────────────────────────────────────────────

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PLACEHOLDER = /<(node|id|name|row)>/g;
/** A path pattern as a whole-path matcher: a placeholder matches one or more characters (a project name or a decision row
 *  may hold a dot), and its literal length ranks a match (the more literal, the better). */
interface Matcher { readonly entry: SettingEntry; readonly re: RegExp; readonly literal: number }
/** A path pattern's whole-path expression, and the length of its literal text. */
const patternOf = (pattern: string): { re: RegExp; literal: number } => {
  const parts = pattern.split(PLACEHOLDER);
  // `split` with a capturing group interleaves the literal text and the placeholder names.
  const src = parts.map((p, i) => (i % 2 === 0 ? escapeRe(p) : '(.+)')).join('');
  return { re: new RegExp(`^${src}$`), literal: parts.filter((_, i) => i % 2 === 0).join('').length };
};
const MATCHERS: readonly Matcher[] = SETTINGS_CATALOGUE.map((entry) => ({ entry, ...patternOf(entry.path) }));
/** Every proper prefix of a catalogue path: a key with entries beneath it. */
const PREFIXES: readonly RegExp[] = [...new Set(SETTINGS_CATALOGUE.flatMap((e) => {
  const segments = e.path.split('.');
  return segments.slice(1, -1).map((_, n) => segments.slice(0, n + 2).join('.'));
}))].map((p) => patternOf(p).re);
const TESTBOX_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.value.kind === 'elsewhere')!;
const ELSEWHERE_PREFIXES: readonly string[] = SETTINGS_CATALOGUE.filter((e) => e.value.kind === 'elsewhere').map((e) => `${e.path}.`);

/**
 * The entry a concrete path names, or null. The placeholders `<node>`, `<id>`, `<name>` and `<row>` match a key; a literal
 * entry wins over a placeholder one. Any path under an `elsewhere` entry answers that entry, and so does a test box key
 * pasted under `retiring.<node>` (review 5935's F3 (v)): the planner plans it "Do it there" on the Test box card.
 */
export function entryFor(path: string): SettingEntry | null {
  for (const prefix of ELSEWHERE_PREFIXES) {
    if (path.startsWith(prefix)) return SETTINGS_CATALOGUE.find((e) => `${e.path}.` === prefix)!;
  }
  let best: Matcher | null = null;
  for (const m of MATCHERS) {
    if (m.re.test(path) && (best === null || m.literal > best.literal)) best = m;
  }
  if (best !== null) return best.entry;
  const tail = path.slice(path.lastIndexOf('.') + 1);
  if (path.startsWith('retiring.') && TESTBOX_KEYS.has(tail)) return TESTBOX_ENTRY;
  return null;
}

/** Whether a path is a section or a key with entries beneath it, so an object a paste holds there is known even when it is
 *  empty; an empty object anywhere else is an unknown key (review 5952's F12). A placeholder matches as `entryFor`'s does. */
export function isEntryPrefix(path: string): boolean {
  return (SETTING_SECTIONS as readonly string[]).includes(path) || PREFIXES.some((re) => re.test(path));
}

/** `cls` for a fixed entry, its `widening` otherwise. */
export function widestClassOf(entry: SettingEntry): SettingClass {
  return entry.direction.kind === 'fixed' ? entry.direction.cls : entry.direction.widening;
}

/** The entry's owner, or its switch row's. */
export function ownerOf(entry: SettingEntry): SwitchOwner {
  if (entry.switch !== undefined) return SWITCHES[entry.switch].owner;
  return entry.owner!;
}

/** When a box key's new value takes effect, from BOX_SETTING_TABLE's `applies`: null for the next run, which needs no
 *  restart; the next update for a key the installer renders. Null for any entry with no box key. */
export function restartOf(entry: SettingEntry): string | null {
  if (entry.box === undefined) return null;
  return BOX_SETTING_TABLE[entry.box].applies === 'update' ? 'the next update' : null;
}

/** The words a choice entry admits: its own, its box key's, or its switch row's owner's. Null for any other kind. */
export function wordsOf(entry: SettingEntry): readonly string[] | null {
  const v = entry.value;
  if (v.kind === 'choice') return v.words;
  if (v.kind === 'box-choice') return entry.box === undefined ? null : BOX_SETTING_VALUE_WORDS[entry.box] ?? null;
  if (v.kind === 'switch-choice') {
    return entry.switch !== undefined && entry.switch in SWITCH_CHOICE_WORDS
      ? SWITCH_CHOICE_WORDS[entry.switch as SettingSwitchName] ?? null : null;
  }
  return null;
}
