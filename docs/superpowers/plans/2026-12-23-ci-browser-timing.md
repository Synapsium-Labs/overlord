# A browser timing check runs alone

[Specification](../specs/2026-12-23-ci-browser-timing-design.md) · [Issue #3589](https://github.com/Synapsium-Labs/overlord/issues/3589) · [Issue #4660](https://github.com/Synapsium-Labs/overlord/issues/4660)

## Slices

```horkos-slices
slice: browser-timing
  scenarios: TBD-browser-alone, TBD-browser-coverage, TBD-browser-fail, TBD-browser-skip, TBD-browser-listed
```

## Delivery

Four steps, each in one path class (specification section 4).

1. **Specification.** Merge this specification and plan under Vision revision 30.
2. **Tests PR.**
   - On refreshed main, once the allocation before it has merged, mint the IDs with the pinned kit. Never number by hand.
   - Add `server/test/browser-timing-isolation.test.ts`, with strict expected failures (`it.fails`) for the five scenarios. The tests read the real browser list and run the real split and judge.
   - Prove that each fails for its own reason without its marker, and would still fail once step 3 is in and no list exists. The failure scenario asserts the queue, where a failed file is retried today.
   - No `.github` file, no `ci-*` test and no file under `pwa/` in this PR.
3. **Mechanism, one update to #5687.** After step 2 merges:
   - `timing.mjs`: a second list path, `pwa/browser/timing-files.json`, and a file rule for each package. The case rules stay.
   - `retry.mjs`: choose the list by package name, not by directory, because the pwa and browser shards share one. The split must reach a listed file when it is given no `--files`.
   - `ci.yml`, browser job: give the split its shard, and deal only the timing files that are not quarantined, so that every shard still gets the whole quarantined list; leave every listed file out of every Test step; add the Timing step and its judge after the retry's, both running also when Test or its retry failed, unless the run was cancelled.
   - `ci-*` guards for each of these, each red on its breakage, against fixtures.
   - Show that, with no list, every browser job runs the same files in the same steps as main, and that the server half behaves as it did when it was reviewed.
   - Leave `slowFirst.ts`, the browser config and every test under `pwa/` alone. No list, no marker edit and no Promise sync.
   - One push, one hosted run and a new independent review. If the run is red, bring the measurements to the operator. No retry and no empty push.
4. **Activation, held for the operator's review.** After step 3 merges:
   - Add `pwa/browser/timing-files.json` with the one file and its two timing cases.
   - Remove only step 2's markers, sync Promise and run preflight.
   - Open the draft, add the `full-ci` label, then close and reopen the PR. A label starts no run and cannot be there before the PR is, and the fast run skips the browser tests.
   - Show that the file ran once, alone, and in no Test step, with both widths' numbers from that hosted run.

Change no limit, no browser test and no console code in any step.
