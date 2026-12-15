// The egress profiles' `header` rule (`shared/redact.mjs`), pinned by what it answers today (masker-header-1, plan
// `docs/superpowers/plans/2026-12-15-redact-header-rule-bound.md`). The characterization below was written green against
// the rule before its value match was bounded, and it is the contract the bounded rule keeps: same text, same count, on
// every row, through both profiles that run the rule.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redactCount, type RedactProfile } from '../../shared/redact.js';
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
  ['X-Api-Key:  v', 'X-Api-Key:  [REDACTED]', 1],
  ['X-Api-Key: v  ', 'X-Api-Key: [REDACTED]  ', 1],
  ['X-Api-Key: a\tb\t\t"rest', 'X-Api-Key: [REDACTED]\t\t"rest', 1],
  ['X-Api-Key: a b', 'X-Api-Key: [REDACTED]', 1],
  ['X-Api-Key: a ', 'X-Api-Key: [REDACTED] ', 1],
  ['X-Api-Key: a﻿', 'X-Api-Key: [REDACTED]﻿', 1],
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
