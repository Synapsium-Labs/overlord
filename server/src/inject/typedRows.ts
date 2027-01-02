// Does a drawn input box show the text that was typed, space for space (#6005)? Ring L1, context C3 (Session Conversation, by its
// `inject/**` row): rows and text in, an answer out, with no pane and no key. `send.ts` cuts the box out of the capture (`drawnBox`) and
// acts on the answer: before an Enter, and before a key that clears.

/** The box's rows as `send.ts#drawnBox` cuts them, and the width of its closing rule. */
export interface DrawnBox { readonly rows: readonly string[]; readonly width: number }

/** The pane's columns past the last one that text is known to fill. The boxes of Claude Code 2.1.300 on record (220 columns wide) fill 216
 *  of a row and wrap a word that would end at 218; none shows 217. A word that would end there counts as wrapped, since refusing it would
 *  refuse many ordinary messages: a line break put in place of a space exactly there is not seen where 217 does fit. A recording of a row
 *  of 217 makes this 3, and nothing is open any more. */
const ROW_MARGIN = 4;
/** The most columns one tab takes: a terminal's widest tab stop. */
const TAB_COLUMNS = 8;
/** The characters every terminal draws two columns wide, and those one may: for `columnRange`. */
const WIDE = /^(?:[\u1100-\u115f\u2e80-\u303e\u3041-\u4dbf\u4e00-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]|\p{Emoji_Presentation})/u;
const MAYBE_WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{10000}-\u{10ffff}]|\p{Extended_Pictographic}/gu;
const LETTERS = new Intl.Segmenter('en', { granularity: 'grapheme' });
/** The fewest and the most columns `text` takes: a letter with its marks is one letter at least, and every part of it on its own at most. */
const columnRange = (text: string): readonly [number, number] => [
  [...LETTERS.segment(text)].reduce((n, { segment }) => n + (WIDE.test(segment) ? 2 : 1), 0),
  [...text].reduce((n, c) => n + (c === '\t' ? TAB_COLUMNS : 1), 0) + (text.match(MAYBE_WIDE)?.length ?? 0)];
/** What a wrap may drop where a row begins: plain spaces and tabs. Any other space is drawn. */
const lessJoin = (text: string): string => text.replace(/^[ \t]+/, '');
/** tmux leaves out the plain spaces a row ends in, so only those cannot be told from padding: any other space there is text. */
export const lessPadding = (row: string): string => { let end = row.length; while (end > 0 && row[end - 1] === ' ') end--; return row.slice(0, end); };

/**
 * #6005. How far into `text` the row `seen` reaches when it draws `text` from `at` on, character for character; -1 when it does not. The
 * one looser place is a tab in `text`: it is a tab, or one to `TAB_COLUMNS` spaces, in the row, each tab with its own, and spaces typed
 * beside it count on top. A tab drawn as nothing or as anything else does not match, nor does a tab where none was typed. Spaces added
 * or removed exactly at a typed tab, within that bound, cannot be seen.
 */
function drawnTo(text: string, at: number, seen: string): number {
  if (text.startsWith(seen, at)) return at + seen.length;
  // Each place the row may have reached, with how many spaces its tab has taken so far.
  let places = new Map<number, ReadonlySet<number>>([[at, new Set([0])]]);
  for (const ch of seen) {
    const next = new Map<number, Set<number>>();
    const reach = (i: number, taken: number): void => { next.set(i, (next.get(i) ?? new Set()).add(taken)); };
    const step = (i: number, taken: number): void => {
      if (text[i] !== '\t') { if (taken === 0 && text.startsWith(ch, i)) reach(i + ch.length, 0); return; }
      if (ch === '\t' && taken === 0) reach(i + 1, 0);
      if (ch === ' ' && taken < TAB_COLUMNS) reach(i, taken + 1);
      if (taken > 0) step(i + 1, 0);
    };
    for (const [i, counts] of places) for (const taken of counts) step(i, taken);
    if (next.size === 0) return -1;
    places = next;
  }
  // A row ends in a visible character, its padding cut, so every way to read it reaches the same place.
  return Math.max(...places.keys());
}

/**
 * #6005. Are the box's rows `typed` row by row, SPACES INCLUDED? `renderedAsTyped` compares up to whitespace, so a space somebody took
 * out or put in between two words is no difference to it; this is asked beside it, before an Enter and before a cleanup key.
 *  - A line begins on a row of its own, its indent as typed, after the box's own two columns.
 *  - Inside a row every space is as typed, a typed tab as `drawnTo` reads it. Plain spaces at a row's end are not in the capture, so
 *    they are not compared; any other space there is.
 *  - A line may go on in the next row only where the terminal wraps it: the next word, or within a long word the next letter, did not
 *    fit in the row (`ROW_MARGIN`). Where that cannot be told, by a character whose width is not known, it may have fitted: not a wrap.
 *  - The next row begins with the next word: a wrap drops the plain spaces typed at the join (every capture of Claude Code 2.1.300 that
 *    wraps) or leaves them at the end of the row above. Where they filled that row first, the ones left over begin the next one, those
 *    and no more: `goesOn`, by a row of the box's width less its own two columns. Any other space in front of the word is a person's. A
 *    plain space lost there, or added where the row above still has room for it, is not in the capture. Any other typed space is: it is
 *    part of a word here, and is seen on one of the two rows.
 *  - A long line drawn as one bare paste chip is that chip's row (`renderedAsTyped` holds it to its place among the others).
 *  - A letter and its accent are the same text spelled as one character or as two (NFC), so both sides are read in one spelling.
 *  - `chip`: is this row the chip of this line?
 *  - `tail`: the first row in view may be anywhere in the text, for a box at its row limit.
 */
export function rowsAsTyped(box: DrawnBox, typed: readonly string[], tail: boolean, chip: (text: string, row: string) => boolean): boolean {
  const parts = typed.map((p) => p.normalize('NFC'));
  const { width } = box;
  const rows = box.rows.map((row) => row.normalize('NFC'));
  /** Is this the end of a row the terminal broke, with `rest` of the line still to come? Only if what comes next did not fit: the plain
   *  spaces before the next word and that word, or within a word its next letter. */
  const wraps = (row: string, rest: string): boolean =>
    columnRange(row + (/^[ \t]+[^ \t]*/.exec(rest)?.[0] ?? String.fromCodePoint(rest.codePointAt(0)!)))[0] > width - ROW_MARGIN;
  /** Where in `text` the row `seen` starts, when the row above it ended at `end`, the plain spaces typed at the join before `next`; -1:
   *  nowhere. */
  const goesOn = (text: string, end: number, next: number, above: string, seen: string): number => {
    const lead = seen.length - lessJoin(seen).length;
    if (lead === 0) return next;
    const join = text.slice(end, next);
    // A tab at the join may be drawn on both rows: as many columns as the typed spaces and tabs can take, and nothing but them.
    if (join.includes('\t')) return columnRange(seen.slice(0, lead))[1] <= columnRange(join)[1] ? next : -1;
    const [least, most] = columnRange(above + join.slice(0, Math.max(0, join.length - lead)));
    return least <= width - 2 && width - 2 <= most ? next - lead : -1;
  };
  const from = (line: number, at: number): boolean => {
    let row = 0;
    let last = '';
    for (; line < parts.length; line++, at = 0) {
      const text = parts[line]!;
      if (row >= rows.length) return false;
      if (chip(text, rows[row]!)) { row++; last = ''; continue; }
      for (let end = -1; ;) {
        if (row >= rows.length) return false;
        let seen = rows[row]!;
        if (end !== -1) {
          const next = text.length - lessJoin(text.slice(end)).length;
          at = goesOn(text, end, next, rows[row - 1]!, seen);
          if (at === -1) return false;
          if (at === next) seen = lessJoin(seen);
        }
        end = drawnTo(text, at, seen);
        if (end === -1) return false;
        row++;
        const rest = text.slice(end);
        if (/^[ \t]*$/.test(rest)) { last = rows[row - 1]! + rest; break; }
        if (!wraps(rows[row - 1]!, rest)) return false;
      }
    }
    // A last row that is exactly full leaves the caret on a blank one of its own.
    return row === rows.length || (row === rows.length - 1 && rows[row] === '' && columnRange(last)[0] >= width - ROW_MARGIN);
  };
  if (from(0, 0)) return true;
  if (!tail) return false;
  const head = rows[0]!;
  for (let line = 0; line < parts.length; line++) {
    if (from(line, 0)) return true;
    // The first row in view may go on from one above it that nobody sees: then no space begins it, but one a typed tab is drawn as.
    if (head !== '') for (let at = 1; at < parts[line]!.length; at++) if ((!/^\s/.test(head) || parts[line]![at] === '\t') && from(line, at)) return true;
  }
  return false;
}
