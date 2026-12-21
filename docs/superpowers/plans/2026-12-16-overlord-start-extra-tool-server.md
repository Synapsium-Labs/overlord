# Overlord wave 393: no unbidden tool server on a surfaced start

Wave 393 (run 6212) keeps a built-in plugin's tool server off every surfaced start (the Overlord and the research body).
The Overlord's last failed start, on Claude Code 2.1.348, failed the sandbox check on two properties: the offered tools
named `EndConversation` and `mcp__easel__chart`, and the tool servers read `door, easel`. The brief, its ticket and the
code's comments are the plan; this file holds the tasks and the wave's numbered departures. The task note,
`docs/superpowers/programs/overlord/start-extra-tool-server.md`, gives the route, the measurements, the mutants and the
answers to the brief's points 2 and 4.

**Global constraints.** Decide in L1 (`shared/fleetRoles.ts`, `shared/launchRow.ts`), act in L4 (ccd renders the row as it
already does). `shared/*.ts` imports nothing new. No ccd verb or flag; `ccd/ccd` unchanged (its row program already merges
`surfaceSettings` whole, and `SETTINGS_UNION_JQ` already joins `deniedMcpServers` with the browser lane's). The sandbox check
(`server/src/continuity/sandboxCheck.ts#sandboxVerdict`) admits nothing new: its tool and tool-server lists stay closed.

## Task 1: the keep-off, named once, rendered into each surfaced row

- `shared/fleetRoles.ts`: beside `UNLISTED_BUILT_INS`, a table of built-in plugins kept off a surfaced start, each id with
  the tool server it registers: `{ 'cc-plugin-easel@builtin': 'easel' }`, and an env constant
  `{ CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS: '1' }`. `LaunchSurface` gains `pluginsOff` (that table); both surfaces carry it;
  both surfaced rows' `env` carry the switch.
- `shared/launchRow.ts#launchRowOf`: a surface with a non-empty `pluginsOff` renders, in `surfaceSettings`,
  `enabledPlugins` (each id `false`) and `deniedMcpServers` (one `{serverName}` per distinct server); an empty table renders
  neither key.
- `ccd/lib/launch-profiles.json` regenerated (the projection's test prints it); `launch-row-characterization`'s two surfaced
  digests re-pinned in a commit of their own.
- A new suite pins the property for every surfaced role (derived from `FLEET_ROLES`, never a hand list): the row turns each
  plugin off, denies its server and sets the switch; the committed JSON file says the same; ccd's surfaced spawn renders
  all three into the start's one `--settings` and its environment, beside the browser lane's denial when that is on; and
  the sandbox check still fails a loads report that names `easel` as a second server or `mcp__easel__chart` as a tool.

## Task 2: the rig scenario and the note

- `server/test/delegation-rig/scenarios-overlord/ov-start-tools-base.json` (the measured base) is held by a case in
  `delegation-rig-w0.test.ts` to the Overlord row's flags, in ccd's order, and its deny list.
- The rig's README names the scenario; `rig.sh`'s env allow-list carries the switch.
- The task note.

## Deviations found

- **D-9864 (2026-12-16)** — `builtin-plugin-keep-off` (wave 393): a surfaced start turns the built-in plugin
  `cc-plugin-easel@builtin` off (`enabledPlugins`), denies its server `easel` (`deniedMcpServers`) and sets
  `CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS`. The plugin ships in the Claude Code binary and registers for a signed-in account,
  so neither `--setting-sources project` nor `--strict-mcp-config` closes it. Measured on 2.1.350 in the capture rig: the
  `enabledPlugins` form removes a built-in's registration (on `cc-plugin-diff@builtin`), and the env switch skips a plugin's
  tool-server discovery (on a `--plugin-dir` plugin). Every surfaced row's digest changes.
- **D-9865 (2026-12-16)** — `easel-proof-owed-to-a-signed-in-start` (wave 393): the capture rig's API-key fixture never
  registers `easel` or offers `EndConversation`, on 2.1.350 or 2.1.348, even with the deny removed and an account's cached
  flags planted. So the keep-off on `easel` itself, and `EndConversation`'s deny (the brief's point 2), are proved only by
  the first signed-in start's report after Try again, which the sandbox check reads as it does today.
- **D-9866 (2026-12-16)** — `own-lists-unmeasured-from-a-worker` (wave 393): whether the server holds own lists for 2.1.350
  (the brief's point 4) is unmeasured from a worker: the API client has no read of the builds list, and a read-only query of
  the coordination database was refused by the session hook. The installed release carries the own-lists capture lane, so
  the server should capture them on its own.
