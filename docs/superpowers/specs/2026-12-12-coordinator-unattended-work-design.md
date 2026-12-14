# Coordinator unattended work: renewal keeps momentum, a turn-close check and a stall-watch lane

**Spec** · 2026-12-12 · Status: Approved (revision 2, by the operator on 2026-12-13; Q1 to Q4 and Q6 ruled; Q5 ruled 2026-12-14) · Owner: the coordinator · Linear: none · Related:
[coordinator autonomy](2026-11-09-coordinator-autonomy-default-design.md),
[worker stall watch](2026-09-29-worker-stall-watch-design.md),
[stall watch settings](2026-10-05-stall-watch-settings-design.md),
[session continuity](2026-09-23-session-continuity-design.md),
[programme work map](2026-11-16-programme-work-map-design.md),
[collaboration (produced clock, §6.1)](2026-12-01-overlord-collaboration-design.md),
[Overlord §3.3, living a very long time](2026-11-09-overlord-design.md),
[lossless history](2026-10-05-ccrc-history-lossless-dag-design.md),
[graph compaction card](2026-09-09-graphify-compaction-card-design.md),
plan [`2026-12-12-coordinator-unattended-work.md`](../plans/2026-12-12-coordinator-unattended-work.md)

## In short

A coordinator can go idle while work it owns sits unattended. One run is parked but still reads `working`. A step of
the same programme is ready, with no owner and no dependency on the parked run. The coordinator handles its mail,
answers a renewal or resumes from a compaction, and ends its turn. Nothing moves the ready step, and the stall watch
cannot see it.

**Revision 2 finds the main cause upstream of the turn end.** Every renewal, and every swap, restart or wake, hands
the coordinator a closed task ("write your handover note", "read your card, then answer your probes") and no
instruction to carry on. The checkpoint carries what each thread waits on, never what is ready. Compaction, which keeps
the turn in flight, is refused for coordinators in favour of renewal. So a renewal hands over memory, not momentum
(§1.3, measured on `main`).

This spec now fixes that in four parts, recommended in this order:

- **Momentum first (§10, §11).** The card ends with a server-assembled **next-steps block**. The handover note gains a
  `resume` field, and its ask no longer reads as an ending. A coordinator's first prompt says card, probes, then
  continue in the same turn. Once a fresh generation passes its probes with work on its card and has not moved a ready
  step, the server wakes it once, and it does the same after a renewal that fails after its handover ask and after
  ccd's own compaction, which starts no turn.
- **Compaction first for coordinators (§9).** A proactive compaction is allowed, and the coordinator's compact point
  moves below its hard cap, so a long-lived coordinator compacts in the same turn and renews only on a hard trigger or a
  failed probe. Soft renewals wait while the coordinator's programme has a ready step nobody holds. The Overlord keeps
  C39 unchanged.
- **Layer 1** is the turn-close check. It runs before every turn end, a renewal's included, and the contract's two
  sentences that say "a dispatch ends the turn" are reworded in the same number of bytes, so no ratchet moves (§5.3,
  Q3).
- **Layer 2** is the shadow-only **unattended-step lane** of revision 1, unchanged in substance (§3 to §8). It measures
  a ready step and ages it on a clock only progress can move. It also gives the card and the acceptance measure their
  ready list.

Plans must be able to say what is ready (§12). An acceptance measure for resumption is added (§13).

The reader must check §1.3 (the diagnosis), §9 and §10 (what changes for renewal and compaction), and "Where things
stand": the operator approved revision 2 on 2026-12-13 and ruled Q1 to Q4 and Q6; Q1 departs from the recommendation
(every plan fully phased, §3.2 and §12.1). Q5 was ruled on 2026-12-14: record both facts, gate on neither. Q4 amends the approved Overlord spec.

## 1. Context

This section says what goes wrong today and why neither the coordinator skill nor the stall watch catches it.

### 1.1 The failure shape

A programme has two threads:

- **Thread A's run is parked.** Its worker waits on another programme, an operator item or a scoped wait, and the run
  still reads `working`.
- **Thread B is a plan ticket that is ready.** Nothing it needs is missing, nobody holds it, and it does not depend on
  thread A.

The coordinator wakes for mail, a renewal handover ask or a compaction resume. It deals with that and ends its turn,
and thread B waits for hours.

Clause 21 of the coordinator contract already forbids this: "A parked thread never parks the programme … and ends its
turn only when none is left or its children hold the work". But nothing makes the coordinator run that test at the
moment it ends a turn, and nothing measures it afterwards.

### 1.2 Why the stall watch misses it

Measured by reading `main` on 2026-12-12.

| Detector | What it reads | Why it stays silent here |
|---|---|---|
| `coord-ball` mail rung | the ball on each claimed run with a worker | no verdict when any claimed run is `dispatched`, `working` or `merging` (`server/src/coord/coordBall.ts#stallCoordBallMailStep`); the parked run is `working` |
| `coord-ball` operator push | the same ball, after 30 hours | same reason, and far later |
| `quiet` ladder | the parked worker's own silence | a coordinator `wait:` hands the ball to the coordinator, so the worker is rightly not chased; the ready step has no worker at all |
| idle nudge | a coordinator's newest `run_events` time | any run event on the parked run keeps it fresh (A6 follow-up R11), and it only fires after an idle compaction |
| every arm | mail exchange or turn times | renewal handover mail, probes, acks and notes are mail or turns, so a clock built on them is reset by housekeeping |

*Table 1. Every existing detector reads a run or a session. None reads a step that has no run yet.*

The worker side already met the same trap. The produced clock (collaboration design §6.1,
`server/src/coord/producedClock.ts`) keeps a nudge to a worker from resetting the worker's quiet time. It went in as a
Shadow lanes row, `stall-produced`, with record-only feed lines and no new stall arm. This spec follows that shape for a
coordinator's ready step.

### 1.3 Why the coordinator ends its turn: a renewal hands over memory, not momentum

The operator asked for this revision before approving the design. Their steer: renewals were built as a better compaction
for long-horizon work and are having the opposite effect; ccrc already keeps every turn verbatim and builds a
working-set card at compaction, so a long session can recall what it needs; and coordinators on every model lane end
turns on a renewal or a status while unblocked work waits. One coordinator reported that it kept reading the renewal
handover as the end of its turn. Each point below was read on `main` on 2026-12-12.

| What happens | Where on `main` | What it does to momentum |
|---|---|---|
| A renewal holds every delivery from `draining` to `probing` | `generationMachine.ts#drain` (`hold-deliveries`); the states are `renewalFeed.ts#RENEWING_STATES` | no work mail can wake the session until the new generation is `active`; only the operator's `handover` mail (in `draining` and `checkpointed`) and `probe` mail (in `probing`) pass (`renewalHoldsMail`) |
| A soft renewal then mails its handover ask | `generationMachine.ts` `draining` to `checkpointed` (`ask-handover`); the body is `renewalFeed.ts#RENEWAL_HANDOVER_BODY`: "Your renewal is starting. Write your handover note now with `ccrc-api note handover`." | a closed task that announces the end of this conversation |
| A hard renewal asks for no note at all | `checkpoint.ts`, "A HARD TRIGGER CARRIES NO HANDOVER NOTE"; `draining` goes straight to `clearing` | nothing of the turn in flight is handed over |
| The fresh conversation's only instruction | `shared/injected-prompts.mjs` row `renewal-first-prompt`, typed by `renewalActs.ts` from `renewalFeed.ts#FIRST_PROMPT_OF_ROLE` for every role but the Overlord | "Read your card…, then answer your probes…": a second closed task |
| `probing` to `active` | `generationMachine.ts`, the `probing` handler: `release-deliveries` only | nothing tells the new generation to carry on; it idles until mail happens to arrive. `release-deliveries` has no act of its own (`renewalFeed.ts#actsOfStep`): the mail gate reads the state |
| A walk that fails after the ask | `generationMachine.ts#back` (from `hostFailed` or a deadline before the receipt's first half): `active`, `release-deliveries`, `set-hold-off` | the old conversation was told its life is ending, wrote its note, and is now left with no wake |
| Every start is a generation | `generationMachine.ts#startedHere`, `GEN_MINTED` at `carded`; `generationsLane.ts` types the first prompt into every live mint since wave 356 | a swap landing, a crash restart and a wake each get the same closed task, deliveries held until a card read and a probe round pass. A landing that interrupted a turn also gets ccd's `RESUME_PROMPT` ("Continue from where you left off…", every role, only when the transcript ends mid-turn); a coordinator that had ended its turn gets nothing else |

*Table 1a. The renewal path on `main`. Every instruction it types is a closed task, and no step after the probes asks
for the work to continue.*

**Compaction keeps momentum, inside a turn.** Claude Code's automatic compaction mid-turn continues in the same turn,
from a summary of the task in flight. A compaction at a turn boundary does not: ccd's own `/compact`
(`_auto_compact_check`, typed only once `_idle_for_keystroke` passes) starts no turn. Table 1b's 550 `manual`
compactions of 706 are ccd's `/compact` or the operator's own, which the journal does not tell apart
(`idlenudge.ts#isIdleCompaction`'s comment). ccrc learned once already that a resume needs a push: Claude Code's idle
compaction got `idle-compact-nudge`, "Continue with your open tasks." (D-5373, the operator's ruling of 2026-10-17,
"Nudge if work is open"; `watch.ts`'s idle nudge). It serves Claude Code's "Compacted while idle" notice
(`IDLE_COMPACT_NOTICE_PREFIXES`) and a context-trigger `auto` compaction whose turn had already finished
(`idlenudge.ts#isIdleCompaction`), never a `manual` one. For a coordinator only the second path is left, and only under
the nudge's holds. ccd's `/compact` gets no nudge for any role, and the coordinator's launch profile turns idle
compaction off (`fleetRoles.ts`, `LONG_LIVED_COMPACTION`) whenever its route carries a compact window, which it does
while the continuity row is live and `compactThresholdFor` answers a figure. So the path that carried the lesson is
mostly closed to it, and §11.4 extends it to ccd's compaction.

**Renewal replaced compaction.** The Overlord design's C39 (§3.3.4) says "Renewal comes before compaction", and its
§3.3.9 (C50) gives the coordinator the same machine. On `main`:

- the PreCompact arm refuses a proactive automatic compaction while the soft budget has a renewal left
  (`precompact.ts#precompactField`, `precompactDecision`) and marks a soft renewal due (`compaction-refused`);
- the coordinator's compact point sits 10 points of the window **above** its hard cap
  (`launchProfile.ts#compactThresholdFor`, `aboveHardCapPts: 10`), so the hard cap renews it before a compaction can
  fire (D-9614, by position the third of this wave's block);
- the coordinator's renewal rows are `operator`, `hard-cap`, `not-local` and `resumed-long` (hard), and
  `two-compactions`, `new-install`, `probe-failed`, `compaction-refused` and `wave-boundary` (soft)
  (`renewalDue.ts#RENEWAL_ROWS`).

So the lossless history store and the graph card, which a compaction would use, are bypassed by design.

**How often each start happens.** No door exposes the generation rows: the renewal lane says so itself
(`renewalFeed.ts`, the `resumed-long` bound: "no read door exposes the generations"), and `coord.db` lives on the
server box. What the fleet box shows, read from the hook's own journals on 2026-12-12, for the seven days before:

| Reading (top-level sessions, 7 days) | Count | Source |
|---|---|---|
| compactions completed | 706: 550 `manual` (ccd's `/compact` or the operator's), 156 `auto` (Claude Code's) | `$REG/<id>.compactions` |
| proactive compactions the arm refused | 7 | `$REG/<id>.compactevents`, `refused` lines |
| compactions whose summary history's W3 steering wrote (`steered`) | 0 of 706 | the same journal |
| compactions that served the graph card (`served`) | 45 of 706 | the same journal |
| fresh conversations in the readable transcript folders | 59, across 23 sessions | the folders' first-line times; renewals, clears and new starts alike |

*Table 1b. What the fleet box shows. Renewals cannot be split from swap landings, restarts and wakes without the
generation rows, so the share of renewals among starts is not measured here (§13 adds the reading). The figures mix
coordinators with plain sessions, because the journals do not record the role.*

Two facts in it matter for §9. History's W3 steering is armed for no session, and the graph card is served on about 6
percent of compactions, mostly because most projects have no graph. A health gate that needs both would keep
compaction off nearly everywhere (D-9613, the second).

**What carries over is framed as waiting.**

- A continuity note is a key, `waitsOn` and `next`, each field capped at 500 characters (`NOTES_CAP`), not the 350 the
  brief recalled (D-9612, the first).
- A handover thread is `{ ref, waitsOn, next }` (`HandoverThread`). The note has threads, cautions and a tone line, and
  nothing that names the act to take first.
- The card lists runs, items, claims, notes and the checkpoint, and nothing that is ready
  (`card.ts`; its history line reads a constant null node, `cardFacts.ts#CARD_HISTORY`).
- Probes and the quiz measure recall (Overlord M8, M13). Nothing measures resumption.

**Plans cannot say what is ready.** The ready step of §3 needs a current phase, and the brief's measured case has none.
The largest plan on the fleet, read through `plan show` on 2026-12-12, has no phases, 238 tickets that read
`not-started` (none with a `reason`, 3 with a failed last run) and 169 done. A ready list computed from phases is empty
there on day one, so the first carrier of momentum must work without phases (§10.1), and §12 asks how plans come to say
what is ready. The brief also reports that most of that programme's next build work lived only in its ledger's prose
queue, with no plan ticket for it. This wave did not re-measure that: the runs list does not show a run's ticket.

### 1.4 What revision 2 changes

| Part | Revision 1 | Revision 2 | Section |
|---|---|---|---|
| The cause | a turn end without a check | also: every start hands over a closed task, and compaction is refused | §1.3 |
| Renewal and compaction for coordinators | unchanged (C39) | compaction first; renewal for hard triggers and a failed probe; soft rows wait while ready work is unheld | §9 |
| What a renewal carries | notes, handover note, rulings | adds a next-steps block, a `resume` field, a continuing first prompt and a post-probe wake | §10 |
| The ready list on wakes | the lane's nudge mail only | the card, the anchors, the inbox and the compaction text too | §11 |
| Plans | Q1, Q2 open | Q1: one declared current phase; Q2: a block naming a ticket, required to say "this waits" | §12 |
| Layer 1's home | references only (Q3) | references, plus clauses 7 and 19 reworded byte for byte neutral (Q3 re-argued) | §5.3 |
| Turn-close check | an urgent checkpoint may skip it | only the operator's stop skips it; a hard renewal's successor is woken by the server | §5.1 |
| Acceptance | the lane's shadow record | adds resumption: time to the first ready-step move before the next start, and turns ended with ready work; a programme with no current phase reads unmeasured | §13 |
| D1 to D16 | | D1 to D13 kept as written; D14, D15 and D16 amended; D17 to D25 added | §14 |

*Table 1c. Revision 2 against revision 1.*

## 2. Words used here

These terms are used with one meaning throughout.

| Word | Meaning |
|---|---|
| step | one plan ticket of a programme (`plan_tickets`), the unit a work run carries |
| ready step | a step that §3 measures as independent, eligible and unowned: one `readyStepsOf` answers ready, inside a declared phase |
| owner | a non-terminal run that holds the step's ticket (`runs.ticketId`) |
| moving run | a run of the programme whose worker's own work moved within the last 30 minutes (§3.5) |
| in-place run | a run its claimant works itself, with no worker (`rundefs.ts#actsOnClaimant`, D-6096) |
| failed-retry ticket | a declared ticket that reads `not-started` after its last run failed; the retry path owns it (§3.1) |
| programme-wide hold | a recorded fact that stops every dispatch of the programme (§3.7) |
| suspension | a fact that stops the lane acting for now but keeps the episode and its age (§4.1) |
| scoped fact | a fact about one run or one thread: a `wait:` mail, an item, a block naming a run |
| episode | one stretch in which a step is ready and the programme is not held (§4) |
| progress | an event on the step itself that ends its episode (§4.2) |
| current phase | the first live phase, in order, that has not finished and is not empty (§3.2) |
| the judged inputs | the per-run `StallInput` and per-session `StallSessionInput` the stall pass built this pass (§6.1) |
| not-ready ending | an open episode's end when a measured reading no longer reads its ticket ready (§4.1) |
| generation | one life of a long-lived session, from one start to the next (Overlord §3.3.1): a renewal, a swap landing, a crash restart or a wake starts one; a compaction does not |
| momentum | the act a session was about to take, carried across a start or a compaction so the next turn takes it |
| next-steps block | the card's last section: the acts the server assembles for the next turn to take (§10.1) |
| ready list | the ready steps of a programme as §3 reads them, without the lane's suspensions (§11.1) |
| ready-step move | an act that moves one of the ready steps a span started with: a run opened holding one of their tickets, or its dispatch; a plan act on one of them (a reference added or removed, a carry, a ticket closed or dropped, its epic dropped), read from the plan act record; a phase declared, only in a span that started with no current phase; and, once U4 lands, a block that names one of their tickets (§13). Mail, `wait:` mail included, call records of any other kind, items and acts on other tickets are not |
| plan act record | `coord_plan_acts`: one row per plan act that changed a row (time, session, programme, kind, ticket, epic), written in the same transaction by the plan door's existing writer of that act, so each fact keeps one writer (§13). Named apart from the Linear migration's `linear_migration_moves` |
| step-side word | a suspension about the step or its programme: `moving`, `cap-full`, `block` (Table 5a's side column). Stored per episode, and kept as a history with the time each value took effect (§6.4) |
| coordinator-side word | a suspension about the coordinator: `busy`, `dialog`, `queued-mail`, `coordinator-unmeasured`, `limit` (the coordinator's own account limit), `renewing`. Read live by each pass, never stored; it defers delivery and never changes a count (§3) |
| start scope | the tickets a span starts with (those in the ready list and those holding an open episode at its start) and whether no phase was current with a candidate left, stored once in the start scope record (§13) at a generation's mint, at a compaction end and at a turn's start (the turn marker's `working` line). Every reader of moves reads it there, by the key one function derives (`startKeyOf`), and none recomputes it (§13) |
| standing ready | an open episode whose step-side word is null: the one predicate `unattended.ts#standsReady` decides it from the step-side word only, and every count of the stored episodes calls it (§3) |
| resumption | a generation's first ready-step move after its start while ready work exists (§13) |
| hard renewal | a renewal due on a hard row of `renewalDue` (no handover note); a soft one waits for its preconditions |

## 3. The ready step

This is the definition everything else rests on. Each condition names the record that decides it and what makes it
unmeasured. Unmeasured never permits an act, and it is never read as "not ready": it is its own answer.

Revision 2 reads this definition in two places. The lane reads all of Figure 1. The **ready list** (§11.1) reads only
the ticket half: candidate, sequence and independence (§3.1 to §3.4) under the programme-wide holds (§3.7). A moving run
or a suspension stops the lane nudging, but it does not make a step any less ready, so the list a coordinator sees
names the step anyway. So two numbers exist, and the design keeps them apart by name: the **ready list**
(`readyStepsOf`'s answer, which the card and the anchors show) and the **standing-ready count** (the open episodes
whose step-side word is null, which the inbox, the waits and the measures count). They differ whenever a run of the
programme moves (no episode opens while one moves, and an open one reads `moving`) and while `cap-full` or `block`
holds. Neither is wrong; each surface says which one it shows (§11.2, revision 2's review round 3).

**One reader decides "ready": `unattended.ts#readyStepsOf`.** It is pure, and no consumer applies a filter of its own.
The card and the wake call it at their own time. The lane calls it inside Figure 1 and opens an episode only for a step
it answers ready. The soft renewal wait (§9.2), the inbox count (§11.2), R1 and R2 (§13) read the open episodes the
lane opened from it, with the lane's step-side word. So "neither can drift" holds because there is one definition and
every other reading is a record of it.

**One predicate decides which stored episodes still count as ready: `unattended.ts#standsReady`.** It takes the
episode's step-side word only, and answers true when that word is null. Only a step-side word (`moving`, `cap-full`,
`block`) stops a step standing ready, because only those are facts about the step: a run moves it, or the fleet cap
or a programme block stops its dispatch. The coordinator-side words (`busy`, `dialog`, `queued-mail`,
`coordinator-unmeasured`, `limit`, and `renewing`, the start's own) are facts about the coordinator, and the step
stays its to take. `limit` is the coordinator's own account limit: the only source of the word is the coordinator's
live reading (`stall.ts#stallLimited` over its own account, through the judged session input, §7), and nothing on `main` refuses a dispatch for an
account limit, so it says nothing about the step (revision 2's review round 4). The coordinator-side words defer the
lane's rungs and the soft wait's nudge, as they always did, and they never change a count. The post-probe wake does not
read them: it defers only through its own live holds (§10.4). The first turn after a renewal is a turn at work, so a
pass in it reads `busy`, and a swap usually lands on a limit; those starts' counts still see the ready steps (revision
2's review rounds 3 and 4).

The lane stores the step side only (Table 9): `stepWord`, the first step-side word that holds in Table 5a's order,
which the pass writer reads as its change check. Each change of it appends a row to its history (Table 9c), with the
time it took effect, so a count is taken at its own time: a compaction end and a renewal start each read the words in
force at their own moment, never the latest pass's reading. The coordinator-side word is read live by each pass from
the judged inputs and never stored: no count and no wake reads it from a row (revision 2's review round 4).
Every count calls the predicate, never a filter of its own: the soft renewal wait (§9.2), the inbox count (§11.2), the
post-probe wake (§10.4), R2 and the count recorded at a start (§13). The one store reader,
`unattendedStore.ts#stepWordsAt(programs, at)`, returns the stored step-side words of the episodes open at `at` and
decides nothing, and one census pins that no consumer reads a stored word itself (§15).

A plan with no current phase has no ready step: that is a plan with no phases, and one whose phases are all finished
or empty. Its candidates read `unsequenced`, counted, never ready, and those in an active epic also carry the
sub-word `active-epic`, a diagnostic subtotal only (§3.2, Q1). While a candidate is left, such a programme's resumption reads unmeasured, never a pass
(§13), and its wake asks for a phase, not a ready list (§10.4). With no candidate left it has no work: its reading is
`read`, its counts 0, and no unmeasured word is written (Table 9b). Every plan must be fully phased (the operator's
Q1 ruling, §12.1): a candidate in no live phase reads `unsequenced` in any plan, current phase or not, and is a gap the
coordinator closes, which the card, the wake and R4 name (§3.2).

```mermaid
flowchart TD
  S["Subject: active with a bound coordinator,<br/>or holding an open episode (§3.6)"] --> H{"Programme-wide hold?<br/>(§3.7)"}
  H -- "yes" --> X1["No episode<br/>(an open one ends: held)"]
  H -- "unmeasured" --> U["Unmeasured:<br/>no act, counted"]
  H -- "no" --> M{"Any moving run?<br/>(§3.5)"}
  M -- "yes: a fresh fact,<br/>or a turn in progress" --> X7["No new episode;<br/>an open one is suspended"]
  M -- "unmeasured" --> U
  M -- "no" --> T["Each ticket of the plan"]
  X7 --> T
  T --> C{"Work-map status<br/>not-started? (§3.1)"}
  C -- "no" --> X2["Not a candidate"]
  C -- "unmeasured" --> U
  C -- "yes" --> K{"Declared ticket of kind<br/>work, task or bug?"}
  K -- "no" --> X2
  K -- "yes" --> F{"Last run failed?"}
  F -- "yes" --> X6["Not ready: failed-retry,<br/>counted"]
  F -- "no" --> P{"Listed by the current phase,<br/>not carried out? (§3.2)"}
  P -- "later phase or carried" --> X3["Not ready: sequenced"]
  P -- "in no phase" --> X5["Not ready: unsequenced"]
  P -- "plan has no current phase" --> Q1["Not ready: unsequenced, counted (Q1);<br/>the wake asks for a phase"]
  P -- "yes" --> D{"A live block names<br/>this ticket? (§3.3, Q2)"}
  D -- "yes" --> X4["Not ready: deferred<br/>with a wake"]
  D -- "no" --> R["Ready step"]
```
*Figure 1. Deciding a ready step, first match down the chart. Every "unmeasured" exit stops the decision for that
programme or ticket and records nothing as ready. A plan with no current phase (no phases, or every phase finished or
empty, §3.2) has no ready step: its candidates are counted as `unsequenced` and open no episode, and the
post-probe wake asks for a phase declaration once a generation (§10.4). A run is moving on a fresh fact of Table 2, a worker's turn in
progress under the 2-hour ceiling among them. A moving run still reads the tickets, so an open episode whose ticket
stopped being ready ends `not-ready` while it is suspended (§4.1).*

### 3.1 The candidate: a declared ticket the work map reads `not-started`

The work map is the one owner of a ticket's status (`server/src/coord/workMap.ts#workMapOf`, "THE one place a
ticket's status … is decided"). A candidate is a ticket whose status is `not-started` (row 14):

- it is not dropped or done;
- no operator item is open on its run or its operator-act checkpoint;
- no non-terminal run holds it.

The `closed` status cannot occur today, because the plan read always passes an empty `closed` map.

Statuses that are never candidates: `waiting-on-you`, `queued` (a `planned` run already holds it, see Later),
`blocked`, `stuck`, `working`, `in-review`, `merging`, `done-unverified` and every terminal status. `state-unknown` is
unmeasured for that ticket.

The candidate must also be:

- **declared**: of kind `work`, `task` or `bug`, and not an automatic ticket (`isAutoTicketKey`). A failed run's
  automatic ticket goes back to `open` and reads `not-started`, but the wave's next run is its retry path, not a step of
  its own. A `follow-up` is "work left for later" by its own definition, so it is never ready by itself;
- **planned by the coordinator**: its `source` is `plan`, or the current phase references it by its own key. A ticket
  can be filed into an epic that a phase references whole, by a worker, a review or the Linear capture. It does not
  become ready until the coordinator names it in the phase;
- **not worked elsewhere**: a ticket whose stored state is `started` with no run (imported as started) is excluded;
- **not a failed retry**: a declared ticket whose work map item carries `lastFailedRunId` is never ready for any rung.
  It stays with the retry path, which reviews and fix rounds own. The lane records it under its own class,
  `failed-retry`, with its count per programme (§6.4), so the shadow observation shows how often it happens;
- **in a live epic**: one whose state is `planned` or `active`, not the upkeep epic and not a fleet ticket
  (`isFleetTicketKey`).

A plan whose work map source is not `plan` (`runs`, `declared-empty`, `ended`) yields no candidates.

*Footing: sourced (`shared/plan.ts`, `server/src/coord/planPolicy.ts#isAutoTicketKey`,
`server/src/coord/planStore.ts#onRunAdvancedInTx`, `workMap.ts`).*

### 3.2 The sequence: the current phase

A plan carries no per-ticket dependency. Measured: `plan_tickets` has no such column, and `PlanTicketBody` has no such
field. What it does carry is the coordinator's declared sequence: ordered **phases** that reference epics and tickets
(work map design §3).

**The current phase** is the first live phase, in phase order, whose `finish` is null and that is not empty. Both words
are the work map's own (`workMap.ts`, the phase loop):

- **empty** means a phase with no counted ticket of its own and nothing carried out of it (`own === 0 && carried ===
  0`). That covers no references, only empty epics, or only dropped or closed tickets. The work map never finishes an
  empty phase, so the lane skips it and counts the skip as `skippedEmpty`;
- **finished** includes a phase whose every ticket was carried out (`own === 0`, `carried > 0`): the work map reads it
  finished, with the carry times as its finish. The lane skips it as finished, not as empty, and counts nothing.

A candidate is ready only when the current phase **lists it and has not carried it out**. A carry (`plan phase-ref`,
`op: 'carry'`) keeps the ticket's reference row in the phase it left, with `carriedTo` set, and adds it to the later
phase. So "the phase references it" is not enough: the item's entry for the current phase must read
`carriedTo === null`. A carried ticket is sequenced, which is exactly what a carry records: "this slipped behind
something".

Two more exits, so no ticket is dropped without a word. A ticket that no live phase references reads `unsequenced`
(counted, never ready). A later-phase ticket reads `sequenced`.

**Plans with no current phase.** Two plans have no current phase: one with no phases at all, and one whose phases
are all finished or empty. Neither has a declared next step, and treating every candidate there as ready would make
every backlog ticket an alert. So their candidates read `unsequenced`, never ready, as every ticket in no live phase
does. Those in an `active` epic (one some run has already started) carry the sub-word `active-epic` and are counted on
the programme row's diagnostic subtotal (`unsequencedActiveEpic`, Table 9b), so the shadow record still shows how many
a default order would have raised; no wake, gate or unmeasured word keys on it, only on `unsequenced`. They open no episode, so no consumer of §3's one reader sees them as ready.

**Every plan fully phased (Q1, ruled by the operator on 2026-12-13).** A plan is fully phased when no candidate (§3.1)
reads `unsequenced`, that is, when a live phase references every one of them. The ruling makes an unsequenced
candidate a gap to close, never a resting state, in every plan. It changes no class: an unsequenced candidate is still
never ready, and the current phase's tickets stay ready while gaps remain elsewhere, so one stray follow-up filed
without a phase does not hide the steps a phase already declares. What it adds is that the gap is said, by the readers
this section already feeds, keyed on the programme row's `unsequenced` count above 0 (Table 9b), with or without a
current phase:

- the card's item 4 names the count and the door that closes it (`plan phase-ref`, op `add`; §10.1);
- the phase wake asks for it, at most once a generation (§10.4);
- R4 counts the programme's starts while the gap stands, beside its starts with no current phase (§13);
- the turn-close check's step 3 says to phase every unsequenced ticket, and a ticket filed for next work is phased in
  the same turn (§12.1).

A start's resumption is still measured on the current phase's ready steps while one stands: a gap elsewhere makes no
start unmeasured, because the steps the coordinator declared are a fair test of whether it moved them. Only "no
current phase" with a candidate left reads `unmeasured: no-current-phase`, as below.

The plans that exist on the day the waves land are phased once, by each programme's coordinator, through the existing
phase doors: the one-off chore the operator accepted with this answer (Table 18). It is each coordinator's own act on
its own plan, and no wave does it for them.

Every reader that depends on the phase keys on this one condition, "no current phase", read from the phases U0's
`workMapFacts.ts#workMapFactsOf` gathers, never on "no phases": `readyStepsOf`'s `hasCurrentPhase`, the
card's line (§10.1 item 4), the phase wake (§10.4), the start's unmeasured word `no-current-phase` and R4 (§13). Each
of them reads the total `unsequenced` count for "a candidate is left", never the `unsequencedActiveEpic` subtotal. **A plan whose phases are all finished** therefore reads one of two ways. With
not-started candidates left outside its phases, it reads as an unphased plan: no ready step, the card says the plan has
no current phase and names the door to declare the next one, the wake asks for one once a generation, and its
resumption reads `unmeasured: no current phase`. With no candidate left, it has no work: nothing is ready and nothing
is asked, its starts record a ready count of 0 (§13), and the work map's own finish is the programme's answer.

### 3.3 Independence: what a real dependency looks like

Independence is read from what the coordinator declared, never inferred from the parked run. A candidate is not ready
when either:

- it sits in a later phase, or was carried out of the current one (§3.2), or
- a live `block` call names its ticket. This needs Q2: today a block names an optional run and its programme, never a
  ticket.

An open programme edge (`needs-landed`, `needs-decision`) is a forecast of the waves left. It names no step, so it never
makes a step dependent (D7). A `needs-decision` edge does hold the operator rung (§3.8).

### 3.4 Owner

A step is unowned when no non-terminal run holds its ticket. That is part of `not-started` already: rows 7 to 13 read
the holding run's state first. A genuinely working owner therefore makes the step `working`, never a candidate. A
parked owner of a different ticket changes nothing for this one.

### 3.5 Children holding the work: the moving-run hold

Clause 21 lets a coordinator end its turn when "its children hold the work". A coordinator that runs one wave at a
time, behind a review gate, a landing order or shared files, is doing that correctly even though the phase lists more
tickets. So the lane opens no episode while **a run of the programme is moving**, and an episode already open is
**suspended** while one moves: its `startedAt` stays, and the time is suspended time (§4.1). A moving run never ends an
episode, so a parked run's own turns can delay a rung but never reset its age.

A run is never judged by its state word alone (an arbitrary `working` run is exactly the parked case). It is moving only
when a fact that the worker's own work moves is fresh: newer than 30 minutes, or, for a turn in progress, under its
ceiling. Each fact is read per run, from the source below.

| Fact | Moves when | Worker run (in `stallSubjects`) | In-place run (`actsOnClaimant`) |
|---|---|---|---|
| the marker `producedAt` | the session's main turn did work (the hook's own reading) | the judged `StallInput.w2.mark` of the run's worker session | the claimant's judged `StallSessionInput.mark` in `sessions`. The hook writes `producedAt` for a child only, so a coordinator's marker carries none: unmeasured |
| a turn in progress | the worker is inside one turn now, under `UNATTENDED_TURN_CEILING_MS` (2 hours, Table 11) | all three halves from the judged `StallInput` (`watch.ts#judgeStall`), with no new read: the marker view (`stallMarkView` of `w2.mark` and the live read) reads `working`; the marker's `turnAt` is younger than the ceiling; and the judged live word reads busy (`turnWordOf(live.word) === 'busy'`); decided by `unattended.ts#turnFactOf` in the order marker, ceiling, live word (§3.5) | not applied: the claimant is the coordinator, whose turns are not a worker's work; unmeasured, as the column reads already |
| the branch tip's first-seen time | the workspace branch tip moved | the produced lane's stored tip row (`run_tip_seen`, written by `noteRunTip`) of the worker's primary run, read only. One worker session has one workspace branch, so every run of that worker reads the primary's row | no source: the produced lane never notes an in-place run, so unmeasured |
| the run's dispatch time | the run was dispatched, once per run: `shared/api.ts#RUN_TRANSITIONS` gives only `planned` a `dispatched` edge, `dispatchDecide.ts#decideRequest` refuses any other state, and `CoordStore.markDispatched` has one caller, `dispatchRun`, after that check | the run's own `StallRunRow.dispatchedAt`, from the subject's `runs` list, never the primary's | no source: `bindInPlace` never calls `markDispatched`, so `dispatchedAt` is null; unmeasured |
| a run at `merging` or `closing` | always: the landing line holds it | the run's state, the one state-word exception | the same |

*Table 2. What makes a run moving, by run kind. Each fact moves only by its session's own work or by the run's
dispatch.*

**A turn in progress.** The hook writes the marker's `producedAt` only when a turn ends (a `done` or `failed` line) or
on a prompt submitted over a same-session `working` line, so a worker inside one long turn (a long suite, subagent-driven
work) would otherwise read `still` while it works. The second row of Table 2 closes that gap. Its `turnAt` comes from the hook: the
marker program's `working` arm writes `turnAt: $at` on every `working` line (`ccd/session-hook.sh`, the marker program's
`working` arm), and later lines of the same session carry it. "Never a state word" stays true. The marker's `working`
alone counts for nothing, and the run's `working` state is not read at all: the fact needs the marker line, its age under
the ceiling and a busy live word together, which is evidence of a turn in progress, not a run-state word. A `working`
marker under an idle live word reads still (C29).

**The marker decides first, then the ceiling, then the live word.** The turn fact reads in this order:

- a marker view that is not `working` (`done`, `failed`, `clear`) gives no turn in progress, whatever the live word
  says. So a dead worker whose registry row stays (lifecycle `orphan`, no pane pid), with a `done` marker and stale
  facts, reads still (C29a). A worker whose registry row is gone is another case: no marker reads, `absent` after a
  purge (which deletes the marker) or `foreign` if the marker outlives the row, so the fact is unmeasured either way;
- a `working` view whose `turnAt` is past the ceiling gives no turn in progress, whatever the live word says: by this
  lane's own rule a turn older than 2 hours is not in progress. So a worker that crashed mid-turn (its Stop hook never
  ran, so its marker still reads `working`, its `turnAt` past the ceiling, its live read `no-pane`) reads still, not
  unmeasured (C29b);
- a `working` view under the ceiling whose live word reads but is not busy gives no turn in progress: `idle`, `shell`,
  and the `ok` word `waiting` (a turn blocked on a dialog). Any other word that `turnWordOf` maps to `unknown` is held
  as doubt, as `sessionReading.ts` holds it: unmeasured;
- a `working` view under the ceiling whose live word reads busy is a turn in progress;
- the fact is unmeasured only when the marker does not read, when a `working` view under the ceiling has a live word
  that does not read (`live.ok` false, as `{ ok: false, reason: 'no-pane' }`), when that word is an `unknown` other
  than `waiting`, or when a
  `working` view carries no `turnAt` (an older hook's line, which cannot age the turn).

One L1 function decides this, `unattended.ts#turnFactOf(view, turnAt, live, now)`, which answers
`{ fact, longTurn }`. It alone holds the ceiling and the order. It reads the raw live word, not only `turnWordOf`'s
mapping, because `waiting` maps to `unknown` there and the third bullet tells the two apart. `longTurn` is set for a
`working` view past the ceiling under a busy live word, the turn §3.5's known limit counts. The lane (L4) calls it for
each run and decides nothing; it carries `longTurn` to the decider on the run's facts, so the readiness reading can
report it (C28).

**The ceiling.** No constant of the stall watch bounds a working turn's age. `stall.ts#FROZEN_NO_EVENT_MS` (60 minutes)
bounds the time since the turn's newest non-plumbing hook event (`stallFrozenSince`), not the turn's age, and the marker
reader has no freshness window (`turnmark.ts`: "a days-old `done` is still true"). Two constants outside the stall
watch were considered and not reused: `shared/overlord-readiness.ts#READINESS_LONG_TURN_MS` (10 minutes, on the same
`turnAt` clock, far too short: an ordinary suite outlasts it) and `shared/api.ts#TURN_STALL_MS` (90 minutes, a wedge
qualifier over the live word's age, a different clock with a different meaning). So the lane adds one constant,
`UNATTENDED_TURN_CEILING_MS`, 2 hours (Table 11). Its basis is `TURN_STALL_MS`'s own measured turn distribution (28,519
turns): p97 about 85 minutes, p97.5 about 102 minutes, p99 about 271 minutes. So 1 to 2.5 percent of turns pass two
hours, and the ceiling sits past the ordinary long subagent fan-out. Past it, the fact lapses and the run reads still, so the programme's
other facts decide. A frozen worker is the stall watch's own: its frozen arm notices a turn with no hook event for 60
minutes, and this lane never judges a frozen turn. Like every moving sighting, a turn in progress suspends an episode
and never ends or resets it (C27, C28).

**The reading.** A run is `moving` when any of its facts is fresh; `still` when every fact is measured and none is; and
`unmeasured` otherwise. The turn fact is measured and fresh by the marker-first rule above. So an in-place run that is not at `merging` or `closing` reads unmeasured
while it is open, and so does its programme (§3.9): its coordinator works it, and nothing the server keeps measures
that work. The programme's `unmeasured` count and its reason `in-place-run` (§6.4) show how often that hides a step.

**Keyed by run.** The judged inputs are keyed by run id (§6.1). A worker with two runs gives both its one marker and
its one tip row, and each its own dispatch time. The marker cannot tell which run a turn served, so a worker producing
for one run holds every programme it serves: the safe direction, a delay and never a rung.

The same rule applies to a review run (its reviewer's facts), and to a work run at `awaiting-review` through its open
review run.

What never makes a run moving, though the produced clock counts some of it for a different job:

- **a re-advance** (`stallReactivatedAt`), a coordinator act;
- **the r1 floor** (`producedLastCheckAt`, the newest quiet check the watch did), which the produced clock itself calls
  no production;
- **any mail as such**, the worker's ordinary replies included.

So the lane does not call `producedStart`, which mixes those terms in. It reads the facts above from the judged inputs
and the tip row. The produced clock keeps its own meaning, and this lane adds no term to it.

**The known limit: a spurious sighting.** Three paths can still make a parked run read moving for one 30-minute window:

- **the tip row's first consult.** `noteRunTip` writes `now` on its first sighting of a run, or of a changed tip, and
  the produced lane calls it only when it consults the clock. A coordinator mail without `wait:` hands the ball back to
  a parked worker, and the next consulted pass stamps the row at sweep time;
- **a reply that sets `producedAt`.** The hook sets it on a done turn that made one non-plumbing tool call, on a done
  turn whose tool count was not measured, and once on the first prompt after an interrupted turn (D-9385). A parked
  worker that answers a probe with one `git status`, or after an interrupt, reads moving;
- **a `failed` turn.** The hook sets `producedAt` on every `failed` line too (an API or provider error), so a parked
  worker whose probe-answering turn fails reads moving.

A dispatch is not a fourth path. A run is dispatched once: only a `planned` run has a `dispatched` edge, so a parked
`working` run cannot be dispatched again (the route refuses it `bad-transition`). A new wave's `planned` run dispatched
into the same worker is a real dispatch of that new run, read by its own dispatch time.

None ends the episode or moves its `startedAt`. Each sighting delays the next rung by at most 30 minutes, and a turn in
progress delays it for as long as the turn, under 2 hours (its `done` line can then add one 30-minute `producedAt`
window). A coordinator that re-probes a parked worker inside every moving window can delay the rungs without bound,
but such a coordinator is turning, not idle, and r1 needs it idle anyway. Cases C20 and C21 pin the paths.

**The known limit: a false positive past the ceiling.** A healthy worker inside one turn longer than 2 hours that keeps
firing hook events falls between the two owners: the stall watch's frozen arm needs 60 minutes with no event, and the
turn fact lapses at 2 hours. Its run then reads still, so another step's episode reaches r1, and r2 an hour later,
while the worker works. By `TURN_STALL_MS`'s measured distribution, 1 to 2.5 percent of turns run that long
(subagent-driven work is that tail). The shadow record counts it: each episode row adds one to `rungsInLongTurn` for
every rung done while a run of the programme had a turn past the ceiling (its marker view `working`, its live word
busy), so the first live decision sees the rate (Table 9). It counts every past-ceiling turn under a busy word, a
frozen one included, so it is an upper bound on the false positive, not only the turns that still fire events. Case
C28 measures it.

A `planned` run is not moving. A `working` run whose worker has not produced for 30 minutes and is not inside a turn
under the ceiling is not moving either.

A `dispatched` or `working` run with no judged input this pass makes the programme unmeasured (§3.9). That covers a
candidate list that cannot be read (the count-only pass, §6.1), a run whose mail cannot be read, a refused id, a marker
that cannot be read, and an in-place run as above.

### 3.6 Authorised

The coordinator decides by default (clause 21), so a ready step inside the declared plan is authorised to dispatch
unless the dispatch itself would be refused.

| Condition | Owner | Reading |
|---|---|---|
| the programme's stored state is `active`, it is not a placeholder, and it has a bound coordinator | programme lifecycle: `programs.state`, `programs.placeholder` and `programs.coordinator`, listed by a new reader beside `programmeRowOf` in `programmeLifecycleStore.ts` | a read that throws: unmeasured |
| the fleet cap has a free slot | dispatch's own cap reading, `dispatch.ts#capsMeasured` (the configured cap, the operator's override and the adaptive cap through `capNow`, the count through `capsCountedRuns`, armed while `cap-counts-working` is Live), decided by `dispatchDecide.ts#capRefusalOf` | full: suspension `cap-full` (§4.1), with a freed slot's admission a counted known limit (below); a read that throws: unmeasured |

The subject reader reads the stored `programs.state`, never `lifecycleOf`. `lifecycleOf` answers `active` only for a
programme with an open run that was ever dispatched, so it would drop the programme with no open run that D5 covers.

**The subjects of a pass** are the union of two lists:

- the programmes the lister answers: stored `active`, not a placeholder, with a bound coordinator;
- every programme that holds an open episode (`openUnattendedPrograms`, §6.4), whatever its state now.

The second list is what makes Table 3's state rows reachable. A programme that left `active`, or lost its coordinator
in a hand-over gap, is judged once more, and its open episodes end by the rule of Table 3 or Table 5. They are never
left open to resume later with the paused time in their age. Once no episode is open and the programme is not `active`
with a coordinator, it is no subject.

The cap is read through `capsMeasured`, the reading dispatch itself refuses on, armed as dispatch's re-read is armed
while the `cap-counts-working` row is Live, and decided by `capRefusalOf`, the decider dispatch itself asks. So
`cap-full` agrees with dispatch under an override or the adaptive cap (D-8792, D-8920). The armed read does not change
the `full` answer. Asked with a freed slot read as not admitted, `capRefusalOf` refuses exactly when the running count
meets the cap, armed or not: a `waiting` or `gone` worker that leaves the armed count turns the refusal into a freed
slot, not into room. What the armed read measures is that freed slot, the `freedSlot` flag below. So the wiring takes
it only when the unarmed count reads full, and all it buys is the `capFullFreedSlot` count. No second cap decider is
built; the lane receives only the answer (§6.1).

**The known limit: a freed slot.** With the row Live, dispatch can also admit through a freed slot
(`freedSlotPending`, then the freed-slot window's `admitFreedSlot`) while the count reads full. The lane never calls
`admitFreedSlot`, which records into the window, and it takes no read of the window either: for that moment the lane
reads `full`, a blocking suspension with no rung, while a dispatch might have gone. It fails in the safe direction (a
delay, never a rung), and the shadow record counts it: the `full` fact carries `freedSlot`, the pure
`dispatchDecide.ts#freedSlotPending` of the armed reading, and the programme row adds one to `capFullFreedSlot` on each
pass that suspended an episode `cap-full` with a freed slot pending (Table 9b), so the first live decision sees the
rate. The count is an upper bound: it counts a pending freed slot whether or not the window (`WAKE_BURST` per
`WAKE_WINDOW_MS`) would have admitted it. With the row not Live, the unarmed reading gives no freed slot, and the lane
and dispatch answer the same.

### 3.7 Programme-wide holds, suspensions and scoped facts

Only a fact that stops every dispatch of the programme is a programme-wide hold, and of the facts here only a hold ends
an episode (§4.1 lists every other end). A declared stop that the coordinator can renew (a block), and a moving run,
suspend instead, so neither a call record nor a parked run's own turn can reset the age. Every scoped fact leaves other
steps alone. This follows clause 21: "A parked thread never parks the programme".

| Fact | Owner | Scope | Effect |
|---|---|---|---|
| `$REG/coordinator-paused` | coordination pause | fleet | hold (`held:paused`) |
| programme state `paused`, `done`, `abandoned` | `programs.state` | programme | hold (`held:programme-paused`, `held:programme-done`, `held:programme-abandoned`); `unknown` is unmeasured |
| no bound coordinator (a hand-over gap) | `programs.coordinator` | programme | ends an open episode `coordinator-changed` (Table 5); opens none |
| plan ended (`planEnd`) | plan store | programme | hold (`held:plan-ended`) |
| a moving run (§3.5) | the judged inputs, the tip row | programme | suspension `moving` (§4.1): no new episode, an open one keeps its age |
| `stall-watch-disabled` | stall settings | fleet | the lane does not run |
| a live block with no run on this programme | call record: a new reader `liveProgrammeBlocksOf(program)` beside `coordCallsStore.ts#liveBlocksOf` | programme | suspension `block` (§4.1) |
| `mail-disabled` | registry file | fleet | r1 and r2 mail hold while the row is Live (§6.3); records go on |
| a live block naming a run | call record | that run | none |
| a `wait:` mail | mail | that run | none |
| an operator item, blocking or not | ledgers | its run, checkpoint or thread | none on r1 and r2 (D1); holds r3 (§3.8) |
| an open programme edge | programme facts | forecast | none (D7); a `needs-decision` edge holds r3 |
| a pending coordinator timer | continuity timers | the coordinator | none (A6 follow-up R8 stays open) |

*Table 3. Holds end an episode, suspensions keep it (§4.1), and the last five rows leave other steps alone. The state
rows are reached because a programme with an open episode stays a subject (§3.6).*

The programme block is read by `program`, so a hand-over does not hide the old coordinator's block.
`coordinator_calls.program` is NOT NULL and the call door always stores the programme, so every block names one: there
is no block with neither run nor programme to read.

### 3.8 What the operator owes: the r3 hold

The coordinator rungs (r1, r2) respect scope. The operator rung (r3) respects something else: it never tells the
operator about a step while the operator owes that programme an answer, because the answer may be what the step waits
for.

r3 holds while the programme has any of these open:

- an operator item or an ask;
- an unratified goals version;
- a pending spec modification or end proposal;
- a `needs-decision` edge.

The step stays on the record, and the operator sees the owed item on Waiting on you instead.

### 3.9 Unmeasured inputs

Any of these makes the reading for that programme (or that ticket) unmeasured. Unmeasured opens no episode, ends none,
sends nothing, and is counted on the programme's record (§6.4) so a broken reader is visible.

- the plan, its phases or the work map's inputs cannot be read;
- a run the work map needs cannot be read, or a ticket reads `state-unknown`;
- the current phase holds a `done-unverified` ticket whose reason is a failed read (`the evidence was not read`, or an
  unreadable landing line). The phase's finish is then unknown, not "unfinished";
- the programme state reads `unknown`, or the programme row, the call record, the pause marker, the caps or the tip row
  cannot be read;
- a `dispatched` or `working` run of the programme has no judged input this pass (§3.5);
- a run reads unmeasured by Table 2: an in-place run not at `merging` or `closing` (reason `in-place-run`), or a fact
  whose read failed (no new cause word). For the turn fact that is a marker that does not read, a `working` marker
  view with no `turnAt`, or a `working` view under the ceiling whose live word does not read or is an `unknown` other
  than `waiting`. A marker view that is not `working`, and a `working` view past the ceiling, measure the fact as no
  turn whatever the live word says (§3.5).

Coordinator-side doubt is not an input to readiness. That covers an absent coordinator (no `sessions` entry, no live
pane) and an unmeasured live word: suspension `coordinator-unmeasured`, a deferring one. A pending dialog and the
coordinator's own account limit have their own coordinator-side suspensions (`dialog`, `limit`, Table 5a). Each only
suspends acting (§4.1), and none changes a count.

### 3.10 Cases argued and their answers

| Case | Answer |
|---|---|
| a failed run's declared ticket | not ready; class `failed-retry`, counted (§3.1, D13) |
| a failed run's automatic ticket | not a candidate (`isAutoTicketKey`) |
| a coordinator doing a ticket itself, with no run | stays measured. While the coordinator is at work it reads busy, a deferring suspension (§4.1). Once it is idle, nothing recorded holds the step, so the nudge is right: a coordinator that implements has become a worker with no run. The answer is to open a run for the ticket, or carry it |
| an undeclared dependency the coordinator knows of | not inferred; the declared sequence is the only reading, and the shadow record measures the noise (the turn-close check's answer is a carry, or Q2's block) |
| a `planned` run holding the ticket | `queued`, never a candidate (Later) |
| a ticket in a later phase whose run is held | sequenced |
| a coordinator probing its parked worker | never progress (Table 5). A reply made of plumbing alone is never moving; one with a tool call, or after an interrupt, can read moving for 30 minutes, which suspends and never resets (§3.5's known limit) |
| a worker inside one long turn (a long suite, subagent-driven work) | moving while the turn is in progress under the 2-hour ceiling, with a busy live word (§3.5); it suspends and never resets. Past the ceiling the run reads still, a false positive when the turn still fires events, and a frozen turn is the stall watch's frozen arm's. The record counts both in `rungsInLongTurn`, an upper bound |
| a dead worker whose marker reads `done` and whose registry row stays (lifecycle `orphan`) | the marker decides first: no turn in progress, so its stale facts make the run still (§3.5, C29a). With the registry row gone no marker reads (`absent` after a purge, `foreign` if the marker outlives the row), so the run reads unmeasured either way |
| a worker that crashed mid-turn: marker `working`, `turnAt` past the ceiling, no pane | the ceiling decides before the live word: no turn in progress, so the run reads still, not unmeasured (§3.5, C29b) |
| an in-place run | its programme reads unmeasured while the run is open and not at `merging` or `closing`, counted as `in-place-run` (§3.5) |
| a worker holding runs of two programmes | each run reads its own dispatch time; the shared marker holds both programmes while the worker produces (§3.5) |
| the coordinator takes a ticket out of the current phase, or into a later one without a carry | its open episode ends `not-ready:<class>` (§4.1) |
| a programme paused, ended or left without a coordinator while an episode is open | judged once more as a subject; the episode ends `held:…` or `coordinator-changed` (§3.6) |

*Table 4. The edge cases the review raised, each with the rule that answers it.*

## 4. The age that housekeeping cannot reset

This section defines the clock. Its rule: **the age belongs to the step, not to the coordinator**. Nothing the
coordinator does that leaves the step as it was can move it.

### 4.1 The episode

An episode opens the first time the lane observes a step ready while the programme is not held. Its start is stored
when it opens (§6.4), so a server restart does not move it. This is the stuck verdict's rule A63: ages come from stored
times. An episode ends on exactly these, each with its end word (§6.4):

- **progress** on the step (§4.2): `progress:<what>`;
- **a programme-wide hold** (§3.7): `held:<word>`;
- **the coordinator changed**, a new session id or none (Table 5's row; a hand-over gap included): `coordinator-changed`;
- **not ready on a measured reading**: the pass read the programme's tickets (readiness `read`), and the episode's
  ticket is not among the ready steps for a reason that is not progress. For example, the coordinator took it out of
  the current phase (`plan phase-ref` remove), or moved it to a later phase without a carry. The end word is
  `not-ready:<class>`, with the class Figure 1 gave the ticket: `sequenced`, `unsequenced`, `failed-retry`, `deferred`,
  or `not-candidate` for a ticket no longer `not-started` or no longer eligible by §3.1. An unmeasured reading ends
  nothing;
- **a gap past the ceiling**: a pass that finds the programme's `lastJudgedAt` more than 24 hours old ends every open
  episode `gap`, before it judges. After days unobserved, a step that was run and abandoned meanwhile must not resume
  its old age; if it is still ready, a new episode opens with a fresh `startedAt`.

Suspensions stop the lane acting without ending the episode. There are two kinds:

| Kind | Step side (`StepSuspension`) | Coordinator side (`CoordSuspension`) | After it clears |
|---|---|---|---|
| deferring | `moving` (a run of the programme is moving, §3.5) | `busy` (the coordinator's live word is not `idle` under the keystroke reading), `dialog`, `queued-mail`, `coordinator-unmeasured` (no judged input for the coordinator, or its live word unmeasured, §3.9) | the next idle pass may act at once: a busy housekeeping turn, or a parked run's own turn, must never buy time |
| blocking | `cap-full` (the fleet cap), `block` (a programme block) | `limit` (the coordinator's own account limit), `renewing` (a renewal in progress) | a 10-minute grace before a rung, so a coordinator gets one chance to act after the obstacle goes. The grace counts from the episode's stored `lastBlockedAt` (§6.4), which every pass writes for each episode a blocking suspension still suspends, so a restart keeps it. `cap-full` can hold while a freed slot would admit a dispatch: §3.6's known limit, counted in `capFullFreedSlot` |

*Table 5a. The nine suspensions, by kind and by side. None moves `startedAt`, and each adds its time to
`suspendedMs`; any one of them stops the lane acting. The episode stores its step-side word only (Table 9):
`stepWord`, the first step-side word that holds, in the order `moving`, `cap-full`, `block`. Each pass reads the
coordinator-side word live, the first that holds in the order `busy`, `dialog`, `queued-mail`,
`coordinator-unmeasured`, `limit`, `renewing`, and stores none. Only the step-side word decides whether the step stands
ready (§3, `standsReady`), so no coordinator-side word can mask a step-side one, or hide a ready step from a count.
`limit` sits on the coordinator side because its one source is the coordinator's own account (revision 2's review
round 4).*

**The suspension ceiling.** Time an episode spends suspended by a programme `block` is also added to its
`blockSuspendedMs` (§6.4). A block lapses a day after it is recorded (`coordCalls.ts#BLOCK_CONDITION_TTL_MS`), but
recording a new one renews it. So once an episode's block-suspended time passes **24 hours**, the block no longer
suspends that episode: it reaches its next rung as if unsuspended, and the rung records `viaCeiling`. As with every
rung, it is recorded in shadow and acted on only while the row is Live. No other suspension counts toward the ceiling:
each clears by itself (a cap, a limit, a renewal), is the coordinator at work, or is a run that really moves, which
should hold every rung for as long as it moves.

**Renewal in progress.** It is read from the continuity generation machine before the binding, and stays a suspension
until the new generation's first turn ends.

**The gap rule.** After an unobserved gap, the lane does no rung until it has judged one full pass. The gap is
measured by the lane's own stamp, the programme row's `lastJudgedAt` (§6.4). It is written by the lane alone, at the
end of each pass that judged the programme. A gap is more than `STALL_CLOCK_GAP_MS` since that stamp, or no stamp at
all (a programme's first pass). Because the stamp is stored, a restart is measured by it too: one that leaves the
programme unjudged for more than `STALL_CLOCK_GAP_MS` makes the first pass after it a gap pass (C9's restart variants). A gap of up to 24 hours keeps
every stored `startedAt` and only delays rungs. A longer one ends the open episodes `gap`, as above.

```mermaid
stateDiagram-v2
  [*] --> Open: step ready, nothing moving, not held
  Open --> Open: housekeeping (mail, acks, renewal, notes, timers, other runs' events)
  Open --> Deferred: coordinator busy or unmeasured, dialog, queued mail, a moving run
  Deferred --> Open: cleared (act at once)
  Open --> Blocked: cap-full, limit, renewing, block
  Blocked --> Open: cleared (10-minute grace)
  Blocked --> Open: block time past 24 h (ceiling)
  Open --> Ended: progress, a hold, coordinator changed, not ready, gap past 24 h
  Deferred --> Ended: progress, a hold, coordinator changed, not ready, gap past 24 h
  Blocked --> Ended: progress, a hold, coordinator changed, not ready, gap past 24 h
  Ended --> [*]
```
*Figure 2. An episode's life. It ends on progress, a programme-wide hold, a changed coordinator, a measured not-ready
reading or a gap past 24 hours. A suspension, a moving run included, pauses the lane but keeps the age running, and a
block stops suspending after 24 hours.*

### 4.2 What counts as progress, and what never does

| Counts as progress (ends the episode) | Never counts |
|---|---|
| a run opens holding the ticket (status leaves `not-started`) | any mail to or from the coordinator, acks included |
| the ticket is dropped or done | the renewal handover ask, the handover note, probes, the card |
| the ticket is carried out of the current phase | thread notes, work-state updates, call records of kind `routine` or `big` |
| the ticket's epic is dropped, or the plan ends | timers set or fired |
| | `wait:` mail, blocks naming a run, items raised on another thread |
| the bound coordinator's session id changes (a fresh coordinator gets a fresh window) | a rebind of the same session to a new conversation (D-9495), so renewal and `/clear` change nothing |
| a programme-wide hold appears (§3.7) | events on the parked run or any other run: a stall check, a re-advance, a worker's reply |
| | a run reading moving, a spurious sighting included (it suspends, §3.5 and §4.1): 30 minutes of delay per sighting, and a turn in progress for as long as the turn, under 2 hours; never a new `startedAt` |
| | a `plan put` that leaves this ticket's status and phase unchanged |
| | remaining-work statements and programme edges |
| | the coordinator's own turns, compactions and resumes |
| | programme blocks (they suspend, §4.1) |

*Table 5. Progress, and what never counts. A live block naming the ticket (once Q2 lands) is not progress: it ends the
episode `not-ready:deferred` (§4.1). With §4.1's two further ends (a not-ready reading, a gap past 24 hours) the
columns are exhaustive for the lane: an event in neither is treated as "never counts" until a spec
change adds it. The known limit: a coordinator that re-probes a parked worker inside every moving window delays rungs
without bound, but it is turning, not idle (§3.5).*

## 5. Layer 1: the turn-close check

This section puts the check into the coordinator's own procedure. It is skill text, carried through the references
and every resume path, and it keeps every existing gate: the cap, the pause, review, landing and every SAFETY rule.

### 5.1 Where it sits in a turn

```mermaid
flowchart LR
  W["Wake: mail, first prompt,<br/>post-probe wake, compaction"] --> M["Ordinary handling:<br/>mail, acks, asks, the probe"]
  M --> S{"The operator's stop?"}
  S -- "yes" --> E["End the turn,<br/>naming the next wake"]
  S -- "no" --> C["Turn-close check (§5.2)"]
  C --> O{"Every ready step<br/>moved or explained?"}
  O -- "no" --> C
  O -- "yes" --> H{"A handover ask<br/>is waiting?"}
  H -- "yes" --> N["Write the handover note,<br/>its resume field naming<br/>the next act (§10.2)"]
  H -- "no" --> E
  N --> E
```
*Figure 3. The check runs after ordinary handling and before every turn end, a soft renewal's handover included: the
handover note is written after the check, so its `resume` field names what is left. Only the operator's stop skips it.
A compaction continues in the same turn and is not a turn end. A hard renewal asks for no note and cuts the turn at its
end; its successor's first prompt and the server's post-probe wake (§10.4) make the next generation run the check, so
the "check owed by the next generation" exit of revision 1 is gone.*

**Why the old exit was the failure.** Revision 1 let an urgent checkpoint (a renewal handover, a context-limit
compaction, an operator's stop) end the turn early, with the check owed by the next generation. That is the failure of
§1.3: nothing on `main` makes the next generation act, so the owed check waits for the next mail. Revision 2 keeps the
operator's stop as the one early end. A soft renewal's ask is answered after the check. A compaction is not a turn end.
For a hard renewal the server guarantees the successor acts (§10.3, §10.4).

### 5.2 The check

For each programme this session coordinates:

1. Read the measured state, not memory: `runs list`, `plan show <slug>` (its work map and phases), the open items,
   this session's live blocks and held mail. Clause 23 already asks for this after a compaction or renewal.
2. Name each open thread as one of:
   - **moving**: §3.5;
   - **parked**: an owner that waits on something named;
   - **ready**: a step §3 would read as ready.
3. For each ready step, do exactly one:
   - **advance it**: open its run with its ticket and dispatch, under the cap and every gate (clause 21 decides by
     default);
   - **sequence it**: if it really depends on something, carry it to a later phase, or (after Q2) record a block that
     names the ticket and its wake;
   - **hand it over**: if only the operator can unblock it, raise the item (clause 20), naming the step.
4. For each parked `working` run, make sure its `wait:` mail stands (clause 16) and record its wake as a block on that
   run.
5. Leave the evidence below, then end the turn.

| Outcome | Evidence it leaves | Who can read it |
|---|---|---|
| advanced | a run holding the ticket, dispatched | the server (work map, runs) |
| moving | a moving run (§3.5) | the server |
| sequenced | a recorded carry, or a block naming the ticket with its wake | the server (plan, call record) |
| handed over | an operator item naming the step | the server (ledgers) |
| parked | a `wait:` mail and a block on the run with its wake; a thread note per run | the server and the next generation |
| nothing left | the turn's text says so; work state reads `waiting` with the wake | the operator and the next generation |

*Table 6. Every outcome leaves something the server or the next generation can read. Prose in the turn alone is never
the evidence, except for "nothing left".*

### 5.3 Where the text lives, and the departure from "in the shared contract"

The brief asked for layer 1 "in the shared coordinator contract". Revision 1 put it beside the contract, in the
references and resume surfaces. Revision 2 re-argues Q3 against the budget figures and recommends **the procedure in the
references, as before, and two sentences of the contract reworded in the same number of bytes**, so that the contract
stops saying a dispatch ends the turn and no ratchet, cap or budget moves.

**What the contract says today.** Clause 7: "This session does not poll in a loop. After a dispatch it ends its turn;
mail wakes it." Clause 19: "… it dispatches, ends its turn, and wakes on mail." Both read as "a dispatch is a turn end".
Clause 21's last sentence says the opposite: the session "ends its turn only when none is left or its children hold the
work". A coordinator that has just dispatched one wave reads two clauses telling it to stop and one telling it to go on.

**Why the references alone are not enough.** A compaction re-attaches only the start of a loaded skill: the
contract, within its restore budget (the skill's own header says so, and `skill-size-ratchet.test.ts` holds the
contract inside that budget). The references are not re-attached. §9 makes compaction the coordinator's ordinary path,
so the turn-close obligation must sit in the part a compaction keeps. Clause 21's last sentence already states it. What
the contract lacks is consistency: clauses 7 and 19 must not contradict it.

| Option | Contract bytes | Ratchet | Keeps after a compaction | Against it |
|---|---|---|---|---|
| A. references only (revision 1) | 0 | unchanged | clause 21 only, contradicted by 7 and 19 | the contradiction stays in the part that survives |
| B. clauses 7 and 19 reworded with growth | +47 (clause 7 +30, clause 19 +17) | `CONTRACT_BUDGET_BYTES` raised by 42, from 16,950 to 16,992; SKILL.md's file cap by 47; and a hand-kept `REWORDED_CLAUSES` list added to `clauseAllowance`, which widens R4 and R5 as well as R6 | 21, and 7 and 19 agreeing with it | a second way to grow a file at its cap, which never empties (below), and the operator's leave for the raise |
| C. clauses 7 and 19 reworded byte for byte neutral, the procedure in references (recommended) | 0 (clause 7 +0, clause 19 +0, measured) | unchanged: no cap, budget or rule moves | 21, and 7 and 19 agreeing with it | two pinned sentences change (Table 7), and the shorter wording carries less: "every ready step" rather than "moved or explained" |
| D. a new clause 26 with the check in brief | about +200 | raised by its bytes, plus the count word | the check in brief | the most bytes; it repeats clause 21 |

*Table 6b. Q3's options, measured against the ratchet on `main` (911164e871). The contract ends at byte offset 16,945
of its 16,950 budget, so 5 bytes are left. The ratchet measures `text.slice(0, next + 1)`, one byte past the 16,944
its own comment states. A raise is the operator's decision each time, as both earlier raises were.*

**Why C beats B.** The ratchet's carried constraint is that a file at its cap takes a replaced line, never an added
one, and a cap rises only by the bytes of an appended clause. `SKILL.md` is at its cap (25,825 bytes,
`skill-size-caps.json`). B breaks that constraint twice:

- **A second growth path.** `clauseAllowance` counts only clause lines numbered past `main`'s highest, so a reworded
  clause earns nothing, and R4 and R5 fail however the caps file and the budget are edited. B would add a list of
  allowed rewrites that `clauseAllowance` adds, and that widens R4 and R5, not only R6.
- **A list that never empties.** Once B merges, the merge base already holds the new text, so the measured growth is
  0 and the +30 and +17 entries red every later pull request. Matching them instead keeps the 47-byte allowance for
  good.

C says the same thing in the same bytes and touches no ratchet. B stays only as the fallback if C's wording is refused.
If B is chosen, its figures are a raise of 42, to 16,992 (16,945 + 47), not the 41 revision 2 first wrote. It also
needs a rule that empties `REWORDED_CLAUSES` in the pull request after the one that lands it, and the operator's ruling
on widening R4 and R5.

**C's wording, measured against `main` in UTF-8 bytes:**

- **Clause 7:** "This session does not poll in a loop. After a dispatch it ends its turn; mail wakes it." (87 bytes)
  becomes "This session never polls. It ends a turn once no ready step waits on it; mail wakes it." (87 bytes). The
  line, number and newline included, stays 91 bytes. "Waits on it" is chosen over round 1's "is left": a step the
  coordinator has handed to the operator by an item, or whose run its children hold, stays ready for R2 (§13) but no
  longer waits on the coordinator, so the contract read alone after a compaction still lets that turn end.
- **Clause 19**, its sentence part "it dispatches, ends its turn, and wakes on mail" (47 bytes) becomes "it dispatches
  each ready step and wakes on mail" (47 bytes). The full sentence reads "This session never holds its turn open on
  anything that waits for its own children: it dispatches each ready step and wakes on mail." Its turn still ends,
  because it never holds its turn open. The rest of clause 19 is unchanged.
- **The arithmetic.** +0 and +0, so SKILL.md stays 25,825 bytes and the contract still ends at 16,945. R2, R4, R5 and
  R6 all stay green with no edit to `skill-size-ratchet.test.ts` or `skill-size-caps.json`.

**The pins C moves.** Clause 7's literal and clause 19's literal in `coordinator-skill.test.ts`'s `CONTRACT` list
(`coordinator-skill.test.ts#CONTRACT`), and its third clause-19 pin,
`expect(CLAUSE_19).toContain('never holds its turn open on anything that waits for its own children: it dispatches,
ends its turn, and wakes on mail')`, which reads the new part. One reference sentence follows them:
`references/routing-matrix.md`'s coordinator row says "the coordinator dispatches, ends its turn and wakes on mail",
and becomes "the coordinator dispatches each ready step and wakes on mail", so no reference keeps the contradiction.
That row has a second home. `routing-references.test.ts` ("every row is spec §3's row byte for byte — one table, two
homes") requires every matrix row whole inside `docs/superpowers/specs/2026-09-14-effort-model-routing-design.md`, and
that spec's coordinator row (line 104 at `main` 911164e871) is byte for byte the matrix's line 37 (measured: `diff`
empty). So U2 makes the same edit in that spec's row, in the same commit, and the two stay identical;
`routing-references.test.ts` is among the guards that stay green with no edit of its own. No test quotes the sentence
itself (measured). A historical plan's quotation of clause 19 (`plans/2026-11-10-linear-hierarchy/w6-skills.md`) is a
snapshot and does not change. No other sentence changes.

**D-8807.** It is a time-bound deferral, not a standing ban. It recorded that wave A5 landed clause 21 without the
rewrites of clauses 4, 11, 19 and 20, because the files that pin the contract were held by another programme's frozen
run, which took additive packets only. That holder no longer binds this design, and clause 19 is one of the four. So
option C also lands one of D-8807's deferred rewrites, in the narrow part this design needs. Clauses 4, 11 and 20 stay
deferred.

With option C the layer adds new reference text and rewrites the two contract sentences above, and the pins named
above move with them. Two surfaces outside the skill also change text that a pin holds whole, and the table names their
pins: the coordinator's compact text, whose projection moves, and the renewal first prompt, which gains a row of its
own (§10.3). The revive
kickoff (`programResumeKickoff`) is **not** changed: it is pinned byte for byte by `resume-reclaim-l0.test.ts` and
`coord-kickoff.test.ts`, and `references/resume.md` §4 calls its last two sentences "the load-bearing half", which an
appended sentence would misplace. A revived coordinator is told to load its skill, and the post-probe wake (§10.4)
reaches it too.

| Place | Change | Pins that move |
|---|---|---|
| `references/turn-close.md` | new file: §5.1 and §5.2 in full, and how to answer an `unattended:` mail | new; the reference census suites read every reference, so it must pass their scans |
| `references/decision-procedure.md` | a new closing section pointing at it from "End the turn only when …" | none (sentences are pinned; appending is free) |
| `references/wave-steps.md` | a new section after "Keeping your own work state", which stays verbatim (D-9432) | none |
| `references/resume.md` | a new §8, "The check a resumed coordinator owes" | none |
| `SKILL.md` clauses 7 and 19 (option C) | the two sentences of Table 6b's option C, byte for byte neutral | moved: `coordinator-skill.test.ts`'s two clause literals (`CONTRACT`, clauses 7 and 19) and its third clause-19 pin (the `toContain` on "never holds its turn open …"); nothing raised: the size ratchet, its caps file and its budget stay as on `main` |
| `references/routing-matrix.md` and its second home, the coordinator row of `specs/2026-09-14-effort-model-routing-design.md` | the coordinator row's "the coordinator dispatches, ends its turn and wakes on mail" becomes "the coordinator dispatches each ready step and wakes on mail", in both files in one commit, so they stay byte for byte identical | none moved; `routing-references.test.ts` (one table, two homes) stays green only because both homes change together |
| `references/turn-close.md`'s entry in the installer | `ccd/install-coordinator-skill.sh`'s hand-kept `REQUIRED_REFS` gains `turn-close.md` | moved: `wrapper-roster-fixture.test.ts`'s I8 case reads that list against `references/` in both directions, so the new file reds it until the entry lands |
| renewal first prompt (§10.3) | see below | moved: `single-definition/injected-prompts.test.ts`, `injected-prompts-characterization.test.ts`, `continuity-ccd-session-host.test.ts`, `continuity-renewal-acts.test.ts` (its coordinator assertions read the new key), `sim/firstPromptSets.ts` (its expected key by role), `sim/vocabularySets.ts` (its key list), the hand-written `INJECTED_PROMPT_KEYS` tuple in `shared/injected-prompts.d.mts` (without the new key there, `RenewalPrompt`'s `Extract` is `never`), and `lane-draft-never-blocks.test.ts` (its `CALL_SITES`, 8 to 9, for the new `sendPrompt` row in `renewalWiring.ts`) |
| coordinator compact text (`shared/fleetRoles.ts`, `compactText('coordinator', …)`) | written for the summariser, as a thing to keep: "…, the act you were about to take and every ready step, and take that act next", inside the 600-character cap (496 today, 573 with it) with no quote character (§11.4) | moved: the projection `ccd/lib/launch-profiles.json` and `launch-profiles-file.test.ts` |

*Table 7. Layer 1's text. The references are additive but for the routing matrix's one sentence, changed in both its
homes; option C moves three clause pins and the installer's reference list, and raises nothing; the two code surfaces move the pins named. Q3 asks the operator to choose among Table
6b's options.*

**The renewal first prompt.** It is typed in `server/src/continuity/renewalWiring.ts`: its `send` types
`renewal-first-prompt` for every key except `overlord-first-prompt`. `RenewalPrompt` in
`server/src/continuity/sessionHost.ts` is an `Extract` of exactly those two keys. So the change is four parts:

- a new `exact` row, `coordinator-renewal-first-prompt`, in `shared/injected-prompts.mjs`, and its key in the
  `INJECTED_PROMPT_KEYS` tuple of `shared/injected-prompts.d.mts`;
- `RenewalPrompt` widened to the new key;
- `send` typing the new row's text for it;
- the coordinator's entry in `FIRST_PROMPT_OF_ROLE` pointing at it.

The shared `renewal-first-prompt` row, used by six other roles, does not change. Changing the table alone would change
nothing typed, so the test drives the send and reads the typed text, never the table. §10.3 gives the new row's text:
card, probes, then the card's next steps in the same turn, with the turn-close check before the turn ends.
`FIRST_PROMPT_OF_ROLE` lives in `renewalFeed.ts`, which waits for #4799 (§10.6). The `renudge-card` act reads the same
map today (`renewalActs.ts`, one case for both acts); it is split, so the re-nudge keeps the shared
`renewal-first-prompt` for every role (§10.3).

## 6. Layer 2: the unattended-step lane

This section specifies the server side. It adds no stall arm, no scheduler, no poller, no automatic dispatch and no
pause bypass. What it adds:

- a lane called from the stall pass;
- a Shadow lanes row with its floor;
- three tables (the episodes, the programmes and the step-side history);
- record-only feed lines.

`stall-produced` already has this shape.

### 6.1 Placement and the seam

- **Not a `StallArm`.** Adding to `STALL_ARM_MAP` would ripple through the total records in `stall.ts`
  (`STALL_ARM_WAVE`, `STALL_RUNG_RECIPIENTS`), the arm census in `stall-vocabulary.test.ts`, the practice triggers, and
  `stallNotifyDelivery`, which reads the stall ladder: the switch D3 rejects. `stall.ts` stands 10 code lines under its
  growth cap (1,503 of 1,513, D-8635, measured 2026-12-12), and the lane adds only one reader there (§6.2). The lane has
  its own vocabulary (D6).
- **Vocabulary (L0):** a new file `shared/unattended.ts` holds the class words (with the `unsequenced` sub-word
  `active-epic`), end words, rung numbers and mail prefix; revision 2 removed the source words, since an episode keeps
  only the ticket's own source (Table 9). A new Shadow lanes row `stall-unattended` goes in `shared/lane-arm.ts`, with its legend, shadow and
  live notes, a `LANE_ARM_SHADOW_LOGS` entry of `null`, and its `LANE_ARM_RECORD_MIN` floor in the same change (§6.6).
- **Decider (L1):** a new file `server/src/coord/unattended.ts`. It decides readiness from the work map's items, the
  moving-run facts and the holds; the episode steps; the rung verdict; and the mail hold. It is pure, with `now` as an
  argument. It reuses `stallSessionHolds` and the keystroke reading of the session's live word, as `coordBall.ts` does.
- **Lane (L4):** a new file `server/src/coord/unattendedLane.ts`. It reads the facts through their owners, calls the
  decider, and writes episode rows, programme rows, feed lines and mail.
- **The seam: one gatherer.** The stall pass already builds a `StallInput` for every judged run worker
  (`watch.ts#judgeStall`) and a `StallSessionInput` for every judged session: worker, coordinator or registry row
  (`judgeStall`, `judgeStallCoordinator`, `judgeStallOrphan`). The lane builds none of its own. The stall pass creates
  one `UnattendedJudged` value per pass, two maps, passed to each judge, which fills them after building its inputs:
  - `runs`: **run id** to `{ input, row }`. `judgeStall` judges one `StallSubject` per worker session, whose `runs`
    list holds every candidate run on that session, its `primary` included. It sets one entry per run of that list:
    `input` is the worker's one `StallInput` (its marker, mail and notices), and `row` is that run's own
    `StallRunRow`, so each run reads its own `dispatchedAt` and state (Table 2). A worker with two runs gives two
    entries sharing one `input`;
  - `sessions`: session id to the judged `StallSessionInput`.
- **The fill for bound coordinators.** The judges build a `StallSessionInput` for every session they judge, but
  `judgeStallOrphan` returns early, before building one, for a registry row with no live pane, or whose marker is no
  orphan-D candidate (a restart cut background tasks short) and owes no provider retry. An ordinary idle coordinator of
  a programme with no open run, D5's own case, is such a row: it would have no `sessions` entry, so its episodes could
  open but never reach r1. So the stall pass fills that gap in the same gatherer:
  - it reads the bound coordinators of the subject programmes once per pass, from the lister of §3.6;
  - in the registry-row loop, for a row that is one of them and has no `sessions` entry yet, it builds the row's
    `StallSessionInput` before `judgeStallOrphan` runs, through the same builder `judgeStallOrphan` uses, and records
    it in `sessions`. The fill builds the input only: it applies no verdict, sends no mail, writes no notice or rung,
    and calls nothing of the orphan arm;
  - the builder is the `si` literal `judgeStallOrphan` builds today, moved into one module-level function in
    `watch.ts`, `registrySessionInput`, which `judgeStallOrphan` then calls. A module function, not a `FleetWatcher`
    method, so the class's method count (`METHOD_COUNT_FILE`) does not move. It lives in `watch.ts`, never in
    `stall.ts`, whose 10 lines of headroom the fill does not touch;
  - a coordinator with no live pane, no readable identity or no readable mail still gets no entry, and reads
    `coordinator-unmeasured` (§3.9), a suspension;
  - the fill's read block lives in the wiring file (below), not in `stallPass`: `unattendedWiring.ts#unattendedFillRow`
    takes, bound by the caller, the watcher's private reads and the values they need: `measuredIdentity`, the
    `sessions` lookup, the tick's pane pids (for the pane-pid check and `stallLiveRead`), `readTurnMarkMeasured`,
    `stallLiveRead`, `stallWorkerFor` (bound with `STALL_HOOK_ASK_UNREAD` and the watcher's questions), the mail read
    and its `ok` check, and the pass's `now`; and `registrySessionInput` as one more. It has its own `catch`, so the
    wiring file imports nothing from `watch.ts` and the registry-row loop grows by one call. `registrySessionInput`
    takes the read values, so it builds and reads nothing itself;
  - its cost: one more agent live read per bound idle coordinator per pass, which `judgeStallOrphan` spends today only
    on orphan-D candidates. The armed cap read adds `workerReadings` (one `workerFactsFor` per counted session, bounded
    by `WORKER_READINGS_DEADLINE_MS`) on a pass whose unarmed count reads full while the row is Live. The first build
    wave measures both before its push.
  A characterisation case, green on `main`, holds the orphan arm's output unchanged across the fill: for a bound
  coordinator that is no orphan candidate it records nothing, and for one that is, the same verdict as today. A mutant
  that removes the fill reds case C22 (§8).
- **Wiring.** One call from `server/src/watch.ts#stallPass`, after the worker, coordinator and registry-row loops, with
  the filled maps, inside the same `try` and with its own `catch`, so a throw in the lane skips no other arm. The call
  goes to a new file, `server/src/unattendedWiring.ts`, in `watch.ts`'s own context, K. Its header declares L4: by its
  imports alone (no fastify, no stored timer, no I/O module) `rings/ring.ts#serverRing` would read it L1, and it is
  delivery code. The same pull request adds its name to the K row of the architecture spec's context table (the
  totality suite requires a row for every file). It holds what the stall pass would otherwise grow by: the fill's read
  block (above), the cap read and its tagged fact (below), the verdicts read, and the lane's judged and count-only
  entries, about 80 lines. `watch.ts` keeps the two maps, the fill call, the bound-coordinator read and the calls,
  about 30 net lines. That is measured before the push by `growth-check.test.ts` against the growth check's 40 per
  pull request (`growthCheck.ts#GROWTH_LIMIT`), with no exemption and no waiver; anything more moves into the wiring
  file. Every early return of the stall pass is named:
  - **`arming.disabled`** (`stall-watch-disabled`, or a chosen Off): the lane does not run and counts nothing (§6.7).
    That is the one return before which the lane never runs;
  - **the candidate read throws**: the stall pass makes one more call before its return, the lane's count-only entry;
  - **the candidate read answers `!candidates.ok`**: the same count-only call before its return.
  On the count-only call there are no judged inputs. Every programme with a `dispatched` or `working` run reads
  unmeasured, and its count rises. That is C4's third arm: no episode opens, none ends, no rung is done, and no
  `lastJudgedAt` is stamped, so the next judged pass is a gap (§4.1).
  - **A run the judges skipped** (a refused id, unreadable mail) has no entry in `runs`, so its programme reads
    unmeasured (§3.5). An in-place run is never in `runs`: it is read by Table 2's in-place column.
- **Subjects.** The union of §3.6: the programmes the new lister answers (stored `active`, not a placeholder, with a
  bound coordinator) and every programme holding an open episode. So a programme with no open run is covered, and one
  that left `active` is judged until its episodes end.
- **The gap constant.** `STALL_CLOCK_GAP_MS` is module-local in `watch.ts`. The stall pass hands it to the lane as an
  argument (`gapMs`), so the lane and the pass read one value and nothing is exported or copied.
- **The cap and the blocks.** The stall pass (L4), which owns `hostMachine()` and `adaptiveLanePass()`, reads the cap
  once per pass through the wiring file. It first reads today's count,
  `capsMeasured(coord, hostMachine, null, false, adaptiveLanePass)`. Only when that reads full and the
  `cap-counts-working` row is Live (`dispatch.ts#capCountsWorkingArmed`) does it take the armed reading,
  `capsMeasured(coord, hostMachine, await workerReadings(coord, workerFacts), true, adaptiveLanePass)`, as
  `dispatch.ts#dispatchRun` re-reads it, which leaves out `waiting` and `gone` workers. It asks the existing cap
  decider, `dispatchDecide.ts#capRefusalOf(reading, false)`, with a freed slot read as not admitted. The armed reading
  never changes the answer (§3.6): it sets only the `freedSlot` flag. The wiring never calls `admitFreedSlot`, which
  records into the freed-slot window, and takes no read of the window. No second cap decider is built. It hands
  the lane a tagged fact that `unattended.ts` declares, `UnattendedCap`: `full` (a refusal, with `freedSlot`, §3.6's
known limit),
  `room` (none) or `unmeasured` (the read threw). The lane never names a dispatch-module type: `CapsReading` and
  `capRefusalOf` live in `dispatchDecide.ts`, which the lane's census forbids, type-only edges included. The lane reads
  programme blocks through a `CoordStore` delegate, `liveProgrammeBlocksOf(program, now)`, named in
  `WatcherCoordMember`. So `unattendedLane.ts` imports neither the dispatch modules nor the call-record writer module,
  and its import census (§6.7) stays module-level, as written, with a runnable first mutant.
- **The work map's inputs.** The plan read gathers `WorkMapInput` in `workOf`, a closure inside
  `server/src/coord/planRoutes.ts`, from a `PlanView` that the route's `viewOf` closure builds. `viewOf` is a two-line
  call of the existing exported pure `planViewOf(stored, doneWhen, bindings, teamKeyOf, phases)`, also called by
  `hierarchyRoutes.ts` and `linear/planSync.ts`. The plan's first wave moves both closures out of the route, together,
  with `planViewOf` itself, into one reader file, `server/src/coord/workMapFacts.ts` (L3):
  - `planViewOf` moves unchanged, and `planRoutes.ts` re-exports it, so its four importers (route and test files together) do not change.
    An L3 file importing a value from `planRoutes.ts` (L4, it imports fastify) would be a new outward edge, which
    `rings/outward-edges.test.ts` refuses with `OUTWARD_EDGE_EXEMPTIONS` empty; the move keeps that guard green with
    the exemptions still empty;
  - `readPlanView(plan, coord, slug)`, the body of `viewOf`. It reads `planOf`, `goalsFor`, `bindingsOf`, `linkingOf`
    and `phasesOf`, then calls `planViewOf`;
  - `workMapFactsOf(plan, coord, slug, view, now, verdicts, warn)`, the body of `workOf`, which also reads the plan
    store's `planEndOf`.
  Their port types: `plan: PlanStorePort`, and `coord: WorkMapFactsCoordPort`, a `Pick` of `CoordStore` declared by the
  consumer in `workMapFacts.ts`, naming exactly the members the two bodies read (`goalsFor`, `linkingOf`,
  `programmeWorkRuns`, `itemsFor` and the evidence and landing reads). The route passes its `CoordStore`. The watcher
  holds a `WatcherCoordPort`, which lacks `programmeWorkRuns` and `linkingOf`, so `WatcherCoordMember`
  (`coord/ports.ts`) gains exactly the members `WorkMapFactsCoordPort` names. The plan store reaches the lane as the
  watcher's existing `deps.plan`; with none, the programme reads unmeasured (`no-plan-store`).
  The verdicts: the route passes `opts.runVerdicts`, which `server.ts` wires to the watcher's own `runVerdicts`, so the
  lane passes `this.runVerdicts.all()`, the same object. Characterization tests come first. There is one builder of the
  view and one gatherer of the input, and the route and the lane both call them.

### 6.2 Rungs

| Rung | When | To | Shadow (row Shadow) | Live (row Live) |
|---|---|---|---|---|
| r1 | the episode open 30 minutes, not suspended (or past the ceiling), past any grace and the gap pass, the coordinator idle with nothing queued to it | the coordinator | feed line "would nudge" | one system mail per coordinator per pass (below) |
| r2 | the same episode, 60 minutes after r1, the same conditions | the coordinator | feed line "would nudge again" | in the same per-pass mail |
| r3 | the same episode, 4 hours after r2, and nothing owed by the operator (§3.8) | the operator | feed line "would tell the operator" | push, only when the row is Live and escalation is effective (`stall-watch-escalate`, or a level that sets it) |

*Table 8. Three rungs per episode, never a fourth. Each rung is done once per episode key.*

Two rules keep the lane from piling onto a coordinator:

- **One mail per coordinator per pass.** The mail names every programme for which the coordinator has an r1 or r2 due
  this pass: per programme, its oldest due episode first, with the count of that programme's other due episodes.
  Programmes are ordered by their oldest episode's `startedAt`.
  - Its subject is the oldest named episode's key, `unattended:<program>:<ticketId>:<startedAt>:r<n>`.
  - Every due episode the mail covers, named or counted, has its `rNAt` marked in the same transaction as the mail. A
    counted episode is told by the count, so its rung is done; it does not wait for a mail of its own.
  - In shadow the same digest is one feed line per coordinator per pass, with the same key, and the same marks.
- **No r1 or r2 within 30 minutes of any stall-watch notice to the same coordinator.** That is a `stall:` or
  `stall-check:` mail of any arm. A new reader in `stall.ts`, `stallSelfNoticeAt`, answers it: the newest watch notice
  (`isWatchNotice`) addressed to the session. It sits beside `stallSelfMail`, which matches one exact subject only. It
  is about three lines, inside the file's headroom. So the two lanes cannot race.

The thresholds sit above coord-ball's 20 and 30 minutes. The 4-hour operator rung is far below coord-ball's 30-hour
push, because the step is a measured fact, not an inference from silence. *Footing: judgement; the shadow record
measures whether they fit (§6.6).*

### 6.3 The nudge mail

- **Subject prefix `unattended:`, never `stall:`.** The mail push lane classes any mail from `operator` whose subject
  starts `stall:` as a stall report, and pushes it to the operator's phone (`stall.ts#STALL_REPORT_PREFIX`,
  `stallMailClass`, `watch.ts` `pushNewMail`). The new prefix is added to `pushNewMail`'s record-only predicates, so a
  nudge never reaches the operator. It is also added to `stall-vocabulary.test.ts`'s rule that no class prefix starts
  another.
- **Sender** `operator`, the stall watch's `STALL_SENDER`.
- **Written** by `rundefsTx.ts#queueRunlessNoticeTx` inside the lane's own transaction, with the `rNAt` marks, so the
  marks and the mail commit together (A6 R2). `queueRunlessNotice` itself opens a transaction, and `tx` is not
  re-entrant, so it is not the call. The subject is deduplicated across every delivery state.
- **The mail hold, by the lane's own delivery.** The decider's `unattendedMailHold` holds r1 and r2 as
  `mail-disabled` while `$REG/mail-disabled` stands and the row reads Live. The hold word is the existing constant
  `shared/switches.ts#MAIL_DISABLED_MARKER`, imported as `sleep.ts` does, never a new quoted literal, so the named
  holder list in `single-definition/vocabularies.test.ts` does not move. Shadow records go on, and r3's push passes,
  as for every arm. It does not call `stallMailDisabledHold`, which takes a `StallVerdict` with a `StallArm` and asks the
  stall ladder's delivery, a switch this lane does not read.
- **Body:** each programme named, its ticket's key, the phase that lists it, when its episode started, the programme's
  parked runs, the count of its other due episodes, and the four answers of §5.2 step 3. Ticket titles are
  coordinator-written text, so they ride inside the fenced untrusted block (`untrustedBlock`), as the block-wake mail
  does (A6 R6). The coordinator answers by acting; the mail asks for no reply.

### 6.4 The record: three tables and feed lines

| Field | Meaning |
|---|---|
| `program`, `ticketId`, `ticketKey` | the step |
| `source` | the ticket's own `source` (plan, worker, inbound). An episode opens only for a step `readyStepsOf` answers ready, inside the current phase, so it carries no readiness source word (§3) |
| `coordinator` | the bound coordinator's session id at open |
| `startedAt` | when the episode opened, stored at open |
| `endedAt`, `endedBy` | when and why it ended (§4.1): `progress:<what>`, `held:<word>` (Table 3's words, never `moving`), `coordinator-changed`, `not-ready:<class>`, `gap` |
| `r1At`, `r2At`, `r3At`, `viaCeiling` | when each rung was done, and whether the ceiling let it through |
| `r1Mail` | the digest key (§6.2) under which r1 was done: the would-be mail, or the mail, that covered it |
| `delivery` | `shadow` or `live`, as the row read when the rung was done |
| `parkedRuns` | the programme's `working` runs that were not moving at open: the failure shape |
| `contextAtR1` | at r1: the runs in review or merging, open items and asks of this episode's programme, from its own due rung (§6.4); then `carryAfter`, whether a carry followed within 30 minutes |
| `suspendedMs`, `blockSuspendedMs` | time spent under any of Table 5a's nine suspensions while open, a moving run included; and the part a programme block caused (the ceiling's reading, which a moving run never adds to) |
| `stepWord` | nullable: the step-side suspension the newest pass read for the episode (Table 5a: `moving`, `cap-full`, `block`), the first that holds in that side's order, null when none holds. Written by the same pass beside `suspendedMs`, and only when the word changes, with a history row (Table 9c) carrying its time in the same transaction (revision 2's review round 3). Its one reader is that writer's change check (`unattendedStore.ts#judgeUnattendedProgramme` compares the pass's word with it to decide whether a history row is due). No count reads it: the counts read the history through `stepWordsAt` and `standsReady` (§3). The coordinator-side word has no column: each pass reads it live (revision 2's review round 4) |
| `lastBlockedAt` | nullable: the newest pass that read a blocking suspension (Table 5a) for this episode, written by that pass, per episode and only while the block still suspends it (an episode past its 24-hour block ceiling is not re-stamped). The 10-minute grace after a blocking suspension clears counts from it, so a restart keeps the grace |
| `rungsInLongTurn` | how many of this episode's rungs were done while a run of the programme had a turn past `UNATTENDED_TURN_CEILING_MS` (marker view `working`, live word busy): the false positive §3.5 counts, so the first live decision sees its rate. It counts every such turn, a frozen one included, so it is an upper bound. Marked per episode, from the due rung's own flag (§6.4) |

*Table 9. `coord_unattended_episodes`, one row per episode. Its key `(program, ticketId, startedAt)` is also the key of
every rung (§6.5).*

| Field | Meaning |
|---|---|
| `program` | the subject (primary key) |
| `lastJudgedAt` | the end of the last pass that judged it: the gap stamp (§4.1) |
| `unmeasured`, `lastUnmeasuredWhy` | passes read unmeasured, and the newest reason (`in-place-run`, `no-judged-input`, `no-plan-store`, a failed read's name) |
| `skippedEmpty`, `unsequenced`, `failedRetry` | the counts of §3.1 and §3.2's exits, as of the last judged pass |
| `unsequencedActiveEpic` | a diagnostic subtotal: the part of `unsequenced` that sits in an active epic of a plan with no current phase (§3.2), what a default order would have raised (revision 2); no wake, gate or unmeasured word reads it |
| `lastReading` | the last judged pass's reading of the programme: `read`, `held`, `unmeasured` (its word in `lastUnmeasuredWhy`) or `no-current-phase`, written only for a `read` with no current phase while a candidate is left (`unsequenced` above 0). A plan with no current phase and no candidate left writes `read`, with counts of 0 and no unmeasured word: it has no work (§3.2). The start's unmeasured word is asked from it (§13, revision 2's review rounds 2 and 3) |
| `capFullFreedSlot` | passes that suspended an episode `cap-full` while the armed reading showed a freed slot pending: the known limit of §3.6, counted |

*Table 9b. `coord_unattended_programmes`, one row per subject programme. It holds what §3 counts when no episode is
open.*

| Field | Meaning |
|---|---|
| `program`, `ticketId`, `startedAt` | the episode (Table 9's key) |
| `at` | when the step-side word took this value: the episode's open, or the pass that read a change |
| `word` | nullable: the step-side word from `at` on (null: none holds) |

*Table 9c. `coord_unattended_step_words`, the step-side history: one row per change of an episode's `stepWord`, the
first at its open (revision 2's review round 3). The word in force at a time `t` is the newest row at or before `t`.
`stepWordsAt(programs, t)` reads it for the episodes open at `t` (`startedAt` at or before `t`, `endedAt` null or after
`t`), so a count at a compaction end or at a start is taken from the words of that moment.*

**Writers.** The three tables have one writer, the store methods the lane calls:

- **opening an episode** writes `startedAt`, `coordinator`, `source` and `parkedRuns`, its first `stepWord`, and
  its first history row (Table 9c);
- **each judged pass** writes, in one transaction per programme:
  - its programme row's `lastJudgedAt` and counts, `unmeasured` plus one on an unmeasured reading, and
    `capFullFreedSlot` plus one when it suspended an episode `cap-full` under a `full` fact with `freedSlot` set;
  - each open episode's suspended time, from the time since the previous stamp, when the pass reads it suspended;
  - each open episode's `stepWord`, with a history row, when the step-side word changed;
  - each open episode's `lastBlockedAt`, set to the pass's `now`, per episode, while a blocking suspension still
    suspends that episode (never for an episode past its block ceiling);
- **a rung** marks `rNAt` (a compare-and-set), `delivery` and `viaCeiling`, adds one to `rungsInLongTurn` when the pass
  read a turn past the ceiling on a run of the episode's programme, and at r1 writes `r1Mail` and `contextAtR1`. Both
  flags are the episode's own: each due rung (`DueRung`) carries its key, `viaCeiling`, `longTurn` and `contextAtR1`, so one digest
  that spans two programmes marks each episode by its own programme's reading (C19's variant). So does `contextAtR1`,
  a per-programme reading: each `DueRung` carries its own, built by the lane with the two flags, and the store writes
  each episode's from its own `DueRung`, never one context for the whole call;
- **the after-r1 write** sets `contextAtR1.carryAfter` on the first pass 30 minutes after r1, or at the episode's end
  if sooner;
- **ending an episode** writes `endedAt` and `endedBy`.

**Why tables and not feed rows.** The produced clock keeps its whole shadow record in the feed, with `hasNotice` and a
`dedupeKey` as its once-only mark. That works for a one-shot line. This lane needs three things feed rows hold none of:

- a stored start that survives a restart;
- a closed state with an end word, and counts with no open episode;
- a durable gap stamp, and a countable set of rungs for the Live floor.

That is the "legitimately different" reason for a new owner.

**Why a second gap stamp.** D-3750 made the stall pass's in-memory `lastStallJudgedAt` "the one gap rule" for the stall
arms. `lastJudgedAt` is a second stamp of "was the watch observing", beside it, and is argued as legitimately
different on two counts: it is durable, so a restart longer than the threshold reads as a gap for the lane's stored episodes, where the in-memory
stamp is lost with the process and the arms' clocks with it; and it is per programme, because the lane judges a
programme only on the passes that read it (a count-only pass stamps nothing). The stall arms keep D-3750's rule
unchanged, and the lane reads the pass's `STALL_CLOCK_GAP_MS` (§6.1), so the two rules share one threshold. The three tables and the row's `lane_arm_settings` seed
(`'stall-unattended', 'shadow'`) go in one migration entry, as the produced clock's did.

**Feed lines.** Each shadow digest writes one record-only feed line through `notify(…, 'record-only', { dedupeKey,
lane: 'stall unattended' })`, guarded by `hasNotice`, after the transaction that marks the rungs, as `producedLane.ts`
does. Losing a line to a feed archive failure is the accepted residual: the table still holds the rung. A second line,
"moved anyway", is written when an episode whose r1 was done in shadow ends by progress within 30 minutes of that r1.

### 6.5 Episode key and dedupe

- Key: `(program, ticketId, startedAt)`. A new episode for the same ticket has a new `startedAt`, so a new key and a
  fresh r1. That happens after a hold, or after the ticket reads `not-started` again.
- Each rung is done at most once per key. The row's `rNAt` column is the once-only mark, a compare-and-set.

### 6.6 Enablement: one switch, the existing owner, a real floor from the first merge

The lane is armed by its Shadow lanes row, `stall-unattended`, and by nothing else. The card is the existing owner of
"one switch per shadow lane" (D-8274), and the `stall-produced` row is the precedent for a stall-watch change armed
there. The stall watch's level ladder and its markers keep their meaning for every other arm. That is how the lane
stays in shadow even where `stall-watch-w2-live` or a level has made the existing rungs live (D3).

- Shadow is the default, and the reading under any doubt (`laneArm.ts#laneArmRowViewOf`).
- **The floor lands with the row**, in the same wave, so Live is refused from the first merge: no one, the Overlord's
  switch flow included, can store the row Live before its record holds the floor.
- **The floor is a per-lane count, and the count stays data.** Every door that enforces `LANE_ARM_RECORD_MIN` today
  passes one count, the Flows engine's shadow sends (`coord.flowShadowSends()`), as a `LaneArmRecordCount` value or
  thunk. On `main` there are five such call sites, and only two of them can arm `stall-unattended`:
  - the lane-arm route (`decideLaneArmPost`, `routes.ts`);
  - the switch-item act (`switchItem.ts#decideSwitchItemAct`, called from `ledgersRoutes.ts`).
  The other three keep the Flows count and are left out of the census, because none can reach the new row:
  - the quiz door (`decideLaneArmCoordLive`, `continuity/quizRoutes.ts`) refuses every row off the W1a rows
    (`bad-request`);
  - the Overlord start pass (`overlordStartPass.ts`) computes one `recorded` per pass for every lane of
    `DESIGNATE_LANES`, and the store's consent arm (`CoordStore.armLaneUnderConsent`, its `recorded` thunk) serves the
    same lanes. Neither has a lane of its own to name, and `StartPassDeps.coord` keeps its `flowShadowSends` member.
  The same wave adds one L3 method on the store, `laneRecordCount(lane)`, which dispatches by lane: `flows-engine`
  answers `countShadowSends`, `stall-unattended` answers the episode table's floor reader, and a lane with no reader
  answers `{ ok: false, detail: 'no record reader for <lane>' }`, never a 0 that a floor would read as a short record.
  The two doors call it with the lane they arm, in place of `flowShadowSends()`.
  `laneArm.ts#laneArmRowRefusal` stays pure and keeps its `recorded` parameter; no caller's argument list changes.
- **What the floor counts: would-be mails.** The floor reader answers the number of distinct `r1Mail` digest keys in
  shadow (§6.4), never the number of episodes marked: one digest covering seven episodes counts once. It answers that
  count always, with the span as a separate fact: the programmes and calendar days the digests cover. The floor needs
  20 digests over at least 3 programmes and at least 3 calendar days. `LaneArmRecordCount`'s `ok` arm gains one
  optional field, `digests: { spanShort: string | null }`: present on a floor counted in digests, with the span's words
  when it is short and null when it is met; absent on a floor counted in sends, the Flows engine's. `laneArmRowRefusal`
  refuses `shadow-record-short` when the count is below the floor or `spanShort` is set, with the real count and, for a
  digest floor, a `detail` built from a new text, `LANE_ARM_TEXT.recordShortDigests(count, min, spanShort)`, which says
  digests, never sends, and names a short span. The field is additive: every existing caller passes none.
- **The detail reaches the operator.** Both doors that can arm the row answer a refusal through
  `laneArmAnswer.ts#sendLaneArmRefusal`, whose `shadow-record-short` case builds its words from
  `LANE_ARM_TEXT.recordShort(count, min)` ("recorded sends"). So the `shadow-record-short` arm of
  `laneArmRowRefusal`'s answer, `LaneArmPostVerdict` and `LaneArmCoordLiveVerdict` each gain the same optional
  `detail`, and `sendLaneArmRefusal` prefers it, falling back to `recordShort` when it is absent. A refusal for 25
  digests over 2 programmes then reads as 25 digests with a short span, never "holds 25 of 20". The Flows engine's
  answer is unchanged, because its count carries no `digests` field.
- **One coordinator, one programme.** One session incarnation owns one programme (`ownedLiveProgrammeOf` keys on the
  session id and uuid together), so a digest that covers two programmes is a defensive branch, almost unreachable in
  production. The span therefore counts programmes across coordinators, which is what makes it a breadth check.
- **The row is gated until delivery exists.** The row lands with a `gate` (its `LANE_ARM_TEXT` gate words), so
  `laneArmGate` refuses Live `lane-gated` at every door, and `laneArmRowViewOf` reads a gated row as not Live, until the
  live wave (U5) clears the gate in the same change that adds delivery. Without it, a row stored Live after the floor
  is met but before delivery is merged would mark rungs `delivery: live` with nothing sent. Until the gate is lifted,
  the lane records every rung as `shadow`, whatever the stored choice reads.
- **Live also waits on Q2's answer.** Until a coordinator can defer a step cheaply, a nudge it cannot answer without
  rewriting its phases is noise. The plan's live wave depends on Q2.
- r3 additionally needs effective escalation, the gate every other operator push follows.
- `stall-watch-disabled` stops the lane entirely, and `mail-disabled` holds r1 and r2 by the lane's own delivery
  (§6.3).

### 6.7 What it never does, and the guard for each

| Never | Guard |
|---|---|
| dispatches, opens a run, carries a ticket, records a block or edits a plan | an import census on `unattendedLane.ts` and `unattended.ts`, module-level, type-only edges included: no dispatch, exec, tmux, plan-write or call-record-write module. The lane gets the cap as its own `UnattendedCap` fact from the stall pass and the blocks through a `CoordStore` delegate (§6.1), so the census holds for the designed lane; a mutant that adds one forbidden import (the dispatch module) must red it |
| types into a pane | the same census: no `sendPrompt`, tmux or FleetIO exec import |
| adds a timer, scheduler or poller | the same census: no `setTimeout`, `setInterval` or scheduler import; it runs only from the stall pass |
| changes what the orphan arm decides | the fill's characterisation case (§6.1), green on `main` and after; a mutant that removes the fill reds C22 |
| lets a moving run end or restart an episode | cases C20, C21 and C27, and a mutant that puts the old "end `held:moving`" back |
| reads a worker in one long turn as still, or any `working` marker as moving | C27 (under the ceiling, suspends), C28 (past it, still, the rung counted in `rungsInLongTurn`), C29 (an idle live word, still), C29a (a dead worker under a `done` marker, still, never unmeasured), C29b (a crashed worker's `working` marker past the ceiling with no pane, still, never unmeasured); mutants that drop the fact, drop the ceiling, move the ceiling off 2 hours, drop the live-word half, let the live word decide before the marker or before the ceiling, read a `working` view with `turnAt` null as moving, or map `unknown` to busy |
| marks a rung Live before delivery exists | the row's gate (§6.6): C31, the row stored Live while gated, B's r1 is marked, every marked rung reads `delivery = 'shadow'` and no mail is queued; a mutant that records a rung `live` while gated reds it |
| counts the floor by episodes | C19 asserts one distinct `r1Mail` key on the episode rows of two programmes, and a mutant that counts marks reds it; a case that `laneRecordCount` answers `{ ok: false }` for a lane with no reader, never a 0; a route-level case that a short span's refusal reaches the operator in digest words with the span |
| bypasses `coordinator-paused` | case C3, and a mutant that drops the pause hold |
| bypasses `stall-watch-disabled` | a mutant that moves the lane's call before the `stall-watch-disabled` return; a case that asserts no row with the watch disabled |
| bypasses `mail-disabled` | a Live case with the marker, and a mutant that drops `unattendedMailHold` |
| reads a run as moving by its state word, or by a reply, a re-advance or the r1 floor | cases C15 and C16, and mutants for each term |
| reads a `wait:`, an item or a run-scoped block as programme-wide | cases C5 and C6, and a mutant for each |
| acts on an unmeasured input, or folds it into "not ready" | case C4, and a mutant |
| moves or reads the clocks of the existing arms, or changes an existing rung | the existing stall suites stay green unchanged; the lane writes no `run_events` row |

*Table 10. Each negative of the lane with the test or mutant that keeps it true.*

## 7. Fit with the existing owners

Every fact the lane needs already has an owner, except the episode and the programme row. This table is the reading
list for the build, and the check for the "one writer per fact" rule.

| Fact | Owner | Read through |
|---|---|---|
| a ticket's status, phases, carries, the current phase | `workMap.ts#workMapOf` | `readPlanView` and `workMapFactsOf`, moved out of `planRoutes.ts` with `planViewOf`, not copied; `planRoutes.ts` re-exports `planViewOf`, so its callers do not change |
| ticket kind, source, state, epic state, upkeep, fleet | plan store | the same view |
| the subject programmes: state `active` with a coordinator | programme lifecycle (`programs`) | a new lister beside `programmeRowOf`, and the episode table's open programmes |
| a run's marker `producedAt`, its turn in progress (marker view, `turnAt`, live word), mail, notices; its own dispatch time and state | the stall pass's judged `StallInput` and the subject's `StallRunRow` | the `UnattendedJudged.runs` map, keyed by run id (§6.1) |
| a turn's ceiling | **new constant** `UNATTENDED_TURN_CEILING_MS`, 2 hours, in `unattended.ts` (L1) | no stall-watch constant bounds a working turn's age, and `READINESS_LONG_TURN_MS` (10 minutes, too short) and `TURN_STALL_MS` (90 minutes, a different clock and meaning) were considered and not reused (§3.5); 2 hours rests on `TURN_STALL_MS`'s measured turn distribution (p97.5 about 102 minutes, p99 about 271), so 1 to 2.5 percent of turns pass it, a false positive the record counts; the frozen arm owns a turn with no hook event |
| a branch tip's first-seen time | the produced lane's tip row (`noteRunTip`), of the worker's primary run | a read-only store method, never a ref read |
| the coordinator's live word, dialog, its own account limit, queued mail: the coordinator-side words, read live and never stored (§3, Table 5a; `limit` is coordinator-side, revision 2's review round 4) | the stall pass's judged `StallSessionInput`, the fill included (§6.1) | the `UnattendedJudged.sessions` map, `stallSessionHolds`, the keystroke reading |
| programme blocks | call record | `liveProgrammeBlocksOf`, a new reader beside `liveBlocksOf`, through a `CoordStore` delegate named in `WatcherCoordMember` |
| pause, kill switches | registry markers, stall settings | the stall pass's `paused` and arming, handed to the lane |
| the cap | dispatch's cap reading and decider | `dispatch.ts#capsMeasured`, the one dispatch refuses on, read by the stall pass through the wiring file (today's count first, then, only when it reads full and `cap-counts-working` is Live, the armed reading as dispatch re-reads it), decided by `dispatchDecide.ts#capRefusalOf`, and handed to the lane as its own `UnattendedCap` fact (`full` with `freedSlot`, `room`, `unmeasured`). The armed reading measures the freed slot and does not change the `full` answer. `admitFreedSlot` is never called and the window is never read; the admission it gives dispatch is §3.6's counted known limit, an upper bound |
| a renewal in progress | continuity generation machine | `server/src/continuity/fleetGeneration.ts` |
| what the operator owes | ledgers, asks, goals, modifications, edges | their existing reads (§3.8) |
| stall-watch notices already sent | mail, through the judged session input | `stallSelfNoticeAt`, a new reader beside `stallSelfMail` |
| the row's Live reading and its floor | Shadow lanes card | `laneArmRowViewOf` and `laneArmGate`, `laneArmRowRefusal` with the count from `laneRecordCount(lane)` |
| the gap stamp | **new**: the lane | `coord_unattended_programmes.lastJudgedAt`, one writer |
| the episode and the programme's counts | **new**: the lane | `coord_unattended_episodes` (with `lastBlockedAt`, the blocking grace's clock), `coord_unattended_programmes`, one writer |
| revision 2: an episode's current step-side word and its step-side history | **new**: the lane | `coord_unattended_episodes.stepWord` (read only by the writer's change check), beside `suspendedMs`, and `coord_unattended_step_words`, one writer (§3, Table 9c) |
| revision 2: the scope each span starts with | **new**: `unattendedStore.ts#noteStartScope`, called at the mint and at a compaction end by the generations lane (M2) and at a turn's start by the unattended lane (A1) | `coord_start_scopes`, one row per start per programme (§13) |
| revision 2: the ready count at a start, the first ready-step move, the next start, why a start is unmeasured, turns ended with ready work | **new**: `unattendedStore.ts`, its one writer module, called by the generations lane at the mint and at a compaction end, and by the unattended lane | `coord_unattended_resumption`, one row per start or observed turn end per programme (§13) |
| revision 2: a plan act (a phase declared, a reference added or removed, a carry, a ticket closed or dropped, an epic dropped) | **new row of an existing write**: the plan door's own writer of that act (`planStore.ts#applyPlanChanges`, `writePhaseRef`, `markTicketDone`), in the same transaction, only when its statement changed a row | `coord_plan_acts`, one row per act (§13); U4 adds `block-ticket`, written by the call record's writer |
| revision 2: a handover note's `resume` | the handover door | the one reader of a stored note shared by the route, the verdict and the store (§10.2) |
| revision 2: a wake sent | the generations lane | a notice keyed by generation and edge, or by compaction, through the store's notice table (§10.4, §11.4) |

*Table 11. The new facts with one writer each, and one new constant. Everything else is read from its owner, and nothing
is gathered twice.*

Why a new lane and not a change to `coord-ball`: coord-ball judges the ball on runs that exist, and this lane judges a
step that has no run. Its subjects (programmes, not claimants), its clock (the episode, not the exchange) and its holds
(§3.7, not autonomy §8.3's) all differ, and changing coord-ball is out of scope. The two share the session holds and the
mail writer, and the 30-minute rule of §6.2 keeps them from racing.

## 8. The release gate: the fixture and its controls

The operator's gate becomes the first red test of the layer-2 wave. It runs the real path:

- a fixture `coord.db` opened by the real `CoordStore`;
- the programme made `active` with a bound coordinator through the lifecycle's own writer,
  `programmeLifecycleStore.ts#startOwnedInTx` (it mints the row `active` and binds the session), in a store
  transaction, as the first run or a plan put on a new slug does;
- a plan put through the real plan store;
- runs, mail and notes written through their real writers;
- then the stall pass's public entry, `FleetWatcher.sweepStalls`, the one `stall-sweep.test.ts` drives, with only the
  clock and the session readings faked.

**It is red by behaviour.** Its first assertions read only surfaces that exist on `main` today: the feed archive
(`hasNotice` on the lane's dedupe key) and the mail store. So on `main` the sweep runs, records nothing, and every case
that expects a record fails on its assertion, not on a missing module. The episode table's assertions join the gate in
the wave's own store task, once the table exists.

| Case | Setup | Expected |
|---|---|---|
| F | phase 1 lists tickets A and B. A's run was dispatched, then parked: a `wait:` mail to its worker, state `working`, no production since. B is not started, and the coordinator is idle. Passes run every minute from +0 to +60. Around +10, +20 and +40 minutes, between two passes: a renewal handover ask and its handover note, two mail acks, a thread note, and a coordinator mail to A's worker with no `wait:` | B's episode opens at the first pass, and its `startedAt` never moves. At +30 there is one shadow "would nudge" line and no mail. On `main` today nothing is recorded (red first) |
| C1 working owner | as F, but B is held by a dispatched run whose worker produces | no episode for B |
| C2 real dependency | as F, but B was carried to phase 2 | no episode for B (the carried row in phase 1 does not count) |
| C3 programme-wide pause | as F, with `coordinator-paused` present | no episode; an open one ends `held:paused` |
| C3a to C3e programme state | as F with B's episode open; then the programme is stored `paused` (C3a), `done` (C3b), `abandoned` (C3c), `unknown` (C3d), or its coordinator is unbound in a hand-over gap (C3e) | C3a to C3c: the episode ends `held:programme-paused`, `held:programme-done`, `held:programme-abandoned` at the next pass (an end also releases the binding, `decideInTx`, so the state hold is read before the coordinator). C3d: unmeasured, counted, the episode stays open, because an unmeasured reading ends nothing; once the state reads `active` again the same episode goes on with its first `startedAt`. C3e: it ends `coordinator-changed`. In C3a to C3c and C3e, a later resume opens a new episode with a fresh `startedAt` |
| C4 unmeasured | as F, three ways: the plan read fails; the programme state reads `unknown`; the candidate list is unreadable for two passes | first two: no episode, no rung, the programme's `unmeasured` count rises. Third: the programme has a `working` run, so it reads unmeasured and its count rises on each such pass; no episode opens or ends; the next judged pass comes three minutes after the last stamp, past `STALL_CLOCK_GAP_MS` (150 s), so the gap rule holds rungs that one pass |
| C5 scoped wait | as F; the parked run's `wait:` is the only wait | B's episode opens and r1 is done |
| C6 scoped item | as F, plus a blocking operator item on run A, with its own run: passes every minute from +0 to about +340, so r3's time (about +5 hours 30 minutes) falls inside it | B's episode opens and r1 is done; r3 holds (§3.8): no "would tell the operator" line after r3's time |
| C7 moving sibling | as F, plus a third ticket whose run's worker's marker `producedAt` is 10 minutes old | no episode. Once it stops producing for 30 minutes, an episode opens |
| C8 coordinator busy | as F, the coordinator reads `working` from +25 to +50 | r1 waits until idle, then is done at once, with the first `startedAt` |
| C9 blocking suspension | as F, a programme condition block recorded at +5 with `expiresAt` +120, woken after the +42 pass and before the +43 pass, with F's passes (every minute) | the episode keeps its `startedAt`; its `lastBlockedAt` is +42, the last pass that read the block; no rung before +52; r1 is done at the +52 pass, 10 minutes after that stamp. A grace counted from the block's own end (its wake, before +43) gives r1 at +53, and one from its `expiresAt` gives r1 at +130, so either reds at +52. Two restart variants: with no pass from +44 to +47, the +48 pass is a gap pass and r1 still comes at +52, because the grace reads the stored +42 (a grace kept in memory would give r1 at +49); with no pass from +49 to +51, the +52 pass is the first after the restart and a gap pass, so the restart costs one pass and r1 comes at +53 |
| C10 progress | as F; at +35 the coordinator opens B's run | the episode ends `progress:run-opened`, with a "moved anyway" line |
| C11 same-session rebind | as F; at +15 the binding moves to a new conversation of the same session | the episode keeps its `startedAt` |
| C12 empty and carried phases | as F, with phase 1 empty (only a dropped ticket; `closed` cannot occur today, §3.1), phase 2 all carried out, and A and B in phase 3 | phase 3 is current; `skippedEmpty` is 1; the carried-out phase counts nothing |
| C13 gap | as F, with no judged pass between +10 and +50 | no rung at +50; r1 at the next judged pass, with the first `startedAt` |
| C14 Live delivery | as F, with the row seeded Live through the store (the floor guards the door only, so the fixture writes the stored choice directly) | r1 is one system mail with the exact `unattended:` subject, never pushed, and a second pass sends nothing. Until the live wave lifts the row's gate and adds delivery, the row reads not Live and no mail is sent, so the case is held as an expected failure (§15) |
| C15 worker reply | as F; A's worker answers the coordinator's probe every 10 minutes | A is not moving; B's episode keeps its `startedAt` and r1 is done at +30 |
| C16 r1 floor and re-advance | as F; the watch does a quiet r1 on A at +12, and the coordinator re-advances A at +18 | A is not moving; `startedAt` is unchanged |
| C17 failed retry | as F, with B's last run failed | B is not ready; `failedRetry` is 1; no rung |
| C18 suspension ceiling | as F, a programme block re-recorded every 20 hours, with passes every minute for 25 hours | past 24 hours of block time the episode reaches r1, with `viaCeiling` set, 10 minutes after its last `lastBlockedAt` stamp; no pass after the ceiling re-stamps `lastBlockedAt` |
| C19 digest | two programmes of one coordinator, built under two uuids of one session id (the unique index and `ownedLiveProgrammeOf` key on the pair), three due episodes | one shadow line with the oldest programme first; all three episodes' `r1At` marked, and the episode rows hold exactly one distinct `r1Mail` key. The floor reader's digest count is 1, with a span of 2 programmes and 1 day, short. A variant where only one programme has a run in a turn past the ceiling and only the other has a run in review: the first programme's episodes hold `rungsInLongTurn` 1 and the other's 0, and each episode's `contextAtR1` holds its own programme's runs in review or merging, items and asks |
| C20 tip first consult | as F; at +20 the coordinator mails A's worker without `wait:`, and the next consulted pass writes A's tip row at sweep time | A reads moving for 30 minutes: B's episode is suspended `moving`, keeps its `startedAt`, and r1 is done when the window ends (at most 30 minutes late). Red against the old rule, where the episode ended `held:moving` and a new one opened |
| C21 producing reply | as F, three ways: A's worker answers the probe with one non-plumbing tool call; A's worker gets its first prompt after an interrupted turn; A's worker's probe-answering turn ends `failed` | the same as C20 for each way. Red against the old rule |
| C22 no open run | the programme has no open run: B is ready in phase 1 and the coordinator is an idle registry row, no orphan candidate | the fill gives the coordinator a `sessions` entry; B's episode opens and r1 is done at +30. With the fill removed, r1 never comes (the mutant) |
| C23 one worker, two runs | worker W holds run X of programme P (dispatched 2 hours ago, no production since) and run Y of programme Q (dispatched 10 minutes ago, W's primary) | P reads X by X's own dispatch time: not moving, so P's ready step opens an episode. Reading the primary's dispatch time would hold P |
| C24 in-place run | as F, with A an in-place run of the coordinator | the programme reads unmeasured while A is open, counted with reason `in-place-run`; no episode opens or ends |
| C25 not ready | as F with B's episode open; at +20 the coordinator removes B from phase 1's references | the episode ends `not-ready:unsequenced` at the next pass, with no rung. An unmeasured pass in between ends nothing |
| C26 long gap | as F with B's episode open; then no judged pass for 30 hours | the first pass after the gap ends the episode `gap`; B, still ready, opens a new episode with a fresh `startedAt` and no rung on that pass |
| C27 long turn | as F, but A's worker is inside one turn from +5: its marker reads `working` with `turnAt` at +5, its live word busy, and no `producedAt` since | A reads moving while the turn holds under the ceiling: B's episode is suspended `moving`, never ended or reset, and gets no r1 while it holds |
| C28 past the ceiling | as C27, but A's turn started 2 hours 10 minutes before the first pass, so its `turnAt` is older than `UNATTENDED_TURN_CEILING_MS` at every pass, and it still fires hook events with a busy live word; passes as in F | the turn fact lapses at every pass and A reads still: B's r1 is done at +30 as in F, and B's episode row holds `rungsInLongTurn` 1 (the counted false positive) |
| C29 idle under a working marker | as C27, but A's live word reads idle with its `since` null, so `stallMarkView` keeps the marker view `working` and only the live-word half fails | A reads still: the marker's `working` alone counts for nothing. The fixture pins `since`, because an idle word stamped after the marker's `at` turns the view `done` by itself, and a mutant that drops the live-word half would survive |
| C29a dead worker under a done marker | as F, but A's worker is gone: its registry row stays (lifecycle `orphan`, no pane pid), so the live read is `{ ok: false, reason: 'no-pane' }`, its marker reads `done`, and its facts are stale | the marker decides first: A reads still, never unmeasured, and B's r1 is done at +30 as in F. The row must stay: with it gone no marker reads (`absent` after a purge, `foreign` if the marker outlives the row), and A would read unmeasured either way |
| C29b crashed worker past the ceiling | as C29a, but A's marker still reads `working` (its Stop hook never ran), with `turnAt` 2 hours 10 minutes before the first pass, and the live read is `{ ok: false, reason: 'no-pane' }` | the ceiling decides before the live word: A reads still, never unmeasured, and B's r1 is done at +30 as in F. Reading the live word before the ceiling makes A unmeasured, and C29b reds |
| C31 gated Live | as F, with the row stored Live through the store while its gate stands | B's r1 is marked; every rung marked reads `delivery = 'shadow'`, and no mail is queued |

*Table 12. F is the operator's fixture. C1 to C4 are its named controls, and C5 and C6 are the scoped-wait and
scoped-item controls. C3a to C3e reach the programme state rows. C7 to C19 pin the moving-run rule, the suspensions and
their ceiling, the progress rule, the rebind rule, the phase rule, the gap rule, the failed-retry class and the digest.
C14 pins Live delivery. C20 to C26 pin the moving suspension's paths, the fill, the keying by run, the in-place run,
the not-ready ending and the long gap. C27 to C29, C29a and C29b pin the turn in progress, its ceiling and the order
of the reading (marker, ceiling, live word), and C31 that a gated row records shadow only. There is no C30: a run is
dispatched once (§3.5). Fixture passes are one minute apart, under `STALL_CLOCK_GAP_MS` (150 s), unless a case is
about a gap: F's passes are every minute from +0 to +60, C6's run every minute to about +340 (past r3's time), C18's
run every minute for 25 hours, and only C4's third arm, C9's restart variants, C13 and C26 leave a longer space on
purpose.*

**C14 sits in the shadow wave's gate.** It is red by behaviour on `main` like F, because nothing is mailed. The shadow
wave cannot make it green: the row is gated and the lane sends nothing. So the shadow wave writes it as an expected
failure (vitest's `it.fails`), which passes while any of its assertions fails. That pins nothing about what the shadow
lane does with the row stored Live: C31 is the case that pins it, by asserting shadow rungs and no queued mail. The live
wave removes the marker, sees the case red against the shadow lane, then makes it green.

The release is reported as four separate facts, never one:

- the PR **merged**, with its merge commit;
- the **release** that contains it, with its tag;
- the **rollout**, each box's measured version;
- the **shadow observation**: the floor's counts, the "would nudge" and "moved anyway" counts, the context at r1 and the
  programme counts over the window, read from the tables.

## 9. Compaction first, renewal second, for coordinators

This section narrows C39 for one role. A coordinator compacts in the same turn when its context grows, and renews only
when a hard trigger fires or its recall fails. The Overlord keeps C39 as approved.

### 9.1 The recommendation

For the `coordinator` role only:

- **A proactive compaction is allowed.** The generations lane writes the route field `precompact` `allow` for a
  coordinator's live generation, whatever its soft budget reads. `precompact.ts#precompactField` gains the role as an
  argument and answers `refuse` only for a role whose rows hold `compaction-refused`
  (`RENEWAL_ROWS[role]`), which after this change is the Overlord alone. So no second list of roles is written, and its
  single owner stays the one place the field is decided.
- **The compact point moves below the hard cap.** Allowing the compaction alone changes nothing, because the
  coordinator's compact point sits 10 points of the window above its hard cap, and the hard cap renews it first (§1.3,
  D-9614). The coordinator's compaction column takes its own step, `aboveHardCapPts: -10`, where the Overlord keeps
  `+10` (`fleetRoles.ts#LONG_LIVED_COMPACTION` is split into the two roles' values). `compactThresholdFor` then gives
  15 percent on a 1,000,000-token window (150,000 tokens, 184,000 for Claude Code's variable) and 40 percent on
  200,000 (80,000 tokens, 114,000 for the variable), each inside the variable's band and ccd's `compact` check (10 to
  100). The figure is a starting value, and §13's measure reads whether it fits. `aboveHardCapPts` stays server-side
  (`launch-profiles-file.test.ts`'s header: it is not in the projection), so `ccd/lib/launch-profiles.json` does not
  move for it.
- **A floor.** `compactThresholdFor` has no lower bound today. With a negative step, a window of 1,315,790 tokens or
  more gives a percentage under 10 (`ceil(100 * hardCap / W) - 10`, `launchProfile.ts#compactThresholdFor`, with
  `renewalDue.ts#hardCapTokens`; 1,315,789 still gives 10, and 1,250,000 gives 10), which ccd's `_route_valid` refuses
  (at 2,500,000 it is 0). Measured for the coordinator at `-10`: 200,000 gives 40 percent and 114,000, 400,000 gives
  40 percent and 194,000, and 1,000,000 gives 15 percent and 184,000. It gains one: below 10 it
  answers null, as it does for an unmeasured window, so the route carries no compact window and the hard cap stays the
  only trigger. A test pins the edge. Its header's band comment (85,000 to 6,900,000) is restated per role.
- **The coordinator's band, measured with `compactThresholdFor` itself** (a `-10` profile run through the real
  function on `main` 911164e871, the floor applied, every window from 1,000 to 12,000,000 tokens): a point is written
  from 56,667 to 1,315,789 tokens, with no gap, and the percent falls monotonically. Below 56,667 the variable's
  100,000-token floor would fire Claude Code before the point, so the existing check answers null; above 1,315,789 the
  floor does. Inside the band Claude Code always fires at or after the point. It fires at or below the hard cap
  everywhere but 67,001 to 132,999 tokens, where the variable's 100,000-token floor lifts it above the cap, so in that
  span the hard cap still renews first, as C39 does today. That span is the oracle's, with its measured buffer
  (`sim/launchProfileSets.ts`'s `BUFFER_MEASURED_MAX`, 33,500); with the code's own
  `launchProfile.ts#AUTO_COMPACT_BUFFER_TOKENS` (34,000) it is 68,001 to 131,999, and the cases pin the oracle's. The figures it gives: 85,000 and 100,000 give 40 percent and
  100,000; 333,333 gives 40 and 167,334; 750,000 gives 24 and 214,000; 84,999 gives 40 and 100,000 (today it is null);
  2,000,000 and 6,900,000 give null.
- **The compact-point oracle splits by role.** `sim/launchProfileSets.ts` binds the coordinator's profile as its
  fixture, so every case of today's oracle reads the coordinator's step. Under `-10` its sweep, its `+10` formula, its
  band and its `firesAt > cap(w)` check (C39 itself) would all red. So C1 points that fixture at the Overlord's
  profile, which keeps `+10` and every case as written, and adds a coordinator case set with its own band, its own
  examples and the inverted check: at or below the cap outside 67,001 to 132,999, and at or after the point everywhere.
- **The hard cap stays as the backstop.** If a compaction cannot bring the context down, or is blocked, the hard cap
  still renews.
- **Two soft rows leave the coordinator's list.** `two-compactions` and `compaction-refused` are removed from
  `RENEWAL_ROWS.coordinator`: the first would turn the ordinary path back into a renewal after two compactions, and the
  second can no longer fire. Both stay on the Overlord's list.
- **What renews a coordinator after this:** the hard rows (`operator`, `hard-cap`, `not-local`, `resumed-long`), and the
  soft rows `probe-failed`, `new-install` and `wave-boundary`, the last two waiting as §9.2 says.

The brief names "new install or rules version, role change" among the hard triggers. On `main`, `probe-failed` and
`new-install` are soft rows, a skill change reaches a coordinator through a new install (the skills ship with the
install), and no `rules-version` or `role-change` row exists for a coordinator (`renewalDue.ts#RENEWAL_ROWS`). This
spec keeps those classes and adds no row (D-9612).

| Option | What it does | For | Against |
|---|---|---|---|
| A. Keep C39 for coordinators | renewal first, compaction refused while the budget lasts | approved; a fresh conversation has no summary drift | the failure of §1.3; the turn in flight is lost each time |
| B. Compaction first, renewal for hard triggers and a failed probe (recommended) | as above | keeps the turn in flight; reaches history and the graph card where they exist; matches what workers already do | a summary of a summary can drift; §13 measures it, and the probes and `wave-boundary` still renew |
| C. Compaction first only while history and the graph card read healthy | as B behind a gate | the brief's own wording | measured, the gate is shut nearly everywhere (Table 1b): W3 steering on no compaction, the graph card on 6 percent; and no server reading of either exists (§9.4) |

*Table 13. Q4's options for the coordinator.*

### 9.2 Soft renewals wait while ready work is unheld

A soft renewal of a coordinator waits while its programme has a ready step nobody holds, so the coordinator moves the
step before its conversation is replaced. Of the coordinator's soft rows:

| Row | Waits while ready work is unheld | Why |
|---|---|---|
| `wave-boundary` | yes | it is a hygiene renewal at the cheapest point; a ready step is a cheaper act first |
| `new-install` | yes | the new skill and rules can wait for the next idle point; the deferral is bounded |
| `probe-failed` | no | the coordinator's recall is wrong; acting on it is the risk the probes exist to stop |
| `two-compactions`, `compaction-refused` | removed (§9.1) | |
| every hard row | no | a hard trigger drains at the next turn end, as today |

*Table 14. Which soft triggers wait.*

- **The reading.** "Ready work is unheld" is an open episode of the unattended lane, on a programme the coordinator is
  bound to, that stands ready (§3, `standsReady`: its step-side word is null). An episode stays open under `moving`,
  `block` and `cap-full` (Table 5a's step side): a run of the programme moves, or the fleet cap or a programme block
  stops the step's dispatch, so waiting for it would only delay the renewal. A coordinator-side word is different:
  `busy` in the first turn after a renewal, `renewing`, the coordinator's own account `limit`, a dialog or queued mail
  say nothing about the step, so the step still counts, and a soft row that comes due then waits for it as for any
  step that stands ready. They still defer the wait's nudge, as every coordinator-side word defers delivery. So the
  soft wait calls the same predicate as every other count and records no difference of its own. The lane keeps the
  step-side word's history (Table 9c, with its time; `stepWord` on the episode row is only its writer's change check),
  with the lane as its one writer, beside `suspendedMs`. It is the lane's
  own fact, so the wait adds no second judge of readiness: an episode exists only for a step `readyStepsOf` answered
  ready (§3), so a plan with no current phase never makes a renewal wait.
- **Where it is read.** In `generationsLane.ts#softInputsOf` (L4): the bound programmes are the store's
  `activeBoundProgrammesOf` (U1-3) filtered to this session, never the file's `coordinatorProgrammes` (open-run
  claims), which reads empty for an active programme with ready tickets and no open run, the case this wait exists
  for. The store reader returns those programmes' step-side words now (`unattendedStore.ts#stepWordsAt`), and the L1
  count `unattended.ts#openUnsuspendedCountOf` applies `standsReady` to them. `renewalFeed.ts` stays pure.
- **Which rows.** `SoftInputs` carries no trigger, so the caller decides: `readyUnheld` is a reading only when the role
  is the coordinator and the due row (`g.dueWhy`) is `wave-boundary` or `new-install`. For `probe-failed`, every hard
  row and every other role it is `not-applicable`.
- **Where it sits in the decider.** `softRenewal.ts#softRenewalMay` gains the input, a `SoftReading<boolean>`, and a
  wait word, `ready-unheld`, in its answer. It is read **before** the on-schedule early start (the 30-minute
  `ON_SCHEDULE_WAIT_MS` short circuit), so that mode waits for it too, bounded by its own ceiling.
- **Unmeasured does not wait, a stated departure.** The module's rule is that an unmeasured reading never turns a wait
  into a start. This input runs the other way on purpose: the other preconditions guard the session's safety, and this
  one only defers hygiene for the sake of work. If it waited on an unmeasured read, a broken lane would stop every
  coordinator's soft renewals.
- **The ceiling.** One due waits at most 2 hours for ready work (`READY_WAIT_MAX_MS`, a starting value), counted from
  the due's `dueSince`. Past it the renewal goes on, so a step that only the operator can move never holds a
  coordinator's renewal for good. `wave-boundary` is a transient reading (`generationStart.ts#waveBoundaryOf`), and a
  cleared due loses its `dueSince` (`setGenerationDue`), so a boundary that passes while the renewal waits is simply
  skipped. That is accepted: the next boundary, a new install, a failed probe or the hard cap still renews.
- **Order.** It needs U1's episode table and the suspension column, so it lands after U1. Before then it reads
  `not-applicable`.

### 9.3 Which other roles

| Role | Changes? | Why |
|---|---|---|
| Overlord | no | C39 holds: it lives in one thread with the operator, behind a card-unread fence, with the soft-ceiling and turns rows fitted to its probes. That is the Overlord programme's design |
| coordinator | yes | §9.1, §9.2 |
| worker, reviewer | no | no renewal rows (`RENEWAL_ROWS`), and no generation is minted for them (`generationStart.ts#longLived`); they already compact, with role instructions (C51) |
| plain, auditor, replay, researcher | no | no renewal rows |

*Table 15. Compaction first applies to the coordinator alone.*

### 9.4 Health is recorded, not gated

The brief proposes allowing a compaction "while the history store and graph card are healthy". This spec records both
facts on every compaction and does not gate on them (Q5):

- **A compaction never loses more than a renewal.** Both drop the conversation's context. The compaction keeps a
  summary and the turn in flight, and the renewal keeps notes and a handover note. Both reach the same history store
  for recall, and the same card. The history store's health matters to recall after either, equally.
- **The graph card is a compaction's bonus**, served where a project has a graph. Its absence is not ill health.
- **No server reading of either exists.** The card's history node is a constant null (`cardFacts.ts#CARD_HISTORY`), and
  the hook's journal records `steered` and `served` only after the fact. A gate would need a new reading through the
  agent, and until it existed the gate would read unmeasured.
- **Measured, it would be shut** (Table 1b), so option C would equal option A in practice.

§13 reports resumption by start kind beside the two health facts, so a compaction that resumes badly without history
shows up there.

### 9.5 How this amends the Overlord spec, and what its ledger owes

The Overlord spec is approved, so the change is an amendment with its own record:

- **C39 (§3.3.4)** gains a role scope: "for the Overlord". Its "window is lowered" bullet gains the coordinator's point,
  below its hard cap, and its PreCompact bullet says the arm refuses for the Overlord only.
- **C50 (§3.3.9)** keeps "the same machine", and its triggers bullet points at the amended rows.
- **Table 3.3.11b** loses `coordinator` from `two-compactions` and `compaction-refused`, and its `wave-boundary` and
  `new-install` rows gain the coordinator's wait (§9.2).
- **C53 (§3.3.10)** is unchanged: "a renewal discards the context, never the record" holds, and for a coordinator the
  compaction is now the ordinary path to the same record.
- **M13** gains resumption (§13).

What the ledger owes:

- a spec modification on the programme's ledger through its modifications door (`POST
  /api/programmes/:slug/modifications`), recorded when the build wave opens and ruled by the operator (Q4). A pending
  modification is one of the facts that hold r3 (§3.8);
- the Overlord spec's text edited in the same pull request as the code that changes the rows, with an "Amended" note
  naming this spec, so the approved document never disagrees with `main`;
- a deviation line in that wave's plan naming the Overlord rows it changes, against Table 3.3.11b.

## 10. A renewal that carries work

This section makes every start hand over momentum, not only memory. Each part is something the server assembles or
types, so no part depends on the model remembering to continue.

```mermaid
sequenceDiagram
  participant L as Renewal lane
  participant O as Old conversation
  participant N as New conversation
  L->>O: hold deliveries (draining)
  L->>O: soft: checkpoint ask (§10.2)
  O->>O: turn-close check, then handover note with resume
  L->>L: checkpoint: notes, threads, resume, rulings
  L->>N: fresh start (clearing, carded)
  L->>N: first prompt: card, probes, then next steps (§10.3)
  N->>N: reads the card, which ends with next steps (§10.1)
  N->>L: probes pass (probing to active)
  L->>N: wake if work and idle (§10.4)
  N->>N: takes the next steps, runs the turn-close check
```
*Figure 4. A soft renewal in revision 2. A hard renewal skips the ask and the handover note, so the next steps come from
the notes and the ready list alone. A swap landing, a restart and a wake start at "fresh start" with the same first
prompt, card and wake.*

### 10.1 The next-steps block

The card gains one section, **Next steps**, rendered last for a coordinator, after the history line, so the act to take
sits at the end of the context, where recall is strongest (the Overlord design's §3.3.3 order). It is assembled by the server, in this
order:

1. the handover note's `resume` (§10.2), when this start follows a soft renewal, as untrusted data;
2. each parked thread: the handover note's threads and the live notes, each with its key, its `waitsOn` and its `next`,
   as untrusted data;
3. the ready list (§11.1), from server rows, each ticket with its key, its phase and the act clause 21 allows (open its
   run and dispatch). A step the lane holds suspended carries the suspension word (`moving`, `block`, `cap-full`, the
   episode's step-side word from the history, Table 9c), so the coordinator sees that children, a block or the cap
   hold it and clause 21's "its children hold the work" applies;
4. when the plan has no current phase and a candidate is left, one line saying so, naming the door to declare one
   (§12.1), and saying that the programme's resumption reads `unmeasured: no current phase` until one is declared
   (§13). "No current phase" covers a plan with no phases and one whose phases are all finished or empty; either
   counts here only while a candidate is left (§3.2). A plan with no current phase and no candidate left has no work:
   no line, and its reading is `read`, count 0 (Table 9b). With a current phase standing and candidates in no live
   phase (`unsequenced` above 0), one line instead names their count and the door that phases them (`plan phase-ref`,
   op `add`), because every plan must be fully phased (Q1, §3.2); that line says nothing about resumption, which the
   current phase still measures. This item reads the
   current phase through U0's reader (`workMapFacts.ts#workMapFactsOf`), never a judgement of its own, so it lands with
   item 3 (R1), not with items 1 and 2.

Rules:

- **It works without phases.** Items 1 and 2 need no plan, so the block carries momentum from the first wave, before
  any plan can say what is ready.
- **Items 1 and 2 lead only until the work moves.** They come from the checkpoint the generation started with
  (`cardFacts.ts` reads `checkpointBefore`, served unchanged for the whole generation), and compaction first makes a
  generation long. So they sit in Next steps only until the generation's first ready-step move (§2, read by §13's one
  reader of moves, with the scope the generation's mint stored in the start scope record, §13, never one recomputed
  from the current ready list) or its first compaction, whichever comes first. A `wait:` mail, a call record, an item
  or a follow-up filed on another ticket does not move them out: the parked-run housekeeping of §1.1 is exactly what
  must not read as resumed. A start with no stored scope (one minted before M2) counts no move, so the items keep the
  lead. M1 ships the block before the start scope record exists, so until R1 lands its rule reads any act of the
  session, and R1 scopes it with the stored scope (revision 2's review round 4). After that they stay where the
  checkpoint is shown today, under its "Checkpoint from" line, and Next steps holds the live notes, the ready list and
  item 4.
- **It is never trimmed by rank.** Like open holds, it is listed whole or by ids with a count of what was left out
  (Overlord I8).
- **It is on every card,** not only a renewal's: a compaction's anchor and a swap's first prompt send the session to the
  same card.
- **Owners.** `checkpoint.ts#assembleCheckpoint` carries `resume` into the stored checkpoint, `cardFacts.ts` gathers
  the block's facts, and `card.ts` renders it (`CardFacts` gains one optional field, read by `card.ts#snapshotFactsOf`
  so a stored snapshot from an older build still renders). None of these is a renewal file, so this part does not wait
  for #4799 (§10.6).

### 10.2 The handover note's `resume`, and an ask that is not an ending

- **`HandoverNote` gains `resume`:** one string of at most 500 characters (`NOTES_CAP.chars`), the act the next turn
  takes first. It is optional on the wire (absence permits, so an older writer's note stays valid), its status words
  are dropped as a thread's are, and it is never trusted as done, an id, a promise or authority (C37's five).
- **Every reader of the note carries it.** Today three places rebuild the note from its three fields and would drop a
  fourth: the handover route (`continuity/routes.ts`), the door's verdict (`notes.ts#handoverVerdict`) and the store's
  read-back (`continuityStore.ts#handoverNoteOf`). They are made to share one reader of a stored note, so a new field is
  added once. `CardHandover` (`shared/continuity-card.ts`) and its mapping in `cardFacts.ts` gain it. The client
  (`ccrc-api note handover`) passes the body through and does not change. `HANDOVER_MAX_BYTES` (16,384) still bounds
  the whole note; a test pins a note at its caps with a full `resume`.
- **The coordinator's ask is reworded.** `RENEWAL_MAIL_OF_ROLE.coordinator.handover` gets its own body, in place of the
  shared `RENEWAL_HANDOVER_BODY`: "Checkpoint now: run your turn-close check, then write your handover note with
  `ccrc-api note handover`, putting in resume the act to take next. This session takes it up again in the same turn
  after a fresh start." The Overlord keeps `OVERLORD_HANDOVER_BODY`, and every other role the shared body.
- **Why the words matter.** The old body announces an end. The new one names the check first, so ready steps move
  before the conversation is replaced, and it says the work continues.

### 10.3 The first prompt, by role

- **Coordinator:** the new row `coordinator-renewal-first-prompt` (Table 7) reads: "Read your card with `ccrc-api card`
  and answer your probes with `ccrc-api probe`, then, in this same turn, take the next steps your card ends with and
  run your turn-close check before the turn ends." It is typed on every live mint, so a swap landing, a restart and a
  wake carry it as well as a renewal does. A landing that interrupted a turn also gets ccd's `RESUME_PROMPT` first, so
  it is pushed twice; both say continue, so that is harmless.
- **The re-nudge keeps its text.** The `renudge-card` act, typed at `carded`'s nudge point and after a failed first
  probe round, reads the same map today. After a failed probe, "take the next steps" is the risk §9.2 names, so the
  act is split from `first-prompt` and keeps the shared `renewal-first-prompt` (card and probes only) for every role.
- **Overlord:** `overlord-first-prompt` is unchanged; its continuation is the Overlord programme's.
- **Workers and reviewers: Later.** `FIRST_PROMPT_OF_ROLE` lists them only to be total over the roles. No generation is
  minted for them (`generationStart.ts#longLived`) and they have no renewal row, so `renewal-first-prompt` is never
  typed to them. A swap or a revival that interrupted their turn gets ccd's `RESUME_PROMPT`, "Continue from where you
  left off…", and a worker between turns is woken by its next mail, so momentum already reaches them. They come back here if a worker ever becomes long-lived.
- **Plain:** the same as workers; not long-lived.

### 10.4 The post-probe wake, and the failed walk's wake

- **A new machine action, `wake-if-work`,** on every edge into `active` after a start: `probing` to `active` on passed
  probes, `degraded` to `active` on a late proof, and a `back()` of a proven generation (a failure before the receipt's
  first half). A `back()` of an unproven generation is `degrade()` and carries no wake: its item reaches the operator.
  `generationMachine.ts` only names the action.
- **The decision is L1.** A pure `wakeOwed` beside `actsOfStep` (`renewalFeed.ts`) answers wake or a hold word from
  facts the generations lane gathers (L4). The act in `renewalActs.ts` only types, as that file's header requires.
- **The text** is a new `exact` row, `renewal-continue-nudge`: "Continue with the next steps your card ends with. If
  they all wait on the operator, say so in one line and stop." The second sentence is `idle-compact-nudge`'s guard
  against a session that ended its turn on a question.
- **It is owed only when all hold:**
  - the generation is still the identity's live one;
  - the session reads idle by `renewalDrain.ts#drainVerdict`, the filtered idle test `softRenewalMay` already uses
    (the hibernate lane's verdict, with the claimant, recency and bucket holds that always hold a coordinator set
    aside);
  - none of the idle nudge's holds stands: an open ask, a dialog, a turn open, a background task, and, for the
    compaction wake of §11.4, an operator's entry after the compaction (`operator-typed`)
    (`idlenudge.ts#IDLE_NUDGE_HOLD_MAP`, read through its own reader); and its kill switch, the marker named by
    `shared/switches.ts#IDLE_NUDGE_DISABLED_MARKER` (`idle-compact-nudge-disabled`), is absent;
  - no delivery to the session is queued, because the mail nudge is then the wake;
  - `readyStepsOf` does not read `held`, so a pause marker, a paused, done or abandoned programme, or an ended plan
    stops the wake;
  - the session made no ready-step move since the generation started (§2; §13's one reader of moves, with the scope
    the mint stored for this start in the start scope record, §13, so a step dispatched since, or a phase declared
    since, still reads as the move it is), so a first prompt that already resumed the work is not pushed again. A
    `wait:` mail, a call record, an item or a plan act on another ticket in the probe turn does not count, so
    housekeeping on a parked run, a follow-up filed for it included, never cancels the wake;
  - the block holds something to take: `resume`, a thread, a ready step that stands ready (`standsReady`, §3: its
    step-side word is null; `renewing`, `busy` and `limit` are coordinator-side, so the start's own suspension never
    hides a step from the wake), or a phase to declare (below). The wake reads no coordinator-side word at all, stored
    or live: it defers only through its own live holds above (the generation's liveness, idle by `drainVerdict`, the
    idle nudge's holds and kill switch, a queued delivery), which the revision 2 review round 4 states so that no
    reader takes the lane's suspension words for a hold of the wake;
  - no wake was recorded for this generation and edge. The record is durable, a notice keyed `wake:<genId>:<edge>`
    through the store's notice table, as the idle nudge's once-only record is, so a restart never types it twice.
- **A programme with no ready step and a gap.** When a bound programme's block holds no ready step and the
  programme row's `unsequenced` count is above 0, the wake still fires, at most once a generation across every edge and
  compaction (its notice keyed `wake:<genId>:phase`), with or without a current phase (`readyStepsOf`'s
  `hasCurrentPhase`), because under Q1 (§3.2) every unsequenced candidate is a gap. The typed text is the same row;
  the card's item 4 is what it points at. With no current phase (no phases, or every phase finished or empty) it asks
  for a phase declaration, the act that makes work ready, not a ready list; §13 counts these wakes. With a current
  phase standing it asks for the candidates that sit in no live phase to be phased. A candidate outside any active
  epic wakes it as much as one inside; `unsequencedActiveEpic` is reported for diagnosis and is no condition. When ready steps stand, the ordinary wake already points at the card, whose item 4 names the gap,
  so no second wake is typed.
- **Why not reuse the idle nudge's decider.** `decideIdleCompactNudge` is keyed to a compaction notice; this wake is
  keyed to a generation edge. That is a different trigger ("legitimately different", another clock and another key),
  so the wake gets its own decider and shares the idle nudge's hold vocabulary, its reader and its kill switch, never a
  copy of them.
- **The failed walk.** A proven `back()` returns a conversation that was told to write its handover note and was then
  left alone. The wake tells it to carry on. A `back()` from `draining`, before any ask, finds a busy or a working
  session and types nothing.
- **Through the existing port.** The act calls `SessionHost.deliver`, as the first prompt does, with the renewal
  sends' existing options (`holdIfAutoContinueArmed`, `refuseIfTurnRunning`), so it never types into a running turn or
  a limit-armed pane. `RenewalPrompt` widens to the new key, and `renewalWiring.ts#send` types it with its own
  `sendPrompt` call (a `CALL_SITES` row of `lane-draft-never-blocks.test.ts`).

| Option | For | Against |
|---|---|---|
| A typed row through `SessionHost.deliver` (recommended) | the first prompt's own route; it arrives on the idle turn that needs it | one more typed string, held by the injected-prompt census |
| A system mail to the session | idle-gated, durable, deduplicated by the mail lane | its first turn becomes fetch and ack, housekeeping that the turn-close check must then see through |
| Nothing: rely on the first prompt's "same turn" | no new act | a session that ends its probe turn anyway is the failure of §1.3, and a failed walk gets no first prompt at all |

*Table 16. The wake's carrier.*

### 10.5 What does not change

- Deliveries stay held from `draining` to `probing`; the card read and the probes still gate `active`.
- A hard renewal still asks for no note. Its successor's next steps come from the notes and the ready list.
- The checkpoint's rulings, the receipt and the deadlines are unchanged.

### 10.6 Ordering against #4799

`server/src/continuity/renewalFeed.ts`, `renewalActs.ts` and the renewal test files, the simulator sets among them
(`server/test/sim/renewalDeciderSets.ts`, `renewalActSets.ts`), are claimed by the run of #4799. Every part that edits
them waits until it lands: the coordinator's ask (§10.2, `RENEWAL_MAIL_OF_ROLE`), the first prompt's map (§10.3,
`FIRST_PROMPT_OF_ROLE`), the wake's decider, act and step mapping (§10.4), the rows compaction first removes (§9.1:
`renewalDeciderSets.ts` holds the coordinator's rows and a mutant whose text spans them), and the soft wait (§9.2). The
next-steps block (§10.1) and the `resume` field touch none of them and can go first.

## 11. Every wake carries the ready list

This section puts the ready list, or a pointer to it, on every surface that starts a coordinator's turn, inside each
surface's existing budget.

### 11.1 The ready list

`unattended.ts#readyStepsOf` is the pure ticket half of §3 (candidate, sequence, independence, under the
programme-wide holds). It answers each ready ticket with its key, its untrusted title and its phase, or `unmeasured`
with its reason, or `held` with the hold's word. The lane calls it inside Figure 1, and the card calls it at render
through U0's reader (`workMapFacts.ts#workMapFactsOf`). So the list a coordinator sees and the steps the lane ages are
one reading. A plan with no current phase answers no ready ticket and `hasCurrentPhase: false`: its candidates
come back `unsequenced` (those in an active epic with the `active-epic` sub-word), and the card shows item 4's phase line instead of a
list (§3.2, §10.1).

### 11.2 The carriers

| Wake | Carrier | Its budget | What it gains |
|---|---|---|---|
| any start (renewal, swap, restart, wake, `/clear`, a compaction's start) | the start anchor (`anchor.ts`, start form) | `ANCHOR_CARD_MAX_CHARS`, 1,500 | `ready N`, a number, in a coordinator-only part after the counts line, never inside `anchor.ts#counts()`, which the Overlord's delta form spreads. N is the ready list's length (`readyStepsOf`, the card's number of §3's two), so it matches the card the anchor points at |
| the next prompt after an automatic compaction | the prompt anchor | `ANCHOR_PROMPT_MAX_CHARS`, 600 | `ready N`, the ready list's length as in the start anchor, as a new coordinator-only part beside its canaries (the prompt form has no counts line); its pinned worst case moves |
| ccd's own `/compact` at a turn boundary | the continue nudge (§11.4) | one line | the same pointer as the post-probe wake |
| every card read | the card | 15k tokens, the next-steps block never trimmed by rank | the whole list (§10.1) |
| a renewal or a mint | the first prompt | one line | "take the next steps your card ends with" (§10.3) |
| probes passed, or a failed walk | the continue nudge | one line | the same pointer (§10.4) |
| a mail nudge | the inbox (`GET /api/mail/inbox` in `coord/routes.ts`, printed by `cmd_inbox` in `ccd/ccrc-api`) | its text | one footer line for a coordinator: "N steps stand ready; your card's ready list can name more while a run moves or the cap or a block holds". The route answers an additive field, `readySteps`: the standing-ready count (§3), the step-side words now (`stepWordsAt`) of the caller's bound programmes (`activeBoundProgrammesOf` filtered to the caller, never the open-run claims) counted by `unattended.ts#openUnsuspendedCountOf`, which applies `standsReady`. A coordinator-side word never lowers it, so a step in the first turn after a renewal, where the pass reads `busy`, is counted. It is the lane's record as of its last pass, never recomputed on every fetch and never a filter of its own; it is not `readyStepsOf`'s list, which the card shows (§3's two numbers). Absent for every other role; the client prints the line only when the field is present |
| a compaction | the coordinator's compact text | 600 characters (573 with the clause, measured) | "the act you were about to take and every ready step, and take that act next" |
| the lane's nudge | the `unattended:` mail (§6.3) | its body | the step, already |

*Table 17. Each carrier gains a count or a pointer inside its own ceiling. None grows the hook's pinned sum of 9,951 of
10,000 characters (Overlord §3.3.3), because each change sits inside a slot's own ceiling.*

### 11.3 What stays as it is

- **The typed mail nudge** (`mail-nudge`, "ccrc-mail: you have new mail.") stays one fixed line. Its echo needle and
  every session's parsing depend on it, and the inbox it leads to carries the count.
- **The Overlord's delta** (`DELTA_MAX_BYTES`, 300) is the Overlord's door process's; it is not a coordinator surface.
  The `ready N` parts sit outside the `counts()` it shares, so its text does not change.

### 11.4 The compaction

Claude Code's automatic compaction mid-turn continues in the same turn, so it needs no wake. ccd's own `/compact`,
typed at an idle turn boundary, starts no turn (§1.3), and under compaction first it is the common case. So the
continue nudge of §10.4 also follows a coordinator's ccd compaction: when the compaction journal
(`$REG/<id>.compactions`, read by `compactions.ts`) shows a new `manual` end and every condition of §10.4 holds, with
no ready-step move since that end in place of the generation's start (read with the scope the generations pass stored
for that end, §13), the lane types `renewal-continue-nudge` once,
keyed `wake:compact:<the journal line's time>`. A `manual` end is ccd's `/compact` or the operator's own (§1.3), so the
idle nudge's `operator-typed` hold applies: a user entry after the compaction types nothing. It is the same decider
with one more trigger kind, not a second nudge.

**Measure first: does ccd's own `/compact` read as `operator-typed`?** The hold has never run on a `manual`
compaction: `idlenudge.ts#isIdleCompaction` rejects `manual` before any hold is read. ccd types `/compact` itself, so
if Claude Code writes that command's echo into the transcript after the compaction boundary, the hold would read every
ccd compaction as an operator's entry, and the common-case wake would never fire. Nobody has read a real transcript
tail of a ccd `/compact` for this. So before any wave relies on the hold for a `manual` end, M2-3 opens with a
measure-first step: read one real tail, from the boundary to the next entry, and record where the echo sits. If it sits
before the boundary, or is not a user entry, the hold is used as it is. If it sits after, the compaction wake sets
aside exactly one user entry, the echo of the `/compact` ccd typed (its text is the command, at the journal line's
time), and reads `operator-typed` from the entries after it. D23 records the two answers. Either way the summary must keep the act in
flight. The coordinator's compact text (`compactText('coordinator', …)`) gains one thing to keep, appended inside the
coordinator's own argument and never in `COORDINATOR_KEEPS`, which the Overlord's text shares (Table 7). Measured: 496
characters today, 573 with the clause, under the 600 cap.

## 12. Plans say what is ready

This section answers Q1 and Q2 for the ready list, because §10.1 carries momentum without phases but cannot say what is
ready without them.

### 12.1 Q1: every plan fully phased (ruled)

| Option | Day one in the largest plan (238 not-started, no phases) | Against |
|---|---|---|
| A default order: every not-started ticket of an active epic, in plan order | 238 ready | the noise revision 1 refused: every backlog ticket an alert |
| Required phasing of the whole plan (**ruled by the operator, 2026-12-13**) | nothing ready until 238 tickets are sequenced | a large one-off chore for each programme, and a stale order after |
| One declared current phase (revision 2's recommendation) | nothing ready until the coordinator names the next steps in one phase; the rest stays unphased | needs one act per programme, which the next-steps block asks for |

*Table 18. Q1's options against the measured plan. The operator ruled required phasing (item 1146).*

- **The rule.** Every plan is fully phased: a live phase references every candidate (§3.1), through the existing phase
  doors (`plan phase-ref`). The current phase's tickets are the ready ones (§3.2). A candidate in no live phase reads
  `unsequenced` (counted, never ready) and is a gap: the card's item 4 names the count and the door, the phase wake asks
  for it once a generation, and R4 counts the starts while it stands (§3.2, §10.1, §10.4, §13). No door refuses an
  unphased ticket, and no wave adds a door: the requirement is the coordinator's, made visible and counted.
- **Meanwhile.** A plan with no current phase (unphased, or every phase finished or empty) has no ready step, and no
  consumer treats it as having one (§3). The lane counts its candidates as `unsequenced`
  (with the diagnostic subtotal `unsequencedActiveEpic`, Table 9b) and opens no episode for them. The next-steps block's last line says the plan has
  no current phase, the wake asks for one once a generation (§10.4), and the programme's resumption reads
  `unmeasured: no current phase`, so such a programme never scores a pass (§13). The turn-close check's step 3 gains
  "phase every unsequenced ticket, and declare the current phase if none stands". Notes and `resume` still carry
  momentum.
- **The chore.** The plans standing when the waves land are phased once by their own coordinators, each on its own
  plan, before U1's shadow record is read (U6): until then their candidates read `unsequenced` and the record counts
  them. No wave does it for them.
- **Next work is a ticket, phased.** The turn-close reference adds that the next build work goes into the plan as a
  ticket (`plan ticket-add`) and is placed in a phase in the same turn (`plan phase-ref`, op `add`), never only as
  ledger prose, because the ready list can carry only what a phased ticket carries.

### 12.2 Q2: a block that names a ticket, and the only way to say "this waits"

- **Recommended, as in revision 1:** one optional `ticketId` column on the call record's `block`, so "waits on X, wake
  me at Y" names a step, lapses like every block, and resurfaces if forgotten.
- **Made required, by reading:** inside the current phase, a ticket reads not ready only if it was carried or a live
  block names it. Every other `not-started` ticket there is ready. Nothing new refuses at a door; the requirement is
  that no other record says "waits".
- **Against carry-only:** a phase is a stage, not a dependency. **Against a per-ticket `after` field:** a second
  dependency mechanism beside the call record, with no wake and no lapse.

## 13. Acceptance: resumption

This section adds the measure the brief asks for: does a coordinator act after a start while work is ready, and does
it end turns with ready work.

| Measure | Definition | Reported by |
|---|---|---|
| R1, time to resume | from a generation's start (renewal, swap landing, crash restart, wake) or a compaction's end, to the coordinator's first ready-step move in that programme before the session's next start, counted only when the ready count recorded at the start (below) was not 0. A start with a count of 1 or more and no move before the next start is its own share, "no move before the next start": a failure, counted and never dropped. A row with no next start and no move 24 hours after its start (an idle session, a hand-over, an ended programme) is reported as censored, with its age, never as a pass and never as resumed | start kind: renewal against compaction first, then swap, restart, wake; each with its "no move before the next start" share, its censored rows, and its rows whose next start came within 2 minutes, shown apart so a burst of restarts is visible |
| R2, turns ended with ready work | turn ends of a coordinator where at least one ready step of the programme stood ready at the turn's start (`standsReady`, §3), and the turn made no ready-step move between its start and its end, with the scope stored at its start (below). A recorded explanation (a carry, a block that names a ticket) is itself a move, so "explained" needs no reader of its own. A step handed over to the operator by an item stays ready and is counted, as the lane counts it, though the contract lets that turn end (clause 7 under option C: the step no longer waits on the coordinator); so R2 is read beside the open items that name a step | per coordinator per day; a lower bound on the turns seen, each judged on its start's scope, approximate in two named cases (below) |
| R3, health beside them | the share of compactions with `steered` and `served`, and probe passes after each start kind (M13) | start kind |
| R4, programmes with no current phase, and the other unmeasured starts | a coordinator's starts while a bound programme has no current phase and a candidate is left (§3.2; with no candidate left it has no work and reads `read`, count 0, Table 9b): its R1 and R2 read `unmeasured: no current phase` and count toward neither, and the card says so (§10.1 item 4); counted here instead, with the phase-declaration wakes typed (§10.4) and the time from the start to the first phase declared, read from the plan act record (kind `phase-declared`). Beside them, because every plan must be fully phased (Q1, §3.2), the starts while a current phase stands and candidates sit in no live phase (`unsequenced` above 0 at the start): these stay measured in R1 and R2 and are counted here only as the gap, with its size at the start. Starts and spans unmeasured for any other cause are reported here by their word, never as zero | per programme; per unmeasured word; the phasing gap per programme |

*Table 19. The resumption measures. A ready-step move (§2) acts on a step the span started with: a run opened holding
one of its tickets or its dispatch, a plan act on one of them in the plan act record (a reference added or removed, a
carry, a ticket closed or dropped, its epic dropped), a phase declared only in a span that started with no current
phase, and, once U4 lands, a block that names one of its tickets. An act on another ticket, such as a follow-up filed
for a parked run, is not a move. Mail of any kind (`wait:` mail and mail to a worker or
reviewer included), call records of any other kind, items, acks, notes, work-state updates, probes and card reads are
not, so the §1.1 shape (touch the parked run, end the turn, a ready step waits) reads as not resumed in R1 and is
counted by R2. One store reader answers "the first move in this programme between t and the next start" for a
session, and §10.1's lead rule, §10.4's wake and R1 and R2 all call it, each with the scope stored at its span's start
in the start scope record.*

What each needs that is not readable today:

- **Generation starts by kind.** `continuity_generations` rows on the server; no read door exposes them. The measure
  reads them through the store inside its own lane, never a new door.
- **A compaction's end.** `$REG/<id>.compactions` through the agent, as `compactions.ts` already reads it. Readable.
- **The first move, and the plan act record it needs.** A run opened holding a ticket and its dispatch are run rows
  and events, readable by session today (`runs.claimedBy`, `openedAt`, `dispatchedAt`). Plan acts are not:
  `plan_phases` has no time or actor column, a removed reference is deleted outright, and a carry keeps `carriedAt` but
  no session (`planStore.ts#writePhaseRef`). So M1 adds a small plan act record, `coord_plan_acts` (time, session,
  programme, kind, ticket, epic), named apart from the Linear migration's `linear_migration_moves` in the same store,
  and written in the same transaction by the plan door's existing writer of each act, only when its statement changed
  a row (a guarded `markTicketDone` that matched nothing, or a reference insert that conflicted, writes none):
  `planStore.ts#applyPlanChanges` for a phase declared, a reference added, a ticket or epic dropped; `writePhaseRef` for
  a reference added or removed and a carry, its programme read from the phase's own `plan_phases.program` in the same
  transaction; `markTicketDone` for a ticket closed. Each fact keeps its one writer, and the record is a second row of
  the same write, not a second mechanism. The kinds are `phase-declared`, `ref-added`, `ref-removed`, `carry`,
  `ticket-done`, `ticket-dropped` and `epic-dropped`; U4 adds `block-ticket`, written by the call record's own writer
  in the same transaction, if Q2 is answered so.
- **One reader of moves, scoped to the span's steps.** `firstMoveSince({ session, program, from, until, scope })` in
  `coord/planActStore.ts` reads the plan act record with the run and dispatch rows, strictly after `from` and before
  `until` (the session's next start, or none). `scope` is the set the span started with, built by
  `coord/moveScope.ts#moveScopeOf` (pure, added by M1): the tickets that stood in the ready list or held an open
  episode at `from`, and whether the programme had no current phase with a candidate left. An act counts only when its
  ticket is in the set (an `epic-dropped` act when one of the set's tickets belongs to that epic, which the reader
  matches through the ticket's own `epicId`); `phase-declared` counts only when the span started with no current
  phase. M1 writes the plan act record, the reader and `moveScopeOf`; the scope a reader passes is the one stored at
  the span's start (next bullet), never rebuilt from the current ready list (revision 2's review rounds 3 and 4).
- **The scope, stored once at the start.** The ready list at a past time is stored nowhere (`plan_phases` has no time
  column), and a scope rebuilt from the current list loses a step dispatched since, or a phase declared since. So each
  start stores its scope once, in the start scope record `coord_start_scopes` (session, programme, start kind, `at`,
  the tickets, `noCurrentPhase`, `readyRead`, `scopeReadAt`), written through `unattendedStore.ts#noteStartScope`, and
  every reader of moves reads it there by the start's key (`startScopeOf`) and never recomputes it. The key's two
  parts are derived in one place, the L1 function `moveScope.ts#startKeyOf`, from what the writer has: `at` is the
  start's time as its writer reads it (at a mint the generation's start, the mint's `startReportedAt`; at a compaction
  end the journal line's time; at a turn's start the marker's `turnAt`), and the start kind comes from the mint's
  outcome (`renewed` reads `renewal`, `swapped` `swap`, `crashed` `restart`, `woken` and `woken-elsewhere` `wake`,
  `cleared` `clear`, any other `unmeasured`), or is `compaction` or `turn`. Every writer and every reader of the record
  calls it and none rebuilds the pair, so a writer and a reader cannot pick two keys for one start (revision 2's review
  round 5). It is written:
  - **at a generation's mint**, by the generations lane at `coord.mintGeneration`'s two call sites when the answer is
    ok, once per bound programme: the union of the ready list as `readyStepsOf` answers it at the mint and the episodes
    open at the mint (`stepWordsAt`, every word), with `noCurrentPhase` from the same reading, `scopeReadAt` equal to
    `at`. M2 writes it, because M2 owns the mint path in `generationsLane.ts`;
  - **at a compaction end**, by the same generations pass when it first reads the journal line (the pass already
    reads every session's journal, `GenReadings.compactions`): the episodes open at the line's time from the step-side
    history, and the ready list as read at that pass, so its `scopeReadAt` is the pass's time, not the line's. The
    ready half of a compaction row is therefore an approximation, off by the gap between the line and the pass (one
    generations poll while the journal reads, longer after a failed read); the row names that gap (`at` against
    `scopeReadAt`), and only compaction and turn rows carry one;
  - **at a turn's start**, by the unattended lane (A1), when a pass first reads a coordinator's marker on a `working`
    line with a new `turnAt`, the same way: the episodes open at the `turnAt` and the ready list as read at that pass,
    the gap named. A `working` line read late approximates, and a turn shorter than a pass may leave no `working` line
    for any pass to read, so that turn has no scope row of its own (R2's fallback, below). No turn end writes a scope
    row.
  A ready list that reads unmeasured at the write stores the episode half only, with `readyRead` naming the word, and
  a span whose scope reads so counts toward neither R1 nor R2 (`scope-unread`). A start with no stored scope (one
  minted before the record existed) counts no move. R1's lead rule, §10.4's wake and A1 all read this record, so the
  answer never depends on when it is asked (revision 2's review round 4).
- **Closing a step is a move.** A ticket closed (`plan ticket-done`) or dropped, or its epic dropped, takes a ready step
  out of the list as surely as a dispatch does. Counting it keeps R1 from leaving a generation unresolved when its first
  act closes the only ready step, and R2 from counting a turn that closed one while another stood. The wake and the
  next-steps rule read the same move, and nothing then stands for them (Table 5's progress and this move agree).
- **Why this is not D-7334's last move.** `runLastMoves` and `lastMoveAt` (D-7334) answer "when did this run last
  move", per run, and count the coordinator's mail naming the run, because there the question is whether someone is
  looking after a run. A ready-step move answers "did this session act on its ready work", per session and programme,
  and counts no mail, because a mail to a parked run is exactly the §1.1 shape that leaves a ready step waiting. The two
  are legitimately different questions with different inputs, so neither reader serves the other, and neither is
  widened to.
- **The ready count at the start, recorded at the mint.** Recomputed later it would be wrong, and recorded on the
  lane's next pass it would be biased: the stall pass runs every 60 seconds (`laneSchedule.ts`), and a coordinator
  that moves its step before that pass would read a count of 0 and drop out of R1, so R1 would sample only slow
  resumptions. So a generation's rows are written at the generation machine's own mint, the generations lane's
  `coord.mintGeneration` at its two call sites (the batch mint and a first mint), in the same pass, only when that
  answer is ok (a `superseded` answer mints nothing and writes no row), one row per bound programme
  (`activeBoundProgrammesOf` filtered to the session), with the count of that programme's episodes that stood ready at
  the start (`openUnsuspendedCountOf` over `stepWordsAt(programs, at)`, §3), and the scope the same mint stored (the
  union of the ready list and the episodes, never the episodes alone). A swap landing while the coordinator is
  limited counts its ready steps, because `limit` is coordinator-side. A compaction end has no machine edge, so the
  generations pass records it when it first reads the journal line, in the same pass and transaction as its scope row,
  counting the step-side words in force at the line's time from the history (Table 9c), never from the pass's live
  reading, so a move before that pass does not drop it and the two start kinds are sampled the same way. Only the
  scope's ready half is read late, and the scope row names that gap.
- **Which compaction ends are new.** A journal line is new when its time is after the last pass that judged this
  session's journal: the newest compaction row the start scope record holds for the session, or, with none, the
  generation's start. Every line the pass reads gets a scope row, even while the stall watch is disabled, so this
  cursor never skips a line and never counts one twice. A line first read while the stall watch is disabled lies
  inside the disabled span: it bounds the rows before it and writes a bound-only row (no count, `unmeasuredWhy`
  `stall-watch-disabled`), never a counted one.
- **A journal that cannot be read.** A pass whose read of the whole journal is unmeasured (`compactions` reads
  `unreadable`) marks the session's open rows (no `untilAt`) `unmeasuredWhy: compaction-unread`, since an end it
  cannot see may bound them, and no `firstMoveAt` is filled for a row that carries a word. A line whose time cannot
  be read does the same. Both are conservative: a passing failure loses a row to R4's report, never adds a pass.
- **The mint is gated, and asks why it cannot measure.** The generations lane writes no counted start row while the
  stall watch is disabled, as the one stall settings resolver answers it (`FleetWatcher.stallResolveNow`'s arming,
  `disabled`: the `stall-watch-disabled` marker or a level of Off chosen in Settings), bound through the generations
  pass from the tick's registry listing, so no count is taken from episode rows the lane stopped keeping. It writes a
  bound-only row instead (no count, `unmeasuredWhy: stall-watch-disabled`), so a row recorded later still finds its
  bound. A pass handed no listing cannot read the marker, and writes a bound-only row with `stall-watch-unread`.
  Otherwise it asks one L1 function,
  `unattended.ts#resumptionUnmeasured(row, gapMs, now)`, per bound programme, from that programme's stored row: the
  last judged pass's reading (`lastReading`, Table 9b) and its `lastUnmeasuredWhy`, and how old `lastJudgedAt` is
  against `gapMs` (the stall pass's `STALL_CLOCK_GAP_MS`, handed over as an argument, as the stall pass hands it to the
  lane). It answers null (measured) or a word: §3.9's cause words as the lane recorded them (`in-place-run`,
  `no-judged-input`, `no-plan-store`, a failed read's name), `no-current-phase`, or `no-recent-pass` when the
  programme was not judged within `gapMs`. A row carrying a word counts toward neither R1 nor R2, and R4 reports it.
- **One writer module.** Every row of the new table, `coord_unattended_resumption` (session, programme, kind `start`
  or `turn-end`, start kind, time, the ready count (null on a bound-only row), the next start's time `untilAt`,
  `unmeasuredWhy`, for a start the first move's time, and for a turn end whether it `counted`), is written through
  `unattendedStore.ts`, its one writer module, which also writes the start scope record. Its scope is not a column:
  each row reads it from the start scope record by its own key. The writers: `openResumption` at the mint and, on the
  generations pass, at a compaction end, bound-only rows included, which sets the bounds both ways in the same
  transaction (next bullet); `noteFirstMove`; `noteResumptionUnmeasured`, the writer of `unmeasuredWhy` after the
  start, a compare-and-set from null, when a pass inside the row's span reads the programme unmeasured, or the journal
  cannot be read (`compaction-unread`); and `noteTurnEnd`. The keys carry the programme: a start is unique on
  `(session, program, startKind, at)`, the pair from `startKeyOf`, and a turn end on `(session, program, at)`, its
  `at` the marker line's `stopAt`, so a coordinator bound to a phased
  and an unphased programme keeps two rows. No hook path and no other module writes it.
- **Bounded by the next start, whatever the order of recording.** A start's span ends at the session's next start by
  `at`. A row can be recorded after a later one (a compaction line read late, a mint recorded before an older line), so
  `openResumption` keeps the bounds true both ways in one transaction: the new row's `untilAt` is the smallest later
  `at` among the session's start rows (null when none is later); every earlier row whose `untilAt` is null or later
  than the new `at` has it lowered to the new `at`; and a `firstMoveAt` filled at or past a row's new bound is cleared,
  so the lane fills it again inside the new span. Bound-only rows take part, so a gated start bounds its neighbours
  though it counts nothing. `noteFirstMove` fills `firstMoveAt` only with a move `firstMoveSince` found before
  `untilAt`, and never on a row that carries an unmeasured word, so a later generation's move never resolves an
  earlier start, and renewal against compaction stays a clean comparison. A row with a count of 1 or more, `untilAt`
  set and no `firstMoveAt` is read as "no move before the next start", its own share of R1, and is never dropped as
  open. A row with no `untilAt` and no `firstMoveAt` 24 hours after its `at` is reported as censored, with its age.
  "Earlier" always means earlier by `at`, never by insertion order (revision 2's review round 4).
- **Turn ends, a lower bound.** The turn marker keeps only the newest line (`$REG/<id>.turn.json`), so a turn end is
  seen only by a pass. The stall pass already reads each coordinator's marker, once a pass. The marker's `at` moves on
  every line (`working`, `done`, `failed`, `restart` and `clear`; only `loop` keeps it), so the lane keys on the
  line's kind, not on `at`: a turn end is a new non-null `stopAt` read on a `done` or `failed` line of the session, and
  it writes one turn-end row per coordinator and programme, keyed on that `stopAt`. A `working`, `restart`, `clear` or
  `loop` line writes no turn-end row; a `working` line with a new `turnAt` writes the turn's scope row instead (above).
  The turn's start is the ending line's own `turnAt`. Its scope is the `turn` row stored at that `turnAt`; only when
  no such row exists (no pass read the `working` line) is it the fallback, the newest scope stored for the session and
  programme at or before the `turnAt` from a mint or a turn, so a turn after a renewal is judged on the new
  generation's scope, not on the turn before it. An ending line with no `turnAt` (an older hook's line), or no scope
  at all, counts nothing. The turn counts (`counted`) when at least one step of its scope stood ready at the turn's
  start (`standsReady` over the step-side words at that time; a coordinator-side word such as `busy` never lowers it),
  the scope's ready half was read (a `scope-unread` scope counts nothing), the programme read no unmeasured word, and
  `firstMoveSince({ from: the turnAt, until: the stopAt, scope })` found no move. So a turn that closed one ready step
  while another stood is a turn that moved, because the closed step is in the scope taken at the start, not at the
  end; and a step that became ready between turns is in the next turn's scope, because that scope is read when the
  turn starts, not when the turn before it ended. R2 is a lower bound on the turns that ended with ready work: a turn
  is lost, never invented, when several turn ends fall inside one 60-second pass (only the newest line stands), when
  a later line overwrites a `done` before a pass reads it, and when its line carries no `turnAt` or it has no scope.
  Whether a counted turn moved is judged on an approximate scope in two cases, which can count a turn that moved as
  one that did not: the ready half is read at the pass that first saw the `working` line, not at the `turnAt` (the
  row names the gap), so a step made ready and taken inside that gap with no open episode at the `turnAt` is missing
  from it; and a turn judged on the fallback scope misses whatever became ready after that scope was stored. U6
  reports a fallback turn apart: no `turn` row stands at its start. Turns that end on the wake's own "say so and
  stop" are counted, because they are turns with ready work the coordinator did not take; the operator reads them
  beside R1.
- **Where the lane is blind, the measure says so.** While the stall watch is disabled (the marker, or Off in
  Settings) the unattended lane does not run and the mint and compaction ends write bound-only rows, so the
  measure counts nothing for that span. The reading reports the span from the programme rows' `lastJudgedAt` gaps as
  `unmeasured: stall watch disabled`, never as zero. Every other cause reaches the row through
  `resumptionUnmeasured` at the start, or `noteResumptionUnmeasured` during its span: an open in-place run reads
  `unmeasured: in-place-run`, each of §3.9's other causes reads its own word, and a programme with no current phase
  while a candidate is left reads `unmeasured: no-current-phase` (R4).

**Targets, as starting values (judgement), and why.** R1 after a renewal no worse than after a compaction, and R2
halved within two weeks of the momentum waves landing. The first target compares the two start kinds the
recommendation (Q4) trades: if compaction first is right, a renewal, now the rare path, must not resume worse than the
common one. A fixed time target would be a guess with no baseline, because the share of renewals among starts and their
resumption are unmeasured today (Table 1b). The second is relative because R2's absolute level is unknown until the
lane records it, and halving within two weeks is large enough to tell from noise at the fleet's turn rate and short
enough to act on before U5's live decision. Either can be set again once U6 reports the first readings. The "no move
before the next start" share is inside the first target's "no worse": it is a failure of R1, so a renewal that leaves
more starts unmoved before the next one reads worse, even with a fast median. Censored rows are reported beside it and
are in neither side of the comparison. The measure records in shadow and is read with the lane's record in U6.

## 14. Decisions

Each decision is marked Agreed when it follows from a ruling or from the code, and Open when it waits on the operator.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | Items and waits as holds | any blocking item holds (coord-ball, §8.3); only programme-scoped ones; none | none for r1 and r2: clause 21 says a parked thread never parks the programme, and the brief says a scoped item never holds (D-9588); r3 holds while the operator owes anything | Agreed |
| D2 | The shadow record | `run_events` rows; run-less log lines (A6 R10); feed rows alone; tables plus feed lines | tables plus record-only feed lines (three tables since revision 2's review round 3: the episodes, the programmes and the step-side history): the lane is run-less, a log line is not countable, and an episode needs a stored start, a closed state and a gap stamp (D-9589) | Agreed |
| D3 | The switch | stall levels and `stall-watch-w2-live` (§8.3's arming); a new marker; a Shadow lanes row | a Shadow lanes row with its floor from the first merge, as `stall-produced` did, gated until delivery exists; it stays shadow while other rungs are live (D-9590) | Agreed (gate: ruling, review round 2) |
| D4 | Where the age lives | the coordinator's exchange or turn clock; the step's episode | the step's episode, stored at open, ended only by §4.1's list: progress, a hold, a changed coordinator, a not-ready reading, a gap past 24 hours | Agreed |
| D5 | Subjects | open-run claimants; programmes with an open run (`lifecycleOf`); stored state `active` with a bound coordinator | the stored state and binding, so a programme with no open run is covered, plus every programme holding an open episode, so the state holds are reached | Agreed (ruling, review round 2) |
| D6 | A stall arm, a change to coord-ball, or a lane | a new `StallArm`; change coord-ball; a lane of its own | a lane: an arm ripples through `stall.ts`'s total records, the arm census and the practice triggers, and reads the stall ladder | Agreed |
| D7 | Programme edges | an open edge holds; ignored | ignored for r1 and r2 (an edge names no step); a `needs-decision` edge holds r3 | Agreed |
| D8 | Moving runs | any `working` run holds (coord-ball); none holds; the produced clock's start; facts only the worker's work moves; a moving run ends the episode or suspends it | the worker's own facts, read per run: marker `producedAt`, a turn in progress (a `working` marker under a busy live word, under a 2-hour ceiling, read in the order marker, ceiling, live word), tip first-seen, the run's own dispatch. Clause 21's "children hold the work", never a state word, a re-advance or the r1 floor. A moving run suspends an open episode and never ends it, so a spurious sighting costs 30 minutes of delay, and a turn in progress as long as the turn, under 2 hours | Agreed (suspend: ruling, review round 2; the turn fact: ruling, review round 3; the marker first: ruling, review round 4; the ceiling before the live word: ruling, review round 5) |
| D9 | Blocks | a programme block ends the episode; suspends it; suspends it up to a ceiling | suspends, with a 10-minute grace after it lapses, and stops suspending after 24 hours of block time per episode | Agreed (ruling, review round 1) |
| D10 | Thresholds and pacing | coord-ball's 20 and 30 minutes; 30, +60, +4 h with one mail per coordinator per pass | 30, +60, +4 h; one digest per coordinator per pass, oldest first, others counted and marked; 30 minutes clear of any watch notice | Agreed (ruling, review round 1) |
| D11 | The Live floor | one shared count; a per-lane count of episodes; a per-lane count of would-be mails across programmes and days | 20 would-be r1 mails (distinct digests) from 3 programmes over 3 days, read per lane through `laneRecordCount` at the two doors that can arm the row, the span a separate fact named in the refusal, landed with the row | Agreed |
| D12 | The lane's inputs | the lane gathers its own; the judges hand theirs over through a seam; programmes the judges build nothing for read unmeasured | the seam: the judges fill `UnattendedJudged`, keyed by run id, and the same pass fills a bound coordinator's session input before the orphan arm's early returns; the lane gathers nothing the pass already built | Agreed (rulings, review rounds 1 and 2) |
| D13 | Failed-run tickets | ready for r1; with the retry path | with the retry path, recorded as `failed-retry` with its count | Agreed (ruling, review round 1) |
| D14 | Unphased plans (Q1); amended in revision 2 | nothing measured; active-epic tickets nudge; active-epic in shadow only; a default order; required phasing; one declared current phase | ruled by the operator on 2026-12-13: required phasing, and the phase wake keys on the total `unsequenced` count, the active-epic subtotal staying for diagnosis. The current phase makes its tickets ready, as before; a candidate in no live phase reads `unsequenced`, never ready, and is a gap to close, not a resting state: the card names the count, the wake asks for it once a generation, and R4 counts it; with no current phase the programme's resumption reads unmeasured (§3.2, §12.1, §13) | Ruled (operator, Q1, item 1146) |
| D15 | A step-scoped dependency (Q2); amended in revision 2 | carry to a later phase only; a block that names a ticket; a new per-ticket `after` field | recommend: a block that names a ticket, one optional column on the call record, and the only record besides a carry that says "this waits" (§12.2) | Ruled as recommended (operator, Q2, item 1147) |
| D16 | Layer 1's home (Q3); amended in revision 2 and in its review round 1 | references only; clauses 7 and 19 reworded with growth and a ratchet change; clauses 7 and 19 reworded byte for byte neutral; a new clause 26 | recommend: clauses 7 and 19 reworded byte for byte neutral (option C, measured +0 and +0), the procedure in references, because a compaction keeps only the contract and C moves no ratchet; option B (+47, a raise to 16,992 and a list that widens R4 and R5) only as the fallback (§5.3, Table 6b) | Ruled: option C (operator, Q3, item 1148) |
| D17 | Compaction or renewal first for a coordinator (Q4) | keep C39; compaction first with renewal for hard triggers and a failed probe; compaction first behind a health gate | recommend: compaction first, the compact point 10 points below the hard cap, `two-compactions` and `compaction-refused` off the coordinator's rows; amends the Overlord spec (§9.1, §9.5) | Ruled as recommended (operator, Q4, item 1144) |
| D18 | The health gate on compaction (Q5) | gate on history and the graph card; gate on history only; record, do not gate | recommend: record both facts on every compaction, gate on neither: a compaction never loses more than a renewal, and measured, the gate would be shut (§9.4) | Ruled 2026-12-14 (item 1145): record both, gate on neither |
| D19 | Soft renewals while ready work waits | no wait; every soft row waits; chosen rows wait, bounded | `wave-boundary` and `new-install` wait while an unattended episode is open and stands ready (`standsReady`: its step-side word is null; a coordinator-side word, `renewing`, `busy` and `limit` included, defers the nudge and never the count; review rounds 3 and 4), at most 2 hours, read before the on-schedule early start; `probe-failed` and the hard rows never wait (§9.2) | Agreed (judgement; follows the brief) |
| D20 | Where the next steps live | in the first prompt's text; in the handover mail; a card section | the card's last section, assembled by the server from `resume`, threads, notes and the ready list, on every card, never trimmed by rank (§10.1) | Agreed (judgement; follows the brief) |
| D21 | The handover note and its ask | unchanged; a `resume` field only; `resume` and a reworded ask | both: `resume` (500 characters, optional on the wire), and a coordinator ask that names the check and says the work continues (§10.2) | Agreed (judgement; follows the brief) |
| D22 | The first prompt by role | one shared row; a coordinator row; rows for workers and reviewers too | a coordinator row that continues in the same turn; workers and reviewers Later, because they get no generation and ccd's resume prompt already continues (§10.3) | Agreed (judgement) |
| D23 | The wake after the probes, and after a failed walk | nothing; system mail; a typed row through `SessionHost.deliver` | a typed `renewal-continue-nudge`, decided in L1 (`wakeOwed`), once per generation and edge by a durable notice, on every edge into `active` after a start and after ccd's compaction, only on an idle session with a step that stands ready, a carried act or (once a generation) a phase to declare when there is no current phase, no hold, the operator's own entry after a compaction held, no queued mail and no ready-step move yet (§10.4, §11.4, Table 16). The `operator-typed` hold on a `manual` end is measured first (§11.4): if ccd's `/compact` echo lands before the boundary, or is no user entry, the hold is used as it is; if it lands after, the compaction wake sets aside that one echo and reads the hold from the entries after it, and without that the common-case wake would never fire | Agreed (judgement; the move reader and the phase wake by ruling, review round 1; the measure-first step, review round 2) |
| D24 | The ready list on wakes | the card only; every typed line; counts on anchors, the list on the card, a footer on the inbox, a clause in the compact text | the last, each inside its existing ceiling; the typed mail nudge unchanged (§11.2) | Agreed (judgement; budgets measured) |
| D25 | Acceptance | the lane's shadow record only; resumption measures beside it | R1 to R4 of Table 19, in shadow, read in U6: R1's count recorded at the mint per programme from the step-side words at that time, gated by the stall settings resolver's `disabled`, and bounded by the session's next start, with "no move before the next start" its own share and censored rows apart; R2 a lower bound; a ready-step move as the only act, scoped to the steps the span started with, that scope stored once at the start in the start scope record M2 adds, plan acts read from the plan act record M1 adds; R2's scope taken at the turn's start; a programme with no current phase and a candidate left, a disabled stall watch, an in-place run and each of §3.9's causes read unmeasured by word (§13) | Agreed (follows the brief; the act, the baseline and the unmeasured spans by ruling, review round 1; the record, the bound and the keys by ruling, review round 2; the sides, the scope and the censored rows by ruling, review round 3; the stored scope, `limit`'s side, R2's turn start and the two-way bound by ruling, review round 4) |

## 15. Testing and proof

This section lists what proves each part: the release gate, the deciders' cases, the mutants each guard needs, and the
pins of layer 1, with revision 2's tests last.

- The release gate of §8, red by behaviour on `main`, driven through `FleetWatcher.sweepStalls` and run with
  `ccrc test`. C14 is in the gate as an expected failure until the live wave.
- The fill's characterisation case (§6.1), green on `main` before the fill and unchanged after.
- L1 decider tests, one case per condition:
  - every branch of Figure 1;
  - every row of Tables 2 to 5, 5a and 8;
  - every §3.1 eligibility filter: automatic ticket, follow-up, source, started with no run, failed retry, epic state,
    upkeep and fleet;
  - the digest's order and count.
- A mutation for every new guard. TypeScript mutants run by the programme's recorded practice (D-7400; the 2026-11-09
  history plan's "How a mutant runs"): copy the file and take its sha256, make one in-place edit, run the named case
  under `ccrc test --`, then restore from the copy and check it with `cmp` and the sha256. The coordinator references'
  `mutation-run.py` mutates Python only. Required:
  - each hold, and each of the nine suspensions (busy, dialog, queued mail, coordinator-unmeasured, limit, renewing,
    moving, cap-full, block), and each word stored on the wrong side (a coordinator-side word written to `stepWord`
    reds the count cases whose coordinator reads `busy`, `coordinator-unmeasured` or `limit`);
  - the moving run made to end the episode again (the old `held:moving`);
  - the turn in progress: the fact dropped (C27 reds), the ceiling dropped (C28 reds), the ceiling moved off 2 hours
    (the decider's boundary cases at 1:59:59 and 2:00:00 red it either way, and C28 reds a raised one), the live-word
    half dropped (C29 reds), the live word read before the marker, so a dead worker's run reads unmeasured (C29a
    reds), the live word read before the ceiling, so a crashed worker's run reads unmeasured (C29b reds), a `working`
    view with `turnAt` null read as moving, and `unknown` mapped to busy (the decider's marker-first table reds both),
    the raw `waiting` word read only through `turnWordOf` (the decider's `waiting` row reds), the ceiling or the order
    decided outside `turnFactOf` (its boundary cases and turn table red), and `longTurn` never carried to the
    readiness reading (C28 reds);
  - the cap fact: a decider that folds cap `unmeasured` into `room` (the decider's cap case reds), the wiring
    answering `room` for a throwing read, the wiring reading the unarmed count while `cap-counts-working` is Live
    (the wiring's `freedSlot: true` assertion and the wiring-level store case red), the armed reading taken under the
    cap (the wiring's `room` case reds), `freedSlot` dropped from the `full` fact (the wiring's armed `waiting` case
    reds), the lane or wiring calling `admitFreedSlot` (the wiring's spy reds), and
    `capFullFreedSlot` never written (the store case, and the wiring case where a pass with `freedSlot` set writes the
    column, red);
  - the fill's read block answering an entry for a row whose mail read fails (the fill case reds);
  - a rung flag or `contextAtR1` carried per call instead of per episode (C19's variant reds);
  - a rung recorded `live` while the row is gated (C31 reds), the blocking grace counted from anything but
    `lastBlockedAt` (C9 reds), and `rungsInLongTurn` never written (C28 reds);
  - each end of §4.1 dropped: the not-ready ending, the gap ending; and an unmeasured reading made to end an episode;
  - the fill removed; the runs map keyed by session (each run reading the primary's dispatch time);
  - each "never counts" row: a mutant that lets a handover note, an ack, a same-session rebind or a programme block end
    or restart an episode must go red;
  - each moving term read wrongly: the state word, a reply, a re-advance, the r1 floor;
  - a scoped fact read as programme-wide;
  - the carried-out check, the empty-phase skip and the carried-only phase;
  - each eligibility filter;
  - the once-only rung mark, the digest's order and count, and the ceiling;
  - the `unattended:` prefix's record-only push, and the mail hold;
  - the per-lane floor, the floor counting marks instead of digests, the span's short case read as met, a lane with no
    reader answered 0, the refusal's `detail` dropped at the answer seam (the route-level case reds), the row's gate
    dropped, the escalate and operator-owed gates on r3;
  - the lane's call moved before the `stall-watch-disabled` return;
  - the census guards: a forbidden import added to the lane, a `flowShadowSends` call put back at a door, and a second
    definition of a vocabulary word.
- §6.7's import census on the lane and the decider.
- Layer 1: pins for the new reference file's key sentences and the added resume sentences. Under Q3's option C
  (recommended), exactly three pinned texts of the skill change: clause 7's and clause 19's literals in
  `coordinator-skill.test.ts`'s `CONTRACT`, and its third clause-19 `toContain`, each moved to Table 6b's wording; the
  routing matrix's coordinator sentence follows, unpinned, in both its homes (the matrix and the 2026-09-14 spec's
  row), so `routing-references.test.ts` stays green; the installer's `REQUIRED_REFS` gains `turn-close.md`, which
  `wrapper-roster-fixture.test.ts`'s I8 case reads. The other census suites (`coordinator-skill-autonomy`, the
  routing references) and the size ratchet stay green with no edit, since SKILL.md's size is unchanged (25,825
  bytes) and the contract still ends at 16,945. The first-prompt and compact-text pins of Table 7 move with their rows.
- Shadow observation before Live: the floor met; the "moved anyway" share, the context at r1 and the programme counts
  read and reported.
- Revision 2, each red first, with a mutant per guard:
  - **the momentum release gate** (M2's first red test, through the renewal lane's public pass with only the clock and
    the host faked): a coordinator with a ready step and a live note renews soft. The fresh conversation's typed first
    prompt carries the continuation, its card ends with Next steps naming the note's `next` and the ready ticket, and
    once its probes pass and it reads idle, one `renewal-continue-nudge` is typed and no second. A variant fails the
    walk after the ask: a proven `back()` types one nudge, and an unproven one (`degrade()`) types none. A late proof
    types one. On `main` none of this is typed (red by behaviour). Variants that type nothing: a queued delivery, an
    open ask, a pause marker, a ready-step move already made in the probe turn, only steps with a step-side word and no carried
    act, and a restart after the wake (the durable notice). Variants that still type one: a `wait:` mail, a call
    record, an item or a follow-up filed on another ticket in the probe turn (none is a move), a step whose only word
    is coordinator-side (`renewing`, or `busy` in the first turn), and a programme whose block holds no ready step and
    whose `unsequenced` count is above 0 (the phase wake, once a generation, with or without a current phase, and for
    a candidate outside any active epic as much as inside one), a plan whose phases are all finished with a candidate
    left included. Mutants: each of those conditions dropped in turn, the move reader widened to mail or calls or to
    tickets outside the scope, the phase wake keyed on "no phases", the phase wake keyed on `unsequencedActiveEpic` instead of
    `unsequenced`, `standsReady` reading a coordinator-side word as
    holding, the block left off the card;
  - **the compaction wake**: a new `manual` end in the compaction journal of an idle coordinator with a step that
    stands ready types one nudge, and a second pass none; a user entry after the compaction types none
    (`operator-typed`), and ccd's own `/compact` echo is handled as the measure-first step found (§11.4, D23);
  - **the next-steps block**: its order, never trimmed by rank, rendered with no plan, fenced untrusted text,
    suspension words on held steps, items 1 and 2 leaving Next steps after the first ready-step move or compaction
    (and not after a `wait:` mail), and (with R1)
    the no-current-phase line read through `workMapFactsOf`;
  - **`resume`**: refused over 500 characters, status words dropped, an older writer's note without it accepted, kept
    through the route, the verdict and the store's read-back, and a note at every cap with a full `resume` inside
    `HANDOVER_MAX_BYTES`;
  - **the coordinator's ask and first prompt**: the typed text read from a driven send, never the table; the shared
    rows unchanged for every other role; the coordinator's `renudge-card` still typing `renewal-first-prompt`;
  - **compaction first**: `precompactField` answers `allow` for a coordinator whatever the budget and `refuse` for the
    Overlord as before, derived from `RENEWAL_ROWS`; `compactThresholdFor` puts the coordinator's point below its hard
    cap on 200,000 and 1,000,000-token windows and the Overlord's above, and answers null below 10 percent (a
    2,000,000-token window for the coordinator); `RENEWAL_ROWS.coordinator` without the two rows. The compact-point
    oracle's fixture moves to the Overlord's profile, and a coordinator case set of its own holds its band (56,667 to
    1,315,789 tokens) and the inverted cap check (§9.1). Mutants: the role argument ignored, the coordinator's step back
    to `+10`, the floor dropped;
  - **the soft wait**: `softRenewalMay` waits `ready-unheld` for `wave-boundary` and `new-install` only, never for
    `probe-failed` or a hard row, not on an episode with a step-side word, still on one whose only word is
    coordinator-side (`busy`, `renewing`), before the on-schedule early start, and stops waiting at
    `READY_WAIT_MAX_MS`; its programmes are `activeBoundProgrammesOf` for the session, so an active programme with no
    open run still waits; an unmeasured read never waits;
  - **the carriers**: the anchors' `ready N` inside their ceilings with the canaries whole and the Overlord's delta
    byte for byte unchanged, the inbox's `readySteps` field and footer for a coordinator only, the compact text at
    most 600 characters with the Overlord's byte for byte unchanged;
  - **resumption**: R1 counted from each start kind, per programme, with its count recorded at the mint (a move before
    the lane's next pass still counts), only for an ok mint, and only bound-only rows written while the stall watch is
    disabled by the marker or by Off in Settings; a mint and an inbox read whose coordinator reads `busy`,
    `coordinator-unmeasured` or `limit` still count the ready steps (a swap landing on a limited coordinator with a
    ready step counts at least 1); a compaction end's count read from the step-side history at its time; the scope
    read from the start scope record, never recomputed, so a phase declared after a no-phase start and a step ready at
    the start with no episode, dispatched afterwards, each still count as a move; each row bounded by the session's
    next start by `at` whatever the order of recording (a row recorded late gets its own bound and lowers an earlier
    one, clearing a fill past it), a gated start bounding it too, a later generation's move never filling it, a start
    with no move before the next start read as its own share, and a row with no next start reported censored after 24
    hours; an unreadable journal marks the open rows `compaction-unread` and fills none; a follow-up filed for a parked
    run with ready step B untouched is no move; R2's turn end written only for a new `stopAt` on a `done` or `failed`
    line (a `working`, `restart` or `clear` line writes none) and counted at most once per `stopAt`, its scope the one
    stored when a pass first read the turn's `working` line, so a turn that closed B while C stood ready counted
    moved, a step made ready between turns in the next turn's scope, a turn after a renewal judged on the mint's
    scope, and nothing counted while no step stood ready (`standsReady`), on a `scope-unread` scope, or after the
    turn's ready-step move; a `wait:` mail never a move, a ticket closed or dropped always one, a guarded write that
    changed no row never one; a programme with no current phase and a candidate left, a disabled stall watch, an
    in-place run and §3.9's causes read unmeasured by word, and a finished plan with no candidate reads `read` with a
    count of 0; R4's counts and its time to the first phase declared from the plan act record; `unattendedStore.ts`
    the only writer of the table, and each plan door's writer the only writer of its act;
  - **one source per rule**: a `sourceOfSymbol` census over the consumers, each row naming the nearest keyed function
    and each consumer naming only the readers it calls: the counts (the soft wait's `softInputsOf`, the inbox's
    helper, the wake's facts, the mint's resumption rows and `turnEndCounts`) name `openUnsuspendedCountOf` (or
    `standsReady`) and `stepWordsAt` and never `stepWord`; the moves (the wake's facts, the card's lead rule, the
    lane's first-move fill and `turnEndCounts`) name `firstMoveSince` and read the stored scope, never
    `moveScopeOf`; the three listed scope writers (the mint's, the compaction end's and the turn start's) name
    `moveScopeOf` and no listed consumer does; every listed writer and reader of the record names `startKeyOf`; with
    the mutants "inline `stepWord === null` in one consumer" and "`turnEndsOf` writes a scope row";
  - **the contract** (option C): the two reworded clauses and the third clause-19 pin read Table 6b's wording, and
    SKILL.md's size, the caps file and `CONTRACT_BUDGET_BYTES` are unchanged (a byte added to either clause reds the
    ratchet's R5).

## 16. Promise delta

This repository's review judge requires the block below in every spec (review round 1's template note took it out, and
the judge refused the head that lacked it). This spec ships no behaviour.

```promise-delta
none - a design spec that ships no behaviour; its build pull requests carry any Promise change
```

## Where things stand

### Agreed

- Revision 2's diagnosis (§1.3), each point read on `main` on 2026-12-12 and cited by symbol: a renewal hands over
  memory, not momentum; a compaction inside a turn keeps momentum, ccd's at a turn boundary needs a push, and both are
  kept from coordinators; every start is a generation with
  the same closed first task; what carries over is framed as waiting; and plans cannot yet say what is ready.
- Momentum first: the next-steps block, the `resume` field and reworded ask, the coordinator's continuing first prompt,
  and the post-probe, failed-walk and compaction wakes, decided in L1 under the idle nudge's holds (D20 to D23),
  ordered so the parts outside the renewal files go first and
  the rest waits for #4799 (§10.6).
- The ready list on every wake, inside each carrier's existing ceiling (D24), and the resumption measures (D25).
- Soft renewals of a coordinator wait, bounded, while ready work is unheld and stands ready, its step-side word null
  (D19), once the lane's episodes exist.
- The three design lenses of revision 2 (false positives, fit with owners and rings, the code claims), each finding
  refuted by a second reader, shaped §1.3's compaction and mail rows, §5.3's ratchet note, §9.1's floor, §9.2's
  reading, §10.1's lead rule, §10.2's readers, §10.4's decider and conditions, §11's slots and inbox field, §11.4's
  compaction wake, §13's writer and R2, and Table 11.
- Revision 2's review round 1 rulings: one reader decides "ready" (`readyStepsOf`), and every consumer reads it or the
  episodes the lane opened from it; an unphased plan has no ready step, its resumption reads unmeasured, and its wake
  asks for a phase once a generation (§3, §10.4, §13); a ready-step move is the only act the wake, the next-steps lead
  rule, R1 and R2 count (§2, Table 19); R1's count is recorded at the mint, R2 is a lower bound, and the lane's blind
  spans read unmeasured (§13); Q3 recommends option C, byte for byte neutral (§5.3).
- Revision 2's review round 2 rulings: one predicate, `standsReady`, for every count of the stored episodes, the inbox
  count included (§3); R1 bounded by the session's next start, with "no move before the next start" its own share
  (§13); a record of plan acts written by the plan doors' own writers, read by `firstMoveSince`, with the block arm in
  U4 (§13); every phase reader keyed on "no current phase" (§3.2); the mint gated, §3.9's causes reaching the start's
  unmeasured word, a writer for it, and the programme in both keys (§13); the routing row changed in both its homes
  (§5.3); the compact-point oracle split by role, with figures measured through `compactThresholdFor` (§9.1); and the
  `operator-typed` hold measured on a real ccd `/compact` before any wave relies on it (§11.4, D23).
- Revision 2's review round 3 rulings, as amended by round 4: only step-side words (`moving`, `cap-full`, `block`)
  stop a step standing ready; coordinator-side words (`busy`, `dialog`, `queued-mail`, `coordinator-unmeasured`,
  `limit`, `renewing`) defer delivery and never change a count; the step-side word is kept as a history with its time,
  so a compaction end and a renewal start are each counted at their own time (§3, Tables 5a, 9 and 9c). Every reader of a
  coordinator's programmes names `activeBoundProgrammesOf` filtered by session, never the open-run claims (§9.2, §11.2,
  §13). `no-current-phase` is written only while a candidate is left (Table 9b). A plan act counts as a move only on a
  ticket the span started with, and a phase declared only in a span that started with no current phase (§13). The
  record is named the plan act record (`coord_plan_acts`).
- Revision 2's review round 4 rulings: each span's scope is stored once at its start in the start scope record
  (`coord_start_scopes`), written by M2 at the mint (the ready list, the open episodes and whether no phase was
  current) and at a compaction end (the episodes at the line's time and the ready list as read at that pass, the gap
  named), and by A1 at a turn's start (the same way, at the `working` line's `turnAt`), and read by R1's lead rule,
  M2's wake and A1, never recomputed (§13). `limit` is the coordinator's own
  account limit, so it is coordinator-side (Table 5a). R2 takes a turn's scope at the turn's start (§13). A row
  recorded late is bounded both ways, and an unreadable journal marks the open rows `compaction-unread` (§13). Only
  the step-side word is stored; the coordinator-side word is read live (Table 9).
- Revision 2's review round 5 rulings: R2 keys a turn end on a new `stopAt` read on a `done` or `failed` line, takes
  the turn's start from that line's `turnAt`, and its scope from the row a pass wrote on first reading the turn's
  `working` line, falling back to the newest mint or turn scope at or before the `turnAt` only when none exists; the
  lower bound is restated with the approximations that remain. The scope key's two parts are derived once, by
  `moveScope.ts#startKeyOf`, which every writer and reader of the record calls (§13).
- The no-current-phase phase wake keys on `unsequenced`, not its active-epic subtotal, which stays for diagnosis (Q1).
- The turn-close check runs before every turn end but the operator's stop; revision 1's "check owed by the next
  generation" exit is removed (§5.1).
- The two layers and their order (layer 2 in shadow first, layer 1 beside it), with the release gate as layer 2's first
  red test, from the operator's request relayed in the first brief.
- D1 to D13, each following from a ruling or from the code as the table says, kept as written in revision 2.
  - The design-lens panel (eligibility, false positives, fit with the owners) shaped D6, D8, D10 and D11, and §3.1,
    §3.2, §3.8, §4.1, §6.3 and §6.6.
  - Review round 1's rulings settled D9, D10, D12 and D13, and the failed-retry class, the suspension ceiling, the seam
    and the digest.
  - Review round 2's rulings settled the fill and the keying by run (D12), the moving suspension (D8), the subjects
    (D5), the row's gate (D3), dropping the revive kickoff change (§5.3), and the mutation practice for TypeScript.
  - Review round 3's rulings settled the turn in progress as a moving fact with its 2-hour ceiling (D8, §3.5), the cap
    and blocks handed to the lane, `planViewOf`'s move, the two doors of the floor and its span, the gated-Live case,
    the failed-turn delay, `not-ready:deferred`, and `lastBlockedAt`.
  - Review round 4's rulings settled that a run is dispatched once (no re-dispatch path, so three spurious paths),
    the marker deciding the turn fact first, the cap handed to the lane as its own tagged fact, the span's detail
    reaching the operator through the answer seam, the long eventful turn past the ceiling as a counted false positive,
    and the lane's wiring in its own file beside `watch.ts`.
  - Review round 5's rulings settled the fixtures' one-minute cadence under the gap threshold (C9's grace at +52), the
    ceiling read before the live word (C29b), the armed cap reading with the freed slot as a counted known limit, the
    fill's reads in the wiring file, and both rung flags carried per episode on `DueRung`.
  - Review round 6's rulings settled that the armed cap read measures the freed slot and never changes the `full`
    answer, so it is taken only when the unarmed count reads full; the turn fact decided in L1 by `turnFactOf`, which
    carries `longTurn`; `contextAtR1` carried per episode on `DueRung`; C6's own run past r3's time; C18's one-minute
    cadence kept, with its own measured timeout; and the wording of C9's block and restart variant.

- **The operator's rulings of 2026-12-13** (items 1143, 1144 and 1146 to 1149):
  - revision 2 approved, with review 5860's F1 fixed in the M2, R1 and A1 briefs under call 5273's rule (a start's
    kind is read from the outcome stored on the generation it replaced, as `handoverBefore` does; a first mint reads
    unmeasured) and advisories A1 to A6 carried there;
  - **Q4:** compaction first for coordinators, as §9 recommends; the Overlord keeps C39 (D17);
  - **Q1:** every plan fully phased, not the single declared current phase revision 2 recommended. The current phase's
    tickets stay the ready ones; a candidate in no live phase is a gap the card, the phase wake and R4 name, and each
    coordinator phases its own plan once (§3.2, §12.1, D14);
  - **Q2:** a block that names a ticket, one optional column on the call record (D15; wave U4 stays);
  - **Q3:** option C, clauses 7 and 19 reworded at +0 bytes (D16);
  - **Q6:** the resumption targets as recommended: resume after a renewal no worse than after a compaction, and turns
    ended with ready work halved within two weeks of the momentum waves; either may be set again after U6's first
    readings (D25).
- **Q5, ruled 2026-12-14** (item 1145, under the operator's delegation of that day; the operator may overturn it):
  record on every compaction whether the history store steered and whether the graph card was served, and gate
  compaction on neither (D18, §9.4). The reason: measured, W3 steering wrote 0 of 706 compactions in a week, the graph
  card served 45, and no server reading of either exists, so a gate would stay shut and take compaction first away
  from coordinators; and a compaction loses no more than a renewal does. Wave C1 is unblocked.

### Waiting on you

Nothing.

### Later

- **A health gate on compaction** (Q5's follow-up). If a later reading shows compactions losing context the history
  store or the graph card would have kept, a gate comes back as a new question.
- **Queued runs.** A `planned` run that holds a ticket and is not blocked is also a step nobody moves. But
  open-before-close (wave N+1 opened while wave N is in review) makes most of them dependent. It comes back when the
  shadow record shows how many episodes it would add.
- **A paused landing line** on a ticket's own project, as a suspension. It comes back if the context at r1 shows it.
- **A labelled sample.** A sample of shadow r1 rungs would go through the label queue, so the Live decision reads a
  labelled true-or-false share. It comes back if "moved anyway" and the context at r1 prove too weak.
- **A coordinator's own timer as a hold** (A6 follow-up R8) and **the idle nudge's staleness clock** (A6 follow-up
  R11), unchanged here.
- **A continuing first prompt for workers and reviewers.** They get no generation and no renewal, and ccd's resume
  prompt already continues (§10.3). It comes back if a worker ever becomes long-lived.
- **The Overlord's own momentum.** Its first prompt, its handover ask and C39 are the Overlord programme's; this spec
  changes none of them. If §13 shows the same failure for the Overlord, the same parts apply by its own decision.
- **A server reading of the history store's health.** It would let §13 split resumption by a measured health fact
  before the compaction, not only by the journal's flags after it.
- **The share of renewals among starts.** No door exposes the generation rows; §13's measure reads them inside its
  lane, and the share is reported with the first reading.

---

*Written by Claude for the coordinator. Diagrams are Mermaid text; the Copy Mermaid button on the Docs reader or the
spec viewer copies the source, which pastes into Lucid as editable shapes.*
