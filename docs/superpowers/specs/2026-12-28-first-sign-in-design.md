# Secure the console and connect a first account

[Issue #5887](https://github.com/Synapsium-Labs/overlord/issues/5887) · [Delivery plan](../plans/2026-12-28-first-sign-in.md)

## In short

A user can see “Add a passkey on this device”, pick a label and then learn that the server cannot register one. Today the Fleet notice and Security consult browser support, while the server checks its configured name and address only when a ceremony starts. Do the cheap read first. Show how to proceed on the device in hand. Keep the actual registration checks at the point of use.

After securing Overlord the user can connect an AI account or come back later. A provider signs the user into that provider. It cannot confirm an Overlord operation. Present one decision at a time and finish on the task the user started.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: first-sign-in

capability: first-sign-in
title: Secure the console and connect an account
id prefix: FSIGN
workspaces: server, shared, pwa
purpose: Offer usable registration and connection choices and preserve the user's authority to enable an account.
out of scope:
 - Changing sign-in policy, verification windows, recovery authority, account holds or network exposure.
 - Issuing authenticator secrets, recovery codes or new provider credentials outside the existing supported methods.
manual: none - The existing operator manual covers these controls and will be updated in place with each visible change.
```

## Server readiness

Extend the existing status read with an opt-in query `GET /api/auth/status?passkeySetup=1`. Only an enabled gate with a verified session and this exact option returns an additional optional boolean `passkeySetupReady`. Use the same `rpProblem()` result as registration. True means that the server accepts its configured relying party and origin. False means configuration prevents setup. A signed-in session can still register during a passphrase lockout. Never infer permission from the gate-off value of `authed`.

Keep the plain response and anonymous projection unchanged. Mark the new key private in the exhaustive visibility map. Supply no reason string, URL, host, key or new identifier. Issue no challenge and make no credential changes. A read does not spend ceremony or login attempts. Registration still enforces its own origin, session, challenge and user verification checks. Configuration readiness cannot promise a usable authenticator or certify the current proxy. A later refusal remains a refusal.

## Fleet and Security

Reuse the status reader, sharing a single result per existing read. Ask for the option on the signed-in surfaces. Keep the login screen independent. A pure presentation decision combines an armed session, current result, browser enrolment support and the existing count. Show the Fleet invitation only for a verified zero count with both capabilities. In Security, allow another passkey with a positive count. Keep existing devices, revocation, the count and warnings accessible regardless of enrolment availability.

## Installation and return

The terminal setup can offer Claude and optional GitHub sign-in before printing the console address. A fresh console can have sign-in disabled. Keep the terminal instructions available in either state. Guide the operator to configure console sign-in before offering passkey setup or Accounts. Never enable sign-in on the operator's behalf.

Offer Accounts for supported named accounts only after sign-in and the existing access checks. Preserve the default account's terminal path and respect the fleet host's platform restrictions, including macOS. Do not infer host support from the browser's operating system. A skipped provider can be connected later through the applicable path.

Connecting a named account does not prove that the terminal's default Claude setup succeeded. Leave that checklist step tied to its setup record. Do not depend on a first-run record on a separate server host. No installer or checklist changes in these slices.

| Situation | What the user sees |
| --- | --- |
| Ready | Add a passkey on this device. Explain that the device may ask for a PIN, biometric or security key. |
| Server false | “Passkey setup is unavailable at this console address. Ask the operator to check the configured sign-in address.” Offer the manual's address checks. |
| Device unsupported | “Open this console in a browser that supports passkeys on a secure connection.” |
| Missing, malformed or failed reading | Explain that setup could not be confirmed. Offer a fresh status check and guidance for older servers. |
| Signed out or sign-in disabled | Retain the existing login or sign-in setup path. Do not imply that any credential exists. |

Never start a ceremony from navigation or a retry of status. A device prompt requires a deliberate action. Preserve focus, cancellation and the existing refresh after mutation. On departure or a newer status request, discard obsolete results. A stale or failed read cannot enable setup. Do not probe credentials to discover capability or list them outside Security. Do not change the console address automatically. Explain the effect on existing passkeys before directing anyone to an address change.

## Provider connection

Use the existing provider table, advertised capabilities and supported application steps together. Never invite a user into a method that the client cannot finish. Show reasons for unavailable choices before asking for a name. Use familiar provider names. Default interactive Claude connections to ordinary sign-in when supported. Offer long-lived and pasted tokens under other methods with their limitations. A single supported method needs no radio screen. Keep method selection independent of the command-line defaults.

Suggest a display label, derive a valid stable ID with the roster rules and reuse the existing colour selection. Keep technical fields editable under details before creation. No email-derived ID. Revalidate against the latest roster. On conflict offer another name without silently adopting a directory or overwriting credentials. Never retry an uncertain creation before reconciliation.

Keep identity confirmation and explicit add consent in the sign-in action. Reuse a fresh verification only within the existing server policy. Distinguish provider approval, connection check and activation. Return to the same live attempt after interruption when possible. An expired attempt requires an explicit restart. Show verified identity only when known. Explain routing and charges before enabling. The user can keep the account disabled. A failed check never enables it. No change to how provider codes are handled. Never request a provider password or its second factor in Overlord.

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-ready | A valid session and compatible configuration | Setup status is requested before and during passphrase lockout | Both readings report true without starting a ceremony |
| TBD-config | A valid session and an invalid relying party or mismatched configured origin | Setup status is requested | The only extra field is false and registration retains its refusal |
| TBD-private | An enabled console with and without a valid session and a disabled console | Plain and opt-in reads are compared | Only a verified enabled session using the option gains the field |
| TBD-invite | A current signed-in status and capable browser | The count changes from zero to one | Fleet retires the invitation and Security still offers an additional key |
| TBD-guidance | An unsupported device, bad address or missing reading | Security opens | The relevant next step replaces registration without hiding existing methods |
| TBD-stale | A status retry or departure overtakes an older success | The older reply arrives | It cannot restore registration or start a write |
| TBD-method | Fleet and application support differ | The user chooses a provider | Only usable methods can start and a single option needs no chooser |
| TBD-defaults | A roster with reserved and duplicate names | The user connects without editing details | A valid unused ID, label and colour are proposed without overwriting any account |
| TBD-conflict | Another session claims the name or an existing folder is found | Creation is attempted | The user can choose another name and no silent adoption occurs |
| TBD-confirm | An interrupted attempt and an expired confirmation | The user returns | The existing attempt is reconciled and any required confirmation remains mandatory |
| TBD-activate | A provider has accepted sign-in | The connection check fails or succeeds | Only a verified ready account offers explicit activation with routing and cost information |

## Separate security work

Authenticator applications and recovery codes need their own reviewed design before implementation. Specify protected storage, enrolment proof, replay and concurrency behaviour, single-use redemption, throttling, rotation, lost-device handling and the operations a recovered session may perform. Do not introduce a fallback to a weaker factor. Keep setup material out of logs, exports, telemetry and resumable state.
