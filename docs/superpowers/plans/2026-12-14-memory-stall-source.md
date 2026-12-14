# Memory stall source

**Goal:** when the fleet host's memory stall comes from one session, the console says so, instead of a line that reads
as a fleet-wide stall.

**Why:** `/proc/pressure/memory` counts every stalled task on the box. On one fleet box, a session's Bash call recursed
into 1,740 subshells in its pane scope. The scope sat at its `memory.high`, stalling about 83% of the time. Its tasks
were most of the box's runnable tasks, so the box-wide `full avg10` read near 60% and the banner said "Fleet host
thrashing · memory stalled 64%", while every other session's scope stalled under 5%. The operator's question was why
one session's stall was a problem for the whole fleet. Mostly it was not: the figure counted that session's tasks.

## Change

- **Agent (L3, `agent/src/pressure.ts`).** The `pressure` op's one walk of the cgroup tree (`measureSessions`) also
  reads each child of the session slice (`claude-session@<id>.service`, `tmux-spawn-<uuid>.scope`): its own
  `memory.pressure` `full avg10`, `memory.current` and `memory.high`. It answers the `SCOPE_STALLS_MAX` (3) most stalled,
  worst first, as `scopes`, beside the PSI. A pane scope's session comes from the registry's `<id>.panescope` (ccd's
  `_panescope_record`, its one writer); a service's from its name. No slice, or a slice it cannot list, is `null`. It
  decides nothing. The pressure seams gain `readdir`.
- **Wire (L0, `shared/pressure.ts`, `shared/agent-protocol.ts`).** `ScopeStall`, `readScopeStalls` (the one reader:
  no key is `agent-older`, a bad value `read-failed`, an empty list measured), `StallSource`, and
  `HostPressureHealth.source`. All ADDITIVE: no `FLEET_PROTO` bump. An older agent sends no `scopes`; an older server
  sends no `source`, which `readHostPressure` reads as `null`, nothing to say.
- **Server.** The adapters (`io.ts` local, `remote/io.ts`) read `scopes` through `readScopeStalls` and keep its reason.
  The lane holds it with the reading. The decider (L1, `pressure.ts#stallSourceOf`) answers `one-session` when exactly
  one scope stalls at or above `PSI_WARN_FULL_PCT`, `several-sessions` (with how many) when more do, `outside-sessions`
  when none does, and `unmeasured` with its reason otherwise. `pressureBlock` carries it as `source`.
- **PWA (L1, `pressureWords.ts`).** On a memory stall, the banner's line ends with where it sits:
  "· mostly <session>, at its 8 GB limit" (one session within 5% of its own `memory.high`), "· mostly <session>",
  "· in 2 sessions", "· in 3 or more sessions" or "· outside the sessions". Unmeasured adds nothing.

## Tests

- `agent/test/pressure-scopes.test.ts`: the walk over a planted tree (worst first, at most three, sessions from the
  service name and the marker, skipped children, an empty slice, no slice or an unlistable one), and the op's reply.
  The existing one-walk pin in `pressure-op.test.ts` is unchanged.
- `server/test/stall-source.test.ts`: the reader, the decider, the block and L0's round trip, and the remote adapter and
  lane. `host-pressure.test.ts`'s whole-object pins gain the new fields.
- `pwa/test/pressure-banner.test.tsx`: the clause's words, and that it rides a memory stall only.

## Deviations found

- **D-9702** (`memory-stall-source`): the banner's memory stall was the box-wide figure alone, which counts every stalled
  task on the box, so one session's runaway at its own `memory.high` read as the whole fleet stalling. The agent now
  sends the session scopes' own stall, the server decides where the stall sits, and the banner says it.
