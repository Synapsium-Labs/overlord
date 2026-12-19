// Refined's app bar at laptop and wide (W2 Task S4b, D-5471; spec §5.3, Shell, laptop and wide rows), inside the
// frame's `<header>`. Left to right on its line: the wordmark; the tabs, the console's desk places (`deskPlacesFor`: Projects and
// the Throne Room while its door is drawn; Coordinators when available),
// then the Machinery ▾ menu (`MachineryMenu`, programme console C6: Runs, Inbox, Flows, Archive, Accounts and Docs); the bell,
// search and Settings (pushed to the line's right edge); `+ New session`. Under the line the header holds the lanes row, the
// full accounts strip (T2c, D-6329): every lane's card, one instance, since the bar mounts only at the desk.
//
// EVERY CONTROL IS A DOOR (the plan's door table): each tab, search, Settings and New session is built
// with `commandDoor(id)`, so the bar and the palette run the same command with the same context. A tab's place comes
// from `ROUTES` (its title, and whether it is current), never from a path written here. The tabs and the menu's rows read
// their counts from the one function every door reads (`useNavBadges`, through `placeBadge`). This file holds markup and its own
// class names only.
//
// Two tabs and a menu never crowd the line, so the crowded form that shed words below 1200 px (slug
// `refined-crowded-bar-sheds-words`) and the rule that left Flows off there (D-9209) retired with C6: Flows is a row of the menu.
import type { ReactNode } from 'react';
import { Button, CountBadge, Door, Icon, Lockup } from '@overlord/ui';
import { commandDoor } from '../../command/door';
import { DeskCompanion } from '../../face/DeskCompanion';
import { useDirectoryAvailable } from '../../fleet/coordinatorDirectory';
import { AccountsStrip } from '../../fleet/AccountsStrip';
import { badgePrint, placeBadge, useNavBadges } from '../../fleet/navBadges';
import { WaitingBell } from '../../fleet/WaitingBell';
import { DIRECTORY_TITLE, deskPlacesFor, FLEET_PLACE, MACHINERY_WORD, PROJECTS_PLACE, type Place } from '../../lib/places';
import { MachineryMenu } from '../Machinery';
import { PlaceDoor } from '../DoorLink';
import { useLocation } from '../../lib/router';
import { matchRoute, ROUTES, topRouteOf } from '../../lib/routes';
import { useConsentHome, useDesignationState, useOverlordShown } from '../../stores/overlord';

/** A tab's classes, the Machinery menu's button's too, so the two read as one row of tabs. */
const TAB_CLASS = 'ref-tab font-ui text-ui font-medium aria-[current=page]:text-ink-primary';

function Tab({ place, here, count, word }: { place: Place; here: boolean; count: number; word: string }): ReactNode {
  const shown = place.id === FLEET_PLACE ? DIRECTORY_TITLE : ROUTES.find((r) => r.id === place.id)!.title;
  const id = place.id;
  return (
    // A place's door (`PlaceDoor`): its "Go to" command, or a link where the Docs tab rule opens a new tab (desktop polish
    // wave 174).
    <PlaceDoor
      id={id}
      glyph={null}
      aria-label={count > 0 ? `${shown}, ${count} ${word}` : shown}
      aria-current={here ? 'page' : undefined}
      className={TAB_CLASS}
    >
      {shown}
      {count > 0 && ' '}
      {count > 0 && <CountBadge>{badgePrint(count)}</CountBadge>}
    </PlaceDoor>
  );
}

export function AppBar(): ReactNode {
  const { path } = useLocation();
  // A session sits under the Fleet (`topRouteOf`, the route table's rule, which Instrument's doors read too), so the Fleet
  // tab, where it is drawn, is current on `/fleet` and on a session (plan question 14, review 3319 A5). Every other tab is
  // current on its own route, as before.
  // A project's page and a programme's pages sit under Projects (programme console C1), so its tab is current there too.
  const top = topRouteOf(path)?.id ?? null;
  const here = top === FLEET_PLACE || top === PROJECTS_PLACE ? top : (matchRoute(path)?.route.id ?? null);
  const badges = useNavBadges();
  const places = deskPlacesFor(useOverlordShown(), useDesignationState(), useConsentHome(), useDirectoryAvailable());
  return (
    <>
      <div className="ref-bar">
        {/* The lockup L1: the live face left of the word, one mark (the rebrand to Overlord, design §2.2). */}
        <Lockup face={<DeskCompanion />} className="ref-bar-mark" />
        <nav aria-label="Primary" className="ref-tabs">
          {places.map((place) => (
            <Tab key={place.id} place={place} here={here === place.id} {...placeBadge(place.id, badges)} />
          ))}
          {/* The menu's button is a tab of the row; its rows mark the page they are on (`top`, as Instrument's doors read it). */}
          <MachineryMenu here={top} className={`${TAB_CLASS} gap-1 data-[here]:text-ink-primary`} glyph={null}>
            {MACHINERY_WORD}
            <Icon name="chevron-down" />
          </MachineryMenu>
        </nav>
        <div className="ref-bar-doors">
          <WaitingBell />
          <Door {...commandDoor('open-palette')} glyph={<Icon name="search" />} aria-label="Search and commands" className="ref-bar-door">
            <kbd className="ref-bar-key font-mono">⌘K</kbd>
          </Door>
          <Door {...commandDoor('go-settings')} glyph={<Icon name="settings" />} aria-label="Settings" className="ref-bar-door">
            <span className="sr-only">Settings</span>
          </Door>
          <Button {...commandDoor('new-session')} variant="primary" size="fit" className="ref-bar-new gap-1">
            <span aria-hidden="true">+</span>New session
          </Button>
        </div>
      </div>
      <AccountsStrip />
    </>
  );
}
