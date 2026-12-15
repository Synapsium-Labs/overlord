# The header rule's value match, bounded (`masker-header-1`)

Programme effortless-install, run 6024, a follow-up beside wave 17. Plan:
`docs/superpowers/plans/2026-12-15-redact-header-rule-bound.md`. This note records the twins found, the measurements,
the differential and the mutants. It defines no deviation.

## What changed

- `shared/redact.mjs`: the `header` rule's value is `[^\s'"](?:[^\r\n'"]*[^\s'"])?` (was `[^\r\n'"]*[^\s'"]`). Its
  first character cannot be whitespace, so it is disjoint from the separator's `\s*` and a whitespace run after the
  colon is read once. Same matches (argued in the plan, measured by the differential below).
- `shared/redact.mjs`: `ruleStep(id, shapes)`, one text rule of the table alone, typed in `redact.d.mts` and re-exported
  by `redact.ts`. The export pin in `server/test/redact-profiles.test.ts` names it.
- `server/test/redact-header-rule.test.ts`: the characterization (39 header rows through `egress` and `linear-egress`;
  each text profile's answers over the approval corpus as one digest), written green on the old rule, and the
  differential.
- `server/test/redact-linear-cost.test.ts`: the linear-time pins over every rule, and the header rule's four 32 KiB
  timing pins.

## Twins

The graph query (`graphify query`) ran against the main checkout's graph, built 2026-09-02 (this workspace has none),
so its answer was a stale lead. It named no redactor file. A text search of `shared/`, `server/src`, `server/test`,
`agent/`, `pwa/` and `ccd/` (bash, python, jq, awk and the history modules) found:

- **No copy or twin of the header rule** in any language. Its pattern is spelt once, in `shared/redact.mjs`, and no test
  pins its text. The only other `[^\r\n'"]*[^\s'"]` tail is the egress `yaml-secret` rule's, whose value already starts
  on a non-space character (`[^\s'"](?:…)?`): the bounded shape, linear by measurement.
- **The rule table's single home is pinned by:** `single-definition/late-census.test.ts` (one redaction rule table,
  D-5867, by `consolidationCensus.ts#redactRuleTables`); `single-definition/docs-l0.test.ts` (the docs rows' fragments in
  one file, and `census-w5/redactors.ts#pythonRedactorTables` at zero: ccd's python `REDACT_RULES` copy is gone, and
  ccd's docs helper runs this table through `shared/redact-cli.mjs`); `redact-profiles.test.ts` (the export list);
  `docs-shared.test.ts` (the L0 refusal patterns over the file's bytes).
- **Readers of the table, not copies:** `ccd/history/lib.mjs` (`historyRules`, `PEM_PRIVATE_KEY_SOURCE`),
  `shared/redact-cli.mjs` (ccd's docs helper, whose installed copy ccd checks by `__CCD_REDACT_SHA256`, stamped at
  install, so a source change needs no pin edit), `shared/docs.ts`, `server/src/coord/redact.ts`,
  `server/src/accounts/shapes.ts` (`pemBlockSpans`).

Nothing to fix outside `shared/redact.mjs`.

## The differential

A frozen copy of the old rule, in the test only, against `ruleStep('header')` on identical text, text and count both:

| set | inputs |
|---|---|
| seeded generated (seed `0x6d61736b`): names and near-miss names, separators, whitespace runs of ASCII spaces, tabs, CR, LF, CR LF, VT, FF, U+00A0, U+1680, U+2028, U+2029, U+3000 and U+FEFF, both quotes, value pieces, up to ten pieces a line | 20,000 |
| every tail of up to four characters (space, tab, CR, LF, U+00A0, U+2028, both quotes, a letter) after three heads, bare, with a value after it, and inside a line with a second header | 66,429 |
| the characterized rows | 39 |
| **total** | **86,468** |

No input differs.

## Measurements

Each rule's slowest family on the fixed table, the fastest of three runs after a warm-up, at N = 8192 and 2N (local
run, `REDACT_COST_REPORT=1 … --silent=false`). Every family of every rule is in the test; this table keeps one row per
rule. A history rule is read as lib reads it: a global pattern over the text, a sticky one at its start.

| rule | slowest family | ms at 8192 | ms at 16384 | ratio |
|---|---|---|---|---|
| `pem-block` | startsLine | 0.12 | 0.14 | 1.12 |
| `json-pair` | startsQuote | 0.14 | 0.34 | 2.48 |
| `yaml-secret` | valueThenSpaces | 0.13 | 0.26 | 2.01 |
| `jwt` | startsValue | 0.04 | 0.09 | 1.98 |
| `secret-assigns` | startsSpacesQuote | 0.10 | 0.32 | 3.06 |
| `program-flags` | lineBreaks | 0.40 | 0.86 | 2.17 |
| `header` | startsLine | 0.17 | 0.36 | 2.07 |
| `bearer` | startsLine | 0.13 | 0.27 | 2.00 |
| `secret-word` | tabsQuote | 0.09 | 0.19 | 1.98 |
| `url-userinfo-quoted` | lineSeparators | 0.04 | 0.07 | 1.87 |
| `url-userinfo` | run | 0.12 | 0.23 | 1.95 |
| `user-quoted` | startsLine | 0.04 | 0.08 | 1.96 |
| `user-flag` | lineSeparators | 0.12 | 0.23 | 1.97 |
| `proxy-userinfo` | lineSeparators | 0.12 | 0.23 | 1.99 |
| `cert-pass` | lineSeparators | 0.08 | 0.15 | 1.95 |
| `user-empty-pass` | lineSeparators | 0.08 | 0.16 | 2.06 |
| `p-flag` | startsSpacesQuote | 0.02 | 0.06 | 2.52 |
| `p-quoted` | startsLine | 0.30 | 0.60 | 2.02 |
| `secret-flag` | startsValue | 0.12 | 0.55 | 4.52 |
| `single-dash-secret` | startsValue | 0.29 | 0.60 | 2.06 |
| `camel-secret-flag` | nbsp | 0.12 | 0.23 | 1.90 |
| `rdp-pass` | startsValue | 0.33 | 0.64 | 1.95 |
| `pass-arg` | amps | 0.02 | 0.04 | 1.94 |
| `slack-hook` | runQuote | 0.02 | 0.04 | 2.04 |
| `telegram-bot` | startsQuote | 0.04 | 0.08 | 2.01 |
| `known-token` | runBare | 0.32 | 0.65 | 2.04 |
| `token-segments` | startsQuote | 0.11 | 0.22 | 2.06 |
| `docs-url-userinfo` | lineSeparators | 0.12 | 0.24 | 1.99 |
| `docs-query-token` | lineSeparators | 0.03 | 0.05 | 1.99 |
| `docs-gh-token` | startsValue | 0.06 | 0.11 | 2.01 |
| `docs-linear-key` | run | 0.01 | 0.03 | 1.82 |
| `docs-authorization` | lineSeparators | 0.13 | 0.26 | 1.98 |
| `history-json` | runQuote | 0.06 | 0.13 | 2.08 |
| `history-named-head` | dots | 7.28 | 16.53 | 2.27 |
| `history-named-tail` | name | 0.36 | 0.36 | 0.98 |
| `history-named-value-v1` | run | 0.02 | 0.03 | 1.83 |
| `history-bearer` | tabsQuote | 0.03 | 0.07 | 1.95 |
| `history-mail-token` | tabsQuote | 0.03 | 0.07 | 2.13 |
| `history-bearer-sticky` | spacesQuote | 0.02 | 0.04 | 1.95 |
| `history-mail-token-sticky` | spacesQuote | 0.02 | 0.05 | 2.07 |
| `history-query` | runQuote | 0.01 | 0.03 | 2.01 |
| `history-named-value` | run | 0.17 | 0.32 | 1.95 |

On the old rule, the header families (same run as the revert mutant below):

| family | ms at 8192 | ms at 16384 | ratio |
|---|---|---|---|
| header name, colon, spaces, quote | 84.89 | 365.01 | 4.30 |
| header name, colon, spaces to the end | 77.91 | 324.71 | 4.17 |
| header name, colon, spaces and tabs, quote | 78.29 | 318.69 | 4.07 |
| header name, colon, U+00A0 run, quote | 73.30 | 273.61 | 3.73 |
| header name, colon, U+2028 run, quote | 119.82 | 486.83 | 4.06 |
| header name, colon, U+3000 run | 125.54 | 523.45 | 4.17 |

At 32 KiB through `egress`, the old rule took 1366 to 1417 ms on the four timing shapes; the fixed rule takes under
1 ms.

Two rows were re-measured at larger sizes, because a sub-millisecond ratio read above 3 in one run (`secret-flag`'s
repeated `--password a`, `secret-assigns`' repeated `TOKEN=   '`). Each grows about 6 times for 4 times the input
between 256 KiB and 1 MiB (88 ms and 29 ms at 1 MiB), on families with tens of thousands of separate matches; a
quadratic rule grows 16 times. That is the cost of building the replaced text, not backtracking, and both stay linear at
the sizes the pins use. `history-named-head` costs about 1.5 µs a character on a run of one-letter words (`a.a.a…`),
flat from 8 KiB to 512 KiB: linear, its constant set by the name's `{0,255}` bound. Its bytes are part of every stored
history index text, so it is reported, not changed here.

## Mutation table

Each mutant was applied to the fixed rule in `shared/redact.mjs`, both test files run, and the file restored from git.

| mutant | change | differential | characterization | scaling pin | 32 KiB timing pins |
|---|---|---|---|---|---|
| revert the fix | value `[^\r\n'"]*[^\s'"]` | green (3/3) | green (81/81) | **red** (`header`: 6 families, ratio 3.73 to 4.30) | **red** (4/4, 1366 to 1417 ms) |
| keep trailing whitespace | value's last class `[^'"]` | **red** (3/3) | **red** (24 rows) | green | green |
| value may start on whitespace | value's first class `[^'"]` | **red** (3/3) | **red** (8 rows) | green | **red** (4/4: the output differs) |
| value of one character unmasked | tail not optional | **red** (3/3) | **red** (24 rows) | green | green |

Reverting the fix leaves the differential and the characterization green and turns every scaling and timing pin of the
header rule red, as the plan requires.

## Checks run

- The redact suites, the redactor's readers (`docs-shared`, `docs-parity`, `history-redact-profiles`, `history-lib`,
  `ccd-docs-helper-redactor`, `unprintable-characterization`, `ownership`, `kit-mcp-remote`, `gateway-passthrough`,
  `coord-store`) and the guards (`single-definition/late-census`, `single-definition/docs-l0`, `consolidation-census`,
  `anchors`, `citations`): 3,884 passed and one timed out under load (`history-lib`'s window case, 28 s against a 20 s
  budget in a 22-file batch), green alone in 7.7 s.
- `deviation-refs`: green against `origin/main`.
- `tsc --noEmit` over `server/tsconfig.json`: clean. Over `server/test/tsconfig.tests.json`: no error in a file this
  change touches (the 8 it reports are in `agent/src/testbox`, whose dependencies are not installed in this workspace).
