// "Roll idle sessions", the door's act and its settings writer (settings plan 2026-12-13, wave S2, Task 2; D-7453, D-8276).
// L4, context C4 (beside `rollIdleDecide.ts`, its L1 decider): it writes the store's one row through its one writer,
// `CoordStore.setRollTargets`, and records the record-only feed row the door has always recorded. It decides nothing:
// `rollIdleDecide.ts` does.
//
// THE WRITER (the settings writer contract, `settings/ports.ts`): the proving writer of S2, for the catalogue entry of the
// `roll-idle-targets` switch row. Its check is the door's decider; it asks no step-up, as the door asks none; its write
// re-reads the row, so a live value that is no longer the change's `from` answers `moved`, and an unreadable row
// `unmeasured`. The door takes no hold, so neither does the writer.
import type { ClaudeRollTargets } from '../../../shared/claudeVersion.js';
import { SETTINGS_CATALOGUE } from '../../../shared/settingsCatalogue.js';
import type { NoticeSink } from '../notice.js';
import type { SettingWriter } from '../settings/ports.js';
import { ROLL_IDLE_SWITCH, decideRollTargets, decideRollWrite, rollIdleFeedLine } from './rollIdleDecide.js';
import type { RollSettingsRead } from './rollTarget.js';

export interface RollIdleActDeps {
  readonly coord: {
    rollSettings(): RollSettingsRead;
    setRollTargets(targets: ClaudeRollTargets, at: number): { before: RollSettingsRead; after: RollSettingsRead };
  };
  /** The feed's notice sink, or undefined on a server with no feed log (the door records no row then). */
  readonly notice: NoticeSink | undefined;
  readonly now: () => number;
}

/** The catalogue entry the writer writes: the `roll-idle-targets` row's, found by its switch, never spelled twice. */
export const ROLL_IDLE_SETTING = SETTINGS_CATALOGUE.find((e) => e.switch === ROLL_IDLE_SWITCH)!.path;

/** Writes the choice and records the feed row when it moved. */
export function applyRollTargets(deps: RollIdleActDeps, next: ClaudeRollTargets, actor: string): { before: RollSettingsRead; after: RollSettingsRead } {
  const w = deps.coord.setRollTargets(next, deps.now());
  const line = rollIdleFeedLine(w.before, next, actor);
  if (line !== null && deps.notice !== undefined) {
    deps.notice({ kind: 'coord', sessionId: '', title: 'roll idle sessions changed', body: line, runId: null },
      'record-only', { degraded: 'roll idle sessions written, feed archive degraded' });
  }
  return w;
}

/** The roll idle writer, by its catalogue path. */
export function rollIdleWriters(deps: RollIdleActDeps): ReadonlyMap<string, SettingWriter> {
  const valueOf = (to: { value: unknown } | { clear: true }): unknown => ('value' in to ? to.value : undefined);
  const writer: SettingWriter = {
    check: async (c) => {
      const d = decideRollTargets({ targets: valueOf(c.to) });
      return { refusal: d.ok ? null : { word: d.word, detail: d.detail }, warning: null };
    },
    stepUp: () => false,
    write: async (c, actor) => {
      const d = decideRollWrite(c.from, valueOf(c.to), deps.coord.rollSettings());
      if (d.kind !== 'write') return d;
      applyRollTargets(deps, d.next, actor.subject);
      return { kind: 'applied' };
    },
  };
  return new Map([[ROLL_IDLE_SETTING, writer]]);
}
