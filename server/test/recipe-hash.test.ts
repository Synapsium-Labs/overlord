// Characterization of the recipes' FNV-1a and the two recipe versions it makes (own lists W1c final fix wave, finding I2).
// `fnv1a` moves from `shared/framesCapture.ts` to the leaf `shared/recipeHash.ts` so the own-lists result, which the console
// bundles, does not pull the frames recipe's draft texts and reducer into the console. This file is green on the old code and
// on the move: the outputs and the two versions never change with where the hash lives.
import { describe, expect, it } from 'vitest';
import { FRAMES_RECIPE_VERSION, fnv1a } from '../../shared/framesCapture.js';
import { ownListsRecipeVersion } from '../../shared/ownListsResult.js';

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
  it('the two recipe versions are what they were (a moved hash changes neither)', () => {
    expect(FRAMES_RECIPE_VERSION).toBe('f8fec5d143bee0ed');
    expect(ownListsRecipeVersion).toBe('a7078779d1f6e965');
  });
});
