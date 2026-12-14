// Settings plan 2026-12-13, wave S2, Task 4: the writers census. Every registered writer's path is a `writable` catalogue
// entry's own path, so no writer can register a `never` or `read-only` key; `registerSettingWriters` is the one way a writer
// joins the table the composition root hands Apply. Neutral names only: this repository is public.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SETTINGS_CATALOGUE } from '../../shared/settingsCatalogue.js';
import { registerSettingWriters, type SettingWriter } from '../src/settings/ports.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVER_SRC = readFileSync(path.join(REPO, 'server', 'src', 'server.ts'), 'utf8');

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
  it('server.ts never sets a writer on the table by hand', () => {
    expect(SERVER_SRC).toContain('const settingWriters = new Map<string, SettingWriter>();');
    expect(SERVER_SRC).not.toMatch(/settingWriters\.set\(/);
  });
});
