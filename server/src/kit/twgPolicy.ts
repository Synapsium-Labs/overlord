// L1 policy, context C12 (Kit): the gateway's twg arm's pure decisions (Kit wave 23, Task 2; plan
// docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Points 1, 2 and 5). A session's `twg` command sends its argv; this
// module parses it against the pinned manifest (`shared/twgManifest.ts`) into one named operation and typed inputs, or into
// the one refusal word that says why. It then decides the grant by launch kind and role (deny by default), builds the ONE argv
// the binary sees from the manifest and the validated inputs alone, answers help from the manifest, builds the call's
// environment from nothing, and names those run rules by one digest.
//
// Pure: no `fs`, no child process, no fastify, no clock. It imports values from `shared/` and the hash only. A refusal's `detail` is a short
// fixed phrase naming the rule, never the caller's value (which may be long or sensitive). Two conditions a caller handles
// differently never share a value: a help answer, an operation and a refusal are three kinds, and a grant answers a word
// per cause (`hand-write-refused`, `twg-role-refused`) with null meaning granted and nothing else.
import { createHash } from 'node:crypto';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import {
  TWG_CALLER_OUTPUT_FORMS, TWG_ENV_NAMES, TWG_FILE_OPTIONS, TWG_HELP_FLAGS, TWG_INPUT_TYPES, TWG_OPS, TWG_OP_NAMES, TWG_PATH_PREFIXES,
  TWG_SERVER_ACTS, TWG_SERVER_ARGS, type TwgEnvName, type TwgGrammar, type TwgInput, type TwgInputType, type TwgOp, type TwgOpName,
  type TwgServerAct,
} from '../../../shared/twgManifest.js';

// ─── The parse ───────────────────────────────────────────────────────────────────────────────────────────────────────

export type TwgCall =
  | { kind: 'op'; op: TwgOpName; inputs: Readonly<Record<string, string>> }
  | { kind: 'help'; op: TwgOpName | null }
  | { kind: 'refused'; word: 'twg-op-refused' | 'twg-input-refused' | 'twg-file-refused'; detail: string };
type Refused = Extract<TwgCall, { kind: 'refused' }>;

const MAX_WORDS = 64;
const MAX_WORD_BYTES = 32 * 1024 + 64;
const MAX_TOTAL_BYTES = 64 * 1024 + 4 * 1024;

const refuse = (word: Refused['word'], detail: string): Refused => ({ kind: 'refused', word, detail });
const opOf = (name: TwgOpName): TwgOp => TWG_OPS[name] as TwgOp;
const bytesOf = (s: string): number => Buffer.byteLength(s, 'utf8');

/** The words with every caller output form (`-o json`, `--output json`, `-o=json`, `--output=json`) taken out as whole words. */
function withoutOutputForms(words: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const hit = TWG_CALLER_OUTPUT_FORMS.find((f) => f.length === 1 ? f[0] === w : f[0] === w && words[i + 1] === f[1]);
    if (hit === undefined) { out.push(w); continue; }
    i += hit.length - 1;
  }
  return out;
}

/** An output option that survived the removal: some other `-o` or `--output` form. */
const isOtherOutputForm = (w: string): boolean => w === '-o' || w === '--output' || w.startsWith('-o=') || w.startsWith('--output=');

const CONTROL = /[\u0000-\u001f\u007f]/;
const CONTROL_NO_NL = /[\u0000-\u0009\u000b-\u001f\u007f]/;

/** Whether a value matches its input type's grammar. */
function fitsGrammar(g: TwgGrammar, v: string): boolean {
  switch (g.kind) {
    case 'pattern': return g.re.test(v);
    case 'integer': {
      if (!/^[1-9][0-9]*$/.test(v) || v.length > 15) return false;
      const n = Number(v);
      return n >= g.min && n <= g.max;
    }
    // Never empty: an empty query, name or body is no input a caller means (`--jql=` searches nothing, `--summary=` names nothing).
    case 'text': return v !== '' && bytesOf(v) <= g.maxBytes && !(g.newlines ? CONTROL_NO_NL : CONTROL).test(v);
    case 'list': {
      const items = v.split(',');
      return items.length <= g.maxItems && items.every((it) => it !== '' && g.item.test(it));
    }
  }
}

/** The check every value passes, option or positional: stdin, a path or file reference, then the type's grammar. */
function valueRefusal(input: TwgInput, v: string): Refused | null {
  if (v === '-') return refuse('twg-file-refused', 'a value of - (stdin) is refused');
  if (TWG_PATH_PREFIXES.some((p) => v.startsWith(p))) return refuse('twg-file-refused', 'a value that reads as a path or a file reference is refused');
  if (!fitsGrammar(TWG_INPUT_TYPES[input.type], v)) return refuse('twg-input-refused', `a value does not fit the type ${input.type} of ${input.name}`);
  return null;
}

/** The operation whose path is the longest run of leading words, or null. */
function opHeadOf(words: readonly string[]): TwgOpName | null {
  let best: TwgOpName | null = null;
  for (const n of TWG_OP_NAMES) {
    const p = opOf(n).path;
    if (p.length > words.length || !p.every((w, i) => words[i] === w)) continue;
    if (best === null || p.length > opOf(best).path.length) best = n;
  }
  return best;
}

/** Parse a session's argv into one operation with typed inputs, a help request, or the refusal's word (plan Point 1, in order). */
export function twgCallOf(argv: unknown): TwgCall {
  if (!Array.isArray(argv) || !argv.every((w) => typeof w === 'string')) return refuse('twg-input-refused', 'the call is not a list of words');
  const raw = argv as string[];
  if (raw.length > MAX_WORDS) return refuse('twg-input-refused', 'too many words');
  let total = 0;
  for (const w of raw) {
    const b = bytesOf(w);
    if (b > MAX_WORD_BYTES) return refuse('twg-input-refused', 'a word is too long');
    total += b;
  }
  if (total > MAX_TOTAL_BYTES) return refuse('twg-input-refused', 'the words are too long together');

  const words = withoutOutputForms(raw);
  if (words.some(isOtherOutputForm)) return refuse('twg-input-refused', 'only the json output form is accepted');

  if (words.length === 0 || (words.length === 1 && (words[0] === '--help' || words[0] === '-h' || words[0] === 'help'))) {
    return { kind: 'help', op: null };
  }

  const name = opHeadOf(words);
  if (name === null) return refuse('twg-op-refused', 'not an operation ccrc allows');
  const o = opOf(name);
  const rest = words.slice(o.path.length);
  if (rest.length === 1 && (TWG_HELP_FLAGS as readonly string[]).includes(rest[0]!)) return { kind: 'help', op: name };

  const flags = new Map(o.inputs.filter((i) => i.flag !== null).map((i) => [i.flag as string, i]));
  const positionals = o.inputs.filter((i) => i.flag === null);
  const fileOptions = TWG_FILE_OPTIONS as readonly string[];
  const inputs: Record<string, string> = {};
  let nextPositional = 0;
  const given = new Set<string>();

  for (let i = 0; i < rest.length; i++) {
    const w = rest[i]!;
    if (w === '-') return refuse('twg-file-refused', 'stdin (-) is refused');
    if (w === '--') return refuse('twg-input-refused', 'the -- word is refused');
    if (w.startsWith('--')) {
      const eq = w.indexOf('=');
      const flag = eq === -1 ? w : w.slice(0, eq);
      if (fileOptions.includes(flag)) return refuse('twg-file-refused', `the option ${flag} takes a file and is refused`);
      const input = flags.get(flag);
      if (input === undefined) return refuse('twg-input-refused', `${flag.length <= 40 ? flag : 'an option'} is not an input of ${o.path.join(' ')}`);
      if (given.has(input.name)) return refuse('twg-input-refused', `${flag} is given twice`);
      let value: string;
      if (eq !== -1) value = w.slice(eq + 1);
      else {
        const next = rest[i + 1];
        if (next === undefined) return refuse('twg-input-refused', `${flag} has no value`);
        if (next === '-') return refuse('twg-file-refused', 'a value of - (stdin) is refused');
        if (next.startsWith('-')) return refuse('twg-input-refused', `${flag}'s value begins with a dash: use ${flag}=value`);
        value = next;
        i++;
      }
      const bad = valueRefusal(input, value);
      if (bad !== null) return bad;
      given.add(input.name);
      inputs[input.name] = value;
      continue;
    }
    if (w.startsWith('-')) return refuse('twg-input-refused', 'a short option is refused');
    const input = positionals[nextPositional];
    if (input === undefined) return refuse('twg-file-refused', 'a word past the last input is refused');
    nextPositional++;
    const bad = valueRefusal(input, w);
    if (bad !== null) return bad;
    given.add(input.name);
    inputs[input.name] = w;
  }

  const missing = o.inputs.find((i) => i.required && !given.has(i.name));
  if (missing !== undefined) return refuse('twg-input-refused', `${missing.name} is required`);
  return { kind: 'op', op: name, inputs };
}

/** Whether an operation's typed inputs still pass the parse's own checks once masking may have changed a value (D-9989): each one
 *  declared and of its type, and every required one there. */
export function twgInputsFit(op: TwgOpName, inputs: Readonly<Record<string, unknown>>): inputs is Readonly<Record<string, string>> {
  const declared = new Map(opOf(op).inputs.map((i) => [i.name, i]));
  return opOf(op).inputs.every((i) => !i.required || Object.hasOwn(inputs, i.name)) && Object.entries(inputs).every(([name, v]) => {
    const input = declared.get(name);
    return input !== undefined && typeof v === 'string' && valueRefusal(input, v) === null;
  });
}

/** What the durable record may say of a call's words (`gatewayJournal.ts`): the operation they parsed to and the names of the inputs
 *  they gave, or neither for a refused parse. Never a value or a word of the call. */
export function twgCallFactsOf(argv: unknown): { op: TwgOpName | null; inputs: string[] } {
  const call = twgCallOf(argv);
  if (call.kind === 'refused') return { op: null, inputs: [] };
  return { op: call.op, inputs: call.kind === 'op' ? Object.keys(call.inputs) : [] };
}

// ─── The grant ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Whether a launch may run an operation: null is granted. A hand launch reads and never writes; a fleet launch is granted
 *  exactly when its role is one the operation lists, so every role not listed (a coordinator, a researcher) is refused. */
export function twgGrantOf(
  op: TwgOpName,
  launch: { kind: 'hand' } | { kind: 'fleet'; role: FleetRole },
): null | 'hand-write-refused' | 'twg-role-refused' {
  const o = opOf(op);
  if (launch.kind === 'hand') return o.write ? 'hand-write-refused' : null;
  return (o.roles as readonly string[]).includes(launch.role) ? null : 'twg-role-refused';
}

// ─── The argv the binary sees ────────────────────────────────────────────────────────────────────────────────────────

/** The ONE builder of every argv the binary sees. Its input comes from `twgCallOf`, so it re-checks nothing; it emits only
 *  words derived from the manifest and the input values: an operation's path, its positionals in declared order, its given
 *  options in declared order as one word `--name=value`, then the server's own words; or an act's fixed form. */
export function twgArgvOf(
  x: { kind: 'op'; op: TwgOpName; inputs: Readonly<Record<string, string>> } | { kind: 'act'; act: TwgServerAct },
): string[] {
  if (x.kind === 'act') return [...TWG_SERVER_ACTS[x.act]];
  const o = opOf(x.op);
  const out: string[] = [...o.path];
  for (const i of o.inputs) if (i.flag === null && Object.hasOwn(x.inputs, i.name)) out.push(x.inputs[i.name]!);
  for (const i of o.inputs) if (i.flag !== null && Object.hasOwn(x.inputs, i.name)) out.push(`${i.flag}=${x.inputs[i.name]}`);
  out.push(...TWG_SERVER_ARGS);
  return out;
}

// ─── Help ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const usageOf = (o: TwgOp): string => {
  const parts = ['twg', ...o.path];
  for (const i of o.inputs) {
    if (i.flag === null) parts.push(`<${i.name}>`);
  }
  for (const i of o.inputs) {
    if (i.flag === null) continue;
    parts.push(i.required ? `${i.flag} <${i.type}>` : `[${i.flag} <${i.type}>]`);
  }
  return parts.join(' ');
};

/** Help from the manifest alone: every operation's line, or one operation's line with a line per input and its type. */
export function twgHelpOf(op: TwgOpName | null): string {
  if (op === null) return ['These are the operations ccrc allows:', ...TWG_OP_NAMES.map((n) => `  ${usageOf(opOf(n))}`)].join('\n');
  const o = opOf(op);
  return [usageOf(o), ...o.inputs.map((i) => `  ${i.flag ?? `<${i.name}>`}  ${i.type}${i.required ? ' (needed)' : ''}`)].join('\n');
}

// ─── The environment ─────────────────────────────────────────────────────────────────────────────────────────────────

function checkedAbsolute(label: string, p: string): string {
  if (typeof p !== 'string' || !p.startsWith('/') || p.length < 2 || p.endsWith('/') || p.includes('\u0000') || p.split('/').includes('..')) {
    throw new Error(`twgEnvOf: ${label} must be an absolute path with no trailing slash, no .. segment and no NUL`);
  }
  return p;
}

/** The system's `env` program: every run of the binary goes through it, with `-i` and `-C` (plan Point 2, ruling A1). */
export const TWG_ENV_PROGRAM = '/usr/bin/env';

/** The one exec form of every run of the binary, the runner's, the sign-in pty's and staging's alike: the system's `env`
 *  program with `-i` (the binary's environment is exactly `env`'s seven names, whatever the spawner adds: `node-pty` always
 *  adds `PWD` and `TERM`), `-C` the call directory (its working directory), each name as one `NAME=value` word, then the
 *  binary and the argv `twgArgvOf` built. No shell. `binary` and `callDir` are checked as `twgEnvOf` checks its paths. */
export function twgExecOf(binary: string, env: Readonly<Record<TwgEnvName, string>>, callDir: string, argv: readonly string[]):
  { file: typeof TWG_ENV_PROGRAM; argv: string[] } {
  const b = checkedAbsolute('the binary', binary);
  const c = checkedAbsolute('the call directory', callDir);
  const names = TWG_ENV_NAMES.map((k) => {
    const v = env[k];
    if (typeof v !== 'string' || v.includes('\u0000')) throw new Error(`twgExecOf: ${k} is not a value`);
    return `${k}=${v}`;
  });
  return { file: TWG_ENV_PROGRAM, argv: ['-i', '-C', c, ...names, b, ...argv] };
}

/** The call's environment, built from nothing: exactly the seven names (ruling A1). Both arguments are built by the caller, so
 *  a malformed one is a programming error and throws. */
export function twgEnvOf(slot: string, callDir: string): Readonly<Record<TwgEnvName, string>> {
  const s = checkedAbsolute('the slot', slot);
  const c = checkedAbsolute('the call directory', callDir);
  const env: Record<TwgEnvName, string> = {
    PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: `${s}/home`, TMPDIR: c, DO_NOT_TRACK: '1',
    TWG_CONFIG_DIR: `${s}/config`, TWG_CACHE_DIR: `${s}/cache`,
  };
  for (const k of TWG_ENV_NAMES) if (!(k in env)) throw new Error(`twgEnvOf: ${k} is not set`);
  return env;
}

// ─── The run digest ──────────────────────────────────────────────────────────────────────────────────────────────────

/** One fixed value per input type, each of its type's own form, so every input an operation declares is in its example. */
const DIGEST_INPUTS: Readonly<Record<TwgInputType, string>> = {
  'issue-key': 'ZZQ-1', 'project-key': 'ZZQ', 'page-id': '1', 'space-id': '1', 'space-key': 'ZZQ', limit: '1', cursor: 'a', query: 'a',
  text: 'a', name: 'a', 'field-list': 'a',
};
/** Fixed paths in place of this server's, so two servers with the same rules have the same digest. */
const DIGEST_SLOT = '/slot';
const DIGEST_CALL_DIR = '/slot/tmp/call';
const DIGEST_BINARY = '/slot/bin/twg';

/** The run rules as one SHA-256: everything `exec` answers (the program that starts the command, `-i`, `-C` and its directory, each
 *  `NAME=value` and the argv) for one fixed example of every operation and every server act. A staging pass names the digest it was
 *  made under, so a change to how any command is run stops it counting. `exec` is the builder the runner and the sign-in use. */
export function twgRunDigestOf(exec: typeof twgExecOf = twgExecOf): string {
  const env = twgEnvOf(DIGEST_SLOT, DIGEST_CALL_DIR);
  const calls: { of: string; x: Parameters<typeof twgArgvOf>[0] }[] = [
    ...TWG_OP_NAMES.map((op) => ({
      of: op, x: { kind: 'op' as const, op, inputs: Object.fromEntries(opOf(op).inputs.map((i) => [i.name, DIGEST_INPUTS[i.type]])) },
    })),
    ...(Object.keys(TWG_SERVER_ACTS) as TwgServerAct[]).map((act) => ({ of: act, x: { kind: 'act' as const, act } })),
  ];
  const rules = calls.map(({ of, x }) => [of, exec(DIGEST_BINARY, env, DIGEST_CALL_DIR, twgArgvOf(x))]);
  return createHash('sha256').update(JSON.stringify(rules)).digest('hex');
}
