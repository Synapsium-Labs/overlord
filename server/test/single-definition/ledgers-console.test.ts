// Single-definition scanners, one area of the guard (see ./helpers.ts for the doctrine and the shared walkers).
//
// The programme ledgers' console owners (desktop-polish carry C, D-7951, review 1437 A2; desktop-polish PL10, D-7952). Each
// name below is declared in ONE file of the four roots, so a second reader of the waiting list's wire shape, a second builder of
// a Docs address, a second link splitter or a second list of places cannot appear beside the first unnoticed. Code lines only
// (`stallCode`).
import { describe, expect, it } from 'vitest';
import { ALL, rel, stallCode, stallCodeText } from './helpers.js';

const holders = (re: RegExp): string[] => ALL.filter((f) => re.test(stallCode(f))).map(rel).sort();
const decl = (name: string): RegExp =>
  new RegExp(`\\bfunction\\s+${name}\\b|\\b(?:const|let|var)\\s+${name}\\s*[:=]`);

describe('the ledgers console has one owner of each reader, builder and list (carry C D-7951; PL10 D-7952)', () => {
  it('CONTROL: the pattern sees a declaration and passes over a use and a comment', () => {
    expect(decl('isGoalsFor').test('export function isGoalsFor(v: unknown, slug: string): v is GoalsView {')).toBe(true);
    expect(decl('PLACES').test('export const PLACES: readonly Place[] = [')).toBe(true);
    expect(decl('isGoalsFor').test("import { isGoalsFor } from './waitingView';")).toBe(false);
    expect(stallCodeText('// function isGoalsFor(v)\nconst x = 1;')).not.toMatch(decl('isGoalsFor'));
  });

  it("the Work map's run-history reader and its display bound are declared in workTree.ts alone (Task 6r)", () => {
    for (const name of ['runHistoryOf', 'TICKET_PILLS_MAX']) expect(holders(decl(name)), name).toEqual(['pwa/src/ledgers/workTree.ts']);
  });

  // Review F3 (Task 6r): `WorkItemView.runHistory` is read ONLY through `runHistoryOf` (the wire comment in shared/plan.ts), so a
  // second console reader of the field cannot appear beside the first. A read is a property access (`.runHistory`, `?.runHistory`,
  // `['runHistory']`) or a destructure naming it. The server's writer (`workMap.ts`, an object key) and the type's file
  // (`plan.ts`, the declaration) are named exceptions; the four roots hold no test file, and comments are not code (`stallCode`).
  const RUN_HISTORY_READ = /(?:\?\.|\.)runHistory\b|\[\s*['"]runHistory['"]\s*\]|\{[^{}]*\brunHistory\b[^{}]*\}\s*(?:=(?!=)|:\s*\w)/;
  const RUN_HISTORY_EXCEPT = ['server/src/coord/workMap.ts', 'shared/plan.ts'];

  it('CONTROL: the run-history read pattern sees a property access, an optional one and a destructure, and passes over a key and a comment (Task 6r)', () => {
    for (const read of ['const h = x.runHistory;', 'const h = x?.runHistory ?? [];', "const h = x['runHistory'];", 'const { runHistory } = it;',
      'const { key, runHistory: h } = it;', 'function f({ runHistory }: WorkItemView) {}']) expect(RUN_HISTORY_READ.test(read), read).toBe(true);
    for (const other of ['runHistory: historyOf(t.key),', 'runHistory?: WorkItemRun[];', 'const o = { runHistory: [] };', 'const runHistoryOf = 1;']) {
      expect(RUN_HISTORY_READ.test(other), other).toBe(false);
    }
    expect(RUN_HISTORY_READ.test(stallCodeText('// reads it.runHistory\nconst x = 1;'))).toBe(false);
  });

  it("the Work map's run history is read through workTree.ts's runHistoryOf alone (Task 6r, review F3)", () => {
    const readers = holders(RUN_HISTORY_READ).filter((f) => !RUN_HISTORY_EXCEPT.includes(f));
    expect(readers).toEqual(['pwa/src/ledgers/workTree.ts']);
  });

  it('the waiting list and a Goals view are each recognised in waitingView.ts alone (review 1437 A2)', () => {
    for (const name of ['isWaitingView', 'isGoalsFor']) expect(holders(decl(name)), name).toEqual(['pwa/src/ledgers/waitingView.ts']);
  });

  it('every Docs address the ledgers draw, and the link splitter, are built in ledgerLinks.ts alone (PL10)', () => {
    for (const name of ['linkRuns', 'specHref', 'homeProjectOf', 'programmeSpecHref']) {
      expect(holders(decl(name)), name).toEqual(['pwa/src/ledgers/ledgerLinks.ts']);
    }
    // `docHref` moved to the Docs context's link owner when chat came to ask it too (chat reading Task L, D-8062).
    expect(holders(decl('docHref')), 'docHref').toEqual(['pwa/src/docs/docsLinks.ts']);
  });

  // Review 1466 F5 and F6 (PL10 fix round 1): the D28 boundary is ONE decider asked on both sides, so the console never draws
  // as a link what the routes would refuse. Its scanner, trim and decider are declared in shared/ledgers.ts alone, the console's
  // splitter reads its candidates and the decider from there.
  it('the document-link boundary is declared once in shared/ledgers.ts, and both sides ask it (review 1466 F5, F6)', () => {
    for (const name of ['linkCandidates', 'trimLinkTail', 'linksDocumentOutside', 'outsideDocLink', 'LINK_CANDIDATE']) {
      expect(holders(decl(name)), name).toEqual(['shared/ledgers.ts']);
    }
    const splitter = stallCode(ALL.find((f) => rel(f) === 'pwa/src/ledgers/ledgerLinks.ts')!);
    // No second candidate pattern or trim of its own in the console's splitter, as it had until the fix round.
    for (const name of ['CANDIDATE', 'trimmed', 'TRAILING', 'CLOSER_OF']) expect(splitter, name).not.toMatch(decl(name));
    expect(splitter).toMatch(/\blinkCandidates\(text\)/);
    expect(splitter).toMatch(/\blinksDocumentOutside\(text\)/);
    // That the raise and the return routes refuse through it is pinned by their behaviour (ledgers-coordinator-routes, mutants N18
    // and N19), not by reading the route file as text, which the literal-source ratchet (ARCH-06) refuses.
  });

  it("the console's places are derived in places.ts alone, and their badges decided in navBadges.ts alone (PL10; Overlord W1 home F7)", () => {
    for (const name of ['placesFor', 'deskPlacesFor', 'phoneDoorsFit', 'phoneBarShown']) {
      expect(holders(decl(name)), name).toEqual(['pwa/src/lib/places.ts']);
    }
    // The constant lists are gone: a list kept beside the derived one could drift from the designation's state.
    for (const name of ['PLACES', 'DESK_PLACES']) expect(holders(decl(name)), name).toEqual([]);
    expect(holders(decl('placeBadge'))).toEqual(['pwa/src/fleet/navBadges.ts']);
    // The list Refined's bar kept of its own until PL10 is gone, not kept beside the shared one.
    expect(holders(decl('TAB_IDS'))).toEqual([]);
  });
});
