```promise-delta
item: none
cause: delivery
summary: The pairing step measures a locked key's full control path in bytes and refuses, before it prints or writes anything, a path over the platform's measured limit or one it cannot measure.

capability: host-pairing
### Requirements to add
- none
### Requirements to modify
- HPAIR-5 - Pair two boxes in one step, writing each side once
  Body: The pairing step SHALL run on the server box as `ccrc pair connect <ssh-destination> --agent-url <url> [--server-url <url>]`, SHALL refuse a bad form, a missing `--agent-url` among them, with exit 2 before any SSH call, SHALL verify the destination and its host key, generate the token into a private 0600 file, write the pending record holding the token's digest, the agent endpoint and the server origin before either commit, commit the fleet side and then the server side each with a no-clobber rename at 0600, check the status again and then remove the record, SHALL answer 0, 11, 12 or 13 as the status check does, SHALL only verify a pairing that already stands and never rewrite, adopt or rotate it, and SHALL stop with exit 14, printing the operator's command and writing nothing, when a new host key or a locked key needs a terminal, SHALL, for a locked key and before it prints or writes anything, measure in bytes the full socket path the SSH client reports for the pairing master and instead exit 13 with one line, printing no command and writing nothing, when that path is over the platform's measured limit, the platform has no measured limit, or the path cannot be measured, and SHALL use a pairing master only from its checked `~/.ssh` and close that master alone on every outcome.
  code: `ccd/ccrc#cmd_pair`
  Scenario: OVD-S131 - Two installed boxes that are not paired
    - WHEN Run the pairing step
    - THEN It runs in the spec's order, each side is written once at 0600, no record or token file is left, and the status reads paired; a bad form exits 2 with no SSH call, an unreachable box exits 12 and a ws endpoint exits 13, writing nothing
  Scenario: OVD-S132 - A valid pairing made by hand or by the step, or a mismatch
    - WHEN Run the pairing step again
    - THEN A valid pairing is unchanged byte for byte; a mismatch answers 11, names the keys and writes nothing, and a side that appears before a commit is never replaced
  Scenario: OVD-S133 - A host key this box does not know, or a locked SSH key
    - WHEN Run the pairing step, then again once the operator has run the printed command
    - THEN It prints one shell-quoted ssh command that never turns host key checking off, asks nothing, writes nothing and exits 14, and the re-run pairs; for a locked key the command opens one pairing master in the checked ~/.ssh (no agent, no forwarding, 5 minutes idle, with a warning that this user's other processes can use it), which the re-run rides and then closes alone on every outcome; a master it cannot trust answers 13 and a changed host key 12
  Scenario: TBD-pair-ctlpath-limit - A locked key whose full socket path is exactly the platform's limit, 90 bytes on Linux, and one whose path is one byte over it
    - WHEN Run the pairing step for each, then again
    - THEN At the limit it hands off (14) and prints the command; one byte over it exits 13, prints one standard-error line and no command, writes nothing and answers the same again, and the line states the length and the limit, advises a shorter private home path and names no passphrase, key or credential change
  Scenario: TBD-pair-ctlpath-multibyte - Homes with 2-, 3- and 4-byte UTF-8 characters, one with a 90-byte socket path and one with 91, each under 90 characters
    - WHEN Run the pairing step under a UTF-8 locale and under C
    - THEN The 90-byte path hands off and the 91-byte path refuses, in both locales
  Scenario: TBD-pair-ctlpath-expansion - A locked key, and an `ssh -G` answer that exits non-zero, prints no controlpath line or two, or prints a path holding whitespace, % or ~, or in another directory than $HOME/.ssh
    - WHEN Run the pairing step for each
    - THEN Each exits 13 with one line saying the socket path could not be measured and why, states no length, prints no command and writes nothing
  Scenario: TBD-pair-ctlpath-routes - Homes over the limit with an unknown host key, a key that opens with no terminal, and a locked key
    - WHEN Run the pairing step for each
    - THEN The unknown host key hands off (14) unchanged, the key with no terminal pairs over the step's own connection and no pairing master or socket is made, and the locked key refuses (13)
  Scenario: TBD-pair-ctlpath-unmeasured - A platform with no row in the limit table
    - WHEN Run the pairing step with a locked key at a short path, and with an unknown host key
    - THEN The locked key refuses (13) with one line that states the length and says this platform's limit is not yet measured, and the unknown host key hands off (14)
### Requirements to retire
- none

### Docs
- none - The operator manual states the limit per platform, the refusal lines and the remedy in the implementation pull request.
```
