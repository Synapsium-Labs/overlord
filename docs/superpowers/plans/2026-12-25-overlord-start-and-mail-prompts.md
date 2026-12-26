# The Overlord's start line and mail notice

[Specification](../specs/2026-12-25-overlord-start-and-mail-prompts-design.md) · [Issue #5345](https://github.com/Synapsium-Labs/overlord/issues/5345)

## Slices

```horkos-slices
slice: overlord-prompts
  scenarios: TBD-overlord-start, TBD-overlord-mail, TBD-overlord-parked, TBD-overlord-old-notice
```

## Delivery

Each step starts from the latest main, after the one before it has merged. Every PR stays a draft until its review, and every head passes the pinned kit's preflight.

1. **Specification.** Merge this specification and plan under Vision revision 38.
2. **Tests PR.** Four strict expected failures (`it.fails`), the slice's delta and its IDs. No other file.
3. **Rules PR.** `ccd/session-hook.sh` and `server/src/coord/envelope.ts` only. No marker, test or Promise edit.
4. **Implementation PR.** The switches in ordinary code, the markers, the existing expectations and the Promise sync.

## Step 2: the tests PR

- [ ] **TBD-overlord-start.** Compose the environment through ccd's own launch, then run the real hook with it. The test never sets the switch itself: it would otherwise pass after step 3. Cover the five start sources, another profile, a look-alike word and no word. The other sessions' texts are compared with literals.
- [ ] **TBD-overlord-mail.** Drive the mail lane itself, with a live and a pending Overlord, a coordinator and a worker. Compare with literals, never with a function that main does not have.
- [ ] **TBD-overlord-parked.** Put the literal notice in the Overlord's box and let the lane come to the same mail. It is sent once.
- [ ] **TBD-overlord-old-notice.** Park the general notice, then let the lane come to the same mail when the current notice is the Overlord's. Cover an update and a session that becomes the Overlord. Count the keys sent: none. Then change the box and see the current notice typed once. On main the two notices are the same text, so main sends the old line and the test fails there for that reason.
- [ ] An `it.fails` test hides which line failed. Prove in a scratch copy that each fails on main for the reason it names, and that the parts that hold today pass there.
- [ ] Try the whole route in a scratch clone first, IDs and `promise sync` included. The round trip reads the git index, so add the written files first. Scenario names stay within 120 characters.

## Step 3: the rules PR

- [ ] `session-hook.sh`: the two start texts, printed only when the switch is on and the profile's role word is exactly `overlord`.
- [ ] `envelope.ts`: the notice, and one optional argument to `mailNudgeOf` that is off by default. No comparison of who the Overlord is, and no move of the one that is there.
- [ ] Show that no session's text changes: the existing suites pass unedited, and step 2's four tests still fail.
- [ ] Run the hook with an older ccd's environment, which has no switch: today's text.

## Step 4: the implementation PR

- [ ] `ccd/ccd`, in `_profile_spawn_compose`: the switch beside `CCRC_LAUNCH_PROFILE`, with a plain on value.
- [ ] `server/src/watch.ts` and `server/src/operatorModel/operatorNudge.ts`: the argument, set from `designationFactOf(…) === 'live'`, in both calls together.
- [ ] Update the existing cases that pin the general notice for the Overlord, at most eight, and the one pattern that pins the shape of the send call. Name each in the PR body with its old and new text. Weaken none.
- [ ] Remove the four markers and nothing else in those tests. Sync the Promise.
- [ ] Mutants: each switch left out alone, the pending body treated as live, the role word matched by its start only, the switch honoured without the profile word, and an older notice accepted as the lane's own by its first words. Each turns a named test red.

**If it has to be undone:** revert step 4. The texts stay in place, unused.

## Not covered

- A live Overlord. All checks run on fixtures. No session is started, renewed or mailed.
