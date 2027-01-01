# Explain why the Overlord is limited to Chat

[Issue #5931](https://github.com/Synapsium-Labs/overlord/issues/5931) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Delivery plan](../plans/2026-12-31-recovery-evidence.md) · PD-EXPERIENCE-CONTROL

## What the operator sees

Keep the current authority, what limits it and the next available action together. A limit can apply even when the server could not measure the cause. Explain the missing information wherever that restriction already appears. Never claim a check ran or an account crossed a threshold without a measured result.

| Evidence from the current authority response | Explanation |
| --- | --- |
| Account load is unmeasured and limits authority | Account load is unavailable. The limit still applies. |
| Account load is measured above the threshold | Retain the explanation of the 95% limit. |
| The generation reading is unavailable and limits authority | Renewal status is unavailable. The limit still applies. |
| The generation condition is measured and applies | Use the current session's evidence for a stopped, ongoing or unverified renewal. Without specific evidence, keep the explanation general. |
| Authority itself is unavailable | Retain the unavailable state. A cached generation cannot establish authority. |

Use the binding's reading in Settings, the session's renewal result, Authority details and Waiting on you. Use neutral condition names in the Authority table so a lifted condition never reads as an active failure. Keep the effect and reading visible. Preserve the original decision link. When further evidence is missing, do not guess whether a rehearsal failed or a live check is owed. Specific explanations for those cases follow separately once Fleet supplies the reason.

The stopped phase establishes that renewal stopped for the displayed generation. It cannot establish that a particular notice explains the stop. An open notice can describe an earlier generation. Keep the generation number and stopped status together. Give the same evidence in the tooltip and spoken description. Do not direct someone to an unverified notice or imply a decision is due. This needs no inbox lookup.

When the current stopped generation reports a recognised step, show the step in the row even on first load with no local request. Say it once if a matching outcome already names it. Without a step, leave the cause unspecified. Ignore unknown steps and steps on other phases. Preserve the pending outcome and any hold-off. A step alone cannot establish whether live verification is still owed.

## Which action is useful now

Show a pending request before shadow-mode advice or a recommendation to renew. Retain the separate warning for two failed checks even alongside a pending request. A completed request does not clear that safeguard. In shadow, explain that recording a request starts no renewal. Preserve Off with no restrictions. Preserve the current outcome, session identity, stale-response handling and eligibility of every action.

This slice only explains evidence already in the console. It adds no polling, server fields, permissions, automatic retries or changes to renewal or the authority calculation. An unavailable reading alone cannot establish a failure or a recovery.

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
| TBD-recovery-reading | A load or generation restriction applies | The operator views the restriction in Settings, Authority details, a session result or a decision | Unavailable readings identify what could not be measured, a stopped generation makes no claim about an unverified notice, measured readings retain their explanation and lifted rows never claim an active failure |
| TBD-recovery-priority | A renewal request is pending and a separate safeguard applies | The session shows a stopped renewal or shadow mode, or an older authority response arrives | The pending state stays first, the safeguard remains visible and no extra request is sent |

## Verification

Exercise both skins at 390, 1440 and 2560 pixels. Verify readable wrapping, keyboard access, phone touch targets and one announcement per change. Include a verified session with an unavailable reading, a missing authority response, a lifted condition, Off, shadow without a request, the two-failure safeguard alone and combined restrictions. Check network request counts against the unchanged console. Use disposable fixtures without requesting a real renewal.
