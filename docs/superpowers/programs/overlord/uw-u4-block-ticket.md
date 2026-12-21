# Coordinator unattended work, U4-1: a block can name a ticket (wave 383, run 6040)

Spec: `docs/superpowers/specs/2026-12-12-coordinator-unattended-work-design.md` (§3.3 second bullet, §4.1, Tables 5 and 9,
§12.2). Plan: `docs/superpowers/plans/2026-12-12-coordinator-unattended-work.md`, Task U4-1. The coordinator issued
a block of four deviation numbers for this wave. None was needed: the departures below are named by slug, and the four
numbers go back unused (the wave-done mail names them, so no tracked file raises the ledger's floor with them).

## What was built

- **The call record takes a ticket.** A `block` call may carry `"ticket": "<key>"`, a key of its own programme's plan. The
  body parser (`coordCalls.ts#callBodyOf`) refuses a ticket on any other class, a value that is not a plan key, and a
  block that names both a run and a ticket.
- **One column.** `coordinator_calls.ticketKey` (NULL for every other call and for every row written before). Its one
  writer is `coordCallsStore.ts#insertCall`.
- **The door checks the programme and writes the act in one transaction.** `coordCallsStore.ts#recordCallTx`, reached
  through `CoordStore.recordCall`, refuses a ticket the programme's plan does not hold (or holds put back) with `unplanned`,
  which the route answers 403 `not-your-programme` with a detail, and writes nothing. Otherwise it stores the call and, for
  a block that names a ticket only, writes a `block-ticket` plan act under the caller, in the same transaction.
  `planActStore.ts#PLAN_ACT_KIND_MAP` gains the kind. `firstMoveSince` reads the act as a move on a scope that holds that
  ticket, with no change to the reader.
- **That ticket alone waits.** The lane (`unattendedLane.ts#ticketFactsOf`) fills `blockedTickets` from the live
  programme blocks that name a ticket. A failed read is unmeasured, never "no blocks". A block that names no ticket still
  suspends the programme, and a ticket block does not. The decider (U1's code, unchanged) classes the ticket `deferred`
  and ends its open episode exactly `not-ready:deferred`, with no rung. When the block is woken or lapses, the ticket reads
  ready again and a new episode opens.
- **The reading of the live blocks** is `unattended.ts#blockScopeOf`, typed by shape, so the lane imports nothing of
  the call record and the lane's import census is unchanged.
- **The reference and the help text.** `turn-close.md` loses its "once the call record takes a ticket" hedges, and step
  3 names the call. `ccd/ccrc-api`'s usage gains two lines for `calls record` with a ticket. The contract clauses are
  unchanged.
- **Rings and scans.** `coordCallsStore.ts` and `linkingStore.ts` declare Ring L3, context C5 in their headers, as
  `planStore.ts` does: the call store now loads a value from `planActStore.ts`. `mail-routes.test.ts` admits the one plan
  move word `block-ticket` in `coordCallsStore.ts`, the act's second writer file; any other move word quoted there still
  goes red (review 6056 F4).

## The migration slot

Positional entry 179 on this branch (`user_version` 178 to 179), after `main`'s 177 (D-9772's
`mail_runless_by_subject`) and 178 (run 6033's `admission_wake_mail`, #5033), each absorbed by one merge when the branch
conflicted. Kit wave 17's `flow_pin_moves` is the other open migration; the land order puts it at 179 and this entry at
180 unless this one passes review first, which the coordinator rules. Whoever lands later renumbers. The pins that move by
one entry: `coord-db.test.ts`'s version, `migration-slots.test.ts`'s `NEWEST_SLOTS` (zero-indexed, so 178),
`limit-samples-store.test.ts`'s distance (now 54), and the undo chains in
`limit-samples-store`, `overlord-autostart-store` and `overlord-consent-store`. `run-close-switch`'s chain drops the
table whole and is unchanged.

## Mutants

Each mutant was one edit to a copy-checked source file, run against `coord-calls-ticket-block`,
`stall-unattended-decide` and `stall-unattended-gate`, then restored and compared byte for byte.

| Mutant | Result |
|---|---|
| The door's programme check removed (`recordCallTx`) | red, 3 tests |
| The defer applied to every ticket (`blockedTickets.size > 0`) | red, 1 test (the decider's U4-1 case) |
| The lapse ignored (`liveProgrammeBlocksOf` keeps every unwoken block) | red, 2 tests (the lane case, gate C9b's lapse) |
| The end word changed (`unattended.ts#episodeSteps` ends a not-ready episode with the `progress` prefix for `not-ready`) | red, 10 tests, re-measured in review fix round 1 over the same three files: seven decider cases (every not-ready end, U4-1's `not-ready:deferred` case among them) and three gate cases (both C9b cases and C25) |
| The act written outside the transaction | red, 1 test |
| The act written for a block that names no ticket | red, 1 test |
| The programme read takes every live block (`unattendedLane.ts#factsOf`: `.length > 0` for `blockScopeOf(...).programme`; review 6056 F1) | red, 1 test (gate C9b: a block naming `ta` does not suspend the programme) |
| A failed block read reads as no blocks (`unattendedLane.ts#ticketFactsOf`: an empty set for `return none('liveProgrammeBlocksOf')`; review 6056 F2) | red, 1 test (the lane case whose block read throws) |

Review 6056 measured 4 red tests for a different end-word mutant, the class word `deferred` renamed in
`shared/unattended.ts#UNATTENDED_CLASSES`: that one reaches only the deferred ends (the decider's two and both C9b
cases), where the row above changes every not-ready end. Each mutant in the last two rows was run on its own.

## Departures, by slug

- `block-ticket-case-home`: the plan puts the `firstMoveSince` case for a `block-ticket` act in
  `coord-plan-act-record.test.ts`. Another run holds that file, so the case lives in the new
  `coord-calls-ticket-block.test.ts`, and that file gets the kinds pin only.
- `block-ticket-no-run`: the plan leaves open a block that names a run and a ticket. The parser refuses it: a ticket held
  by a run is never ready, and the programme's blocks are read with no run.
- The spec names the column `ticketId`, and the plan `ticketKey`. The plan governs: the column holds the key the decider
  keys on, and the plan act carries the numeric id the door resolves.
- The help text the plan names did not exist, so two `usage()` lines were added.
- The plan does not say where the lane reads which tickets the live blocks name. `blockScopeOf` lives in `unattended.ts`,
  so the lane's import census, which forbids the call record's modules, holds unchanged.

## Known limit: an older server stores a ticket block programme-wide

A server from before U4-1 reads a call body's named keys only. It ignores `"ticket"` and answers 200, storing a block with
no ticket, which suspends the whole programme instead of the one ticket asked for. The client gates `calls record` on
`calls-v1` alone, which an older server already advertises, and no capability names the ticket field. The rollout moves
the fleet box first (the client and the new `turn-close.md` text), so the window is real. The coordinator accepted it
for the rollout (review 6056, F3): it fails closed (more waits, never less), it is bounded by the block's own lapse, and
nothing delivers live until U5. No capability is added here. Follow-up: `uw-calls-ticket-cap`.

## Waves left

After U4, 6 waves at most (R1, C1 in order 5 beside this one; C2, U5; A1; U6), so 6 to 7 counting this one.
