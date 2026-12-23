# Automation polling on the active page

[Issue #5475](https://github.com/Synapsium-Labs/overlord/issues/5475) · [Delivery plan](../plans/2026-12-21-automation-polling.md) · [Vision #22](https://github.com/Synapsium-Labs/overlord-vision/pull/22)

## In short

This revision supersedes [the original delivery specification](2026-12-21-automation-reads-on-demand-design.md) before its first Promise allocation. It incorporates the same behavior, evidence and acceptance examples. The existing [Automation settings capability](../../promise/requirements/automation-settings/capability.md) already defines the title, ID prefix, workspaces and scope. This work changes none of those fields.

## Scope and evidence

Keep the three Automation controls mounted under SettingsDataProvider. Refresh scope-sweep, delegation-adopt and dispatch-abandon only while Automation is active. In intercepted Chrome sessions at 390 and 1440 pixels across both skins, 72 of 96 reads for these controls served the index, Security or Debug. Those pages show none of the three readings.

Keep one route decision and the existing polling lifecycle. Preserve the minute interval, foreground refresh, manual refresh, cancellation, cached display, save order, confirmations, holds, permissions and recovery from uncertain writes. Keep the collector, stall watch and cleanup warnings shared. Add no preference, timer or server change.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: automation-settings
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-quiet | Settings opens outside Automation | Two minutes pass and the tab becomes visible | No routine GET for the three controls and shared status remains available |
| TBD-leave | Automation has a pending read | The operator returns to the index | Abort the read and stop routine refreshes |
| TBD-reopen | An old request ignores cancellation | Automation reopens before the next timer tick | Each control refreshes once and late replies cannot replace the new display or cache |

## Where things stand

### Agreed

The existing capability and Vision revision 9 apply unchanged.

### Waiting on you

No decision is pending.

### Later

Consider other page-specific controls separately.
