# Run notice provenance, the remaining notices: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bind the fifteen remaining run notices to their run, as section 2 of the spec lists them. Inside the transaction that sends each notice, re-read the bound run, check the recipient, and record the run's newest transition row as the evidence's anchor. Three notices hold on a mismatch and twelve send unbound.

**Architecture:** This extends the landed first half (PR 5153) in place. It adds one store read and one pure identity decider, which the observation arms and the read share. It adds a second, anchor form of the notice helper, over the same writer, and an optional binding on `queueSystemMail` and `queueRunlessNoticeTx`. It edits each producer to pass that binding or to call the anchor form, and makes two producer changes of its own: the landing decider reads the mail's answer (change 7), and the review kept callback throws a hold (change 8). No migration, no `run_events` row, no route word.

**Tech Stack:** TypeScript, `node:sqlite` (`DatabaseSync`), Fastify and vitest, in the `server/` package.

**Spec:** `docs/superpowers/specs/2026-12-16-run-notice-provenance-remaining-design.md`, approved for build on 2026-12-18 (item 1310) with its four decisions and six helper changes. Background: the first half's spec `docs/superpowers/specs/2026-12-15-run-notice-provenance-design.md`, its plan `docs/superpowers/plans/2026-12-16-run-notice-provenance-second-slice.md` and its note `docs/superpowers/programs/desktop-polish/run-notice-provenance-second-slice.md`.

**Base:** main `96ad42eeff` (measured 2026-12-18; `origin/HEAD` equals this workspace's `HEAD`).

## Global Constraints

- No migration. Evidence rows go into `admission_wake_mail` through `CoordStore.insertRunNoticeMail` alone. If a migration seems needed, stop and mail the coordinator before writing it.
- No row is written to `run_events` by anything this plan adds. D-3584 is untouched.
- Every producer keeps its selection, dedupe, pause, mail-disabled and capacity checks, and each mail keeps its subject, body, `runId` field, `requestId` and `wake`. The eight runless notices keep an empty mail `runId`.
- No route, route word, projection, UI, setting or access grant.
- Every test and typecheck runs through `ccrc test -- <command>` from inside `server/`, vitest with `--maxWorkers=2`, in the foreground.
- This repository is public: no private names, hosts, absolute paths or tracker ids in code, tests, commits, the note or the PR. Fixtures use `coord-a`, `worker-a`, `project-a` (`server/test/runNoticeFixture.ts`).
- Every implementer and reviewer brief carries these two sentences word for word:
  Remove only literal paths you have written out, never a path held in a variable or built by a command, a glob after a `cd`, or a path inside `bash -c`. Leave temporary directories to the reaper, or name them in full.
  The approval surface's deny matches names in plain prose, not only commands, so a note, a heredoc or a mail never names the approval files (the verifier script, the signing keys, the approval client verb or the approvals route): describe them in words.
- Every edit to a tracked file goes through the file tools (Edit or Write), never a shell heredoc, `sed -i` or a script.
- `GROWTH_LIMIT` is 40 net code lines for `store.ts`, `watch.ts`, `routes.ts` and `server.ts` (`server/test/growthCheck.ts`). `stall.ts` has a cap of 1513 code lines (`server/test/growth-caps/server-src-coord-stall-ts.json`). Run the growth check armed (`GROWTH_CHECK=1`) before the push.
- A departure from the spec or this plan goes in the task note as `D-TBD-<short-slug>` with its reason. The coordinator allocates the numbers.

## Review Focus

1. **A hold mistaken for a send, or the reverse.** The answer `{queued:false}` today means "duplicate". A hold must carry `held`, and a duplicate must keep its bare form, so the landing decider can tell them apart (F-6). Task 4 pins all four answer shapes, and Task 6 pins the landing verdict on each.
2. **A run at `planned` with a changed recipient.** Which wins, `recipient-changed` or `no-witness`? This plan fixes the order: `run-gone`, then `recipient-changed`, then `no-witness` (F-8). Task 4 pins it in both modes.
3. **The anchor form called where a transaction is already open.** It must open none (F-7). The item callbacks run it inside `raiseItemWithMail` and `moveItemWithMail`, and the landing doors inside the authority writer. A `BEGIN IMMEDIATE` there throws, so the item and landing door cases in Tasks 7 to 9 prove it. Task 4 adds a direct case inside an outer `tx`.
4. **A runless mail whose binding runs against the mail's own `runId`.** The binding's run and the mail's `runId` field are separate parameters. Task 4 pins a runless mail bound to run N with `mail.runId` null, and Task 10's runless row covers all eight notices.
5. **The redraw of a close refused item.** That ask now sends unbound, so review 6163's F-1, the drop on a redraw, is gone. Task 8 keeps one redraw case to show that a redraw still raises and mails once, bound or unbound.

---

## 1. The carried findings (F-6 to F-17), re-measured on `96ad42eeff`

Review 6163 numbered these against the spec's second draft. Each was re-read against the spec as approved and against main at `96ad42eeff`.

| Finding | Still true on main and in the spec? | Class | Answer |
|---|---|---|---|
| F-6 duplicate outcome in the landing verdict's mail fact | Yes. Change 7 names the end for a hold and for a sent or unbound answer only. `queueSystemMail` answers a bare `{queued:false}` for an outstanding duplicate | Plan task, with a proposed answer: **Task 6** | **Proposed:** the mail fact has three words, `sent`, `held` and `duplicate`. `duplicate` ends as `sent` does: the record, then the latch, which is exactly what `deliver` does today when it ignores the answer. It cannot arise in one synchronous pass, because `toldMail` (`hasMailWithSubject`, every delivery state) has just answered false for the same sender, run, recipient and subject. It is a word of its own so that the verdict stays total and can never read a duplicate as a hold. A hold that latched would stop the notice forever, and a duplicate that never latched would re-read on every pass. |
| F-7 the anchor form must open no transaction | Partly answered by the spec. Change 6: "`queueRunlessNoticeTx` opens no transaction, because its caller holds one". The anchor form's own body is not said to open none | Plan task, with a proposed answer: **Task 4** | **Proposed:** the anchor form, `sendRunNoticeTx`, opens no transaction, as `insertSystemMailTx` and `bindRunNoticeMailTx` open none: `tx` is `BEGIN IMMEDIATE` and not re-entrant. Each caller holds the one transaction. `queueSystemMail` opens its own with a binding or without one. `queueRunlessNoticeTx` and the item callbacks run inside their caller's. Proof: a direct case calls `sendRunNoticeTx` inside an outer `tx` and it commits once. Every item, landing door and route case of Tasks 7 to 9 runs it inside a held transaction, where a nested `BEGIN` would throw. |
| F-8 the order when a run both mismatches and has no transition row | Yes. Section 4 says `no-witness` "holds in both refusal modes" and does not order it against a mismatch | Plan task, with a proposed answer: **Task 4** | **Proposed:** `run-gone` (absent, or the expected programme differs), then `recipient-changed`, then `no-witness`. A mismatch is decided first because it is the fact a hold exists for: a held notice is re-read next pass, while a `no-witness` send to a stale recipient would never be repaired. In `send-unbound` mode every reason sends, and the answer names the first that failed. In `hold` mode `run-gone` and `recipient-changed` hold and `no-witness` sends. This changes no decision: a run with no transition row and the right recipient still sends in both modes. |
| F-9 the `dequeued:#` survivor at `planned` must be bound to the dequeued session | Yes. Section 4's bullet does not state the precondition | Plan task: **Task 6**'s `no-witness` case opens wave N+1's run bound to the dequeued session, through `openRun`'s bind at open, so `bindingsOf(session).worker()` lists it and `survivorOf` picks it | — |
| F-10 wave N+1's brief cannot be a duplicate | Yes. Section 9's last dedupe sentence is still a case that tests no dedupe (`hasOutstandingMail` keys on the run) | Plan task: **Task 5** keeps that case and labels it a CONTROL (two runs, two briefs, each bound to its own run). It adds the real dedupe case: a second `wave-brief` for the same run while the first is outstanding sends nothing and writes no evidence, and after an ack one is sent again with its own evidence | — |
| F-11 the new read must reach `queueSystemMail`'s port | Answered by the spec in part. Change 6: "The binding carries its own narrow handle, the run read and the evidence writer". Not said: where the read lives | Plan task: **Task 3** makes the read a `CoordStore` method and a `WatcherCoordMember`, so `wrapStore` (`runNoticeFixture.ts`) can wrap it for the landing hold test. The handle is `Pick<WatcherCoordPort, 'runNoticeAnchor' \| 'insertRunNoticeMail'>` | — |
| F-12 "Routes answer an error with nothing kept" | Yes, the sentence stands in section 9's Fault row. `recordRejection` writes its audit row before and outside the mail's transaction, and a dispatch has committed before its brief | Plan task: **Task 10**'s fault cases assert that nothing from **the mail's transaction** survives (mail, delivery, evidence), and that the audit row and the dispatch commit stand exactly as today. The note records the reading | — |
| F-13 the abandon's expected programme source | No. The spec as it stands passes none: "Dispatch abandoned \| the abandoned run \| none: it would be the run row \| `claimedBy`, which the abandon compared inside its close" | Already answered by the spec | — |
| F-14 "`claimedBy` has several writers" | Yes, as wording. On main one statement writes it on an existing run (`UPDATE runs SET claimedBy = ?, coordProject = ? WHERE program = ? …`, `store.ts`, the programme reclaim), reached by the hand-over, the release and the reclaim, plus `openRun`'s insert | Plan task, the note: no build consequence. The tests change a claimant with the fixture's `reclaimTo`, the same row effect. **Task 11** records the corrected shape in the note | — |
| F-15 "No arm admits the states" is too strong | Answered by the spec as it stands, for the part with a build effect: "The abandon's journal row is a `run_events` observation, but `recordRunEvent` writes it after the abandon has committed, inside a `try` that only warns". The rest is wording in a section that ships no code. Its conclusion stands on the other two bullets (a forever dedupe, three readers that move) | Already answered by the spec | — |
| F-16 two compare mechanisms for one fact; derive the unbound list | Yes. Change 3 names one decider and does not say what happens to the admission arm's SQL predicate. "The words" says derived, but nothing pins it | Plan task, with a proposed answer: **Tasks 2 and 3** | **Proposed:** one pure decider, `runIdentityDiff(row, want)` in `rundefs.ts`, answers `'program' \| 'recipient' \| null`. Every identity compare calls it: the admission arm (which keeps its word `run-gone`), the `active` and `episode` arms (`recipient-changed`, as on main) and the anchor read (`run-gone` for `program`, `recipient-changed` for `recipient`). `observedRunMatches` is deleted. The admission arm's SQL keeps `state IN idle`, `admissionWaitSince`, `lastRefusedAt = ?` and `claimedBy <> ''`. Those decide which run is an admission candidate at all, a state predicate shared with `admissionWaiters`, and none compares an expected recipient, so one identity compare remains. The unbound list is `UNBOUND_REASONS`, built in `stall.ts` from `STALL_WRITE_MISSES` less `duplicate`, plus `no-witness`. A single-definition case pins that `'no-witness'` is quoted in that one file and that `'run-gone'` and `'recipient-changed'` are not spelled again beside it. The anchor form takes the caller's `fromId` through (the withdraw mail is sent from `coordinator`), pinned in Task 9 |
| F-17 "several awaits"; the `briefQueued` gate | Yes. On main one await, `readSkillState`, sits between the dispatch commit and the send. The brief is mailed only when `briefQueued` is true | Plan task: **Task 5** adds the `briefQueued: false` case (no mail, no evidence) to "sends nothing in the cases it does not". The wording "several" has no build effect, and the note records it (**Task 11**) | — |

**Nothing needs your ruling.** None of the four proposals changes an approved decision or one of the six helper changes. F-6 adds a fact word inside change 7. F-7 and F-8 state an order and a rule the spec implies. F-16 states change 3's reach.

## 2. Two answers the plan gives where section 9 asks

- **The stale child at `planned`: built at the producer's step, not through the sweep.** On main the only way to a child whose minting run is at `planned` is a dispatch that minted the child (`spawnFresh`) and then did not commit, which leaves the run at `planned`. Driving that through `childReclaimSweepVerdict` needs the ccd harness, a seven-day idle child and a failed dispatch commit. So Task 5 builds the case at `childReclaimStaleTold`, the executor's told step, with the request the sweep hands it (`stale` set, `runId` naming a `planned` run that has a claimant). That function reads the coordinator and sends, so the binding under test is the real one. The note says why the sweep path is not driven.
- **"Moved after the decision" (a work-close refusal anchored on the move into `working`).** Built with a fake `runCcd` in the close deps. On its first call it advances the run from `dispatched` to `working` through the store, then answers a measurement that refuses. The refusal mail is anchored on that transition row (Task 5).

## 3. Files

| File | Change | Task | Claim |
|---|---|---|---|
| `server/src/coord/rundefs.ts` | 15 words; anchor-kind table; `runIdentityDiff` | 2, 3 | free |
| `server/src/coord/stall.ts` | `UNBOUND_REASONS`, `UnboundReason`, `RunNoticeHeld` | 2 | free |
| `server/src/coord/landingWrites.ts` | `LANDING_WITHDRAW_NOTICE_WORDS` const; `LandingWithdrawNotice['word']` derived from it | 2 | free |
| `server/src/coord/store.ts` | `runNoticeAnchor` read; observation arms call `runIdentityDiff` | 3 | free |
| `server/src/coord/ports.ts` | `'runNoticeAnchor'` member | 3 | free |
| `server/src/coord/rundefsTx.ts` | `sendRunNoticeTx`; binding on `queueSystemMail` and `queueRunlessNoticeTx` | 4 | free |
| `server/src/coord/dispatch.ts`, `close.ts`, `abandonDeadDispatch.ts`, `childReclaimStale.ts` | bindings | 5 | free |
| `server/src/coord/landing.ts`, `server/src/watch.ts` | change 7 | 6 | free |
| `server/src/coord/landingDoorsTx.ts` | binding | 7 | free |
| `server/src/coord/endRequest.ts`, `reviewRelease.ts`, `runCloseRefusals.ts` | anchor form; change 8 | 8 | free |
| `server/src/coord/routes.ts` (advance refusal) | binding | 9 | **held: kit w24, claim 11396** |
| `server/src/coord/ledgersRoutes.ts` (withdraw, decline) | anchor form | 9 | **held: kit w24, claim 11396** |
| `server/test/single-definition/admission-wake-mail.test.ts` | the census | 10 | free |
| `server/test/landing-verdict.test.ts` | change 7 steps | 6 | free |
| `server/test/runNoticeFixture.ts` | new fixtures (planned run, review run, close lane run) | 4 to 10 | free |
| New: `server/test/run-notice-anchor.test.ts`, `-producers.test.ts`, `-landing.test.ts`, `-items.test.ts`, `-faults.test.ts` | the proofs | 2 to 10 | new |
| New: `docs/superpowers/programs/desktop-polish/run-notice-provenance-remaining.md` | the task note | 1, 11 | new |

`server/test/mail-routes.test.ts`'s kebab scan already admits every `RUN_NOTICE_WORDS` member through `isRunNoticeWord`, so it needs no edit unless the run shows otherwise. Existing producer test files that a binding turns red (for example a row count that now sees an evidence row) are edited only in that count, and each is named in the note.

**One PR, with the held files last.** This is one dependent chain (vocabulary, read, helper, producers, proofs), about the size of the first half. Tasks 1 to 8 and 10 touch no held file. Task 9 touches the two files kit w24 holds, in three small hunks: one binding in `advanceAct`, and two callback bodies in the withdraw `move` and the decline door. The proposal is that the coordinator settles the order as in wave 254: build everything locally, edit the two held files after the holder agrees, and push once. **If the kit claim cannot clear in time, the cut is after Task 8:** PR A is Tasks 1 to 8, 10 and 11, with the census listing only the callers it has. PR B is Task 9 plus its two census lines and its three proof rows.

## 4. Interfaces (decided here, used by every task)

```ts
// stall.ts (Task 2)
export const UNBOUND_REASONS: readonly UnboundReason[];        // ['run-gone', 'recipient-changed', 'no-witness'], derived
export type UnboundReason = Exclude<StallWriteMiss, 'duplicate'> | 'no-witness';
export type HeldReason = Exclude<UnboundReason, 'no-witness'>;
export class RunNoticeHeld extends Error { readonly held: HeldReason }   // change 8's one typed error

// rundefs.ts (Tasks 2, 3)
RUN_NOTICE_WORDS gains, in this order: WAVE_BRIEF_SUBJECT, 'work-close-refused', 'review-close-refused', 'advance-refused',
  DISPATCH_ABANDON_SUBJECT, 'landing-merged', 'landing-dequeued', 'child-stale-reclaimed', ...LANDING_WITHDRAW_NOTICE_WORDS,
  'end-request-ask', 'review-kept-ask', 'close-refused-ask', 'end-request-withdrawn', 'end-request-declined'
export const RUN_NOTICE_ANCHOR: { readonly [W in RunNoticeWord]: 'observation' | 'transition' };  // the first four 'observation'
export interface RunIdentityWant { readonly recipient?: { readonly column: 'claimedBy' | 'sessionId'; readonly id: string }; readonly program?: string }
export function runIdentityDiff(row: { claimedBy: string | null; sessionId: string | null; program: string }, want: RunIdentityWant): 'program' | 'recipient' | null;

// store.ts / ports.ts (Task 3)
CoordStore.runNoticeAnchor(runId: number): { state: string; program: string; claimedBy: string | null; sessionId: string | null; transitionId: number | null } | null;

// rundefsTx.ts (Task 4)
export interface RunNoticeBinding {
  readonly handle: Pick<WatcherCoordPort, 'runNoticeAnchor' | 'insertRunNoticeMail'>;
  readonly notice: RunNoticeWord; readonly runId: number; readonly want: RunIdentityWant; readonly mode: 'hold' | 'send-unbound';
}
export type RunNoticeSent =
  | { queued: true; mailId: number; deliveryId: number; eventId: number }
  | { queued: true; mailId: number; deliveryId: number; unbound: UnboundReason }
  | { queued: false; held: HeldReason };
export function sendRunNoticeTx(
  coord: Pick<WatcherCoordPort, 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>,
  b: RunNoticeBinding,
  run: (Pick<RunRow, 'program'> & Partial<Pick<RunRow, 'wave' | 'waveOf'>>) | null,   // the envelope's run, as insertSystemMailTx takes it
  m: Parameters<typeof insertSystemMailTx>[2],                                       // the mail as today; m.runId may be null
): RunNoticeSent;
queueSystemMail(coord, run, m): SystemMailQueued;                        // unchanged answer without a binding
queueSystemMail(coord, run, m, b: RunNoticeBinding): RunNoticeSent | { queued: false };   // { queued:false } = duplicate
queueRunlessNoticeTx(coord, n): StallNoticeQueued;                        // unchanged without a binding
queueRunlessNoticeTx(coord, n, b: RunNoticeBinding): RunNoticeSent | { queued: false; why: 'duplicate' };
```

`sendRunNoticeTx`'s order is section 4's: the read, `runIdentityDiff`, the mode's decision (F-8's order), `insertSystemMailTx`, then `insertRunNoticeMail` with `transitionId` only when bound. It throws, as `bindRunNoticeMailTx` does, when the writer answers false. It opens no transaction. `bindRunNoticeMailTx` (the observation form) is unchanged.

---

### Task 1: The task note, with the carried findings

**Files:** Create `docs/superpowers/programs/desktop-polish/run-notice-provenance-remaining.md`.

- [ ] **Step 1:** Write the note's sections: "1. Carried findings" (section 1's table of this plan, each row marked measured or inferred), "2. Answers section 9 asked for" (section 2 above), then empty headings "3. What landed", "4. Red first", "5. Deletion-sensitive proof", "6. Departures", "7. Verification", which later tasks fill.
- [ ] **Step 2:** Commit: `docs(note): run notice provenance remaining, carried findings (desktop polish wave 272)`.

### Task 2: The vocabulary, the unbound reasons and the held error

**Files:** Modify `server/src/coord/rundefs.ts`, `server/src/coord/stall.ts` and `server/src/coord/landingWrites.ts`. Test: `server/test/run-notice-anchor.test.ts` (new), plus a new `describe` in `server/test/single-definition/admission-wake-mail.test.ts`.

**Interfaces:** produces `RUN_NOTICE_WORDS` (19 words), `RUN_NOTICE_ANCHOR`, `UNBOUND_REASONS`, `UnboundReason`, `HeldReason`, `RunNoticeHeld` and `LANDING_WITHDRAW_NOTICE_WORDS` (section 4).

- [ ] **Step 1: Failing tests.** `run-notice-anchor.test.ts` › "vocabulary":
  - `RUN_NOTICE_WORDS` equals the four landed words followed by the fifteen in section 4's order, and has no repeats.
  - `RUN_NOTICE_WORDS` includes `WAVE_BRIEF_SUBJECT`, `DISPATCH_ABANDON_SUBJECT` and both `LANDING_WITHDRAW_NOTICE_WORDS`, by identity with the imported constants.
  - `Object.keys(RUN_NOTICE_ANCHOR).sort()` equals `[...RUN_NOTICE_WORDS].sort()`. The first four map to `'observation'` and the fifteen to `'transition'`.
  - `UNBOUND_REASONS` equals `['run-gone', 'recipient-changed', 'no-witness']`.
  - `new RunNoticeHeld('recipient-changed')` is an `Error` whose `.held` is `'recipient-changed'`.

  Single-definition: `'no-witness'` is quoted in exactly one file under `server/src`, `shared` and `agent/src` (`stall.ts`). Also, `stall.ts`'s `UNBOUND_REASONS` initialiser names `STALL_WRITE_MISSES` and quotes neither `'run-gone'` nor `'recipient-changed'`, with a CONTROL fixture that respells them and is refused.
- [ ] **Step 2:** Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/run-notice-anchor.test.ts test/single-definition/admission-wake-mail.test.ts`. Expected: FAIL (the names are not exported).
- [ ] **Step 3: Implement.**
  - `landingWrites.ts`: `export const LANDING_WITHDRAW_NOTICE_WORDS = ['landing-withdrawn', 'landing-held'] as const;`, with `LandingWithdrawNotice['word']` typed as `(typeof LANDING_WITHDRAW_NOTICE_WORDS)[number]`.
  - `rundefs.ts`: the widened tuple, built by spreading the constants, so each word keeps its literal type. Check that `briefwatch.ts`'s and `shared/dispatch-abandon.ts`'s constants are literal-typed, and add `as const` at their definitions if not. Then `RUN_NOTICE_ANCHOR`.
  - `stall.ts`: on or beside `STALL_WRITE_MISSES`'s lines, `UNBOUND_REASONS` as `[...STALL_WRITE_MISSES.filter((w): w is Exclude<StallWriteMiss, 'duplicate'> => w !== 'duplicate'), 'no-witness'] as const satisfies readonly UnboundReason[]`, then `RunNoticeHeld`.

  Measure `stall.ts` against its cap of 1513 first. If the lines do not fit, put `RunNoticeHeld` in `rundefsTx.ts` and record it as `D-TBD-held-error-home`. Check `coord-policy-rings` for the new `rundefs.ts` → `landingWrites.ts` and `briefwatch.ts` imports, and check for an import cycle. If a ring refuses, move the constant to its narrowest allowed home and record it as `D-TBD-word-home`.
- [ ] **Step 4:** Run the same files, plus `test/mail-routes.test.ts`, `test/coord-policy-rings.test.ts`, `test/single-definition/update-stall.test.ts` and `test/run-notice-provenance.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(coord): the remaining run notice words, unbound reasons and held error`.

### Task 3: One identity decider, and the anchor read

**Files:** Modify `rundefs.ts` (`runIdentityDiff`), `store.ts` (the observation arms; `runNoticeAnchor` beside `insertRunNoticeMail`) and `ports.ts`. Test: `run-notice-anchor.test.ts`.

**Interfaces:** consumes nothing new. Produces `runIdentityDiff`, `RunIdentityWant` and `CoordStore.runNoticeAnchor` (section 4).

- [ ] **Step 1: Characterise first.** Run `test/run-notice-provenance.test.ts`, `-lanes`, `-faults` and `test/admission-wake-provenance.test.ts` on the base, and record the counts in the note §4. These pin the observation arms' words today. They must stay green, unchanged.
- [ ] **Step 2: Failing tests** (`run-notice-anchor.test.ts` › "identity and anchor"):
  - `runIdentityDiff`: `{}` → null. A matching recipient and programme → null. A differing programme → `'program'`, even when the recipient also differs (programme first). A differing `claimedBy` or `sessionId` → `'recipient'`. A `sessionId` want ignores `claimedBy`, and the reverse.
  - `runNoticeAnchor`: an absent run → null. A run fresh from `openRun` → `transitionId: null`. After `planned`→`dispatched`→`working` → the id of the second transition row. After an observation row (`insertStallObservation`) and a `recordRunEvent` row written later → still that transition id. Set up mail, delivery and event id sequences so the ids differ, as the first half's fixture does.
  - It writes nothing: the counts from `countsOf` are equal before and after.
- [ ] **Step 3: Implement.**
  - `runIdentityDiff` as specified.
  - `observedRunMatches` is deleted. The admission arm calls `runIdentityDiff(run, { recipient: { column: 'claimedBy', id }, program })` and answers `run-gone` on any non-null. `active` and `episode` answer `recipient-changed` on any non-null, as on main.
  - `ObservedRunExpect` stays the observation arms' type (column, id and programme all required), so their callers do not change. It adapts to `RunIdentityWant` in one place.
  - `runNoticeAnchor`: one `SELECT state, program, claimedBy, sessionId, (SELECT MAX(id) FROM run_events WHERE runId = runs.id AND fromState <> toState) AS transitionId FROM runs WHERE id = ?`.
  - Add `'runNoticeAnchor'` to `WatcherCoordMember` in its sorted place.
- [ ] **Step 4:** Run Step 1's files, the new file, `test/rings/watcher-store-port.test.ts` and `test/coord-store.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(coord): one run identity decider and the run notice anchor read`.

### Task 4: The anchor form, and the bindings on the two mail helpers

**Files:** Modify `rundefsTx.ts`. Modify `runNoticeFixture.ts`: add `plannedRun(s, {sessionId?, claimedBy?})`, `evidenceOf(s, mailId)` and `wrapAnchor(real, rewrite)`, which wraps `runNoticeAnchor` to report another claimant, worker or programme, or none. Test: `run-notice-anchor.test.ts`.

**Interfaces:** consumes Tasks 2 and 3. Produces `RunNoticeBinding`, `RunNoticeSent`, `sendRunNoticeTx`, and the binding overloads of `queueSystemMail` and `queueRunlessNoticeTx` (section 4).

- [ ] **Step 1: Failing tests** (› "the anchor form"). Each case states the mail, delivery and evidence counts.
  1. **Bound:** a `working` run. One evidence row `{mailId, runId, program, eventId: <the newest transition>, notice}`. The answer is `{queued: true, mailId, deliveryId, eventId}`.
  2. **Each mismatch × each mode:** `recipient-changed` (the claimant, then the worker) and `run-gone` (an absent run, then a different expected programme). `send-unbound` → a mail and a delivery, no evidence, `unbound: <reason>`. `hold` → nothing written, `{queued: false, held: <reason>}`.
  3. **No witness:** a `planned` run in both modes → a mail, no evidence, `unbound: 'no-witness'`.
  4. **F-8 order:** a `planned` run whose claimant changed. `hold` → `held: 'recipient-changed'`. `send-unbound` → `unbound: 'recipient-changed'`.
  5. **The sender carried through:** `fromId: 'coordinator'` lands on the mail row.
  6. **Runless:** binding run N with `m.runId: null` → the mail's `runId` is null and the evidence's `runId` is N.
  7. **F-7:** `sendRunNoticeTx` inside an outer `tx(coord.db, …)` commits once, with no nested-transaction error.
  8. **`queueSystemMail` with a binding:** bound, as in case 1. An identical outstanding mail → `{queued: false}` with no `held` key, and no evidence. After `markAcked`, it is sent again with a new evidence row. Without a binding the answer is exactly `{queued, mailId, deliveryId}`, as today (`toStrictEqual`).
  9. **`queueRunlessNoticeTx` with a binding,** inside a caller's `tx`: bound. The same subject again → `{queued: false, why: 'duplicate'}`. A `send-unbound` mismatch → `queued: true` with `unbound`.
  10. **A writer miss throws:** wrap `insertRunNoticeMail` to answer false → the call throws and the transaction leaves nothing.
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3: Implement** `sendRunNoticeTx` and the two overloads.
  - `queueSystemMail` runs `hasOutstandingMail` inside its `tx`, on both paths (section 4: no answer changes), and then either `insertSystemMailTx` or `sendRunNoticeTx`.
  - `queueRunlessNoticeTx` keeps its four-member `coord`. The binding brings its own handle.
  - Update the doc comments of `queueSystemMail`, `queueRunlessNoticeTx`, `bindRunNoticeMailTx` (the observation form) and `insertRunNoticeMail` (its callers are now the helper's two forms).
- [ ] **Step 4:** Run the file, plus `test/run-notice-provenance*.test.ts`, `test/admission-wake-provenance.test.ts` and `test/rundefs*.test.ts` (whatever exists). Expected: PASS.
- [ ] **Step 5:** Commit: `feat(coord): the anchor form of the run notice helper`.

### Task 5: The one-shot `queueSystemMail` producers (send-unbound)

**Files:** Modify `dispatch.ts` (`dispatchRun`), `close.ts` (`stopped`, `closeReviewRun`), `abandonDeadDispatch.ts` (`abandonDeadDispatches`) and `childReclaimStale.ts` (`childReclaimStaleTold`). Test: `server/test/run-notice-anchor-producers.test.ts` (new).

**Interfaces:** consumes `queueSystemMail(…, b)`. Bindings, with all modes `send-unbound`:

| Producer | notice | runId | want |
|---|---|---|---|
| `dispatchRun` | `wave-brief` | `id` | `{recipient: {column: 'sessionId', id: sessionId}}` |
| `stopped` | `work-close-refused` | `run.id` | `sessionId`: `run.sessionId` |
| `closeReviewRun` | `review-close-refused` | the review `run.id` | `sessionId`: `sessionId` |
| `abandonDeadDispatches` | `dispatch-abandoned` | `id` | `claimedBy`: `claimedBy` |
| `childReclaimStaleTold` | `child-stale-reclaimed` | `req.runId` | `claimedBy`: `read.id` |

Each producer logs an unbound answer with one `console.warn('ccrc-server: <notice> of run #<id> sent unbound (<reason>)')`.

- [ ] **Step 1: Failing tests.** Drive each producer through its own entry (`dispatchRun` with the dispatch test fakes, `closeRun`, `abandonDeadDispatches`, `childReclaimStaleTold`), and reuse each one's existing test fakes. Read them in the files that test it today.
  - **Bound, each word:** one evidence row with the right notice, run and transition.
  - **Every state section 6 lists:**
    - the work-close refusal at `dispatched`, `working`, `awaiting-review` and `merging`;
    - the review-close refusal at `working`, with evidence naming the **review** run and its own newest transition, never the reviewed run's;
    - the abandon on a `failed` run, anchored on the move into `failed`, not on the journal row written after it ("The anchor is the newest move");
    - the stale child on `done`, `failed` and `planned` runs. `planned` answers `no-witness`, built at the told step (§2).
  - **Sends nothing:** `briefQueued: false` (F-17); the stale child with `ask.word === 'run-absent'`; a coordinator read that fails. Each gives no mail and no evidence.
  - **Moved after the decision** (§2): evidence names the move into `working`.
  - **Changed recipient:** each producer with `wrapAnchor` reporting another recipient gives a mail and a delivery as today, no evidence, and one warn line.
  - **Dedupe, per door and per subject:** for `wave-done-rejected` and `wave-done-unmeasured` (work close), `review-done-rejected` and `review-done-unmeasured`, `wave-advance-*` (Task 9), and `dispatch-abandoned`:
    - while an identical mail is outstanding, no mail and no evidence;
    - after an ack, a new mail with its own evidence;
    - a refusal and an unmeasured answer for one run are both outstanding together;
    - wave N+1's run dispatched into the resumed session of wave N gets its own bound brief (a CONTROL), and a second brief for the same run while the first is outstanding is deduped (F-10).
- [ ] **Step 2:** Run it. Expected: FAIL (no evidence rows).
- [ ] **Step 3:** Pass the bindings. Build the handle at each call site from the producer's own `coord`.
- [ ] **Step 4:** Run the new file and each producer's existing test files (the close, dispatch, dead-dispatch and child-reclaim tests named by `grep -l` on the producer's name). If one is red only on an evidence count, fix that count and name the file in the note.
- [ ] **Step 5:** Commit: `feat(coord): bind the brief, refusal, abandon and stale child notices`.

### Task 6: The landing sweep, change 7 (hold)

**Files:** Modify `landing.ts` (`landingVerdict`, `LandingFacts`, `LandingStep`) and `watch.ts` (`sweepLanding`). Tests: `server/test/landing-verdict.test.ts`, and `server/test/run-notice-anchor-landing.test.ts` (new).

**Interfaces:** `LandingFacts` gains `mailed?: 'sent' | 'held' | 'duplicate'`. `LandingStep` gains `{ step: 'mail'; mail: LandingMail; notice: 'landing-merged' | 'landing-dequeued' }` and `{ step: 'hold'; held: HeldReason }`. `deliver` becomes `{ step: 'deliver'; record: LandingRecord | null }` and carries no mail. Step names stay single words (the kebab scan).

- [ ] **Step 1: Failing tests.**
  - `landing-verdict.test.ts`: a named merge or dequeue, once `head` is read, answers `mail`. `mailed: 'sent'` and `mailed: 'duplicate'` (F-6) each answer `deliver`, with the dequeue's record or `null` for a merge. `mailed: 'held'` answers `hold`. An unnamed dequeue goes straight to `deliver`, as today. Update the existing `deliver` cases to the new shape.
  - `run-notice-anchor-landing.test.ts`, the sweep itself (the harness `run-notice-provenance-lanes.test.ts` uses for `sweepLanding`):
    - `merged:#` and `dequeued:#` are each bound, at `merging`.
    - `dequeued:#` for a wave N+1 survivor at `planned`, bound to the dequeued session (F-9), is mailed with no evidence: `no-witness`.
    - **Hold:** with `runNoticeAnchor` wrapped to report another claimant, for each notice there is no mail, no evidence, no feed record (`hasNotice` false) and no latch, and one warn. Then the next sweep, unwrapped, mails once and, for `dequeued:#`, records once.
    - **Nothing binds without a run:** a `dequeued:#` with no open run, and one with no claimant, each give a feed record only and no evidence.
    - A second removal's `dequeued:#` is its own mail with its own evidence.
- [ ] **Step 2:** Run both files. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The verdict as above. It owns the notice word and the mode, which is always `hold` here.
  - `sweepLanding` performs `mail` with `queueSystemMail(coord, run, s.mail, binding)` and records `mailed`: `'sent'` for `queued: true`, `'held'` when `held` is present, `'duplicate'` otherwise.
  - `hold` logs `ccrc-server: landing notice for <id> held (<reason>)` and breaks with no latch.
  - `deliver` pushes the record when there is one, then latches.

  Keep the `watch.ts` growth small (under 40 net).
- [ ] **Step 4:** Run both files, plus `test/landing-checks-lane.test.ts`, `test/pr-queue-lane.test.ts`, `test/push-outbox-characterization.test.ts`, `test/run-notice-provenance-lanes.test.ts` and `test/mail-routes.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(landing): the sweep reads its mail's answer and holds a changed recipient`.

### Task 7: The landing door notices (send-unbound)

**Files:** Modify `landingDoorsTx.ts` (`queueLandingDoorNoticesTx`). Test: `run-notice-anchor-landing.test.ts`.

**Interfaces:** for each notice whose entry (`m.entry` for `landing-withdrawn`, the matching `m.dependants[i].entry` for `landing-held`, found by `entryId`) has `runId !== null` **and** a recipient of kind `session` read from that run, pass `{notice: n.word, runId, want: {recipient: {column: 'claimedBy', id: n.toId}}, mode: 'send-unbound'}`. A runless entry binds nothing. A recipient from the creation record (`setBy`) has no run and binds nothing.

- [ ] **Step 1: Failing tests,** through `CoordStore.writeLandingAuthority`'s withdraw (the path the existing landing door tests use):
  - The withdrawn notice and each held notice are bound to their own entry's run, and the mail `runId` stays null.
  - A runless entry gives no evidence.
  - **Changed recipient:** with `wrapAnchor`, each still answers `kind: 'queued'`, so the authority write completes, with a mail and no evidence.
  - Replay re-queues nothing (the existing replay case, re-run).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Pass the binding. The handle comes from the `coord` the function receives. The `queued` check is unchanged. A `RunNoticeSent` with `unbound` is `queued: true`.
- [ ] **Step 4:** Run the file and the landing door test files. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(landing): bind the withdrawal notices`.

### Task 8: The three asks; change 8

**Files:** Modify `endRequest.ts` (`endRequestRun`), `reviewRelease.ts` (`routeReviewReleases`) and `runCloseRefusals.ts` (`routeRefusals`). Test: `server/test/run-notice-anchor-items.test.ts` (new).

**Interfaces:** each callback replaces `insertSystemMailTx(...)` with `sendRunNoticeTx(coord, binding, null, sameMail)`. Its arguments, `wake: 'never'` included, are unchanged.

| Producer | notice | runId | want | mode |
|---|---|---|---|---|
| `endRequestRun` | `end-request-ask` | `runId` | `claimedBy`: `mailTo` | send-unbound |
| `routeReviewReleases` | `review-kept-ask` | `s.reviewedRunId` | `claimedBy`: `coordinator` | **hold**: `if (!a.queued) throw new RunNoticeHeld(a.held)` |
| `routeRefusals` | `close-refused-ask` | `r.run.id` | `claimedBy`: `mailTo` | send-unbound |

For the two `send-unbound` producers, keep the answer in a local of the producer, set inside the callback, and log after `raiseItemWithMail` returns when `unbound` is set (section 4, "Logging an unbound item notice").

- [ ] **Step 1: Failing tests**, each through the producer:
  - **Bound, each word:** the item and the mail commit together, with one evidence row and the mail `runId` null.
  - **`no-witness`:** the end request ask on a `planned` run. The close refused ask driven by the close lane, on a `planned` run with a bound session, an unreadable child marker and a living coordinator (the setup `close-refused-items.test.ts` uses, `row: 'never-started', lives: true`).
  - **Review kept hold:** with `wrapAnchor` reporting another coordinator, there is no item, no mail and no evidence, and the lane's warn contains "raised again next pass". The next pass, unwrapped, raises one item and mails once.
  - **Changed recipient, the two send-unbound asks:** the item and the mail are kept, with no evidence and one warn.
  - **A redraw** (Review Focus 5): an open close refused item whose doors changed is settled and a new one raised and mailed once.
  - **Mails only in some cases:** an end request not held, or with no claimant; a review kept ask with no coordinator. Each gives the item, no mail and no evidence.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement as in the table.
- [ ] **Step 4:** Run the file, plus `test/review-release.test.ts`, `test/close-refused-items.test.ts`, `test/run-close-refusals.test.ts` (if present), `test/push-outbox-items.test.ts` and `test/child-reclaim-verdict-readers.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(coord): bind the three asks; a held review kept ask rolls back`.

### Task 9: The held files: the advance refusal, the withdraw and the decline (after the coordinator's go on the order)

**Files:** Modify `routes.ts` (`advanceAct`) and `ledgersRoutes.ts` (the withdraw `move` callback, and the end request arm of `POST /api/items/:id/decline`). Test: `run-notice-anchor-items.test.ts` and `run-notice-anchor-producers.test.ts`.

**Interfaces:**

| Producer | notice | runId | want | mode |
|---|---|---|---|---|
| `advanceAct` | `advance-refused` | `id` | `sessionId`: `run.sessionId` | send-unbound, through `queueSystemMail(…, b)` |
| withdraw | `end-request-withdrawn` | `ending.runId` | `{program: item.program}` | send-unbound, through `sendRunNoticeTx`, `fromId: 'coordinator'` |
| decline | `end-request-declined` | `action.runId` | `{program: item.program}` | send-unbound, through `sendRunNoticeTx` |

Log an unbound answer after the move returns, as in Task 8. The switch item's decline is not a run notice and is not touched.

- [ ] **Step 1: Failing tests,** through the routes (the Fastify harness the existing door tests use):
  - The advance refusal is bound at `working` and at `awaiting-review`, the route still answers 409 with the same body, and its two subjects are deduped as in Task 5.
  - **No witness:** a run opened at `planned` with its session bound. Its worker raises an end request through the route, the coordinator withdraws it through its withdraw door, and the asker is mailed with no evidence (`no-witness`). A second request on another `planned` run, raised by its coordinator so the item is not held, is declined through the operator's door, and its asker is mailed with no evidence.
  - **Bound at `working`:** both answers, with `fromId: 'coordinator'` on the withdraw mail.
  - **Programme compare** (deletion-sensitive): with `wrapAnchor` reporting another programme, the move and the mail are kept, with no evidence and `unbound: 'run-gone'`. No route answers a new word: the body equals today's.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep the hunks to the call sites (`routes.ts` net growth is a few lines).
- [ ] **Step 4:** Run both files, plus the existing advance and item door test files (`grep -l` on `/advance` and `/decline` under `server/test`). `test/routes.test.ts` is held by run 6250: run it, and edit it only with that holder's agreement.
- [ ] **Step 5:** Commit: `feat(coord): bind the advance refusal and the end request answers`.

### Task 10: The cross-cutting proofs and the census

**Files:** Modify `server/test/single-definition/admission-wake-mail.test.ts`. Create `server/test/run-notice-anchor-faults.test.ts`. Add to `run-notice-anchor.test.ts`.

- [ ] **Step 1: The census.**
  - `CALLER` stays `rundefsTx.ts`. Add a function-level case: the only function bodies that call `insertRunNoticeMail(` are `bindRunNoticeMailTx` and `sendRunNoticeTx`.
  - `helperCallersOf` matches both names.
  - `HELPER_CALLERS` (the observation form) is unchanged.
  - A new `ANCHOR_CALLERS` is `['server/src/coord/endRequest.ts', 'server/src/coord/ledgersRoutes.ts', 'server/src/coord/reviewRelease.ts', 'server/src/coord/rundefsTx.ts', 'server/src/coord/runCloseRefusals.ts']`.
  - A function-level case: inside `rundefsTx.ts` the callers of `sendRunNoticeTx` are exactly `queueSystemMail` and `queueRunlessNoticeTx`.
  - Each list has a CONTROL and goes red against the previous list.
- [ ] **Step 2: Readers unchanged.** For one send of each word, the `run_events` count is equal before and after, and `childStaleActivity`, `idleNudgeOpenRunOf`'s newest event time and `historyOf` answer `toStrictEqual` to their answers before.
- [ ] **Step 3: Runless mail.** For the eight runless words, the mail `runId` is null and the evidence names the run.
- [ ] **Step 4: Nothing binds without a run.** A landing entry with no run (Task 7) and an item with no run each write no evidence. Add the `dequeued:#` cases if Task 6 lacks them. The flow step writes no evidence: `recordFlowEntry`'s mail has no evidence row. `server/test/flows-engine-boundary.test.ts` passes untouched (`git diff` shows no change to it).
- [ ] **Step 5: Faults** (`-faults.test.ts`). With `wrapStore` making `runNoticeAnchor` throw, then a BEFORE INSERT trigger on `admission_wake_mail` raising, then an AFTER INSERT trigger raising (the first half's D-9855 technique), check per producer class that nothing from the mail's transaction survives (no mail, delivery or evidence):
  - **Lanes:** the landing sweep and the review kept lane send once on the next pass.
  - **Routes:** advance, withdraw and decline answer an error, with nothing from the mail's transaction kept. The advance's `recordRejection` row stands, as today (F-12).
  - **One-shot producers:** the brief, the work and review close, the abandon and the stale child log and do not resend. The dispatch commit and the abandon stand.
  - **The landing doors:** the failure after the journal append fences the landing line (`landing-fenced` on the next apply), and replay re-queues no notice.
- [ ] **Step 6: Mutation table.** With `../ccrc-coordinator/references/mutation-run.py` (`--help` first), run one mutant per row and record each in the note §5 as red, then green when restored:
  - each binding removed (15);
  - each recipient column swapped or its compare forced equal;
  - the programme compare of each end request answer forced equal;
  - `runIdentityDiff`'s `program` and `recipient` arms forced null;
  - the F-8 order reversed;
  - `transitionId`'s `fromState <> toState` dropped;
  - change 7's `hold` end latching;
  - change 7's `duplicate` mapped to `held`;
  - change 8's throw removed;
  - each mode flipped (hold to send-unbound for the three, the reverse for one of the twelve).
- [ ] **Step 7:** Run every new and touched test file, the whole `test/single-definition/` directory, `test/coord-policy-rings.test.ts`, `test/rings/`, `test/coord-store.test.ts`, `test/anchors.test.ts`, `test/citations.test.ts` and `test/deviation-refs.test.ts` (after `git fetch origin main`). Then `GROWTH_CHECK=1` with `test/growth-check.test.ts` and `test/growth-caps.test.ts`, then `tsc --noEmit -p tsconfig.json` and `-p test/tsconfig.tests.json`. Re-run a load timeout alone before calling it red.
- [ ] **Step 8:** Commit: `test(coord): run notice anchor census, readers, faults and mutation proof`.

### Task 11: The note, the guards before the push, the PR

- [ ] **Step 1:** Fill the note's §3 to §7: what landed (measured), red first per task, the mutation table, the departures as `D-TBD-<slug>`, F-14's and F-17's corrected shapes, and the verification. Write no D-number above the plans' high-water.
- [ ] **Step 2:** Run the private-name scan on the diff and the note. Check mail, and fetch `origin` and probe `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD` (worker clause 16). Absorb only on a trigger.
- [ ] **Step 3:** Push once. Open one draft PR from `ws/polish-notice-build-272`, naming the ticket in words and citing no issue. Then send the wave-done with the fast run's word on the exact head.

## Deviations found

None yet. Departures are written in the task note as `D-TBD-<slug>`, and the coordinator numbers them.
