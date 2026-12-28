---
format: promise-requirement@0.1.0
id: OMGS-1
capability: mobile-settings
status: live
---
### Requirement: OMGS-1 - Mobile Settings access

The console SHALL keep Settings visible and accessible from mobile screens in both skins while preserving navigation and session drafts.

code: `pwa/src/app.tsx#App`

#### Scenario: OVD-S146 - a phone in either skin
- WHEN the operator visits a signed-in screen
- THEN a visible top-right Settings gear opens the index with a tap target of at least 44 CSS pixels square

#### Scenario: OVD-S147 - an open session with a draft
- WHEN Settings opens and the operator goes Back
- THEN the session and draft return without a second navigation row taking composer space

#### Scenario: OVD-S148 - a narrow phone or desktop
- WHEN navigation is displayed
- THEN controls stay reachable without horizontal page overflow or duplicate global Settings links
