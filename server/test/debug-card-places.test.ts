// A Debug card is placed on Debug, in every word a person reads (desktop polish wave 265, FU2, FU5 and FU6).
//
// Wave 214 moved five Settings cards to a Debug page: Shadow lanes, Test box, Work in transcript folders, Box settings
// and Permission prompts. The console's own titles were moved then, but a deploy example, the operator manual and a
// mutant's replacement text kept telling a reader to look for a card on the page it left (Automation, Updates or
// Security), and nothing noticed. This census reads every word of that kind and refuses one that places a Debug card on
// an old page, so the next card to move cannot leave a stale sentence behind it.
//
// What is read: the shipped trees (the same list as manual-pointers.test.ts, through `shippedTexts.ts`) with a line that is
// wholly a comment left out, as a comment is for the next engineer; and, whole, the manual and the tracked
// `.example` files under `deploy/`, subfolders too, where a `#` line IS what a person reads.
// The root README is not read: it names no Settings page and no card.
//
// WHY THE CARD LIST IS HAND-KEPT: the card titles live in the pwa's `SETTINGS_CARDS`, which a server test does not import
// (a server test never reads the pwa's modules). When a sixth card moves to Debug, add its title to CARDS here.
//
// KNOWN WIDTH: the scan reads a line at a time and knows two forms of a place: the page before the card
// (`Settings › Automation › Test box`, its comma form, and `Settings › Automation's **Test box**`) and the card before
// the page (`the Test box card (Settings › Automation)`). A place split across a line, and any other phrasing, is held
// by the positive table alone, which names each place known to say Debug today and counts it exactly. A shipped Markdown
// file other than the manual is read as code, so its `#` headings and `*` bullets count as comment lines and a stale
// place on one of them is not seen.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { MANUAL_PATH } from './manualText.js';
import { ROOT, SHIPPED, codeLineHits, readTexts } from './shippedTexts.js';

/** The five cards wave 214 moved to Debug. */
const CARDS = ['Shadow lanes', 'Test box', 'Work in transcript folders', 'Box settings', 'Permission prompts'] as const;
/** The pages those cards used to sit on. */
const OLD = ['Automation', 'Updates', 'Security'] as const;

const CARD_ALT = CARDS.join('|');
const OLD_ALT = OLD.join('|');
/** A word that places a Debug card on an old page: `Settings › <old> › <card>`, `Settings, <old>, <card>`,
 * `Settings › <old>'s **<card>`, or `<card> card (Settings › <old>)`. */
const PLACE = new RegExp(
  `Settings(?: ›|,) (?:${OLD_ALT})(?:'s \\*\\*| › |, )(?:${CARD_ALT})|(?:${CARD_ALT})\\*{0,2} card \\(Settings(?: ›|,) (?:${OLD_ALT})\\)`);

/** Lines the scan leaves out, matched on the whole trimmed line.
 *
 * The catalogue's Shadow lanes place is still Automation: the settings S3 run's held case pins that text, so the word
 * and its pin move together in that run's pull request (call 6035). Remove this entry then. */
const SKIPPED = [
  { file: 'shared/settingsCatalogue.ts', line: "const AT_SHADOW_LANES = 'Settings › Automation › Shadow lanes';" },
] as const;

/** A deploy example is read whole: its `#` lines are the words a person reads. */
const isDeployExample = (file: string): boolean => /^deploy\/.+\.example$/.test(file);
const underShipped = (file: string): boolean => SHIPPED.some((s) => file === s || file.startsWith(`${s}/`));

/** Each line of a text that places a Debug card on an old page, comments read too, as `<file>:<line>`. */
function wholeHits(file: string, text: string): string[] {
  return text.split('\n').flatMap((l, i) => PLACE.test(l) ? [`${file}:${i + 1}`] : []);
}

/** What the census reads of one file, as `<file>:<line>` hits: the manual and a deploy example whole, a shipped code file
 * without its comment lines, any other file not at all. */
function readHits(file: string, text: string): string[] {
  if (isDeployExample(file) || file === MANUAL_PATH) return wholeHits(file, text);
  return underShipped(file) ? codeLineHits(file, text, PLACE) : [];
}

/** The positive table's text of a file: every run of whitespace is one space, so a sentence on two lines still counts. */
const collapse = (text: string): string => text.replace(/\s+/g, ' ');

// The ONE git ls-files call: CI's fast plan finds a whole-tree guard by it (see shippedTexts.ts). The manual and one
// test file the positive table reads ride the same listing.
const EXTRA = [MANUAL_PATH, 'server/test/sim/approvalEnvelopeSets.ts'] as const;
const FILES = readTexts(execFileSync('git', ['ls-files', '-z', '--', ...SHIPPED, ...EXTRA],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean));
const textOf = (file: string): string => FILES.find((f) => f.file === file)?.text ?? '';

/** The `<file>:<line>` of each line a SKIPPED entry names, matched on the whole trimmed line. */
const skippedHits = (): string[] => SKIPPED.flatMap((s) =>
  textOf(s.file).split('\n').flatMap((l, i) => l.trim() === s.line ? [`${s.file}:${i + 1}`] : []));

describe('a Debug card is placed on Debug, in every word a person reads', () => {
  it('the scan read the shipped trees, the manual and the deploy examples', () => {
    expect(FILES.length, 'git ls-files listed the shipped trees').toBeGreaterThan(1000);
    for (const f of ['ccd/ccrc-doctor-checks', 'shared/settingsCatalogue.ts', 'deploy/ccrc.env.example', MANUAL_PATH]) {
      expect(FILES.some((x) => x.file === f), f).toBe(true);
    }
    // One tracked file under each shipped root, hand-written (a loop over SHIPPED cannot see a root dropped from it),
    // and one `.mjs` and one `.sh` file, the two kinds a loader could filter out.
    for (const f of ['ccd/ccrc', 'deploy/ccrc.env.example', 'install.sh', 'pwa/src/main.tsx', 'ui/src/index.ts',
      'shared/api.ts', 'server/src/index.ts', 'agent/src/server.ts', 'ccd/compact-card.mjs', 'deploy/build-release.sh']) {
      expect(FILES.some((x) => x.file === f), f).toBe(true);
    }
  });

  it('no line a person reads places a Debug card on Automation, Updates or Security', () => {
    const skipped = new Set(skippedHits());
    const hits = FILES.flatMap((f) => readHits(f.file, f.text));
    expect(hits.filter((h) => !skipped.has(h))).toEqual([]);
  });

  it('the one skipped line is the catalogue\'s Shadow lanes place, and nothing else is skipped', () => {
    expect(SKIPPED.length).toBe(1);
    const lines = textOf('shared/settingsCatalogue.ts').split('\n').map((l) => l.trim());
    // Once the settings S3 run moves the word, the place says Debug and this skip is harmless; the entry is then removed.
    const debugForm = SKIPPED[0].line.replace('Automation', 'Debug');
    expect(lines.includes(SKIPPED[0].line) || lines.includes(debugForm), SKIPPED[0].line).toBe(true);
    expect(SKIPPED[0].file).toBe('shared/settingsCatalogue.ts');
    // What the skip matches is that one line (or none, once it is gone), never a wider set of lines.
    const skipped = skippedHits();
    expect(skipped.length, `the skip matched ${skipped.length} lines`).toBeLessThanOrEqual(1);
    for (const h of skipped) expect(lines[Number(h.split(':')[1]) - 1], h).toBe(SKIPPED[0].line);
  });

  it('each place form is a hit, its Debug form and a code comment are not (the guard on the guard)', () => {
    const hits = [
      "const AT = 'Settings › Automation › Shadow lanes';",
      "'(Settings, Automation, Shadow lanes)'",
      "Settings › Automation's **Test box** card (TB10)",
      '# The Test box card (Settings, Automation) writes',
      'Settings › Updates › Box settings',
      'Settings › Security › Permission prompts',
      // Appended: the case reads hits[0] and hits[3] by index. One line per card the list holds only by this case, and
      // one card-before-page line in its `›` form.
      'Settings › Automation › Work in transcript folders',
      'the Test box card (Settings › Automation)',
    ];
    // A code line is a hit in a shipped code file; the `#` line is a comment there, so it is read as a deploy example is.
    // The made-up code file is named once, so no `file.ts:N` literal reads as a line citation (citations.test.ts).
    const CODE = 'server/src/x.ts';
    for (const l of hits.filter((h) => !h.startsWith('#'))) expect(readHits(CODE, l), l).toEqual([`${CODE}:1`]);
    for (const l of hits) expect(readHits('deploy/x.example', l), `${l} read as a deploy example`).toEqual(['deploy/x.example:1']);
    for (const l of hits) expect(readHits(MANUAL_PATH, l), `${l} read as the manual`).toEqual([`${MANUAL_PATH}:1`]);
    const passes = hits.map((l) => l.replace(/Automation|Updates|Security/, 'Debug'));
    for (const l of passes) {
      for (const file of [CODE, 'deploy/x.example', MANUAL_PATH]) expect(readHits(file, l), `${l} in ${file}`).toEqual([]);
    }
    // A comment line in a shipped code file is not read, though the same words read whole are a hit.
    const comment = '// D-8274: Settings › Automation › Shadow lanes, the one card';
    expect(readHits(CODE, comment), 'a // comment in a code file').toEqual([]);
    expect(readHits(CODE, hits[3]!), 'a # comment in a code file').toEqual([]);
    expect(readHits('deploy/x.example', comment), 'the comment is a hit when comments are read').toEqual(['deploy/x.example:1']);
    expect(readHits('deploy/testbox/x.example', hits[3]!), 'a # line in a deploy example in a subfolder is read whole')
      .toEqual(['deploy/testbox/x.example:1']);
    expect(readHits('docs/other.md', hits[0]!), 'a file outside the census is not read').toEqual([]);
  });

  it('every place word that names a Debug card names Debug', () => {
    const TABLE = [
      { id: 'P1', file: 'shared/coordinatorAdvisor.ts', needle: '(Settings › Debug › Shadow lanes)' },
      { id: 'P2', file: 'shared/plainAutoMemory.ts', needle: '(Settings › Debug › Shadow lanes)' },
      { id: 'P3', file: 'server/src/continuity/quiz.ts', needle: '(Settings, Debug, Shadow lanes)' },
      { id: 'P4', file: 'server/src/buildCaptureLane.ts', needle: 'Settings › Debug › Test box' },
      { id: 'P5', file: 'ccd/ccrc-doctor-checks', needle: 'Test box card (Settings › Debug)' },
      { id: 'P6', file: 'ccd/ccrc-doctor-checks', needle: '(Settings › Debug › Shadow lanes)' },
      { id: 'P7', file: 'deploy/ccrc.env.example', needle: 'Test box card (Settings, Debug)' },
      { id: 'P8', file: MANUAL_PATH, needle: 'Settings › Debug › Work in transcript folders' },
      { id: 'P9', file: MANUAL_PATH, needle: 'Settings › Debug shows it per node in a read-only **Box settings** card' },
      { id: 'P10', file: MANUAL_PATH, needle: "Settings › Debug's **Test box** card" },
      { id: 'P11', file: 'server/test/sim/approvalEnvelopeSets.ts', needle: '`Open Settings › Debug and find' },
      // The Throne Room's start line names the card by a link word on two rows, so each needle holds its row's name.
      { id: 'P12', file: 'pwa/src/overlord/startLine.ts',
        needle: "name: 'the lanes', place: 'shadow-lanes', link: 'The Shadow lanes card in Settings › Debug'" },
      { id: 'P13', file: 'pwa/src/overlord/startLine.ts',
        needle: "name: 'the baseline', place: 'shadow-lanes', link: 'The Shadow lanes card in Settings › Debug'" },
      { id: 'P14', file: MANUAL_PATH, needle: '**Shadow lanes** card, in Settings › Debug' },
      { id: 'P15', file: 'pwa/src/lib/refusalWords.ts', needle: 'Set it live on the Shadow lanes card, in Settings › Debug.' },
    ] as const;
    const counts = TABLE.map((p) => ({ id: p.id, file: p.file, needle: p.needle,
      count: collapse(textOf(p.file)).split(p.needle).length - 1 }));
    expect(counts.filter((c) => c.count !== 1)).toEqual([]);
  });
});
