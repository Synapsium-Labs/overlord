// Settings plan 2026-12-13, wave S2, review 6005's F1: the paste check's cost is linear in the text's length. Two hostile
// shapes, each at a size N and at 2N: the 2N run hands the shared masker less than 3 times as many strings as the N run,
// and takes less than 3 times as long. The masker is the real one; the mock below only counts and measures what it is
// handed, so the call ratio is the pin: it is the same on a quiet box and a loaded one, and it reds when the work per key
// grows with the key's depth. The time ratio depends on the box's load and is a second, looser reading (review 6018's F3).
// The ratio is loose on purpose: linear work measures about 2, and work that rereads each key's ancestors, as the check did
// before review 6005's round, measures about 3.4 in calls.
//
// Review 6018's F1: every text the masker reads is bounded first. The per-call pin below hands the check every hostile
// shape, each at the caps and past them, and holds every input the masker is handed to its cap and to the whitespace-run
// cap, and their sum to the joint bound. Neutral names only: this repository is public.
import { describe, expect, it, vi } from 'vitest';
import {
  SETTINGS_DOC_MAX_CHARS, SETTINGS_DOC_MAX_KEYS, SETTINGS_DOC_MAX_KEY_CHARS, SETTINGS_DOC_MAX_PATH_CHARS, SETTINGS_DOC_MAX_PATH_SEGMENTS,
  SETTINGS_DOC_MAX_PROBLEMS, SETTINGS_DOC_MAX_STRING_CHARS, SETTINGS_DOC_MAX_WHITESPACE_RUN, checkDocumentText,
} from '../../shared/settingsDoc.js';
import { oneString, packedKeys, packedStrings, shapeC, shapeD2, shapeE, shapeP, tokens } from './settingsDocShapes.js';

// Hoisted above the imports by vitest, so `settingsDoc` reads the counting masker. With `measure` on, it also keeps the
// longest input, the longest whitespace run in any input, and the sum of their lengths.
const masker = vi.hoisted(() => ({ calls: 0, measure: false, chars: 0, longest: 0, run: 0 }));
vi.mock('../../shared/redact.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../shared/redact.js')>();
  const whitespace = /\s/;   // the masker's own class
  return {
    ...real,
    redactCount: (...args: Parameters<typeof real.redactCount>): ReturnType<typeof real.redactCount> => {
      masker.calls += 1;
      if (masker.measure) {
        const text = args[1];
        masker.chars += text.length;
        masker.longest = Math.max(masker.longest, text.length);
        let run = 0;
        for (let k = 0; k < text.length; k++) {
          run = whitespace.test(text[k]!) ? run + 1 : 0;
          if (run > masker.run) masker.run = run;
        }
      }
      return real.redactCount(...args);
    },
  };
});

/**
 * The hostile shape: 128 chains under `accounts`, each one key of `n` single-character segments over `n` leaves. Doubling
 * `n` doubles the text and the leaves, and doubles the segments above each leaf, so work that rereads a leaf's ancestors
 * grows about four times while linear work grows about twice; the call count tells the two apart (review 6018's F3). At
 * 2N each leaf's path is 32 segments, the cap.
 */
const shape = (n: number): string => {
  const chains = Array.from({ length: 128 }, (_, j) => [
    [String(j), ...Array.from({ length: n - 1 }, () => 'b')].join('.'),
    Object.fromEntries(Array.from({ length: n }, (_, k) => [`l${k}`, 0])),
  ]);
  return JSON.stringify({ version: 1, revision: 'abcdef12', accounts: Object.fromEntries(chains) });
};

/** The check's answer, its fastest time of five runs, and the masker's calls in one run and the characters they held. */
const measure = (t: string): { r: ReturnType<typeof checkDocumentText>; ms: number; calls: number; chars: number } => {
  Object.assign(masker, { calls: 0, measure: true, chars: 0, longest: 0, run: 0 });
  const r = checkDocumentText(t);
  masker.measure = false;
  const { calls, chars } = masker;
  let ms = Infinity;
  for (let k = 0; k < 5; k++) {
    const started = performance.now();
    checkDocumentText(t);
    ms = Math.min(ms, performance.now() - started);
  }
  return { r, ms, calls, chars };
};

describe('the paste check scales with the text (review 6005\'s F1)', () => {
  it('a hostile shape at 2N takes less than 3 times as long as at N, and less than 3 times the masker\'s calls', () => {
    const small = shape(15);
    const large = shape(30);
    expect(large.length / small.length).toBeGreaterThan(1.9);
    expect(large.length / small.length).toBeLessThan(2.1);
    expect(`accounts.${'x.'.repeat(30)}l0`.split('.')).toHaveLength(SETTINGS_DOC_MAX_PATH_SEGMENTS);
    expect(3 + 128 + 128 * 30).toBeLessThanOrEqual(SETTINGS_DOC_MAX_KEYS);
    checkDocumentText(small);   // warm the JIT before either is timed
    const n = measure(small);
    const twoN = measure(large);
    // Both were walked to every leaf, not refused by a cap: 100 problems named and the rest counted.
    for (const [m, leaves] of [[n, 128 * 15], [twoN, 128 * 30]] as const) {
      expect(m.r.ok).toBe(false);
      if (m.r.ok) return;
      expect(m.r.problems).toHaveLength(SETTINGS_DOC_MAX_PROBLEMS);
      expect(m.r.problems[0]!.word).toBe('unknown-key');
      expect(m.r.more).toBe(leaves - SETTINGS_DOC_MAX_PROBLEMS);
    }
    const timing = `N ${n.ms.toFixed(1)} ms, 2N ${twoN.ms.toFixed(1)} ms; masker calls N ${n.calls}, 2N ${twoN.calls}`;
    console.info(`settings check scaling: ${timing}`);
    expect(twoN.calls / n.calls, timing).toBeLessThan(3);
    expect(twoN.ms / n.ms, timing).toBeLessThan(3);
  });

  it('packed hostile strings at 2N hand the masker less than 3 times the calls and the characters, and take less than 3 times as long (review 6018\'s F1)', () => {
    // An array under an unknown key: `n` strings at the string cap, each the header rule's costliest token at the run cap.
    const strings = (n: number): string =>
      JSON.stringify({ version: 1, revision: 'abcdef12', fleet: { zz: Array.from({ length: n }, () => tokens(SETTINGS_DOC_MAX_STRING_CHARS)) } });
    const small = strings(120);
    const large = strings(240);
    expect(large.length).toBeLessThanOrEqual(SETTINGS_DOC_MAX_CHARS);
    expect(large.length / small.length).toBeGreaterThan(1.9);
    expect(large.length / small.length).toBeLessThan(2.1);
    checkDocumentText(small);   // warm the JIT before either is timed
    const n = measure(small);
    const twoN = measure(large);
    // Both were read to every string, not refused by a cap: the array is the one problem, an unknown key.
    for (const m of [n, twoN]) expect(m.r.ok ? [] : m.r.problems.map((p) => [p.path, p.word])).toEqual([['fleet.zz', 'unknown-key']]);
    const timing = `N ${n.ms.toFixed(1)} ms, 2N ${twoN.ms.toFixed(1)} ms; masker calls N ${n.calls}, 2N ${twoN.calls}; `
      + `characters N ${n.chars}, 2N ${twoN.chars}`;
    console.info(`settings check scaling, strings: ${timing}`);
    expect(twoN.calls / n.calls, timing).toBeLessThan(3);
    expect(twoN.chars / n.chars, timing).toBeLessThan(3);
    expect(twoN.ms / n.ms, timing).toBeLessThan(3);
  });
});

// Review 6018's F1, its first condition: the invariant, not only the timings. Every shape the review measured, at the caps
// and past them, and every text the masker is handed in it: none longer than its class's cap, none holding a whitespace
// run past the run cap, and their sum within the joint bound. With the string cap removed the 250 000-character strings
// reach the masker, and with the run cap removed the long runs do, and this reds on each (the task note's mutant table).
describe('every text the masker reads is bounded first (review 6018\'s F1)', () => {
  const P = SETTINGS_DOC_MAX_PATH_CHARS;
  const R = SETTINGS_DOC_MAX_WHITESPACE_RUN;
  /**
   * The most the check can hand the masker under all caps together, over its two profiles: every key's joined path, at most
   * twice the path cap (below a change, F2); every key, whole and by segment, every string, and a change's path whole and by
   * segment, at most twice the text; and every problem it names, a hundred and the too-large refusal, read four times to
   * mask it. A mask may lengthen a path a little, hence the 64.
   */
  const JOINT_BOUND = 2 * (SETTINGS_DOC_MAX_KEYS * 2 * P + 2 * SETTINGS_DOC_MAX_CHARS + (SETTINGS_DOC_MAX_PROBLEMS + 1) * 4 * (2 * P + 64));
  // Each shape, and the longest text its class may hand the masker: a key, a string or a path is within the path cap, and a
  // path below a change within twice it.
  const SHAPES: readonly (readonly [string, () => string, number])[] = [
    ['A: one string at the string cap', () => oneString(SETTINGS_DOC_MAX_STRING_CHARS), P],
    ['A: one string of 250 000 characters', () => oneString(250_000), P],
    ['A: one run of 250 000 spaces', () => oneString(250_000, 250_000), P],
    ['B: strings at the string cap, packed', () => packedStrings(SETTINGS_DOC_MAX_STRING_CHARS), P],
    ['B: strings with runs one past the run cap, packed', () => packedStrings(SETTINGS_DOC_MAX_STRING_CHARS, R + 1), P],
    ['K: keys at the key cap, packed', () => packedKeys(SETTINGS_DOC_MAX_KEY_CHARS), P],
    ['K: keys with runs one past the run cap, packed', () => packedKeys(SETTINGS_DOC_MAX_KEY_CHARS, R + 1), P],
    ['C at the size cap', () => shapeC(), P],
    ['C with runs of 240', () => shapeC(240), P],
    ['D2 at the size cap', () => shapeD2(), P],
    ['D2 with runs of 1000', () => shapeD2(1000), P],
    ['E at the size cap', () => shapeE(), 2 * P],
    ['E with runs of 240', () => shapeE(240), 2 * P],
    ['P at the size cap', () => shapeP(), 2 * P],
    ['P with runs of 240', () => shapeP(240), 2 * P],
  ];
  it.each(SHAPES)('%s: each input within its cap and the run cap, and their sum within the joint bound', (name, text, cap) => {
    const t = text();
    expect(t.length).toBeLessThanOrEqual(SETTINGS_DOC_MAX_CHARS);
    Object.assign(masker, { calls: 0, measure: true, chars: 0, longest: 0, run: 0 });
    checkDocumentText(t);
    masker.measure = false;
    const seen = `${masker.calls} calls, ${masker.chars} characters, the longest ${masker.longest}, the longest run ${masker.run}`;
    console.info(`settings check masker inputs, ${name}: ${seen}`);
    expect(masker.longest, seen).toBeLessThanOrEqual(cap);
    expect(masker.run, seen).toBeLessThanOrEqual(R);
    expect(masker.chars, seen).toBeLessThanOrEqual(JOINT_BOUND);
  });
});
