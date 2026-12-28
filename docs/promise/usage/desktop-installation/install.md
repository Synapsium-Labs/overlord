---
capability: desktop-installation
exposure: external
---
# Install Overlord Desktop

Installing or removing the desktop app leaves Server, Fleet and coordinators unchanged. On first launch you can connect to a console or start a separate guided installation.

## Choose a download

Use an installer for your operating system and processor. The desktop workflow produces **unsigned test builds**. They have no verified publisher or macOS notarization. Use a disposable test machine and a trusted build. If the operating system blocks a download, leave its protections enabled. Keep using your browser or an approved build.

| System | Install and start | Remove |
| --- | --- | --- |
| Windows x64 | Run the Setup executable as your usual user. Open Overlord from Start. | Choose Overlord in Settings → Apps → Installed apps and select Uninstall. |
| macOS Apple silicon or Intel | Open the matching disk image, drag Overlord to Applications, eject the image and open the installed copy. | Move Overlord from Applications to Trash. |
| Debian or Ubuntu amd64 | In the download folder run `sudo apt install ./FILE.deb`. Open Overlord from the applications menu. | Run `sudo apt remove overlord-desktop`. |
| Fedora x86_64 | In the download folder run `sudo dnf install ./FILE.rpm`. Open Overlord from the applications menu. | Run `sudo dnf remove overlord-desktop`. |

Replace FILE with the actual downloaded filename. Linux needs a graphical session with X11 or XWayland. A portable zip or tar archive remains available if you prefer an extracted copy.

## First launch

If you already have a console, enter its address and sign in. A local server typically uses `http://127.0.0.1:7788/`. For a remote server use its HTTPS address.

To install Server and Fleet together, choose **Set up a new installation**. Follow the [guided setup instructions](../guided-setup/setup.md) to check the destination before you approve any changes.

- **Together on this computer** uses no SSH. It requires a supported Linux system with user services or an Apple silicon Mac.
- **Together on a remote host** works from all desktop platforms, including Windows and Intel Macs. You need trusted SSH access and a private HTTPS route to the console.
- **On separate hosts** provides guidance only. Use the existing console option once the two hosts are paired.

## Upgrade or remove Desktop

Before upgrading or removing, choose Quit from the tray or app menu. Closing the window can leave the app running. Install the newer package for the same system and processor. On macOS replace the existing app. The saved server and local profile remain in place across upgrades and removal. Sign out first if you are leaving a shared computer.
