# The masker on very long values, bounded (masker-length-1)

Programme effortless-install, run 6114, wave 18, ticket `masker-length-1`. It follows `masker-header-1` (#5027).
Task note: `docs/superpowers/programs/effortless-install/masker-length-1.md`.

## Goal

The masker (`shared/redact.mjs`) handles a value of any length its callers can pass, and its output is unchanged on
every input it handled before. The space a match takes does not grow with the length of the value it reads.

## What was wrong

Some rules read their value as a repeated group: the bash word `VALUE` (`(?:"[^"]*"|\$?'[^']*'|\\.|[^\s;&|'"\\])+`),
which `secret-assigns`, `secret-flag`, `single-dash-secret`, `camel-secret-flag` and the program-scoped words of
`program-flags` read, and the JSON string body of `json-pair` (`(?:[^"\\\n]|\\.)*`). The regular-expression engine
keeps state for every repetition of such a group, so a match over one very long value holds state in proportion to
its length. The same holds for a single class with a counted lower bound (`[A-Za-z0-9]{32,}`), which the engine does
not run as a plain class loop, and for the name loops `(?:[A-Za-z0-9]+_)+` and `(?:[A-Z][a-z0-9]*)*?`. A run of one
class with `+` or `*`, and a class with a fixed count, are read without that state.

So the wave covers more rules than the value loop alone (D-9743): `known-token`'s counted arms (the generic `sk-`
shape its caller passes, `AIza`, `hf_`, `hvs.`, `hvb.`) and `ya29.`'s dotted tail, `token-segments`, `p-flag`,
`telegram-bot`, and the names of `secret-word`, `yaml-secret` and `camel-secret-flag`. Each was found by driving every
text rule with every input family of `redact-linear-cost.test.ts` at a long size; the measurements are in the
task note. The docs profile and the history rules are left to follow-ups (below).

## The fix, and why this one

Four shapes, each answering the same matches as the pattern it replaces:

1. **The bash word and the JSON string body are read by a scan.** `valueEnd` reads one piece at a time with a sticky
   expression (`"[^"]*"`, `\$?'[^']*'`, `\\.`, or a run of unquoted characters), and `jsonStringEnd` reads a JSON
   string's body the same way (a run of plain characters, or one escape). Every piece starts on a different
   character, so the scan has one way to read a value: it takes the same pieces as the greedy loop, and ends where it
   ends. A pattern that used to end in `VALUE` now ends in a lookahead for its first piece, so it matches where it
   did, and `replaceRunOn` runs each match on through the scanned value. The JSON head has one reading only, so a
   body with no closing quote fails the match at that start, and the search goes on from the next character, as the
   old pattern's did.
2. **A counted lower bound is a fixed count and a run**: `X{n,}` is written `X{n}X*`. Both take the same strings and
   try them in the same order, longest first. The caller's credential shape (`genericSk`, whose one home is
   `CREDENTIAL_MASKS` in `shared/api.ts`) reaches the masker as data, so `boundedRepeats` rewrites a counted class in
   a caller's shape the same way when the rule is built, and `shared/api.ts` is unchanged. The caller's `jwt` shape
   goes through `boundedRepeats` too; it holds no counted class today, so the rewrite leaves it as it is.
3. **A name of parts is a class run that refuses `__`.** `(?:[A-Za-z0-9]+_)+K` is
   `(?![A-Za-z0-9_]*__)[A-Za-z0-9][A-Za-z0-9_]*_K`, and the optional prefix of `yaml-secret` the same inside its
   group; the name is followed by a character outside the class, so the lookahead reads the name and no further.
   `camel-secret-flag`'s `[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)*?` takes exactly `[a-z][A-Za-z0-9]*`, and the flag is the
   whole word before its separator, so the captured flag is the same text.
4. **`ya29.`'s dotted tail is read by a scan**, `dottedEnd`, one `.word` at a time, after the pattern matched the
   first part. Nothing else in `KNOWN_TOKEN` can start on `ya29.`, so the match it extends is the one the pattern took.

Measured against the alternatives (task note): a lookahead-capture `(?=(VALUE))\1` holds the same state inside the
lookahead; JavaScript has no possessive quantifier; a run-length piece inside the loop (`[^...]+`) only helps values
with few pieces, and an escape-dense value (`\a\a\a…`) still repeats once per piece; a chunked match cuts a value at a
chunk edge and needs a second rule for the join. A length cap is not a fix: it would leave a long value as it is.
The scan is linear, holds no state per piece, and keeps the pattern's own reading.

## Tasks

1. **Twins.** Every copy, twin or text pin of the value loop and the rule table, listed in the task note.
2. **Characterization, green on the old rules** (`server/test/redact-value-loop.test.ts`): every bounded rule's answers
   input by input, and long runs masked as a short run of the same shape. No source change in those
   commits. The long-input shapes live in `server/test/redactValueShapes.ts`, shared with the cost test.
3. **The fix** (above), in `shared/redact.mjs`.
4. **The differential** (in `redact-value-loop.test.ts`): a frozen copy of every changed pattern and step, in the test
   only, against `ruleStep` on identical text, text and count both, over seeded generated inputs short enough for the
   old rules (quotes, escapes, separators, whitespace, Unicode, several pairs on one line, near-misses), and over the
   egress and linear-egress profiles whole.
5. **Long-input pins** (`server/test/redact-linear-cost.test.ts`): each bounded rule's long-input shapes at two long
   sizes (set in the test) masked exactly as at 64 characters. The linear-cost pins stay as they were and stay green.
6. **The rule-table comments** in `shared/redact.mjs` and `shared/docs.ts`, corrected to the table (comments only).
7. **Mutants.** Reverting the fix leaves the differential green and turns the long-input pins red; recorded in the
   task note.

## Follow-ups

- `docs-long-runs-1`: the docs profile's `docs-gh-token` (a counted run), and the docs rules read with the Unicode
  flag. ccd holds no copy of them (its docs helper runs this table through
  `shared/redact-cli.mjs`), so the change is this file's alone.
- `history-json-long-1`: the history json rule's field form. Its bytes are part of every stored history index text,
  so a change to it is a `BELT_VERSION` change, the history programme's.

## Deviations found

- **D-9743** (masker-length-wider-than-the-value-loop): the brief named the six value-loop rules. Driving every text
  rule with every family of the linear-cost test at a long size showed the same space growth in `known-token`'s
  counted arms and dotted tail, `token-segments`, `p-flag`, `telegram-bot`, and the names of `secret-word`,
  `yaml-secret` and `camel-secret-flag`. The coordinator ruled them into this wave (every egress and linear-egress
  rule), and the docs and history rules out, to the two follow-ups above.
