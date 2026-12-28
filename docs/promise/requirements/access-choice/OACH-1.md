---
format: promise-requirement@0.1.0
id: OACH-1
capability: access-choice
status: live
---
### Requirement: OACH-1 - Guide console access without making network changes

Setup SHALL help operators choose an applicable route, follow external steps and recheck the intended console without reusing approval or persisting secrets.

code: `desktop/access-choice.cjs#recommendAccess`

#### Scenario: OVD-S94 - Local or remote Server
- WHEN Choose who needs access
- THEN Only applicable options appear and no network change is authorized

#### Scenario: OVD-S95 - Private access requested
- WHEN Choose Tailscale Serve
- THEN External steps explain both devices and verify the HTTPS address without invoking Tailscale

#### Scenario: OVD-S96 - Public access requested
- WHEN Choose DuckDNS
- THEN The existing public setup requires explicit consent and keeps credentials outside the wizard

#### Scenario: OVD-S97 - A manual step is interrupted or verification fails
- WHEN Return or change the answer
- THEN Recheck progress without reusing approval, exposing secrets or losing the working route
