# Session skill discovery implementation plan

> **For agentic workers** Use superpowers:executing-plans and request separate technical review of the tests and implementation. Track each step below.

**Goal** Keep the slash menu stable while allowing the host to obtain skills without terminal access.

**Architecture** Session Conversation owns the reader contract. The server binds the reference adapter at the existing route. The adapter owns pane discovery and transcript interpretation. The host retains its current registry, account and authorization decisions.

**Tech stack** Server TypeScript, Node 22.16 or later, Vitest and the existing FleetIO seam.

**Spec** [Session skill discovery](../specs/2026-12-24-harness-commands-design.md) · [Harness adapter #274](https://github.com/Synapsium-Labs/overlord/issues/274)

## Global constraints

Keep the production binding fixed to Claude Code. Change no response schema, authentication, settings, default engine, built-in line, client, credential or permission. Use synthetic files and in-process fakes only. Never submit commands. Keep existing tests unchanged.

## Review focus

Check a disappearing row, unknown wrapper, empty success with an available transcript, exceptions before fallback and a UUID shared across accounts. Check plugin-qualified names, ordering, UTF-8 boundaries and the existing read budget.

## Slices

```horkos-slices
slice: harness-commands
  scenarios: TBD-reader-scope, TBD-reader-empty, TBD-reader-failure, TBD-reader-isolation
```

### Task 1. Separate the session skill reader

- [ ] Confirm plan approval, the current checklist and `docs/agents/bindings.md`. Preflight the spec and plan with the pinned Kit. Merge PR 1 through GitHub, keep its branch and refresh main. Coordinate the shared route edit with other server work. Check the capability prefix and allocate only this slice with the Kit.
- [ ] From `server/` run `npm run build` and `npm test -- test/commands.test.ts test/commands-live-cwd.test.ts test/transcript-ladder.test.ts` on the base. Record green results. In `server/test/harness-commands.test.ts` add green characterization cases for the disappearing row and unmapped wrapper using isolated registry data. Also characterize a mapped row with a listed but unreadable workdir and valid UUID under a moved live cwd, then a listed but unreadable UUID. Pass the empty placeholder through exactly. Distinguish a found row from a non-found result. Count one `readSessionRecord` invocation separately from internal retries, HTTP membership checks, authentication and transcript probes. Preserve the existing 404 check.
- [ ] Pin four strict expected failures against the current `sessionCommands`. In the fixture assign the existing three-argument function to the compatible callable type with a fourth required reader. TypeScript permits a function to ignore a trailing argument. Supply a mapped isolated registry, a reference transcript with a different skill and counted fake terminal and live readers. Use the existing server Vitest conventions. The fourth argument has type `(scope: Readonly<{ id: string, configDir: string, workdir: string, uuid: string }>) => Promise<SlashCommand[]>`.
- [ ] Require the exact scoped call once, the unchanged built-ins, an ordered pair of plugin and bare skills, and zero reference probes. For empty success require no skills and no probes. For a rejected promise capture the result or error, use a distinct success sentinel and assert the exact failure sentinel and one call outside the catch. For a shared UUID require two distinct correct account directories and results in interleaved reads. Ensure no unexpected throw can satisfy an expected failure. Run `npm test -- test/harness-commands.test.ts` with and without the four markers in disposable copies. Verify the intended assertion sites and preflight the tests PR. Merge it after review and required checks.
- [ ] On refreshed main define `SessionSkillReader` in `server/src/commands.ts`. Keep `BUILTINS`, `configDirFor`, the single row read and outward response there. Move the existing listing grammar, bounded scan and live resolution into `server/src/transcript/referenceSkillReader.ts`. Preserve `parseSkillListing` through a re-export. Keep one definition. Bind a reader through `referenceSkillReader(io, pane, readLive): SessionSkillReader` where pane has only `hasSession` and `panePid`. Use type-only imports for the consumer contract. Preserve the three-argument default for existing callers. Explicitly supply the bound fourth argument at the commands route in `server/src/server.ts` using the same live reader. Never derive this argument from client input.
- [ ] Remove only the four matching failure markers. Run the baseline group plus `npm test -- test/harness-commands.test.ts test/single-definition/roster-bash.test.ts test/single-definition/update-stall.test.ts test/rings`. Confirm the synthetic reader can run with terminal probes set to throw. Require the default route to retain the bounded read counts and all reference cases. Run the full server suite and build in a clean public checkout.
- [ ] Run Kit Promise sync on the implementation branch against current main with this spec and the merged slice delta. Verify the generated changes, round trip and preflight. Inspect required CI and the live Horkos report separately before merging the implementation. Verify main and keep rollback limited to this slice. Leave runtime selection and live experiments disabled.

## Deviations found

None at planning time.
