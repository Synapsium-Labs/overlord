# The start's extra tool server (Overlord wave 393)

The first signed-in start's sandbox check could fail on a second tool server, `easel`, and on its tool `EndConversation`,
neither of which the Overlord row names. This note records where `easel` comes from, what was done about it, what the rig
measured, and what is still owed to the first start after Try again. The issued block D-9864..D-9866 numbers the three
departures below that change what a reader sees; the rest are named by slug only.

## The route found

`easel` is a plugin built into the Claude Code binary, id `cc-plugin-easel@builtin`. The build's own strings list it beside
its other built-ins (agents-md, diff, plugin-authoring, keep-awake and more). It registers for a signed-in account, so it
comes with the build and the account, not from an account's `enabledPlugins` or a marketplace.

- `--setting-sources project` does not drop it: it is not a setting source's plugin.
- `--strict-mcp-config` does not drop it: that flag governs configured servers and ordinary plugins' servers, not a
  built-in's.

The brief's reading (a plugin the build bundles) held, and the coordinator accepted it (call 6070).

## The option chosen, and why

All three keep-offs, accepted by the coordinator ("A, B and C accepted"):

- **A.** The env `CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS=1` on both surfaced rows skips every plugin's tool-server discovery, so
  it may cover a plugin a later build adds. A surfaced row's own server comes through `--mcp-config`, never a plugin, and
  `--strict-mcp-config` already drops a kit package's server, so A takes nothing a row wants.
- **B.** `enabledPlugins: {"cc-plugin-easel@builtin": false}` in the row's `surfaceSettings`; ccd merges it into the one
  `--settings`.
- **C.** `deniedMcpServers: [{"serverName": "easel"}]`, as the browser lane denies its servers; ccd's `SETTINGS_UNION_JQ`
  joins the two lists.

Named once: `PLUGINS_OFF` and `SKIP_PLUGIN_MCP_ENV` beside `UNLISTED_BUILT_INS` in `shared/fleetRoles.ts`, rendered by
`shared/launchRow.ts#launchRowOf`. Option 3 of the brief (widen the sandbox check) was not taken: the check admits nothing
new. Every surfaced row's digest changes (D-9864).

## The rig table

Measured in the capture rig (`server/test/delegation-rig/rig.sh run`, through the test slice). Offered tools are the main
request's `tools` the mock recorded; the debug log is the build's `--debug-file`.

| build | run | offered tools | debug log |
|---|---|---|---|
| 2.1.350 | base (the Overlord row, committed as `ov-start-tools-base`) | Agent, Skill, mcp__door__act, mcp__door__card, mcp__door__read, DeferredToolPlaceholder | easel never registered; about a dozen built-ins registered "judged by core alone" |
| 2.1.350 | base + an account's cached flag maps planted in the fixture config | same | easel never registered |
| 2.1.350 | EndConversation removed from the deny list (control) | same, no EndConversation | |
| 2.1.348 | EndConversation removed from the deny list (control) | same, no EndConversation | |
| 2.1.350 | + a `--plugin-dir` plugin whose server is named easel | same: `--strict-mcp-config` drops it | plugin loaded, server not offered |
| 2.1.350 | same + A | same | "Skipping plugin MCP server discovery for "rig-easel" (CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS is set)" |
| 2.1.350 | B on a built-in that does register (`cc-plugin-diff@builtin` false) | same | that built-in's register line gone (0, against 1 in base) |

Only the base runs on a committed scenario; the variants ran from scratch copies outside the tree, without the permission
bypass. Nothing from a run is committed (the rig's README rule). The base scenario is held to the Overlord row by
`server/test/delegation-rig-w0.test.ts` (the wave 393 block): the row's flags in ccd's order, its deny list, a door config
naming only the door, no keep-off in it, and the switch on `RIG_LAUNCH_ENV`.

## Point 2: EndConversation, and the proof on easel (D-9865)

Unmeasured in the rig: its fixture is an API-key account, which never registers `easel` and never offers `EndConversation`,
on either build, even with the deny removed and an account's cached flags planted. The keep-off on `easel` itself, and the
deny on `EndConversation`, are proved only by the first signed-in start's report after Try again, which the sandbox check
reads as it does today.

That report (`server/src/continuity/startLoads.ts`, kinds in `shared/overlord-sandbox.ts#START_LOAD_KINDS`) carries
`loaded.tools` (the offered tools) and `loaded.toolServers`. It has no plugins field, so the built-in plugin shows only
through its server and its tools. Success reads: the tools are Agent, Skill and the door's (no `EndConversation`, no
`mcp__easel__chart`), and the tool servers are exactly `door`. The sandbox check's `tools` and `tool-servers` then read held.

## Point 3

Unchanged: `sandboxVerdict` still fails a second server by name ("servers: door, easel") and an extra tool by name ("not in
the profile: ..."). A built-in or server a later build adds fails the same way until it is named.

## Point 4: the server's own lists for 2.1.350 (D-9866)

Unmeasured from a worker: the API client has no read of the builds list, and a read-only query of the coordination database
was refused by the session hook. The installed release carries the own-lists capture lane (#5137), so the server should
capture the Overlord row's own lists for 2.1.350 itself. The coordinator ruled: report it unmeasured, capture nothing in this
wave.

## The mutants

Each keep-off removed with the edit tools, measured red at the tip, then restored (the tree clean after each).

| keep-off removed | red | suite |
|---|---|---|
| A: env spread dropped from both rows | 2 cases (overlord, researcher env switch) | `launch-surface-plugins-off` |
| B: `enabledPlugins` dropped from the render | 2 cases | `launch-surface-plugins-off` |
| C: `deniedMcpServers` dropped from the render | 2 cases | `launch-surface-plugins-off` |
| the whole `pluginsOff` spread in the render | 4 cases | `launch-surface-plugins-off` |
| sandbox tool-servers branch admits a second server | 2 cases ("a second tool server easel fails tool-servers, naming it") | `launch-surface-plugins-off` |
| env spread dropped (A) | 3 cases (the digests of the overlord and researcher rows, and the hashed text) | `launch-row-characterization` |
| the whole `pluginsOff` spread in the render | 3 cases (the same three) | `launch-row-characterization` |
| env spread dropped (A) | 1 case | `launch-profiles-file` |
| the whole `pluginsOff` spread in the render | 1 case | `launch-profiles-file` |
| a flag reordered in the rig scenario | 1 case | `delegation-rig-w0` |
| a deny entry dropped from the rig scenario's settings | 1 case | `delegation-rig-w0` |
| the switch added to the rig scenario's env | 1 case | `delegation-rig-w0` |
| the switch removed from `RIG_LAUNCH_ENV` | 1 case | `delegation-rig-w0` |

## Departures, by slug

- `builtin-plugin-keep-off` (D-9864).
- `easel-proof-owed-to-a-signed-in-start` (D-9865).
- `own-lists-unmeasured-from-a-worker` (D-9866).
- `measurement-route-via-rig` (no number): the brief named `claude -p`'s init event beside the rig; a hand-written fixture
  script that ran a build was refused by the session hook, and the coordinator ruled the rig the only route (call 6070). The
  rig is interactive, so "the init event" is read as the main request's offered tools and the build's debug log.
- `researcher-scenarios-replanted` (no number): the three researcher rig scenarios (`ov-researcher-tools`, `-search`,
  `-fetch-denied`) plant the researcher row, which `researcher-surface.test.ts` holds equal to the shipped row, so they took
  the new row. Slip: they were edited before their claim was taken (nobody else held them; the coordinator noted it).
- Slips: two hook refusals during measurement (a fixture script naming the build's path; a read-only query of the
  coordination database), reported and not retried; one graph-gate refusal (a search before a graph query; the tree's graph
  appeared mid-session), reported, then query-first as the coordinator ruled.

## What an update does

The overlord and researcher rows change (the plugin keep-off, `shared/fleetRoles.ts#SKIP_PLUGIN_MCP_ENV`), so both rows' digests change (`server/src/continuity/launchProfile.ts#launchDigestOf`;
the characterization case in `launch-row-characterization` pins the new text). That has three effects, none needing a wave.

- **A designated Overlord already running on the old digest reads `profile` failed.** Its last start report carries the old
  digest, so `server/src/continuity/sandboxCheck.ts#sandboxVerdict` finds the digest is not this server's profile, and the
  profile counts as not engaged until it starts again on the new row. `constitutionPredecessorSha256` does not help: it
  forgives a constitution file only (`sandboxCheck.ts`, `shared/fleetRoles.ts`), never a row change. Under build agreement the
  renewal readings take a digest mismatch as a new install (`server/src/continuity/renewalReadings.ts`, slug
  `digest-mismatch-rides-new-install`), which is a soft renewal: the Overlord restarts at its next break, on the new row.
  Under build skew (the fleet box updated first) the box refuses a respawn until the server carries the same digest; nothing
  is killed. Any earlier row change did the same.
- **The own lists are keyed by build and digest.** A capture made under the old digest is not served for the new one, so
  `skills` and `agents` read unmeasured (the check fails closed, never open) until the server holds a current capture of the
  fleet's build under the new digest.
- **The own-lists capture lane does that capture on its own, with conditions.** Once a release carrying this row is installed
  on the server, `server/src/buildCaptureLane.ts#BuildCaptureLane` asks `shared/ownListsLane.ts#nextOwnListsJob` for the
  newest trusted build, and every trusted build a live session runs, that has no current row for the server's new digest, and
  captures one such build a pass through the test box. It needs a trusted build, a test box that answers and a recipe the box
  has built; a box that gives no answer is tried at most three times per recipe version, an hour and then two hours apart,
  before the lane gives that build up. So the capture is not instant and not guaranteed.

## Waves left before Try again

0. Try again needs no further wave: its first start report is the proof owed above. It is best taken once the release
   carrying this row is installed on both boxes and the server holds own lists for the fleet's build under the new digest;
   otherwise `skills` and `agents` read unmeasured. That is the point-4 condition, which this wave leaves unmeasured.
