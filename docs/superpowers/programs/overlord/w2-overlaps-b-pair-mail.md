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
  4. For each episode it calls `pairMailTx.ts#mailPairEpisode`, which opens one transaction: `insertSystemMailTx` from
     `server` to `overlord` with `deliverTo` the bound session, `kind: 'finding'`, then `markPairMailedInTx`. A throw rolls
     back that one mail and the loop goes on.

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

  Review 5849 (F3) found that JSON quoting still leaves some characters raw: U+2028, U+2029, NEL (U+0085), DEL and the
  bidi controls. A reader that breaks lines on Unicode separators would see a break inside a quoted path. The quoting
  (`overlaps.ts`, the private `quotedPath`) now also escapes, as `\uXXXX`, every character JSON leaves raw that is in the
  shared unprintable set (`shared/unprintable.ts#UNPRINTABLE`, the one owner of that set). That set covers the ruled
  list and more: the C1 controls and every format character. So no second list of control characters was written. A
  quoted line still parses back to the path, and other non-ASCII letters stay raw. The new cases cover:
  - a quote and a backslash;
  - an accented letter, left raw;
  - U+2028 and U+202E;
  - each ruled character.

  Mutant PN-17 (the quoting is JSON's alone again) is killed.
- **No census of `toId: 'overlord'` writers exists on main** (the third issued number). The brief asks to add the overlaps arm to "the
  census the Overlord's timers piece added for `toId: 'overlord'` writers". The timers plan states it as a one-writer
  rule ("`toId: 'overlord'` mail: only the timer lane"), but no test enforces it on main. Main already has a second
  writer: the mail door admits a session's report to the role (request ids A, the `overlord-report` row). This PR is a
  third. What pins the role's mail instead is per arm:
  - the fixed-line table's rows, each matched on sender and recipient (`fixedLineMailSets.ts`);
  - the role-sender pins (`mail-role-senders.test.ts`);
  - `POST /api/mail`'s `unknown-recipient` for a session sending to `overlord`.

  A real census is a follow-up for the coordinator to file, if wanted.

  **The lane does not hold the database handle** (review 5849 F2, ruled by the coordinator, recorded here under the
  third number). The first cut opened `tx(coord.db, …)` in `overlapsLane.ts` and added that file to `core-vocab.test.ts`'s
  handle-holder list. The coordinator ruled that list is not widened for the lane. The mail and the stamp of its row now
  sit in one transaction in a new coord-ring helper, `pairMailTx.ts#mailPairEpisode`, in `turnReportTx.ts`' idiom. That
  helper joins the holder list as the other `*Tx.ts` files did, and `overlapsLane.ts` leaves it. The lane (L4) gathers,
  asks the verdict and calls the helper once per episode. A throw still rolls back that one mail, and the mutant "stamp
  after the mail's transaction returns", now applied in the helper, still goes red.
- **`pairMailVerdict` is a decider of its own.** The plan places the gate in the step's prose. It is in L1 so the lane
  decides nothing, and it joins the mutant sets.
- **Two holder lists gain a row with a reason.** `core-vocab.test.ts`'s handle-holder list gains `pairMailTx.ts` (see
  the ruling above). `vocabularies.test.ts`'s `mail-disabled` holders gain `overlaps.ts`, for the hold word, as
  `overlordInbox.ts` holds it. Neither is a count ratchet.
- **`isOverlapsKebab` also admits the mail step's hold words** (`mail-routes.test.ts`'s kebab scan).

## Mutation table

Each set measured 1.0 on its cases. The floors file's four new keys are each 1: `envelope.ts#renderPairStandsLine`, then
`overlaps.ts#pairNoticeBody`, `overlaps.ts#pairNoticeSubject` and `overlaps.ts#pairMailVerdict`.

| Key | Mutants | Score |
|---|---|---|
| `server/src/coord/overlaps.ts#pairNoticeBody` | PN-1 to PN-17, less PN-13 | 1.0 |
| `server/src/coord/overlaps.ts#pairNoticeSubject` | PN-13 (review 5849 F4: filed under the function it mutates) | 1.0 |
| `server/src/coord/overlaps.ts#pairMailVerdict` | 8 | 1.0 |
| `server/src/coord/envelope.ts#renderPairStandsLine` | 6 | 1.0 |
| `server/src/coord/envelope.ts#fixedLineMailOf` (existing key) | gains four mutants for the `pair` row | 1.0 |

The four new mutants of `fixedLineMailOf` are in `fixedLineMailSets.ts`'s `FIXED_LINE_MAIL_OF_SET`. Their ids begin F30 to
F33 and name the pair row:
- "F30 the pair row matched on the recipient alone";
- "F31 the pair row open to every session";
- "F32 the pair row types before the card";
- "F33 the pair row pushes".

The same set already held four other mutants whose ids begin F30 to F33 and name the report row and the sweep. Ids are
compared whole, so the scores are not affected.

The plan's red checks (Step 6), and the review's, each went red and were reverted:

| Mutant | Went red |
|---|---|
| Stamp `mailedAt` after the mail's transaction returns (in `pairMailTx.ts` since review 5849 F2) | `overlaps-mail`: a throw from `markPairMailedInTx` leaves no mail row |
| Send while `mail-disabled` stands, in `pairMailVerdict` or in the lane's read of the reading | `overlaps-mail`: the two mail-disabled holds |
| The tick hands the arm `'clear'` in place of its registry read's `mail-disabled` reading (`watch.ts`, the `sweepOverlaps` call; review 5849 F1) | `overlaps-mail`: the real tick with the marker set (1 failed: a server mail row where none was expected) |
| Put a claim's intent in the body | `overlaps-mail`: the real refused claim whose intent carries a marker |
| Map `server` to `push` | `push-copy`, `push-outbox-characterization` (the pair cases), `mail-role-senders` |
| The timer name test back in `pushNewMail` in place of the predicate | `push-copy`, `push-outbox-characterization` (the pair and overlord cases) |

Before review 5849, this table credited the watcher wiring case with the `mail-disabled` check. That case calls
`sweepOverlaps` with a literal reading, so it never saw the tick's hand-over. The new tick case does.

Record-only is decided twice for the real pair mail: by the `pair` row's `push: 'record-only'` and by
`SYSTEM_MAIL_SENDER_PUSH`. So the last two red checks show only on mail from `server` addressed to a session. A mail from
`server` to `overlord` stays record-only through the row alone. The behaviour is as intended, but those two checks are
weaker evidence for the role's mail than they read.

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
