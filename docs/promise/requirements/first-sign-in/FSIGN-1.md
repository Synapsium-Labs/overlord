---
format: promise-requirement@0.1.0
id: FSIGN-1
capability: first-sign-in
status: live
---
### Requirement: FSIGN-1 - Check passkey setup without starting registration

The server SHALL report passkeySetupReady only for a verified session with sign-in enabled and the exact passkeySetup=1 option. It SHALL apply the registration configuration check without issuing a challenge, disclosing configuration details or changing the plain status response.

code: `server/src/server.ts#buildServer`

#### Scenario: OVD-S236 - A signed-in operator on a compatible console
- WHEN Setup status is requested before and during passphrase lockout
- THEN Both replies report readiness without starting a ceremony

#### Scenario: OVD-S237 - A signed-in operator on a console with an invalid relying party or mismatched origin
- WHEN Setup status is requested
- THEN The extra field is false and registration remains unavailable

#### Scenario: OVD-S238 - Plain and opt-in status reads with different session and gate states
- WHEN A caller requests the extra field
- THEN Only an enabled console with a verified session and the exact option returns the field
