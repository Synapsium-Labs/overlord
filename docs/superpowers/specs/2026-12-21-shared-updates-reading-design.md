# One Updates reading across the console

[Issue #5486](https://github.com/Synapsium-Labs/overlord/issues/5486) · [Delivery plan](../plans/2026-12-21-shared-updates-reading.md) · [Vision #23](https://github.com/Synapsium-Labs/overlord-vision/pull/23)

## In short

An operator who sees a rollout halt in the shell should see the same halt in Updates. Use the shell's existing reading for Settings, including the index and Notifications. Keep a standalone Settings host functional.

## Evidence

The app nests SettingsDataProvider inside FleetChromeProvider. Both call useUpdatesView and update the same cache with independent request counters. Intercepted Chrome runs at 3b77040 covered the index, Updates and Notifications in Refined and Instrument at 390 and 1440 pixels. Each direct load and subsequent visibility event sent two GET /api/updates requests. The 24 events generated 48 requests. These measurements establish duplication. They do not establish how often responses disagree on a live fleet.

## Ownership and behavior

Use the existing shell reading exposed by useChromeUpdatesIfMounted. Keep useUpdatesView responsible for validation, request ordering, sequence numbers and caching. Preserve one local reader when the shell is absent. Do not add a global cache, timer, preference or server route.

| Event | Expected behavior |
| --- | --- |
| Start on Settings | One request serves both consumers. A cached view may appear immediately but cannot count as a verified action. |
| Enter Settings from another screen | Refresh once without evicting a good cached answer. Switching Settings sections starts no new poll. |
| A minute passes or the tab becomes visible | One refresh serves the shell and any mounted Settings views. |
| An operator action requests verification | Preserve reload's cache invalidation and issue number. The shell can finish the read after leaving Settings. Only the newest issued result may land. |
| A refresh fails | Preserve the last good view and sequence. Keep the existing distinction between a transient failure and the exact not-configured response, including cache eviction. |
| A standalone host closes | Abort its own pending requests and remove its listeners. Leaving Settings in the app must leave the shell reader active. |

Preserve update policy, holds, permission checks, confirmations, partial writes, stale notices and action feedback. Opening a page must never write.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: update-status

capability: update-status
title: Update status
id prefix: USTAT
workspaces: pwa
purpose: Keep release and halt information consistent across the console.
out of scope:
 - Server update policy, write semantics and rollout authority.
manual: none - Existing controls and recovery steps stay unchanged.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-shared | A shell hosts Settings | The app starts, then a timer fires and the tab returns | Each event sends one read and both views agree |
| TBD-return | The shell has a verified view | Settings opens, switches sections, leaves and reopens | Each entry refreshes once and keeps the previous display while waiting |
| TBD-verify | A prior read is pending | Verification starts and Settings closes | The shell accepts the newer answer and ignores the late response |

## Where things stand

### Agreed

Share the fleet reading and preserve standalone behavior.

### Waiting on you

No product decision is pending.

### Later

Review any changes to update intent or rollout authority separately.
