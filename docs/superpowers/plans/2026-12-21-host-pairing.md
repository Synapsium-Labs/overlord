# Deliver host pairing

**Plan** · 2026-12-21 · Spec: [host pairing](../specs/2026-12-21-host-pairing-design.md) · [Issue #5568](https://github.com/Synapsium-Labs/overlord/issues/5568)

**Goal:** One installer-owned pairing step on the server box, with a read-only status check and a read-only SSH preflight.

## Slices

Each slice is delivered by its own tests PR, then its implementation PR, from `main`. The read-only slice lands first, so the step can use its status.

```horkos-slices
slice: pair-status
  scenarios: TBD-pair-preflight, TBD-pair-status, TBD-pair-agent-down
slice: pair-step
  scenarios: TBD-pair-first, TBD-pair-keep, TBD-pair-secret, TBD-pair-resume, TBD-pair-resume-none, TBD-pair-cleanup, TBD-pair-unknown-side, TBD-pair-unreadable-side, TBD-pair-handoff, TBD-pair-fleet-install, TBD-pair-unpaired-agent
```

## Delivery

1. After Vision revision 21, merge this spec and plan. Keep the branch.
2. **pair-status.** Land strict expected-failure tests for the preflight and the five status words, with fixture homes for both boxes and a recorded SSH transport, then the read-only check and preflight in `ccd/ccrc`. Prove that neither writes anything.
3. **pair-step.** Land the tests, then the step, in the spec's order:
   - verify the destination and host key;
   - generate the token privately into a 0600 file;
   - write the pending record with that token's digest, before either commit;
   - move the token over the server box's SSH connection as a file and commit the fleet side, then the server side, each with a no-clobber rename;
   - re-check the status and remove the record.

   Every test checks every output, log, argument list, child environment and standard input it records for the token, and fails if the token appears.
4. **The interruption points.** Interrupt the step at each point and prove what a re-run does:
   - after the token file and before the record: it starts again;
   - after the record and before either commit: it commits both sides with the recorded token;
   - after one commit: it commits only the missing side;
   - after both commits: it only removes the record.

   Break each part of the proof in turn: a readable unknown side gives `mismatch` with no write, and an unreadable side or record gives `unmeasured` with no write.
5. **The first fleet install.** In the same slice, the `--role fleet` install stops asking for a token. The unpaired agent answers no fleet frame and refuses every connection until a pairing is committed.
6. Add the verbs to the operator-only guards and their census, and document the status words and exit codes in the manual.
7. Use fixture homes and a recorded transport only, never a live box or a real credential. Run preflight on every head before pushing, and let the hosted check, CI and the merge queue decide.
