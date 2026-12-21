// Programme console C7 (plan `docs/superpowers/plans/2026-12-16-programme-console-c7.md`, Tasks 1 and 4): a project's tracker
// link (its one writer, its door) and the Keryx read (the decision, the HTTP adapter, the route). Neutral names only.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { keryxReadOf } from '../src/coord/keryxRead.js';
import { KERYX_TICKET_API_PATH, keryxHttpReader } from '../src/coord/keryxHttp.js';
import { registerProductsRoutes, type KeryxTicketPort } from '../src/coord/productsRoutes.js';
import { parseSources } from '../src/coord/productsDoor.js';
import {
  createProduct, listProducts, mergeProducts, productsStoreOver, programmeTrackerOf, setRepository, setSources,
} from '../src/coord/productsStore.js';
import type { KeryxTicketAnswer, ProductAnswer, ProductTrackerLink } from '../../shared/products.js';
import { mkTmp } from './tmpHelpers.js';

const fresh = (): DatabaseSync => openCoordDb(path.join(mkTmp('ccrc-product-tracker-'), '.ccrc', 'coord.db'));
const made = (db: DatabaseSync, name: string, repos: string[] = ['repo-a']): number => {
  const r = createProduct(db, name, repos, 5);
  if (!r.ok) throw new Error(r.refusal);
  return r.product.id;
};
const linkOf = (db: DatabaseSync, id: number): ProductTrackerLink | undefined =>
  listProducts(db).products.find((p) => p.id === id)?.trackerLink;
const JIRA: ProductTrackerLink = { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' };
const KERYX: ProductTrackerLink = { kind: 'keryx', base: 'https://keryx.example.test/team-a', projectKey: 'ABC' };

describe('a project\'s tracker link: its one writer (C7, D-9816)', () => {
  it('an unset link reads Linear, today\'s behaviour', () => {
    const db = fresh();
    expect(linkOf(db, made(db, 'product-a'))).toEqual({ kind: 'linear', base: null, projectKey: null });
  });

  it('setSources writes a keyed link and a bare one, and a bare kind stores no base or key', () => {
    const db = fresh();
    const a = made(db, 'product-a');
    const r = setSources(db, a, { trackerLink: JIRA });
    expect(r.ok && r.product.trackerLink).toEqual(JIRA);
    setSources(db, a, { trackerLink: { kind: 'none', base: 'https://ignored.example.test', projectKey: 'XYZ' } });
    expect(linkOf(db, a)).toEqual({ kind: 'none', base: null, projectKey: null });
    // a link and a source in one write, and a source alone leaves the link as it was
    setSources(db, a, { trackerOf: 'repo-a', trackerLink: KERYX });
    setSources(db, a, { poolOf: 'repo-a' });
    expect(linkOf(db, a)).toEqual(KERYX);
    expect(setSources(db, 999, { trackerLink: JIRA })).toEqual({ ok: false, refusal: 'unknown-product' });
  });

  it('a merge keeps the chosen side\'s link with its Linear team source, the target\'s by default', () => {
    const db = fresh();
    const a = made(db, 'product-a', ['repo-a']);
    const b = made(db, 'product-b', ['repo-b']);
    setSources(db, a, { trackerLink: JIRA });
    setSources(db, b, { trackerLink: KERYX });
    const kept = mergeProducts(db, a, b, { pool: 'target', tracker: 'source' });
    expect(kept.ok && kept.product.trackerLink).toEqual(JIRA);
    const c = made(db, 'product-c', ['repo-c']);
    setSources(db, c, { trackerLink: KERYX });
    const target = mergeProducts(db, c, b, { pool: 'target', tracker: 'target' });
    expect(target.ok && target.product.trackerLink).toEqual(JIRA);
  });

  it('a repository leaving the project does not touch its link (the link is the project\'s, not a repository\'s)', () => {
    const db = fresh();
    const a = made(db, 'product-a', ['repo-a', 'repo-b']);
    setSources(db, a, { trackerLink: JIRA });
    setRepository(db, a, 'repo-a', false);
    expect(linkOf(db, a)).toEqual(JIRA);
  });

  it('a programme\'s tracker is its project\'s, and none for a programme in no project', () => {
    const db = fresh();
    const a = made(db, 'product-a');
    setSources(db, a, { trackerLink: JIRA });
    db.prepare("INSERT INTO programs (slug, title, createdAt, state, product) VALUES ('programme-a', 'A', 1, 'active', ?)").run(a);
    db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES ('programme-b', 'B', 1, 'active')").run();
    expect(programmeTrackerOf(db, 'programme-a')).toEqual({ product: a, link: JIRA });
    expect(programmeTrackerOf(db, 'programme-b')).toBeNull();
    expect(programmeTrackerOf(db, 'programme-gone')).toBeNull();
  });
});

describe('the door\'s parse of a tracker link (C7)', () => {
  const ok = (body: unknown) => { const r = parseSources(body); return r.ok ? r.value : r.detail; };
  it('takes a whole keyed link, normalising the base, and a bare kind with nothing else', () => {
    expect(ok({ trackerLink: { kind: 'jira', base: 'https://JIRA.example.test/', projectKey: 'ABC' } }))
      .toEqual({ trackerLink: { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' } });
    expect(ok({ trackerLink: { kind: 'keryx', base: 'https://keryx.example.test/team-a/', projectKey: 'ABC_2' } }))
      .toEqual({ trackerLink: { kind: 'keryx', base: 'https://keryx.example.test/team-a', projectKey: 'ABC_2' } });
    expect(ok({ trackerLink: { kind: 'none' } })).toEqual({ trackerLink: { kind: 'none', base: null, projectKey: null } });
    expect(ok({ trackerLink: { kind: 'linear', base: null, projectKey: null } })).toEqual({ trackerLink: { kind: 'linear', base: null, projectKey: null } });
  });
  it('refuses an unknown kind, a keyed link without its base or key, an insecure or credentialled base, and a bad key', () => {
    for (const bad of [
      { kind: 'trello' }, { kind: 'jira', projectKey: 'ABC' }, { kind: 'jira', base: 'https://jira.example.test' },
      { kind: 'jira', base: 'http://jira.example.test', projectKey: 'ABC' }, { kind: 'jira', base: 'https://u:p@jira.example.test', projectKey: 'ABC' },
      { kind: 'jira', base: 'https://jira.example.test/?q=1', projectKey: 'ABC' }, { kind: 'keryx', base: 'https://keryx.example.test', projectKey: 'abc' },
      { kind: 'keryx', base: 'https://keryx.example.test', projectKey: 'ABC', extra: 1 }, 'jira',
    ]) expect(typeof ok({ trackerLink: bad }), JSON.stringify(bad)).toBe('string');
  });
});

describe('the Keryx read\'s decision (C7, L1)', () => {
  it('reads only a whole Keryx link and a key in its project; every other answer is unconfigured, with the link out when one can be made', () => {
    expect(keryxReadOf(KERYX, 'ABC-12')).toEqual({ kind: 'read', base: KERYX.base, key: 'ABC-12', href: 'https://keryx.example.test/team-a/tickets/ABC-12' });
    expect(keryxReadOf(JIRA, 'ABC-12')).toMatchObject({ kind: 'unconfigured', href: null });
    expect(keryxReadOf({ kind: 'keryx', base: null, projectKey: null }, 'ABC-12')).toMatchObject({ kind: 'unconfigured', href: null });
    expect(keryxReadOf(KERYX, 'XYZ-12')).toMatchObject({ kind: 'unconfigured', href: 'https://keryx.example.test/team-a/tickets/XYZ-12' });
  });
});

/** A fetch that answers one canned response and records what it was asked. */
function fakeFetch(answer: (url: string) => Promise<Response> | Response) {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    asked.push({ url: String(url), headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)) });
    return answer(String(url));
  }) as unknown as typeof fetch;
  return { f, asked };
}
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('the Keryx HTTP adapter (C7, L3, D-9817)', () => {
  it('reads <base><path><KEY> with no credential and shapes the ticket', async () => {
    const { f, asked } = fakeFetch(() => json({
      key: 'ABC-12', title: 'A title', description: 'Some text', status: 'In progress', url: 'https://keryx.example.test/team-a/tickets/ABC-12',
      comments: [{ author: 'someone', body: 'a comment', at: '2026-12-16T10:00:00Z' }, { body: 'no author' }, 'junk'],
    }));
    const read = await keryxHttpReader({ fetch: f }).read('https://keryx.example.test/team-a', 'ABC-12');
    expect(asked.map((a) => a.url)).toEqual([`https://keryx.example.test/team-a${KERYX_TICKET_API_PATH}ABC-12`]);
    expect(Object.keys(asked[0]!.headers).map((h) => h.toLowerCase())).not.toContain('authorization');
    expect(read).toEqual({ kind: 'ticket', ticket: {
      key: 'ABC-12', title: 'A title', description: 'Some text', status: 'In progress', url: 'https://keryx.example.test/team-a/tickets/ABC-12',
      comments: [{ author: 'someone', body: 'a comment', at: '2026-12-16T10:00:00Z' }, { author: '', body: 'no author', at: null }],
    } });
  });

  it('answers unreachable for a refusal, a network failure, a timeout, a body it cannot read and an oversized body', async () => {
    const cases: [string, () => Promise<Response> | Response][] = [
      ['refused', () => json({ error: 'nope' }, 401)],
      ['network', () => Promise.reject(new TypeError('fetch failed'))],
      ['not json', () => new Response('<html>', { status: 200 })],
      ['no title', () => json({ key: 'ABC-12', status: 'x' })],
      ['oversized', () => json({ key: 'ABC-12', title: 'A title', description: 'x'.repeat(2_000_000) })],
    ];
    for (const [name, answer] of cases) {
      const read = await keryxHttpReader({ fetch: fakeFetch(answer).f }).read('https://keryx.example.test', 'ABC-12');
      expect(read.kind, name).toBe('unreachable');
    }
    const slow = (async (_u: string, init?: RequestInit) => new Promise<Response>((_res, rej) => {
      init?.signal?.addEventListener('abort', () => rej(new Error('aborted')));
    })) as unknown as typeof fetch;
    const t = await keryxHttpReader({ fetch: slow, timeoutMs: 20 }).read('https://keryx.example.test', 'ABC-12');
    expect(t).toMatchObject({ kind: 'unreachable' });
  });
});

describe('GET /api/products/:id/keryx/tickets/:key (C7)', () => {
  const ticket = { key: 'ABC-12', title: 'A title', description: '', status: 'Open', url: null, comments: [] };
  function appWith(db: DatabaseSync, keryx: KeryxTicketPort | undefined): FastifyInstance {
    const app = Fastify({ logger: false });
    registerProductsRoutes(app, { store: () => productsStoreOver(db), now: () => 42, keryx: () => keryx });
    return app;
  }
  const get = async (app: FastifyInstance, url: string) => {
    const r = await app.inject({ method: 'GET', url });
    return { status: r.statusCode, body: r.json() as KeryxTicketAnswer | Record<string, unknown> };
  };

  it('answers the ticket, unreachable and unconfigured, each with the link out when one can be made', async () => {
    const db = fresh();
    const a = made(db, 'product-a');
    const asked: string[] = [];
    const port: KeryxTicketPort = { read: async (base, key) => { asked.push(`${base} ${key}`); return key === 'ABC-12' ? { kind: 'ticket', ticket } : { kind: 'unreachable', why: 'Keryx answered 503' }; } };
    const app = appWith(db, port);
    expect((await get(app, `/api/products/${a}/keryx/tickets/ABC-12`)).body).toMatchObject({ ok: true, kind: 'unconfigured', href: null });
    expect(asked).toEqual([]);
    setSources(db, a, { trackerLink: KERYX });
    expect((await get(app, `/api/products/${a}/keryx/tickets/ABC-12`)).body)
      .toEqual({ ok: true, kind: 'ticket', ticket, href: 'https://keryx.example.test/team-a/tickets/ABC-12' });
    expect((await get(app, `/api/products/${a}/keryx/tickets/ABC-13`)).body)
      .toEqual({ ok: true, kind: 'unreachable', why: 'Keryx answered 503', href: 'https://keryx.example.test/team-a/tickets/ABC-13' });
    expect((await get(app, `/api/products/${a}/keryx/tickets/XYZ-1`)).body).toMatchObject({ ok: true, kind: 'unconfigured' });
    expect(asked).toEqual(['https://keryx.example.test/team-a ABC-12', 'https://keryx.example.test/team-a ABC-13']);
  });

  it('a server with no Keryx reader answers unreachable with the link out', async () => {
    const db = fresh();
    const a = made(db, 'product-a');
    setSources(db, a, { trackerLink: KERYX });
    expect((await get(appWith(db, undefined), `/api/products/${a}/keryx/tickets/ABC-12`)).body)
      .toMatchObject({ ok: true, kind: 'unreachable', href: 'https://keryx.example.test/team-a/tickets/ABC-12' });
  });

  it('refuses an unknown project (404) and a key that is not a tracker key (400)', async () => {
    const db = fresh();
    const app = appWith(db, undefined);
    expect((await get(app, '/api/products/999/keryx/tickets/ABC-12')).status).toBe(404);
    expect((await get(app, '/api/products/x/keryx/tickets/ABC-12')).status).toBe(404);
    const a = made(db, 'product-a');
    expect((await get(app, `/api/products/${a}/keryx/tickets/abc-12`)).status).toBe(400);
    expect((await get(app, `/api/products/${a}/keryx/tickets/..%2Fadmin`)).status).toBe(400);
  });

  it('the sources door stores the link and answers it', async () => {
    const db = fresh();
    const a = made(db, 'product-a');
    const app = appWith(db, undefined);
    const r = await app.inject({ method: 'POST', url: `/api/products/${a}/sources`, payload: { trackerLink: { kind: 'jira', base: 'https://jira.example.test/', projectKey: 'ABC' } } });
    expect((r.json() as ProductAnswer).product.trackerLink).toEqual(JIRA);
    const bad = await app.inject({ method: 'POST', url: `/api/products/${a}/sources`, payload: { trackerLink: { kind: 'jira' } } });
    expect(bad.statusCode).toBe(400);
  });
});
