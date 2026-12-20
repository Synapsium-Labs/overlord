# A scannable Programmes workspace

[Issue #5437](https://github.com/Synapsium-Labs/overlord/issues/5437) · [Delivery plan](../plans/2026-12-20-programme-workspace.md)

## In short

The primary Projects entry normally resumes a programme. Rename that destination Programmes across desktop, mobile, navigation search and accessible names. Keep the existing route IDs, deep links, landing choice and history. Reserve Projects for actual folders, the fallback list, project pages and management. Check narrow navigation widths with the longer name.

## Information and interaction

Keep a compact parent project link based on authoritative membership, programme title, switcher and current wave. Show progress with text and actual counts. Preserve unknown readings. Keep stalled work, deadlines and the eligible coordinator action in view. Retain every permission, confirmation, lifecycle control and refresh path. Avoid repeating the same counts as separate oversized controls.

On widescreen and ultrawide displays, keep the project tree, selected programme and current work visible together when space permits. Bound the reading column, keep timestamps beside events and place actions next to their subject. Let data-dense work maps use extra space. Use available window width so split view and zoom fold the supporting column before anything clips. Preserve selection and focus during resize. Avoid repeating the same work list on the active tab. Align work and status across rows. Preserve the sidebar, use remaining space for work context and keep the selected tab distinct. On phones stack by priority and let names wrap. Keep horizontal tab scrolling local to the tab list. Reveal the selected tab after late initial counts or fonts settle without overriding manual scroll. Coordinate this case with #5373. Retain roving focus and deep links.

Use the sidebar’s indentation and small role icons for related work. Provide quiet separators, keyboard focus and textual equivalents. Keep every work, run, waiting, decision and history action and filter reachable. Retain warning priority. No additional reads, polling, changes to coordinator ownership, Settings or conversation redesign.

## Shared spacing for navigation rows

Use a shared navigation row sizing rule in both skins. Apply it first to the project sidebar and programme navigation. Derive leading and trailing controls, blank placeholders, minimum height and icon alignment from the same size. Keep sibling highlights equally inset within their indentation level. Apply hierarchy indentation outside the row. An expandable group such as Other sessions must fit the remaining width after indentation. Align the child guide with the parent icon. Keep the title origin and pending badge stationary as actions appear. Use one shared status column for programme siblings, including rows without a coordinator. Centre the tick, hollow circle and count badge on one vertical axis and on the horizontal midline of each row. Allow the badge to grow equally on both sides of its centre. Align the column as a whole and avoid an automatic margin on the badge itself. Reserve the same trailing space with or without a menu.

Use a 36 CSS pixel minimum for single-line mouse rows and at least 44 for touch, mixed or unknown input. Let larger text increase the minimum as needed. Keep sibling rows close together and use a small extra gap between project groups. Preserve full hit areas and focus outlines. Avoid global changes to form controls or unrelated lists.

## Contextual sidebar actions

For programme rows with coordinator controls, show a quiet relative activity time from the existing last move at rest. Preserve meaningful status and pending counts. Centre the time and More actions ellipsis in the same trailing slot. Their centres must match in both axes within half a CSS pixel on hover and keyboard focus. Aim for an 8 CSS pixel gap between a count and a three-character time. Shorter times stay centred. Use exactly two trailing columns. The first centres the overview icon on the same axis as the counts, tick and circle in neighbouring rows. If a count or status exists, keep it visible as the overview control. Otherwise reveal the overview icon there on hover or focus. The second centres More actions over the time. Verify both axes across adjacent rows within half a CSS pixel, including a hovered row between counts 19 and 3. Use matching minimum badge widths and tabular figures. Keep the badge centre fixed when actions replace the time and allow larger counts to fit without overlap. Never guess an age for a missing reading or add polling. On hover or keyboard focus within the row, swap the time for More actions. Keep the original title destination and the authorized session menu. Keep the full title accessible. Fade the trailing edge only if the actions clip the title. Leave short names intact.

Keep the controls available across the entire row, while a menu is open and on focus return. Restore the resting state after hover and focus both leave. Preserve selection, icon centres, row height and badge position. Hidden controls must not capture pointer clicks. Touch and mixed-input devices get directly reachable actions without a hover gesture. Keep programme links without coordinators usable and omit unavailable session actions.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: programme-workspace

capability: programme-workspace
title: A scannable Programmes workspace
id prefix: OPWS
workspaces: pwa
purpose: Resume programme work and reach priority actions on phone and desktop.
manual: none - No new installation steps or external configuration.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-destination | Desktop or phone navigation | Open Programmes | The previous landing choice works and project folders still say Projects |
| TBD-priority | A long title with stalled work | Open the programme | The warning, deadline and permitted recovery action remain reachable |
| TBD-tabs | A phone opens History directly | Counts and fonts settle | The whole selected tab remains visible without later scroll theft |
| TBD-context | Active work and a selected programme | Change tabs and return by keyboard | Selection, hierarchy, controls and project identity remain clear |
| TBD-uncertain | Missing or disconnected readings | Open an unassigned programme | No invented parent, healthy state or newly authorized action appears |
| TBD-spacing | Nested projects with counts, actions and other sessions | Hover, select, expand and focus sibling rows | Equal control centre insets, aligned highlights and compact rows preserve touch targets |
| TBD-actions | A programme row with recent activity and a pending request | Hover, tab through the actions, then leave | Time gives way to overview and menu controls while the pending badge stays fixed and time returns on exit |

## Where things stand

### Agreed

Resume programme work and reach priority actions on phone and desktop.

### Waiting on you

No further product scope decision is pending.

### Later

Keep unrelated surfaces outside this slice.
