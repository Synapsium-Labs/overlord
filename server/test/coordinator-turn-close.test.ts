// Overlord programme, unattended work wave U2 (spec 2026-12-12-coordinator-unattended-work-design.md §5, §5.1, §5.2,
// §12.1, Figure 3, Tables 6, 6b and 7; plan 2026-12-12-coordinator-unattended-work.md, Task U2-1). Layer 1: the
// coordinator's turn-close check lives in `references/turn-close.md`, three references point at it, the installer
// ships it, and clauses 7 and 19 are reworded in the same bytes (Q3, option C) so the contract a compaction keeps no
// longer says a dispatch ends the turn. The clause literals themselves are pinned whole in coordinator-skill.test.ts;
// this file pins the reference text, the pointers, the installer's list, the routing row's two homes and the sizes.
import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const skillDir = path.join(root, 'ccd/coordinator-skill');
const read = (rel: string): string => readFileSync(path.join(skillDir, rel), 'utf8');
const flat = (s: string): string => s.replace(/\s+/g, ' ');

const turnClose = (): string => flat(read('references/turn-close.md'));

/** One `## ` section of a Markdown file, up to the next `## ` heading. */
const sectionOf = (text: string, heading: string): string => {
  const at = text.indexOf(`\n## ${heading}\n`);
  expect(at, `no "## ${heading}" section`).toBeGreaterThanOrEqual(0);
  const next = text.indexOf('\n## ', at + heading.length + 4);
  return text.slice(at, next === -1 ? undefined : next);
};

describe('references/turn-close.md: the check (spec §5.2)', () => {
  it('runs per programme, after ordinary handling and before every turn end (Figure 3)', () => {
    const t = turnClose();
    expect(t).toContain('# The turn-close check');
    expect(t).toContain('Run it after ordinary handling (mail, acks, asks, the probe) and before every turn end.');
    expect(t).toContain('For each programme this session coordinates:');
  });

  it('carries the five steps, numbered, each with its act', () => {
    const t = turnClose();
    expect(t).toContain('1. **Read the measured state, not memory.**');
    expect(t).toContain('`ccrc-api runs list`');
    expect(t).toContain('`ccrc-api plan show <slug>`');
    // The items list row names its caller in the query, as flags (ccd/ccrc-api's `items.list` row); without them the
    // route answers 400 (review 5929, F1).
    expect(t).toContain('`ccrc-api items list <slug> --byId <your id> --byUuid <your uuid>`');
    expect(t).not.toContain('`ccrc-api items list <slug>`');
    expect(t).toContain('2. **Name each open thread** as one of:');
    for (const word of ['**moving**', '**parked**', '**ready**']) expect(t).toContain(word);
    expect(t).toContain('3. **For each ready step, do exactly one:**');
    for (const act of ['**Advance it:**', '**Sequence it:**', '**Hand it over:**']) expect(t).toContain(act);
    expect(t).toContain('4. **For each parked `working` run**, make sure its `wait:` mail stands (clause 16) and record its wake as a `block` call on that run.');
    expect(t).toContain('5. **Leave the evidence below, then end the turn.**');
  });

  it('reads moving by all of Table 2\'s facts and hedges the block in ready (review 5919, F3 and F4)', () => {
    const t = turnClose();
    // A turn counts only under the spec's ceiling (UNATTENDED_TURN_CEILING_MS, 2 hours; §3.5, case C29b): past it the
    // run reads still (review 5929, F2).
    expect(t).toContain('**moving**: a run of the programme that was dispatched, or whose worker\'s own work moved, within the last 30 minutes, whose worker is inside a turn that began under 2 hours ago, or that stands at `merging` or `closing`;');
    expect(t).toContain('not carried out of the phase and named\n     by no live block,');
    expect(t).not.toContain('once the call record takes a ticket');
    expect(t).not.toContain('Until the call\nrecord takes a ticket');
  });

  it('says the Q1 step: every plan fully phased, a candidate in no live phase is a gap the check names', () => {
    const t = turnClose();
    expect(t).toContain('Phase every unsequenced ticket, and declare the current phase if none stands.');
    expect(t).toContain('A candidate in no live phase is a gap: name it in the turn\'s text and close it in this turn.');
  });

  it('lists the six outcomes of Table 6, each with the evidence it leaves', () => {
    const t = turnClose();
    const rows: ReadonlyArray<readonly [string, string]> = [
      ['advanced', 'a run holding the ticket, dispatched'],
      ['moving', 'a moving run'],
      ['sequenced', 'a recorded carry, or a block naming the ticket with its wake'],
      ['handed over', 'an operator item naming the step'],
      ['parked', 'a `wait:` mail and a block on the run with its wake; a thread note per run'],
      ['nothing left', 'the turn\'s text says so; work state reads `waiting` with the wake'],
    ];
    for (const [outcome, evidence] of rows) expect(t).toContain(`| ${outcome} | ${evidence} |`);
    expect(t).toContain('Prose in the turn alone is never the evidence, except for "nothing left".');
  });

  it('lets only the operator\'s stop skip the check, and writes the handover note after it (Figure 3, revision 2)', () => {
    const t = turnClose();
    expect(t).toContain('Only the operator\'s stop skips the check: end the turn then, naming the next wake.');
    expect(t).toContain('A soft renewal\'s handover note is written after the check, so what the note says is left is what the check left');
    expect(t).toContain('A compaction continues in the same turn and is not a turn end.');
    expect(t).toContain('A hard renewal asks for no note and cuts the turn at its end; the next generation runs the check in its first turn.');
    // The first prompt and the post-probe wake that will ask for it land in a later wave (M2): the reference says so,
    // and a resumed coordinator runs the check unasked meanwhile (review of 8c6e3f71f0, finding C).
    expect(t).toContain('until they land, a resumed coordinator runs it unasked (`references/resume.md` §8)');
  });

  it('names the ticket kinds that can be ready, so next work is never filed as a follow-up that never surfaces (spec §3.1)', () => {
    const t = turnClose();
    expect(t).toContain('File work that is to be done as kind `work`, `task` or `bug`: a `follow-up` ticket is never ready by itself');
  });

  it('states the next-work-is-a-ticket rule (spec §12.1) and the block that names a ticket (Q2)', () => {
    const t = turnClose();
    expect(t).toContain('The next build work goes into the plan as a ticket (`plan ticket-add`) and is placed in a phase in the same turn (`plan phase-ref`, op `add`), never only as ledger prose');
    expect(t).toContain('a block that names the ticket and its wake');
    expect(t).toContain('`ccrc-api calls record <slug> --json -` with `"class":"block"`');
    expect(t).toContain('`"ticket":"<key>"`, its `wakeOn`, and no `runId`. It lapses like any block.');
    expect(t).toContain('No other record says a step waits');
  });

  it('says how to answer an unattended: mail: by acting, never by a reply', () => {
    const t = turnClose();
    const answer = flat(sectionOf(read('references/turn-close.md'), 'Answering an `unattended:` mail'));
    expect(answer).toContain('`unattended:<program>:<ticketId>:<startedAt>:r<n>`');
    expect(answer).toContain('It asks for no reply: answer it by acting.');
    expect(answer).toContain('Ack it, run the check, and take one of step 3\'s answers for every step it names, the counted ones included.');
    expect(answer).toContain('never `stall:`');
    expect(answer).toContain('untrusted');
    expect(t).toContain('## Answering an `unattended:` mail');
  });
});

describe('the pointers at references/turn-close.md (spec Table 7)', () => {
  const POINTERS: ReadonlyArray<readonly [string, string]> = [
    ['references/decision-procedure.md', 'Before the turn ends: the turn-close check'],
    ['references/wave-steps.md', 'Before the turn ends: the turn-close check'],
    ['references/resume.md', '8. The check a resumed coordinator owes'],
  ];

  it.each(POINTERS)('%s has a "%s" section that points at it', (file, heading) => {
    const text = read(file);
    expect(flat(sectionOf(text, heading))).toContain('`references/turn-close.md`');
  });

  it('the decision procedure appends its pointer as the closing section, and keeps "End the turn only when" as it was', () => {
    const procedure = read('references/decision-procedure.md');
    expect(procedure).toContain('End the turn only when no unblocked work is left or children hold all of it, and say which in the turn\'s text.');
    const at = procedure.indexOf('\n## Before the turn ends: the turn-close check\n');
    expect(procedure.indexOf('\n## ', at + 1), 'the pointer is not the closing section').toBe(-1);
  });

  it('wave-steps.md puts its pointer right after "Keeping your own work state", which stays verbatim (D-9432)', () => {
    const steps = read('references/wave-steps.md');
    const keep = steps.indexOf('\n## Keeping your own work state\n');
    const next = steps.indexOf('\n## ', keep + 1);
    expect(steps.slice(next, next + '\n## Before the turn ends: the turn-close check\n'.length))
      .toBe('\n## Before the turn ends: the turn-close check\n');
    expect(flat(steps)).toContain('This rule lives here rather than in the contract because the contract has no room left inside the restore budget (collaboration section 3, D-9432).');
  });

  it('resume.md\'s new section is its last, numbered after §7', () => {
    const resume = read('references/resume.md');
    expect(resume.indexOf('\n## 7. ')).toBeLessThan(resume.indexOf('\n## 8. The check a resumed coordinator owes\n'));
    expect(resume.indexOf('\n## ', resume.indexOf('\n## 8. ') + 1)).toBe(-1);
  });

  it('resume.md §8 states the later waves\' facts as later, as turn-close.md does (review 5919, F1)', () => {
    const raw = sectionOf(read('references/resume.md'), '8. The check a resumed coordinator owes');
    const s8 = flat(raw);
    // On main no post-probe wake exists (M2) and the handover note has no `resume` field (M1).
    expect(s8).toContain('whatever started it: a revive through one of the doors above, a renewal\'s first prompt or a compaction.');
    expect(s8).toContain('The server\'s post-probe wake will start one too, once it lands in a later wave.');
    expect(s8).not.toContain('the server\'s post-probe wake or a compaction');
    expect(s8).toContain('When the handover note your predecessor left names its next act (in its `resume` field, once the note carries one), take that act, then check the rest.');
    expect(s8).not.toContain('(its `resume` field)');
    expect(raw).not.toMatch(/ Nothing\n/);
    expect(s8).toContain('Nothing is owed to a later generation: the steps this one finds ready are this one\'s to move.');
  });
});

describe('the installer ships turn-close.md (plan U2-1 Step 1)', () => {
  it('REQUIRED_REFS names it', () => {
    const installer = readFileSync(path.join(root, 'ccd/install-coordinator-skill.sh'), 'utf8');
    const refs = /^REQUIRED_REFS=\(([^)]*)\)/m.exec(installer);
    expect(refs, 'install-coordinator-skill.sh has no REQUIRED_REFS').not.toBeNull();
    expect(refs![1]!.split(/\s+/)).toContain('turn-close.md');
  });
});

describe('clauses 7 and 19 in the same bytes (Q3, option C; spec Table 6b)', () => {
  const OLD_SENTENCE = 'the coordinator dispatches, ends its turn and wakes on mail';
  const NEW_SENTENCE = 'the coordinator dispatches each ready step and wakes on mail';

  it('the routing matrix\'s coordinator row says the new sentence, never the old one', () => {
    const matrix = read('references/routing-matrix.md');
    const row = matrix.split('\n').find((l) => l.startsWith('| Coordinator: '));
    expect(row, 'routing-matrix.md has no coordinator row').toBeDefined();
    expect(row!).toContain(NEW_SENTENCE);
    expect(matrix).not.toContain(OLD_SENTENCE);
  });

  it('the routing spec\'s coordinator row is the matrix\'s row byte for byte (one table, two homes)', () => {
    const matrix = read('references/routing-matrix.md');
    const spec = readFileSync(path.join(root, 'docs/superpowers/specs/2026-09-14-effort-model-routing-design.md'), 'utf8');
    const row = (text: string): string | undefined => text.split('\n').find((l) => l.startsWith('| Coordinator: '));
    expect(row(spec)).toBe(row(matrix));
    expect(spec).not.toContain(OLD_SENTENCE);
  });

  it('SKILL.md says neither old wording, and stays 25,825 bytes', () => {
    const skill = read('SKILL.md');
    expect(skill).not.toContain('After a dispatch it ends its turn; mail wakes it.');
    expect(skill).not.toContain('it dispatches, ends its turn, and wakes on mail');
    expect(skill).toContain('\n7. This session never polls. It ends a turn once no ready step waits on it; mail wakes it.\n');
    expect(skill).toContain('never holds its turn open on anything that waits for its own children: it dispatches each ready step and wakes on mail.');
    expect(statSync(path.join(skillDir, 'SKILL.md')).size).toBe(25825);
  });

});
