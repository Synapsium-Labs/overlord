# Kit wave 23 (5a.1): the gateway's twg arm

**Task note** · 2026-12-19 · Run 6455 · Plan: `docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md` · Spec:
`docs/superpowers/specs/2026-11-27-kit-design.md` (K17, §5, §5.1) · Earlier note: `docs/superpowers/programs/kit/w5a-twg-measure.md`

## In short

This round is the plan only; no code has been written. The plan settles the brief's ten points and asks the coordinator to
rule on ten decisions. It splits the wave into three pull requests and one staging run: PR A (server and console) lands
without staging and without wave 25; PR B (test box) after wave 25 and PR A; PR C (fleet box) after PR B. All three land
Shadow. Only the Live arm of the new row, `kit-gateway-cli`, waits for the staging run.

## For the ledger

- Deviations defined: D-9982 (the server parses argv), D-9983 (the cli service's package is a store package), D-9984 (no
  credential on a server in local mode), D-9985 (the server checks the reviewed pin; the test box checks the release), D-9986
  (the forwarding command's `PATH` is measured first). The block's last three numbers, 9987 to 9989, are unused so far.
- The operator item for staging (plan, Point 8) lists seven operator acts: a scratch site, a test-only account, its
  ordinary access, approving the device code as that account, the read-only permission change between two runs, the
  transcript-upload setting read, and the revocation check afterwards.
- A `coord.db` migration number is asked for the journal table (Decision 9), after wave 25's.

## Where things stand

**Waiting on the coordinator**
- The ten decisions and the plan as a whole.

**Later**
- PR B's and PR C's tasks are expanded in their own runs once PR A lands.
