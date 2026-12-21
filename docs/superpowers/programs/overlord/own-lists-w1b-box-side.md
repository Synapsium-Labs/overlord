# Own lists W1b: the wire and the pure readers

Overlord programme, wave 386, run 6054, ticket `own-lists-w1b-box-side` (epic `follow-ups`). Spec
[`2026-12-14-overlord-own-lists-capture-design.md`](../../specs/2026-12-14-overlord-own-lists-capture-design.md), its
wave 1, split by the coordinator's call 5706: this wave builds the wire and the pure readers; W1c builds the box's runner.
Base: main `6033fbbe4d` (W1a, #5044). No deviation number was taken: the wave's allocated block (named in its brief) stays
unused, and every departure below is named by slug.

## What was built

- **`shared/ownListsResult.ts`** (L0, C3). The own-lists result, its four words (`listed`, `unclean`, `plugin-name`,
  `unmeasured`), its eight evidence checks (spec section 3's checks 1 to 5, check 4 split into `process-env` and
  `process-argv`), the role vocabulary and the result's one reader, `readOwnListsCaptureResult`.
  - The role vocabulary, `OWN_LISTS_ROLES` and `isOwnListsRole`, is derived from `FLEET_ROLES`: the roles with a launch
    surface. Today those are `overlord` and `researcher`.
  - The result declares a 16-hex `version` field and a 64-hex `digest`. W1c computes the version from the inputs it owns.
  - The one plugin rule is `isPluginShapedName`.
  - The reader refuses a `listed` result unless every check is present once and clean, the lists are sorted and unique
    and within the caps, and no skill is plugin-shaped.
- **`shared/ownListsTranscript.ts`** (L0, C3). `ownListsOfTranscript`, the TypeScript twin of `start_loads` for skills
  and agents over a capture's whole transcript. It also reads `builtInTypes`, `pluginSkills` (the plugin-shaped skills)
  and `pluginAgentTypes` (every delta's `builtInPluginTypes`, all deltas, not only the folded ones) for W1c's
  `plugin-name` refusal. Without the main-thread request marker, or for a shape it does not know, it reads `unmeasured`,
  never an empty list.
- **The parity suite** (`server/test/own-lists-transcript-parity.test.ts`). It runs the real `ccd/lib/transcript.jq`
  module, copied into the suite's temp directory, against the TypeScript reader over the four start-loads fixtures and 19
  edited transcripts (`server/test/ownListsTranscriptCases.ts`), and requires equal skills and agents. A non-vacuity case
  requires at least eight distinct answers.
- **The wire, additive** (`FLEET_PROTO` unchanged). The recipe `own-lists` with the role word `role` runs through these
  places:
  - `CaptureRecipe`, `CaptureSubmit` and `CaptureAnswer` (`ownLists`);
  - `readCaptureSubmit` and `readCaptureAnswer`;
  - `TestboxCaptureReq`, `TestboxCaptureReply` and `readTestboxCaptureReply`;
  - `validateReq` and `handleReq`;
  - `callBoxCapture` and `captureTestbox`;
  - the desk (`ownLists()`, its own field, and the drive);
  - the service's per-recipe gate.

  The role is used only inside the one `capture.submit` frame: it reaches no spawn, path, argv or environment.
  `agent/CLAUDE.md` gains the one sentence naming the field.
- **What an own-lists submission is answered in this wave** (the brief asked which answer). The test service refuses it
  at the frame ("own-lists is not a recipe this box runs"), so the fleet agent's op answers `not-taken` with
  `ownLists: null`, the same as a box that predates the recipe. A desk handed one directly answers `queued`, then
  `refused` `no-runner`, and never calls `runner.run`. W1c wires the runner and sets the runner's `ownLists`.

## Corrections and how each was met

| Correction | How it was met |
|---|---|
| m6: own-lists pairs the recipe with the role word, not `part` | `validateReq`, `readCaptureSubmit` and the op refuse `part` with own-lists and `role` with delivery, frames or no recipe. The box-side guards that refused a recipe with no part now take the role instead for own-lists. |
| m7: an older box's answer to the new recipe | A modelled older box, whose frame reader refuses the unknown `role` key and closes with a policy refusal, makes the op answer `not-taken` with `ownLists: null` (`agent/test/testbox-capture-own-lists.test.ts`). The server's `answerOf` arm: see `answerof-arm-with-wave-2` below. |
| m8: red-on-mutation cases, this wave's share | Measured; see Mutants. |
| m9: each `shared/` header names its ring and context | Both new files open with "Ring L0, context C3 (Session Conversation)". |
| Review 6046 F2 | The headers of `compaction.ts` and `launch-profiles-file.test.ts` now say the row reads the `compactInstructions` column directly. One new case pins `compactInstructionsFor` equal to the committed file's `compactText` for every role. |
| Review 6046 F3, first half | The self-comparing assertion is gone. In its place: the hashed text is the row's own JSON and a newline, and the server's `launchRowOf` is the shared composer by identity. The literal digest pins are unchanged. F3's other half (in `continuity-launch-profile.test.ts`) is C1's. |

## Mutants, each measured red with the guard removed or changed, then restored

- **`readOwnListsCaptureResult`:**
  - the plugin-shaped-skill check;
  - the every-check-clean check on `listed`;
  - exact keys loosened;
  - the role check.
- **`ownListsOfTranscript` against the parity suite (TypeScript side):**
  - the first listing instead of the last;
  - the sidechain filter dropped;
  - folding from the first initial delta;
  - sorting in UTF-16 order;
  - removing only the first occurrence;
  - the window being every row;
  - any request taken as the marker.
- **`ownListsOfTranscript` against its unit suite:**
  - no marker answering lists;
  - an unknown `names` shape answering a list;
  - an unknown `addedTypes` shape answering a list;
  - `pluginSkills` emptied;
  - `pluginAgentTypes` emptied.
- **The jq side, planted in the suite's temp copy only** (the committed suite carries no mutant seam):
  - `$sk` from the first listing;
  - the sidechain filter dropped;
  - `$ai` from the first initial delta;
  - the last marker;
  - an empty removal.
- **`validateReq`:**
  - `isOwnListsRole` dropped;
  - `part` beside own-lists admitted;
  - `role` beside delivery or frames admitted;
  - `role` with no recipe admitted;
  - the extra-field check widened.
- **The wire:**
  - the service's own-lists gate deleted;
  - the op's role-echo check disabled;
  - the desk's own-lists refusal disabled;
  - the `readCaptureAnswer` own-lists-beside-another-recipe guard;
  - `readCaptureSubmit`'s role check;
  - the build-trust reply reader's `ownLists` refusal.
- **Review 6046:** `compactInstructionsFor` drifting from the file (F2), and a forked copy of the composer (F3).

## Departures, by slug

| Slug | What and why |
|---|---|
| `answerof-arm-with-wave-2` | No `server/src` line changed. The server's port keeps its narrow `'delivery' \| 'frames'` recipe parameter, so widening the shared types broke no server arm. The brief asked for a server arm only to keep the compile. m7's `answerOf` arm and the remote arm's `bad-request` to `not-taken` mapping for own-lists land with wave 2, when the port widens and a lane first sends the recipe. |
| `plugin-rule-is-any-colon` | A skill name containing `:` reads as plugin-shaped (M8 measured `<plugin>:<name>`). This fails closed: a colon-named built-in skill would be refused `plugin-name`, never listed. The rule applies to skills only. Agent types use `builtInPluginTypes`. |
| `skillcount-not-required` | The spec's "may also require `skillCount == names.length`" is not taken. The jq reader does not check it, and the parity suite requires equal answers. |
| `result-echoes-the-recipe` | The result carries `recipe: 'own-lists'`, as the delivery result carries its recipe, so the reader can refuse another recipe's result. |
| `lone-surrogate-read-differs` | jq's `turn_row` rewrites a line with a lone surrogate escape (`unsurrogate`), and `JSON.parse` keeps it as is. The two readers differ only for a name holding such an escape. The parity suite does not cover it. |
| `parity-cases-in-a-shared-helper` | The 19 edited transcripts live in `server/test/ownListsTranscriptCases.ts`, which both transcript suites read. No new fixture files. |
| `own-lists-reader-cases-in-a-new-file` | The server-side reader cases for the frames and the reply are in `server/test/own-lists-capture-frames.test.ts`. The frames reader suite changed only its recipe-map assertion. |
| `deadline-suite-red-in-a-plus-tmpdir` | `agent/test/testbox-capture-deadline.test.ts` fails 7 cases when the session's `TMPDIR` holds a `+`. It fails identically on the base commit, so this is environmental. It is green with another temp root. |
| `no-mutant-set-for-c1` | No mutant set or floor entry was wanted from C1's files this wave. |
| `testbox-pins-holder` | The new agent suite plants the fleet host's test box settings, as the frames op's suite does, so `server/test/testbox-pins.test.ts` lists it among its capture holders. The first fast run caught this; it was not in the guard batch run before the push. |

## Waves left for own lists after this one: 3 to 4

1. **W1c, the box's runner:**
   - the renderer and its `ccd` parity;
   - the argv field and its grammar;
   - the digest echo;
   - the clean checks before, during and after;
   - the drive and the read (this wave's `ownListsOfTranscript`);
   - the recipe version;
   - the `plugin-name` refusal over a real read;
   - the runner's `ownLists`, which lifts the service gate.
2. **W2, the server side:**
   - the table, its store and the L1 decider;
   - the lane pass;
   - the builds read;
   - the port's widening;
   - the `answerOf` and remote `not-taken` arms (`answerof-arm-with-wave-2`).

   It may run beside W1c.
3. **W3, the reader switch:** one helper, and the constant deleted.
4. **W4, only if the first Start after W3 shows extra skill names** (spec section 6).
