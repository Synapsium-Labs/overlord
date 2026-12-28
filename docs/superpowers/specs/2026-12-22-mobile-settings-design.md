# Mobile Settings access

[Issue #5666](https://github.com/Synapsium-Labs/overlord/issues/5666) · [Delivery plan](../plans/2026-12-22-mobile-settings.md)

## In short

[Vision #42](https://github.com/Synapsium-Labs/overlord-vision/pull/42) Keep one Settings gear visible at the top right of every signed-in mobile console screen in both skins, including open sessions. Preserve Back, unsent drafts, existing access controls and composer space. Reuse the current header row and Settings command with an accessible name and a tap target at least 44 CSS pixels square. Standalone documents, authentication and modal boundaries remain unchanged.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: mobile-settings

capability: mobile-settings
title: Mobile Settings access
id prefix: OMGS
workspaces: pwa
purpose: Keep one Settings gear visible at the top right of every signed-in mobile console screen in both skins, including open sessions. Preserve Back, unsent drafts, existing access controls and composer space. Reuse the current header row and Settings command with an accessible name and a tap target at least 44 CSS pixels square. Standalone documents, authentication and modal boundaries remain unchanged.
manual: none - No installation or settings change.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-gear | a phone in either skin | the operator visits a signed-in screen | a visible top-right Settings gear opens the index with a tap target of at least 44 CSS pixels square |
| TBD-session | an open session with a draft | Settings opens and the operator goes Back | the session and draft return without a second navigation row taking composer space |
| TBD-fit | a narrow phone or desktop | navigation is displayed | controls stay reachable without horizontal page overflow or duplicate global Settings links |

## Where things stand

### Agreed

Keep one Settings gear visible at the top right of every signed-in mobile console screen in both skins, including open sessions. Preserve Back, unsent drafts, existing access controls and composer space. Reuse the current header row and Settings command with an accessible name and a tap target at least 44 CSS pixels square. Standalone documents, authentication and modal boundaries remain unchanged.

### Waiting on you

No further scope decision is pending.

### Later

The proposed Throne Room tabs are tracked separately.
