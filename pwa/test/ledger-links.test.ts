// The ledgers' links (desktop-polish PL10, D-7952; spec 2026-10-31 §2, D26 to D28): `linkRuns` splits an item's text into
// text and link runs, and the address builders give the one Docs reader address of a document and of a programme's pinned spec.
import { describe, expect, it } from 'vitest';
import type { ProjectRow, RunSummary } from '../../shared/api';
import type { GoalsView } from '../../shared/ledgers';
import { docHref } from '../src/docs/docsLinks';
import {
  BARE_NUMBER_DENY_WORDS, goalHref, homeProjectOf, itemRefIds, itemRefsIn, linkRuns, measuredSlugsOf, mentionLinks, objectRefsIn, programmeSpecHref, repoSlugOf, specHref,
  type LinkRun, type ObjectLinks,
} from '../src/ledgers/ledgerLinks';
import { runPath } from '../src/lib/routes';

const HOME = 'project-a';
const links = (runs: readonly LinkRun[]) => runs.filter((r) => r.kind === 'link');
const joined = (runs: readonly LinkRun[]) => runs.map((r) => r.text).join('');

describe('linkRuns: https, console paths and document paths in item text are links', () => {
  it('an https address is an outside link, its text kept as written', () => {
    const runs = linkRuns('see https://example.com/a?b=1#c for it', HOME);
    expect(runs).toEqual([
      { kind: 'text', text: 'see ' },
      { kind: 'link', text: 'https://example.com/a?b=1#c', href: 'https://example.com/a?b=1#c', external: true },
      { kind: 'text', text: ' for it' },
    ]);
  });

  it('a link at the very start and at the very end of the text', () => {
    expect(linkRuns('https://example.com/x', HOME)).toEqual([
      { kind: 'link', text: 'https://example.com/x', href: 'https://example.com/x', external: true },
    ]);
    const end = linkRuns('open /waiting/12', HOME);
    expect(end.at(-1)).toEqual({ kind: 'link', text: '/waiting/12', href: '/waiting/12', external: false });
    const start = linkRuns('docs/superpowers/specs/a.md is the spec', HOME);
    expect(start[0]).toEqual({ kind: 'link', text: 'docs/superpowers/specs/a.md', href: '/docs/project-a/specs/a.md', external: false });
  });

  it('a mixed-case https scheme is still https; the address is the parsed one', () => {
    const [run] = links(linkRuns('HtTpS://Example.COM/Path', HOME));
    expect(run).toEqual({ kind: 'link', text: 'HtTpS://Example.COM/Path', href: 'https://example.com/Path', external: true });
  });

  it('trailing sentence punctuation and an unmatched closing bracket stay text', () => {
    const runs = linkRuns('(read https://example.com/a). Then https://example.com/b, done.', HOME);
    expect(links(runs).map((r) => r.text)).toEqual(['https://example.com/a', 'https://example.com/b']);
    expect(joined(runs)).toBe('(read https://example.com/a). Then https://example.com/b, done.');
    expect(links(linkRuns('https://en.example.org/wiki/A_(b)', HOME))[0]?.text).toBe('https://en.example.org/wiki/A_(b)');
  });

  it('a console path is an in-console link; a path the console does not route stays text', () => {
    expect(links(linkRuns('go to /programmes/build-4 or /docs', HOME))).toEqual([
      { kind: 'link', text: '/programmes/build-4', href: '/programmes/build-4', external: false },
      { kind: 'link', text: '/docs', href: '/docs', external: false },
    ]);
    expect(links(linkRuns('not /etc/passwd, not / alone, not //evil.example/x', HOME))).toEqual([]);
  });

  it('a document path opens in the Docs reader of the home project', () => {
    expect(links(linkRuns('plan: docs/superpowers/plans/2026-11-01-x.md', HOME))).toEqual([
      { kind: 'link', text: 'docs/superpowers/plans/2026-11-01-x.md', href: '/docs/project-a/plans/2026-11-01-x.md', external: false },
    ]);
    expect(links(linkRuns('docs/conventions/a/b.md', HOME))[0]?.href).toBe('/docs/project-a/conventions/a/b.md');
  });

  it('a document path stays text with no home project, outside the Docs sections, or with a .. step', () => {
    expect(links(linkRuns('docs/superpowers/specs/a.md', null))).toEqual([]);
    expect(links(linkRuns('docs/wiki/a.md docs/superpowers/specs/../../x.md docs/superpowers/specs/', HOME))).toEqual([]);
  });

  // Overlord wave 304 (item-doc-link-ref): a document that lives only on a branch is named `path?ref=<branch>`, and opens in
  // the Docs reader at that branch; the branch must be a bare ref (`isDocsBareRef`), and any other ref opens the default view.
  it('a document path with ?ref=<branch> opens in the Docs reader at that branch, its text kept as written', () => {
    const runs = linkRuns('Read docs/superpowers/specs/2026-12-02-x-design.md?ref=ws/topic first.', HOME);
    expect(runs).toEqual([
      { kind: 'text', text: 'Read ' },
      {
        kind: 'link', text: 'docs/superpowers/specs/2026-12-02-x-design.md?ref=ws/topic',
        href: '/docs/project-a/specs/2026-12-02-x-design.md?ref=ws/topic', external: false,
      },
      { kind: 'text', text: ' first.' },
    ]);
    expect(links(linkRuns('docs/superpowers/plans/a.md?ref=topic-1', HOME))[0]?.href)
      .toBe(docHref('docs/superpowers/plans/a.md', HOME, { kind: 'bare', name: 'topic-1' }));
    // The grammar is the one reader: a name it reads as a branch opens at it, `origin/…` too (a local branch may carry that
    // name), and the Docs reader answers a branch it cannot find on its own page.
    expect(links(linkRuns('docs/superpowers/specs/a.md?ref=origin/ws/topic', HOME))[0]?.href)
      .toBe('/docs/project-a/specs/a.md?ref=origin/ws/topic');
  });

  it('a ref outside the bare grammar leaves the path linked at the default branch, its text kept as written', () => {
    for (const ref of ['refs/heads/ws/topic', 'refs/remotes/origin/ws/topic', 'HEAD', 'a..b', 'x.lock', 'x.lock/y', '-x', 'ws/topic&view=raw', 'ws/a#s', 'ws//a', '']) {
      const t = `docs/superpowers/specs/a.md?ref=${ref}`;
      expect(links(linkRuns(`see ${t} now`, HOME)), ref).toEqual([
        { kind: 'link', text: t, href: '/docs/project-a/specs/a.md', external: false },
      ]);
      expect(joined(linkRuns(`see ${t} now`, HOME)), ref).toBe(`see ${t} now`);
    }
    // A ref that passes the grammar but is too long is no bare ref either.
    const long = `docs/superpowers/specs/a.md?ref=${'b'.repeat(201)}`;
    expect(links(linkRuns(long, HOME))[0]?.href).toBe('/docs/project-a/specs/a.md');
  });

  // Review 4747 F2: the path ends at the FIRST `?ref=`, so a second one is part of the ref, which then fails the grammar. Split
  // at the last one instead and the path would carry `?ref=ws/a`, a different (and broken) address.
  it('two ?ref= in one candidate: the path ends at the first, and the ref after it falls back to the default branch', () => {
    const t = 'docs/superpowers/specs/a.md?ref=ws/a?ref=ws/b';
    expect(links(linkRuns(`see ${t} now`, HOME))).toEqual([
      { kind: 'link', text: t, href: '/docs/project-a/specs/a.md', external: false },
    ]);
    expect(joined(linkRuns(`see ${t} now`, HOME))).toBe(`see ${t} now`);
  });

  it('a ref never opens a path the plain form would not: no home project, outside the sections, a .. step', () => {
    expect(links(linkRuns('docs/superpowers/specs/a.md?ref=ws/topic', null))).toEqual([]);
    expect(links(linkRuns('docs/wiki/a.md?ref=ws/topic docs/superpowers/specs/../x.md?ref=ws/topic', HOME))).toEqual([]);
  });

  it('a javascript, data, vbscript or other address stays text, in any case', () => {
    for (const t of [
      'javascript:alert(1)', 'JavaScript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<b>x</b>', 'DATA:text/html;base64,AA==',
      'vbscript:msgbox(1)', 'VBScript:msgbox(1)', 'http://example.com/x', 'mailto:a@example.com', 'file:///etc/passwd',
      'ftp://example.com/x', 'https:/example.com', 'https://', 'xhttps://example.com/x', 'a/docs/superpowers/specs/a.md',
    ]) {
      expect(links(linkRuns(`see ${t} now`, HOME)), t).toEqual([]);
      expect(joined(linkRuns(`see ${t} now`, HOME)), t).toBe(`see ${t} now`);
    }
  });

  it('the runs put back together are the text, and no two text runs are adjacent', () => {
    for (const t of ['', 'plain', 'a https://example.com/x b /runs c docs/superpowers/specs/s.md d', '  /runs  ']) {
      const runs = linkRuns(t, HOME);
      expect(joined(runs)).toBe(t);
      runs.forEach((r, i) => { if (i > 0 && r.kind === 'text') expect(runs[i - 1]?.kind).toBe('link'); });
    }
    expect(linkRuns('', HOME)).toEqual([]);
  });
});

// Fix round 1 of PL10 (review 1466). The console draws as a link only what the server's refusal lets through: both read one
// candidate scanner, one trim and one decider (`linkCandidates`, `trimLinkTail`, `linksDocumentOutside`, shared/ledgers.ts).
describe('linkRuns: the D28 boundary, and paths the console would not open as written (review 1466 F5 to F9)', () => {
  it('F5, F6: an artifact page or an outside document server stays text, however it is spelt; a run-artifacts page stays a link', () => {
    for (const t of [
      'https://claude.ai/artifact/0f1e2d3c', 'https://claude.ai/public/artifacts/0f1e2d3c', 'https://claude.ai/%61rtifact/0f1e2d3c',
      'https://b.example/docs/project-a/specs/a-design.md', 'https://b.example/docs/p/%73pecs/x.md',
      'https://github.com/org-a/repo-a/blob/main/docs/superpowers%2Fspecs/x.md', 'https://github.com/org-a/repo-a/tree/main/docs/superpowers/plans',
      'https://claude.ai/%2561rtifact/0f1e2d3c', 'https://github.com/org-a/repo-a/blob/main/docs%5Csuperpowers%5Cspecs%5Cx.md',
    ]) {
      expect(links(linkRuns(`see ${t} now`, HOME)), t).toEqual([]);
      expect(joined(linkRuns(`see ${t} now`, HOME)), t).toBe(`see ${t} now`);
    }
    // Trimmed as the server trims: a full stop or a closing bracket after a document server's section page.
    expect(links(linkRuns('see https://b.example/docs/p/specs.', HOME))).toEqual([]);
    expect(links(linkRuns('(https://b.example/docs/p/plans)', HOME))).toEqual([]);
    expect(links(linkRuns('get https://github.com/org-a/repo-a/actions/runs/1/artifacts/2 now', HOME)).map((r) => r.href))
      .toEqual(['https://github.com/org-a/repo-a/actions/runs/1/artifacts/2']);
  });

  // Fix round 2 (review 1481 F1 to F3): a segment is decoded leniently (each valid `%XX`, a stray `%` left alone) until it is
  // stable, and the path is judged twice, as written and with empty segments and `.` dropped and `..` popped.
  it('a literal percent sign stays a link; a stray percent, an empty segment or an encoded dot-segment hides no document', () => {
    for (const t of [
      'https://en.wikipedia.org/wiki/100%25', 'https://a.example/discount-50%25-off', 'https://a.example/50%-off',
      // Four encodings deep decodes to its last spelling and is judged by it.
      'https://a.example/%25252541bc',
    ]) {
      expect(links(linkRuns(`see ${t} now`, HOME)).map((r) => r.href), t).toEqual([new URL(t).href]);
    }
    for (const t of [
      'https://h.example/%25zz%252Fartifact', 'https://github.com/o/r/blob/main/a%25zz%252Fdocs%252Fsuperpowers%252Fspecs%252Fb',
      'https://claude.ai/public//artifacts/abc', 'https://b.example/docs//p/specs/a.md', 'https://b.example//docs/p/specs/a.md',
      'https://github.com/o/r/blob/main/docs/superpowers//specs/x.md',
      'https://b.example/docs/p/x/..%2fspecs/a.md', 'https://b.example/docs/p/x/..%5cspecs/a.md', 'https://b.example/docs/p/x/%252e%252e/specs/a.md',
      'https://claude.ai/public/x/..%2fartifacts/abc',
      // Named as written and gone once `..` is popped: either reading is enough.
      'https://x.example/artifact/..%2fy', 'https://b.example/docs/p/specs/..%2fa.md',
      // Still changing after four rounds counts as outside, whatever it would decode to.
      'https://a.example/%2525252541bc', 'https://claude.ai/%2525252561rtifact/abc',
    ]) {
      expect(links(linkRuns(`see ${t} now`, HOME)), t).toEqual([]);
    }
  });

  it('F7: a console or document path inside a non-https address stays text', () => {
    for (const t of ['http://a.example/[docs/superpowers/specs/a.md]', 'http://a.example/x(/waiting)', 'ftp://a.example/x(/runs)']) {
      expect(links(linkRuns(`see ${t} now`, HOME)), t).toEqual([]);
    }
    // A path after an opening bracket at a word's start is still one.
    expect(links(linkRuns('see (/waiting) and [docs/superpowers/specs/a.md]', HOME)).map((r) => r.href))
      .toEqual(['/waiting', '/docs/project-a/specs/a.md']);
  });

  it('F8: a console path is judged as the browser resolves it, so a dot-segment or an encoded dot never leaves the table', () => {
    for (const t of ['/docs/../api/fleet', '/docs/%2e%2e/api/fleet', '/docs/..//evil.example/x', '/docs/%2E%2E/%2e%2e/api/fleet']) {
      expect(links(linkRuns(`open ${t} now`, HOME)), t).toEqual([]);
    }
    expect(links(linkRuns('open /waiting/./12 now', HOME))).toEqual([{ kind: 'link', text: '/waiting/./12', href: '/waiting/12', external: false }]);
  });

  it('F9: a run of 100,000 closing brackets after a link is trimmed in linear time', () => {
    const text = `/waiting${')'.repeat(100_000)}`;
    const t0 = performance.now();
    const runs = linkRuns(text, HOME);
    const took = performance.now() - t0;
    expect(links(runs)).toEqual([{ kind: 'link', text: '/waiting', href: '/waiting', external: false }]);
    expect(joined(runs)).toBe(text);
    expect(took, `${Math.round(took)} ms`).toBeLessThan(1000);
  });
});

describe('the Docs reader address of a document and of a programme spec', () => {
  it('docHref: a repository document path in a home project, or null', () => {
    expect(docHref('docs/superpowers/specs/x.md', HOME)).toBe('/docs/project-a/specs/x.md');
    expect(docHref('docs/product-design/y.md', HOME)).toBe('/docs/project-a/product-design/y.md');
    expect(docHref('docs/superpowers/specs/x.md', null)).toBeNull();
    expect(docHref('docs/superpowers/specs/x.md', '../bad')).toBeNull();
    expect(docHref('README.md', HOME)).toBeNull();
  });

  // Chat reading Task L (D-8062, R12): chat opens a document at the session's branch, so `docHref` takes a ref.
  it('docHref with a bare ref opens the page at that ref', () => {
    expect(docHref('docs/superpowers/specs/x.md', HOME, { kind: 'bare', name: 'ws/one' }))
      .toBe('/docs/project-a/specs/x.md?ref=ws/one');
    expect(docHref('docs/conventions/c.md', HOME, { kind: 'bare', name: 'main' })).toBe('/docs/project-a/conventions/c.md?ref=main');
    expect(docHref('README.md', HOME, { kind: 'bare', name: 'main' })).toBeNull();
    expect(docHref('docs/superpowers/specs/x.md', null, { kind: 'bare', name: 'main' })).toBeNull();
  });

  it('docHref with no ref is today\'s address', () => {
    expect(docHref('docs/superpowers/specs/x.md', HOME, null)).toBe('/docs/project-a/specs/x.md');
    expect(docHref('docs/superpowers/specs/x.md', HOME, null)).toBe(docHref('docs/superpowers/specs/x.md', HOME));
  });

  it('specHref: only a spec path, as Goals has always drawn it', () => {
    expect(specHref('docs/superpowers/specs/2026-10-31-x-design.md', HOME)).toBe('/docs/project-a/specs/2026-10-31-x-design.md');
    expect(specHref('docs/superpowers/plans/x.md', HOME)).toBeNull();
    expect(specHref(null, HOME)).toBeNull();
    expect(specHref('docs/superpowers/specs/x.md', null)).toBeNull();
  });

  const run = (id: number, program: string, homeRepo: string | null): RunSummary =>
    ({ id, program, homeProject: homeRepo } as unknown as RunSummary);
  const goals = (program: string, specPath: string | null): GoalsView =>
    ({ program, specPath, inShort: null, inShortAt: null, modifications: [] });

  it('homeProjectOf: the newest run of the programme that names one', () => {
    expect(homeProjectOf('p', [run(1, 'p', 'old'), run(3, 'p', null), run(2, 'p', 'new'), run(9, 'q', 'other')])).toBe('new');
    expect(homeProjectOf('p', [])).toBeNull();
  });

  it('programmeSpecHref: the pin of that programme in its home project; null without a pin or a home', () => {
    const g = [goals('q', 'docs/superpowers/specs/q.md'), goals('p', 'docs/superpowers/specs/p.md'), goals('n', null)];
    const runs = [run(1, 'p', HOME), run(2, 'n', HOME)];
    expect(programmeSpecHref('p', g, runs)).toBe('/docs/project-a/specs/p.md');
    expect(programmeSpecHref('n', g, runs)).toBeNull();
    expect(programmeSpecHref('q', g, runs)).toBeNull();
    expect(programmeSpecHref('z', g, runs)).toBeNull();
  });

  it('goalHref: the spec address at that goal, the epic key its fragment encoded once; null without a spec address', () => {
    expect(goalHref('/docs/project-a/specs/p.md', 'readable-chats')).toBe('/docs/project-a/specs/p.md#readable-chats');
    expect(goalHref('/docs/project-a/specs/p.md', 'a b#c')).toBe('/docs/project-a/specs/p.md#a%20b%23c');
    expect(goalHref(null, 'readable-chats')).toBeNull();
  });
});

// D-8194: "item 129", "items 12 and 13" and "item #12" in an item's text name other items; each number that is a real item (the
// caller's `itemHref` answers its page) becomes a link to that item's page, and any other number stays text.
describe('item references in item text (D-8194)', () => {
  const KNOWN = new Set([4, 5, 6, 12, 13, 129]);
  const href = (id: number): string | null => (KNOWN.has(id) ? `/waiting/${id}` : null);

  it('finds "item N", "item #N" and every number of "items N and M", in order, case-insensitively', () => {
    expect(itemRefsIn('see item 129, then Item #12; also items 4, 5 and 6 or ITEMS #12 & 13').map((r) => [r.text, r.id])).toEqual([
      ['item 129', 129], ['Item #12', 12], ['items 4', 4], ['5', 5], ['6', 6], ['ITEMS #12', 12], ['13', 13],
    ]);
  });

  it('a number glued to a word, a word that only ends in item, zero and a leading zero are no reference', () => {
    expect(itemRefsIn('item 12a subitem 3 item 0 item 012 item-12 item')).toEqual([]);
  });

  it('a known item\'s number is a link to its page; the text is kept as written', () => {
    expect(linkRuns('Waits on item 129 first.', HOME, href)).toEqual([
      { kind: 'text', text: 'Waits on ' },
      { kind: 'link', text: 'item 129', href: '/waiting/129', external: false, ref: { kind: 'item', id: 129 } },
      { kind: 'text', text: ' first.' },
    ]);
    expect(links(linkRuns('items 12 and 13', HOME, href))).toEqual([
      { kind: 'link', text: 'items 12', href: '/waiting/12', external: false, ref: { kind: 'item', id: 12 } },
      { kind: 'link', text: '13', href: '/waiting/13', external: false, ref: { kind: 'item', id: 13 } },
    ]);
    expect(links(linkRuns('see item #12', HOME, href)).map((r) => r.text)).toEqual(['item #12']);
  });

  it('a number no item has stays text, and without an itemHref every reference does', () => {
    expect(links(linkRuns('items 77 and 13', HOME, href)).map((r) => r.text)).toEqual(['13']);
    expect(links(linkRuns('item 129', HOME))).toEqual([]);
  });

  it('references sit beside the other links, and the runs still put back together to the text', () => {
    const t = 'item 4 then https://example.com/x and /runs, item 99, items 5 and 6.';
    const runs = linkRuns(t, HOME, href);
    expect(joined(runs)).toBe(t);
    expect(links(runs).map((r) => r.text)).toEqual(['item 4', 'https://example.com/x', '/runs', 'items 5', '6']);
    runs.forEach((r, i) => { if (i > 0 && r.kind === 'text') expect(runs[i - 1]?.kind).toBe('link'); });
  });

  it('itemRefIds: the numbers several texts name, each once, in the order first named', () => {
    expect(itemRefIds(['item 13 and item 4', 'items 4 and 12', 'nothing'])).toEqual([13, 4, 12]);
  });
});

// D-9977: pull, run, review and commit references in item text, and the same two forms qualified by a repository.
describe('object references in item text (D-9977)', () => {
  const OBJ: ObjectLinks = { repo: 'owner-a/repo-a', measured: ['owner-a/repo-a', 'owner-c/repo-c'] };
  const NONE: ObjectLinks = { repo: null, measured: [] };
  const item = (id: number): string => `/waiting/${id}`;
  const obj = (text: string) => linkRuns(text, HOME, undefined, OBJ);
  const noAdjacentText = (runs: readonly LinkRun[]): void =>
    runs.forEach((r, i) => { if (i > 0 && r.kind === 'text') expect(runs[i - 1]?.kind).toBe('link'); });

  it('a pull request head and number is an outside link to the home repository, the text kept as written', () => {
    expect(obj('Landed in PR #12.')).toEqual([
      { kind: 'text', text: 'Landed in ' },
      { kind: 'link', text: 'PR #12', href: 'https://github.com/owner-a/repo-a/pull/12', external: true, ref: { kind: 'pull', id: 12 } },
      { kind: 'text', text: '.' },
    ]);
    expect(links(obj('PR 12')).map((r) => r.text)).toEqual(['PR 12']);
    expect(links(obj('pull request #12')).map((r) => r.text)).toEqual(['pull request #12']);
    expect(links(obj('Pull Request 12')).map((r) => r.text)).toEqual(['Pull Request 12']);
  });

  it('a list of pull requests links each number: the head with the first, the rest alone; a bare #N is one too', () => {
    expect(links(obj('PRs #12 and #13'))).toEqual([
      { kind: 'link', text: 'PRs #12', href: 'https://github.com/owner-a/repo-a/pull/12', external: true, ref: { kind: 'pull', id: 12 } },
      { kind: 'link', text: '#13', href: 'https://github.com/owner-a/repo-a/pull/13', external: true, ref: { kind: 'pull', id: 13 } },
    ]);
    expect(links(obj('see #14'))).toEqual([
      { kind: 'link', text: '#14', href: 'https://github.com/owner-a/repo-a/pull/14', external: true, ref: { kind: 'pull', id: 14 } },
    ]);
  });

  it('a run or review is an in-console link to the run page; "runs 5 and 6" is two', () => {
    for (const [t, n] of [['run 6451', 6451], ['review 6408', 6408], ['review run 6431', 6431], ['Run #7', 7]] as const) {
      expect(links(obj(t)), t).toEqual([{ kind: 'link', text: t, href: runPath(n), external: false, ref: { kind: 'run', id: n } }]);
    }
    expect(links(obj('runs 5 and 6'))).toEqual([
      { kind: 'link', text: 'runs 5', href: runPath(5), external: false, ref: { kind: 'run', id: 5 } },
      { kind: 'link', text: '6', href: runPath(6), external: false, ref: { kind: 'run', id: 6 } },
    ]);
  });

  it('a commit is an outside link whose text is the hash alone, after a space or an @', () => {
    expect(obj('at b00b4ab4a0')).toEqual([
      { kind: 'text', text: 'at ' },
      { kind: 'link', text: 'b00b4ab4a0', href: 'https://github.com/owner-a/repo-a/commit/b00b4ab4a0', external: true, ref: { kind: 'commit', id: 'b00b4ab4a0' } },
    ]);
    expect(links(obj('tip @f83da62754'))).toEqual([
      { kind: 'link', text: 'f83da62754', href: 'https://github.com/owner-a/repo-a/commit/f83da62754', external: true, ref: { kind: 'commit', id: 'f83da62754' } },
    ]);
    expect(links(obj('(b00b4ab4a0), b00b4ab4a0.')).map((r) => r.text)).toEqual(['b00b4ab4a0', 'b00b4ab4a0']);
  });

  it('qualified, measured: owner/repo#N and owner/repo@sha open that repository, from the measured spelling', () => {
    expect(obj('see owner-c/repo-c#12')).toEqual([
      { kind: 'text', text: 'see ' },
      { kind: 'link', text: 'owner-c/repo-c#12', href: 'https://github.com/owner-c/repo-c/pull/12', external: true, ref: { kind: 'pull', id: 12, repo: 'owner-c/repo-c' } },
    ]);
    expect(links(obj('at owner-c/repo-c@b00b4ab4a0'))).toEqual([
      { kind: 'link', text: 'owner-c/repo-c@b00b4ab4a0', href: 'https://github.com/owner-c/repo-c/commit/b00b4ab4a0', external: true, ref: { kind: 'commit', id: 'b00b4ab4a0', repo: 'owner-c/repo-c' } },
    ]);
    const [cased] = links(obj('Owner-C/Repo-C#12'));
    expect(cased?.href).toBe('https://github.com/owner-c/repo-c/pull/12');
    expect(cased?.text).toBe('Owner-C/Repo-C#12');
    expect(cased?.ref).toEqual({ kind: 'pull', id: 12, repo: 'Owner-C/Repo-C' });
  });

  it('qualified, unmeasured: no link at all, and never one into the home repository', () => {
    for (const t of ['see owner-b/repo-b#12', 'at owner-b/repo-b@b00b4ab4a0']) {
      expect(obj(t), t).toEqual([{ kind: 'text', text: t }]);
    }
    // A slug written with no home repository and nothing measured is no more a link.
    expect(links(linkRuns('see owner-c/repo-c#12', HOME, undefined, NONE))).toEqual([]);
  });

  // I2: text that names another repository, in a form the qualified grammar does not take, never opens the home one.
  it.each([
    'see github.com/owner-b/repo-b@b00b4ab4a0', 'see x/owner-b/repo-b@b00b4ab4a0', 'see name@b00b4ab4a0',
    // `owner-b/.#12` too: D-10009 holds `owner-b/..#12` as well, but in `owner-b/.#12` the one `.` cannot be both a name and its
    // gap, so only the refused name's reservation keeps it words (review 6476's re-run of M13).
    'see owner-b/..#12', 'see owner-b/.@b00b4ab4a0', 'see owner-b/.#12',
  ])('a name glued before the @ of a hash, or a refused name, is text, not the home repository: %s', (t) => {
    const runs = obj(t);
    expect(links(runs), t).toEqual([]);
    expect(joined(runs)).toBe(t);
    expect(JSON.stringify(runs)).not.toContain('owner-a/repo-a');
  });

  it('a commit after a space and an @ links: "tip @f83da62754"', () => {
    expect(links(obj('tip @f83da62754')).map((r) => r.text)).toEqual(['f83da62754']);
  });

  // D-10002 (list-continuation): a later number of a pull or run list links only with a `#`, or after a plural head.
  it.each([
    ['PRs #12 and #13', ['PRs #12', '#13']], ['PR #12 and #13', ['PR #12', '#13']],
    ['runs 5 and 6', ['runs 5', '6']], ['PRs 12 and 13', ['PRs 12', '13']],
  ] as const)('a list goes on with a # or after a plural head: %s', (t, want) => {
    expect(links(obj(t)).map((r) => r.text)).toEqual(want);
  });

  it.each([['PR #12, 2 files changed', 'PR #12'], ['PR #12 and 3 others', 'PR #12'], ['run 7, 3 times', 'run 7']] as const)(
    'a later number with no # after a singular head is words, not another object: %s', (t, head) => {
      const runs = obj(t);
      expect(links(runs).map((r) => r.text)).toEqual([head]);
      expect(joined(runs)).toBe(t);
    });

  // D-10003 (plural-head): a plural head followed by one number is a verb or a count, so it stays words, the `#` of a bare
  // number in it included; with a list after it, every number links.
  it.each(['the suite runs 10 tests', 'it reviews 3 files', 'Runs #7', 'Pull Requests 12'])(
    'a plural head before one number is words: %s', (t) => {
      const runs = obj(t);
      expect(links(runs)).toEqual([]);
      expect(joined(runs)).toBe(t);
    });

  it('a plural head before a list links every number: "reviews 6408 and 6431"', () => {
    expect(links(obj('reviews 6408 and 6431')).map((r) => [r.text, r.href])).toEqual([
      ['reviews 6408', runPath(6408)], ['6431', runPath(6431)],
    ]);
  });

  // D-10004 (spaced-repository): a repository-shaped name before a reference, apart from it only by white space or a pull
  // head, names where the reference lives, so the reference stays words, measured slug or not: never the home repository.
  it.each([
    'see owner-b/repo-b #12', 'see owner-b/repo-b PR 12', 'owner-b/repo-b PRs 12 and 13', 'owner-b/repo-b b00b4ab4a0',
    'see owner-a/repo-a #12', 'see owner-c/repo-c PR 12', 'owner-c/repo-c  pull request #12',
  ])('a repository name before a reference keeps it words: %s', (t) => {
    const runs = obj(t);
    expect(links(runs), t).toEqual([]);
    expect(joined(runs)).toBe(t);
  });

  it('a run after a repository name still links: a run is no repository\'s object', () => {
    expect(links(obj('owner-b/repo-b run 7')).map((r) => r.text)).toEqual(['run 7']);
  });

  // D-10009 (named-before, fix round 2, F1 of review 6476): a repository name, or text that ends in one (an address, a path),
  // then only spacing or punctuation, then a pull request or commit reference: the reference is words. One rule in place of
  // the spellings D-10004 listed; the reference is read by its owners' own expressions, and its list goes with it.
  it.each([
    'see github.com/owner-b/repo-b #12', 'owner-b/repo-b: #12', 'owner-b/repo-b (#12)', 'owner-b/repo-b, PR 12',
    'owner-c/repo-c: PR #12', 'see owner-b/repo-b @b00b4ab4a0', 'owner-b/repo-b - PRs 12 and 13',
    'a.owner-b/repo-b #12', 'owner-b/repo-b pr 12', 'owner-b/repo-b Pull Request 12', 'in shared/api.ts, PR #12 follows',
    'See shared/api.ts. PR #12 lands it', 'Edited shared/api.ts.\nPR #12 follows',
  ])('a name and only spacing or punctuation before a reference keep it words: %s', (t) => {
    const runs = obj(t);
    expect(links(runs), t).toEqual([]);
    expect(joined(runs)).toBe(t);
  });

  it('an address of a repository before a reference: the address links, the reference is words', () => {
    for (const t of ['see https://github.com/owner-b/repo-b #12', 'see https://github.com/owner-b/repo-b/ (PR 12)']) {
      const runs = obj(t);
      expect(links(runs).map((r) => r.ref?.kind ?? 'address'), t).toEqual(['address']);
      expect(joined(runs)).toBe(t);
    }
  });

  it('a word between the name and the reference ends the name\'s hold: "owner-b/repo-b and PR 12"', () => {
    expect(links(obj('owner-b/repo-b and PR 12')).map((r) => r.text)).toEqual(['PR 12']);
    expect(links(obj('in shared/api.ts we merged PR #12')).map((r) => r.text)).toEqual(['PR #12']);
  });

  // F4 of review 6476: one case for each grammar part a mutant removed with every guard green (X2a, X2b, X2c, X3a).
  it.each([
    ['PR #12 & #13', ['PR #12', '#13']], ['PR #12 or #13', ['PR #12', '#13']], ['PR #12, and #13', ['PR #12', '#13']],
    ['PRS 12 and 13', ['PRS 12', '13']], ['RUNS 5 and 6', ['RUNS 5', '6']],
  ] as const)('every separator and casing of a list links each number: %s', (t, want) => {
    expect(links(obj(t)).map((r) => r.text)).toEqual(want);
  });

  // After a singular head a later number carries its `#`, which a bare number links by itself, so there the separator changes no
  // link. The separator is one source (`LIST_SEPARATOR`) that a denied word's list reads too, and there each form decides: a form
  // the list does not read frees its number as a bare pull request.
  it.each(['calls #5, and #6', 'calls #5, or #6', 'calls #5, & #6', 'calls #5 or #6', 'calls #5 & #6', 'calls #5 and #6'])(
    'every separator form keeps a denied word\'s list words: %s', (t) => {
      expect(links(obj(t))).toEqual([]);
    });

  // F5 of review 6476, the stated limits of D-10003 and of the number rule (Known edges in the task note).
  it('limits: two counts after a plural head read as a list; a colon after a head is no head; an unsafe first number drops', () => {
    expect(links(obj('it runs 10 and 12 tests')).map((r) => r.text)).toEqual(['runs 10', '12']);
    expect(links(obj('PRs: 12 and 13'))).toEqual([]);
    expect(links(obj('runs 9999999999999999 and 7'))).toEqual([]);
    // D-10009's bounds: more than 64 punctuation marks, or a name's last part over 100 characters, ends the hold.
    expect(links(obj(`owner-b/repo-b ${'-'.repeat(64)} #12`))).toEqual([]);
    expect(links(obj(`owner-b/repo-b ${'-'.repeat(65)} #12`)).map((r) => r.text)).toEqual(['#12']);
    expect(links(obj(`owner-b/${'r'.repeat(101)} #12`)).map((r) => r.text)).toEqual(['#12']);
  });

  it('a qualified reference is found whatever follows and ahead of the owner it could be mistaken for', () => {
    expect(objectRefsIn('x owner-b/repo-b#12, owner-c/repo-c@b00b4ab4a0.').map((r) => [r.text, r.ref])).toEqual([
      ['owner-b/repo-b#12', { kind: 'pull', id: 12, repo: 'owner-b/repo-b' }],
      ['owner-c/repo-c@b00b4ab4a0', { kind: 'commit', id: 'b00b4ab4a0', repo: 'owner-c/repo-c' }],
    ]);
    // A third path segment, a slash before the owner, and owner and repo names the address builders refuse are no reference.
    expect(objectRefsIn('a/owner-c/repo-c#12 /owner-c/repo-c#12 ../x#12 owner-c/repo-c/x#12 owner-c/repo-c#012')).toEqual([]);
  });

  // M1: a refused address candidate is searched for item references only, as on main, never for object references.
  it('a refused address candidate holds no object reference: only the words around it do', () => {
    const t = 'see http://example.com/x?sha=b00b4ab4a0 and PR #12';
    const runs = obj(t);
    expect(links(runs).map((r) => r.text)).toEqual(['PR #12']);
    expect(joined(runs)).toBe(t);
    expect(links(linkRuns('see /nowhere/at/all?sha=b00b4ab4a0 and run 7', HOME, undefined, OBJ)).map((r) => r.text)).toEqual(['run 7']);
  });

  it('no repository: unqualified pull and commit references stay text, a run still links', () => {
    const runs = linkRuns('PR #12 and b00b4ab4a0, run 7', HOME, undefined, NONE);
    expect(links(runs)).toEqual([{ kind: 'link', text: 'run 7', href: runPath(7), external: false, ref: { kind: 'run', id: 7 } }]);
    expect(joined(runs)).toBe('PR #12 and b00b4ab4a0, run 7');
  });

  it('no objects: no pull, run or commit reference links, so a caller that passes nothing is unchanged', () => {
    expect(linkRuns('PR #12 run 7 b00b4ab4a0 owner-c/repo-c#12 #5', HOME)).toEqual([
      { kind: 'text', text: 'PR #12 run 7 b00b4ab4a0 owner-c/repo-c#12 #5' },
    ]);
  });

  it('an item reference always wins its numbers, linked or not', () => {
    expect(links(linkRuns('items #12 and #13', HOME, item, OBJ))).toEqual([
      { kind: 'link', text: 'items #12', href: '/waiting/12', external: false, ref: { kind: 'item', id: 12 } },
      { kind: 'link', text: '#13', href: '/waiting/13', external: false, ref: { kind: 'item', id: 13 } },
    ]);
    expect(links(linkRuns('items #12 and #13', HOME, () => null, OBJ))).toEqual([]);
    expect(links(linkRuns('items #12 and #13', HOME, undefined, OBJ))).toEqual([]);
  });

  it('the precedence among object references: a qualified span, then a head, then a bare number, then a commit', () => {
    // The pull head holds its number, so the bare #12 inside it is not a second link.
    expect(links(obj('PR #12')).length).toBe(1);
    // A qualified commit holds its hash: no home commit is found inside it, linked or not.
    expect(links(obj('owner-b/repo-b@b00b4ab4a0'))).toEqual([]);
    expect(links(obj('owner-c/repo-c@b00b4ab4a0')).length).toBe(1);
    // A run head and a bare number side by side are two.
    expect(links(obj('run 7 #8')).map((r) => r.text)).toEqual(['run 7', '#8']);
  });

  it('text that looks like a commit but is not one stays text', () => {
    for (const t of [
      'deadbeef', '1797679200', 'abc12', 'ABCDEF1', 'a1'.repeat(21), '469c7f13-2b72-4e1a', 'abc1234.md', 'ws/polish-item-links-275', 'x_abc1234',
      'abc1234/x', 'a#b00b4ab4a0', 'ws/abc1234', 'fix-abc1234',
    ]) {
      expect(obj(`see ${t} now`), t).toEqual([{ kind: 'text', text: `see ${t} now` }]);
    }
  });

  it('a number that is another kind of reference stays text', () => {
    for (const t of [
      'D-9977', 'call 6653', 'call #6653', 'wave 275', 'wave #275', 'issue #5', 'task #3', 'step #2', 'claim #11', 'note #5', 'Deliveries #4',
      '&#123;', 'a#12', 'x/#12', '#012', '#0', 'PR 012', 'PR #99999999999999999999', 'run 7a',
      // A denied word keeps its whole list: a later number, a colon and a bracket do not free one.
      'calls #6719 and #6721', 'waves #275, #276', 'issues #5 and #6', 'call (#5)', 'call: #5', 'tasks #3 & #4', 'Calls: #1, #2 or #3',
    ]) {
      expect(obj(`see ${t} now`), t).toEqual([{ kind: 'text', text: `see ${t} now` }]);
    }
  });

  it('every denied word keeps a bare number text, in any case', () => {
    expect(BARE_NUMBER_DENY_WORDS.length).toBeGreaterThan(40);
    for (const w of BARE_NUMBER_DENY_WORDS) {
      expect(w, w).toBe(w.toLowerCase());
      for (const word of [w, w.toUpperCase()]) expect(links(obj(`${word} #5`)), word).toEqual([]);
    }
    for (const w of ['entries', 'deliveries', 'calls', 'waves', 'd']) expect(BARE_NUMBER_DENY_WORDS).toContain(w);
    // The word must stand right before the number, and be a whole word.
    expect(links(obj('call me #5')).length).toBe(1);
    expect(links(obj('recall #5')).length).toBe(1);
    // A denied word owns its list and nothing past it: a pull request head after the list still links.
    for (const w of BARE_NUMBER_DENY_WORDS) expect(links(obj(`${w} #5 and #6`)), w).toEqual([]);
    expect(links(obj('call #5 and PR #7, #8')).map((r) => r.text)).toEqual(['PR #7', '#8']);
    expect(links(obj('call #5, then #6')).map((r) => r.text)).toEqual(['#6']);
    expect(BARE_NUMBER_DENY_WORDS).not.toContain('ds');
  });

  it('an address keeps its own text: no reference is found inside one', () => {
    expect(linkRuns('https://example.com/pull/12#34', HOME, undefined, OBJ)).toEqual([
      { kind: 'link', text: 'https://example.com/pull/12#34', href: 'https://example.com/pull/12#34', external: true },
    ]);
    expect(linkRuns('/runs/12', HOME, undefined, OBJ)).toEqual([{ kind: 'link', text: '/runs/12', href: '/runs/12', external: false }]);
    expect(objectRefsIn('docs/superpowers/plans/2026-12-19-x.md')).toEqual([]);
    expect(links(linkRuns('docs/superpowers/plans/2026-12-19-x.md', HOME, undefined, OBJ)).map((r) => r.href))
      .toEqual(['/docs/project-a/plans/2026-12-19-x.md']);
  });

  it('references sit beside addresses and items, and the runs put back together to the text', () => {
    const t = 'item 4: PR #12, runs 5 and 6 at https://example.com/x then b00b4ab4a0 and owner-c/repo-c#3 (#9).';
    const runs = linkRuns(t, HOME, item, OBJ);
    expect(links(runs).map((r) => r.text)).toEqual(['item 4', 'PR #12', 'runs 5', '6', 'https://example.com/x', 'b00b4ab4a0', 'owner-c/repo-c#3', '#9']);
    expect(joined(runs)).toBe(t);
    noAdjacentText(runs);
  });

  it('round trip: every case puts back together, with no two text runs adjacent', () => {
    for (const t of [
      '', 'Landed in PR #12.', 'PRs #12 and #13', 'see #14', 'run 6451', 'review run 6431', 'runs 5 and 6', 'at b00b4ab4a0', 'tip @f83da62754',
      'see owner-c/repo-c#12', 'Owner-C/Repo-C#12', 'see owner-b/repo-b#12', 'at owner-b/repo-b@b00b4ab4a0', 'items #12 and #13',
      'D-9977', 'call #6653', '&#123;', 'a#12', 'a1'.repeat(21), '#1#2 #3',
    ]) {
      for (const runs of [obj(t), linkRuns(t, HOME, item, OBJ), linkRuns(t, HOME, undefined, NONE), linkRuns(t, HOME)]) {
        expect(joined(runs), t).toBe(t);
        noAdjacentText(runs);
      }
    }
  });

  it('objectRefsIn: the qualified, pull, run and commit references of a text, in order', () => {
    expect(objectRefsIn('PR #1, run 2 and b00b4ab4a0 and #3').map((r) => [r.start, r.text, r.ref])).toEqual([
      [0, 'PR #1', { kind: 'pull', id: 1 }],
      [7, 'run 2', { kind: 'run', id: 2 }],
      [17, 'b00b4ab4a0', { kind: 'commit', id: 'b00b4ab4a0' }],
      [32, '#3', { kind: 'pull', id: 3 }],
    ]);
  });
});

// The programme's repository, read once from the project list (D-9977): the one decision `useRepoSlug` made inline.
describe('repoSlugOf and measuredSlugsOf: the measured linking slug of a project row', () => {
  const linking = (measured: NonNullable<ProjectRow['linking']>['measured']): ProjectRow['linking'] => ({
    teamKey: null, override: null, mode: 'private', initiatives: 'on', linearOwner: null, ownsTeam: false, measured,
  });
  const row = (name: string, measured?: NonNullable<ProjectRow['linking']>['measured']): ProjectRow =>
    ({ name, workdir: `/w/${name}`, ...(measured === undefined ? {} : { linking: linking(measured) }) }) as ProjectRow;
  const rows = [
    row('project-a', { state: 'measured', visibility: 'private', slug: 'owner-a/repo-a', template: 'absent', at: 1 }),
    row('project-b', { state: 'unmeasured' }),
    row('project-c', { state: 'failed', reason: 'no remote', at: 2 }),
    row('project-d'),
  ];

  it('a measured row gives its slug', () => {
    expect(repoSlugOf(rows, 'project-a')).toBe('owner-a/repo-a');
  });

  it('an unmeasured row, a failed row, a row with no linking cell, a missing row and a null project each give null', () => {
    expect(repoSlugOf(rows, 'project-b')).toBeNull();
    expect(repoSlugOf(rows, 'project-c')).toBeNull();
    expect(repoSlugOf(rows, 'project-d')).toBeNull();
    expect(repoSlugOf(rows, 'project-z')).toBeNull();
    expect(repoSlugOf(rows, null)).toBeNull();
    expect(repoSlugOf([], 'project-a')).toBeNull();
  });

  it('every measured slug, and only those', () => {
    expect(measuredSlugsOf(rows)).toEqual(['owner-a/repo-a']);
    expect(measuredSlugsOf([])).toEqual([]);
  });
});

// The links a list row's text names (D-9979): the one decision the Waiting on you list's Mentions line draws.
describe('mentionLinks: every link the texts name, once, in the order first named', () => {
  const OBJ: ObjectLinks = { repo: 'owner-a/repo-a', measured: ['owner-a/repo-a'] };
  const item = (id: number): string | null => (id === 4 || id === 9 ? `/waiting/${id}` : null);

  it('collects over every text, drops the words, and keeps the first-named order', () => {
    const got = mentionLinks(['Merged as PR #12', 'review run 31, see item 4', 'and b00b4ab4a0'], HOME, item, OBJ, 9);
    expect(got.map((l) => [l.text, l.href, l.external])).toEqual([
      ['PR #12', 'https://github.com/owner-a/repo-a/pull/12', true],
      ['review run 31', runPath(31), false],
      ['item 4', '/waiting/4', false],
      ['b00b4ab4a0', 'https://github.com/owner-a/repo-a/commit/b00b4ab4a0', true],
    ]);
  });

  it('a link named twice, in one text or two, is drawn once (the same href)', () => {
    const got = mentionLinks(['PR #12 and again PR #12', 'PR #12'], HOME, item, OBJ, 9);
    expect(got).toHaveLength(1);
  });

  it('the row\'s own item reference is left out, another item\'s is kept', () => {
    expect(mentionLinks(['item 9 and item 4'], HOME, item, OBJ, 9).map((l) => l.text)).toEqual(['item 4']);
  });

  // M5: a console path back to the row's own item is the item linking itself, as its reference is.
  it('a console path to the row\'s own item is left out, a path to another item is kept', () => {
    expect(mentionLinks(['back to /waiting/9 and /waiting/4'], HOME, item, OBJ, 9).map((l) => l.href)).toEqual(['/waiting/4']);
  });

  // I1: what the list links is what the item page links: the prose of the text, no code and no writer's link address.
  it('code, a fenced block and a writer\'s link address name nothing; the same words in prose do', () => {
    for (const t of ['Pinned `b00b4ab4a0`.', 'Log:\n```\nPR #12\nrun 7\n```', '[x](#12)', 'see `run 7` and `item 4`']) {
      expect(mentionLinks([t], HOME, item, OBJ, 9), t).toEqual([]);
    }
    expect(mentionLinks(['Log `b00b4ab4a0` then PR #12'], HOME, item, OBJ, 9).map((l) => l.text)).toEqual(['PR #12']);
    // A writer's own link is dropped whole: its words may name another repository's object, so the list omits it, never links it.
    for (const t of ['[PR #12](#99) landed', '[PR #12](https://github.com/owner-b/repo-b/pull/12) landed']) {
      expect(mentionLinks([t], HOME, item, OBJ, 9), t).toEqual([]);
    }
    expect(mentionLinks(['[PR #12](https://github.com/owner-b/repo-b/pull/12) and PR #13'], HOME, item, OBJ, 9).map((l) => l.text)).toEqual(['PR #13']);
  });

  it('a text with no link gives none: wave, call and decision numbers stay words', () => {
    expect(mentionLinks(['call 6653, wave 275, D-9977'], HOME, item, OBJ, 9)).toEqual([]);
  });

  it('with no item address, item references stay words; with no repository, pull and commit stay words and a run links', () => {
    expect(mentionLinks(['item 4 and run 3 and PR #12'], HOME, undefined, { repo: null, measured: [] }, 9).map((l) => l.text)).toEqual(['run 3']);
  });
});
