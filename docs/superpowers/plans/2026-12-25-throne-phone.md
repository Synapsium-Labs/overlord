# Mobile Throne Room

[Operator issue #5758](https://github.com/Synapsium-Labs/overlord/issues/5758) · [Vision #50](https://github.com/Synapsium-Labs/overlord-vision/pull/50)

[Specification](../specs/2026-12-25-throne-phone-design.md)

## Slices

```horkos-slices
slice: throne-phone
  scenarios: OVD-S155, OVD-S156, OVD-S157, OVD-S158, OVD-S159, OVD-S160
```

## Delivery

1. Extend the two-skin browser tests to cover direct switching, the active list, a 38-entry queue, short heights, keyboard geometry, degraded status and preserved drafts.
2. Compact phone controls and composers, keep warnings discoverable and size the reading area to the visible viewport. Retain the existing chat, approval and drawer behaviour.
3. Run browser and unit coverage, inspect both skins on short, standard and landscape phones plus desktop and widescreen, and provide renders with synthetic data.
