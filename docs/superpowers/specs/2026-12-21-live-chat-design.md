# Live session chat

[Issue #5535](https://github.com/Synapsium-Labs/overlord/issues/5535) · [Delivery plan](../plans/2026-12-21-live-chat.md)

## In short

[Approved Vision](https://github.com/Synapsium-Labs/overlord-vision/pull/28) covers both skins. Replace consecutive tool stretches with a single disclosure anchored at the first action of each working turn. Keep direct conversation, decisions, errors and missing history legible. Update the active label in place and settle to a compact count. Keep open state through results and avoid stealing scroll. Use a matching small motion cue in the sidebar. A connection heartbeat or unread count alone cannot establish work. Preserve existing privacy and permission boundaries.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: live-chat

capability: live-chat
title: Live session chat
id prefix: OLCH
workspaces: pwa
purpose: Open session chat immediately and show text as it arrives. Keep one expandable activity line per working turn, updating in place with an ordered audit of all available actions and results. Keep replies, decisions and actionable warnings visible. Match the sidebar and session working cues to confirmed live activity and honour reduced motion.
manual: none - No new installation steps or external configuration.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-open | a cold session with a delayed backlog | the operator opens it | the frame and meaningful loading state appear immediately and available text paints promptly without waiting for other panels |
| TBD-resume | an authorised conversation with visible text | its connection drops and resumes | the same text stays readable with stale status and new text appears promptly without duplicate messages or extra polling |
| TBD-isolation | a previous session has rendered | identity, access or transcript changes | no old text or motion leaks across the boundary and missing history remains explicit |
| TBD-turn | actions alternate with prose, time dividers and parallel calls | more actions arrive and a new prompt follows | one stable collapsed line updates per working turn and replies remain readable outside it |
| TBD-audit | a turn contains actions with reversed result arrival and missing results | the operator expands it while new data arrives | every available action appears once in original order with its own outcome and the disclosure stays open |
| TBD-attention | a question or failure occurs in a collapsed turn | the operator reads it | the question, decision control or warning stays visible and usable |
| TBD-motion | both surfaces have current evidence of work | the session works then waits, disconnects, fails or completes | matching centred indicators animate only during verified work without shifting labels or counts |
| TBD-access | reduced motion is requested on a phone or desktop | the operator taps or uses the keyboard to toggle activity | a still accessible status conveys work, expanded state is exposed and the reader keeps their place |

## Where things stand

### Agreed

Open session chat immediately and show text as it arrives. Keep one expandable activity line per working turn, updating in place with an ordered audit of all available actions and results. Keep replies, decisions and actionable warnings visible. Match the sidebar and session working cues to confirmed live activity and honour reduced motion.

### Waiting on you

No further product scope decision is pending.

### Later

Keep unrelated surfaces outside this slice.
