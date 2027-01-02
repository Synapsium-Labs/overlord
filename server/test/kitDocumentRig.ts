// The fixtures the kit document's unpinned suites share (Kit W26, slice kit-document-apply): one seeded kit store on a fixture
// coord.db, with the layer door and the document doors over it, a gate that records what it was asked, and a census that counts its
// reads. The pinned suites drive the real server; here the doors stand alone, so a case can set any fact they read.
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance } from 'fastify';
import { CENSUS_PARTS, type CensusHome, type KitPackage, type PackageStoreState, type SeedPlan } from '../../shared/kit.js';
import type { KitDocument, KitDocumentPlan, KitDocumentProblem } from '../../shared/kitDocument.js';
import { gateActorOf } from '../src/accounts/audit.js';
import type { AccountGate, AccountGateAsk } from '../src/accounts/gate.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { KIT_HOMES_CAP } from '../src/ccdargv.js';
import { openCoordDb } from '../src/coord/db.js';
import type { LaneArmRead } from '../src/coord/laneArm.js';
import type { CcdResult } from '../src/coord/ports.js';
import { registerKitDocumentRoutes } from '../src/kit/documentRoutes.js';
import { GatewayShadowRing } from '../src/kit/gatewayRoutes.js';
import { applySeed } from '../src/kit/kitStore.js';
import { registerKitRoutes } from '../src/kit/routes.js';
import { mkTmp } from './tmpHelpers.js';

export const ACTOR = gateActorOf('Fixture browser', 'abcdef0123456789');
export const pkg = (name: string, over: Partial<KitPackage> = {}): KitPackage =>
  ({ name, source: 'market-a', version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] }, ...over });
export const HOOK = pkg('hook-tool@market-a', { parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['Stop'] } });
export const LOOSE = pkg('loose-tool@market-a', { version: 'unknown' });
export const LOOSER = pkg('looser-tool@market-a', { version: 'unknown' });
export const PLAIN = pkg('plain-tool@market-a');
export const SEED: SeedPlan = {
  homesRead: 1, homesUnread: [], majority: [], leftOut: [], packages: [HOOK, LOOSE, LOOSER, PLAIN],
  sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'market-b', kind: 'github', location: 'org-b/market-b', trusted: false }],
  roleLayers: [{ scope: 'role', key: 'worker', packages: [PLAIN.name] }],
} as unknown as SeedPlan;
/** A census answer over one readable home and this package store; undefined is a fleet box from before the store. */
export const censusOf = (packageStore: PackageStoreState | undefined): CcdResult => ({
  ran: true, ok: true, stderr: '', killed: false, signal: null,
  stdout: JSON.stringify({ v: 1, verb: 'kit-homes', ok: true, packageStore, homes: [{
    account: 'acct-a', state: 'read', detail: null, parts: Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'read'])) as CensusHome['parts'], enabledPlugins: {}, installedPlugins: [], marketplaces: [], skills: [], agents: [], mcpServers: [], hooks: [],
  } satisfies CensusHome] }),
});
export const STAGED: PackageStoreState = { state: 'read', packages: [{ name: HOOK.name, versions: ['1.0.0'] }, { name: PLAIN.name, versions: ['1.0.0'] }] };

export interface DocRig {
  readonly app: FastifyInstance; readonly db: DatabaseSync; readonly asks: AccountGateAsk[];
  census: CcdResult; censuses: number; caps: string[]; arm: LaneArmRead; stepped: boolean;
  /** Run as the census is asked, before it answers: what moves while the door waits. */
  meanwhile: () => void;
  readonly read: () => Promise<KitDocument>;
  readonly plan: (doc: unknown) => Promise<{ status: number; body: { ok: boolean; error?: string; plan: KitDocumentPlan; storeDigest?: string; problems: readonly KitDocumentProblem[]; total?: number } }>;
  readonly apply: (doc: unknown, planHash: string) => Promise<{ status: number; body: { ok: boolean; error?: string; plan: KitDocumentPlan; storeDigest?: string; problems: readonly KitDocumentProblem[]; total?: number } }>;
  /** Every row of the kit's tables. */
  readonly tables: () => unknown[];
}

export function docRig(seed: SeedPlan | null = SEED): DocRig {
  const db = openCoordDb(path.join(mkTmp('ccrc-kit-document-'), '.ccrc', 'coord.db'));
  if (seed !== null) applySeed(db, seed, 'actor-seed', 1_000);
  const app = Fastify();
  const gate: AccountGate = (_req, reply, ask) => {
    r.asks.push(ask);
    if (ask.stepUp === true && !r.stepped) { void reply.code(403).send({ ok: false, error: 'step-up-required' }); return { pass: false }; }
    return { pass: true, actor: ACTOR, sessionIdHash: 'h' };
  };
  const shared = {
    gate, db: () => db, fleetState: () => ({ ccdVerbs: r.caps }), now: () => 9_000, laneArm: () => r.arm, mailToken: () => null,
    runCcd: async () => { r.censuses += 1; r.meanwhile(); return r.census; },
  };
  const send = async (method: 'POST' | 'PUT', url: string, payload: object) => { const res = await app.inject({ method, url, payload }); return { status: res.statusCode, body: res.json() }; };
  const textOf = (doc: unknown): string => (typeof doc === 'string' ? doc : JSON.stringify(doc));
  const r: DocRig = {
    app, db, asks: [], census: censusOf(STAGED), censuses: 0, caps: [KIT_HOMES_CAP], arm: { kind: 'absent' }, stepped: true, meanwhile: () => undefined,
    read: async () => (await app.inject({ method: 'GET', url: '/api/kit/document' })).json().document,
    plan: (doc) => send('POST', '/api/kit/document/plan', { text: textOf(doc) }),
    apply: (doc, planHash) => send('PUT', '/api/kit/document', { text: textOf(doc), planHash }),
    tables: () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(`SELECT * FROM ${t}`).all()),
  };
  registerKitRoutes(app, { ...shared, fleet: () => [], kitPins: () => new Map(), profileRoles: () => null, gateway: () => new GatewayShadowRing(() => 4_000).view() });
  registerKitDocumentRoutes(app, { ...shared, authEnabled: false, sessionAuth: () => { throw new Error('asked while dark'); }, masker: SHAPE_ONLY_MASKER });
  return r;
}
