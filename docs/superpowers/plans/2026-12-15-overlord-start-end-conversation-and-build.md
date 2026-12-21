# The Overlord's start: the end-conversation tool denied, and the loads report's build read from the transcript

## Goal

Remove the two defects that fail every Overlord start before its sandbox check can rule on anything else, and say what is
still missing for a start to go live.

## What was measured (2026-12-15)

- Every designation attempt since the release that carried #4941 failed the same way. The server's log, for one start:
  `tools: not in the profile: EndConversation; skills: Claude Code (unknown build) has no measured own lists; agents: Claude
  Code (unknown build) has no measured own lists`. Each failed start held the account it ran on out of the Overlord's
  ordered list (`overlord_account_holds`, cause `launch-profile-unmet`), so several accounts are now held.
- The stored loads reports (`continuity_start_loads`, read only): the offered tools are `Agent`, `EndConversation`,
  `Skill` and the door's tools, although the launch passes `--tools Agent,Skill`. Every report's `claudeVersion` is null.
  The instructions property already holds (the constitution alone).
- The build. The hook read it from `CLAUDE_CODE_EXECPATH`. On the fleet box the variable is set, of the right shape
  (`…/versions/<build>`), in the Bash tool's shells, and absent from every hook process sampled (14 of 14 processes that
  Claude Code started as hooks). It is absent from every delegation spool line too, which read the same variable. On a
  laptop, Claude Code 2.1.348 with a clean environment ran a SessionStart and a Stop hook that both read the variable unset.
  An inherited value names the parent session's build, not the running one, which is how an older test seemed to work.
- Each transcript row that the start's listings come from carries `version` (2.1.348 measured; the 2.1.323 and 2.1.325
  fixtures too), and so does the first-request marker row.
- A deny rule naming a whole tool takes it out of the offered list: on 2.1.348, `--tools Agent,Skill` offered `Task` and
  `Skill`, and with `Skill` denied it offered `Task` alone. Claude Code has no deny-by-default rule for a built-in tool that a
  later build adds.

## The change

1. **Tools.** `shared/fleetRoles.ts` adds `UNLISTED_BUILT_INS = ['EndConversation']` to both surfaced deny lists (the
   Overlord's and the research body's). The sandbox check's closed tool list is kept as it is: a built-in that a later build
   adds still fails the check closed until it is named here. `ccd/lib/launch-profiles.json` is regenerated from the table
   (`launch-profiles-file.test.ts`). The `overlord` and `researcher` row digests change, so the characterization pins are
   re-measured (`jq -cS '.["<role>"]' ccd/lib/launch-profiles.json | sha256sum`), and the research rig scenarios carry the
   new row. New pins: the Overlord's deny list contains the tool (`fleet-roles.test.ts`); the research body's exact list
   and the simulated row's list name it too.
2. **Build.** `ccd/lib/transcript.jq#start_loads` answers `build`: the one `version` that the window's rows up to and
   including the first-request marker carry, of a version's shape, or null for none or two. The hook sends that as
   `claudeVersion` and no longer reads `CLAUDE_CODE_EXECPATH` for the loads report. A resume's carry needed the build before
   the read. `start_loads/6` now takes the carried start's recorded build and reads the carry only when it equals the
   window's build. `start_loads/5` is unchanged for its other callers. A body spooled after a failed send records its own
   build into `loadlast` when it is finally taken.

Tests: `session-hook-start-loads.test.ts` runs with the variable removed from the inherited environment, and adds four
cases: the build without the variable, a variable naming another build is not read, two builds or none read null, and a
spooled body still records its build. The resume's build-differs case edits the resume's rows instead of the variable.
Measured red on `main`'s hook and module (8 cases), and red under three mutants: the carry ignoring the build, no
uniqueness check, and no spooled-body build.

## What still keeps a start from going live

- **Skills and agents stay `unmeasured`** for every build until the own-lists capture lands: `CLAUDE_CODE_OWN_LISTS` is
  empty on purpose (review 3325 F4), and design `2026-12-14-overlord-own-lists-capture-design.md` adds the test box's
  `own-lists` recipe, a `coord.db` table keyed by build and profile digest, and the check reading it. W1a and W1b of that
  design have landed. The recipe, the table and the check's read have not. No operator act supplies the lists: Capture
  again (D-8289) re-runs the build-trust capture, which records no skills or agents. With this change, those two
  properties name the build (`Claude Code 2.1.348 has no measured own lists`), which is the key the captured lists will be
  stored under.
- **What a live start lists, measured.** The live reports list the kit plugin's skills (`<plugin>:<skill>` names) and other
  skills beside the staged one, although the launch passes `--setting-sources project`. A capture made in an empty home will
  not list a plugin's skills, so once the own lists land the check can read `skills` failed on them, from the account. That
  edge is the design's section 6 and its first live attempt's to measure.
- **The account holds do not clear themselves.** `holdAccount` writes a hold once per failing start. `clearAccountHold` has
  one caller, the operator's clear door (`POST /api/continuity/account-holds/:lane/clear`), so a later passing start
  clears nothing. These holds came from the tools property (`fromAccount` is true for any extra tool, by design). The tool
  was the build's, not the account's, so the operator clears them in Settings, on the Overlord section's accounts card,
  once a build with this change is running. Hold semantics are not changed here.

## Deviations found

- **D-9807** (`overlord-start-end-conversation-and-build`): the Overlord's and the research body's surfaces deny
  `EndConversation`, and the loads report's build is read from the transcript's own rows, not `CLAUDE_CODE_EXECPATH`. The W1
  sandbox plan (Task 4) derived the build from the variable "as the delegation spool does". A current build gives its hooks
  no such variable, so every report's build was null. The closed tool list (spec §3.6 H1) had no rule for a built-in tool
  offered beside `--tools`. Residual: the delegation spool still reads `CLAUDE_CODE_EXECPATH`
  (`session-hook.sh`'s `dsp_ver`), so its lines carry no `claudeVersion` on current builds. It has no transcript read on its
  path, so it is left to its own follow-up rather than given a second copy of this reader.
