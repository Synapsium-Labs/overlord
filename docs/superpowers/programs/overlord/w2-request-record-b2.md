# W2 request record, PR B (second part): task note

The task note of the W2 piece "Request record", PR B, second part (wave 369): plan
[`w2-requests.md`](../../plans/2026-11-16-overlord-w2/w2-requests.md) Tasks B3 (the open door), B4 (the drop, close and
escalate doors) and B5 (the client rows, the skill tables and the gate rows), with §5, §6 (Figure 3), §8, §11 and §12, and
the questions they cite (RQ5, RQ12 to RQ15, RQ18, RQ19, F1, F2, F5, F12, F15). It records what Step 0 measured, every
departure by slug, what was built, the two plan follow-ups and how each was settled, the known limits, the one residual
outside this wave, the deviation numbers, the mutation rows and every command run. The coordinator folds it into the
programme ledger; this pull request edits no plan, spec or ledger.

**What a merge arms: nothing.** Every one of the four doors carries `overlord-route-v1` in `OVERLORD_DOORS`, a word no
server advertises yet, so the Overlord gate refuses every call `capability-missing` (501) at its step 2, before any read
that could fail and before any append. Nothing a running session sees changes at merge.

## 1. Step 0: what `main` held

Measured at `4e55247441` (the operator request doors, #4807), before any test was written.

| Name the tasks use | Where it is | What it is |
|---|---|---|
| `planRequestInsertInTx`, `applyRequestInsertInTx` | `server/src/coord/overlordRequestStore.ts` | The insert's read-only plan and its apply; the `open` move row takes an `actId`, null at open |
| `planRequestMoveInTx`, `applyRequestMoveInTx` | `server/src/coord/overlordRequestStore.ts` | The move's plan (revision compare, transition, actor) and its apply with an act id |
| `citationVerdict` | `server/src/coord/overlordRequests.ts` | Table 6, pure; its first rows (bound, repeat) need no facts |
| `citedMessageFacts` | `server/src/operatorModel/store.ts` | The private store's citing read, one read ledger line per id |
| `readShortlist` | `server/src/coord/requestShortlistRead.ts` | The code shortlist's reader (B1/B2); no production caller at `main` |
| `goalsFor` | `server/src/coord/ledgersStore.ts`, reached through `CoordStore` | A programme's pinned goals, read before the transaction (F15) |
| The act writer and `opens` | `server/src/coord/overlordActsStore.ts#writeActInTx` | Plan then append then row; `opens` and `requestId` are separate columns; no production caller at `main` |
| `openRequestActChecks` | `server/src/coord/overlordActsStore.ts` | Reads `kind = 'open-request' AND requestId IS NOT NULL` (call 5289) |
| The four act kinds | `shared/overlord.ts` | `open-request`, `drop-request`, `close-request` and `escalate-request` are all in the catalogue; B4 Step 3's fallback was not needed |
| `overlordDoors.ts`'s rows | `server/src/coord/overlordDoors.ts` | No request door rows; the request routes file did not exist |
| `LATER_DOORS` | `server/test/overlord-act-compensators.test.ts` | Held `POST /api/overlord/requests` for "request record B" |
| `mayActW2` | `server/src/coord/overlordMayActW2.ts` | The may-act decider's W2 door; its importers were pinned to none |
| `moveMessage` | `server/src/operatorModel/store.ts` | Spends or settles a cited message after the commit |

## 2. Departures, by slug

- **`request-doors-file-of-their-own`.** The plan put the four handlers in `server/src/coord/overlordRoutes.ts`. They are in a new
  file, `server/src/coord/overlordRequestRoutes.ts` (L4), with their deciders in `server/src/coord/overlordRequestDoors.ts` (L1).
  Every box-token Overlord door's routes file is a lane source of its own in the box-token census, and `overlordRoutes.ts` holds
  the operator's session-gated doors and no lane, so a box-token lane there would have broken the census's split.
- **`body-after-the-gate`.** The plan says "the gate call is the handler's first statement after the body parse". The gate
  census requires that a handler parse only `byId` and `byUuid` before the gate, and read nothing else, so the rest of the body
  is parsed after the gate passes. A bad body is still refused before any read or append.
- **`literal-registrations`.** The three move doors share one synchronous tail, `moveAfterGate`, but each is registered by its
  own literal `app.post` with its own inline `onRequest` and its own literal gate call: the gate census cannot see a route a
  helper registers or a gate call a helper makes.
- **`ladder-reread-for-the-cell`.** `mayActW2` takes the ladder cell of the door's act kind. The gate's pass does not carry it,
  so the door re-reads the ladder once (`rungStep` over the gate's own ladder port) and refuses `rung-below` on the cell it reads.
- **`open-act-programme-null`.** The open door's act row has no programme: at open the request is routed to no programme yet.
  The candidates and their goals ride the act's checks.
- **`move-plan-word-map-consolidated`.** The relay and the doors both mapped a refused move plan to a route word. That map is
  now one function, `movePlanRefusalWord` in `overlordRequests.ts`, and the relay calls it.
- **`relay-readers-reused`.** The open body's fields are read by the relay body's field readers (`relayBody.ts`, now
  exported), and the `programme.pick` ask quotes goals through `overlaps.ts#goalsText` (now exported): one reader per field.
- **`pick-goals-a-list`.** `programme.pick`'s ask carries each candidate's goals as a list aligned with the candidates. One
  joined string was tried and set aside: the decision model refuses `missing-field` unless the goals align with the candidates.
- **`door-tool-names-underscored`.** The plan names the door tools `open-request` and so on. A door tool name must match
  `^[a-z][a-z0-9_]{0,63}$`, so the tools are `open_request`, `drop_request`, `close_request` and `escalate_request`, each
  calling its `ccrc-api` row `request.open`, `request.drop`, `request.close` and `request.escalate`.
- **`escalate-request-door-only`.** The skill census reads the spec's Table 11.1e, which gives the word `escalate` to W3's item
  and question escalate doors. `escalate_request` is therefore a `DOOR_ONLY_TOOLS` row, taught in `routing.md`'s prose, not a row
  of `starting.md`'s door table.
- **`close-unowned-is-its-own-move`** (the plan's own slug, applied). The close door's move is `close-unowned` with actor
  `server`, so the move decider skips the owner guards; the door checks the F5 guards (taken, unanswered `needs-you`) and
  RQ12's "no other act and no open child" itself, through `closeDoorHeldBy` and `closeDoorVerdict`. The request move census
  records that one `server` call as a carve-out of the file's `overlord` row.
- **`subagent-script-slip`.** The two door test files were written by a Sonnet subagent. Once, it rewrote some lines of the
  open test with a one-off script instead of the edit tools, against the wave's rule; every later edit went through the edit
  tools, and the result was read and re-run here.

## 3. What was built

- **The open door** `POST /api/overlord/requests`: before its transaction, the citing read (`citedMessageFacts`, one ledger line
  per id), `citationVerdict`, the shortlist (`readShortlist`, 5 s at the door), the goals of each candidate and the decision ask.
  In one transaction: `planRequestInsertInTx`, `mayActW2`, `applyRequestInsertInTx` (the `open` move with act id null), then
  `writeActInTx` with `opens` and `requestId` both set to the new id (the coordinator's call 5289) and the decision checks it
  asked (`programme.pick`, `programme.any`). After the commit, each cited message is spent (a root) or settled (a child); a
  failure is logged and the request stands. A request with no citation is `origin: overlord`.
- **The drop, close and escalate doors** `POST /api/overlord/requests/:id/{drop,close,escalate}`: `requestById`, the close door's
  F5 guards, `planRequestMoveInTx` (the revision compare), RQ12's close verdict, `mayActW2`, `writeActInTx`, then
  `applyRequestMoveInTx` with the act's id. Escalate sends no mail. A drop's reason is masked before `coord.db`.
- **The client and the door process:** four `ccrc-api` rows (`request.open`, `request.drop`, `request.close`,
  `request.escalate`), behind the existing `request.*` splice and the `overlord-route-v1` word check, and four door tools.
- **The skill tables:** `starting.md`'s door table and `routing.md`'s doors paragraph.
- **The rows and censuses:** four `OVERLORD_DOORS` rows, four EXEMPT rows in `auth/gate.ts`, the box-token census's lane source,
  the manual's auth paragraph (one hundred and thirty-five machine lanes), the gate and doors censuses, the may-act importers, the
  request move callers, the relay callers, the fastify allowlist, the shortlist reader's one caller, and `LATER_DOORS` emptied.
- **The act writer pin** (ask 1205, condition 2): `overlord-act-writers.test.ts` now names every production caller of the act
  writer, the request routes file alone, and checks registration by registration that each calls the gate with its own
  `overlord-route-v1` row before it can reach the writer.

## 4. The two plan follow-ups

- **(a) `request-store-plans-run-the-stamp-check`: done here.** `main` did not do it. Both of the request store's plans now ask
  the sequence line's verdict (`sequenceLineVerdict`) and check every time is a safe integer inside the plan, so nothing can
  throw after the journal record: a bad value is `bad-field`, before any write. Cases in
  `overlord-request-stamp-precheck.test.ts`, describe "follow-up (a)".
- **(b) `act-and-request-writers-precheck-the-stamp`: done here.** It was a few lines inside the writer these doors call: the act
  writer's plan asks the act line's verdict, and serialises the checks in a `try`, before the append; either fault is `bad-row`
  with no append and no row. Cases in the same file, describe "follow-up (b)". The request writers are covered by (a).

## 5. Known limits

- **The four doors are the act writer's first production callers, unreachable until `overlord-route-v1`, which follows act
  journal B.** Act journal A's limit 7 (call 2162) keeps every act write unreachable before act journal B's adoption. The
  coordinator's ruling on ask 1205 accepts call sites behind the unshipped word. Measured: Table R1 row 2 of
  `w2-overlord-route-v1.md` makes act journal B a condition of shipping the word, so the word cannot ship first. The act writer
  pin reds if a caller appears in any other file, if a request door's row moves to another word, if a registration stops calling
  its gate before the writer, or if the word ships while a caller exists.
- **The doors' live behaviour past the gate is measured with a gate double.** The real gate's step 2 refusal is measured by the
  gate's own suite, and the pin above holds every registration to it.

## 6. A residual outside this wave: the routed-to label read of a pick record

The label store's `parseInline` (`labelQueueStore.ts`, wave 368's file, PR #4818) accepts string values only. A `programme.pick`
check stores its goals as a list, so `recordPartsOf` reads such a record `unreadable` and the routed-to label reader skips it.
The case "an owner who accepts the routed request labels the pick record routed-to, through the real label reader" is an
expected failure (`it.fails`) until that fix lands. The coordinator's rulings (mails 61597 and 61607): the fix goes in wave 368's
fix round; this wave keeps the expected failure, and flips it to a passing case once #4818 lands if this wave is still open,
otherwise the coordinator files the follow-up. The peer packet to that file's holder is mail 61590; its answer confirmed the
defect at #4818's tip. Call 5289's own case, which reads the act back through `openRequestActChecks` and the routed-to reader
and asserts the reader does not throw, passes.

## 7. Deviation numbers

D-9626, D-9627 and D-9628 were issued to this wave.

- **D-9626.** The four request doors live in a routes file of their own, `overlordRequestRoutes.ts`, with their deciders in
  `overlordRequestDoors.ts`, not in `overlordRoutes.ts` as Tasks B3 and B4 say (slug `request-doors-file-of-their-own`).
- **D-9627.** The door tools are `open_request`, `drop_request`, `close_request` and `escalate_request`, not the hyphenated
  names of Task B5, and `escalate_request` is a door-only tool taught in prose, because Table 11.1e gives `escalate` to W3
  (slugs `door-tool-names-underscored`, `escalate-request-door-only`).
- **D-9628.** The routed-to label reader cannot read a `programme.pick` record until wave 368's `parseInline` fix lands, so
  the full label case of call 5289 ships as an expected failure (§6).

## 8. Mutation rows

MUTATION_ROWS_PENDING

## 9. Commands run

COMMANDS_PENDING

## 10. What the ledger and the index should learn

- **Table W2's request record row:** PR B's second part is these four doors, in `overlordRequestRoutes.ts` (D-9626).
- **Lane R's file list** gains `server/src/coord/overlordRequestRoutes.ts` and `server/src/coord/overlordRequestDoors.ts`.
- **Act journal A's limit 7** now has its first call sites, each behind `overlord-route-v1` (§5); the act writer pin replaces
  "at merge no production caller exists".
- **The two follow-ups** `request-store-plans-run-the-stamp-check` and `act-and-request-writers-precheck-the-stamp` are closed
  by this pull request (§4).
- **A follow-up for wave 368 or after:** flip the expected-failure label case to passing once `parseInline` reads a list (§6).
