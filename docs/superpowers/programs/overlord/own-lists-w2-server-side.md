# Own lists W2: the server side

Overlord programme, wave 388, run 6079, ticket `own-lists-w2-server-side` (epic `follow-ups`). Spec
[`2026-12-14-overlord-own-lists-capture-design.md`](../../specs/2026-12-14-overlord-own-lists-capture-design.md), its
wave 2 (sections 2, 4.2, 4.3, 8 and 9). Base: main `363d3530ea` (W1b, #5062). W1c (the box's runner, run 6078) ran beside
this wave. No deviation number was taken: the wave's allocated block stays unused, and every departure below is named by
slug. A pre-landing round (below) followed review 6091 and, once W1c merged, review 6098 of W1c.

## What was built

- **The L1 decider, `shared/ownListsLane.ts`** (ring L1, context C3). It imports only `shared/` siblings and no `node:*`,
  so the lane passes the digests in.
  - `nextOwnListsJob` walks the candidate builds, newest first: the newest trusted build, and every other trusted build a
    live session runs (the sessions' builds, which the lane's sweep already carries; null, empty or unmeasured means the
    newest trusted build only). It picks the first whose row for the Overlord's current digest is missing, holds no
    result, is refused, or holds another recipe version, once its retry is due. A row inside its spacing makes it answer
    null. A build given up (the retry bound, below) is skipped.
  - `ownListsToStore` is the store rule. It skips a result of another recipe version (`another-version`) or another digest
    than the server's (`another-digest`). A `listed` result is stored less the profile's own names: the surface's `skills`
    and the keys of its `readerTypes`. Any other word is stored with no names.
  - `ownListsViewsOf` is the builds read's view: words and stamps, no names.
  - `OWN_LISTS_LANE_ROLE` is `overlord`, the only row captured (spec 4.3, "Only the Overlord's row").
- **One owner of the trust predicate.** `shared/deliveryLane.ts#trustedBuildsNewestFirst` is new, and
  `newestTrustedBuild` now derives from it, so the delivery lane and this lane read one rule.
- **The table and its one writer.**
  - `claude_build_own_lists` is a migration of its own, a new table only, with exactly the columns of spec 4.3 and the
    key (build, digest).
  - `server/src/coord/claudeBuildOwnListsStore.ts` is in the frames store's idiom: synchronous, the handle passed in.
    `claudeBuildOwnListRows` reads a row whole or with all seven result fields null; `markOwnListsAttempt` stamps a try;
    `recordOwnLists` stores a result.
  - `CoordStore` keeps one-line delegates, and `WatcherCoordMember` gains the three members.
  - `single-definition/core-vocab.test.ts` lists the store in `HANDLE_HOLDERS`. It holds the one writer with a census: the
    table's SQL writes appear only in the store, its `CREATE TABLE` only in `schema.ts`, and the two writing delegates are
    called only from the lane and the store. Each guard has a planted-path control.
- **The lane pass, `server/src/buildCaptureLane.ts#BuildCaptureLane`.**
  - Order: when no trust job went out, the own-lists pass runs before delivery and frames, and a pass that names an
    own-lists job sends nothing else.
  - The job carries the build, the recipe and the role word `overlord`, and nothing else.
  - It stamps the try after the send, by the delivery and frames rule: a not-sent word counts no attempt.
  - It reads the answer through `readOwnListsCaptureResult`, acts on `ownListsToStore`'s answer, and writes only
    through the store.
  - The digest is `launchDigestOf('overlord')`, overridable in the deps for tests. The recipe version is a dependency,
    `ownListsRecipeVersion`, bound in `server/src/index.ts` only (review 6091 K2); while it is absent (a test, a script),
    the pass sends nothing.
- **The port and its arms** (W1b's departure `answerof-arm-with-wave-2`, review 6004 m7).
  - `BuildCaptureJob` takes `recipe: 'own-lists'` with `role`.
  - The `testboxCapture` member of `FleetIO` takes `[build, 'own-lists', role]`, in its local arms and its remote arm,
    and an ask with no role answers `not-started` and sends nothing.
  - The remote arm maps an older agent's `bad-request` to an own-lists job to `not-taken`, with its own detail
    `OWN_LISTS_BAD_REQUEST_DETAIL`, beside the delivery and frames details.
  - `server/src/testboxCapture.ts` maps an own-lists `not-taken` to `recipe-not-run` (no attempt), and the box's closed
    connection lands there too. It reads an answered reply's `ownLists` field.
- **The builds read.** `GET /api/testbox/builds` gains `ownLists`: per build, the stored word of the Overlord's row for
  the server's current digest, with its version, time, attempts, retry clock and not-sent word, and no names. The field
  is additive, and no console surface reads it yet.

## Corrections and how each was met

| Correction | How it was met |
|---|---|
| W1b's `answerof-arm-with-wave-2`: `answerOf`'s own-lists arm and the remote arm's `bad-request` mapping land with the port's widening | Both arms are built, each with a case measured red. An older agent's `bad-request` reaches the lane as `recipe-not-run`, with `attempts` staying 0, in a case driven through the real transport. |
| Brief: "the lane stores nothing for a refused, unclean, plugin-named or other-version result, nor for a digest other than the server's" | Refusals store their word and no names. Another version or digest stores no result at all (the attempt is stamped). One case each. |
| Brief: "a profile digest change queues a new job" | A case stores a current row under one digest, then changes the lane's digest and sees a new job. |
| Brief: "a red case when the lane writes outside the store" | The lane suite reads the lane's parsed source (`scan/symbols.ts`): no SQL statement and no `prepare` or `exec` call. The writer census in `core-vocab` adds planted-path controls. A first text scan of the lane was refused by `advance-switches` (no new literal source pin over a `server/src` file) and was rekeyed. |
| Brief: the decider's cases (untrusted never picked, newest first, retry due and not due) | All in `own-lists-lane.test.ts`, each measured red. |
| Brief: the migration slot is contested | Settled by peer packet with Kit wave 17's worker (`migration-positional`, below). |
| Task review: the writer census had no in-suite red control | Two planted-path controls were added, each measured red by narrowing its pattern. |

## Mutants, each measured red with the guard removed or changed, then restored

- **The decider:**
  - the trust filter;
  - the newest-first sort;
  - the wait turned into a skip;
  - the currency check without its version and word;
  - the digest key dropped from the row match;
  - the version skip;
  - the digest skip;
  - the skills subtraction;
  - the agents subtraction.
- **The port and arms:**
  - the transport's role-less refusal;
  - the answered `ownLists` read;
  - the `not-taken` mapping;
  - the remote `bad-request` mapping;
  - the remote role-less refusal;
  - the local role-less refusal.
- **The store:**
  - the version shape check;
  - the word's own-property check (it first survived, and three cases were added);
  - the list element check;
  - the role filter;
  - the build-grammar filter;
  - the sent and not-sent attempt rule;
  - the record upsert keeping attempts and clearing `notSent`;
  - the writer census against a planted write and call.
- **The lane:**
  - `ownListsToStore` bypassed (the version, digest and subtraction cases);
  - every try stamped `sent`;
  - the own-lists pass moved after delivery;
  - a planted SQL statement in the lane, then a planted `prepare` call (the parsed-source case, one arm each).
- **The builds read:**
  - the field removed;
  - another digest passed.

## Pre-landing round (fix-round 64175)

In the order the coordinator set, each a commit of its own:

1. **The merge of `origin/main`** (W1c #5091, D-9770, D-9771). Measured conflicts: `server/src/coord/schema.ts` (both
   sides added migrations at the end) and the five rewind suites that count entries (`coord-db`, `limit-samples-store`,
   `overlord-autostart-store`, `overlord-consent-store`, `run-close-switch`). Resolution: `main`'s blocks and comments
   kept byte-identical; this table's entry renumbered to 183 after them; in each suite only this table's drop line (first)
   and the version pins changed. See `migration-positional`.
2. **The recipe version moves when the argv rule loosens** (review 6098 F2 and F3). `shared/ownListsLaunch.ts` builds the
   verdict from its two patterns (`ownListsArgvVerdictWith`, `OWN_LISTS_ARGV_GRAMMAR`; the real verdict is that builder
   over the real patterns, one body), and the probe table gains seven probes: valid JSON holding a quote, a raw DEL, a
   newline (`--settings`) and a tab (`--agents`), and the flag words `a/b`, `a:b` and `a+b`. Cases mutate the RULE through
   the builder and show both the fingerprint and the version move; two F3 cases refuse the newline and tab forms at word 1
   with rule `json-quote-or-control`. **The recipe version changes value, as expected: `a7078779d1f6e965` becomes
   `74b15f0dd20f7cc1`.** Its one pin (`recipe-hash.test.ts`) moved; nothing else pins it or the fingerprint text, and the
   frames version is unchanged.
3. **The version is bound** in `server/src/index.ts` (review 6091 K2): `recipe-version-bound-in-index`.
4. **K1, the decider bounded to builds a session runs**: `bounded-to-session-builds`.
5. **Tests.** M1 (review 6091): the local arm hands the role to the box's capture as its sixth argument. M2: a current row
   of another role for the same build and digest is not this role's row. F3: above. F4 (review 6098): the `researcher` row,
   the one without `--agents`, runs end to end through the real runner. F10: the digest parity block, its header and its
   variable say "near-miss", not "mutant"; no digest function is mutated there.
6. **The retry bound**: `own-lists-retry-ceiling`.
7. **M3, for W3.** The store accepts a `listed` row with any well-formed evidence list, an empty one included; the "every
   check clean, list complete" rule lives in the wire reader (`shared/ownListsResult.ts`) and the lane is the table's only
   writer. W3's one reader of the table must re-check the evidence list (non-empty, every check present and clean) before
   it serves a row's names, or state that the writer is the guard.
8. **M4.** Commit `d25b9542c1`'s message says "Migration 180"; the entry is 183 now (181 after the first merge). Commit
   messages are immutable, so the message stays; the code, the schema comment and the tests say 183.

### Mutants of the round, each measured red, then restored

| Step | Mutant | What went red |
|---|---|---|
| 2 | quote arm removed from `QUOTE_OR_CONTROL` | before the fix: version unchanged (`a7078779d1f6e965`); after: version `f033284d58547799`, 5 launch cases |
| 2 | control range removed | before: unchanged; after: `ec6077bfaf369ee3`, 5 cases, both F3 cases among them |
| 2 | DEL removed | before: unchanged; after: `3652da17dcd67223`, 4 cases |
| 2 | `FLAG_WORD` widened by `/` | before: unchanged; after: `302216646e468bb0`, 2 cases |
| 2 | `FLAG_WORD` widened by `:` | before: unchanged; after: `be9ea31ca341be88`, 2 cases |
| 2 | `FLAG_WORD` widened by `+` | before: unchanged; after: `52c15004469e5b30`, 2 cases |
| 2 (F3) | control range dropped at the argv check only, the row grammar's use kept | both F3 cases, among 6 |
| 4 | every trusted build a candidate (the back-fill back) | the no-back-fill case, the three fallback cases, the null case, two lane cases |
| 4 | session builds only (newest-trusted arm dropped) | the new-profile case, the fallback cases, 16 lane cases |
| 4 | an empty or unmeasured list falls back to every trusted build | the fallback cases for null, `[]` and `[null]`, two lane cases |
| 4 | an untrusted session build admitted | both untrusted cases |
| 5 (M1) | `const role = undefined;` in the local arm | the local arm's role case |
| 5 (M2) | the row match's role check dropped | the other-role case |
| 5 (F4) | the runner composes `launchRowOf('overlord')` | the `researcher` case |
| 5 (F4) | the result takes `boxLaunchDigestOf('overlord')` | the `researcher` case |
| 6 | the ceiling check removed | the lane's three-tries case, the decider's given-up case |
| 6 | faults counted across recipe versions | the lane's three-tries case, the decider's other-version case |
| 6 | the spacing kept flat at one hour | the lane's three-tries case, the decider's two-hour case |
| 6 | a stored result not resetting the faults | the store's reset case, the lane's F11 case |
| 6 | a not-sent try counting a fault | the store's not-sent case |
| 6 (final) | every sent try counts a fault (the lane passes `true`) | the lane's release-skew case and its not-an-own-lists-result case |
| 6 (final) | `ownListsTryIsFault` answers true for any answer | its decider case, and the same two lane cases |
| 6 (final) | `ownListsGivenUp` reads `>` for `>=` | the given-up predicate case, the decider's given-up case, the lane's three-tries case |
| 6 (final) | the store reads `faults` raw | the store's whole-`faults` case |
| 6 (final) | the binding line deleted from `server/src/index.ts` | the binding test's "exactly once" case |
| 6 (final) | a second assignment of the field in the lane | the binding test's "no other source" case |

## Corrections to W1c's note (`own-lists-w1c-box-runner.md`), for the ledger

The ledger guard refuses an edit to an existing programme note from a feature branch, unless the head commit carries a
`Ledger-Edit: <reason>` trailer (its edit arm's escape, `.github/ci/ledger-guard.mjs`), which the coordinator may choose
instead. The text is placed here for the coordinator to fold: review 6098's record findings on W1c's note are here, as
replacement text.

- **F1, the follow-up's example.** Replace "(for example a build that refuses a flag)" with "(for example a build that
  became itself and was then read as another process)". A build that refuses a flag runs with exactly the composed
  words, passes the process checks and lands on the other fault arm: "exited before it recorded anything"
  (`agent/src/testbox/captureOwnListsRun.ts`). Add: "Both arms answer a box fault, and any build that rejects the
  composed argv answers one on every pass. The lane's retry bound (W2, `own-lists-retry-ceiling`) gives such a build up
  after three tries, an hour then two apart, under one recipe version."
- **F5, a departures row.** `prompt-request-is-any-messages-request`: the drive waits for any `messages` request whose last
  user message holds the mark, where spec 4.2 says "the first main-thread request". The stand-in cannot tell the main
  thread (it records only the route and the body; the thread label is in the transcript), so this is the only observable
  form, and it fails closed: a too-early `/exit` leaves no main-thread marker, so the read is `unmeasured`.
- **F6, `real-tmux-cases-skip-here`.** Replace with: "The real-tmux cases are, in `agent/test/testbox-capture-runner.test.ts`,
  'runs the good build in its own tmux server on a test-only socket, and the capture passes', 'starts the build from two
  words tmux runs with no shell, under the fixed shell, when the caller's shell refuses logins' and 'on a real tmux the
  pane's process cmdline is the build's path then the argv words', and in `agent/test/testbox-capture-delivery-run.test.ts`
  'starts the build with no shell under the fleet config, and gives it the capture's environment, whatever the config
  adds'. Each skips when no tmux is found at the paths the suite tries, when the socket path passes 100 bytes, or when the
  temp root fails `CAPTURE_PATH_SET` (a `+` in a fleet session's temp root does it); the cmdline case also without
  `/proc/self/cmdline`, the delivery case without `/proc/self/environ`. The arbiter is CI's `test (agent)` leg (on
  `ubuntu-24.04` for a pull request, its temp root under `/tmp`), where they should run; nothing fails the leg if they
  skip, so a runner image without tmux would skip them silently." Review 6098 measured that they skip on the fleet, not
  that they pass in CI.
- **F7, four record errors.** (a) The "Shared readers (16)" headline lists 15: read "(15)". (b) The final fix wave's
  mutant "the life read after a process check that is not clean removed" describes a mutant, not the code: the read is
  still in `captureOwnListsRun.ts`; read it as "the life read ... removed, as a mutant". (c) `version-covers-the-spec-inputs`
  also leaves out the renderer, the composition, the checks' decision logic and the drive; add them to its list of what a
  change does not re-capture. (d) `del-spelled-as-jq-spells-it` holds for the renderer only: the launch composes
  `--settings` with `JSON.stringify` and the argv grammar refuses a raw DEL, so a row holding a DEL is refused on the box
  (fails closed; no row holds one today).
- **F8, a departures row.** `unclean-places-by-reader-alone`: four of the eight checked places (a plugin entry appearing,
  HOME, process environment, process argv) have an unclean case through a full capture; the other four before-launch
  places (config-only, work folder, parents, managed settings) have one through the check reader over an in-memory seam.
  The runner stops on any unclean before-check in one branch, which the HOME case runs, so coverage holds in substance.
- **F9.** W1c's move commit for the hash also added the console-graph block of `recipe-hash.test.ts`; the rule that a
  move commit changes only imports held for the characterised cases, and the new guard belonged in its own commit. The
  case pins the frames version and the own-lists version; the delivery version keeps its own hash copy and is checked by
  shape only.
- **F10.** Done in code by this round (above).

## Departures, by slug

| Slug | What and why |
|---|---|
| `wait-never-skips-ahead` | While the newest unfinished trusted build's row is inside its retry spacing, the decider answers null rather than moving on to an older build. So a box that keeps refusing costs at most one own-lists job an hour, and delivery and frames, which run after this pass, are never starved. |
| `bounded-to-session-builds` | Replaces the first build's `back-fill-older-trusted-builds` (the coordinator's ruling K1, call 5779, review 6091 K1). The decider captures the newest trusted build, so a new profile is listed before any session moves, and every other trusted build a live session runs; it never back-fills an older trusted build no session runs. The sessions' builds are the ones the watcher already sweeps the capture lane with (`FleetSession.version`, one reader for the trust pass and this one); a null adds nothing, and a null, empty or all-null list falls back to the newest trusted build only. |
| `no-copy-on-build-absent` | Unlike the trust pass, the own-lists pass never copies a build to the box. A build the box lacks stays not-sent, asked again every hour. |
| `recipe-version-bound-in-index` | Replaces `recipe-version-unbound`. W1c computes `ownListsRecipeVersion`; once it merged, `server/src/index.ts` binds it, in that one place, after the argv probes were fixed (review 6098 F2), so from this PR on production sends own-lists jobs. |
| `own-lists-retry-ceiling` | Review 6098 F1 and F11, narrowed by the final review (Important 1). Only a BOX FAULT counts: a sent try answered `{ kind: 'unavailable', why: 'unanswered' }` (the box ended with no result, the job went unanswered, or the transport threw), decided by the one L1 predicate `shared/ownListsLane.ts#ownListsTryIsFault` and passed to the store by the lane. It adds one to `faults`, under the recipe version it was sent with (`faultVersion`). A sent try answered with anything else counts no fault: a result skipped for another version or digest (release skew), an answer that is not an own-lists result, and a stored result. Every sent try is still an attempt and stamps the retry clock; a not-sent try (`recipe-not-run`, `build-absent`, no box) counts nothing. At `BUILD_CAPTURE_FAIL_CEILING` (3) faults the build is given up, by the one predicate `ownListsGivenUp` (the decider's skip and the lane's one log line, written at the try that moves the row from not given up to given up, both read it): never sent again under that recipe version. The spacing is `captureRetryAfterMs(faults)`: one hour, then two. Both constants are the build-trust lane's own (`shared/claudeBuildTrust.ts`), imported. Reset: a stored result of any word sets `faults` to 0; a new recipe version (a runner release) restarts the count; a new profile digest is a new row. A refused word such as `unclean` is a stored result, so it is asked again at the hour, as before (F11). Known limits: a thrown transport call and a box that ends with no result read alike (`unanswered`), so three link outages in a row, an hour then two apart, give a healthy build up until the next recipe version, and there is no operator reset. A server ahead of the agent (release skew) is no longer a limit: those answers are asked again at the hour until the box catches up. |
| `given-up-build-not-shown` | Final review Minor 3. The builds read (`ownListsViewsOf`) does not carry `faults`, so a given-up build reads as word null with its attempts, like one still being retried. Showing it is a follow-up, beside `dead-digest-rows-kept`. |
| `row-read-named-for-rows` | The row read is `claudeBuildOwnListRows`. The name `claudeBuildOwnLists` is left for wave 3's reader, which answers `ClaudeCodeOwnLists` (spec 4.3, "The one reader"). |
| `migration-positional` | `main` ended at entry 179, and Kit wave 17 (#5055) takes 180 on its own branch. By peer packet (mail 63735, answered 63740 and 63744), this entry is the slot after Kit wave 17's. Kit wave 17 landed first, so on the first merge of `origin/main` this entry became 181, by the resolution the coordinator ruled (mail 63813). The second merge (pre-landing round) brought `main`'s 181 (D-9770) and 182 (D-9771), so this entry is now **183**, the last. Every block and comment of `main`'s is byte-identical; the rewind suites (`coord-db`, `limit-samples-store`, `overlord-autostart-store`, `overlord-consent-store`, `run-close-switch`) each gain only this table's drop line, first, and their version pins (`limit-samples-store`'s offset is now 58). Kit wave 18 also holds a table at 183 on its own unmerged branch: whoever lands second renumbers. The table gained two columns in the pre-landing round (`faults`, `faultVersion`, the retry bound), agreed by peer packet with that branch's worker. |
| `refused-row-is-stored` | A refusal of the server's digest and version stores its word, evidence and no names, so the builds read can show it. Another digest or version stores no result. |
| `dead-digest-rows-kept` | A profile change leaves the old digest's rows in the table. The builds read filters them out. Pruning them is a follow-up. |
| `builds-read-key-pin` | `delivery-lane-capture.test.ts`'s exact-key pin of the builds answer gains `ownLists`. The console's reader (`pwa/src/fleet/TestBoxBuilds.tsx`) reads `claudeBuilds` by name and ignores the rest. |
| `one-shell-edit` | One fixture string in `testbox-builds-route.test.ts` was changed by a shell substitution rather than the file tools (a reported slip). The change is the same literal replacement. |

## Waves left for own lists after this one: 1 to 2

W1c, the box's runner, is on `main`, and the recipe version is bound.

1. **W3, the reader switch:** one helper reads the table, and `CLAUDE_CODE_OWN_LISTS` is deleted. It re-checks a row's
   evidence before serving its names (M3, above).
2. **W4, only if the first Start after W3 shows extra skill names** (spec section 6).
