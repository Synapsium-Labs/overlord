// L1 policy, context C12 (Kit): the kit store composed into one JSON document, and the digest that names the store it was read
// from (Kit W26, slice kit-document-read; spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md §2 and §4). Pure: the
// store's reading arrives as an argument. The shape and its reader are `shared/kitDocument.ts`.
//
// NAMES AND VERSIONS ONLY. A package's kind and parts, and every time and actor of a row, stay out: no command, path, credential or
// hook body is in a document.
import { createHash } from 'node:crypto';
import { KIT_LAYER_SCOPES, type KitLayer, type KitLayerScope, type KitPackage, type KitSource } from '../../../shared/kit.js';
import { KIT_DOCUMENT_VERSION, type KitDocument, type KitDocumentLayers } from '../../../shared/kitDocument.js';
import { canon } from '../../../shared/settingsDoc.js';

/** The facts of the store a document is composed from (`kitStoreView`'s, by shape). */
export interface KitDocumentFacts {
  readonly sources: ReadonlyMap<string, KitSource>;
  readonly packages: ReadonlyMap<string, KitPackage>;
  readonly layers: readonly KitLayer[];
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a: { readonly name: string }, b: { readonly name: string }): number => compare(a.name, b.name);

/** The document's digest: the SHA-256 hex of the canonical text of its three sections, each layer list sorted and free of repeats,
 *  so a layer's order never moves it. It is taken over the store's own values, before the read's mask, so two stores that
 *  differ only in a masked value still differ here. */
export function kitStoreDigestOf(sections: Pick<KitDocument, 'sources' | 'packages' | 'layers'>): string {
  const { sources, packages, layers } = sections;
  const lists = (scope: KitLayerScope) => Object.fromEntries(Object.entries(layers[scope]).map(([k, names]) => [k, [...new Set(names)].sort(compare)]));
  return createHash('sha256').update(canon({ sources, packages, layers: { role: lists('role'), project: lists('project') } })).digest('hex');
}

/** The whole store as one document: every source and package by name, and every stored layer, the empty ones included. */
export function composeKitDocument(facts: KitDocumentFacts): KitDocument {
  const sources = [...facts.sources.values()].sort(byName).map(({ name, kind, location, trusted }) => ({ name, kind, location, trusted }));
  const packages = [...facts.packages.values()].sort(byName).map(({ name, source, version }) => ({ name, source, version }));
  // `fromEntries` defines each key, so a project named as an object's own member is a key like any other.
  const layers = Object.fromEntries(KIT_LAYER_SCOPES.map((scope) => [
    scope, Object.fromEntries(facts.layers.filter((l) => l.scope === scope).map((l) => [l.key, [...new Set(l.packages)].sort(compare)])),
  ])) as unknown as KitDocumentLayers;
  return { version: KIT_DOCUMENT_VERSION, storeDigest: kitStoreDigestOf({ sources, packages, layers }), sources, packages, layers };
}
