// Desktop polish wave 268, F2: the renderer marks a paragraph whose only content is an image (or images), so the stylesheet
// frees that paragraph, and only it, from the reading measure. Rendered through `MessageBubble` under the sync highlight
// store, as `markdown-golden.test.tsx` does, and read as `.msg-assist > p`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { MessageBubble } from '../src/session/MessageBubble';
import { chatRunner } from '../src/lib/markdownRunner';
import { parseMarkdown, type ParseOutcome } from '../src/lib/markdownParse';
import { utf8ByteLength } from '../src/lib/markdownGuard';
import { CHAT_SYNC_MAX_BYTES } from '../src/lib/markdownLimits';
import { IMAGE_ONLY_PARAGRAPH } from '../src/lib/markdown';
import { withSyncHighlight } from './highlightTestStore';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const bubble = (text: string) => withSyncHighlight(
  <MessageBubble id="sess-a" event={{ kind: 'assistant', uuid: 'a1', ts: '2026-12-17T12:00:00Z', text }} />,
);

/** The class attribute of each top-level paragraph of the reply (`null` when it has none). */
const paragraphClasses = (c: HTMLElement): (string | null)[] =>
  [...c.querySelectorAll<HTMLElement>('.msg-assist > p')].map((p) => p.getAttribute('class'));

const classesOf = (text: string): (string | null)[] => paragraphClasses(render(bubble(text)).container);

const MARKED = [IMAGE_ONLY_PARAGRAPH];
const UNMARKED = [null];

describe('an image-only paragraph carries the mark (desktop polish wave 268, F2)', () => {
  it('the class is msg-img-only', () => {
    expect(IMAGE_ONLY_PARAGRAPH).toBe('msg-img-only');
  });

  it('a plain image alone is marked', () => {
    expect(classesOf('![a chart](https://example.com/chart.png)')).toEqual(MARKED);
  });

  it('a bare image address alone is marked', () => {
    expect(classesOf('https://example.com/shot.png')).toEqual(MARKED);
  });

  it('a link whose address is an image is marked', () => {
    expect(classesOf('[the render](https://example.com/r.png)')).toEqual(MARKED);
  });

  it('a linked image alone is marked', () => {
    expect(classesOf('[![badge](https://example.com/b.svg)](https://example.com/page)')).toEqual(MARKED);
  });

  it('two images on two lines are one image-only paragraph', () => {
    const a = '![one](https://example.com/1.png)';
    const b = '![two](https://example.com/2.png)';
    expect(classesOf(`${a}\\\n${b}`)).toEqual(MARKED);
    cleanup();
    expect(classesOf(`${a} ${b}`)).toEqual(MARKED);
  });

  it('a sentence with an inline image is not marked', () => {
    expect(classesOf('See ![icon](https://example.com/i.webp) in prose.')).toEqual(UNMARKED);
  });

  it('a refused image alone is not marked', () => {
    expect(classesOf('![x](x.png)')).toEqual(UNMARKED);
    cleanup();
    expect(classesOf('![x](data:image/png;base64,AA)')).toEqual(UNMARKED);
  });

  it('a link with words and an image is not marked', () => {
    expect(classesOf('[see ![i](https://example.com/i.png)](https://example.com/p)')).toEqual(UNMARKED);
  });

  it('a paragraph of text is unchanged', () => {
    const { container } = render(bubble('Just words.'));
    expect(container.querySelector('.msg-assist > p')!.outerHTML).toBe('<p>Just words.</p>');
  });

  it('only the image-only paragraph of a reply is marked', () => {
    expect(classesOf('Words first.\n\n![a chart](https://example.com/chart.png)\n\nWords after.'))
      .toEqual([null, IMAGE_ONLY_PARAGRAPH, null]);
  });
});

describe('the worker path marks it the same (desktop polish wave 268, F2)', () => {
  const viaWorker = async (body: string): Promise<(string | null)[]> => {
    const long = `${body}\n\n${'a'.repeat(CHAT_SYNC_MAX_BYTES)}`;
    expect(utf8ByteLength(long)).toBeGreaterThan(CHAT_SYNC_MAX_BYTES);
    const calls: (() => void)[] = [];
    vi.spyOn(chatRunner, 'parse').mockImplementation((src) => new Promise<ParseOutcome>((resolve) => {
      calls.push(() => resolve(parseMarkdown(src, 'chat')));
    }));
    const { container } = render(bubble(long));
    await act(async () => { calls[0]!(); });
    expect(container.querySelector('.msg-assist pre.msg-plain')).toBeNull();
    // The padding paragraph is last and is text; the paragraph under test is the first.
    return paragraphClasses(container).slice(0, -1);
  };

  it('a plain image is marked and a sentence with an inline image is not', async () => {
    const image = '![a chart](https://example.com/chart.png)';
    const sentence = 'See ![icon](https://example.com/i.webp) in prose.';
    const sync = [classesOf(image), classesOf(sentence)];
    cleanup();
    expect(sync).toEqual([MARKED, UNMARKED]);
    expect(await viaWorker(image)).toEqual(MARKED);
    cleanup();
    vi.restoreAllMocks();
    expect(await viaWorker(sentence)).toEqual(UNMARKED);
  });

  it('a linked image alone is marked on the worker path too', async () => {
    const linked = '[![badge](https://example.com/b.svg)](https://example.com/page)';
    expect(classesOf(linked)).toEqual(MARKED);
    cleanup();
    expect(await viaWorker(linked)).toEqual(MARKED);
  });
});
