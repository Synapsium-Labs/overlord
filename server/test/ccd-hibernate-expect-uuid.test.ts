import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { generateAccountsSh } from '../../shared/generate.mjs';
import { REGIONS } from '../../shared/hook-helpers.mjs';
import { parseRoster } from '../../shared/roster.js';
import { ghContainedEnv } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

// #5670 positive control for the existing command, before checking a supplied conversation ID.
// Two disposable sleepers stand in for the pane and supervisor. Bash functions simulate the session and service manager.
it('an idle fresh roll without an expected ID restarts exactly once and leaves its transcripts intact', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')!.file);
  const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { LC_ALL: 'C', TZ: 'UTC' } }).trim();
    const at = (name: string): string => path.join(home, name);
    const put = (name: string, text: string, mode = 0o600): void => {
      mkdirSync(path.dirname(at(name)), { recursive: true });
      writeFileSync(at(name), text, { mode });
    };
    const text = (name: string): string => existsSync(at(name)) ? readFileSync(at(name), 'utf8') : '';
    put('.ccrc/accounts.sh', generateAccountsSh(parseRoster({ version: 1, accounts: [
      { id: 'claude', label: 'claude', configDirSuffix: '.claude', exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' },
      { id: 'claude-b', label: 'claude-b', configDirSuffix: '.claude-b', exec: { kind: 'generated' }, homeAble: true, hue: 'blue', telemetry: 'anthropic' },
      { id: 'claude-c', label: 'claude-c', configDirSuffix: '.claude-c', exec: { kind: 'generated' }, homeAble: true, hue: 'green', telemetry: 'anthropic' },
    ] })));
    for (const name of ['claude', 'claude-b', 'claude-c']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
    put('pane', `${'─'.repeat(24)}\n❯ \n${'─'.repeat(24)}\n  ? for shortcuts\n`);
    put('unit', `MainPID=${sup.pid}\nActiveState=active\n`);
    put('stubs.sh', `
      tmux() { echo "tmux $*" >> "$HOME/calls"
        case "$*" in *pane_active*) echo "1 200"; return 0 ;; esac
        case "$*" in *session_attached*) eval "\${ATTACHED:-:}"; echo 0; return 0 ;; esac
        case "\${1:-}" in
          has-session)  [[ "$(grep -E '^tmux (kill|new)-session' "$HOME/calls" | tail -1)" == *kill-session* ]] && { echo "can't find session"; return 1; } ;;
          capture-pane) cat "$HOME/pane" ;;
          list-panes)   echo ${pane.pid} ;;
        esac; return 0; }
      systemctl() { case "$*" in *" show "*) cat "$HOME/unit"; return ;; esac; echo "systemctl $*" >> "$HOME/calls"; }
      launchctl() { case "$*" in print*claude-session*) sed -n 's/^ActiveState=active$/\tstate = running/p; s/^MainPID=/\tpid = /p' "$HOME/unit"; return ;; esac; echo "launchctl $*" >> "$HOME/calls"; }
      sleep() { :; }; _have_systemctl() { return 1; }; _spawn_settle() { return 0; }
    `);
    /** One ccd process: the real source, the stand-ins, then `code`. */
    const sh = (code: string): string => {
      const env = ghContainedEnv(home, {
        HOME: home, PATH: process.env['PATH'] ?? '/usr/bin:/bin', TMPDIR: home, LANG: 'C.UTF-8',
        CCD_SRC: CCD, CCD_CODE: code, CCD_MOUNTINFO: at('mountinfo'), CCD_CHILD_TMPDIR_SUN_MAX: '4096',
        CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid',
      }, { systemd: true, tmux: true, net: true });
      const r = spawnSyncGroup('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"',
      ], { cwd: home, encoding: 'utf8', env, timeout: 30_000 });
      if (r.error) throw r.error;
      expect(r.status, r.stderr).toBe(0);
      return r.stdout.trim();
    };
    const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
    mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
    const stopAt = Date.now() - 7_200_000;
    put(`.claude/sessions/${pane.pid}.json`, JSON.stringify({
      pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1,
    }));
    put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
      bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
    put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
    const transcripts = sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
      _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
      d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; printf %s "$d"`);
    expect(path.dirname(transcripts)).toBe(at('.claude/projects'));
    const message = (id: string) => JSON.stringify({ type: 'message', sessionId: id }) + '\n';
    for (const uuid of [UUID, OTHER]) appendFileSync(path.join(transcripts, uuid + '.jsonl'), message(uuid));
    const before = readdirSync(transcripts).sort();

    const result = sh(`( cmd_hibernate --roll --fresh ${ID} ) 2>&1; echo "rc=$?"`);
    expect(result.split('\n').slice(-2)).toEqual([`rolled ${ID}`, 'rc=0']);
    const next = text(`.cc-sessions/${ID}.uuid`).trim();
    expect(next).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect([UUID, OTHER]).not.toContain(next);
    expect(calls(/^tmux kill-session/)).toHaveLength(1);
    const starts = calls(/^tmux new-session/);
    expect(starts).toHaveLength(1);
    expect(starts[0]).toContain(`--session-id '${next}'`);
    expect(text('.cc-sessions/swap.log')).toContain(`fresh start, uuid ${UUID} -> ${next}`);
    expect(readdirSync(transcripts).sort()).toEqual(before);
    for (const uuid of [UUID, OTHER]) expect(readFileSync(path.join(transcripts, uuid + '.jsonl'), 'utf8')).toBe(message(uuid));
  } finally {
    pane.kill('SIGKILL');
    sup.kill('SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
}, 120_000);
