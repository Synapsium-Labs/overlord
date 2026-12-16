# Frames: a credential field over a short upper row, and a card path tail after a cut-short head (desktop polish wave 267) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close review 4448's N1 and N2, the two stated limits of the frames reducer that are pre-existing on `main`, so neither keeps part of a credential or a path beside a token, and nothing `main` refuses is kept.

**Architecture:** Both cures live in `shared/framesReduce.ts`, the one function the test box's reducer (`reduceFrame`) and the server's check (`checkReducedFrame`) both run. N2 lengthens two existing patterns so a match takes the path component after a cut-short head; every reader but the straddle reads them as yes or no, so only the straddle's crossing reading moves. N1 adds one masker-only reading of the frame's row breaks, which mirrors what the whole-frame mask already does for a bare frame. The frames recipe version moves once, at the end; the shape version does not move.

**Tech Stack:** TypeScript (L0 `shared/`, no imports beyond `shared/` siblings), vitest (server package).

**Spec:** `docs/superpowers/programs/desktop-polish/box-frames-recipe.md` section 12.8, "Stated limits that remain" (N1 and N2, with their rows and widths), and section 12.9; review 4460's report (F1, F2, A1). The wave's brief (run 6210) governs scope; the coordinator's changes to the first plan (call 6066) are folded in below.

## Global Constraints

- Scope: N1 and N2 only, wherever the reducer and its shape read the chain join and the path pattern. Not this wave: 11.1's multi-word account word on a short row, the preferred match at each start, the card path over two stored rows, the edge arm's blanket rule on cards.
- Only tighten: no frame `main` refuses may be kept at this branch's tip, and no frame `main` keeps may store different text here (measured, Task 4).
- No change to the capture lane, its routes or its store (`server/src/buildCaptureLane.ts`, `server/src/testboxFramesRoutes.ts`).
- `shared/framesShape.ts` and the names it imports (`FRAMES_DECORATION`, `isRuleRow`, `oursSquashed`, `rowIsOurs`, `spans`) do not change: the shape version stays where it is.
- Nothing new asks the engine for a Unicode class (review 4161's A4: the reducer's ASCII classes and its generated mark table replaced the engine's classes). No `\p{…}` escape and no `u`-flag property class is added; a class beyond ASCII is a fixed list.
- The frames recipe version moves once, at the end (Task 3).
- Fixtures: made-up values only (`Zq9opaqueValue77abc`, `annlee`, `Žofie`, `lane-a`); never a real key, token, path or account name.
- Every test and typecheck: from inside the package, `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <file>` (never `npx`), `ccrc test -- ./node_modules/.bin/tsc --noEmit -p <config>`, in the foreground.
- No refusal word, route, wire field or migration is added. N1 refuses `masked`, N2 `private-shape`, as the checks they extend.
- A departure goes in the task note as `D-TBD-<short-slug>`; the coordinator allocates numbers before the push (the suite's D-TBD guard refuses a placeholder in tracked text).
- `main` has 241 reducer cases at 7a280396de (measured; wave 258 added its own).

## The two cures, argued

**N2, the path pattern.** `PATH_LIKE`'s cut-short alternative ends AT its slash, and the home-head private shape ends at `/home/`, so the straddle, the one reader that asks where a match ENDS, never sees a match cross a card's break after `~/`, `…/`, `.../` or `/home/`. Lengthening each to take the path component after that slash changes where a match ends, never whether a match exists from a start, so every other reader answers as on `main`: rule 4 and rule 7's leak test per row, rule 9 over the joined text of the rows not ours, and the reduced-row chains. Task 4's sweep measures that.

The component is a FIXED class, asking no engine: an ASCII word character, `.` or `-`, or any code point above U+007F except the non-ASCII whitespace (U+0085, U+00A0, U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF), the non-ASCII members of the join decoration list (read from `FRAMES_JOIN_DECORATION`, not copied), U+2500 to U+259F (rules and box drawing) and the two guillemets the tokens use (U+2039, U+203A). So a letter of any script, however new, is a component, and a rule row, a border or a token never is. The prototype's first tail (`[^\s/]`) read a rule row's `─` as a component; its second used Unicode property escapes, which the coordinator ruled out (call 6066). A component that STARTS with `@`, `+` or `$` is not read (a stated residual).

Where it moves: mostly the card arm, where no full-width rule reads a path across a border. The edge arm moves too in one shape: the full-width rule is skipped when the next row is ours, so a replaced row ending in `~/` at the edge over a row of ours is now refused (measured: `main` keeps it with `path: 1`; a case pins it). It runs on the box: on the server every replaced row is a token already, so the straddle finds no mixed chain there.

**N1, the masker's row breaks.** The whole-frame mask already reads a bare frame's rows joined by a newline, whatever their widths, which is why the bare both-stored control is refused. A field escapes it in two ways only: a card's border sits between the rows, or the context row was replaced before the mask reads the reduced text. The cure reads the frame's rows as drawn, each row's decoration stripped, joined by a newline, with the masker's credential shapes only, by position: a match whose characters come from two rows or more, at least one of them stored, refuses `masked`. A match inside one row is that row's own rules' (rule 9's masker, the caller's `mask`); a match over replaced rows only stores nothing and is kept.
- *Why it does not reopen 11.1 or chain every paragraph.* It reads the masker's shapes and nothing else: never the model word, the account word, the private shapes, the path shape or the committed matcher, so the multi-word account word on a short row stays as `main` has it. And a newline stops every masker shape but the field's, whose `\s*` is the only whitespace in them: no key, JWT or `sk-` run can join across it, so word-wrapped prose is not chained for anything. The chains (`wrapsInto`) are not touched. Task 4 proves it on 11.1's own separate-rows corpus (4,800 frames, expected 0 new refusals).
- *Which host runs it.* Both. On the box it reads the drawn rows, with the replaced rows marked (the bare forms). On the server's check the rows as drawn ARE the received text, its tokens holding nothing, so it catches the stored-row forms (the card both-stored form) there too, and the box's check of its own result keeps the two hosts alike.
- *Residuals it leaves* (stated in the note): a field value split at a space inside it (the value shape stops at the newline, as the whole-frame mask's does).
- *What it costs.* Task 4: new refusals of the prose `main` keeps, by arm, and the frame time on a worst case built so the frame reaches this reading.

**The version.** The frames recipe version moves once (Task 3). While the box and the server run different releases, the server refuses each box result at the other recipe version: it logs `frames capture: <build> part <n>: the test box ran frames recipe version <a>, this server's is <b>; no row is stored, asked again after the spacing`, stores no row, and the lane keeps those parts unmeasured and asks again. Rows stored at the OLD version are not current for the lane, but they still list as having text and are served, after the new server's check runs on them: that check catches only the card both-stored form, so a stored row holding a bare N1 form or an N2 row stays served until its part is captured again. The note says so for the operator, read from the code at the tip, and Task 4 measures whether any stored row holds these forms. The shape version does not move: the shape rule imports none of what changes.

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
| N2 edge, over ours | `… Sonnet 4 hello ~/` at the edge / a row of ours `annlee here` | `‹working directory›` (path 1), the row of ours |

Refused on `main` (the controls, unchanged here): the N1 context row run to the edge (bare) and to a card's border (`masked`); both rows stored, bare and short (`masked`); N2's card `/home/` then `annlee rest` (`private-shape`); each N2 head on the edge arm over a row not ours (`private-shape`, the full-width rule). Review 4460's F1 card canary and A1 four-row frame are refused `private-name` on `main` already (pins).

A prototype in a scratch copy closed every row above and changed none of the controls. Indicative cost, measured once for this plan: recorded panes 147, 0 differ; prose, a 0.2% sample (6,288 frames), 1 new refusal; a 20,000-frame fuzz biased to these shapes, 74 new refusals, all in the two classes, 0 kept that `main` refuses; time about 1.1 to 1.2 times `main` in aggregate. Task 4 measures it properly.

## Review Focus

- A rule row (`────`) or a border after a full row is not a path component: `…/` over a rule row must not read as `…/────`. Pinned in Task 1.
- A letter outside Latin, including one newer than any engine's tables, is a path component. Pinned in Task 1 (a Kawi letter, U+11F04).
- A field whose value is closed on its own row, or whose next row opens with the closing quote, has no value across the break: kept where `main` keeps it. Pinned in Task 2.
- A field and value both inside one row are that row's rules': inside one replaced row, kept; inside one stored row the caller's masker decides. A match over replaced rows only: kept. Pinned in Task 2.
- The server's check of a received card frame holding a field over two stored rows refuses `masked` too. Pinned in Task 2.

---

### Task 1: N2, the path pattern takes the component after a cut-short head

**Files:**
- Modify: `shared/framesReduce.ts` (`PATH_LIKE`, the first entry of `PRIVATE_SHAPES`, a new module-private `PATH_TAIL` source string, the straddle's comment block "THE PATH SHAPE", the comment on `PATH_LIKE`)
- Test: `server/test/frames-reduce.test.ts` (a new `describe` block after the wave 211 fix round 1 block)

**Interfaces:**
- Produces: `PATH_LIKE` (exported, still a `RegExp`, no `u` flag) and `PRIVATE_SHAPES[0]`, each lengthened by `PATH_TAIL`. No new export.

- [ ] **Step 1: Write the failing tests** in a block named `the straddle reads a lone path component after a cut-short head (review 4448, N2; desktop polish wave 267)`, at 40 and 80 columns, card rows built as the F6 case builds them (`│ ${full ? c.padStart(inner) : c.padEnd(inner)} │`, `inner = Math.min(cols, 60) - 4`):
  - refused `private-shape`: the card row `xxxxxxxxx see opus 4 ~/` at its border over `annlee rest`; the same with `…/` and `.../`; `opus 4 /home/` at its border over `Žofie rest`; `opus 4 /home/` over a row opening with the Kawi letter U+11F04 then `rest`; the first and fourth again drawn with the heavy bar; and on the edge arm, `edge('Sonnet 4 hello ~/')` over the row of ours `annlee here` (ours `['annlee here']`).
  - kept, as on `main`: each of the four card heads with the card row short of its border (the same text padded at its end, wide enough for its token); a full bare row ending `see …/` over the frame's lower rule; `opus 4 /work/` at the border over `Žofie rest` (a non-home head); `~/` at the border over a row opening `@annlee rest` (a residual, pinned as kept).
  - `the lengthened patterns change no yes or no`: for a fixed list of at least twenty rows (each head alone; each head followed by an ASCII, a Latin, a Kawi and a box-drawing character; paths of two components; a rule row; prose with slashes), `PATH_LIKE.test(row)` and `PRIVATE_SHAPES[0].test(row)` equal what `main`'s two literals (copied into the test as `MAIN_PATH_LIKE` and `MAIN_HOME`) answer.
  - `the path tail asks no engine`: the source of `PATH_LIKE` and of `PRIVATE_SHAPES[0]` holds no `\p{` and neither has the `u` flag.
- [ ] **Step 2: Run them on `main`'s reducer**: `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/frames-reduce.test.ts`. Expected: the refused cases red by name, the kept, yes-or-no and no-engine cases green.
- [ ] **Step 3: Lengthen the two patterns.** `PATH_TAIL` is the source string of the fixed class the "cures" section defines, repeated (`(?:[\w.-]|[^\x00-\x7f…])*`), its non-ASCII decoration members derived from `FRAMES_JOIN_DECORATION`. `PATH_LIKE`'s cut-short alternative becomes `(?:…|\.\.\.|~)\/` followed by `PATH_TAIL`; `PRIVATE_SHAPES[0]` becomes `\/(?:home|Users|root|mnt)(?:\/` + `PATH_TAIL` + `|\b)`. Both built with `new RegExp`, no flags. Rewrite the comments: a match from a start that already matches only gets longer, so every yes-or-no reader answers as before; the tail is a fixed class that asks no engine; the edge-over-ours refusal; the `@`, `+`, `$` residual.
- [ ] **Step 4: Run the reducer suite and `test/recipe-hash.test.ts`.** Expected: all green, the 241 existing reducer cases with the new ones; `recipe-hash` green (the probe table does not move until Task 3). If an existing case moved, stop and report it.
- [ ] **Step 5: Commit** `fix(frames): read a lone path component after a cut-short head (desktop polish wave 267)`.

### Task 2: N1, the masker reads the frame's row breaks as the whole-frame mask does

**Files:**
- Modify: `shared/framesReduce.ts` (a new function beside `straddlesTheChain`, its call at the end of `reduceOnce`, its comment)
- Test: `server/test/frames-reduce.test.ts` (a second new `describe` block)

**Interfaces:**
- Consumes: `CREDENTIAL_RES`, `straddleOf`, `spans`, `joinSpans`, `lessMarks` (all in the same file).
- Produces: `function maskerAcrossRows(rows: readonly string[], token: readonly boolean[]): boolean`, module-private. `rows` are the frame's rows as drawn, SGR removed (`plains`); `token[i]` is whether rules 3 to 7 replaced row `i` (`tokenRow`).

- [ ] **Step 1: Write the failing tests** in a block named `the masker reads every row break as the whole-frame mask does: a credential field over a short upper row (review 4448, N1; desktop polish wave 267)`, at 40 and 80 columns:
  - refused `masked`: each N1 row of the reproduction table (bare model row; bare box-string row with privates `['Ann Lee']`; card both stored; card model row short; the context row at the edge ending in a no-break space, `●`, `⏺` and `│`); a context row, a blank row, then the value row; a card drawn with the HEAVY bar, both rows stored, upper row short, at 80 columns only (kills the `joinSpans` half: read by `spans`, the bar sits between the colon and the quote; at 40 the card fills the pane, so the edge arm refuses it on `main` already); the short model row with a combining mark inside the field name (`"refresh_to` U+0301 `ken":`, kills the marks-removed half); and the short model row over a value made of two combining marks (`"` U+0301 U+0302 `" rest`, kills the as-drawn half: less its marks the value is empty).
  - kept, as on `main`: the field's value closed in the context row and the next row opening with its closing quote; the field and its value both inside one replaced row over a plain row; a field name ending one replaced row and its value in a second replaced row, over a plain third row; and, at 80 columns only (the row does not fit in 40), a field and its value inside one STORED row read with a masker that answers no (`mask = () => false`): that row is rule 9's, and this reading leaves it to the caller's masker (kills the two-rows condition dropped).
  - the server's check: `checkReducedFrame` of the card both-stored frame as text answers `{ ok: false, refusal: 'masked' }`.
- [ ] **Step 2: Run them on `main`'s reducer** (Task 1's command). Expected: the refused cases and the server-check case red by name; the kept cases green.
- [ ] **Step 3: Implement `maskerAcrossRows`** and call it last in `reduceOnce`, after the straddle's checks: when it answers yes, return `{ kind: 'refused', refusal: 'masked' }`. The reading, for each of `spans` and `joinSpans`, as drawn and less its marks: each row's content (its decoration at both ends stripped) joined by `\n`, with an owner per character (the row, or none for a `\n`). Skip the reading when no `CREDENTIAL_RES` entry tests true on the joined text. Otherwise, at every start owned by a row, run each `CREDENTIAL_RES` entry through `straddleOf` (sticky, its lookbehind consumed); a non-empty match whose characters are owned by two rows or more, at least one of them not replaced, answers yes. The comment says why it is a reading of its own and not a widened `wrapsInto` (legitimately different from the straddle: another join, the newline, and no width bound; widening the chains would chain every word-wrapped paragraph for every check on both hosts and close 11.1's limit, not this wave's), which host runs which form, and the residual.
- [ ] **Step 4: Run the reducer suite and `test/recipe-hash.test.ts`.** Expected: all green.
- [ ] **Step 5: Commit** `fix(frames): read a credential field over a short upper row, as the whole-frame mask reads a newline (desktop polish wave 267)`.

### Task 3: review 4460's carries, the probes and the version

**Files:**
- Modify: `shared/framesReduce.ts` (`reducerFingerprint`'s probe table)
- Test: `server/test/frames-reduce.test.ts` (the probe case, the carried cases, the carried comment), `server/test/recipe-hash.test.ts` (the pinned version)

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces: the new `FRAMES_RECIPE_VERSION`, named in the task note.

- [ ] **Step 1: Review 4460's carries, as its report writes them.** All three go in the wave 211 fix round 1 block. F1: the committed canary split 4/5/3 on the card arm, at 20 columns: card rows `│ opus 4 zq-c │`, `│ anary │`, `│ -x7 rest │` (unpadded), read with `COMMITTED`, refused `private-name`. A1: a four-row chain at 20 columns, `edge('opus 4 qu')`, `ill-harbour-north-wi`, `nd-east-coast-sea-gu`, `ll rest`, with a stand-in that hits only the whole name `quill-harbour-north-wind-east-coast-sea-gull`, refused `private-name`; the name is 44 characters (the report says 45, but its own rows spell 44, which this case uses), and the case's title says "a four-row chain", so the M1 case's title is not widened. F2: the block's opening comment names the `opus 4 /home/ann` over `lee rest` frame beside the F3 canary case as a second pin the first push already refused. Both frames are refused on `main` (pins): record that.
- [ ] **Step 2: Four probes**, appended after wave 258's, none asking the engine: the N2 card row `~/` at its border over `annlee rest`; the N2 card row `/home/` over `Žofie rest`; the N1 short model row over the value row (bare); the N1 card, both rows stored. Each refused here and kept on the parent commit.
- [ ] **Step 3: Update the probe case**: length 68 to 72; a comment line for wave 267 naming 65 to 68, "none asking the engine"; `expect(answers.slice(65, 69))` equal to `private-shape`, `private-shape`, `masked`, `masked`.
- [ ] **Step 4: Run the reducer suite and `recipe-hash`**. Expected: the reducer green; `recipe-hash` red on the old value only. Set the pin to the printed value with a comment: moved once by wave 267's four probes (it was `398707bad9712e6e`); the shape version did not move. Run both again: green.
- [ ] **Step 5: Commit** `test(frames): review 4460's carries, four probes and the recipe version (desktop polish wave 267)`.

### Task 4: proofs, cost, the frames note and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/frames-straddle-short-row-card-tail.md` (the task note)
- Modify: `docs/superpowers/programs/desktop-polish/box-frames-recipe.md` (claimed; the coordinator's ruling, call 6066): 12.8's N1 and N2 bullets each end with one sentence, "Closed by wave 267: see `frames-straddle-short-row-card-tail.md`."; 12.9's sentence "The committed canary cannot make the same case at 20 columns" is narrowed to the edge arm with ASCII joiners, saying the card form (F1, now a case) and the fullwidth edge form make it; 12.9's W5 bullet names the `opus 4 /home/ann` frame beside the canary case. The commit that carries it is the branch's HEAD commit and has a `Ledger-Edit:` trailer naming the ruling, as its last trailer paragraph, with no blank line before the attribution line.
- Scratch only (session temp root, never committed): the cost harness, `main`'s reducer and per-arm copies, the mutation clone.

- [ ] **Step 1: Red first.** Run this branch's suite against `main`'s `shared/framesReduce.ts` (a scratch clone at the tip with that one file put back). Record the red cases by name, and the pins green there.
- [ ] **Step 2: Mutants**, with the mutation runner the coordinator's references install (`mutation-run.py`), on the scratch clone, one edit at a time, the reducer suite run each time: the tail removed from `PATH_LIKE`; the tail removed from the home shape; the tail widened to `[^\s/]` (the rule-row case reds); the tail narrowed to ASCII (the Latin and Kawi cases red); `maskerAcrossRows` not called; its two-rows condition dropped; its stored-row condition dropped (any rows); its as-drawn half dropped; its marks-removed half dropped; its `joinSpans` half dropped; its prefilter inverted; and review 4460's two: the committed matcher read over windows of three rows of a mixed chain (A1 reds it) and over each adjacent pair (F1 reds it). Each killed by a named case, or recorded as equivalent with the reason.
- [ ] **Step 3: The yes-or-no sweep (N2).** Over every row of every corpus in Step 4 and of the fuzz (each as drawn and less its marks): rule 4's and rule 7's tests per row, rule 9's private shapes over the joined text of each frame's rows not ours, and the reduced-row chains' private-shape check over each chain's joined readings, `main`'s answer against the tip's. Expected: 0 differ. Over every frame both refuse, count the frames whose refusal WORD moved, by pair of words (the lengthened home shape runs first among the straddle checks, ahead of the masked check). Then where N2's new refusals fall: the card arm and the edge-over-ours shape.
- [ ] **Step 4: Cost against `main`**, this branch's reducer, `main`'s, and a copy with each arm off for attribution: the recorded panes (147, with no box list and with the eleven stand-ins); prose (this repository's documentation paragraphs, a 12% sample, seed 211, at 20, 40, 80 and 220 columns, hard and word wrap, bare and carded); 11.1's separate-rows corpus (seed 4316, 300 sets per width of 3 to 12 items of 1 to 8 words, four drawings: 4,800 frames, expected 0 new refusals); a fuzz of at least 100,000 frames biased to these shapes; and the straddle rows of 12.8. Per corpus: frames `main` keeps, kept here that `main` refuses (must be 0), kept frames whose stored text differs (must be 0), new refusals by arm with their share and a sample read for each class.
- [ ] **Step 5: Time.** Build N1's worst case so it reaches the new reading: 48 rows at 220 columns, every row a model row holding a whole field and value (each replaced, so the reduced text holds no field for the whole-frame mask and the frame is kept), and assert on an instrumented scratch copy that the reading ran past its prefilter. Also N2's worst case (full-width mixed card chains with cut-short heads) and a field-free frame. For each, the milliseconds per frame on `main` and here, on the box (`reduceFrame`) and the server (`checkReducedFrame` of the reduced text), aggregate and the maximum per frame.
- [ ] **Step 6: Mail the cost first, and wait for the ruling, if** new refusals pass 1% of the prose `main` keeps; or the prose rate is ten times the prototype's (1 in 6,288) or more, even under 1%; or the aggregate or the worst-case frame time passes 1.5 times `main`'s on either host.
- [ ] **Step 7: Stored rows.** Through `ccrc-api testbox status` and `ccrc-api testbox frames --build <b>` then `--frame <id>` (the box token's read), read every stored frame's served text and count, never copying the text anywhere: those the tip's check refuses; those holding a token row over a row whose content opens with a credential field's quoted value; those holding a `‹working directory›` token at a card's border or the edge over a row that opens with a path-tail character. Counts only go in the note.
- [ ] **Step 8: Suites**, each file alone, `--maxWorkers=2`, in `server/`: `frames-reduce`, `recipe-hash`, `frames-capture`, `frames-capture-frames`, `frames-result`, `frames-shape`, `frames-standing`, `frames-standing-route`, `frames-transport`, `testbox-frames-route`, the `frames-lane-*` files, `delivery-drive-frames`, `delivery-capture-frames`, `own-lists-capture-frames`, `box-frame-fixtures`, `dtbd`, every file of `single-definition/` and `rings/`, and the docs guards for the two notes; in `agent/` (after `npm ci` there), the `testbox-capture-*` files; and `tsc --noEmit` in `server/` and in `agent/`.
- [ ] **Step 9: The task note**: what was measured on `main`, each cure and why it is the shape it is, the readers each change reaches (the reducer on the box, the check on the server; not the shape rule, not the committed matcher), the version (recipe moved, from and to; shape unmoved) and what an operator sees while the box and the server differ, including the old rows still served, with Step 7's counts; red first, mutants, the sweep, cost tables, time, suites; the carries as read (F1, F2, A1, the 44); the residuals (a value split at a space inside it; a component starting with `@`, `+` or `$`; a non-ASCII component after a head that is neither cut short nor a home head, such as `/work/`); and every departure, numbered by the coordinator before the push.
- [ ] **Step 10: Commit** the task note, then the frames note's edit as the HEAD commit with its `Ledger-Edit:` trailer. Then the one push and the draft pull request, which names the ticket in words.

## Deviations found

None yet. A departure found while building is written in the task note with its reason, and its number asked of the coordinator before the push.
