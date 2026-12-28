# Resume starts the programme's coordinator (a W4 slice, built 2026-12-28)

Plan: `docs/superpowers/plans/2026-11-24-programme-lifecycle.md`, W4. For the coordinator to fold into the plan.

Resume wrote `active` and nothing else, so a programme that had lost its coordinator stayed without one, and the operator had to
start a session, wait for it and hand the programme over. The operator asked for one press. This slice ships that and no more:

- **`POST /api/programmes/:slug/coordinator/start {why}`** (`coordinatorStart.ts`, its decisions in `coordinatorStartPolicy.ts`),
  behind the step-up, in `LEDGER_OPERATOR_DOORS`. A live coordinator is kept (and bound again when its conversation moved on);
  otherwise a workspace named after the programme is started in its home project by the console's own create. The binding, the
  `resume` and the brief are one transaction, through `reclaimProgrammeTo`'s `onMoved`.
- **Doubt starts nothing.** An unmeasured coordinator, or an unmeasured or live session holding its open runs, refuses
  (`coordinator-unmeasured`, `programme-has-coordinator`). An archived coordinator counts as gone.
- **Different from item 2's pick, on purpose:** the start is awaited in the request, so its reservation is in memory and it binds
  the session itself. `programme_picks` stays the reservation of a start the join sweep completes. When picks ship, their guard
  must also ask this door's in-flight set, or the set moves into `programme_picks`.
- **What it does not do:** a start that fails after its workspace came up leaves that session running, and the refusal names it
  (`session`), so the operator hands the programme to it or archives it. No session is stopped by this door.
- The state door's `resume` edge stays, for its other callers; the console no longer sends it.
