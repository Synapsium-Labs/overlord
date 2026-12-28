# Keep coordinator conversations in the owning programme

[Issue #5391](https://github.com/Synapsium-Labs/overlord/issues/5391) · [Delivery plan](../plans/2026-12-21-coordinator-context.md)

## In short

Follow [Vision #27](https://github.com/Synapsium-Labs/overlord-vision/pull/27). Preserve the existing session header, overview and composer. On desktop, place a compact project and programme breadcrumb beside the conversation identity. On phones give the programme and pending action priority. Use the existing skin typography, quiet project text, a distinct programme link and one aligned count with a scoped waiting destination. Retain full accessible names, focus rings, normal links and touch targets.

## Evidence and continuity

Resolve a unique current programme binding by session ID and project membership by programme slug from answered data. Never infer ownership from repository, title or first claim. Keep the existing bound worker path. Withhold uncertain links on stale, missing, disconnected or conflicting data. Show no invented zero. Keep the overview consistent with the header. Do not change alerts, authority, history or document access.

On confirmed replacement, explain the handover in the original conversation. Do not treat a failed read as replacement. Keep text, attachments, scroll position and focus, never follow automatically or forward a draft. Add no polling or network fan-out.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: coordinator-context

capability: coordinator-context
title: Keep coordinator conversations in the owning programme
id prefix: OCCT
workspaces: pwa
purpose: Navigate from a coordinator conversation to its verified programme and waiting requests without losing the conversation.
manual: none - No new installation steps or external configuration.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-owner | An older unrelated claim and duplicate names | Open the current coordinator | Header and overview identify the programme by binding and the correct parent by membership |
| TBD-waiting | Measured pending work in two programmes | Open the waiting action | Only this programme’s requests open |
| TBD-unknown | Uncertain or conflicting evidence | Inspect coordinator navigation | No unverified destination or false all-clear appears |
| TBD-handover | A coordinator with unsent text | A new binding is confirmed | Explain the change without moving the session, focus or draft |
| TBD-worker | An ordinary worker | Open its conversation | Preserve the existing bound programme |
| TBD-layout | A long title in either skin | Navigate by keyboard and return on phone or desktop | Names, controls and focus remain usable without horizontal overflow |

## Where things stand

### Agreed

Navigate from a coordinator conversation to its verified programme and waiting requests without losing the conversation.

### Waiting on you

No further product scope decision is pending.

### Later

Keep unrelated surfaces outside this slice.
