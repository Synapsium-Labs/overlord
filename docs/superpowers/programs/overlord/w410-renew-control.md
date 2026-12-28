# Wave 410, Renew now for the Overlord: the implementation (slice `renew-control`, #5569)

Plan step 4 of `docs/superpowers/plans/2026-12-21-overlord-renew-control.md`, under the spec
`docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md` and the slice's delta
`docs/superpowers/plans/2026-12-21-overlord-renew-control--renew-control.delta.md`. The four strict expected failures the
tests PR merged (#5596) now pass with only their markers removed. Issued for this wave: D-10035 to D-10038, defined in the
plan's `## Deviations found` section (fix round 1 of review 6536, F10). The paragraphs below are their longer form.

## What was built

- **Offer.** Renew now is offered where the session's generation reads live (`sessionGenerationOf`), the Overlord's
  included, and never from a list of roles. It is gated like Move: under a substrate fault it is offered and disabled, with
  the fault's words. On the overview card the label stays whole and the generation's words wrap beside it, at a phone width
  and a desk width (`pwa/browser/renew-control-look.browser.test.ts`).
- **Once.** A request of each session is kept in the console (`pwa/src/session/renewRequestStore.ts`, decided by
  `pwa/src/session/renewRequest.ts`). While it waits, the row reads Requested and Renew now is disabled, in the palette as on
  the row: the palette asks the gate when the command runs, never from its last render. The renew door's answer is the
  authority for a press (review 6537 G1): the request keeps whether the door recorded it live or answered `renew-pending`.
  `renew-pending` is the request the server already holds, so it reads Requested and is toasted nothing; it names no mode,
  so it never says the shadow words. A shadow answer says them, and it or any other refusal ends the request, and Renew now
  is offered again. A request the server holds is also read from the frame (a due
  whose reason is the operator's, on a generation that is not degraded, on a lane that is live), by its reason alone, never
  by its class: so a request sent from another tab, or before a reload, also reads Requested, and so does one held after a
  local Renewed.
- **A request that cannot finish ends.** A waiting request ends when the frame reads live on the generation it was pressed
  on with no request the server holds, after a walk was seen or when it was pressed on a walk already under way: that walk
  returned to the same generation and did not take the press. A frame whose lane is in shadow ends only a request the door
  answered `renew-pending`, which names no mode: a frame's `lane` is the mode at the lane's last pass, up to a period old,
  so it never ends a press the door has not answered yet or recorded live. A degraded or advanced generation is the
  request's outcome whatever the frame's `lane` (review 6537 G2), so it is read first.
- **Words.** Requested, Renewed and Not restored, each beside the generation's own words. A due that has not started says
  `renewal due, waiting to start`, and a standing hold-off says `renewal waits: held off`, with its end in the title.
  Neither says a renewal is under way. On a lane in shadow a due says `renewal due, recorded in shadow`, never that it waits
  to start.
- **Outcome.** Renewed only once the generation has advanced past the one pressed on and its phase reads live. For the
  Overlord, the ladder is then read at once, and the outcome waits for an answer to a read issued after the advance was
  seen. Renewed needs that answer's effective rung to equal the operator's chosen rung with no binding cause; otherwise the
  row reads Not restored and says why. A degraded renewal reads Not restored with the step it stopped at.

## The plan step 2 finding: the frame did not carry the hold-off

The lane keeps the hold-off in observed time, on the identity's accumulator (`continuityStore.ts#setHoldOff`,
`holdOffUntilObservedMs`). Neither the generation row the fleet frame is built from nor `FleetSession.generation` carried
it. It now rides as `holdOff: { until }` beside `due` (below).

## Issued numbers

**D-10035, the hold-off and the lane's mode on the fleet frame.** `FleetSession.generation.holdOff` and
`FleetSession.generation.lane` are additive, optional fields. Their one reader is `sessionGenerationOf`
(`shared/sessionGeneration.ts`). `fleetGenerationOf` (`server/src/continuity/fleetGeneration.ts`) decides the hold-off with
the feed's own rule (`holdOffStands`) and sends it only while the hold-off stands. Its end is a whole wall-clock ms,
anchored to the generations lane's last observation (review 6536 F1, F5): after each pass the watcher takes one sample of
the wall clock, the monotonic clock, its process and whether the lane is live (`FleetWatcher.currentGenerationLane()`), and
the end is that sample's wall clock plus the monotonic time from the sample to the row's last observation plus the observed
time left, rounded once. So:

- Every frame built from the same pass carries the same end, whatever the wall clock reads when it is built.
- An observation stamped by another process (a restart before the lane's first pass) sends no end, and neither does a frame
  built before the first pass.
- The observed accumulator keeps fractional ms; the end is whole.

The same sample's mode rides as `lane`, for the words of a due in shadow and for a request the door answered with no mode;
the door's own answer decides every other press (review 6537 G1). `GET /api/fleet` and the cold frame pass the sample too.
A server that does not send the fields (an older one) leaves the row exactly as before.
`server/test/fleet-generation-holdoff.test.ts` pins the decision, and `server/test/fleet-generation-holdoff-assembly.test.ts`
pins it through `assembleFleet`, with a real `setHoldOff` on a fractional observed clock, and through each delivery path: the
watcher's own frame, `GET /api/fleet` and the cold `/ws/fleet` frame (review 6537 M1). `FLEET_PROTO` is unchanged.

A known limit (review 6537 M5): the sample is taken after a pass that returns. While the lane's passes keep failing, the last
sample and its `lane` stay, the row's observed time stops moving with them, and a standing hold-off's end can lie in the
past while the hold-off still stands.

**D-10036, the newest ladder answer decides the Overlord's outcome.** It is not latched at the first verifying read. The
slice reads "Renewed only once ... its effective rung equals the operator's chosen rung with no binding cause; otherwise Not
restored" (the spec's Verified outcome row, line 42, and its TBD-outcome rule, line 72; the coordinator's calls 7145, 7146
and 7169). That is a standing condition of the row, so a later read in which a cause binds the rung turns Renewed into Not
restored, and a read after it that is restored turns it back. Pinned case seven requires this: an immediate read on the
advance answers a restored rung, a newer read answers chat-only, and the row must read Not restored. A latched verdict
fails that case. The cause that binds is named in the row's words. A cause unrelated to the renewal therefore also reads as
Not restored while it binds the rung. The reading is the literal one; review 6536 kept it (F6). For such a cause the row's
title says `Normal operation is not restored now`, and does not say the renewal failed to restore it.

**D-10037, `stoppedAt` has no server writer yet.** The console reads `generation.stoppedAt` (one of ten step words,
`GENERATION_STOP_STEPS`), and an absent or unknown word reads `step not recorded`. Recording the step on the server needs a
column in `server/src/coord/schema.ts` and a write in `generationsLane.ts`. The hold-reason implementation PR (#5635) holds
both. The coordinator ruled (question 70056, answer 70060) that the server's recording is a follow-up PR after #5635 lands.
Until it does, a degraded renewal reads `Not restored · step not recorded`. A known limit too (review 6536 F9):
`GENERATION_STOP_STEPS` is tied to no server list, so a step word the server later writes outside it also reads
`step not recorded`.

**D-10038, a request moves only on the frames its session screen draws.** The request is kept per session and outlives the
screen, but its watcher is the session screen's: a frame the console never draws for that session is not seen. A walk that
starts and ends while another session is open is read from the next frame drawn. The request then reads its outcome from
that frame (advanced: Renewed; degraded: Not restored), or keeps waiting while the generation reads as it did when pressed.
A request the server holds is read from the frame itself on every screen.

Two known limits of reading a request from frames:

- **A press mid-walk whose walk ends before the lane reads it** (review 6537 M4). The lane passes such a press over. The
  request ends on the live frame of the same number, and the server's due reads Requested again at the next pass, but that
  press's outcome is not shown.
- **A press the door recorded live, where the row is lowered before the lane reads it.** A shadow pass reads the request
  and makes no due of it, so nothing renews. The request keeps Requested until the generation moves or the page is
  reloaded: the door's answer outranks a frame's `lane` (review 6537 G1), and a frame cannot tell this lowering from a frame
  older than the press. The coordinator accepted it as a known limit, with no new wire field in this PR. The fact that would
  close it is the sample's wall time on the frame: with it, the console could tell a lane pass after the press from one
  before it.
