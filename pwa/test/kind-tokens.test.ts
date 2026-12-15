// THE FOUR STEP KINDS HAVE COLOURS OF THEIR OWN (Kit wave 18, D-9800).
//
// `--kind-instruction`, `--kind-skill`, `--kind-gate` and `--kind-protocol` paint the swatch beside a step's kind word in
// the flow diagram. Each palette declares all four: the generated blocks from the seeds in `ui/design/make-themes.mjs`
// (fitted for 3:1 on the card grounds), `:root` and `[data-theme='light']` by hand. The contrast gate measures the values;
// this guard holds the SHAPE: no palette misses one, and none borrows an account or status hue, which carry other meanings
// (an account lane, a session's state) and would make a step read as one of them.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const TOKENS = path.join(import.meta.dirname, '..', '..', 'ui', 'src', 'styles', 'tokens.css');
const KINDS = ['instruction', 'skill', 'gate', 'protocol'] as const;

/** Every palette's declarations by id: `:root` (its two blocks together) and each `[data-theme='x']` block. A block ends at
 *  the first `}` at the start of a line, which no palette block's body writes. */
const palettes = (): Map<string, string> => {
  const css = readFileSync(TOKENS, 'utf8');
  const out = new Map<string, string>();
  for (const m of css.matchAll(/^(:root|\[data-theme='([a-z0-9-]+)'\])\s*\{([\s\S]*?)^\}/gm)) {
    const id = m[2] ?? 'root';
    out.set(id, `${out.get(id) ?? ''}\n${m[3] as string}`);
  }
  return out;
};

describe('the kind colour tokens', () => {
  it('finds the palettes at all', () => {
    // Guards the guard: a regex that matched nothing would pass every assertion below.
    const ids = [...palettes().keys()];
    expect(ids).toContain('root');
    expect(ids).toContain('light');
    expect(ids.length).toBeGreaterThan(10);
  });

  it('every palette declares all four kinds', () => {
    for (const [id, body] of palettes()) {
      for (const k of KINDS) {
        expect(body, `${id} --kind-${k}`).toMatch(new RegExp(`^\\s*--kind-${k}:\\s*#[0-9A-Fa-f]{6}\\s*;`, 'm'));
      }
    }
  });

  it('no kind token borrows an account or a status hue', () => {
    const css = readFileSync(TOKENS, 'utf8');
    const decls = [...css.matchAll(/--kind-[a-z]+:\s*([^;]*);/g)].map((m) => m[0]);
    // Four kinds in each of the palettes: a scan that found fewer would be a guard over nothing.
    expect(decls.length).toBe(KINDS.length * palettes().size);
    for (const d of decls) {
      expect(d).not.toContain('var(--acct-');
      expect(d).not.toContain('var(--status-');
    }
  });
});
