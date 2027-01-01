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
- **The raw rows are asked**, not only the generation's row, which follows them a pass later. A card read stored for this start, or any
  later start of the session, drops the first prompt and the `carded` reminder. Both are matched by start id.
- **Any stored card read drops those two lines**, also one that a later check would not count as current. A later start drops them too, a
  compaction included.
- **The other lines** (the second round's reminder, the carry-on line, the continue nudge) outlive a compaction, a resume of the same
  conversation, and a start the lane has already judged. Another conversation's start stops them.
- **The switch is read again at each check.** Off, shadow or unreadable stops every renewal line, also one that follows a restart call
  that is already out.
- **The designation's own start** targets the session, the designation and the term, asked the same way.
- **A dropped prompt that had waited** is remembered in the server's memory when its wait cannot be cleared in the store, and a later look
  clears it. When the server restarts before that, the prompt can be planned afresh. It is then asked about again like any other.

### The change count of the switch

- Migration 198, `renewal_scope_changes`, one row per scope. Its one writer is `renewalSwitchStore.ts#moveScopeMarkInTx`, inside the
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
- **Our own paste chip** counts as our text only alone in a box read down to its closing rule, for every Enter, "Send it" included.
- **Spaces count.** Inside a row every space is as typed. Whitespace may differ only where the terminal wrapped the line, and in the
  box's own padding at a row's end.
- **A typed tab** is one tab, or one to eight spaces, in the row (`send.ts#drawnTo`). Spaces typed next to it still count on top.
- **`ok` needs a later look** that shows the text gone. A box that still holds ANY 24 characters in a row of ours, our first ones included, is not
  "gone", nor one that holds the whole of a shorter text. The price: a person's next draft that shares 24 or more characters with ours,
  right after a real send, reads "not confirmed". That is the safe direction.
- **"Send it" is offered over our paste chip only when the chip is the whole box.** Rows under it are not shown to the operator.
- **"Send it" needs the closing rule in view for every text**, one plain row included. Without it: `box-unreadable` and no key.
- **"Send it" keeps to what a send left there.** The server remembers those rows until a later send presses a key. A later send that
  pressed none, or that saved the text and gave it back, leaves them known. A chip the server does not know is not submitted.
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
- **A clear of our own text may take 6 s**, which fits a box of twenty rows at two presses a row with looks of up to about 100 ms. Other
  clears keep 3 s.
- The mail and idle lanes keep their own rules (attempts, back-off, parking, once per compaction). Only what the sender does changed.

## What cannot be seen

- **Spaces typed at the end of a row.** A capture cannot tell them from the box's own padding, so a row that a person only added spaces
  to, or a row of spaces alone at the bottom of the box, looks unchanged.
- **Between the look and the key** there is a short gap. A person who types in it can still be hit.
- **Rows above the window** of a box at its row limit.
- **A space lost or added exactly where a row wraps**, and a line break put in where a row is full: both look like wrapping.
- **Spaces added or removed exactly at a typed tab**, up to eight.
- **How a typed tab is really drawn.** No committed capture of a real pane shows one. A tab drawn as nothing or as something else is refused.

## Known limits

- **A character that the terminal draws differently from how it was typed** (some emoji and invisible characters may be) is refused, and
  the text stays in the box. An accent spelled as one character or as two is the same text. No capture shows the others.
- **A refused text typed over a saved draft leaves the draft in Claude Code's stash** when the box cannot be proven ours. The log says so.
  Later mail for that session is held back until someone brings the draft back.
- **A text edited so far that no 24 characters in a row of it are left** reads as gone. Every such stretch counts, from the first
  character on.
- **A short text of ours inside a person's next line.** A person who types `it is ok now` right after a real `ok` gets a false "not
  confirmed", and a retry would send it twice.
- **A mail notice left in the box with one space changed** holds that session's mail on every pass.
- **A lone paste chip proves nothing about what it holds**, for one line of more than 800 characters. On a saved draft, an ignored Enter on
  it is pressed twice and then cleared with Ctrl-U. Retry with `resume: 'whole'` presses Enter on a lone chip, as main does. The closed-box
  rule applies to both.
- **A target that changes at the Enter** leaves the stale line in a box that had no saved draft. A person's own Enter would submit it.
- **Clearing twenty rows with looks slower than about 100 ms** stops before the last row. The rest stays in the box and the saved draft in
  the stash.
- A line of more than 800 characters, with no paste chip, in a box at its row limit is refused.
- An attachment message that the box never shows, shows in part, shows as a chip or shows at the row limit is no longer cleared. It stays
  in the box for the person to see.
- After a restart of the server, "Send it" for left-over text of several rows, or for a paste chip, answers `box-mismatch`. One plain row
  is still sent.
- **The closing rule.** Counted in `server/test/fixtures/panes/`, its `box/` and `busy/` included, and in
  `pwa/test/fixtures/drawer/recorded/2.1.299/`: every capture that shows the input box shows a rule under it. Those that name a build are
  from 2.1.291, 2.1.299, 2.1.300, 2.1.303 and 2.1.332. The question screens of 2.1.280, 2.1.296 and 2.1.302 show no input box, so they
  prove nothing here, and neither does any build with no capture.

## The hand-written panes

Many older tests drew the input box as one marker row with no rules around it. `server/test/drawnBox.ts` completes exactly that shape
and leaves every other pane alone. It is a commit of its own, checked against the sender as it was before ruling 4. The strict cases
(no closing rule, the bottom out of view) do not use it.

## The checks that were broken once

The 141 checks listed here were taken out or bent once, one at a time, in a scratch copy of the final code. Each turned at least one case red.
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
| Found by the branch review | a chip with rows under it is offered; a short text is not looked for; only the text's end is looked for; a hidden row that scrolls in stops a clear; the box's end counts below the row limit; every alphabet counted two columns wide; one space before the next word; a joined pair of words read as two; one spelling of an accent; an indent left out of what "Send it" compares | the same two |
| | a dropped prompt's wait is never ended | `continuity-renewal-line-target` |
| Mail lane | a clear with nothing confirmed; no look before a second Enter | `mail-send-keeps-both-texts` |
| Is our text still there | the slow expression again; pieces from the 12th character on; pieces from the 3rd character on; "Send it" goes by the first 24 characters | `send-whole-box` |
| Our own chip | no closing rule needed; a row under it is no matter; offered with no closing rule | `send-whole-box` |
| "Send it" | no closing rule needed; a chip nobody left is pressed; the record outlives its Enter | `send-whole-box` |
| What a send left there | forgotten as the next send begins; an Enter, a clear, the stash key or typing does not forget it (one break each); not kept when a refused send gave the text back; not kept when a delivered one did | `send-whole-box` |
| The Enter's look | no wait for our own typing; a second Enter waits too; a box out of view is not named; a session that ended is not named; a resumed text that left is not named; always `verify-failed`; a blank row after a full one refused; a blank row after any row accepted; no slack at a row's end; a slack of 20 | the sender's files |
| Clean-up limits | 3 s for our own text; no limit for it; no limit for other text; no limit on the presses; one press a row, for a saved draft and for an attachment; a hidden row counts in a box that shows all its rows; one that did not finish goes on to the stash key | `send-cleanup-keys`, `send` |
| Another conversation's start | no guard in the call; an unread place in the starts goes; a lost first start goes; a judged start still counts; an older start counts; a compaction counts; a resume of the same one counts; the try is used up | `continuity-renewal-start-receipt` |
| The registry's conversation | not asked; not wired; its answer not counted; another conversation goes; no row goes; an unreadable row goes; a read that throws; an unread own start goes; compared with the newest start; unread settles the claim; read after the other readings | `continuity-renewal-start-receipt` |
| A box without its closing rule | read as what it shows, or as empty or cleared: a send's first look, a clear's later looks, the give-back's first look, the empty box, the look after a refused line, the look before the first Enter, the attachment clean-up; the draft counted as restored | `send-cleanup-keys` |
| A row's indent | not compared by a clear | `send-cleanup-keys` |
| Order of the last checks | eight swaps: of neighbours, of "not judged" with the wait's limit, and of the registry with the wait's limit | `continuity-renewal-start-receipt` |
| The claim | an answered one is taken back too; a take-back that fails counts as waiting | `continuity-renewal-start-receipt` |
| What the lane aims at | a stepped line aimed at the state before; at the round before; the second mint path gives no target | `continuity-renewal-line-target` |
| The question on its way | the doors' record of first prompts drops it; the session host drops it; an answer that throws counts as "go"; a stop after typing, or over an unread target, counts as no failure | `continuity-renewal-line-target` |
| Change count | a value that is no whole count is read | `continuity-scope-change-marker` |

**Not pinned.** Four more were broken and every case stayed green:

- A text found in the box also waits before its first Enter. It changes only how long a refusal takes.
- The pause between two presses on our own text, 100 ms in place of 50.
- The six spare presses of a clear.
- The clear's own check of its first look: every caller has proven that look already.

The cases for the line's target were written after its code, so these breaks are their proof that they can fail.

## Left for later, before live renewal

- The handover note that arrives late, and the first prompt's own idle check.
- The notice to the operator after a long wait: ruled to the follow-up part.
- Finding F3 of review 6733.
- The words for a text that did show and whose box then differs (`verify-failed`).
- The smaller findings of reviews 6771 (F6 to F9), 6774 (F3, F5, F6, F8, F9) and 6775 (F2, F3), and the wording of the log at exit 1.
- The go-live's own first prompt, which nothing wires yet (#5979 with #5881), and renewal for one session.
