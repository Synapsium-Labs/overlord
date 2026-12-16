// The console's places, derived (Overlord W1 home, Task 1; programme console C1 puts Projects first and retires F5): `placesFor` (the phone's order), `deskPlacesFor` (the desk bars)
// and `phoneDoorsFit` (the phone bar at its width, plan question 13).
import { describe, expect, it } from 'vitest';
import type { ConsentHome, DesignationState } from '../src/overlord/homePlace';
import {
  deskPlacesFor as deskPlacesOf, FLEET_PLACE, OVERLORD_PLACE, PHONE_DOOR_FIT_PX, PHONE_DOOR_MIN_PX, phoneDoorsFit,
  placesFor as placesOf, PROJECTS_PLACE, refinedDeskPlaces, type Place,
} from '../src/lib/places';
import { ROUTES } from '../src/lib/routes';

/** The first wave's cases say nothing of the consent: they read it as not served, which keeps today's lists. */
const placesFor = (shown: boolean, d: DesignationState, consent: ConsentHome = 'not-served') => placesOf(shown, d, consent);
const deskPlacesFor = (shown: boolean, d: DesignationState, consent: ConsentHome = 'not-served') => deskPlacesOf(shown, d, consent);

/** The phone's places with no Overlord's door (programme console C1, design 2026-12-15 §6 call 11): Projects first. */
const TODAY = ['projects', 'waiting', 'fleet', 'inbox', 'runs', 'accounts', 'docs'];
/** With the door: the Throne Room after Waiting, so the phone's first four are Projects, Waiting, Throne Room, Fleet. */
const PHONE_DOOR = ['projects', 'waiting', 'overlord', 'fleet', 'inbox', 'runs', 'accounts', 'docs'];
/** The desk's places with no Overlord's door: the phone's less the fleet (D25), with Flows, a desk place only (flows design 2026-11-19 §9). */
const DESK_TODAY = ['projects', 'waiting', 'inbox', 'runs', 'flows', 'accounts', 'docs'];
/** With the door: the Throne Room second, and still no Fleet (C1 retires F5's desk Fleet door). */
const DESK_DOOR = ['projects', 'overlord', 'waiting', 'inbox', 'runs', 'flows', 'accounts', 'docs'];
const ids = (ps: readonly Place[]): string[] => ps.map((p) => p.id);

const STATES: Readonly<Record<DesignationState['kind'], DesignationState>> = {
  unmeasured: { kind: 'unmeasured', why: 'loading' },
  none: { kind: 'none' },
  'failed-start': { kind: 'failed-start', outcome: 'create-failed' },
  pending: { kind: 'pending', sessionId: 'lane-a-overlord' },
  bound: { kind: 'bound', sessionId: 'lane-a-overlord' },
};

describe('placesFor', () => {
  it("answers the phone's seven places, Projects first, with no Overlord door without the word", () => {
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
  it('every place, the Overlord included, is a top row of ROUTES, so a bar never throws', () => {
    for (const p of [...placesFor(true, STATES.bound), OVERLORD_PLACE]) {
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

describe('refinedDeskPlaces (below 1200 px the bar leaves Flows off, with or without the Overlord, D-9209)', () => {
  const NO_FLOWS = DESK_TODAY.filter((id) => id !== 'flows');
  it("leaves Flows off a crowded bar while the Overlord's door is drawn", () => {
    expect(ids(refinedDeskPlaces(deskPlacesFor(true, STATES.bound), false))).toEqual(DESK_DOOR.filter((id) => id !== 'flows'));
  });
  it('leaves Flows off a bar below 1200 with no Overlord door too, and keeps it on a roomy bar either way (D-9209)', () => {
    expect(ids(refinedDeskPlaces(deskPlacesFor(true, STATES.bound), true))).toEqual(DESK_DOOR);
    expect(ids(refinedDeskPlaces(deskPlacesFor(false, STATES.bound), false))).toEqual(NO_FLOWS);
    expect(ids(refinedDeskPlaces(deskPlacesFor(false, STATES.bound), true))).toEqual(DESK_TODAY);
  });
});

describe('phoneDoorsFit (plan question 13)', () => {
  const eight = placesFor(true, STATES.bound);
  const seven = placesFor(false, STATES.none);
  it('with the Overlord: five doors at 320 px, six at 360 and 390, seven at 400, all eight from 450', () => {
    expect(ids(phoneDoorsFit(320, eight))).toEqual(PHONE_DOOR.slice(0, -3));
    expect(ids(phoneDoorsFit(360, eight))).toEqual(PHONE_DOOR.slice(0, -2));
    expect(ids(phoneDoorsFit(390, eight))).toEqual(PHONE_DOOR.slice(0, -2));
    expect(ids(phoneDoorsFit(400, eight))).toEqual(PHONE_DOOR.slice(0, -1));
    expect(ids(phoneDoorsFit(450, eight))).toEqual(ids(eight));
  });
  it('without it: all seven doors from 400 px, and the last drops below', () => {
    expect(ids(phoneDoorsFit(400, seven))).toEqual(TODAY);
    expect(ids(phoneDoorsFit(399, seven))).toEqual(TODAY.slice(0, -1));
    expect(ids(phoneDoorsFit(360, seven))).toEqual(TODAY.slice(0, -1));
    expect(ids(phoneDoorsFit(320, seven))).toEqual(TODAY.slice(0, -2));
  });
  it('every kept door, Search beside them, is at least the tap minimum wide', () => {
    for (const w of [240, 280, 300, 320, 352, 360, 390, 899]) {
      for (const list of [eight, seven]) {
        const kept = phoneDoorsFit(w, list);
        const doors = kept.length + 1;
        // Projects, the Overlord and the Fleet are kept even past the minimum; any other kept door means the minimum held.
        const droppable = kept.filter((p) => ![PROJECTS_PLACE, 'overlord', FLEET_PLACE].includes(p.id)).length;
        if (droppable > 0) expect(w / doors, `${w}px, ${doors} doors`).toBeGreaterThanOrEqual(PHONE_DOOR_FIT_PX);
      }
    }
    expect(PHONE_DOOR_MIN_PX).toBe(44);
    expect(PHONE_DOOR_FIT_PX).toBeGreaterThanOrEqual(PHONE_DOOR_MIN_PX);
  });
  it('drops from the end, and never drops Projects, the Overlord or the Fleet', () => {
    expect(ids(phoneDoorsFit(132, eight))).toEqual(['projects', 'overlord', 'fleet']);
    expect(ids(phoneDoorsFit(88, eight))).toEqual(['projects', 'overlord', 'fleet']);
    expect(ids(phoneDoorsFit(250, eight))).toEqual(['projects', 'waiting', 'overlord', 'fleet']);
    expect(ids(phoneDoorsFit(88, seven))).toEqual(['projects', 'fleet']);
  });
});

describe('the Throne Room on the phone bar (the rebrand to Overlord, design §3)', () => {
  it('its title names the place, and the phone bar says its short word, which fits a seventh of a phone', () => {
    expect(ROUTES.find((r) => r.id === OVERLORD_PLACE.id)?.title).toBe('Throne Room');
    expect(OVERLORD_PLACE.short).toBe('Throne');
  });
});
