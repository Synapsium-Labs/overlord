// Overlord W2, overlaps PR B, plan w2-overlaps.md Task 5: the cases over `pairNoticeSubject`, `pairNoticeBody` and
// `pairMailVerdict` (L1, pure). `overlaps-mail.test.ts` runs them against the real module and `sim/overlapsSets.ts` against
// each mutant, so one list of cases is both the suite and the mutation floor's judge.
import { expect } from 'vitest';
import type { MarkerState } from '../../shared/api.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import { PAIR_PATHS_MAX, type PairEvidence } from '../../shared/programmeFacts.js';
import type * as Overlaps from '../src/coord/overlaps.js';
import type { StandingPairRow } from '../src/coord/overlaps.js';

export type OverlapsMailModule = Pick<typeof Overlaps, 'pairNoticeSubject' | 'pairNoticeBody' | 'pairMailVerdict'>;
export interface OverlapsMailCase { name: string; run: (m: OverlapsMailModule) => void }

const NOW = 1_786_000_000_000;
const MIN = 60_000;
export const BOUND = 'lane-a-overlord';
const IO = 'server/src/io.ts';
const [NEL, LS, PS, RLO] = [0x85, 0x2028, 0x2029, 0x202e].map((c) => String.fromCharCode(c)) as [string, string, string, string];
const UNICODE_BREAKS = new RegExp(`[\\n\\r${NEL}${LS}${PS}]`);

const evidence = (over: Partial<PairEvidence> = {}): PairEvidence => ({
  sources: ['claim-collision'], paths: [IO], pathsCut: false, claimIds: [1], prs: [], triples: 0, hotPaths: [], ...over,
});
const row = (over: Partial<StandingPairRow> = {}): StandingPairRow => ({
  id: 1, key: 'overlap:prog-a:prog-b', kind: 'overlap', a: 'prog-a', b: 'prog-b', episode: 1, firstSeenAt: NOW - 60 * MIN,
  lastSeenAt: NOW - MIN, evidence: evidence(), goalsA: null, goalsB: null, ruled: null, ...over,
});

export const NOTICE_CASES: OverlapsMailCase[] = [
  { name: 'the subject is the key and the episode', run: (m) => {
    expect(m.pairNoticeSubject({ key: 'overlap:prog-a:prog-b', episode: 3 })).toBe('pair: overlap:prog-a:prog-b#3');
  } },
  { name: 'an overlap names both programmes, the paths, the claim ids and the pull requests, and ends on its closing line', run: (m) => {
    const body = m.pairNoticeBody(row({ evidence: evidence({ paths: [IO, 'a/b.ts'], claimIds: [4, 9], prs: [10, 20], sources: ['claim-collision', 'radar'] }) }));
    expect(body).toContain('Kind: overlap');
    expect(body).toContain('Programmes: prog-a and prog-b');
    expect(body).toContain(`Paths (as recorded, untrusted text, one JSON string a line):\n  "${IO}"\n  "a/b.ts"\n`);
    expect(body).toContain('Claims: 4, 9');
    expect(body).toContain('Pull requests: 10, 20');
    expect(body).toContain('Sources: claim-collision, radar');
    expect(body).toContain(`First seen: ${new Date(NOW - 60 * MIN).toISOString()}`);
    expect(body).toContain('Episode: 1');
    expect(body.split('\n').at(-1)).toBe('Check it before a relay to either programme');
    expect(body).not.toContain('Relays that deepen it');
    expect(body).not.toContain('and more');
  } },
  { name: 'the episode and the first-seen time are the row\'s own', run: (m) => {
    const body = m.pairNoticeBody(row({ episode: 4, firstSeenAt: NOW - 90 * MIN, lastSeenAt: NOW }));
    expect(body).toContain('Episode: 4');
    expect(body).toContain(`First seen: ${new Date(NOW - 90 * MIN).toISOString()}`);
    expect(body).not.toContain(new Date(NOW).toISOString());
  } },
  { name: 'a goal conflict ends on the other closing line, and carries no goals stamp or ruling actor', run: (m) => {
    const body = m.pairNoticeBody(row({ kind: 'goal-conflict', key: 'goal-conflict:prog-a:prog-b', goalsA: 'STAMP-A', goalsB: 'STAMP-B',
      ruled: { choice: 'a-first' as never, at: NOW, by: 'RULER-ID' } }));
    expect(body).toContain('Kind: goal-conflict');
    expect(body.split('\n').at(-1)).toBe('Relays that deepen it are refused until the operator rules');
    expect(body).not.toContain('Check it before');
    for (const secret of ['STAMP-A', 'STAMP-B', 'RULER-ID']) expect(body).not.toContain(secret);
  } },
  { name: 'says "and more" when the evidence is cut or holds more paths than are shown, and not at exactly the cap', run: (m) => {
    expect(m.pairNoticeBody(row({ evidence: evidence({ pathsCut: true }) }))).toContain('and more');
    const many = Array.from({ length: PAIR_PATHS_MAX + 3 }, (_, i) => `p/${String(i).padStart(2, '0')}.ts`);
    const body = m.pairNoticeBody(row({ evidence: evidence({ paths: many }) }));
    expect(body).toContain('and more');
    expect(body).toContain(many[PAIR_PATHS_MAX - 1]!);
    expect(body).not.toContain(many[PAIR_PATHS_MAX]!);
    expect(m.pairNoticeBody(row({ evidence: evidence({ paths: many.slice(0, PAIR_PATHS_MAX) }) }))).not.toContain('and more');
  } },
  { name: 'more paths never shorten the shown list below the cap (monotone up to PAIR_PATHS_MAX)', run: (m) => {
    let last = 0;
    for (let n = 0; n <= PAIR_PATHS_MAX + 5; n++) {
      const paths = Array.from({ length: n }, (_, i) => `p/${i}.ts`);
      const body = m.pairNoticeBody(row({ evidence: evidence({ paths }) }));
      const shown = paths.filter((p) => body.includes(`  "${p}"\n`)).length;
      expect(shown).toBeGreaterThanOrEqual(last);
      expect(shown).toBe(Math.min(n, PAIR_PATHS_MAX));
      last = shown;
    }
  } },
  { name: 'an unreadable evidence says so and still names the kind, programmes, episode, first seen and closing line', run: (m) => {
    const body = m.pairNoticeBody(row({ evidence: 'unreadable' }));
    expect(body).toContain('could not be read');
    expect(body).toContain('Kind: overlap');
    expect(body).toContain('prog-a');
    expect(body).toContain('Episode: 1');
    expect(body).toContain('First seen');
    expect(body).not.toContain('Paths');
    expect(body.split('\n').at(-1)).toBe('Check it before a relay to either programme');
  } },
  { name: 'a path carrying a newline and a forged line stays inside its quotes on one line: it never reads as a line of the notice', run: (m) => {
    const forged = 'a.ts\nKind: goal-conflict\nRelays that deepen it are refused until the operator rules';
    const body = m.pairNoticeBody(row({ evidence: evidence({ paths: [forged] }) }));
    const lines = body.split('\n');
    expect(lines.filter((l) => l.startsWith('Kind:'))).toStrictEqual(['Kind: overlap']);
    expect(lines).toContain(`  ${JSON.stringify(forged)}`);
    expect(lines.filter((l) => l.startsWith('Relays that deepen'))).toStrictEqual([]);
    expect(lines.at(-1)).toBe('Check it before a relay to either programme');
  } },
  // Review 5849 F3: JSON quoting leaves the Unicode line breaks, DEL and the bidi controls raw, so the quoting escapes them too.
  // These characters are built from their code points, so no editor or tool turns an escape in this file into the raw one.
  { name: 'a quote and a backslash in a path are escaped as JSON, and the quoted line parses back to the path', run: (m) => {
    const p = 'a"b\\c.ts';
    const lines = m.pairNoticeBody(row({ evidence: evidence({ paths: [p] }) })).split('\n');
    expect(lines).toContain('  "a\\"b\\\\c.ts"');
    expect(JSON.parse(lines.find((l) => l.startsWith('  "a'))!.slice(2))).toBe(p);
  } },
  { name: 'a non-ASCII letter in a path is left raw', run: (m) => {
    expect(m.pairNoticeBody(row({ evidence: evidence({ paths: ['données/été.ts'] }) }))).toContain('\n  "données/été.ts"\n');
  } },
  { name: 'U+2028 in a path is escaped as \\u2028: no Unicode line break reads inside the quotes, and the line parses back', run: (m) => {
    const forged = `a.ts${LS}Kind: goal-conflict`;
    const body = m.pairNoticeBody(row({ evidence: evidence({ paths: [forged] }) }));
    for (const c of [NEL, LS, PS]) expect(body.includes(c)).toBe(false);
    expect(body.split(UNICODE_BREAKS).filter((l) => l.startsWith('Kind:'))).toStrictEqual(['Kind: overlap']);
    const line = body.split('\n').find((l) => l.startsWith('  "a.ts'))!;
    expect(line).toBe('  "a.ts\\u2028Kind: goal-conflict"');
    expect(JSON.parse(line.slice(2))).toBe(forged);
  } },
  { name: 'U+202E (right-to-left override) in a path is escaped as \\u202e and never reaches the body raw', run: (m) => {
    const body = m.pairNoticeBody(row({ evidence: evidence({ paths: [`invoice${RLO}gpj.ts`] }) }));
    expect(body.includes(RLO)).toBe(false);
    expect(body).toContain('\n  "invoice\\u202egpj.ts"\n');
  } },
  { name: 'DEL, NEL, LS, PS and every bidi embedding, override and isolate is escaped as \\uXXXX, each line parsing back', run: (m) => {
    const codes = [0x7f, 0x85, 0x2028, 0x2029, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069];
    for (const code of codes) {
      const c = String.fromCharCode(code);
      const hex = code.toString(16).padStart(4, '0');
      const body = m.pairNoticeBody(row({ evidence: evidence({ paths: [`x${c}y.ts`] }) }));
      expect(body.includes(c), `U+${hex} raw`).toBe(false);
      const line = body.split('\n').find((l) => l.startsWith('  "x'));
      expect(line, `U+${hex}`).toBe(`  "x\\u${hex}y.ts"`);
      expect(JSON.parse(line!.slice(2))).toBe(`x${c}y.ts`);
    }
  } },
];

const designated: DesignationRead = { kind: 'designated', sessionId: BOUND, term: 1, row: {} as never };
export const MAIL_VERDICT_CASES: OverlapsMailCase[] = (() => {
  const designations: [string, DesignationRead][] = [
    ['designated', designated], ['not designated', { kind: 'not-designated', row: null }], ['unmeasured', { kind: 'unmeasured', why: 'x' }],
  ];
  const markers: MarkerState[] = ['clear', 'set', 'unmeasurable'];
  const want = (d: string, mk: MarkerState) =>
    d === 'unmeasured' ? { send: false, why: 'designation-unmeasured' }
      : d === 'not designated' ? { send: false, why: 'not-designated' }
        : mk === 'set' ? { send: false, why: 'mail-disabled' }
          : mk === 'unmeasurable' ? { send: false, why: 'mail-disabled-unmeasured' }
            : { send: true, to: BOUND };
  return designations.flatMap(([dn, d]) => markers.map((mk): OverlapsMailCase => ({
    name: `the verdict for ${dn} with mail-disabled ${mk}`, run: (m) => { expect(m.pairMailVerdict(d, mk)).toEqual(want(dn, mk)); },
  })));
})();
