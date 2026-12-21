# A Codex lane's usage row keeps what its traffic measured

**Goal:** a Codex lane's published usage (`~/.cc-limits/<lane>.json`) never falls below what the lane's own traffic
measured in a window that is still open.

**The defect, measured 2026-12-14.** On a `direct` lane, the poller publishes the bridge's last snapshot of the
`x-codex-` headers while that snapshot is at most `BRIDGE_FRESH_S` (900 s) old. Past that, it probes upstream with the
lane's probe model (its haiku class). Upstream keeps a usage window per model, and the lane's traffic runs on another
model. So on a lane that had been quiet for 15 minutes the probe read a window nobody used: `seven: 0`, with a reset of
exactly the poll's time plus a week, while the bridge's last snapshot of the lane's real traffic said 5% used with a
reset four days out. Every reader of the row (ccd's placement and limit rescue, the console's accounts strip) saw an
untouched lane.

**The change.** `ccd/ccgpt-usage.py`: `_bridge_snapshot` is the stats-file reader without the freshness bound;
`_bridge_headers` keeps the bound for the no-request publication. After a probe on a `direct` lane,
`_with_open_bridge_window` raises each of `seven` and `five` to the snapshot's figure when the snapshot's reset for it
is still in the future, carrying that reset (and, for `five`, its window minutes). Usage inside one window never
falls, so a figure the lane's traffic measured stands until its window resets. A `litellm` lane, a snapshot whose
window has reset, and a lane with no usable snapshot publish the probe's row as before.

**Tests.** `server/test/ccgpt-usage.test.ts`: an open snapshot floors the probe's row with its resets (red on the old
poller); a lower open snapshot leaves the probe's figures; a `litellm` lane never reads it. The two cases that meant
"headers past freshness fall back to the probe" now plant a snapshot whose windows have reset, so they keep testing
that fallback.

## Deviations found

- **D-9715** (`usage-open-window`): the poller's fallback after a stale bridge snapshot published the probe's reading
  alone, and the probe reads its own model's window; a figure the lane's traffic measured now stands until its window
  resets.
