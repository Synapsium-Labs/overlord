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

   The tests run the exact forms of the spec's section 3.3:
   - `ccrc pair preflight <ssh-destination> [--json]`, pinned to exits 0, 12 and 2;
   - `ccrc pair status <ssh-destination> --agent-url <url> [--server-url <url>] [--json]`, pinned to 0, 10, 11, 12, 13 and 2.

   Each refusal of section 3.3 is pinned at exit 2, with nothing read or sent and the value never echoed:
   - a destination starting with `-`;
   - an `--agent-url` with another scheme, user information, a query or a fragment;
   - a `--server-url` with a path;
   - a flag given twice, and an unknown flag.

   The tests also pin the spec's section 3.1 exactly:
   - for every classified outcome, the plain form's whole stdout is the word and a newline, and stderr is empty;
   - `--json` prints exactly the JSON object, checked by equality, never by a partial match.

   The status test pins its details where they occur:
   - `keys` on a file mismatch, `route` on both `unreachable` routes, and `by: "agent"` with no `keys` on a refused token;
   - none on `paired`, on `not-paired` without an interrupted transaction, or on `unmeasured`.

   The decision order of section 3.4 is pinned through these cases, each its own case beside the TBD-pair-status case in the status test:
   - **TBD-pair-status-half:** one side committed with no proof, the server side only and the fleet side only, answers 11 with `keys`. It answers so with no `--agent-url` too, so a missing address never hides it.
   - **TBD-pair-status-unreadable:** the server side, the fleet side and the pending record, each unreadable in turn, answer 13.
   - **TBD-pair-status-evidence:** a complete, agreeing pair with no `--agent-url`, or with a box that configures no origin and no `--server-url`, answers 13. The recorded agent sees no connection, so the token went nowhere.
   - **TBD-pair-status-address:** a committed `CCRC_SERVER_URL` that differs from the server origin, and a `CCRC_AGENT_URL` that differs from `--agent-url`, each answer 11 with that key under `keys`. The recorded agent sees no connection.

   The transport of the spec's section 3.5 is pinned through five cases of their own, each with its own fixtures. The one trusted channel is a fixture `wss` agent whose certificate is signed by a fixture CA. Only the fixture's trust store holds that CA, never the box's own:
   - **TBD-pair-transport-plain:** a recording endpoint on a non-loopback fixture address, named by a plaintext `ws` `--agent-url`. Both the status check and `ccrc pair connect` answer 13. The endpoint records no connection, no token file appears, and both fixture homes are unchanged.
   - **TBD-pair-transport-redirect:** a fixture `wss` endpoint, trusted through the fixture CA, that answers the upgrade request with a redirect to a second recording endpoint. A recording proxy is named in the environment's proxy variables. The answer is 13, and the second endpoint and the proxy record nothing.
   - **TBD-pair-transport-unproven:** one case per cause, each answering 13 with the recording agent seeing no `hello` frame:
     - a fixture `wss` endpoint whose certificate is signed by a CA the fixture trust store does not hold;
     - one signed by the fixture CA whose certificate names another host.
   - **TBD-pair-transport-loopback:** a recording endpoint on `127.0.0.1`, named by a `ws` `--agent-url` and standing for an SSH local forward made by hand. It needs no real forward, because the check opens no connection to any `ws` endpoint. The answer is 13, the endpoint records no connection and no `hello` frame, and both fixture homes are byte-identical before and after.
   - **TBD-pair-transport-kept:** the fixture `wss` agent, answering exactly `{"status":"paired"}`, with both fixture homes byte-identical before and after.

   No fixture claims to prove what the check does not test: no case records a socket table, a process list or an SSH configuration, and no test opens a real forward.

   Every other case that reaches the agent uses the fixture `wss` agent, so none of them presents the token over an unproven channel: the paired case, the agent's refusal and the agent route's `unreachable`.

   The same slice ships the manual text:
   - It replaces the manual's plaintext split-pairing example, `ws://<fleet address>:7789/agent`, with the `wss` shape only.
   - It writes the remedy for `unmeasured` on a `ws` pairing beside that word: move the agent link to `wss` behind TLS. The status output itself prints no guidance.

   Which fixture each case uses for the pending record:
   - **None:** every pair-status case except one plants no pending record: paired, not-paired, the file and agent mismatches, both unreachable routes, the half cases, the evidence and address cases, the transport cases, and the unreadable server and fleet sides.
   - **One unreadable record:** only the unreadable-record case of TBD-pair-status-unreadable plants a pending record, at mode 000 beside two agreeing complete sides. A record that cannot be read proves nothing, so its answer is 13 and never carries `interrupted`.

   So no pair-status case plants a readable record, and the `interrupted` detail is pinned in pair-step (step 4).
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

   Break each part of the proof in turn: a readable unknown side gives `mismatch` with no write, and an unreadable side or record gives `unmeasured` with no write. TBD-pair-resume-elsewhere breaks the endpoint part: a re-run with a different `--agent-url`, or a different server origin, than the record names gives `mismatch` (11) with no write on either box. These fixtures plant readable pending records, which the pair-status tests never do.

   A pairing made before the step, with no pending record, is only verified: `connect` on it writes nothing when the status reads `paired`, and adopts or rotates nothing (TBD-pair-keep).

   The pair-step tests pin the status check's `interrupted` detail, by equality:
   - before the re-run, a proven record with neither side committed reads `{"status":"not-paired","interrupted":"record-only"}`;
   - a proven record with one side committed reads `{"status":"not-paired","interrupted":"one-side"}`;
   - with both sides committed and the record still standing, the status reads exactly `{"status":"paired"}` until the step removes the record.
5. **The first fleet install.** In the same slice, the `--role fleet` install stops asking for a token. The unpaired agent answers no fleet frame and refuses every connection until a pairing is committed.
6. Add the verbs to the operator-only guards and their census, and document the status words and exit codes in the manual.
7. Use fixture homes and a recorded transport only, never a live box or a real credential. Run preflight on every head before pushing, and let the hosted check, CI and the merge queue decide.
