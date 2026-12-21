# Read test box status only on Settings › Debug

Draft for review · 20 December 2026 · [Tracking issue #5366](https://github.com/Synapsium-Labs/overlord/issues/5366) · [Delivery plan](../plans/2026-12-20-settings-debug-reads.md)

## In short

A person choosing a theme currently starts the same test box read as someone opening Debug. Restrict the Settings subscription to Debug. Keep safety alerts, the last usable answer and the existing refresh controls. The main review question is whether leaving Debug while a request or write is pending can make old data appear current.

## 1. Scope and evidence

The [Settings provider](../../../pwa/src/screens/settings/SettingsDataProvider.tsx) owns the reads across section changes. The [Debug page](../../../pwa/src/screens/settings/DebugSection.tsx) consumes test box status. The [index](../../../pwa/src/screens/settings/sectionStatus.ts) needs the collector state to report safety stops and uses a separate marker to show paused cleanup. Neither depends on test box status.

Only the Settings provider's GET /api/testbox subscription changes. No server scheduling, background measurements, data formats, write permissions, routes or persisted preferences change. Other consumers remain independent.

## 2. Subscription lifetime

The route registry determines whether the current location matches settings-debug. Keep the existing provider mounted around the shell and call the hook in the same order every time. In SettingsReads, use the existing router location and matchRoute. Give useTestboxView its default cadence on Debug and zero otherwise. Zero already disables scheduling in [usePoll](../../../pwa/src/lib/usePoll.ts).

| Transition | Required result |
|---|---|
| Open the index, Appearance or any other section | No test box request on mount, timer tick or visibility return. Shared warnings still update. |
| Enter Debug by a link, direct visit or Back | Read immediately, even if a cached answer is available. Use one schedule with the existing 30-second cadence. |
| Rerender on Debug | Preserve the schedule. A manual refresh or return to visibility retains its existing effect. |
| Leave Debug | Abort pending reads and remove the timer and visibility subscription. A late response cannot change the view or cache. |
| Return to Debug | Fetch again. Only the newest live answer can win. |
| A write finishes after leaving | Invalidate the old cached answer without issuing an inactive read. Verify the next visit cannot present the invalidated value as confirmed. |
| Failure while active | A transient failure keeps the last good view with the failure indication. An unavailable service clears the view under the existing not-configured rule. |

## 3. Ownership and alternatives

The provider owns subscription lifetime. The [existing hook](../../../pwa/src/fleet/useTestboxView.ts) owns validation, cache eviction and the TestboxPoll interface. The scheduler owns cancellation and response ordering. The API adapter continues to supply the request. The change requires no new domain policy or shared kernel dependency.

Moving the hook into Debug would violate the sole-reader check and change the shared view shape. Stopping all Settings reads would hide the collector warning. Serialising requests would alter the existing newest-response contract. Keep these responsibilities separate. A second timer, a component-specific URL parser or a preference for controlling this behaviour is out of scope.

## 4. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: settings-diagnostics

capability: settings-diagnostics
title: Settings diagnostics
id prefix: SDIAG
workspaces: pwa
purpose: Read diagnostic status when the operator visits the relevant Settings page.
out of scope:
 - Server polling, configuration writes and fleet safety decisions.
manual: none - This changes background reads without adding a user action.
```

## 5. Acceptance examples

These six examples define the delivery slice. Use one active provider and a visible page unless stated otherwise.

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-other-settings | Empty cache and Settings index | Open Appearance for 60 seconds and return to visibility | Zero Settings test box requests |
| TBD-debug-entry | Immediate successful reads | Open Debug and stay for 30 seconds | One read on entry and a second at 30 seconds |
| TBD-debug-exit | A pending Debug read | Return to the index for 60 seconds | The pending read is cancelled and no new read starts |
| TBD-debug-return | An old read ignores cancellation | Re-enter and receive the new answer before the old one | The newer answer stays displayed and cached |
| TBD-collector-alert | Collector reports a safety stop and no overriding pause | Open the Settings index | The collector warning is visible without a test box read |
| TBD-debug-reload | A cached answer and an outstanding change | Its refresh runs after leaving Debug | The cached answer is invalidated without an inactive request |

## Where things stand

### Agreed

Preserve the shared Settings reader and current safety boundaries. Keep all existing negative cache and permission checks.

### Waiting on you

The assignee of #5366 owns delivery. Independent review of the six scenarios and the proposed subscription lifetime is pending.

### Later

Evaluate other section-specific reads independently using measured demand. Keep shared safety reads active.
