# Own lists W3: the reader switch

Overlord programme, wave 391, run 6123, ticket `own-lists-w3-reader-switch` (epic `follow-ups`). Spec
[`2026-12-14-overlord-own-lists-capture-design.md`](../../specs/2026-12-14-overlord-own-lists-capture-design.md), its
wave 3 (sections 4.3, 8 and 9). Base: main `e1454aafba` (W2, #5081). No deviation number was taken: the wave's allocated
block stays unused, and every departure below is named by slug. The wave also carries review 6121's corrections of W2
(F1 to F4, F6) and the W2 note's M3.

From this wave on, the Overlord's own lists are the ones the test box captured, read from `claude_build_own_lists` through
one helper. The hard-coded `CLAUDE_CODE_OWN_LISTS` (`{}`) is gone, and a build the table does not list reads `unmeasured`,
as every build did before.

## What was built

- **Step 0, a reader-refused answer is no fault (review 6121 F1).** A result the box sends that names this build, role
  and recipe but that this side's reader refuses (release skew in the result's shape) now travels as its own word.
  - The wire (`shared/agent-protocol.ts`): the outcome `unread`, admitted for an own-lists job only, with
    `ownListsReplyUnread` and `OWN_LISTS_UNREAD_DETAIL`. `shared/ownListsResult.ts#ownListsResultUnread` is the test
    (it names this build, role and recipe, and `readOwnListsCaptureResult` refuses it), and
    `shared/ownListsResult.ts#everyOwnListsCheckClean` is now the one evidence rule, which the result reader and the
    reader below both call.
  - The agent (`agent/src/testboxOp.ts#callBoxCapture`) finishes `unread` for an ended frame whose result is
    unread-shaped and whose bare frame reads; any other refused frame stays `unanswered`. This is the wave's one
    `agent/src` change, which step 0 needed.
  - The server: the remote arm (`server/src/remote/io.ts#testboxCapture`) passes this release's `unread` through, and
    turns an older agent's unread-shaped `answered` into `unread` as well. `server/src/testboxCapture.ts#answerOf` maps
    `unread` to the port's new kind `{ kind: 'unread', detail? }` for an own-lists job (any other recipe stays
    `unanswered`). The port's change is additive (`server/src/buildCaptureLane.ts#BuildCaptureAnswer`).
  - The lane (`server/src/buildCaptureLane.ts#ownListsPass`) stamps an `unread` try as sent with no fault, writes one log
    line (the box's detail flattened to one line of at most 200 characters), and asks again at the hour. It never gives a
    build up. The lane's own "not an own-lists result" branch stays, as defence in depth.
  - An older peer reads as before: an older server's outcome map lacks `unread`, so its reader refuses the reply and counts
    it as it did; an older agent sends `answered`, which the remote arm now tells apart.
- **Step 1, an operator reset and a given-up view (review 6121 F3).**
  - `shared/ownListsLane.ts#ownListsViewsOf` gains `faults` and `givenUp`, additively, from the one predicate
    `ownListsGivenUp` (which, like `countedFaults`, now takes `version: string | undefined`: no bound version gives
    nothing up). The builds read passes the bound recipe version.
  - The reset writer `server/src/coord/claudeBuildOwnListsStore.ts#resetOwnListsFaults` sets `faults` to 0 and clears the
    retry clock of one (build, digest) row; it decides nothing. The writer census in `single-definition/core-vocab` names
    its one caller.
  - The door is the operator's existing **Capture again** (`POST /api/testbox/builds/capture`, body unchanged). The pure
    decider `shared/ownListsLane.ts#captureAgainPlan` decides, from the trust row and the own-lists row, whether to
    requeue the trust capture, reset a given-up own-lists row, or both: 200 when either moved, 404 `not-found` only when
    the build has neither row, 409 `conflict` when neither applies. The route only reads, asks the decider and acts; a
    read or a write that throws answers 503 `unavailable`, and when the second write throws the detail says the first one
    landed.
  - The console (`pwa/src/fleet/TestBoxBuilds.tsx`) reads the builds answer's `ownLists` field through a small guard and,
    on a given-up build, says in plain words that it stopped asking the test box for the Overlord's own lists of this
    build after N tries with no answer, and that Capture again asks again; the button shows on that row. An older
    server shows nothing new.
- **Step 2, the reader and the helper.**
  - `shared/ownListsLane.ts#ownListsServedOf(rows, digest, version)` is the L1 rule: it keeps rows of the Overlord's role,
    this digest, `isCurrentOwnLists` (the current version, word `listed`, both lists, a time) and evidence for which
    `everyOwnListsCheckClean` holds (M3: the evidence is re-checked before its names are served; that rule needs an
    entry for every check, so empty evidence fails it). Each kept row maps `build -> { agents, skills }`.
  - `CoordStore.claudeBuildOwnLists(digest, version)` is its store read, a one-line delegate; it throws when the table
    cannot be read. The name is the one W2 left free (`row-read-named-for-rows`).
  - The helper, `server/src/continuity/overlordExpectedSurface.ts#overlordExpectedSurface` (L3, C3), takes
    `Pick<CoordStore, 'claudeBuildOwnLists'>` and the test seam `deps.overlordSandbox.ownLists`. The seam wins when given;
    otherwise it reads the table for `launchDigestOf('overlord')` and the recipe version, and fails closed to `{}` with
    no store or a read that throws (one `console.warn('ccrc-server: …')` line names the cause). Then
    `expectedSurfaceOf('overlord', lists)`.
- **Steps 3 and 4, every caller through the helper, the constant deleted.**
  - The four callers: the settle wiring in `server/src/server.ts`, `server/src/coord/overlordLadderRead.ts`
    (`launch-profile-unengaged`), `server/src/continuity/generationsLane.ts#holdOverlordStart` and
    `server/src/coord/overlordStartPass.ts`. Their ports widen to carry `claudeBuildOwnLists` (and the watcher's member
    list, `server/src/coord/ports.ts#WatcherCoordMember`). The generations hold reads the table only once a start is to
    be checked, after its settled, designation and start-read returns, as before the wave.
  - `CLAUDE_CODE_OWN_LISTS` is deleted from `shared/overlord-sandbox.ts`; `ClaudeCodeOwnLists` stays as the read's shape.
    `server/src/continuity/sandboxCheck.ts#expectedSurfaceOf` takes `ownLists` as a required argument. `sandboxVerdict`
    is unchanged and `sandboxCheck.ts` imports no store.
  - The guard, `server/test/single-definition/own-lists-reader.test.ts`, over parsed source (`server/test/scan/symbols.ts`),
    with a planted-path control on each arm: no file in `server/src` or `shared` names `CLAUDE_CODE_OWN_LISTS`; every call of
    `expectedSurfaceOf` in `server/src` is in the helper or its definition file; the helper is the only reader of
    `claudeBuildOwnLists`.
- **Step 5, review 6121's code-side records.**
  - F4: `shared/ownListsLaunch.ts#ARGV_PROBES` gains a `--settings` value holding a raw carriage return in valid JSON
    (`{\r"a":1}`), which the grammar's control class refuses. Before the probe, removing `\r` from that class moved
    neither the fingerprint nor the recipe version; with it, both move. The table's comment now says the probe table is
    finite, so a new flag-word character, or a loosening of the control class, needs its probe appended or the version
    does not move.
  - F6: `recipe-hash.test.ts`'s title and header say what it pins now (the frames and own-lists versions' values, moved
    on purpose when a recipe input changes). `server/src/coord/schema.ts`, entry 183's comment: `faults` counts the box
    faults, citing `shared/ownListsLane.ts#ownListsTryIsFault` (agreed by peer packet with Kit wave 18's worker, who
    holds that file; one comment-only commit). The lane header's own-lists paragraph is wrapped (no line over 127).
  - The own-lists recipe version moved, by the probe, from `74b15f0dd20f7cc1` to `e90adc903c5b747c`; the frames version
    is unchanged. See `recipe-version-moved`, below.

## Corrections and how each was met

| Correction | How it was met |
|---|---|
| Review 6121 F1: a reader-refused answer counted as a box fault, and the lane's "not an own-lists result" case fed a fake answer no arm produces | Step 0, above. The lane case now feeds `{ kind: 'unread' }`, what a real arm produces (attempt counted, `faults` 0, next try at the hour), and is measured red with the lane's `unread` branch off; the old fake-answer case stays, relabelled as defence in depth. Three `unread` tries in a row never give the build up. Transport cases go through the real remote arm. |
| Review 6121 F1: the given-up line said "answered 3 tries with no result" | It now says the test box "gave no answer to 3 tries (no result, a deadline, a lost link or an op error)", asserted in the three-tries case and measured red with the old words. The comments of `shared/ownListsLane.ts` say the same. |
| Review 6121 F2: the lane's F11 case cannot red for "a stored result not resetting the faults" | A new lane case: two faults, then a stored `unclean` result, then the next try is named at one hour, not two. With `faults = 0` dropped from `claudeBuildOwnListsStore.ts#recordOwnLists` it reds. It uses two faults, not one: `captureRetryAfterMs(1)` equals `captureRetryAfterMs(0)`, so a stale count of 1 would not show. |
| Review 6121 F3: no operator reset and no given-up view, before the table is load-bearing | Step 1, above: the reset through Capture again, the view's `faults` and `givenUp`, and the console's words. A reset row is named on the decider's next pass (a case measured red with the reset keeping `lastAttemptAt`). |
| Review 6121 F3: the faults are wider than "three link outages" | The list below. |
| W2 note M3: re-check a row's evidence before serving its names | `ownListsServedOf`'s evidence clause; null, empty, a missing check and an unclean check each leave the build out, measured red with the clause removed (lane, store and helper cases). |
| W2 note `given-up-build-not-shown` | Met by step 1; the builds read carries `faults` and `givenUp`. |
| Review 6121 F4: the recipe version does not move for an unprobed loosening | Step 5, above. |
| Review 6121 F6: the `schema.ts` comment, the `recipe-hash.test.ts` title and header, the lane header's width | Step 5, above. The other F6 items are records of the W2 note, below. |

### Every fault the lane counts

A fault is a SENT try that the box gave no answer to: one the transport maps to `unavailable`/`unanswered`
(`shared/ownListsLane.ts#ownListsTryIsFault`). Each counts one toward `BUILD_CAPTURE_FAIL_CEILING` (3), under the recipe
version it was sent with, retried at one hour, then two:

1. The link dropped after the send.
2. The request deadline passed with no reply.
3. The box refused with `capture-id-used` (the id was already queued, running or ended, so a job did go out).
4. Any agent op error other than `busy` (a not-sent word) and, for an own-lists job, `bad-request` (that is `not-taken` or
   `recipe-not-run`, which counts no attempt); and any other thrown error that is not a not-sent link error.
5. A reply the op's reader refuses that is not an own-lists result in another release's shape.
6. Outcome `answered` with no result: the box ended with nothing.
7. Outcome `unanswered` from the box itself.
8. Outcome `refused` with no refusal word, or with a word the map does not list.
9. The transport throwing inside the lane (its catch maps it to `unanswered`).
10. Outcome `unread` for a recipe other than own lists (its reader never admits the word).

Not faults: every not-sent word (no box, no runner, `busy`, the build absent on the box, a refused path, the recipe not
run or not taken, copy and admin-lane words), which count no attempt either; an own-lists `unread` answer; a result
skipped for another recipe version or digest; a result that is not an own-lists result; and a stored result, which sets
the count back to 0. A given-up build is asked again only after an operator's Capture again, a new recipe version, or a
new profile digest (a new row).

## Red-on-mutation cases the brief names, measured at the tip

| Case | Mutant (removed guard) | Red at the tip |
| --- | --- | --- |
| 1. An empty table reads every build `unmeasured` | `ownListsServedOf` starts from a seeded entry for the fixture build instead of `{}` (an empty table serves a name) | 19: own-lists-lane (13), own-lists-store (3), overlord-expected-surface (3) |
| 1. An absent store reads every build `unmeasured` | the helper's starting `lists` is a seeded entry instead of `{}` (no `coord` serves a name) | 1: overlord-expected-surface (1) |
| 2. A row of another digest reads `unmeasured` | `ownListsServedOf` drops the `r.digest !== digest` clause | 3: own-lists-lane (1), own-lists-store (1), overlord-expected-surface (1) |
| 3. A row of the current digest holds when the names are within it | `ownListsServedOf` keeps no row (the `out[r.build] = …` line replaced by `continue`) | 5: own-lists-lane (2), own-lists-store (1), overlord-expected-surface (2) |
| 3. The same | the helper asks the store for another digest (`'b'.repeat(64)` for `launchDigestOf('overlord')`) | 4: overlord-expected-surface (4) |
| 4. An older version reads `unmeasured` | `isCurrentOwnLists` drops `r.version === version` | 4: own-lists-lane (3), own-lists-store (1) |
| 4. A refused row reads `unmeasured` | `isCurrentOwnLists` drops `r.word === 'listed'` | 4: own-lists-lane (4) |
| 4. Empty or unclean evidence reads `unmeasured` | `ownListsServedOf` drops the `everyOwnListsCheckClean` evidence line | 6: own-lists-lane (5), own-lists-store (1) |
| 5. An unreadable table fails closed | the helper's `try`/`catch` removed (the read is a bare assignment) | 4: overlord-expected-surface (3), sandbox-ladder-input (1) |
| 6. A reader-refused answer counts no fault | `ownListsTryIsFault` also answers true for `unread` | 3: own-lists-lane-capture (2), own-lists-lane (1) |
| 6. The same, in the lane | `ownListsPass` passes `ownListsTryIsFault(answer) \|\| answer.kind === 'unread'` as the fault | 2: own-lists-lane-capture (2) |
| 6. A no-answer counts a fault | `ownListsTryIsFault` tests `why === 'unanswered-x'`, so `unanswered` is no fault | 3: own-lists-lane-capture (2), own-lists-lane (1) |
| 6. The same, in the lane | `ownListsPass` passes `ownListsTryIsFault(answer) && answer.kind !== 'unavailable'`, so `unanswered` is no fault | 2: own-lists-lane-capture (2) |
| 7. A reset row is picked on the next pass | `resetOwnListsFaults` keeps `lastAttemptAt` (`SET faults = 0` only) | 4: own-lists-store (1), testbox-builds-route (3) |
| 8. A caller that bypasses the helper reds | `overlordStartPass.ts` calls `expectedSurfaceOf('overlord', {})` beside the helper | 2: single-definition/own-lists-reader (2) |

Measured at 3145eaa213, each mutant applied alone, then reverted, and the suites green again.

## Mutants by step, measured as each step was built

Each was a temporary edit, run, then restored, and its suite was green again. The count of red cases is the one measured
at the commit that built the step, before later steps added cases. The tip table above is the one to count.

| Step | Mutant | Red cases |
|---|---|---|
| 0, wire | `ownListsResultUnread` without the build check | the unread "another build or role" case, `ownListsReplyUnread`'s matching case, the agent's "stays unanswered" case |
| 0, wire | `ownListsResultUnread` without the recipe check | the "no recipe" case, the agent's "stays unanswered" case |
| 0, wire | the reply reader admits `unread` for every recipe | "refuses it for build trust, delivery and frames" |
| 0, wire | `ownListsReplyUnread` without the envelope re-read | "envelope is off shape" |
| 0, wire | the own-lists arm never admits `unread` | the reader's unread case and the agent's unread answer |
| 0, wire | the agent without its `ended` check | survived at first; the "not an ended state" case was added and reds |
| 0, wire | the agent without its bare-frame read | "envelope malformed stays unanswered" |
| 0, wire | `everyOwnListsCheckClean` always true | the result reader's missing-check and unclean cases, and the one-rule case |
| 0, server | the remote arm's older-agent branch off, or forced on | the older-agent case; the off-shape, other-build and other-role cases |
| 0, server | `unread` mapped to `unanswered`, or for every recipe, or logged as dropped | the transport's unread row, the older-agent case |
| 0, server | the lane's `unread` branch off, or `unread` counted as a fault | the unread lane case; the three-unread-tries case |
| 0, server | the given-up line's old words | the three-tries case |
| 0, server | `faults = 0` dropped from `recordOwnLists` (F2) | the F2 lane case |
| 1 | the view's faults read without the version | 2 lane and 2 route cases |
| 1 | the reset keeps `lastAttemptAt`, or drops its digest clause | the store's reset cases, three route cases |
| 1 | the door resets any row, answers 404 on any missing trust row, or never resets | the route's given-up, conflict, both-moved and 404 cases; the writer census |
| 1 | a stray call of the reset writer in the lane | the writer census and its planted-path control |
| 1 | `captureAgainPlan` requeues whenever a trust row exists | 7 decider and route cases |
| 1 | the door's write try removed | the two write-throws route cases |
| 1 | `countedFaults` counting with no bound version | 5 view, predicate, decider and route cases |
| 1 | the console's guard without `givenUp`, the button on failed rows only, the words removed | the console's given-up, older-server, button and POST cases |
| 1 | the `unread` log line without its detail, or with it raw | the unread lane case; the one-line case |
| 2 | `ownListsServedOf` without its role, digest, `isCurrentOwnLists` or evidence clause | the lane's leave-out cases for each, the store's leave-outs, the helper's other-digest case |
| 2 | the helper without its try, ignoring the seam, or asking for another digest | the helper's throwing-store, seam and listed-row cases, and spec 9's held case |
| 2 | the store read keeping only the first row, or swallowing a throw | the store's read-back and unreadable-table cases |
| 2 | the helper without its `coord !== undefined` guard | equivalent: the try catches the error and the answer is still `{}`; kept for intent |
| 3, 4 | a new reference to `CLAUDE_CODE_OWN_LISTS`, a second `expectedSurfaceOf` call, a second reader of `claudeBuildOwnLists` in `server/src` | each arm of the guard, and only its own |
| 3, 4 | the generations lane's allowed-imports entry for the helper removed | the allowed-imports case |
| 3, 4 | the generations hold reading the table before its returns | "nobody designated: nothing is read" and the held case's read order |
| 3, 4 | the helper's catch removed, at the ladder | the ladder case where a throwing read leaves `launch-profile-unengaged` standing |
| 5 | `\r` removed from the control class, before and after the probe | unmoved before; after, the `\r` refusal case, the probe-list literal, the recipe-hash pin and the loosened case |

## Departures, by slug

| Slug | What and why |
|---|---|
| `unread-is-a-wire-word` | Step 0 adds an outcome word and a port kind rather than reusing `answered` with a flag, so the port keeps every distinction it receives (an adapter may not narrow one). It is additive: an older server refuses the word and counts it as before, an older agent's shape is told apart by the remote arm. |
| `agent-src-for-step-0` | `agent/src/testboxOp.ts#callBoxCapture` changes, which the brief allows when step 0 needs it: only the agent sees the ended frame's result before it is reduced to a word. |
| `reset-rides-capture-again` | The operator's reset is the existing Capture again door, its body unchanged, not a new door or field. A build's trust capture and its own-lists capture are both "capture this build again" to the operator. `pwa/src/lib/api.ts` is another wave's file, so it is not edited. |
| `builds-envelope-read-by-guard` | The console reads the builds answer's `ownLists` field off the response with `isRecord`, in the component, rather than through `pwa/src/lib/api.ts` (the same reason). |
| `reader-imports-the-version` | The helper imports `ownListsRecipeVersion` from `shared/ownListsResult.ts` (a pure computed constant) rather than taking it through four callers' wiring. The lane keeps its bound `deps.ownListsRecipeVersion`. |
| `reset-outside-candidates-waits` | A reset row is named on the decider's next pass only while its build is a candidate (the newest trusted build, or one a session runs). A reset row of any other build waits until it is one again. The decider asks only candidates by design (`bounded-to-session-builds`, W2). |
| `writes-not-one-transaction` | Capture again's two writes (the trust requeue and the own-lists reset) are two statements. A throw from the second answers 503 with a detail saying the first one landed. |
| `unreadable-table-refuses-capture-again` | The door reads the own-lists row before it decides, so while that table cannot be read it answers 503 `unavailable` for every build, a failed trust capture included, where before this wave it requeued that one. Nothing moves; a route case pins it. Deciding on half the facts would let the door answer 409 for a given-up row it cannot see. |
| `unreadable-table-warns-each-read` | While the table cannot be read, the helper writes its warn line on every ladder read and pass. An unreadable table in `coord.db` is an incident, and the line is its alarm; no shared dedupe owner exists for it. |
| `text-helper-across-contexts` | The `unread` log line flattens the box's detail through `server/src/childReclaimSweep.ts#childReclaimDetailText`, the server's one helper for foreign text in a log line (pure, L1), which `collectLane.ts` already reuses. Moving it to a shared kernel is a later, separate step. |
| `own-lists-fixture-through-the-store` | Two tests (`sandbox-ladder-input`, `overlord-constitution-predecessor`) mocked the old default; they now hand their fixture lists through a fake store's `claudeBuildOwnLists`, so they run the real helper. |
| `f2-case-two-faults` | The F2 lane case uses two faults, not one, for the reason in the corrections table. |
| `recipe-version-moved` | The F4 probe moves the own-lists recipe version (`74b15f0dd20f7cc1` to `e90adc903c5b747c`). Rows of the old version read `unmeasured` until the lane captures them again under the new one; the box's agent must carry the same release, or its results are skipped as `another-version` (no fault); faults counted under the old version stop counting. |
| `schema-comment-by-peer-packet` | `server/src/coord/schema.ts` is Kit wave 18's claim; its holder agreed to the one comment change, in its own commit. |
| `early-edit-under-lapsing-claim` | A reported slip: step 0's first commit edited `server/src/testboxCapture.ts` (a stopgap arm so the typecheck passed) while W2's lapsing claim on it still stood, about a quarter of an hour before it lapsed; its holder's run was closed. |
| `one-heredoc-append` | A reported slip: one test block was first appended to `own-lists-lane.test.ts` with a shell heredoc. It was reverted and redone with the file tools; nothing of it remains. |
| `mutants-restored-by-checkout` | A reported slip: step 0's server half restored its temporary mutants with a git checkout of the file rather than with the file tools. Only committed content came back. |

## Records of the W2 note, for the ledger

The W2 note (`own-lists-w2-server-side.md`) is not edited here. Review 6121 asks these of its record:

- **F1.** The `own-lists-retry-ceiling` row says "an answer that is not an own-lists result" counts no fault and that
  release skew "is no longer a limit". Before this wave a reader-refused answer did count (that branch was dead in
  production); from this wave it travels as `unread` and counts none.
- **F2.** Mutant row 6 ("a stored result not resetting the faults | the store's reset case, the lane's F11 case"): the
  F11 case cannot red for it. Read it as the store's reset case and this wave's F2 lane case.
- **F3.** The faults are wider than "three link outages" (the list above), and "Waves left" listed only M3 for W3.
- **F6.** Item "exactly the columns of spec 4.3": the table has 15 (`faults` and `faultVersion` added; the
  `migration-positional` row records them). "Nothing else pins it or the fingerprint text": `own-lists-launch.test.ts`
  ("covers every probe the brief names") pins every fingerprint answer as a literal (26 since this wave). The mutant
  table's "16 lane cases" was exact at an intermediate commit (20 at W2's tip), and "two lane cases" for the back-fill
  and fallback mutants is three. The `migration-positional` row says each rewind suite gains only the drop line, but
  `coord-db.test.ts` gained version pins only. The lane header's wrap is now met (step 5).
- **F4.** "The recipe version moves when the argv rule loosens" holds for the probed loosenings only; the probe table's
  comment now says so, and the `\r` probe is added.

## Known limits

- **A waiting decider can starve an older build** (review 6121 F5, on record as W2's `wait-never-skips-ahead`). A newest
  trusted build whose row holds a stored non-listed word forever, or whose box answers `unread` every time (a box on
  another release, or a box-side fault the reader refuses), is asked again at its spacing and not given up by those
  answers, and an older trusted build a session runs is not reached. From this wave the table is load-bearing, so it matters when the
  Overlord is pinned below a newest build that never lists: its build reads `unmeasured` and Start stays closed.
- **Fail closed everywhere.** An empty table, a missing row, an older version, a refused row and unclean or empty
  evidence all read `unmeasured`, as before the wave.

## Waves left for own lists after this one: 0 to 1

1. **W4, only if the operator's first Start after this wave shows extra skill names** (spec section 6).
