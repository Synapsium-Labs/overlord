---
format: promise-requirement@0.1.0
id: KTWG-14
capability: kit-twg
status: live
---
### Requirement: KTWG-14 - Build the terminal module for the box's release

The test box SHALL build `node-pty` from its release's own lockfile as the unprivileged install user, for each new release and each new Node version, and SHALL place the module in that release tree at `node-pty`'s own `build/Release`, refusing a link or a wrong kind of entry anywhere on the way and any name that is not a release tag.

code: `agent/src/testbox/service.ts#TestboxService`, `deploy/testbox/bin/install-post`

#### Scenario: OVD-S211 - A new release tree on the box, then the same tree after a new Node version
- WHEN The box prepares it for staging
- THEN The terminal module is built from that release's lockfile by the unprivileged install user, and placed as root's in `node-pty`'s own `build/Release`

#### Scenario: OVD-S212 - A release tree installed without install scripts, before and after the placement
- WHEN The server's sign-in module is imported from that tree
- THEN It fails to load before, and loads and opens a terminal after

#### Scenario: OVD-S213 - A build that left a link at the file, then at a folder above it, each to something only root may read
- WHEN The placement runs
- THEN It refuses each, and nothing is written to the release tree
