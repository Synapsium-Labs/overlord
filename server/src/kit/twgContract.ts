// L1 policy, context C12 (Kit; Kit wave 23 PR B, slice 3; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section
// 3.3): what the pinned release says of its own commands, and the shape of its upgrade refusal, read into ccrc's own record. Pure.
//
// THE SHAPE IS READ DEFENSIVELY, AND A SHAPE THIS FILE DOES NOT KNOW REFUSES. Wave 22 recorded what `twg -o json help describe --detail
// full` carries (a `describe_batch`: each command's arguments, options, required inputs, an example and its output fields, at most ten
// commands a call), and not the exact names of the fields (`docs/superpowers/programs/kit/w5a-twg-measure.md`, 5a). So a command is
// found by its path wherever it stands in the answer; an entry whose options or arguments are not lists refuses; and a command the
// answer does not hold is left out of the record, so the server says the contract does not hold it, never that it does.
import { KIT_TWG_RECORD_LIMITS, type KitTwgRecord, type KitTwgUpgrade } from '../../../shared/kitInstall.js';

/** The most commands one `help describe` takes. */
export const TWG_DESCRIBE_BATCH = 10;

/** The argv of each call that asks for the contract of `paths`, in batches. */
export function twgDescribeArgvs(paths: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < paths.length; i += TWG_DESCRIBE_BATCH) {
    out.push(['-o', 'json', 'help', 'describe', '--detail', 'full', ...paths.slice(i, i + TWG_DESCRIBE_BATCH)]);
  }
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The path an entry names itself by, less the program's own name, or null. */
function pathOf(o: Record<string, unknown>): string | null {
  for (const k of ['path', 'command', 'name']) {
    const v = o[k];
    const text = typeof v === 'string' ? v : Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join(' ') : null;
    if (text !== null) return text.trim().replace(/^twg\s+/, '').replace(/\s+/g, ' ');
  }
  return null;
}

/** The option names in one entry of an options list: every `--long` or `-s` word it is written with, or a bare long name. */
function flagsOf(option: unknown): string[] | null {
  const dashed = (s: string): string[] => [...s.matchAll(/(?:^|[\s,|=/[(])(--?[A-Za-z0-9][A-Za-z0-9-]*)/g)].map((m) => m[1]!);
  if (typeof option === 'string') { const f = dashed(option); return f.length > 0 ? f : null; }
  if (!isRecord(option)) return null;
  const found = new Set<string>();
  for (const k of ['flags', 'flag', 'long', 'name', 'option', 'short', 'aliases']) {
    const v = option[k];
    for (const s of Array.isArray(v) ? v : [v]) {
      if (typeof s !== 'string') continue;
      const f = dashed(s);
      if (f.length > 0) f.forEach((x) => found.add(x));
      else if (/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(s)) found.add(s.length === 1 ? `-${s}` : `--${s}`);
    }
  }
  return found.size > 0 ? [...found] : null;
}

const listOf = (o: Record<string, unknown>, keys: readonly string[]): unknown[] | null | undefined => {
  const k = keys.find((x) => Object.hasOwn(o, x));
  return k === undefined ? undefined : Array.isArray(o[k]) ? o[k] : null;
};

export type TwgLeavesRead = { ok: true; leaves: KitTwgRecord['leaves'] } | { ok: false; why: string };

/** The leaves of `paths` in the parsed answers, or why they could not be read. */
export function twgLeavesOf(answers: readonly unknown[], paths: readonly string[]): TwgLeavesRead {
  const leaves: KitTwgRecord['leaves'] = {};
  let bad: string | null = null;
  const visit = (v: unknown, depth: number): void => {
    if (bad !== null || depth > 12) return;
    if (Array.isArray(v)) { v.forEach((x) => visit(x, depth + 1)); return; }
    if (!isRecord(v)) return;
    const at = pathOf(v);
    const options = listOf(v, ['options', 'flags']);
    const args = listOf(v, ['arguments', 'args', 'positionals']);
    if (at !== null && paths.includes(at) && !Object.hasOwn(leaves, at) && (options !== undefined || args !== undefined)) {
      const flags = options === null ? null : (options ?? []).map(flagsOf);
      if (flags === null || flags.includes(null) || args === null) { bad = at; return; }
      leaves[at] = { options: [...new Set(flags.flatMap((f) => f ?? []))].sort(), positionals: args?.length ?? 0 };
      return;
    }
    Object.values(v).forEach((x) => visit(x, depth + 1));
  };
  answers.forEach((a) => visit(a, 0));
  if (bad !== null) return { ok: false, why: `help describe answered options or arguments of ${bad} in a shape this program does not read` };
  if (Object.keys(leaves).length === 0) {
    const keys = answers.flatMap((a) => (isRecord(a) ? Object.keys(a) : [Array.isArray(a) ? 'a list' : typeof a])).slice(0, 8);
    return { ok: false, why: `help describe answered a shape this program does not read (${keys.join(', ')})` };
  }
  return { ok: true, leaves };
}

/** The policy file with its policy moved past this release: the object that holds a `mode` and a `minimumVersion`, wherever it stands, or
 *  a new `updatePolicy` when there is none. Whether twg heeds it is measured, never assumed. */
export function twgUpgradeSeed(installJson: unknown): Record<string, unknown> {
  const base = isRecord(installJson) ? structuredClone(installJson) : {};
  const policy = { mode: 'required', minimumVersion: '999.0.0' };
  let placed = false;
  const visit = (v: unknown, depth: number): void => {
    if (!isRecord(v) || depth > 6) return;
    if (typeof v['mode'] === 'string' && Object.hasOwn(v, 'minimumVersion')) { Object.assign(v, policy); placed = true; }
    Object.values(v).forEach((x) => visit(x, depth + 1));
  };
  visit(base, 0);
  return placed ? base : { ...base, updatePolicy: policy };
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]+/g;
const UPGRADE_WORDS = 'Upgrade required';

/** The upgrade refusal's shape, from one run under the seeded policy; `unmeasured` for any run that is not that refusal. `hide` are the
 *  run's own paths, which twg writes into its prose. */
export function twgUpgradeOf(run: { exit: number; stdout: string; stderr: string }, hide: readonly string[]): KitTwgUpgrade {
  if (run.exit <= 0 || run.exit > 255 || !(run.stdout.includes(UPGRADE_WORDS) || run.stderr.includes(UPGRADE_WORDS))) return 'unmeasured';
  let code: string | null = null;
  let message: string | null = null;
  try {
    const v = JSON.parse(run.stdout) as unknown;
    const e = isRecord(v) && isRecord(v['error']) ? v['error'] : isRecord(v) ? v : {};
    if (typeof e['code'] === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(e['code'])) code = e['code'];
    if (typeof e['message'] === 'string') message = e['message'];
  } catch { /* prose, read below */ }
  message ??= `${run.stdout}\n${run.stderr}`.split('\n').find((l) => l.includes(UPGRADE_WORDS)) ?? UPGRADE_WORDS;
  for (const p of [...hide].sort((a, b) => b.length - a.length)) message = message.split(p).join('<path>');
  return { exit: run.exit, code, message: message.replace(CONTROL, ' ').trim().slice(0, KIT_TWG_RECORD_LIMITS.messageChars) };
}
