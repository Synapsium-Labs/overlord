# Fair renewal checks, and renewal for one session first

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670) · [Delivery plan](../plans/2026-12-26-renewal-checks.md) · Vision rule PD-EXPERIENCE-CONTROL, [Vision revision 39](https://github.com/Synapsium-Labs/overlord-vision/pull/53) · Related: [Renew now for the Overlord](2026-12-21-overlord-renew-control-design.md), [Explain a failed Overlord start](2026-12-21-overlord-launch-check-diagnosis-design.md)

## In short

A renewal restarts a session with a fresh conversation, hands it a summary called its card, and asks it questions to check that it carried on correctly. Today the check can ask about something the card never showed, so a healthy session fails. After this change a session is asked only about what its own card showed. When there is nothing fair to ask, the result is **not measured**: never a pass, and never a failure. A result from a rehearsal never counts once renewal is live, and a restart that arrives during a reply waits for the reply to end. The operator can turn live renewal on for one named session while every other session stays as it is. This work turns nothing on and clears nothing.

## 1. Evidence

The code facts were read on 2026-12-26 on `main` at `dd58bca738`. The fixture results come from one run on 2026-12-25 at `a9082bd30` and have not been repeated since; the card, question and schedule files are the same at both commits. The last column says how each fact was established, because reading code is weaker than running it.

| Fact | How it was established |
|---|---|
| Two live renewals of one Overlord failed. In both, the failed question asked which message was sent last, and it was asked twice. | Measured: the recorded check rounds |
| An Overlord's card never lists sent messages. | Code: `BODY_FACTS` in `server/src/continuity/card.ts` |
| With three or four sent messages the question is composed in 48 of 48 seeded rounds, though the card has no such section. With two it is composed in 0 of 48. | Measured on 2026-12-25: a disposable fixture that draws the real card and composes real rounds from synthetic data |
| A coordinator's card lists its sent messages, so for a coordinator the same question is fair while that section is kept. | Measured on 2026-12-25: the same fixture, as a control |
| A long card is trimmed to a budget. Only the number of dropped sections is returned, and nothing records which ones. | Code: `trimCard` in `card.ts`; the tables `continuity_snapshots` and `continuity_card_reads` |
| When every fact was read and no question can be composed, a start check counts as passed. | Code: `emptyRoundFeed` in `server/src/continuity/probeSchedule.ts` |
| A check that is not measured feeds nothing, and the deadline then marks the renewal as failed. | Code: `probeSchedule.ts` and `generationMachine.ts` |
| A generation created during a rehearsal is recorded as unproven. Turning renewal on marks it proven without any check. | Code: the mint and `clearShadowWalk` in `server/src/continuity/continuityStore.ts` |
| A renewal that stops before the restart is marked as failed when the session was never proven, though the session did not change. | Code: `back` in `generationMachine.ts` |
| 56 of 63 restarts were refused because the session was busy. | Sourced: issue #4920. It predates part of the present code, so the figure must be measured again. |
| The walk now waits for the handover reply to end, but its deadline still sends the restart into a reply that is running. | Code: `server/src/continuity/renewalFeed.ts` and the `checkpointed` state |
| Live renewal is one switch for every session. | Code: the `continuity` row of `lane_arm_settings`, and its readers |

**Not yet verified:** the trimmed-card case, questions about items, runs and claims, turning renewal on after a rehearsal, and the restart during a reply have been read in the code but not reproduced. The tests PRs reproduce each on disposable fixtures before any fix.

## 2. Asking only what was shown

This section changes which questions may be asked and what an unmeasured check means. It covers Overlords and coordinators, the two roles that are checked, and every kind of check: after a start, after a compaction, on the spot, and the later check that can prove an earlier failure wrong.

```mermaid
flowchart TD
  READ["The session reads its card"] --> KEPT["Record which sections it was shown"]
  KEPT --> POOL["Compose questions from the shown rows only"]
  POOL --> FAIR{"Is there a fair question?"}
  FAIR -- "yes" --> ASK["Ask it and judge the answer"]
  FAIR -- "no" --> NM["Not measured, with the reason"]
  ASK -- "right" --> OK["Verified"]
  ASK -- "wrong twice, or no answer in time" --> BAD["Failed: stopped, with an operator item"]
  ASK -- "cannot be judged" --> NM
  NM --> WORK["Back to work, not verified"]
  WORK -. "a later fair check passes" .-> OK
```

*Figure 1. How a start check ends. Only a right answer to a fair question verifies the renewal.*

| Decision | Choice | Why |
|---|---|---|
| Where to record what was shown | On the card read, as the list of section keys that were kept | Two servings of the same facts can be trimmed differently. The read is what this session saw. |
| Which rows a question may use | Rows from that read's own facts, where the role's card draws that fact and the row's own section was kept. A note whose section was cut is not asked about, even when the card's closing next steps still repeat part of it | One owner, `BODY_FACTS`, already says what each role's card draws. A second list would drift from it. |
| "Last" and "next" questions | The expected answer is worked out over the shown rows only | Otherwise the right answer could be a row the session never saw. |
| What each kind of question needs | A question about an item with no ruling: that item is on the shown card, with no ruling shown. A question about what a note says comes next: that note's next act and the two others offered as answers are shown. A question about messages, runs or claims: every row it is built from is shown. | A question is fair only when everything needed to answer it was shown. |
| How many fair questions are enough | One, answered rightly, as today | More would leave sessions with short cards unverified. |
| Kinds of question that nothing composes yet | Skipped, as today. They count neither for nor against. | Five kinds are named for an Overlord but are not built. |
| When unfair questions are removed | While the round is composed, never after an answer | A question that is asked and then ignored still wastes the session's turn and its time limit. |
| A read with no record of its sections | Not measured | It cannot be reconstructed safely, because the budget or the rules may have changed since. |
| No fair question at all | Not measured, at once | The card that was shown will not change, so waiting cannot help. |
| Facts that could not be read | Try again until the time limit, then not measured | They may become readable. |
| An answer that cannot be judged | Not measured | Vision revision 39. |
| No answer, or a card that was never read | Failed, as today | The session was asked fairly and did not respond. That is evidence about the session. |
| A wrong answer, then a round with nothing fair to ask | Failed | A round that measured nothing cannot erase a fair failure. |

**What "not verified" does.** After an unmeasured start check the session goes back to work: its held messages are delivered and its work resumes. It is recorded as running and *not verified*, with a fixed reason. It raises no failure item and no safeguard, and it settles no earlier one. An unmeasured check after a compaction or on the spot is recorded and changes nothing else.

**How it can be verified later.** A failed renewal can already be proven later by a new start check, which opens after the session reads its current card again. An unverified session uses the same path, with one change: today an unmeasured check stops that path, and here the next reading of the card opens a new one. Each reading opens at most one check, and one with nothing fair to ask asks nothing. A right answer verifies the session. A wrong one leaves it not verified. The path has no time limit, so a session whose card never holds a fair question stays not verified.

**An Overlord that is not verified keeps Chat only.** It is a condition, not a safeguard: there is nothing to clear, and it lifts by itself when a fair live check passes. Giving full authority would treat an unmeasured check as a pass. What comes back is only the level the operator had already chosen, still under every other limit.

**A live check stays owed until it is passed.** The rules are:

- **When it begins.** When a live renewal ends the Overlord's old conversation, or when a start opens a new one while renewal is live for it, whichever comes first. It is stored at that moment. So an Overlord has Chat only during every live start, a healthy one included, until its check passes. A renewal that stops before the old conversation ends creates no debt, unless its restart was requested and the answer is not known: the old conversation may then have ended.
- **What ends it.** Only a fair check that passes while renewal is live for that Overlord, in the same generation or a later one. Renewal must have stayed live, with no change to its switch, from the question until the pass is recorded. A check that spans a change does not count, and another one is opened.
- **What does not end it.** Turning renewal off, at any point of a start; changing its reach; a restart; a new generation; a server restart; a pass during a rehearsal.
- **Whose it is.** The Overlord's, not the session's. Moving the Overlord to another session, or retiring it and designating one again, carries the debt.
- **While renewal is off.** Every check is a rehearsal, so an Overlord that owes a live check stays at Chat until renewal is live for it again. Its later check opens because of the debt, whatever else its record says.
- **A record that cannot be read** counts as owed. So does a record made before this rule existed, unless the renewal switch has never been changed on that installation.

**An Overlord that was only ever rehearsed owes nothing.** While renewal is off, its authority is the operator's level, unless its rehearsal failed: a failed one holds Chat only, as today. While renewal is live for it, it is not verified and has Chat only, like any other. If renewal is turned off again before a live start, no live check was due, and the operator's level is read again. For authority, a pause after a server restart counts as live for the named Overlord. A stored Live that does not state its reach counts as live for any Overlord (section 4). This rule waits on the operator.

The cost is real. An Overlord's card shows messages waiting for it, its notes and its checkpoint, so today only its notes can give a fair question. It needs three notes for "which was written last", or three notes on open threads with different next acts for "what comes next". With fewer, the first live renewal can go well and still end not verified. Coordinators have no such levels and carry on.

The console says "Renewed, not verified" and gives the reason in plain words. It never shows an unmeasured check as passed. This changes a requirement that is already live, OREC-1, whose scenario OVD-S115 knows only two readings, Renewed and Not restored. After this work, Renewed also needs a verified generation, Renewed, not verified is a reading of its own, and Not restored keeps its present meaning for a failed renewal.

## 3. Rehearsals and interrupted restarts

This section covers results that were never earned live, and renewals that never reached the restart.

| Decision | Choice | Why |
|---|---|---|
| Who proved a generation | A new field records live, rehearsal or none | One yes or no cannot say how the proof was made. |
| Which proof counts when renewal is live | Only a live one | Vision: a rehearsed result never becomes a live result. |
| A proof with no such record | Not verified | Its origin is unknown. |
| Turning renewal on | Clears the rehearsal's progress and never marks anything proven | Today it writes a proof that no check made. |
| A renewal that stops before the restart | The session returns to what it was: verified, not verified or failed | Its conversation did not change, so there is no new result. |
| A restart refused because the session is busy | Wait, and try again when the session next reads idle, for at most 10 minutes from the first refusal | A reply in progress is normal. The limit is a judgement: long enough for most replies, and short enough not to hold messages for long. |
| The limit runs out | The renewal stops with the reason "busy", the session is unchanged, its held messages are delivered, and the usual pause before another renewal applies | Nothing was lost, so nothing failed. |
| The first prompt after a restart | Sent only when the new conversation is idle | A prompt sent into a running reply can be lost. |
| A lasting refusal, or a failure after the old conversation ended | Failed, as today | The operator is needed. |

Every path above must leave the session's work, conversation and runs in place. The fixtures compare them before and after: messages held and delivered, the run and its worker, notes, open items, and the earlier conversation, which stays readable.

## 4. Live renewal for one session first

The operator approved a first live step that reaches one named session only. This section says how that choice is stored, shown and reversed.

| Decision | Choice | Why |
|---|---|---|
| Storage | The switch keeps the stored value `shadow`, and a new field beside it names the one session. On for every session is the stored value `live` with that reach beside it, stored by this build with the operator's confirmed choice. Any write of the switch that does not name a session clears the name, and any write that states no reach clears the reach as well, also when the stored word stays the same. The database does this itself. | An older build does not know the field. After a rollback it reads `shadow` and stays off. It writes only the switch, so its Off must stay Off after an upgrade. Storing `live` with a session's name would turn renewal on for everyone there. |
| What the name binds to | The session's id and its registry incarnation | A session created later under the same name is a different session, and must be named again. A renewal of the same session keeps the binding, because the incarnation is removed only with the session's registry row. |
| A field that cannot be read or is not understood | Off for every session. A press of Renew now that is waiting stays waiting, and nothing is written. | An unknown value must never widen the reach, and it is no answer to a press. |
| A stored Live with no reach beside it | No session is renewed live. Settings shows it neither as Off nor as On for every session: it says that the reach was not stated and that renewal is off until the operator chooses. The choices are Off, one named session, and every session once a session is named and verified, each under its normal rules. A renewal that is already running is treated as it is when renewal is turned off, and the operator's later choice does not start it again. A live check that is owed stays owed. For authority it counts as live, like the pause below, so it gives no level back and takes no earned level away. This authority rule waits on the operator. | An older build can store Live after a rollback, and it cannot say for whom. An unknown value must never widen the reach. |
| Who reads it | One function answers "is renewal live for this session?" and "is it live for every session?" Every present reader goes through it. A reader with no session at hand asks the second. | A reader left on the old switch would disagree with the rest. |
| Every other session | Stays in rehearsal, unchanged | This is the point of the step. |
| Who sets it | The operator only, through the existing switch and its checks. Neither the replay quiz nor the Overlord's start consent writes the renewal switch, and a quiz taken while a session is named is no baseline. While one session is named or paused, starting or rebinding an Overlord is refused, as it is while renewal is off. | No new door. Today the quiz and the start consent each have a way to turn this switch on, and that would be for every session. |
| How it is shown | Settings says Off, On for one session with its name, Paused after a restart with its name, On for every session, or that the reach was not stated. An older screen never shows a named session as Off. | The operator can see the reach at a glance. |
| How it is reversed | One act sets it to Off. No new live renewal starts. A renewal whose restart happened, or whose answer is not known, finishes. No restart call is made after Off: one that was refused and is waiting stops, and the session is unchanged. A renewal that has made no restart call yet stops in the same way. A check asked or passed after Off is a rehearsal's: it ends no owed check and is not a verified live renewal. An open round of start checks closes, unless that renewal's restart already happened. A live check that is owed stays owed (section 2). | Stopping halfway could strand the session. Turning renewal off must not restore authority. The rule about open rounds is new: today every change of the switch closes them all (`noteSwitchChanged` in `server/src/continuity/continuityStore.ts`). |
| After the server restarts | On for one session is paused until the operator confirms the session again. A confirmation from before the restart does not count. A renewal that is already running is treated as it is when renewal is turned off. So a restart that was refused as busy stops waiting, although that wait otherwise lasts across a server restart. Confirming again ends no owed live check and brings back no earlier press of Renew now. For authority, paused counts as live: the named Overlord has Chat only unless its current start has passed a live check. So the pause gives no level back and takes no earned level away. A failed check, an owed check or a standing safeguard still holds the Overlord. The pause and this authority rule wait on the operator. The pause itself begins no debt. None of this applies to On for every session, which is not paused. | Stored rows cannot prove that no older build ran in between. A server restart must not give a level back. |
| What counts as a change | Naming, changing or clearing the session. Naming and changing need a fresh confirmation. It is bound to the session, the reach and the setting's revision, never to the time of the last write. Each change is announced once, and it ends a press of Renew now for that session that is still waiting. A running renewal of a session that a change leaves without live renewal is treated as under Off. That includes a change from every session to one. | The stored switch reads the same before and after. Today's confirmation key, `laneArmConfirmKey` in `server/src/coord/laneArm.ts`, uses the write time, so it repeats when the setting changes twice within one clock tick. It must not be reused here. |
| What answers a press of Renew now | `refused` answers only a stored request. A press that was not accepted stores nothing. | A press that never became a request has no outcome of its own. |
| On for every session | Refused unless a session is named and that session has a verified live renewal on record, that is, a check asked and passed while renewal was live for it. It also needs a request that says every session, and a fresh confirmation that says so. A request for Live that does not state its reach is refused. | "One session first" would otherwise be only a request. An older screen's Live cannot say its reach, so it must never widen it. |

The start switch and the launch profile switch are separate and do not change.

**Out of scope:** turning renewal on, renewing or restarting any live session, clearing any safeguard, account hold or past failure, showing sent messages on the Overlord's card, and issues #4736, #4739, #4796 and #4910.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: overlord-recovery, renewal-checks

capability: renewal-checks
title: Fair renewal checks
id prefix: RNCK
workspaces: pwa, server, shared
purpose: Check a renewed session only on what it was shown, report an unmeasured check as unmeasured, and let live renewal start with one named session.
out of scope:
 - Turning renewal on, renewing or restarting a live session, and clearing safeguards, account holds or past failures.
manual: none - Turning renewal on stays the existing act of the operator, after release.
```

## Acceptance examples

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-asks-only-shown | An Overlord has sent four messages and its card shows none of them | Its start check is composed | No question asks about those messages |
| TBD-listed-still-asked | A coordinator's card shows four sent messages | Its start check is composed | A question about the last one may be asked |
| TBD-trimmed-summary | A coordinator's card was trimmed and dropped its newest sent message | A check is composed | The dropped message is neither asked about nor expected as an answer |
| TBD-nothing-fair | A renewed session's card holds nothing that can be asked fairly | Its start check runs | The result is not measured with its reason, the session returns to work as not verified, and no failure or safeguard is raised |
| TBD-unjudged-answer | A session answered a fair question and the answer cannot be judged | The round is graded | The result is not measured and does not count as passed |
| TBD-fair-failure-stands | A session answered a fair question wrongly | The next round has nothing fair to ask | The renewal fails, as it does today |
| TBD-no-shown-record | A card read has no record of the sections it showed | A check is composed from it | The result is not measured |
| TBD-later-verified | A session is running and not verified | A later fair live check passes | The session is verified |
| TBD-unasked-not-counted | A kind of question that nothing composes yet is named for the session | Its check is graded | That kind counts neither as passed nor as failed |
| TBD-overlord-chat-only | A live start of an Overlord is not verified | Its authority is read, also after renewal is turned off or a new generation starts | It has Chat only, with no safeguard to clear, until a fair live check passes. An Overlord that was only rehearsed, without a failure, keeps the operator's level while renewal is off |
| TBD-not-verified-words | A renewal ended and its session is not verified | The operator opens the renewal result | It reads Renewed, not verified, with the reason, and neither Renewed nor Not restored |
| TBD-rehearsal-not-live | A session was started and checked during a rehearsal | Renewal is turned on for it | It is not verified until a live check passes |
| TBD-unknown-proof | A stored proof does not say how it was made | Renewal is live for that session | The session is not verified |
| TBD-stopped-before-restart | A session that was never verified is being renewed | The renewal stops before the restart | The session is as it was, and no failure is recorded |
| TBD-busy-restart-waits | A session is in the middle of a reply | Its restart is due | The restart happens after the reply ends, and no failure is recorded |
| TBD-busy-limit | A session stays busy for 10 minutes after its restart was first refused | The limit passes | The renewal stops with the reason busy, the session is unchanged and its held messages are delivered |
| TBD-first-prompt-idle | A session has just been restarted and is still replying | Its first prompt is due | The prompt is sent after that reply ends |
| TBD-nothing-lost | A session has held messages, an open run, notes and an earlier conversation | It is renewed, or its renewal stops | All of them are still there, and the held messages are delivered once |
| TBD-one-session-only | Renewal is on for one named session | That session and another both need renewal | Only the named session is renewed live |
| TBD-named-stays-named | Renewal is on for one named session | That session is renewed | The setting still names it |
| TBD-recreated-session | The named session is gone and another was created with the same name | The new session needs renewal | It is not renewed live until the operator names it |
| TBD-unreadable-scope | The named session's stored setting cannot be read or understood | Any session needs renewal | No session is renewed live |
| TBD-older-build | Renewal is on for one named session | A build that does not know the setting reads the switch | It reads renewal as off for every session |
| TBD-turn-off | Renewal is on for one named session, whose renewal is running | The operator turns it off | If its restart happened, or its answer is not known, that renewal finishes. If not, no restart is made, the renewal stops and the session is unchanged. No new live renewal starts |
| TBD-off-ends-busy-wait | The named session's restart was refused as busy and is waiting | Renewal is turned off | No further restart is made, the renewal stops, the session is unchanged and its held messages are delivered |
| TBD-everyone-refused | The named session has no verified live renewal on record, though another session may | The operator asks for every session | The request is refused with the reason, and the setting is unchanged |
| TBD-everyone-accepted | Renewal is on for one named session, that session has a verified live renewal on record, and the switch's other checks pass | The operator asks for every session, with a fresh confirmation that says every session | It is accepted, and renewal is on for every session |
| TBD-scope-shown | Renewal is on for one named session | The operator opens Settings | It says that renewal is on for one session and names it |
| TBD-old-off-stays-off | Renewal is on for one named session | An older build turns it off, and this build starts again | Renewal is off for every session and no session is named |
| TBD-old-live-states-no-reach | An older build stored Live after a rollback, with or without a verified live renewal on record | This build starts | No session is renewed live, and Settings says that the reach was not stated and that renewal is off until the operator chooses |
| TBD-old-live-over-everyone | Renewal was on for every session, and an older build then turned it off and to Live again, or wrote Live over it | This build starts | No session is renewed live, and Settings says that the reach was not stated and that renewal is off until the operator chooses |
| TBD-old-live-running | An older build stored Live after a rollback, and a renewal is running | This build starts, and the operator then chooses | If its restart happened, or its answer is not known, that renewal finishes. If not, no restart is made, the renewal stops, the session is unchanged and its held messages are delivered. An owed live check stays owed, and the choice starts nothing again |
| TBD-old-live-keeps-level | The switch holds a Live that states no reach | An Overlord's authority is read | One that was only rehearsed has Chat only. One whose current start passed a live check keeps the level it had, as far as the other safeguards allow |
| TBD-everyone-survives-restart | Every session was confirmed in this build, and nothing else wrote the switch | The server restarts | Renewal is still on for every session |
| TBD-restart-pauses | Renewal is on for one named session | The server restarts, whether or not a record says what ran in between | No new live renewal starts for any session, and Settings names the session and asks for a new confirmation |
| TBD-paused-keeps-chat | Renewal is on for one named session, an Overlord that was only rehearsed | The server restarts and renewal is paused | The Overlord still has Chat only |
| TBD-paused-keeps-level | Renewal is on for one named session, an Overlord whose current start passed a live check | The server restarts and renewal is paused | The Overlord keeps the level it had, as far as the other safeguards allow |
| TBD-restart-keeps-work | The named session was already restarted by its renewal, and a live check is owed | The server restarts | That renewal finishes on the live record, and the live check stays owed |
| TBD-restart-before-call | The named session's restart was not made yet, or was refused as busy and is waiting | The server restarts | No restart is made, the renewal stops, the session is unchanged and its held messages are delivered |
| TBD-confirm-again | Renewal is paused after a server restart, a press of Renew now from before it was never acted on, and a live check is owed | The operator confirms the session again | Renewal is on for that session only, the old press is not acted on, and the live check stays owed |
| TBD-old-confirmation | A confirmation was opened before the server restarted or the named session changed | The operator confirms it | It is refused and the setting is unchanged |
| TBD-confirmation-other-choice | A confirmation was opened for one session | It is sent for another session, or, once the named session has a verified live renewal on record, for every session | It is refused and the setting is unchanged |
| TBD-confirmation-named-again | A confirmation was opened for one session, and the operator then named another session and the first one again, whether or not within one clock tick | The first confirmation is sent | It is refused and the setting is unchanged |
| TBD-off-keeps-read | The named session was already restarted by its renewal, its read of the card is stored but not yet acted on, and a live check is owed | Renewal is turned off | That renewal goes on to its checks, no first prompt or reminder is typed, the live check stays owed and the session is not restarted again |
| TBD-prompt-after-off | The named session was already restarted by its renewal, has not read its card, and its first prompt still waits | Renewal is turned off | The first prompt is still typed once, that renewal finishes, and no new live renewal starts |
| TBD-late-press | A press of Renew now was sent, and the operator confirmed the same session again before it arrived | The press arrives for the first time | It is not accepted, nothing is recorded as requested and no renewal starts |
| TBD-accepted-press-known | A press of Renew now was accepted, and the operator then confirmed the same session again | The same press is sent or asked about again | The answer is that press's own outcome, and no second request is made |
| TBD-lost-reply | A press of Renew now was accepted, and its reply never reached the screen | The screen asks again about that press | It gets that press's own outcome, and no second request is made |
| TBD-switch-ends-waiting | A press of Renew now for a session was accepted and not yet acted on | The operator changes renewal from that one session to every session, or from every session back to that one | That press ends without a restart, its answer says that the setting changed, and a new press is needed |
| TBD-press-old-conversation | A screen shows one conversation of the named session, and that conversation has since been replaced | The operator presses Renew now on that screen | The press is not accepted, nothing is recorded as requested and the new conversation is not restarted |
| TBD-scope-change-told | Renewal is on for one named session | The operator names another session | A fresh confirmation is asked for. Once it is given, one notice names the new session, and only that session can be renewed live |
| TBD-rename-keeps-restarted | The named session was already restarted by its renewal | The operator names another session | That renewal finishes, its restart is not repeated, and only the new session gets new live renewals |
| TBD-old-screen-scope | Renewal is on for one named session | An older screen shows the switch | It does not show Off as chosen, and choosing Off there turns renewal off |
| TBD-old-screen-live | No session is named, or the named session has no verified live renewal on record | An older screen asks for Live, which cannot say its reach | It is refused and the setting is unchanged |
| TBD-old-screen-after-verified | Renewal is on for one named session or paused after a server restart, and that session has a verified live renewal on record | An older screen asks for Live, which cannot say its reach | It is refused and the setting is unchanged |
| TBD-quiz-cannot-widen | Renewal is off, or on for one named session | The replay quiz's own way of turning switches on is used for renewal | It is refused and the setting is unchanged |
| TBD-quiz-no-baseline | Renewal is on for one named session | A replay quiz is recorded | It does not count as a baseline |
| TBD-start-consent-cannot-widen | A start consent ticks renewal, and renewal is on for one named session | The start pass runs | The setting and the named session are unchanged |
| TBD-neighbours-unchanged | Renewal is on for one named session | Another session is due for its daily restart or for compaction | It is restarted or compacted as before |

## Where things stand

### Agreed

- Ask only about what the session was shown, and never count an unmeasured check as passed. Vision revision 39, approved by the operator on 2026-12-26.
- A round with no fair question is recorded as not measured. This replaces the earlier rule that counted it as passed. Operator, 2026-12-26.
- The first live step reaches one named session only. Operator, 2026-12-26.
- An Overlord that is not verified keeps Chat only until a fair live check passes, and then has only the level already chosen, under every other limit. Turning renewal off, restarting or changing its reach does not restore authority. Operator, 2026-12-26. Section 2 says which Overlords this covers. It does not settle the pause after a server restart, which is below.
- Safeguards, account holds and past failures stay until the operator clears them. Operator, 2026-12-26.
- A check that passes while renewal is off is not a live check, so it does not end the debt. Operator, 2026-12-27.
- An Overlord whose record is older than this rule owes a live check, unless the renewal switch was never changed on that installation. Operator, 2026-12-27.
- The owed check belongs to the Overlord and follows it to another session. Operator, 2026-12-27.

### Waiting on you

- **Does a pause after a server restart count as live for the Overlord's authority?** Proposed: yes, and the same for a Live that an older build stored without its reach. In both cases no new live renewal starts, and the Overlord has Chat only unless its current start has passed a live check. You have been asked about the pause and have not decided. Until you do, this rule in sections 2 and 4, and the scenarios TBD-paused-keeps-chat, TBD-paused-keeps-level and TBD-old-live-keeps-level, are a proposal. A yes also changes the live requirement RNCK-3 and its scenario OVD-S224, which give a rehearsed Overlord its level while renewal is off.
- **Does every server start pause renewal for one session until you confirm it again?** Proposed: yes, because stored rows cannot show that no older build ran in between. Until you decide, this pause in section 4 and the scenarios TBD-restart-pauses, TBD-restart-before-call, TBD-restart-keeps-work, TBD-confirm-again and the server-restart half of TBD-old-confirmation are a proposal. A yes also changes the live requirement RNCK-6, which lets a restart that was refused as busy go on waiting across a server restart.

Three smaller limits in this design are the author's and can be changed in review: the 10-minute limit for a busy session, refusing renewal for every session until the named session has a verified live renewal, and one fair question answered rightly being enough to verify.

### Later

- The operator's live step on the named session, after release and rollout, with its evidence recorded on issue #5670.
- Showing sent messages on the Overlord's card, so that more can be asked fairly.
