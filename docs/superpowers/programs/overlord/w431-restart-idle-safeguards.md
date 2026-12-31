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
- **Starts that cannot be read**: no call, no failure, and the claim is taken back, so the try is not used up. The renewal's deadline still
  ends the wait.

### The whole box, right before every Enter (#6005, every sender)

- A fresh look must show the whole input box, from its marker to its closing rule, equal to the text this call typed. Anything else, a
  failed look included: no Enter, no clear, no typing again, and never `ok`.
- **At the row limit** the box shows only its end. There, only text that this call typed into a box it had proven empty is accepted, by its
  end. A resume of text already there always needs the whole box. Our own paste chip is the one exception.
- **Spaces count.** Inside a row every space is as typed. Whitespace may differ only where the terminal wrapped the line, and in the
  box's own padding at a row's end.
- **A typed tab** is one tab, or one to eight spaces, in the row (`send.ts#drawnTo`). Spaces typed next to it still count on top.
- **`ok` needs a later look** that shows the text gone. A box that still holds any 24 characters in a row of ours is not "gone", nor one
  that holds the whole of a shorter text. The first 12 characters alone do not count, because a person's next draft can share them.
- **"Send it" is offered over our paste chip only when the chip is the whole box.** Rows under it are not shown to the operator.
- **A resume looks twice** before its Enter: once to know the text as ours, and once right before the key.

### Cleanup keys (#6005, every sender)

- Text is ours only when the whole box equals the lines tmux confirmed. A shared start proves nothing.
- When the first write failed or its fate is unknown, a box with any text in it gets no Ctrl-U and no Ctrl-S. The box and the stash both
  stay, and the warn line says so. An empty box gets the stash back, as before.
- A fresh look comes before every Ctrl-U and every pop, and a clear stops when the rows it was going through have changed. In a box at its
  row limit, a hidden row that scrolls in at the top is no change.
- The mail and idle lanes keep their own rules (attempts, back-off, parking, once per compaction). Only what the sender does changed.

## What cannot be seen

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
- **A text edited so far that no 24 characters in a row of it are left** reads as gone.
- A line of more than 800 characters, with no paste chip, in a box at its row limit is refused.
- An attachment message that the box never shows, shows in part, shows as a chip or shows at the row limit is no longer cleared. It stays
  in the box for the person to see.
- After a restart of the server, "Send it" for left-over text of several rows can answer `box-mismatch`.
- **The closing rule.** The committed captures of real panes are from four builds (2.1.291, 2.1.300, 2.1.303, 2.1.332). Each one with an
  input box in view shows a rule under it. A build with no committed capture is not proven to.

## The hand-written panes

Many older tests drew the input box as one marker row with no rules around it. `server/test/drawnBox.ts` completes exactly that shape
and leaves every other pane alone. It is a commit of its own, checked against the sender as it was before ruling 4. The strict cases
(no closing rule, the bottom out of view) do not use it.

## Each new check, broken once

Each check was taken out or bent once, one at a time, in a scratch copy of the tree. All 59 turned at least one case red. A run stopped
after a few failures, so only "red" is recorded, not how many cases would fail.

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

The first pass left two of them green: the queue entry and the check that throws. Both had no case of their own; `send-before-typing` now
has one for each moment and each answer.

The cases for the line's target were written after its code, so these breaks are their proof that they can fail.

## Left for later, before live renewal

- The handover note that arrives late, and the first prompt's own idle check.
- The smaller findings of reviews 6771 (F6 to F9), 6774 (F3, F5, F6, F8, F9) and 6775 (F2, F3), and the wording of the log at exit 1.
- The go-live's own first prompt, which nothing wires yet (#5979 with #5881), and renewal for one session.
