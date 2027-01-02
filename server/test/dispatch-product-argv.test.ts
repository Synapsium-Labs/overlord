// Projects P2 (call P-d): a programme's dispatch passes the programme's project to ccd as `--product <id>`, the session's
// project, which ccd writes once and places by. It rides the fresh-spawn `ws-add` only, gated on `product-argv-v1` read with
// `capSupported` (no evidence REFUSES: an older ccd refuses the leading flag); a withheld project is journalled, never a stop.
// A programme with no project sends nothing and journals nothing.
//
// The harness is `dispatch-child-argv.test.ts`'s: a direct `dispatchRun` over a real `CoordStore` and a recording runner.
import { describe, it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { dispatchRun, type DispatchRunDeps } from '../src/coord/dispatch.js';
import { clearSender } from '../src/inject/send.js';
import type { Runner } from '../src/exec.js';
import { ACTOR_FLAGS_CAP, CHILD_ARGV_CAP, PRODUCT_ARGV_CAP, ROUTE_ARGV_CAP, ROUTE_CAP } from '../src/ccdargv.js';
import { assignProgramme, createProduct } from '../src/coord/productsStore.js';
import { configDirFor } from '../src/config.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { drawnBox } from './drawnBox.js';

const PROJECT = 'demo';
const OMITTED = 'product-omitted:no-product-argv-cap';

const seed = (home: string, id: string): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = {
    wrapper: 'claude', project: PROJECT, workdir: `/w/${id}`, uuid: `u-${id}`, started: '1',
    workspace: id, branch: `ws/${id}`, base: 'origin/main',
  };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};

const CLEAR_PANES = ['scrollback\n❯ \n', 'scrollback\n❯ /clear\n', 'scrollback\n❯ \n'];

function makeRunner(home: string, creates: string, atWsAdd: () => void = () => {}): { run: Runner; calls: string[][] } {
  const calls: string[][] = [];
  let capIdx = 0;
  const run: Runner = async (_cmd, args) => {
    calls.push(args);
    const verb = args[0] ?? '';
    if (verb === 'ws-add') { atWsAdd(); seed(home, creates); return { ran: true, code: 0, stdout: '', stderr: '' }; }
    if (verb === 'capture-pane') {
      const p = CLEAR_PANES[Math.min(capIdx, CLEAR_PANES.length - 1)]!;
      capIdx++;
      return { ran: true, code: 0, stdout: drawnBox(p), stderr: '' };
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  return { run, calls };
}

const WITHOUT_PRODUCT = ['ws-add', 'ensure', 'ws-hold', ACTOR_FLAGS_CAP, ROUTE_ARGV_CAP, ROUTE_CAP, CHILD_ARGV_CAP];
const WITH_PRODUCT = [...WITHOUT_PRODUCT, PRODUCT_ARGV_CAP];

interface HarnessCfg {
  /** `null` is "the agent sent no caps list at all" — no evidence. */
  ccdVerbs: string[] | null;
  kind?: 'work' | 'review';
  /** Bind the run to an existing session first: the resume arm. */
  sessionId?: string;
  /** Put programme `p` in a project first. */
  inProduct?: boolean;
  /** The project's repositories (default: the run's own). */
  productRepos?: string[];
}

const harness = (cfg: HarnessCfg) => {
  const home = mkTmp('ccrc-dispatch-child-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  let reviews: number | null = null;
  if (cfg.kind === 'review') {
    const work = coord.openRun({ program: 'p', title: 'w', project: PROJECT, wave: 1, waveOf: 1, claimedBy: 'c' });
    if (!('id' in work)) throw new Error(`fixture openRun refused: ${JSON.stringify(work)}`);
    reviews = work.id;
  }
  const opened = coord.openRun({
    program: 'p', title: 't', project: PROJECT, wave: 1, waveOf: 2, claimedBy: 'c',
    ...(cfg.kind === 'review' ? { kind: 'review' as const, reviews } : {}),
  });
  if (!('id' in opened)) throw new Error(`fixture openRun refused: ${JSON.stringify(opened)}`);
  let product: number | null = null;
  if (cfg.inProduct === true) {
    const made = createProduct(coord.db, 'product-a', cfg.productRepos ?? [PROJECT], 1);
    if (!made.ok) throw new Error('fixture product');
    product = made.product.id;
    assignProgramme(coord.db, 'p', product);
  }
  if (cfg.sessionId !== undefined) {
    seed(home, cfg.sessionId);
    coord.setSession(opened.id, cfg.sessionId);
  }
  const hadChildColumn = (): unknown => coord.db.prepare('SELECT hadChild FROM runs WHERE id = ?').get(opened.id);
  const columnAtWsAdd: unknown[] = [];
  const { run, calls } = makeRunner(home, 'demo-quiet-mesa', () => { columnAtWsAdd.push(hadChildColumn()); });
  const base = testDeps(home, run);
  const deps: DispatchRunDeps = {
    ...base, coord,
    fleetState: { connected: true, downSince: null, ccdVerbs: cfg.ccdVerbs, rosterFp: null, build: null },
    configDir: (w: string) => configDirFor(base.cfg, w), turnVerdict: async () => 'idle' as const, sendClear: clearSender(base),
  };
  return {
    repositories: () => product === null ? [] : coord.productRepositoriesOf(product),
    runId: opened.id, calls, hadChildColumn, columnAtWsAdd, product,
    // An EMPTY route is a passed route (D-6794): these rows are about `--child`, not the run kind's default row.
    dispatch: (route: unknown = {}, slug?: unknown) => dispatchRun(deps, opened.id, 'go', undefined, route, slug),
    wsAdds: (): string[][] => calls.filter((c) => c[0] === 'ws-add'),
    events: (): string[] =>
      coord.runEvents(opened.id).map((e) => e.detail).filter((d): d is string => d !== null),
  };
};

describe('dispatch passes the programme\'s project as the session\'s (Projects P2)', () => {
  it('with product-argv-v1: --product <id> rides after --child, before the project, and nothing is journalled', async () => {
    const h = harness({ ccdVerbs: WITH_PRODUCT, inProduct: true });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.wsAdds()).toEqual([
      ['ws-add', '--no-rc', '--child', String(h.runId), '--product', String(h.product), PROJECT,
       '--surface', 'agent', '--actor', `run:${h.runId} dispatch`],
    ]);
    expect(h.events()).not.toContain(OMITTED);
  });

  it('without the token: no --product, the omission journalled, and the dispatch still goes', async () => {
    const h = harness({ ccdVerbs: WITHOUT_PRODUCT, inProduct: true });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.wsAdds()[0]).not.toContain('--product');
    expect(h.events()).toContain(OMITTED);
  });

  it('no caps evidence at all refuses the flag (capSupported), journalled', async () => {
    const h = harness({ ccdVerbs: null, inProduct: true });
    await h.dispatch();
    expect(h.wsAdds().flat()).not.toContain('--product');
    expect(h.events()).toContain(OMITTED);
  });

  it('a programme with no project sends nothing and journals nothing, whatever the box says', async () => {
    const h = harness({ ccdVerbs: WITH_PRODUCT });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.wsAdds()[0]).not.toContain('--product');
    expect(h.events()).not.toContain(OMITTED);
  });

  it('a project that does not hold the run\'s repository is not passed, with or without the token, and the omission is journalled (D-9887)', async () => {
    for (const ccdVerbs of [WITH_PRODUCT, WITHOUT_PRODUCT]) {
      const h = harness({ ccdVerbs, inProduct: true, productRepos: ['repo-a'] });
      expect(await h.dispatch()).toMatchObject({ ok: true });
      expect(h.wsAdds()[0]).not.toContain('--product');
      expect(h.events()).toContain('product-omitted:repository-not-in-product');
      expect(h.events()).not.toContain(OMITTED);
    }
  });

  it('a project that holds no repository is not passed, with or without the token, and the omission is journalled (D-9887)', async () => {
    for (const ccdVerbs of [WITH_PRODUCT, WITHOUT_PRODUCT]) {
      const h = harness({ ccdVerbs, inProduct: true, productRepos: [] });
      expect(await h.dispatch()).toMatchObject({ ok: true });
      expect(h.wsAdds()[0]).not.toContain('--product');
      expect(h.events()).toContain('product-omitted:repository-not-in-product');
      expect(h.events()).not.toContain(OMITTED);
    }
  });

  it('tracks the repository on successful dispatch without changing the existing placement decision', async () => {
    const h = harness({ ccdVerbs: WITH_PRODUCT, inProduct: true, productRepos: [] });
    expect(h.repositories()).toEqual([]);
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.repositories()).toEqual([PROJECT]);
    expect(h.wsAdds()[0]).not.toContain('--product');
  });

  it('the resume arm mints nothing, so it passes no project', async () => {
    const h = harness({ ccdVerbs: WITH_PRODUCT, inProduct: true, sessionId: 'demo-held-reef' });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.wsAdds()).toEqual([]);
  });
});
