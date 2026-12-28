# Keep the native console available after close

[Specification](../specs/2026-12-20-desktop-background-design.md) · [Issue #5436](https://github.com/Synapsium-Labs/overlord/issues/5436)

## Slices

```horkos-slices
slice: desktop-background
  scenarios: TBD-hide, TBD-restore, TBD-quit, TBD-trayless
```

## Delivery

1. Merge the approved specification through the normal queue. Keep its branch.
2. Allocate scenario IDs against updated main. Prove the documented failures and protect existing behavior. Merge tests separately.
3. Start implementation from updated main. Sync the Promise with the pinned kit and pin only this delta. Enable the new tests without weakening assertions.
4. Run desktop tests with Electron and verify packaged Windows, macOS and Linux builds including trayless Linux. Exercise minimized restore, unauthorized task senders, offline recovery, sign-out, setup cancellation and server switch. Check instance, renderer and subscription counts.
5. Run preflight and verify hosted gates separately on every head. Merge through the normal queue. Revert through review if recovery, navigation or access changes unexpectedly.
