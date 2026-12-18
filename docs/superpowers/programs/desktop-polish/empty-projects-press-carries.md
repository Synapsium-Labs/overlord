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

For a single pointer the hook behaves as before. The two intended differences: a click with `detail` 0 and no pointer
id lands no press, and a click from a pointer with no press down lands nothing.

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
  click carries no pointer id. No other line of those cases changed.
- The other pwa suites that render the fleet list, each alone, green after the cure: `fleet-screen` 128, `rollup` 47,
  `landing-line-hold` 5, `instrument-list` 31, `overview-card` 44, `overview-handle` 19, `fleet-class-chooser` 9. None
  needed a change.

The Chrome mouse-tap case checks the section's membership after the session frame and again after the finger lifts,
and that the section is still open. It does not check the element under the finger. The mouse's own tap folds the
listed card it lands on, and that tap moves the layout above the finger by itself.

## Mutants

Each mutant was applied alone on the tip, run through `cardHand.test.ts` and `fleet-empty-projects.test.tsx` (and the
Chrome file for M1, M3 and M4), and restored; every restore was proved with `git diff --exit-code`. All seven are red.
With all restored, the two jsdom files are 59 of 59.

| Mutant | Change | Red |
|---|---|---|
| M1 one slot | the hook reads pointer id 0 for every pointer event, and 0 for every numeric click or menu id | jsdom 5 (the four E1 rows and the E2 row); Chrome 6 (the three new cases, both skins) |
| M2 a release ends every press | a release's click wait ends every press | jsdom 1: "one finger's release does not end the other's press" |
| M3 a click's pointer id ignored | `clickedPress` answers every click by the no-pointer-id rule | model 1 (the click row); jsdom 1 (the finger's tap while a mouse press is held). Chrome green: no Chrome case has a mouse press newer than a held finger's |
| M4 the keyboard lands the newest press | `clickedPress` lands the newest press for pointer id -1 | model 1; jsdom 1 (E2); Chrome 2 (the Enter case, both skins) |
| M5 a keyboard click with no pointer id lands | the no-pointer-id rule ignores `detail` | model 1 ("no pointer id" row) |
| M6 only the newest press's card is held | `handCards` adds only the last press's card | model 1 (two presses); jsdom 1 (E1 second finger) |
| M7 a re-press keeps its place | the `press` step sets without removing first | model 1 (the re-press row) |

## For the section note (the coordinator folds these)

Exact replacement text for `empty-projects-section.md`. This pull request does not edit that file (call 6349).

**Section 1, item 1: the paragraph that begins "Nothing moves under the pointer".** Replace the whole paragraph with:

> **Nothing the hold covers moves under the pointer** (review 4384 P1, review 4409 E3). No press changes the hand until
> its own tap lands: what a press and any focus it moved say is applied once that press's `click` has landed (on the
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
> leaves the hand as if there had been no press, and the card each press is down on is held until its tap lands (wave
> 208, section 5). **What the hold does not cover:** a card that is neither the hand's nor pressed still moves between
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

- **A press whose release never comes.** Each pointer's press ends at its own `pointerup` (and click wait),
  `pointercancel`, a context menu or the window's blur. On `main` the next press of any pointer replaced the one slot;
  now a touch press whose `pointerup` and `pointercancel` both never arrive keeps its card held until the window's blur,
  since a new touch takes a new pointer id. The pointer events spec promises one of the two, and no case reaches it. A
  safeguard, if one is wanted: a primary touch or pen press ends every other press of its type. Not built here: it is a
  new hold rule, and the wave's scope is the press tracking as ruled.
- **Unmeasured orders.** Whether Firefox's or WebKit's tap click carries the press's own pointer id, and the pointer id
  of Chrome's keyboard context menu, were not measured. If a tap's click names an id with no press down, that tap is
  not landed by its click; its press ends after the click wait with what focus said. If the keyboard's context menu
  names -1, it ends no press, and each press ends by its own release.

## Departures

None from the plan's cure. Two of the plan's mutant expectations read differently once run, and both mutants are still
red:

- The plan expected M3 to redden the mouse-tap rows and both E2 rows. It cannot redden the E2 rows, because both E2
  clicks carry `detail` 0, which the no-pointer-id rule already answers with no press; and in the mouse-tap rows each
  click is the newest press's. M3's red rows are the model's click row and the jsdom row the task review added.
- The plan expected M6 to redden "the E1 overwrite rows"; one jsdom row is that case (the Chrome file was not run for
  M6), and the model's two-presses row is red too.

No deviation number was needed.
