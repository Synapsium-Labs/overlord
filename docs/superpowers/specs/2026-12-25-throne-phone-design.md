# Mobile Throne Room

[Operator issue #5758](https://github.com/Synapsium-Labs/overlord/issues/5758) · [Vision #50](https://github.com/Synapsium-Labs/overlord-vision/pull/50)

## In short

Show Timeline and Waiting on you in a compact mobile header and open their list in one tap. Keep the character, authority, reports, Pause and Settings accessible. Preserve warnings and required confirmations. Keep one scrollable reading pane above a compact composer, using the visible viewport and safe area. Preserve drafts and reading positions. Make previous and next decisions reachable without reopening the drawer. Keep both skins legible at short heights with touch targets and no horizontal scroll.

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
| OVD-S155 | an operator with drafts in both conversations | the operator moves between Timeline and Waiting on you | the rail and conversation switch together and restore drafts and reading positions without sending |
| OVD-S156 | recorded activity and conversation history | the operator inspects evidence and returns to live | events preserve source and time, older activity is available on demand and unavailable data is distinguished from an empty history |
| OVD-S157 | all five fleet waiting categories and verified Overlord escalations | the operator opens Waiting on you | the fleet count matches the bell and report on complete data, missing sources are identified, verified flags stay separate and each row opens its own authorised control |
| OVD-S158 | a selected decision with a current source identity | the operator asks for help or previews a decision | private payloads stay out of prompts, changed questions cannot inherit drafts, effective authority is explained and neither free text nor a preview executes a decision |
| OVD-S159 | a preview bound to a request and revision | the operator confirms and the request is checked again | only a current authorised action can apply and changed, failed or accepted requests never claim completion without proof |
| OVD-S160 | either skin on phone, desktop or widescreen | the operator browses activity and opens the keyboard | phones expose both modes directly and a one-tap list, preserve warnings and keep the composer above the keyboard, with the desktop rail and widescreen context unchanged |

## Where things stand

### Agreed

Modify OTRM-1 in place. Preserve desktop and widescreen behaviour, privacy, confirmation and live counts.

### Waiting on you

No unresolved layout decision.

### Later

Renewal diagnostics remain separate.
