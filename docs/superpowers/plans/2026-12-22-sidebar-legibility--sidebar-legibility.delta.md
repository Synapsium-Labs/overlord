```promise-delta
item: none
cause: delivery
summary: More room for project names.

capability: sidebar-legibility
title: More room for project names
id prefix: OSLG
workspaces: pwa
purpose: Keep the existing responsive project sidebar width in both desktop skins. Give names more room by aligning the start of project and programme text, using compact readable type and a very thin scrollbar with minimal surrounding space. Preserve the hierarchy, centred controls, counters, hover and keyboard actions, system accessibility settings and the phone layout.
manual: none - No installation or settings change.
### Requirements to add
- TBD-style - More room for project names
  Body: The console SHALL provide legible project names and thin scrolling without widening the desktop sidebar or shrinking phone controls.
  code: `pwa/src/ledgers/ProjectTreePanel.tsx#ProjectTreePanel`
  Scenario: TBD-scroll - a desktop with many projects
    - WHEN the operator scrolls
    - THEN the desktop tree scrolls with a thin scrollbar and no extra reserved gutter
  Scenario: TBD-label - a programme with a long name
    - WHEN the operator reads the sidebar with a mouse
    - THEN compact text starts within 44 CSS pixels of the pane edge while controls and project hierarchy remain legible
  Scenario: TBD-phone - a phone
    - WHEN the operator opens projects
    - THEN the existing mobile typography and touch controls remain in place
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
