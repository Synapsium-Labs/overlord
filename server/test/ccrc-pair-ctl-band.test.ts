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
