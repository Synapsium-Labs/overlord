```promise-delta
item: none
cause: delivery
summary: Place the server's public key on the test box over the admin lane's own ssh, on Connect, Apply release and Repair, whole or not at all, and only where the fleet box announces the field.

capability: kit-twg
title: Atlassian through its own CLI
id prefix: KTWG
workspaces: agent, server, shared, pwa, deploy, ccd
purpose: Let sessions use Jira and Confluence through a pinned Atlassian CLI that only the server signs in to, after the test box has checked the release and a staging run has passed.
out of scope:
 - Arming the gateway row, the forwarding command on the fleet box, and files in or out of a call.
manual: none - The Kit page carries the steps in its own words, and the manual's Kit section is updated by the slice that ships each one.
### Requirements to add
- TBD-server-key-placed - Place the server's public key on the test box
  Body: The test box admin lane SHALL take the server's Ed25519 public key as the one optional word `--server-key` (the base64 of its SPKI form) on `connect`, `apply-release` and `repair` only, SHALL send it on ssh's standard input to a program that runs as root, checks its shape and places it as that one line in `server-key.pub` beside the box's settings file, mode 0644, by a temporary file and a rename, SHALL place it before the service restarts on Connect and before the installer runs on Apply release and Repair, SHALL end `pair-failed` or `install-failed` with an earlier key unchanged when it cannot be placed, SHALL leave the key alone on every other act, and the installer's `--unpair` SHALL remove it with the service's token.
  code: `ccd/ccrc-testbox-admin#_tba_cx_reapply`
  Scenario: TBD-boxkey-place - A box with no public key, then one holding an old key
    - GIVEN A box with no public key, then one holding an old key
    - WHEN Each of Connect, Apply release and Repair carries the server's key
    - THEN The key is placed in a file only root can write, and replaces the old one
  Scenario: TBD-boxkey-unchanged - A connected box where only the server's key has changed
    - GIVEN A connected box where only the server's key has changed
    - WHEN Repair runs; and an Apply release runs whose installer finds nothing to do
    - THEN The new key is placed both times
  Scenario: TBD-boxkey-unpair - A box holding the server's key is unpaired
    - GIVEN A box holding the server's key
    - WHEN It is unpaired
    - THEN The key's file is removed with the service's token
  Scenario: TBD-boxkey-failed - A box where the key cannot be written
    - GIVEN A box where the key cannot be written
    - WHEN Connect runs, then Apply release and Repair
    - THEN Connect ends `pair-failed`, the others `install-failed` before the installer runs, and a key placed earlier is unchanged
- TBD-server-key-sent - Send the server's own key, and only where the fleet box takes it
  Body: The server SHALL fill the field `serverKey` of Connect, Apply release and Repair from its own approval signing key, SHALL refuse a request that names the field with nothing run, and SHALL send it only while the fleet box's `ccd caps` announces `testbox-server-key-v1`, so an older admin lane runs the three acts as before.
  code: `server/src/testboxAdmin.ts#registerTestboxAdminRoutes`
  Scenario: TBD-boxkey-keep - A placed key outlives a settings edit and a request that names a key
    - GIVEN A box holding a key
    - WHEN A box settings edit runs, or a request names a key itself
    - THEN The placed key is unchanged, and the request is refused
  Scenario: TBD-boxkey-older - A fleet box whose admin lane does not know the field
    - GIVEN A fleet box whose admin lane does not know the field
    - WHEN Connect, Apply release and Repair run
    - THEN Each works, and the field was not sent
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The Kit page and the test box card carry the words, and no prose page of the Promise covers them yet.
```
