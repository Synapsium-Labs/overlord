// The `settings-write` agent op's L0 words (settings plan 2026-12-13, wave S6, Task 1): the console's two acts on a box's
// `ccrc.env` that cross the agent link, the fresh read of the box's settings view (`show`, which runs `ccrc settings --json`)
// and the one write of a value setting (`set`, which runs `ccrc settings set <KEY> <VALUE> --expect <old> --from console`,
// or `--unset` in place of the value). It is `shared/account-argv.ts`'s shape: ONE builder both arms call (the agent's
// spawn port, `agent/src/settingsOp.ts`, and the server's local arm), the op's bounds, the ONE reader of the op's answer and
// the ONE reader of the verb's one-line `set` answer. The plan puts these words in `shared/agent-protocol.ts`; they live in a
// file of their own so the op could be built before another wave's change to that file landed, and `agent-protocol.ts` only
// adds the request to its union and names the op among the ready ops (settings S6, D-9991).
//
// ADDITIVE: no FLEET_PROTO bump. An older agent never lists the word in `ready.ops`, so the server never sends it, and a
// `bad-request` from one means it predates the op (the server's seam answers `unsupported`).
//
// NO FREE ARGV. The caller hands typed fields; this file decides every word that reaches the verb. `--from console` and
// `--expect` are always present on a `set` (the verb refuses the console form without `--expect`, D-9652), and no field
// can name another flag. The verb holds the closed list of settable keys itself (`_settings_settable`); the key check
// here is only its shape.
//
// Pure: it imports `NODE_ID_RE` from `./agent-protocol.js` and nothing else; no `node:*`.
import { NODE_ID_RE } from './agent-protocol.js';

export const SETTINGS_WRITE_OP = 'settings-write';

const SUBS: Record<'show' | 'set', true> = { show: true, set: true };
export const SETTINGS_WRITE_SUBS = Object.keys(SUBS) as ReadonlyArray<keyof typeof SUBS>;
export type SettingsWriteSub = (typeof SETTINGS_WRITE_SUBS)[number];
export function isSettingsWriteSub(v: unknown): v is SettingsWriteSub {
  return typeof v === 'string' && Object.hasOwn(SUBS, v);
}

/** ONE member of the `req` envelope: `show` carries no field; `set` carries a key, exactly one of a value or `unset`,
 *  and the value the console read (`expect`, which may be empty). */
export type SettingsWriteReq =
  | { t: 'req'; id: number; op: 'settings-write'; sub: 'show' }
  | { t: 'req'; id: number; op: 'settings-write'; sub: 'set'; key: string; value: string; expect: string }
  | { t: 'req'; id: number; op: 'settings-write'; sub: 'set'; key: string; unset: true; expect: string };

/** One settings-write op, as the console asks it (the typed fields of a `SettingsWriteReq`, less the envelope). The ONE
 *  definition: the server's seam (`FleetIO.settingsWrite`) and the fresh-read port both take it. */
export type SettingsWriteCall =
  | { sub: 'show' }
  | { sub: 'set'; key: string; value: string; expect: string }
  | { sub: 'set'; key: string; unset: true; expect: string };

/** A call's fields, as `buildSettingsWriteArgv` and `runSettingsWriteOp` take them. */
export function settingsWriteFieldsOf(call: SettingsWriteCall): { key?: string; value?: string; unset?: true; expect?: string } {
  if (call.sub === 'show') return {};
  return 'unset' in call ? { key: call.key, unset: true, expect: call.expect } : { key: call.key, value: call.value, expect: call.expect };
}

const REFUSALS: Record<'bad-sub' | 'bad-key' | 'bad-value' | 'bad-expect' | 'bad-shape', true> = {
  'bad-sub': true, 'bad-key': true, 'bad-value': true, 'bad-expect': true, 'bad-shape': true,
};
/** Why the builder refused, checked in this order. */
export const SETTINGS_WRITE_ARGV_REFUSALS = Object.keys(REFUSALS) as ReadonlyArray<keyof typeof REFUSALS>;
export type SettingsWriteArgvRefusal = (typeof SETTINGS_WRITE_ARGV_REFUSALS)[number];

const KEY_RE = /^CCRC_[A-Z0-9_]{1,64}$/;
const PRINTABLE_RE = /^[\x20-\x7e]*$/;
const WORD_MAX = 480;

/** THE ONE BUILDER, called by validateReq, by the agent's case again, and by both server arms before anything is sent
 *  or spawned. Checked in this order: sub (bad-sub); `show` with any field other than `undefined` is bad-shape; `set`:
 *  the key's shape (bad-key), exactly one of a string value or `unset: true` (bad-shape), the value, 1..480 printable
 *  ASCII not starting with `-` (bad-value: it is a positional word, so a leading dash would read as a flag), then
 *  `expect`, REQUIRED, a string of 0..480 printable ASCII (bad-expect: it may be empty and may start with `-`, because
 *  the verb reads the word after `--expect` as its operand). The argv is FROZEN. */
export function buildSettingsWriteArgv(
  sub: unknown,
  fields: { key?: unknown; value?: unknown; unset?: unknown; expect?: unknown },
): { readonly ok: true; readonly argv: readonly string[] } | { readonly ok: false; readonly why: SettingsWriteArgvRefusal } {
  if (!isSettingsWriteSub(sub)) return { ok: false, why: 'bad-sub' };
  const { key, value, unset, expect } = fields;
  if (sub === 'show') {
    if (key !== undefined || value !== undefined || unset !== undefined || expect !== undefined) return { ok: false, why: 'bad-shape' };
    return { ok: true, argv: Object.freeze(['settings', '--json']) };
  }
  if (typeof key !== 'string' || !KEY_RE.test(key)) return { ok: false, why: 'bad-key' };
  if (unset !== undefined && unset !== true) return { ok: false, why: 'bad-shape' };
  if ((value === undefined) === (unset === undefined)) return { ok: false, why: 'bad-shape' };
  if (value !== undefined) {
    if (typeof value !== 'string' || value.length < 1 || value.length > WORD_MAX || !PRINTABLE_RE.test(value) || value.startsWith('-')) {
      return { ok: false, why: 'bad-value' };
    }
  }
  if (typeof expect !== 'string' || expect.length > WORD_MAX || !PRINTABLE_RE.test(expect)) return { ok: false, why: 'bad-expect' };
  const tail = ['--expect', expect, '--from', 'console'];
  return { ok: true, argv: Object.freeze(['settings', 'set', key, value !== undefined ? value : '--unset', ...tail]) };
}

/** The child's bound: SIGTERM to its group here, SIGKILL the grace later. The verb's update lock is a try, never a wait
 *  (`busy`), so 40 s covers the view's own reads and a slow disk, as the models op's bound does. */
export const SETTINGS_WRITE_SPAWN_TIMEOUT_MS = 40_000;
/** After the SIGTERM to the child's group, how long before the SIGKILL. */
export const SETTINGS_WRITE_KILL_GRACE_MS = 5_000;
/** After the SIGKILL, how long the agent waits for the child's pipes to close before it answers anyway. */
export const SETTINGS_WRITE_OP_DRAIN_MS = 2_000;
/** The most stdout the agent keeps: one byte more kills the group and answers `too-large`. */
export const SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES = 262_144;
/** The server's FleetClient.request deadline: the bound, the grace, the drain and a margin. */
export const SETTINGS_WRITE_OP_REQUEST_TIMEOUT_MS =
  SETTINGS_WRITE_SPAWN_TIMEOUT_MS + SETTINGS_WRITE_KILL_GRACE_MS + SETTINGS_WRITE_OP_DRAIN_MS + 5_000;

/** How one `settings-write` op ended on the node, each arm kept apart (the models op's arms): exited (the verb ran;
 *  `stdout` is its whole output, unread by the agent), timeout / too-large (killed; outcome UNKNOWN), not-started
 *  (nothing ran), refused (the builder refused; nothing ran), busy (the agent's one gate was held; nothing ran). */
export type SettingsWriteOpOutcome =
  | { kind: 'exited'; code: number; stdout: string }
  | { kind: 'timeout' } | { kind: 'too-large' } | { kind: 'not-started' }
  | { kind: 'refused'; why: SettingsWriteArgvRefusal }
  | { kind: 'busy' };

/** The op's `ok: true` payload; `fleetIdentity` is the node's `~/.ccrc/node-id` through `NODE_ID_RE`, or `null`. */
export type SettingsWriteOpAnswer = SettingsWriteOpOutcome & { fleetIdentity: string | null };

/** THE ONE READER of a `settings-write` op's answer: the models reader's grammar (fleetIdentity null or NODE_ID_RE;
 *  exited code an integer 0..255 and stdout a string; refused `why` in the refusal list), plus `busy`. null is "no
 *  answer to trust", never an outcome. */
export function readSettingsWriteAnswer(raw: unknown): SettingsWriteOpAnswer | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const fid = r.fleetIdentity;
  if (fid !== null && (typeof fid !== 'string' || !NODE_ID_RE.test(fid))) return null;
  const fleetIdentity = fid as string | null;
  switch (r.kind) {
    case 'exited':
      if (typeof r.code !== 'number' || !Number.isInteger(r.code) || r.code < 0 || r.code > 255) return null;
      if (typeof r.stdout !== 'string') return null;
      return { kind: 'exited', code: r.code, stdout: r.stdout, fleetIdentity };
    case 'timeout': case 'too-large': case 'not-started': case 'busy':
      return { kind: r.kind, fleetIdentity };
    case 'refused':
      if (typeof r.why !== 'string' || !(SETTINGS_WRITE_ARGV_REFUSALS as readonly string[]).includes(r.why)) return null;
      return { kind: 'refused', why: r.why as SettingsWriteArgvRefusal, fleetIdentity };
    default:
      return null;
  }
}

/** How one call ended as the SERVER's seam answers it: the node's outcome, plus `unsupported` (an agent that does not
 *  list the op, an older agent answering bad-request, or the bare local io; nothing ran) and `lost` (the frame left and
 *  no answer came back, or one off readSettingsWriteAnswer's grammar; UNKNOWN). */
export type SettingsWriteAsked = SettingsWriteOpOutcome | { kind: 'unsupported' } | { kind: 'lost' };

const SET_WORD_MAP: Record<'written' | 'removed' | 'unchanged' | 'moved' | 'not-settable' | 'bad-value' | 'unmeasured' | 'busy', true> = {
  written: true, removed: true, unchanged: true, moved: true, 'not-settable': true, 'bad-value': true, unmeasured: true, busy: true,
};
/** The words `ccrc settings set` prints (`ccd/ccrc`'s `_settings_answer`), held to the verb by a test. */
export const SETTINGS_SET_WORDS = Object.keys(SET_WORD_MAP) as ReadonlyArray<keyof typeof SET_WORD_MAP>;
export type SettingsSetWord = (typeof SETTINGS_SET_WORDS)[number];

/** Reads the verb's `set` stdout. An outcome prints exactly one line `<word>: <sentence>\n`; an EMPTY stdout is a guard's
 *  or a usage refusal, printed on stderr alone, which the op drops (`silent`); anything else is `unreadable`. The result
 *  never carries the text it could not read. */
export function readSettingsSetLine(stdout: string):
  { kind: 'answer'; word: SettingsSetWord; sentence: string } | { kind: 'silent' } | { kind: 'unreadable' } {
  if (stdout === '') return { kind: 'silent' };
  const m = /^([a-z][a-z-]*): ([^\n]+)\n$/.exec(stdout);
  if (m === null || !Object.hasOwn(SET_WORD_MAP, m[1]!)) return { kind: 'unreadable' };
  return { kind: 'answer', word: m[1] as SettingsSetWord, sentence: m[2]! };
}

/** The one sentence for a box key whose value the box's view calls `refused` (D-9962, the coordinator's call 6658): the
 *  verb's `--expect` cannot compare it, so the console writes nothing and the plain form on the box's terminal repairs
 *  it. It never carries the value, which may be a secret pasted into a non-secret key. */
export function handRepairSentence(key: string): string {
  return `The box's own check refuses the value its files hold for ${key} now, so the console cannot compare it and writes nothing; `
    + `set it with the plain form, ccrc settings set ${key} <VALUE>, on the box's own terminal.`;
}
