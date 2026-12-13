# The external tracker pilot: one opted-in programme tracked outside Linear

**Spec** · 2026-12-13 · Status: Draft, for the operator's approval · Owner: the operator · Linear: none (this spec
decides a scope that leaves Linear) · Related:
[Linear hierarchy](2026-11-10-linear-hierarchy-design.md),
[Linear automation](2026-11-30-linear-automation-design.md),
[Linear central key](2026-10-31-linear-central-key-design.md),
[Named workspaces and Linear tickets](2026-10-20-named-workspaces-and-linear-tickets-design.md),
[Architecture: DDD, Clean, SOLID](2026-08-10-architecture-ddd-clean-solid.md)

**This revision (2026-12-13), on the operator's steer:** "OPERATOR SHOULD NOT TAP EVERY DISPATCH AND APPROVE EVERY
BRIEF. IT SHOULD WORK IDENTICAL TO A LINEAR INTEGRATION AND NOT BE ANY MORE COMPLEX (less complex ideally, less
setup)". So the person review of briefs, the operator's dispatch tap, the keep/pause/replan decision and the draft
proposals are gone. What they protected is kept only as automatic checks inside ccrc. The external tracker's side
revised its record to match the same day: a work-item read replaces the handoff, and the dispatch admission stays as
a machine check inside ordinary dispatch. Both are folded in (sections 5, 7 and 9).

## In short

- **What this is.** For a programme that opts in, an external tracker takes Linear's place. The tracker works the way
  ccrc's Linear integration works, with no more setup and no more taps. Work that does not opt in is unchanged.
- **Setup is two acts.** Paste one tracker key in Settings, and opt one programme in. No routing map, no Linear or
  Jira account, and no fallback (section 1).
- **ccrc → tracker.** The coordinator declares its plan with the same `ccrc-api plan` verbs. The plan sync mirrors
  epics, checkpoints and tickets to the tracker, and moves each item's status on the same events it moves a Linear
  issue's. It adds the PR link and the review note as Linear's sync does.
- **Tracker → ccrc.** An eligible item in the programme's tracker space reaches the programme's coordinator as mail,
  the way an inbound Linear issue reaches the Linear owner. The coordinator takes it into its plan or closes it.
- **No person in the loop.** The coordinator writes its own briefs and dispatches through the ordinary dispatch route.
  ccrc never starts a run just because it read an eligible item.
- **Automatic safety.** Ordinary dispatch makes one machine check at the tracker, the dispatch admission, which
  refuses a brief written for an older revision. An edit after dispatch is mail to the coordinator, which decides by
  default. Every write is journalled first and recovered by its receipt, so nothing is created or started twice.
- **What you check.** Section 1's table, the decisions in section 14, and five questions in "Waiting on you".

## 1. Same as Linear, or less

This section lists every operator act and setup step Linear needs today, and what the tracker needs for each. The
tracker adds no row. Where it needs less, the right column says how.

| Act or setup step | Linear today (sourced) | The tracker, for an opted-in programme |
|---|---|---|
| Credential | Paste one key per Linear workspace, Settings → Linear, account gate with step-up (central key §10.1) | Same: paste one key, Settings → External tracker, same gate and step-up. ccrc checks its scope itself |
| Link work to the service | Per project: a team key and its workspace; often linked by the team-link pass or one tap on a candidate (hierarchy §3.1) | One opt-in per programme, naming the tracker space. Less: no candidates, no per-item routing map |
| Owner of inbound work | A Linear owner per project: a default rule, a picker, and a "Name a Linear owner" item when none is live (hierarchy §7.5, §11.3) | Less: none. The programme's coordinator is the owner by definition. No setting, no item |
| Initiatives on or off | A per-project toggle, and an "Initiatives off" item (hierarchy §9, §11.1) | Less: none |
| Owning project of a shared team key | A per-project choice (hierarchy §11.1) | Less: none. A scope is one programme |
| Migration of existing work | The pilot team's map approval and report; then a switch for the other teams; Put back (automation §3.1) | Less: none. The pilot covers new work only |
| Automatic tickets for run-less PRs | A global default and a per-project override (automation §2.1) | Same: the scope reads the same setting. No second setting |
| Declare the plan | The coordinator, with `ccrc-api plan`. No person | Same verbs. No person |
| Write a brief and dispatch | The coordinator, through `POST /api/runs/:id/dispatch`. No person | Same route. No person |
| Per-ticket or per-dispatch act | None. Dispatch waits at most one sync pass for the issue (hierarchy §5.6) | Same: none. Dispatch makes one automatic admission call instead (section 7.2) |
| An item filed by someone else | Mailed to the Linear owner, which triages (hierarchy §7.5) | Same: mailed to the programme's coordinator, which takes or closes it |
| An edit to managed work | Put back as drift; three restores in seven days raise a `decide` item (hierarchy §7.2–§7.4) | Less: no drift pass and no item. A material edit is mail to the coordinator |
| A request that changes scope | The owner raises a `decide` item for the operator (hierarchy §7.5) | Same: the coordinator raises the same item |
| Status moves | ccrc moves them on its events (hierarchy §5.3) | Same events |

*Footing: the Linear column is sourced from the four specs named in Related. The plan sync, the drift pass and the
inbound lane are shipped (`server/src/linear/planSync.ts#PlanSync`, `server/src/linear/inboundLane.ts#InboundLane`).*

## 2. What the pilot changes

This section says what moves from Linear to the tracker for the scope, and the contract with the tracker's side.

| Linear today | For the scope |
|---|---|
| `PlanSync` writes initiatives, projects, milestones and issues | `PlanSync` gains a second target. For the scope it writes to the tracker and never to Linear |
| `InboundLane` mails the Linear owner about an unbound issue | The pickup pass mails the programme's coordinator about an unbound eligible item |
| Dispatch waits at most one sync pass for the ticket's issue | Dispatch makes one bounded admission call at the tracker |
| Sessions file and change issues with `ccrc-api linear …` | Those verbs refuse the scope's work with `tracker-owned`. Sessions change work through `ccrc-api plan` only |
| The plan's ids live in `linear_bindings` | The tracker's ids live in `tracker_bindings` (section 5) |
| ccrc has no Jira path (measured 2026-12-13: no match for "jira" in `server/src`, `shared` or `ccd`) | Nothing to skip. A Jira path added later reads the same scope reader |

The contract, as both sides now state it:

1. The tracker holds the one canonical item. ccrc holds the plan, the briefs, the runs and the reviews.
2. ccrc starts every call. The tracker has no door into ccrc.
3. One configured opt-in selects the scope. There is no per-item routing step.
4. One work binding per tracker item, reserved by ccrc and recorded by the tracker with the first successful result.
   No separate acknowledgment round trip (section 5.3).
5. A material change makes a new revision. Anything that acts on current work is checked against the current
   revision. Older-revision evidence is history only (section 5.4).
6. Every mutation and every dispatch check is idempotent and reconcilable through an `OperationReceipt`. Reads need
   no receipt (section 9).
7. The key is scoped narrowly, and ccrc refuses one that is not (section 10).
8. No Linear or Jira traffic for the scope, ever, and no fallback to them (section 4).

## 3. Where it sits

This section places the adapter in ccrc's rings and names the one writer of each new fact.

```mermaid
flowchart LR
  TR["The tracker"]
  subgraph L4["L4 delivery"]
    SYNC["PlanSync<br/>tracker target"]
    PICK["Pickup pass<br/>timer, 60 s"]
    DISP["Dispatch route<br/>unchanged door"]
    SET["Settings door<br/>key and opt-in"]
  end
  subgraph L1["L1 policy"]
    SCOPE["trackerScopeOf<br/>the one scope reader"]
    BIND["bindingStep<br/>binding states"]
    RCPT["receiptVerdict<br/>idempotency"]
    ADM["tracker-admitted step<br/>in decideDispatch"]
  end
  subgraph L2["L2 ports"]
    PORT["TrackerPort"]
  end
  subgraph L3["L3 adapters"]
    HTTP["Tracker HTTP adapter<br/>grant checked per call"]
    KEY["Key slot"]
    STORE["TrackerStore<br/>one writer of tracker tables"]
  end
  DB[("coord.db")]
  SYNC --> SCOPE
  SYNC --> RCPT
  SYNC --> PORT
  PICK --> BIND
  PICK --> PORT
  DISP --> ADM
  DISP --> PORT
  SET --> STORE
  SYNC --> STORE
  PICK --> STORE
  DISP --> STORE
  PORT --> HTTP
  HTTP --> KEY
  HTTP --> TR
  STORE --> DB
```

*Figure 1. The adapter's parts by ring. Delivery calls the port and the store. Policy decides. Only the store writes
the new tables, and only the HTTP adapter talks to the tracker.*

- **Context.** Work pickup and tickets, inside Workspace & PR Lifecycle (C4), beside `server/src/linear/**`. The
  dispatch step is a Coordination step that reads the store, never the network, under the lock.
- **Files (proposed).** `server/src/tracker/policy.ts` (L1), `port.ts` (L2), `http.ts`, `key.ts`, `store.ts` (L3),
  `pickup.ts`, `routes.ts` (L4), and `shared/tracker.ts` (L0 vocabulary). `PlanSync` gains a target chosen by
  `trackerScopeOf`, rather than a second sync beside it.
- **One writer.** `TrackerStore` writes the four new tables and nothing else does. A census test fails on a second
  writer. It is synchronous like `CoordStore`.
- **Reused, not copied.** The key slot helpers (`readValueFile`, `writeValueFileAtomic`), the account gate with
  step-up, the untrusted-text helpers (`stripLine`, `stripMultiline`, `cleanName`, the `untrusted` fence), the egress
  redactor with a new `tracker-egress` profile, the journal's outcome words, and `callLinear`'s deadline helper,
  extracted. **Legitimately different:** a second outbound adapter for another service, with another credential
  behind another egress profile, which is a security boundary. *Footing: judgement.*

## 4. The opt-in, and no Linear traffic for the scope

This section says how a programme opts in, and how the scope never touches Linear while everything else stays as it
is today.

### 4.1 The opt-in

- **The unit is one programme in one project** (Q1). A `tracker_scope` row names the project, the programme slug and
  the tracker space. No row means today's behaviour.
- **Who sets it.** The operator, at Settings → External tracker, through a session-gated door. No session can set it.
- **It comes first.** The operator names the programme before its first plan write. The door refuses with
  `scope-not-new` a programme that already has a plan, a run or a Linear binding. So the scope never has Linear
  objects to leave behind.
- **Other refusals.** `tracker-key-missing` with no stored key, and `tracker-key-refused` when the key fails the grant
  check (section 10).
- **Turning it off** is refused with `scope-has-live-bindings` while any binding is not terminal. The coordinator
  resolves them first, by ending runs and dropping tickets. Nothing moves to Linear when the scope is turned off.

### 4.2 The tracker lane pauses; it never falls back

The tracker lane (the sync's tracker target, the pickup pass and the admission call) pauses by itself when the tracker
is unreachable, the key is missing or unreadable, or the grant check fails. The opt-in stays recorded. Bindings stay
as they are, scoped dispatch is refused with the reason, and the console shows it. When the cause clears, the lane
resumes from its receipts.

A pause never sends the scope to Linear. `trackerScopeOf` answers `not-scoped`, `scoped` or `unreadable`. The Linear
sync and the Linear verbs treat `unreadable` as `scoped` for the programme they are asked about, so they skip it. A
missing or unreadable tracker key changes nothing on the Linear side.

**Rollback.** An older build reads coord.db as-is (rule 3 of the migration rules) and does not know the scope. Two
mechanisms cover it. The scope reader and the Linear skips ship one release before the opt-in door can be used, so a
rollback of one release still skips the scope. For the pilot, the project should carry no Linear team key, because
every shipped build leaves a project with no team key untouched (hierarchy §13). *Footing: sourced for the team-key
rule; judgement for the release order.*

### 4.3 Opt-out stays today's behaviour

1. **One reader.** `trackerScopeOf` is the only place any code asks. Its `not-scoped` arm is today's code path.
2. **Characterisation tests first (wave 0).** Tests pin today's dispatch decision, Linear sync output, Linear verbs,
   run JSON and route list on `main`. Every later wave keeps them green unchanged.
3. **The migration adds tables only.**
4. **The wire is additive.** A run gains an optional `tracker` field, omitted when it has no binding. No
   `FLEET_PROTO` bump.
5. **No idle work.** With no scope row, the pickup pass, the tracker target and the admission step return before
   reading the key. A test asserts the HTTP adapter is never called.

## 5. Bindings and revisions

This section defines the identities, the tables and a binding's states. The tracker owns the item. ccrc owns
everything it does with it.

### 5.1 The plan maps to the tracker

| ccrc | Linear | The tracker |
|---|---|---|
| Programme | Initiative | The scope's space |
| Epic | Project | The tracker's grouping level, or a field on each item where it has none (to agree) |
| Checkpoint | Project milestone | The same, one level down (to agree) |
| Ticket | Issue | Item |

### 5.2 Identities, records and tables

| Name | Minted by | Meaning |
|---|---|---|
| `trackerItemId` | the tracker | The one canonical item |
| `workRevision` | the tracker | A monotonic number for the item's material content |
| `workBindingId` | ccrc | One binding per item for its whole life. Reserved locally before any write names it |
| `dispatchAttemptId` | ccrc | One dispatch attempt of one run. Reserved locally before the admission call |
| `TrackerWorkItem` | the tracker | A read: scope, `trackerItemId`, `workRevision`, eligibility, and a bounded brief input. Not a selection and not a mutation |
| `DispatchAdmission` | ccrc asks, the tracker answers | The automatic check inside ordinary dispatch: scope, `trackerItemId`, `workBindingId`, `expectedRevision` (the brief's revision), `dispatchAttemptId`, operation id |
| `OperationReceipt` | both | One mutation or dispatch check and its outcome: scope, kind, operation id, a payload digest the receiver verifies, the identity and revision it applies to, outcome |

One migration entry, the next free one (the plan re-measures it with
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`), adds four tables:

| Table | Key columns | Notes |
|---|---|---|
| `tracker_scope` | `project`, `programme` (primary key), `space`, `namespace`, `setBy`, `setAt` | The opt-in. `namespace` marks ccrc's own items and never changes |
| `tracker_bindings` | `id` (the `workBindingId`), `programme`, `planKind`, `planKey`, `itemId` (unique once known), `state`, `latestRevision`, `takenRevision`, `runRevision`, `recorded` | One row per item. A newer revision updates the row. `recorded` turns true when the tracker first records the binding |
| `tracker_revisions` | `bindingId`, `revision` (primary key together), `digest`, `briefInput`, `seenAt` | The bounded brief input per revision. Never updated |
| `tracker_receipts` | `operationId` (primary key), `scope`, `kind`, `payloadDigest`, `bindingId`, `revision`, `attemptId` (unique), `runId`, `outcome`, `result`, `sentAt`, `settledAt` | Every mutation and admission, journalled before it is sent. `runId` records an admission's consumption |

The plan itself (epics, checkpoints, tickets, the run's ticket) is the store `PlanSync` already reads. Nothing about
it changes.

### 5.3 The binding id is reserved first, and recorded with the first result

A binding gets its id in ccrc before any write names it. There is no acknowledgment round trip. The tracker records
the binding with the first mutation of that item that succeeds, together with that mutation's result and receipt.

- **ccrc's own ticket.** In one local transaction the sync reserves the binding (`Filing`) and journals a pending
  create receipt that carries the binding id and the scope's namespace. Then it sends the create.
- **An item filed by someone else.** The pickup pass reserves the binding (`Inbound`) at first sight, locally, with
  no call. The coordinator's `plan take` moves it to `Planned`, still locally. The tracker first records the binding
  with the first mutation ccrc sends for the item: a plan update from the sync or the dispatch admission, whichever
  comes first.
- **The crash between the tracker's commit and ccrc's settle.** The tracker has recorded the result, and ccrc's
  receipt is still pending. On restart ccrc reads the receipt by the same operation id before it sends anything.
  Found: it settles the same binding. Absent: it resends the same operation with the same id and payload. Unavailable:
  it waits. No path mints a second binding id for the item, and no path retries under a fresh id.
- **A later revision is not a new handoff.** It updates the same binding's `latestRevision`.

### 5.4 Current work is checked against the current revision

- Every command that acts on current work is checked strictly against the binding's `latestRevision`: taking the item
  (`plan take`), moving or re-pointing its ticket (`plan ticket move`), and the dispatch admission (section 7.2). A
  command naming an older revision is refused with `tracker-revision-stale`, with the current revision in the answer.
- Evidence is the one exception. Evidence for a run is sent with the revision that run was dispatched at
  (`runRevision`). If that revision is older than the current one, the tracker records it as labelled history. It
  never advances current work, and ccrc never offers it as proof for a later revision. Evidence naming a revision ccrc
  never saw for that binding is refused locally.

### 5.5 A binding's states

```mermaid
stateDiagram-v2
  [*] --> Inbound: eligible item read, id reserved
  [*] --> Filing: plan names a ticket, id reserved
  Inbound --> Planned: coordinator takes it into the plan
  Inbound --> Closed: coordinator closes it with a reason
  Filing --> Planned: tracker recorded the create and receipt
  Planned --> Revised: newer revision seen
  Revised --> Planned: coordinator takes the newer revision
  Planned --> Running: admitted and dispatched
  Running --> Done: run merged
  Running --> Planned: run abandoned
  Planned --> Dropped: plan drops the ticket
  Revised --> Dropped: plan drops the ticket
  Done --> [*]
  Dropped --> [*]
  Closed --> [*]
```

*Figure 2. A work binding's states. Only `Planned` can be dispatched. `Inbound`, `Filing` and `Revised` block dispatch
by themselves, with no person's act. A newer revision while `Running` keeps the state and mails the coordinator.*

- `bindingStep(state, event)` in `policy.ts` decides every move. A table test lists every pair.
- `Filing` waits on its receipt. A lost reply leaves it there until the receipt is read.
- An item closed, deleted or made ineligible in the tracker is mail to the coordinator. The coordinator drops the
  ticket or ends the run. ccrc does neither by itself.

## 6. ccrc → tracker: the plan sync

This section covers what ccrc writes. It is `PlanSync` with a second target, so it runs on the same triggers and
follows the same order as for Linear.

- **Open.** When the programme's plan is first declared, the sync creates the space's levels and one item per known
  ticket, in plan order, each binding reserved first (section 5.3).
- **Move.** On the same events as Linear (hierarchy §5.3): a plan change creates, renames or drops; a run dispatched
  moves its item to a started status; a run that closes merged moves it to a completed status; a dropped ticket or an
  abandoned programme moves it to a canceled status. Statuses are found by type, never by name.
- **Evidence.** The PR link when the PR opens, and the review note when a review closes (automation §2.2), each with
  its `runRevision`.
- **Text.** ccrc writes an item's title and body when it creates the item, and again only when the plan's text for it
  changes. It never overwrites a person's edit by itself. Every text passes the `tracker-egress` redactor and the
  public-text check (hierarchy §6.1) first.
- **No drift pass.** ccrc does not watch fields in the tracker. A person's status move is not fought.
- **A write that keeps failing** marks the binding failed and mails the coordinator, as the Linear sync does.

## 7. Tracker → ccrc: pickup, edits and dispatch

This section covers what the tracker sends back, and the one machine check at dispatch.

### 7.1 The pickup pass

An L4 timer, every 60 s by default, runs only while a scope row exists and the lane is not paused. It reads the
scope's `TrackerWorkItem` records. A read writes nothing at the tracker and needs no receipt. `unavailable` (the read
failed) is never folded into `ineligible` (the tracker says the item is not ready for work).

- **A new eligible item** gets a binding reserved as `Inbound`, and the programme's coordinator gets one mail. The
  coordinator reads the brief input inside the `untrusted` fence and decides by its own goals, as with an inbound
  Linear issue: take it into the plan with `plan take`, close it with a reason, or raise a `decide` item for the
  operator when it would change the programme's scope. Reading an eligible item never starts a run.
- **A new revision** of a bound item is stored and mailed to the coordinator.
  - Before dispatch it supersedes the pending brief. The binding moves to `Revised`, and dispatch is refused until
    the coordinator takes the new revision with `plan take`, writes the replacement brief and dispatches again. No
    operator approval.
  - After dispatch the run goes on. The coordinator handles it under its normal authority: keep the run, send the
    worker a correction, or end it and dispatch again. It is not an operator item. Code and PR review are unchanged.
- **Materiality is the tracker's.** A new revision means a material change. Evidence entries and display edits do
  not make one. ccrc never diffs text to guess.
- **No live coordinator.** The mail waits in the durable store, and the stall watch's coordinator-deaf arm covers it.

### 7.2 Dispatch, with the admission check

The coordinator dispatches scoped work through `POST /api/runs/:id/dispatch`, as it does any work. For a scoped run
the route makes one `DispatchAdmission` call, and `decideDispatch`
(`server/src/coord/dispatchDecide.ts#decideDispatch`) gains one step, `tracker-admitted`, after `admit`. It is not a
second route and not a person's act.

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant D as Dispatch route (L4)
  participant S as TrackerStore
  participant T as The tracker
  participant P as decideDispatch (L1)
  participant F as Fleet
  C->>D: dispatch the run
  D->>S: reserve attempt a-1 and a pending admission receipt at revision r
  alt ccrc already saw a revision newer than r
    D-->>C: refuse tracker-revision-stale, no call made
  else
    D->>T: DispatchAdmission for a-1 at revision r, outside the lock
    T->>T: check eligibility and revision, ordered against edits
    T-->>D: admitted, binding recorded, receipt
    D->>S: settle the receipt
    D->>P: decide under the lock
    P-->>D: dispatch
    D->>F: queue the brief, open the run
    D->>S: attempt a-1 consumed by this run
  end
  Note over S,T: the sync then sends the started status write
```

*Figure 3. The automatic admission at dispatch. No person acts. The call happens before the lock, as Linear's bounded
wait does. The decision itself reads only the store, and the run opens in the same transaction that consumes the
attempt.*

- **Before the call.** One transaction reserves the binding if it is not yet recorded, a `dispatchAttemptId` and a
  pending receipt with operation id `admit:<bindingId>:<attemptId>` and `expectedRevision` set to the brief's
  revision (`takenRevision`). A known later revision refuses here, before any call.
- **The tracker's answer.** `admitted` records the binding with this result and receipt. `stale` (a newer revision
  exists) and `ineligible` refuse. The tracker orders the check against edits, so an edit is either before the
  admission, which refuses it, or after it, which is an edit after dispatch.
- **What `tracker-admitted` answers under the lock:** no scope, `pass`; the binding is not `Planned`, refuse with
  the state; `latestRevision` is newer than the attempt's `expectedRevision`, refuse `tracker-revision-stale`; the
  attempt's receipt is not settled `admitted`, refuse with its word; the attempt is already consumed, refuse
  `tracker-attempt-consumed`; otherwise `pass`.
- **Consumption.** The run opens and the attempt is marked consumed by that `runId` in one transaction. A recovered
  reply can therefore never start two runs.
- **Recovery.** A dispatch retried after a lost reply resumes the same attempt: it reads the receipt by the same
  operation id first (section 9). An attempt's result is never reused for a different attempt. An attempt refused
  locally (the cap is full, say) stays unconsumed, and the next dispatch of the same run resumes it only while its
  `expectedRevision` is still the latest. Otherwise it is retired and a new attempt is reserved.
- **Tracker unavailable.** The dispatch is refused with `tracker-admission-pending`, the receipt stays pending, and
  the coordinator dispatches again later, which resumes the same attempt (Q2). Unscoped work is never affected.

## 8. Failure handling

This section is the port's failure contract. The adapter keeps every distinction it receives.

| Word | What happened | ccrc does |
|---|---|---|
| `ok` | The tracker recorded the operation | Settle the receipt and move the binding |
| `refused` | The tracker said no, with a reason | Settle as refused. Mail the coordinator. Never resend the same payload |
| `stale` | A newer revision exists | Settle as refused. Record the revision. Refuse `tracker-revision-stale` |
| `ineligible` | The item is not ready for work | Settle as refused. Refuse dispatch. Mail the coordinator |
| `conflict` | The tracker holds this id with another digest | Settle as conflict. Never resend. Mail the coordinator |
| `not-found` | The item no longer exists | Settle as refused. Mail the coordinator |
| `unavailable` | Connection refused, 5xx, rate limited | Receipt stays pending. Retry with the same id and backoff |
| `timeout-unknown` | The deadline passed after sending | Receipt stays pending. Reconcile by receipt, never a fresh id |
| `malformed` | The answer broke the contract | Treat as unknown. Log one line |
| `key-missing` | No key, or unreadable | Send nothing. Pause the lane |
| `key-refused` | The grant is broader than needed, or cannot be verified | Send nothing. Pause the lane |

Defaults: 8 s per call, the pickup and reconcile pass every 60 s, backoff as the Linear sync's. These are defaults
the plan may tune, not settings.

## 9. Idempotency and receipts

This section states the rules every mutation and every dispatch check obeys. Each leaves an `OperationReceipt`, on
ccrc's side in `tracker_receipts` and on the tracker's side. Pickup reads leave none.

Before sending, ccrc records the scope, the operation id, the payload digest (SHA-256 over canonical JSON, which the
tracker verifies on receipt), the binding, the revision and any attempt, and commits that with any local reservation.
A settled receipt is committed with its local effect, in one transaction. The order of checks is fixed: scope and
identity first, then replay.

| Case | Verdict | Effect |
|---|---|---|
| Scope or identity does not match the receipt | `refused` | Refuse before any replay. Return nothing stored |
| Same id, same digest, already settled | `replay` | Return the original result, even after the revision advances |
| Same id, different content | `conflict` | Refuse locally with `operation-conflict`. Send nothing |
| The command's revision is older than the binding's current one, and it acts on current work | `stale` | Mutate nothing. Refuse with `tracker-revision-stale` |
| No answer, or an unreadable one | `unknown` | Keep pending. Read the receipt before any new operation on the binding |
| The tracker has no such operation | `absent` | Only now resend, with the same id and payload |
| The receipt read itself fails | `unavailable` | Distinct from `absent`. Send nothing. Read again later |

Operation ids: `create:<bindingId>`, `update:<bindingId>:<planVersion>`, `admit:<bindingId>:<attemptId>`,
`status:<bindingId>:<runId>:<status>`, `evidence:<bindingId>:<runId>:<kind>:<seq>`. `receiptVerdict` in `policy.ts`
decides every row.

```mermaid
sequenceDiagram
  participant S as ccrc server
  participant J as tracker_receipts
  participant T as The tracker
  S->>J: attempt a-1, receipt admit-b-1-a-1 pending
  S->>T: DispatchAdmission admit-b-1-a-1 for binding b-1 at revision r
  T->>T: records the binding, the result and the receipt
  T--xS: reply lost, or ccrc crashes before settling
  Note over S,J: receipt stays pending, attempt a-1 is not consumed
  S->>T: read receipt admit-b-1-a-1
  alt the tracker has it
    T-->>S: admitted, binding b-1
    S->>J: settle, then resume attempt a-1 for at most one run
  else the tracker answers absent
    T-->>S: no such operation
    S->>T: the same operation, same id and payload
  else the tracker is unavailable
    T--xS: no answer
    Note over S,J: unavailable is not absent, read again later
  end
```

*Figure 4. Recovering the crash between the tracker's commit and ccrc's settle. ccrc reads the receipt before it
resends, resends only on a proven absence with the same id, and consumes the attempt at most once. No path makes a
second binding or starts a second run.*

## 10. Security

This section covers the credential, the text the tracker sends, and what ccrc may do there.

- **The credential.** One key, in its own slot under `~/.ccrc/tracker/`, mode 0600 in a 0700 directory, read per call.
  It is set only at Settings → External tracker, behind the account gate with step-up, and never shown back.
  `~/.ccrc/tracker/**` joins `ACCOUNT_DENY_RULES` in `shared/api.ts`, and the session hook's account arm refuses its
  read forms. No session verb reads it.
- **The grant fails closed.** ccrc needs only the scope's own permissions: read work items and receipts; create and
  update items in the scope's space; ask for admission; set status; add comments and links. Saving the key asks the
  tracker for the key's grant. ccrc stores it only when the grant is exactly those permissions on the opted-in product
  and space, and no broader. An over-privileged key is refused (`key-over-privileged`), and so is a key whose grant
  the tracker cannot report (`key-grant-unverified`). The HTTP adapter checks the grant again on every call, before
  sending. A grant that has changed pauses the lane (section 4.2). Setup is still one key and one opt-in.
- **Untrusted input.** All tracker text is untrusted. The brief input is bounded by the tracker and capped again at
  `MAIL_BODY_MAX_BYTES`, titles pass `cleanName` and `stripLine`, the console renders text only, and a coordinator
  reads tracker text only inside the `untrusted` fence. A worker gets the brief the coordinator wrote. A tracker error
  message is never put into a refusal code or a log line unstripped.
- **Public projects.** For a project the linking policy reads as public, tracker text never reaches a branch name, a
  commit or a PR body. The workspace takes the binding id, not the title.
- **Egress.** Every text ccrc sends passes the `tracker-egress` redactor profile. The journalled body is the body sent.

## 11. What it replaces for opted-in work

This section lists every Linear path the scope skips. Each skip reads `trackerScopeOf`, and each ships with a test
that goes red if the skip is removed.

| Linear path today | For the scope |
|---|---|
| `ccrc-api linear create`, `update`, `comment` on the scope's work | Refused with `tracker-owned` |
| `PlanSync`'s Linear target | Skipped. The tracker target runs instead |
| The drift pass and `InboundLane` | Skipped. The pickup pass serves the scope |
| The dispatch wait for the ticket's Linear issue | Replaced by the admission call |
| The Linear owner | Not set. The programme's coordinator owns inbound items |
| Workspace names from Linear ticket titles | Taken from the binding |
| `trackerIdsIn` reading ticket keys from slugs | Also reads the scope's binding ids |
| A Linear key | Not needed. The pilot runs with no Linear or Jira credentials present |

## 12. Delivery outline

This section sizes the work in waves. The plan defines the tasks and the D-numbers.

| Wave | Delivers | Proof |
|---|---|---|
| W0 | Characterisation tests of today's dispatch, Linear sync, Linear verbs, run JSON and routes | The pins of section 4.3 |
| W1 | L0 vocabulary, L1 deciders, the migration, `TrackerStore`, `TrackerPort`, a fake tracker | Table tests for every state and receipt case; the one-writer census |
| W2 | `trackerScopeOf` and every Linear skip of section 11, shipped with the opt-in door refusing | Opt-out pins green; `tracker-owned`; the rollback order of section 4.2 |
| W3 | The key slot, the grant check, the opt-in door, the deny rule | Over-privileged and unverifiable keys refused; slot unreadable by a session |
| W4 | `PlanSync`'s tracker target: create, update, status, evidence, receipts | Lost-reply recovery; one binding per item |
| W5 | The pickup pass, `plan take` on tracker items, revision mail, the admission call and `tracker-admitted` | Stale and ineligible refused; one run per attempt; edit after dispatch mailed |
| W6 | Skills and console, then the pilot | Section 13's list, with Linear and Jira credentials absent |

The coordinator skill's text is pinned verbatim by its test. W6 changes the pin in the same commit, as an intended
behaviour change.

## 13. Testing and proof

The acceptance list, each against the fake tracker in CI, and once against the real tracker in the pilot.

| Acceptance | Test |
|---|---|
| The loop runs with Linear and Jira credentials absent | End to end: opt-in, plan, item created, dispatch, run, status, evidence. No Linear call |
| No person acts | The end-to-end test raises no operator item and calls no session-gated door after setup |
| No Linear traffic for the scope | A paused lane, a missing key and an unreadable scope row each leave the Linear adapter uncalled |
| Reading never starts work | An eligible item read yields one mail and an `Inbound` binding, and no run and no operator item |
| Unavailable is not ineligible | A failed read changes no binding; an `ineligible` answer refuses dispatch with its own word |
| The binding id is reserved first | Every create and admission carries a binding id already committed locally |
| A crash between commit and settle resolves | Kill after the tracker records, before ccrc settles. Restart. Assert one binding, settled by receipt |
| One run per attempt | Replay a recovered admission twice. Assert one run, and the attempt consumed once |
| A known newer revision stops dispatch | Record revision r+1, dispatch at r. Assert `tracker-revision-stale`, no admission call, no run |
| Commands on current work are strict | `plan take` and `plan ticket move` at an older revision are refused |
| Older-revision evidence is history only | Evidence at the run's older revision is labelled history; at an unseen revision it is refused |
| An edit after dispatch is mail | Record a new revision while `Running`. Assert one mail and no change to the run or brief |
| The key fails closed | Over-privileged and unverifiable grants refuse the key; a changed grant pauses the lane |
| Idempotency | Exact replay returns the stored result; changed payload conflicts; unavailable is not absent; a timeout never retries under a fresh id |
| Opt-out is unchanged | W0's pins, unchanged, on every wave |
| Untrusted text stays data | Fence breakers and instruction-like text reach no unfenced prompt |

Every guard here (each refusal code, each skip, the deny rule, the census) ships with a test that goes red when the
guard is deleted.

## 14. Decisions

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| 1 | Who dispatches | Operator's tap; coordinator | The coordinator, through the ordinary route, as with Linear | Agreed |
| 2 | Who reviews a brief | A person; nobody extra | Nobody extra. The coordinator writes it, as with Linear | Agreed |
| 3 | Edit after dispatch | Operator `decide` item; mail | Mail to the coordinator, which decides by default | Agreed |
| 4 | Stale-revision safety | A person's admission; a machine admission | `DispatchAdmission` as an automatic call inside ordinary dispatch, plus `tracker-admitted` under the lock | Agreed |
| 5 | Tracker down at dispatch | Refuse and retry; use the newest seen | Refuse with `tracker-admission-pending`; the coordinator retries the same attempt (Q2) | Proposed |
| 6 | Opt-in unit | Project; programme | Programme, so one project can pilot without moving its other work (Q1) | Proposed |
| 7 | Inbound owner | A setting; the programme's coordinator | The programme's coordinator: no setting, no item | Proposed |
| 8 | Drift | Put back as Linear does; mail | No drift pass. A material edit is mail | Proposed |
| 9 | Status | A person moves it; ccrc moves it | ccrc moves it, on Linear's events | Agreed |
| 10 | Binding id | Tracker mints; ccrc reserves | ccrc reserves it locally; the tracker records it with the first successful result | Agreed |
| 11 | Key grant | Warn; refuse | Refuse an over-privileged or unverifiable key, and re-check per call | Agreed |
| 12 | Where it lives | A second sync; a target of `PlanSync` | A target of `PlanSync`, with its own adapter (section 3) | Proposed |
| 13 | Proposals | Drafts a person approves; plan tickets | Plan tickets the sync files directly, as with Linear | Agreed |
| 14 | Inbound record | A handoff a person selects; a work-item read | `TrackerWorkItem`, a read with no receipt | Agreed |

Decisions 1, 2, 3, 9 and 13 follow the operator's steer of 2026-12-13. Decisions 4, 10, 11 and 14 are the tracker
side's revised record of the same day.

## Words used here

- **Scope:** a programme opted in to the tracker.
- **Binding:** ccrc's record that one tracker item is one piece of the programme's work. Its id is the `workBindingId`.
- **Revision:** the tracker's number for an item's material content (`workRevision`).
- **Work item (`TrackerWorkItem`):** the tracker's read of an item in the scope: its revision, its eligibility and a
  bounded brief input.
- **Admission (`DispatchAdmission`):** the automatic check ordinary dispatch makes at the tracker for one attempt.
- **Attempt:** one dispatch try of one run, named by its `dispatchAttemptId`, consumed by at most one run.
- **Receipt (`OperationReceipt`):** the record of one mutation or admission, on ccrc's side and the tracker's.
- **Taken revision:** the revision the coordinator last took with `plan take`. A brief is written for it.
- **Evidence:** the PR link and the review note ccrc adds to an item.

## Where things stand

### Agreed

- The operator's steer (2026-12-13): no per-dispatch tap and no brief approval. The tracker works as Linear does, with
  no more setup. Both directions ship in the first release.
- The tracker side's revised record (2026-12-13): `TrackerWorkItem` as a read; `DispatchAdmission` as a machine check
  inside ordinary dispatch; `OperationReceipt` for mutations and dispatch checks; the binding recorded with the first
  successful result; strict revision checks on current work, with history-only old evidence; a key that fails closed;
  setup of one credential and one opt-in, with no routing map and no fallback.

### Waiting on you

1. **Opt-in unit.** Programme or whole project? *Recommended: one programme. For the pilot, pick a project with no
   Linear team key, so even a rollback past this feature sends nothing to Linear (section 4.2).*
2. **Tracker down at dispatch.** Refuse scoped dispatch until the admission answers, or dispatch on the newest
   revision already seen? *Recommended: refuse and let the coordinator retry. It keeps the tracker's ordering of
   admission against edits, needs no person, and holds only that programme. Dispatching on the newest seen is closer
   to Linear but drops that ordering.*
3. **Existing Linear work.** Refuse opting in a programme with a plan, runs or Linear bindings? *Recommended: yes.*
4. **Turning the scope off.** Refuse while bindings are live? *Recommended: yes. The coordinator resolves them first.*
5. **Tracker text in a public project.** *Recommended: never in branch names, commits or PR bodies.*

**Still to confirm with the tracker side:**

- ccrc sets the item's status, on the same events as Linear, and files follow-up items directly from its plan.
- The levels for epics and checkpoints (section 5.1), and how the tracker reports a key's grant.
- That a plan update or a status write, not only a create or an admission, may be the first result that records an
  inbound item's binding (section 5.3).

### Later

- More than one programme, product or tracker workspace: after the pilot passes.
- A binding re-opened after it reached a terminal state: when the tracker side defines it.
- Moving existing Linear work into a scope: a migration spec of its own, if wanted.
- Jira: ccrc has no Jira path. One added later reads the same scope reader.

---

*Written by Claude for the operator. Diagrams are Mermaid text; the Copy Mermaid button on the Docs reader or the
spec viewer copies the source, which pastes into Lucid as editable shapes.*
