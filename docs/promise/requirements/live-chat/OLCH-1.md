---
format: promise-requirement@0.1.0
id: OLCH-1
capability: live-chat
status: live
---
### Requirement: OLCH-1 - Live session chat

The console SHALL present incoming session text promptly, retain authorised content on reconnect and show a single auditable disclosure per working turn with matching accessible motion in the sidebar and conversation.

code: `pwa/src/session/ChatList.tsx#ChatList`

#### Scenario: OVD-S77 - a cold session with a delayed backlog
- WHEN the operator opens it
- THEN the frame and meaningful loading state appear immediately and available text paints promptly without waiting for other panels

#### Scenario: OVD-S78 - an authorised conversation with visible text
- WHEN its connection drops and resumes
- THEN the same text stays readable with stale status and new text appears promptly without duplicate messages or extra polling

#### Scenario: OVD-S79 - a previous session has rendered
- WHEN identity, access or transcript changes
- THEN no old text or motion leaks across the boundary and missing history remains explicit

#### Scenario: OVD-S80 - actions alternate with prose, time dividers and parallel calls
- WHEN more actions arrive and a new prompt follows
- THEN one stable collapsed line updates per working turn and replies remain readable outside it

#### Scenario: OVD-S81 - a turn contains actions with reversed result arrival and missing results
- WHEN the operator expands it while new data arrives
- THEN every available action appears once in original order with its own outcome and the disclosure stays open

#### Scenario: OVD-S82 - a question or failure occurs in a collapsed turn
- WHEN the operator reads it
- THEN the question, decision control or warning stays visible and usable

#### Scenario: OVD-S83 - both surfaces have current evidence of work
- WHEN the session works then waits, disconnects, fails or completes
- THEN matching centred indicators animate only during verified work without shifting labels or counts

#### Scenario: OVD-S84 - reduced motion is requested on a phone or desktop
- WHEN the operator taps or uses the keyboard to toggle activity
- THEN a still accessible status conveys work, expanded state is exposed and the reader keeps their place
