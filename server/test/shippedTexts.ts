// The shipped files a whole-tree text guard reads, and the two pieces every such guard shares: the loader that turns a
// file list into texts, and the test of a line that is wholly a comment (a comment is for the next engineer, not the
// person at the console). Two guards use it: `manual-pointers.test.ts` and `debug-card-places.test.ts`.
//
// Each guard keeps its OWN `execFileSync('git', ['ls-files', '-z', '--', ...SHIPPED], …)` call and hands the names to
// `readTexts`. CI's fast plan picks a whole-tree guard by finding that call in the test's own source
// (`.github/ci/fast-plan.mjs`, `TREE_READER`), so moving the call in here would drop both guards from every pull
// request's run.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The shipped trees: the scripts under ccd/ and deploy/, install.sh, and the source of pwa, ui, shared, server and agent. */
export const SHIPPED = ['ccd', 'deploy', 'install.sh', 'pwa/src', 'ui/src', 'shared', 'server/src', 'agent/src'] as const;

/** A line that is wholly a comment, in a shell script or in TypeScript. */
export const COMMENT_LINE = /^\s*(?:#|\/\/|\*|\/\*)/;

/** The text of each regular file named, a file with a NUL byte (a binary) left out. */
export function readTexts(files: readonly string[]): readonly { file: string; text: string }[] {
  return files.flatMap((file) => {
    const abs = path.join(ROOT, file);
    if (!statSync(abs, { throwIfNoEntry: false })?.isFile()) return [];
    const bytes = readFileSync(abs);
    return bytes.includes(0) ? [] : [{ file, text: bytes.toString('utf8') }];
  });
}

/** Each non-comment line of one file that matches `pattern`, as `<file>:<line>`. */
export function codeLineHits(file: string, text: string, pattern: RegExp): string[] {
  return text.split('\n').flatMap((l, i) => !COMMENT_LINE.test(l) && pattern.test(l) ? [`${file}:${i + 1}`] : []);
}
