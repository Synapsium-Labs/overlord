```promise-delta
item: none
cause: delivery
summary: A restart can name the conversation it was checked for. The host ends that one only, and says only what it has read back.

capability: renewal-checks
### Requirements to add
- TBD-guarded-restart - Restart only the conversation that was checked
  Body: A restart that names a conversation SHALL end it only when the registry and the live process's own record both name it, under a lock that every writer of the name takes, and SHALL otherwise refuse with its reason and leave the session, its unit, its journal and its registry entry as they were. Every restart into a new conversation, and every restart that names one, SHALL report success, or a name that was put back, only after it has read the registry and seen it; otherwise it SHALL write nothing more and say that the outcome is not known, and SHALL tell a caller that named a conversation never to try again.
  code: `ccd/ccd#cmd_hibernate`
  Scenario: TBD-restart-named-conversation - An idle session runs the conversation the caller names
    - WHEN The guarded restart runs
    - THEN That conversation ends, one new conversation starts, and the restart reports success
  Scenario: TBD-restart-plain-resumed - An idle session runs the conversation the caller names, and is to be resumed
    - WHEN The guarded restart runs without `--fresh`
    - THEN That conversation is woken again, and the restart reports success without a receipt and without claiming one
  Scenario: TBD-restart-other-refused - The session moved to another conversation after the caller checked it, in the registry or in the live process
    - WHEN The guarded restart runs
    - THEN It is refused, and the session, its unit, its journal and its registry entry are unchanged
  Scenario: TBD-restart-record-unproven - The live process's record names another process, carries an older start time, carries one that is not a string, has none, or is cut short
    - WHEN The guarded restart runs
    - THEN It is refused as unread, and nothing is stopped or started
  Scenario: TBD-restart-lock-refused - Another process holds the session's conversation lock for longer than the wait
    - WHEN The guarded restart runs
    - THEN It is refused as locked, and nothing is touched
  Scenario: TBD-restart-old-supervisor - The session has no supervisor, or its supervisor was started before the update, or is not shown to be running the updated code
    - WHEN The guarded restart runs
    - THEN It is refused as locked, and nothing is touched
  Scenario: TBD-restart-name-moved - The new conversation was started, and the registry then names another one
    - WHEN The restart gives its answer
    - THEN It reports neither success nor a put-back, changes nothing more, and tells a guarded caller never to try again
  Scenario: TBD-restart-put-back-unproven - The new conversation has no receipt, or its wake failed, and the old name, the old account or the sleep cannot be proven back
    - WHEN The restart gives its answer
    - THEN It does not say that the old name is back, and tells a guarded caller never to try again
  Scenario: TBD-restart-back-retry - The new conversation has no receipt, and the old name was read back
    - WHEN The restart gives its answer
    - THEN It says that the registry names the old conversation again, does not say that it runs, and the caller may try again
  Scenario: TBD-restart-back-asleep - The wake failed, and the old name was read back with the session asleep
    - WHEN The restart gives its answer
    - THEN It says that the old conversation is back and asleep, and the renewal ends with no second try
- TBD-name-kept - Keep the newest name of a session's conversation
  Body: Every writer of a session's conversation name SHALL write only while it holds the session's lock and the name, and the source it read the new name from, are still what it decided on. A creation that cannot take the lock or write the name SHALL take back what it made itself, SHALL leave everything else in place and named, and SHALL work when the same command is run again.
  code: `ccd/ccd#_sync_uuid`, `ccd/ccd#cmd_ws_add`, `ccd/ccd#cmd_start`
  Scenario: TBD-late-writer-skips - A supervisor tick is delayed while it reads, and the session's name or the tick's source changes meanwhile
    - WHEN The tick goes on
    - THEN It writes nothing and keeps no operator choice, and the newer name stands
  Scenario: TBD-create-refused-retries - A new workspace, or a new session, is refused because its conversation lock is held
    - WHEN The lock is released and the same command runs again
    - THEN It succeeds, and the session starts once
  Scenario: TBD-create-undone - The name of a new workspace, or of a new session, cannot be written after the rest was made
    - WHEN The command gives its answer
    - THEN What this call made is gone, nothing it did not make is touched, and the same command succeeds once the cause is gone
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Live renewal stays off, and no screen or operator act changes.
```
