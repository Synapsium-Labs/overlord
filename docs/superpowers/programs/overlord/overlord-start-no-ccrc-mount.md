# Overlord wave 404: a row that keeps its own sources mounts no ccrc package directory

Task note for the Overlord programme. It lands the patch that wave 402 wrote and reviewed but could not commit while
another programme held `ccd/ccd`. The ledger fold is the coordinator's.

## What changed and why

The Overlord's start failed its skills check on the six `ccrc:*` skills. A launch row that keeps its own setting sources
(the Overlord and the researcher) still mounted the ccrc package directory as a `--plugin-dir`. That directory holds the
package's skills (a worker's, a coordinator's and a reviewer's) and the ccrc tool server. Such a row names its own skills
and runs with `--strict-mcp-config`, so the mount only added skills the row does not name, and the sandbox check fails them.

The server cannot leave the ccrc package off the route: the route grammar requires `ccrc=builtin`. So the rule lives in
ccd's live composition, `_kit_live_compose`: a row that keeps its own sources (`own`) drops the first directory it built,
which is the ccrc package's. `_kit_spawn_compose`'s shadow record applies the same rule through `KIT_KEEP_SRC`, which
`_kit_live_compose` sets only for such a row, so the record names what the live arm would mount.

What still holds for such a row:

- the route still carries `ccrc=builtin`, and the pin still records the staged ccrc version;
- the package's `ccrc-launch-settings.json` is still required, read and merged, so a missing package still refuses
  `ccrc-package-absent`;
- every other pinned package still rides as a `--plugin-dir`;
- a row that does not keep its own sources (the worker, the reviewer and the plain role) still mounts the ccrc package
  first.

Files: `ccd/ccd`, `server/test/ccd-kit-roles.test.ts`, `server/test/delegation-rig-w0.test.ts` and the scenario fixture
`server/test/delegation-rig/scenarios-overlord/kit-w3-live-overlord.json` (its ccrc `--plugin-dir` pair is gone). This note
is the only other file. No ratchet row or pin count moved.

## Red first

On a branch at `main` (3f6b9059c5), with only the wave 402 patch's test and fixture changes applied, `ccd-kit-roles` against
main's `ccd/ccd`:

- 2 failed, 53 passed, 1 skipped. The two reds are the live Overlord first launch (`--plugin-dir` count 2, expected 1) and
  the Overlord shadow record (F3: two `--plugin-dir` words, expected 1).
- The two new cases (`ccrc-package-absent` still refused, and a plain live launch still mounts the ccrc package first) pass
  on both sides: they guard what must not change, and the mutant table shows each goes red under a mutant.

Then the `ccd/ccd` hunk applied on top: 55 passed, 1 skipped, 0 failed.

## Task 2: can a row that keeps its own sources still get a ccrc package directory onto its launch line?

No. Read against `main` after kit wave 24 (the package store, #5230):

1. Wave 24 changed no line of `_kit_live_compose` or `_kit_spawn_compose`. Its `ccd/ccd` diff is four hunks, all in `kit-homes`
   and the census's package readers (`_kit_store_list` among them), which launch nothing. The store's staging library and the doctor check live
   in files this wave does not touch.
2. A store path cannot name the ccrc package. The live arm builds `dirs` once: the ccrc directory first, then one
   `$KIT_STORE_DIR/<name>/<version>` per route entry. The entry loop skips every entry whose name is `ccrc` and the gateway
   services' built-in entries before it reads a store path. `_kit_entries_ok` holds the route grammar: names strictly
   ascending, no name twice, and `ccrc=builtin` required. So a pinned entry can never be a second, stored ccrc package.
3. A pinned version cannot reach it either. The ccrc directory comes only from the pin's own `ccrc=<12 hex>` field
   (`$REG/kit/ccrc/<cv>`, never `current` on a live respawn), and only as `dirs[0]`, which the rule drops for such a row. A
   later swap, resume or supervisor restart goes through the same `_kit_live_compose`, so the rule applies at every spawn.
4. The shadow record has one path, the `dirs+=` in `_kit_spawn_compose`, and it is behind the same rule. `KIT_KEEP_SRC` is
   set on every `rc 0` return of the check call (empty unless the row keeps its sources), and the record is built only on
   `ok`, so a stale value cannot reach it.
5. No other site in `ccd/ccd`, `ccd/ccrc`, `ccd/session-hook.sh` or `ccd/lib/` writes `--plugin-dir` (`server/src` and `shared/`
   name it in comments only). The one other caller
   of `_kit_live_compose` is `kit-run`, the person's hand run with the plain role: its id has no registry row, so it keeps
   no profile row and no own sources, and it mounts the ccrc package, as intended.

So the rule needs no extension and no behaviour change outside `_kit_live_compose` and the one shadow line. No file another
claim holds was touched.

## Task 3: the two comments from wave 402's review (F5)

- (a) The comment above the drop already says the directory holds the package's skills and also the ccrc tool server
  (`.mcp.json`, `bin/ccrc-mcp.mjs`).
- (b) The live arm's header comment said only that the ccrc package rides at the version the pin names. The patch added a
  clause to it. This wave moves that to its own sentence saying what holds for such a row: no `--setting-sources` added, no
  ccrc directory in the live launch or the shadow record, and what the row still has (the route's `ccrc=builtin`, the
  recorded version, the launch settings read and merged, every other package). That is a departure from the patch's text,
  listed below.

## Mutant table

Each mutant is made in a scratch copy of the tree only (never in the branch). Suites run on each: `ccd-kit-roles`,
`kit-live-argv-scenario` and `delegation-rig-w0`. "Control" is the unmutated scratch copy.

| mutant | change in the scratch copy | cases that went red |
|---|---|---|
| M1 | the live arm's drop of the ccrc directory removed | the live Overlord first launch (roles); `kit-live-argv-scenario`'s "claude flags equal the scenario's launch.args" |
| M2 | the shadow record's guard removed (it always lists the ccrc directory) | the Overlord shadow record (F3) |
| M3 | both rules removed (main's behaviour) | all three above |
| M4 | the `ccrc-package-absent` check skipped | the new "still refuses `ccrc-package-absent`" case |
| M5 | the drop made unconditional (every row) | the new "a row that does not keep its own sources still mounts the ccrc package first" case, and three more cases in the scenario suites (the argv scenarios' flag-for-flag comparisons) |
| M6 | the scenario fixture's ccrc `--plugin-dir` pair put back | `delegation-rig-w0`'s Overlord scenario case, and `kit-live-argv-scenario`'s launch.args case |
| control | none | none: 253 passed, 1 skipped, 0 failed |

## Measured before the push

All through `ccrc test --`, vitest `--maxWorkers=2` (or 1 where noted), on the branch tip:

- every `ccd-kit*` and `kit*` server test, `kit-live-argv-scenario` included, with `delegation-rig` and `delegation-rig-w0`:
  38 files, 1821 passed, 1 skipped;
- `growth-check` (armed against the base, `GROWTH_CHECK=1`), `growth-caps`, `ccd-contexts`, `ci-shellcheck-arch`, `anchors`,
  `citations`, `oss-metadata` and `deviation-refs` (after fetching main): 8 files, 214 passed;
- `rings/*`: 129 passed, 9 skipped. A first run under load 13 to 18 timed out 12 cases at 20 s, and one file's hook at 60 s;
  re-run with one worker and a longer case timeout, and that file alone, all passed;
- `single-definition`: 53 files passed at the first run and 12 files timed out at 20 s under load; those 12 re-run with a
  240 s case timeout passed (857 passed);
- `typecheck-tests`: 12 passed, run locally (the test box's checkout has no `pwa` install); `tsc --noEmit` of the server and
  of the server tests: both exit 0;
- `shellcheck-ratchet` is UNMEASURED: killed alone twice, exit 143 locally and exit 143 on the test box (the memory cap).
  The merge queue runs it. This wave adds no new shell construct beyond one `[[ … ]] ||` guard and one `(( … )) ||` drop.

## Departures from the patch

- The live arm's header comment is rewritten as its own sentence (task 3 (b)), where the patch had put a clause in the
  existing sentence. Comment only; no code differs from the patch.

## For the ledger fold

- Wave 404 landed the wave 402 patch. The issued block (9967 and 9968) was not needed: no deviation was found.
- The wave 402 patch's one open item is closed: the Overlord's start no longer mounts the ccrc package directory, in the
  live launch or in the shadow record.
- Known limit: the Overlord's start passes its skills check only once this build reaches both boxes. Then the operator
  tries the start again.
- Task 2's answer for the kit programme: the package store adds no path to the ccrc package directory; the rule and its
  grammar (`ccrc=builtin`, ascending names, one entry per name) are what keep it so.

## Waves left

0 in this thread.
