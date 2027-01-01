# Worker harness choice implementation plan

> **For agentic workers** Use superpowers:executing-plans. Review the tests and implementation independently.

**Goal** Let a trusted integration select an inactive worker destination after admission and observe its exact committed brief without a terminal.

**Architecture** Coordination owns the decision, the store and mail. A narrow server port owns the host observation and preparation. The existing launcher remains the production reference path.

**Tech stack** Node 22.16 or later, server TypeScript, SQLite and Vitest.

**Spec** [Worker harness choice](../specs/2027-01-01-worker-harness-choice-design.md) · [Harness adapter #274](https://github.com/Synapsium-Labs/overlord/issues/274)

## Global constraints

No installed sessions, provider traffic, account changes, new public fields, new executable or extra dependency. Keep in-place dispatch separate. Respect the existing mutex and ring rules. Use only temporary databases, synthetic destinations and recording fleet ports. Do not change the meaning of the default flow, worker protocol or session identity.

## Slices

```horkos-slices
slice: worker-harness
  scenarios: TBD-wh-choice, TBD-wh-admit, TBD-wh-bind, TBD-wh-conflict
```

### Task 1. Select and stage one admitted work run

- [ ] Confirm approval and the tracked item. Preflight this pair with the current Kit, merge PR 1 through GitHub and keep the branch. Follow `docs/agents/bindings.md`. Allocate this slice on refreshed main.
- [ ] From `server/`, run `npm run build` and `npm test -- test/dispatch-gate-order.test.ts test/dispatch-decide.test.ts test/dispatch-child-argv.test.ts test/dispatch-adopt.test.ts test/dispatch-hold-order.test.ts test/dispatch-live-gate.test.ts test/coord-dispatch-kit.test.ts test/harness-commands.test.ts`. Record reference behavior before the change.
- [ ] In `server/test/worker-harness.test.ts`, follow the gate-order fixture. Use a real `CoordStore`, isolated registry and counted ports. Extend the fixture's dependency object structurally with `workerHarness`. Existing code ignores the extra property. Supply a reference runner that records calls and returns a controlled refusal, never a throw that could satisfy an expected failure. Capture the outcome, run, items, held intents, event rows, exact recipient and wave-brief body, call order, launches and clear count.
- [ ] Pin reference parity for absent binding, unset, explicit reference and existing reference resume. Cover admitted fresh alternative, refused and conflicting choices, foreign result, pending reservation, same numeric ID in another programme, changed generation at confirmation and repeated dispatch. Independently deny before selection with pause, kill switch, invalid request and full capacity. Test a stale prepared result against an otherwise admissible run. Require an exact alternative success and zero reference side effects. Remove the strict failure markers in a disposable copy and observe the intended failures. Keep only failing assertions marked in the tests PR. Verify the delta, ID map and checks before merge.
- [ ] On current main add `server/src/coord/workerHarness.ts` for the immutable scope, port and result validation. Expose a synchronous `select(scope)` union of reference, held or alternative with an opaque reservation and generation. Only the alternative arm may call `prepare(scope, reservation)`. Return a scoped, inactive session, workspace, branch and current authority witness. Require a synchronous final `current(scope, prepared)` immediately before the store call. The host must serialize this comparison through the write. Refuse missing, invalid or thrown observations without exposing their payloads. Use the existing registry ID validator. Copy route values and pass only necessary fields. The host checks uniqueness and exact custody. No dependency on transport, SQL or terminal modules.
- [ ] Declare the port in `DispatchRunDeps` and explicitly supply the reference binding in `server/src/coord/routes.ts`. In `server/src/coord/dispatch.ts` select after the successful admit decision and before browser capability reduction. Preserve the reference path. Return existing unsupported on invalid selection or refused preparation. Never hand an alternate session to `spawnFresh`, `resumeBound`, reference skill lookup, pane writes or a clear. Keep admission, dispatch attempt stamping, attribution and the in-place path intact.
- [ ] Reuse the existing transaction and post-commit mail code. Supply the prepared destination, original items and intents, fresh flags, null clear and conversation, and unmeasurable skill state for the alternative. Keep one writer and one wave-brief producer. A failed advance never queues mail. A post-commit fault never retries a launch. Assert a recording consumer sees a matched durable binding and one complete brief before it can act. No activation callback inside dispatch.
- [ ] Count every attempted reference invocation and include a successful reference twin. Verify ignored HTTP choices, in-place and review bypass, explicit and inferred named alternatives and a self-addressed result. Use fixed per-store mode and an independent pin-aware facts reader. Challenge charged unknown peers with the cap armed. Require zero pane reads, no false free slot and no selector before admission.
- [ ] Isolate each missing, malformed or throwing selector, preparer and final check. Test mutation of a returned object, a changed kit, selector loss after an uncertain reservation and two stores with identical IDs. Redact the payload on refusal.
- [ ] Inject a thrown rollback, an advance returning refusal after binding, a fault before enqueue, unbound mail, an earlier transition with identical text and a duplicate address and subject with different text. Inspect committed rows in each arm. Require the exact current event, reservation generation, delivery and bytes before a positive observation. Require zero activation and no automatic retry in every failed arm.
- [ ] Remove only the matching failure annotations. Verify the targeted tests, server build, ring tests and full server suite in a clean checkout. Run Kit Promise sync with current main, the reviewed spec and the merged slice delta. Confirm the register and docs, independent reviews, required CI and Horkos before merge. Keep production fixed to the reference implementation.

## Review focus

Look for an early brief disclosure, fallback after ambiguity, an alternate pin on resume, authority lost between preparation and binding, reuse of a claimed destination and a bound run without mail. Confirm reference dispatch retains existing calls and that no alternative consumer can operate a live delivery sweep.

## Deviations found

None at planning time.
