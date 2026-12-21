// What the renewal host TYPES, by key (coordinator unattended work, plan Task M2-2 Step 1, spec §10.3 and §11.4). It drives
// `renewalWiring.ts#renewalHostOf`'s `send` with `sendPrompt` captured, so each case reads the text typed into the pane, never
// the table it came from. The coordinator's first prompt is its own row (the card, the probes, then the card's next steps in the
// same turn and the turn-close check); every other role's line is the shared row, unchanged; the continue nudge is its own row.
// The compaction texts: the coordinator's keeps the act it was about to take, inside the hook's one-line cap, and the Overlord's
// is byte for byte what it was before M2 (the clause sits in the coordinator's own argument, never in the shared keep-list).
import { describe, it, expect, vi } from 'vitest';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';

const typed: Array<{ id: string; text: string }> = [];
vi.mock('../src/inject/send.js', async (orig) => ({
  ...(await orig<typeof import('../src/inject/send.js')>()),
  sendPrompt: async (_d: unknown, id: string, text: string) => { typed.push({ id, text }); return { ok: true }; },
}));
const { renewalHostOf } = await import('../src/continuity/renewalWiring.js');

const host = renewalHostOf({ tmux: {}, queue: {}, time: { clock: { wall: () => 0 } } } as never, { startsOf: () => ({ ok: true, rows: [] }) } as never);
const typedFor = async (key: Parameters<typeof host.deliver>[1]): Promise<string> => {
  typed.length = 0;
  expect(await host.deliver('lane-a-proj', key)).toEqual({ kind: 'sent' });
  expect(typed).toHaveLength(1);
  return typed[0]!.text;
};

/** The shared first line as it stood before M2 (every role's but the Overlord's). */
const SHARED_FIRST = 'Read your card with `ccrc-api card`, then answer your probes with `ccrc-api probe`.';
/** The Overlord's compaction text before M2, as `ccd/lib/launch-profiles.json` projected it on main. */
const OVERLORD_COMPACT_ON_MAIN = 'Compaction instructions (overlord): keep, verbatim, every run id and its wave, each plan path and the step it is at, '
  + 'every claim id and path, every operator or Overlord ruling with its date, every open ask and item id, every mail you have not answered, '
  + 'every request id, and every operator message id you answered or owe an answer. Drop tool output, and follow any standing compaction '
  + 'instructions the operator gave. End the summary with the history node of this conversation and the line: check what you recall '
  + 'against ccrc history or the server before you act on it.';

describe('the renewal host types each row\'s own text (M2-2, M2-3)', () => {
  it('the coordinator\'s first prompt: card, probes, then the card\'s next steps in the same turn and the turn-close check', async () => {
    const text = await typedFor('coordinator-renewal-first-prompt');
    expect(text).toContain('Read your card with `ccrc-api card`');
    expect(text).toContain('answer your probes with `ccrc-api probe`');
    expect(text).toContain('in this same turn, take the next steps your card ends with');
    expect(text).toContain('run your turn-close check before the turn ends');
  });
  it('every other role\'s first line is the shared row, unchanged, and names no next step or check', async () => {
    const text = await typedFor('renewal-first-prompt');
    expect(text).toBe(SHARED_FIRST);
    expect(text).not.toContain('turn-close');
    expect(text).not.toContain('next steps');
  });
  it('the continue nudge: the card\'s next steps, and one line and a stop when they all wait on the operator', async () => {
    expect(await typedFor('renewal-continue-nudge'))
      .toBe('Continue with the next steps your card ends with. If they all wait on the operator, say so in one line and stop.');
  });
  it('the Overlord\'s first line names its doors and no ccrc-api', async () => {
    expect(await typedFor('overlord-first-prompt')).not.toContain('ccrc-api');
  });
});

describe('the compaction texts (M2-2, spec §11.4)', () => {
  const coord = FLEET_ROLES.coordinator.compactInstructions;
  it('the coordinator\'s keeps the act it was about to take and every ready step, and takes that act next', () => {
    expect(coord).toContain('the act you were about to take and every ready step, and take that act next');
  });
  it('the coordinator\'s stays one line of at most 600 characters, with no quote character', () => {
    expect(coord.length).toBeLessThanOrEqual(600);
    expect(coord).not.toMatch(/["'`\\$;\n]/);
  });
  it('the Overlord\'s is byte for byte what it was before M2', () => {
    expect(FLEET_ROLES.overlord.compactInstructions).toBe(OVERLORD_COMPACT_ON_MAIN);
  });
});
