# Deliver host pairing

**Plan** · 2026-12-21 · Spec: [host pairing](../specs/2026-12-21-host-pairing-design.md) · [Issue #5568](https://github.com/Synapsium-Labs/overlord/issues/5568)

**Goal:** One installer-owned pairing step on the server box, with a read-only status check and a read-only SSH preflight.

## Slices

Each slice is delivered by its own tests PR, then its implementation PR, from `main`. The read-only slice lands first, so the step can use its status.

```horkos-slices
slice: pair-status
  scenarios: TBD-pair-preflight, TBD-pair-status, TBD-pair-agent-down, TBD-pair-status-half, TBD-pair-status-unreadable, TBD-pair-status-evidence, TBD-pair-status-address, TBD-pair-transport-plain, TBD-pair-transport-redirect, TBD-pair-transport-unproven, TBD-pair-transport-loopback, TBD-pair-transport-kept
slice: pair-step
  scenarios: TBD-pair-first, TBD-pair-keep, TBD-pair-secret, TBD-pair-resume, TBD-pair-resume-none, TBD-pair-resume-elsewhere, TBD-pair-cleanup, TBD-pair-unknown-side, TBD-pair-unreadable-side, TBD-pair-handoff, TBD-pair-fleet-install, TBD-pair-unpaired-agent
```

## Delivery

1. After Vision revision 21, merge this spec and plan. Keep the branch.
2. **pair-status.** Land strict expected-failure tests for the preflight and the five status words, with fixture homes for both boxes and a recorded SSH transport, then the read-only check and preflight in `ccd/ccrc`. Prove that neither writes anything.

   The tests run `ccrc pair preflight` and `ccrc pair status` in the exact forms of the spec's section 3.3, and pin their exits and every exit-2 refusal listed there. They pin the output of section 3.1 by equality (the whole stdout, an empty stderr, the exact JSON object), and each detail of section 3.1 where it occurs and nowhere else. Each case below asserts what the spec's section 6 says of it, as a case of its own beside TBD-pair-status; the plan adds its fixture:
   - **TBD-pair-status-half:** the server side only, then the fleet side only, also with no `--agent-url` (section 3.4, step 4).
   - **TBD-pair-status-unreadable:** the server side, the fleet side and the pending record, each unreadable in turn.
   - **TBD-pair-status-evidence** and **TBD-pair-status-address:** a complete, agreeing pair and a recording agent that sees no connection.
   - **TBD-pair-transport-plain:** a recording endpoint on a non-loopback fixture address, for the status check and `ccrc pair connect`; no token file appears.
   - **TBD-pair-transport-redirect:** the fixture `wss` agent redirecting to a second recording endpoint, with a recording proxy in the environment's proxy variables.
   - **TBD-pair-transport-unproven:** a certificate from a CA the fixture trust store does not hold, and a fixture-CA certificate naming another host.
   - **TBD-pair-transport-loopback:** a recording endpoint on `127.0.0.1` standing for a hand-made forward. No real forward is needed, since no `ws` endpoint is ever connected to.
   - **TBD-pair-transport-kept,** and every other case that reaches the agent: the fixture `wss` agent, whose CA only the fixture trust store holds, never the box's own.

   No fixture records a socket table, a process list or an SSH configuration. Only the unreadable-record case plants a pending record: mode 000, beside two agreeing complete sides, answering 13 without `interrupted`. Readable records are pair-step's (step 4). The slice's manual text replaces the plaintext example with the `wss` shape and writes the remedy for `unmeasured` (section 3.5).
3. **pair-step.** Land the tests, then the step, as `ccrc pair connect <ssh-destination> --agent-url <url> [--server-url <url>]`. The tests pin its exits: 0, 11, 12, 13, 2 (with `--agent-url` missing among the refusals) and 14. The step runs in the spec's order:
   - verify the destination and host key;
   - generate the token privately into a 0600 file;
   - write the pending record, with that token's digest and the intended agent endpoint and server origin, before either commit;
   - move the token over the server box's SSH connection as a file and commit the fleet side, then the server side, each with a no-clobber rename;
   - re-check the status and remove the record.

   Every test checks every output, log, argument list, child environment and standard input it records for the token, and fails if the token appears.
4. **The interruption points.** Interrupt the step at each point and prove what a re-run does:
   - after the token file and before the record: it starts again;
   - after the record and before either commit: it commits both sides with the recorded token;
   - after one commit: it commits only the missing side;
   - after both commits: it only removes the record.

   Break each part of the proof in turn: a readable unknown side gives `mismatch` with no write, and an unreadable side or record gives `unmeasured` with no write. TBD-pair-resume-elsewhere breaks the endpoint part: a different `--agent-url` or server origin than the record names gives `mismatch` (11), with no write on either box. A pairing made before the step is only verified, never adopted or rotated (TBD-pair-keep).

   Before each re-run the tests pin the status check's `interrupted` detail by equality: `{"status":"not-paired","interrupted":"record-only"}` with neither side committed, `{"status":"not-paired","interrupted":"one-side"}` with one, and exactly `{"status":"paired"}` with both committed while the record stands.
5. **The first fleet install.** In the same slice, the `--role fleet` install stops asking for a token. The unpaired agent answers no fleet frame and refuses every connection until a pairing is committed.
6. Add the verbs to the operator-only guards and their census, and document the status words and exit codes in the manual.
7. Use fixture homes and a recorded transport only, never a live box or a real credential. Run preflight on every head before pushing, and let the hosted check, CI and the merge queue decide.

## Deviations found

- **D-10028** (pair-status, the growth waiver). `ccd/ccrc` grows +223 net code lines, measured armed against the
  merge-base with the growth counter. The slice's delta names its code anchors in that file (`_pair_preflight` and
  `_pair_status`), so the verb, its argument reading, its answer writer, the SSH route, both side readers, the decision
  order and the interim write point live there. The TLS, WebSocket and frame handling is in `deploy/pair-op.mjs`. The
  waiver is `server/test/growth-waivers/D-10028-ccd-ccrc.json`.
- **D-10029** (pair-status, an interim `connect`). Step 3 gives `ccrc pair connect` to pair-step, but the tests this slice
  pins (OVD-S123 and OVD-S125) run `connect` and need its answer. So this slice ships `connect` read-only (calls 7187,
  7189 and 7190): it parses its section 3.3 form, decides as the status check does, and proves the transport for its
  `--agent-url`. It answers 2 only for a refusal before anything is read, 11, 12 and 13 as the status check does, and 0
  for a pairing the agent accepts. Where pair-step would write once SSH and the reads have succeeded (a box neither side
  paired, over a proven `wss` link; a pending record that stands), it fails closed: 13, one line on stderr, and no token
  made, written or sent. Pair-step replaces that interim 13. An unknown, changed or locked key is an SSH failure, not a
  write point: `connect` answers 12 with route `ssh` for it, as the status check does, until pair-step's terminal
  hand-off (exit 14). `ccrc-pair-connect.test.ts` pins it.
- **D-10030** (pair-step, the growth waiver). `ccd/ccrc` grows +208 net code lines, measured armed against the
  merge-base with the growth counter. It was +185 before the macOS fix: `_plat_owner`, one line in the platform block,
  so the pairing code's owner check no longer runs a bare `stat -c`. The figure is re-measured on D's final head: +186
  at the first review, +198 after its fix round (findings 1 to 5 in `ccd/ccrc`: the hand-off's options, the record used
  only whole, the stored addresses checked before any write, the host key under the resolved route only, and both
  commits stopping on a failed write), and +208 after the second review (the record and its token file read by their
  bytes, the server commit under `~/.ccrc/update.lock`, any HostKeyAlias ssh names, and `UpdateHostKeys=no` on the
  master command). The pairing step is the verb's own half and lives beside it: the fresh pairing
  and its resume, the two no-clobber commits, the re-check, the terminal hand-off and the pairing master it offers, and
  the host key looked up under the route ssh resolves. D-10029's interim write point is removed, and the fleet install's
  token prompt with it. The waiver is `server/test/growth-waivers/D-10030-ccd-ccrc.json`.
