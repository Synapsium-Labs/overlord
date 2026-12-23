// Settings plan 2026-12-13, wave S2, Task 2: roll idle, the proving writer. Its reader (D-9665, review 5959's F7), its
// decider and act shared with `POST /api/coord/roll-idle`, and a paste applied end to end through the real writer over a real
// coordination store. Neutral names only: this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { CLAUDE_ROLL_TARGETS_DEFAULT } from '../../shared/claudeVersion.js';
import { checkDocumentText } from '../../shared/settingsDoc.js';
import { SWITCHES } from '../../shared/switches.js';
import type { AccountActor } from '../src/accounts/audit.js';
import type { AccountGate } from '../src/accounts/gate.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { openCoordDb } from '../src/coord/db.js';
import { authorityFold } from '../src/coord/overlordAuthority.js';
import { ROLL_IDLE_SETTING, rollIdleWriters } from '../src/coord/rollIdleAct.js';
import { decideRollWrite } from '../src/coord/rollIdleDecide.js';
import { rollTargetsOf } from '../src/coord/rollTarget.js';
import { CoordStore } from '../src/coord/store.js';
import type { NoticeSink } from '../src/notice.js';
import { registerSettingsApplyRoutes } from '../src/settings/applyRoutes.js';
import { composeDocument } from '../src/settings/compose.js';
import { gatherReadings } from '../src/settings/readings.js';
import { SettingsSnapshots, registerSettingsRoutes } from '../src/settings/routes.js';
import { noFreshBox } from './settingsFixture.js';
import { mkTmp } from './tmpHelpers.js';

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-roll-writer-'), '.ccrc', 'coord.db')));
const readings = (coord: CoordStore | undefined) => gatherReadings({
  cfg: { roster: { accounts: [] } as never, authEnabled: true, registryDir: '/nonexistent/registry', ccrcDir: '/nonexistent/ccrc' },
  io: { readdirMeasured: async () => ({ ok: false }) as never, statMeasured: async () => ({ ok: false, reason: 'absent' }) as never },
  coord, decisions: undefined, box: { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) }, capNow: undefined,
});
const rollIdleOf = (doc: Record<string, unknown>) => ((doc['retiring'] as Record<string, Record<string, unknown>>)['automation']!)['rollIdle'];
const unreadableOf = (doc: Record<string, unknown>) => (doc['measured'] as { unreadable: string[] }).unreadable;

let app: FastifyInstance | undefined;
afterEach(async () => { await app?.close(); app = undefined; });

describe('roll idle\'s reader (D-9665)', () => {
  it('the seed reads as the default, a stored choice as itself, and no store as unreadable', async () => {
    const coord = store();
    const seeded = composeDocument(await readings(coord)) as unknown as Record<string, unknown>;
    // The seed reads as the default in force; the document spells it null only where the switch row's default agrees,
    // which S3's first task makes so (Task 1 left S2 for the path guard, call 5572).
    const atDefault = SWITCHES['roll-idle-targets'].default === CLAUDE_ROLL_TARGETS_DEFAULT ? null : CLAUDE_ROLL_TARGETS_DEFAULT;
    expect(rollIdleOf(seeded)).toBe(atDefault);
    expect(unreadableOf(seeded)).not.toContain(ROLL_IDLE_SETTING);
    coord.setRollTargets('off', 5);
    expect(rollIdleOf(composeDocument(await readings(coord)) as unknown as Record<string, unknown>)).toBe('off');
    const none = composeDocument(await readings(undefined)) as unknown as Record<string, unknown>;
    expect(rollIdleOf(none)).toEqual({ unreadable: true });
  });
});

describe('roll idle\'s write decision', () => {
  const row = (targets: unknown) => ({ kind: 'row' as const, targets, seeded: false });
  it('refuses the door\'s bad-request, and answers unmeasured, moved, unchanged or the write', () => {
    expect(decideRollWrite(null, 'children', row('all'))).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(decideRollWrite(null, 'off', { kind: 'unreadable', detail: 'x' })).toMatchObject({ kind: 'unmeasured' });
    expect(decideRollWrite(null, 'off', row('mystery'))).toMatchObject({ kind: 'unmeasured' });
    expect(decideRollWrite('coordinators', 'off', row('all'))).toMatchObject({ kind: 'moved' });
    // A null from is the switch row's default, whichever word it holds (call 5572: S3 moves it to the default in force).
    const DEF: string = SWITCHES['roll-idle-targets'].default;
    const OTHER = DEF === 'all' ? 'coordinators' : 'all';
    expect(decideRollWrite(null, DEF, row(DEF))).toEqual({ kind: 'unchanged' });
    expect(decideRollWrite(null, 'off', row(OTHER))).toMatchObject({ kind: 'moved' });
    // The migration's seed reads as the default in force, as `rollTargetsOf` reads it.
    expect(decideRollWrite(CLAUDE_ROLL_TARGETS_DEFAULT, 'off', { kind: 'row', targets: 'coordinators', seeded: true })).toEqual({ kind: 'write', next: 'off' });
  });
});

describe('a paste applied through the real roll idle writer', () => {
  it('writes the row, records the door\'s feed row, and answers the live document', async () => {
    const coord = store();
    const notices: string[] = [];
    const notice: NoticeSink = (e) => { notices.push(e.body); return { kind: 'recorded' } as never; };
    const a = Fastify({ logger: false });
    app = a;
    const snapshots = new SettingsSnapshots();
    const read = () => readings(coord);
    const gate: AccountGate = () => ({ pass: true, actor: {} as AccountActor, sessionIdHash: 'h' });
    registerSettingsRoutes(a, { authEnabled: false, sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }) as never,
      mailToken: () => null, snapshots, freshBox: noFreshBox, read });
    registerSettingsApplyRoutes(a, {
      freshBox: noFreshBox, read, snapshots, writers: rollIdleWriters({ coord, notice, now: () => 7 }), gate,
      operator: () => ({ kind: 'operator', subject: 'device-a 0123abcd' }) as unknown as RecordedActor,
      serial: (fn) => fn(), authority: () => authorityFold([]), decisionRows: () => null, masker: { maskDeep: (v) => v },
    });
    const doc = (await a.inject({ method: 'GET', url: '/api/settings' })).json().document as { revision: string };
    const text = JSON.stringify({ version: 1, revision: doc.revision, retiring: { automation: { rollIdle: 'off' } } });
    expect(checkDocumentText(text, doc as never).ok).toBe(true);
    const res = await a.inject({ method: 'POST', url: '/api/settings/apply', payload: { text } });
    expect(res.statusCode).toBe(200);
    expect(res.json().lines).toEqual([{ path: ROLL_IDLE_SETTING, outcome: 'applied', detail: null }]);
    expect(rollIdleOf(res.json().live)).toBe('off');
    expect(rollTargetsOf(coord.rollSettings())).toBe('off');
    expect(notices).toEqual(['roll idle sessions: all -> off; by device-a 0123abcd']);
  });

  it('a live value the document spells as its default (null) is the change\'s from to the writer too, never moved', async () => {
    // The planner and the writer read a null `from` as one default, the switch row's (fix round 1, call 5572: until S3 moves
    // that row to `all`, a stored `coordinators` is the document's null, and the writer must not read null as `all`).
    const coord = store();
    const DEF: string = SWITCHES['roll-idle-targets'].default;
    if (DEF !== 'all' && DEF !== 'coordinators' && DEF !== 'off') throw new Error(`the roll-idle-targets row's default ${DEF} is no choice`);
    coord.setRollTargets(DEF, 5);
    const a = Fastify({ logger: false });
    app = a;
    const snapshots = new SettingsSnapshots();
    const read = () => readings(coord);
    registerSettingsRoutes(a, { authEnabled: false, sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }) as never,
      mailToken: () => null, snapshots, freshBox: noFreshBox, read });
    registerSettingsApplyRoutes(a, {
      freshBox: noFreshBox, read, snapshots, writers: rollIdleWriters({ coord, notice: undefined, now: () => 7 }),
      gate: () => ({ pass: true, actor: {} as AccountActor, sessionIdHash: 'h' }),
      operator: () => ({ kind: 'operator', subject: 'device-a 0123abcd' }) as unknown as RecordedActor,
      serial: (fn) => fn(), authority: () => authorityFold([]), decisionRows: () => null, masker: { maskDeep: (v) => v },
    });
    const doc = (await a.inject({ method: 'GET', url: '/api/settings' })).json().document as Record<string, unknown> & { revision: string };
    expect(rollIdleOf(doc)).toBeNull();
    const next = DEF === 'off' ? 'all' : 'off';
    const text = JSON.stringify({ version: 1, revision: doc.revision, retiring: { automation: { rollIdle: next } } });
    const res = await a.inject({ method: 'POST', url: '/api/settings/apply', payload: { text } });
    expect(res.json().lines).toEqual([{ path: ROLL_IDLE_SETTING, outcome: 'applied', detail: null }]);
    expect(rollTargetsOf(coord.rollSettings())).toBe(next);
  });
});
