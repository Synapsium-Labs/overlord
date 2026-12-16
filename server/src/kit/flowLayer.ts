// L1 policy, context C12 (Kit): `flowLayerOf`, what one pinned flow adds to a kit, and the needs of it that the store cannot meet
// (Kit wave 19). The one reader of how a flow names packages: its `requires` entries and the plugin part of each skill block's
// `<plugin>:<skill>`. Resolved at every read, never stored (D-9836). Pure: the flow and the store arrive as arguments.
// Only a MET name joins `packages` (call 5958): a name `decideKit` would refuse never reaches it, so an unmet need never refuses a kit.
import { isGatewayServicePackage } from '../../../shared/gateway.js';
import type { FlowDoc, FlowRequirement } from '../../../shared/flows.js';
import { KIT_CCRC_PACKAGE, type FlowLayer, type FlowNeed } from '../../../shared/kit.js';
import { storeGapsOf, type KitStoreView } from './decideKit.js';

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** `ccrc` and a gateway service's package are in every kit already: a flow naming one adds nothing and needs nothing. */
const builtIn = (name: string): boolean => name === KIT_CCRC_PACKAGE || isGatewayServicePackage(name);
/** The plugin part of a store package name `<plugin>@<source>`: the text before its last `@`, or the whole name with none. */
const pluginOf = (name: string): string => { const at = name.lastIndexOf('@'); return at < 0 ? name : name.slice(0, at); };

/** What a flow names: its `requires` entries as written, and the unique, sorted plugin parts of its skill blocks. A bare skill
 *  (no `:`) names no plugin and `ccrc`'s own skills are built in, so neither is listed. */
export function flowPackageNamesOf(doc: FlowDoc): { requires: readonly FlowRequirement[]; plugins: readonly string[] } {
  const plugins = new Set<string>();
  for (const b of doc.blocks) {
    if (b.kind !== 'skill' || b.skill === undefined) continue;
    const colon = b.skill.indexOf(':');
    const plugin = colon < 0 ? '' : b.skill.slice(0, colon).trim();
    if (plugin !== '' && plugin !== KIT_CCRC_PACKAGE) plugins.add(plugin);
  }
  return { requires: doc.requires ?? [], plugins: [...plugins].sort(compare) };
}

/** What the flow adds to a kit, read against the store as it stands. A `requires` entry resolves to exactly `<package>@<source>`;
 *  a skill's plugin that no entry names resolves by the store's packages of that plugin, from any source: none is `absent`, two or
 *  more `ambiguous` (the flow names no source and the store decides none), one is met when its source is trusted and else
 *  `untrusted-source`. A named version the store does not hold is `other-version`. */
export function flowLayerOf(doc: FlowDoc, store: KitStoreView): FlowLayer {
  const { requires, plugins } = flowPackageNamesOf(doc);
  const packages = new Set<string>();
  const needs: FlowNeed[] = [];

  /** Met when the store holds the name from a trusted source (the decider's own rule, asked through `storeGapsOf`). */
  const take = (name: string): boolean => {
    const gaps = storeGapsOf([name], store);
    if (gaps.unknown.length > 0 || gaps.untrusted.length > 0) return false;
    packages.add(name);
    return true;
  };

  const required = new Set<string>();
  for (const r of requires) {
    required.add(r.package);
    if (builtIn(r.package)) continue;
    const name = `${r.package}@${r.source}`;
    const held = store.packages.get(name);
    if (held === undefined) needs.push({ package: r.package, source: r.source, why: 'absent', from: 'requires' });
    else if (storeGapsOf([name], store).untrusted.length > 0) needs.push({ package: r.package, source: r.source, why: 'untrusted-source', from: 'requires' });
    else if (r.version !== undefined && held.version !== r.version) needs.push({ package: r.package, source: r.source, why: 'other-version', from: 'requires' });
    else take(name);
  }

  for (const plugin of plugins) {
    if (required.has(plugin) || builtIn(plugin)) continue;   // an entry settles its plugin alone
    const candidates = [...store.packages.keys()].filter((n) => pluginOf(n) === plugin).sort(compare);
    if (candidates.length === 0) needs.push({ package: plugin, source: null, why: 'absent', from: 'skill' });
    else if (candidates.length > 1) needs.push({ package: plugin, source: null, why: 'ambiguous', from: 'skill', candidates });
    else if (!take(candidates[0]!)) needs.push({ package: plugin, source: store.packages.get(candidates[0]!)!.source, why: 'untrusted-source', from: 'skill' });
  }

  needs.sort((a, b) => compare(a.package, b.package) || compare(a.source ?? '', b.source ?? '') || compare(a.why, b.why));
  return { packages: [...packages].sort(compare), needs };
}
