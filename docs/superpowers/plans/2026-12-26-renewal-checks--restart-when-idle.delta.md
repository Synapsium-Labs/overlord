```promise-delta
item: none
cause: delivery
summary: A restart refused because the session is busy, usually in a reply, waits until it is next idle, for at most 10 minutes, and nothing is lost.

capability: renewal-checks
### Requirements to add
- TBD-restart-between-replies - Restart a session only between its replies
  Body: When a restart is refused because the session is busy, usually because it is in a reply, the server SHALL restart the session once, when it is next idle, and SHALL record no failure for the wait. The wait SHALL last at most 10 minutes from the first such refusal, also when the server restarts within it; when it passes, the renewal SHALL stop with the reason busy, the session SHALL be as it was, verified, not verified or failed, and the usual pause SHALL apply before another renewal. The first prompt after a restart SHALL be sent once, after any reply has ended. A turn marker that is absent or cannot be read, and any refusal that lasts, SHALL NOT be waited for.
  code: `server/src/continuity/ccdSessionHost.ts#ccdSessionHost`
  Scenario: TBD-busy-restart-waits - A session is in the middle of a reply
    - WHEN Its restart is due
    - THEN The restart happens after the reply ends, and no failure is recorded
  Scenario: TBD-busy-limit - A session stays busy for 10 minutes after its restart was first refused
    - WHEN The limit passes
    - THEN The renewal stops with the reason busy, the session is unchanged and its held messages are delivered
  Scenario: TBD-first-prompt-idle - A session has just been restarted and is still replying
    - WHEN Its first prompt is due
    - THEN The prompt is sent after that reply ends
- TBD-renewal-loses-nothing - Lose nothing when a session is renewed
  Body: A renewal that completes, and one that stops, SHALL leave in place the session's open run and its worker, its notes, its open items and its earlier conversation, which SHALL stay readable, and SHALL deliver each message held for the session once.
  code: `server/src/continuity/renewalActs.ts#runRenewalActs`
  Scenario: TBD-nothing-lost - A session has held messages, an open run, notes and an earlier conversation
    - WHEN It is renewed, or its renewal stops
    - THEN All of them are still there, and the held messages are delivered once
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Turning renewal on stays the existing act of the operator, after release.
```
