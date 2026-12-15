# A serving row stays on its Codex lane

**Goal:** the affinity arm never moves a session from one Codex-backed lane to another for preference alone.

**Why.** Each Codex-backed lane keeps the model's reasoning in its own store (the bridge's per-lane
`reasoning.sqlite`), and the bridge replays the model's earlier reasoning only from the current lane's store. So a
move between two Codex lanes drops the reasoning behind every earlier turn of the conversation. Measured on one fleet,
2026-12-14: 8 to 15% of the bridge's reasoning lookups missed outright on each Codex lane, and one session moved 46
times in a day between two Codex lanes (the rung-below loop #4962 stopped).

**The change.** `ccd/ccd` `_auto_swap_check`'s non-blocked arm: after the pin, ordered-list, hold and woke guards, a
move whose current lane and target are both Codex-backed (`_is_codex_backend`) stands down with `codex-store` while
the current lane still serves (`_affinity_cur_serves`: no hard block, no pool leave, `_avail`, the class gate). The
rescue arm above it is untouched, so a limit or a hard block still moves the row, as does a current lane at its
ceiling; a move between a Codex lane and any other lane is unchanged.

**Tests.** `server/test/ccd-auto-swap-codex-stay.test.ts`: two serving Codex lanes stand down, one line per episode,
nothing stamped (red on main); a Codex lane at its ceiling still moves; a hard-blocked row is still rescued; moves to
or from a non-Codex lane are unchanged.

## Deviations found

- **D-9718** (`codex-lane-stay`): the affinity arm moved a serving row between two Codex-backed lanes for preference
  alone, which drops the model's stored reasoning; such a move now stands down until a limit, pool or ceiling forces it.
