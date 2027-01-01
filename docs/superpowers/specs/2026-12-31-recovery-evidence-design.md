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

## Isolation after a renewal

The [isolation explanation in Vision #56](https://github.com/Synapsium-Labs/overlord-vision/blob/e4e447b/docs/superpowers/plans/2026-12-26-isolation-evidence.md) covers the operator view of [#5841](https://github.com/Synapsium-Labs/overlord/issues/5841). A successful renewal says nothing about isolation. In Authority, label both the condition and any binding **Server and Fleet isolation**. Use each row's own reading. Keep the actual effective level and all independent restrictions visible.

| Current reading | Explanation |
| --- | --- |
| Unmeasured | The server could not verify isolation. Show the reported limit. Explain that the cause is unavailable here and suggest checking Authority again after Fleet verifies isolation. |
| Standing | The isolation check found shared access. Show the limit and suggest reviewing service accounts and access to server storage. The precise cause is unavailable here. |
| Lifted | The isolation check passed. Show that this condition no longer limits authority. Do not suggest that Full is available, the hosts are separate or a witness has verified the change. |
| Missing or unfamiliar | Identify unavailable evidence. Never infer a pass or shared access from the condition name, a working connection or an unrelated warning. |

For a stale response, mark retained levels and condition readings as last known with the existing read time. Do not describe a previous pass as current. Replace the old explanation when a new reading arrives. Never present a potential limit as the effective level. In particular, a ceiling of Advise can coexist with Chat in effect.

Use the existing operator response only. Show no identifiers, paths or raw diagnostics. Keep the current checks, controls, capabilities, witness and signing policies unchanged. A new trust source or host change remains outside this work.

## Which action is useful now

Show a pending request before shadow-mode advice or a recommendation to renew. Retain the separate warning for two failed checks even alongside a pending request. A completed request does not clear that safeguard. In shadow, explain that recording a request starts no renewal. Preserve Off with no restrictions. Preserve the current outcome, session identity, stale-response handling and eligibility of every action.

For a stopped renewal with a current Live reading and no pending request or hold, explain the chance to recover in place before offering another renewal. For example, “If this conversation is still running, Overlord may be able to verify it when it reads the handover card again. Renew requests a fresh conversation. Existing safeguards stay in place.” A fresh read can still leave too little evidence to check. A verified conversation does not prove a restart took place or that other restrictions lifted. Never ask the operator to supply answers or create notes to pass verification.

When the mode is missing, say the console cannot confirm whether a live check can run. A stopped phase alone cannot identify an open check, a missing card, a failed launch or a particular item. Keep a known stop reason visible. Do not suggest waiting for the current conversation when the server says it cannot run. An ongoing request, disabled action or known hold keeps its own explanation first.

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
| TBD-recovery-reading | The console has a load, generation or isolation reading | The operator inspects recovery or authority as readings change, fail or become stale | Missing evidence stays unknown, a stopped generation makes no claim about an unverified notice, measured readings retain their explanation, lifted conditions never claim an active failure and retained readings are identified as last known |
| TBD-recovery-priority | A stopped generation with or without a pending request and a separate safeguard | Live, Shadow, an unknown mode or an older authority response appears | The pending state stays first, a free Live session explains possible verification in place, unknown mode makes no promise, the safeguard remains visible and no extra request is sent |

## Verification

Exercise both skins at 390, 1440 and 2560 pixels. Verify readable wrapping, keyboard access, phone touch targets and one announcement per change. Include a verified session with an unavailable reading, a missing authority response, a lifted condition, Off, shadow without a request, the two-failure safeguard alone and combined restrictions. Check network request counts against the unchanged console. Use disposable fixtures without requesting a real renewal.
