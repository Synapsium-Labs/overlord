# Wave 366, overlaps B, Task 5: the `server` sender and one mail per new pair episode

Base: main `911164e871`. Plan: `docs/superpowers/plans/2026-11-16-overlord-w2/w2-overlaps.md`, Task 5, with its Global
Constraints, Review Focus and questions 3, 9 and 10. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md` §5.6.
This note is what the ledger should learn; the coordinator folds it.

## What was built

- **The sender** (question 9). `SYSTEM_MAIL_SENDER_MAP` gains its fifth row, `server`, glossed "the server's own measured
  notice: facts only, no one's words", spelled once as `rundefs.ts#SERVER_MAIL_SENDER`. Its push word is `record-only` in
  `SYSTEM_MAIL_SENDER_PUSH`. `isRecordOnlySystemSender` and `pushNewMail`'s use of it were already on main (request ids B,
  #3781), so this PR adds only the row and its pins. It is treated as `timer` is. No park notice goes to the role. No
  session can send as it: `POST /api/mail` finds no registry row and answers `unknown-sender`. `runLastMoves` never
  counts it. Its mail is run-less, so the revive select never re-sends it.
- **The notice** (L1, `overlaps.ts`). `pairNoticeSubject` is `pair: <key>#<episode>`. `pairNoticeBody` gives:
  - the kind, the two programmes, the episode and when it was first seen;
  - the sources, then up to `PAIR_PATHS_MAX` paths, with "and more paths" when the list is cut;
  - the claim ids and the pull request numbers;
  - one closing line by kind.

  It carries no claim intent, no title, no goals stamp and no ruling actor. When the evidence cannot be read, it says so.
- **The gate** (L1, `overlaps.ts#pairMailVerdict`). Decide in L1, act in L4. It returns the first hold that matches:
  1. the designation is unmeasured;
  2. there is no designation;
  3. `mail-disabled` is set;
  4. `mail-disabled` is unmeasurable.

  Otherwise it answers send, to the bound session.
- **The store** (L3, `programmePairsStore.ts`).
  - `unmailedPairs(cap)` reads the standing rows with no `mailedAt`, oldest `firstSeenAt` first. Each row goes through the
    same per-row guard as `standingPairs`, now one private helper. The cap is applied after the guard, so a row this
    build cannot read never takes a slot.
  - `markPairMailedInTx(id, at)` is the one writer of `mailedAt`, inside its caller's transaction. It throws when the
    row no longer stands or was already mailed.
  - `CoordStore` and `WatcherCoordMember` each gain the two one-line delegates.
- **The mail step** (L4, `overlapsLane.ts`). It runs after the moves and the `goals.conflict` ask, in the same pass:
  1. It reads the designation; a read that throws counts as unmeasured.
  2. It reads the tick's `mail-disabled` reading and asks the verdict.
  3. It reads at most `PAIR_MAILS_PER_PASS` unmailed episodes.
  4. For each episode it opens one transaction, `insertSystemMailTx` from `server` to `overlord` with `deliverTo` the
     bound session, `kind: 'finding'`, then `markPairMailedInTx`. A throw rolls back that one mail and the loop goes on.

  The result gains `mailed` and `mailHeld`. The step never uses `POST /api/mail`, which refuses `toId: 'overlord'`.
  `FleetWatcher#sweepOverlaps` takes the tick's `registryRead.switches[MAIL_DISABLED_MARKER]`.
- **The delivery** (the coordinator's ruling, below). `FIXED_LINE_MAIL` gains a `pair` row, with
  `envelope.ts#renderPairStandsLine`.

## Departures from the plan

- **The `pair` delivery row** (the first issued number). The plan's Task 5 predates the fixed-line table. Without a row, a mail from
  `server` to `overlord` matches no `FIXED_LINE_MAIL` row, because the report row excludes role senders. So it would be
  typed as the generic nudge, which sends the session to the mail client. The Overlord has no mail verb, and the timers
  plan's question 3 ruled exactly that out for timer mail. The coordinator ruled option A: one row, `pair`. It matches
  `server` with the mail row's recipient `overlord`. It is `designatedOnly`, acked on first delivery, held until the card
  is read, and record-only. The line it types is built from the subject alone, re-read through `parsePairKey` and a
  positive episode: "A programme pair stands: overlap between prog-a and prog-b, episode 1. Check it before a relay to
  either programme." An unreadable subject types the line without the key. No path, claim or body text is ever typed.
  The full body stays in the store for a later inbox band to serve.
- **Paths are quoted, one JSON string a line** (the second issued number). An automated security review of the first cut found that the
  body joined claim paths raw. A claim path is a session's text, since `normalizeClaimPath` refuses no control
  character, and a radar path is a file name from a branch. A newline in one could forge a line of the notice, "Kind:"
  or a closing line included. The body now puts each path on its own line as `JSON.stringify(path)`, under a header that
  calls them recorded, untrusted text. Mutant PN-16 (raw paths) is killed by a forged-line case. The sender's gloss stays
  as question 9 ruled it: the paths are measured facts of what was claimed, not anyone's message.
- **No census of `toId: 'overlord'` writers exists on main** (the third issued number). The brief asks to add the overlaps arm to "the
  census the Overlord's timers piece added for `toId: 'overlord'` writers". The timers plan states it as a one-writer
  rule ("`toId: 'overlord'` mail: only the timer lane"), but no test enforces it on main. Main already has a second
  writer: the mail door admits a session's report to the role (request ids A, the `overlord-report` row). This PR is a
  third. What pins the role's mail instead is per arm:
  - the fixed-line table's rows, each matched on sender and recipient (`fixedLineMailSets.ts`);
  - the role-sender pins (`mail-role-senders.test.ts`);
  - `POST /api/mail`'s `unknown-recipient` for a session sending to `overlord`.

  A real census is a follow-up for the coordinator to file, if wanted.
- **`pairMailVerdict` is a decider of its own.** The plan places the gate in the step's prose. It is in L1 so the lane
  decides nothing, and it joins the mutant sets.
- **Two holder lists gain a row with a reason.** `core-vocab.test.ts`'s handle-holder list gains `overlapsLane.ts`: the
  mail and its stamp are one `tx(coord.db, …)`, in `timerLane.ts`' idiom. `vocabularies.test.ts`'s `mail-disabled`
  holders gain `overlaps.ts`, for the hold word, as `overlordInbox.ts` holds it. Neither is a count ratchet.
- **`isOverlapsKebab` also admits the mail step's hold words** (`mail-routes.test.ts`'s kebab scan).

## Mutation table

Each set measured 1.0 on its cases. The floors file's three new keys are each 1. The keys are `envelope.ts#renderPairStandsLine`, then
`overlaps.ts#pairNoticeBody` and `overlaps.ts#pairMailVerdict`.

| Key | Mutants | Score |
|---|---|---|
| `server/src/coord/overlaps.ts#pairNoticeBody` | PN-1 to PN-16 | 1.0 |
| `server/src/coord/overlaps.ts#pairMailVerdict` | 8 | 1.0 |
| `server/src/coord/envelope.ts#renderPairStandsLine` | 6 | 1.0 |
| `server/src/coord/envelope.ts#fixedLineMailOf` (existing key) | gains F30 to F33 for the `pair` row | 1.0 |

The plan's red checks (Step 6) each went red and were reverted:

| Mutant | Went red |
|---|---|
| Stamp `mailedAt` after the mail's transaction returns | `overlaps-mail`: a throw from `markPairMailedInTx` leaves no mail row |
| Send while `mail-disabled` stands | `overlaps-mail`: the two mail-disabled holds and the watcher wiring case |
| Put a claim's intent in the body | `overlaps-mail`: the real refused claim whose intent carries a marker |
| Map `server` to `push` | `push-copy`, `push-outbox-characterization` (the pair cases), `mail-role-senders` |
| The timer name test back in `pushNewMail` in place of the predicate | `push-copy`, `push-outbox-characterization` (the pair and overlord cases) |

## What the merge arms

The step mails a bound Overlord at once for every episode that stands and was never mailed. This includes every pair the
overlaps arm has recorded since PR A merged (#3748), because nothing has written `mailedAt` before. The first pass mails
at most `PAIR_MAILS_PER_PASS` (5). The arm runs at `LANDING_RADAR_SWEEP_MS` (60 s), so N standing episodes are mailed
within ceil(N / 5) minutes, oldest first. This session cannot read a live box's `coord.db`, so the count is the number of
standing pairs the portfolio read (`GET /api/portfolio`'s `pairs`) shows when the PR lands. With no designation, or while
`mail-disabled` stands, nothing is mailed. The episodes wait and are mailed once an Overlord is bound. An episode that
closes first is never mailed. Every pair mail is recorded for the operator and never pushed. Timer mail's behaviour is
unchanged.

## Known limits

- "Bound to a live session" reads `designationRead()`'s `designated` arm, which is designation A's one reader. If the
  bound session's pane is down, the delivery waits in the mail sweep, as every delivery to that session does. The step
  does not check the generation itself.
- A row this build cannot read is skipped and counted, never mailed. A newer build that can read it will mail it.
- The body is not yet served to the Overlord: no inbox band reads mail. The typed line carries only the key and the
  episode.
- The mail goes to the session bound when it is sent. A later rebind moves the outstanding delivery with the role
  (designation B's repoint).

## D-numbers

The wave was issued three numbers, and it uses all three, in the order of the departures above: the `pair` delivery row
(ruled option A), the paths quoted one JSON string a line, and the missing census of `toId: 'overlord'` writers. None
other was used. The numbers themselves are in the wave-done mail and the PR body, not here. They sit above this tree's
ledger high-water mark, which `deviation-refs.test.ts`' floor case refuses in any tracked file until the ledger defines
them.
