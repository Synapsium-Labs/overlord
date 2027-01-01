# Deliver the current Overlord handover

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670) · [Specification](../specs/2027-01-01-current-handover-design.md)

## Delivery with Fleet

Fleet owns the tests and implementation under [#6051](https://github.com/Synapsium-Labs/overlord/issues/6051). Use the input safeguards from [#6019](https://github.com/Synapsium-Labs/overlord/pull/6019) after they merge. Keep live recovery on hold until this change reaches the running services and Fleet verifies the installed versions. Leave the ordinary inbox closed throughout.

## Slices

```horkos-slices
slice: current-handover
  scenarios: TBD-handover-receive, TBD-handover-current, TBD-handover-resume
```

## Reproduce before changing the delivery path

Exercise the receive scenario from a real checkpoint transition in `renewalTargetWorld.ts`. Use the quiet Overlord readings from `continuity-renewal-acts.test.ts`, a pending install and 30-second passes through the minimum age. Let the lane plan the request. Interrupt the first registry lookup before the mail is queued. Compare a missing row, an unreadable row, a process stop before the act and a 2.2-second lookup with a working scheduler and a 50-millisecond control. The fixture normally disables timers. Confirm that the slow case actually reaches the two-second timeout. Restore the same conversation before the next pass, with and without reopening the store. Never replay the planned act by hand.

Require one safe delivery of the original reference from a fresh lookup while the checkpoint is open. Assert zero additional sends from a late result. Hold the registry unavailable through expiry in a separate walk and verify that the deadline stays fixed, no prompt follows and the missing note is recorded. Change the conversation before retry and check that neither conversation receives the stale instruction. Repeat after an uncertain send to confirm that missing acknowledgement alone cannot cause a second insertion. Coordinate with the #6019 owner so these controls extend the merged sender safeguards.

Start with the scripted terminal in `mail-send-keeps-both-texts.test.ts`, the designated session in `overlord-inbox-routes.test.ts` and an isolated coordination store. At the checkpoint, the generic reminder currently directs the recipient to an inbox that returns 409. Keep that refusal as a control. An unacknowledged reminder can block a second enqueue even after the first attempt ends. Repeat after acknowledgement, with a peer sending the same subject and with a changed session or designation. Include a pending draft and a late edit during each send attempt.

Use the handover route from `continuity-handover-resume.test.ts`. Adapt the two walks in `continuity-renewal-acts.test.ts` wave 357 F. Force a temporary refusal, let the hold expire and re-enter on the same generation. Submit the old note first during the second checkpoint, both as a delayed first delivery and as a retry. Today it can be accepted and sealed in place of the second note. Repeat in reverse order, while active, with a reused wall time and after reopening the store. Run a cycle before the second submission with the same clock reading and the first note still stored. The old note must not advance the checkpoint. Verify the saved and sealed note independently.

### Check the timer controls

The scripted terminal also replaces global `setTimeout` with `setImmediate`. Use an independent scheduler for both the registry and its read deadline, such as a controlled clock or timers imported directly from `node:timers`. Reject a run if the fast control times out or the slow control never times out.

On a34301e51 each of the four interruptions above lost the request both with and without reopening the store. All eight reached the simulated host six passes after checkpoint entry with zero handover rows in mail. The two uninterrupted and two fast controls each queued exactly one request. No fixture supplied a note. These counts establish enqueue behaviour only.

### Check the request after it is queued

For the receive scenario, use the same coordination store in the quiet Overlord walk and the scripted watcher from `mail-send-keeps-both-texts.test.ts`. Align the clocks, session and conversation. Use the queued row from the real checkpoint transition. Check the request as the input queue takes its turn, before Enter and before a second Enter when the first was ignored.

At each point compare an unchanged request with a changed conversation, a new designation term, renewal switched off, off then on, and arrival at or beyond the original deadline. On a34301e51 all twelve term, switch and deadline cases submitted the reminder and recorded delivery. The three conversation changes stopped submission. The three unchanged requests succeeded. The fixture retained all eighteen drafts.

Run all eighteen acceptance cases with an empty input. Assert that each intended interruption point was reached. Require exactly one submission for each unchanged request, no stale submission and no delivery credit for a stopped instruction. Check the persisted result after reopening the store. Distinguish a line that is known to be unsent from an Enter with an uncertain outcome. A later request must still be deliverable. Repeat after a change between the initial lookup and enqueue. Use the scope and consent history from #6025 for the off and on case, and keep Live off until the combined behaviour is verified.

Test drafts separately. On the new path, an existing draft must prevent insertion and remain intact. A late edit after insertion must prevent submission or retry and preserve the person's text. The earlier observations with a stashed draft describe the old sender only.

### Check delivery after the session returns to active

Hold the first delivery at each of the three interruption points by changing the registry conversation. Switch renewal off and advance the lane to active. Repeat with a pass into clearing before switching off. Record a fresh startup for the replacement and align the registry, hook, idle readings and empty terminal with it. On a34301e51 the watcher submitted the old reminder to the replacement in all six cases. Require zero keys for the old request even after reopening the store. Check that a new request and unrelated mail still work.

Separately, deliver once and leave the row unacknowledged. Switch off, advance to active and change the conversation. Sweep one millisecond before, at and one millisecond after the ten-minute replay threshold in independent runs. On a34301e51 the last two sweeps submitted the reminder again and advanced the same row's replay count. Repeat with the original conversation, with acknowledgement before the sweep and with a mismatched conversation while still checkpointed. Require one submission in total, no new delivery credit and no replay increment for the cancelled request. Preserve the original delivery record. Check that an ordinary unacknowledged notice still follows its own replay policy.

### Exercise the client and server together

Use the loopback recorder from `door-tools-argv.test.ts` and pass the exact body that `ccrc-api` sends for `note_handover` to the server fixture in `overlord-gate-doors.test.ts`. Keep the synthetic identities consistent across the two fixtures. Supply the fixture generation and matching hook report as in `overlord-inbox-routes.test.ts` and `continuity-witness.test.ts`. Assert both the reply and the number of stored notes. Repeat without a measured witness and confirm no write.

On a34301e51 the existing transport example containing just `text` reaches the recorder but fails with 400 at the server. The current note with `threads`, `cautions`, `tone` and optional `resume` returns 202 during the checkpoint. Merely adding `requestId` to that note also returns 202 and stores a row even for an unknown ID. The same requests outside the checkpoint return 409. An envelope containing only `requestId` and a nested `note` before attribution returns 400 on the old server. These are compatibility controls. Require a usable note from the actual instruction and tool definition on the upgraded pair, with explicit refusal on an incompatible pair. Do not resend in the old format after a refusal.

Start each acceptance control in a fresh checkpoint. Require `fresh: true` and compare the note returned by `handoverOf` with the submitted fields. Then submit a different note with a second matching hook report and the next counter in the same checkpoint. The old server returns 202 with `fresh: false` and retains the first note. On the upgraded pair, send the stale reference first, require refusal with no stored note, then verify that the current note is fresh, saved and sealed. Check the exact retry separately.

## Implementation after the tests merge

1. Persist a fresh request reference atomically with checkpoint entry. Keep the existing generation and designation checks. Verify an older database with a checkpoint already in progress or an unbound note. Preserve historical records and never assume a match. Exercise restart and a return to an older release in disposable storage before rollout.
2. Bind the genuine system request and its delivery to that reference. Recheck immediately before sending, including any retry. Preserve the existing input protections from the Fleet restart work. Route only this instruction to the designated Overlord. Keep generic mail and every other role unchanged.
3. Pass the received reference through the current note action. Check it again during storage, before leaving the wait, during sealing and on the card. Force a final write failure after an earlier successful seal for the same generation. Repeat with hard renewal. The replacement must not see the older note as current. Exercise missing, stale, repeated and changed notes, crossed sessions and terms, disarm, a deadline without a note and a restart after acceptance. Test the old client explicitly. It must never silently attach a note to a new request. Older servers ignore extra fields in the present body, so use a versioned submission that an older route will reject. Verify both mixed-version directions before rollout. Keep rollout paused if the older service can consume an outstanding request or obsolete note.
4. Run a disposable renewal through the real sender, client, route, store, checkpoint and replacement card. Verify the next work item independently of any mail receipt. Repeat with no note and with a hard renewal. Confirm no extra prompt or inbox access. Run the existing continuity, inbox, mail and client suites, type checks, pinned preflight and required CI. Coordinate files and scenario allocation with Fleet before the tests PR. Generate the Promise update on the implementation branch after tests merge.
