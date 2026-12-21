# Explain a failed Overlord start

[Specification](../specs/2026-12-21-overlord-launch-check-diagnosis-design.md) · [Issue #5570](https://github.com/Synapsium-Labs/overlord/issues/5570)

## Slices

```horkos-slices
slice: hold-reason
  scenarios: TBD-failed-check, TBD-unknown-cause, TBD-older-hold, TBD-safe-words
slice: hold-recheck
  scenarios: TBD-recheck
```

## Delivery

1. Merge this specification under Vision revision 18.
2. Establish passing controls first, on disposable fixtures only:
   - today's verdict for a clean start, a start with no built-in lists, a start with account extras, and a start with an unlisted name;
   - that a hold names its start, and that the start's loads report is kept;
   - that Clear the hold is unchanged;
   - that the profile still excludes account extras.
3. **Slice `hold-reason`, tests PR.** On refreshed main, allocate Promise IDs with the pinned kit. Add strict expected failures for the four scenarios, including a redaction test with hostile inputs (paths, hashes, credential-shaped strings, instruction contents). Prove they fail without the markers, verify no ID conflicts, and run preflight.
4. **Slice `hold-reason`, implementation PR.** After the tests merge:
   - add the additive failed-checks record through the hold's one writer, with a migration that older rows read as "not recorded";
   - redact through one reader;
   - render the date and the checks in the account card;
   - give the unmeasured stop its distinct words.

   Remove only this slice's markers, sync Promise and run preflight.
5. **Slice `hold-recheck`, tests PR then implementation PR**, the same way. The door is read-only and session-gated. A test proves that no hold, setting or account row changes.
6. Run the hold, verdict, account card, words and route suites, plus TypeScript and a production build, all through the test slice.
7. Require the hosted checks and the merge queue. After release, the operator runs the re-check on the live holds and decides on each clear. Nothing in this plan clears a hold, renews the Overlord or changes the launch profile.
