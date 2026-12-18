// L1 policy, context C12 (Kit): `decideKit`, the kit one session launches with, from its role and project layers, the
// store's packages and sources, and the role's launch profile (Kit W1, Task A2). Pure: every input arrives as an argument.
// Layers only add (K2); every kit holds the built-in `ccrc` package (K12); the Overlord takes no package with a hook (§10).
import { createHash } from 'node:crypto';
import type { FleetRole, LaunchProfile } from '../../../shared/fleetRoles.js';
import { GATEWAY_SERVICE_VERSION, isGatewayServicePackage } from '../../../shared/gateway.js';
import {
  KIT_CCRC_PACKAGE, isConcreteKitVersion, roleLayersHeldOf, type Kit, type KitDecision, type KitEntry, type KitLayer, type KitPackage, type KitRefusal, type KitSource,
} from '../../../shared/kit.js';

/** What the store holds, read whole: the decider never reads a file. */
export interface KitStoreView {
  packages: ReadonlyMap<string, KitPackage>;
  sources: ReadonlyMap<string, KitSource>;
}

/** A store view with the time of its recorded seed (null for none), so a reader can ask `seededOf` (the Flows doors' needs read,
 *  review 6213 F1). */
export type KitStoreSeedView = KitStoreView & { seededAt: number | null };

export interface KitInputs {
  role: FleetRole;
  profile: LaunchProfile;
  roleLayer: KitLayer | null;
  /** The project layer's key is opaque here: the caller chose which project's layer to pass. */
  projectLayer: KitLayer | null;
  /** Always `[]` in this wave (Kit's wave 7 fills it); an input now so the signature does not change. */
  flowPackages: readonly string[];
  store: KitStoreView;
}

const byName = (a: { name: string }, b: { name: string }): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const refused = (refusal: KitRefusal, packages: readonly string[]): KitDecision =>
  ({ kind: 'refused', refusal, packages: [...packages].sort(compare) });

/** sha256 hex of the entries' JSON, sorted by name (names are unique after the union), so the digest ignores their order. */
export function kitDigestOf(entries: readonly KitEntry[]): string {
  return createHash('sha256').update(JSON.stringify([...entries].sort(byName))).digest('hex');
}

/** True when the profile's launch reads the home's `user` settings source: no surface, or a surface whose settingSources names it. */
export function userSourceLoads(profile: LaunchProfile): boolean {
  return profile.surface === null || (profile.surface.settingSources as readonly string[]).includes('user');
}

/** True when a package may carry a hook: its hook events name one, or they were never measured (`parts: 'unmeasured'`). The ONE
 *  predicate the Overlord's no-hook rule (spec §10) asks, in `decideKit` and in `layerRefusalOf`: unmeasured fails closed. */
export function mayCarryHook(p: KitPackage): boolean {
  return p.parts === 'unmeasured' || p.parts.hookEvents.length > 0;
}

/** The two ways a name can fail the store, sorted and unique: `unknown` (the store holds no such package) and `untrusted` (it holds
 *  it, from a source that is not trusted). The ONE reading of both, `decideKit` refuses from it and the flow layer asks it before it
 *  offers a name, so a name the layer offers is one the decider will not refuse. Built-ins (`ccrc`, a gateway service's package)
 *  are the caller's to drop first: they have no store row. */
export function storeGapsOf(names: Iterable<string>, store: KitStoreView): { unknown: string[]; untrusted: string[] } {
  const unknown = new Set<string>();
  const untrusted = new Set<string>();
  for (const name of names) {
    const p = store.packages.get(name);
    if (p === undefined) unknown.add(name);
    else if (store.sources.get(p.source)?.trusted !== true) untrusted.add(p.name);
  }
  return { unknown: [...unknown].sort(compare), untrusted: [...untrusted].sort(compare) };
}

// @anchor kit-version-from-catalogue
// The version a session launches with is the catalogue row's (`kit_packages.version`), never a store directory's: an install of
// another commit moves the row (`recordInstall`) and leaves the earlier store version where it is (Kit W25, plan Decision 2).
export function decideKit(i: KitInputs): KitDecision {
  const names = new Set<string>([...(i.roleLayer?.packages ?? []), ...(i.projectLayer?.packages ?? []), ...i.flowPackages]);
  names.delete(KIT_CCRC_PACKAGE);
  // A gateway service's package is built in, like `ccrc`: no store row, no source to trust, no hook. It rides the kit as an entry at
  // version `builtin` (never `builtin: true`, which is `ccrc`'s alone), so the Overlord takes it and ccd composes no directory for it.
  const services = [...names].filter(isGatewayServicePackage).sort(compare);
  for (const s of services) names.delete(s);

  const gaps = storeGapsOf(names, i.store);
  if (gaps.unknown.length > 0) return refused('unknown-package', gaps.unknown);
  if (gaps.untrusted.length > 0) return refused('untrusted-source', gaps.untrusted);
  const known = new Map<string, KitPackage>();
  for (const name of names) known.set(name, i.store.packages.get(name)!);

  if (i.role === 'overlord') {
    const hooked = [...known.values()].filter(mayCarryHook).map((p) => p.name);
    if (hooked.length > 0) return refused('overlord-hook', hooked);
  }

  const entries: KitEntry[] = [
    { name: KIT_CCRC_PACKAGE, version: 'builtin', builtin: true },
    ...services.map((name): KitEntry => ({ name, version: GATEWAY_SERVICE_VERSION, builtin: false })),
    ...[...known.values()].map((p): KitEntry => ({ name: p.name, version: p.version, builtin: false })),
  ].sort(byName);
  const kit: Kit = { entries, digest: kitDigestOf(entries) };
  return { kind: 'kit', kit };
}

/** True iff `after` names a package `before` does not: a layer write that only keeps or narrows a list asks no step-up. No stored
 *  row (`before` null) is an empty list, so every name in `after` is new (Kit W1 A8; spec §10: every write is the operator's). */
export function layerWidens(before: KitLayer | null, after: KitLayer): boolean {
  const had = new Set(before?.packages ?? []);
  return after.packages.some((name) => !had.has(name));
}

/** True once the store was seeded: a recorded seed (a seed of homes with no plugin leaves no package row) or any package row.
 *  The one reading the doors and the drift read share, so "seeded" never means two things. */
export function seededOf(view: { packages: ReadonlyMap<string, KitPackage>; seededAt: number | null }): boolean {
  return view.seededAt !== null || view.packages.size > 0;
}

// The preview's reading of the stored role layers is `shared/kit.ts`'s one owner, re-exported for the doors.
export { roleLayersHeldOf };

/** `seed-first` when a ROLE layer is written before the store is seeded, else null. A stored role layer makes the seed refuse
 *  `role-layers-exist` and no door removes one, so the role layers come from the seed first; a project layer never blocks the
 *  seed and is unaffected. Decided here beside the seed's other refusals, with `seededOf` as the one reading of "seeded". */
export function layerSeedRefusalOf(
  layer: KitLayer, view: { packages: ReadonlyMap<string, KitPackage>; seededAt: number | null },
): 'seed-first' | null {
  return layer.scope === 'role' && !seededOf(view) ? 'seed-first' : null;
}

/** Why a layer write may not name what it names, or null: a name the store does not hold (the built-in `ccrc` is no store package,
 *  so it is unknown here too: every kit holds it already, K12; a gateway service's package is built in and is held by no store, and
 *  is accepted), a package recorded at a version that is not concrete (Kit W24: no staged tree can match it, so a write that keeps
 *  one carries it and is refused too), or, in the Overlord's role layer, a package with a hook (§10).
 *  Decided before any write, so a refused layer is never stored (`decideKit` still refuses what a stored layer names that later
 *  moved). Unknown outranks the version, which outranks the hook: a name the store lacks has no version or parts to read. */
export function layerRefusalOf(
  layer: KitLayer, store: KitStoreView,
): { word: Extract<KitRefusal, 'unknown-package' | 'overlord-hook'> | 'version-not-concrete'; packages: readonly string[] } | null {
  const unknown = [...new Set(layer.packages.filter((n) => !store.packages.has(n) && !isGatewayServicePackage(n)))].sort(compare);
  if (unknown.length > 0) return { word: 'unknown-package', packages: unknown };
  const unnamed = [...new Set(layer.packages.filter((n) => { const p = store.packages.get(n); return p !== undefined && !isConcreteKitVersion(p.version); }))].sort(compare);
  if (unnamed.length > 0) return { word: 'version-not-concrete', packages: unnamed };
  if (layer.scope === 'role' && layer.key === 'overlord') {
    const hooked = [...new Set(layer.packages.filter((n) => { if (isGatewayServicePackage(n)) return false; const p = store.packages.get(n); return p !== undefined && mayCarryHook(p); }))].sort(compare);
    if (hooked.length > 0) return { word: 'overlord-hook', packages: hooked };
  }
  return null;
}
