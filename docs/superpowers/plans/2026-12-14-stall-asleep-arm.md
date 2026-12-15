# The stall watch's asleep arm: a worker asleep on an open run is reported

**Goal:** a run whose worker the waiting-worker sleep lane put to sleep no longer sits open for weeks with nobody told.
The stall watch reports it to the run's coordinator once, then to the operator once, through its existing rungs.

**Why:** the stall watch treated every `stopped` worker as a deliberate stop and held it (`lifecycle-stopped`,
`deliberate-stop-excluded`, D-3610) for good. A worker the waiting-worker sleep lane hibernates is `stopped` too. The
sleep lane tells the coordinator at each sleep, at most `WORKER_ASLEEP_MAILS_PER_RUN` times a run (D-8791). After that,
nothing ever escalated. Measured on one fleet: a work run had read `working` for seven weeks, its worker asleep for
eight days, with the stall watch's last rung seven weeks old.

**Design** (stall watch design 2026-09-29; the arm is a wave-2 arm, so it ships dark, `w2-arms-ship-dark`, D-3605):

- A new arm, `asleep`, in `shared/stall-watch.ts`. `server/src/coord/stall.ts` only names it in its total tables, on
  existing lines: wave 2 in `STALL_ARM_WAVE`, recipients coordinator then operator in `STALL_RUNG_RECIPIENTS`, and a report
  kind `asleep` beside `frozen`, `dead` and `failed`. `stall.ts` is a capped file (growth cap, D-8635), so it does not grow.
- Its decision and texts live in `server/src/coord/stallAsleep.ts` (L1, the `coordBall.ts` shape: it imports from
  `stall.ts`, never the reverse). `stallAsleepStep(input, base, asleepSince, now)` steps over the run verdict `base` and
  acts only where it holds `lifecycle-stopped`, which is a `stopped` worker with the wave-2 facts, past every earlier step.
  Without the wave-2 facts, wave 1 holds `lifecycle`, unchanged.
- The lane (`watch.ts`, `judgeStall`) asks the step after the run verdict, with the registry's hibernated time
  (`FleetSession.hibernatedAt`), and applies its rung through the one `applyStall`.
  - Due `ASLEEP_STALL_MS` (3 days) after the sleep began, on an ACTIVE run only (a parked producer's run is no candidate).
  - Rung 1: a `stall:` report to the run's claimant asking it to close, abandon or wake the run; to the operator when
    the run has no claimant or coordination is paused.
  - Rung 2: one operator push `ASLEEP_OPERATOR_MS` (1 day) after a rung 1 that went to a coordinator, while the worker
    still sleeps on the same open run. No rung 2 after a rung 1 that already went to the operator.
  - Keyed on the sleep's own instant: a wake ends the episode, and a new sleep is a new key.
  - Every rung is a `run_events` observation first (`queueStallNotice`, `recordStallObservation`), so a restart never
    re-sends. A shadow row stands only while the arm is shadow (`shadow-rung-accounting`, D-3572).
  - `mail-disabled` holds the coordinator report; the operator push passes (`lane-honours-mail-disabled`, D-3636).

**Shadow and live:** with `stall-watch-w2-live` absent (or a Settings level below `all`), every rung records a
`stall-shadow:` row on the run and sends nothing. Armed, rung 1 mails the coordinator and rung 2 pushes the operator,
each needing the escalate marker as every coordinator and operator rung does.

## Deviations found

- **D-9723** (`stall-asleep`): the design's §11 item 10 excluded every deliberate stop from the stall watch
  (`deliberate-stop-excluded`, D-3610), which predates the waiting-worker sleep lane (D-8790). A sleep on an active run is
  now the one stop that draws a rung, the `asleep` arm, after `ASLEEP_STALL_MS`, keyed on the sleep's instant, and a
  stop with no sleep instant still holds. The two constants are chosen, with their bases at their definitions in
  `server/src/coord/stall.ts`.
