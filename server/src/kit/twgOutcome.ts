// L1 policy, context C12 (Kit): what a `twg` run's evidence means, and what a session may be told of it (Kit wave 23, Task 3;
// plan docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md Points 3 and 7, Review Focus 3). Classify first, from the evidence
// only (exit code, stdout, stderr, the two bounds); mask after classifying, so a refusal's own words never ride a masked string.
//
// Pure: no fs, no child process, no clock. The evidence is wave 22's measurement (`docs/superpowers/programs/kit/w5a-twg-measure.md`):
// under `-o json` the answer is JSON on stdout and prose on stderr; 77 is unsigned-in; a usage error is plain stderr with no JSON.
// STDERR IS NEVER PART OF ANY ANSWER: it names the binary's absolute path and tells the reader to run the login command.
import type { KitGatewayRefusal, TwgRefusal } from '../../../shared/refusal.js';
import type { TWG_OPS } from '../../../shared/twgManifest.js';

// ─── Classification ──────────────────────────────────────────────────────────────────────────────────────────────

export interface TwgRun {
  act: 'op' | 'login' | 'logout' | 'refresh';
  exit: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  tooLarge: boolean;
}

export type TwgOutcome =
  | { class: 'ok'; value: unknown }
  | { class: 'signed-out' }
  | { class: 'sign-in-expired' }
  | { class: 'login-timeout' }
  | { class: 'upgrade-required' }
  | { class: 'usage' }
  | { class: 'service-error'; code: string; statusCode: number }
  | { class: 'timeout' }
  | { class: 'too-large' }
  | { class: 'unreadable' };

type Parsed = { json: true; value: unknown } | { json: false };

function parseJson(text: string): Parsed {
  if (text.trim() === '') return { json: false };
  try { return { json: true, value: JSON.parse(text) as unknown }; } catch { return { json: false }; }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The service's error object of a parsed stdout, when it has one: a string `code` and an integer `statusCode`. */
function errorOf(p: Parsed): { code: string; statusCode: number } | null {
  if (!p.json || !isRecord(p.value)) return null;
  const e = p.value['error'];
  if (!isRecord(e)) return null;
  const { code, statusCode } = e;
  if (typeof code !== 'string' || typeof statusCode !== 'number' || !Number.isInteger(statusCode)) return null;
  return { code, statusCode };
}

/** Classifies one run. Order: a bound first (timed out, then too large), then an upgrade demand (never an auth failure), then
 *  the rest from the exit code and the stdout. */
export function twgOutcomeOf(r: TwgRun): TwgOutcome {
  if (r.timedOut) return { class: 'timeout' };
  if (r.tooLarge) return { class: 'too-large' };
  const exit = r.exit;
  if (exit !== null && exit !== 0 && (r.stdout.includes('Upgrade required') || r.stderr.includes('Upgrade required'))) {
    return { class: 'upgrade-required' };
  }
  if (exit === null) return { class: 'unreadable' };
  const out = parseJson(r.stdout);
  if (exit === 0) return out.json ? { class: 'ok', value: out.value } : { class: 'unreadable' };
  const err = errorOf(out);
  if (exit === 77) {
    if (err?.code === 'AUTH_REQUIRED') return { class: 'signed-out' };
    if (err?.code === 'AUTH_INVALID') return { class: 'sign-in-expired' };
    return { class: 'unreadable' };
  }
  if (exit === 1 && r.act === 'login' && (r.stdout.includes('[login_timeout]') || r.stderr.includes('[login_timeout]'))) {
    return { class: 'login-timeout' };
  }
  if (exit === 1 && !out.json && r.stderr.trim() !== '') return { class: 'usage' };
  if (err !== null) return { class: 'service-error', code: err.code, statusCode: err.statusCode };
  return { class: 'unreadable' };
}

// ─── Masking ─────────────────────────────────────────────────────────────────────────────────────────────────────

export type TwgMask = { readonly paths: readonly string[] };

/** Keys that carry the service's instructions to a reader (a remediation that says to run the login command, the agent
 *  guidance, a doctor hint): dropped at any depth, case-sensitive. */
const DROPPED_KEYS: ReadonlySet<string> = new Set(['remediation', 'agent_guidance', 'hint', 'doctor']);

/** The mask's non-empty paths, longest first, so a path inside another is never half replaced. */
const pathsOf = (mask: TwgMask): string[] => mask.paths.filter((p) => p !== '').sort((a, b) => b.length - a.length);

function maskedString(s: string, paths: readonly string[]): string {
  let out = s;
  for (const p of paths) out = out.split(p).join('<server>');
  return out;
}

function rebuild(v: unknown, paths: readonly string[]): unknown {
  if (typeof v === 'string') return maskedString(v, paths);
  if (Array.isArray(v)) return v.map((x) => rebuild(x, paths));
  if (isRecord(v)) {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (DROPPED_KEYS.has(k)) continue;
      Object.defineProperty(o, maskedString(k, paths), { value: rebuild(x, paths), enumerable: true, writable: true, configurable: true });
    }
    return o;
  }
  return v;
}

/** What a session reads of an ok value: the value less its instructions and with every server path replaced by `<server>`. */
export function twgProjectionOf(value: unknown, mask: TwgMask): string {
  return JSON.stringify(rebuild(value, pathsOf(mask)));
}

// ─── The answer ──────────────────────────────────────────────────────────────────────────────────────────────────

export type TwgAnswerWord = Extract<KitGatewayRefusal | TwgRefusal,
  'service-signed-out' | 'service-sign-in-expired' | 'twg-upgrade-required' | 'twg-usage' | 'service-unreachable'
  | 'service-answer-too-large' | 'twg-unreadable' | 'twg-busy' | 'twg-binary-unplaced' | 'twg-binary-mismatch'>;

export type TwgAnswer =
  | { kind: 'answer'; exit: number; stdout: string }
  | { kind: 'refused'; word: TwgAnswerWord };

const refused = (word: TwgAnswerWord): TwgAnswer => ({ kind: 'refused', word });

/** What a session is told of an outcome. Never stderr; a service error keeps its code and status and drops its message. A
 *  login timeout is the sign-in composition's to read, so a session's answer for it is the unreadable word. */
export function twgAnswerOf(o: TwgOutcome, mask: TwgMask): TwgAnswer {
  switch (o.class) {
    case 'ok': return { kind: 'answer', exit: 0, stdout: twgProjectionOf(o.value, mask) };
    case 'signed-out': return refused('service-signed-out');
    case 'sign-in-expired': return refused('service-sign-in-expired');
    case 'upgrade-required': return refused('twg-upgrade-required');
    case 'usage': return refused('twg-usage');
    case 'service-error':
      return {
        kind: 'answer', exit: 1,
        stdout: JSON.stringify({ ok: false, error: { code: maskedString(o.code, pathsOf(mask)), statusCode: o.statusCode } }),
      };
    case 'timeout': return refused('service-unreachable');
    case 'too-large': return refused('service-answer-too-large');
    case 'login-timeout':
    case 'unreadable': return refused('twg-unreadable');
  }
}

/** What the runner answered for one call (`twgRunner.ts#TwgRunResult`, read structurally so this policy imports no adapter). */
export type TwgRunEvidence =
  | { kind: 'busy' }
  | { kind: 'binary'; state: { kind: 'unplaced' | 'mismatch' | 'unmeasured' } }
  | { kind: 'not-started' }
  | { kind: 'ran'; run: TwgRun; mask: TwgMask };

/** One run's answer to the session: no free slot is `twg-busy`; the binary not placed or not the pin's are their own words; an
 *  unmeasured binary and a run that never started are `twg-unreadable`; a run that finished is classified first, then answered. */
export function twgRunAnswerOf(r: TwgRunEvidence): TwgAnswer {
  switch (r.kind) {
    case 'busy': return refused('twg-busy');
    case 'binary':
      return refused(r.state.kind === 'unplaced' ? 'twg-binary-unplaced' : r.state.kind === 'mismatch' ? 'twg-binary-mismatch' : 'twg-unreadable');
    case 'not-started': return refused('twg-unreadable');
    case 'ran': return twgAnswerOf(twgOutcomeOf(r.run), r.mask);
  }
}

/** What Check answers (`auth refresh`, plan Point 4): the sign-in's state, or a refusal word. `unmeasured` is `AUTH_INVALID`: wave
 *  22 measured a refresh answering it where nobody had ever signed in, so it cannot say expired from never signed in until PR B's
 *  staging measures both (D-10046). A run that could not say is never read as signed out. */
export type TwgCheck =
  | { kind: 'state'; state: 'signed-in' | 'unmeasured' | 'signed-out' }
  | { kind: 'refused'; word: TwgAnswerWord };

export function twgCheckOf(r: TwgRunEvidence): TwgCheck {
  if (r.kind !== 'ran') {
    const a = twgRunAnswerOf(r);
    return a.kind === 'refused' ? a : { kind: 'refused', word: 'twg-unreadable' };
  }
  const o = twgOutcomeOf(r.run);
  switch (o.class) {
    case 'ok': return { kind: 'state', state: 'signed-in' };
    case 'sign-in-expired': return { kind: 'state', state: 'unmeasured' };
    case 'signed-out': return { kind: 'state', state: 'signed-out' };
    case 'upgrade-required': return { kind: 'refused', word: 'twg-upgrade-required' };
    case 'usage': return { kind: 'refused', word: 'twg-usage' };
    case 'timeout': return { kind: 'refused', word: 'service-unreachable' };
    default: return { kind: 'refused', word: 'twg-unreadable' };
  }
}

// ─── The release's update policy ─────────────────────────────────────────────────────────────────────────────────

export type TwgPolicy =
  | { kind: 'unmeasured' }
  | { kind: 'clear' }
  | { kind: 'warn'; minimum: string }
  | { kind: 'refuse'; minimum: string; mode: string };

function versionOf(s: unknown): [number, number, number] | null {
  if (typeof s !== 'string') return null;
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(s);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Reads the release manifest's `updatePolicy`. Anything it cannot read is `unmeasured`: shown, and never stops a call. */
export function twgPolicyOf(manifest: unknown, pinned: string): TwgPolicy {
  if (!isRecord(manifest) || !isRecord(manifest['updatePolicy'])) return { kind: 'unmeasured' };
  const { mode, minimumVersion } = manifest['updatePolicy'];
  const min = versionOf(minimumVersion);
  const pin = versionOf(pinned);
  if (min === null || pin === null || typeof mode !== 'string' || mode === '') return { kind: 'unmeasured' };
  const cmp = pin[0] - min[0] || pin[1] - min[1] || pin[2] - min[2];
  if (cmp >= 0 || mode === 'none') return { kind: 'clear' };
  const minimum = minimumVersion as string;
  if (mode === 'warn') return { kind: 'warn', minimum };
  return { kind: 'refuse', minimum, mode };
}

// ─── The sign-in's prompts ───────────────────────────────────────────────────────────────────────────────────────

/** The device grant's measured prompts (wave 22, 4b and 4c): a "Visit:" line whose address is Atlassian's activation page with
 *  the code as `user_code`, a "Code:" line of eight characters in two groups of four, and "Open in browser? [Y/n]", which the
 *  server answers no, once. The address must be exactly this origin and path with only that query. */
export const TWG_SIGN_IN = {
  origin: 'https://auth.atlassian.com',
  path: '/oauth/activate',
  query: 'user_code',
  browserPrompt: 'Open in browser? [Y/n]',
  /** How much of the transcript is read: past it the prompt is unreadable. */
  maxTranscript: 64 * 1024,
} as const;

/** What the sign-in's transcript shows so far. `reading` is nothing decidable yet; `device` is the address and code, read once
 *  and agreeing, and whether the browser prompt has been shown; `unreadable` is a transcript the server will not act on, with
 *  a reason word (never a value). */
export type TwgSignInStep =
  | { step: 'reading' }
  | { step: 'device'; url: string; code: string; browserPrompt: boolean }
  | { step: 'unreadable'; why: 'too-long' | 'two-addresses' | 'two-codes' | 'address' | 'code' | 'code-differs' };

/** Terminal escapes: CSI sequences, OSC strings and the two-byte escapes. */
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-_]/g;

/** The transcript as text: terminal escapes removed and carriage returns read as line ends. */
const plainOf = (t: string): string => t.replace(ANSI, '').replace(/\r\n?/g, '\n');

/** The address's code, or null when the address is not exactly the activation page with only `user_code`. */
function codeOfAddress(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.origin !== TWG_SIGN_IN.origin || u.pathname !== TWG_SIGN_IN.path || u.username !== '' || u.password !== ''
    || u.hash !== '' || u.port !== '') return null;
  const keys = [...u.searchParams.keys()];
  if (keys.length !== 1 || keys[0] !== TWG_SIGN_IN.query) return null;
  const code = u.searchParams.get(TWG_SIGN_IN.query) ?? '';
  return /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(code) ? code : null;
}

const bare = (code: string): string => code.replace(/-/g, '');

/** Reads the sign-in's transcript (plan Point 4). Pure: the composition calls it on each chunk and acts on the answer. */
export function twgSignInStepOf(transcript: string): TwgSignInStep {
  if (transcript.length > TWG_SIGN_IN.maxTranscript) return { step: 'unreadable', why: 'too-long' };
  const text = plainOf(transcript);
  // Only whole lines are read: a line with no line end after it is still being written. The browser prompt waits for an
  // answer with no line end, so it is looked for in the whole text.
  const whole = text.slice(0, text.lastIndexOf('\n') + 1);
  // Every whole line that starts with the label counts, whatever follows it, so a malformed one is refused rather than waited on.
  const visits = [...whole.matchAll(/^[ \t]*Visit:(.*)$/gm)].map((m) => m[1]!.trim());
  const codes = [...whole.matchAll(/^[ \t]*Code:(.*)$/gm)].map((m) => m[1]!.trim());
  if (visits.length > 1) return { step: 'unreadable', why: 'two-addresses' };
  if (codes.length > 1) return { step: 'unreadable', why: 'two-codes' };
  if (visits.length === 0 || codes.length === 0) return { step: 'reading' };
  const fromAddress = codeOfAddress(visits[0]!);
  if (fromAddress === null) return { step: 'unreadable', why: 'address' };
  const code = codes[0]!;
  if (!/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(code)) return { step: 'unreadable', why: 'code' };
  if (bare(code) !== bare(fromAddress)) return { step: 'unreadable', why: 'code-differs' };
  return { step: 'device', url: visits[0]!, code, browserPrompt: text.includes(TWG_SIGN_IN.browserPrompt) };
}

// ─── The recorded contract ───────────────────────────────────────────────────────────────────────────────────────

export type TwgContractVerdict = { holds: true } | { holds: false; missing: string[] } | { holds: 'unmeasured' };

/** Whether the recorded contract (ccrc's own normalised record of `help describe`) holds every operation: its path a leaf, each
 *  option flag among the leaf's options, and at least its positional count. */
export function twgContractHolds(contract: unknown, ops: typeof TWG_OPS): TwgContractVerdict {
  if (!isRecord(contract) || contract['v'] !== 1 || typeof contract['version'] !== 'string' || !isRecord(contract['leaves'])) {
    return { holds: 'unmeasured' };
  }
  const table = new Map<string, { options: string[]; positionals: number }>();
  for (const [k, leaf] of Object.entries(contract['leaves'])) {
    if (!isRecord(leaf)) return { holds: 'unmeasured' };
    const { options, positionals } = leaf;
    if (!Array.isArray(options) || !options.every((o) => typeof o === 'string')) return { holds: 'unmeasured' };
    if (typeof positionals !== 'number' || !Number.isInteger(positionals) || positionals < 0) return { holds: 'unmeasured' };
    table.set(k, { options: options as string[], positionals });
  }
  const missing: string[] = [];
  for (const [name, op] of Object.entries(ops)) {
    const leaf = table.get(op.path.join(' '));
    const flags = op.inputs.flatMap((i) => (i.flag === null ? [] : [i.flag as string]));
    const positionals = op.inputs.filter((i) => i.flag === null).length;
    if (!leaf || leaf.positionals < positionals || !flags.every((f) => leaf.options.includes(f))) missing.push(name);
  }
  return missing.length === 0 ? { holds: true } : { holds: false, missing: missing.sort() };
}
