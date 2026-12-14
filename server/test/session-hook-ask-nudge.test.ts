// The closing-question nudge (D-9721): a fleet coordinator, worker or reviewer that ends its turn with a question in its
// pane, and neither raised an item nor sent mail that turn, left the question where nobody reads it (measured on one fleet:
// 53 such turns, 85 idle hours). At that main-thread Stop the hook prints one Stop block, so Claude Code continues the turn
// and the session raises the question (a coordinator) or mails it to its coordinator (a child).
//
// Runs ccd/session-hook.sh for real in a fixture HOME, with a fixture transcript. No live box, never the live HOME.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const ID = 'lane-a-project-a';
const UUID = '00000000-0000-4000-8000-000000000001';
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';

let home: string;
const reg = (...p: string[]): string => path.join(home, '.cc-sessions', ...p);
beforeEach(() => {
  home = mkTmp('ccrc-hook-ask-nudge-');
  fs.mkdirSync(reg(), { recursive: true });
  fs.writeFileSync(reg(`${ID}.generation`), GENERATION);
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(home, 'bin', 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
  // Any report the hook sends goes nowhere: this suite reads only stdout.
  fs.writeFileSync(path.join(home, '.local', 'bin', 'ccrc-api'), '#!/bin/sh\ncat >/dev/null\nprintf "http 200\\n" >&2\nexit 0\n', { mode: 0o755 });
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

let n = 0;
const uuid = (): string => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const prompt = (text: string): object => ({ type: 'user', uuid: uuid(), isSidechain: false, message: { role: 'user', content: text } });
const say = (text: string): object => ({ type: 'assistant', uuid: uuid(), isSidechain: false,
  message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text }] } });
const bash = (command: string): object[] => {
  const id = `toolu_${++n}`;
  return [
    { type: 'assistant', uuid: uuid(), isSidechain: false,
      message: { role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } },
    { type: 'user', uuid: uuid(), isSidechain: false, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } },
  ];
};
const transcript = (rows: object[]): string => {
  const f = path.join(home, `${UUID}.jsonl`);
  fs.writeFileSync(f, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return f;
};
const stop = (rows: object[], over: Record<string, unknown> = {}): string => {
  const r = spawnSyncGroup('bash', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'Stop', session_id: UUID, transcript_path: transcript(rows), cwd: home, stop_hook_active: false, ...over }),
    encoding: 'utf8', timeout: 30_000,
    env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
      TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION, CCRC_DOOR_NONCE_SHA256: '' },
  });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  return String(r.stdout);
};
const block = (out: string): { decision: string; reason: string } | null => {
  const l = out.split('\n').filter((x) => x.startsWith('{'));
  return l.length === 1 ? JSON.parse(l[0]!) as { decision: string; reason: string } : null;
};
const ASKS = [prompt('ccrc-mail: you have new mail.'), say('Run 12 is green.\n\nShould I land it now, or wait for the review?')];

describe('the closing-question nudge (D-9721)', () => {
  it('a coordinator whose turn ends with a question, with no item raised and no mail sent, gets one Stop block naming the item door', () => {
    fs.writeFileSync(reg(`${ID}.profile`), 'coordinator\n');
    const b = block(stop(ASKS));
    expect(b?.decision).toBe('block');
    expect(b?.reason).toContain('Waiting-on-you item');
    expect(b?.reason).toContain('ccrc-api items raise');
  });
  it('a worker gets the block too, naming its coordinator, not the item door', () => {
    fs.writeFileSync(reg(`${ID}.profile`), 'worker\n');
    const b = block(stop(ASKS));
    expect(b?.decision).toBe('block');
    expect(b?.reason).toContain('your coordinator');
    expect(b?.reason).not.toContain('items raise');
  });
  it('trailing markup after the question mark still reads as a question', () => {
    fs.writeFileSync(reg(`${ID}.profile`), 'coordinator\n');
    expect(block(stop([prompt('go'), say('Which of the three should I take?**')]))?.decision).toBe('block');
  });
  it('a turn that raised an item, or sent mail, is answered: nothing is printed', () => {
    fs.writeFileSync(reg(`${ID}.profile`), 'coordinator\n');
    expect(stop([prompt('go'), ...bash('ccrc-api items raise project-a --json -'), say('Raised item 7. Which option do you prefer?')])).toBe('');
    expect(stop([prompt('go'), ...bash('ccrc-api mail send --to peer-a --json -'), say('Mailed the peer. Is the build green?')])).toBe('');
  });
  it('a turn that ends with no question prints nothing', () => {
    fs.writeFileSync(reg(`${ID}.profile`), 'coordinator\n');
    expect(stop([prompt('go'), say('Is it green? Yes: run 12 passed, and I dispatched wave 3.')])).toBe('');
  });
  it('a continuation from a Stop block is never blocked again (stop_hook_active)', () => {
    fs.writeFileSync(reg(`${ID}.profile`), 'coordinator\n');
    expect(stop(ASKS, { stop_hook_active: true })).toBe('');
  });
  it('plain, a row with no profile, a subagent and the off switch print nothing', () => {
    fs.writeFileSync(reg(`${ID}.profile`), 'plain\n');
    expect(stop(ASKS)).toBe('');
    fs.rmSync(reg(`${ID}.profile`));
    expect(stop(ASKS)).toBe('');
    fs.writeFileSync(reg(`${ID}.profile`), 'coordinator\n');
    expect(stop(ASKS, { agent_id: 'a0000000000000001' })).toBe('');
    fs.writeFileSync(reg('ask-nudge-off'), '');
    expect(stop(ASKS)).toBe('');
  });
  it('a session with a door (the Overlord) prints nothing: it has its own reply arm', () => {
    fs.writeFileSync(reg(`${ID}.profile`), 'coordinator\n');
    const r = spawnSyncGroup('bash', [HOOK], {
      input: JSON.stringify({ hook_event_name: 'Stop', session_id: UUID, transcript_path: transcript(ASKS), cwd: home, stop_hook_active: false }),
      encoding: 'utf8', timeout: 30_000,
      env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`, TMUX_PANE: '%1',
        CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION, CCRC_DOOR_NONCE_SHA256: 'a'.repeat(64) },
    });
    expect(String(r.stdout).split('\n').filter((x) => x.includes('"decision"'))).toEqual([]);
  });
});
