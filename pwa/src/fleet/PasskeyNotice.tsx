// The passphrase-only notice on the fleet screen (D-161) — one compact line
// that says the box has no passkey on it, and goes to the screen where you add
// one.
//
// WHY IT EXISTS. The gate shipped with enrolment reachable only from
// /accounts, and /accounts was reachable only from the AccountsStrip — a
// full-width usage readout that reads as data, not as navigation. So a box
// running on the passphrase alone said so nowhere, and the operator had no
// reason to go looking. The door in the fleet header is the other half of the
// fix; this is the half that tells you there is something to go and do.
//
// IT IS NOT DISMISSIBLE, and that is the design rather than an omission: it
// retires the instant a passkey exists, so there is no dismiss-state to
// persist, no stale flag to migrate — and no way to permanently silence it
// while the box really is passphrase-only. That design is only honest if the
// retiring really happens and the line really is deserved, which is what every
// guard below is for.
import { useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { AuthStatus } from '../../../shared/api';
import { passkeySetup, onAuthPostureChanged, readAuthStatus, SetupStatusContext } from '../lib/auth';
import { passkeyEnrollSupported } from '../lib/passkey';
import { navigate } from '../lib/router';
import './fleet.css';

/** The banner and its stack share one decision and one status read. */
export function passkeyNoticeShows(status: Partial<AuthStatus> | null): boolean {
  return passkeySetup(status, passkeyEnrollSupported()) === 'first';
}

/** The box's auth posture, read once and again on every posture change; null until a read lands. `enabled: false`
 *  reads nothing, for a notice whose status was handed down (the fleet screen reads it once, for the stack's
 *  predicate and the notice alike, so the two cannot disagree and no second read is made). */
export function usePasskeyStatus(enabled = true): Partial<AuthStatus> | null {
  const shared = useContext(SetupStatusContext);
  const readHere = enabled && shared === undefined;
  const [status, setStatus] = useState<Partial<AuthStatus> | null>(null);
  useEffect(() => {
    if (!readHere) {
      setStatus(null);
      return;
    }
    let live = true;
    // THE NEWEST READ WINS, not the last one to land. Two posture changes
    // inside one round-trip invert otherwise: revoke key A (read A sees 1 left)
    // then revoke key B (read B sees 0); if A resolves after B, `setStatus`
    // lands `passkeysEnrolled: 1` last and the line stays hidden on a box that
    // is now passphrase-only, until the next posture change or a reload —
    // defeating the same "it changes the instant the fact changes" property the
    // whole component rests on. A generation counter, not an AbortController:
    // the request is a plain GET that must not be cancelled (its answer is
    // still the truth for whoever asked first), it just must not WRITE.
    let issued = 0;
    const read = (): void => {
      const mine = ++issued;
      setStatus(null);
      void readAuthStatus(undefined, 'passkeySetup').then((s) => {
        if (live && mine === issued) setStatus(s);
      }).catch(() => {});
    };
    read();
    // No poll. The one event that retires this line — a passkey being enrolled
    // — happens on Settings › Security (R2d), which announces it (lib/auth.ts's
    // `authPostureChanged`); a minute-by-minute GET would be paying forever to
    // notice something that happens once.
    const off = onAuthPostureChanged(read);
    return () => { live = false; off(); };
  }, [readHere]);
  return shared === undefined ? status : shared;
}

export function PasskeyNotice({ status: injected }: {
  /** The posture, when the caller read it (the fleet screen); omitted, the notice reads its own. */
  status?: Partial<AuthStatus> | null;
} = {}): ReactNode {
  const own = usePasskeyStatus(injected === undefined);
  const status = injected === undefined ? own : injected;

  // Read at render, not captured in state: it is a property of the BROWSER, so
  // there is nothing to keep in sync and nothing to invalidate.
  if (!passkeyNoticeShows(status)) return null;
  return (
    <button
      type="button"
      className="passkey-notice"
      onClick={() => navigate('/settings/security')}
    >
      Passphrase only &mdash; add a passkey
    </button>
  );
}
