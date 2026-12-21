// The Overlord's own lists have ONE reader (Overlord own lists W3, the reader switch; spec 2026-12-14-overlord-own-lists-capture-design.md
// sections 4.3 and 8). Before the switch the release carried a hard-coded constant that listed no build; now the own-lists table,
// read through `continuity/overlordExpectedSurface.ts#overlordExpectedSurface`, is the only source, and every caller that needs the
// Overlord's expected surface goes through that helper. Four arms, each over parsed source (`scan/parse.ts`, `scan/symbols.ts`),
// never a literal text pin over a `server/src` file, each with a planted-path CONTROL that reds:
//   (a) the retired constant is named in no `server/src` or `shared` file;
//   (b) `expectedSurfaceOf` is called only in the helper (its definition file names it, and calls nothing);
//   (c) `claudeBuildOwnLists`, the store's read, is read only by the helper (its definition and the store's facade method name it);
//   (d) `ownListsServedOf`, the one rule that builds the lists from the table's rows, is named in `server/src` only by the store's
//       adapter that serves `claudeBuildOwnLists` (review 6176 F6): the rows are readable by design (the builds read and the lane
//       use them), so without (d) a new caller could build the lists from `claudeBuildOwnListRows()` past (a) to (c).
// What the four pin together: in `server/src`, the Overlord's own lists are built only by the store's adapter, read only through
// the helper, and turned into an expected surface only by the helper. Neither `shared` nor `pwa` is in (b) to (d).
// KNOWN WIDTH: syntax only, no type checker. A call through a computed member name or an element access is outside the call
// scan; the alias-aware reference scan below catches an import renamed with `as`, but not a function value copied onto an object
// under another name and called from there.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ALL, ccrcRoot, rel } from './helpers.js';
import { identifierReferences, parseSource, type ParsedFile } from '../scan/parse.js';
import { parsedFile } from '../scan/symbols.js';

const SRC = ALL.map(rel).filter((f) => f.startsWith('server/src/'));
const SRC_AND_SHARED = ALL.map(rel).filter((f) => f.startsWith('server/src/') || f.startsWith('shared/'));

const HELPER = 'server/src/continuity/overlordExpectedSurface.ts';
const SURFACE_DEFINITION = 'server/src/continuity/sandboxCheck.ts';
const READ_FACADE = 'server/src/coord/store.ts';
const READ_DEFINITION = 'server/src/coord/claudeBuildOwnListsStore.ts';

const textOf = (f: string): string => readFileSync(path.join(ccrcRoot, f), 'utf8');
/** The files of `files` whose text spells `name` at all: the parse below decides what that spelling is, so this only spares
 *  parsing the whole tree, which a loaded box cannot do inside a test's timeout. (An identifier written with a unicode escape
 *  is outside it: KNOWN WIDTH.) */
const mentioning = (files: readonly string[], name: string): string[] => files.filter((f) => textOf(f).includes(name));
/** Every reference to `name` in `text` (an identifier, any role; an import's local alias too), comments and strings not counted. */
const referencesIn = (text: string, file: string, name: string): number => identifierReferences(text, file, new Set([name])).length;
/** Every call of `name` (`f(…)` or `x.f(…)`) in a parsed file. */
const callsOf = (p: ParsedFile, name: string): number => p.calls.filter((c) => c.name === name).length;

/** The files of `files` outside `homes` that count at least one hit by `hits`. */
const outside = (files: readonly string[], homes: readonly string[], hits: (f: string) => number): string[] =>
  files.filter((f) => !homes.includes(f) && hits(f) > 0).sort();

describe('(a) the retired own-lists constant is named nowhere', () => {
  const NAME = 'CLAUDE_CODE_OWN_LISTS';
  it('no server/src or shared file names it', () => {
    expect(outside(mentioning(SRC_AND_SHARED, NAME), [], (f) => referencesIn(textOf(f), f, NAME))).toEqual([]);
  });
  it('CONTROL: a planted import, use and re-declaration are seen; a comment or a string naming it is not', () => {
    const planted = 'server/src/planted.ts';
    expect(referencesIn("import { CLAUDE_CODE_OWN_LISTS } from '../../shared/overlord-sandbox.js';", planted, NAME)).toBe(1);
    expect(referencesIn('const own = CLAUDE_CODE_OWN_LISTS;', planted, NAME)).toBe(1);
    expect(referencesIn('export const CLAUDE_CODE_OWN_LISTS = {};', planted, NAME)).toBe(1);
    expect(referencesIn("// CLAUDE_CODE_OWN_LISTS was retired\nconst s = 'CLAUDE_CODE_OWN_LISTS';", planted, NAME)).toBe(0);
  });
});

describe('(b) every caller that builds the Overlord\'s expected surface goes through the one helper', () => {
  const NAME = 'expectedSurfaceOf';
  it('the helper is the one file in server/src that calls it', () => {
    const callers = mentioning(SRC, NAME).filter((f) => callsOf(parsedFile(f), NAME) > 0);
    expect(callers).toEqual([HELPER]);
  });
  it('no other file imports, aliases or passes it on: only the helper and the definition file name it', () => {
    expect(outside(mentioning(SRC, NAME), [HELPER, SURFACE_DEFINITION], (f) => referencesIn(textOf(f), f, NAME))).toEqual([]);
  });
  it('CONTROL: a planted call, an aliased call and an import are seen outside the homes; the helper\'s own call is a home', () => {
    const planted = 'server/src/planted.ts';
    expect(callsOf(parseSource("const e = expectedSurfaceOf('overlord', {});", planted), NAME)).toBe(1);
    expect(callsOf(parseSource("const e = sandbox.expectedSurfaceOf('overlord', {});", planted), NAME)).toBe(1);
    expect(referencesIn("import { expectedSurfaceOf as surfaceOf } from './sandboxCheck.js';\nconst e = surfaceOf('overlord', {});", planted, NAME)).toBeGreaterThan(1);
    expect(referencesIn("import { expectedSurfaceOf } from './sandboxCheck.js';", planted, NAME)).toBe(1);
    expect(callsOf(parsedFile(HELPER), NAME)).toBeGreaterThan(0);
    expect(outside([HELPER, planted], [HELPER], (f) => (f === planted ? 1 : 0))).toEqual([planted]);
  });
});

describe('(c) in server/src, the store\'s read claudeBuildOwnLists is called only by the helper and by the facade that hands over to its adapter', () => {
  const NAME = 'claudeBuildOwnLists';
  it('the files that call the store\'s read are the helper and the facade that hands over to its adapter', () => {
    const callers = mentioning(SRC, NAME).filter((f) => callsOf(parsedFile(f), NAME) > 0);
    expect(callers).toEqual([HELPER, READ_FACADE].sort());
  });
  it('no other file names it as a value or a call: the helper, the facade and the definition are the only holders', () => {
    expect(outside(mentioning(SRC, NAME), [HELPER, READ_FACADE, READ_DEFINITION], (f) => referencesIn(textOf(f), f, NAME))).toEqual([]);
  });
  it('CONTROL: a planted read, through a store, a pick-narrowed deps or a destructure, is seen; the facade and the helper are homes', () => {
    const planted = 'server/src/planted.ts';
    expect(callsOf(parseSource("const l = coord.claudeBuildOwnLists(digest, '1');", planted), NAME)).toBe(1);
    expect(callsOf(parseSource("const l = deps.coord.claudeBuildOwnLists?.(digest, '1');", planted), NAME)).toBe(1);
    expect(referencesIn('const { claudeBuildOwnLists } = coord;', planted, NAME)).toBe(1);
    expect(callsOf(parsedFile(HELPER), NAME)).toBe(1);
    expect(callsOf(parsedFile(READ_FACADE), NAME)).toBe(1); // the facade's method hands over to the adapter's function of the same name
    expect(outside([HELPER, READ_FACADE, planted], [HELPER, READ_FACADE], (f) => (f === planted ? 1 : 0))).toEqual([planted]);
  });
});

describe('(d) in server/src, the one rule ownListsServedOf is named only by the store\'s adapter that serves claudeBuildOwnLists', () => {
  const NAME = 'ownListsServedOf';
  it('the adapter is the one file in server/src that calls it', () => {
    const callers = mentioning(SRC, NAME).filter((f) => callsOf(parsedFile(f), NAME) > 0);
    expect(callers).toEqual([READ_DEFINITION]);
  });
  it('no other file imports, aliases or passes it on: only the adapter names it (a comment naming it is not a reference)', () => {
    expect(outside(mentioning(SRC, NAME), [READ_DEFINITION], (f) => referencesIn(textOf(f), f, NAME))).toEqual([]);
  });
  it('CONTROL: a planted call over the rows, an aliased import and a pass-on are seen outside the adapter; the adapter\'s own call is a home', () => {
    const planted = 'server/src/planted.ts';
    expect(callsOf(parseSource('const l = ownListsServedOf(coord.claudeBuildOwnListRows(), digest, version);', planted), NAME)).toBe(1);
    expect(callsOf(parseSource('const l = lane.ownListsServedOf(rows, digest, version);', planted), NAME)).toBe(1);
    expect(referencesIn("import { ownListsServedOf as served } from '../../shared/ownListsLane.js';\nconst l = served(rows, d, v);", planted, NAME)).toBeGreaterThan(0);
    expect(referencesIn('const f = ownListsServedOf;', planted, NAME)).toBe(1);
    expect(referencesIn('// ownListsServedOf builds the lists', planted, NAME)).toBe(0);
    expect(callsOf(parsedFile(READ_DEFINITION), NAME)).toBe(1);
    expect(outside([READ_DEFINITION, planted], [READ_DEFINITION], (f) => (f === planted ? 1 : 0))).toEqual([planted]);
  });
});
