# The Overlord's start line and mail notice

[Issue #5345](https://github.com/Synapsium-Labs/overlord/issues/5345) · [Vision revision 38](https://github.com/Synapsium-Labs/overlord-vision/pull/43) · [Delivery plan](../plans/2026-12-25-overlord-start-and-mail-prompts.md)

## In short

When a session starts, the console prints it a first instruction. When mail arrives, the console types it a short notice. Both were written for coordinators, and the Overlord gets them too. The start line tells it to load a skill that its launch leaves out. The mail notice names commands it cannot run, because it has no shell.

The Overlord gets a start line and a mail notice of its own. They name only its skill, its card and its inbox. Every other session's text stays the same, byte for byte.

This makes a start clearer. It does not show that the Overlord works live, and it changes no launch policy, permission, account, hold or renewal.

## 1. What the Overlord reads today

| Text | What it names | Why the Overlord cannot follow it |
|---|---|---|
| Start line, printed by the session hook | the `ccrc-coordinator` skill, a programme's ledger, children | its launch profile leaves that skill out, and it runs no programme |
| Mail notice, typed by the mail lane | the client's `mail list`, `mail fetch` and `mail ack` commands | it has no shell and no mail command |

## 2. Design

### 2.1 The new texts

| When | Text |
|---|---|
| A fresh start, or a start after a clear | `` ccrc-role: You are the Overlord. Load the `ccrc-overlord` skill now, before anything else, and act as it says: read your card, then take your work from your inbox door, in its order. `` |
| A resume, a fork or a compaction | `` ccrc-role: You are still the Overlord. If the `ccrc-overlord` skill is not loaded in this context, load it now. `` |
| New mail | `ccrc-mail: you have new mail. You have no mail verb: take your work from your inbox door, in its order.` |

### 2.2 Who gets them

```mermaid
flowchart TD
  S[A session starts] --> P{Is its launch profile the Overlord's?}
  P -->|yes| O[The Overlord's start line]
  P -->|no, or not known| C[The line it gets today]
  M[Mail is due for a session] --> R{Can the designation be read?}
  R -->|no| H[Nothing is typed, as today]
  R -->|yes| L{Is it the live Overlord?}
  L -->|yes| N[The Overlord's mail notice]
  L -->|no| G[The general notice, as today]
```

*Figure 1. Who gets which text. Each question is already asked today, by code that owns it. The change adds no second place that decides who the Overlord is.*

- **The start line** reads the launch profile's role word, which ccd passes to every session it starts from a profile. The word must be exactly `overlord`.
- **The mail notice** reads the designation through `designationFactOf`, the reading the server's other lanes use. Only the live body gets the new text.
- **Mail with a line of its own keeps it:** an operator message, a spot probe, an inbox wake, a provider retry, a timer or a programme pair. A coordinator's report to the Overlord is still held and never typed.
- **The start line still gives way** where it does today: when the server supplies the session's opening text, for a child, for a held session, and when the line is switched off.

### 2.3 The parked notice

Before it types a notice, the mail lane checks whether an earlier one still stands unsent in the session's box, and compares the text. Both places must use the same text. If only one changed, the Overlord's own parked notice would look like someone's draft, and its mail would wait.

**When the text changes under a parked notice.** An update, or a session becoming or ceasing to be the Overlord, can leave an older notice standing in the box while the current one reads differently. The lane then treats the old line as an unknown draft. For that mail it presses no Enter, clears nothing and types nothing, and it looks again every ten minutes. When the text did not change, the standing notice is still sent once, as today.

- **How to recognise it.** The mail reads as parked, because "the nudge is sitting unsubmitted in the recipient's input box". Its sender is told so by mail, or the operator by a push when no session sent it. The box still shows the older `ccrc-mail:` line.
- **How to recover.** The operator sends or clears the old line in the box. At its next look the lane finds the box changed and types the current notice once.
- **If nobody acts.** The mail is rejected after 24 hours parked and its sender is told, as for any parked mail.

### 2.4 Decisions

| Decision | Choice | Why |
|---|---|---|
| The role cannot be confirmed at a start | The coordinator's text, as today | The confirmed plan says so. A session that is not the Overlord must never be told that it is. |
| The start line and the notice read the role in different places | Kept, and tested as a pair | A pending, failed or retired Overlord reads its own start line, but gets the general notice. The change is limited to the designated Overlord. |
| Where the switch for the notice stands | In the mail lane, not beside the text | The lane already holds the designation it read for this pass. |
| Where the switch for the start line stands | ccd sets one more variable beside the launch profile's | It says only "on" and never carries the role, so the profile stays the one source. A field in the profile would change its digest. |
| A running Overlord | It keeps today's start text until its next start | No session is restarted for a line of text. |

### 2.5 Known limits

- The Overlord cannot acknowledge a mail that types this notice, so the notice is typed again until the lane's own limit, as today.
- An Overlord started without a profile word reads the coordinator's text, as today.
- The hold in 2.3 belongs to the mail that is parked. A different mail for the same session treats the old line as any unsent draft, as today: it sets the line aside, sends the current notice, and puts the line back. It never sends the old line.

Out of scope:
- the Overlord's skill, inbox, card and launch profile;
- how mail is chosen, held, retried or acknowledged;
- the text of every other session.

## 3. What the operator sees

Nothing changes on a screen. An Overlord that starts, or that gets mail, no longer begins by trying steps that cannot work. After an update or a change of role, a mail can show as parked until the operator sends or clears an older notice (2.3).

## 4. Delivery order and the rules files

Both texts live in files on the repository's rules list: `ccd/session-hook.sh` and `server/src/coord/envelope.ts`. A pull request that changes a rules file may hold nothing else. So the new texts land first without being used, and ordinary code switches them on together with the tests. [Timing checks run alone](2026-12-23-ci-timing-isolation-design.md) uses the same order.

| PR | Contents | Class |
|---|---|---|
| 1 | This specification and its plan | specification |
| 2 | The scenario tests as strict expected failures | tests |
| 3 | The three texts and the two unused switches, in the two rules files. No session's text changes. | rules only |
| 4 | The switches turned on in ordinary code, the markers removed, the existing expectations updated, and the Promise sync | implementation |

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: overlord-instructions

capability: overlord-instructions
title: The Overlord is told only what it can do
id prefix: OVIN
workspaces: server
purpose: Give the Overlord a start line and a mail notice that name only the skills and tools its launch provides.
out of scope:
 - The Overlord's skill, inbox, card and launch profile, the mail lane's choices, and every other session's text.
manual: none - No screen or operator act changes.
```

This adds one requirement. No existing requirement covers these texts, so none is modified or retired.

## Acceptance examples

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-overlord-start | A session that ccd starts with the Overlord's launch profile, and sessions with another profile, a look-alike word or none | Each starts, resumes, forks or compacts | The Overlord's line names its own skill and never the coordinator's. Every other session reads the text it reads today. |
| TBD-overlord-mail | A live Overlord, a pending one, a coordinator and a worker, each with plain mail due | The mail lane types its notices | The live Overlord's notice names its inbox and no command. Every other session gets the general notice. |
| TBD-overlord-parked | The Overlord's own notice stands unsent in its box | The mail lane comes to the same mail again | The lane knows the notice as its own and does not hold the mail as someone's draft |
| TBD-overlord-old-notice | An older general notice stands unsent in the box, and the session's current notice is the Overlord's, after an update or a change of role | The mail lane comes to the same mail again | The old line stays as it is, with no Enter, no clearing and no typing, and the mail stays held until the box changes |

## Where things stand

### Agreed

- The wording's rule, confirmed as Vision revision 38.
- The general text whenever the role cannot be confirmed.
- No change to launch policy, permissions, accounts, holds or renewal.

### Waiting on you

- Review and merge of this specification.

### Later

- The findings of two earlier reviews that share the draft #5353 do not depend on these texts. They get a pull request of their own.
