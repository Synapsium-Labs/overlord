# A narrower desktop project sidebar

[Issue #5576](https://github.com/Synapsium-Labs/overlord/issues/5576) · [Delivery plan](../plans/2026-12-21-slim-sidebar.md)

## In short

[Vision #36](https://github.com/Synapsium-Labs/overlord-vision/pull/36) covers both skins. Give the active conversation more space by narrowing the desktop project sidebar by 30% in both skins. Keep the phone drawer unchanged, the hierarchy legible and actions aligned with the indicators they replace. At 900, 1280, 1440 and 1920 pixels the respective desktop widths are 210, 224, 252 and 266 pixels. Preserve full accessible names when text truncates. Do not shrink touch targets.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: slim-sidebar

capability: slim-sidebar
title: A narrower desktop project sidebar
id prefix: OSSB
workspaces: pwa
purpose: Give the active conversation more space by narrowing the desktop project sidebar by 30% in both skins. Keep the phone drawer unchanged, the hierarchy legible and actions aligned with the indicators they replace.
manual: none - No installation or settings change.
### Requirements to add
- TBD-sidebar - A narrower desktop project sidebar
  Body: The console SHALL reduce the shared desktop sidebar width by 30% while preserving navigation, centred actions and the existing phone layout.
  code: `pwa/src/app.tsx#App`
  Scenario: TBD-width - either skin at desktop width
    - WHEN the operator opens a conversation
    - THEN the sidebar occupies 17.5% of the viewport clamped to 210 through 266 CSS pixels and the detail pane gains the remaining space
  Scenario: TBD-controls - an expanded project with long programme names
    - WHEN the operator hovers and uses the keyboard
    - THEN aligned actions stay accessible inside the sidebar, the label retains its accessible name and the shell has no horizontal overflow
  Scenario: TBD-phone - a 390 pixel phone
    - WHEN the operator opens the fleet
    - THEN the existing single pane fills the available width without a permanent sidebar
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-width | either skin at desktop width | the operator opens a conversation | the sidebar occupies 17.5% of the viewport clamped to 210 through 266 CSS pixels and the detail pane gains the remaining space |
| TBD-controls | an expanded project with long programme names | the operator hovers and uses the keyboard | aligned actions stay accessible inside the sidebar, the label retains its accessible name and the shell has no horizontal overflow |
| TBD-phone | a 390 pixel phone | the operator opens the fleet | the existing single pane fills the available width without a permanent sidebar |

## Where things stand

### Agreed

Give the active conversation more space by narrowing the desktop project sidebar by 30% in both skins. Keep the phone drawer unchanged, the hierarchy legible and actions aligned with the indicators they replace.

### Waiting on you

No further scope decision is pending.

### Later

Custom resizing is outside this slice.
