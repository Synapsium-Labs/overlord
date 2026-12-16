// The long-value shapes of the redactor's value-loop rules (masker-length-1), shared by `redact-value-loop.test.ts`,
// which pins them up to 4 MiB, and `redact-linear-cost.test.ts`, which pins them at 16 MiB and 32 MiB. No test here.

const R = '[REDACTED]';

/** The rules whose value is a run of pieces: the five that read a value as bash joins it into one word (`VALUE` in
 *  `shared/redact.mjs`), and `json-pair`, which reads a JSON string. */
export const VALUE_LOOP_RULES = [
  'secret-assigns', 'secret-flag', 'single-dash-secret', 'camel-secret-flag', 'program-flags', 'json-pair',
] as const;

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

export interface LongValueCase { id: string; shape: string; input: string; output: string }

/** Each value-loop rule's long-value cases: a text holding one value of about `n` characters, and the text it masks to,
 *  which is the answer a short value of the same shape gets. */
export function longValueCases(n: number): LongValueCase[] {
  const out: LongValueCase[] = [];
  const word = (id: string, head: string, tail: string): void => {
    for (const [shape, build] of Object.entries(WORDS)) {
      out.push({ id, shape: `${head.trim()} ${shape}`, input: head + build(n) + tail, output: head + R + tail });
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
    out.push({
      id: 'json-pair', shape: `json ${shape}`,
      input: `{"password": "${build(n)}", "user": "me"}`, output: `{"password": "${R}", "user": "me"}`,
    });
  }
  return out;
}
