# Two start-lane faults before Try again (Overlord wave 392, run 6182)

Tickets `overlord-start-card-before-generation` (Part A) and `overlord-failed-start-leftovers` (Part B), epic `follow-ups`. No
spec: the brief, the tickets and the code's comments are the plan. The issued block D-9846..D-9849 numbers the four departures
below that change what a reader sees, defined in `docs/superpowers/plans/2026-12-16-overlord-start-lane-departures.md` (the
deviation-refs floor counts definitions in plans only); the rest are named by slug only.

## Part A: the card read waits for the generation

**Cause, confirmed as the brief read it.** `server/src/coord/overlordStartSteps.ts#createBody` created the body, bound the
attempt's pending generation, then typed the first prompt itself (X4). The generation goes live only when the generations lane
(`server/src/continuity/generationsLane.ts#generationsPass`) mints it from the start the hook reports, on a later pass: a start
received after a pass's listing waits one pass, so up to about a minute after the create, while the sandbox settle goes live
within seconds. So the body read its card with no live generation for the `overlord` identity, and step 5 of the gate
(`server/src/coord/overlordGate.ts#overlordGate`, the term fence) refused it `stale-designation`, the refusal measured on the
live box. The reproduction (`server/test/overlord-start-card-order.test.ts`) drives the start pass, records step 5's answer at
the moment each first prompt is typed, and was red on `main` in all three cases with exactly that refusal.

**Option 1, the lane's first prompt is the only one.** A create types no first prompt: the mint of the generation the start
begins plans it, as it already does for a renewal, through the owner that exists (the renewal acts' first-prompt arm, which types
`FIRST_PROMPT_OF_ROLE.overlord`). So the first prompt can only come after the mint, and the card read with it.

- Option 2 (mint within the start) cannot be built: the mint needs the hook's start row (its id, uuid, row incarnation and
  report time), which does not exist when the start's own act runs.
- Option 3 (the card door answers "pending") is not needed once option 1 holds, and it would change the fence sim mutant F-12
  pins.
- None of the three things the brief asked to hear about first moved: the gate admits and refuses what it did for an identity
  with no recorded start (no gate file changed), the generation term rule is unchanged, and Restart still never stops a live body.
- `PENDING_DEADLINE_MS` keeps its meaning: a start whose generation never goes live ends at the deadline as before, with nothing
  typed (the third case of the order test).
- Restart is unchanged: it still types its own first prompt, and `recordFirstPrompts` still records it so the lane does not
  type a second (wave 357 fix B). The record no longer ever covers a create.

**Residuals.** A mint can land before the settle goes live; then the card read meets step 9's start-door arm (`renewing`, the
designation still pending), and the skill's refusal table sends it back to its start step, which reads again once the settle
lands (the second case of the order test pins that step 5 passes then). If the `continuity` row is lowered to shadow between a
create and its mint, the lane plans no first prompt, so the body waits for its next mail; the start still goes live or ends at
its deadline as before.

## Part B: one row for the Overlord, and its own role

**The role.** The role's one owner is the `sessionRole` column of `shared/fleetRoles.ts`, read by
`server/src/roleOf.ts#sessionRoleOfReading`; the session row's reader is `server/src/roleOf.ts#sessionRoleOf`. The `overlord`
row's column said `coordinator`, and the fleet frame read only the `.child` axis, so the Overlord could never read as itself.
Now `SessionRole` (`shared/api.ts`) has a third word, `overlord`; the `overlord` row's column says it; and `sessionRoleOf` takes
the row's place in the designation (`designationFactOf`), which `server/src/fleet.ts` reads once per assembly beside the
generations (the same read, `readDesignationOnce`). The bound and the pending body read `overlord`; every other row reads what it
read before (a case holds a coordinator's whole row equal with and without a designation). No second label: the PWA's one
reader of the role (`coordinatorRole`) shows no coordinator badge for the new word, and its search groups the row under its
project. A designation the assembly cannot read leaves every role on the `.child` axis, as before.

**The rows.** The console's list is the `/ws/fleet` frame and `GET /api/fleet`; both now pass through one function in
`server/src/server.ts` (`consoleListed`), which reads the designation through the assembly's own reader
(`server/src/fleet.ts#readDesignationOnce`, so the fleet's rows have one) and asks `server/src/roleOf.ts#fleetListed`. The route
calls it from its own `preSerialization` hook, so every arm of the route (the live assembly, the watcher's served listing, the
stale snapshot and the unlistable registry) answers through it, and an arm added later cannot skip it. An Overlord
body (a workspace of the Overlord's project with its title, as `server/src/coord/overlordBody.ts` creates every one) is listed
only while the designation binds it or waits on it, so a start that never went live leaves no row, and the body appears once
(beside a rebind's new body only while that one waits). Its state is what its row already says: its status (live or stopped)
and its generation. A failed start is not a row: the Overlord's screen says it, from the designation's last attempt. The frame
decides the list inside its cached builder, so the designation is read once per broadcast, as the masking is. The per-session
socket and every server lane still read the whole assembly, so a hidden body's page still opens by its link and no lane loses
a row.

**Removal.** None built: hiding the rows and naming the role is enough for what the brief asks. The stopped bodies stay in the
registry as they were.

## Departures, by slug

- **D-9846** (`create-answers-no-prompted`): Start and Rebind no longer answer `prompted` (their create types nothing). Restart
  still does. No client read it (the PWA and ccd do not); only tests did, and their pins changed in the fix's own commit.
- `continuity-comment-only-renewal-acts`: `server/src/continuity/renewalActs.ts` changed in comments only, to say a create types
  no first prompt.
- **D-9847** (`session-role-third-word`): `SessionRole` gains `overlord`, and `shared/fleetRoles.ts`'s `overlord` row says it. A build that
  knows only the first two words rejects a persisted row carrying it (`reviveSessionRole`'s stance), so after a rollback below
  this wave the state cache, and a PWA's offline snapshot, read as no data until the next tick or frame.
- **D-9848** (`past-bodies-unlisted-too`): the list hides every Overlord body the designation does not hold, so a body that went live before
  a rebind or a retire is hidden as well as the failed starts: the body appears once, and such a row would read `coordinator`.
- **D-9849** (`overlord-body-by-project-and-title`): an Overlord body is told by the project and title its create gives it. Nothing durable
  lists every attempt's id: the designation row keeps the last attempt only, and the sequence's designation lines are pruned
  after 90 days. A body renamed by hand is listed again.
- `roll-filter-passes-overlord`: `server/src/coord/rollTarget.ts#rollTargetVerdict`'s coordinators filter refuses a child
  rather than anything but a coordinator, so the Overlord's body still reaches the roll's own `overlord` skip, as it did when it
  read `coordinator`.
- `designation-read-before-generations`: `fleet.ts` reads the designation once per assembly before the generations, so a
  failed generations read no longer skips it; the generation's answers are unchanged.
- `python-edit-slip`: one edit of `overlordStartSteps.ts`'s header was made by a script instead of the file tools (a process
  slip, reported); every later edit used the file tools.

## Mutants

Each guard was measured red with its own edit applied alone, then reverted. The cases at the tip: 3 in
`server/test/overlord-start-card-order.test.ts`, 14 in `server/test/overlord-fleet-rows.test.ts`.

| Mutant | Edit | Red cases |
|---|---|---|
| A1 | `createBody` types the first prompt again after keep-awake | 3 of 3 (order) |
| A2 | the lane skips the first prompt whenever the record answers at all | 2 of 3 (order; the deadline case rightly holds) |
| A3 | `pendingDeadlineOf` expires only after the deadline (`>` for `>=`) | 1 of 3 (the deadline case) |
| B1 | `FLEET_ROLES.overlord.sessionRole` back to `coordinator` | 5 of 14 |
| B2 | the assembly's role drops the designation (`sessionRoleOf(r.child)`) | 3 of 14 |
| B3 | `sessionRoleOf` ignores the place it is given | 4 of 14 |
| B4 | `fleetListed` hides nothing | 5 of 14 |
| B5 | an unread designation hides Overlord bodies | 1 of 14 |
| B6 | no designation row hides Overlord bodies | 1 of 14 |
| B7 | the body test ignores the title | 1 of 14 |
| B8 | the body test ignores the workspace (the project's main checkout) | 1 of 14 |
| B9 | the body test ignores the project | 1 of 14 |
| B10 | the `/ws/fleet` frame sends the whole assembly | 1 of 14 |
| B11 | the route's hook passes the answer through | 1 of 14 |
| B12 | the roll filter refuses anything but `coordinator` | 1 of 14 |
| B13 | every row's place reads `live` (a coordinator would read `overlord`) | 2 of 14 |
| B14 | an unread designation reads every row as `live` | 1 of 14 |

One equivalent mutant, not counted: `consoleListed` answering a failed read with no row (`{ kind: 'none' }`) instead of
`unmeasured` hides nothing either way.

## Waves left before Try again

0.
