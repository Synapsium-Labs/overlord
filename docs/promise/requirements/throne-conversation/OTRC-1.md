---
format: promise-requirement@0.1.0
id: OTRC-1
capability: throne-conversation
status: live
---
### Requirement: OTRC-1 - A conversation-first Throne Room

The console SHALL keep the main conversation readable and its controls accessible in both skins on phones and desktops.

code: `pwa/src/overlord/OverlordPlace.tsx#OverlordPlace`

#### Scenario: OVD-S109 - a healthy Overlord
- WHEN the operator opens the Throne Room
- THEN the compact header identifies the character and shows readiness once with Pause and Settings accessible

#### Scenario: OVD-S110 - a 360 or 390 pixel phone
- WHEN the operator writes a message
- THEN the field occupies its own line above privacy and send controls and the latest message clears the composer

#### Scenario: OVD-S111 - a wide desktop in either skin
- WHEN the operator reads the thread
- THEN the conversation and composer share a bounded column alongside reports and message details remain accessible
