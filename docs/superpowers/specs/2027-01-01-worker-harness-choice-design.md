# Choose the worker harness before dispatch

[Harness adapter #274](https://github.com/Synapsium-Labs/overlord/issues/274) · [Implementation plan](../plans/2027-01-01-worker-harness-choice.md)

A coordinator dispatches work to a new worker. If the host selected a different harness and its preparation fails, launching Claude Code instead would silently give the task to a different engine. A retry could then start both. Keep the existing default, but let a trusted server integration bind one new worker without starting a pane.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: worker-harness

capability: worker-harness
title: Worker harness selection
id prefix: OHD
workspaces: server
purpose: Bind an admitted worker to the selected harness without changing engines on failure.
manual: none - Production keeps the reference binding. No operator control or request field changes.
```

## Scope

This slice introduces a server port for ordinary fresh work runs. Production binds the reference implementation. The alternative is exercised in a disposable integration with a trusted adapter. No new CLI, UI, HTTP field, wire format, configuration, credential route, filesystem registry row or database migration. A brief, route, skill, wrapper or environment variable cannot install or select an adapter. A public installation needs no other package. In-place and review dispatch keep their existing contracts.

## Selection and ownership

Keep request validation, held landing intents, pause, kill switch, caps and any freed-slot decision in their present order. Only after admission, before any browser capability adjustment or fleet mutation, ask the injected host once about the work run. Send an immutable copy of the project, programme, run ID, kind, existing session ID and planned route with its default flag. No prompt or credential goes into selection. The host owns the independent assignment record and pins.

An installation with no alternative support uses the reference binding. Fix the mode independently of selector availability for the lifetime of each store. A participating store must refuse on a missing selector, including after a lost preparation reply. Only a verified absence permits default selection. Keep reservations separate across stores with identical project, programme and run IDs.

Admission can ask for worker facts before selection. A participating integration must supply a reader that recognises verified reference pins and returns unmeasured for alternative and unknown sessions, including charged peers. Never assume a missing registry row means a slot is free. This reader cannot select a harness. Keep normal reference admission unchanged.

| Trusted observation | Required behavior |
| --- | --- |
| Fresh, unset or explicit reference, no conflicting pin | Preserve the existing Claude Code path, including route handling, holds and mail. |
| Existing reference session, no conflict | Preserve resume, including the current live gate and clear checks. A changed default has no effect. |
| Unknown, malformed, conflicting or withdrawn selection | Return the existing unsupported refusal before any preparation or reference action. |
| Existing alternative session | Refuse before any pane lookup, ensure or clear. This slice cannot resume it. |
| Explicit eligible fresh alternative | Prepare only that assignment. Never call the reference launcher, even on error. |

## An inactive destination

The host creates an immutable reservation for one assignment and returns a prepared destination. It must attest the exact scope, effective route, kit requirements, workspace custody, hold, capability set, session identity and generation. An adapter that cannot enforce an applicable requirement must decline. No preparer may launch work, consume funding, deliver a brief or mark the run dispatched. Keep the operation bounded under the existing coordinator mutex. No process wait under that lock.

Include the effective `childSlug` in selection, even when the route supplies it automatically. Refuse named alternatives in this slice. Require a nonempty workspace and branch and a canonical unused destination distinct from the claimant. Copy the relevant scalar fields from each validated result before the next callback. The host must independently check the current programme flow and required kit capabilities as in reference dispatch. A changed kit or invalid, missing or thrown observation holds the assignment without exposing the payload.

Keep the existing attempt stamp. Compare the exact scope and reservation synchronously and retain exclusive authority through the store transition. Retain an unresolved reservation across ambiguous returns. Only a new independently authorised operation may replace it. Bind a reservation forever to its original assignment. Reusing its handle for another project, programme or run fails.

Use the existing `CoordStore.dispatchRun` transaction for the binding, items and intents. Preserve its failure handling. Reuse the existing wave-brief mail writer with the standing protocol and validated brief exactly once. Keep the existing meaning of `briefQueued` as the dispatch decision. The receiving host must independently observe the committed binding and matching durable mail before it can activate anything. A bound run missing its mail stays held. No synthetic success, fallback, duplicate mail or automatic repair on a partial return.

A returned refusal can leave a stored binding when advancement fails. A throw inside the transaction rolls it back. Neither permits activation. Mail may also be unbound or deduplicated by address and subject alone. After dispatch, require one wave brief linked to the current dispatched transition through the notice record, one matching delivery and the original exact body. Join the programme, run, destination and current host reservation generation. Reject stale, ambiguous, missing and unbound records even if their text agrees.

Report a fresh non-adopted dispatch with no clear or spawn result. Record skill availability as unmeasurable without reference probes. Keep the same skill and flow evidence where applicable. Never send the alternative through terminal mail delivery. The isolated host has no normal delivery sweep. A separate reviewed delivery and history integration is mandatory before enabling an alternative on a live installation.

## Acceptance and rollback

Use the real dispatch decision, coordination database and mailbox with a recording adapter. Verify that the observer receives exactly the matched run and brief after commit. Test the same numeric run in two stores, a denied selector, an exception after reservation, a lost acknowledgement, a stale generation and a failed commit. Check exact store state and absence of both reference calls and alternate starts. Re-run the reference suites, including pause, cap, kit, browser omissions, adoption and resume. Keep the existing return and HTTP shapes.

There are no new production pins to migrate. Revert the binding change to remove the port after quarantining any outstanding disposable reservations. Keep #274 open for installation, durable pinning, history, controls, telemetry and operator selection.
