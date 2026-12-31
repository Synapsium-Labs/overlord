---
format: promise-requirement@0.1.0
id: RNCK-6
capability: renewal-checks
status: live
---
### Requirement: RNCK-6 - Restart a session only between its replies

When a restart is refused because the session is busy, usually because it is in a reply, the server SHALL restart the session once, when it is next idle, and SHALL record no failure for the wait. The wait SHALL last at most 10 minutes from the first such refusal, also when the server restarts within it; when it passes, the renewal SHALL stop with the reason busy, the session SHALL be as it was, verified, not verified or failed, and the usual pause SHALL apply before another renewal. The first prompt after a restart SHALL be sent once, after any reply has ended. A turn marker that is absent or cannot be read, and any refusal that lasts, SHALL NOT be waited for.

code: `server/src/continuity/ccdSessionHost.ts#ccdSessionHost`

#### Scenario: OVD-S263 - A session is in the middle of a reply
- WHEN Its restart is due
- THEN The restart happens after the reply ends, and no failure is recorded

#### Scenario: OVD-S264 - A session stays busy for 10 minutes after its restart was first refused
- WHEN The limit passes
- THEN The renewal stops with the reason busy, the session is unchanged and its held messages are delivered

#### Scenario: OVD-S265 - A session has just been restarted and is still replying
- WHEN Its first prompt is due
- THEN The prompt is sent after that reply ends
