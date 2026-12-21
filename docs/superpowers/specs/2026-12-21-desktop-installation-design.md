# Install the desktop companion

[Issue #5527](https://github.com/Synapsium-Labs/overlord/issues/5527) · [Vision revision 12](https://github.com/Synapsium-Labs/overlord-vision/pull/25) · [Delivery plan](../plans/2026-12-21-desktop-installation.md)

## Operator experience

A person downloading Overlord can choose an installer for their operating system and processor. After installation they can open Overlord from the usual launcher without finding an extracted folder. Keep the existing portable downloads available. The desktop companion remains a client of a separately managed Overlord server.

| Target | Download and installation | Launch and removal |
| --- | --- | --- |
| Windows x64 | Run the per-user Setup executable without an elevation prompt | Open Overlord from Start and remove it from Installed apps |
| macOS Apple silicon and Intel | Open the disk image and drag Overlord into Applications | Launch the installed app after ejecting the image and move it to Trash to remove it |
| Debian and Ubuntu amd64 | Install the deb using the system package manager with dependency resolution | Use the applications menu and remove the installed package with the package manager |
| Fedora x86_64 | Install the rpm using the system package manager with dependency resolution | Use the applications menu and remove the installed package with the package manager |

These are initial acceptance targets. Offer only combinations actually built and verified. Label each file with the platform, processor, version and verification status. Preserve the existing launcher name, caret icon, application identifier and profile location.

## Boundaries and failure handling

- Use the same reviewed Electron bundle for the installer and portable archive. Keep the current server address validation, separate desktop session, explicit sign-in, tray behavior and opt-in floating companion.
- Installing does not start a server, enable automatic startup, copy browser credentials or add configuration switches. Never package the build machine's profile. Replacing the app preserves the saved origin and existing sign-in protections. Removing the client leaves profile data, unrelated files and the server untouched.
- Do not replace a running instance silently. Ask the user to quit the tray app before replacing files if necessary. Failed packaging must fail the build for that target. Never offer an archive under an installer filename or label an untested target as supported.
- Test builds may be unsigned and must say so. Keep signing credentials out of pull request jobs. Verify publisher signatures, macOS notarization and package integrity before making corresponding trust claims. Never instruct users to disable operating system protections.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: desktop-installation

capability: desktop-installation
title: Install the desktop companion
id prefix: OINS
workspaces: desktop
purpose: Install, launch, upgrade and remove the companion using the tools of the host operating system.
out of scope:
 - Server installation, automatic updates, new sign-in policies and operating system service registration.
manual: usage
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-install | A clean supported system | Install the matching download and discard the source media | The system launcher opens one Overlord app and first setup asks for the server |
| TBD-upgrade | A previous installation with a saved server | Quit, install a newer build, and relaunch | One entry remains, the new version opens the existing profile and the server still controls sign-in |
| TBD-remove | A client and a separate server | Remove the client through the host OS | The app and its launcher entry disappear while the profile, server and unrelated files remain |
| TBD-package | An unsupported target, a failed packaging tool or missing output | Build the downloads | No misleading installer is published and the failure identifies the affected target |

## Where things stand

### Agreed

Use the desktop workflow and retain the portable option. Keep server management separate.

### Waiting on you

No product decision is pending. Verified distribution requires access to the corresponding signing infrastructure.

### Later

Additional architectures and automatic updates are separate decisions.
