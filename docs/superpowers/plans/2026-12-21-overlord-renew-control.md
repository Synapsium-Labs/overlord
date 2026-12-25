# Renew now for the Overlord

[Specification](../specs/2026-12-21-overlord-renew-control-design.md) · [Issue #5569](https://github.com/Synapsium-Labs/overlord/issues/5569)

## Slices

```horkos-slices
slice: renew-control
  scenarios: TBD-offer, TBD-once, TBD-wait, TBD-outcome
```

## Delivery

1. Merge this specification under Vision revision 18.
2. Establish passing controls first. The renew door accepts a session with a live generation of the `overlord` role and refuses `renew-pending` while a request waits. Today's coordinator offer and its fault gate are unchanged. Record whether the frame already carries the hold-off after a degraded renewal.
3. On refreshed main, allocate Promise IDs with the pinned kit. In a tests PR, add strict expected failures for the four scenarios: offer, once, wait and outcome. Prove they fail without the markers, verify no ID conflicts, and run preflight.
4. After the tests merge, change the offer to read the session's generation. Add the Requested, wait and outcome words. If step 2 found no hold-off on the frame, add it as an additive, optional server field beside `due`. Remove only the new expected-failure markers, sync Promise and run preflight.
5. Run the session menu, overview, generation-words, command and renew-door suites, plus TypeScript and a production build, all through the test slice. Check the card and the palette on phone and desktop, for a coordinator and for the Overlord.
6. Require the hosted checks and the merge queue. Verify the merged commit and its release. Then verify recovery on the live fleet only as an operator act: a press, the generation advancing, and the Overlord leaving chat-only.

## Deviations found

- **D-10035** — The fleet frame carries the hold-off, and the lane's mode. Plan step 2 found the frame did not carry the hold-off. `FleetSession.generation` gains two additive, optional fields, `holdOff: { until }` and `lane: 'live' | 'shadow'`, each read only by `sessionGenerationOf` (`shared/sessionGeneration.ts`); `FLEET_PROTO` is unchanged. `until` is a whole wall-clock ms, anchored to the generations lane's last observation (the sample the watcher takes after each pass), so it does not move between frames built from the same pass. It is sent only while the hold-off stands and the sample was taken by the process that stamped the observation. `lane` is the mode at that pass, up to a lane period old, so the renew door's answer, not a frame's `lane`, decides a press (review 6537 G1). Known limit (review 6537 M5): while the lane's passes keep failing, the last sample and its `lane` stay, and a standing hold-off's end can lie in the past. The details are in `docs/superpowers/programs/overlord/w410-renew-control.md`.
- **D-10036** — The newest ladder answer decides the Overlord's outcome. It is not latched at the first verifying read: Renewed is a standing condition of the row, so a later read in which a cause binds the rung reads Not restored, naming that cause. Review 6536 kept this reading (F6). Where a later cause binds the rung, the row says that normal operation is not restored now, and does not say the renewal failed to restore it.
- **D-10037** — `stoppedAt` has no server writer yet. A degraded renewal reads `Not restored · step not recorded` until a follow-up PR, after #5635, records the step on the server. Known limit (review 6536 F9): `GENERATION_STOP_STEPS` in `shared/sessionGeneration.ts` is tied to no server list, so a step word the server later writes outside it also reads `step not recorded`.
- **D-10038** — A request moves only on the frames its session screen draws. The request is kept per session and outlives the screen, but its watcher is the session screen's: a walk that starts and ends while another session is open is read from the next frame drawn. A request the server holds is read from the frame itself on every screen. Known limits (review 6537): a press mid-walk whose walk ends before the lane reads it ends with no outcome shown, and the server's due reads Requested again at the next pass (M4); a press the door recorded live, where the row is lowered before the lane reads it, keeps Requested until the generation moves or the page is reloaded, because the door's answer outranks a frame's `lane` (G1); the coordinator accepted it as a known limit with no new wire field in this PR. The fact that would close it is the sample's wall time on the frame, so the console could tell a pass after the press from one before it.
