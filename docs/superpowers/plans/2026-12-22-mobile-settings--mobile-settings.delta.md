```promise-delta
item: none
cause: delivery
summary: Mobile Settings access.

capability: mobile-settings
title: Mobile Settings access
id prefix: OMGS
workspaces: pwa
purpose: Keep one Settings gear visible at the top right of every signed-in mobile console screen in both skins, including open sessions. Preserve Back, unsent drafts, existing access controls and composer space. Reuse the current header row and Settings command with an accessible name and a tap target at least 44 CSS pixels square. Standalone documents, authentication and modal boundaries remain unchanged.
manual: none - No installation or settings change.
### Requirements to add
- TBD-style - Mobile Settings access
  Body: The console SHALL keep Settings visible and accessible from mobile screens in both skins while preserving navigation and session drafts.
  code: `pwa/src/app.tsx#App`
  Scenario: TBD-gear - a phone in either skin
    - WHEN the operator visits a signed-in screen
    - THEN a visible top-right Settings gear opens the index with a tap target of at least 44 CSS pixels square
  Scenario: TBD-session - an open session with a draft
    - WHEN Settings opens and the operator goes Back
    - THEN the session and draft return without a second navigation row taking composer space
  Scenario: TBD-fit - a narrow phone or desktop
    - WHEN navigation is displayed
    - THEN controls stay reachable without horizontal page overflow or duplicate global Settings links
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
