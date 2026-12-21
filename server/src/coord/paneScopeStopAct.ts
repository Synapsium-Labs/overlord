// The pane-scope stop door's act and its settings writer (settings plan 2026-12-13, wave S3, Tasks 2 and 3; D-7902). L4,
// context C2, beside `paneScopeStopDecide.ts`, its L1 decider. The act is lifted out of `POST /api/coord/pane-scope-stop` in
// `routes.ts`: the skew gate, the verb through the agent's two-token grant, and the not-ran and failed arms, as they were. It
// writes no coordination row and records no feed row (the door has never recorded one), so it takes no store and no sink.
//
// THE WRITER (the settings writer contract, `settings/ports.ts`) is verb-backed. The door answers `requested`, never the
// measured state; its writer answers `applied` only once it has RE-MEASURED the marker from the registry listing and read the
// requested state in it, and `unmeasured` otherwise (a verb that ran and moved nothing, or a registry that will not list). Its
// check is the door's body decider and the skew gate; it asks no step-up, as the door asks none; its write re-reads the marker,
// asks `decidePaneScopeStopWrite`, then runs the act. It never throws: a throw is `unmeasured` with its message.
import { CCD_ARGV, ccdCan } from '../ccdargv.js';
import { readSwitches } from '../../../shared/switches.js';
import type { MarkerState } from '../../../shared/api.js';
import type { SettingWriter } from '../settings/ports.js';
import { notRanSentence } from '../unmeasured.js';
import { refusedOf, safeCheck, safeWrite, valueOf, type ActRefusal, type CoordSettingActDeps } from './coordSettingActs.js';
import {
  PANE_SCOPE_STOP_ENTRY, decidePaneScopeStop, decidePaneScopeStopWrite, paneScopeStopStateOf, type PaneScopeStopState,
} from './paneScopeStopDecide.js';

/** What the act and the writer read and run: the registry listing, the one path to `ccd`, and the fleet box's measured caps. */
export type PaneScopeStopActDeps = Pick<CoordSettingActDeps, 'io' | 'registryDir' | 'runCcd' | 'fleetState'>;

export type PaneScopeStopApply = ActRefusal | { readonly kind: 'requested'; readonly state: PaneScopeStopState };

/** `POST /api/coord/pane-scope-stop`'s act: the skew gate (a box whose `ccd caps` lacks the verb is refused `unsupported`
 *  rather than sent a usage error), then `ccd pane-scope-stop --state <state>`; a verb that never ran answers its own reason, one
 *  that failed its stderr (D-6840: the not-ran arm FIRST). `requested`, never the state: the marker's reading is the caller's. */
export async function applyPaneScopeStop(deps: PaneScopeStopActDeps, state: PaneScopeStopState): Promise<PaneScopeStopApply> {
  if (!ccdCan(deps.fleetState(), 'paneScopeStop')) return { kind: 'refused', word: 'unsupported' };
  const res = await deps.runCcd(CCD_ARGV.paneScopeStop(state));
  if (res.ran === false) return { kind: 'refused', word: 'fleetFailed', detail: notRanSentence('ccd pane-scope-stop', res) };
  if (!res.ok) return { kind: 'refused', word: 'fleetFailed', stderr: res.stderr };
  return { kind: 'requested', state };
}

/** The marker as one registry listing measures it, through the switch table's one reader (`readSwitches`, the reader the
 *  watcher's coord frame asks too), keyed by the catalogue entry's own switch: `unmeasurable` for a listing that could not be
 *  taken, never `clear`. The marker's constant is not named here (see `PANE_SCOPE_STOP_ENTRY`). */
export async function paneScopeStopMarkerNow(deps: Pick<PaneScopeStopActDeps, 'io' | 'registryDir'>): Promise<MarkerState> {
  const read = await deps.io.readdirMeasured(deps.registryDir);
  const reading: Readonly<Record<string, MarkerState>> = readSwitches(read.ok ? read.entries : null);
  return reading[PANE_SCOPE_STOP_ENTRY.switch ?? ''] ?? 'unmeasurable';
}

/** The pane-scope stop writer, by its catalogue path. */
export function paneScopeStopWriters(deps: PaneScopeStopActDeps): ReadonlyMap<string, SettingWriter> {
  const writer: SettingWriter = {
    check: (c) => safeCheck(async () => {
      const d = decidePaneScopeStop({ state: valueOf(c.to) });
      if (!d.ok) return { word: d.word, detail: d.word };
      return ccdCan(deps.fleetState(), 'paneScopeStop') ? null : { word: 'unsupported', detail: 'unsupported' };
    }),
    stepUp: () => false,
    write: (c) => safeWrite(async () => {
      const d = decidePaneScopeStopWrite(c.from, valueOf(c.to), await paneScopeStopMarkerNow(deps));
      if (d.kind !== 'write') return d;
      const r = await applyPaneScopeStop(deps, d.state);
      if (r.kind === 'refused') return refusedOf(r);
      // The door answers `requested`; applied is only a state the registry now shows.
      const shown = paneScopeStopStateOf(await paneScopeStopMarkerNow(deps));
      return shown === d.state ? { kind: 'applied' }
        : { kind: 'unmeasured', why: `the pane-scope stop marker reads ${shown ?? 'unmeasured'} after the verb ran, not ${d.state}` };
    }),
  };
  return new Map([[PANE_SCOPE_STOP_ENTRY.path, writer]]);
}
