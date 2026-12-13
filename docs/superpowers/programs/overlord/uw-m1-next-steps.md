# Wave 371 (coordinator unattended work, wave M1): the next-steps block, `resume` and the plan act record

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave M1,
Tasks M1-3, M1-1 and M1-2, in that commit order. Spec: §10.1 items 1 and 2, §10.2's field, §13's plan act record.

## What landed

- **M1-3, the plan act record.** `coord.db` migration 172 (slot index 171) adds `coord_plan_acts`, indexed on
  (`session`, `at`). Its one writer is `planActStore.ts#notePlanActInTx`, called inside the plan writers' own
  transactions (`applyPlanChanges`, `writePhaseRef`, `markTicketDone`) and only when the recorded statement changed a
  row. `writePhaseRef` and `markTicketDone` take a required `by`, and the two plan doors pass the owner-checked caller.
  Its one reader is `planActStore.ts#firstMoveSince`, held to a span's steps by `moveScope.ts#moveScopeOf` or read
  unscoped through `UNSCOPED`. `CoordStore.firstMoveSince` is its one delegate.
- **M1-1, `resume`.** `HandoverNote.resume?` (at most `NOTES_CAP.chars`, status words dropped). The route, the verdict
  and the store's read-back share one reader (`shared/continuity.ts#readHandoverNote`, with `handoverNoteFrom` for
  the store) and one text mapper (`mapHandoverText`). `CardHandover.resume?` is mapped in `cardFacts.ts`.
- **M1-2, Next steps.** `CardFacts.nextSteps?` (`CardNextSteps`: the generation's start and the lead's end), gathered
  for the coordinator renderer only. `card.ts#nextStepsSections` draws one kept, fenced section, last, after the
  history line. The checkpoint section opens its handover block with the `resume` line.

## Deviations

- **D-9632 and D-9633 are defined in the plan's "Deviations found" section.**
- **The third number issued for this wave is unused.** It is not written here as a reference, because a tracked
  reference above the ledger's high-water would seed the floor (`deviation-refs`).

## For the ledger

- **Migration slot.** 172 is taken. U1's episode tables take the next free one.
- **`UNSCOPED`'s only caller is `cardFacts.ts#leadMoveOf`.** R1 replaces it with the stored start scope and removes
  `UNSCOPED`, as the plan says.
- **Repeated drops.** A ticket or epic drop records an act whenever its UPDATE changed a row. The drop statements have
  no state guard, so a drop of an already dropped row would record a second act. No door builds one: every epic and
  ticket drop is built by `planPolicy.ts#dropEpicInto`, which the epic door calls only for an epic that is not already
  dropped and the put's diff skips for one stored as dropped, and its tickets drop only while live (`dropsWithEpic`). So this is noted, not guarded.
- **Process slip.** An implementer subagent changed one line of `server/src/continuity/card.ts` with `sed -i`, against
  the file-tools rule. The resulting text was reviewed and is in the M1-2 commit.
