```promise-delta
item: none
cause: delivery
summary: Install and remove the desktop companion using the host operating system.

capability: desktop-installation
title: Install the desktop companion
id prefix: OINS
workspaces: desktop
purpose: Install, launch, upgrade and remove the companion using the tools of the host operating system.
out of scope:
 - Server installation, automatic updates, new sign-in policies and operating system service registration.
### Requirements to add
- TBD-desktop - Install the desktop companion
  Body: The desktop distribution SHALL offer verified target-specific installer formats alongside portable builds, preserve the profile across upgrades and remove only client files on uninstall.
  code: `desktop/installation.cjs#installationPlan`
  Scenario: TBD-install - A clean supported system
    - WHEN Install the matching download and discard the source media
    - THEN The system launcher opens one Overlord app and first setup asks for the server
  Scenario: TBD-upgrade - A previous installation with a saved server
    - WHEN Quit, install a newer build, and relaunch
    - THEN One entry remains, the new version opens the existing profile and the server still controls sign-in
  Scenario: TBD-remove - A client and a separate server
    - WHEN Remove the client through the host OS
    - THEN The app and its launcher entry disappear while the profile, server and unrelated files remain
  Scenario: TBD-package - An unsupported target, a failed packaging tool or missing output
    - WHEN Build the downloads
    - THEN No misleading installer is published and the failure identifies the affected target
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- add: docs/promise/usage/desktop-installation/install.md
```
