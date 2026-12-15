// The capture transcript's reader (`shared/ownListsTranscript.ts#ownListsOfTranscript`): what it reads from the four
// committed start-loads fixtures and from transcripts edited from them (own lists W1b). The jq twin is held equal by
// `own-lists-transcript-parity.test.ts`.
import { describe, it, expect } from 'vitest';
import { ownListsOfTranscript } from '../../shared/ownListsTranscript.js';
import { EDITED_TRANSCRIPTS, FIXTURE_NAMES, PLUGIN_AGENT_TYPE, PLUGIN_SKILL, fixtureText } from './ownListsTranscriptCases.js';

const SKILLS = [
  'ccrc-overlord', 'claude-api', 'code-review', 'dataviz', 'fewer-permission-prompts', 'init', 'keybindings-help', 'loop',
  'plugin-authoring', 'run', 'security-review', 'simplify', 'update-config',
];
const AGENTS = ['Explore', 'Plan', 'general-purpose', 'overlord-reader'];
const BUILT_IN = ['Explore', 'Plan', 'general-purpose'];
const edited = (name: string): string => EDITED_TRANSCRIPTS.find((e) => e.name === name)!.text;
const U = 'unmeasured';

describe('ownListsOfTranscript', () => {
  for (const f of FIXTURE_NAMES) {
    it(`reads ${f}`, () => {
      expect(ownListsOfTranscript(fixtureText(f))).toEqual({
        skills: SKILLS, agents: AGENTS, builtInTypes: BUILT_IN, pluginSkills: [], pluginAgentTypes: [],
      });
    });
  }

  it('reads everything unmeasured when the transcript has no main-thread marker', () => {
    expect(ownListsOfTranscript(edited('the marker removed'))).toEqual({
      skills: U, agents: U, builtInTypes: U, pluginSkills: [], pluginAgentTypes: U,
    });
    expect(ownListsOfTranscript('')).toEqual({ skills: U, agents: U, builtInTypes: U, pluginSkills: [], pluginAgentTypes: U });
  });

  it('takes the first main-thread marker: a sidechain or other-source request is not one', () => {
    for (const n of ['a sidechain marker first, before every listing', 'a main-thread request that is not the main thread, first']) {
      expect(ownListsOfTranscript(edited(n)).skills, n).toEqual(SKILLS);
    }
  });

  it('reads a skill_listing whose names is a string as unmeasured skills, and one with a non-string element too', () => {
    const r = ownListsOfTranscript(edited('skill names that are a string'));
    expect(r.skills).toBe(U);
    expect(r.pluginSkills).toEqual([]);
    expect(r.agents).toEqual(AGENTS);
    expect(ownListsOfTranscript(edited('skill names with a non-string element')).skills).toBe(U);
  });

  it('reads an addedTypes that is an object as unmeasured agents, leaving the skills', () => {
    const r = ownListsOfTranscript(edited('agent addedTypes that is an object'));
    expect(r.agents).toBe(U);
    expect(r.skills).toEqual(SKILLS);
  });

  it('reports a plugin-shaped skill in pluginSkills, and keeps it in skills', () => {
    const r = ownListsOfTranscript(edited('a plugin-shaped skill added to the newest listing'));
    expect(r.pluginSkills).toEqual([PLUGIN_SKILL]);
    expect(r.skills).toEqual([...SKILLS, PLUGIN_SKILL].sort());
  });

  it('reports a non-empty builtInPluginTypes', () => {
    expect(ownListsOfTranscript(edited('a plugin agent type listed')).pluginAgentTypes).toEqual([PLUGIN_AGENT_TYPE]);
  });

  it('reads pluginAgentTypes over every delta, not only the folded ones: a stale delta without the field fails closed', () => {
    const r = ownListsOfTranscript(edited('a later delta whose addedTypes is not an array, then a good one'));
    expect(r.pluginAgentTypes).toBe(U);
  });

  it('ignores a sidechain listing', () => {
    expect(ownListsOfTranscript(edited('a sidechain skill listing after the real one')).skills).toEqual(SKILLS);
  });

  it('ignores a listing after the marker', () => {
    const a = ownListsOfTranscript(edited('a skill listing after the marker'));
    const b = ownListsOfTranscript(edited('an agent delta after the marker'));
    expect(a.skills).toEqual(SKILLS);
    expect(b.agents).toEqual(AGENTS);
    expect(b.builtInTypes).toEqual(BUILT_IN);
  });

  it('takes the newest skill listing and folds from the newest initial delta', () => {
    expect(ownListsOfTranscript(edited('two skill listings, the newest is the answer')).skills).toEqual(SKILLS);
    const r = ownListsOfTranscript(edited('two initial deltas, the last is the answer'));
    expect(r.agents).toEqual(AGENTS);
    expect(r.builtInTypes).toEqual(BUILT_IN);
  });

  it('removes a type a later delta removes, every occurrence of a duplicate, and nothing for a non-array removedTypes', () => {
    expect(ownListsOfTranscript(edited('a later delta that removes a type')).agents).toEqual(['Plan', 'general-purpose', 'overlord-reader']);
    expect(ownListsOfTranscript(edited('a removal that removes every occurrence of a duplicate')).agents).toEqual(AGENTS);
    expect(ownListsOfTranscript(edited('a removedTypes that is not an array removes nothing')).agents).toEqual([...AGENTS, 'extra'].sort());
  });

  it('keeps a fold unmeasured once a delta has a non-array addedTypes', () => {
    expect(ownListsOfTranscript(edited('a later delta whose addedTypes is not an array, then a good one')).agents).toBe(U);
  });

  it('sorts by code point and drops duplicates', () => {
    expect(ownListsOfTranscript(edited('skill names unsorted with a duplicate')).skills).toEqual(['Beta', 'alpha', 'zeta', 'Ａ', '\u{1F600}']);
  });

  it('skips an unparseable, non-object or empty line', () => {
    expect(ownListsOfTranscript(edited('unparseable, non-object and empty lines'))).toEqual({
      skills: SKILLS, agents: AGENTS, builtInTypes: BUILT_IN, pluginSkills: [], pluginAgentTypes: [],
    });
  });

  it('reads builtInTypes unmeasured when a folded delta lacks it, and without an initial delta', () => {
    const rows = fixtureText('transcript-2.1.325-startup.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const i = rows.findIndex((r) => r.attachment?.type === 'agent_listing_delta');
    delete rows[i].attachment.builtInTypes;
    expect(ownListsOfTranscript(rows.map((r) => JSON.stringify(r)).join('\n')).builtInTypes).toBe(U);
    rows[i].attachment.isInitial = false;
    const r = ownListsOfTranscript(rows.map((x) => JSON.stringify(x)).join('\n'));
    expect(r.agents).toBe(U);
    expect(r.builtInTypes).toBe(U);
    expect(r.skills).toEqual(SKILLS);
  });

  it('reads pluginAgentTypes unmeasured when there is no agent delta at all', () => {
    const rows = fixtureText('transcript-2.1.325-startup.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l))
      .filter((r) => r.attachment?.type !== 'agent_listing_delta');
    expect(ownListsOfTranscript(rows.map((r) => JSON.stringify(r)).join('\n')).pluginAgentTypes).toBe(U);
  });
});
