// A place's door in a desk bar (Refined's tabs, Instrument's doors). A place whose address is a Docs page (`isDocsHref`,
// today the Docs place) is drawn at a desk as a link: an anchor wearing the door (`DOOR`, `@overlord/ui`, the button's own
// chrome), with a real address and the in-app click, so a plain click moves this tab and the browser's context menu, copy
// link and middle click work on it. It is named by its word and has no target. Every other place, and the Docs place below
// the desk width, keeps its door, the registry's "Go to" command (`commandDoor`). Both skins draw their places through this
// one component, so neither names a place; the Machinery menu's rows and the More sheet's are this door too (programme console
// C6), a row of the menu with the menu's role and no tab stop of its own (the menu moves focus by its arrow keys).
import type { ReactNode } from 'react';
import { DOOR, DOOR_GLYPH, Door, cn, useDesk } from '@overlord/ui';
import { commandDoor, doorMark } from '../command/door';
import { isDocsHref } from '../lib/docTab';
import { placePath } from '../lib/routes';
import { useTabLink, type TabLinkProps } from '../lib/useTabLink';

export interface PlaceDoorProps {
  /** A `top` row of `ROUTES`: its door is `go-<id>`, its address `placePath(id)`. */
  readonly id: string;
  /** Decoration beside the word, `aria-hidden`; `null`, `undefined`, `false` and `''` draw nothing, as `Door`'s. */
  readonly glyph: ReactNode;
  readonly 'aria-label': string;
  readonly 'aria-current'?: 'page';
  readonly className?: string;
  readonly children?: ReactNode;
  /** `menuitem`: a row of the Machinery menu (`Machinery.tsx`), reached by the menu's arrow keys, so it takes `tabIndex` -1. */
  readonly role?: 'menuitem';
  readonly tabIndex?: -1;
  /** Called after the door has run its command or followed its link: a menu or a sheet the door sits in closes. */
  readonly onChosen?: () => void;
}

export function PlaceDoor({
  id, glyph, className, children, role, tabIndex, onChosen, 'aria-label': name, 'aria-current': current,
}: PlaceDoorProps): ReactNode {
  const desk = useDesk();
  const href = placePath(id);
  const link = useTabLink()(href);
  if (!desk || !isDocsHref(href)) {
    const door = commandDoor(`go-${id}`);
    return (
      <Door
        {...door}
        onClick={() => { door.onClick(); onChosen?.(); }}
        glyph={glyph}
        aria-label={name}
        aria-current={current}
        role={role}
        tabIndex={tabIndex}
        className={className}
      >
        {children}
      </Door>
    );
  }
  const drawn = glyph !== null && glyph !== undefined && glyph !== false && glyph !== '';
  const props: TabLinkProps = { href: link.href, onClick: (e) => { link.onClick(e); onChosen?.(); } };
  return (
    <a
      {...props}
      {...doorMark(`go-${id}`)}
      aria-label={name}
      aria-current={current}
      role={role}
      tabIndex={tabIndex}
      className={cn(DOOR, className)}
    >
      {drawn && <span className={DOOR_GLYPH} aria-hidden="true">{glyph}</span>}
      {children}
    </a>
  );
}
