# The header rule's value match, bounded (`masker-header-1`)

Programme effortless-install, run 6024, a follow-up beside wave 17. Plan:
`docs/superpowers/plans/2026-12-15-redact-header-rule-bound.md`. This note records the twins found, the measurements,
the differential and the mutants. It defines no deviation.

## What changed

- `shared/redact.mjs`: the `header` rule's value is `[^\s'"](?:[^\r\n'"]*[^\s'"])?` (was `[^\r\n'"]*[^\s'"]`). Its
  first character cannot be whitespace, so it is disjoint from the separator's `\s*` and a whitespace run after the
  colon is read once. Same matches (argued in the plan, measured by the differential below).
- `shared/redact.mjs`: `ruleStep(id, shapes)`, one text rule of the table alone, typed in `redact.d.mts` and re-exported
  by `redact.ts`. The export pin in `server/test/redact-profiles.test.ts` names it. It refuses an unknown id, a history
  rule, and a rule built from a shape that is not given (`jwt`, `known-token`), as its profile does; the typing says so
  and the cost test pins it.
- `server/test/single-definition/docs-l0.test.ts`: no shipped source reads `ruleStep`. Only its definition and the typed
  re-export name it on a code line, over shared, server/src, pwa/src, agent/src, ui/src and the `.mjs` under ccd, deploy
  and shared. (The redactor's own single-definition describe is in `late-census.test.ts`, which another run held; the
  redactor census pins in `docs-l0.test.ts` are its neighbours.)
- `server/test/redact-header-rule.test.ts`: the characterization (39 header rows through `egress` and `linear-egress`;
  each text profile's answers over the approval corpus as one digest), written green on the old rule, and the
  differential.
- `server/test/redact-linear-cost.test.ts`: the linear-time pins over every rule, their control case, and the header
  rule's four 32 KiB pins.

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
| seeded generated (seed `0x6d61736b`): names and near-miss names, separators, whitespace runs of ASCII spaces, tabs, CR, LF, CR LF, VT, FF, U+00A0, U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and U+FEFF, both quotes, value pieces, and characters `\s` does not take (U+0085, U+180E, U+200B), an astral pair and lone surrogates, up to ten pieces a line | 20,000 |
| every tail of up to four characters (space, tab, CR, LF, U+00A0, U+2028, both quotes, a letter) after three heads, bare, with a value after it, and inside a line with a second header | 66,429 |
| the characterized rows | 39 |
| **total** | **86,468** |

No input differs.

## Measurements

Every rule of the table, text and history, is driven by 22 adversarial families at N = 32768 and 2N characters; a
history rule is read as lib reads it, a global pattern over the text and a sticky one at its start. Each family is timed
in CPU time, its runs at the two sizes interleaved, the fastest of four. A family passes when doubling its input at most
triples its CPU time, or when the doubled input stays under the test's floor. Every family of every rule is in the
test; `REDACT_COST_REPORT=1` prints them.

- **The fixed table:** every family of every rule passes, in three runs out of three. Every family whose doubled input
  comes anywhere near the floor doubles its time (ratio about 2: linear). A ratio above 2 shows up only on families far
  under the floor, where it is noise, and none of them is measured again.
- **The slowest linear family** is `history-named-head` on a run of one-letter words (`a.a.a…`, `a-a-a…`): well under
  the floor at 2N, at a ratio of about 2, and flat per character from 8 KiB to 512 KiB when run alone. Its constant is
  set by the name's `{0,255}` bound. Its bytes are part of every stored history index text, so it is reported, not
  changed here.
- **`secret-flag` and `secret-assigns`,** on families with tens of thousands of separate matches (repeated
  `--password a`, repeated `TOKEN=   '`), grow a little faster than their input between 256 KiB and 1 MiB and far slower
  than a quadratic. That is the cost of building the replaced text, not backtracking; both pass the pin.
- **The control** (a pattern that is quadratic over half its input, and a linear pass over the same text): the
  quadratic is past the floor at 2N, at a ratio of about 4, in every run; the linear pass is green.
- **The old rule:** the six whitespace families of the header rule (spaces then a quote, spaces to the end, spaces and
  tabs then a quote, U+00A0, U+2028 and U+3000 runs) fail the pin at a ratio of about 4, quadratic; the four 32 KiB
  pins fail their bound. On the fixed rule all of them pass.

**Why N = 32768 and CPU time (review round 1).** At the earlier N = 8192 a quadratic over only half its input could
finish under the floor, so the pin could pass it; at 32768 the control is past the floor on every run, and setting N
back to 8192 turns the control red (mutation table). The test runner's slice caps the CPU its runs share, and a
throttled run moves the wall clock but not its CPU time: on the wall clock, inside the slice, a linear family read
ratios from about 1.2 to 4.8 between runs and the slowest one crossed the floor once; on CPU time the same families read
about 2. A red within a few times the floor is measured once more and counts only if it holds; a clear red is not.

## Mutation table

Each mutant was applied with the file tools, the named tests run, and the file restored from git (the scratch importer
removed).

| mutant | change | differential | characterization | scaling pin | 32 KiB pins | other |
|---|---|---|---|---|---|---|
| revert the fix | value `[^\r\n'"]*[^\s'"]` | green (3/3) | green | **red** (`header`: 6 families) | **red** (4/4) | |
| keep trailing whitespace | value's last class `[^'"]` | **red** (3/3) | **red** (24 rows) | green | green | |
| value may start on whitespace | value's first class `[^'"]` | **red** (3/3) | **red** (8 rows) | green | **red** (4/4: the output differs) | |
| value of one character unmasked | tail not optional | **red** (3/3) | **red** (24 rows) | green | green | |
| the pin's N back to 8192 | `N = 8192` | | | | | **red**: the control's quadratic reads as linear |
| a reader of `ruleStep` outside the tests | a scratch `server/src` file importing it | | | | | **red**: the guard names the file |
| `ruleStep` fills a missing shape | `rule.make(shapes ?? {…})` | | | | | **red**: the shape refusal pin |

Reverting the fix leaves the differential and the characterization green and turns every scaling and timing pin of the
header rule red, as the plan requires.

## Checks run

- The redact suites, the redactor's readers (`docs-shared`, `docs-parity`, `history-redact-profiles`, `history-lib`,
  `ccd-docs-helper-redactor`, `unprintable-characterization`, `ownership`, `kit-mcp-remote`, `gateway-passthrough`,
  `coord-store`) and the guards (`single-definition/late-census`, `single-definition/docs-l0`, `consolidation-census`,
  `anchors`, `citations`): green, but for one case of `history-lib` that timed out under load in a large batch and
  passed alone.
- Review round 1: `redact-linear-cost`, `redact-header-rule`, `redact-profiles` and `single-definition/docs-l0`, green;
  `redact-linear-cost` three times in a row.
- `deviation-refs`: green against `origin/main`.
- `tsc --noEmit` over `server/tsconfig.json`: clean. Over `server/test/tsconfig.tests.json`: no error in a file this
  change touches (the 8 it reports are in `agent/src`, whose dependencies are not installed in this workspace).
