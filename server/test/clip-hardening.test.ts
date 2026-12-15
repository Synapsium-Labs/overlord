// Attach hardening (desktop polish wave 246, plan Task 6m). Any file can be attached, so what the store keeps and what
// the serve route sends back are the security boundary: a stored attachment and its folder are private to the user the
// server and the sessions run as; every reply that serves a stored file carries a sandbox policy and a disposition; the
// text rows of the serve table declare UTF-8; and the 12 MB and four-file limits have one definition, in
// `shared/api.ts`, which the server and the console both read. The route-level cases are in `clip-any-file.test.ts`.
import { describe, it, expect } from 'vitest';
import { chmodSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localIO } from '../src/io.js';
import { CLIP_MIME, clipServeHeaders } from '../src/clip.js';
import { CLIP_IMAGE_EXTS } from '../../shared/api.js';
import { mkTmp } from './tmpHelpers.js';
import { parsedFile } from './scan/symbols.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const NAME = (ext: string) => `clip-20261215-010203-a1b2c3d4-notes.${ext}`;

describe('the serve reply: type, sandbox and disposition, decided in one place', () => {
  it('serves a picture inline under its own type, sandboxed, with nosniff and the immutable cache line', () => {
    expect(clipServeHeaders(NAME('png'))).toEqual({
      'content-type': 'image/png',
      'x-content-type-options': 'nosniff',
      'content-security-policy': 'sandbox',
      'content-disposition': `inline; filename="${NAME('png')}"`,
      'cache-control': 'private, max-age=31536000, immutable',
    });
  });

  it('serves a text row inline, declaring UTF-8, sandboxed', () => {
    const h = clipServeHeaders(NAME('md'));
    expect(h['content-type']).toBe('text/markdown; charset=utf-8');
    expect(h['content-security-policy']).toBe('sandbox');
    expect(h['content-disposition']).toBe(`inline; filename="${NAME('md')}"`);
  });

  // Anything the table does not type is an opaque download: the type says so, and now the disposition says so too.
  for (const ext of ['html', 'svg', 'js', 'zip', 'exe', 'constructor']) {
    it(`serves .${ext} as an opaque download with an attachment disposition, sandboxed`, () => {
      const h = clipServeHeaders(NAME(ext));
      expect(h['content-type']).toBe('application/octet-stream');
      expect(h['x-content-type-options']).toBe('nosniff');
      expect(h['content-security-policy']).toBe('sandbox');
      expect(h['content-disposition']).toBe(`attachment; filename="${NAME(ext)}"`);
    });
  }

  it('reads the extension case-blind, as the store writes it', () => {
    expect(clipServeHeaders('clip-20261215-010203-a1b2c3d4.PDF')['content-type']).toBe('application/pdf');
  });

  it('sends every table row with the sandbox policy and a disposition (no row is exempt)', () => {
    for (const ext of Object.keys(CLIP_MIME)) {
      const h = clipServeHeaders(NAME(ext));
      expect(h['content-security-policy'], ext).toBe('sandbox');
      expect(h['content-disposition'], ext).toMatch(/^inline; filename="clip-[A-Za-z0-9._-]+"$/);
    }
  });
});

describe('the serve table', () => {
  // Review 3686 F4: the console reads the table's keys (`namedUpload`), so a picture type added to the table without
  // being one of the four picture extensions would be served inline as an image and staged as a document chip.
  it('types exactly the four picture extensions as images', () => {
    const imageKeys = Object.entries(CLIP_MIME).filter(([, t]) => t.startsWith('image/')).map(([e]) => e).sort();
    expect(imageKeys).toEqual([...CLIP_IMAGE_EXTS].sort());
  });

  // Measured 2026-12-15 in Chromium 153 (headless, en-US, ru-RU and ja-JP): `text/plain`, `text/markdown` and
  // `text/yaml` with no charset decode as windows-1252, so non-Latin text shows wrongly in the opened tab.
  it('declares UTF-8 on every text row, and on no other', () => {
    for (const [ext, type] of Object.entries(CLIP_MIME)) {
      if (type.startsWith('text/')) expect(type, ext).toMatch(/; charset=utf-8$/);
      else expect(type, ext).not.toMatch(/charset/);
    }
    expect(Object.entries(CLIP_MIME).filter(([, t]) => t.startsWith('text/')).map(([e]) => e).sort())
      .toEqual(['csv', 'log', 'md', 'tsv', 'txt', 'yaml', 'yml']);
  });
});

describe('the store is private', () => {
  it('writes a clip 0600 in a session folder 0700, whatever the umask leaves', async () => {
    const dir = path.join(mkTmp('ccrc-cliphard-'), '.cc-clips', 'lane-a-project-a');
    const file = path.join(dir, NAME('txt'));
    const old = process.umask(0o022);
    try {
      await localIO.writeFileB64(file, Buffer.from('notes\n').toString('base64'));
    } finally {
      process.umask(old);
    }
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(readFileSync(file, 'utf8')).toBe('notes\n');
  });

  it('narrows a session folder an older build left open', async () => {
    const dir = path.join(mkTmp('ccrc-cliphard-'), '.cc-clips', 'lane-a-project-a');
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o755);
    await localIO.writeFileB64(path.join(dir, NAME('md')), Buffer.from('x').toString('base64'));
    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });
});

describe('the limits have one definition', () => {
  // `CLIP_MAX_BYTES` and `CLIP_MAX_PER_MESSAGE` live in `shared/api.ts`; the server's routes and the console's words
  // read them. A second spelled copy is the drift this pins against.
  // Keyed on the parse census (`scan/parse.ts`), never on a literal read of the file: `server.ts`'s literal source pins
  // may only shrink (D-5854).
  it('the server imports both limits from shared/api.ts and binds no value of its own', () => {
    const parsed = parsedFile('server/src/server.ts');
    const fromApi = parsed.imports.filter((e) => e.kind === 'import' && /\/shared\/api\.js$/.test(e.specifier))
      .flatMap((e) => e.names);
    expect(fromApi).toEqual(expect.arrayContaining(['CLIP_MAX_BYTES', 'CLIP_MAX_PER_MESSAGE']));
    const ownLimit = (init: string): boolean => /^12\s*\*\s*1024\s*\*\s*1024$/.test(init.trim())
      || /CLIP_MAX_(?:BYTES|PER_MESSAGE)/.test(init);
    expect(parsed.bindings.filter((b) => ownLimit(b.init)).map((b) => `${b.name} = ${b.init}`)).toEqual([]);
  });

  it('the console\'s refusal words do not spell the size', () => {
    const src = readFileSync(path.join(ROOT, 'pwa', 'src', 'lib', 'refusalWords.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');   // code only: a comment may say the number
    expect(src).not.toMatch(/\b12 MB\b/);
  });
});
