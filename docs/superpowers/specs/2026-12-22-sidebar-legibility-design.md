# More room for project names

[Issue #5637](https://github.com/Synapsium-Labs/overlord/issues/5637) · [Delivery plan](../plans/2026-12-22-sidebar-legibility.md)

## In short

[Vision #39](https://github.com/Synapsium-Labs/overlord-vision/pull/39) refines OSSB-1 without changing its width bounds. Keep the existing responsive project sidebar width in both desktop skins. Give names more room by aligning the start of project and programme text, using compact readable type and a very thin scrollbar with minimal surrounding space. Preserve the hierarchy, centred controls, counters, hover and keyboard actions, system accessibility settings and the phone layout.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: sidebar-legibility

capability: sidebar-legibility
title: More room for project names
id prefix: OSLG
workspaces: pwa
purpose: Keep the existing responsive project sidebar width in both desktop skins. Give names more room by aligning the start of project and programme text, using compact readable type and a very thin scrollbar with minimal surrounding space. Preserve the hierarchy, centred controls, counters, hover and keyboard actions, system accessibility settings and the phone layout.
manual: none - No installation or settings change.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-scroll | a desktop with many projects | the operator scrolls | the desktop tree scrolls with a thin scrollbar and no extra reserved gutter |
| TBD-label | a programme with a long name | the operator reads the sidebar with a mouse | compact text starts within 44 CSS pixels of the pane edge while controls and project hierarchy remain legible |
| TBD-phone | a phone | the operator opens projects | the existing mobile typography and touch controls remain in place |

## Where things stand

### Agreed

Keep the existing responsive project sidebar width in both desktop skins. Give names more room by aligning the start of project and programme text, using compact readable type and a very thin scrollbar with minimal surrounding space. Preserve the hierarchy, centred controls, counters, hover and keyboard actions, system accessibility settings and the phone layout.

### Waiting on you

No further scope decision is pending.

### Later

Custom resizing is outside this slice.
