# Deliver the control path limit for host pairing

**Plan** · 2026-12-22 · Spec: [the control path limit](../specs/2026-12-22-host-pairing-control-path-design.md) · [Issue #5568](https://github.com/Synapsium-Labs/overlord/issues/5568)

**Goal:** The pairing step never hands an operator a locked-key command the SSH client cannot open. It measures the full expanded socket path the client will use. Over the platform's measured limit, or when that path cannot be measured, it refuses before it prints or writes anything, and says what to change. Routes that open no pairing master are unchanged.

## Slices

One slice, delivered by its tests PR and then its implementation PR, from `main`, after this spec and plan.

```horkos-slices
slice: pair-control-path
  scenarios: TBD-pair-ctlpath-limit, TBD-pair-ctlpath-multibyte, TBD-pair-ctlpath-expansion, TBD-pair-ctlpath-routes, TBD-pair-ctlpath-unmeasured
```

## Delivery

1. **This spec and plan.** Merge them. They allocate no ids. If the preflight reds the fixture move inside a delivery slice, split it out here as a `correction` slice (tests and pins only, its test passing on head) before the tests PR.
2. **Order.** The tests PR comes after the pair-step implementation has merged, because the slice file modifies the pair-step requirement, which is live only once that implementation's Promise sync lands. Its ids are allocated from updated `main` with the kit's own allocation run, one allocation at a time across the open allocation PRs, never by hand.
3. **The tests PR**, from `main`:
   - The slice file `docs/superpowers/plans/2026-12-22-host-pairing-control-path--pair-control-path.delta.md` modifies the pair-step requirement: its body adds the refusal over the platform's limit and when the socket path cannot be measured, and keeps every scenario it holds, the hand-off scenario's wording unchanged. It adds the five scenarios of the spec's section 5.
   - The short root, in the test helpers: a directory under the real path of the system temporary directory, with a short fixed prefix, registered with the per-run teardown, and its prefix added to the global setup's sweep after a killed run. Never under a work tree.
   - The hand-off test's homes move to the short root. Its scenario, assertions and outcomes stay the same. It first checks that its own control path is at or under the limit, and fails, never skips, naming the base, when that is false.
   - The hand-off fixtures, the moved one included, pin the platform through a stubbed `uname` answering Linux, so the macOS legs run the same Linux row and the hand-off test stays green there before a macOS row exists. These tests are evidence for the Linux row only, wherever they run.
   - The five new tests as strict expected failures. Each fails on base through the half base gets wrong: it hands off over the limit, counts characters, takes the first of two `controlpath` lines, or offers an unmeasured platform the hand-off. Each gives its paths through the fixture's recorded `ssh -G` answer, reaches its length by padding one directory name under the short root, and measures the full socket path as bytes in the test. The refusal tests snapshot both fixture homes before and after, and assert the line's words: the length and limit, or why the path could not be measured; a shorter private home path; no passphrase, key or credential change.
4. **The implementation PR**, from `main`:
   - The limit table in `ccd/ccrc`, with one Linux row (90 bytes) citing its measurement, and no macOS row until that measurement exists.
   - The check on the locked-key arm only: the one `controlpath` line of `ssh -G`, its full byte length under `LC_ALL=C`, the table's row, then hand-off or refusal, all before any print or write. A platform with no row refuses.
   - Fail closed on a missing or ambiguous expansion, as the spec's section 2.1 lists, with a line that says why and states no length.
   - No change to the routes that open no pairing master: a key that opens with no terminal, the unknown host key hand-off, a single-box install, and a hand-made local forward.
   - The interim refusal above 107 bytes goes, replaced by the table.
   - Promise sync turns the five expected failures into tests.
   - The manual states the limit per platform, why Linux's is 90, the refusal lines and the remedy.
   - The pairing step is offered to operators only once this PR has merged.
5. **The macOS measurement**, separately, before any macOS row:
   - A workflow started only by hand (`workflow_dispatch`), on a disposable GitHub-hosted Apple Silicon runner. It is not on the merge path, is no required check, and holds no secret.
   - As the runner's own user, never with `sudo`: it makes a temporary directory, host and user keys for the run, and an SSH server with its own configuration listening on loopback at a high port.
   - With the system's own `ssh`, it opens a pairing master (no agent, no forwarding, strict host key checking against the run's own known-hosts file) from homes padded to every full socket path length from 80 to 104 bytes, measured as bytes, then closes each master.
   - It reports only counts and versions in the job summary: the longest path that opened, the shortest that failed and the client's error there, plus the macOS version, `uname -m` and the OpenSSH version. It records no key and no host name.
   - A Darwin `arm64` row lands in its own PR, citing that run, with a tests PR first if its scenarios need one. Intel macOS stays without a row unless measured the same way.
6. **Kept apart.** The open pair-step implementation is not changed by this plan. It keeps its interim refusal above 107 bytes and edits no pinned test.

## Proof owed

- In CI: the tests above, on Linux and on the macOS legs, as evidence for the Linux row and the refusals.
- On a disposable Linux host: the real client and server at 90 and 91 bytes, and with a multibyte home on each side of the limit, as our own user with networking off and no system socket or home mounted. Only counts and limitations are reported.
- macOS on Apple Silicon: step 5's run, before any macOS row. Until then macOS is refused as unmeasured.

## Deviations found

None yet. Numbers are issued by the allocator, never written by hand.
