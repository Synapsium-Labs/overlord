```promise-delta
item: none
cause: delivery
summary: A conversation-first Throne Room.

capability: throne-conversation
title: A conversation-first Throne Room
id prefix: OTRC
workspaces: pwa
purpose: Make the Throne Room conversation the primary workspace in both skins. Replace repeated healthy status text with a compact character header. Keep Pause, settings, questions, permissions and actionable warnings reachable. Give the latest reply breathing room above a full-width message field with a distinct privacy and send row on phones. Group delivery details with their message and preserve off-record, truncation, provenance and failure indicators. Put reports behind a labelled control on small screens and in a quiet side column on wide screens. Preserve drafts, history, receipts and existing live data without new polling.
manual: none - No installation or settings change.
### Requirements to add
- TBD-chat - A conversation-first Throne Room
  Body: The console SHALL keep the main conversation readable and its controls accessible in both skins on phones and desktops.
  code: `pwa/src/overlord/OverlordPlace.tsx#OverlordPlace`
  Scenario: TBD-header - a healthy Overlord
    - WHEN the operator opens the Throne Room
    - THEN the compact header identifies the character and shows readiness once with Pause and Settings accessible
  Scenario: TBD-phone - a 360 or 390 pixel phone
    - WHEN the operator writes a message
    - THEN the field occupies its own line above privacy and send controls and the latest message clears the composer
  Scenario: TBD-desk - a wide desktop in either skin
    - WHEN the operator reads the thread
    - THEN the conversation and composer share a bounded column alongside reports and message details remain accessible
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
