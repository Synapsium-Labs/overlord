# Explain a failed Overlord start

[Issue #5570](https://github.com/Synapsium-Labs/overlord/issues/5570) · [Delivery plan](../plans/2026-12-21-overlord-launch-check-diagnosis.md) · Related: [Renew now for the Overlord](2026-12-21-overlord-renew-control-design.md)

## In short

When an Overlord start fails its launch check, the console says only "Held: launch profile unmet". It doesn't say which check failed, when the hold was placed, or whether the cause still stands. This design records the failed check with each hold and shows it, with its date, using safe words: never a path, a digest, file contents, the names of unexpected extras or a raw detail, in the console or in server logs. It keeps a build with no measured built-in lists apart from an account fault, and points to the existing test-box guidance only. It adds a read-only re-check that tells the operator whether a standing hold's start would still fail today. Holds stay until the operator clears them; nothing here clears one, changes the launch profile or touches an account.

## 1. Evidence

These are measured on 2026-12-21. The fixtures and the transcript-based rebuild are recorded on issue #5570.

| Fact | How it was measured |
|---|---|
| The launch profile already keeps the account's own skills, hooks, instructions and tool servers out of an Overlord start | The latest start's loads report, rebuilt from its transcript and run through the real check |
| A start whose Claude Code build has no measured built-in lists reads `skills` and `agents` as unmeasured. It stops, but no account is held. | Disposable fixtures at v0.0.1897, v0.0.1898 and `main` |
| Before v0.0.1898, a clean start on a signed-in account held its account. From v0.0.1898 on, only names that no list covers do. | The same fixtures, and a sweep of 16 releases |
| A hold stores only its lane, cause, start, time and clearing. The failing property exists only in a server log line. | `server/src/continuity/accountHolds.ts`, `server/src/coord/schema.ts` |
| Each start's loads report is kept, keyed by its start (`continuity_start_loads`), and every hold names its start | `server/src/coord/schema.ts` |
| The console renders the hold's cause only. It uses `heldAt` as a key, never as a shown date. | `AccountFactsCard.tsx`, `holdLineOf`, and the operator's signed-in read |

Why the fifteen standing holds were placed is **not yet verified**. A server release before v0.0.1898 on the day they were placed would explain them, but that is inference. Slice 2 is how the operator verifies it.

## 2. Design

The check already computes a verdict per property. This design keeps that verdict with the hold and shows it through one redacting reader.

```mermaid
flowchart TD
  A[An Overlord start reports what it loaded] --> B[The launch check: a verdict per property]
  B -->|every property holds| C[The start goes on]
  B -->|a property failed from the account| D[Hold the account and record the failed checks]
  B -->|a property unmeasured| E[Stop with no hold, naming why it is unknown]
  D --> F[Console: held since a date, which check failed, in safe words]
  E --> G[Console: the build has no measured built-in lists, not an account fault]
  F --> H[Re-check now: read only]
  H -->|would still fail| I[Hold stays]
  H -->|would pass today| J[Hold stays, marked ready for the operator to clear]
  H -->|report missing or unreadable| K[Hold stays, marked cannot tell]
```

*Figure 1. From a start's report to what the operator sees. No arrow clears a hold.*

| Decision | Choice | Why |
|---|---|---|
| What a hold records | The failed properties, each with a fixed reason word only. It never records the names of unexpected extras, a file path, a hash or digest, an instruction file's location, file contents or any raw detail of the check. The record is additive and has one writer, the hold's existing writer. | Rule PD-EXPERIENCE-CONTROL r2: the operator sees which check failed without revealing secrets. Corrected 2026-12-21 (ruling 1429): the first text also kept the unexpected names. |
| Holds written before this change | Show their date and "check not recorded". Never guess a property for them. | An older row has no record, and a guess would be a second, wrong writer. |
| What the console shows | "Held since <date>: <check> failed (<reason>)", in the same safe words as the record. The cause words stay as they are. | Today the date and the property are both missing. |
| Server log lines | The launch check's log lines use the same safe words: the check name and its fixed reason word. No path, unexpected-extra name, digest or raw detail. | Today a failed check logs its raw details. The log is read by people too, so it follows the record's rule (ruling 1429). |
| An unmeasured stop | The stop names the Claude Code build and the check that could not be measured, as a cause distinct from an account fault. It then gives only the test-box step that is available, as two cases, and never offers an action that does not exist; it offers no re-check, because an unmeasured stop places no hold and the re-check reads standing holds only. **The build is listed under Test box builds:** it names the step the test box already offers there (Capture again acts only on a build whose capture failed or was given up). **The build has no entry:** it says that the build must first appear under Test box builds, and names no other step. Either way it changes no capture or trust. | The fixtures show this case never holds an account, and the operator must be able to tell the two apart. Corrected 2026-12-21 (ruling 1429): the first text named no remedy. Corrected again 2026-12-22 (the operator): the stop offers only the available step, and positive re-check coverage belongs to the `hold-recheck` slice, for an existing hold. The test box has no supported step for a build with no entry, as measured on 2026-12-21, so none is invented. |
| Re-check | A read-only, session-gated door re-runs each standing hold's stored start report through today's check. It answers `still-fails`, `passes-now` or `cannot-tell`, with the redacted properties. It writes nothing. | This verifies historic causes with a supported read, as the operator asked. "Passes now" is evidence for the operator's clear, never a clear. |
| Clearing | Unchanged: only the operator's existing Clear the hold. | The operator keeps the holds until each cause is verified resolved. |
| Isolation | Unchanged. No new config directory. | The profile already excludes account extras, as measured. |

Out of scope:
- clearing holds;
- the launch profile and its policy;
- accounts and credentials;
- any change to trusting or capturing Claude Code builds;
- the renewal control (#5569).

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: launch-check-diagnosis

capability: launch-check-diagnosis
title: Explain a failed Overlord start
id prefix: OLCD
workspaces: pwa, server
purpose: Show which launch check failed, when, and whether it would still fail, without revealing secrets.
out of scope:
 - Clearing holds, the launch profile and its policy, accounts and credentials, and capturing Claude Code builds.
manual: none - The words are the console's own and add no new operator act.
```

## Acceptance examples

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-failed-check | An Overlord start fails a property from the account | The account is held | The hold records the failed checks, and the console shows its date and the checks in safe words |
| TBD-unknown-cause | A start's build has no measured built-in lists | The start stops | No account is held. The stop names the build and the missing check, distinct from an account fault, and gives the existing test-box guidance: the test box's own step for a listed build, or, for a build with no entry, that it must first be listed. It names no other step, and nothing about capture or trust changes. |
| TBD-older-hold | A hold written before this change | The console shows it | It shows the hold's date and "check not recorded", never a guessed check |
| TBD-safe-words | A finding carries a path, a hash or digest, a credential-shaped string, file contents or the names of unexpected extras | It is recorded, shown or logged | Only the check name and a fixed reason word appear |
| TBD-recheck | Standing holds with stored, missing or unreadable start reports | The operator re-checks | Each answers still fails, passes now or cannot tell, and no hold or setting changes |

## Where things stand

### Agreed

- Keep the current isolation; no new config directory (the operator, 2026-12-21).
- Keep every hold until its cause is verified resolved.
- Make no change to live credentials, accounts or launch policy.
- Vision revision 18 states the outcome.
- **Ruling 1429 (the operator, 2026-12-21)**, recorded by this correction:
  - An unmeasured stop uses the existing supported test-box guidance only. There is no change to capture or trust, and no step is invented for a build with no entry.
  - The re-check stays read-only for existing holds, and missing or insufficient evidence answers "cannot tell".
  - Records, the console and server log lines use safe words only: no paths, no names of unexpected extras, no digests and no raw details.
- **The operator, 2026-12-22, on the slice boundary:**
  - The current unmeasured stop gives only the available test-box step, and is pinned never to offer an action that does not exist.
  - An unmeasured stop alone creates no hold.
  - Positive coverage of the re-check belongs to the later `hold-recheck` slice, where there is an existing hold.
  - An unmeasured check is shown and logged by its name, the build and a fixed word, with no report id, read error or path.

### Waiting on you

Nothing is waiting. Ruling 1429 settled how built-in lists are handled for a build only the Overlord runs: existing test-box guidance only, and no change to capture or trust.

### Later

- A disposable-account rerun of the historic starts, after slice 2 ships.
- Renew now for the Overlord (#5569), once this launch issue is resolved.
