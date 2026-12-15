// server/test/class-window-per-session.test.ts
//
// D-9708: a session takes its OWN class's window, not the lane's smallest. A lane's settings state one window, the
// smallest of every class model's (`shared/modelenv.mjs#contextWindowFor`), because Claude Code applies it to every
// model in a session. So a lane whose Fable or Haiku model holds a smaller window than its Opus model held every Opus
// session to that smaller window, and the renewal thresholds that follow the window fired early (measured on the
// fleet 2026-12-14: 272k where the session's model promises 500k). The models writer now renders each class's window
// and its settings fragment (`classWindowsTsv`), and the spawn merges it (`_class_window_compose`) only to RAISE.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { makeCcdHarness, ccdSource, type CcdHarness } from './ccdWsHelpers.js';
import { classWindowsTsv, contextWindowFor, sessionWindowFor } from '../../shared/modelenv.mjs';

const BIG = 'model-big';     // the opus and sonnet slots: the provider promises 500k
const SMALL = 'model-small'; // the haiku and fable slots: the provider promises 272k
const catalogue = {
  probe: 'codex', stale: false,
  models: [
    { id: BIG, context: 500000, maxContext: 872000, efforts: [], hidden: false },
    { id: SMALL, context: 272000, maxContext: 872000, efforts: [], hidden: false },
  ],
} as never;
const registry = { classes: { haiku: SMALL, sonnet: BIG, opus: BIG, fable: SMALL }, subagent: 'sonnet' } as never;

describe('the session window rule (shared/modelenv.mjs, D-9708)', () => {
  it('the lane keeps its smallest window; an opus session takes its own models\' window', () => {
    expect(contextWindowFor(registry, catalogue, null).tokens).toBe(272000);
    expect(sessionWindowFor(registry, catalogue, null, 'opus')).toBe(500000);
    expect(sessionWindowFor(registry, catalogue, null, 'default')).toBe(500000);
  });
  it('a class whose own model is the small one keeps the small window', () => {
    expect(sessionWindowFor(registry, catalogue, null, 'fable')).toBe(272000);
    expect(sessionWindowFor(registry, catalogue, null, 'haiku')).toBe(272000);
  });
  it('the subagent\'s model bounds it too', () => {
    const sub = { classes: { haiku: SMALL, sonnet: SMALL, opus: BIG, fable: null }, subagent: 'sonnet' } as never;
    expect(sessionWindowFor(sub, catalogue, null, 'opus')).toBe(272000);
  });
  it('a measured window wins over the provider\'s, as on the lane', () => {
    expect(sessionWindowFor(registry, catalogue, { [BIG]: 400999 }, 'opus')).toBe(400000);
  });
  it('a class with no model, or no known window, has none', () => {
    const none = { classes: { haiku: SMALL, sonnet: BIG, opus: BIG, fable: null }, subagent: 'sonnet' } as never;
    expect(sessionWindowFor(none, catalogue, null, 'fable')).toBeNull();
    expect(sessionWindowFor(registry, { ...(catalogue as object), stale: true } as never, null, 'opus')).toBeNull();
  });
  it('the table: default then each class, tokens and the fragment that states them; empty where none', () => {
    const none = { classes: { haiku: SMALL, sonnet: BIG, opus: BIG, fable: null }, subagent: 'sonnet' } as never;
    const frag = (t: number): string => JSON.stringify({ env: { CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(t) } });
    expect(classWindowsTsv(none, catalogue, null)).toBe(
      `default\t500000\t${frag(500000)}\nhaiku\t272000\t${frag(272000)}\nsonnet\t500000\t${frag(500000)}\n`
      + `opus\t500000\t${frag(500000)}\nfable\t\t\n`);
  });
});

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-class-window-'); });
afterEach(() => { h.cleanup(); });

/** The lane's config dir is a fixture dir; its settings state `lane` (or nothing), and the table is the one above. */
const compose = (cls: string, opts: { lane?: string | null; table?: string | null } = {}): string => {
  const lane = opts.lane === undefined ? '272000' : opts.lane;
  const table = opts.table === undefined ? classWindowsTsv(registry, catalogue, null) : opts.table;
  const settings = lane === null ? '{}' : JSON.stringify({ env: { CLAUDE_CODE_MAX_CONTEXT_TOKENS: lane } });
  return h.sh(`_cfg_dir_to() { printf -v "$1" '%s' "$HOME/.lane-a"; }
    mkdir -p "$HOME/.lane-a" "$MODEL_ALIASES_DIR"
    printf '%s' "$SETTINGS" > "$HOME/.lane-a/settings.json"
    rm -f "$MODEL_ALIASES_DIR/lane-a.classwindows.tsv"
    ${table === null ? '' : 'printf \'%s\' "$TABLE" > "$MODEL_ALIASES_DIR/lane-a.classwindows.tsv"'}
    _class_window_compose project-a-calm-mesa lane-a ${cls} "--model ${cls} --settings '{\\"a\\":1}'"
    printf '%s' "$CLASSWIN_SPAWN_FLAGS"`, { SETTINGS: settings, TABLE: table ?? '' });
};
const settingsOf = (flags: string): Record<string, unknown> => {
  const m = /--settings '([^']*)'/.exec(flags);
  expect(m, flags).not.toBeNull();
  return JSON.parse(m![1]!) as Record<string, unknown>;
};

describe('the spawn raises a session to its own window (ccd, D-9708)', () => {
  it('an opus session on a lane stating 272k gets 500k in its one --settings, beside what it had', () => {
    const s = settingsOf(compose('opus'));
    expect(s).toMatchObject({ a: 1, env: { CLAUDE_CODE_MAX_CONTEXT_TOKENS: '500000' } });
  });
  it('a class route-less session reads the default row', () => {
    expect(settingsOf(compose('default'))).toMatchObject({ env: { CLAUDE_CODE_MAX_CONTEXT_TOKENS: '500000' } });
  });
  it('never lowers: a class at or below the lane\'s window composes nothing', () => {
    expect(compose('fable')).toBe(`--model fable --settings '{"a":1}'`);
    expect(compose('opus', { lane: '600000' })).toBe(`--model opus --settings '{"a":1}'`);
  });
  it('composes nothing without a stated lane window, a table, or a well-formed row', () => {
    expect(compose('opus', { lane: null })).toBe(`--model opus --settings '{"a":1}'`);
    expect(compose('opus', { table: null })).toBe(`--model opus --settings '{"a":1}'`);
    expect(compose('opus', { table: 'opus\t500000\tnot-json\n' })).toBe(`--model opus --settings '{"a":1}'`);
    expect(compose('opus', { table: 'opus\tlots\t{}\n' })).toBe(`--model opus --settings '{"a":1}'`);
  });
  it('the lane\'s stated window has one reader in ccd, and the spawn asks the compose step once', () => {
    const src = ccdSource();
    expect(src.match(/"CLAUDE_CODE_MAX_CONTEXT_TOKENS"\[\[:space:\]\]/g) ?? []).toHaveLength(1);
    expect(src.match(/^_lane_stated_window_to\(\)/gm) ?? []).toHaveLength(1);
    expect(src.match(/^\s+_class_window_compose "\$id"/gm) ?? []).toHaveLength(1);
  });
});
