# Alignment and centring

Use this standard for every new or changed Overlord surface, across Refined and Instrument, all themes, phone, desktop and ultrawide. It covers the console and app-owned launcher and companion content. Native system menus, window chrome and credential prompts follow their platform.

**Compare visible content across neighbouring components.** A centred button can still contain an off-centre icon. A perfectly centred icon can still miss the column established by the rows above and below.

## Shared geometry

| Element | Alignment rule |
| --- | --- |
| Panels, cards and sheets | Use the same logical start and end inset inside the available content area. Align headings, body, list edges and footers to the same guides. Account for safe areas, scrollbars and borders once at the container. |
| Single-line rows, toolbars and tabs | Centre icon, label line box, badge and trailing control vertically on the same horizontal axis. Align text that reads as a phrase by its baseline. Keep the selection surface centred on the row. |
| Paired edge controls | When leading and trailing icons frame a row, give their centres equal distances from the respective inner edges. Centre the icon inside its hit area. Preserve the full target and focus ring. |
| Repeated rows and tables | Define columns on the group or reuse a shared layout primitive. Align label starts and corresponding controls across siblings, including rows with missing values. Keep text start-aligned and comparable numeric data end- or decimal-aligned. |
| Counts and status marks | Centre the badge, tick, dot or replacement icon on one shared column axis. Centre the contents within the badge. Use tabular figures for changing counts. If more width is needed, expand the column for all siblings. |
| Nested groups | Apply indentation outside the row surface. Align the guide to its parent icon and give the child row the remaining width. Sibling highlights start and end together. Preserve the title start when a chevron is absent. |
| Multiline lists and forms | Align leading icons and row actions to the primary line when they describe it. Centre controls that apply to the full block on the block. Keep labels, fields, help text and errors on consistent start guides. |
| Icon buttons and input adornments | Centre the rendered glyph within the control on both axes. Use the shared icon viewport and remove stray line-box space. Inspect asymmetric artwork at actual size. Correct a faulty asset once at its source. |

## State changes

Keep the same anchors in resting, hover, keyboard focus, pressed, selected, expanded, disabled, loading and live-update states. Keep borders and focus indicators from shifting layout. When one element replaces another in a slot, their centres coincide. Buttons that appear must not push neighbouring content sideways. Preserve meaningful empty space for missing controls within a column group.

At a responsive breakpoint, define a coherent new set of guides for the whole group. Measure against the available container, including when a panel opens, a scrollbar appears or a window is snapped. Respect writing direction, enlarged text and wrapping. Use shared spacing tokens and layout primitives. Avoid per-screen pixel corrections.

### Example from the Projects sidebar

Compare three adjacent rows together, including the hovered middle row.

| Row | Status column, centred | Activity column, centred |
| --- | :---: | :---: |
| Above | 19 | now |
| Hovered | Overview icon | More actions icon |
| Below | 3 | 25m |

The overview icon shares the horizontal centre coordinate of **both** counts. More actions shares the horizontal centre coordinate of both times. Each pair also shares its own row's vertical centre. This example fixes the geometry wherever similar slots exist. It does not prescribe those actions, a row height or a hover interaction for other surfaces.

## Review a change

1. Pick neighbouring rows with the widest and narrowest content, a missing value and a state change. Include one- and two-digit counts, an icon, a long label and a keyboard-focused control.
2. After fonts and data settle, compare the rendered centres in CSS pixels. Use `x + width / 2` and `y + height / 2` for each rectangle. Measure the glyph viewport, badge and text line as well as their wrappers. For paired edge controls compare the two centre-to-edge distances. For a column compare the largest centre coordinate with the smallest across rows.
3. Aim for zero difference. Allow at most **0.5 CSS px** of rounding spread on a shared axis. Compare like anchors after each transition. Check visible ink separately for uneven icon padding, clipping and optical bias. A screenshot alone cannot verify hit areas.
4. Check both skins in a narrow phone window, a desktop window and a wide or split window. Repeat with enlarged text, keyboard focus and touch. Confirm that intended indentation, focus visibility and target sizes survive. For app-owned native surfaces check the relevant OS and display scaling.
5. Record the compared elements, states, measured spread and screenshots in the change review. When a different alignment is intentional, name its reference point and explain it in the shared component documentation.

This is a design and review standard. Track adoption and outstanding exceptions in [#5453](https://github.com/Synapsium-Labs/overlord/issues/5453). Existing screens may need migration. This document does not introduce a runtime change or an automated gate.
