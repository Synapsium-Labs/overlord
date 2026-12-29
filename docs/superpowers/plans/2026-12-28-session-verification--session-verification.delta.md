```promise-delta
item: none
cause: delivery
summary: A session overview explains an unverified renewal even when the operator opens it on another device.

capability: overlord-recovery
### Requirements to add
- TBD-session-mark - Explain the current verification mark on the session overview
  Body: The overview SHALL show the current generation's unverified reason once without a local renewal request or hover, use safe wording for unfamiliar reasons, and remove stale reasons when the mark clears or the operator selects another session. It SHALL preserve stopped and manual outcomes and never infer successful verification from an absent mark.
  code: `pwa/src/session/sessionHeaderView.ts#sessionHeaderView`
  Scenario: TBD-session-verification - A running session has a current not-verified mark
    - WHEN The operator opens its overview after automatic renewal, reload or on a second device
    - THEN The generation shows the reason once without hover or a new request, an unfamiliar reason has safe wording, and clearing the mark or changing sessions removes stale information without asserting success
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The overview explains the existing state without changing the renewal procedure.
```
