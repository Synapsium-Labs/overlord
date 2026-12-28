# Complete fleet review in the Throne Room

[Operator issue #5740](https://github.com/Synapsium-Labs/overlord/issues/5740) · [Vision #49](https://github.com/Synapsium-Labs/overlord-vision/pull/49)

[Specification](../specs/2026-12-24-throne-complete-review-design.md)

## Slices

```horkos-slices
slice: throne-complete-review
  scenarios: OVD-S155, OVD-S156, OVD-S157, OVD-S158, OVD-S159, OVD-S160
```

## Delivery

1. Extend the existing browser scenarios with a 47-item queue and one session question. Include limits, caps, missing inputs, source collisions, changed prompts and restricted authority. Verify that following a link never submits a decision.
2. Share the fleet count and review sources. Bind actions to the current operator target and drafts to the precise source. Use existing controls and show the applicable authority restriction in the decision context.
3. Verify both skins with delayed data, large counts, keyboard and touch across phone, desktop and widescreen. Recheck the decision flows in a production build without live writes.
