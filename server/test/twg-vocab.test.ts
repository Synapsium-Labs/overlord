// Kit wave 23, Task 1 (plan docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 1): the gateway's twg arm's L0
// vocabulary. The manifest is total over its input types and denies by default: every operation heads with Jira or Confluence,
// no path holds an excluded word, no input is a file option, and the parse it feeds is unambiguous. The environment is condition
// 1's seven names exactly (ruling A1). Every new word is in the route refusal table at its status, and the new Shadow lanes row
// reads shadow with no gate, no log and its own words.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  GATEWAY_SERVICES, GATEWAY_SERVICE_PACKAGES, cliRowOf, isGatewayServicePackage, passthroughRowOf,
} from '../../shared/gateway.js';
import {
  KIT_GATEWAY_CLI_LANE, KIT_GATEWAY_OAUTH_LANE, LANE_ARM_CONFIRM_EXTRA, LANE_ARM_LANES, LANE_ARM_SHADOW_LOGS, LANE_ARM_TEXT,
  laneArmGate,
} from '../../shared/lane-arm.js';
import { REFUSAL_STATUS, ROUTE_REFUSALS, TWG_REFUSALS } from '../../shared/refusal.js';
import {
  TWG_ENV_NAMES, TWG_EXCLUDED_HEADS, TWG_EXCLUDED_WORDS, TWG_FILE_OPTIONS, TWG_FORBIDDEN_ENV, TWG_INPUT_TYPES, TWG_MANIFEST,
  TWG_OPS, TWG_OP_NAMES, TWG_READ_ROLES, TWG_REGISTRY, TWG_RELEASE, TWG_SERVER_ACTS, TWG_SERVER_ARGS, TWG_SERVICES, isTwgOpName,
  type TwgGrammar, type TwgInput, type TwgOp,
} from '../../shared/twgManifest.js';

const ops = (): [string, TwgOp][] => Object.entries(TWG_OPS) as [string, TwgOp][];

/** Whether a word matches an input type's grammar, as far as a positional's first word goes (the parse's own check is L1's). */
function matches(grammar: TwgGrammar, word: string): boolean {
  if (grammar.kind === 'pattern') return grammar.re.test(word);
  if (grammar.kind === 'integer') return /^[0-9]+$/.test(word);
  if (grammar.kind === 'list') return word.split(',').every((w) => grammar.item.test(w));
  return true;
}

describe('the twg manifest (Kit wave 23 Task 1)', () => {
  it('pins one release: version, platform, a sha256 and the four addresses, all on one origin and naming that version', () => {
    expect(TWG_RELEASE).toEqual({
      version: '1.5.0', platform: 'linux-x64', sha256: 'e3e2c8df73cc8f94c6a30f640acc668e7e0a201e5ad75ce4b9150985fe1173be',
      addresses: {
        binary: 'https://teamwork-graph.atlassian.com/cli/twg-linux-x64-v1.5.0',
        checksums: 'https://teamwork-graph.atlassian.com/cli/SHA256SUMS-v1.5.0',
        policy: 'https://teamwork-graph.atlassian.com/cli/manifest.json',
        distribution: 'https://teamwork-graph.atlassian.com/cli/candidates/1.5.0/npm-distribution-v1.5.0.json',
      },
      distributionSha256: '22fdbf510ec6c114e52b42034ed5c501fe99916345071640dae98b1ec0ea2742',
    });
    expect(TWG_REGISTRY).toMatchObject({ package: '@atlassian/twg-cli-linux-x64', version: TWG_RELEASE.version });
    // The registry names a key by its SSH fingerprint, worked out here from the key's own bytes, so a mistyped key or id cannot stand.
    const part = (b: Buffer): Buffer => { const n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); };
    const point = Buffer.from(TWG_REGISTRY.key.spki, 'base64').subarray(-65);
    const ssh = Buffer.concat([part(Buffer.from(TWG_REGISTRY.key.type)), part(Buffer.from('nistp256')), part(point)]);
    expect(`SHA256:${createHash('sha256').update(ssh).digest('base64').replace(/=+$/, '')}`).toBe(TWG_REGISTRY.key.id);
    expect(TWG_MANIFEST.id).toBe('twg-manifest-2');
    expect(TWG_MANIFEST.release).toBe(TWG_RELEASE);
    expect(TWG_MANIFEST.ops).toBe(TWG_OPS);
  });

  it('holds eleven reads and three writes, the plan\'s first allow-list', () => {
    expect(TWG_OP_NAMES.filter((n) => !TWG_OPS[n].write).sort()).toEqual([
      'confluence.page.children', 'confluence.page.comments', 'confluence.page.get', 'confluence.page.search', 'confluence.space.list',
      'jira.project.get', 'jira.project.list', 'jira.workitem.comments', 'jira.workitem.get', 'jira.workitem.search',
      'jira.workitem.transitions',
    ]);
    expect(TWG_OP_NAMES.filter((n) => TWG_OPS[n].write).sort()).toEqual([
      'jira.workitem.comment.add', 'jira.workitem.create', 'jira.workitem.transition',
    ]);
  });

  it('every input names a declared type, and names and flags are unique within an operation', () => {
    for (const [name, op] of ops()) {
      for (const input of op.inputs) expect(Object.hasOwn(TWG_INPUT_TYPES, input.type), `${name}.${input.name}`).toBe(true);
      expect(new Set(op.inputs.map((i) => i.name)).size, name).toBe(op.inputs.length);
      const flags = op.inputs.flatMap((i) => (i.flag === null ? [] : [i.flag]));
      expect(new Set(flags).size, name).toBe(flags.length);
      for (const i of op.inputs) if (i.flag !== null) expect(i.flag, `${name}.${i.name}`).toBe(`--${i.name}`);
    }
  });

  it('every positional is required, so a parse never has to guess which one a word fills', () => {
    for (const [name, op] of ops()) for (const i of op.inputs) if (i.flag === null) expect(i.required, `${name}.${i.name}`).toBe(true);
  });

  it('every path heads with Jira or Confluence, and no path holds an excluded head or word', () => {
    for (const [name, op] of ops()) {
      expect(TWG_SERVICES as readonly string[], name).toContain(op.path[0]);
      expect(TWG_EXCLUDED_HEADS as readonly string[], name).not.toContain(op.path[0]);
      for (const w of op.path) expect(TWG_EXCLUDED_WORDS as readonly string[], `${name}: ${w}`).not.toContain(w);
    }
  });

  it('names every excluded word, so none leaves the list unseen (review 6539 m7)', () => {
    expect([...TWG_EXCLUDED_WORDS].sort()).toEqual([
      'delete', 'grant', 'group', 'invite', 'merge', 'permission', 'pipeline', 'revoke', 'role', 'run', 'suspend',
    ]);
  });

  it('a page token is opaque text and never holds :// (review 6539 m5)', () => {
    const cursor = TWG_INPUT_TYPES.cursor;
    for (const v of ['abc123', 'eyJhIjoxfQ==', 'a:b', 'a/b', 'a//b', 'a:/b']) expect(matches(cursor, v), v).toBe(true);
    for (const v of ['https://example.com/x', 'http://127.0.0.1', 'a://b', 'x=y://z']) expect(matches(cursor, v), v).toBe(false);
    // PR B, slice 1: no web or file scheme at its start either, whatever follows it, in any letter case.
    for (const v of ['https:x', 'HTTP:/x', 'hTtPs:', 'file:x', 'FILE:/x']) expect(matches(cursor, v), v).toBe(false);
    for (const v of ['https', 'http-2', 'files:x', 'a:https:x', 'xhttp:y']) expect(matches(cursor, v), v).toBe(true);
    expect(matches(cursor, 'a'.repeat(512))).toBe(true);
    expect(matches(cursor, 'a'.repeat(513))).toBe(false);
  });

  it('no input is a file option, and no input type accepts a path or stdin by its grammar alone', () => {
    for (const [name, op] of ops()) {
      for (const i of op.inputs) if (i.flag !== null) expect(TWG_FILE_OPTIONS as readonly string[], `${name}.${i.name}`).not.toContain(i.flag);
    }
    for (const [type, grammar] of Object.entries(TWG_INPUT_TYPES)) {
      if (grammar.kind !== 'pattern' && grammar.kind !== 'list') continue;
      for (const v of ['-', '/etc/passwd', '@file', '~/x', './x', '../x']) expect(matches(grammar, v), `${type}: ${v}`).toBe(false);
    }
  });

  it('a path that extends another is never read as the shorter one\'s positional', () => {
    for (const [a, opA] of ops()) {
      for (const [b, opB] of ops()) {
        if (a === b || opB.path.length <= opA.path.length) continue;
        if (!opA.path.every((w, k) => opB.path[k] === w)) continue;
        const next = opB.path[opA.path.length]!;
        const first = opA.inputs.find((i: TwgInput) => i.flag === null);
        if (first !== undefined) expect(matches(TWG_INPUT_TYPES[first.type], next), `${a} vs ${b}`).toBe(false);
      }
    }
  });

  it('reads go to every listed role; writes never to the reviewer, the Overlord, the auditor or replay', () => {
    expect([...TWG_READ_ROLES].sort()).toEqual(['auditor', 'overlord', 'plain', 'replay', 'reviewer', 'worker']);
    for (const [name, op] of ops()) {
      if (!op.write) { expect([...op.roles].sort(), name).toEqual([...TWG_READ_ROLES].sort()); continue; }
      for (const r of ['reviewer', 'overlord', 'auditor', 'replay']) expect(op.roles as readonly string[], `${name}: ${r}`).not.toContain(r);
    }
    expect(TWG_OPS['jira.workitem.comment.add'].roles).toEqual(['worker', 'plain']);
    expect(TWG_OPS['jira.workitem.create'].roles).toEqual(['plain']);
    expect(TWG_OPS['jira.workitem.transition'].roles).toEqual(['plain']);
  });

  it('the operation guard holds exactly the table, and no prototype name', () => {
    for (const n of TWG_OP_NAMES) expect(isTwgOpName(n), n).toBe(true);
    for (const v of ['jira.workitem.delete', '__proto__', 'constructor', 'toString', '', 1, null]) expect(isTwgOpName(v), String(v)).toBe(false);
  });

  it('the server adds JSON and no summary, and its own acts are heads no operation takes', () => {
    expect(TWG_SERVER_ARGS).toEqual(['-o', 'json', '--output-summary', 'none']);
    expect(TWG_SERVER_ACTS).toEqual({ login: ['login'], logout: ['logout'], refresh: ['auth', 'refresh'] });
    for (const act of Object.values(TWG_SERVER_ACTS)) expect(TWG_EXCLUDED_HEADS as readonly string[]).toContain(act[0]);
  });
});

describe('the twg environment (ruling A1)', () => {
  it('is condition 1\'s seven names exactly: no XDG directory, no TERM', () => {
    expect([...TWG_ENV_NAMES].sort()).toEqual(['DO_NOT_TRACK', 'HOME', 'LANG', 'PATH', 'TMPDIR', 'TWG_CACHE_DIR', 'TWG_CONFIG_DIR']);
    for (const n of TWG_ENV_NAMES) {
      expect(TWG_FORBIDDEN_ENV as readonly string[], n).not.toContain(n);
      expect(n.startsWith('XDG_'), n).toBe(false);
      expect(n, n).not.toBe('TERM');
    }
  });

  it('names every token variable call 3335 forbids', () => {
    for (const n of ['TWG_TOKEN', 'TWG_USER', 'TWG_OAUTH_ACCESS_TOKEN']) expect(TWG_FORBIDDEN_ENV as readonly string[]).toContain(n);
  });
});

describe('the twg service in the gateway (Kit wave 23 Task 1)', () => {
  it('is a cli row of its own lane, reached through one tool', () => {
    expect(GATEWAY_SERVICES.twg).toEqual({ kind: 'cli', package: 'ccrc-twg@twg-release', tool: 'twg', lane: KIT_GATEWAY_CLI_LANE });
    expect(cliRowOf('twg')).toEqual({ service: 'twg', row: GATEWAY_SERVICES.twg });
    for (const s of ['linear', 'atlassian', 'figma', '__proto__', '']) expect(cliRowOf(s), s).toBeNull();
    expect(passthroughRowOf('twg')).toBeNull();
  });

  it('its package is a store package, so ccd\'s built-in service entries are unchanged (D-9983)', () => {
    expect(GATEWAY_SERVICE_PACKAGES).toEqual(['ccrc-linear', 'ccrc-atlassian']);
    expect(isGatewayServicePackage('ccrc-twg@twg-release')).toBe(false);
  });

  it('every twg word is in the route refusal table at its status', () => {
    expect(TWG_REFUSALS).toEqual({
      'twg-input-refused': 400,
      'twg-op-refused': 403, 'twg-file-refused': 403, 'twg-role-refused': 403,
      'twg-upgrade-required': 409, 'twg-binary-unplaced': 409, 'twg-busy': 409, 'twg-sessions-here': 409,
      'twg-platform-unsupported': 409, 'twg-release-mismatch': 409, 'twg-staging-unpassed': 409,
      'twg-box-not-applied': 409,
      'twg-signing-off': 409, 'twg-box-key-missing': 409, 'twg-box-key-mismatch': 409, 'twg-pty-missing': 409, 'twg-box-busy': 409,
      'twg-box-unwritable': 409, 'twg-box-unreadable': 409, 'twg-contract-unmeasured': 409, 'twg-staging-stopped': 409,
      'twg-frame-refused': 502,
      'twg-usage': 502, 'twg-sign-in-unreadable': 502, 'twg-unreadable': 502,
      'twg-binary-mismatch': 503,
    });
    for (const [word, status] of Object.entries(TWG_REFUSALS)) {
      expect(ROUTE_REFUSALS, word).toContain(word);
      expect((REFUSAL_STATUS as Record<string, number>)[word], word).toBe(status);
    }
  });
});

describe('the kit-gateway-cli row (Decision 3)', () => {
  it('sits after the OAuth row, with no shadow log, no gate, its own words and a confirm line', () => {
    expect(KIT_GATEWAY_CLI_LANE).toBe('kit-gateway-cli');
    expect(LANE_ARM_LANES.indexOf(KIT_GATEWAY_CLI_LANE)).toBe(LANE_ARM_LANES.indexOf(KIT_GATEWAY_OAUTH_LANE) + 1);
    expect(LANE_ARM_SHADOW_LOGS[KIT_GATEWAY_CLI_LANE]).toBeNull();
    expect(laneArmGate(KIT_GATEWAY_CLI_LANE)).toBeNull();
    const row = LANE_ARM_TEXT.rows[KIT_GATEWAY_CLI_LANE];
    expect(row.legend).toBe('Kit gateway, Atlassian CLI');
    expect(row.shadowNote).toMatch(/runs nothing/);
    expect(LANE_ARM_CONFIRM_EXTRA[KIT_GATEWAY_CLI_LANE]).toMatch(/acts as you/);
  });
});
