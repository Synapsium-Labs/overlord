# Automation reads on demand

[Issue #5475](https://github.com/Synapsium-Labs/overlord/issues/5475) · [Delivery plan](../plans/2026-12-21-automation-reads-on-demand.md) · [Vision #22](https://github.com/Synapsium-Labs/overlord-vision/pull/22)

## In short

Visiting Security should not start a minute-by-minute check of worktree cleanup. Refresh the three controls used only on Automation while the operator is there. Keep shared warnings and the outcome of outstanding saves available across Settings visits.

## Evidence

In a production Chrome build at 8af8b03, the Settings index, Debug, Security and Automation each requested dispatch-abandon, scope-sweep and delegation-adopt once at entry and once on a simulated return to visibility. Both Refined and Instrument at 390 pixels did this. Of the 48 intercepted GETs for these controls, 36 came from pages that display none of them. The three hooks each install a 60-second timer. No live fleet requests were made.

## Ownership and transitions

SettingsDataProvider owns the long-lived view hooks and their save order. Keep those hooks mounted. Use the existing route matcher, the same approach as the Debug test box, and the existing polling lifecycle. Do not add timers, subscriptions, stored preferences or a second route parser.

| Event | Observable outcome for each control |
| --- | --- |
| Enter an unrelated page directly | No initial read, periodic check or visibility refresh |
| Open Automation directly or via the index | One immediate read. Reuse the last good display where available while reading |
| Stay on Automation | Preserve the existing interval and visibility behavior. A render alone starts no request |
| Leave Automation | Stop the timer and visibility listener. Cancel outstanding routine reads and reject their late outcomes |
| Return to Automation | Read current state once. A stale answer cannot replace it or clear it from the cache |
| A save is pending across navigation | Keep per-control save ordering, error reporting and validation. Reconcile uncertain results by the next visit without repeating a write |

Preserve confirmation, permissions, explicit holds and keyboard focus. Leave the shared collector, cleanup pause and stall watch readings alone. Their status and warning priority matter on the index. No server or wire changes. The polling frequency while active stays unchanged.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: automation-settings

capability: automation-settings
title: Automation settings
id prefix: ASET
workspaces: pwa
purpose: Keep confirmed Automation choices accurate across Settings visits.
out of scope:
 - Server write serialization, authorization and polling cadence.
manual: none - Existing controls and confirmation prompts stay unchanged.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-quiet | Settings opens outside Automation | Two minutes pass and the tab becomes visible | No routine GET for any of the three controls and shared status is still available |
| TBD-leave | Automation has a pending read | The operator leaves for the index | Its signal is aborted and idle and visibility events start no more reads for the control |
| TBD-reopen | A prior read ignores cancellation | The operator reopens Automation before the next timer tick | One new read starts on return and its result survives the older response |

## Where things stand

### Agreed

Limit routine polling to pages that use the readings. Preserve earlier save-order and collector guarantees.

### Waiting on you

No product decisions are outstanding.

### Later

Consider other readers separately after verifying their consumers.
