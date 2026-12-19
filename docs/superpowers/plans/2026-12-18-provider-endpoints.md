# Start the Overlord Promise with provider endpoints

[Specification](../specs/2026-12-18-provider-endpoints-design.md)

The first review fixes the scope and examples. The next review records
what already ships. Neither changes how Overlord handles a URL.

## Slices

```horkos-slices
slice: validation
  scenarios: TBD-normalize, TBD-local, TBD-insecure, TBD-credentials, TBD-query, TBD-fragment, TBD-invalid
```

## Tasks

- [ ] Review the seven examples against the table in
  `server/test/fixtures/baseUrlCases.ts`. Check the ID allocation against
  main again if a competing baseline lands. Keep the approved spec frozen.
- [ ] After the spec merges, branch from the updated main. Write the examples into
  `2026-12-18-provider-endpoints--validation.delta.md` beside this plan.
  Generate IDs for the slice, then generate the
  starting register and change log with Horkos Promise sync against the
  approved spec. Review the generated capability and requirement under
  `docs/promise/requirements/provider-endpoints/`.
- [ ] Pin the generated requirement above `BASE_URL_OK` in
  `shared/base-url.mjs`. Pin the seven scenario IDs above the table-driven
  test in `server/test/base-url.test.ts`. Check that each named input still
  has a row and that the assertion compares the full result.
- [ ] Run `npx vitest run test/base-url.test.ts` from `server/`, then run
  Horkos lint, Promise round-trip and preflight. Confirm the tests pass
  on the branch. Reject any executable change in this starting PR.
- [ ] Check the server, agent and PWA test results and the PWA build.
  Keep the existing merge gates while Horkos reports on the trial.
  If generation or coverage fails, hold the starting PR and resolve the
  finding before extending the register.

## Coverage after the trial

The first requirement covers one function. A workspace listed in its
capability still needs a review of the behavior outside that function.
Inventory the remaining shared contracts, server routes, agent actions,
PWA flows, UI components and command-line tools against their tests and
manual pages. For each capability, record the owner, code bounds, concrete
examples and gaps. Give untested behavior a test before claiming coverage.
Review deployment and CI controls separately from product behavior.

## Deviations found

None in the endpoint behavior reviewed for this baseline.
