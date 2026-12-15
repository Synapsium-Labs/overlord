# Pane scope task cap

**Goal:** a runaway that keeps forking fails in its own pane scope, long before it fills that scope's memory and drags
the box's memory pressure up with it.

**Why:** on one fleet box, a session's Bash call defined a shell function that called itself inside `$( )`. The
recursion held 1,740 subshells in one pane scope for 72 minutes. The scope sat at its `MemoryHigh` (8G), stalling about
83% of the time. Because its tasks were most of the box's runnable tasks, the box-wide `/proc/pressure/memory` read
`full avg10` near 60%, while every other scope stalled under 5%. Stopping the script's tree alone brought the box to
about 2%. The scope's task cap was a fixed `TasksMax=4096`, which the runaway never reached: memory stopped it first.

**Measured** (one fleet box, 22 pane scopes, `pids.peak`): the busiest normal scope peaked at 127 tasks, the median at
about 80. The runaway's scope peaked at 1,793.

## Change

- `CCRC_PANE_SCOPE_TASKS_MAX`, a new box setting in the `session-slice` family: a whole number from 64 to 65536,
  default 1024, not sized. Checked by `_pane_tasks_ok` (`ccd/ccrc`), which the generated settings library carries.
- `ccd-cap-scopes` reads it beside the three memory limits and sets `TasksMax` from it, in place of the fixed 4096. A
  value its check refuses, or a library without the check, keeps the built-in 1024.
- Like the memory limits, it is set when a scope is first capped, so a changed value reaches a pane at its next start.
- Registered where its siblings are: the bash table and `_set_reads` in `ccd/ccrc`, the L0 table in `shared/api.ts`,
  doctor's `sweeps` list, `deploy/ccrc.env.example`, the manual, and the box settings corpus (regenerated on Linux).

## Tests

- `server/test/cap-scopes.test.ts`: the cap's argv carries `TasksMax=1024`; K20 to K22 pin a set value, the refused
  values (`63`, `65537`, `1k`, `infinity`, `0`, `01024`), the bounds 64 and 65536, and a library from before the check.
  Red on the shipped script (K1, K4 to K8, K12, K13 and the new cases), green with the change.
- The settings censuses' counts move by one, each citing D-9701.

## Deviations found

- **D-9701** (`pane-scope-task-cap`): the pane scope's task cap was a fixed `TasksMax=4096` that no runaway reached
  before the scope's `MemoryHigh` did. It is now `CCRC_PANE_SCOPE_TASKS_MAX`, default 1024 (eight times the busiest
  measured session), so a fork runaway fails in its own scope instead of stalling the box's memory.
