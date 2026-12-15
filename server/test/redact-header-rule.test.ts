// The egress profiles' `header` rule (`shared/redact.mjs`), pinned by what it answers today (masker-header-1, plan
// `docs/superpowers/plans/2026-12-15-redact-header-rule-bound.md`). The characterization below was written green against
// the rule before its value match was bounded, and it is the contract the bounded rule keeps: same text, same count, on
// every row, through both profiles that run the rule.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redactCount, ruleStep, type RedactProfile } from '../../shared/redact.js';
import { credentialMaskSource } from '../../shared/api.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SHAPES = { genericSk: credentialMaskSource('genericSk'), jwt: credentialMaskSource('jwt') };

/** `[input, output, masked]`: the output and the count are the same through `egress` and `linear-egress`. */
const HEADER_ROWS: readonly (readonly [string, string, number])[] = [
  ['Authorization: Basic dXNlcjpwYXNz', 'Authorization: [REDACTED]', 1],
  ['curl -H "Authorization: token abc123" https://example.test', 'curl -H "Authorization: [REDACTED]" https://example.test', 1],
  ['curl -H \'X-Api-Key: k-123 456\' https://example.test', 'curl -H \'X-Api-Key: [REDACTED]\' https://example.test', 1],
  ['Cookie: a=b; c=d\nnext line', 'Cookie: [REDACTED]\nnext line', 1],
  ['Set-Cookie:sid=1', 'Set-Cookie:[REDACTED]', 1],
  ['Proxy-Authorization :  Basic xyz  \r\nHost: h', 'Proxy-Authorization :  [REDACTED]  \r\nHost: h', 1],
  ['X-Api-Key:   \'', 'X-Api-Key:   \'', 0],
  ['X-Api-Key:   ', 'X-Api-Key:   ', 0],
  ['X-Api-Key:\n\n  value', 'X-Api-Key:\n\n  [REDACTED]', 1],
  ['X-Api-Key:\n\n  "value"', 'X-Api-Key:\n\n  "value"', 0],
  ['X-Api-Key:\u00a0\u00a0v', 'X-Api-Key:\u00a0\u00a0[REDACTED]', 1],
  ['X-Api-Key: v\u00a0\u00a0', 'X-Api-Key: [REDACTED]\u00a0\u00a0', 1],
  ['X-Api-Key: a\tb\t\t"rest', 'X-Api-Key: [REDACTED]\t\t"rest', 1],
  ['X-Api-Key: a\u2028b', 'X-Api-Key: [REDACTED]', 1],
  ['X-Api-Key: a\u2028', 'X-Api-Key: [REDACTED]\u2028', 1],
  ['X-Api-Key: a\ufeff', 'X-Api-Key: [REDACTED]\ufeff', 1],
  ['Private-Token: t1 X-Api-Key: t2', 'Private-Token: [REDACTED]', 1],
  ['Private-Token: t1\nX-Api-Key: t2', 'Private-Token: [REDACTED]\nX-Api-Key: [REDACTED]', 2],
  ['Private-Token:\'t1\' X-Api-Key: t2', 'Private-Token:\'t1\' X-Api-Key: [REDACTED]', 1],
  ['my-Authorization: x', 'my-Authorization: x', 0],
  ['X-Key-File: path', 'X-Key-File: path', 0],
  ['x-api-key: lower', 'x-api-key: [REDACTED]', 1],
  ['AUTHORIZATION: upper', 'AUTHORIZATION: [REDACTED]', 1],
  ['Authorization:', 'Authorization:', 0],
  ['Authorization: [REDACTED]', 'Authorization: [REDACTED]', 0],
  ['X-Api-Key: "quoted"', 'X-Api-Key: "quoted"', 0],
  ['Authorization: Bearer abc', 'Authorization: [REDACTED]', 1],
  ['X-Signature : sig\r\n', 'X-Signature : [REDACTED]\r\n', 1],
  ['A-Token:x\nB-Secret:   y   \n', 'A-Token:[REDACTED]\nB-Secret:   [REDACTED]   \n', 2],
  ['a-b-c-Key: v', 'a-b-c-Key: [REDACTED]', 1],
  ['-Key: v', '-Key: v', 0],
  ['9-Key: v', '9-Key: v', 0],
  ['X_Api-Key: v', 'X_Api-Key: [REDACTED]', 1],
  ['X-Api-Key \t : v w ', 'X-Api-Key \t : [REDACTED] ', 1],
  ['Cookie\n: v', 'Cookie\n: [REDACTED]', 1],
  ['Cookie: \r\n v', 'Cookie: \r\n [REDACTED]', 1],
  ['Cookie: v\r', 'Cookie: [REDACTED]\r', 1],
  ['Cookie: a\' b', 'Cookie: [REDACTED]\' b', 1],
  ['Authorization: x "Authorization: y" z', 'Authorization: [REDACTED] "Authorization: [REDACTED]" z', 2],
];

describe('the header rule: today\'s answers, characterized', () => {
  for (const profile of ['egress', 'linear-egress'] as const) {
    it.each(HEADER_ROWS.map((r, i) => [i, ...r] as const))(`${profile} #%i`, (_i, input, output, masked) => {
      expect(redactCount(profile, input, SHAPES)).toEqual({ text: output, masked });
    });
  }
});

/** The approval corpus, read through every text profile; each pinned as the digest of its `[text, masked]` answers. */
const CORPUS: { input: string }[] =
  JSON.parse(readFileSync(path.join(here, 'fixtures/approvals/redact-corpus.json'), 'utf8'));
const CORPUS_DIGESTS: Readonly<Record<RedactProfile, readonly [digest: string, masked: number]>> = {
  egress: ['e54921b08950d42f6e58d17d06a03ef96f179d9167abf4a299c71b31792544d1', 164],
  'linear-egress': ['c08ccef0db6025c08cf0072b01290a6ac1ebfa61614af07e1881e09085ffd4ca', 53],
  docs: ['5e597324e64bdaa4882b65cacbacf8d2c9ad7d7105f8eabb46a1e728b99eb5fd', 6],
};

describe('every text profile over the approval corpus: today\'s answers, characterized', () => {
  it.each(Object.keys(CORPUS_DIGESTS) as RedactProfile[])('%s', (profile) => {
    const answers = CORPUS.map((r) => {
      const c = redactCount(profile, r.input, profile === 'docs' ? undefined : SHAPES);
      return [c.text, c.masked] as const;
    });
    const digest = createHash('sha256').update(JSON.stringify(answers)).digest('hex');
    expect([digest, answers.reduce((n, a) => n + a[1], 0)]).toEqual(CORPUS_DIGESTS[profile]);
  });
});

// ---- the differential: the rule as it was, against the rule as it is ----------------------------------------------

/** The header rule before its value match was bounded, frozen here and nowhere else: a test-only copy, never a rule. */
const FROZEN_HEADER = /(?<![A-Za-z0-9-])((?:Proxy-)?Authorization|(?:Set-)?Cookie|[A-Za-z][A-Za-z0-9-]*-(?:Key|Token|Secret|Signature))(\s*:\s*)([^\r\n'"]*[^\s'"])/gi;
const MASK = '[REDACTED]';
function frozenStep(text: string): { text: string; masked: number } {
  let masked = 0;
  const out = text.replace(FROZEN_HEADER, (m: string, name: string, sep: string) => {
    const r = `${name}${sep}${MASK}`;
    if (r !== m) masked += 1;
    return r;
  });
  return { text: out, masked };
}

/** A small seeded generator (mulberry32), so every run draws the same inputs. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Header names and near-misses, separators, whitespace (ASCII, CR, LF and Unicode), quotes and value pieces. */
const NAMES = [
  'Authorization', 'Proxy-Authorization', 'Cookie', 'Set-Cookie', 'X-Api-Key', 'Private-Token', 'X-Client-Secret', 'X-Signature',
  'a-b-c-Key', 'x-api-key', 'AUTHORIZATION', 'Authorizatio', 'Cookies', 'my-Authorization', 'X-Key-File', '-Key', '9-Key',
  'X_Api-Key', 'X-Api-Key-', 'Bearer', 'token',
];
const SEPARATORS = [':', ' :', '\n:', ': ', ' : ', ':\t', '\t:\t', '::', ''];
const SPACES = [' ', '  ', '\t', '\r', '\n', '\r\n', '\v', '\f', '\u00a0', '\u1680', '\u2028', '\u2029', '\u3000', '\ufeff'];
const QUOTES = ["'", '"'];
const VALUES = ['a', 'x1', 'Basic dXNlcjpwYXNz', '[REDACTED]', '=', ';', 'k-123', 'b c'];
/** Wider still: the other Unicode spaces `\s` takes; characters beside them that it does not take (NEL, the Mongolian
 *  vowel separator, the zero-width space), so they are value characters; an astral pair and lone surrogates. */
const MORE_SPACES = ['\u2000', '\u2001', '\u2002', '\u2003', '\u2004', '\u2005', '\u2006', '\u2007', '\u2008', '\u2009', '\u200a', '\u202f', '\u205f'];
const ODD_VALUES = ['\u0085', '\u180e', '\u200b', '\ud83d\ude00', '\ud800', '\udfff', 'a\ud800', '\udfffa'];

function generated(count: number, seed: number): string[] {
  const rnd = seeded(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const piece = (): string => {
    const r = rnd();
    if (r < 0.25) return pick(NAMES) + pick(SEPARATORS);
    if (r < 0.55) return pick(rnd() < 0.8 ? SPACES : MORE_SPACES).repeat(1 + Math.floor(rnd() * 12));
    if (r < 0.7) return pick(QUOTES);
    return pick(rnd() < 0.85 ? VALUES : ODD_VALUES);
  };
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let s = '';
    const parts = 1 + Math.floor(rnd() * 10);
    for (let p = 0; p < parts; p++) s += piece();
    out.push(s);
  }
  return out;
}

/** Every short tail after each head: up to four characters over whitespace, CR, LF, a Unicode space, both quotes and a
 *  value character. */
function exhaustive(): string[] {
  const ALPHABET = [' ', '\t', '\r', '\n', '\u00a0', '\u2028', "'", '"', 'a'];
  const tails: string[] = [''];
  for (let len = 1, prev = ['']; len <= 4; len++) {
    prev = prev.flatMap((t) => ALPHABET.map((c) => t + c));
    tails.push(...prev);
  }
  return ['X-Api-Key:', 'Cookie :', 'Authorization\n:'].flatMap((head) => tails.flatMap((t) => [head + t, head + t + 'b', 'pre ' + head + t + ' X-Api-Key: v']));
}

const SEED = 0x6d61736b;
const GENERATED = 20_000;

describe('the bounded header rule answers what the rule before it answered', () => {
  const step = ruleStep('header');
  const differ = (inputs: readonly string[]): string[] => inputs.filter((s) => {
    const a = step(s); const b = frozenStep(s);
    return a.text !== b.text || a.masked !== b.masked;
  }).map((s) => JSON.stringify(s));

  it(`over ${GENERATED} seeded inputs (whitespace runs, tabs, CR and LF, quotes, Unicode spaces and their neighbours, surrogates, several headers on a line, near-miss names)`, () => {
    const inputs = generated(GENERATED, SEED);
    expect(inputs.filter((s) => frozenStep(s).masked > 0).length, 'some inputs are masked').toBeGreaterThan(GENERATED / 10);
    expect(differ(inputs)).toEqual([]);
  });

  it('over every short tail after a header and its colon', () => {
    const inputs = exhaustive();
    expect(inputs.length).toBe(3 * 3 * 7381);
    expect(differ(inputs)).toEqual([]);
  });

  it('over the characterized rows', () => {
    expect(differ(HEADER_ROWS.map(([input]) => input))).toEqual([]);
  });
});
