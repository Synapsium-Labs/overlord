# Reach the console without learning DNS

[Issue #5536](https://github.com/Synapsium-Labs/overlord/issues/5536) · [Vision revision 15](https://github.com/Synapsium-Labs/overlord-vision/pull/29) · [Delivery plan](../plans/2026-12-21-console-address.md)

## Experience

After choosing the Server destination in guided setup, show **How will you connect?** only when a choice is needed. Skip the question for local-only use. Keep the option to add access later. An existing console goes directly through the normal connection flow. Never treat the SSH target or Fleet address as a public DNS destination.

| Choice | What the operator provides | What setup does |
| --- | --- | --- |
| This computer | Nothing | Check loopback locally. Do not contact a provider or request a certificate. |
| Existing private connection | A trusted HTTPS console address reachable from Desktop | Check it from Desktop using the system resolver. Keep private names out of public DNS and diagnostic services. |
| Get a DuckDNS address | A DuckDNS account, chosen name and token through the existing secure prompt | Explain registration, preview the destination, ongoing refresh and Caddy steps, and delegate approved work to the existing exposure flow. |
| Use my domain | A dedicated hostname and confirmed public target | Show record type, full name, relative host when the zone is known, value and suggested default TTL with copy buttons. Wait for matching DNS and guide HTTPS setup. |

## Rules

- Keep the first two paths free of external exposure changes. On a remote installation without a reachable route, offer private HTTPS or an explicit public-access choice. Explain that reaching a host over SSH does not make the console reachable. A local Server with a remote Fleet still needs only local console access.
- For public access, show the console hostname, expected address, parties receiving data, authentication requirement, certificate request, required privileged steps and existing exposure before consent. Require a separate affirmative action. Never open ports, replace an existing proxy, migrate an origin, create an account or overwrite provider records automatically. Keep Fleet endpoints private.
- Reuse the existing exposure status, DuckDNS refresh, bring-your-own-domain and Caddy flows. Only the exposure owner writes its configuration. Keep secrets out of renderer state, command arguments, history, logs and diagnostics. Use the existing terminal prompt when there is no protected integration. Never claim an action succeeded just because instructions were printed.
- For an operator-owned domain, offer A for confirmed IPv4 and AAAA only for confirmed reachable IPv6. Never guess a zone from the last two labels. Use the full hostname when the zone is unknown. Show conflicts, including stale IPv6, aliases and unexpected answers. Preserve records. Explain how to resolve the discrepancy without directing users to delete unrelated data. Do not infer a target from a private address, the installer computer or the SSH peer.
- Separate missing or mismatched records, lookup failure, routing, HTTPS certificate validation and authentication readiness. Distinguish local verification from independent internet reachability. Never report global propagation based on one lookup. Offer **Check again** without replaying mutations. Bound retries, allow cancel and keep the previous working connection until the new address passes. Do not send existing credentials to a candidate origin.
- Preserve the existing CLI and direct connection behavior. Additional provider integrations, managed tunnels and router changes are outside this delivery.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: console-address

capability: console-address
title: Guide private and public console access
id prefix: OADR
workspaces: desktop
purpose: Choose and verify a console address without unnecessary DNS setup.
out of scope:
 - Router configuration, new provider writers, public Fleet endpoints and origin migration.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-private | Local Server or existing private HTTPS address | Connect from Desktop | No public lookup or exposure change is initiated by setup and Fleet placement is unchanged |
| TBD-public | An operator requests DuckDNS | Preview and approve public access | The existing exposure flow owns changes and discloses pending steps without disclosing credentials |
| TBD-records | A dedicated domain and confirmed target | Inspect the DNS instructions | Copyable records describe only confirmed destinations and conflicts are reported without writes |
| TBD-check | DNS, routing, certificate or sign-in checks fail | Retry verification | The failing step and remedy are shown, changes are not repeated and the prior address remains usable |

## Where things stand

### Agreed

Local use requires no domain. Shared access is optional. Guide the existing exposure interface.

### Waiting on you

No product decision is pending. Public access requires the installing operator to opt in at setup time.

### Later

Consider direct provider connections only if demand warrants additional permissions.
