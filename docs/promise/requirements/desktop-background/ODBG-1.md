---
format: promise-requirement@0.1.0
id: ODBG-1
capability: desktop-background
status: live
---
### Requirement: ODBG-1 - Keep the native console available after close

The native console SHALL hide on ordinary close, preserve an enabled floating character, restore the same window on demand and exit cleanly on Quit.

code: `desktop/main.cjs#start`

#### Scenario: OVD-S52 - An enabled companion and open console
- WHEN Close the native console twice with a restore between
- THEN One character and the same session remain available

#### Scenario: OVD-S53 - A hidden console
- WHEN Choose a task or relaunch the same profile
- THEN The existing console appears and task selection opens its session

#### Scenario: OVD-S54 - A hidden or visible console
- WHEN Quit or end the operating system session
- THEN Both surfaces and the process exit without relaunch

#### Scenario: OVD-S55 - Floating is disabled and the tray is unavailable
- WHEN Close and reopen the launcher
- THEN No character appears and Quit is reachable
