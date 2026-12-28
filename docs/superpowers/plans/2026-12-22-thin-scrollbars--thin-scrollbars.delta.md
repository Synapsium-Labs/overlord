```promise-delta
item: none
cause: delivery
summary: Thin native scrollbars.

capability: thin-scrollbars
title: Thin native scrollbars
id prefix: OTSC
workspaces: pwa, desktop
purpose: Make visible scrollbars thin throughout Overlord, including the desktop launcher and the console in both skins. Use a quiet theme-aware thumb on a transparent track, retain native scrolling and accessible high contrast behaviour, and preserve intentionally hidden strips. Avoid extra gutters and layout shifts. No changes to sidebar width, polling or permissions.
manual: none - No installation or settings change.
### Requirements to add
- TBD-style - Thin native scrollbars
  Body: The console SHALL use thin native scrollbars in the console and launcher while respecting system accessibility and intentionally hidden strips.
  code: `pwa/src/app.tsx#App`
  Scenario: TBD-scroll - a console pane or nested list
    - WHEN content overflows
    - THEN both skins request thin native scrollbars with a muted theme thumb and transparent track
  Scenario: TBD-launcher - the desktop connection page
    - WHEN content overflows
    - THEN its scrollbar uses the same thin native treatment
  Scenario: TBD-access - a hidden strip or forced colours
    - WHEN the operator scrolls
    - THEN hidden strips remain hidden and forced colours retain system defaults
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
