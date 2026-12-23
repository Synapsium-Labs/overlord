# Kit wave 23, PR B: the twg arm's test box half

**Task note** · 2026-12-23 · Run 6552 (PR 1: the spec and the plan) · Spec:
`docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md` · Plan: `docs/superpowers/plans/2026-12-23-kit-twg-test-box.md` ·
Earlier notes: `docs/superpowers/programs/kit/kit-w23-twg-arm.md`, `docs/superpowers/programs/kit/w5a-twg-measure.md`

## In short

PR 1 is documents only. It settles how the test box checks the pinned `twg` release, records its contract, captures the
package and runs staging, and it places every item PR A left open in one of five slices. Four slices can land before staging
has passed. Nothing is armed.

## For the ledger

- Deviations defined, each in the plan: D-10052 (the version is a content id), D-10053 (the name is `ccrc-twg@twg-release`), D-10054
  (the vendor binary has a user and units of its own), D-10055 (the service's own admission holds the box, not the drain
  lease), D-10056 (the checked binary runs at capture, with no network), D-10057 (`bin/twg` joins with PR C) and D-10058 (the
  cursor is tightened before staging). The block's last number, 10059, is returned unused.
- Ruling A4's open question is answered: a job of the box's own cannot hold the drain lease, because the request is a file
  only root writes (`agent/src/testbox/drain.ts`).
- The manifest id moves to `twg-manifest-2` in slice 1. Nothing was staged under the first, so nothing is lost.
- PR A's three review reports are gone with their workspaces (mail 70704). Task 12b and PR A's note carry every item, and the
  plan's slice 2 fixes review 6549's one minor, the `GONE_MS` comment.

- The plan takes the spec's file stem (`2026-12-23-kit-twg-test-box`), because Horkos's preflight refuses any other. The same
  preflight refuses this note's place in PR 1 (`pr1-files-invalid`). It is kept, as the brief asks: without it the same tree
  reads green.

## New for the operator, beside the item of 2026-12-19

- A Jira work item the test account may not see (spec section 6, act 4).
- The test box's new network openings (act 5).
- The test account needs to create, comment on and move a work item, not only read (act 3). The run makes each of the three
  writes once, because Live would run them.
- The scratch space needs a page with a child page and a comment (act 1).

## Judged, not measured

- `api.atlassian.com` as the host Jira and Confluence calls use, and `teamwork-graph.atlassian.com` as the release origin. The
  first staging run and slice 1 settle them.
- That seeding `twg`'s cached policy file produces the upgrade refusal with no extra variable.
- The 5 and 30 minute bounds.

## Where things stand

**Done**
- The spec, the plan and this note.

**Waiting**
- The coordinator's approval of the plan. No slice starts before it.

**Later**
- Each slice is a tests run and an implementation run of its own, dispatched fresh. The branch is kept after PR 1.
