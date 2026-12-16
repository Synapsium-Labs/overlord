# Programme console C5: the work map's live chips, blocking badges, ticket names and the fallback Abandon

The design: `docs/superpowers/specs/2026-12-15-programme-console-design.md` §5.3 (the live chip and the blocking badge) and §5.3a
(what a ticket's name opens), and the operator's rulings of 2026-12-15 on stuck runs. Keryx and Jira are wave C7: no tracker
setting is added here. The side panel, the navigation, Waiting, Decisions and History are not touched.

## What ships

1. **The stall watch's escalation on the run (server).** A run carries `stallEscalation` (additive, `RunSummary`) when the stall
   watch has escalated it to the operator at the arm's last rung and nothing has moved on the run since. The decider is
   `server/src/coord/stallEscalation.ts` (L1): a total table over the arms names the rung that is the operator's alone and ends the
   arm's ladder, for the arms that say the run's worker is not moving (`quiet` r3, `asleep` r2, `limit-cap` r1, `dialog-cap` r1,
   `orphan-d` r2). Every other arm is `null`: its operator rung is shared with the coordinator in the stored detail (`frozen`,
   `dead`, `failed`), is not the last (`coord-ball`), or is about mail or a coordinator rather than the worker. The stall sweep,
   which already reads every judged run's notices, fills a board after each sweep; the runs frame, its cold start and the run
   routes stamp from it beside the heartbeat. A run whose last move came after the escalation, or whose last move was not read,
   carries none. The server never abandons on it (the operator's ruling).
   The wire types live in `shared/runWorker.ts` (`RunSummary` and `RunRecordAnswer` extend them), with `RunWorkerTurn` (D-8285)
   moved beside them, so the capped `shared/api.ts` does not grow (its cap, `growth-caps/shared-api-ts.json`, only falls).
2. **The run's record carries its brief and its last report.** `GET /api/runs/:id/record` adds `brief` (the newest wave brief the
   run was sent, masked) and `lastReport` (the subject of the newest mail its worker sent on it). No new route.
3. **A checkpoint's operator item rides the work map.** `WorkEpicView.checkpoints[].itemId` (additive): the open item an
   `operator-act` checkpoint waits on, from the `checkpointItems` the map already reads.
4. **The live chip (PWA).** `pwa/src/ledgers/liveChipWords.ts` (L1) decides each ticket's chip: its run's state word, the worker's
   state (working, idle, asleep, stalled, gone, no worker, not heard) and its last move. The work map's ticket rows and the epic
   page's ticket rows draw it; a tap opens the run drawer.
5. **Blocking badges.** The same module decides the badges: a ticket's open items, a checkpoint's own item and its tickets', an
   epic's union of both. Each badge names its item and links to it.
6. **The run drawer** (`RunDrawer.tsx`, a side `Sheet`): run state, worker, last move, last report, tip, checks (the suite word),
   the stall escalation; links to the run page, the Inbox (its unread count), and the claims (the Runs & claims tab on the
   programme screen, the programme on the epic page). **Abandon run** and **Reclaim** are offered only on an escalated open run
   (`fallbackActsOf`), Reclaim only when its claimant measures gone; both go through the existing sheets and doors
   (`AbandonSheet`, `ResumeSheet`). The Runs & claims row's Abandon moves from "stuck" to the same rule.
7. **The abandon sheet names the ticket** (`ticket` prop): its key and title, and what the abandon does to it, from the abandon arm
   (`abandonMove`: the run ends `failed`) and the plan's ticket rule (`onRunAdvancedInTx`: a ticket `open` or `started` goes back to
   `open` with no run; a done ticket stays done).
8. **A ticket's name** (`ticketTargetOf`, L1): the bound Linear issue when its binding has an address; else the brief drawer, which
   reads the run's record for its brief, or, with no run yet, shows the ticket's plan text. A binding that is failed, pending or
   bound with no address says so in the drawer, which still shows the brief.

## Order (test-first)

1. Server L1 `stallEscalation.ts` with its tests (table pinned, newest-rung rule, currency by last move, the stamper).
2. Wire the board: watch sweep `replace`, the three emitters; route test for the record's `brief` and `lastReport`; work map test
   for the checkpoint `itemId`.
3. PWA L1 `liveChipWords.ts` and `ticketTargetWords.ts` with tests; the abandon sheet's ticket line.
4. `RunDrawer.tsx`, `BriefDrawer.tsx`; the work map and the epic page wired; the Runs & claims row's rule; component tests.
5. Guards: growth, rings, single-definition, deviation-refs, dtbd, anchors, citations, box-token census, tsc, ledger guard.

## Deviations found

- **D-9809** (C5: a run brief opens in a drawer of its own, not the Docs reader). §5.3a says a ticket with no tracker opens its
  brief "in the Docs drawer". The Docs drawer reads repository files through the Docs host; a wave brief is mail stored in
  `coord.db`, not a file, and the plan's ticket text is a title with no body or note path. So the brief opens in a side drawer
  of its own (`BriefDrawer.tsx`), drawn as plain text, beside the Docs drawer rather than inside it. A ticket with no run shows
  its plan text (key, title, epic, checkpoint) and says no run has a brief yet.
