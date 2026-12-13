# The external tracker pilot: one opted-in programme tracked outside Linear

**Spec** · 2026-12-13 · Status: Draft, for the operator's approval · Owner: the operator · Linear: none (this spec
decides a scope that leaves Linear) · Related:
[Linear hierarchy](2026-11-10-linear-hierarchy-design.md),
[Linear central key](2026-10-31-linear-central-key-design.md),
[Named workspaces and Linear tickets](2026-10-20-named-workspaces-and-linear-tickets-design.md),
[Architecture: DDD, Clean, SOLID](2026-08-10-architecture-ddd-clean-solid.md)

## In short

- **What this is.** An optional integration in which an external tracker replaces Linear (and Jira) for work that
  opts in. For that work there is no Linear or Jira account, no dual write and no fallback. Work that does not opt in
  behaves exactly as it does today.
- **The pilot.** One opted-in product, one programme, new engineering work only. The tracker holds the one canonical
  ticket. ccrc holds the plan, the brief, the runs and the reviews.
- **Both directions in the first release.** People file and change work in the tracker, and ccrc picks it up. ccrc
  sends evidence back to the same tracker item: the run's outcome, the review verdict and the PR reference.
- **ccrc starts every call.** ccrc reads handoffs and current revisions, and returns receipts, proposals and evidence.
  The tracker has no door into ccrc. There is no general edit API, no automatic dispatch and no reverse field sync.
- **Where it sits.** A new adapter, `server/src/tracker/`, beside `server/src/linear/`. One store is the one writer of
  six new coord.db tables, added by one migration that adds tables and nothing else.
- **The safety core.** Every brief is tied to a tracker revision. Dispatch is a person's act, and it passes a
  revision-checked admission at the tracker, so an edit before admission blocks the old brief, and an edit after it
  asks a person to keep, pause or replan. Nothing is rewritten, dispatched or restarted silently.
- **Idempotent by construction.** Every operation has an ID, a payload digest, a linked identity and a revision. A
  lost reply is reconciled by its receipt. A timeout never means "create again".
- **What you check.** Sections 3, 7 and 10 carry the decisions. "Waiting on you" lists thirteen open questions, each
  with a recommended answer.

## 1. Context

This section says what exists today and what the pilot changes. All of ccrc's ticket work runs through Linear.

| Today (sourced) | For opted-in work |
|---|---|
| A central Linear key in a protected slot, used only by the server's proxy (`server/src/linear/client.ts#callLinear`) | No Linear key is needed. A separate tracker key, in its own slot |
| Sessions file and change issues with `ccrc-api linear …` | Those verbs refuse with `tracker-owned` |
| The Linear hierarchy design (a draft) plans a server-side plan sync and a dispatch wait for the ticket's issue | Both are skipped for the scope |
| `project_linking` (migration 52) carries a project's team key, and `trackerIdsIn` reads ticket keys from slugs | The tracker's item IDs join that reading for the scope |
| Dispatch is the coordinator's act through `POST /api/runs/:id/dispatch` | Dispatch of tracker work is a person's act, gated by admission |
| ccrc has no Jira path (measured 2026-12-13: no match for "jira" in `server/src`, `shared` or `ccd`) | Nothing to skip. Any Jira path ccrc grows later honours the same scope rule |

*Footing: the left column is sourced from the files named. The Linear hierarchy rows describe a draft design, not
shipped code.*

The tracker side has agreed a pilot shape. This spec matches it point by point:

1. One opted-in product, one programme, new engineering work only.
2. A person approves the filing in the tracker. After the item passes the tracker's Ready gate, a person selects it
   for the ccrc programme. The `TrackerHandoff` binds the tracker item (not the item plus a revision) to one ccrc
   work binding, and ccrc returns one stable `workBindingId`. A newer revision updates that same binding and never
   opens a second one. ccrc accepts the item exactly once, and a handoff does not dispatch.
3. A material change to the work brief, or a loss of eligibility, makes a new revision. It supersedes the pending
   brief, which then needs review again. Dispatch passes a `DispatchAdmission`, which is revision-checked.
4. Evidence goes back to the same item, tied to its revision. ccrc never sets the tracker's status.
5. ccrc may submit a draft proposal. It is not a ticket until a person approves it through the normal filing path.
6. Every delivery is idempotent and reconcilable, through an `OperationReceipt`.

## 2. Where it sits

This section places the adapter in ccrc's rings and contexts, and names the one writer of each new fact.

```mermaid
flowchart LR
  TR["The external tracker"]
  subgraph L3["L3 adapters"]
    HTTP["Tracker HTTP adapter<br/>tracker/http.ts"]
    KEY["Key slot<br/>tracker/key.ts"]
    STORE["TrackerStore<br/>the one writer of tracker_* tables"]
  end
  subgraph L2["L2 ports"]
    PORT["TrackerPort<br/>declared by the pickup and dispatch consumers"]
  end
  subgraph L1["L1 policy"]
    BIND["bindingStep<br/>the state machine"]
    RCPT["receiptVerdict<br/>OperationReceipt idempotency"]
    ADM["admissionVerdict<br/>DispatchAdmission"]
    SCOPE["trackerScopeOf<br/>opt-in"]
  end
  subgraph L4["L4 delivery"]
    PICKUP["Pickup pass<br/>TrackerHandoff, timer, 60 s"]
    PUB["Evidence publisher<br/>timer"]
    DISP["Dispatch door<br/>operator tap"]
    SET["Settings door<br/>scope and key"]
  end
  DB[("coord.db")]
  PICKUP --> PORT
  PUB --> PORT
  DISP --> PORT
  PORT --> HTTP
  HTTP --> KEY
  HTTP --> TR
  PICKUP --> BIND
  PICKUP --> RCPT
  DISP --> ADM
  DISP --> SCOPE
  PUB --> RCPT
  PICKUP --> STORE
  DISP --> STORE
  PUB --> STORE
  SET --> STORE
  STORE --> DB
```

*Figure 1. The adapter's parts by ring. Delivery code calls the port and the store. Policy decides. Only the store
writes the new tables, and only the HTTP adapter talks to the tracker.*

### 2.1 Context and files

- **Context.** The tracker adapter lives in the same bounded context as `server/src/linear/**`: work pickup and
  tickets, inside Workspace & PR Lifecycle (C4 in the architecture table, sourced from the central-key design §6.1).
  The dispatch gate is a Coordination step. It reaches the tracker only through a port that Coordination declares.
- **Files (proposed).**
  - `server/src/tracker/policy.ts`: L1. The binding state machine, the receipt verdict, the admission verdict and
    the scope reader. No I/O, no clock read.
  - `server/src/tracker/port.ts`: L2. `TrackerPort`, with the failure contract in section 11.
  - `server/src/tracker/http.ts`: L3. The one outbound path to the tracker, with a deadline per call.
  - `server/src/tracker/key.ts`: L3. Reads the key slot per call.
  - `server/src/tracker/store.ts`: L3. `TrackerStore` on `CoordStore`'s handle, the one writer of the new tables.
  - `server/src/tracker/pickup.ts`, `publish.ts`, `routes.ts`: L4. The pickup pass, the evidence publisher, and the
    session-gated operator doors.
  - `shared/tracker.ts`: L0. The vocabulary: binding states, operation kinds, outcome words, refusal codes.
- **One writer.** `TrackerStore` writes `tracker_scope`, `tracker_bindings`, `tracker_revisions`,
  `tracker_briefs`, `tracker_binding_runs` and `tracker_receipts`. Nothing else does. A census test, like the mail
  lane's one-writer census, reads every `server/src` file and fails on a second writer. It is synchronous like
  `CoordStore`, with no async wrapper and no repository over it.

### 2.2 Consolidate, don't duplicate

The adapter reuses what Linear already built, and records why it is a second adapter at all.

| Reused | From |
|---|---|
| Key slot read and atomic write (mode 0600 in a 0700 directory) | `readValueFile`, `writeValueFileAtomic` |
| The account gate with step-up on the key door | the Linear key door |
| Untrusted text handling: `stripLine`, `stripMultiline`, `cleanName`, the `untrusted` fence | `server/src/linear/` |
| The egress redactor | `shared/redact.mjs`, with a new `tracker-egress` profile beside `linear-egress` |
| Journal outcome words: pending, ok, refused, denied, failed, unknown | `LinearJournal` |
| A bounded outbound call | the plan extracts `callLinear`'s deadline helper rather than copying it |

**Legitimately different (recorded for the consolidation catalogue).** The tracker adapter is a second outbound
adapter, not a second Linear proxy, for three reasons: it talks to another service with another contract; it is
server-initiated only, while the Linear proxy carries session-initiated calls; and it holds a different credential
behind a different egress profile, which is a security boundary. *Footing: judgement.*

## 3. The opt-in switch

This section says how a programme opts in, and how everything else stays exactly as it is today.

### 3.1 The switch

- **The unit is one programme in one project** (recommended, see "Waiting on you" Q1). A row in a new table,
  `tracker_scope`, says that programme `P` of project `X` is tracker-owned. No row means today's behaviour.
- **Who sets it.** The operator, at Settings → External tracker. The door is session-gated and passes the account
  gate with step-up, like the Linear key door. It is not on the box-token surface, so no session can flip it.
- **When it is refused.**
  - Turning it on for a programme that already has open runs, Linear-bound plan objects or a Linear owner refuses
    with `scope-not-new`. The pilot covers new work only (Q10).
  - Turning it on without a stored tracker key refuses with `tracker-key-missing`.
  - Turning it off while any binding of the scope is not terminal refuses with `scope-has-live-bindings` (Q11).
- **The scope carries an immutable source namespace** for proposals (section 9), minted when the row is written.

### 3.2 Opt-out stays byte-for-byte today's behaviour

The claim is strong, so it is held by mechanisms, not by care.

1. **One reader.** `trackerScopeOf(project, programme)` is the only place any code asks the question. It answers
   `not-scoped`, `scoped` or `unreadable`. Every call site's `not-scoped` arm is today's code path, unchanged.
   `unreadable` refuses tracker-only acts and never folds into `not-scoped` for a dispatch of a scoped programme.
2. **Characterisation tests first (wave 0).** Before any tracker code lands, tests pin today's outputs on `main`:
   the dispatch decision for a fixture set, the Linear verbs' answers, the run and programme JSON the console reads,
   and the route list. Every later wave keeps them green with no change to their expectations.
3. **The migration adds tables only.** An empty table changes no existing query.
4. **The wire is additive, and absent means absent.** A run gains an optional `tracker` field, omitted (not `null`)
   when the run has no binding. So an unscoped run's JSON is byte-identical to today's. No `FLEET_PROTO` bump.
5. **No idle work.** With no scope row, the pickup pass and the publisher return before reading the key or opening
   a connection. A test asserts the HTTP adapter is never called when `tracker_scope` is empty.

## 4. The binding and revision model

This section defines the identities and the tables. The tracker owns the ticket. ccrc owns everything it does with
it.

### 4.1 Identities

| Identity | Minted by | Meaning |
|---|---|---|
| Tracker item UUID | the tracker | The one canonical ticket |
| Revision | the tracker | A monotonic number for the item's material content. A material edit makes a new one |
| `TrackerHandoff` | the tracker | One person's selection of one Ready item for this programme: `scope`, `trackerItemId`, `selectedRevision`, `operationId`. A newer selected revision of the same item is an update, not a new binding |
| `workBindingId` | ccrc | One ccrc work binding, stable for the life of the item. Exactly one per tracker item in the pilot. Returned by accepting a `TrackerHandoff` |
| `DispatchAdmission` | the tracker | The tracker's durable decision on one manual dispatch attempt: `scope`, `trackerItemId`, `workBindingId`, `reviewedRevision`, `dispatchAttemptId`, `operationId` |
| `dispatchAttemptId` | ccrc | One manual dispatch attempt, minted at the operator's tap. A retry of the same tap reuses it. A new tap mints a new one |
| `OperationReceipt` | the tracker | The record of one operation and its outcome (section 10): `scope`, operation kind and id, digest of the canonical request, the applicable item or binding and revision, and the recorded outcome |
| Brief revision | ccrc | A numbered draft of the brief, tied to one tracker revision |
| Operation ID | ccrc | One idempotent call ccrc makes (section 10) |
| Proposal ID | ccrc | An opaque ID for a ccrc-origin draft (section 9) |

The names `TrackerHandoff`, `DispatchAdmission` and `OperationReceipt` are proposed by the tracker side. They are not
yet a versioned contract: the plan treats each as a seam that can change, behind `TrackerPort`.

### 4.2 Tables (migration entry 55, proposed)

One migration entry, `user_version 54 -> 55`, adds six tables and nothing else. An older build that meets it takes
rule 3, like every entry since. *The slot is measured 2026-12-13 on this branch; the plan re-measures it before the
PR, with `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`.*

| Table | Key columns | Notes |
|---|---|---|
| `tracker_scope` | `project`, `programme` (primary key), `namespace`, `setBy`, `setAt` | The opt-in. `namespace` never changes |
| `tracker_bindings` | `id`, `project`, `programme`, `itemId` (unique: one binding per tracker item, never per item and revision), `handoffOperationId`, `state`, `currentRevision`, `reviewedRevision`, `admittedRevision`, `title`, `createdAt`, `updatedAt` | One row per tracker item. A newer revision updates the row |
| `tracker_revisions` | `bindingId`, `revision` (primary key together), `digest`, `body`, `ready`, `selected`, `seenAt`, `supersededAt` | The tracker's text for each revision seen. Never updated after insert, except `supersededAt` |
| `tracker_briefs` | `id`, `bindingId`, `revision`, `seq`, `body`, `digest`, `state`, `reviewedBy`, `reviewedAt` | ccrc's brief drafts. `state` is draft, in-review, approved or superseded |
| `tracker_binding_runs` | `bindingId`, `runId` (primary key together), `revision`, `role` | Which runs did this binding's work, at which revision. A new table, so `runs` is not altered |
| `tracker_receipts` | `operationId` (primary key), `scope`, `kind`, `payloadDigest`, `bindingId`, `revision`, `outcome`, `result`, `sentAt`, `settledAt` | Every call ccrc makes, journalled before it is sent. The local copy of each `OperationReceipt` |

Proposals sit in `tracker_receipts` with kind `proposal`, so they need no table of their own.

### 4.3 The state of a work binding

```mermaid
stateDiagram-v2
  [*] --> Accepted: TrackerHandoff accepted once per item
  Accepted --> Drafting: coordinator drafts brief
  Drafting --> InReview: brief sent for review
  InReview --> Drafting: reviewer asks for changes
  InReview --> Reviewed: reviewer approves this revision
  Accepted --> Revised: material change, same binding
  Drafting --> Revised: material change, same binding
  InReview --> Revised: material change, same binding
  Reviewed --> Revised: material change, same binding
  Revised --> Drafting: new brief for new revision
  Reviewed --> Admitting: operator taps Dispatch, new dispatchAttemptId
  Admitting --> Admitted: DispatchAdmission ok for this attempt
  Admitting --> Revised: refused as stale or no longer eligible
  Admitting --> Reviewed: refused as not ready
  Admitting --> Unreconciled: timeout or unknown
  Unreconciled --> Admitted: receipt found ok
  Unreconciled --> Reviewed: receipt found refused or absent, next tap is a new attempt
  Admitted --> Running: run dispatched
  Admitted --> DecisionRequired: material edit after admission
  Running --> DecisionRequired: material edit after admission
  DecisionRequired --> Running: keep (run started)
  DecisionRequired --> Admitted: keep (run not started)
  DecisionRequired --> Paused: pause
  DecisionRequired --> Revised: replan
  Paused --> Running: resume
  Paused --> Revised: replan
  Running --> Finished: run closed done
  Running --> Stopped: run abandoned
  Accepted --> Withdrawn: deselected in tracker
  Revised --> Withdrawn: deselected in tracker
  Reviewed --> Withdrawn: deselected in tracker
  Finished --> [*]
  Stopped --> [*]
  Withdrawn --> [*]
```

*Figure 2. A work binding's states. One binding per tracker item: a newer revision moves the same binding. Only
`Reviewed` can start an admission. `Revised`, `DecisionRequired`,
`Unreconciled` and `Paused` all block dispatch. The three terminal states never touch the tracker's own status.*

Rules the figure does not show:

- `bindingStep(state, event)` in `policy.ts` is the only place a transition is decided. A table test lists every
  (state, event) pair and its answer, and goes red if a pair is added without a decision.
- `Finished` and `Stopped` publish evidence. Neither closes nor cancels the tracker item.
- `Replan` from `DecisionRequired` or `Paused` does not end the running run by itself. The person who chose it ends
  the run through the existing abandon door, as a separate act. ccrc never restarts a run on its own.
- `Unreconciled` reached from an admission resolves only by reading the receipt (section 10). Unavailable is not
  absent: a failed read keeps the binding `Unreconciled`. Uncertainty blocks launch until it is reconciled.
- `Admitted` is not a tracker state move. Edits after admission route to `DecisionRequired` even if the run has not
  yet started.

## 5. Pickup: file and hand off

This section covers how a tracker item becomes pending ccrc work. ccrc pulls. The tracker never calls ccrc.

1. In the tracker, a person approves the filing. The item passes the tracker's Ready gate. A person selects it for
   the ccrc programme. That selection is a handoff, at one revision.
2. ccrc's pickup pass (an L4 timer, every 60 s, only when a scope row exists) asks the tracker for open
   `TrackerHandoff` records of each scope, and the current revision of each bound item.
3. For a new item, the pass journals an `accept` receipt (pending), then calls accept with operation ID
   `accept:<operationId>`, the handoff's own. On `ok`, `TrackerStore` writes the binding in state `Accepted` and the
   revision row, in one transaction with the receipt, and returns one stable `workBindingId`.
4. Accepting is exactly once per item. The unique key on `itemId` refuses a second binding. A repeated accept
   returns the original result. A handoff for a bound item at a newer selected revision updates the same binding
   and never opens another.
5. Accepting starts no run and opens no run row. It puts the item in the programme's pending work, which the
   coordinator reads through `ccrc-api tracker pending`.
6. The tracker's text is untrusted (section 12). The pass caps it, strips control characters from titles, and
   stores the body verbatim for audit.

## 6. Change from the tracker

This section covers edits made in the tracker after a handoff.

- **What counts as material.** The tracker decides, and signals it by issuing a new revision (Q5). Supersession is
  for a material change to the work brief or a loss of eligibility. An incoming evidence entry or a display-only
  edit is not one. ccrc records every revision it is given, and never diffs text to guess.
- **The revision check stays exact.** The check is exact for the work that was reviewed. If the tracker cannot
  establish that the reviewed work is still current, ccrc stops and asks for a new review. It never treats two
  revisions as equivalent.
- **Before admission.** A new material revision moves the same binding to `Revised`. The brief tied to the old revision becomes
  `superseded`. The old revision and its brief stay in their tables for audit. Dispatch is refused with
  `brief-superseded` until a new brief for the new revision is drafted and reviewed.
- **After admission.** A new material revision moves the binding to `DecisionRequired`, even if the run has not
  yet started. ccrc raises a `decide` item in the
  responsible person's Waiting list (Q4), with three choices: keep, pause, replan. Each choice is a session-gated
  door. Nothing is chosen by default, and a timeout chooses nothing.
- **Deselection.** If the tracker withdraws the handoff before admission, the binding becomes `Withdrawn`. After
  admission, withdrawal is treated like an edit after admission: a decision for the person.
- **No silent rewrite.** ccrc never edits a brief because the tracker changed, never re-dispatches, and never
  restarts a run. A test drives an edit at every state and asserts that no brief body, run row or mail changes
  except the ones the figure allows.

### 6.1 The brief and its review

- The coordinator drafts the brief with `ccrc-api tracker brief put --binding <id> --revision <r>`. The verb is
  box-token gated and attribution-checked, like the programme ledger routes, and refused if `<r>` is not the
  binding's current revision (`revision-stale`).
- A person reviews it (Q3). Approval records `reviewedRevision` and `reviewedBy`. Approval of a brief for a
  revision that is no longer current is refused.
- The brief the worker receives is the approved brief, with `WORKER_KICKOFF_PREFIX` as today. It may quote tracker
  text only inside the `untrusted` fence.

## 7. The dispatch gate and admission

This section is the safety core. Dispatch of tracker work is a person's act. It passes a `DispatchAdmission` at the
tracker. The tracker durably admits or refuses one specific manual dispatch attempt, ordered against material edits,
and checks current eligibility as well as the reviewed revision. Admission is not a tracker state move. It happens
before any fleet act.

### 7.1 Who dispatches

For scoped work, `POST /api/runs/:id/dispatch` from a coordinator refuses with `tracker-dispatch-manual`. The
coordinator instead asks: it raises a `decide` item, "Dispatch <title> at revision <r>". The operator's tap on that
item runs the dispatch, through a session-gated door, as the operator (Q2). The tap mints a `dispatchAttemptId`. This keeps "no automatic dispatch" true
even though a coordinator is itself automatic.

### 7.2 The sequence

```mermaid
sequenceDiagram
  participant Op as Operator (console)
  participant D as Dispatch door (L4)
  participant P as Policy (L1)
  participant S as TrackerStore
  participant T as External tracker
  participant F as Fleet (dispatchRun)
  Op->>D: tap Dispatch on the item
  D->>P: pre-check under the coordination lock
  P-->>D: reviewed, revision current, ccrc gates pass
  D->>S: journal admission receipt as pending, mint dispatchAttemptId, state Admitting
  Note over D,T: the lock is released before any network call
  D->>T: DispatchAdmission(operationId, itemId, workBindingId, reviewedRevision r, dispatchAttemptId)
  alt revision r is current, item still eligible
    T-->>D: ok, admission recorded for this attempt
    D->>S: settle receipt ok, state Admitted
    D->>P: full dispatch decision under the lock, with this attempt's admission
    P-->>D: dispatch
    D->>F: queue the brief, open the run
    D->>S: record the binding's run, state Running
  else an edit was committed before admission
    T-->>D: refused stale or ineligible, current revision is r+1
    D->>S: settle receipt refused, state Revised, brief superseded
  else not Ready or not selected
    T-->>D: refused not-ready
    D->>S: settle receipt refused, state Reviewed
  else timeout or unreadable answer
    T--xD: no answer within the deadline
    D->>S: receipt stays unknown, state Unreconciled
    Note over D,S: dispatch blocked until the receipt is read
  end
  Note over T,S: an edit after admission arrives at the next pickup pass
  T-->>S: revision r+1 seen after admission, state DecisionRequired
```

*Figure 3. Admission of one dispatch attempt. The tracker orders the admission against its own material edits, so
exactly one of "edit first" and "admission first" is true. ccrc never holds the coordination lock across a network
call.*

### 7.3 Where it sits in the decider

`decideDispatch` (`server/src/coord/dispatchDecide.ts#decideDispatch`) runs request, admit, before, bind, resume
and act. Tracker work adds one step after `admit`, called `tracker-admit`, which reads the admission receipt as an
input:

- no scope: the step answers `pass`, and nothing else changes (section 3.2);
- scoped, no settled `ok` admission for this `dispatchAttemptId` and the binding's reviewed revision: refuse with
  `tracker-not-admitted`;
- scoped, an `ok` admission whose revision is not the binding's `reviewedRevision`: refuse with
  `tracker-revision-mismatch`;
- scoped, an `ok` admission recorded for an earlier attempt: refuse with `tracker-not-admitted`. An old allow
  receipt is never authority for a new attempt;
- scoped, binding not `Admitted`: refuse with the binding's state as the reason.

### 7.4 Why the lock is released

The coordination lock serialises every coordination write. Holding it across a call with an 8 s deadline would
stall the whole fleet's coordination for the tracker's latency. So the gate runs in two halves: a pre-check under
the lock, the admission call outside it, and the full decision under the lock again. If a ccrc gate closes in
between (the cap fills, coordination pauses), the admission stands and the binding stays `Admitted`. ccrc consumes
that decision only for the same attempt, idempotently, so a retry of the same attempt replays the receipt and the
tracker sees no second admission. A new tap is a new attempt and is admitted afresh. *Footing: judgement.*

## 8. Evidence back

This section covers what ccrc sends to the tracker item, and what it never sends.

- **Kinds.** `run-outcome` (done, abandoned, failed, with a short summary), `review-verdict` (pass or changes
  asked, with the review round), and `pr-ref` (the PR's URL and its state when sent).
- **Tied to a revision.** Every evidence row carries the binding's revision at the time of the run. Evidence for an
  older brief is accepted by the tracker as labelled history only. It never advances the current brief or the
  tracker's status, and ccrc never sends it as proof that a later revision passed.
- **How it is sent.** Facts ccrc already records (run close, review report, the PR lifecycle) add a pending evidence
  receipt in the same transaction. The publisher, an L4 timer, sends pending receipts in order, each with its
  operation ID. A failed send stays pending and retries. It never mints a new ID.
- **Never status.** ccrc sends evidence, never a tracker status. A person approves start and close moves in the
  tracker. A finished or abandoned run does not close or cancel the item.
- **GitHub is unchanged.** ccrc's own reading of GitHub (the PR lifecycle) does not change. ccrc does not touch any
  GitHub webhook the tracker may have of its own.
- **Egress.** Every evidence body passes the redactor's `tracker-egress` profile before it is journalled. The
  journalled body is the body sent.

## 9. ccrc-origin proposals

This section covers work ccrc suggests, such as a follow-up a review found. A ccrc-origin proposal is a draft. It is
not a ticket until a person approves it.

- The coordinator submits a draft with `ccrc-api tracker propose --scope <programme>`. The server mints an opaque
  proposal ID and journals a `proposal` receipt.
- Every proposal carries the scope's immutable source namespace, so the tracker can tell ccrc's drafts from people's.
  The draft submission can use that namespace and the proposal ID before any tracker id exists. Exact recovery of a
  retried submission returns the canonical item, not another filing.
- A person approves it through the tracker's normal filing path. There is no second ticket type. Once filed, it is
  an ordinary item: it must pass Ready and be selected before ccrc sees it as a handoff. ccrc never binds its own
  proposal directly.
- ccrc reads a proposal's outcome only to show it in the console. It never retries a rejected proposal.

## 10. Idempotency and receipts

This section states the rules every call obeys, then shows how a lost reply is recovered. Each call leaves an
`OperationReceipt`: `scope`, operation kind and id, a digest of the canonical request, the applicable item or
binding and revision, and the recorded outcome.

Every operation records those before it is sent: the scope, the operation ID, the exact payload digest (SHA-256 over
a canonical JSON of the payload), the linked identity (item or binding) and the revision it applies to. The check
order is fixed: caller scope and request identity first, then replay. A successful receipt is committed with its
local effect, in one transaction.

| Case | Verdict | Effect |
|---|---|---|
| Caller scope or request identity does not match the receipt | `refused` | Refuse before any replay. Return nothing of the stored result |
| Same ID, same digest, already settled | `replay` | Return the original result for an exact retry, even after the current revision advances |
| Same ID, different content | `conflict` | Refuse locally with `operation-conflict`. Nothing is sent |
| The operation's revision is older than the binding's current one | `stale` | Mutate nothing. Record the receipt as refused |
| No answer, or an unreadable answer | `unknown` | Keep the receipt pending. Reconcile by reading it. Reconcile before any new operation |
| The tracker answers that it has no such operation | `absent` | "No receipt". Only now may the same operation be sent again, with the same ID |
| The receipt read itself fails | `unavailable` | Distinct from `absent`. Send nothing. Try the read again later |

`receiptVerdict` in `policy.ts` decides every row. A draft submission can use the immutable source namespace and
proposal ID as its identity before a tracker id exists. Operation IDs are derived, never random, for every kind except
proposals: `accept:<operationId>` (the handoff's), `admit:<bindingId>:<dispatchAttemptId>`,
`evidence:<bindingId>:<runId>:<kind>:<seq>`. So a server that crashed between sending and journalling the answer
derives the same ID again on restart.

```mermaid
sequenceDiagram
  participant S as ccrc server
  participant J as tracker_receipts
  participant T as External tracker
  S->>J: write receipt, operation op-1, pending
  S->>T: accept(op-1, payload)
  T--xS: reply lost
  Note over S,J: receipt stays pending, outcome unknown
  S->>T: read receipt op-1
  alt tracker has op-1
    T-->>S: ok, binding facts
    S->>J: settle op-1 ok, write the binding once
  else tracker answers absent
    T-->>S: no such operation
    S->>T: accept(op-1, same payload)
  else tracker unavailable
    T--xS: no answer
    Note over S,J: unavailable is not absent, try again later
  end
```

*Figure 4. Recovering a lost reply with the `OperationReceipt`. ccrc reads the receipt before it resends, and
resends only on a proven absence, with the same operation ID and payload. No path creates a second binding or ticket.*

## 11. Failure handling

This section is the port's failure contract. The adapter keeps every distinction it receives.

| Word | What happened | ccrc does |
|---|---|---|
| `ok` | The tracker accepted the operation | Settle the receipt and move the binding |
| `refused` | The tracker said no, with a reason: stale, not-ready, not-selected, forbidden | Settle as refused. Show the reason. Never retry the same payload |
| `conflict` | The tracker holds this ID with another digest | Settle as conflict. Raise a `do` item for the operator. Never resend |
| `not-found` | The item or handoff does not exist (any more) | Settle as refused. Move the binding to `Withdrawn` only on a handoff read |
| `unavailable` | Connection refused, 5xx, rate limited | Receipt stays pending. Retry on the next pass with backoff |
| `timeout-unknown` | The deadline passed after the request was sent | Receipt stays pending, outcome unknown. Reconcile by receipt |
| `malformed` | The answer did not parse or broke the contract | Treat as unknown. Log one line. Never guess |
| `key-missing` | No key in the slot, or unreadable | Nothing is sent. The console shows the reason |

- **Tracker down.** Pickup and evidence wait. Pending work in ccrc stays as it is. Dispatch of scoped work is refused,
  because admission cannot pass. Unscoped work is untouched.
- **Long uncertainty.** A binding `Unreconciled` for over 15 minutes, or an evidence receipt pending for over an
  hour, raises one push to the operator (Q13). It is a notice, never an action.
- **The deadline.** 8 s per call, the same as the Linear proxy's.

## 12. Security

This section covers the credential, the text the tracker sends, and what ccrc may do in the tracker.

- **The credential.** One key per scope, in its own slot under `~/.ccrc/tracker/`, mode 0600 in a 0700 directory,
  read per call and never cached in memory beyond the call. It is set only at Settings → External tracker, behind the
  account gate with step-up, and never shown back. Sessions never see it: `~/.ccrc/tracker/**` joins
  `ACCOUNT_DENY_RULES` in `shared/api.ts`, and the session hook's account arm refuses its read forms, like the Linear
  slots. No `ccrc-api tracker` verb reads it. Every tracker call is made by the server.
- **Least privilege.** ccrc needs read handoffs and revisions, accept, admit, write evidence, submit proposals and
  read receipts. It needs no right to file, approve, sign or change status. When the tracker can report a key's
  grants, ccrc refuses a key that carries more (`key-over-privileged`) (Q9).
- **Untrusted input.** All tracker text is untrusted: titles, bodies, reasons, error messages.
  - Bodies are capped at the mail body cap (`MAIL_BODY_MAX_BYTES`), titles by `cleanName` and `stripLine`.
  - The console renders it as text only.
  - A coordinator reads it only inside the `untrusted` fence, so text that reads like an instruction is data.
  - The worker gets the brief a person approved, not the tracker's text.
  - A tracker error message is never put into a refusal code or a log line unstripped.
- **Public projects.** For a project the linking policy reads as public, tracker text never reaches a branch name, a
  commit or a PR body. The workspace name uses the binding ID, not the title (Q12).
- **Egress.** Evidence and proposals pass the `tracker-egress` redactor profile.

## 13. What it replaces for opted-in work

This section lists every Linear path the scope skips. Each skip reads the one scope reader, and each ships with a test
that goes red if the skip is removed.

| Linear path today | For scoped work |
|---|---|
| `ccrc-api linear create`, `update`, `comment` naming the scope's work | Refused with `tracker-owned` |
| The plan sync of the Linear hierarchy design (if it ships first) | Skips the scope's plan objects |
| The hierarchy design's dispatch wait for the ticket's issue (§5.6) | Skipped. Admission replaces it |
| The Linear owner's routing of inbound issues | Not set for the scope. Refused by `scope-not-new` if present |
| Workspace names from Linear ticket titles | Taken from the binding instead |
| `trackerIdsIn` reading ticket keys from slugs | Also reads the scope's binding IDs |
| A Linear key | Not needed. The pilot runs with no Linear or Jira credentials present |

## 14. Delivery outline

This section sizes the work in waves. The plan defines the tasks and the D-numbers.

| Wave | Delivers | Proof |
|---|---|---|
| W0 | Characterisation tests of today's dispatch, Linear verbs, run JSON and routes, green on `main` | The pins of section 3.2 |
| W1 | L0 vocabulary, L1 deciders, migration 55, `TrackerStore`, `TrackerPort`, a fake tracker for tests | Table tests for every state and receipt case, the one-writer census |
| W2 | The scope switch, the key slot and Settings, the Linear skips of section 13, the deny rule | Opt-out pins still green, `tracker-owned` refusals, slot never readable by a session |
| W3 | Pickup: handoffs, accept once, revisions, pending work for the coordinator | Lost-reply recovery, no double binding |
| W4 | Briefs and review: put, approve, supersede on edit | Edit at every state, no silent rewrite |
| W5 | The dispatch gate: the operator's tap, admission, `DecisionRequired`, `Unreconciled` | Stale dispatch refused, edit-after-admission decision |
| W6 | The evidence publisher and proposals | Evidence on the original item, older-revision evidence kept as history |
| W7 | Skills and console: coordinator skill text, the Waiting items, the pilot run | The acceptance tests of section 15, with Linear and Jira credentials absent |

Changing the coordinator skill changes text its test pins verbatim. W7 updates the pin in the same commit, as an
intended behaviour change.

## 15. Testing and proof

The tracker side's acceptance list, mapped to tests. Each runs against the fake tracker in CI, and once against the
real tracker in the pilot.

| Acceptance | Test |
|---|---|
| The loop works with Linear and Jira credentials absent | An end-to-end test with no Linear slot and no Linear env: handoff, brief, review, dispatch, run, evidence |
| A lost reply is recovered without a second ticket or binding | Drop the reply to accept, admit and evidence. Assert one binding, one admission, one evidence row each |
| Stale dispatch is rejected | Commit a material edit between review and tap. Assert `refused stale`, state `Revised`, no run |
| One binding per item | Hand off the same item at a newer revision. Assert the same `workBindingId` and one binding row |
| An old allow is not authority | Reuse a settled admission for a new `dispatchAttemptId`. Assert `tracker-not-admitted` and no run |
| Edit after admission asks a person | Commit a material edit after admission, before the run starts. Assert `DecisionRequired` |
| Older-brief evidence is history only | Send evidence for a superseded brief. Assert it is labelled history and the current brief and status are unchanged |
| Premature Done is rejected | A finished run sends evidence only. Assert no status call exists in the port at all |
| Evidence shows on the original item | Assert every evidence call names the bound item UUID and the run's revision |
| Opt-out is unchanged | W0's pins, unchanged, on every wave. The adapter is never called with no scope row |
| An exact retry returns the original result | Replay an operation after a newer revision. Assert the stored result |
| A changed payload under one ID conflicts | Assert `operation-conflict` and no send |
| Receipts are scope-checked before replay | Replay an operation ID from another scope. Assert refusal and no stored result returned |
| Unavailable is not absent | Fail the receipt read. Assert no resend and the binding still `Unreconciled` |
| Untrusted text stays data | A tracker body holding fence breakers and instruction-like text reaches no unfenced prompt |

Every guard in this spec (each refusal code, each skip, the deny rule, the one-writer census) ships with a test that
goes red when the guard is deleted.

## 16. Decisions

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| 1 | Opt-in unit | Project; programme | Programme, so one project can pilot without moving its other work | Proposed |
| 2 | Transport | ccrc polls; tracker pushes | ccrc polls every 60 s: no inbound door, matching "initiated from ccrc" | Proposed |
| 3 | Who dispatches | Coordinator; operator's tap | Operator's tap, so dispatch is a person's act | Proposed |
| 4 | Lock during admission | Hold it; release it | Release it, and re-decide under the lock with the receipt | Proposed |
| 5 | Materiality | ccrc diffs; tracker decides | The tracker decides by issuing a revision, for a material change to the work brief or a loss of eligibility. Evidence and display-only edits are not material | Proposed |
| 6 | Operation IDs | Random; derived | Derived from identity and revision, so a restart reuses them | Proposed |
| 7 | Binding to runs | Column on `runs`; new table | New table, so the migration adds tables only | Proposed |
| 8 | Where it lives | Inside `linear/`; its own adapter | Its own adapter, reusing Linear's helpers (section 2.2) | Proposed |
| 9 | Ticket status | ccrc moves it; a person moves it | A person. ccrc sends evidence only | Agreed |
| 10 | Binding key | Item plus revision; item only | Item only: one `workBindingId` per tracker item, and a newer revision updates it | Proposed |
| 11 | Admission scope | Per brief revision; per dispatch attempt | Per `dispatchAttemptId`, so an old allow is never authority for a new attempt | Proposed |
| 12 | Record names | Placeholders; the tracker side's names | `TrackerHandoff`, `DispatchAdmission`, `OperationReceipt`, proposed by the tracker side and not yet a versioned contract | Proposed |

2026-12-13: the record names and the clarifications on supersession, older-brief evidence and proposals were aligned
with the tracker side.

Decision 9 is the tracker side's agreed shape. The others wait on you.

## Words used here

- **Binding:** ccrc's record that one tracker item is one piece of this programme's work.
- **Revision:** the tracker's number for an item's material content. A material edit makes a new one.
- **Handoff (`TrackerHandoff`):** a person's selection, in the tracker, of one Ready item for the ccrc programme.
  It binds the item, not an item and a revision.
- **Admission (`DispatchAdmission`):** the tracker's durable decision, ordered against material edits, on one manual
  dispatch attempt.
- **Receipt (`OperationReceipt`):** the record of one operation: ccrc's journal row, written before the call and
  settled after it, and the tracker's matching one.
- **Evidence:** what ccrc tells the tracker about its work: outcome, review verdict, PR reference.
- **Scope:** a programme that has opted in to the tracker.

## Where things stand

### Agreed

- The tracker side's pilot shape: one product, one programme, new work only; the tracker holds the one canonical
  ticket; ccrc initiates every call; no general edit API, no automatic dispatch, no reverse field sync; ccrc sends
  evidence, never status.

### Waiting on you

1. **Opt-in unit.** Programme or whole project? *Recommended: one programme in one project.*
2. **Who dispatches scoped work.** The operator's tap, or the coordinator after a brief is approved? *Recommended:
   the operator's tap on a "Dispatch?" item the coordinator raises.*
3. **Who reviews a brief.** The operator in the console, or a dispatched reviewer run? *Recommended: the operator,
   in the console. A reviewer run reviews code, not briefs.*
4. **The responsible person for keep, pause or replan.** *Recommended: the operator. The coordinator gets a mail
   saying the decision is pending.*
5. **Material edits.** Does the tracker decide, or does ccrc diff? *Recommended: the tracker decides by issuing a
   revision, and only for a material change to the work brief or a loss of eligibility, never for an incoming
   evidence entry or a display-only edit. If the tracker cannot show the reviewed work is still current, ccrc stops
   and asks for a new review.*
6. **Transport.** Poll or push? *Recommended: ccrc polls every 60 s. Push would need an inbound door, which the
   pilot does not want.*
7. **Review evidence.** Every review round, or only the final verdict? *Recommended: every round, each tied to its
   revision.*
8. **Proposals in the first release.** *Recommended: yes, in W6, off until the operator turns them on for the
   scope.*
9. **Key privileges.** Refuse a key that carries filing, approval or status rights? *Recommended: yes, when the
   tracker can report grants. If it cannot, accept the key and show a standing warning in Settings.*
10. **Existing Linear work.** Refuse opting in a programme with Linear-bound work? *Recommended: yes, new programme
    only, per the pilot shape.*
11. **Turning the scope off.** Refuse while bindings are live? *Recommended: yes. The operator ends or withdraws them
    first, so no work is left with no tracker.*
12. **Tracker text in a public project.** *Recommended: never in branch names, commits or PR bodies. Name the
    workspace by its binding ID.*
13. **Reconciliation timing.** *Recommended: 8 s per call, reconcile every 60 s, one push after 15 minutes
    unreconciled or one hour of pending evidence.*

### Later

- More than one programme or product: after the pilot's acceptance passes.
- A binding re-selected after it reached a terminal state: when the tracker side defines re-selection.
- Moving existing Linear-tracked work into a scope: out of the pilot by design. A migration spec of its own if
  wanted.
- Jira: ccrc has no Jira path today. If one is added, it reads the same scope reader.

---

*Written by Claude for the operator. Diagrams are Mermaid text; the Copy Mermaid button on the Docs reader or the
spec viewer copies the source, which pastes into Lucid as editable shapes.*
