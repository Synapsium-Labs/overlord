# Admission wake provenance writer (Task 6n, `admission-wake-provenance-writer`)

The task note for Task 6n, written by its worker for the coordinator to fold into the ledger. It covers the plan task of that
name in `2026-11-23-desktop-polish-completion.md`, built against the spec `2026-12-13-admission-wake-provenance-design.md`
(approved for build 2026-12-14). Base: `main` at `043630c7ff`. Each claim says whether it was **measured** on this branch or
**inferred**. This is the forward-only writer only: it adds no route, projection, UI, setting, feed event or log line, and it
does not reopen the Programme Mail reader.

## 1. What landed

- **The admission arm of the observation writer checks identity.** `ObservationPredicate`'s `admission` member now carries
  `claimedBy` and `program` beside `refusedAt`. `CoordStore.insertObservation` reads the run by id under the D-6095 predicate as
  before (`claimedBy <> ''` stays), now also selecting its `claimedBy` and `program`, and keeps it only when both are exactly the
  candidate's (`admissionCandidateMatches`, a compare-and-set of that one row; section 4a says why it is not a SQL clause). A
  candidate that went stale in either is `run-gone` before the duplicate check, so the duplicate arm can no longer stamp on a
  stale identity. No second read.
- **A new table, migration slot 178** (177 when this note was written; section 4b says why it moved twice) in `server/src/coord/schema.ts`: `admission_wake_mail (mailId INTEGER PRIMARY KEY
  REFERENCES mail(id), runId INTEGER NOT NULL REFERENCES runs(id), program TEXT NOT NULL, eventId INTEGER NOT NULL)`. One table, no
  seed row, no CHECK. An older build opening a file at this version takes `db.ts` rule 3 and never names it. Its banner carries the
  positional-slot note (slot 175 was Kit wave 16's, 176 the start scope record's) and the re-measure command, which must print 176
  before this entry is counted (the brief's slot was 176; section 4b says why it moved):
  `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`.
- **One store method**, `CoordStore.insertAdmissionWakeMail(mailId, runId, program, eventId): boolean`, beside
  `markAdmissionWoken`: a plain INSERT (not `OR IGNORE`), opens no transaction, true when one row was written.
- **The producer** (`admissionWakeTx.ts#queueAdmissionWake`, signature and outcomes unchanged): passes the waiter's claimant and
  programme in the predicate; on the recorded arm inserts the mail and delivery as before, then the evidence row keyed by the
  MAIL row's id, then the stamp, then the blocks. A required write that reports no change after the guard passed throws (the
  transaction rolls back and rethrows; `wakeOne` already catches and logs): the evidence insert, the stamp on either arm, and
  `markBlockWoken` for a block `blockWokenWith` selected. A duplicate binds no evidence.
- **The port word** `'insertAdmissionWakeMail'` in `WatcherCoordMember` was added by the controller in its own commit
  (`2826758785`), not by this task, because `ports.ts` was held. With it the server typecheck is fully green.

## 2. Red first (measured)

The characterisation (2 cases) was committed alone and green on the base. The failing cases were then committed before any
source change and run against the base: **19 of 29 failed, 10 passed**, and each failure is the missing evidence or the missing
identity check, not a fixture error (the evidence reader answers `[]` while the table is absent, so a "no evidence" case cannot
fail for the missing table).

| Case | On the base | Why |
|---|---|---|
| New wake: one evidence row, ids made different (mail 6, run 9 in the measured run) | red | no evidence row |
| Request-linked run: notice still has a null `requestId`, one evidence row | red | no evidence row |
| Send-back waiter: same single row, send-back subject | red | no evidence row |
| Stale: changed claimant, wrong programme, each unobserved and observed (4) | red | the wake was queued, or the duplicate arm stamped, on a stale identity |
| Stale: newer refusal, no qualifying waiter, each unobserved and observed (4) | green | the base's refusal and wait predicates already refused these; kept as pins |
| Valid duplicate / old-format retry, stamp empty and older than the refusal (2) | green | behaviour unchanged by design; kept as pins |
| Faults: evidence insert throws, evidence insert false, stamp false, block stamp false (4) | red | the base neither calls the evidence insert nor checks the stamps' answers |
| Fault: stamp throws | red | it threw and rolled back on the base too; the retry then wrote no evidence |
| Duplicate arm's stamp false throws; non-matching block never selected (2) | red | the duplicate stamp's answer was ignored; the retry wrote no evidence |
| Neighbouring producers write no evidence | green | nothing wrote it; pin |
| Upgrade and older writer (3) | red | no migration creates the table |
| Census: writers are exactly the one method; its only statement is a plain INSERT (2) | red | no writer yet |

After the change: the three new files and `admission-wake.test.ts` (unchanged) are green (87 tests).

## 3. Mutation proof (measured, by hand)

`mutation-run.py` mutates a Python module, so it cannot run here. Each mutant was made by editing the source, running the named
files, and restoring the file with `git checkout -- <file>`. Before: the three new files green. After each mutant: the cases below
red; restored: green.

| Mutant | Cases that went red | Before / after |
|---|---|---|
| (a) delete `AND claimedBy = ? AND program = ?` from the admission arm in `store.ts` | the four stale-candidate cases for a changed claimant and a wrong programme (unobserved: a notice was queued; observed: answered `duplicate`) | 0 red / 4 red of 23 |
| (a') after section 4a's change: make `admissionCandidateMatches`' comparison `if (false)` | the same four cases | 0 red / 4 red of 25 |
| (b) delete the `insertAdmissionWakeMail` call and its guard in `admissionWakeTx.ts` | the new-wake, request-linked and send-back cases, five fault cases, the non-matching-block case, and the older-writer case that expects an existing evidence row | 0 red / 10 red of 29 |

## 4. Verification (measured)

Every run went through `ccrc test --`, from `server/`, in the foreground.

- `admission-wake-provenance.test.ts`, `admission-wake-provenance-upgrade.test.ts`, `admission-wake.test.ts`, `coord-db.test.ts`,
  `migration-slots.test.ts`, `block-wake-lane.test.ts` and the whole of `test/single-definition/`: 70 files, 2255 passed, 1
  skipped, 1 failed. The one failure was `single-definition/advance-switches.test.ts` ("the pin scan parses only the test files
  that spell a W1a basename") timing out at 20 s under the load of that batch; **re-run alone it is green** (53 of 53).
- Neighbouring migration and store suites that read `COORD_SCHEMA_VERSION`, plus `coord-policy-rings`, `anchors` and
  `deviation-refs`: 10 files, 541 passed.
- `tsc --noEmit -p tsconfig.json`: no error. `tsc --noEmit -p test/tsconfig.tests.json`: no error in `server/`; the box this ran on
  has no `agent/` dependencies installed, so the only lines it printed were `agent/src` "cannot find module `ws`" errors, which
  belong to that environment and not to this change.
- `coord-db.test.ts`: the two `toBe(175)` pins of `COORD_SCHEMA_VERSION` and `MIGRATIONS.length` moved to 176, each with one added
  `MIGRATIONS[175]` line in the existing list style. The Kit slot pin (`expect(SLOT).toBe(175)`) is unchanged.

## 4a. The first fast run was red (measured), and the fix

The pull request's first fast run, on the first pushed head, failed in four server shards. These tests were not in the local runs:

- **The run/session census** (`run-session-census.test.ts`) read `claimedBy = ?` in the admission SQL as a site that decides a
  binding by hand, and counted `insertObservation` as a fifth store binding reader (ceiling four). The identity check is now a
  compare-and-set of the one row read by id (`admissionCandidateMatches`, section 1), and `runSessionCensus.ts`'s
  `NOT_BINDING_SITES` names that comparison with its reason, beside `closeRun`'s. The readers are back to the pinned four.
  Behaviour is unchanged (mutant a').
- **Four migration-rewind tests** (`run-close-switch`, `limit-samples-store`, `overlord-autostart-store`,
  `overlord-consent-store`) build a database at the newest version, undo migrations by hand, newest first, and reopen. Each met
  `table admission_wake_mail already exists`, and `limit-samples-store` pins its slot's distance from the newest
  (`COORD_SCHEMA_VERSION - 50`). Each chain now drops `admission_wake_mail` first, and the pin is `- 51`. Those files were held by
  Kit wave 17's worker, who agreed to the exact diff. Its own migration adds a line in the same four chains: whoever lands
  second adds its line above the other's and moves the pin once more.

After the fix, the four files, the census, `coord-db` and the admission-wake files pass together (10 files, 364 tests).

## 4b. Main took slot 176, so this entry is 177

The fixed head started no checks: the pull request conflicted with `main`, which had landed slot 176 (the start scope record,
coordinator unattended work M2-3) while this round ran. The conflict probe answered a conflict, so `main` was absorbed by one
merge, and the entry moved up to 177. The `coord-db` pins read 177 with a `MIGRATIONS[176]` line after the start scope record's;
each of the four rewind chains drops `admission_wake_mail` first and then `coord_start_scopes`, and the `limit-samples-store` pin
is `- 52` ("fifty-two"). Kit wave 17's worker and the coordinator unattended work U4 worker take the next slots after this one.

Then `main` took 177 as well (#5047), and the pull request left the merge queue on the conflict. The worker merged `main` again
(`419d0b28`) and the entry moved to **178**: the `coord-db` pins read 178, each rewind chain drops `admission_wake_mail` first,
and the `limit-samples-store` pin is `- 53`. That head is the one that landed (`1ebc849a`, 2026-12-15). The figures in
sections 2 to 4a were measured at earlier heads; the ledger's entry for wave 247 records the corrections from review 6044.

## 5. Departures from the brief (none from the plan)

- **Census scan (a departure from the brief, not the plan).** The plan asks only for a writer census under
  `server/test/single-definition/`. The census (`single-definition/admission-wake-mail.test.ts`) reads
  `sqlStatements.ts#sqlWrites`, the one scan, and not `writers-map.test.ts#tableWriters`. The brief named the latter, but importing a test file into another
  registers all of its describes again inside the importer; `tableWriters` is a three-line wrapper over `sqlWrites`, and
  `row-revisions.test.ts` already reads the scan the same way. The writer key format is the same
  (`file#Class.method`). `writers-map.test.ts` itself was held and is untouched, so its coord.db table list does not name the new
  table; the new file is its census.
- **A second census, a real lane case (review fix round).** The same census file also scans `server/src`, `agent/src` and `shared`
  for a call of `insertAdmissionWakeMail(` and holds `admissionWakeTx.ts` to be the only caller (with a control case); and the
  capacity-block-only case now drives the real lane pass (`admissionWakePass`) instead of rebuilding the lane's block wake by hand,
  with a control case where the same pass over a refused run does write its evidence row.
- **No `mutation-run.py`** (section 3), for the reason given there.
- **Nothing else.** The mail helper, the delivery schema, `ports.ts` (the controller's word), `watch.ts` and
  `migration-slots.test.ts` are untouched. Section 4a's test edits answer the first fast run, and section 4b's the merge of `main`;
  neither changes behaviour.

## 6. For the reviewer

- A missing evidence row means "no verified binding from this writer", never "another producer": mail an older build sends, before
  or after a rollback, has none, and a retry of such a wake is a `duplicate` that binds nothing (proved in the upgrade file).
- The lane still charges its in-memory wake budget before the write; a thrown wake is logged by `wakeOne` and is not retried
  inside the same pass. That is the design's stated behaviour, not a change.
- Landing proves the writer exists. It does not prove the reader, the installed build or any access change.
