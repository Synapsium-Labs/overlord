// L1 policy, context C12 (Kit): `installActOf`, what the operator's Confirm or Decline of one install may do (Kit W25, plan
// Decisions 6 and 12). Pure: the install as the console read it, the act, the body, the clock and the facts arrive as arguments.
// The doors read, ask this, and act on the verdict; they decide nothing.
import { createHash } from 'node:crypto';
import type { KitSource } from '../../../shared/kit.js';
import { seededOf } from './decideKit.js';
import {
  KIT_INSTALL_TTL_MS, KIT_TWG_PLUGIN, KIT_TWG_SOURCE_NAME, type KitCheck, type KitFetchRefusal, type KitInstallSource, type KitInstallView,
} from '../../../shared/kitInstall.js';
import { TWG_MANIFEST } from '../../../shared/twgManifest.js';

export type InstallAct = 'confirm' | 'decline';
export type InstallActRefusal = 'not-checked' | 'expired' | 'stale-revision' | 'fleet-not-ready' | 'busy';

/** What the doors measured beside the install: whether the fleet box advertises `kit-install-v1`, whether the install's source is
 *  trusted now (null: no row yet), and the install's package names some layer already names. */
export interface InstallFacts {
  readonly capKitInstall: boolean;
  readonly sourceTrusted: boolean | null;
  /** The install's package names some layer already names. */
  readonly layered: readonly string[];
  /** The install's package names some programme's flow draws on (`flowNamedOf`); a flow read that failed names them all
   *  (fail closed: an unread flow is never "names nothing"). */
  readonly flowNamed: readonly string[];
}

export type InstallActVerdict =
  | { ok: true; pull: boolean; trust: boolean; stepUp: boolean }
  | { ok: false; refusal: InstallActRefusal };

/**
 * Confirm is accepted from `checked` and from `delivery-failed` within `KIT_INSTALL_TTL_MS` of the install's start (Decision 12: a
 * second Confirm recovers a delivery that failed). Decline from the same two states. The order of refusals is the order the
 * operator can act on: a day gone (`expired`), a state that takes no act (`busy` while it is being placed, `not-checked`
 * otherwise, a stored install included), a screen that moved (`stale-revision`), and, for Confirm only, a fleet box that
 * cannot place a package (`fleet-not-ready`).
 *
 * The step-up (Decision 6) has THREE arms, any one of which asks it; Confirm takes it when:
 *   1. the body trusts the source (a widening of what the store trusts);
 *   2. any layer already names one of the install's packages, since the catalogue row moves to the new version for every session
 *      whose layer names it (`facts.layered`);
 *   3. any programme's flow already draws on one of the install's packages, since the move changes the version a running programme's
 *      prompts come from (`facts.flowNamed`; D-9972, the third arm: it fails CLOSED, so a flow read that failed names every package
 *      and the step-up asks).
 * A first install that no layer and no flow names, and whose body does not trust its source, asks the account gate alone. A Decline never takes it: it narrows.
 */
export function installActOf(
  view: KitInstallView, act: InstallAct, body: { revision: number; trustSource: boolean }, now: number, facts: InstallFacts,
): InstallActVerdict {
  const open = view.state === 'checked' || view.state === 'delivery-failed';
  if (view.state === 'expired' || (open && now - view.at >= KIT_INSTALL_TTL_MS)) return { ok: false, refusal: 'expired' };
  if (!open) return { ok: false, refusal: view.state === 'placing' ? 'busy' : 'not-checked' };
  if (body.revision !== view.revision) return { ok: false, refusal: 'stale-revision' };
  if (act === 'decline') return { ok: true, pull: false, trust: false, stepUp: false };
  if (!facts.capKitInstall) return { ok: false, refusal: 'fleet-not-ready' };
  return { ok: true, pull: true, trust: body.trustSource, stepUp: body.trustSource || facts.layered.length > 0 || facts.flowNamed.length > 0 };
}

// ─── The start door's rule (D-9971) ───────────────────────────────────────────────────────────────────────────────────

/** What the start door refuses before it records a row: a store that cannot be read (`store-unreadable`), or one that is not yet
 *  seeded (`seed-first`: an install is the first writer of `kit_packages`, and the seed refuses once any row stands). `seededOf`
 *  is the one reading of "seeded". Null lets the start proceed. The route reads the store and acts on this answer only. */
export function installStartRefusalOf(
  read: { kind: 'unreadable'; detail: string } | { kind: 'read'; value: { packages: { readonly size: number }; seededAt: number | null } },
): { refusal: 'store-unreadable' | 'seed-first'; detail: string } | null {
  if (read.kind === 'unreadable') return { refusal: 'store-unreadable', detail: read.detail };
  return seededOf(read.value) ? null : { refusal: 'seed-first', detail: 'apply the seed before installing a package' };
}

// ─── The source's name (plan Decision 3), the delivery's rule and the box's answers ───────────────────────────────────

/** The source row a check's packages are stored under. A repository is a `github` row at its `owner/repo`. The Atlassian CLI's
 *  release is an `other` row at the address the release is served from, which stays the same when a later manifest pins a later
 *  release (the manifest's id does not), so an update is never read as another source. */
export function sourceRowOf(source: { name: string; location: string }): Pick<KitSource, 'kind' | 'location'> {
  return source.name === KIT_TWG_SOURCE_NAME
    ? { kind: 'other', location: new URL(TWG_MANIFEST.release.addresses.binary).origin }
    : { kind: 'github', location: source.location };
}

/** True when a source row of the check's name already stands as another repository: another kind, or another location. A
 *  GitHub repository's owner and name are case-insensitive, so the location is compared without regard to case and the kind
 *  exactly. Its packages and its trust must never go to that row, so the check refuses `source-name-taken` when it is recorded,
 *  and `recordInstall` asks it again inside its transaction (a row may appear between the two). The ONE definition of both. */
export function sourceNameTakenOf(source: { name: string; location: string }, held: Pick<KitSource, 'kind' | 'location'> | undefined): boolean {
  const row = sourceRowOf(source);
  return held !== undefined && (held.kind !== row.kind || held.location.toLowerCase() !== row.location.toLowerCase());
}

/** Whether the box's check is of what the operator asked for (final review I3): the check's repository is the one typed (an
 *  `owner/repo` is case-insensitive), and its packages fit the kind asked. A plugin request yields exactly that plugin and
 *  nothing wrapped; a repository request yields exactly one package; a whole marketplace yields at least one plugin, none of
 *  them a wrapped skill. The box is trusted code, but the trust and the source row the server writes come from the check, so the
 *  server binds them to what the operator read on the screen. The `detail` is what the console shows beside the refusal word.
 *
 *  The Atlassian CLI's release is bound to this server's own pins (`twgCheckMatches`), and its source name is its own alone: a
 *  repository's or a marketplace's check that carries it is refused whatever else it says. */
export function checkMatchesSource(
  check: Pick<KitCheck, 'source' | 'packages'> & Partial<Pick<KitCheck, 'commit' | 'tarSha256' | 'twg'>>, asked: KitInstallSource,
): { ok: true } | { ok: false; refusal: Extract<KitFetchRefusal, 'check-mismatch' | 'source-name-taken'>; detail: string } {
  const other = (detail: string) => ({ ok: false as const, refusal: 'check-mismatch' as const, detail });
  if (asked.kind === 'twg-release') {
    const why = twgCheckMatches(check, asked.manifest);
    return why === null ? { ok: true } : other(why);
  }
  if (check.source.name === KIT_TWG_SOURCE_NAME) {
    return { ok: false, refusal: 'source-name-taken', detail: `the source name ${KIT_TWG_SOURCE_NAME} is kept for the Atlassian CLI's own release` };
  }
  if (check.source.location.toLowerCase() !== asked.repo.toLowerCase()) return other('the check names another repository than the one asked for');
  const bad = (why: string) => other(`the check's packages do not fit what was asked for: ${why}`);
  const pkgs = check.packages;
  if (asked.kind === 'marketplace-plugin') {
    if (pkgs.length !== 1 || pkgs[0]!.plugin !== asked.plugin || pkgs[0]!.wrapped) return bad(`not exactly the plugin ${asked.plugin}`);
  } else if (asked.kind === 'repo') {
    if (pkgs.length !== 1) return bad('not exactly one package');
  } else if (pkgs.length < 1 || pkgs.some((p) => p.wrapped)) return bad('no plugin, or a wrapped skill among them');
  return { ok: true };
}

/** The content id of a captured release (spec 2026-12-23-kit-twg-test-box §4.2): forty hex characters over the manifest's id, the
 *  binary's SHA-256 and the archive's, and the package's version is the first twelve. The box works it out the same way
 *  (`agent/src/testbox/twgPackage.ts#twgContentId`) and the server never takes the box's word for it. */
export const twgContentIdOf = (manifest: string, binarySha256: string, tarSha256: string): string =>
  createHash('sha256').update([manifest, binarySha256, tarSha256].join('\n')).digest('hex').slice(0, 40);

/** Why a capture's check is not of this server's own pinned release, or null when it is: the manifest asked for and the one the
 *  contract names are this server's, so are the version and the binary's hash, the package is the one plugin under the reserved
 *  name, and the id is the one worked out here. */
function twgCheckMatches(check: Pick<KitCheck, 'source' | 'packages'> & Partial<Pick<KitCheck, 'commit' | 'tarSha256' | 'twg'>>, asked: string): string | null {
  const { id, release } = TWG_MANIFEST;
  if (asked !== id || check.source.location !== id) return 'the check is of another manifest than this server pins';
  const [pkg] = check.packages;
  if (check.source.name !== KIT_TWG_SOURCE_NAME || check.packages.length !== 1 || pkg === undefined || pkg.plugin !== KIT_TWG_PLUGIN || pkg.wrapped) {
    return `the check does not hold exactly the package ${KIT_TWG_PLUGIN}@${KIT_TWG_SOURCE_NAME}`;
  }
  const { twg } = check;
  if (twg === undefined || twg.manifest !== id || twg.version !== release.version || twg.sha256 !== release.sha256) return 'the recorded contract is of another release than this server pins';
  const commit = twgContentIdOf(id, release.sha256, check.tarSha256 ?? '');
  if (check.commit !== commit || pkg.version !== commit.slice(0, 12)) return 'the package\'s id is not the one this server works out for it';
  return null;
}

/** The install's package names a flow draws on, from the flow layers the Kit page reads (`pinnedFlowLayersOf`): a met name in a
 *  layer's `packages`, or a need that names it (`<package>@<source>` exactly, or a skill's plugin with no source, matched by the
 *  plugin part of the name). An update of any of them moves the version for every programme on that flow. */
export function flowNamedOf(
  layers: readonly { packages: readonly string[]; needs: readonly { package: string; source: string | null }[] }[], names: readonly string[],
): string[] {
  const pluginOf = (n: string): string => { const at = n.lastIndexOf('@'); return at < 0 ? n : n.slice(0, at); };
  return names.filter((n) => layers.some((l) => l.packages.includes(n)
    || l.needs.some((d) => (d.source === null ? d.package === pluginOf(n) : `${d.package}@${d.source}` === n)))).sort();
}

/** The delivery's rule: the box placed exactly the packages the check listed, each at the commit's first twelve hex. A box that
 *  placed other names or other versions is not a delivery the server records. */
export function placedMatchesCheck(placed: readonly { name: string; version: string }[], check: KitCheck): boolean {
  const version = check.commit.slice(0, 12);
  const want = check.packages.map((p) => p.name).sort();
  const got = placed.map((p) => p.name).sort();
  return got.length === want.length && got.every((n, i) => n === want[i]) && placed.every((p) => p.version === version);
}

/** What a `release` answer means for the request that was sent: `done`, `absent` and `mismatch` are the box's own outcomes; a
 *  frame that is not a `kit.acted`, or is for another install or another act, is no answer to this request and is never read
 *  as a hash mismatch. */
export function releaseAnswerOf(
  reply: { t: string; installId?: string; act?: string; outcome?: string }, installId: string,
): 'done' | 'absent' | 'mismatch' | 'wrong-frame' | 'wrong-install' | 'wrong-act' {
  if (reply.t !== 'kit.acted') return 'wrong-frame';
  if (reply.installId !== installId) return 'wrong-install';
  if (reply.act !== 'release') return 'wrong-act';
  return reply.outcome === 'done' || reply.outcome === 'absent' || reply.outcome === 'mismatch' ? reply.outcome : 'wrong-frame';
}
