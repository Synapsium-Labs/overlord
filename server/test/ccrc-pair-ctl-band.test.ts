import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkShortTmp } from './tmpHelpers.js';
import { harnessBin } from './ccdWsHelpers.js';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { assertNoRealTool } from './containedTools.js';
import { spawnSyncGroup } from './spawnGroup.js';

// The pairing master's control path, by its length in bytes (host pairing, pair-step; call 7216, interim). The real ssh
// listens first on the path plus a 17-byte temporary suffix, so a master opens only for a path of 90 bytes or fewer
// (measured on Linux). Between 91 and 107 bytes the hand-off still prints its command, with one line before it naming
// the length and the 90-byte limit; above 107 it refuses with 13 and prints no command. The length is counted in bytes,
// a multibyte home included. The 90/91 boundary itself needs a fixture home of 34 bytes, which a test temp root does not
// give; the follow-up's tests PR pins it (call 7217).

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CCRC = join(REPO, 'ccd', 'ccrc');
const HASH = 'c'.repeat(40);
const SUFFIX = '/.ssh/ccrc-pair-' + HASH;
const bytes = (s: string): number => Buffer.byteLength(s, 'utf8');

function snapshot(root: string): string {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      const st = lstatSync(p);
      const sum = st.isFile() ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
      out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), sum].join(' '));
      if (e.isDirectory()) walk(p);
    }
  };
  walk(root);
  return out.sort().join('\n');
}

/** A server box whose home makes the control path `target` bytes long (with one two-byte character in it when
 *  `multibyte`), a locked key, and an ssh stand-in that answers `-G` with that path and refuses the route as a locked
 *  key does. */
function box(target: number, multibyte = false) {
  const base = mkShortTmp('c');   // the short root (control-path spec, section 2.4): a long TMPDIR leaves no room
  const room = target - bytes(SUFFIX) - bytes(base) - 2;   // the separator and one leading letter
  expect(room, 'the fixture base ' + base + ' leaves room for a ' + target + '-byte control path').toBeGreaterThanOrEqual(2);
  const name = 'h' + (multibyte ? '\u00e9' + 'x'.repeat(room - 2) : 'x'.repeat(room));
  const home = join(base, name);
  expect(bytes(home + SUFFIX)).toBe(target);
  mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n', { mode: 0o600 });
  expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', 'pass-a', '-C', 'fixture', '-f', join(home, '.ssh', 'id_ed25519')]).status).toBe(0);
  const bin = harnessBin(home);
  writeFileSync(join(bin, 'ssh'), [
    '#!/usr/bin/env bash',
    'for a in "$@"; do [ "$a" = -G ] && { printf "hostname fleet-a\\nport 22\\ncontrolpath %s\\n" "$HOME' + SUFFIX + '"; exit 0; }; done',
    'cat > /dev/null',
    'echo "fleet-a: Permission denied (publickey)." >&2; exit 255',
    '',
  ].join('\n'), { mode: 0o755 });
  const env = ccrcContainedEnv(home, { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' },
    { managers: true, curl: 'poison' });
  assertNoRealTool(env, home);
  return { home, env };
}

function connect(b: { home: string; env: NodeJS.ProcessEnv }) {
  const before = snapshot(b.home);
  const r = spawnSyncGroup('bash', [CCRC, 'pair', 'connect', 'fleet-a', '--agent-url', 'wss://agent-a.example.invalid/agent'],
    { encoding: 'utf8', env: b.env, input: '', timeout: 60_000 });
  expect(snapshot(b.home), 'nothing written').toBe(before);
  const stderr = r.stderr ?? '';
  return { code: r.status, stdout: r.stdout ?? '', stderr, commands: stderr.split('\n').filter((l) => /^\s*ssh\s/.test(l)),
    lengthLines: stderr.split('\n').filter((l) => /control path/.test(l)) };
}

describe('ccrc pair connect: the pairing control path, by its length in bytes', () => {
  // Two points of the band a test temp root reaches (its own path takes up to about 45 bytes of the 103).
  for (const target of [103, 107]) {
    it(target + ' bytes: the hand-off warns with the length and the 90-byte limit, then prints its one command (14)', () => {
      const r = connect(box(target));
      expect(r.code, r.stderr).toBe(14);
      expect(r.stdout).toBe('');
      expect(r.commands).toHaveLength(1);
      expect(r.lengthLines).toHaveLength(1);
      const w = r.lengthLines[0]!;
      expect(w).toContain(target + ' bytes');
      expect(w).toContain('90 bytes');
      expect(w).toContain('measured on Linux; macOS is measured separately');
      expect(w).toMatch(/home whose path is 34 bytes or shorter/);
      expect(w, 'it advises no change to the key, its passphrase or any credential').not.toMatch(/passphrase|ssh-add|credential|\bkey\b|agent/i);
      expect(r.stderr.indexOf(w), 'the warning comes before the command').toBeLessThan(r.stderr.indexOf(r.commands[0]!));
    });
  }

  it('108 bytes: refused with 13, one line naming the length and the limits, and no command printed', () => {
    const r = connect(box(108));
    expect([r.code, r.stdout]).toEqual([13, 'unmeasured\n']);
    expect(r.commands).toEqual([]);
    expect(r.lengthLines).toHaveLength(1);
    expect(r.lengthLines[0]).toContain('108 bytes');
    expect(r.lengthLines[0]).toContain('90 bytes');
    expect(r.lengthLines[0]).toMatch(/home whose path is 34 bytes or shorter/);
    expect(r.lengthLines[0]).not.toMatch(/passphrase|ssh-add|credential|\bkey\b|agent/i);
  });

  it('a multibyte home is counted in bytes: 108 bytes in 107 characters is refused under a UTF-8 locale', () => {
    const b = box(108, true);
    expect([...(b.home + SUFFIX)].length, 'the fixture is one character shorter than its bytes').toBe(107);
    const r = connect(b);
    expect([r.code, r.stdout]).toEqual([13, 'unmeasured\n']);
    expect(r.lengthLines[0]).toContain('108 bytes');
  });
});

// @promise OVD-S171
it.fails('the control-path limit: on Linux a locked key whose full socket path is exactly 90 bytes hands off (14) with its one command; at 91 bytes the step exits 13 with one standard-error line naming the length, the 90-byte limit and a shorter private home, prints no command, writes nothing, and the re-run answers the same', () => {
  const linux = '#!/bin/sh\ncase "$1" in -m) echo x86_64 ;; *) echo Linux ;; esac\n';
  const at = box(90);
  writeFileSync(join(at.home, '.local', 'bin', 'uname'), linux, { mode: 0o755 });
  const ok = connect(at);
  expect(ok.code, ok.stderr).toBe(14);
  expect(ok.commands).toHaveLength(1);
  const over = box(91);
  writeFileSync(join(over.home, '.local', 'bin', 'uname'), linux, { mode: 0o755 });
  const first = connect(over);
  const again = connect(over);
  for (const r of [first, again]) {
    expect([r.code, r.stdout], r.stderr).toEqual([13, 'unmeasured\n']);
    expect(r.commands, 'no command printed').toEqual([]);
    const said = r.stderr.split('\n').filter((l) => l !== '');
    expect(said, 'one standard-error line').toHaveLength(1);
    expect(said[0]).toContain('91 bytes');
    expect(said[0]).toContain('90 bytes');
    expect(said[0]).toMatch(/home whose path is 34 bytes or shorter/);
    expect(said[0], 'it advises no change to the key, its passphrase or any credential').not.toMatch(/passphrase|ssh-add|credential|\bkey\b|agent/i);
  }
  expect(again.stderr, 'the re-run answers the same').toBe(first.stderr);
});

// @promise OVD-S172
it.fails('the control-path limit counts bytes: homes holding 2-, 3- and 4-byte UTF-8 characters, each path under 90 characters, hand off (14) at a 90-byte socket path and refuse (13) at 91, under a UTF-8 locale and under C', () => {
  const linux = '#!/bin/sh\ncase "$1" in -m) echo x86_64 ;; *) echo Linux ;; esac\n';
  // A server box like the band's own, with a home name that starts with `ch`: two bytes or more of each character
  // fall outside a character count, so every path here is at least two characters shorter than its bytes.
  const rig = (target: number, ch: string) => {
    const base = mkShortTmp('m');
    const room = target - bytes(SUFFIX) - bytes(base) - 1 - bytes(ch);
    expect(room, 'the fixture base ' + base + ' leaves room for a ' + target + '-byte control path').toBeGreaterThanOrEqual(1);
    const home = join(base, ch + 'x'.repeat(room));
    expect(bytes(home + SUFFIX)).toBe(target);
    expect([...(home + SUFFIX)].length, 'the path is under 90 characters').toBeLessThan(90);
    mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', 'pass-a', '-C', 'fixture', '-f', join(home, '.ssh', 'id_ed25519')]).status).toBe(0);
    const bin = harnessBin(home);
    writeFileSync(join(bin, 'ssh'), [
      '#!/usr/bin/env bash',
      'for a in "$@"; do [ "$a" = -G ] && { printf "hostname fleet-a\\nport 22\\ncontrolpath %s\\n" "$HOME' + SUFFIX + '"; exit 0; }; done',
      'cat > /dev/null',
      'echo "fleet-a: Permission denied (publickey)." >&2; exit 255',
      '',
    ].join('\n'), { mode: 0o755 });
    writeFileSync(join(bin, 'uname'), linux, { mode: 0o755 });
    const env = ccrcContainedEnv(home, { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' },
      { managers: true, curl: 'poison' });
    assertNoRealTool(env, home);
    return { home, env };
  };
  for (const ch of ['\u00e9\u00e9', '\u20ac', String.fromCodePoint(0x1f600)]) {
    for (const locale of ['C.UTF-8', 'C']) {
      const at = rig(90, ch);
      const ok = connect({ home: at.home, env: { ...at.env, LANG: locale, LC_ALL: locale } });
      expect(ok.code, bytes([...ch][0]!) + '-byte characters, 90 bytes, ' + locale + ': ' + ok.stderr).toBe(14);
      expect(ok.commands).toHaveLength(1);
      const over = rig(91, ch);
      const no = connect({ home: over.home, env: { ...over.env, LANG: locale, LC_ALL: locale } });
      expect([no.code, no.stdout], bytes([...ch][0]!) + '-byte characters, 91 bytes, ' + locale + ': ' + no.stderr).toEqual([13, 'unmeasured\n']);
      expect(no.commands).toEqual([]);
      expect(no.stderr).toContain('91 bytes');
    }
  }
});

// @promise OVD-S173
it.fails('the control path fails closed: when ssh -G exits non-zero, prints no controlpath line or two, or prints a path holding whitespace, % or ~, or one outside $HOME/.ssh, a locked key exits 13 with one line saying the socket path could not be measured and why, states no length, prints no command and writes nothing', () => {
  const linux = '#!/bin/sh\ncase "$1" in -m) echo x86_64 ;; *) echo Linux ;; esac\n';
  const cases = [
    { why: /exited with status 1/, answer: 'printf "hostname fleet-a\\nport 22\\ncontrolpath %s\\n" "$HOME' + SUFFIX + '"; exit 1' },
    { why: /no controlpath line/, answer: 'printf "hostname fleet-a\\nport 22\\n"; exit 0' },
    { why: /more than one controlpath line/,
      answer: 'printf "hostname fleet-a\\nport 22\\ncontrolpath %s\\ncontrolpath %s\\n" "$HOME' + SUFFIX + '" "$HOME/.ssh/ccrc-pair-' + 'd'.repeat(40) + '"; exit 0' },
    { why: /holds whitespace/, answer: 'printf "hostname fleet-a\\nport 22\\ncontrolpath %s x\\n" "$HOME' + SUFFIX + '"; exit 0' },
    { why: /holds '%'/, answer: 'printf "hostname fleet-a\\nport 22\\ncontrolpath %s\\n" "$HOME/.ssh/ccrc-pair-%C"; exit 0' },
    { why: /holds '~'/, answer: 'printf "hostname fleet-a\\nport 22\\ncontrolpath %s\\n" "~' + SUFFIX + '"; exit 0' },
    { why: /directory is not \$HOME\/\.ssh/, answer: 'printf "hostname fleet-a\\nport 22\\ncontrolpath %s\\n" "$HOME/elsewhere' + SUFFIX + '"; exit 0' },
  ];
  for (const c of cases) {
    const b = box(82);
    writeFileSync(join(b.home, '.local', 'bin', 'uname'), linux, { mode: 0o755 });
    writeFileSync(join(b.home, '.local', 'bin', 'ssh'), [
      '#!/usr/bin/env bash',
      'for a in "$@"; do [ "$a" = -G ] && { ' + c.answer + '; }; done',
      'cat > /dev/null',
      'echo "fleet-a: Permission denied (publickey)." >&2; exit 255',
      '',
    ].join('\n'), { mode: 0o755 });
    const r = connect(b);
    expect([r.code, r.stdout], String(c.why) + ': ' + r.stderr).toEqual([13, 'unmeasured\n']);
    expect(r.commands, String(c.why) + ': no command printed').toEqual([]);
    const said = r.stderr.split('\n').filter((l) => l !== '');
    expect(said, String(c.why) + ': one standard-error line').toHaveLength(1);
    expect(said[0]).toMatch(/socket path could not be measured/);
    expect(said[0]).toMatch(c.why);
    expect(said[0], String(c.why) + ': it states no length').not.toMatch(/\d+ bytes/);
    expect(said[0]).not.toMatch(/passphrase|ssh-add|credential|\bkey\b|agent/i);
  }
});

// @promise OVD-S175
it.fails('a platform with no row in the limit table: a locked key at a short path exits 13 with one line stating the length and that this platform\'s limit is not yet measured, prints no command and writes nothing, and an unknown host key still hands off (14); uname answering an unlisted platform, failing, answering nothing or missing from PATH are each such a platform', () => {
  const farm = mkShortTmp('u');
  const made = spawnSync('bash', ['-c', 'for f in /usr/local/bin/* /usr/bin/* /bin/*; do n=${f##*/}; [ "$n" = uname ] || [ -e "$1/$n" ] || ln -s "$f" "$1/$n"; done', 'farm', farm]);
  expect(made.status, 'a PATH with every tool but uname').toBe(0);
  const answers = [
    { name: 'an unlisted platform', uname: '#!/bin/sh\ncase "$1" in -m) echo x86_64 ;; *) echo Darwin ;; esac\n' },
    { name: 'a uname that fails', uname: '#!/bin/sh\necho "uname: cannot read the system name" >&2\nexit 1\n' },
    { name: 'a uname that answers nothing', uname: '#!/bin/sh\nexit 0\n' },
    { name: 'no uname on PATH', uname: '' },
  ];
  for (const a of answers) {
    for (const unknownHost of [false, true]) {
      const b = box(82);
      const bin = join(b.home, '.local', 'bin');
      if (a.uname !== '') writeFileSync(join(bin, 'uname'), a.uname, { mode: 0o755 });
      const env = a.uname === '' ? { ...b.env, PATH: bin + ':' + farm } : b.env;
      assertNoRealTool(env, b.home);
      expect(spawnSync('/bin/sh', ['-c', 'command -v uname'], { env, encoding: 'utf8' }).stdout.trim(), a.name)
        .toBe(a.uname === '' ? '' : join(bin, 'uname'));
      if (unknownHost) {
        writeFileSync(join(bin, 'ssh'), [
          '#!/usr/bin/env bash',
          'for a in "$@"; do [ "$a" = -G ] && { printf "hostname fleet-a\\nport 22\\ncontrolpath %s\\n" "$HOME' + SUFFIX + '"; exit 0; }; done',
          'cat > /dev/null',
          'echo "No ED25519 host key is known for fleet-a and you have requested strict checking." >&2',
          'echo "Host key verification failed." >&2; exit 255',
          '',
        ].join('\n'), { mode: 0o755 });
        const h = connect({ home: b.home, env });
        expect(h.code, a.name + ', an unknown host key: ' + h.stderr).toBe(14);
        expect(h.commands, a.name + ', an unknown host key: its one command').toHaveLength(1);
        continue;
      }
      const r = connect({ home: b.home, env });
      expect([r.code, r.stdout], a.name + ': ' + r.stderr).toEqual([13, 'unmeasured\n']);
      expect(r.commands, a.name + ': no command printed').toEqual([]);
      const said = r.stderr.split('\n').filter((l) => l !== '');
      expect(said, a.name + ': one standard-error line').toHaveLength(1);
      expect(said[0]).toContain('82 bytes');
      expect(said[0]).toMatch(/not yet measured/);
      expect(said[0]).not.toMatch(/passphrase|ssh-add|credential|\bkey\b|agent/i);
    }
  }
});

// @promise OVD-S174
it.fails('the control-path limit applies only to a pairing master: with the server home over the 90-byte limit, an unknown host key hands off (14) unchanged, a key that opens with no terminal pairs over the step\'s own connection with no pairing master or socket made, and a locked key refuses (13) with no command and nothing written', () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const sockets = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isSocket()) out.push(p);
        else if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out;
  };
  const pki = mkShortTmp('k');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/host"',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host key: ' + minted.stderr).toBe(0);
  const hostPub = peek(join(pki, 'host.pub')).trim().split(' ').slice(0, 2).join(' ');
  const pids: string[] = [];
  // The fleet box's agent, a background node on loopback: it answers ready only to a hello carrying the token committed
  // in the fleet home's agent.env, and notes each connection and its verdict in `seen`.
  const serve = (fleetHome: string) => {
    const dir = mkShortTmp('a');
    const seen = join(dir, 'seen');
    writeFileSync(seen, '');
    const started = spawnSync('bash', ['-c', [
      '"$1" -e "$2" "$3" "$4" "$5" "$6" > "$7/port" 2> "$7/err" < /dev/null &',
      'echo "$!" > "$7/pid"',
      'for i in $(seq 1 200); do [ -s "$7/port" ] && exit 0; sleep 0.05; done',
      'exit 1',
    ].join('\n'), 'agent', nodeBin, [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen, dir],
    { cwd: join(REPO, 'server'), encoding: 'utf8' });
    pids.push(peek(join(dir, 'pid')).trim());
    expect(started.status, 'the stand-in agent listens: ' + peek(join(dir, 'err'))).toBe(0);
    return { port: Number(peek(join(dir, 'port')).trim()), seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  // The fleet box over SSH, recorded: `-G` answers as the real client does, the control path it is given expanded (~ as
  // this home, %C as the hash of this host's name, the destination's host, port 22 and the user); a host key missing
  // from known_hosts or a key with a passphrase stops the call as ssh stops it; otherwise a command runs in the fleet
  // home and scp copies into it. Every call but `-G` leaves its tool and argument list in the record.
  const transport = (rec: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome) + '; PRESENTED=' + JSON.stringify(hostPub),
    'me=${0##*/}',
    'if [[ " $* " == *" -G "* ]]; then',
    '  d=${!#}; host=${d##*@}; if [[ "$d" == *@* ]]; then user=${d%@*}; else user=$(id -un); fi',
    '  cp=""; for a in "$@"; do case "$a" in ControlPath=*) cp=${a#ControlPath=} ;; esac; done',
    '  printf "hostname %s\\nuser %s\\nport 22\\n" "$host" "$user"',
    '  if [ -n "$cp" ] && [ "$cp" != none ]; then',
    '    hc=$(printf "%s%s%s%s" "$(hostname)" "$host" 22 "$user" | sha1sum); hc=${hc%% *}; cp=${cp/#\\~/$HOME}; printf "controlpath %s\\n" "${cp//%C/$hc}"',
    '  else printf "controlpath none\\n"; fi',
    '  exit 0',
    'fi',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" "$@" > "$REC/$n.argv"',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  [ "$h" = fleet-a ] && { printf "%s %s\\n" "$h" "$PRESENTED"; exit 0; }',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) shift 2 ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}',
    '[ "$host" = fleet-a ] || { echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255; }',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$HOME/.ssh/known_hosts" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'fi',
    '[ "$known" = "$PRESENTED" ] || { echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; exit 255; }',
    'if ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    'fi',
    'exit "$rc"',
    '',
  ].join('\n');
  // A server box whose pairing control path, `<home>/.ssh/ccrc-pair-<40 hex>`, is 100 bytes: over the 90-byte limit,
  // under the 108 bytes of a socket's address. Its home pads one directory name under the short root.
  const rig = (o: { known: boolean; locked: boolean }) => {
    const root = mkShortTmp('r');
    const pad = 100 - bytes(root + '/') - bytes(SUFFIX);
    expect(pad, 'the short root ' + root + ' leaves room for a 100-byte control path').toBeGreaterThanOrEqual(1);
    const serverHome = join(root, 'h'.repeat(pad));
    expect(bytes(serverHome + SUFFIX), 'the control path under ' + serverHome).toBe(100);
    const fleetHome = mkShortTmp('f');
    const rec = mkShortTmp('t');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n', { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), o.known ? 'fleet-a ' + hostPub + '\n' : '', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', o.locked ? 'pass-a' : '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    const bin = harnessBin(serverHome);
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) writeFileSync(join(bin, t), transport(rec, fleetHome), { mode: 0o755 });
    writeFileSync(join(bin, 'uname'), '#!/bin/sh\ncase "$1" in -m) echo x86_64 ;; *) echo Linux ;; esac\n', { mode: 0o755 });
    const agent = serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: nodeBin,
      SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen };
  };
  const pair = (b: ReturnType<typeof rig>) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', 'connect', 'fleet-a', '--agent-url', b.url], { encoding: 'utf8', env: b.env, input: '', timeout: 120_000 });
    const stderr = r.stderr ?? '';
    return { code: r.status, stdout: r.stdout ?? '', stderr, commands: stderr.split('\n').filter((l) => /^\s*ssh\s/.test(l)) };
  };
  const argvs = (b: ReturnType<typeof rig>): string[] => Array.from({ length: Number(peek(join(b.rec, 'count')).trim() || '0') },
    (_, i) => peek(join(b.rec, String(i + 1) + '.argv')));
  try {
    // An unknown host key: its hand-off opens no master, so it is handed off at any length, as before.
    const u = rig({ known: false, locked: false });
    const uBefore = snapshot(u.serverHome) + snapshot(u.fleetHome);
    const ru = pair(u);
    expect(ru.code, 'an unknown host key: ' + ru.stderr).toBe(14);
    expect(ru.commands, 'an unknown host key: its one command').toHaveLength(1);
    expect(ru.stderr, 'an unknown host key: no word of the control path').not.toMatch(/control path|socket path/);
    expect(snapshot(u.serverHome) + snapshot(u.fleetHome), 'an unknown host key: nothing written').toBe(uBefore);
    expect(u.seen(), 'an unknown host key: no agent reached').toEqual([]);

    // A key that opens with no terminal: the step pairs over its own connection, and no pairing master or socket is made.
    const k = rig({ known: true, locked: false });
    const rk = pair(k);
    expect([rk.code, rk.stdout], 'a key with no terminal: ' + rk.stderr).toEqual([0, 'paired\n']);
    expect(rk.stderr, 'a key with no terminal: no word of the control path').not.toMatch(/control path|socket path/);
    expect(k.seen(), 'a key with no terminal: the agent took the committed token').toContain('right');
    expect(sockets(k.serverHome), 'a key with no terminal: no socket made').toEqual([]);
    expect(readdirSync(join(k.serverHome, '.ssh')).filter((e) => e.startsWith('ccrc-pair-')), 'a key with no terminal: no pairing master').toEqual([]);
    expect(argvs(k).filter((a) => /ControlMaster=(yes|auto)/i.test(a)), 'a key with no terminal: no call opens a master').toEqual([]);

    // A locked key: its hand-off would open a pairing master, at 100 bytes, so it is refused.
    const l = rig({ known: true, locked: true });
    const lBefore = snapshot(l.serverHome) + snapshot(l.fleetHome);
    const rl = pair(l);
    expect([rl.code, rl.stdout], 'a locked key: ' + rl.stderr).toEqual([13, 'unmeasured\n']);
    expect(rl.commands, 'a locked key: no command printed').toEqual([]);
    const said = rl.stderr.split('\n').filter((x) => x !== '');
    expect(said, 'a locked key: one standard-error line').toHaveLength(1);
    expect(said[0]).toContain('100 bytes');
    expect(said[0]).toContain('90 bytes');
    expect(said[0]).not.toMatch(/passphrase|ssh-add|credential|\bkey\b|agent/i);
    expect(snapshot(l.serverHome) + snapshot(l.fleetHome), 'a locked key: nothing written').toBe(lBefore);
    expect(l.seen(), 'a locked key: no agent reached').toEqual([]);
  } finally {
    for (const p of pids) if (/^\d+$/.test(p)) spawnSync('kill', ['-KILL', p]);
  }
}, 300_000);
