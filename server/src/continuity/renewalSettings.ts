// The renewal mode and the renewal backstop, their acts and settings writers (settings plan 2026-12-13, wave S3, Task 2 and
// the writer half of Task 3). L4, context C3 (beside `renewalModeDecide.ts` and `renewalBackstopDecide.ts`, their L1 deciders):
// each act writes the store's one row through its one writer (`CoordStore.setRenewalMode`, `CoordStore.setBackstop`) and, for
// the mode, records the record-only feed row the door has always recorded; the backstop door records none. The acts decide
// nothing: the deciders do.
//
// THE WRITERS (the settings writer contract, `settings/ports.ts`): `check` is the door's decider over the resolved value; no
// step-up, as neither door asks one; `write` re-reads the live row, decides (`moved`, `unchanged`, `unmeasured`), then runs the
// act. Neither door takes a hold, so neither writer does. A store throw, or a write the store answers not-ok, is `unmeasured`
// with its message: a writer never throws.
import type { RenewalMode } from '../../../shared/continuity.js';
import type { BackstopRead } from '../../../shared/renewal-readings.js';
import type { NoticeSink } from '../notice.js';
import type { SettingWriter } from '../settings/ports.js';
import type { RenewalModeLive } from './renewalModeDecide.js';
import { BACKSTOP_PATH, decideBackstop, decideBackstopWrite, type BackstopChoice } from './renewalBackstopDecide.js';
import { RENEWAL_MODE_PATH, decideRenewalMode, decideRenewalModeWrite, renewalModeFeedLine } from './renewalModeDecide.js';
import { renewalModeOf } from './renewNow.js';

export interface RenewalSettingDeps {
  readonly coord: {
    renewalModeSetting(): RenewalModeLive;
    setRenewalMode(mode: RenewalMode, at: number): { before: RenewalModeLive };
    backstopRead(): BackstopRead;
    setBackstop(b: { hour: number; zone: string; at: number }): { ok: boolean };
  };
  /** The feed's notice sink, or undefined on a server with no feed log (the mode door records no row then). */
  readonly notice: NoticeSink | undefined;
  /** The server's wall clock. */
  readonly wall: () => number;
}

/** Writes the mode and records the feed row when it moved. A store throw is `{ ok: false }`, with its message, and records no row. */
export function applyRenewalMode(deps: RenewalSettingDeps, next: RenewalMode, actor: string): { ok: true } | { ok: false; detail: string } {
  let before: RenewalMode | null;
  try { before = renewalModeOf(deps.coord.setRenewalMode(next, deps.wall()).before); } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
  if (before !== next) {
    deps.notice?.({ kind: 'coord', sessionId: '', title: 'renewal mode changed', runId: null, body: renewalModeFeedLine(before, next, actor) },
      'record-only', { degraded: 'renewal mode written, feed archive degraded' });
  }
  return { ok: true };
}

/** Writes the backstop. The door records no feed row, and neither does this. A store that answers not-ok wrote nothing. */
export function applyBackstop(deps: RenewalSettingDeps, next: BackstopChoice): { ok: boolean } {
  return deps.coord.setBackstop({ hour: next.hour, zone: next.zone, at: deps.wall() });
}

const valueOf = (to: { value: unknown } | { clear: true }): unknown => ('value' in to ? to.value : undefined);
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The two writers, by their catalogue paths. */
export function renewalSettingWriters(deps: RenewalSettingDeps): ReadonlyMap<string, SettingWriter> {
  const mode: SettingWriter = {
    check: async (c) => {
      const d = decideRenewalMode({ mode: valueOf(c.to) });
      return { refusal: d.ok ? null : { word: d.word, detail: d.detail }, warning: null };
    },
    stepUp: () => false,
    write: async (c, actor) => {
      try {
        const d = decideRenewalModeWrite(c.from, valueOf(c.to), deps.coord.renewalModeSetting());
        if (d.kind !== 'write') return d;
        const a = applyRenewalMode(deps, d.next, actor.subject);
        return a.ok ? { kind: 'applied' } : { kind: 'unmeasured', why: a.detail };
      } catch (e) { return { kind: 'unmeasured', why: messageOf(e) }; }
    },
  };
  const backstop: SettingWriter = {
    check: async (c) => {
      const d = decideBackstop(valueOf(c.to));
      return { refusal: d.ok ? null : { word: d.word, detail: d.detail }, warning: null };
    },
    stepUp: () => false,
    write: async (c) => {
      try {
        const d = decideBackstopWrite(c.from, valueOf(c.to), deps.coord.backstopRead());
        if (d.kind !== 'write') return d;
        return applyBackstop(deps, d.next).ok ? { kind: 'applied' } : { kind: 'unmeasured', why: 'renewal_backstop_settings could not be written' };
      } catch (e) { return { kind: 'unmeasured', why: messageOf(e) }; }
    },
  };
  return new Map([[RENEWAL_MODE_PATH, mode], [BACKSTOP_PATH, backstop]]);
}
