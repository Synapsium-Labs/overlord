# Overlord: the lane passes the stay's tail (wave 399, run 6337)

Ticket `renewal-tail-lane-wiring`, epic `follow-ups`. Wave 396 (#5223) made the renewal's degraded standing check tail-aware
in its deciders only, because wave 395 held `generationsLane.ts`. Wave 395 (#5225) has landed, and this wave wires the
deciders into the lane, closes what review 6318 carried to the wiring, and keys arm 3's log line by the item's head.

## In short

- **Task 1.** `generationsLane.ts#itemStandingOf` reads the stay's tail (`renewEpisodeBefore` at or before the stay, then
  `renewCallsOf` of that episode) and passes it to the deciders. The lane's step reads its `about` through
  `newestAnswerAbout`. Arms 1 and 2 are closed in production for both roles, proven end to end by four lane cases.
- **Task 2 (review 6318 F2).** `degradeStayTailed` answers three words, `tailed`, `untailed` or `unread`. On `unread` the
  lane plans no standing raise for that generation on that pass and logs one `ccrc-server: generations: …` line; the next
  pass that reads the tail decides.
- **Task 3 (review 6318 F1).** A lane case pins the path that can be built (path 1 below) as the lane answers it today.
- **Task 4 (review 6318 F3).** One reader of the newest answered try: the lane's inline copy is gone.
- **Task 5.** Arm 3's log line is printed once per generation and item head, so exit 6's own line still prints after a
  degrade's.
- No migration, no schema change, no new `ccd` verb, and none of the files the brief fenced is edited.

## Where the shipped code differs from wave 396's note

The note's hunk was cut before wave 395 edited `generationsLane.ts`. Re-cut against `origin/main` at this wave's base:

- The import block and `GenerationsCoord` are where the note put them, unchanged by wave 395 in the lines the hunk touches,
  so its import lines apply as written. In the `Pick`, `renewEpisodeBefore` goes on its own line under a wave 399 comment,
  after `degradeStaysOf`'s (`renewCallsOf` was in it already).
- The step's `about` line (`generationsPass`, the clearing calls) is unchanged too.
- `itemStandingOf` is as the note quotes it. Its return type changes here (task 2), which the note's hunk did not do: it
  answers the standing or the failed read with its detail, and its one caller logs the failure and plans nothing.

The hunk's two store reads exist (`renewEpisodeBefore`, `renewCallsOf`); no store, schema or port file changed.

## Task 1: the lane hunk and its cases

`itemStandingOf` (L4, read only) reads the noted stays, then the tail, then asks the deciders (L1) as wave 396's note set
out: `degradeItemOwed(raiseAfter, streak, tailed)`, `degradedStayItemStands(…, { n, stayAt, since, tailed })` and
`degradedItemStanding({ …, tailed })`. `tailed` is true for the word `tailed` alone. The episode is read at the millisecond
after the stay's entry (`g.enteredAt + 1`), since a degrade can be written in the millisecond its renewal began.

The four lane cases sit in `continuity-renewal-acts.test.ts`, in the wave-363 `describe`, as the note gave them:
`wave 396, arm 1 (overlord)`, `wave 396, arm 1 (coordinator)`, `wave 396, arm 2 (overlord)`, `wave 396, arm 2
(coordinator)`. Red first, measured on this wave's first commit (the lane not yet wired), for both roles: arm 1 fails on the
assertion that its one item's title starts with the tailed head (a plain item is raised), and arm 2 on the assertion that
two items stand (one does, since the earlier stay's plain item hides exit 6). With the hunk they pass.

## Task 2: the tail read is three-valued (review 6318 F2)

`renewalFeed.ts#StayTail` is `'tailed' | 'untailed' | 'unread'`, and `degradeStayTailed` answers it:

- `unread` when the episode read failed, or the calls read failed (whatever the other read said);
- `untailed` when there is no episode before the stay (no walk claimed a call), when a noted stay of the generation lies
  between the episode and this stay, or when the newest answered try is not exit 6;
- `tailed` otherwise.

The lane carries `unread` as its own word to the one place that acts on it: `itemStandingOf` answers the failed read with
its detail, and the pass calls `fail('generations', …)` with `generation <id>'s standing raise waits for the next pass, and
nothing is planned for it`, as its sibling reads in `generationsPass` do, and plans no standing raise for that generation on
that pass. The whole standing re-plan waits, not only the raise: that re-plan also notes a stay the act never noted and
mails the session its degrade notice, for every role, a role with no item home included, so those wait the pass too (review
6342 F4). The rest of the generation's walk on that pass (its PreCompact field) goes on, since it reads neither. The
deciders downstream keep `tailed?: boolean`, so `unread` never reaches them and
their absent-tail answers are `main`'s (wave 396's 16-combination case is green and unchanged).

Red first: `wave 399, review 6318 F2 (overlord)` and `(coordinator)`: exit 6 degrades, the degrade's raise throws once, and
the episode read fails on the first pass after. Measured on this wave's first commit, both roles fail on the first
assertion that can see it, that no `raise-item` is planned on that pass (one is: the plain standing raise, which would then
stand for the stay for good). With this wave, the first pass plans no raise and logs once, and the next pass raises the
tailed item with exit 6's words.

**The streak read waits too (review 6342 F1).** A failed streak read in the lane (`degradeStaysOf`) used to answer a plain
standing, so the act's own streak read a moment later could raise a plain Overlord item in the stay (its item is owed at
the first stay), which then stood for a stay that followed exit 6 for good. `itemStandingOf` now answers that failure as
it answers an unread tail: the pass logs it through `fail()` and plans no standing re-plan for that generation. The lane
case `wave 399, review 6342 F1 (overlord)` fails the lane's streak read on the first pass after a lost raise (the act's
read still answers) and asserts no raise that pass, one log line with the read's detail, and exit 6's tailed item on the
next pass. Red first: without the change it fails on the assertion that no `raise-item` is planned on that pass. It is
the Overlord's alone: a coordinator's stay there is one of a streak of 1, below its item's streak, so no plain raise
follows either way.

## Task 3: review 6318 F1, pinned

Once wired, a stay can read as tailed when its own degrade did not follow exit 6, in two narrow paths:

1. **A proven generation's exit 6 went back to `active`, and its next walk was degraded before it claimed a call, by a
   lasting refusal before the call, with that degrade's own raise lost.** The newest episode at or before the stay is the
   earlier walk's, whose answer was exit 6, and no stay lies between. Only the Overlord reaches it: the lasting refusal
   before the call is the Overlord's write-set step (`beforeRenew`, which `renewalActs.ts` asks for the Overlord only), and a
   coordinator's walk has no other way to degrade a proven generation before a call (a proven generation's `draining` or
   `checkpointed` deadline goes back to `active` or on to `clearing`, and a degrade out of `clearing` needs the first half,
   which only an answered call sets; a `carded` degrade is a new generation, with no episode of its own). The Overlord's
   plain degrade is raised in the stay at once (`raiseAfter` 1), which stands for a tailed stay, so the raise must be lost
   as well. Pinned by the lane case `wave 399, review 6318 F1 (a known limit, pinned as the lane answers it)`: the standing
   raise is the tailed one, beside exit 6's own item.
2. **An earlier stay of the generation, between the episode and this stay, whose note was never written.** The stays read
   between them are the noted ones. This needs an unproven generation (one degraded already) that is degraded again before
   it claims a call (a `draining` deadline or a disarm), after an earlier stay whose act never noted it: the act's note was
   lost (a crash or a failed write), and the stay ended before a standing re-plan could note it (a hard due in the next
   pass's walk). Unlike path 1 this one does not need a lost raise for a coordinator short of its streak, since no item is
   raised in that stay; it needs the lost note. Not built as a case: the note's loss has to fall between the act and the
   next pass, which the lane cases cannot place without a store fake for `degradeStaysOf` that drops one row, and the
   decider case `wave 396: the tail is the newest answered try …` already pins the read (no noted stay between, tailed).

In both, the standing raise says the unit stopped, which is true of the generation since that exit 6 but not of the later
degrade's cause. The schema-free fix the review asks about (the tail also requires that the generation's last change after
the episode was a degrade) is not built: a coordinator cannot reach path 1, and path 2 needs a lost write; both are kept as
known limits.

## Task 4: one reader (review 6318 F3)

The lane's inline `itemAboutOf([...tries].reverse().find(…))` is replaced by `newestAnswerAbout(tries)`. A grep of
`server/src` for `reverse().find(` next to `answer` finds `newestAnswerAbout`'s own line only. `newestAnswerAbout`'s doc comment
names both of its readers, the step's `about` and the tail.

## Task 5: arm 3's log line

`renewalActs.ts#raiseDegraded`'s `once` memo was `none:<genId>`: after a degrade's line, exit 6's own line for the same
generation was never printed, and with no item home that line is the only place exit 6 is reported. It is now
`none:<genId>:<head>`, the head the item would have carried (`renewalItemHead`). `raiseStreakItem`'s memo keeps
`none:<genId>`: a plain degrade reaches only that path, so the keys never meet. Red first: the case `wave 399, arm 3` in
`sim/renewalActSets.ts`'s `raiseActCases` fails on the base (one line, not two).

## Review 6318, closed or kept

| Finding | Now |
|---|---|
| F1: a stay can read tailed when its degrade did not follow exit 6 | **kept, pinned**: path 1 by a lane case, path 2 stated (task 3) |
| F2: the tail read is two-valued | **closed**: three words, the lane waits and logs on `unread` (task 2) |
| F3: a second copy of the newest answered try | **closed**: the lane reads `newestAnswerAbout` (task 4) |
| F4: arms 1 and 2 are unproven end to end | **closed**: the four lane cases prove them, and a pass whose streak or tail read fails waits instead of raising a plain item (fix round 1, `wave 399, review 6342 F1 (overlord)`); the `tailCases` in `sim/renewalActSets.ts` are named and commented as the deciders' composition, not the lane (fix round 1) |
| F5: "five `continuity-generations-*` suites" | **corrected**: four suites (`-lane`, `-of`, `-org`, `-store`) plus `sim/generation-day` |

## The mutation table

No mutation floor suite reads `generationsLane.ts`, so the lane's mutants are recorded here, measured by hand against
`continuity-renewal-acts.test.ts`. The deciders' and the act's are in the floor sets in `sim/renewalActSets.ts`
(`renewalFeed.ts#degradeItemOwed` and `renewalActs.ts#raiseDegraded`), which the floor suite runs; neither floor moved.

| Mutant | Where | Killed by |
|---|---|---|
| the episode read at the stay, not the millisecond after (`g.enteredAt + 1` → `g.enteredAt`) | lane, `itemStandingOf` | all four arm cases (`wave 396, arm 1` and `arm 2`, both roles), and both F2 cases |
| the `unread` wait removed (the failed read decided as no tail) | lane, `itemStandingOf` | both F2 cases (`wave 399, review 6318 F2`, both roles) |
| the streak wait removed (a failed streak read planned as a plain standing, as before fix round 1) | lane, `itemStandingOf` | `wave 399, review 6342 F1 (overlord)` |
| TL5 a later walk's degrade keeps the tail (re-anchored to the word `untailed`) | floor set, `degradeStayTailed` | the tail cases |
| TL7 a failed read reads as a tail (re-anchored: `unread` → `tailed`) | floor set, `degradeStayTailed` | the tail cases |
| TL12 a failed read reads as no tail (`unread` → `untailed`) | floor set, `degradeStayTailed` | the tail cases |
| TL13 a failed episode read passes | floor set, `degradeStayTailed` | the tail cases |
| TL14 a failed calls read passes | floor set, `degradeStayTailed` | the tail cases |
| MK3 the none memo keyed by the generation alone | floor set, `raiseDegraded` | `wave 399, arm 3` |
| MK4 the none line printed every time | floor set, `raiseDegraded` | `wave 399, arm 3` |

The `tailCases` plan reads the decider's word and passes `tailed` only for `tailed`, so the 16-combination case asks the
deciders what the lane asks them.

## Departures

- `tail-unread-waits-only-the-standing-raise`: on `unread`, and on a failed streak read since fix round 1, the lane waits
  only the standing re-plan for that generation (its raise, and the note and notice of a stay the act never noted), not the
  rest of its walk on that pass (the brief says the lane "waits the pass for that generation"; the walk's events and the
  PreCompact field read nothing the failed read was for).
- `tail-unread-decided-in-the-lane`: whether `unread` waits is the lane's read-failure handling, the same as its sibling
  reads' (`clearingCalls`, `calls`), not a new decider.
- `none-memo-by-head-streak-path-unchanged`: `raiseStreakItem`'s `none:` memo keeps the generation alone.
- `f1-path-2-not-built`: path 2 is stated, not built as a lane case (task 3).

## Known limits

- Review 6318 F1's two paths (task 3).
- Arm 4 is kept, out of scope: exit 6's own item lost on a step that does not degrade is never raised again.
- An `unread` tail, or a failed streak read, that lasts waits the standing re-plan for as long as it lasts, as the sibling
  reads' waits do, and every pass logs it. That holds back the standing raise, and also the note and degrade notice of a
  stay whose act's note was lost, for every role, a role with no item home included (review 6342 F4).
- The two degrade items for one generation, and the old-titled item raised before its stay's entry, are kept as wave 396's
  note says.
- The tailed standing raise reads the standing re-raise's how lines, which say the reason was not recorded.

## Waves left

- Arm 4, if wanted: a standing ask for exit 6's own item on a generation that did not degrade.
- Review 6318 F1, if wanted: a stored cause of the degrade (a schema change) would make the tail exact.

## For the ledger fold

- The spec's Table 3.3.11a, the `degraded` row: arms 1 and 2 are closed by this wave and arm 3 prints once per generation
  and item head; only arm 4 stays as the row states it (review 6342 F5).
- Wave 396's note names the two `tailCases` arm cases by their old names; fix round 1 renamed them to say they run the
  deciders' composition.

## D-numbers

Four numbers were issued to this wave, 9930 to 9933. This wave has no plan to define them in, so none is spelled with its
prefix here.

- 9930: the lane passes the stay's tail, three-valued, and on `unread` or a failed streak read waits only the standing
  re-plan (`tail-unread-waits-only-the-standing-raise`, `tail-unread-decided-in-the-lane`).
- 9931: arm 3's log line keyed by generation and head, the streak path's memo unchanged
  (`none-memo-by-head-streak-path-unchanged`).
- 9932: review 6318 F1's path 2 kept as a stated limit, not built as a case (`f1-path-2-not-built`).
- 9933: not used, returned.
