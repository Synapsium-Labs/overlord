// #1170. L1: the host-pressure banner's words and its predicate. It reads the server's `psi` block through
// `readHostPressure` alone and works out nothing the server did not decide: the level and the link's classification are
// the server's (`server/src/pressure.ts`), and the line names the stalled share the block carries. Absent, malformed,
// `ok` with an answering link, and `unmeasured` with no stall all read as "no banner": a banner that fires on nothing
// stops being read.
import type { FleetHealth } from '../../../shared/api';
import { PSI_WARN_FULL_PCT, SCOPE_STALLS_MAX, readHostPressure, type HostPressureHealth, type PsiResource, type StallSource } from '../../../shared/pressure';

/** Does the banner show? The server's level is `warn` or `critical`, or it read a stalled link as host pressure. The
 *  banner stack asks it (BannerStack.tsx). */
export function pressureBannerShows(health: FleetHealth | null | undefined): boolean {
  const p = readHostPressure(health ?? null);
  return p !== null && (p.level === 'warn' || p.level === 'critical' || p.link === 'host-pressure');
}

/** Critical when the server says critical or host pressure; otherwise warn. */
export function pressureTone(p: HostPressureHealth): 'critical' | 'warn' {
  return p.level === 'critical' || p.link === 'host-pressure' ? 'critical' : 'warn';
}

/** The larger `full` share of one resource's two windows, whole percent, floored so a figure never reads higher than
 *  what was measured. */
const fullPct = (r: PsiResource | null): number | null => (r === null ? null : Math.floor(Math.max(r.full.avg10, r.full.avg60)));

/** The one line. It names only what is stalling: a resource whose `full` share reached the server's warn line
 *  (`PSI_WARN_FULL_PCT`, the same line `pressureLevelOf` reads), so "memory stalled 0%" never sits under a memory
 *  headline. When neither resource reached the line (host pressure read from older evidence), both measured figures
 *  stay, so the banner still says what it saw. Host pressure names what the stall is (the agent alive, the host
 *  stalling it) so it is not read as a network fault. */
export function pressureLine(p: HostPressureHealth): string {
  const figures = [
    { name: 'memory', pct: fullPct(p.memory) },
    { name: 'io', pct: fullPct(p.io) },
  ].filter((f): f is { name: string; pct: number } => f.pct !== null);
  const stalled = figures.filter((f) => f.pct >= PSI_WARN_FULL_PCT);
  const shown = stalled.length > 0 ? stalled : figures;
  const shares = shown.map((f) => `${f.name} stalled ${f.pct}%`).join(' · ');
  const memoryStalled = shown.some((f) => f.name === 'memory' && f.pct >= PSI_WARN_FULL_PCT);
  const tail = (shares === '' ? '' : ` · ${shares}`) + (memoryStalled ? sourceWords(p.source ?? null) : '');
  if (p.link === 'host-pressure') return `Fleet host thrashing: the agent is stalled by host pressure, not offline${tail}`;
  if (p.level === 'critical') return `Fleet host thrashing${tail}`;
  return stalled.length > 0 ? `Fleet host under ${stalled.map((f) => f.name).join(' and ')} pressure${tail}` : `Fleet host under pressure${tail}`;
}

/** A cgroup limit in whole GB (GiB, as systemd's `8G` means), or MB below one. */
const sizeWords = (b: number): string => (b >= 2 ** 30 ? `${Math.round(b / 2 ** 30)} GB` : `${Math.max(1, Math.round(b / 2 ** 20))} MB`);

/** D-9702: where the server says the memory stall sits, as the banner's last clause, or nothing. One session at (or within
 *  5% of) its own `memory.high` says so, because that is the case where the box-wide figure overstates the fleet's stall:
 *  that session's tasks are stalled at their own limit, not the box out of memory. A scope no session owns is "one pane".
 *  Unmeasured, or no source from an older server, adds nothing: the banner never names a session it was not told of. */
export function sourceWords(s: StallSource | null): string {
  if (s === null) return '';
  switch (s.kind) {
    case 'one-session': {
      const who = s.session ?? 'one pane';
      const atLimit = s.highBytes !== null && s.currentBytes >= s.highBytes * 0.95;
      return atLimit ? ` · mostly ${who}, at its ${sizeWords(s.highBytes!)} limit` : ` · mostly ${who}`;
    }
    case 'several-sessions': return s.count >= SCOPE_STALLS_MAX ? ` · in ${SCOPE_STALLS_MAX} or more sessions` : ` · in ${s.count} sessions`;
    case 'outside-sessions': return ' · outside the sessions';
    case 'unmeasured': return '';
  }
}
