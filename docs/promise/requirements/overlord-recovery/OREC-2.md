---
format: promise-requirement@0.1.0
id: OREC-2
capability: overlord-recovery
status: live
---
### Requirement: OREC-2 - Explain the current verification mark on the session overview

The overview SHALL show the current generation's unverified reason once without a local renewal request or hover, use safe wording for unfamiliar reasons, and remove stale reasons when the mark clears or the operator selects another session. It SHALL preserve stopped and manual outcomes and never infer successful verification from an absent mark.

code: `pwa/src/session/sessionHeaderView.ts#sessionHeaderView`

#### Scenario: OVD-S235 - A running session has a current not-verified mark
- WHEN The operator opens its overview after automatic renewal, reload or on a second device
- THEN The generation shows the reason once without hover or a new request, an unfamiliar reason has safe wording, and clearing the mark or changing sessions removes stale information without asserting success
