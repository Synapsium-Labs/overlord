# Overlord wave 394: the keep-off follow-ups

Wave 394 (run 6265) takes five small findings of wave 393's review (#5170, the plugin keep-off on every surfaced start) and
changes no row, projection or sandbox rule. The brief, its ticket, #5170's diff and its task note are the plan; this file holds the
tasks and the wave's two numbered departures. The task note, `docs/superpowers/programs/overlord/start-extra-tool-server.md`
(its section "Wave 394"), gives each item, the re-measured mutant table and how every mutant was measured.

**Global constraints.** Decide in L1, act in L4; `shared/*.ts` imports nothing. No change to what the launch row, the projection
or the sandbox check admits. `ccd/ccd` does not change. Fixture homes only. Each new guard is measured red with the guard removed.

## Tasks

1. **F1.** `server/test/ccd-launch-surface.test.ts`: one spawn case per surfaced role with the browser lane off, asserting the
   keep-off reaches the one `--settings` beside the lane's own denial.
2. **F2.** The note's mutant table re-measured at this tip, with how.
3. **F5.** The two Kit W3 Overlord rig scenarios carry the row's `enabledPlugins` and `deniedMcpServers`; the rig test and README
   follow.
4. **F6.** `shared/fleetRoles.ts`: the researcher row's stale digest comment, comment only.
5. **F7.** `server/test/launch-surface-plugins-off.test.ts` iterates `PLUGINS_OFF` and `SKIP_PLUGIN_MCP_ENV` and keeps one literal
   case of their contents.

## Deviations found

- **D-9900 (2026-12-17)** — `plugins-off-exported` (wave 394, F7): the brief asked the suite to iterate "the exported constant";
  `PLUGINS_OFF` and `SKIP_PLUGIN_MCP_ENV` were module-private in `shared/fleetRoles.ts`, so both are now exported. No behaviour
  changes: the surfaces already held `PLUGINS_OFF` by reference and the two rows spread the env constant.
- **D-9901 (2026-12-17)** — `browser-lane-composes-before-the-row` (wave 394, F1): the brief's reading was that the browser lane's
  own `deniedMcpServers` could hide a composition that drops the keep-off. In `_spawn_start` ccd composes the lane before the row, and
  merges the row's settings last under `SETTINGS_UNION_JQ`, so the lane cannot drop the row's list; a mutant of the lane's own
  merge stayed green. The composition that can drop it is the union filter's `deniedMcpServers` arm, so the F1 cases are proved
  against that mutant (and against the plugin kept on in the committed rows), not against the lane's.
