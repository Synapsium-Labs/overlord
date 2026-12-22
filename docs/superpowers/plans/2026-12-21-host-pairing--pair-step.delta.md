```promise-delta
item: none
cause: delivery
summary: Pair a server box and a fleet box in one installer step that writes each side once with no clobber, resumes an interrupted step only on proof, hands a new host key or a locked key to the operator's terminal, and lets a first fleet install run unpaired.

capability: host-pairing
title: Pair a separate fleet box with its server box
id prefix: HPAIR
workspaces: ccd
purpose: Pair a server box with a separate fleet box in one installer step, and report the pairing's state read-only.
out of scope:
 - Rotating the token, pairing more than one fleet box with one server and network provisioning.
manual: none - The operator manual documents the pairing verbs, their status words and exit codes.
### Requirements to add
- TBD-pair-step - Pair two boxes in one step, writing each side once
  Body: The pairing step SHALL run on the server box as `ccrc pair connect <ssh-destination> --agent-url <url> [--server-url <url>]`, SHALL refuse a bad form, a missing `--agent-url` among them, with exit 2 before any SSH call, SHALL verify the destination and its host key, generate the token into a private 0600 file, write the pending record holding the token's digest, the agent endpoint and the server origin before either commit, commit the fleet side and then the server side each with a no-clobber rename at 0600, check the status again and then remove the record, SHALL answer 0, 11, 12 or 13 as the status check does, SHALL only verify a pairing that already stands and never rewrite, adopt or rotate it, and SHALL stop with exit 14, printing the operator's command and writing nothing, when a new host key or a locked key needs a terminal.
  code: `ccd/ccrc#cmd_pair`
  Scenario: TBD-pair-first - Two installed boxes that are not paired
    - WHEN Run the pairing step
    - THEN It runs in the spec's order, each side is written once at 0600, no record or token file is left, and the status reads paired; a bad form exits 2 with no SSH call, an unreachable box exits 12 and a ws endpoint exits 13, writing nothing
  Scenario: TBD-pair-keep - A valid pairing made by hand or by the step, or a mismatch
    - WHEN Run the pairing step again
    - THEN A valid pairing is unchanged byte for byte; a mismatch answers 11, names the keys and writes nothing, and a side that appears before a commit is never replaced
  Scenario: TBD-pair-handoff - A host key this box does not know, or a locked SSH key
    - WHEN Run the pairing step, then again once the operator has run the printed command
    - THEN It prints an ssh command that never turns host key checking off, asks nothing, writes nothing and exits 14, and the re-run pairs; a changed host key answers 12
- TBD-pair-token-private - Keep the token out of every channel
  Body: The pairing step and the status check SHALL never type, print, log, pass as an argument, put in a child process's environment or send on standard input the token, under an inherited environment that exports the names they read or traces the shell, and a settings export SHALL never carry it.
  code: `ccd/ccrc#cmd_pair`
  Scenario: TBD-pair-secret - Any run of the step or the check, under an inherited environment that exports and traces
    - WHEN Inspect output, logs, arguments, child environments, standard input and a settings export
    - THEN The token appears in none of them
- TBD-pair-proof - Resume an interrupted step only on proof
  Body: A re-run of the pairing step SHALL continue an interrupted step only when the pending record is readable, names the destination and host key verified now and the endpoints this run is given, the token file's digest matches it and every committed side carries its pairing id and token, SHALL then commit only what is missing with the recorded token, or only remove the record, SHALL discard a token file with no record and start again, SHALL answer 11 and write nothing for a readable side or record it cannot account for, and 13 and write nothing for one it cannot read, and the status check SHALL report `interrupted` as record-only or one-side.
  code: `ccd/ccrc#_pair_status`
  Scenario: TBD-pair-resume - A step interrupted after one commit, for the same verified pair of hosts
    - WHEN Run the status check, then the step again, and repeat after a second interruption
    - THEN The status reads exactly {"status":"not-paired","interrupted":"one-side"}, only the missing side is committed with the same token, nothing is overwritten or rotated, and the status reads paired
  Scenario: TBD-pair-resume-none - A step interrupted after the pending record, before either commit
    - WHEN Run the status check, then the step again
    - THEN The status reads exactly {"status":"not-paired","interrupted":"record-only"}, both sides are committed with the recorded token, and a token file with no record is discarded and the step starts again
  Scenario: TBD-pair-resume-elsewhere - A proven interrupted transaction re-run with another agent endpoint or server origin
    - WHEN Run the step again
    - THEN It answers 11 and writes nothing on either box
  Scenario: TBD-pair-cleanup - A step interrupted after both commits, before the record is removed
    - WHEN Run the status check, then the step
    - THEN The status reads exactly {"status":"paired"}, and the step only removes the record, rewriting neither side
  Scenario: TBD-pair-unknown-side - A readable side with no pending record, or a record with another pairing id, host key, destination or digest
    - WHEN Run the pairing step
    - THEN It answers 11, writes nothing on either box and reaches no agent
  Scenario: TBD-pair-unreadable-side - A side or the pending record that cannot be read, torn or empty
    - WHEN Run the status check, then the step
    - THEN The status answers exactly unmeasured (13), and the step exits 13 and writes nothing
- TBD-pair-unpaired - Install a fleet box unpaired
  Body: A first `--role fleet` install SHALL ask for no token and write none, SHALL place an agent unit that starts without one, and an agent with no committed pairing SHALL stay up and answer no fleet frame to any connection until a pairing is committed.
  code: `ccd/ccrc#_inst_agent_env`
  Scenario: TBD-pair-fleet-install - A first --role fleet install with no terminal
    - WHEN Install, then run the pairing step on the server box
    - THEN No token is asked for or written, the fleet box reads not-paired until the step writes it, then paired
  Scenario: TBD-pair-unpaired-agent - A fleet box installed with no pairing committed
    - WHEN Connect to its agent with no token, a wrong one or an empty one, then start it with the committed pairing
    - THEN The unpaired agent stays up and answers no fleet frame, and once paired it answers the committed token ready
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The operator manual documents the pairing step, its exits and the hand-off in the implementation pull request.
```
