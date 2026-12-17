// An item's text drawn with its hidden, bar-less twin (desktop polish wave 261): `ItemMarkdown`'s `twinId` makes the same parse
// outcome drawn a second time, hidden, with each fenced block as its code only, so a control's accessible description (read
// through `aria-describedby`) never says the block's language label or its Copy button. Every fixture is invented.
//
// What it holds, case by case: the twin draws a block as its code only and the visible drawing keeps its bar; the visible
// drawing is byte for byte what it is without a twin (the new main-thread path against react-markdown's); a block nested in a
// list; links keep the item rule; the twin's component table differs from the item's in its `pre` alone; the worker path; one
// parse per text; the description follows the text; a plain-text outcome is drawn in both; the transcript, the Docs reader and
// the item without a twin keep their bar; an inline text draws no twin.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor, within } from '@testing-library/react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { renderToStaticMarkup } from 'react-dom/server';
import { DOC_COMPONENTS } from '../src/docs/DocMarkdown';
import {
  CHAT_COMPONENTS, ChatMarkdown, ITEM_COMPONENTS, ITEM_TWIN_COMPONENTS, ItemMarkdown, SHARED_COMPONENTS,
} from '../src/lib/markdown';
import type { TextLinkRun } from '../src/lib/hastLinkRuns';
import { CHAT_SYNC_MAX_BYTES } from '../src/lib/markdownLimits';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { withSyncHighlight } from './highlightTestStore';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** The words a code block's bar says (its language label and its Copy button): none of them may be in a description. */
const BAR_WORDS = /\b(?:bash|BASH|text|TEXT|Copy|Copy code)\b/;
const FENCE = 'Run this first:\n\n```bash\nnpm test\n```\n\nThen land it.';
const AFTER = 'Run this first: npm test Then land it.';
// Two bytes a letter: 2100 of them are 4200 bytes, over `CHAT_SYNC_MAX_BYTES`, so the text goes to the parse worker.
const LONG = 'é'.repeat(2100) + '\n\n' + FENCE;
const LONG_AFTER = 'é'.repeat(2100) + ' ' + AFTER;

/** A copy of `item-markdown.test.tsx`'s splitter: a whole `https` address is one outside link, nothing else is a link. */
const httpsOnly = (t: string): readonly TextLinkRun[] =>
  (/^https:\/\/\S+$/.test(t) ? [{ kind: 'link', text: t, href: t, external: true }] : [{ kind: 'text', text: t }]);

/** Fix round 1 (F1): a splitter that finds an `https` address INSIDE a prose run (text / link / text), as an item's `linkRuns`
 *  does. `httpsOnly` links a whole-node address only, so it cannot tell a link step that runs before the raw-HTML step from
 *  one that runs after it. */
const addressesInProse = (t: string): readonly TextLinkRun[] => {
  const runs: TextLinkRun[] = [];
  let at = 0;
  for (const m of t.matchAll(/https:\/\/[^\s<]+/g)) {
    if (m.index > at) runs.push({ kind: 'text', text: t.slice(at, m.index) });
    runs.push({ kind: 'link', text: m[0], href: m[0], external: true });
    at = m.index + m[0].length;
  }
  if (at < t.length) runs.push({ kind: 'text', text: t.slice(at) });
  return runs.length === 0 ? [{ kind: 'text', text: t }] : runs;
};

/** Fix round 1 (F4b): marks EVERY address it is handed as a link, whatever its scheme, so only the url transform stands
 *  between a `javascript:` address and an anchor (`httpsOnly` refuses it by itself and so hides a missing transform). */
const everyAddress = (t: string): readonly TextLinkRun[] =>
  (/^[a-z]+:/i.test(t) ? [{ kind: 'link', text: t, href: t, external: true }] : [{ kind: 'text', text: t }]);

interface Drawn { readonly container: HTMLElement; readonly box: HTMLElement; readonly probe: HTMLElement; readonly twin: HTMLElement | null }

/** The item's text in a box of its own, with the probe the twin describes beside it. */
function drawTwin(
  text: string,
  extra: { links?: (t: string) => readonly TextLinkRun[]; parser?: MarkdownParser; twin?: boolean } = {},
): Drawn & { readonly rerender: (next: string, over?: { links?: (t: string) => readonly TextLinkRun[] }) => void } {
  const { twin = true, ...first } = extra;
  let rest: typeof first = first;
  const tree = (t: string) => withSyncHighlight(
    <>
      <div role="group" aria-label="g" aria-describedby="d" />
      <div className="box"><ItemMarkdown text={t} {...rest} {...(twin ? { twinId: 'd' } : {})} /></div>
    </>,
  );
  const r = render(tree(text));
  const get = (): Drawn => {
    const container = r.container;
    return {
      container,
      box: container.querySelector('.box') as HTMLElement,
      probe: container.querySelector('[role="group"]') as HTMLElement,
      twin: container.querySelector('#d'),
    };
  };
  return {
    ...get(),
    rerender: (next, over) => {
      // Fix round 1 (F3): a rerender may hand the text a different splitter (a stable reference, as the prop asks).
      if (over !== undefined) rest = { ...rest, ...over };
      r.rerender(tree(next));
    },
  };
}

/** The probe's description is exactly `words` (jest-dom's matcher, as `setup.ts` loads it) and says none of the bar's words. */
const describes = (probe: HTMLElement, words: string): void => {
  expect(probe).toHaveAccessibleDescription(words);
  expect(probe).not.toHaveAccessibleDescription(BAR_WORDS);
};

describe('the twin draws a fenced block as its code only', () => {
  const fences = [
    ['a named language', FENCE],
    ['no language', 'Run this first:\n\n```\nnpm test\n```\n\nThen land it.'],
    ['a made-up language', 'Run this first:\n\n```made-up-lang\nnpm test\n```\n\nThen land it.'],
  ] as const;
  for (const [name, text] of fences) {
    it(`${name}: the description is the prose and the code, no bar word`, () => {
      const { box, probe, twin } = drawTwin(text);
      describes(probe, AFTER);
      expect(twin).not.toBeNull();
      expect(twin!.querySelector('.code-block-bar')).toBeNull();
      expect(twin!.querySelector('button')).toBeNull();
      expect(twin!.querySelectorAll('pre')).toHaveLength(1);
      expect(twin!.querySelector('pre')?.textContent).toBe('npm test');
      expect(twin!.getAttribute('hidden')).toBe('');
      expect(box.querySelectorAll('.code-block-bar')).toHaveLength(1);
      expect(box.querySelectorAll('button')).toHaveLength(1);
      expect(box.querySelector('button')?.getAttribute('aria-label')).toBe('Copy code');
    });
  }

  it('the twin is drawn after the visible text, inside the same container', () => {
    const { container, box, twin } = drawTwin(FENCE);
    expect(container.contains(twin)).toBe(true);
    // The visible drawing and the twin are siblings in the box, the twin last.
    expect(twin!.parentElement).toBe(box);
    expect(box.lastElementChild).toBe(twin);
  });
});

describe('the visible drawing is unchanged by the twin', () => {
  // Each sample is drawn with the splitter, except the ones named `(no splitter)`.
  // A third member `'inProse'` draws the sample with `addressesInProse` instead of `httpsOnly`.
  const SAMPLES: readonly (readonly [string, string] | readonly [string, string, 'inProse'])[] = [
    ['raw html inside a list item', '- item with <b>bold</b> and <i>x</i>\n- second <script>y</script> item'],
    ['a top-level html block', '<div>\nblock\n</div>\n\nafter it'],
    ['an unsafe link (no splitter)', 'Click [x](javascript:alert(1)) now, or [y](https://example.com/y).'],
    ['a fenced block', FENCE],
    ['a worded outside link and a fence', 'See [the guide](https://runbooks.example.com/x) then:\n\n```bash\nnpm test\n```'],
    ['raw html', '<b>x</b> and <script>y</script>'],
    ['a two-column table', '| a | b |\n|---|---|\n| 1 | 2 |'],
    ['a list', '- alpha\n- beta\n\n1. one\n2. two'],
    ['a setext heading and a hash line', 'Steps\n=====\n\n# not a heading\n\nThen go.'],
    ['an image', 'Look: ![the chart](https://img.example.com/c.png) here'],
    ['an autolink', 'Open <https://example.com/x> or https://example.com/y now.'],
    ['an address inside an html block, found in prose', '<div>see https://x.example/a</div>\n\nafter it', 'inProse'],
  ];
  for (const [name, text, splitter] of SAMPLES) {
    it(name, () => {
      const links = name.includes('(no splitter)') ? {} : { links: splitter === 'inProse' ? addressesInProse : httpsOnly };
      const plain = drawTwin(text, { ...links, twin: false });
      const withTwin = drawTwin(text, links);
      expect(withTwin.twin).not.toBeNull();
      const kept = withTwin.box.cloneNode(true) as HTMLElement;
      kept.querySelector('#d')?.remove();
      expect(kept.innerHTML).toBe(plain.box.innerHTML);
    });
  }
});

describe('a block nested in a list item', () => {
  const NESTED = '1. Run it:\n\n   ```bash\n   npm test\n   ```\n';
  it('the twin holds the one pre with the code and no bar; without a twin the block draws its bar, labelled bash', () => {
    const { twin, probe } = drawTwin(NESTED);
    expect(twin!.querySelectorAll('pre')).toHaveLength(1);
    expect(twin!.querySelector('pre')?.textContent).toBe('npm test');
    expect(twin!.querySelector('.code-block-bar')).toBeNull();
    describes(probe, 'Run it: npm test');
    const plain = drawTwin(NESTED, { twin: false });
    expect(plain.box.querySelectorAll('.code-block-bar')).toHaveLength(1);
    expect(plain.box.querySelector('.code-block-lang')?.textContent).toBe('bash');
  });
});

describe('links keep the item rule', () => {
  it('the twin holds the visible link\'s anchor and the description says the words and the host', () => {
    const text = 'Read [the runbook](https://runbooks.example.com/x) first.\n\n```bash\nnpm test\n```';
    const { container, box, probe, twin } = drawTwin(text, { links: httpsOnly });
    // The host's span carries its own leading space (` (host)`). jsdom's accessible-name library drops it; Chrome keeps it
    // (measured on a scratch page: Chrome read 'Read the runbook (runbooks.example.com) first.'). So the description is the
    // wanted words with the optional space before the bracket allowed, and the DOM text pins the space itself.
    expect(twin!.textContent).toBe('Read the runbook (runbooks.example.com) first.\nnpm test');
    expect(probe).toHaveAccessibleDescription(/^Read the runbook ?\(runbooks\.example\.com\) first\. npm test$/);
    expect(probe).not.toHaveAccessibleDescription(BAR_WORDS);
    const seen = box.querySelector('a');
    const inTwin = twin!.querySelectorAll('a');
    expect(inTwin).toHaveLength(1);
    expect(inTwin[0]!.getAttribute('href')).toBe(seen!.getAttribute('href'));
    // A hidden twin's anchor is no link to the accessibility tree: the container has one link.
    expect(container.querySelectorAll('a')).toHaveLength(2);
    expect(within(container).getAllByRole('link')).toHaveLength(1);
  });
});

describe('the twin table differs from the item table only in its code block', () => {
  it('every other component is the same reference, and its pre is neither the shared pre nor the item\'s', () => {
    expect(Object.keys(ITEM_TWIN_COMPONENTS).sort()).toEqual(Object.keys(ITEM_COMPONENTS).sort());
    for (const key of Object.keys(ITEM_COMPONENTS)) {
      if (key === 'pre') continue;
      expect(ITEM_TWIN_COMPONENTS[key as keyof typeof ITEM_TWIN_COMPONENTS]).toBe(ITEM_COMPONENTS[key as keyof typeof ITEM_COMPONENTS]);
    }
    expect(ITEM_TWIN_COMPONENTS.pre).not.toBe(SHARED_COMPONENTS.pre);
    expect(ITEM_TWIN_COMPONENTS.pre).not.toBe(ITEM_COMPONENTS.pre);
  });
});

describe('the worker path (a text over the synchronous limit)', () => {
  const parserOf = () => vi.fn<MarkdownParser>(async (src, opts) => parseMarkdown(src, opts.profile));

  it('describes the long prose and the code with no bar word, and the visible drawing keeps its one bar', async () => {
    expect(new TextEncoder().encode(LONG).length).toBeGreaterThan(CHAT_SYNC_MAX_BYTES);
    const { box, probe, twin } = drawTwin(LONG, { parser: parserOf() });
    await waitFor(() => expect(twin!.querySelectorAll('pre')).toHaveLength(1));
    describes(probe, LONG_AFTER);
    expect(twin!.querySelector('pre')?.textContent).toBe('npm test');
    expect(twin!.querySelector('.code-block-bar')).toBeNull();
    expect(twin!.querySelector('button')).toBeNull();
    await waitFor(() => expect(box.querySelectorAll('.code-block-bar')).toHaveLength(1));
  });

  it('a worker outcome that is not a tree is drawn the same in the visible place and in the twin', async () => {
    const parser = vi.fn<MarkdownParser>(async () => ({ kind: 'worker-unavailable' }));
    const { box, twin } = drawTwin(LONG, { parser });
    await waitFor(() => expect(box.querySelector('.msg-plain-note')).not.toBeNull());
    expect(twin!.querySelector('pre.msg-plain')?.textContent).toBe(LONG);
    expect(twin!.querySelector('.msg-plain-note')?.textContent).toBe(box.querySelector('.msg-plain-note')?.textContent);
    expect(twin!.querySelector('.code-block-bar')).toBeNull();
  });
});

describe('one parse', () => {
  it('on the worker path the parser is called once per text with a twin, never twice', async () => {
    const parser = vi.fn<MarkdownParser>(async (src, opts) => parseMarkdown(src, opts.profile));
    const { twin } = drawTwin(LONG, { parser });
    await waitFor(() => expect(twin!.querySelectorAll('pre')).toHaveLength(1));
    expect(parser).toHaveBeenCalledTimes(1);
  });

  it('on the main thread the link splitter runs over one tree: as often as react-markdown\'s own path, not twice that', () => {
    const text = 'Read [the runbook](https://runbooks.example.com/x) first.\n\n```bash\nnpm test\n```';
    const without = vi.fn(httpsOnly);
    drawTwin(text, { links: without, twin: false });
    cleanup();
    const withTwin = vi.fn(httpsOnly);
    drawTwin(text, { links: withTwin });
    expect(without.mock.calls.length).toBeGreaterThan(0);
    expect(withTwin.mock.calls.length).toBe(without.mock.calls.length);
  });
});

describe('the description follows the text', () => {
  it('on the main thread: a changed text is described anew, never with the old one', () => {
    const { probe, rerender } = drawTwin(FENCE);
    describes(probe, AFTER);
    rerender('Second:\n\n```bash\nccrc doctor\n```');
    describes(probe, 'Second: ccrc doctor');
    expect(probe).not.toHaveAccessibleDescription(/npm test|Run this first/);
  });

  it('on the worker path: a changed text is described anew once it settles, never with the old one', async () => {
    const parser = vi.fn<MarkdownParser>(async (src, opts) => parseMarkdown(src, opts.profile));
    const { probe, rerender } = drawTwin(LONG, { parser });
    await waitFor(() => expect(probe).toHaveAccessibleDescription(LONG_AFTER));
    const next = 'ü'.repeat(2100) + '\n\nSecond:\n\n```bash\nccrc doctor\n```';
    rerender(next);
    await waitFor(() => expect(probe).toHaveAccessibleDescription('ü'.repeat(2100) + ' Second: ccrc doctor'));
    expect(probe).not.toHaveAccessibleDescription(/npm test|Run this first|é/);
    expect(probe).not.toHaveAccessibleDescription(BAR_WORDS);
  });
});

describe('a plain-text outcome on the main thread is drawn the same in both places', () => {
  it('a text whose table bound is over the cap shows as plain text with its note, visible and in the twin', () => {
    // Under the byte limit, but its most pipes on a line times its line count is over the element cap.
    const text = '|'.repeat(2000) + '\n'.repeat(2000);
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(CHAT_SYNC_MAX_BYTES);
    const { box, twin } = drawTwin(text);
    expect(box.querySelector('.msg-plain-note')?.textContent).toMatch(/would draw/);
    expect(twin!.querySelector('pre.msg-plain')?.textContent).toBe(text);
    expect(twin!.querySelector('.msg-plain-note')?.textContent).toBe(box.querySelector('.msg-plain-note')?.textContent);
  });
});

describe('the default and the other readers keep the bar', () => {
  const bars = (c: HTMLElement): void => {
    expect(c.querySelectorAll('.code-block-bar')).toHaveLength(1);
    expect(c.querySelector('.code-block-lang')?.textContent).toBe('bash');
    const copies = Array.from(c.querySelectorAll('button')).filter((b) => b.getAttribute('aria-label') === 'Copy code');
    expect(copies).toHaveLength(1);
  };

  it('ItemMarkdown without a twin', () => {
    bars(render(withSyncHighlight(<ItemMarkdown text={FENCE} />)).container);
  });

  it('ChatMarkdown', () => {
    bars(render(withSyncHighlight(<ChatMarkdown text={FENCE} />)).container);
  });

  it('react-markdown over the Docs reader\'s components', () => {
    bars(render(withSyncHighlight(<Markdown remarkPlugins={[remarkGfm]} components={DOC_COMPONENTS}>{FENCE}</Markdown>)).container);
  });

  it('every other reader\'s pre is the shared pre', () => {
    expect(CHAT_COMPONENTS.pre).toBe(SHARED_COMPONENTS.pre);
    expect(ITEM_COMPONENTS.pre).toBe(SHARED_COMPONENTS.pre);
    expect(DOC_COMPONENTS.pre).toBe(SHARED_COMPONENTS.pre);
  });

  it('the item without a twin draws no element of its own beyond today\'s', () => {
    const html = renderToStaticMarkup(withSyncHighlight(<ItemMarkdown text={FENCE} />));
    expect(html).not.toContain('hidden');
  });
});

describe('an inline text ignores the twin', () => {
  it('draws no element with the twin id', () => {
    const { container } = render(withSyncHighlight(<ItemMarkdown text="a `b`" inline twinId="d" />));
    expect(container.querySelector('#d')).toBeNull();
  });
});

// Fix round 1 (desktop polish wave 261): five drawings the first round's cases let through.
describe('fix round 1', () => {
  // RUNBOOK's worded link draws a host span with its own leading space. jsdom's accessible-name library drops it, Chrome
  // keeps it, so a description is matched with the space before the bracket optional (deviation D-9882); the DOM text
  // pins the space.
  const RUNBOOK = 'Read [the runbook](https://runbooks.example.com/x) first.\n\n```bash\nnpm test\n```';
  const parserOf = () => vi.fn<MarkdownParser>(async (src, opts) => parseMarkdown(src, opts.profile));
  const anchorsOf = (el: Element): { href: string | null; text: string | null }[] =>
    Array.from(el.querySelectorAll('a')).map((a) => ({ href: a.getAttribute('href'), text: a.textContent }));
  /** The visible text's anchors: the box's, less the twin's (the twin sits inside the box). */
  const visibleAnchors = (box: Element, twin: Element): { href: string | null; text: string | null }[] =>
    Array.from(box.querySelectorAll('a')).filter((a) => !twin.contains(a)).map((a) => ({ href: a.getAttribute('href'), text: a.textContent }));

  it('F2: on the worker path the twin is drawn from the tree the link step made (the host is described)', async () => {
    const text = 'é'.repeat(2100) + '\n\n' + RUNBOOK;
    expect(new TextEncoder().encode(text).length).toBeGreaterThan(CHAT_SYNC_MAX_BYTES);
    const { box, probe, twin } = drawTwin(text, { links: httpsOnly, parser: parserOf() });
    await waitFor(() => expect(twin!.querySelectorAll('pre')).toHaveLength(1));
    expect(twin!.textContent).toBe('é'.repeat(2100) + '\nRead the runbook (runbooks.example.com) first.\nnpm test');
    // D-9882: the optional space before the bracket.
    expect(probe).toHaveAccessibleDescription(new RegExp('^é{2100} Read the runbook ?\\(runbooks\\.example\\.com\\) first\\. npm test$'));
    expect(probe).not.toHaveAccessibleDescription(BAR_WORDS);
    await waitFor(() => expect(visibleAnchors(box, twin!)).toHaveLength(1));
    expect(anchorsOf(twin!)).toEqual(visibleAnchors(box, twin!));
  });

  it('F3: a new splitter for the same text is drawn anew, in the visible text, the twin and the description', () => {
    const { box, probe, twin, rerender } = drawTwin(RUNBOOK);
    // No splitter: the anchor the writer made is words, so there is no link and no host.
    describes(probe, 'Read the runbook first. npm test');
    expect(twin!.querySelectorAll('a')).toHaveLength(0);
    rerender(RUNBOOK, { links: httpsOnly });
    expect(twin!.textContent).toBe('Read the runbook (runbooks.example.com) first.\nnpm test');
    // D-9882: the optional space before the bracket.
    expect(probe).toHaveAccessibleDescription(/^Read the runbook ?\(runbooks\.example\.com\) first\. npm test$/);
    expect(probe).not.toHaveAccessibleDescription(BAR_WORDS);
    expect(anchorsOf(twin!)).toEqual(visibleAnchors(box, twin!));
    expect(anchorsOf(twin!)).toEqual([{ href: 'https://runbooks.example.com/x', text: 'the runbook' }]);
  });

  it('F4a: a two-line fence keeps both lines, in order', () => {
    const { box, probe, twin } = drawTwin('Run this first:\n\n```bash\nnpm ci\nnpm test\n```\n\nThen land it.');
    expect(twin!.querySelector('pre')?.textContent).toBe('npm ci\nnpm test');
    expect(probe).toHaveAccessibleDescription('Run this first: npm ci\nnpm test Then land it.');
    expect(probe).not.toHaveAccessibleDescription(BAR_WORDS);
    expect(box.querySelectorAll('.code-block-bar')).toHaveLength(1);
  });

  it('F4b: an unsafe link is no anchor in the twin, as in the visible text, even to a splitter that marks every address', () => {
    // `everyAddress` marks a `javascript:` address as a link, so only the url transform of the twin's render empties it.
    const text = 'Click [x](javascript:alert(1)) now, or [y](https://example.com/y).';
    const { box, twin } = drawTwin(text, { links: everyAddress });
    const seen = visibleAnchors(box, twin!);
    expect(seen).toEqual([{ href: 'https://example.com/y', text: 'y' }]);
    expect(anchorsOf(twin!)).toEqual(seen);
    expect(twin!.innerHTML).not.toContain('javascript:');
  });
});
