# The header rule's value match, bounded (masker-header-1)

Programme effortless-install, run 6024, ticket `masker-header-1`: a follow-up beside wave 17 (settings S2, run 5963).
Task note: `docs/superpowers/programs/effortless-install/masker-header-1.md`.

## Goal

Every rule of the redactor's table (`shared/redact.mjs`) runs in time linear in its input, and the masker's output is
unchanged on every input.

## What was wrong

The egress profiles' `header` rule read a header name, a separator `\s*:\s*` and a value `[^\r\n'"]*[^\s'"]`. The
value's first class also takes whitespace, so after a name and a colon, a long whitespace run with no value character
behind it (a quote, a line break or the end of the text next) is split between the separator and the value at every
position, and each split scans the rest of the run. The cost grows with the square of the run.

## The fix, and why this one

The value now starts on its first character that is not whitespace or a quote: `[^\s'"](?:[^\r\n'"]*[^\s'"])?`. That
first class is disjoint from the separator's `\s*`, so the value can never start inside the whitespace after the colon;
the separator takes the whole run once, the value fails on its first character, and each shorter separator fails on its
first character too.

It answers the same matches. The separator is greedy, so the old value began on the first character after the colon
that is not whitespace, W. When W is a quote, every shorter separator starts the old value on whitespace, which the
old value can only extend over whitespace up to W or a line break, and its last character must not be whitespace, so it
fails as the new rule does. When W is any other character, both values run from W to the last non-whitespace character
before the first line break or quote. The capture groups are the same three, so the replacement is unchanged.

Three shapes were measured on the header families (whitespace runs of 4 KiB to 1 MiB after a header name, ended by a
quote, a line break or the end): the disjoint first character, a lookahead-capture form (`(?=(\s*))\3(?=(value))\4`)
and the rule as it was. The first two are both linear and within noise of each other; the lookahead form adds two
capture groups and a backreference for no measured gain. The disjoint first character is the smaller change, so it is
the one taken. A linear scan in place of the regular expression was not needed.

## Tasks

1. **Twins.** A graph query and a text search for every copy, twin or text pin of the header rule and the rule table.
   Listed in the task note.
2. **Characterization, green on the old rule** (`server/test/redact-header-rule.test.ts`): 39 header rows through
   `egress` and `linear-egress`, and each text profile's answers over the approval corpus as one digest. No source
   change in that commit.
3. **One rule alone.** `ruleStep(id, shapes)` in `shared/redact.mjs` answers one text rule's step, the one every
   profile that lists it runs, so a test can measure and compare one rule. Run one at a time in a profile's order, the
   steps answer what the profile answers (pinned over the corpus). The module's export pin names it. It refuses an
   unknown id, a history rule, and a rule built from a shape that is not given, as its profile does (pinned). A
   single-definition guard (`server/test/single-definition/docs-l0.test.ts`) admits no reader of it outside
   `server/test/`.
4. **Linear-time pins over every rule** (`server/test/redact-linear-cost.test.ts`): every text rule and every history
   rule's patterns, driven at N = 32768 and 2N by adversarial families (a long run of the rule's own class with no
   terminator; long whitespace runs after its head, ASCII, tabs, CR and LF and Unicode spaces; its head repeated with
   each repeat failing). A family passes when doubling its input at most triples its CPU time, or when the doubled
   input stays under the test's floor. Runs are timed in CPU time, interleaved between the two sizes, because the test
   runner's slice caps the CPU its runs share and a throttled run moves the wall clock alone. A control case holds a
   pattern that is quadratic over half its input red at this N, and a linear pass over the same text green. The
   header rule also has four pins at 32 KiB, through both profiles, each under a CPU-time bound. Red on the old rule
   for the header families only.
5. **The fix** (above).
6. **The differential** (in `redact-header-rule.test.ts`): a frozen copy of the old rule, in the test only, against
   `ruleStep('header')` on identical text, text and count both: 20,000 seeded generated inputs (whitespace of every kind
   `\s` takes, characters beside it that it does not, quotes, surrogates), every tail of up to four characters after
   three heads, and the characterized rows.
7. **Mutants.** Reverting the fix leaves the differential and the characterization green and turns the scaling and
   timing pins red; three output-changing mutants turn the differential red; the control, the guard and the shape
   refusal each go red under their own mutant. Recorded in the task note.

## Deviations found

None. The masker's output is unchanged on every input the differential ran, so there is no intended output difference
and no deviation number was used.
