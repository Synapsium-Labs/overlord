// The console's places (desktop-polish PL10, D-7952; spec 2026-10-31 §2, D25): the ONE list of the places the navigation
// offers, in its order, with each place's icon. Pure (ring L1): no store, no DOM.
//
// Four readers, no second list: Refined's desk bar (`AppBar`, its tabs), Instrument's top bar doors (`TopBar`, `deskDoorsFor`),
// the phone's bottom bar (`PhoneBar`, shared by both skins) and the Machinery menu (`MachineryMenu`, both desk bars, and the
// phone bar's More sheet). A place added here appears on all of them with no second edit. Each id is a `ROUTES` row that is
// `top`, and its door is the registry's own "Go to" command (`commandDoor('go-<id>')`).
//
// THE BARS HOLD THE DAILY PLACES; MACHINERY HOLDS THE REST (programme console C6; design 2026-12-15 §5.1 and §6 call 11). A desk
// bar is Projects, the Throne Room while its door is drawn, and the Machinery ▾ menu; Waiting on you is the bell's on a desk (C2,
// call 6). A phone bar is Projects, Waiting, the Throne Room, the Fleet, then More (the Machinery places, in a sheet) and Search.
// The Machinery places (`MACHINERY_PLACES`) are the old cross-programme screens, unchanged: ordinary navigation, not a second
// home. Doctor is not one of them: the console has no view of doctor's results (D-9819).
//
// PROJECTS IS FIRST (programme console C1): the console is organised around projects, so Projects leads every bar. The Throne Room
// follows it while its door is drawn: second on a desk, and on a phone after Waiting, the phone's one-tap way to what waits on
// the operator.
//
// THE FLEET PLACE IS THE PHONE'S ONLY (D25). At a desk the sessions are in the column beside every page, so neither desk
// navigation shows a fleet place, with or without the Overlord's door (`deskPlacesFor`). On a phone the bar is how the operator
// gets back to the sessions from another screen, so it keeps the fleet (`placesFor`). Operator, 2026-11-04: "the sessions
// button in main nav is useless at the moment on desktop … On mobile it's useful".
//
// THE BADGES are `placeBadge`'s (`fleet/navBadges.ts`), over the one reader every door's count comes from (`useNavBadges`). The
// Machinery trigger and the More door carry none (call 6: mail has no top-level badge); the menu's rows carry theirs.
//
// THE LIST IS DERIVED (Overlord W1 home, Task 1; spec 2026-11-09 §4, C8): `placesFor` and `deskPlacesFor` answer it from the
// designation's state, so no second list can drift from it. The Overlord's door is drawn while one is designated, and while a
// failed first start stands, and only while the server advertises `overlord-v1` (`overlordShown`).
import type { IconName } from '@ccrc/ui';
import { overlordDoorOf, type ConsentHome, type DesignationState } from '../overlord/homePlace';
import { matchRoute } from './routes';

export interface Place {
  /** A `top` row of `ROUTES`; its door is `go-<id>`. */
  readonly id: string;
  readonly icon: IconName;
  /** The word under the phone bar's icon, where the route's title is too long for a phone bar door; absent, the title. The
   *  phone bar's door is named by this word too ("Waiting, 3 waiting on you"), so the text it shows is in its name (review
   *  1722); the desk bars name the place by its title. */
  readonly short?: string;
  /** `false`: a phone bar place only. Waiting is the bell's on a desk (programme console C2 and C6, call 6), and the Fleet is the
   *  side panel's there (D25). */
  readonly desk?: false;
}

/** The bar places, in the bars' order, Projects first, less the Overlord's door, which `withOverlord` places. */
const BAR_PLACES: readonly Place[] = [
  { id: 'projects', icon: 'folder-code' },
  { id: 'waiting', icon: 'hand', short: 'Waiting', desk: false },
  { id: 'fleet', icon: 'layout-list', desk: false },
];

/** The Machinery places (programme console C6, design §5.1), in the menu's order: the old cross-programme screens, which the
 *  desk bars' Machinery ▾ menu and the phone bar's More sheet list. Doctor is left out: the console has no view of it (D-9819). */
export const MACHINERY_PLACES: readonly Place[] = [
  { id: 'runs', icon: 'workflow' },
  { id: 'inbox', icon: 'mail' },
  { id: 'flows', icon: 'list-checks' },
  { id: 'archive', icon: 'archive' },
  { id: 'accounts', icon: 'key-round' },
  { id: 'docs', icon: 'file-text' },
];

/** The Machinery menu's word, its trigger's name on a desk, and the More sheet's title on a phone. */
export const MACHINERY_WORD = 'Machinery';
/** The phone bar's door to the Machinery places. */
export const MORE_WORD = 'More';

/** The Machinery place a page is under (`top`, `topRouteOf`'s id), or null for a page under no Machinery place: the menu marks
 *  that row as the page's, and its trigger as holding it. */
export function machineryPlaceOf(top: string | null): Place | null {
  return MACHINERY_PLACES.find((p) => p.id === top) ?? null;
}

/** The Overlord's place, the Throne Room (the rebrand to Overlord, design §3), drawn while its door is drawn. Its title is too
 *  long for a seventh of a phone ("Throne R…" at 390), so the phone bar says "Throne". */
export const OVERLORD_PLACE: Place = { id: 'overlord', icon: 'bot', short: 'Throne' };

/** The place a desk's navigation leaves out (D25): the sessions are in the column beside every page there. */
export const FLEET_PLACE = 'fleet';
/** The console's first place (programme console C1). */
export const PROJECTS_PLACE = 'projects';

/** `places` with the Overlord's door placed right after the place `after`, while it is drawn (`shown` is `overlordShown`;
 *  `overlordDoorOf` reads the designation and the start consent). */
function withOverlord(places: readonly Place[], after: string, shown: boolean, d: DesignationState, consent: ConsentHome): readonly Place[] {
  if (!(shown && overlordDoorOf(d, consent))) return places;
  const at = places.findIndex((p) => p.id === after) + 1;
  return [...places.slice(0, at), OVERLORD_PLACE, ...places.slice(at)];
}

/** The phone bar's places (design §6 call 11): Projects, Waiting, the Throne Room while its door is drawn, the Fleet. More and
 *  Search follow them (`PHONE_FIXED_DOORS`). */
export function placesFor(shown: boolean, d: DesignationState, consent: ConsentHome): readonly Place[] {
  return withOverlord(BAR_PLACES, 'waiting', shown, d, consent);
}

/** The places a desk's bar shows (design §6 call 11): Projects and the Throne Room while its door is drawn; the Machinery menu
 *  follows them. Never Waiting (the bell's, call 6) or the Fleet (D25): the side panel beside every page is the sessions'. */
export function deskPlacesFor(shown: boolean, d: DesignationState, consent: ConsentHome): readonly Place[] {
  return withOverlord(BAR_PLACES.filter((p) => p.desk !== false), PROJECTS_PLACE, shown, d, consent);
}

/** The tap minimum, in CSS pixels, of a phone bar door (WCAG 2.5.8's enhanced target, the console's `--tap-min`). */
export const PHONE_DOOR_MIN_PX = 44;
/** The phone bar's doors that are no place and are never dropped: More (the Machinery places) and Search, the phone's one way
 *  to the palette (D-9820). */
export const PHONE_FIXED_DOORS = 2;
/** The width a phone bar door keeps when places are fitted: the tap minimum, raised to the measured width at which every
 *  place's word shows whole. The bar shares its width evenly, and "Accounts" needs 49 px in the browser leg (its word was cut
 *  at 45.7 px and at 48 px), so a door keeps 50 (slug `phone-door-floor-is-the-word`). */
export const PHONE_DOOR_FIT_PX = 50;
/** The places `phoneDoorsFit` never drops: the way to the projects, to the Overlord and back to the sessions. */
const PHONE_KEEPS: ReadonlySet<string> = new Set([PROJECTS_PLACE, OVERLORD_PLACE.id, FLEET_PLACE]);

/** The places a phone bar `widthPx` wide draws beside its More and Search doors, each at least `PHONE_DOOR_FIT_PX` wide (plan
 *  question 13, slug `phone-bar-sheds-doors-to-search`): as many as fit, dropped from the end of the list, never Projects, the
 *  Overlord or the Fleet. A dropped place stays reachable through Search, whose palette lists every "Go to" command. */
export function phoneDoorsFit(widthPx: number, places: readonly Place[]): readonly Place[] {
  const room = Math.max(0, Math.floor(widthPx / PHONE_DOOR_FIT_PX) - PHONE_FIXED_DOORS);
  let over = places.length - room;
  if (over <= 0) return places;
  const kept = [...places];
  for (let i = kept.length - 1; i >= 0 && over > 0; i--) {
    if (PHONE_KEEPS.has(kept[i]!.id)) continue;
    kept.splice(i, 1);
    over -= 1;
  }
  return kept;
}

/** Whether a phone draws its bottom bar on `path`: on every page but an open session, where the composer owns the bottom of the
 *  screen and the session's own back stays (D25). The frame asks this; a desk never draws the bar. */
export function phoneBarShown(path: string): boolean {
  return matchRoute(path)?.route.id !== 'session';
}
