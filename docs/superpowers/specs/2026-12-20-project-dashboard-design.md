# Project dashboard

**Spec** · 2026-12-20 · [Operator dashboard #5371](https://github.com/Synapsium-Labs/overlord/issues/5371) · [Delivery plan](../plans/2026-12-20-project-dashboard.md)

## In short

An engineer switching projects should be able to find the decision that holds work up, see which programme is progressing and resume the right conversation. Keep the existing project URL, navigation tree and access controls.

## 1. Context

The project screen already receives programme membership, waiting items, sessions, runs and wave counts. Its cards currently combine goal text, repository names, progress and coordinator presence into a scan of separate paragraphs. The operator must open a programme before reaching its coordinator. Repositories shared between projects cannot establish ownership.

## 2. Design

Start with the project name, a compact summary and the existing settings link. Use the assigned programme slugs to scope the entire overview. Read the negotiated product wire and existing fleet subscriptions. Do not add timers, background agents or endpoints.

| Area | Operator sees | Action |
| --- | --- | --- |
| Summary | Programme count, open work and requests for input, with a freshness cue when needed | No implied all-clear while data is missing |
| Needs you | The most urgent open blocking decision with the programme and specific request | Open the existing waiting item without changing its state |
| Programmes | Title, current activity or goal, measured wave progress and coordinator presence | Open the programme or go straight to its coordinator |
| Other sessions | Existing sessions outside a programme | Resume the selected session |
| Project details | Tracked repository union, per-programme usage, pool and tracker | Inspect details or open project settings |

Keep one row per programme, including one without a coordinator. Preserve blocking order and the existing ordering among peers. Keep a visible label on each action and a textual equivalent for progress. A finished wave is one unit of progress. Failed waves never count as finished. Omit an empty progress denominator.

On narrow screens keep the decision above the list. Let names wrap, keep touch targets apart and avoid horizontal scrolling. Use the existing palette, type scale, icons and focus styles. Keep keyboard navigation in reading order.

## 3. Decisions

Use the project tree for membership and the Waiting model for counts. A waiting total may include session requests, so do not label all requests as blocking decisions. Resolve a blocker through its original item ID. A read has no side effects.

Offer a direct conversation only when the current programme reports a live lead and the visible session agrees. A stored binding can outlive a coordinator. An open run can retain a previous claimant. Neither alone authorizes a direct conversation shortcut. On a handover, conflicting signals, an unmeasured lead or an older server without current leadership evidence, keep the programme link available and withhold the shortcut. Keep any historical session visible through the usual recovery paths. Respect disconnected or incomplete data, suppression of unavailable sessions and project access restrictions. Do not infer a healthy project from missing readings. The page still supports older servers without per-programme repositories.

## 4. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: project-dashboard

capability: project-dashboard
title: Project dashboard
id prefix: PJD
workspaces: pwa
purpose: Find project decisions and progress and resume the responsible coordinator.
manual: none - The change uses existing project, waiting and session routes.
```

## 5. Testing and proof

Exercise two projects sharing a repository, duplicate decision delivery, a coordinator handover, missing data, an empty project and an old server. Capture representative long titles, touch targets and keyboard focus on both skins. Check that a read issues no writes and starts no additional polling. Compare initial render with a reconnect. Use synthetic data in all public evidence.

## Where things stand

### Agreed

The operator requested project health, progress and activity with a direct route to the responsible coordinator.

### Waiting on you

Review the placement of blocking decisions and the treatment of incomplete readings before delivery.

### Later

Coordinator conversation layout, desktop setup and enforcement of programme ownership are separate work.
