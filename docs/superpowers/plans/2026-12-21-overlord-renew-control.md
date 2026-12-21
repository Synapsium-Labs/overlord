# Renew now for the Overlord

[Specification](../specs/2026-12-21-overlord-renew-control-design.md) · [Issue #5569](https://github.com/Synapsium-Labs/overlord/issues/5569)

## Slices

```horkos-slices
slice: renew-control
  scenarios: TBD-offer, TBD-once, TBD-wait, TBD-outcome
```

## Delivery

1. Merge this specification under Vision revision 18.
2. Establish passing controls first. The renew door accepts a session with a live generation of the `overlord` role and refuses `renew-pending` while a request waits. Today's coordinator offer and its fault gate are unchanged. Record whether the frame already carries the hold-off after a degraded renewal.
3. On refreshed main, allocate Promise IDs with the pinned kit. In a tests PR, add strict expected failures for the four scenarios: offer, once, wait and outcome. Prove they fail without the markers, verify no ID conflicts, and run preflight.
4. After the tests merge, change the offer to read the session's generation. Add the Requested, wait and outcome words. If step 2 found no hold-off on the frame, add it as an additive, optional server field beside `due`. Remove only the new expected-failure markers, sync Promise and run preflight.
5. Run the session menu, overview, generation-words, command and renew-door suites, plus TypeScript and a production build, all through the test slice. Check the card and the palette on phone and desktop, for a coordinator and for the Overlord.
6. Require the hosted checks and the merge queue. Verify the merged commit and its release. Then verify recovery on the live fleet only as an operator act: a press, the generation advancing, and the Overlord leaving chat-only.
