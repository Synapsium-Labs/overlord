/**
 * What `ccd hibernate --roll` says when it refuses a session that is not idle (#5670, slice restart-when-idle), and what the
 * server reads from that line (`renewalRefusal.ts#refusalOf`): the wait of a refused renewal turns on these words, so they are
 * pinned as the real ccd prints them. Each refusal is exit 3 and touches nothing.
 *
 * THE FIXTURE is `ccd-hibernate-roll.test.ts`'s: a fixture HOME, a stubbed `tmux` answering from files in it (here its capture can
 * fail too), a logged `systemctl`, and `cmd_ensure` stubbed to log its call.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { refusalOf, refusalWaits } from '../src/continuity/renewalRefusal.js';
import { boxed, makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-hibernate-busy-'); });
afterEach(() => { h.cleanup(); });

const ID = 'lane-a-project-a';
const UUID = 'a0000000-0000-4000-8000-000000000001';
const PID = '4242';
const regPath = (field: string): string => path.join(h.home, '.cc-sessions', `${ID}.${field}`);
const STUBS = `
  tmux() { echo "tmux $*" >> "$HOME/ccd-calls"
    case "$*" in *pane_active*) echo "1 200"; return 0 ;; esac
    case "$*" in *session_attached*) cat "$HOME/attached"; return 0 ;; esac
    case "\${1:-}" in
      has-session)     grep -q kill-session "$HOME/ccd-calls" 2>/dev/null && { echo "can't find session"; return 1; } ;;
      capture-pane)   [[ -e "$HOME/no-capture" ]] && return 3; cat "$HOME/pane" 2>/dev/null ;;
      list-panes)      echo ${PID} ;;
    esac; return 0; };
  systemctl() { echo "systemctl $*" >> "$HOME/ccd-calls"; return 0; };
  launchctl() { echo "launchctl $*" >> "$HOME/ccd-calls"; return 0; };
  sleep() { :; };
  cmd_ensure() { echo "ensure $*" >> "$HOME/ccd-calls"; echo "ensured $1"; };
`;
const pane = (text: string): void => { fs.writeFileSync(path.join(h.home, 'pane'), `${text}\n`); };
const live = (status: string): void => {
  const dir = path.join(h.home, '.claude', 'sessions'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${PID}.json`), JSON.stringify({ pid: Number(PID), status, statusUpdatedAt: 1 }));
};
const marker = (state: string): void => {
  const stopAt = Date.now() - 2 * 3_600_000;
  fs.writeFileSync(regPath('turn.json'), `${JSON.stringify({ v: 1, sessionId: UUID, state, event: 'Stop', at: stopAt, turnAt: stopAt - 60_000, stopAt, bg: 0, bgKinds: '', bgIds: '',
    err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 })}\n`);
};
const idle = (): void => {
  const wd = path.join(h.home, 'projects', 'project-a'); fs.mkdirSync(wd, { recursive: true });
  h.sh(`_reg_set ${ID} uuid ${UUID}; _reg_set ${ID} wrapper claude; _reg_set ${ID} home claude; _reg_set ${ID} project project-a; _reg_set ${ID} workdir ${wd}`);
  pane(boxed()); live('idle'); marker('done'); fs.writeFileSync(path.join(h.home, 'attached'), '0\n');
};
const roll = (): { rc: number; err: string } => {
  const out = h.sh(`${STUBS} ( cmd_hibernate --roll --surface agent --actor 'sweep:renew' ${ID} ) 2>"$HOME/err"; echo "rc=$?"`, { TMUX: '' });
  return { rc: Number(/rc=(\d+)\s*$/.exec(out)?.[1] ?? 'NaN'), err: fs.readFileSync(path.join(h.home, 'err'), 'utf8') };
};

describe('ccd hibernate --roll on a session that is not idle: its line, and the server\'s reading of it', () => {
  it('control: the fixture is idle, and the roll goes through', () => { idle(); const r = roll(); expect(r.rc, r.err).toBe(0); });

  it.each([
    ['the pane cannot be read', () => { fs.writeFileSync(path.join(h.home, 'no-capture'), ''); }, 'busy — pane-unreadable: tmux capture-pane rc=3', { reason: 'busy', cause: 'pane-unreadable' }, true],
    ['a dialog is open, so there is no input box', () => { pane('Do you want to proceed?\n❯ 1. Yes\n  2. No'); }, 'busy — no-box: no input box on screen, a dialog is open', { reason: 'busy', cause: 'no-box' }, true],
    ['a turn runs', () => { pane(`✻ Working… (esc to interrupt)\n${boxed()}`); }, 'busy — mid-turn', { reason: 'busy', cause: 'mid-turn' }, true],
    ['the turn marker reads working', () => { marker('working'); }, 'marker — the turn marker reads working, not done', { reason: 'marker', cause: 'working' }, true],
    ['the turn marker reads failed', () => { marker('failed'); }, 'marker — the turn marker reads failed, not done', { reason: 'marker', cause: 'failed' }, false],
    ['there is no turn marker', () => { fs.rmSync(regPath('turn.json')); }, 'marker — the turn marker reads nothing readable, not done', { reason: 'marker', cause: 'nothing-readable' }, false],
    ['the turn marker is torn', () => { fs.writeFileSync(regPath('turn.json'), '{"v":1,"sess'); }, 'marker — the turn marker reads nothing readable, not done', { reason: 'marker', cause: 'nothing-readable' }, false],
  ] as const)('%s', (_name, make, line, read, waits) => {
    idle(); make();
    const r = roll();
    expect(r.rc, r.err).toBe(3);
    expect(r.err.trim()).toBe(`ccd: session-busy: ${line}; nothing was touched`);
    expect(refusalOf(r.err)).toEqual(read); expect(refusalWaits(refusalOf(r.err))).toBe(waits);
    expect(fs.existsSync(regPath('hibernated')), 'it is not put to sleep').toBe(false);
    expect(h.calls().filter((l) => /kill-session|send-keys|paste-buffer|^systemctl .*(stop|kill|disable)|^ensure/.test(l)), 'nothing is stopped, woken or typed').toEqual([]);
  });
});
