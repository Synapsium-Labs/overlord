// The Machinery places' two drawings (programme console C6; design 2026-12-15 §5.1, §6 calls 6 and 11): the desk bars'
// Machinery ▾ menu (`MachineryMenu`, drawn by Refined's `AppBar` and Instrument's `TopBar` after their places) and the phone
// bar's More sheet (`MachinerySheet`, drawn by `PhoneBar`). Both list `MACHINERY_PLACES` (`lib/places.ts`, the one list), each
// row its place's door (`PlaceDoor`: the registry's "Go to" command, or the Docs link at a desk), named by its route's title
// and, while it counts something, by its count too (`placeBadge`, the one reader every door's count comes from). The menu's
// button and the More door carry no count: mail has no top-level badge (call 6).
//
// THE MENU IS A REAL MENU BUTTON (the WAI-ARIA menu button pattern), on `@overlord/ui`'s `Popover` (Radix's one dismissable
// layer: Escape and an outside press close it, and focus returns to the button). The button says `aria-haspopup="menu"` and
// whether it is open; the panel is a `role="menu"` named Machinery, and each row a `role="menuitem"` with no tab stop of its
// own. Opening focuses the row of the page the operator is on, else the first (ArrowUp on the button: the last); ArrowDown and
// ArrowUp move along the rows and wrap, Home and End go to the ends, Tab moves on past the button and Shift+Tab back to it. A
// row's choice closes the menu. The row of the page the operator is on is `aria-current="page"`; the button, which is no page,
// only shows it holds that page (`data-here`), for the skins' styles.
//
// Ring L4: it reads the shell's stores, and every decision is `places.ts`'s. This file holds markup and its own class names
// only (`styles/shell.css`).
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CountBadge, Door, Icon, Popover, PopoverContent, PopoverTrigger, Sheet } from '@overlord/ui';
import { badgePrint, placeBadge, useNavBadges, type NavBadges } from '../fleet/navBadges';
import { MACHINERY_PLACES, MACHINERY_WORD, machineryPlaceOf, type Place } from '../lib/places';
import { ROUTES } from '../lib/routes';
import { PlaceDoor } from './DoorLink';

/** `ROUTES`' title for a place, so no row spells a place's name of its own. */
function titleOf(id: string): string {
  const route = ROUTES.find((r) => r.id === id);
  if (route === undefined) throw new Error(`MACHINERY_PLACES names ${id}, which is not a route`);
  return route.title;
}

/** One Machinery place's row: its door, its icon, its title and its count. */
function MachineryRow({ place, here, badges, menu, onChosen }: {
  place: Place; here: boolean; badges: NavBadges; menu: boolean; onChosen: () => void;
}): ReactNode {
  const title = titleOf(place.id);
  const { count, word } = placeBadge(place.id, badges);
  return (
    <PlaceDoor
      id={place.id}
      glyph={<Icon name={place.icon} />}
      aria-label={count > 0 ? `${title}, ${count} ${word}` : title}
      aria-current={here ? 'page' : undefined}
      role={menu ? 'menuitem' : undefined}
      tabIndex={menu ? -1 : undefined}
      onChosen={onChosen}
      className="machinery-row font-ui text-ui"
    >
      <span className="machinery-row-word">{title}</span>
      {count > 0 && ' '}
      {count > 0 && <CountBadge className="machinery-row-count" aria-hidden="true">{badgePrint(count)}</CountBadge>}
    </PlaceDoor>
  );
}

/** The menu's rows, in a panel or a sheet: a chosen row closes its holder. */
function MachineryRows({ here, menu, onChosen }: { here: string | null; menu: boolean; onChosen: () => void }): ReactNode {
  const badges = useNavBadges();
  const at = machineryPlaceOf(here)?.id ?? null;
  return (
    <div className="machinery-rows">
      {MACHINERY_PLACES.map((p) => <MachineryRow key={p.id} place={p} here={at === p.id} badges={badges} menu={menu} onChosen={onChosen} />)}
    </div>
  );
}

const rowsIn = (el: Element | null): HTMLElement[] => (el === null ? [] : [...el.querySelectorAll<HTMLElement>('[role="menuitem"]')]);

export interface MachineryMenuProps {
  /** The page's place (`topRouteOf(path)?.id`), so the menu marks the row the page is under. */
  readonly here: string | null;
  /** The skin's door class for the button (`ref-tab …`, `ins-door`). */
  readonly className: string;
  /** The skin's glyph beside the button's word, or null. */
  readonly glyph: ReactNode;
  /** The button's shown content: the skin's word, or its icon form's tip. Its name is `MACHINERY_WORD` either way. */
  readonly children: ReactNode;
}

/** The desk bars' Machinery ▾ menu. */
export function MachineryMenu({ here, className, glyph, children }: MachineryMenuProps): ReactNode {
  const [open, setOpen] = useState(false);
  const from = useRef<'first' | 'last'>('first');
  const held = machineryPlaceOf(here) !== null;
  const opening = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    from.current = e.key === 'ArrowUp' ? 'last' : 'first';
    setOpen(true);
  };
  const moving = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = rowsIn(e.currentTarget);
    const i = rows.indexOf(document.activeElement as HTMLElement);
    const go = (n: number): void => { e.preventDefault(); rows[(n + rows.length) % rows.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i < 0 ? rows.length - 1 : i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(rows.length - 1);
    else if (e.key === 'Tab') {
      if (e.shiftKey) {
        // Back to the button: Radix gives focus back to it when the panel closes.
        e.preventDefault();
        setOpen(false);
        return;
      }
      // On past the button, as from it: the panel is portalled to the end of the page, so a Tab from inside it would leave
      // the bar. Focus the button (the control naming this panel, Radix's `aria-controls`) and let the browser's own Tab move
      // on; the move off the panel closes it (`ClassChooser`).
      document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(e.currentTarget.id)}"]`)?.focus();
    }
  };
  return (
    <Popover open={open} onOpenChange={(o) => { if (o) from.current = 'first'; setOpen(o); }}>
      <PopoverTrigger asChild>
        <Door
          glyph={glyph}
          aria-label={MACHINERY_WORD}
          aria-haspopup="menu"
          data-here={held ? '' : undefined}
          className={className}
          onKeyDown={opening}
        >
          {children}
        </Door>
      </PopoverTrigger>
      <PopoverContent
        role="menu"
        aria-label={MACHINERY_WORD}
        align="start"
        className="machinery-menu"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          const rows = rowsIn(e.currentTarget as Element | null);
          const current = rows.find((r) => r.getAttribute('aria-current') === 'page');
          (current ?? (from.current === 'last' ? rows[rows.length - 1] : rows[0]))?.focus();
        }}
        onKeyDown={moving}
      >
        <MachineryRows here={here} menu onChosen={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

/** The phone bar's More sheet: the Machinery places, each its door, under the sheet's title. */
export function MachinerySheet({ here, open, onClose }: { here: string | null; open: boolean; onClose: () => void }): ReactNode {
  return (
    <Sheet open={open} onClose={onClose} title={MACHINERY_WORD} className="machinery-sheet">
      <MachineryRows here={here} menu={false} onChosen={onClose} />
    </Sheet>
  );
}
