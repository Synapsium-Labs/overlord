# Run notice provenance, second slice — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record which run and programme a stall watch notice, a landing notice (the cue and the checks notices) and a turn report verified, in the transaction that sends it, and refuse that send when its recipient changed after the caller read it.

**Architecture:** The observation writer's `active` and `episode` arms gain an optional expected recipient and programme, compared against the one run row the writer already re-reads, in the compare-and-set shape of the `admission` arm; a mismatch answers a new write miss, `recipient-changed`. The first slice's evidence table gains a `notice` column (one migration, default `admission-wake`). Its one store writer is generalised to take the notice word, and one transaction helper calls it for all four producers.

**Tech Stack:** TypeScript (server package), `node:sqlite` through `CoordStore`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-run-notice-provenance-design.md`, sections 2 to 4 (approved for build 2026-12-16, item 1269). Section 5's producers are not this plan's. Background: the first slice, `docs/superpowers/specs/2026-12-13-admission-wake-provenance-design.md`, its task note `docs/superpowers/programs/desktop-polish/admission-wake-provenance-writer.md`, and Task 6n of `docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`.

**Base:** `main` at `b9ec0ed384`. **Migration slot: 185** (main's last entry measured at 184 on 2026-12-16 with `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`). Measure again just before the push; if main has passed 184, mail the coordinator before pushing and do not renumber alone.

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

## Decisions this plan makes (the spec leaves them open)

1. **The notice words** name the producing transaction, one per producer: `admission-wake`, `stall` (every notice through `queueStallNotice`'s run arm: stall checks and reports, the session arm's run notices, brief not taken, worker asleep), `landing` (every notice through `queueLandingNoticeTx`: next-to-land, head-held and the `checks:#` notices), `turn-report`. The subject already tells the notices of one producer apart; a finer word would be a second spelling of it.
2. **One optional object, not two optional fields.** The predicate carries `expect?: { column: 'claimedBy' | 'sessionId'; id: string; program: string }`, so "both or neither" is a type, not a convention.
3. **The writer is renamed** `insertAdmissionWakeMail` → `insertRunNoticeMail`, since it now serves four producers. The table keeps its name (spec section 3).
4. **One comparison serves both arms.** The admission arm's compare-and-set (`admissionCandidateMatches`) and the new recipient check share one pure matcher, `observedRunMatches`; the admission arm still answers `run-gone` on a mismatch, the other two `recipient-changed`. The matcher compares each column with its own named comparison, so the run/session census sees both.
5. **Order inside the writer:** absent or wrong-state run → `run-gone`; recipient or programme mismatch → `recipient-changed`; existing `(runId, detail)` → `duplicate`. The identity check precedes the duplicate check, as the admission arm's does.
6. **"A throwing later write"** (spec section 4, Fault row) means a write after the observation row other than the evidence: the delivery's envelope stamp for the stall and landing notices, `supersedeTurnReports` for the turn report.
7. **The turn report's unreachable null claimant** (the verdict answers `send` only with a claimant) keeps today's write: the observation with no expectation and no mail. It sends nothing, so it binds nothing.

## Review Focus

1. A reclaim that rewrites a run's claimant while the stall watch awaits between reading the coordinator and queueing its report: the report must not go to the old coordinator, and the next pass must send once to the new one (Task 4, lane cases).
2. A checks fold whose mailed row meets a recipient change: the unmailed rows of the fold stay written, the fold's reading is not latched, and the next pass mails once (Task 4).
3. An older build after a rollback inserting four columns into the widened table: its row reads `admission-wake` and its wake still commits (Task 2, upgrade cases).
4. A duplicate observation for a run whose recipient has since changed: nothing is written and no evidence binds older mail (Task 3, the duplicate and recipient cases together).
5. A worker notice from the session arm for a run whose `sessionId` is not the session judged: refused, never sent to the stale session (Task 3, `sessionId` column case).

## File inventory (claims before the first source edit)

| File | Change | Held now by |
|---|---|---|
| `server/src/coord/schema.ts` | migration 185 | kit flows W5b worker, run 6086 |
| `server/src/coord/store.ts` | predicate, matcher, writer | own lists W3 worker, run 6123 |
| `server/src/coord/ports.ts` | the port member's new name | own lists W3 worker, run 6123 |
| `server/test/runSessionCensus.ts` | the matcher's `NOT_BINDING_SITES` entries | own lists W3 worker, run 6123 |
| `server/test/coord-db.test.ts`, `limit-samples-store.test.ts`, `overlord-autostart-store.test.ts`, `overlord-consent-store.test.ts`, `run-close-switch.test.ts` | version pins and rewind steps | kit flows W5b worker, run 6086 |
| `server/src/coord/stall.ts`, `rundefs.ts`, `rundefsTx.ts`, `admissionWakeTx.ts`, `turnReportTx.ts`, `landingControlTx.ts`, `landingNext.ts` | as tasks say | free at planning |
| `server/src/watch.ts`, `server/src/sleepLane.ts` | callers name the column; the checks hold | free at planning |
| `server/test/single-definition/admission-wake-mail.test.ts`, `admission-wake-provenance.test.ts`, `mail-revive.test.ts`, `stall-unattended-gate.test.ts`, and any other direct caller of `queueStallNotice` the typecheck names | census; renamed writer; the new required field | free at planning |
| new: `server/test/run-notice-provenance.test.ts`, `run-notice-provenance-faults.test.ts`, `run-notice-provenance-lanes.test.ts`, `run-notice-provenance-upgrade.test.ts`, `docs/superpowers/programs/desktop-polish/run-notice-provenance-second-slice.md` | | — |
| conditional: `server/test/mail-routes.test.ts` | only if its kebab scan reds on a new quoted word (Task 1, step 4) | free at planning |

---

### Task 1: Characterise today, and the vocabulary

**Files:**
- Create: `server/test/run-notice-provenance.test.ts` (the characterisation describe; later tasks add to this file)
- Modify: `server/src/coord/stall.ts` (`STALL_WRITE_MISSES`), `server/src/coord/rundefs.ts` (the notice words)

**Interfaces:**
- Produces: `STALL_WRITE_MISSES = ['duplicate', 'run-gone', 'recipient-changed'] as const` (so `StallWriteMiss` widens, and with it `StallNoticeQueued`, `LandingNoticeQueued` and `AdmissionWakeQueued`); `RUN_NOTICE_WORDS = ['admission-wake', 'stall', 'landing', 'turn-report'] as const` and `type RunNoticeWord`, in `rundefs.ts`.

- [ ] **Step 1: Write the characterisation, green on the base.** On a fixture database (`openCoordDb` in a `mkTmp` directory), with mail, delivery and observation ids made deliberately different (insert filler mail and run-event rows first): one new `queueStallNotice` run notice, one `queueLandingNotice` checks notice and one `turnReportAct` send each write exactly one observation, one mail and one delivery with today's subject, body, `runId` and `toId`; a second identical call is `duplicate` and writes nothing; `recordStallObservation` (a shadow row) and `recordObservation(..., {kind:'episode', ...})` (an unmailed checks row) each write one row and no mail. Commit this describe alone.
- [ ] **Step 2: Run it on the base.** `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/run-notice-provenance.test.ts` → PASS.
- [ ] **Step 3: Add the two vocabularies.** `'recipient-changed'` appended to `STALL_WRITE_MISSES` with its docstring line (a recipient or programme that changed since the caller read it; never `run-gone`). `RUN_NOTICE_WORDS` in `rundefs.ts` with a docstring naming the producer each word belongs to (Decision 1) and that no wire carries them.
- [ ] **Step 4: Typecheck and the vocabulary scans.** `ccrc test -- npx tsc --noEmit -p tsconfig.json`, then `ccrc test -- npx vitest run --maxWorkers=2 test/stall-vocabulary.test.ts test/mail-routes.test.ts`. If `mail-routes`' kebab scan reds on `admission-wake` or another notice word, export `isRunNoticeWord(token): boolean` beside `RUN_NOTICE_WORDS` and admit it there as one more union, with the comment shape the other unions use. Never add the words to `NOT_CODES`.
- [ ] **Step 5: Commit.**

### Task 2: The migration and the generalised writer

**Files:**
- Modify: `server/src/coord/schema.ts` (entry 185), `server/src/coord/store.ts` (`insertAdmissionWakeMail` → `insertRunNoticeMail`), `server/src/coord/ports.ts` (the member word), `server/src/coord/rundefsTx.ts` (the helper), `server/src/coord/admissionWakeTx.ts` (calls the helper)
- Modify tests: `coord-db.test.ts` (both `toBe(184)` pins → 185, one `MIGRATIONS[184]` comment line), the four rewind chains (`run-close-switch`, `limit-samples-store`, `overlord-autostart-store`, `overlord-consent-store`: a first line `ALTER TABLE admission_wake_mail DROP COLUMN notice; // 185, run notice provenance`; `limit-samples-store`'s pin `COORD_SCHEMA_VERSION - 59` → `- 60`), `admission-wake-provenance.test.ts` (the wrapped port's method name), `single-definition/admission-wake-mail.test.ts`
- Create: `server/test/run-notice-provenance-upgrade.test.ts`

**Interfaces:**
- Consumes: `RunNoticeWord` (Task 1).
- Produces: `CoordStore.insertRunNoticeMail(mailId: number, runId: number, program: string, eventId: number, notice: RunNoticeWord): boolean` (a plain INSERT naming all five columns, opens no transaction, true when one row was written); `bindRunNoticeMailTx(coord: Pick<WatcherCoordPort, 'insertRunNoticeMail'>, notice: RunNoticeWord, mailId: number, run: { id: number; program: string }, eventId: number): void` in `rundefsTx.ts`, which throws `Error('<notice> notice of run <id>: the evidence row for mail <mailId> was not written')` when the writer answers false.

- [ ] **Step 1: Write the failing upgrade cases** in `run-notice-provenance-upgrade.test.ts`, reusing the first slice's upgrade file's fixture style:
  - `upgrading a populated file at 184 adds the notice column, existing rows read admission-wake, and no other old mail gains a row` (a file built at version 184 with two evidence rows and three other mail rows; after `openCoordDb`, `SELECT notice FROM admission_wake_mail` is `['admission-wake','admission-wake']` and the row count is still 2).
  - `a frozen copy of today's admission insert, against the migrated file, writes a row labelled admission-wake` (the test keeps the literal `INSERT INTO admission_wake_mail (mailId, runId, program, eventId) VALUES (?, ?, ?, ?)` and runs it; the row's `notice` is `admission-wake`).
  - `the column has no CHECK: a word this build does not know inserts` (an INSERT of `notice = 'later-word'` succeeds).
  - `the schema's default is the vocabulary's admission word` (`MIGRATIONS[184]` contains `DEFAULT 'admission-wake'` and `RUN_NOTICE_WORDS` includes it).
- [ ] **Step 2: Run them, red.** Expected: the column does not exist.
- [ ] **Step 3: Add entry 185** to `MIGRATIONS`: `ALTER TABLE admission_wake_mail ADD COLUMN notice TEXT NOT NULL DEFAULT 'admission-wake';`, with a banner in the existing style: what it binds, the one writer and the one helper, no CHECK and why, that an older build's four-column INSERT still works and is labelled by the default, that the table must never be dropped or renamed (an older build's wake would throw), the positional-slot note and the re-measure command, which must print 184 before this entry is counted.
- [ ] **Step 4: Generalise the writer and add the helper.** Rename the store method and the port word; the census below names the old name nowhere. `queueAdmissionWake` calls `bindRunNoticeMailTx(coord, 'admission-wake', q.mailId, {id: w.runId, program: w.program}, seen.eventId)` in place of its own call and throw; its outcomes are unchanged.
- [ ] **Step 5: Widen the census** in `single-definition/admission-wake-mail.test.ts`: the table's writers are exactly `server/src/coord/store.ts#CoordStore.insertRunNoticeMail`, one plain INSERT; the method's only calling file is `server/src/coord/rundefsTx.ts`; and a third describe: the files that call `bindRunNoticeMailTx(` are exactly `admissionWakeTx.ts`, `rundefsTx.ts` and `turnReportTx.ts` (the last two land in Tasks 3 and 5: write the expected list now, so the case is red until they land), each with a CONTROL case in the file's existing style.
- [ ] **Step 6: Move the pins and the rewind chains** as the Files block says.
- [ ] **Step 7: Run.** `ccrc test -- npx vitest run --maxWorkers=2 test/run-notice-provenance-upgrade.test.ts test/admission-wake-provenance.test.ts test/admission-wake-provenance-upgrade.test.ts test/admission-wake.test.ts test/coord-db.test.ts test/migration-slots.test.ts test/run-close-switch.test.ts test/limit-samples-store.test.ts test/overlord-autostart-store.test.ts test/overlord-consent-store.test.ts test/single-definition/admission-wake-mail.test.ts` → PASS except the helper-callers case (red until Task 5). Server typecheck clean.
- [ ] **Step 8: Commit.**

### Task 3: The recipient check in the observation writer

**Files:**
- Modify: `server/src/coord/store.ts` (`ObservationPredicate`, `insertObservation`, the matcher), `server/test/runSessionCensus.ts` (`NOT_BINDING_SITES`)
- Test: `server/test/run-notice-provenance.test.ts` (describe `the observation writer's recipient check`)

**Interfaces:**
- Produces: `ObservationPredicate = { kind: 'active'; expect?: ObservedRunExpect } | { kind: 'episode'; episode: number; expect?: ObservedRunExpect } | { kind: 'admission'; refusedAt: number; claimedBy: string; program: string }` with `interface ObservedRunExpect { readonly column: 'claimedBy' | 'sessionId'; readonly id: string; readonly program: string }`, exported from `store.ts`. A mismatch on `active`/`episode` answers `{recorded: false, why: 'recipient-changed'}`; a predicate without `expect` behaves exactly as today.

- [ ] **Step 1: Write the failing cases**, each by calling `insertObservation` (and `recordObservation`) directly on a hand-built run:
  - `active, expect claimedBy matching: recorded` and `episode, expect claimedBy matching: recorded`.
  - `active, claimant changed: recipient-changed and no row` (run claimed by `coord-b`, expect `coord-a`); the same for `episode`.
  - `active, expect sessionId: a run whose worker changed is recipient-changed`.
  - `wrong programme: recipient-changed` (column matches, `program` does not).
  - `the identity check precedes the duplicate check: an existing detail with a changed claimant answers recipient-changed`.
  - `an absent or inactive run is still run-gone, never recipient-changed` (active arm on a closed run with a mismatched expectation).
  - `no expectation: today's answers` (each of the three outcomes with `expect` absent).
  - `the admission arm still answers run-gone for its own mismatch` (Task 6n's cases stay green; one pin here).
- [ ] **Step 2: Run them, red.** Expected: mismatches answer `recorded: true`.
- [ ] **Step 3: Implement.** The `active` and `episode` SELECTs read `state, claimedBy, sessionId, program` (their WHERE clauses unchanged); a pure `observedRunMatches(row, want: ObservedRunExpect): boolean` compares the named column with its own explicit comparison per column (`row.claimedBy !== want.id`, `row.sessionId !== want.id`) and the programme; the `admission` arm's compare-and-set calls the same matcher with `column: 'claimedBy'` and keeps answering `run-gone` (Decision 4). Replace the admission entry in `NOT_BINDING_SITES` with one entry per comparison the census now sees, each with its reason (one run re-read by id inside the caller's transaction against the recipient the caller read; no session is asked which run is its).
- [ ] **Step 4: Run** the new cases, `admission-wake-provenance.test.ts`, `admission-wake.test.ts`, `stall-store.test.ts`, `run-session-census.test.ts` and `landing-checks-lane.test.ts` → PASS.
- [ ] **Step 5: Commit.**

### Task 4: Stall and landing notices bind evidence, and every caller handles the word

**Files:**
- Modify: `server/src/coord/rundefsTx.ts` (`queueStallNotice`, `queueLandingNoticeTx`), `server/src/watch.ts` (`applyStall`, `applyStallSession`, `sweepBriefs`, `checksDeliver`; the sleep lane's wiring), `server/src/sleepLane.ts` (`tellCoordinator`), `server/src/coord/landingControlTx.ts`, `server/src/coord/landingNext.ts`, and the direct test callers of `queueStallNotice` the typecheck names
- Test: `run-notice-provenance.test.ts` (new-notice and duplicate cases), `run-notice-provenance-faults.test.ts`, `run-notice-provenance-lanes.test.ts`

**Interfaces:**
- Consumes: `ObservedRunExpect` (Task 3), `bindRunNoticeMailTx` (Task 2).
- Produces: `queueStallNotice`'s `n` gains the required `recipient: 'claimedBy' | 'sessionId'` (ignored by the runless arm); `LandingControlApplyResult`'s `no-send` reason becomes `LandingControlNoSendReason = NextLandingNoSendReason | Extract<StallWriteMiss, 'recipient-changed'>` (the L1 decider's own type is unchanged: it never gives the word).

- [ ] **Step 1: Write the failing transaction cases.** For `queueStallNotice` (worker notice with `recipient: 'sessionId'`, coordinator report with `'claimedBy'`) and `queueLandingNotice` (a checks notice): mail, delivery and observation ids made different; exactly one evidence row with the new mail id, the run, its programme, the observation id and the word (`stall`, `landing`). A recipient changed after the caller read it: no observation, mail, delivery or evidence, answer `recipient-changed`; a second call with the fresh recipient sends once. Duplicate: no second mail and no evidence; a hand-inserted older mail without evidence stays without it. Runless: `queueStallNotice(coord, null, ...)` and the landing cue's creation arm (`applyLandingControl` for a no-run entry, through `queueRunlessNoticeTx`) write no evidence. Unchanged writers: shadow rows, push-only rungs (`recordStallObservation`), the brief retry row and the checks lane's unmailed rows write the same rows as the Task 1 characterisation and no evidence; ordinary session mail (`queueSystemMail`) writes none.
- [ ] **Step 2: Write the failing fault cases** in `run-notice-provenance-faults.test.ts`, through a wrapped port (a `Proxy` over the real store whose named member throws or answers false once): the evidence insert throws; the evidence insert answers false; the delivery envelope stamp throws (Decision 6). Each leaves no observation, mail, delivery or evidence, and the same call after the fault is removed sends once with one evidence row.
- [ ] **Step 3: Write the failing lane cases** in `run-notice-provenance-lanes.test.ts`, driving each lane's real pass the way its existing suite does (`stall-sweep.test.ts`, `brief-landed.test.ts`, `landing-checks-lane.test.ts`, `landing-control.test.ts`, `stop-done-sweep.test.ts`), each with the recipient changed between the lane's read and its write by a wrapped port whose `insertObservation` first rewrites the run's claimant or worker, once:
  - stall run arm and session arm, brief not taken, checks end: nothing sent, nothing latched, the next pass sends once to the fresh recipient with one evidence row;
  - checks deliver: the fold's unmailed rows are written, the run is not marked gone, the reading is not latched (the next pass is not skipped), and the next pass mails once;
  - landing cue: the apply answers `{kind: 'no-send', reason: 'recipient-changed'}`, never `duplicate` or `episode-changed`;
  - restarted arm: a refused rung 2 is not resent within the pass (lost, as a `run-gone` one is);
  - sleep notice: a thrown evidence insert is logged and the notice is not resent.
  The fault row's lane clause: for the stall watch, the brief lane, the checks lane and the landing cue, a thrown evidence insert on one pass, then the next pass sends exactly once.
- [ ] **Step 4: Run them, red.**
- [ ] **Step 5: Implement.** `queueStallNotice`'s run arm passes `{kind: 'active', expect: {column: n.recipient, id: n.toId, program: run.program}}` (through `insertObservation`; `insertStallObservation` keeps its expectation-free form for the unmailed writers) and calls `bindRunNoticeMailTx(coord, 'stall', ...)` right after `insertSystemMailTx`. `queueLandingNoticeTx` passes `expect: {column: 'claimedBy', id: n.toId, program: run.program}` on its `episode` predicate and binds with `'landing'`. Callers name the column: `applyStall` and `applyStallSession` use `'sessionId'` for `to === 'worker'` and `'claimedBy'` otherwise; `sweepBriefs` and `tellCoordinator` use `'claimedBy'`. `checksDeliver` sets `held = true` on `recipient-changed`. `landingControlTx.ts#queueNotice` maps `recipient-changed` to its own no-send reason. `checksEnd`, `sweepBriefs`, the stall arms and the sleep notice need no other change: each already treats a not-queued answer other than `duplicate` as not sent; the lane cases pin that.
- [ ] **Step 6: Run** the three new files plus `stall-sweep`, `stall-store`, `stall-unattended-gate`, `mail-revive`, `brief-landed`, `landing-checks-lane`, `landing-control`, `landing-next-mail`, `stop-done-sweep`, `stop-done-working-idle`, `sleep-lanes-pin`, `feed-writers-pin`, `reclaim-pause-pin`, `rings/watcher-store-port.test.ts` → PASS; server typecheck and `test/tsconfig.tests.json` typecheck clean.
- [ ] **Step 7: Commit.**

### Task 5: The turn report binds evidence

**Files:**
- Modify: `server/src/coord/turnReportTx.ts`
- Test: `run-notice-provenance.test.ts`, `run-notice-provenance-faults.test.ts`

**Interfaces:**
- Consumes: `ObservedRunExpect`, `bindRunNoticeMailTx`.

- [ ] **Step 1: Write the failing cases.** A `send` verdict writes one evidence row (word `turn-report`, the new mail id, the run, its programme, the observation id); a claimant changed between `bindingOf`'s read and the observation write (a wrapped store whose `insertObservation` rewrites `claimedBy` first) answers `recipient-changed` with no observation, mail or evidence; the shadow row writes no evidence; faults (the evidence insert throws, answers false, `supersedeTurnReports` throws) leave nothing, and `turn-report-door.test.ts`'s route answers its existing `unmeasured` refusal with nothing persisted; the next report sends once.
- [ ] **Step 2: Run them, red.**
- [ ] **Step 3: Implement.** The live observation passes `expect: {column: 'claimedBy', id: run.claimedBy, program: row.program}` when `run.claimedBy` is set (Decision 7 otherwise), and `bindRunNoticeMailTx(coord, 'turn-report', q.mailId, row, observation.eventId)` runs after `insertSystemMailTx` and before `supersedeTurnReports`. The shadow row is unchanged.
- [ ] **Step 4: Run** the new cases, `coord-turn-report-act.test.ts`, `coord-turn-report.test.ts`, `turn-report-door.test.ts`, and the census file (its helper-callers case is now green) → PASS.
- [ ] **Step 5: Commit.**

### Task 6: Prove the guards have teeth, verify, and hand off

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/run-notice-provenance-second-slice.md`

- [ ] **Step 1: Deletion-sensitive proof, by hand** (the mutation script mutates Python, as Task 6n's note records). Each mutant is an edit, a run of the named files, and `git checkout -- <file>`; record before and after counts and the cases that went red:
  (a) `observedRunMatches`' claimant comparison made always equal; (b) its worker comparison made always equal; (c) its programme comparison made always equal; (d) the `expect` dropped from `queueStallNotice`; (e) from `queueLandingNoticeTx`; (f) from `turnReportAct`; (g) each of the three `bindRunNoticeMailTx` calls deleted; (h) `bindRunNoticeMailTx`'s throw on false deleted; (i) the `held = true` on `recipient-changed` in `checksDeliver` deleted; (j) the landing cue's mapping changed to `episode-changed`; (k) the notice word passed as `'admission-wake'` from each new producer. Each must turn a named case red, then green again on restore.
- [ ] **Step 2: Verify.** From `server/`: every file named in Tasks 1 to 5, the whole `test/single-definition/` directory, `run-session-census`, `coord-policy-rings`, `anchors`, `deviation-refs` and `mail-routes`; `ccrc test -- npx tsc --noEmit -p tsconfig.json` and `-p test/tsconfig.tests.json`. Re-run alone any file the CLAUDE.md flake list names before calling it a break.
- [ ] **Step 3: Write the task note**: what landed, red first (measured), the mutation table, verification, the migration slot as measured at push time, and every departure as `D-TBD-<slug>` with its reason.
- [ ] **Step 4: Re-measure the slot** (`git fetch origin` then the count command). If it is not 184, mail the coordinator and wait for a ruling before pushing.
- [ ] **Step 5: Commit, push once, open one draft PR** from the workspace branch naming the ticket `notice-provenance-second-slice` in words and citing no issue; send the wave-done.
