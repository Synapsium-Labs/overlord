// TWO SPELLINGS, ONE RULE: `ccd/lib/transcript.jq#start_loads` (the fleet hook's reader) and
// `shared/ownListsTranscript.ts#ownListsOfTranscript` (the test box's reader, in another process where the hook's jq does
// not run) decide which skills and agents a transcript's start listed. This file RUNS both over the four committed
// fixtures and over transcripts edited from them (`ownListsTranscriptCases.ts`), and requires equal `skills` and `agents`.
// The module is copied as TEXT into this file's temp directory and `jq -L` points there, so a measured mutant is planted
// in the copy, never in the tracked module.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownListsOfTranscript } from '../../shared/ownListsTranscript.js';
import { mkTmp } from './tmpHelpers.js';
import { EDITED_TRANSCRIPTS, FIXTURE_NAMES, fixtureText } from './ownListsTranscriptCases.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODULE = path.join(here, '..', '..', 'ccd', 'lib', 'transcript.jq');
// A startup read, whole transcript the window, no history, no carry; no marker is jq's `wait`, which reads unmeasured.
const PROGRAM = 'include "transcript"; start_loads(""; $w; ""; "startup"; true) | if .state == "wait" then {skills: "unmeasured", agents: "unmeasured"} else {skills, agents} end';

let dir = '';
let n = 0;
const jqRead = (text: string): { skills: unknown; agents: unknown } => {
  const file = path.join(dir, `transcript-${n++}.jsonl`);
  writeFileSync(file, text);
  const r = spawnSync('jq', ['-L', dir, '-nc', '--rawfile', 'w', file, PROGRAM], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`jq exited ${r.status}: ${r.stderr}`);
  return JSON.parse(r.stdout) as { skills: unknown; agents: unknown };
};

beforeAll(() => {
  dir = mkTmp('own-lists-parity-');
  writeFileSync(path.join(dir, 'transcript.jq'), readFileSync(MODULE, 'utf8'));
});

describe('the two own-lists readers agree', () => {
  const cases = [
    ...FIXTURE_NAMES.map((f) => ({ name: f, text: fixtureText(f) })),
    ...EDITED_TRANSCRIPTS,
  ];
  for (const c of cases) {
    it(`reads ${c.name} alike`, () => {
      const ts = ownListsOfTranscript(c.text);
      expect({ skills: ts.skills, agents: ts.agents }).toEqual(jqRead(c.text));
    });
  }

  it('the table is not vacuous: the cases do not all read alike', () => {
    const seen = new Set(cases.map((c) => JSON.stringify(jqRead(c.text))));
    expect(seen.size).toBeGreaterThanOrEqual(8);
  });
});
