// The Kit page's install part, in words (Kit W25 Task 8; ring L1, context C12): every sentence the confirm screen says, and every
// decision about what it shows, pure. `KitInstallPart.tsx` (L4) draws what this decides and decides nothing itself. A refusal's
// sentence comes from the shared maps (`KIT_FETCH_REFUSAL_SENTENCE`, `KIT_DELIVERY_REFUSAL_SENTENCE`) or from the door table
// below, which is keyed by the install doors' own words (`KitInstallRefusal`, `shared/refusal.ts`); a word with no sentence reads
// as the generic one, never as its wire word.
import {
  KIT_DELIVERY_REFUSAL_SENTENCE, KIT_FETCH_REFUSAL_SENTENCE, KIT_INSTALL_STATE_MAP, isKitDeliveryRefusal, isKitFetchRefusal, readKitCheck,
  readKitInstallSource, type KitCheckedPackage, type KitInstallSource, type KitInstallView,
} from '../../../shared/kitInstall';
import { rootNameFold } from '../../../shared/kitCheck';
import type { KitInstallRefusal } from '../../../shared/refusal';
import { TWG_MANIFEST, TWG_RELEASE } from '../../../shared/twgManifest';
import { ApiError } from '../lib/apiError';
import { isRecord } from '../lib/wire';
import { DOOR_REFUSAL_WORDS, KIT_WORDS, doorWordText, type KitRead } from './kitWords';

/** How often the part re-reads the list while an install is being fetched or placed. */
export const INSTALL_POLL_MS = 2000;

export const INSTALL_WORDS = {
  title: 'Install a package',
  purpose: 'Name a source. The test box fetches and checks it, and you see what it brings before anything is stored.',
  choiceLabel: 'What the source is',
  repoField: 'Repository (owner/repo)',
  pathField: 'Path inside the repository (optional)',
  pluginField: 'Plugin',
  refField: 'Branch, tag or commit (optional)',
  check: 'Check it',
  checking: 'Checking',
  install: 'Install',
  installing: 'Installing',
  notNow: 'Not now',
  fetching: 'The test box is fetching and checking the package.',
  placing: 'The package is being placed in the store.',
  hookLine: 'This package has a hook. A hook runs in every session that has the package.',
  startsLine: 'This package starts a language server or a monitor. Each runs a command in every session that has the package.',
  wrappedLine: 'This skill folder was packed as a package with one skill.',
  /** Said after the unknown entries' sentence when a root `settings.json` is among them (D-9980). */
  settingsLine: 'Claude Code loads the settings.json at a plugin\'s root: it can make Claude Code run a command and choose an agent.',
  /** Said after the output styles' names when the package holds any (D-9996). */
  outputStylesLine: 'An output style can apply itself to every session that has the package and replace its instructions.',
  trustNotice: 'This source is not trusted yet. You can trust it now; you will not be asked again for it.',
  stored: 'Stored. Add it to a role or project layer to give it to sessions.',
  declined: 'Declined. Nothing was stored.',
  expired: 'This install waited too long and expired. Start it again.',
  /** The Atlassian CLI's own release (Kit wave 23, slice 3). */
  twgSource: 'Atlassian CLI',
  twgCapture: 'Capture the Atlassian CLI package',
  twgCapturing: 'Capturing',
  /** Beside the capture's button: what it does, and the release it does it to. */
  twgCaptureNote: `Atlassian CLI ${TWG_RELEASE.version}: the test box checks this release, runs it with no network, and makes a package from its skills.`,
  noSource: 'That is not a source this page can read. Check the owner/repo, the path and the branch.',
  seedFirst: 'Apply the seed first. Until the store is seeded from the account homes, a package cannot be installed.',
  unreadable: 'The list of installs could not be read.',
  unreadableDetail: 'The server sent a list of installs this console cannot read.',
  absent: 'This server does not install packages yet.',
  noAnswer: 'The list of installs got no answer.',
  genericRefusal: KIT_WORDS.refusedGeneric,
  none: 'none',
} as const;

// ─── The form ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The three choices of the form, each with its label. */
export const SOURCE_CHOICES = [
  { kind: 'repo', label: 'A repository' },
  { kind: 'marketplace-plugin', label: 'A plugin in a marketplace' },
  { kind: 'marketplace', label: 'A whole marketplace' },
] as const satisfies readonly { readonly kind: KitInstallSource['kind']; readonly label: string }[];
export type SourceChoice = (typeof SOURCE_CHOICES)[number]['kind'];

export interface InstallForm { readonly kind: SourceChoice; readonly repo: string; readonly path: string; readonly plugin: string; readonly ref: string }
export const EMPTY_FORM: InstallForm = { kind: 'repo', repo: '', path: '', plugin: '', ref: '' };

/** The source the form names, read through the one reader of a source (`readKitInstallSource`), or null when it is not one. A blank
 *  optional field is null; the fields of another choice are never sent. */
export function sourceOfForm(f: InstallForm): KitInstallSource | null {
  const orNull = (s: string): string | null => (s.trim() === '' ? null : s.trim());
  const repo = f.repo.trim();
  if (f.kind === 'repo') return readKitInstallSource({ kind: 'repo', repo, path: orNull(f.path), ref: orNull(f.ref) });
  if (f.kind === 'marketplace-plugin') return readKitInstallSource({ kind: 'marketplace-plugin', repo, plugin: f.plugin.trim(), ref: orNull(f.ref) });
  return readKitInstallSource({ kind: 'marketplace', repo, ref: orNull(f.ref) });
}

/** What the capture button starts: the release this console's own server pins, named by its manifest and by nothing else. */
export const TWG_CAPTURE_SOURCE: KitInstallSource = { kind: 'twg-release', manifest: TWG_MANIFEST.id };

// ─── The list ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const isNat = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

function viewOf(v: unknown): KitInstallView | null {
  if (!isRecord(v)) return null;
  const source = readKitInstallSource(v['source']);
  const state = v['state'];
  if (typeof v['id'] !== 'string' || !isNat(v['at']) || typeof v['actor'] !== 'string' || source === null) return null;
  if (typeof state !== 'string' || !Object.hasOwn(KIT_INSTALL_STATE_MAP, state)) return null;
  const refusal = v['refusal'];
  if (refusal !== null && typeof refusal !== 'string') return null;
  const detail = v['detail'];
  if (detail !== null && typeof detail !== 'string') return null;
  const trusted = v['sourceTrusted'];
  if (trusted !== null && typeof trusted !== 'boolean') return null;
  const layered = v['layered'];
  if (!Array.isArray(layered) || !layered.every((n) => typeof n === 'string') || !isNat(v['revision'])) return null;
  const check = v['check'] === null ? null : readKitCheck(v['check']);
  if (v['check'] !== null && check === null) return null;
  return {
    id: v['id'], at: v['at'], actor: v['actor'], source, state: state as KitInstallView['state'],
    refusal: refusal as KitInstallView['refusal'], detail, check, sourceTrusted: trusted, layered: layered as string[], revision: v['revision'],
  };
}

/** `GET /api/kit/installs` as a `KitRead`: its views, or why it has none (404 an older server, a refusal with its word, a body this
 *  console cannot read). Every item is read; one it cannot read makes the whole answer unreadable. */
export function readKitInstalls(status: number, body: unknown): KitRead<KitInstallView[]> {
  if (status >= 200 && status < 300) {
    const list = isRecord(body) ? body['installs'] : undefined;
    if (!Array.isArray(list)) return { kind: 'unreadable' };
    const views: KitInstallView[] = [];
    for (const x of list) {
      const one = viewOf(x);
      if (one === null) return { kind: 'unreadable' };
      views.push(one);
    }
    return { kind: 'view', view: views };
  }
  if (status === 404) return { kind: 'absent' };
  const word = isRecord(body) && typeof body['error'] === 'string' ? body['error'] : null;
  return { kind: 'refused', word };
}

/** The install the part shows: the newest one. */
export function newestInstallOf(views: readonly KitInstallView[]): KitInstallView | null {
  let best: KitInstallView | null = null;
  for (const v of views) if (best === null || v.at > best.at) best = v;
  return best;
}

/** The cadence: every 2 s while an install is being fetched or placed, otherwise none (a read on open and on return). */
export const pollMsOf = (view: KitInstallView | null): number | null =>
  view !== null && (view.state === 'fetching' || view.state === 'placing') ? INSTALL_POLL_MS : null;

/** Why the list has no view, in words; null for one that has it. */
export function installReadWords(read: KitRead<unknown>): string | null {
  switch (read.kind) {
    case 'view': return null;
    case 'absent': return INSTALL_WORDS.absent;
    case 'refused': return `${INSTALL_WORDS.unreadable} ${doorWordText(read.word)}`;
    case 'unreadable': return INSTALL_WORDS.unreadableDetail;
    case 'no-answer': return INSTALL_WORDS.noAnswer;
  }
}

// ─── Refusals ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Each install door's own refusal word in a sentence. `busy` and `bad-source` are the table's own words the doors reuse. */
export const INSTALL_DOOR_SENTENCE: Readonly<Record<KitInstallRefusal | 'busy' | 'bad-source' | 'seed-first', string>> = {
  'seed-first': INSTALL_WORDS.seedFirst,
  'not-checked': 'That install is not checked yet, so it cannot be confirmed.',
  expired: 'That install waited past its day. Start it again.',
  'stale-revision': 'That install changed while you looked at it. The page has read it again; look, then press again.',
  'fleet-not-ready': KIT_FETCH_REFUSAL_SENTENCE['fleet-not-ready'],
  'unknown-install': 'The server does not hold that install any more.',
  busy: 'Another install is being fetched or placed. Try again in a moment.',
  'bad-source': INSTALL_WORDS.noSource,
};

/** A refused install door in words: the install door's sentence, else the Kit page's own table (gate words and the rest), else the
 *  generic one. Never the wire word or the server's text. */
export function installRefusalText(err: unknown): string {
  const body = err instanceof ApiError ? err.body : null;
  const word = isRecord(body) && typeof body['error'] === 'string' ? body['error'] : null;
  if (word !== null && Object.hasOwn(INSTALL_DOOR_SENTENCE, word)) return INSTALL_DOOR_SENTENCE[word as keyof typeof INSTALL_DOOR_SENTENCE];
  if (word !== null && Object.hasOwn(DOOR_REFUSAL_WORDS, word)) return doorWordText(word);
  return INSTALL_WORDS.genericRefusal;
}

/** The sentence of an install's own refusal: a fetch refusal on a refused install, a delivery refusal on a failed delivery, the
 *  other map when the word is only in it, and the generic sentence for a word in neither. Null for an install with none. */
export function refusalSentenceOf(view: KitInstallView): string | null {
  if (view.state === 'expired') return INSTALL_WORDS.expired;
  const word = view.refusal;
  if (word === null) return view.state === 'refused' || view.state === 'delivery-failed' ? INSTALL_WORDS.genericRefusal : null;
  const first = view.state === 'delivery-failed';
  if (first && isKitDeliveryRefusal(word)) return KIT_DELIVERY_REFUSAL_SENTENCE[word];
  if (isKitFetchRefusal(word)) return KIT_FETCH_REFUSAL_SENTENCE[word];
  if (isKitDeliveryRefusal(word)) return KIT_DELIVERY_REFUSAL_SENTENCE[word];
  return INSTALL_WORDS.genericRefusal;
}

/** The install's own `detail`, shown as a quiet line beside the refusal sentence (which box, what was left out): only where the
 *  install is refused, failed on delivery or checked, and only when it holds words. */
export function detailLineOf(view: KitInstallView): string | null {
  if (view.state !== 'refused' && view.state !== 'delivery-failed' && view.state !== 'checked') return null;
  return view.detail !== null && view.detail.trim() !== '' ? view.detail.trim() : null;
}

// ─── The check ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Whether the package declares a hook. */
export const hasHook = (p: KitCheckedPackage): boolean => p.parts.hookEvents.length > 0;
/** The hook line for a package, or null for one with no hook. */
export const hookLineOf = (p: KitCheckedPackage): string | null => (hasHook(p) ? INSTALL_WORDS.hookLine : null);
/** The line for a package that starts a language server or a monitor (each runs a command), or null (D-9970). */
export const startsLineOf = (p: KitCheckedPackage): string | null =>
  p.parts.lspServers.length > 0 || p.parts.monitors.length > 0 ? INSTALL_WORDS.startsLine : null;
/** The line for a package whose own manifest names it otherwise than the marketplace does, or null (D-9957, M9). */
export const manifestNameLineOf = (p: KitCheckedPackage): string | null =>
  p.manifestName === null ? null : `The marketplace lists this plugin as ${p.plugin}; its own manifest calls it ${p.manifestName}, the name a session shows for its skills.`;
/** The unread-parts line for a package whose check left manifest keys unread, or holds entries at its root the check does not know
 *  (a root `settings.json` named in its own words; D-9980), or holds output styles, which the check names and does not read
 *  (D-9996), or null. Styled as the hook line is. */
export function unreadLineOf(p: KitCheckedPackage): string | null {
  const said: string[] = [];
  const { unreadKeys, unknownEntries, outputStyles } = p.parts;
  if (unreadKeys.length > 0) said.push(`This package declares parts the check does not read: ${unreadKeys.join(', ')}. They may run code in every session that has the package.`);
  if (unknownEntries.length > 0) {
    said.push(`This package holds entries at its root the check does not read: ${unknownEntries.join(', ')}. They may run code in every session that has the package, or hide a hook.`);
    // The check lists an always-listed name as written, matched through its fold (`Settings.json`), so it is picked out here through the same fold.
    if (unknownEntries.some((n) => rootNameFold(n) === rootNameFold('settings.json'))) said.push(INSTALL_WORDS.settingsLine);
  }
  if (outputStyles.length > 0) said.push(`This package holds output styles: ${outputStyles.join(', ')}. ${INSTALL_WORDS.outputStylesLine}`);
  return said.length === 0 ? null : said.join(' ');
}
/** The wrapped-skill line, or null. */
export const wrappedLineOf = (p: KitCheckedPackage): string | null => (p.wrapped ? INSTALL_WORDS.wrappedLine : null);

/** The pinned commit, 12 hex. */
export const commitOf = (commit: string): string => commit.slice(0, 12);

/** A size in plain words. */
export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

/** A package's lists, one row each, in the order the brief names them. */
export function partRowsOf(p: KitCheckedPackage): readonly { readonly key: string; readonly label: string; readonly names: readonly string[] }[] {
  return [
    { key: 'skills', label: 'Skills', names: p.parts.skills },
    { key: 'agents', label: 'Agents', names: p.parts.agents },
    { key: 'commands', label: 'Commands', names: p.parts.commands },
    { key: 'hooks', label: 'Hooks', names: p.parts.hookEvents },
    { key: 'mcp', label: 'MCP servers', names: p.parts.mcpServers },
    { key: 'scripts', label: 'Scripts', names: p.parts.scripts },
    { key: 'lsp', label: 'Language servers', names: p.parts.lspServers },
    { key: 'monitors', label: 'Monitors', names: p.parts.monitors },
    { key: 'other', label: 'Other places Claude Code loads', names: p.parts.otherLocations },
    { key: 'unknown', label: 'Root entries the check does not read', names: p.parts.unknownEntries },
  ];
}

/** The source the check is of, as one line. The Atlassian CLI's is the release the pin names, never the manifest's id. */
export function sourceLineOf(s: KitInstallSource): string {
  if (s.kind === 'twg-release') return `${INSTALL_WORDS.twgSource} ${TWG_RELEASE.version}`;
  const ref = s.ref === null ? '' : ` at ${s.ref}`;
  if (s.kind === 'repo') return `${s.repo}${s.path === null ? '' : `/${s.path}`}${ref}`;
  if (s.kind === 'marketplace-plugin') return `${s.plugin} in ${s.repo}${ref}`;
  return `${s.repo}${ref}`;
}

/** The checkbox's label: the source's store name. */
export const trustLabelOf = (sourceName: string): string => `Trust ${sourceName}`;
/** One update line per layered package: the sessions whose layers name it get this version at their next launch. */
export const updateLineOf = (name: string): string => `This is an update. Sessions whose layers name ${name} get this version at their next launch.`;

/** Whether the trust box shows: for any source not read as trusted. A first-time source has no row (`null`) and is not trusted. */
export const showsTrustBox = (view: KitInstallView): boolean => view.check !== null && view.sourceTrusted !== true;
/** Whether the install waits for the operator (Install and Not now show). A failed delivery may be tried again within its day. */
export const awaitsOperator = (view: KitInstallView): boolean => view.state === 'checked' || view.state === 'delivery-failed';
