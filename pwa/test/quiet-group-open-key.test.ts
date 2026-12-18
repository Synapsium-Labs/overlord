// The browser helper that stores "Not in a programme" open writes under the fold store's own key (desktop polish wave 270,
// K2, review 6306 F1). The key has one definition, in the fold store (`foldState.ts`), and the helper imports it: the first
// case runs the helper's init script here and reads the result back through the store's own reader; the second scans the
// shipped and browser sources so the key is spelled in the fold store alone, which is what catches a helper that goes back
// to a copy of its own while both copies still agree. Unit cases (this folder) stay outside the scan: their stored-format
// pins are deliberate.
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { BrowserContext } from 'playwright-core';
import { openQuietGroup } from '../browser/quietGroupOpen';
import { FOLDED_STORE_KEY, loadFolded, NO_PROGRAMME_FOLD_KEY } from '../src/fleet/foldState';

const KEY_BYTES = 'ccrc.fleet-folded.v1';

describe('the fold store key, one definition (wave 270, K2)', () => {
  beforeEach(() => { window.localStorage.clear(); });

  it('the browser helper stores the quiet group open under the key the fold store reads (wave 270, K2)', async () => {
    const recorded: { fn: (arg: unknown) => void; arg: unknown }[] = [];
    const fake = { addInitScript: async (fn: (arg: unknown) => void, arg: unknown) => { recorded.push({ fn, arg }); } };
    await openQuietGroup(fake as unknown as BrowserContext);
    expect(recorded).toHaveLength(1);
    window.localStorage.clear();
    const [script] = recorded;
    script!.fn(script!.arg);
    expect(loadFolded()).toEqual(new Set([NO_PROGRAMME_FOLD_KEY]));
    // Read through the store's exported key, so the export is the name the helper wrote under.
    expect(FOLDED_STORE_KEY, 'the fold store exports its key').toBe(KEY_BYTES);
    expect(window.localStorage.getItem(FOLDED_STORE_KEY)).not.toBeNull();
  });

  it("the fold store's key is spelled only in the fold store module (wave 270, K2)", () => {
    const PWA = path.join(__dirname, '..');
    const literal = new RegExp(`['"\`]${KEY_BYTES.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`, 'g');
    const spelled = ['src', 'browser'].flatMap((root) => (readdirSync(path.join(PWA, root), { recursive: true }) as string[])
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .flatMap((f) => {
        const text = readFileSync(path.join(PWA, root, f), 'utf8');
        return [...text.matchAll(literal)].map(() => `${root}/${f.split(path.sep).join('/')}`);
      }));
    expect(spelled, `${KEY_BYTES}: spelled once, in the fold store`).toEqual(['src/fleet/foldState.ts']);
  });
});
