# Prevent a second renewal while the first is underway

[Issue #5884](https://github.com/Synapsium-Labs/overlord/issues/5884) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Delivery plan](../plans/2026-12-31-renew-underway.md) · PD-EXPERIENCE-CONTROL

## Operator experience

When another device or the service starts a renewal, an operator opening the same session should see **Renewal in progress** and an unavailable **Renew now** control. This applies to Settings recovery, the session header and Overview. Keep the action in place where it is normally shown. The command palette and keyboard must respect the same restriction.

Use the current Fleet generation with kind `live` and phase `renewing`. A missing lane sample or a shadow setting cannot erase that evidence. A rehearsal alone, an unavailable phase or a degraded generation does not establish that a renewal is running. Keep existing fault, unavailable session and pending-request guards. A fault retains its explanation. A local request retains its identity and its own pending status. Do not attribute someone else's renewal to the current operator or manufacture a request to disable the button.

Recheck the intended session on activation, including an open menu or a keyboard action captured before a frame changed. Suppress the call if the session is missing, has changed or is now renewing. A terminal failure on one session must not disable renewal for an unrelated eligible session. Announce a change once. When renewal ends, reevaluate all current controls. Never automatically submit, replay an earlier press or infer a successful handover from the end of the phase.

## Boundary

Use existing session frames. No extra polling, server changes, storage or authority changes. This is a console safeguard for observed state. The server must still reject races after the last frame. Fleet owns that enforcement and the eventual stored outcome under [#5983](https://github.com/Synapsium-Labs/overlord/issues/5983). Matching the outcome to the original press is separate work under [#5985](https://github.com/Synapsium-Labs/overlord/issues/5985). This change alone cannot justify activation.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: overlord-recovery
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-renew-underway | The current generation is renewing without a local press | A second screen opens the session or invokes the command | It shows progress, sends no request, creates no pending state and leaves other sessions independent |
| TBD-renew-recheck | An action was available on an earlier frame | A new frame shows a renewing, replaced or missing session before activation | Neither keyboard nor pointer sends a request to that target or its replacement, and later frames never replay it |

## Verification

Use synthetic Overlord and coordinator sessions, with and without a local request, a terminal fault, a stopped renewal, a shadow sample, a missing sample and an eligible comparison session. Count API calls and local requests. Assert a deliberate fresh press on an eligible session calls the stub exactly once. Check labels and accessible feedback in both skins on a phone, a desktop and a widescreen display without pressing a live control.
