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
import { CLIP_IMAGE_EXTS, CLIP_MAX_BYTES } from '../../shared/api.js';
import { MAX_READ_B64_BYTES } from '../../agent/src/fileops.js';
import { mkTmp } from './tmpHelpers.js';
import { parsedFile } from './scan/symbols.js';
import { identifierReferences, ts } from './scan/parse.js';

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

  // Review 6013 F2: a second spelling need not be a binding. The two route guards are read from the parse census: each
  // handler reads its shared limit, and no comparison in either has a numeric constant (`4`, `12 << 20`, `12582912`,
  // `12 * 1024 * 1024`) on one side; only 0 and 1, an emptiness or a single-item check, are not limits.
  // Review 6021 (Task 6m) found two one-edit spellings that guard missed, and this case now flags both: a number INSIDE
  // an operand or a binding's initialiser (`Math.min(CLIP_MAX_BYTES, 8 * 1024 * 1024)`, `const cap = Math.min(…, 3)`),
  // not only an operand that is wholly a number; and a handler-local binding named as a shared limit
  // (`const CLIP_MAX_BYTES = 8 * 1024 * 1024`), which the comparison then reads in place of the import. The name rule
  // covers a declaration with no initialiser (`let CLIP_MAX_BYTES: number;`), a function and a class of that name too.
  it('the upload and prompt routes compare against the shared limits, never a number of their own', () => {
    const parsed = parsedFile('server/src/server.ts');
    const sf = ts.createSourceFile(parsed.path, parsed.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const lineAt = (pos: number): number => sf.getLineAndCharacterOfPosition(pos).line + 1;
    const COMPARE = new Set<ts.SyntaxKind>([ts.SyntaxKind.LessThanToken, ts.SyntaxKind.LessThanEqualsToken,
      ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.GreaterThanEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);
    /** The value of an expression made only of numeric literals and arithmetic; `null` for anything with a name in it. */
    const constant = (e: ts.Expression): number | null => {
      if (ts.isParenthesizedExpression(e)) return constant(e.expression);
      if (ts.isNumericLiteral(e)) return Number(e.text.replace(/_/g, ''));
      if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.MinusToken) {
        const v = constant(e.operand);
        return v === null ? null : -v;
      }
      if (ts.isBinaryExpression(e)) {
        const l = constant(e.left);
        const r = constant(e.right);
        if (l === null || r === null) return null;
        switch (e.operatorToken.kind) {
          case ts.SyntaxKind.AsteriskToken: return l * r;
          case ts.SyntaxKind.PlusToken: return l + r;
          case ts.SyntaxKind.MinusToken: return l - r;
          case ts.SyntaxKind.LessThanLessThanToken: return l << r;
          case ts.SyntaxKind.AsteriskAsteriskToken: return l ** r;
          default: return null;
        }
      }
      return null;
    };
    const handlers = (['/api/sessions/:id/upload', '/api/sessions/:id/prompt'] as const).map((route) => {
      const call = parsed.calls.find((c) => c.callee === 'app.post' && c.args[0]?.kind === 'string' && c.args[0].text === route);
      expect(call, `${route} is registered with app.post`).toBeDefined();
      const span = call!.argSpans[call!.argSpans.length - 1]!;
      return { route, span, from: lineAt(span.start), to: lineAt(span.end) };
    });
    const handlerAt = (start: number, end: number) => handlers.find((x) => start >= x.span.start && end <= x.span.end);
    /** Every MAXIMAL constant sub-expression of `n` whose value is not 0 or 1, as source text and value: the whole
     *  operand when it is one (`4`, `12 * 1024 * 1024`), and the part of a larger one (`8 * 1024 * 1024` inside
     *  `Math.min(CLIP_MAX_BYTES, 8 * 1024 * 1024)`). `constant` answers `null` for any node with a name in it. */
    const limitConstants = (n: ts.Node): string[] => {
      const v = constant(n as ts.Expression);
      if (v !== null) return v === 0 || v === 1 ? [] : [`${n.getText(sf)} (${String(v)})`];
      const found: string[] = [];
      ts.forEachChild(n, (c) => { found.push(...limitConstants(c)); });   // a callback answering a value would stop the walk
      return found;
    };
    const literalLimits: string[] = [];
    const shadows: string[] = [];
    const walk = (n: ts.Node): void => {
      const h = handlerAt(n.getStart(sf), n.getEnd());
      if (h && ts.isBinaryExpression(n) && COMPARE.has(n.operatorToken.kind)) {
        // A number anywhere in either operand, not only an operand that is wholly a number.
        for (const c of [...limitConstants(n.left), ...limitConstants(n.right)]) literalLimits.push(`${h.route}: ${n.getText(sf)} has ${c}`);
      }
      if (h && ts.isVariableDeclaration(n) && n.initializer) {
        // A binding that carries a number (`const cap = Math.min(CLIP_MAX_BYTES, 3)`) is a limit of its own.
        for (const c of limitConstants(n.initializer)) literalLimits.push(`${h.route}: ${n.getText(sf)} binds ${c}`);
      }
      // A handler-local name of a shared limit is a shadow, whatever it is set to, or whether it is set at all: a
      // `const|let|var` in any form (`let CLIP_MAX_BYTES: number;` too), a destructured name, a parameter, a function
      // or a class. One path reads them all off the tree; the census's own binding list holds only a plain name WITH
      // an initialiser (`parse.ts`), so it would miss a bare `let` and a declaration.
      const declared = (ts.isVariableDeclaration(n) || ts.isBindingElement(n) || ts.isParameter(n) || ts.isFunctionDeclaration(n)
        || ts.isClassDeclaration(n)) ? n.name : undefined;
      if (h && declared && ts.isIdentifier(declared) && /^CLIP_MAX_/.test(declared.text)) {
        shadows.push(`${h.route}: ${n.getText(sf).split('\n')[0]!}`);
      }
      ts.forEachChild(n, walk);
    };
    walk(sf);
    expect(literalLimits).toEqual([]);
    expect(shadows).toEqual([]);
    const uses = identifierReferences(parsed.text, parsed.path, new Set(['CLIP_MAX_BYTES', 'CLIP_MAX_PER_MESSAGE']))
      .filter((r) => r.role !== 'import');
    const inRoute = (route: string, name: string): boolean => {
      const h = handlers.find((x) => x.route === route)!;
      return uses.some((r) => r.name === name && r.line >= h.from && r.line <= h.to);
    };
    expect(inRoute('/api/sessions/:id/upload', 'CLIP_MAX_BYTES'), 'the upload route reads CLIP_MAX_BYTES').toBe(true);
    expect(inRoute('/api/sessions/:id/prompt', 'CLIP_MAX_PER_MESSAGE'), 'the prompt route reads CLIP_MAX_PER_MESSAGE').toBe(true);
  });

  // Review 6013 F1: the agent's base64 read cap stays its own constant (it bounds every base64 read the agent serves,
  // one reply frame, not only a clip's), but the agent must be able to read back anything the server stored.
  it('the agent can read back a clip of the largest size the server stores', () => {
    expect(MAX_READ_B64_BYTES).toBeGreaterThanOrEqual(CLIP_MAX_BYTES);
  });

  it('the console\'s refusal words do not spell the size', () => {
    const src = readFileSync(path.join(ROOT, 'pwa', 'src', 'lib', 'refusalWords.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');   // code only: a comment may say the number
    expect(src).not.toMatch(/\b12 MB\b/);
  });
});
