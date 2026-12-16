// Where `/projects` (and `/programmes`) lands (programme console C1; design 2026-12-15 §5.1 and §6 call 1): L1, pure. The
// programme the operator last had open on this device, while it is still listed and has not ended; else the project that
// most needs the operator (the ranking's first, `rankProducts`); else nowhere, and the landing draws its list of projects. A
// server with no projects read (absence permits) lands on the Fleet, the home before C1.
// Undecided while the reads it needs have not answered, so the landing never jumps twice.
import { FLEET_PATH, programmePath, projectPath } from '../lib/routes';

export interface LandingFacts {
  /** The device's last-opened programme (`lastProgramme`), or null. */
  readonly last: string | null;
  /** Every programme the console index holds, with whether it has ended; null before the read answers. */
  readonly programmes: readonly { readonly slug: string; readonly ended: boolean }[] | null;
  /** The projects in the ranking's order (`rankProducts`), each with its id; null before the read answers. */
  readonly rankedProducts: readonly { readonly id: number }[] | null;
  /** The server has no projects read (an older server's 404): the console before C1, whose home was the Fleet. */
  readonly absent?: boolean;
}

export type Landing = { readonly kind: 'wait' } | { readonly kind: 'go'; readonly href: string } | { readonly kind: 'list' };

export function projectsLanding(f: LandingFacts): Landing {
  if (f.absent === true) return { kind: 'go', href: FLEET_PATH };
  if (f.last !== null && f.programmes !== null && f.programmes.some((p) => p.slug === f.last && !p.ended)) {
    return { kind: 'go', href: programmePath(f.last) };
  }
  if (f.programmes === null || f.rankedProducts === null) return { kind: 'wait' };
  const first = f.rankedProducts[0];
  return first === undefined ? { kind: 'list' } : { kind: 'go', href: projectPath(first.id) };
}
