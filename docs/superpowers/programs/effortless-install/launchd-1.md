# Effortless install, wave 13 `launchd-1`: launchd on a Mac reached over ssh

Run 5902, wave 13 of 14 (ticket `proof-launchd-1`). The plan is
[`docs/superpowers/plans/2026-12-13-effortless-install-w13-macos-launchd.md`](../../plans/2026-12-13-effortless-install-w13-macos-launchd.md),
bound by the plan index's Global constraints. A block of four deviation numbers was issued to this run; the three used,
D-9638, D-9639 and D-9640, are defined in the plan.

## What this wave fixes

Wave 11's full run 49028440390 reached the Apple silicon installer through a real ssh login, and the service step failed:
`launchctl bootstrap` into `user/<uid>` answered `5: Input/output error` twice (D-9600). Wave 11's review also found that
nothing records the domain a job was started in (D-9618), and the macOS legs were made advisory until this wave (D-9602).

## The dispatches of `install-e2e.yml` on this branch

| # | run | tip | what it ran | Apple silicon result | what it showed |
|---|---|---|---|---|---|
| 1 | 49136099552 | `7c00f5795e` | the temporary probe, Intel left out | red at the drive step, as expected: the probe step reported, then the unfixed install failed as in wave 11 | the cause, below |
| 2 | 49138952327 | `3278102ba5` | the fix, the real workflow, Intel back | red, one step later | the job bootstrapped into `user/502` and stayed up; drive checks a to d passed; timed run 138.3 s; the final doctor failed `secrets-backup-excluded` (D-9640). Every Linux leg and `times` green; Intel red (D-9601, advisory) |

## The cause

Dispatch 1 ran a temporary probe as the fresh user over the leg's ssh login. That session's `launchctl managername` is
`Background`; `print gui/502` answers 125 and `print user/502` shows `session = Background`. Into `user/502`, launchd
refused (rc 5, the wave 11 error) a job file with no session key, with `ProcessType` Background only, with
`LimitLoadToSessionType` Aqua, and with the product's own keys; it accepted, and ran, the same file with
`LimitLoadToSessionType` `Background`, with the array of Aqua and Background, and the product's keys plus `Background`.
Root saw the same. Every bootstrap into `gui/502` answered 125. So `user/<uid>` takes only a job that names the Background
session, and the product named none (D-9638). The fix writes `Background` alone for a `user/<uid>` box, never the array,
so a later desktop login does not start a second copy in `gui/<uid>`.

Dispatch 2, the first run past the service step, then met the next thing on a fresh Mac: the secret directory is made
after the install, by the console's server, and nothing excluded it from Time Machine (D-9640, plan task 6).

## D-9618: recorded, not booted out in both

Each box records `user` in `~/.ccrc/launchd-domain` when launchd accepts a job into `user/<uid>`. `_svc_bootstrap` is the
one writer and the one place `launchctl bootstrap` runs, and `_svc_domain` reads the record first, with builtins. A
`gui/<uid>` box writes nothing. The plan's task 3 gives the argument.

## Local runs

_Pending._
