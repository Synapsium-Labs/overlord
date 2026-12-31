# Keep Throne Room chat visible as live updates connect

[Issue #5940](https://github.com/Synapsium-Labs/overlord/issues/5940) · [Plan](../plans/2026-12-29-stable-throne-chat.md) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · PD-EXPERIENCE-QUIET

## What the operator sees

An operator opens the Throne Room, reads a reply and starts a private draft. When the console learns which session supplies live updates, the reply can disappear while the page reads the same history again. The current chat component is replaced as the session connects.

Show recorded history as soon as it arrives. Keep the conversation visible while its live updates connect. Preserve formatted replies, warnings, receipts, older pages, reading position, composer focus, draft text and the off-the-record choice. A pending send stays with its original conversation and send key. Connecting or navigating never resends it.

## Which conversation is current

Compare the session ID and term in the designated chat thread with the bound session ID and current term in the designation response. Only combine live events and recorded history when both match.

- If history arrives first, keep it readable while waiting for the designation. If the designation arrives first, let the initial history read finish. A matching connection alone never starts a second history read.
- A missing, stale or failed designation read cannot confirm a replacement or retirement. Preserve the last readable conversation and the existing warning. Do not attach an unverified stream.
- On confirmed retirement, replacement or a new term for the same session, detach the previous stream and isolate its state. Check late history pages, live events and send results before applying them. An earlier response cannot overwrite a newer confirmed conversation, clear its draft or add a receipt to it.

Keep normal refreshes on activity, send and reconnect. Reuse the existing stream and reads. Add no polling or storage. Recovering a draft after a real rebind is separate work. Never forward it to the new conversation. This change leaves renewal, authority, decision handling and server settings untouched.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: throne-modes
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-stable-throne-chat | The operator opens a Throne Room conversation | History and designation arrive in either order and live updates connect | The conversation reads initial history once, keeps visible replies, warnings, receipts, position and private drafts in place for the same session and term, and isolates old replies and pending sends on retirement, replacement or a term change |

## Verification

Use controlled responses in both skins at 390, 1440 and 2560 pixels. In a quiet thread, hold the designation until a formatted reply is visible, then release it. Observe the reply through the transition so even a brief removal fails. Count requests before any new activity. Reverse the order and check an unbound start. Preserve strict checks for warnings, formatted answers and blocked remote images.

Read an older page, scroll back and enter an off-the-record draft before the matching connection. Check focus and position. Exercise a pending send and a reconnect. Then delay an older page and a send result until after a different session, a new term for the same session or retirement is confirmed. Verify no stale content, receipts or automatic sends reach the replacement. Confirm genuine new activity still refreshes the conversation.
