```promise-delta
item: none
cause: delivery
summary: Record which launch check failed with each account hold and show it with its date, in safe words.

capability: launch-check-diagnosis
title: Explain a failed Overlord start
id prefix: OLCD
workspaces: pwa, server
purpose: Show which launch check failed, when, and whether it would still fail, without revealing secrets.
out of scope:
 - Clearing holds, the launch profile and its policy, accounts and credentials, and capturing Claude Code builds.
manual: none - The words are the console's own and add no new operator act.
### Requirements to add
- TBD-hold-reason - Say which launch check failed and since when
  Body: The server SHALL record the failed launch checks with the account hold they place, and the console SHALL show the hold's date and those checks in safe words. A stop on a build with no measured built-in lists SHALL be named as a cause distinct from an account fault.
  code: `server/src/continuity/accountHolds.ts#holdAccount`
  Scenario: TBD-failed-check - An Overlord start fails a property from the account
    - WHEN The account is held
    - THEN The hold records the failed checks, and the console shows its date and the checks in safe words
  Scenario: TBD-unknown-cause - A start's build has no measured built-in lists
    - WHEN The start stops
    - THEN No account is held, and the stop names the build and the unmeasured lists, distinct from an account fault
  Scenario: TBD-older-hold - A hold written before this change
    - WHEN The console shows it
    - THEN It shows the hold's date and "check not recorded", never a guessed check
  Scenario: TBD-safe-words - A finding carries a path, a hash, a credential-shaped string or file contents
    - WHEN It is recorded or shown
    - THEN Only the check name, a fixed reason word and permitted names appear
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The words are the console's own and add no new operator act.
```
