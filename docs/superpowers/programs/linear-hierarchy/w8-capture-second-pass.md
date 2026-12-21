# Run 5810 (`w8-capture-second-pass`): error codes scrubbed against every word of the capture

Linear hierarchy wave 8, second follow-up to the one attached-issues capture (#4759, then the minors of #4782; Refs
#3123). Plan Task 8.3. Review 5797's A2 found one gap in the capture's privacy scrub, and the coordinator ruled the
behaviour fix into this run. Review 5806 (round 3 of #4782) gave the exact conditions of the gap (its F4) and five text
points, which this run also closes.

## The gap, and the fix

`StandIns.code` (`server/src/linking/attachedCapturePolicy.ts`) replaces a GraphQL error code whole by the stand-in of
a known word the code holds as an underscore-bounded run. It knows the words registered when it is called. Before this
run, `scrubCall` called it inside each failed call, and the scrub walks the calls in order. So a team key first met in
a LATER call (in that call's nodes, or in its body's strings, where `text` meets each identifier and registers its key)
was not yet known when an EARLIER failed call's codes were scrubbed. A code such as `OPS_LIMIT` then kept `OPS`
verbatim. Only team keys can arrive late: the URL keys and the workspaces are all registered by the heads, and a
repository slug cannot sit inside a code.

**The fix defers the code scrub to the end of `scrubAttachedCapture`.** `scrubCall` no longer scrubs a failed call's
codes. It hands the call and its raw codes (`errorCodes`, unchanged) to a list, and `scrubAttachedCapture`, after every
head, URL, node and body string has registered its words, sets each call's `codes` by `StandIns.code`, then cuts each to
its bound, as before.

Why deferral and not a second pass over the codes: a second pass over codes already scrubbed would scrub stand-ins
again (a real team key `TEAM` would eat the `TEAM` of `TEAM-A`), which the one-pass rule of the scrub exists to prevent.
A second pass over the RAW codes is deferral by another name, with two scrub sites. Deferral keeps ONE code-scrub rule,
`StandIns.code`, called from ONE place, with no copy of it.

Why the deferral moves no other stand-in: a code's grammar (`^[A-Z][A-Z0-9_]{0,63}$`) holds no hyphen, so no UUID,
identifier or hyphenated URL key is in one, and `code` reaches `text` only with a known word or with a code that holds
none, so it registers no word of its own. Every other value is scrubbed exactly as before and in the same order. The
`codes` member is still the last one set on a failed call, so its key order in the stored JSON is unchanged.

**What changes, and only for a capture with a late key:** a code holding a late key is now that key's stand-in. One
case of that is worth stating. A code holding BOTH a word known earlier and a late key is the stand-in of the longest
of them (`StandIns.code`'s rule, unchanged). When the late key is not longer than the earlier word, the code comes out
as before (the earlier word's stand-in; on equal length the word registered first wins, by the stable sort). When the
late key is longer, the code is now the late key's stand-in, where before it was the earlier word's. Either way the code
is one whole stand-in and nothing of either key survives. A case pins each. A capture with no late key scrubs
byte-identically: the 54 existing tests of the four capture suites pass unchanged.

## Red, then green

The tests, in `server/test/linking-attached-capture.test.ts`, under "a team key first met in a later call (review
5797's A2)", fixtures only (nothing calls Linear):

| Case | Before the fix | With the fix |
|---|---|---|
| (a) a code joined with key `OPS` by an underscore (`OPS_LIMIT`, `RATE_OPS`, and `OPS` whole), `OPS` first met in the second call's node | red: the codes came back verbatim | green: `TEAM-A` each, and no `ops` in either case anywhere in the capture |
| (b) the same with `OPS` first met only in the second call's body string (`see OPS-4`, no nodes) | red | green |
| (a') the same with `OPS` first met in a later SLOT's call | red | green |
| (c) a code holding `OPS` and the head's team key `ENG` (`ENG_OPS_LIMIT`, `OPS_ENG`) | green: `TEAM-A` (ENG) | green: `TEAM-A`, unchanged |
| (d) a code holding `ENG` and the longer late key `PLATFORM` (`ENG_PLATFORM_LIMIT`) | red: `TEAM-A` (ENG) | green: `TEAM-B` (PLATFORM) |

Measured through the fleet test slice from `server/`: with the new tests and the code as on main (which is the fix
reverted), the file was red, 4 failed and 21 passed: (a), (b), (a') and (d), with (c) passing. With the fix, the file is
green, 25 of 25. (d) is red before the fix by design: it pins the one output a late key changes beyond the leak.

The F1 test's comment ("nothing partial of the key survives") is now true for every call order, and (a) pins it.

## Review 5806's text points

Each was checked against the code at this run's tip before it was changed.

| Point | What it became |
|---|---|
| F1: the F1 test comment said "nothing partial of the key survives" while the gap stood | True now: the comment adds "whichever call of the capture meets the key first", and case (a) pins it. |
| F2: the wave-8 note's Deviations found preamble names D-9585 and D-9586 as defined by the plan | True at this run's base: main's plan (`docs/superpowers/plans/2026-11-10-linear-hierarchy.md`) defines both, and this branch was cut from main. Not edited: the coordinator's ledger pull request owns that paragraph. |
| F3: the policy's head comment gave the scrub order without the URL step | It now reads: each slot's head, then the URLs, then each slot's calls in order (a call's nodes before its body), and last every failed call's error codes, which register no word of their own. |
| F4: the A2 sentences overstated "verbatim" and named only a later call's node | The gap is closed, so the sentences now say what the code does: the codes are scrubbed after every other value, so a team key first met in a later call, in its nodes or its body's strings, is a stand-in in an earlier failed call's code too. Changed in the policy's head comment, `StandIns.code`'s comment (which also says the longest word wins and that a code registers no word), the wave-8 note's scrub section and scrub order, and `w8-capture-minors.md` (its F1 row, and its fix-round-2 A2 row, which keeps what that round did and says this run fixed it). |
| F5: the minors note's F5 row said "the head commit carries a `Ledger-Edit` trailer" for it | It now says the head commit of the round that made the edit carried one, and that later heads carried trailers of their own, since the ledger guard reads only the pull request's head commit. |
| A1: the `NAME_RE` comparison was stated for `programme` too | The `NAME_RE` comment, the wave-8 note's A4 row and the minors note's F4 row now say that the other linking doors check only `project` with `isWsProject`, and none takes a `programme`, so no door grammar exists to compare `programme` with. The three differences for `project` (a dot, the 128 bound, a leading `-`) are kept as they were; they are true. |

Not edited, as the addendum asked: the first paragraph under "Deviations found" in `w8-attached-capture.md` and the
paragraph under "Departures from the brief" in `w8-capture-minors.md`.

## Departures from the brief

None. One output a late key changes besides the leak is stated above (case (d)): a code holding both an earlier word and
a longer late key is now the late key's stand-in. The brief's (c) ("a code holding K and also an earlier-known word still
comes out as it does today") holds when the late key is not the longer word, and case (c) pins it.

## Suites run

From `server/`, through the fleet test slice (`ccrc test -- npx vitest run --maxWorkers=2 <files>`), after `git fetch
origin main`:

| Run | Result |
|---|---|
| The four capture suites the brief names (`linking-attached-capture`, `-capture-door`, `-attached-off`, `-attached-issues`) | 4 files, 59 passed (54 before this run, plus the five new cases) |
| Those four with `linking-attached-capture-reach`, `linking-attached-urls`, and the tree guards `deviation-refs`, `anchors`, `citations`, `dtbd`, `topology-clean`, in one run | 11 files, 186 passed |
| The tree guards again, after the notes were committed (`deviation-refs`, `anchors`, `citations`, `dtbd`, `topology-clean`), beside the typecheck below on a loaded box | 112 of 114 passed: `deviation-refs`, `citations` and `dtbd` green; `anchors` and `topology-clean` each failed one case as `Test timed out` (20 s and 60 s), with no assertion failed |
| `anchors` and `topology-clean` re-run alone, one worker | 2 files, 74 passed |
| `npx tsc --noEmit -p test/tsconfig.tests.json` (after `npm ci` in `server/` and `agent/`, which this fresh workspace lacked) | exit 0 |
| `node .github/ci/ledger-guard.mjs --base origin/main`, this branch as the head | Passes its edit arm by the head commit's `Ledger-Edit` trailer (both earlier notes covered) and its layout arm |
