# Wave 374, unattended work U2: the turn-close check, and clauses 7 and 19 in the same bytes

Base: main `605f42e237` (#4840). The plan is `docs/superpowers/plans/2026-12-12-coordinator-unattended-work.md`, Wave U2,
Task U2-1. The design is `docs/superpowers/specs/2026-12-12-coordinator-unattended-work-design.md`, revision 2, §5, §5.1,
§5.2 and §12.1, with Figure 3 and Tables 6, 6b and 7. The operator's rulings that bind it are Q3 option C, Q1 (every
plan fully phased) and Q2 (a block names a ticket). No deviation number was needed; what the ledger should learn is
below.

## What landed

- **`ccd/coordinator-skill/references/turn-close.md` (new).** It covers:
  - where the check sits in a turn (Figure 3): only the operator's stop skips it; a soft renewal's handover note is
    written after it; a compaction is not a turn end; a hard renewal leaves the check to the next generation's first
    turn;
  - the five steps of §5.2;
  - the Q1 sentence, "Phase every unsequenced ticket, and declare the current phase if none stands.", with a
    candidate in no live phase named as a gap;
  - the six outcomes of Table 6, each with its evidence;
  - the next-work-is-a-ticket rule of §12.1;
  - how to answer an `unattended:` mail (§6.2 and §6.3).
- **Pointers.**
  - `decision-procedure.md` gains a closing section, "Before the turn ends: the turn-close check".
  - `wave-steps.md` gains the same heading right after "Keeping your own work state", which stays verbatim (D-9432).
  - `resume.md` gains §8, "The check a resumed coordinator owes".
- **The installer.** `ccd/install-coordinator-skill.sh`'s `REQUIRED_REFS` gains `turn-close.md`.
- **Clauses 7 and 19 (option C).**
  - Clause 7 reads "This session never polls. It ends a turn once no ready step waits on it; mail wakes it."
  - Clause 19's part reads "it dispatches each ready step and wakes on mail".
  - `SKILL.md` measured 25,825 bytes before and after the edit. No cap, budget or ratchet was edited.
  - The routing matrix's coordinator row and its second home in `2026-09-14-effort-model-routing-design.md` changed
    in the same commit, and they stay byte for byte identical.
- **Pins.**
  - The new `server/test/coordinator-turn-close.test.ts` was written red first. The first note claimed 19 failures,
    which was wrong: review 5929 measured 17 of 18 cases failing at 8c6e3f71f0 and 18 of 19 at 7edecac591, because the
    byte-neutral case compared typed literals and never went red (F5). Fix round 2 removed that case (F4). Measured
    after fix round 2: the file's 20 cases, run against the base tree's text (605f42e237, extracted into scratch), fail
    20 of 20.
  - In `coordinator-skill.test.ts`, exactly three pinned texts moved: the clause 7 and clause 19 literals in
    `CONTRACT`, and the third clause-19 `toContain`.

## What the ledger should learn

- **The mail-inbox census reads the new reference.** `mail-inbox-skills.test.ts` requires every paragraph that names
  `mail inbox` to say "run bare: no pipe, no redirect, no head or tail". The plan did not name this suite. The first
  wide run caught it before the commit, so step 1's read says it.
- **Tense: four things the reference names do not exist yet.** The in-wave Opus check of the reference against §5
  found that the first draft stated four later-wave facts in the present tense. The text now says which come later.
  - The handover note's `resume` field arrives with M1. The note now "names what the check left", with `resume`
    "once the note carries one".
  - The coordinator's own first prompt and the post-probe wake arrive with M2. Until then, a resumed coordinator runs
    the check unasked (`resume.md` §8).
  - The unattended-step lane arrives with U1, and its mail with U5. The reference says the lane comes in later waves
    and stays in shadow first.
  - No client verb reads back recorded blocks, and the card shows notes only. Step 1 therefore says to keep each block,
    with its wake, in the run's thread note. A later wave that adds a block read (or U4's ticket field) should update
    step 1.
- **Ticket kinds (spec §3.1).** The next-work rule now names kinds `work`, `task` and `bug`, and says that a
  `follow-up` ticket is never ready by itself. Without that, a coordinator obeying the rule could file next work that
  never reaches the ready list.
- **Q2 before U4.** Step 3's "sequence it" offers a carry now, and "once the call record takes a ticket" a block that
  names it. Fix round 1 (review 5919, F3) put the same hedge on step 2's **ready** ("once the call record takes a
  ticket, named by no live block"). U4 should drop both hedges when it adds the ticket column (the plan already lists U4
  editing this file).
- **Moving carries all of Table 2's facts (review 5919, F4).** Step 2's **moving** now names the run's own dispatch time
  beside the worker's own work, a turn in progress, and `merging` or `closing`.
- **The plan's clause-19 mutant sentence was wrong (slug `u2-third-clause-19-pin`).** The plan's Mutants paragraph
  says putting clause 19's old part back reds the third pin. At the first push it did not: that pin read the test's own
  `CONTRACT[18]` literal, not the file, and had been vacuous since before this wave. Fix round 1 (review 5919, F2) makes
  it read `SKILL.md` (`skill`), and the mutant now reds it. The plan stays unedited; the ledger should record that the
  sentence held only after the fix round.
- **`resume.md` §8 carries the same later-wave hedges (review 5919, F1).** The first push hedged the post-probe wake
  and the `resume` field in `turn-close.md` only. §8 now lists a revive, a renewal's first prompt or a compaction as
  what starts a resumed coordinator, says the post-probe wake will start one once it lands, and reads the `resume`
  field "once the note carries one". M1 and M2 should drop these hedges when they land.
- **The items read takes the caller's identity as flags (review 5929, F1).** The `items.list` row of `ccd/ccrc-api`
  names its caller in the query, as `--byId` and `--byUuid` flags, and the route answers 400 without them. Step 1 now
  writes `ccrc-api items list <slug> --byId <your id> --byUuid <your uuid>`, and a pin fails if the flags are missing.
- **A turn counts as moving only under the 2-hour ceiling (review 5929, F2).** Spec Table 2 (§3.5, case C29b) counts a
  turn in progress only while it is under `UNATTENDED_TURN_CEILING_MS`. Step 2's **moving** now says "inside a turn that
  began under 2 hours ago", and that an older turn counts for nothing. The Table 2 pin holds the ceiling.
- **The exact size is the byte-neutral guard (review 5929, F4).** The case that compared the old and new wordings'
  byte lengths read no file, so fix round 2 removed it. What holds byte neutrality is the new suite's exact
  `SKILL.md` size check (25,825 bytes) and `skill-size-ratchet.test.ts`, which reds on a one-byte mutant.
- **The third clause-19 pin reads `skillFile` (review 5929, F3).** Fix round 1 pointed it at `skill`, which is
  `SKILL.md` joined with the procedure sections. Fix round 2 reads `SKILL.md` alone, and the clause-19 mutant still
  reds it.

## Known limits

- **The ready summary is not the whole of spec §3.1 (review 5929, F6).** Step 2's **ready** leaves out §3.1's
  "planned by the coordinator" condition (source `plan`, or the phase names the ticket by its own key). It also leaves
  out the automatic-ticket, started-elsewhere, upkeep-epic and fleet-ticket exclusions. It ends by pointing at the spec,
  which the installed skill does not carry. A coordinator that reads only the reference could therefore count a
  worker-filed ticket under a whole-epic phase reference as ready. Once the server's ready list lands, it is the reader
  of record.
- **Two type checks stay unmeasured in the review's session (review 5929, F7).** In the test slice,
  `typecheck-tests.test.ts` cannot load the PWA package's compiler. The tests' own type check was killed there by the
  slice's memory cap. In this worker's session that type check ran clean, and the PR's checks are the arbiter.

## Mutants

Each mutant edited one file in place and ran its named case through `ccrc test`. The file was then restored from a saved
copy, checked with `cmp` and its sha256. All were killed:

- **Reference sentences.** Deleting each pinned sentence of `turn-close.md` reds its case. That covers the five steps,
  the Q1 sentence, the gap, a Table 6 row, the prose-is-not-evidence line, the operator's stop, the handover-after-check
  line, the next-work rule, the no-reply line and `never stall:`. After the review fixes, the two new pins (the
  unasked-until-M2 line and the ticket kinds) were killed the same way.
- **Pointers.** Deleting each of the three pointer sections reds its pointer case.
- **Clause 7.** Putting the old wording back reds "carries all twenty-five clauses verbatim" and the new suite's
  `SKILL.md` case.
- **Clause 19.** Putting the old part back reds "carries all twenty-five clauses verbatim" and "is the nineteenth
  clause". After fix round 1 it also reds the third pin, "never holds the turn open on its own children" (1 failed,
  294 skipped).
- **Fix round 1's pins.** Both new cases were red first against the first push's text: the `resume.md` §8 later-wave
  case and the moving-and-ready case (2 failed, 19 passed).
- **Fix round 2's pins.** The extended pins were red first against fix round 1's text (2 failed, 18 passed). The
  five-steps case failed on the missing `--byId`/`--byUuid` flags, and the Table 2 case on the missing 2-hour ceiling.
  With clause 19's old part put back, the third pin, now reading `skillFile`, still reds (1 failed, 294 skipped). After
  restoring, `SKILL.md` matched its saved copy with `cmp` and had the same sha256.
- **The routing matrix.** Putting its old sentence back reds the new reference pin and the two-homes pin.
- **The routing spec.** Its row left unedited reds `routing-references.test.ts`'s "one table, two homes".
- **The installer.** The `REQUIRED_REFS` entry removed reds `wrapper-roster-fixture.test.ts`'s I8.
- **Size.** One byte added to clause 7 or to clause 19 reds `skill-size-ratchet.test.ts`'s cap case and its
  "no file grew past the bytes of the clauses this branch adds" case.

## Runs

- **Six named suites.** `coordinator-skill`, `coordinator-skill-autonomy`, `skill-size-ratchet`,
  `routing-references`, `wrapper-roster-fixture` and the new suite were green on their first run after the
  implementation.
- **The wider guards, green on the final text.** `anchors`, `deviation-refs` (after a fetch), `topology-clean`,
  `citations`, `mail-inbox-skills`, `ccrc-api-closed`, `resume-reclaim-l0`, `dead-coordinator-prose`,
  `item-text-guidance`, `coordinator-plan-reference` and the other suites that read the references.
- **The tests typecheck.** `tsc -p test/tsconfig.tests.json` is clean.
- **`typecheck-tests.test.ts` cannot run in the test slice.** The slice's checkout has no `typescript` for the PWA
  package, so the PR's checks are its arbiter.
