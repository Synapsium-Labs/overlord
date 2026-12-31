// A hand-written pane that draws the input box as its marker row alone, with no rule above or below it, completed to the box Claude Code
// draws: the same row between its two rules (#6005: an Enter goes only on a box read down to its closing rule). It completes that ONE
// shape. A blank or failed pane, one with no marker row, with a rule anywhere, with more than one marker row, with a row below the marker
// or with a dialog is returned as it is: a case that draws a pane broken on purpose keeps it broken.
const RULE = '─'.repeat(200);
const MARKER = /^(?:\x1b\[[0-9;]*m)*❯/;
const DIALOG = /Enter to (?:select|confirm)|Esc to cancel|^\s*(?:❯\s*)?\d+\.\s/m;

export function drawnBox(pane: string): string;
export function drawnBox(pane: string | null): string | null;
export function drawnBox(pane: string | null): string | null {
  if (pane === null) return null;
  const rows = pane.split('\n');
  const at = rows.findIndex((row) => MARKER.test(row));
  if (at === -1 || rows.filter((row) => MARKER.test(row)).length > 1 || rows.some((row) => /─{8,}/.test(row)) || DIALOG.test(pane)) return pane;
  if (rows.slice(at + 1).some((row) => row !== '')) return pane;
  return [...rows.slice(0, at), RULE, rows[at], RULE, ...rows.slice(at + 1)].join('\n');
}
