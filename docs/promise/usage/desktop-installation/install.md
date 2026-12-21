---
capability: desktop-installation
exposure: external
---
# Install Overlord Desktop

Desktop connects to an existing Overlord console. It does not install or remove Server, Fleet or a coordinator.

## Choose a download

Use an installer for your operating system and processor. The desktop workflow produces **unsigned test builds**. They have no verified publisher or macOS notarization. Use a disposable test machine and a trusted build. If the operating system blocks a download, leave its protections enabled. Keep using your browser or an approved build.

| System | Install and start | Remove |
| --- | --- | --- |
| Windows x64 | Run the Setup executable as your usual user. Open Overlord from Start. | Choose Overlord in Settings → Apps → Installed apps and select Uninstall. |
| macOS Apple silicon or Intel | Open the matching disk image, drag Overlord to Applications, eject the image and open the installed copy. | Move Overlord from Applications to Trash. |
| Debian or Ubuntu amd64 | In the download folder run `sudo apt install ./FILE.deb`. Open Overlord from the applications menu. | Run `sudo apt remove overlord-desktop`. |
| Fedora x86_64 | In the download folder run `sudo dnf install ./FILE.rpm`. Open Overlord from the applications menu. | Run `sudo dnf remove overlord-desktop`. |

Replace FILE with the actual downloaded filename. Linux needs a graphical session with X11 or XWayland. A portable zip or tar archive remains available if you prefer an extracted copy.

## Connect and upgrade

Enter your console address on first launch and sign in normally. A local server typically uses `http://127.0.0.1:7788/`. For a remote server use its HTTPS address.

Before upgrading or removing, choose Quit from the tray or app menu. Closing the window can leave the app running. Install the newer package for the same system and processor. On macOS replace the existing app. The saved server and local profile remain in place across upgrades and removal. Sign out first if you are leaving a shared computer.
