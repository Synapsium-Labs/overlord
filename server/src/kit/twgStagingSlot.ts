// Context C12 Kit, L3 (Kit wave 23 PR B, slice 4; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.3): what the
// staging run reads out of a slot, and the one thing it writes there, an expiry in the past. The real CLI's files after a sign-in are
// not measured yet, so nothing here asks for a file by name: a token is the value under a token's key, in whichever JSON file holds one.
//
// Values stay here. What leaves is names, modes, counts and a hash that is compared and dropped.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  isTwgReportFile, isTwgReportKey, twgHoldsEntered, TWG_OTHER_WORD, TWG_PROFILE_WORD, TWG_SITE_WORD, type TwgStagingEntered, type TwgStagingUnitReport,
} from '../../../shared/twgStaging.js';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The most of an answer's objects looked at, the largest file read, and the most files and names a report lists. CHOSEN, not measured. */
const OBJECTS_MAX = 5000;
const FILE_MAX = 1024 * 1024;
const LIST_MAX = 256;

/** Every object in a value, the outer ones first. */
export function twgObjectsIn(v: unknown): Obj[] {
  const out: Obj[] = [];
  const next: unknown[] = [v];
  for (let i = 0; i < next.length && next.length < OBJECTS_MAX; i++) {
    const x = next[i];
    if (isObj(x)) out.push(x);
    if (typeof x === 'object' && x !== null) next.push(...Object.values(x));
  }
  return out;
}

/** The parts of a slot the CLI writes in. `tmp` holds the calls' own directories and `bin` the binary, both this product's. */
const PARTS = ['home', 'config', 'cache'] as const;
/** Every regular file of a slot, by its path in it. */
export function twgSlotFiles(slot: string): string[] {
  return PARTS.flatMap((d) => (existsSync(path.join(slot, d)) ? readdirSync(path.join(slot, d), { recursive: true }).map((f) => path.join(d, String(f))) : []))
    .filter((f) => lstatSync(path.join(slot, f)).isFile()).sort();
}
/** Copies one slot's files into another that `ensureTwgSlot` made, and neither its binary nor its calls' directories. */
export function copyTwgSlot(from: string, to: string): void {
  for (const d of PARTS) cpSync(path.join(from, d), path.join(to, d), { recursive: true, verbatimSymlinks: true });
}

function textOf(file: string): string | null {
  try { return lstatSync(file).size > FILE_MAX ? null : readFileSync(file, 'utf8'); } catch { return null; }
}
const jsonOf = (text: string | null): unknown => { try { return JSON.parse(text ?? ''); } catch { return undefined; } };

// ─── The token ──────────────────────────────────────────────────────────────────

const plain = (key: string): string => key.replace(/[_-]/g, '').toLowerCase();
const isToken = (key: string, v: unknown): v is string => plain(key) === 'accesstoken' && typeof v === 'string' && v !== '';
const isExpiry = (key: string): boolean => /^(?:access)?(?:token)?(?:expires|expiresat|expireson|expiry|expiration|expiresatms)$/.test(plain(key));

/** The slot's JSON files that hold an access token. */
function tokenFiles(slot: string): { file: string; value: unknown; tokens: string[] }[] {
  return twgSlotFiles(slot).flatMap((f) => {
    const file = path.join(slot, f);
    const value = jsonOf(textOf(file));
    const tokens = twgObjectsIn(value).flatMap((o) => Object.entries(o).flatMap(([k, v]) => (isToken(k, v) ? [v] : [])));
    return tokens.length === 0 ? [] : [{ file, value, tokens }];
  });
}
/** What stands for the slot's access tokens, or null when it holds none this file knows. */
export function twgTokenMark(slot: string): string | null {
  const tokens = tokenFiles(slot).flatMap((f) => f.tokens);
  return tokens.length === 0 ? null : createHash('sha256').update(JSON.stringify(tokens)).digest('hex');
}

/** The same kind of time an hour ago, or undefined for a value that is no time: a number of seconds or milliseconds, either in a string
 *  too, or a date. */
function pastOf(v: unknown, now: number): unknown {
  const at = now - 3600_000;
  if (typeof v === 'number') return v > 1e11 ? at : v > 1e9 ? Math.floor(at / 1000) : undefined;
  if (typeof v !== 'string') return undefined;
  if (/^\d+$/.test(v)) { const p = pastOf(Number(v), now); return p === undefined ? undefined : String(p); }
  return /^\d{4}-\d\d-\d\dT/.test(v) && !Number.isNaN(Date.parse(v)) ? new Date(at).toISOString() : undefined;
}
/** Makes a slot's token due, by setting the expiry kept beside it to the past. False: the slot holds no expiry this file knows. */
export function makeTwgDue(slot: string, now: number): boolean {
  let done = false;
  for (const { file, value } of tokenFiles(slot)) {
    let here = false;
    for (const o of twgObjectsIn(value)) {
      if (!Object.entries(o).some(([k, v]) => isToken(k, v))) continue;
      for (const [k, v] of Object.entries(o)) {
        const past = isExpiry(k) ? pastOf(v, now) : undefined;
        if (past !== undefined) { o[k] = past; here = true; }
      }
    }
    // The file keeps its mode and its place: it is written, not replaced.
    if (here) { writeFileSync(file, `${JSON.stringify(value)}\n`); done = true; }
  }
  return done;
}

// ─── What a report says of a slot ───────────────────────────────────────────────

/** The profile list's entries, wherever a JSON file of the slot keeps one. */
function profilesOf(slot: string): Obj[] {
  return twgSlotFiles(slot).flatMap((f) => twgObjectsIn(jsonOf(textOf(path.join(slot, f)))).flatMap((o) => (Array.isArray(o['profiles']) ? o['profiles'].filter(isObj) : [])));
}
const SITE_KEYS = ['site', 'siteurl', 'sitename', 'url', 'host', 'hostname', 'cloudid', 'siteid'];
const valueUnder = (o: Obj, keys: readonly string[]): unknown => keys.flatMap((want) => Object.entries(o).filter(([k]) => plain(k) === want).map(([, v]) => v))[0];

/** How many sites and scopes the sign-in names, or null for one the slot's profile list does not say. */
export function twgSignedInFacts(slot: string): { sites: number | null; scopes: number | null } {
  const profiles = profilesOf(slot);
  const sites = profiles.flatMap((p) => {
    const many = valueUnder(p, ['sites', 'resources']);
    return Array.isArray(many) ? many.map((s) => JSON.stringify(s)) : [valueUnder(p, SITE_KEYS)].filter((s): s is string => typeof s === 'string');
  });
  const scopes = profiles.map((p) => valueUnder(p, ['scopes', 'scope'])).find((s) => s !== undefined);
  return {
    sites: sites.length === 0 ? null : new Set(sites).size,
    scopes: Array.isArray(scopes) ? scopes.length : typeof scopes === 'string' ? scopes.split(/[\s,]+/).filter((s) => s !== '').length : null,
  };
}

/** The names of a file's keys: every key of a JSON file, or, in any other text, a short word of letters before `=` or `:` with a value after
 *  it. A line of an encoded token is no such line: it is longer or holds digits, and nothing follows its closing `=`. */
function keysOf(text: string | null): string[] {
  const v = jsonOf(text);
  const names = v !== undefined ? twgObjectsIn(v).flatMap(Object.keys) : [...(text ?? '').matchAll(/^[ \t]*([A-Za-z][A-Za-z_.-]{0,31})[ \t]*[=:][ \t]*[^\s=]/gm)].map((m) => m[1]!);
  return [...new Set(names)];
}

/** The slot's files as a report lists them: name, mode and key names. A site is written `<site>` and a profile's name `<profile>`; a name
 *  outside the report's grammar, one that repeats an entered value and one that reads as an id are `<other>`. */
export function twgSlotListing(slot: string, entered: TwgStagingEntered): TwgStagingUnitReport['slot'] {
  const names = profilesOf(slot).map((p) => p['name']).filter((n): n is string => typeof n === 'string' && n !== '').sort((a, b) => b.length - a.length);
  const masked = (s: string): string => {
    let out = s.split(entered.site).join(TWG_SITE_WORD);
    for (const n of names) out = out.replace(new RegExp(`(?<![A-Za-z0-9<])${n.replace(/[^A-Za-z0-9]/g, '\\$&')}(?![A-Za-z0-9>])`, 'g'), TWG_PROFILE_WORD);
    return out;
  };
  const safe = (s: string, fits: (x: unknown) => boolean): string => { const m = masked(s); return fits(m) && !twgHoldsEntered([m], entered) ? m : TWG_OTHER_WORD; };
  const key = (s: string): string => (/\d{4}|[0-9a-f]{8}-/i.test(s) ? TWG_OTHER_WORD : safe(s, isTwgReportKey));
  return twgSlotListed(twgSlotFiles(slot).map((f) => ({
    file: safe(f, isTwgReportFile), mode: (lstatSync(path.join(slot, f)).mode & 0o7777).toString(8).padStart(3, '0'),
    keys: [...new Set(keysOf(textOf(path.join(slot, f))).map(key))].sort().slice(0, LIST_MAX),
  })));
}
/** One list of what several listings found: an entry that repeats another in every part is there once, and a file another user could read is
 *  never the one a full list leaves out. */
export function twgSlotListed(files: TwgStagingUnitReport['slot']): TwgStagingUnitReport['slot'] {
  const open = (m: string): boolean => (parseInt(m, 8) & 0o077) !== 0;
  return [...new Map(files.map((f) => [JSON.stringify([f.file, f.mode, f.keys]), f])).values()].sort((a, b) => Number(open(b.mode)) - Number(open(a.mode))).slice(0, LIST_MAX);
}
