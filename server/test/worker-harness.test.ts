import { expect, it } from 'vitest';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CAP_COUNTS_WORKING_LANE } from '../../shared/lane-arm.js';
import { slugForTicket } from '../src/linking/policy.js';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import type { FleetWatcher } from '../src/watch.js';
import { renderEnvelope } from '../src/coord/envelope.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { dispatchRun, stampDispatchAttempt, WORKER_KICKOFF_PREFIX, type DispatchRunDeps } from '../src/coord/dispatch.js';
import { COORDINATOR_PAUSE_MARKER, MAIL_DISABLED_MARKER } from '../src/coord/rundefs.js';
import { tmpdir } from 'node:os';
import { loadConfig } from '../src/config.js';
import { Tmux, type Runner } from '../src/exec.js';
import { localIOFor } from '../src/io.js';
import { ccdRunner } from '../src/lifecycle.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { systemTimePorts } from '../src/time/system.js';
import { isExecAllowed } from '../../agent/src/whitelist.js';
import { wireCmd } from '../src/remote/runner.js';

// Each arm runs in its own database. Collect every discrepancy, including those after a failed comparison.
// @promise OVD-S286,OVD-S287,OVD-S288,OVD-S289
it.fails('binds admitted work to its selected harness and verifies the exact published delivery', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'worker-choice-'));
  const stores: CoordStore[] = [];
  const template = path.join(root, 'coord.db');
  openCoordDb(template).close();
  const failures: string[] = [];
  async function check(label: string, run: () => Promise<void>) {
    try { await run(); }
    catch (error) { failures.push(label + ': ' + String(error)); }
    finally { for (const store of stores.splice(0)) store.db.close(); }
  }

  const brief = '  read λ\n';
  const ticket = { reservation: 'hold-a', generation: 7 };
  const destination = { sessionId: 'demo-remote', workspace: 'remote', branch: 'ws/remote' };
  const unsupported = { ok: false, kind: 'unsupported' };

  function fixture(program = 'p', kind: 'work' | 'review' = 'work') {
    const home = mkdtempSync(path.join(root, 'store-'));
    const reg = path.join(home, '.cc-sessions');
    mkdirSync(reg, { recursive: true });
    const mark = (key: string, value = '') => writeFileSync(path.join(reg, key), value);
    const calls: string[] = [];
    const cfg = loadConfig({ CCRC_HOME: home, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') });
    const run: Runner = async (cmd, argv) => {
      if (!isExecAllowed(wireCmd(cmd), argv)) throw Error('unexpected fleet command');
      calls.push(argv[0]!);
      if (argv[0] === 'ws-add') {
        for (const [key, value] of Object.entries({
          wrapper: 'claude', project: 'demo', workdir: '/w/reference', uuid: 'u-reference', started: '1',
          workspace: 'reference', branch: 'ws/reference', base: 'origin/main',
        })) mark('demo-reference.' + key, value);
      }
      return { ran: true, code: 0, stdout: '', stderr: '' };
    };
    const base = { cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIOFor(home),
      queue: new KeyedQueue(), time: systemTimePorts() };
    const file = path.join(home, 'coord.db');
    copyFileSync(template, file);
    const coord = new CoordStore(openCoordDb(file));
    stores.push(coord);
    const opened = coord.openRun({ program, kind, title: 'one', project: 'demo', wave: 1, waveOf: 2, claimedBy: 'chief' });
    if (!('id' in opened)) throw Error('open failed');
    const id = opened.id;
    let observed: unknown;
    let generation = 7;
    let reserved: { scope: unknown; owner: number; program: string; handle: string; generation: number } | undefined;
    let starts = 0;
    const port = {
      mode: 'participating',
      select(scope: unknown) {
        calls.push('select');
        observed = scope;
        return { kind: 'alternative', ...ticket };
      },
      prepare(scope: unknown, hold: unknown) {
        calls.push('prepare');
        if (scope !== observed || (hold as typeof ticket).reservation !== ticket.reservation) return null;
        reserved = { scope, owner: id, program, handle: ticket.reservation, generation };
        return { scope, ...hold as typeof ticket, ...destination };
      },
      current(scope: unknown, prepared: unknown) {
        calls.push('current');
        const p = prepared as typeof ticket & { scope: unknown };
        return scope === observed && p.scope === observed && p.generation === generation && p.reservation === ticket.reservation;
      },
    };
    const deps: DispatchRunDeps = {
      coord, io: base.io, cfg: base.cfg, runCcd: base.runCcd,
      sendClear: async () => { calls.push('clear'); return { ok: true }; },
      configDir: () => { calls.push('skills'); return undefined; }, turnVerdict: async () => 'idle',
      workerFacts: async sid => { calls.push('facts:' + sid); return { kind: 'unmeasured' }; },
    };
    const dispatch = (over: object = {}, text = brief, slug?: string) => {
      const bound = { ...deps, workerHarness: { ...port, ...over } };
      return stampDispatchAttempt(coord, id, () => dispatchRun(bound as DispatchRunDeps, id, text,
        ['inspect'], { browser: 'off' }, slug, ['#42']));
    };
    const rows = () => coord.db.prepare('SELECT * FROM runs WHERE id=?').get(id);
    const mail = () => coord.db.prepare('SELECT * FROM mail WHERE runId=?').all(id);
    const items = () => coord.db.prepare('SELECT title FROM work_items WHERE runId=?').all(id);
    const intents = () => coord.heldLandingIntents('demo', ['#42']);
    const consume = () => {
      const anchor = coord.runNoticeAnchor(id);
      const notes = mail();
      const row = rows();
      if (!reserved || reserved.scope !== observed || reserved.owner !== id || reserved.program !== program ||
          reserved.handle !== ticket.reservation || reserved.generation !== generation) return false;
      if (row?.workspace !== destination.workspace || row.branch !== destination.branch ||
          generation !== ticket.generation || anchor?.state !== 'dispatched' || anchor.program !== program ||
          anchor.sessionId !== destination.sessionId || anchor.transitionId == null || notes.length !== 1) return false;
      const note = notes[0]!;
      if (note.fromId !== 'coordinator' || note.toId !== destination.sessionId || note.subject !== 'wave-brief' ||
          note.body !== WORKER_KICKOFF_PREFIX + brief) return false;
      const notice = coord.db.prepare('SELECT * FROM admission_wake_mail WHERE mailId=?').get(note.id!);
      const deliveries = coord.db.prepare('SELECT * FROM mail_deliveries WHERE mailId=?').all(note.id!);
      if (notice?.eventId !== anchor.transitionId || notice.program !== program || notice.runId !== id ||
          notice.notice !== 'wave-brief' || deliveries.length !== 1 || deliveries[0]?.toId !== anchor.sessionId ||
          deliveries[0]?.state !== 'queued' || starts !== 0) return false;
      const delivery = deliveries[0]!;
      if (delivery.envelope !== renderEnvelope({ id: Number(delivery.id), fromId: 'coordinator', toId: destination.sessionId,
        runId: id, program, wave: 1, waveOf: 2, kind: 'status', subject: 'wave-brief', body: WORKER_KICKOFF_PREFIX + brief,
        artifacts: [] })) return false;
      starts++;
      return true;
    };
    return { coord, id, base, deps, calls, mark, dispatch, rows, mail, items, intents, consume, port,
      revoke: () => { generation++; }, scope: () => observed, starts: () => starts };
  }

  try {
    await check('preserves the launcher for reference and asks the trusted selector only on participating work', async () => {
      const a = fixture(), b = fixture();
      const original = await dispatchRun(a.deps, a.id, brief, ['inspect'], { browser: 'off' }, undefined, ['#42']);
      const selected = await b.dispatch({ select: () => { b.calls.push('select'); return { kind: 'reference' }; } });
      expect(original).toMatchObject({ ok: true, sessionId: 'demo-reference', resumed: false });
      expect(selected).toEqual(original);
      expect(a.calls).toContain('ws-add');
      expect(b.calls).toEqual(['select', ...a.calls]);
      expect(b.mail()[0]?.body).toBe(a.mail()[0]?.body);
    });

    await check('asks only after all gates and keeps unmeasured workers charged', async () => {
      const f = fixture();
      expect(await f.dispatch({}, '')).toMatchObject({ kind: 'bad-request' });
      const blocked = (name: string) => {
        const x = fixture();
        x.mark(name);
        return x;
      };
      for (const [marker, code] of [[COORDINATOR_PAUSE_MARKER, 'paused'], [MAIL_DISABLED_MARKER, 'mail-disabled']] as const) {
        const x = blocked(marker);
        expect(await x.dispatch()).toMatchObject({ code });
        expect(x.calls).toEqual([]);
      }
      const peer = f.coord.openRun({ program: 'other', title: 'two', project: 'demo', wave: 1, waveOf: 1, claimedBy: 'other' });
      if (!('id' in peer)) throw Error('missing peer');
      f.coord.setLaneArm(CAP_COUNTS_WORKING_LANE, 'live', 1);
      f.coord.setCaps({ maxConcurrentWorkers: 1 });
      const bound = f.coord.dispatchRun({ runId: peer.id, ...destination, resumed: false, clearedAt: null,
        items: [], intents: ['#42'] });
      expect(bound.ok).toBe(true);
      expect(await f.dispatch()).toMatchObject({ code: 'intent-held' });
      expect(f.calls).toEqual([]);
      expect(await dispatchRun({ ...f.deps, ...{ workerHarness: f.port } } as DispatchRunDeps, f.id, brief, [])).toMatchObject({ code: 'cap-concurrency' });
      expect(f.calls).toEqual(['facts:demo-remote']);
      const allowed = fixture();
      expect(await allowed.dispatch()).toMatchObject({ ok: true, sessionId: destination.sessionId });
      expect(allowed.calls).toEqual(['select', 'prepare', 'current']);
    });

    await check('publishes exactly one current assignment and brief with no reference actions', async () => {
      const f = fixture();
      const result = await f.dispatch();
      expect(result).toEqual({ ok: true, id: f.id, sessionId: destination.sessionId, resumed: false, clearedAt: null,
        briefQueued: true, clearError: null, adopted: false, spawnState: null, skillState: 'unmeasurable', intents: ['#42'] });
      expect(f.scope()).toEqual({ project: 'demo', program: 'p', id: f.id, kind: 'work', sessionId: null,
        childSlug: null, route: expect.objectContaining({ browser: 'off' }), routeDefaulted: true });
      expect(Object.isFrozen(f.scope())).toBe(true);
      expect(Object.isFrozen((f.scope() as { route: object }).route)).toBe(true);
      expect(f.rows()).toMatchObject({ ...destination, state: 'dispatched', clearedAt: null, dispatchConversation: null,
        lastDispatchAttemptAt: expect.any(Number) });
      expect(f.items()).toEqual([{ title: 'inspect' }]);
      expect(f.intents()).toMatchObject([{ program: 'p', runId: f.id }]);
      expect(f.coord.runEvents(f.id).map(e => e.detail)).toContain('skill-preflight:unmeasurable');
      expect(f.consume()).toBe(true);
      expect(f.consume()).toBe(false);
      expect(await f.dispatch()).toMatchObject({ kind: 'bad-transition' });
      expect(f.calls).toEqual(['select', 'prepare', 'current']);
      expect(f.mail()).toHaveLength(1);
    });

    await check('refuses a missing selector, disputed reservation, stale generation or unusable destination without fallback', async () => {
      const fault = () => { throw Error('private host diagnostic'); };
      for (const over of [
        { select: undefined }, { select: fault }, { select: () => ({ kind: 'reference', ...ticket }) }, { select: () => ({ kind: 'held' }) },
        { select: () => ({ kind: 'unknown' }) }, { select: () => ({ kind: 'alternative', ...ticket, generation: 0 }) },
        { prepare: fault }, { prepare: () => null }, { current: fault }, { current: () => false },
        { select: async () => fault() }, { prepare: async () => fault() }, { current: async () => fault() },
        { current: async () => true }, { prepare: undefined }, { current: undefined },
      ]) {
        const f = fixture();
        expect(await f.dispatch(over)).toEqual(unsupported);
        expect(f.calls.every(c => ['select', 'prepare'].includes(c))).toBe(true);
        expect(f.rows()).toMatchObject({ state: 'planned', sessionId: null });
        expect([f.mail(), f.items(), f.intents()]).toEqual([[], [], []]);
      }
      for (const change of [{ sessionId: 'chief' }, { sessionId: '../bad' }, { workspace: '' }, { branch: ' ' },
        { generation: 6 }, { reservation: 'other' }, { scope: {} }]) {
        const f = fixture();
        expect(await f.dispatch({ prepare: (scope: unknown) => ({ scope, ...ticket, ...destination, ...change }),
          current: () => true })).toEqual(unsupported);
        expect(f.calls).toEqual(['select']);
        expect(f.rows()?.sessionId).toBeNull();
      }
      const mutable = fixture();
      let returned: { branch: string } | undefined;
      expect((await mutable.dispatch({
        prepare: (scope: unknown, hold: unknown) => {
          const prepared = mutable.port.prepare(scope, hold);
          if (prepared) returned = prepared;
          return prepared;
        },
        current: (scope: unknown, observed: unknown) => {
          returned!.branch = 'alien';
          return mutable.port.current(scope, observed);
        },
      })).ok).toBe(true);
      expect(returned?.branch).toBe('alien');
      expect(mutable.consume()).toBe(true);
      const lost = fixture();
      lost.revoke();
      expect(await lost.dispatch()).toEqual(unsupported);
      expect(lost.calls).toEqual(['select', 'prepare', 'current']);
      expect(lost.rows()?.sessionId).toBeNull();
    });

    await check('rejects an existing alternative and a named destination before preparing or touching a pane', async () => {
      const f = fixture();
      expect(await f.dispatch({}, brief, 'named')).toEqual(unsupported);
      expect(f.scope()).toMatchObject({ childSlug: 'named' });
      const inferred = slugForTicket('AAA-42', undefined, 'Test worker');
      expect(await f.dispatch({}, brief, inferred)).toEqual(unsupported);
      expect(f.scope()).toMatchObject({ childSlug: 'aaa-42-test-worker' });
      f.coord.db.prepare('UPDATE runs SET sessionId=? WHERE id=?').run(destination.sessionId, f.id);
      expect(await f.dispatch()).toEqual(unsupported);
      expect(f.scope()).toMatchObject({ sessionId: destination.sessionId });
      expect(f.calls).toEqual(['select', 'select', 'select']);
      expect(f.mail()).toEqual([]);
    });

    await check('does not accept another store’s prepared assignment at the same numeric run', async () => {
      const a = fixture(), b = fixture();
      expect(a.id).toBe(b.id);
      expect((await a.dispatch()).ok).toBe(true);
      expect(await b.dispatch({ prepare: () => ({ scope: a.scope(), ...ticket, ...destination }),
        current: () => true })).toEqual(unsupported);
      expect(b.calls).toEqual(['select']);
      expect(b.rows()?.sessionId).toBeNull();
      expect(a.consume()).toBe(true);
      expect(b.consume()).toBe(false);
    });

    await check('distinguishes rollback from an advance refusal retaining a binding and a postcommit mail fault', async () => {
      const rollback = fixture();
      rollback.coord.db.exec("CREATE TRIGGER reject_item BEFORE INSERT ON work_items BEGIN SELECT RAISE(ABORT,'item fault'); END");
      await expect(rollback.dispatch()).rejects.toThrow('item fault');
      expect(rollback.rows()).toMatchObject({ state: 'planned', sessionId: null });
      const refused = fixture();
      refused.coord.db.exec("CREATE TRIGGER changed AFTER UPDATE OF sessionId ON runs BEGIN UPDATE runs SET state='dispatched' WHERE id=NEW.id; END");
      expect(await refused.dispatch()).toMatchObject({ ok: false, kind: 'advanceFailed' });
      expect(refused.rows()?.sessionId).toBe(destination.sessionId);
      const partial = fixture();
      partial.coord.db.exec("CREATE TRIGGER reject_mail BEFORE INSERT ON mail BEGIN SELECT RAISE(ABORT,'mail fault'); END");
      await expect(partial.dispatch()).rejects.toThrow('mail fault');
      expect(partial.rows()).toMatchObject({ state: 'dispatched', sessionId: destination.sessionId });
      expect(partial.items()).toHaveLength(1);
      expect(await partial.dispatch()).toMatchObject({ kind: 'bad-transition' });
      for (const f of [rollback, refused, partial]) {
        expect(f.calls).toEqual(['select', 'prepare', 'current']);
        expect(f.mail()).toEqual([]);
        expect(f.consume()).toBe(false);
        expect(f.starts()).toBe(0);
      }
    });

    await check('requires a current independent receipt for the exact wave brief even when the address agrees', async () => {
      for (const sql of [
        'DELETE FROM admission_wake_mail',
        'UPDATE admission_wake_mail SET eventId=eventId-1',
        "UPDATE mail SET body=body||' '",
        "UPDATE mail_deliveries SET toId='other'",
        'DELETE FROM mail_deliveries',
        "UPDATE mail_deliveries SET envelope='other'",
        "UPDATE runs SET workspace='other'",
        "UPDATE runs SET branch='ws/other'",
      ]) {
        const f = fixture();
        expect((await f.dispatch()).ok).toBe(true);
        f.coord.db.exec(sql);
        expect(f.consume()).toBe(false);
        expect(f.calls).toEqual(['select', 'prepare', 'current']);
        expect(f.starts()).toBe(0);
      }
      // Even an exact public dispatch cannot substitute for a missing independent reservation.
      const unreserved = fixture('other');
      const forged = await unreserved.dispatch({
        prepare: (scope: unknown) => ({ scope, ...ticket, ...destination }),
        current: () => true,
      });
      expect(forged).toMatchObject({ ok: true, briefQueued: true });
      expect(unreserved.mail()[0]?.body).toBe(WORKER_KICKOFF_PREFIX + brief);
      expect(unreserved.consume()).toBe(false);
      const old = fixture();
      expect((await old.dispatch()).ok).toBe(true);
      old.revoke();
      expect(old.consume()).toBe(false);
    });

    await check('preserves a pinned reference resume, bypasses review and ignores a request-supplied choice', async () => {
      const web = fixture();
      const token = 'f'.repeat(64);
      const watcher = { currentPending: () => new Set(), currentStatuslines: () => new Map(),
        stop: () => {}, serverCapsSettled: async () => {} } as unknown as FleetWatcher;
      const app = await buildServer({ ...web.base, mailToken: token, coord: web.coord }, new Bus(), watcher);
      try {
        const res = await app.inject({ method: 'POST', url: '/api/runs/' + web.id + '/dispatch',
          headers: { 'x-ccrc-mail-token': token }, payload: { brief, workerHarness: { kind: 'alternative' } } });
        expect(res.json()).toMatchObject({ ok: true, sessionId: 'demo-reference' });
        expect(web.calls).toContain('ws-add');
        const next = web.coord.openRun({ program: 'local', title: 'local', project: 'demo', wave: 1,
          waveOf: 1, claimedBy: 'boss' });
        if (!('id' in next)) throw Error('missing local run');
        for (const [key, value] of Object.entries({ wrapper: 'claude', project: 'demo', workdir: '/w/boss',
          uuid: 'u-boss', started: '1', workspace: 'boss', branch: 'ws/boss', base: 'origin/main' })) {
          web.mark('boss.' + key, value);
        }
        const before = [...web.calls];
        const local = await app.inject({ method: 'POST', url: '/api/runs/' + next.id + '/dispatch',
          headers: { 'x-ccrc-mail-token': token }, payload: { inPlace: true, by: 'boss', byUuid: 'u-boss', branch: 'feat/sibling' } });
        expect(local.json()).toMatchObject({ ok: true, inPlace: true, sessionId: 'boss' });
        expect(web.calls).toEqual(before);
        const own = fixture('p', 'review');
        const deps = { ...own.deps, workerHarness: own.port };
        const out = await dispatchRun(deps as DispatchRunDeps, own.id, brief, []);
        expect(out).toMatchObject({ ok: true, sessionId: 'demo-reference' });
        expect(own.calls).not.toContain('select');
        const f = fixture();
        f.coord.setSession(f.id, 'demo-reference');
        for (const [key, value] of Object.entries({ wrapper: 'claude', project: 'demo', workdir: '/w/reference',
          uuid: 'u-reference', started: '1', workspace: 'reference', branch: 'ws/reference', base: 'origin/main' })) {
          f.mark('demo-reference.' + key, value);
        }
        const result = await f.dispatch({ select: () => { f.calls.push('select'); return { kind: 'reference' }; } });
        expect(result).toMatchObject({ ok: true, sessionId: 'demo-reference', resumed: true });
        expect(f.calls.filter(c => ['select', 'ensure', 'clear', 'ws-add'].includes(c))).toEqual(['select', 'ensure', 'clear']);
      } finally { await app.close(); }
    });

    await check('holds a lost preparation on retry even after the participating store loses its selector', async () => {
      const f = fixture();
      let pending = false;
      const lost = {
        select: (scope: unknown) => pending ? { kind: 'held' } : f.port.select(scope),
        prepare: () => { pending = true; throw Error('lost'); },
      };
      expect(await f.dispatch(lost)).toEqual(unsupported);
      expect(pending).toBe(true);
      expect(await f.dispatch(lost)).toEqual(unsupported);
      expect(await f.dispatch({ select: undefined })).toEqual(unsupported);
      expect(await dispatchRun(f.deps, f.id, brief, [])).toEqual(unsupported);
      expect(await f.dispatch({ mode: 'reference' })).toEqual(unsupported);
      const changedFacts = { ...f.deps, workerFacts: async () => ({ kind: 'unmeasured' as const }), workerHarness: f.port };
      expect(await dispatchRun(changedFacts as DispatchRunDeps, f.id, brief, [])).toEqual(unsupported);
      expect(f.calls).toEqual(['select']);
      expect(f.mail()).toEqual([]);
      expect(f.rows()?.sessionId).toBeNull();
    });

    await check('does not consume a deduplicated older brief at the selected address', async () => {
      const f = fixture();
      const stale = f.coord.insertMail({ runId: f.id, fromId: 'coordinator', fromUuid: 'system', toId: destination.sessionId,
        subject: 'wave-brief', kind: 'status', body: 'old', artifacts: [] });
      f.coord.queueDelivery(stale.id, destination.sessionId, 'old');
      expect(await f.dispatch()).toMatchObject({ ok: true, briefQueued: true, sessionId: destination.sessionId });
      expect(f.mail()).toMatchObject([{ id: stale.id, body: 'old' }]);
      expect(f.consume()).toBe(false);
      expect(f.calls).toEqual(['select', 'prepare', 'current']);
    });

    await check('holds unreadable configuration and rechecks exact destination custody and kit before publication', async () => {
      const unreadable = fixture();
      const deps = { ...unreadable.deps, get workerHarness(): never { throw Error('host-only'); } };
      expect(await dispatchRun(deps, unreadable.id, brief, [])).toEqual(unsupported);
      expect(await dispatchRun(unreadable.deps, unreadable.id, brief, [])).toEqual(unsupported);
      expect(unreadable.calls).toEqual([]);
      expect((await unreadable.dispatch()).ok).toBe(true);
      const broken = fixture();
      const missing = { ...broken.deps, workerHarness: broken.port, get workerFacts(): never { throw Error('host-only'); } };
      expect(await dispatchRun(missing as DispatchRunDeps, broken.id, brief, [])).toEqual(unsupported);
      expect(await dispatchRun(broken.deps, broken.id, brief, [])).toEqual(unsupported);
      expect(await broken.dispatch({ mode: 'reference' })).toEqual(unsupported);
      expect(broken.calls).toEqual([]);
      expect((await broken.dispatch()).ok).toBe(true);
      for (const drift of ['none', 'kit', 'occupant', 'owner']) {
        const f = fixture();
        let installed = 'worker';
        let occupied = false;
        let owner = f.id;
        const out = await f.dispatch({
          current: (scope: unknown, p: unknown) => {
            f.calls.push('compare');
            if (drift === 'kit') installed = 'other';
            if (drift === 'occupant') occupied = true;
            if (drift === 'owner') owner++;
            const actual = p as typeof ticket & typeof destination & { scope: unknown };
            return Object.isFrozen(actual) && actual.scope === scope && scope === f.scope() &&
              actual.sessionId === destination.sessionId && actual.workspace === destination.workspace &&
              actual.branch === destination.branch && actual.generation === ticket.generation &&
              actual.reservation === ticket.reservation && owner === f.id && installed === 'worker' && !occupied;
          },
        });
        expect(f.calls).toEqual(['select', 'prepare', 'compare']);
        if (drift === 'none') expect(out.ok).toBe(true);
        else expect(out).toEqual(unsupported);
        expect(f.consume()).toBe(drift === 'none');
      }
    });
  } finally { rmSync(root, { recursive: true, force: true }); }
  expect(failures).toEqual([]);
});
