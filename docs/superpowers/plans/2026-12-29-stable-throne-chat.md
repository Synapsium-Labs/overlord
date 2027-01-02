# Keep Throne Room chat visible as live updates connect

[Issue #5940](https://github.com/Synapsium-Labs/overlord/issues/5940) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2026-12-29-stable-throne-chat-design.md)

## Slices

```horkos-slices
slice: stable-throne-chat
  scenarios: TBD-stable-throne-chat
```

## Delivery

1. Confirm the plan and coordinate ownership of the chat fixtures with Fleet and [#5840](https://github.com/Synapsium-Labs/overlord/pull/5840). Merge the specification and plan through GitHub. Keep the specification branch.
2. Agree the allocation order with Fleet and use the pinned kit for one new scenario under `throne-modes`. In the tests PR, exercise both response orders and stale responses in `pwa/test/overlord-chat-part.test.tsx` and `pwa/test/overlord-chat.test.tsx`. In `pwa/browser/overlord-chat.browser.test.ts`, observe reply visibility throughout the transition and count initial history reads. Keep the existing formatting and warning assertions intact. Prove each expected failure without its marker and run the passing controls.
3. After the tests merge, branch from updated main. Pass the designation and its term from `OverlordPlace`. Keep one `OverlordChat` mounted while the same conversation connects in `ChatPart`. Attach the matching live data separately. Check identity before applying history, older pages and send results in `useOverlordChat`. Remove only this slice's expected-failure markers and run Promise sync on the implementation branch.
4. Run pinned preflight on each head and check hosted review and required CI separately. Run the focused unit and browser suites, inspect both skins at phone, desktop and widescreen sizes and show the renders before implementation merge. Verify the released screen with Fleet.
