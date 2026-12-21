# Help me choose how to connect

[Issue #5540](https://github.com/Synapsium-Labs/overlord/issues/5540) · [Vision revision 17](https://github.com/Synapsium-Labs/overlord-vision/pull/30) · [Delivery plan](../plans/2026-12-21-access-choice.md)

## Experience

Add **Help me choose** to the [console address flow](https://github.com/Synapsium-Labs/overlord/issues/5536). Use the existing wizard and retain direct choices for an existing address or custom domain. Skip provider questions on the local fast path. Show one relevant question at a time. Explain that access to the console and permission to sign in are separate.

| Who needs to reach the console? | Recommendation | Next step |
| --- | --- | --- |
| Just this computer | Loopback when Server is local | Verify locally without an account or external lookup |
| My devices on a private network | Tailscale Serve or an existing private HTTPS address | Guide device enrollment or check the existing address |
| Anyone with the address should reach the sign-in page | DuckDNS or my own domain | Explain public exposure and request separate confirmation |

When Server is remote, explain why loopback on Desktop cannot reach it. Offer the private path first. Changing an answer clears any prior approval for a different route. A recommendation never authorizes a change.

## Manual steps

- Keep Tailscale external under the repository rule in CLAUDE.md. No binary invocation, installation, detection, agent access, policy changes or runtime dependency. Installation and doctor must work without Tailscale. Offer links to [device setup](https://tailscale.com/download) and [Serve guidance](https://tailscale.com/docs/features/tailscale-serve). Explain which host runs Server and which devices need enrollment. Ask the operator to sign in using Tailscale on those devices, check access permissions, review existing routes and use Serve for the loopback console on Server. Never suggest Funnel as a fallback.
- Explain HTTPS certificate name visibility before the operator proceeds. Accept the resulting full HTTPS machine address. Use the existing console origin, sign-in and private address checks. Never send private names to public resolvers, diagnostic endpoints or analytics. Keep any required origin or proxy changes with the existing owner. If unsupported, identify the missing step and keep the working address.
- For DuckDNS, guide the operator to [account and hostname setup](https://www.duckdns.org/), then hand off to the existing public exposure flow. Keep the token in its secure prompt. Explain any necessary router or proxy step for this installation. Never present DNS success alone as reachability.
- Give each external step a reason, destination, action and completion check. Let the operator return, retry, go back or finish later. Distinguish operator-confirmed steps from observable checks. Resume with the reviewed non-secret selections and recheck current state. Never persist credentials, approval or sign-in links.
- Verify the intended console from the connecting device with normal certificate and authentication checks. A successful check on one device cannot prove access on another. Show how to open the address and sign in on an additional device. Never transfer sessions or expose Fleet endpoints.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: access-choice

capability: access-choice
title: Help operators choose console access
id prefix: OACH
workspaces: desktop
purpose: Recommend an access method and guide the operator through external steps.
out of scope:
 - Running Tailscale, changing network policy and introducing another exposure writer.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-choose | Local or remote Server | Choose who needs access | Only applicable options appear and no network change is authorized |
| TBD-private | Private access requested | Choose Tailscale Serve | External steps explain both devices and verify the HTTPS address without invoking Tailscale |
| TBD-public | Public access requested | Choose DuckDNS | The existing public setup requires explicit consent and keeps credentials outside the wizard |
| TBD-resume | A manual step is interrupted or verification fails | Return or change the answer | Recheck progress without reusing approval, exposing secrets or losing the working route |

## Where things stand

### Agreed

Use a single guided flow with optional external setup.

### Waiting on you

No product decision is pending.

### Later

Any direct Tailscale integration would require revisiting the existing project rule.
