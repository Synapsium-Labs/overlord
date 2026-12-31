# Explain an unverified renewal in the session overview

[Issue #5865](https://github.com/Synapsium-Labs/overlord/issues/5865) · [Approved plan](../plans/2026-12-28-session-verification.md) · [Vision #55](https://github.com/Synapsium-Labs/overlord-vision/pull/55) · PD-EXPERIENCE-CONTROL

## What the operator sees

A session may resume work before a fair check has verified its handover. Opening its overview should explain that distinction without asking the operator to renew it again. A manual request currently carries its result in local state. After automatic renewal or on another device, the overview can show just the generation number despite the current Fleet snapshot carrying the reason.

Show **Not verified** and a plain-language reason next to that generation, even on a narrow phone. For example, if there was nothing fair to ask, explain that the card held nothing fair to ask about. Keep the reason readable without hovering. Allow it to wrap. Keep due times, hold notices and the renewal control accessible.

## Evidence and transitions

Use the selected session's current generation and the existing `sessionNotVerifiedOf` reader. Translate the reason using the same wording as the manual outcome. Use the existing unknown explanation for an empty or unfamiliar reason. Never echo an unknown server value.

- Where the manual outcome already shows the same reason, show it once. Preserve pending and failed request outcomes. A stopped generation remains stopped.
- Replace or clear the current explanation as soon as the snapshot changes. A change of generation or session must not inherit the prior explanation.
- If the mark is absent, make no claim of verification from that absence. A recorded manual outcome retains its own meaning.
- Opening the overview does not request renewal. No new polling, storage, server fields, authority changes, action eligibility changes or edits to Settings.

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
| TBD-session-verification | A running session has a current not-verified mark | The operator opens its overview after automatic renewal, reload or on a second device | The generation shows the reason once without hover or a new request, an unfamiliar reason has safe wording, and clearing the mark or changing sessions removes stale information without asserting success |

## Verification

Use synthetic Fleet frames in both skins at 390, 1440 and 2560 pixels. Include keyboard and touch access, the manual result, no mark, cleared mark, unknown reason, stopped generation, due time and session switch. Check wrapping, absence of horizontal overflow and absence of renewal submissions. Show real browser renders before implementation merge.
