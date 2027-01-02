# Wave 431, nothing stale is typed, no key of ours touches a person's text, no start is repeated (slice `restart-when-idle`)

The second implementation part of the slice (#5670), with #6002 and #6005. It follows sections 2 to 4 of
`docs/superpowers/specs/2026-12-26-renewal-checks-design.md`. No number was issued for this wave. Live renewal is off and stays off.

## What the ledger should learn

### A line that renewal types is asked again (#6002)

- **What it carries.** Every line the renewal host types carries what it was planned for (`lineTarget.ts#PlannedFor`): the
  generation, the session's incarnation, the exact state and round, the term, and the switch's change count. The Overlord's lines also
  carry who is designated, under which term.
- **When it is asked.** As the session's queue takes the line up, right before the first key of any kind (so before the draft stash
  and before a clear), right before the first character, and right before every Enter. The card's window still opens only right before
  typing.
- **What a changed or unreadable target does.** Before the first character: "not typed: its target changed". After typing: no Enter, and
  the log never says it was sent. After an ignored Enter: no second Enter, and "not confirmed". It is never tried again and never aimed
  at what came after. A draft this call had stashed is given back; a new process that holds no stash gets no key.
- **The registry is asked too, last.** The session can run another conversation that no start has reported, so the conversation the registry
  names is read before every look at the pane that a typed key, the stash key before it or an Enter can follow, and as the queue takes the line up
  (`send.ts` `beforeLook`). Not before the clean-up's own looks: the clear of our text and the give-back of a stashed draft go by what the box shows.
  The read has 2 s (`renewalWiring.ts#registryUuidInTime`). Another name, no row, a failed read or a late one stops the line. Only when it
  has answered is the pane captured, and that capture is the last thing awaited before the key, so an edit made while the registry was
  read is seen. A caller that gives the sender no such question is served as before.
- **A first prompt that only the registry stopped stays owed**, from the time it was first held:
  - Nothing typed: it is planned again.
  - Typed over a saved draft: our text is cleared, only when the whole box is ours, the draft is given back, and it is planned again.
  - Typed into an empty box: it stays there, and that is stored, so a new server knows it. A later look types nothing. It presses Enter only
    where the whole box is exactly that text and every check passes again, before a second Enter too. Anything else in the box: no key,
    never typed again, one log line, no reminder. A box nobody could judge (a dialog, a running turn, no closing rule) keeps it waiting.
- **The other lines are tried once by design**, so a stop by the registry ends them, and no "still owed" is stored for them.
- **The request for a handover** is asked about before it is queued and again before each of its keys (`renewalWiring.ts#handoverQuestionOf`).
  Stopped before a key, the mail stays queued as `renewing`, no attempt is counted, and the next sweep asks again. No other mail is asked about.
  - That holds while the session is in a renewing state in which the mail counts as a handover request (`renewalFeed.ts#isHandoverAsk`), and
    only the conversation is asked about. Both limits are under "Left for later".
  - **Stopped before it is queued, it stays owed.** Every later pass of the same `checkpointed` step plans it again, in a new process too
    (`generationsLane.ts#handoverAskOwed`). It is owed only while no such mail stood since the step began: none still out, and none queued,
    delivered or acked since (`store.ts#mailStoodSince`). So one whose delivery is uncertain is never sent twice. That goes by the server's
    clock: one set back within the step could ask again.
  - A conversation that really changed is not asked: each of those passes finds the change again.
  - The step's deadline is as it was. A request that could not be queued before it gets one log line ("its handover note was never asked
    for"), and the restart follows by today's rule, with its own checks. The next card then has no handover note from that renewal.
- **The raw rows are asked**, not only the generation's row, which follows them a pass later. A card read stored for this start, or any
  later start of the session, drops the first prompt and the `carded` reminder. Both are matched by start id.
- **Any stored card read drops those two lines**, also one that a later check would not count as current. A later start drops them too, a
  compaction included. For the first prompt that departs from RNCK-6, which has it "sent once, after any reply has ended": a compaction
  during the first reply drops a prompt that is still owed, for both roles. The first-prompt PR settles it, before renewal goes live.
- **The other lines** (the second round's reminder, the carry-on line, the continue nudge) outlive a compaction, a resume of the same
  conversation, and a start the lane has already judged. Another conversation's start stops them.
- **The switch is read again at each check.** Off, shadow or unreadable stops every renewal line, also one that follows a restart call
  that is already out.
- **The designation's own start** targets the session, the designation and the term, asked the same way.
- **A dropped prompt that had waited** is remembered in the server's memory when its wait cannot be cleared in the store, and a later look
  clears it. When the server restarts before that, the prompt can be planned afresh. It is then asked about again like any other.

### The change count of the switch

- Migration 198: `renewal_scope_changes`, one row per scope, and the column `continuity_generations.begunUnder`. The table's one writer is `renewalSwitchStore.ts#moveScopeMarkInTx`, inside the
  switch's own transaction. It only rises, and the same value written again moves nothing.
- Today the only scope is `everyone`. A switch for one session takes a row of its own, and the read adds the counts.
- The restart call reads it too.

### A start that is recorded is never asked for again (#5670)

- Every try, the first included, reads the session's starts inside the final turn, right before the call. Nothing is awaited after it.
- The read goes by the stored start id and the later start ids of that session, never by time and never by a window of rows.
- **A recorded start**: no call. The new start is kept and the claim is settled `start-recorded`.
- **Another conversation's start that the lane has not judged** (a `/clear`, or a resume of another conversation): no call. It never counts
  as this renewal having worked (`renewalPreCall.ts#replacementVerdict`). The claim is taken back, so the try is not used up. Once the
  lane has judged that start, the old generation has ended by the ordinary rule, or it stands and the next point decides. A compaction
  and a resume of the same conversation do not hold the call.
- **The conversation the registry names** must be the one this renewal is to restart, the generation's own
  (`renewalPreCall.ts#conversationVerdict`). It is read right before every call, inside the final turn, and compared by name alone: not by
  the lane's place in the starts, by a clock, or by what the lane made of a start. The lane passes over a start reported before the
  generation's own as `late`, and the session runs that other conversation all the same. Another name, no registry row, or a row that
  cannot be read: no call, the claim taken back, and never counted as renewed. A start reported under a conversation the registry does
  not name leaves the one call as it was.
- **What ends a renewal held that way**: the existing deadline of `clearing`, and no new rule. On the first try the generation goes back to
  `active` with the usual hold-off, and no call was made. On the second, where the first answer was lost, it becomes `degraded` as any lost
  answer does, and the Overlord's gets its one operator item. A session that is still full is then asked for again after the hold-off and
  held again. That repeats, each time with an end and without a call, for as long as the registry names the other conversation: about every
  12 minutes in the tests, with only the log saying so. Telling someone is a follow-up before live renewal.
- **A gap is left between that comparison and the restart**, and it must be closed before any live renewal, in a PR of its own. ccd's
  restart verb takes no expected conversation and no lock, and the registry can be given another name after the server read it. The
  registry also follows the running process by a later look (`ccd/ccd#_sync_uuid`), so right after a `/clear` it can still name the old
  conversation. The verb has to compare with the live process as well, right before it ends anything.
- **The Overlord's two route writes before its restart** (the account set, then the model class) get the same check, right before each and
  inside the serialised turn (`renewalActs.ts#lastCheck`, asked by `overlordRoutes.ts#overlordLanePortOf`): its own generation, the switch and its change
  count, the recorded starts, a replacement and the registry. Before, both went out when the target changed after the plan, and only the
  restart was stopped. Held there: no further write, no restart, and the try is treated as a held call. It claims nothing and touches no
  stored call. The final check before the call stays.
- **A renewal is made only under the switch it began under** (#6002). The switch's change count is stored on the generation
  (`continuity_generations.begunUnder`) in the one update that begins the live walk (`continuityStore.ts#stepGeneration`), and no later
  pass, try, process or switch change writes it again. It is compared with the count as it stands when a restart is planned, before the
  claim, before each of the two route writes and before the call. Another count, one that is not known, or one that cannot be read: no
  write, no claim, no call. The walk then ends at the `clearing` deadline, as any other. Only a new renewal, begun after that, stores its
  own count. Rows from before the column are not known, so they make no restart.
- **An older build is not guarded against here.** The stored count is not cleared as a walk ends, and an older build neither writes it nor
  counts its own switch changes. After a rollback and a roll forward on one database, a renewal the older build began can therefore carry the
  count of an earlier walk. A switch turned off and on under the older build is then not seen: the old consent passes as unchanged, with
  both route writes and the restart. To be closed in #6025, before live renewal.
- **Starts that cannot be read**, or the lane's place in them: no call, no failure, and the claim is taken back, so the try is not used
  up. The renewal's deadline still ends the wait.
- **`releaseRenewCall` is a new writer of `continuity_renew_calls`**, in the store file that owns the table. It deletes one claimed row,
  only while that row has no answer, and only when the call was held before it was made for one of the reasons above. The two writers
  that were there add a claim or give it an answer. Any answer uses the try up, and a claim left without one reads as a lost answer at
  the deadline, so neither could leave the try to be made. Claiming only after the call is judged would need no deletion, but the claim
  must stand while the call waits for its turn: a switch-off in that wait goes by it and leaves the Overlord's check owed. The writers
  census, a list that otherwise only shrinks, says so at the entry of that table. No table gained a second owner.

### The whole box, right before every Enter (#6005, every sender)

- A fresh look must show the whole input box, from its marker to its closing rule, equal to the text this call typed. Anything else, a
  failed look included: no Enter, no clear, no typing again, and never `ok`.
- **At the row limit** the box shows only its end. There, only text that this call typed into a box it had proven empty is accepted, by its
  end. A resume of text already there always needs the whole box.
- **Our own paste chip** counts as our text in a box read down to its closing rule: alone, or as the row of one of our long lines among
  our other rows, each of which is as typed. "Send it" presses on a chip only when it is the whole box.
- **Spaces count.** Inside a row every space is as typed. A plain space at a row's end is not in the capture; any other space there counts.
- **A row the terminal wrapped** begins with the box's own two columns and the next word. Spaces we typed at that join begin it only where
  they filled the row above first, and then exactly those left over (`typedRows.ts#rowsAsTyped`). Any other space in front of the word, a wide or
  a non-breaking one too, means the box is not ours: no Enter, no Ctrl-U, no clear, no typing again. Every capture of a wrapped box
  (2.1.300, 220 columns) drops the space at the join. That a longer run goes on into the next row is drawn in tests only.
- **Only plain spaces and tabs may be out of sight at a wrap.** Any other typed space has to be seen on one of the two rows.
- **A row break is a wrap only where the next word did not fit**, or within a long word its next letter (`typedRows.ts#ROW_MARGIN`, by the
  pane's width). Where a character may be one column or two and the word may have fitted, the box is not ours. The captures fill 216 of 220
  columns and wrap a word that would end at 218. None shows 217, and a word that would end there counts as wrapped, by ruling: refusing it
  would stop between 16% and 60% of ordinary messages of several rows, by a count over the manual's prose at 120 to 220 columns.
- **A typed tab** is one tab, or one to eight spaces, in the row (`typedRows.ts#drawnTo`). Spaces typed next to it still count on top.
- **`ok` needs a later look** that shows the text gone. It does not read as gone while the box holds any piece of it: 24 consecutive UTF-16
  units after whitespace is removed, or the whole text when it is shorter than that. A send that saw its first line come up in the box also
  goes by that line's start: its first 24 characters, spaces counted, or all of a shorter line. The price: a person's next draft that holds
  such a piece, or starts that way, right after a real send, reads "not confirmed". That is the safe direction.
- **"Send it" is offered, and presses, only where the whole box is the one row it names.** Of a longer text, one line drawn over several
  rows included, a press names the first row, which another attempt can share. It then sent that other text. Now such a text is not
  offered, and the press of an older button answers `box-mismatch`: no Enter, the text stays.
- **"Send it" needs the closing rule in view for every text**, one plain row included. Without it: `box-unreadable` and no key.
- **"Send it" keeps to what a send left there.** The server remembers that row until a later send presses a key. A later send that
  pressed none, or that saved the text and gave it back, leaves it known. A chip the server does not know is not submitted.
- **A resume looks twice** before its Enter: once to know the text as ours, and once right before the key.

### Cleanup keys (#6005, every sender)

- Text is ours only when the whole box equals the lines tmux confirmed. A shared start proves nothing.
- When the first write failed or its fate is unknown, a box with any text in it gets no Ctrl-U and no Ctrl-S. The box and the stash both
  stay, and the warn line says so. An empty box gets the stash back, as before.
- A fresh look comes before every Ctrl-U and every pop, and a clear stops when the rows it was going through have changed. In a box at its
  row limit, a hidden row that scrolls in at the top is no change.
- **A box without its closing rule in the capture is unreadable**, never empty and never ours. Before, a capture cut off below the first
  row could read as cleared, and the keys went on over what stood below. Every reader on this path asks for the rule now: the clear, the
  first look of the give-back, the pop, the clear of our own stranded text, `replace`, the attachment clean-up, the look after a refused
  first line, and the check that the draft came back. Then no further key is pressed, the box and the stash both stay, and the log says so.
- **The first look of every send asks for the rule too.** Without it: `box-unreadable`, and no key at all, no typing and no Ctrl-S. Before, a
  box that looked empty was typed into, and a person's text below the last row in view was changed. Mail for such a pane stays queued and
  is tried again.
- **The spaces at the start of a row are text.** A row whose indent changed is not ours, before the first Ctrl-U and between two. The
  clear and the check before an Enter read the rows through the same function (`send.ts#drawnBox`).
- **`replace` and the clear of our own stranded text changed with it.** Both use that clear. It stops at the first look where the box is
  not the earlier rows less their end. Before, up to 24 presses went out whatever the box showed. It only presses fewer keys.
- **A clear of our own text may take 6 s**, which fits nineteen rows at two presses a row with looks of up to about 115 ms. Other clears
  keep 3 s.
- **Our own text in a box at its row limit gets no clear.** In the fleet's 50-row pane the limit is twenty rows, so a clear works up to nineteen. At the
  limit a row can be out of view, so a clean-up cannot prove the box ours. Enter does go to it, as this call typed the text: after two
  ignored Enters, no clearing key goes out; the text stays in the box, the draft in the stash, and one warn line says where it is.
  On main a box of exactly twenty rows was cleared and the draft came back; one of more rows was not.
- The mail and idle lanes keep their own rules (attempts, back-off, parking, once per compaction). Only what the sender does changed.

## What cannot be seen

- **The registry right after a `/clear`.** It follows the running process by a later look, so for a moment it can still name the old
  conversation, and a line of ours can then be typed into the new one.
- **A registry change during the one capture before the key.** The registry answers first, then the pane is captured, then the key follows.
  Another conversation that is recorded while that capture is taken is not seen.
- **Plain spaces at the end of a row.** tmux leaves them out of a capture, so a row that a person only added them to, or a row of them
  alone at the bottom of the box, looks unchanged.
- **Between the look and the key** there is a short gap. A person who types in it can still be hit.
- **Rows above the window** of a box at its row limit.
- **A plain space lost where a row wraps, or added there while the row above still has room for it.** If Claude Code leaves out every space
  at the start of a wrapped row, as its captures suggest, none added there can be seen at all.
- **A line break in place of the space where a row really wraps**, or behind a last row that is full: it is drawn the same.
- **A line break at the one column no capture shows** (217 of 220, the same place in any other width). Where a row does take 217, a person who
  replaces the space exactly there by a line break, or adds an empty row behind a last row of 216, between our typing and our Enter, sends
  our text with that break. A capture of a row of 217 would settle it.
- **Spaces added or removed exactly at a typed tab**, up to eight.
- **How a typed tab is really drawn.** No committed capture of a real pane shows one. A tab drawn as nothing or as something else is refused.

## Known limits

- **A character that the terminal draws differently from how it was typed** (some emoji and invisible characters may be) is refused, and
  the text stays in the box. An accent spelled as one character or as two is the same text. No capture shows the others.
- **A refused text typed over a saved draft leaves the draft in Claude Code's stash** when the box cannot be proven ours. The log says so.
  Later mail for that session is held back until someone brings the draft back.
- **A text edited so far that no piece of it is left** reads as gone. A piece is 24 consecutive UTF-16 units after whitespace is removed,
  or the whole text when it is shorter than that, and every one counts, from the first character on. Where the first row still starts as
  our first line did, the text does not read as gone either (above).
- **A short text of ours inside a person's next line.** A person who types `it is ok now` right after a real `ok` gets a false "not
  confirmed", and a retry would send it twice.
- **A mail notice left in the box with one space changed** holds that session's mail on every pass.
- **A paste chip proves nothing about what it holds**, alone or among our other rows, for a line of more than 800 characters. On a saved
  draft, an ignored Enter on it is pressed twice and then cleared with Ctrl-U. Retry with `resume: 'whole'` presses Enter on such a box,
  as main does. The closed-box rule applies to all of them, and two chips read the same whatever they hold.
- **"Send it" is not bound to its exact failed attempt.** Two attempts that left the same one row, or a chip with the same number, cannot be
  told apart by the press. Binding the button to its attempt, on screen and on the server, is a follow-up.
- **A target that changes at the Enter** leaves the stale line in a box that had no saved draft. A person's own Enter would submit it.
- **A first prompt left in the box, and an older server.** A server from before this wave reads the stored wait and types the prompt again.
- **The designation's own start** asks for the session, the designation and the term, not for the registry's conversation.
- **Our own text of twenty rows or more, typed over a saved draft in a 50-row pane**, is not cleared when its Enters are swallowed. It
  stays in the box and the draft in the stash.
- **Clearing nineteen rows with looks slower than about 115 ms** stops before the last row. The rest stays in the box and the saved draft
  in the stash.
- A line of more than 800 characters, with no paste chip, in a box at its row limit is refused.
- An attachment message that the box never shows, shows in part, shows as a chip or shows at the row limit is no longer cleared. It stays
  in the box for the person to see.
- After a restart of the server, "Send it" for a paste chip, or for a row with an indent, answers `box-mismatch`. One plain row is still sent.
- **The closing rule.** Counted in `server/test/fixtures/panes/`, its `box/` and `busy/` included, and in
  `pwa/test/fixtures/drawer/recorded/2.1.299/`: every capture that shows the input box shows a rule under it. Those that name a build are
  from 2.1.291, 2.1.299, 2.1.300, 2.1.303 and 2.1.332. The question screens of 2.1.280, 2.1.296 and 2.1.302 show no input box, so they
  prove nothing here, and neither does any build with no capture.

## The hand-written panes

Many older tests drew the input box as one marker row with no rules around it. `server/test/drawnBox.ts` completes exactly that shape
and leaves every other pane alone. It is a commit of its own, checked against the sender as it was before ruling 4. The strict cases
(no closing rule, the bottom out of view) do not use it.

## The checks that were broken once

The checks listed here, about 225, were taken out or bent once, one at a time, in a scratch copy of the code as it was when that check last
changed. Each turned at least one case red.
The list was made by hand from the diff, so a check that is not on it is not claimed. A run stopped after a few failures, so only "red" is
recorded, not how many cases would fail.

| Area | What was broken | Red in |
|---|---|---|
| Line's target, when it is asked | not at queue entry; a check that throws counts as "go" | `send-before-typing` |
| | not before the first key, not before typing, not before an Enter, not before a second Enter | `continuity-renewal-line-target` |
| Line's target, what is compared | incarnation; state and round; the round alone; term; switch off; change count; designation; a later start; a stored card read; an unreadable card read; another conversation for the other lines; the designation's own start; a dropped prompt planned again | `continuity-renewal-line-target` |
| Change count | never moves; a lost row reads as 0 | `continuity-scope-change-marker` |
| | the restart call does not read it | that file, `continuity-renewal-start-receipt` or `continuity-renewal-line-target` |
| Recorded start | ignored; unreadable starts go ahead; a lost first start reads as "none"; unreadable settles the claim; the claim settled as refused; a window of 200 rows | `continuity-renewal-start-receipt` |
| Whole box | no look at all; no look before a second Enter; whitespace erased; a row may break anywhere; no closing rule accepted; the row limit refused; a long line drawn in full refused; an edited text reads as gone; offered to be sent when changed; "Send it" ignores what was left | `send-whole-box`, `send-cleanup-keys` |
| Typed tab | every space loose; no upper bound; drawn as nothing; exact again | the same two |
| Cleanup keys | a clear with nothing confirmed; a clear on any text once lines are confirmed; an attachment clear on any text; presses that go on over changed rows | the same two |
| Found by the branch review | a chip with rows under it is offered; a short text is not looked for; only the text's end is looked for; a hidden row that scrolls in stops a clear; the box's end counts below the row limit; one spelling of an accent; an indent left out of what "Send it" compares | the same two |
| | a dropped prompt's wait is never ended | `continuity-renewal-line-target` |
| Mail lane | a clear with nothing confirmed; no look before a second Enter | `mail-send-keeps-both-texts` |
| Is our text still there | the slow expression again; pieces from the 12th character on; pieces from the 3rd character on; "Send it" goes by the first 24 characters | `send-whole-box` |
| Our own chip | no closing rule needed; a row under it is no matter; a chip in place of a line too short to be one | `send-whole-box`, `send-paste-chip` |
| "Send it" | no closing rule needed; a chip nobody left is pressed; the record outlives its Enter | `send-whole-box` |
| What a send left there | forgotten as the next send begins; an Enter, a clear, the stash key or typing does not forget it (one break each); not kept when a refused send gave the text back; not kept when a delivered one did | `send-whole-box` |
| The Enter's look | no wait for our own typing; a second Enter waits too; a box out of view is not named; a session that ended is not named; a resumed text that left is not named; always `verify-failed`; a blank row after a full one refused; a blank row after any row accepted | the sender's files |
| Clean-up limits | 3 s for our own text; no limit for it; no limit for other text; no limit on the presses; one press a row, for a saved draft and for an attachment; a hidden row counts in a box that shows all its rows; one that did not finish goes on to the stash key | `send-cleanup-keys`, `send` |
| Another conversation's start | no guard in the call; an unread place in the starts goes; a lost first start goes; a judged start still counts; an older start counts; a compaction counts; a resume of the same one counts; the try is used up | `continuity-renewal-start-receipt` |
| The registry's conversation | not asked; not wired; its answer not counted; another conversation goes; no row goes; an unreadable row goes; a read that throws; an unread own start goes; compared with the newest start; unread settles the claim; read after the other readings | `continuity-renewal-start-receipt` |
| A box without its closing rule | read as what it shows, or as empty or cleared: a send's first look, a clear's later looks, the give-back's first look, the empty box, the look after a refused line, the look before the first Enter, the attachment clean-up; the draft counted as restored | `send-cleanup-keys` |
| A row's indent | not compared by a clear | `send-cleanup-keys` |
| Order of the last checks | eight swaps: of neighbours, of "not judged" with the wait's limit, and of the registry with the wait's limit | `continuity-renewal-start-receipt` |
| The claim | an answered one is taken back too; a take-back that fails counts as waiting | `continuity-renewal-start-receipt` |
| What the lane aims at | a stepped line aimed at the state before; at the round before; the second mint path gives no target | `continuity-renewal-line-target` |
| The registry, before every key | not asked with a look; asked beside the look, or after it; not asked before a clear; the Enter goes by the look that saw our typing; not asked at the queue; not judged; judged before what is stored; not told apart from a target that changed; another conversation, no row, or an unreadable row goes; no time limit; the timer left running; not asked for the reminder, the carry-on line, the continue nudge or the first prompt (one break each) | `continuity-renewal-line-target`, `send-before-typing` |
| A prompt the registry stopped | over for good; its wait begins anew; typed again when it was left in the box; left in the box and not remembered, by the act or by the store; cleared and counted as left; a later look may type; a box nobody could judge ends the wait; any refusal keeps it; every look is logged | `continuity-renewal-line-target` |
| The handover request | queued unasked; its keys not asked about; a stop counts an attempt; every mail of the session asked about; its subject alone asked about | `continuity-renewal-line-target`, `mail-send-keeps-both-texts` |
| The two route writes | the set unasked; the class unasked; without the registry, its own generation, the switch, its change count, the recorded start or the replacement (one break each); a held try claims and answers | `continuity-owed-check` |
| What a renewal began under | not stored; stored again at every step; an unread count stored as 0; an owed restart planned unasked, or withheld unsaid; claimed unasked; an unread row claimed; the last check does not ask, or goes by its own pass; a count not known, or not read, counts as unchanged; an older count will do | `continuity-renewal-began-under`, `continuity-owed-check` |
| Where a row may break | any space may go at a wrap; anywhere; a word at the last column on record; one column of slack more; the unknown column refused; by the most columns; a wide letter as one; a mark as a column; no next letter within a word; a caret row under any row, or by the row less its spaces; no left-over spaces; a tab join of any width | `send-whole-box`, `send-cleanup-keys` |
| A wrapped row | begins with any space; left-over spaces count wherever the row above ends; at a typed tab any width, any kind of space, or read as any other; a row ends in any space; a typed wide space may be missing; a space begins the first row in view | `send-whole-box`, `send-cleanup-keys` |
| "Send it", the whole box | offered over several rows; presses on several rows; spaces ignored on a new server; a chip with spaces beside it | `send-whole-box`, `send-paste-chip` |
| A handover request not sent | never planned again; planned after the step; a written note ignored; an unread answer counts as owed; never asked is not said, or is said of one that was asked; the act does not look again; any state will do; another conversation asked; one still out, queued, delivered or answered since does not count (one break each); any earlier one counts | `continuity-renewal-handover-owed` |
| Two log words | a prompt typed before reads "not typed"; busy is named over the switch | `continuity-renewal-line-target`, `continuity-renewal-began-under` |
| The question on its way | the doors' record of first prompts drops it; the session host drops it; an answer that throws counts as "go"; a stop after typing, or over an unread target, counts as no failure | `continuity-renewal-line-target` |
| Change count | a value that is no whole count is read | `continuity-scope-change-marker` |

**Not pinned.** Six more were broken and every case stayed green:

- A text found in the box also waits before its first Enter. It changes only how long a refusal takes.
- The pause between two presses on our own text, 100 ms in place of 50.
- The six spare presses of a clear.
- The clear's own check of its first look: every caller has proven that look already.
- The closing rule where "Send it" is offered: the check that the box holds our whole text, right before it, needs the rule too.
- An empty first row with text below it, at the give-back's first look: the look right before the stash key refuses it too.

The cases for the line's target were written after its code, so these breaks are their proof that they can fail.

## Left for later, before live renewal

- The handover note that arrives late, and the first prompt's own idle check.
- The notice to the operator after a long wait: ruled to the follow-up part.
- Finding F3 of review 6733.
- The words for a text that did show and whose box then differs (`verify-failed`).
- The smaller findings of reviews 6771 (F6 to F9), 6774 (F3, F5, F6, F8, F9) and 6775 (F2, F3), and the wording of the log at exit 1.
- The switch's count over a rollback to an older build and a roll forward (above): #6025.
- Both of these are closed in the separate hand-over PR, which must land before renewal goes live (measured in simulation, at a34301e51):
  - Once the handover request is queued, only a changed conversation stops it. Renewal turned off, or off and on again, a changed term or a
    reached deadline lets the line go out all the same, and it is marked delivered (12 of 12).
  - A request from a cancelled renewal outlives it. With the session back in `active` the mail no longer counts as a handover request, so
    the conversation is not asked about. One still queued was typed into the next conversation (6 of 6, also after its expiry). One delivered
    and not acknowledged was sent again from 600,000 ms on, after the start and the conversation had changed; not at 599,999 ms, not after
    an acknowledgement, and not while still `checkpointed`.
- An operator's press ("Renew now") survives a quick Off then Live: the renewal it asked for can begin again under the new switch-on: #6025.
- The go-live's own first prompt, which nothing wires yet (#5979 with #5881), and renewal for one session.
