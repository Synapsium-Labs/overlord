/**
 * A restart ends only the conversation that was checked (#5670, host half; spec
 * `2027-01-01-restart-host-identity-guard-design.md`): `ccd hibernate --roll [--fresh] --expect-uuid <uuid> <id>`.
 *
 * The expected id must equal the registry's and the live process's own, compared once, after the account pick and right
 * before the journal row, under `$REG/.conv-<id>.lock`, which every writer of `$REG/<id>.uuid` takes through the one
 * writer `_conv_name`. A refusal exits 3 with a word of its own and touches nothing.
 *
 * THE FIXTURE is `ccd-hibernate-roll.test.ts`'s: a fixture HOME, a stubbed `tmux` answering from files in it and logging
 * the composed `new-session` line, a logged `systemctl`, and the REAL `cmd_ensure` and `_spawn_start`. A writer that races
 * the restart runs in a bash process of its own, as a supervisor does, so the lock is the only thing between them.
 * Neutral ids throughout (public repository).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CCD, makeCcdHarness, type CcdHarness, boxed } from './ccdWsHelpers.js';
import { eventsOf } from './lifecycleHelpers.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-expect-uuid-'); });
afterEach(() => { h.cleanup(); });

const ID = 'lane-a-project-a';
const UUID = 'a0000000-0000-4000-8000-000000000001';
const OTHER = 'b0000000-0000-4000-8000-000000000002';
const PID = '4242';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reg = (): string => path.join(h.home, '.cc-sessions');
const regPath = (field: string, id = ID): string => path.join(reg(), `${id}.${field}`);
const has = (field: string): boolean => fs.existsSync(regPath(field));
const uuidNow = (id = ID): string | null => h.reg(id, 'uuid');
const calls = (): string[] => h.calls();
const news = (): string[] => calls().filter((l) => /^tmux new-session/.test(l));
const swapLog = (): string => { try { return fs.readFileSync(path.join(reg(), 'swap.log'), 'utf8'); } catch { return ''; } };
const lockOf = (id = ID): string => path.join(reg(), `.conv-${id}.lock`);

/** tmux, with code to run inside two of its answers: the pane capture (the idle check) and the attached-terminal read. */
const tmux = (atCapture = ':', atAttached = ':', atKill = ':'): string => `
  tmux() { echo "tmux $*" >> "$HOME/ccd-calls"
    case "$*" in *pane_active*) echo "1 200"; return 0 ;; esac
    case "$*" in *session_attached*) ${atAttached}; echo 0; return 0 ;; esac
    case "\${1:-}" in
      has-session)  [[ "$(grep -E '^tmux (kill|new)-session' "$HOME/ccd-calls" | tail -1)" == *kill-session* ]] && { echo "can't find session"; return 1; } ;;
      kill-session) ${atKill} ;;
      capture-pane) ${atCapture}; cat "$HOME/pane" ;;
      list-panes)   echo ${PID} ;;
    esac; return 0; };
  systemctl() { echo "systemctl $*" >> "$HOME/ccd-calls"; return 0; };
  launchctl() { echo "launchctl $*" >> "$HOME/ccd-calls"; return 0; };
  sleep() { :; }; _have_systemctl() { return 1; }; _spawn_settle() { return 0; };
`;
/** Run `code` at the head of ccd's own function `fn`, then the real one. */
const before = (fn: string, code: string): string =>
  `eval "$(declare -f ${fn} | sed '1s/^${fn}/real_${fn}/')"; ${fn}() { ${code}; real_${fn} "$@"; };`;

const sessions = (): string => path.join(h.home, '.claude', 'sessions');
const record = (over: Record<string, unknown> = {}): string =>
  JSON.stringify({ pid: Number(PID), sessionId: UUID, status: 'idle', statusUpdatedAt: 1, ...over });
const live = (body: string, name = `${PID}.json`): void => {
  fs.mkdirSync(sessions(), { recursive: true });
  fs.writeFileSync(path.join(sessions(), name), body);
};
const workdir = (): string => path.join(h.home, 'projects', 'project-a');
/** A transcript where this row's own workdir puts it, old enough to read as quiet. */
const transcript = (uuid: string, body = '{"type":"message"}\n'): void => {
  const d = path.join(h.home, '.claude', 'projects', h.sh(`_munge_wd "$(_ws_realpath "${workdir()}")"`));
  fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, `${uuid}.jsonl`);
  fs.writeFileSync(f, body);
  const old = Date.now() / 1000 - 600;
  fs.utimesSync(f, old, old);
};
const continuedIn = (from: string, to: string): string =>
  `${JSON.stringify({ type: 'continued-in', sessionId: from, continuedInSessionId: to })}\n`;

/** An idle, claimed session: what a coordinator's row is to this verb. */
const coordinator = (): void => {
  fs.mkdirSync(workdir(), { recursive: true });
  h.sh(`_reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude
    _reg_set ${ID} project project-a; _reg_set ${ID} workdir ${workdir()}; _reg_claim ${ID}`);
  fs.writeFileSync(path.join(h.home, 'pane'), `${boxed()}\n`);
  live(record());
  live(record({ sessionId: OTHER }), 'other');   // what the live record becomes when the process moves on
  const stopAt = Date.now() - 2 * 3_600_000;
  fs.writeFileSync(regPath('turn.json'), JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: stopAt,
    turnAt: stopAt - 60_000, stopAt, bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0,
    lostKinds: '', lostIds: '', crons: 0 }) + '\n');
  transcript(UUID);
  transcript(OTHER);
};
/** The Overlord's body differs here by keep-awake's two markers, which only a fresh start passes. */
const overlord = (): void => { coordinator(); expect(h.sh(`cmd_keep_awake --session ${ID} --state on`)).toBe(`awake ${ID}`); };

interface Ran { rc: number; err: string; out: string }
const run = (args: string, stubs = tmux(), extra = '', env: NodeJS.ProcessEnv = {}): Ran => {
  const out = h.sh(`${stubs} ${extra} ( cmd_hibernate ${args} ) 2>"$HOME/err"; echo "rc=$?"`, { TMUX: '', ...env });
  return { rc: Number(/rc=(\d+)\s*$/.exec(out)?.[1] ?? 'NaN'), out, err: fs.readFileSync(path.join(h.home, 'err'), 'utf8') };
};
const guarded = (stubs = tmux(), extra = '', env: NodeJS.ProcessEnv = {}): Ran =>
  run(`--roll --fresh --expect-uuid ${UUID} --surface agent --actor 'sweep:renew' ${ID}`, stubs, extra, env);
const unguarded = (stubs = tmux(), extra = ''): Ran =>
  run(`--roll --fresh --surface agent --actor 'sweep:renew' ${ID}`, stubs, extra);

/** Every registry file and its bytes, less the lock itself and the name a case swaps on purpose. */
const registry = (): Record<string, string> => Object.fromEntries(fs.readdirSync(reg(), { withFileTypes: true })
  .filter((e) => e.isFile() && !e.name.startsWith('.conv-') && e.name !== `${ID}.uuid`)
  .map((e) => [e.name, fs.readFileSync(path.join(reg(), e.name), 'latin1')]));
const refusedUntouched = (word: string, go: () => Ran): Ran => {
  const was = registry();
  const r = go();
  expect(r.rc, r.err).toBe(3);
  expect(r.err).toMatch(new RegExp(`^ccd: session-busy: ${word} — .*; nothing was touched\\n$`));
  expect(registry(), 'no marker, stamp or log line was written').toEqual(was);
  expect(eventsOf(h.home, 'hibernate'), 'nothing was journalled').toEqual([]);
  expect(calls().filter((l) => /kill-session|^systemctl|^launchctl|new-session/.test(l)), 'nothing was stopped').toEqual([]);
  return r;
};
const restartedOnce = (r: Ran, ended = UUID): void => {
  expect(r.rc, r.err).toBe(0);
  expect(r.out).toContain(`rolled ${ID}`);
  const now = uuidNow()!;
  expect(now).toMatch(UUID_RE);
  expect([UUID, OTHER]).not.toContain(now);
  expect(news(), 'one spawn').toHaveLength(1);
  expect(news()[0]).toContain(`--session-id '${now}'`);
  expect(swapLog()).toContain(`hibernate ${ID}: fresh start, uuid ${ended} -> ${now}\n`);
  expect(eventsOf(h.home, 'hibernate')).toHaveLength(1);
  expect(calls().filter((l) => /^tmux kill-session/.test(l))).toHaveLength(1);
};

/** The registry no longer names, or could not be shown to name, this roll's conversation: nothing was put back. Exit 8 and its
 *  own word only for a caller that passed the flag; exit 5 without it, since today's server knows no "never try again". */
const unowned = (r: Ran, flag: string): void => {
  expect(r.rc, `${r.out}\n${r.err}`).toBe(flag === '' ? 5 : 8);
  expect(r.err).toMatch(new RegExp(`^ccd: ${flag === '' ? 'roll-wake-unrestored' : 'roll-name-unowned'} — ${ID}: `, 'm'));
  expect(r.out, 'never success').not.toContain('rolled');
  expect(r.err, 'never put back').not.toMatch(/roll-fresh-unproven|roll-wake-failed|is back to|it was put back to sleep/);
  expect(swapLog()).not.toMatch(/uuid back to|back to sleep/);
  expect(eventsOf(h.home, 'hibernate').map((e) => [e['outcome'], e['refusal'] ?? null]), 'the act\'s row, then its failure')
    .toEqual([['done', null], ['failed', 'roll-name-unowned']]);
};
/** The id this roll minted, from the line it logs before it writes. */
const minted = (): string => /fresh start, uuid \S+ -> (\S+)/.exec(swapLog())?.[1] ?? 'none';

const REG_SWAP = `printf '%s' ${OTHER} > "$REG/${ID}.uuid"`;
const LIVE_SWAP = `cp "$HOME/.claude/sessions/other" "$HOME/.claude/sessions/${PID}.json"`;

describe('#5670: the conversation changes between the server\'s check and the stop', () => {
  for (const [role, body] of [['a coordinator', coordinator], ['an Overlord', overlord]] as const) {
    it(`as ${role}: a registry id replaced inside the attached-terminal answer refuses, and nothing is stopped`, () => {
      body();
      refusedUntouched('other-conversation', () => guarded(tmux(':', REG_SWAP)));
      expect(uuidNow(), 'the replacement conversation keeps its name').toBe(OTHER);
    });

    it(`as ${role}: an unchanged conversation restarts once`, () => {
      body();
      restartedOnce(guarded());
    });

    it(`control, as ${role}: without the flag the same swap ends the replacement, as it always has`, () => {
      body();
      restartedOnce(unguarded(tmux(':', REG_SWAP)), OTHER);
    });
  }
});

describe('a swap at each step before the comparison refuses', () => {
  const steps: [string, (code: string) => Ran][] = [
    ['the idle check\'s pane capture', (c) => guarded(tmux(c))],
    ['the attached-terminal read', (c) => guarded(tmux(':', c))],
    ['the account pick', (c) => guarded(tmux(), before('_fresh_pick_to', c))],
  ];
  it.each(steps)('the registry id, at %s', (_step, go) => {
    coordinator();
    refusedUntouched('other-conversation', () => go(REG_SWAP));
  });
  it.each(steps)('the live process\'s id, at %s, while the registry still names the old one', (_step, go) => {
    coordinator();
    refusedUntouched('other-conversation', () => go(LIVE_SWAP));
    expect(uuidNow(), 'the registry had not caught up').toBe(UUID);
  });
});

describe('from the comparison to the kill, no writer can change the name', () => {
  // The supervisor's own tick, in a process of its own, just after the live process moved to another conversation.
  const tick = `${LIVE_SWAP}; echo "tick" >> "$HOME/ticks"; CCD_T="$ccd_h_src" bash -c 'source "$CCD_T"; FLEET_SPAWN_PINS=; eval "$TICK"' >/dev/null 2>&1`;
  const env = { TICK: `${tmux()} _sync_uuid ${ID}` };
  it.each([
    ['the journal row', () => guarded(tmux(), before('_lc_done', `[[ "$1" != hibernate ]] || { ${tick}; }`), env)],
    ['the operator-choice keep', () => guarded(tmux(), before('_operator_choice_keep', `[[ -e "$HOME/ticks" ]] || { ${tick}; }`), env)],
    ['the unit\'s stop', () => guarded(tmux(), before('_ws_unsupervise', tick), env)],
    ['the graceful stop', () => guarded(tmux(), before('_graceful_stop_before', tick), env)],
    ['the pane kill', () => guarded(tmux(':', ':', tick), '', env)],
  ])('a tick at %s writes nothing, and the restart is of the checked conversation', (_step, go) => {
    coordinator();
    const r = go();
    expect(fs.readFileSync(path.join(h.home, 'ticks'), 'utf8'), 'the tick ran').toBe('tick\n');
    restartedOnce(r);
  });

  it('control: the same tick with nobody holding the lock does write the name', () => {
    coordinator();
    h.sh(`${tmux()} ${tick}`, { TMUX: '', ...env });
    expect(uuidNow()).toBe(OTHER);
  });

  it('the lock is free again at the wake, even while a child of the stop still has its descriptor', () => {
    coordinator();
    const probe = `flock -n "$REG/.conv-${ID}.lock" true && echo free >> "$HOME/probe" || echo held >> "$HOME/probe"`;
    const child = `/bin/sleep 5 >/dev/null 2>&1 & ${probe}`;
    restartedOnce(guarded(tmux(), `${before('_ws_unsupervise', child)} ${before('cmd_ensure', probe)}`));
    expect(fs.readFileSync(path.join(h.home, 'probe'), 'utf8')).toBe('held\nfree\n');
  });
});

describe('a lock that cannot be taken refuses conversation-locked', () => {
  const SHORT = 'CONV_LOCK_WAIT=1;';
  it('held by another process past the wait', () => {
    coordinator();
    refusedUntouched('conversation-locked', () => guarded(tmux(), `${SHORT} exec {hfd}>>"$REG/.conv-${ID}.lock"; flock -n "$hfd";`));
  });
  it.each([
    ['a directory stands at its name', () => { fs.mkdirSync(lockOf()); }],
    ['a link stands at its name', () => { fs.symlinkSync(path.join(h.home, 'elsewhere'), lockOf()); }],
    ['it cannot be opened', () => { fs.writeFileSync(lockOf(), ''); fs.chmodSync(lockOf(), 0o000); }],
  ])('%s', (_what, set) => {
    coordinator();
    set();
    refusedUntouched('conversation-locked', () => guarded(tmux(), SHORT));
    expect(fs.existsSync(path.join(h.home, 'elsewhere')), 'never written through a link').toBe(false);
  });
  it('the box has no flock', () => {
    coordinator();
    refusedUntouched('conversation-locked', () => guarded(tmux(),
      'command() { [[ "${1-}" == -v && "${2-}" == flock ]] && return 1; builtin command "$@"; };'));
  });
});

describe('an id that cannot be compared refuses conversation-unread', () => {
  it.each([['not an id', 'not-a-uuid'], ['upper case', UUID.toUpperCase()], ['one character short', UUID.slice(0, -1)], ['empty', '']])(
    'the expected id is %s', (_what, value) => {
      coordinator();
      refusedUntouched('conversation-unread', () => run(`--roll --fresh --expect-uuid='${value}' ${ID}`));
    });
  it('the expected id is a well-formed other one: other-conversation', () => {
    coordinator();
    refusedUntouched('other-conversation', () => run(`--roll --fresh --expect-uuid ${OTHER} ${ID}`));
  });
  it.each([
    ['empty', () => { fs.writeFileSync(regPath('uuid'), ''); }],
    ['malformed', () => { fs.writeFileSync(regPath('uuid'), 'not-a-uuid'); }],
    ['unreadable', () => { fs.chmodSync(regPath('uuid'), 0o000); }],
    ['a link', () => { fs.renameSync(regPath('uuid'), path.join(h.home, 'u')); fs.symlinkSync(path.join(h.home, 'u'), regPath('uuid')); }],
  ])('the registry id is %s', (_what, set) => {
    coordinator();
    set();
    refusedUntouched('conversation-unread', () => guarded());
  });
  it.each([
    ['absent from its record', record({ sessionId: undefined })],
    ['malformed', record({ sessionId: 'not-a-uuid' })],
  ])('the live id is %s', (_what, body) => {
    coordinator();
    live(body);
    refusedUntouched('conversation-unread', () => guarded());
  });
  it('the live record disappears after the idle check read it', () => {
    coordinator();
    refusedUntouched('conversation-unread', () => guarded(tmux(':', `mv "$HOME/.claude/sessions/${PID}.json" "$HOME/gone"`)));
  });
  it('a live process whose conversation moved to a background job does not hold it: other-conversation', () => {
    coordinator();
    live(record({ parkedJobId: 'a0000000' }));
    refusedUntouched('other-conversation', () => guarded());
  });
});

describe('the flag\'s own shape, and a roll without it', () => {
  it.each([
    ['no value', `--roll --fresh ${ID} --expect-uuid`],
    ['a dash-led value', `--roll --fresh --expect-uuid --surface agent ${ID}`],
    ['no --roll', `--expect-uuid ${UUID} ${ID}`],
  ])('%s gets the usage line, exit 1, and touches nothing', (_what, args) => {
    coordinator();
    const r = run(args);
    expect(r.rc).toBe(1);
    expect(r.err).toContain('usage: ccd hibernate');
    expect(has('hibernated')).toBe(false);
    expect(calls()).toEqual([]);
  });
  it('a plain --roll takes it too: unchanged, it resumes the checked conversation once', () => {
    coordinator();
    const r = run(`--roll --expect-uuid ${UUID} ${ID}`);
    expect(r.rc, r.err).toBe(0);
    expect(news()).toHaveLength(1);
    expect(news()[0]).toContain(`--resume '${UUID}'`);
    expect(uuidNow()).toBe(UUID);
  });
  it('control: a roll without the flag never asks for the lock before its stop', () => {
    coordinator();
    fs.writeFileSync(lockOf(), '');
    const r = run(`--roll ${ID}`, tmux(), `exec {hfd}>>"$REG/.conv-${ID}.lock"; flock -n "$hfd";`);
    expect(r.rc, r.err).toBe(0);
    expect(news()[0]).toContain(`--resume '${UUID}'`);
  });
  it('control: a fresh roll without the flag restarts once, as before', () => {
    coordinator();
    restartedOnce(unguarded());
  });
  it('caps advertises hibernate-expect-uuid-v1', () => {
    expect(h.sh('cmd_caps').split('\n')).toContain('hibernate-expect-uuid-v1');
  });
});

describe('a fresh roll owns the name to its last word: receipt, success and put-back', () => {
  const FLAGS = [['with the flag', `--expect-uuid ${UUID} `], ['without the flag', '']] as const;
  const GEN = 'd0000000-0000-4000-8000-000000000004';
  const roll = (flag: string, extra: string): Ran => run(`--roll --fresh ${flag}--surface agent --actor 'sweep:renew' ${ID}`, tmux(), extra);

  // The real `cmd_ensure` and the real spawn. The settle runs after the spawn wrote its receipt, and says so first.
  const settle = (drift: string): string =>
    `_spawn_settle() { [[ "$(cat "$REG/${ID}.fresh")" == "used $(cat "$REG/${ID}.uuid")" ]] && echo proven >> "$HOME/settled"; ${drift}; return 0; };`;
  /** The unit as its own bash process, as `ccd supervise` is: only the registry crosses. */
  const supervised = (flag: string, drift: string): Ran => {
    const unit = `${settle(drift)} _alive() { grep -q new-session "$HOME/ccd-calls" 2>/dev/null; };`;
    const waker = `${unit} _have_systemctl() { return 0; }; _svc_reset_failed() { :; };
      _svc_enable_now() { UNIT_SRC="$ccd_h_src" bash -c 'source "$UNIT_SRC"; FLEET_SPAWN_PINS=; eval "$UNIT_STUBS"; CCD_IN_UNIT=1; cmd_ensure "$1"' _ "\${1#claude-session@}" >/dev/null 2>&1; return 0; };`;
    return run(`--roll --fresh ${flag}--surface agent --actor 'sweep:renew' ${ID}`, tmux(), waker, { UNIT_STUBS: `${tmux()} ${unit}` });
  };
  const paths = [['the fallback', (f: string, d: string) => roll(f, settle(d))], ['the supervised path', supervised]] as const;
  for (const [flagged, flag] of FLAGS) for (const [where, go] of paths) {
    const launchedOnce = (): void => {
      expect(fs.readFileSync(path.join(h.home, 'settled'), 'utf8'), 'the receipt was written before the settle').toBe('proven\n');
      expect(news(), 'one launch').toHaveLength(1);
      expect(news()[0]).toContain(`--session-id '${minted()}'`);
      expect(news()[0]).toContain(`CCRC_SESSION_GENERATION='${GEN}'`);
    };
    it(`${flagged}, on ${where}: a name changed after a true receipt is never answered as success`, () => {
      coordinator();
      fs.writeFileSync(regPath('generation'), GEN);
      unowned(go(flag, REG_SWAP), flag);
      launchedOnce();
      expect(uuidNow(), 'the newer name stands').toBe(OTHER);
      expect(has('hibernated')).toBe(false);
    });
    it(`control, ${flagged}, on ${where}: an unchanged name is success, with one launch and its generation`, () => {
      coordinator();
      fs.writeFileSync(regPath('generation'), GEN);
      restartedOnce(go(flag, ':'));
      launchedOnce();
      expect(has('fresh')).toBe(false);
    });
  }

  const wake = (body: string): string => `cmd_ensure() { rm -f "$REG/$1.hibernated"; echo late > "$REG/$1.woke"; ${body}; };`;
  const stops = (): number => calls().filter((l) => /^tmux kill-session/.test(l)).length;
  describe.each(FLAGS)('%s', (_flagged, flag) => {
    it('the name changed just before the new id is written: nothing is written and nothing is woken', () => {
      coordinator();
      unowned(roll(flag, before('_plat_uuid', REG_SWAP)), flag);
      expect(uuidNow()).toBe(OTHER);
      expect(has('fresh')).toBe(false);
      expect(has('hibernated'), 'asleep, as its own stop left it').toBe(true);
      expect(news()).toEqual([]);
    });
    it('no receipt, and the name changed: the newer name stands', () => {
      coordinator();
      unowned(roll(flag, wake(`${REG_SWAP}; return 0`)), flag);
      expect(uuidNow()).toBe(OTHER);
      expect(h.reg(ID, 'fresh'), 'the marker is left as it stood').toBe(minted());
    });
    it('control: no receipt and no change keeps exit 7, and the old name is back', () => {
      coordinator();
      const r = roll(flag, wake('return 0'));
      expect(r.rc, r.err).toBe(7);
      expect(r.err).toContain('ccd: roll-fresh-unproven');
      expect(uuidNow()).toBe(UUID);
      expect(has('fresh')).toBe(false);
    });
    it('a failed wake, and the name changed: nothing is put back to sleep and nothing more is stopped', () => {
      coordinator();
      unowned(roll(flag, wake(`${REG_SWAP}; return 1`)), flag);
      expect(uuidNow()).toBe(OTHER);
      expect(has('hibernated'), 'the newer conversation is not marked asleep').toBe(false);
      expect(h.reg(ID, 'woke')).toBe('late');
      expect(stops(), 'only the act\'s own kill').toBe(1);
    });
    it('control: a failed wake and no change keeps exit 4, back to sleep with the old name', () => {
      coordinator();
      const r = roll(flag, wake('return 1'));
      expect(r.rc, r.err).toBe(4);
      expect(r.err).toContain('ccd: roll-wake-failed');
      expect(uuidNow()).toBe(UUID);
      expect(has('hibernated')).toBe(true);
      expect(has('fresh')).toBe(false);
      expect(has('woke')).toBe(false);
    });
    it.each([['a wake that answered 0', 'return 0'], ['a failed wake', 'return 1']])('a name that no longer reads, after %s', (_what, end) => {
      coordinator();
      unowned(roll(flag, wake(`rm -f "$REG/$1.uuid"; ${end}`)), flag);
      expect(uuidNow()).toBeNull();
    });
    it('a lock another process still holds after the wake', () => {
      coordinator();
      const holder = `( exec 9>>"$REG/.conv-${ID}.lock"; flock -n 9; : > "$HOME/holding"; /bin/sleep 4 ) >/dev/null 2>&1 & while [[ ! -e "$HOME/holding" ]]; do /bin/sleep 0.02; done`;
      unowned(roll(flag, `CONV_WRITE_WAIT=1; ${wake(`${holder}; return 0`)}`), flag);
      expect(uuidNow(), 'left as the roll wrote it').toBe(minted());
    });
  });
  it('a plain --roll with the flag answers for the checked conversation too: a name changed during its wake is exit 8', () => {
    coordinator();
    unowned(run(`--roll --expect-uuid ${UUID} ${ID}`, tmux(), wake(`${REG_SWAP}; return 0`)), 'flag');
    expect(uuidNow()).toBe(OTHER);
  });
  it('control: a plain --roll without the flag answers as it always has', () => {
    coordinator();
    const r = run(`--roll ${ID}`, tmux(), wake(`${REG_SWAP}; return 0`));
    expect(r.rc, r.err).toBe(0);
    expect(r.out).toContain(`rolled ${ID}`);
  });
  it('a left-over marker of a roll that answered so is removed by the next spawn, which takes the name that stands', () => {
    coordinator();
    unowned(guarded(tmux(), wake(`${REG_SWAP}; return 0`)), 'flag');
    const err = h.sh(`${tmux()} ( cmd_ensure ${ID} ) 2>&1 >/dev/null`, { TMUX: '' });
    expect(err).toContain('removing a stale fresh-start marker');
    expect(has('fresh')).toBe(false);
    expect(news()[0]).toContain(`--resume '${OTHER}'`);
  });

  // The supervisor's own tick again, now while the roll gives its last answers.
  const tick = `${LIVE_SWAP}; echo tick >> "$HOME/ticks"; CCD_T="$ccd_h_src" bash -c 'source "$CCD_T"; FLEET_SPAWN_PINS=; eval "$TICK"' >/dev/null 2>&1`;
  const env = { TICK: `${tmux()} _sync_uuid ${ID}` };
  it('a tick during the success answer writes nothing until the roll has spoken', () => {
    coordinator();
    restartedOnce(guarded(tmux(), before('_fresh_crossing_end', tick), env));
    expect(fs.readFileSync(path.join(h.home, 'ticks'), 'utf8')).toBe('tick\n');
  });
  it('a tick during the put-back writes nothing, and the old name is back', () => {
    coordinator();
    const second = before('_ws_unsupervise', `[[ ! -e "$HOME/woken" ]] || { ${tick}; }`);
    const r = guarded(tmux(), `${wake(': > "$HOME/woken"; return 1')} ${second}`, env);
    expect(r.rc, r.err).toBe(4);
    expect(fs.readFileSync(path.join(h.home, 'ticks'), 'utf8')).toBe('tick\n');
    expect(uuidNow()).toBe(UUID);
  });
});

describe('every writer of the name takes the lock', () => {
  const hold = (id = ID): string => `exec {hfd}>>"$REG/.conv-${id}.lock"; flock -n "$hfd" || echo NOT-HELD;`;
  const DROP = 'exec {hfd}>&-;';
  const say = (tag: string, id = ID): string => `echo "${tag}:$(cat "$REG/${id}.uuid" 2>/dev/null)";`;
  /** Another process holds the lock for a second, and has it before the writer starts. */
  const holdASecond = `( exec 9>>"$REG/.conv-${ID}.lock"; flock -n 9; : > "$HOME/holding"; /bin/sleep 1; echo let-go >> "$HOME/order" ) >/dev/null 2>&1 &
    while [[ ! -e "$HOME/holding" ]]; do /bin/sleep 0.02; done;`;

  it('the tick\'s pane read skips while it is held, and writes on the next tick', () => {
    coordinator();
    live(record({ sessionId: OTHER }));
    const promotes = before('_operator_choice_promote', 'echo PROMOTE');
    expect(h.sh(`${tmux()} ${promotes} ${hold()} _sync_uuid ${ID}; ${say('HELD')} ${DROP} _sync_uuid ${ID}; ${say('FREE')}`, { TMUX: '' }),
      'the operator\'s choices are kept once, by the tick that writes').toBe(`HELD:${UUID}\nPROMOTE\nFREE:${OTHER}`);
  });

  it('the tick\'s continued-in hop skips while it is held, and is not forgotten', () => {
    coordinator();
    transcript(UUID, `{"type":"message"}\n${continuedIn(UUID, OTHER)}`);
    const t = `_follow_continued_in ${ID} "$HOME/.claude";`;
    expect(h.sh(`${tmux()} ${hold()} ${t} ${t} ${t} ${say('HELD')} ${DROP} ${t} ${say('FREE')}`, { TMUX: '' }))
      .toBe(`HELD:${UUID}\nFREE:${OTHER}`);
  });

  it('the tick\'s follow of a background worker skips while it is held, and is not forgotten', () => {
    coordinator();
    const t = `_ci_bg_follow ${ID} "$HOME/.claude";`;
    const worker = `printf '{"pid":%s,"sessionId":"${OTHER}","kind":"bg","jobId":"a0000000"}' "$$" > "$HOME/.claude/sessions/$$.json"; _CI_BG[${ID}]="$$ a0000000";`;
    // `id` is the caller's: this function reads its memo through `_sync_uuid`'s own local of that name.
    expect(h.sh(`${tmux()} id=${ID}; ${worker} ${hold()} ${t} ${say('HELD')} ${DROP} ${t} ${say('FREE')}`, { TMUX: '' }))
      .toBe(`HELD:${UUID}\nFREE:${OTHER}`);
  });

  it('a spawn\'s follow waits for it, then writes', () => {
    coordinator();
    transcript(UUID, `{"type":"message"}\n${continuedIn(UUID, OTHER)}`);
    const out = h.sh(`${tmux()} ${holdASecond} _ci_resume_follow ${ID} "$HOME/.claude" 2>/dev/null; echo wrote >> "$HOME/order"; ${say('NOW')}`, { TMUX: '' });
    expect(out).toBe(`NOW:${OTHER}`);
    expect(fs.readFileSync(path.join(h.home, 'order'), 'utf8')).toBe('let-go\nwrote\n');
  });

  it('a spawn\'s follow that waited never writes over a name that changed meanwhile', () => {
    coordinator();
    const newer = 'c0000000-0000-4000-8000-000000000003';
    transcript(UUID, `{"type":"message"}\n${continuedIn(UUID, OTHER)}`);
    const changer = holdASecond.replace('echo let-go', `printf '%s' ${newer} > "$REG/${ID}.uuid"; echo let-go`);
    expect(h.sh(`${tmux()} ${changer} _ci_resume_follow ${ID} "$HOME/.claude" 2>/dev/null; ${say('NOW')}`, { TMUX: '' })).toBe(`NOW:${newer}`);
  });

  it('a start keeps the name another writer gave the row after the start read it', () => {
    coordinator();
    h.sh(`${tmux()} _alive() { return 1; }; ${before('_reg_set', `[[ "$2" != wrapper ]] || { ${REG_SWAP}; }`)} ( cmd_start ${ID} ) >/dev/null 2>&1`, { TMUX: '' });
    expect(uuidNow()).toBe(OTHER);
  });

  it('a start that cannot take it writes no name for a new row', () => {
    coordinator();
    const id = 'claude-project-a';
    h.sh(`CONV_WRITE_WAIT=1; ${tmux()} _alive() { return 1; }; ${hold(id)} ( cmd_start claude project-a ) >/dev/null 2>"$HOME/err" || :`, { TMUX: '' });
    expect(h.reg(id, 'workdir'), `the start got as far as the row: ${fs.readFileSync(path.join(h.home, 'err'), 'utf8')}`).not.toBeNull();
    expect(uuidNow(id)).toBeNull();
  });

  it('a workspace that cannot take it gets no name', () => {
    h.makeRepo('demo');
    const id = 'demo-quiet-basin';
    h.sh(`CONV_WRITE_WAIT=1; ${tmux()} ${hold(id)} ( cmd_ws_add demo quiet-basin ) >/dev/null 2>"$HOME/err" || :`, { TMUX: '' });
    expect(h.reg(id, 'workdir'), 'the workspace got as far as the row').not.toBeNull();
    expect(uuidNow(id)).toBeNull();
  });

  it('a fresh roll without the flag that cannot take it writes nothing, wakes nothing and never says rolled', () => {
    coordinator();
    unowned(unguarded(tmux(), `CONV_WRITE_WAIT=1; ${hold()}`), '');
    expect(uuidNow()).toBe(UUID);
    expect(has('fresh')).toBe(false);
    expect(has('hibernated'), 'asleep, as its own stop left it').toBe(true);
    expect(news()).toEqual([]);
  });

  it('a spawn whose follow finds the name changed since its read starts the newer conversation, never the one it followed', () => {
    coordinator();
    const newer = 'c0000000-0000-4000-8000-000000000003';
    transcript(UUID, `{"type":"message"}\n${continuedIn(UUID, OTHER)}`);
    transcript(newer);
    // Once: the walk ends on the old answer, and the name changes before the follow writes it.
    const moved = `eval "$(declare -f _ci_chain_end | sed '1s/^_ci_chain_end/real_chain_end/')";
      _ci_chain_end() { real_chain_end "$@"; local w=$?; [[ -e "$HOME/moved" ]] || { : > "$HOME/moved"; printf '%s' ${newer} > "$REG/${ID}.uuid"; }; return "$w"; };`;
    h.sh(`${tmux()} ${moved} ( _spawn_start ${ID} resume ) >/dev/null 2>"$HOME/err"`, { TMUX: '' });
    expect(uuidNow(), 'the newer name stands').toBe(newer);
    expect(news(), fs.readFileSync(path.join(h.home, 'err'), 'utf8')).toHaveLength(1);
    expect(news()[0]).toContain(`--resume '${newer}'`);
  });

  it('census: `_conv_name` holds the one line that writes a session\'s conversation name', () => {
    const lib = path.join(path.dirname(CCD), 'lib');
    const files = [CCD, ...fs.readdirSync(lib).filter((n) => n.endsWith('.sh')).map((n) => path.join(lib, n))];
    const writers: string[] = [];
    for (const f of files) {
      let fn = '';
      for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
        fn = /^([A-Za-z_][A-Za-z0-9_]*)\(\)\s*\{/.exec(line)?.[1] ?? fn;
        if (/^\s*#/.test(line)) continue;
        if (/_reg_set\s+\S+\s+uuid\b|>\s*"?\$REG\/[^\s"]*\.uuid\b/.test(line)) writers.push(fn);
      }
    }
    expect(writers).toEqual(['_conv_name']);
  });

  it('a lock file removed while a writer waited on it is no lock: the wait answers refused', () => {
    coordinator();
    const gone = holdASecond.replace('/bin/sleep 1;', `/bin/sleep 1; rm -f "$REG/.conv-${ID}.lock";`);
    expect(h.sh(`${gone} _conv_lock ${ID} 10; echo "rc=$? fd=$CONV_LOCK_FD"`)).toBe('rc=1 fd=');
  });

  it('a reap that ends with no row drops the conversation lock with the id\'s others', () => {
    fs.writeFileSync(lockOf('demo-gone'), '');
    h.sh('_ws_reap_lock_run reap ws-reap demo-gone busy true');
    expect(fs.existsSync(lockOf('demo-gone'))).toBe(false);
  });

  it('reg-lock-prune drops an old conversation lock of an id with no row', () => {
    fs.writeFileSync(lockOf('demo-gone'), '');
    const old = Date.now() / 1000 - 8 * 86_400;
    fs.utimesSync(lockOf('demo-gone'), old, old);
    expect(h.sh('cmd_reg_lock_prune')).toContain('removed 1 lock file(s)');
    expect(fs.existsSync(lockOf('demo-gone'))).toBe(false);
  });
});
