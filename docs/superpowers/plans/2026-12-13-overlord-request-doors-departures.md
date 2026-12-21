# Overlord wave 369: the request doors' departures

Wave 369 (run 5882) builds the second part of the request record's PR B: the Overlord's four request doors (open, drop,
close and escalate), Tasks B3 to B5 of `docs/superpowers/plans/2026-11-16-overlord-w2/w2-requests.md`, in #4841. Its task
note, `docs/superpowers/programs/overlord/w2-request-record-b2.md`, gives each departure in full by slug (§2 and §7).

Three numbers were issued to the run at its brief, and the coordinator issued five more in review round 3 (review 5918), one
for each slug the reviewer asked about. The coordinator ruled that all eight are defined in this pull request, each beside
its slug. They are defined here, in a plan directly under `docs/superpowers/plans/`, and not in the `w2-requests.md`
"Deviations found" section, because `deviation-refs.test.ts` counts the definitions in this directory's plans only, and a
number defined in the `2026-11-16-overlord-w2/` folder alone would leave every tracked mention of it above the ledger's
high-water. The coordinator's ledger pull request does not define them again.

## Deviations found

- **D-9626 (2026-12-13)** — `request-doors-file-of-their-own` (wave 369): Tasks B3 and B4 put the four request doors in
  `server/src/coord/overlordRoutes.ts`. They live in a routes file of their own, `server/src/coord/overlordRequestRoutes.ts`
  (L4), which the box-token census reads as a lane source of its own, with their deciders in
  `server/src/coord/overlordRequestDoors.ts` (L1); `overlordRoutes.ts` holds the operator's session-gated doors and no lane.
  The file is registered from `server/src/server.ts`, not `server/src/index.ts`, and `server.ts` grows by about 10 net lines
  where the plan's Table 12 gives it 0 (the growth guard's cap, 40, passes).
- **D-9627 (2026-12-13)** — `door-tool-names-underscored`, with `escalate-request-door-only` (wave 369): Task B5 names the
  door tools `open-request` and so on, but a door tool name must match `^[a-z][a-z0-9_]{0,63}$`, so they are `open_request`,
  `drop_request`, `close_request` and `escalate_request`. `escalate_request` is a door-only tool taught in `routing.md`'s
  doors paragraph, not a row of `starting.md`'s door table, because the spec's Table 11.1e gives `escalate` to W3; the skill
  census checks it against its own door row through an explicit exception.
- **D-9628 (2026-12-13)** — `pick-record-label-read-waits` (wave 369): the routed-to label reader could not read a
  `programme.pick` record until the label store's `parseInline` read a list (#4818, wave 368), so call 5289's full label case
  shipped as an expected failure. #4818 landed during review round 2, and the case became a plain passing case.
- **D-9642 (2026-12-13)** — `body-after-the-gate` (wave 369): the plan has the gate call as the handler's first statement after
  the body parse. The gate census lets a handler parse only `byId` and `byUuid` before the gate, so the rest of the body is
  parsed after the gate passes: a bad body is still refused before the door's own reads and before any append.
- **D-9643 (2026-12-13)** — `ladder-reread-for-the-cell` (wave 369): `mayActW2` takes the ladder cell of the door's act kind,
  which the gate's pass does not carry, so each door re-reads it through the gate's own ladder port, a TOCTOU re-check. In
  every door the cell is read with no await between that read and the door's transaction (the open door reads it again after
  its last await), so a rung lowering that lands after the gate's step 10 is honoured (review 5918 F1).
- **D-9644 (2026-12-13)** — `open-act-programme-null` (wave 369): the open door's act row has no programme, because at open
  the request is routed to no programme yet; the candidates and their goals ride the act's checks.
- **D-9645 (2026-12-13)** — `pick-goals-a-list` (wave 369): `programme.pick`'s ask carries each candidate's goals as a list
  aligned with the candidates. One joined string was tried and set aside: the decision model refuses `missing-field` unless
  the goals align with the candidates.
- **D-9646 (2026-12-13)** — `route-file-transactions` (wave 369, review 5905 F8): the request routes file holds the `coord.db`
  handle and runs the open and move doors' transactions itself, as the plan's Figure 4 prescribes and as
  `server/src/coord/requestRoutes.ts` already does. The core vocabulary census records the carve-out beside
  `requestRoutes.ts`'s.
