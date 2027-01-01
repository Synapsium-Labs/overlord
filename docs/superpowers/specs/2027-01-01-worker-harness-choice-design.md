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

An installation with no alternative support uses the reference binding. A participating host must always supply its selector, including when its backing store is unavailable. It must distinguish a verified absence from an unknown pin. A lost selector must never silently convert a deployment with alternative pins to reference-only mode. Restrict this slice to an isolated host where the binding is fixed for the lifetime of the store.

| Trusted observation | Required behavior |
| --- | --- |
| Fresh, unset or explicit reference, no conflicting pin | Preserve the existing Claude Code path, including route handling, holds and mail. |
| Existing reference session, no conflict | Preserve resume, including the current live gate and clear checks. A changed default has no effect. |
| Unknown, malformed, conflicting or withdrawn selection | Return the existing unsupported refusal before any preparation or reference action. |
| Existing alternative session | Refuse before any pane lookup, ensure or clear. This slice cannot resume it. |
| Explicit eligible fresh alternative | Prepare only that assignment. Never call the reference launcher, even on error. |

## An inactive destination

The host creates an immutable reservation for one assignment and returns a prepared destination. It must attest the exact scope, effective route, kit requirements, workspace custody, hold, capability set, session identity and generation. An adapter that cannot enforce an applicable requirement must decline. No preparer may launch work, consume funding, deliver a brief or mark the run dispatched. Keep the operation bounded under the existing coordinator mutex. No process wait under that lock.

Validate the nonempty workspace and branch, canonical unused session ID, exact scope and current reservation before the synchronous store transition. Refuse stale or substituted results. Retain an unresolved reservation across ambiguous returns. Only a new independently authorised operation may replace it. Bind a reservation forever to its original assignment. Reusing its handle for another project, programme or run fails.

Use the existing `CoordStore.dispatchRun` transaction for the binding, items and intents. Preserve its failure handling. Reuse the existing wave-brief mail writer with the standing protocol and validated brief exactly once. Keep the existing meaning of `briefQueued` as the dispatch decision. The receiving host must independently observe the committed binding and matching durable mail before it can activate anything. A bound run missing its mail stays held. No synthetic success, fallback, duplicate mail or automatic repair on a partial return.

Report a fresh non-adopted dispatch with no clear or spawn result. Record skill availability as unmeasurable without reference probes. Keep the same skill and flow evidence where applicable. Never send the alternative through terminal mail delivery. The isolated host has no normal delivery sweep. A separate reviewed delivery and history integration is mandatory before enabling an alternative on a live installation.

## Acceptance and rollback

Use the real dispatch decision, coordination database and mailbox with a recording adapter. Verify that the observer receives exactly the matched run and brief after commit. Test the same numeric run in two stores, a denied selector, an exception after reservation, a lost acknowledgement, a stale generation and a failed commit. Check exact store state and absence of both reference calls and alternate starts. Re-run the reference suites, including pause, cap, kit, browser omissions, adoption and resume. Keep the existing return and HTTP shapes.

There are no new production pins to migrate. Revert the binding change to remove the port after quarantining any outstanding disposable reservations. Keep #274 open for installation, durable pinning, history, controls, telemetry and operator selection.
