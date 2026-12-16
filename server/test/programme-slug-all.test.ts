// Programme console C1 (design 2026-12-15 §5.6): `/programmes/all/<tab>` is the console's every-programme scope, so the slug
// grammar's one owner refuses `all`, and no programme can ever be named by the scope's path.
import { describe, expect, it } from 'vitest';
import { shapeProgramSlug } from '../../shared/api.js';

describe('shapeProgramSlug refuses the every-programme scope', () => {
  it('refuses `all`, trimmed or not, with its own sentence', () => {
    for (const raw of ['all', ' all ']) {
      const s = shapeProgramSlug(raw);
      expect(s.ok, raw).toBe(false);
      if (!s.ok) expect(s.detail).toContain("must not be 'all'");
    }
  });

  it('still takes a slug that only contains the word', () => {
    for (const raw of ['all-hands', 'ALL', 'overall', 'all_2']) expect(shapeProgramSlug(raw)).toEqual({ ok: true, slug: raw });
  });
});
