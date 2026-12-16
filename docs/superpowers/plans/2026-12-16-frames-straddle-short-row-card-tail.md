# Frames: a credential field over a short upper row, and a card path tail after a cut-short head (desktop polish wave 267) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close review 4448's N1 and N2, the two stated limits of the frames reducer that are pre-existing on `main`, so neither keeps part of a credential or a path beside a token, and nothing `main` refuses is kept.

**Architecture:** Both cures live in `shared/framesReduce.ts`, the one function the test box's reducer (`reduceFrame`) and the server's check (`checkReducedFrame`) both run. N2 lengthens two existing patterns so a match takes the path component after a cut-short head; every reader but the straddle reads them as yes or no, so only the straddle's crossing reading moves. N1 adds one masker-only reading of the frame's row breaks, which mirrors what the whole-frame mask already does for a bare frame. The frames recipe version moves once, at the end; the shape version does not move.

**Tech Stack:** TypeScript (L0 `shared/`, no imports beyond `shared/` siblings), vitest (server package).

**Spec:** `docs/superpowers/programs/desktop-polish/box-frames-recipe.md` section 12.8, "Stated limits that remain" (N1 and N2, with their rows and widths), and section 12.9. The wave's brief (run 6210) governs scope.

## Global Constraints

- Scope: N1 and N2 only, wherever the reducer and its shape read the chain join and the path pattern. Not this wave: 11.1's multi-word account word on a short row, the preferred match at each start, the card path over two stored rows, the edge arm's blanket rule on cards.
- Only tighten: no frame `main` refuses may be kept at this branch's tip, and no frame `main` keeps may store different text here (measured, Task 4).
- No change to the capture lane, its routes or its store (`server/src/buildCaptureLane.ts`, `server/src/testboxFramesRoutes.ts`).
- `shared/framesShape.ts` and the names it imports (`FRAMES_DECORATION`, `isRuleRow`, `oursSquashed`, `rowIsOurs`, `spans`) do not change: the shape version stays where it is.
- The frames recipe version moves once, at the end (Task 3).
- Fixtures: made-up values only (`Zq9opaqueValue77abc`, `annlee`, `Žofie`, `lane-a`); never a real key, token, path or account name.
- Tests and typechecks run only through `ccrc test -- <command>` from inside `server/`, vitest with `--maxWorkers=2`, in the foreground.
- No refusal word, route, wire field or migration is added. N1 refuses `masked`, N2 `private-shape`, as the checks they extend.
- A departure goes in the task note as `D-TBD-<short-slug>`; the coordinator allocates numbers.

## The two cures, argued

**N2, the path pattern.** `PATH_LIKE`'s cut-short alternative ends AT its slash, and the home-head private shape ends at `/home/`, so the straddle, the one reader that asks where a match ENDS, never sees a match cross a card's break after `~/`, `…/`, `.../` or `/home/`. Lengthening each to take the path component after that slash (letters, digits, marks, `_`, `.`, `-`, any script) changes where a match ends, never whether a match exists from a start, so every other reader (rule 4, rule 7's leak, rule 9, the reduced-row chains), which asks only yes or no, answers as on `main`: Task 4's sweep measures that over every corpus row. On the edge arm these frames are refused already by the full-width rule, so the only reading that moves is the card arm's crossing. It runs on the box: on the server every replaced row is a token already, so the straddle finds no mixed chain there.

**N1, the masker's row breaks.** The whole-frame mask already reads a bare frame's rows joined by a newline, whatever their widths, which is why the bare both-stored control is refused. A field escapes it in two ways only: a card's border sits between the rows, or the context row was replaced before the mask reads the reduced text. The cure reads the frame's rows as drawn, each row's decoration stripped, joined by a newline, with the masker's credential shapes only, by position: a match whose characters come from two rows or more, at least one of them stored, refuses `masked`. A match inside one row is that row's own rules'; a match over replaced rows only stores nothing and is kept.
- *Why it does not reopen 11.1 or chain every paragraph.* It reads the masker's shapes and nothing else: never the model word, the account word, the private shapes, the path shape or the committed matcher, so the multi-word account word on a short row stays as `main` has it. And a newline stops every masker shape but the field's, whose `\s*` is the only whitespace in them: no key, JWT or `sk-` run can join across it, so word-wrapped prose is not chained for anything. The chains (`wrapsInto`) are not touched.
- *Which host runs it.* Both. On the box it reads the drawn rows, with the replaced rows marked (the bare forms). On the server's check the rows as drawn ARE the received text, its tokens holding nothing, so it catches the stored-row forms (the card both-stored form) there too, and the box's check of its own result keeps the two hosts alike.
- *What it costs.* Measured in Task 4: new refusals of the prose `main` keeps, by arm, and the frame time on worst-case chains with and without a field (its prefilter skips a frame no masker shape hits).

**The version.** The frames recipe version moves once (Task 3). While the box and the server run different releases, the server refuses each box result at the other recipe version: it logs `frames capture: <build> part <n>: the test box ran frames recipe version <a>, this server's is <b>; no row is stored, asked again after the spacing`, stores no row, and the lane keeps those parts unmeasured and asks again; rows stored at the old version read as not current. Once both run the same release, the parts are captured again at the new version. The task note states this for the operator, read from the code at the tip. The shape version does not move: the shape rule imports none of what changes.

## Measured on main (7a280396de), the reproduction

At 40 and 80 columns, `main` keeps each of these, the server's check passing the stored text:

| Limit | Rows | Stored |
|---|---|---|
| N1 bare | `xxxx opus 4 "refresh_token":` / `"Zq9opaqueValue77abc" rest` | `‹model›` over the whole value row |
| N1 bare, box string | the same, `Ann Lee` in the context row | `‹working directory›` over the value row |
| N1 card, both stored | the two rows in a card, upper row short of its border | both rows, field and value whole |
| N1 card, model row | the model row short of its border over the value row | the value row |
| N1 decoration end | the context row at the edge ending in a no-break space, `●`, `⏺` or `│` | the value row |
| N2 card | `… see opus 4 ~/` at the card's border / `annlee rest`; the same with `…/`, `.../` | `‹working directory›` over `annlee rest` |
| N2 card, non-ASCII | `opus 4 /home/` at the border / `Žofie rest` | `‹model›` over `Žofie rest` |

Refused on `main` (the controls, unchanged here): the N1 context row run to the edge (bare) and to a card's border (`masked`); both rows stored, bare and short (`masked`, the whole-frame mask reading the newline as the field's whitespace); N2's card `/home/` then `annlee rest` (`private-shape`); each N2 head on the edge arm (`private-shape`, the full-width rule).

A prototype of both cures in a scratch copy closed every row above and changed none of the controls. Its cost, measured once for this plan: recorded panes 147 frames, 0 differ; prose, a 0.2% sample (6,288 frames), 1 new refusal (a hard-wrapped path cut in a card); a 20,000-frame fuzz biased to these shapes, 74 new refusals, all in the two classes, 0 kept that `main` refuses; time about 1.1 to 1.2 times `main` in aggregate. Task 4 measures it properly.

## Review Focus

- A rule row (`────`) or a border after a full row is not a path component: `…/` at the edge or border over a rule row must not be read as `…/────` (the prototype's first form did; the tail class is path characters only). Pinned in Task 1.
- A field name whose value is closed on its own row, or whose next row opens with the closing quote, has no value across the break: kept where `main` keeps it. Pinned in Task 2.
- A field and its value both inside one replaced row: nothing stored, kept. A match across two replaced rows only: kept. Pinned in Task 2.
- The server's check of a received card frame holding a field over two stored rows refuses `masked` too, so the box and the server agree. Pinned in Task 2.
- Rule 4, rule 7's leak and rule 9 answer exactly as on `main` for every row: the lengthened patterns change no yes or no. Pinned in Task 1.

---

### Task 1: N2, the path pattern takes the component after a cut-short head

**Files:**
- Modify: `shared/framesReduce.ts` (`PATH_LIKE`, the first entry of `PRIVATE_SHAPES`, the straddle's comment block "THE PATH SHAPE", the comment on `PATH_LIKE`)
- Test: `server/test/frames-reduce.test.ts` (a new `describe` block after the wave 211 fix round 1 block)

**Interfaces:**
- Produces: `PATH_LIKE` (exported, still a `RegExp`) and `PRIVATE_SHAPES[0]`, each lengthened as below. No new export.

- [ ] **Step 1: Write the failing tests** in a block named for this wave (`the straddle reads a lone path component after a cut-short head on the card arm (review 4448, N2; desktop polish wave 267)`), at 40 and 80 columns, card rows built as the F6 case builds them (`│ ${full ? c.padStart(inner) : c.padEnd(inner)} │`, `inner = Math.min(cols, 60) - 4`):
  - refused `private-shape`: the card row `xxxxxxxxx see opus 4 ~/` at its border over `annlee rest`; the same with `…/` and `.../`; `opus 4 /home/` at its border over `Žofie rest`; and the same four with the heavy bar.
  - kept, as on `main`: each of the four heads with the card row short of its border (the same text padded at its end, so the row is wide enough for its token: a row narrower than `‹working directory›` is refused for that reason on `main` and here); a full bare row ending `see …/` over the frame's lower rule (`expect(...).toMatchObject({ kind: 'reduced' })` on a frame whose only rows are that row, the rule and the status row); `opus 4 /work/` at the border over `Žofie rest` (a non-home head: no private shape on `main`, a stated limit kept).
  - a case `the lengthened patterns change no yes or no`: for a fixed list of at least twenty rows (each head alone, each head with ASCII and non-ASCII components after it, paths of two components, a rule row, prose with slashes), `PATH_LIKE.test(row)` and `PRIVATE_SHAPES[0].test(row)` equal what `main`'s two literals (copied into the test as `MAIN_PATH_LIKE` and `MAIN_HOME`) answer, each read as drawn.
- [ ] **Step 2: Run them on `main`'s reducer**: `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/frames-reduce.test.ts`. Expected: the refused cases red by name (kept on `main`), the kept cases and the yes-or-no case green.
- [ ] **Step 3: Lengthen the two patterns.** `PATH_LIKE`'s cut-short alternative becomes `(?:…|\.\.\.|~)\/[\w.\-\p{L}\p{M}\p{N}]*` and `PRIVATE_SHAPES[0]` becomes `\/(?:home|Users|root|mnt)(?:\/[\w.\-\p{L}\p{M}\p{N}]*|\b)`; both take the `u` flag. Rewrite the comments: a match from a start that already matches only gets longer, so every reader that asks yes or no answers as before and only the straddle's crossing reading moves; the tail is path characters, so a rule row or a border is never a component.
- [ ] **Step 4: Run the reducer suite**: same command. Expected: all green (the 224 existing cases and the new ones). If an existing case moved, stop and report it: it means a boolean reader moved.
- [ ] **Step 5: Commit** `fix(frames): read a lone path component after a cut-short head on the card arm (desktop polish wave 267)`.

### Task 2: N1, the masker reads the frame's row breaks as the whole-frame mask does

**Files:**
- Modify: `shared/framesReduce.ts` (a new function beside `straddlesTheChain`, its call at the end of `reduceOnce`, its comment)
- Test: `server/test/frames-reduce.test.ts` (a second new `describe` block)

**Interfaces:**
- Consumes: `CREDENTIAL_RES`, `straddleOf`, `spans`, `joinSpans`, `lessMarks` (all in the same file).
- Produces: `function maskerAcrossRows(rows: readonly string[], token: readonly boolean[]): boolean`, module-private. `rows` are the frame's rows as drawn, SGR removed (`plains`); `token[i]` is whether rules 3 to 7 replaced row `i` (`tokenRow`).

- [ ] **Step 1: Write the failing tests** in a block named `the masker reads every row break as the whole-frame mask does: a credential field over a short upper row (review 4448, N1; desktop polish wave 267)`, at 40 and 80 columns:
  - refused `masked`: each N1 row of the reproduction table above (bare model row; bare box-string row with privates `['Ann Lee']`; card both stored; card model row short; the context row at the edge ending in a no-break space, `●`, `⏺` and `│`); and a context row, a blank row, then the value row (the whole-frame mask's `\s*` reads two newlines, so this reading does too).
  - kept, as on `main`: the field's value closed in the context row and the next row opening with its closing quote (`opus 4 "refresh_token": "abcd` short / `" rest of it`); the field name and its value both inside one replaced row over a plain row; a field name ending one replaced row and its value in a second replaced row, over a plain third row (a match across replaced rows only stores nothing).
  - the server's check: `checkReducedFrame` of the card both-stored frame as text (no reduction, rows stored as drawn) answers `{ ok: false, refusal: 'masked' }`.
- [ ] **Step 2: Run them on `main`'s reducer** (Task 1's command). Expected: the refused cases and the server-check case red by name; the kept cases green.
- [ ] **Step 3: Implement `maskerAcrossRows`** and call it last in `reduceOnce`, after the straddle's checks: when it answers yes, return `{ kind: 'refused', refusal: 'masked' }`. The reading, for each of `spans` and `joinSpans`, as drawn and less its marks: each row's content (its decoration at both ends stripped) joined by `\n`, with an owner per character (the row, or none for a `\n`). Skip the reading when no `CREDENTIAL_RES` entry tests true on the joined text. Otherwise, at every start owned by a row, run each `CREDENTIAL_RES` entry through `straddleOf` (sticky, its lookbehind consumed); a non-empty match whose characters are owned by two rows or more, at least one of them not replaced, answers yes. The comment says why it is a reading of its own and not a widened `wrapsInto`: the whole-frame mask already joins every row by a newline whatever its width, and a card's border or a replaced context row is what hides the field from it; widening `wrapsInto` to short rows would chain every word-wrapped paragraph for every check on both hosts, and close 11.1's limit, which is not this wave's (legitimately different from the straddle: another join, the newline, not the chain's nothing-or-one-space, and no width bound).
- [ ] **Step 4: Run the reducer suite.** Expected: all green.
- [ ] **Step 5: Commit** `fix(frames): read a credential field over a short upper row, as the whole-frame mask reads a newline (desktop polish wave 267)`.

### Task 3: review 4460's carries, the probes and the version

**Files:**
- Modify: `shared/framesReduce.ts` (`reducerFingerprint`'s probe table)
- Test: `server/test/frames-reduce.test.ts` (the probe case, the carried cases, the carried comment), `server/test/recipe-hash.test.ts` (the pinned version)

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces: the new `FRAMES_RECIPE_VERSION`, named in the task note.

- [ ] **Step 1: Review 4460's three carries, as its report writes them** (the coordinator's reply 65324 points at the report and says to take them as written). All three sit in the wave 211 fix round 1 block. F1: the committed canary split 4/5/3 on the card arm, at 20 columns: card rows `│ opus 4 zq-c │`, `│ anary │`, `│ -x7 rest │` (unpadded), read with `COMMITTED`, refused `private-name` (the M1 reading already refuses it on `main`, so it is a pin; the report measured `main` before wave 211 keeping it, and a pairs mutant keeping it). A1: a four-row chain at 20 columns, `edge('opus 4 qu')`, `ill-harbour-north-wi`, `nd-east-coast-sea-gu`, `ll rest`, with a stand-in that hits only the whole name `quill-harbour-north-wind-east-coast-sea-gull`, refused `private-name` (it reds the three-row window mutant the report names, which the M1 case leaves green). F2: the block's opening comment names the `opus 4 /home/ann` over `lee rest` frame beside the F3 canary case as a second pin that the first push already refused. Each case is green on `main` (a pin): record that.
- [ ] **Step 2: Four probes**, appended to the table after wave 258's, none asking the engine: the N2 card row `~/` at its border over `annlee rest`; the N2 card row `/home/` over `Žofie rest`; the N1 short model row over the value row (bare); the N1 card, both rows stored. Each refused on this branch and kept on the parent commit.
- [ ] **Step 3: Update the probe case**: length 68 to 72; a comment line for wave 267 naming 65 to 68; `expect(answers.slice(65, 69))` equal to `private-shape`, `private-shape`, `masked`, `masked`.
- [ ] **Step 4: Run the reducer suite and `recipe-hash.test.ts`**. Expected: the reducer green; `recipe-hash` red on the old value only. Set the pin to the printed value with a comment: moved once by wave 267's four probes (it was `398707bad9712e6e`); the shape version did not move. Run both again: green.
- [ ] **Step 5: Commit** `test(frames): the carried cases, four probes and the recipe version (desktop polish wave 267)`.

### Task 4: proofs, cost and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/frames-straddle-short-row-card-tail.md` (the task note; the existing `box-frames-recipe.md` is not edited)
- Scratch only (session temp root, never committed): the cost harness, `main`'s reducer and per-arm copies, the mutation clone.

- [ ] **Step 1: Red first.** Run this branch's suite against `main`'s `shared/framesReduce.ts` (a scratch clone at the tip with that one file put back). Record the red cases by name, and the green ones that are pins.
- [ ] **Step 2: Mutants**, with the mutation runner the coordinator's references install (`mutation-run.py`), on the scratch clone: one edit at a time, the reducer suite run each time. At least: N2's tail class removed from `PATH_LIKE`; N2's tail removed from the home shape; the tail class widened to `[^\s/]` (the rule-row false join: the Review Focus case reds); `maskerAcrossRows` not called; its stored-row condition dropped (any two rows); its marks-removed half dropped; its `joinSpans` half dropped; its prefilter inverted; and review 4460's two: the committed matcher read over windows of three rows of a mixed chain (A1's case reds it) and over each adjacent pair (F1's card canary reds it). Each killed by a named case, or recorded as equivalent with the reason.
- [ ] **Step 2b: The yes-or-no sweep (N2).** Over every row of every corpus in Step 3 (each row as drawn, and less its marks), and every row of the generated fuzz, compare `main`'s and the tip's answers of each reader that reads the two lengthened patterns as yes or no: rule 4 (`readsAs(PATH_LIKE, row)`), rule 7's leak test, rule 9 (`PRIVATE_SHAPES.some(...)` over the row), and the reduced-row chains' private-shape check over each chain's joined readings. Expected: 0 rows differ. Then, of the frames N2's arm newly refuses, the share on the card arm (expected: all; the edge arm refuses these rows already by the full-width rule).
- [ ] **Step 3: Cost against `main`**, with this branch's reducer, `main`'s, and a copy with each arm switched off for attribution: the recorded panes (147, with no box list and with the eleven stand-ins); prose (this repository's documentation paragraphs, a 12% sample, seed 211, at 20, 40, 80 and 220 columns, hard and word wrap, bare and carded); a fuzz of at least 100,000 frames biased to these shapes; and the straddle rows of 12.8. Per corpus: frames `main` keeps, frames kept here that `main` refuses (must be 0), kept frames whose stored text differs (must be 0), new refusals by arm with their share of kept prose and a sample read for each class.
- [ ] **Step 4: Time.** The worst case for each arm against `main`: full-width 48-row mixed chains at 220 columns with a credential field in them (N1's reading runs at every start), and the same with no field (its prefilter skips). Report the ratio.
- [ ] **Step 5: Mail the cost first if** the new refusals pass 1% of the prose `main` keeps or the time passes 1.5 times `main`'s, and wait for the ruling before going on.
- [ ] **Step 6: Suites**, each file alone through `ccrc test`, `--maxWorkers=2`: `frames-reduce`, `recipe-hash`, `frames-capture`, `frames-shape`, `frames-standing`, `frames-transport`, `testbox-frames-route`, the `frames-lane-*` files, `box-frame-fixtures`, `single-definition/late-census` and `single-definition/docs-l0`; in `agent/`, the `testbox-capture-*` files; and the whole-tree guards the tree's test map names for a changed `shared/` file and a new task note (all of `single-definition/` and `rings/`, the docs guards).
- [ ] **Step 7: The task note**: what was measured on `main`, each cure and why it is the shape it is, the readers each change reaches (the reducer on the box, the check on the server; not the shape rule, not the committed matcher), the version (recipe moved, from and to; shape unmoved), red first, mutants, cost tables, time, suites, the three carries as read, and every `D-TBD-<slug>`.
- [ ] **Step 8: Commit** `docs(frames): the wave 267 task note`. Then the one push and the draft pull request, which names the ticket in words.

## Deviations found

None yet. A departure found while building is written in the task note as `D-TBD-<short-slug>` with its reason.
