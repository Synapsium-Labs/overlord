# masker-length-1: the masker on very long values (task note)

Run 6114, wave 18 of effortless-install. Plan: `docs/superpowers/plans/2026-12-16-redact-long-values-bound.md`.
Deviation used: D-9743 (defined in the plan). D-9742 is unused: no output changed.

## Twins

A text search of `shared/`, `server/src`, `server/test`, `agent/`, `pwa/` and `ccd/` (bash, python and the history
modules) for the value loop, the JSON body, the name loops and each counted run of the twelve bounded rules:

- **Copies of the bounded patterns:** none outside `shared/redact.mjs`. The one other copy is the differential's
  frozen old side, in `server/test/redact-value-loop.test.ts`, test only.
- **Pins of the rule table's single home:** `server/test/single-definition/late-census.test.ts`,
  `server/test/single-definition/docs-l0.test.ts`, `server/test/census-w5/redactors.ts`,
  `server/test/redact-profiles.test.ts`, `server/test/docs-shared.test.ts`, `server/test/docs-parity.test.ts`.
- **Readers of the table, not copies:** `shared/docs.ts`, `shared/redact-cli.mjs`, `server/src/coord/redact.ts`,
  `server/src/accounts/shapes.ts`, `ccd/history/lib.mjs`.
- **The caller shape the table reads as data:** `shared/api.ts` (`CREDENTIAL_MASKS`, its `genericSk` and `jwt` rows).
  Unchanged: `boundedRepeats` rewrites the shape when the rule is built.
- **Other shape lists with counted class runs, not copies of this table and not changed here:** `ccd/history/lib.mjs`
  (`SECRET_SHAPE_RES`), `ccd/codexbridge/record.py` (`SCRUB_PATTERNS`), `shared/framesReduce.ts` (`PRIVATE_SHAPES`),
  and the other rows of `CREDENTIAL_MASKS` as its other readers use them. Also named here, unchanged, for follow-up
  `shape-lists-long-1`: `shared/api.ts` (`codexTokenField`), `server/src/accounts/mask.ts` (`CODEX_VALUE_OPEN`,
  `codexValueOpenAt`), `ccd/ccrc` (`_art_masked`), and the shape reader `shared/settingsDoc.ts`.

## The differential

A frozen copy of the twelve rules as they stood at `2199a855f1`, in the test only, against `ruleStep` on identical
text, text and count both, per rule and over the `egress` and `linear-egress` profiles whole:

| set | inputs |
|---|---|
| seeded generated (seed `0x6c656e67`): 1 to 12 parts a line, each a rule head or near-miss head (64), a single piece (quotes, `$'`, escapes, an escaped line feed, separators, whitespace, U+2028, U+2029 bare and after a backslash, U+00A0, U+3000, U+FEFF, an astral pair, a lone surrogate, secret words, `[REDACTED]`), or a run of one of 15 units up to 80 long | 20,000 |
| every tail of up to three characters from a 12-character alphabet after each of the 64 heads (64 x 1,885) | 120,640 |
| the characterized rows, with each counted minimum of `known-token` and one either side of it | 166 |
| **total** | **140,806** |

No input differs. The test pins the count.

The caller's shapes: every `CREDENTIAL_MASKS` shape, read through `boundedRepeats` (exported from `shared/redact.mjs`
for this test), keeps no counted lower bound and matches where the shape itself matches, over its own samples (its
counted minimum and one either side, its classes' edges, near-misses), alone, inside text and twice over. The `jwt`
shape goes through the same rewrite and holds no counted class, so it is left as it is.

## Measurements

Node v24 on the test box. "Old" is the rules at `2199a855f1`; a case is masked right when its output equals the same
shape's at 64 characters.

| rule | old: masked right at 4 MiB | old: at 8 MiB | old: at 16 and 32 MiB | new: 16 MiB | new: 32 MiB |
|---|---|---|---|---|---|
| secret-assigns | yes | no | no | 888 ms | 1,828 ms |
| secret-flag | yes | no | no | 805 ms | 1,964 ms |
| single-dash-secret | yes | no | no | 884 ms | 1,887 ms |
| camel-secret-flag | yes | no | no | 996 ms | 1,893 ms |
| program-flags | yes | no | no | 4,384 ms | 8,760 ms |
| json-pair | yes | no | no | 834 ms | 1,626 ms |
| secret-word | yes | no | no | 64 ms | 124 ms |
| yaml-secret | yes | no | no | 73 ms | 158 ms |
| known-token | yes | no | no | 412 ms | 659 ms |
| token-segments | yes | no | no | 118 ms | 228 ms |
| p-flag | yes | no | no | 22 ms | 48 ms |
| telegram-bot | yes | no | no | 42 ms | 85 ms |

A row's time is all of that rule's long-input shapes together (`redactValueShapes.ts`), building the input included.
Every rule doubles its time with its input. `program-flags` runs four programs' shapes, seven value shapes each.

**Out of this wave, to the follow-ups:** the history json rule's field form (follow-up `history-json-long-1`), and
the docs profile's long runs (follow-up `docs-long-runs-1`).

**The linear-cost pins (wave 17), on the fixed table**, `REDACT_COST_REPORT=1`: every family of every rule green. The
worst ratio (2N over N) of each bounded rule's families:

| rule | worst family | at N = 32,768 | at 2N | ratio |
|---|---|---|---|---|
| json-pair | startsQuote | 0.36 ms | 1.27 ms | 3.55 |
| program-flags | escapedQuotes | 0.05 ms | 0.17 ms | 3.29 |
| yaml-secret | camel | 0.12 ms | 0.37 ms | 3.08 |
| token-segments | startsLine | 0.20 ms | 0.58 ms | 2.82 |
| secret-flag | amps | 0.01 ms | 0.02 ms | 2.63 |
| secret-assigns | tabsQuote | 0.15 ms | 0.36 ms | 2.36 |
| p-flag | startsSpacesQuote | 0.05 ms | 0.11 ms | 2.35 |
| single-dash-secret | startsQuote | 0.30 ms | 0.67 ms | 2.27 |
| camel-secret-flag | startsValue | 0.39 ms | 0.85 ms | 2.19 |
| known-token | startsLine | 0.26 ms | 0.57 ms | 2.18 |
| telegram-bot | valueThenTabs | 0.01 ms | 0.03 ms | 2.08 |
| secret-word | runBare | 0.36 ms | 0.75 ms | 2.05 |

Every ratio above 3 is on a family far under the pin's floor at 2N (the table's last two timing columns), where it
is noise.

## Mutations

Each mutant is one edit to a copy of `shared/redact.mjs` in a temporary tree, run against
`redact-value-loop.test.ts` and `redact-linear-cost.test.ts`. The baseline copy passes all 113 tests.

| mutant | edit | result |
|---|---|---|
| M0 | the fix reverted (the file at `2199a855f1`) | the differential and the characterization green; all 24 long-input pins red |
| M1 | `valueEnd` reads one piece only | killed: differential, both profiles, the long-input pins (25 red) |
| M2 | `VALUE_READ` without `\$?` before `'` | equivalent: a bare `$` is an unquoted character, so the value ends at the same place |
| M3 | `jsonStringEnd` takes a body with no closing quote | killed: differential (3 red) |
| M4 | after a failed JSON body, the search resumes past the head, not at the next character | equivalent: no pair can start inside a failed head or body (its quotes are escaped, and a key never follows `\`) |
| M5 | `NAME_PARTS` without its `__` lookahead | killed: differential (5 red) |
| M6 | `boundedRepeats` leaves a caller's shape as it is | killed: the long-input pins of `known-token` (2 red); the differential green, as for M0. In fix round 1 the caller-shape test reds it too (M25) |
| M7 | `dottedEnd` reads no part | killed: differential, the long-input pins (9 red) |
| M8 | `TOKEN_RUN` from 31 | equivalent: a 31-character run holds no 32-character segment |
| M8b | `TOKEN_SEGMENT` from 31 | killed: differential (2 red) |
| M9 | `camel-secret-flag`'s flag lower case only | killed: differential, the long-input pins (8 red) |
| M10 | `p-flag` from 3 | killed: differential (3 red) |
| M11 | `telegram-bot` id from 4 digits | killed: differential (3 red) |
| M12 | `yaml-secret`'s name parts required | killed: differential (3 red) |
| M13 | `replaceRunOn` counts every span, changed or not | killed: differential (8 red) |
| M14 | `secret-assigns` masks an empty value | killed: differential, both profiles (4 red) |

Fix round 1 adds one slip either side of each counted minimum, and in the caller-shape rewrite, run against
`redact-value-loop.test.ts` alone; its baseline copy passes all 39 tests:

| mutant | edit | result |
|---|---|---|
| M15, M16 | `hvb.`'s minimum one lower, one higher | killed: the pinned rows, the differential, both profiles (4 red each) |
| M17, M18 | `AIza`'s minimum one lower, one higher | killed: the same four (4 red each) |
| M19, M20 | `hvs.`'s minimum one lower, one higher | killed: the same four (4 red each) |
| M21, M22 | `hf_`'s minimum one lower, one higher | killed: the same four (4 red each) |
| M23, M24 | `boundedRepeats` writes the fixed count one lower, one higher | killed: the same four, and the caller-shape test for `anthropic`, `openrouter` and `genericSk` (7 red each) |
| M25 | `boundedRepeats` writes the counted lower bound back | killed: the caller-shape test for the same three shapes (3 red) |

## Comments corrected (F9)

`shared/redact.mjs` (the header's profile list and its note on which rules are steps of their own, the docs shapes
paragraph, the docs rows' comment) and `shared/docs.ts` (`DOCS_REDACT_RULES`): ccd holds no python copy of the docs
rows; its docs helper runs the docs profile through `shared/redact-cli.mjs`.

## Follow-ups

- `docs-long-runs-1`: the docs profile's long runs (above).
- `history-json-long-1`: the history json rule's field form, a `BELT_VERSION` change.
