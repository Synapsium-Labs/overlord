```promise-delta
item: none
cause: delivery
summary: Keep the current native session and enabled companion available until explicit quit.

capability: desktop-background
title: Keep the native console available after close
id prefix: ODBG
workspaces: desktop
purpose: Keep the current native session and enabled companion available until explicit quit.
manual: none - No new installation steps or external configuration.
### Requirements to add
- TBD-experience - Keep the native console available after close
  Body: The native console SHALL hide on ordinary close, preserve an enabled floating character, restore the same window on demand and exit cleanly on Quit.
  code: `desktop/main.cjs#start`
  Scenario: TBD-hide - An enabled companion and open console
    - WHEN Close the native console twice with a restore between
    - THEN One character and the same session remain available
  Scenario: TBD-restore - A hidden console
    - WHEN Choose a task or relaunch the same profile
    - THEN The existing console appears and task selection opens its session
  Scenario: TBD-quit - A hidden or visible console
    - WHEN Quit or end the operating system session
    - THEN Both surfaces and the process exit without relaunch
  Scenario: TBD-trayless - Floating is disabled and the tray is unavailable
    - WHEN Close and reopen the launcher
    - THEN No character appears and Quit is reachable
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
