// D-8808 (Linear hierarchy wave 8, Task 8.3): the attached-issues read is reached from the watcher only. It was off by default
// until the operator's go for one live capture of its answer (#3123); that capture is taken, the read's fixture is built from it
// (`attachedLiveFixture.ts`), and the go-ahead commit lifted this guard's two "off" pins deliberately, replacing them with what
// is now true: `readAttachedIssues` is named by its own file and `watch.ts` only, called once there, from the watcher's read step
// (`readAttached`), and the only builder of the team link's inputs that passes the `attached` input is `watch.ts`. This test reads
// `server/src` as text (as `single-definition/*.test.ts` does), so a second caller or a second wiring anywhere goes red. The
// capture stays reached from its door only (`linking-attached-capture-reach.test.ts`).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOTS, ccrcRoot, sources } from './single-definition/helpers.js';

const SERVER_SRC = ROOTS.find((r) => r.endsWith(path.join('server', 'src')))!;
const rel = (f: string): string => path.relative(ccrcRoot, f).split(path.sep).join('/');
const FILES = sources(SERVER_SRC).map((f) => ({ file: rel(f), text: readFileSync(f, 'utf8') }));
const WATCH = 'server/src/watch.ts';
const REACH = 'the attached-issues read is reached from the watcher\'s read step only (D-8808); a second caller or wiring is a '
  + 'second owner of the read';

describe('the attached-issues read is reached from watch.ts only (D-8808)', () => {
  it('no server/src file but its own and watch.ts names readAttachedIssues', () => {
    const holders = FILES.filter((f) => /\breadAttachedIssues\b/.test(f.text)).map((f) => f.file);
    expect(holders, REACH).toEqual(['server/src/linking/attachedIssues.ts', WATCH]);
  });

  it('watch.ts calls it once, inside its read step `readAttached`', () => {
    const text = FILES.find((f) => f.file === WATCH)!.text;
    const calls = [...text.matchAll(/\breadAttachedIssues\(/g)].map((m) => m.index);
    expect(calls, REACH).toHaveLength(1);
    const step = text.indexOf('private async readAttached(');
    const next = text.indexOf('\n  }\n', step);
    expect(step, 'the read step is in watch.ts').toBeGreaterThan(-1);
    expect(calls[0]!, REACH).toBeGreaterThan(step);
    expect(calls[0]!, REACH).toBeLessThan(next);
  });

  it('the only file that builds the team link\'s inputs and passes an `attached` input is watch.ts', () => {
    // visibilityLane.ts DECLARES the optional input and reads it; every other file that names the inputs builds them.
    const builders = FILES.filter((f) => /\bTeamLinkInputs\b/.test(f.text) && f.file !== 'server/src/linking/visibilityLane.ts');
    expect(builders.map((f) => f.file), 'the builder of the inputs is watch.ts').toContain(WATCH);
    const passing = builders.filter((f) => /\battached\s*[:(,}]/.test(f.text)).map((f) => f.file);
    expect(passing, REACH).toEqual([WATCH]);
  });

  it('the guard sees the wiring site: server/src/watch.ts is among the files scanned', () => {
    expect(FILES.map((f) => f.file)).toContain(WATCH);
  });
});
