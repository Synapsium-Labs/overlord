# Keep the native console available after close

[Issue #5436](https://github.com/Synapsium-Labs/overlord/issues/5436) · [Delivery plan](../plans/2026-12-20-desktop-background.md)

## In short

Closing the connected console currently destroys the window that owns the companion. Intercept an ordinary close on that console and hide it. Leave the existing renderer, server profile and subscriptions in place. Never enable floating implicitly. Keep the transparent companion interactive and preserve position.

## Controls and lifecycle

Expose Show Overlord and Quit Overlord through the native tray or menu bar. Keep Quit available from the console using native controls and the platform shortcut. Explain background operation on first close. Handle a missing tray by keeping a reliable relaunch path. Restore the same window on application activation, repeat launch for the same profile or task selection. Show before focus, including when minimized. Reuse existing task navigation and restrict it to the existing authorized sender.

Quit must enter an exit state before closing windows. Destroy the tray and companion and release the instance lock. Keep system termination, sign-out, startup errors, cancellation of setup and explicit server change effective. No browser interception, automatic startup, new remote bridge, credential transfer or background polling.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: desktop-background

capability: desktop-background
title: Keep the native console available after close
id prefix: ODBG
workspaces: desktop
purpose: Keep the current native session and enabled companion available until explicit quit.
manual: none - No new installation steps or external configuration.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-hide | An enabled companion and open console | Close the native console twice with a restore between | One character and the same session remain available |
| TBD-restore | A hidden console | Choose a task or relaunch the same profile | The existing console appears and task selection opens its session |
| TBD-quit | A hidden or visible console | Quit or end the operating system session | Both surfaces and the process exit without relaunch |
| TBD-trayless | Floating is disabled and the tray is unavailable | Close and reopen the launcher | No character appears and Quit is reachable |

## Where things stand

### Agreed

Keep the current native session and enabled companion available until explicit quit.

### Waiting on you

No further product scope decision is pending.

### Later

Keep unrelated surfaces outside this slice.
