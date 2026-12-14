// Settings plan 2026-12-13, wave S1, Task 1 (spec 2026-12-08 §2.3): the settings catalogue's census. Every box key, every
// switch and every Settings door is in the document or named as left out, and no entry restates what its switch row or
// box row owns. Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ccrcSettingsNames } from './ccrcSettingsLine.js';
import { BOX_SETTING_TABLE, type BoxSettingName } from '../../shared/api.js';
import { SIZED_KEYS } from '../../shared/sizing.mjs';
import { SWITCHES, settingSwitchNames, type SwitchName } from '../../shared/switches.js';
import { TESTBOX_BOX_KEYS, TESTBOX_HOST_KEYS } from '../../shared/testbox-admin.js';
import {
  NAMED_EXCLUSIONS, SETTINGS_CATALOGUE, entryFor, ownerOf, widestClassOf, wordsOf, type SettingEntry,
} from '../../shared/settingsCatalogue.js';
import { CAP_MAX, CAP_MIN } from '../src/coord/caps.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CCRC_SRC = readFileSync(path.resolve(here, '..', '..', 'ccd', 'ccrc'), 'utf8');
const CCRC_SETTINGS = ccrcSettingsNames(CCRC_SRC);

const boxEntries = SETTINGS_CATALOGUE.filter((e): e is SettingEntry & { box: BoxSettingName } => e.box !== undefined);
const excluded = (key: string): boolean => Object.hasOwn(NAMED_EXCLUSIONS, key);
const doorsOf = (e: SettingEntry): string[] => e.door.split(' and ');

/** What the settings audit keeps (2026-11-22, "Set-up (once)" and "Kept with a default"), each with the entry path or the
 *  named exclusion that carries it. A hand list: the audit is prose. */
const AUDIT_KEPT: Readonly<Record<string, string>> = {
  'what this box is for': 'boxes.<node>.role',
  "the other box's address": 'boxes.<node>.address',
  'the public name': 'boxes.<node>.publicName',
  'the dynamic DNS secret': 'secrets.dnsSecret',
  'the console passphrase': 'secrets.consolePassphrase',
  'passkeys': 'passkeys',
  'accounts: add, sign in again, remove': 'account add, sign in again and remove',
  'projects: the repository and a name': 'project add',
  'approvals on a single box': 'fleet.approvalsOnSingleBox',
  'accept a new approval signing key': 'approval signing key',
  'optional: a test box': 'integrations.testBox',
  'optional: Linear keys': 'secrets.linear:<name>',
  'optional: Linear confirm': 'linear reshape confirm',
  'optional: the Overlord, start or retire': 'overlord.running',
  'optional: a key for the decision model': 'secrets.decisionModelKey',
  "optional: the cloud provider's API token": 'secrets.cloudApiToken',
  'optional: rollout coordinates': 'rollout coordinates',
  "optional: the screenshot helper's address": 'screenshot helper address',
  'history store full': 'history store prune',
  'publisher only: promote, tag': 'release promotion',
  'update channel': 'fleet.update.channel',
  'install and update buttons': 'install and update buttons',
  'project visibility override': 'projects.<name>.treatAsPublic',
  'overlord model class': 'overlord.modelClass',
  'overlord account set': 'overlord.accountPools',
  'overlord authority': 'overlord.rung',
  'decision model gates': 'decisionModel.gates.<row>',
  'organization label': 'organization label',
  'account pool tag': 'accounts.<id>.pool',
  'project pool tag': 'projects.<name>.pool',
  'cross-pool override': 'cross-pool override',
  'costliest class included': 'accounts.<id>.costliestClassIncluded',
  'session model class': 'session model class',
  'workspace hold': 'workspace hold',
  'workers cap': 'fleet.workersCap',
  'test box ssh port': 'integrations.testBox.sshPort',
  'test box login user': 'integrations.testBox.loginUser',
  'release mirror address': 'boxes.<node>.releaseMirror',
  'session slice memory ceiling': 'boxes.<node>.sessionSliceMemoryMax',
  'server port': 'boxes.<node>.serverPort',
  'agent port': 'boxes.<node>.agentPort',
  'proxy bind address': 'boxes.<node>.proxyBind',
  "publish sessions to the vendor's app": 'fleet.publishToVendorApp',
  'history capture': 'privacy.historyCapture',
  'recall for one session': 'history recall for one session',
  'fast service tier': 'accounts.<id>.fastTier',
  'per-device view state': 'per-device view state',
};

/** Every Settings door (arm g): the session-gated operator switches CLAUDE.md lists, the Overlord's settings doors, the
 *  decision-model row doors, the update intent, the renewal backstop, the test box's remote switch, the default flow, the
 *  accounts, pool and linking doors. A hand list. */
const SETTINGS_DOORS: readonly string[] = [
  'POST /api/coord/pause', 'POST /api/coord/caps', 'POST /api/coord/review-cap', 'POST /api/coord/reclaim-pause',
  'POST /api/coord/stall-watch', 'POST /api/coord/collect-lane', 'POST /api/coord/dispatch-abandon',
  'POST /api/coord/run-close', 'POST /api/coord/scope-sweep', 'POST /api/coord/roll-idle',
  'POST /api/coord/plain-auto-memory', 'POST /api/coord/coordinator-advisor', 'POST /api/coord/pane-scope-stop',
  'POST /api/coord/delegation-adopt', 'POST /api/coord/lane-arm', 'POST /api/coord/renewal-mode',
  'POST /api/continuity/renewal-backstop', 'POST /api/testbox/switch', 'PUT /api/flows/default',
  'POST /api/overlord/rung', 'POST /api/overlord/model', 'POST /api/overlord/account-set', 'POST /api/overlord/auto-start',
  'POST /api/overlord/designate', 'DELETE /api/overlord/designate',
  'POST /api/decision-model/rows/:id/arm', 'POST /api/decision-model/rows/:id/off', 'POST /api/decision-model/rows/:id/ceiling',
  'POST /api/updates/intent', 'POST /api/accounts/:id/enable', 'POST /api/accounts/:id/disable', 'POST /api/accounts/:id/set',
  'POST /api/pools/accounts/:id', 'POST /api/projects/:project/pool', 'POST /api/projects/:project/linking',
];

/** G19's critical entries that no class marks: every dispatch cap and workers cap entry, and every irreversible entry. Re-point
 *  this arm at `OVERLORD_CRITICAL` in `shared/overlord.ts` once it exists (Overlord design §7.5.1, C81, shipping with the
 *  autonomy rung, R23). */
const CRITICAL_UNTIL_LISTED: readonly string[] = ['fleet.workersCap'];

describe('settings catalogue census (S1 Task 1)', () => {
  it('reads CCRC_SETTINGS from ccd/ccrc', () => {
    expect(CCRC_SETTINGS, 'ccd/ccrc has no CCRC_SETTINGS=(…) line').not.toBeNull();
    expect(CCRC_SETTINGS!.length).toBeGreaterThan(0);
  });

  it('every path is unique, and entryFor answers each pattern with its own entry', () => {
    const paths = SETTINGS_CATALOGUE.map((e) => e.path);
    expect(paths.length).toBe(new Set(paths).size);
    for (const e of SETTINGS_CATALOGUE) {
      const concrete = e.path.replace(/<node>/g, 'node-1').replace(/<id>/g, 'lane-a').replace(/<name>/g, 'project-a')
        .replace(/<row>/g, 'programme.pick');
      expect(entryFor(concrete)?.path, concrete).toBe(e.path);
    }
  });

  it('(a) every box in the catalogue is in CCRC_SETTINGS', () => {
    for (const e of boxEntries) expect(CCRC_SETTINGS, e.path).toContain(e.box);
  });

  it('(b) every CCRC_SETTINGS key is a kept entry, a retiring entry or a named exclusion', () => {
    const named = new Set(boxEntries.map((e) => e.box as string));
    const missing = CCRC_SETTINGS!.filter((k) => !named.has(k) && !excluded(k));
    expect(missing).toEqual([]);
  });

  it('(c) every setting the audit keeps has an entry or a named exclusion', () => {
    const paths = new Set(SETTINGS_CATALOGUE.map((e) => e.path));
    const missing = Object.entries(AUDIT_KEPT).filter(([, at]) => !paths.has(at) && !excluded(at)).map(([what]) => what);
    expect(missing).toEqual([]);
  });

  it('(d) every entry has a default and a direction; a switch entry derives its default; no entry restates its rows', () => {
    const markerRows = new Set<SwitchName>(Object.keys(SWITCHES).filter((k) => 'marker' in SWITCHES[k as SwitchName].storage
      || 'ccrcFile' in SWITCHES[k as SwitchName].storage) as SwitchName[]);
    const settingRows = new Set<SwitchName>(settingSwitchNames);
    /** The setting-column exception, by name: the consent's row's default is prose on `main` (Table 6). */
    const LITERAL_ON_SETTING_ROW = new Set(['overlord.autoStart']);
    for (const e of SETTINGS_CATALOGUE) {
      expect(e.default, e.path).toBeDefined();
      expect(e.direction, e.path).toBeDefined();
      if (e.direction.kind !== 'fixed') expect(e.direction.widening, e.path).toBeDefined();
      if (e.switch !== undefined) {
        expect(e.owner, `${e.path} restates its switch row's owner`).toBeUndefined();
        if (markerRows.has(e.switch)) expect(e.default.kind, `${e.path}: a marker row's default is prose`).toBe('value');
        if (settingRows.has(e.switch) && !LITERAL_ON_SETTING_ROW.has(e.path)) {
          expect(e.default.kind, `${e.path} must read its setting row's default`).toBe('switch');
        }
      } else {
        expect(e.owner, `${e.path} has no switch and no owner`).toBeDefined();
        expect(e.default.kind, `${e.path}: only a switch entry reads a switch default`).not.toBe('switch');
      }
      if (e.default.kind === 'switch') {
        expect(wordsOf(e), `${e.path}: a switch default needs the row's words`).toContain(SWITCHES[e.switch!].default);
      }
      if (e.box !== undefined) {
        expect(['box-choice', 'size', 'status', 'text'], e.path).toContain(e.value.kind);
        if (e.value.kind === 'box-choice') expect(wordsOf(e), e.path).not.toBeNull();
      }
      if (e.value.kind === 'switch-choice') expect(wordsOf(e), `${e.path}: no words for its switch`).not.toBeNull();
    }
    expect(ownerOf(entryFor('overlord.rung')!)).toBe(SWITCHES['overlord-rung'].owner);
  });

  it('(d, F4) every box key defaults to auto, and every key the sizing derives does', () => {
    for (const e of boxEntries) expect(e.default.kind, e.path).toBe('auto');
    const sizedEntries = boxEntries.filter((e) => (SIZED_KEYS as readonly string[]).includes(e.box));
    expect(sizedEntries.map((e) => e.box).sort()).toEqual([...SIZED_KEYS].sort());
    for (const e of sizedEntries) expect(e.default.kind, `${e.box} is derived by the sizing`).toBe('auto');
  });

  it('(e) every retiring entry names its audit step, and only the hand-file rows name defaults-2 instead', () => {
    for (const e of SETTINGS_CATALOGUE.filter((x) => x.section === 'retiring')) {
      if (e.path.startsWith('retiring.handFiles.')) {
        expect(e.auditStep, e.path).toBeUndefined();
        expect(e.write, e.path).toBe('read-only');
        expect(e.door, e.path).toContain('defaults-2');
      } else {
        expect(e.auditStep, e.path).toBeGreaterThanOrEqual(1);
        expect(e.auditStep, e.path).toBeLessThanOrEqual(12);
      }
    }
    for (const e of SETTINGS_CATALOGUE.filter((x) => x.section !== 'retiring')) expect(e.auditStep, e.path).toBeUndefined();
  });

  it('(f) only shown, non-test-box box keys are writable; the test box is one pointer and its keys are named exclusions', () => {
    for (const e of boxEntries) {
      const row = BOX_SETTING_TABLE[e.box];
      if (e.write === 'writable') {
        expect(row.cls, e.path).toBe('value');
        expect(row.family, e.path).not.toBe('testbox');
      }
      if (row.cls !== 'value') expect(e.write, `${e.path} is ${row.cls}`).toBe('never');
    }
    for (const k of [...TESTBOX_HOST_KEYS, ...TESTBOX_BOX_KEYS, 'integrations.testBox.sshPort', 'integrations.testBox.loginUser']) {
      expect(excluded(k), `${k} is not a named exclusion`).toBe(true);
      expect(NAMED_EXCLUSIONS[k], k).toContain('Test box card');
      expect(boxEntries.some((e) => e.box === k), `${k} has an entry`).toBe(false);
    }
    const tb = SETTINGS_CATALOGUE.filter((e) => e.path.startsWith('integrations.testBox'));
    expect(tb.map((e) => [e.path, e.value.kind, e.write])).toEqual([['integrations.testBox', 'elsewhere', 'never']]);
    // F3 (v): a test box key pasted anywhere answers the pointer, which the planner plans "Do it there".
    expect(entryFor('integrations.testBox.sshPort')?.path).toBe('integrations.testBox');
    expect(entryFor('retiring.node-1.CCRC_TESTBOX_URL')?.path).toBe('integrations.testBox');
  });

  it('(g) every switch row is named by an entry or a named exclusion, and so is every Settings door', () => {
    const named = new Set(SETTINGS_CATALOGUE.flatMap((e) => (e.switch === undefined ? [] : [e.switch as string])));
    const loose = Object.keys(SWITCHES).filter((k) => !named.has(k) && !excluded(k));
    expect(loose).toEqual([]);
    const doors = new Set(SETTINGS_CATALOGUE.flatMap(doorsOf));
    const exclusionDoors = Object.keys(NAMED_EXCLUSIONS);
    const missing = SETTINGS_DOORS.filter((d) => !doors.has(d) && !exclusionDoors.some((k) => k === d || k.startsWith(`${d} (`)));
    expect(missing).toEqual([]);
  });

  it('(h) every box entry, and every account, sign-in, sizing and update entry, is yours alone', () => {
    const mustBe = SETTINGS_CATALOGUE.filter((e) => e.box !== undefined || e.path.startsWith('accounts.')
      || e.path === 'security.signIn' || e.path.startsWith('fleet.update.'));
    for (const e of mustBe) expect(e.yoursAlone, e.path).toBe(true);
  });

  it('(i) the critical entries of G19 are yours alone', () => {
    const critical = SETTINGS_CATALOGUE.filter((e) => CRITICAL_UNTIL_LISTED.includes(e.path)
      || widestClassOf(e) === 'spend' || widestClassOf(e) === 'secret' || e.path === 'security.signIn'
      || e.path.startsWith('accounts.'));
    for (const p of CRITICAL_UNTIL_LISTED) expect(SETTINGS_CATALOGUE.some((e) => e.path === p), p).toBe(true);
    for (const e of critical) expect(e.yoursAlone, e.path).toBe(true);
    // The workers cap is a spend entry by its own direction, not only by the hand list.
    expect(widestClassOf(entryFor('fleet.workersCap')!)).toBe('spend');
  });

  it('treat as public confirms both ways: its direction is fixed widening (D-9676, review 5959\'s F5)', () => {
    // D-9676 fails closed: marking a project public and making it private again both confirm until S7 builds the reversed
    // form. A change to `ordinary` or to an order would let one of the two moves go unconfirmed.
    expect(entryFor('projects.<name>.treatAsPublic')!.direction).toEqual({ kind: 'fixed', cls: 'widening' });
  });

  it("the workers cap's bounds are the caps door's own", () => {
    expect(entryFor('fleet.workersCap')!.value).toEqual({ kind: 'int', min: CAP_MIN, max: CAP_MAX });
  });

  it('a writable switch entry takes its door from its switch row, as one route and never the verb before it', () => {
    const writable = SETTINGS_CATALOGUE.filter((e) => e.switch !== undefined && e.write === 'writable');
    expect(writable.length).toBeGreaterThan(10);
    for (const e of writable) {
      expect(e.door, e.path).toMatch(/^POST \/api\/[a-z/:-]+$/);
      expect(SWITCHES[e.switch as SwitchName].writer, e.path).toContain(e.door);
    }
    // A verb-backed row: its writer names the verb first, and the entry keeps only the route.
    expect(entryFor('retiring.automation.paneScopeStop')!.door).toBe('POST /api/coord/pane-scope-stop');
  });
});
