# Coordinator unattended work, revision 2: renewal keeps momentum (wave 367, run 5838)

Spec: `docs/superpowers/specs/2026-12-12-coordinator-unattended-work-design.md` (revision 2). Plan:
`docs/superpowers/plans/2026-12-12-coordinator-unattended-work.md` (its header, waves table, wave sections and deviation
entries). The coordinator issued D-9612, D-9613 and D-9614; each is defined in the plan's "Deviations found" in this
pull request. This is a design wave: no code changes.

## What changed

- **The diagnosis** (spec §1.3, new): every point of the operator's steer read on `main` and cited by symbol. A renewal
  holds deliveries, asks for a handover in words that announce an ending (or, on a hard trigger, asks for nothing),
  types a first prompt that is a second closed task, and on `probing` to `active` releases deliveries and nothing more. A
  failed walk returns to `active` with a hold-off and no wake. Every start (swap, restart, wake) is minted at `carded`
  and gets the same first prompt. Compaction, which keeps the turn in flight, is refused for coordinators, and the
  coordinator's compact point sits above its hard cap. The idle compaction's nudge does not reach a coordinator: ccd's own
  `/compact` gets none, and the coordinator's profile turns Claude Code's idle compaction off while its route carries a
  compact window.
- **Compaction first for coordinators** (spec §9, new; Q4 and Q5): the PreCompact arm allows it, the compact point moves
  ten points below the hard cap, two soft rows leave the coordinator's list, and `wave-boundary` and `new-install` wait
  (two hours at most) while ready work is unheld. The Overlord keeps C39. §9.5 says how the approved Overlord spec is
  amended and what the ledger owes.
- **A renewal that carries work** (spec §10, new): the card's next-steps block (last on the card, built from `resume`,
  threads, notes, and the ready list once it exists), the handover note's `resume` field and a reworded coordinator ask,
  a continuing coordinator first prompt (workers and reviewers under Later, with the reason), and a typed continue nudge
  after the probes pass and after a failed walk.
- **Every wake carries the ready list** (spec §11, new), each carrier inside its existing ceiling. The typed mail nudge
  is unchanged, and the inbox carries the count.
- **Plans say what is ready** (spec §12, new): Q1 now recommends one declared current phase; Q2 recommends a block that
  names a ticket as the only record besides a carry that says "this waits".
- **The turn-close check** (spec §5.1): revision 1's "check owed by the next generation" exit is removed. Only the
  operator's stop skips the check; the handover note is written after it.
- **Q3 re-argued** (spec §5.3, Table 6b): recommend rewording clauses 7 and 19 (+47 bytes, a budget raise from 16,950
  to 16,991), because a compaction re-attaches only the contract, and both clauses say a dispatch ends the turn.
- **Acceptance** (spec §13, new): R1 time to resume by start kind, R2 turns ended with ready work, R3 health beside them.
- **Decisions:** D1 to D13 are kept as written. D14, D15 and D16 are amended, and D17 to D25 are added.
- **Plan:** new waves M1, M2 (absorbs U3), C1, R1, C2 and A1, in seven orders. Everything that edits `renewalFeed.ts`,
  `renewalActs.ts` or the renewal tests (M2, C2) waits for #4799. Waves left: 11 to 12.

## The design lenses

Three lenses read the draft (false positives; fit with owners and rings; whether the renewal and compaction claims hold
in code), and a second reader tried to refute each finding. What survived is folded in:

- **The size ratchet has no door for a rewrite:** it allows growth only for an appended clause, so option B also adds a
  named list of reworded clauses. The budget raise is 41 bytes, and the file cap's is 47.
- **ccd's own compaction starts no turn** (550 of the 706): "compaction keeps momentum" holds inside a turn only, and
  the continue nudge now also follows ccd's compaction. The idle nudge's absence for coordinators is conditional on
  the route carrying a compact window.
- **The wake** is decided in L1 (`wakeOwed`), shares the idle nudge's hold vocabulary, reader and kill switch, keeps a
  durable once-only record, stops under a programme-wide hold, skips a session that already acted, reads idle through
  `drainVerdict`, and also follows a late proof. An unproven `back()` (a degrade) carries none.
- **The ready list marks suspended steps**, and the wake, the soft wait and R2 count only unsuspended ones (a new
  `suspendedBy` column, one writer).
- **The soft wait** is read in `softInputsOf`, applies to two rows only, runs before the on-schedule early start, and
  records why an unmeasured read does not wait.
- **`resume`** passes through the three places that rebuild a note today, and leaves Next steps after the first act.
- **The no-current-phase line** moves to R1, beside the ready list, through the work map's reader.
- **`ready N`** sits outside the counts the Overlord's delta shares, and the inbox gets an additive field and a client
  change.
- **The resumption rows** have one writer, the lane. R2 drops "explained": a recorded explanation is itself an act.
- **C1 waits for #4799**, whose simulator sets hold the coordinator's rows. Its floor keeps `compactThresholdFor` above
  ccd's lower bound.
- **Refuted:** an operator-recency guard on the wake. The wake is idle-gated and one-shot, and an operator message in
  flight is a queued delivery.

## Measured for this wave (2026-12-12)

- Fleet box, top-level sessions, seven days, from the hook's own journals (read only): 706 compactions (550 typed by
  ccd, 156 by Claude Code); 7 proactive compactions refused; `steered` on 0 of 706; the graph card served on 45. The
  readable transcript folders held 59 fresh conversations across 23 sessions. The journals do not record the role, so
  the figures mix coordinators with plain sessions.
- The largest plan on the fleet (`plan show`): no phases, 238 not-started tickets (none with a `reason`, 3 with a failed
  last run), 169 done.
- The coordinator contract ends at 16,944 of 16,950 bytes (the ratchet's own comment). The coordinator's compact text
  is 496 characters, and 573 with the proposed clause.

## What could not be measured

- **The share of renewals among starts.** No door exposes the generation rows (the renewal lane says so itself), and
  `coord.db` is on the server box. Swap landings, restarts and wakes cannot be told from renewals on the fleet box.
  §13's measure reads the rows inside its own lane.
- **A long-lived coordinator's generation number.** Reading another session's card records a card read for it, and a
  matching read moves a `carded` generation on, so this wave did not read one.
- **That most next build work lived only in the ledger's prose queue.** The runs list does not show a run's ticket, so
  this was not re-measured.
- **The revised Figure 3 and the new Figure 4 on a rendered page.** Each block's syntax was checked by reading only.

## For the ledger

- D-9612: the brief's three premises that `main` reads otherwise (note cap 500, trigger classes, 238).
- D-9613: no health gate on compaction, with the measurement.
- D-9614: compaction first needs the compact point below the hard cap.
- The Overlord spec amendment (spec §9.5) is owed by wave C1 as a spec modification on the programme's ledger, ruled by
  the operator (Q4).
