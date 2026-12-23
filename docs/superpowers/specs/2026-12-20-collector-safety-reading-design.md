# Collector safety warnings across Settings visits

[Issue #5423](https://github.com/Synapsium-Labs/overlord/issues/5423) · [Delivery plan](../plans/2026-12-20-collector-safety-reading.md) · [Vision #20](https://github.com/Synapsium-Labs/overlord-vision/pull/20)

## In short

An operator chooses Off, returns to Settings and reopens Automation. A fresh reading reports Safety-stopped because the journal is ahead of the stored choice. Keep that warning visible when the delayed Off confirmation arrives. Only a fresh authoritative reading can resolve the discrepancy.

## Evidence and scope

Chrome reproduced the reversal in both skins at 390 and 1440 pixels with intercepted requests. The stored generation was 3 in both replies. The journal maximum was 4 in the fresh reading and 3 in the delayed reply. Withholding the reply kept the warning visible. One write suffices, so ordering successive saves alone cannot protect this case.

## Ownership and behavior

Keep the accepted reading and its ordering evidence with useCollectLaneView in SettingsDataProvider across card remounts. Capture the reading context at write dispatch. When a newer accepted reading reveals a safety stop, discard the stale success before settlement can supersede a pending poll, clear the cache or publish a contradictory confirmation. Keep usePoll responsible for read ordering. A failed request provides no evidence that a discrepancy has cleared.

Show the same safety state on the card and shared notice. Leave all choices unchecked during the mismatch. A subsequent coherent read can restore the verified choice. Preserve ordinary saves, uncertainty, refusal, pause, repair, latch, permissions and confirmations. Keep the server contract and polling interval unchanged. Add no preference, persistent key or retry.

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
| TBD-warning | A mismatch was read after sending Off | An older success arrives with the same stored generation | The card and shared notice retain the warning, the cached mismatch survives and no choice is selected |
| TBD-recovery | A fresh read is pending after that mismatch | The stale success arrives before a coherent read finishes | The read remains active and restores the verified choice without a second write |

## Where things stand

### Agreed

Preserve the newest safety evidence across visits.

### Waiting on you

No further decision is pending.

### Later

Changes to enforcement or repair policy require separate review.
