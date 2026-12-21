# Stall watch: a run sent back to working with no mail to its worker is mailed to the coordinator

## Goal

A coordinator that sends its work run back to `working` (or re-dispatches it) without mailing the worker must be nudged
within the coord-ball mail rung's 20 minutes, not left to the 30-hour cap (#5031).

## What was measured (one fleet, 2026-12-15)

- A coordinator moved its work run from `merging` back to `working` (the landing read its checks as left) and sent its
  worker no mail. The worker's newest mail on the run was its done claim.
- The run ladder reads the ball from the newest mail between the worker and anyone else (`stallFacts`), so the ball stayed
  with the coordinator, and under the coordinator's ball the run ladder only has the `coord-ball` cap, an operator push at
  30 h from the re-activation.
- The coord-ball mail rung (`coordBall.ts#stallCoordBallMailStep`), which mails an idle coordinator holding the ball after
  `COORD_BALL_MAIL_MS`, stood down because the coordinator claimed a `working` run: it assumed an active run's ball is the
  worker's, so the run ladder covers it. Here it was not, so neither side acted.
- The run sat in `working` for about 23 hours with both sessions idle and no stall row recorded. One mail to the
  coordinator got it moving within four minutes.

## The change

1. `coordBallRunIds(perRun)` (`coordBall.ts`, L1): the ids of the claimed runs whose own ball is the coordinator's, read
   by the same per-run `stallFacts` that `coordBallSince` reads.
2. `StallCoordBallInput.ballRuns` carries them; `coordBallInputOf` (`coordBallLane.ts`) computes them beside `ballSince`.
3. The rung's stand-down narrows: a `dispatched` or `working` run stands it down only when its ball is the worker's. A run
   at `merging` and a review run still stand it down (the landing and the reviewer are acting).

No new arm, no new text: the rung's existing mail ("You have open runs and nothing waits on the operator...") is what is
sent, keyed and deduplicated as before.

## Tests

`server/test/stall-coord-ball-mail.test.ts`: a working and a dispatched run whose ball is the coordinator's mail rung 2
(both red without the change); a merging run and a review run whose ball is the coordinator's, and a working run whose
ball is the worker's beside one whose ball is the coordinator's, still make it none; `coordBallRunIds` names a run sent
back with no mail and leaves out one whose coordinator briefed the worker.

## Deviations found

- **D-9757** (`coord-ball-sendback`): the coord-ball mail rung no longer stands down for a `dispatched` or `working` run
  whose own ball is the coordinator's. Design 2026-11-09 §8.3 item 1 has the rung skip every active run, on the reading that
  an active run's ball is the worker's; a coordinator's send-back with no mail to the worker breaks that reading, and the
  run ladder defers to the coordinator's 30 h cap there, so the coordinator was nudged by neither. Residual: the rung's
  text is the generic "open runs" nudge, not one that names the send-back; `stall.ts` is at its growth cap (D-8635), so a
  specific text is left for the stall watch's next wave.
