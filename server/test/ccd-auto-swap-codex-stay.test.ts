// D-9718: a serving row is never moved between two Codex-backed lanes for preference alone. Each such lane keeps the
// model's reasoning in its own store, so the move drops the reasoning behind every earlier turn. A limit, a ceiling
// or a hard block still moves the row, and a move between a Codex lane and any other lane is unchanged. The affinity
// fixture is `ccd-auto-swap-hold.test.ts`'s (every gate open but the one under test).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness, WIDE_PANE } from './ccdWsHelpers.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-auto-swap-codex-stay-'); });
afterEach(() => { h.cleanup(); });

const ID = 'claude-demo';
const PANE_PID = '4242';

const seed = (): void => {
  fs.mkdirSync(path.join(h.home, 'projects', 'demo'), { recursive: true });
  h.sh(`_reg_set ${ID} uuid 11111111-1111-4111-8111-111111111111
    _reg_set ${ID} project demo
    _reg_set ${ID} workdir "$HOME/projects/demo"
    _reg_set ${ID} wrapper claude
    _reg_set ${ID} started 1`);
};

const idleStatus = (): void => {
  const dir = path.join(h.home, '.claude', 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${PANE_PID}.json`), JSON.stringify({ status: 'idle', statusUpdatedAt: 1 }));
};

/** The affinity fixture, with `codex` naming the lanes the roster calls Codex-backed; `full` puts the row's own lane at
 *  its ceiling (`_avail` refuses it), every other lane having room. */
const affinity = (codex: string, full = false): string => `
  CCRC_CODEX_BACKEND=(${codex});
  tmux() { ${WIDE_PANE} case "\${1:-}" in
             capture-pane) printf '%s\\n' "────────────────────────" "❯ " "────────────────────────" ;;
             list-panes)   echo ${PANE_PID} ;;
           esac; return 0; };
  _swap_target() { echo claude9; }; _avail() { ${full ? '[[ "$1" != claude ]]' : 'return 0'}; };
  _dispatch_swap() { echo "dispatch $1 -> $2" >> "$HOME/ccd-calls"; };
`;

const rescue = (codex: string): string => `
  CCRC_CODEX_BACKEND=(${codex});
  tmux() { ${WIDE_PANE} case "\${1:-}" in
             capture-pane) echo "API Error: 429 Too Many Requests" ;;
           esac; return 0; };
  _swap_target() { echo claude9; }; _avail() { return 0; };
  _dispatch_swap() { echo "dispatch $1 -> $2" >> "$HOME/ccd-calls"; };
`;

const standdowns = (): string[] => {
  const f = path.join(h.home, '.cc-sessions', 'swap.log');
  return (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '').split('\n').filter((l) => l.includes(`stand-down ${ID}: codex-store`));
};

describe('_auto_swap_check between two Codex-backed lanes (D-9718)', () => {
  it('a serving row on a Codex lane is not moved to another Codex lane: one stand-down line, nothing stamped', () => {
    seed(); idleStatus();
    h.sh(`${affinity('claude claude9')} _auto_swap_check ${ID}; _auto_swap_check ${ID}`);
    expect(h.calls().join('\n')).not.toContain('dispatch');
    expect(standdowns()).toHaveLength(1);
    expect(h.reg(ID, 'lastswap'), 'a stood-down tick stamps nothing').toBeNull();
  });

  it('a Codex lane at its ceiling still moves to another Codex lane', () => {
    seed(); idleStatus();
    h.sh(`${affinity('claude claude9', true)} _auto_swap_check ${ID}`);
    expect(h.calls().join('\n')).toContain(`dispatch ${ID} -> claude9`);
    expect(standdowns()).toEqual([]);
  });

  it('a hard-blocked row is still rescued from one Codex lane to another', () => {
    seed();
    h.sh(`${rescue('claude claude9')} _auto_swap_check ${ID}`);
    expect(h.calls().join('\n')).toContain(`dispatch ${ID} -> claude9`);
  });

  it.each([
    ['from a Codex lane to another lane', 'claude'],
    ['from another lane to a Codex lane', 'claude9'],
    ['between two lanes neither of which is Codex', 'lane-x'],
  ])('control: a move %s is unchanged', (_what, codex) => {
    seed(); idleStatus();
    h.sh(`${affinity(codex)} _auto_swap_check ${ID}`);
    expect(h.calls().join('\n')).toContain(`dispatch ${ID} -> claude9`);
    expect(standdowns()).toEqual([]);
  });
});
