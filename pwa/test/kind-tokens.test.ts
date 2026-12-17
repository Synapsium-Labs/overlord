// THE FOUR STEP KINDS HAVE COLOURS OF THEIR OWN (Kit wave 18, D-9800).
//
// `--kind-instruction`, `--kind-skill`, `--kind-gate` and `--kind-protocol` paint the swatch beside a step's kind word in
// the flow diagram. Each palette declares all four: the generated blocks from the seeds in `ui/design/make-themes.mjs`
// (fitted for 3:1 on the card grounds), `:root` and `[data-theme='light']` by hand. The contrast gate measures the values;
// this guard holds the SHAPE: no palette misses one, none aliases an account or status token, none takes an account's
// colour (an account lane is a person's, and a step must not read as one) and none equals a status value of its palette
// (D-9805: review 6117 reported four such pairs, in three palettes; measured at the tokens that review read, a kind equals a
// status hex in seven palettes). Gate and protocol draw from the attention and idle families by
// design (plan Decision 5), so the kind word beside the swatch stays the primary cue.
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

/** OKLab distance between two `#RRGGBB` colours: 0.02 is about the least a reader notices, 0.06 is plainly another colour. */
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
    // Measured as the OKLab distance on the shipped hex, where 0.02 is about the least a reader notices; 0.06 is a swatch
    // plainly another colour. The generator fits 0.07 (KIND_APART) on the rounded hex and the hand-tuned palettes hold it too:
    // the closest pair in any palette is 0.0710 (nord instruction / protocol), so the floor is the generator's own.
    const FLOOR = 0.07;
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

  it('no kind takes an account colour of its own palette', () => {
    // tokyo-night once shipped --kind-gate as exactly its --acct-amber: a step's swatch read as an account lane.
    // The generator keeps KIND_APART (0.07), measured on the shipped hex, from every --acct-*, and the hand-tuned palettes
    // hold the same floor. The closest pair in any palette is 0.0705 (nord instruction / acct-cyan).
    const FLOOR = 0.07;
    const ACCTS = ['cyan', 'violet', 'blue', 'magenta', 'amber', 'green'] as const;
    const hexOf = (body: string, token: string): string =>
      new RegExp(`^\\s*--${token}:\\s*(#[0-9A-Fa-f]{6})\\s*;`, 'm').exec(body)?.[1] ?? '';
    for (const [id, body] of palettes()) {
      const accts = ACCTS.map((a) => hexOf(body, `acct-${a}`));
      expect(accts.every((h) => h !== ''), `${id} declares six hex account colours`).toBe(true);
      for (const k of KINDS) {
        const kind = hexOf(body, `kind-${k}`);
        expect(kind, `${id} --kind-${k}`).not.toBe('');
        ACCTS.forEach((a, i) => {
          expect(apart(kind, accts[i]!), `${id}: kind-${k} ${kind} / acct-${a} ${accts[i]}`).toBeGreaterThanOrEqual(FLOOR);
        });
      }
    }
  });

  it('no kind takes the colour of a status token of its palette (D-9805)', () => {
    // Review 6117 reported a kind equal to a status value by hex in four pairs across three palettes (`:root` protocol
    // and idle, light gate and attention, dracula instruction and idle, dracula gate and attention), which the alias
    // guard below cannot see. Measured at the tokens that review read (review 6155), seven palettes held one: `:root`,
    // light, dracula, catppuccin-mocha, gruvbox-dark, one-dark and solarized-dark. This
    // resolves every kind and every status token of each palette to its hex, following a `var(--x)` alias within the palette
    // and then `:root` for a token the palette does not set (the way the browser does), and measures the distance.
    // A status token that does not resolve to a six-digit hex is skipped: `--status-dead-tint` (an rgba or color-mix wash over
    // whatever it sits on) and `--status-dead-tint-solid` in `:root` (a color-mix of two tokens), neither a colour a swatch can
    // be mistaken for on its own. Every palette's kinds must be at least FLOOR from every other value; a pair that cannot be,
    // while its kind keeps 3:1 on both grounds, is listed in D9805 with its own floor (the measured distance rounded down to
    // two decimals, at least 0.03) and must still never be equal. Today the list is empty: every pair clears 0.06.
    const FLOOR = 0.06;
    const D9805: Record<string, number> = {}; // `<palette> <kind> <status token>` -> floor, at least 0.03
    const declared = new Map<string, Map<string, string>>();
    for (const [id, body] of palettes()) {
      const own = new Map<string, string>();
      for (const m of body.matchAll(/^\s*(--[a-z0-9-]+):\s*([^;]*);/gm)) own.set(m[1] as string, (m[2] as string).trim());
      declared.set(id, own);
    }
    const resolve = (id: string, token: string, depth = 0): string => {
      const value = declared.get(id)?.get(token) ?? declared.get('root')?.get(token) ?? '';
      const alias = /^var\((--[a-z0-9-]+)\)$/.exec(value);
      if (alias && depth < 8) return resolve(id, alias[1] as string, depth + 1);
      return /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toUpperCase() : '';
    };
    let compared = 0;
    for (const [id, own] of declared) {
      const statusTokens = [...new Set([...own.keys(), ...(declared.get('root')?.keys() ?? [])])]
        .filter((token) => token.startsWith('--status-'));
      const statuses = statusTokens.map((token) => [token, resolve(id, token)] as const).filter(([, hex]) => hex !== '');
      // Guards the guard: a palette whose status tokens were not found would pass for nothing.
      expect(statuses.length, `${id} resolves its hex status tokens`).toBeGreaterThanOrEqual(6);
      for (const k of KINDS) {
        const kind = resolve(id, `--kind-${k}`);
        expect(kind, `${id} --kind-${k} resolves to a hex`).not.toBe('');
        for (const [token, hex] of statuses) {
          const floor = D9805[`${id} ${k} ${token}`] ?? FLOOR;
          expect(floor, `${id} ${k} ${token}: a D-9805 floor is at least 0.03`).toBeGreaterThanOrEqual(0.03);
          expect(kind, `${id}: kind-${k} is never the colour of ${token}`).not.toBe(hex);
          expect(apart(kind, hex), `${id}: kind-${k} ${kind} / ${token} ${hex}`).toBeGreaterThanOrEqual(floor);
          compared += 1;
        }
      }
    }
    // Twelve palettes, four kinds, at least six status values each.
    expect(compared).toBeGreaterThanOrEqual(12 * 4 * 6);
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
