// `textCut` (`lib/textCut.ts`): whether an element's text is cut, the one reader the Docs head's row stage and the session
// header's title both ask. jsdom lays nothing out, so every width is stubbed: the integer read on the element's own
// getters, the sub-pixel read on a `Range` and the element's `getBoundingClientRect`.
import { afterEach, describe, expect, it } from 'vitest';
import { textCut } from '../src/lib/textCut';

const NO_GEOMETRY = Symbol('no-range-geometry');

/** An element whose integer widths are `scroll` and `client`. */
function box(scroll: number, client: number): HTMLElement {
  const el = document.createElement('span');
  el.textContent = 'a long name';
  document.body.append(el);
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scroll });
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: client });
  return el;
}

/** Give a `Range` a `getBoundingClientRect` (or, with `NO_GEOMETRY`, none, as jsdom has), and the box its own width. */
function geometry(el: HTMLElement, text: number | typeof NO_GEOMETRY, width: number): void {
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: text === NO_GEOMETRY ? undefined : () => ({ width: text }),
  });
  el.getBoundingClientRect = () => ({ width }) as DOMRect;
}

afterEach(() => {
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  document.body.replaceChildren();
});

describe('textCut', () => {
  it('is true when the box scrolls wider than it is (the integer read), whatever the Range says', () => {
    const el = box(101, 100);
    geometry(el, NO_GEOMETRY, 100);
    expect(textCut(el)).toBe(true);
  });

  it('is false when the integer widths agree and there is no Range geometry to say more', () => {
    const el = box(100, 100);
    geometry(el, NO_GEOMETRY, 100);
    expect(textCut(el)).toBe(false);
  });

  it('is true when the text is more than a hundredth of a pixel wider than its box, the integers agreeing', () => {
    const el = box(100, 100);
    geometry(el, 100.4, 100);
    expect(textCut(el)).toBe(true);
  });

  it('is false when the text is within the hundredth of a pixel the tolerance allows', () => {
    const el = box(100, 100);
    geometry(el, 100.005, 100);
    expect(textCut(el)).toBe(false);
  });
});
