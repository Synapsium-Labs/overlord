# Deliver host pairing

**Plan** · 2026-12-21 · Spec: [host pairing](../specs/2026-12-21-host-pairing-design.md) · [Issue #5568](https://github.com/Synapsium-Labs/overlord/issues/5568)

**Goal:** One installer-owned pairing step on the server box, with a read-only status check and a read-only SSH preflight.

## Slices

Each slice is delivered by its own tests PR, then its implementation PR, from `main`. The read-only slice lands first, so the step can use its status.

```horkos-slices
slice: pair-status
  scenarios: TBD-pair-preflight, TBD-pair-status, TBD-pair-agent-down, TBD-pair-status-half, TBD-pair-status-unreadable
slice: pair-step
  scenarios: TBD-pair-first, TBD-pair-keep, TBD-pair-secret, TBD-pair-resume, TBD-pair-resume-none, TBD-pair-cleanup, TBD-pair-unknown-side, TBD-pair-unreadable-side, TBD-pair-handoff, TBD-pair-fleet-install, TBD-pair-unpaired-agent
```

## Delivery

1. After Vision revision 21, merge this spec and plan. Keep the branch.
2. **pair-status.** Land strict expected-failure tests for the preflight and the five status words, with fixture homes for both boxes and a recorded SSH transport, then the read-only check and preflight in `ccd/ccrc`. Prove that neither writes anything. The tests pin the spec's section 3.1 exactly:
   - for every classified outcome, the plain form's whole stdout is the word and a newline, and stderr is empty;
   - `--json` prints exactly the JSON object, checked by equality, never by a partial match.

   The status test pins its details where they occur:
   - `keys` on a file mismatch, `route` on both `unreachable` routes, and `by: "agent"` with no `keys` on a refused token;
   - none on `paired`, on `not-paired` without an interrupted transaction, or on `unmeasured`.

   The address comparison of section 3.2 is pinned in the same test once D11 is ruled:
   - a fleet box's `CCRC_SERVER_URL` that differs from the server box's origin, and a `CCRC_AGENT_URL` that differs from the committed agent endpoint, are each a mismatch naming that key;
   - a missing origin or endpoint is `unmeasured`.

   Two cases sit beside the TBD-pair-status case in the status test, each a case of its own:
   - **TBD-pair-status-half:** one side committed with no proof, the server side only and the fleet side only, answers 11 with `keys`.
   - **TBD-pair-status-unreadable:** the server side, the fleet side and the pending record, each unreadable in turn, answer 13.

   The `interrupted` detail is not pinned in this slice: no pair-status test plants a pending record.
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

   The pair-step tests pin the status check's `interrupted` detail, by equality:
   - before the re-run, a proven record with neither side committed reads `{"status":"not-paired","interrupted":"record-only"}`;
   - a proven record with one side committed reads `{"status":"not-paired","interrupted":"one-side"}`;
   - with both sides committed and the record still standing, the status reads exactly `{"status":"paired"}` until the step removes the record.
5. **The first fleet install.** In the same slice, the `--role fleet` install stops asking for a token. The unpaired agent answers no fleet frame and refuses every connection until a pairing is committed.
6. Add the verbs to the operator-only guards and their census, and document the status words and exit codes in the manual.
7. Use fixture homes and a recorded transport only, never a live box or a real credential. Run preflight on every head before pushing, and let the hosted check, CI and the merge queue decide.
