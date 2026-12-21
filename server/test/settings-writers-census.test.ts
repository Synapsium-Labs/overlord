// Settings plan 2026-12-13, wave S2, Task 4: the writers census. Every registered writer's path is a `writable` catalogue
// entry's own path, so no writer can register a `never` or `read-only` key; `registerSettingWriters` is the one way a writer
// joins the table the composition root hands Apply. Neutral names only: this repository is public.
import { describe, expect, it } from 'vitest';
import { SETTINGS_CATALOGUE } from '../../shared/settingsCatalogue.js';
import { registerSettingWriters, type SettingWriter } from '../src/settings/ports.js';
import { parseSource } from './scan/parse.js';
import { callsIn, symbolOf } from './scan/symbols.js';

const W: SettingWriter = {
  check: async () => ({ refusal: null, warning: null }), stepUp: () => false, write: async () => ({ kind: 'applied' }),
};
const one = (p: string) => new Map([[p, W]]);
const firstOf = (write: string) => SETTINGS_CATALOGUE.find((e) => e.write === write)!.path;

describe('registerSettingWriters admits only writable catalogue entries', () => {
  it('accepts a writable entry\'s own path, a placeholder pattern included', () => {
    const into = new Map<string, SettingWriter>();
    registerSettingWriters(into, one('retiring.automation.rollIdle'));
    registerSettingWriters(into, one('decisionModel.gates.<row>'));
    expect([...into.keys()]).toEqual(['retiring.automation.rollIdle', 'decisionModel.gates.<row>']);
  });
  it('refuses a never entry, a read-only entry, an unknown path and one instance of a pattern, adding nothing', () => {
    for (const p of [firstOf('never'), firstOf('read-only'), 'fleet.nothing', 'decisionModel.gates.scope.widens']) {
      const into = new Map<string, SettingWriter>();
      expect(() => registerSettingWriters(into, one(p)), p).toThrow();
      expect(into.size).toBe(0);
    }
  });
  it('refuses a path registered twice', () => {
    const into = new Map<string, SettingWriter>();
    registerSettingWriters(into, one('retiring.automation.rollIdle'));
    expect(() => registerSettingWriters(into, one('retiring.automation.rollIdle'))).toThrow(/twice/);
  });
});

describe('the composition root adds writers only through registerSettingWriters', () => {
  // Keyed on the composition root's own symbol (scan/symbols.ts), not a literal read of the file (advance-switches' ratchet).
  it('server.ts never sets a writer on the table by hand, and registers roll idle\'s through the one door', () => {
    const calls = callsIn(symbolOf('server/src/server.ts', 'buildServer')).map((c) => c.callee);
    expect(calls.filter((c) => c.startsWith('settingWriters.'))).toEqual([]);
    expect(calls).toContain('registerSettingWriters');
    expect(calls).toContain('rollIdleWriters');
  });
  it('S3\'s writers reach the table through the one door: the coordination routes\', renewal\'s and the update intent\'s', () => {
    const added = parseSource(symbolOf('server/src/server.ts', 'buildServer').text, 'census-source.ts').calls
      .filter((c) => c.callee === 'registerSettingWriters').map((c) => (c.args[1]?.text ?? '').trim());
    expect(added).toContain('coordRoutes.settingWriters');
    expect(added.some((a) => a.startsWith('renewalSettingWriters('))).toBe(true);
    expect(added.some((a) => a.startsWith('updateIntentWriters('))).toBe(true);
  });
  it('S4\'s writers reach the table through the one door: the accounts\', the pools\' and the linking door\'s', () => {
    const added = parseSource(symbolOf('server/src/server.ts', 'buildServer').text, 'census-source.ts').calls
      .filter((c) => c.callee === 'registerSettingWriters').map((c) => (c.args[1]?.text ?? '').trim());
    for (const factory of ['accountSettingWriters(', 'poolSettingWriters(', 'linkingSettingWriters(']) {
      expect(added.some((a) => a.startsWith(factory)), factory).toBe(true);
    }
  });
  it('Apply is handed the one map registerSettingWriters fills, never an inline or second map', () => {
    expect(writersTableFaults(symbolOf('server/src/server.ts', 'buildServer').text)).toEqual([]);
  });
});

/** The faults in how a source hands Apply its writer table: the `writers:` value of `registerSettingsApplyRoutes` must be
 *  a name that `registerSettingWriters` fills and that is bound once, by one `new Map`; no other map of writers
 *  (a `new Map` typed `SettingWriter`, or a `new Map` inside the Apply call) may exist. Text-level, because `new` is not a call to the scanner. */
function writersTableFaults(text: string): string[] {
  const faults: string[] = [];
  const calls = parseSource(text, 'census-source.ts').calls;
  const apply = calls.filter((c) => c.callee === 'registerSettingsApplyRoutes');
  const fills = calls.filter((c) => c.callee === 'registerSettingWriters').map((c) => (c.args[0]?.text ?? '').trim());
  if (apply.length !== 1) return [`expected one registerSettingsApplyRoutes call, found ${apply.length}`];
  const given = /\bwriters\s*:\s*([^,}]+)/.exec(apply[0]!.args.map((a) => a.text).join(','))?.[1]?.trim() ?? null;
  if (given === null) return ['the Apply call has no `writers:` value'];
  if (!/^[A-Za-z_$][\w$]*$/.test(given)) faults.push(`writers: is \`${given}\`, not the registered table's name`);
  else {
    if (fills.length === 0 || fills.some((f) => f !== given)) faults.push(`registerSettingWriters fills ${JSON.stringify(fills)}, not \`${given}\``);
    const binds = text.match(new RegExp(`\\b(?:const|let|var)\\s+${given}\\b[^=;]*=\\s*new\\s+Map\\b`, 'g')) ?? [];
    if (binds.length !== 1) faults.push(`\`${given}\` is bound by ${binds.length} new Map expressions, not one`);
  }
  if ((text.match(/new\s+Map\s*<[^>]*SettingWriter/g) ?? []).length > 1) faults.push('a second new Map of SettingWriter');
  if (/\bnew\s+Map\b/.test(apply[0]!.args.map((a) => a.text).join(','))) faults.push('a new Map inside the Apply call');
  return faults;
}

describe('the writers-table census catches the shapes it exists for (control)', () => {
  const good = `function buildServer() {
    const settingWriters = new Map<string, SettingWriter>();
    registerSettingWriters(settingWriters, rollIdleWriters({}));
    registerSettingsApplyRoutes(app, { read, writers: settingWriters, gate });
  }`;
  it('passes the one-table shape', () => { expect(writersTableFaults(good)).toEqual([]); });
  it('reports a map built inline in the Apply call', () => {
    const bad = good.replace('writers: settingWriters', 'writers: new Map([["a", w]])');
    expect(writersTableFaults(bad).length).toBeGreaterThan(0);
  });
  it('reports a second map of writers filled by hand and handed to Apply', () => {
    const bad = good.replace('const settingWriters', 'const other = new Map<string, SettingWriter>(); other.set("a", w);\n    const settingWriters')
      .replace('writers: settingWriters', 'writers: other');
    expect(writersTableFaults(bad).length).toBeGreaterThan(0);
  });
  it('reports a second typed map beside the registered one', () => {
    const bad = good.replace('registerSettingWriters(', 'const extra = new Map<string, SettingWriter>();\n    registerSettingWriters(');
    expect(writersTableFaults(bad)).toContain('a second new Map of SettingWriter');
  });
});
