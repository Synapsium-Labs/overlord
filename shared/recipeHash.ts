// The recipes' one FNV-1a (Desktop polish wave 198; moved here by own lists W1c's final fix wave). Ring L0, context K (shared
// kernel): a LEAF, it imports nothing, so a result module the console bundles (`ownListsResult.ts`) can hash without pulling
// the frames recipe's draft texts and reducer (`framesCapture.ts`) into the console's module graph.

/** FNV-1a over a string's UTF-16 code units, from `seed`: 32 bits. Pure and the same on every engine (the delivery
 *  recipe's rule, kept beside its own version as that one is). Exported for the frames files' other hash, the shape rule's
 *  (`framesShape.ts`, wave 198), so they keep one copy. */
export function fnv1a(text: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
