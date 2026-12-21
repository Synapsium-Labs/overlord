<!-- horkos:bindings begin 0.50.0 -->
## Horkos bindings (release 0.50.0)

These bindings take precedence over the workflow's defaults for this repository.

- **Artifact paths:** specs in `docs/superpowers/specs`, plans in `docs/superpowers/plans`, the Promise under `docs/promise`.
- **Git host and integration branch:** PR 1 at the plan-approved gate; each slice's tests PR, then its implementation PR, from main; merges through GitHub only, never locally. Keep waiting PRs up to date with main; Horkos never pushes.
- **Work item:** the tracked item is the stage-1 artifact. Intent files and the alternative intent path are off. The status comment links the check and, for PR 1, the spec viewer. In a lane that names no item through its normal artifact, add the supported `Horkos-Item:` pointer; older pinned checks use their existing item-naming route instead.
- **Policy skills:** the Horkos kit's checklist.
- **Deterministic controls:** `horkos preflight`.
- **One rule:** any change users can see goes through a spec PR.
- **The Promise duties:**
  - for a delivery slice, after its tests PR merges, run `horkos promise sync --spec <spec file> --slice-file <its slice file> --base main --repo <repo name>` on the implementation branch, using the updated main as base; if the slice file's delta names an item, append `--item-uuid <item UUID>`, otherwise omit that option;
    - for a `correction` or `starting` slice, which has no implementation PR, run it instead on the tests PR's branch before that PR merges, with `--base` naming that branch, so the tests PR carries the generated update: `horkos promise sync --spec <spec file> --slice-file <its slice file> --base <tests PR branch> --repo <repo name>`; apply the same item-UUID rule;
  - never edit the register or the change log by hand;
  - pin only this delta's IDs;
  - write the prose docs the delta lists;
  - keep the branch after PR 1;
  - a spec change means a new PR 1;
  - the QA register section is off.
<!-- horkos:bindings end -->
