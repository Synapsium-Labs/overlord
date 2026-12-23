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
// The addresses this run expects (review F3): each committed side's stored address is checked against them, wss only.
// The stored values are written as a hand-made pairing might hold them, with no default port: equal once normalised.
const AGENT = 'wss://agent-a.example.invalid/agent';
const ORIGIN = 'https://server-a.example.invalid';
const ADDRESS_CUTS = ['_pair_url', '_pair_ipv4', '_pair_ipv6', '_pair_addrs'].map((n) => cut(n));
const ADDRESSES = 'PAIR_AGENT=wss://agent-a.example.invalid:443/agent; PAIR_ORIGIN=https://server-a.example.invalid:443; PAIR_ORIGIN_STATE=configured';

function recheck(link: string): { code: number | null; stdout: string; stderr: string; systemctl: boolean; record: boolean } {
  const home = mkTmp('pair-recheck-');
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(join(home, '.ccrc', 'pair.pending'), 'a record\n', { mode: 0o600 });
  const bin = join(home, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'systemctl'), '#!/bin/sh\n: > "$HOME/systemctl-ran"\nexit 97\n', { mode: 0o755 });
  const script = join(home, 'run.sh');
  writeFileSync(script, [
    cut('_pair_say'), cut('_pair_recheck'), ...ADDRESS_CUTS, ADDRESSES,
    'PAIR_VERB=connect; PAIR_JSON=0; PR_ID=0011223344556677; PR_TOKENFILE=pair.token.0011223344556677',
    'PAIR_PENDING_FILE="$HOME/.ccrc/pair.pending"',
    '_pair_fleet_side() { PFS_STATE=ok; PFS_TOKEN=t-same; PFS_ID=$PR_ID; PFS_URL=' + ORIGIN + '; }',
    '_pair_server_side() { PSS_STATE=ok; PSS_TOKEN=t-same; PSS_ID=$PR_ID; PSS_URL=' + AGENT + '; }',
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

/** The resume (`_pair_resume`) and the re-check, cut and run with the sides given: which commits ran, whether the agent
 *  was shown the token, the answer, and whether the record still stands. */
function step(o: { fleet: string | null; server: string | null; agent?: string; through?: 'resume' | 'recheck' }) {
  const home = mkTmp('pair-addrs-');
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(join(home, '.ccrc', 'pair.pending'), 'a record\n', { mode: 0o600 });
  const script = join(home, 'run.sh');
  // A side reads as given until this step's commit of it, then as committed at the expected address.
  const side = (name: string, p: string, url: string | null, committed: string, at: string): string => name + '() { ' + p + '_STATE=ok; '
    + 'if [ -e "$HOME/committed-' + committed + '" ]; then ' + p + '_TOKEN=t-same; ' + p + '_ID=$PR_ID; ' + p + '_URL=' + at + '; '
    + (url === null ? 'else ' + p + '_TOKEN=""; ' + p + '_ID=""; ' + p + '_URL=""; fi; }'
      : 'else ' + p + '_TOKEN=t-same; ' + p + '_ID=$PR_ID; ' + p + '_URL=' + JSON.stringify(url) + '; fi; }');
  writeFileSync(script, [
    cut('_pair_say'), cut('_pair_recheck'), cut('_pair_resume'), ...ADDRESS_CUTS, ADDRESSES,
    ...(o.agent === undefined ? [] : ['PAIR_AGENT=' + JSON.stringify(o.agent)]),
    'PAIR_VERB=connect; PAIR_JSON=1; PR_ID=0011223344556677; PR_TOKENFILE=pair.token.0011223344556677',
    'PAIR_PENDING_FILE="$HOME/.ccrc/pair.pending"',
    side('_pair_fleet_side', 'PFS', o.fleet, 'fleet', ORIGIN), side('_pair_server_side', 'PSS', o.server, 'server', AGENT),
    '_pair_commit_fleet() { : > "$HOME/committed-fleet"; }', '_pair_commit_server() { : > "$HOME/committed-server"; }',
    '_pair_link() { : > "$HOME/hello"; printf "accepted\\n"; }',
    // The resume runs as _pair_status calls it, after both sides were read; the re-check reads them itself.
    o.through === 'recheck' ? '_pair_recheck' : '_pair_fleet_side; _pair_server_side; _pair_resume',
    '',
  ].join('\n'));
  const r = spawnSyncGroup('bash', [script], { encoding: 'utf8', timeout: 30_000, env: { HOME: home, PATH: '/usr/bin:/bin', LANG: 'C' } });
  const has = (n: string): boolean => existsSync(join(home, n));
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', hello: has('hello'), record: has(join('.ccrc', 'pair.pending')),
    commits: ['fleet', 'server'].filter((s) => has('committed-' + s)) };
}

describe('the pairing step checks each committed side\'s stored address against this run\'s before any write, hello or cleanup (review F3)', () => {
  it('the cuts are the functions', () => {
    expect(cut('_pair_resume')).toContain('_pair_commit_fleet');
    expect(cut('_pair_url')).toContain('PURL=');
  });

  it('CONTROL: stored addresses equal to this run\'s once normalised: the missing side is committed and the step reads paired', () => {
    for (const [fleet, server, commits] of [[ORIGIN, null, ['server']], [null, AGENT, ['fleet']], [null, null, ['fleet', 'server']], [ORIGIN, AGENT, []]] as const) {
      const r = step({ fleet, server });
      expect([r.code, r.stdout], r.stderr).toEqual([0, '{"status":"paired"}\n']);
      expect(r.commits, String(fleet) + ' ' + String(server)).toEqual(commits);
      expect([r.hello, r.record]).toEqual([true, false]);
    }
  });

  it('a resume over a fleet side that names another server origin: 11 naming that key, nothing committed, no hello, the record kept', () => {
    const r = step({ fleet: 'https://server-b.example.invalid', server: null });
    expect([r.code, r.stdout], r.stderr).toEqual([11, '{"status":"mismatch","keys":["CCRC_SERVER_URL"]}\n']);
    expect([r.commits, r.hello, r.record]).toEqual([[], false, true]);
  });

  it('a resume over a server side that names another agent endpoint: 11 naming that key, nothing committed, no hello, the record kept', () => {
    const r = step({ fleet: null, server: 'wss://agent-b.example.invalid/agent' });
    expect([r.code, r.stdout], r.stderr).toEqual([11, '{"status":"mismatch","keys":["CCRC_AGENT_URL"]}\n']);
    expect([r.commits, r.hello, r.record]).toEqual([[], false, true]);
  });

  it('the re-check after both commits: a stored address that differs answers 11 before any hello, and the record is not removed', () => {
    const agent = step({ fleet: ORIGIN, server: 'wss://agent-b.example.invalid/agent', through: 'recheck' });
    expect([agent.code, agent.stdout], agent.stderr).toEqual([11, '{"status":"mismatch","keys":["CCRC_AGENT_URL"]}\n']);
    const both = step({ fleet: 'https://server-b.example.invalid', server: 'wss://agent-b.example.invalid/agent', through: 'recheck' });
    expect([both.code, both.stdout], both.stderr).toEqual([11, '{"status":"mismatch","keys":["CCRC_AGENT_URL","CCRC_SERVER_URL"]}\n']);
    for (const r of [agent, both]) expect([r.hello, r.record]).toEqual([false, true]);
  });

  it('wss only: a ws agent endpoint, even one both sides and this run agree on, answers 13 with no commit, no hello and the record kept', () => {
    const ws = 'ws://agent-a.example.invalid:80/agent';
    for (const through of ['resume', 'recheck'] as const) {
      const r = step({ fleet: through === 'recheck' ? ORIGIN : null, server: ws, agent: ws, through });
      expect([r.code, r.stdout], through + ': ' + r.stderr).toEqual([13, '{"status":"unmeasured"}\n']);
      expect([r.commits, r.hello, r.record], through).toEqual([[], false, true]);
    }
  });
});
