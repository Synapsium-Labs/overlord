# Wave 382 (coordinator unattended work, wave R1): the ready list on every wake

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave R1, Task
R1-1. Spec: §10.1 items 3 and 4, §11.1 to §11.3 and Table 17.

## What R1 built

- **The card's ready list** (`shared/continuity-card.ts#CardReadyProgramme`, gathered by `cardFacts.ts`, drawn by `card.ts`):
  - `CardFacts` gains an optional `readyList`, present only on a card the coordinator renderer draws. Every other card's
    snapshot JSON and id are `main`'s. `card.ts#snapshotFactsOf` reads it back when stored, and an older snapshot stays
    without it.
  - The programmes are the session's bound ones (`activeBoundProgrammesOf` filtered to the session), never the open-run
    claims. Each one's list is exactly `readyStepsOf`'s answer, read through `unattendedWiring.ts#readyListFor` (bound in
    `server.ts`, with the fleet pause read from the registry listing). Each step carries its step-side word from
    `stepWordsAt`, typed `StepSuspension`.
  - No field derived from the time is stored, so unchanged rows give one snapshot and one hash.
- **Next steps, items 3 and 4** (`card.ts#nextStepsSections`):
  - Item 3 lists each ready step with its key, phase, epic, the act clause 21 allows, and its suspension word when one
    stands. A `held` list names its hold word and an `unmeasured` one names its reason: neither is an empty list.
  - Item 4 has two lines:
    - With no current phase and candidates left, it names the count and `ccrc-api plan put`, and says the
      programme's resumption reads `unmeasured: no current phase`.
    - With a current phase and `unsequenced` above 0, it names the count and `ccrc-api plan phase-ref` (op `add`).
  - With no current phase and no candidate left, no item 4 line is drawn.
  - Past `NEXT_STEPS_CAP_BYTES` the steps are listed by key with their suspension word.
- **The lead rule is scoped** (`cardFacts.ts#leadMoveOf`).
  - The key is `startKeyOf({ by: 'mint', outcome, startReportedAt })` over the card's generation. `outcome` is the one
    stored on the generation it replaced (`outcomeBefore`, call 5273's rule), and a first mint reads `unmeasured`.
  - Each programme's scope is the row M2 stored (`startScopeOf`). A start with no stored row counts no move.
  - `UNSCOPED` is gone from `moveScope.ts` and from `planActStore.ts#firstMoveSince`'s query type.
  - The lead's end is worded as "your first ready-step move".
- **The anchors** (`anchor.ts`) carry `ready N` on a coordinator-only line: in the start form after the counts line, and
  in the prompt form between the canaries and the instruction.
  - A held programme adds `· K held`. Any unmeasured list reads `ready unmeasured`.
  - The line is never inside `counts()`, so the Overlord's delta is byte for byte `main`'s. Both forms stay inside their
    ceilings, and the prompt form's pinned worst case moved.
- **The inbox**:
  - `GET /api/mail/inbox` answers an additive `readySteps`, computed in `coord/routes.ts#inboxReadyStepsOf`: the
    caller's bound programmes' stored step words now (`stepWordsAt`), counted by `openUnsuspendedCountOf`.
  - The field is absent for a caller bound to none, and `unmeasured` when the record read throws.
  - `cmd_inbox` in `ccd/ccrc-api` reads the field as the shape read's fourth word. It prints Table 17's footer for a
    count above 0, a could-not-count line for `unmeasured`, and nothing otherwise.
- **The census** (`stall-unattended-census.test.ts`, appended after M2's rows): `READY_COUNT_CONSUMERS` gains
  `coord/routes.ts#inboxReadyStepsOf`, and `MOVE_CONSUMERS` and `START_KEY_USERS` gain `cardFacts.ts#leadMoveOf`.

Watched files: `server.ts` +6 net code lines and `coord/routes.ts` +11 (both in `GROWTH_FILES`, cap 40). No entry was
added to `sim/mutation-floors.json`. No deviation number was used, so the block the brief issued stays unused.

## Mutants

Each mutant was made one at a time, its suite run through `ccrc test`, and the file restored from a saved copy and
checked with `cmp` and its sha256. None was committed.

| Plan mutant | Result |
|---|---|
| the list computed by a second filter instead of `readyStepsOf` | killed: 2 card cases |
| an active-epic ticket listed as ready | killed: the unphased case (after a fixture fix, `213bed7b59`, which made the epic really active) |
| the item 4 line shown with no candidate left; keyed on "has steps" in place of `hasCurrentPhase` | killed: 3 cases; the phase-ref case |
| `busy` or `limit` classed step-side in L0's table | not run; argued below |
| the inbox's programmes taken from the open-run claims | killed: cases 5 and 5b of `mail-inbox-ready-steps` |
| `stepWord === null` inlined in `inboxReadyStepsOf` | green on the inbox file (behaviour-equivalent); killed by the census's ready-count rule |
| the lead rule left unscoped (`UNSCOPED` no longer exists, so the mutant makes `firstMoveSince` match every act of the session in the programme) | killed: the follow-up case, (a)'s control and writer meets reader (3 cases) |
| the lead rule's scope rebuilt from the current ready list (`moveScopeOf`) | killed: case (a), the census's `MOVE_CONSUMERS` row and the source check |
| `unmeasured` rendered as zero (card and anchor) | killed: 2 card and 2 anchor cases |
| the footer for every role (the route's caller filter dropped) | killed: cases 5b and 6 |
| `ready N` put inside `counts()` | killed: the delta's byte-for-byte case, and 2 more |

More mutants, beyond the plan's list:
- the card keyed on its own time, or on the start kind `restart`: 7 cases each, including writer meets reader;
- `inboxReadyStepsOf` always absent: 9 of 9;
- its catch answering 0: case 7;
- review round 1: the bound programmes dropped from the lead's union, the held count dropped from the anchor, and the
  word dropped from the by-key form, each killed by its new case.

**Not run: `busy` or `limit` classed step-side.** The inbox's `busy` and `limit` cases are pass-driven: the lane's real
pass runs with the coordinator reading that word, and the count still holds every step. A build that stored either
word as the step's word would make `standsReady` false and lower the count, so both cases would red. U1-5's sides case
kills the writer-side form too. This was argued, not run, because the edit is in L0's ordered table, which U1's own
mutants already cover.

## Review round 1 (the per-task reviewer)

No blocking finding. Five should-fix items were fixed (`b574c728fa`, `d80ba78b6a`):
1. Item 4's line said the ready list was unmeasured. It now says the programme's resumption reads
   `unmeasured: no current phase`.
2. The lead rule read the card ledger's programmes only, so a bound programme with no run never ended the lead. It now
   reads the union of the ledger's and the bound programmes.
3. A held programme read as a plain `ready 0` on the anchor. It now reads `ready N · K held`.
4. The by-key form dropped the suspension word. It now keeps it.
5. A failed read of the bound programmes handed every role `readySteps: 'unmeasured'`. It now answers no field and logs
   the read.

The sixth, item 3, is kept as the departure `card-pause-unread-word`.

## The PR's first run: red, four checks this wave had missed

These were shallow misses: each guard reads the whole tree, and none was in the local runs.
- `sim/mutation-floors` (`anchor.ts#renderAnchor`): the plan's mutant A2 named the start form's line as it stood before the
  ready line. Its text now includes `...readyLine(f)`. The set gains R1 to R3, covering the ready line dropped, the held
  count dropped and an unread programme read as a count, with a case that kills them. The floor stays 1, and no entry
  was added to `mutation-floors.json`.
- `coord-attribution`: its sender is its programme's bound coordinator, so the inbox's ok body now carries
  `readySteps: 0`. The characterization pin moved, as an intended change.
- `fleetio-contract`'s plain `io.readdir` ratchet: the card's pause read in `server.ts` now uses `readdirMeasured`.
- `deviation-refs`' floor scan: this note named the unused deviation block, which would have raised the ledger's
  floor. The mention is gone.

## Departures, by slug

- **`readylists-closure-shape`**: the plan names `readyWork?: (session, now) => ReadyWork`. The build has
  `readyLists?: (now) => Promise<((program) => ReadyList) | null>`.
  - The pause marker needs an async registry listing, so the listing is read once per card.
  - The store's reads (`activeBoundProgrammesOf`, `stepWordsAt`, `startScopeOf`, `outcomeBefore`) go through the card's own
    `coord` (`card-reads-store-through-coord`), as every other card read does.
  - So `server.ts` binds only `readyListFor`.
- **`card-pause-unread-word`**: when the registry cannot be listed, the card names that programme's list `unmeasured` with
  the L0 word `pause-unread`.
  - The word is destructured from `UNMEASURED_REASONS` in `unattended.ts`'s own idiom. The test compares it with the
    literal word, so a reordering reds.
  - `readyListFor` takes a boolean pause, and the plan says R1 does not edit `unattendedWiring.ts`, so the decider
    cannot answer it there. The lane's own binding (`watch.ts`) has the same limit: it passes no ready-list reader
    while the listing is unread.
  - Follow-up: widen `readyListFor`'s pause to the three words, so `readyStepsOf` answers it.
- **`lead-programmes-union`**: the lead reads the union of the card ledger's programmes and the session's bound ones
  (review round 1, item 2). M1's rule was the ledger alone (call 5413). An act outside both still never ends the lead.
- **`next-steps-heading-conditional`**: the block's heading names the ready list only when the field is present, so a card
  without it is byte for byte `main`'s.
- **`ready-list-own-budget`**: items 3 and 4 ride a fenced block of their own, with its own `NEXT_STEPS_CAP_BYTES`, beside
  the handover and notes block. So Next steps can reach two caps. Neither is trimmed by rank.
- **`no-programme-bound-line`**: a coordinator card whose session is bound to no programme says so in one line.
- **`finished-phase-cases-stubbed`**: the cases whose phases are all finished use a stubbed `ReadyList`, not a work map
  backed by evidence.
- **`anchor-held-count`**: `ready N · K held` (review round 1, item 4). Spec §11.2 says only "N is the list's length".
- **`inbox-unread-programmes-absent`**: an unread bound-programme list answers no `readySteps` and logs the read (review
  round 1, item 6), because whether the caller coordinates is then unknown.
- **`inbox-helper-before-its-test`**: the route's hunk was written into the peer packet for `server.ts` and `routes.ts`
  before its test existed. Its cases were then shown red by mutants (always absent, the claims' programmes, the catch
  at 0), and item 6's change was red first.
- **`footer-in-shape-read`**: `cmd_inbox` reads `readySteps` as the shape read's fourth word, in the same `jq` call, not a
  read of its own.
- **`mail-nudge-not-repinned`**: no case was added for "the typed `mail-nudge` row unchanged". This branch does not touch
  the row, and `injected-prompts-characterization.test.ts` pins it.
- **Process slips:** two implementer subagents each edited their own new, untracked test file once with a short python
  replace, not the file tools. Each result was read and reviewed before its commit. No tracked file was written that way.

## Known limits and notes

- `ccrc-api-inbox.test.ts`'s case "stdout closed (>&-)" fails on the test box on a clean `main` checkout too (measured
  at the base commit). It is not this wave's, and is left alone.
- `docs/superpowers/programs/overlord/uw-m1-next-steps.md` still says `UNSCOPED` is live and its wording pending. R1 does
  not edit another wave's note; the ledger fold can say it is gone.
- Load flakes seen: eight `rings/` and `single-definition/` files timed out once under a shared run, and all eight
  passed alone.

## Waves left

After R1: at most 6 (C1 and U4 in order 5 beside it; C2 and U5; A1; U6), so 6 to 7 counting this one.
