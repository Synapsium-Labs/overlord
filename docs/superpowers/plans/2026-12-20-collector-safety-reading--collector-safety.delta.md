```promise-delta
item: none
cause: delivery
summary: Preserve a newer collector safety warning when an earlier Off reply arrives.

capability: automation-settings
### Requirements to add
- TBD-collector - Preserve newer collector safety evidence
  Body: A delayed save reply SHALL preserve a safety stop observed since dispatch, even at the same stored generation.
  It SHALL leave subsequent reads free to reconcile the displayed choice.
  code: `pwa/src/fleet/useCollectLaneView.ts#useCollectLaneView`
  Scenario: TBD-warning - Retaining a journal mismatch
    - GIVEN a fresh read after sending Off reports a journal ahead of the stored row
    - WHEN the earlier successful Off reply arrives
    - THEN the warning and cached mismatch remain and no choice is selected
  Scenario: TBD-recovery - Keeping a reconciliation read active
    - GIVEN a status read is pending after the mismatch
    - WHEN the delayed success arrives before that read finishes
    - THEN the read stays active and restores a verified choice without a second write
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing operating instructions and repair actions stay unchanged.
```
