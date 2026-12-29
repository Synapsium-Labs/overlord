```promise-delta
item: none
cause: delivery
summary: Let a signed-in operator check whether this console is configured for passkey registration.

capability: first-sign-in
title: Secure the console and connect an account
id prefix: FSIGN
workspaces: server, shared, pwa
purpose: Offer usable registration and connection choices and preserve the user's authority to enable an account.
out of scope:
 - Changing sign-in policy, verification windows, recovery authority, account holds or network exposure.
 - Issuing authenticator secrets, recovery codes or new provider credentials outside the existing supported methods.
manual: none - The existing operator manual covers these controls and will be updated in place with each visible change.
### Requirements to add
- TBD-setup-status - Check passkey setup without starting registration
  Body: The server SHALL report passkeySetupReady only for a verified session with sign-in enabled and the exact passkeySetup=1 option. It SHALL apply the registration configuration check without issuing a challenge, disclosing configuration details or changing the plain status response.
  code: `server/src/server.ts#buildServer`
  Scenario: TBD-ready - A signed-in operator on a compatible console
    - WHEN Setup status is requested before and during passphrase lockout
    - THEN Both replies report readiness without starting a ceremony
  Scenario: TBD-config - A signed-in operator on a console with an invalid relying party or mismatched origin
    - WHEN Setup status is requested
    - THEN The extra field is false and registration remains unavailable
  Scenario: TBD-private - Plain and opt-in status reads with different session and gate states
    - WHEN A caller requests the extra field
    - THEN Only an enabled console with a verified session and the exact option returns the field
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The operator manual changes with the guidance that consumes this status.
```
