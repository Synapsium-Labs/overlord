```promise-delta
item: none
cause: delivery
summary: Choose a route and resume external guidance safely

capability: access-choice
title: Help operators choose console access
id prefix: OACH
workspaces: desktop
purpose: Recommend an access method and guide the operator through external steps.
out of scope:
 - Running Tailscale, changing network policy and introducing another exposure writer.
### Requirements to add
- TBD-access - Guide console access without making network changes
  Body: Setup SHALL help operators choose an applicable route, follow external steps and recheck the intended console without reusing approval or persisting secrets.
  code: `desktop/access-choice.cjs#recommendAccess`
  Scenario: TBD-choose - Local or remote Server
    - WHEN Choose who needs access
    - THEN Only applicable options appear and no network change is authorized
  Scenario: TBD-private - Private access requested
    - WHEN Choose Tailscale Serve
    - THEN External steps explain both devices and verify the HTTPS address without invoking Tailscale
  Scenario: TBD-public - Public access requested
    - WHEN Choose DuckDNS
    - THEN The existing public setup requires explicit consent and keeps credentials outside the wizard
  Scenario: TBD-resume - A manual step is interrupted or verification fails
    - WHEN Return or change the answer
    - THEN Recheck progress without reusing approval, exposing secrets or losing the working route
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- add: docs/promise/usage/access-choice/guide.md
```
