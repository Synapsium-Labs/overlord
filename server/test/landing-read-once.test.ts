// D-9758: `landingReadOnce` answers `readLanding` once per project for the wrapper's life, keeps a failed answer as well, and
// leaves every other member the target's own, bound to it (a class with private state works through it).
import { describe, it, expect } from 'vitest';
import { landingReadOnce } from '../src/coord/workMapFacts.js';
import type { CoordStore } from '../src/coord/store.js';

type Landing = ReturnType<CoordStore['readLanding']>;

class FakeStore {
  #calls: string[] = [];
  #answers: Record<string, Landing>;
  constructor(answers: Record<string, Landing>) { this.#answers = answers; }
  readLanding(project: string): Landing { this.#calls.push(project); return this.#answers[project]!; }
  calls(): readonly string[] { return this.#calls; }
}

const OK = { ok: true, facts: { entries: [] } } as unknown as Landing;
const FAIL = { ok: false, error: 'landing-db-unavailable' } as unknown as Landing;

describe('landingReadOnce (D-9758)', () => {
  it('reads each project once and answers the same object each time', () => {
    const store = new FakeStore({ 'project-a': OK, 'project-b': OK });
    const once = landingReadOnce(store);
    const first = once.readLanding('project-a');
    expect(once.readLanding('project-a')).toBe(first);
    once.readLanding('project-b');
    once.readLanding('project-b');
    expect(store.calls()).toEqual(['project-a', 'project-b']);
  });
  it('keeps a failed read too: one pass answers it the same way each time', () => {
    const store = new FakeStore({ 'project-a': FAIL });
    const once = landingReadOnce(store);
    expect(once.readLanding('project-a')).toBe(FAIL);
    expect(once.readLanding('project-a')).toBe(FAIL);
    expect(store.calls()).toEqual(['project-a']);
  });
  it('other members are the target\'s own, bound to it, so private state works through the wrapper', () => {
    const store = new FakeStore({ 'project-a': OK });
    const once = landingReadOnce(store);
    once.readLanding('project-a');
    expect(once.calls()).toEqual(['project-a']);
  });
  it('a fresh wrapper reads again: the memo lives only as long as one read or pass', () => {
    const store = new FakeStore({ 'project-a': OK });
    landingReadOnce(store).readLanding('project-a');
    landingReadOnce(store).readLanding('project-a');
    expect(store.calls()).toEqual(['project-a', 'project-a']);
  });
});
