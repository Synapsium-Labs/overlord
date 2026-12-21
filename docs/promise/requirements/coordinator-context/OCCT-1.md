---
format: promise-requirement@0.1.0
id: OCCT-1
capability: coordinator-context
status: live
---
### Requirement: OCCT-1 - Keep coordinator conversations in the owning programme

The console SHALL use verified ownership for coordinator navigation, preserve worker destinations and keep drafts and focus through handover.

code: `pwa/src/screens/SessionScreen.tsx#SessionScreen`

#### Scenario: OVD-S67 - An older unrelated claim and duplicate names
- WHEN Open the current coordinator
- THEN Header and overview identify the programme by binding and the correct parent by membership

#### Scenario: OVD-S68 - Measured pending work in two programmes
- WHEN Open the waiting action
- THEN Only this programme’s requests open

#### Scenario: OVD-S69 - Uncertain or conflicting evidence
- WHEN Inspect coordinator navigation
- THEN No unverified destination or false all-clear appears

#### Scenario: OVD-S70 - A coordinator with unsent text
- WHEN A new binding is confirmed
- THEN Explain the change without moving the session, focus or draft

#### Scenario: OVD-S71 - An ordinary worker
- WHEN Open its conversation
- THEN Preserve the existing bound programme

#### Scenario: OVD-S72 - A long title in either skin
- WHEN Navigate by keyboard and return on phone or desktop
- THEN Names, controls and focus remain usable without horizontal overflow
