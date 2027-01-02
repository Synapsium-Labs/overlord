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

// @promise OVD-S267
it.fails('a restart that names the conversation an idle session runs ends it and starts one new one', () => {
  // Expected failures for the restart that ends only the conversation that was checked (#5670, host half; spec
  // docs/superpowers/specs/2027-01-01-restart-host-identity-guard-design.md, plan of the same name, slice `restart-identity`).
  // Each case is strict: it stays an expected failure until `ccd hibernate --roll [--fresh] --expect-uuid <uuid> <id>` and the
  // lock on the conversation's name are in ccd/ccd.
  //
  // Every case builds its own fixture HOME and runs the real ccd/ccd in it. tmux and the unit's manager are stand-ins that log
  // what they were asked; every other tool that could leave the HOME answers 97. The pane and the supervisor are real sleeping
  // processes, because their start times are compared.
  //
  // The marker counts ANY failure as the expected one: a thrown fixture fault and a case that ran out of time as well as a failed
  // comparison. So two things are reported beside it, as unhandled rejections, which fail the run even under the marker: a control
  // that does not hold (`must`, for what is true with and without the change), and whatever a case throws that is not a comparison
  // (its `catch`). A case that runs out of time is not reported; its limit is several times what it needs.
  // ccd's path is read from the one list of generated regions that names it.
  // Neutral names throughout (public repository).
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, calls, reg, text };
    };
    const restart = (b: ReturnType<typeof box>, args: string, awake = false) => {
      if (awake) must(b.act(`cmd_keep_awake --session ${ID} --state on`).rc === 0, 'the Overlord is kept awake');
      const r = b.act(`cmd_hibernate --roll --fresh ${args}${ID}`);
      const now = b.reg('uuid') ?? '';
      return { rc: r.rc, said: r.said.split('\n').at(-1), isNew: /^[0-9a-f-]{36}$/.test(now) && now !== UUID && now !== OTHER, kills: b.calls(/^tmux kill-session/).length,
        starts: b.calls(/^tmux new-session/).map((l) => l.includes(`--session-id '${now}'`)), ended: b.text('.cc-sessions/swap.log').includes(`fresh start, uuid ${UUID} -> ${now}`) };
    };
    const once = { rc: 0, said: `rolled ${ID}`, isNew: true, kills: 1, starts: [true], ended: true };
    must(JSON.stringify(restart(box(), '')) === JSON.stringify(once), 'without the flag an idle session restarts once');
    expect(restart(box(), `--expect-uuid ${UUID} `), 'a coordinator').toEqual(once);
    expect(restart(box(), `--expect-uuid ${UUID} `, true), 'an Overlord').toEqual(once);
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise OVD-S268
it.fails('a guarded restart without --fresh wakes the same conversation again and claims no receipt', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, calls, reg, text };
    };
    const restart = (flag: string) => {
      const b = box();
      const r = b.act(`cmd_hibernate --roll ${flag}${ID}`);
      return { rc: r.rc, rolled: r.said.includes(`rolled ${ID}`), claims: /receipt|fresh/.test(`${r.said}${b.text('.cc-sessions/swap.log')}`), name: b.reg('uuid'),
        kills: b.calls(/^tmux kill-session/).length, starts: b.calls(/^tmux new-session/).map((l) => l.includes(`--resume '${UUID}'`)) };
    };
    const woken = { rc: 0, rolled: true, claims: false, name: UUID, kills: 1, starts: [true] };
    must(JSON.stringify(restart('')) === JSON.stringify(woken), 'without the flag the same conversation is resumed');
    expect(restart(`--expect-uuid ${UUID} `)).toEqual(woken);
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise OVD-S269
it.fails('a session that moved to another conversation after the check is refused and left as it was', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      /** Every file of the registry and its journal, less the locks and the name. */
      const registry = (): string[] => readdirSync(at('.cc-sessions'), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && !e.name.startsWith('.conv-') && e.name !== `${ID}.uuid`)
        .map((e) => `${e.name}\n${readFileSync(path.join(e.parentPath, e.name), 'latin1')}`).sort();
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, calls, reg, registry, text };
    };
    /** A refusal names its word, exits 3 and leaves the session, its unit, its journal and its registry entry as they were. */
    const refusal = (b: ReturnType<typeof box>, go: () => { rc: number; said: string }) => {
      const was = b.registry();
      const r = go();
      return { rc: r.rc, word: /^ccd: session-busy: (\S+) — .*; nothing was touched$/m.exec(r.said)?.[1] ?? r.said,
        same: JSON.stringify(b.registry()) === JSON.stringify(was), stopped: b.calls(/kill-session|^systemctl|^launchctl|new-session/), name: b.reg('uuid') };
    };
    const inRegistry = `printf '%s' ${OTHER} > "$REG/${ID}.uuid"`;
    const inProcess = `printf '%s' '${record({ sessionId: OTHER })}' > "$HOME/.claude/sessions/${pane.pid}.json"`;
    // The last question before the stop: whether a terminal is attached. The session moves while it is answered.
    const during = (change: string): string => `ATTACHED=${JSON.stringify(change).replace(/\$/g, '\\$')};`;
    const ended = box();
    must(ended.act(`cmd_hibernate --roll --fresh ${ID}`, during(inRegistry)).rc === 0 && ended.text('.cc-sessions/swap.log').includes(`fresh start, uuid ${OTHER} -> `),
      'without the flag the same move ends the conversation nobody checked');
    const guarded = `cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`;
    // The account pick is the last step before the journal row: what moves there is still seen.
    for (const { what, stubs } of [{ what: 'after the check', stubs: during }, { what: 'at the account pick', stubs: (change: string) => before('_fresh_pick_to', change) }]) {
      for (const overlord of [false, true]) {
        for (const { where, change, name, runs } of [{ where: 'the registry', change: inRegistry, name: OTHER, runs: UUID }, { where: 'the live process', change: inProcess, name: UUID, runs: OTHER }]) {
          const b = box();
          if (overlord) must(b.act(`cmd_keep_awake --session ${ID} --state on`).rc === 0, 'the Overlord is kept awake');
          expect({ ...refusal(b, () => b.act(guarded, stubs(change))), runs: b.text(`.claude/sessions/${pane.pid}.json`).includes(runs) }, `${where}, ${what}, ${overlord ? 'an Overlord' : 'a coordinator'}`)
            .toEqual({ rc: 3, word: 'other-conversation', same: true, stopped: [], name, runs: true });
        }
      }
    }
    // Another command moves the session to another account at the pick: that account has no record of the live process.
    const swapped = box();
    const less = (rows: string[]): string[] => rows.filter((row) => !row.startsWith(`${ID}.wrapper\n`));
    const was = less(swapped.registry());
    const r = swapped.act(guarded, before('_fresh_pick_to', `printf '%s' claude-b > "$REG/${ID}.wrapper"`));
    expect({ rc: r.rc, word: /^ccd: session-busy: (\S+) — .*; nothing was touched$/m.exec(r.said)?.[1] ?? r.said, rows: less(swapped.registry()), stopped: swapped.calls(/kill-session|^systemctl|^launchctl|new-session/),
      name: swapped.reg('uuid'), account: swapped.reg('wrapper') }, 'the account, at the account pick')
      .toEqual({ rc: 3, word: 'conversation-unread', rows: was, stopped: [], name: UUID, account: 'claude-b' });
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise OVD-S270
it.fails('a live record that is not shown to be the running process\'s own refuses the restart as unread', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      /** Every file of the registry and its journal, less the locks and the name. */
      const registry = (): string[] => readdirSync(at('.cc-sessions'), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && !e.name.startsWith('.conv-') && e.name !== `${ID}.uuid`)
        .map((e) => `${e.name}\n${readFileSync(path.join(e.parentPath, e.name), 'latin1')}`).sort();
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, calls, put, reg, registry };
    };
    /** A refusal names its word, exits 3 and leaves the session, its unit, its journal and its registry entry as they were. */
    const refusal = (b: ReturnType<typeof box>, go: () => { rc: number; said: string }) => {
      const was = b.registry();
      const r = go();
      return { rc: r.rc, word: /^ccd: session-busy: (\S+) — .*; nothing was touched$/m.exec(r.said)?.[1] ?? r.said,
        same: JSON.stringify(b.registry()) === JSON.stringify(was), stopped: b.calls(/kill-session|^systemctl|^launchctl|new-session/), name: b.reg('uuid') };
    };
    // An earlier build wrote what ps prints. Either form names one start of that pid.
    const printed = execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pane.pid}`], { encoding: 'utf8' }).trim();
    const records = [
      ['another process', record({ pid: (pane.pid ?? 0) + 1 })], ['an older start', record({ procStart: '1' })], ['an older start, as ps prints it', record({ procStart: 'Thu Jan  1 00:00:00 2026' })],
      ['the right start, as a number', record({ procStart: Number(startOf(pane.pid)) })], ['no start', record({ procStart: undefined })], ['cut short', record().slice(0, -1)],
    ].map(([what, text]) => ({ what, text: text ?? '' }));
    for (const { what, text } of records) {
      const b = box();
      b.put(`.claude/sessions/${pane.pid}.json`, text);
      must(b.act(`cmd_hibernate --roll --fresh ${ID}`).rc === 0, `${what}: without the flag the session is stopped and started all the same`);
      const g = box();
      g.put(`.claude/sessions/${pane.pid}.json`, text);
      expect(refusal(g, () => g.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`)), what)
        .toEqual({ rc: 3, word: 'conversation-unread', same: true, stopped: [], name: UUID });
    }
    for (const procStart of [startOf(pane.pid), printed]) {
      const b = box();
      b.put(`.claude/sessions/${pane.pid}.json`, record({ procStart }));
      expect(b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`).rc, `its own start, ${procStart}`).toBe(0);
    }
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 180_000);

// @promise OVD-S271
it.fails('a guarded restart is refused as locked while another process holds the conversation\'s lock', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      /** Every file of the registry and its journal, less the locks and the name. */
      const registry = (): string[] => readdirSync(at('.cc-sessions'), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && !e.name.startsWith('.conv-') && e.name !== `${ID}.uuid`)
        .map((e) => `${e.name}\n${readFileSync(path.join(e.parentPath, e.name), 'latin1')}`).sort();
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, at, calls, reg, registry, sh };
    };
    /** A refusal names its word, exits 3 and leaves the session, its unit, its journal and its registry entry as they were. */
    const refusal = (b: ReturnType<typeof box>, go: () => { rc: number; said: string }) => {
      const was = b.registry();
      const r = go();
      return { rc: r.rc, word: /^ccd: session-busy: (\S+) — .*; nothing was touched$/m.exec(r.said)?.[1] ?? r.said,
        same: JSON.stringify(b.registry()) === JSON.stringify(was), stopped: b.calls(/kill-session|^systemctl|^launchctl|new-session/), name: b.reg('uuid') };
    };
    const b = box();
    const holder = spawn('bash', ['-c', 'exec 9>>"$1"; flock -n 9 && : > "$2"; exec sleep 600', '_', b.at(`.cc-sessions/.conv-${ID}.lock`), b.at('holding')], { stdio: 'ignore',
        env: ghContainedEnv(b.at('.'), { HOME: b.at('.'), PATH: hostPath }, { systemd: true, tmux: true }) });
    try {
      b.sh('for i in {1..500}; do [[ -e "$HOME/holding" ]] && break; /bin/sleep 0.02; done');
      must(existsSync(b.at('holding')), 'the other process has the lock');
      expect(refusal(b, () => b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`, 'CONV_LOCK_WAIT=1;')))
        .toEqual({ rc: 3, word: 'conversation-locked', same: true, stopped: [], name: UUID });
    } finally { holder.kill('SIGKILL'); }
    expect(b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`).rc, 'once it is free').toBe(0);
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise OVD-S272
it.fails('a session whose supervisor is not shown to run the updated code is refused as locked', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      /** Every file of the registry and its journal, less the locks and the name. */
      const registry = (): string[] => readdirSync(at('.cc-sessions'), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && !e.name.startsWith('.conv-') && e.name !== `${ID}.uuid`)
        .map((e) => `${e.name}\n${readFileSync(path.join(e.parentPath, e.name), 'latin1')}`).sort();
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, at, calls, put, reg, registry, sh, text };
    };
    /** A refusal names its word, exits 3 and leaves the session, its unit, its journal and its registry entry as they were. */
    const refusal = (b: ReturnType<typeof box>, go: () => { rc: number; said: string }) => {
      const was = b.registry();
      const r = go();
      return { rc: r.rc, word: /^ccd: session-busy: (\S+) — .*; nothing was touched$/m.exec(r.said)?.[1] ?? r.said,
        same: JSON.stringify(b.registry()) === JSON.stringify(was), stopped: b.calls(/kill-session|^systemctl|^launchctl|new-session/), name: b.reg('uuid') };
    };
    const supconv = `.cc-sessions/${ID}.supconv`;
    const idle = 'MainPID=0\nActiveState=inactive\n';
    const cases = [
      { what: 'a supervisor from before the update', set: (b: ReturnType<typeof box>) => { rmSync(b.at(supconv)); } },
      { what: 'no supervisor', set: (b: ReturnType<typeof box>) => { rmSync(b.at(supconv)); b.put('unit', idle); } },
      { what: 'no supervisor, and an old record', set: (b: ReturnType<typeof box>) => { b.put('unit', idle); } },
      { what: 'a record of a later process with that pid', set: (b: ReturnType<typeof box>) => { b.put(supconv, `${sup.pid} 1`); } },
      { what: 'a record of a process that is not the unit\'s', set: (b: ReturnType<typeof box>) => { b.put(supconv, `${pane.pid} ${startOf(pane.pid)}`); } },
      { what: 'the recorded supervisor, of a unit that is stopping', set: (b: ReturnType<typeof box>) => { b.put('unit', `MainPID=${sup.pid}\nActiveState=deactivating\n`); } },
      { what: 'a service manager that does not answer', set: (b: ReturnType<typeof box>) => { rmSync(b.at('unit')); } },
    ];
    const plain = box();
    rmSync(plain.at(supconv));
    must(plain.act(`cmd_hibernate --roll --fresh ${ID}`).rc === 0, 'a restart without the flag does not ask');
    for (const { what, set } of cases) {
      const b = box();
      set(b);
      expect(refusal(b, () => b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`)), what)
        .toEqual({ rc: 3, word: 'conversation-locked', same: true, stopped: [], name: UUID });
    }
    expect(box().act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`).rc, 'a supervisor that is shown').toBe(0);
    // The real `ccd supervise` writes the record. Its first wait between two ticks never ends: the process becomes a sleep, with the same pid and start time.
    const b = box();
    rmSync(b.at(supconv));
    const real = b.sh(`src="$src" bash -c 'source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; sleep() { : > "$HOME/ticked"; exec /bin/sleep 900; }; cmd_supervise ${ID}' > "$HOME/supervisor" 2>&1 < /dev/null & echo $!`);
    try {
      b.sh('for i in {1..1000}; do [[ -e "$HOME/ticked" ]] && break; /bin/sleep 0.02; done');
      must(existsSync(b.at('ticked')), `the real supervisor ran a tick: ${b.text('supervisor')}`);
      b.put('unit', `MainPID=${real}\nActiveState=active\n`);
      const r = b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`);
      expect({ rc: r.rc, said: r.said.split('\n').at(-1) }, 'a supervisor that recorded itself').toEqual({ rc: 0, said: `rolled ${ID}` });
    } finally { b.sh(`kill -9 ${real} || :`); }
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise OVD-S277
it.fails('a writer that was delayed while it read, or that has no lock, never writes the name', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const NEWER = 'c0000000-0000-4000-8000-000000000003';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER} ${NEWER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { at, reg, sh };
    };
    const name = (uuid: string): string => `printf '%s' ${uuid} > "$REG/${ID}.uuid"`;
    const pick = (to: string): string => `printf '%s\\n' '${JSON.stringify({ type: 'continued-in', sessionId: UUID, continuedInSessionId: to })}' > "$(cat "$HOME/transcripts")/${UUID}.jsonl"`;
    const worker = (uuid: string): string => `printf '{"pid":%s,"sessionId":"${uuid}","kind":"bg","jobId":"a0000000"}' "$$" > "$HOME/.claude/sessions/$$.json"`;
    /** What another process does once, right after this one read its source with `fn` and before it goes on. */
    const late = (fn: string, real: string, when: string, change: string): string =>
      `${real} ${fn}() { late_read "$@"; local w=$?; [[ ${when} || -e "$HOME/late" ]] || { : > "$HOME/late"; ${change}; }; return "$w"; };`;
    const ofFunction = (fn: string): string => `eval "$(declare -f ${fn} | sed '1s/^${fn}/late_read/')";`;
    const shown = (uuid: string): string => `printf '%s' '${record({ sessionId: uuid })}' > "$HOME/.claude/sessions/${pane.pid}.json"`;
    /** The name moves on; or the name stands and the file it was read from names a newer one, is emptied, or is gone. */
    const changes = (file: string, newer: string) => [{ change: name(NEWER), stands: NEWER }, { change: newer, stands: UUID }, { change: `: > ${file}`, stands: UUID }, { change: `rm -f ${file}`, stands: UUID }];
    const follow = `_follow_continued_in ${ID} "$HOME/.claude"`;
    const ticks = [
      { what: 'the pane', seed: shown(OTHER), tick: `_sync_uuid ${ID}`, keeps: 'KEPT\n',
        delay: (change: string) => late('grep', 'late_read() { command grep "$@"; };', '"$*" != *sessionId*', change), moves: changes(`"$HOME/.claude/sessions/${pane.pid}.json"`, shown(NEWER)) },
      { what: 'a background worker', seed: `${worker(OTHER)}; _CI_BG[${ID}]="$$ a0000000"`, tick: `_ci_bg_follow ${ID} "$HOME/.claude"`, keeps: '',
        delay: (change: string) => late('_ci_walk_has', ofFunction('_ci_walk_has'), '1 == 0', change), moves: changes('"$HOME/.claude/sessions/$$.json"', worker(NEWER)) },
      { what: 'the transcript', seed: pick(OTHER), tick: `${follow}; ${follow}`, keeps: '',
        delay: (change: string) => late('_continued_in_of', ofFunction('_continued_in_of'), '1 == 0', change), moves: changes(`"$(cat "$HOME/transcripts")/${UUID}.jsonl"`, pick(NEWER)) },
    ];
    const says = (when: string): string => `echo "${when} $(cat "$REG/${ID}.uuid")"`;
    /** Run `code` while another process holds the session's lock. `free` in it ends that process and waits until the lock is free. */
    const held = (b: ReturnType<typeof box>, code: string): string => {
      const holder = spawn('bash', ['-c', 'exec 9>>"$1"; flock -n 9 && : > "$2"; exec sleep 600', '_', b.at(`.cc-sessions/.conv-${ID}.lock`), b.at('holding')], { stdio: 'ignore',
        env: ghContainedEnv(b.at('.'), { HOME: b.at('.'), PATH: hostPath }, { systemd: true, tmux: true }) });
      try {
        b.sh('for i in {1..500}; do [[ -e "$HOME/holding" ]] && break; /bin/sleep 0.02; done');
        must(existsSync(b.at('holding')), 'the other process has the lock');
        return b.sh(`free() { kill -9 ${holder.pid}; for i in {1..500}; do ( exec 9>>"$REG/.conv-${ID}.lock"; flock -n 9 ) && break; /bin/sleep 0.02; done; }; id=${ID}; CONV_WRITE_WAIT=1; ${code}`);
      } finally { holder.kill('SIGKILL'); }
    };
    // A hop that is pending: the transcript names a successor that is not written yet.
    const other = `"$(cat "$HOME/transcripts")/${OTHER}.jsonl"`;
    const aged = `touch -t 202601010000 "$(cat "$HOME/transcripts")/${UUID}.jsonl"`;
    const pending = `rm -f ${other}; ${pick(OTHER)}; ${aged}; ${follow}; ${follow}; ${says('pending')}`;
    const appears = `printf '{"type":"message"}\\n' > ${other}`;
    for (const { what, seed, tick, keeps, delay, moves } of ticks) {
      const run = (change: string) => {
        const b = box();
        const said = b.sh(`id=${ID}; ${before('_operator_choice_promote', 'echo KEPT')} ${seed}; ${delay(change)} ${tick}`);
        must(existsSync(b.at('late')), `${what}: the tick was delayed after its read`);
        return { name: b.reg('uuid'), said };
      };
      must(JSON.stringify(run(':')) === JSON.stringify({ name: OTHER, said: keeps.trim() }), `${what}: a delayed tick with nothing moved writes`);
      for (const { change, stands } of moves) expect(run(change), `${what}: ${change}`).toEqual({ name: stands, said: '' });
      // No writer writes without the lock: a tick does not wait for it, and the first one after it is free writes.
      expect(held(box(), `${before('_operator_choice_promote', 'echo KEPT')} ${seed}; ${tick}; ${says('held')}; free; ${tick}; ${says('free')}`), `${what}: the lock is another process's`)
        .toBe(`held ${UUID}\n${keeps}free ${OTHER}`);
    }
    // The transcript is replaced by one of the same size and time that names another successor, before the first one appears.
    const replaced = (change: string): string => box().sh(`id=${ID}; ${pending}; ${change}; ${aged}; ${appears}; ${follow}; ${says('first')}; ${follow}; ${follow}; ${follow}; ${says('next')}`);
    must(replaced(':') === `pending ${UUID}\nfirst ${OTHER}\nnext ${OTHER}`, 'a pending hop with nothing moved is followed once its successor appears');
    expect(replaced(pick(NEWER)), 'a pending hop whose transcript was replaced').toBe(`pending ${UUID}\nfirst ${UUID}\nnext ${NEWER}`);
    // The same pending hop, followed by a spawn: with no lock it resumes the id it found, and writes no name.
    const spawned = `_ci_resume_follow ${ID} "$HOME/.claude" 2>> "$HOME/warned"; echo "resumes $_CI_END"`;
    const spawning = box();
    expect(held(spawning,`${pending}; ${appears}; ${spawned}; ${says('held')}; free; ${spawned}; ${says('free')}`), 'a spawn, while the lock is another process\'s')
      .toBe(`pending ${UUID}\nresumes ${OTHER}\nheld ${UUID}\nresumes ${OTHER}\nfree ${OTHER}`);
    expect(spawning.sh('cat "$HOME/warned"'), 'and it warns').toContain('warn');
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 240_000);

// @promise OVD-S273
it.fails('a restart whose name moved on after the start claims neither success nor a put-back', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, at, calls, reg, sh, text };
    };
    /** What the answer may not change, and how far the calls and the log had got, when the wake ended. */
    const kept = ['wrapper', 'fresh', 'woke', 'hibernated'];
    const then = `for f in ${kept.join(' ')}; do echo "$f=$(cat "$REG/${ID}.$f" 2>/dev/null)"; done > "$HOME/then"; cp "$HOME/calls" "$HOME/calls-then"; cp "$REG/swap.log" "$HOME/log-then"`;
    /** A wake that leaves no receipt, answers `rc`, and meanwhile sees `change`. */
    const wake = (change: string, rc: number): string => `cmd_ensure() { rm -f "$REG/$1.hibernated"; echo late > "$REG/$1.woke"; ${change}; ${then}; return ${rc}; };`;
    /** The unknown answer: no success, no put-back, and only a guarded caller is told never to try again. */
    const unknown = (said: string) => ({ rolled: /^rolled /m.test(said), back: /roll-fresh-unproven|roll-wake-failed|is back to|put back to sleep/.test(said),
      word: /^ccd: (roll-[a-z-]+) — /m.exec(said)?.[1] ?? said });
    const moved = `printf '%s' ${OTHER} > "$REG/${ID}.uuid"`;
    const removed = `rm -f "$REG/${ID}.uuid"`;
    /** Another process takes the session's lock and keeps it. */
    const locked = `( exec 9>>"$REG/.conv-${ID}.lock"; flock -n 9 || exit; echo "$BASHPID" > "$HOME/holder"; exec /bin/sleep 90 ) > /dev/null 2>&1 < /dev/null &
      for i in {1..500}; do [[ -s "$HOME/holder" ]] && break; /bin/sleep 0.02; done`;
    const account = 'CONV_WRITE_WAIT=1; _fresh_pick_to() { printf -v "$1" %s claude-b; FRESH_PICK_STEP=move; };';
    // The real wake and spawn: the settle runs once the spawn has left its receipt.
    const real = (change: string): string => `_spawn_settle() { [[ "$(cat "$REG/${ID}.fresh")" == "used $(cat "$REG/${ID}.uuid")" ]] && echo yes >> "$HOME/receipt"; ${change}; return 0; };
      eval "$(declare -f cmd_ensure | sed '1s/^cmd_ensure/real_cmd_ensure/')"; cmd_ensure() { real_cmd_ensure "$@"; local w=$?; ${then}; return "$w"; };`;
    /** The name moves directly before the new id is written: once the fresh marker, which is written first, is there. */
    const early = `eval "$(declare -f _reg_set | sed '1s/^_reg_set/real__reg_set/')"; _reg_set() { real__reg_set "$@" || return; [[ "$2" != fresh ]] || { ${moved}; ${then}; }; }; cmd_ensure() { echo "tmux new-session, by a wake" >> "$HOME/calls"; };`;
    const steady = box();
    must(steady.act(`cmd_hibernate --roll --fresh ${ID}`, `${account} ${real(':')}`).rc === 0 && steady.text('receipt') === 'yes\n', 'an unmoved name is success, after a true receipt');
    const rows = [
      { what: 'moved after a true receipt', stubs: real(moved), starts: 1, name: 'another' }, { what: 'moved with no receipt', stubs: wake(moved, 0), starts: 0, name: 'another' },
      { what: 'moved after a failed wake', stubs: wake(moved, 1), starts: 0, name: 'another' }, { what: 'moved before the new id was written', stubs: early, starts: 0, name: 'another' },
      { what: 'removed with no receipt', stubs: wake(removed, 0), starts: 0, name: 'none' }, { what: 'removed after a failed wake', stubs: wake(removed, 1), starts: 0, name: 'none' },
      { what: 'locked after a true receipt', stubs: real(locked), starts: 1, name: 'the new one' }, { what: 'locked after a failed wake', stubs: wake(locked, 1), starts: 0, name: 'the new one' },
    ];
    for (const { flag, rc, word } of [{ flag: '', rc: 5, word: 'roll-wake-unrestored' }, { flag: `--expect-uuid ${UUID} `, rc: 8, word: 'roll-name-unowned' }]) {
      const causes: { journal: string; log: string }[] = [];
      for (const { what, stubs, starts, name } of rows) {
        const b = box();
        const r = b.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, `${account} ${stubs}`);
        b.sh('[[ ! -s "$HOME/holder" ]] || kill -9 "$(cat "$HOME/holder")" || :');
        const uuid = b.reg('uuid');
        const journal = readdirSync(b.at('.cc-sessions/.lifecycle')).filter((f) => f.startsWith('journal-')).flatMap((f) => b.text(`.cc-sessions/.lifecycle/${f}`).trim().split('\n'))
          .map((l) => JSON.parse(l) as { act: string; outcome: string; refusal?: string; detail?: string }).filter((e) => e.act === 'hibernate');
        // What the answer adds to the log. The line with the result of the restart's own writes comes before the wake.
        const log = b.text('.cc-sessions/swap.log').slice(b.text('log-then').length).split('\n').filter((l) => l !== '' && !l.includes('fresh start writes rc'));
        if (what.endsWith('after a failed wake')) causes.push({ journal: journal.at(-1)?.detail ?? '', log: log.join('\n').replace(/^\S+ \S+ /, '') });
        expect({ rc: r.rc, ...unknown(r.said), name: uuid === OTHER ? 'another' : uuid === null ? 'none' : uuid === UUID ? 'the old one' : 'the new one',
          starts: b.calls(/^tmux new-session/).length, kills: b.calls(/^tmux kill-session/).length, kept: kept.map((f) => `${f}=${b.reg(f) ?? ''}`).join('\n'),
          stops: b.text('calls').slice(b.text('calls-then').length).split('\n').filter((l) => /kill-session|disable|stop|bootout/.test(l)),
          journal: journal.map((e) => `${e.outcome} ${e.refusal ?? ''}`.trim()), logged: log.map((l) => l.includes(`hibernate ${ID}: `)), logsBack: /back to/.test(log.join('\n')) },
          `${what}, ${flag}`).toEqual({ rc, rolled: false, back: false, word, name, starts, kills: 1, kept: b.text('then').trim(), stops: [],
          journal: ['done', 'failed roll-name-unowned'], logged: [true], logsBack: false });
      }
      // Both name the cause: a name that moved, one that is gone and one that is locked do not read the same.
      expect([new Set(causes.map((c) => c.journal)).size, new Set(causes.map((c) => c.log)).size], `three causes, ${flag}`).toEqual([3, 3]);
    }
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 360_000);

// @promise OVD-S274
it.fails('a put-back that cannot be read back is never reported as one', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, at, reg };
    };
    /** A wake that answers as `end` says and leaves no receipt. */
    const wake = (end: string): string => `cmd_ensure() { rm -f "$REG/$1.hibernated"; echo late > "$REG/$1.woke"; ${end}; };`;
    /** The unknown answer: no success, no put-back, and only a guarded caller is told never to try again. */
    const unknown = (said: string) => ({ rolled: /^rolled /m.test(said), back: /roll-fresh-unproven|roll-wake-failed|is back to|put back to sleep/.test(said),
      word: /^ccd: (roll-[a-z-]+) — /m.exec(said)?.[1] ?? said });
    const account = '_fresh_pick_to() { printf -v "$1" %s claude-b; FRESH_PICK_STEP=move; };';
    /** The write of `value` into `field` does nothing, and answers `rc`. */
    const lost = (field: string, value: string, rc: number): string => before('_reg_set', `[[ "$2" != ${field} || "$3" != ${value} || ! -e "$HOME/woken" ]] || return ${rc}`);
    const run = (flag: string, end: number, fault: string) => {
      const b = box();
      const r = b.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, `${account} ${wake(`: > "$HOME/woken"; return ${end}`)} ${fault}`);
      return { rc: r.rc, ...unknown(r.said), names: [b.reg('uuid') === UUID, b.reg('wrapper')] };
    };
    must(run('', 0, '').rc === 7 && run('', 1, '').rc === 4, 'with every write kept, the old name is back');
    /** After the wake was asked for, the sleep marker's write does nothing, and answers `rc`. */
    const sleepless = (rc: number): string => before('_reg_set', `[[ "$2" != hibernated || ! -e "$HOME/woken" ]] || return ${rc}`);
    // Another command moves the account to a third one while the session cannot be put back to sleep: that choice stands. Before
    // the wake, the fresh marker and the second sleep marker cannot be written, and the registry still names the old conversation.
    const third = `printf '%s' claude-c > "$REG/${ID}.wrapper"`;
    const chosen = (flag: string, when: string, change: string) => {
      const b = box();
      const stubs = when === 'before the wake'
        ? `${wake(': > "$HOME/woken"; return 0')} ${before('_reg_set', `[[ "$2" != hibernated || ! -e "$HOME/marker" ]] || return 1; [[ "$2" != fresh ]] || { : > "$HOME/marker"; ${change}; return 1; }`)}`
        : `${wake(`: > "$HOME/woken"; ${change}; return 1`)} ${sleepless(1)}`;
      const r = b.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, `${account} ${stubs}`);
      return `exit ${r.rc}, ${existsSync(b.at('woken')) ? 'woken' : 'not woken'}, ${b.reg('uuid') === UUID ? 'the old name' : 'the new name'}, ${b.reg('wrapper')}`;
    };
    must(chosen('', 'before the wake', ':') === 'exit 5, not woken, the old name, claude', 'before the wake, an account nobody moved goes back');
    must(chosen('', 'after the wake', ':') === 'exit 5, woken, the new name, claude-b', 'after the wake, an account nobody moved stays with the new conversation');
    must(chosen('', 'after the wake', third) === 'exit 5, woken, the new name, claude-c', 'after the wake, a third account stands');
    for (const { flag, rc } of [{ flag: '', rc: 5 }, { flag: `--expect-uuid ${UUID} `, rc: 8 }]) {
      expect(chosen(flag, 'before the wake', third), `a third account, before the wake, ${flag}`).toBe(`exit ${rc}, not woken, the old name, claude-c`);
      expect(chosen(flag, 'before the wake', ':'), `the account nobody moved, before the wake, ${flag}`).toBe(`exit ${rc}, not woken, the old name, claude`);
      expect(chosen(flag, 'after the wake', third), `a third account, after the wake, ${flag}`).toBe(`exit ${rc}, woken, the new name, claude-c`);
      expect(chosen(flag, 'after the wake', ':'), `the account nobody moved, after the wake, ${flag}`).toBe(`exit ${rc}, woken, the new name, claude-b`);
    }
    for (const { flag, rc, word } of [{ flag: '', rc: 5, word: 'roll-wake-unrestored' }, { flag: `--expect-uuid ${UUID} `, rc: 8, word: 'roll-name-unowned' }]) {
      for (const end of [0, 1]) {
        for (const answer of [0, 1]) {
          expect(run(flag, end, lost('uuid', UUID, answer)), `the name, wake ${end}, write ${answer}, ${flag}`).toMatchObject({ rc, rolled: false, back: false, word });
          expect(run(flag, end, lost('wrapper', 'claude', answer)), `the account, wake ${end}, write ${answer}, ${flag}`).toMatchObject({ rc, rolled: false, back: false, word });
        }
      }
      for (const answer of [0, 1]) expect(run(flag, 1, sleepless(answer)), `the sleep, write ${answer}, ${flag}`).toMatchObject({ rc, rolled: false, back: false, word });
    }
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 480_000);

// @promise OVD-S275
it.fails('a start with no receipt puts the old name back, does not say that it runs, and can be tried again', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, at, reg, sh };
    };
    /** A wake that answers as `end` says and leaves no receipt. */
    const wake = (end: string): string => `cmd_ensure() { rm -f "$REG/$1.hibernated"; echo late > "$REG/$1.woke"; ${end}; };`;
    const run = (flag: string) => {
      const b = box();
      const r = b.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, wake('return 0'));
      return { b, got: { rc: r.rc, word: /^ccd: (roll-[a-z-]+) — /m.exec(r.said)?.[1] ?? r.said, back: r.said.includes(`its uuid is back to ${UUID}`), runs: /\bruns\b|running/.test(r.said),
        rolled: /^rolled /m.test(r.said), name: b.reg('uuid'), marker: b.reg('fresh') } };
    };
    const back = { rc: 7, word: 'roll-fresh-unproven', back: true, runs: false, rolled: false, name: UUID, marker: null };
    must(JSON.stringify(run('').got) === JSON.stringify(back), 'without the flag the old name is back');
    // The restart moved the account. Nobody moved it since: it goes back. Another command chose a third one: that choice stands.
    const chosen = (flag: string, change: string): string => {
      const c = box();
      const r = c.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, `_fresh_pick_to() { printf -v "$1" %s claude-b; FRESH_PICK_STEP=move; }; ${wake(`echo "$(cat "$REG/${ID}.wrapper")" > "$HOME/picked"; ${change}; return 0`)}`);
      return `exit ${r.rc}, from ${c.sh('cat "$HOME/picked" 2> /dev/null || echo nowhere')} to ${c.reg('wrapper')}, ${c.reg('uuid') === UUID ? 'the old name' : 'another name'}`;
    };
    const third = `printf '%s' claude-c > "$REG/${ID}.wrapper"`;
    must(chosen('', ':') === 'exit 7, from claude-b to claude, the old name', 'without the flag an account nobody moved goes back');
    must(chosen('', third) === 'exit 7, from claude-b to claude-c, the old name', 'without the flag a third account stands');
    const { b, got } = run(`--expect-uuid ${UUID} `);
    expect(got).toEqual(back);
    // The pane stands again, as an idle session's does; the second call is checked against the same name.
    appendFileSync(b.at('calls'), 'tmux new-session, by the wake that left no receipt\n');
    const again = b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`);
    expect({ rc: again.rc, said: again.said.split('\n').at(-1) }, 'the second try').toEqual({ rc: 0, said: `rolled ${ID}` });
    expect(chosen(`--expect-uuid ${UUID} `, ':'), 'the account nobody moved').toBe('exit 7, from claude-b to claude, the old name');
    expect(chosen(`--expect-uuid ${UUID} `, third), 'a third account').toBe('exit 7, from claude-b to claude-c, the old name');
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise OVD-S276
it.fails('a wake that failed puts the old conversation back, asleep, and says so', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, calls, reg, sh };
    };
    /** A wake that answers as `end` says and leaves no receipt. */
    const wake = (end: string): string => `cmd_ensure() { rm -f "$REG/$1.hibernated"; echo late > "$REG/$1.woke"; ${end}; };`;
    const run = (flag: string) => {
      const b = box();
      const r = b.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, wake('return 1'));
      return { rc: r.rc, word: /^ccd: (roll-[a-z-]+) — /m.exec(r.said)?.[1] ?? r.said, asleep: r.said.includes('it was put back to sleep') && b.reg('hibernated') !== null, rolled: /^rolled /m.test(r.said),
        name: b.reg('uuid'), marker: b.reg('fresh'), woke: b.reg('woke'), starts: b.calls(/^tmux new-session/).length };
    };
    const back = { rc: 4, word: 'roll-wake-failed', asleep: true, rolled: false, name: UUID, marker: null, woke: null, starts: 0 };
    must(JSON.stringify(run('')) === JSON.stringify(back), 'without the flag the old conversation is back, asleep');
    // The restart moved the account. Nobody moved it since: it goes back. Another command chose a third one: that choice stands.
    const chosen = (flag: string, change: string): string => {
      const c = box();
      const r = c.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, `_fresh_pick_to() { printf -v "$1" %s claude-b; FRESH_PICK_STEP=move; }; ${wake(`echo "$(cat "$REG/${ID}.wrapper")" > "$HOME/picked"; ${change}; return 1`)}`);
      return `exit ${r.rc}, from ${c.sh('cat "$HOME/picked" 2> /dev/null || echo nowhere')} to ${c.reg('wrapper')}, ${c.reg('uuid') === UUID ? 'the old name' : 'another name'}, ${c.reg('hibernated') !== null ? 'asleep' : 'not asleep'}`;
    };
    const third = `printf '%s' claude-c > "$REG/${ID}.wrapper"`;
    must(chosen('', ':') === 'exit 4, from claude-b to claude, the old name, asleep', 'without the flag an account nobody moved goes back');
    expect(run(`--expect-uuid ${UUID} `)).toEqual(back);
    for (const flag of ['', `--expect-uuid ${UUID} `]) {
      expect(chosen(flag, third), `a third account, ${flag}`).toBe('exit 4, from claude-b to claude-c, the old name, asleep');
      expect(chosen(flag, ':'), `the account nobody moved, ${flag}`).toBe('exit 4, from claude-b to claude, the old name, asleep');
    }
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise OVD-S278
it.fails('a creation refused on its conversation\'s lock leaves nothing, and the same command then works', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, at, calls, reg, sh };
    };
    // A new row has no pane until it is started here. The repository has one commit and an origin.
    const unborn = '_alive() { grep -q "^tmux new-session" "$HOME/calls" 2>/dev/null; }; CONV_WRITE_WAIT=1;';
    const made = () => {
      const b = box();
      b.sh(`git init -q --bare -b main "$HOME/origin.git"; git init -q -b main "$HOME/projects/demo"; cd "$HOME/projects/demo"; git config gc.auto 0; git config maintenance.auto false
        echo hi > seed.txt; git add seed.txt; git commit -qm init; git remote add origin "$HOME/origin.git"; git push -q -u origin main 2>/dev/null; git remote set-head origin -a >/dev/null`);
      return b;
    };
    const rows = (b: ReturnType<typeof box>, id: string): string[] => readdirSync(b.at('.cc-sessions')).filter((n) => n.startsWith(`${id}.`));
    const git = (b: ReturnType<typeof box>): string => b.sh('cd "$HOME/projects/demo"; git worktree list --porcelain; git for-each-ref refs/heads');
    /** The same command again, then an ensure: one start, of the name the registry holds. */
    const works = (b: ReturnType<typeof box>, id: string, verb: string) => {
      const r = b.act(verb, unborn);
      const e = b.act(`cmd_ensure ${id}`, unborn);
      return { rc: r.rc, ensured: e.rc, starts: b.calls(/^tmux new-session/).map((l) => l.includes(`--session-id '${b.reg('uuid', id)}'`)) };
    };
    const started = { rc: 0, ensured: 0, starts: [true] };
    const creations = [{ what: 'a new workspace', id: 'demo-quiet-basin', verb: 'cmd_ws_add demo quiet-basin' }, { what: 'a new session', id: 'claude-b-project-a', verb: 'cmd_start claude-b project-a' }];
    for (const { what, id, verb } of creations) {
      must(JSON.stringify(works(made(), id, verb)) === JSON.stringify(started), `${what} starts once when nobody holds the lock`);
      const b = made();
      const was = git(b);
      const holder = spawn('bash', ['-c', 'exec 9>>"$1"; flock -n 9 && : > "$2"; exec sleep 600', '_', b.at(`.cc-sessions/.conv-${id}.lock`), b.at('holding')], { stdio: 'ignore',
        env: ghContainedEnv(b.at('.'), { HOME: b.at('.'), PATH: hostPath }, { systemd: true, tmux: true }) });
      try {
        b.sh('for i in {1..500}; do [[ -e "$HOME/holding" ]] && break; /bin/sleep 0.02; done');
        must(existsSync(b.at('holding')), `${what}: the other process has the lock`);
        const r = b.act(verb, unborn);
        expect({ refused: r.rc !== 0, says: [/nothing was created/.test(r.said), /\bagain\b|\bretry\b/.test(r.said)], git: git(b), rows: rows(b, id), starts: b.calls(/^tmux new-session/) }, what)
          .toEqual({ refused: true, says: [true, true], git: was, rows: [], starts: [] });
      } finally { holder.kill('SIGKILL'); }
      expect(works(b, id, verb), `${what}, once the lock is free`).toEqual(started);
    }
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 180_000);

// @promise OVD-S279
it.fails('a creation whose name cannot be written takes back what it made and nothing else', () => {
  const ID = 'claude-project-a';
  const UUID = 'a0000000-0000-4000-8000-000000000001';
  const OTHER = 'b0000000-0000-4000-8000-000000000002';
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const CCD = path.resolve(__dirname, '../..', REGIONS.find((r) => r.name === 'hook')?.file ?? 'no such file');
  const homes: string[] = [];
  const pane = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  const sup = spawn('/bin/sleep', ['900'], { stdio: 'ignore' });
  try {
    const hostPath = execFileSync('sh', ['-c', 'printf %s "$PATH"'], { encoding: 'utf8' });
    /** What a session's record holds as its start time: the kernel's start ticks, or what ps prints on a box with no /proc. */
    const startOf = (pid: number | undefined): string => existsSync(`/proc/${pid}/stat`)
      ? readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ')[19]!
      : execFileSync('sh', ['-c', `LC_ALL=C TZ=UTC ps -o lstart= -p ${pid}`], { encoding: 'utf8' }).trim();
    const record = (over: Record<string, unknown> = {}): string =>
      JSON.stringify({ pid: pane.pid, procStart: startOf(pane.pid), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
    /** Run `code` at the head of ccd's own function `fn`, then the real one. */
    const before = (fn: string, code: string): string =>
      `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;
    /** A fixture HOME with one idle, supervised session in it. */
    const box = () => {
      const home = mkdtempSync(path.join(tmpdir(), 'ccrc-uuid-'));
      homes.push(home);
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
      for (const name of ['gh', 'tmux', 'systemctl', 'systemd-run', 'loginctl', 'launchctl', 'ssh', 'scp', 'curl']) {
        put(`.local/bin/${name}`, '#!/bin/sh\nexit 97\n', 0o755);
      }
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
      const sh = (code: string): string => execFileSync('bash', ['-c',
        'src=$CCD_SRC code=$CCD_CODE; unset CCD_SRC CCD_CODE; source "$src"; FLEET_SPAWN_PINS=; source "$HOME/stubs.sh"; eval "$code"'], {
        cwd: home, encoding: 'utf8', env: ghContainedEnv(home, {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' }, { systemd: true, tmux: true }) }).trim();
      /** One command in a subshell, as a caller runs it: its exit, and everything it said. */
      const act = (verb: string, stubs = '') => {
        const out = sh(`${stubs} ( ${verb} ) 2>&1; echo "rc=$?"`);
        return { rc: Number(/rc=(\d+)$/.exec(out)?.[1] ?? 'NaN'), said: out.replace(/\n?rc=\d+$/, '') };
      };
      const reg = (field: string, id = ID): string | null => existsSync(at(`.cc-sessions/${id}.${field}`)) ? text(`.cc-sessions/${id}.${field}`).trim() : null;
      const calls = (what: RegExp): string[] => text('calls').split('\n').filter((l) => what.test(l));
      mkdirSync(at('.cc-sessions')); mkdirSync(at('.cc-limits')); mkdirSync(at('projects/project-a'), { recursive: true });
      const stopAt = Date.now() - 7_200_000;
      put(`.claude/sessions/${pane.pid}.json`, record());
      put(`.cc-sessions/${ID}.turn.json`, `${JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt,
        bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
      put(`.cc-sessions/${ID}.supconv`, `${sup.pid} ${startOf(sup.pid)}`);
      sh(`w="$HOME/projects/project-a"; _reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
        _reg_set ${ID} project project-a; _reg_set ${ID} workdir "$w"; _reg_claim ${ID}
        d="$HOME/.claude/projects/$(_munge_wd "$(_ws_realpath "$w")")"; mkdir -p "$d"; echo "$d" > "$HOME/transcripts"
        for u in ${UUID} ${OTHER}; do printf '{"type":"message"}\\n' > "$d/$u.jsonl"; touch -t 202601010000 "$d/$u.jsonl"; done`);
      return { act, at, calls, put, reg, sh };
    };
    // A new row has no pane until it is started here. The repository has one commit and an origin.
    const unborn = '_alive() { grep -q "^tmux new-session" "$HOME/calls" 2>/dev/null; }; CONV_WRITE_WAIT=1;';
    const made = () => {
      const b = box();
      b.sh(`git init -q --bare -b main "$HOME/origin.git"; git init -q -b main "$HOME/projects/demo"; cd "$HOME/projects/demo"; git config gc.auto 0; git config maintenance.auto false
        echo hi > seed.txt; git add seed.txt; git commit -qm init; git remote add origin "$HOME/origin.git"; git push -q -u origin main 2>/dev/null; git remote set-head origin -a >/dev/null`);
      return b;
    };
    const rows = (b: ReturnType<typeof box>, id: string): string[] => readdirSync(b.at('.cc-sessions')).filter((n) => n.startsWith(`${id}.`));
    const git = (b: ReturnType<typeof box>): string => b.sh('cd "$HOME/projects/demo"; git worktree list --porcelain; git for-each-ref refs/heads');
    /** The same command again, then an ensure: one start, of the name the registry holds. */
    const works = (b: ReturnType<typeof box>, id: string, verb: string) => {
      const r = b.act(verb, unborn);
      const e = b.act(`cmd_ensure ${id}`, unborn);
      return { rc: r.rc, ensured: e.rc, starts: b.calls(/^tmux new-session/).map((l) => l.includes(`--session-id '${b.reg('uuid', id)}'`)) };
    };
    const started = { rc: 0, ensured: 0, starts: [true] };
    const creations = [{ what: 'a new workspace', id: 'demo-quiet-basin', verb: 'cmd_ws_add demo quiet-basin' }, { what: 'a new session', id: 'claude-b-project-a', verb: 'cmd_start claude-b project-a' }];
    /** The write of the new row's name fails, after `first`. */
    const unnamed = (first = ':'): string => before('_reg_set', `[[ "$2" != uuid ]] || { ${first}; return 1; }`);
    const tree = '"$WORKTREES_ROOT/demo/quiet-basin"';
    for (const { what, id, verb } of creations) {
      must(JSON.stringify(works(made(), id, verb)) === JSON.stringify(started), `${what} starts once when its name is written`);
      const b = made();
      const was = git(b);
      const r = b.act(verb, `${unborn} ${unnamed()}`);
      expect({ refused: r.rc !== 0, git: git(b), rows: rows(b, id), starts: b.calls(/^tmux new-session/) }, what).toEqual({ refused: true, git: was, rows: [], starts: [] });
      expect(works(b, id, verb), `${what}, once the cause is gone`).toEqual(started);
    }
    // What this call cannot prove to be its own and untouched: the worktree and its branch stay, and the answer names both and
    // the command that adopts them.
    const repo = '"$HOME/projects/demo"';
    const foreign = [
      { what: 'a file git ignores', change: `echo /keep >> ${repo}/.git/info/exclude; echo mine > ${tree}/keep` },
      { what: 'an untracked file git is told not to show', change: `git -C ${repo} config status.showUntrackedFiles no; echo mine > ${tree}/keep` },
      { what: 'a commit on the new branch', change: `echo mine > ${tree}/keep; git -C ${tree} add keep; git -C ${tree} commit -qm theirs` },
      { what: 'another directory in its place', change: `mv ${tree} "$HOME/aside"; cp -a "$HOME/aside" ${tree}` },
      { what: 'a status that cannot be read', change: `echo broken > "$(git -C ${tree} rev-parse --path-format=absolute --git-path index)"` },
    ];
    const stands = `ls ${tree} 2> /dev/null || echo no worktree; git -C ${repo} rev-parse --verify -q refs/heads/ws/quiet-basin || echo no branch`;
    for (const { what, change } of foreign) {
      const b = made();
      const r = b.act('cmd_ws_add demo quiet-basin', `${unborn} ${unnamed(`{ ${change}; } > /dev/null 2>&1; { ${stands}; } > "$HOME/held"`)}`);
      const worktree = b.at('worktrees/demo/quiet-basin');
      expect({ refused: r.rc !== 0, held: b.sh(stands), rows: rows(b, 'demo-quiet-basin'), branch: r.said.split(worktree).join('').includes('ws/quiet-basin'),
        adopt: /\bstart \S+ demo (\S*\/quiet-basin)/.exec(r.said)?.[1] ?? r.said }, what)
        .toEqual({ refused: true, held: b.sh('cat "$HOME/held"'), rows: [], branch: true, adopt: worktree });
    }
    // A field that stood before a start is not the start's to take back.
    const field = made();
    field.put('.cc-sessions/claude-b-project-a.project', 'project-a');
    expect({ refused: field.act('cmd_start claude-b project-a', `${unborn} ${unnamed()}`).rc !== 0, rows: rows(field, 'claude-b-project-a') }, 'an earlier field')
      .toEqual({ refused: true, rows: ['claude-b-project-a.project'] });
  } catch (fault) {
    if (!(fault instanceof Error) || fault.name !== 'AssertionError') void Promise.reject(new Error('the fixture broke', { cause: fault }));
    throw fault;
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 240_000);
