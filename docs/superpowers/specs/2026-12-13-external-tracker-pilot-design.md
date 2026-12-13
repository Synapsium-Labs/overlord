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
setup)". So the person review of briefs, the operator's dispatch tap and the keep/pause/replan decision are gone.
What they protected is kept only as automatic checks inside ccrc. The external tracker's side revised its record to
match, then cross-checked this spec the same day. Its answers are folded in: ccrc sends evidence, not status; ccrc's
follow-ups are proposals the tracker files; ccrc only reads the tracker's levels; the key describes its own grant;
and the first bind of an inbound item happens at admission.

## In short

- **What this is.** For a programme that opts in, the external tracker takes Linear's place. Inside ccrc it works
  the way the Linear integration works, with no more setup and no more taps. Work that does not opt in is unchanged.
- **Setup is two acts.** Paste one tracker key in Settings, and opt one programme in. No routing map, no Linear or
  Jira account, and no fallback (section 1).
- **Tracker → ccrc.** An eligible item in the programme's space reaches the programme's coordinator as mail, the way
  an inbound Linear issue reaches the Linear owner. The coordinator takes it into its plan or closes it.
- **ccrc → tracker.** ccrc sends typed evidence (dispatch, run, review, PR) on the events where it would move a
  Linear issue, and the tracker applies the status change through its own gates. A ticket the coordinator adds itself
  goes to the tracker as a proposal, which the tracker files. The plan itself stays in ccrc.
- **No person in ccrc's loop.** The coordinator writes its own briefs and dispatches through the ordinary dispatch
  route. ccrc never starts a run just because it read an eligible item.
- **Automatic safety.** Ordinary dispatch makes one machine check at the tracker, the dispatch admission, and checks
  the revision once more before it queues the run. An edit after dispatch is mail to the coordinator. Every call that
  changes anything is journalled first and recovered by its receipt, so nothing is filed or started twice.
- **Two honest differences from Linear.** A scoped dispatch waits while the tracker is down, and a follow-up becomes
  an item only through the tracker's filing approval. Neither adds an act in ccrc (section 1).
- **What you check.** Section 1's table, the decisions in section 14, and five questions in "Waiting on you".

## 1. Same as Linear, or less

This section lists every operator act and setup step Linear needs today, and what the tracker needs for each. The
tracker adds no row. Where it needs less, the right column says how. One row may differ, and it says so.

| Act or setup step | Linear today (sourced) | The tracker, for an opted-in programme |
|---|---|---|
| Credential | Paste one key per Linear workspace, Settings → Linear, account gate with step-up (central key §10.1) | Same: paste one key, Settings → External tracker, same gate and step-up. ccrc compares the key's own description of its grant |
| Link work to the service | Per project: a team key and its workspace; often linked by the team-link pass or one tap on a candidate (hierarchy §3.1) | One opt-in per programme, naming the space and its initiative. Less: no candidates, no per-item routing map |
| Owner of inbound work | A Linear owner per project: a default rule, a picker, and a "Name a Linear owner" item when none is live (hierarchy §7.5, §11.3) | Less: none. The programme's coordinator is the owner by definition. No setting, no item |
| Initiatives on or off | A per-project toggle, and an "Initiatives off" item (hierarchy §9, §11.1) | Less: none. The space's initiative is the tracker's |
| Owning project of a shared team key | A per-project choice (hierarchy §11.1) | Less: none. A scope is one programme |
| Migration of existing work | The pilot team's map approval and report; then a switch for the other teams; Put back (automation §3.1) | Less: none. The pilot covers new work only |
| Automatic tickets for run-less PRs | A global default and a per-project override (automation §2.1) | Same: the scope reads the same setting. Such a ticket goes as a proposal |
| Declare the plan | The coordinator, with `ccrc-api plan`; the sync mirrors it to Linear. No person | Same verbs. No person. Less: the plan stays in ccrc, and nothing is written to the tracker's levels |
| A follow-up the coordinator adds | The sync files the issue. No person (hierarchy §5) | ccrc sends a proposal by itself; the tracker's filing approval creates the item. **May differ:** if that approval is a person's act in the tracker, this is the one row that is not the same. It never gates a dispatch |
| Write a brief and dispatch | The coordinator, through `POST /api/runs/:id/dispatch`. No person | Same route. No person |
| Per-ticket or per-dispatch act | None. Dispatch waits at most one sync pass for the issue (hierarchy §5.6) | Same: none. Dispatch makes one automatic admission call instead (section 7.2) |
| An item filed by someone else | Mailed to the Linear owner, which triages (hierarchy §7.5) | Same: mailed to the programme's coordinator, which takes or closes it |
| An edit to managed work | Put back as drift; three restores in seven days raise a `decide` item (hierarchy §7.2–§7.4) | Less: no drift pass and no item. A material edit is mail to the coordinator |
| A request that changes scope | The owner raises a `decide` item for the operator (hierarchy §7.5) | Same: the coordinator raises the same item |
| Status moves | ccrc sets them on its events (hierarchy §5.3) | Same events. ccrc sends evidence on each, and the tracker, not ccrc, applies the move through its own gates |

*Footing: the Linear column is sourced from the four specs named in Related. The plan sync, the drift pass and the
inbound lane are shipped (`server/src/linear/planSync.ts#PlanSync`, `server/src/linear/inboundLane.ts#InboundLane`).
The filing approval's nature is unconfirmed (to confirm with the tracker side).*

Two behaviours differ from Linear without adding an act in ccrc. A scoped dispatch is refused while the tracker is
down, where Linear never stalls dispatch (section 7.2). A dropped ticket or abandoned run is not canceled in the
tracker by ccrc. ccrc sends the run's evidence, and the tracker decides.

## 2. What the pilot changes

This section says what moves from Linear to the tracker for the scope, and the contract with the tracker's side.

| Linear today | For the scope |
|---|---|
| `PlanSync` writes initiatives, projects, milestones and issues, and sets status | `PlanSync` skips the scope. The plan stays in ccrc. An outbound lane sends proposals and evidence only |
| `InboundLane` mails the Linear owner about an unbound issue | The pickup pass mails the programme's coordinator about an unbound eligible item |
| Dispatch waits at most one sync pass for the ticket's issue | Dispatch makes one bounded admission call at the tracker |
| Sessions file and change issues with `ccrc-api linear …` | Those verbs refuse the scope's work with `tracker-owned` |
| The plan's ids live in `linear_bindings` | The tracker's ids live in `tracker_bindings` (section 5) |
| ccrc has no Jira path (measured 2026-12-13: no match for "jira" in `server/src`, `shared` or `ccd`) | Nothing to skip. A Jira path added later reads the same scope reader |

The contract, as both sides now state it:

1. The tracker holds the one canonical item and its levels. ccrc holds the plan, the briefs, the runs and the
   reviews.
2. ccrc starts every call. The tracker has no door into ccrc.
3. One configured opt-in selects the scope. There is no per-item routing step.
4. ccrc's calls are five kinds and no more: scoped work read, dispatch admission, proposal, evidence and receipt read.
   No generic write, no status write, no write to a level.
5. One stable work binding per tracker item. For an inbound item the tracker records it only at a successful
   admission. For a ccrc follow-up it correlates through filing approval (section 5.3).
6. A material change makes a new revision. Anything that acts on current work is checked against the current
   revision. Evidence on an older revision is history only (section 5.4).
7. Every admission, proposal and evidence call is idempotent and reconcilable through an `OperationReceipt`. Reads
   need no receipt (section 9).
8. No Linear or Jira traffic for the scope, ever, and no fallback to them (section 4).

## 3. Where it sits

This section places the adapter in ccrc's rings and names the one writer of each new fact.

```mermaid
flowchart LR
  TR["The external tracker"]
  subgraph L4["L4 delivery"]
    OUT["Outbound lane<br/>proposals and evidence"]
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
    PORT["TrackerPort<br/>five call kinds"]
  end
  subgraph L3["L3 adapters"]
    HTTP["Tracker HTTP adapter"]
    KEY["Key slot"]
    STORE["TrackerStore<br/>one writer of tracker tables"]
  end
  DB[("coord.db")]
  OUT --> SCOPE
  OUT --> RCPT
  OUT --> PORT
  PICK --> BIND
  PICK --> PORT
  DISP --> ADM
  DISP --> PORT
  SET --> STORE
  OUT --> STORE
  PICK --> STORE
  DISP --> STORE
  PORT --> HTTP
  HTTP --> KEY
  HTTP --> TR
  STORE --> DB
```

*Figure 1. The adapter's parts by ring. Delivery calls the port and the store. Policy decides. Only the store writes
the new tables, and only the HTTP adapter talks to the tracker, with five call kinds.*

- **Context.** Work pickup and tickets, inside Workspace & PR Lifecycle (C4), beside `server/src/linear/**`. The
  dispatch step is a Coordination step that reads the store, never the network, under the lock.
- **Files (proposed).** `server/src/tracker/policy.ts` (L1), `port.ts` (L2), `http.ts`, `key.ts`, `store.ts` (L3),
  `pickup.ts`, `outbound.ts`, `routes.ts` (L4), and `shared/tracker.ts` (L0 vocabulary).
- **The outbound lane is fed by the same events.** The run and plan events that make `PlanSync` move a Linear issue
  are the outbound lane's triggers for the scope. **Legitimately different** from `PlanSync`: it writes no hierarchy
  and no status, only proposals and typed evidence, to another service with another credential, which is a security
  boundary. *Footing: judgement.*
- **One writer.** `TrackerStore` writes the four new tables and nothing else does. A census test fails on a second
  writer. It is synchronous like `CoordStore`.
- **Reused, not copied.** The key slot helpers (`readValueFile`, `writeValueFileAtomic`), the account gate with
  step-up, the untrusted-text helpers (`stripLine`, `stripMultiline`, `cleanName`, the `untrusted` fence), the egress
  redactor with a new `tracker-egress` profile, the journal's outcome words, and `callLinear`'s deadline helper,
  extracted.

## 4. The opt-in, and no Linear traffic for the scope

This section says how a programme opts in, and how the scope never touches Linear while everything else stays as it
is today.

### 4.1 The opt-in

- **The unit is one programme in one project** (Q1). A `tracker_scope` row names the project, the programme slug, the
  space and its initiative. No row means today's behaviour.
- **Who sets it.** The operator, at Settings → External tracker, through a session-gated door. No session can set it.
- **It matches the key.** The space and initiative must equal the scope identity the key describes (section 10), or
  the door refuses with `tracker-key-refused`.
- **It comes first.** The operator names the programme before its first plan write. The door refuses with
  `scope-not-new` a programme that already has a plan, a run or a Linear binding. So the scope never has Linear
  objects to leave behind.
- **Turning it off** is refused with `scope-has-live-bindings` while any binding is not terminal. The coordinator
  resolves them first, by ending runs and dropping tickets. Nothing moves to Linear when the scope is turned off.

### 4.2 The tracker lane pauses; it never falls back

The tracker lane (the pickup pass, the outbound lane and the admission call) pauses by itself when the tracker is
unreachable, the key is missing or unreadable, or the key's grant cannot be verified or is broader than expected.
The opt-in stays recorded. Bindings stay as they are, scoped dispatch is refused with the reason, and the console
shows it. When the cause clears, the lane resumes from its receipts.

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
5. **No idle work.** With no scope row, the pickup pass, the outbound lane and the admission step return before
   reading the key. A test asserts the HTTP adapter is never called.

## 5. Bindings and revisions

This section defines the levels, the identities, the tables and a binding's states. The tracker owns the item and its
levels. ccrc owns everything it does with them.

### 5.1 The plan and the tracker's levels

For the pilot ccrc only reads the tracker's levels. It never creates, renames or drops them, and never overwrites a
tracker-owned title or scope.

| ccrc | Linear | The external tracker (read only) |
|---|---|---|
| Programme | Initiative | The scope: one space and its initiative |
| Epic | Project | A group with one anchor, ordered by the initiative. Not a work card |
| Checkpoint | Project milestone | A milestone: a "true when" condition and a target date, with no state of its own |
| Ticket | Issue | The canonical item |

**What the coordinator's `plan` verbs do for an opted-in programme.** `plan put`, `plan ticket add`,
`plan ticket move`, `plan epic drop` and `plan met` change ccrc's local plan only. Nothing is written to the tracker.
The pickup pass shows the coordinator the tracker's groups and milestones, so its plan can follow them. A milestone is
met when the tracker says its condition is true. `plan met` records the coordinator's own view locally. The one
outbound effect of the plan is a proposal, when the coordinator adds a ticket that has no item (section 6).

### 5.2 Identities, records and tables

| Name | Minted by | Meaning |
|---|---|---|
| `trackerItemId` | the tracker | The one canonical item |
| `workRevision` | the tracker | A monotonic number for the item's material content |
| `workBindingId` | ccrc | One binding per item for its whole life. Reserved locally before any call names it |
| `dispatchAttemptId` | ccrc | One dispatch attempt of one run. Reserved locally before the admission call |
| Proposal source id | ccrc | `proposal:<workBindingId>`, stable, so ccrc can recover the same draft |
| `TrackerWorkItem` | the tracker | A read: scope, `trackerItemId`, `workRevision`, eligibility, and a bounded brief input. Not a selection and not a mutation |
| `DispatchAdmission` | ccrc asks, the tracker answers | The automatic check inside ordinary dispatch: scope, `trackerItemId`, `workBindingId`, `expectedRevision` (the brief's revision), `dispatchAttemptId`, operation id |
| `OperationReceipt` | both | One admission, proposal or evidence call and its outcome: scope, kind, operation id, a payload digest the receiver verifies, the identity and revision it applies to, outcome |

One migration entry, the next free one (the plan re-measures it with
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`), adds four tables:

| Table | Key columns | Notes |
|---|---|---|
| `tracker_scope` | `project`, `programme` (primary key), `space`, `initiative`, `contractVersion`, `setBy`, `setAt` | The opt-in, as the key described it |
| `tracker_bindings` | `id` (the `workBindingId`), `programme`, `planKey`, `itemId` (unique once known), `state`, `latestRevision`, `takenRevision`, `runRevision`, `recorded` | One row per item. A newer revision updates the row. `recorded` turns true when the tracker first records the binding |
| `tracker_revisions` | `bindingId`, `revision` (primary key together), `digest`, `briefInput`, `seenAt` | The bounded brief input per revision. Never updated |
| `tracker_receipts` | `operationId` (primary key), `scope`, `kind`, `payloadDigest`, `bindingId`, `revision`, `attemptId` (unique), `runId`, `outcome`, `result`, `sentAt`, `settledAt` | Every admission, proposal and evidence call, journalled before it is sent. `runId` records an admission's consumption |

### 5.3 The binding id is reserved first; the tracker records it at admission or filing

A binding gets its id in ccrc before any call names it. There is no acknowledgment round trip.

- **An item filed by someone else.** The pickup pass reserves the binding (`Inbound`) at first sight, locally, with
  no call. The coordinator's `plan take` moves it to `Planned`, still locally. ccrc has no authority to update plans
  or write status in the tracker. The tracker first records the binding only at a successful dispatch admission, in
  the same commit as that admission's receipt.
- **A ticket the coordinator adds.** ccrc reserves the binding (`Proposed`) and sends one proposal: a scoped draft
  with the stable source id. The tracker's existing filing approval alone creates the canonical item. When the pickup
  pass reads the item carrying that source id, ccrc attaches it and the binding moves to `Planned`. A plan
  declaration is never filing authority, and there is no create or upsert from ccrc.
- **The crash between the tracker's commit and ccrc's settle.** The tracker has recorded the result, and ccrc's
  receipt is still pending. On restart ccrc reads the receipt by the same operation id before it sends anything.
  Found: it settles the same binding. Absent: it resends the same operation with the same id and payload. Unavailable:
  it waits. No path mints a second binding id or a second draft, and no path retries under a fresh id.
- **A later revision is not a new handoff.** It updates the same binding's `latestRevision`.

### 5.4 Current work is checked against the current revision

- Every command that acts on current work is checked strictly against the binding's `latestRevision`: taking the item
  (`plan take`), moving or re-pointing its ticket (`plan ticket move`), and dispatch (section 7.2). A command naming an
  older revision is refused with `tracker-revision-stale`, with the current revision in the answer.
- Evidence is sent on the revision its run was dispatched at (`runRevision`). Scope and revision checks still apply.
  If that revision is older than the current one, the tracker records the evidence as history only. It never advances
  current work, and ccrc never offers it as proof for a later revision. Evidence naming a revision ccrc never saw for
  that binding is refused locally.

### 5.5 A binding's states

```mermaid
stateDiagram-v2
  [*] --> Inbound: eligible item read, id reserved
  [*] --> Proposed: coordinator adds a ticket, draft sent
  Inbound --> Planned: coordinator takes it into the plan
  Inbound --> Closed: coordinator closes it with a reason
  Proposed --> Planned: filing approval made the item, ccrc attached it
  Planned --> Revised: newer revision seen
  Revised --> Planned: coordinator takes the newer revision
  Planned --> Running: admitted, checked again and queued
  Running --> Done: run merged
  Running --> Planned: run abandoned
  Planned --> Dropped: plan drops the ticket
  Revised --> Dropped: plan drops the ticket
  Proposed --> Dropped: plan drops the ticket
  Done --> [*]
  Dropped --> [*]
  Closed --> [*]
```

*Figure 2. A work binding's states, all kept in ccrc. Only `Planned` goes through admission. `Inbound` and `Revised`
block it by themselves, with no person's act. A newer revision while `Running` keeps the state and mails the
coordinator.*

- `bindingStep(state, event)` in `policy.ts` decides every move. A table test lists every pair.
- **A `Proposed` ticket never waits on filing approval.** The coordinator may dispatch it as ordinary local work,
  with no admission and no evidence, because there is no tracker item to be stale against. The item's first admitted
  run, after it is attached, is its first tracked one.
- **Dropped and abandoned send no cancel.** An abandoned run sends its run evidence. A dropped ticket sends nothing.
  The item stays as the tracker holds it.
- An item closed, deleted or made ineligible in the tracker is mail to the coordinator. The coordinator drops the
  ticket or ends the run. ccrc does neither by itself.

## 6. ccrc → tracker: proposals and evidence

This section covers everything ccrc sends besides the admission. It is the outbound lane, driven by the same events
as Linear's sync. It sends nothing else.

- **Proposals.** When the coordinator adds a ticket with no item (including an automatic ticket for a run-less PR,
  where that setting is on), the lane sends one scoped draft with the stable source id. Title and body pass the
  `tracker-egress` redactor and the public-text check (hierarchy §6.1) first. A lost reply is recovered by the same
  source id.
- **Evidence.** Typed, on the bound revision, on the events where Linear's sync moves an issue (hierarchy §5.3):

  | Event | Evidence kind | What Linear's sync does on it |
  |---|---|---|
  | Run dispatched | `dispatch` | Moves the issue to started |
  | PR opened | `pr` (the link) | Adds the PR link |
  | Review closed | `review` (the note) | Adds the review note (automation §2.2) |
  | Run merged | `run` (merged) | Moves the issue to completed |
  | Run abandoned | `run` (abandoned) | Moves the issue to canceled |

  The tracker alone decides whether a transition is legal, through its own state and record gates. ccrc has no
  status setter, and no automatic cancel.
- **No hierarchy writes.** No level, title or scope is written. No drift pass watches the tracker.
- **A call that keeps failing** marks the binding failed and mails the coordinator, as the Linear sync does.

## 7. Tracker → ccrc: pickup, edits and dispatch

This section covers what the tracker sends back, and the one machine check at dispatch.

### 7.1 The pickup pass

An L4 timer, every 60 s by default, runs only while a scope row exists and the lane is not paused. It reads the
scope's `TrackerWorkItem` records, its groups and milestones, and the items that carry a ccrc proposal's source id. A
read changes nothing at the tracker and needs no receipt. `unavailable` (the read failed) is never folded into
`ineligible` (the tracker says the item is not ready for work).

- **A new eligible item** gets a binding reserved as `Inbound`, and the programme's coordinator gets one mail. The
  coordinator reads the brief input inside the `untrusted` fence and decides by its own goals, as with an inbound
  Linear issue: take it into the plan with `plan take`, close it with a reason, or raise a `decide` item for the
  operator when it would change the programme's scope. Reading an eligible item never starts a run.
- **An approved proposal** is attached to its `Proposed` binding by the source id, and the coordinator gets one mail.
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

The coordinator dispatches scoped work through `POST /api/runs/:id/dispatch`, as it does any work. For a run whose
ticket has a bound item, the route makes one `DispatchAdmission` call, and `decideDispatch`
(`server/src/coord/dispatchDecide.ts#decideDispatch`) gains one step, `tracker-admitted`, after `admit`. It is not a
second route and not a person's act.

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant D as Dispatch route (L4)
  participant S as TrackerStore
  participant T as The external tracker
  participant P as decideDispatch (L1)
  participant F as Fleet
  C->>D: dispatch the run
  D->>S: reserve attempt a-1 and a pending admission receipt at revision r
  alt ccrc already saw a revision newer than r
    D-->>C: refuse tracker-revision-stale, no call made
  else
    D->>T: DispatchAdmission for a-1 at revision r, outside the lock
    T->>T: check eligibility and revision, ordered against its edits
    T-->>D: admitted, binding recorded with the receipt
    D->>S: settle the receipt
    D->>P: decide under the lock, revision checked again
    P-->>D: dispatch
    D->>F: queue the brief and open the run
    D->>S: verdict for a-1 consumed by this run, same transaction
  end
  Note over S,T: the outbound lane then sends dispatch evidence
```

*Figure 3. The automatic admission at dispatch. No person acts. The call happens before the lock, as Linear's bounded
wait does. The final decision reads only the store, checks the revision again, and consumes the verdict in the same
transaction that queues the run.*

**What admission proves, and what it does not.** The tracker orders its check against its own edits. It is the
tracker-side ordering point, not proof that the two systems committed at the same moment. So there are two edit
windows, and they are handled differently:

- an edit after the tracker's check that ccrc sees **before** it queues the run stops the launch: the final check
  under the lock compares the attempt's `expectedRevision` with `latestRevision`;
- an edit ccrc sees only **after** the run is queued is an edit after dispatch: mail to the coordinator, never a
  silent rewrite or restart.

What a verdict becomes:

| Case | The attempt's verdict | Dispatch |
|---|---|---|
| ccrc already knows a newer revision | No call made | Refused `tracker-revision-stale` |
| The tracker answers `admitted`, nothing newer seen, all local checks pass | Consumed once, with the queueing, by that `runId` | The run opens |
| The tracker answers `admitted`, then ccrc sees a newer revision before queueing | Retired, unused | Refused `tracker-revision-stale`. No launch |
| The tracker answers `admitted`, then a definitive local refusal (a full cap, a paused coordination) | Retired, unused. Never a permit for a later dispatch | Refused with the local reason. The next dispatch reserves a new attempt |
| The tracker answers `stale` or `ineligible` | Settled refused | Refused with that word |
| No answer, or an unreadable one | Pending, uncertain | Refused `tracker-admission-pending`. The next dispatch first reconciles this exact attempt by its original receipt |
| The tracker is unavailable or the lane is paused | Pending, or not sent | Refused `tracker-admission-pending`. Fail closed |

- **Consumption is exactly once.** The verdict is consumed in the transaction that queues the run, so a recovered
  reply can never start two runs, and an attempt's result is never reused for a different attempt.
- **Recovery resumes the exact uncertain attempt.** It reads the original receipt first (section 9). Only a proven
  absence resends, with the same id.
- **Tracker unavailable.** Scoped dispatch fails closed until the tracker answers. The coordinator dispatches again
  later. Unscoped work, and `Proposed` tickets with no item, are never affected.

## 8. Failure handling

This section is the port's failure contract. The adapter keeps every distinction it receives.

| Word | What happened | ccrc does |
|---|---|---|
| `ok` / `admitted` | The tracker recorded the operation | Settle the receipt. Move the binding, or hold the verdict for the final check |
| `refused` | The tracker said no, with a reason | Settle as refused. Mail the coordinator. Never resend the same payload |
| `stale` | A newer revision exists | Settle as refused. Record the revision. Refuse `tracker-revision-stale` |
| `ineligible` | The item is not ready for work | Settle as refused. Refuse dispatch. Mail the coordinator |
| `conflict` | The tracker holds this id with another digest | Settle as conflict. Never resend. Mail the coordinator |
| `not-found` | The item no longer exists | Settle as refused. Mail the coordinator |
| `unavailable` | Connection refused, 5xx, rate limited | Receipt stays pending. Retry with the same id and backoff. Scoped dispatch fails closed |
| `timeout-unknown` | The deadline passed after sending | Receipt stays pending. Reconcile by the original receipt, never a fresh id |
| `malformed` | The answer broke the contract | Treat as unknown. Log one line |
| `key-missing` | No key, or unreadable | Send nothing. Pause the lane |
| `key-refused` | The grant cannot be verified, or is broader than expected | Send nothing. Pause the lane |
| `verdict-retired` | An admitted verdict met a newer revision or a definitive local refusal before queueing | Never consume it. The next dispatch reserves a new attempt |

Defaults: 8 s per call, the pickup and reconcile pass every 60 s, backoff as the Linear sync's. These are defaults
the plan may tune, not settings.

## 9. Idempotency and receipts

This section states the rules every admission, proposal and evidence call obeys. Each leaves an `OperationReceipt`,
on ccrc's side in `tracker_receipts` and on the tracker's side. Pickup reads leave none.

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
| No answer, or an unreadable one | `unknown` | Keep pending. Read the original receipt before any new operation on the binding |
| The tracker has no such operation | `absent` | Only now resend, with the same id and payload |
| The receipt read itself fails | `unavailable` | Distinct from `absent`. Send nothing. Read again later |

Operation ids: `propose:<bindingId>`, `admit:<bindingId>:<attemptId>` and
`evidence:<bindingId>:<runId>:<kind>:<seq>`. `receiptVerdict` in `policy.ts` decides every row.

```mermaid
sequenceDiagram
  participant S as ccrc server
  participant J as tracker_receipts
  participant T as The external tracker
  S->>J: attempt a-1, receipt admit-b-1-a-1 pending
  S->>T: DispatchAdmission admit-b-1-a-1 for binding b-1 at revision r
  T->>T: records the binding with the result and the receipt
  T--xS: reply lost, or ccrc crashes before settling
  Note over S,J: receipt stays pending, attempt a-1 is not consumed
  S->>T: read receipt admit-b-1-a-1
  alt the tracker has it
    T-->>S: admitted, binding b-1
    S->>J: settle, then the final check, then consume a-1 at most once
  else the tracker answers absent
    T-->>S: no such operation
    S->>T: the same operation, same id and payload
  else the tracker is unavailable
    T--xS: no answer
    Note over S,J: unavailable is not absent, read again later
  end
```

*Figure 4. Recovering the crash between the tracker's commit and ccrc's settle. ccrc reads the original receipt
before it resends, resends only on a proven absence with the same id, and still runs the final revision check before
it consumes the verdict. No path makes a second binding or starts a second run.*

## 10. Security

This section covers the credential, the text the tracker sends, and what ccrc may do there.

- **The credential.** One protected, revocable key, in its own slot under `~/.ccrc/tracker/`, mode 0600 in a 0700
  directory, read per call. It is set only at Settings → External tracker, behind the account gate with step-up, and
  never shown back. `~/.ccrc/tracker/**` joins `ACCOUNT_DENY_RULES` in `shared/api.ts`, and the session hook's
  account arm refuses its read forms. No session verb reads it.
- **The key describes itself, and ccrc compares exactly.** An authenticated self-description returns the bound scope
  identity (space and initiative), the adapter contract version, and the effective allowed operations. At opt-in ccrc
  requires all three to match exactly: the scope it is opting in, the contract version it speaks, and the allowed set
  of scoped work read, dispatch admission, proposal, evidence and receipt read. No generic write and no status grant.
  A key whose description cannot be read is refused (`key-grant-unverified`), and so is one with any broader
  operation (`key-over-privileged`).
- **Checked again.** The tracker re-checks scope and operation at every endpoint. ccrc reads the self-description
  again on every pickup pass and on any refusal that names the grant, and pauses the scope on a mismatch (section
  4.2). Setup is still one key and one opt-in.
- **Untrusted input.** All tracker text is untrusted. The brief input is bounded by the tracker and capped again at
  `MAIL_BODY_MAX_BYTES`, titles pass `cleanName` and `stripLine`, the console renders text only, and a coordinator
  reads tracker text only inside the `untrusted` fence. A worker gets the brief the coordinator wrote. A tracker error
  message is never put into a refusal code or a log line unstripped.
- **Public projects.** For a project the linking policy reads as public, tracker text never reaches a branch name, a
  commit or a PR body. The workspace takes the binding id, not the title.
- **Egress.** Every proposal and evidence text passes the `tracker-egress` redactor profile. The journalled body is
  the body sent.

## 11. What it replaces for opted-in work

This section lists every Linear path the scope skips. Each skip reads `trackerScopeOf`, and each ships with a test
that goes red if the skip is removed.

| Linear path today | For the scope |
|---|---|
| `ccrc-api linear create`, `update`, `comment` on the scope's work | Refused with `tracker-owned` |
| `PlanSync` (hierarchy writes and status) | Skipped. The plan stays in ccrc. The outbound lane sends proposals and evidence |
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
| W1 | L0 vocabulary, L1 deciders, the migration, `TrackerStore`, `TrackerPort` with five call kinds, a fake tracker | Table tests for every state, verdict and receipt case; the one-writer census |
| W2 | `trackerScopeOf` and every Linear skip of section 11, shipped with the opt-in door refusing | Opt-out pins green; `tracker-owned`; the rollback order of section 4.2 |
| W3 | The key slot, the self-description check, the opt-in door, the deny rule | Unverifiable and over-privileged keys refused; slot unreadable by a session |
| W4 | The pickup pass, `plan take` on tracker items, revision mail, the admission call and `tracker-admitted` | Stale and ineligible refused; retired verdicts never consumed; one run per attempt |
| W5 | The outbound lane: proposals, attachment by source id, evidence | One draft per ticket; old-revision evidence is history; no status or level write |
| W6 | Skills and console, then the pilot | Section 13's list, with Linear and Jira credentials absent |

The coordinator skill's text is pinned verbatim by its test. W6 changes the pin in the same commit, as an intended
behaviour change.

## 13. Testing and proof

The acceptance list, each against the fake tracker in CI, and once against the real tracker in the pilot.

| Acceptance | Test |
|---|---|
| The loop runs with Linear and Jira credentials absent | End to end: opt-in, item read, take, dispatch, run, evidence. No Linear call |
| No person acts in ccrc | The end-to-end test raises no operator item and calls no session-gated door after setup |
| No Linear traffic for the scope | A paused lane, a missing key and an unreadable scope row each leave the Linear adapter uncalled |
| Five call kinds only | The fake tracker refuses and the test fails on any status, level, create or generic write call |
| Reading never starts work | An eligible item read yields one mail and an `Inbound` binding, and no run and no operator item |
| Unavailable is not ineligible | A failed read changes no binding; an `ineligible` answer refuses dispatch with its own word |
| First bind at admission | An inbound item is not recorded at the tracker by pickup or `plan take`, only by the first admission |
| A proposal is recovered, not duplicated | Lose the proposal's reply. Restart. Assert one draft, recovered by its source id |
| A crash between commit and settle resolves | Kill after the tracker records, before ccrc settles. Restart. Assert one binding, settled by receipt |
| One run per attempt | Replay a recovered admission twice. Assert one run, and the verdict consumed once |
| A retired verdict is never a permit | Admit, refuse locally for a full cap, free the cap, dispatch again. Assert a new attempt is reserved |
| A newer revision before queueing stops launch | Admit at r, record r+1, then decide. Assert `tracker-revision-stale` and no run |
| Commands on current work are strict | `plan take` and `plan ticket move` at an older revision are refused |
| Older-revision evidence is history only | Evidence at the run's older revision is labelled history; at an unseen revision it is refused |
| An edit after dispatch is mail | Record a new revision while `Running`. Assert one mail and no change to the run or brief |
| The key fails closed | Unverifiable and over-privileged descriptions refuse the key; a changed description pauses the scope |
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
| 4 | Stale-revision safety | A person's admission; a machine admission | `DispatchAdmission` inside ordinary dispatch, plus a final revision check that consumes the verdict once, with the queueing | Agreed |
| 5 | Tracker down at dispatch | Fail closed; use the newest seen | Fail closed, and recover the exact uncertain attempt (the tracker side's requirement) | Agreed |
| 6 | Opt-in unit | Project; programme | Programme, so one project can pilot without moving its other work (Q1) | Proposed |
| 7 | Inbound owner | A setting; the programme's coordinator | The programme's coordinator: no setting, no item | Proposed |
| 8 | Drift | Put back as Linear does; mail | No drift pass. A material edit is mail | Proposed |
| 9 | Status | ccrc sets it; ccrc sends evidence | Typed evidence on Linear's events. The tracker applies transitions through its own gates. No automatic cancel | Agreed |
| 10 | Binding id | Tracker mints; ccrc reserves | ccrc reserves it locally; the tracker records it at the first admission, or through filing approval | Agreed |
| 11 | Key grant | Warn; refuse | Compare the key's self-description exactly at opt-in; refuse or pause on unverifiable or broader | Agreed |
| 12 | Where it lives | `PlanSync` target; its own outbound lane | Its own lane, fed by the same events: it writes no hierarchy and no status (section 3) | Proposed |
| 13 | Follow-ups | ccrc files items; ccrc proposes | A scoped draft with a stable source id; the tracker's filing approval creates the item | Agreed |
| 14 | Inbound record | A handoff a person selects; a work-item read | `TrackerWorkItem`, a read with no receipt | Agreed |
| 15 | Levels | ccrc mirrors its plan; ccrc reads the tracker's | Read only for the pilot. The plan stays in ccrc | Agreed |

Decisions 1, 2 and 3 follow the operator's steer of 2026-12-13. Decisions 4, 5, 9, 10, 11, 13, 14 and 15 are the
tracker side's record and cross-check of the same day.

## Words used here

- **Scope:** a programme opted in to the tracker: one space and its initiative.
- **Binding:** ccrc's record that one tracker item is one piece of the programme's work. Its id is the `workBindingId`.
- **Revision:** the tracker's number for an item's material content (`workRevision`).
- **Work item (`TrackerWorkItem`):** the tracker's read of an item in the scope: its revision, its eligibility and a
  bounded brief input.
- **Admission (`DispatchAdmission`):** the automatic check ordinary dispatch makes at the tracker for one attempt.
- **Attempt:** one dispatch try of one run, named by its `dispatchAttemptId`. Its verdict is consumed once, with the
  queueing, or retired.
- **Proposal:** a scoped draft ccrc sends for a ticket with no item. Only the tracker's filing approval makes an item
  of it.
- **Evidence:** typed facts ccrc sends on the bound revision: dispatch, run, review and PR.
- **Receipt (`OperationReceipt`):** the record of one admission, proposal or evidence call, on both sides.
- **Taken revision:** the revision the coordinator last took with `plan take`. A brief is written for it.

## Where things stand

### Agreed

- The operator's steer (2026-12-13): no per-dispatch tap and no brief approval. The tracker works as Linear does
  inside ccrc, with no more setup. Both directions ship in the first release.
- The tracker side's record and cross-check (2026-12-13): `TrackerWorkItem` as a read; `DispatchAdmission` as a
  machine check inside ordinary dispatch, failing closed when the tracker is down; exact receipts; the stable binding,
  first recorded at admission; evidence, not status; follow-ups as proposals; read-only levels; a key that describes
  its own grant and is compared exactly; setup of one credential and one opt-in, with no routing map and no fallback.

### Waiting on you

1. **Opt-in unit.** Programme or whole project? *Recommended: one programme. For the pilot, pick a project with no
   Linear team key, so even a rollback past this feature sends nothing to Linear (section 4.2).*
2. **Filing approval.** If the tracker's filing approval for a follow-up is a person's act in the tracker, accept
   that one difference from Linear for the pilot? *Recommended: yes. It adds no act in ccrc and never gates a
   dispatch.*
3. **Existing Linear work.** Refuse opting in a programme with a plan, runs or Linear bindings? *Recommended: yes.*
4. **Turning the scope off.** Refuse while bindings are live? *Recommended: yes. The coordinator resolves them first.*
5. **Tracker text in a public project.** *Recommended: never in branch names, commits or PR bodies.*

**Still to confirm with the tracker side:**

- Whether the filing approval for a ccrc proposal is a person's act in the tracker.
- That the proposal's stable source id may be `proposal:<workBindingId>`.
- Whether ccrc may withdraw its own pending draft when the coordinator drops the ticket. Until then, a drop sends
  nothing.

### Later

- ccrc writing to the tracker's levels: only if the pilot shows a need.
- More than one programme, space or tracker workspace: after the pilot passes.
- A binding re-opened after it reached a terminal state: when the tracker side defines it.
- Moving existing Linear work into a scope: a migration spec of its own, if wanted.
- Jira: ccrc has no Jira path. One added later reads the same scope reader.

---

*Written by Claude for the operator. Diagrams are Mermaid text; the Copy Mermaid button on the Docs reader or the
spec viewer copies the source, which pastes into Lucid as editable shapes.*
