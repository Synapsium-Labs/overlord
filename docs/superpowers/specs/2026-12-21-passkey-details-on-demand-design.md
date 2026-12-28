# Passkey details on demand

[Issue #5490](https://github.com/Synapsium-Labs/overlord/issues/5490) · [Delivery plan](../plans/2026-12-21-passkey-details-on-demand.md) · [Vision #24](https://github.com/Synapsium-Labs/overlord-vision/pull/24)

## In short

Someone checking Automation needs to know if sign-in is off. They do not need a list of registered passkeys. Keep the warning and enrolled count available throughout Settings. Load individual entries when Security is open and the sign-in check permits it.

## Evidence

On 7e03ab7, isolated Chrome fixtures returned a signed-in passphrase status. Each direct visit to the index, Debug, Automation and Security fetched the passkey list once. Of sixteen reads across Refined and Instrument at 390 and 1440 pixels, twelve served pages that never displayed the list. The index reads the count from sign-in status. These measurements used synthetic data only.

## Ownership and behavior

Keep SettingsDataProvider responsible for the shared sign-in reading. Use the existing Settings route matcher and armedMode predicate. Keep the server responsible for access decisions. Do not add a preference, timer, persistent key or second sign-in policy.

| Event | Observable behavior |
| --- | --- |
| Open another Settings page | Read sign-in status as today. Preserve the warning and enrolled count. Never fetch individual entries. |
| Open Security directly or from the index | Request the list once after a successful, eligible status check for this visit to Settings. A cached status alone cannot start a request. Rendering again starts no extra requests. |
| Status is pending, failed or unarmed | Start no list read. Preserve existing pending, failure and gate-off displays. A disabled gate forgets its cached list. |
| Leave Security | Cancel a pending list read. Its late result cannot change the view or seed the cache. Keep shared status available. |
| Reopen Security | Refresh once if eligible. An old reply cannot replace a new one. Distinguish a failed read from a verified empty list. |
| Add or revoke | Preserve the existing confirmation, authority, cache invalidation and refresh sequence. If the operator has left Security, refresh shared status and defer list details until needed. |

Keep existing locked-out handling, account boundaries, explicit holds and server contracts. Navigation performs no writes.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: settings-sign-in

capability: settings-sign-in
title: Sign-in information in Settings
id prefix: SSIGN
workspaces: pwa
purpose: Keep shared sign-in status visible and load passkey details only when needed.
out of scope:
 - Authentication policy, registration, revocation authority and server behavior.
manual: none - Existing Security controls and confirmation steps stay unchanged.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-count | Status reports an enrolled count | The index and unrelated sections open | The count remains available without any list request |
| TBD-entry | Settings has an eligible status | Security opens from another section | One list read begins on entry and its response supplies the entries |
| TBD-depart | A list read is pending | Security closes and reopens before the reply | The first signal is aborted and its late result cannot replace the new reading or cache |

## Where things stand

### Agreed

Keep shared status and limit detailed reads to Security.

### Waiting on you

No further decision is pending.

### Later

Treat any changes to permissions or credential operations as separate work.
