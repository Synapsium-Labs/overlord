// Refined's New session button sits in the phone bar's final slot, or floats
// above the safe area when the shell has no bottom bar.
//
// MOUNTED, NEVER CSS-HIDDEN (the plan's "one instance per width", `skin-boundary.test.ts` (j)): not at ≥900, where the
// app bar's `+ New session` is the door, and not off the fleet route, where the fleet column is still mounted but
// hidden by the phone swap (`shell.css`). While mounted it publishes its height outside the bar plus any margin as
// `--phone-nav-h`, the variable for the floating chrome over a phone's list (the bottom bar's own height is
// `--phone-bar-h`, `shell.css`), and removes it on unmount;
// `ToastHost` adds it to `--composer-h`, so a toast clears it, and the fleet list's bottom reservation follows it (the
// token's 0px default is in `tokens.css`; the inline value on the root outranks it).
import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button, Icon } from '@overlord/ui';
import { commandDoor } from '../../command/door';
import { useLocation } from '../../lib/router';
import { matchRoute } from '../../lib/routes';
import { DESK_QUERY, useMediaQuery } from '../../lib/useMediaQuery';

/** The bottom-edge chrome's height, read by `ToastHost` and the fleet list (`fleet.css`). */
export const PHONE_NAV_H = '--phone-nav-h';

function MountedFab(): ReactNode {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return undefined;
    const root = document.documentElement;
    // Only reserve extra toast space when the standalone button sits above the phone bar.
    const bar = el.closest('.app-shell')?.querySelector('.shell-phone-nav');
    const publish = (): void => {
      const button = el.getBoundingClientRect();
      const nav = bar?.getBoundingClientRect();
      const docked = nav && nav.height > 0 && button.top >= nav.top && button.bottom <= nav.bottom;
      root.style.setProperty(PHONE_NAV_H, docked ? '0px' : `calc(${button.height}px + var(--sp-4))`);
    };
    publish();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    ro?.observe(el);
    if (bar) ro?.observe(bar);
    return () => {
      ro?.disconnect();
      root.style.removeProperty(PHONE_NAV_H);
    };
  }, []);
  return (
    <Button ref={ref} {...commandDoor('new-session')} variant="primary" size="fit" aria-label="New session" className="ref-fab">
      <Icon name="plus" />
      <span className="sr-only">New</span>
    </Button>
  );
}

export function NewFab(): ReactNode {
  const desk = useMediaQuery(DESK_QUERY);
  const { path } = useLocation();
  const onFleet = matchRoute(path)?.route.id === 'fleet';
  return desk || !onFleet ? null : <MountedFab />;
}
