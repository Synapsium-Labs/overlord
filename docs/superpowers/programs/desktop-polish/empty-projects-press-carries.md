# Empty projects: the press carries (wave 271, review 4409)

Wave 271 carries review 4409's three findings on the card hand (`useCardHand` in `FleetCards.tsx`) of the empty projects
section (`empty-projects-section.md`). The plan is `docs/superpowers/plans/2026-12-18-empty-projects-press-carries.md`.
Measured on `main` at `830a7586a2`. The coordinator ruled in call 6348: E1 and E2 are defects, cured in the press
tracking; E3 gets words only, with no new hold rule. Call 6349 gave the go, and moved the section note's new words into
this note (below) for the coordinator to fold on its ledger pull request. This pull request edits no existing ledger
file.

What waves 206 and 208 settled is unchanged: the section's members and closed default, the hold rules
(`noSessionsCard`), the card markup `older-server-render` compares byte for byte, and no new server field. There are no
new rows, no new words at rest and no new spoken words.

## Measured on main

Chrome for Testing 153, headless, through playwright-core, at 1440 with a touch screen, and jsdom 30.

The order a real Chrome sends:

| Input | Events |
|---|---|
| A touch tap | `pointerdown` (pointer id N, `touch`, primary), `pointerup`, `focusin`, `click` (a `PointerEvent`, pointer id N, not primary, `detail` 1) |
| A second finger | `pointerdown` (pointer id M, not primary); with two fingers down, no click for either |
| Enter on a focused button | `keydown`, `click` (pointer id -1, pointer type '', `detail` 0), `keyup` |
| A mouse click while a finger is held | `pointerdown` (pointer id 1, `mouse`), `focusin`, `pointerup`, `click` (pointer id 1, `detail` 1) |

jsdom's `fireEvent.click` is a `MouseEvent` with no pointer id and `detail` 0.

| Item | Class | What a person met on main |
|---|---|---|
| E1, overwrite | defect | Finger 1 on a card of the open section, finger 2 on another card. A session starting in the first card moved it into the list under finger 1: the hand kept one press for every pointer, and finger 2's took it. |
| E1, end by release | defect | Finger 1 lifted. After the 500 ms tap wait the other finger's press ended, and its card moved under it (a session row was under the finger afterwards). |
| E1, end by another pointer's click | defect | A mouse click while a finger was held ended the finger's press. The finger's card moved, the finger's release landed on the section's toggle, and its click folded the section. |
| E2 | defect | Focus on a card of the open section, a finger on another card, Enter pressed. The keyboard's click (pointer id -1, `detail` 0) landed the touch press: the hand left the focused card, the card moved into the list, and focus dropped to the page. |
| E3 | wording | Section 1's "Nothing moves under the pointer … While a press is down the hand does not change" was false for E1 and E2, and it is not true of every card (the sighting below). |

**A measured sighting, not built (call 6348).** In a real Chrome, a mouse press held on `project-b`, the second listed
card. `project-a`, the card above it, lost its last session during the press and went into the section, so `project-b`
moved up and the pointer was then over the section's toggle. The release opened nothing (the path stayed `/fleet`). The
hold covers the hand's card and each pressed card; it does not cover a card that is neither, so the cards below such a
card shift. The coordinator ruled this a wording matter for this wave: no new hold rule.

## The cure

The press decisions moved from the hook to a pure model, `pwa/src/fleet/cardHand.ts` (L1, no runtime import, no timer,
no I/O). The hook keeps the listeners and the timers and asks the model.

- The model keeps one press per pointer id, in press order. A re-press of one pointer replaces its entry and is the
  newest.
- A read (focus) with presses down is recorded on every press and moves no hand.
- A click lands only its own pointer's press. A click with a pointer id lands that press if it is down, else none, so a
  keyboard's click (-1) or another pointer's lands nothing. A click with no pointer id (jsdom, an engine whose click
  carries none) lands the newest press when it is a pointer's (`detail` above 0), and none when it is a keyboard's.
- A release arms that pointer's own click wait, which ends that press alone. A `pointercancel` ends its own pointer's
  press. A context menu ends its own pointer's press, or every press when it names none (the keyboard's -1 ends none).
  The window's blur ends every press, each with what focus said.
- The hand's cards are the hand and every press's card. The hook hands React the same set while its members are
  unchanged, and `NO_HAND` when it is empty.
- A pointer event whose pointer id is not a number is read as pointer 0. For a click or a context menu, no number means
  no pointer named.
- A stale press (fix round 1, review 6336 F2, call 6363). A primary touch or pen press ends every other held press of
  its own pointer type, each as a press that ended with no click (the hand takes what focus alone said, never what the
  press itself said). A primary pointer means no other pointer of that type is down, so a press that is still held
  lost its release. The model is never told of a release, though, so it cannot tell a lost release from a tap that was
  released and still waits for its click or its landing: the rule ends that tap too, and it never lands (review 6340
  F1, fix round 2). `main`'s one slot lost such a tap the same way. The model decides it; the hook
  passes the press's pointer type and whether it is primary. A timer an ended press leaves acts on a pointer with no
  press down, which the model ignores, and a new press of that id clears it. A mouse press, a second finger's press
  (not primary) and a press of another pointer type end nothing.

For a single pointer the hook behaves as before, with three differences. Two are intended: a click with `detail` 0 and
no pointer id lands no press, and a click from a pointer with no press down lands nothing. The third follows from the
per-pointer click wait. A tap whose click never comes, such as a long press, keeps its card held for its own 500 ms
click wait. On `main` the next `pointerdown` dropped it at once.

## Tests

Red first on the unchanged hook, green after:

- `cardHand.test.ts` (new, 13 rows): red with the module missing, green 13 of 13.
- `fleet-empty-projects.test.tsx`: on the unchanged hook, 4 failed and 41 passed. The four new rows each failed on the
  section's membership (`[]` where `['project-z']` was expected): E1 second finger, E1 release, E1 mouse tap, E2
  keyboard click. Every old row was green. After the cure, 45 of 45. The task review added a fifth row, "E1: a finger's
  tap while a mouse press is held lands the finger's press only", which M3 turns red (below); with it, 46 of 46.
- `fleet-empty-projects.browser.test.ts`, in a real Chrome, both skins at 1440 with a touch screen: on the unchanged
  hook, 6 failed and 10 passed, the three new cases in each skin:
  - second finger: `expected { card: 'project-e', head: false } to deeply equal { card: 'project-e', head: true }` (the
    element under finger 1 was no longer its card's head);
  - mouse tap while a finger is held: the section held `project-f`, `project-g` where `project-e`, `project-f`,
    `project-g` was expected;
  - Enter while a finger is held: the same.
  After the cure, 16 of 16.
- The existing jsdom clicks that end a press now carry `detail: 1`, the shape of a pointer's click in an engine whose
  click carries no pointer id. The archived-row tap case came last, in fix round 1 (review 6336 F3). Its comment now
  says what happens: the click lands the row's press, and the landing runs after the click's handlers, on a zero
  timeout. No other line of those cases changed.
- Fix round 1 (review 6336) adds five jsdom rows and five model rows:
  - F2: "E1: a new primary finger ends a finger press whose release never came: its card is no longer held" was red on the source
    at `062bdffb1b` (`expected [ 'project-z' ] to not include 'project-z'`) and is green after.
  - F2, model: a primary touch press ends an earlier touch press, and the hand takes what focus said; a primary pen
    press ends an earlier pen press and not a touch press; a second finger, a primary mouse, and a primary touch over a
    mouse press end nothing.
  - F1: four rows, each green at `062bdffb1b` and red only under its own mutant (O2 to O5, below). One finger's
    `pointercancel` ends only its own press. A context menu naming one pointer ends only its press. Another pointer's
    click does not cancel a released finger's click wait. Another pointer's press does not cancel a tap's landing.
  - After the round: `cardHand.test.ts` and `fleet-empty-projects.test.tsx` together pass 69 of 69, the Chrome file
    16 of 16, and the pwa typecheck is clean. Every pwa test file related to `FleetCards.tsx` and `cardHand.ts` passes:
    96 files, 3015 tests (1 expected fail, 2 skipped).
- Fix round 2 (review 6340) adds three model rows and one jsdom row, with no behaviour change:
  - F2, model: a primary touch press ends a stale press with what focus said, never with what that press itself
    said (red under N3); a primary re-press of the same touch or pen pointer replaces its press and does not end it
    (red under N5); a primary press of a pointer type that is not touch, pen or mouse ends nothing (red under N8). Each
    is green at the tip.
  - F1: "E1, a recorded limit (review 6340 F1): a primary finger's press ends a released finger's tap still waiting to
    land, so that tap's card is not taken" pins what the tip does in the shape a browser sends (finger 2 has lifted, so
    finger 3 is primary). It is green at the tip and red under M8 and N3. The row "another pointer's press does not
    cancel a tap's landing", with a non-primary finger 3, stays as it was.
  - After the round: `cardHand.test.ts` 21 and `fleet-empty-projects.test.tsx` 52, together 73 of 73; the Chrome file
    16 of 16; the pwa typecheck is clean; every pwa test file related to `FleetCards.tsx` and `cardHand.ts` passes:
    96 files, 3019 tests (1 expected fail, 2 skipped).
- The other pwa suites that render the fleet list, each alone, green after the cure: `fleet-screen` 128, `rollup` 47,
  `landing-line-hold` 5, `instrument-list` 31, `overview-card` 44, `overview-handle` 19, `fleet-class-chooser` 9. None
  needed a change.

The Chrome mouse-tap case ("a mouse tap while a finger is held: the finger's card stays listed while it is held and
after it lifts, and the section stays open", retitled in fix round 1, review 6336 F5) checks the section's membership
after the session frame and again after the finger lifts, and that the section is still open. It does not check the
element under the finger. The mouse's own tap folds the
listed card it lands on, and that tap moves the layout above the finger by itself.

## Mutants

Each mutant was applied alone on the tip, run through `cardHand.test.ts` and `fleet-empty-projects.test.tsx` (and the
Chrome file for M1, M3 and M4), and restored; every restore was proved with `git diff --exit-code`. All seven are red.
With all restored, the two jsdom files are 59 of 59. Fix round 1 added O2 to O5 (review 6336's mutants, which the
wave's cases did not catch) and M8, each run the same way in the two jsdom files only. Each is red, and with all
restored the two jsdom files are 69 of 69. Fix round 2 added N3, N5 and N8 (review 6340's mutants of the press rule,
which the round-1 rows did not catch) and re-ran M1 and M8 at the round's tip, the same way. Each is red, and with all
restored the two jsdom files are 73 of 73.

Fix round 1 records one more review finding, with no change: F7. The hook's release reads the model's state itself
(`state.presses.has`), to arm no timer for a pointer with no press down. `handStep` already ignores such a release, so
the check decides nothing the model does not.

Fix round 2 records one more review finding, with no change: review 6340 F6. One fix-round-1 commit message names the
placeholder the deviation number replaced. The tree carries no placeholder, and the guard reads tracked text, not
history.

| Mutant | Change | Red |
|---|---|---|
| M1 one slot | the hook reads pointer id 0 for every pointer event, and 0 for every numeric click or menu id | jsdom 7, re-measured at fix round 2's tip (the four first E1 rows, the `pointercancel` and context-menu rows of fix round 1, and the E2 row; 5 before fix round 1); Chrome 6 (the three new cases, both skins) |
| M2 a release ends every press | a release's click wait ends every press | jsdom 1: "one finger's release does not end the other's press" |
| M3 a click's pointer id ignored | `clickedPress` answers every click by the no-pointer-id rule | model 1 (the click row); jsdom 1 (the finger's tap while a mouse press is held). Chrome green: every Chrome click lands the newest press, which is also its own, and no Chrome case taps the older press while a newer one is down (review 6336 F5) |
| M4 the keyboard lands the newest press | `clickedPress` lands the newest press for pointer id -1 | model 1; jsdom 1 (E2); Chrome 2 (the Enter case, both skins) |
| M5 a keyboard click with no pointer id lands | the no-pointer-id rule ignores `detail` | model 1 ("no pointer id" row) |
| M6 only the newest press's card is held | `handCards` adds only the last press's card | model 1 (two presses); jsdom 1 (E1 second finger) |
| M7 a re-press keeps its place | the `press` step sets without removing first | model 1 (the re-press row) |
| O2 a cancel ends every press (fix round 1) | `onCancel` ends every press | jsdom 1: "one finger's pointercancel does not end the other's press" |
| O3 a context menu ends every press (fix round 1) | `onContextMenu` asks `menuPresses` with no pointer | jsdom 1: "a context menu naming one pointer ends only its press" |
| O4 a click clears every click wait (fix round 1) | `onClick` clears every pointer's click wait | jsdom 1: "another pointer's click does not cancel a released finger's click wait" |
| O5 a press clears every landing (fix round 1) | `onPress` clears every pointer's landing | jsdom 1: "another pointer's press does not cancel a tap's landing" |
| M8 no stale-press rule (fix round 1) | the `press` step ends no other press | at fix round 2's tip: model 3 (the touch row, the pen row, the focus-end row); jsdom 2 (the F2 row, the recorded-limit row). Fix round 1: model 2, jsdom 1 |
| N3 the stale press ends with what it said (fix round 2) | the rule ends a stale press with `'next'`, not `'focus'` | model 1 (the focus-end row); jsdom 1 (the recorded-limit row) |
| N5 a re-press ends itself (fix round 2) | the rule's same-id exclusion removed | model 1 (the same-pointer re-press row) |
| N8 every type but mouse (fix round 2) | the rule's type match is "not mouse" instead of touch or pen | model 1 (the other-type row) |

## For the section note (the coordinator folds these)

Exact replacement text for `empty-projects-section.md`. This pull request does not edit that file (call 6349).

**Section 1, item 1: the paragraph that begins "Nothing moves under the pointer".** Replace the whole paragraph with:

> **Nothing the hold covers moves under the pointer** (review 4384 P1, review 4409 E3). No press changes the hand until
> its own tap lands, except that a primary touch or pen press first ends the stale presses of its type (below): what a press and any focus it moved say is applied once that press's `click` has landed (on the
> next task, after the click's own handlers), and another pointer's tap meanwhile moves the hand but not the card this
> press is down on. So a card the hand held moves on the first draw after the tap, when nothing is under
> the pointer, and a tap on a row of the card below it opens that row. Before review 4384's round the hand moved at the
> `pointerdown`, so the held card went into the section between the press and the release, the row below moved up by
> its height, the release landed on another element and the click opened nothing (measured in a real Chrome on the
> round's base). **Each pointer's press is its own** (review 4409 E1, E2, wave 271): a second finger, or a mouse or a
> pen beside a finger, neither moves nor ends another pointer's press, and a click lands only its own pointer's press;
> a keyboard's click lands none. Where a click carries no pointer id (jsdom, an engine that sends none), a pointer's
> click lands the newest press, so with two presses down the older pointer's tap there lands the newer one's.
> **A touch scroll** that starts on another card changes nothing: the browser cancels
> the press (`pointercancel`), which is no act on a card, so the held card stays where it is through the scroll, and
> the first tap after it lands where it is aimed; the card moves after that tap. A press that never ends in a click
> leaves the hand as if there had been no press, and the card each press is down on is held until its tap lands or the
> press ends (wave 208, section 5). A primary touch or pen press ends every other held press of its own pointer type,
> since no other pointer of that type is down, so a press of that type still held lost its release (wave 271). The rule cannot tell a lost
> release from a tap that was released and still waits for its click or its landing, so it ends that tap too and the
> tap never lands; `main` lost such a tap the same way (review 6340 F1). A stale touch press followed
> only by a mouse or the keyboard stays down until the window's blur. **What the hold does not cover:** a card that is neither the hand's nor pressed still moves between
> the list and the section during a press, so the cards below it shift, and rows a fleet frame adds or removes above
> the pointer shift what is under it (review 4409 E3; measured in a real Chrome, wave 271: a press held on the second
> listed card while the first lost its last session landed on the section's toggle and opened nothing).

**Section 5, the paragraph "The pressed card is held during its own press (F2)".** Replace its first sentence, "The card
a press is down on joins the hand from the press until its tap lands or the press ends, beside the card the hand was
already on.", with:

> The card each press is down on joins the hand from the press until that press's tap lands or the press ends, beside
> the card the hand was already on; since wave 271 each pointer's press is its own (`empty-projects-press-carries.md`).

In the same paragraph, replace "Once the tap lands the hand is on the pressed card alone" with:

> Once a press's tap lands the hand is on that press's card, beside the card of any other press still down

The rest of that paragraph stands.

## Open, not built

- **A stale press followed only by a mouse or the keyboard.** Each pointer's press ends at its own `pointerup` (and
  click wait), its own `pointercancel`, a context menu, the window's blur or, for touch and pen, the next primary press
  of its type (fix round 1). On `main` the next press of any pointer replaced the one slot. A touch press whose
  `pointerup` and `pointercancel` both never arrive is now ended by the next tap of a finger. If only a mouse or the
  keyboard follows, it stays down until the window's blur, as measured by review 6336's probe. Meanwhile its card stays
  held, and the hand stops following keyboard focus: every focus read goes to the presses that are down. This cannot be
  told apart from a finger that is still held while a mouse taps, so it stays (call 6363). The pointer events spec
  promises the `pointerup` or the `pointercancel`.
- **A released tap ended by the next primary press of its type** (review 6340 F1, fix round 2: words and a row, no
  change to the model). A finger that has lifted makes the next finger primary, so a second finger's press during the
  first finger's 500 ms click wait, or between its click and its landing, ends the first tap as a focus end; that tap
  never lands and its card is not taken. The row "E1, a recorded limit (review 6340 F1)" pins it. `main`'s one slot
  lost such a tap the same way, so this is no regression. Carrying "released" on the press would cure it; the
  coordinator ruled to keep the model and correct the words.
- **Unmeasured orders.** Whether Firefox's or WebKit's tap click carries the press's own pointer id, and the pointer id
  of Chrome's keyboard context menu, were not measured. If a tap's click names an id with no press down, that tap is
  not landed by its click; its press ends after the click wait with what focus said. If the keyboard's context menu
  names -1, it ends no press, and each press ends by its own release.

## Departures

- **D-9934** (`hook-pointer-zero`, defined in the plan's Deviations found). The plan's Task 2 Step 4 reads a pointer id that is not a number as `undefined`. The
  hook reads it as pointer 0 for `pointerdown`, `pointerup` and `pointercancel`, and as no pointer only for a click or a
  context menu. Why: the model keys each press by a number, and a press must have a key. Every pointer event a browser
  sends carries a number. Pointer events with no number, such as jsdom's `fireEvent.pointerDown` with no id, all become
  one pointer, the one slot that `main` had, so the existing cases that send them keep their meaning.
- **Section-note words beyond the plan.** The plan's Task 3 Step 2 lists the new bold lead and two added sentences for
  section 1, and "the card each press is down on" with a pointer for section 5. The words above add these:
  - in section 1, the sentence on a click with no pointer id (jsdom, an engine that sends none);
  - the correction that no press changes the hand until its own tap lands, while another pointer's tap meanwhile moves
    the hand, and (fix round 2, review 6340 F3) that a primary touch or pen press first ends the stale presses of its
    type;
  - the primary-press sentence and the stale-press sentence (fix round 1), and the sentence that the rule cannot tell a
    lost release from a released tap still waiting for its click or its landing (fix round 2, review 6340 F1);
  - in section 5, a second replacement ("Once a press's tap lands…").

Two of the plan's mutant expectations read differently once run, and both mutants are still red:

- The plan expected M3 to redden the mouse-tap rows and both E2 rows. It cannot redden the E2 rows, because both E2
  clicks carry `detail` 0, which the no-pointer-id rule already answers with no press; and in the mouse-tap rows each
  click is the newest press's. M3's red rows are the model's click row and the jsdom row the task review added.
- The plan expected M6 to redden "the E1 overwrite rows"; one jsdom row is that case (the Chrome file was not run for
  M6), and the model's two-presses row is red too.

One deviation number was issued to this wave, D-9934, for the pointer-zero departure above.
