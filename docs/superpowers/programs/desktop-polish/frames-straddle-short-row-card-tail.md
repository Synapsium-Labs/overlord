# Frames: a credential field over a short upper row, and a card path tail after a cut-short head (wave 267)

Desktop polish wave 267 closes review 4448's N1 and N2, the two stated limits of the frames reducer that were pre-existing on
`main` (the frames note, `box-frames-recipe.md`, 12.8). Plan: `docs/superpowers/plans/2026-12-16-frames-straddle-short-row-card-tail.md`,
with the coordinator's changes of calls 6066 and 6069 folded in. Base: `main` at 7a280396de. Every figure below was
measured on this branch against that `main`, with neutral made-up values (`Zq9opaqueValue77abc`, `annlee`, `Žofie`).

## What `main` did

At 40 and 80 columns, `main` keeps each of these, and the server's check passes the stored text:

- **N1, a credential field over a short upper row.** `xxxx opus 4 "refresh_token":` over `"Zq9opaqueValue77abc" rest`
  stores `‹model›` over the whole value row; with a box string in the context row it stores `‹working directory›` over
  it. In a card with both rows stored and the upper row short, both rows are stored whole. A context row at the edge
  ending in a no-break space, `●`, `⏺` or `│` keeps the value row. Both rows stored and bare with a decoration character
  at the break (a bullet after the colon; a value row led by `⎿` or `⏺`) are stored whole.
- **N2, a lone path component after a cut-short head.** A card row ending `~/`, `…/` or `.../` at its border over
  `annlee rest` stores `‹working directory›` over `annlee rest`; `opus 4 /home/` over `Žofie rest` stores `‹model›` over
  it. On the edge arm, a replaced row ending `~/` at the edge over a row of ours is kept too: the full-width rule is
  skipped when the next row is ours.

## The two cures

Both live in `shared/framesReduce.ts`, the one function the test box's reducer (`reduceFrame`) and the server's check
(`checkReducedFrame`) run. Neither touches the capture lane, its routes or its store, nor the shape rule
(`shared/framesShape.ts`) and the names it imports.

**N2: the path patterns take the component after a cut-short head.** `PATH_LIKE`'s cut-short alternative and the home-head
private shape (`PRIVATE_SHAPES[0]`) each end with `PATH_TAIL`, a repeated fixed class: an ASCII word character, `.` or
`-`, or any code point above U+007F except the non-ASCII whitespace, the join decoration list's non-ASCII members (read
from `FRAMES_JOIN_DECORATION`), U+2500 to U+259F, and the two guillemets the tokens use. It asks the engine for nothing:
no `\p{…}` escape and no `u` flag (review 4161's A4). Its members are written as `\uXXXX`, so none can corrupt the class,
and a case asserts that every join decoration member lies in the BMP (without the `u` flag, an astral member would
exclude a surrogate half). So a letter of any script, a code point no table assigns yet included (U+0378), is a
component, and a rule row, a border or a token never is.

The tail only lengthens a match from a start that already matched, so every reader that asks whether a row matches
answers as before: rule 4 and rule 7 per row, rule 9 over the joined text of the rows not ours, and the reduced-row
chains. The one reader that asks where a match ends, the straddle, now sees a cut-short head reach across a break into the
next row's first component. That is mostly the card arm; on the edge arm it is the head at the edge over a row of ours.
It runs on the box: on the server every replaced row is a token already, so the straddle finds no mixed chain there.

**N1: the masker reads the frame's row breaks as the whole-frame mask does.** `maskerAcrossRows`, called last in
`reduceOnce`, reads the frame's rows as drawn, each row's join decoration stripped (`joinSpans`), joined by a newline,
with the masker's credential shapes only (`CREDENTIAL_STRADDLE`, the same compiled shapes the straddle's masked check
reads), as drawn and less its marks, by position. A match whose characters come from two rows or more, at least one of
them stored, refuses `masked`. A match inside one row is that row's own rules' (rule 9, the caller's masker); a match over
replaced rows only stores nothing and is kept.

- *Why it is a reading of its own, not a widened chain* (legitimately different from the straddle: another join, the
  newline, and no width bound). Widening the chains (`wrapsInto`) to short rows would chain every word-wrapped paragraph
  for every check on both hosts and reopen 11.1's limit. This reading reads only the masker's shapes, and a newline stops
  every one of them but the field's, whose `\s*` is the only whitespace in them.
- *Why `joinSpans` alone* (call 6069, item 2, the choice left to this wave). The join decoration list is the decoration
  list plus the heavy bar, and a match across a break needs a field, space, colon or quote character on each side of it,
  never the bar. Measured: the one frame a `spans` reading alone refuses is a field over a row holding only a quote, a
  space and the bar, which holds no credential. Reading once halves the cost.
- *Which host runs it.* Both. On the box it reads the drawn rows with the replaced rows marked (the bare forms). On the
  server the rows as drawn are the received text, its tokens holding nothing, so it catches the stored-row forms (the
  card both-stored form).

## The version

The frames recipe version moved once, by four probes appended after wave 258's (none asking the engine): from
`398707bad9712e6e` to `8164e5b045eb0494`. Answers 65 to 68 are `private-shape`, `private-shape`, `masked`, `masked`; each
of the four is kept by `main`. The shape version did not move: the shape rule imports none of what changed.

**What an operator sees while the box and the server differ.** The server refuses a box result at another recipe version:
it logs `frames capture: <build> part <n>: the test box ran frames recipe version <a>, this server's is <b>; no row is
stored, asked again after the spacing`, stores no row, and the lane keeps that part unmeasured and asks again. Rows stored
at the old version are not current for the lane, but they still list as having text and are served after the new
server's check runs on them. That check catches only the card both-stored form, so a stored row holding a bare N1 form or
an N2 row stays served until its part is captured again. Measured on the stored frames (counts only, through the box
token's frames read; no text copied): the nine builds holding frames serve 208. The tip's check refuses none of them;
none holds a token row over a row opening with a quoted value; and none holds a token (`‹model›`, `‹account›` or
`‹working directory›`) ending a row over a row whose content opens with a path-tail character. So no row stored today
holds either form. The count reads a token at the end of a row's content wherever that row ends, wider than a border or
the edge, and the server's check here uses the reducer's own credential shape where the route uses the live masker.

## Review 4460's carries

As its report writes them, in the wave 211 fix round 1 block of the reducer suite. F1: the committed canary split four,
five and three over three unpadded card rows at 20 columns, read with the committed matcher, refused `private-name`. A1: a
four-row chain at 20 columns with a stand-in that hits only `quill-harbour-north-wind-east-coast-sea-gull`. The name is 44
characters: the report says 45, but its own rows spell 44, which the case uses; the case says "a four-row chain" and the
M1 case's title is not widened. F2: the block's opening comment names the `opus 4 /home/ann` over `lee rest` frame beside
the F3 canary case as a second pin the first push already refused. F1 and A1 are refused `private-name` on `main` too, so
both are pins. The frames note carries F1 and F2 in 12.9, and 12.8's N1 and N2 point here.

## Proof

**Red first.** This branch's reducer suite and recipe pin, run in a scratch clone at the tip with `main`'s
`shared/framesReduce.ts` put back: 51 failed, 254 passed, of 305. The 51 are the new N1 and N2 cases at 40 and 80 columns
(49), the probe case and the recipe pin. The kept cases and both carries are green there.

**Mutants.** 17, each one exact-text edit in a scratch clone, the reducer suite run each time (D-9873); all 17 killed:

| Mutant | Failed | Killed by |
|---|---|---|
| tail removed from `PATH_LIKE` | 11 | the `~/`, `…/`, `.../` card cases |
| tail removed from the home shape | 9 | the Latin, Kawi and U+0378 cases |
| tail widened to `[^\s/]` | 3 | the kept rule-row case |
| tail narrowed to ASCII | 9 | the Latin, Kawi and U+0378 cases |
| whitespace exclusion removed | 3 | the kept U+3000 case |
| decoration exclusion removed | 1 | the excluded-group pattern case |
| box-drawing exclusion removed | 3 | the kept rule-row case |
| guillemet exclusion removed | 3 | the kept guillemet case |
| `maskerAcrossRows` not called | 32 | every N1 refused case |
| its two-rows condition dropped | 1 | a field and value inside one stored row, the caller's masker answering no |
| its stored-row condition dropped | 2 | a field crossing a break between two replaced rows |
| its as-drawn half dropped | 2 | a value made of two combining marks |
| its marks-removed half dropped | 2 | a combining mark inside the field name |
| `spans` read in place of `joinSpans` | 1 | the heavy-bar card, both rows stored |
| its prefilter inverted | 32 | every N1 refused case |
| the committed matcher read over each adjacent pair | 3 | F1 and the M1 case |
| the committed matcher read over windows of three rows | 1 | A1 |

**The yes-or-no sweep (N2).** Over every row of every corpus below, each as drawn and less its marks, and over each
frame's rows joined with nothing, a space and a newline: `main`'s two patterns against the tip's. 0 differ in
31,002,708 reads.

**Cost against `main`.** The tip's reducer against `main`'s, with a copy with each cure off for attribution:

| Corpus | Frames | `main` keeps | Kept here, refused by `main` | Stored text differs | New refusals |
|---|---|---|---|---|---|
| recorded panes | 147 | 140 | 0 | 0 | 0 |
| 11.1's separate rows (rebuilt, D-9874) | 4,800 | 3,957 | 0 | 0 | 0 |
| prose, 12% sample | 387,664 | 307,779 | 0 | 0 | 34 (N2 34) |
| fuzz biased to these shapes | 100,000 | 30,066 | 0 | 0 | 389 (N2 268, N1 121) |

In the fuzz, the new refusals are carded but for 11 bare `masked`; the samples read are fields whose value starts the
next card row, and cut-short heads at a card's border over a word. Among frames both refuse, 18 moved word, all
`masked` to `private-shape`: the lengthened home shape runs first among the straddle checks, ahead of the masked check.
The prose sample is this repository's documentation paragraphs (seed 211, 24,229 paragraphs) at 20, 40, 80 and 220
columns, hard and word wrapped, bare and carded. Its 34 new refusals are 0.011% of the prose `main` keeps (1 in 9,052),
all carded and all N2: a home-tilde path broken across card rows (`~/.ccrc.` at a border over the next word, a path
hard-wrapped mid-component). No N1 refusal: no paragraph holds a credential field.

**Time.** Over each corpus, the tip's total against `main`'s: prose 1.05, fuzz 1.01, recorded panes 1.04, separate rows
1.14. The worst cases, at 220 columns, each built to reach what it times:

- the N1 box frame: 48 rows, each a model row holding a whole field and its value. All 48 are replaced, so the reduced text
  holds no field and the frame is kept. An instrumented copy counts both readings past the new reading's prefilter on
  the box, and none on the server, whose text is tokens only.
- the N1 server frame: a 48-row card whose only field crossing a break is in its last two rows, both stored. The server's
  check reaches the reading and refuses `masked`.
- the N2 frame: 48 full-width card rows, alternating a cut-short head at the border with a row opening with `@`, kept on
  both.
- a field-free 48-row card.

Main and the tip were timed interleaved, pass by pass, 80 passes a run, two runs, at load 6 to 15. Median milliseconds per
frame:

| Frame | Box, `main` | Box, here | Server, `main` | Server, here |
|---|---|---|---|---|
| N1 box frame | 71.6, 83.6 | 77.3, 85.7 | 9.1, 11.9 | 9.7, 19.1 |
| N1 server frame | 15.4, 82.0 | 8.0, 9.5 | 7.4, 8.9 | 8.4, 9.5 |
| N2 frame | 95.6, 104.5 | 93.3, 106.4 | 7.9, 8.9 | 8.6, 10.4 |
| field-free card | 16.7, 76.2 | 18.2, 74.7 | 8.2, 9.0 | 8.5, 10.3 |

The median ratios run from 0.98 to 1.17 times `main`, but one: the N1 box frame's server check in the second run, 1.61
(1.07 in the first). The largest maximum per frame in those runs is 276.8 ms here, against 200.6 ms on `main` (the N2 frame on
the box), and the maxima's ratios run from 0.62 to 1.66 across the runs. Every row shows pauses of about 75 ms that hit both alike: the field-free card,
where both do the same work, reads anywhere from 0.62 to 1.6 by one statistic or another. So no cost near 1.5 times held
from one run to the next. Single statistics in single runs crossed the plan's gate: a 1.61 median (the N1 box frame's server
check, second run) and a 1.66 maximum (the N1 box frame on the box, first run). So the coordinator was asked to rule
(call 6085): re-time the two server checks that crossed, in 7 paired runs, with the field-free card alongside as the
control, and hold the gate on the median of the 7 run medians.

Server check, 80 passes a run, main and the tip interleaved pass by pass, at load 5 to 12. The tip's median against
`main`'s:

| Run | N1 box frame | N2 frame | Field-free card (control) |
|---|---|---|---|
| 1 | 0.99 | 1.01 | 0.93 |
| 2 | 1.10 | 1.04 | 0.93 |
| 3 | 1.01 | 1.19 | 1.21 |
| 4 | 1.31 | 0.99 | 1.01 |
| 5 | 1.23 | 0.86 | 1.44 |
| 6 | 1.14 | 1.20 | 1.10 |
| 7 | 1.22 | 1.33 | 1.25 |
| median of medians | **1.14** | **1.04** | 1.10 (spread 0.93 to 1.44) |

Both rows are at most 1.5 times `main`, so the gate holds. The control, where both do the same work, spreads as wide as
either row.

## Residuals

- A field value split at a space inside it: the value shape stops at the newline, as the whole-frame mask's does.
- A path component that starts with an ASCII character other than a word character, `.` or `-` (`@`, `+`, `$`, `#` and
  so on): the tail never starts there. A case pins `@annlee` kept.
- A non-ASCII component after a head that is neither cut short nor a home head (`/work/` over `Žofie rest`): the path
  shape's other alternatives need two ASCII components. A case pins it kept.

## Suites

Each file alone, through `ccrc test`, `--maxWorkers=2`, at the build's tip:

- **Server:** the reducer suite (301 of 301) and `recipe-hash` (4); the frames suites `frames-capture`,
  `frames-capture-frames`, `frames-result`, `frames-shape`, `frames-standing`, `frames-standing-route`, `frames-transport`,
  `testbox-frames-route`, `frames-lane-capture`, `frames-lane-decider`, `frames-lane-store`, `build-capture-lane`,
  `box-frame-fixtures`, `delivery-drive-frames`, `delivery-capture-frames` and `own-lists-capture-frames`; and every file
  under `single-definition/` and `rings/`. 95 files, all green.
- **Agent:** 21 of its 22 `testbox-capture-*` files green. `testbox-capture-deadline` fails 9 of 34 here, and fails the
  same 9 in a scratch clone with `main`'s reducer put back. It is unchanged on `main` since the base, and its failures
  are its virtual-clock captures, which launch real processes, on a loaded box. It is not this wave's: a red `main` shows
  too, reported once.
- **Compiles:** `tsc --noEmit` exits 0 in `server/` and in `agent/`.
- **Guards:** `docs-grammar`, `anchors`, `citations`, `deviation-refs` (against `origin/main`), `ci-ledger-guard`,
  `dtbd`, `growth-check`, `oss-metadata`, `topology-clean`, `public-text`, `private-names` and
  `private-names-characterization`, each alone, all green on the pushed head.

## Departures

Two, defined in the plan's Deviations found section:

- **D-9873** (`mutation-driver`): the coordinator references' mutation runner mutates Python modules only and cannot load
  the TypeScript reducer, so the 17 mutants ran through a scratch driver in a scratch clone, one exact-text edit at a
  time, the reducer suite run each time, the file put back.
- **D-9874** (`separate-rows-rebuilt`): 11.1's separate-rows generator was never committed, so it was rebuilt from the
  frames note's description (the generator, seed 4316, 300 sets per width of 3 to 12 items of 1 to 8 words, four
  drawings, 4,800 frames) with this wave's own vocabulary of about 250 words. Its frames are not byte-identical to
  11.1's.

## Process

Every edit to the tree went through the file tools but one: an implementer changed a single import name in the reducer
suite with `sed` instead of the file tools, and reported it. The coordinator ruled it not a deviation. The mutants, the
sweep and the timing ran in scratch copies, never committed.

Tasks 1 to 3 were each built by an implementer and passed a task review. Task 4, measurement and these notes, was run by
the wave's worker itself. A final whole-branch review found no critical or important issue. Of its four minors, three
were fixed (the path tail's residual named in full in the reducer's comments, probe 65's width explained, and review
4460's F1 placed on the card case in 12.9), and one was left: the yes-or-no row list's `>= 20` bound is loose, and
guards nothing a stricter bound would.
