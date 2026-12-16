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
// The package comes with Testing Library (no direct dependency of ours); its exports map hides its own types from the bundler
// resolution, so the one function this file reads is typed here.
// @ts-expect-error TS7016: the declaration file is not reachable through the package's exports map
import { computeAccessibleDescription as accessibleDescription } from 'dom-accessibility-api';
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

const BAR_WORDS = ['bash', 'BASH', 'text', 'TEXT', 'Copy', 'Copy code'];
const FENCE = 'Run this first:\n\n```bash\nnpm test\n```\n\nThen land it.';
const AFTER = 'Run this first: npm test Then land it.';
// Two bytes a letter: 2100 of them are 4200 bytes, over `CHAT_SYNC_MAX_BYTES`, so the text goes to the parse worker.
const LONG = 'é'.repeat(2100) + '\n\n' + FENCE;
const LONG_AFTER = 'é'.repeat(2100) + ' ' + AFTER;

/** A copy of `item-markdown.test.tsx`'s splitter: a whole `https` address is one outside link, nothing else is a link. */
const httpsOnly = (t: string): readonly TextLinkRun[] =>
  (/^https:\/\/\S+$/.test(t) ? [{ kind: 'link', text: t, href: t, external: true }] : [{ kind: 'text', text: t }]);

interface Drawn { readonly container: HTMLElement; readonly box: HTMLElement; readonly probe: HTMLElement; readonly twin: HTMLElement | null }

/** The item's text in a box of its own, with the probe the twin describes beside it. */
function drawTwin(
  text: string,
  extra: { links?: (t: string) => readonly TextLinkRun[]; parser?: MarkdownParser; twin?: boolean } = {},
): Drawn & { readonly rerender: (next: string) => void } {
  const { twin = true, ...rest } = extra;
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
  return { ...get(), rerender: (next) => r.rerender(tree(next)) };
}

const described = (probe: HTMLElement): string => (accessibleDescription as (el: Element) => string)(probe);
const refusesBarWords = (words: string): void => {
  for (const w of BAR_WORDS) expect(words.split(/\s+/)).not.toContain(w);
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
      const words = described(probe);
      expect(words).toBe(AFTER);
      refusesBarWords(words);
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
  const SAMPLES: readonly (readonly [string, string])[] = [
    ['a fenced block', FENCE],
    ['a worded outside link and a fence', 'See [the guide](https://runbooks.example.com/x) then:\n\n```bash\nnpm test\n```'],
    ['raw html', '<b>x</b> and <script>y</script>'],
    ['a two-column table', '| a | b |\n|---|---|\n| 1 | 2 |'],
    ['a list', '- alpha\n- beta\n\n1. one\n2. two'],
    ['a setext heading and a hash line', 'Steps\n=====\n\n# not a heading\n\nThen go.'],
    ['an image', 'Look: ![the chart](https://img.example.com/c.png) here'],
    ['an autolink', 'Open <https://example.com/x> or https://example.com/y now.'],
  ];
  for (const [name, text] of SAMPLES) {
    it(name, () => {
      const plain = drawTwin(text, { links: httpsOnly, twin: false });
      const withTwin = drawTwin(text, { links: httpsOnly });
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
    refusesBarWords(described(probe));
    const plain = drawTwin(NESTED, { twin: false });
    expect(plain.box.querySelectorAll('.code-block-bar')).toHaveLength(1);
    expect(plain.box.querySelector('.code-block-lang')?.textContent).toBe('bash');
  });
});

describe('links keep the item rule', () => {
  it('the twin holds the visible link\'s anchor and the description says the words and the host', () => {
    const text = 'Read [the runbook](https://runbooks.example.com/x) first.\n\n```bash\nnpm test\n```';
    const { container, box, probe, twin } = drawTwin(text, { links: httpsOnly });
    // The host's span carries its own leading space (` (host)`); `dom-accessibility-api` trims each child's text, so the
    // library's description closes the gap that the DOM text (and a browser's description) keeps.
    expect(twin!.textContent).toBe('Read the runbook (runbooks.example.com) first.\nnpm test');
    expect(described(probe)).toBe('Read the runbook(runbooks.example.com) first. npm test');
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
    const words = described(probe);
    expect(words).toBe(LONG_AFTER);
    refusesBarWords(words);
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
    expect(described(probe)).toBe(AFTER);
    rerender('Second:\n\n```bash\nccrc doctor\n```');
    const words = described(probe);
    expect(words).toBe('Second: ccrc doctor');
    expect(words).not.toContain('npm test');
    expect(words).not.toContain('Run this first');
  });

  it('on the worker path: a changed text is described anew once it settles, never with the old one', async () => {
    const parser = vi.fn<MarkdownParser>(async (src, opts) => parseMarkdown(src, opts.profile));
    const { probe, rerender } = drawTwin(LONG, { parser });
    await waitFor(() => expect(described(probe)).toBe(LONG_AFTER));
    const next = 'ü'.repeat(2100) + '\n\nSecond:\n\n```bash\nccrc doctor\n```';
    rerender(next);
    await waitFor(() => expect(described(probe)).toBe('ü'.repeat(2100) + ' Second: ccrc doctor'));
    const words = described(probe);
    expect(words).not.toContain('npm test');
    expect(words).not.toContain('Run this first');
    expect(words).not.toContain('é');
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
