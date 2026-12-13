# Effortless install, wave 13 `launchd-1`: launchd on a Mac reached over ssh

Run 5902, wave 13 of 14 (ticket `proof-launchd-1`). The plan is
[`docs/superpowers/plans/2026-12-13-effortless-install-w13-macos-launchd.md`](../../plans/2026-12-13-effortless-install-w13-macos-launchd.md),
bound by the plan index's Global constraints. Deviations D-9638 to D-9641 were issued to this run; the ones used are defined
in the plan.

## What this wave fixes

Wave 11's full run 49028440390 reached the Apple silicon installer through a real ssh login, and the service step failed:
`launchctl bootstrap` into `user/<uid>` answered `5: Input/output error` twice (D-9600). Wave 11's review also found that
nothing records the domain a job was started in (D-9618), and the macOS legs were made advisory until this wave (D-9602).

## The dispatches of `install-e2e.yml` on this branch

| # | run | tip | what it ran | Apple silicon result | what it showed |
|---|---|---|---|---|---|
| 1 | 49136099552 | `7c00f5795e` | the temporary probe, Intel left out | _pending_ | _pending_ |

## The cause

_Pending dispatch 1._

## D-9618: recorded, not booted out in both

Each box records `user` in `~/.ccrc/launchd-domain` when launchd accepts a job into `user/<uid>`. `_svc_bootstrap` is the
one writer and the one place `launchctl bootstrap` runs, and `_svc_domain` reads the record first, with builtins. A
`gui/<uid>` box writes nothing. The plan's task 3 gives the argument.

## Local runs

_Pending._
