// Settings plan S6, Task 1: the `settings-write` op's L0 words, its ONE builder, its bounds, the ONE reader of its answer and
// the reader of the verb's one-line `set` answer (`shared/settings-write.ts`). The set words are held to `ccd/ccrc`'s own
// `_settings_set`, so a new word in the verb reds here.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  SETTINGS_SET_WORDS, SETTINGS_WRITE_ARGV_REFUSALS, SETTINGS_WRITE_KILL_GRACE_MS, SETTINGS_WRITE_OP,
  SETTINGS_WRITE_OP_DRAIN_MS, SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES, SETTINGS_WRITE_OP_REQUEST_TIMEOUT_MS,
  SETTINGS_WRITE_SPAWN_TIMEOUT_MS, SETTINGS_WRITE_SUBS, buildSettingsWriteArgv, handRepairSentence, isSettingsWriteSub,
  readSettingsSetLine, readSettingsWriteAnswer,
} from '../../shared/settings-write.js';

const CCRC = readFileSync(path.join(import.meta.dirname, '..', '..', 'ccd', 'ccrc'), 'utf8');
const FID = '01234567-89ab-cdef-0123-456789abcdef';
const KEY = 'CCRC_EXAMPLE_KEY';

describe('the words', () => {
  it('names the op, its two subs and its five refusals', () => {
    expect(SETTINGS_WRITE_OP).toBe('settings-write');
    expect([...SETTINGS_WRITE_SUBS]).toEqual(['show', 'set']);
    expect([...SETTINGS_WRITE_ARGV_REFUSALS]).toEqual(['bad-sub', 'bad-key', 'bad-value', 'bad-expect', 'bad-shape']);
    expect(isSettingsWriteSub('show')).toBe(true);
    expect(isSettingsWriteSub('set')).toBe(true);
    expect(isSettingsWriteSub('apply')).toBe(false);
    expect(isSettingsWriteSub(undefined)).toBe(false);
  });
  it('bounds: the sum plus a margin', () => {
    expect(SETTINGS_WRITE_SPAWN_TIMEOUT_MS).toBe(40_000);
    expect(SETTINGS_WRITE_KILL_GRACE_MS).toBe(5_000);
    expect(SETTINGS_WRITE_OP_DRAIN_MS).toBe(2_000);
    expect(SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES).toBe(262_144);
    expect(SETTINGS_WRITE_OP_REQUEST_TIMEOUT_MS).toBe(40_000 + 5_000 + 2_000 + 5_000);
  });
});

describe('buildSettingsWriteArgv: the three frozen shapes', () => {
  it('show is [settings, --json], frozen', () => {
    const b = buildSettingsWriteArgv('show', {});
    expect(b).toEqual({ ok: true, argv: ['settings', '--json'] });
    expect(b.ok && Object.isFrozen(b.argv)).toBe(true);
  });
  it('set is the verb form with --expect and --from console, frozen', () => {
    const b = buildSettingsWriteArgv('set', { key: KEY, value: '5m', expect: '1m' });
    expect(b).toEqual({ ok: true, argv: ['settings', 'set', KEY, '5m', '--expect', '1m', '--from', 'console'] });
    expect(b.ok && Object.isFrozen(b.argv)).toBe(true);
  });
  it('unset puts --unset where the value was, frozen', () => {
    const b = buildSettingsWriteArgv('set', { key: KEY, unset: true, expect: '1m' });
    expect(b).toEqual({ ok: true, argv: ['settings', 'set', KEY, '--unset', '--expect', '1m', '--from', 'console'] });
    expect(b.ok && Object.isFrozen(b.argv)).toBe(true);
  });
});

describe('buildSettingsWriteArgv: refusals, by word, in order', () => {
  it.each([[undefined], ['apply'], [7], [null], ['Show']])('sub %s is bad-sub', (sub) => {
    expect(buildSettingsWriteArgv(sub, { key: 'bad key' })).toEqual({ ok: false, why: 'bad-sub' });
  });
  it.each([['key', KEY], ['value', 'v'], ['unset', true], ['expect', '']])('show with %s is bad-shape', (f, v) => {
    expect(buildSettingsWriteArgv('show', { [f]: v })).toEqual({ ok: false, why: 'bad-shape' });
  });
  it.each([[undefined], ['ccrc_x'], ['CCRC_'], ['CCRC_a'], ['OTHER_KEY'], [`CCRC_${'A'.repeat(65)}`], ['CCRC_A-B'], ['CCRC_A\n'], [7]])(
    'key %s is bad-key, before any other field', (key) => {
      expect(buildSettingsWriteArgv('set', { key, value: 'v', expect: '' })).toEqual({ ok: false, why: 'bad-key' });
      expect(buildSettingsWriteArgv('set', { key, value: 7, unset: true })).toEqual({ ok: false, why: 'bad-key' });
    });
  it('a key of 1 and of 64 characters after the prefix is fine', () => {
    expect(buildSettingsWriteArgv('set', { key: 'CCRC_A', value: 'v', expect: '' }).ok).toBe(true);
    expect(buildSettingsWriteArgv('set', { key: `CCRC_${'A'.repeat(64)}`, value: 'v', expect: '' }).ok).toBe(true);
  });
  it.each([
    [{ value: 'v', unset: true }], [{}], [{ unset: false }], [{ unset: 'true' }], [{ unset: 1 }], [{ value: 'v', unset: false }],
  ])('%j is bad-shape (both or neither of value and unset)', (f) => {
    expect(buildSettingsWriteArgv('set', { key: KEY, expect: '', ...f })).toEqual({ ok: false, why: 'bad-shape' });
  });
  it('unset undefined with a value is the value form', () => {
    expect(buildSettingsWriteArgv('set', { key: KEY, value: 'v', unset: undefined, expect: '' }).ok).toBe(true);
  });
  it.each([[''], ['-5'], ['--x'], ['a'.repeat(481)], ['a\nb'], ['a\u0000b'], ['a\u007fb'], ['a\u00e9'], [7], [null]])(
    'value %j is bad-value', (value) => {
      expect(buildSettingsWriteArgv('set', { key: KEY, value, expect: '' })).toEqual({ ok: false, why: 'bad-value' });
    });
  it('value bounds: 1 and 480 are fine, a dash inside is fine', () => {
    expect(buildSettingsWriteArgv('set', { key: KEY, value: 'a', expect: '' }).ok).toBe(true);
    expect(buildSettingsWriteArgv('set', { key: KEY, value: 'a'.repeat(480), expect: '' }).ok).toBe(true);
    expect(buildSettingsWriteArgv('set', { key: KEY, value: 'a-b', expect: '' }).ok).toBe(true);
  });
  it.each([[undefined], [7], [null], ['a'.repeat(481)], ['a\nb'], ['\u0001'], ['a\u007f'], ['\u00e9']])('expect %j is bad-expect', (expect_) => {
    expect(buildSettingsWriteArgv('set', { key: KEY, value: 'v', expect: expect_ })).toEqual({ ok: false, why: 'bad-expect' });
    expect(buildSettingsWriteArgv('set', { key: KEY, unset: true, expect: expect_ })).toEqual({ ok: false, why: 'bad-expect' });
  });
  it('expect: empty, 480 and a leading dash are accepted', () => {
    expect(buildSettingsWriteArgv('set', { key: KEY, value: 'v', expect: '' }).ok).toBe(true);
    expect(buildSettingsWriteArgv('set', { key: KEY, value: 'v', expect: 'a'.repeat(480) }).ok).toBe(true);
    expect(buildSettingsWriteArgv('set', { key: KEY, value: 'v', expect: '-1' })).toEqual({
      ok: true, argv: ['settings', 'set', KEY, 'v', '--expect', '-1', '--from', 'console'],
    });
  });
  it('the value is judged before the expect', () => {
    expect(buildSettingsWriteArgv('set', { key: KEY, value: '-x', expect: 7 })).toEqual({ ok: false, why: 'bad-value' });
  });
});

describe('readSettingsWriteAnswer', () => {
  it('reads each arm with its fleetIdentity', () => {
    expect(readSettingsWriteAnswer({ kind: 'exited', code: 1, stdout: 'x', fleetIdentity: FID }))
      .toEqual({ kind: 'exited', code: 1, stdout: 'x', fleetIdentity: FID });
    for (const kind of ['timeout', 'too-large', 'not-started', 'busy']) {
      expect(readSettingsWriteAnswer({ kind, fleetIdentity: null })).toEqual({ kind, fleetIdentity: null });
    }
    expect(readSettingsWriteAnswer({ kind: 'refused', why: 'bad-key', fleetIdentity: FID }))
      .toEqual({ kind: 'refused', why: 'bad-key', fleetIdentity: FID });
  });
  it.each([
    [null], ['x'], [{}], [{ kind: 'exited', code: 0, stdout: '' }], [{ kind: 'exited', code: 0, stdout: '', fleetIdentity: 'nope' }],
    [{ kind: 'exited', code: 256, stdout: '', fleetIdentity: null }], [{ kind: 'exited', code: -1, stdout: '', fleetIdentity: null }],
    [{ kind: 'exited', code: 1.5, stdout: '', fleetIdentity: null }], [{ kind: 'exited', code: 0, stdout: 7, fleetIdentity: null }],
    [{ kind: 'refused', why: 'bad-lane', fleetIdentity: null }], [{ kind: 'refused', fleetIdentity: null }],
    [{ kind: 'nope', fleetIdentity: null }], [{ kind: 'busy', fleetIdentity: 7 }],
  ])('%j is no answer', (raw) => {
    expect(readSettingsWriteAnswer(raw)).toBeNull();
  });
});

describe('readSettingsSetLine', () => {
  it.each([...SETTINGS_SET_WORDS])('reads the word %s', (word) => {
    expect(readSettingsSetLine(`${word}: some sentence here\n`)).toEqual({ kind: 'answer', word, sentence: 'some sentence here' });
  });
  it('an empty stdout is silent', () => {
    expect(readSettingsSetLine('')).toEqual({ kind: 'silent' });
  });
  it.each([['written: a\nmoved: b\n'], ['written: a\n\n'], ['bogus: a\n'], ['written a\n'], ['written:a\n'], ['\n'], ['written: a'], ['written: \n']])(
    '%j is unreadable, and the result holds none of its text', (out) => {
      const r = readSettingsSetLine(out);
      expect(r).toEqual({ kind: 'unreadable' });
      expect(JSON.stringify(r)).not.toContain('bogus');
    });
});

describe('handRepairSentence', () => {
  it('names the key and the plain form, keeps <VALUE> literal', () => {
    const s = handRepairSentence('CCRC_EXAMPLE_KEY');
    expect(s).toContain('CCRC_EXAMPLE_KEY');
    expect(s).toContain('ccrc settings set CCRC_EXAMPLE_KEY <VALUE>');
    expect(s).toMatch(/terminal/);
    expect(s).not.toContain('<KEY>');
  });
});

describe('SETTINGS_SET_WORDS is the verb\'s own', () => {
  it('the words `_settings_set` answers are exactly the list, both directions', () => {
    // The verb is its guards (`_settings_set`) and its core (`_settings_set_core`, which the box-only apply calls too, D-9992):
    // the answers are read from both bodies.
    const bodyOf = (name: string): string => {
      const start = CCRC.indexOf(`\n${name}() {`);
      expect(start, name).toBeGreaterThan(0);
      return CCRC.slice(start, CCRC.indexOf('\n}\n', start));
    };
    const body = bodyOf('_settings_set') + bodyOf('_settings_set_core');
    const used = new Set<string>();
    for (const m of body.matchAll(/_settings_answer ([a-z][a-z-]*) /g)) used.add(m[1]!);
    for (const m of body.matchAll(/\bword=([a-z][a-z-]*)\b/g)) used.add(m[1]!);
    expect([...used].sort()).toEqual([...SETTINGS_SET_WORDS].sort());
  });
});
