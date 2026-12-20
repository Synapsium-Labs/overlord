# The Overlord's first prompt before go-live (wave 405, run 6460)

Ticket `overlord-first-prompt-before-go-live`. At the first Overlord start after wave 404, the body came up, but its renewal
degraded at `carded`. This note gives task 1's map, the fix, the red-first runs, the mutant table, the departures, what the
ledger should fold in, and the waves left. Issued deviation numbers: 9994 and 9995. Both are defined below.

## Task 1: the map, measured before the fix

Times are measured from the pass that minted the body's generation. Lane passes come every 30 s (`RENEWAL_LANE_PERIOD_MS`).
`carded`'s deadline is 45 s after its mint (`STATE_DEADLINE_S.carded`), and its re-nudge is due from 30 s before that
deadline (`renewalFeed.ts#renewalFeed`).

| when | what happened |
|---|---|
| 0 s | The generations lane minted the body's generation at `carded` from the hook's start report, and typed its first prompt (the lane's `first-prompt` act). The designation was still `pending`. |
| 0 to about 30 s | The body's first turn. Every card read in it was refused `renewing` at step 9 of the card door (`overlordGate.ts`): a caller standing `designated-pending` is not served a recorded read. |
| about 30 s | The lane's next pass fed the re-nudge (due from 15 s). Its line met the first turn's tail or its Stop hook: either it was refused `turn-running`, or it was typed into a body still pending. Both ways `renudged` was spent. |
| about 30 s | The body's Stop hook sent the loads report (`_hook_start_loads`, at the first main-thread Stop only). The settle (`routes.ts#settleLoads`) checked the sandbox and went live about 3 s after the turn's last text, about 15 s before the deadline. |
| 45 s | Nothing had asked the card since go-live. The deadline degraded the generation. |
| about 80 s | A card read passed, because the body was bound by then. It did not count: the generation had already degraded, and a read at or after the deadline is not fed. |

The answers to (a) to (d):

- **(a) What go-live waits on:** the start report, the loads report (built from the first turn's window and sent only at its
  Stop), the settle on the coordination serialiser, a held sandbox check, and the start consent being on. So go-live comes
  only after the first turn ends.
- **(b) Whether the first prompt always lands while pending:** yes. The mint's first prompt lands before go-live, so every
  card read in that turn is refused. This has been structural since wave 392 and is not an accident of timing.
- **(c) Why the late read did not count:** it was served because the body was bound, but it landed after the deadline.
- **(d) Whether the doors' memory of their own first prompts swallowed the re-nudge:** no. The lane's acts use the renewal
  host unwrapped, not through `overlordStartSteps.ts#recordFirstPrompts`. The re-nudge was spent on a pass that fell on the
  first turn's tail. The fleet box cannot tell whether that line was refused or typed while pending. The server log line
  `ccrc-server: renewal: <id> n=5: the renudge-card was not delivered (...)` would say which.

**Worst-case gap:** unbounded. After the first turn's Stop, nothing asks the body for its card again, and a body that is
not asked stays idle.

## What changed and why

The brief's shape has three parts. The first two are in this PR. The third is built here but not wired, because its wiring
is in `server/src/server.ts`, which another run holds (see "held: server.ts wiring" below).

1. **While the designation waits on the body, its `carded` clock does not run.** `renewalFeed.ts#renewalFeed` takes a new
   fact, `pending`, and feeds neither the re-nudge nor the deadline of a `carded` generation that is pending. Only `carded`
   is held; any other state's deadline still runs. `generationsLane.ts` sets `pending` from the pass's designation read:
   the designation row's pending attempt names this generation's session. A body that never goes live is still ended by
   its attempt's own deadline (`PENDING_DEADLINE_MS`), and the Overlord's readiness already reads that deadline while
   the body is unbound.
2. **The go-live restarts the clock.** The re-stamp at go-live (`continuityStore.ts#restampOverlordGeneration`, called by
   `overlordDesignationStore.ts`'s go-live and rebind arms in their own transaction) now enters a generation that is still
   `carded` on its walk's own column again at the go-live time. Its deadline is set 45 s from then, and its re-nudge is
   made unspent again. A generation past `carded` keeps its clock. The go-live answers `recarded`, the walk it restarted or
   null. No state moves, so no line is stamped. This is a fold into the existing writer, not a new one (departure 9994).
3. **The settle types the first prompt at go-live.** After the serialised settle, `routes.ts#settleLoads` types the
   Overlord's first prompt when the go-live restarted a live walk's clock (`renewalFeed.ts#goLivePromptOwed`). Go-live is
   triggered from inside the body's Stop hook, so the pane may still show the turn. A send refused `turn-running` is tried
   again after a 1 s pause, up to 10 tries (`renewalFeed.ts#goLivePromptAgain`). Any other refusal ends the tries and is
   logged; the restarted clock's re-nudge still stands. The line goes through the renewal host itself, never through the
   doors' record of their own first prompts, so it can never cover a later generation's first prompt. The wait between tries
   is the port's `pause`, from the server's scheduler; a port with no `pause` tries once. The port members `firstPrompt` and
   `pause` are optional, and both are absent until the held hunk lands.

The deciders (`goLivePromptOwed`, `goLivePromptAgain`, and the feed's hold) are in L1. The settle in L4 only acts on their
answers. No gate refusal word changed.

## Red-first runs

The new file is `server/test/overlord-first-prompt-go-live.test.ts`, with 17 cases. It runs over a real `CoordStore` on a
fixture coord db (`overlordStartPassRig.ts`), with the start lane's pass, stored start and loads reports, `settleLoads`, and
the generations lane's pass and acts.

- **On main's sources (HEAD 6ef9752e3a, with only the new file added): 9 failed, 8 passed.**
  - The reproduction failed with `expected { state: 'degraded', … } to match object { state: 'probing' }`.
  - The slow first turn and the unwired-port case failed with `expected { state: 'degraded', … } to match object { state: 'carded', renudged: 0 }`.
  - The re-nudge given back failed with `expected { state: 'carded', … } to match object { state: 'carded', renudged: 0 }`.
  - The refused-on-every-try case failed because the retry bound does not exist on main (`expected [] to have a length of NaN`).
  - The no-pause case failed because main types no line at go-live (`expected [] to deeply equal [ 2000060500 ]`).
  - The feed's decider test failed with `expected [ { kind: 'nudge-due' } ] to deeply equal []`.
  - The two go-live deciders failed as `not a function`.
  - The eight cases that passed pin behaviour the fix must not change. They are listed below.
- **With the fix: 17 passed.**

The cases:

| case | pins |
|---|---|
| reproduction | The incident's timeline: the first prompt lands while pending, the next pass falls on the turn's tail, and go-live comes from the Stop hook. The body reaches `probing`. |
| a first turn that outlasts the window | Pending past the mint's deadline, nothing degrades. The clock counts from go-live. |
| the go-live line refused on every try | 10 tries, then the clock: the moved re-nudge asks the card. |
| a re-nudge spent before go-live | A pass that cannot read the designation holds nothing and spends the re-nudge; the go-live gives it back. |
| a port with no pause | The go-live line is tried once. Refused while the turn runs, it leaves the card to the restarted clock's re-nudge. |
| with no go-live line wired | The port as `server.ts` wires it today (no `recarded`, no `firstPrompt`): a pending body raises no degrade, its deadline runs from go-live, and the re-nudge asks the card. |
| a go-live before the mint | No line at go-live. The mint types the one first prompt, and its clock counts from the mint. |
| a go-live whose generation took its card | No line, and its state and deadline stay as they were. |
| a failed check | No line and no clock. The generation ends with the attempt. |
| consent turned off | No line and no clock. |
| the authority journal refused | No line. The mint's clock stays held while the attempt is still pending. |
| a coordinator's carded generation | Its clock runs while the Overlord is pending, and the go-live leaves it as it was. |
| a Restart of the bound body | Typed at once, as today. The lane types no second line, and with no card read its deadline degrades it, as before. |
| four decider cases | The hold covers a pending `carded` generation only; a prompt is owed only for a live walk; only `turn-running` is tried again, below the bound. |

The suites run before the push are listed in the PR body.

## Mutant table

The mutants ran in a scratch copy of `server/` and `shared/`, one at a time, each restoring its file afterwards. The baseline
was 17 of 17 green. Every mutant was killed, and every one of the 17 cases goes red under at least one mutant.

| id | mutant | killed by |
|---|---|---|
| M1 | the feed's hold removed | first turn outlasts the window; no go-live line wired; feed holds a pending carded clock |
| M2 | the lane never reads the body as pending | first turn outlasts the window; no go-live line wired |
| M3 | the go-live keeps the mint's clock | reproduction; first turn outlasts; refused on every try; re-nudge given back; no pause; no go-live line wired |
| M4 | the go-live keeps a spent re-nudge spent | re-nudge given back |
| M5 | no first prompt at go-live | reproduction; first turn outlasts; refused on every try; no pause |
| M6 | the go-live prompt is tried once | reproduction; first turn outlasts; refused on every try; only `turn-running` is tried again |
| M7 | a prompt is owed at every go-live | go-live before the mint; generation took its card; owed only for a live re-carded walk |
| M8 | the restart applies whatever the state | generation took its card |
| M9 | every carded generation is held while any attempt is pending | the coordinator's carded generation |
| M10 | the prompt is sent at every settle | go-live before the mint; generation took its card; failed check; consent off; authority refused |
| M11 | every Overlord generation is held, a bound one too | refused on every try; re-nudge given back; no go-live line wired; Restart of the bound body |
| M12 | the settle drops the go-live's answer | reproduction; first turn outlasts; refused on every try; no pause |
| M13 | a shadow walk is owed a prompt | owed only for a live re-carded walk |
| M14 | the hold covers every state | the hold covers `carded` only |
| M15 | a port with no pause is tried again | no pause |

## Fix round 1: the first fast run

The PR's first fast run was red on one server shard: the run/session census (`server/test/run-session-census.test.ts`,
ARCH-62) counted the lane's new hand-written comparison of the designation's pending session with a generation's session.
The lane now asks the one reader of that fact, `server/src/roleOf.ts#designationFactOf`, which answers the same, so the census
stays at zero and no census row is added. M2, M9 and M11, which mutate that line, were run again on the new text: each is
still killed, by the same cases as above.

## Departures

- **9994: the go-live re-arms an attempt's `carded` deadline, and the re-stamp writes it.** The coordinator's ruling
  `deadline-set-once-rounds-fit-inside` sets each state's deadline once, on entry, and the generations store has no
  function that takes a new deadline for a state the row is already in. The brief's shape needs one: the clock counts from
  go-live. The exception is narrow:
  - it applies to a pending attempt's `carded` generation, once, at its go-live, and to no renewal's;
  - so it spends no `RENEWAL_BUDGET_S`.

  It is written by the existing writer, `restampOverlordGeneration`, which now takes the go-live time and answers
  `recarded`. It is not a new writer, because the `continuity_generations` writers pin may only shrink. The re-stamp still
  moves no state, so it stays a non-stamper (slug `restamp-stays-identity-only`); its census reason now names the clock.
- **9995: the first prompt at go-live is not wired in this PR.** Its wiring is two edits in `server/src/server.ts`, which
  another run's claim holds. The coordinator ruled (call 6763) to build everything else and hold the hunk. Until the hunk
  lands, only the restarted clock's re-nudge asks the card after go-live. That re-nudge is due in the last 30 s before the
  new deadline, so it falls on the first lane pass 15 s to 45 s after go-live.

  Measured in a scratch copy, with the body reading its card 15 s after a line as at the measured start:

  | go-live, seconds after a lane pass | re-nudge, seconds after go-live | outcome |
  |---|---|---|
  | 1 to 14 | 16 to 29 | the card is read in time (`probing`) |
  | 16 to 29 | 35 to 44 | the read lands past the deadline (`degraded`) |

  So until the hunk lands, a go-live in the second half of a lane period can still degrade. This was mailed to the
  coordinator during the build (mail 68145). With the hunk, the line goes out about 1 s after the Stop hook ends.

  The coordinator offered one option (call 6769): make the existing re-nudge due at the first lane pass after go-live, with
  the same sender. I measured it and dropped it, for two reasons.
  - **It is not a small change.** A generation's row cannot tell a `carded` the go-live restarted from one a mint entered.
    Telling them apart would take a new stored fact: a migration, or the designation row's `updatedAt`, which every
    designation write moves.
  - **It does not hold in every phase.** In the scratch copy, with the nudge made due from the state's entry, every phase
    from 0.1 s to 29.9 s before the next pass read the card in time. The worst case left 0.1 s. But go-live is triggered
    from inside the body's Stop hook. A pass that falls within that hook would meet the turn, be refused `turn-running`,
    and spend the re-nudge, which is the incident's own failure.
- **"A go-live that lands before the deadline: no change in behaviour."** The incident's own go-live landed before the
  deadline, so that sentence cannot mean every go-live of a still-`carded` generation. I read it as the go-lives the
  clock restart does not touch:
  - a go-live before the mint, which has nothing to restart;
  - a go-live whose generation already took its card.

  Both are pinned as unchanged.
- **`server/test/continuity-renewal-call-off-serialiser.test.ts`** calls the re-stamp directly, so it now passes the
  go-live time. That is a one-argument change, and the test's meaning is unchanged.

## held: server.ts wiring

These are the two edits `server/src/server.ts` needs, kept exactly as mailed (mail 68118). Both are in the Overlord wiring
block, the lines that build `overlordPrompts` and the `settlePort` literal.

**1. Hold the renewal host unwrapped, and wrap it as today.** Before:

```ts
  const overlordPrompts = recordFirstPrompts(
    renewalHostOf(deps, deps.coord ?? { startsOf: () => ({ ok: false, detail: 'no coordination store' }) }), () => deps.time.clock.wall());
  const overlordHost = overlordPrompts.host;
```

After:

```ts
  // Wave 405: the renewal host itself, for the first prompt the settle sends at go-live. That line goes around the doors' record
  // (`recordFirstPrompts`), so it never covers a later generation's first prompt.
  const overlordRenewalHost = renewalHostOf(deps, deps.coord ?? { startsOf: () => ({ ok: false, detail: 'no coordination store' }) });
  const overlordPrompts = recordFirstPrompts(overlordRenewalHost, () => deps.time.clock.wall());
  const overlordHost = overlordPrompts.host;
```

**2. In the settle port, pass the go-live's re-card answer through, and give the port the first prompt.** Before (inside
the `settlePort` literal):

```ts
      goLive: (id, g, at) => {
        const r = designationStore.coord.goLive(designationStore.journal, id, g, at);
        if (!r.ok) return { ok: false, detail: r.detail };
        return 'failed' in r ? { ok: true, failed: r.failed } : { ok: true, previous: r.changed ? r.previous : null };
      },
```

After:

```ts
      goLive: (id, g, at) => {
        const r = designationStore.coord.goLive(designationStore.journal, id, g, at);
        if (!r.ok) return { ok: false, detail: r.detail };
        return 'failed' in r ? { ok: true, failed: r.failed }
          : { ok: true, previous: r.changed ? r.previous : null, recarded: r.changed ? r.recarded : null };
      },
      firstPrompt: (id) => overlordRenewalHost.deliver(id, 'overlord-first-prompt'),
      pause: (ms) => new Promise<void>((res) => { deps.time.scheduler.after(ms, res); }),
```

`recarded` is a new field of `GoLiveResult`'s live arm. `firstPrompt` and `pause` are new optional members of
`SandboxSettlePort`. All three are in this PR's own files. The test file's `portOf` already wires the port this way, and
`heldPortOf` wires it as today.

The `pause` line is one more than the hunk mailed in 68118. The time-ports census (`no scoped file reads an ambient clock,
timer or chance`) refuses a timer in `continuity/routes.ts`. So the wait between two tries comes in through the port, from the
server's scheduler. With no `pause`, the line is tried once (pinned by the case "a port with no pause tries the go-live line
once").

## For the ledger fold

- 9994: the go-live re-arms an attempt's `carded` deadline once, written by `restampOverlordGeneration`. It is an exception
  to `deadline-set-once-rounds-fit-inside` for a pending attempt only, and it spends no renewal budget (Departures above).
- 9995: the first prompt at go-live is built but not wired; its `server.ts` hunk is held (calls 6763 and 6769), and the
  coordinator carries it as a follow-up. Until it lands, a go-live in the second half of a lane period can still degrade.
  The early re-nudge option was measured and dropped (Departures above).
- The incident's cause, for the programme's story: the start sequence makes the first turn end before go-live. Since wave 392
  the mint's first prompt always lands while pending, and the `carded` clock ran through a window in which the card could
  not be read.

## Waves left

- 0 for this run. This wave lands without the go-live line (call 6769). The coordinator carries the held `server.ts` hunk as
  a follow-up, once the claim on that file releases.
- The fix reaches the live Overlord only once a build carrying it is on the server box, and the operator renews or
  restarts it.
