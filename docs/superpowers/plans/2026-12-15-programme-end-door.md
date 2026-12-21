# The programme screen offers End programme, and Reopen on an ended one

## Goal

Let the operator end a programme from its screen, including one with no coordinator. The state door
(`POST /api/programmes/:slug/state`) already takes `end` and `reopen`, but the console offered only Pause, Resume and
Hand over. This is part of programme lifecycle W6's controls (plan `2026-11-24-programme-lifecycle.md`, W6;
spec `2026-11-24-programme-lifecycle-design.md` §5, §6, §14). The server is unchanged.

## What the door does with open runs (read from the decider, `programmeEdgePolicy.ts#endOver`)

- With no open run, an end records the outcome asked for: Done or Abandoned.
- With open runs, an end is refused `programme-runs-open`, unless it is Abandoned and names `abandonRuns`. Then the door
  abandons each open run first, through the abandon door's own decision, and ends the programme as Abandoned. A Done end
  over open runs is always refused.
- An end releases the bound coordinator (`programmeLifecycleStore.ts#decideInTx`). Reopen sets the programme back to
  active with no coordinator, and never reopens an abandoned run.

## What changed

- L1 `pwa/src/screens/programmeLifecycleWords.ts`: the state door's body type (`ProgrammeStateBody`, which matches the
  route's parser). `lifecycleOffer` now offers Reopen on Done and Abandoned. It adds `endOffered`, `END_CHOICES` (Done,
  Abandoned, and Abandoned with its open runs abandoned), `endBody`, and `edgeStepsUp` (spec §14: only a pause works while
  sign-in is dark). The refusal sentences gain `not-ended` and `programme-runs-open`, and the edge-specific ones now cover
  every edge.
- L3 `pwa/src/lib/api.ts`: `api.programmeState` takes `ProgrammeStateBody`. It is still one client.
- L4 `pwa/src/ledgers/ProgrammeHeader.tsx`: the one-edge door also draws Reopen, and a new End door opens a sheet. The sheet
  asks for the outcome (starting on none) and a why, and runs behind the step-up. A refusal shows in the state door's own
  words.

## Deviations found

- **D-9806** (`programme-end-door`): End programme is offered on an **Active** programme as well as on Open, Idle and
  Paused ones. Spec §6's table lists the End button on Open, Idle and Paused only. An Active programme has open runs, and
  the decider ends it only as Abandoned with its open runs abandoned. The sheet offers exactly that choice and says what
  the server will do. A Done end, or a plain Abandoned end, is refused with the door's own sentence. The brief asked for
  End on every state the decider allows. A programme whose coordinator is gone may still be Active, and before this
  change the console had no way to end it.
