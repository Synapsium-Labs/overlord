# Deliver the settings document's remaining slices

**Plan** · 2026-12-21 · Spec: [the settings document](../specs/2026-12-21-settings-document-design.md) · [Issue #5571](https://github.com/Synapsium-Labs/overlord/issues/5571)

**Goal:** Finish the settings document: the box's keys, the Overlord's authority writers and acts, and setup from a document.

The task-level detail (claims, files, rings, tests) stays in [the settings file plan](2026-12-13-effortless-install-settings-file.md), sections S6 to S9, which this plan follows.

## Slices

Each slice is delivered by its own tests PR, then its implementation PR, from `main`.

```horkos-slices
slice: settings-3b
  scenarios: TBD-box-fresh, TBD-box-write, TBD-box-only, TBD-box-guard
slice: settings-4a
  scenarios: TBD-authority, TBD-authority-unread
slice: settings-4
  scenarios: TBD-act-narrow, TBD-act-item
slice: settings-5
  scenarios: TBD-install, TBD-install-refuse
```

## Delivery

1. After Vision revision 19, merge this spec and plan. Keep the branch.
2. **settings-3b.** Once the agent op table change it depends on has merged, land strict expected-failure tests for the four box scenarios, then run Promise sync on the implementation branch and land the implementation: the settings-write agent op and its local arm, the fresh box read for Export, Check and Apply, the box writer, `ccrc settings export` and `ccrc settings apply --box-only`. The CLAUDE.md sentence on `export` lands alone, last.
3. **settings-4a.** Characterize the Overlord's authority doors green on `main`, land the tests, then register a writer per door that reuses its decider and extracts only its act. Wait for the `overlord` programme's claims on those files to clear.
4. **settings-4.** Dispatch only once the act journal's adoption and the act-writer caller table are on `main`, with the `overlord` coordinator's agreement on the final block. Land the catalogue rows red first, then the three doors, the door tools and the item.
5. **settings-5.** After the installer's profile change has merged, land the tests, then the `--settings` and `--box` flags and the install step on the sizing precedent. Prove an unattended first install and a re-run with isolated fixtures.
6. Use fixture homes only and never the live fleet. Run preflight on every head before pushing, and let the hosted check, CI and the merge queue decide.
