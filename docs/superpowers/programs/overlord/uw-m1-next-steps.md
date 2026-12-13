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
- **Process slip (review 5906 F9).** An implementer subagent changed one line of `server/src/continuity/card.ts` with
  `sed -i`, against the plan's file-tools rule. The resulting text was reviewed and is in the M1-2 commit. Recorded here
  for the ledger, as the coordinator ruled.
- **A trailer that git does not parse (review 5906 F10).** Commit `2aff131b64` (M1-3) has no blank line before its
  `Co-Authored-By` line, so `git interpret-trailers --parse` finds no trailer there; the other commits parse. The ledger
  guard reads only the head commit, so nothing was red. The commit is not rewritten (no rebase, no force-push).

## Review round 1 (review 5906), the coordinator's rulings

- **F1, no overloaded null.** When the checkpoint or notes fact is unmeasured, the Next steps block says it could not
  read it, and its "nothing recorded" line names only what was read. Cases: both facts unmeasured, and each alone.
- **F2, one clock.** The lead's `from` bound is the live generation's start row's `receivedAt` (the server's clock,
  read by `startById` from the generation's `startId`), never the hook's `startReportedAt`; a compaction's time is its
  `receivedAt` too. A start row that is gone or unreadable makes the lead unmeasured. Case: a hook clock 1,000 ms behind.
- **F3, the plan's rule holds.** The carry's upsert updates only a reference not already carried to the same phase, and
  the epic and ticket drops update only from a state that is not already `dropped`, so a repeated or raced call changes
  no row and records no act. Cases: a repeated carry, and a repeated ticket and epic drop through the writer.
- **F4, no window.** The lead's first compaction is read by its own query (`continuityStore.ts#firstStartSince`, with
  its `CoordStore` delegate), not within the newest 50 starts. Case: sixty starts after the first compaction.
- **F5, one reader.** `mapHandoverText` now goes through `readHandoverNote`, which maps every free text with its field's
  cap, and the verdict's field-cap check is derived from it, so a new free text is one edit, in the reader. The
  mutation floor's H1 and H2 now mutate that derived check in `notes.ts` (dropped, and loosened by one); H3, the cautions'
  own check, went into the reader with the per-field list, where the notes cases pin each cap.
- **F6.** `nextStepsSections`' comment now says what the code does: past the budget the threads' line is itself held to
  the budget and cut with the cut announced, and the checkpoint line the resume points at is a ranked section.
- **F7.** `writePhaseRef` throws when the phase row that names an act's programme cannot be read, so the change rolls
  back rather than committing without its act. Case: with the foreign key off.
- **F8.** A case at the block's byte budget exactly and one byte past it, and the gather's two filters (another session,
  before the start) each in a case of its own, each checking that its act was recorded.
- **F11.** The census admits the plan move words only while no coordination file but `planActStore.ts` and
  `planStore.ts` quotes them. `planStore.ts` is the second home because each plan writer there names the kind it records.

## Review round 2 (review 5916), the coordinator's rulings (call 5413)

- **F1, the compaction clock pinned.** Two cases: a compaction reported before the start but received after it ends the
  lead at its `receivedAt`, and one reported after but received before does not.
- **F2, the doors' attribution pinned.** A route case per plan door (`plan ticket-done`, `plan phase-ref`) reads the
  stored act and asserts its session is the caller.
- **F3.** D-9633's "What M1 reads" now names the start row's `receivedAt`.
- **F4, the lead's programmes.** The lead reads acts in the card ledger's programmes only, as D-9633 says;
  `leadMoveOf`'s comment and the plan's M1 wording now say so, and a case shows an act in a programme outside the
  ledger does not end the lead. The spec is not edited. **For R1:** revisit this scope when R1 stores a start scope.
- **F5.** The two departures (the drops and the carry change state only; the second `store.ts` delegate) are D-9634.
- **F6.** `trimCard` puts its notices (the left-out line, and the over-budget line) before the closing Next steps block,
  so the block is the last thing on a trimmed card too. Case on both of `trimCard`'s paths.
- **F7.** The "now sit under the checkpoint line" sentence is printed only when the checkpoint was read with a handover
  note. Cases: no checkpoint (a swap's mint), a checkpoint without a handover, and an unread checkpoint.
- **F8.** A lead ended by a move is worded "your first plan or run act" until R1 stores a scope, on the card and in the
  shared lead-end vocabulary.
- **F9.** `planActStore.ts`'s header now says the reader reads `plan_tickets` for an `epic-dropped` act. **For R1, not
  fixed here:** the scoped reader matches `ref-added`, `ref-removed` and `carry` by `ticketId` only, so adding or
  removing a whole-epic reference (its act's `ticketId` is null) that covers a scoped ticket is not a move, while
  `epic-dropped` is matched through the ticket's epic. It is inert under `UNSCOPED`; R1 inherits it with the scope.
- **F10.** A case with 120 threads pins that past the budget the threads' line is cut at the budget and the cut is
  announced.
- **Advisory for later (no change here):** F11, the census's two-file home admits a third file without notice, and a
  refusal code in `planStore.ts` spelled like a move word would pass; exported kind constants in the writers would shrink
  the home to `planActStore.ts` alone. And the handover per-field caps now live in `shared/continuity.ts`'s reader, while
  every handover mutant set targets `notes.ts`, so a mutant set whose module is `shared/continuity.ts` would floor the
  reader's per-field caps.

