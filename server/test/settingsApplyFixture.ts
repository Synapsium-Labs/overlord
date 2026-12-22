// The Check and Apply doors' test fixture (settings plan 2026-12-13, wave S2, Task 4): a bare Fastify with the two doors and
// the document read, a fake account gate that counts its asks, fake writers over a mutable copy of Example 1's readings, and
// a serialiser with `CoordMutex`'s semantics (not re-entrant). Neutral names only: this repository is public.
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import type { AccountActor } from '../src/accounts/audit.js';
import type { AccountGate } from '../src/accounts/gate.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import type { GateDecision } from '../src/auth/gate.js';
import { authorityFold } from '../src/coord/overlordAuthority.js';
import { refuseRoute } from '../src/refuse.js';
import { registerSettingsApplyRoutes } from '../src/settings/applyRoutes.js';
import type { SettingsReadings } from '../src/settings/compose.js';
import type { OwnerCheck } from '../src/settings/planner.js';
import type { SettingWriter, WriteResult } from '../src/settings/ports.js';
import { SettingsSnapshots, registerSettingsRoutes } from '../src/settings/routes.js';
import type { ResolvedChange } from '../../shared/settingsDoc.js';
import { example1, noFreshBox, reading } from './settingsFixture.js';

/** `CoordMutex`'s semantics: one at a time, in order, and a nested `run` waits for the outer one forever. */
export class FixtureMutex {
  private tail: Promise<void> = Promise.resolve();
  holds = 0;
  async run<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => { release = resolve; });
    await prev;
    this.holds += 1;
    try { return await fn(); } finally { release(); }
  }
}

/** A writer over the fixture's state: its check answers `check`, its write sets the value unless `write` says otherwise. */
export interface FakeWriterSpec {
  check?: (c: ResolvedChange) => OwnerCheck;
  stepUp?: (c: ResolvedChange) => boolean;
  write?: (c: ResolvedChange) => WriteResult | null;
  /** Takes the serialiser around its write, as a door that holds it does. */
  serialised?: boolean;
}

export interface ApplyWorld {
  app: FastifyInstance;
  /** Each leaf's override of Example 1, by dotted path. */
  state: Map<string, unknown>;
  snapshots: SettingsSnapshots;
  /** Every account gate ask, in order. */
  asks: { stepUp: boolean }[];
  /** Every write, in order, by path. */
  writes: string[];
  mutex: FixtureMutex;
  /** Whether the step-up was taken in the last five minutes; the gate refuses a step-up ask while false. */
  steppedUp: boolean;
}

const SESSION = 'fixture-session';
export const SESSION_HEADERS = { cookie: `ccrc_session=${SESSION}` } as const;

const sessionAuth = (req: FastifyRequest): GateDecision => (String(req.headers.cookie ?? '').includes(SESSION)
  ? { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }
  : { allow: false, verdict: 'no-session', reason: 'refused', device: null } as unknown as GateDecision);

function readingsOf(state: Map<string, unknown>): SettingsReadings {
  const base = example1();
  const rows = base.rows.filter((r) => !state.has(r.keys.join('.')));
  for (const [path, v] of state) rows.push(reading(path.split('.'), v));
  return { ...base, rows };
}

/** `masker` is the answer hook's, which masks the live document a pasted mask word is held against; the identity when absent. */
export function openApply(o: {
  armed: boolean; writers?: Record<string, FakeWriterSpec>; steppedUp?: boolean; masker?: { maskDeep<T>(value: T): T };
}): ApplyWorld {
  const app = Fastify({ logger: false });
  const world: ApplyWorld = {
    app, state: new Map(), snapshots: new SettingsSnapshots(), asks: [], writes: [], mutex: new FixtureMutex(),
    steppedUp: o.steppedUp ?? true,
  };
  const gate: AccountGate = (_req, reply, ask) => {
    world.asks.push({ stepUp: ask.stepUp === true });
    if (!o.armed) { void refuseRoute(reply, 'auth-off'); return { pass: false }; }
    if (ask.stepUp === true && !world.steppedUp) { void refuseRoute(reply, 'step-up-required'); return { pass: false }; }
    return { pass: true, actor: { kind: 'device' } as unknown as AccountActor, sessionIdHash: 'h' };
  };
  const writers = new Map<string, SettingWriter>();
  for (const [path, spec] of Object.entries(o.writers ?? {})) {
    writers.set(path, {
      check: async (c) => spec.check?.(c) ?? { refusal: null, warning: null },
      stepUp: (c) => spec.stepUp?.(c) ?? false,
      write: async (c) => {
        const act = async (): Promise<WriteResult> => {
          world.writes.push(c.path);
          const r = spec.write?.(c) ?? null;
          if (r !== null) return r;
          world.state.set(c.path, 'value' in c.to ? c.to.value : 'auto');
          return { kind: 'applied' };
        };
        return spec.serialised === true ? world.mutex.run(act) : act();
      },
    });
  }
  const read = async () => readingsOf(world.state);
  registerSettingsRoutes(app, { authEnabled: o.armed, sessionAuth, mailToken: () => null, snapshots: world.snapshots, freshBox: noFreshBox, read });
  registerSettingsApplyRoutes(app, {
    freshBox: noFreshBox, read, snapshots: world.snapshots, writers, gate, operator: () => ({ kind: 'operator' }) as unknown as RecordedActor,
    serial: (fn) => world.mutex.run(fn), authority: () => authorityFold([]), decisionRows: () => null,
    masker: o.masker ?? { maskDeep: (v) => v },
  });
  return world;
}

/** The live document, through the read door. */
export async function exportDoc(w: ApplyWorld): Promise<Record<string, unknown> & { revision: string }> {
  const res = await w.app.inject({ method: 'GET', url: '/api/settings', headers: SESSION_HEADERS });
  return (res.json() as { document: Record<string, unknown> & { revision: string } }).document;
}

export const post = (w: ApplyWorld, door: 'plan' | 'apply', text: string) =>
  w.app.inject({ method: 'POST', url: `/api/settings/${door}`, headers: SESSION_HEADERS, payload: { text } });
