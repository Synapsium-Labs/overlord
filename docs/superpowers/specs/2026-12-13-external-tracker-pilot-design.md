# The external tracker pilot: one opted-in programme tracked outside Linear

**Spec** · 2026-12-13 · Status: Approved (2026-12-17) on its six recommended answers · Owner: the operator · Linear: none (this spec
decides a scope that leaves Linear) · Related:
[Linear hierarchy](2026-11-10-linear-hierarchy-design.md),
[Linear automation](2026-11-30-linear-automation-design.md),
[Linear central key](2026-10-31-linear-central-key-design.md),
[Named workspaces and Linear tickets](2026-10-20-named-workspaces-and-linear-tickets-design.md),
[Architecture: DDD, Clean, SOLID](2026-08-10-architecture-ddd-clean-solid.md)

## In short

- **What this is.** For a programme that opts in, the external tracker takes Linear's place. Inside Overlord it works
  the way the Linear integration works, with no more setup and no more taps. Work that does not opt in is unchanged.
- **Setup is two acts.** Paste one tracker key in Settings, and opt one programme in. No routing map, no Linear or
  Jira account, and no fallback (section 1).
- **Tracker → Overlord.** An eligible item in the programme's space reaches the programme's coordinator as mail, the way
  an inbound Linear issue reaches the Linear owner. The coordinator takes it into its plan or closes it.
- **Overlord → tracker.** Evidence takes the place of Linear's automatic status sync. Overlord sends typed evidence
  (dispatch, run, review, PR) on the events where it would move a Linear issue. Recording evidence moves nothing: the
  item's start and its Done are the tracker's own authorised transitions, separate from the evidence. This adds no
  operator tap and no brief approval in Overlord. A ticket the coordinator adds itself goes to the tracker as a proposal.
  The plan itself stays in Overlord.
- **No person in Overlord's loop.** The coordinator writes its own briefs and dispatches through the ordinary dispatch
  route. Overlord never starts a run just because it read an item.
- **Automatic safety.** Ordinary dispatch runs its local checks, then makes one machine check at the tracker, the
  dispatch admission, and checks the revision once more in the transaction that marks the run dispatched. An edit
  after dispatch is mail to the coordinator. Every call that changes anything is journalled first and recovered by
  its receipt, so nothing is filed or started twice. A dispatched run's brief, and every piece of evidence a run
  owes, is written durably in the same commit as the event that owes it.
- **No scoped engineering dispatch without a tracker item.** Every engineering dispatch in the scope needs a binding
  to a canonical tracker item, the item's ordinary readiness in the tracker, and one machine admission. However the
  run was opened, and whether or not the lane is paused, anything less is refused. A report-only review rides the
  exact admitted work run it reviews and makes no admission of its own. This adds no per-brief approval and no
  dispatch tap (section 7.2).
- **Four honest differences from Linear, none of them an act in Overlord.** A scoped engineering dispatch waits while the tracker is
  down. An item must be ready for work under the tracker's own workflow. A follow-up becomes an item only when a
  person in the tracker approves its exact draft, so its dispatch waits for that. And while a scope exists, no door
  rolls the server box back below the guard floor, the first build that refuses scoped dispatch without an admission
  (section 1).
- **Turning it off keeps the fence.** Off stops new work and lets live runs finish, their reviews included, but the
  scope stays excluded from Linear until the operator retires it in a separate act (section 4.1).
- **What you check.** Section 1's table, the decisions in section 14, and six questions in "Waiting on you".

**Naming (2026-12-17).** The operator's steer: the product is called Overlord now, not ccrc. This revision says
Overlord in prose where it said ccrc. Command names, paths, routes and refusal words are unchanged, and nothing else
changes.

**This revision (2026-12-13).** It follows the operator's steer: "OPERATOR SHOULD NOT TAP EVERY DISPATCH AND APPROVE
EVERY BRIEF. IT SHOULD WORK IDENTICAL TO A LINEAR INTEGRATION AND NOT BE ANY MORE COMPLEX (less complex ideally,
less setup)". So the person review of briefs, the operator's dispatch tap and the keep/pause/replan decision are
gone, and what they protected is kept only as automatic checks inside Overlord. The external tracker's side then revised
its record, cross-checked the spec, and answered its two open questions (filing approval and eligibility). A held-out
review of the first rewrite is folded in too.

**Second cross-check (2026-12-13).** The tracker side confirmed three points, now written in as settled: the
proposal's source id, the withdrawal of Overlord's own pending draft, and the 120 s verdict window with its final check.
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

**Held-out review fix round (2026-12-13).** The tracker side's held-out review of the fourth revision returned
fixes, not an approval. They are written in as decisions 30 to 38, each with its witness in section 13:

- the opt-in's commit is the ordering point against the first plan write, a team linkage and a Linear pass already
  running (section 4.1);
- a rollback to the exact floor during a drain is a supported move, and the same drain finishes after the return
  (section 4.3);
- a run's evidence is owed durably in the transaction that records its event, its end included, and retirement
  waits for it (sections 4.1 and 6);
- a receipt's revision is provenance only. The latest revision never goes back, and only `plan take` sets the taken
  one (section 5.4);
- the consume writes a launch row and the brief's mail in the same commit, with a recovery contract (section 7.2);
- a pause or a grant change Overlord knows of invalidates an unused verdict for good (section 7.2);
- a run's evidence takes its scope, binding and revision from that run's consumed admission only (section 6);
- three guarantees the tracker side's own design relies on, stated generically: programme membership is positive
  and checked (section 7.1), a source id is committed uniquely with the one item its approved filing made (section
  9), and evidence is not a state move (section 6).

The joint decision stays held until both sides' revisions are cross-checked and the amended clauses are reviewed
independently.

**Held-out recheck (2026-12-13).** The tracker side rechecked the fix round and returned a second set of fixes, not an
approval. They are written in as decisions 39 to 46, each with its witness in section 13. None of them adds an
operator step, and ordinary dispatch is unchanged for the operator:

- the activation witness is arranged so that it fails without the transaction rules, and a Linear read that passed its
  first skip check is fenced before it is sent (section 4.1);
- a pickup or source-lookup response that started before off is fenced when it is applied (section 7.1);
- the W4 proof of the floor, the return and the drain is separate from the later proof of evidence delivery and
  retirement (sections 4.3 and 12);
- after a key or grant change Overlord knows of, a new attempt waits until the replacement grant has verified (section
  4.2);
- a known loss of the item's eligibility at the same revision, before the consuming commit, refuses (section 7.2);
- the consuming transaction checks that the attempt is unretired, by name (section 7.2);
- a refused evidence call settles that call only: the obligation stays owed, and retirement waits for it (section 6);
- evidence takes the place of automatic status sync, and none of the four kinds moves the item (section 6).

**Cross-check of the recheck (2026-12-13).** A cross-check of the ninth revision returned further amendments, not an
approval. They are written in as decisions 47 to 54, with their witnesses in section 13. None of them adds an
operator step:

- a failed poll that returns nothing for an item is not an eligibility observation, but a checked answer that the
  item's current eligibility cannot be verified ends every unused verdict, at the same revision too (sections 7.1 and
  7.2);
- the key and the lane generation are checked again at the moment of each send, so an attempt held across a key
  rotation never sends under a key that has not verified, and a recovered operation keeps its identity (section 4.2);
- with the scope off, the outbound lane verifies a replaced key by itself when it still has something to settle, and
  that check restores nothing else (section 4.2);
- the opt-in binds the grant it verified to the key still in the slot at its commit (section 4.1);
- a filed proposal that generic pickup sees first still attaches to its own proposal binding, and attaching takes no
  revision (sections 5.3 and 7.1);
- membership covers the groups and milestones the pickup pass shows, not only the items (section 7.1);
- the witnesses for the unretired check, a run's own evidence, the first plan write and the native loop are
  rearranged so that each goes red without the one rule it names (section 13);
- the "never in parallel" wording is narrowed to what holds (section 4.1), and section 9 separates a lost reply to
  Overlord's submission from a lost result of the tracker's own filing.

**Held-out recheck of the tenth revision (2026-12-13).** A held-out recheck of the tenth revision returned further
fixes, not an approval. They are written in as decisions 55 to 59, with their witnesses in section 13. None of them
adds an operator step or any setup:

- the key's grant read is the one call exempt from the send-time fence, since it is how a pause or an unverified
  grant clears; it is still authenticated, scoped and rate-limited, and with the scope off it restores settlement
  only (section 4.2);
- the receipt's unique attempt field is for admissions only; the consumed attempt that evidence names repeats across
  every piece of a run's evidence (sections 5.2 and 9);
- the consuming transaction checks the run's ticket is still bound to the attempt's binding, taken at the brief's
  revision, so a ticket dropped or detached after the earlier checks launches nothing (section 7.2);
- the first build with a pickup pass also carries the recognition of a Overlord proposal's source id, so a rollback below
  the outbound lane never turns a filed proposal into ordinary inbound work (sections 4.3 and 12);
- a newer revision of an item that is attached or reserved but not taken keeps it `Inbound` at the newer revision,
  with no second attachment and no second inbound mail (sections 5.5 and 7.1);
- witnesses for a key rotation whose replacement has already verified, for losses of eligibility observed after the
  `tracker-admitted` step, for a failed poll that pauses the lane, and for the three lost-reply cases, each told apart
  by the calls the fake tracker records (section 13).

**Recheck of the eleventh revision (2026-12-13).** The tracker side's recheck of the eleventh revision returned three
bounded clauses and some proof-only fixes, not an approval. They are written in as decisions 60 to 62, with their
witnesses in section 13. None adds an operator step or any setup:

- a grant read is bound to the key and generation it was sent under, and its answer applies only while both are
  still current, so an old positive answer never clears a later pause (section 4.2);
- the scope is read again at every send, by the call's purpose, so turning the scope off wins over a pickup read, an
  admission or a proposal that passed its earlier checks (section 4.2);
- generic pickup treats an item as inbound only when the absence of a proposal source is checked, never when it
  cannot be (sections 5.3 and 7.1);
- witnesses for an exact replay returning the original item, the attempt fields asserted directly, an obligation
  written after the binding has moved on, and a failed poll's two failure classes (section 13).

**Recheck of the twelfth revision (2026-12-13).** The tracker side's recheck of the twelfth revision returned four
bounded clauses and two proof fixes, not an approval. They are written in as decisions 63 to 66. None adds an
operator step or any setup:

- a grant read's negative answer sits under the same snapshot fence as a positive one, with a read sequence, so a
  stale negative never pauses a newer verified grant (section 4.2);
- a journalled row is preparation, not a send: off defeats a prepared row after a restart, and only a granted send is
  recovered by its receipt (sections 4.2 and 9);
- settlement goes on after the drain until everything owed settles, without any dispatch authority (section 4.2);
- a filed proposal attaches only on verified positive provenance, never on a matching string (sections 5.3, 7.1
  and 9);
- witnesses for a key written after a read's send, an old negative after a newer positive, both sides of a
  restart, and the adapter replay told apart from the native filing replay (section 13).

**Recheck of the thirteenth revision (2026-12-14).** The tracker side's recheck of the thirteenth revision returned
three bounded clauses and five proof fixes, not an approval. The clauses are written in as decisions 67 to 69. None
adds an operator step or any setup:

- one replacement key raises the lane's generation once, so overlapping reads of it can verify it (section 4.2);
- a granted request is closed without a send only on the tracker's final absence, never on a momentary miss
  (section 9);
- a row that ends without a settled answer is closed durably with its local outcome (section 9);
- witnesses for a stale positive from an observable paused state, an old negative told apart by its sequence only,
  overlapping reads of one replacement, a late commit after a miss, an unreadable stamp, the off review's final
  recheck, and an unverified source string on both paths (section 13).

**Recheck of the fourteenth revision (2026-12-14).** The tracker side's recheck of the fourteenth revision verified
most of it and returned two bounded clause changes and three proof fixes, not an approval. They are written in as an
amended decision 67 and a new decision 70. None adds an operator step or any setup:

- the lane raises its generation on every observed change of the key, a change back included, and deduplicates only
  consecutive sightings of the same key (section 4.2);
- an accepted self-description that changes under the same key raises the generation and verifies in one
  transaction (section 4.2);
- witnesses for an observed round trip, the off scope's put-back key, a changed description, a final absence for
  evidence and a withdrawal, the off review with a second parent holding the drain, and verified generic pickup
  isolated from the lookup (section 13).

**Recheck of the fifteenth revision (2026-12-14).** The tracker side's recheck of the fifteenth revision verified the
observed-key rule, the one-transaction raise and verify, the two-parent off review and the verified pickup, and
returned two bounded clauses and three proof fixes, not an approval. The clauses are written in as decisions 71 and
72. None adds an operator step or any setup:

- a grant read's applying transaction observes the slot like every comparison, so a key change it is the first to
  see raises the generation before its stale reply is rejected, and an unused verdict cannot be consumed (section
  4.2);
- every proposal and withdrawal is checked at its send against the exact operations of the grant verified at that
  moment, not only against the scope's purposes (section 4.2);
- the older changed-description witnesses are limited to descriptions that do not verify, a final absence asserts
  the receipt itself still open, and attachment mail is counted before and after the lookup settles (section 13).

Its recheck of the sixteenth revision returned two textual corrections, written in: a granted withdrawal's receipt
stays open on a final absence, and a withdrawal never granted that the operation check stops is closed `unsent` on
its own row in section 9 and the receipt schema (decision 72 unchanged in substance).

## 1. Same as Linear, or less

This section lists every operator act and setup step Linear needs today, and what the tracker needs for each. The
tracker adds no act in Overlord. Where it needs less, the right column says how. Four rows differ, and each says so.

| Act or setup step | Linear today (sourced) | The tracker, for an opted-in programme |
|---|---|---|
| Credential | Create a key in Linear, then paste it in Settings → Linear, account gate with step-up (central key §10.1) | Same: one key, pasted in Settings → External tracker, same gate and step-up. Saving it only stores it. If the tracker needs the key minted with a scope grant, that is one step at the tracker, comparable to creating the Linear key |
| Link work to the service | Per project: a team key and its workspace; often linked by the team-link pass or one tap on a candidate (hierarchy §3.1) | One opt-in per programme, naming the space and its initiative. Overlord checks the key's grant here. Less: no candidates, no per-item routing map |
| Owner of inbound work | A Linear owner per project: a default rule, a picker, and a "Name a Linear owner" item when none is live (hierarchy §7.5, §11.3) | Less: none. The programme's coordinator is the owner by definition. No setting, no item |
| Initiatives on or off | A per-project toggle, and an "Initiatives off" item (hierarchy §9, §11.1) | Less: none. The space's initiative is the tracker's |
| Owning project of a shared team key | A per-project choice (hierarchy §11.1) | Less: none. A scope is one programme |
| Migration of existing work | The pilot team's map approval and report; then a switch for the other teams; Put back (automation §3.1) | Less: none. The pilot covers new work only |
| Automatic tickets for run-less PRs | A global default and a per-project override (automation §2.1) | Less: none in the pilot |
| Declare the plan | The coordinator, with `ccrc-api plan`; the sync mirrors it to Linear. No person | Same verbs. No person. Less: the plan stays in Overlord, and nothing is written to the tracker's levels |
| Work ready to start | Not read. The coordinator dispatches any planned ticket | **Differs:** the tracker decides eligibility from its own state, and admission re-checks it. No Overlord flag and no new tap, but the item's ordinary preparation in the tracker may involve a person, as all its work does (section 7.1) |
| A follow-up the coordinator adds | The sync files the issue. No person. Its dispatch waits for the issue (hierarchy §5) | **Differs:** Overlord sends a proposal by itself, and a person in the tracker approves the exact draft before the item exists. One approval may cover a bounded set shown together. It is not a per-brief or per-dispatch approval. As with Linear, dispatch waits for the item; here that means the approval, the item's readiness and the admission. The coordinator may plan and prepare meanwhile (sections 6, 7.2) |
| Write a brief and dispatch | The coordinator, through `POST /api/runs/:id/dispatch`. No person | Same route. No person, no dispatch tap. A scoped engineering dispatch needs a bound tracker item, its readiness and one admission, all automatic; without them it is refused (section 7.2) |
| Per-ticket or per-dispatch act | None. Dispatch waits at most one sync pass for the issue (hierarchy §5.6) | Same: none. Dispatch makes one automatic admission call instead (section 7.2) |
| The service is down at dispatch | Dispatch goes on; the sync catches up later | **Differs:** scoped engineering dispatch is refused until the tracker answers. No person acts: the coordinator gets mail when the lane resumes or a pending receipt settles, and dispatches again |
| Rolling the server box back | Any kept or released build, by `ccrc rollback`, `ccrc update --to`, `ccrc rollout` or the console | **Differs:** while a scope exists, every one of those doors refuses a build below the guard floor, before it stops the running build. No act in Overlord; a refusal names the floor. An opt-in waits while an update runs on the box (section 4.3) |
| An item filed by someone else | Mailed to the Linear owner, which triages (hierarchy §7.5) | Same: mailed to the programme's coordinator, which takes or closes it |
| An edit to managed work | Put back as drift; three restores in seven days raise a `decide` item (hierarchy §7.2–§7.4) | Less: no drift pass and no item. A material edit is mail to the coordinator |
| A request that changes scope | The owner raises a `decide` item for the operator (hierarchy §7.5) | Same: the coordinator raises the same item |
| Status moves | Overlord sets them on its events (hierarchy §5.3) | Same events. Evidence takes the place of the automatic status sync: Overlord sends evidence on each, and recording it moves nothing. The item's start and Done are the tracker's own authorised transitions, separate from the evidence. No operator tap and no brief approval in Overlord |

*Footing: the Linear column is sourced from the four specs named in Related. The plan sync, the drift pass and the
inbound lane are shipped (`server/src/linear/planSync.ts#PlanSync`, `server/src/linear/inboundLane.ts#InboundLane`).
The eligibility and filing rows are the tracker side's answers of 2026-12-13.*

One more behaviour differs without adding an act: a dropped ticket or abandoned run is not canceled in the tracker by
Overlord. Overlord sends the run's evidence, and the tracker decides. The one thing Overlord takes back is its own draft that no
person has approved yet (section 6).

## 2. What the pilot changes

This section says what moves from Linear to the tracker for the scope, and the contract with the tracker's side.

| Linear today | For the scope |
|---|---|
| `PlanSync` writes initiatives, projects, milestones and issues, and sets status | `PlanSync` skips the scope. The plan stays in Overlord. An outbound lane sends proposals and evidence only |
| `InboundLane` mails the Linear owner about an unbound issue | The pickup pass mails the programme's coordinator about an unbound eligible item |
| Dispatch waits at most one sync pass for the ticket's issue | Dispatch makes one bounded admission call at the tracker |
| Sessions use `ccrc-api linear …` | Every such verb, reads included, refuses a session whose hold names a scoped programme |
| The plan's ids live in `linear_bindings` | The tracker's ids live in `tracker_bindings` (section 5) |
| Overlord has no Jira path (measured 2026-12-13: no match for "jira" in `server/src`, `shared` or `ccd`) | Nothing to skip. A Jira path added later reads the same scope reader |

The contract, as both sides now state it:

1. The tracker holds the one canonical item and its levels. Overlord holds the plan, the briefs, the runs and the
   reviews.
2. Overlord starts every call. The tracker has no door into Overlord.
3. One configured opt-in selects the scope. There is no per-item routing step.
4. Overlord's calls are five kinds and no more: scoped work read, dispatch admission, proposal, evidence and receipt read.
   The proposal kind covers submitting a draft and withdrawing Overlord's own unapproved draft, nothing more. No generic
   write, no cancel, no status write, no write to a level. The receipt read of Overlord's own proposal also answers that
   draft's current fate, in a field of its own (section 9).
5. **Eligibility is the tracker's.** It is derived from the tracker's own state and never from a person's per-item
   act made for Overlord. Taking an item into Overlord's plan does not make it eligible. Admission re-checks eligibility with
   the revision. Membership in the opted-in programme is a positive answer the tracker checks per item, never inferred
   from a wider default (section 7.1).
6. One stable work binding per tracker item. For an inbound item the tracker records it only at a successful
   admission. For a Overlord follow-up it correlates through filing approval (section 5.3).
7. A material change makes a new revision. Overlord's own evidence and proposals are never material changes. Anything
   that acts on current work is checked against the current revision. Evidence on an older revision is history only.
   A revision named in a receipt is that operation's provenance, never an observation of the current one (section
   5.4).
8. Every admission, proposal and evidence call is idempotent and reconcilable through an `OperationReceipt`. Reads
   need no receipt (section 9).
9. No Linear or Jira traffic for the scope, ever, and no fallback to them, on this build or any build a door can
   roll back to (section 4).
10. No scoped engineering dispatch without three things: a binding to a canonical tracker item, the item's ordinary
    readiness in the tracker, and one machine admission. This holds however the run was opened and whether or not
    the lane is paused. A coordinator may plan and prepare a proposal; dispatch waits. A report-only review run is
    not engineering dispatch: it rides the admission of the exact work run it reviews (section 7.2).

## 3. Where it sits

This section places the adapter in Overlord's rings and names the one writer of each new fact.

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
- **One writer.** `TrackerStore` writes the seven new tables and nothing else does. A census test fails on a second
  writer. It is synchronous like `CoordStore`, and writes coord.db through the same handle (section 7.2).
- **Deciders in L1.** `bindingStep`, `receiptVerdict`, `attemptNext` (resume, wait, or retire an attempt) and
  `grantVerdict` (the key's self-description against the scope) are pure, with a table test each. Delivery only acts
  on their answers.
- **Reused, not copied.** The key slot helpers (`readValueFile`, `writeValueFileAtomic`), the account gate with
  step-up, the untrusted-text helpers (`stripLine`, `stripMultiline`, `cleanName`, the `untrusted` fence), the egress
  redactor with a new `tracker-egress` profile, the journal's outcome words, `callLinear`'s deadline helper,
  extracted, and the in-transaction mail insert with the mail sweep and the brief watch that already deliver a
  committed brief (section 7.2).

## 4. The opt-in, and no Linear traffic for the scope

This section says how a programme opts in and how it leaves, how the scope never touches Linear, and how a rollback
never reaches a build that would dispatch scoped work without an admission.

### 4.1 The opt-in

- **The unit is one programme in one project** (Q1). A `tracker_scope` row names the project, the programme slug, the
  space and its initiative, and the scope's state: `on`, `off` or `retired`. No row, or a `retired` one, means
  today's behaviour.
- **Who sets it.** The operator, at Settings → External tracker, through a session-gated door. No session can set it.
- **The key's grant is checked here.** Saving the key only stored it. At opt-in, when the space is named, Overlord reads
  the key's self-description and `grantVerdict` requires it to match exactly (section 10), or the door refuses with
  `tracker-key-refused`.
- **The verified grant is bound to the key in the slot at commit.** The grant read is made with the key read from the
  slot, and the door keeps that key's fingerprint (a one-way digest, never the key). In the same synchronous step as
  its transaction, the door reads the slot again. If the key there is not the one whose grant it verified, it refuses
  with `tracker-key-changed` and commits no row. Otherwise the same transaction writes the scope's `tracker_lane` row
  with `verifiedGeneration` equal to `generation`, `verifiedKeyDigest` and `observedKeyDigest` set to that
  fingerprint, `verifiedGrantDigest` set to the fingerprint of the self-description it verified, and `verifiedGrantOps` to that
  description's advertised operations. So a scope never
  starts with a grant verified for one key and another key in the slot. This is the opt-in's own check, made before
  activation; a rotation after activation is met at each send (section 4.2).
- **It comes first, and its commit is the ordering point.** The operator names the programme before its first plan
  write. The door commits the scope row in one coord.db transaction. Inside that transaction it reads again
  everything that could give the programme a Linear target. It refuses with `scope-not-new` a programme that has,
  or ever had, a plan record, a run, a Linear binding or a retired scope, or that has a Linear journal row for the
  programme or its project still pending or unsettled, and with `scope-has-linear-key` one whose project has a team
  key. coord.db's writes are serialised on its one handle, so every other write that could give
  the programme a Linear target falls either before that commit or after it:
  - **Before the commit.** A first plan write, a team linkage (the team-link pass, `POST /api/linking/confirm` or
    any route that sets a team key) or a Linear binding that commits first makes the opt-in refuse. The programme
    stays unscoped and keeps today's Linear behaviour. The tracker has had no pilot work operation for it: the one
    call the door made is its authenticated grant read of the key's self-description (section 10), which names no
    item and changes nothing. With no scope row, the pickup pass, the outbound lane and the admission step return
    before reading the key (section 4.4).
  - **After the commit.** Each of those writes reads `trackerScopeOf` in its own transaction. A plan write then
    belongs to the scope, and `PlanSync` skips it. A team-key write and a Linear binding write for the programme or
    its project are refused.
  - **A Linear pass already running.** Every Linear write is journalled `pending` in coord.db before it is sent
    (`server/src/linear/journal.ts`). Each Linear path of section 11 reads `trackerScopeOf` again in the transaction
    that journals the write, not only when its pass starts. For a programme that answers anything but `not-scoped`
    it journals nothing and sends nothing. A pass that started before the opt-in can still send for the programme
    only if its journal row committed first. While that row is pending or unsettled the opt-in refuses on it, and
    once it has settled, the plan, run, binding or team key it wrote refuses it.
  - **A Linear read already started.** A read writes no journal row, so the journal cannot order it. A read route
    that passed its first skip check before the opt-in (a session's `ccrc-api linear` read, `POST
    /api/linking/suggest`, `InboundLane`, the drift pass or the team-link pass) is fenced again before it sends.
    Every Linear call takes a grant from the one Linear rate service
    (`server/src/linear/rate.ts#LinearRateService`, whose census allows no second taker). Each take names the
    programme or project it is for, a session's take its hold's programme. In the same synchronous step as the take,
    the service reads `trackerScopeOf`. For anything but `not-scoped` it grants nothing, so the read is never sent.
    The opt-in reads the open takes in the same synchronous step as its transaction, and refuses with
    `scope-not-new` while a take for the programme or its project is open, as it does on a pending journal row.
    Before that step the door waits, up to the Linear call deadline, for such takes to settle, so a read in flight
    only delays the opt-in. A read's answer is applied in a transaction that reads the scope again, and an answer for
    a programme that is no longer `not-scoped` is discarded.
  - **So a Linear write for the programme is journalled, and can be sent, only if its journal row committed before
    the opt-in's transaction, and a Linear read only if its take was granted before it.** The opt-in then refuses or
    waits, and a refused programme stays on Linear with no pilot work operation at the tracker. For a programme the
    opt-in accepts, no Linear call is ever attempted after the commit, and no pilot work operation (a scoped work
    read, an admission, a proposal, evidence or a receipt read) is made before it. The only tracker call before the
    commit is the door's grant read. What never overlaps is narrower than "the two services": no pilot work
    operation for the programme runs alongside a Linear call, and no Linear call is attempted after the commit. The
    grant read may overlap a Linear read whose take was granted before the opt-in; that read finishes before
    activation, since the opt-in waits for it. In the clean pilot witness no Linear request is attempted at all
    (section 13). Neither service is a fallback for the other.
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
  takes no new inbound item and Overlord admits no new engineering dispatch for the scope. Only bindings with a live
  dispatched run hold the drain: a run dispatched and not yet merged or abandoned, one waiting at `awaiting-review`
  included. Their evidence is still sent, and a report-only review of such a run may still be dispatched (section
  7.2), so off never strands a run that waits for its review. When the last of them ends, every other open binding is closed locally
  with the reason `scope-off`, sending nothing, and the scope is drained. A pending draft is withdrawn or surfaced to
  the coordinator as section 6 says, and its fate is still followed after the drain (below). New inbound items cannot
  hold the drain open, and a pickup or source-lookup response that started before off is fenced when it is applied:
  it reserves nothing, attaches nothing and mails nothing (section 7.1). Nothing moves to Linear.
- **Off keeps the exclusion.** The row stays, with state `off`, after the drain. `trackerScopeOf` answers `off`, and
  every Linear path skips or refuses `off` exactly as it does `scoped` (section 11). So no build, this one or a later
  one, can reclassify the pilot's work as unscoped and pick it up through the Linear sync or the team-link pass. The
  rollback fence of section 4.3 holds while the row is `off` too.
- **Retirement is the operator's separate act.** Only the operator ends the exclusion, at the same door, behind the
  account gate with step-up, and only on a drained `off` scope. The door refuses with `scope-not-drained` while any
  run of the programme is live, any binding is not terminal, any receipt (proposal, withdrawal, admission or
  evidence) is pending or unknown, or any evidence obligation has not yet been received by the tracker (section 6). A
  refused evidence call does not count as received. A granted request answered only `absent` is still pending; a row
  closed `unsent` or `absent-final` with its outcome is not (section 9). It refuses with
  `scope-draft-pending` while any draft of Overlord's can still file.
  The refusal lists those drafts.
- **A settled receipt is not a settled draft.** A proposal receipt settled as submitted means the tracker holds the
  draft. A person can still approve it, and filing can still make an item. Every binding that sent a draft, dropped
  ones included, records the draft's fate in `draftState`. A `Held` replacement sent nothing, so it has none:
  - `pending`: the draft was submitted and can still file, an approved draft that filing has not yet made an item
    of included;
  - `withdrawn`: a withdrawal was settled;
  - `rejected`: the receipt read's draft-fate field says the tracker turned the draft down;
  - `filed`: a scoped work read found an item carrying its exact source id, with verified provenance (section 5.3);
  - `unknown`: the fate cannot be read.

  Only `withdrawn`, `rejected` and `filed` are settled. While the scope is `off`, the outbound lane keeps reading the
  fate of every `pending` or `unknown` draft. It reads the fate through two of the five call kinds, and no sixth: the
  receipt read's current draft-fate field, and a scoped work read by the exact source id (section 9). Only that
  lookup's positive answer proves `filed`. A missing item never proves `rejected`, and a fate that cannot be read
  stays `unknown`, which holds retirement with `scope-draft-pending`. It withdraws each draft it may, under the serialisation of section 6. Every draft it cannot settle
  that way is surfaced: once to the coordinator, and in the retirement refusal. Such a draft is resolved by the
  tracker's own approval or rejection. An item filed from it after off is the tracker's. Overlord attaches nothing to it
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
  Drained --> Retired: operator retires the scope, no draft can still file, no evidence owed
  Retired --> [*]
```

*Figure 2. A scope's states. Every Linear skip and the rollback fence hold in `on` and in both `off` states. Only the
operator's retirement ends them. It is allowed only once nothing of the scope is live or pending, no evidence is
still owed, and no draft of Overlord's can still file.*

### 4.2 The tracker lane pauses; it never falls back

The tracker lane (the pickup pass, the outbound lane and the admission call) pauses by itself when the tracker is
unreachable, the key is missing or unreadable, or the key's grant cannot be verified or is broader than expected. The
paused fact is one `tracker_lane` row per scope, with its cause, written only by `TrackerStore`. The opt-in stays
recorded. Bindings stay as they are, scoped engineering dispatch is refused with the cause, and the console shows it.
A report-only review, which makes no tracker call, is not held by a pause (section 7.2). When the
cause clears, the lane resumes from its receipts and mails the coordinator once.

**A pause Overlord knows of ends every unused verdict.** The `tracker_lane` row carries a `generation`, a counter that
`TrackerStore` raises, and never lowers, on every pause and on every change or loss of the key's grant that Overlord
learns of locally: a new key saved, a change of the key in the slot that a comparison observes, a self-description
that differs from the one that last verified (`verifiedGrantDigest`) or cannot be verified, or a refusal that names
the grant. Every admission attempt records the generation it was reserved under,
and an admitted verdict is consumable only while the generation is unchanged (section 7.2). So a pause that clears,
or a grant check that passes again, inside the verdict's 120 s window revives nothing. This is about what Overlord knows
locally. A revocation at the tracker that Overlord has not yet seen is the tracker's to refuse at its own endpoints.

**No new attempt before the replacement grant verifies.** The row also carries `verifiedGeneration`, the generation
under which the current key's self-description last verified. A raised generation leaves it behind. Until a
self-description read of the key now in the slot verifies under the current generation, the lane counts as paused
with the cause `grant-unverified`, and no new attempt is reserved: a fresh dispatch is refused with
`tracker-admission-pending` and makes no admission call (section 7.2). The lane resumes only by such a verification,
on the next pickup pass or the next dispatch, which reads the self-description first. Then the coordinator is mailed
once, as at any resume. This adds no operator step: saving a key is still the one act.

**The fence is checked again at the send.** Checking the generation when an attempt is reserved and again when it is
consumed is not enough on its own: an attempt can be reserved, held before its send, the key in the slot replaced, and
the hold released. So the row also carries `verifiedKeyDigest`, the fingerprint of the key that verified under
`verifiedGeneration`, and every call to the tracker is checked once more in the same synchronous step as its send, at
the rate service's take, with the key the HTTP adapter has just read from the slot for that call:

- the lane is not paused, and `verifiedGeneration` equals `generation`;
- the key read for this send has the fingerprint `verifiedKeyDigest` records. A different key is not sent. First,
  in the same step, the key is compared with `observedKeyDigest`, the key the last comparison saw: if it differs, the
  slot has changed since then, which is a grant change Overlord has just learnt of. The generation rises, the lane pauses
  with `grant-unverified`, and `observedKeyDigest` records the new fingerprint. That holds for any change, back to the
  verified key included. The same key seen again raises nothing (below);
- for an admission's first send, the attempt's `laneGeneration` still equals `generation`;
- the call's purpose is one the scope allows, by the scope row read in this same step. With the scope `on`, any call.
  With it `off`, while the drain runs and after it, for as long as the scope has something to settle (section 4.1),
  only the outbound lane's settlement: evidence, receipt reads, draft-fate reads, the lookup by exact source id and
  withdrawals, and the outbound lane's own grant read below. An admission or a proposal is never sent while the scope
  is `off`: not as a first send, and not as a resend after a proven `absent`. With any other answer, no call.
  Settlement carries no dispatch authority: once the drain is over, a review is refused `tracker-scope-off` like every
  dispatch, however much is still to settle (section 7.2). So an opt-out that commits before the take
  wins over a call that passed its earlier checks while the scope was `on`: a pickup read, an admission's first send
  and a proposal's first send are not sent, even with the other three checks green. An admission stopped there is
  retired unsent and its dispatch refused `tracker-scope-off`; a pickup read stopped there is not made, and the pass
  ends. A response already in flight is not touched by this check: it is applied under the scope it was asked for
  (section 7.1);
- for a proposal or a withdrawal, the exact operation is one the currently verified grant advertises, read in this
  same step from `verifiedGrantOps`, the operations of the self-description `verifiedGrantDigest` fingerprints: for a
  proposal, the proposal grant, in either of its forms (section 10); for a withdrawal, the withdrawal itself. The scope's
  purposes say which kinds of call may be made; this check says the grant verified at this moment still allows this
  exact call. So an accepted description that stops advertising the withdrawal, applied after a withdrawal was queued
  and before its take, stops that withdrawal although the lane is verified and unpaused: it is not sent, a row never
  granted is closed `unsent` (section 9), and the draft is handled as one with no withdrawal advertised: the
  coordinator is mailed that it is still pending at the tracker (section 6). A withdrawal already granted keeps its
  receipt read, which may still settle it; only its resend after a proven `absent` is held by this check. Its
  receipt stays open until the tracker settles it: an `absent-final` forbids a resend, but leaves that receipt open
  and establishes no draft fate (section 9). A withdrawal closed
  `unsent` is not queued again, even if a later description advertises the withdrawal once more: the draft stays the
  tracker's to approve or reject, and retirement waits for its fate. Evidence, receipt reads, draft-fate
  reads, the lookup and the grant read are not held by this check. A refusal by the tracker of a call Overlord should not
  have sent is not this check, and is never relied on for it.

The first three checks apply to every call to the tracker except one, the grant read below; the fourth applies to
every call, the grant read included; the fifth applies to every proposal and withdrawal send, first sends and resends
alike. The opt-in door's own grant read, made before any scope row exists, is ordered
by the opt-in's transaction instead (section 4.1). If any check fails, the call is not sent. An admission attempt
that never made its first send is retired unsent, with nothing uncertain about it, and the dispatch is refused
`tracker-admission-pending`, or `tracker-scope-off` when the fourth check stopped it. An operation that has already
started (its send granted, section 9, and its receipt pending) is recovered exactly: its receipt read and any resend
after a proven `absent` keep its operation id, payload and digest, wait until the key in the slot verifies under the
current generation, and a resend passes the scope check and the operation check as a first send of its kind would. A journalled row whose send
was never granted has not started: it is a first send, and meets every check as one. An admission recovered that way records its outcome only, since its generation is behind (section
7.2). Evidence, proposals and withdrawals keep their operation ids and are sent under the verified replacement. So no
attempt reserved under an older key is ever sent with a replacement key that has not verified, and recovery never
mints a new operation id to get round the check.

**The grant read is the one exemption.** Every pause raises the generation, so every resume, and every catch-up after
a key change, goes through one call: the authenticated read of the key's self-description, which `grantVerdict` then
compares (section 10). If the send-time checks held that read too, a paused or unverified lane could never clear. So
the grant read, and no other call, is exempt from exactly the first three preconditions: the lane may be paused,
`verifiedGeneration` may be behind, and a key that differs from `verifiedKeyDigest` does not stop it being sent. Nothing
else about it is relaxed:

- it is authenticated with the key the HTTP adapter has just read from the slot, and that key's fingerprint is the
  one recorded if it verifies. A missing or unreadable key sends nothing and stays `key-missing`;
- it still compares, before it is sent: in the step that takes its grant, the key just read from the slot is
  compared with `observedKeyDigest`, and a difference (a key replaced outside the door, on a paused lane or not, or
  put back) raises the lane's generation there and then and records the new fingerprint (below). The read then
  carries a snapshot: the fingerprint of the key it is sent
  with, and the generation as it stands after any such raise. So an attempt held before the swap, and an unused
  verdict from before it, stay behind the generation and are refused at their next check, exactly as for a key saved
  through the door;
- its answer, verifying or not, applies only to its own snapshot. Each grant read also takes the lane's next read
  sequence number at its take, and its snapshot holds that number. The `TrackerStore` transaction that applies any
  answer first observes the slot, as every comparison does: the key in the slot is compared with `observedKeyDigest`,
  and a difference raises the generation, pauses the lane with `grant-unverified` and records the new fingerprint,
  in that transaction and ahead of the answer's own checks, so the observation is ordered with the generation fence.
  Next it checks that the lane's `generation` still equals the snapshot's, that the key in the slot still has the
  snapshot's fingerprint, and that no grant read with a later sequence number has already applied. Only then does a
  verifying answer set `verifiedGeneration` and `verifiedKeyDigest` to the snapshot's values, and `verifiedGrantOps` to
  the operations its description advertises, and only then does a
  non-verifying one raise the generation and pause the lane. A verifying answer whose self-description differs from
  the one `verifiedGrantDigest` records (the same key, an accepted description, but another form of the proposal
  grant or a withdrawal now advertised or no longer advertised) is a grant change as well as a verification, and the
  same transaction does both, in this order: it raises the generation, so every verdict reserved before it, unused,
  is invalidated, and then sets `verifiedGeneration` to the raised generation and `verifiedKeyDigest` and
  `verifiedGrantDigest` to the snapshot's key and the new description's fingerprint, and `verifiedGrantOps` to the new
  description's operations. That is the one case in which an
  answer verifies a generation other than its snapshot's, and the raise it verifies is its own, made in the same
  transaction. So a stable new description verifies on the read that saw it, and nothing reserved under the old one
  is consumed. An answer fails that check when anything raised the
  generation after its send (a pause, a refusal that names the grant, another key change), when a key was written to
  the slot after its send, through the door or outside it, even when this transaction is the first to see it, or when a
  later read has applied. Such an answer is stale, positive or negative: its outcome is recorded, and it changes no verification state (an
  observation of the slot the same transaction made stands),
  and the next trigger below makes a fresh grant read. So an old positive answer never clears a later pause or grant
  loss and never verifies a generation it was not sent under, its own raise for a changed description aside, and an old negative answer never pauses a newer verified
  grant or moves its generation. (The opt-in door's read, made before the lane row exists, is
  bound to the key at the opt-in's commit instead, section 4.1.);
- it is scoped: it asks for the self-description of the scope's own key, names no item and changes nothing at the
  tracker. It is a read, like the pickup pass's other reads, and adds no call kind;
- it is rate-limited: it takes a grant from `TrackerRateService` in the lane of the pass that makes it, like every
  call, and the witness in section 13 pins it as the only call the send-time check lets through on a paused or
  unverified lane;
- it is made only by the four triggers already named: the opt-in door, before any lane row exists (section 4.1); the
  pickup pass while the scope is `on`, which on a paused or unverified lane makes this read and no other call; a
  dispatch while the scope is `on`, before any attempt is reserved; and the outbound lane's own check below, while
  settlement is owed. At its send the scope check above still applies, so on an `off` scope only the outbound lane's
  trigger sends it.

What a verifying read restores follows the scope's state, never the read itself. With the scope `on`,
`verifiedGeneration` and `verifiedKeyDigest` catch up to the generation the applying transaction establishes (the
read's snapshot, or for a changed description its own raise), if the snapshot is still current (above), and the
lane resumes as above once the pause's cause has cleared. With the scope `off`, the same fields catch up under the
same rule, and only settlement resumes (below): the pickup pass
stays off and engineering dispatch stays refused `tracker-scope-off`, consistent with decisions 48 and 49. A read that
does not verify, with its snapshot current, raises the generation as a grant change and leaves the lane paused; a
stale one changes nothing (above).

**One raise per observed change, so a stable key can verify.** Every comparison (a send's, a grant read's, an
applying transaction's) sees the
same pending replacement until a read of it verifies. If each sighting raised the generation, a send or a second
trigger taken while one grant read is in flight would make that read stale, and overlapping triggers could keep a
stable replacement from ever verifying. So the lane row also carries `observedKeyDigest`, the fingerprint of the key
in the slot at the last comparison. The door's save and the opt-in's commit write it too. A comparison raises the
generation exactly when the key it reads differs from `observedKeyDigest`, and records the new fingerprint in the
same step: consecutive observations of the same key are deduplicated, and every observed change raises, whichever way
it goes. A change back to the verified key raises too. So a replacement seen, then the old key, then the replacement
again raises three times, and a reply to a read of the first sighting is stale. And on an `off` scope, a replacement
seen, the old key put back and verified, then the replacement put back, leaves `verifiedGeneration` behind, so the
outbound lane's trigger (below) verifies the replacement itself instead of stopping with verification current for
the old key. A key that differs from `verifiedKeyDigest` is never sent by any call but the grant read, whether or not
this comparison raised. Every grant read of one stable replacement shares one generation, and the first of them to
answer can verify it. Overlord learns only of changes it observes. A key replaced and put back entirely between two
comparisons is not seen, and it needs no raise: every send and every apply then reads the verified key itself, and
the apply-time check still refuses any answer whose snapshot key is not the key in the slot. Deduplicating changes no
other rule: a pause still raises the generation, and an answer still applies only to its own snapshot.

**Settlement verifies a replaced key by itself.** The two triggers above, the pickup pass and a dispatch, do not
happen on an `off` scope: the pickup pass does not run, and engineering dispatch is refused. Yet the key can be
replaced while evidence is still owed, after the last run has ended. So the outbound lane has its own trigger. When
`verifiedGeneration` is behind `generation` and the scope still has something to settle (an evidence obligation owed,
a receipt pending or unknown, or a draft whose fate is `pending` or `unknown`), the outbound lane's pass makes the
grant check itself: one self-description read of the key now in the slot, compared by `grantVerdict` as at opt-in.
If it verifies and its snapshot is still current, `verifiedGeneration` and `verifiedKeyDigest` catch up, and the
outbound lane settles under that key:
evidence, receipt reads, draft-fate reads and withdrawals. The check restores nothing else. On an `off` scope the
pickup pass stays off and engineering dispatch stays refused `tracker-scope-off`. If it does not verify, the lane
stays paused with its cause, the obligations stay owed, and retirement stays held (section 4.1).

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
- the writer of the evidence obligations of section 6, in the transaction that records each event, a run's end
  included, so a run that ends on the floor still owes its evidence durably;
- every Linear path's scope re-read in the transaction that journals its write, and the scope read at the Linear
  rate service's take, so a read is fenced before it is sent (section 4.1);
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

**A rollback to the floor itself is supported, in the middle of a drain too.** The floor is a build every door may
move to while a scope exists, so a rollback can land on it while the scope is `on`, or `off` and draining. On the
floor:

- the scope row, its bindings, revisions, receipts, launch rows and evidence obligations stay as they were. The floor
  reads coord.db as-is, and its migration already has every tracker table (W1), so it deletes and rewrites nothing;
- every dispatch of the programme is refused with `tracker-admission-unsupported`, review runs included. The floor
  calls neither the tracker nor Linear;
- a live run may still end there. Its terminal transaction writes its evidence obligation (section 6), since the
  floor carries that writer;
- the drain does not complete and the scope cannot be retired: the floor has no off or retirement door (W3).

Moving forward again, to a drain-capable build (W4 on), resumes the same drain from coord.db. A review of a run still
in the drain can be dispatched, and the drain completes when its last run ends. Neither evidence delivery nor
retirement is needed for that. The obligations stay owed. On a build that also has the outbound lane (W5), the lane
sends every owed obligation once, and retirement then waits only for what section 4.1 lists. Section 13 proves the
two parts separately, the second on the same persisted scope. The refusals below the floor are a separate matter,
with their own witness.

**A rollback below the outbound lane, with the lane on.** The fence allows any build at or above the floor, so a
door may move the box from a build that sends proposals back to one that has the pickup pass but no outbound lane,
while the scope is `on` and the lane runs. A proposal already submitted can then be approved and filed, and its item
can become ready, while the older build's pickup pass runs. That build must not take the item as ordinary inbound
work. So no build the fence allows has a pickup pass without the recognition of section 5.3: the floor (W2) and W3
have no pickup pass, and the recognition and suppression ship in W4 with the first pickup pass, before the outbound
lane (W5) sends any proposal (section 12). No release carries a pickup pass without them, and the witness in
section 13 goes red if the generic path's applying transaction stops checking the source id before it reserves
anything. On W4 the filed item gets no `Inbound` binding and no inbound mail; it waits unattached, and the proposal
binding stays `Proposed`, its draft followed again once a build with the outbound lane returns. This case is separate from a rollback during an
off drain, above: here the scope is `on` and the pickup pass runs.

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
levels. Overlord owns everything it does with them.

### 5.1 The plan and the tracker's levels

For the pilot Overlord only reads the tracker's levels. It never creates, renames or drops them, and never overwrites a
tracker-owned title or scope.

| Overlord | Linear | The external tracker (read only) |
|---|---|---|
| Programme | Initiative | The scope: one space and its initiative |
| Epic | Project | A group with one anchor, ordered by the initiative. Not a work card |
| Checkpoint | Project milestone | A milestone: a "true when" condition and a target date, with no state of its own |
| Ticket | Issue | The canonical item |

**What the coordinator's `plan` verbs do for an opted-in programme.** `plan put`, `plan ticket add`,
`plan ticket move`, `plan epic drop` and `plan met` change Overlord's local plan only. Nothing is written to the tracker.
The pickup pass shows the coordinator the tracker's groups and milestones, so its plan can follow them. A milestone is
met when the tracker says its condition is true. `plan met` records the coordinator's own view locally. The one
outbound effect of the plan is a proposal, when the coordinator adds a ticket that has no item (section 6).

### 5.2 Identities, records and tables

| Name | Minted by | Meaning |
|---|---|---|
| `trackerItemId` | the tracker | The one canonical item |
| `workRevision` | the tracker | A monotonic number for the item's material content |
| `workBindingId` | Overlord | One binding per item for its whole life, a random 128-bit id. Reserved locally before any call names it |
| `dispatchAttemptId` | Overlord | One dispatch attempt of one run, a random 128-bit id. Reserved locally before the admission call |
| Proposal source id | Overlord | `proposal:<workBindingId>`: opaque to the tracker, under the configured scope and source namespace. The `workBindingId` is the proposed ticket's own binding, reserved before the call, never its parent item's. Stable across exact retry and recovery, and never reused for a different filing intent (section 5.3) |
| `TrackerWorkItem` | the tracker | A read: scope, `trackerItemId`, `workRevision`, the eligibility answer, and a bounded brief input. Not a selection and not a mutation |
| `DispatchAdmission` | Overlord asks, the tracker answers | The automatic check inside ordinary dispatch: scope, `trackerItemId`, `workBindingId`, `expectedRevision` (the revision the brief was written for), `dispatchAttemptId`, operation id. An `admitted` answer carries `admittedAt`. The verdict's window is counted on Overlord's monotonic clock from the operation's first send, and never restarts (section 7.2) |
| `OperationReceipt` | both | One admission, proposal, withdrawal or evidence call and its outcome: scope, kind, operation id, a payload digest the receiver verifies, the identity and revision it applies to, outcome. On Overlord's side an admission or a proposal that ends with no settled answer is closed `unsent` or `absent-final`, and a withdrawal never granted that the operation check stops is closed `unsent`; a granted withdrawal and evidence are never closed without a settled answer (section 9). Immutable once settled: the receipt read of a proposal answers the draft's current fate in a separate field, never in the receipt (section 9). A revision it names is that operation's provenance, never an observation of the item's current revision (section 5.4) |

One migration entry, the next free one (the plan re-measures it with
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`), adds seven tables.
Every tracker table and column is in this one migration, which W1 ships below the guard floor, so the floor build
knows all of them (section 4.3):

| Table | Key columns | Notes |
|---|---|---|
| `tracker_scope` | `project`, `programme` (primary key), `space`, `initiative`, `contractVersion`, `state` (`on`, `off`, `retired`), `guardFloor`, `offRequestedAt`, `offDrainedAt`, `retiredBy`, `retiredAt`, `setBy`, `setAt` | The opt-in, as the key described it. Never deleted: a `retired` row is history (section 4.1) |
| `tracker_lane` | `programme` (primary key), `paused`, `cause`, `since`, `generation`, `verifiedGeneration`, `verifiedKeyDigest`, `observedKeyDigest`, `verifiedGrantDigest`, `verifiedGrantOps` | The lane's paused fact. `generation` rises, and never falls, on every pause and every grant change Overlord learns of (section 4.2). `verifiedGeneration` is the generation under which the current key last verified; no new attempt is reserved while it is behind `generation`. `verifiedKeyDigest` is the fingerprint of that key, a one-way digest and never the key, checked at every send but the grant read (section 4.2). `observedKeyDigest` is the fingerprint of the key in the slot at the last comparison, so every observed change raises the generation once (section 4.2). `verifiedGrantDigest` is the fingerprint of the self-description that last verified, and `verifiedGrantOps` its advertised operations, which every proposal and withdrawal send is checked against at its take (section 4.2). First written by the opt-in's commit (section 4.1). One writer: `TrackerStore` |
| `tracker_bindings` | `id` (the `workBindingId`), `programme`, `planKey`, `itemId` (unique once known), `state`, `latestRevision`, `takenRevision`, `recorded`, `failedReason`, `replaces`, `draftState`, `lossEpoch` | One row per item. `latestRevision` is the highest revision observed (section 5.4), and `takenRevision` the one `plan take` last took. No run's revision is kept here: a run's comes from its consumed admission. `recorded` turns true when the tracker first records the binding. For a proposed ticket, `replaces` names the binding whose draft it replaces, and `draftState` is its draft's fate (section 4.1). `lossEpoch` rises, and never falls, on every loss of eligibility Overlord observes for the item, and on every checked answer that its current eligibility cannot be verified (section 7.1) |
| `tracker_revisions` | `bindingId`, `revision` (primary key together), `digest`, `briefInput`, `source`, `seenAt` | The bounded brief input per revision, with where it came from. Never updated |
| `tracker_receipts` | `operationId` (primary key), `scope`, `kind`, `payloadDigest`, `bindingId`, `revision`, `answeredRevision`, `runId`, `attemptId` (admission rows only, unique among them), `consumedAttemptId`, `laneGeneration`, `lossEpoch`, `outcome`, `result`, `admittedAt`, `sentAt`, `firstSendMono`, `firstSendProcess`, `settledAt`, `consumedAt`, `retiredAt` | Every admission, proposal, withdrawal and evidence call, journalled before it is sent. A row that ends without a settled answer has `outcome` and `retiredAt` set, written with its local outcome (section 9): an admission's or a proposal's `unsent` or `absent-final`, and a withdrawal's `unsent` only when it was never granted and the operation check stopped it. A granted withdrawal and every evidence row are never closed without a settled answer. `revision` is the one the request names, and `answeredRevision` the one the answer named: both are provenance, and neither moves the binding (section 5.4). `laneGeneration` and `lossEpoch` are the lane's generation and the binding's loss epoch when an admission attempt was reserved (section 7.2). An admission row with `consumedAt` set is the run's consumed admission: its scope, binding, revision and run are never changed after, and every piece of that run's evidence takes them from it (section 6). `firstSendMono` and `firstSendProcess` are the monotonic reading and the server process's identity at the first send, written once and never moved by a retry or recovery; `sentAt` is wall time, for display only. A unique index on `runId` over admission rows not yet consumed or retired allows one open attempt per run. **The unique attempt field is admission-only.** `attemptId` is set on admission rows and nowhere else, and its unique index covers admission rows only: one attempt, one admission receipt. An evidence row names the consumed admission it is about in `consumedAttemptId` instead, which is not unique: every piece of one run's evidence carries the same value, across distinct operation ids (`dispatch`, `pr`, each `review` round, `run`), their receipts, and any resend or recovery of one of them under its own operation id (section 9) |
| `tracker_launches` | `attemptId` (primary key), `runId`, `briefDigest`, `mailId`, `deliveryId`, `createdAt` | One row per consumed admission, written in the transaction that consumes it, with the brief's mail and delivery (section 7.2). Never updated |
| `tracker_evidence_owed` | `id` (primary key), `bindingId`, `runId`, `consumedAttemptId`, `kind`, `seq`, `payloadDigest`, `body`, `createdAt`, `operationId`, `dischargedAt` | One row per piece of evidence Overlord owes, written in the transaction that records its event (section 6). `consumedAttemptId` is the consumed admission of the work run the evidence is about, repeated on every obligation of that run and copied to the evidence receipt journalled from it. Discharged only when its receipt settles as received (`ok`). A refused or conflicting call settles that call only, and the row stays owed (section 6) |

### 5.3 The binding id is reserved first; the tracker records it at admission or filing

A binding gets its id in Overlord before any call names it. There is no acknowledgment round trip.

- **An item filed by someone else.** The pickup pass reserves the binding (`Inbound`) at first sight, locally, with
  no call. The coordinator's `plan take` moves it to `Planned`, still locally. Overlord has no authority to update plans
  or write status in the tracker. The tracker first records the binding only at a successful dispatch admission, in
  the same commit as that admission's receipt.
- **A ticket the coordinator adds.** Overlord reserves the binding (`Proposed`) and sends one proposal: a scoped draft
  with the stable source id. The item exists only once the tracker's filing approval has run (section 6). When the
  pickup pass reads the item carrying that source id with verified provenance (below), Overlord attaches it and the binding moves to `Inbound`: attached,
  not taken. Attaching takes no revision and leaves `takenRevision` unset. The coordinator's ordinary `plan take`
  then moves it to `Planned`, as for any inbound item, and dispatch is refused until it does. A plan declaration is
  never filing authority, and there is no create or upsert from Overlord.
- **A filed proposal keeps its own binding.** An item carrying a Overlord proposal source id can reach Overlord by two paths:
  the generic read of eligible items and the lookup by source id. It can be ready in the tracker, and so eligible,
  before the lookup has settled. The rule is that the original proposal binding wins. Both paths apply their answers
  in `TrackerStore` transactions on the one coord.db handle, so they are serialised, and each applying transaction
  checks the item's source provenance before anything else. Attaching needs verified, positive provenance, never a
  matching string: the tracker's checked answer that the item is in this scope, that its origin is Overlord's own draft,
  and that the source id is committed with this item as the canonical item of that draft's approved filing (section
  9). An item with that answer for a binding of the scope is attached to that binding only, and the generic path reserves no `Inbound` binding for it and queues no inbound mail. The
  coordinator gets the one attachment mail. An item carrying a Overlord source id whose binding is `Dropped` is the
  tracker's (section 6), and the generic path reserves nothing for it either. `itemId` is unique in
  `tracker_bindings`, so even a path that skipped the check could not give the item a second binding; the check is
  what makes the proposal binding the one that holds it.
- **Inbound only on a checked absence of a source.** Three answers stay apart. Verified positive provenance attaches
  the item to its proposal binding (above). A checked answer that the item carries no source makes it ordinary
  inbound work. Anything else is neither: a source field that is missing from the answer, unreadable, unavailable or
  not checked by the tracker, and a Overlord source string whose provenance is not verified, which is not a positive
  result. For those the applying transaction reserves no binding, attaches nothing and queues no mail for the item, and the
  item stays unbound. No new mechanism retries it: the next pickup pass reads the item again and decides afresh. No
  operator item and no per-pass mail is raised for it; the scope's lane status in the console counts the items held
  this way, beside the lane's cause.
- **The generic path's half ships first.** The generic path's source-id check, the recognition, the suppression and
  the checked-absence rule ship in the first build that has a pickup pass (W4), before any build that sends a proposal (section 12). It reads
  the source id's `proposal:` namespace and the persisted `tracker_bindings` rows, so it recognises a proposal any
  build sent. On a build with a pickup pass but no outbound lane, an item carrying a Overlord proposal source id gets no
  `Inbound` binding and no inbound mail, and is not attached there: it waits, unattached and undispatchable
  (`tracker-item-unbound`), until a build with the outbound lane attaches it to its proposal binding as above.
- **One source id, one filing intent.** The draft's payload is fixed when its receipt is journalled. An exact retry
  or a recovery sends the same source id with the same payload. A changed payload under an old id is refused locally
  with `operation-conflict`, and the tracker refuses it as `conflict`. A genuinely new filing intent, a ticket the
  coordinator adds, always gets a new binding and a new source id.
- **A replacement never competes with the draft it replaces.** When the coordinator changes a proposed ticket before
  approval, the change is a replacement of the same work. Overlord reserves a new binding and a new source id for it,
  with `replaces` naming the old binding, and holds it (`Held`): nothing is sent for it yet. The old draft is resolved
  first, by a withdrawal under the serialisation of section 6:
  - **the withdrawal settles as withdrawn:** the old binding is dropped, and only then is the replacement's draft
    sent and its binding moved to `Proposed`;
  - **the outcome is uncertain:** the replacement stays held, and the coordinator is told once. It is sent only if
    the withdrawal later settles as withdrawn;
  - **the withdrawal is refused because approval won, or the tracker does not offer withdrawal:** the replacement is
    dropped unsent. The old binding stays `Proposed`, and its item is attached if filing makes one. The coordinator is
    mailed with the change it wanted, so it can act once the item exists.

  Overlord never sends a second draft that could file the same work while the first one still can.
- **The crash between the tracker's commit and Overlord's settle.** The tracker has recorded the result, and Overlord's
  receipt is still pending. On restart Overlord reads the receipt by the same operation id before it sends anything.
  Found: it settles the same binding. Absent: it resends the same operation with the same id and payload. Unavailable:
  it waits. No path mints a second binding id or a second draft, and no path retries under a fresh id.
- **A later revision is not a new handoff.** When Overlord observes it, it raises the same binding's `latestRevision`
  (section 5.4).

### 5.4 Current work is checked against the current revision

- Every command that acts on current work is checked strictly against the binding's `latestRevision`: taking the item
  (`plan take`), moving or re-pointing its ticket (`plan ticket move`), and dispatch (section 7.2). A command naming an
  older revision is refused with `tracker-revision-stale`, with the current revision in the answer.
- **What moves `latestRevision`: observations only, and only upward.** Two answers are observations of the item's
  current revision: the pickup pass's scoped work read, and an admission's `stale` answer, which names a newer
  revision. Each sets `latestRevision` to the larger of its value and the one stored, in the transaction that records
  it. Nothing lowers it. So a delayed or reordered read never takes the binding back.
- **A receipt is provenance, never an observation.** The revision a request named and the one its answer named are
  kept on that receipt only (`revision`, `answeredRevision`). Settling a receipt, recovering it or replaying it never
  writes `latestRevision` or `takenRevision`. A receipt for revision r that settles after r+1 was observed leaves the
  binding at r+1. If it is an admission, it is then stale against the latest revision, so it is retired unused and
  launches nothing (section 7.2).
- **Only `plan take` sets `takenRevision`.** It is the coordinator's ordinary act, and it takes a revision Overlord has
  observed. Newer work on a taken binding reaches the coordinator by the existing path: the binding moves to
  `Revised`, the coordinator is mailed, and dispatch waits for `plan take` of the newer revision. An untaken
  (`Inbound`) binding stays `Inbound` at the newer latest revision until the take (section 5.5). No receipt,
  evidence or proposal takes a revision.
- **Overlord's own writes are not material.** Evidence and proposals never make a revision (section 2, item 7), so the
  next pickup read finds the revision it already knew, and the coordinator is not mailed about Overlord's own write. A
  newer revision the tracker makes is its material change, and it is mailed as any other to the coordinator of a taken
  binding; an untaken (`Inbound`) item is not mailed again, since its one inbound mail stands (section 5.5).
- **A run's evidence uses that run's admission.** Scope, binding and revision come from the work run's consumed
  admission, never from the binding (section 6). Scope and revision checks still apply. If that revision is older
  than the current one, the tracker records the evidence as history only. It never advances current work, and Overlord
  never offers it as proof for a later revision. Evidence naming a revision Overlord never saw for that binding is refused
  locally.

### 5.5 A binding's states

```mermaid
stateDiagram-v2
  [*] --> Inbound: eligible item read, id reserved
  [*] --> Proposed: coordinator adds a ticket, draft sent
  [*] --> Held: coordinator changes a proposed ticket, replacement reserved, not sent
  Held --> Proposed: old draft withdrawn, replacement sent
  Held --> Dropped: approval won, no withdrawal offered, drop, or scope off
  Inbound --> Planned: plan take
  Inbound --> Inbound: newer revision seen, latest raised, still not taken, no second mail
  Inbound --> Closed: coordinator closes it, or scope off
  Proposed --> Inbound: filing approval made the item, Overlord attached it, not taken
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

*Figure 4. A work binding's states, all kept in Overlord. Only `Planned`, an item attached and taken, goes through
admission: `Inbound`, `Proposed` and `Held` are never dispatched, and an attached proposal waits in `Inbound` for
`plan take` like any other item. Every waiting state has an exit on a refusal or a
conflict and an exit by drop, so no binding can wedge. A newer revision while `Running` keeps the state and mails the
coordinator. A newer revision while `Inbound` keeps the state too: the item stays attached or reserved, not taken.*

- **A newer revision before the take.** An `Inbound` binding, reserved by the pickup pass or attached from a filed
  proposal, has no taken revision, so a newer revision has no taken work to supersede. It stays `Inbound`: still
  attached or reserved and untaken, with `latestRevision` raised to the newer revision and `takenRevision` still
  unset. It is not attached again, no second binding is reserved, and no second inbound or attachment mail is
  queued. The coordinator's ordinary `plan take` then takes the latest revision; a take naming the older one is
  refused `tracker-revision-stale`, with the current revision in the answer (section 5.4). Only a taken binding
  (`Planned`) moves to `Revised`.
- `bindingStep(state, event)` in `policy.ts` decides every move. A table test lists every pair, and a second test
  asserts every non-terminal state reaches a terminal one.
- **`Failed`** records why in `failedReason` and mails the coordinator. Overlord resends nothing. The coordinator takes
  the current revision again, or drops the ticket. A failed proposal has no item, so its only way on is a drop.
- **A `Proposed` or `Held` ticket is not dispatchable.** It has no canonical item, so its dispatch is refused with
  `tracker-item-unbound`. That holds while the lane is paused too, and in the window after filing approval made the
  item but before Overlord attached it. The coordinator may plan the ticket and prepare its brief. Dispatch waits until
  the item is attached, taken and ready, and then goes through admission like any other.
- **Evidence failures do not move a binding.** A refused or conflicting evidence call settles that call's receipt as
  such and mails the coordinator; the run goes on. The evidence obligation is not discharged by it and stays owed
  (section 6).
- **Dropped and abandoned send no cancel.** An abandoned run sends its run evidence. A dropped ticket sends nothing,
  except that a dropped `Proposed` ticket's unapproved draft is withdrawn where the tracker allows it (section 6). A
  filed item stays as the tracker holds it.
- An item closed, deleted or made ineligible in the tracker is mail to the coordinator. The coordinator drops the
  ticket or ends the run. Overlord does neither by itself. The observation also raises the binding's `lossEpoch`, so an
  admission not yet consumed is refused (section 7.2).

## 6. Overlord → tracker: proposals and evidence

This section covers everything Overlord sends besides the admission. It is the outbound lane, driven by the same events
as Linear's sync. It sends nothing else.

- **Proposals.** When the coordinator adds a ticket with no item, the lane sends one scoped draft with the stable
  source id, `proposal:<workBindingId>` (section 5.2). Title and body pass the `tracker-egress` redactor and the
  public-text check (hierarchy §6.1) first. A lost reply to Overlord's submission is recovered by the same source id and
  the same payload. A lost result of the tracker's own filing is a different case, recovered by reads only (section
  9). A
  change to a proposed ticket is a replacement, held until the old draft is withdrawn, and never a replay (section
  5.3). A proposal files at most once: it attaches to the one canonical item its approved filing made, and its
  ticket cannot be dispatched before that attachment and the item's readiness in the tracker (section 7.2). In the
  pilot there are no automatic tickets for run-less PRs.
- **Filing is the tracker's, with a person's approval.** The key can submit a proposal; it cannot approve one. A
  person in the tracker approves the exact draft and the exact steps before the canonical item is created. One
  approval may cover a bounded set of exact steps shown together, never a standing approval for whatever the key
  sends later. When the approved filing runs, it asks for no second approval. This is the one filing difference from
  Linear's follow-ups. It is not a per-brief or per-dispatch approval. It holds back only the follow-up's own
  dispatch, as Linear's filing does: the dispatch waits for the item (section 7.2). Standing automatic filing would
  be a change to the tracker's approval model, and is out of scope for the pilot.
- **Withdrawing a pending draft.** When a `Proposed` ticket leaves Overlord's plan (a drop, a replacement, or the scope's
  off), the lane may withdraw that draft. The withdrawal is narrow:
  - it is part of the proposal capability, not a cancel or a general write, and it applies only to Overlord's own exact
    draft that no person has approved yet;
  - the tracker serialises it against approval. If the withdrawal comes first, the draft can no longer be approved.
    If the approval comes first, the withdrawal is refused, even when filing has not yet written the item;
  - it is a receipted call (`withdraw:<bindingId>`, section 9). Its receipt and the tracker's audit result are kept;
  - an ambiguous submission or withdrawal is reconciled by its receipt before anything else is sent for that draft.

  The tracker advertises the withdrawal in the key's self-description only where it is atomically ordered against
  approval and scoped to the caller's own unapproved draft (section 10). When it is not advertised, Overlord sends no
  withdrawal, and that is checked at the send itself against the grant verified at that moment (section 4.2), so a
  description that stops advertising it after the withdrawal was queued stops the withdrawal too: it mails the coordinator that the draft is still pending at the tracker, and the draft stays the
  tracker's to approve or reject. A refused withdrawal (approval came first) is mail to the coordinator too. After a
  drop, the item that filing then makes is the tracker's: Overlord attaches nothing to the dropped binding, and dropping a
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

  The tracker alone decides whether a transition is legal, through its own state and record gates. Overlord has no
  status setter, and no automatic cancel. **Evidence is a record, not a state move.** Each entry is attached to the
  canonical item, where a person can see it. Any move of the item, its start and its gated completion included, is
  made by the tracker's own authorised transitions and gates, never by the evidence call itself. None of the four
  kinds ever moves the canonical item, even where the tracker's workflow would allow the move at that moment. For the
  scope, evidence takes the place of Linear's automatic status sync: Overlord records what happened, and the item's start
  and Done are the tracker's own separate transitions. That adds no operator tap and no brief approval in Overlord. A
  programme's end sends `run` evidence for each of its open runs; a binding with no run sends nothing, as a drop does.
- **Evidence is owed in the transaction that records its event.** For each row of the table above, the transaction
  that records the event also writes a `tracker_evidence_owed` row for it, through `TrackerStore`'s in-transaction
  writer:
  - `dispatch`: the consuming transaction in `CoordStore#dispatchRun` (section 7.2);
  - `pr`: the transaction that records the run's PR;
  - `review`: the transaction that closes the review run, owed on the exact work run it reviews;
  - `run`: the transaction that makes the run terminal, `closeRun` and the abandon and programme-end paths among
    them, the way `closeRun` already writes its `run_close_untold` row inside its own transaction (D-8073).

  So no run becomes terminal, and no event is recorded, while its evidence is not yet owed durably. A crash after the
  commit leaves the obligation, and the outbound lane picks it up on restart. The lane journals the evidence receipt
  from it, by the same operation id, and marks it discharged in the transaction that settles that receipt as
  received (`ok`). Only that outcome discharges it. A `refused` or `conflict` answer settles that call only: its
  receipt is kept, the obligation stays owed, and the coordinator is mailed once. Overlord does not resend the same
  payload, does not discard the obligation, and sends the evidence nowhere else, to Linear or any other tracker. An
  `unavailable` or unknown answer leaves the receipt pending, to be reconciled by its operation id. An obligation is
  never deleted. While the lane is paused, while the scope is off and draining, or on a rollback to the floor build,
  obligations stay owed. Retirement waits until every one is discharged (section 4.1), so an obligation the tracker
  refused holds retirement. The pilot has no way to dispose of one; that would be a separate, explicit decision
  (Later). The obligation is the event's own write, not a second writer of it.
- **Evidence takes its run's admission, never the binding's state.** Every piece of `dispatch`, `pr`, `review` and
  `run` evidence names one work run. Its obligation records that run's consumed admission (`consumedAttemptId`): for
  `dispatch`, `pr` and `run`, the admission the run's own dispatch consumed, found by its `runId`; for `review`, the
  admission of the work run the review's `reviews` names. The evidence's scope, binding and revision are read from
  that admission's receipt, which never changes after it is consumed. Nothing in this path reads `latestRevision`,
  `takenRevision`, the binding's state, or another run's attempt. So when run A has ended and run B has been
  dispatched on the same binding at a newer revision, A's late evidence still names A and A's revision, and the
  tracker records it as history.
- **No hierarchy writes.** No level, title or scope is written. No drift pass watches the tracker.
- **A call that keeps failing** marks the binding or the receipt failed and mails the coordinator, as the Linear sync
  does. A failed evidence call never discharges its obligation.

## 7. Tracker → Overlord: pickup, edits and dispatch

This section covers what the tracker sends back, and the one machine check at dispatch.

### 7.1 The pickup pass and eligibility

An L4 timer, every 60 s by default, runs only while the scope is `on`. While the lane is paused or its grant is
unverified, the timer makes only the grant read, the one call exempt from the send-time checks (section 4.2), and
reads no item until that read verifies. (While the scope drains after off, the outbound lane still reconciles
receipts and sends the live runs' evidence.) It reads the scope's `TrackerWorkItem` records, its groups and
milestones, the items that carry a Overlord proposal's source id, and the key's self-description. A read changes nothing at the tracker and needs no receipt.
`unavailable` (the read failed) is never folded into `ineligible` (the tracker says the item is not ready for work).

**Eligibility is derived from the tracker's own state.** For the pilot, an item is eligible when all of these hold:
it is an engineering item in the opted-in space and initiative, and a checked member of the opted-in programme; the
tracker's own workflow has it ready for work, or has it started with no live run holding its binding; its current
record has been checked and confirmed in the tracker; and it carries no start blocker of the tracker's own (such as a mark that its goal changed). An answer that is missing, unreadable or unverifiable cannot admit the item.

**Membership is positive and checked.** The adapter needs, for each item it reads into the programme or admits, a
positive membership answer that the tracker has checked against the opted-in programme. An answer that is absent,
unverifiable, or derived from a wider default (the whole product, the whole space, or a default grouping) is not
membership: the item is not read into the programme, gets no binding, and cannot be admitted. There is no fallback
from a missing association to a wider one. How the tracker records and checks membership is the tracker's own design;
the adapter relies only on this guarantee.

**Membership covers the hierarchy too.** The same rule holds for the groups and milestones the pickup pass reads and
shows the coordinator (section 5.1). Only a group or milestone with a positive, checked membership answer for the
opted-in programme enters that projection. Another product's group in the same initiative, and that group's
milestone, are not shown, are not offered to the plan and anchor nothing, even though they share the initiative.

- There is no ready flag for Overlord, no tap, and no per-brief review. Work already ready under the tracker's own
  workflow meets no new gate.
- Taking an item into Overlord's plan does not make it eligible. A backlog item in the plan is still not eligible, and
  its dispatch is refused with `ineligible`.
- **The started state is eligible on re-dispatch, never for a second live run.** After a run on the binding has
  ended or been abandoned, the item is usually in the tracker's started state, moved there by the tracker's own native
  start. It stays eligible, so the coordinator can take it and dispatch again (section 7.1's revision handling, and
  `Running --> Planned` in section 5.5) with no person moving it back to ready. While a run holds the binding it is
  not: Overlord sends no admission for a binding a run holds (only `Planned` goes through admission), and the tracker
  refuses one for a started item whose binding a live run holds.
- This is not "ready by plan", and it does not claim the tracker's preparation is free of people. Getting an item
  ready may involve a person in the tracker, as it does for all its work. Overlord adds nothing to that.
- The tracker re-checks these conditions, with the expected revision, at every dispatch admission (section 7.2).

What the pass does:

- **A new eligible item** whose source field is checked and holds no Overlord proposal source id gets a binding reserved
  as `Inbound`, and the programme's coordinator gets one mail. A source that cannot be checked reserves nothing, and
  the next pass reads the item again (section 5.3). The
  coordinator reads the brief input inside the `untrusted` fence and decides by its own goals, as with an inbound
  Linear issue: take it into the plan with `plan take`, close it with a reason, or raise a `decide` item for the
  operator when it would change the programme's scope. Reading an item never starts a run.
- **An approved proposal** is attached to its `Proposed` binding by its source id's verified provenance (section
  5.3), and the coordinator gets one mail.
  The binding moves to `Inbound`, not taken; the coordinator takes it with `plan take`. This holds when the item
  first shows up in the generic read of eligible items, before the lookup by source id has settled: the proposal
  binding wins, no second binding is reserved and no inbound mail is queued (section 5.3).
- **A new revision** of a bound item is stored and raises `latestRevision`.
  - Before the take, while the binding is `Inbound` (reserved, or attached from a filed proposal), it stays
    `Inbound`, untaken, at the newer latest revision. It is not attached again, and no second inbound or attachment
    mail is queued: the coordinator's `plan take` takes the latest revision (section 5.5).
  - Before dispatch, once taken, it is mailed to the coordinator and supersedes the pending brief. The binding moves
    to `Revised`, and dispatch is refused until the coordinator takes the new revision with `plan take`, writes the
    replacement brief for it and dispatches again. No operator approval.
  - After dispatch it is mailed to the coordinator, and the run goes on. The coordinator handles it under its normal
    authority: keep the run, send the worker a correction, or end it and dispatch again. It is not an operator
    item. Code and PR review are unchanged.
- **Materiality is the tracker's.** A new revision means a material change. Evidence entries, proposals and display
  edits do not make one. Overlord never diffs text to guess.
- **Where tracker text goes.** Every stored piece of tracker text records its source (scope, item and revision). A
  session sees it only inside the `untrusted` fence: in `plan show`, in the mail, and in a brief that quotes it. The
  dispatch request step refuses a brief that contains a fence-breaker, with `brief-fence-breaker`.
- **No live coordinator.** The mail waits in the durable store, and the stall watch's coordinator-deaf arm covers it.
- **A loss of eligibility is recorded.** When a read or an admission answer says a bound item has lost what made it
  eligible at its revision (it answers `ineligible`, its brief input withheld or no longer available, not found or
  closed, its membership no longer positive, or a start blocker), the transaction that applies the answer raises the
  binding's `lossEpoch`, and the coordinator is mailed as before. `lossEpoch` only rises. An admission reserved under
  an older loss epoch is never consumed (section 7.2).
- **No answer, and an answer that eligibility cannot be verified, are two different things.**
  - A pickup poll that failed, and so returned no result for the item, is not an eligibility observation. The item's
    absence from a failed or unavailable answer is not `not found`, which is the tracker's checked answer. On its
    own it raises nothing and refuses nothing. A pause that the failure causes, or a grant that has not verified,
    still blocks by its own rule (section 4.2), never through `lossEpoch`.
  - A checked answer for this item saying that its current eligibility cannot be verified is an observation. It
    raises the binding's `lossEpoch` like a loss, at the same revision too, so every unused verdict for the binding
    is invalidated and the dispatch is refused `tracker-eligibility-unverified`. The coordinator is mailed. Such an
    item cannot be admitted until a later answer says it is eligible, and then only by a new admission.

**A response is applied under the scope it was asked for.** A pickup read and a lookup by source id are answered
outside any transaction, so either can be in flight when the scope is turned off. The `TrackerStore` transaction that
applies the answer reads `trackerScopeOf` again. For anything but `scoped` it applies nothing from a pickup read: no
binding is reserved, no item is attached, and no pickup mail is queued. The reads the drain still needs keep working:
receipt reads, draft-fate reads (section 6), and a lookup by exact source id, which may record a proposal's
`draftState` as `filed` but never attaches the item. So an item filed after off is never attached, and a response that
started before off applies nothing new after it: no reservation, no attachment and no pickup mail. A checked draft
fate it carries is still recorded (section 9).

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
  key. It is never discarded, never sent for another run and never sent to Linear. The queue is the evidence
  obligation the review's close writes (section 6).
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
   that attempt is reused or settled; Overlord never sends a new operation id while an earlier one is unknown. Otherwise
   a new attempt is reserved, but only while the lane is not paused and its `verifiedGeneration` equals its
   `generation`: after a key or grant change Overlord knows of, no new attempt is reserved until the replacement grant
   has verified, and the dispatch is refused `tracker-admission-pending` with no admission call (section 4.2). It may
   make the grant read, the one exempt call; even when that read verifies, this dispatch stays refused, and the next
   dispatch reserves under the caught-up generation. The new attempt
   records `expectedRevision` from the body's `trackerRevision`, with the lane's generation and the binding's
   `lossEpoch`, and the one call is made through the rate service's admission lane, bounded by its deadline.
4. **`tracker-admitted`**, a new step: the settled verdict must be `admitted`, within its validity window, reserved
   under the lane's current generation and the binding's current `lossEpoch`, and `expectedRevision` must still equal
   `latestRevision`. That comparison is of the brief's revision with `latestRevision`, and `takenRevision` never
   stands in for it. The consume checks the taken revision as well, as a separate check (below).
5. **`before`, `bind`, `resume`, `act`**, as today.
6. **Consume.** `CoordStore#dispatchRun`, the one transaction that moves the run to `dispatched`, before the brief
   is sent, is the final check. In that transaction it checks again:
   - that the verdict is inside its window;
   - that the scope still answers `scoped`;
   - that the scope's lane is not paused, as `tracker_lane` records it locally;
   - that the lane's `generation` still equals the attempt's `laneGeneration`, so no pause or grant change has come
     between the admission and now, even one that has since cleared, and even one that only a grant read's applying
     transaction observed (section 4.2);
   - that `expectedRevision` still equals the latest known revision;
   - that the binding's `lossEpoch` still equals the attempt's, so no loss of eligibility Overlord has observed since the
     admission, and no checked answer that eligibility cannot be verified, at the same revision, is passed over;
   - **the current association:** that the run's ticket, read now in this transaction, is still bound to the
     attempt's binding; that the binding is still `Planned`, attached and taken, not dropped, closed, failed or moved
     to another ticket; and that its `takenRevision` still equals the attempt's `expectedRevision`. The earlier
     `request` check of the binding is not enough on its own: the coordinator may drop the ticket, or detach or
     re-point it with `plan ticket move`, after that check and before this transaction, while the tracker's revision,
     the grant, the eligibility and the window all stay as they were. Such a dispatch is refused
     `tracker-item-unbound`. A drop or a detach retires nothing by itself; this refusal, a definitive local refusal,
     retires the attempt unused;
   - **the unretired check:** that the attempt is neither consumed nor retired, read from its receipt row, with
     `consumedAt` and `retiredAt` both unset. A caller that passed `tracker-admitted` before another path retired
     the attempt is refused here.

   Then it consumes the attempt. `TrackerStore` writes coord.db through the same
   handle, and its in-transaction write is called inside that `tx()`, the way
   `server/src/coord/overlordAuthorityJournal.ts#txWithAuthorityReceipt` joins a journal append to its caller's
   transaction. Any failed check refuses the whole transaction, so the run stays undispatched. A verdict that expires
   between the earlier steps and this transaction launches nothing. A failed or unmeasurable expiry check refuses;
   it never admits.

   **The launch is written in the same commit.** The consuming transaction also writes the launch, so a consumed
   admission always has exactly one brief owed:
   - the brief is frozen here. Its body is the one the coordinator wrote for `expectedRevision`, and nothing changes
     it after this commit;
   - the brief's mail and its delivery are inserted inside the transaction through
     `server/src/coord/rundefsTx.ts#insertSystemMailTx`, which opens no transaction of its own and already runs inside
     its callers' transactions in other lanes. The mail keeps the subject `WAVE_BRIEF_SUBJECT`, so the brief watch
     sees it;
   - a `tracker_launches` row binds the consumed `attemptId` to the run, the brief's digest, and that mail and
     delivery. The delivery is the launch's one delivery identity, for the life of the run;
   - the `dispatch` evidence obligation is written in the same transaction (section 6).

   On `main` today the route queues the brief after `CoordStore#dispatchRun` commits, through `queueSystemMail`
   (`server/src/coord/dispatch.ts#dispatchRun`). A crash between the two leaves a dispatched run with no brief. For a
   scoped run that gap is closed by the insert above. Unscoped dispatch is unchanged.

   **The recovery contract.** Once the transaction commits, the launch is owed, and recovery only ever delivers that
   one brief again:
   - **a crash before the brief is sent:** the mail and its delivery are already durable and outstanding. On restart
     the mail sweep (`FleetWatcher.sweepMail` in `server/src/watch.ts`, reading `CoordStore#dueDeliveries`) delivers
     that delivery. Nothing re-admits, and nothing reserves a new attempt;
   - **a lost delivery acknowledgment:** the same delivery is replayed by the mail sweep's replay arm, and the brief
     watch (`server/src/coord/briefwatch.ts#briefStep`, run by `sweepBriefs` in `server/src/watch.ts`) wakes it once
     more and then tells the claimant `brief-not-taken`. Both act on the same delivery. Neither dispatches, mints a
     new delivery or makes a new admission;
   - **a repeated dispatch call for the same run:** the run is already dispatched and the attempt consumed, so the
     route refuses it, and it makes no tracker call.

   So one consumed admission makes one logical launch, with one delivery identity, whatever crashes or replies are
   lost.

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
  D->>S: one transaction: window, scope, lane pause and generation, revision, loss epoch, the ticket's current binding and taken revision, unretired and unused checked again, a-1 consumed, run marked dispatched, launch row, brief mail and delivery, dispatch evidence owed
  S->>F: the mail sweep delivers the brief, replaying the same delivery until it is taken
  Note over S,T: the outbound lane then sends the owed dispatch evidence
```

*Figure 5. The automatic admission at dispatch. No person acts. Local checks run before the tracker is called, and
the attempt is consumed in the same transaction that marks the run dispatched, after the window, the scope, the
lane's pause and generation, the revision, the loss epoch, the ticket's current binding and taken revision, and that
the attempt is unretired and unused are checked once more. The same commit writes the launch and
the brief's mail and delivery, so recovery only ever delivers that one brief again.*

**What admission proves, and what it does not.** The tracker orders its check against its own edits. It is the
tracker-side ordering point, not proof that the two systems committed at the same moment. So there are two edit
windows, handled differently:

- an edit after the tracker's check that Overlord sees **before** the consuming transaction stops the launch: the
  `tracker-admitted` step and the transaction itself compare `expectedRevision` with `latestRevision`;
- an edit Overlord sees only **after** the run is marked dispatched is an edit after dispatch: mail to the coordinator,
  never a silent rewrite or restart.

**Attempt rules.**

- **One open attempt per run.** The unique index of section 5.2 enforces it.
- **Retire only after settle.** An attempt is retired only once its receipt has settled. An uncertain attempt is
  reconciled by its original receipt, never replaced.
- **A verdict has a validity window of 120 s**, agreed with the tracker side. Overlord counts it from its own first
  send of the admission, which is never later than the tracker's admission, so Overlord's count never outlasts the
  tracker's. It never restarts: not on an exact retry, not on a resend after an `absent` receipt read, and not on a
  receipt recovery. Past the window the verdict is retired. A receipt recovered after the window tells Overlord the
  outcome; it is not permission to queue now.
- **Elapsed time is monotonic.** At the first send Overlord journals `firstSendMono`, a reading of the server process's
  monotonic clock, with `firstSendProcess`, that process's identity. Elapsed time is that clock now minus that
  reading, in the same process. The wall clock (`sentAt`) is never used for the window, so a wall-clock change moves
  nothing. When elapsed time cannot be established, the attempt recovers its outcome only and never admits. That
  happens after a server restart, because the process differs, and when either field is missing or unreadable. The
  next dispatch needs a new admission.
- **A pause Overlord knows of ends an unused verdict for good.** A verdict is reserved under the lane's `generation`. A
  pause or a grant change after the admission raises it (section 4.2), so the verdict can never be consumed, even if
  the lane resumes and the window has not run out. The attempt is retired as invalidated, and its receipt keeps the
  outcome only. The next dispatch needs a new admission, made under the new generation.
- **No new attempt before the replacement grant verifies.** After a key or grant change Overlord knows of, the lane's
  `verifiedGeneration` is behind its `generation` until the key now in the slot verifies. Until then no attempt is
  reserved and no admission call is made (section 4.2). An attempt already open is reconciled by its receipt as
  before, and its verdict is invalidated by the generation.
- **The key is checked again at the send.** An attempt reserved before a key change and held before its first send
  is not sent once the hold is released: the send's own check finds the generation moved, or a key in the slot that
  has not verified, and the attempt is retired unsent (section 4.2). An attempt that has already been sent keeps its
  operation id through recovery, and its receipt is read only with a key that has verified.
- **A known loss of eligibility refuses.** An attempt is reserved under the binding's `lossEpoch`. A loss Overlord
  observes before the consuming commit, at the same revision, raises it (section 7.1), so the verdict is retired as
  invalidated and the dispatch is refused `tracker-eligibility-lost`, not only mailed. The transaction that observes
  the loss raises the epoch and writes nothing on the attempt; the step that then refuses the attempt retires it.
  This covers what Overlord has observed. It is not a claim that a revocation at the tracker reaches Overlord at once: one
  Overlord has not seen is the tracker's to refuse at its own endpoints, and work it learns of after dispatch is mail, as
  an edit is.
- **An answer that eligibility cannot be verified refuses too; a failed poll does not.** A checked answer for the item
  that its current eligibility cannot be verified raises `lossEpoch` the same way, at the same revision, so an unused
  verdict is invalidated and the dispatch is refused `tracker-eligibility-unverified`. A poll that failed and returned
  nothing for the item is not such an answer and, alone, refuses nothing. If the failure pauses the lane, or the grant
  is unverified, that blocks by its own rule (section 4.2).
- **Retirement wins.** Retiring an attempt writes `retiredAt` in its own transaction. The consuming transaction's
  unretired check reads it, so a caller that already passed `tracker-admitted` with the old attempt cannot consume it
  after the retirement commits.
- **A definitive local refusal retires the unused verdict.** If a later step refuses (a newer revision, a refusal at
  `bind` or `act`, or the transaction), the verdict is retired and never becomes a permit. A reused attempt meets
  `admit`'s pauses and caps again before its verdict is read, and a refusal there retires it too. The next dispatch
  needs a new admission.

| Case | The attempt's verdict | Dispatch |
|---|---|---|
| A local check refuses at `request` or `admit` | No attempt reserved, no call | Refused with the local reason |
| Overlord already knows a revision newer than the brief's | No call made | Refused `tracker-revision-stale` |
| `admitted`, nothing newer seen, every later step passes | Consumed once, in the transaction that marks the run dispatched | The run opens |
| `admitted`, then a newer revision before the transaction | Retired, unused | Refused `tracker-revision-stale`. No launch |
| `admitted`, then a refusal at `bind`, `act` or the transaction | Retired, unused. Never a permit later | Refused with the local reason. The next dispatch needs a new admission |
| `admitted`, but past its validity window, at any step or in the transaction | Retired as expired | Refused `tracker-verdict-expired`. No launch. The next dispatch needs a new admission |
| `admitted`, but elapsed time cannot be established (a restart, or a missing reading) | Outcome recorded, retired unused | Refused `tracker-verdict-expired`. Never admitted on doubt |
| `admitted`, then the lane is paused before the transaction | Retired, unused | Refused `tracker-admission-pending`. No launch |
| `admitted`, then the lane is paused, or the grant changes, and is resumed or verified again inside the window, before the transaction | Retired as invalidated. The receipt keeps the outcome only | Refused `tracker-verdict-invalidated`. No launch. The next dispatch needs a new admission |
| A key or grant change is known, and the replacement grant has not yet verified | No attempt reserved; no call but the grant read | Refused `tracker-admission-pending`. Dispatch goes on once the key in the slot verifies, on the next pickup pass or dispatch, with no operator step |
| `admitted` at r, then Overlord observes a loss of eligibility at r (`ineligible`, input withheld, not found, membership lost, a start blocker) before the transaction | Retired as invalidated | Refused `tracker-eligibility-lost`. No launch. The coordinator is mailed |
| `admitted` at r, then a checked answer at r says the item's current eligibility cannot be verified, before the transaction | Retired as invalidated | Refused `tracker-eligibility-unverified`. No launch. The coordinator is mailed |
| `admitted` at r, then a pickup poll fails and returns nothing for the item, the lane unpaused and the grant verified | Unchanged: not an eligibility observation | Not refused on that account. A pause or an unverified grant the failure brings refuses by its own row |
| An attempt reserved, held before its first send, and the key in the slot replaced before the hold is released | Retired unsent: the send's check refuses it | Refused `tracker-admission-pending`. Nothing is sent under the replacement until it verifies |
| An attempt reserved while the scope is `on`, held before its first send, and the scope turned off before the hold is released | Retired unsent: the send's scope check refuses it, with the lane, generation and key checks green | Refused `tracker-scope-off`. No call |
| `admitted`, a caller passes `tracker-admitted`, then the attempt is retired before that caller's transaction | Already retired | Refused at the unretired check, with the word its retirement recorded. No run, no launch |
| `admitted`, a caller passes `tracker-admitted`, then the coordinator drops the run's ticket, or detaches or re-points it, before that caller's transaction, with the revision, grant, lane generation, eligibility and window unchanged | Retired, unused, by the consume's refusal | Refused `tracker-item-unbound` at the current-association check. No run, no launch |
| `admitted` at r, and r+1 is observed before the transaction, or a late `admitted` receipt for r settles after r+1 was observed | Retired, unused. The binding stays at r+1 | Refused `tracker-revision-stale`. No launch. The coordinator takes r+1 by the existing path |
| `admitted`, consumed, then the server crashes before the brief is sent, or the delivery's acknowledgment is lost | Consumed once | One launch. The same delivery is delivered again. No new admission |
| The ticket has no attached, taken item (`Proposed`, `Held`, filed but not attached, attached but not yet taken, or no ticket) | No call | Refused `tracker-item-unbound`, paused lane or not |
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

| Word | What happened | Overlord does |
|---|---|---|
| `ok` / `admitted` | The tracker recorded the operation | Settle the receipt. Move the binding, discharge an evidence obligation, or hold the verdict for its window |
| `refused` | The tracker said no, with a reason | Settle the call as refused. An evidence obligation stays owed. Mail the coordinator. Never resend the same payload |
| `stale` | A newer revision exists | Settle as refused. Record the revision. Refuse `tracker-revision-stale` |
| `ineligible` | The item is not ready for work in the tracker | Settle as refused. Refuse dispatch. Mail the coordinator |
| `conflict` | The tracker holds this id with another digest | Settle the call as conflict. An evidence obligation stays owed. Never resend. Mail the coordinator |
| `not-found` | The item no longer exists | Settle as refused. Mail the coordinator |
| `unavailable` | Connection refused, 5xx, rate limited | Receipt stays pending. Retry with the same id and backoff. Scoped dispatch fails closed |
| `timeout-unknown` | The deadline passed after sending | Receipt stays pending. Reconcile by the original receipt, never a fresh id |
| `malformed` | The answer broke the contract | Treat as unknown. Log one line |
| `key-missing` | No key, or unreadable | Send nothing. Pause the lane |
| `key-refused` | The grant cannot be verified, or is broader than expected | Send nothing. Pause the lane |
| `verdict-retired` | An admitted verdict met a newer revision or a definitive local refusal | Never consume it. The next dispatch needs a new admission |
| `verdict-expired` | An admitted verdict passed its validity window, or its elapsed time cannot be established | Never consume it. The outcome is recorded; the next dispatch needs a new admission |
| `verdict-invalidated` | A pause or a grant change came after an admitted verdict, even one that has since cleared | Never consume it. The outcome is recorded; the next dispatch needs a new admission under the new generation |
| `grant-unverified` | A key or grant change is known and the key in the slot has not yet verified | Reserve no attempt and send no call. Verify the key on the next pickup pass or dispatch, or, while settlement is owed, on the outbound lane's own pass (section 4.2) |
| `eligibility-lost` | Overlord observed a loss of eligibility at the attempt's revision before the consume | Never consume it. Refuse `tracker-eligibility-lost`. Mail the coordinator |
| `eligibility-unverified` | A checked answer says the item's current eligibility cannot be verified | Raise the loss epoch. Never consume an unused verdict. Refuse `tracker-eligibility-unverified`. Mail the coordinator. A failed poll with no answer for the item is `unavailable`, not this |
| `key-changed` | The key in the slot is not the one whose grant was verified | At opt-in: refuse `tracker-key-changed`, commit nothing. At a send: send nothing; when the key differs from the one the last comparison saw, raise the generation, record it in `observedKeyDigest` and pause with `grant-unverified` |

Defaults: 8 s per call, the pickup and reconcile pass every 60 s, backoff as the Linear sync's. These are defaults
the plan may tune, not settings. The 120 s verdict window is agreed with the tracker side; changing it is a change
both sides agree, not a tuning.

## 9. Idempotency and receipts

This section states the rules every admission, proposal, withdrawal and evidence call obeys. Each leaves an `OperationReceipt`,
on Overlord's side in `tracker_receipts` and on the tracker's side. Pickup reads leave none.

Before sending, Overlord records the scope, the operation id, the payload digest (SHA-256 over canonical JSON, which the
tracker verifies on receipt), the binding, the revision and the attempt it concerns, and commits that with any local
reservation. Every call is journalled this way, but only an admission's row holds the unique `attemptId`. An evidence
row records the consumed admission it is about as `consumedAttemptId`, which repeats across every piece of that run's
evidence and its retries (section 5.2).

**Preparation is not a send.** That journalled row is preparation only, and proves nothing about transport. The send
is granted at the rate service's take, in the same synchronous step as the send and only after the checks of section
4.2 pass, and that step stamps the row's `sentAt`, with `firstSendMono` and `firstSendProcess` (section 7.2). After a
restart the two sides are recovered apart:

- **Prepared, never granted** (no `sentAt`): nothing was sent, and no receipt read is made for it. Its first send
  meets every check afresh, so an opt-out or a pause defeats it even with its row committed: an admission is retired
  unsent, a proposal is not sent and its binding counts as one that sent nothing (no `draftState`, section 4.1), and
  evidence is sent only once it passes the checks.
- **Granted** (`sentAt` set): the call may have reached the tracker. It is recovered only by the receipt read, under
  its scope and its original operation id. A resend follows only a proven `absent`, with the same id and payload, and
  only when it passes the checks a first send of its kind would. A resend is safe on a momentary miss because it
  carries the same operation id: if the earlier request still arrives, the tracker commits one of the two. So while
  the scope is `off`, an admission or a proposal is never resent, and nothing can absorb a late arrival. It is closed
  locally only on `absent-final`, below: the admission is retired, and the proposal's binding counts as one that sent
  nothing, since the tracker holds no draft of it and never will. On a plain `absent` it stays pending.
- **Unmeasurable** (a stamp that cannot be read): treated as granted. It is recovered by its receipt read, and is never
  given a new send on doubt, even on `absent`. An admission or a proposal is closed only on `absent-final`, as for
  off, with the coordinator mailed once so it can plan the work again.

**A miss is not a final absence.** A receipt read that finds nothing proves only that the tracker holds nothing now.
An earlier granted request can still be on its way, and can still commit after the read. So the receipt read tells
two answers apart. `absent` is a momentary miss: it licenses a resend under the same id, and nothing else. `absent-final`
is the tracker's conclusive answer that no request carrying that operation id can commit any more: one that arrives
later is refused, never recorded. How the tracker establishes that is its own rule, as for the source id below; the
receipt contract relies only on the guarantee, and a tracker that cannot establish it answers `absent` or `unknown`.
Overlord closes a granted admission or proposal without a send only on `absent-final`. While it has neither a settled
answer nor `absent-final`, the receipt stays pending, the uncertainty stays, and retirement stays refused `scope-not-drained`
(section 4.1).

**A local close is durable, with its outcome.** A row that ends without a settled answer is closed in one transaction
with its local outcome, never left pending beside it. A prepared row that was never granted is closed `unsent` in
the transaction that retires its attempt or records its binding as one that sent nothing. A withdrawal row never
granted, which the operation check stops because the verified grant no longer advertises the withdrawal (section
4.2), is closed `unsent` in the transaction that records that stop: only its own row is closed, the coordinator is
mailed once, the submission receipt and the pending draft are unchanged, and the row is never queued again, even if
a later description advertises the withdrawal once more. An admission or a
proposal row answered `absent-final` is closed `absent-final` in the transaction that does the same. Evidence and
granted withdrawals are never closed without a settled answer: they are recovered by a same-id resend while
settlement lasts and the send-time checks allow it, and if the tracker answers one of them `absent-final`, no resend
follows, its receipt stays open, and the coordinator is mailed once, as for a refused evidence call (section 6). For
evidence the obligation stays owed; for a withdrawal no draft fate is inferred, and the draft stays `pending` until a
draft-fate read or the lookup settles it. That holds retirement, which is the safe side. Closing sets `outcome` and
`retiredAt`, so the row is no longer pending, and a restart finds the outcome and the close together or neither.
Closing it lifts only its own hold on retirement: an evidence obligation still owed, or a draft whose fate is
`pending` or `unknown`, holds retirement by its own rule.

A settled receipt is committed with its local effect, in one transaction. The order of checks is fixed: scope and
identity first, then replay. A receipt's local effect never includes moving a revision: the revisions it names are
provenance, and a late or replayed receipt never lowers `latestRevision` and never sets `takenRevision` (section
5.4).

| Case | Verdict | Effect |
|---|---|---|
| Scope or identity does not match the receipt | `refused` | Refuse before any replay. Return nothing stored |
| Same id, same digest, already settled | `replay` | Return the original result, even after the revision advances or the draft's fate changes. A replayed admission still meets its window and the final check |
| Same id, different content | `conflict` | Refuse locally with `operation-conflict`. Send nothing |
| The command's revision is older than the binding's current one, and it acts on current work | `stale` | Mutate nothing. Refuse with `tracker-revision-stale` |
| No answer, or an unreadable one | `unknown` | Keep pending. Read the original receipt before any new operation on the binding |
| The tracker has no such operation now | `absent` | A momentary miss. Only now resend, with the same id and payload, and only when a first send of its kind would pass the checks of section 4.2: so evidence and a withdrawal may be resent while settlement lasts, and an admission or a proposal never while the scope is `off`. Never a local close |
| The tracker answers that no request with this id can commit any more | `absent-final` | Never resend. An admission or a proposal: close the row with its local outcome in one transaction. Evidence or a withdrawal: close nothing; it stays owed, and the coordinator is mailed once, as for a refused evidence call (section 6) |
| The receipt read itself fails | `unavailable` | Distinct from `absent`. Send nothing. Read again later |

**The current draft fate, on the receipt read.** A proposal's receipt records the submission, and it is immutable: a
replay returns the original submitted result, even after a person approves, rejects or files the draft. What became
of the draft since is a separate field, `draftFate`. The authenticated receipt read answers it beside the receipt,
and only for the caller's own scoped proposal. The tracker sources it from its own checked draft record, never from
the receipt. No sixth call kind is added.

- **`pending`:** the draft can still file. An approved draft that filing has not yet made an item of is `pending`.
- **`rejected`** and **`withdrawn`:** as the tracker's checked draft record holds them.
- **`filed`:** Overlord records it only on a positive lookup: a scoped work read that finds an item carrying the exact
  source id, with the verified provenance of section 5.3. A matching string without it is not `filed`. A `filed` field without that lookup leaves the draft `pending` until the lookup finds the item.
- **A missing item proves nothing.** Not finding an item by the source id never proves `rejected`; only the field
  does.
- **Anything else is `unknown`.** A missing, unreadable or unrecognised field, or a failed read, is `unknown`, never
  folded into a settled word. An `unknown` draft holds retirement with `scope-draft-pending` (section 4.1).
- **What the lookup relies on.** Recovering a filing by its source id is safe only because the tracker guarantees
  this: the source id is bound to the approved filing of that exact draft, and it is committed with the canonical
  item that filing creates, uniquely. At most one item in the scope ever carries a given source id, and it is the
  item that filing made. A lost filing result is recovered by the lookup, which can find only that item; a replay of
  the submission, if one is made, returns the original submission and files nothing. How the tracker enforces the
  binding is its own rule; the receipt contract relies only on this guarantee.

**Two lost replies, recovered differently.**

- **A lost reply to Overlord's submission.** The adapter sent the proposal call and holds its pending receipt. It is
  recovered like any receipted call: the receipt read by operation id, and a resend only on a proven `absent`, with
  the same operation id, source id and payload.
- **A lost result of the tracker's own approved filing.** The filing is the tracker's operation, run on a person's
  approval. Overlord made no call for it, holds no receipt for it, and has nothing to replay. The submission receipt stays
  as it settled. The filing's outcome is learnt only from reads: the draft-fate field, and the lookup by exact source
  id that proves `filed`. Overlord never resends a proposal to recover a filing, and never mints a new source id for it.

Overlord writes the answer to the binding's `draftState`, never to `tracker_receipts`. An item filed after off stays the
tracker's: Overlord records `filed` and never attaches it (section 4.1).

**Operation ids**, every field with its source:

| Kind | Id | Fields |
|---|---|---|
| Proposal | `propose:<bindingId>` | `bindingId`: the proposed ticket's own `workBindingId`. The draft it sends carries the source id `proposal:<workBindingId>` (section 5.2) |
| Withdrawal | `withdraw:<bindingId>` | `bindingId`: the same binding as the proposal it withdraws. Sent only once that proposal's receipt has settled as submitted |
| Admission | `admit:<bindingId>:<attemptId>` | `attemptId`: the `dispatchAttemptId` |
| Evidence | `evidence:<bindingId>:<runId>:<kind>:<seq>` | `runId`: the run the event belongs to, a programme's end included, which sends evidence per open run; `kind`: `dispatch`, `pr`, `review` or `run`; `seq`: 1 for the first receipt of that binding, run and kind, then counting up by one, assigned when the obligation is written (a second review round is 2). The receipt is journalled from its `tracker_evidence_owed` row, and its scope, binding and revision are those of the run's consumed admission, never the binding's current state (section 6). Its `consumedAttemptId` is that admission's attempt, the same on every evidence receipt of the run; only the operation id is unique |

`receiptVerdict` in `policy.ts` decides every row.

```mermaid
sequenceDiagram
  participant S as Overlord server
  participant J as tracker_receipts
  participant T as The external tracker
  S->>J: attempt a-1, receipt admit-b-1-a-1 pending
  S->>T: DispatchAdmission admit-b-1-a-1 for binding b-1 at revision r
  T->>T: records the binding with the result and the receipt
  T--xS: reply lost, or Overlord crashes before settling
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

*Figure 6. Recovering the crash between the tracker's commit and Overlord's settle. Overlord reads the original receipt
before it resends, resends only on a proven absence with the same id, and a recovered verdict still meets its window
and the final revision check. No path makes a second binding or starts a second run.*

## 10. Security

This section covers the credential, the text the tracker sends, and what Overlord may do there.

- **The credential.** One protected, revocable key, in its own slot under `~/.ccrc/tracker/`, mode 0600 in a 0700
  directory, read per call. It is set only at Settings → External tracker, behind the account gate with step-up, and
  never shown back. Saving it only stores it. `~/.ccrc/tracker/**` joins `ACCOUNT_DENY_RULES` in `shared/api.ts`,
  and the session hook's account arm refuses its read forms. No session verb reads it.
- **The key describes itself, and Overlord compares exactly at opt-in.** An authenticated self-description returns the
  bound scope identity (space and initiative), the adapter contract version, and the effective allowed operations.
  `grantVerdict` requires all three to match exactly: the scope being opted in, the contract version Overlord speaks, and
  the allowed set of scoped work read, dispatch admission, proposal, evidence and receipt read. The proposal grant
  comes in two forms, and both match. The tracker advertises the withdrawal only where it is atomically ordered
  against approval and scoped to the caller's own unapproved draft. Where it is not advertised, Overlord never sends
  one (section 6). No generic write, no cancel, no status grant, and no
  filing approval. A description that cannot be read is refused (`key-grant-unverified`), and
  so is one with any broader operation (`key-over-privileged`).
- **Checked again.** The tracker re-checks scope and operation at every endpoint. Overlord reads the self-description
  again on every pickup pass and on any refusal that names the grant, and pauses the scope on a mismatch (section
  4.2). Setup is still one key and one opt-in.
- **Bound to the key in the slot.** The opt-in commits only if the key in the slot is the one whose grant it verified,
  or refuses `tracker-key-changed` (section 4.1). After that, every send but the grant read checks the key it read
  against the fingerprint that last verified, so no call goes out under a replacement key that has not verified, and
  an operation already started keeps its id through recovery (section 4.2). The grant read is exempt because it is how
  a replacement verifies; it stays authenticated, scoped and rate-limited. The fingerprint is a one-way digest; the
  key itself stays in its slot only.
- **A known pause or grant change is final for every verdict before it.** It raises the lane's generation, and no
  admission reserved under an older generation is ever consumed, even if the grant verifies again inside the
  verdict's window (section 7.2). No new attempt is reserved until the key in the slot verifies under the new
  generation. On an `off` scope with settlement still owed, the outbound lane makes that verification itself, and it
  restores settlement only (section 4.2). This covers what Overlord knows. A revocation at the tracker that Overlord has not yet seen is refused by the
  tracker at its own endpoints.
- **Programme membership is the tracker's checked answer.** The adapter reads and admits only items the tracker
  positively answers as members of the opted-in programme, never by an inferred or wider default, and shows only
  groups and milestones answered the same way (section 7.1).
- **Untrusted input.** All tracker text is untrusted, and each stored piece records its source. The brief input is
  bounded by the tracker and capped again at `MAIL_BODY_MAX_BYTES`, titles pass `cleanName` and `stripLine`, the
  console renders text only, and a session sees tracker text only inside the `untrusted` fence (section 7.1). A worker
  gets the brief the coordinator wrote, and dispatch refuses one that carries a fence-breaker. A tracker error message
  is never put into a refusal code or a log line unstripped.
- **No Linear from a scoped session.** Every `ccrc-api linear` verb, reads included, refuses with `tracker-owned` a
  session whose hold names a scoped programme. Behind that, the Linear rate service grants no take for a scoped
  programme or its project, so a call that passed an earlier check is still never sent (section 4.1).
- **Public projects.** For a project the linking policy reads as public, tracker text never reaches a branch name, a
  commit or a PR body. The workspace takes the binding id, not the title.
- **Pull requests in the scope, in every project.** A pull request Overlord's flow opens or marks ready for a scoped
  programme, in a public or a private project, carries no item key and no reference that would move the item (a
  closing keyword with it, or its link) in its title or body, so the tracker's unchanged pull-request webhook moves
  nothing; the item moves only by its own native start and Done. The check runs before the pull request is opened and
  again before it is marked ready, and refuses with `tracker-ref-in-pr`. Evidence carries the pull request's link to
  the item instead (section 6).
- **Egress.** Every proposal and evidence text passes the `tracker-egress` redactor profile. The journalled body is
  the body sent.

## 11. What it replaces for opted-in work

This section lists every Linear path the scope skips or refuses. Each reads `trackerScopeOf`, treats `scoped`, `off`
and `unreadable` alike, and ships with a test that goes red if it is removed. So every row holds while the scope is
on, while it is off, and until the operator retires it.

| Linear path today | For the scope |
|---|---|
| Every `ccrc-api linear` verb, reads included, from a session whose hold names the scoped programme | Refused with `tracker-owned` |
| `PlanSync` (hierarchy writes and status) | Skipped. The plan stays in Overlord. The outbound lane sends proposals and evidence |
| The drift pass and `InboundLane` | Skipped. The pickup pass serves the scope |
| The team-link pass, `POST /api/linking/suggest` and the Overlord gate | Skip the scoped project |
| The routes that set a project's Linear team key | Refuse the scoped project |
| The dispatch wait for the ticket's Linear issue | Replaced by the admission call |
| The Linear owner | Not set. The programme's coordinator owns inbound items |
| Workspace names from Linear ticket titles | Taken from the binding |
| `trackerIdsIn` reading ticket keys from slugs | Also reads the scope's binding ids |
| A Linear read already past its skip check when the opt-in commits | Never sent: the rate service's take refuses it, and the opt-in waits for any take already granted (section 4.1) |
| A Linear key | Not needed, and the project may not have one. The pilot runs with no Linear or Jira credentials present |

## 12. Delivery outline

This section sizes the work in waves. The plan defines the tasks and the D-numbers.

| Wave | Delivers | Proof |
|---|---|---|
| W0 | Characterisation tests of today's dispatch, Linear sync, Linear verbs, linking routes, run JSON and routes | The pins of section 4.4 |
| W1 | L0 vocabulary, L1 deciders, the migration with all seven tables, `TrackerStore`, `TrackerPort` with five call kinds, `TrackerRateService`, a fake tracker | Table tests for every state, verdict, receipt and attempt case; the one-writer and one-taker censuses; a census that `latestRevision` has one raising writer and `takenRevision` one, `plan take`; a census that the lane's `generation` and `verifiedGeneration` and every binding's `lossEpoch` only rise; a census that the one writer discharging an evidence obligation requires `ok`; a census that `attemptId`'s unique index covers admission rows only and `consumedAttemptId` carries none |
| W2 | The guard floor: `trackerScopeOf` with its four answers, every skip and refusal of section 11, the dispatch guard, the rollback fence on every door of section 4.3 with its binding check under the update lock (`deploy.sh` taking the lock), the reader beside `backup-coord.mjs`, the guard word in `build.json` and the fence's word in `ccrc-caps`, every Linear path's scope re-read in its journal transaction, the scope read at the Linear rate service's take, and the evidence obligations written by each event's transaction. Shipped with the opt-in door refusing | Opt-out pins green; a Linear take for a scoped programme or its project grants nothing; `tracker-owned`; the floor build refuses scoped dispatch; every door refuses a below-floor target under the lock; a run ending on the floor still owes its evidence |
| W3 | The key slot, `grantVerdict`, the opt-in door with its Linear-key, fence and lock refusals and its key binding at commit, off, retirement with its draft check, the deny rule. Its release is at least one release after W2's | Unverifiable and over-privileged keys refused at opt-in; slot unreadable by a session; off keeps every skip; an opt-in racing a move never leaves a scope below the floor; activation ordered against the first plan write, a stale opt-in, a stale link writer, a pending Linear journal row, a Linear pass already running and a Linear read already past its skip check, each red without its transaction rule; a key replaced between the grant read and the commit refused `tracker-key-changed` |
| W4 | The pickup pass, eligibility, fencing, `plan take` on tracker items, revision mail, the `tracker-item-unbound` rule, the admission call with its monotonic window, `tracker-admitted` and the consume in `dispatchRun`, the review ride with its off-drain exception, the lane generation and the hold until a replacement grant verifies, the loss epoch with the answer that eligibility cannot be verified, the unretired check, the key and generation check at each send, membership of groups and milestones, the scope fence on applying a pickup response, the launch row and the brief inserted in the consuming transaction, the grant read's exemption from the send-time checks, the current-association check in the consume, the `Inbound` edge for a newer revision before the take, and the generic path's recognition and suppression of a Overlord proposal source id, read from the persisted bindings (section 5.3), shipped with this first pickup pass and before any build that sends a proposal | Unbound, stale and ineligible refused; expired, retired, invalidated and unmeasured verdicts never consumed; one run per attempt; one launch per consumed admission across a crash and a lost acknowledgment; a review in the off drain dispatched, an unrelated or unadmitted parent refused; a rollback to the floor mid-drain and back completes the same drain, its obligations still owed; a pickup response that started before off applies nothing; a fresh attempt waits for the replacement grant; a known loss of eligibility, or a checked answer that it cannot be verified, refuses, and a failed poll alone does not; the isolated unretired-check case; an attempt held across a key rotation never sent, its replacement verified or not; another product's group and milestone kept out of the projection; the grant read clears a paused lane and no other call passes; a ticket dropped or detached before the consume launches nothing; a newer revision before the take keeps the binding `Inbound` with no second mail; with a `Proposed` binding and its submitted receipt seeded in coord.db as a proposal-sending build writes them, the filed and ready item gets no `Inbound` binding and no inbound mail |
| W5 | The outbound lane: proposals, held replacements, withdrawals, draft fates from the receipt read's current field and the lookup by source id, attachment by source id under the scope fence, with the proposal binding winning over generic pickup (whose recognition and suppression W4 already carries) and attaching taking no revision, evidence discharged only when received, the send-time key check on every outbound call, the outbound lane's own grant check while settlement is owed | One draft per ticket; no replay on a changed payload; no competing replacement; a rejection read with the submission receipt unchanged; withdrawal serialised against approval; old-revision evidence is history; a run's evidence from its own consumed admission; a lost filing result recovers only its own item; no status or level write; a source lookup that started before off attaches nothing; a refused evidence call keeps its obligation; a filed proposal seen first by generic pickup keeps its one binding; a key replaced on an `off` scope with evidence owed is verified by the outbound lane and the evidence delivered, with pickup and dispatch still off; on W4's persisted drain, every obligation delivered once and then retirement; several evidence events for one consumed run all settle; a rollback to W4 with the lane on, after which an already-submitted proposal is filed and becomes ready, makes no `Inbound` binding and no inbound mail, and the return attaches it to its proposal binding; the three lost-reply cases told apart by the calls recorded |
| W6 | Skills and console, then the pilot | Section 13's list, with Linear and Jira credentials absent |

Evidence delivery and retirement are not W4 prerequisites. W4's drain completes without them, and its obligations
stay owed until W5's outbound lane delivers them. The end-to-end proof of delivery and retirement is W5's, and may
reuse the same persisted scope as W4's rollback proof.

The recognition of a Overlord proposal's source id runs the other way: it is a W4 prerequisite of W5. It ships with the
first pickup pass, so every build the fence allows that has a pickup pass carries it, and a rollback from W5 to W4
with the lane on never turns a filed proposal into ordinary inbound work (section 4.3).

The coordinator skill's text is pinned verbatim by its test. W6 changes the pin in the same commit, as an intended
behaviour change.

## 13. Testing and proof

The acceptance list, each against the fake tracker in CI, and once against the real tracker in the pilot.

| Acceptance | Test |
|---|---|
| The loop runs with Linear and Jira credentials absent | End to end: opt-in, item read, take, dispatch, run, evidence. No Linear call. It ends on the same canonical item: that item visibly carries the `dispatch`, `pr`, `review` and `run` evidence, and goes through the tracker's own authorised start and its gated completion, which the test runs explicitly as the fake tracker's separate native start and Done, never as part of an evidence call. Overlord makes no status call, and no evidence call moves the item by itself. Two negatives: with the fake tracker's gate held shut, all the evidence is recorded and the item stays where it was; with the gate open, so that a move would be legal, each of the four kinds is recorded and the item still does not move until the native start or Done runs. The run's pull request is the ordinary one the pilot's flow makes, never one built for the test: the test checks its actual title and body and asserts that neither carries an item key or a reference that would move the item (section 10). Before that, a body that names the item is offered and refused `tracker-ref-in-pr` before open, and no pull request is made. The tracker's own pull-request webhook, unchanged, is exercised at the pull request's open, its ready for review and its merge, with the native gates legal at each. No person's act is added to make it pass. In this clean pilot witness the Linear adapter records zero requests, attempted or sent |
| A proposal files once and waits for its item | The coordinator adds a ticket: one draft, under its source id. Dispatch before approval: refused `tracker-item-unbound`. Approve and file in the fake tracker, before the pickup pass attaches the item: still refused `tracker-item-unbound`. After attachment and before the coordinator's `plan take`: the binding is `Inbound`, `takenRevision` is unset (attaching takes no revision), and dispatch is still refused `tracker-item-unbound`, with no admission call. After `plan take`, with the item not yet ready in the tracker's workflow: refused `ineligible`. Once ready: admitted and dispatched. Make attaching set `takenRevision` and the case goes red. The fake tracker holds exactly one item for the source id throughout |
| Activation is ordered against Linear routing | A fixture coord.db, a fake Linear adapter that records every request it receives, and a fake tracker; programme P, and an unscoped control programme Q in another project. Each case below holds one side at a set point and lets the other commit, so it goes red if the rule it names is deleted. **A stale opt-in against the first plan write:** hold the opt-in after its grant read and before its transaction; P's first plan record commits, and P's Linear pass is held before its journal insert, so no Linear journal row for P exists; release the opt-in: refused `scope-not-new` on the plan record alone, no scope row, no pending journal row, and P keeps today's Linear behaviour. Delete the opt-in's in-transaction re-read of the plan and it goes red. (Revision 9's case held a pending journal row as well, and that row refuses the opt-in by itself, so the case stayed green with the plan re-read deleted; this one has nothing else that refuses.) **A pending journal row alone:** with a Linear journal row for P pending and unsent, and no plan record, run, binding or team key for P, the opt-in is refused `scope-not-new`. Delete the journal re-read and it goes red. **A stale link writer against a successful opt-in:** hold `POST /api/linking/confirm` after its early scope check; the opt-in commits; release the writer: refused, no team key written, and the Linear adapter records no request. Delete the writer's in-transaction re-read and it goes red. **A Linear pass already running:** stop a Linear pass for P after its pass-start read answered `not-scoped` and before its journal insert, commit the opt-in, let it go on: it journals nothing and the adapter records no request. Delete the re-read in the journal transaction and it goes red. **A stale read:** hold a session's `ccrc-api linear` read for P, and a `POST /api/linking/suggest` for P's project, each after its first skip check and before its rate-service take; commit the opt-in; release them: each take is refused, and the adapter records zero requests, attempted or sent. Delete the scope read at the take and it goes red. With a take already granted, the opt-in waits for it to settle, then commits. **Opt-in first:** P's later plan write is skipped by `PlanSync`, its team-key route is refused, and the Linear adapter is never called for P. **Team link first:** the link commits, then the opt-in is refused `scope-has-linear-key`. In every order, for P: the only tracker call before the opt-in commits is the door's authenticated grant read, and no pilot work operation (a scoped work read, an admission, a proposal, evidence or a receipt read) is made. That grant read may overlap a Linear read whose take was granted before the opt-in, which settles before the opt-in commits; no pilot work operation overlaps a Linear call, and no Linear request is attempted for P after the commit. For Q: no tracker call, and its Linear calls match the W0 pins |
| No person acts in Overlord | The end-to-end test raises no operator item and calls no session-gated door after setup |
| No Linear traffic for the scope | A paused lane, a missing key, an unreadable scope row and an `off` scope each leave the Linear adapter uncalled. So does the stale read path: a Linear read for the programme that passed its first skip check before the opt-in, held, then released after it, is refused at its take, and the adapter records zero attempted requests |
| No Linear key on a scoped project | Opt-in refuses a project with a team key; the key routes refuse and the team-link pass, suggest and the Overlord gate skip a scoped one |
| No Linear from a scoped session | A `ccrc-api linear` read and write from a session holding the scoped programme are both refused |
| Five call kinds only | The fake tracker refuses and the test fails on any status, level, create, approval or generic write call |
| Eligibility is the tracker's | `plan take` on a backlog item, then dispatch: refused `ineligible`. A missing or unverifiable eligibility answer never admits. A ready item meets no extra Overlord gate |
| Reading never starts work | An eligible item read yields one mail and an `Inbound` binding, and no run and no operator item |
| Unavailable is not ineligible | A failed read changes no binding; an `ineligible` answer refuses dispatch with its own word |
| The grant is checked at opt-in | Saving a key calls nothing; opt-in with a broader grant is refused |
| First bind at admission | An inbound item is not recorded at the tracker by pickup or `plan take`, only by the first admission |
| A lost submission reply is recovered by its receipt | Proven by the calls the fake tracker records, in order, never by the final item alone, which cannot show that nothing was resent. The adapter sends the proposal; the fake tracker records it and the reply is lost; restart. The recorded calls after the restart: one receipt read by the original operation id, and no proposal send, since the receipt is found and settles the submission. Second case: the fake tracker never recorded the submission. The recorded calls: the receipt read, answered `absent`, then exactly one proposal send under the same operation id, source id and payload digest. Third case: the receipt read fails: no proposal send until a later read answers. Make recovery resend before reading the receipt and the first case goes red on the recorded calls |
| A proposal's source id is never replayed for a new intent | The source id is `proposal:` and the proposed ticket's own binding, never its parent's. Add a new ticket: a new binding and a new source id. Send a changed payload under an old id: refused locally `operation-conflict`, and the fake tracker answers `conflict` |
| A replacement never competes | Change a proposed ticket before approval: a new `Held` binding with a new source id, nothing sent for it. Settle the old draft's withdrawal as withdrawn: then, and only then, the replacement's draft is sent. Make the withdrawal's outcome unknown: the replacement stays held and the coordinator is told once. Let approval win, or offer no withdrawal: the replacement is dropped unsent, the old binding stays `Proposed`, and the fake tracker never holds two drafts for the work |
| Withdrawal is serialised against approval | Withdraw first: the fake tracker can no longer approve the draft. Approve first, before filing writes the item: the withdrawal is refused, its receipt and audit result kept, and the coordinator mailed. An ambiguous submission is reconciled before any withdrawal is sent. A filed item is never withdrawn |
| No withdrawal without the serialisation | A self-description that does not advertise the withdrawal: a drop sends no withdrawal, and the coordinator is mailed that the draft is pending. Both forms of the grant pass `grantVerdict`; a withdrawal grant wider than the caller's own unapproved draft is `key-over-privileged` |
| A crash between commit and settle resolves | Kill after the tracker records, before Overlord settles. Restart. Assert one binding, settled by receipt |
| One open attempt per run | A second reservation for the same run fails on the unique index; an unknown attempt is reconciled, never replaced |
| One run per attempt | Replay a recovered admission twice. Assert one run, and the verdict consumed once |
| A launch is owed in the dispatch commit | Consume an admission, then kill the server after the transaction commits and before any brief is sent. Restart: one `tracker_launches` row, one brief mail and one delivery, delivered by the mail sweep; no second admission, no new attempt, no second mail. Then lose the brief's acknowledgment: the mail sweep replays and the brief watch wakes the same delivery, then tells the claimant `brief-not-taken`; still one launch, one delivery, no admission call. A repeated dispatch call for the run is refused with no tracker call. Move the mail insert out of the transaction and the crash case goes red |
| Local checks come first | A paused coordination or a full cap refuses with no tracker call |
| A retired verdict is never a permit | Admit, refuse at `act`, dispatch again. Assert a new attempt and a new call |
| An expired verdict is never a permit | Recover an admitted receipt past its window. Assert the outcome is recorded and no run opens. Read the receipt again, resend after an `absent` read, and retry: the window counts from the first send each time, never reset |
| The window is monotonic | Step the wall clock back and forward by an hour inside the window: the verdict's expiry does not move. Restart the server between admission and the transaction: the outcome is recovered and no run opens. Remove `firstSendMono` or `firstSendProcess`: refused `tracker-verdict-expired`, never admitted |
| The consuming transaction is the final check | Let the verdict expire after `tracker-admitted` and before the transaction: no launch. In the same gap, turn the scope off, pause the lane, or record a newer revision: no launch in each case. Consume an attempt twice: the second is refused |
| No dispatch without a bound item | A `Proposed` ticket whose draft is pending: refused `tracker-item-unbound`, and no tracker call. A ticket whose item the fake tracker has filed but Overlord has not yet attached: refused the same. A run of the programme opened with no ticket, and one whose ticket has no binding: refused the same. Each again with the lane paused: still refused `tracker-item-unbound`, never dispatched as local work. No operator item and no session-gated door is involved in any of them |
| A review run rides its exact admitted work run | Scope `on`: a review run of a work run that consumed an admission dispatches with no admission call, and its scope, binding and revision are the work run's; a review body naming another binding or revision changes none of them. A review whose parent is another programme's run, a run with no consumed admission, or no run, is refused `tracker-item-unbound` |
| Off never strands a review | Scope `off` and draining, on a drain-capable build: a review of an admitted work run waiting at `awaiting-review` in the drain is dispatched, makes no tracker call, and the drain completes once that run ends. In the same state: an engineering dispatch is refused `tracker-scope-off`; a review whose parent is unrelated or not admitted is refused `tracker-item-unbound`; one whose parent has left the drain, or any after the drain, is refused `tracker-scope-off`. The final recheck, by itself: two admitted work runs hold the drain. A valid review of the first passes its request checks and is held before its dispatch transaction. Only the first parent then ends and leaves the drain, with its `run` evidence still owed, while the second still holds it, so the programme's drain is still live and settlement is available. Release the held review: the transaction refuses `tracker-scope-off`, and no run, launch row, mail or obligation is written. Control in the same state: a review of the second parent is dispatched. Delete the transaction's check of its own parent's ride and it goes red; a case where the whole drain has ended, or a fresh request made after it, would be refused by other checks and does not prove it |
| A paused lane keeps a review's evidence | Pause the lane, then close a review of an admitted work run: its `review` evidence is queued on that exact work run, survives a restart and the off drain, is sent once when the lane resumes on a verified key, and is never sent for another run or to Linear |
| No review exception on an unreadable scope or the floor | With the scope row unreadable, a review of an admitted work run is refused `tracker-scope-unreadable`. On the guard floor build, with a scope row `on`, `off` or unreadable, a review run is refused `tracker-admission-unsupported` |
| A pause invalidates an unused verdict for good | Admit an attempt, then pause the lane and resume it within the 120 s window, before the consuming transaction: dispatch is refused `tracker-verdict-invalidated` and no run opens. Read the receipt again: it returns the original `admitted` outcome, which is recorded and never consumed. The next dispatch reserves a new attempt and makes a new call. The same with a grant change that verifies again inside the window. Remove the generation check and the case goes red |
| A paused lane refuses scoped engineering dispatch | Pause the lane, then dispatch a `Planned` ticket: refused `tracker-admission-pending`, with no call but the grant read, and refused even when that read verifies. Pause it between admission and the transaction: no launch. A review of an admitted work run is still dispatched, with no call |
| A newer revision before the transaction stops launch | Admit at r, record r+1, then run the transaction. Assert `tracker-revision-stale`, the run undispatched and no brief sent |
| The brief's revision is what is checked | Take r+1 without rewriting the brief at r. Assert the dispatch at r is refused |
| No binding wedges | Every non-terminal state reaches a terminal one; refused and conflicting calls reach `Failed`, which has a way out |
| Own writes make no mail | An evidence or proposal receipt that names a revision settles: `latestRevision` and `takenRevision` are unchanged, the revision is kept on the receipt as provenance, and nobody is mailed. The next pickup read finds the same revision and mails nobody |
| A late receipt never moves revisions | Send admission a-1 at r and lose its reply. The pickup pass observes r+1: latest is r+1, the binding is `Revised`, the coordinator is mailed once. Recover a-1's receipt: `admitted` at r. Assert latest stays r+1, taken stays r, a-1 is retired as `tracker-revision-stale` and never consumed, no run opens and no brief is sent. Settle a late evidence receipt at r: latest still r+1. Only `plan take` of r+1 moves taken. Make the receipt's settle write latest and the case goes red |
| Commands on current work are strict | `plan take` and `plan ticket move` at an older revision are refused |
| Older-revision evidence is history only | Evidence at the run's older revision is labelled history; at an unseen revision it is refused |
| Delayed evidence keeps its own run's admission | Run A consumes a-1 at r. A's PR opens, then A is abandoned: its `pr` and `run` evidence are owed with a-1. The lane is not paused: the test holds only the outbound lane's send of A's two obligations, before their receipts are journalled. The coordinator takes r+1, and run B consumes a-2 at r+1 on the same binding as usual, its admission sent and consumed. The item is in the tracker's started state from A's run, and nothing moves it back to ready: B is admitted because A has ended and no live run holds the binding (section 7.1). Earlier, while A was still live, a dispatch of a second run on the binding made no admission call and started no run. Release A's evidence: it is sent naming run A, a-1 and r, and the fake tracker records it as history; B's `dispatch` evidence names B, a-2 and r+1. (Pausing the whole lane would refuse B's admission, so B could not consume.) No evidence of A names r+1 or a-2. Make the evidence path read the binding's `latestRevision` and the case goes red |
| The obligation writer takes its run's admission after the binding has moved on | A focused test of the obligation writer, with no send. Run A consumed a-1 at r; the coordinator has taken r+1 and run B has consumed a-2 at r+1, so the binding's latest revision and its newest consumed admission are B's. Then the writer is called for an event of run A: the obligation records run A, `consumedAttemptId` a-1 and r. Make the writer read the binding's latest revision or its newest consumed admission and it goes red. The delayed-delivery row above stays as it is, and no review or event transition is invented to reach this state |
| Terminal evidence is owed before the run ends | Kill the server immediately after the transaction that makes a run terminal commits, before the outbound lane runs: the `run` evidence obligation is there, written in that same transaction. Restart: it is sent once, under its one operation id, and discharged when its receipt settles as received. Turn the scope off and drain it with the obligation still owed: retirement is refused `scope-not-drained` until it is discharged. The same for a programme's end and for a review's close. Write the obligation after the close's commit instead and the crash case goes red |
| An edit after dispatch is mail | Record a new revision while `Running`. Assert one mail and no change to the run or brief |
| The key fails closed | Unverifiable and over-privileged descriptions refuse the key; a changed description that does not verify pauses the scope. An accepted description that changes under the same key raises and verifies in one transaction instead (the row "A changed description under the same key") |
| Lane state has one writer | Pause and resume write only `tracker_lane`, through `TrackerStore`; resume mails the coordinator once |
| Idempotency | Exact replay returns the stored result; changed payload conflicts; unavailable is not absent; a timeout never retries under a fresh id |
| Turning off cannot be held open | Request off, then add a new eligible item. Assert no new binding, and the drain completes when the last run ends |
| Off keeps every Linear skip | After off and after the drain, every path of section 11 still skips or refuses the programme, the team-key routes still refuse its project, and the Linear adapter is never called. The row stays, with state `off` |
| No reclassification after off | A drained `off` scope: `trackerScopeOf` answers `off`, never `not-scoped`; the Linear sync, the team-link pass and suggest take none of the programme's work |
| Retirement is only the operator's act | Retirement is refused from a session, without step-up, and with `scope-not-drained` while a run is live, a binding is not terminal, a receipt is pending or an evidence obligation has not been received, a refused one included. No automatic path writes `retired` (a census of its one writer). Retirement calls no Linear adapter and sets no team key |
| A draft's fate never rewrites its receipt | Have the fake tracker reject a submitted draft: the receipt read returns the original submission, its digest and outcome unchanged, with `draftFate` `rejected`; Overlord's `tracker_receipts` row is unchanged and the binding's `draftState` is `rejected`. Approve without filing: `pending`. Drop the item from the work read: never `rejected`. A `filed` field with no item found by the source id: still `pending`. An unreadable field: `unknown`, and retirement refused `scope-draft-pending` |
| Retirement waits for every draft that can still file | Drop a `Proposed` ticket whose submission receipt is settled, with no withdrawal advertised: the binding is `Dropped`, its `draftState` is `pending`, and retirement is refused `scope-draft-pending`, naming the draft. Set the fate read to fail: `unknown`, still refused. Have the fake tracker reject the draft, or file it: retirement then succeeds, and Overlord attaches and dispatches nothing for the filed item. With withdrawal advertised: the drain withdraws the draft, and retirement succeeds once the withdrawal settles |
| The guard floor build refuses scoped dispatch | On the W2 build, with a scope row `on`, `off` or unreadable, every dispatch of the programme, review runs included, is refused `tracker-admission-unsupported`; neither the tracker nor the Linear adapter is called |
| Every rollback door refuses a below-floor target | With a scope row `on`, then `off`, on a fixture HOME: `ccrc rollback`, `ccrc update --to` (with and without `--downgrade`), `ccrc rollout`, the console's apply and rollback through `dispatchNode`, `--from restore` and `deploy.sh`'s server arm each refuse a target without the guard word, or below `guardFloor`, before the running build is stopped or its tree touched. An unreadable answer refuses. With no row or a `retired` one, each moves as today |
| A rollback to the exact floor during a drain, then forward | W4's proof. A scope `off` and draining, with one live work run and one evidence obligation owed. Roll the server box back to exactly the guard floor through `ccrc rollback --to`: the fence allows it. On the floor: the scope row, every binding, revision, receipt, launch row and obligation are unchanged; every dispatch of the programme, a review of the draining run included, is refused `tracker-admission-unsupported`; neither the tracker nor Linear is called; the live run may end, and its `run` obligation is written. Return to the drain-capable release: a review of the draining run is dispatched, and the same drain completes when that run ends. The obligations stay owed; delivery and retirement are not asserted here. The below-floor refusals are the separate row "Every rollback door refuses a below-floor target" |
| The same drain, delivered and retired | W5's proof, once the outbound lane exists, on the persisted scope the row above leaves (one end-to-end witness may run both). Every owed obligation is sent once, under its one operation id, and discharged when received; retirement is refused `scope-not-drained` until the last is received, and then succeeds. No evidence goes to Linear |
| A response that started before off is fenced at its commit | Hold a pickup read's response for P with a new eligible item, an approved proposal's item and a new revision; turn the scope off; release it: no binding reserved, no item attached, no pickup mail queued. Hold a lookup by source id in the same way: it records the draft's `draftState` as `filed` and attaches nothing. In the off scope, the receipt reads and draft-fate reads the drain needs still work, and an item filed after off is never attached. Delete the re-read in the applying transaction and it goes red |
| A key change holds new attempts until the replacement grant verifies | Save a new key, or have a pickup pass see a replaced key or a self-description that does not verify: the generation rises. An accepted description that changes under the same key verifies on the read that saw it (decision 70), so it opens no such interval and is not this fixture. Inside that interval, dispatch a fresh `Planned` ticket with no open attempt: refused `tracker-admission-pending`, no attempt reserved, no admission call. Let the key in the slot verify: the next dispatch reserves an attempt under the new generation and is admitted. No operator step is involved. Delete the `verifiedGeneration` check and it goes red |
| A known loss of eligibility before the consume refuses | Admit a-1 at r, and hold the dispatch caller after `tracker-admitted` and `act` have passed, before the consuming transaction. Both kinds of same-revision observation are placed in that gap, after the tracker's admission and after `tracker-admitted`'s own loss-epoch check, so only the consume's check can refuse. At the same revision r, have a pickup read observe, one case each: `ineligible`, the brief input withheld, not found, membership no longer positive, and a start blocker. Each observation raises `lossEpoch` and writes nothing on a-1, whose `retiredAt` stays unset, so the unretired check cannot mask the loss-epoch check. Release the caller: refused `tracker-eligibility-lost` at the consume, a-1 retired by that refusal, no run; the coordinator is mailed. A checked answer at r that the item's current eligibility cannot be verified, placed in the same gap, refuses `tracker-eligibility-unverified` in the same way. Revision, window, lane generation, grant and the ticket's binding all stay valid. Delete only the `lossEpoch` check in the consuming transaction, keeping the one at `tracker-admitted`, and both the loss and the unverifiable cases go red. Positive control, kept separate: a failed poll that returns no answer for the item (`unavailable`), in the same gap, with the lane unpaused and the grant verified, raises nothing, and the dispatch is admitted and launches; make a failed poll raise the loss epoch and this case goes red |
| A failed poll that pauses the lane refuses by the pause, never by the loss epoch | Admit a-1 at r and hold the caller after `tracker-admitted`, before the consuming transaction. Record the binding's `lossEpoch`. A pickup poll fails and the failure pauses the lane, raising the generation. While paused: the run is pending, undispatched, with a-1 neither consumed nor retired and no launch row; the only calls made are grant reads; a dispatch of another `Planned` ticket is refused `tracker-admission-pending` with no admission call. The tracker answers again and the grant read verifies inside the window, so the lane resumes. Release the caller: refused `tracker-verdict-invalidated` by the generation, a-1 retired as invalidated, no run; the next dispatch reserves a-2 under the new generation and is admitted. `lossEpoch` equals its recorded value at every step. Variant: release the caller while still paused: refused `tracker-admission-pending`, no run, `lossEpoch` unchanged. Delete the generation check in the consuming transaction and the resumed case goes red; make the failed poll raise the loss epoch and the `lossEpoch` assertion goes red. The fixture keeps two failure classes apart: the injected failure that pauses the lane here is the tracker unreachable for the whole pass, and the case-table row with no pause uses a different class, one read answered `unavailable` while the pass's other reads succeed. Never one failure with the pause switched on and off. Which failures count as unreachable is the plan's to pin |
| The opt-in binds its grant to the key at commit | Save key K1; the opt-in verifies K1's grant and is held after that read and before its transaction. Replace the slot with K2; release: refused `tracker-key-changed`, no scope row, no lane row. Delete the fingerprint comparison in the transaction and it goes red. Without the replacement, the opt-in commits and its `tracker_lane` row has `verifiedGeneration` equal to `generation` and `verifiedKeyDigest` the fingerprint of the key in the slot at commit. This is the opt-in's own race, separate from the send-time case below |
| A key rotation between reserve and send sends nothing under an unverified key | Reserve admission a-1 and hold it before its first send. Replace the key in the slot, once through the key door and once by a write the door did not make; release: a-1 is not sent, it is retired unsent, the dispatch is refused `tracker-admission-pending`, and the fake tracker sees no call with the new key. Hold an evidence call and a proposal before their first send in the same way: neither is sent until the new key verifies, and then each is sent under its same operation id. An admission whose first send was already journalled is recovered by its receipt read under its same operation id, only after the new key verifies, and records its outcome only. Delete the send-time check, keeping the checks at reserve and at the consume, and it goes red. Second first-send race, kept beside that control: reserve a-1 and hold it before its first send; replace the key; let the replacement verify by the grant read, so `verifiedGeneration` equals `generation`, `verifiedKeyDigest` is the new key's and the lane has resumed; only then release a-1. The lane check and the key check both pass, and only a-1's own `laneGeneration`, which is behind, refuses: a-1 is retired unsent, the dispatch is refused `tracker-admission-pending`, and the fake tracker records no admission for a-1. Delete only the first-send generation check and this case goes red, while the unverified-replacement case above stays green. Run it twice, once with the replacement saved through the door and once written outside it: in the second, the generation moves only by the grant read's comparison with `verifiedKeyDigest` (section 4.2), so delete that comparison and the second run goes red |
| A grant read applies only to its own snapshot | Send a grant read of key K under generation g and hold its positive answer. Pause the lane, the key unchanged, so the generation rises to g+1; release the answer: `verifiedGeneration` stays behind, the lane stays paused, and a held admission and a fresh dispatch are still refused `tracker-admission-pending`. The next trigger's fresh grant read verifies under g+1 and the lane resumes: the positive control. Second case: write a replacement key outside the door, then let one grant read run: its comparison raises the generation before it is sent, its snapshot carries the raised generation, its positive answer applies, and the lane resumes on that one read, while an admission held from before the swap stays refused. Delete the currency check in the applying transaction and the first case goes red; take the snapshot before the comparison's raise and the second case never resumes: red. Third case, the key alone, from an observable pre-state: the lane paused, with `verifiedGeneration` behind `generation`. Send a grant read of K under the current generation and hold its positive answer; write a replacement key into the slot outside the door after the send, and allow nothing else to run, so no send or read observes it; release the answer: it does not apply, `verifiedGeneration` is still behind, `verifiedKeyDigest` still names the key before K's replacement, and the lane is still paused, while the applying transaction has itself observed the replacement: the generation rose once and `observedKeyDigest` names it. Only then, a fresh grant read compares, raises nothing more, and verifies the replacement: the positive control. Each of the application's two guards refuses this answer by itself (the observation through its raise of the generation, the key comparison through the fingerprint), so delete the observation and the apply-time key comparison together and this case goes red; the observation alone is proved by the row "A replacement seen only by an application ends the unused verdict". Fourth case, an old negative, with the key and the generation the same for both reads, so that only the sequence tells them apart: send grant read R1 and hold its non-verifying answer; send R2, which verifies and applies, so the lane resumes; release R1's answer: no pause, the generation unchanged, and the lane stays resumed. Delete the read-sequence check and this case goes red. Its positive variant: hold R1's verifying answer, send R2 and hold it unapplied; release R1: it applies and the lane resumes, since a later read only sent does not make an earlier one stale |
| A replacement seen only by an application ends the unused verdict | Isolated, so that only the application's observation can refuse: key A verified and the lane unpaused; an admission verdict reserved under that generation, settled, unused, with the same revision, the item still eligible and inside its 120 s window. Send a grant read of A and hold its answer. Write B into the slot outside the door, and let no send, no other read and no pause run, so only the application sees B. Release the answer: in its applying transaction, the comparison with `observedKeyDigest` raises the generation, pauses the lane `grant-unverified` and records B, and only then is the answer rejected as stale. Asserted directly: the generation rose exactly once, the lane is paused `grant-unverified`, `observedKeyDigest` names B, and `verifiedGeneration`, `verifiedKeyDigest`, `verifiedGrantDigest` and `verifiedGrantOps` are unchanged. Then consume the held verdict with nothing else run between: it is refused, no run, no launch row. The case asserts the refusal and those states, not which of the consume's pause and generation checks names it, since both stand on the application's observation. Reject the stale answer without recording the observation and the verdict is consumed under a key that never verified: red. An earlier send, a separate pause or a grant read of B before the consume would raise the generation first and mask the deleted observation, so the case allows none of them |
| One replacement raises the generation once | Write a replacement key outside the door on a verified lane. Then let the triggers overlap on that one replacement: a pickup pass's grant read and a dispatch's grant read in flight together, an owed evidence send taken between their sends, and the outbound lane's trigger after. The first sighting raises the generation once and records `observedKeyDigest`; every later sighting raises nothing, the evidence send is not sent, and the later grant reads are sent under that same generation; the first grant read to answer verifies the replacement, and the lane resumes. Then write a second, different key while a read of the first is in flight: the generation rises again, that read's answer is stale, and the next read verifies the second key. Positive control kept: a later read only sent, not applied, does not stop the first answer from applying. Round trip: with key A verified, write B and let a grant read of B be sent and held; write A back and let a send observe it; write B again and let a send observe it; no other result applies; release the held reply: it is stale, and the generation rose three times. Off with evidence owed: B observed, A put back and verified by the outbound lane, then B put back: `verifiedGeneration` is behind, the outbound lane's own read verifies B, and the evidence is sent under B. Compare only against `verifiedKeyDigest` and the overlapping case goes red: the generation rises more than once and the first answer is stale. Deduplicate by membership in the verified and observed fingerprints instead of the last observation, and the round trip's reply applies and the off case stays stuck with verification current for A: red |
| A changed description under the same key | Isolated, so that only the generation can refuse: key K verified with description D1; an admission verdict reserved under that generation, settled, unused, with the same key, the same revision, the item still eligible and inside its 120 s window. A grant read of K answers D2, accepted but with the withdrawal no longer advertised. It applies: the generation rises and is verified in the same transaction, `verifiedGrantDigest` names D2, and the lane is not paused. The held verdict is refused at its consume, by the generation alone, and its dispatch makes a new attempt that is admitted under the new generation. A second read answering D2 raises nothing. Verify without the raise and the old verdict is consumed: red. Raise without verifying and the stable D2 never verifies on that read: red |
| Preparation is not a send | Two sides, each its own case. Prepared only: commit an admission's and a proposal's journalled rows with no `sentAt`, turn the scope off and restart: the fake tracker records no call for either, no receipt read is made for them, the admission is retired unsent and its dispatch refused `tracker-scope-off`, and the proposal's binding counts as one that sent nothing. With the scope `on`, the same prepared rows are sent as first sends, through every check, with no receipt read first. Treat a prepared row as started and the receipt-read assertion goes red. Granted: give the rows `sentAt` and restart: each is recovered by one receipt read under its original operation id; where the fake tracker holds the operation it settles with no send; where it proves `absent`, the scope `on` resends once with the same id and payload, and the scope `off` resends neither the admission nor the proposal. A row whose stamp is unreadable is recovered by its receipt read and given no new send. Resend without a proven `absent` and the granted case goes red. Durable close, each its own case with nothing else owed: a prepared-only admission, a prepared-only proposal, and with the scope `off` an admission and a proposal the fake tracker answers `absent-final`. Each row is closed with its outcome in the transaction that records it, a kill between the two leaves both or neither, and retirement then succeeds; with an evidence obligation still owed, or a draft whose fate is `pending`, retirement is still refused, naming that blocker. Leave the closed row pending and retirement stays refused: red |
| A miss is not a final absence | With the scope `off`, a granted admission and a granted proposal whose requests the fake tracker holds back: their receipt reads answer `absent`, a momentary miss. Neither is closed, retirement is refused `scope-not-drained`, and nothing is resent. Release the held requests: the tracker commits them, and Overlord's next receipt read settles each as the tracker recorded it, the proposal with its draft. Only when the fake tracker answers `absent-final`, and a held copy that then arrives is refused, are they closed. Close on a plain `absent` and the late commit is lost: red. A fake that never recorded the request is not enough for this case |
| A final absence for evidence or a withdrawal closes nothing | Two cases, each on its own, the scope `off` and settlement live. A granted evidence send whose receipt read answers `absent-final`: no second send, one coordinator notice, and, asserted directly on its own `tracker_receipts` row, the original receipt still open, `retiredAt` unset and no terminal close recorded. Separately, the obligation is still owed with `dischargedAt` unset, and retirement is refused `scope-not-drained`. A granted withdrawal for a pending draft answered `absent-final`: no second send, one notice, and its original receipt still open in the same direct assertion. Separately, the draft's `draftState` is still `pending` (no fate is inferred from the withdrawal's absence), and retirement is refused. While the withdrawal and the draft are both pending the case asserts that refusal and the states, not which of `scope-not-drained` and `scope-draft-pending` it names, since the contract orders neither first. The receipt assertions are the proof: an owed obligation or a pending draft holds retirement even over a wrongly closed receipt, so they are separate assertions. Close either receipt as an admission's or a proposal's would be closed and the receipt assertion goes red |
| A withdrawal the verified grant no longer advertises is not sent | Isolated, so that only the operation check at the take can refuse. Key K verified with description D1, which advertises the withdrawal. Turn the scope `off`: the drain queues the withdrawal of a pending draft, prepared and not yet taken. A grant read of K answers D2, accepted, with the withdrawal no longer advertised: it applies, raising and verifying in one transaction, and the lane is unpaused with `verifiedGrantDigest` naming D2. Release the withdrawal: the fake tracker, which would accept it, records zero withdrawal sends; the prepared row is closed `unsent`; the coordinator is mailed once that the draft is still pending; the draft's `draftState` is `pending`. The submission receipt is unchanged, and the closed row is not queued again when a later D3 advertises the withdrawal once more. Allowed settlement still works under D2: an owed evidence send is sent and its `ok` receipt discharges the obligation, and a receipt read is made and its settled result applied. Delete the operation check at the take and the fake tracker records one withdrawal: red. A refusal by the receiver is not this proof, so the fake tracker never refuses here. Second case, a granted withdrawal: it was sent under D1 and its receipt read answers `absent`, a checked point miss; D2 then applies without the withdrawal. The receipt read is still made, the same receipt stays open, and no resend is sent. Exact-retry control, matched in every other respect, with D2 still advertising the withdrawal: one resend under the same operation id and payload. Delete the operation check from resends only and the second case resends: red |
| An unreadable stamp never resends | Isolated, so that only the stamp guard can refuse: the scope `on`, the lane verified and unpaused, the key matching, the attempt's generation current, and the original receipt read answering `absent`, then `absent-final`. On `absent`, nothing is sent and the row stays pending; on `absent-final`, the row is closed with its outcome and the coordinator is mailed once; in both, the fake tracker records no second send. Treat an unreadable stamp as granted for a resend and it goes red |
| Off wins at the send | With the scope `on`, hold a pickup read, an admission's first send and a proposal's first send, each past its earlier checks and before its rate-service take. Turn the scope off, then release them: the fake tracker records none of the three, with the lane unpaused, the generation unchanged and the key verified; the admission is retired unsent and its dispatch refused `tracker-scope-off`; no binding, attachment or mail follows. Positive control in the same drain: an owed evidence send, a receipt read and the outbound lane's grant read are sent. The late-response row is unchanged. Delete the scope check at the take and it goes red |
| Settlement after off verifies a replaced key by itself | Turn the scope off; the last run ends with its `run` evidence owed; save a new key. With no pickup pass and no dispatch, the outbound lane verifies the new key's grant, sends the evidence once and discharges it when received: both the grant read and the evidence send pass the take's scope check with the scope `off` and drained, as section 4.2's purposes allow. Pickup stays off, an engineering dispatch is refused `tracker-scope-off`, and so is a review dispatched while only settlement remains. Retirement then succeeds. Delete the outbound lane's own grant check and the obligation stays owed and retirement stays refused: red |
| A filed proposal in generic pickup keeps its proposal binding | A proposal is approved and filed, and its item is already ready. The generic pickup read sees it before the lookup by source id settles: one case with the pickup read first, one with the lookup first, and one with both interleaved at each transaction boundary. In every order: one binding, the proposal's; no `Inbound` binding minted by the generic read; no inbound mail; exactly one attachment mail, counted after the last transaction; the item attached to the proposal's binding only. Delete the source-id arbitration in the generic path and it goes red; the unique index on the item id refuses a second binding in any order |
| An unverified source string attaches nothing on either path | An item carrying the exact source id of a scope's proposal, with provenance the fake tracker answers as unverified. Two cases, each on its own: the generic pickup read, and the lookup by exact source id. With the scope `on`, neither attaches the item, reserves a binding or queues mail, and the proposal's `draftState` is not `filed`. With the scope `off`, the settlement lookup records no `filed` and retirement stays refused `scope-draft-pending`. Positive controls, each on its own, on a build that has settlement: with the scope `on` and the lookup by exact source id held, the generic pickup read of the same item with verified provenance attaches it to the original proposal binding, and one attachment mail is counted; only then is the lookup released, finding the item already attached, and once it settles the count is still one; the same order with the unverified value attaches nothing. Separately, the lookup with verified provenance records `filed`. Attach or record `filed` on the matching string and it goes red. The checked-absence case is the next row's, kept apart |
| Inbound only on a checked absence of a source | An otherwise eligible item whose source field the fake tracker answers as unavailable: the generic pickup reserves no binding, attaches nothing and queues no mail, and the item is counted on the lane's status. Separate positive control: the same item with its source field checked and holding no proposal source id gets one `Inbound` binding and one mail on the next pass. Treat an unchecked source as absence and the first case goes red |
| Retirement wins against a caller holding the old attempt | Isolated, so that only the unretired check can refuse. Caller 1 passes `tracker-admitted` with a-1 and is held before the consuming transaction. A second dispatch call for the same run reuses a-1, whose verdict is settled and unused, and is refused at `act` by a definite local refusal, which retires a-1. Revision, scope, lane generation, grant, eligibility and window all stay valid. Release caller 1: the transaction refuses at the unretired check, no run is dispatched, and no launch row, mail or obligation is written. Delete the `retiredAt` check and it goes red. Retiring a-1 by a newer revision, a pause or an expiry would not prove the guard: each of those is refused by its own check in the same transaction (revision, generation, window), so each masks a deleted unretired check, which is why this case retires a-1 by a local refusal only |
| A refused evidence call keeps its obligation | Have the fake tracker answer `refused`, then `conflict`, to an evidence call: the call's receipt settles as such, the obligation stays owed with `dischargedAt` unset, the coordinator is mailed once, nothing is resent, and nothing goes to Linear. Retirement is refused `scope-not-drained`, naming it. Only an `ok` discharges an obligation (a census of its one writer) |
| A lost filing result recovers only its own item, by reads | The submission's receipt has settled. Approve and file the draft in the fake tracker's own native filing, and lose that filing's result before Overlord sees it. Proven by the recorded calls: from then on the adapter makes zero proposal sends, and its calls are the receipt read's draft-fate field and one scoped lookup by the exact source id, which finds that one item; Overlord records `filed` and attaches it. A second item in the scope with the same title and body, and an attempt to commit another item under the same source id, which the fake tracker refuses, are never attached. Make recovery resend the proposal and the zero-send count goes red |
| An exact replay after native approval files nothing | A separate assertion from the two rows above, driven by the test rather than by any recovery path. After the fake tracker has approved and filed the draft, the test sends the exact proposal once more, same operation id and payload: the adapter replay succeeds and returns the unchanged submission result, and the fake tracker files nothing. Separately, the test replays the exact approved native filing for that draft: it succeeds and returns the original canonical item's id and key, which the test compares with the item the first filing made. A refusal would also leave one item, so counting items is never the assertion. The fake tracker still holds exactly one draft and one item for the source id. The zero-proposal-send recovery of a lost native filing result stays its own row above |
| Membership is positive and checked | The fake tracker answers an item in the space with membership absent, unverifiable, or derived from a wider default: no binding, no mail, and an admission for it is refused. An item with a positive, checked membership answer is read as usual. The same for the hierarchy: another product's group in the same initiative, and that group's milestone, with membership absent or negative for the programme, do not enter the projection the coordinator sees and anchor nothing |
| An opt-in cannot race a build move | On a fixture HOME, stop a move after its early refusal saw no scope and before it takes the update lock; commit an opt-in; let the move go on: its binding check under the lock refuses `below-tracker-guard`, nothing changed. Hold the lock as a move: the opt-in is refused `tracker-update-in-progress` and writes no row. Make the lock untakeable for another reason: refused `tracker-update-lock-unmeasured`. A guard on the binding check: delete the re-read under the lock and the first case goes red |
| The watchdog never rolls into a below-floor build | A stale report, a failing probe, and only a below-floor target: no rollback, `update.json` carries the guard sentence, and a push is attempted. With the probe failing but the server still answering, a scoped dispatch without a consumed admission is refused by the installed build's guard; the coordination pause is not raised |
| The opt-in needs the fence | Without the fence's word in `ccrc-caps`, opt-in is refused `tracker-fence-missing` |
| A hand move is detected | Mark a scoped run dispatched with no consumed admission, then start the current build: one mail to the coordinator and one push to the operator |
| Untrusted text stays data | Tracker text in `plan show`, mail and briefs is fenced; a brief with a fence-breaker is refused |
| The grant read is the one exemption | Scope `on`: pause the lane, and separately raise the generation by saving a new key. In each, the pickup pass and a dispatch make the grant read, through a rate-service take, authenticated with the key just read from the slot; it verifies, and the lane resumes. In the same states a scoped work read, an admission, a proposal, a withdrawal, an evidence call and a receipt read are each refused at the send-time check, and the fake tracker records none of them. Scope `off` with evidence owed: the outbound lane's grant read verifies a replaced key, and evidence and receipt reads resume, while the pickup pass stays off and an engineering dispatch is refused `tracker-scope-off`. With no key in the slot, the grant read sends nothing and the lane stays `key-missing`. Make the send-time check hold the grant read too and every resume case goes red; let a second call kind through the exemption and the refused cases go red |
| Several evidence events for one consumed run all settle | Run A consumes a-1. Its `dispatch`, `pr`, two `review` rounds (`seq` 1 and 2) and `run` evidence are owed and journalled: five evidence receipts with five distinct operation ids, each with `consumedAttemptId` a-1, beside the one admission receipt with `attemptId` a-1. One of them is answered `unavailable` first and recovered under its own operation id. All five settle `ok` and all five obligations are discharged. Asserted directly on the stored rows: the admission receipt carries `attemptId` a-1, and each evidence receipt carries `consumedAttemptId` a-1 and no `attemptId`. The duplicate is isolated: a second admission receipt with `attemptId` a-1, under a distinct operation id and with every other unique key free, is refused by the unique index on `attemptId` alone. The two mutations this witness guards against, a unique index over every receipt kind and the consumed attempt put in `attemptId` on evidence rows, are named together; the witness does not claim that either one alone must break the journal |
| A ticket dropped or detached before the consume launches nothing | Isolated, so that only the current-association check can refuse. Admit a-1 at r and hold the caller after `tracker-admitted` and `act`, before the consuming transaction. One case each: the coordinator drops the ticket; the coordinator re-points the ticket to another binding with `plan ticket move`. The tracker revision, the grant, the lane generation, the eligibility, the loss epoch and the window all stay unchanged, and neither move writes `retiredAt` on a-1. Release: refused `tracker-item-unbound` at the current-association check, a-1 retired unused by that refusal, no run dispatched, and no launch row, mail or obligation written. Delete the current-association check and both cases go red |
| A rollback below the outbound lane, with the lane on, never misfiles a proposal | A separate case from the rollback during an off drain. W4's own proof: a coord.db seeded with a `Proposed` binding and its settled submission receipt, as a proposal-sending build writes them; the fake tracker files the draft and makes the item ready; W4's pickup pass reserves no `Inbound` binding, queues no inbound mail and makes no admission, and the item stays unattached. End to end, once W5 exists: on W5 with the scope `on` and the lane running, submit a proposal; roll the server box back to the W4 release through `ccrc rollback --to`, which the fence allows; the fake tracker then files the already-submitted draft and the item becomes ready; W4's pickup passes run: no `Inbound` binding, no inbound mail, and a dispatch for the ticket refused `tracker-item-unbound`. Return to W5: the item is attached to its proposal binding with one attachment mail. Delete the generic path's source-id check from W4 and both go red |
| A newer revision before the take keeps the binding `Inbound` | An item reserved by the pickup pass at r, and separately a filed proposal attached at r, neither taken. The pickup pass observes r+1: each binding stays `Inbound`, `latestRevision` is r+1, `takenRevision` is unset, no second binding is reserved, the item is not attached again, and no second inbound or attachment mail is queued. `plan take` at r is refused `tracker-revision-stale` naming r+1; `plan take` at r+1 moves the binding to `Planned`. Make the revision move an `Inbound` binding to `Revised`, or queue a second inbound mail, and it goes red |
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
| 6 | Opt-in unit | Project; programme | Programme, so one project can pilot without moving its other work (Q1) | Agreed |
| 7 | Inbound owner | A setting; the programme's coordinator | The programme's coordinator: no setting, no item | Agreed |
| 8 | Drift | Put back as Linear does; mail | No drift pass. A material edit is mail | Agreed |
| 9 | Status | Overlord sets it; Overlord sends evidence | Typed evidence on Linear's events. The tracker applies transitions through its own gates. No automatic cancel | Agreed |
| 10 | Binding id | Tracker mints; Overlord reserves | Overlord reserves it locally; the tracker records it at the first admission, or through filing approval | Agreed |
| 11 | Key grant | At save; at opt-in | At opt-in, when the space is named: compare the self-description exactly; refuse or pause on unverifiable or broader | Agreed |
| 12 | Where it lives | `PlanSync` target; its own outbound lane | Its own lane, fed by the same events, with its own rate service (section 3) | Agreed |
| 13 | Follow-ups | Overlord files items; Overlord proposes | A scoped draft with a stable source id; a person in the tracker approves the exact draft before filing. Standing automatic filing is out of the pilot | Agreed with the tracker side; the operator's acceptance is Q2 |
| 14 | Inbound record | A handoff a person selects; a work-item read | `TrackerWorkItem`, a read with no receipt | Agreed |
| 15 | Levels | Overlord mirrors its plan; Overlord reads the tracker's | Read only for the pilot. The plan stays in Overlord | Agreed |
| 16 | Eligibility | Taken by plan; a ready flag for Overlord; the tracker's own state | The tracker's own state, re-checked at admission. No flag, no tap | Agreed |
| 17 | Linear key on a scoped project | Recommend none; enforce none | Enforce: the opt-in and key routes refuse, and the link paths skip | Agreed |
| 18 | Attempts | Many per run; one open per run | One open attempt per run, retired only after settle, with a verdict window | Agreed |
| 19 | Rollback while a scope exists | Older build dispatches, current build reconciles later; a guard floor and a fence | A guard floor that itself refuses scoped dispatch without an admission, shipped at least one release before the opt-in door; and a fence on every door that moves the server box, refusing a target below the floor before the running build stops. No bypass flag. The floor is carried as a guard word in `build.json` and as `guardFloor` in coord.db. A later reconciliation is a detector only | Agreed in design with the tracker side; the operator's answer is Q5 |
| 20 | The watchdog with only a below-floor target | Roll back anyway; stand still and count on a failing server not dispatching; stand still and raise the coordination pause; stand still and rely on the installed build's guard | Stand still, write the guard sentence to `update.json` and push the operator. What stops dispatch is the guard of the installed build, which the fence and the lock keep at or above the floor; a failing probe is not taken as proof of anything. The pause would stop unscoped work too and add a second automatic writer of an operator switch | Agreed (the tracker side verified it) |
| 21 | Turning off | Remove the row when the last run ends; keep it until retired | Keep the row as `off`, so every Linear skip and the fence hold. Only the operator's separate retirement ends them, on a drained scope with no draft that can still file, and it moves nothing to Linear | Agreed in design with the tracker side; the operator's answer is Q4 |
| 22 | Proposal source id | Ad hoc; `proposal:<workBindingId>` | `proposal:<workBindingId>`, the proposed ticket's own binding, stable across retry and recovery, never reused for another filing intent | Agreed |
| 23 | A pending draft when its ticket leaves the plan | Send nothing; withdraw it | Withdraw Overlord's own unapproved draft, inside the proposal grant. The tracker advertises the withdrawal only where it is atomically ordered against approval and scoped to the caller's own unapproved draft. Where it is not advertised, surface the draft to the coordinator | Agreed |
| 24 | Verdict window | Tunable; 120 s agreed | 120 s, counted by Overlord from its first send on its monotonic clock, never restarted on retry or recovery. Where elapsed time cannot be established, the attempt recovers its outcome only. The consuming transaction re-checks window, scope, lane pause, revision and single use | Agreed |
| 25 | An opt-in racing a build move | A recheck with no shared exclusion; a new coord.db row both serialise on; the box's update lock | The box's update lock. Every build-move door holds it for the whole move and makes its binding check under it, immediately before the build changes. The opt-in door commits the scope row while holding it, and refuses while a move holds it | Agreed (the tracker side verified it) |
| 26 | Dispatching a ticket with no tracker item | Allow a `Proposed` ticket as local work; refuse | Refuse. No scoped engineering dispatch without a bound item, its readiness and one admission, however the run was opened and whether or not the lane is paused. No per-brief approval and no dispatch tap are added | Agreed (the tracker side's ruling) |
| 27 | Changing a proposed ticket | Send the new draft at once; hold it until the old draft is resolved | Hold it. The replacement is sent only once the old draft's withdrawal settles as withdrawn. If approval won or withdrawal is not offered, the replacement is dropped unsent and the coordinator is mailed | Agreed |
| 28 | Review runs in a scope | Their own admission; ride the admitted work run | Ride the exact admitted work run. The review is report-only: its scope, binding and revision come from that run, never from the caller, and it makes no admission call and has no engineering authority. The consume rule is for engineering dispatch. While the scope is off and draining, a drain-capable build still allows the review of a work run in the drain, so off cannot strand a run at `awaiting-review`. No exception for an unreadable scope or on the floor build | Agreed (the tracker side's clause) |
| 29 | A draft's fate | A sixth call kind; the existing reads | The existing reads. A separate current draft-fate field on the receipt read, for Overlord's own scoped proposal, from the tracker's checked draft record, beside the immutable submission receipt. Approved but not filed is `pending`; `filed` only on a positive lookup by exact source id; a missing item never proves `rejected`; `unknown` holds retirement | Agreed (the tracker side's clause) |
| 30 | Activation against Linear routing | Skips read at pass start only; the opt-in's commit as the ordering point | The opt-in's coord.db commit. It re-reads plan, run, binding and team key inside its transaction; every Linear path re-reads the scope in the transaction that journals its write. A Linear write can be sent only if journalled before the opt-in, which then refuses | Proposed (held-out review fix) |
| 31 | Rollback to the floor in a drain | Below-floor refusals only; a supported move to the exact floor | Supported. The floor keeps every tracker row, refuses every dispatch, and the return forward finishes the same drain. Below-floor refusals stay a separate witness | Proposed (held-out review fix) |
| 32 | When evidence becomes owed | When the outbound lane next runs; in the event's own transaction | In the event's own transaction, a run's end included, as a `tracker_evidence_owed` row, like `closeRun`'s `run_close_untold`. Retirement waits until every obligation is discharged | Proposed (held-out review fix) |
| 33 | What a receipt's revision does | Sets latest and taken; provenance only | Provenance only. `latestRevision` is raised by observations only and never lowered; only `plan take` sets `takenRevision`; newer work reaches the coordinator by the existing `Revised` path | Proposed (held-out review fix) |
| 34 | The brief after the consume | Queued after the commit, as on `main`; written in the commit | Written in the commit: a launch row, the frozen brief's mail and its delivery, through `insertSystemMailTx`. Recovery delivers that one delivery again, by the mail sweep and the brief watch; it never admits again | Proposed (held-out review fix) |
| 35 | A pause between admission and consume | Refuse only while paused; invalidate for good | Invalidate for good, by the lane's generation, checked at `tracker-admitted` and in the consuming transaction. A resume inside the window revives nothing; the receipt is outcome only | Proposed (held-out review fix) |
| 36 | Where a run's evidence takes its revision | The binding's run revision; the run's consumed admission | The named work run's consumed admission, which is immutable, for `dispatch`, `pr`, `review` and `run` evidence alike. `runRevision` is removed from the binding | Proposed (held-out review fix) |
| 37 | Programme membership | Inferred from the space; positive and checked | Positive and checked by the tracker for each item. No fallback to a wider default. The native association is the tracker's design | Proposed (held-out review fix; native wording the tracker side's) |
| 38 | What filed recovery relies on | The lookup alone; a guarantee of the tracker's | The tracker's guarantee: the source id is bound to the approved filing and committed uniquely with its one canonical item. Evidence is a record, never a state move. The native rules are the tracker's | Proposed (held-out review fix; native wording the tracker side's) |
| 39 | A Linear read already past its skip check at the opt-in | Rely on the journal; a fence at the read's send | A fence at the send: the one Linear rate service reads the scope at every take and grants nothing for a scoped programme or its project; the opt-in waits for granted takes to settle, then refuses while one is open | Proposed (held-out recheck fix) |
| 40 | A pickup or source-lookup response that started before off | Apply it; fence it at its commit | Fence it: the applying transaction re-reads the scope and, for anything but `scoped`, reserves, attaches and mails nothing. The drain's receipt and draft-fate reads still work, and a lookup may record `filed` without attaching | Proposed (held-out recheck fix) |
| 41 | What W4 must prove of a drain | Delivery and retirement too; the floor, the return and the drain | The floor, the return, the review and the drain's completion. Evidence delivery and retirement are W5's proof, on the same persisted scope | Proposed (held-out recheck fix) |
| 42 | A new attempt after a known key or grant change | Reserve at once; wait for the replacement grant | Wait: no attempt is reserved until the key in the slot verifies under the current generation. No operator step | Proposed (held-out recheck fix) |
| 43 | A known loss of eligibility before the consume | Mail only; refuse | Refuse `tracker-eligibility-lost`, by a loss epoch the consuming transaction checks. Not a claim of instant remote revocation | Proposed (held-out recheck fix) |
| 44 | An attempt retired while a caller holds it | Trust the earlier step; check in the transaction | The unretired check, by name, in the consuming transaction | Proposed (held-out recheck fix) |
| 45 | A refused evidence call | Discharge on any outcome; keep the obligation owed | Keep it owed. Only `ok` discharges; retirement waits; no discard and no other tracker. Disposal is a separate later decision with no pilot path | Proposed (held-out recheck fix) |
| 46 | Evidence and the item's status | Evidence moves the item; evidence in place of status sync | Evidence in place of Linear's automatic status sync. None of the four kinds moves the item; start and Done are the tracker's own transitions. No operator tap or brief approval | Proposed (held-out recheck fix; native rules the tracker side's) |
| 47 | A failed poll, and an answer that eligibility cannot be verified | Treat both as a loss; treat neither | Tell them apart. A poll that failed and returned no answer for the item is not an observation and refuses nothing by itself. A checked answer that the item's current eligibility cannot be verified raises the loss epoch, even at the same revision, and refuses `tracker-eligibility-unverified`. A pause or an unverified grant still refuses on its own | Proposed (cross-check of the recheck) |
| 48 | Where the key and generation are checked | At reserve and at the consume; at every send too | At every send too, in the rate service's take: the lane unpaused, the grant verified for the current generation, the key in hand matching `verifiedKeyDigest`, and for an admission's first send its own generation still current. An unsent attempt is retired unsent; a started operation is recovered under its own id only after the new key verifies | Proposed (cross-check of the recheck) |
| 49 | A replaced key while evidence is owed on an `off` scope | Wait for a pickup pass or a dispatch; the outbound lane verifies | The outbound lane verifies the key in the slot itself while settlement is owed. That restores settlement only; pickup and engineering dispatch stay off | Proposed (cross-check of the recheck) |
| 50 | The opt-in's grant and the key at commit | Trust the grant read; bind it to the key | Bind it: the transaction re-reads the slot and compares the key's fingerprint with the one the grant read verified, refusing `tracker-key-changed`; the lane row records `verifiedKeyDigest` | Proposed (cross-check of the recheck) |
| 51 | A filed proposal seen first by generic pickup | First path wins; the proposal's binding wins | The proposal's binding wins. Both paths check the source id in serialised transactions; the generic path mints no binding and sends no mail for an item carrying a Overlord proposal source id, and the unique item id refuses a second binding | Proposed (cross-check of the recheck) |
| 52 | What attaching a filed proposal does | Takes its revision; takes nothing | Takes nothing. The binding moves to `Inbound` with `takenRevision` unset and dispatch refused `tracker-item-unbound` until the coordinator's `plan take`, as for any inbound item | Proposed (cross-check of the recheck) |
| 53 | Membership of the hierarchy | Items only; items, groups and milestones | Items, groups and milestones alike: only a positive, checked answer enters the projection. Another product's group and its milestone in the same initiative stay out | Proposed (cross-check of the recheck) |
| 54 | Overlap of tracker and Linear calls | No overlap at all; no overlap of pilot work and post-commit Linear | No pilot work operation alongside a Linear call, and no Linear request after the opt-in commits. The opt-in's grant read, the one tracker call before the commit, may overlap a Linear read granted earlier, which settles before the commit. The clean pilot witness attempts no Linear request | Proposed (cross-check of the recheck, advisory) |
| 55 | The grant read and the send-time checks | Hold every call, the grant read included; exempt the grant read only | Exempt the grant read only, from the paused, `verifiedGeneration` and `verifiedKeyDigest` preconditions, since it is how the lane clears. It stays authenticated with the key just read, scoped to the scope's own key, and rate-limited. With the scope `off` it restores settlement only, as decision 49 says; pickup and engineering dispatch stay off. Every other call keeps decision 48's checks | Proposed (held-out recheck of the tenth revision) |
| 56 | The receipt's attempt field | One unique `attemptId` on every receipt; unique on admissions only | Unique on admission rows only. Evidence names its run's consumed admission in `consumedAttemptId`, which repeats across the run's evidence operation ids, receipts and resends | Proposed (held-out recheck of the tenth revision) |
| 57 | The ticket's binding at the consume | Trust the `request` step; check it again in the consuming transaction | Check it again: the run's ticket still bound to the attempt's binding, still `Planned`, taken at the attempt's `expectedRevision`, or refused `tracker-item-unbound`. A drop or detach retires nothing itself | Proposed (held-out recheck of the tenth revision) |
| 58 | Where a proposal's source id is first recognised | With the outbound lane (W5); with the first pickup pass (W4) | With the first pickup pass, from the persisted bindings, so no build the fence allows has a pickup pass without it. On W4 a filed proposal's item gets no `Inbound` binding and no inbound mail, and waits unattached until the outbound lane's build returns | Proposed (held-out recheck of the tenth revision) |
| 59 | A newer revision of an untaken item | Move it to `Revised`; keep it `Inbound` | Keep it `Inbound`, attached or reserved and untaken, at the newer latest revision, with no second attachment and no second inbound mail, until the ordinary `plan take` | Proposed (held-out recheck of the tenth revision) |
| 60 | A grant read's answer | Apply any verifying answer; apply it only to its own snapshot | Only to its own snapshot: the key is compared, and the generation raised on a difference, before the send; the answer applies only in a transaction that finds that generation and that key unchanged. A stale positive answer restores nothing, and a fresh read is the way back | Proposed (recheck of the eleventh revision) |
| 61 | The scope at the send | Checked at the earlier steps only; checked again at the take | Again at the take, by the call's purpose: `on` allows any call; `off` allows only the outbound lane's settlement and its grant read. Off wins over a pickup read, an admission or a proposal that passed its earlier checks | Proposed (recheck of the eleventh revision) |
| 62 | Generic pickup and an unchecked source | Treat it as absent; treat it as unknown | Unknown: no binding, attachment or mail; the next pass reads the item again; the lane's status counts it, with no operator item | Proposed (recheck of the eleventh revision) |
| 63 | A grant read's non-verifying answer | Apply it whenever it arrives; under the same snapshot fence | Under the same fence as a verifying one, with a read sequence number: an answer applies only while the generation and key are its snapshot's and no later read has applied. A stale negative never pauses a newer verified grant or moves its generation | Proposed (recheck of the twelfth revision) |
| 64 | A journalled row after a restart | Treat it as sent; tell preparation from a granted send | Tell them apart by `sentAt`, stamped at the take in the send's own step. A prepared row is a first send and meets every check, so off defeats it; a granted one is recovered by its receipt read, resent only on a proven `absent` that passes the checks; an unreadable stamp is never a new send | Proposed (recheck of the twelfth revision) |
| 65 | Settlement after the drain | Only while the drain runs; until everything owed settles | Until everything owed settles, after the drain too, through the outbound lane's purposes only. Settlement keeps no dispatch authority: after the drain a review is refused | Proposed (recheck of the twelfth revision) |
| 66 | What attaches a filed proposal | A matching source string; verified positive provenance | Verified positive provenance: scope, Overlord's draft as origin, and the source id committed with the item by the approved filing. Unavailable, unverified and a bare matching string are kept apart from a checked absence, and none of them attaches or makes inbound work | Proposed (recheck of the twelfth revision) |
| 67 | A replacement key seen again | Raise at every sighting; once per replacement; once per observed change | Once per observed change: `observedKeyDigest` is the key the last comparison saw, and a comparison raises exactly when the slot key differs from it, a change back to the verified key included. Consecutive sightings of one key raise nothing, so a stable replacement can verify; a round trip it observes always raises | Proposed (recheck of the thirteenth revision, amended in the fourteenth's) |
| 68 | What lets Overlord close a granted request without a send | A receipt read's miss; the tracker's final absence | `absent-final` only: the tracker's conclusive answer that no request with that id can commit any more. A plain `absent` licenses a same-id resend and nothing else; without a final answer the receipt stays pending and retirement stays held | Proposed (recheck of the thirteenth revision) |
| 69 | A row that ends without a settled answer | Leave it pending; close it with its outcome | Closed `unsent` or `absent-final` in the transaction that records its local outcome, so it holds nothing after; other blockers keep their own hold | Proposed (recheck of the thirteenth revision) |
| 70 | An accepted self-description that changes under the same key | Verify it as it is; raise only; raise and verify in one transaction | Raise, then verify, in the applying transaction: every unused verdict reserved before it is invalidated, and the stable new description verifies on the read that saw it. `verifiedGrantDigest` records the description that last verified | Proposed (recheck of the fourteenth revision) |
| 71 | A key change first seen by a grant read's application | Reject the stale reply only; record the observation, then reject | Record it: the applying transaction compares the slot with `observedKeyDigest` like every comparison, raises and pauses on a difference, ordered with the generation fence, and then rejects the stale reply, which changes no verification state. An unused verdict reserved before it is refused at its consume | Proposed (recheck of the fifteenth revision) |
| 72 | What orders a proposal or withdrawal against the grant | The scope's purposes; the exact operation of the grant verified at the take | The exact operation, read from the currently verified description in the same step as the send, on top of the scope's purposes: a description that stops advertising it stops the send, the lane verified or not. A refusal by the tracker is never relied on | Proposed (recheck of the fifteenth revision) |

Decisions 1, 2 and 3 follow the operator's steer of 2026-12-13. Decisions 4, 5, 9, 10, 11, 13, 14, 15 and 16 are the
tracker side's record, cross-check and answers of the same day. Decisions 17 and 18 come from the held-out review.
Decisions 19 to 24 come from the tracker side's second cross-check: 22, 23 and 24 are its confirmations, and 19 and 21
resolve the blocker it raised. Its third cross-check accepted 19 and 21 in design, confirmed 23, 24 and 27, ruled 26,
and asked for the changes recorded in 20 and 25. Its fourth cross-check verified 20 and 25 as written and set the
clauses now in 28 and 29. Its held-out review of that revision returned the fixes now in 30 to 38: 30 to 36 are
Overlord's clauses, and 37 and 38 state only the generic guarantees the shared contract relies on, the native wording
being the tracker side's. Its recheck of that fix round returned the further fixes now in 39 to 46, which are Overlord's
clauses except the native rules behind 46, which are the tracker side's. The tracker side's cross-check of that recheck
returned the amendments now in 47 to 54, all Overlord's clauses; 54 takes its advisory. A held-out recheck of the tenth
revision returned the fixes now in 55 to 59, all Overlord's clauses, with its proof-only fixes written into section 13.
The tracker side's recheck of the eleventh revision returned the fixes now in 60 to 62, all Overlord's clauses, with its
proof-only fixes and its advisory written into section 13. Its recheck of the twelfth revision returned the fixes
now in 63 to 66, all Overlord's clauses, with its proof-only fixes written into section 13. Its recheck of the thirteenth
revision returned the fixes now in 67 to 69: 67 and 69 are Overlord's clauses, and 68 states only the generic guarantee
the receipt contract relies on, the native rule being the tracker side's. Its proof-only fixes are written into
section 13. Its recheck of the fourteenth revision amended 67 and returned the fix now in 70, Overlord's clauses both,
with its proof-only fixes written into section 13. Its recheck of the fifteenth revision returned the fixes now in 71
and 72, Overlord's clauses both, with its proof-only fixes and its advisory written into section 13 and section 4.2.
Each was `Proposed` until every revision was cross-checked and the amended clauses were reviewed independently; all are Agreed since the approval of 2026-12-17.

## Words used here

- **Scope:** a programme opted in to the tracker: one space and its initiative. Its state is `on`, `off` or `retired`.
- **Retirement:** the operator's separate act that ends a drained `off` scope's exclusion from Linear.
- **Guard floor:** the first release a door may roll the server box back to while a scope exists. It refuses scoped
  dispatch without an admission.
- **Rollback fence:** the check on every door that moves the server box, refusing a target below the guard floor while
  a scope is `on` or `off`.
- **Update lock:** the box's `~/.ccrc/update.lock`. Every build move holds it, and so does the opt-in while it commits.
  The fence's binding check is made under it.
- **Binding:** Overlord's record that one tracker item is one piece of the programme's work. Its id is the `workBindingId`.
- **Revision:** the tracker's number for an item's material content (`workRevision`).
- **Eligible:** ready for work by the tracker's own state, as the tracker answers it. Never set by Overlord's plan.
- **Work item (`TrackerWorkItem`):** the tracker's read of an item in the scope: its revision, its eligibility and a
  bounded brief input.
- **Admission (`DispatchAdmission`):** the automatic check ordinary dispatch makes at the tracker for one attempt.
- **Attempt:** one dispatch try of one run, named by its `dispatchAttemptId`. Its verdict is consumed once, in the
  transaction that marks the run dispatched, or retired.
- **Consumed attempt (`consumedAttemptId`):** on an evidence obligation and its receipt, the consumed admission of
  the work run the evidence is about. It repeats across every piece of that run's evidence; only an admission's own
  `attemptId` is unique.
- **Engineering dispatch:** the dispatch of any run that is not a review run. It needs a bound item, its readiness
  and one consumed admission.
- **Report-only review:** a review run of one exact admitted work run. It takes that run's scope, binding and
  revision, makes no admission call and has no engineering authority.
- **Drain-capable build:** a build that carries the off drain and the review rule of section 7.2, from W4 on. The
  guard floor build is not one.
- **Validity window:** how long an `admitted` verdict may be consumed: 120 s from Overlord's first send, on the server
  process's monotonic clock.
- **Proposal:** a scoped draft Overlord sends for a ticket with no item, under the source id `proposal:<workBindingId>`.
  Only the tracker's filing approval makes an item of it.
- **Withdrawal:** Overlord taking back its own draft that no person has approved yet, serialised against approval.
- **Replacement:** a changed proposed ticket. Its new draft is held until the old one is withdrawn.
- **Draft fate (`draftState`):** what became of a draft Overlord sent: `pending`, `withdrawn`, `rejected`, `filed` or
  `unknown`. Only the middle three are settled. It is read from the receipt read's current draft-fate field and a
  lookup by exact source id, never from the receipt itself.
- **Filing approval:** a person in the tracker approving an exact draft, or a bounded set shown together.
- **Evidence:** typed facts Overlord sends on the bound revision: dispatch, run, review and PR.
- **Receipt (`OperationReceipt`):** the record of one admission, proposal, withdrawal or evidence call, on both sides.
- **Final absence (`absent-final`):** the receipt read's conclusive answer that no request with that operation id can
  commit any more. A plain `absent` is a momentary miss and licenses only a same-id resend.
- **Taken revision:** the revision the coordinator last took with `plan take`. Only `plan take` sets it.
- **Latest revision:** the highest revision Overlord has observed for an item, from the pickup read or a `stale` answer.
  It never goes back, and no receipt sets it.
- **Lane generation:** a counter on the lane that rises on every pause and grant change Overlord learns of. A verdict
  reserved under an older generation is never consumed.
- **Launch:** the row the consuming transaction writes, binding the consumed attempt to the run, the frozen brief and
  its one delivery.
- **Evidence obligation:** a `tracker_evidence_owed` row, written in the transaction that records its event, and
  discharged only when its receipt settles as received. A refused call leaves it owed. Retirement waits for every one.
- **Verified generation:** the lane generation under which the key in the slot last verified. No new attempt is
  reserved, and no call but the grant read is sent, while it is behind the lane's generation.
- **Verified key fingerprint (`verifiedKeyDigest`):** a one-way fingerprint of the key whose grant last verified,
  kept on the lane row. The opt-in commits only if the key in the slot still matches it, and every send but the grant
  read checks the key it uses against it.
- **Observed key fingerprint (`observedKeyDigest`):** the fingerprint of the key in the slot at the last comparison,
  kept on the lane row. Every observed change of the key raises the lane generation once, and repeated sightings of a
  stable key raise nothing, so its grant reads can verify it.
- **Verified grant fingerprint (`verifiedGrantDigest`):** the fingerprint of the self-description that last
  verified. A verifying answer with a different description raises the generation and verifies in one transaction.
  Its advertised operations are kept beside it (`verifiedGrantOps`), and every proposal and withdrawal is checked
  against them at its send.
- **Grant read:** the authenticated, scoped, rate-limited read of the key's self-description. It is the one call the
  send-time checks let through on a paused or unverified lane, since it is how the lane clears; with the scope `off`
  it restores settlement only.
- **Loss epoch:** a counter on a binding that rises on every loss of eligibility Overlord observes, and on every checked
  answer that the item's current eligibility cannot be verified. A failed poll does not raise it. An admission
  reserved under an older one is never consumed.
- **Programme membership:** the tracker's positive, checked answer that an item belongs to the opted-in programme.

## Where things stand

### Agreed

- The operator's steer (2026-12-13): no per-dispatch tap and no brief approval. The tracker works as Linear does
  inside Overlord, with no more setup. Both directions ship in the first release.
- The tracker side's record, cross-check and answers (2026-12-13): `TrackerWorkItem` as a read; eligibility from the
  tracker's own state; `DispatchAdmission` as a machine check inside ordinary dispatch, failing closed when the
  tracker is down; one open attempt per run with a verdict window; exact receipts; the stable binding, first recorded
  at admission; evidence, not status; follow-ups as proposals a person in the tracker approves; read-only levels; a
  key that describes its own grant and is compared exactly at opt-in; setup of one credential and one opt-in.
- The tracker side's second cross-check (2026-12-13): the proposal source id `proposal:<workBindingId>`, never
  replayed for a new intent; the withdrawal of Overlord's own unapproved draft, serialised against approval, or the
  draft surfaced to the coordinator where it cannot be; the 120 s verdict window, with the consuming transaction as
  the final check.
- The tracker side's third cross-check (2026-12-13), with its changes folded in:
  - the off and rollback design of sections 4.1 and 4.3, accepted in design;
  - the window counted from Overlord's first send, on a monotonic clock, never restarted;
  - outcome only when elapsed time cannot be established;
  - a paused lane refused in the final transaction;
  - withdrawal advertised only where it is atomically ordered against approval and limited to Overlord's own unapproved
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
- The tracker side's held-out review of the fourth revision (2026-12-13), a fix round, not an approval. Written in
  here, as decisions 30 to 38, each with its witness in section 13:
  - the opt-in's commit as the ordering point against the first plan write, a team link and a Linear pass already
    running (section 4.1);
  - a rollback to the exact floor in the middle of a drain, and the same drain finished after the return (section
    4.3);
  - evidence owed in the transaction that records its event, a run's end included, with retirement waiting for it
    (section 6);
  - a receipt's revision as provenance only, the latest revision never lowered, and `takenRevision` set by `plan
    take` alone (section 5.4);
  - a launch row and the brief's mail and delivery written in the consuming transaction, with a recovery contract
    (section 7.2);
  - a known pause or grant change ending an unused verdict for good (section 7.2);
  - a run's evidence taken from its own consumed admission (section 6);
  - the generic guarantees for the tracker side's own design: checked programme membership, a source id committed
    uniquely with its one item, and evidence that is a record, not a state move.
- The tracker side's recheck of that fix round (2026-12-13), a second fix round, not an approval. Written in here, as
  decisions 39 to 46, each with its witness in section 13, and none adding an operator step:
  - an activation witness that fails without the transaction rules, and a fence at the Linear rate service's take for
    a read already past its skip check (section 4.1);
  - a pickup or source-lookup response fenced at its commit after off (section 7.1);
  - W4's drain proof separated from W5's proof of delivery and retirement (sections 4.3 and 12);
  - no new attempt until a replacement grant verifies (section 4.2);
  - a known loss of eligibility refusing at the consume, and the unretired check named (section 7.2);
  - a refused evidence call settling that call only, with the obligation still owed (section 6);
  - evidence in place of automatic status sync, never moving the item (section 6).
- The tracker side's cross-check of that recheck (2026-12-13), a third fix round, not an approval. Written in here, as
  decisions 47 to 54, each with its witness in section 13, and none adding an operator step:
  - a failed poll told apart from a checked answer that eligibility cannot be verified, which refuses (sections 7.1
    and 7.2);
  - the key and generation checked again at every send, and the outbound lane verifying a replaced key by itself
    while settlement is owed on an `off` scope (section 4.2);
  - the opt-in's grant bound to the key in the slot at its commit (section 4.1);
  - a filed proposal keeping its own binding against generic pickup, and attaching it taking no revision (sections
    5.3 and 7.1);
  - membership checked for groups and milestones as well as items (section 7.1);
  - the overlap rule narrowed to pilot work and Linear requests after the commit, and the two lost replies of
    section 9 told apart;
  - witnesses isolated where a neighbouring check masked the guard they name: the unretired check, delayed evidence,
    the stale opt-in, and the native pull-request flow (section 13).
- The held-out recheck of the tenth revision (2026-12-13), a fourth fix round, not an approval. Written in here, as
  decisions 55 to 59 and further witnesses in section 13, none adding an operator step or any setup:
  - the grant read as the one call exempt from the send-time checks, authenticated, scoped and rate-limited, and
    restoring settlement only on an `off` scope (section 4.2);
  - the unique attempt field for admissions only, and the consumed attempt repeatable across a run's evidence
    (sections 5.2 and 9);
  - the run's current ticket binding and taken revision checked again in the consuming transaction (section 7.2);
  - a proposal's source id recognised from the first pickup pass, so a rollback below the outbound lane with the lane
    on never makes inbound work of a filed proposal (sections 4.3, 5.3 and 12);
  - an untaken `Inbound` binding kept `Inbound` at a newer revision, with no second mail (sections 5.5 and 7.1);
  - witnesses for a replacement key already verified at the first send, losses of eligibility observed after
    `tracker-admitted`, a failed poll that pauses the lane, and the three lost-reply cases by their recorded calls
    (section 13).
- The tracker side's recheck of the eleventh revision (2026-12-13), a fifth fix round, not an approval. Written in
  here, as decisions 60 to 62 and further witnesses in section 13, none adding an operator step or any setup:
  - a grant read bound to the key and generation it was sent under, applied only while both are current (section
    4.2);
  - the scope read again at every send by the call's purpose, so turning it off wins (section 4.2);
  - inbound work only on a checked absence of a proposal source (sections 5.3 and 7.1);
  - witnesses for the exact replay's original item, the attempt fields, an obligation written after the binding moved
    on, and a failed poll's two failure classes (section 13).
- The tracker side's recheck of the twelfth revision (2026-12-13), a sixth fix round, not an approval. Written in
  here, as decisions 63 to 66 and further witnesses in section 13, none adding an operator step or any setup:
  - every grant read answer, negative included, under the snapshot fence and a read sequence (section 4.2);
  - preparation told apart from a granted send after a restart (sections 4.2 and 9);
  - settlement after the drain until everything owed settles, with no dispatch authority (section 4.2);
  - attachment only on verified positive provenance (sections 5.3, 7.1 and 9);
  - witnesses for both restart sides, the key written after a read's send, an old negative, and the two replays
    (section 13).
- The tracker side's recheck of the thirteenth revision (2026-12-14), a seventh fix round, not an approval. Written
  in here, as decisions 67 to 69 and further witnesses in section 13, none adding an operator step or any setup:
  - one generation raise per replacement key, so overlapping reads can verify it (section 4.2);
  - a granted request closed without a send only on a final absence (section 9);
  - a durable local close with its outcome (section 9);
  - witnesses for the stale positive's pre-state, the read sequence alone, overlapping triggers, a late commit, an
    unreadable stamp, the off review's final recheck, and an unverified source string (section 13).
- The tracker side's recheck of the fourteenth revision (2026-12-14), an eighth fix round, not an approval. Written
  in here, as an amended decision 67, a new decision 70 and further witnesses in section 13, none adding an operator
  step or any setup:
  - a raise on every observed key change, consecutive sightings deduplicated (section 4.2);
  - a changed description under the same key raised and verified in one transaction (section 4.2);
    - witnesses for the round trip, the put-back key, the changed description, a final absence for evidence and a
    withdrawal, the two-parent off review, and verified generic pickup (section 13).
- The tracker side's recheck of the fifteenth revision (2026-12-14), a ninth fix round, not an approval. Written in
  here, as decisions 71 and 72 and amended witnesses in section 13, none adding an operator step or any setup:
  - a key change first seen by a grant read's application recorded before its stale reply is rejected (section 4.2);
  - every proposal and withdrawal checked at its send against the grant verified at that moment (section 4.2);
    - witnesses for the application-only observation and the withdrawal no longer advertised, the older
    changed-description witnesses qualified, the receipt asserted open on a final absence, and attachment mail
    counted (section 13).
- The tracker side's recheck of the sixteenth revision (2026-12-14): two textual corrections to decision 72's
  wording in sections 4.2 and 9 and the receipt schema, and a granted-withdrawal control in section 13.
- The independent held-out review of both drafts (2026-12-15, at 7d41eaba): two shared-side changes, written in. The
  started state is eligible on re-dispatch, never for a second live run on one binding (section 7.1, and the run-B
  witness in section 13); and every scoped pull request, in a public or a private project, carries no item key or
  reference that would move the item, refused before open with `tracker-ref-in-pr` (section 10, the end-to-end
  witness, and question 6). Neither changes one of the six answers. The tracker side's three other changes are its own.
- The six questions below, ruled 2026-12-14 under the operator's delegation (the operator may overturn it): each takes
  its recommended answer. One programme, in a project with no Linear team key; the filing difference accepted;
  opting in refused for a programme with a plan, runs or Linear bindings; off and retirement as written; the
  rollback fence with no bypass; and no tracker text in branch names, commits or PR bodies. The spec is approved on
  those answers once the joint hold lifts, that is, once the independent review of decisions 30 to 72 and the
  two-sided cross-check return no finding that changes an answer or adds an operator step. If one does, a single
  short question names only that change. Nothing is built before the hold lifts.
- The operator approved the spec on those six answers (2026-12-17). The joint hold lifted: the independent review and
  the two-sided cross-check changed no answer and added no operator step.

### Waiting on you

Nothing on this spec. Building the pilot is a plan of its own, and nothing here authorises a rollout, any access or
credential, a deployment or the pilot itself.

### The record of the hold

The joint decision was held until 2026-12-17. The tracker side's held-out review returned a fix round, written in. Then both
sides' revisions are cross-checked against each other, and the amended clauses (decisions 30 to 72) are reviewed
independently. The recheck's second fix round (decisions 39 to 46), the third (decisions 47 to 54), the fourth
(decisions 55 to 59), the fifth (decisions 60 to 62), the sixth (decisions 63 to 66), the seventh (decisions 67 to
69), the eighth (decision 67 amended, decision 70) and the ninth (decisions 71 and 72) are written in too; none of them lifts the hold. Nothing here authorises an implementation, a
rollout, any access or credential, a deployment or the pilot.

The six questions, with the answers the operator approved (Agreed, above):

1. **Opt-in unit.** Programme or whole project? *Recommended: one programme, in a project with no Linear team key
   (the door enforces that).*
2. **The filing difference.** A follow-up the coordinator adds becomes an item only when a person in the tracker
   approves its exact draft, and it can be dispatched only after that, once the item is ready. Accept that for the
   pilot? *Recommended: yes. It adds no act in Overlord and is not a per-brief or per-dispatch approval. The coordinator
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
6. **Tracker text in a public project.** *Recommended: never in branch names, commits or PR bodies.* In every scoped
   project, public or private, a pull request's title and body also carry no item key or reference that would move
   the item (section 10). This adds no operator step and changes no answer.

**Settled in the cross-check:** a scope, binding or revision in a review run's own dispatch body is not read; the
values come from the work run's consumed attempt. A paused lane does not hold an already-admitted review; its
`review` evidence is queued durably on that work run and delivered when the lane resumes.

**Pending the cross-check of both revisions:** the native wording of decisions 37, 38 and 68 (how the tracker records
programme membership, binds a source id to its filing, and makes an absence final) is the tracker side's, and this spec states only the
guarantees it relies on.

### Later

- Standing automatic filing of follow-ups: a change to the tracker's approval model, outside the pilot.
- Automatic tickets for run-less PRs in a scope.
- Overlord writing to the tracker's levels: only if the pilot shows a need.
- More than one programme, space or tracker workspace: after the pilot passes.
- A binding re-opened after it reached a terminal state: when the tracker side defines it.
- Moving existing Linear work into a scope: a migration spec of its own, if wanted.
- Jira: Overlord has no Jira path. One added later reads the same scope reader.
- Exceptional disposal of an evidence obligation the tracker definitively refused: a separate, explicit decision. The
  pilot has no path for it, so such an obligation holds retirement.

---

*Written by Claude for the operator. Diagrams are Mermaid text; the Copy Mermaid button on the Docs reader or the
spec viewer copies the source.*
