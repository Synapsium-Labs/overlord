// Kit wave 23 PR B, slice `twg-binary-policy` (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 3, 7.1
// and 7.3; plan docs/superpowers/plans/2026-12-23-kit-twg-test-box.md, slice 1). Every case is a strict expected failure until the
// slice's implementation lands. Fixture directories, a stand-in `twg` (a two-line shell script) and a fake fetch only: nothing
// here reaches a network, runs the vendor's binary or reads a secret slot. The three addresses under `teamwork-graph` were read
// from the text of the pinned binary and are only compared, never asked.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { GATEWAY_SERVICES, LAUNCH_CREDENTIAL_HEADER } from '../../shared/gateway.js';
import { TWG_MANIFEST, TWG_OPS, TWG_OP_NAMES, TWG_SERVER_ACTS, type TwgOp } from '../../shared/twgManifest.js';
import { createAccountGate } from '../src/accounts/gate.js';
import { SESSION_COOKIE, parseCookies } from '../src/auth/cookie.js';
import type { IsolationReader } from '../src/isolationFacts.js';
import type { LinkFacts } from '../src/isolationWord.js';
import { registerGatewayRoutes, type GatewayDeps } from '../src/kit/gatewayRoutes.js';
import { ensureTwgSlot, readTwgBinary, twgBinaryPathOf, twgSlotOf } from '../src/kit/twgBinary.js';
import { twgContractHolds } from '../src/kit/twgOutcome.js';
import { twgCallOf, twgExecOf } from '../src/kit/twgPolicy.js';
import { KIT_TWG_DOOR_KEYS, registerKitTwgRoutes, type KitTwgRouteDeps } from '../src/kit/twgRoutes.js';
import { twgWiringOf, type TwgWiringDeps } from '../src/kit/twgWiring.js';
import { refuseRoute } from '../src/refuse.js';

describe('the pinned release on the server', () => {
  // @promise OVD-S176
  it.fails('the door places the pinned bytes from the pinned address, and nothing else, and names why it placed nothing', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-place-'));
    const apps: FastifyInstance[] = [];
    try {
      const measured = 'https://teamwork-graph.atlassian.com/cli/twg-linux-x64-v1.5.0';
      const elsewhere = 'https://elsewhere.example.invalid/cli/twg-linux-x64-v1.5.0';
      const bytes = "#!/bin/sh\necho '{}'\n";
      const fixture = {
        version: '9.9.9', platform: 'linux-x64', sha256: createHash('sha256').update(bytes).digest('hex'),
        addresses: {
          binary: 'https://release.example.invalid/cli/twg-linux-x64-v9.9.9',
          checksums: 'https://release.example.invalid/cli/SHA256SUMS-v9.9.9',
          policy: 'https://release.example.invalid/cli/manifest.json',
        },
      };
      /** The door over the real composition. Sessions run on this server's own host (`local`), which does not refuse the placement. */
      const rig = (o: { serve: () => Response; release?: typeof fixture; dark?: boolean; steppedUp?: boolean }) => {
        const dir = mkdtempSync(path.join(root, 'box-'));
        const asked: string[] = [];
        const w = twgWiringOf({
          ccrcDir: dir, mode: 'local', isolation: () => undefined, fleetState: () => undefined, now: () => 1,
          platform: () => ({ platform: 'linux', arch: 'x64' }),
          // As the real fetch does: a redirect is followed, so its address is asked too, unless the caller says otherwise.
          fetch: async (at: unknown, init?: { redirect?: string }) => {
            asked.push(String(at));
            const res = o.serve();
            const to = res.headers.get('location');
            if (to === null || init?.redirect === 'manual') return res;
            if (init?.redirect === 'error') throw new TypeError('fetch failed');
            asked.push(to);
            return new Response('what the other origin serves');
          },
          ...(o.release === undefined ? {} : { release: o.release }),
        } as unknown as TwgWiringDeps);
        const gate = createAccountGate({
          enabled: o.dark !== true, origin: 'http://127.0.0.1:7788',
          sessionAuth: (req) => (parseCookies(req.headers.cookie).get(SESSION_COOKIE) === undefined
            ? { allow: false, verdict: 'no-session', reason: 'refused', device: null }
            : { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }),
          fleetState: () => ({ ccdVerbs: [] }),
          stepUp: { requireRecentAssertion: () => (_req, reply) => {
            if (o.steppedUp !== false) return false;
            void refuseRoute(reply, 'step-up-required');
            return true;
          } },
        });
        const app = Fastify({ logger: false });
        apps.push(app);
        registerKitTwgRoutes(app, {
          gate, signIn: () => w.signIn, runner: () => w.runner, slot: w.slot, host: w.host, staging: w.staging, platform: w.platform,
          place: (w as unknown as { place?: () => Promise<unknown> }).place,
        } as unknown as KitTwgRouteDeps);
        const press = async (c: { cookie?: string; payload?: object } = {}) => {
          const res = await app.inject({
            method: 'POST', url: '/api/kit/twg/binary', headers: { cookie: c.cookie ?? `${SESSION_COOKIE}=session-token-a` },
            ...(c.payload === undefined ? {} : { payload: c.payload }),
          });
          return { status: res.statusCode, ...(res.json() as { ok?: boolean; error?: string; detail?: string; binary?: string }) };
        };
        const version = o.release === undefined ? TWG_MANIFEST.release.version : o.release.version;
        const bin = twgBinaryPathOf(twgSlotOf(dir), version);
        /** Everything standing in the version's own directory, a part file included. */
        const standing = () => (existsSync(path.dirname(bin)) ? readdirSync(path.dirname(bin)) : []);
        return { asked, press, bin, standing };
      };

      // Bytes that are not the pin's, from the address this release really pins.
      const other = rig({ serve: () => new Response('not the pinned build') });
      expect(await other.press(), 'other bytes').toMatchObject({ status: 409, error: 'twg-release-mismatch', detail: 'sha256' });
      expect(other.asked, 'the measured release address is asked, once').toEqual([measured]);
      expect(other.standing(), 'nothing is left where the binary goes').toEqual([]);

      const away = rig({ serve: () => new Response(null, { status: 302, headers: { location: elsewhere } }) });
      expect(await away.press(), 'a redirect to another origin').toMatchObject({ status: 502, error: 'twg-unreadable', detail: 'redirect-off-origin' });
      expect(away.asked, 'the other origin is never asked').toEqual([measured]);
      expect(away.standing()).toEqual([]);

      const good = rig({ serve: () => new Response(bytes), release: fixture });
      expect(await good.press({ payload: { url: elsewhere, address: elsewhere } }), 'the pinned bytes').toMatchObject({ status: 200, ok: true, binary: 'placed' });
      expect(good.asked, 'no address is taken from the request').toEqual([fixture.addresses.binary]);
      expect(readFileSync(good.bin, 'utf8')).toBe(bytes);
      expect(statSync(good.bin).mode & 0o777).toBe(0o500);
      expect(good.standing()).toEqual([path.basename(good.bin)]);

      // The door's gate: nothing is fetched for a caller it refuses.
      const unproven = rig({ serve: () => new Response(bytes), release: fixture, steppedUp: false });
      expect(await unproven.press()).toMatchObject({ error: 'step-up-required' });
      expect(await unproven.press({ cookie: 'other=1' })).toMatchObject({ error: 'unauthenticated' });
      const dark = rig({ serve: () => new Response(bytes), release: fixture, dark: true });
      expect(await dark.press()).toMatchObject({ error: 'auth-off' });
      expect([...unproven.asked, ...dark.asked, ...unproven.standing(), ...dark.standing()]).toEqual([]);

      expect(KIT_TWG_DOOR_KEYS as readonly string[]).toContain('POST /api/kit/twg/binary');
      expect(TWG_MANIFEST.release).toMatchObject({ addresses: {
        binary: measured, checksums: 'https://teamwork-graph.atlassian.com/cli/SHA256SUMS-v1.5.0',
        policy: 'https://teamwork-graph.atlassian.com/cli/manifest.json',
      } });
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  // @promise OVD-S177
  it.fails('a placement makes the runner check the file again, and a check that began before it is never kept', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-forget-'));
    try {
      const pinned = "#!/bin/sh\necho '{}'\n";
      const changed = "#!/bin/sh\necho '{\"changed\":true}'\n";
      const release = {
        version: '9.9.9', platform: 'linux-x64', sha256: createHash('sha256').update(pinned).digest('hex'),
        addresses: {
          binary: 'https://release.example.invalid/cli/twg-linux-x64-v9.9.9',
          checksums: 'https://release.example.invalid/cli/SHA256SUMS-v9.9.9',
          policy: 'https://release.example.invalid/cli/manifest.json',
        },
      };
      const box = async () => {
        const dir = mkdtempSync(path.join(root, 'box-'));
        const slot = twgSlotOf(dir);
        const bin = twgBinaryPathOf(slot, release.version);
        expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
        mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
        const put = (text: string): void => { writeFileSync(`${bin}.new`, text, { mode: 0o700 }); renameSync(`${bin}.new`, bin); };
        put(pinned);
        const state: { checks: number; hold: Promise<void> | null; fetches: number; wire: Promise<void> | null } = { checks: 0, hold: null, fetches: 0, wire: null };
        const w = twgWiringOf({
          ccrcDir: dir, mode: 'remote', isolation: () => undefined, fleetState: () => undefined, now: () => 1,
          platform: () => ({ platform: 'linux', arch: 'x64' }), release,
          // A download that can be held open.
          fetch: async () => {
            state.fetches += 1;
            if (state.wire !== null) await state.wire;
            return new Response(pinned);
          },
          // The real check, whose answer can be held back: a check that is still under way when a placement ends.
          readBinary: async (at: string, pin: { version: string; sha256: string }) => {
            const read = await readTwgBinary(at, pin);
            state.checks += 1;
            if (state.hold !== null) await state.hold;
            return read;
          },
        } as unknown as TwgWiringDeps);
        const place = async () => (w as unknown as { place?: () => Promise<{ kind: string }> }).place?.();
        return { put, state, place, run: () => w.runner.run({ kind: 'act', act: 'refresh' }) };
      };

      // On a runner with no `release` seam the pin is the real one, so this first answer already says which binary it reads.
      const known = await box();
      expect(await known.run(), 'the stand-in is the pinned build here').toMatchObject({ kind: 'ran', run: { exit: 0 } });
      expect(await known.run()).toMatchObject({ kind: 'ran' });
      expect(known.state.checks, 'a check that passed is kept, not repeated for each run').toBe(1);
      expect(await known.place()).toMatchObject({ kind: 'placed' });
      known.put(changed);
      expect(await known.run(), 'after a placement the next run checks the file again').toEqual({ kind: 'binary', state: { kind: 'mismatch' } });

      const slow = await box();
      let letGo: () => void = () => undefined;
      slow.state.hold = new Promise<void>((done) => { letGo = done; });
      const older = slow.run();
      for (let i = 0; i < 400 && slow.state.checks === 0; i += 1) await new Promise((done) => setTimeout(done, 25));
      expect(slow.state.checks, 'the older check is under way').toBe(1);
      slow.state.hold = null;
      expect(await slow.place()).toMatchObject({ kind: 'placed' });
      slow.put(changed);
      letGo();
      await older;
      expect(await slow.run(), 'the older check is answered to its own caller and not kept').toEqual({ kind: 'binary', state: { kind: 'mismatch' } });

      // A check that starts and ends while the download is still open began before the placement ended, so it is not kept either.
      const during = await box();
      let deliver: () => void = () => undefined;
      during.state.wire = new Promise<void>((done) => { deliver = done; });
      const placing = during.place();
      for (let i = 0; i < 400 && during.state.fetches === 0; i += 1) await new Promise((done) => setTimeout(done, 25));
      expect(during.state.fetches, 'the download is under way').toBe(1);
      const before = during.state.checks;
      expect(await during.run(), 'a run during the download').toMatchObject({ kind: 'ran' });
      expect(during.state.checks - before, 'it checked the file itself').toBe(1);
      deliver();
      expect(await placing).toMatchObject({ kind: 'placed' });
      during.put(changed);
      expect(await during.run(), 'a check made during the download is not kept past the placement').toEqual({ kind: 'binary', state: { kind: 'mismatch' } });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('the update policy the server reads', () => {
  // @promise OVD-S178
  it.fails('one read a day while the binary is placed, an hour after a failed one, and one notice for each new minimum', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-policy-'));
    try {
      const minute = 60_000;
      const hour = 60 * minute;
      const day = 24 * hour;
      const step = 10 * 60_000;
      const pinned = "#!/bin/sh\necho '{}'\n";
      const release = {
        version: '9.9.9', platform: 'linux-x64', sha256: createHash('sha256').update(pinned).digest('hex'),
        addresses: {
          binary: 'https://release.example.invalid/cli/twg-linux-x64-v9.9.9',
          checksums: 'https://release.example.invalid/cli/SHA256SUMS-v9.9.9',
          policy: 'https://release.example.invalid/cli/manifest.json',
        },
      };
      const slot = twgSlotOf(root);
      const bin = twgBinaryPathOf(slot, release.version);
      expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
      mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
      writeFileSync(bin, pinned, { mode: 0o700 });

      let now = 1_764_633_600_000;
      let asked: string[] = [];
      let serve = (): Response => new Response('');
      const asks = (mode: string, minimumVersion: string) => (): Response => Response.json({ version: '9.9.20', updatePolicy: { mode, minimumVersion } });
      const kept = new Map<string, string>();
      // Every call, a repeated one included: the real funnel does not hold a repeat back, so raising it once is the caller's work.
      const notices: { key: string; text: string }[] = [];
      /** The composition over one store and one notice funnel: made again, it is the server after a restart. */
      const made = () => {
        const w = twgWiringOf({
          ccrcDir: root, mode: 'remote', isolation: () => undefined, fleetState: () => undefined, now: () => now,
          platform: () => ({ platform: 'linux', arch: 'x64' }), release,
          // As the real fetch does: a redirect is followed, so its address is asked too, unless the caller says otherwise.
          fetch: async (at: unknown, init?: { redirect?: string }) => {
            asked.push(String(at));
            const res = serve();
            const to = res.headers.get('location');
            if (to === null || init?.redirect === 'manual') return res;
            if (init?.redirect === 'error') throw new TypeError('fetch failed');
            asked.push(to);
            return Response.json({ updatePolicy: { mode: 'warn', minimumVersion: '9.9.40' } });
          },
          records: {
            read: (kind: string) => { const v = kept.get(kind); return v === undefined ? { kind: 'absent' } : { kind: 'read', value: JSON.parse(v) as unknown }; },
            write: (kind: string, value: unknown) => { kept.set(kind, JSON.stringify(value)); },
          },
          notice: (n: { dedupeKey: string; title: string; body: string }) => { notices.push({ key: n.dedupeKey, text: `${n.title} ${n.body}` }); },
        } as unknown as TwgWiringDeps);
        return { view: w.view, tick: async () => (w as unknown as { policyTick?: () => Promise<void> }).policyTick?.() };
      };
      let server = made();
      const pass = async (ms: number): Promise<void> => { for (const end = now + ms; now < end; now += step) await server.tick(); };

      serve = asks('warn', '9.9.10');
      await pass(day);
      expect(asked, 'a day of ticks reads the pinned address once').toEqual([release.addresses.policy]);
      expect(await server.view()).toMatchObject({ policy: 'warn', minimum: '9.9.10' });
      expect(notices.map((n) => n.text)).toEqual([expect.stringContaining('9.9.10')]);

      await pass(hour);
      expect(asked, 'the next day reads once more').toHaveLength(2);
      expect(notices, 'the same minimum, read again, gives no second notice').toHaveLength(1);
      server = made();
      await pass(day - hour);
      expect(asked, 'a restart does not read again within the day').toHaveLength(2);
      await pass(day);
      expect(asked, 'the restarted server reads the same minimum on its next day').toHaveLength(3);
      expect(notices, 'and gives no second notice for it').toHaveLength(1);

      serve = asks('warn', '9.9.11');
      await pass(day);
      expect(asked).toHaveLength(4);
      expect(notices.map((n) => n.text), 'a new minimum gives one more').toEqual([expect.stringContaining('9.9.10'), expect.stringContaining('9.9.11')]);
      expect(new Set(notices.map((n) => n.key)).size, 'each minimum has a key of its own').toBe(2);

      // Nothing to tell: the pin already meets the minimum, or no policy is in force.
      for (const [mode, minimum] of [['warn', '9.9.9'], ['block', '9.9.8'], ['none', '9.9.30']] as const) {
        serve = asks(mode, minimum);
        asked = [];
        await pass(day);
        expect(asked, `${mode} ${minimum}`).toHaveLength(1);
        expect(await server.view(), `${mode} ${minimum}`).toMatchObject({ policy: 'clear' });
        expect(notices, `${mode} ${minimum} gives no notice`).toHaveLength(2);
      }

      asked = [];
      serve = () => new Response('unavailable', { status: 503 });
      now += day;
      let failed = now;
      await pass(hour);
      expect(asked, 'a failed read is not tried again within the hour').toHaveLength(1);
      expect(await server.view(), 'a read that failed is not measured').toMatchObject({ policy: 'unmeasured' });
      now = failed + hour - minute;
      await server.tick();
      expect(asked, 'nor in its last minute').toHaveLength(1);
      serve = () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.example.invalid/cli/manifest.json' } });
      now = failed + hour + minute;
      await server.tick();
      expect(asked, 'it is tried again as the hour ends, and another origin is never followed').toEqual([release.addresses.policy, release.addresses.policy]);
      expect(await server.view()).toMatchObject({ policy: 'unmeasured' });
      failed = now;
      serve = asks('warn', '9.9.11');
      now = failed + hour + minute;
      await server.tick();
      expect(asked).toHaveLength(3);
      expect(await server.view()).toMatchObject({ policy: 'warn', minimum: '9.9.11' });
      expect(notices, 'a failed read raises none, and the minimum known before it is not new after it').toHaveLength(2);

      rmSync(bin);
      asked = [];
      serve = asks('warn', '9.9.12');
      await pass(2 * day);
      expect(asked, 'with no binary placed nothing is read').toEqual([]);
      expect(notices).toHaveLength(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // @promise OVD-S179
  it.fails('a live call is refused while the policy refuses the pin, and runs again once the policy cannot be read', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-refuses-'));
    const app = Fastify({ logger: false });
    try {
      const pinned = "#!/bin/sh\necho '{}'\n";
      const release = {
        version: '9.9.9', platform: 'linux-x64', sha256: createHash('sha256').update(pinned).digest('hex'),
        addresses: {
          binary: 'https://release.example.invalid/cli/twg-linux-x64-v9.9.9',
          checksums: 'https://release.example.invalid/cli/SHA256SUMS-v9.9.9',
          policy: 'https://release.example.invalid/cli/manifest.json',
        },
      };
      const slot = twgSlotOf(root);
      const bin = twgBinaryPathOf(slot, release.version);
      expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
      mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
      writeFileSync(bin, pinned, { mode: 0o700 });

      let now = 1_764_633_600_000;
      let serve = (): Response => new Response('');
      const ready = (locality: 'local' | 'not-local'): LinkFacts => ({
        link: 'ready', report: 'absent', peer: { locality, uid: 'unmeasured' }, serverDigests: { machine: 'unmeasured', boot: 'unmeasured' }, readySerial: 1,
      });
      let link: LinkFacts = ready('not-local');
      const kept = new Map<string, string>();
      const w = twgWiringOf({
        ccrcDir: root, mode: 'remote', isolation: () => ({ linkOf: () => link }) as unknown as IsolationReader, fleetState: () => ({}),
        now: () => now, platform: () => ({ platform: 'linux', arch: 'x64' }), release, fetch: async () => serve(), notice: () => undefined,
        records: {
          read: (kind: string) => { const v = kept.get(kind); return v === undefined ? { kind: 'absent' } : { kind: 'read', value: JSON.parse(v) as unknown }; },
          write: (kind: string, value: unknown) => { kept.set(kind, JSON.stringify(value)); },
        },
      } as unknown as TwgWiringDeps);
      const arm = w as unknown as { callFacts?: () => unknown; runDigest?: string; policyTick?: () => Promise<void> };
      const passed = JSON.stringify({ v: 1, manifest: TWG_MANIFEST.id, runDigest: arm.runDigest, verdict: 'passed', at: 1 });
      const unpassed = JSON.stringify({ v: 1, manifest: TWG_MANIFEST.id, runDigest: arm.runDigest, verdict: 'failed', at: 1 });
      kept.set('staging', passed);

      const credential = 'fixture-launch-cred-QzX7Wv3Kp9Lm';
      const kit = `ccrc=builtin,${GATEWAY_SERVICES.twg.package}=builtin`;
      let entries = kit;
      let lane: 'live' | 'shadow' = 'live';
      const ran: unknown[] = [];
      const doors = registerGatewayRoutes(app, {
        mailToken: () => 'fixture-box-token-0000', attribute: async () => ({ ok: true }), registryDir: '/fixture-home/.cc-sessions',
        io: { readFileMeasured: async () => ({ ok: true, content: `v=1 digest=${createHash('sha256').update(credential).digest('hex')} at=1764633600 entries=${entries}\n` }) },
        lane: () => 'live', now: () => now,
        linear: async () => ({ status: 200, payload: { ok: true }, headers: {} }),
        cli: {
          lane: () => lane, mask: (text: string) => text, facts: arm.callFacts,
          runner: () => ({ run: async (x: unknown) => {
            ran.push(x);
            return { kind: 'ran', mask: { paths: [] }, run: { act: 'op', exit: 0, stdout: '{"ok":true,"data":[]}', stderr: '', timedOut: false, tooLarge: false } };
          } }),
        },
      } as unknown as GatewayDeps);
      const call = async (o: { presents?: string; argv?: string[] } = {}) => {
        const res = await app.inject({
          method: 'POST', url: '/api/gateway/call',
          headers: { 'x-ccrc-mail-token': 'fixture-box-token-0000', [LAUNCH_CREDENTIAL_HEADER]: o.presents ?? credential },
          payload: { byId: 'hand-0123456789ab', service: 'twg', tool: 'twg', input: { argv: o.argv ?? ['jira', 'project', 'list'] } },
        });
        const { error, would } = res.json() as { error?: string; would?: string };
        return { status: res.statusCode, error, would };
      };

      serve = () => Response.json({ updatePolicy: { mode: 'block', minimumVersion: '9.9.10' } });
      await arm.policyTick?.();
      expect(await call(), 'the policy refuses the pin').toEqual({ status: 409, error: 'twg-upgrade-required' });
      expect(await call(), 'each call').toEqual({ status: 409, error: 'twg-upgrade-required' });

      // With all three standing at once, the launch, the kit and the role still answer before any of them.
      link = ready('local');
      kept.set('staging', unpassed);
      expect(await call({ presents: 'another-launch-cred-QzX7Wv3Kp9Lm' }), 'the launch').toMatchObject({ error: 'launch-credential-mismatch' });
      entries = 'ccrc=builtin';
      expect(await call(), 'the kit').toMatchObject({ error: 'kit-lacks-service' });
      entries = kit;
      expect(await call({ argv: ['jira', 'workitem', 'comment', 'add', 'ZZQ-1', '--body=x'] }), 'the role').toMatchObject({ error: 'hand-write-refused' });
      // Then the host, the staging pass and the policy, in that order. Shadow records the word Live answers.
      for (const [word, locality, staging] of [
        ['twg-sessions-here', 'local', unpassed], ['twg-staging-unpassed', 'not-local', unpassed], ['twg-upgrade-required', 'not-local', passed],
      ] as const) {
        link = ready(locality);
        kept.set('staging', staging);
        lane = 'live';
        expect(await call(), word).toEqual({ status: 409, error: word });
        lane = 'shadow';
        expect(await call(), `${word}, in Shadow`).toEqual({ status: 409, error: 'gateway-shadow', would: word });
        expect(doors.cliRing.view().last[0], `${word}, as recorded`).toMatchObject({ lane: 'shadow', outcome: word });
      }
      lane = 'live';
      expect(ran, 'nothing ran').toEqual([]);

      now += 25 * 60 * 60_000;
      serve = () => new Response('not a policy');
      await arm.policyTick?.();
      expect(await call(), 'an unreadable policy refuses no call').toEqual({ status: 200, error: undefined });
      lane = 'shadow';
      expect(await call(), 'nor would it in Live').toEqual({ status: 409, error: 'gateway-shadow', would: 'pass' });
      lane = 'live';

      now += 25 * 60 * 60_000;
      serve = () => Response.json({ updatePolicy: { mode: 'warn', minimumVersion: '9.9.10' } });
      await arm.policyTick?.();
      expect(await call(), 'a warning refuses no call').toEqual({ status: 200, error: undefined });
      expect(ran).toHaveLength(2);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('what each live call is checked for when it runs', () => {
  // @promise OVD-S180
  it.fails('a live call is refused once sessions run on the server\'s host, and not for a host that is unmeasured', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-host-'));
    const app = Fastify({ logger: false });
    try {
      const ready = (locality: 'local' | 'not-local' | 'unmeasured'): LinkFacts => ({
        link: 'ready', report: 'absent', peer: { locality, uid: 'unmeasured' }, serverDigests: { machine: 'unmeasured', boot: 'unmeasured' }, readySerial: 1,
      });
      let link: LinkFacts = ready('not-local');
      const kept = new Map<string, unknown>();
      const w = twgWiringOf({
        ccrcDir: root, mode: 'remote', isolation: () => ({ linkOf: () => link }) as unknown as IsolationReader, fleetState: () => ({}),
        now: () => 1, platform: () => ({ platform: 'linux', arch: 'x64' }), notice: () => undefined,
        records: {
          read: (kind: string) => (kept.has(kind) ? { kind: 'read', value: kept.get(kind) } : { kind: 'absent' }),
          write: (kind: string, value: unknown) => { kept.set(kind, value); },
        },
      } as unknown as TwgWiringDeps);
      const arm = w as unknown as { callFacts?: () => unknown; runDigest?: string };
      kept.set('staging', { v: 1, manifest: TWG_MANIFEST.id, runDigest: arm.runDigest, verdict: 'passed', at: 1 });

      const credential = 'fixture-launch-cred-QzX7Wv3Kp9Lm';
      const record = `v=1 digest=${createHash('sha256').update(credential).digest('hex')} at=1764633600 entries=ccrc=builtin,${GATEWAY_SERVICES.twg.package}=builtin\n`;
      const ran: unknown[] = [];
      registerGatewayRoutes(app, {
        mailToken: () => 'fixture-box-token-0000', attribute: async () => ({ ok: true }), registryDir: '/fixture-home/.cc-sessions',
        io: { readFileMeasured: async () => ({ ok: true, content: record }) }, lane: () => 'live', now: () => 1,
        linear: async () => ({ status: 200, payload: { ok: true }, headers: {} }),
        cli: {
          lane: () => 'live', mask: (text: string) => text, facts: arm.callFacts,
          runner: () => ({ run: async (x: unknown) => {
            ran.push(x);
            return { kind: 'ran', mask: { paths: [] }, run: { act: 'op', exit: 0, stdout: '{"ok":true,"data":[]}', stderr: '', timedOut: false, tooLarge: false } };
          } }),
        },
      } as unknown as GatewayDeps);
      const call = async (argv: string[]) => {
        const res = await app.inject({
          method: 'POST', url: '/api/gateway/call',
          headers: { 'x-ccrc-mail-token': 'fixture-box-token-0000', [LAUNCH_CREDENTIAL_HEADER]: credential },
          payload: { byId: 'hand-0123456789ab', service: 'twg', tool: 'twg', input: { argv } },
        });
        return { status: res.statusCode, error: (res.json() as { error?: string }).error };
      };
      const read = ['jira', 'project', 'list'];

      expect(await call(read), 'sessions run elsewhere').toEqual({ status: 200, error: undefined });
      link = ready('local');
      expect(await call(read), 'sessions run on this host').toEqual({ status: 409, error: 'twg-sessions-here' });
      expect(await call(['jira', 'workitem', 'comment', 'add', 'ZZQ-1', '--body=x']), 'the role grant answers before it').toMatchObject({ error: 'hand-write-refused' });
      expect(ran, 'only the first call ran').toHaveLength(1);
      link = ready('unmeasured');
      expect(await call(read), 'a host that is unmeasured').toEqual({ status: 200, error: undefined });
      link = { link: 'down' };
      expect(await call(read), 'a link that is down').toEqual({ status: 200, error: undefined });
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  // @promise OVD-S181
  it.fails('a live call runs only under a pass for this manifest id and these run rules', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-staging-'));
    const app = Fastify({ logger: false });
    try {
      const link: LinkFacts = {
        link: 'ready', report: 'absent', peer: { locality: 'not-local', uid: 'unmeasured' },
        serverDigests: { machine: 'unmeasured', boot: 'unmeasured' }, readySerial: 1,
      };
      let staging: unknown = { kind: 'absent' };
      const w = twgWiringOf({
        ccrcDir: root, mode: 'remote', isolation: () => ({ linkOf: () => link }) as unknown as IsolationReader, fleetState: () => ({}),
        now: () => 1, platform: () => ({ platform: 'linux', arch: 'x64' }), notice: () => undefined,
        records: { read: (kind: string) => (kind === 'staging' ? staging : { kind: 'absent' }), write: () => undefined },
      } as unknown as TwgWiringDeps);
      const arm = w as unknown as { callFacts?: () => unknown; runDigest?: string };

      const credential = 'fixture-launch-cred-QzX7Wv3Kp9Lm';
      const record = `v=1 digest=${createHash('sha256').update(credential).digest('hex')} at=1764633600 entries=ccrc=builtin,${GATEWAY_SERVICES.twg.package}=builtin\n`;
      const ran: unknown[] = [];
      registerGatewayRoutes(app, {
        mailToken: () => 'fixture-box-token-0000', attribute: async () => ({ ok: true }), registryDir: '/fixture-home/.cc-sessions',
        io: { readFileMeasured: async () => ({ ok: true, content: record }) }, lane: () => 'live', now: () => 1,
        linear: async () => ({ status: 200, payload: { ok: true }, headers: {} }),
        cli: {
          lane: () => 'live', mask: (text: string) => text, facts: arm.callFacts,
          runner: () => ({ run: async (x: unknown) => {
            ran.push(x);
            return { kind: 'ran', mask: { paths: [] }, run: { act: 'op', exit: 0, stdout: '{"ok":true,"data":[]}', stderr: '', timedOut: false, tooLarge: false } };
          } }),
        },
      } as unknown as GatewayDeps);
      const call = async () => {
        const res = await app.inject({
          method: 'POST', url: '/api/gateway/call',
          headers: { 'x-ccrc-mail-token': 'fixture-box-token-0000', [LAUNCH_CREDENTIAL_HEADER]: credential },
          payload: { byId: 'hand-0123456789ab', service: 'twg', tool: 'twg', input: { argv: ['jira', 'project', 'list'] } },
        });
        return { status: res.statusCode, error: (res.json() as { error?: string }).error };
      };

      // The sign-in door over the same composition, for a signed-in caller who has stepped up. The sign-in itself is a stand-in.
      const started: string[] = [];
      registerKitTwgRoutes(app, {
        gate: () => ({ pass: true, sessionIdHash: 'session-a' }), host: w.host, platform: w.platform, slot: w.slot, runner: () => w.runner,
        staging: w.staging, runDigest: arm.runDigest,
        signIn: () => ({ start: async (owner: string) => {
          started.push(owner);
          return { kind: 'device', url: 'https://login.example.invalid/device', code: 'ABCD-1234', expiresAt: 99 };
        } }),
      } as unknown as KitTwgRouteDeps);
      const signIn = async () => {
        const res = await app.inject({ method: 'POST', url: '/api/kit/twg/sign-in' });
        return { status: res.statusCode, error: (res.json() as { error?: string }).error };
      };

      const pass = { v: 1, manifest: TWG_MANIFEST.id, runDigest: arm.runDigest, verdict: 'passed', at: 1 };
      const { runDigest: _dropped, ...undigested } = pass;
      const refused = [
        ['a pass for another manifest id', { kind: 'read', value: { ...pass, manifest: 'twg-manifest-1' } }],
        ['a pass for another run digest', { kind: 'read', value: { ...pass, runDigest: 'f'.repeat(64) } }],
        ['a pass that names no run digest', { kind: 'read', value: undigested }],
        ['a run that failed', { kind: 'read', value: { ...pass, verdict: 'failed' } }],
        ['no staging record', { kind: 'absent' }],
        ['a record that cannot be read', { kind: 'unmeasured', detail: 'the record does not parse' }],
      ] as const;
      for (const [what, held] of refused) {
        staging = held;
        expect(await call(), what).toEqual({ status: 409, error: 'twg-staging-unpassed' });
        expect(await signIn(), `${what}, at the sign-in door`).toEqual({ status: 409, error: 'twg-staging-unpassed' });
        expect(await w.arm(), `${what}, when Live is asked for`).toMatchObject({ kind: 'refused', causes: expect.arrayContaining(['twg-staging-unpassed']) as unknown });
      }
      expect({ ran, started }, 'nothing ran and no sign-in started').toEqual({ ran: [], started: [] });

      staging = { kind: 'read', value: pass };
      expect(await call(), 'a pass for this manifest id and run digest').toEqual({ status: 200, error: undefined });
      expect(await signIn(), 'the sign-in door under that pass').toEqual({ status: 200, error: undefined });
      expect(await w.arm(), 'Live is not refused for staging under that pass').not.toMatchObject({ causes: expect.arrayContaining(['twg-staging-unpassed']) as unknown });
      expect({ ran: ran.length, started: started.length }).toEqual({ ran: 1, started: 1 });
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('what a staging pass and a recorded contract are held to', () => {
  // @promise OVD-S182
  it.fails('a change to how any command is run gives another digest, and the pass held under the first stops counting', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-digest-'));
    try {
      type Exec = typeof twgExecOf;
      let staging: unknown = { kind: 'absent' };
      /** A server of its own directory, whose commands are built by `exec` (the live builder when none is given). */
      const server = (exec?: Exec) => {
        const w = twgWiringOf({
          ccrcDir: mkdtempSync(path.join(root, 'box-')), mode: 'remote', isolation: () => undefined, fleetState: () => undefined, now: () => 1,
          platform: () => ({ platform: 'linux', arch: 'x64' }),
          records: { read: (kind: string) => (kind === 'staging' ? staging : { kind: 'absent' }), write: () => undefined },
          ...(exec === undefined ? {} : { exec }),
        } as unknown as TwgWiringDeps);
        const counts = async (): Promise<boolean> => {
          const v = await w.arm();
          return v.kind === 'ok' || !v.causes.includes('twg-staging-unpassed');
        };
        return { counts, digest: (w as unknown as { runDigest?: string }).runDigest };
      };
      const live = server();
      staging = { kind: 'read', value: { v: 1, manifest: TWG_MANIFEST.id, runDigest: live.digest, verdict: 'passed', at: 1 } };
      expect(live.digest ?? 'no digest', 'the live rules have a digest').toMatch(/^[0-9a-f]{64}$/);
      expect(await live.counts(), 'a pass under the live rules counts').toBe(true);
      const again = server();
      expect(again.digest, 'the digest names no path of this server').toBe(live.digest);
      expect(await again.counts()).toBe(true);

      const tracked = server((binary, env, dir, argv) => twgExecOf(binary, { ...env, DO_NOT_TRACK: '0' }, dir, argv));
      expect(tracked.digest, 'one variable has another value').not.toBe(live.digest);
      expect(await tracked.counts()).toBe(false);
      const inherits = server((binary, env, dir, argv) => {
        const x = twgExecOf(binary, env, dir, argv);
        return { ...x, argv: x.argv.filter((word) => word !== '-i') };
      });
      expect(inherits.digest, '-i is dropped').not.toBe(live.digest);
      expect(await inherits.counts()).toBe(false);
      const elsewhere = server((binary, env, dir, argv) => {
        const x = twgExecOf(binary, env, dir, argv);
        return { ...x, argv: x.argv.filter((word, i) => word !== '-C' && x.argv[i - 1] !== '-C') };
      });
      expect(elsewhere.digest, '-C and its directory are dropped').not.toBe(live.digest);
      expect(await elsewhere.counts()).toBe(false);
      const program = server((binary, env, dir, argv) => ({ ...twgExecOf(binary, env, dir, argv), file: '/opt/other/env' }) as unknown as ReturnType<Exec>);
      expect(program.digest, 'another program starts the command').not.toBe(live.digest);
      expect(await program.counts()).toBe(false);

      // Every operation and every server act is in the digest: one more word on that command alone moves it.
      const paths: string[] = [...TWG_OP_NAMES.map((name) => (TWG_OPS[name] as TwgOp).path.join(' ')), ...Object.values(TWG_SERVER_ACTS).map((act) => act.join(' '))];
      const commandOf = (argv: readonly string[]): string | undefined =>
        paths.filter((p) => `${argv.join(' ')} `.startsWith(`${p} `)).sort((a, b) => b.length - a.length).at(0);
      expect(paths.length, 'operations and server acts').toBeGreaterThan(TWG_OP_NAMES.length);
      for (const one of paths) {
        const changed = server((binary, env, dir, argv) => twgExecOf(binary, env, dir, commandOf(argv) === one ? [...argv, '--changed'] : argv));
        expect(changed.digest, one).toMatch(/^[0-9a-f]{64}$/);
        expect(changed.digest, one).not.toBe(live.digest);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // @promise OVD-S183
  it.fails('a recorded contract counts only for the pinned version, SHA-256 and manifest id', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-contract-'));
    try {
      const leaves = Object.fromEntries(TWG_OP_NAMES.map((name) => {
        const inputs = (TWG_OPS[name] as TwgOp).inputs;
        return [(TWG_OPS[name] as TwgOp).path.join(' '), {
          options: inputs.flatMap((i) => (i.flag === null ? [] : [i.flag])), positionals: inputs.filter((i) => i.flag === null).length,
        }];
      }));
      const contract = { v: 1, manifest: TWG_MANIFEST.id, version: TWG_MANIFEST.release.version, sha256: TWG_MANIFEST.release.sha256, leaves };
      const { sha256: _sha, ...unhashed } = contract;
      const { manifest: _manifest, ...unnamed } = contract;
      const others = [
        ['another version', { ...contract, version: '1.5.1' }],
        ['another SHA-256', { ...contract, sha256: '0'.repeat(64) }],
        ['another manifest id', { ...contract, manifest: 'twg-manifest-1' }],
        ['no SHA-256', unhashed],
        ['no manifest id', unnamed],
      ] as const;
      expect(twgContractHolds(contract, TWG_OPS), 'the pinned release\'s own contract').toEqual({ holds: true });
      for (const [what, held] of others) expect(twgContractHolds(held, TWG_OPS), what).not.toEqual({ holds: true });

      let recorded: unknown = contract;
      const w = twgWiringOf({
        ccrcDir: root, mode: 'remote', isolation: () => undefined, fleetState: () => undefined, now: () => 1,
        platform: () => ({ platform: 'linux', arch: 'x64' }),
        records: { read: (kind: string) => (kind === 'contract' ? { kind: 'read', value: recorded } : { kind: 'absent' }), write: () => undefined },
      } as unknown as TwgWiringDeps);
      const contractCauses = async (): Promise<string[]> => {
        const v = await w.arm();
        return v.kind === 'ok' ? [] : v.causes.filter((c) => c.startsWith('twg-contract-'));
      };
      expect(await contractCauses(), 'Live is not refused for the contract').toEqual([]);
      for (const [what, held] of others) {
        recorded = held;
        expect(await contractCauses(), what).toHaveLength(1);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('the page token a session may send', () => {
  // @promise OVD-S184
  it.fails('a page token that begins with a web or file scheme is refused in any letter case, and an ordinary one passes', async () => {
    const app = Fastify({ logger: false });
    try {
      const credential = 'fixture-launch-cred-QzX7Wv3Kp9Lm';
      const record = `v=1 digest=${createHash('sha256').update(credential).digest('hex')} at=1764633600 entries=ccrc=builtin,${GATEWAY_SERVICES.twg.package}=builtin\n`;
      const ran: unknown[] = [];
      registerGatewayRoutes(app, {
        mailToken: () => 'fixture-box-token-0000', attribute: async () => ({ ok: true }), registryDir: '/fixture-home/.cc-sessions',
        io: { readFileMeasured: async () => ({ ok: true, content: record }) }, lane: () => 'live', now: () => 1,
        linear: async () => ({ status: 200, payload: { ok: true }, headers: {} }),
        cli: { lane: () => 'live', mask: (text: string) => text, runner: () => ({ run: async (x: unknown) => { ran.push(x); return { kind: 'busy' }; } }) },
      } as unknown as GatewayDeps);
      for (const token of ['https:/x', 'https:x', 'HTTP:x', 'HtTpS:/x', 'http:x', 'file:x', 'FILE:/x', 'File:x']) {
        const res = await app.inject({
          method: 'POST', url: '/api/gateway/call',
          headers: { 'x-ccrc-mail-token': 'fixture-box-token-0000', [LAUNCH_CREDENTIAL_HEADER]: credential },
          payload: { byId: 'hand-0123456789ab', service: 'twg', tool: 'twg', input: { argv: ['jira', 'project', 'list', `--cursor=${token}`] } },
        });
        expect({ status: res.statusCode, error: (res.json() as { error?: string }).error }, token).toEqual({ status: 400, error: 'twg-input-refused' });
      }
      expect(ran, 'nothing ran').toEqual([]);

      for (const token of ['eyJzdGFydEF0Ijo1MH0=', 'cursor:v1:MTIz', 'https', 'httpsA1', 'files-2', 'a:https:x']) {
        expect(twgCallOf(['jira', 'project', 'list', `--cursor=${token}`]), token).toEqual({ kind: 'op', op: 'jira.project.list', inputs: { cursor: token } });
      }
      expect(TWG_MANIFEST.id, 'a tighter input is a new manifest id').not.toBe('twg-manifest-1');
    } finally {
      await app.close();
    }
  });
});
