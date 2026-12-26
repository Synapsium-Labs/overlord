# Fair renewal checks, and renewal for one session first

[Specification](../specs/2026-12-26-renewal-checks-design.md) · [Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670)

## Slices

```horkos-slices
slice: shown-questions
  scenarios: TBD-asks-only-shown, TBD-listed-still-asked, TBD-trimmed-summary, TBD-nothing-fair, TBD-unjudged-answer, TBD-fair-failure-stands, TBD-no-shown-record, TBD-later-verified, TBD-overlord-chat-only, TBD-not-verified-words
slice: rehearsal-results
  scenarios: TBD-rehearsal-not-live, TBD-unknown-proof, TBD-stopped-before-restart
slice: restart-when-idle
  scenarios: TBD-busy-restart-waits, TBD-busy-limit, TBD-first-prompt-idle, TBD-nothing-lost
slice: one-session-live
  scenarios: TBD-one-session-only, TBD-named-stays-named, TBD-recreated-session, TBD-unreadable-scope, TBD-older-build, TBD-turn-off, TBD-everyone-refused, TBD-scope-shown
```

## Delivery

Every step uses disposable fixtures. No step renews, restarts or clears a live session.

1. Merge this specification under Vision revision 39.
2. On fixtures, establish passing controls first, then reproduce each fault in the specification's evidence table, including the ones it lists as not yet verified. Measure the busy restarts of #4920 again on the current code. A fault that does not reproduce goes back to the specification before its tests are written.
3. `shown-questions`, tests PR: from the latest main, allocate the Promise IDs with the pinned kit, add the tests as strict expected failures, and prove that each fails without its marker.
4. `shown-questions`, implementation PR, after its tests merge: remove only this slice's markers, sync Promise and run the preflight.
5. `rehearsal-results`, `restart-when-idle` and `one-session-live` follow the same way, in that order, each with its own tests PR and implementation PR. One ID allocation runs at a time.
6. Every PR needs the pinned preflight, the required checks, and a separate review of its exact head.
7. Release and rollout are the operator's. The operator then turns renewal on for the one named session, and the evidence goes on issue #5670 before any wider use.
