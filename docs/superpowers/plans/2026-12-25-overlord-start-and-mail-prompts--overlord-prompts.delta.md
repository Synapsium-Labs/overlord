```promise-delta
item: none
cause: delivery
summary: Tell the Overlord to load its own skill at a start and to take new mail from its inbox door, and leave every other session's text as it is.

capability: overlord-instructions
title: The Overlord is told only what it can do
id prefix: OVIN
workspaces: server
purpose: Give the Overlord a start line and a mail notice that name only the skills and tools its launch provides.
out of scope:
 - The Overlord's skill, inbox, card and launch profile, the mail lane's choices, and every other session's text.
manual: none - No screen or operator act changes.
### Requirements to add
- TBD-overlord-texts - Give the Overlord a start line and a mail notice of its own
  Body: A session started with the Overlord's launch profile SHALL be told at its start to load the Overlord's own skill, the live Overlord's notice of plain mail SHALL name its inbox door and no command, every other session SHALL read the start line and the notice it reads today, and the mail lane SHALL send a parked notice that is the session's current one, and SHALL leave a parked older notice untouched and its mail held until the box changes.
  code: `ccd/session-hook.sh#_hook_role_card`, `server/src/coord/envelope.ts#mailNudgeOf`
  Scenario: TBD-overlord-start - A session started with the Overlord's launch profile, and others with another profile, a look-alike word or none
    - WHEN Each starts, resumes, forks or compacts
    - THEN The Overlord's line names its own skill and never the coordinator's, and every other session reads the text it reads today
  Scenario: TBD-overlord-mail - A live Overlord, a pending one, a coordinator and a worker, each with plain mail due
    - WHEN The mail lane types its notices
    - THEN The live Overlord's notice names its inbox and no command, and every other session gets the general notice
  Scenario: TBD-overlord-parked - The Overlord's own notice stands unsent in its box
    - WHEN The mail lane comes to the same mail again
    - THEN The lane knows the notice as its own, sends it once, and does not hold the mail as someone's draft
  Scenario: TBD-overlord-old-notice - An older general notice stands unsent in the box, and the session's current notice is the Overlord's
    - WHEN The mail lane comes to the same mail again, after an update or a change of role
    - THEN The old line stays as it is, with no Enter, no clearing and no typing, the mail stays held until the box changes, and the current notice is then typed once
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - No screen or operator act changes.
```
