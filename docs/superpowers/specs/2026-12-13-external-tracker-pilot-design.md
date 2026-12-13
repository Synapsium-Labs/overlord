# The external tracker pilot: one opted-in programme tracked outside Linear

**Spec** · 2026-12-13 · Status: Draft, for the operator's approval · Owner: the operator · Linear: none (this spec
decides a scope that leaves Linear) · Related:
[Linear hierarchy](2026-11-10-linear-hierarchy-design.md),
[Linear automation](2026-11-30-linear-automation-design.md),
[Linear central key](2026-10-31-linear-central-key-design.md),
[Named workspaces and Linear tickets](2026-10-20-named-workspaces-and-linear-tickets-design.md),
[Architecture: DDD, Clean, SOLID](2026-08-10-architecture-ddd-clean-solid.md)

## In short

- **What this is.** For a programme that opts in, the external tracker takes Linear's place. Inside ccrc it works
  the way the Linear integration works, with no more setup and no more taps. Work that does not opt in is unchanged.
- **Setup is two acts.** Paste one tracker key in Settings, and opt one programme in. No routing map, no Linear or
  Jira account, and no fallback (section 1).
- **Tracker → ccrc.** An eligible item in the programme's space reaches the programme's coordinator as mail, the way
  an inbound Linear issue reaches the Linear owner. The coordinator takes it into its plan or closes it.
- **ccrc → tracker.** ccrc sends typed evidence (dispatch, run, review, PR) on the events where it would move a
  Linear issue, and the tracker applies the status change through its own gates. A ticket the coordinator adds itself
  goes to the tracker as a proposal. The plan itself stays in ccrc.
- **No person in ccrc's loop.** The coordinator writes its own briefs and dispatches through the ordinary dispatch
  route. ccrc never starts a run just because it read an item.
- **Automatic safety.** Ordinary dispatch runs its local checks, then makes one machine check at the tracker, the
  dispatch admission, and checks the revision once more in the transaction that marks the run dispatched. An edit
  after dispatch is mail to the coordinator. Every call that changes anything is journalled first and recovered by
  its receipt, so nothing is filed or started twice.
- **Three honest differences from Linear, none of them an act in ccrc.** A scoped dispatch waits while the tracker is
  down. An item must be ready for work under the tracker's own workflow. And a follow-up becomes an item only when a
  person in the tracker approves its exact draft (section 1).
- **What you check.** Section 1's table, the decisions in section 14, and five questions in "Waiting on you".

**This revision (2026-12-13).** It follows the operator's steer: "OPERATOR SHOULD NOT TAP EVERY DISPATCH AND APPROVE
EVERY BRIEF. IT SHOULD WORK IDENTICAL TO A LINEAR INTEGRATION AND NOT BE ANY MORE COMPLEX (less complex ideally,
less setup)". So the person review of briefs, the operator's dispatch tap and the keep/pause/replan decision are
gone, and what they protected is kept only as automatic checks inside ccrc. The external tracker's side then revised
its record, cross-checked the spec, and answered its two open questions (filing approval and eligibility). A held-out
review of the first rewrite is folded in too.

## 1. Same as Linear, or less

This section lists every operator act and setup step Linear needs today, and what the tracker needs for each. The
tracker adds no act in ccrc. Where it needs less, the right column says how. Three rows differ, and each says so.

| Act or setup step | Linear today (sourced) | The tracker, for an opted-in programme |
|---|---|---|
| Credential | Create a key in Linear, then paste it in Settings → Linear, account gate with step-up (central key §10.1) | Same: one key, pasted in Settings → External tracker, same gate and step-up. Saving it only stores it. If the tracker needs the key minted with a scope grant, that is one step at the tracker, comparable to creating the Linear key |
| Link work to the service | Per project: a team key and its workspace; often linked by the team-link pass or one tap on a candidate (hierarchy §3.1) | One opt-in per programme, naming the space and its initiative. ccrc checks the key's grant here. Less: no candidates, no per-item routing map |
| Owner of inbound work | A Linear owner per project: a default rule, a picker, and a "Name a Linear owner" item when none is live (hierarchy §7.5, §11.3) | Less: none. The programme's coordinator is the owner by definition. No setting, no item |
| Initiatives on or off | A per-project toggle, and an "Initiatives off" item (hierarchy §9, §11.1) | Less: none. The space's initiative is the tracker's |
| Owning project of a shared team key | A per-project choice (hierarchy §11.1) | Less: none. A scope is one programme |
| Migration of existing work | The pilot team's map approval and report; then a switch for the other teams; Put back (automation §3.1) | Less: none. The pilot covers new work only |
| Automatic tickets for run-less PRs | A global default and a per-project override (automation §2.1) | Less: none in the pilot |
| Declare the plan | The coordinator, with `ccrc-api plan`; the sync mirrors it to Linear. No person | Same verbs. No person. Less: the plan stays in ccrc, and nothing is written to the tracker's levels |
| Work ready to start | Not read. The coordinator dispatches any planned ticket | **Differs:** the tracker decides eligibility from its own state, and admission re-checks it. No ccrc flag and no new tap, but the item's ordinary preparation in the tracker may involve a person, as all its work does (section 7.1) |
| A follow-up the coordinator adds | The sync files the issue. No person (hierarchy §5) | **Differs:** ccrc sends a proposal by itself, and a person in the tracker approves the exact draft before the item exists. One approval may cover a bounded set shown together. It is not a per-brief or per-dispatch approval, and it never gates a dispatch (section 6) |
| Write a brief and dispatch | The coordinator, through `POST /api/runs/:id/dispatch`. No person | Same route. No person |
| Per-ticket or per-dispatch act | None. Dispatch waits at most one sync pass for the issue (hierarchy §5.6) | Same: none. Dispatch makes one automatic admission call instead (section 7.2) |
| The service is down at dispatch | Dispatch goes on; the sync catches up later | **Differs:** scoped dispatch is refused until the tracker answers. No person acts: the coordinator gets mail when the lane resumes or a pending receipt settles, and dispatches again |
| An item filed by someone else | Mailed to the Linear owner, which triages (hierarchy §7.5) | Same: mailed to the programme's coordinator, which takes or closes it |
| An edit to managed work | Put back as drift; three restores in seven days raise a `decide` item (hierarchy §7.2–§7.4) | Less: no drift pass and no item. A material edit is mail to the coordinator |
| A request that changes scope | The owner raises a `decide` item for the operator (hierarchy §7.5) | Same: the coordinator raises the same item |
| Status moves | ccrc sets them on its events (hierarchy §5.3) | Same events. ccrc sends evidence on each, and the tracker, not ccrc, applies the move through its own gates |

*Footing: the Linear column is sourced from the four specs named in Related. The plan sync, the drift pass and the
inbound lane are shipped (`server/src/linear/planSync.ts#PlanSync`, `server/src/linear/inboundLane.ts#InboundLane`).
The eligibility and filing rows are the tracker side's answers of 2026-12-13.*

One more behaviour differs without adding an act: a dropped ticket or abandoned run is not canceled in the tracker by
ccrc. ccrc sends the run's evidence, and the tracker decides.

## 2. What the pilot changes

This section says what moves from Linear to the tracker for the scope, and the contract with the tracker's side.

| Linear today | For the scope |
|---|---|
| `PlanSync` writes initiatives, projects, milestones and issues, and sets status | `PlanSync` skips the scope. The plan stays in ccrc. An outbound lane sends proposals and evidence only |
| `InboundLane` mails the Linear owner about an unbound issue | The pickup pass mails the programme's coordinator about an unbound eligible item |
| Dispatch waits at most one sync pass for the ticket's issue | Dispatch makes one bounded admission call at the tracker |
| Sessions use `ccrc-api linear …` | Every such verb, reads included, refuses a session whose hold names a scoped programme |
| The plan's ids live in `linear_bindings` | The tracker's ids live in `tracker_bindings` (section 5) |
| ccrc has no Jira path (measured 2026-12-13: no match for "jira" in `server/src`, `shared` or `ccd`) | Nothing to skip. A Jira path added later reads the same scope reader |

The contract, as both sides now state it:

1. The tracker holds the one canonical item and its levels. ccrc holds the plan, the briefs, the runs and the
   reviews.
2. ccrc starts every call. The tracker has no door into ccrc.
3. One configured opt-in selects the scope. There is no per-item routing step.
4. ccrc's calls are five kinds and no more: scoped work read, dispatch admission, proposal, evidence and receipt read.
   No generic write, no status write, no write to a level.
5. **Eligibility is the tracker's.** It is derived from the tracker's own state and never from a person's per-item
   act made for ccrc. Taking an item into ccrc's plan does not make it eligible. Admission re-checks eligibility with
   the revision (section 7.1).
6. One stable work binding per tracker item. For an inbound item the tracker records it only at a successful
   admission. For a ccrc follow-up it correlates through filing approval (section 5.3).
7. A material change makes a new revision. ccrc's own evidence and proposals are never material changes. Anything
   that acts on current work is checked against the current revision. Evidence on an older revision is history only
   (section 5.4).
8. Every admission, proposal and evidence call is idempotent and reconcilable through an `OperationReceipt`. Reads
   need no receipt (section 9).
9. No Linear or Jira traffic for the scope, ever, and no fallback to them (section 4).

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
    RCPT["receiptVerdict, attemptNext<br/>idempotency, resume or retire"]
    GRANT["grantVerdict<br/>the key's grant"]
    ADM["tracker-admitted step<br/>in decideDispatch"]
  end
  subgraph L2["L2 ports"]
    PORT["TrackerPort<br/>five call kinds"]
  end
  subgraph L3["L3 adapters"]
    RATE["TrackerRateService<br/>admission first"]
    HTTP["Tracker HTTP adapter"]
    KEY["Key slot"]
    STORE["TrackerStore<br/>one writer of tracker tables"]
  end
  DB[("coord.db")]
  OUT --> SCOPE
  OUT --> RCPT
  OUT --> PORT
  PICK --> BIND
  PICK --> GRANT
  PICK --> PORT
  DISP --> ADM
  DISP --> RCPT
  DISP --> PORT
  SET --> GRANT
  SET --> STORE
  OUT --> STORE
  PICK --> STORE
  DISP --> STORE
  PORT --> RATE
  RATE --> HTTP
  HTTP --> KEY
  HTTP --> TR
  STORE --> DB
```

*Figure 1. The adapter's parts by ring. Delivery calls the port and the store. Policy decides, the key's grant and
the resume-or-retire choice included. Only the store writes the new tables, and only the HTTP adapter talks to the
tracker, through one rate service, with five call kinds.*

- **Context.** Work pickup and tickets, inside Workspace & PR Lifecycle (C4), beside `server/src/linear/**`. The
  dispatch step is a Coordination step that reads the store, never the network.
- **Files (proposed).** `server/src/tracker/policy.ts` (L1), `port.ts` (L2), `http.ts`, `rate.ts`, `key.ts`,
  `store.ts` (L3), `pickup.ts`, `outbound.ts`, `routes.ts` (L4), and `shared/tracker.ts` (L0 vocabulary).
- **The outbound lane is fed by the same events.** The run and plan events that make `PlanSync` move a Linear issue
  are the outbound lane's triggers for the scope. **Legitimately different** from `PlanSync`: it writes no hierarchy
  and no status, only proposals and typed evidence, to another service with another credential, which is a security
  boundary. *Footing: judgement.*
- **One rate service.** `TrackerRateService` is shaped like `server/src/linear/rate.ts#LinearRateService`, with three
  lanes (admission, pickup, outbound). Admission is served first, within its own deadline. Every call to the tracker
  takes a grant from it, and a census beside `server/test/single-definition/linear-rate.test.ts` fails on a second
  taker. **Legitimately different** from the Linear service: another host and another quota.
- **One writer.** `TrackerStore` writes the five new tables and nothing else does. A census test fails on a second
  writer. It is synchronous like `CoordStore`, and writes coord.db through the same handle (section 7.2).
- **Deciders in L1.** `bindingStep`, `receiptVerdict`, `attemptNext` (resume, wait, or retire an attempt) and
  `grantVerdict` (the key's self-description against the scope) are pure, with a table test each. Delivery only acts
  on their answers.
- **Reused, not copied.** The key slot helpers (`readValueFile`, `writeValueFileAtomic`), the account gate with
  step-up, the untrusted-text helpers (`stripLine`, `stripMultiline`, `cleanName`, the `untrusted` fence), the egress
  redactor with a new `tracker-egress` profile, the journal's outcome words, and `callLinear`'s deadline helper,
  extracted.

## 4. The opt-in, and no Linear traffic for the scope

This section says how a programme opts in, and how the scope never touches Linear, on this build or an older one.

### 4.1 The opt-in

- **The unit is one programme in one project** (Q1). A `tracker_scope` row names the project, the programme slug, the
  space and its initiative. No row means today's behaviour.
- **Who sets it.** The operator, at Settings → External tracker, through a session-gated door. No session can set it.
- **The key's grant is checked here.** Saving the key only stored it. At opt-in, when the space is named, ccrc reads
  the key's self-description and `grantVerdict` requires it to match exactly (section 10), or the door refuses with
  `tracker-key-refused`.
- **It comes first.** The operator names the programme before its first plan write. The door refuses with
  `scope-not-new` a programme that already has a plan, a run or a Linear binding.
- **No Linear key, enforced.** The door refuses with `scope-has-linear-key` a project that has a Linear team key.
  While a scope row exists, the routes that set a project's team key (`POST /api/linking/confirm` among them) refuse
  that project, and the team-link pass, `POST /api/linking/suggest` and the Overlord gate skip it.
- **Turning it off.** Off is requested at the same door. From then on the pickup pass takes no new inbound item and
  ccrc admits no new dispatch for the scope. Only bindings with a live dispatched run hold the off. When the last of
  them ends, every other open binding is closed locally with the reason `scope-off`, sending nothing, and the row is
  removed. New inbound items cannot hold it open. Nothing moves to Linear when the scope is off.

### 4.2 The tracker lane pauses; it never falls back

The tracker lane (the pickup pass, the outbound lane and the admission call) pauses by itself when the tracker is
unreachable, the key is missing or unreadable, or the key's grant cannot be verified or is broader than expected. The
paused fact is one `tracker_lane` row per scope, with its cause, written only by `TrackerStore`. The opt-in stays
recorded. Bindings stay as they are, scoped dispatch is refused with the cause, and the console shows it. When the
cause clears, the lane resumes from its receipts and mails the coordinator once.

A pause never sends the scope to Linear. `trackerScopeOf` answers `not-scoped`, `scoped` or `unreadable`. The Linear
sync and the Linear verbs treat `unreadable` as `scoped` for the programme they are asked about, so they skip it. A
missing or unreadable tracker key changes nothing on the Linear side.

**Rollback.** An older build reads coord.db as-is (rule 3 of the migration rules) and does not know the scope.

- **One release back.** The scope reader and every Linear skip ship one release before the opt-in door can be used,
  so that build still skips the scope.
- **Any number of releases back.** The project has no Linear team key, because the opt-in door refused one and the
  key routes refused to set one. Every shipped build leaves a project with no team key untouched (hierarchy §13). The
  team-link pass links a project only on at least `TEAM_LINK_MIN_IDS` Linear ids attached to its work, and the scope's
  work carries tracker binding ids, which are not Linear ids. So an older build has no Linear target for the scope.
  What it cannot do is call the tracker: while it runs, dispatch makes no admission and sends no evidence, and the
  pickup pass stops. The first run of a current build reconciles from the receipts and mails the coordinator about
  any run it finds dispatched without an admission. *Footing: sourced for the team-key rule; judgement for the
  team-link count, which the plan re-measures.*

### 4.3 Opt-out stays today's behaviour

1. **One reader.** `trackerScopeOf` is the only place any code asks. Its `not-scoped` arm is today's code path.
2. **Characterisation tests first (wave 0).** Tests pin today's dispatch decision, Linear sync output, Linear verbs,
   linking routes, run JSON and route list on `main`. Every later wave keeps them green unchanged.
3. **The migration adds tables only.**
4. **The wire is additive.** A run gains an optional `tracker` field, and the dispatch body an optional
   `trackerRevision`, each omitted when there is no binding. No `FLEET_PROTO` bump.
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
| `workBindingId` | ccrc | One binding per item for its whole life, a random 128-bit id. Reserved locally before any call names it |
| `dispatchAttemptId` | ccrc | One dispatch attempt of one run, a random 128-bit id. Reserved locally before the admission call |
| Proposal source id | ccrc | `proposal:<workBindingId>`, stable, so ccrc can recover the same draft |
| `TrackerWorkItem` | the tracker | A read: scope, `trackerItemId`, `workRevision`, the eligibility answer, and a bounded brief input. Not a selection and not a mutation |
| `DispatchAdmission` | ccrc asks, the tracker answers | The automatic check inside ordinary dispatch: scope, `trackerItemId`, `workBindingId`, `expectedRevision` (the revision the brief was written for), `dispatchAttemptId`, operation id. An `admitted` answer carries `admittedAt` |
| `OperationReceipt` | both | One admission, proposal or evidence call and its outcome: scope, kind, operation id, a payload digest the receiver verifies, the identity and revision it applies to, outcome |

One migration entry, the next free one (the plan re-measures it with
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`), adds five tables:

| Table | Key columns | Notes |
|---|---|---|
| `tracker_scope` | `project`, `programme` (primary key), `space`, `initiative`, `contractVersion`, `offRequestedAt`, `setBy`, `setAt` | The opt-in, as the key described it |
| `tracker_lane` | `programme` (primary key), `paused`, `cause`, `since` | The lane's paused fact. One writer: `TrackerStore` |
| `tracker_bindings` | `id` (the `workBindingId`), `programme`, `planKey`, `itemId` (unique once known), `state`, `latestRevision`, `takenRevision`, `runRevision`, `recorded`, `failedReason` | One row per item. `recorded` turns true when the tracker first records the binding |
| `tracker_revisions` | `bindingId`, `revision` (primary key together), `digest`, `briefInput`, `source`, `seenAt` | The bounded brief input per revision, with where it came from. Never updated |
| `tracker_receipts` | `operationId` (primary key), `scope`, `kind`, `payloadDigest`, `bindingId`, `revision`, `runId`, `attemptId` (unique), `outcome`, `result`, `admittedAt`, `sentAt`, `settledAt`, `retiredAt` | Every admission, proposal and evidence call, journalled before it is sent. A unique index on `runId` over admission rows not yet consumed or retired allows one open attempt per run |

### 5.3 The binding id is reserved first; the tracker records it at admission or filing

A binding gets its id in ccrc before any call names it. There is no acknowledgment round trip.

- **An item filed by someone else.** The pickup pass reserves the binding (`Inbound`) at first sight, locally, with
  no call. The coordinator's `plan take` moves it to `Planned`, still locally. ccrc has no authority to update plans
  or write status in the tracker. The tracker first records the binding only at a successful dispatch admission, in
  the same commit as that admission's receipt.
- **A ticket the coordinator adds.** ccrc reserves the binding (`Proposed`) and sends one proposal: a scoped draft
  with the stable source id. The item exists only once the tracker's filing approval has run (section 6). When the
  pickup pass reads the item carrying that source id, ccrc attaches it and the binding moves to `Planned`. A plan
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
- **ccrc's own writes are not material.** Evidence and proposals never make a revision. If a receipted call still
  answers with a revision, the transaction that settles its receipt sets both `latestRevision` and `takenRevision` to
  it, so ccrc never mails the coordinator about its own write.
- Evidence is sent on the revision its run was dispatched at (`runRevision`). Scope and revision checks still apply.
  If that revision is older than the current one, the tracker records the evidence as history only. It never advances
  current work, and ccrc never offers it as proof for a later revision. Evidence naming a revision ccrc never saw for
  that binding is refused locally.

### 5.5 A binding's states

```mermaid
stateDiagram-v2
  [*] --> Inbound: eligible item read, id reserved
  [*] --> Proposed: coordinator adds a ticket, draft sent
  Inbound --> Planned: plan take
  Inbound --> Closed: coordinator closes it, or scope off
  Proposed --> Planned: filing approval made the item, ccrc attached it
  Proposed --> Failed: proposal refused or conflict
  Planned --> Planned: plan take again, or admission says ineligible
  Planned --> Revised: newer revision seen, or admission says stale
  Planned --> Failed: admission refused, conflict or not found
  Revised --> Planned: plan take of the newer revision
  Planned --> Running: admitted, checked again, marked dispatched
  Running --> Done: run merged
  Running --> Planned: run abandoned, no newer revision
  Running --> Revised: run abandoned after a newer revision
  Failed --> Planned: plan take of the current revision
  Planned --> Dropped: plan drops the ticket, or scope off
  Revised --> Dropped: plan drops the ticket, or scope off
  Proposed --> Dropped: plan drops the ticket, or scope off
  Failed --> Dropped: plan drops the ticket, or scope off
  Done --> [*]
  Dropped --> [*]
  Closed --> [*]
```

*Figure 2. A work binding's states, all kept in ccrc. Only `Planned` goes through admission. Every waiting state has
an exit on a refusal or a conflict and an exit by drop, so no binding can wedge. A newer revision while `Running`
keeps the state and mails the coordinator.*

- `bindingStep(state, event)` in `policy.ts` decides every move. A table test lists every pair, and a second test
  asserts every non-terminal state reaches a terminal one.
- **`Failed`** records why in `failedReason` and mails the coordinator. ccrc resends nothing. The coordinator takes
  the current revision again, or drops the ticket. A failed proposal has no item, so its only way on is a drop.
- **A `Proposed` ticket never waits on filing approval.** The coordinator may dispatch it as ordinary local work,
  with no admission and no evidence, because there is no tracker item to be stale against. The item's first admitted
  run, after it is attached, is its first tracked one.
- **Evidence failures do not move a binding.** A refused or conflicting evidence call settles its receipt as such and
  mails the coordinator; the run goes on.
- **Dropped and abandoned send no cancel.** An abandoned run sends its run evidence. A dropped ticket sends nothing.
  The item stays as the tracker holds it.
- An item closed, deleted or made ineligible in the tracker is mail to the coordinator. The coordinator drops the
  ticket or ends the run. ccrc does neither by itself.

## 6. ccrc → tracker: proposals and evidence

This section covers everything ccrc sends besides the admission. It is the outbound lane, driven by the same events
as Linear's sync. It sends nothing else.

- **Proposals.** When the coordinator adds a ticket with no item, the lane sends one scoped draft with the stable
  source id. Title and body pass the `tracker-egress` redactor and the public-text check (hierarchy §6.1) first. A lost
  reply is recovered by the same source id. In the pilot there are no automatic tickets for run-less PRs.
- **Filing is the tracker's, with a person's approval.** The key can submit a proposal; it cannot approve one. A
  person in the tracker approves the exact draft and the exact steps before the canonical item is created. One
  approval may cover a bounded set of exact steps shown together, never a standing approval for whatever the key
  sends later. When the approved filing runs, it asks for no second approval. This is the one filing difference from
  Linear's follow-ups. It is not a per-brief or per-dispatch approval, and it never gates a dispatch. Standing
  automatic filing would be a change to the tracker's approval model, and is out of scope for the pilot.
- **Evidence.** Typed, on the bound revision, on the events where Linear's sync moves an issue (hierarchy §5.3):

  | Event | Evidence kind | What Linear's sync does on it |
  |---|---|---|
  | Run dispatched | `dispatch` | Moves the issue to started |
  | PR opened | `pr` (the link) | Adds the PR link |
  | Review closed | `review` (the note) | Adds the review note (automation §2.2) |
  | Run merged | `run` (merged) | Moves the issue to completed |
  | Run abandoned, alone or as part of a programme's end | `run` (abandoned) | Moves the issue to canceled |

  The tracker alone decides whether a transition is legal, through its own state and record gates. ccrc has no
  status setter, and no automatic cancel. A programme's end sends `run` evidence for each of its open runs; a binding
  with no run sends nothing, as a drop does.
- **No hierarchy writes.** No level, title or scope is written. No drift pass watches the tracker.
- **A call that keeps failing** marks the binding or the receipt failed and mails the coordinator, as the Linear sync
  does.

## 7. Tracker → ccrc: pickup, edits and dispatch

This section covers what the tracker sends back, and the one machine check at dispatch.

### 7.1 The pickup pass and eligibility

An L4 timer, every 60 s by default, runs only while a scope row exists, its off is not requested and the lane is not
paused. It reads the scope's `TrackerWorkItem` records, its groups and milestones, the items that carry a ccrc
proposal's source id, and the key's self-description. A read changes nothing at the tracker and needs no receipt.
`unavailable` (the read failed) is never folded into `ineligible` (the tracker says the item is not ready for work).

**Eligibility is derived from the tracker's own state.** For the pilot, an item is eligible when all of these hold:
it is an engineering item in the opted-in space and initiative; the tracker's own workflow has it ready for work; its
current record has been checked and confirmed in the tracker; and it carries no start blocker of the tracker's own
(such as a mark that its goal changed). An answer that is missing, unreadable or unverifiable cannot admit the item.

- There is no ready flag for ccrc, no tap, and no per-brief review. Work already ready under the tracker's own
  workflow meets no new gate.
- Taking an item into ccrc's plan does not make it eligible. A backlog item in the plan is still not eligible, and
  its dispatch is refused with `ineligible`.
- This is not "ready by plan", and it does not claim the tracker's preparation is free of people. Getting an item
  ready may involve a person in the tracker, as it does for all its work. ccrc adds nothing to that.
- The tracker re-checks these conditions, with the expected revision, at every dispatch admission (section 7.2).

What the pass does:

- **A new eligible item** gets a binding reserved as `Inbound`, and the programme's coordinator gets one mail. The
  coordinator reads the brief input inside the `untrusted` fence and decides by its own goals, as with an inbound
  Linear issue: take it into the plan with `plan take`, close it with a reason, or raise a `decide` item for the
  operator when it would change the programme's scope. Reading an item never starts a run.
- **An approved proposal** is attached to its `Proposed` binding by the source id, and the coordinator gets one mail.
- **A new revision** of a bound item is stored and mailed to the coordinator.
  - Before dispatch it supersedes the pending brief. The binding moves to `Revised`, and dispatch is refused until
    the coordinator takes the new revision with `plan take`, writes the replacement brief for it and dispatches
    again. No operator approval.
  - After dispatch the run goes on. The coordinator handles it under its normal authority: keep the run, send the
    worker a correction, or end it and dispatch again. It is not an operator item. Code and PR review are unchanged.
- **Materiality is the tracker's.** A new revision means a material change. Evidence entries, proposals and display
  edits do not make one. ccrc never diffs text to guess.
- **Where tracker text goes.** Every stored piece of tracker text records its source (scope, item and revision). A
  session sees it only inside the `untrusted` fence: in `plan show`, in the mail, and in a brief that quotes it. The
  dispatch request step refuses a brief that contains a fence-breaker, with `brief-fence-breaker`.
- **No live coordinator.** The mail waits in the durable store, and the stall watch's coordinator-deaf arm covers it.

### 7.2 Dispatch, with the admission check

The coordinator dispatches scoped work through `POST /api/runs/:id/dispatch`, as it does any work. The dispatch body
carries `trackerRevision`, the revision the brief was written for. For a run whose ticket has a bound item,
`decideDispatch` (`server/src/coord/dispatchDecide.ts#decideDispatch`) keeps its five steps and their order, and
the route adds one call and one step. It is not a second route and not a person's act.

1. **`request`**, as today, plus two refusals: a bound ticket's body without `trackerRevision`
   (`tracker-revision-missing`), and a brief with a fence-breaker (`brief-fence-breaker`).
2. **`admit`**, as today: the pause markers and the caps. Every local check that can refuse runs before the tracker
   is called.
3. **The admission call.** `attemptNext` decides first. If the run has an open attempt, its receipt is reconciled and
   that attempt is reused or settled; ccrc never sends a new operation id while an earlier one is unknown. Otherwise
   a new attempt is reserved, with `expectedRevision` set to the body's `trackerRevision`, and the one call is made
   through the rate service's admission lane, bounded by its deadline.
4. **`tracker-admitted`**, a new step: the settled verdict must be `admitted`, within its validity window, and
   `expectedRevision` must still equal `latestRevision`. It compares against the brief's revision, never against
   `takenRevision`.
5. **`before`, `bind`, `resume`, `act`**, as today.
6. **Consume.** `CoordStore#dispatchRun`, the one transaction that moves the run to `dispatched`, checks the
   revision once more and consumes the attempt in the same transaction. `TrackerStore` writes coord.db through the same
   handle, and its in-transaction write is called inside that `tx()`, the way
   `server/src/coord/overlordAuthorityJournal.ts#txWithAuthorityReceipt` joins a journal append to its caller's
   transaction. A newer revision found here refuses the whole transaction, so the run stays undispatched. The brief is
   sent only after that transaction commits.

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant D as Dispatch route (L4)
  participant P as decideDispatch (L1)
  participant S as TrackerStore and CoordStore
  participant T as The external tracker
  participant F as Fleet
  C->>D: dispatch the run, brief written for revision r
  D->>P: request and admit steps, local checks
  P-->>D: go
  D->>S: reserve attempt a-1 and a pending admission receipt at r
  D->>T: DispatchAdmission for a-1 at revision r
  T->>T: check eligibility and revision, ordered against its edits
  T-->>D: admitted, binding recorded with the receipt
  D->>S: settle the receipt
  D->>P: tracker-admitted step, then before, bind, resume and act
  P-->>D: go
  D->>F: fleet acts of the dispatch
  D->>S: one transaction: revision checked again, a-1 consumed, run marked dispatched
  D->>F: send the brief
  Note over S,T: the outbound lane then sends dispatch evidence
```

*Figure 3. The automatic admission at dispatch. No person acts. Local checks run before the tracker is called, and
the attempt is consumed in the same transaction that marks the run dispatched, after one more revision check. The
brief is sent only after that commit.*

**What admission proves, and what it does not.** The tracker orders its check against its own edits. It is the
tracker-side ordering point, not proof that the two systems committed at the same moment. So there are two edit
windows, handled differently:

- an edit after the tracker's check that ccrc sees **before** the consuming transaction stops the launch: the
  `tracker-admitted` step and the transaction itself compare `expectedRevision` with `latestRevision`;
- an edit ccrc sees only **after** the run is marked dispatched is an edit after dispatch: mail to the coordinator,
  never a silent rewrite or restart.

**Attempt rules.**

- **One open attempt per run.** The unique index of section 5.2 enforces it.
- **Retire only after settle.** An attempt is retired only once its receipt has settled. An uncertain attempt is
  reconciled by its original receipt, never replaced.
- **A verdict has a validity window.** An `admitted` verdict may be consumed only within the window after its
  `admittedAt` (default 120 s; the plan may tune it). Past it the verdict is retired. A receipt recovered after the
  window tells ccrc the outcome; it is not permission to queue now.
- **A definitive local refusal retires the unused verdict.** If a later step refuses (a newer revision, a refusal at
  `bind` or `act`, or the transaction), the verdict is retired and never becomes a permit. A reused attempt meets
  `admit`'s pauses and caps again before its verdict is read, and a refusal there retires it too. The next dispatch
  needs a new admission.

| Case | The attempt's verdict | Dispatch |
|---|---|---|
| A local check refuses at `request` or `admit` | No attempt reserved, no call | Refused with the local reason |
| ccrc already knows a revision newer than the brief's | No call made | Refused `tracker-revision-stale` |
| `admitted`, nothing newer seen, every later step passes | Consumed once, in the transaction that marks the run dispatched | The run opens |
| `admitted`, then a newer revision before the transaction | Retired, unused | Refused `tracker-revision-stale`. No launch |
| `admitted`, then a refusal at `bind`, `act` or the transaction | Retired, unused. Never a permit later | Refused with the local reason. The next dispatch needs a new admission |
| `admitted`, but past its validity window | Retired as expired | Refused `tracker-verdict-expired`. The next dispatch needs a new admission |
| `stale` or `ineligible` | Settled refused | Refused with that word |
| No answer, or an unreadable one | Pending, uncertain | Refused `tracker-admission-pending`. The next dispatch reconciles this attempt by its original receipt first |
| The tracker is unavailable or the lane is paused | Pending, or not sent | Refused `tracker-admission-pending`. Fail closed. The coordinator gets mail when the lane resumes or the receipt settles |

Unscoped work, and `Proposed` tickets with no item, never make the call.

## 8. Failure handling

This section is the port's failure contract. The adapter keeps every distinction it receives.

| Word | What happened | ccrc does |
|---|---|---|
| `ok` / `admitted` | The tracker recorded the operation | Settle the receipt. Move the binding, or hold the verdict for its window |
| `refused` | The tracker said no, with a reason | Settle as refused. Mail the coordinator. Never resend the same payload |
| `stale` | A newer revision exists | Settle as refused. Record the revision. Refuse `tracker-revision-stale` |
| `ineligible` | The item is not ready for work in the tracker | Settle as refused. Refuse dispatch. Mail the coordinator |
| `conflict` | The tracker holds this id with another digest | Settle as conflict. Never resend. Mail the coordinator |
| `not-found` | The item no longer exists | Settle as refused. Mail the coordinator |
| `unavailable` | Connection refused, 5xx, rate limited | Receipt stays pending. Retry with the same id and backoff. Scoped dispatch fails closed |
| `timeout-unknown` | The deadline passed after sending | Receipt stays pending. Reconcile by the original receipt, never a fresh id |
| `malformed` | The answer broke the contract | Treat as unknown. Log one line |
| `key-missing` | No key, or unreadable | Send nothing. Pause the lane |
| `key-refused` | The grant cannot be verified, or is broader than expected | Send nothing. Pause the lane |
| `verdict-retired` | An admitted verdict met a newer revision or a definitive local refusal | Never consume it. The next dispatch needs a new admission |
| `verdict-expired` | An admitted verdict passed its validity window | Never consume it. The outcome is recorded; the next dispatch needs a new admission |

Defaults: 8 s per call, the pickup and reconcile pass every 60 s, a 120 s verdict window, backoff as the Linear
sync's. These are defaults the plan may tune, not settings.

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
| Same id, same digest, already settled | `replay` | Return the original result, even after the revision advances. A replayed admission still meets its window and the final check |
| Same id, different content | `conflict` | Refuse locally with `operation-conflict`. Send nothing |
| The command's revision is older than the binding's current one, and it acts on current work | `stale` | Mutate nothing. Refuse with `tracker-revision-stale` |
| No answer, or an unreadable one | `unknown` | Keep pending. Read the original receipt before any new operation on the binding |
| The tracker has no such operation | `absent` | Only now resend, with the same id and payload |
| The receipt read itself fails | `unavailable` | Distinct from `absent`. Send nothing. Read again later |

**Operation ids**, every field with its source:

| Kind | Id | Fields |
|---|---|---|
| Proposal | `propose:<bindingId>` | `bindingId`: the `workBindingId` |
| Admission | `admit:<bindingId>:<attemptId>` | `attemptId`: the `dispatchAttemptId` |
| Evidence | `evidence:<bindingId>:<runId>:<kind>:<seq>` | `runId`: the run the event belongs to, a programme's end included, which sends evidence per open run; `kind`: `dispatch`, `pr`, `review` or `run`; `seq`: 1 for the first receipt of that binding, run and kind, then counting up by one, assigned when the receipt is journalled (a second review round is 2) |

`receiptVerdict` in `policy.ts` decides every row.

```mermaid
sequenceDiagram
  participant S as ccrc server
  participant J as tracker_receipts
  participant T as The external tracker
  S->>J: attempt a-1, receipt admit-b-1-a-1 pending
  S->>T: DispatchAdmission admit-b-1-a-1 for binding b-1 at revision r
  T->>T: records the binding with the result and the receipt
  T--xS: reply lost, or ccrc crashes before settling
  Note over S,J: receipt stays pending, attempt a-1 stays open
  S->>T: read receipt admit-b-1-a-1
  alt the tracker has it
    T-->>S: admitted, binding b-1
    S->>J: settle, then window, final check and consume, or retire
  else the tracker answers absent
    T-->>S: no such operation
    S->>T: the same operation, same id and payload
  else the tracker is unavailable
    T--xS: no answer
    Note over S,J: unavailable is not absent, read again later
  end
```

*Figure 4. Recovering the crash between the tracker's commit and ccrc's settle. ccrc reads the original receipt
before it resends, resends only on a proven absence with the same id, and a recovered verdict still meets its window
and the final revision check. No path makes a second binding or starts a second run.*

## 10. Security

This section covers the credential, the text the tracker sends, and what ccrc may do there.

- **The credential.** One protected, revocable key, in its own slot under `~/.ccrc/tracker/`, mode 0600 in a 0700
  directory, read per call. It is set only at Settings → External tracker, behind the account gate with step-up, and
  never shown back. Saving it only stores it. `~/.ccrc/tracker/**` joins `ACCOUNT_DENY_RULES` in `shared/api.ts`,
  and the session hook's account arm refuses its read forms. No session verb reads it.
- **The key describes itself, and ccrc compares exactly at opt-in.** An authenticated self-description returns the
  bound scope identity (space and initiative), the adapter contract version, and the effective allowed operations.
  `grantVerdict` requires all three to match exactly: the scope being opted in, the contract version ccrc speaks, and
  the allowed set of scoped work read, dispatch admission, proposal, evidence and receipt read. No generic write, no
  status grant, and no filing approval. A description that cannot be read is refused (`key-grant-unverified`), and
  so is one with any broader operation (`key-over-privileged`).
- **Checked again.** The tracker re-checks scope and operation at every endpoint. ccrc reads the self-description
  again on every pickup pass and on any refusal that names the grant, and pauses the scope on a mismatch (section
  4.2). Setup is still one key and one opt-in.
- **Untrusted input.** All tracker text is untrusted, and each stored piece records its source. The brief input is
  bounded by the tracker and capped again at `MAIL_BODY_MAX_BYTES`, titles pass `cleanName` and `stripLine`, the
  console renders text only, and a session sees tracker text only inside the `untrusted` fence (section 7.1). A worker
  gets the brief the coordinator wrote, and dispatch refuses one that carries a fence-breaker. A tracker error message
  is never put into a refusal code or a log line unstripped.
- **No Linear from a scoped session.** Every `ccrc-api linear` verb, reads included, refuses with `tracker-owned` a
  session whose hold names a scoped programme.
- **Public projects.** For a project the linking policy reads as public, tracker text never reaches a branch name, a
  commit or a PR body. The workspace takes the binding id, not the title.
- **Egress.** Every proposal and evidence text passes the `tracker-egress` redactor profile. The journalled body is
  the body sent.

## 11. What it replaces for opted-in work

This section lists every Linear path the scope skips or refuses. Each reads `trackerScopeOf`, and each ships with a
test that goes red if it is removed.

| Linear path today | For the scope |
|---|---|
| Every `ccrc-api linear` verb, reads included, from a session whose hold names the scoped programme | Refused with `tracker-owned` |
| `PlanSync` (hierarchy writes and status) | Skipped. The plan stays in ccrc. The outbound lane sends proposals and evidence |
| The drift pass and `InboundLane` | Skipped. The pickup pass serves the scope |
| The team-link pass, `POST /api/linking/suggest` and the Overlord gate | Skip the scoped project |
| The routes that set a project's Linear team key | Refuse the scoped project |
| The dispatch wait for the ticket's Linear issue | Replaced by the admission call |
| The Linear owner | Not set. The programme's coordinator owns inbound items |
| Workspace names from Linear ticket titles | Taken from the binding |
| `trackerIdsIn` reading ticket keys from slugs | Also reads the scope's binding ids |
| A Linear key | Not needed, and the project may not have one. The pilot runs with no Linear or Jira credentials present |

## 12. Delivery outline

This section sizes the work in waves. The plan defines the tasks and the D-numbers.

| Wave | Delivers | Proof |
|---|---|---|
| W0 | Characterisation tests of today's dispatch, Linear sync, Linear verbs, linking routes, run JSON and routes | The pins of section 4.3 |
| W1 | L0 vocabulary, L1 deciders, the migration, `TrackerStore`, `TrackerPort` with five call kinds, `TrackerRateService`, a fake tracker | Table tests for every state, verdict, receipt and attempt case; the one-writer and one-taker censuses |
| W2 | `trackerScopeOf` and every skip and refusal of section 11, shipped with the opt-in door refusing | Opt-out pins green; `tracker-owned`; the rollback order of section 4.2 |
| W3 | The key slot, `grantVerdict`, the opt-in door with its Linear-key refusal, off, the deny rule | Unverifiable and over-privileged keys refused at opt-in; slot unreadable by a session |
| W4 | The pickup pass, eligibility, fencing, `plan take` on tracker items, revision mail, the admission call, `tracker-admitted` and the consume in `dispatchRun` | Stale and ineligible refused; expired and retired verdicts never consumed; one run per attempt |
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
| No Linear key on a scoped project | Opt-in refuses a project with a team key; the key routes refuse and the team-link pass, suggest and the Overlord gate skip a scoped one |
| No Linear from a scoped session | A `ccrc-api linear` read and write from a session holding the scoped programme are both refused |
| Five call kinds only | The fake tracker refuses and the test fails on any status, level, create, approval or generic write call |
| Eligibility is the tracker's | `plan take` on a backlog item, then dispatch: refused `ineligible`. A missing or unverifiable eligibility answer never admits. A ready item meets no extra ccrc gate |
| Reading never starts work | An eligible item read yields one mail and an `Inbound` binding, and no run and no operator item |
| Unavailable is not ineligible | A failed read changes no binding; an `ineligible` answer refuses dispatch with its own word |
| The grant is checked at opt-in | Saving a key calls nothing; opt-in with a broader grant is refused |
| First bind at admission | An inbound item is not recorded at the tracker by pickup or `plan take`, only by the first admission |
| A proposal is recovered, not duplicated | Lose the proposal's reply. Restart. Assert one draft, recovered by its source id |
| A crash between commit and settle resolves | Kill after the tracker records, before ccrc settles. Restart. Assert one binding, settled by receipt |
| One open attempt per run | A second reservation for the same run fails on the unique index; an unknown attempt is reconciled, never replaced |
| One run per attempt | Replay a recovered admission twice. Assert one run, and the verdict consumed once |
| Local checks come first | A paused coordination or a full cap refuses with no tracker call |
| A retired verdict is never a permit | Admit, refuse at `act`, dispatch again. Assert a new attempt and a new call |
| An expired verdict is never a permit | Recover an admitted receipt past its window. Assert the outcome is recorded and no run opens |
| A newer revision before the transaction stops launch | Admit at r, record r+1, then run the transaction. Assert `tracker-revision-stale`, the run undispatched and no brief sent |
| The brief's revision is what is checked | Take r+1 without rewriting the brief at r. Assert the dispatch at r is refused |
| No binding wedges | Every non-terminal state reaches a terminal one; refused and conflicting calls reach `Failed`, which has a way out |
| Own writes make no mail | A receipted call that returns a revision sets latest and taken, and mails nobody |
| Commands on current work are strict | `plan take` and `plan ticket move` at an older revision are refused |
| Older-revision evidence is history only | Evidence at the run's older revision is labelled history; at an unseen revision it is refused |
| An edit after dispatch is mail | Record a new revision while `Running`. Assert one mail and no change to the run or brief |
| The key fails closed | Unverifiable and over-privileged descriptions refuse the key; a changed description pauses the scope |
| Lane state has one writer | Pause and resume write only `tracker_lane`, through `TrackerStore`; resume mails the coordinator once |
| Idempotency | Exact replay returns the stored result; changed payload conflicts; unavailable is not absent; a timeout never retries under a fresh id |
| Turning off cannot be held open | Request off, then add a new eligible item. Assert no new binding, and off completes when the last run ends |
| Untrusted text stays data | Tracker text in `plan show`, mail and briefs is fenced; a brief with a fence-breaker is refused |
| Opt-out is unchanged | W0's pins, unchanged, on every wave |

Every guard here (each refusal code, each skip, the deny rule, the censuses) ships with a test that goes red when the
guard is deleted.

## 14. Decisions

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| 1 | Who dispatches | Operator's tap; coordinator | The coordinator, through the ordinary route, as with Linear | Agreed |
| 2 | Who reviews a brief | A person; nobody extra | Nobody extra. The coordinator writes it, as with Linear | Agreed |
| 3 | Edit after dispatch | Operator `decide` item; mail | Mail to the coordinator, which decides by default | Agreed |
| 4 | Stale-revision safety | A person's admission; a machine admission | `DispatchAdmission` after the local checks, then a revision check in the transaction that marks the run dispatched and consumes the attempt | Agreed |
| 5 | Tracker down at dispatch | Fail closed; use the newest seen | Fail closed, recover the exact uncertain attempt, and mail the coordinator on resume | Agreed |
| 6 | Opt-in unit | Project; programme | Programme, so one project can pilot without moving its other work (Q1) | Proposed |
| 7 | Inbound owner | A setting; the programme's coordinator | The programme's coordinator: no setting, no item | Proposed |
| 8 | Drift | Put back as Linear does; mail | No drift pass. A material edit is mail | Proposed |
| 9 | Status | ccrc sets it; ccrc sends evidence | Typed evidence on Linear's events. The tracker applies transitions through its own gates. No automatic cancel | Agreed |
| 10 | Binding id | Tracker mints; ccrc reserves | ccrc reserves it locally; the tracker records it at the first admission, or through filing approval | Agreed |
| 11 | Key grant | At save; at opt-in | At opt-in, when the space is named: compare the self-description exactly; refuse or pause on unverifiable or broader | Agreed |
| 12 | Where it lives | `PlanSync` target; its own outbound lane | Its own lane, fed by the same events, with its own rate service (section 3) | Proposed |
| 13 | Follow-ups | ccrc files items; ccrc proposes | A scoped draft with a stable source id; a person in the tracker approves the exact draft before filing. Standing automatic filing is out of the pilot | Agreed with the tracker side; the operator's acceptance is Q2 |
| 14 | Inbound record | A handoff a person selects; a work-item read | `TrackerWorkItem`, a read with no receipt | Agreed |
| 15 | Levels | ccrc mirrors its plan; ccrc reads the tracker's | Read only for the pilot. The plan stays in ccrc | Agreed |
| 16 | Eligibility | Taken by plan; a ready flag for ccrc; the tracker's own state | The tracker's own state, re-checked at admission. No flag, no tap | Agreed |
| 17 | Linear key on a scoped project | Recommend none; enforce none | Enforce: the opt-in and key routes refuse, and the link paths skip | Agreed |
| 18 | Attempts | Many per run; one open per run | One open attempt per run, retired only after settle, with a verdict window | Agreed |

Decisions 1, 2 and 3 follow the operator's steer of 2026-12-13. Decisions 4, 5, 9, 10, 11, 13, 14, 15 and 16 are the
tracker side's record, cross-check and answers of the same day. Decisions 17 and 18 come from the held-out review.

## Words used here

- **Scope:** a programme opted in to the tracker: one space and its initiative.
- **Binding:** ccrc's record that one tracker item is one piece of the programme's work. Its id is the `workBindingId`.
- **Revision:** the tracker's number for an item's material content (`workRevision`).
- **Eligible:** ready for work by the tracker's own state, as the tracker answers it. Never set by ccrc's plan.
- **Work item (`TrackerWorkItem`):** the tracker's read of an item in the scope: its revision, its eligibility and a
  bounded brief input.
- **Admission (`DispatchAdmission`):** the automatic check ordinary dispatch makes at the tracker for one attempt.
- **Attempt:** one dispatch try of one run, named by its `dispatchAttemptId`. Its verdict is consumed once, in the
  transaction that marks the run dispatched, or retired.
- **Validity window:** how long an `admitted` verdict may be consumed after the tracker gave it.
- **Proposal:** a scoped draft ccrc sends for a ticket with no item. Only the tracker's filing approval makes an item
  of it.
- **Filing approval:** a person in the tracker approving an exact draft, or a bounded set shown together.
- **Evidence:** typed facts ccrc sends on the bound revision: dispatch, run, review and PR.
- **Receipt (`OperationReceipt`):** the record of one admission, proposal or evidence call, on both sides.
- **Taken revision:** the revision the coordinator last took with `plan take`.

## Where things stand

### Agreed

- The operator's steer (2026-12-13): no per-dispatch tap and no brief approval. The tracker works as Linear does
  inside ccrc, with no more setup. Both directions ship in the first release.
- The tracker side's record, cross-check and answers (2026-12-13): `TrackerWorkItem` as a read; eligibility from the
  tracker's own state; `DispatchAdmission` as a machine check inside ordinary dispatch, failing closed when the
  tracker is down; one open attempt per run with a verdict window; exact receipts; the stable binding, first recorded
  at admission; evidence, not status; follow-ups as proposals a person in the tracker approves; read-only levels; a
  key that describes its own grant and is compared exactly at opt-in; setup of one credential and one opt-in.
- The held-out review: no Linear key on a scoped project, enforced; no Linear verb from a scoped session; one rate
  service; the lane's paused fact in one table; the consume inside the dispatch transaction; a binding machine that
  cannot wedge; fencing of tracker text.

### Waiting on you

1. **Opt-in unit.** Programme or whole project? *Recommended: one programme, in a project with no Linear team key
   (the door enforces that).*
2. **The filing difference.** A follow-up the coordinator adds becomes an item only when a person in the tracker
   approves its exact draft. Accept that for the pilot? *Recommended: yes. It adds no act in ccrc, is not a per-brief
   or per-dispatch approval, and never gates a dispatch.*
3. **Existing Linear work.** Refuse opting in a programme with a plan, runs or Linear bindings? *Recommended: yes.*
4. **Turning the scope off.** Only live dispatched runs hold the off, and new inbound items stop at once?
   *Recommended: yes.*
5. **Tracker text in a public project.** *Recommended: never in branch names, commits or PR bodies.*

**Still to confirm with the tracker side:**

- That the proposal's stable source id may be `proposal:<workBindingId>`.
- Whether ccrc may withdraw its own pending draft when the coordinator drops the ticket. Until then, a drop sends
  nothing.
- That a verdict window of 120 s suits the tracker's ordering of admissions.

### Later

- Standing automatic filing of follow-ups: a change to the tracker's approval model, outside the pilot.
- Automatic tickets for run-less PRs in a scope.
- ccrc writing to the tracker's levels: only if the pilot shows a need.
- More than one programme, space or tracker workspace: after the pilot passes.
- A binding re-opened after it reached a terminal state: when the tracker side defines it.
- Moving existing Linear work into a scope: a migration spec of its own, if wanted.
- Jira: ccrc has no Jira path. One added later reads the same scope reader.

---

*Written by Claude for the operator. Diagrams are Mermaid text; the Copy Mermaid button on the Docs reader or the
spec viewer copies the source.*
