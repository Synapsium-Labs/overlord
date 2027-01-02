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

/** The refusal's detail when the fleet box's census has no package store field (an older ccd): said once, here, for the arm verdict and
 *  the seed door alike. The plan's Mixed-versions row 1 promises exactly this sentence. */
export const STORE_UNMEASURED_DETAIL = "the fleet box's ccd does not report the package store yet: update the fleet box";

/** The roles whose launches also compose the packages of the flow their programme pins: a dispatched run's reviewer and worker. */
const FLOW_ROLES: readonly KitLaunchRole[] = ['reviewer', 'worker'];
/** Whether a role's launches compose a pinned flow's packages: the one answer `kitArmNamesOf` and the read that fetches the flows share. */
export const kitArmReadsFlows = (role: KitLaunchRole): boolean => FLOW_ROLES.includes(role);

/** The package names a row's launches could compose, sorted and unique: its role's layer, every project's layer, and (for a
 *  reviewer and a worker) the packages of the flows programmes pin. The built-in `ccrc` and a gateway service's package have no
 *  store row and are dropped (`decideKit` drops them the same way); `ccrc` is asked through its own state. */
export function kitArmNamesOf(role: KitLaunchRole, layers: readonly KitLayer[], flowPackages: readonly string[]): string[] {
  const names = new Set<string>();
  for (const l of layers) {
    if ((l.scope === 'role' && l.key === role) || l.scope === 'project') for (const n of l.packages) names.add(n);
  }
  if (kitArmReadsFlows(role)) for (const n of flowPackages) names.add(n);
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
    return { kind: 'store-unmeasured', detail: STORE_UNMEASURED_DETAIL };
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

/** The names a layer write ADDS, sorted and unique, the built-in `ccrc` and a gateway service's package dropped (they have no store
 *  row). A name the stored layer already holds is carried, not added: it is not asked of the store again. */
function layerAddedNamesOf(before: KitLayer | null, after: KitLayer): string[] {
  const had = new Set(before?.packages ?? []);
  return [...new Set(after.packages.filter((n) => !had.has(n) && n !== KIT_CCRC_PACKAGE && !isGatewayServicePackage(n)))].sort(compare);
}

/** The Kit launch rows a layer write reads: `liveRoles` are Live, `unreadableRoles` are rows whose state could not be read (a read
 *  that failed, or a stored token this build does not know). Doubt about a row's state never skips the check, so a row in doubt
 *  composes the layer as a Live one does: for arming, doubt never arms; for a write that guards a launch, doubt requires the check. */
export interface KitRowStates { liveRoles: readonly KitLaunchRole[]; unreadableRoles: readonly KitLaunchRole[] }

/** True when a Live Kit launch row, or one in doubt, composes the layer: a role layer is its own role's row, a project layer every
 *  Kit row's. */
function liveRowComposes(after: KitLayer, rows: KitRowStates): boolean {
  const roles: readonly string[] = [...rows.liveRoles, ...rows.unreadableRoles];
  return after.scope === 'project' ? roles.length > 0 : roles.includes(after.key);
}

/** Whether a layer write must be asked of the package store: a Live row composes the layer AND the write adds a name. The door asks
 *  this BEFORE it reads the census, so a Shadow row, a removal and a write that keeps the list never touch ccd (Kit W24, D-9907). */
export function layerStoreCheckNeededOf(i: KitRowStates & { before: KitLayer | null; after: KitLayer }): boolean {
  return liveRowComposes(i.after, i) && layerAddedNamesOf(i.before, i.after).length > 0;
}

/** What a layer write that adds a name asks of the package store (Kit W24, D-9907): `ok` when no Live row (or row in doubt) composes the layer or the
 *  write adds no name; else `kitArmVerdictOf` over the ADDED names only, so a name already in the layer is not asked again. The
 *  built-in `ccrc` package is no part of a layer write, so its staging is not asked (the verdict is given a read one). */
export function layerStoreRefusalOf(i: KitRowStates & {
  before: KitLayer | null; after: KitLayer; store: KitStoreView; hold: PackageStoreState | { state: 'unmeasured' };
}): KitArmVerdict {
  if (!layerStoreCheckNeededOf(i)) return { kind: 'ok' };
  return kitArmVerdictOf({ names: layerAddedNamesOf(i.before, i.after), store: i.store, hold: i.hold, ccrc: { state: 'read', version: '', skills: [] } });
}

/** A refused layer write's answer: the door word each non-ok verdict takes (a measurement that was not made keeps its own word, a
 *  gap or a missing `ccrc` package is `kit-store`), its detail sentence, and the gaps (empty unless the verdict is gaps). */
export function layerStoreWordOf(v: Exclude<KitArmVerdict, { kind: 'ok' }>): { word: 'store-unmeasured' | 'store-unreadable' | 'kit-store'; detail: string; gaps: readonly KitArmGap[] } {
  const detail = kitArmWordsOf(v);
  if (v.kind === 'store-unmeasured') return { word: 'store-unmeasured', detail, gaps: [] };
  if (v.kind === 'store-unreadable') return { word: 'store-unreadable', detail, gaps: [] };
  return { word: 'kit-store', detail, gaps: v.kind === 'gaps' ? v.gaps : [] };
}

/** One gap's package and its reason. */
export const gapWords = (g: KitArmGap): string =>
  g.reason === 'unknown-package' ? `${g.name} (the kit catalogue holds no such package)`
    : g.reason === 'version-not-concrete' ? `${g.name} (recorded at version ${g.version ?? ''}, which names no staged tree)`
      : `${g.name} (version ${g.version ?? ''} is not staged)`;

/** The detail sentence of a refused arming: a measurement's own detail, or each package and its reason. */
export function kitArmWordsOf(v: Exclude<KitArmVerdict, { kind: 'ok' }>): string {
  if (v.kind !== 'gaps') return v.detail;
  const lead = v.storeAbsent ? 'the fleet box has no kit package store, and' : 'the fleet box\'s kit package store lacks what this row\'s launches compose:';
  return `${lead} ${v.gaps.map(gapWords).join('; ')}`;
}
