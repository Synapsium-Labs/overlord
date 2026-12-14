# Renewal keeps chat history (wave 375, run 5923)

Plan: `docs/superpowers/plans/2026-12-13-renewal-keeps-chat-history.md`. Deviations D-9647, D-9648, D-9649, D-9662 and
D-9663 are defined in the plan's ledger (the last two in fix round 1). The coordinator's ruling on the plain-session question (option A) is recorded in the plan's "Where things
stand".

**Harness dependence.** None added. The chain read uses the continuity store's generation lineage and the registry's row
incarnation, both product facts. Nothing reads Claude Code's internal state beyond the transcript files the stream already
read.

## What was built

- **No reset on a rotation** (`pwa/src/stores/session.ts`, `pwa/src/session/olderPages.ts`). A `rotated` frame keeps every
  event already drawn and adds a rotation row, whose words (`RENEWED_WORDS`) say a fresh conversation continues below and the
  earlier one is above. The backlog that follows keeps the list up to the last rotation row and appends its own events after
  it, so nothing is drawn twice and nothing is dropped. That does not hold across a renewal missed while the socket is
  down: the reconnect gets a backlog of the new conversation and no `rotated`, which replaces the list (or, with a
  rotation row held, drops the rows after it), so R25 is not met on that path (fix round 3, F2; see the plan's
  `missed-renewal-resets-view` entry). The five facts the `rotated` case reset (`file`, `missingFile`,
  `strandedAccount`, `searchComplete`, `fileMeasured`) still reset. This holds for every session, plain sessions included.
- **Older pages reach earlier conversations** (`server/src/transcript/olderPageGate.ts`, `conversationChain.ts`,
  `earlierConversation.ts`, `continuation.ts`, `resolve.ts#resolveHead`, wired in `server/src/sessionws.ts`). The reads of
  an earlier page live in `earlierConversation.ts` (L3), not in the stream, so the stream grows by its wiring only (the
  first fast run's growth check found `sessionws.ts` 4 lines over its limit with the reads inside it). When paging reaches the first line of the current
  transcript, the server answers a continuation into the conversation before it, chosen server-side from the generation
  chain. The client never names a path or a conversation. A continuation into an earlier conversation is an `entry` (the
  conversation it came from, as a keyed tag); a page inside one carries the conversation as a keyed tag beside the usual
  path, ident and witness tags. Every request re-reads the chain and re-proves membership. The first page of each earlier
  conversation carries `renewed`, and the client draws the same rotation row at that boundary. Every frame leaves through the
  stream's one masked `send`.
- **What cannot be read says so.** A chain or registry that cannot be read, a row incarnation that no longer matches, a tag
  that names no member, or an earlier file the ladder cannot measure ends paging with `earlier-unmeasured` ("could not be
  read now", with Try again). An earlier file that is gone ends with `earlier-absent` ("no longer kept"). A session with no
  live generation ends at `start`, as before.
- **The membership rule** is the rebind's: the same identity, session id and registry row incarnation, proven conversations
  only. Other-row wins for the live conversation too (the security review's finding 1, fixed in this pull request): a
  conversation that a generation under another row incarnation recorded is never a member or a step, even when a start under
  this row names it.
- **The chat list holds the reader's row** across a page put below a rotation row (`ChatList.tsx#belowTopShift`).

## Stated scope

A plain session has no generation chain (generations are minted for the long-lived roles only), so after a reload its older
pages end at its current transcript with today's words. Within one page view its drawn events stay across every rotation.
This is the ruled scope (option A), not a limit, and nothing is filed for it (D-9647).

## Not shared with the Overlord chat's earlier pages (D-9648)

The Overlord chat's `earlierPagePlan` plans a request to the history store, keyed by term and page number across every
session of one identity. This wave pages transcript files under the stream's continuation key, and filters by session id
and row incarnation as well as identity. Neither the key nor the filter fits the other. The shared piece is the generation
read itself (`generationLineageOf`, `liveGenerationOfIdentity`).

## Review of the continuation and masking path

One Opus reviewer read the codec, the gate, the chain read, the ladder and the stream for forgery and cross-session reads. It
found the gap above (finding 1), now fixed and pinned by a table row and a stream case that both go red with the fix removed.
It found no browser-reachable forgery or cross-session read. Its other notes, left as known limits:

- an earlier conversation found only through the foreign-account rung is served without a foreign-account mark on the page
  answer (the stream's backlog frame still carries it). The coordinator ruled it a known limit in fix round 1 (review F8):
  the rung stays, because dropping it would lose the case this feature is for, the session's own earlier conversation left
  in the previous account's dir by a swap. It is found by its uuid from the chain alone, and a test now pins it (that
  uuid served from a second account's dir, another uuid there never read). The additive mark is a follow-up the
  coordinator tickets;
- an Overlord session after a retire, with no live generation, ends at `start`;
- every page of an earlier conversation runs the resolve ladder afresh, with no cache;
- a read that throws inside a page sends no answer (this predates the wave);
- (review F5) some states that answer `earlier-unmeasured` cannot heal on their own, so Try again cannot help there: a live
  generation that recorded no row incarnation, a registry row with no incarnation, a stream still serving the previous
  Overlord body after a rebind, a backlog read that carried no identity token, and an unreadable designation (which turns
  every session's earlier end into this word). Before the wave these ended at `start`. The wire has no word for "asking
  again cannot help" short of `earlier-absent`, which says the transcript is gone, so they keep the Try again;
- (review F6) the chain names proven conversations only (a card read by the conversation's own uuid). A conversation with
  no such proof is never paged to: one older than the oldest proven conversation ends paging at `start`, and one between
  two proven ones is skipped (the boundary goes straight from the later to the earlier). The `start` words ("the oldest
  message available here") stay true; the wire's doc comment no longer says nothing older exists. In a view that drew
  the skipped conversation, its rows and its rotation row stay where they were drawn and it gets no older pages; the
  earlier conversation's pages go under the row that names it (fix round 2, F1);
- (fix round 2, F1) a conversation this view never drew, because the stream saw two renewals as one, has no row of its
  own: its page goes on top of the list under a boundary of its own, above the conversations held, even when it is newer
  than the topmost of them. The held conversations' rows are never split by it: their own pages still go under the rows
  that name them. A case in `older-pages.test.ts` pins this;
- (review F2, J) the earlier page's own read masks with the stream's masker before it counts a page's size, as the
  current file's page does; no test pins that the earlier page passes the masker there rather than an identity, because
  the only difference is the count (every frame is masked again on `send`, and that is pinned);
- (fix round 3, F3) an earlier file that is not empty but whose newest 1 MiB window frames only records the parser drops
  is answered `renewed` with no events and a real continuation, which the store cannot tell from an empty file. It spends
  no row, so that conversation's next page (not `renewed`) lands in the newer conversation's region with no boundary. The
  fix is the server marking the truly empty file, or the store keeping the crossing pending;
- (fix round 3, F4) rows are named from the frame's uuid (the registry's) and pages from the chain (the transcript's own
  uuid). In a `continued-in` follow window the two differ, so a view connected across a fork and then a renewal can name
  the fork's rows after the registry's conversation: a boundary lands inside the fork's own rows, and the earlier page
  goes between them. A reconnect in between repairs the names. The follow-up is the tailed file's uuid on the frames (an
  additive field), with rows named from it;
- (fix round 3, F5) rows of an earlier conversation the tailer never sent before the rotation (a read in flight when the
  tailer stopped) appear at the top of that conversation's region, above its older held rows. No row is lost or drawn
  twice;
- (fix round 3, F7) the `earlier-unmeasured` words in `ui/src/components/older-edge.tsx` ("could not be read now", Try
  again) still promise a retry can help, though some of its causes clear only on a respawn (review F5 above).

## Lower pages after a rotation (D-9649)

When the backlog after a rotation has older rows of its own, those pages go below the rotation row, under the kept
conversation. The list holds the reader's row across each of them, but a reader near the top stays near the top, so the
near-top load asks again until paging crosses into the conversation above. This is bounded by the live conversation's own
older pages.

## Fix round 1 (review of the wave)

The review found nothing blocking. The coordinator's rulings, and what changed:

- **F1.** The browser rotation case now asserts a row of the earlier conversation is still drawn and the rotation row's
  words (plan T4).
- **F2.** Pinned: an earlier transcript whose tail names a successor is read as itself (`resolveHead`, no follow);
  `earlier-absent` and `earlier-unmeasured` held apart for the ladder's answer and a failed read. The binding mask is a
  known limit above.
- **F3.** The stream's tamper case changes only the MAC, so the payload stays valid and only the MAC check refuses it; it
  asserts no read at all after each tampered request.
- **F4, F11 (D-9662).** An unbound newest window of an earlier file answers `earlier-unmeasured` unless the file's size
  measures 0; one record with no newline yet is no longer read as empty. Plan §2.4 names the fifth read.
- **F5, F6.** Known limits above; the wire's `start` comment reworded; the closed-store case is titled for what it pins,
  and the registry case now asks again once the registry agrees and gets the earlier page.
- **F7.1.** A boundary row a renewed page drew counts as a crossing, as a rotation row does (`olderPages.ts#placePage`), so
  a rotation while an earlier conversation is drawn never draws a second boundary inside it, and that conversation's older
  rows go under its own boundary.
- **F7.2 (D-9663).** A same-conversation shrink sends no `rotated`; the store reads an older server's same-uuid `rotated`
  as a redraw of the conversation on screen. What can produce one is measured in D-9663.
- **F8.** Known limit above; the rung-6 comment in `sessionws.ts` now says earlier pages reach it too.
- **F9.** Comments that still named the old reset divider now name the rotation row; the fused comment in `ChatList.tsx`
  and a missing space in `continuation.ts` fixed; the chain uses `IncarnationRead`; the current conversation and the
  entry-when-wired choice moved into `olderPageGate.ts` (`currentConversationOf`, `entryBeforeOf`).
- **F10.** The duplicate table case now carries `otherRows`; a stream case (another identity of the same session id that
  recorded the conversation under another row) goes red without the gate's own filter, which the lineage, filtering within
  one identity, does not cover.

Each new guard was measured red with its code removed: the gate's filter, the no-follow, the empty-file rule, the shrink's
`rotated`, the MAC check, the boundary count, and the store's same-uuid rule.

## Fix round 2 (review round 2 of the wave, the last)

The review found nothing blocking. The coordinator's rulings, and what changed:

- **F1.** A held rotation or boundary row is now spent only on the page of the conversation it names. Of the two ways the
  ruling offered, this is the one that can be proven from what the client holds: matching each row to its conversation.
  Capping the crossings by what the chain answered cannot work, because the chain never names a conversation it skips,
  so the client cannot count it. How it works:
  - a `renewed` answer carries `conversation`, the earlier conversation's uuid, which the session's `rotated` frame
    already sends;
  - every rotation or boundary row names the conversation above it in its own local id (`localDivider.ts#boundaryRowId`);
  - `placePage` puts a renewed page at the top of the region above the nearest row naming its conversation, and spends
    no other row. A conversation the chain skips keeps its rows and its row.
  - A page whose conversation no row names goes on top with its own boundary. One with nothing to draw (a file measured
    empty) draws nothing and spends nothing.

  So that every conversation change has its row, two rotations with no backlog between now draw a row each (before, one
  row), and a backlog of a conversation other than the one on screen, after a rotation this view missed, draws one too.
  Cases, measured red against the round-1 `placePage`:
  - (a) A, B and C drawn, chain [A, C]: A's older rows go above A's own rows, B's stay, and a conversation before A draws
    its own boundary, with no row reused;
  - (b) an earlier conversation measured empty spends no row and draws none, on a view with rows held and on a fresh open.

  The ordering limit left is in the known limits above, pinned by its own case.
- **F2.** The wire's comment on `earlier-unmeasured` now says asking again helps only once what failed reads, names the
  causes that clear only on a respawn, and says such a session no longer ends at `start` (the F5 limit above).
- **F3.** A `rotated` on an empty list draws no row. That covers before the first backlog, and right after a
  same-conversation `rotated` took that conversation's rows.
- **F4.** The split of the earlier pages' reads into `earlierConversation.ts`, with the gate's helpers, is in the plan's
  Deviations found under the slug `earlier-page-reads-split-out`, with its number left for the coordinator to issue at
  landing. It is spelt so the tree's D-TBD guard (which refuses a concrete placeholder) stays green.
- **F5.** The shrink handler's comment in `sessionws.ts` says what D-9663 measured, its not-measured clause included,
  and no longer states that Claude Code only appends.
- **F6.** The arm of `earlierFileOf` that re-checked a found file's uuid could never fire: every rung builds
  `<uuid>.jsonl` and stamps its answer with the uuid it was asked. It is removed, with its unit case. A stream case now
  pins that an earlier page asks about `<chain uuid>.jsonl` only, on the exact path, the own-account search and the
  foreign rung, with another conversation's file in every place a rung looks. It measured red with a rung that also looks
  at another name, and with the earlier page resolving the stream's own conversation.
- **F7.** A stream case asks with a page token whose identity token and witness are true of A but whose path tag names
  B's file: it answers `changed` and reads no page, and the same token bound to A's path reads A. With the path-tag check
  in `earlierPage` deleted it measured red (one case).

Each new guard was measured red with its code removed:
- the row matching in `placePage`, cases (a) and (b);
- the search below the paging region, the limit case;
- the row for a missed conversation;
- the empty-list rule;
- the path-tag check;
- the rung names.

## Fix round 3 (review round 3 of the wave, one round past the cap for F1)

- **F1 (fixed).** Round 2's row for a missed conversation was drawn for any backlog of another uuid. The registry catching
  up to a `continued-in` fork the stream already follows sends the successor's uuid over the same file and no `rotated`
  (`server/src/sessionws.ts#tick`), so a view holding a rotation row drew a false second row there and redrew its
  current region. The store now draws that row only when the file changed too (`sameTranscript`, beside it). A store
  case (a backlog of another uuid over the same file draws no row and drops nothing; one over another file draws the
  row) measured red against round 2's store, and the older-pages case of a missed conversation now gives the new
  conversation its own file, as a real missed renewal has.
- **F2 to F7 (recorded).** F2 scopes "nothing is dropped" above and is in the plan's Deviations found
  (`missed-renewal-resets-view`); F3, F4, F5 and F7 are in the known limits; F6 is the plan's §2.1, §2.6 and its
  `older-page-conversation-field` entry.

## Edits outside the file tools

Three edits were made with `sed -i` instead of the file tools: the `RENEWED_WORDS` export line in `ui/src/index.ts`, one line
in `server/src/sessionws.ts` (by the server implementer) and one import line in `pwa/test/older-pages.test.ts` (by the PWA
implementer). Each was reviewed in the diff.
