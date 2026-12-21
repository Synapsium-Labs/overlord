# Preserve confirmed Automation choices across visits

[Issue #5385](https://github.com/Synapsium-Labs/overlord/issues/5385) · [Delivery plan](../plans/2026-12-20-automation-save-order.md)

## In short

An operator selects Record only, returns to Settings, reopens Automation and selects Stop them. A late reply to Record only can make the card say cleanup is disabled even after the server confirmed Stop them. Keep the newer confirmation visible and let a fresh status read reconcile the actual server state.

## 1. Evidence and scope

Isolated Chrome runs reproduced both directions on Busy leftovers, Keeping worktrees and Dispatches that never came back. After two simulated writes, the first reply arrived last and reversed the displayed selection. When a third status read was in flight, accepting the old reply also cancelled that read. Withholding the old reply let the read finish on each control.

The fix covers the console's handling of responses. Keep existing server contracts, permissions, confirmation prompts, focus behavior, polling intervals and labels. No new setting, background request, retry or storage key is needed.

## 2. Response order

Each setting owns its own sequence of accepted save attempts. Start an attempt when the operator commits the choice and the console sends the write. Opening or cancelling a confirmation sheet starts nothing. A newer attempt supersedes the previous attempt for that setting, including when the newer attempt fails. Never display an unconfirmed choice as saved.

| Event | Required behavior |
| --- | --- |
| Current save succeeds | Keep the control's current validation and acceptance behavior. Supersede reads that predate the confirmed change. |
| Current save fails or is unreadable | Preserve the existing refusal or uncertain outcome and re-read behavior. |
| Superseded save responds | Ignore its result before updating shared state, clearing cache, cancelling reads, starting a refresh or moving focus. |
| Status read after the newer confirmation | Let the result land even if the superseded save responds during the read. The server may have applied the requests in a different order. |
| Another setting changes | Leave this setting's outstanding save and status reads independent. |

## 3. Ownership

The three cards unmount on navigation while SettingsDataProvider retains their view hooks. Keep the ordering state with each mounted view, outside the transient card. Share the small ordering rule between the three hooks. Retain each card's own choice validation, focus and result messages. Keep usePoll responsible for ordering reads. A read counter cannot establish the order of saves.

Do not store a global sequence or key attempts by the requested value. Two attempts can request the same value. On leaving the provider, prevent an old completion from mutating a new visit's cache. Do not infer the order of server commits from the delivery of HTTP responses.

## 4. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: automation-settings

capability: automation-settings
title: Automation settings
id prefix: ASET
workspaces: pwa
purpose: Keep confirmed Automation choices accurate across Settings visits.
out of scope:
 - Server write serialization, authorization and polling cadence.
manual: none - Existing controls and confirmation prompts stay unchanged.
```

## 5. Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-save-return | A save is outstanding across a visit to the Settings index | A second save succeeds and the first success arrives last | The second confirmation remains visible on all three controls |
| TBD-save-read | A newer save succeeded and a status read started | An older save succeeds before the read completes | The read stays live and can update the displayed state |
| TBD-save-failure | The second save succeeded | The old save fails or returns an unreadable answer | The selection stays confirmed and no extra refresh starts |
| TBD-save-uncertain | A newer save has an uncertain outcome | A previous success arrives while reconciliation is pending | The stale reply cannot confirm the choice or cancel reconciliation |

## Where things stand

### Agreed

Preserve confirmed choices and current reads without changing authority. Test both directions and keep unrelated settings independent.

### Waiting on you

No further product decision is outstanding for this correction.

### Later

Evaluate narrower Automation polling separately after the ordering checks pass.
