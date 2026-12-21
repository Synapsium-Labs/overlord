```promise-delta
item: none
cause: delivery
summary: Navigate from a coordinator conversation to its verified programme and waiting requests without losing the conversation.

capability: coordinator-context
title: Keep coordinator conversations in the owning programme
id prefix: OCCT
workspaces: pwa
purpose: Navigate from a coordinator conversation to its verified programme and waiting requests without losing the conversation.
manual: none - No new installation steps or external configuration.
### Requirements to add
- TBD-experience - Keep coordinator conversations in the owning programme
  Body: The console SHALL use verified ownership for coordinator navigation, preserve worker destinations and keep drafts and focus through handover.
  code: `pwa/src/screens/SessionScreen.tsx#SessionScreen`
  Scenario: TBD-owner - An older unrelated claim and duplicate names
    - WHEN Open the current coordinator
    - THEN Header and overview identify the programme by binding and the correct parent by membership
  Scenario: TBD-waiting - Measured pending work in two programmes
    - WHEN Open the waiting action
    - THEN Only this programme’s requests open
  Scenario: TBD-unknown - Uncertain or conflicting evidence
    - WHEN Inspect coordinator navigation
    - THEN No unverified destination or false all-clear appears
  Scenario: TBD-handover - A coordinator with unsent text
    - WHEN A new binding is confirmed
    - THEN Explain the change without moving the session, focus or draft
  Scenario: TBD-worker - An ordinary worker
    - WHEN Open its conversation
    - THEN Preserve the existing bound programme
  Scenario: TBD-layout - A long title in either skin
    - WHEN Navigate by keyboard and return on phone or desktop
    - THEN Names, controls and focus remain usable without horizontal overflow
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
