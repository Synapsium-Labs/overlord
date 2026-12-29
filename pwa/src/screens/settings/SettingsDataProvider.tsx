// The Settings frame's reads, made once (settings spec §4.4, D-5504).
//
// ONE OWNER FOR EVERY SETTINGS READ. Today's single page made each read in the section that showed it; five pages and
// an index that shows every section's status would make each read once per page, and twice where the index and a
// page are both on screen (Refined's nav, Instrument's list column). So the reads move here, above the frame, and
// every section, the index and its status lines read the one `SettingsView` this publishes. No file under
// `screens/settings/` but this one imports a read hook or `lib/push`'s reads (`settings-frame.test.tsx`'s scan).
//
// MOUNTED UNCONDITIONALLY, with `active` (§4.4). `app.tsx` holds it around the whole shell, on every route: a provider
// that appeared only on Settings routes would change the element tree above `.app-shell`, so React would remount the
// frame on every entry to and exit from Settings, losing the sidebar's scroll (D-161) and S2b's frame identity
// (`app.test.tsx` pins both). While `active` is false the context is null and nothing reads: the reads live in
// `SettingsReads`, a sibling that mounts when `active` turns true (its hooks start) and unmounts when it turns false
// (their effects stop), and that hands its view up. Its slot is the first child and `children` always the second,
// so the shell below never moves.
//
// The cadences are today's (§4.4's table): the updates and stall watch polls, the collector read, the dispatch switch's
// read (D-7319, the stall watch's 60 s), the sweep's switches (D-7994, the same 60 s), the test box block's read (TB10, D-7412: the server poll's 30 s), the coord frame's
// cleanup pause (a WebSocket frame, not a request), the auth status once per mount (then on Security the passkey list, only while
// that status says the gate is armed; settings Task R2d, D-5508), and the push state when Settings
// opens and again whenever the index mounts (`rereadPush`), so a toggle on the Notifications page shows on the index
// after Back.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AuthStatus, MarkerState, PasskeyListResponse } from '../../../../shared/api';
import { childReclaimMarker } from '../../fleet/childReclaimWords';
import { useCollectLaneView, type CollectLanePoll } from '../../fleet/useCollectLaneView';
import { useDispatchAbandonView, type DispatchAbandonPoll } from '../../fleet/useDispatchAbandonView';
import { useScopeSweepView, type ScopeSweepPoll } from '../../fleet/useScopeSweepView';
import { useDelegationAdoptView, type DelegationAdoptPoll } from '../../fleet/useDelegationAdoptView';
import { useLinearWorkspaces, type LinearWorkspacesPoll } from '../../fleet/useLinearWorkspaces';
import { useStallWatchView, type StallWatchPoll } from '../../fleet/useStallWatchView';
import { useTestboxView, type TestboxPoll } from '../../fleet/useTestboxView';
import { useLocation } from '../../lib/router';
import { matchRoute } from '../../lib/routes';
import { useChromeUpdatesIfMounted } from '../../fleet/FleetChrome';
import { useUpdatesView, type UpdatesPoll } from '../../fleet/useUpdatesView';
import { api } from '../../lib/api';
import { armedMode, readAuthStatus, SetupStatusContext } from '../../lib/auth';
import { pushEnabled, pushSupported } from '../../lib/push';
import { forget, peek, put, settingsKey } from '../../lib/screenCache';
import { isRecord } from '../../lib/wire';
import { useFleetStore } from '../../stores/fleet';

/** The auth status read: not landed, failed (an older server, a proxy's 404, no network), or its answer. */
export type AuthRead = { kind: 'pending' } | { kind: 'failed' } | { kind: 'read'; status: Partial<AuthStatus> };

/** The passkey list (settings Task R2d, D-5508): read only after a status read says the gate is armed
 *  (`armedMode`). `pending` until that read lands; `unasked` when it says off, or fails, or names no mode this build
 *  knows, so no card can hold a list the box was never asked for. */
export type PasskeysRead =
  | { kind: 'unasked' } | { kind: 'pending' } | { kind: 'failed' } | { kind: 'read'; list: PasskeyListResponse };

/** This browser's push state: the Bell's own reads, plus the permission for "blocked". `unsupported` is never `off`. */
export type PushState = 'pending' | 'unsupported' | 'blocked' | 'on' | 'off' | 'failed';

/** The cleanup pause, from the coord frame: a skeleton until the first frame lands, then its marker (null for a
 *  server older than the switch). */
export type PauseRead = { kind: 'pending' } | { kind: 'read'; marker: MarkerState | null };

export interface SettingsView {
  readonly updates: UpdatesPoll;
  readonly stall: StallWatchPoll;
  readonly collect: CollectLanePoll;
  /** The dead-dispatch switch (D-7319), polled with the stall watch's cadence. */
  readonly dispatchAbandon: DispatchAbandonPoll;
  /** The sweep's two switches (D-7994), polled at the sweep's own beat. */
  readonly scopeSweep: ScopeSweepPoll;
  /** The delegation lane's keep switch (D-8114), polled once a minute. */
  readonly delegationAdopt: DelegationAdoptPoll;
  /** The test box block (TB10, D-7412), polled at the server poll's cadence. */
  readonly testbox: TestboxPoll;
  /** The Linear workspace keys and the legacy key (#1444, spec §10.2), shown on the Integrations page; read when the page
   *  becomes visible, not polled. */
  readonly linear: LinearWorkspacesPoll;
  readonly pause: PauseRead;
  readonly auth: AuthRead;
  readonly push: PushState;
  /** Read the push state again (the index calls it when it mounts). */
  readonly rereadPush: () => void;
}

/** The view Settings' pages read (R2d, D-5508): the base view plus Security's own reads, kept apart so the base view
 *  (and `sectionStatus`, which reads only it) stays as it was. */
export interface SettingsPageView extends SettingsView {
  /** The passkey list, behind the status read's armed guard. */
  readonly passkeys: PasskeysRead;
  /** Refresh shared status after Add or Revoke, then refresh the list if still on Security and eligible. */
  readonly refreshAuth: () => void;
}

const SettingsViewContext = createContext<SettingsPageView | null>(null);

/** The one view, or null off Settings (and before the reads have mounted). */
export function useSettingsView(): SettingsPageView | null {
  return useContext(SettingsViewContext);
}

/** Async, once per ask: unsupported first, then a blocked permission, then the subscription itself. */
async function readPush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return 'blocked';
  return (await pushEnabled()) ? 'on' : 'off';
}

// The auth status and the passkey list keep their last answers in the screen cache (console speed C2), so a return to
// Settings draws them at once and re-reads. Push state is the browser's own and is not kept.
const AUTH_KEY = settingsKey('auth');
const PASSKEYS_KEY = settingsKey('passkeys');

/** A kept status, read back: a JSON object, as `readAuthStatus` answers it; anything else is no status. */
const authOf = (raw: unknown): Partial<AuthStatus> | null => (isRecord(raw) ? (raw as Partial<AuthStatus>) : null);

/** A kept passkey list, read back: both of its fields, or no list. */
const passkeysOf = (raw: unknown): PasskeyListResponse | null =>
  (isRecord(raw) && Array.isArray(raw.credentials) && typeof raw.storeUnreadable === 'boolean'
    ? (raw as unknown as PasskeyListResponse) : null);

/** A cached answer can describe the gate but cannot enable registration. */
function withoutReadiness({ passkeySetupReady: _ready, ...status }: Partial<AuthStatus>): Partial<AuthStatus> {
  return status;
}

function seedAuth(): AuthRead {
  const status = authOf(peek(AUTH_KEY)?.raw);
  return status === null ? { kind: 'pending' } : { kind: 'read', status: withoutReadiness(status) };
}

/** The list the last visit read, under the same armed guard as a fresh read: a kept status that says the gate is off
 *  asks nothing, and no kept status (or no kept list) is pending. */
function seedPasskeys(auth: AuthRead): PasskeysRead {
  if (auth.kind !== 'read') return { kind: 'pending' };
  if (!armedMode(auth.status.mode)) return { kind: 'unasked' };
  const list = passkeysOf(peek(PASSKEYS_KEY)?.raw);
  return list === null ? { kind: 'pending' } : { kind: 'read', list };
}

type ReadsProps = { onView: (view: SettingsPageView | null) => void };

function StandaloneReads({ onView }: ReadsProps): ReactNode {
  const updates = useUpdatesView();
  return <SettingsReads updates={updates} onView={onView} />;
}

// @promise ASET-3, SSIGN-1
function SettingsReads({ updates, onView }: ReadsProps & { updates: UpdatesPoll }): null {
  const st = useStallWatchView();
  const stall = useMemo<StallWatchPoll>(
    () => ({ view: st.view, failure: st.failure, reload: st.reload, settle: st.settle }),
    [st.view, st.failure, st.reload, st.settle]);
  const c = useCollectLaneView();
  const collect = useMemo<CollectLanePoll>(
    () => ({ view: c.view, failure: c.failure, reload: c.reload, settle: c.settle, beginSave: c.beginSave }),
    [c.view, c.failure, c.reload, c.settle, c.beginSave]);
  // Keep save ownership across visits. Zero stops the poll, including in-flight reads and visibility refreshes.
  const { path } = useLocation();
  const routeId = matchRoute(path)?.route.id;
  const automationPollMs = routeId === 'settings-automation' ? undefined : 0;
  const d = useDispatchAbandonView(automationPollMs);
  const dispatchAbandon = useMemo<DispatchAbandonPoll>(
    () => ({ view: d.view, failure: d.failure, reload: d.reload, settle: d.settle, beginSave: d.beginSave }),
    [d.view, d.failure, d.reload, d.settle, d.beginSave]);
  const ss = useScopeSweepView(automationPollMs);
  const scopeSweep = useMemo<ScopeSweepPoll>(
    () => ({ view: ss.view, failure: ss.failure, reload: ss.reload, settle: ss.settle, beginSave: ss.beginSave }),
    [ss.view, ss.failure, ss.reload, ss.settle, ss.beginSave]);
  const da = useDelegationAdoptView(automationPollMs);
  const delegationAdopt = useMemo<DelegationAdoptPoll>(
    () => ({ view: da.view, failure: da.failure, reload: da.reload, landed: da.landed, settle: da.settle, beginSave: da.beginSave }),
    [da.view, da.failure, da.reload, da.landed, da.settle, da.beginSave]);
  // Keep the hook mounted across Settings pages. Only Debug consumes this diagnostic.
  const tb = useTestboxView(routeId === 'settings-debug' ? undefined : 0);
  const testbox = useMemo<TestboxPoll>(
    () => ({ view: tb.view, failure: tb.failure, reload: tb.reload }), [tb.view, tb.failure, tb.reload]);
  const l = useLinearWorkspaces();
  const linear = useMemo<LinearWorkspacesPoll>(
    () => ({ view: l.view, failure: l.failure, reload: l.reload, settle: l.settle }), [l.view, l.failure, l.reload, l.settle]);
  const coord = useFleetStore((s) => s.coord);
  const coordFrameSeen = useFleetStore((s) => s.coordFrameSeen);
  const marker = coordFrameSeen ? childReclaimMarker(coord) : null;
  const pause = useMemo<PauseRead>(
    () => (coordFrameSeen ? { kind: 'read', marker } : { kind: 'pending' }), [coordFrameSeen, marker]);

  // Cached status can supply the count, but only a fresh armed answer enables a list read (D-5508).
  const [auth, setAuth] = useState<AuthRead>(seedAuth);
  const [passkeys, setPasskeys] = useState<PasskeysRead>(() => seedPasskeys(seedAuth()));
  const [authAsk, setAuthAsk] = useState(0);
  const [eligibleAsk, setEligibleAsk] = useState<number | null>(null);
  // Keep the gate across sections. Retire both settled and pending readiness
  // on departure and check again on the next Security visit.
  const securityVisit = useRef(0);
  const inSecurity = routeId === 'settings-security';
  useLayoutEffect(() => {
    if (!inSecurity) {
      if (securityVisit.current > 0) {
        setEligibleAsk(null);
        setAuth(previous => previous.kind === 'read'
          ? { kind: 'read', status: withoutReadiness(previous.status) } : previous);
      }
      return;
    }
    if (securityVisit.current > 0) setAuthAsk(n => n + 1);
    return () => { securityVisit.current++; };
  }, [inSecurity]);
  useEffect(() => {
    const visit = securityVisit.current;
    const ctl = new AbortController();
    const signalled: typeof fetch = (input, init) => fetch(input, { ...init, signal: ctl.signal });
    void readAuthStatus(signalled, 'passkeySetup').then(
      (status) => {
        if (ctl.signal.aborted) return;
        const posture = withoutReadiness(status);
        put(AUTH_KEY, posture, Date.now());
        setAuth({ kind: 'read', status: visit === securityVisit.current ? status : posture });
        if (armedMode(status.mode)) {
          setEligibleAsk(authAsk);
        } else {
          forget(PASSKEYS_KEY);
          setPasskeys({ kind: 'unasked' });
        }
      },
      () => {
        if (ctl.signal.aborted) return;
        setAuth({ kind: 'failed' });
        setPasskeys({ kind: 'unasked' });
      },
    );
    return () => ctl.abort();
  }, [authAsk]);

  // Changing sections cancels only the list. A refresh invalidates eligibility until its own status lands.
  const readList = routeId === 'settings-security' && eligibleAsk === authAsk;
  useEffect(() => {
    if (!readList) return;
    const ctl = new AbortController();
    void api.passkeys({ signal: ctl.signal }).then(
      (list) => {
        if (ctl.signal.aborted) return;
        put(PASSKEYS_KEY, list, Date.now());
        setPasskeys({ kind: 'read', list });
      },
      () => { if (!ctl.signal.aborted) setPasskeys({ kind: 'failed' }); },
    );
    return () => ctl.abort();
  }, [readList]);
  // A re-read after the operator's own write (an Add or a Revoke): the kept answers are from before it, so they go.
  const refreshAuth = useCallback(() => {
    forget(AUTH_KEY);
    forget(PASSKEYS_KEY);
    setAuth(previous => previous.kind === 'read'
      ? { kind: 'read', status: withoutReadiness(previous.status) } : { kind: 'pending' });
    setAuthAsk(n => n + 1);
  }, []);

  // Unsupported is known at once (no await), so a page never draws the Bell's row for a browser that has none.
  const [push, setPush] = useState<PushState>(() => (pushSupported() ? 'pending' : 'unsupported'));
  const [pushAsk, setPushAsk] = useState(0);
  useEffect(() => {
    let live = true;
    void readPush().then(
      (state) => { if (live) setPush(state); },
      () => { if (live) setPush('failed'); },
    );
    return () => { live = false; };
  }, [pushAsk]);
  const rereadPush = useCallback(() => setPushAsk((n) => n + 1), []);

  const view = useMemo<SettingsView>(
    () => ({ updates, stall, collect, dispatchAbandon, scopeSweep, delegationAdopt, testbox, linear, pause, auth, push, rereadPush }),
    [updates, stall, collect, dispatchAbandon, scopeSweep, delegationAdopt, testbox, linear, pause, auth, push, rereadPush],
  );
  const pageView = useMemo<SettingsPageView>(() => ({ ...view, passkeys, refreshAuth }), [view, passkeys, refreshAuth]);
  // A layout effect, so the frame's first paint on Settings already has the view.
  useLayoutEffect(() => { onView(pageView); }, [pageView, onView]);
  useLayoutEffect(() => () => onView(null), [onView]);
  return null;
}

// @promise SDIAG-1, USTAT-1
export function SettingsDataProvider({ active, children }: { active: boolean; children?: ReactNode }): ReactNode {
  const shell = useChromeUpdatesIfMounted();
  const refresh = shell?.refresh;
  // A direct load already starts the shell poll. Only refresh on later entries from another screen.
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) refresh?.();
    wasActive.current = active;
  }, [active, refresh]);

  const [view, setView] = useState<SettingsPageView | null>(null);
  return (
    <SettingsViewContext.Provider value={active ? view : null}>
      {active && (shell
        ? <SettingsReads updates={shell} onView={setView} />
        : <StandaloneReads onView={setView} />)}
      <SetupStatusContext.Provider value={!active ? undefined : view?.auth.kind === 'read' ? view.auth.status : null}>
        {children}
      </SetupStatusContext.Provider>
    </SettingsViewContext.Provider>
  );
}
