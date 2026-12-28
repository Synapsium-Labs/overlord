/**
 * `kit-pull` is the operator's (Kit wave 25, task 10): no Claude Code session runs `ccrc testbox-admin kit-pull`,
 * `overlord testbox-admin kit-pull` or the direct script `ccrc-testbox-admin kit-pull`, because a pull writes the package
 * store under `~/.ccrc/kit/`, whose hooks run code. Three layers refuse it, each with its own cases here, and each goes red
 * when its row is removed: the approval classifier (`FORBIDDEN_PATTERNS`), the session hook's arm (`CCD_KITPULL_RE`, on
 * every session, top-level and child alike) and the child deny file (`childDenyRules`). All three are accident guards, as
 * the account arm is: a script file, `bash -c` with an assembled string or another interpreter runs past them.
 * `ccd` and `ovd` have no `testbox-admin` verb, so no row names them. Other subs (`status`, `build-copy`) stay open.
 *
 * Runs `ccd/session-hook.sh` for real in a fixture HOME. Never the live HOME.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { CHILD_DENY_RULES, childDenyRules } from '../../shared/api.js';
import { approvalClass, rootsForChild, type ApprovalCtx } from '../src/coord/approvalguard.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const ID = 'project-a-calm-mesa';

const DENIED = [
  'ccrc testbox-admin kit-pull --source market-a',
  'overlord testbox-admin kit-pull --source market-a',
  '~/.local/bin/ccrc testbox-admin kit-pull',
  '/usr/local/bin/overlord testbox-admin kit-pull',
  'ccrc --json testbox-admin kit-pull',
  'overlord -v testbox-admin --flag kit-pull --source market-a',
  'ccrc-testbox-admin kit-pull',
  '/opt/x/bin/ccrc-testbox-admin --flag kit-pull',
  '~/ccrc/ccd/ccrc-testbox-admin kit-pull',
  'echo ok; ccrc testbox-admin kit-pull',
  'env FOO=1 ccrc testbox-admin kit-pull',
];
const PASSED = [
  'ccrc testbox-admin status',
  'overlord testbox-admin status --json',
  'ccrc testbox-admin build-copy',
  'ccrc-testbox-admin status',
  'ccrc testbox-admin kit-pulled',
  'git commit -m "ccrc testbox-admin kit-pull"',
  'echo ccrc testbox-admin kit-pull',
];

const HOME = '/rig/home';
const WT = `${HOME}/ws/${ID}`;
const classOf = (command: string): string => {
  const roots = rootsForChild({ id: ID, workdir: WT, child: { kind: 'child', runId: 7 } }, HOME);
  if (roots === null) throw new Error('the fixture child row has no roots');
  const ctx: ApprovalCtx = { ...roots, cwd: WT };
  return approvalClass('Bash', { command }, ctx);
};

describe('the approval classifier row', () => {
  it.each(DENIED)('marks %j forbidden', (c) => { expect(classOf(c), c).toBe('forbidden'); });
  it('leaves status, build-copy, a prefix word and a mention alone', () => {
    for (const c of PASSED) expect(classOf(c), c).not.toBe('forbidden');
  });
});

describe('the child deny file row', () => {
  it.each([['default', CHILD_DENY_RULES], ['another upstream id', childDenyRules('lane-a')]] as const)('names every command name and the script (%s)', (_n, rules) => {
    for (const head of ['ccrc', 'overlord']) expect(rules, head).toContain(`Bash(${head} testbox-admin kit-pull:*)`);
    expect(rules).toContain('Bash(ccrc-testbox-admin kit-pull:*)');
  });
  it('names no other testbox-admin sub and no ccd or ovd head', () => {
    for (const r of CHILD_DENY_RULES) {
      if (r.includes('testbox-admin')) expect(r.endsWith('kit-pull:*)'), r).toBe(true);
      expect(r).not.toMatch(/^Bash\((?:ccd|ovd) testbox-admin/);
    }
  });
});

describe('the session hook arm', () => {
  let home: string;
  beforeEach(() => {
    home = mkTmp('ccrc-kitpull-deny-');
    fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    fs.writeFileSync(path.join(home, '.cc-sessions', `${ID}.generation`), GENERATION);
    const bin = path.join(home, 'bin');
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
  });
  afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

  const bash = (command: string, subagent = false): string | null => {
    const r = spawnSync('bash', [HOOK], {
      input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: '/srv/work/project-a',
        ...(subagent ? { agent_id: 'agent-1', agent_type: 'general-purpose' } : {}) }),
      encoding: 'utf8',
      env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
        TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION },
    });
    expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
    expect(r.stderr, 'the hook contract: silent on stderr').toBe('');
    const line = r.stdout.trim();
    if (line === '') return null;
    const j = JSON.parse(line) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } };
    return j.hookSpecificOutput.permissionDecision === 'deny' ? String(j.hookSpecificOutput.permissionDecisionReason) : null;
  };
  const child = (): void => { fs.writeFileSync(path.join(home, '.cc-sessions', `${ID}.child`), '17'); };

  it.each(DENIED)('refuses %j for a top-level session and its subagent', (c) => {
    for (const sub of [false, true]) expect(bash(c, sub), `${c} (subagent ${sub})`).toContain('kit-pull');
  });
  it.each(DENIED)('refuses %j for a child and its subagent', (c) => {
    child();
    for (const sub of [false, true]) expect(bash(c, sub), `${c} (subagent ${sub})`).toContain('kit-pull');
  });
  it.each(PASSED)('passes %j for a top-level session and a child', (c) => {
    expect(bash(c), c).toBeNull();
    child();
    expect(bash(c), c).toBeNull();
  });
});
