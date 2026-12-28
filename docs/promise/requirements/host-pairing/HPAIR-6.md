---
format: promise-requirement@0.1.0
id: HPAIR-6
capability: host-pairing
status: live
---
### Requirement: HPAIR-6 - Keep the token out of every channel

The pairing step and the status check SHALL never type, print, log, pass as an argument, put in a child process's environment or send on standard input the token, under an inherited environment that exports the names they read or traces the shell, and a settings export SHALL never carry it.

code: `ccd/ccrc#cmd_pair`

#### Scenario: OVD-S134 - Any run of the step or the check, under an inherited environment that exports and traces
- WHEN Inspect output, logs, arguments, child environments, standard input and a settings export
- THEN The token appears in none of them
