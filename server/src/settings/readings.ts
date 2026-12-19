// What Export reads (settings plan 2026-12-13, wave S1, Task 3; spec 2026-12-08 §2.1). L3, context K: it reads each owner's
// existing reader and keeps every distinction it receives: a reading is a value, a value marked derived, or the reason it
// could not be read. It decides nothing about spelling: `compose.ts` (L1) decides `null`, `"auto"` and the unreadable mark.
//
// Each value has ONE reader, its owner's: the coordination store's getters, the roster with the central pool edges through
// `resolvedAccountPool`, the update intent's fleet row, the decision model's rows, the Overlord's designation and consent,
// and the registry listing through `readSwitches` and `readCcrcFileSwitches` (the readers `GET /api/fleet/overrides`
// shares). A box key's value comes through the `BoxSettingsSource` port. Export, Check and Apply fill it from a FRESH `show` per
// box (`update/boxSettingsFresh.ts`, settings S6), so the document they read carries the box's file layer as it is now;
// the inventory's held five-minute file stays for the Box settings card only, and `boxSourceOf` is its filling of the port. Both read a
// row through `boxKeyOfDoc`; this file never imports the L4 lane. It has no test box reader (G17), so Export makes no
// test-box round trip.
//
// A key whose owner has no reader this file can call yet answers `unreadable` with that reason, never a default: Export
// shows it as `{"unreadable":true}` and lists it under `measured.unreadable` (G24). S1's task note lists them.
import { readCcrcFileSwitches } from '../overridesRead.js';
import { costliestClassOf } from '../accounts/rosterFactsDecide.js';
import { disabledLanesOf } from '../limits.js';
import { treatAsPublicOf } from '../linking/policy.js';
import { resolvedAccountPool } from '../poolrule.js';
import type { CcrcConfig } from '../config.js';
import type { FleetIO } from '../io.js';
import type { CoordStore } from '../coord/store.js';
import type { DecisionArmingReads } from '../coord/decisionModelPort.js';
import type { BoxSettingsHeld } from '../update/boxSettings.js';
import type { BoxSettingSource, BoxSettingsDoc, ProjectPoolWire } from '../../../shared/api.js';
import type { CoordCapNow } from '../../../shared/runCap.js';
import { ceilingOf } from '../coord/caps.js';
import { measureCollectLaneRow } from '../collectLane.js';
import { LANE_ARM_UNREADABLE_DETAIL, laneArmRowViewOf } from '../coord/laneArm.js';
import { paneScopeStopStateOf } from '../coord/paneScopeStopDecide.js';
import { rollTargetsOf } from '../coord/rollTarget.js';
import { coordinatorAdvisorOf } from '../continuity/advisorPolicy.js';
import { plainAutoMemoryOf } from '../continuity/profileFor.js';
import { renewalModeOf } from '../continuity/renewNow.js';
import { DECISION_ROW_IDS } from '../../../shared/decisionModel.js';
import type { CoordinatorAdvisorSetting } from '../../../shared/coordinatorAdvisor.js';
import { LANE_ARM_LANES } from '../../../shared/lane-arm.js';
import { SETTINGS_CATALOGUE, entryFor, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { SWITCHES, readSwitches, type SwitchName } from '../../../shared/switches.js';
import type { Reading, ReadingRow, SettingsReadings } from './compose.js';

/** One box key on one node: its value (null for a key the box reports as not set) and where it came from, or why not. */
export type BoxKeyRead = { readonly value: string | null; readonly from: BoxSettingSource } | { readonly unmeasured: string };
/** The port the box keys are read through, declared by this consumer (F4: the value and its `from` word). */
export interface BoxSettingsSource {
  /** The nodes Export shows, with each node's role, or why they could not be listed. */
  nodes(): { readonly ok: true; readonly nodes: readonly { readonly nodeId: string; readonly role: string | null }[] } | { readonly ok: false; readonly why: string };
  key(nodeId: string, key: string): BoxKeyRead;
}

/** The port's one filling, from the inventory's node rows and its held box-settings reads. With no coordination store the
 *  nodes are unmeasured, never an empty list, so `boxes` exports unreadable (review 5959's F8). */
export function boxSourceOf(
  store: Pick<CoordStore, 'nodes'> | undefined,
  held: () => ReadonlyMap<string, BoxSettingsHeld> | undefined,
): BoxSettingsSource {
  return {
    nodes: () => {
      if (store === undefined) return { ok: false, why: NO_STORE };
      try {
        return { ok: true, nodes: store.nodes().map((n) => ({ nodeId: n.nodeId, role: n.role })) };
      } catch (e) { return { ok: false, why: e instanceof Error ? e.message : String(e) }; }
    },
    key: (nodeId, key) => {
      const h = held()?.get(nodeId);
      if (h === undefined) return { unmeasured: 'this box\'s settings have not been read yet' };
      if (h.read.state !== 'ok') return { unmeasured: `this box's settings read ${h.read.state}` };
      return boxKeyOfDoc(h.read.doc, key);
    },
  };
}

/** One row of a box's settings document, by its key, as it reads on either version of the document; undefined for a key the
 *  document does not list. */
export type BoxDocRow = { readonly key: string; readonly state: string; readonly from?: BoxSettingSource; readonly value?: string; readonly why?: string };
export function boxRowOfDoc(doc: BoxSettingsDoc, key: string): BoxDocRow | undefined {
  return (doc.settings as readonly BoxDocRow[]).find((r) => r.key === key);
}

/** THE ONE ROW READER: what one key's row in a box's settings document says, the held five-minute file's (`boxSourceOf`) and a
 *  fresh `show`'s (`update/boxSettingsFresh.ts`) alike. A refused row and an unmeasured row stay apart in their words. */
export function boxKeyOfDoc(doc: BoxSettingsDoc, key: string): BoxKeyRead {
  const row = boxRowOfDoc(doc, key);
  if (row === undefined) return { unmeasured: 'this box\'s build does not report it' };
  if (row.state !== 'ok' || row.from === undefined) return { unmeasured: row.state === 'refused' ? 'refused by its check' : 'unmeasured on the box' };
  return { value: row.value ?? null, from: row.from };
}

export interface SettingsReadDeps {
  readonly cfg: Pick<CcrcConfig, 'roster' | 'authEnabled' | 'registryDir' | 'ccrcDir'>;
  /** The fleet io: the registry listing and the `~/.ccrc` switch files. */
  readonly io: Pick<FleetIO, 'readdirMeasured' | 'statMeasured'>;
  readonly coord: CoordStore | undefined;
  readonly decisions: Pick<DecisionArmingReads, 'rowRead'> | undefined;
  readonly box: BoxSettingsSource;
  /** THE CAP NOW, from its one reader (`coord/dispatch.ts#capNow`, which `server.ts` calls with the watcher's host reading):
   *  its mode says whether `fleet.workersCap` is the operator's override or derived, and its `cap` is the cap in force. Absent
   *  with no coordination store. This file never reads the stored number or the mode itself (`run-cap-derived.test.ts`). */
  readonly capNow: (() => CoordCapNow) | undefined;
  /** The projects the console lists, with each one's pool tag (settings S4). Absent, the projects section is unreadable. */
  readonly projects?: ProjectsSource;
}

/** The port the projects section is read through, declared by this consumer: the console's project listing and each project's
 *  pool tag as the registry reads it (`pools.ts#poolFor`, keeping `untagged`, `malformed` and `unreadable` apart), or why the
 *  projects could not be listed. `server.ts` fills it from `listProjects` and `readProjectPools`. Never rejects on purpose; a
 *  throw is read as the listing's reason. */
export interface ProjectsSource {
  list(): Promise<{ readonly ok: true; readonly projects: readonly { readonly name: string; readonly pool: ProjectPoolWire }[] }
    | { readonly ok: false; readonly why: string }>;
}

const NO_READER = 'no reader for it in this build (settings S1)';
const NO_STORE = 'this server has no coordination store';
const UNLISTED_REGISTRY = 'the fleet box\'s registry could not be listed';
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const val = (value: unknown, derived?: boolean): Reading => (derived === undefined ? { value } : { value, derived });
const bad = (unreadable: string): Reading => ({ unreadable });
/** One owner's read, its throw kept as the reason. */
const guard = (read: () => Reading): Reading => { try { return read(); } catch (e) { return bad(why(e)); } };
/** A settings row's read: `absent` is the default (`null`), a failed read its reason. */
const rowRead = <R extends { kind: string }>(r: R, pick: (row: Extract<R, { kind: 'row' }>) => unknown): Reading =>
  r.kind === 'row' ? val(pick(r as Extract<R, { kind: 'row' }>)) : r.kind === 'absent' ? val(null)
    : bad('detail' in r && typeof r.detail === 'string' ? r.detail : 'unreadable');

/** Every reading Export composes. Never rejects: a failed owner is a reading's reason. */
export async function gatherReadings(d: SettingsReadDeps): Promise<SettingsReadings> {
  const rows: ReadingRow[] = [];
  const unlisted: { keys: string[]; why: string }[] = [];
  const put = (keys: string[], reading: Reading): void => { rows.push({ keys, reading }); };
  const at = (path: string, reading: Reading): void => put(path.split('.'), reading);
  const c = d.coord;
  const store = (read: (s: CoordStore) => Reading): Reading => (c === undefined ? bad(NO_STORE) : guard(() => read(c)));

  // Security and the fleet.
  at('security.signIn', val(d.cfg.authEnabled));
  at('fleet.approvalsOnSingleBox', bad(NO_READER));
  // The workers cap: an override is the operator's number, the cap's CEILING (`caps.ts#ceilingOf`: an adaptive block in force
  // lowers the cap beneath it, never the override itself, review 5952's F1); automatic is derived, and Export spells it
  // `"auto"`. The measured row is the cap in force now, whichever mode decided it and whatever block lowered it.
  const capNow = d.capNow;
  const cap = (pick: (now: CoordCapNow) => Reading): Reading => (capNow === undefined ? bad(NO_STORE) : guard(() => pick(capNow())));
  at('fleet.workersCap', cap((now) => val(ceilingOf(now), now.mode !== 'override')));
  at('measured.workersCap', cap((now) => val(now.cap)));
  // The fleet row: no row is every field's default (`null`). A present row's `channel` that reads null is a word this build
  // cannot name (the store's `channel` is null only for such a token), which is no value and no default: unreadable (settings
  // S3, review F8). `pinnedTag` null is a real value, "no pin", and `auto` and `notify` are never null.
  const intent = (pick: (i: ReturnType<CoordStore['intents']>[number]) => Reading): Reading => store((s) => {
    const row = s.intents().find((i) => i.scope === '*');
    return row === undefined ? val(null) : pick(row);
  });
  at('fleet.update.channel', intent((i) => (i.channel === null ? bad('the stored channel is not one this build can name') : val(i.channel))));
  at('fleet.update.auto', intent((i) => val(i.auto)));
  at('fleet.update.notify', intent((i) => val(i.notify)));
  at('fleet.update.pinnedTag', intent((i) => val(i.pinnedTag)));

  // Boxes: each node's role and box keys; the measured layer beside the session slice.
  const listed = d.box.nodes();
  if (!listed.ok) {
    // The per-node collections under `retiring` and `measured` are as unmeasured as the boxes, never dropped, under the
    // placeholder key as the Linear slots' stand-in is (review 5961's F9, S1's F11).
    for (const keys of [['boxes'], ['retiring', '<node>'], ['measured', '<node>']]) unlisted.push({ keys, why: listed.why });
  } else {
    const boxEntries = SETTINGS_CATALOGUE.filter((e): e is SettingEntry & { box: string } => e.box !== undefined);
    for (const n of listed.nodes) {
      put(['boxes', n.nodeId, 'role'], n.role === null ? bad('this node\'s role is not recorded') : val(n.role));
      for (const k of ['address', 'publicName', 'serverPort', 'agentPort', 'proxyBind']) put(['boxes', n.nodeId, k], bad(NO_READER));
      for (const e of boxEntries) {
        const r = d.box.key(n.nodeId, e.box);
        const keys = e.path.split('.').map((p) => (p === '<node>' ? n.nodeId : p));
        if ('unmeasured' in r) {
          put(keys, bad(r.unmeasured));
          // The measured layer beside it is as unmeasured, never dropped (review 5952's F11).
          if (e.box === 'CCRC_SESSION_SLICE_MEMORY_MAX') put(['measured', n.nodeId, 'sessionSliceMemoryMax'], bad(r.unmeasured));
          continue;
        }
        const derived = r.from !== 'file' && r.from !== 'environment';
        // An is-set key's row carries no value on a version-2 box (`BoxSettingRowV2`), so whether it is set is its `from`
        // alone: the file or the environment set it, any other word did not (review 5952's F2).
        if (e.value.kind === 'status') put(keys, val({ set: !derived }));
        else put(keys, e.default.kind === 'auto' ? val(r.value, derived) : val(r.value));
        if (e.box === 'CCRC_SESSION_SLICE_MEMORY_MAX') put(['measured', n.nodeId, 'sessionSliceMemoryMax'], val(r.value));
      }
    }
  }

  // The registry listing, read once: an account's kill-switch marker (below), the retiring switches and the stops.
  const listing = await d.io.readdirMeasured(d.cfg.registryDir).catch((e: unknown) => ({ ok: false as const, why: why(e) }));

  // Accounts: the roster, each pool resolved central-then-declared by the pool rule's one function. Settings S4 (D-9665): on
  // or off is the account's kill-switch marker in the registry listing, by the one narrowing of it (`disabledLanesOf`), and a
  // listing that failed is unreadable, never on; the costliest class is the roster's `fableBilling`, by its one reading
  // (`costliestClassOf`), where unset is the default.
  try {
    const edges = c === undefined ? new Map<string, readonly string[]>() : c.accountPoolEdges();
    const off = listing.ok ? disabledLanesOf(listing.entries) : null;
    for (const a of d.cfg.roster.accounts) {
      const p = resolvedAccountPool(a.id, a, edges);
      put(['accounts', a.id, 'pool'], p.state === 'tagged' ? val(p.pools.length === 1 ? p.pools[0] : [...p.pools]) : val(null));
      put(['accounts', a.id, 'enabled'], off === null ? bad(UNLISTED_REGISTRY) : val(!off.has(a.id)));
      put(['accounts', a.id, 'costliestClassIncluded'], val(costliestClassOf(a.fableBilling)));
    }
  } catch (e) { unlisted.push({ keys: ['accounts'], why: why(e) }); }

  // Projects (settings S4, D-9665): the console's project listing (`ProjectsSource`), each project's pool tag as the registry
  // reads it, and treat as public by the linking row's one reading (`treatAsPublicOf`). A listing that failed, or a server
  // given none, leaves the section unreadable, never empty; a pool file that cannot be read, or that holds no pool name, is
  // that project's pool alone unreadable.
  const projects = d.projects === undefined ? { ok: false as const, why: NO_READER }
    : await d.projects.list().catch((e: unknown) => ({ ok: false as const, why: why(e) }));
  if (!projects.ok) unlisted.push({ keys: ['projects'], why: projects.why });
  else {
    for (const p of projects.projects) {
      const pool = p.pool;
      put(['projects', p.name, 'pool'], pool.state === 'tagged' ? val(pool.name) : pool.state === 'untagged' ? val(null)
        : bad(pool.state === 'malformed' ? 'the project\'s pool file holds no pool name' : 'the project\'s pool file could not be read'));
      put(['projects', p.name, 'treatAsPublic'], store((s) => val(treatAsPublicOf(s.linkingOf(p.name)))));
    }
  }

  // The Overlord: its designation, its operator rung (the ladder store's own read, which the board and the rung door share)
  // and its start consent.
  const designation = c === undefined ? null : (() => { try { return c.designationRead(); } catch (e) { return { kind: 'unmeasured' as const, why: why(e) }; } })();
  if (designation === null) for (const k of ['modelClass', 'accountPools', 'running']) at(`overlord.${k}`, bad(NO_STORE));
  else if (designation.kind === 'unmeasured') for (const k of ['modelClass', 'accountPools', 'running']) at(`overlord.${k}`, bad(designation.why));
  else {
    at('overlord.running', val(designation.kind === 'designated'));
    const row = designation.row;
    at('overlord.modelClass', val(row === null ? null : row.model));
    // The named pools whenever there are any; `"auto"` only for an untagged set with none (review 5952's F8): a pasted list
    // sets `pools` and leaves `untagged` as stored (carry 5924-r3 F8(c)), so the list is what a paste round-trips.
    const set = row === null ? null : row.accountPools;
    at('overlord.accountPools', set === null || (set.pools.length === 0 && set.untagged) ? val(null, true) : val([...set.pools]));
  }
  // No row is the default (`null`); a word this build does not know, and a database that cannot be read, are unreadable.
  at('overlord.rung', store((s) => {
    const r = s.ladderRungRead();
    if (r.kind === 'unmeasured') return bad(r.why);
    const cur = r.current;
    return cur.kind === 'default' ? val(null) : cur.kind === 'rung' ? val(cur.rung) : bad('the stored rung is a word this build does not know');
  }));
  at('overlord.autoStart', store((s) => { const r = s.consentRead(); return r.word === 'unmeasured' ? bad(r.detail) : val(r.word); }));

  // The decision model: each row's gate and ceiling.
  if (d.decisions === undefined) unlisted.push({ keys: ['decisionModel'], why: 'this server has no decision model store' });
  else {
    for (const row of DECISION_ROW_IDS) {
      const r = guard(() => { const read = d.decisions!.rowRead(row); return read.kind === 'row' ? val(read.state) : bad('the row cannot be read'); });
      if ('unreadable' in r) { put(['decisionModel', 'gates', row], r); put(['decisionModel', 'ceilings', row], r); continue; }
      const state = r.value as { mode: unknown; ceiling: unknown };
      put(['decisionModel', 'gates', row], val(state.mode));
      put(['decisionModel', 'ceilings', row], val(state.ceiling));
    }
  }

  // Secrets: none is read in S1; each shows unreadable rather than a guess at `set`, and so do the Linear slots, which this
  // build cannot list, under the entry's own pattern (review 5952's F11: a collection with no reader is never dropped).
  for (const p of ['secrets.dnsSecret', 'secrets.consolePassphrase', 'secrets.decisionModelKey', 'secrets.cloudApiToken']) at(p, bad(NO_READER));
  unlisted.push({ keys: ['secrets', 'linear:<name>'], why: NO_READER });

  // Retiring automation: the coordination store's settings rows.
  at('retiring.automation.stallWatch', store((s) => rowRead(s.stallSettings(), (r) => r.row.level)));
  at('retiring.automation.dispatchAbandon', store((s) => rowRead(s.dispatchAbandonSetting(), (r) => r.choice)));
  // The store folds a lost row into `shadow`, but tells it by its write time, which only the seeded row carries: a lost row
  // is unreadable, never the default (review 5952's F15). A token this build does not know is folded with no such sign, so
  // it still reads `shadow` (the task note's residual, S3's).
  const runClose = (pick: (r: Extract<ReturnType<CoordStore['runCloseSetting']>, { kind: 'row' }>) => unknown): Reading =>
    store((s) => {
      const r = s.runCloseSetting();
      if (r.kind !== 'row') return bad(r.detail);
      return r.updatedAt === null ? bad('the run-close row is missing') : val(pick(r));
    });
  at('retiring.automation.runClose.neverStarted', runClose((r) => r.neverStarted));
  at('retiring.automation.runClose.claimantCrashed', runClose((r) => r.claimantCrashed));
  at('retiring.automation.runClose.claimantGone', runClose((r) => r.claimantGone));
  // Roll idle (settings S2, its writer's wave, D-9665): the one narrowing `rollTargetsOf`, so the seed reads as the default; a
  // row that cannot be read, or holds a value this build does not know, is unreadable, never the default.
  at('retiring.automation.rollIdle', store((s) => {
    const r = s.rollSettings();
    const t = rollTargetsOf(r);
    return t !== null ? val(t) : bad(r.kind === 'unreadable' ? r.detail : 'the roll setting holds a value this build does not know');
  }));
  // The rest of the Automation rows and the continuity rows (settings S3, D-9665, review 5959's F7), each through its owner's own
  // reader and narrowing, with its distinctions kept: the owner's value, an absent row included (the owner's reader answers its
  // own default for it, and compose spells a value equal to the catalogue's default `null`); the owner's reason, never a
  // default, for a read that failed or a word this build does not know.
  at('retiring.automation.plainAutoMemory', store((s) => {
    const r = s.plainAutoMemorySettings();
    if (r.kind === 'unreadable') return bad(r.detail);
    const choice = plainAutoMemoryOf(r);
    return choice === null ? bad('the plain auto memory row holds a word this build does not know') : val(choice);
  }));
  // The advisor's two entries are two fields of one stored row; a row that holds a word this build does not know is unreadable
  // for both.
  const advisor = (pick: (a: CoordinatorAdvisorSetting) => unknown): Reading => store((s) => {
    const r = s.coordinatorAdvisorSettings();
    if (r.kind === 'unreadable') return bad(r.detail);
    const setting = coordinatorAdvisorOf(r);
    return setting === null ? bad('the coordinator advisor row holds a value this build does not know') : val(pick(setting));
  });
  at('retiring.automation.coordinatorAdvisor', advisor((a) => a.choice));
  at('retiring.automation.coordinatorAdvisorCap', advisor((a) => a.cap));
  // The collector's choice, by the store's one reader of its row and the one measure of it (the door's own: a row that is
  // missing, malformed or unreadable is `unmeasurable` there, so it is unreadable here, never the default).
  at('retiring.automation.collectLane', store((s) => {
    const m = measureCollectLaneRow(s.collectLaneRow());
    switch (m.kind) {
      case 'seed': case 'row': return val(m.row.choice);
      case 'absent': return bad('the collector\'s settings row is missing');
      case 'unreadable': return bad(m.detail);
      case 'malformed': return bad(`the collector's settings row holds a value this build cannot read (${m.field})`);
    }
  }));
  at('retiring.continuity.renewalMode', store((s) => {
    const r = s.renewalModeSetting();
    if (r.kind === 'unreadable') return bad(r.detail);
    const mode = renewalModeOf(r);
    return mode === null ? bad('the renewal mode row holds a word this build does not know') : val(mode);
  }));
  // The backstop's read answers `ok: false` for a missing row and for one outside its bounds: never the default in its place.
  at('retiring.continuity.renewalBackstop', store((s) => {
    const r = s.backstopRead();
    return r.ok ? val({ hour: r.backstop.hour, zone: r.backstop.zone }) : bad(r.detail);
  }));
  // The Shadow lanes' rows, one per lane, each by the card's own reading of its row (`laneArmRowViewOf`): a lost row is the
  // default (`shadow`); a read that failed, and a token this build does not know, are unreadable.
  for (const lane of LANE_ARM_LANES) {
    put(['retiring', 'lanes', lane], store((s) => {
      const v = laneArmRowViewOf(lane, s.laneArmSetting(lane));
      switch (v.stored) {
        case 'absent': return val(null);
        case 'unreadable': return bad(v.detail ?? LANE_ARM_UNREADABLE_DETAIL);
        case 'unknown': return bad('the row holds a value this build does not know');
        default: return val(v.stored);
      }
    }));
  }
  at('retiring.testBox.remote', bad(NO_READER));

  // Registry markers and `~/.ccrc` switch files: the retiring switches and the stops, read only, from the listing read above.
  const markers = readSwitches(listing.ok ? listing.entries : null) as Record<string, string>;
  // The three verb-backed Automation rows are markers in that listing, read through `readSwitches` by the entry's own switch: a
  // registry that could not be listed is unreadable, never `clear`.
  const markerRow = (path: string, spell: (set: boolean) => unknown): void => {
    const name = entryFor(path)?.switch;
    const state = name === undefined ? undefined : markers[name];
    if (state === undefined) at(path, bad(NO_READER));
    else at(path, state === 'unmeasurable' ? bad(UNLISTED_REGISTRY) : val(spell(state === 'set')));
  };
  markerRow('retiring.automation.scopeSweep', (set) => set);
  // The mapping's one owner is the door's decider (review 6231 F10).
  markerRow('retiring.automation.paneScopeStop', (set) => paneScopeStopStateOf(set ? 'set' : 'clear'));
  markerRow('retiring.automation.delegationAdopt', (set) => set);
  const files = await readCcrcFileSwitches(d.io, d.cfg.ccrcDir).catch(() => null) as Record<string, string> | null;
  for (const e of SETTINGS_CATALOGUE) {
    if (e.switch === undefined || e.write !== 'read-only' || e.path.includes('<')) continue;
    const name = e.switch as SwitchName;
    const storage = SWITCHES[name].storage as { kind?: string };
    const state = name in markers ? markers[name] : files !== null && name in files ? files[name] : undefined;
    if (state === undefined) at(e.path, bad(storage.kind === undefined ? NO_READER : `its ${storage.kind} storage has no reader in this build`));
    else at(e.path, state === 'unmeasurable' ? bad(UNLISTED_REGISTRY) : val(state === 'set'));
  }
  for (const p of ['launchdClass', 'projectOrigins', 'historySize', 'digestHour', 'hibernateAfter']) at(`retiring.handFiles.${p}`, bad(NO_READER));
  return { rows, unlisted };
}
