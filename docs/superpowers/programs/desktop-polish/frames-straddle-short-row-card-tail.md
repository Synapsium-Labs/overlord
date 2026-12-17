# Frames: a credential field over a short upper row, and a card path tail after a cut-short head (wave 267)

Desktop polish wave 267 closes review 4448's N1 and N2, the two stated limits of the frames reducer that were pre-existing on
`main` (the frames note, `box-frames-recipe.md`, 12.8). Plan: `docs/superpowers/plans/2026-12-16-frames-straddle-short-row-card-tail.md`,
with the coordinator's changes of calls 6066 and 6069 folded in. Base: `main` at 7a280396de. Every figure below was
measured on this branch against that `main`, with neutral made-up values (`Zq9opaqueValue77abc`, `annlee`, `Žofie`).
Fix round 1 (review run 6225, the coordinator's call 6106) adds two cures in code, F1 and F2, pins the residuals F3 and
F4, kills review run 6225's surviving mutants, and corrects this note; its own section follows the two cures.

Figures from scratch drivers, never committed (the yes-or-no sweep, every cost corpus and its generators, the timing,
the mutant driver, the instrumented prefilter count and the stored-row counts): each is a measurement this note
reports, and none can be rerun from the tree. The cases, the probes and the recipe pin are committed.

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
  list plus the heavy bar (and, since fix round 1, the double bar), and a match across a break needs a field, space, colon
  or quote character on each side of it, never a bar. Measured: the one frame a `spans` reading alone refuses is a field
  over a row holding only a quote, a space and the bar, which holds no credential. Reading once halves the cost.
- *A row of ours is a stored row* (review run 6225's F10). A row of ours is kept byte for byte, so the reading counts it
  as stored: a model row ending in a field name over a row of ours that opens with a quoted value (`opus 4
  "refresh_token":` over `"ours text here"`) is refused `masked`, where `main` keeps it. The safe direction, a blank cost;
  a case pins it.
- *Which host runs it.* Both. On the box it reads the drawn rows with the replaced rows marked (the bare forms). On the
  server the rows as drawn are the received text, its tokens holding nothing. Measured on the server's check at the fix
  round's head, at 40 and 80 columns (review run 6225's F9): it refuses `masked` a field and its value both stored, bare
  (plain, with a bullet at the break, with the value row led by `⎿` or `⏺`) and in a card (light, heavy or double); it
  passes a token row over the value row (bare or in a card), a token row over a colon-led value row, and a token row, a
  colon row, then the value row, since a token holds no field.

## Fix round 1: a card row one cell short of its bar, and the double bar

Review run 6225 measured two leaks the first push left, both kept by `main` too, and the coordinator ruled both closed in
code (call 6106).

**F1, a card row one cell short of its bar.** Card rows `│ xxxxxxxxx see opus 4 ~/  │` (the content ends one cell before
the padding space) over `│ 漢字 rest │` were kept with `‹working directory›` stored over `漢字 rest`; `opus 4 /home/` the
same, with `‹model›`. A wide character that does not fit in a card's last cell is wrapped whole and leaves that cell
blank, so the card arm, which chained a row only when its end was the bar alone or one space and the bar, saw no wrap.
The edge arm reads the same case at the pane's edge (`runsToTheEdge`: one cell short and the next row's first character
two cells). Now the card arm does too (`cardEnds`): two spaces and the bar end a card row when the next row's content
opens with a two-cell character, read by the same `firstCells` the edge arm reads. Two cells short, or one cell short over
a narrow character, is not chained, as on `main`; cases pin both kept.

**F2, the double bar.** A card drawn with the double bar (U+2551) was read by no arm: `║ see "refresh_token": ║` over
`║ "Zq9opaqueValue77abc" rest ║` kept the field and its value whole (and the server's check passed it), and `║ … ~/ ║`
over `║ annlee rest ║` kept `annlee`. The double bar is now on the join decoration (`FRAMES_JOIN_DECORATION`), so every
reading of a break strips it as it strips the heavy bar, and the card arm reads a double-bar card as it reads a heavy one.
The card arm reads each bar off the decoration list by its own set (`CARD_WEIGHTS`): the heavy arm by the decoration list
and the heavy bar alone, exactly as on `main`, so a heavy card row whose content ends in a double bar is still chained
(main chains it; reading the heavy arm by the whole join decoration would not, and a case pins it); the double arm by the
decoration list and the double bar, its content holding none of the three bars, so a double-bar card of two columns is
not chained (a case pins it kept, as a light card of two columns is). Every row break `main` chains is still chained. Each reader
of the join decoration but the masker's also reads a row by the decoration list, so a row's join reading differs from
`main`'s only where the double bar stands in a run of decoration at the row's end.

A double-bar card as wide as the pane is chained by the edge arm, as `main` chained it (the double bar is no decoration,
so a row ending in it reads as at the edge), and its join reading now strips the bar: at 40 columns a double-bar card
row short of its border over `annlee rest` is refused, where `main` keeps it. The safe direction, as a heavy card of that
width already is; a case pins it.

**The residuals the coordinator ruled stated** (F3 and F4), each pinned by a case that asserts today's keep, so a later
cure turns it red on purpose:

- F3: a field opened at the end of the upper row, its value's opening quote there, with the value on the next row
  (`xxxx see "refresh_token": "` over `Zq9opaqueValue77abc" rest`, both stored, and the same under a model row); and a
  value hard-wrapped across rows whose head rows are replaced (`opus 4 "refresh_token": "Zq9opaque` over
  `Value77abc" rest`, and over three rows with the first two replaced). The masker joins the rows with a newline, as the
  whole-frame mask does, and the value shape stops at it. Joining with a space instead would refuse them: that is the
  mutant these cases kill.
- F4: a light card row over a heavy one, or the reverse (`│ … ~/ │` over `┃ annlee rest ┃`): the card arm needs both rows
  of one weight.

## The version

The frames recipe version moved once against `main`, by six probes appended after wave 258's (none asking the engine):
from `398707bad9712e6e` on `main` to `2b6c3cf228001afe`. The first push's four probes made it `8164e5b045eb0494`; fix
round 1 appended two more for F1 and F2 together, and moved it once more within the wave. Answers 65 to 68 are
`private-shape`, `private-shape`, `masked`, `masked`; 69 (a card row ending in `~/` one cell short of its border over a
row opening with a wide character) is `private-shape`, and 70 (a double-bar card with a field and its value both
stored) is `masked`. Each of the six is kept by `main`; the other 64 answers are unchanged by fix round 1 (measured: the fingerprint less probes 69 and 70 equals the first push's). The
shape version did not move: the shape rule imports none of what changed. Probe 65's comment no longer says why it is
drawn 36 wide (review run 6225's F7): the reason it gave was false (the 20-wide drawing is kept by `main` and refused
here, as the 36-wide one is), and the width is not load-bearing.

**What an operator sees while the box and the server differ.** The server refuses a box result at another recipe version:
it logs `frames capture: <build> part <n>: the test box ran frames recipe version <a>, this server's is <b>; no row is
stored, asked again after the spacing`, stores no row, and the lane keeps that part unmeasured and asks again. Rows stored
at the old version are not current for the lane, but they still list as having text and are served after the new
server's check runs on them. That check refuses a field and its value both stored, bare or in a card of any of the three
weights, and passes a token row over the value row, a token row over a colon-led value row, and a token, a colon row and
the value row (measured at the fix round's head; the list is in the N1 cure above, review run 6225's F9). So a stored row
holding an N1 form whose field row was replaced, or an N2 row, stays served until its part is captured again. Measured on
the stored frames (counts only, through the box token's frames read; no text copied), at the fix round's head: the ten
builds listed serve 208 frames with text. The check refuses none of them; none holds a token row over a row opening with
a quoted value, nor (the predicate widened in fix round 1 to F9's forms) over a row opening with a colon and a quoted
value, nor over a colon-only row then a quoted value; and none holds a token (`‹model›`, `‹account›` or `‹working
directory›`) ending a row over a row whose content opens with a path-tail character. So no row stored today holds either
form. The count reads a token at the end of a row's content wherever that row ends, wider than a border or the edge, and
the server's check here uses the reducer's own credential shape where the route uses the live masker.

## Review 4460's carries

As its report writes them, in the wave 211 fix round 1 block of the reducer suite. F1: the committed canary split four,
five and three over three unpadded card rows at 20 columns, read with the committed matcher, refused `private-name`. A1: a
four-row chain at 20 columns with a stand-in that hits only `quill-harbour-north-wind-east-coast-sea-gull`. The name is 44
characters: the report says 45, but its own rows spell 44, which the case uses; the case says "a four-row chain" and the
M1 case's title is not widened. F2: the block's opening comment names the `opus 4 /home/ann` over `lee rest` frame beside
the F3 canary case as a second pin the first push already refused. F1 and A1 are refused `private-name` on `main` too, so
both are pins. The frames note carries F1 and F2 in 12.9, and 12.8's N1 and N2 point here.

## Proof

**Red first, at the first push.** This branch's reducer suite and recipe pin, run in a scratch clone at the tip with `main`'s
`shared/framesReduce.ts` put back: 51 failed, 254 passed, of 305. The 51 are the new N1 and N2 cases at 40 and 80 columns
(49), the probe case and the recipe pin. The kept cases and both carries are green there.

**Mutants, at the first push.** 17, each one exact-text edit in a scratch clone, the reducer suite run each time (D-9873); all 17 killed:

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

These are the first push's 17 runs. Review run 6225 found five more single edits that left every case green, and
argued two others equivalent; fix round 1 adds the cases that kill the five (the tables below). One edit of this
wave's own was argued equivalent and not run until fix round 1: dropping the masker's skip of a match that starts at a
newline (`if (owner[s] === -1) continue;`). It is equivalent: every masker shape, read as the straddle reads it, starts
with `s`, `e` or the field's opening quote, so no match starts at a newline. Measured at the fix round's head: with the
skip dropped, all 348 cases of the reducer suite and the recipe pin stay green.

**Fix round 1: red first.** The fix round's first 39 cases, written before the code, run against the first push's
reducer (32494774): 17 failed of 340, the F1 and F2 refusals at 40 and 80 columns (16) and the join decoration's pin.
Every frame F1 and F2 name was kept by `main` and by the first push. The same suite at the fix round's head with
`main`'s `shared/framesReduce.ts` put back: 83 failed of 348; 31 of the fix round's 43 cases fail there, and the 12
that pass are the kept pins (F1's two, the 80-column double-bar card short of its border, the two-column double-bar
card at both widths, F3's four, F4's two, and the white space table, which `main`'s tail-less patterns pass).

**Fix round 1: mutants.** 13, each one exact-text edit in a scratch clone at the fix round's head, the reducer suite and
the recipe pin run each time (D-9873's driver); all 13 killed. The head itself: 348 of 348 green.

| Mutant | Failed | Killed by |
|---|---|---|
| review run 6225's: the path tail's ASCII class without `.` and `-` | 4 | F5's components starting with a dot and a dash |
| review run 6225's: the path tail's ASCII class cut to letters | 4 | F5's components starting with a digit and an underscore |
| review run 6225's: the white space exclusion cut to four members | 1 | F5's table of all twenty members |
| review run 6225's: the box exclusion cut to U+2500 to U+2503 | 1 | F5's table (U+2504, U+2551, U+2580, U+259F) |
| review run 6225's: the masker's newline joiner made a space | 4 | F3's four kept pins |
| review run 6225's: the masker called ahead of the straddle's checks | 2 | F5's frame both refuse, which answers `private-shape` |
| F1's two-spaces branch removed | 7 | F1's refusals, probe 69 and the recipe pin |
| F1's branch without its wide-character condition | 4 | F1's kept pins, and the heavy card arm's kept bounds |
| the double arm removed | 4 | F2's refusals and F1's double-bar refusal, at 80 columns |
| the double bar taken off the join decoration | 18 | every F2 case, the join decoration's pin, probe 70 and the recipe pin |
| the heavy arm read with the double bar a decoration too | 1 | the heavy card whose content ends in a double bar, at 80 columns |
| the double arm's content allowed the light and heavy bars | 2 | the two-column double-bar card, kept |
| the light arm taking a heavy next row | 2 | F4's kept pin |

The last mutant was first spelled so that it changed nothing (it read the next row's lead by the decoration list, where
the heavy bar is never a lead), and every case stayed green; respelled to read the next row by the join decoration, it
reds F4's pin.

**Each new case, what it was written against, its red, its green.** At 40 and 80 columns unless named; "first push" is
32494774, the fix round's head is the commit this note ships in.

| Case | Written against | Red | Green |
|---|---|---|---|
| F1: `~/` and `/home/` one cell short over a wide component, and `~/` in a double-bar card | the report's kept frames | first push and `main` (6 and 6) | fix round's head |
| F1: one cell short over a narrow component, two cells short over a wide one, kept | the mutant without the wide-character condition | that mutant (2) | `main`, first push, head |
| F2: a field and value both stored, `~/` and `/home/` at the border, a wrapped key, in a double-bar card; the server's check of the first | the report's kept frames | first push and `main` (10) | head |
| F2: a heavy card row whose content ends in a double bar, a key across it | the heavy arm read by the whole join decoration | that mutant (1, at 80) and `main` (2) | head |
| F2: a double-bar card row short of its border, kept at 80, refused at 40 | the double bar off the join decoration (at 40) | that mutant (1); `main` (at 40) | head |
| F2: a double-bar card of two columns, kept | the double arm's content allowing the other bars | that mutant (2) | `main`, first push, head |
| F3: the field opened at the end of the upper row; the hard-wrapped value with its head rows replaced, kept | the newline joiner made a space | that mutant (4) | `main`, first push, head |
| F4: a light card row over a heavy one, kept | the light arm taking a heavy next row | that mutant (2) | `main`, first push, head |
| F5: a component starting with a dot, a dash, a digit, an underscore | the two class mutants | those mutants (4 and 4); `main` (8) | first push, head |
| F5: a frame both the straddle and the masker refuse answers `private-shape` | the masker called first | that mutant (2); `main` (2) | first push, head |
| F5: every white space member and four of the box range, at the pattern | the two exclusion mutants | those mutants (1 and 1) | `main`, first push, head |
| F10: a model row ending in a field name over a row of ours opening with a quoted value, refused | `main`'s keep | `main` (2) | first push, head |

**The yes-or-no sweep (N2).** Over every row of every corpus below, each as drawn and less its marks, and over each
frame's rows joined with nothing, a space and a newline: `main`'s two patterns against the tip's. 0 differ in
31,002,708 reads at the first push, and 0 in 33,585,308 at fix round 1's head (its corpora below).

**Cost against `main`**, measured again at fix round 1's head (review run 6225's F6 asked for the rows the first push
left out: the straddle rows of 12.8, the recorded panes with no box list and with the eleven stand-ins apart, and each
corpus's share). The head's reducer against `main`'s, with a copy with each cure off (N1, N2, F1, F2) for attribution:
a new refusal is put to every cure whose copy keeps the frame.

| Corpus | Frames | `main` keeps | Kept here, refused by `main` | Stored text differs | New refusals, share of what `main` keeps, by cure |
|---|---|---|---|---|---|
| recorded panes, no box list | 147 | 140 | 0 | 0 | 0 |
| recorded panes, the eleven stand-ins (rebuilt, D-TBD-standins-rebuilt) | 147 | 129 | 0 | 0 | 0 |
| 11.1's separate rows (rebuilt, D-9874) | 4,800 | 3,957 | 0 | 0 | 0 |
| 12.8's straddle rows (rebuilt, D-TBD-straddle-corpus-rebuilt) | 23,690 | 997 | 0 | 0 | 84, 8.4%: N1 84 |
| prose, 12% sample | 387,856 | 307,989 | 0 | 0 | 33, 0.011% (1 in 9,333): N2 33 |
| fuzz biased to N1 and N2 (seed 267) | 100,000 | 30,066 | 0 | 0 | 389, 1.29%: N2 268, N1 121 |
| fuzz biased to F1 and F2 (seed 6225) | 50,000 | 27,472 | 0 | 0 | 3,234, 11.8%: N2 1,077, F2 572, N2 and F2 1,228, N2 and F1 164, N2, F1 and F2 147, N1 34, N1 and F2 12 |

The first push's figures, where they differ: prose 387,664 frames, `main` keeping 307,779 and 34 new (the sample is
drawn from this repository's documentation, which this branch's notes have grown since); the recorded panes were one
row, 147 frames and 140 kept, with no box list. The seed-267 fuzz is unchanged: F1 and F2 add no refusal to it.

Samples read, one class at a time. The straddle rows' 84 are N1's own form: a credential field broken at the space after
its colon, the value opening the next row, with the field's row replaced (UP) or the value's row replaced (DOWN), bare
and carded, at 40, 80 and 220 columns, 7 in each of those twelve. In the
seed-267 fuzz, the new refusals are carded but for 11 bare `masked`: fields whose value starts the next card row, and
cut-short heads at a card's border over a word. In the seed-6225 fuzz: double-bar and heavy cards with a cut-short head
at the border over a component (N2 with F2 when the card is double), a row one cell short over a wide character (F1), a
key or a field wrapped inside a double-bar card (F2), and, at 20 columns, double-bar cards as wide as the pane, which the
edge arm chains and whose bar the join reading now strips (F2's blank cost, stated in the fix round's section). Among
frames both refuse, 18 moved word in the seed-267 fuzz and 4 in the seed-6225 one, all `masked` to `private-shape`: the
lengthened home shape runs first among the straddle checks, ahead of the masked check. The prose sample is this
repository's documentation paragraphs (seed 211) at 20, 40, 80 and 220 columns, hard and word wrapped, bare and carded.
Its 33 new refusals are all carded and all N2: a home-tilde path broken across card rows (`~/.ccrc.` at a border over
the next word, a path hard-wrapped mid-component). No N1 refusal: no paragraph holds a credential field. No refusal in
the prose needs F1 or F2: each of the 33 is refused by the copy with F1 off and by the copy with F2 off.

**Time, at the first push** (fix round 1's head is timed again below). Over each corpus, the tip's total against
`main`'s: prose 1.05, fuzz 1.01, recorded panes 1.04, separate rows 1.14. The worst cases, at 220 columns, each built to reach what it times:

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

The median ratios run from 0.98 to 1.17 times `main`, but three: the N1 box frame's server check in the second run, 1.61
(1.07 in the first), and the N1 server frame on the box, 0.52 and 0.12, where this code refuses the frame `masked` and
stops early (the server's check of that frame is 1.14 and 1.07). The largest maximum per frame in those runs is 276.8 ms here, against 200.6 ms on `main` (the N2 frame on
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

**Fix round 1: time again, at its head.** The card arm now reads two bars by their own sets and the double bar is on the
join decoration, so every worst case was timed again on both hosts, with a fifth frame: the N2 frame drawn with the
double bar (48 card rows at 220 columns, a cut-short head at the border over a row opening with `@`, kept on both). 7
paired runs, 40 passes a run, `main` and the head interleaved pass by pass, at load 7 to 27. The head's median against
`main`'s, the median of the 7 run medians:

| Frame | Box | Server | Box, ms, `main` and here |
|---|---|---|---|
| N1 box frame | 1.06 | 1.11 | 85.2, 91.0 |
| N1 server frame | 0.45 (refused early) | 0.99 | 24.0, 10.9 |
| N2 frame | 1.03 | 1.08 | 103.4, 107.7 |
| field-free card (control) | 1.21 | 1.19 | 24.5, 80.2 |
| double-bar N2 frame | **1.42** | 1.12 | 79.4, 109.0 |

Every row is at most 1.5 times `main`, so the gate holds as call 6085 set it. The double-bar frame is the one near it, and
the reason is structural: `main` reads a double-bar card as no card at all, so it chains and joins none of its rows; the
head reads it as it reads a light card. Its time here, 109.0 ms, is what `main` spends on the same rows drawn with the
light bar (the N2 frame, 103.4 ms). Its run medians were 1.36 to 1.54 (one run past 1.5, at load 9), and 4.67 in one run
where `main`'s passes were fast and the head's were not. Two maxima in the 280 passes of each frame were single pauses,
not a cost: 6.9 s (the N1 box frame, the run at load 27) and 7.0 s (the double-bar frame, the run at load 9), where the
same frames' maxima in the other six runs were 177 to 275 ms. The control's spread (run medians 0.88 to 3.64 on the box)
is the load's: both do the same work there.

Over each corpus as a whole, the head's total against `main`'s: recorded panes 1.18 (with no box list; 6.5 s in all) and
1.03 (with the stand-ins), separate rows 1.02, the straddle corpus 1.01, prose 1.08, the fuzz 1.08, and the fuzz biased
to fix round 1's shapes 1.14.

## Residuals

- A field value split at a space inside it: the value shape stops at the newline, as the whole-frame mask's does.
- A field opened at the end of the upper row, its value's opening quote there, with the value on the next row; and a
  value hard-wrapped across rows whose head rows are replaced (review run 6225's F3, the coordinator's ruling). The same
  stop at the newline. Cases pin both kept, at 40 and 80 columns.
- A light card row over a heavy one, or the reverse (review run 6225's F4, the coordinator's ruling): the card arm needs
  both rows of one weight. A case pins it kept.
- A card row two cells or more short of its border over a wide character, and a double-bar card of two columns: kept,
  as on `main`; cases pin both.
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

Four, in the plan's Deviations found section; the last two are fix round 1's, written `D-TBD-<slug>` for the
coordinator to number:

- **D-9873** (`mutation-driver`): the coordinator references' mutation runner mutates Python modules only and cannot load
  the TypeScript reducer, so the 17 mutants ran through a scratch driver in a scratch clone, one exact-text edit at a
  time, the reducer suite run each time, the file put back.
- **D-9874** (`separate-rows-rebuilt`): 11.1's separate-rows generator was never committed, so it was rebuilt from the
  frames note's description (the generator, seed 4316, 300 sets per width of 3 to 12 items of 1 to 8 words, four
  drawings, 4,800 frames) with this wave's own vocabulary of about 250 words. Its frames are not byte-identical to
  11.1's.
- **D-TBD-standins-rebuilt**: the eleven stand-ins earlier waves read the recorded panes with were never committed, so
  the list was rebuilt (the probe table's six box strings and five neutral ones, five of the eleven with spaces).
- **D-TBD-straddle-corpus-rebuilt**: 12.8's straddle corpus was never committed, so it was rebuilt from 12.1's and 12.8's
  words (seven replaced rows beside thirteen shapes, every split, UP, DOWN and over three rows, four widths, bare and
  carded). Its counts are its own, not 12.8's.

## Process

Every edit to the tree went through the file tools but one: an implementer changed a single import name in the reducer
suite with `sed` instead of the file tools, and reported it. The coordinator ruled it not a deviation. The mutants, the
sweep and the timing ran in scratch copies, never committed.

Tasks 1 to 3 were each built by an implementer and passed a task review. Task 4, measurement and these notes, was run by
the wave's worker itself. A final whole-branch review found no critical or important issue. Of its four minors, three
were fixed (the path tail's residual named in full in the reducer's comments, probe 65's width explained, and review
4460's F1 placed on the card case in 12.9), and one was left: the yes-or-no row list's `>= 20` bound is loose, and
guards nothing a stricter bound would.

Two of the first push's commits hold more than their subjects say (review run 6225's F11; no history is rewritten).
d3cb62ed20, `test(frames)`, also renames the straddle's masker shapes `MASKER_ACROSS` to `CREDENTIAL_STRADDLE` and routes
the straddle's masked check through them (no behaviour change: the suite and the probe table are unchanged by it), and
replaces a kept case that could not cross a break (its second row did not open with a quote) with one that does.
697b01b420, `test(frames)`, also adds the four probes to `reducerFingerprint`, which is shared code.

Fix round 1 (call 6106) was built by the wave's worker itself, red first: the cases first (run red against the first
push's reducer), then the code, then the mutants, each in a scratch clone, then these notes. Its cases are three
commits: the code with the first 39 cases, then the heavy card whose content ends in a double bar, then the two-column
double-bar card, the last written after its mutant survived the first mutant run.
