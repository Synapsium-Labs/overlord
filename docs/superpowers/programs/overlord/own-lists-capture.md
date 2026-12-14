# Wave 380, own lists from the build capture: research note

Base: main `fd938dae94`. A research wave: it writes the design
[`2026-12-14-overlord-own-lists-capture-design.md`](../../specs/2026-12-14-overlord-own-lists-capture-design.md) and
builds nothing. No deviation number was taken (the block's D-9722 is unused): nothing here departs from a plan, and the
rows below are for the ledger to fold.

## What the ledger should learn

- **`own-lists-list-no-build` gets its source.** The "queued capture inventory" that row names is now a design: a fourth
  capture recipe, `own-lists`, on the test box, a `coord.db` table keyed by build and profile digest, and the sandbox
  check reading that table in place of `CLAUDE_CODE_OWN_LISTS`, which goes. That also answers review 3346 F7: a new
  build gets its lists with no ccrc release.
- **Two to four waves left** (design section 8): box side, server side, reader switch, and a fourth only if the first
  Start after the switch names account-gated bundled skills.

## Departures, by slug

| Slug | The brief said | What was found |
|---|---|---|
| `overlord-setting-sources-is-project` | The Overlord runs with `--setting-sources project,local` | Its profile pins `project` only (`shared/fleetRoles.ts`, both surfaced roles); `project,local` is the Kit live compose's. The plugin answer (design section 5) uses the profile's real value |
| `no-per-name-source-in-the-listing` | Provenance might come per name from the start report | The `skill_listing` attachment carries no per-name source; `agent_listing_delta` marks built-in agent types (`builtInTypes`) but only inside an account's session, which review 3325 F4 ruled out. Provenance comes from the proved-empty capture home instead |
| `capture-home-empty-but-unasserted` | The capture home is set up by ccrc | It is empty by construction, but nothing asserts it, parent folders and managed settings are not checked, and no `--setting-sources` is passed. The new recipe adds the check and fails closed |
| `gated-bundled-skills-unmeasurable-on-the-box` | (not asked) | A capture has no account, so it cannot list skills an account's features gate (load-path.md M5 caveat). The first Start after wave 3 measures it, fail closed, with no session running a build |
| `own-lists-keyed-by-digest-too` | The table is keyed by build | Keyed by build and profile digest, so a release that changes the profile captures again by itself |

## Not done here

No source, test, table, switch or `ccd/ccd` edit. No capture, sync or test box op was triggered, and no build was run or
read. The capture runner, hook and sandbox check were read at this base only.
