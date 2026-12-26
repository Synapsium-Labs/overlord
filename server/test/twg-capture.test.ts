// Kit wave 23 PR B, slice `twg-capture`, the server's side (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md,
// sections 1.1, 2, 5.1 and 11; plan docs/superpowers/plans/2026-12-23-kit-twg-test-box.md, slice 3). Every case is a strict
// expected failure until the slice's implementation lands. The install doors, the lane, the store and the remote link's reader are
// the real ones, over a fixture database, a scripted fleet agent and a scripted delivery. Nothing here reaches a network, a box,
// the vendor's binary or a secret slot.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { modelsEnv } from '../../agent/src/modelsop.js';
import { boundedExec } from '../../agent/src/testbox/exec.js';
import { TestboxService, type ServiceDeps } from '../../agent/src/testbox/service.js';
import type { SeedPlan } from '../../shared/kit.js';
import { KIT_INSTALL_TTL_MS, kitListingText } from '../../shared/kitInstall.js';
import { TWG_MANIFEST, TWG_OPS, TWG_RELEASE } from '../../shared/twgManifest.js';
import { createAccountGate } from '../src/accounts/gate.js';
import { SESSION_COOKIE } from '../src/auth/cookie.js';
import { KIT_INSTALL_CAP } from '../src/ccdargv.js';
import { openCoordDb } from '../src/coord/db.js';
import { createInstallLane, type InstallLaneDeps } from '../src/kit/installLane.js';
import { registerKitInstallRoutes } from '../src/kit/installRoutes.js';
import { applySeed } from '../src/kit/kitStore.js';
import { twgContractHolds } from '../src/kit/twgOutcome.js';
import { twgRecordsOf } from '../src/kit/twgRecords.js';
import type { FleetClient } from '../src/remote/client.js';
import { AgentOpError } from '../src/remote/errors.js';
import { createIo } from '../src/remote/io.js';
import { describeLinuxOnly } from './platformFixtures.js';

describe('a capture on the server', () => {
  // @promise OVD-S205
  it('keeps the contract of a release that passed, under its manifest id, before anybody confirms, and of nothing else', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-record-'));
    const apps: FastifyInstance[] = [];
    try {
      const hex = (s: string): string => createHash('sha256').update(s).digest('hex');
      const source = { kind: 'twg-release', manifest: TWG_MANIFEST.id };
      const leaves = Object.fromEntries(Object.values(TWG_OPS).map((op) => [op.path.join(' '), {
        options: op.inputs.flatMap((i) => (i.flag === null ? [] : [String(i.flag)])), positionals: op.inputs.filter((i) => i.flag === null).length,
      }]));
      const contract = { v: 1, manifest: TWG_MANIFEST.id, version: TWG_RELEASE.version, sha256: TWG_RELEASE.sha256, leaves, upgrade: { exit: 0, code: null, message: 'up to date' } };
      /** The box's check of one capture; `over` changes it after the ids were worked out. */
      const checkOf = (over: Record<string, unknown> = {}) => {
        const tarSha256 = hex('archive one');
        const commit = hex([TWG_MANIFEST.id, TWG_RELEASE.sha256, tarSha256].join('\n')).slice(0, 40);
        const name = 'ccrc-twg@twg-release';
        const listing = kitListingText([{ name, lines: ['skills/twg/SKILL.md 10'] }]);
        const version = String(over['commit'] ?? commit).slice(0, 12);
        return {
          commit, source: { name: 'twg-release', location: TWG_MANIFEST.id },
          packages: [{
            name, plugin: 'ccrc-twg', manifestName: null, version, bytes: 10, files: 1, wrapped: false, templates: [],
            parts: { skills: ['twg'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [] },
          }],
          tarSha256, tarBytes: 100, listing, listingSha256: hex(listing), twg: contract, ...over,
        };
      };
      const rig = (check: Record<string, unknown>) => {
        const db = openCoordDb(path.join(mkdtempSync(path.join(root, 'box-')), 'coord.db'));
        expect(applySeed(db, { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] } as SeedPlan, 'actor-a', 1)).toBe('seeded');
        const acts: string[] = [];
        const io = createIo({
          state: { agentOps: ['testbox-kit'] },
          request: async (f: { act: string; installId: string }) => {
            acts.push(f.act);
            const { installId } = f;
            return { reply: f.act === 'fetch' ? { t: 'kit.state', installId, state: 'ended', refusal: null, detail: null, check } : { t: 'kit.acted', installId, act: f.act, outcome: 'done' } };
          },
        } as unknown as FleetClient);
        const lane = createInstallLane({ db: () => db, io: () => io, admin: () => undefined, now: () => 10_000 });
        const app = Fastify({ logger: false });
        apps.push(app);
        registerKitInstallRoutes(app, {
          gate: createAccountGate({
            enabled: true, origin: 'http://127.0.0.1:7788', sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }),
            fleetState: () => ({ ccdVerbs: [] }), stepUp: { requireRecentAssertion: () => () => false },
          }),
          db: () => db, lane: () => lane, fleetState: () => ({ ccdVerbs: [KIT_INSTALL_CAP] }), now: () => 10_000,
        });
        const capture = async (from: Record<string, unknown>) => {
          const res = await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'POST', url: '/api/kit/installs', payload: { source: from } });
          expect(res.statusCode, res.body).toBe(200);
          await lane.drain();
          return (await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'GET', url: '/api/kit/installs' })).json().installs[0] as { id: string; state: string; refusal: string | null; revision: number };
        };
        return { db, acts, app, lane, capture, kept: () => twgRecordsOf(db).read('contract') };
      };

      const good = rig(checkOf());
      const got = await good.capture(source);
      expect(got).toMatchObject({ state: 'checked', refusal: null });
      expect(good.acts, 'nobody confirmed').toEqual(['fetch']);
      const kept = good.kept();
      expect(kept).toEqual({ kind: 'read', value: contract });
      expect(twgContractHolds(kept.kind === 'read' ? kept.value : null, TWG_OPS)).toEqual({ holds: true });
      const declined = await good.app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'POST', url: `/api/kit/installs/${got.id}/decline`, payload: { revision: got.revision } });
      expect(declined.statusCode).toBe(200);
      await good.lane.drain();
      expect(good.kept(), 'a Decline leaves the contract').toEqual({ kind: 'read', value: contract });

      // A check that is not of what was asked, or that does not add up here, records nothing.
      const { twg: _twg, ...without } = checkOf();
      for (const [what, check, word] of [
        ['an id the server does not work out', checkOf({ commit: 'c'.repeat(40) }), 'check-mismatch'],
        ['another archive than the id is of', checkOf({ tarSha256: hex('archive two') }), 'check-mismatch'],
        ['a contract of another manifest', checkOf({ twg: { ...contract, manifest: 'twg-manifest-1' } }), 'check-mismatch'],
        ['a contract of another binary', checkOf({ twg: { ...contract, sha256: hex('another binary') } }), 'check-mismatch'],
        ['no contract', without, null],
      ] as const) {
        const r = rig(check);
        const end = await r.capture(source);
        expect(end.state, what).toBe('refused');
        if (word !== null) expect(end.refusal, what).toBe(word);
        expect(r.kept(), what).toEqual({ kind: 'absent' });
      }

      // A contract may come with this source alone: a repository's check that carries one is not taken.
      const listing = kitListingText([{ name: 'pkg-a@owner-a-repo-a', lines: ['skills/twg/SKILL.md 10'] }]);
      const plain = checkOf();
      const repo = {
        ...plain, commit: 'c'.repeat(40), source: { name: 'owner-a-repo-a', location: 'owner-a/repo-a' }, listing, listingSha256: hex(listing),
        packages: [{ ...plain.packages[0]!, name: 'pkg-a@owner-a-repo-a', plugin: 'pkg-a', version: 'c'.repeat(12) }],
      };
      const other = rig(repo);
      expect(await other.capture({ kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null })).toMatchObject({ state: 'refused' });
      expect(other.kept()).toEqual({ kind: 'absent' });
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S207
  it('is placed by a Confirm alone, through the store\'s own delivery, and the same content has the same version', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-confirm-'));
    const apps: FastifyInstance[] = [];
    try {
      const hex = (s: string): string => createHash('sha256').update(s).digest('hex');
      const name = 'ccrc-twg@twg-release';
      const idOf = (archive: string): string => hex([TWG_MANIFEST.id, TWG_RELEASE.sha256, hex(archive)].join('\n')).slice(0, 40);
      const box = { archive: 'archive one' };
      const checkNow = () => {
        const listing = kitListingText([{ name, lines: ['skills/twg/SKILL.md 10'] }]);
        const commit = idOf(box.archive);
        return {
          commit, source: { name: 'twg-release', location: TWG_MANIFEST.id },
          packages: [{
            name, plugin: 'ccrc-twg', manifestName: null, version: commit.slice(0, 12), bytes: 10, files: 1, wrapped: false, templates: [],
            parts: { skills: ['twg'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [] },
          }],
          tarSha256: hex(box.archive), tarBytes: 100, listing, listingSha256: hex(listing),
          twg: { v: 1, manifest: TWG_MANIFEST.id, version: TWG_RELEASE.version, sha256: TWG_RELEASE.sha256, leaves: {}, upgrade: { exit: 0, code: null, message: 'up to date' } },
        };
      };
      const db = openCoordDb(path.join(root, 'coord.db'));
      expect(applySeed(db, { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      const clock = { now: 10_000 };
      const acts: string[] = [];
      const pulls: Record<string, unknown>[] = [];
      const io = createIo({
        state: { agentOps: ['testbox-kit'] },
        request: async (f: { act: string; installId: string }) => {
          acts.push(f.act);
          const { installId } = f;
          return { reply: f.act === 'fetch' ? { t: 'kit.state', installId, state: 'ended', refusal: null, detail: null, check: checkNow() } : { t: 'kit.acted', installId, act: f.act, outcome: 'done' } };
        },
      } as unknown as FleetClient);
      const admin = {
        run: async (sub: string, fields: Record<string, unknown>) => {
          acts.push(sub);
          pulls.push(fields);
          return { kind: 'exited', code: 0, stdout: JSON.stringify({ ok: true, install: fields['install'], placed: [{ name, version: String(fields['commit']).slice(0, 12), outcome: pulls.length === 1 ? 'staged' : 'kept' }] }) };
        },
      };
      const lane = createInstallLane({ db: () => db, io: () => io, admin: () => admin, now: () => clock.now } as unknown as InstallLaneDeps);
      const app = Fastify({ logger: false });
      apps.push(app);
      registerKitInstallRoutes(app, {
        gate: createAccountGate({
          enabled: true, origin: 'http://127.0.0.1:7788', sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }),
          fleetState: () => ({ ccdVerbs: [] }), stepUp: { requireRecentAssertion: () => () => false },
        }),
        db: () => db, lane: () => lane, fleetState: () => ({ ccdVerbs: [KIT_INSTALL_CAP] }), now: () => clock.now,
      });
      const newest = async () => (await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'GET', url: '/api/kit/installs' })).json().installs[0] as {
        id: string; state: string; revision: number; check: { packages: { name: string; version: string }[] };
      };
      const capture = async () => {
        clock.now += 1_000;
        acts.length = 0;
        const res = await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'POST', url: '/api/kit/installs', payload: { source: { kind: 'twg-release', manifest: TWG_MANIFEST.id } } });
        expect(res.statusCode, res.body).toBe(200);
        await lane.drain();
        const got = await newest();
        expect(got.state).toBe('checked');
        expect(acts, 'a checked package waits').toEqual(['fetch']);
        return got;
      };
      const act = async (which: 'confirm' | 'decline', on: { id: string; revision: number }) => {
        const res = await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'POST', url: `/api/kit/installs/${on.id}/${which}`, payload: { revision: on.revision, ...(which === 'confirm' ? { trustSource: false } : {}) } });
        await lane.drain();
        return { status: res.statusCode, error: (res.json() as { error?: string }).error };
      };
      const stored = () => db.prepare('SELECT name, version, source FROM kit_packages ORDER BY name').all().map((r) => ({ ...r }));

      const declined = await capture();
      expect(await act('decline', declined)).toMatchObject({ status: 200 });
      expect(acts).toEqual(['fetch', 'drop']);

      const late = await capture();
      clock.now += KIT_INSTALL_TTL_MS;
      expect(await act('confirm', late), 'a day later').toMatchObject({ error: 'expired' });
      expect(acts).toEqual(['fetch']);
      expect(stored(), 'neither was placed').toEqual([]);

      const first = await capture();
      expect(await act('confirm', first)).toMatchObject({ status: 200 });
      expect(await newest()).toMatchObject({ state: 'stored' });
      expect(acts).toEqual(['fetch', 'release', 'kit-pull', 'drop']);
      const version = idOf('archive one').slice(0, 12);
      expect(pulls).toEqual([{ install: first.id, sha256: hex('archive one'), listingSha256: checkNow().listingSha256, commit: idOf('archive one') }]);
      expect(stored()).toEqual([{ name, version, source: 'twg-release' }]);

      // The same content again is the same version, and a second Confirm of it leaves one row.
      const again = await capture();
      expect([declined, late, first, again].map((c) => c.check.packages[0]!.version)).toEqual([version, version, version, version]);
      expect(await act('confirm', again)).toMatchObject({ status: 200 });
      expect(await newest()).toMatchObject({ state: 'stored' });
      expect(stored()).toEqual([{ name, version, source: 'twg-release' }]);

      // Other content is another version.
      box.archive = 'archive two';
      const next = await capture();
      expect(next.check.packages[0]!.version).toBe(idOf('archive two').slice(0, 12));
      expect(next.check.packages[0]!.version).not.toBe(version);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S208
  it('keeps its source name to itself: no repository and no marketplace installs a package under it', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-name-'));
    const apps: FastifyInstance[] = [];
    try {
      const hex = (s: string): string => createHash('sha256').update(s).digest('hex');
      /** What an install of `from` comes to when the box's check names the source `name`, with or without a contract beside it. */
      const install = async (from: { kind: string; repo: string } & Record<string, unknown>, name: string, twg: boolean) => {
        const db = openCoordDb(path.join(mkdtempSync(path.join(root, 'box-')), 'coord.db'));
        applySeed(db, { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] } as SeedPlan, 'actor-a', 1);
        const commit = 'c'.repeat(40);
        const listing = kitListingText([{ name: `pkg-a@${name}`, lines: ['skills/skill-a/SKILL.md 10'] }]);
        const check = {
          commit, source: { name, location: from.repo },
          packages: [{
            name: `pkg-a@${name}`, plugin: 'pkg-a', manifestName: null, version: commit.slice(0, 12), bytes: 10, files: 1, wrapped: false, templates: [],
            parts: { skills: ['skill-a'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [] },
          }],
          tarSha256: hex('archive'), tarBytes: 100, listing, listingSha256: hex(listing),
          ...(twg ? { twg: { v: 1, manifest: TWG_MANIFEST.id, version: TWG_RELEASE.version, sha256: TWG_RELEASE.sha256, leaves: {}, upgrade: { exit: 0, code: null, message: 'up to date' } } } : {}),
        };
        const pulls: string[] = [];
        const io = createIo({
          state: { agentOps: ['testbox-kit'] },
          request: async (f: { act: string; installId: string }) => {
            const { installId } = f;
            return { reply: f.act === 'fetch' ? { t: 'kit.state', installId, state: 'ended', refusal: null, detail: null, check } : { t: 'kit.acted', installId, act: f.act, outcome: 'done' } };
          },
        } as unknown as FleetClient);
        const admin = {
          run: async (sub: string, fields: Record<string, unknown>) => {
            pulls.push(sub);
            return { kind: 'exited', code: 0, stdout: JSON.stringify({ ok: true, install: fields['install'], placed: [{ name: `pkg-a@${name}`, version: commit.slice(0, 12), outcome: 'staged' }] }) };
          },
        };
        const lane = createInstallLane({ db: () => db, io: () => io, admin: () => admin, now: () => 10_000 } as unknown as InstallLaneDeps);
        const app = Fastify({ logger: false });
        apps.push(app);
        registerKitInstallRoutes(app, {
          gate: createAccountGate({
            enabled: true, origin: 'http://127.0.0.1:7788', sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }),
            fleetState: () => ({ ccdVerbs: [] }), stepUp: { requireRecentAssertion: () => () => false },
          }),
          db: () => db, lane: () => lane, fleetState: () => ({ ccdVerbs: [KIT_INSTALL_CAP] }), now: () => 10_000,
        });
        const res = await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'POST', url: '/api/kit/installs', payload: { source: from } });
        await lane.drain();
        const list = (await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'GET', url: '/api/kit/installs' })).json().installs as { id: string; state: string; revision: number }[];
        // Refused at the door, or refused at its end; a Confirm of it is tried either way.
        const state = res.statusCode === 200 ? list[0]!.state : 'refused';
        if (list[0] !== undefined) await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'POST', url: `/api/kit/installs/${list[0].id}/confirm`, payload: { revision: list[0].revision, trustSource: false } });
        await lane.drain();
        return { state, pulls: pulls.length, packages: db.prepare('SELECT name FROM kit_packages').all().length, contract: twgRecordsOf(db).read('contract').kind };
      };
      const refused = { state: 'refused', pulls: 0, packages: 0, contract: 'absent' };

      expect(await install({ kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null }, 'owner-a-repo-a', false), 'any other name').toEqual({ state: 'checked', pulls: 1, packages: 1, contract: 'absent' });
      for (const twg of [false, true]) {
        const beside = twg ? ', with a contract beside it' : '';
        expect(await install({ kind: 'repo', repo: 'twg/release', path: null, ref: null }, 'twg-release', twg), `a repository of that name${beside}`).toEqual(refused);
        expect(await install({ kind: 'repo', repo: 'Twg/Release', path: 'plugins/pkg-a', ref: 'main' }, 'twg-release', twg), `in other letters${beside}`).toEqual(refused);
        expect(await install({ kind: 'marketplace', repo: 'owner-a/repo-a', ref: null }, 'twg-release', twg), `a marketplace that calls itself so${beside}`).toEqual(refused);
        expect(await install({ kind: 'marketplace-plugin', repo: 'owner-a/repo-a', plugin: 'pkg-a', ref: null }, 'twg-release', twg), `one plugin of it${beside}`).toEqual(refused);
      }
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S202,OVD-S203
  it('ends refused in the word of the part that is behind: the test box, the fleet agent, or a box not applied yet', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-older-'));
    const apps: FastifyInstance[] = [];
    try {
      /** One capture against a fleet agent that answers a fetch with `answer`. */
      const capture = async (answer: (installId: string) => unknown) => {
        const db = openCoordDb(path.join(mkdtempSync(path.join(root, 'box-')), 'coord.db'));
        applySeed(db, { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] } as SeedPlan, 'actor-a', 1);
        const asked: unknown[] = [];
        const io = createIo({
          state: { agentOps: ['testbox-kit'] },
          request: async (f: { act: string; installId: string; source?: unknown }) => {
            if (f.act !== 'fetch') return { reply: { t: 'kit.acted', installId: f.installId, act: f.act, outcome: 'absent' } };
            asked.push(f.source);
            return answer(f.installId);
          },
        } as unknown as FleetClient);
        const lane = createInstallLane({ db: () => db, io: () => io, admin: () => undefined, now: () => 10_000 });
        const app = Fastify({ logger: false });
        apps.push(app);
        registerKitInstallRoutes(app, {
          gate: createAccountGate({
            enabled: true, origin: 'http://127.0.0.1:7788', sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }),
            fleetState: () => ({ ccdVerbs: [] }), stepUp: { requireRecentAssertion: () => () => false },
          }),
          db: () => db, lane: () => lane, fleetState: () => ({ ccdVerbs: [KIT_INSTALL_CAP] }), now: () => 10_000,
        });
        const res = await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'POST', url: '/api/kit/installs', payload: { source: { kind: 'twg-release', manifest: TWG_MANIFEST.id } } });
        expect(res.statusCode, res.body).toBe(200);
        await lane.drain();
        // The source carries the manifest's id, and no address, version or hash.
        expect(asked).toEqual([{ kind: 'twg-release', manifest: TWG_MANIFEST.id }]);
        const { state, refusal } = (await app.inject({ headers: { cookie: `${SESSION_COOKIE}=session-token-a` }, method: 'GET', url: '/api/kit/installs' })).json().installs[0] as { state: string; refusal: string };
        return { state, refusal, contract: twgRecordsOf(db).read('contract').kind, packages: db.prepare('SELECT name FROM kit_packages').all().length };
      };
      const ended = (refusal: string) => ({ state: 'refused', refusal, contract: 'absent', packages: 0 });

      expect(await capture(() => ({ reason: 'box-unsupported' })), 'a test box without the source').toEqual(ended('box-unsupported'));
      expect(await capture(() => { throw new AgentOpError('bad-request', 'source'); }), 'a fleet agent without it').toEqual(ended('fleet-not-ready'));
      expect(await capture((installId) => ({ reply: { t: 'kit.state', installId, state: 'ended', refusal: 'twg-box-not-applied', detail: null, check: null } })), 'a box before Apply release').toEqual(ended('twg-box-not-applied'));
      // A fault that is not the agent refusing the request keeps its own word.
      expect(await capture(() => { throw new AgentOpError('unmeasured', null); }), 'another fault').toEqual(ended('fetch-failed'));
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('the sign-in on a test box\'s release', () => {
  describeLinuxOnly('test-box')('the test box\'s terminal module (Linux only: the test box is)', () => {
  // @promise OVD-S212
  it('cannot load from a tree installed without install scripts, and loads and opens a terminal once the module is placed', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-load-'));
    try {
      const put = (file: string, text: string, mode = 0o644): void => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text, { mode }); };
      const env = { PATH: modelsEnv(root).PATH, LANG: 'C', HOME: root };
      const box = path.join(root, 'box');
      const tools = path.join(root, 'tools');
      const tree = path.join(tools, 'release', 'v1.2.3');

      // The release tree: this server compiled as a release compiles it, and node-pty as `npm ci` leaves it with install scripts off.
      const config = path.join(root, 'tsconfig.json');
      put(config, JSON.stringify({
        extends: path.resolve('tsconfig.json'),
        compilerOptions: { rootDir: path.resolve('..'), outDir: path.join(tree, 'server', 'dist'), typeRoots: [path.resolve('node_modules', '@types')], types: ['node'] },
        include: [path.resolve('src', 'kit', 'twgSession.ts'), path.resolve('..', 'shared', '*.mjs')],
      }));
      const compiled = await boundedExec(env, 90_000)(path.resolve('node_modules', '.bin', 'tsc'), ['-p', config]);
      expect(compiled.status, `${compiled.stdout}${compiled.stderr}`).toBe(0);
      for (const program of ['install-pre', 'runner', 'install-post', 'clean']) put(path.join(tree, 'deploy', 'testbox', 'bin', program), readFileSync(path.resolve('..', 'deploy', 'testbox', 'bin', program), 'utf8'), 0o755);
      put(path.join(tree, 'build.json'), '{"version":"v1.2.3"}');
      for (const f of ['server/package.json', 'server/package-lock.json', 'server/scripts/fix-node-pty-helper.mjs', 'agent/package.json']) put(path.join(tree, f), readFileSync(path.resolve('..', f), 'utf8'));
      const real = path.resolve('node_modules', 'node-pty');
      const bare = path.join(tree, 'server', 'node_modules', 'node-pty');
      put(path.join(bare, 'package.json'), readFileSync(path.join(real, 'package.json'), 'utf8'));
      cpSync(path.join(real, 'lib'), path.join(bare, 'lib'), { recursive: true });
      symlinkSync('v1.2.3', path.join(tools, 'release', 'installed'));
      for (const d of ['install', 'pristine', 'out/install', 'specs']) mkdirSync(path.join(box, d), { recursive: true });

      // A stand-in twg that asks for the device only when it is given a terminal, and the program that signs in through the release's own module.
      const twg = '#!/bin/sh\n[ -t 1 ] || exit 9\nprintf \'Visit: https://auth.atlassian.com/oauth/activate?user_code=ABCD-EFGH\\nCode: ABCD-EFGH\\n\'\n';
      const slot = path.join(root, 'slot');
      put(path.join(root, 'sign-in.mjs'), `import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const kit = ${JSON.stringify(path.join(tree, 'server', 'dist', 'server', 'src', 'kit'))};
const { makeTwgSignIn } = await import(path.join(kit, 'twgSession.js'));
const { ensureTwgSlot, twgBinaryPathOf } = await import(path.join(kit, 'twgBinary.js'));
const slot = ${JSON.stringify(slot)};
await ensureTwgSlot(slot);
const bin = twgBinaryPathOf(slot, '9.9.9');
mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
writeFileSync(bin, ${JSON.stringify(twg)}, { mode: 0o500 });
const got = await makeTwgSignIn({ slot, pin: { version: '9.9.9', sha256: ${JSON.stringify(createHash('sha256').update(twg).digest('hex'))} } }).start('owner-a');
console.log(JSON.stringify({ kind: got.kind, code: got.code, word: got.word }));
process.exit(0);
`);
      const signIn = () => boundedExec(env, 30_000)('node', [path.join(root, 'sign-in.mjs')]);

      const before = await signIn();
      expect(before.status, 'the tree as installed').not.toBe(0);
      expect(before.stderr).toMatch(/native module|pty\.node/);

      // The box's npm builds the module: here, the one this checkout's own install built.
      put(path.join(tools, 'current', 'bin', 'npm'), `#!/usr/bin/env bash
set -e
mkdir -p node_modules/node-pty/build/Release
cat '${path.join(real, 'build', 'Release', 'pty.node')}' > node_modules/node-pty/build/Release/pty.node
`, 0o755);
      const stubs = path.join(root, 'stubs');
      put(path.join(stubs, 'chown'), '#!/usr/bin/env bash\nexit 0\n', 0o755);
      put(path.join(stubs, 'id'), '#!/usr/bin/env bash\ncase " $* " in *ccrc-tb-install*) echo 4321 ;; *) exec /usr/bin/id "$@" ;; esac\n', 0o755);
      put(path.join(stubs, 'setpriv'), '#!/usr/bin/env bash\nwhile [ "$#" -gt 0 ]; do a=$1; shift; [ "$a" != -- ] || break; done\nexec "$@"\n', 0o755);
      const run = boundedExec({ ...env, PATH: `${stubs}:${env.PATH}` }, 60_000);
      const ends: string[] = [];
      const sys = {
        run: async (unit: string) => {
          for (const step of unit === 'ccrc-testbox-install.service' ? ['install-pre', 'runner', 'install-post'] : ['clean']) {
            const r = await run(path.join(tools, 'release', 'installed', 'deploy', 'testbox', 'bin', step), [path.join(box, 'specs', 'install')]);
            ends.push(`${step} ${r.status}`);
            if (r.status !== 0) return { exit: r.status, result: 'exit-code' };
          }
          return { exit: 0, result: 'success' };
        },
        stop: async () => undefined, active: async () => false, loaded: async () => true,
      };
      const svc = new TestboxService({
        settings: {
          root: box, workers: 1, runTmpdir: path.join(root, 'tmp'), toolsDir: tools, envForward: [], runUserPrefix: 'ccrc-tb-', reportMaxBytes: 1024,
          serviceUser: 'ccrc-tb-svc', runs: 1, sessionRuns: 1, logTail: 5, retentionMs: 3_600_000, registryKeepMs: 86_400_000,
        },
        rows: [], sys, probe: async () => ({ ok: true }), mirror: {}, now: () => 1_700_000_000_000, chrome: '', release: 'v1.2.3', serviceVersion: '1.2.3',
        pristine: { settings: { retryMs: [120_000], keepMs: 604_800_000 }, inputs: async () => null, node: () => '22.16.0', platform: 'linux-x64' },
        terminal: { tree, held: () => true },
        log: () => undefined,
      } as unknown as ServiceDeps);
      await svc.tick();
      await svc.idle();
      expect(existsSync(path.join(bare, 'build', 'Release', 'pty.node')), `the box places the module (${ends.join(', ')})`).toBe(true);

      const after = await signIn();
      expect(after.stderr).toBe('');
      expect(JSON.parse(after.stdout)).toEqual({ kind: 'device', code: 'ABCD-EFGH' });
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 180_000);
  });
});
