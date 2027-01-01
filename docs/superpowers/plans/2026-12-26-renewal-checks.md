# Fair renewal checks, and renewal for one session first

[Specification](../specs/2026-12-26-renewal-checks-design.md) · [Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670)

## Slices

```horkos-slices
slice: shown-questions
  scenarios: TBD-asks-only-shown, TBD-listed-still-asked, TBD-trimmed-summary, TBD-nothing-fair, TBD-unjudged-answer, TBD-fair-failure-stands, TBD-no-shown-record, TBD-later-verified, TBD-unasked-not-counted, TBD-overlord-chat-only, TBD-not-verified-words
slice: rehearsal-results
  scenarios: TBD-rehearsal-not-live, TBD-unknown-proof, TBD-stopped-before-restart
slice: restart-when-idle
  scenarios: TBD-busy-restart-waits, TBD-busy-limit, TBD-first-prompt-idle, TBD-nothing-lost
slice: one-session-live
  scenarios: TBD-one-session-only, TBD-named-stays-named, TBD-recreated-session, TBD-unreadable-scope, TBD-unreadable-keeps-level, TBD-older-build, TBD-turn-off, TBD-off-ends-busy-wait, TBD-everyone-refused, TBD-scope-shown, TBD-old-off-stays-off, TBD-old-live-states-no-reach, TBD-old-live-running, TBD-old-live-keeps-level, TBD-restart-pauses, TBD-paused-keeps-chat, TBD-paused-keeps-level, TBD-unseen-overlord, TBD-restart-keeps-work, TBD-restart-before-call, TBD-confirm-again, TBD-old-confirmation, TBD-confirmation-other-choice, TBD-confirmation-named-again, TBD-off-keeps-read, TBD-prompt-after-off, TBD-late-press, TBD-accepted-press-known, TBD-lost-reply, TBD-switch-ends-waiting, TBD-press-old-conversation, TBD-press-underway, TBD-scope-change-told, TBD-rename-keeps-restarted, TBD-old-screen-scope, TBD-old-screen-live, TBD-quiz-cannot-widen, TBD-quiz-no-baseline, TBD-start-consent-cannot-widen, TBD-neighbours-unchanged
```

## Delivery

The slice `shown-questions` also modifies the live requirement OREC-1 and its scenario OVD-S115, as the specification says. `one-session-live` also modifies RNCK-3 and OVD-S224 (a paused choice, a Live without its reach, and an unreadable choice or one that is not understood count as live for authority, and a start then owes a live check; an Overlord whose current conversation has no record yet, or an unreadable one, or a newer start no generation pass has found yet, has Chat only while renewal is live or counts as live for it) and RNCK-6 (the pause at every server start, and the hold while the choice cannot be read or is not understood, which can last longer than its 10-minute limit). Every other scenario is new.

Section 3.2.1 (C85), "Set these live too", of `docs/superpowers/specs/2026-11-09-overlord-design.md` disagrees with the rule that the start consent never writes the renewal switch. It is updated once `one-session-live` is built, not before.

Every step uses disposable fixtures. No step renews, restarts or clears a live session.

1. Merge this specification under Vision revision 39.
2. On fixtures, establish passing controls first, then reproduce each fault in the specification's evidence table, including the ones it lists as not yet verified. Measure the busy restarts of #4920 again on the current code. A fault that does not reproduce goes back to the specification before its tests are written.
3. `shown-questions`, tests PR: from the latest main, allocate the Promise IDs with the pinned kit, add the tests as strict expected failures, and prove that each fails without its marker.
4. `shown-questions`, implementation PR, after its tests merge: remove only this slice's markers, change the existing tests listed below for this slice, sync Promise and run the preflight.
5. `rehearsal-results`, `restart-when-idle` and `one-session-live` follow the same way, in that order, each with its own tests PR and implementation PR. One ID allocation runs at a time. `one-session-live` lands in several implementation PRs; until the last is merged, the switch refuses a session name. They land in this order:
   a. the stored choice, inert. From here on, neither the replay quiz nor the start consent writes the renewal switch while a name is stored;
   b. the readers, which accept both forms: a stored name reaches that session only, and only where named renewal is turned on in the build. It is off in every build before the last PR, so until then a stored name makes a session renewable in tests only. A bare Live still reaches everyone;
   c. the test setups that move from a bare Live to a named session, in tests-only PRs that keep titles, IDs, assertions and expected-failure markers;
   d. the enforcing PRs. A bare Live then reaches nobody, and the switch accepts a name only in the last of them. That last PR turns named renewal on for the switch and the readers together.

   Both halves of the restart's own conversation check, ccd's and the server's, are on `main` before that last PR. So a rollback from it to any earlier build of this slice leaves a stored name inert and cannot widen it; the reader PR and the last PR each carry a test of that. Neither `overlord-route-v1` nor `overlord-answer-v1`, alone or together, ships before the name-aware authority reading and writers are on `main` and in every build a rollback still supports. A rehearsal never delays a live renewal that is due.
6. Every PR needs the pinned preflight, the required checks, and a separate review of its exact head.
7. Release and rollout are the operator's. The operator then turns renewal on for the one named session, and the evidence goes on issue #5670 before any wider use.

## Existing tests that state the old behaviour

Each implementation PR changes only the tests of its own slice, and says in its body which old rule each one stated. No assertion is loosened for any other reason.

| Slice | Existing tests | Old rule |
|---|---|---|
| `shown-questions` | `continuity-probe-schedule.test.ts` | A round with nothing to ask counts as passed |
| `shown-questions` | `pwa/test/session-renew-control.test.ts` | A renewal reads only Renewed or Not restored |
| `rehearsal-results` | `coordinator-rebind-renewal.test.ts`, `continuity-generations-store.test.ts`, `continuity-generations-lane.test.ts` | Turning renewal on marks a rehearsed generation proven |
| `restart-when-idle` | `continuity-generations-lane.test.ts` and the simulations under `server/test/sim/` | A handover deadline restarts a session that is still replying |
| `one-session-live` | `lane-arm-route.test.ts`, `continuity-quiz-route.test.ts`, `pwa/test/shadow-lanes-section.test.tsx` | A request for Live that does not state its reach is taken, or gets a confirmation, and a stored Live means every session |
| `one-session-live` | `continuity-quiz-unattended.test.ts`, `lane-arm-parity.test.ts` | A coordinator can turn renewal on once the replay quiz has a baseline |
| `one-session-live` | `lane-arm-start-lane.test.ts`, `overlord-autostart-shadow.test.ts`, `overlord-autostart-from-below.test.ts`, `overlord-autostart-verdict.test.ts` and its cases in `overlordAutoStartCases.ts`, `pwa/test/overlord-consent-words.test.ts` | The Overlord's start consent turns renewal on |

Files without a folder are under `server/test/`. The list comes from reading the code, so each tests PR confirms it for its slice.

A census in `overlord-consent.test.ts` holds `CONSENT_LANES` (`shared/overlord-consent.ts`) equal to `W1A_ARM_ROWS` (`server/src/continuity/quiz.ts`). The implementation of `one-session-live` keeps it or adapts it, and its PR says which.

## Left for the tests PR of `one-session-live`

- What a press of Renew now carries, and what an older screen's press without a body gets. TBD-accepted-press-known nearly repeats TBD-lost-reply.
- At which moment the named session is judged for the quiz.
- Scenarios for an owed or a failed check during a pause, for other sessions staying unchanged in a pause or at a Live without a reach, and for the choices offered from there.
- Whether the reminder follows a first prompt typed after Off, and where a change that is "announced once" is announced.
- More tests state an old rule than the table above lists. For Off: `continuity-generation-machine.test.ts` with `sim/renewalDeciderSets.ts`, `continuity-renewal-feed.test.ts` with `sim/renewalActSets.ts`, and `continuity-owed-check.test.ts`. For a Live with no reach: every server test that stores one with a bare `setLaneArm`. For the start consent: `pwa/test/settings-overlord-consent.test.tsx` and `pwa/test/overlord-consent-confirm.test.tsx`.
- Rules with no scenario of their own: a waiting press stays waiting while the choice cannot be read; a renewal under way is held while the choice cannot be read or is not understood; a start owes a live check while the choice cannot be read, is not understood, is paused or is a Live without its reach; after Off, an open round of start checks closes unless that renewal's restart already happened; the pause itself begins no debt; a press that is not accepted is answered with its reason and stores nothing.
- Off through every other door that can set the switch: Settings Apply, a switch item and the settings export read the stored word, which stays `shadow` while a session is named. Each door ends the named session's live renewal, or says that it did not.
- The operator names another session while a restart is waiting. TBD-rename-keeps-restarted covers only one that already happened.
- What the gate of the every-session choice needs is settled in the specification, under "Later": a completed live renewal, not a passed check.
- A renewal under way while the choice cannot be read or is not understood is held, as the specification says. Today a call about to go out is recorded as refused, and the lane ends every renewal under way, before or after its restart, as switched off (`generationsPass` in `generationsLane.ts`, `renewalFeed` in `renewalFeed.ts`). An unknown stored word is a second change: today the lane takes it as not live (`generationsPass` reads the row itself) and `renewalSwitch` in `server/src/coord/store.ts` answers `off`, so the renewal ends as switched off. The tests PR adds the new behaviour as expected failures, and an implementation PR changes what `main` does. With a choice that cannot be read, a held call also moves the record at once, before any pass of the lane, through `heldCallFeeds` in `renewalPreCall.ts`; the hold covers that path too.
- A case for a renewal that is under way when the stored word is one this build does not know.
- Starting or rebinding an Overlord while one session is named or paused is refused, and one that is asleep or stopped can still be restarted.
- A restart call that is still unanswered at Off, at a server restart (the pause) or at a Live without its reach has no scenario. TBD-turn-off and TBD-old-live-running cover only what is already known.
- A session that is named and was only rehearsed, with no passed live check, gets its live renewal. No scenario says so.
- `continuity-owed-check.test.ts` also states the old rule for a choice that cannot be read: "no call goes out while the switch cannot be read, and the renewal goes back as after a refusal".
- The same file expects no owed live check when the stored word is one this build does not know: "begins when a session becomes the Overlord while renewal is live, and where the switch cannot be read". The specification now has a start owe one there too, so the tests PR adds that case as an expected failure, and an implementation PR changes the old expectation.
- A start that opens while the choice is paused, for the named Overlord, or at a Live without its reach, for any Overlord, owes a live check. Today a bare Live already begins one.
- What the answer says to a press of Renew now that was waiting when the server restarted. It never acts.
