# Renewal keeps chat history (wave 375, run 5923)

Plan: `docs/superpowers/plans/2026-12-13-renewal-keeps-chat-history.md`. Deviations D-9647, D-9648 and D-9649 are defined in
the plan's ledger. The coordinator's ruling on the plain-session question (option A) is recorded in the plan's "Where things
stand".

**Harness dependence.** None added. The chain read uses the continuity store's generation lineage and the registry's row
incarnation, both product facts. Nothing reads Claude Code's internal state beyond the transcript files the stream already
read.

## What was built

- **No reset on a rotation** (`pwa/src/stores/session.ts`, `pwa/src/session/olderPages.ts`). A `rotated` frame keeps every
  event already drawn and adds a rotation row, whose words (`RENEWED_WORDS`) say a fresh conversation continues below and the
  earlier one is above. The backlog that follows keeps the list up to the last rotation row and appends its own events after
  it, so nothing is drawn twice and nothing is dropped. The five facts the `rotated` case reset (`file`, `missingFile`,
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
  answer (the stream's backlog frame still carries it);
- an Overlord session after a retire, with no live generation, ends at `start`;
- every page of an earlier conversation runs the resolve ladder afresh, with no cache;
- a read that throws inside a page sends no answer (this predates the wave).

## Lower pages after a rotation (D-9649)

When the backlog after a rotation has older rows of its own, those pages go below the rotation row, under the kept
conversation. The list holds the reader's row across each of them, but a reader near the top stays near the top, so the
near-top load asks again until paging crosses into the conversation above. This is bounded by the live conversation's own
older pages.

## Edits outside the file tools

Three edits were made with `sed -i` instead of the file tools: the `RENEWED_WORDS` export line in `ui/src/index.ts`, one line
in `server/src/sessionws.ts` (by the server implementer) and one import line in `pwa/test/older-pages.test.ts` (by the PWA
implementer). Each was reviewed in the diff.
