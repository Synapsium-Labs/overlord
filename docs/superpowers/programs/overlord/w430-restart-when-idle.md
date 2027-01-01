# Wave 430, a restart refused because the session is busy waits (slice `restart-when-idle`, #5670)

Step 5 of `docs/superpowers/plans/2026-12-26-renewal-checks.md`, under sections 2 to 4 of
`docs/superpowers/specs/2026-12-26-renewal-checks-design.md` and the slice's delta
`docs/superpowers/plans/2026-12-26-renewal-checks--restart-when-idle.delta.md`. The four expected failures that #5974 merged
(OVD-S263 to OVD-S266) pass with only their markers removed. No number was issued for this wave.

## What the ledger should learn

- **What waits.** ccd's `busy`, whatever its detail, and ccd's `marker` when the marker reads `working`. One decider,
  `renewalRefusal.ts#refusalWaits`, says so, from ccd's own refusal line and never from a later read of the marker. Every other
  word is lasting: one call, the session as it was, no failure recorded, also when it follows a `busy`.
- **The wait is stored** (migration 197). `continuity_renew_calls.waitCause` and `waitAt` are written with the refusal's
  answer. The first one begins the 10 minutes; no later refusal, whatever its word, and no server restart begins them again.
  Each renewal has its own. A row with only half of the pair does not read, and the renewal step waits for the next pass.
- **The deadline follows the calls.** `keepClearingDeadline` writes the `clearing` deadline from the stored calls before a pass
  judges by it. While the newest call was refused, it is the end of the 10 minutes. A call whose answer is out or lost has the
  usual 90 seconds. The entry time never moves, because it names the renewal's calls.
- **The next call** goes out only when the server reads the session as idle (`renewalFeed.ts#renewDue`), and never at or after
  the limit, also when it was queued before it (`renewalPreCall.ts#waitLimitVerdict`). The first call is made at the handover
  deadline whatever the session does. A drain that could not be read is never called busy. It holds the next call while the newest
  call was refused; it does not hold the retry of a call whose answer was lost.
- **The first prompt waits while none of it was typed** (`renewalFeed.ts#firstPromptWaits`): behind a running turn, an open dialog, a
  held stash, an unreadable box, an armed auto-continue or a look that failed. One set of answers, whether it waited before or not.
  The first such refusal stores the time (`continuity_generations.promptWaitsSince`) and the log names its cause once. The card's
  window does not run while it waits, so the generation has no deadline and nothing gives up on the prompt. The window begins just
  before the first key, through `sendPrompt`'s new `beforeTyping`. A prompt typed at its first look keeps the window its restart gave
  it.
- **How far the write got is stored** (`continuity_generations.promptWrite`, also migration 197): `begun` in the same write that begins
  the window, before the first key, then `sent` once the sender says so.
- **A first key that puts nothing in owes the prompt again**, from the time it was first owed and with no window. Two cases prove it
  (`renewalFeed.ts#typedNothing`): the first line's command never started, or tmux itself refused that line and a fresh look shows the
  box still empty. A failed link, a call that timed out or was cut short, a later line, a box that holds text or was not read, an
  answer that does not say how tmux ended, and a server that stops in between are all unknown: the prompt is never typed again, and the
  ordinary window runs to its end. A send that never left the server reads as a failed link, so it is unknown too: lost, never doubled.
  `Tmux.sendLiteral` reports the reason and `sendPrompt` passes it on (`typeStop`) only to a caller that gave `beforeTyping`.
- **The reminder follows only a prompt stored as `sent`** (`renewalFeed.ts#reminderWithheld`). The Overlord's reminder is the same text
  as its first prompt, and an unknown write may still land just before the reminder's keys, so even a box that looks empty proves
  nothing. A row with no word, from an older build say, counts as unknown. The log says once that the reminder was withheld and why. A
  card read settles it: the generation goes on. The line that asks a `probing` generation to read its card again is not this reminder.
- **`not-alive` is not "gone".** One look at the pane that failed answers it too, so the act then asks whether the session itself
  is there (`Tmux.sessionVerdict`). Only a session measured gone is owed nothing: the ordinary window runs with nothing typed and no
  reminder. The other prompt not typed here is one the designation's own start sent; it is stored as `sent`.
- **Who writes the two facts.** `continuityStore.ts#cardWindow` alone sets them. Every way out of the wait clears `promptWaitsSince`
  too: a step out of `carded` (`stepGeneration`), the next mint, the go-live's re-stamp and a retire (`endOverlordGeneration`). The
  re-stamp keeps `promptWrite`, because the conversation is the same one.
- **The Overlord's step before each call** (its account facts and route) no longer ends a wait when it fails for the moment: the
  next pass asks again, inside the same 10 minutes. A failure that lasts ends the renewal as before.
- **The log** carries listed words only (`renewalRefusal.ts#refusalText`); any other reads `unrecognised`. The stop says how long
  it waited and the newest listed cause.
- **An Overlord session** waits, stops and gets its first prompt the same way, and the walked cases run for both roles. The exceptions:
  only the Overlord has a step before the restart call that can fail, a retire and a go-live.

## Known limits, all gates before live renewal

Live renewal is off, so none can happen today. The first two are from review 6771, the others from review 6773 unless they say
otherwise.

- **A pane that never shows a running turn** (F3). The first prompt waits for a reply only where the pane shows the turn. With
  remote control on it does not, so there the prompt can be typed into a running reply, as before this wave.
- **A first prompt that waits behind another cause** (F4): an open dialog, a held stash, an unreadable box, a pane or a session
  that cannot be read. It has no limit and nobody is told, and the session's held messages stay held. This now covers a prompt that
  never waited before, too. The rule will be an operator item after a long wait, and never giving up on the prompt. Wave 431
  did not build it; it is left for a later part.
- **A go-live while the Overlord's first prompt waits** (F4 of 6773). The re-stamp clears the wait, and the go-live's own first prompt
  is not wired yet (deviation 9995), so nothing types the prompt, and no reminder follows, because none was sent. Whoever wires it
  (#5979 with #5881) must land before the first live session.
- **Renewal switched to off or shadow while a first prompt waits** (F1 of review 6774), for both roles. From the next lane pass
  that reads renewal as off or shadow, the waiting prompt is cancelled. Since wave 431 a prompt that an earlier pass had already
  planned is stopped too, also when the switch is on again by then (#6002). A switch turned back on before any pass still cancels no
  wait: the next pass plans that prompt again, and it is typed. Once a pass has cancelled the waiting prompt,
  the server types no first prompt for that generation, also not when renewal is switched on again. That pass degrades it, never
  undoes it, also when the new conversation has already read its card and no pass has applied that read yet. Two exceptions. First,
  where a newer start of the session is stored and the same pass takes it up, the pass ends the waiting generation because of that
  start (`ended`), not as degraded. It opens a generation for the newer start, and ends that one at once by these same rules. Second,
  where the stored read leaves the start check nothing fair to ask, or holds no record of what it showed, the same pass ends the
  generation as `active` and not verified. A start check left with nothing to ask because its own reads failed is degraded like the
  rest (`probing -> degraded on disarmed`). The log has the generations' own lines, for example `carded -> degraded on disarmed` for
  one degraded with no read stored, and nothing about the prompt. `back` does not spare it: it spares a generation that is `proven`
  or `uncounted`, and this one is neither, because its mint stores it as not proven and only a passed start check proves it. Once
  renewal is on again, a generation that was degraded this way mails the session "renewal degraded", and the Overlord also gets an
  operator item, unless a newer start of the session has ended that generation first: then there is no mail and no item for it. Ruled as right for now. A session
  that was already restarted is meant to finish its walk once renewal can be on for one session; that belongs to that later change.
- **A first prompt lost before anything is stored of it** (F8 of 6771, F4 of 6774): from the mint until the first look's write, by a
  server that stops, or by a read or write of the store that fails. A failed read or write is logged, a stop is not. No reminder
  follows either, so that renewal fails at the end of its window (#6002).
- **Closed by wave 431: what is read again just before the first key.** In this wave it was the generation's row alone. Now the switch and
  its change count, the designation, the session's starts and the stored card read are read again too, before every key (#6002).
- **Closed by wave 431: the draft stash key.** The check that the send is still wanted now comes before it (#6002).
- **Closed by wave 431: the sender's Enter.** A retry compared only the first 24 characters of the first row. Now every Enter needs the
  whole box to be our text (#6005). What that leaves open is in the wave 431 note.

## The generation-day simulator

Five of its 200 seeds went red on G6: a first prompt that waits makes `carded` last longer than its 45 seconds and one lane period.
Ruled by the coordinator:

- G6 counts `carded` from the start of the card's window that the store holds, with the same bound. Without a stored wait it counts
  from the restart, as before. A wait stored after the window was over excuses nothing. A renewal's budget gets back the stored wait
  alone. **Nothing bounds `carded` while a prompt waits**, in the simulator as in the product. Wave 431 adds no limit
  for it: the notice to the operator after a long wait is left for a later part.
- The simulated sender now asks the caller just before its first key, types nothing on a `stop`, and refuses with a real reason code.
  Before, it never asked, so the seeds did not walk the path the real sender takes.
- G13 is new: a wait begins only at an answer that came before the first key, a waiting prompt is asked again at every pass, and at
  most one is typed per generation.

**The simulator does not walk a busy restart wait** (F3 of review 6774). Its fake host still refuses a restart with words that are not
ccd's, so every refusal there is a lasting one, and G6 and G10 still state the old bounds for `clearing`. The walk file,
`continuity-renewal-wait-walk.test.ts`, covers that wait.

## Left for later

Wave 431 did the first of these: the recheck of a queued send, the stored scope-change marker, the recheck before typing and before
each Enter, and the late read of a start receipt. Everything below is still open. What was meant for wave 431 and is not in it is left
for a later part of the slice, before live renewal.

- From review 6771, moved on by wave 431:
  - F6: a call held at the limit is stored as refused, so the deadline moves back over a lost call's 90 seconds, and the stop line
    says "still busy". A narrow race.
  - F7: a renewal switch or a claim that cannot be read in the call's own turn ends a renewal that waits. The session is as it
    was. The Overlord's fix above covers the earlier step only.
  - F8: the first prompt lost before anything is stored of it, under "Known limits". The stored write does not close this. One cure
    for all of it is to store the prompt as owed at the mint.
  - F9: the stop line says "still busy" also when the drain was not read or the session read idle, and says 10 minutes also when
    the server was away longer.
- From review 6774, moved on by wave 431, all before live renewal:
  - F3: the simulator learns the restart wait. Its fake host answers with ccd's real word, and G6 and G10 count the wait.
  - F5: a busy refusal whose own write fails leaves no wait stored. The next pass may then call into a reply the server sees, and the
    10 minutes start at the second refusal. ccd still refuses that call.
  - F6: two guards have no test that fails without them: the reminder is withheld in `carded` alone (`reminderWithheld`), and the
    stop line speaks only when the newest call was refused (`waitStopWords`).
- Carried on from wave 428, moved on by wave 431: a lasting refusal that follows an exit 6 can read as a failure after
  exit 6, with no raise lost, when it starts from a failed stay whose item is still open (review 6733 F3).
- Six refusal words nobody has ruled (`draft`, `background`, `scheduled`, `recent-swap`, `attached`, `unplaced`) end the renewal
  at the first refusal, as before.
- The log can still carry ccd's first error line, which can hold a path, on an unknown exit and on `unreachable`, and the text of an
  error thrown after the first key. Ruled: the rule "never ccd's own text or a path" covers these too. This wave applies it to
  refusals only, so it is still open (F9 of review 6774).
- A Renew now that ccd refuses for a lasting cause stays due and is tried again after each hold-off, with nobody told (review
  6733 F1). A wait makes it rarer and does not end it.
- The handover note is accepted only in `checkpointed` (`notes.ts#handoverAsked`). A handover reply that outlasts the 180 seconds
  now has its restart wait for it, and its note is still refused, so the new conversation starts without it.
- While a session has a background shell, a scheduled wake or a subagent, the server reads it as busy and makes no second call.
  The renewal then stops at the limit, where ccd would have ended it at once with its own word.
- An older server that opens this database does not know a first prompt that waits. It keeps that generation, and its held
  messages, until the card is read or a new start comes.
- A server that dies after it stored a refusal and before it acted on it makes no more calls in that renewal: it stops at the
  limit, as it was.
