// Context C12 Kit (Kit wave 23 PR B, slice 3; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 3.3, 4.1 and
// 4.2): the package made from what the capture unit left. Two halves:
//   - `readCaptureOutput` (L3) reads the unit's directory as UNTRUSTED: a vendor's binary wrote it. The whole output is measured by name
//     and kind before one byte of it is read; a link and the installer's own records are left out; anything else that is neither a folder
//     nor a regular file, and an output over the install's limits, is refused, so a named pipe is never opened (D-10077).
//   - `twgPackageFiles` (L1) is pure: the files of the package from the files read.
// The tree is then judged by the shared decider and packed as any other install (`kitFetch.ts`).
import { createHash } from 'node:crypto';
import { closeSync, constants as fsConstants, fstatSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import path from 'node:path';
import { KIT_INSTALL_MAX_BYTES, KIT_INSTALL_MAX_FILES } from '../../../shared/kitCheck.js';
import { KIT_TWG_PLUGIN, readTwgMeasured, type KitTwgRecord } from '../../../shared/kitInstall.js';
import { TWG_OPS } from '../../../shared/twgManifest.js';
import { Refuse, sayable, showablePath } from './kitRefuse.js';

/** The vendor's skills the package keeps. `twg-setup` is not one: it tells an agent to run the vendor's installer. */
export const TWG_SKILLS = ['twg', 'twg-jira', 'twg-confluence'] as const;
/** What the vendor's skill installer leaves for itself beside the skills. */
export const TWG_INSTALL_RECORDS: readonly string[] = ['.twg-install.json', 'skills-lifecycle.json', '.remote-catalog.json'];
/** The vendor's installer, by the end of its address. A kept file that names it refuses the capture. */
export const TWG_INSTALLER_PATH = '/cli/install';
/** The most `record.json` may hold: the reader's own bounds are far under it. */
export const TWG_RECORD_MAX_BYTES = 1024 * 1024;

export interface PackageFile { readonly path: string; readonly bytes: Buffer }
export type TwgMeasured = Pick<KitTwgRecord, 'leaves' | 'upgrade'>;

const refuse = (detail: string): Refuse => new Refuse('fetch-failed', detail);

/** One regular file, opened without following a link and without waiting for a writer, and at most `max` bytes of it. */
function readRegular(file: string, what: string, max: number): Buffer {
  const fd = openSync(file, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK);
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) throw refuse(`the capture left ${what} as something other than a file`);
    if (st.size > max) throw refuse(`the capture left ${what} over its size limit`);
    const buf = Buffer.alloc(st.size);
    let at = 0;
    while (at < buf.length) {
      const n = readSync(fd, buf, at, buf.length - at, at);
      if (n === 0) break;
      at += n;
    }
    return buf.subarray(0, at);
  } finally { closeSync(fd); }
}

/** What stands at a path, no link followed; an absent one refuses with its name. */
function kindOf(file: string, what: string): ReturnType<typeof lstatSync> & object {
  try { return lstatSync(file); } catch (e) {
    throw refuse(`the capture left no ${what} that could be read (${(e as NodeJS.ErrnoException).code ?? 'error'})`);
  }
}

/** The unit's output: the kept skills' files, by path from the output's top, in name order, and what it measured. */
export function readCaptureOutput(out: string): { files: PackageFile[]; measured: TwgMeasured } {
  const found: { path: string; bytes: number }[] = [];
  let entries = 0;
  let bytes = 0;
  const walk = (rel: string): void => {
    if (!kindOf(path.join(out, rel), showablePath(rel)).isDirectory()) throw refuse(`the capture left ${showablePath(rel)} as something other than a folder`);
    for (const name of readdirSync(path.join(out, rel)).sort()) {
      const r = `${rel}/${name}`;
      entries += 1;
      if (entries > KIT_INSTALL_MAX_FILES) throw refuse(`the capture left more than ${KIT_INSTALL_MAX_FILES} files`);
      const st = kindOf(path.join(out, r), showablePath(r));
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) { walk(r); continue; }
      if (!st.isFile()) throw refuse(`the capture left ${showablePath(r)}, which is neither a file nor a folder`);
      if (TWG_INSTALL_RECORDS.includes(name)) continue;
      bytes += Number(st.size);
      if (bytes > KIT_INSTALL_MAX_BYTES) throw refuse(`the capture left more than ${KIT_INSTALL_MAX_BYTES} bytes of files`);
      found.push({ path: r, bytes: Number(st.size) });
    }
  };
  if (!kindOf(path.join(out, 'skills'), 'skills folder').isDirectory()) throw refuse('the capture left skills as something other than a folder');
  for (const s of TWG_SKILLS) walk(`skills/${s}`);

  if (!kindOf(path.join(out, 'record.json'), 'record.json').isFile()) throw refuse('the capture left record.json as something other than a file');
  let said: unknown;
  try { said = JSON.parse(readRegular(path.join(out, 'record.json'), 'record.json', TWG_RECORD_MAX_BYTES).toString('utf8')) as unknown; } catch (e) {
    if (e instanceof Refuse) throw e;
    throw refuse('the capture\'s record.json is not JSON');
  }
  const rec = typeof said === 'object' && said !== null && !Array.isArray(said) ? said as Record<string, unknown> : {};
  const measured = readTwgMeasured(rec['leaves'], rec['upgrade'] ?? null);
  if (measured === null) throw refuse('the capture\'s record.json is not a record this box reads');
  return { files: found.map((f) => ({ path: f.path, bytes: readRegular(path.join(out, f.path), showablePath(f.path), f.bytes) })), measured };
}

/** `CCRC.md`: what a session may ask `twg` for, from the manifest's own table, and what else holds. */
export function twgRulesText(): string {
  const list = (write: boolean): string => Object.values(TWG_OPS).filter((o) => o.write === write).map((o) => {
    const inputs = o.inputs.map((i) => (i.flag === null ? `<${i.name}>` : `${i.flag} <${i.name}>`)).map((w, n) => (o.inputs[n]!.required ? w : `[${w}]`));
    return `- \`twg ${[...o.path, ...inputs].join(' ')}\``;
  }).join('\n');
  return `# What twg may do here

Overlord runs \`twg\` for a session. It accepts the commands below and nothing else, whatever the rest of this skill says.

Reads:

${list(false)}

Writes, for the roles that may write:

${list(true)}

Every other command is refused: any other service, signing in or out, setup, upgrades, installing skills, deleting, administration,
and every option that names a file. A refused command has changed nothing. Do not try another way to run it; say what you needed.

Every answer is JSON. The skills' examples use \`jq\` and \`node\`, and expect both to be installed.
`;
}

const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

/** The package's files: the kept skills as the vendor wrote them, one line after each skill's front matter that names `CCRC.md`, that
 *  file, and the plugin's manifest. The manifest carries no version: the version is worked out from the archive. */
export function twgPackageFiles(files: readonly PackageFile[]): PackageFile[] {
  const named = files.find((f) => f.bytes.includes(TWG_INSTALLER_PATH));
  if (named !== undefined) throw refuse(`${showablePath(named.path)} names the vendor's installer`);
  const kept = files.map((f): PackageFile => {
    const skill = TWG_SKILLS.find((s) => f.path === `skills/${s}/SKILL.md`);
    if (skill === undefined) return f;
    const text = f.bytes.toString('utf8');
    const front = FRONT_MATTER.exec(text)?.[0];
    if (front === undefined) throw refuse(`${f.path} has no front matter`);
    const line = `Read [CCRC.md](${skill === 'twg' ? '' : '../twg/'}references/CCRC.md) first: it lists the commands that run here.`;
    return { path: f.path, bytes: Buffer.from(`${front}\n${line}\n${text.slice(front.length)}`) };
  });
  for (const s of TWG_SKILLS) if (!kept.some((f) => f.path === `skills/${s}/SKILL.md`)) throw refuse(`the capture left no skills/${s}/SKILL.md`);
  const rules = 'skills/twg/references/CCRC.md';
  if (kept.some((f) => f.path === rules)) throw refuse(`the vendor's skills already hold ${rules}`);
  return [
    ...kept,
    { path: rules, bytes: Buffer.from(twgRulesText()) },
    { path: '.claude-plugin/plugin.json', bytes: Buffer.from(`${JSON.stringify({ name: KIT_TWG_PLUGIN })}\n`) },
  ];
}

/** The package's content id: forty hex characters over the manifest's id, the binary's SHA-256 and the archive's. The server works it out
 *  again for itself (`server/src/kit/installDecide.ts#twgContentIdOf`) and compares. */
export const twgContentId = (manifest: string, binarySha256: string, tarSha256: string): string =>
  createHash('sha256').update([manifest, binarySha256, tarSha256].join('\n')).digest('hex').slice(0, 40);

/** The reason a capture program left beside its output, as data: one short showable line, or null when it left none. */
export function readCaptureReason(file: string): string | null {
  try {
    const st = lstatSync(file);
    if (!st.isFile() || st.size > 4096) return null;
    return showablePath(sayable(readRegular(file, 'its reason', 4096).toString('utf8')).slice(0, 300)) || null;
  } catch { return null; }
}
