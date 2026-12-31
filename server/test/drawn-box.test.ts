// `drawnBox` completes one shape only, a box drawn as its marker row alone, and leaves every other pane as a case wrote it (#6005).
import { expect, it } from 'vitest';
import { drawnBox } from './drawnBox.js';

const RULE = '─'.repeat(60);

it.each([['empty', '❯ \n'], ['with text', '❯ hello\n'], ['under scrollback', 'a turn\n❯ hello\n'], ['coloured', '\x1b[39m❯ hello\n']])('a lone marker row, %s, is drawn between two rules', (_n, pane) => {
  const rows = drawnBox(pane).split('\n'); const at = rows.findIndex((r) => r.includes('❯'));
  expect([rows[at - 1], rows[at + 1]]).toEqual(['─'.repeat(200), '─'.repeat(200)]);
  expect(rows.filter((r) => !r.startsWith('─')).join('\n')).toBe(pane);
});

it.each<[string, string | null]>([
  ['a failed capture', null], ['a blank pane', ''], ['no marker row', 'a turn\nmore\n'], ['no rule below', `${RULE}\n❯ hello\n`], ['no rule above', `❯ hello\n${RULE}\n`],
  ['a whole box', `${RULE}\n❯ hello\n${RULE}\n`], ['several rows', '❯ one\n  two\n'], ['a row further down', '❯ one\n\n⏺ a turn\n'], ['two marker rows', '❯ past\n❯ hello\n'],
  ['a menu', 'Pick\n❯ 1. Red\n  2. Blue\nEnter to select\n'], ['a one-row menu', '❯ 1. Red\n'], ['a permission question', 'Proceed?\n❯ Yes\nEsc to cancel\n'],
])('%s is returned as it is', (_n, pane) => { expect(drawnBox(pane)).toBe(pane); });
