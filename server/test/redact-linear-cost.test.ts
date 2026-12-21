// Every rule of the redactor's table runs in time linear in its input (masker-header-1, plan
// `docs/superpowers/plans/2026-12-15-redact-header-rule-bound.md`). Sampled shapes let a superlinear rule through twice,
// so each rule is driven by the same adversarial families at N and 2N characters: a long run of its own class with no
// terminator, long whitespace runs (spaces, tabs, line breaks, Unicode spaces) after its head, and its head repeated many
// times on one line, each repeat failing. A family passes when doubling its input at most `RATIO` times its CPU time,
// or when the doubled input still takes under `FLOOR_MS` (so a fast run's noise never reds it). Linear doubles the
// time; quadratic quadruples it. `N` is large enough that a quadratic over only half its input is past the floor on a
// fast runner too: the pin's own control case below holds a half-input quadratic red, and a linear replace over the
// same text green. The floor is absolute CPU time, so the pin catches a quadratic whose step runs at regular-expression
// speed, the header rule's class; a quadratic whose step is a native scan (an `indexOf` from every position) can stay
// under the floor however steep its ratio.
// `REDACT_COST_REPORT=1` prints the measured table.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROFILES, RULE_IDS, historyRules, redact, redactCount, ruleStep, type HistoryProfile, type RedactProfile,
} from '../../shared/redact.js';
import { credentialMaskSource } from '../../shared/api.js';
import { BOUNDED_RULES, checkCase, longValueCases } from './redactValueShapes.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SHAPES = { genericSk: credentialMaskSource('genericSk'), jwt: credentialMaskSource('jwt') };
const CORPUS: { input: string }[] =
  JSON.parse(readFileSync(path.join(here, 'fixtures/approvals/redact-corpus.json'), 'utf8'));

const TEXT_PROFILES: readonly RedactProfile[] = ['egress', 'linear-egress', 'docs'];
const TEXT_RULES: readonly string[] = [...new Set(TEXT_PROFILES.flatMap((p) => PROFILES[p]))];
const HISTORY_PROFILES: readonly HistoryProfile[] = ['history-base', 'history-v2'];
const HISTORY_RULE_IDS: readonly string[] = [...new Set(HISTORY_PROFILES.flatMap((p) => PROFILES[p]))];

const N = 32768;
const RATIO = 3;
const FLOOR_MS = 100;
const REPORT = process.env.REDACT_COST_REPORT === '1';

describe('ruleStep: one rule alone is the step its profiles run', () => {
  it.each(TEXT_PROFILES)('%s: its rules, run one at a time in its order, answer what the profile answers', (profile) => {
    const shapes = profile === 'docs' ? undefined : SHAPES;
    for (const { input } of CORPUS) {
      let text = input; let masked = 0;
      for (const id of PROFILES[profile]) {
        const c = ruleStep(id, shapes)(text);
        text = c.text; masked += c.masked;
      }
      expect({ text, masked }).toEqual(redactCount(profile, input, shapes));
    }
  });

  it('refuses an unknown rule and a history rule, which is no text step', () => {
    expect(() => ruleStep('no-such-rule')).toThrow(/unknown rule/);
    expect(() => ruleStep('history-json')).toThrow(/history rule/);
  });

  it('refuses a rule that needs a shape when none is given, as its profile does: jwt and known-token alone', () => {
    const refused = TEXT_RULES.filter((id) => {
      try { ruleStep(id); return false; } catch { return true; }
    });
    expect(refused).toEqual(['jwt', 'known-token']);
    expect(() => ruleStep('jwt')).toThrow(/needs shapes\.jwt/);
    expect(() => ruleStep('known-token')).toThrow(/needs shapes\.genericSk/);
    expect(() => ruleStep('jwt', { genericSk: SHAPES.genericSk } as typeof SHAPES)).toThrow(/needs shapes\.jwt/);
    expect(() => ruleStep('known-token', SHAPES)).not.toThrow();
  });

  it('every rule of the table is a text rule or a history rule', () => {
    expect([...TEXT_RULES, ...HISTORY_RULE_IDS].sort()).toEqual([...RULE_IDS].sort());
  });
});

/** Each rule's head (what starts a match) and one character of the class its value runs over. */
const TEXT_HEADS: Readonly<Record<string, readonly [head: string, cls: string]>> = {
  'pem-block': ['-----BEGIN RSA PRIVATE KEY-----', 'A'],
  'json-pair': ['"password": "', 'a'],
  'yaml-secret': ['token: ', 'a'],
  jwt: ['eyJ', 'a'],
  'secret-assigns': ['TOKEN=', 'a'],
  'program-flags': ['docker login -p ', 'a'],
  header: ['X-Api-Key:', 'a'],
  bearer: ['Bearer ', 'a'],
  'secret-word': ['AWS_SECRET_KEY ', 'a'],
  'url-userinfo-quoted': ['"https://', 'a'],
  'url-userinfo': ['https://', 'a'],
  'user-quoted': [" -u '", 'a'],
  'user-flag': [' -u ', 'a'],
  'proxy-userinfo': [' -x ', 'a'],
  'cert-pass': [' --cert ', 'a'],
  'user-empty-pass': [' -u ', 'a'],
  'p-flag': [' -p', 'a'],
  'p-quoted': [" -p'", 'a'],
  'secret-flag': [' --password ', 'a'],
  'single-dash-secret': [' -storepass ', 'a'],
  'camel-secret-flag': [' --accessToken ', 'a'],
  'rdp-pass': [' /p:', 'a'],
  'pass-arg': ['pass:', 'a'],
  'slack-hook': ['hooks.slack.com/services/', 'a'],
  'telegram-bot': ['bot12345:', 'a'],
  'known-token': ['ghp_', 'a'],
  'token-segments': ['a1', 'a'],
  'docs-url-userinfo': ['://', 'a'],
  'docs-query-token': ['?token=', 'a'],
  'docs-gh-token': ['gho_', 'a'],
  'docs-linear-key': ['lin_api_', 'a'],
  'docs-authorization': ['Authorization:', 'a'],
};
const HISTORY_HEADS: Readonly<Record<string, readonly [head: string, cls: string]>> = {
  'history-json': ['"token": "', 'a'],
  'history-named-head': ['password=', 'a'],
  'history-named-tail': ['password=', 'a'],
  'history-named-value': ['"', 'a'],
  'history-named-value-v1': ['"', 'a'],
  'history-bearer': ['Authorization: Bearer ', 'a'],
  'history-mail-token': ['x-ccrc-mail-token: ', 'a'],
  'history-bearer-sticky': ['Authorization: Bearer ', 'a'],
  'history-mail-token-sticky': ['x-ccrc-mail-token: ', 'a'],
  'history-query': ['?token=', 'a'],
};

/** The adversarial families for one head and class, each about `n` characters. */
function families(head: string, cls: string, n: number): Record<string, string> {
  const times = (unit: string): number => Math.ceil(n / unit.length);
  return {
    // A long run of the rule's own class, with no terminator.
    run: head + cls.repeat(n),
    runQuote: head + cls.repeat(n) + "'",
    runBare: cls.repeat(n),
    name: 'a-'.repeat(n / 2),
    dots: 'a.'.repeat(n / 2),
    camel: ' --a' + 'Tokenx'.repeat(n / 6),
    escapedQuotes: '"a":"' + '\\"'.repeat(n / 2),
    amps: ('&' + 'a'.repeat(300)).repeat(times('&' + 'a'.repeat(300))),
    // Long whitespace runs after the head: ASCII, tabs, line breaks and Unicode spaces, ended by a quote or the end.
    spacesQuote: head + ' '.repeat(n) + "'",
    spacesEnd: head + ' '.repeat(n),
    tabsQuote: head + ' \t'.repeat(n / 2) + '"',
    lineBreaks: head + ' \r\n'.repeat(n / 3),
    nbsp: head + '\u00a0'.repeat(n) + "'",
    lineSeparators: head + '\u2028'.repeat(n) + "'",
    ideographic: head + '\u3000'.repeat(n),
    valueThenSpaces: head + cls + ' '.repeat(n) + "'",
    valueThenTabs: head + cls + ' \t'.repeat(n / 2) + '\n',
    // The head repeated many times on one line, each repeat failing (or, for the last, matching).
    startsQuote: (head + "'").repeat(times(head + "'")),
    startsSpace: (head + ' ').repeat(times(head + ' ')),
    startsLine: (head + '\n').repeat(times(head + '\n')),
    startsValue: (head + cls).repeat(times(head + cls)),
    startsSpacesQuote: (head + '   \'').repeat(times(head + '   \'')),
  };
}

/** The CPU time one run takes, in ms. Not the wall clock: the test runner's slice caps the CPU its runs share, and a
 *  throttled run is slowed on the wall clock (a linear family read ratios from 1.2 to 4.8 there) while its CPU time
 *  does not move. */
function cpuMs(run: () => void): number {
  const at = process.cpuUsage();
  run();
  const d = process.cpuUsage(at);
  return (d.user + d.system) / 1000;
}

/** The CPU times of one family at N and at 2N, its runs interleaved so that a change of the box's load falls on both
 *  sizes: the fastest of four runs each, the first warming up. Once the large run is past 200 ms it is run twice, and
 *  once it is past a second, once: so a clear red needs no more runs. */
function pairTimes(small: () => void, large: () => void): [t1: number, t2: number] {
  const time = cpuMs;
  let t1 = Infinity; let t2 = Infinity;
  for (let i = 0; i < 4; i++) {
    t1 = Math.min(t1, time(small));
    t2 = Math.min(t2, time(large));
    if (t2 > 1000 || (i >= 1 && t2 > 200)) break;
  }
  return [t1, t2];
}

/** A family grew faster than linear: its doubled input is past the floor and more than `RATIO` times the single one. */
const over = ([t1, t2]: readonly [number, number]): boolean => t2 > FLOOR_MS && t2 > RATIO * t1;

/** Every family that grew faster than linear from N to 2N, with its times; a line per family when reporting. */
function superlinear(id: string, head: string, cls: string, run: (text: string) => void): string[] {
  return grows(id, (n) => families(head, cls, n), run);
}

/** `superlinear` over any families: those built at N and at 2N, each run and timed. A red within a few times the floor
 *  is measured once more and counts only if it holds, since a loaded box can slow a run of a linear family that much;
 *  a clear red is not measured again. */
function grows(id: string, build: (n: number) => Record<string, string>, run: (text: string) => void): string[] {
  const small = build(N);
  const large = build(2 * N);
  const out: string[] = [];
  for (const k of Object.keys(small)) {
    const measure = (): [number, number] => pairTimes(() => run(small[k]!), () => run(large[k]!));
    let times = measure();
    let again = false;
    if (over(times) && times[1] < 4 * FLOOR_MS) { times = measure(); again = true; }
    const [t1, t2] = times;
    const line = `${id} ${k}: ${t1.toFixed(2)} ms at ${N}, ${t2.toFixed(2)} ms at ${2 * N}, ratio ${(t2 / Math.max(t1, 0.001)).toFixed(2)}${again ? ' (measured again)' : ''}`;
    if (REPORT) console.log(`cost ${line}`);
    if (over(times)) out.push(line);
  }
  return out;
}

describe('the scaling pin itself', () => {
  // CONTROL: a pattern that is quadratic over only half its input (a long space run with no `x` behind it, then as
  // many letters) is caught at this `N`, by the same `grows` every rule below runs through; a linear pass over the same
  // text is not. If a faster runner or a smaller `N` let the quadratic finish under the floor, this case goes red first.
  const half = (n: number): Record<string, string> => ({ halfSpaces: ' '.repeat(n / 2) + 'a'.repeat(n / 2) });

  it('a quadratic over half its input is red', () => {
    expect(grows('control-quadratic', half, (text) => { text.replace(/ +x/g, ''); })).toHaveLength(1);
  }, 120_000);

  it('a linear pass over the same text is green', () => {
    expect(grows('control-linear', half, (text) => { text.replace(/ +(?! )/g, ''); })).toEqual([]);
  }, 120_000);
});

describe('every text rule runs in time linear in its input', () => {
  it('every text rule has a head to drive it', () => {
    expect(Object.keys(TEXT_HEADS).sort()).toEqual([...TEXT_RULES].sort());
  });

  it.each(TEXT_RULES)('%s', (id) => {
    const [head, cls] = TEXT_HEADS[id]!;
    const step = ruleStep(id, SHAPES);
    expect(superlinear(id, head, cls, (text) => { step(text); })).toEqual([]);
  }, 120_000);
});

/** Each history rule's patterns, in both forms, from every profile that lists it, read as lib reads them: a global
 *  pattern over the whole text, a sticky one at the text's start, any other one tested once. */
function historyPatterns(id: string): RegExp[] {
  const out = new Map<string, RegExp>();
  for (const profile of HISTORY_PROFILES) {
    const at = PROFILES[profile].indexOf(id);
    if (at === -1) continue;
    const set = historyRules(profile);
    for (const form of [set.field, set.final]) {
      const re = Object.values(form).filter((v): v is RegExp => v instanceof RegExp)[at]!;
      out.set(`${re.source}/${re.flags}`, re);
    }
  }
  return [...out.values()];
}

describe('every history rule runs in time linear in its input', () => {
  it('every history rule has a head to drive it', () => {
    expect(Object.keys(HISTORY_HEADS).sort()).toEqual([...HISTORY_RULE_IDS].sort());
  });

  it.each(HISTORY_RULE_IDS)('%s', (id) => {
    const [head, cls] = HISTORY_HEADS[id]!;
    const patterns = historyPatterns(id);
    expect(patterns.length).toBeGreaterThan(0);
    const slow = patterns.flatMap((re, i) => superlinear(`${id}[${i}]`, head, cls, (text) => {
      const own = new RegExp(re.source, re.flags);
      if (own.global) text.replace(own, '');
      else if (own.sticky) own.exec(text);
      else own.test(text);
    }));
    expect(slow).toEqual([]);
  }, 120_000);
});

// masker-length-1 (plan `docs/superpowers/plans/2026-12-16-redact-long-values-bound.md`): each rule whose value, name or
// run the engine used to read one repetition at a time is driven with one run of 16 MiB and of 32 MiB, in every shape
// `redactValueShapes.ts` builds, and answers exactly what a short run of the same shape gets. Each size of each rule is
// its own case, so a slow box only lengthens one case; the timeout is generous for the same reason.
describe('a run of 16 MiB and of 32 MiB is masked as a short run of the same shape is', () => {
  const MiB = 1024 * 1024;

  it('the long-input cases cover every bounded rule', () => {
    expect([...new Set(longValueCases(64).map((c) => c.id))].sort()).toEqual([...BOUNDED_RULES].sort());
  });

  const sizes = BOUNDED_RULES.flatMap((id) => [16 * MiB, 32 * MiB].map((n) => [id, n] as const));
  it.each(sizes)('%s at %i characters', (id, n) => {
    const step = ruleStep(id, SHAPES);
    const wrong = longValueCases(n).filter((c) => c.id === id).map((c) => checkCase(c, step)).filter((m) => m !== '');
    expect(wrong).toEqual([]);
  }, 600_000);
});

describe('the header rule at 32 KiB', () => {
  const SIZE = 32 * 1024;
  const shapes: Record<string, string> = {
    spaces: 'X-Api-Key:' + ' '.repeat(SIZE) + "'",
    tabs: 'Authorization:' + ' \t'.repeat(SIZE / 2) + '"',
    spacesToEnd: 'Cookie:' + ' '.repeat(SIZE),
    nbsp: 'Private-Token:' + '\u00a0'.repeat(SIZE) + "'",
  };
  it.each(Object.keys(shapes))('a header name, a colon and a long %s run: each profile answers in under 250 ms of CPU', (k) => {
    for (const profile of ['egress', 'linear-egress'] as const) {
      let out = '';
      const ms = cpuMs(() => { out = redact(profile, shapes[k]!, SHAPES); });
      expect(out).toBe(shapes[k]);
      expect(ms, `${profile} took ${ms.toFixed(1)} ms of CPU`).toBeLessThan(250);
    }
  }, 120_000);
});
