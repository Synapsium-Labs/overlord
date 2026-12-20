# Project dashboard delivery

**Plan** · 2026-12-20 · [Spec](../specs/2026-12-20-project-dashboard-design.md) · [Work item #5371](https://github.com/Synapsium-Labs/overlord/issues/5371)

Keep this branch. Publish the scenario delta and failing checks in the tests PR. After it merges, branch from current main and implement the same scenarios. Sync the Promise with the pinned kit and verify every head locally and on GitHub. The GitHub work item is the tracker for this repository.

## Slices

```horkos-slices
slice: project-overview
  scenarios: TBD-scope, TBD-decision, TBD-coordinator, TBD-progress, TBD-freshness, TBD-details, TBD-responsive
```

## Tasks

- [ ] Prove scope and decision routing with two projects sharing a repository. Put a blocker in each. Replay a duplicate and verify a single lead action for the selected project. Follow the item link and check that it does not answer the decision.
- [ ] Exercise a bound coordinator, a replacement and a missing coordinator. Include a retained binding with no active lead, an old claimant, duplicate display names and an older server that lacks the leadership reading. Verify that only the currently confirmed session has a shortcut. Check that the programme link remains usable independently. Verify ordinary sessions and settings remain available.
- [ ] Verify mixed wave outcomes and zero denominators. Distinguish absent input, reconnecting and an authoritative empty answer. Keep the repository union and programme breakdown in details with an older-wire fallback.
- [ ] Use the existing console screen and browser suites to cover both skins, long content at 320 and 390 pixels, desktop at 1280 and 1440 pixels, keyboard order, zoom and horizontal overflow. Run the tests against the base and record intended failures.
- [ ] Build the view from ProjectScreen, projectTree, ledgerWords, treeWords and the current project index. Keep derivation pure. Reuse existing navigation helpers and shared UI controls. Use the local ledgers stylesheet for responsive presentation.
- [ ] Run the scenario tests, PWA build, palette audit, control census and browser checks. Compare request counts before and after. Verify no new writes. Revert the presentation slice on any scope leak, navigation regression or misleading stale state. No data migration is needed.
