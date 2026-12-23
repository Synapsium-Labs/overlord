---
format: promise-requirement@0.1.0
id: ASET-2
capability: automation-settings
status: live
---
### Requirement: ASET-2 - Preserve newer collector safety evidence

A delayed save reply SHALL preserve a safety stop observed since dispatch, even at the same stored generation. It SHALL leave subsequent reads free to reconcile the displayed choice.

code: `pwa/src/fleet/useCollectLaneView.ts#useCollectLaneView`

#### Scenario: OVD-S56 - Retaining a journal mismatch
- GIVEN a fresh read after sending Off reports a journal ahead of the stored row
- WHEN the earlier successful Off reply arrives
- THEN the warning and cached mismatch remain and no choice is selected

#### Scenario: OVD-S57 - Keeping a reconciliation read active
- GIVEN a status read is pending after the mismatch
- WHEN the delayed success arrives before that read finishes
- THEN the read stays active and restores a verified choice without a second write
