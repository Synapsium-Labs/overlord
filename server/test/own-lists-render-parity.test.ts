// TWO SPELLINGS, ONE RULE: `ccd/ccd`'s `PROFILE_ROW_JQ` (the fleet's launch row renderer) and
// `shared/ownListsLaunch.ts#renderLaunchRow` (the test box's, in another process on a host with no `ccd` and no bash) render a
// role's launch row for a capture (`sf=1`, `am=""`, `cw=""`). This file RUNS the jq over every own-lists role's row and over
// rows edited from them, and requires the same settings (to the byte), the same environment words, the same flag line and the
// same remote-control word, and that both refuse the same malformed rows. The jq program is cut out of `ccd/ccd` as text and
// written to this file's temp directory, so a measured mutant is planted in the copy, never in the tracked file.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { launchRowOf } from '../../shared/launchRow.js';
import { OWN_LISTS_ROLES } from '../../shared/ownListsResult.js';
import { ccdFlagLine, renderLaunchRow } from '../../shared/ownListsLaunch.js';
import { mkTmp } from './tmpHelpers.js';
import { CCD } from './ccdWsHelpers.js';

const US = '\u001f';
const haveJq = spawnSync('jq', ['--version']).status === 0;

/** The `PROFILE_ROW_JQ='…'` literal's text, which is a single-quoted shell word with no quote inside it (the program spells
 *  a quote `'`). Throws loudly unless the literal stands exactly once. */
function profileRowJq(ccdText: string): string {
  const open = /^PROFILE_ROW_JQ='/gm;
  const starts = [...ccdText.matchAll(open)];
  if (starts.length !== 1) throw new Error(`PROFILE_ROW_JQ literal found ${starts.length} times in ccd/ccd, expected exactly once`);
  const from = starts[0]!.index! + starts[0]![0].length;
  const to = ccdText.indexOf("'", from);
  if (to < 0) throw new Error('PROFILE_ROW_JQ literal is not closed');
  return ccdText.slice(from, to);
}

type Row = Record<string, unknown>;
let dir = '';
let program = '';

interface JqOut { readonly refused: true }
interface JqRow { readonly refused: false; readonly settings: string; readonly env: string; readonly flags: string; readonly remoteControl: string }

function jqRender(role: string, row: unknown): JqOut | JqRow {
  const r = spawnSync('jq', ['-r', '--arg', 'r', role, '--arg', 'am', '', '--arg', 'cw', '', '--arg', 'sf', '1', '-f', program],
    { encoding: 'utf8', input: JSON.stringify({ [role]: row }) });
  if (r.status !== 0) {
    if (!/malformed row/.test(r.stderr)) throw new Error(`jq failed for another reason (${r.status}): ${r.stderr}`);
    return { refused: true };
  }
  const parts = r.stdout.replace(/\n$/, '').split(US);
  if (parts.length !== 4) throw new Error(`jq printed ${parts.length} fields, expected 4`);
  return { refused: false, settings: parts[0]!, env: parts[1]!, flags: parts[2]!, remoteControl: parts[3]! };
}

beforeAll(() => {
  dir = mkTmp('own-lists-render-parity-');
  program = path.join(dir, 'profile-row.jq');
  writeFileSync(program, profileRowJq(readFileSync(CCD, 'utf8')));
});

const rowOf = (role: (typeof OWN_LISTS_ROLES)[number]): Row => launchRowOf(role);
const withAgents = (): Row => {
  const role = OWN_LISTS_ROLES.find((r) => (launchRowOf(r).flags as string[]).includes('--agents'));
  if (role === undefined) throw new Error('no own-lists role has an --agents flag');
  return rowOf(role);
};
const edited = (f: (r: Row) => void): Row => { const r = structuredClone(withAgents()); f(r); return r; };
const flagsOf = (r: Row): string[] => r.flags as string[];

const EDITED: { readonly name: string; readonly row: Row }[] = [
  { name: 'a row with no --agents', row: edited((r) => { const f = flagsOf(r); const i = f.indexOf('--agents'); r.flags = f.slice(0, i); }) },
  { name: 'a row with extra env words', row: edited((r) => { r.env = { ...(r.env as Row), CLAUDE_CODE_EXTRA_ONE: '1', CLAUDE_CODE_EXTRA_TWO: 'a.b_c-d' }; }) },
  { name: 'an off auto memory', row: edited((r) => { r.autoMemory = 'off'; }) },
  { name: 'a switch auto memory', row: edited((r) => { r.autoMemory = 'switch'; }) },
  { name: 'a nested settings and surfaceSettings overlap', row: edited((r) => {
    r.settings = { a: 1, nested: { keep: 'l', over: 'l', deep: { x: 1, y: [1, 2] } }, scalar: { was: 'object' }, list: [1, 2, 3] };
    r.surfaceSettings = { b: 2, nested: { over: 'r', add: 'r', deep: { y: [9], z: 3 } }, scalar: 5, list: [4], a: 'right' };
  }) },
  { name: 'settings with a DEL and a non-ASCII word', row: edited((r) => { r.settings = { a: 'x\u007fy', b: 'café' }; r.surfaceSettings = {}; }) },
  { name: 'remoteControl on', row: edited((r) => { r.remoteControl = 'on'; }) },
  { name: 'empty flags and env', row: edited((r) => { r.flags = []; r.env = {}; }) },
  { name: 'an --agents value with a space and braces', row: edited((r) => { r.flags = ['--agents', '{"a": {"d": "x y"}}', '--tools', 'Read,Grep']; }) },
  { name: 'an --agents value as the last word', row: edited((r) => { r.flags = ['--tools', 'Read', '--agents', '{}']; }) },
];

const REFUSED: { readonly name: string; readonly row: unknown }[] = [
  { name: 'an --agents value with a quote', row: edited((r) => { r.flags = ['--agents', `{"a":"b'c"}`]; }) },
  { name: 'an --agents value with a control character', row: edited((r) => { r.flags = ['--agents', '{"a":"b\u0007c"}']; }) },
  { name: 'an env value with a space', row: edited((r) => { r.env = { CLAUDE_CODE_A: 'a b' }; }) },
  { name: 'an env value with a trailing newline', row: edited((r) => { r.env = { CLAUDE_CODE_A: '1\n' }; }) },
  { name: 'an env value that is not a string', row: edited((r) => { r.env = { CLAUDE_CODE_A: 1 }; }) },
  { name: 'an env key that is not a CLAUDE_CODE_ name', row: edited((r) => { r.env = { HOME: '1' }; }) },
  { name: 'a flag with a space', row: edited((r) => { r.flags = ['--a b']; }) },
  { name: 'a non-string flag', row: edited((r) => { r.flags = ['--a', 1]; }) },
  { name: 'an autoMemory that is neither word', row: edited((r) => { r.autoMemory = 'on'; }) },
  { name: 'a remoteControl that is neither word', row: edited((r) => { r.remoteControl = 'maybe'; }) },
  { name: 'a surfaceSettings that is not an object', row: edited((r) => { r.surfaceSettings = []; }) },
  { name: 'a compactionSettings that is not an object', row: edited((r) => { r.compactionSettings = 'x'; }) },
  { name: 'a settings that is not an object', row: edited((r) => { r.settings = null; }) },
  { name: 'a flags that is not an array', row: edited((r) => { r.flags = 'x'; }) },
  { name: 'a row that is null', row: null },
  { name: 'a row that is an array', row: [] },
];

function expectSame(role: string, row: unknown): void {
  const mine = renderLaunchRow(row);
  const theirs = jqRender(role, row);
  if (theirs.refused) { expect(mine).toBeNull(); return; }
  expect(mine).not.toBeNull();
  const m = mine!;
  expect(m.settingsText).toBe(theirs.settings);
  expect(m.env.map(([k, v]) => `${k}=${v}`).join(' ')).toBe(theirs.env);
  expect(ccdFlagLine(m.flags)).toBe(theirs.flags);
  expect(m.remoteControl).toBe(theirs.remoteControl);
}

// Not behind the jq gate: finding the literal needs no jq, so a box without it still pins the one copy.
describe('the program literal', () => {
  it('finds the program literal exactly once in ccd/ccd', () => {
    expect(profileRowJq(readFileSync(CCD, 'utf8')).startsWith('.[$r] as $x')).toBe(true);
    expect(() => profileRowJq('nothing here')).toThrow(/found 0 times/);
    expect(() => profileRowJq("PROFILE_ROW_JQ='a'\nPROFILE_ROW_JQ='b'")).toThrow(/found 2 times/);
  });
});

describe.skipIf(!haveJq)('the two launch row renderers agree', () => {
  it('covers at least one own-lists role', () => { expect(OWN_LISTS_ROLES.length).toBeGreaterThan(0); });
  for (const role of OWN_LISTS_ROLES) {
    it(`renders the ${role} row alike`, () => { expectSame(role, rowOf(role)); });
  }
  for (const c of EDITED) {
    it(`renders ${c.name} alike`, () => { expectSame('worker', c.row); });
  }
  for (const c of REFUSED) {
    it(`both refuse ${c.name}`, () => {
      expect(jqRender('worker', c.row).refused).toBe(true);
      expect(renderLaunchRow(c.row)).toBeNull();
    });
  }
  it('the table is not vacuous: the cases do not all render alike, and the refusals are refusals', () => {
    const rendered = new Set([...OWN_LISTS_ROLES.map(rowOf), ...EDITED.map((c) => c.row)].map((r) => JSON.stringify(jqRender('worker', r))));
    expect(rendered.size).toBeGreaterThanOrEqual(2);
    expect(rendered.has(JSON.stringify({ refused: true }))).toBe(false);
    expect(REFUSED.length).toBeGreaterThanOrEqual(6);
  });
});
