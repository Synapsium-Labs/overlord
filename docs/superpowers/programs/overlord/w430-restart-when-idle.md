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
- **The first prompt** waits when it finds the pane showing a running turn (`continuity_generations.promptWaitsSince`, the time of
  the first such refusal). The card's window has not begun while it waits, so the generation has no deadline and nothing gives
  up on the prompt. The window begins just before the first key, through `sendPrompt`'s new `beforeTyping`, so a prompt is never
  typed twice. A look at the pane that types nothing leaves the prompt owed, with nothing written, so it stays owed whenever the
  server stops.
- **`not-alive` is not "gone".** One look at the pane that failed answers it too, so the act then asks whether the session itself
  is there (`Tmux.sessionVerdict`). Only a session measured gone gets the ordinary window, with nothing typed. One that is there,
  and one whose reading failed, keep the prompt owed. The other case that begins the window with nothing typed is a prompt the
  designation's own start sent meanwhile.
- **Who writes `promptWaitsSince`.** `continuityStore.ts#cardWindow` alone sets it, and clears it as the window begins. Every way
  out of the wait clears it too: a step out of `carded` (`stepGeneration`), the next mint, the go-live's re-stamp and a retire
  (`endOverlordGeneration`).
- **The Overlord's step before each call** (its account facts and route) no longer ends a wait when it fails for the moment: the
  next pass asks again, inside the same 10 minutes. A failure that lasts ends the renewal as before.
- **The log** carries listed words only (`renewalRefusal.ts#refusalText`); any other reads `unrecognised`. The stop says how long
  it waited and the newest listed cause.
- **An Overlord session** waits, stops and gets its first prompt the same way. Every walked case runs for both roles.

## Known limits, both gates before live renewal (wave 431)

Live renewal is off, so neither can happen today. Both are from review 6771.

- **A pane that never shows a running turn** (F3). The first prompt waits for a reply only where the pane shows the turn. With
  remote control on it does not, so there the prompt can be typed into a running reply, as before this wave.
- **A first prompt that waits behind another cause** (F4): an open dialog, a held stash, an unreadable box, a pane or a session
  that cannot be read. It has no limit and nobody is told, and the session's held messages stay held. The rule will be an operator
  item after a long wait, and never giving up on the prompt.

## Left for later

- Wave 431, before live renewal: the recheck of a queued send, the stored scope-change marker, the recheck before typing and
  before each Enter, and the late read of a start receipt.
- Wave 431, from review 6771:
  - F6: a call held at the limit is stored as refused, so the deadline moves back over a lost call's 90 seconds, and the stop line
    says "still busy". A narrow race.
  - F7: a renewal switch or a claim that cannot be read in the call's own turn ends a renewal that waits. The session is as it
    was. The Overlord's fix above covers the earlier step only.
  - F8: a server that stops during the first look at the pane loses the first prompt; only the nudge is typed, as before.
  - F9: the stop line says "still busy" also when the drain was not read or the session read idle, and says 10 minutes also when
    the server was away longer.
- Wave 431, carried on from wave 428 and not fixed here: a lasting refusal that follows an exit 6 can read as a failure after
  exit 6, with no raise lost, when it starts from a failed stay whose item is still open (review 6733 F3).
- Six refusal words nobody has ruled (`draft`, `background`, `scheduled`, `recent-swap`, `attached`, `unplaced`) end the renewal
  at the first refusal, as before.
- `unreachable` still logs ccd's first error line, which can hold a path. This wave's rule covers refusals only.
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
