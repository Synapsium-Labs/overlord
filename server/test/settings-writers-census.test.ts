// Settings plan 2026-12-13, wave S2, Task 4: the writers census. Every registered writer's path is a `writable` catalogue
// entry's own path, so no writer can register a `never` or `read-only` key; `registerSettingWriters` is the one way a writer
// joins the table the composition root hands Apply. Neutral names only: this repository is public.
import { describe, expect, it } from 'vitest';
import { SETTINGS_CATALOGUE } from '../../shared/settingsCatalogue.js';
import { registerSettingWriters, type SettingWriter } from '../src/settings/ports.js';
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
});
