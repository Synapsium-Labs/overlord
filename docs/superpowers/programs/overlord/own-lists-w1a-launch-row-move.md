# Own lists W1a: the launch row's composer moves to `shared/`

Ticket `own-lists-w1a-launch-row-move` (epic `follow-ups`), Overlord programme wave 384. It is the first build wave of
`docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md` (§4.2, §4.3 and §8). The coordinator split the
spec's wave 1 in two: this wave, W1a, only moves the row composer, with no change in behaviour. W1b, the box side, builds on
the file it creates. There is no separate plan file: the brief and the spec are the plan. No deviation number was used: the
two numbers the coordinator allocated for this wave were not needed.

## 1. What moved

`launchRowOf` moved from `server/src/continuity/launchProfile.ts` to the new `shared/launchRow.ts` (ring L0, context C3, as
its header says). The same edit moved its two private helpers, `sortedJson` and `surfaceHooks`, and the three words the row
carries: `LAUNCH_HOOK_COMMAND`, `LAUNCH_HOOK_TIMEOUT_S` and `LAUNCH_STATUSLINE_COMMAND`. The body is unchanged except for one
line: `compactText` reads `FLEET_ROLES[role].compactInstructions` itself (trap 1, below).

`shared/launchRow.ts` also exports `launchRowTextOf(role)`: the exact text a row's digest hashes, which is the row's JSON
followed by one newline. `launchDigestOf` stays in `launchProfile.ts`, because a sha256 needs `node:crypto`, and it is now
`sha256(launchRowTextOf(role))`. So in W1b the box only has to repeat the `createHash` call, never the digest rule (m11).

`launchProfile.ts` re-exports `launchRowOf`, `launchRowTextOf` and the three words. Every current caller (the sandbox check,
`profileFor`, the kit drift census, the start steps and the tests) keeps its import unchanged. `ccd/ccd`,
`ccd/lib/launch-profiles.json`, the profile file, the wire and every digest are unchanged.

## 2. The characterization pins (committed alone, green on `main` before the move)

`server/test/launch-row-characterization.test.ts`, first commit of the PR:

- every role's digest, written out as a literal measured on `main` at 7d726719ad with `jq -cS` and `sha256sum` over the
  committed file, which `launchDigestOf` must answer;
- the hashed text is the row's JSON and one newline, and it hashes to those literals;
- the committed file's rows still hash to them;
- the row is pure, and its keys are sorted at every depth;
- `compactText` is the role's `compactInstructions` column;
- the hook command, its timeout and the status line command keep their words.

The move commit adds one case: `shared/launchRow.ts`'s `launchRowTextOf` hashes to the same literals, `launchDigestOf` is
its sha256, and the shared row equals the server's re-export. This is the parity pin m11 asks for.

The existing pins still run: `launch-profiles-file.test.ts` and `launchProfileSets.ts`'s `launchRowCases`. The cases now run
on `shared/launchRow.ts`, and again through the server's re-export, in `continuity-launch-profile.test.ts`. The digest case
that used to sit in the cases is now a case of its own there, because `launchDigestOf` is not in the shared module.

## 3. The three traps, and m11

| Trap | How it is handled |
|---|---|
| 1, rings: a `shared/*.ts` file imports only its `./` siblings | `compactInstructionsFor` (`server/src/continuity/compaction.ts`) only reads `FLEET_ROLES[role].compactInstructions`, so the new file makes that read itself. `compactInstructionsFor` stays where it is, for its other callers. `shared/launchRow.ts` imports only `./fleetRoles.js` and `./hook-events.js`. `rings/*` is green. |
| 2, the mutation floor key | `sim/mutation-floors.json` is not edited. The key `server/src/continuity/launchProfile.ts#launchRowOf` keeps its name in `LAUNCH_PROFILE_MUTANT_SETS`, so the ratchet sees no fallen floor. |
| 3, the mutant set | `LAUNCH_ROW_SET`'s `modulePath` is `shared/launchRow.ts`, and its suite takes the shared module (`LaunchRowModule`). R1 to R4 and the two W2r mutants apply unchanged to the moved text. Two mutants are new and belong to the move: R5 (the hashed text loses its newline) and R6 (the inlined compaction text reads another role's column). |
| m11, the digest | `launchRowTextOf` is the one hashed text, and `launchDigestOf` hashes it. The literal-digest pins and the committed file's digests are unchanged. |

The mutant set's measured result: before the move, 6 of 6 killed (score 1, floor 1). After the move, 8 of 8 killed
(score 1, floor 1).

## 4. Checks run

All runs went through `ccrc test`, with vitest at `--maxWorkers=2`.

The first wide run covered the brief's list and every suite that reads `launchProfileSets.ts`. It had 7 red cases in 8
files, all environmental: no pwa or ui packages were installed in the workspace (`typecheck-tests`, and the pwa mood mutant
sets), and five 20 s or 60 s timeouts under load in a 19-minute run that fell back to the local box.

After installing ui and pwa, each of those files was green when run on its own: `growth-caps`, `growth-check`,
`rings/outward-edges`, `rings/watcher-store-port`, `single-definition/advance-switches`, `single-definition/docs-ring` and
`typecheck-tests`, plus the mood and launch row mutant sets. `typecheck-tests` and those mutant sets ran with `--local`,
because the test box's checkout has no pwa packages.

The tests' type check (`npx tsc --noEmit -p test/tsconfig.tests.json`) and the agent's and pwa's `tsc --noEmit` all report no
errors.

## 5. Departures

- `launch-row-pins-name-main-sha`: the pins' header names the `main` commit the digests were measured at. The literals are
  the pin; the sha is only where they were read.
- `mutant-set-gains-r5-r6`: the brief asked that the floor measure at least what it does today. The set gained two mutants
  on the moved code, and both are killed.
- `edit-by-script-once`: the first edit of `launchProfile.ts` in the move commit was made with a script, not the file tools.
  The result was checked line by line, and every later edit used the file tools.

## 6. What is left for own lists

Three or four waves are left after this one:

- **W1b:** the box side: the role word, the renderer, the argv grammar, the clean checks, the transcript reader and the
  parity cases. It builds on `shared/launchRow.ts`.
- **W2:** the server side: the table, the store, the L1 decider, the lane pass and the builds read.
- **W3:** the reader switch: one helper, and the constant is deleted.
- **W4:** only if the first Start shows extra names.
