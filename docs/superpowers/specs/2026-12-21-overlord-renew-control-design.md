# Renew now for the Overlord

[Issue #5569](https://github.com/Synapsium-Labs/overlord/issues/5569) · [Delivery plan](../plans/2026-12-21-overlord-renew-control.md)

## In short

When a renewal of the Overlord fails, the server tells the operator to use Renew now from the session's menu, but the console does not offer it for the Overlord. Offer Renew now for every session the renew door accepts, the Overlord included. Show that a request is waiting, when the renewal must wait, and whether the renewal actually restored normal operation. A recorded request is not proof of recovery.

## 1. Evidence

`sessionMenu` (`pwa/src/session/sessionMenu.ts`) adds the Renew now entry only when `coordinatorRole(session)` holds, which means the wire role is `coordinator`. The Overlord's wire role is `overlord` (`FLEET_ROLES.overlord.sessionRole` in `shared/fleetRoles.ts`). As a result:

- its session card draws no Renew now row;
- the command palette does not offer `session-renew` for it;
- the instruction in the server's degraded-renewal notice cannot be followed.

The server side already accepts the act. `POST /api/sessions/:id/renew` (`server/src/continuity/routes.ts`) takes any session with a live generation of a long-lived role. It refuses `renew-pending` while a request waits and `renew-not-long-lived` for any other session, and it answers `shadow` when continuity is in shadow.

## 2. Design

The offer follows what the door accepts. The console reads that from the session's own generation, never from a second list of roles.

```mermaid
flowchart LR
  A[Session card or palette] -->|generation reads live| B[Renew now offered]
  A -->|none, unmeasured or unknown| C[No offer]
  B -->|press| D[POST renew]
  D -->|ok| E[Requested: waiting for the renewal]
  D -->|renew-pending| E
  D -->|shadow| F[Recorded in shadow: nothing renews]
  E -->|generation number advances and phase is live| G[Renewed]
  E -->|a degraded renewal is reported| H[Not restored: names the failed step]
```

*Figure 1. The offer and what the operator sees after pressing.*

| Decision | Choice | Why |
|---|---|---|
| Which sessions are offered | A session whose `FleetSession.generation` reads `live` (`sessionGenerationOf`) | The renew door's own condition, from a reading the frame already carries. No role list is kept in the console, so a long-lived role added later is offered without a change here. |
| Duplicate presses | While the session's request waits, the row reads "Requested" and is disabled. A `renew-pending` answer reads the same way, never as an error. | The server already refuses a second request; the console says so instead of toasting a failure. |
| When renewal must wait | Show the wait the server reports for the live generation: its phase and due reason, and a hold-off after a degraded renewal. If the frame does not carry the hold-off, the server adds it as an additive, optional field beside `due`. | Vision rule PD-EXPERIENCE-CONTROL r2: the operator sees when renewal must wait. |
| Verified outcome | "Renewed" only when the generation number has advanced past the one pressed on and its phase reads live. For the Overlord, the role's rung has also left chat-only. Otherwise "Not restored" with the step that failed. | A recorded request, or a chat-only Overlord, is not evidence of renewed operation. |
| Shadow | Unchanged: the existing shadow words. | The press is recorded and renews nothing. |

Out of scope: the renewal itself, its triggers, the hold-off duration, the start lane, and the launch profile check (#5570). There are no wire version changes, and every new field is additive.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: overlord-recovery

capability: overlord-recovery
title: Recover the Overlord after a failed start or renewal
id prefix: OREC
workspaces: pwa
purpose: Let the operator renew the Overlord from the console and tell whether normal operation returned.
out of scope:
 - The renewal triggers, the hold-off duration, the start lane and the launch profile check.
manual: none - The control and its words are the console's own.
```

## Acceptance examples

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-offer | The Overlord's session has a live generation | The operator opens its session card or the command palette | Renew now is offered, with the same substrate-fault gate as Move. A session with no live generation is not offered it. |
| TBD-once | A Renew now request for the session waits | The operator presses again, or the server answers `renew-pending` | No second request is sent and the row reads Requested, not an error |
| TBD-wait | The live generation must wait (a hold-off after a degraded renewal, or a due that has not started) | The operator looks at the row | It says that renewal waits and why, and never claims a renewal is under way |
| TBD-outcome | A request was recorded | The generation number advances with phase live (and, for the Overlord, it leaves chat-only), or a degraded renewal is reported instead | The row reads Renewed only in the first case, and otherwise Not restored with the failed step |

## Where things stand

### Agreed

Offer Renew now wherever the renew door accepts it. Show waiting, the wait and the verified outcome. Vision revision 18 records the intended behaviour.

### Waiting on you

No product decisions are outstanding.

### Later

Showing which launch check failed belongs to #5570.
