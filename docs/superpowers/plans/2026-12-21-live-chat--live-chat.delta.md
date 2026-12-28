```promise-delta
item: none
cause: delivery
summary: Show session text promptly and group live work into one accessible audit per turn.

capability: live-chat
title: Live session chat
id prefix: OLCH
workspaces: pwa
purpose: Open session chat immediately and show text as it arrives. Keep one expandable activity line per working turn, updating in place with an ordered audit of all available actions and results. Keep replies, decisions and actionable warnings visible. Match the sidebar and session working cues to confirmed live activity and honour reduced motion.
manual: none - No new installation steps or external configuration.
### Requirements to add
- TBD-experience - Live session chat
  Body: The console SHALL present incoming session text promptly, retain authorised content on reconnect and show a single auditable disclosure per working turn with matching accessible motion in the sidebar and conversation.
  code: `pwa/src/session/ChatList.tsx#ChatList`
  Scenario: TBD-open - a cold session with a delayed backlog
    - WHEN the operator opens it
    - THEN the frame and meaningful loading state appear immediately and available text paints promptly without waiting for other panels
  Scenario: TBD-resume - an authorised conversation with visible text
    - WHEN its connection drops and resumes
    - THEN the same text stays readable with stale status and new text appears promptly without duplicate messages or extra polling
  Scenario: TBD-isolation - a previous session has rendered
    - WHEN identity, access or transcript changes
    - THEN no old text or motion leaks across the boundary and missing history remains explicit
  Scenario: TBD-turn - actions alternate with prose, time dividers and parallel calls
    - WHEN more actions arrive and a new prompt follows
    - THEN one stable collapsed line updates per working turn and replies remain readable outside it
  Scenario: TBD-audit - a turn contains actions with reversed result arrival and missing results
    - WHEN the operator expands it while new data arrives
    - THEN every available action appears once in original order with its own outcome and the disclosure stays open
  Scenario: TBD-attention - a question or failure occurs in a collapsed turn
    - WHEN the operator reads it
    - THEN the question, decision control or warning stays visible and usable
  Scenario: TBD-motion - both surfaces have current evidence of work
    - WHEN the session works then waits, disconnects, fails or completes
    - THEN matching centred indicators animate only during verified work without shifting labels or counts
  Scenario: TBD-access - reduced motion is requested on a phone or desktop
    - WHEN the operator taps or uses the keyboard to toggle activity
    - THEN a still accessible status conveys work, expanded state is exposed and the reader keeps their place
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
