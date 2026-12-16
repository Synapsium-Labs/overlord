# Own lists W1c: the box's runner for the own-lists recipe

Overlord programme, wave 387, run 6078, ticket `own-lists-w1c-box-runner` (epic `follow-ups`). Spec
[`2026-12-14-overlord-own-lists-capture-design.md`](../../specs/2026-12-14-overlord-own-lists-capture-design.md), its
wave 1, second half (the coordinator's call 5706 split it; W1b's note,
[`own-lists-w1b-box-side.md`](own-lists-w1b-box-side.md), built the wire and the pure readers). Base: main `363d3530ea`
(#5062). No deviation number was taken: the wave's allocated block stays unused, and every departure below is named by
slug.

## What was built

- **`shared/ownListsLaunch.ts`** (new; Ring L0, context C3). Pure data and rules the box's launch is built from:
  - `renderLaunchRow`, the TypeScript twin of `ccd/ccd`'s `PROFILE_ROW_JQ` for a capture (`sf=1`, no auto-memory route
    word, no compaction window). It refuses exactly where the jq errors, and renders the merged `--settings` value (to the
    byte), the environment words and the flag words. `jqMerge` is the one owner of jq's `*` merge rule, and the box's
    composition reuses it.
  - The recipe's named additions (`OWN_LISTS_SWITCHES`, `OWN_LISTS_ADDED_NAMES`), the tmux markers
    (`OWN_LISTS_TMUX_MARKERS`), and the clean checks' named places (`OWN_LISTS_MANAGED_PATHS`,
    `OWN_LISTS_PARENT_SOURCES`, `OWN_LISTS_CONFIG_FILE`, `OWN_LISTS_AFTER_EXIT_ENTRIES`).
  - `ownListsArgvRefusal`, the one argv word grammar (spec 4.2): a flag word of `[A-Za-z0-9,._-]+`; the `--agents` and
    `--settings` values JSON objects with no quote and no control character; no word ending `;`. Its answers over a fixed
    probe table are `ownListsArgvFingerprint`.
- **The renderer's parity** (`server/test/own-lists-render-parity.test.ts`). It cuts `PROFILE_ROW_JQ` out of `ccd/ccd`
  as text, runs it with jq over every surfaced role's row and ten edited rows, and requires equal settings bytes,
  environment words, flag line and remote-control word, and the same refusals.
- **The argv field** (`agent/src/testbox/captureRunner.ts`). `CaptureLaunchSpec.argv` is required; build trust,
  delivery and frames pass `[]`. `capturePaneCommand(binary, argv)` answers `/usr/bin/env`, the build, then the argv
  words, with no shell, and throws before any tmux call when the shared grammar refuses a word. `LaunchedBuild.pid` is
  the build's process as tmux printed it.
- **The clean checks** (`agent/src/testbox/captureOwnListsChecks.ts`, new). One pure decider per check of the eight
  `OWN_LISTS_CHECKS`, and thin readers over the `OwnListsFs` seam (lstat semantics; `/etc` and `/proc` read under one
  system root). Every check fails closed: a failed read, an absent folder, a link where a directory is expected, a pid
  of none or a bound passed all answer not clean.
- **The shared readers' corrections and the recipe version** (`shared/ownListsResult.ts`, `shared/ownListsTranscript.ts`):
  see the corrections table. `ownListsRecipeVersion` (16 lowercase hex) is two FNV-1a seeds over one JSON text of the
  clean-check list, the additions, the markers, the named places and the argv rule's fingerprint, reusing
  `fnv1a` from the leaf `shared/recipeHash.ts` (it lived in `shared/framesCapture.ts` until the final fix wave, which moved
  it so the console's bundle, which imports the result module, never reaches the frames recipe's drafts and reducer; see
  the departure `fnv1a-moved-to-a-leaf`), in the idiom of `shared/deliveryCapture.ts#deliveryRecipeVersionOf`. Wave 2 binds
  the name, which stays in `shared/ownListsResult.ts`.
- **The digest echo, the composition, the drive and the read** (`agent/src/testbox/captureOwnLists.ts` and
  `captureOwnListsRun.ts`, new; the own-lists branch of `CaptureRunner.run`).
  - The digest is the box's own sha256 of `shared/launchRow.ts#launchRowTextOf(role)`. Its parity suite
    (`server/test/own-lists-digest-parity.test.ts`) requires it equal to the server's `launchDigestOf` for every surfaced
    role.
  - The composition takes the role's row from the box's own release, renders it, replaces the row's hooks and status
    line with the recorder's, and merges the recipe's permission mode. It builds the argv (`--settings`, then the row's
    flags, checked by the grammar) and the environment (`captureEnv`'s words, the switches, the row's words). It refuses
    a key given twice with two values, and a tmux marker other than `TERM`.
  - The run writes `<config>/.claude.json` only, runs the five checks before the launch (any not clean: `unclean`, and
    nothing is launched), launches, runs the two process checks, waits for the build's `SessionStart` (as build trust
    does, bounded by the step bound; a prompt typed before Claude Code reads input is lost), types one prompt, waits for
    the stand-in's `messages` request holding it (a `count_tokens` request is not the turn), types `/exit`, waits for
    `SessionEnd` and the build gone, audits the config folder, and reads the one transcript under `<config>/projects/`
    through `ownListsOfTranscript`. A build that records no `SessionStart` in time is a result (`unmeasured`, the prompt
    never typed), as a build that never sends its request is; one that is gone with nothing recorded, or that ended before
    it became the composed process, is a fault of the box (no result), as build trust reads it.
  - The word, in order: a check not clean is `unclean`; an unread or unmeasured list is `unmeasured`; a
    `plugin:`-shaped skill or a non-empty `builtInPluginTypes` is `plugin-name`; a list the server would read as null is
    `unmeasured`, with a detail; otherwise `listed`. A fault of the box answers no result and a detail, so the lane tries
    again.
- **The wiring** (`captureDesk.ts`, `captureRunner.ts`, `main.ts`, `capture.ts`).
  - The desk passes the submission's role, which the frame's reader has already admitted, to the runner, and nothing
    else from the submission (beside the capture id and the build every recipe takes, nothing of it reaches a path, an
    argv, an environment or the runner). The drive's own-lists `no-runner` refusal is gone. The result rides `ownLists`, never
    `result`, and the runner's `ownLists` getter is true when its own-lists group is wired, so the service takes the
    recipe.
  - `main.ts` composes the recorder's words once (`captureRecorder`), and wires the node file seam and the process wait
    from the timing contract.
  - The timing contract gains `ownListsProcessMs` (10 s, the one copy: the process wait's bound is required, never
    defaulted), `ownListsWorstCaseMs` (the setup, the start call, the process wait, the wait for `SessionStart`, the
    prompt's two calls and its wait, `/exit`'s two calls and the exit wait, each wait with one poll, the
    teardown and the removal allowance) and `ownListsStartsLate`, which the desk's late check uses for this recipe.
    Composed runs on the virtual clock hold a hung build within the worst case, and two queued captures within
    `TESTBOX_CAPTURE_DEADLINE_MS`.
  - A pin requires the production recorder's words to compose for every surfaced role on release-shaped box roots.
  - An older box that does not know the recipe still answers `not-taken` (W1b's pin, unchanged).

## Corrections and how each was met

| Correction | How it was met |
|---|---|
| Review 6076 F1: the result reader ordered names by UTF-16 unit, the transcript reader by code point | `compareCodePoints` in `shared/ownListsResult.ts` is the one comparator, and both readers use it. A case passes the transcript reader's own output (a name in U+E000..U+FFFF beside one above U+FFFF) through the result reader. |
| F1: what the box sends when the server would read a list as null | One rule, `ownListsListSendable`, is both the reader's list rule and the box's pre-send check. A list with a name over 128 characters, a control character or more than the cap is sent as `unmeasured`, with one fixed sentence as its detail (a list is more than the result carries, or holds a name it does not; it names no list and no name), and no names. |
| F3: `pluginSkills` answered `[]` for both "none seen" and "unmeasured" | It is `UNMEASURED` exactly when `skills` is, and the runner refuses an unmeasured read `unmeasured`, never `listed`. |
| F2: no case held the every-delta rule | A `builtInPluginTypes` delta before a later initial delta is still reported; red when the union is narrowed to the folded deltas. |
| F4: the check comment said check 4 is two entries | The comment now says three splits make the eight entries: check 1 into `home-empty` and `config-only`, check 2 into `work-folder` and `parents`, check 4 into `process-env` and `process-argv`. W1b's note says only check 4 was split; it is not edited here (a task note is never edited by another branch), so this line is the correction. |
| F4: the server reader and agents | The server's result reader (`readOwnListsCaptureResult`) never inspects agent names for a plugin shape: the `plugin-name` rule for agents is the box's (`builtInPluginTypes`). |
| F4: the lone-surrogate difference | Pinned on the TypeScript side (`server/test/own-lists-transcript.test.ts`); the jq side rewrites such a line, so the parity suite leaves it out (slug `lone-surrogate-read-differs`, W1b). |

## Mutants, each measured red with the guard removed or changed, then restored

- **Renderer** (19): the merge made shallow; the auto-memory word dropped; the env value rule loosened; on the jq side,
  in the suite's temp copy only, the merge order swapped and the auto-memory word dropped; each shape check removed in
  turn; the flag word rule loosened; each argv rule removed in turn.
- **Pane command** (2): the grammar call removed; the argv words dropped from the command.
- **Clean checks** (20): each check's arm removed or loosened, links followed, the parents walk short of the root or on
  the unresolved path, the process wait unbounded or deciding before `env`'s exec, a null pid read clean, and the managed
  paths changed against `ccd/history/sweep.mjs#MANAGED_SETTINGS`.
- **Shared readers** (16): the comparator back to the default sort in both readers; the sendable rule loosened;
  `pluginSkills` back to `[]` on both paths; the every-delta union narrowed; each of the nine version inputs dropped.
- **The run** (18 and one in the fix round): the before-check refusal; the post-exit audit; the plugin-name rule for
  skills and for agent types; the unmeasured guard; the sendable rule; the marker refusal; the duplicate-key refusal;
  the argv the launcher receives; the process checks; the recorder-word rule; the role check; the hook and status-line
  replacement; `settings.json` written; the evidence order; the digest echo; the box side's hashed text; a shallow
  shared merge.
- **The wiring** (8): the desk passing no role; the result on `result` instead of `ownLists`; the getter false; the
  late check on build trust's rule; a recorder path with a space; the worst case without the process wait; the process
  wait not taken from the contract; the own-lists group not wired in `main.ts`.
- **The final fix wave** (6): the wait for `SessionStart` made unconditional (a build that starts late loses its prompt, and
  a build that never starts reads as a typed prompt); the fault for a build gone with nothing recorded disabled (it reads
  as a result); the `messages` route filter removed from the wait for the prompt's request; the life read after a process check that is not clean
  removed (a build that ended before it became itself reads `unclean`); the worst case without the `SessionStart` wait (the
  formula case and the three composed virtual-clock cases go red); and, for the hash's move, `ownListsResult.ts` given a
  side-effect import of `framesCapture.ts` again (the console-graph case goes red). The required process bound is held by
  the typecheck, which refuses a call without it.

## Departures, by slug

| Slug | What and why |
|---|---|
| `tmux-adds-more-markers` | Spec section 3 names four tmux markers (`TMUX`, `TMUX_PANE`, `TERM`, `SHELL`). Measured on tmux 3.6, a pane started as `/usr/bin/env <build> <words>` on a private server also gets `COLORTERM`, `PWD`, `TERM_PROGRAM` and `TERM_PROGRAM_VERSION`, with `TERM` overwritten. The process-env check allows those eight names, and the composition refuses any of them but `TERM` (tmux would overwrite it, so it could not be compared). A tmux that adds another name reads `unclean`, which fails closed. |
| `managed-paths-pinned-not-shared` | The managed settings paths are `shared/ownListsLaunch.ts#OWN_LISTS_MANAGED_PATHS`, held equal to `ccd/history/sweep.mjs#MANAGED_SETTINGS` by a pin, because the box's agent cannot import the history sweep (another process; the sweep's file is not edited). |
| `parent-sources-include-local` | The parents check also refuses a `CLAUDE.local.md`, as `ccd`'s own workspace check does; the spec names `.claude` and `CLAUDE.md`. Fails closed. |
| `recorder-quoted-for-settings` | The recorder's hook commands single-quote their words, which the argv grammar refuses inside `--settings`. The composition spells them with double quotes and refuses a recorder word a double quote would not hold as one word, so `capture.ts#captureSettings` is unchanged. |
| `settings-key-order-integer-keys` | The renderer matches jq's key order byte for byte for the rows the profiles hold. An integer-like settings key would be ordered first by JavaScript, unlike jq; no row holds one, and the parity suite would go red if one appeared. |
| `del-spelled-as-jq-spells-it` | jq's `tojson` writes DEL as `\u007f`, which `JSON.stringify` leaves raw; the renderer escapes it, pinned on both sides. |
| `version-covers-the-spec-inputs` | The version covers spec 4.2's inputs (the checks, the additions, the argv rule) and the named places and markers. It does not cover the transcript reader's rules or the list rule, so a change to those alone does not make the lane capture again. |
| `deadline-suite-red-in-a-plus-tmpdir` | As in W1b: `agent/test/testbox-capture-deadline.test.ts` fails 7 cases when the session's temp root holds a `+`, and this wave's two composed own-lists runs on the virtual clock fail there for the same reason; all measured green under another temp root. |
| `recorder-node-path-with-a-space` | The recorder pin holds this tree's paths and release-shaped ones. A box whose `node` binary sits at a path a double quote would not hold as one word refuses every own-lists composition, with a recorder detail, and the lane retries; no test can see that box's path from here. |
| `fnv1a-moved-to-a-leaf` | The final review found that `shared/ownListsResult.ts` imported `fnv1a` from `shared/framesCapture.ts`, and the console bundles the result module (through `shared/agent-protocol.ts` and `shared/testbox.ts`), so the frames recipe's draft texts and reducer rode the console bundle, against that file's own header. `fnv1a` (body and doc comment unchanged) now lives in the leaf `shared/recipeHash.ts`, which imports nothing; `framesCapture.ts`, `framesShape.ts` and `ownListsResult.ts` import it from there, and `framesCapture.ts` no longer exports it. `shared/deliveryCapture.ts`'s private copy is left alone (older, out of scope). `ownListsRecipeVersion` stays in `ownListsResult.ts`, since wave 2 binds its name and home. `server/test/recipe-hash.test.ts` pins the hash's outputs and both recipe versions (green before the move, unchanged by it) and that `ownListsResult.ts`'s sibling imports never reach `framesCapture.ts`. |
| `session-start-wait-before-the-prompt` | Build trust waits for the `SessionStart` hook before its first keystroke, and delivery and frames reuse that wait; the drive typed its prompt the moment the process checks passed, which on a real box can land before Claude Code reads input, so every capture would have read `unmeasured`. The drive now waits, bounded by the step bound, for `SessionStart` first. None within the bound is a result (`unmeasured`, the prompt never typed), as a build that never sends its request is; a build gone with nothing recorded is a fault of the box, as build trust reads it. The worst case gains one step bound and a poll. |
| `real-tmux-cases-skip-here` | The real-tmux cases skip under this session's temp root; the pane command's argv case was measured under another temp root. |

## Follow-ups this wave leaves (small, none blocks W2)

- The fault for a build gone after a process check that is not clean also covers a build that did become itself, was
  read as not the composed process, and then exited (for example a build that refuses a flag). That case answers a box
  fault, so the lane tries again, where it should record `unclean`. It fails safe (no false result is recorded); the fix is
  to tell "never became the build" from "became it, read not composed", and answer the fault for the first only.
- A build gone without `SessionEnd` waits out the whole exit bound and its precise note gives way to the exit detail; the
  worst case counts the wait.
- The word decider relies on the drive's order for "all eight checks present"; a read-back through
  `readOwnListsCaptureResult` before the runner answers would make it hold by itself.
- Cases not yet written: a `/exit` that cannot be typed while the build lives; a build that ends before its request.
- `shared/deliveryCapture.ts` keeps a private copy of `fnv1a`; it could import `shared/recipeHash.ts`.
- Two older documents (the box frames alarm plan and its task note) still name the hash as living in the frames
  capture file; they are history and are not edited here.

## Waves left for own lists after this one: 2 to 3

1. **W2, the server side** (running beside this wave): the table, its store and the L1 decider, the lane pass (it binds
   `ownListsRecipeVersion`), the builds read, the port's widening, and the `answerOf` and remote `not-taken` arms.
2. **W3, the reader switch:** one helper, and the constant deleted.
3. **W4, only if the first Start after W3 shows extra skill names** (spec section 6).
