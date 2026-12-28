import type { FleetSession } from '../../../shared/api';
import { toast } from '@overlord/ui';
import type { api } from '../lib/api';
import { RENEW_NOW_RECORDED_TEXT, RENEW_NOW_SHADOW_TEXT, renewNowText, renewStillWaits } from '../lib/refusalWords';
import { beginRenew, renewRowNow, settleRenew } from './renewRequestStore';
import { sessionMenu } from './sessionMenu';

// Recheck on press. The server answer determines whether a request actually waits.
export function requestRenewal(target: FleetSession | null, renew: typeof api.renewNow): void {
  if (!sessionMenu(target, renewRowNow(target)).some(e => e.id === 'session-renew' && e.enabled)) return;
  const press = target === null ? null : beginRenew(target);
  if (target !== null && press !== null) {
    renew(target.id).then(
      // A press while continuity is shadow is recorded and renews nothing (review 2312 F1): the toast says so, and
      // Renew now is offered again. An answer whose body cannot be read names no mode either.
      (r) => {
        const shadow = r !== 'unreadable' && r.shadow === true;
        settleRenew(target.id, press, shadow ? 'ended' : r === 'unreadable' ? 'pending' : 'live');
        toast(shadow ? RENEW_NOW_SHADOW_TEXT : RENEW_NOW_RECORDED_TEXT);
      },
      (err: unknown) => {
        if (renewStillWaits(err)) {
          settleRenew(target.id, press, 'pending');
          return;
        }
        settleRenew(target.id, press, 'ended');
        toast(renewNowText(err), 'error');
      },
    );
  }
}
