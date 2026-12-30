// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 5.1 to 5.4): the box's staging desk
// itself, over a fixture root and a stand-in system manager, where the pinned cases reach it through the whole service. The runtime directory
// is the vendor's program's, so what stands there under the shown file's name may be anything.
import { createHash, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TWG_MANIFEST } from '../../shared/twgManifest.js';
import { TWG_STAGING_DOMAIN, TWG_START_WAIT_MS, type TwgStagingAct, type TwgStagingStart, type TwgStagingStateFrame } from '../../shared/twgStaging.js';
import { BOX_FILE_MAX } from '../src/testbox/boxFiles.js';
import { boundedExec, SERVICE_PATH } from '../src/testbox/exec.js';
import { systemctlManager, units, type SystemManager, type UnitEnd } from '../src/testbox/systemd.js';
import { droppedOf, stagingEndOf, TwgStagingDesk } from '../src/testbox/twgStagingDesk.js';
import { mkTmp } from './tmpHelpers.js';

const START: TwgStagingStart = { run: 'full', site: 'project-a.atlassian.net', project: 'PROJA', space: '4242424242', hidden: 'PROJB-7' };
const PROMPT = { url: 'https://auth.atlassian.com/oauth/activate?user_code=WXYZ-2345', code: 'WXYZ-2345', expiresAt: 99 };
const JOB = '1'.repeat(32);
const REFUSED = { kind: 'error', code: 'AUTH_INVALID', exit: 77 };
const REPORT = {
  v: 1, manifest: TWG_MANIFEST.id, sha256: TWG_MANIFEST.release.sha256, runDigest: 'd'.repeat(64), signIn: { completed: true, sites: 1, scopes: 4, processLeft: false },
  slot: [], calls: [], cursors: [], errors: null, skills: null, logout: [{ slot: 'first', answered: true, exit: 0 }],
  refresh: { signedOut: REFUSED, byCommand: REFUSED, copy: REFUSED, first: REFUSED, copyAfterLogout: REFUSED, firstAfterLogout: REFUSED },
  trace: { state: 'complete', hosts: [], unnamed: 0, outside: 0 },
};

const closing: (() => void)[] = [];
afterEach(() => { for (const c of closing.splice(0)) c(); });

async function until(fn: () => boolean, what: string, ms = 15_000): Promise<void> {
  for (const end = Date.now() + ms; !fn();) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 20)); }
}

/** A desk whose unit does what `runs` says once it starts, and ends when it is stopped or `end` is called. `launching` is waited for before the
 *  unit runs, and a stop before then finds nothing to stop; `deafTo` is how many stops of a running unit do nothing; `active` answers whether
 *  the unit runs in place of the stand-in; `freed` is called as the box is given back. */
function rig(o: { runs?: (shown: string) => unknown; ownerOf?: (dir: string) => number | null; ignoresStop?: boolean; launching?: Promise<void>; deafTo?: number; active?: SystemManager['active']; freed?: () => void } = {}) {
  const dir = mkTmp('ccrc-twg-desk-');
  const [root, runtime, keyFile] = [path.join(dir, 'box'), path.join(dir, 'run'), path.join(dir, 'server-key.pub')];
  for (const d of ['out/twg-staging', 'specs']) mkdirSync(path.join(root, d), { recursive: true });
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  writeFileSync(keyFile, `${publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}\n`);
  const shown = path.join(runtime, 'state.json');
  const out = path.join(root, 'out', 'twg-staging');
  const log: string[] = [];
  const unit = { started: 0, stops: 0, live: false, freed: 0 };
  let ending: ((e: UnitEnd) => void) | null = null;
  let deaf = o.deafTo ?? 0;
  const end = (e: UnitEnd = { exit: 0, result: 'success' }): void => { unit.live = false; rmSync(runtime, { recursive: true, force: true }); ending?.(e); ending = null; };
  const sys = {
    run: async () => { unit.started += 1; await o.launching; unit.live = true; mkdirSync(runtime); await (o.runs ?? ((f) => writeFileSync(f, JSON.stringify({ step: 'sign-in', prompt: PROMPT }))))(shown); return new Promise<UnitEnd>((r) => { ending = r; }); },
    stop: async () => { unit.stops += 1; if (unit.live && deaf > 0) deaf -= 1; else if (unit.live && o.ignoresStop !== true) end(); },
    active: o.active ?? (async () => unit.live), loaded: async () => true,
  } as unknown as SystemManager;
  const desk = new TwgStagingDesk({
    sys, root, runtimeDir: runtime, serverKeyFile: keyFile, now: () => 1_000, manifest: TWG_MANIFEST.id, holdsCli: () => true, terminalStands: () => true,
    busy: () => false, freed: () => { unit.freed += 1; o.freed?.(); }, log: (l) => log.push(l), ...(o.ownerOf === undefined ? {} : { ownerOf: o.ownerOf }),
  });
  closing.push(() => end());
  const key = createHash('sha256').update(createPublicKey(privateKey).export({ type: 'spki', format: 'der' })).digest('hex');
  const act = (what: TwgStagingAct, jobId = JOB, start = START): Promise<TwgStagingStateFrame> => {
    const conn = {};
    const { value, expiresAt } = desk.value(conn);
    const signed = JSON.stringify({ act: what, key, jobId, value, expiresAt, manifest: TWG_MANIFEST.id, start: what === 'start' ? start : null });
    return desk.take({ t: 'twg.staging', signed, signature: sign(null, Buffer.from(`${TWG_STAGING_DOMAIN}\n${signed}`), privateKey).toString('base64') }, conn);
  };
  return { dir, root, runtime, out, shown, desk, unit, log, act, end, input: path.join(root, 'specs', 'twg-staging') };
}

describe('the file the unit shows', () => {
  const secret = JSON.stringify({ step: 'sign-in', prompt: PROMPT });
  it.each<[string, string, (f: string) => unknown]>([
    ['a link, whose target is never read', 'a symbolic link', (f) => { writeFileSync(`${f}.other`, secret); symlinkSync(`${f}.other`, f); }],
    ['a pipe, which is never waited on', 'not a regular file', (f) => boundedExec({ PATH: SERVICE_PATH }, 10_000)('mkfifo', [f])],
    ['a file longer than its bound', `longer than ${String(BOX_FILE_MAX)} bytes`, (f) => { writeFileSync(f, secret.padEnd(BOX_FILE_MAX + 1)); }],
    ['a folder', 'not a regular file', (f) => { mkdirSync(f); }],
  ])('that is %s stops the run at once with a word of its own', async (_name, why, runs) => {
    const r = rig({ runs });
    const began = Date.now();
    expect(await r.act('start')).toMatchObject({ refusal: 'twg-box-unreadable', known: false, prompt: null });
    expect(Date.now() - began, 'not the whole wait').toBeLessThan(20_000);
    expect(r.unit).toMatchObject({ started: 1, live: false });
    expect(r.desk.held()).toBe(false);
    expect(r.log.join('\n')).toContain(why);
    expect(r.log.join('\n')).not.toContain(PROMPT.code);
    expect(await r.act('ask')).toMatchObject({ known: true, end: 'failed', report: null });
  });
  it('that another user owns is refused so too, and the owner asked for is the runtime directory\'s', async () => {
    const asked: string[] = [];
    const r = rig({ ownerOf: (d) => { asked.push(d); return process.getuid!() + 1; } });
    expect(await r.act('start')).toMatchObject({ refusal: 'twg-box-unreadable' });
    expect(new Set(asked)).toEqual(new Set([r.runtime]));
    expect(r.log.join('\n')).toContain("another user's file");
  });
  it('that becomes unreadable later stops the run at an ask, and one that could not be read for a moment does not', async () => {
    const r = rig();
    expect(await r.act('start')).toMatchObject({ known: true, prompt: PROMPT });
    rmSync(r.shown); mkdirSync(r.shown);
    expect(await r.act('ask')).toMatchObject({ known: true, step: 'sign-in', end: null });
    rmSync(r.shown, { recursive: true }); writeFileSync(r.shown, JSON.stringify({ step: 'reads', prompt: null }));
    await new Promise((d) => setTimeout(d, 1_100));
    expect(await r.act('ask')).toMatchObject({ known: true, step: 'reads', end: null });
    expect(r.unit.stops).toBe(0);
    rmSync(r.shown); mkdirSync(r.shown);
    await r.act('ask');
    expect(r.unit.stops, 'the second moment is timed from its own start').toBe(0);
    await new Promise((d) => setTimeout(d, 1_100));
    await r.act('ask');
    await until(() => !r.desk.held(), 'the end');
    expect(await r.act('ask')).toMatchObject({ end: 'failed' });
  });
});

describe('one job', () => {
  it('keeps the run kind it was given for the unit, and takes the values away at its end', async () => {
    for (const run of ['full', 'limited'] as const) {
      const r = rig();
      await r.act('start', JOB, { ...START, run });
      expect(readFileSync(path.join(r.root, 'specs', 'twg-staging'), 'utf8')).toBe(`run\t${run}\nsite\t${START.site}\nproject\tPROJA\nspace\t4242424242\nhidden\tPROJB-7\n`);
      r.end();
      await until(() => !r.desk.held(), 'the end');
      expect(readdirSync(path.join(r.root, 'specs'))).toEqual([]);
    }
  });
  it('is not stopped by a signed cancel that names another job, or by a second start', async () => {
    const r = rig();
    await r.act('start');
    expect(await r.act('cancel', '2'.repeat(32))).toMatchObject({ known: false, refusal: null });
    expect(await r.act('start', '2'.repeat(32))).toMatchObject({ refusal: 'twg-busy' });
    expect(r.unit).toMatchObject({ started: 1, stops: 0, live: true });
    expect(await r.act('cancel')).toMatchObject({ known: true });
    await until(() => !r.desk.held(), 'the end');
    expect(await r.act('ask')).toMatchObject({ end: 'cancelled' });
  });
  it('refuses a frame it did not take with nothing known of a job, and spends the value on it', async () => {
    const r = rig();
    await r.act('start');
    const conn = {};
    r.desk.value(conn);
    const bad = await r.desk.take({ t: 'twg.staging', signed: '{}', signature: 'c2ln' }, conn);
    expect(bad).toMatchObject({ jobId: '', refusal: 'twg-frame-refused', known: false, step: null, prompt: null, report: null });
    expect(r.unit.stops).toBe(0);
  });
  it('that ends before any prompt answers its start then, with what it left', async () => {
    const r = rig({ runs: () => { setTimeout(() => { writeFileSync(path.join(r.out, 'stdout'), JSON.stringify(REPORT)); writeFileSync(path.join(r.out, 'dropped'), 'before\t3\nafter\t5\n'); r.end({ exit: 1, result: 'exit-code' }); }, 50); } });
    expect(await r.act('start')).toMatchObject({ known: true, step: 'ended', end: 'failed', prompt: null, report: { jobId: JOB, dropped: 2, removed: true } });
  });
  it('cancelled before its unit started never starts it', async () => {
    const r = rig();
    const starting = r.act('start');
    const cancelled = r.act('cancel');
    expect(await cancelled).toMatchObject({ known: true });
    expect(await starting).toMatchObject({ end: 'cancelled', prompt: null });
    expect(r.unit.started).toBe(0);
  });
  it('cancelled while its unit is starting is stopped again once it runs, and its code goes to nobody', async () => {
    let launch = (): void => undefined;
    // The first stop finds no unit yet, and the next two do not end it, so the prompt stands for a while on a cancelled run.
    const r = rig({ launching: new Promise<void>((done) => { launch = done; }), deafTo: 2 });
    const starting = r.act('start');
    await until(() => r.unit.started === 1, 'the start');
    expect(await r.act('cancel')).toMatchObject({ known: true, prompt: null });
    const before = r.unit.stops;
    expect(before).toBeGreaterThan(0);
    launch();
    const said = await starting;
    expect(said).toMatchObject({ known: true, end: 'cancelled', prompt: null });
    expect(JSON.stringify(said)).not.toContain(PROMPT.code);
    expect(r.unit.stops).toBeGreaterThan(before + 1);
    expect(r.unit.live).toBe(false);
    expect(r.log.join('\n')).not.toContain(PROMPT.code);
  });
  it('that shows no prompt in time is stopped, and ends as failed', async () => {
    const r = rig({ runs: (f) => { writeFileSync(f, JSON.stringify({ step: 'starting', prompt: null })); } });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const starting = r.act('start');
      await vi.advanceTimersByTimeAsync(TWG_START_WAIT_MS - 1_000);
      expect(r.unit).toMatchObject({ started: 1, stops: 0, live: true });
      await vi.advanceTimersByTimeAsync(5_000);
      expect(r.unit).toMatchObject({ stops: 1, live: false });
      expect(await starting).toMatchObject({ refusal: null, known: true, prompt: null });
      await vi.advanceTimersByTimeAsync(5_000);
    } finally { vi.useRealTimers(); }
    expect(await r.act('ask')).toMatchObject({ known: true, end: 'failed', report: null });
    expect(r.desk.held()).toBe(false);
  });
  it.each<[string, object]>([
    ['an entered value', { slot: [{ file: `config/${START.project}`, mode: '600', keys: [] }] }],
    ['a word outside the closed list', { slot: [{ file: 'config/a', mode: '600', keys: ['two words of its own'] }] }],
  ])('whose report holds %s ends as refused, and what it held is in no answer, file or log line', async (_name, over) => {
    const text = JSON.stringify({ ...REPORT, ...over });
    const r = rig();
    await r.act('start');
    writeFileSync(path.join(r.out, 'stdout'), text);
    writeFileSync(path.join(r.out, 'dropped'), 'before\t3\nafter\t3\n');
    r.end();
    await until(() => !r.desk.held(), 'the end');
    const said = await r.act('ask');
    expect(said).toMatchObject({ known: true, end: 'report-refused', report: null });
    for (const heard of [JSON.stringify(said), readFileSync(path.join(r.out, 'finished'), 'utf8'), r.log.join('\n')]) {
      expect(heard).not.toMatch(/PROJA|two words of its own/);
    }
  });
  it('holds the box while its unit still runs after its end was told', async () => {
    const r = rig({ ignoresStop: true });
    await r.act('start');
    // the answer to the start came back, and the unit is still there
    r.end();
    r.unit.live = true;
    await until(() => existsSync(path.join(r.out, 'finished')), 'the answer');
    await until(() => r.unit.stops > 0, 'a stop');
    expect(r.desk.held()).toBe(true);
    expect(await r.act('start', '2'.repeat(32))).toMatchObject({ refusal: 'twg-box-busy' });
    r.unit.live = false;
    await until(() => !r.desk.held(), 'the unit gone');
  });
});

describe('the service\'s start', () => {
  it('removes the values a run cut off by a power cut left, once the system manager says that no unit runs', async () => {
    const r = rig();
    writeFileSync(r.input, 'run\tfull\n');
    await r.desk.start();
    expect(existsSync(r.input)).toBe(false);
    expect(r.unit.stops).toBe(0);
    expect(r.desk.held()).toBe(false);
  });
  it('removes the values of a run whose unit was still found, once its stop has ended it, and holds the box no longer', async () => {
    const r = rig();
    r.unit.live = true;
    writeFileSync(r.input, 'run\tfull\n');
    await r.desk.start();
    expect(r.unit.stops).toBe(1);
    expect(existsSync(r.input)).toBe(false);
    expect(r.desk.held()).toBe(false);
  });
  it('says so when a former run\'s values cannot be removed, and gives the box back all the same, whether the unit was found or not', async () => {
    for (const live of [false, true]) {
      const r = rig({ deafTo: 1 });
      r.unit.live = live;
      mkdirSync(r.input);
      await r.desk.start();
      expect(r.desk.held()).toBe(live);
      await until(() => !r.desk.held(), 'the box given back');
      expect(r.log.join('\n')).toContain('were not removed');
      expect(r.unit.freed).toBe(live ? 1 : 0);
    }
  });
});

describe('a system manager that does not answer, through the real adapter', () => {
  /** The shipped adapter over a `systemctl` of a few lines, which says what the file `says` holds: an answer, or how it gives none. */
  const manager = (says: string) => {
    const dir = mkTmp('ccrc-twg-systemctl-');
    const [file, bin] = [path.join(dir, 'says'), path.join(dir, 'systemctl')];
    const say = (what: string): void => writeFileSync(file, what);
    say(says);
    writeFileSync(bin, `#!/bin/sh\nread -r says < '${file}'\ncase $says in fails) echo ActiveState=inactive; exit 1 ;; nothing) exit 0 ;; empty) echo ActiveState= ;; hangs) echo ActiveState=inactive; exec sleep 30 ;; *) echo "ActiveState=$says" ;; esac\n`, { mode: 0o755 });
    const exec = boundedExec({ PATH: SERVICE_PATH }, 3_000);
    const m = systemctlManager(exec, exec, bin);
    return { say, active: (unit: string) => m.active(unit) };
  };
  const SILENT = ['fails\n', 'nothing\n', 'empty\n', 'hangs\n'];

  it('tells a unit that runs from one that does not, and throws for no answer', async () => {
    for (const s of ['active', 'activating', 'deactivating', 'reloading']) expect(await manager(`${s}\n`).active(units.twgStaging()), s).toBe(true);
    for (const s of ['inactive', 'failed']) expect(await manager(`${s}\n`).active(units.twgStaging()), s).toBe(false);
    for (const s of SILENT) await expect(manager(s).active(units.twgStaging()), s).rejects.toThrow('did not say');
  });
  it.each(SILENT)('at the service\'s start is a unit still running: the box is held and nothing starts or goes, until it answers; then the values go before the box does (%s)', async (says) => {
    const m = manager(says);
    let left: boolean | null = null;
    const r = rig({ active: m.active, freed: () => { left = existsSync(r.input); } });
    writeFileSync(r.input, 'run\tfull\n');
    writeFileSync(path.join(r.out, 'stdout'), JSON.stringify(REPORT));
    await r.desk.start();
    expect(r.desk.held()).toBe(true);
    expect(await r.act('start')).toMatchObject({ refusal: 'twg-box-busy', known: false });
    expect(await r.act('ask')).toMatchObject({ known: false, end: null, report: null });
    await until(() => r.unit.stops > 1, 'its stop asked for again');
    expect(r.desk.held()).toBe(true);
    expect(r.unit.started).toBe(0);
    expect(readFileSync(r.input, 'utf8')).toBe('run\tfull\n');
    expect(existsSync(path.join(r.out, 'stdout'))).toBe(true);
    expect(existsSync(path.join(r.out, 'finished'))).toBe(false);
    m.say('inactive\n');
    await until(() => !r.desk.held(), 'the box given back');
    expect(left, 'no start could have written values of its own yet').toBe(false);
    expect(r.unit.freed).toBe(1);
  }, 60_000);
  it.each(SILENT)('after a run is a unit still running: the box is given back only once it says that none runs (%s)', async (says) => {
    const m = manager('active\n');
    const r = rig({ active: m.active });
    await r.act('start');
    m.say(says);
    r.end();
    await until(() => existsSync(path.join(r.out, 'finished')), 'the answer');
    await until(() => r.unit.stops > 0, 'a stop');
    expect(r.desk.held()).toBe(true);
    expect(await r.act('start', '2'.repeat(32))).toMatchObject({ refusal: 'twg-box-busy' });
    m.say('inactive\n');
    await until(() => !r.desk.held(), 'the box given back');
  }, 60_000);
});

describe('what the desk reads out of an end', () => {
  it('counts only between two whole counts that did not go back', () => {
    for (const [text, n] of [['before\t5\nafter\t5\n', 0], ['before\t5\nafter\t9\n', 4], ['before\t5\nafter\t4\n', null], ['before\t5\n', null], ['after\t5\n', null], ['before\t\nafter\t5\n', null], ['before\t-1\nafter\t5\n', null], ['', null]] as const) {
      expect(droppedOf(text), JSON.stringify(text)).toBe(n);
    }
  });
  it('says reported only of a run nothing cut short that left a report we could read', () => {
    const f = { end: { exit: 0, result: 'success' } as UnitEnd, cancelled: false, silent: false, report: 'read' as const };
    expect(stagingEndOf(f)).toBe('reported');
    expect(stagingEndOf({ ...f, cancelled: true })).toBe('cancelled');
    expect(stagingEndOf({ ...f, end: { exit: 143, result: 'timeout' } })).toBe('timed-out');
    expect(stagingEndOf({ ...f, silent: true })).toBe('failed');
    expect(stagingEndOf({ ...f, report: 'refused' })).toBe('report-refused');
    expect(stagingEndOf({ ...f, report: 'none' })).toBe('failed');
    expect(stagingEndOf({ ...f, end: { exit: 1, result: 'exit-code' } })).toBe('failed');
  });
});
