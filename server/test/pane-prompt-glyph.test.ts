/**
 * ARCH-24: the prompt glyph is read by ONE export, `startsWithPromptGlyph` (src/pane/dialog.ts).
 * `inject/send.ts` used to test it with a literal `startsWith('❯')` at several sites, so a change
 * of the glyph meant finding every spelling.
 *
 * TWO DIRECT SITES, since Desktop polish wave 257 (#3482): `boxSpanOf` is the one answer to "where is the input box"
 * (its marker row and the rule that closes it; a capture that shows a first-column rule must show a plain or titled top
 * directly above the marker row, D-9844), and `draftOfMeasured`, `boxRows` and
 * `continuationRows` ask it rather than scan for the glyph each on its own. `stashHeld` keeps its own read, and so calls
 * the export itself: it asks for the last glyph row, a plain rule or a titled top (D-9845) trimmed directly above it, and
 * the held-stash row above that, whatever the rest of the capture draws. Joined to the span it would answer differently, on
 * a pane with no first-column rule and its box drawn between indented rules, where it would read "no stash held" and
 * the stash path would press C-s over a held one, which destroys it (`send-tall-box-anchor.test.ts`, the rule-less held
 * stash). A third direct site, or one of the three finding the marker row its own way, goes red here.
 *
 * THE GLYPH LEAKS A CALL SITE DOES NOT SHOW (the review's carry from #3482): a char-code test, an escaped spelling, and
 * the export used as a value or through an alias are all ways to read the glyph that no `startsWithPromptGlyph(` call
 * names. `glyphLeaks` finds those in one pass over the comment-stripped code.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { startsWithPromptGlyph } from '../src/pane/dialog.js';
import { callsIn, parsedFile, symbolOf } from './scan/symbols.js';

describe('startsWithPromptGlyph', () => {
  it('is true for a row that starts with the prompt glyph, bare or with text', () => {
    expect(startsWithPromptGlyph('❯')).toBe(true);
    expect(startsWithPromptGlyph('❯ ')).toBe(true);
    expect(startsWithPromptGlyph('❯ fix the test')).toBe(true);
  });
  it('is false for a row where the glyph is not first, and for an empty row', () => {
    expect(startsWithPromptGlyph('  ❯ 1. Yes')).toBe(false);
    expect(startsWithPromptGlyph('x ❯')).toBe(false);
    expect(startsWithPromptGlyph('')).toBe(false);
  });
});

const SENDER = 'server/src/inject/send.ts';

/** Source with block comments and line comments removed (the glyph may be named in a comment). */
const codeOf = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const GLYPH_EXPORT = 'startsWithPromptGlyph';

/**
 * Every way the comment-stripped `code` reads the prompt glyph without calling its one export by that name, one line each:
 *  - `glyph`: the character itself, or an escape of it (`\u{276f}` or `❯`, any case, leading zeros);
 *  - `code point`: the number 0x276f (any case, leading zeros) or 10095, as a char-code test spells it;
 *  - `aliased import`: the export imported under another name (`as`);
 *  - `used as a value`: the export's name anywhere but its import and the callee of a call (`.some(<name>)`, a copy).
 * Pure: it reads text only. It finds the shapes above and no others: a glyph assembled at run time, or a string compare
 * against a variable, is not named. The function reached through a namespace import (`ns.startsWithPromptGlyph`) and used
 * as a value is named, as any use of its name that is not the callee of a call.
 */
function glyphLeaks(code: string): string[] {
  const leaks: string[] = [];
  if (code.includes('❯')) leaks.push('glyph: the character is spelled in code');
  if (/\\u(?:\{0*276f\}|276f)/i.test(code)) leaks.push('glyph: an escape of the character is spelled in code');
  if (/\b(?:0x0*276f|10095)\b/i.test(code)) leaks.push('code point: the glyph\'s number is spelled in code');
  let rest = code;
  for (const m of code.matchAll(/import\s*(?:type\s+)?\{([^}]*)\}\s*from\s*['"][^'"]*['"]\s*;?/g)) {
    for (const spec of m[1]!.split(',').map((s) => s.trim()).filter((s) => s !== '')) {
      const [imported, alias] = spec.split(/\s+as\s+/);
      if (imported === GLYPH_EXPORT && alias !== undefined) leaks.push(`aliased import: ${GLYPH_EXPORT} is imported as ${alias}`);
    }
    rest = rest.replace(m[0], ' ');
  }
  for (const m of rest.matchAll(new RegExp(`\\b${GLYPH_EXPORT}\\b(?!\\s*\\()`, 'g'))) {
    leaks.push(`used as a value: ${GLYPH_EXPORT} at offset ${m.index} is not the callee of a call`);
  }
  return leaks;
}

describe('glyphLeaks', () => {
  const SHAPES: Array<[string, string, string]> = [
    ['the glyph itself in a string', `const g = '❯';`, 'glyph'],
    ['the glyph in a template', 'const re = `^${x}❯`;', 'glyph'],
    ['a braced escape', `const g = '\\u{276f}';`, 'glyph'],
    ['a braced escape, upper case', `const g = '\\u{276F}';`, 'glyph'],
    ['a braced escape with leading zeros', `const g = '\\u{00276f}';`, 'glyph'],
    ['a four-digit escape', `const g = '\\u276f';`, 'glyph'],
    ['a four-digit escape, upper case', `const g = '\\u276F';`, 'glyph'],
    ['the code point as hex', `if (row.charCodeAt(0) === 0x276f) return true;`, 'code point'],
    ['the code point as hex, upper case', `if (c === 0X276F) return true;`, 'code point'],
    ['the code point as hex with leading zeros', `if (c === 0x0276f) return true;`, 'code point'],
    ['the code point as a decimal', `if (row.codePointAt(0) === 10095) return true;`, 'code point'],
    ['an aliased import', `import { startsWithPromptGlyph as glyphRow } from '../pane/dialog.js';`, 'aliased import'],
    ['an aliased import among others', `import { hasMenu, startsWithPromptGlyph as g, stripSgr } from '../pane/dialog.js';`, 'aliased import'],
    ['the function passed as a value', `const n = rows.filter(startsWithPromptGlyph).length;`, 'used as a value'],
    ['the function passed to some', `if (lines.some(startsWithPromptGlyph)) return 1;`, 'used as a value'],
    ['the function copied to a constant', `const g = startsWithPromptGlyph;`, 'used as a value'],
    ['the function in an object', `const t = { glyph: startsWithPromptGlyph };`, 'used as a value'],
  ];
  for (const [name, code, kind] of SHAPES) {
    it(`names ${name}`, () => {
      const leaks = glyphLeaks(code);
      expect(leaks.length, code).toBeGreaterThan(0);
      expect(leaks.join('\n')).toContain(kind);
    });
  }

  const CLEAN: Array<[string, string]> = [
    ['the import', `import { hasMenu, startsWithPromptGlyph, stripSgr } from '../pane/dialog.js';`],
    ['a call', `if (startsWithPromptGlyph(stripSgr(lines[i]!))) marker = i;`],
    ['a call with a space before the parenthesis', `if (startsWithPromptGlyph (row)) marker = i;`],
    ['a call in a lambda', `const n = rows.filter((r) => startsWithPromptGlyph(r)).length;`],
    ['the glyph constant of the shared module', 'const re = new RegExp(`^${PROMPT_GLYPH}`);'],
    ['an unrelated number', `const cap = 10096 + 0x2770;`],
  ];
  for (const [name, code] of CLEAN) {
    it(`finds nothing in ${name}`, () => {
      expect(glyphLeaks(code)).toEqual([]);
    });
  }
});

describe('inject/send.ts', () => {
  it('reads the prompt glyph through the pane export at exactly two direct sites: the span reader and the stash reader', () => {
    const parsed = parsedFile(SENDER);
    const sites = parsed.calls.filter((c) => c.name === 'startsWithPromptGlyph').map((c) => {
      const within = parsed.symbols.filter((s) => s.start <= c.start && c.end <= s.end);
      return within.sort((a, b) => (a.end - a.start) - (b.end - b.start))[0]?.name ?? '(top level)';
    });
    expect(sites.sort()).toEqual(['boxSpanOf', 'stashHeld']);
  });
  it('finds the box through the span reader in each of the three box readers, which never test the glyph themselves', () => {
    for (const name of ['draftOfMeasured', 'boxRows', 'continuationRows']) {
      const calls = callsIn(symbolOf(SENDER, name)).map((c) => c.name);
      expect(calls, name).toContain('boxSpanOf');
      expect(calls, name).not.toContain('startsWithPromptGlyph');
      expect(calls, name).not.toContain('startsWith');
    }
  });
  it('has no inline startsWith of the prompt glyph left (an added fifth site goes red)', () => {
    const inline = parsedFile(SENDER).calls.filter((c) => c.name === 'startsWith' && c.args[0]?.kind === 'string' && c.args[0].text.includes('❯'));
    expect(inline).toEqual([]);
  });
  it('spells the prompt glyph in no code (no literal, escape or code point) and uses its export only as a call', () => {
    const src = readFileSync(path.resolve(__dirname, '../src/inject/send.ts'), 'utf8');
    expect(glyphLeaks(codeOf(src))).toEqual([]);
  });
});
