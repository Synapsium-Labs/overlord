---
format: promise-requirement@0.1.0
id: OINS-1
capability: desktop-installation
status: live
---
### Requirement: OINS-1 - Install the desktop companion

The desktop distribution SHALL offer verified target-specific installer formats alongside portable builds, preserve the profile across upgrades and remove only client files on uninstall.

code: `desktop/installation.cjs#installationPlan`

#### Scenario: OVD-S73 - A clean supported system
- WHEN Install the matching download and discard the source media
- THEN The system launcher opens one Overlord app and first setup asks for the server

#### Scenario: OVD-S74 - A previous installation with a saved server
- WHEN Quit, install a newer build, and relaunch
- THEN One entry remains, the new version opens the existing profile and the server still controls sign-in

#### Scenario: OVD-S75 - A client and a separate server
- WHEN Remove the client through the host OS
- THEN The app and its launcher entry disappear while the profile, server and unrelated files remain

#### Scenario: OVD-S76 - An unsupported target, a failed packaging tool or missing output
- WHEN Build the downloads
- THEN No misleading installer is published and the failure identifies the affected target
