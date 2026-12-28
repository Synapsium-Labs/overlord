# Scope the Settings test box subscription to Debug

Draft for review · 20 December 2026 · [Tracking issue #5366](https://github.com/Synapsium-Labs/overlord/issues/5366) · [Specification](../specs/2026-12-20-settings-debug-reads-design.md)

**Goal** — eliminate the Settings test box requests outside Debug, preserving warnings, cache safety and the existing reader contract.

## Slices

```horkos-slices
slice: debug-poll
  scenarios: TBD-other-settings, TBD-debug-entry, TBD-debug-exit, TBD-debug-return, TBD-collector-alert, TBD-debug-reload
```

## Task 1. Confirm the contract and baseline

- [x] Confirm the tracked issue and delivery owner. The initial claim check found no conflicting owner. Recheck when reserving files.
- [ ] Review the intent and verify the active bindings in [bindings.md](../../agents/bindings.md). Check for an existing capability or prefix and record the current main commit. Keep PR 1 limited to the approved specification and plan plus any kit-required allocation artifact.
- [ ] Capture cold and warm observations on the index, Appearance and Debug. For each, record 60 seconds of Settings-originated GET /api/testbox calls, observed cancellations, usable-control timing and warning state. Keep payloads and credentials out of evidence.
- [ ] Run the focused command below from pwa/ before changing anything. Record failures separately, including any checkout-specific issues. Do not weaken tests to accommodate line endings.

~~~sh
npm test -- test/settings-frame.test.tsx test/settings-debug.test.tsx test/settings-last-view.test.tsx test/use-poll.test.tsx test/screen-cache.test.ts
~~~

## Task 2. Tests PR after PR 1 merges

- [ ] Branch from refreshed main. Add the approved six examples in 2026-12-20-settings-debug-reads--debug-poll.delta.md beside this plan. Use the kit to allocate IDs against the actual register. Verify the matching item and UUID when required. Pin only these scenarios.
- [ ] In pwa/test/settings-frame.test.tsx, use renderSettings and pendingReads. Assert zero calls before opening Debug on phone and desktop. Advance two intervals on Appearance and restore visibility. Keep the full navigation walk and the sole-reader source scan.
- [ ] In the same suite, resolve stall and collector fixtures and provide a non-paused fleet marker. Assert the amber safety-stop indication and zero diagnostic calls. Test paused cleanup priority separately.
- [ ] In pwa/test/settings-debug.test.tsx, exercise direct entry, navigation and Back. With settled replies and fake timers, expect one call at mount and 29,999 ms, then two at 30,000 ms. Check same-route rerenders, manual refresh and visibility independently.
- [ ] Leave Debug during a deferred read, record its aborted signal, and verify no new calls over 60 seconds. Return, settle a fresh response, then settle the previous response despite abort. Compare the visible result and cached answer. Restore timers, listeners and mocks.
- [ ] In pwa/test/settings-last-view.test.tsx, establish the Debug route explicitly for fixtures that expect an active test box reader. Restore the previous location between cases. Keep transient-error, unavailable-service, last-good and invalidation checks.
- [ ] For TBD-debug-reload, keep the same Settings provider mounted throughout. Start with a confirmed answer on Debug. Invoke the captured write refresh on Appearance and check that the cache is empty and no read starts. Return to Debug with the new read still pending. Check the rendered card before resolving it, then after a transient failure. Neither may present the invalidated answer as current. A subsequent success must show and cache the new answer. Include a return without a write to protect the last good answer.
- [ ] Run the focused selection against unchanged production code. Record the expected failure from the eager read and isolate unrelated failures. Run the pinned preflight on the committed tests head. Follow the tests-lane policy and wait for review and merge.

## Task 3. Implementation PR after the tests merge

- [ ] Refresh main, recheck ownership and branch. In pwa/src/screens/settings/SettingsDataProvider.tsx, obtain path through useLocation in SettingsReads. Pass undefined to the existing useTestboxView when matchRoute(path)?.route.id equals settings-debug and zero otherwise. Document the distinction between mounting and polling. Keep the TestboxPoll field and memo dependencies.
- [ ] Account for both copies of the answer. In [useTestboxView](../../../pwa/src/fleet/useTestboxView.ts), reload evicts the cache, but the mounted hook retains its React state. [usePoll](../../../pwa/src/lib/usePoll.ts) disables requests while inactive. Passing zero alone can therefore leave the previous answer looking current on return. Review invalidation of the hook's retained answer on inactive refresh before implementation. Keep ordinary navigation and active refresh behaviour intact. Hold implementation if the required hook change lacks review.
- [ ] Leave DebugSection, app.tsx, usePoll, the cache key, server and shared types unchanged.
- [ ] Repeat the focused command. Require all cases to pass. Run npm run build, npm test and npm run test:browser from pwa/. Exercise both skins on phone and desktop, including an older server, a transient failure and rapid leave and return. Compare observed counts with the baseline.
- [ ] From the repository root run the following sync after the tests merge. Append --item-uuid with the verified UUID when the delta names an item. Check generated files and pin the requirement at SettingsDataProvider. Reconcile scenario IDs after any base change. Never edit the register or history by hand.

~~~sh
horkos promise sync --spec docs/superpowers/specs/2026-12-20-settings-debug-reads-design.md --slice-file docs/superpowers/plans/2026-12-20-settings-debug-reads--debug-poll.delta.md --base main --repo overlord
~~~

- [ ] Commit, run horkos preflight --base origin/main --head HEAD --repo overlord with the approved configuration, and attach evidence for independent review. Recheck hosted results at the exact head. Keep the PR 1 branch.

## Task 4. Release and recovery

- [ ] Stop on a lost warning, stale confirmation, changed permission or duplicated schedule. Before release hold the PR. After release use the reviewed revert workflow for the slice and repeat the same checks. No storage migration is expected.
- [ ] Hand back the merged commits, scenario IDs, checks, browser observations and outstanding exceptions to the owner. Release claimed paths only after handoff.
