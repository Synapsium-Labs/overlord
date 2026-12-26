# Verified work in Overlord replies

[Issue #5810](https://github.com/Synapsium-Labs/overlord/issues/5810) · [Vision #52](https://github.com/Synapsium-Labs/overlord-vision/pull/52)

[Specification](../specs/2026-12-25-throne-turns-design.md)

## Slices

```horkos-slices
slice: throne-turns
  scenarios: OVD-S155, OVD-S156, OVD-S157, OVD-S158, OVD-S159, OVD-S160
```

## Delivery

1. Coordinate report ownership with Fleet. Keep OTRM-1 and its existing scenarios. Add failing hook, server, store, replay and browser cases for the OVD-S156 change.
2. Validate optional metadata through the existing report and private reader. Render verified work using the shared turn boundary and safe Markdown. Keep the original reply available.
3. Run focused suites and the pinned checks, inspect both skins and share renders before merge. Keep live continuity unchanged.
