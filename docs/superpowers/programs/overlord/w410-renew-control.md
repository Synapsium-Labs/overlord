# Wave 410, Renew now for the Overlord: the implementation (slice `renew-control`, #5569)

Plan step 4 of `docs/superpowers/plans/2026-12-21-overlord-renew-control.md`, under the spec
`docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md` and the slice's delta
`docs/superpowers/plans/2026-12-21-overlord-renew-control--renew-control.delta.md`. The four strict expected failures the
tests PR merged (#5596) now pass with only their markers removed. Issued for this wave: 10035 to 10038. With no plan of its
own to define them in, this note spells them as bare digits (the deviation-refs guard counts only a plan's definitions), for
the coordinator to fold into the programme ledger.

## What was built

- **Offer.** Renew now is offered where the session's generation reads live (`sessionGenerationOf`), the Overlord's
  included, and never from a list of roles. It is gated like Move: under a substrate fault it is offered and disabled, with
  the fault's words.
- **Once.** A request of each session is kept in the console (`pwa/src/session/renewRequestStore.ts`, decided by
  `pwa/src/session/renewRequest.ts`). While it waits, the row reads Requested and Renew now is disabled, in the palette as on
  the row: the palette asks the gate when the command runs, never from its last render. The renew door's `renew-pending`
  answer is the request the server already holds, so it reads Requested and is never toasted as an error. A shadow answer
  or any other refusal ends the request, and Renew now is offered again. A request the server holds is also read from the
  frame (a due whose reason is the operator's, on a generation that is not degraded), by its reason alone, never by its
  class: so a request sent from another tab, or before a reload, also reads Requested.
- **Words.** Requested, Renewed and Not restored, each beside the generation's own words. A due that has not started says
  `renewal due, waiting to start`, and a standing hold-off says `renewal waits: held off`, with its end in the title.
  Neither says a renewal is under way.
- **Outcome.** Renewed only once the generation has advanced past the one pressed on and its phase reads live. For the
  Overlord, the ladder is then read at once, and the outcome waits for an answer to a read issued after the advance was
  seen. Renewed needs that answer's effective rung to equal the operator's chosen rung with no binding cause; otherwise the
  row reads Not restored and says why. A degraded renewal reads Not restored with the step it stopped at.

## The plan step 2 finding: the frame did not carry the hold-off

The lane keeps the hold-off in observed time, on the identity's accumulator (`continuityStore.ts#setHoldOff`,
`holdOffUntilObservedMs`). Neither the generation row the fleet frame is built from nor `FleetSession.generation` carried
it. It now rides as `holdOff: { until }` beside `due` (below).

## Issued numbers

**10035, the hold-off on the fleet frame.** `FleetSession.generation.holdOff` is an additive, optional field. Its one
reader is `sessionGenerationOf` (`shared/sessionGeneration.ts`). `fleetGenerationOf` (`server/src/continuity/fleetGeneration.ts`)
decides it with the feed's own rule (`holdOffStands`) and sends it only while the hold-off stands. Its end is converted to
wall-clock ms at assembly: the assembly clock plus the observed time left. It is an estimate:

- When both clocks run together, the end does not move from frame to frame.
- When the observed clock stands still while the wall clock runs, the hold-off has not run down, so each frame's end is later
  by the wall time that passed.
- When the observed clock runs ahead of the frame, the end is nearer but never past, because a hold-off that has ended is not
  sent.

A server that does not send the field (an older one) leaves the row exactly as before. `server/test/fleet-generation-holdoff.test.ts`
pins each case. `FLEET_PROTO` is unchanged.

**10036, the newest ladder answer decides the Overlord's outcome.** It is not latched at the first verifying read. The
slice reads "Renewed only once ... its effective rung equals the operator's chosen rung with no binding cause; otherwise Not
restored" (the spec's Verified outcome row, line 42, and its TBD-outcome rule, line 72; the coordinator's calls 7145, 7146
and 7169). That is a standing condition of the row, so a later read in which a cause binds the rung turns Renewed into Not
restored, and a read after it that is restored turns it back. Pinned case seven requires this: an immediate read on the
advance answers a restored rung, a newer read answers chat-only, and the row must read Not restored. A latched verdict
fails that case. The cause that binds is named in the row's words. A cause unrelated to the renewal therefore also reads as
Not restored while it binds the rung. The reading is the literal one, and it is recorded here so that a reviewer can rule
otherwise.

**10037, `stoppedAt` has no server writer yet.** The console reads `generation.stoppedAt` (one of ten step words,
`GENERATION_STOP_STEPS`), and an absent or unknown word reads `step not recorded`. Recording the step on the server needs a
column in `server/src/coord/schema.ts` and a write in `generationsLane.ts`. The hold-reason implementation PR (#5635) holds
both. The coordinator ruled (question 70056, answer 70060) that the server's recording is a follow-up PR after #5635 lands.
Until it does, a degraded renewal reads `Not restored · step not recorded`.

**10038, a request moves only on the frames its session screen draws.** The request is kept per session and outlives the
screen, but its watcher is the session screen's: a frame the console never draws for that session is not seen. A walk that
starts and ends while another session is open is read from the next frame drawn. The request then reads its outcome from
that frame (advanced: Renewed; degraded: Not restored), or keeps waiting while the generation reads as it did when pressed.
A request the server holds is read from the frame itself on every screen.
