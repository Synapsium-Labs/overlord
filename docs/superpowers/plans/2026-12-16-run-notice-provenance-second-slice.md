# Run notice provenance, second slice — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record which run and programme a stall watch notice, a landing notice (the cue and the checks notices) and a turn report verified, in the transaction that sends it, and refuse that send when its recipient changed after the caller read it.

**Architecture:** The observation writer's `active` and `episode` arms gain an optional expected recipient and programme, compared against the one run row the writer already re-reads, in the compare-and-set shape of the `admission` arm; a mismatch answers a new write miss, `recipient-changed`. The first slice's evidence table gains a `notice` column (one migration, default `admission-wake`). Its one store writer is generalised to take the notice word, and one transaction helper calls it for all four producers.

**Tech Stack:** TypeScript (server package), `node:sqlite` through `CoordStore`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-run-notice-provenance-design.md`, sections 2 to 4 (approved for build 2026-12-16, item 1269). Section 5's producers are not this plan's. Background: the first slice, `docs/superpowers/specs/2026-12-13-admission-wake-provenance-design.md`, its task note `docs/superpowers/programs/desktop-polish/admission-wake-provenance-writer.md`, and Task 6n of `docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`.

**Base:** `main` at `b9ec0ed384`. **Migration slot: 187** (planned as 185 when main's last entry measured 184 on 2026-12-16 with `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`; Kit wave 18 took 185 and programme console C7 took 186, so the two absorbs moved it to 187). The kit flows wave also appends a migration and lands first.

**Amended for the coordinator's go with changes (call 5929).** That go settled the held files and made review changes M1 to M4, S1 to S7 and N1 to N4; each is folded into the task it touches. The ordering it settled with the kit flows wave: the migration, the version pins, the rewind lines and the slot pin are committed locally only. The push waits for the coordinator's relay of kit's merged-commit mail. Then main is absorbed by `git merge`, the last migration is measured again, and this slice's entry is renumbered to the next free slot. On the textual conflicts at the end of the schema and on the pins, keep theirs and put this slice's after it. Wave 255's proposed changes to the helper and the vocabulary are not built here.

## Global Constraints

- No new observation rows: every bound notice already writes one; readers of run events see what they see today.
- Unchanged: `insertSystemMailTx` and the delivery schema; every producer's selection, dedupe key, pause, mail-disabled and capacity checks; each mail's run and request fields; subjects and bodies. No route, projection, UI, setting or access grant.
- The table `admission_wake_mail` is widened in place: `notice TEXT NOT NULL DEFAULT 'admission-wake'`, no SQL CHECK, no rename, no replacement.
- `recipient-changed` is defined once, in `STALL_WRITE_MISSES` (`server/src/coord/stall.ts`), and never folded into `run-gone`, `duplicate` or `episode-changed`.
- The notice words are a closed vocabulary defined once in coordination policy and carried on no wire.
- Evidence only for NEW mail, keyed by the new MAIL row id (never the delivery's or the observation's); the insert writes exactly one row or the transaction throws. Runless arms write none.
- A missing evidence row means unknown, never another producer.
- Tests and typechecks only through `ccrc test -- <command>` from inside `server/`, vitest with `--maxWorkers=2`, in the foreground.
- Every subagent brief carries, word for word: "Remove only literal paths you have written out, never a path held in a variable or built by a command, a glob after a `cd`, or a path inside `bash -c`. Leave temporary directories to the reaper, or name them in full." and "The approval surface's deny matches names in plain prose, not only commands, so a note, a heredoc or a mail never names the approval files (the verifier script, the signing keys, the approval client verb or the approvals route): describe them in words."
- Public repository: no private names, hosts, absolute paths or tracker ids anywhere.
- Store edits are confined to these regions of `store.ts`: the predicate types (`ObservationPredicate`, `ObservedRunExpect`), the observation inserts (`insertStallObservation`, `insertObservation`, the shared matcher) and the evidence writer. The own-lists section is untouched; whoever lands second merges main. Growth past those regions is mailed to the coordinator first.
- No commit is red on purpose (M1): every census list names only what exists at that commit.
- New tests never hard-code the migration number (M4): they find the slot from the migration's own DDL, and no case name carries a number. Only the database version pins, the banner and the slot pin carry it, re-measured before the push.

## Decisions this plan makes (the spec leaves them open)

1. **The notice words** name the producing transaction, one per producer: `admission-wake`, `stall` (every notice through `queueStallNotice`'s run arm: stall checks and reports, the session arm's run notices, brief not taken, worker asleep), `landing` (every notice through `queueLandingNoticeTx`: next-to-land, head-held and the `checks:#` notices), `turn-report`. The subject already tells the notices of one producer apart; a finer word would be a second spelling of it.
2. **One optional object, not two optional fields.** The predicate carries `expect?: { column: 'claimedBy' | 'sessionId'; id: string; program: string }`, so "both or neither" is a type, not a convention.
3. **The writer is renamed** `insertAdmissionWakeMail` → `insertRunNoticeMail`, since it now serves four producers. The table keeps its name (spec section 3). The port member goes in its sorted place in `WatcherCoordMember`. The old name survives only where prose names it as history (N2).
4. **One comparison serves both arms.** The admission arm's compare-and-set (`admissionCandidateMatches`) and the new recipient check share one pure matcher, `observedRunMatches`; the admission arm still answers `run-gone` on a mismatch, the other two `recipient-changed`. The matcher compares each column with its own named comparison, so the run/session census sees both.
5. **Order inside the writer:** absent or wrong-state run → `run-gone`; recipient or programme mismatch → `recipient-changed`; existing `(runId, detail)` → `duplicate`. The identity check precedes the duplicate check, as the admission arm's does.
6. **"A throwing later write"** (spec section 4, Fault row) means a write after the observation row other than the evidence: the delivery's envelope stamp for the stall and landing notices, `supersedeTurnReports` for the turn report. Because the stamp runs before the evidence, each producer also gets a fault where the evidence row is written and then the call throws (S1), so the proof shows the evidence row itself withdrawn.
7. **The turn report's unreachable null claimant** (the verdict answers `send` only with a claimant) keeps today's write: the observation with no expectation and no mail. It sends nothing, so it binds nothing. A refused turn report (`recipient-changed`) still answers `send` to its route, as a `run-gone` refusal does today (N3).
8. **The stall observation's port member stays reached (M2).** `insertStallObservation` gains an optional fourth argument, `expect?: ObservedRunExpect`, and the stall notice keeps calling it. The watcher port is unchanged there, and the existing callers and tests keep the three-argument form.
9. **The landing cue's fault proof differs from the spec's Fault row (M3), recorded as D-9855.** A throw inside the cue's apply sets the landing fence. Every later apply answers fenced until the journal is replayed, which only boot does. So the next pass does not send once: it answers fenced, and after a replay it sends once with one evidence row.

## Review Focus

1. A reclaim that rewrites a run's claimant while the stall watch awaits between reading the coordinator and queueing its report: the report must not go to the old coordinator, and the next pass must send once to the new one (Task 4, lane cases).
2. A checks fold whose mailed row meets a recipient change: the unmailed rows of the fold stay written, the fold's reading is not latched, and the next pass mails once (Task 4).
3. An older build after a rollback inserting four columns into the widened table: its row reads `admission-wake` and its wake still commits (Task 2, upgrade cases).
4. A duplicate observation for a run whose recipient has since changed: nothing is written and no evidence binds older mail (Task 3, the duplicate and recipient cases together).
5. A worker notice from the session arm for a run whose `sessionId` is not the session judged: refused, never sent to the stale session (Task 3, `sessionId` column case).

## File inventory (claims before the first source edit)

Claims stay with their holders, as settled by the go; this slice claims only the free files it changes.

| File | Change | Held now by |
|---|---|---|
| `server/src/coord/schema.ts` | the new migration (slot 187 after the absorbs) | kit flows W5b worker, run 6086 (claim 11062): commit locally, push after kit lands |
| `server/src/coord/store.ts` | predicate, matcher, writer | own lists W3 worker, run 6123 (claim 11081): edit allowed, outside the own-lists section |
| `server/src/coord/ports.ts` | the port member's new name, in its sorted place | own lists W3 worker, run 6123 (claim 11081): edit allowed |
| `server/test/runSessionCensus.ts` | the matcher's `NOT_BINDING_SITES` entries | own lists W3 worker, run 6123 (claim 11101): edit allowed |
| `server/test/coord-db.test.ts` (three version pins, N1), `limit-samples-store.test.ts`, `overlord-autostart-store.test.ts`, `overlord-consent-store.test.ts`, `run-close-switch.test.ts` | version pins and rewind steps | kit flows W5b worker, run 6086 (claim 11062): commit locally, push after kit lands |
| `server/test/migration-slots.test.ts` | the new slot's row | kit flows W5b worker, run 6086 (claim 11061): commit locally, push after kit lands |
| `server/test/mail-routes.test.ts` | admit the notice words to the kebab scan (S7) | free at planning |
| `server/src/coord/stall.ts`, `rundefs.ts`, `rundefsTx.ts`, `admissionWakeTx.ts`, `turnReportTx.ts`, `landingControlTx.ts`, `landingNext.ts` | as tasks say | free at planning |
| `server/src/watch.ts`, `server/src/sleepLane.ts` | callers name the column; the checks hold | free at planning |
| `server/test/single-definition/admission-wake-mail.test.ts`, `admission-wake-provenance.test.ts`, `mail-revive.test.ts`, `stall-unattended-gate.test.ts`, and any other direct caller of `queueStallNotice` the typecheck names | census; renamed writer; the new required field | free at planning |
| new: `server/test/run-notice-provenance.test.ts`, `run-notice-provenance-faults.test.ts`, `run-notice-provenance-lanes.test.ts`, `run-notice-provenance-upgrade.test.ts`, `docs/superpowers/programs/desktop-polish/run-notice-provenance-second-slice.md` | | — |

---

### Task 1: Characterise today, and the vocabulary

**Files:**
- Create: `server/test/run-notice-provenance.test.ts` (the characterisation describe; later tasks add to this file)
- Modify: `server/src/coord/stall.ts` (`STALL_WRITE_MISSES`), `server/src/coord/rundefs.ts` (the notice words), `server/test/mail-routes.test.ts` (the kebab scan)

**Interfaces:**
- Produces: `STALL_WRITE_MISSES = ['duplicate', 'run-gone', 'recipient-changed'] as const` (so `StallWriteMiss` widens, and with it `StallNoticeQueued`, `LandingNoticeQueued` and `AdmissionWakeQueued`); `RUN_NOTICE_WORDS = ['admission-wake', 'stall', 'landing', 'turn-report'] as const`, `type RunNoticeWord` and `isRunNoticeWord(token: string): boolean`, in `rundefs.ts`.

- [ ] **Step 1: Write the characterisation, green on the base.** On a fixture database (`openCoordDb` in a `mkTmp` directory), with mail, delivery and observation ids made deliberately different (insert filler mail and run-event rows first): one new `queueStallNotice` run notice, one `queueLandingNotice` checks notice and one `turnReportAct` send each write exactly one observation, one mail and one delivery with today's subject, body, `runId` and `toId`; a second identical call is `duplicate` and writes nothing; `recordStallObservation` (a shadow row) and `recordObservation(..., {kind:'episode', ...})` (an unmailed checks row) each write one row and no mail. Commit this describe alone.
- [ ] **Step 2: Run it on the base.** `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/run-notice-provenance.test.ts` → PASS.
- [ ] **Step 3: Add the two vocabularies.** `'recipient-changed'` is appended to `STALL_WRITE_MISSES` on its existing line (S5: `stall.ts` has a fixed growth cap), and the docstring says what it means: a recipient or programme that changed since the caller read it, never `run-gone`. `RUN_NOTICE_WORDS` goes in `rundefs.ts`. Its docstring names the producer each word belongs to (Decision 1), says no wire carries the words, and says the notice word is a separate vocabulary from the lane name and the mail subject (N4). Export `isRunNoticeWord(token: string): boolean` beside it.
- [ ] **Step 4: Admit the words to the kebab scan (S7, unconditional).** In `mail-routes.test.ts`, add `isRunNoticeWord` as one more union, with the comment shape the other unions use. Never add the words to `NOT_CODES`. Run `ccrc test -- npx tsc --noEmit -p tsconfig.json`, then `ccrc test -- npx vitest run --maxWorkers=2 test/stall-vocabulary.test.ts test/mail-routes.test.ts` → PASS.
- [ ] **Step 5: Commit.**

### Task 2: The migration and the generalised writer

**Files:**
- Modify: `server/src/coord/schema.ts` (the new last entry), `server/src/coord/store.ts` (`insertAdmissionWakeMail` → `insertRunNoticeMail`), `server/src/coord/ports.ts` (the member word, in its sorted place), `server/src/coord/rundefsTx.ts` (the helper), `server/src/coord/admissionWakeTx.ts` (calls the helper)
- Modify tests:
  - `coord-db.test.ts`: all three version pins, 186 → 187 (N1; planned 184 → 185 before the absorbs), plus one `MIGRATIONS[186]` comment line.
  - The four rewind chains (`run-close-switch`, `limit-samples-store`, `overlord-autostart-store`, `overlord-consent-store`): a first line `ALTER TABLE admission_wake_mail DROP COLUMN notice; // run notice provenance`, with no number (M4). `limit-samples-store`'s pin `COORD_SCHEMA_VERSION - 59` becomes `- 60`.
  - `migration-slots.test.ts`: one row, `[186, 'ALTER TABLE admission_wake_mail ADD COLUMN notice']` (the row is a 0-based `MIGRATIONS` index, D-9857).
  - `admission-wake-provenance.test.ts`: the wrapped port's method name, plus the new-wake case pins `notice = 'admission-wake'` (S3).
  - `single-definition/admission-wake-mail.test.ts`.
- These schema, pin, rewind and slot edits are committed locally only until the kit flows wave lands (see the header).
- Create: `server/test/run-notice-provenance-upgrade.test.ts`

**Interfaces:**
- Consumes: `RunNoticeWord` (Task 1).
- Produces: `CoordStore.insertRunNoticeMail(mailId: number, runId: number, program: string, eventId: number, notice: RunNoticeWord): boolean` (a plain INSERT naming all five columns, opens no transaction, true when one row was written); `bindRunNoticeMailTx(coord: Pick<WatcherCoordPort, 'insertRunNoticeMail'>, notice: RunNoticeWord, mailId: number, run: { id: number; program: string }, eventId: number): void` in `rundefsTx.ts`, which throws `Error('<notice> notice of run <id>: the evidence row for mail <mailId> was not written')` when the writer answers false.

- [ ] **Step 1: Write the failing upgrade cases** in `run-notice-provenance-upgrade.test.ts`, reusing the first slice's upgrade file's fixture style. The slot comes from the DDL, `SLOT = MIGRATIONS.findIndex((m) => m.includes('ADD COLUMN notice')) + 1` with a "no entry adds the notice column" guard, and no case name carries a number (M4):
  - `upgrading a populated file from the version before the notice column adds it, existing rows read admission-wake, and no other old mail gains a row` (a file built at `SLOT - 1` with two evidence rows and three other mail rows; after `openCoordDb`, `SELECT notice FROM admission_wake_mail` is `['admission-wake','admission-wake']` and the row count is still 2).
  - `a frozen copy of today's admission insert, against the migrated file, writes a row labelled admission-wake` (the test keeps the literal `INSERT INTO admission_wake_mail (mailId, runId, program, eventId) VALUES (?, ?, ?, ?)` and runs it; the row's `notice` is `admission-wake`).
  - `the column has no CHECK: a word this build does not know inserts` (an INSERT of `notice = 'later-word'` succeeds).
  - `the schema's default is the vocabulary's admission word` (`MIGRATIONS[SLOT - 1]` contains `DEFAULT 'admission-wake'` and `RUN_NOTICE_WORDS` includes it).
- [ ] **Step 2: Run them, red.** Expected: the column does not exist.
- [ ] **Step 3: Add the new last entry** to `MIGRATIONS`: `ALTER TABLE admission_wake_mail ADD COLUMN notice TEXT NOT NULL DEFAULT 'admission-wake';`. Give it a banner in the existing style. The banner says:
  - what the column binds, and names the one writer and the one helper;
  - that there is no CHECK, and why;
  - that an older build's four-column INSERT still works and is labelled by the default;
  - that the table must never be dropped or renamed, because an older build's wake would throw;
  - the positional-slot note and the re-measure command, which must print the previous count before this entry is counted.
- [ ] **Step 4: Generalise the writer and add the helper.** Rename the store method and the port word. The port member goes in its sorted place; code names the old name nowhere, and prose names it only as history (N2). `queueAdmissionWake` calls `bindRunNoticeMailTx(coord, 'admission-wake', q.mailId, {id: w.runId, program: w.program}, seen.eventId)` in place of its own call and throw. Its outcomes are unchanged.
- [ ] **Step 5: Widen the census, red first (M1).** In `single-definition/admission-wake-mail.test.ts`:
  - The table's writers are exactly `server/src/coord/store.ts#CoordStore.insertRunNoticeMail`, one plain INSERT.
  - The method's only calling file is `server/src/coord/rundefsTx.ts`.
  - A third describe: the files that call `bindRunNoticeMailTx(` are exactly `admissionWakeTx.ts`. The scan matches a call and not the helper's own definition, so `rundefsTx.ts` is not listed until Task 4 calls the helper there.
  - Each describe gets a CONTROL case in the file's existing style.
  - Run the third describe once before Step 4's helper call exists, and record the red.
- [ ] **Step 6: Move the pins, the rewind chains and the slot row** as the Files block says.
- [ ] **Step 7: Run.** `ccrc test -- npx vitest run --maxWorkers=2 test/run-notice-provenance-upgrade.test.ts test/admission-wake-provenance.test.ts test/admission-wake-provenance-upgrade.test.ts test/admission-wake.test.ts test/coord-db.test.ts test/migration-slots.test.ts test/run-close-switch.test.ts test/limit-samples-store.test.ts test/overlord-autostart-store.test.ts test/overlord-consent-store.test.ts test/single-definition/admission-wake-mail.test.ts test/rings/watcher-store-port.test.ts` → PASS, all of it. Server typecheck clean.
- [ ] **Step 8: Commit** (local only until the kit flows wave lands).

### Task 3: The recipient check in the observation writer

**Files:**
- Modify: `server/src/coord/store.ts` (`ObservationPredicate`, `insertObservation`, the matcher), `server/test/runSessionCensus.ts` (`NOT_BINDING_SITES`)
- Test: `server/test/run-notice-provenance.test.ts` (describe `the observation writer's recipient check`)

**Interfaces:**
- Produces: `ObservationPredicate = { kind: 'active'; expect?: ObservedRunExpect } | { kind: 'episode'; episode: number; expect?: ObservedRunExpect } | { kind: 'admission'; refusedAt: number; claimedBy: string; program: string }` with `interface ObservedRunExpect { readonly column: 'claimedBy' | 'sessionId'; readonly id: string; readonly program: string }`, exported from `store.ts`. A mismatch on `active`/`episode` answers `{recorded: false, why: 'recipient-changed'}`; a predicate without `expect` behaves exactly as today. `insertStallObservation(runId: number, detail: string, at: number, expect?: ObservedRunExpect): StallObservation` forwards its expectation to the `active` arm (Decision 8); the port member is unchanged.

- [ ] **Step 1: Write the failing cases**, each by calling `insertObservation` (and `recordObservation`) directly on a hand-built run:
  - `active, expect claimedBy matching: recorded` and `episode, expect claimedBy matching: recorded`.
  - `active, claimant changed: recipient-changed and no row` (run claimed by `coord-b`, expect `coord-a`); the same for `episode`.
  - `active, expect sessionId: a run whose worker changed is recipient-changed`.
  - `wrong programme: recipient-changed` (column matches, `program` does not).
  - `the identity check precedes the duplicate check: an existing detail with a changed claimant answers recipient-changed`.
  - `an absent or inactive run is still run-gone, never recipient-changed` (active arm on a closed run with a mismatched expectation).
  - `no expectation: today's answers` (each of the three outcomes with `expect` absent).
  - `the admission arm still answers run-gone for its own mismatch` (Task 6n's cases stay green; one pin here).
  - `insertStallObservation with an expectation answers as the active arm does`: a match is recorded, a changed claimant is `recipient-changed` with no row, and the three-argument form behaves as today.
- [ ] **Step 2: Run them, red.** Expected: mismatches answer `recorded: true`.
- [ ] **Step 3: Implement.** The `active` and `episode` SELECTs read `state, claimedBy, sessionId, program` (their WHERE clauses unchanged); a pure `observedRunMatches(row, want: ObservedRunExpect): boolean` compares the named column with its own explicit comparison per column (`row.claimedBy !== want.id`, `row.sessionId !== want.id`) and the programme; the `admission` arm's compare-and-set calls the same matcher with `column: 'claimedBy'` and keeps answering `run-gone` (Decision 4). `insertStallObservation` passes its optional `expect` into the `active` predicate. Every edit stays in the regions the Global Constraints name. Replace the admission entry in `NOT_BINDING_SITES` with one entry per comparison the census now sees, each with its reason (one run re-read by id inside the caller's transaction against the recipient the caller read; no session is asked which run is its).
- [ ] **Step 4: Run** the new cases, `admission-wake-provenance.test.ts`, `admission-wake.test.ts`, `stall-store.test.ts`, `run-session-census.test.ts` and `landing-checks-lane.test.ts` → PASS.
- [ ] **Step 5: Commit.**

### Task 4: Stall and landing notices bind evidence, and every caller handles the word

**Files:**
- Modify: `server/src/coord/rundefsTx.ts` (`queueStallNotice`, `queueLandingNoticeTx`), `server/src/watch.ts` (`applyStall`, `applyStallSession`, `sweepBriefs`, `checksDeliver`; the sleep lane's wiring), `server/src/sleepLane.ts` (`tellCoordinator`), `server/src/coord/landingControlTx.ts`, `server/src/coord/landingNext.ts`, and the direct test callers of `queueStallNotice` the typecheck names
- Modify test: `single-definition/admission-wake-mail.test.ts` (the helper's callers become `admissionWakeTx.ts` and `rundefsTx.ts`, red first against Task 2's list, M1)
- Test: `run-notice-provenance.test.ts` (new-notice and duplicate cases), `run-notice-provenance-faults.test.ts`, `run-notice-provenance-lanes.test.ts`

**Interfaces:**
- Consumes: `ObservedRunExpect` (Task 3), `bindRunNoticeMailTx` (Task 2).
- Produces: `queueStallNotice`'s `n` gains the required `recipient: 'claimedBy' | 'sessionId'` (ignored by the runless arm); `LandingControlApplyResult`'s `no-send` reason becomes `LandingControlNoSendReason = NextLandingNoSendReason | Extract<StallWriteMiss, 'recipient-changed'>` (the L1 decider's own type is unchanged: it never gives the word).

- [ ] **Step 1: Write the failing transaction cases.** For `queueStallNotice` (worker notice with `recipient: 'sessionId'`, coordinator report with `'claimedBy'`) and `queueLandingNotice` (a checks notice): mail, delivery and observation ids made different; exactly one evidence row with the new mail id, the run, its programme, the observation id and the word (`stall`, `landing`). A recipient changed after the caller read it: no observation, mail, delivery or evidence, answer `recipient-changed`; a second call with the fresh recipient sends once. Duplicate: no second mail and no evidence; a hand-inserted older mail without evidence stays without it. Runless: `queueStallNotice(coord, null, ...)` and the landing cue's creation arm (`applyLandingControl` for a no-run entry, through `queueRunlessNoticeTx`) write no evidence. Unchanged writers: shadow rows, push-only rungs (`recordStallObservation`), the brief retry row and the checks lane's unmailed rows write the same rows as the Task 1 characterisation and no evidence; ordinary session mail (`queueSystemMail`) writes none.
- [ ] **Step 2: Write the failing fault cases** in `run-notice-provenance-faults.test.ts`.
  - **The stall notice and the checks notice**, through a wrapped port: a `Proxy` over the real store whose named member throws or answers false once. Four faults:
    - the evidence insert throws;
    - the evidence insert answers false;
    - the delivery envelope stamp throws (Decision 6);
    - the evidence row is written and then the call throws (S1): a wrapped writer that inserts and then throws, or an `AFTER INSERT ON admission_wake_mail` trigger that raises.

    Each fault leaves no observation, mail, delivery or evidence. The same call after the fault is removed sends once with one evidence row.
  - **The landing cue (M3, Decision 9).** Inject faults with a SQL trigger on `admission_wake_mail`, as `landing-next-mail.test.ts`'s atomic-failure describe does: one `BEFORE INSERT`, and one `AFTER INSERT` that raises (S1). For each fault:
    - the apply answers its `landing-db-apply` refusal, with nothing written;
    - the next apply answers `landing-fenced`;
    - after `coord.replayLandingJournal()` (the trigger dropped), the apply sends once with one evidence row.

    Record the difference from the spec's Fault row as D-9855.
- [ ] **Step 3: Write the failing lane cases** in `run-notice-provenance-lanes.test.ts`, driving each lane's real pass the way its existing suite does (`stall-sweep.test.ts`, `brief-landed.test.ts`, `landing-checks-lane.test.ts`, `landing-control.test.ts`, `stop-done-sweep.test.ts`), each with the recipient changed between the lane's read and its write by a wrapped port. The wrapper rewrites the run's claimant or worker once, on the first observation insert that carries an expectation (`insertObservation` or `insertStallObservation` with `expect` set), and never on an unmailed row written earlier in the same pass (S2). For the landing cue, use an unbound wrapper: a `Proxy` whose `get` returns the target's member without binding it, so the store's own `this.` calls inside the apply reach the wrapped insert (M3).
  - stall run arm and session arm, brief not taken, checks end: nothing sent, nothing latched, the next pass sends once to the fresh recipient with one evidence row;
  - checks deliver: the fold's unmailed rows are written, the run is not marked gone, the reading is not latched (the next pass is not skipped), and the next pass mails once;
  - landing cue: the apply answers `{kind: 'no-send', reason: 'recipient-changed'}`, never `duplicate` or `episode-changed`;
  - restarted arm: a refused rung 2 is not resent within the pass (lost, as a `run-gone` one is);
  - sleep notice: a thrown evidence insert is logged and the notice is not resent.
  The fault row's lane clause: for the stall watch, the brief lane and the checks lane, a thrown evidence insert on one pass, then the next pass sends exactly once. The landing cue's lane clause is Step 2's fence-then-replay case (Decision 9).
- [ ] **Step 4: Run them, red.**
- [ ] **Step 5: Implement.** `queueStallNotice`'s run arm stays on `insertStallObservation`, passing `{column: n.recipient, id: n.toId, program: run.program}` as its fourth argument (Decision 8; the unmailed writers keep the three-argument form). It calls `bindRunNoticeMailTx(coord, 'stall', ...)` right after `insertSystemMailTx`. `queueLandingNoticeTx` passes `expect: {column: 'claimedBy', id: n.toId, program: run.program}` on its `episode` predicate and binds with `'landing'`. Callers name the column: `applyStall` and `applyStallSession` use `'sessionId'` for `to === 'worker'` and `'claimedBy'` otherwise; `sweepBriefs` and `tellCoordinator` use `'claimedBy'`. `checksDeliver` sets `held = true` on `recipient-changed`. `landingControlTx.ts#queueNotice` maps `recipient-changed` to its own no-send reason. `checksEnd`, `sweepBriefs`, the stall arms and the sleep notice need no other change: each already treats a not-queued answer other than `duplicate` as not sent; the lane cases pin that.
- [ ] **Step 6: Run** the three new files plus `single-definition/admission-wake-mail`, `stall-sweep`, `stall-store`, `stall-unattended-gate`, `mail-revive`, `brief-landed`, `landing-checks-lane`, `landing-control`, `landing-next-mail`, `stop-done-sweep`, `stop-done-working-idle`, `sleep-lanes-pin`, `feed-writers-pin`, `reclaim-pause-pin`, `rings/watcher-store-port.test.ts` → PASS; server typecheck and `test/tsconfig.tests.json` typecheck clean.
- [ ] **Step 7: Commit.**

### Task 5: The turn report binds evidence

**Files:**
- Modify: `server/src/coord/turnReportTx.ts`
- Modify test: `single-definition/admission-wake-mail.test.ts` (the helper's callers gain `turnReportTx.ts`, red first against Task 4's list, M1)
- Test: `run-notice-provenance.test.ts`, `run-notice-provenance-faults.test.ts`

**Interfaces:**
- Consumes: `ObservedRunExpect`, `bindRunNoticeMailTx`.

- [ ] **Step 1: Write the failing cases.** A `send` verdict writes one evidence row (word `turn-report`, the new mail id, the run, its programme, the observation id); a claimant changed between `bindingOf`'s read and the observation write (a wrapped store whose `insertObservation` rewrites `claimedBy` first) answers `recipient-changed` with no observation, mail or evidence; the shadow row writes no evidence; faults (the evidence insert throws, answers false, the evidence row is written and then the call throws (S1), `supersedeTurnReports` throws) leave nothing, and `turn-report-door.test.ts`'s route answers its existing `unmeasured` refusal with nothing persisted; the next report sends once.
- [ ] **Step 2: Run them, red.**
- [ ] **Step 3: Implement.** The live observation passes `expect: {column: 'claimedBy', id: run.claimedBy, program: row.program}` when `run.claimedBy` is set (Decision 7 otherwise), and `bindRunNoticeMailTx(coord, 'turn-report', q.mailId, row, observation.eventId)` runs after `insertSystemMailTx` and before `supersedeTurnReports`. The shadow row is unchanged.
- [ ] **Step 4: Run** the new cases, `coord-turn-report-act.test.ts`, `coord-turn-report.test.ts`, `turn-report-door.test.ts`, and the census file (its helper-callers list now names all three calling files) → PASS.
- [ ] **Step 5: Commit.**

### Task 6: Prove the guards have teeth, verify, and hand off

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/run-notice-provenance-second-slice.md`

- [ ] **Step 1: Deletion-sensitive proof, by hand** (the mutation script mutates Python, as Task 6n's note records). Each mutant is an edit, a run of the named files, and `git checkout -- <file>`; record before and after counts and the cases that went red:
  - (a) `observedRunMatches`' claimant comparison made always equal.
  - (b) Its worker comparison made always equal.
  - (c) Its programme comparison made always equal.
  - (d) The `expect` dropped from `queueStallNotice`.
  - (e) The `expect` dropped from `queueLandingNoticeTx`.
  - (f) The `expect` dropped from `turnReportAct`.
  - (g) Each of the four `bindRunNoticeMailTx` calls deleted.
  - (h) `bindRunNoticeMailTx`'s throw on false deleted.
  - (i) The `held = true` on `recipient-changed` in `checksDeliver` deleted.
  - (j) The landing cue's mapping changed to `episode-changed`.
  - (k) The notice word passed wrongly from each producer: `'admission-wake'` from each new producer, and another word from the admission wake (S3).
  - (l) The duplicate check moved ahead of the recipient check (S6).
  - (m) One caller's column swapped: a worker notice sent with `'claimedBy'` (S6).
  - (n) The landing cue's mapping changed to `duplicate` (S6).

  Each must turn a named case red, then green again on restore.
- [ ] **Step 2: Verify.** From `server/`, run:
  - every file named in Tasks 1 to 5;
  - the whole `test/single-definition/` directory, plus `run-session-census`, `coord-policy-rings`, `anchors`, `deviation-refs` and `mail-routes`;
  - the source growth check (S5): `GROWTH_CHECK=1` with `growth-check.test.ts` and `growth-caps.test.ts`;
  - `ccrc test -- npx tsc --noEmit -p tsconfig.json` and `-p test/tsconfig.tests.json`.

  Re-run alone any file the CLAUDE.md flake list names before calling it a break.
- [ ] **Step 3: Write the task note**: what landed, red first (measured), the mutation table, verification, the migration slot as measured at push time, and every departure as `D-TBD-<slug>` with its reason, including the landing cue's fault proof (D-9855). Name the plan-amendment commit, and say that a refused turn report still answers `send`, as `run-gone` does today (N3).
- [ ] **Step 4: Wait for kit, then absorb and renumber.** Wait for the coordinator's relay of the kit flows wave's merged-commit mail. Then `git fetch origin`, `git merge origin/main`. On the textual conflicts at the end of the schema and on the pins, keep theirs and put this slice's after it. Measure the last migration again with the count command and renumber this slice's entry, its banner, the version pins and the slot row to the next free slot. Re-run Step 2's migration and census files. If anything else conflicts, stop and mail the coordinator.
- [ ] **Step 5: Commit, push once, open one draft PR** from the workspace branch. The PR names the ticket `notice-provenance-second-slice` in words and cites no issue. Then send the wave-done.

## Deviations found

- **D-9855** (landing-cue-fault-fences; Decision 9, M3): the spec's Fault row says the next pass sends once. A throw inside
  the landing cue's apply sets the landing fence, so the next apply answers `landing-fenced` until the journal is replayed,
  which only boot does. The faults file proves `landing-db-apply`, then `landing-fenced`, then, after a replay, one cue with
  one evidence row, using a BEFORE INSERT and an AFTER INSERT trigger on the evidence table.
- **D-9856** (stall-word-two-vocabularies; found in Task 6's verification): `single-definition/update-stall.test.ts` pins
  `'stall'` as a quoted literal in `stall.ts` alone, where it is the stall watch's observation detail word. The spec also
  fixes `stall` as a run notice word (Decision 1), which `RUN_NOTICE_WORDS` and the stall bind call spell. The two are
  different vocabularies and neither derives from the other, so the scan exempts the notice word by name at its two homes
  (the array literal, and the bind call's notice argument), each exemption checked live; a copy anywhere else still trips.
- **D-9857** (slot-row-zero-based): Task 2 wrote the slot row as the banner's slot, but `migration-slots.test.ts`'s
  `NEWEST_SLOTS` is keyed by the 0-based `MIGRATIONS` index, so the row is the banner slot less one. A plan defect,
  corrected in the build.
- **D-9858** (store-rundefs-import): one `RunNoticeWord` type import was added to `store.ts`'s existing `./rundefs.js`
  import, outside the store regions this plan names, because the writer's signature needs it. It is the only store line
  outside them; the own-lists section is untouched.
- **D-9859** (shared-notice-fixture): `server/test/runNoticeFixture.ts`, a test helper this plan does not name, holds the
  wrapped store (bound and unbound modes), the fault list and the landing fixtures that the three new test files share.
