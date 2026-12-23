// Explain a failed Overlord start, slice `hold-recheck` (issue #5570): `GET /api/continuity/account-holds/recheck` runs each standing
// hold's own stored start report through today's check and answers, oldest hold first, `{ lane, startId, heldAt, answer, why, build,
// checks }`. `answer` is `still-fails`, `passes-now` or `cannot-tell`; `why` is null but for `cannot-tell`; `checks` is each check that
// did not hold as `{ check, word }`, read as a set. It describes what that start loaded then, never the account now. That sign-in
// guards it is pinned in `account-holds-route.test.ts`. Each case builds its own server over a fixture HOME and removes it.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { expectedSurfaceOf } from '../src/continuity/sandboxCheck.js';
import type { StartLoadsReport } from '../src/continuity/startLoads.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { Tmux, type Runner } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { localIOFor } from '../src/io.js';
import { ccdRunner } from '../src/lifecycle.js';
import { buildServer } from '../src/server.js';
import { systemTimePorts } from '../src/time/system.js';
import type { ClaudeCodeOwnLists } from '../../shared/overlord-sandbox.js';

// @promise OVD-S155
it.fails('each standing hold is answered from its own start\'s report, never a newer one: still fails, passes now or cannot tell', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'ccrc-recheck-'));
  mkdirSync(path.join(home, '.ccrc'));
  writeFileSync(path.join(home, '.ccrc', 'accounts.json'), JSON.stringify({ version: 1, accounts: [{ id: 'lane-a', label: 'lane-a', configDirSuffix: '.lane-a',
    exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' }] }));
  const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const run: Runner = async () => ({ ran: true, code: 0, stdout: '', stderr: '' });
  const cfg = loadConfig({ CCRC_HOME: home });
  const app = await buildServer({ cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(), coord: c });
  try {
    const lists: ClaudeCodeOwnLists = { '2.1.340': { agents: ['Explore'], skills: ['dataviz'] } };
    const e = expectedSurfaceOf('overlord', lists)!;
    c.claudeBuildOwnLists = (digest): ClaudeCodeOwnLists => (digest === e.digest ? lists : {});
    const clean = { instructions: [{ type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: e.constitutionSha256 }], hooks: [e.hookSha256],
      skills: ['ccrc-overlord', 'dataviz'], agents: ['Explore', 'overlord-reader'], tools: ['Agent', 'Skill', 'mcp__door__act', 'mcp__door__read'],
      toolServers: ['door'], startContext: [] };
    // A start of a body on `lane`, with its report.
    const start = (lane: string, at: number, over: Partial<StartLoadsReport> = {}, loaded: Partial<StartLoadsReport['loaded']> = {}): number => {
      const [sessionId, reportId, uuid] = [`${lane}-overlord`, `r-${lane}-${at}`, 'u-1'];
      const s = c.insertStart({ sessionId, reportId, uuid, source: 'startup', model: null, rowIncarnation: null, reportedAt: at, receivedAt: at });
      expect(c.insertStartLoads(sessionId, { profileRole: 'overlord', profileDigest: e.digest, launchRc: 'off', claudeVersion: '2.1.340',
        permissionMode: 'bypassPermissions', cwdInWorkspace: true, carriedFrom: null, ...over, loaded: { ...clean, ...loaded },
        fromId: sessionId, fromUuid: uuid, reportId, bodySha256: 'b'.repeat(64), reportedAt: at }, at)).toMatchObject({ ok: true, fresh: true });
      return (s as { id: number }).id;
    };
    const ask = async (): Promise<unknown> => {
      const r = await app.inject({ method: 'GET', url: '/api/continuity/account-holds/recheck' });
      expect(r.statusCode).toBe(200);
      const body = r.json() as { holds: { checks: { check: string }[] }[] };
      return { ...body, holds: body.holds.map((h) => ({ ...h, checks: h.checks.slice().sort((x, y) => (x.check < y.check ? -1 : 1)) })) };
    };
    expect(await ask()).toEqual({ ok: true, holds: [] });
    // An extra tool and tool server, on a build whose own lists were never measured; a newer start of the same body is clean.
    const tools = [...clean.tools, 'mcp__notes__search'];
    const failing = start('lane-b', 100, { claudeVersion: '2.1.999' }, { tools, toolServers: ['door', 'notes'] });
    start('lane-b', 900);
    c.holdAccount({ lane: 'lane-b', startId: failing, at: 1000, checks: [{ check: 'tools', reason: 'not-in-profile' }] });
    // Held for a skill today's lists allow; a newer start of the same body fails.
    const passing = start('lane-a', 200);
    start('lane-a', 900, {}, { tools });
    c.holdAccount({ lane: 'lane-a', startId: passing, at: 2000, checks: [{ check: 'skills', reason: 'not-in-profile' }] });
    // Nothing fails, and two checks have nothing to be measured against.
    const unmeasured = start('lane-d', 300, { claudeVersion: '2.1.999' });
    c.holdAccount({ lane: 'lane-d', startId: unmeasured, at: 3000, checks: [{ check: 'hooks', reason: 'not-in-profile' }] });
    // A hold the operator cleared stands no more.
    c.holdAccount({ lane: 'lane-c', startId: start('lane-c', 50, {}, { tools }), at: 500 });
    c.clearAccountHold({ lane: 'lane-c', by: 'device-1', at: 600 });
    const unlisted = [{ check: 'agents', word: 'unmeasured' }, { check: 'skills', word: 'unmeasured' }];
    const b = { lane: 'lane-b', startId: failing, heldAt: 1000, answer: 'still-fails', why: null, build: '2.1.999',
      checks: [...unlisted, { check: 'tool-servers', word: 'not-in-profile' }, { check: 'tools', word: 'not-in-profile' }] };
    const rest = [{ lane: 'lane-a', startId: passing, heldAt: 2000, answer: 'passes-now', why: null, build: '2.1.340', checks: [] },
      { lane: 'lane-d', startId: unmeasured, heldAt: 3000, answer: 'cannot-tell', why: 'not-measured', build: '2.1.999', checks: unlisted }];
    expect(await ask()).toEqual({ ok: true, holds: [b, ...rest] });
    // The operator's Clear works as it did, and the hold it ends is no longer re-checked.
    expect((await app.inject({ method: 'POST', url: '/api/continuity/account-holds/lane-b/clear' })).statusCode).toBe(200);
    expect(await ask()).toEqual({ ok: true, holds: rest });
  } finally { await app.close(); c.db.close(); rmSync(home, { recursive: true, force: true }); }
});

// @promise OVD-S155
it.fails('a report that is missing, unreadable, of another launch profile or unmeasured is cannot tell, and spoils no other hold', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'ccrc-recheck-'));
  mkdirSync(path.join(home, '.ccrc'));
  writeFileSync(path.join(home, '.ccrc', 'accounts.json'), JSON.stringify({ version: 1, accounts: [{ id: 'lane-a', label: 'lane-a', configDirSuffix: '.lane-a',
    exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' }] }));
  const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const run: Runner = async () => ({ ran: true, code: 0, stdout: '', stderr: '' });
  const cfg = loadConfig({ CCRC_HOME: home });
  const app = await buildServer({ cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(), coord: c });
  try {
    const lists: ClaudeCodeOwnLists = { '2.1.340': { agents: ['Explore'], skills: ['dataviz'] } };
    const e = expectedSurfaceOf('overlord', lists)!;
    const served = (digest: string): ClaudeCodeOwnLists => (digest === e.digest ? lists : {});
    c.claudeBuildOwnLists = served;
    const clean = { instructions: [{ type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: e.constitutionSha256 }], hooks: [e.hookSha256],
      skills: ['ccrc-overlord', 'dataviz'], agents: ['Explore', 'overlord-reader'], tools: ['Agent', 'Skill', 'mcp__door__act', 'mcp__door__read'],
      toolServers: ['door'], startContext: [] };
    const extra = { ...clean, tools: [...clean.tools, 'mcp__notes__search'] };
    let n = 0;
    // A start of a body on `lane` with its report, or with none.
    const start = (lane: string, over: Partial<StartLoadsReport> | null): number => {
      n += 1;
      const [sessionId, reportId, uuid] = [`${lane}-overlord`, `r-${lane}-${n}`, 'u-1'];
      const s = c.insertStart({ sessionId, reportId, uuid, source: 'startup', model: null, rowIncarnation: null, reportedAt: n, receivedAt: n });
      if (over !== null) {
        expect(c.insertStartLoads(sessionId, { profileRole: 'overlord', profileDigest: e.digest, launchRc: 'off', claudeVersion: '2.1.340',
          permissionMode: 'bypassPermissions', cwdInWorkspace: true, carriedFrom: null, loaded: clean, ...over,
          fromId: sessionId, fromUuid: uuid, reportId, bodySha256: 'b'.repeat(64), reportedAt: n }, n)).toMatchObject({ ok: true, fresh: true });
      }
      return (s as { id: number }).id;
    };
    // That start and the hold it placed. The same body started clean before it and again after it: neither start is the one held, so
    // neither may answer for it, whatever its own report lacks.
    const held = (lane: string, over: Partial<StartLoadsReport> | null): number => {
      start(lane, {});
      const startId = start(lane, over);
      c.holdAccount({ lane, startId, at: n, checks: [{ check: 'tools', reason: 'not-in-profile' }] });
      start(lane, {});
      return startId;
    };
    held('lane-a', { loaded: extra });
    held('lane-b', null);
    // A hold whose start is not on record at all, though the body has started clean since.
    c.holdAccount({ lane: 'lane-c', startId: 999, at: n, checks: [{ check: 'tools', reason: 'not-in-profile' }] });
    start('lane-c', {});
    // A stored report cut short, and one that parses to no report. Neither says what the start loaded, so neither can pass or fail.
    for (const lane of ['lane-d', 'lane-e']) {
      c.db.prepare('UPDATE continuity_start_loads SET loaded = ? WHERE startId = ?').run(lane === 'lane-d' ? '{"tools":["mcp' : '[]', held(lane, { loaded: extra }));
    }
    // Two reports of one start that differ: neither is believed.
    c.db.prepare('UPDATE continuity_start_loads SET conflicted = 1 WHERE startId = ?').run(held('lane-f', { loaded: extra }));
    // Another launch profile decides what a start may load, so its other checks say nothing of today's (`holdOfStart` blames no
    // account for such a start either). A role that is not the Overlord's is another profile too.
    held('lane-g', { profileDigest: 'e'.repeat(64), loaded: extra });
    held('lane-h', { profileRole: 'worker', loaded: extra });
    // A report that names no profile cannot be shown to be today's, whatever else it holds.
    held('lane-i', { profileRole: null, profileDigest: null, loaded: extra });
    held('lane-j', {});
    type Row = { lane: string; answer: string; why: string | null; checks: { check: string; word: string }[] };
    const ask = async (): Promise<Row[]> => {
      const r = await app.inject({ method: 'GET', url: '/api/continuity/account-holds/recheck' });
      expect(r.statusCode).toBe(200);
      return (r.json() as { holds: Row[] }).holds;
    };
    const said = (await ask()).map((h) => `${h.lane} ${h.answer} ${h.why}`);
    expect(said).toEqual(['lane-a still-fails null', 'lane-b cannot-tell no-report', 'lane-c cannot-tell no-report', 'lane-d cannot-tell report-unreadable',
      'lane-e cannot-tell report-unreadable', 'lane-f cannot-tell report-unreadable', 'lane-g cannot-tell other-launch-profile',
      'lane-h cannot-tell other-launch-profile', 'lane-i cannot-tell not-measured', 'lane-j passes-now null']);
    // The build's own lists cannot be read: nothing passes on a guess, and what fails still fails.
    c.claudeBuildOwnLists = () => { throw new Error('forced'); };
    const unread = await ask();
    expect(unread.find((h) => h.lane === 'lane-j')).toMatchObject({ answer: 'cannot-tell', why: 'not-measured' });
    expect(unread.find((h) => h.lane === 'lane-j')!.checks.map((x) => `${x.check} ${x.word}`).sort()).toEqual(['agents unmeasured', 'skills unmeasured']);
    expect(unread.find((h) => h.lane === 'lane-a')).toMatchObject({ answer: 'still-fails', why: null });
    c.claudeBuildOwnLists = served;
    // No report can be read at all: every hold is still answered, and none passes or fails.
    c.db.exec('ALTER TABLE continuity_start_loads RENAME TO loads_aside');
    const blind = await ask();
    expect(blind.map((h) => `${h.lane} ${h.answer}`)).toEqual('abcdefghij'.split('').map((l) => `lane-${l} cannot-tell`));
    // Nor is a report nobody could read said as one the start never left. Lane-c's start is not on record, so it may be either.
    for (const h of blind.filter((x) => x.lane !== 'lane-c')) expect([h.lane, h.why]).toEqual([h.lane, 'report-unreadable']);
    c.db.exec('ALTER TABLE loads_aside RENAME TO continuity_start_loads');
    // The holds themselves cannot be read: refused with a fixed sentence, never an empty list or the store's own words.
    c.db.exec('DROP TABLE overlord_account_holds');
    const none = await app.inject({ method: 'GET', url: '/api/continuity/account-holds/recheck' });
    expect([none.statusCode, (none.json() as { error?: unknown }).error]).toEqual([502, 'unmeasured']);
    expect((none.json() as { holds?: unknown }).holds).toBeUndefined();
    expect(none.body).not.toMatch(/no such table|overlord_account_holds|sqlite/i);
  } finally { await app.close(); c.db.close(); rmSync(home, { recursive: true, force: true }); }
});

// @promise OVD-S155
it.fails('a check an old report cannot answer is unmeasured, never held and never the account\'s failure', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'ccrc-recheck-'));
  mkdirSync(path.join(home, '.ccrc'));
  writeFileSync(path.join(home, '.ccrc', 'accounts.json'), JSON.stringify({ version: 1, accounts: [{ id: 'lane-a', label: 'lane-a', configDirSuffix: '.lane-a',
    exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' }] }));
  const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const run: Runner = async () => ({ ran: true, code: 0, stdout: '', stderr: '' });
  const cfg = loadConfig({ CCRC_HOME: home });
  const app = await buildServer({ cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(), coord: c });
  try {
    const lists: ClaudeCodeOwnLists = { '2.1.340': { agents: ['Explore'], skills: ['dataviz'] } };
    const e = expectedSurfaceOf('overlord', lists)!;
    c.claudeBuildOwnLists = (digest): ClaudeCodeOwnLists => (digest === e.digest ? lists : {});
    const hook = [e.hookSha256, 'd'.repeat(64)];
    const memory = (sha256: string, inWorkspace = true) => ({ type: 'Project', name: 'CLAUDE.md', inWorkspace, sha256 });
    const users = { type: 'User', name: 'CLAUDE.md', inWorkspace: false, sha256: 'c'.repeat(64) };
    const clean = { instructions: [memory(e.constitutionSha256)], hooks: [e.hookSha256], skills: ['ccrc-overlord', 'dataviz'], agents: ['Explore', 'overlord-reader'],
      tools: ['Agent', 'Skill', 'mcp__door__act', 'mcp__door__read'], toolServers: ['door'], startContext: [] };
    // One start and its hold, as the hold's record names what failed then; null is a hold written before the record. What the re-check
    // says of it, as one line.
    const said = async (over: Partial<StartLoadsReport>, loaded: Partial<StartLoadsReport['loaded']>, record: string | null, before?: Partial<StartLoadsReport>): Promise<string> => {
      c.db.exec('DELETE FROM overlord_account_holds; DELETE FROM continuity_start_loads; DELETE FROM continuity_starts');
      const [sessionId, uuid] = ['lane-a-overlord', 'u-1'];
      const start = (reportId: string, source: 'startup' | 'resume', at: number, o: Partial<StartLoadsReport>, l: Partial<StartLoadsReport['loaded']>): number => {
        const s = c.insertStart({ sessionId, reportId, uuid, source, model: null, rowIncarnation: null, reportedAt: at, receivedAt: at });
        expect(c.insertStartLoads(sessionId, { profileRole: 'overlord', profileDigest: e.digest, launchRc: 'off', claudeVersion: '2.1.340',
          permissionMode: 'bypassPermissions', cwdInWorkspace: true, carriedFrom: null, ...o, loaded: { ...clean, ...l },
          fromId: sessionId, fromUuid: uuid, reportId, bodySha256: 'b'.repeat(64), reportedAt: at }, at)).toMatchObject({ ok: true, fresh: true });
        return (s as { id: number }).id;
      };
      if (before !== undefined) start('r-0001-from', 'startup', 1, before, {});
      const startId = start('r-0002-held', over.carriedFrom ? 'resume' : 'startup', 2, over, loaded);
      c.db.prepare("INSERT INTO overlord_account_holds (lane, cause, startId, heldAt, checks) VALUES ('lane-a', 'launch-profile-unmet', ?, 5, ?)")
        .run(startId, record === null ? null : record.startsWith('{') ? record : JSON.stringify({ startId, checks: JSON.parse(record) as unknown }));
      const r = await app.inject({ method: 'GET', url: '/api/continuity/account-holds/recheck' });
      expect(r.statusCode).toBe(200);
      const [h] = (r.json() as { holds: { answer: string; checks: { check: string; word: string }[] }[] }).holds;
      return [h!.answer, ...h!.checks.map((x) => `${x.check}:${x.word}`).sort()].join(' ');
    };
    const hooks = '[{"check":"hooks","reason":"not-in-profile"}]';
    const workspace = '[{"check":"workspace","reason":"outside-workspace"},{"check":"hooks","reason":"not-in-profile"}]';
    // The hook's command is part of the launch profile, so under today's profile another hook is an extra one.
    expect(await said({}, { hooks: hook }, hooks)).toBe('still-fails hooks:not-in-profile');
    // The constitution is not: one workspace file that is not today's may be an older one. Its known predecessor holds, as in the check,
    // for as long as the profile names one.
    expect(await said({}, { instructions: [memory('9'.repeat(64))] }, hooks)).toBe('cannot-tell instructions:unmeasured');
    expect(await said({}, { instructions: [memory('9'.repeat(64))], hooks: hook }, hooks)).toBe('still-fails hooks:not-in-profile instructions:unmeasured');
    expect(await said({}, { instructions: [memory(e.constitutionPredecessorSha256 ?? e.constitutionSha256)] }, hooks)).toBe('passes-now');
    // A file too many, none, or one from outside the workspace is told by the report alone.
    expect(await said({}, { instructions: [memory(e.constitutionSha256), users] }, hooks)).toBe('still-fails instructions:not-in-profile workspace:outside-workspace');
    expect(await said({}, { instructions: [] }, hooks)).toBe('still-fails instructions:not-loaded');
    expect(await said({}, { instructions: [memory('9'.repeat(64), false)] }, hooks)).toBe('still-fails instructions:not-in-profile workspace:outside-workspace');
    // The report does not carry the start's project. A record that says the workspace failed, where the report does not show why, leaves
    // it unmeasured; where it does, the workspace fails.
    expect(await said({}, {}, workspace)).toBe('cannot-tell workspace:unmeasured');
    expect(await said({}, { hooks: hook }, workspace)).toBe('still-fails hooks:not-in-profile workspace:unmeasured');
    expect(await said({ cwdInWorkspace: false }, {}, workspace)).toBe('still-fails workspace:outside-workspace');
    // A record nobody can read may have said it too, so it never passes; nor does one that names a check or a word this build does not
    // know, alone or beside one it does. One of another start is none of this hold's.
    for (const record of ['{"startId":', '[{"check":"later-check","reason":"later-word"}]', '[{"check":"later-check","reason":"not-in-profile"}]',
      '[{"check":"tools","reason":"later-word"}]', '[{"check":"hooks","reason":"not-in-profile"},{"check":"later-check","reason":"later-word"}]']) {
      expect([record, await said({}, {}, record)]).toEqual([record, expect.stringMatching(/^cannot-tell/)]);
    }
    expect(await said({}, {}, '{"startId":9999,"checks":[{"check":"workspace","reason":"outside-workspace"}]}')).toBe('passes-now');
    // Any one check left unmeasured is enough: all the others hold, and the hold still does not pass. (An instruction list nobody read
    // leaves the workspace unmeasured with it; instructions alone are the older constitution above.)
    const alone: [string, Partial<StartLoadsReport>, Partial<StartLoadsReport['loaded']>][] = [['tools', {}, { tools: 'unmeasured' }],
      ['tool-servers', {}, { toolServers: 'unmeasured' }], ['skills', {}, { skills: 'unmeasured' }], ['agents', {}, { agents: 'unmeasured' }],
      ['hooks', {}, { hooks: 'unmeasured' }], ['remote-control', { launchRc: null }, {}], ['permission-mode', { permissionMode: null }, {}],
      ['workspace', { cwdInWorkspace: null }, {}]];
    for (const [check, over, loaded] of alone) expect(await said(over, loaded, hooks)).toBe(`cannot-tell ${check}:unmeasured`);
    expect(await said({}, { instructions: 'unmeasured' }, hooks)).toBe('cannot-tell instructions:unmeasured workspace:unmeasured');
    expect(await said({ profileRole: null, profileDigest: null }, {}, hooks)).toMatch(/^cannot-tell/);
    // A hold older than the record is judged on its report, and one with none cannot be.
    expect(await said({}, {}, null)).toBe('passes-now');
    expect(await said({}, { hooks: hook }, null)).toBe('still-fails hooks:not-in-profile');
    expect(await said({ claudeVersion: null }, {}, null)).toBe('cannot-tell agents:unmeasured skills:unmeasured');
    expect(await said({ launchRc: null, permissionMode: null, cwdInWorkspace: null }, { tools: 'unmeasured', hooks: 'unmeasured' }, null))
      .toBe('cannot-tell hooks:unmeasured permission-mode:unmeasured remote-control:unmeasured tools:unmeasured workspace:unmeasured');
    // A resume carries its instructions and hooks from the start it names: they stand only while that start vouches for them.
    expect(await said({ carriedFrom: 'r-0001-from' }, {}, hooks, {})).toBe('passes-now');
    expect(await said({ carriedFrom: 'r-0001-from' }, {}, hooks, { claudeVersion: '2.1.339' })).toBe('cannot-tell hooks:unmeasured instructions:unmeasured workspace:unmeasured');
    expect(await said({ carriedFrom: 'r-0001-from' }, {}, hooks)).toBe('cannot-tell hooks:unmeasured instructions:unmeasured workspace:unmeasured');
    // What was held for the account's own load and now fails only on the launch's own settings still fails, and only those are named.
    expect(await said({ launchRc: 'on', permissionMode: 'default' }, { tools: ['Agent', 'Skill'] }, '[{"check":"skills","reason":"not-in-profile"}]'))
      .toBe('still-fails permission-mode:differs-from-profile remote-control:differs-from-profile tools:not-loaded');
  } finally { await app.close(); c.db.close(); rmSync(home, { recursive: true, force: true }); }
});

// @promise OVD-S155
it.fails('a re-check writes nothing: the store and every file under the home stay as they were, none is added, and nothing runs on the box', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'ccrc-recheck-'));
  for (const d of ['.ccrc', '.cc-sessions']) mkdirSync(path.join(home, d));
  const roster = path.join(home, '.ccrc', 'accounts.json');
  writeFileSync(roster, JSON.stringify({ version: 1, accounts: [{ id: 'lane-a', label: 'lane-a', configDirSuffix: '.lane-a',
    exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' }] }));
  const fields = { uuid: 'u-1', project: 'overlord', wrapper: 'lane-a' };
  const files = [roster, ...Object.keys(fields).map((f) => path.join(home, '.cc-sessions', `lane-a-overlord.${f}`))];
  Object.values(fields).forEach((v, i) => writeFileSync(files.at(i + 1)!, v));
  const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const calls: string[] = [];
  const run: Runner = async (cmd, args) => { calls.push([cmd, ...args].join(' ')); return { ran: true, code: 0, stdout: '', stderr: '' }; };
  const cfg = loadConfig({ CCRC_HOME: home });
  const app = await buildServer({ cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(), coord: c });
  try {
    await app.ready();
    const lists: ClaudeCodeOwnLists = { '2.1.340': { agents: ['Explore'], skills: ['dataviz'] } };
    const e = expectedSurfaceOf('overlord', lists)!;
    c.claudeBuildOwnLists = (digest): ClaudeCodeOwnLists => (digest === e.digest ? lists : {});
    const loaded = { instructions: [{ type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: e.constitutionSha256 }], hooks: [e.hookSha256],
      skills: ['ccrc-overlord', 'dataviz'], agents: ['Explore', 'overlord-reader'], tools: ['Agent', 'Skill', 'mcp__door__act', 'mcp__door__read'],
      toolServers: ['door'], startContext: [] };
    // One hold for each answer, and one the operator cleared.
    for (const [i, lane] of ['lane-a', 'lane-b', 'lane-c', 'lane-d'].entries()) {
      const [sessionId, reportId, uuid] = [`${lane}-overlord`, `r-${lane}-1`, 'u-1'];
      const s = c.insertStart({ sessionId, reportId, uuid, source: 'startup', model: null, rowIncarnation: null, reportedAt: i, receivedAt: i });
      if (lane !== 'lane-c') {
        c.insertStartLoads(sessionId, { profileRole: 'overlord', profileDigest: e.digest, launchRc: lane === 'lane-b' ? 'on' : 'off', claudeVersion: '2.1.340',
          permissionMode: 'bypassPermissions', cwdInWorkspace: true, carriedFrom: null, loaded, fromId: sessionId, fromUuid: uuid, reportId,
          bodySha256: 'b'.repeat(64), reportedAt: i }, i);
      }
      c.holdAccount({ lane, startId: (s as { id: number }).id, at: i, checks: [{ check: 'skills', reason: 'not-in-profile' }] });
    }
    c.clearAccountHold({ lane: 'lane-d', by: 'device-1', at: 9 });
    // The store's whole schema and every row of every table, the connection's own count of rows it changed, every file and folder under
    // the home but the store's own with each file's bytes, and the calls to the box.
    const state = (): string => {
      const schema = c.db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all() as { type: string; name: string }[];
      const under = readdirSync(home, { recursive: true, withFileTypes: true }).filter((f) => !/^coord\.db(-wal|-shm)?$/.test(f.name))
        .map((f) => [path.join(f.parentPath, f.name), f.isFile() ? readFileSync(path.join(f.parentPath, f.name), 'base64') : '']).sort();
      return JSON.stringify([schema, schema.filter((t) => t.type === 'table').map((t) => c.db.prepare(`SELECT * FROM "${t.name}"`).all()),
        c.db.prepare('SELECT total_changes() AS n').get(), under, calls]);
    };
    const before = state();
    // The roster and the session's files are among what is compared.
    for (const f of files) expect(before).toContain(f);
    const url = '/api/continuity/account-holds/recheck';
    const first = await app.inject({ method: 'GET', url });
    expect(first.statusCode).toBe(200);
    expect((first.json() as { holds: { answer: string }[] }).holds.map((h) => h.answer)).toEqual(['passes-now', 'still-fails', 'cannot-tell']);
    expect(state()).toBe(before);
    expect((await app.inject({ method: 'GET', url })).body).toBe(first.body);
    // It is a read and nothing else: no other method answers at its path.
    for (const method of ['POST', 'PUT', 'DELETE'] as const) expect((await app.inject({ method, url })).statusCode).toBeGreaterThanOrEqual(400);
    expect(state()).toBe(before);
    expect(c.accountHolds()).toEqual({ ok: true, lanes: ['lane-a', 'lane-b', 'lane-c'] });
  } finally { await app.close(); c.db.close(); rmSync(home, { recursive: true, force: true }); }
});

// @promise OVD-S155
it.fails('the answer and the server log say only check names and fixed words, whatever the start reported or the hold recorded', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'ccrc-recheck-'));
  mkdirSync(path.join(home, '.ccrc'));
  writeFileSync(path.join(home, '.ccrc', 'accounts.json'), JSON.stringify({ version: 1, accounts: [{ id: 'lane-a', label: 'lane-a', configDirSuffix: '.lane-a',
    exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' }] }));
  const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const run: Runner = async () => ({ ran: true, code: 0, stdout: '', stderr: '' });
  const cfg = loadConfig({ CCRC_HOME: home });
  const app = await buildServer({ cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(), coord: c });
  const real = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  try {
    // Credential shapes are assembled here, so this file holds none. The last ones are plain names of what a start loaded.
    const key = ['sk', 'ant', 'api03', 'Zx9'.repeat(16)].join('-');
    const token = ['ghp', 'Qw7'.repeat(12)].join('_');
    const bad = ['/srv/example/.config/skills/private-notes', '../private/plan.md', 'a1b2c3d4'.repeat(8), key, token, '#Private-notes:"never-tell-anyone"',
      'plugin-a:review', 'stray-skill', 'stray-agent', 'mcp__stray-server__search', 'stray-server'];
    // A build a report names is up to 32 letters and digits, which is room for part of a digest: this one is no version.
    const build = '9-f1e2d3c4f1e2d3c4';
    const permissionMode = '/srv/example/private-mode';
    const lists: ClaudeCodeOwnLists = { [build]: { agents: ['Explore'], skills: ['dataviz'] } };
    const e = expectedSurfaceOf('overlord', lists)!;
    c.claudeBuildOwnLists = (digest): ClaudeCodeOwnLists => (digest === e.digest ? lists : {});
    const loaded = { instructions: [{ type: 'User', name: 'PRIVATE-PLAN.md', inWorkspace: false, sha256: 'c9d0e1f2'.repeat(8) }],
      hooks: [e.hookSha256, 'e5f6a7b8'.repeat(8)], skills: ['ccrc-overlord', 'dataviz', ...bad], agents: ['Explore', 'overlord-reader', ...bad],
      tools: ['Agent', 'Skill', 'mcp__door__act', 'mcp__door__read', ...bad], toolServers: ['door', ...bad], startContext: [] };
    const place = (lane: string, profileDigest: string): number => {
      const [sessionId, reportId, uuid] = [`${lane}-overlord`, `r-${lane}-1`, 'u-1'];
      const s = c.insertStart({ sessionId, reportId, uuid, source: 'startup', model: null, rowIncarnation: null, reportedAt: 1, receivedAt: 1 });
      expect(c.insertStartLoads(sessionId, { profileRole: 'overlord', profileDigest, launchRc: 'on', claudeVersion: build, permissionMode, cwdInWorkspace: true,
        carriedFrom: null, loaded, fromId: sessionId, fromUuid: uuid, reportId, bodySha256: 'b'.repeat(64), reportedAt: 1 }, 1)).toMatchObject({ ok: true, fresh: true });
      const startId = (s as { id: number }).id;
      c.holdAccount({ lane, startId, at: 1, checks: [{ check: 'skills', reason: 'not-in-profile' }] });
      return startId;
    };
    place('lane-a', e.digest);
    place('lane-b', 'd4c3b2a1'.repeat(8));
    // A report cut short in the middle of a credential, whose first ten characters a parser's error quotes; and a hold whose own record
    // carries all of them.
    c.db.prepare('UPDATE continuity_start_loads SET loaded = ? WHERE startId = ?').run(`${key} {"tools":["${token}`, place('lane-c', e.digest));
    const d = place('lane-d', e.digest);
    c.db.prepare('UPDATE overlord_account_holds SET checks = ? WHERE startId = ?').run(JSON.stringify({ startId: d, checks: bad.map((b) => ({ check: b, reason: b })) }), d);
    const lines: string[] = [];
    const keep = (...said: unknown[]): void => { lines.push(said.map(String).join(' ')); };
    Object.assign(console, { log: keep, info: keep, warn: keep, error: keep });
    const r = await app.inject({ method: 'GET', url: '/api/continuity/account-holds/recheck' });
    Object.assign(console, real);
    expect(r.statusCode).toBe(200);
    const holds = (r.json() as { holds: { lane: string; answer: string; build: unknown; checks: { check: string; word: string }[] }[] }).holds;
    expect(holds.map((h) => `${h.lane} ${h.answer} ${String(h.build)}`)).toEqual(['lane-a still-fails null', 'lane-b cannot-tell null', 'lane-c cannot-tell null',
      'lane-d still-fails null']);
    // What failed is still named, each by its check and one fixed word, and nothing else stands beside them.
    const extra = 'not-in-profile';
    expect(holds.at(0)!.checks.slice().sort((x, y) => (x.check < y.check ? -1 : 1))).toEqual([{ check: 'agents', word: extra }, { check: 'hooks', word: extra },
      { check: 'instructions', word: extra }, { check: 'permission-mode', word: 'differs-from-profile' }, { check: 'remote-control', word: 'differs-from-profile' },
      { check: 'skills', word: extra }, { check: 'tool-servers', word: extra }, { check: 'tools', word: extra }, { check: 'workspace', word: 'outside-workspace' }]);
    for (const h of holds) expect(Object.keys(h).sort()).toEqual(['answer', 'build', 'checks', 'heldAt', 'lane', 'startId', 'why']);
    // Read by letters and digits alone, so a name re-cased or joined with other marks is still found; and by any run of eight
    // characters of a digest the start reported or was read against.
    const flat = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]/g, '');
    const digests = [e.digest, e.constitutionSha256, e.hookSha256, ...['c9d0e1f2', 'e5f6a7b8', 'a1b2c3d4', 'd4c3b2a1', 'f1e2d3c4'].map((x) => x.repeat(8))];
    const parts = digests.flatMap((x) => Array.from({ length: x.length - 7 }, (_, i) => x.slice(i, i + 8)));
    for (const text of [r.body, lines.join('\n')]) {
      for (const b of [...bad, permissionMode, 'PRIVATE-PLAN.md', 'never-tell-anyone', build, key.slice(0, 10), token.slice(0, 10)]) expect(flat(text)).not.toContain(flat(b));
      expect(parts.filter((p) => text.toLowerCase().includes(p))).toEqual([]);
    }
  } finally { Object.assign(console, real); await app.close(); c.db.close(); rmSync(home, { recursive: true, force: true }); }
});
