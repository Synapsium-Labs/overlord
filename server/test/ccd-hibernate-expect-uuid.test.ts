// Expected failures for the restart that ends only the conversation that was checked (#5670, host half; spec
// docs/superpowers/specs/2027-01-01-restart-host-identity-guard-design.md, plan of the same name, slice `restart-identity`).
// Each case is strict: it stays an expected failure until `ccd hibernate --roll [--fresh] --expect-uuid <uuid> <id>` and the
// lock on the conversation's name are in ccd/ccd.
//
// Every case builds its own fixture HOME and runs the real ccd/ccd in it. tmux and the unit's manager are stand-ins that log
// what they were asked; every other tool that could leave the HOME answers 97. The pane and the supervisor are real sleeping
// processes, because their start times are compared. `must` holds what is true with and without the change, so a case cannot
// stay red for a fault of its fixture: a broken control is an unhandled rejection, which fails the run even under the marker.
// ccd's path is read from the one list of generated regions that names it, because this file may import no test helper.
// Neutral names throughout (public repository).
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { generateAccountsSh } from '../../shared/generate.mjs';
import { REGIONS } from '../../shared/hook-helpers.mjs';
import { parseRoster } from '../../shared/roster.js';

// @promise TBD-restart-named-conversation
it.fails('a restart that names the conversation an idle session runs ends it and starts one new one', () => {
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-restart-plain-resumed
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-restart-other-refused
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
    const refused = { rc: 3, word: 'other-conversation', same: true, stopped: [] };
    const registry = box();
    expect(refusal(registry, () => registry.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`, during(inRegistry))), 'in the registry').toEqual({ ...refused, name: OTHER });
    const live = box();
    expect(refusal(live, () => live.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`, during(inProcess))), 'in the live process').toEqual({ ...refused, name: UUID });
    expect(live.text(`.claude/sessions/${pane.pid}.json`), 'the process did move').toContain(OTHER);
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-restart-record-unproven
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
    const records = [
      ['another process', record({ pid: (pane.pid ?? 0) + 1 })], ['an older start', record({ procStart: '1' })], ['a number for its start', record({ procStart: 1 })],
      ['no start', record({ procStart: undefined })], ['cut short', record().slice(0, -1)],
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
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 180_000);

// @promise TBD-restart-lock-refused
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
    const holder = spawn('bash', ['-c', 'exec 9>>"$1"; flock -n 9 && : > "$2"; exec sleep 600', '_', b.at(`.cc-sessions/.conv-${ID}.lock`), b.at('holding')], { stdio: 'ignore', env: { PATH: hostPath } });
    try {
      b.sh('for i in {1..500}; do [[ -e "$HOME/holding" ]] && break; /bin/sleep 0.02; done');
      must(existsSync(b.at('holding')), 'the other process has the lock');
      expect(refusal(b, () => b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`, 'CONV_LOCK_WAIT=1;')))
        .toEqual({ rc: 3, word: 'conversation-locked', same: true, stopped: [], name: UUID });
    } finally { holder.kill('SIGKILL'); }
    expect(b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`).rc, 'once it is free').toBe(0);
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-restart-old-supervisor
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
      return { act, at, calls, put, reg, registry };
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
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-late-writer-skips
it.fails('a supervisor tick that was delayed while it read never writes over a name or a source that moved', () => {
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
    const ticks = [
      { what: 'the pane', seed: `printf '%s' '${record({ sessionId: OTHER })}' > "$HOME/.claude/sessions/${pane.pid}.json"`, tick: `_sync_uuid ${ID}`, keeps: 'KEPT',
        delay: (change: string) => late('grep', 'late_read() { command grep "$@"; };', '"$*" != *sessionId*', change), moves: [{ change: name(NEWER), stands: NEWER }] },
      { what: 'a background worker', seed: `${worker(OTHER)}; _CI_BG[${ID}]="$$ a0000000"`, tick: `_ci_bg_follow ${ID} "$HOME/.claude"`, keeps: '',
        delay: (change: string) => late('_ci_walk_has', ofFunction('_ci_walk_has'), '1 == 0', change), moves: [{ change: name(NEWER), stands: NEWER }, { change: worker(NEWER), stands: UUID }] },
      { what: 'the transcript', seed: pick(OTHER), tick: `_follow_continued_in ${ID} "$HOME/.claude"; _follow_continued_in ${ID} "$HOME/.claude"`, keeps: '',
        delay: (change: string) => late('_continued_in_of', ofFunction('_continued_in_of'), '1 == 0', change), moves: [{ change: name(NEWER), stands: NEWER }, { change: pick(NEWER), stands: UUID }] },
    ];
    for (const { what, seed, tick, keeps, delay, moves } of ticks) {
      const run = (change: string) => {
        const b = box();
        const said = b.sh(`id=${ID}; ${before('_operator_choice_promote', 'echo KEPT')} ${seed}; ${delay(change)} ${tick}`);
        must(existsSync(b.at('late')), `${what}: the tick was delayed after its read`);
        return { name: b.reg('uuid'), said };
      };
      must(JSON.stringify(run(':')) === JSON.stringify({ name: OTHER, said: keeps }), `${what}: a delayed tick with nothing moved writes`);
      for (const { change, stands } of moves) expect(run(change), `${what}: ${change}`).toEqual({ name: stands, said: '' });
    }
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-restart-name-moved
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
    /** A wake that answers as `end` says and leaves no receipt. */
    const wake = (end: string): string => `cmd_ensure() { rm -f "$REG/$1.hibernated"; echo late > "$REG/$1.woke"; ${end}; };`;
    /** The unknown answer: no success, no put-back, and only a guarded caller is told never to try again. */
    const unknown = (said: string) => ({ rolled: /^rolled /m.test(said), back: /roll-fresh-unproven|roll-wake-failed|is back to|put back to sleep/.test(said),
      word: /^ccd: (roll-[a-z-]+) — /m.exec(said)?.[1] ?? said });
    const moved = `printf '%s' ${OTHER} > "$REG/${ID}.uuid"`;
    // The real wake and spawn: the settle runs once the spawn has left its receipt.
    const real = (change: string): string => `_spawn_settle() { [[ "$(cat "$REG/${ID}.fresh")" == "used $(cat "$REG/${ID}.uuid")" ]] && echo yes >> "$HOME/receipt"; ${change}; return 0; };`;
    const steady = box();
    must(steady.act(`cmd_hibernate --roll --fresh ${ID}`, real(':')).rc === 0 && steady.text('receipt') === 'yes\n', 'an unmoved name is success, after a true receipt');
    for (const { flag, rc, word } of [{ flag: '', rc: 5, word: 'roll-wake-unrestored' }, { flag: `--expect-uuid ${UUID} `, rc: 8, word: 'roll-name-unowned' }]) {
      for (const { what, stubs, starts } of [{ what: 'after a true receipt', stubs: real(moved), starts: 1 }, { what: 'with no receipt', stubs: wake(`${moved}; return 0`), starts: 0 },
        { what: 'after a failed wake', stubs: wake(`${moved}; return 1`), starts: 0 }]) {
        const b = box();
        const r = b.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, stubs);
        expect({ rc: r.rc, ...unknown(r.said), name: b.reg('uuid'), asleep: b.reg('hibernated') !== null, starts: b.calls(/^tmux new-session/).length, kills: b.calls(/^tmux kill-session/).length },
          `${what}, ${flag}`).toEqual({ rc, rolled: false, back: false, word, name: OTHER, asleep: false, starts, kills: 1 });
      }
    }
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-restart-put-back-unproven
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
      return { act, reg };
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
    for (const { flag, rc, word } of [{ flag: '', rc: 5, word: 'roll-wake-unrestored' }, { flag: `--expect-uuid ${UUID} `, rc: 8, word: 'roll-name-unowned' }]) {
      for (const end of [0, 1]) {
        for (const answer of [0, 1]) {
          expect(run(flag, end, lost('uuid', UUID, answer)), `the name, wake ${end}, write ${answer}, ${flag}`).toMatchObject({ rc, rolled: false, back: false, word });
          expect(run(flag, end, lost('wrapper', 'claude', answer)), `the account, wake ${end}, write ${answer}, ${flag}`).toMatchObject({ rc, rolled: false, back: false, word });
        }
      }
      expect(run(flag, 1, before('_reg_set', '[[ "$2" != hibernated || ! -e "$HOME/woken" ]] || return 1')), `the sleep, ${flag}`).toMatchObject({ rc, rolled: false, back: false, word });
    }
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 180_000);

// @promise TBD-restart-back-retry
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
    const run = (flag: string) => {
      const b = box();
      const r = b.act(`cmd_hibernate --roll --fresh ${flag}${ID}`, wake('return 0'));
      return { b, got: { rc: r.rc, word: /^ccd: (roll-[a-z-]+) — /m.exec(r.said)?.[1] ?? r.said, back: r.said.includes(`its uuid is back to ${UUID}`), runs: /\bruns\b|running/.test(r.said),
        rolled: /^rolled /m.test(r.said), name: b.reg('uuid'), marker: b.reg('fresh') } };
    };
    const back = { rc: 7, word: 'roll-fresh-unproven', back: true, runs: false, rolled: false, name: UUID, marker: null };
    must(JSON.stringify(run('').got) === JSON.stringify(back), 'without the flag the old name is back');
    const { b, got } = run(`--expect-uuid ${UUID} `);
    expect(got).toEqual(back);
    // The pane stands again, as an idle session's does; the second call is checked against the same name.
    appendFileSync(b.at('calls'), 'tmux new-session, by the wake that left no receipt\n');
    const again = b.act(`cmd_hibernate --roll --fresh --expect-uuid ${UUID} ${ID}`);
    expect({ rc: again.rc, said: again.said.split('\n').at(-1) }, 'the second try').toEqual({ rc: 0, said: `rolled ${ID}` });
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-restart-back-asleep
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
      return { act, calls, reg };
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
    expect(run(`--expect-uuid ${UUID} `)).toEqual(back);
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

// @promise TBD-create-refused-retries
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
        echo hi > README.md; git add README.md; git commit -qm init; git remote add origin "$HOME/origin.git"; git push -q -u origin main 2>/dev/null; git remote set-head origin -a >/dev/null`);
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
      const holder = spawn('bash', ['-c', 'exec 9>>"$1"; flock -n 9 && : > "$2"; exec sleep 600', '_', b.at(`.cc-sessions/.conv-${id}.lock`), b.at('holding')], { stdio: 'ignore', env: { PATH: hostPath } });
      try {
        b.sh('for i in {1..500}; do [[ -e "$HOME/holding" ]] && break; /bin/sleep 0.02; done');
        must(existsSync(b.at('holding')), `${what}: the other process has the lock`);
        const r = b.act(verb, unborn);
        expect({ refused: r.rc !== 0, retry: r.said.includes('retry'), git: git(b), rows: rows(b, id), starts: b.calls(/^tmux new-session/) }, what)
          .toEqual({ refused: true, retry: true, git: was, rows: [], starts: [] });
      } finally { holder.kill('SIGKILL'); }
      expect(works(b, id, verb), `${what}, once the lock is free`).toEqual(started);
    }
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 180_000);

// @promise TBD-create-undone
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
      ] })));
      for (const name of ['claude', 'claude-b']) put(`.local/bin/${name}`, '#!/bin/sh\n', 0o755);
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
        cwd: home, encoding: 'utf8', env: {
          HOME: home, PATH: `${at('.local/bin')}:${hostPath}`, TMPDIR: tmpdir(), LANG: 'C.UTF-8', CCD_SRC: CCD, CCD_CODE: code,
          XDG_RUNTIME_DIR: at('no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${at('no-bus')}`, CCD_MOUNTINFO: at('mountinfo'),
          CCD_CHILD_TMPDIR_SUN_MAX: '4096', CCRC_BROWSER_MCP_DEFAULT: 'on', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
          GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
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
        echo hi > README.md; git add README.md; git commit -qm init; git remote add origin "$HOME/origin.git"; git push -q -u origin main 2>/dev/null; git remote set-head origin -a >/dev/null`);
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
      expect({ refused: r.rc !== 0, retry: r.said.includes('retry'), git: git(b), rows: rows(b, id), starts: b.calls(/^tmux new-session/) }, what)
        .toEqual({ refused: true, retry: true, git: was, rows: [], starts: [] });
      expect(works(b, id, verb), `${what}, once the cause is gone`).toEqual(started);
    }
    // Someone else's file in the new worktree, one git ignores: the worktree and its branch stay, and the answer names both.
    const kept = made();
    const r = kept.act('cmd_ws_add demo quiet-basin', `${unborn} ${unnamed(`echo /keep >> "$HOME/projects/demo/.git/info/exclude"; echo mine > ${tree}/keep`)}`);
    expect({ refused: r.rc !== 0, file: kept.sh(`cat ${tree}/keep`), branch: kept.sh('git -C "$HOME/projects/demo" branch --list "ws/*" --format="%(refname:short)"'), named: /quiet-basin.*ws\/quiet-basin/.test(r.said) },
      'another\'s file').toEqual({ refused: true, file: 'mine', branch: 'ws/quiet-basin', named: true });
    // A field that stood before a start is not the start's to take back.
    const field = made();
    field.put('.cc-sessions/claude-b-project-a.project', 'project-a');
    expect({ refused: field.act('cmd_start claude-b project-a', `${unborn} ${unnamed()}`).rc !== 0, rows: rows(field, 'claude-b-project-a') }, 'an earlier field')
      .toEqual({ refused: true, rows: ['claude-b-project-a.project'] });
  } finally {
    pane.kill('SIGKILL'); sup.kill('SIGKILL');
    for (const home of homes) rmSync(home, { recursive: true, force: true });
  }
}, 180_000);
