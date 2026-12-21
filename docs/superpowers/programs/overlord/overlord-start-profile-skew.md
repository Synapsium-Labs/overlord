# Overlord wave 402: why the automatic start failed the sandbox check (run 6345)

## In short

The Overlord's automatic start stopped after three failed starts in 24 hours. The question was whether the cause was skew
between `ccd` and the server (reading A) or a newer Claude Code build and the account homes (reading B). **It is B.** At each
start, ccd's launch row and the server's profile had the same digest. The "profile" failure the stop item shows today is a
re-check of the stored report against a profile that changed later. What really failed at the start were tools and skills that
the build and the kit add, and that the profile did not name.

This wave changes three things in the sandbox check, red first:

- the profile failure names both launch rows;
- a built-in the build offers whatever `--tools` says holds when the row denies it by name (`EndConversation`);
- the build's own skills for a signed-in account are a named list, held when loaded and never required.

The last cause is the `ccrc` package's six skills, which the Kit live arm mounts on the Overlord. Its fix is in `ccd/ccd`, which
another programme's claim holds, so it ships as an uncommitted patch the coordinator routes, not on this branch.

## What was measured

All reads were read-only: no start, no Try again, no live Overlord and no test box act.

| Question | Measured | How |
|---|---|---|
| When the starts failed | three starts on **2026-12-17**, at 01:01, 01:07 and 01:38Z, each on a different account lane; no Overlord start since | the registry rows and the fleet box's swap log |
| The row ccd composed | each start's route carried `profiledigest c07794d9…`, and ccd accepted it. ccd refuses a spawn whose row does not hash to that field, so ccd's row and the server's profile agreed at the start | swap log: the field written at the create, then the kit's live compose |
| The server's profile then and now | `launchDigestOf('overlord')` was `c07794d9…` from v0.0.1845 to v0.0.1873 (it includes #5089's `EndConversation` deny) and is `7366656d…` from v0.0.1874 (#5170, wave 393's plugins-off row) to today | `launchDigestOf` computed at each release tag |
| Which release each box ran at the starts | **unmeasured**: the fleet box keeps v0.0.1876 and later only, and the feed reaches back to 12-17 16:47Z only. Both boxes were in the `c07794d9…` band (above) | kept trees, the feed |
| The report's build | Claude Code 2.1.351. 2.1.352 has been installed on the fleet box since 12-17 18:41 | the hook's last loads report on the fleet box; the build directory's listing |
| Offered tools | `Agent`, `EndConversation`, `Skill`, 30 door tools and `mcp__easel__chart` | the transcript's tool snapshot |
| `EndConversation` | offered although the launch's settings file listed it in `permissions.deny` | the kit's settings file for the third start |
| Tool servers | door and easel. The row of that day predated #5170's easel off | the loads report |
| Skills | 27 listed. Twelve are the build's own skills from the API-key capture, plus `ccrc-overlord` and `dataviz`. The other 14 are the `ccrc` package's six (`ccrc:*`) and eight that a signed-in account lists: `artifact-capabilities`, `artifact-design`, `artifact-diagramming`, `claude-approvals`, `eval-builder`, `schedule`, `ship-local` and `steward` | the transcript's skill listing |
| Where the `ccrc:*` skills came from | the Kit live arm's `--plugin-dir` for the `ccrc` package (the route's `ccrc=builtin`). The package's plugin data directory was created at the third start | the route, the swap log's `kit-live` line, the home's plugin data |
| Where the eight came from | not from the account's home: the user settings source is off and its enabled plugins hold none of them. They are the build's skills for a signed-in account. The own-lists capture runs on an API-key account and never lists them. The source of the three `artifact-*` names inside the build is **unmeasured** (below) | the home's settings, the launch's sources |
| The workspace read | unmeasured in the stored verdict, as the brief says | the stop item |

Today's stop item reads "the digest is not this server's profile" because it compares the 12-17 report (`c07794d9…`) with
today's row (`7366656d…`). Wave 393's note predicted this stale re-check. A Try again today would still fail tools
(`EndConversation`) and skills.

## What was built

| Change | Where | Red first |
|---|---|---|
| The profile failure names both rows: `the start ran launch row <12 hex>, and this server's profile is now <12 hex>`. The report carries no release, so the detail names none | `sandboxCheck.ts#sandboxVerdict` | the case `profile (wave 402)` failed on the old detail |
| A tool outside `--tools` holds when the profile lists it in `unlistedBuiltIns` **and** its deny names the whole tool. It is offered but can never run. The held detail names it (`5 offered, EndConversation denied by the profile`). Either list alone admits nothing, and the door tool is still required. The launch row does not change and no digest moves: `unlistedBuiltIns` is not rendered into the row | `sandboxCheck.ts#sandboxVerdict`, `shared/fleetRoles.ts` (`LaunchSurface.unlistedBuiltIns`, both surfaces) | the case `tools (wave 402)` failed |
| `SIGNED_IN_OWN_SKILLS`: the eight names, written out. The skills property holds each one when it is loaded and never requires it. It matches exact names only, never a pattern. It never stands in for the build's own lists (an unlisted build still reads unmeasured), and it never admits an agent type | `shared/fleetRoles.ts` (`LaunchSurface.signedInSkills`), `sandboxCheck.ts` (`listed`'s `tolerated`) | the case `skills (wave 402)` failed |
| The `UNLISTED_BUILT_INS` comment no longer says the deny keeps `EndConversation` off the offered list. The 12-17 start shows it does not on 2.1.351 | `shared/fleetRoles.ts` | (prose) |

**The `ccrc` package's skills (the coordinator's ruling: keep them off the Overlord).** The server cannot leave the package off the
route. The route grammar requires `ccrc=builtin` on both sides (`parseKitRoute`, ccd's `_kit_entries_ok`), and the Kit spec's K12
says every kit holds it, so an older ccd would refuse the whole create. The fix therefore falls back to ccd's live compose: a row
that keeps its own setting sources (the Overlord's) does not mount the package's directory. The route still holds
`ccrc=builtin`, and the package's launch settings are still read and merged, so `ccrc-package-absent` still refuses. The shadow
record names the same directories. This is a five-line hunk in `ccd/ccd` plus its red cases in `server/test/ccd-kit-roles.test.ts`.
It was tested in a scratch clone: the eight `ccd-kit*` and kit package suites are green, growth-check (armed) is green, and the
shellcheck ratchet is green. It applies cleanly to `origin/main`. It is **not on this branch**: the kit programme's claim holds
`ccd/ccd`, and the coordinator routes the patch (the wave-done mail names its path).

## Mutant table

Each mutant is in `server/test/sim/sandboxSets.ts`'s `SANDBOX_VERDICT_SET` and runs against `sandboxCases` in
`sim/mutation-floors.test.ts`. All ten are killed. The floor stays 1, and no ratchet row or pin count moved.

| Id | Mutation | Killed by |
|---|---|---|
| W402-1 | an offered-but-denied built-in fails again | `tools (wave 402)` (the held case) |
| W402-2 | an unlisted built-in the row does not deny holds | `tools (wave 402)` (the undenied case) |
| W402-3 | any tool the row denies holds | `tools (wave 402)` (`Bash`, and the listed-only `Hypothetical`) |
| W402-4 | the profile failure names no digest | `profile (wave 402)` |
| W402-5 | the held tools detail drops the denied name | `tools (wave 402)` |
| W402-6 | a signed-in skill fails | `skills (wave 402)` |
| W402-7 | every signed-in skill is required | `skills (wave 402)` (some, or none, loaded) |
| W402-8 | the signed-in list also admits agent types | `skills (wave 402)` (the agents case) |
| W402-9 | a signed-in list stands in for an unlisted build | `skills (wave 402)` (the `9.9.9` case) |
| W402-10 | the list matches by prefix | `skills (wave 402)` (the near names) |

The patch's two guards were measured red without the hunk: the live Overlord launch mounted two directories, and the shadow
record named two. With the hunk both are green.

## Departures

- The brief places the failed starts at about 01:00Z on 2026-12-18. They were on **2026-12-17** (01:01, 01:07 and 01:38Z).
- A read of the Claude Code build's own strings, to find where the three `artifact-*` names come from, was refused by the session
  hook as a write to a build. It was not retried in any form (the coordinator's ruling), so their source stays unmeasured.
- The release each box ran at the starts is unmeasured (above). Only the digest band is proved, by ccd's acceptance of the route.
- No box-token read serves the stored loads report or the own lists. The report was read from the hook's file on the fleet
  box, and the own lists only by what passed: twelve of the build's own skills held, so a capture for 2.1.351 under
  `7366656d…` exists.
- The `ccrc` package fix is an uncommitted patch, not part of this pull request (the claim above).
- Reading A's work (the start lane waiting under skew) was not built: the measure ruled A out.
- The first run of the test typecheck was killed by the test slice's memory cap (exit 137), so it is unmeasured. Run again
  alone, it was green.

## For the ledger fold

These are issued numbers, written without the prefix as a plan-less note requires.

- **9943**: the stop item re-checks a stored loads report against the server's current profile, so after a release that moves
  the row it reads "profile failed" for a start whose rows agreed. The profile detail now names both rows. The report carries no
  release, so neither does the detail.
- **9944**: on Claude Code 2.1.351 a signed-in start is offered `EndConversation` although `permissions.deny` names it. The deny
  keeps it from running, not off the list. The sandbox check holds a built-in that is in both `unlistedBuiltIns` and `deny`;
  `UNLISTED_BUILT_INS`'s comment is corrected.
- **9945**: the own-lists capture runs on an API-key account, so it never sees the eight skills a signed-in account lists. They
  are named in `SIGNED_IN_OWN_SKILLS`, held when loaded and never required. The source of the three `artifact-*` names is
  unmeasured.
- **9946**: the Kit live arm mounts the `ccrc` package's directory on the Overlord, which loads six `ccrc:*` skills the profile does
  not name. The fix (ccd's live compose mounts no `ccrc` directory for a row that keeps its own setting sources) is an uncommitted
  patch held for the kit programme's claim. Until it lands, every live Overlord start fails skills.

## Known limits

- **Until the `ccrc` package patch lands on the fleet box, an Overlord start still fails skills** on the six `ccrc:*` names, and a
  Try again spends a start.
- Easel (`mcp__easel__chart` and the easel tool server) is kept off by #5170's row (plugins off, plugin tool servers skipped).
  That is still unproven on a signed-in start; the next start shows it.
- The three `artifact-*` names: their source in the build is unmeasured.
- The signed-in list is fixed. A skill a later build lists for a signed-in account fails the check until it is named (fail closed).
- 2.1.352 has been installed on the fleet box since 12-17 18:41. Whether the own lists hold a capture for it under `7366656d…` is
  unmeasured here. Without one, the next start on 2.1.352 reads skills and agents unmeasured and is not engaged.
- The 12-17 report keeps reading "profile failed" against today's row, now naming both rows. A new start writes a new report.

## After it lands

1. Let this pull request and the `ccrc` package patch reach both boxes: the server box for the check, the fleet box for ccd's
   compose. A Try again before both are there fails skills again and spends a start.
2. Then press **Try again** on the Overlord's start item. The stop item then shows the new report's verdict. If tools fail on
   easel, or skills on a name not listed here, that is the next measure.

## Waves left

One or two: the `ccrc` package patch's landing (the coordinator routes it into this wave, to the kit programme or to a
follow-up), and a signed-in proof of the easel and own-lists questions above if the next start shows either.
