# Kit wave 23 (5a.1): the gateway's twg arm

**Task note** · 2026-12-19 · Run 6455 (PR A) · Plan: `docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md` · Spec:
`docs/superpowers/specs/2026-11-27-kit-design.md` (K17, §5, §5.1) · Earlier note: `docs/superpowers/programs/kit/w5a-twg-measure.md`

## In short

The coordinator approved the plan with ten amendments (mail 68037), and they are folded into the plan. The wave is three
pull requests and one staging run. This run, 6455, is PR A (the server and the console). It lands without staging and
without wave 25. PR B (test box) and PR C (fleet box) are runs of their own under wave 23. All three land Shadow; only the
Live arm of the new row, `kit-gateway-cli`, waits for the staging run.

## For the ledger

- Deviations defined: D-9982 (the server parses argv), D-9983 (the cli service's package is a store package), D-9984 (no
  credential where sessions run: local mode, or an agent link measured `same-host`), D-9985 (the server checks the reviewed
  pin; the test box checks the release), D-9986 (the forwarding command's `PATH` is measured first), D-9987 (staging on the
  test box, not server-side). The block's last two numbers, 9988 and 9989, are unused so far.
- The coordinator raised the seven staging acts (plan, Point 8) as one operator item on 2026-12-19.
- The journal (Decision 9, amended by A5) is a new table, `kit_gateway_calls`, written from the gateway record's one record
  point, with its "legitimately different" reason against the Linear write journal recorded in the plan. Its migration is
  appended at the end of `MIGRATIONS` at build time (A6).
- Measured while folding A1: `node-pty` 1.1.0 always adds `PWD` and `TERM` to its child's environment. The sign-in's pty
  therefore runs the binary through the system's `env` program with `-i` and the seven names, so the binary sees exactly
  condition 1's set. Whether the real `twg login` works without `TERM` is a staging question (§4.1).

## Gaps named for the Live switch item

- A remote-mode server whose agent runs on the same host is refused only when the agent link's host relation measures
  `same-host`. An `unmeasured` relation does not refuse, since `other-host` is never answered yet (A10).

## Where things stand

**Building (PR A)**
- Tasks 1 to 6, then 9. Tasks 7 and 8 wait for wave 25's claim 11498 on `server/src/coord/schema.ts`,
  `server/src/server.ts` and `server/test/box-token-census.test.ts` (A7).
- A8: the node inventory (`GET /api/updates`) is session-gated and has no `ccrc-api` row, so a worker cannot read it; the
  coordinator is asked to confirm the server box and the test box are `linux-x64` before Task 5.

**Later**
- PR B's and PR C's tasks are expanded in their own runs once PR A lands (A9).
