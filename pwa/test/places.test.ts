// The console's places, derived (Overlord W1 home, Task 1; programme console C1 puts Projects first and retires F5; C6 moves the
// cross-programme screens under Machinery): `placesFor` (the phone's bar), `deskPlacesFor` (the desk bars), `MACHINERY_PLACES`
// and `machineryPlaceOf` (the Machinery menu and the phone's More sheet), and `phoneDoorsFit` (the phone bar at its width, plan
// question 13).
import { describe, expect, it } from 'vitest';
import type { ConsentHome, DesignationState } from '../src/overlord/homePlace';
import {
  deskPlacesFor as deskPlacesOf, FLEET_PLACE, MACHINERY_PLACES, machineryPlaceOf, OVERLORD_PLACE, PHONE_DOOR_FIT_PX,
  PHONE_DOOR_MIN_PX, PHONE_FIXED_DOORS, phoneDoorsFit, placesFor as placesOf, PROJECTS_PLACE, type Place,
} from '../src/lib/places';
import { ROUTES } from '../src/lib/routes';

/** The first wave's cases say nothing of the consent: they read it as not served, which keeps today's lists. */
const placesFor = (shown: boolean, d: DesignationState, consent: ConsentHome = 'not-served') => placesOf(shown, d, consent);
const deskPlacesFor = (shown: boolean, d: DesignationState, consent: ConsentHome = 'not-served') => deskPlacesOf(shown, d, consent);

/** The phone bar's places with no Overlord's door (programme console C6, design 2026-12-15 §6 call 11): Projects, Waiting, the
 *  Fleet; More and Search follow them, and are no places. */
const TODAY = ['projects', 'waiting', 'fleet'];
/** With the door: the Throne Room after Waiting, so the phone's four are Projects, Waiting, Throne Room, Fleet. */
const PHONE_DOOR = ['projects', 'waiting', 'overlord', 'fleet'];
/** The desk's places with no Overlord's door: Projects alone, then the Machinery menu (C6). Waiting is the bell's (C2), and the
 *  Fleet is the side panel's (D25). */
const DESK_TODAY = ['projects'];
/** With the door: the Throne Room second. */
const DESK_DOOR = ['projects', 'overlord'];
/** The Machinery menu's places, in its order (design §5.1); Doctor is left out, the console has no view of it (D-9819). */
const MACHINERY = ['runs', 'inbox', 'flows', 'archive', 'accounts', 'docs'];
const ids = (ps: readonly Place[]): string[] => ps.map((p) => p.id);

const STATES: Readonly<Record<DesignationState['kind'], DesignationState>> = {
  unmeasured: { kind: 'unmeasured', why: 'loading' },
  none: { kind: 'none' },
  'failed-start': { kind: 'failed-start', outcome: 'create-failed' },
  pending: { kind: 'pending', sessionId: 'lane-a-overlord' },
  bound: { kind: 'bound', sessionId: 'lane-a-overlord' },
};

describe('placesFor', () => {
  it("answers the phone bar's three places, Projects first, with no Overlord door without the word", () => {
    for (const d of Object.values(STATES)) expect(ids(placesFor(false, d))).toEqual(TODAY);
    expect(TODAY[0]).toBe(PROJECTS_PLACE);
  });
  it('puts the Overlord after Waiting for bound, pending and a failed first start', () => {
    for (const k of ['bound', 'pending', 'failed-start'] as const) expect(ids(placesFor(true, STATES[k]))).toEqual(PHONE_DOOR);
  });
  it('draws no Overlord door for none or unmeasured, even with the word', () => {
    expect(ids(placesFor(true, STATES.none))).toEqual(TODAY);
    expect(ids(placesFor(true, STATES.unmeasured))).toEqual(TODAY);
  });
  it('every place, the Overlord and the Machinery places included, is a top row of ROUTES, so a bar never throws', () => {
    for (const p of [...placesFor(true, STATES.bound), OVERLORD_PLACE, ...MACHINERY_PLACES]) {
      expect(ROUTES.find((r) => r.id === p.id)?.top, p.id).toBe(true);
    }
  });
});

describe('deskPlacesFor (D25; programme console C1 retires F5)', () => {
  it('never has a Fleet door, with or without the Overlord door', () => {
    for (const d of Object.values(STATES)) {
      expect(ids(deskPlacesFor(false, d))).toEqual(DESK_TODAY);
      expect(ids(deskPlacesFor(true, d))).not.toContain(FLEET_PLACE);
    }
  });
  it('puts the Overlord door second, after Projects, while it is drawn', () => {
    for (const k of ['bound', 'pending', 'failed-start'] as const) expect(ids(deskPlacesFor(true, STATES[k]))).toEqual(DESK_DOOR);
    expect(ids(deskPlacesFor(true, STATES.none))).toEqual(DESK_TODAY);
    expect(ids(deskPlacesFor(true, STATES.unmeasured))).toEqual(DESK_TODAY);
  });
});

describe('the Overlord door with the start consent on (§4, "Its door")', () => {
  it('the phone draws the door with nothing bound, and a failed start; an unreadable designation draws none', () => {
    expect(ids(placesFor(true, STATES.none, 'on'))).toEqual(PHONE_DOOR);
    expect(ids(placesFor(true, STATES['failed-start'], 'on'))).toEqual(PHONE_DOOR);
    expect(ids(placesFor(true, STATES.unmeasured, 'on'))).toEqual(TODAY);
    expect(ids(placesFor(false, STATES.none, 'on'))).toEqual(TODAY);
  });
  it("with the consent off, unmeasured or not served the list is today's", () => {
    for (const c of ['off', 'unmeasured', 'not-served'] as const) {
      expect(ids(placesFor(true, STATES.none, c))).toEqual(TODAY);
      expect(ids(placesFor(true, STATES.bound, c))).toEqual(PHONE_DOOR);
    }
  });
  it('the desk draws the door with nothing bound while the consent is on, and none when it is not', () => {
    expect(ids(deskPlacesFor(true, STATES.none, 'on'))).toEqual(DESK_DOOR);
    expect(ids(deskPlacesFor(true, STATES['failed-start'], 'on'))).toEqual(DESK_DOOR);
    expect(ids(deskPlacesFor(true, STATES.none, 'off'))).toEqual(DESK_TODAY);
    expect(ids(deskPlacesFor(false, STATES.none, 'on'))).toEqual(DESK_TODAY);
  });
});

describe('the Machinery places (programme console C6, design §5.1)', () => {
  it('are Runs, Inbox, Flows, Archive, Accounts and Docs, in that order, and none is a bar place', () => {
    expect(ids(MACHINERY_PLACES)).toEqual(MACHINERY);
    const bars = new Set([...ids(placesFor(true, STATES.bound)), ...ids(deskPlacesFor(true, STATES.bound))]);
    for (const id of MACHINERY) expect(bars.has(id), id).toBe(false);
  });
  it('every place the old bars drew is still drawn somewhere: a bar, the menu or the bell (Waiting, on a desk)', () => {
    const drawn = new Set([...ids(placesFor(true, STATES.bound)), ...ids(deskPlacesFor(true, STATES.bound)), ...MACHINERY]);
    for (const id of ['projects', 'waiting', 'overlord', 'fleet', 'inbox', 'runs', 'flows', 'accounts', 'archive', 'docs']) {
      expect(drawn.has(id), id).toBe(true);
    }
  });
  it('machineryPlaceOf answers the Machinery place a page is under, and null for any other', () => {
    for (const id of MACHINERY) expect(machineryPlaceOf(id)?.id, id).toBe(id);
    for (const id of ['projects', 'waiting', 'overlord', 'fleet', 'settings', 'home']) expect(machineryPlaceOf(id), id).toBeNull();
    expect(machineryPlaceOf(null)).toBeNull();
  });
});

describe('phoneDoorsFit (plan question 13; programme console C6: beside More and Search)', () => {
  const four = placesFor(true, STATES.bound);
  const three = placesFor(false, STATES.none);
  it('two doors are fixed, More and Search (D-9820)', () => {
    expect(PHONE_FIXED_DOORS).toBe(2);
  });
  it('with the Overlord: all four from 300 px, and Waiting drops below', () => {
    for (const w of [300, 320, 360, 390, 899]) expect(ids(phoneDoorsFit(w, four)), `${w}`).toEqual(PHONE_DOOR);
    expect(ids(phoneDoorsFit(299, four))).toEqual(['projects', 'overlord', 'fleet']);
  });
  it('without it: all three from 250 px, and Waiting drops below', () => {
    expect(ids(phoneDoorsFit(250, three))).toEqual(TODAY);
    expect(ids(phoneDoorsFit(249, three))).toEqual(['projects', 'fleet']);
  });
  it('every kept door, More and Search beside them, is at least the tap minimum wide', () => {
    for (const w of [240, 280, 300, 320, 352, 360, 390, 899]) {
      for (const list of [four, three]) {
        const kept = phoneDoorsFit(w, list);
        const doors = kept.length + PHONE_FIXED_DOORS;
        // Projects, the Overlord and the Fleet are kept even past the minimum; any other kept door means the minimum held.
        const droppable = kept.filter((p) => ![PROJECTS_PLACE, 'overlord', FLEET_PLACE].includes(p.id)).length;
        if (droppable > 0) expect(w / doors, `${w}px, ${doors} doors`).toBeGreaterThanOrEqual(PHONE_DOOR_FIT_PX);
      }
    }
    expect(PHONE_DOOR_MIN_PX).toBe(44);
    expect(PHONE_DOOR_FIT_PX).toBeGreaterThanOrEqual(PHONE_DOOR_MIN_PX);
  });
  it('drops from the end, and never drops Projects, the Overlord or the Fleet', () => {
    expect(ids(phoneDoorsFit(132, four))).toEqual(['projects', 'overlord', 'fleet']);
    expect(ids(phoneDoorsFit(88, four))).toEqual(['projects', 'overlord', 'fleet']);
    expect(ids(phoneDoorsFit(88, three))).toEqual(['projects', 'fleet']);
  });
});

describe('the Throne Room on the phone bar (the rebrand to Overlord, design §3)', () => {
  it('its title names the place, and the phone bar says its short word, which fits a phone bar door', () => {
    expect(ROUTES.find((r) => r.id === OVERLORD_PLACE.id)?.title).toBe('Throne Room');
    expect(OVERLORD_PLACE.short).toBe('Throne');
  });
});
