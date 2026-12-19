# Overlord: the standing check knows the tail (wave 396, run 6310)

Ticket `renewal-tail-aware-standing`, epic `follow-ups`. Wave 363 (#4799) left the renewal lane's standing check unaware
of exit 6, and the ruling on its last review round (call 5256) said making it tail-aware was a later wave. This is that
wave, built under the coordinator's call on this run: the deciders and their cases land here; the lane's wiring is owed
(departure `tail-lane-wiring-after-a1`), because wave 395 holds `generationsLane.ts`.

**Since wave 399** (#5242, run 6337, [`renewal-tail-lane-wiring.md`](renewal-tail-lane-wiring.md); folded on the ledger
pull request): the wiring below has landed, re-cut against wave 395's edits, so arms 1 and 2 are closed in production for
both roles. The tail read answers three words (`tailed`, `untailed`, `unread`), and on `unread` or a failed streak read
the lane waits the standing re-plan for that pass. Arm 3's log line is keyed by generation and item head. Where this note
says the wiring is owed, or "until the wiring lands", read it as this wave's state at its merge.

## In short

- **Task 1.** The standing check's deciders in `renewalFeed.ts` now take the stay's tail: whether this degraded stay
  followed exit 6 (`degradeStayTailed`). A tailed stay is owed its item at once and asks the act's own per-stay rule
  (`tailedItemStands`), and its standing raise is the degrade after exit 6's own (`none-tailed`, `standingActs`). With the
  tail absent every decider answers exactly as `main` does, so nothing changes until the lane passes it. Once it does,
  arms 1 and 2 close. The hunk that passes it, and the four lane-level cases that pin it, are under "Wiring owed" below,
  measured red without the hunk and green with it in a scratch checkout.
- **Task 2.** The comment on `answerActs` names all four arms where exit 6 is not reported. Where the item words are
  described, the comments say only the Overlord's exit-6 item says where the generation went. No behaviour change.
- **Task 3.** The raise act's memo is keyed by the programme (and still by its head). Two mutants, MK1 and MK2, red it.
- No migration, no schema change, no new `ccd` verb, and no file wave 395 holds is edited.

## Where the shipped code differs from wave 363's note

The note's wave-363 sections were written before D-9771 (the degrade streak). Trusting the code:

- The lane's standing check (`generationsLane.ts#itemStandingOf`) no longer asks `renewalItemStanding` with the `degraded`
  prefix. It asks `degradeItemStands` over the session's degrade items of every generation, for the streak (open or
  checking, or raised or closed since the streak began), and plans nothing for a noted stay the streak does not owe yet.
- So arm 1 now also covers a coordinator: its lost raise is reported by the standing raise only once its streak owes an
  item (three stays), and with no exit 6 words. Arm 2 is wider than the note says: any degrade item of the session that
  stands for the streak hides exit 6, not only an earlier stay's open item of the same generation.
- The act's per-stay rule (`renewalActs.ts#raiseDegraded`, `renewalItemStanding` on the item's head) is as the note says.

## Task 1: the tail-aware standing check

### The design (accepted by the coordinator's call on this run)

Nothing durable records the cause a step degraded on: the generation row is reset to `GEN_ACTIVE`'s counters on a degrade,
and the stay's note keeps the reason's words, not the answer. So the tail is read from the renewal itself:

- the generation's newest renewal episode **at or before** the stay (`renewEpisodeBefore` of the stay's entry plus one
  millisecond: measured, a degrade can be written in the millisecond its clearing episode began, and the strict read then
  finds no episode);
- that episode's newest answered try is exit 6 (`newestAnswerAbout`, the rule the lane's step already reads its `about` by,
  so a claim never answered keeps exit 6 and a later different answer ends it, wave 363 F4);
- and no noted stay of the same generation lies between the episode and this stay (a later walk that degraded again, out of
  `draining` or before it claimed a call, followed no answer of its own).

A read that failed, or no episode, is no tail: the streak's rule answers, as before, and no item says the unit stopped
unless the server can show the stay followed exit 6.

What stands for a tailed stay (`tailedItemStands`): the act's own rule for the tailed head (`renewalItemStanding`), so the
lane and the act ask the same; or any renewal item of the generation raised in the stay, whatever its head. The second arm
covers the step's own item raised from what the step read, and exit 6's own item raised after the generation had degraded
(`after: 'degraded'`, review 5833 F5), which already reports exit 6 for the stay. An earlier stay's plain degrade item never
stands for it (review 5833 F1), and nor does exit 6's own item of an earlier stay (review 5813 R3-2).

A tailed stay not yet noted that an item already stands for is re-planned as the plain standing raise, as `main` plans it,
so the act notes the stay and tells the session, and a coordinator short of its streak gets no second item.

### The deciders

| Decider (`renewalFeed.ts`) | Change |
|---|---|
| `newestAnswerAbout` | new: the newest answered try's `ItemAbout`; the wiring makes the lane's step use it too, one reader |
| `StayTailRead`, `degradeStayTailed` | new: the tail, from the three reads above |
| `tailedItemStands` | new: what stands for a tailed stay |
| `degradedStayItemStands` | new: the lane's one question, `tailedItemStands` for a tailed stay, else `degradeItemStands` |
| `degradeItemOwed` | takes `tailed?`: a tailed stay is owed at once |
| `degradedItemStanding` | takes `tailed?`; answers the new word `none-tailed` |
| `ItemStanding` | gains `none-tailed` (a standing word, not an item kind: `RenewalItemKind` is unchanged) |
| `standingActs` | plans the tailed standing raise for `none-tailed`: `about: 'kill-failed'`, `standing: true` |

The act needed no change for the tailed standing raise: a `raise-item` with `about: 'kill-failed'` already takes the
per-stay path under the tailed head, is noted and told once, and carries exit 6's sentence. Its how lines are the standing
re-raise's (the Overlord's say the reason was not recorded, which stays true: the degrade's own reason was not recorded,
only that it followed exit 6). A control case in the raise act set shows the act was ready.

### Each known limit, closed or kept

| Limit (wave 363's note and its last review) | Caused by the standing check? | Now |
|---|---|---|
| Arm 1: the degrade's raise lost, no earlier item | yes: the standing raise knew no tail | **closed in the deciders**; closed in the lane once the wiring lands. The standing raise is the tailed one, owed at once for either role, with exit 6's words |
| Arm 2: the degrade's raise lost while an earlier degrade item stands | yes: the standing check found that item | **closed in the deciders**, likewise: a tailed stay asks the tailed head, so an earlier plain item does not hide exit 6 |
| Arm 3: no item home, or a coordinator's programme unreadable | no: there is nowhere to raise an item | **kept**. Exit 6 reaches only the act's log line, once per generation: the `none:<genId>` memo is keyed by the generation alone, so after a degrade's line exit 6's own line is not printed |
| Arm 4: exit 6's own item lost on a step that does not degrade | no: the standing raise is planned for a `degraded` generation only | **kept**. Re-raising it needs a standing ask for an `active` or `clearing` generation, which no standing check has today |
| An old-titled item reads as exit 6's own | partly | **narrowed** once wired: an old-titled degrade after exit 6 raised in the stay (at or after its entry) stands for a tailed stay, so no second item. One raised before the stay's entry (a build before wave 363 raised it from the answer's act, before the step was written) still reads as exit 6's own item of an earlier time, so the wired check raises the tailed degrade beside it, once, now with exit 6's words. The title alone cannot tell the two apart |
| Two degrade items can stand for one generation | no: the act's per-head raise makes them (review 5833 F1) | **kept**, by design: an earlier stay's plain item never hides exit 6. The wired standing raise does the same on purpose (arm 2's closure). Closing it would mean the server closing the earlier item when the tailed one is raised, which the brief does not ask for. Each is one tap, and a late proof settles the plain one |

Red first: the six tail cases in `sim/renewalActSets.ts` fail on the base (the deciders do not exist there), and the four
lane-level cases below fail without the hunk and pass with it.

## Task 2: the comment fixes (call 5256)

- `answerActs` (`renewalFeed.ts`) lists the four arms, numbered as in the table above, and says the deciders take the tail
  and close the first two once the lane passes it.
- `KillAfter`, `RenewalItemWords` and `itemWordsOf` say that only the Overlord's exit-6 item says where the generation went
  (its `killed` words), and that a coordinator's carries exit 6's sentence and its role's how lines.

`renewalActs.ts` had no comment naming the arms; its memo field and the raise's memo now say the key holds the programme.

## Task 3: the memo key by programme

`raiseDegraded`'s memo key was `raised:<genId>:<stay>:<head>`, checked before the programme was read. It is now
`raised:<programme>:<genId>:<stay>:<head>`, checked after. Why it matters: when a coordinator's claim moves to another
programme within one stay, the store check and the lane's standing check both look at the new programme, but the old key
skipped the raise there for the rest of the process's life, while a restart (which loses the memo) raised it. With the
programme in the key the memo skips only what the store check skips, so a restart changes nothing.

The review report of the last round is not available to this run. The wave-363 note says the key was belt-and-braces
(review 5843 E, "Why it holds") and added no mutant, so nothing pinned its head either. The two mutants added are the key without the programme
(MK1) and the key without the head (MK2). If the review named other mutants, they are not recorded in the note or the code.

## The mutation table

All in the floors, all killed, measured with the runner's per-mutant report (each row's case is the first that failed):

| Id | Set | Mutant | Killed by |
|---|---|---|---|
| TL1 | `renewalFeed.ts#degradeItemOwed` | a tailed stay waits for the streak | arm 1 (raiseAfter 3, noted) |
| TL2 | same | a tailed stay asks the streak's standing | arm 2 (open, not noted) |
| TL3 | same | the tailed standing raise loses the tail | arm 1 (raiseAfter 1, not noted) |
| TL4 | same | the tailed raise never planned | arm 1 (raiseAfter 1, not noted) |
| TL5 | same | a later walk's degrade keeps the tail (the noted-stay exclusion removed) | the tail case |
| TL6 | same | the oldest answer read as the newest | the tail case |
| TL7 | same | a failed read reads as a tail | the tail case |
| TL8 | same | an earlier stay's item of any head stands | arm 2 |
| TL9 | same | only the tailed head stands for a tailed stay | what stands for a tailed stay |
| TL10 | same | a tailed stay not noted raises a second item | a tailed stay an item stands for |
| TL11 | same | another generation's stay between ends the tail | the tail case |
| MK1 | `renewalActs.ts#raiseDegraded` | the memo keyed without the programme | the memo by programme case |
| MK2 | same | the memo keyed without the head | the memo by head case |
| DS10 | `renewalFeed.ts#degradeItemOwed` | (moved, not new) a stay not noted plans nothing: its old text follows the line it deletes | the standing re-plan case |
| A6, A8 | `renewalFeed.ts#renewAnswerEvent` | (moved, not new) the degraded item not re-planned, and re-planned over an open item: `standingActs` became three lines, so each now sits on its own line with the same meaning | their cases, as before |

The floor values are unchanged (1 for both sets, every mutant killed). The lane-level cases are pinned by measuring them
with and without the hunk, not by a floor mutant: the hunk is not in this tree.

## Pins

| What | Where |
|---|---|
| arm 1, arm 2, what stands, the not-noted re-plan, the tail read (an episode in the stay's own millisecond included), absent equals `main` | `sim/renewalActSets.ts`, `degradeStreakCases` (`tailCases`), run against the real module by `continuity-renewal-feed.test.ts` |
| the memo by programme and by head; the act was ready for the tailed standing raise | `sim/renewalActSets.ts`, `raiseActCases` |
| arms 1 and 2 end to end, both roles | the four lane-level cases below, owed with the wiring |

## Wiring owed: the lane hunk and its cases (`tail-lane-wiring-after-a1`)

Apply to `server/src/continuity/generationsLane.ts` once wave 395's claim on it has ended. Measured in a scratch checkout of
this branch's base plus this wave's files: the four cases fail without it and pass with it, and with it every
`continuity-renewal*` suite (675 cases), the four `continuity-generations-*` suites (`-lane`, `-of`, `-org`, `-store`) and
the generation-day sim (234 cases over the five files) pass (review 6318 F5).
The hunk applies to `origin/main` as it stands at this wave's end: the file has not changed there since the base.

```diff
@@ the import from './renewalFeed.js'
-  actsOfStep, beforeDeadline, cardReadEventOf, handoverSince, holdOffStands, itemAboutOf, renewalFeed, itemProgrammeOf, renewalPermit,
-  RENEWAL_ITEM_HOME, degradeItemOwed, degradeItemStands, degradeStayNoted, degradeStreakOf, degradedItemStanding, renewalSessionPrefix,
+  actsOfStep, beforeDeadline, cardReadEventOf, handoverSince, holdOffStands, newestAnswerAbout, renewalFeed, itemProgrammeOf, renewalPermit,
+  RENEWAL_ITEM_HOME, degradeItemOwed, degradeStayNoted, degradeStayTailed, degradeStreakOf, degradedItemStanding, degradedStayItemStands,
+  renewalSessionPrefix,
@@ GenerationsCoord
   // D-9771: the session's degrade streak, read for a degraded generation's standing re-plan
-  | 'degradeStaysOf'
+  | 'degradeStaysOf' | 'renewEpisodeBefore'
@@ generationsPass, the clearing calls' about
-    const about = itemAboutOf([...tries].reverse().find((c) => c.answer !== null)?.answer ?? null);
+    const about = newestAnswerAbout(tries);
@@ itemStandingOf
- *  and whether an item stands for the streak (`degradeItemStands`). A streak that cannot be read re-plans the act, which reports
- *  it. This only reads the rows. */
-function itemStandingOf(coord: Pick<GenerationsCoord, 'itemsTitledFrom' | 'bindingRunsOf' | 'run' | 'degradeStaysOf'>, g: GenRow, now: number): ItemStanding {
+ *  and whether an item stands for the streak or, for a stay that followed exit 6, for the stay (`degradedStayItemStands`, wave
+ *  396). A streak that cannot be read re-plans the act, which reports it. This only reads the rows. */
+function itemStandingOf(coord: Pick<GenerationsCoord, 'itemsTitledFrom' | 'bindingRunsOf' | 'run' | 'degradeStaysOf' | 'renewEpisodeBefore' | 'renewCallsOf'>,
+  g: GenRow, now: number): ItemStanding {
   const read = coord.degradeStaysOf(g.sessionId);
   if (!read.ok) return degradedItemStanding({ noted: false, owed: false, program: false, stands: false });
+  // Wave 396: whether this stay followed exit 6, read from the newest renewal at or before it (`degradeStayTailed` decides; a
+  // read that failed is its input too). At or before: a degrade can be written in the millisecond its renewal began.
+  const episode = coord.renewEpisodeBefore(g.id, g.enteredAt + 1);
+  const calls = episode.ok && episode.episode !== null ? coord.renewCallsOf(g.id, episode.episode) : null;
+  const tailed = degradeStayTailed({ episode, calls, stays: read.rows, genId: g.id, stayAt: g.enteredAt });
   const streak = degradeStreakOf(read.rows, { genId: g.id, stayAt: g.enteredAt, at: now });
   const home = RENEWAL_ITEM_HOME[g.role];
-  const owed = home !== null && degradeItemOwed(home.raiseAfter, streak);
+  const owed = home !== null && degradeItemOwed(home.raiseAfter, streak, tailed);
   const program = owed ? itemProgrammeOf(coord, g) : undefined;
   const prefix = renewalSessionPrefix(g.sessionId);
   return degradedItemStanding({
-    noted: degradeStayNoted(read.rows, g.id, g.enteredAt), owed, program: program !== undefined,
-    stands: program !== undefined && degradeItemStands(coord.itemsTitledFrom(program, g.sessionId, prefix), g.sessionId, streak.since),
+    noted: degradeStayNoted(read.rows, g.id, g.enteredAt), owed, program: program !== undefined, tailed,
+    stands: program !== undefined && degradedStayItemStands(coord.itemsTitledFrom(program, g.sessionId, prefix), g.sessionId,
+      { n: g.n, stayAt: g.enteredAt, since: streak.since, tailed }),
   });
 }
```

The lane-level cases, inside `continuity-renewal-acts.test.ts`'s wave-363 `describe` (they use its `degradedTryOne`, `rows`
and `run`), before the "review 5833 F5" case:

```ts
    for (const role of ['overlord', 'coordinator'] as const) {
      /** Exit 6 degrades the generation and the degrade's raise throws once (the note is written before it). */
      async function lostRaise(standingFirst: boolean): Promise<Fx> {
        const { f, renews } = await degradedTryOne(role, standingFirst);
        const raise = f.s.raiseItem.bind(f.s);
        let throws = 1;
        f.s.raiseItem = ((...a: Parameters<typeof raise>) => { if (throws > 0) { throws -= 1; throw new Error('ledger busy'); } return raise(...a); }) as typeof raise;
        f.host.answers = [{ kind: 'kill-failed' }];
        await run(f, renews);
        expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
        expect(rows(f)).toHaveLength(standingFirst ? 1 : 0);
        for (let k = 0; k < 3; k++) { f.t.advance(PERIOD); await run(f, f.pass(() => hardCap(HELD)).planned.filter((x) => x.act.kind !== 'renew')); }
        return f;
      }
      it(`wave 396, arm 1 (${role}): exit 6 that degrades a generation whose raise is lost is reported by the standing raise, under the tailed head with exit 6's words, once`, async () => {
        const f = await lostRaise(false);
        const one = rows(f);
        expect(one).toHaveLength(1);
        expect(one[0]!.title.startsWith(`${renewalItemPrefix(COORD, 1)}${UNIT_STOPPED_TAIL}`)).toBe(true);
        expect(one[0]!.why).toContain('could not end the conversation (exit 6)');
      });
      it(`wave 396, arm 2 (${role}): exit 6 that degrades a generation again, its raise lost while an earlier stay's plain item is open, is reported by the standing raise beside it`, async () => {
        const f = await lostRaise(true);
        const both = rows(f);
        expect(both).toHaveLength(2);
        expect(both[0]!.title).not.toContain(UNIT_STOPPED_TAIL);
        expect(both[1]!.title.startsWith(`${renewalItemPrefix(COORD, 1)}${UNIT_STOPPED_TAIL}`)).toBe(true);
        expect(both[1]!.why).toContain('could not end the conversation (exit 6)');
      });
    }
```

Without the hunk all four fail on the title (a plain standing item) or the count (nothing raised). With it they pass.
With the wiring, a mutant on the hunk's `g.enteredAt + 1` (back to `g.enteredAt`) reds all four: that is how the
millisecond finding was measured.

## Departures

- `tail-lane-wiring-after-a1`: the lane hunk is not applied here; wave 395 holds the file. Arms 1 and 2 stay open in
  production until it lands. The coordinator dispatches the wiring as a small follow-up after wave 395 (A1) lands.
- `tail-read-at-or-before-the-stay`: the tail is read from the newest episode at or before the stay's entry, not strictly
  before it, because a degrade can be written in the millisecond its renewal began (measured in the lane-level cases).
- `stays-tail-from-the-renewal`: the tail is not a stored fact. It is derived from the renewal's calls and the noted stays,
  as accepted by the coordinator; a schema column would make it exact and is out of this wave's bounds.
- `memo-keyed-by-programme`: the memo is checked after the programme is read (one more read per skipped raise).

## Known limits

- Until the wiring lands, all four arms stand as wave 363 left them, with the scope this note corrects above.
- Once wired, a stay can read as tailed when it did not follow exit 6 in two narrow paths, each needing a lost write as well
  (path 1 a lost raise and the Overlord's write-set step, path 2 a lost note; wave 399's note, task 3, and review 6318 F1):
  1. the generation went back to `active` after exit 6 (exit 6's own item says so), a later walk was degraded by a lasting
     refusal before it claimed a call, and that degrade's raise was lost too;
  2. a stay of the generation between the episode and this stay whose note could not be written.

  The standing raise then says the unit stopped, which is true of the generation since that exit 6, but not this degrade's
  cause. A normal degrade is never affected: its step raises an item in the stay, which stands. The arm 1 and arm 2 cases
  of `tailCases` (`sim/renewalActSets.ts`) run the deciders' composition, not the lane; the lane cases that prove both
  arms end to end landed with the wiring (review 6318 F4).
- Arm 3 and arm 4 are kept (table above).
- The two degrade items for one generation, and the old-titled item raised before its stay's entry, are kept (table above).
- The tailed standing raise reads the standing re-raise's how lines, which say the reason was not recorded.

## Waves left

- The wiring (`tail-lane-wiring-after-a1`): the hunk and the four cases above, after wave 395 lands.
- Arm 4, if wanted: a standing ask for exit 6's own item on a generation that did not degrade.
- Arm 3's log line: key the `none:` memo by the head, so exit 6's own line is printed after a degrade's (a one-line change
  with its own case).

## D-numbers

Four numbers were issued to this wave, 9919 to 9922. This wave has no plan to define them in, so none is spelled with
its prefix here: no tracked file may name a number above the ledger's high-water until a plan's Deviations section
defines it (`deviation-refs`). The first two are used: 9919 for the tail-aware standing deciders (the tail derived from
the renewal, the per-stay standing of a tailed stay, the wiring owed), 9920 for the memo keyed by programme. 9921 and 9922
are returned unused. The coordinator defines 9919 and 9920 on its ledger pull request.
