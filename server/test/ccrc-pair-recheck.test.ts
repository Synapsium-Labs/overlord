import { describe, it, expect } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

// The pairing step's last act (`_pair_recheck`, ccd/ccrc; call 7215). Once both sides are committed it checks the status
// again: an agent that accepts the token ends the step with `paired` (0) and one line on stderr, that the pairing is
// committed and that the console picks it up at the server's next restart. The step restarts nothing: no systemctl runs
// on either box, and the line never says the console is ready. Any other answer prints no such line. The function and the
// answer writer are cut from ccd/ccrc and run alone, with the side readers and the link stubbed and a poisoned systemctl.

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = readFileSync(join(REPO, 'ccd', 'ccrc'), 'utf8');
const cut = (name: string): string => new RegExp('^' + name + '\\(\\) \\{[^\\n]*\\n[\\s\\S]*?\\n\\}\\n', 'm').exec(SOURCE)?.[0] ?? '';
const SUCCESS = /^connect: the pairing is committed on both boxes; the console picks it up at the server's next restart \(ccrc\.service\)$/m;

function recheck(link: string): { code: number | null; stdout: string; stderr: string; systemctl: boolean; record: boolean } {
  const home = mkTmp('pair-recheck-');
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(join(home, '.ccrc', 'pair.pending'), 'a record\n', { mode: 0o600 });
  const bin = join(home, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'systemctl'), '#!/bin/sh\n: > "$HOME/systemctl-ran"\nexit 97\n', { mode: 0o755 });
  const script = join(home, 'run.sh');
  writeFileSync(script, [
    cut('_pair_say'), cut('_pair_recheck'),
    'PAIR_VERB=connect; PAIR_JSON=0; PR_ID=0011223344556677; PR_TOKENFILE=pair.token.0011223344556677',
    'PAIR_PENDING_FILE="$HOME/.ccrc/pair.pending"',
    '_pair_fleet_side() { PFS_STATE=ok; PFS_TOKEN=t-same; PFS_ID=$PR_ID; }',
    '_pair_server_side() { PSS_STATE=ok; PSS_TOKEN=t-same; PSS_ID=$PR_ID; }',
    '_pair_link() { printf "%s\\n" ' + JSON.stringify(link) + '; }',
    '_pair_recheck',
    '',
  ].join('\n'));
  const r = spawnSyncGroup('bash', [script], { encoding: 'utf8', timeout: 30_000, env: { HOME: home, PATH: bin + ':/usr/bin:/bin', LANG: 'C' } });
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', systemctl: existsSync(join(home, 'systemctl-ran')),
    record: existsSync(join(home, '.ccrc', 'pair.pending')) };
}

describe('the pairing step\'s re-check: what it says when the agent accepts, and that it restarts nothing', () => {
  it('the cuts are the functions', () => {
    expect(cut('_pair_recheck')).toContain('_pair_link hello');
    expect(cut('_pair_say')).toContain('exit "$1"');
  });

  it('accepted: paired (0), the record removed, and one line saying the console picks it up at the server\'s next restart', () => {
    const r = recheck('accepted');
    expect([r.code, r.stdout]).toEqual([0, 'paired\n']);
    expect(r.stderr).toMatch(SUCCESS);
    expect(r.stderr.split('\n').filter((l) => l !== '')).toHaveLength(1);
    expect(r.stderr, 'it never says the console is ready').not.toMatch(/console is ready|ready to use|console ready/i);
    expect(r.record).toBe(false);
    expect(r.systemctl, 'no systemctl ran').toBe(false);
  });

  it('refused, no answer or unclassified: no success line, the record kept, and no systemctl', () => {
    for (const [link, code] of [['refused', 11], ['no-answer', 12], ['unclassified', 13]] as const) {
      const r = recheck(link);
      expect(r.code, link).toBe(code);
      expect(r.stderr, link).not.toMatch(SUCCESS);
      expect(r.record, link).toBe(true);
      expect(r.systemctl, link).toBe(false);
    }
  });

  it('nothing in the step runs systemctl or restarts a unit', () => {
    for (const f of ['_pair_fresh', '_pair_resume', '_pair_commit_fleet', '_pair_commit_server', '_pair_recheck', '_pair_abandon', '_pair_handoff']) {
      const body = cut(f);
      expect(body, f).not.toBe('');
      expect(body, f).not.toMatch(/systemctl|launchctl|\brestart\b(?! \(ccrc\.service\))/);
    }
  });
});
