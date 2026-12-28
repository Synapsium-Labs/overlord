```promise-delta
item: none
cause: delivery
summary: Signing out of the Atlassian CLI waits for the calls in flight, leaves no process behind, and removes nothing while one will not end.

capability: kit-twg
### Requirements to add
- TBD-signout-order - Sign out only once every call has ended
  Body: Sign-out SHALL refuse new calls with `twg-busy`, SHALL let the calls in flight finish or stop them with their whole process group at the run bound, and only then SHALL run `logout` and remove the slot's `config` and `cache`; while a process will not end it SHALL answer `twg-busy`, run no `logout` and remove no file, and it SHALL be possible to press it again.
  code: `server/src/kit/twgRoutes.ts#registerKitTwgRoutes`
  Scenario: TBD-signout-inflight - A call in flight
    - WHEN The operator signs out
    - THEN New calls refuse twg-busy, the call finishes or is stopped, logout runs, then the files are removed
  Scenario: TBD-signout-stuck - A process that will not end
    - WHEN The operator signs out
    - THEN It answers twg-busy and removes no file
- TBD-login-gone - Count a sign-in as gone only with its whole group
  Body: A sign-in SHALL count as gone only when its whole process group is gone, and one that ended by itself and left a process in its group SHALL have that process stopped before `logout` runs.
  code: `server/src/kit/twgSession.ts#makeTwgSignIn`
  Scenario: TBD-login-group - A sign-in whose leader exited and left a child
    - WHEN The operator signs out
    - THEN The child is stopped before logout runs
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Sign-out keeps its one button and its words on the Kit page.
```
