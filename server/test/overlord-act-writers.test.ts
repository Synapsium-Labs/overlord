// THE ACT WRITERS' CALLERS (Overlord W2, act rows A; plan `w2-act-rows.md` Task A6, F5; part three replaces part one's pin).
// - Every call of `writeActInTx` in `server/src` (outside the store, which defines it) passes, as its write's `allow`, an allow
//   that the SAME function took from a call of the decider's W2 door, `mayActW2`: `answer.allow` where `const answer =
//   mayActW2(…)` in that function, or a local `const` holding that, or a local `const` write object whose `allow` is one of
//   those. An allow from a parameter, a module variable, a literal, the decider called past its door, or a destructuring is red,
//   and so is a call that passes the writer on instead of calling it. A forgery this text census cannot see still fails the
//   decider's run-time check inside the write (`overlord-acts-store.test.ts`).
// - `settleActInTx` has no caller in `server/src` outside the store: the settling lane and its boot pass (act rows B) add the
//   first, and replace that half of this pin.
// - EVERY PRODUCTION CALLER SITS BEHIND `overlord-route-v1` (W2 request record PR B, which replaces "at merge no production caller
//   exists"; the coordinator's ruling on the first caller). The act journal (act journal A) implements the writer's port, and no
//   act writer may write on a running server before act journal B's adoption is on main (act journal A's note, section 8, limit
//   7). The request doors are the first callers, and every door row their file registers carries `overlord-route-v1`, a word no
//   server advertises yet, so the gate refuses each call `capability-missing` at step 2, before the writer is reached. The census
//   holds the callers to exactly the files whose every Overlord row carries that unshipped word: a caller in another file, a
//   row of the file under another word, or the word shipped, each reds it. `overlord-route-v1` must not ship before act journal
//   B's adoption.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ALL, rel } from './single-definition/helpers.js';
import { ts } from './scan/parse.js';
import { OVERLORD_DOORS, type DoorRow } from '../src/coord/overlordDoors.js';
import { SERVER_CAPS } from '../../shared/api.js';

/** The word every production caller's file must sit behind until act journal B's adoption (this file's header). */
const FIRST_CALLER_WORD = 'overlord-route-v1';
/** Every problem with the act writers' production callers: a caller whose file registers no Overlord door, one with a door under
 *  another word, or the word shipped while any caller exists. Pure, so a planted table proves each arm fires. */
export function callerGateProblems(callers: readonly string[], rows: readonly DoorRow[], caps: readonly string[]): string[] {
  const out: string[] = [];
  for (const file of callers) {
    const mine = rows.filter((r) => r.group === 'overlord' && r.file === file);
    if (mine.length === 0) out.push(`${file} writes acts and registers no Overlord door behind ${FIRST_CALLER_WORD}`);
    for (const r of mine) if (r.group === 'overlord' && r.word !== FIRST_CALLER_WORD) out.push(`${file}: ${r.method} ${r.path} carries ${r.word}`);
  }
  if (callers.length > 0 && caps.includes(FIRST_CALLER_WORD)) out.push(`${FIRST_CALLER_WORD} ships while the act writer has production callers`);
  return out;
}

/** The shared move tail of the request doors: reached only from a registration, after its gate (ask 1205, condition 2). */
const MOVE_TAIL = 'moveAfterGate';
/** Every problem with one caller file's registrations: each `app.post` must call the gate with its own row's key, a row of its
 *  path under `overlord-route-v1`, before any call that reaches the act writer (the writer itself, or the shared move tail).
 *  The tail's own definition, which runs from its `const` to the next registration, is set aside, and every other writer call
 *  must sit inside a registration after its gate. The gate refuses `capability-missing` at step 2 for a word the server does not
 *  advertise (`overlord-gate-run.test.ts`), so a registration that holds this rule is unreachable until the word ships. */
export function doorGateProblems(file: string, src: string, table: Readonly<Record<string, DoorRow>>): string[] {
  const out: string[] = [];
  const tailAt = src.indexOf(`const ${MOVE_TAIL} =`);
  const tailEnd = tailAt < 0 ? -1 : src.indexOf('app.post(', tailAt);
  const text = tailAt < 0 ? src : src.slice(0, tailAt) + src.slice(tailEnd < 0 ? src.length : tailEnd);
  const starts = [...text.matchAll(/app\.post\('([^']+)'/g)].map((m) => ({ at: m.index!, path: m[1]! }));
  const reach = new RegExp(`\\b(?:${WRITE}|${MOVE_TAIL})\\(`, 'g');
  const firstReach = [...text.matchAll(reach)].map((m) => m.index!);
  if (starts.length === 0) out.push(`${file} registers no door`);
  for (const at of firstReach) if (starts.length === 0 || at < starts[0]!.at) out.push(`${file}: a writer call sits outside every registration`);
  starts.forEach((s, i) => {
    const seg = text.slice(s.at, i + 1 < starts.length ? starts[i + 1]!.at : text.length);
    const gate = /deps\.gate\(req, reply, '([a-z-]+)'/.exec(seg);
    const reaches = [...seg.matchAll(reach)].map((m) => m.index!);
    if (gate === null) { out.push(`${file}: POST ${s.path} calls no gate`); return; }
    const row = Object.prototype.hasOwnProperty.call(table, gate[1]!) ? table[gate[1]!] : undefined;
    if (row === undefined || row.group !== 'overlord') { out.push(`${file}: POST ${s.path} names gate row ${gate[1]}, which is not an Overlord row`); return; }
    if (row.path !== s.path || row.file !== file) out.push(`${file}: POST ${s.path} names gate row ${gate[1]}, whose door is ${row.path}`);
    if (row.word !== FIRST_CALLER_WORD) out.push(`${file}: POST ${s.path} gates on ${row.word}, not ${FIRST_CALLER_WORD}`);
    if (reaches.some((r) => r < gate.index)) out.push(`${file}: POST ${s.path} reaches the act writer before its gate`);
    // The shared tail acts as the door it is told: each call must name the door the registration gated on (review 5905 F7), and
    // every call of the tail in the segment must be one of those literal calls, so one literal call beside a second call that
    // passes the door by a variable is red too (review 5918 F5).
    const tailCalls = (seg.match(new RegExp(`\\b${MOVE_TAIL}\\(`, 'g')) ?? []).length;
    const literalCalls = [...seg.matchAll(new RegExp(`\\b${MOVE_TAIL}\\(req, reply, '([a-z-]+)'`, 'g'))];
    for (const m of literalCalls) {
      if (m[1] !== gate[1]) out.push(`${file}: POST ${s.path} gates on ${gate[1]} but hands ${MOVE_TAIL} the door ${m[1]}`);
    }
    if (literalCalls.length !== tailCalls) out.push(`${file}: POST ${s.path} hands ${MOVE_TAIL} a door that is not a literal`);
  });
  return out;
}

const STORE = 'server/src/coord/overlordActsStore.ts';
const WRITE = 'writeActInTx';
const SETTLE = 'settleActInTx';
const DOOR = 'mayActW2';
const NAMED = new RegExp(`\\b(?:${WRITE}|${SETTLE})\\b`);

type Fn = ts.FunctionLikeDeclaration;
const isFn = (n: ts.Node): n is Fn => ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)
  || ts.isMethodDeclaration(n) || ts.isConstructorDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n);
const enclosing = (n: ts.Node): Fn | null => { for (let p = n.parent; p !== undefined; p = p.parent) if (isFn(p)) return p; return null; };
const strip = (e: ts.Expression): ts.Expression => {
  let x = e;
  while (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x)) x = x.expression;
  return x;
};

/** The initializer of a `const` named `name` declared in `fn` itself (not in a function nested inside it), or `null`. */
function localConst(fn: Fn, name: string): ts.Expression | null {
  let found: ts.Expression | null = null;
  const visit = (n: ts.Node): void => {
    if (found !== null) return;
    if (n !== fn && isFn(n)) return;
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name && n.initializer !== undefined
      && ts.isVariableDeclarationList(n.parent) && (n.parent.flags & ts.NodeFlags.Const) !== 0) {
      found = n.initializer;
      return;
    }
    ts.forEachChild(n, visit);
  };
  if (fn.body !== undefined) visit(fn.body);
  return found;
}
const isDoorCall = (e: ts.Expression): boolean => { const x = strip(e); return ts.isCallExpression(x) && ts.isIdentifier(x.expression) && x.expression.text === DOOR; };

/** Whether `e` is an allow this function took from its own call of the W2 door. */
function allowFromDoor(fn: Fn, e: ts.Expression, depth = 0): boolean {
  if (depth > 4) return false;
  const x = strip(e);
  if (ts.isPropertyAccessExpression(x) && x.name.text === 'allow' && ts.isIdentifier(x.expression)) {
    const init = localConst(fn, x.expression.text);
    return init !== null && isDoorCall(init);
  }
  if (ts.isIdentifier(x)) {
    const init = localConst(fn, x.text);
    return init !== null && allowFromDoor(fn, init, depth + 1);
  }
  return false;
}
/** The `allow` the write argument carries: an object literal's `allow`, or a local `const` holding such a literal. */
function allowOf(fn: Fn, arg: ts.Expression, depth = 0): ts.Expression | null {
  if (depth > 4) return null;
  const x = strip(arg);
  if (ts.isObjectLiteralExpression(x)) {
    for (const p of x.properties) {
      if (ts.isPropertyAssignment(p) && p.name.getText() === 'allow') return p.initializer;
      if (ts.isShorthandPropertyAssignment(p) && p.name.text === 'allow') return p.name;
    }
    return null;
  }
  if (ts.isIdentifier(x)) { const init = localConst(fn, x.text); return init === null ? null : allowOf(fn, init, depth + 1); }
  return null;
}

/** Every problem in one file: a write whose allow does not come from the door, a settle call, or a writer named but not called. */
export function writerProblems(file: string, text: string): string[] {
  if (file === STORE || !NAMED.test(text)) return [];
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const problems: string[] = [];
  const at = (n: ts.Node): string => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  const visit = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && (n.text === WRITE || n.text === SETTLE) && !ts.isImportSpecifier(n.parent)) {
      const call = ts.isCallExpression(n.parent) && n.parent.expression === n ? n.parent : null;
      if (call === null) problems.push(`${at(n)}: names ${n.text} without calling it`);
      else if (n.text === SETTLE) problems.push(`${at(n)}: calls ${SETTLE}, which has no caller until the settling lane`);
      else {
        const fn = enclosing(call);
        const arg = call.arguments[2];
        const allow = fn === null || arg === undefined ? null : allowOf(fn, arg);
        if (fn === null || allow === null || !allowFromDoor(fn, allow)) {
          problems.push(`${at(n)}: calls ${WRITE} with an allow its function did not take from its own call of ${DOOR}`);
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return problems;
}

const SERVER_SRC = ALL.filter((f) => rel(f).startsWith('server/src/'));

describe('every act write passes the allow its own function took from the decider\'s W2 door (F5)', () => {
  it('no file of server/src writes an act with an allow from anywhere else, or settles one, or passes a writer on', () => {
    expect(SERVER_SRC.map(rel)).toContain(STORE);
    expect(SERVER_SRC.length).toBeGreaterThan(200);
    expect(SERVER_SRC.flatMap((f) => writerProblems(rel(f), readFileSync(f, 'utf8')))).toEqual([]);
  });
  it('every production caller sits behind overlord-route-v1: the request doors file alone, every one of its rows under the unshipped word', () => {
    const callers = SERVER_SRC.filter((f) => rel(f) !== STORE && NAMED.test(readFileSync(f, 'utf8'))).map(rel);
    expect(callers).toEqual(['server/src/coord/overlordRequestRoutes.ts']);
    expect(callerGateProblems(callers, Object.values(OVERLORD_DOORS), SERVER_CAPS)).toEqual([]);
  });
  it.each([
    ['a caller in a file with no Overlord door', ['server/src/coord/planted.ts'], SERVER_CAPS, /registers no Overlord door/],
    ['the word shipped', ['server/src/coord/overlordRequestRoutes.ts'], [...SERVER_CAPS, FIRST_CALLER_WORD], /ships while/],
  ] as const)('CONTROL (mutant): %s is red', (_name, callers, caps, re) => {
    expect(callerGateProblems(callers, Object.values(OVERLORD_DOORS), caps).join('\n')).toMatch(re);
  });
  it('CONTROL (mutant): a request door row moved to another word is red', () => {
    const rows = Object.values(OVERLORD_DOORS).map((r) => (r.group === 'overlord' && r.path === '/api/overlord/requests/:id/drop' ? { ...r, word: 'overlord-v1' } : r));
    expect(callerGateProblems(['server/src/coord/overlordRequestRoutes.ts'], rows, SERVER_CAPS).join('\n')).toMatch(/carries overlord-v1/);
  });

  // Ask 1205, condition 2: every caller is a door whose handler refuses capability-missing until overlord-route-v1 before it
  // can reach the writer. Read registration by registration from the caller file's own text.
  const REQUEST_ROUTES = 'server/src/coord/overlordRequestRoutes.ts';
  const requestSrc = (): string => readFileSync(SERVER_SRC.find((f) => rel(f) === REQUEST_ROUTES)!, 'utf8');
  it('each caller file\'s every registration calls the gate with its own overlord-route-v1 row before it can reach the act writer', () => {
    const src = requestSrc();
    expect((src.match(/app\.post\('/g) ?? []).length, 'CONTROL: the four request doors are read').toBe(4);
    expect(doorGateProblems(REQUEST_ROUTES, src, OVERLORD_DOORS)).toEqual([]);
  });
  it.each([
    ['one door\'s gate call dropped', (s: string) => s.replace(/const g = await deps\.gate\(req, reply, 'drop-request'[^;]*;/, "const g = { kind: 'pass' } as never;"), /POST \/api\/overlord\/requests\/:id\/drop calls no gate/],
    ['one door gated on another door\'s row', (s: string) => s.replace("deps.gate(req, reply, 'escalate-request'", "deps.gate(req, reply, 'research'"), /names gate row research, whose door is/],
    ['the open door writing before its gate', (s: string) => s.replace("app.post('/api/overlord/requests', {", "app.post('/api/overlord/requests', { pre: writeActInTx(db, j, w, at),"), /reaches the act writer before its gate/],
    ['a writer call outside every registration', (s: string) => s.replace('export function registerOverlordRequestRoutes', 'writeActInTx(db, j, w, at);\nexport function registerOverlordRequestRoutes'), /outside every registration/],
    ['the drop door handing the tail another door', (s: string) => s.replace("moveAfterGate(req, reply, 'drop-request', g)", "moveAfterGate(req, reply, 'escalate-request', g)"), /gates on drop-request but hands moveAfterGate the door escalate-request/],
    ['the close door handing the tail a door by a variable', (s: string) => s.replace("moveAfterGate(req, reply, 'close-request', g)", 'moveAfterGate(req, reply, door, g)'), /requests\/:id\/close hands moveAfterGate a door that is not a literal/],
    ['the close door\'s literal call beside a second call by a variable (review 5918 F5)', (s: string) => s.replace("moveAfterGate(req, reply, 'close-request', g)", "moveAfterGate(req, reply, 'close-request', g) ?? moveAfterGate(req, reply, door, g)"), /requests\/:id\/close hands moveAfterGate a door that is not a literal/],
  ] as const)('CONTROL (mutant): %s is red', (_name, mutate, re) => {
    const src = requestSrc();
    const mutated = mutate(src);
    expect(mutated, 'CONTROL: the mutant changed the text').not.toBe(src);
    expect(doorGateProblems(REQUEST_ROUTES, mutated, OVERLORD_DOORS).join('\n')).toMatch(re);
  });
  it('CONTROL (mutant): a request door row under a shipped word is red at its registration', () => {
    const table = { ...OVERLORD_DOORS, 'close-request': { ...OVERLORD_DOORS['close-request']!, word: 'overlord-v1' } as DoorRow };
    expect(doorGateProblems(REQUEST_ROUTES, requestSrc(), table).join('\n')).toMatch(/requests\/:id\/close gates on overlord-v1/);
  });
  it('the store itself defines both writers', () => {
    const src = readFileSync(SERVER_SRC.find((f) => rel(f) === STORE)!, 'utf8');
    for (const w of [WRITE, SETTLE]) expect(src).toMatch(new RegExp(`export function ${w}\\(`));
  });

  const F = 'server/src/coord/planted.ts';
  const IMPORTS = "import { writeActInTx, settleActInTx } from './overlordActsStore.js';\nimport { mayActW2 } from './overlordMayActW2.js';\n";
  const ok = (body: string): string => `${IMPORTS}function door(db: D, j: J, g: G, at: number) {\n${body}\n}`;
  it.each([
    ['the answer\'s allow in the write literal', ok("  const answer = mayActW2('relay', null, t, g, at);\n  if (answer.kind !== 'allowed') return;\n  return writeActInTx(db, j, { allow: answer.allow, kind: 'relay' }, at);")],
    ['a local const holding the answer\'s allow, passed by shorthand', ok("  const answer = mayActW2('relay', null, t, g, at);\n  const allow = answer.allow;\n  return writeActInTx(db, j, { allow, kind: 'relay' }, at);")],
    ['a local write object whose allow is the answer\'s', ok("  const a = mayActW2('relay', null, t, g, at);\n  const w = { allow: a.allow, kind: 'relay' };\n  return writeActInTx(db, j, w, at);")],
    ['the door\'s answer behind a non-null assertion', ok("  const a = mayActW2('relay', null, t, g, at)!;\n  return writeActInTx(db, j, { allow: (a.allow), kind: 'relay' }, at);")],
  ])('CONTROL: %s passes', (_name, src) => {
    expect(writerProblems(F, src)).toEqual([]);
  });
  it.each([
    ['a literal allow', ok("  return writeActInTx(db, j, { allow: { act: 'relay' }, kind: 'relay' }, at);"), /did not take from its own call/],
    ['an allow from a parameter', `${IMPORTS}function door(db: D, j: J, allow: A, at: number) {\n  return writeActInTx(db, j, { allow, kind: 'relay' }, at);\n}`, /did not take from its own call/],
    ['an allow from a parameter\'s answer', `${IMPORTS}function door(db: D, j: J, answer: R, at: number) {\n  return writeActInTx(db, j, { allow: answer.allow }, at);\n}`, /did not take from its own call/],
    ['an allow from a module variable', `${IMPORTS}const ANSWER = mayActW2('relay', null, t, g, 1);\nfunction door(db: D, j: J, at: number) {\n  return writeActInTx(db, j, { allow: ANSWER.allow }, at);\n}`, /did not take from its own call/],
    ['an allow from the decider called past its door', ok("  const a = overlordMayAct('relay', null, t, [], f, at);\n  return writeActInTx(db, j, { allow: a.allow }, at);"), /did not take from its own call/],
    ['an allow from the door called in a nested function', ok("  const inner = () => { const a = mayActW2('relay', null, t, g, at); return a; };\n  const a = inner();\n  return writeActInTx(db, j, { allow: a.allow }, at);"), /did not take from its own call/],
    ['a destructured allow', ok("  const { allow } = mayActW2('relay', null, t, g, at) as never;\n  return writeActInTx(db, j, { allow }, at);"), /did not take from its own call/],
    ['a write object from a parameter', `${IMPORTS}function door(db: D, j: J, w: W, at: number) {\n  return writeActInTx(db, j, w, at);\n}`, /did not take from its own call/],
    ['a write with no allow', ok("  return writeActInTx(db, j, { kind: 'relay' }, at);"), /did not take from its own call/],
    ['a write call at module scope', `${IMPORTS}writeActInTx(db, j, { allow: mayActW2('relay', null, t, g, 1).allow }, 1);`, /did not take from its own call/],
    ['a settle call', ok("  return settleActInTx(db, j, 1, 'done', 'door', at);"), /calls settleActInTx/],
    ['a writer passed on', ok('  const go = { write: writeActInTx };\n  return go;'), /names writeActInTx without calling it/],
  ] as const)('CONTROL: %s is red', (_name, src, red) => {
    const p = writerProblems(F, src);
    expect(p.some((x) => red.test(x)), p.join('\n')).toBe(true);
  });
  it('CONTROL: an unrelated name and the store itself are not read', () => {
    expect(writerProblems(F, 'function f() { writeActInTxLater(db); }')).toEqual([]);
    expect(writerProblems(STORE, ok("  return writeActInTx(db, j, { allow: { act: 'relay' } }, at);"))).toEqual([]);
  });
});

// THE WRITER KEEPS NO RECORD OF ITS OWN (the coordinator's call 2084). Whether an allow is fresh, spent or forged is the decider's
// one read, `mayActAllowState`: the store builds no collection (where a record of spent allows would live), names neither of the
// refusing words itself, and its `allowRead` takes the state from a call of the decider's read.
const READ = 'mayActAllowState';
export function allowRecordProblems(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const problems: string[] = [];
  const at = (n: ts.Node): string => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  let readFn: ts.FunctionDeclaration | null = null;
  const visit = (n: ts.Node): void => {
    if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && /^(?:Weak)?(?:Set|Map)$/.test(n.expression.text)) {
      problems.push(`${at(n)}: builds a ${n.expression.text}, a record the decider's read makes needless`);
    }
    if (ts.isStringLiteral(n) && (n.text === 'spent' || n.text === 'forged')) problems.push(`${at(n)}: names '${n.text}' itself`);
    if (ts.isFunctionDeclaration(n) && n.name?.text === 'allowRead') readFn = n;
    ts.forEachChild(n, visit);
  };
  visit(sf);
  let callsRead = false;
  const seek = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === READ) callsRead = true;
    ts.forEachChild(n, seek);
  };
  if (readFn !== null) seek(readFn);
  if (!callsRead) problems.push(`${file}: allowRead does not take the state from a call of ${READ}`);
  return problems;
}

describe('the act writer reads the allow\'s state from the decider alone (call 2084)', () => {
  it('the store keeps no record of allows and its allowRead calls the decider\'s read', () => {
    expect(allowRecordProblems(STORE, readFileSync(SERVER_SRC.find((f) => rel(f) === STORE)!, 'utf8'))).toEqual([]);
  });
  const READER = "function allowRead(a: MayActAllow): ActAllowRead {\n  const state = mayActAllowState(a);\n  if (state !== 'fresh') return { kind: state };\n  return { kind: 'fresh' };\n}\n";
  it('CONTROL: the decider\'s read alone passes', () => {
    expect(allowRecordProblems(STORE, READER)).toEqual([]);
  });
  it.each([
    ['the interim this piece carried until the merge', "const spentHere = new WeakSet<object>();\nfunction allowStateInterim(v: unknown) {\n  if (isMayActAllow(v)) return 'fresh';\n  return typeof v === 'object' && v !== null && spentHere.has(v) ? 'spent' : 'forged';\n}\nfunction allowRead(a: MayActAllow) {\n  const state = allowStateInterim(a);\n  return { kind: state };\n}\n", /builds a WeakSet/],
    ['a record of spent allows kept as a map beside the decider\'s read', `const spent = new Map<object, number>();\n${READER}`, /builds a Map/],
    ['a state made from the boolean check', "function allowRead(a: MayActAllow) {\n  const state = isMayActAllow(a) ? 'fresh' : 'forged';\n  return { kind: state };\n}\n", /does not take the state from a call of mayActAllowState/],
    ['the decider\'s read beside a spent word of its own', `${READER}const late = (a: object) => (used(a) ? 'spent' : mayActAllowState(a));\n`, /names 'spent' itself/],
    ['no allowRead at all', 'const x = 1;\n', /does not take the state/],
  ] as const)('CONTROL: %s is red', (_name, src, red) => {
    const p = allowRecordProblems(STORE, src);
    expect(p.some((x) => red.test(x)), p.join('\n')).toBe(true);
  });
});
