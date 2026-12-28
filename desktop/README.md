# Overlord desktop companion

Overlord Desktop opens the console in a separate profile. Installing the app alone leaves Server and Fleet unchanged.

## Guided setup

- **Already have a console?** Enter its HTTPS address or use `http://127.0.0.1:7788/` for a local server on the default port. This also works with an existing split installation.
- **Starting fresh?** Choose **Set up a new installation** to install Server and Fleet together. Use this computer on supported Linux systems or Apple silicon Macs, or use SSH from any desktop platform. Remote setup requires an existing private HTTPS route. Review the [host requirements and recovery steps](../docs/promise/usage/guided-setup/setup.md) before approving changes. Automatic pairing of separate hosts is unavailable.

For an installed host, [choose how to connect](../docs/promise/usage/access-choice/guide.md) and [check console access](../docs/promise/usage/console-address/access.md) before switching addresses.

## Native installer test builds

Use the [installation guide](../docs/promise/usage/desktop-installation/install.md) to choose a per-user Windows Setup executable, macOS disk image, Debian package or Fedora RPM. The [desktop workflow](https://github.com/Synapsium-Labs/overlord/actions/workflows/desktop.yml) builds unsigned test artifacts. Windows and Linux run on desktop PRs. Request macOS explicitly. Versions 0.0.1 and 0.0.2 exercise upgrades on fresh runners. These versions are test fixtures and may repeat across builds.

To build locally, set `OVERLORD_DESKTOP_VERSION` to the intended numeric release version (for example `1.2.3`) and run `npm run package -- --installers` in this directory after `npm ci`. Build on the target OS and architecture. Use NSIS on Windows, hdiutil on macOS or dpkg-deb and rpmbuild on Linux. Package validation checks file format. It does not verify publisher identity. This workflow publishes no release assets.

## Portable launch

Download the archive for your platform and processor from a successful [Desktop launcher build](https://github.com/Synapsium-Labs/overlord/actions/workflows/desktop.yml) on main. GitHub requires sign-in and repository access for build artifacts. Extract the archive. Keep the executable and its supporting files together.

| Platform | Archive | Open |
| --- | --- | --- |
| Windows | `Overlord-win32-<arch>.zip` | `Overlord.exe` |
| macOS | `Overlord-darwin-<arch>.zip` | `Overlord.app` |
| Linux | `Overlord-linux-<arch>.tar.gz` | `./Overlord` from the extracted folder |

These development builds have no publisher signature or macOS notarization. If your system blocks a downloaded build, build locally from reviewed source. Linux needs a compositing window manager and X11 or XWayland for positioning. Transparency and always-on-top behavior depend on the window manager.

To connect to an existing remote console, paste its trusted HTTPS address and choose **Continue to sign in**. The launcher saves only the server origin in its own profile. Check the server name in the title bar before signing in. Press **Ctrl+Shift+O** (on macOS, **Cmd+Shift+O**) to change servers. The launcher has a separate sign-in session. Use an existing passkey offered by your system or the phone option if your passkey is only available through a browser or mobile provider.

To override the saved server for a launch, set `OVERLORD_URL` to its HTTPS address in the launching shell. For example, use `$env:OVERLORD_URL = 'https://overlord.example.org'` in PowerShell or `export OVERLORD_URL=https://overlord.example.org` on Linux and macOS. On macOS launch `./Overlord.app/Contents/MacOS/Overlord` from that shell. Sign in inside the launcher. Its window stays on that origin and other popups and browser permission requests are disabled.

## Float the character

1. Select the character beside the wordmark and choose **Float on desktop**.
2. Drag the character to move it. Click it to hide or show ongoing tasks.
3. Select a task to return to its session. Hover beside the character to reveal the close button, or press Escape while the companion has focus.

Closing a connected console hides it. The floating character stays available if enabled. Select a task, open the launcher again or choose **Show Overlord** from the tray to return. To exit, choose **Quit Overlord** in the tray or application menu, or press Ctrl+Q (Command+Q on macOS) in the console. Floating is opt-in each run. The launcher remembers the position during that run. Task summaries may be visible during screen sharing. Supported browsers offer a standard picture-in-picture window instead.

## App icon

The desktop app and taskbar use the original glowing green caret from the [Phosphor & Ink icons](https://github.com/Synapsium-Labs/overlord/tree/926b3d2d1/pwa/public/icons). Keep this mark independent of the character selected for the floating companion.

## Build and test

From the repository's `desktop` directory on each target system, use Node 22.16 or newer.

```sh
npm ci
npm start
```

Run `npm run package` to build a portable archive for the current OS and processor under `out/`. Packaging uses the system tar on Windows and Linux and ditto on macOS. The Desktop launcher workflow builds Windows and Linux on relevant pull requests. A manual run also builds macOS.

For the smoke test, install dependencies in `server`, `ui`, `pwa` and `desktop`, then run `npm run build` in `pwa`. Run `npm test` here on a graphical desktop. Set `OVERLORD_TEST_PACKAGED=1` after packaging to test the built executable. The test uses a temporary profile and a local fixture to check transparent backgrounds, dragging and navigation.
