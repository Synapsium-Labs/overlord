// L1 policy, context C12 (Kit): what arming a Kit launch row Live asks of the fleet box's package store (Kit W24, D-9906). Pure:
// the names a row's launches compose, the catalogue, the store's listing and the `ccrc` package's state arrive as arguments;
// nothing reads a file or the census here (`kitArmRead.ts` reads, then asks this).
//
// A Live row mints a live kit, and ccd launches it from `~/.ccrc/kit/<name>/<version>`: a package the store does not hold, or a
// version that names no staged tree, would fail that launch. So Live is refused while any name the row's launches could compose
// is missing, and the answer names each package and why. Two conditions are never one answer: a store that was not measured
// (a ccd from before the field) and one that could not be listed are their own verdicts, never gaps.
import { isGatewayServicePackage } from '../../../shared/gateway.js';
import type { KitLaunchRole } from '../../../shared/lane-arm.js';
import { KIT_CCRC_PACKAGE, isConcreteKitVersion, type CcrcPackageState, type KitLayer, type PackageStoreState } from '../../../shared/kit.js';
import type { KitStoreView } from './decideKit.js';

export type KitArmGap = {
  name: string;
  /** The version the catalogue records, or null when the catalogue holds no such package. */
  version: string | null;
  reason: 'unknown-package' | 'version-not-concrete' | 'not-staged';
};

export type KitArmVerdict =
  | { kind: 'ok' }
  | { kind: 'store-unmeasured'; detail: string }
  | { kind: 'store-unreadable'; detail: string }
  | { kind: 'ccrc-package-absent'; detail: string }
  | { kind: 'gaps'; gaps: readonly KitArmGap[]; storeAbsent: boolean };

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The roles whose launches also compose the packages of the flow their programme pins: a dispatched run's reviewer and worker. */
const FLOW_ROLES: readonly KitLaunchRole[] = ['reviewer', 'worker'];

/** The package names a row's launches could compose, sorted and unique: its role's layer, every project's layer, and (for a
 *  reviewer and a worker) the packages of the flows programmes pin. The built-in `ccrc` and a gateway service's package have no
 *  store row and are dropped (`decideKit` drops them the same way); `ccrc` is asked through its own state. */
export function kitArmNamesOf(role: KitLaunchRole, layers: readonly KitLayer[], flowPackages: readonly string[]): string[] {
  const names = new Set<string>();
  for (const l of layers) {
    if ((l.scope === 'role' && l.key === role) || l.scope === 'project') for (const n of l.packages) names.add(n);
  }
  if (FLOW_ROLES.includes(role)) for (const n of flowPackages) names.add(n);
  names.delete(KIT_CCRC_PACKAGE);
  return [...names].filter((n) => !isGatewayServicePackage(n)).sort(compare);
}

/** The verdict, in this order: a store never measured, a store that could not be listed, the `ccrc` package not staged, then each
 *  name by `unknown-package` (the catalogue lacks it), `version-not-concrete` (its recorded version names no tree) and
 *  `not-staged` (the store lacks that version). An absent store holds nothing, so every name that gets past the first two is
 *  `not-staged` and `storeAbsent` is true; with no names an absent store is `ok`, since ccd reads no store directory for that kit. */
export function kitArmVerdictOf(i: {
  names: readonly string[]; store: KitStoreView; hold: PackageStoreState | { state: 'unmeasured' }; ccrc: CcrcPackageState | undefined;
}): KitArmVerdict {
  const { hold } = i;
  if (hold.state === 'unmeasured') {
    return { kind: 'store-unmeasured', detail: "the fleet box's ccd did not report its package store, so staged packages cannot be told from unstaged ones" };
  }
  if (hold.state === 'unreadable') {
    return { kind: 'store-unreadable', detail: `the fleet box's package store could not be listed: ${hold.detail}` };
  }
  if (i.ccrc === undefined) {
    return { kind: 'ccrc-package-absent', detail: "the fleet box's ccd did not report the built-in ccrc package, so its staging cannot be told" };
  }
  if (i.ccrc.state === 'unreadable') return { kind: 'ccrc-package-absent', detail: 'the built-in ccrc package could not be read on the fleet box' };
  if (i.ccrc.state === 'absent') return { kind: 'ccrc-package-absent', detail: 'the built-in ccrc package is not staged on the fleet box' };

  const staged = new Map<string, ReadonlySet<string>>(hold.state === 'read' ? hold.packages.map((p) => [p.name, new Set(p.versions)]) : []);
  const gaps: KitArmGap[] = [];
  for (const name of [...i.names].sort(compare)) {
    const pkg = i.store.packages.get(name);
    if (pkg === undefined) gaps.push({ name, version: null, reason: 'unknown-package' });
    else if (!isConcreteKitVersion(pkg.version)) gaps.push({ name, version: pkg.version, reason: 'version-not-concrete' });
    else if (staged.get(name)?.has(pkg.version) !== true) gaps.push({ name, version: pkg.version, reason: 'not-staged' });
  }
  return gaps.length === 0 ? { kind: 'ok' } : { kind: 'gaps', gaps, storeAbsent: hold.state === 'absent' };
}

const gapWords = (g: KitArmGap): string =>
  g.reason === 'unknown-package' ? `${g.name} (the kit catalogue holds no such package)`
    : g.reason === 'version-not-concrete' ? `${g.name} (recorded at version ${g.version ?? ''}, which names no staged tree)`
      : `${g.name} (version ${g.version ?? ''} is not staged)`;

/** The detail sentence of a refused arming: a measurement's own detail, or each package and its reason. */
export function kitArmWordsOf(v: Exclude<KitArmVerdict, { kind: 'ok' }>): string {
  if (v.kind !== 'gaps') return v.detail;
  const lead = v.storeAbsent ? 'the fleet box has no kit package store, and' : 'the fleet box\'s kit package store lacks what this row\'s launches compose:';
  return `${lead} ${v.gaps.map(gapWords).join('; ')}`;
}
