# Visible focus in Settings navigation

[Issue #5417](https://github.com/Synapsium-Labs/overlord/issues/5417) · [Delivery plan](../plans/2026-12-20-settings-visible-focus.md) · [Vision #19](https://github.com/Synapsium-Labs/overlord-vision/pull/19)

## In short

When an operator opens a section, keep its focused heading in view. When they use Back to Settings, reveal the focused row so they can continue from the same place.

## Evidence

In intercepted Chrome runs at 390 × 844, entering Debug by keyboard placed the bottom of the focused heading 258 pixels above the viewport in Refined and 73 pixels above it in Instrument. After direct entry and in-app return, the Debug link centre fell outside the viewport in both skins at all three tested sizes. Checking only the active element would miss both failures.

## Navigation contract

SettingsFrame and SettingsIndex retain their existing focus targets. At the point of focus, compare the target bounds with the visible scroll area, accounting for clipping, fixed navigation and headers. Leave a visible target in place. Reveal a hidden target with the smallest necessary scroll. Prioritise the label if the row exceeds the available height.

Keep the geometry calculation independent of DOM access. Share it between entry and return. Leave browser history restoration in control on browser Back. Respect manual scrolling and later focus changes. Status updates must neither obscure the initial target nor trigger repeated scrolling. Preserve deep links, tab order, capability filtering, warning priority, request counts and permissions.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: settings-navigation

capability: settings-navigation
title: Settings navigation
id prefix: SFOC
workspaces: pwa
purpose: Keep the active Settings destination visible when moving between sections and the index.
out of scope:
 - Routing changes, capability policy and status requests.
manual: none - Existing navigation controls and destinations stay unchanged.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-entry | The index has scrolled to its last available row | The operator opens the section | Its heading receives focus within the unobstructed area |
| TBD-return | A direct link opened a section | The operator activates Back to Settings | The matching row receives focus with its label visible above fixed navigation |

## Where things stand

### Agreed

Reveal the destination once and preserve the operator's subsequent scroll position.

### Waiting on you

No further decision is pending.

### Later

Keep other screens outside this correction.
