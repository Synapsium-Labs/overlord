# A conversation-first Throne Room

[Issue #5619](https://github.com/Synapsium-Labs/overlord/issues/5619) · [Delivery plan](../plans/2026-12-22-throne-conversation.md)

## In short

[Vision #38](https://github.com/Synapsium-Labs/overlord-vision/pull/38) covers both skins. Make the Throne Room conversation the primary workspace in both skins. Replace repeated healthy status text with a compact character header. Keep Pause, settings, questions, permissions and actionable warnings reachable. Give the latest reply breathing room above a full-width message field with a distinct privacy and send row on phones. Group delivery details with their message and preserve off-record, truncation, provenance and failure indicators. Put reports behind a labelled control on small screens and in a quiet side column on wide screens. Preserve drafts, history, receipts and existing live data without new polling. Keep the character and honour reduced motion. Use only confirmed activity.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: throne-conversation

capability: throne-conversation
title: A conversation-first Throne Room
id prefix: OTRC
workspaces: pwa
purpose: Make the Throne Room conversation the primary workspace in both skins. Replace repeated healthy status text with a compact character header. Keep Pause, settings, questions, permissions and actionable warnings reachable. Give the latest reply breathing room above a full-width message field with a distinct privacy and send row on phones. Group delivery details with their message and preserve off-record, truncation, provenance and failure indicators. Put reports behind a labelled control on small screens and in a quiet side column on wide screens. Preserve drafts, history, receipts and existing live data without new polling.
manual: none - No installation or settings change.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-header | a healthy Overlord | the operator opens the Throne Room | the compact header identifies the character and shows readiness once with Pause and Settings accessible |
| TBD-phone | a 360 or 390 pixel phone | the operator writes a message | the field occupies its own line above privacy and send controls and the latest message clears the composer |
| TBD-desk | a wide desktop in either skin | the operator reads the thread | the conversation and composer share a bounded column alongside reports and message details remain accessible |

## Where things stand

### Agreed

Make the Throne Room conversation the primary workspace in both skins. Replace repeated healthy status text with a compact character header. Keep Pause, settings, questions, permissions and actionable warnings reachable. Give the latest reply breathing room above a full-width message field with a distinct privacy and send row on phones. Group delivery details with their message and preserve off-record, truncation, provenance and failure indicators. Put reports behind a labelled control on small screens and in a quiet side column on wide screens. Preserve drafts, history, receipts and existing live data without new polling.

### Waiting on you

No further scope decision is pending.

### Later

Changing server, permissions and receipt behaviour is outside this slice.
