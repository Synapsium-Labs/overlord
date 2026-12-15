// The own-lists recipe's COMPOSITION and its RESULT (Overlord own lists W1c; spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md`
// §4.2). L1, pure and clock-free: everything the recipe decides before a process runs (what the build is started with) and
// after the drive has read what it read (the result's word). The drive (`captureOwnListsRun.ts`) and the runner
// (`captureRunner.ts`) act on it.
//
// WHAT THE BOX LAUNCHES IS ITS OWN RELEASE'S. The only thing the server sends is a role word (`shared/ownListsResult.ts#isOwnListsRole`);
// the row comes from the box's own table (`shared/launchRow.ts#launchRowOf`), rendered by `shared/ownListsLaunch.ts#renderLaunchRow`,
// and no value of the submission reaches the argv, the environment or a path. The one thing the box echoes of the row is its
// digest (`boxLaunchDigestOf`), which the server compares with its own `launchDigestOf`: TWO digest functions, legitimately
// different because they run on another host (the box hashes the same text, `launchRowTextOf`, with its own sha256).
//
// THE REFUSALS here answer no launch and no result, with a detail, never an `unclean` result: they are not what the home or the
// process held but what this release would compose (a malformed row, an argv word the grammar refuses, a recorder command that
// cannot ride a `--settings` value, an environment key given twice with two values or a name tmux overwrites).
import { createHash } from 'node:crypto';
import { launchRowTextOf } from '../../../shared/launchRow.js';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import { OWN_LISTS_SWITCHES, OWN_LISTS_TMUX_MARKERS, ownListsArgvRefusal, renderLaunchRow } from '../../../shared/ownListsLaunch.js';
import {
  OWN_LISTS_CHECKS, ownListsListSendable, ownListsRecipeVersion, type OwnListsCaptureResult, type OwnListsEvidence, type OwnListsWord,
} from '../../../shared/ownListsResult.js';
import { captureSettings } from './capture.js';
import type { OwnListsRead } from '../../../shared/ownListsTranscript.js';
import { UNMEASURED } from '../../../shared/overlord-sandbox.js';

/** The prompt the recipe types: one line, fixed, carrying the words the wait for the stand-in's first request looks for. */
export const OWN_LISTS_MARK = 'ccrc capture own lists';

/** The sha256 (hex) of the role's launch row's text, the box's own hash of the text `launchDigestOf` hashes on the server. */
export function boxLaunchDigestOf(role: FleetRole): string {
  return createHash('sha256').update(launchRowTextOf(role), 'utf8').digest('hex');
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** jq's `*` over two settings objects (objects merge recursively, anything else on the right wins). The renderer's own copy is
 *  private to `shared/ownListsLaunch.ts`, whose file this task does not edit. */
function merge(left: Obj, right: Obj): Obj {
  const out: Obj = { ...left };
  for (const [k, rv] of Object.entries(right)) {
    const lv = out[k];
    out[k] = isObj(lv) && isObj(rv) ? merge(lv, rv) : rv;
  }
  return out;
}

/** The characters a recorder word may hold to ride a double-quoted hook command: no quote, backslash, dollar, backtick, space
 *  or control character, so the double quotes are the whole of its quoting. */
const SAFE_RECORDER_WORD = /^[A-Za-z0-9._/:=+@%,-]+$/;

/** The recorder's hooks, status line and permission mode (`capture.ts#captureSettings`, the one table of them), with each hook
 *  command's single quotes spelt as double ones: a `--settings` value carries no single quote (the argv grammar,
 *  `shared/ownListsLaunch.ts#ownListsArgvRefusal`), and `captureSettings` single-quotes every word of the recorder command. A
 *  recorder word that a double quote would not hold as one word is refused. Null when one is. */
export function recorderSettingsOf(settings: Obj, recorder: readonly string[]): Obj | null {
  if (!recorder.every((w) => SAFE_RECORDER_WORD.test(w))) return null;
  const spell = (v: unknown): unknown => (typeof v === 'string' ? v.replace(/'/g, '"') : Array.isArray(v) ? v.map(spell) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spell(x)])) : v);
  return spell(settings) as Obj;
}

/** What the build is started with, or why this release composes nothing. */
export type OwnListsLaunchPlan =
  | { readonly ok: true; readonly argv: readonly string[]; readonly env: readonly (readonly [string, string])[] }
  | { readonly ok: false; readonly detail: string };

const refused = (detail: string): OwnListsLaunchPlan => ({ ok: false, detail });

/** The composition: `row` rendered as `ccd` renders it (`renderLaunchRow`), its settings less `hooks` and `statusLine` merged with
 *  the recorder's (`recorderSettingsOf(captureSettings(recorder))`) into the one `--settings` value, then the row's flag words; the
 *  environment is `baseEnv` (`capture.ts#captureEnv`), the recipe's switches, then the row's, in that order. An equal repeat of a
 *  key is kept once; a key given two values, and a name of tmux's markers other than `TERM` (tmux overwrites those, so the
 *  process check could not compare them), refuse the composition. The argv is checked by the one grammar. */
export function composeOwnListsLaunch(row: unknown, recorder: readonly string[], baseEnv: readonly (readonly [string, string])[]): OwnListsLaunchPlan {
  const rendered = renderLaunchRow(row);
  if (rendered === null) return refused('the launch row for this role is malformed: nothing is launched');
  const recorded = recorderSettingsOf(captureSettings(recorder), recorder);
  if (recorded === null) return refused('the recorder\'s command holds a character that cannot ride a settings value: nothing is launched');
  const { hooks: _hooks, statusLine: _statusLine, ...rest } = rendered.settings;
  const argv = ['--settings', JSON.stringify(merge(rest, recorded)), ...rendered.flags];
  const bad = ownListsArgvRefusal(argv);
  if (bad !== null) return refused(`${bad}: nothing is launched`);
  const env = new Map<string, string>();
  for (const [k, v] of [...baseEnv, ...OWN_LISTS_SWITCHES, ...rendered.env]) {
    const held = env.get(k);
    if (held !== undefined && held !== v) return refused(`the environment names ${k} twice with two values: nothing is launched`);
    env.set(k, v);
  }
  const marker = [...env.keys()].find((k) => k !== 'TERM' && OWN_LISTS_TMUX_MARKERS.includes(k));
  if (marker !== undefined) return refused(`the environment names ${marker}, which tmux overwrites in the pane: nothing is launched`);
  return { ok: true, argv, env: [...env] };
}

// ── the wait for the first request ───────────────────────────────────────────────────────────────────────────────

/** The text of one message's content: a string, or the text blocks joined. */
function textOfContent(c: unknown): string {
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return '';
  return c.filter((b): b is Obj => isObj(b) && b['type'] === 'text' && typeof b['text'] === 'string').map((b) => b['text'] as string).join('\n');
}

/** Whether a request body's LAST user message holds `mark` (a request's later `system`-role message is skipped, as the stand-in's
 *  own rule reads the conversation). Anything off its shape is no. */
export function requestHoldsMark(body: unknown, mark: string = OWN_LISTS_MARK): boolean {
  if (!isObj(body) || !Array.isArray(body['messages'])) return false;
  const users = (body['messages'] as unknown[]).filter((m): m is Obj => isObj(m) && m['role'] === 'user');
  const last = users[users.length - 1];
  return last !== undefined && textOfContent(last['content']).includes(mark);
}

// ── the result ───────────────────────────────────────────────────────────────────────────────────────────────────

/** What the drive read of the transcript: its start's lists, or why none was read (fixed words, never what a file held). */
export type TranscriptOutcome = { readonly kind: 'read'; readonly read: OwnListsRead } | { readonly kind: 'unread'; readonly why: string };

/** The evidence, each check at most once (the first), in {@link OWN_LISTS_CHECKS} order, for the checks reached. */
export function orderedEvidence(evidence: readonly OwnListsEvidence[]): OwnListsEvidence[] {
  return OWN_LISTS_CHECKS.flatMap((c) => { const e = evidence.find((x) => x.check === c); return e === undefined ? [] : [e]; });
}

/** The word, in order: a check not clean is `unclean`; a list that was not read is `unmeasured`; a plugin-shaped skill or a
 *  built-in plugin agent type is `plugin-name`; a list the result cannot carry is `unmeasured` with a detail; else `listed`. */
export function ownListsWordOf(evidence: readonly OwnListsEvidence[], outcome: TranscriptOutcome): { readonly word: OwnListsWord; readonly detail: string | null } {
  if (evidence.some((e) => !e.clean)) return { word: 'unclean', detail: 'a clean check did not read clean' };
  if (outcome.kind === 'unread') return { word: 'unmeasured', detail: outcome.why };
  const r = outcome.read;
  if (r.skills === UNMEASURED || r.agents === UNMEASURED || r.builtInTypes === UNMEASURED || r.pluginSkills === UNMEASURED || r.pluginAgentTypes === UNMEASURED) {
    return { word: 'unmeasured', detail: 'the transcript\'s start did not carry every list in a shape this recipe reads' };
  }
  if (r.pluginSkills.length > 0 || r.pluginAgentTypes.length > 0) return { word: 'plugin-name', detail: 'a plugin-shaped skill or a built-in plugin agent type was listed' };
  if (!ownListsListSendable(r.skills) || !ownListsListSendable(r.agents) || !ownListsListSendable(r.builtInTypes)) {
    return { word: 'unmeasured', detail: 'a list is more than the result carries, or holds a name it does not' };
  }
  return { word: 'listed', detail: null };
}

/** What a result is assembled from: the build, the role, every check reached and what the transcript gave. */
export interface OwnListsInput {
  readonly build: string;
  readonly role: FleetRole;
  readonly evidence: readonly OwnListsEvidence[];
  readonly outcome: TranscriptOutcome;
}

/** One own-lists result, to the shape `shared/ownListsResult.ts#readOwnListsCaptureResult` reads: the recipe's version, the
 *  digest of the row this box composed, the evidence once each in order, and the three lists only under `listed`. */
export function ownListsResultOf(i: OwnListsInput): OwnListsCaptureResult {
  const evidence = orderedEvidence(i.evidence);
  const { word, detail } = ownListsWordOf(evidence, i.outcome);
  const read = i.outcome.kind === 'read' ? i.outcome.read : null;
  const lists = word === 'listed' && read !== null && read.skills !== UNMEASURED && read.agents !== UNMEASURED && read.builtInTypes !== UNMEASURED
    ? { skills: [...read.skills], agents: [...read.agents], builtInTypes: [...read.builtInTypes] }
    : { skills: null, agents: null, builtInTypes: null };
  return { recipe: 'own-lists', version: ownListsRecipeVersion, build: i.build, role: i.role, digest: boxLaunchDigestOf(i.role), word, ...lists, evidence, detail };
}
