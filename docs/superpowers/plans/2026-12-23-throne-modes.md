# Throne Room conversations and guided decisions

[Specification](../specs/2026-12-23-throne-modes-design.md) · [Timeline #5661](https://github.com/Synapsium-Labs/overlord/issues/5661) and [Waiting on you #5665](https://github.com/Synapsium-Labs/overlord/issues/5665)

## Slices

```horkos-slices
slice: throne-modes
  scenarios: TBD-switch, TBD-activity, TBD-queue, TBD-review, TBD-confirm, TBD-fit
```

## Delivery

1. Pin the confirmed two-mode design, activity evidence, request provenance and confirmation outcomes with isolated fixtures. Include unavailable history and out-of-date decisions.
2. Share a single mounted Overlord conversation with a route-specific rail and phone drawer. Preserve separate drafts, focus, scroll and privacy. Reuse history cursors and masked act records without new polling.
3. Add guided review for verified escalations. Use the existing authenticated request read, exposing only necessary evidence of the current escalation. Offer contextual chat and a preview bound to the current revision. Recheck before explicit confirmation through existing operator actions. Distinguish applied changes from delivery receipts. Keep the full Waiting path available.
4. Exercise both skins at 360, 390, 1280 and 1920 pixels with keyboard, touch and reduced motion. Review rendered screens. Avoid the shared Fleet styles and item rendering files reserved by Desktop Polish.
