---
format: promise-requirement@0.1.0
id: KTWG-8
capability: kit-twg
status: live
---
### Requirement: KTWG-8 - Place the server's public key on the test box

The test box admin lane SHALL take the server's Ed25519 public key as the one optional word `--server-key` (the base64 of its SPKI form) on `connect`, `apply-release` and `repair` only, SHALL send it on ssh's standard input to a program that runs as root, checks its shape and places it as that one line in `server-key.pub` beside the box's settings file, mode 0644, by a temporary file and a rename, SHALL place it before the service restarts on Connect and before the installer runs on Apply release and Repair, SHALL end `pair-failed` or `install-failed` with an earlier key unchanged when it cannot be placed, SHALL leave the key alone on every other act, and the installer's `--unpair` SHALL remove it with the service's token.

code: `ccd/ccrc-testbox-admin#_tba_cx_reapply`

#### Scenario: OVD-S188 - A box with no public key, then one holding an old key
- GIVEN A box with no public key, then one holding an old key
- WHEN Each of Connect, Apply release and Repair carries the server's key
- THEN The key is placed in a file only root can write, and replaces the old one

#### Scenario: OVD-S189 - A connected box where only the server's key has changed
- GIVEN A connected box where only the server's key has changed
- WHEN Repair runs; and an Apply release runs whose installer finds nothing to do
- THEN The new key is placed both times

#### Scenario: OVD-S190 - A box holding the server's key is unpaired
- GIVEN A box holding the server's key
- WHEN It is unpaired
- THEN The key's file is removed with the service's token

#### Scenario: OVD-S191 - A box where the key cannot be written
- GIVEN A box where the key cannot be written
- WHEN Connect runs, then Apply release and Repair
- THEN Connect ends `pair-failed`, the others `install-failed` before the installer runs, and a key placed earlier is unchanged
