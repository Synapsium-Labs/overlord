# Programme console: the stall alarm puts the fallback Abandon where it is shown

The design: `docs/superpowers/specs/2026-12-15-programme-console-design.md` §5.3 (the live chip: "what is stuck and why" is read
on the map itself), the operator's rulings of 2026-12-15 on stuck runs (Abandon run is a visible fallback; the coordinator
abandons and re-dispatches; nothing abandons on its own), and C5's plan (`2026-12-16-programme-console-c5.md`), which this
follows up.

## The gap

C5 offers Abandon run (and Reclaim, when the claimant reads gone) on a run that carries `RunSummary.stallEscalation`, in the run
drawer and on the Runs & claims row. Two things kept the frozen, dead and failed alarms from reaching it:

1. The server's table of which rungs count left `frozen`, `dead` and `failed` out, because each goes to the coordinator or to the
   operator and the stored detail does not say which. A run whose worker froze, died or failed carried no `stallEscalation`, so
   it offered nothing anywhere.
2. Where it was offered, it sat one tap deep: a ticket's live chip on the work map or the epic page opened the drawer, and the
   operator found Abandon there.

## What ships

1. **The table (server, L1).** `server/src/coord/stallEscalation.ts#STALL_FALLBACK_RUNG` (renamed from
   `STALL_OPERATOR_FINAL_RUNG`, which no longer says what it holds) adds `frozen` r1, `dead` r1 and `failed` r2. The other arms
   are unchanged: `quiet` r3, `asleep` r2, `limit-cap` r1, `dialog-cap` r1, `orphan-d` r2 offer it; `coord-ball`, `restarted`,
   `orphan-e`, `coord-deaf`, `mail-stuck`, `marker-unreadable`, `coord-blocked` do not. The table is total over the arms (a new
   arm is a compile error until it is placed) and `server/test/stall-escalation.test.ts` pins it whole, so adding or removing a
   verdict is red. The PWA decides nothing per arm: it reads the field through `fallbackActsOf` alone.
2. **The words say no recipient (PWA, L1).** `liveChipWords.ts#escalationWords`, the drawer's "no alarm" line and the fallback
   lead stop saying "told you" or "escalated to you", because for the three new arms the coordinator may be the one told.
3. **The chip carries the answer (PWA, L1).** `LiveChip.fallback` is `fallbackActsOf(run).abandon`, decided in `liveChipOf`.
4. **The affordance (PWA, L4).** A chip whose run carries the alarm has a secondary "Abandon run…" beside it, on the work map
   (`WorkMapTab.tsx`) and on the epic page (`EpicBody.tsx`). It opens the run drawer with `opensAbandon`, which starts at the
   existing abandon sheet (`AbandonSheet`, `POST /api/runs/:id/abandon`); the sheet's Keep it lands on the drawer. A run whose
   alarm lifted before the tap opens on the drawer instead. No second client and no second abandon path.
5. **Waiting on you.** The stall watch raises no Waiting on you item for a run (it mails and pushes), so there is no stall item
   to carry the affordance; nothing changes there.

## Deviations found

- **D-9877** (the fallback widens to the frozen, dead and failed arms' last rungs, whoever heard them). C5 left these arms out of
  the rungs that offer Abandon because each reaches the coordinator, or the operator when there is no claimant or coordination is
  paused, and the stored detail (`stall:<arm>:<rung>:<key>`) does not record which. The fallback does not need to know: the rung
  is the watch's last word that the worker froze, died or failed, nothing more is sent on it, and the coordinator still decides.
  So they offer Abandon as a secondary act whoever heard them, and the drawer's words name the arm and rung but never a
  recipient. "Orphaned" is covered twice: a worker read `orphan` is the dead arm's cause, and `orphan-d` already offered it. A
  frozen worker that comes back without moving its run keeps the alarm until the run's next move, as the quiet ladder's r3
  always has (the stamp stops at `lastMoveAt`).
