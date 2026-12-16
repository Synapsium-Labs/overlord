// The long-input shapes of the redactor's rules that masker-length-1 bounds (plan
// `docs/superpowers/plans/2026-12-16-redact-long-values-bound.md`), shared by `redact-value-loop.test.ts`, which pins
// them up to 4 MiB, and `redact-linear-cost.test.ts`, which pins them at 16 MiB and 32 MiB. No test here.

const R = '[REDACTED]';

/** The rules whose value is a run of pieces: the five that read a value as bash joins it into one word (`VALUE` in
 *  `shared/redact.mjs`), and `json-pair`, which reads a JSON string. */
export const VALUE_LOOP_RULES = [
  'secret-assigns', 'secret-flag', 'single-dash-secret', 'camel-secret-flag', 'program-flags', 'json-pair',
] as const;

/** The other rules this wave bounds (D-9743): a name read as a run of parts (`secret-word`, `yaml-secret`, and the
 *  flag of `camel-secret-flag`), and a run with a counted lower bound (`known-token`'s arms, `token-segments`,
 *  `p-flag`, `telegram-bot`). */
export const LONG_RUN_RULES = ['secret-word', 'yaml-secret', 'known-token', 'token-segments', 'p-flag', 'telegram-bot'] as const;

/** Every rule this wave bounds. */
export const BOUNDED_RULES: readonly string[] = [...VALUE_LOOP_RULES, ...LONG_RUN_RULES];

/** A bash word of about `n` characters, built from one shape of piece. */
const WORDS: Readonly<Record<string, (n: number) => string>> = {
  plain: (n) => 'a'.repeat(n),
  escapes: (n) => '\\a'.repeat(n / 2),
  doubleQuoted: (n) => `"${'a b'.repeat(n / 3)}"`,
  singleQuoted: (n) => `'${'a b'.repeat(n / 3)}'`,
  ansiQuoted: (n) => `$'${'a b'.repeat(n / 3)}'`,
  emptyQuotes: (n) => '""'.repeat(n / 2),
  mixed: (n) => `a"b"'c'\\d$'e'`.repeat(n / 13),
};

/** A JSON string's body of about `n` characters, built from one shape. */
const JSON_BODIES: Readonly<Record<string, (n: number) => string>> = {
  plain: (n) => 'a'.repeat(n),
  escapedQuotes: (n) => '\\"'.repeat(n / 2),
  escapedSlashes: (n) => '\\\\'.repeat(n / 2),
  mixed: (n) => 'a\\"b\\\\c\\u0041'.repeat(n / 13),
};

/** One long-input case. Its texts are built on demand, one case at a time, since a run of 32 MiB per case would hold
 *  every case's text at once. */
export interface LongValueCase { id: string; shape: string; masked: number; build(): { input: string; output: string } }

/** '' when a step's answer is the case's, else a short account of where it differs: an assertion's own diff of two
 *  texts of many MiB would print them whole. */
export function mismatch(c: LongValueCase, output: string, got: { text: string; masked: number }): string {
  if (got.text === output && got.masked === c.masked) return '';
  let i = 0;
  while (i < got.text.length && got.text[i] === output[i]) i++;
  const near = (s: string): string => JSON.stringify(s.slice(Math.max(0, i - 20), i + 40));
  return `${c.id} ${c.shape}: masked ${got.masked} (want ${c.masked}), length ${got.text.length} (want ${output.length}), `
    + `first difference at ${i}: got ${near(got.text)}, want ${near(output)}`;
}

/** Runs `step` over the case's input: '' when it answers the case's output and count, else what it answered (or the
 *  name of the error it raised). */
export function checkCase(c: LongValueCase, step: (text: string) => { text: string; masked: number }): string {
  const { input, output } = c.build();
  try {
    return mismatch(c, output, step(input));
  } catch (err) {
    return `${c.id} ${c.shape}: ${(err as Error).name}`;
  }
}

/** Each bounded rule's long-input cases: a text holding one run of about `n` characters, and the text it masks to,
 *  which is the answer a short run of the same shape gets. */
export function longValueCases(n: number): LongValueCase[] {
  const out: LongValueCase[] = [];
  const add = (id: string, shape: string, build: () => { input: string; output: string }): void => {
    out.push({ id, shape, masked: 1, build });
  };
  const word = (id: string, head: string, tail: string): void => {
    for (const [shape, build] of Object.entries(WORDS)) {
      add(id, `${head.trim()} ${shape}`, () => ({ input: head + build(n) + tail, output: head + R + tail }));
    }
  };
  word('secret-assigns', 'export GH_TOKEN=', ' next');
  word('secret-flag', 'tool --password ', ' next');
  word('single-dash-secret', 'keytool -storepass ', ' next');
  word('camel-secret-flag', 'tool --accessToken ', ' next');
  word('program-flags', 'docker login -p ', ' host');
  word('program-flags', 'ldapsearch -w ', ' -x');
  word('program-flags', 'redis-cli -a ', ' ping');
  word('program-flags', 'gh secret set X --body ', ' -R r');
  for (const [shape, build] of Object.entries(JSON_BODIES)) {
    add('json-pair', `json ${shape}`, () => ({
      input: `{"password": "${build(n)}", "user": "me"}`, output: `{"password": "${R}", "user": "me"}`,
    }));
  }
  // A long name, its value masked and the name kept (a YAML value runs to the end of its line).
  const named = (id: string, shape: string, name: () => string, sep: string, tail: string): void => {
    add(id, shape, () => { const nm = name(); return { input: `${nm}${sep}v1${tail}`, output: `${nm}${sep}${R}${tail}` }; });
  };
  named('secret-word', 'long name', () => `${'a_'.repeat(n / 2)}TOKEN`, ' ', ' next');
  named('yaml-secret', 'long name', () => `${'a_'.repeat(n / 2)}token`, ': ', '\nnext: 1');
  named('camel-secret-flag', 'long flag', () => `tool --a${'Bc'.repeat(n / 2)}Token`, ' ', ' next');
  // A long run with a counted lower bound, masked whole.
  const whole = (id: string, shape: string, run: () => string, head = 'x ', tail = ' next', kept = ''): void => {
    add(id, shape, () => ({ input: `${head}${run()}${tail}`, output: `${head}${kept}${R}${tail}` }));
  };
  const run = (): string => 'a'.repeat(n + 160);   // past every arm's lower bound (`hvb.` takes 138) even at a small `n`
  whole('known-token', 'sk', () => `sk-${run()}`);
  whole('known-token', 'AIza', () => `AIza${run()}`);
  whole('known-token', 'hf', () => `hf_${run()}`);
  whole('known-token', 'hvs', () => `hvs.${run()}`);
  whole('known-token', 'hvb', () => `hvb.${run()}`);
  whole('known-token', 'ya29 dotted', () => `ya29.${'a.'.repeat(n / 2)}a`);
  whole('token-segments', 'alnum run', () => 'a1'.repeat(n / 2));
  whole('token-segments', 'long segment in a path', () => 'a1'.repeat(n / 2), 'path/', '/end');
  whole('telegram-bot', 'long id', () => `bot${'1'.repeat(n)}:${'a'.repeat(20)}`);
  whole('telegram-bot', 'long token', () => `bot12345:${run()}`);
  whole('p-flag', 'long attached value', () => `-p${run()}`, ' ', ' next', '-p');
  return out;
}
