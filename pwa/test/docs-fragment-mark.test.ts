// Wave 97 (run 4918): the element a plain view's arrival marks, decided in `src/docs/fragmentMark.ts` (plan
// 2026-12-04-docs-fragment-arrival-mark §2). The reader frame's arrival is the library's own since 1.3.0 (wave 130, D-9950): its
// cases were deleted with `frameArrival`; the frame's own file, `docs-fragment-mark-frame.test.tsx`, pins what the bridge hands the frame. Every case
// here reads the html the shared library itself renders, so an element's place is the renderer's, not a hand-written copy.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { render } from '@synapsium-labs/pinax-lib/render';
import { FRAGMENT_MARK_MS, decodedOnce, fragmentTarget } from '../src/docs/fragmentMark';

/** One document with a comment anchor in every place the rulings name. */
const MD = [
  '# Title', '',
  '## Goal one', '<!-- id:g-1 -->', '',
  'Para one.', '',
  'Intro para.', '',
  '<!-- id:lone -->', '',
  'After the lone anchor.', '',
  '<!-- id:twice-a -->', '<!-- id:twice-b -->', '',
  'After two anchors.', '',
  '- item', '  <!-- id:in-li -->', '',
  '> quote', '> <!-- id:in-q -->', '',
  '## Café ünïcode', '<!-- id:g-2 -->', '',
  'Text.[^1]', '',
  '[^1]: The note.', '',
  '<!-- id:last -->', '',
].join('\n');

function html(md = MD): string {
  const r = render(md, { highlight: false });
  if (r.outcome !== 'rendered') throw new Error(`not rendered: ${r.outcome}`);
  return r.html;
}

function body(md = MD): HTMLElement {
  return new DOMParser().parseFromString(html(md), 'text/html').body;
}

describe('the element a plain view\'s arrival marks (plan §2)', () => {
  it('the element that carries the id is marked as itself: a heading, a footnote', () => {
    expect(fragmentTarget(body(), 'goal-one')?.tagName).toBe('H2');
    const note = fragmentTarget(body(), 'fn1') ?? fragmentTarget(body(), 'fn-1');
    expect(note, 'the library names its note fn1 or fn-1').not.toBeNull();
  });

  it('a percent-encoded fragment finds its decoded id; a malformed escape names nothing; an empty fragment names nothing', () => {
    const b = body();
    const id = b.querySelector('h2:last-of-type')!.id;
    expect(id).not.toBe('');
    expect(fragmentTarget(b, encodeURIComponent(id))?.id).toBe(id);
    expect(fragmentTarget(b, '%E0%A4%A')).toBeNull();
    expect(fragmentTarget(b, '')).toBeNull();
  });

  it('CONTROL: a fragment that names nothing marks nothing', () => {
    expect(fragmentTarget(body(), 'no-such-place')).toBeNull();
  });

  it('the ids are compared as strings: a fragment holding selector syntax is never a selector', () => {
    const b = new DOMParser().parseFromString('<p id="a]b">x</p><p id="c">y</p>', 'text/html').body;
    expect(fragmentTarget(b, 'a]b')?.textContent).toBe('x');
    expect(fragmentTarget(b, '*')).toBeNull();
  });

  it('an empty fragment names nothing, not an element whose id is empty', () => {
    const b = new DOMParser().parseFromString('<h2 id="">???</h2><p id="p">x</p>', 'text/html').body;
    expect(fragmentTarget(b, '')).toBeNull();
    expect(fragmentTarget(b, 'p')?.textContent, 'CONTROL').toBe('x');
  });

  it('the one decoder: a malformed escape keeps its raw text, which the raw id still finds', () => {
    expect(decodedOnce('caf%C3%A9')).toBe('café');
    expect(decodedOnce('%E0%A4%A')).toBe('%E0%A4%A');
    const b = new DOMParser().parseFromString('<p id="%E0%A4%A">x</p>', 'text/html').body;
    expect(fragmentTarget(b, '%E0%A4%A')?.textContent).toBe('x');
  });
});

describe('the mark\'s span', () => {
  it('is the shared library\'s flash, 1900 ms, and the sheet\'s animation runs exactly that span', () => {
    expect(FRAGMENT_MARK_MS).toBe(1900);
    const css = readFileSync(path.join(import.meta.dirname, '..', 'src', 'docs', 'docs.css'), 'utf8');
    const spans = [...css.matchAll(/animation:\s*docs-arrival-mark\s+([\d.]+)s\b/g)].map((m) => Number(m[1]));
    expect(spans, 'one animated rule names the fade').toHaveLength(1);
    expect(Math.round(spans[0]! * 1000), 'docs.css runs the fade over FRAGMENT_MARK_MS').toBe(FRAGMENT_MARK_MS);
  });
});
