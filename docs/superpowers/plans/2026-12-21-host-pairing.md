# Deliver host pairing

**Plan** · 2026-12-21 · Spec: [host pairing](../specs/2026-12-21-host-pairing-design.md) · [Issue #5568](https://github.com/Synapsium-Labs/overlord/issues/5568)

**Goal:** One installer-owned pairing step on the server box, with a read-only status check and a read-only SSH preflight.

## Slices

Each slice is delivered by its own tests PR, then its implementation PR, from `main`. The read-only slice lands first, so the step can use its status.

```horkos-slices
slice: pair-status
  scenarios: TBD-pair-preflight, TBD-pair-status, TBD-pair-agent-down
slice: pair-step
  scenarios: TBD-pair-first, TBD-pair-keep, TBD-pair-secret, TBD-pair-resume, TBD-pair-unknown-side, TBD-pair-handoff, TBD-pair-fleet-install
```

## Delivery

1. After Vision revision 21, merge this spec and plan. Keep the branch.
2. **pair-status.** Land strict expected-failure tests for the preflight and the five status words, with fixture homes for both boxes and a recorded SSH transport, then the read-only check and preflight in `ccd/ccrc`. Prove that neither writes anything.
3. **pair-step.** Land the tests, then the step: record the pending pairing, generate the token into a private 0600 file, move it over the server box's SSH connection as a file, commit each side with a no-clobber rename, and re-check the status. Every test reads every output, log, argument list, child environment and standard input it records for the token, and fails if it appears. Interrupt the step after each write and prove the resume; break each part of the proof in turn and prove `mismatch` with no write. The first `--role fleet` install stops asking for a token in the same slice.
4. Add the verbs to the operator-only guards and their census, and document the status words and exit codes in the manual.
5. Use fixture homes and a recorded transport only, never a live box or a real credential. Run preflight on every head before pushing, and let the hosted check, CI and the merge queue decide.
