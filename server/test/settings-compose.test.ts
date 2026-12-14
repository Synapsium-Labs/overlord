// Settings plan 2026-12-13, wave S1, Task 3 (spec 2026-12-08 §2.1, Example 1): the document composed from fixture readings,
// and its revision. Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { UNREADABLE } from '../../shared/settingsCatalogue.js';
import { checkDocumentText } from '../../shared/settingsDoc.js';
import { composeDocument } from '../src/settings/compose.js';
import { revisionOf } from '../src/settings/revision.js';
import { example1, reading as v } from './settingsFixture.js';

describe('composeDocument (S1 Task 3)', () => {
  it('composes Example 1, with null where the example holds a default and "auto" for a derived value', () => {
    const doc = composeDocument(example1());
    expect(doc.version).toBe(1);
    expect(doc.revision).toMatch(/^[0-9a-f]{8}$/);
    expect((doc.fleet as Record<string, unknown>)).toEqual({
      update: { channel: null, auto: null, notify: null, pinnedTag: null }, approvalsOnSingleBox: true, workersCap: 'auto',
    });
    expect(doc.boxes).toEqual({
      'node-1': { role: 'server', serverPort: null, proxyBind: null, publicName: 'console.example.org' },
      'node-2': { role: 'fleet', address: 'fleet-box.example', agentPort: null, sessionSliceMemoryMax: 'auto' },
    });
    expect(doc.security).toEqual({ signIn: true });
    expect(doc.privacy).toEqual({});
    expect(doc.overlord).toEqual({ modelClass: null, accountPools: ['pool-a'], running: true, rung: 'advise', autoStart: null });
    expect(doc.decisionModel).toEqual({ gates: { 'programme.pick': 'shadow' } });
    expect(doc.accounts).toEqual({ 'lane-a': { enabled: null, pool: 'pool-a', costliestClassIncluded: null } });
    expect(doc.projects).toEqual({ 'project-a': { pool: null, treatAsPublic: null } });
    expect(doc.integrations).toEqual({ testBox: { doItThere: 'the Test box card' } });
    expect(doc.secrets).toEqual({
      dnsSecret: { set: true }, consolePassphrase: { set: true }, 'linear:workspace-a': { set: false },
      decisionModelKey: { set: false }, cloudApiToken: { set: false },
    });
    const retiring = doc.retiring as Record<string, Record<string, unknown>>;
    expect(retiring['node-2']).toEqual({ CCRC_TEST_SLICE_MEMORY_MAX: '20G', CCRC_GRAPH_BUDGET: 'auto' });
    expect(retiring['automation']!['stallWatch']).toBe('alert');
    expect((doc.stops as Record<string, unknown>)['coordinationPaused']).toBe(false);
    expect(doc.measured).toEqual({ workersCap: 3, 'node-2': { sessionSliceMemoryMax: '12G' }, unreadable: [] });
  });

  it('an export with nothing unreadable passes the shared check whole', () => {
    expect(checkDocumentText(JSON.stringify(composeDocument(example1()), null, 2)).ok).toBe(true);
  });

  it('an unreadable owner shows its keys as {"unreadable":true} and lists them, never a default or null', () => {
    const r = example1();
    const doc = composeDocument({
      rows: r.rows.map((row) => (row.keys.join('.') === 'overlord.rung' ? { keys: row.keys, reading: { unreadable: 'locked' } } : row)),
      unlisted: [{ keys: ['accounts'], why: 'the roster could not be read' }],
    });
    expect((doc.overlord as Record<string, unknown>)['rung']).toEqual(UNREADABLE);
    expect(doc.accounts).toEqual(UNREADABLE);
    expect((doc.measured as Record<string, unknown>)['unreadable']).toEqual(['accounts', 'overlord.rung']);
  });

  it('a literal entry with no reader is unreadable, and a value outside its check is too', () => {
    const r = example1();
    const doc = composeDocument({
      rows: [...r.rows.filter((row) => row.keys.join('.') !== 'fleet.update.channel'),
        v(['decisionModel', 'gates', 'programme.any'], 'sideways')],
      unlisted: [],
    });
    expect(((doc.fleet as Record<string, Record<string, unknown>>)['update'])!['channel']).toEqual(UNREADABLE);
    expect(((doc.decisionModel as Record<string, Record<string, unknown>>)['gates'])!['programme.any']).toEqual(UNREADABLE);
    expect((doc.measured as Record<string, unknown>)['unreadable']).toEqual(['decisionModel.gates.programme.any', 'fleet.update.channel']);
  });
});

describe('revisionOf (S1 Task 3)', () => {
  const doc = composeDocument(example1());
  it('moving a stop or a measured value leaves it unchanged', () => {
    const moved = structuredClone(doc);
    (moved.stops as Record<string, unknown>)['coordinationPaused'] = true;
    (moved.measured as Record<string, unknown>)['workersCap'] = 5;
    (moved.retiring as Record<string, unknown>)['hibernate-live'] = true;
    expect(revisionOf(moved)).toBe(revisionOf(doc));
  });
  it('moving overlord.rung changes it', () => {
    const moved = structuredClone(doc);
    (moved.overlord as Record<string, unknown>)['rung'] = 'chat';
    expect(revisionOf(moved)).not.toBe(revisionOf(doc));
  });
  it('the order of keys does not change it', () => {
    const reordered = { ...doc, overlord: Object.fromEntries(Object.entries(doc.overlord as object).reverse()) };
    expect(revisionOf(reordered)).toBe(revisionOf(doc));
  });
  // Review 5952's F14: an account name or a project name may hold a dot, so a leaf is keyed by its keys, never by a joined
  // path: these two documents hold different keys.
  it('a key holding a dot never shares a revision with the same text split at the dot', () => {
    const one = { ...doc, accounts: { 'a.b': { pool: 'pool-a' } } } as typeof doc;
    const two = { ...doc, accounts: { a: { 'b.pool': 'pool-a' } } } as typeof doc;
    expect(revisionOf(one)).not.toBe(revisionOf(two));
  });
});

describe('a read-only reading is checked before it is spelled (review 5952\'s F16)', () => {
  it('an over-long read-only text is unreadable, never exported as read', () => {
    const doc = composeDocument({ rows: [v(['retiring', 'handFiles', 'launchdClass'], 'x'.repeat(65))], unlisted: [] });
    expect(((doc.retiring as Record<string, Record<string, unknown>>)['handFiles'])!['launchdClass']).toEqual(UNREADABLE);
    expect((doc.measured as Record<string, unknown>)['unreadable']).toContain('retiring.handFiles.launchdClass');
  });
  it('a read-only text within its bound is exported as read', () => {
    const doc = composeDocument({ rows: [v(['retiring', 'handFiles', 'launchdClass'], 'x'.repeat(64))], unlisted: [] });
    expect(((doc.retiring as Record<string, Record<string, unknown>>)['handFiles'])!['launchdClass']).toBe('x'.repeat(64));
  });
});
