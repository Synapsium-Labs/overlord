// Kit wave 23, Task 2 (plan docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Points 1, 2 and 5): the gateway's twg arm's
// L1 policy. The parser turns a session's argv into one named operation and typed inputs, or into the one refusal word that
// says why; the grant decides by role (deny by default); the one builder makes every argv the binary sees from the manifest
// and the validated inputs alone; the help text and the environment are built from the manifest and two absolute paths.
import { describe, expect, it } from 'vitest';
import {
  TWG_ENV_NAMES, TWG_EXCLUDED_HEADS, TWG_FILE_OPTIONS, TWG_INPUT_TYPES, TWG_OPS, TWG_OP_NAMES, TWG_READ_ROLES, TWG_SERVER_ACTS,
  TWG_SERVER_ARGS, type TwgInputType, type TwgOp, type TwgOpName, type TwgServerAct,
} from '../../shared/twgManifest.js';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import { twgArgvOf, twgCallOf, twgEnvOf, twgExecOf, twgGrantOf, twgHelpOf, twgInputsFit, twgRunDigestOf, type TwgCall } from '../src/kit/twgPolicy.js';

describe('twgInputsFit: the parse\'s own checks over typed inputs a mask may have changed (D-9989)', () => {
  it('holds for a parse\'s own inputs, and for a masked text', () => {
    expect(twgInputsFit('jira.workitem.comment.add', { key: 'ZZQ-1', body: 'words' })).toBe(true);
    expect(twgInputsFit('jira.workitem.comment.add', { key: 'ZZQ-1', body: '[MASKED]' })).toBe(true);
    expect(twgInputsFit('jira.project.list', {})).toBe(true);
  });
  it('fails for a value off its type, a missing required input, an undeclared one, a value that is no text and a file reference', () => {
    for (const bad of [{ key: '[MASKED]', body: 'w' }, { key: 'ZZQ-1' }, { key: 'ZZQ-1', body: 'w', other: 'w' }, { key: 'ZZQ-1', body: 7 }, { key: 'ZZQ-1', body: '@file' }]) {
      expect(twgInputsFit('jira.workitem.comment.add', bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

const op = (name: TwgOpName): TwgOp => TWG_OPS[name] as TwgOp;
const refusedWith = (argv: unknown, word: string): void => {
  const c = twgCallOf(argv);
  expect(c.kind, JSON.stringify(c)).toBe('refused');
  if (c.kind === 'refused') expect(c.word).toBe(word);
};
const okCall = (argv: string[]): Extract<TwgCall, { kind: 'op' }> => {
  const c = twgCallOf(argv);
  expect(c.kind, JSON.stringify(c)).toBe('op');
  return c as Extract<TwgCall, { kind: 'op' }>;
};
const FIXTURE: Record<TwgInputType, string> = {
  'issue-key': 'ABC-12', 'project-key': 'ABC', 'page-id': '12345', 'space-id': '12345', 'space-key': 'ENG', limit: '5',
  cursor: 'abc123', query: 'project = ABC', text: 'hello', name: 'Done', 'field-list': 'summary,status',
};
/** A raw argv for an operation with every input given, positionals first then options with the `=` spelling. */
function fullArgv(name: TwgOpName): { argv: string[]; inputs: Record<string, string> } {
  const o = op(name);
  const inputs: Record<string, string> = {};
  const argv = [...o.path];
  for (const i of o.inputs.filter((x) => x.flag === null)) { inputs[i.name] = FIXTURE[i.type]; argv.push(FIXTURE[i.type]); }
  for (const i of o.inputs.filter((x) => x.flag !== null)) { inputs[i.name] = FIXTURE[i.type]; argv.push(`${i.flag}=${FIXTURE[i.type]}`); }
  return { argv, inputs };
}

describe('twgCallOf: argv shape', () => {
  it('refuses a value that is not an array of strings, too many words, a long word, a long total', () => {
    refusedWith('jira', 'twg-input-refused');
    refusedWith(null, 'twg-input-refused');
    refusedWith(['jira', 5], 'twg-input-refused');
    refusedWith(Array(65).fill('a'), 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'search', '--jql=' + 'a'.repeat(32 * 1024 + 64)], 'twg-input-refused');
    refusedWith(['x', 'a'.repeat(30000), 'a'.repeat(30000), 'a'.repeat(30000)], 'twg-input-refused');
  });
  it('accepts a word at the limit (the shape check does not catch a good call)', () => {
    okCall(['jira', 'workitem', 'get', 'ABC-12']);
  });
  it('drops the caller output forms wherever they stand, as whole words', () => {
    for (const form of [['-o', 'json'], ['--output', 'json'], ['-o=json'], ['--output=json']]) {
      expect(okCall(['jira', 'workitem', 'get', ...form, 'ABC-12']).inputs).toEqual({ key: 'ABC-12' });
      expect(okCall([...form, 'jira', 'workitem', 'get', 'ABC-12']).op).toBe('jira.workitem.get');
      expect(okCall(['jira', 'workitem', 'get', 'ABC-12', ...form]).op).toBe('jira.workitem.get');
    }
  });
  it('refuses any other output form', () => {
    for (const a of [['-o', 'yaml'], ['--output', 'text'], ['-o=yaml'], ['--output=yaml'], ['-o'], ['--output'], ['-ojson']]) {
      refusedWith(['jira', 'workitem', 'get', 'ABC-12', ...a], 'twg-input-refused');
    }
  });
});

describe('twgCallOf: help', () => {
  it('answers the top help for an empty argv, --help, -h and help', () => {
    for (const a of [[], ['--help'], ['-h'], ['help'], ['-o', 'json']]) expect(twgCallOf(a)).toEqual({ kind: 'help', op: null });
  });
  it('answers an operation help for its path and one help flag', () => {
    expect(twgCallOf(['jira', 'workitem', 'get', '--help'])).toEqual({ kind: 'help', op: 'jira.workitem.get' });
    expect(twgCallOf(['jira', 'workitem', 'comment', 'list', '-h'])).toEqual({ kind: 'help', op: 'jira.workitem.comments' });
    expect(twgCallOf(['jira', 'workitem', 'transition', '--help'])).toEqual({ kind: 'help', op: 'jira.workitem.transition' });
  });
  it('refuses every other use of help', () => {
    refusedWith(['help', 'describe'], 'twg-op-refused');
    refusedWith(['help-map'], 'twg-op-refused');
    refusedWith(['--help', 'jira'], 'twg-op-refused');
    refusedWith(['jira', 'workitem', 'get', '--help', '--help'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--help'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', '-h', 'ABC-12'], 'twg-input-refused');
  });
});

describe('twgCallOf: the operation', () => {
  it('parses every operation with all inputs, by name, values unchanged', () => {
    for (const n of TWG_OP_NAMES) {
      const { argv, inputs } = fullArgv(n);
      expect(twgCallOf(argv)).toEqual({ kind: 'op', op: n, inputs });
    }
  });
  it('takes the longest path: transition list is the read, transition is the write', () => {
    expect(okCall(['jira', 'workitem', 'transition', 'list', 'ABC-12'])).toEqual({ kind: 'op', op: 'jira.workitem.transitions', inputs: { key: 'ABC-12' } });
    expect(okCall(['jira', 'workitem', 'transition', 'ABC-12', '--to', 'Done'])).toEqual({ kind: 'op', op: 'jira.workitem.transition', inputs: { key: 'ABC-12', to: 'Done' } });
  });
  it('refuses an unknown leaf, an alias, another service and a first word with a dash', () => {
    refusedWith(['jira', 'workitem', 'frobnicate', 'ABC-12'], 'twg-op-refused');
    refusedWith(['jira', 'issue', 'get', 'ABC-12'], 'twg-op-refused');
    refusedWith(['bitbucket', 'repo', 'list'], 'twg-op-refused');
    refusedWith(['jira', 'workitem'], 'twg-op-refused');
    refusedWith(['-x', 'jira', 'workitem', 'get', 'ABC-12'], 'twg-op-refused');
    refusedWith(['--profile=x', 'jira', 'workitem', 'get', 'ABC-12'], 'twg-op-refused');
  });
  it('refuses every excluded head', () => {
    for (const h of TWG_EXCLUDED_HEADS) refusedWith([h, 'x'], 'twg-op-refused');
    for (const h of TWG_EXCLUDED_HEADS) if (h !== 'help') refusedWith([h], 'twg-op-refused');
  });
  it('refuses a merge, a pipeline run and a delete, under their own head and under one that is allowed', () => {
    refusedWith(['bitbucket', 'pull-requests', 'merge', '1'], 'twg-op-refused');
    refusedWith(['bitbucket', 'pipeline', 'run'], 'twg-op-refused');
    refusedWith(['jira', 'pull-requests', 'merge', '1'], 'twg-op-refused');
    refusedWith(['jira', 'pipeline', 'run'], 'twg-op-refused');
    refusedWith(['jira', 'workitem', 'delete', 'ABC-12'], 'twg-op-refused');
  });
});

describe('twgCallOf: the rest of the words', () => {
  it('takes an option in both spellings and keeps an = inside the value', () => {
    expect(okCall(['jira', 'workitem', 'search', '--jql=a=b']).inputs).toEqual({ jql: 'a=b' });
    expect(okCall(['jira', 'workitem', 'search', '--jql', 'a=b', '--limit', '7']).inputs).toEqual({ jql: 'a=b', limit: '7' });
    expect(okCall(['jira', 'workitem', 'search', '--jql=-x']).inputs).toEqual({ jql: '-x' });
  });
  it('refuses a positional that begins with a dash', () => {
    refusedWith(['jira', 'workitem', 'get', '-ABC-12'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', '--ABC-12'], 'twg-input-refused');
  });
  it('refuses a doubled option, in any spelling mix', () => {
    refusedWith(['jira', 'project', 'list', '--limit=1', '--limit=2'], 'twg-input-refused');
    refusedWith(['jira', 'project', 'list', '--limit', '1', '--limit=2'], 'twg-input-refused');
  });
  it('refuses another operation\'s option, a global option, a site option and a short option', () => {
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--jql=x'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--profile=x'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--site', 'x'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '-v'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--=x'], 'twg-input-refused');
  });
  it('refuses a missing value, and a two-word value that begins with a dash', () => {
    refusedWith(['jira', 'project', 'list', '--limit'], 'twg-input-refused');
    refusedWith(['jira', 'project', 'list', '--limit', '--cursor=a'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'search', '--jql', '-x'], 'twg-input-refused');
  });
  it('refuses a file option in each spelling', () => {
    for (const f of TWG_FILE_OPTIONS) {
      refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', `${f}=x`], 'twg-file-refused');
      refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', f, 'x'], 'twg-file-refused');
      refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', f], 'twg-file-refused');
    }
  });
  it('refuses - as a positional word, as an option value and past the last positional', () => {
    refusedWith(['jira', 'workitem', 'get', '-'], 'twg-file-refused');
    refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', '--body', '-'], 'twg-file-refused');
    refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', '--body=-'], 'twg-file-refused');
  });
  it('refuses a value that reads as a path or as a file reference', () => {
    for (const v of ['@x', '@/etc/passwd', '/etc/passwd', '~', '~/x', './x', '../x']) {
      refusedWith(['jira', 'workitem', 'get', v], 'twg-file-refused');
      refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', `--body=${v}`], 'twg-file-refused');
      refusedWith(['jira', 'workitem', 'search', '--jql', v], 'twg-file-refused');
    }
  });
  it('refuses a word past the last positional', () => {
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', 'ABC-13'], 'twg-file-refused');
    refusedWith(['jira', 'project', 'list', 'extra'], 'twg-file-refused');
    refusedWith(['jira', 'workitem', 'search', '--jql=x', 'extra'], 'twg-file-refused');
  });
  it('refuses a required input that is missing', () => {
    refusedWith(['jira', 'workitem', 'get'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'search'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'transition', 'ABC-12'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'transition', 'list'], 'twg-input-refused');
  });
  it('refuses a value outside its grammar', () => {
    refusedWith(['jira', 'workitem', 'get', 'abc-12'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-012'], 'twg-input-refused');
    refusedWith(['confluence', 'page', 'get', '0'], 'twg-input-refused');
    refusedWith(['jira', 'project', 'list', '--limit=0'], 'twg-input-refused');
    refusedWith(['jira', 'project', 'list', '--limit=101'], 'twg-input-refused');
    refusedWith(['jira', 'project', 'list', '--limit=07'], 'twg-input-refused');
    refusedWith(['jira', 'project', 'list', '--limit=1.5'], 'twg-input-refused');
    refusedWith(['jira', 'project', 'list', '--limit='], 'twg-input-refused');
    expect(okCall(['jira', 'project', 'list', '--limit=100']).inputs).toEqual({ limit: '100' });
    expect(okCall(['jira', 'project', 'list', '--limit=1']).inputs).toEqual({ limit: '1' });
  });
  it('checks a list: items, empty item, count', () => {
    expect(okCall(['jira', 'workitem', 'get', 'ABC-12', '--fields=a,b.c']).inputs.fields).toBe('a,b.c');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--fields=a,,b'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--fields=a,'], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--fields=a b'], 'twg-input-refused');
    expect(okCall(['jira', 'workitem', 'get', 'ABC-12', '--fields=' + Array(50).fill('f').join(',')]).op).toBe('jira.workitem.get');
    refusedWith(['jira', 'workitem', 'get', 'ABC-12', '--fields=' + Array(51).fill('f').join(',')], 'twg-input-refused');
  });
  it('measures text in bytes, not characters', () => {
    const two = 'é'; // two bytes
    expect(okCall(['jira', 'workitem', 'search', '--jql=' + two.repeat(1000)]).op).toBe('jira.workitem.search');
    refusedWith(['jira', 'workitem', 'search', '--jql=' + two.repeat(1000) + 'a'], 'twg-input-refused');
    expect(okCall(['jira', 'workitem', 'comment', 'add', 'ABC-12', '--body=' + two.repeat(16 * 1024)]).op).toBe('jira.workitem.comment.add');
    refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', '--body=' + two.repeat(16 * 1024) + 'a'], 'twg-input-refused');
  });
  it('refuses a control byte, a NUL and DEL; a newline only where the type allows', () => {
    for (const c of ['\u0000', '\u0001', '\t', '\r', '\u001f', '\u007f']) {
      refusedWith(['jira', 'workitem', 'search', `--jql=a${c}b`], 'twg-input-refused');
      refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', `--body=a${c}b`], 'twg-input-refused');
    }
    refusedWith(['jira', 'workitem', 'search', '--jql=a\nb'], 'twg-input-refused');
    expect(okCall(['jira', 'workitem', 'comment', 'add', 'ABC-12', '--body=a\nb']).inputs.body).toBe('a\nb');
  });
  it('refuses an empty text, query or name', () => {
    refusedWith(['jira', 'workitem', 'search', '--jql='], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'comment', 'add', 'ABC-12', '--body='], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'transition', 'ABC-12', '--to='], 'twg-input-refused');
    refusedWith(['jira', 'workitem', 'create', '--project=ABC', '--type=Task', '--summary='], 'twg-input-refused');
  });
});

describe('twgGrantOf', () => {
  const writes = TWG_OP_NAMES.filter((n) => op(n).write);
  const reads = TWG_OP_NAMES.filter((n) => !op(n).write);
  it('refuses the roles a write does not list, deny by default', () => {
    for (const n of writes) {
      for (const role of ['reviewer', 'overlord', 'auditor', 'replay', 'coordinator', 'researcher'] as const) {
        expect(twgGrantOf(n, { kind: 'fleet', role }), `${n} ${role}`).toBe('twg-role-refused');
      }
    }
  });
  it('grants a write to the roles it lists', () => {
    for (const n of writes) for (const r of op(n).roles) expect(twgGrantOf(n, { kind: 'fleet', role: r })).toBeNull();
    expect(twgGrantOf('jira.workitem.comment.add', { kind: 'fleet', role: 'worker' })).toBeNull();
    expect(twgGrantOf('jira.workitem.create', { kind: 'fleet', role: 'worker' })).toBe('twg-role-refused');
  });
  it('refuses a hand launch every write and grants it every read', () => {
    for (const n of writes) expect(twgGrantOf(n, { kind: 'hand' })).toBe('hand-write-refused');
    for (const n of reads) expect(twgGrantOf(n, { kind: 'hand' })).toBeNull();
  });
  it('refuses a coordinator and a researcher every read, and grants every listed role', () => {
    for (const n of reads) {
      for (const role of ['coordinator', 'researcher'] as const) expect(twgGrantOf(n, { kind: 'fleet', role })).toBe('twg-role-refused');
      for (const role of TWG_READ_ROLES) expect(twgGrantOf(n, { kind: 'fleet', role })).toBeNull();
    }
    // every fleet role is decided: granted exactly when listed
    for (const n of reads) for (const role of FLEET_ROLE_NAMES) {
      expect(twgGrantOf(n, { kind: 'fleet', role }) === null).toBe((op(n).roles as readonly string[]).includes(role));
    }
  });
});

describe('twgArgvOf', () => {
  it('builds path, positionals, then options as one word each, then the server words', () => {
    expect(twgArgvOf({ kind: 'op', op: 'jira.workitem.get', inputs: { fields: 'a,b', key: 'ABC-12' } })).toEqual(
      ['jira', 'workitem', 'get', 'ABC-12', '--fields=a,b', ...TWG_SERVER_ARGS]);
    expect(twgArgvOf({ kind: 'op', op: 'jira.workitem.search', inputs: { cursor: 'abc', jql: 'a=b' } })).toEqual(
      ['jira', 'workitem', 'search', '--jql=a=b', '--cursor=abc', ...TWG_SERVER_ARGS]);
    expect(twgArgvOf({ kind: 'op', op: 'jira.project.list', inputs: {} })).toEqual(['jira', 'project', 'list', ...TWG_SERVER_ARGS]);
  });
  it('builds each act as exactly its fixed form', () => {
    for (const a of Object.keys(TWG_SERVER_ACTS) as TwgServerAct[]) expect(twgArgvOf({ kind: 'act', act: a })).toEqual([...TWG_SERVER_ACTS[a]]);
  });
  it('round-trips every operation through the parser', () => {
    for (const n of TWG_OP_NAMES) {
      const { argv, inputs } = fullArgv(n);
      const out = twgArgvOf({ kind: 'op', op: n, inputs });
      expect(out.slice(0, op(n).path.length)).toEqual([...op(n).path]);
      expect(out.slice(-TWG_SERVER_ARGS.length)).toEqual([...TWG_SERVER_ARGS]);
      const back = twgCallOf(out.slice(0, -TWG_SERVER_ARGS.length));
      expect(back).toEqual({ kind: 'op', op: n, inputs });
      expect(argv.length).toBe(out.length - TWG_SERVER_ARGS.length);
    }
  });
  it('never emits a head outside the paths and the acts, nor a word not from the manifest or a validated value', () => {
    const heads = [...Object.values(TWG_OPS).map((o) => o.path.join(' ')), ...Object.values(TWG_SERVER_ACTS).map((a) => a.join(' '))];
    for (const a of Object.keys(TWG_SERVER_ACTS) as TwgServerAct[]) {
      expect(heads).toContain(twgArgvOf({ kind: 'act', act: a }).join(' '));
    }
    for (const n of TWG_OP_NAMES) {
      const { argv, inputs } = fullArgv(n);
      // the caller dresses the call with output forms and a doubled -o json: none survives except the server's own pair
      const raw = [...argv, '-o', 'json', '--output=json'];
      const c = twgCallOf(raw);
      expect(c.kind).toBe('op');
      if (c.kind !== 'op') continue;
      const out = twgArgvOf(c);
      expect(heads.some((h) => out.join(' ').startsWith(h + ' '))).toBe(true);
      const allowed = new Set<string>([
        ...op(n).path, ...TWG_SERVER_ARGS,
        ...op(n).inputs.map((i) => (i.flag === null ? inputs[i.name]! : `${i.flag}=${inputs[i.name]}`)),
      ]);
      for (const w of out) expect(allowed.has(w), `${n}: ${w}`).toBe(true);
      expect(out.filter((w) => w === '-o').length).toBe(1);
      expect(out.filter((w) => w.startsWith('--output=')).length).toBe(0);
    }
  });
  it('has fixtures for every input type', () => {
    for (const t of Object.keys(TWG_INPUT_TYPES)) expect(FIXTURE[t as TwgInputType]).toBeTypeOf('string');
  });
});

describe('twgHelpOf', () => {
  it('lists every operation by its path, flags in brackets unless required', () => {
    const h = twgHelpOf(null);
    expect(h.split('\n')[0]).toMatch(/operations ccrc allows/);
    for (const n of TWG_OP_NAMES) expect(h).toContain(`twg ${op(n).path.join(' ')}`);
    expect(h).toContain('twg jira workitem get <key> [--fields <field-list>]');
    expect(h).toContain('twg jira workitem search --jql <query> [--limit <limit>] [--cursor <cursor>]');
    expect(h).toContain('twg jira workitem transition <key> --to <name>');
  });
  it('describes one operation with a line per input', () => {
    const h = twgHelpOf('jira.workitem.get');
    expect(h).toContain('twg jira workitem get <key> [--fields <field-list>]');
    expect(h).toContain('issue-key');
    expect(h).toContain('field-list');
    expect(h).not.toContain('twg jira workitem search');
  });
  it('never mentions signing in, a server, a path or a command outside the manifest', () => {
    for (const h of [twgHelpOf(null), ...TWG_OP_NAMES.map((n) => twgHelpOf(n))]) {
      expect(h).not.toMatch(/sign|log ?in|log ?out|server|path|doctor|auth|upgrade|bitbucket|--help|\/|~/i);
    }
  });
});

describe('twgExecOf', () => {
  const ENV = twgEnvOf('/srv/fixture/slot', '/srv/fixture/slot/tmp/call-1');
  it('runs the binary through env -i -C, with exactly the seven names and then the argv', () => {
    const x = twgExecOf('/srv/fixture/slot/bin/1.5.0/twg', ENV, '/srv/fixture/slot/tmp/call-1', ['jira', 'project', 'list']);
    expect(x.file).toBe('/usr/bin/env');
    expect(x.argv.slice(0, 3)).toEqual(['-i', '-C', '/srv/fixture/slot/tmp/call-1']);
    const names = x.argv.slice(3, 10);
    expect(names.map((w) => w.slice(0, w.indexOf('='))).sort()).toEqual([...TWG_ENV_NAMES].sort());
    expect(x.argv.slice(10)).toEqual(['/srv/fixture/slot/bin/1.5.0/twg', 'jira', 'project', 'list']);
  });
  it('throws on a relative binary or call directory, and on a NUL in a value', () => {
    expect(() => twgExecOf('twg', ENV, '/srv/fixture/slot/tmp/call-1', [])).toThrow();
    expect(() => twgExecOf('/srv/fixture/twg', ENV, 'tmp/call-1', [])).toThrow();
    expect(() => twgExecOf('/srv/fixture/twg', { ...ENV, LANG: 'C\u0000' }, '/srv/fixture/slot/tmp/call-1', [])).toThrow();
  });
});

describe('twgRunDigestOf (PR B, slice 1)', () => {
  it('covers one call of every operation with every input it declares, each a call the parser takes, and every server act', () => {
    const seen: string[][] = [];
    twgRunDigestOf((binary, env, dir, argv) => {
      seen.push([...argv]);
      expect(env, 'the environment a run gets, value for value').toEqual(twgEnvOf(env.HOME.replace(/\/home$/, ''), dir));
      return twgExecOf(binary, env, dir, argv);
    });
    const acts = Object.values(TWG_SERVER_ACTS).map((a) => a.join(' '));
    expect(seen).toHaveLength(TWG_OP_NAMES.length + acts.length);
    TWG_OP_NAMES.forEach((name, i) => {
      const argv = seen[i]!;
      expect(argv.slice(-TWG_SERVER_ARGS.length), name).toEqual([...TWG_SERVER_ARGS]);
      const c = okCall(argv.slice(0, -TWG_SERVER_ARGS.length));
      expect(c.op).toBe(name);
      expect(Object.keys(c.inputs).sort(), name).toEqual(op(name).inputs.map((x) => x.name).sort());
    });
    for (const a of acts) expect(seen.some((argv) => argv.join(' ').startsWith(a)), a).toBe(true);
  });
  it('is the same at every call, and moves when a builder changes one value or drops one environment name', () => {
    expect(twgRunDigestOf()).toBe(twgRunDigestOf());
    expect(twgRunDigestOf((b, env, dir, argv) => twgExecOf(b, { ...env, LANG: 'C' }, dir, argv)), 'one value').not.toBe(twgRunDigestOf());
    for (const name of TWG_ENV_NAMES) {
      const dropping: typeof twgExecOf = (b, env, dir, argv) => {
        const x = twgExecOf(b, env, dir, argv);
        const kept = x.argv.filter((w) => !w.startsWith(`${name}=`));
        expect(kept, name).toHaveLength(x.argv.length - 1);
        return { ...x, argv: kept };
      };
      expect(twgRunDigestOf(dropping), `without ${name}`).not.toBe(twgRunDigestOf());
    }
  });
});

describe('twgEnvOf', () => {
  it('is exactly the seven names (ruling A1), no TERM and no XDG_', () => {
    const e = twgEnvOf('/srv/slot', '/srv/slot/call');
    expect(Object.keys(e).sort()).toEqual([...TWG_ENV_NAMES].sort());
    expect(Object.keys(e)).toHaveLength(7);
    for (const k of Object.keys(e)) { expect(k).not.toBe('TERM'); expect(k.startsWith('XDG_')).toBe(false); }
    expect(e).toEqual({
      PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/srv/slot/home', TMPDIR: '/srv/slot/call', DO_NOT_TRACK: '1',
      TWG_CONFIG_DIR: '/srv/slot/config', TWG_CACHE_DIR: '/srv/slot/cache',
    });
  });
  it('throws on a relative path, a trailing slash, a .. segment or a NUL', () => {
    for (const bad of ['rel/slot', '', '/', '/srv/slot/', '/srv/../slot', '/srv/..', '/srv/sl\u0000ot']) {
      expect(() => twgEnvOf(bad, '/tmp/call'), bad).toThrow(Error);
      expect(() => twgEnvOf('/srv/slot', bad), bad).toThrow(Error);
    }
    expect(() => twgEnvOf('/srv/a..b', '/srv/c')).not.toThrow();
  });
});
