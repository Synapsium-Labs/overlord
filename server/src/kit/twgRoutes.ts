// L4 delivery, context C12 (Kit): the console doors of the server's own Atlassian CLI: its binary, sign-in and staging run (Kit wave 23; plan
// 2026-12-19-kit-w23-twg-arm, Point 4, ruling A2; PR B, spec 2026-12-23-kit-twg-test-box-design.md, section 3.4). Every door asks the
// account gate first with `cap: null`, so each refuses `auth-off` while sign-in is dark and `unauthenticated` without a session;
// none consults the box token. Placing the binary and the sign-in take the step-up (a sign-out is a narrowing, one tap).
//
//   POST /api/kit/twg/binary           STEP-UP: fetches the pinned build from its pinned address and places it; the body is not read
//   POST /api/kit/twg/sign-in          STEP-UP: the device prompt (address and code), once, to the caller alone
//   GET  /api/kit/twg/sign-in          the flow's state for this console session; never the address or code
//   POST /api/kit/twg/sign-in/cancel   stops this console session's flow
//   POST /api/kit/twg/check            `auth refresh`: signed in, signed out, or unmeasured (D-10046)
//   POST /api/kit/twg/sign-out         every sign-in ended and every call finished or stopped, `logout`, then the slot's config/ and
//                                      cache/ removed whatever it answered; `twg-busy` and nothing removed while a process stands
//   POST /api/kit/twg/staging          STEP-UP: starts a staging run on the test box, and answers its device prompt once, to the caller alone
//   GET  /api/kit/twg/staging          the run's step or end, and the last `full` and `limited` reports; never the address or code
//   POST /api/kit/twg/staging/cancel   stops the run, which signs out
//
// DECIDE IN L1, ACT HERE. The sign-in's refusals are `twgSignInRefusalOf`'s and the staging fact is `twgStagingPassed`'s; Check's
// states are `twgCheckOf`'s. This file reads the facts, calls them, acts and answers; it decides nothing. Check and sign-out are
// not refused for sessions here (the mixed-version rows: the binary door, Check and sign-out answer).
import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { TWG_MANIFEST } from '../../../shared/twgManifest.js';
import type { TwgStagingStarted } from '../../../shared/twgStaging.js';
import type { AccountGate } from '../accounts/gate.js';
import { refuseRoute } from '../refuse.js';
import { twgSignInRefusalOf, twgStagingPassed, type TwgHost } from './twgArm.js';
import type { TwgPlaceResult } from './twgBinary.js';
import { twgCheckOf } from './twgOutcome.js';
import type { TwgHeldRunner } from './twgRunner.js';
import type { TwgSignIn } from './twgSession.js';
import type { TwgStaging } from './twgStagingJob.js';

export const KIT_TWG_DOOR_KEYS = [
  'POST /api/kit/twg/binary', 'POST /api/kit/twg/sign-in', 'GET /api/kit/twg/sign-in', 'POST /api/kit/twg/sign-in/cancel',
  'POST /api/kit/twg/check', 'POST /api/kit/twg/sign-out',
  'POST /api/kit/twg/staging', 'GET /api/kit/twg/staging', 'POST /api/kit/twg/staging/cancel',
] as const;

export interface KitTwgRouteDeps {
  gate: AccountGate;
  /** undefined: not wired on this server. */
  signIn: () => TwgSignIn | undefined;
  runner: () => TwgHeldRunner | undefined;
  /** The slot path: its config/ and cache/ are removed by sign-out. */
  slot: string;
  /** Where sessions run, measured by the caller. */
  host: () => TwgHost;
  /** The staging record as read (undefined until it is written). */
  staging: () => unknown;
  /** The run rules the staging pass must name. Absent: no pass counts, so the sign-in is refused `twg-staging-unpassed`. */
  runDigest?: string;
  /** Fetches and places the pinned build. Absent: not wired on this server. */
  place?: () => Promise<TwgPlaceResult>;
  /** process.platform and process.arch in production. */
  platform: () => { platform: string; arch: string };
  /** The staging run on the test box. Absent: not wired on this server. */
  run?: TwgStaging;
  /** Check's second look: whether this server reaches the hosts of the standing staging pass. It never rejects. */
  checkNetwork?: () => Promise<void>;
}

export function registerKitTwgRoutes(app: FastifyInstance, deps: KitTwgRouteDeps): void {
  /** A throw in a door's composition: one detail-free line, then `internal`. */
  const threw = (reply: FastifyReply, door: string): FastifyReply => {
    console.warn(`ccrc-server: twg: ${door} failed with a throw`);
    return refuseRoute(reply, 'internal');
  };

  // Not refused for sessions on this host: a placed binary holds no sign-in, and the sign-in and each call ask that for themselves.
  app.post('/api/kit/twg/binary', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!gate.pass) return reply;
    try {
      if (deps.place === undefined) return refuseRoute(reply, 'twg-unreadable');
      const r = await deps.place();
      return r.kind === 'placed' ? { ok: true, binary: 'placed' } : refuseRoute(reply, r.word, { detail: r.why });
    } catch {
      return threw(reply, 'place');
    }
  });

  app.post('/api/kit/twg/sign-in', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!gate.pass) return reply;
    try {
      const refusal = twgSignInRefusalOf({
        host: deps.host(), platform: deps.platform(), stagingPassed: twgStagingPassed(deps.staging(), TWG_MANIFEST.id, deps.runDigest),
      });
      if (refusal !== null) return refuseRoute(reply, refusal);
      const signIn = deps.signIn();
      if (signIn === undefined) return refuseRoute(reply, 'twg-unreadable');
      const r = await signIn.start(gate.sessionIdHash);
      if (r.kind === 'refused') return refuseRoute(reply, r.word);
      void reply.header('cache-control', 'no-store');
      return { ok: true, url: r.url, code: r.code, expiresAt: r.expiresAt };
    } catch {
      return threw(reply, 'sign-in');
    }
  });

  app.get('/api/kit/twg/sign-in', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    try {
      const signIn = deps.signIn();
      void reply.header('cache-control', 'no-store');
      return { ok: true, ...(signIn === undefined ? { state: 'none' as const } : signIn.state(gate.sessionIdHash)) };
    } catch {
      return threw(reply, 'sign-in state');
    }
  });

  app.post('/api/kit/twg/sign-in/cancel', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    try {
      const signIn = deps.signIn();
      return { ok: true, cancelled: signIn === undefined ? false : signIn.cancel(gate.sessionIdHash) };
    } catch {
      return threw(reply, 'sign-in cancel');
    }
  });

  app.post('/api/kit/twg/check', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    try {
      // The hosts are tried whatever the sign-in answers: with nobody signed in, Live still asks whether this server reaches them.
      const network = deps.checkNetwork?.();
      const runner = deps.runner();
      if (runner === undefined) return refuseRoute(reply, 'twg-unreadable');
      const c = twgCheckOf(await runner.run({ kind: 'act', act: 'refresh' }));
      await network;
      return c.kind === 'state' ? { ok: true, state: c.state } : refuseRoute(reply, c.word);
    } catch {
      return threw(reply, 'check');
    }
  });

  app.post('/api/kit/twg/sign-out', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    /** False when the files could not go. */
    const removeFiles = async (): Promise<boolean> => {
      try {
        await rm(path.join(deps.slot, 'config'), { recursive: true, force: true });
        await rm(path.join(deps.slot, 'cache'), { recursive: true, force: true });
        return true;
      } catch { return false; }
    };
    /** Inside the runner's hold: `logout`, then the files, whatever it answered. `busy`: a process still stands, and no file went. */
    const signOut = async (): Promise<{ loggedOut: boolean; removed: boolean } | 'busy'> => {
      const runner = deps.runner();
      if (runner === undefined) return { loggedOut: false, removed: await removeFiles() };
      const held = await runner.withNone(async (run) => {
        let loggedOut = false;
        try {
          const r = await run({ kind: 'act', act: 'logout' });
          if (r.kind === 'busy') return 'busy' as const;
          loggedOut = r.kind === 'ran' && r.run.exit === 0;
        } catch { loggedOut = false; }
        return { loggedOut, removed: await removeFiles() };
      });
      return held.kind === 'busy' ? 'busy' : held.value;
    };
    try {
      // Inside the sign-in's hold: a flow still waiting could otherwise write a new sign-in after the files went.
      const signIn = deps.signIn();
      const held = signIn === undefined ? { kind: 'done' as const, value: await signOut() } : await signIn.withNone(signOut);
      if (held.kind === 'busy' || held.value === 'busy') return refuseRoute(reply, 'twg-busy');
      if (!held.value.removed) return refuseRoute(reply, 'twg-unreadable');
      return { ok: true, loggedOut: held.value.loggedOut };
    } catch {
      return threw(reply, 'sign-out');
    }
  });

  app.post('/api/kit/twg/staging', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!gate.pass) return reply;
    try {
      if (deps.run === undefined) return refuseRoute(reply, 'twg-unreadable');
      const r = await deps.run.start(req.body);
      if (r.kind === 'refused') return refuseRoute(reply, r.word, r.detail === undefined ? {} : { detail: r.detail });
      void reply.header('cache-control', 'no-store');
      const answer: TwgStagingStarted = { ok: true, job: r.job, url: r.url, code: r.code, expiresAt: r.expiresAt };
      return answer;
    } catch {
      return threw(reply, 'staging');
    }
  });

  app.get('/api/kit/twg/staging', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    try {
      if (deps.run === undefined) return refuseRoute(reply, 'twg-unreadable');
      void reply.header('cache-control', 'no-store');
      return deps.run.answer();
    } catch {
      return threw(reply, 'staging state');
    }
  });

  app.post('/api/kit/twg/staging/cancel', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    try {
      if (deps.run === undefined) return refuseRoute(reply, 'twg-unreadable');
      const r = await deps.run.cancel();
      return r.kind === 'refused' ? refuseRoute(reply, r.word) : { ok: true, cancelled: r.cancelled };
    } catch {
      return threw(reply, 'staging cancel');
    }
  });
}
