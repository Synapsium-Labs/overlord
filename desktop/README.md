# Overlord desktop companion

The optional Windows launcher opens an Overlord console in its own Electron profile. Use an Overlord server running the PWA from this revision. The browser version keeps its regular picture-in-picture window.

From this directory with Node 22.16+ installed, run the following in PowerShell.

```powershell
npm.cmd ci
npm.cmd start
```

The default console is http://127.0.0.1:7788/. To use another trusted server, set `$env:OVERLORD_URL` to its HTTPS address before starting. Sign in inside the launcher. Its window stays on that origin and other popups and browser permission requests are disabled.

1. Select the character beside the wordmark and choose **Float on desktop**.
2. Drag the character to reposition the transparent window. Click it to hide or show activity.
3. Select a task to return to its session. Hover beside the character to reveal the close button, or press Escape while the companion has focus.

Minimize the console to keep the companion above other apps. Closing the console closes the companion too. The launcher keeps its position for the current run. Task summaries can be visible during screen sharing.

## Smoke test

Install dependencies in `server`, `ui`, `pwa` and `desktop` and build the PWA. Run `npm.cmd test` here on a Windows desktop. The test launches Electron with a temporary profile against a local fixture and checks transparency, dragging and click navigation.
