---
format: promise-requirement@0.1.0
id: OTSC-1
capability: thin-scrollbars
status: live
---
### Requirement: OTSC-1 - Thin native scrollbars

The console SHALL use thin native scrollbars in the console and launcher while respecting system accessibility and intentionally hidden strips.

code: `pwa/src/app.tsx#App`

#### Scenario: OVD-S143 - a console pane or nested list
- WHEN content overflows
- THEN both skins request thin native scrollbars with a muted theme thumb and transparent track

#### Scenario: OVD-S144 - the desktop connection page
- WHEN content overflows
- THEN its scrollbar uses the same thin native treatment

#### Scenario: OVD-S145 - a hidden strip or forced colours
- WHEN the operator scrolls
- THEN hidden strips remain hidden and forced colours retain system defaults
