// Settings plan 2026-12-13, wave S2, review 6005's F1: the paste check's cost is linear in the text's length. One hostile
// shape at a size N and at 2N: the 2N run takes less than 3 times as long as the N run, and hands the shared masker less
// than 3 times as many strings. The masker is the real one; the mock below only counts its calls, so the second ratio is
// the same on a quiet box and a loaded one. The ratio is loose on purpose: linear work measures about 2, and work that
// rereads each key's ancestors, as the check did before this round, measures about 3.4 in calls. Neutral names only:
// this repository is public.
import { describe, expect, it, vi } from 'vitest';
import { SETTINGS_DOC_MAX_KEYS, SETTINGS_DOC_MAX_PATH_SEGMENTS, SETTINGS_DOC_MAX_PROBLEMS, checkDocumentText } from '../../shared/settingsDoc.js';

// Hoisted above the imports by vitest, so `settingsDoc` reads the counting masker.
const masker = vi.hoisted(() => ({ calls: 0 }));
vi.mock('../../shared/redact.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../shared/redact.js')>();
  return {
    ...real,
    redactCount: (...args: Parameters<typeof real.redactCount>): ReturnType<typeof real.redactCount> => {
      masker.calls += 1;
      return real.redactCount(...args);
    },
  };
});

/**
 * The hostile shape: 128 chains under `accounts`, each one key of `n` single-character segments over `n` leaves. Doubling
 * `n` doubles the text and the leaves, and doubles the segments above each leaf, so any work per key that grows with the
 * segments above it grows four times. At 2N each leaf's path is 32 segments, the cap.
 */
const shape = (n: number): string => {
  const chains = Array.from({ length: 128 }, (_, j) => [
    [String(j), ...Array.from({ length: n - 1 }, () => 'b')].join('.'),
    Object.fromEntries(Array.from({ length: n }, (_, k) => [`l${k}`, 0])),
  ]);
  return JSON.stringify({ version: 1, revision: 'abcdef12', accounts: Object.fromEntries(chains) });
};

/** The check's answer, its fastest time of five runs, and the masker's calls in one run. */
const measure = (t: string): { r: ReturnType<typeof checkDocumentText>; ms: number; calls: number } => {
  masker.calls = 0;
  const r = checkDocumentText(t);
  const calls = masker.calls;
  let ms = Infinity;
  for (let k = 0; k < 5; k++) {
    const started = performance.now();
    checkDocumentText(t);
    ms = Math.min(ms, performance.now() - started);
  }
  return { r, ms, calls };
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
});
