// The Flows screen's words for assistive tech (`flows/flowWords.ts`, wave 5a fix round 1, F6).
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/apiError';
import { refusalText } from '../src/lib/refusalWords';
import {
  FLOW_MOVE_AFTER, FLOW_MOVE_BEFORE, FLOW_MOVE_CANCEL, FLOW_MOVE_CLOSE, FLOW_MOVE_LOADING, flowMoveCancelName, flowMoveCloseName,
  flowMoveConfirmName, flowMoveNotMoved, flowMoveNotPreviewed, flowMoveOfferName, FLOW_MOVE_NO_CHANGED, FLOW_MOVE_NO_REMOVED, flowMoveCurrentWords, flowMoveHistoryWords, flowMoveMappingWords, flowMoveOfferWord,
  FLOW_GATE_TEXT, FLOW_MOVE_GATE_TEXT, FLOW_STEP_SUBJECT_FLOW, FLOW_STEP_SUBJECT_MOVE, flowMovedSince, FLOW_SUPERSEDED_KEPT_NOTE, FLOW_SUPERSEDED_NOTE, flowEntryWords, flowPriorWords, flowStepNote, flowWouldWords, flowSupersededUnreadNote,
  stepButtonName, flowLastOutcomeWords, flowProgrammesStale, flowHereWords, FLOW_PROGRAMMES_BAD_ROW, FLOW_PROGRAMMES_NO_LIST,
  FLOW_HIDDEN_NO_LIST, failWord,
  FLOW_CONNECT_CANCELLED, FLOW_CONNECT_MISSED, flowConnectedWords, flowConnectingWords, flowDraggingWords, flowHandleName,
  FLOW_TEMPLATE_HIDE, FLOW_TEMPLATE_UNHIDE, FLOW_TEMPLATES_ALL_HIDDEN, flowShowHiddenWord, flowTemplateHideName, flowTemplateNotHidden,
  flowTemplateNotUnhidden, flowTemplateUnhideName, flowTemplateHiddenWords, flowTemplateUnhiddenWords,
  FLOW_OPEN_KIT, flowDefaultNeedsLine, flowDefaultNeedsOpensKit, flowNeedWords, flowNeedsLine, flowNeedsViewLine, flowPublishGated, flowRefusalNeeds, flowSkippedTemplatesLine, flowStaleHiddenWords,
  flowTemplatePackageWords, flowNeedsRefusedWhy, flowRequirementWords,
} from '../src/flows/flowWords';
import type { FlowNeed } from '../../shared/kit';

// Kit wave 15 PR A: the account gate's refusals of a Flows write, in words, read through `refusalText` (review 4863 F3).
describe("the account gate's words on the Flows page", () => {
  const refused = (code: string): ApiError => new ApiError(403, { ok: false, error: code });
  it('says each gate refusal in words, and is null for any other word', () => {
    for (const w of Object.keys(FLOW_GATE_TEXT)) expect(refusalText(refused(w), FLOW_GATE_TEXT), w).toBe(FLOW_GATE_TEXT[w as keyof typeof FLOW_GATE_TEXT]);
    expect(FLOW_GATE_TEXT['auth-off']).toContain('signed-in operator');
    // step-up-required is the step's, never a sentence; an unrelated word and an inherited key are not the gate's.
    for (const w of ['step-up-required', 'flow-pinned', 'conflict', 'toString']) expect(refusalText(refused(w), FLOW_GATE_TEXT), w).toBeNull();
  });
  it('names the act to press again after the step', () => {
    expect(flowStepNote('Publish')).toBe("Nothing changed yet. Confirm it's you, then press Publish again.");
  });
  it('says a superseded publish published nothing and read the draft again (D-9306)', () => {
    expect(FLOW_SUPERSEDED_NOTE).toMatch(/^Not published: the draft changed/);
    expect(FLOW_SUPERSEDED_NOTE).toContain('read again');
  });
  it('says when typing is kept over a superseded re-read, and when the re-read failed (review 4863 F4)', () => {
    expect(FLOW_SUPERSEDED_KEPT_NOTE).toMatch(/^Not published: the draft changed/);
    expect(FLOW_SUPERSEDED_KEPT_NOTE).toContain('kept, not saved');
    expect(flowSupersededUnreadNote('unavailable')).toBe(
      'Not published: the draft changed since this page read it, and it could not be read again (unavailable). What is on screen is kept.');
  });
});

// Kit wave 15 B6: what the engine did with the last reported outcome. Each case is red when its branch is deleted.
describe('the engine entry in words', () => {
  it('names the role of a send, and never the session or the mail', () => {
    expect(flowEntryWords('sent worker lane-a-session mail 4821')).toBe('sent to worker');
    expect(flowEntryWords('sent reviewer s1 mail 9')).not.toMatch(/s1|mail|9/);
  });
  it('gives the reason of a hold', () => {
    expect(flowEntryWords('held missing spec.path plan.path')).toBe('held: missing spec.path plan.path');
    expect(flowEntryWords('held absent')).toBe('held: absent');
    expect(flowEntryWords('held')).toBe('held');
  });
  it('reads shadow, observe, measure, an absent entry and a word it does not know as recorded, not sent', () => {
    for (const e of ['shadow', 'observe verify', 'measure approve', undefined, '', 'sent', 'sentinel worker', 'queued worker'])
      expect(flowEntryWords(e), String(e)).toBe('recorded, not sent');
  });
  // Kit wave 16: Live raised an item for the operator.
  it('says an approval item was raised as asked you, with its id', () => {
    expect(flowEntryWords('raised approval item 812')).toBe('asked you (item 812)');
    for (const e of ['raised approval item', 'raised approval', 'raised approval item 1 2', 'raised other item 4'])
      expect(flowEntryWords(e), e).toBe('recorded, not sent');
  });
});

// Kit wave 17 (M2's console half): who wrote the last outcome. Each case is red when its branch is dropped.
describe('the last outcome in words (flowLastOutcomeWords)', () => {
  const last = { blockId: 'gate', outcome: 'approved', wouldSend: 'observe verify' };
  it("says the operator's tick as 'You answered', with the gate's title and never 'Last reported'", () => {
    const w = flowLastOutcomeWords({ ...last, blockTitle: 'Approve the plan', by: 'operator' });
    expect(w).toBe('You answered Approve the plan → approved');
    expect(w).not.toMatch(/Last reported/);
  });
  it("names the gate by its id when its title is not known, for the operator's tick", () => {
    expect(flowLastOutcomeWords({ ...last, by: 'operator' })).toBe('You answered gate → approved');
    expect(flowLastOutcomeWords({ ...last, blockTitle: null, by: 'operator' })).toBe('You answered gate → approved');
  });
  it('reads a coordinator report, and an absent `by` (an older server), exactly as before', () => {
    expect(flowLastOutcomeWords({ ...last, blockTitle: 'Approve the plan', by: 'coordinator' }))
      .toBe('Last reported: Approve the plan → approved; the flow would observe verify');
    expect(flowLastOutcomeWords(last)).toBe('Last reported: gate → approved; the flow would observe verify');
  });
});

describe('what the flow would do (flowWouldWords, Kit wave 16)', () => {
  it('says a raise verdict as an ask that Shadow does not make', () => {
    expect(flowWouldWords('raise approval gate options=approved,changes')).toBe(
      'ask you at gate (approved, changes); your answer settles its item and the coordinator confirms nothing; in Shadow nothing is raised, so the coordinator reports the step after the gate');
    expect(flowWouldWords('raise approval g options=only')).toBe('ask you at g (only); your answer settles its item and the coordinator confirms nothing; in Shadow nothing is raised, so the coordinator reports the step after the gate');
  });
  it('says a hold verdict as a gate with too many outcomes', () => {
    expect(flowWouldWords('hold approval gate outcomes=7')).toBe('ask you at gate, but its 7 outcomes are more than an item offers, so it would hold');
  });
  it('leaves every other verdict as it is', () => {
    for (const v of ['observe verify', 'send worker verify', 'measure approve', '', 'raise approval gate', 'hold approval gate outcomes=x'])
      expect(flowWouldWords(v), v).toBe(v);
  });
});

describe('whether the coordinator went where the flow led', () => {
  it('says so when the newest report is the step the earlier report led to', () => {
    expect(flowPriorWords('verify', 'verify', 'Verify the build')).toBe('the coordinator then reported Verify the build, as the flow led');
  });
  it('says the coordinator went elsewhere when it is not', () => {
    expect(flowPriorWords('verify', 'build', 'Build')).toBe('the coordinator then reported Build, not where the flow led');
  });
  it('says nothing when no earlier report is on record', () => {
    expect(flowPriorWords(undefined, 'build', 'Build')).toBeNull();
  });
  it('says nothing after a move at or after the prior report, which placed the programme since (M3)', () => {
    expect(flowPriorWords('verify', 'build', 'Build', true)).toBeNull();
  });
  it('a move counts when it is at or after the prior report: before is false, after and a tie are true, order does not matter', () => {
    const move = (at: number) => ({ from: 1, to: 2, fromBlock: null, toBlock: null, picked: false, at });
    expect(flowMovedSince(5, [move(2)])).toBe(false);
    expect(flowMovedSince(5, [move(9)])).toBe(true);
    expect(flowMovedSince(5, [move(5)])).toBe(true);
    expect(flowMovedSince(5, [move(9), move(2)])).toBe(true);
    expect(flowMovedSince(5, [move(2), move(9)])).toBe(true);
    expect(flowMovedSince(5, [])).toBe(false);
    expect(flowMovedSince(5, undefined)).toBe(false);
  });
  it("says a move's refusals as a move of a programme's flow pin, never a change to a flow (M5)", () => {
    for (const w of Object.keys(FLOW_GATE_TEXT) as (keyof typeof FLOW_GATE_TEXT)[]) {
      expect(FLOW_MOVE_GATE_TEXT[w], w).not.toMatch(/change a flow/);
    }
    expect(FLOW_MOVE_GATE_TEXT['auth-off']).toContain("move a programme's flow pin");
    expect(FLOW_MOVE_GATE_TEXT['unauthenticated']).toContain("move a programme's flow pin");
    expect(FLOW_STEP_SUBJECT_MOVE).not.toBe(FLOW_STEP_SUBJECT_FLOW);
  });
});

describe("a movable step's accessible name", () => {
  it("keeps the step's own text and says when it is ccrc's locked one", () => {
    expect(stepButtonName({ kind: 'protocol', title: 'Open the wave', role: 'coordinator' }))
      .toBe('Open the wave, protocol, locked, coordinator: arrow keys move it');
  });
  it('says nothing of a lock on a step the operator owns', () => {
    expect(stepButtonName({ kind: 'instruction', title: 'Build it', role: 'worker' }))
      .toBe('Build it, instruction, worker: arrow keys move it');
    expect(stepButtonName({ kind: 'gate', title: 'Approve', role: 'operator' })).not.toContain('locked');
  });
  it('says the programmes read is stale, with why', () => {
    expect(flowProgrammesStale('unavailable')).toBe('Not read again: unavailable. What is shown may be out of date.');
  });
  it('names the programmes standing on the step, before the key hint (Kit wave 18)', () => {
    const b = { kind: 'instruction', title: 'Build it', role: 'worker' } as const;
    expect(stepButtonName(b, { titles: ['A', 'B'], ended: false }))
      .toBe('Build it, instruction, worker, 2 programmes here: A, B: arrow keys move it');
    expect(stepButtonName(b, { titles: ['A'], ended: true }))
      .toBe('Build it, instruction, worker, 1 programme here: A: arrow keys move it');
    expect(stepButtonName(b, undefined)).toBe('Build it, instruction, worker: arrow keys move it');
  });
  it('says who stands on a step once: one title, or two, and the step name carries the same sentence (fix round 1, F13)', () => {
    expect(flowHereWords({ titles: ['A'], ended: false })).toBe('1 programme here: A');
    expect(flowHereWords({ titles: ['A', 'B'], ended: true })).toBe('2 programmes here: A, B');
    const b = { kind: 'instruction', title: 'Build it', role: 'worker' } as const;
    expect(stepButtonName(b, { titles: ['A', 'B'], ended: false })).toContain(`, ${flowHereWords({ titles: ['A', 'B'], ended: false })}`);
  });
  it('says a programmes answer with no list, or a bad entry in it, in one short sentence with no em dash', () => {
    for (const w of [FLOW_PROGRAMMES_NO_LIST, FLOW_PROGRAMMES_BAD_ROW]) {
      expect(w, w).not.toContain('—');
      expect(w).not.toContain('.');
    }
    expect(FLOW_PROGRAMMES_BAD_ROW).not.toBe(FLOW_PROGRAMMES_NO_LIST);
  });
  it('says a hide answer with no list in one short sentence with no em dash (fix round 1, F5)', () => {
    expect(FLOW_HIDDEN_NO_LIST).not.toContain('—');
    expect(FLOW_HIDDEN_NO_LIST).not.toContain('.');
    expect(FLOW_HIDDEN_NO_LIST).toBe(FLOW_HIDDEN_NO_LIST.toLowerCase());
    expect(flowTemplateNotHidden(failWord(new Error(FLOW_HIDDEN_NO_LIST)))).toBe(`Not hidden: ${FLOW_HIDDEN_NO_LIST}`);
  });
  it('drops the key hint on a step the diagram cannot move (Kit wave 18, task 6)', () => {
    const b = { kind: 'instruction', title: 'Build it', role: 'worker' } as const;
    expect(stepButtonName(b, undefined, false)).toBe('Build it, instruction, worker');
    expect(stepButtonName({ kind: 'protocol', title: 'Open', role: 'coordinator' }, { titles: ['A'], ended: false }, false))
      .toBe('Open, protocol, locked, coordinator, 1 programme here: A');
  });
});

// Kit wave 18, task 6: connecting one step's outcome to another.
describe("an outcome handle's words", () => {
  it('names the handle for the outcome, its step and where it leads now', () => {
    expect(flowHandleName('done', 'Build it', 'Review')).toBe('Connect done from Build it; it leads to Review');
    expect(flowHandleName('done', 'Build it', null)).toBe('Connect done from Build it; it leads to nowhere yet');
  });
  it('says what connecting waits for, and what it did', () => {
    expect(flowConnectingWords('done', 'Build it')).toBe('Connecting done from Build it. Press a step to lead it there, or Escape to cancel.');
    expect(flowConnectedWords('done', 'Build it', 'Review')).toBe('done from Build it now leads to Review.');
    expect(FLOW_CONNECT_CANCELLED).toBe('Not connected.');
    expect(FLOW_CONNECT_MISSED).toBe('Not connected: release over a step.');
  });
  it('says what a pointer drag does, apart from a handle that waits (Kit wave 18, fix round 2: F6)', () => {
    const w = flowDraggingWords('done', 'Build it');
    expect(w).toBe('Connecting done from Build it. Release over a step to lead it there, or Escape to cancel.');
    expect(w).toContain('Release over a step');
    expect(w).not.toBe(flowConnectingWords('done', 'Build it'));
  });
  it('uses no em dash', () => {
    for (const w of [flowHandleName('a', 'b', null), flowConnectingWords('a', 'b'), flowDraggingWords('a', 'b'), flowConnectedWords('a', 'b', 'c'), FLOW_CONNECT_CANCELLED, FLOW_CONNECT_MISSED]) {
      expect(w).not.toContain('—');
    }
  });
});

// Kit wave 17: Move to vN. Every sentence the preview and the history show.
describe('the move to a newer version in words', () => {
  it('names the offer by the newest version', () => {
    expect(flowMoveOfferWord(3)).toBe('Move to v3');
  });
  it('says where the programme is now, and which fact says so', () => {
    expect(flowMoveCurrentWords({ blockId: 'build', title: 'Build it', source: 'report' }))
      .toBe("Now at Build it, where its coordinator's last report places it.");
    expect(flowMoveCurrentWords({ blockId: 'build', title: 'Build it', source: 'run' })).toBe('Now at Build it, where its runs place it.');
    expect(flowMoveCurrentWords({ blockId: 'build', title: null, source: 'run' })).toBe('Now at build, where its runs place it.');
    expect(flowMoveCurrentWords(null)).toBe('It is not on a step yet.');
  });
  it('says where it lands, by the three mappings', () => {
    expect(flowMoveMappingWords({ kind: 'maps', blockId: 'build', title: 'Build it' }, 3)).toBe('It lands on Build it, the step it is at now.');
    expect(flowMoveMappingWords({ kind: 'run', position: { blockId: null, why: 'before the first wave' } }, 3))
      .toBe('It lands where its runs place it on v3: before the first wave.');
    expect(flowMoveMappingWords({ kind: 'pick', options: [] }, 3)).toBe('The step it is at is not in v3. Pick the step it lands on.');
  });
  it('says the empty lists', () => {
    expect(FLOW_MOVE_NO_CHANGED).toBe('No step has a changed prompt.');
    expect(FLOW_MOVE_NO_REMOVED).toBe('No step is removed.');
  });
  it('says the refusal prefixes, the labels and the programme-named button names', () => {
    expect(flowMoveNotPreviewed('conflict: x')).toBe('Not previewed: conflict: x');
    expect(flowMoveNotMoved('conflict: x')).toBe('Not moved: conflict: x');
    expect([FLOW_MOVE_LOADING, FLOW_MOVE_CLOSE, FLOW_MOVE_CANCEL, FLOW_MOVE_BEFORE, FLOW_MOVE_AFTER]).toEqual(['Loading…', 'Close', 'Cancel', 'Before', 'After']);
    expect(flowMoveOfferName(3, 'Programme A')).toBe('Move to v3, Programme A');
    expect(flowMoveConfirmName('Programme A')).toBe('Confirm the move, Programme A');
    expect(flowMoveCancelName('Programme A')).toBe('Cancel the move, Programme A');
    expect(flowMoveCloseName('Programme A')).toBe('Close the preview, Programme A');
  });
  it('says the hide words and a refused hide or unhide', () => {
    expect([FLOW_TEMPLATE_HIDE, FLOW_TEMPLATE_UNHIDE]).toEqual(['Hide', 'Unhide']);
    expect(flowTemplateHideName('Lean')).toBe('Hide the template Lean');
    expect(flowTemplateUnhideName('Lean')).toBe('Unhide the template Lean');
    expect(flowShowHiddenWord(2)).toBe('Show hidden (2)');
    expect(FLOW_TEMPLATES_ALL_HIDDEN).toBe('Every template is hidden.');
    expect(flowTemplateHiddenWords('Lean')).toBe('Lean is hidden.');
    expect(flowTemplateUnhiddenWords('Lean')).toBe('Lean is back in the list.');
    expect(flowTemplateNotHidden('conflict: x')).toBe('Not hidden: conflict: x');
    expect(flowTemplateNotUnhidden('conflict: x')).toBe('Still hidden: conflict: x');
  });
  it('says one move of the history, and when the operator picked the step', () => {
    const m = { from: 1, to: 3, fromBlock: 'build', toBlock: 'verify', picked: false, at: 1 };
    expect(flowMoveHistoryWords(m)).toBe('Moved from v1 to v3, at verify');
    expect(flowMoveHistoryWords({ ...m, picked: true })).toBe('Moved from v1 to v3, at verify (picked)');
    expect(flowMoveHistoryWords({ ...m, toBlock: null })).toBe('Moved from v1 to v3, where its runs place it');
  });
});

// Kit wave 19, task 7: what a flow needs from the kit store, said in words, and when Publish waits for it.
describe('what a flow needs (Kit wave 19)', () => {
  const need = (n: Partial<FlowNeed>): FlowNeed => ({ package: 'package-a', source: 'source-a', why: 'absent', from: 'requires', ...n });
  it('counts the plugins, one or many', () => {
    expect(flowNeedsLine([need({}), need({ package: 'package-b' })])).toBe('Needs 2 plugins.');
    expect(flowNeedsLine([need({})])).toBe('Needs 1 plugin.');
  });
  it('says one sentence per reason, naming the plugin', () => {
    expect(flowNeedWords(need({ why: 'absent' }))).toBe('package-a is not in the kit store. Installing a package is not available yet.');
    expect(flowNeedWords(need({ why: 'untrusted-source', source: 'source-b' }))).toBe("package-a's source, source-b, is not trusted: trust it on the Kit page.");
    expect(flowNeedWords(need({ why: 'ambiguous', source: null, candidates: ['source-a', 'source-b'] })))
      .toBe('package-a is offered by two sources (source-a, source-b): name one under Plugins.');
    expect(flowNeedWords(need({ why: 'other-version' }))).toBe('The kit store holds package-a at another version: change or drop the version under Plugins.');
  });
  it('an untrusted need whose source is not known still says the source is not trusted', () => {
    expect(flowNeedWords(need({ why: 'untrusted-source', source: null }))).toBe("package-a's source is not trusted: trust it on the Kit page.");
  });
  it('an ambiguous need with no candidates read still says what to do', () => {
    expect(flowNeedWords(need({ why: 'ambiguous', source: null }))).toBe('package-a is offered by more than one source: name one under Plugins.');
  });
  it('read on the Kit page, only the pointer clause changes: no circular "on the Kit page", and Flows named for the Plugins list', () => {
    expect(flowNeedWords(need({ why: 'untrusted-source', source: 'source-b' }), 'kit')).toBe("package-a's source, source-b, is not trusted.");
    expect(flowNeedWords(need({ why: 'ambiguous', source: null, candidates: ['source-a', 'source-b'] }), 'kit'))
      .toBe('package-a is offered by two sources (source-a, source-b): name one in Flows, under Plugins.');
    expect(flowNeedWords(need({ why: 'ambiguous', source: null }), 'kit')).toBe('package-a is offered by more than one source: name one in Flows, under Plugins.');
    expect(flowNeedWords(need({ why: 'other-version' }), 'kit')).toBe('The kit store holds package-a at another version: change or drop the version in Flows, under Plugins.');
    expect(flowNeedWords(need({ why: 'absent' }), 'kit')).toBe(flowNeedWords(need({ why: 'absent' }), 'flows'));
    expect(flowNeedWords(need({ why: 'untrusted-source' }), 'flows')).toBe(flowNeedWords(need({ why: 'untrusted-source' })));
  });
  it('names the Open Kit door', () => { expect(FLOW_OPEN_KIT).toBe('Open Kit'); });
  // Red when Publish stops waiting on a saved draft's needs, or on a needs read that failed.
  it('gates Publish on a saved draft with needs or an unreadable read, never on a dirty draft, no needs or an older server', () => {
    const read = (n: FlowNeed[]) => ({ state: 'read' as const, needs: n });
    expect(flowPublishGated(read([need({})]), false)).toBe(true);
    expect(flowPublishGated({ state: 'unreadable', detail: 'x' }, false)).toBe(true);
    expect(flowPublishGated(read([]), false)).toBe(false);
    expect(flowPublishGated(undefined, false)).toBe(false);
    // Dirty: Publish saves first, and the save's answer decides.
    expect(flowPublishGated(read([need({})]), true)).toBe(false);
  });
  it('says a view in one line: the count, or why the store could not be read', () => {
    expect(flowNeedsViewLine({ state: 'read', needs: [need({})] })).toBe('Needs 1 plugin.');
    expect(flowNeedsViewLine({ state: 'read', needs: [] })).toBe('');
    expect(flowNeedsViewLine({ state: 'unreadable', detail: 'disk gone' })).toBe('The kit store could not be read: disk gone');
    expect(flowNeedsViewLine({ state: 'unreadable', detail: '' })).toBe('The kit store could not be read, so what this flow needs is not known.');
  });
  it('a version\'s needs are headed with that version, so they never pose as the draft\'s', () => {
    expect(flowNeedsViewLine({ state: 'read', needs: [need({}), need({ package: 'package-b' })] }, 3)).toBe('v3 needs 2 plugins.');
    expect(flowNeedsViewLine({ state: 'read', needs: [need({})] }, 3)).toBe('v3 needs 1 plugin.');
    expect(flowNeedsViewLine({ state: 'read', needs: [] }, 3)).toBe('');
    expect(flowNeedsViewLine({ state: 'unreadable', detail: 'disk gone' }, 3)).toBe('The kit store could not be read: disk gone');
  });
  it('says what a default the store no longer serves means: new programmes are pinned to it anyway', () => {
    expect(flowDefaultNeedsLine({ state: 'read', needs: [need({}), need({ package: 'package-b' })] }, 4)).toBe('v4 needs 2 plugins: new programmes are pinned to it anyway.');
    expect(flowDefaultNeedsLine({ state: 'read', needs: [need({})] }, 4)).toBe('v4 needs 1 plugin: new programmes are pinned to it anyway.');
    expect(flowDefaultNeedsLine({ state: 'read', needs: [] }, 4)).toBe('');
    expect(flowDefaultNeedsLine({ state: 'unreadable', detail: 'disk gone' }, 4)).toBe('The kit store could not be read: disk gone');
    expect(flowDefaultNeedsLine(undefined, 4)).toBe('');
  });
  // Review 6213 F2: a version that cannot be had is the flow's failure, not the kit store's, so it has no Open Kit either.
  it('says a default whose newest version cannot be had as that, with its reason, and offers Open Kit for the store only', () => {
    expect(flowDefaultNeedsLine({ state: 'version-unreadable', detail: 'flow 4 has no version 4' }, 4)).toBe('What v4 needs is not known: flow 4 has no version 4');
    expect(flowDefaultNeedsOpensKit({ state: 'version-unreadable', detail: 'x' })).toBe(false);
    expect(flowDefaultNeedsOpensKit({ state: 'unreadable', detail: 'x' })).toBe(true);
    expect(flowDefaultNeedsOpensKit({ state: 'read', needs: [need({})] })).toBe(true);
  });
  // Review 6213 F1: a store never seeded holds nothing, and its remedy is the seed, not an install.
  it('says a need of a store that was never seeded with the seed as its remedy, in both places', () => {
    expect(flowNeedWords(need({ why: 'not-seeded', package: 'superpowers', source: null, from: 'skill' })))
      .toBe('superpowers is not in the kit store, which is not seeded yet: apply the seed on the Kit page.');
    expect(flowNeedWords(need({ why: 'not-seeded', package: 'superpowers', source: null, from: 'skill' }), 'kit'))
      .toBe('superpowers is not in the kit store, which is not seeded yet.');
    const n = need({ why: 'not-seeded' });
    expect(flowRefusalNeeds(new ApiError(409, { error: 'needs-packages', detail: 'needs 1 plugin', needs: [n] }))).toEqual({ state: 'read', needs: [n] });
  });
  it('says why a write was refused, after "Not published:" and the like', () => {
    expect(flowNeedsRefusedWhy({ state: 'read', needs: [need({})] })).toBe('the kit store cannot serve this flow');
    expect(flowNeedsRefusedWhy({ state: 'unreadable', detail: 'x' })).toBe('the kit store could not be read');
  });
  it('says an ambiguous need by its count of sources, however many', () => {
    expect(flowNeedWords(need({ why: 'ambiguous', source: null, candidates: ['source-a', 'source-b', 'source-c'] })))
      .toBe('package-a is offered by 3 sources (source-a, source-b, source-c): name one under Plugins.');
  });
  it('reads a needs-packages refusal and a store-unreadable one off the wire, and nothing else', () => {
    const n = need({});
    expect(flowRefusalNeeds(new ApiError(409, { error: 'needs-packages', detail: 'needs 1 plugin(s)', needs: [n] }))).toEqual({ state: 'read', needs: [n] });
    expect(flowRefusalNeeds(new ApiError(503, { error: 'store-unreadable', detail: 'disk gone' }))).toEqual({ state: 'unreadable', detail: 'disk gone' });
    expect(flowRefusalNeeds(new ApiError(503, { error: 'store-unreadable' }))).toEqual({ state: 'unreadable', detail: '' });
    for (const e of [new ApiError(409, { error: 'conflict' }), new ApiError(409, { error: 'needs-packages' }), new ApiError(409, { error: 'needs-packages', needs: 'x' }),
      new ApiError(409, { error: 'needs-packages', needs: [{ nope: 1 }] }), new ApiError(409, null), new Error('x'), null,
      // An empty list is no needs view (a refusal that names nothing to mend), and an unknown why is a newer server's word.
      new ApiError(409, { error: 'needs-packages', needs: [] }),
      new ApiError(409, { error: 'needs-packages', needs: [{ ...n, why: 'newer-word' }] }),
      new ApiError(409, { error: 'needs-packages', needs: [n, { ...n, from: 'elsewhere' }] })]) {
      expect(flowRefusalNeeds(e), String(e)).toBeNull();
    }
  });
  // Kit W24, kit-flow-budget-1: the one refusal that carries its sentence in the detail, said after "Not published:", "Not changed:" or "Not moved:".
  it('says a flow-too-large refusal as its detail, with no code in front, and is not a needs view', () => {
    const detail = "this version's packages alone make a kit of 1248 bytes, over the launch limit of 1024";
    const e = new ApiError(409, { ok: false, error: 'flow-too-large', detail });
    expect(failWord(e)).toBe(detail);
    expect(flowRefusalNeeds(e)).toBeNull();
    expect(failWord(new ApiError(409, { ok: false, error: 'conflict', detail: 'x' }))).toBe('conflict: x');
  });
  it('says a listed requirement as the kit store names it', () => {
    expect(flowRequirementWords({ package: 'package-a', source: 'source-a' })).toBe('package-a@source-a');
    expect(flowRequirementWords({ package: 'package-a', source: 'source-a', version: '1.0.0' })).toBe('package-a@source-a 1.0.0');
  });
  it('says a package template chip, the skipped line and a stale hidden row', () => {
    expect(flowTemplatePackageWords({ name: 'package-a', version: '1.2.0' })).toBe('from package-a 1.2.0');
    expect(flowSkippedTemplatesLine(1)).toBe('1 package template could not be read.');
    expect(flowSkippedTemplatesLine(3)).toBe('3 package templates could not be read.');
    expect(flowStaleHiddenWords('package-a:lean')).toBe('package-a:lean: no longer offered');
  });
});
