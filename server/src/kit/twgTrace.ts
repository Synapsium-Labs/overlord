// L1 policy, context C12 (Kit): what `strace` wrote about a staging run, read into the four facts a report carries (Kit wave 23 PR B,
// slice 4; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.3): whether the trace covers the whole run, the
// hosts it asked for, the addresses no answer had named, and the files it touched outside its slots.
//
// Pure: it is handed the trace line by line and touches no file. The options its text is written under are `TWG_TRACE_OPTIONS`, here beside
// the reader because each needs the other: `-f` puts a process number before every line, `-yy` follows a descriptor with what it stands for.
//
// WHEN IT CANNOT TELL, IT SAYS SO, AND NEVER IN THE RUN'S FAVOUR. A line of no known form makes the trace `unreadable`. A connection to an
// address that no answer named is counted. So is one to this machine itself on any port but the resolver's, whether it succeeded or not: the
// unit's own fence drops it before the firewall could count it, and a local proxy could lead anywhere (D-10086). A write refused by the
// unit's own walls is counted, since on the server nothing refuses it.

import type { TwgStagingTrace, TwgTraceState } from '../../../shared/twgStaging.js';

/** The system calls followed: processes, names of files that are made, changed or removed, and the network's. No `read` and no `write`: what
 *  a file holds is never recorded. A leading `?` lets a call this machine does not have pass. */
const CALLS = [
  'execve', 'execveat', 'clone', 'clone3', 'fork', 'vfork', 'chdir', 'fchdir',
  'open', 'openat', 'openat2', 'creat', 'rename', 'renameat', 'renameat2', 'unlink', 'unlinkat', 'rmdir', 'mkdir', 'mkdirat', 'symlink', 'symlinkat',
  'link', 'linkat', 'truncate', 'mknod', 'mknodat', 'connect', 'sendto', 'sendmsg', 'sendmmsg', 'recvfrom', 'recvmsg', 'recvmmsg',
] as const;
/** The options before `-o <file>`. The string limit holds a whole answer of the name resolver. */
export const TWG_TRACE_OPTIONS = ['-f', '-yy', '-s', '4096', '-e', `trace=${CALLS.map((c) => `?${c}`).join(',')}`] as const;

export interface TwgTraceDeps {
  /** The directories a run may write in, and the single files beside them that are the program's own: only the first process of the trace
   *  and its threads may write those, so nothing the program started can change what it reports unseen. */
  readonly inside: readonly string[];
  readonly own: readonly string[];
  /** The directory the traced program was started in. */
  readonly cwd: string;
}
/** What was seen, with every host by its real name: whoever makes the report masks them. */
export interface TwgTraceSeen extends Omit<TwgStagingTrace, 'state'> { state: Exclude<TwgTraceState, 'not-started'> }
export interface TwgTraceReader { line(text: string): void; end(): TwgTraceSeen }

// ─── The text ───────────────────────────────────────────────────────────────────

const ESCAPES: Readonly<Record<string, number>> = { n: 10, t: 9, r: 13, v: 11, f: 12, '"': 34, '\\': 92 };
/** The bytes of a string as `strace` writes it, without its quotes. */
function bytesOf(quoted: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < quoted.length; i++) {
    if (quoted[i] !== '\\') { out.push(quoted.charCodeAt(i) & 255); continue; }
    const m = /^(?:x([0-9a-f]{2})|([0-7]{1,3})|(.))/.exec(quoted.slice(i + 1, i + 4));
    if (m === null) break;
    out.push(m[1] !== undefined ? parseInt(m[1], 16) : m[2] !== undefined ? parseInt(m[2], 8) & 255 : ESCAPES[m[3]!] ?? m[3]!.charCodeAt(0));
    i += m[0].length;
  }
  return out;
}
const textOf = (quoted: string): string => new TextDecoder().decode(Uint8Array.from(bytesOf(quoted)));
/** Every quoted string of an argument. */
const stringsIn = (arg: string): string[] => [...arg.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!);

/** What a descriptor stands for: the text after it, between its angle brackets, or null. */
function behind(arg: string): string | null {
  const m = /^(?:-?\d+|AT_FDCWD)<(.*)>(?:\(deleted\))?$/.exec(arg.trim());
  return m === null ? null : textOf(m[1]!.replace(/<(?:char|block) .*$/, ''));
}

/** A call's arguments and what follows its closing bracket (null while it has none: the call never came back). */
function argsOf(text: string): { args: string[]; after: string | null } {
  const args: string[] = [];
  let [depth, from, i] = [0, 0, 0];
  for (; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') { for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++; continue; }
    // A descriptor's own text may hold any bracket. It ends at the bracket that closes it, and an arrow in it closes nothing.
    if (c === '<' && /[\dD]/.test(text[i - 1] ?? '') && text[i + 1] !== '<') {
      for (let open = 1; open > 0 && ++i < text.length;) if (text[i] === '<') open++; else if (text[i] === '>' && text[i - 1] !== '-') open--;
      continue;
    }
    if ('([{'.includes(c)) depth++;
    else if (c === ',' && depth === 0) { args.push(text.slice(from, i).trim()); from = i + 1; }
    else if (')]}'.includes(c) && depth-- === 0) break;
  }
  const last = text.slice(from, i).trim();
  if (last !== '') args.push(last);
  return { args, after: i < text.length ? text.slice(i + 1).trim() : null };
}

// ─── Names and addresses ────────────────────────────────────────────────────────

/** One spelling for an address however it was written, or null for no address. */
function addressOf(text: string): string | null {
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(text)) return text;
  let host: string;
  try { host = new URL(`http://[${text}]/`).hostname.slice(1, -1); } catch { return null; }
  const v4 = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (v4 === null) return host;
  const n = parseInt(v4[1]!, 16) * 65536 + parseInt(v4[2]!, 16);
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
}
const onThisMachine = (address: string): boolean => address.startsWith('127.') || address === '0.0.0.0' || address === '::1' || address === '::';

/** Every network address a call names, with its port. */
function contactsIn(args: readonly string[]): { address: string | null; port: number }[] {
  return args.flatMap((arg) => {
    // A string's own text holds no address of the call's: its quotes are escaped, and these patterns ask for a bare one.
    const v4 = [...arg.matchAll(/sa_family=AF_INET, sin_port=htons\((\d+)\), sin_addr=(?:inet_addr\("([^"\\]*)"\))?/g)];
    const v6 = [...arg.matchAll(/sa_family=AF_INET6, sin6_port=htons\((\d+)\)(?:, sin6_flowinfo=[^,]*)?(?:, inet_pton\(AF_INET6, "([^"\\]*)")?/g)];
    return [...v4, ...v6].map((m) => ({ address: addressOf(m[2] ?? ''), port: Number(m[1]) }));
  });
}

/** A name resolver's question or answer: the name asked, and the addresses an answer gave for it. Null for any other bytes. */
export function twgDnsOf(b: readonly number[]): { name: string; addresses: string[] } | null {
  const word = (at: number): number => (b[at] ?? 0) * 256 + (b[at + 1] ?? 0);
  if (b.length < 17 || word(4) !== 1 || ((b[2]! >> 3) & 15) !== 0) return null;
  const answer = b[2]! >= 128;
  if (!answer && (word(6) !== 0 || word(8) !== 0 || (b[3]! & 15) !== 0)) return null;
  /** Past a name, which ends in an empty label or in a pointer to one written before. */
  const past = (at: number): number => {
    for (; at < b.length; at += b[at]! + 1) { if (b[at] === 0) return at + 1; if (b[at]! >= 192) return at + 2; }
    return Infinity;
  };
  const labels: string[] = [];
  let at = 12;
  for (; b[at] !== 0; at += b[at]! + 1) {
    const n = b[at];
    if (n === undefined || n > 63 || at + n >= b.length) return null;
    const label = String.fromCharCode(...b.slice(at + 1, at + 1 + n));
    if (!/^[A-Za-z0-9_-]+$/.test(label)) return null;
    labels.push(label.toLowerCase());
  }
  if (labels.length === 0 || word(at + 3) !== 1) return null;
  const addresses: string[] = [];
  at += 5;
  for (let left = answer ? word(6) : 0; left > 0; left--) {
    at = past(at);
    if (at + 10 > b.length) break;
    const [type, size] = [word(at), word(at + 8)];
    const data = b.slice(at + 10, at + 10 + size);
    at += 10 + size;
    if (data.length !== size) break;
    if (type === 1 && size === 4) addresses.push(data.join('.'));
    if (type === 28 && size === 16) {
      const groups = Array.from({ length: 8 }, (_, i) => (data[2 * i]! * 256 + data[2 * i + 1]!).toString(16));
      addresses.push(addressOf(groups.join(':'))!);
    }
  }
  return { name: labels.join('.'), addresses };
}

// ─── Files ──────────────────────────────────────────────────────────────────────

/** For each call that names files it changes: where its paths stand, each with the argument that holds the directory it starts from. */
const CHANGES: Readonly<Record<string, readonly (readonly [path: number, from: number | null])[]>> = {
  rename: [[0, null], [1, null]], renameat: [[1, 0], [3, 2]], renameat2: [[1, 0], [3, 2]], unlink: [[0, null]], unlinkat: [[1, 0]],
  rmdir: [[0, null]], mkdir: [[0, null]], mkdirat: [[1, 0]], symlink: [[1, null]], symlinkat: [[2, 1]], link: [[1, null]], linkat: [[3, 2]],
  truncate: [[0, null]], mknod: [[0, null]], mknodat: [[1, 0]],
};
const OPENS: Readonly<Record<string, readonly [path: number, from: number | null]>> = { open: [0, null], openat: [1, 0], openat2: [1, 0], creat: [0, null] };
/** The calls that act on what a link leads to. Every other one acts on the link itself. */
const follows = (name: string): boolean => Object.hasOwn(OPENS, name) || name === 'truncate' || name === 'chdir';
/** A device, a terminal or the kernel's own view of a process: opened for writing, and no file is left. */
const NO_FILE = /^\/dev\/(?:null|zero|full|random|urandom|tty|ptmx|pts\/\d+)$|^\/proc\//;
/** The answers that mean a wall stood there, not that nothing was tried. */
const WALLS = /^-1 (?:EROFS|EACCES|EPERM)\b/;

export function makeTwgTraceReader(d: TwgTraceDeps): TwgTraceReader {
  let bad = false;
  const started = new Set<string>();
  const ended = new Set<string>();
  /** Calls that had not come back when another process's line was written. */
  const held = new Map<string, { name: string; text: string }>();
  /** Each process's working directory: one object for those that share it. */
  const places = new Map<string, { dir: string | null }>();
  /** The links the run made itself. Its slots began empty, so there are no others in them. */
  const links = new Map<string, string>();
  const hosts = new Set<string>();
  const named = new Set<string>();
  const reached = new Set<string>();
  /** The loopback and unspecified addresses that were tried on any port but a resolver's. No answer names one, whatever name it gave it. */
  const here = new Set<string>();
  /** Sockets to a name resolver's port on which no question was read yet, by process and descriptor. */
  const unasked = new Set<string>();
  /** The first process and its threads. */
  const first = new Set<string>();
  let silent = 0;
  let outside = 0;

  const placeOf = (pid: string): { dir: string | null } => {
    let p = places.get(pid);
    if (p === undefined) {
      if (places.size === 0) first.add(pid);
      places.set(pid, p = { dir: places.size === 0 ? d.cwd : null });
    }
    return p;
  };
  /** Where a path leads, through `..` and the run's own links, or null when nothing says where it starts. */
  const resolved = (file: string, base: string | null, last: boolean, hops = 0): string | null => {
    if (!file.startsWith('/') && base === null) return null;
    let at: string[] = [];
    const parts = (file.startsWith('/') ? file : `${base!}/${file}`).split('/');
    for (const [i, part] of parts.entries()) {
      if (part === '' || part === '.') continue;
      if (part === '..') { at.pop(); continue; }
      at.push(part);
      const to = links.get(`/${at.join('/')}`);
      if (to === undefined || (i === parts.length - 1 && !last)) continue;
      const through = hops > 20 ? null : resolved(to, `/${at.slice(0, -1).join('/')}`, true, hops + 1);
      if (through === null) return null;
      at = through.split('/').filter((x) => x !== '');
    }
    return `/${at.join('/')}`;
  };
  const isInside = (pid: string, file: string): boolean =>
    (first.has(pid) && d.own.includes(file)) || d.inside.some((dir) => file === dir || file.startsWith(`${dir}/`));

  /** One whole call. `result` null: it never came back, so what it asked for may have been done. */
  const call = (pid: string, name: string, args: readonly string[], result: string | null): void => {
    const changed = (file: string | null): void => { if (file === null || !(NO_FILE.test(file) || isInside(pid, file))) outside++; };
    const failed = result?.startsWith('-1') ?? false;
    const place = placeOf(pid);
    const pathAt = ([at, from]: readonly [number, number | null]): string | null => {
      const quoted = stringsIn(args[at] ?? '')[0];
      return quoted === undefined ? null : resolved(textOf(quoted), from === null ? place.dir : behind(args[from] ?? ''), follows(name));
    };

    if (/^(?:clone3?|v?fork)$/.test(name)) {
      const child = /^(\d+)/.exec(result ?? '')?.[1];
      if (child === undefined) return;
      started.add(child);
      if (first.has(pid) && args.join().includes('CLONE_THREAD')) first.add(child);
      places.set(child, args.join().includes('CLONE_FS') ? place : { dir: place.dir });
      return;
    }
    if (name === 'chdir' || name === 'fchdir') {
      if (!failed) place.dir = name === 'chdir' ? pathAt([0, null]) : behind(args[0] ?? '');
      return;
    }
    if (failed && !WALLS.test(result!) && (name in CHANGES || name in OPENS)) return;
    if (Object.hasOwn(OPENS, name)) {
      if (name !== 'creat' && !/\bO_(?:WRONLY|RDWR|CREAT|TRUNC|APPEND)\b/.test(args.slice(OPENS[name]![0] + 1).join())) return;
      const went = failed || result === null ? null : behind(result);
      // The descriptor names the file that was opened, whatever links led to it. One with no path (a pipe, an event) is no file.
      if (went !== null) { if (went.startsWith('/')) changed(went); return; }
      changed(pathAt(OPENS[name]!));
      return;
    }
    if (Object.hasOwn(CHANGES, name)) {
      const at = CHANGES[name]!.map(pathAt);
      for (const file of at) changed(file);
      if (name.startsWith('symlink') && !failed && at[0] != null) links.set(at[0], textOf(stringsIn(args[0] ?? '')[0] ?? ''));
      return;
    }
    const socket = `${pid} ${/^\d+/.exec(args[0] ?? '')?.[0] ?? ''}`;
    if (/^(?:connect|sendto|sendmsg|sendmmsg)$/.test(name)) {
      for (const { address, port } of contactsIn(args)) {
        if (address === null) bad = true;
        // Port 53 is a name resolver's: what it is asked is read from the question itself. A socket to it on which none is read, one of the
        // stream kind among them, is a contact this reader cannot name.
        else if (port === 53) {
          if (failed && !result!.startsWith('-1 EINPROGRESS')) continue;
          if (name === 'connect' && unasked.has(socket)) silent++;
          unasked.add(socket);
        } else (onThisMachine(address) ? here : reached).add(address);
      }
    }
    if (/^(?:send|recv)/.test(name) && !failed && !/<TCP/.test(args[0] ?? '')) {
      for (const arg of args) for (const s of stringsIn(arg)) {
        const dns = twgDnsOf(bytesOf(s));
        if (dns === null) continue;
        unasked.delete(socket);
        hosts.add(dns.name);
        for (const a of dns.addresses) named.add(a);
      }
    }
  };

  const whole = (pid: string, name: string, text: string): void => {
    const { args, after } = argsOf(text);
    const result = after === null ? null : /^=\s+(.*)$/.exec(after)?.[1];
    if (result === undefined) { bad = true; return; }
    call(pid, name, args, result === null || result.startsWith('?') ? null : result);
  };

  return {
    line(raw) {
      if (raw.trim() === '') return;
      const m = /^(\d+)\s+(.*)$/.exec(raw);
      if (m === null) { bad = true; return; }
      const [, pid, text] = m as unknown as [string, string, string];
      placeOf(pid);
      started.add(pid);
      if (/^\+\+\+ (?:exited with|killed by|superseded by) .*\+\+\+$/.test(text)) { ended.add(pid); return; }
      if (/^---.*---$/.test(text)) return;
      const back = /^<\.\.\. (\w+) resumed>\s*(.*)$/.exec(text);
      if (back !== null) {
        const was = held.get(pid);
        held.delete(pid);
        // A thread's `execve` comes back under its process's own number.
        if (was?.name === back[1]) whole(pid, was!.name, was!.text + back[2]!);
        else if (!back[1]!.startsWith('execve')) bad = true;
        return;
      }
      const open = /^(\w+)\((.*)$/.exec(text);
      if (open === null) { bad = true; return; }
      const cut = open[2]!.replace(/\s*<unfinished \.\.\.>$/, '');
      if (cut !== open[2]) held.set(pid, { name: open[1]!, text: cut });
      else whole(pid, open[1]!, cut);
    },
    end() {
      // What was asked for and never came back, because its process was killed first.
      for (const [pid, { name, text }] of held) call(pid, name, argsOf(text).args, null);
      held.clear();
      const state = bad || started.size === 0 ? 'unreadable' : [...started].every((p) => ended.has(p)) ? 'complete' : 'ended-early';
      return { state, hosts: [...hosts].sort(), unnamed: [...reached].filter((a) => !named.has(a)).length + here.size + silent + unasked.size, outside };
    },
  };
}
