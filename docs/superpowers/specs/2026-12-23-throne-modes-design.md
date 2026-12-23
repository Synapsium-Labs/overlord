# Throne Room conversations and guided decisions

[Timeline #5661](https://github.com/Synapsium-Labs/overlord/issues/5661) and [Waiting on you #5665](https://github.com/Synapsium-Labs/overlord/issues/5665)

## In short

[Vision #44](https://github.com/Synapsium-Labs/overlord-vision/pull/44) covers both skins. On the Throne Room screen, Timeline and Waiting on you switch both the navigation and the conversation. Timeline pairs general Overlord chat with recorded activity across programmes, including autonomous work, decisions, outcomes and warnings. Show the actor, time, reason, programme and evidence where recorded. Distinguish missing history from inactivity, fold routine actions, and let the operator browse older events and return to live activity. Waiting on you counts only verified open escalations from the Overlord. Resume one decision at a time with evidence, trade-offs, a recommendation and contextual follow-ups. Allow deferral, pausing and a return to general chat. Keep the full fleet Waiting list accessible. Preserve separate drafts and reading positions without sending anything on navigation. Preview the exact target and action and require explicit confirmation. Recheck freshness and authority through existing controls. Distinguish acceptance, completion, failure and prior resolution. Fall back to the existing item screen for unsupported actions. Respect privacy, step-up and audit rules. Both skins use a dedicated sidebar on desktop and an Activity drawer on phones.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: throne-modes

capability: throne-modes
title: Throne Room conversations and guided decisions
id prefix: OTRM
workspaces: pwa, server
purpose: Connect recorded Overlord work and confirmed operator decisions to one conversation workspace.
manual: none - No installation or configuration change.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-switch | an operator with drafts in both conversations | the operator moves between Timeline and Waiting on you | the rail and conversation switch together and restore drafts and reading positions without sending |
| TBD-activity | recorded activity and conversation history | the operator inspects evidence and returns to live | events preserve source and time, older activity is available on demand and unavailable data is distinguished from an empty history |
| TBD-queue | a mixture of waiting items and open Overlord escalations | the operator opens Waiting on you | only verified open escalations are counted and the operator can defer, resume and reach the complete Waiting view |
| TBD-review | a selected escalation | the operator asks for help or previews a decision | context and evidence stay attached to the request and neither free text nor a preview executes a decision |
| TBD-confirm | a preview bound to a request and revision | the operator confirms and the request is checked again | only a current authorised action can apply and changed, failed or accepted requests never claim completion without proof |
| TBD-fit | either skin on phone, desktop or widescreen | the operator opens Activity and uses keyboard or touch | the phone drawer or desktop rail keeps both modes reachable without covering the composer or changing Fleet elsewhere |

## Where things stand

### Agreed

Use the existing chat history and masked records. The request group alone includes declines and unverified work. Require an explicit Overlord escalation tied to the current request. Read provenance from the server when the console cannot establish it. Use existing action routes and the exact request revision. Preserve off-record choices, consent, holds and access controls. Never expose unmasked text or send an answer as a side effect of navigation.

### Waiting on you

No additional scope decision is pending.

### Later

Fleet-wide rich reference styling and general chat attachments remain separate.
