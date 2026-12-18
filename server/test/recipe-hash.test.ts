// The recipes' FNV-1a, the two recipe versions it makes and the console's module graph (own lists W1c final fix wave, finding I2).
// `fnv1a` lives in the leaf `shared/recipeHash.ts` so the own-lists result, which the console bundles, does not pull the frames
// recipe's draft texts and reducer into the console. This file pins the hash's outputs and the frames and own-lists versions'
// values: a version is moved on purpose, in the commit that changes a recipe input, and this pin moves with it.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FRAMES_RECIPE_VERSION } from '../../shared/framesCapture.js';
import { ownListsRecipeVersion } from '../../shared/ownListsResult.js';
import { fnv1a } from '../../shared/recipeHash.js';

const SHARED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'shared');

/** The `./x.js` siblings a shared file imports (value or type, `import` or `export ... from`), read as text. */
function siblingsOf(file: string): string[] {
  const text = readFileSync(path.join(SHARED, `${file}.ts`), 'utf8');
  return [...text.matchAll(/(?:from|import)\s+'\.\/([^']+)\.js'/g)].map((m) => m[1]!);
}

/** Every file `file` reaches through siblings, itself included. */
function reach(file: string): Set<string> {
  const seen = new Set<string>();
  const walk = (f: string): void => { if (seen.has(f)) return; seen.add(f); siblingsOf(f).forEach(walk); };
  walk(file);
  return seen;
}

describe('the recipes\' FNV-1a', () => {
  it('is FNV-1a over the UTF-16 code units from the seed, 32 bits', () => {
    expect(fnv1a('', 0x811c9dc5)).toBe(0x811c9dc5);
    expect(fnv1a('a', 0x811c9dc5)).toBe(0xe40c292c);
    expect(fnv1a('foobar', 0x811c9dc5)).toBe(0xbf9cf968);
    expect(fnv1a('foobar', 0x9e3779b9)).toBe(fnv1a('foobar', 0x9e3779b9));
    expect(fnv1a('foobar', 0x9e3779b9)).not.toBe(fnv1a('foobar', 0x811c9dc5));
    // A code unit above one byte is hashed whole (no UTF-8 step).
    expect(fnv1a('é', 0x811c9dc5)).not.toBe(fnv1a('Ã©', 0x811c9dc5));
    expect(fnv1a('x', 0xffffffff + 1)).toBe(fnv1a('x', 0));
  });
  it('the frames and own-lists recipe versions have the values pinned here (moved on purpose when a recipe input changes)', () => {
    // Moved once by wave 258's seven heavy-bar probes (it was f8fec5d143bee0ed); the shape version did not move.
    // Moved once by wave 267's six probes, four and then two from its fix round 1 (it was 398707bad9712e6e on main, and
    // 8164e5b045eb0494 at the wave's first head); the shape version did not move.
    expect(FRAMES_RECIPE_VERSION).toBe('2b6c3cf228001afe');
    expect(ownListsRecipeVersion).toBe('e90adc903c5b747c');
  });
});

describe('the console\'s module graph', () => {
  it('recipeHash.ts is a leaf: it imports nothing', () => {
    expect(siblingsOf('recipeHash')).toEqual([]);
    expect(readFileSync(path.join(SHARED, 'recipeHash.ts'), 'utf8')).not.toMatch(/^\s*import\b/m);
  });
  it('ownListsResult.ts, which the console bundles, never reaches framesCapture.ts (the frames recipe\'s drafts and reducer) through its siblings', () => {
    const reached = reach('ownListsResult');
    expect(reached.has('recipeHash')).toBe(true);
    expect(reached.has('framesCapture')).toBe(false);
    expect(reached.has('framesReduce')).toBe(false);
  });
});
