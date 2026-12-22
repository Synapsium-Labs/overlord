# Thin native scrollbars

[Issue #5639](https://github.com/Synapsium-Labs/overlord/issues/5639) · [Delivery plan](../plans/2026-12-22-thin-scrollbars.md)

## In short

[Vision #40](https://github.com/Synapsium-Labs/overlord-vision/pull/40) Make visible scrollbars thin throughout Overlord, including the desktop launcher and the console in both skins. Use a quiet theme-aware thumb on a transparent track, retain native scrolling and accessible high contrast behaviour, and preserve intentionally hidden strips. Avoid extra gutters and layout shifts. No changes to sidebar width, polling or permissions.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: thin-scrollbars

capability: thin-scrollbars
title: Thin native scrollbars
id prefix: OTSC
workspaces: pwa, desktop
purpose: Make visible scrollbars thin throughout Overlord, including the desktop launcher and the console in both skins. Use a quiet theme-aware thumb on a transparent track, retain native scrolling and accessible high contrast behaviour, and preserve intentionally hidden strips. Avoid extra gutters and layout shifts. No changes to sidebar width, polling or permissions.
manual: none - No installation or settings change.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-scroll | a console pane or nested list | content overflows | both skins request thin native scrollbars with a muted theme thumb and transparent track |
| TBD-launcher | the desktop connection page | content overflows | its scrollbar uses the same thin native treatment |
| TBD-access | a hidden strip or forced colours | the operator scrolls | hidden strips remain hidden and forced colours retain system defaults |

## Where things stand

### Agreed

Make visible scrollbars thin throughout Overlord, including the desktop launcher and the console in both skins. Use a quiet theme-aware thumb on a transparent track, retain native scrolling and accessible high contrast behaviour, and preserve intentionally hidden strips. Avoid extra gutters and layout shifts. No changes to sidebar width, polling or permissions.

### Waiting on you

No further scope decision is pending.

### Later

Custom resizing is outside this slice.
