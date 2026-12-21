// Kit W25 fix round 1 (D-9960): the ONE case table of link targets. Every form `ccd/testbox-kit-pull` refuses in a link (read from
// its link arm, `_tba_kit_members_ok`, and the walk of the unpacked tree, `_tba_kit_tree_ok`) is a row with the verdict it gets, and
// so are some targets it places. Two suites run every row: `kit-check.test.ts` (the check's decider, `linkTargetRefusal`, must
// agree: a target the pull refuses fails at the check, never after Confirm) and `testbox-kit-pull.test.ts` (the pull itself). Not a
// test file: it holds data only.

/** `name` is the link's path inside its package (its depth is its number of directories), `target` its text, `ok` whether the pull
 *  places it and the check accepts it. No `name` starts at a plugin default location, so the check's own rule for those never
 *  answers a row. */
export interface LinkTargetCase { readonly label: string; readonly name: string; readonly target: string; readonly ok: boolean }

export const LINK_TARGET_CASES: readonly LinkTargetCase[] = [
  // refused: the forms the pull's listing arm names
  { label: 'a target holding //', name: 'l', target: 'a//x', ok: false },
  { label: 'a target ending in //', name: 'l', target: 'a/b//', ok: false },
  { label: 'a target that is // alone', name: 'l', target: '//', ok: false },
  { label: 'a leading .. then //', name: 'd/l', target: '..//x', ok: false },
  { label: 'an empty target', name: 'l', target: '', ok: false },
  { label: 'an absolute target', name: 'l', target: '/etc/passwd', ok: false },
  { label: 'the root as a target', name: 'd/l', target: '/', ok: false },
  { label: 'a .. at the package root', name: 'l', target: '..', ok: false },
  { label: 'a .. out of the package from one directory down', name: 'd/l', target: '../../x', ok: false },
  { label: 'a .. out of the package from two directories down', name: 'a/b/l', target: '../../../x', ok: false },
  { label: 'a .. after a named segment', name: 'd/l', target: 'a/../x', ok: false },
  { label: 'a .. after descending, back to where it began', name: 'd/l', target: 'a/..', ok: false },
  { label: 'a .. after a . that follows a named segment', name: 'd/l', target: 'a/./..', ok: false },
  { label: 'a .. that climbs after descending and then out', name: 'l', target: 'a/../../x', ok: false },
  { label: 'a backslash in the target', name: 'l', target: 'a\\b', ok: false },
  { label: 'a newline in the target', name: 'l', target: 'a\nb', ok: false },
  { label: 'a tab in the target', name: 'l', target: 'a\tb', ok: false },
  { label: 'a DEL in the target', name: 'l', target: 'a\u007fb', ok: false },
  { label: 'a control character in the target', name: 'l', target: 'a\u0001b', ok: false },
  { label: '" -> " in the target', name: 'l', target: 'a -> b', ok: false },
  // placed: inside the package, a leading run of .. no longer than the link's depth
  { label: 'a plain relative target', name: 'l', target: 'f.txt', ok: true },
  { label: 'a target of two segments', name: 'l', target: 'd/f.txt', ok: true },
  { label: 'a target with a space', name: 'l', target: 'dir name/f g.txt', ok: true },
  { label: 'a non-ASCII target', name: 'l', target: '\u00e9.md', ok: true },
  { label: 'the link\'s own directory', name: 'd/l', target: '.', ok: true },
  { label: 'a leading ./', name: 'l', target: './f.txt', ok: true },
  { label: 'one .. from one directory down', name: 'd/l', target: '../f.txt', ok: true },
  { label: 'one .. then a descent', name: 'd/l', target: '../e/f.txt', ok: true },
  { label: 'two .. from two directories down, to the root', name: 'a/b/l', target: '../..', ok: true },
  { label: 'a . between the leading .. and a name', name: 'd/l', target: '.././f.txt', ok: true },
  { label: 'a trailing slash', name: 'l', target: 'd/', ok: true },
];
