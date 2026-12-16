// The production binding of the own-lists recipe version (Overlord own lists W2, final review Minor 1): the lane sends an
// own-lists job only when `deps.ownListsRecipeVersion` is set (`buildCaptureLane.ts#ownListsPass`), so the one line of the
// composition root that sets it is what turns the feature on. Read through the parsed-source helper's text, never a plain
// file read, with comments removed; a bracket, `Object.assign` or destructured form is not seen.
import { describe, expect, it } from 'vitest';
import { parsedFile } from './scan/symbols.js';
import { walkSrc } from './rings/walkSrc.js';

const INDEX = 'server/src/index.ts';
/** An assignment of the dependency's field (`x.ownListsRecipeVersion = …`), not a property key, a type member or a comparison. */
const ASSIGNS = /\.ownListsRecipeVersion\s*=(?![=>])/g;
/** The file's text less its comments, so a commented-out assignment is not counted as the binding. */
const codeOf = (file: string): string => parsedFile(file).text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const assignmentsIn = (file: string): number => (codeOf(file).match(ASSIGNS) ?? []).length;

describe('the own-lists recipe version is bound in the composition root, in one place', () => {
  it('server/src/index.ts assigns deps.ownListsRecipeVersion exactly once, from the shared recipe version', () => {
    expect(assignmentsIn(INDEX)).toBe(1);
    expect(codeOf(INDEX)).toMatch(/deps\.ownListsRecipeVersion\s*=\s*ownListsRecipeVersion\s*;/);
  });
  it('no other server source assigns it', () => {
    const files = walkSrc({ roots: ['server/src'], min: 100 }).filter((f) => f !== INDEX);
    expect(files.filter((f) => assignmentsIn(f) > 0)).toEqual([]);
  }, 60_000); // parses every server source
});
