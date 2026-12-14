# Renewal keeps chat history — plan

Overlord programme, wave 375 (run 5923). Ticket `renewal-keeps-chat-history`, epic `follow-ups`. Goals modification 218.

> **For agentic workers:** execute task by task with `superpowers:subagent-driven-development`, test first
> (`superpowers:test-driven-development`). Steps use checkbox (`- [ ]`) syntax for tracking.

## In short

A renewal hands a session to a fresh conversation, which is a new transcript. Today the console's session chat throws
every drawn event away on the `rotated` frame and draws "Session context reset", and older-page paging stops at the start
of the new transcript. After this wave:

1. **No reset on a rotation.** The events already drawn stay; a boundary row ("A fresh conversation continues here; the
   earlier one is above.") marks where the conversation changed; the new transcript's backlog draws after it.
2. **Older pages reach earlier generations.** When paging reaches the start of a transcript, the server offers a
   continuation into the session's previous conversation along its generation chain, and so on back. The chain and every
   earlier transcript are resolved server-side; the client never names a path or a conversation.
3. **Say what cannot be read.** A chain or earlier transcript that cannot be measured or read ends paging with its own
   words (`earlier-unmeasured`, Try again; `earlier-absent`, no control). A session with no earlier generation ends at
   `start`, as today.

## 1. What exists (measured on `origin/main` at 30405740d7)

- `server/src/sessionws.ts`: `onFileShrunk` and `tick` send `rotated` and then a fresh backlog; `olderPage` gates and
  serves one page of the file the stream serves now.
- `server/src/transcript/continuation.ts`: the continuation codec, a MAC over session, path tag, identity tag, cursor and
  witness, under a per-process key. `olderPageGate.ts` (L1) decides every no-I/O check; `olderPage.ts` (L3) reads a page.
- `server/src/continuity/continuityStore.ts` (claimed by run 5889; read, never edited here): `liveGenerationOfIdentity`
  and `generationLineageOf`, whose `earlier` list is the proven conversations of the same identity, session id and row
  incarnation, `otherRows` excluded (D-9495's rule, which `incarnationRebindPolicy.ts` reads as `earlier`).
- `server/src/coord/attribution.ts#registryIncarnationOf`: the row's incarnation now.
- `server/src/transcript/resolve.ts`: the ladder (`ladder`, private) and the `continued-in` follow (`resolveTranscript`).
- PWA: `pwa/src/stores/session.ts` (`case 'rotated'` replaces every event with one local divider; `case 'backlog'` keeps
  only an all-divider prefix); `pwa/src/session/olderPages.ts` (paging state, `prependPage` at `rowsFrom`).
- Generations are minted only for long-lived roles (`shared/fleetRoles.ts` `longLived`: overlord, coordinator). A renewal
  only happens to those roles. A plain session's rotation (a `/clear`, a swap onto a fresh uuid) has no chain.

## 2. Design

### 2.1 The wire (`shared/olderPage.ts`, done first)

- `OlderPageEnd` gains `earlier-unmeasured` and `earlier-absent`.
- `OlderPageAnswer` gains `renewed?: true`: this page is the newest page of an earlier conversation, so the boundary sits
  at the page's newer edge.
- (As built, review round 2 of the wave, F1; see the `older-page-conversation-field` entry.) `OlderPageAnswer` also gains
  `conversation?: string`, sent with `renewed` only: the uuid of the earlier conversation the page belongs to, which the
  store matches against the rows it holds. Additive, and an answer without it is read as before (one reader, `pageOf`).
- `ui/src/components/older-edge.tsx`: a row in `OLDER_WORDS` for each new end, and `RENEWED_WORDS`, the boundary's words.

### 2.2 The continuation (`continuation.ts`, L3)

Two shapes, both under the same key and MAC; `open` answers a discriminated union:

| shape | payload | meaning |
|---|---|---|
| page | `s, p, i, c, w`, plus `g` only when set | one page of a file: the current one (`generation: null`, today's tokens byte for byte), or an earlier conversation's (`g` = keyed tag of its uuid, kind `conv`) |
| entry | `s, e` | "the conversation before the one tagged `e`": the stream reads the chain and serves that conversation's newest page |

- `tag` gains the kind `conv`. `issue` takes an optional `generation` (a uuid, tagged here). `issueEntry({session,
  before})` seals an entry. `reissue` keeps `generation`.
- `open` refuses as `invalid` a payload that mixes the shapes (`e` beside any of `p, i, c, w, g`), as it refuses every
  other malformed field, before any field is trusted.

### 2.3 The decisions (`olderPageGate.ts`, L1)

- `gateOlderPage` answers three ways: `go` with the current file (as today, for a page with `generation: null`); `earlier`
  with the opened page continuation (a page of an earlier conversation: the stream resolves its file, below); `entry` with
  the opened entry. Busy, grammar, key, MAC and session checks stay first and unchanged. A page continuation with
  `generation: null` keeps every check it has today.
- `pageAnswer` for a page that reached `start`: when the stream can read chains (the port is wired) it answers `more`
  with the page's events and an entry continuation naming the conversation the page belongs to; with no port, `start`
  as today.
- `chainStep(chain, reached, current)` (pure): the conversation before the one `reached` names, `none`, or `unmeasured`.
  The chain is `[...earlier, conversation]` of the live generation (`generationLineageOf`), used only when the lineage's
  session is this stream's and its incarnation is the registry row's now (else `unmeasured`). `reached` found at index
  i: the one before (i > 0), or `none`. `reached` not in the chain but the stream's current conversation (the lane has
  not minted it yet): the live generation's conversation when it read its own card (proven), else `unmeasured`. Anything
  else: `unmeasured`. No live generation: `none`.
- `earlierMember(chain, tag)` (pure): an earlier page's conversation, only when it is in `earlier` (or is the proven live
  one and not the stream's current), else `unmeasured`.
- `earlierAnswer(read)`: maps the earlier conversation's reads to the wire: missing transcript `earlier-absent`; unreadable
  or unmeasured `earlier-unmeasured`; changed `changed`.

### 2.4 The reads (L3)

- `server/src/transcript/conversationChain.ts` (new): `readConversationChain(coord, cfg-io, sessionId)`: the designation
  (`coord.designationRead()`, `identityOf`), `liveGenerationOfIdentity`, `generationLineageOf`,
  `registryIncarnationOf`, and a fifth read added by the wave's own review (task note, finding 1):
  `registryRowOfSession`, the conversations other row incarnations of the session id recorded, so other-row wins for the
  live conversation too. One fact (`read` / `none` / `unmeasured`). A throw is `unmeasured`.
- `resolve.ts` gains `resolveHead(io, opts)`: the ladder's answer with no `continued-in` follow, so an earlier
  conversation's own file is read, never its successor.

### 2.5 The stream (`sessionws.ts`, L4)

- `olderPage`: on `go`, as today. On `entry`: read the chain, `chainStep`; `none` answers `start` (empty); `unmeasured`
  answers `earlier-unmeasured`; a previous conversation: resolve its head with the stream's own config dir, workdir and
  foreign accounts, read its newest page with `readBacklog` (the backlog's own read, `BACKLOG_N` events), and answer
  `more` with `renewed: true` and a page continuation bound to that file and that conversation (`generation`). A backlog
  read with nothing older to bind (`older` absent) and measured answers `more` with an entry before that conversation.
  (As built, only a file measured empty does; see D-9662.)
  On `earlier`: read the chain, `earlierMember`, resolve its head, check the path tag (`changed` if not), read the page
  with `readOlderPage` under the continuation's binding; a page that reaches `start` answers `more` with an entry before
  that conversation.
- Every answer goes out through `this.send`, which masks it; `readOlderPage` masks before counting, as today. One page in
  flight per stream, and a page answered after the stream moved on is dropped, as today.
- The chain port is a stream dependency: absent (no coordination store) means no chain, and paging ends at `start`.

### 2.6 The store (`pwa/src/stores/session.ts`, `pwa/src/session/olderPages.ts`, L1/L4)

- Boundary rows are local dividers with their own uuid prefixes: `local-rotated-` (minted on `rotated`) and
  `local-boundary-` (minted for a `renewed` page with no rotation boundary to reuse). Both read `RENEWED_WORDS`.
- `rotated`: events kept, a `local-rotated-` row appended; the five transcript facts reset as today; paging reset
  (`pagingOfRotated`).
- `backlog`: the prefix up to and including the last `local-rotated-` row is kept (whatever the uuid; the store is one
  session's), and the backlog's events not already in that prefix follow it; with no such row, as today.
- Paging regions: the rotation rows split the list into regions, oldest first; paging starts in the last region. A page
  goes at the top of the region paging is in (after the region's rotation row, or after the leading local rows for the
  first). A `renewed` page crosses one boundary: when a rotation row bounds the region (the kept conversation is above it),
  the page's events not already held go at the top of the region above, and no new row is drawn; when none does, the page
  goes at the top with a `local-boundary-` row at its newer edge. `OlderPaging` counts the crossings (`crossed`) and the rows
  put into the last region (`rows`); `liveFromOf` reads the live region as the rows after the last rotation row and after
  `rows` paged rows, so a kept conversation's rows are display-only.
- (As built, review round 2 of the wave, F1; see the `older-page-conversation-field` entry.) Crossing is by conversation,
  not by count. Every rotation or boundary row names the conversation above it in its local id
  (`localDivider.ts#boundaryRowId`, read by `conversationAboveOf`). A `rotated` draws one row per rotation (two in a row
  draw two rows) and none on an empty list. A backlog of another conversation in another file than the one on screen (a
  rotation the view missed) draws a row naming the one it leaves; another uuid over the same file is the registry
  catching up to a fork the stream follows, and draws none (review round 3, F1). A `renewed` page goes at the top of the
  region above the nearest row naming its `conversation`; with no row naming it, at the top of the list with a
  `local-boundary-` row naming it; an earlier file measured empty draws nothing and spends no row. `crossed` counts the
  rows the paging has crossed.
- `answerPaging`: `earlier-unmeasured` keeps `next` (Try again), `earlier-absent` clears it.

## 3. Tasks

- [ ] **T1 (server, codec and gate).** Tests first in a new `server/test/older-page-earlier.test.ts` (codec: page tokens
  with no generation decode as today; a generation and an entry round-trip; mixed shapes, another session, a bit flip are
  `invalid`; `chainStep`/`earlierMember` tables, including another incarnation and another session never answering a
  conversation). Then the code in `continuation.ts` and `olderPageGate.ts`.
- [ ] **T2 (server, reads and stream).** Tests first in the same file, stream cases over fixture homes with a real coord
  store: paging past the first line of the current transcript returns the previous generation's events with
  `renewed`, under a continuation the client could not forge (a tampered entry or page token is `invalid`; a token for a
  conversation of another session or another row incarnation reads nothing); the chain unreadable answers
  `earlier-unmeasured`; the earlier transcript gone answers `earlier-absent`; no generation ends at `start`; the masker
  applies to an earlier page. Then `conversationChain.ts`, `resolveHead`, and `sessionws.ts`.
- [ ] **T3 (PWA store).** Tests first in `pwa/test/older-pages.test.ts` and `pwa/test/stores.test.ts`: a rotation keeps
  the earlier events and adds the boundary; the backlog after it keeps them, without duplicates; the five facts reset; a
  page of the current conversation goes below the boundary; a `renewed` page across a rotation boundary draws no second
  boundary and puts only new rows above; a `renewed` page with none draws one; the two new edges. Then the code; update
  the tests that pinned "Session context reset".
- [ ] **T4 (browser).** `pwa/browser/chat-history.browser.test.ts` already sends `rotated`: update its cases to the kept
  events and the boundary row, and add one for a `renewed` page.
- [ ] **T5 (review and gates).** One Opus review of the continuation and masking path for forgery and cross-session
  reads; the guards the brief lists; the task note.

## 4. Where things stand

- **Agreed:** the brief's design (call 5420); the chain is the generation lineage's proven conversations. The
  coordinator ruled option A on 2026-12-13 (mail 62002): the chain covers every renewal; a plain session keeps its drawn
  events on every rotation, and after a reload ends at its current transcript with today's words, as the stated scope.
- **Waiting on you:** nothing.
- **Later:** nothing filed; a chain for plain sessions would need a new proof rule and is outside what the operator raised.

## Deviations found

- **D-9647** (slug `plain-sessions-have-no-chain`): generations are minted only for long-lived roles, so a plain session's
  rotation has no chain to page into. The store keeps its drawn events in an open page; after a reload its paging ends at
  the current transcript, with today's `start` words. Reported to the coordinator (mail 61997), who ruled it the stated
  scope (mail 62002); no follow-up is filed.
- **D-9648** (slug `earlier-page-plan-not-shared`): the Overlord chat's `earlierPagePlan` is not shared. It plans a
  history-store `expand` request (the lossless history verbs), refuses on `not-pageable`, and keys a generation by
  `(term, n)` across sessions of one identity; this wave pages transcript files under the stream's continuation key, and
  filters by session id and row incarnation as well. The shared piece is the generation read itself
  (`generationLineageOf`, `liveGenerationOfIdentity`), which both read through the continuity store.
- **D-9649** (slug `lower-pages-chain-to-the-boundary`): when a backlog after a rotation already has older rows (the live
  conversation is longer than one backlog), its pages belong below the rotation row, under the kept conversation. They
  are put there, and the chat list holds the reader's row across them (`ChatList.tsx#belowTopShift`, and a settle for
  every such page), but a reader near the top stays near the top, so the near-top load asks again until paging crosses
  into the conversation above. It is bounded by the live conversation's older pages. A renewal's fresh conversation
  normally fits in its first backlog, so the common path pages straight into the earlier conversation at the top.
- **D-9662** (slug `earlier-newest-unbound-is-unmeasured`): §2.5 says a measured backlog read of an earlier file with
  nothing to bind answers `more` with an entry before that conversation. As built (`olderPageGate.ts#earlierNewestAnswer`),
  only a file whose size measures 0 does; any other unbound window answers `earlier-unmeasured`, because the backlog read
  answers only the newest records even of a window that began at the file's first byte, and an entry there would skip
  the records before them in silence. A file holding one record with no newline yet frames exactly as an empty one, so
  the L3 read asks the file's size before it calls the file empty (review of the wave, F4 and F11). The safe direction,
  kept by the coordinator's ruling.
- **D-9663** (slug `same-uuid-shrink-is-not-a-renewal`): a transcript that shrinks in place (the tailer reads a size
  below its offset, while the registry still names the same conversation) is not a renewal. The server's shrink handler
  (`sessionws.ts`, `onFileShrunk`) sends `rotated` only when the re-resolve finds a new conversation, and otherwise the
  backlog alone, as the re-point does. The store reads a `rotated` that names the conversation on screen (an older
  server's frame) as the same case: it draws no row, drops that conversation's rows (everything after the last rotation
  row), and lets the backlog redraw it, so no older page of it is left below a row of it. Before the wave that path reset
  the whole list; the coordinator's ruling accepted the reset for this case, and this keeps the earlier conversations
  instead. Measured for the ruling (review of the wave, F7.2): the one trigger is the tail read finding the file's size
  below the offset it has read to (`io.ts`, `tailFile`); no writer in this tree (`ccd`, the server, the agent) writes
  into a transcript path; and a renewal, a clear and a `continued-in` fork each start a new file under a new uuid. So a
  same-path shrink comes from a writer outside the tree, such as a restore of an older copy or a truncation by hand.
  Not measured: whether any Claude Code version rewrites its own transcript in place.
- **D-TBD** (slug `earlier-page-reads-split-out`; the coordinator issues the number at landing): §2.4 and §2.5 put the
  earlier pages' reads in the stream. As built, the stream (`sessionws.ts`, L4) only wires them in: the reads of an
  earlier page (the chain, the earlier file through the resolve ladder with no follow, its page or newest window, and the
  size of a window that may be empty) are `server/src/transcript/earlierConversation.ts` (L3), and the decisions they
  need are the gate's (`olderPageGate.ts`, L1): `currentConversationOf`, `entryBeforeOf`, `earlierFileOf` and
  `mayBeEmpty`, beside `chainStep` and `earlierMember`. Why: the stream grew past its growth-check limit with the reads
  in it (the wave's first fast run measured it), and the rings ask for it anyway (decide in L1, read in L3, act in L4).
  No behaviour moved with the split (review round 2 of the wave, F4).
- **D-TBD** (slug `older-page-conversation-field`; the coordinator issues the number at landing): §2.1 and §2.6 cross
  boundaries by count. Counting put an earlier page under the wrong row when the chain skips a conversation it cannot
  prove, or when an earlier file is empty, because the chain never names what it skips (review round 2 of the wave, F1).
  As built, the `renewed` answer carries `conversation`, every boundary row names the conversation above it, and the store
  places a page under the row naming its conversation (§2.1 and §2.6 now say so). The wire change is additive, with
  absence read as before. Recorded at review round 3, F6.
- **D-TBD** (slug `missed-renewal-resets-view`; the coordinator issues the number at landing): R25 ("a renewal never
  resets what a session view shows") is not met on a renewal missed while the socket is down. The reconnect gets a
  backlog of the new conversation and no `rotated` (`server/src/sessionws.ts#start`): with no rotation row held the
  backlog replaces the list and draws no row, and with one held the row is drawn but the rows of the conversation left
  (after the last rotation row) are dropped. §2.6 scopes the backlog "as today", and D-9647 covers only the reload. The
  follow-up: the server sends `rotated` before the backlog when the reconnect's `since` names another uuid, or the store
  keeps the rows when the uuid and the file both changed (review round 3 of the wave, F2).
