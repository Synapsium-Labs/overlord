// The bar's bell (programme console C2, spec 2026-12-15 §5.1, call 6): how many Waiting on you items are open, and one tap to
// their list. The count is the Waiting door's own (`useNavBadges().waitingItems`, `waitingItemsCount`, the one reader), so the
// bell and the badge never disagree; its list is the All programmes scope of the one Waiting on you list (`waitingPath()`), so
// there is no second list (D29). Nothing else rings it (goal 5): mail, runs and pushes have their own places.
//
// The push on/off switch that stood here (`NotificationBell`) is Settings › Notifications' alone now; the server's pushes are
// unchanged (call 6). Ring L4: it reads the shell's store and navigates, and decides nothing. Its hook class is its own
// (`waiting-bell`, fleet.css and the bars' floors): `.bell` stays NotificationBell's, a plain button's, never a `Door`'s.
import type { ReactNode } from 'react';
import { CountBadge, Door, Icon } from '@overlord/ui';
import { navigate } from '../lib/router';
import { waitingPath } from '../lib/routes';
import { WAITING_BADGE_UNIT, badgePrint, useNavBadges } from './navBadges';

/** The bell's name, before its count. */
export const BELL_WORD = 'Notifications';

/** The bell's accessible name: its word, and the count once heard and above zero ("Notifications, 3 waiting on you"). */
export const bellName = (count: number | null): string => (count === null || count === 0 ? BELL_WORD : `${BELL_WORD}, ${count} ${WAITING_BADGE_UNIT}`);

export function WaitingBell(): ReactNode {
  const count = useNavBadges().waitingItems;
  return (
    <Door className="waiting-bell" glyph={<Icon name="bell" size={20} />} aria-label={bellName(count)} data-count={count ?? undefined}
          onClick={() => navigate(waitingPath())}>
      {count !== null && count > 0 && <CountBadge className="bell-count" aria-hidden="true">{badgePrint(count)}</CountBadge>}
    </Door>
  );
}
