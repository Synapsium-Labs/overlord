// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.3): what the staging run reads out of
// a slot, over files of several shapes, because the real CLI's are not measured; and the words a report may carry out of one.
import { chmodSync, mkdirSync, readFileSync, readlinkSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readTwgStagingInput, twgGrantMayRemain, twgHoldsEntered, twgStagingInputText, type TwgStagingStart } from '../../shared/twgStaging.js';
import { copyTwgSlot, makeTwgDue, twgSignedInFacts, twgSlotFiles, twgSlotListed, twgSlotListing, twgTokenMark } from '../src/kit/twgStagingSlot.js';
import { twgTraceMasked } from '../src/kit/twgStagingLauncher.js';
import { mkTmp } from './tmpHelpers.js';

const START: TwgStagingStart = { run: 'full', site: 'project-a.atlassian.net', project: 'PROJA', space: '4242424242', hidden: 'PROJB-7' };
const NOW = Date.parse('2026-12-23T12:00:00Z');

function slotOf(files: Record<string, unknown>, mode = 0o600): string {
  const slot = mkTmp('ccrc-twg-slot-');
  for (const d of ['home', 'config', 'cache', 'tmp', 'bin']) mkdirSync(path.join(slot, d), { mode: 0o700 });
  for (const [f, v] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(slot, f)), { recursive: true });
    writeFileSync(path.join(slot, f), typeof v === 'string' ? v : JSON.stringify(v));
    chmodSync(path.join(slot, f), mode);
  }
  return slot;
}

describe('making a token due', () => {
  it('sets the expiry beside a token to the past in the form it had, keeps the file\'s mode and every other value, and says that it did', () => {
    const forms: [unknown, unknown][] = [
      [NOW + 3600_000, NOW - 3600_000], [Math.floor(NOW / 1000) + 3600, NOW / 1000 - 3600], [String(Math.floor(NOW / 1000) + 3600), String(NOW / 1000 - 3600)],
      ['2026-12-23T13:00:00.000Z', '2026-12-23T11:00:00.000Z'],
    ];
    for (const key of ['expires_at', 'expiresAt', 'access_token_expires_at', 'expiry']) for (const [was, is] of forms) {
      const slot = slotOf({ 'config/a.conf': { deep: [{ access_token: 'a', refresh_token: 'r', [key]: was, created: 1 }] } });
      expect(makeTwgDue(slot, NOW), key).toBe(true);
      expect(JSON.parse(readFileSync(path.join(slot, 'config', 'a.conf'), 'utf8')), `${key} ${String(was)}`).toEqual({ deep: [{ access_token: 'a', refresh_token: 'r', [key]: is, created: 1 }] });
      expect(statSync(path.join(slot, 'config', 'a.conf')).mode & 0o777).toBe(0o600);
    }
  });
  it('says no, and writes nothing, for a token with no expiry, an expiry that is no time, and an expiry with no token beside it', () => {
    for (const v of [{ access_token: 'a' }, { access_token: 'a', expires_at: 3600 }, { access_token: 'a', expires_at: 'soon' }, { expires_at: NOW, name: 'a' }, { t: { access_token: 'a' }, expires_at: NOW }]) {
      const slot = slotOf({ 'config/a.json': v });
      expect(makeTwgDue(slot, NOW), JSON.stringify(v)).toBe(false);
      expect(JSON.parse(readFileSync(path.join(slot, 'config', 'a.json'), 'utf8'))).toEqual(v);
    }
  });
  it('marks a slot by its tokens: a new one changes the mark, the expiry alone does not, and no token has none', () => {
    const mark = (v: unknown): string | null => twgTokenMark(slotOf({ 'config/a.json': v }));
    expect(mark({ access_token: 'a', expires_at: 1 })).toBe(mark({ access_token: 'a', expires_at: 2 }));
    expect(mark({ access_token: 'a' })).not.toBe(mark({ access_token: 'b' }));
    expect(mark({ refresh_token: 'a' })).toBeNull();
    expect(mark({ access_token: 'a' })).not.toContain('a'.repeat(2) + '"');
  });
});

describe('a slot\'s files', () => {
  it('copies the CLI\'s own folders and neither the binary nor the calls\' folders, a link as a link', () => {
    const [from, to] = [slotOf({ 'config/a.json': { access_token: 'a' }, 'bin/9/twg': 'x', 'tmp/call/x': 'x' }), slotOf({})];
    symlinkSync('../config/a.json', path.join(from, 'home', 'now'));
    copyTwgSlot(from, to);
    // as it was written: made absolute, it would lead back into the first slot
    expect(readlinkSync(path.join(to, 'home', 'now'))).toBe('../config/a.json');
    expect(twgSlotFiles(to)).toEqual(['config/a.json']);
    expect(twgTokenMark(to)).toBe(twgTokenMark(from));
  });
  it('lists names, modes and key names with the site, a profile\'s name and anything else that could name someone masked', () => {
    const slot = slotOf({
      'config/auth_work.conf': { access_token: 'a', 'project-a.atlassian.net': { ok: 1 }, 'user@example.invalid': 1, abcd1234: 1, '4242424242': 1 },
      'config/profiles.json': { profiles: [{ name: 'work', site: START.site, scopes: ['a', 'b'] }] },
      'home/project-a.atlassian.net/index.txt': 'token = x\nQUJDREVGRkg=\n',
    });
    chmodSync(path.join(slot, 'home', 'project-a.atlassian.net', 'index.txt'), 0o644);
    const listed = twgSlotListing(slot, START);
    expect(listed).toEqual([
      // the one another user could read comes first, so a list cut at its bound never leaves it out
      { file: 'home/<site>/index.txt', mode: '644', keys: ['token'] },
      { file: 'config/auth_<profile>.conf', mode: '600', keys: ['<other>', '<site>', 'access_token', 'ok'] },
      { file: 'config/profiles.json', mode: '600', keys: ['name', 'profiles', 'scopes', 'site'] },
    ]);
    expect(twgHoldsEntered(listed, START)).toBe(false);
    expect(twgSignedInFacts(slot)).toEqual({ sites: 1, scopes: 2 });
    expect(twgSignedInFacts(slotOf({ 'config/a.json': { access_token: 'a' } }))).toEqual({ sites: null, scopes: null });
  });
  it('makes one list of several: a repeated entry once, another mode or key of the same file beside it, and a readable file never left out at the bound', () => {
    const f = (file: string, mode = '600', keys: string[] = []) => ({ file, mode, keys });
    expect(twgSlotListed([f('config/a'), f('config/b'), f('config/a'), f('config/a', '600', ['k'])])).toEqual([f('config/a'), f('config/b'), f('config/a', '600', ['k'])]);
    // Readable at one listing and tightened by the next, or the other way round: both stand, the readable one first.
    for (const modes of [['644', '600'], ['600', '644']]) expect(twgSlotListed(modes.map((m) => f('config/a', m, ['k'])))).toEqual([f('config/a', '644', ['k']), f('config/a', '600', ['k'])]);
    const many = twgSlotListed([...Array.from({ length: 300 }, (_, n) => f(`config/${String(n)}`)), f('config/a', '644')]);
    expect(many).toHaveLength(256);
    expect(many[0]).toEqual(f('config/a', '644'));
  });
});

describe('what a report may say', () => {
  it('a site is written as one word, and a host that repeats an entered value or is no host is counted, never written', () => {
    const seen = { state: 'complete' as const, hosts: [START.site, 'api.atlassian.com', `x.${START.site}`, 'proja-1.example.invalid', 'PROJA.example', 'bad host'], unnamed: 1, outside: 0 };
    expect(twgTraceMasked(seen, START)).toEqual({ ...seen, hosts: ['<site>', 'api.atlassian.com', 'proja-1.example.invalid'], unnamed: 4 });
  });
  it('a grant may remain with no report, with a slot that did not answer, and with a sign-in no slot answered for', () => {
    const signIn = { completed: true, sites: 1, scopes: 1, processLeft: false };
    const out = (answered: boolean) => ({ slot: 'first' as const, answered, exit: answered ? 0 : null });
    expect(twgGrantMayRemain(null)).toBe(true);
    // An empty list is not signed out, unless nothing ever signed in.
    expect(twgGrantMayRemain({ signIn, logout: [] })).toBe(true);
    expect(twgGrantMayRemain({ signIn: { ...signIn, completed: false }, logout: [] })).toBe(false);
    expect(twgGrantMayRemain({ signIn, logout: [out(true), out(false)] })).toBe(true);
    expect(twgGrantMayRemain({ signIn, logout: [out(true)] })).toBe(false);
  });
  it('the unit\'s input keeps the five values, the run kind among them, and refuses a project, a space or a hidden key not of its form', () => {
    for (const run of ['full', 'limited'] as const) expect(readTwgStagingInput(twgStagingInputText({ ...START, run }))).toEqual({ ...START, run });
    const bad: Partial<Record<keyof TwgStagingStart, string>>[] = [
      { project: 'proja' }, { project: 'PROJA" OR 1=1' }, { project: 'PROJA\nsite\tevil.atlassian.net' }, { project: '' }, { space: 'abc' }, { space: '-1' }, { hidden: 'PROJB' }, { hidden: 'PROJB-7 --help' },
      { site: 'evil.example' }, { site: 'a.b.atlassian.net' }, { run: 'both' },
    ];
    for (const over of bad) expect(readTwgStagingInput(Object.entries({ ...START, ...over }).map(([k, v]) => `${k}\t${v}\n`).join('')), JSON.stringify(over)).toBeNull();
  });
});
