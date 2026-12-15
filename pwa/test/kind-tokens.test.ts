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

  it('the four kinds of every palette are told apart by colour, not only by spelling', () => {
    // Fitting two near seeds for 3:1 once gave the very same hex to two kinds (one palette's instruction and protocol).
    // Measured as the OKLab distance, where 0.02 is about the least a reader notices; 0.06 is a swatch plainly another colour.
    // Today's closest pair in any palette, hand-tuned ones included, is above 0.07 (the generator keeps 0.07, KIND_APART).
    const FLOOR = 0.06;
    const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const lab = (hex: string): [number, number, number] => {
      const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      ];
    };
    const apart = (a: string, b: string): number => {
      const [p, q] = [lab(a), lab(b)];
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    };
    for (const [id, body] of palettes()) {
      const hex = KINDS.map((k) => new RegExp(`^\\s*--kind-${k}:\\s*(#[0-9A-Fa-f]{6})\\s*;`, 'm').exec(body)?.[1] ?? '');
      expect(hex.every((h) => h !== ''), `${id} declares four hex kinds`).toBe(true);
      for (let i = 0; i < KINDS.length; i += 1) {
        for (let j = i + 1; j < KINDS.length; j += 1) {
          expect(apart(hex[i]!, hex[j]!), `${id}: ${KINDS[i]} ${hex[i]} / ${KINDS[j]} ${hex[j]}`).toBeGreaterThanOrEqual(FLOOR);
        }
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
