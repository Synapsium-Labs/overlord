#!/usr/bin/env node
// deploy/settings-op.mjs — the decisions of `ccrc settings export` and `ccrc settings apply <file> --box-only` (settings plan
// S6, Task 4), made on the placed tree's BUILT shared modules, so the checker, the resolver and the catalogue here are the ones
// the console runs, never a second copy. `ccd/ccrc` (`_settings_export`, `_settings_box_apply`) acts on what this prints; this
// file writes nothing but the console-side changes file.
//
//   settings-op.mjs document
//       stdin: the console's answer to GET /api/settings, `{ok:true, document}`. stdout: the document as JSON, 2-space indent
//       and a final newline; exit 0. An answer that is no document, or `{ok:false, error}`: one sentence on stderr naming the
//       answer's error WORD (never the body) and exit 1.
//   settings-op.mjs box-plan <file> <node-id|''> <role|''> [<box>]
//       stdin: this box's file-layer view (`ccrc settings --json` read with KNOB_FILE_ONLY=1). stdout: a tab-separated line
//       protocol, exit 0 (a refusal is a line, not an exit):
//         refuse<TAB><sentence>                      stop: nothing is written (the only line)
//         set<TAB><KEY><TAB><VALUE><TAB><EXPECT>     one box key to write over the value EXPECT (the file layer's)
//         unset<TAB><KEY><TAB><EXPECT>               one box key to remove, over EXPECT
//         repair<TAB><KEY><TAB><sentence>            the view calls the key refused: nothing is written for it (D-9962)
//         skip<TAB><KEY><TAB><sentence>              the view cannot measure it (no row, or unmeasured): nothing is written
//         console<TAB><count>                        the lines written to ~/.ccrc/settings-console.json (always last)
//       No value is ever printed on stderr, and a sentence never carries a value of the file.
// The built tree is `../server/dist/shared/` (server/tsconfig.json builds `shared/x.ts` to `server/dist/shared/x.js`). A tree
// without it is exit 3 with one sentence, as the doctor's journals helper treats a missing build.
import { randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const built = path.join(here, '..', 'server', 'dist', 'shared');
const USAGE = 'usage: settings-op.mjs document | settings-op.mjs box-plan <file> <node-id> <role> [<box>]';

let doc;
let cat;
let wr;
try {
  const load = (m) => import(pathToFileURL(path.join(built, m)).href);
  [doc, cat, wr] = await Promise.all([load('settingsDoc.js'), load('settingsCatalogue.js'), load('settings-write.js')]);
  if (typeof doc.checkDocumentText !== 'function' || typeof doc.resolveChange !== 'function' || typeof doc.changesOf !== 'function'
    || typeof doc.documentValue !== 'function' || typeof doc.canon !== 'function' || typeof wr.handRepairSentence !== 'function'
    || !Array.isArray(cat.SETTINGS_CATALOGUE) || typeof cat.entryFor !== 'function') throw new Error('exports');
} catch {
  process.stderr.write('settings: this ccrc tree has no built settings modules (server/dist/shared), so the settings document cannot be read here; reinstall the tree with ccrc update --force\n');
  process.exit(3);
}

const readStdin = () => readFileSync(0, 'utf8');
/** A word of the console's error vocabulary, or null: it is echoed, so it must be one short lowercase word. */
const WORD = /^[a-z][a-z0-9-]{0,63}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** One line, no tab: what the line protocol may carry. */
// The terminal is shown nothing a pasted file chose raw (settings-3b): every control character (C0, DEL and C1, the escape
// sequences among them) and the bidirectional overrides become one space.
const oneLine = (s) => String(s).replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]+/g, ' ');
const out = (...cells) => process.stdout.write(`${cells.map(oneLine).join('\t')}\n`);

function sub() {
  const args = process.argv.slice(2);
  if (args[0] === 'document' && args.length === 1) return documentSub();
  if (args[0] === 'box-plan' && args.length >= 4 && args.length <= 5) return boxPlan(args[1], args[2], args[3], args[4] ?? '');
  process.stderr.write(`${USAGE}\n`);
  return 2;
}

function documentSub() {
  let answer;
  try { answer = JSON.parse(readStdin()); } catch { answer = undefined; }
  if (!isObj(answer)) {
    process.stderr.write('settings export: the console answered something that is not a settings document; nothing was printed\n');
    return 1;
  }
  if (answer.ok !== true || !isObj(answer.document)) {
    const word = typeof answer.error === 'string' && WORD.test(answer.error) ? answer.error : 'an answer with no document';
    process.stderr.write(`settings export: the console refused the read (${word}); nothing was printed\n`);
    return 1;
  }
  process.stdout.write(`${JSON.stringify(answer.document, null, 2)}\n`);
  return 0;
}

// ── box-plan ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const SECRET_WORDS = new Set(['secret-shape', 'secret-value']);
const nodeOnly = (e) => e.write === 'writable' && e.box !== undefined && (e.path.startsWith('boxes.<node>.') || e.path.startsWith('retiring.<node>.'));

/** An entry's name or role from the pasted file, as a sentence names it: only a node id's or a role's shape is shown
 *  (settings-3b), anything else stands as a placeholder, so no text the file chose reaches the terminal. */
const NAME_SHAPE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const named = (k) => (NAME_SHAPE.test(k) ? k : '(an entry whose name cannot be shown)');

/** G18's pick: the entry under `boxes` whose key is this box's node id; else the single entry whose role is this box's role;
 *  `box`, when given, overrides both and must name an entry. Returns `{key}` or `{refuse}`. */
function pickEntry(boxes, nodeId, role, box) {
  const keys = isObj(boxes) ? Object.keys(boxes) : [];
  const roleOf = (k) => (isObj(boxes[k]) && typeof boxes[k].role === 'string' ? boxes[k].role : '');
  const list = (ks) => ks.map((k) => (roleOf(k) === '' ? named(k) : `${named(k)} (${named(roleOf(k))})`)).join(', ');
  if (box !== '') {
    if (keys.includes(box)) return { key: box };
    return { refuse: keys.length === 0 ? `--box ${named(box)} names no entry: the file has no boxes section.` : `--box ${named(box)} names no entry of the file; its entries are ${list(keys)}.` };
  }
  if (keys.length === 0) return { refuse: 'The file names no box under boxes, so there is none to apply here.' };
  if (nodeId !== '' && keys.includes(nodeId)) return { key: nodeId };
  const same = role === '' ? [] : keys.filter((k) => roleOf(k) === role);
  if (same.length === 1) return { key: same[0] };
  if (same.length > 1) return { refuse: `This box is a ${role} box, and the file has ${same.length} entries of that role (${list(same)}); name this one with --box <key>.` };
  return { refuse: `No entry of the file is this box: it matches no node id${role === '' ? ' and records no role' : ` and no entry has the role ${role}`}; the entries are ${list(keys)}. Name this box's entry with --box <key>.` };
}

/** A secret's problem is named by its setting (section, entry and key) alone: a path below that runs through the secret's
 *  own name (settings-3b). */
const problemPath = (p) => (SECRET_WORDS.has(p.word) ? p.path.split('.').slice(0, 3).join('.') : p.path);

function problemsSentence(problems, more) {
  const each = problems.map((p) => `${p.path === '' ? '(the whole file)' : problemPath(p)}: ${p.word}`).join('; ');
  return `The file is not a settings document the checker accepts (${each}${more ? `; and ${more} more` : ''}); nothing was written. Check it in the console's Edit as JSON.`;
}

function viewRows(text) {
  let view;
  try { view = JSON.parse(text); } catch { return null; }
  if (!isObj(view) || !Array.isArray(view.settings)) return null;
  const rows = new Map();
  for (const r of view.settings) if (isObj(r) && typeof r.key === 'string') rows.set(r.key, r);
  return rows;
}

function boxPlan(file, nodeId, role, box) {
  const refuse = (s) => { out('refuse', s); return 0; };
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return refuse('The settings file could not be read (it is missing, or not readable); nothing was written.'); }
  const rows = viewRows(readStdin());
  if (rows === null) return refuse("This box's own settings view could not be read, so no value can be compared; nothing was written.");
  const checked = doc.checkDocumentText(text);   // no `live`: the box holds no console document
  if ('changes' in checked) return refuse('That file is a list of changes, and --box-only takes an export (a document with a revision); take the file from ccrc settings export, or apply the changes in the console\'s Edit as JSON.');
  if (!checked.ok) {
    // settings-3b: a file too large to walk was never scanned for a secret, so nothing below may read it again or choose an
    // entry from it: the refusal comes first and names no part of the file.
    if (checked.problems.some((p) => p.word === 'too-large')) {
      return refuse('The file is too large for the settings checker (one of its values, keys or sections is over its bound), so it was not read further; nothing was written. Check it in the console\'s Edit as JSON.');
    }
    if (checked.problems.some((p) => p.word === 'revision-missing')) {
      return refuse('The file has no revision, so it is not an export. Take it from ccrc settings export, or Check it in the console\'s Edit as JSON, first; nothing was written.');
    }
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    // The pick runs only to tell this box's own keys from the rest. Its refusal is never printed here: it lists the file's
    // entries and roles, and a refused file may hold a secret the checker never reached (past its first problems). So a refused
    // file names no entry or role, whatever it was refused for (settings-3b).
    const picked = isObj(parsed) ? pickEntry(parsed.boxes, nodeId, role, box) : { refuse: '' };
    const own = (p) => picked.key !== undefined && (p.path.startsWith(`boxes.${picked.key}.`) || p.path.startsWith(`retiring.${picked.key}.`));
    // F8 (review 5989, D-9690): this box holds no console document, so it cannot tell a name or value that looks like a secret
    // from a secret. A file holding one outside this box's own box keys is checked in the console, never partly applied.
    const secrets = checked.problems.filter((p) => SECRET_WORDS.has(p.word));
    if (secrets.length > 0 && (picked.refuse !== undefined || secrets.some((p) => !own(p)))) {
      return refuse("This file holds a name or value that looks like a secret outside this box's own settings, and this box cannot tell such a name from a secret (it holds no console document to compare). Nothing was written; check the file in the console's Edit as JSON (Check), which can tell.");
    }
    return refuse(problemsSentence(checked.problems, checked.more ?? 0));
  }
  const paste = checked.paste;
  const picked = pickEntry(paste.boxes, nodeId, role, box);
  if (picked.refuse !== undefined) return refuse(picked.refuse);
  const chosen = picked.key;

  // This box's own box keys, from the catalogue's writable box entries, instantiated with the chosen entry.
  const mine = new Set();
  const plan = [];
  for (const entry of cat.SETTINGS_CATALOGUE.filter(nodeOnly)) {
    const p = entry.path.replace('<node>', chosen);
    const [section, , key] = p.split('.');
    const node = isObj(paste[section]) && Object.hasOwn(paste[section], chosen) ? paste[section][chosen] : undefined;
    if (!isObj(node) || !Object.hasOwn(node, key)) continue;
    mine.add(p);
    const fileValue = node[key];
    if (doc.isUnreadableMark(fileValue)) continue;
    const name = entry.box;
    const row = rows.get(name);
    if (row !== undefined && row.state === 'refused') { plan.push(['repair', name, wr.handRepairSentence(name)]); continue; }
    if (row === undefined || row.state !== 'ok' || typeof row.value !== 'string' || row.value === '' || /[\t\r\n]/.test(row.value)) {
      plan.push(['skip', name, "its value is not measured by this box's view now, so nothing is written for it."]);
      continue;
    }
    const derived = row.from !== 'file' && row.from !== 'environment';
    const live = derived ? doc.AUTO_WORD : row.value;
    const resolved = doc.resolveChange({ path: p, from: live, to: fileValue }, entry).to;
    if ('clear' in resolved) {
      if (!derived) plan.push(['unset', name, row.value]);
      continue;
    }
    if (!derived && doc.canon(resolved.value) === doc.canon(row.value)) continue;
    const v = resolved.value;
    if (typeof v !== 'string' || v === '' || /[\x00-\x1f\x7f]/.test(v)) {
      plan.push(['skip', name, "the file's value is not one line of text, so nothing is written for it."]);
      continue;
    }
    plan.push(['set', name, v, row.value]);
  }

  // The rest: every other key the catalogue knows, writable, off its default, for the console to apply (`from: null` is the
  // default, the planner's reading, D-9691). The live document here is empty, so every leaf of the paste is a change.
  const empty = { version: 1, revision: '' };
  for (const s of cat.SETTING_SECTIONS) empty[s] = {};
  const rest = doc.changesOf(empty, paste).filter((c) => {
    const e = cat.entryFor(c.path);
    if (e === null || e.write !== 'writable' || mine.has(c.path) || doc.isUnreadableMark(c.to)) return false;
    return doc.canon(doc.documentValue(e, c.to)) !== doc.canon(doc.documentValue(e, null));
  }).map((c) => ({ path: c.path, from: null, to: c.to }));
  for (const line of plan) out(...line);
  if (rest.length > 0) {
    const dest = path.join(homedir(), '.ccrc', 'settings-console.json');
    writeConsoleFile(dest, `${JSON.stringify({ version: 1, changes: rest }, null, 2)}\n`);
  }
  out('console', String(rest.length));
  return 0;
}

/** The changes file: a temp file beside the target (exclusive, 0600), fsynced, then renamed over it. */
function writeConsoleFile(dest, text) {
  mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
  const tmp = `${dest}.tmp.${process.pid}.${randomBytes(4).toString('hex')}`;
  let fd;
  try {
    fd = openSync(tmp, 'wx', 0o600);
    writeSync(fd, text);
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(tmp, dest);
  } catch (e) {
    if (fd !== undefined) try { closeSync(fd); } catch { /* already closed */ }
    try { unlinkSync(tmp); } catch { /* nothing to remove */ }
    throw e;
  }
}

process.exitCode = sub();
