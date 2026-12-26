# Fair renewal checks, and renewal for one session first

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670) · [Delivery plan](../plans/2026-12-26-renewal-checks.md) · Vision rule PD-EXPERIENCE-CONTROL, [Vision revision 39](https://github.com/Synapsium-Labs/overlord-vision/pull/53) · Related: [Renew now for the Overlord](2026-12-21-overlord-renew-control-design.md), [Explain a failed Overlord start](2026-12-21-overlord-launch-check-diagnosis-design.md)

## In short

A renewal restarts a session with a fresh conversation, hands it a summary called its card, and asks it questions to check that it carried on correctly. Today the check can ask about something the card never showed, so a healthy session fails. After this change a session is asked only about what its own card showed. When there is nothing fair to ask, the result is **not measured**: never a pass, and never a failure. A result from a rehearsal never counts once renewal is live, and a restart that arrives during a reply waits for the reply to end. The operator can turn live renewal on for one named session while every other session stays as it is. This work turns nothing on and clears nothing.

## 1. Evidence

These facts were established on 2026-12-26 against `main` at `dd58bca738`. The last column says how, because reading code is weaker than running it.

| Fact | How it was established |
|---|---|
| Two live renewals of one Overlord failed. In both, the failed question asked which message was sent last, and it was asked twice. | Measured: the recorded check rounds |
| An Overlord's card never lists sent messages. | Code: `BODY_FACTS` in `server/src/continuity/card.ts` |
| With three or four sent messages the question is composed in 48 of 48 seeded rounds, though the card has no such section. With two it is composed in 0 of 48. | Measured: a disposable fixture |
| A coordinator's card lists its sent messages, so for a coordinator the same question is fair while that section is kept. | Measured: the same fixture, as a control |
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
| Which rows a question may use | Rows from that read's own facts, where the role's card draws that fact and the row's section was kept | One owner, `BODY_FACTS`, already says what each role's card draws. A second list would drift from it. |
| "Last" and "next" questions | The expected answer is worked out over the shown rows only | Otherwise the right answer could be a row the session never saw. |
| When unfair questions are removed | While the round is composed, never after an answer | A question that is asked and then ignored still wastes the session's turn and its time limit. |
| A read with no record of its sections | Not measured | It cannot be reconstructed safely, because the budget or the rules may have changed since. |
| No fair question at all | Not measured, at once | The card that was shown will not change, so waiting cannot help. |
| Facts that could not be read | Try again until the time limit, then not measured | They may become readable. |
| An answer that cannot be judged | Not measured | Vision revision 39. |
| No answer, or a card that was never read | Failed, as today | The session was asked fairly and did not respond. That is evidence about the session. |
| A wrong answer, then a round with nothing fair to ask | Failed | A round that measured nothing cannot erase a fair failure. |

**What "not verified" does.** After an unmeasured start check the session goes back to work: its held messages are delivered and its work resumes. It is recorded as running and *not verified*, with a fixed reason. It raises no failure item and no safeguard, and it settles no earlier one. Later fair checks may still verify it, on the same bounded schedule that failed renewals already have. An unmeasured check after a compaction or on the spot is recorded and changes nothing else.

**An Overlord that is not verified keeps Chat only.** This applies while renewal is live for that Overlord. It is a condition, not a safeguard: it lifts by itself when a fair check passes. Giving full authority would treat an unmeasured check as a pass. The cost is that an Overlord with few notes may stay at Chat until it has enough for a fair question. Coordinators have no such levels and carry on.

The console says "Not verified" and gives the reason in plain words. It never shows an unmeasured check as passed.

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
| Storage | The switch keeps the stored value `shadow`, and a new field beside it names the one session | An older build does not know the field. After a rollback it reads `shadow` and stays off. Storing `live` with a scope would turn renewal on for everyone. |
| What the name binds to | The session's id and its registry incarnation | A session created later under the same name is a different session, and must be named again. A renewal of the same session keeps the binding. |
| A field that cannot be read or is not understood | Off for every session | An unknown value must never widen the reach. |
| Who reads it | One function answers "is renewal live for this session?" and "is it live for every session?" Every present reader goes through it. A reader with no session at hand asks the second. | A reader left on the old switch would disagree with the rest. |
| Every other session | Stays in rehearsal, unchanged | This is the point of the step. |
| Who sets it | The operator only, through the existing switch and its checks | No new door. |
| How it is shown | Settings says Off, On for one session with its name, or On for every session | The operator can see the reach at a glance. |
| How it is reversed | One act sets it to Off. No new live renewal starts. One that is already running finishes on the live record. | Stopping halfway could strand the session. |
| On for every session | Refused until the named session has a verified live renewal on record | "One session first" would otherwise be only a request. |

The start switch and the launch profile switch are separate and do not change.

**Out of scope:** turning renewal on, renewing or restarting any live session, clearing any safeguard, account hold or past failure, showing sent messages on the Overlord's card, and issues #4736, #4739, #4796 and #4910.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: renewal-checks

capability: renewal-checks
title: Fair renewal checks
id prefix: RNCK
workspaces: pwa, server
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
| TBD-overlord-chat-only | Renewal is live for an Overlord that is not verified | Its authority is read | It has Chat only, with no safeguard to clear, until a fair check passes |
| TBD-not-verified-words | A session is not verified | The operator opens its renewal result | The console says it is not verified and why, and does not say that it passed |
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
| TBD-turn-off | Renewal is on for one named session, whose renewal is running | The operator turns it off | The running renewal finishes, and no new live renewal starts |
| TBD-everyone-refused | No named session has a verified live renewal on record | The operator asks for every session | The request is refused with the reason, and the setting is unchanged |
| TBD-scope-shown | Renewal is on for one named session | The operator opens Settings | It says that renewal is on for one session and names it |

## Where things stand

### Agreed

- Ask only about what the session was shown, and never count an unmeasured check as passed. Vision revision 39, approved by the operator on 2026-12-26.
- A round with no fair question is recorded as not measured. This replaces the earlier rule that counted it as passed. Operator, 2026-12-26.
- The first live step reaches one named session only. Operator, 2026-12-26.
- Safeguards, account holds and past failures stay until the operator clears them. Operator, 2026-12-26.

### Waiting on you

- **What may an Overlord do while it is not verified?** Recommended, and written above: Chat only, lifting by itself when a fair check passes. The alternative is its full authority, which acts as if the unmeasured check had passed.

Two choices above are the author's and can be changed in review: the 10-minute limit for a busy session, and refusing renewal for every session until one live renewal is verified.

### Later

- The operator's live step on the named session, after release and rollout, with its evidence recorded on issue #5670.
- Showing sent messages on the Overlord's card, so that more can be asked fairly.
