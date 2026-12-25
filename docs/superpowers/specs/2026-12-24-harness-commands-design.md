# Read session skills through the selected harness

[Harness adapter #274](https://github.com/Synapsium-Labs/overlord/issues/274) · [Delivery plan](../plans/2026-12-24-harness-commands.md)

## In short

Keep the slash menu unchanged for Claude Code. A session with a different trusted skill reader must be able to supply the same menu data without a terminal or a Claude Code transcript. This first part of the harness adapter isolates discovery. Only the reference reader is wired in production. The HTTP request cannot choose a reader.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: harness-commands

capability: harness-commands
title: Session skill discovery
id prefix: OHC
workspaces: server
purpose: Show the current session's skills without probing another harness or account.
manual: none - The existing command menu and launch configuration stay unchanged.
```

## Contract

The host owns the existing route, authentication, membership check, one call to `readSessionRecord` after that check (including any internal retry), configured account lookup and built-in commands. An unknown ID still returns 404. Any non-found session result after that check, or an unmapped wrapper, still yields built-ins and no skills. No reader is called on those paths. A configured session receives its own skills in the reader's order. A reader may return no entries. Never try a different engine or account after an empty answer or exception. Preserve the existing route error handling.

Bind the reader in server code. Give it the session ID, configured account directory, registry workdir and UUID exactly as returned for that request. A found row may have a listed but unreadable field. Preserve its empty placeholder, including when a live cwd can still supply skills for a valid UUID. A missing field and an unreadable listed field can have different outcomes. Keep these coordinates local. The reader receives no launch, send, installation or credential capability through this contract. Skill names and descriptions remain display data. Listing a skill cannot run it, change permissions, or prove it is safe. No added provider call, mount, subscription check, background refresh or credential read.

The Claude Code reader retains the live pane lookup only for a mapped session. Prefer the live cwd when available. Preserve the registry workdir separately, resolve once with the existing ladder and never search other accounts. Preserve continuation handling, four bounded listing chunks and the optional head read, whole UTF-8 lines, full listings followed by deltas, bare names and plugin-qualified names. An incomplete listing alone cannot invent a command. Keep parser compatibility for existing callers. Preserve all seven built-ins and their ordering.

## Acceptance examples

| Given | Required observation |
| --- | --- |
| A mapped session and a synthetic reader returning a plugin skill | One matching scoped call, existing built-ins and that skill, zero terminal, live-state or transcript probes by the host |
| No skills from that reader and a readable reference transcript | Empty skill list with no fallback |
| Reader failure | Original failure reaches the existing handler once. No retry or reference read |
| Two local sessions with the same UUID under different accounts | Separate request coordinates and results, with no shared memo or foreign lookup |
| Unknown session, disappearing row or unmapped wrapper | Preserve the established response for each case without invoking either reader |
| Mapped row with a listed but unreadable workdir or UUID | Pass the existing placeholder through. Use live cwd when applicable. No new rejection or search across accounts |
| Default installation | Existing menu, moved cwd, registry fallback, bounded reads and malformed input fixtures pass unchanged |

## Limits and rollback

This contract serves the command menu only. It grants no live runtime choice, control, execution, installation, telemetry export or automatic replay. Capability negotiation, launch, session ownership and other transcript consumers need their own approved slices. Keep #274 open. A revert restores the previous in-process reader with no database, wire, client or configuration migration.
