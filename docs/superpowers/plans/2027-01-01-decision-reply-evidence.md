# Preserve verified advice across visits

[Issue #5819](https://github.com/Synapsium-Labs/overlord/issues/5819) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2027-01-01-decision-reply-evidence-design.md)

## Slices

```horkos-slices
slice: advice-origin
  scenarios: TBD-advice-origin, TBD-advice-replay
slice: advice-links
  scenarios: TBD-advice-links, TBD-advice-retention
slice: advice-return
  scenarios: TBD-advice-return, TBD-advice-focus
```

## Baseline

On `e4b66de96`, the operator store reads a pickup window in `server/src/operatorModel/store.ts` and persists one reply ID from `shared/operatorMessages.ts`. The rule at line 421 falls back to the newest pickup when no named ID verifies. Nineteen focused cases in `server/test/operator-model-replies.test.ts` passed, including this fallback and its privacy controls. The hook collects candidate IDs from nudges in `ccd/lib/transcript.jq`. A candidate or a verified turn boundary alone cannot establish the decision. The review in `pwa/src/overlord/ThroneModes.tsx` keeps message IDs in memory and reads the last row to track progress.

### Evidence for a reply without tool calls

Across 294 scenarios in `server/test/fixtures/delegation` at that revision, each of 512 main Stop events matched an earlier UserPromptSubmit in the same recording by `session_id` and `prompt_id`. Of those, 271 had no preceding PreToolUse with that key. Thirteen submissions had no main Stop. Of 262 SubagentStop events, 234 shared a submitted key. This supports testing an explicit main hook pair. It says nothing about which question the server delivered to the prompt. In disposable private stores, a named ID without pickup and a pickup from the previous designation term both produced legacy links.

## Before delivery

Fleet reviewed the draft identity contract. Keep `server/src/inject/send.ts` with the restart safeguards owner under #6019. Coordinate with the selection and delivery work in #5819 and the turn evidence in #5810. Fleet owns request routing, acknowledgement and resolution under #6020, #5982 and #5987. Keep this work confined to the operator's private advice. Obtain product plan approval and merge the specification through its own PR. Agree scenario allocation with Fleet for each slice. Use the pinned kit and pin only the delta. Each slice gets a tests PR from updated main, followed by an implementation PR after those tests merge. Preflight each head, review hosted findings separately, run required CI and use the normal queue. Keep the capability unavailable until the server supports both writing and reading the evidence.

### Separate prerequisite for delivery evidence

Fleet confirmed that no current producer can tie an actual delivery to the main submission. After #6019, track and review that producer separately before enabling linked replies. Coordinate `server/src/inject/send.ts` with the restart owner and `ccd/session-hook.sh` with #5810. A decision can still be discussed in ordinary chat while this capability is unavailable.

Before the first keystroke, record a one-time private delivery ID, the complete question set, session incarnation and designation term. The main submission must supply the prompt ID with independent evidence of receiving that delivery. The server must verify that relationship and consume it once. A delivery ID copied into a prompt cannot establish the relationship. Keep the capability off on a missing, duplicated or unreadable association. Correlate identical transport retries without consuming twice. Exercise cancellation before the first key, a refused send, a lost response, replacement of the session and a restart between submission and completion. Do not add raw prompts, tool payloads or decision contents to shared logs.

#### Resuming an unfinished send

Eight disposable cases on the restart draft `eff2054b4` used `operatorMessageNudgeLine`, `resumeRuleOf` and the fake terminal in `server/test/send-before-typing.test.ts`. Repeat on the merged revision before choosing integration points. The existing `beforeTyping` callback alone cannot establish delivery. It runs after the first stash key and does not run at all when the whole line is already present.

| Box at send time | Required evidence and behaviour |
|---|---|
| Empty | Reserve before typing. Recheck the association at Enter and each retry. A refusal before typing sends no keys. |
| Operator draft | Reserve before the first stash key. Preserve the draft on refusal. Stashing or restoring text does not count as submitting the question. |
| Exact line awaiting Enter | Require the original pending association before linking a reply. Recheck it at Enter even if no text is typed. Never issue a second association from a matching line alone. |
| Line disappeared or belongs to another message | Send no keys on this resume attempt. Leave the other text untouched and record no submission. |

Exercise a lost Enter response followed by a retry, with the original submission arriving both before and after the retry. Only a verified main submission may consume the association. Preserve the ordinary chat fallback and the existing safeguards for ambiguous deliveries.

### Integration order agreed with Fleet

Wait for #6019 to merge before selecting a migration number or editing the writer checks. Read `OPERATOR_MODEL_MIGRATIONS` in `server/src/operatorModel/schema.ts` and check how `server/src/operatorModel/db.ts` opens the private store. Its schema version advances independently of the coordination database. Reconcile `server/test/single-definition/writers-map.test.ts` with updated main. Reuse the existing private writers and keep their restrictions on stored operator text, privacy choices and send keys. Keep reply evidence out of the shared database.

Prove compatibility with the existing server, a downgrade after the console saw support and a reconnect with a new term. A client cannot infer support from ordinary chat, a pickup or an older reply ID. In each case retain the original draft or its confirmed receipt, show only the evidence still available and never silently send the question as an ordinary prompt. Keep the decision open and require a fresh choice before any new send.

## Record the origin

1. Map authoritative decision sources alongside `fleetReview.ts`. Pair each supported kind with a current and a superseded example. Read flagged requests and explicitly revisioned open Fleet items from their authoritative stores. Compare equal IDs across kinds, term changes during a send and replaced revisions. Exercise distinct changed and unreadable responses. Prove no linking of approvals, session questions, usage limits, review caps or items lacking an explicit revision, even when a timestamp appears unique. Use synthetic records only.
2. Exercise the real prompt route, private store and existing send deduplication. Drop responses before and after recording. Repeat a key with changed source kind, ID, revision, privacy, operator or destination, then send identical text deliberately with a fresh key. Prove one receipt per intended send, one queued notification, no orphan on rollback and no decision action. Prove a downgrade between capability discovery and posting sends nothing on either route. Check a reused key across sessions and both directions between advice and plain chat. Exercise changes beyond the cap, masking collisions, a settlement phrase and an expired receipt. Keep existing unlinked-client cases. Exercise a forged display context, secret, value and operator-only items, multiline questions and masking that changes length. Check both the actual prompt and the question displayed on return. Verify no hidden source data or generated preamble appears under the operator’s name.
3. Add checked advice identity at the existing prompt boundary and private insert. Keep the record and link atomic, respect serialisation by the source owner and fail closed when that owner cannot establish freshness. Recheck the private database migration and older reader behaviour.

## Verify links

1. First establish a reviewed, implementable origin for a tool-free reply independent of nudge text. Verify a copied nudge from a real earlier delivery and a spooled Stop resent after a term change with the current identity both stay unmatched. Coordinate any required hook change with #5810 and review its scope, workspaces and Promise coverage separately before code. Trace a synthetic named question from its server delivery through the hook and reply record. Require corroboration for each candidate from the authoritative delivery record and the specific turn. If the existing path cannot establish provenance, withhold the link and agree the missing evidence with Fleet before enabling it. Never parse generated prose or assume a reply answers everything picked up.
   - For each supported harness, prove a main submission and its matching main completion, including a turn without tools. Keep the original session UUID, designation term, prompt identity and final entry identity through delayed reporting. Never reconstruct the origin from the current sender on retry. Require an independent record binding the delivery to that submission. Temporal proximity and a prompt ID alone cannot prove delivery.
   - Exercise a SubagentStop sharing the main key, an interrupted submission followed by a fresh prompt, absent or repeated IDs, an ordinary prompt containing the same nudge and a retry naming a different question. Use the early acknowledgement path in `server/src/operatorModel/nudgeLane.ts` before typing and during a send. Complete an unrelated prompt in the same session before the question reaches its real turn. Acknowledgement, late pickup and the next valid main hook pair must each fail to link that unrelated reply. Verify no partial or unrelated answer appears under the decision. Preserve the original reply and privacy rules on identical replay. Require equivalent independent evidence before supporting another harness.
2. Pair two questions with an earlier reply arriving last. Exercise a complete same-revision set, mixed revisions, a mismatched question term with matching reply and delivery terms, a wrong session, unknown or cut IDs, duplicate reports, pickup-only linkage and a carried private result. Verify ordinary privacy behaviour in the legacy tests unchanged. Remove each check in isolation to prove the new cases detect it.
3. Write the full set of verified question IDs and the completeness flag atomically with the private reply. Verify an incomplete set and a legacy `inReplyTo` alone grant no attribution. Project only permitted links through bounded readers. Exercise reply pagination, event replay, retention, downgrade and reopen. Simulate a missing endpoint in a disposable fixture. The research wipe does not apply to these conversation rows. Keep deletion and retention policy unchanged. Compare private readers and authorised wire output, including old rows and missing pages. Remove access to one of a shared answer's questions and verify no remaining question reveals that answer inline. Verify the same evidence through the real composed server before enabling linked sends.

## Return to the discussion

1. Compose the confirmed links and per-question progress in the existing review. Keep the first delivery's selection, privacy, queue and retry behaviour. Use the existing event refresh and prove zero background polling or implicit sends. Verify capability absence, failure, stale results, a missing row and recovery after reconnect.
2. In both skins exercise a fresh load, a lost receipt on A followed by success on B, two interleaved sends, a long answer arriving while caught up, mixed decisions, an older page and a late answer during navigation. Check a short phone with the keyboard visible, a 1440 px desktop and a 2560 px widescreen. Verify focus, scroll anchoring, reduced motion, screen reader announcement, one-tap jump and return. Present browser renders before the UI merge.
3. Verify a synthetic question through the actual composed service to its verified answer after remount. Confirm the original decision remains open. Separately coordinate Fleet's end-to-end decision action evidence. Keep live controls unchanged.
