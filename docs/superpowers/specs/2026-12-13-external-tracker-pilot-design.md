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
- **No scoped engineering dispatch without a tracker item.** Every engineering dispatch in the scope needs a binding
  to a canonical tracker item, the item's ordinary readiness in the tracker, and one machine admission. However the
  run was opened, and whether or not the lane is paused, anything less is refused. A report-only review rides the
  exact admitted work run it reviews and makes no admission of its own. This adds no per-brief approval and no
  dispatch tap (section 7.2).
- **Four honest differences from Linear, none of them an act in ccrc.** A scoped engineering dispatch waits while the tracker is
  down. An item must be ready for work under the tracker's own workflow. A follow-up becomes an item only when a
  person in the tracker approves its exact draft, so its dispatch waits for that. And while a scope exists, no door
  rolls the server box back below the guard floor, the first build that refuses scoped dispatch without an admission
  (section 1).
- **Turning it off keeps the fence.** Off stops new work and lets live runs finish, their reviews included, but the
  scope stays excluded from Linear until the operator retires it in a separate act (section 4.1).
- **What you check.** Section 1's table, the decisions in section 14, and six questions in "Waiting on you".

**This revision (2026-12-13).** It follows the operator's steer: "OPERATOR SHOULD NOT TAP EVERY DISPATCH AND APPROVE
EVERY BRIEF. IT SHOULD WORK IDENTICAL TO A LINEAR INTEGRATION AND NOT BE ANY MORE COMPLEX (less complex ideally,
less setup)". So the person review of briefs, the operator's dispatch tap and the keep/pause/replan decision are
gone, and what they protected is kept only as automatic checks inside ccrc. The external tracker's side then revised
its record, cross-checked the spec, and answered its two open questions (filing approval and eligibility). A held-out
review of the first rewrite is folded in too.

**Second cross-check (2026-12-13).** The tracker side confirmed three points, now written in as settled: the
proposal's source id, the withdrawal of ccrc's own pending draft, and the 120 s verdict window with its final check.
It raised one blocker in two parts, resolved here: a rollback never reaches a build that dispatches scoped work
without an admission (section 4.3), and turning the scope off keeps it excluded from Linear until the operator
retires it (section 4.1).

**Third cross-check (2026-12-13).** The tracker side accepted the off and rollback design of sections 4.1 and 4.3,
with changes folded in here:

- an opt-in and a build move are serialised on one lock, the box's update lock (section 4.3);
- the watchdog no longer counts on a failing server being unable to dispatch: what stops dispatch is the guard of the
  build that stays (section 4.3);
- retirement waits for every draft that can still file (section 4.1);
- the verdict window is measured on a monotonic clock, and the final check also refuses on a paused lane (section 7.2);
- the withdrawal grant is confirmed (section 10);
- a replacement draft is never sent while the old one can still file (section 5.3).

It also ruled that a `Proposed` ticket is not dispatchable as local work. The exception is removed everywhere, and
section 7.2 states the rule that replaces it.

**Fourth cross-check (2026-12-13).** The tracker side verified the third revision against its own design and found
it matching, the refusal words included. It added two precise clauses, written in here:

- the consume rule is for engineering dispatch. A report-only review rides its exact admitted work run. While the
  scope is off and draining it may still review a work run in the drain, so turning off never strands a run waiting
  for review. There is no such exception for an unreadable scope or on the floor build (section 7.2);
- a draft's current fate is a separate field on the receipt read, beside the immutable submission receipt. Only a
  positive lookup by exact source id proves `filed`, and a missing item never proves `rejected` (section 9).

## 1. Same as Linear, or less

This section lists every operator act and setup step Linear needs today, and what the tracker needs for each. The
tracker adds no act in ccrc. Where it needs less, the right column says how. Four rows differ, and each says so.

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
| A follow-up the coordinator adds | The sync files the issue. No person. Its dispatch waits for the issue (hierarchy §5) | **Differs:** ccrc sends a proposal by itself, and a person in the tracker approves the exact draft before the item exists. One approval may cover a bounded set shown together. It is not a per-brief or per-dispatch approval. As with Linear, dispatch waits for the item; here that means the approval, the item's readiness and the admission. The coordinator may plan and prepare meanwhile (sections 6, 7.2) |
| Write a brief and dispatch | The coordinator, through `POST /api/runs/:id/dispatch`. No person | Same route. No person, no dispatch tap. A scoped engineering dispatch needs a bound tracker item, its readiness and one admission, all automatic; without them it is refused (section 7.2) |
| Per-ticket or per-dispatch act | None. Dispatch waits at most one sync pass for the issue (hierarchy §5.6) | Same: none. Dispatch makes one automatic admission call instead (section 7.2) |
| The service is down at dispatch | Dispatch goes on; the sync catches up later | **Differs:** scoped engineering dispatch is refused until the tracker answers. No person acts: the coordinator gets mail when the lane resumes or a pending receipt settles, and dispatches again |
| Rolling the server box back | Any kept or released build, by `ccrc rollback`, `ccrc update --to`, `ccrc rollout` or the console | **Differs:** while a scope exists, every one of those doors refuses a build below the guard floor, before it stops the running build. No act in ccrc; a refusal names the floor. An opt-in waits while an update runs on the box (section 4.3) |
| An item filed by someone else | Mailed to the Linear owner, which triages (hierarchy §7.5) | Same: mailed to the programme's coordinator, which takes or closes it |
| An edit to managed work | Put back as drift; three restores in seven days raise a `decide` item (hierarchy §7.2–§7.4) | Less: no drift pass and no item. A material edit is mail to the coordinator |
| A request that changes scope | The owner raises a `decide` item for the operator (hierarchy §7.5) | Same: the coordinator raises the same item |
| Status moves | ccrc sets them on its events (hierarchy §5.3) | Same events. ccrc sends evidence on each, and the tracker, not ccrc, applies the move through its own gates |

*Footing: the Linear column is sourced from the four specs named in Related. The plan sync, the drift pass and the
inbound lane are shipped (`server/src/linear/planSync.ts#PlanSync`, `server/src/linear/inboundLane.ts#InboundLane`).
The eligibility and filing rows are the tracker side's answers of 2026-12-13.*

One more behaviour differs without adding an act: a dropped ticket or abandoned run is not canceled in the tracker by
ccrc. ccrc sends the run's evidence, and the tracker decides. The one thing ccrc takes back is its own draft that no
person has approved yet (section 6).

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
   The proposal kind covers submitting a draft and withdrawing ccrc's own unapproved draft, nothing more. No generic
   write, no cancel, no status write, no write to a level. The receipt read of ccrc's own proposal also answers that
   draft's current fate, in a field of its own (section 9).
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
9. No Linear or Jira traffic for the scope, ever, and no fallback to them, on this build or any build a door can
   roll back to (section 4).
10. No scoped engineering dispatch without three things: a binding to a canonical tracker item, the item's ordinary
    readiness in the tracker, and one machine admission. This holds however the run was opened and whether or not
    the lane is paused. A coordinator may plan and prepare a proposal; dispatch waits. A report-only review run is
    not engineering dispatch: it rides the admission of the exact work run it reviews (section 7.2).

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

This section says how a programme opts in and how it leaves, how the scope never touches Linear, and how a rollback
never reaches a build that would dispatch scoped work without an admission.

### 4.1 The opt-in

- **The unit is one programme in one project** (Q1). A `tracker_scope` row names the project, the programme slug, the
  space and its initiative, and the scope's state: `on`, `off` or `retired`. No row, or a `retired` one, means
  today's behaviour.
- **Who sets it.** The operator, at Settings → External tracker, through a session-gated door. No session can set it.
- **The key's grant is checked here.** Saving the key only stored it. At opt-in, when the space is named, ccrc reads
  the key's self-description and `grantVerdict` requires it to match exactly (section 10), or the door refuses with
  `tracker-key-refused`.
- **It comes first.** The operator names the programme before its first plan write. The door refuses with
  `scope-not-new` a programme that already has a plan, a run, a Linear binding or a retired scope.
- **No Linear key, enforced.** The door refuses with `scope-has-linear-key` a project that has a Linear team key.
  While a scope is `on` or `off`, the routes that set a project's team key (`POST /api/linking/confirm` among them)
  refuse that project, and the team-link pass, `POST /api/linking/suggest` and the Overlord gate skip it. The pilot
  changes no team key on any existing programme's project; it never removes one to make room.
- **Only where the rollback fence stands.** The door refuses with `tracker-fence-missing` unless this box's install
  records the fence of section 4.3 (a word in `~/.ccrc/ccrc-caps`). So a scope never exists on a box whose update
  tooling would not fence it.
- **Never during a build move.** The door holds the box's update lock while it commits the scope row. It refuses with
  `tracker-update-in-progress` while an update or rollback holds that lock, and with `tracker-update-lock-unmeasured`
  when the lock cannot be taken for any other reason (section 4.3).
- **Turning it off.** Off is requested at the same door and sets the state to `off`. From then on the pickup pass
  takes no new inbound item and ccrc admits no new engineering dispatch for the scope. Only bindings with a live
  dispatched run hold the drain: a run dispatched and not yet merged or abandoned, one waiting at `awaiting-review`
  included. Their evidence is still sent, and a report-only review of such a run may still be dispatched (section
  7.2), so off never strands a run that waits for its review. When the last of them ends, every other open binding is closed locally
  with the reason `scope-off`, sending nothing, and the scope is drained. A pending draft is withdrawn or surfaced to
  the coordinator as section 6 says, and its fate is still followed after the drain (below). New inbound items cannot
  hold the drain open. Nothing moves to Linear.
- **Off keeps the exclusion.** The row stays, with state `off`, after the drain. `trackerScopeOf` answers `off`, and
  every Linear path skips or refuses `off` exactly as it does `scoped` (section 11). So no build, this one or a later
  one, can reclassify the pilot's work as unscoped and pick it up through the Linear sync or the team-link pass. The
  rollback fence of section 4.3 holds while the row is `off` too.
- **Retirement is the operator's separate act.** Only the operator ends the exclusion, at the same door, behind the
  account gate with step-up, and only on a drained `off` scope. The door refuses with `scope-not-drained` while any
  run of the programme is live, any binding is not terminal, or any receipt (proposal, withdrawal, admission or
  evidence) is pending or unknown. It refuses with `scope-draft-pending` while any draft of ccrc's can still file.
  The refusal lists those drafts.
- **A settled receipt is not a settled draft.** A proposal receipt settled as submitted means the tracker holds the
  draft. A person can still approve it, and filing can still make an item. Every binding that sent a draft, dropped
  ones included, records the draft's fate in `draftState`. A `Held` replacement sent nothing, so it has none:
  - `pending`: the draft was submitted and can still file, an approved draft that filing has not yet made an item
    of included;
  - `withdrawn`: a withdrawal was settled;
  - `rejected`: the receipt read's draft-fate field says the tracker turned the draft down;
  - `filed`: a scoped work read found an item carrying its exact source id;
  - `unknown`: the fate cannot be read.

  Only `withdrawn`, `rejected` and `filed` are settled. While the scope is `off`, the outbound lane keeps reading the
  fate of every `pending` or `unknown` draft. It reads the fate through two of the five call kinds, and no sixth: the
  receipt read's current draft-fate field, and a scoped work read by the exact source id (section 9). Only that
  lookup's positive answer proves `filed`. A missing item never proves `rejected`, and a fate that cannot be read
  stays `unknown`, which holds retirement with `scope-draft-pending`. It withdraws each draft it may, under the serialisation of section 6. Every draft it cannot settle
  that way is surfaced: once to the coordinator, and in the retirement refusal. Such a draft is resolved by the
  tracker's own approval or rejection. An item filed from it after off is the tracker's. ccrc attaches nothing to it
  and dispatches nothing for it.
- **Retiring.** Retirement sets the state to `retired` and records who and when. It writes nothing
  to Linear, sets no team key and moves no work. From then on `trackerScopeOf` answers `not-scoped`, the bindings,
  revisions and receipts stay as history, and the rollback fence no longer counts the row. Any later move of the
  programme's work to Linear is a separate act of the operator's, outside this spec.

```mermaid
stateDiagram-v2
  state "on" as On
  state "off, draining" as Draining
  state "off, drained" as Drained
  state "retired" as Retired
  [*] --> On: operator opts in
  On --> Draining: operator requests off
  Draining --> Drained: last live run ends, other bindings closed locally
  Drained --> Drained: a pending draft withdrawn, rejected or filed
  Drained --> Retired: operator retires the scope, no draft can still file
  Retired --> [*]
```

*Figure 2. A scope's states. Every Linear skip and the rollback fence hold in `on` and in both `off` states. Only the
operator's retirement ends them. It is allowed only once nothing of the scope is live or pending and no draft of
ccrc's can still file.*

### 4.2 The tracker lane pauses; it never falls back

The tracker lane (the pickup pass, the outbound lane and the admission call) pauses by itself when the tracker is
unreachable, the key is missing or unreadable, or the key's grant cannot be verified or is broader than expected. The
paused fact is one `tracker_lane` row per scope, with its cause, written only by `TrackerStore`. The opt-in stays
recorded. Bindings stay as they are, scoped engineering dispatch is refused with the cause, and the console shows it.
A report-only review, which makes no tracker call, is not held by a pause (section 7.2). When the
cause clears, the lane resumes from its receipts and mails the coordinator once.

A pause never sends the scope to Linear. `trackerScopeOf` answers `not-scoped`, `scoped`, `off` or `unreadable`. The
Linear sync and the Linear verbs treat `off` and `unreadable` as `scoped` for the programme they are asked about, so
they skip it. Engineering dispatch refuses all three (section 7.2); the one exception is the report-only review of
an already-admitted work run during the off drain, which section 7.2 allows and an unreadable scope or the floor build
still refuses. A missing or unreadable tracker key changes nothing on the
Linear side.

**Zero Linear traffic, and where the proof applies.** The proof covers the pilot's isolated scope: a programme in a
project with no Linear team key, which the opt-in door and the key routes keep that way. Every shipped build leaves a
project with no team key untouched (hierarchy §13). The team-link pass links a project only on at least
`TEAM_LINK_MIN_IDS` Linear ids attached to its work, and the scope's work carries tracker binding ids, which are not
Linear ids. So even a build that did not know the scope would have no Linear target for it. This is defence in
depth. The guarantee that no such build runs while a scope exists is the fence of section 4.3. *Footing: sourced for
the team-key rule; judgement for the team-link count, which the plan re-measures.*

### 4.3 Rollback: a guard floor, and a fence before an older build starts

An older build reads coord.db as-is (rule 3 of the migration rules) and does not know an admission it cannot make.
So the guarantee is in two parts: a floor build that itself refuses, and a fence that keeps every door above it.

**The guard floor.** It is the first release that a door may roll back to while a scope exists. It ships, together
and at least one release before the opt-in door can be used:

- `trackerScopeOf`, with its four answers;
- every Linear skip and refusal of section 11;
- **the dispatch guard**: `decideDispatch` refuses every dispatch, of any run kind, for any programme
  `trackerScopeOf` answers `scoped`, `off` or `unreadable`, unless the build carries the rules of section 7.2: an
  engineering dispatch consumes a current admission in its dispatch transaction, and a report-only review rides an
  admitted work run. Neither rule has an exception, on any build, for a `Proposed` ticket or any other run. The floor
  build makes no admission call and carries no review rule, so it refuses every such dispatch, a review run's
  included, with `tracker-admission-unsupported`. It never skips Linear and then dispatches;
- the rollback fence below, with its lock, and the release's guard word.

**The fence, before an older binary starts.** While any scope row is `on` or `off`, every way of moving the server
box to another build checks the target first and refuses one below the guard floor, with `below-tracker-guard`,
before it stops the running build or touches its tree:

| Door | Early refusal (no lock) | The binding check, under the update lock |
|---|---|---|
| `ccrc rollback`, by hand or `--detach --from pwa` | — | `cmd_rollback`, immediately before it flips to a kept tree or installs a downloaded one |
| `ccrc update --to <tag>`, with or without `--downgrade` | beside the floor check after `_upd_resolve`, before any download | `cmd_update`, on the verified tree, immediately before the backup step and the install |
| `ccrc rollout [--to]` | its preflight's `ccrc update --check` reports `below-tracker-guard` for the server box, and the rollout refuses before moving any box | the server box's own `ccrc update --to`, as above |
| The console's `POST /api/updates/apply` and `POST /api/updates/rollback` | `dispatchNode` refuses with `why: 'below-tracker-guard'` (the route's `409`) | the node's own `ccrc`, as above |
| The watchdog's `ccrc rollback --from watchdog` | — | `cmd_rollback`, as above; see below for what the watchdog does then |
| The automatic restore, `--from restore` | — | `_upd_restore`, before any arm, under the lock its update already holds |
| `deploy/deploy.sh`, the fallback | — | its server arm takes the same lock (new), then checks the working tree's own `build.json` immediately before it replaces the tree and restarts the server |

Unlike the box's version floor (`~/.ccrc/floor`), the guard floor has no bypass: not `--downgrade`, not `--force`,
and not `--from restore|rollback|watchdog`.

**One lock orders the opt-in and every build move.** An early refusal can see no scope and still be followed by an
opt-in before the build changes. So the check that counts is the one made under one shared lock: the box's existing
update lock, `~/.ccrc/update.lock`, an exclusive `flock` taken with `-n`.

- Every build-move door already holds the lock for the whole of its move: `cmd_update` and `cmd_rollback` take it
  first, and the restore child runs under its parent's. `deploy.sh`'s server arm takes it too, which is new.
- Under the lock, each door reads the scope rows again, immediately before the step that changes the build (the flip
  of `~/ccrc`, or the install of the tree). That read is the binding check, and it keeps the lock until the move ends.
  The early refusals in the table only save a download or a round trip.
- The opt-in door takes the same lock, without waiting, through a small holder process. It commits the scope row
  while holding the lock, and releases the lock after the commit. It refuses with `tracker-update-in-progress` while
  a move holds the lock. When the lock cannot be taken for another reason (no `flock`, or the file cannot be opened),
  it refuses with `tracker-update-lock-unmeasured`, so it fails closed.
- So the order is total. Either the opt-in commits first, and the move's check under the lock reads the row and
  refuses. Or the move holds the lock first, and the opt-in is refused until the move has ended. Then the build that
  answers the opt-in is the moved one, and the opt-in's own fence-word check applies to it.

This picks the box's existing update lock over a new coord.db row. That lock already spans a whole move, the restore
child included, and it outlives the server process the move stops. A coord.db row would need its own stale-holder
rule for a move that dies mid-way.

```mermaid
sequenceDiagram
  participant O as Opt-in door (server)
  participant L as update.lock
  participant M as Build-move door
  participant DB as coord.db
  M->>DB: early refusal, no lock: no scope seen
  O->>L: flock -n, taken
  O->>DB: commit the scope row
  O->>L: release
  M->>L: flock -n, taken, held for the whole move
  M->>DB: binding check, immediately before the build changes
  DB-->>M: fenced, target below the floor
  M-->>M: refuse below-tracker-guard, nothing changed
  Note over O,M: had the move held the lock first, the opt-in would answer tracker-update-in-progress
```

*Figure 3. An opt-in that races a build move. The move's early read saw no scope, but its binding check under the
update lock sees the committed row and refuses. Either order ends with no scope on a build below the floor.*

**How the floor is carried.** In two places, and the fence refuses unless both pass:

- **Release metadata.** From the guard floor on, the release build stamps a guard word into `build.json`. The fence
  reads it from the target itself: a kept tree's `build.json` for a flip, the verified tarball's for a download. A
  target without the word is below the floor. A word, not a version number, as the update design's capabilities are.
- **coord.db.** Each scope row records `guardFloor`, the floor's tag, written at opt-in. The update tooling reads the
  scope rows through a small read-only reader beside `deploy/backup-coord.mjs`, which answers `none`,
  `fenced <guardFloor>` or `unreadable`. With `fenced`, a target tag that sorts below `guardFloor` is refused before
  any download.

An `unreadable` answer refuses too: the fence fails closed. A box with no coord.db, or with no `tracker_scope` table
yet, answers `none`, since no scope can exist there. A `retired` row does not count. The fence binds a `server` or
`both` box, where coord.db and the dispatch decision live. A fleet-role box makes no dispatch decision, so its
moves are not fenced; `ccrc rollout` still refuses as a whole when the server box would refuse.

**The installed build stays at or above the floor.** While a scope row is `on` or `off`, the build installed on the
server box is at or above the guard floor. The opt-in needs the fence's word, which only a build at or above the
floor records. After that, every door that moves the build is fenced under the lock. Only a hand move (below) can
break this.

**The watchdog.** When its re-measurement calls for a rollback and the only target is below the guard floor, the
watchdog does not roll back. It writes `update.json` `failed` with the sentence `watchdog: not rolled back; <tag> is
below the tracker guard floor <guardFloor> while a tracker scope exists`, which the inventory and the update screen
show. It sends the operator a push through the box's notify hook, and the operator decides. The design does not
count on a failing server being unable to dispatch: a probe can fail while the server still serves some requests,
and a restarting unit can serve between failures. What stops dispatch is the guard of the build that stays installed.
By the invariant above that build is at or above the floor, so whether it is up, half up or restarting, every scoped
engineering dispatch it makes must consume an admission in its dispatch transaction, and every review run must ride
an admitted work run (section 7.2), or it is refused. The watchdog
also checks that the build it leaves carries the guard word. If it does not, the build was moved by hand, and the
sentence and the push say so.

The watchdog does not raise the coordination pause instead. That pause stops every programme's dispatch, unscoped
work included. It lives on the fleet box, behind its own operator door. And it would make the watchdog a second
automatic writer of a switch whose writer is the operator. The guard already refuses exactly the dispatches at risk,
and nothing else.

The automatic restore returns to the build that ran when the update began. That build was installed under the
invariant, so a restore cannot meet a below-floor target. If it ever does, it stops the same way, and the guard of
the build left in place still holds.

**Outside the guarantee.** A box moved by hand outside the tooling is the operator's act, and nothing in an older
binary can refuse to start: copying a tree, repointing `~/ccrc` by hand, starting a checked-out tree, or restoring a
coord.db snapshot from before the opt-in. For those there is a detector, not a guarantee: the first start of a
current build reconciles from the receipts, and mails the coordinator and pushes the operator about any scoped work
run marked dispatched with no consumed admission, and any review run whose work run has none. The detector never makes such a dispatch acceptable.

### 4.4 Opt-out stays today's behaviour

1. **One reader.** `trackerScopeOf` is the only place any code asks. Its `not-scoped` arm is today's code path, and a
   `retired` row answers `not-scoped`.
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
| Proposal source id | ccrc | `proposal:<workBindingId>`: opaque to the tracker, under the configured scope and source namespace. The `workBindingId` is the proposed ticket's own binding, reserved before the call, never its parent item's. Stable across exact retry and recovery, and never reused for a different filing intent (section 5.3) |
| `TrackerWorkItem` | the tracker | A read: scope, `trackerItemId`, `workRevision`, the eligibility answer, and a bounded brief input. Not a selection and not a mutation |
| `DispatchAdmission` | ccrc asks, the tracker answers | The automatic check inside ordinary dispatch: scope, `trackerItemId`, `workBindingId`, `expectedRevision` (the revision the brief was written for), `dispatchAttemptId`, operation id. An `admitted` answer carries `admittedAt`. The verdict's window is counted on ccrc's monotonic clock from the operation's first send, and never restarts (section 7.2) |
| `OperationReceipt` | both | One admission, proposal, withdrawal or evidence call and its outcome: scope, kind, operation id, a payload digest the receiver verifies, the identity and revision it applies to, outcome. Immutable once settled: the receipt read of a proposal answers the draft's current fate in a separate field, never in the receipt (section 9) |

One migration entry, the next free one (the plan re-measures it with
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`), adds five tables:

| Table | Key columns | Notes |
|---|---|---|
| `tracker_scope` | `project`, `programme` (primary key), `space`, `initiative`, `contractVersion`, `state` (`on`, `off`, `retired`), `guardFloor`, `offRequestedAt`, `offDrainedAt`, `retiredBy`, `retiredAt`, `setBy`, `setAt` | The opt-in, as the key described it. Never deleted: a `retired` row is history (section 4.1) |
| `tracker_lane` | `programme` (primary key), `paused`, `cause`, `since` | The lane's paused fact. One writer: `TrackerStore` |
| `tracker_bindings` | `id` (the `workBindingId`), `programme`, `planKey`, `itemId` (unique once known), `state`, `latestRevision`, `takenRevision`, `runRevision`, `recorded`, `failedReason`, `replaces`, `draftState` | One row per item. `recorded` turns true when the tracker first records the binding. For a proposed ticket, `replaces` names the binding whose draft it replaces, and `draftState` is its draft's fate (section 4.1) |
| `tracker_revisions` | `bindingId`, `revision` (primary key together), `digest`, `briefInput`, `source`, `seenAt` | The bounded brief input per revision, with where it came from. Never updated |
| `tracker_receipts` | `operationId` (primary key), `scope`, `kind`, `payloadDigest`, `bindingId`, `revision`, `runId`, `attemptId` (unique), `outcome`, `result`, `admittedAt`, `sentAt`, `firstSendMono`, `firstSendProcess`, `settledAt`, `retiredAt` | Every admission, proposal, withdrawal and evidence call, journalled before it is sent. `firstSendMono` and `firstSendProcess` are the monotonic reading and the server process's identity at the first send, written once and never moved by a retry or recovery; `sentAt` is wall time, for display only. A unique index on `runId` over admission rows not yet consumed or retired allows one open attempt per run |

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
- **One source id, one filing intent.** The draft's payload is fixed when its receipt is journalled. An exact retry
  or a recovery sends the same source id with the same payload. A changed payload under an old id is refused locally
  with `operation-conflict`, and the tracker refuses it as `conflict`. A genuinely new filing intent, a ticket the
  coordinator adds, always gets a new binding and a new source id.
- **A replacement never competes with the draft it replaces.** When the coordinator changes a proposed ticket before
  approval, the change is a replacement of the same work. ccrc reserves a new binding and a new source id for it,
  with `replaces` naming the old binding, and holds it (`Held`): nothing is sent for it yet. The old draft is resolved
  first, by a withdrawal under the serialisation of section 6:
  - **the withdrawal settles as withdrawn:** the old binding is dropped, and only then is the replacement's draft
    sent and its binding moved to `Proposed`;
  - **the outcome is uncertain:** the replacement stays held, and the coordinator is told once. It is sent only if
    the withdrawal later settles as withdrawn;
  - **the withdrawal is refused because approval won, or the tracker does not offer withdrawal:** the replacement is
    dropped unsent. The old binding stays `Proposed`, and its item is attached if filing makes one. The coordinator is
    mailed with the change it wanted, so it can act once the item exists.

  ccrc never sends a second draft that could file the same work while the first one still can.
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
  [*] --> Held: coordinator changes a proposed ticket, replacement reserved, not sent
  Held --> Proposed: old draft withdrawn, replacement sent
  Held --> Dropped: approval won, no withdrawal offered, drop, or scope off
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
  Proposed --> Dropped: plan drops the ticket, replaced after withdrawal, or scope off
  Failed --> Dropped: plan drops the ticket, or scope off
  Done --> [*]
  Dropped --> [*]
  Closed --> [*]
```

*Figure 4. A work binding's states, all kept in ccrc. Only `Planned`, an item attached and taken, goes through
admission: `Inbound`, `Proposed` and `Held` are never dispatched. Every waiting state has an exit on a refusal or a
conflict and an exit by drop, so no binding can wedge. A newer revision while `Running` keeps the state and mails the
coordinator.*

- `bindingStep(state, event)` in `policy.ts` decides every move. A table test lists every pair, and a second test
  asserts every non-terminal state reaches a terminal one.
- **`Failed`** records why in `failedReason` and mails the coordinator. ccrc resends nothing. The coordinator takes
  the current revision again, or drops the ticket. A failed proposal has no item, so its only way on is a drop.
- **A `Proposed` or `Held` ticket is not dispatchable.** It has no canonical item, so its dispatch is refused with
  `tracker-item-unbound`. That holds while the lane is paused too, and in the window after filing approval made the
  item but before ccrc attached it. The coordinator may plan the ticket and prepare its brief. Dispatch waits until
  the item is attached, taken and ready, and then goes through admission like any other.
- **Evidence failures do not move a binding.** A refused or conflicting evidence call settles its receipt as such and
  mails the coordinator; the run goes on.
- **Dropped and abandoned send no cancel.** An abandoned run sends its run evidence. A dropped ticket sends nothing,
  except that a dropped `Proposed` ticket's unapproved draft is withdrawn where the tracker allows it (section 6). A
  filed item stays as the tracker holds it.
- An item closed, deleted or made ineligible in the tracker is mail to the coordinator. The coordinator drops the
  ticket or ends the run. ccrc does neither by itself.

## 6. ccrc → tracker: proposals and evidence

This section covers everything ccrc sends besides the admission. It is the outbound lane, driven by the same events
as Linear's sync. It sends nothing else.

- **Proposals.** When the coordinator adds a ticket with no item, the lane sends one scoped draft with the stable
  source id, `proposal:<workBindingId>` (section 5.2). Title and body pass the `tracker-egress` redactor and the
  public-text check (hierarchy §6.1) first. A lost reply is recovered by the same source id and the same payload. A
  change to a proposed ticket is a replacement, held until the old draft is withdrawn, and never a replay (section
  5.3). In the pilot there are no automatic tickets for run-less PRs.
- **Filing is the tracker's, with a person's approval.** The key can submit a proposal; it cannot approve one. A
  person in the tracker approves the exact draft and the exact steps before the canonical item is created. One
  approval may cover a bounded set of exact steps shown together, never a standing approval for whatever the key
  sends later. When the approved filing runs, it asks for no second approval. This is the one filing difference from
  Linear's follow-ups. It is not a per-brief or per-dispatch approval. It holds back only the follow-up's own
  dispatch, as Linear's filing does: the dispatch waits for the item (section 7.2). Standing automatic filing would
  be a change to the tracker's approval model, and is out of scope for the pilot.
- **Withdrawing a pending draft.** When a `Proposed` ticket leaves ccrc's plan (a drop, a replacement, or the scope's
  off), the lane may withdraw that draft. The withdrawal is narrow:
  - it is part of the proposal capability, not a cancel or a general write, and it applies only to ccrc's own exact
    draft that no person has approved yet;
  - the tracker serialises it against approval. If the withdrawal comes first, the draft can no longer be approved.
    If the approval comes first, the withdrawal is refused, even when filing has not yet written the item;
  - it is a receipted call (`withdraw:<bindingId>`, section 9). Its receipt and the tracker's audit result are kept;
  - an ambiguous submission or withdrawal is reconciled by its receipt before anything else is sent for that draft.

  The tracker advertises the withdrawal in the key's self-description only where it is atomically ordered against
  approval and scoped to the caller's own unapproved draft (section 10). When it is not advertised, ccrc sends no
  withdrawal: it mails the coordinator that the draft is still pending at the tracker, and the draft stays the
  tracker's to approve or reject. A refused withdrawal (approval came first) is mail to the coordinator too. After a
  drop, the item that filing then makes is the tracker's: ccrc attaches nothing to the dropped binding, and dropping a
  ticket has no authority over a filed item. After a replacement that lost to approval, the old binding was never
  dropped, so its item is attached as usual (section 5.3). Either way the draft's fate is recorded in `draftState`, from the receipt read's draft-fate field and the lookup
  by source id (section 9).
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

An L4 timer, every 60 s by default, runs only while the scope is `on` and the lane is not paused. (While the scope
drains after off, the outbound lane still reconciles receipts and sends the live runs' evidence.) It reads the scope's `TrackerWorkItem` records, its groups and milestones, the items that carry a ccrc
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
carries `trackerRevision`, the revision the brief was written for.

**Engineering dispatch.** A dispatch is engineering dispatch unless its run is a review run: `kind` `review`, with
`reviews` naming the work run it reads, both set when the run is opened (design 2026-09-14). A run of kind `work` or
`unknown` is engineering dispatch, so a run that cannot be classified meets the full rule.

**The rule.** Every engineering dispatch of a scoped programme needs three things, or it is refused:

- a binding to a canonical tracker item, attached and taken (`Planned`);
- the item's ordinary readiness in the tracker (section 7.1);
- one machine admission, consumed in the transaction that marks the run dispatched.

It holds however the run was opened: from a plan ticket, a bare run row, or a wave the coordinator opened by hand. It
holds whether or not the lane is paused. A `Proposed` or `Held` ticket, an item filed but not yet attached, and a run
with no ticket all lack the first, so each is refused with `tracker-item-unbound`. There is no local-work exception.
A coordinator may plan the ticket, prepare a proposal and write the brief; dispatch waits.

**What it does not add.** No per-brief approval, no dispatch tap, no new setting. The three conditions are checked
by machine inside the ordinary dispatch route, and the readiness is the tracker's own workflow. Linear's dispatch
waits for its issue too (section 1). Unscoped work is unchanged: it never meets this rule.

**A report-only review rides its exact admitted work run.** A review run is not engineering work on the item. It
reads the work run's branch in its own worktree and mails one report, as review runs already do.

- **Its parent is exact.** The parent is the work run its `reviews` names. It must be of the same programme and must
  have consumed an admission in its own dispatch transaction. A review whose parent is a run of another programme, a
  run with no consumed admission, or no run, is refused with `tracker-item-unbound`.
- **It takes everything from that run, never from the caller.** Its scope, binding and revision are the work run's,
  as its consumed attempt recorded them. A scope, binding or `trackerRevision` in the review's own dispatch body is
  not read.
- **It makes no admission call and has no engineering authority.** It sends no admission and consumes none. Nothing
  it does moves the binding. Its one output is its report, which reaches the tracker as the work run's `review`
  evidence when the review closes (section 6).
- **While the scope is on**, such a review is dispatched like any review run. A paused lane does not hold it, since
  it makes no tracker call (section 4.2).
- **Its evidence is never dropped or redirected.** When the lane is paused, the review's `review` evidence is queued
  durably on that exact work run and kept through the off drain, then delivered when the lane resumes on a verified
  key. It is never discarded, never sent for another run and never sent to Linear.
- **While the scope is off and draining, on a drain-capable build**, it is the one dispatch the scope still allows:
  the read-only review of an already-admitted work run that still holds the off drain (section 4.1), a run waiting
  at `awaiting-review` among them. So turning off never strands a run waiting for its review. A review of a work
  run that no longer holds the drain is refused with `tracker-scope-off`, and once the scope is drained every
  dispatch is.
- **No other exception.** With the scope `unreadable`, a review is refused with `tracker-scope-unreadable`, as every
  dispatch is. On the guard floor build, which has no review rule, it is refused with
  `tracker-admission-unsupported` (section 4.3). A drain-capable build is one that carries the rules of this
  section, from W4 on (section 12). The floor build is not one.

For every run of a scoped programme, `decideDispatch` (`server/src/coord/dispatchDecide.ts#decideDispatch`) keeps
its five steps and their order, and the route adds one call and one step. It is not a second route and not a
person's act.

1. **`request`**, as today, plus these refusals:
   - an engineering run whose ticket is not bound to an attached, taken item, or a review run whose parent is not an
     admitted work run of the programme (`tracker-item-unbound`);
   - a bound ticket's body without `trackerRevision`, for an engineering run (`tracker-revision-missing`);
   - a brief with a fence-breaker (`brief-fence-breaker`);
   - any engineering run of a programme whose scope answers `off`, and any review run there except one of a work run
     still holding the off drain (`tracker-scope-off`);
   - any run of a programme whose scope answers `unreadable` (`tracker-scope-unreadable`).
2. **`admit`**, as today: the pause markers and the caps. Every local check that can refuse runs before the tracker
   is called.
3. **The admission call**, for an engineering run only. A review run skips this step and the next. `attemptNext`
   decides first. If the run has an open attempt, its receipt is reconciled and
   that attempt is reused or settled; ccrc never sends a new operation id while an earlier one is unknown. Otherwise
   a new attempt is reserved, with `expectedRevision` set to the body's `trackerRevision`, and the one call is made
   through the rate service's admission lane, bounded by its deadline.
4. **`tracker-admitted`**, a new step: the settled verdict must be `admitted`, within its validity window, and
   `expectedRevision` must still equal `latestRevision`. It compares against the brief's revision, never against
   `takenRevision`.
5. **`before`, `bind`, `resume`, `act`**, as today.
6. **Consume.** `CoordStore#dispatchRun`, the one transaction that moves the run to `dispatched`, before the brief
   is sent, is the final check. In that transaction it checks again:
   - that the verdict is inside its window;
   - that the scope still answers `scoped`;
   - that the scope's lane is not paused, as `tracker_lane` records it locally;
   - that `expectedRevision` still equals the latest known revision;
   - that the attempt has not been consumed.

   Then it consumes the attempt. `TrackerStore` writes coord.db through the same
   handle, and its in-transaction write is called inside that `tx()`, the way
   `server/src/coord/overlordAuthorityJournal.ts#txWithAuthorityReceipt` joins a journal append to its caller's
   transaction. Any failed check refuses the whole transaction, so the run stays undispatched. A verdict that expires
   between the earlier steps and this transaction launches nothing. A failed or unmeasurable expiry check refuses;
   it never admits. The brief is sent only after that transaction commits.

   For a review run, which consumes nothing, the same transaction checks its ride again instead: that its work run's
   admission was consumed, and that the scope answers `scoped`, or `off` with that work run still holding the drain.
   Either failing refuses the transaction. A paused lane does not refuse it, since a review makes no tracker call.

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
  D->>S: one transaction: window, scope, lane pause, revision and single use checked again, a-1 consumed, run marked dispatched
  D->>F: send the brief
  Note over S,T: the outbound lane then sends dispatch evidence
```

*Figure 5. The automatic admission at dispatch. No person acts. Local checks run before the tracker is called, and
the attempt is consumed in the same transaction that marks the run dispatched, after the window, the scope, the
lane's pause, the revision and single use are checked once more. The brief is sent only after that commit.*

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
- **A verdict has a validity window of 120 s**, agreed with the tracker side. ccrc counts it from its own first
  send of the admission, which is never later than the tracker's admission, so ccrc's count never outlasts the
  tracker's. It never restarts: not on an exact retry, not on a resend after an `absent` receipt read, and not on a
  receipt recovery. Past the window the verdict is retired. A receipt recovered after the window tells ccrc the
  outcome; it is not permission to queue now.
- **Elapsed time is monotonic.** At the first send ccrc journals `firstSendMono`, a reading of the server process's
  monotonic clock, with `firstSendProcess`, that process's identity. Elapsed time is that clock now minus that
  reading, in the same process. The wall clock (`sentAt`) is never used for the window, so a wall-clock change moves
  nothing. When elapsed time cannot be established, the attempt recovers its outcome only and never admits. That
  happens after a server restart, because the process differs, and when either field is missing or unreadable. The
  next dispatch needs a new admission.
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
| `admitted`, but past its validity window, at any step or in the transaction | Retired as expired | Refused `tracker-verdict-expired`. No launch. The next dispatch needs a new admission |
| `admitted`, but elapsed time cannot be established (a restart, or a missing reading) | Outcome recorded, retired unused | Refused `tracker-verdict-expired`. Never admitted on doubt |
| `admitted`, then the lane is paused before the transaction | Retired, unused | Refused `tracker-admission-pending`. No launch |
| The ticket has no attached, taken item (`Proposed`, `Held`, filed but not attached, or no ticket) | No call | Refused `tracker-item-unbound`, paused lane or not |
| An engineering run with the scope `off`, or any run with it `unreadable`, at any step or in the transaction | Retired, unused, or no call | Refused `tracker-scope-off` or `tracker-scope-unreadable` |
| A review run of a work run that consumed an admission, scope `on` | No call | Dispatched. Scope, binding and revision are the work run's |
| A review run of a work run still holding the off drain, on a drain-capable build | No call | Dispatched, so the drain is never stranded at `awaiting-review` |
| A review run of another programme's run, of a run with no consumed admission, or of no run | No call | Refused `tracker-item-unbound` |
| A review run with the scope `off` and its work run out of the drain, or the scope drained | No call | Refused `tracker-scope-off` |
| The build is the guard floor, which makes no admission and has no review rule | No call | Refused `tracker-admission-unsupported` for every run, review runs included (section 4.3) |
| `stale` or `ineligible` | Settled refused | Refused with that word |
| No answer, or an unreadable one | Pending, uncertain | Refused `tracker-admission-pending`. The next dispatch reconciles this attempt by its original receipt first |
| The tracker is unavailable or the lane is paused | Pending, or not sent | Refused `tracker-admission-pending`. Fail closed. The coordinator gets mail when the lane resumes or the receipt settles |

Unscoped work never makes the call, and never meets the rule above.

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
| `verdict-expired` | An admitted verdict passed its validity window, or its elapsed time cannot be established | Never consume it. The outcome is recorded; the next dispatch needs a new admission |

Defaults: 8 s per call, the pickup and reconcile pass every 60 s, backoff as the Linear sync's. These are defaults
the plan may tune, not settings. The 120 s verdict window is agreed with the tracker side; changing it is a change
both sides agree, not a tuning.

## 9. Idempotency and receipts

This section states the rules every admission, proposal, withdrawal and evidence call obeys. Each leaves an `OperationReceipt`,
on ccrc's side in `tracker_receipts` and on the tracker's side. Pickup reads leave none.

Before sending, ccrc records the scope, the operation id, the payload digest (SHA-256 over canonical JSON, which the
tracker verifies on receipt), the binding, the revision and any attempt, and commits that with any local reservation.
A settled receipt is committed with its local effect, in one transaction. The order of checks is fixed: scope and
identity first, then replay.

| Case | Verdict | Effect |
|---|---|---|
| Scope or identity does not match the receipt | `refused` | Refuse before any replay. Return nothing stored |
| Same id, same digest, already settled | `replay` | Return the original result, even after the revision advances or the draft's fate changes. A replayed admission still meets its window and the final check |
| Same id, different content | `conflict` | Refuse locally with `operation-conflict`. Send nothing |
| The command's revision is older than the binding's current one, and it acts on current work | `stale` | Mutate nothing. Refuse with `tracker-revision-stale` |
| No answer, or an unreadable one | `unknown` | Keep pending. Read the original receipt before any new operation on the binding |
| The tracker has no such operation | `absent` | Only now resend, with the same id and payload |
| The receipt read itself fails | `unavailable` | Distinct from `absent`. Send nothing. Read again later |

**The current draft fate, on the receipt read.** A proposal's receipt records the submission, and it is immutable: a
replay returns the original submitted result, even after a person approves, rejects or files the draft. What became
of the draft since is a separate field, `draftFate`. The authenticated receipt read answers it beside the receipt,
and only for the caller's own scoped proposal. The tracker sources it from its own checked draft record, never from
the receipt. No sixth call kind is added.

- **`pending`:** the draft can still file. An approved draft that filing has not yet made an item of is `pending`.
- **`rejected`** and **`withdrawn`:** as the tracker's checked draft record holds them.
- **`filed`:** ccrc records it only on a positive lookup: a scoped work read that finds an item carrying the exact
  source id. A `filed` field without that lookup leaves the draft `pending` until the lookup finds the item.
- **A missing item proves nothing.** Not finding an item by the source id never proves `rejected`; only the field
  does.
- **Anything else is `unknown`.** A missing, unreadable or unrecognised field, or a failed read, is `unknown`, never
  folded into a settled word. An `unknown` draft holds retirement with `scope-draft-pending` (section 4.1).

ccrc writes the answer to the binding's `draftState`, never to `tracker_receipts`. An item filed after off stays the
tracker's: ccrc records `filed` and never attaches it (section 4.1).

**Operation ids**, every field with its source:

| Kind | Id | Fields |
|---|---|---|
| Proposal | `propose:<bindingId>` | `bindingId`: the proposed ticket's own `workBindingId`. The draft it sends carries the source id `proposal:<workBindingId>` (section 5.2) |
| Withdrawal | `withdraw:<bindingId>` | `bindingId`: the same binding as the proposal it withdraws. Sent only once that proposal's receipt has settled as submitted |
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

*Figure 6. Recovering the crash between the tracker's commit and ccrc's settle. ccrc reads the original receipt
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
  the allowed set of scoped work read, dispatch admission, proposal, evidence and receipt read. The proposal grant
  comes in two forms, and both match. The tracker advertises the withdrawal only where it is atomically ordered
  against approval and scoped to the caller's own unapproved draft. Where it is not advertised, ccrc never sends
  one (section 6). No generic write, no cancel, no status grant, and no
  filing approval. A description that cannot be read is refused (`key-grant-unverified`), and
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

This section lists every Linear path the scope skips or refuses. Each reads `trackerScopeOf`, treats `scoped`, `off`
and `unreadable` alike, and ships with a test that goes red if it is removed. So every row holds while the scope is
on, while it is off, and until the operator retires it.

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
| W0 | Characterisation tests of today's dispatch, Linear sync, Linear verbs, linking routes, run JSON and routes | The pins of section 4.4 |
| W1 | L0 vocabulary, L1 deciders, the migration, `TrackerStore`, `TrackerPort` with five call kinds, `TrackerRateService`, a fake tracker | Table tests for every state, verdict, receipt and attempt case; the one-writer and one-taker censuses |
| W2 | The guard floor: `trackerScopeOf` with its four answers, every skip and refusal of section 11, the dispatch guard, the rollback fence on every door of section 4.3 with its binding check under the update lock (`deploy.sh` taking the lock), the reader beside `backup-coord.mjs`, the guard word in `build.json` and the fence's word in `ccrc-caps`. Shipped with the opt-in door refusing | Opt-out pins green; `tracker-owned`; the floor build refuses scoped dispatch; every door refuses a below-floor target under the lock |
| W3 | The key slot, `grantVerdict`, the opt-in door with its Linear-key, fence and lock refusals, off, retirement with its draft check, the deny rule. Its release is at least one release after W2's | Unverifiable and over-privileged keys refused at opt-in; slot unreadable by a session; off keeps every skip; an opt-in racing a move never leaves a scope below the floor |
| W4 | The pickup pass, eligibility, fencing, `plan take` on tracker items, revision mail, the `tracker-item-unbound` rule, the admission call with its monotonic window, `tracker-admitted` and the consume in `dispatchRun`, the review ride with its off-drain exception | Unbound, stale and ineligible refused; expired, retired and unmeasured verdicts never consumed; one run per attempt; a review in the off drain dispatched, an unrelated or unadmitted parent refused |
| W5 | The outbound lane: proposals, held replacements, withdrawals, draft fates from the receipt read's current field and the lookup by source id, attachment by source id, evidence | One draft per ticket; no replay on a changed payload; no competing replacement; a rejection read with the submission receipt unchanged; withdrawal serialised against approval; old-revision evidence is history; no status or level write |
| W6 | Skills and console, then the pilot | Section 13's list, with Linear and Jira credentials absent |

The coordinator skill's text is pinned verbatim by its test. W6 changes the pin in the same commit, as an intended
behaviour change.

## 13. Testing and proof

The acceptance list, each against the fake tracker in CI, and once against the real tracker in the pilot.

| Acceptance | Test |
|---|---|
| The loop runs with Linear and Jira credentials absent | End to end: opt-in, item read, take, dispatch, run, evidence. No Linear call |
| No person acts in ccrc | The end-to-end test raises no operator item and calls no session-gated door after setup |
| No Linear traffic for the scope | A paused lane, a missing key, an unreadable scope row and an `off` scope each leave the Linear adapter uncalled |
| No Linear key on a scoped project | Opt-in refuses a project with a team key; the key routes refuse and the team-link pass, suggest and the Overlord gate skip a scoped one |
| No Linear from a scoped session | A `ccrc-api linear` read and write from a session holding the scoped programme are both refused |
| Five call kinds only | The fake tracker refuses and the test fails on any status, level, create, approval or generic write call |
| Eligibility is the tracker's | `plan take` on a backlog item, then dispatch: refused `ineligible`. A missing or unverifiable eligibility answer never admits. A ready item meets no extra ccrc gate |
| Reading never starts work | An eligible item read yields one mail and an `Inbound` binding, and no run and no operator item |
| Unavailable is not ineligible | A failed read changes no binding; an `ineligible` answer refuses dispatch with its own word |
| The grant is checked at opt-in | Saving a key calls nothing; opt-in with a broader grant is refused |
| First bind at admission | An inbound item is not recorded at the tracker by pickup or `plan take`, only by the first admission |
| A proposal is recovered, not duplicated | Lose the proposal's reply. Restart. Assert one draft, recovered by its source id with the same payload |
| A proposal's source id is never replayed for a new intent | The source id is `proposal:` and the proposed ticket's own binding, never its parent's. Add a new ticket: a new binding and a new source id. Send a changed payload under an old id: refused locally `operation-conflict`, and the fake tracker answers `conflict` |
| A replacement never competes | Change a proposed ticket before approval: a new `Held` binding with a new source id, nothing sent for it. Settle the old draft's withdrawal as withdrawn: then, and only then, the replacement's draft is sent. Make the withdrawal's outcome unknown: the replacement stays held and the coordinator is told once. Let approval win, or offer no withdrawal: the replacement is dropped unsent, the old binding stays `Proposed`, and the fake tracker never holds two drafts for the work |
| Withdrawal is serialised against approval | Withdraw first: the fake tracker can no longer approve the draft. Approve first, before filing writes the item: the withdrawal is refused, its receipt and audit result kept, and the coordinator mailed. An ambiguous submission is reconciled before any withdrawal is sent. A filed item is never withdrawn |
| No withdrawal without the serialisation | A self-description that does not advertise the withdrawal: a drop sends no withdrawal, and the coordinator is mailed that the draft is pending. Both forms of the grant pass `grantVerdict`; a withdrawal grant wider than the caller's own unapproved draft is `key-over-privileged` |
| A crash between commit and settle resolves | Kill after the tracker records, before ccrc settles. Restart. Assert one binding, settled by receipt |
| One open attempt per run | A second reservation for the same run fails on the unique index; an unknown attempt is reconciled, never replaced |
| One run per attempt | Replay a recovered admission twice. Assert one run, and the verdict consumed once |
| Local checks come first | A paused coordination or a full cap refuses with no tracker call |
| A retired verdict is never a permit | Admit, refuse at `act`, dispatch again. Assert a new attempt and a new call |
| An expired verdict is never a permit | Recover an admitted receipt past its window. Assert the outcome is recorded and no run opens. Read the receipt again, resend after an `absent` read, and retry: the window counts from the first send each time, never reset |
| The window is monotonic | Step the wall clock back and forward by an hour inside the window: the verdict's expiry does not move. Restart the server between admission and the transaction: the outcome is recovered and no run opens. Remove `firstSendMono` or `firstSendProcess`: refused `tracker-verdict-expired`, never admitted |
| The consuming transaction is the final check | Let the verdict expire after `tracker-admitted` and before the transaction: no launch. In the same gap, turn the scope off, pause the lane, or record a newer revision: no launch in each case. Consume an attempt twice: the second is refused |
| No dispatch without a bound item | A `Proposed` ticket whose draft is pending: refused `tracker-item-unbound`, and no tracker call. A ticket whose item the fake tracker has filed but ccrc has not yet attached: refused the same. A run of the programme opened with no ticket, and one whose ticket has no binding: refused the same. Each again with the lane paused: still refused `tracker-item-unbound`, never dispatched as local work. No operator item and no session-gated door is involved in any of them |
| A review run rides its exact admitted work run | Scope `on`: a review run of a work run that consumed an admission dispatches with no admission call, and its scope, binding and revision are the work run's; a review body naming another binding or revision changes none of them. A review whose parent is another programme's run, a run with no consumed admission, or no run, is refused `tracker-item-unbound` |
| Off never strands a review | Scope `off` and draining, on a drain-capable build: a review of an admitted work run waiting at `awaiting-review` in the drain is dispatched, makes no tracker call, and the drain completes once that run ends. In the same state: an engineering dispatch is refused `tracker-scope-off`; a review whose parent is unrelated or not admitted is refused `tracker-item-unbound`; one whose parent has left the drain, or any after the drain, is refused `tracker-scope-off` |
| A paused lane keeps a review's evidence | Pause the lane, then close a review of an admitted work run: its `review` evidence is queued on that exact work run, survives a restart and the off drain, is sent once when the lane resumes on a verified key, and is never sent for another run or to Linear |
| No review exception on an unreadable scope or the floor | With the scope row unreadable, a review of an admitted work run is refused `tracker-scope-unreadable`. On the guard floor build, with a scope row `on`, `off` or unreadable, a review run is refused `tracker-admission-unsupported` |
| A paused lane refuses scoped engineering dispatch | Pause the lane, then dispatch a `Planned` ticket: refused `tracker-admission-pending`, no call. Pause it between admission and the transaction: no launch. A review of an admitted work run is still dispatched, with no call |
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
| Turning off cannot be held open | Request off, then add a new eligible item. Assert no new binding, and the drain completes when the last run ends |
| Off keeps every Linear skip | After off and after the drain, every path of section 11 still skips or refuses the programme, the team-key routes still refuse its project, and the Linear adapter is never called. The row stays, with state `off` |
| No reclassification after off | A drained `off` scope: `trackerScopeOf` answers `off`, never `not-scoped`; the Linear sync, the team-link pass and suggest take none of the programme's work |
| Retirement is only the operator's act | Retirement is refused from a session, without step-up, and with `scope-not-drained` while a run is live, a binding is not terminal or a receipt is pending. No automatic path writes `retired` (a census of its one writer). Retirement calls no Linear adapter and sets no team key |
| A draft's fate never rewrites its receipt | Have the fake tracker reject a submitted draft: the receipt read returns the original submission, its digest and outcome unchanged, with `draftFate` `rejected`; ccrc's `tracker_receipts` row is unchanged and the binding's `draftState` is `rejected`. Approve without filing: `pending`. Drop the item from the work read: never `rejected`. A `filed` field with no item found by the source id: still `pending`. An unreadable field: `unknown`, and retirement refused `scope-draft-pending` |
| Retirement waits for every draft that can still file | Drop a `Proposed` ticket whose submission receipt is settled, with no withdrawal advertised: the binding is `Dropped`, its `draftState` is `pending`, and retirement is refused `scope-draft-pending`, naming the draft. Set the fate read to fail: `unknown`, still refused. Have the fake tracker reject the draft, or file it: retirement then succeeds, and ccrc attaches and dispatches nothing for the filed item. With withdrawal advertised: the drain withdraws the draft, and retirement succeeds once the withdrawal settles |
| The guard floor build refuses scoped dispatch | On the W2 build, with a scope row `on`, `off` or unreadable, every dispatch of the programme, review runs included, is refused `tracker-admission-unsupported`; neither the tracker nor the Linear adapter is called |
| Every rollback door refuses a below-floor target | With a scope row `on`, then `off`, on a fixture HOME: `ccrc rollback`, `ccrc update --to` (with and without `--downgrade`), `ccrc rollout`, the console's apply and rollback through `dispatchNode`, `--from restore` and `deploy.sh`'s server arm each refuse a target without the guard word, or below `guardFloor`, before the running build is stopped or its tree touched. An unreadable answer refuses. With no row or a `retired` one, each moves as today |
| An opt-in cannot race a build move | On a fixture HOME, stop a move after its early refusal saw no scope and before it takes the update lock; commit an opt-in; let the move go on: its binding check under the lock refuses `below-tracker-guard`, nothing changed. Hold the lock as a move: the opt-in is refused `tracker-update-in-progress` and writes no row. Make the lock untakeable for another reason: refused `tracker-update-lock-unmeasured`. A guard on the binding check: delete the re-read under the lock and the first case goes red |
| The watchdog never rolls into a below-floor build | A stale report, a failing probe, and only a below-floor target: no rollback, `update.json` carries the guard sentence, and a push is attempted. With the probe failing but the server still answering, a scoped dispatch without a consumed admission is refused by the installed build's guard; the coordination pause is not raised |
| The opt-in needs the fence | Without the fence's word in `ccrc-caps`, opt-in is refused `tracker-fence-missing` |
| A hand move is detected | Mark a scoped run dispatched with no consumed admission, then start the current build: one mail to the coordinator and one push to the operator |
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
| 19 | Rollback while a scope exists | Older build dispatches, current build reconciles later; a guard floor and a fence | A guard floor that itself refuses scoped dispatch without an admission, shipped at least one release before the opt-in door; and a fence on every door that moves the server box, refusing a target below the floor before the running build stops. No bypass flag. The floor is carried as a guard word in `build.json` and as `guardFloor` in coord.db. A later reconciliation is a detector only | Agreed in design with the tracker side; the operator's answer is Q5 |
| 20 | The watchdog with only a below-floor target | Roll back anyway; stand still and count on a failing server not dispatching; stand still and raise the coordination pause; stand still and rely on the installed build's guard | Stand still, write the guard sentence to `update.json` and push the operator. What stops dispatch is the guard of the installed build, which the fence and the lock keep at or above the floor; a failing probe is not taken as proof of anything. The pause would stop unscoped work too and add a second automatic writer of an operator switch | Agreed (the tracker side verified it) |
| 21 | Turning off | Remove the row when the last run ends; keep it until retired | Keep the row as `off`, so every Linear skip and the fence hold. Only the operator's separate retirement ends them, on a drained scope with no draft that can still file, and it moves nothing to Linear | Agreed in design with the tracker side; the operator's answer is Q4 |
| 22 | Proposal source id | Ad hoc; `proposal:<workBindingId>` | `proposal:<workBindingId>`, the proposed ticket's own binding, stable across retry and recovery, never reused for another filing intent | Agreed |
| 23 | A pending draft when its ticket leaves the plan | Send nothing; withdraw it | Withdraw ccrc's own unapproved draft, inside the proposal grant. The tracker advertises the withdrawal only where it is atomically ordered against approval and scoped to the caller's own unapproved draft. Where it is not advertised, surface the draft to the coordinator | Agreed |
| 24 | Verdict window | Tunable; 120 s agreed | 120 s, counted by ccrc from its first send on its monotonic clock, never restarted on retry or recovery. Where elapsed time cannot be established, the attempt recovers its outcome only. The consuming transaction re-checks window, scope, lane pause, revision and single use | Agreed |
| 25 | An opt-in racing a build move | A recheck with no shared exclusion; a new coord.db row both serialise on; the box's update lock | The box's update lock. Every build-move door holds it for the whole move and makes its binding check under it, immediately before the build changes. The opt-in door commits the scope row while holding it, and refuses while a move holds it | Agreed (the tracker side verified it) |
| 26 | Dispatching a ticket with no tracker item | Allow a `Proposed` ticket as local work; refuse | Refuse. No scoped engineering dispatch without a bound item, its readiness and one admission, however the run was opened and whether or not the lane is paused. No per-brief approval and no dispatch tap are added | Agreed (the tracker side's ruling) |
| 27 | Changing a proposed ticket | Send the new draft at once; hold it until the old draft is resolved | Hold it. The replacement is sent only once the old draft's withdrawal settles as withdrawn. If approval won or withdrawal is not offered, the replacement is dropped unsent and the coordinator is mailed | Agreed |
| 28 | Review runs in a scope | Their own admission; ride the admitted work run | Ride the exact admitted work run. The review is report-only: its scope, binding and revision come from that run, never from the caller, and it makes no admission call and has no engineering authority. The consume rule is for engineering dispatch. While the scope is off and draining, a drain-capable build still allows the review of a work run in the drain, so off cannot strand a run at `awaiting-review`. No exception for an unreadable scope or on the floor build | Agreed (the tracker side's clause) |
| 29 | A draft's fate | A sixth call kind; the existing reads | The existing reads. A separate current draft-fate field on the receipt read, for ccrc's own scoped proposal, from the tracker's checked draft record, beside the immutable submission receipt. Approved but not filed is `pending`; `filed` only on a positive lookup by exact source id; a missing item never proves `rejected`; `unknown` holds retirement | Agreed (the tracker side's clause) |

Decisions 1, 2 and 3 follow the operator's steer of 2026-12-13. Decisions 4, 5, 9, 10, 11, 13, 14, 15 and 16 are the
tracker side's record, cross-check and answers of the same day. Decisions 17 and 18 come from the held-out review.
Decisions 19 to 24 come from the tracker side's second cross-check: 22, 23 and 24 are its confirmations, and 19 and 21
resolve the blocker it raised. Its third cross-check accepted 19 and 21 in design, confirmed 23, 24 and 27, ruled 26,
and asked for the changes recorded in 20 and 25. Its fourth cross-check verified 20 and 25 as written and set the
clauses now in 28 and 29.

## Words used here

- **Scope:** a programme opted in to the tracker: one space and its initiative. Its state is `on`, `off` or `retired`.
- **Retirement:** the operator's separate act that ends a drained `off` scope's exclusion from Linear.
- **Guard floor:** the first release a door may roll the server box back to while a scope exists. It refuses scoped
  dispatch without an admission.
- **Rollback fence:** the check on every door that moves the server box, refusing a target below the guard floor while
  a scope is `on` or `off`.
- **Update lock:** the box's `~/.ccrc/update.lock`. Every build move holds it, and so does the opt-in while it commits.
  The fence's binding check is made under it.
- **Binding:** ccrc's record that one tracker item is one piece of the programme's work. Its id is the `workBindingId`.
- **Revision:** the tracker's number for an item's material content (`workRevision`).
- **Eligible:** ready for work by the tracker's own state, as the tracker answers it. Never set by ccrc's plan.
- **Work item (`TrackerWorkItem`):** the tracker's read of an item in the scope: its revision, its eligibility and a
  bounded brief input.
- **Admission (`DispatchAdmission`):** the automatic check ordinary dispatch makes at the tracker for one attempt.
- **Attempt:** one dispatch try of one run, named by its `dispatchAttemptId`. Its verdict is consumed once, in the
  transaction that marks the run dispatched, or retired.
- **Engineering dispatch:** the dispatch of any run that is not a review run. It needs a bound item, its readiness
  and one consumed admission.
- **Report-only review:** a review run of one exact admitted work run. It takes that run's scope, binding and
  revision, makes no admission call and has no engineering authority.
- **Drain-capable build:** a build that carries the off drain and the review rule of section 7.2, from W4 on. The
  guard floor build is not one.
- **Validity window:** how long an `admitted` verdict may be consumed: 120 s from ccrc's first send, on the server
  process's monotonic clock.
- **Proposal:** a scoped draft ccrc sends for a ticket with no item, under the source id `proposal:<workBindingId>`.
  Only the tracker's filing approval makes an item of it.
- **Withdrawal:** ccrc taking back its own draft that no person has approved yet, serialised against approval.
- **Replacement:** a changed proposed ticket. Its new draft is held until the old one is withdrawn.
- **Draft fate (`draftState`):** what became of a draft ccrc sent: `pending`, `withdrawn`, `rejected`, `filed` or
  `unknown`. Only the middle three are settled. It is read from the receipt read's current draft-fate field and a
  lookup by exact source id, never from the receipt itself.
- **Filing approval:** a person in the tracker approving an exact draft, or a bounded set shown together.
- **Evidence:** typed facts ccrc sends on the bound revision: dispatch, run, review and PR.
- **Receipt (`OperationReceipt`):** the record of one admission, proposal, withdrawal or evidence call, on both sides.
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
- The tracker side's second cross-check (2026-12-13): the proposal source id `proposal:<workBindingId>`, never
  replayed for a new intent; the withdrawal of ccrc's own unapproved draft, serialised against approval, or the
  draft surfaced to the coordinator where it cannot be; the 120 s verdict window, with the consuming transaction as
  the final check.
- The tracker side's third cross-check (2026-12-13), with its changes folded in:
  - the off and rollback design of sections 4.1 and 4.3, accepted in design;
  - the window counted from ccrc's first send, on a monotonic clock, never restarted;
  - outcome only when elapsed time cannot be established;
  - a paused lane refused in the final transaction;
  - withdrawal advertised only where it is atomically ordered against approval and limited to ccrc's own unapproved
    draft;
  - a replacement that never competes with the draft it replaces;
  - retirement held while a draft can still file;
  - no scoped engineering dispatch without a bound item, its readiness and one admission, with no `Proposed`
    exception.
- The tracker side's fourth cross-check (2026-12-13): the third revision verified as matching its design, the update
  lock, the watchdog, the monotonic window, the draft reads and the refusal words included, with two clauses written
  in:
  - the consume rule is for engineering dispatch. A report-only review rides its exact admitted work run, and a
    drain-capable build still allows the review of a work run in the off drain. There is no exception for an
    unreadable scope or on the floor build;
  - a draft's current fate is a separate field on the receipt read. The submission receipt stays immutable, approved
    but not filed is `pending`, only a positive lookup proves `filed`, and an unknown fate holds retirement.
- The held-out review: no Linear key on a scoped project, enforced; no Linear verb from a scoped session; one rate
  service; the lane's paused fact in one table; the consume inside the dispatch transaction; a binding machine that
  cannot wedge; fencing of tracker text.

### Waiting on you

The joint approval is still held until the tracker side's held-out review of the pinned texts returns.

1. **Opt-in unit.** Programme or whole project? *Recommended: one programme, in a project with no Linear team key
   (the door enforces that).*
2. **The filing difference.** A follow-up the coordinator adds becomes an item only when a person in the tracker
   approves its exact draft, and it can be dispatched only after that, once the item is ready. Accept that for the
   pilot? *Recommended: yes. It adds no act in ccrc and is not a per-brief or per-dispatch approval. The coordinator
   plans and prepares meanwhile, as it waits for a Linear issue today.*
3. **Existing Linear work.** Refuse opting in a programme with a plan, runs or Linear bindings? *Recommended: yes.*
4. **Turning the scope off, and retiring it.** Off stops new inbound items and new engineering dispatch at once. It
   lets live runs finish, their reviews included, and keeps the scope excluded from Linear. Only your separate retirement act ends that, on a drained scope
   with no draft that can still file, and it moves nothing to Linear. *Recommended: yes.*
5. **The rollback fence.** While a scope exists:
   - no door rolls the server box below the guard floor, and there is no bypass flag;
   - an opt-in is refused while an update or rollback runs on the box;
   - the watchdog stands still and alerts rather than roll below the floor;
   - a move by hand outside the tooling is your act, outside the guarantee, with a detector only.

   *Recommended: yes. To go below the floor, retire the scope first.*
6. **Tracker text in a public project.** *Recommended: never in branch names, commits or PR bodies.*

**Settled in the cross-check:** a scope, binding or revision in a review run's own dispatch body is not read; the
values come from the work run's consumed attempt. A paused lane does not hold an already-admitted review; its
`review` evidence is queued durably on that work run and delivered when the lane resumes.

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
