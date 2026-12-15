# Own lists W2: the server side

Overlord programme, wave 388, run 6079, ticket `own-lists-w2-server-side` (epic `follow-ups`). Spec
[`2026-12-14-overlord-own-lists-capture-design.md`](../../specs/2026-12-14-overlord-own-lists-capture-design.md), its
wave 2 (sections 2, 4.2, 4.3, 8 and 9). Base: main `363d3530ea` (W1b, #5062). W1c (the box's runner, run 6078) ran beside
this wave. No deviation number was taken: the wave's allocated block stays unused, and every departure below is named by
slug.

## What was built

- **The L1 decider, `shared/ownListsLane.ts`** (ring L1, context C3). It imports only `shared/` siblings and no `node:*`,
  so the lane passes the digests in.
  - `nextOwnListsJob` walks the trusted builds, newest first, and picks the first whose row for the Overlord's current
    digest is missing, holds no result, is refused, or holds another recipe version, once its retry is due
    (`BUILD_CAPTURE_RETRY_MS`). A row inside its spacing makes it answer null.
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
    `ownListsRecipeVersion`; while it is absent, the pass sends nothing.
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

## Departures, by slug

| Slug | What and why |
|---|---|
| `wait-never-skips-ahead` | While the newest unfinished trusted build's row is inside its retry spacing, the decider answers null rather than moving on to an older build. So a box that keeps refusing costs at most one own-lists job an hour, and delivery and frames, which run after this pass, are never starved. |
| `back-fill-older-trusted-builds` | Once the newest trusted build's row is current, older trusted builds are captured one a pass, newest first, ahead of delivery and frames (spec 4.3, "newest first"). A build the box no longer holds answers `build-absent`, a not-sent word, so its row waits out the spacing and delivery runs meanwhile. If the back-fill proves wasteful, a bound to the builds a session runs is a one-line change in the decider. |
| `no-copy-on-build-absent` | Unlike the trust pass, the own-lists pass never copies a build to the box. A build the box lacks stays not-sent, asked again every hour. |
| `recipe-version-unbound` | W1c computes `ownListsRecipeVersion`, and it was not on `main` when this branch was built. The lane takes the version as a dependency, and production sets none, so the pass sends nothing until it is bound in one place after W1c merges. |
| `row-read-named-for-rows` | The row read is `claudeBuildOwnListRows`. The name `claudeBuildOwnLists` is left for wave 3's reader, which answers `ClaudeCodeOwnLists` (spec 4.3, "The one reader"). |
| `migration-positional` | `main` ended at entry 179, and Kit wave 17 (#5055) takes 180 on its own branch. By peer packet (mail 63735, answered 63740 and 63744), this entry is the slot after Kit wave 17's. Kit wave 17 landed first, so on the merge of `origin/main` this entry became 181, by the resolution the coordinator ruled (mail 63813). Kit's block stays 180 unchanged, and the rewind suites drop this table first, then Kit's. In `run-close-switch`, Kit's comment said its table is "dropped first", and now says "dropped second". The rewind suites `overlord-autostart-store` and `overlord-consent-store` each gained the drop line as well, at the holder's suggestion, and `limit-samples-store`'s pin moved by one. |
| `refused-row-is-stored` | A refusal of the server's digest and version stores its word, evidence and no names, so the builds read can show it. Another digest or version stores no result. |
| `dead-digest-rows-kept` | A profile change leaves the old digest's rows in the table. The builds read filters them out. Pruning them is a follow-up. |
| `builds-read-key-pin` | `delivery-lane-capture.test.ts`'s exact-key pin of the builds answer gains `ownLists`. The console's reader (`pwa/src/fleet/TestBoxBuilds.tsx`) reads `claudeBuilds` by name and ignores the rest. |
| `one-shell-edit` | One fixture string in `testbox-builds-route.test.ts` was changed by a shell substitution rather than the file tools (a reported slip). The change is the same literal replacement. |

## Waves left for own lists after this one: 1 to 2

W1c, the box's runner, runs beside this wave.

1. **W3, the reader switch:** one helper reads the table, and `CLAUDE_CODE_OWN_LISTS` is deleted. Before or with it,
   the recipe version is bound in one place, once W1c is on `main`.
2. **W4, only if the first Start after W3 shows extra skill names** (spec section 6).
