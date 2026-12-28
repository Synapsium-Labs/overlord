// server/test/ccd-launch-surface.test.ts
//
// Overlord W1 sandbox, Task 3 (plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-sandbox.md`; spec §3.6 H1; slugs
// expected-digest-rides-the-route and surfaced-profile-fails-closed): while the route carries `profiledigest`, ccd checks
// that the row `profile` names hashes to it (`_profile_digest_ok`) and renders the row's surface whole (flags, settings,
// remote control, CCRC_LAUNCH_PROFILE and CCRC_LAUNCH_RC), or refuses the spawn with no pane and one journal line. A route
// without the field takes W1a's path, fail-open included (`ccd-launch-profile.test.ts` pins that path, Review Focus 1).
// The substrate is that suite's: `_spawn_start` in a fixture HOME with tmux recorded, both resume lines, the fleet pins.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, CCD, type CcdHarness } from './ccdWsHelpers.js';
import { committedDigest } from './sim/launchProfileSets.js';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { BROWSER_MCP_SERVERS_DEFAULT } from '../../shared/api.js';

const ID = 'lane-a-project-a';
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const DIGEST = committedDigest('overlord');
const PROFILES = path.resolve(__dirname, '../../ccd/lib/launch-profiles.json');
const RESUME_DIES = `sleep() { :; };
    tmux() {
      echo "tmux $*" >> "$HOME/ccd-calls"
      case "$1" in
        new-session)  case "$*" in *--session-id*) : > "$HOME/pane-up" ;; esac ;;
        has-session)  [[ -e "$HOME/pane-up" ]] ;;
        list-sessions) return 0 ;;
      esac
    };`;

let h: CcdHarness;
beforeEach(() => {
  h = makeCcdHarness('ccrc-ccd-launch-surface-');
  // The client a surfaced spawn's door process runs: the spawn refuses without it (review 2735, departure 3).
  fs.mkdirSync(path.join(h.home, '.local', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(h.home, '.local', 'bin', 'ccrc-api'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
});
afterEach(() => { h.cleanup(); });

/** The row's workspace: a git repository of its own (PR A2's workspace step links into it and writes its exclude file). */
const wsDir = (): string => path.join(h.home, 'projects', 'overlord');
const seed = (route: readonly (readonly [string, string])[]): void => {
  fs.mkdirSync(wsDir(), { recursive: true });
  execFileSync('git', ['-C', wsDir(), 'init', '-q']);
  h.sh(`_reg_set ${ID} wrapper claude
        _reg_set ${ID} workdir '${wsDir()}'
        _reg_set ${ID} uuid ${UUID}
        ${route.map(([f, v]) => `_reg_set ${ID} ${f} '${v}'`).join('\n        ')}`);
};
const OVERLORD: readonly (readonly [string, string])[] = [['profile', 'overlord'], ['profiledigest', DIGEST]];
/** `_spawn_start` with `mode`; the tmux new-session lines, the status, stderr and the journal. */
const spawn = (mode: 'new' | 'resume', pre = '', extra: NodeJS.ProcessEnv = {}): { lines: string[]; status: number | null; err: string; journal: string[] } => {
  h.sh(`rm -f "$HOME/ccd-calls" "$HOME/pane-up"`);
  const r = spawnSync('bash', ['-c', 'a_src=$A_SRC a_snip=$A_SNIP; unset A_SRC A_SNIP; source "$a_src"; eval "$a_snip"'], {
    env: ghContainedEnv(h.home, { ...h.env(extra), A_SRC: CCD, A_SNIP: `${RESUME_DIES} ${pre} _spawn_start ${ID} ${mode}` }, { systemd: true, tmux: true, net: true }),
    cwd: h.home, encoding: 'utf8',
  });
  const log = path.join(h.home, '.cc-sessions', 'swap.log');
  const journal = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter((l) => l.includes('launch-profile-refused')) : [];
  return { lines: h.calls().filter((c) => c.startsWith('tmux new-session')), status: r.status, err: r.stderr, journal };
};
const settingsOf = (l: string): Record<string, any> => {
  const all = [...l.matchAll(/--settings '([^']*)'/g)].map((m) => m[1] as string);
  expect(all, l).toHaveLength(1);
  return JSON.parse(all[0]!) as Record<string, any>;
};
/** A doctored copy of the committed profiles file, named to ccd through `LAUNCH_PROFILES_JSON` (a snippet prefix). */
const altFile = (edit: (rows: Record<string, any>) => unknown): string => {
  const f = path.join(h.home, 'alt-profiles.json');
  const out = edit(JSON.parse(fs.readFileSync(PROFILES, 'utf8')) as Record<string, any>);
  fs.writeFileSync(f, typeof out === 'string' ? out : JSON.stringify(out));
  return `LAUNCH_PROFILES_JSON='${f}';`;
};
/** The digest ccd computes over the doctored file's overlord row: real `jq -cS`, hashed here. */
const altDigest = (): string => createHash('sha256')
  .update(execFileSync('jq', ['-cS', '.overlord', path.join(h.home, 'alt-profiles.json')], { encoding: 'utf8' })).digest('hex');
const rcOn = (): void => { fs.mkdirSync(path.join(h.home, '.ccrc'), { recursive: true }); fs.writeFileSync(path.join(h.home, '.ccrc', 'remote-control'), 'on\n'); };
const route = (args: string, pre = ''): { status: number; out: string } => {
  try {
    const out = execFileSync('bash', ['-c', `source "${CCD}"; exec 2>&1; ${pre} cmd_route ${args}`],
      { encoding: 'utf8', cwd: h.home, env: ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true }) });
    return { status: 0, out };
  } catch (e) {
    const err = e as { status?: number | null; stdout?: string; stderr?: string };
    return { status: err.status ?? -1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
};

describe('a standing profiledigest renders the overlord surface whole (Review Focus 2)', () => {
  it('carries every flag, the merged deny rules and hooks, no remote control with the box file on, and the launch variables, on both resume lines', () => {
    rcOn();
    seed(OVERLORD);
    const { lines, status } = spawn('resume');
    expect(status).toBe(0);
    expect(lines).toHaveLength(2);
    const row = JSON.parse(fs.readFileSync(PROFILES, 'utf8')).overlord as { flags: string[];
      surfaceSettings: { hooks: Record<string, unknown>; enabledPlugins: Record<string, boolean>; deniedMcpServers: { serverName: string }[] } };
    // D-9864: the built-in plugin kept off, its server denied and the env switch set. Needs to be in the row, or the loop is empty.
    expect(Object.keys(row.surfaceSettings.enabledPlugins)).toContain('cc-plugin-easel@builtin');
    expect(row.surfaceSettings.deniedMcpServers).toContainEqual({ serverName: 'easel' });
    for (const l of lines) {
      const words = row.flags.map((w, i) => (row.flags[i - 1] === '--agents' ? `'${w}'` : w)).join(' ');
      expect(l).toContain(` ${words} `);
      expect(l).not.toContain('--remote-control');
      expect(l).toContain(` CCRC_LAUNCH_PROFILE=overlord:${DIGEST} `);
      expect(l).toContain(' CCRC_LAUNCH_RC=off ');
      const s = settingsOf(l);
      expect(s.permissions.deny).toEqual(expect.arrayContaining(FLEET_ROLES.overlord.launchProfile.surface!.deny as string[]));
      expect(Object.keys(s.hooks).sort()).toStrictEqual(Object.keys(row.surfaceSettings.hooks).sort());
      expect(s.statusLine).toStrictEqual({ type: 'command', command: 'bash "$HOME/.claude/statusline-command.sh"' });
      expect(s.enabledPlugins).toStrictEqual(row.surfaceSettings.enabledPlugins);
      expect(s.deniedMcpServers).toEqual(expect.arrayContaining(row.surfaceSettings.deniedMcpServers));
      expect(l).toContain(' CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS=1 ');
    }
  });
  it('the merged settings carry crossSessionInbound refuse, from the fleet pin and the row, which agree', () => {
    seed(OVERLORD);
    const l = spawn('new').lines[0]!;
    expect(settingsOf(l).crossSessionInbound).toBe('refuse');
    expect(FLEET_ROLES.overlord.launchProfile.settings.crossSessionInbound).toBe('refuse');
  });
  it('CCRC_LAUNCH_RC reads the final flags: on when the row keeps remote control', () => {
    rcOn();
    seed(OVERLORD);
    const pre = altFile((rows) => { rows.overlord.remoteControl = 'on'; return rows; });
    const doctored = JSON.parse(fs.readFileSync(path.join(h.home, 'alt-profiles.json'), 'utf8')).overlord;
    const d = altDigest();
    h.sh(`_reg_set ${ID} profiledigest '${d}'`);
    const l = spawn('new', pre).lines[0]!;
    expect(doctored.remoteControl).toBe('on');
    expect(l).toContain(`--remote-control '${ID}'`);
    expect(l).toContain(' CCRC_LAUNCH_RC=on ');
  });
  it('a row with an empty field reads its fields in place (the unit separator keeps an empty env)', () => {
    seed(OVERLORD);
    const f = path.join(h.home, 'alt-profiles.json');
    const pre = altFile((rows) => { rows.overlord.env = {}; rows.overlord.autoMemory = 'switch'; return rows; });
    const d = altDigest();
    h.sh(`_reg_set ${ID} profiledigest '${d}'; _reg_set ${ID} automem on`);
    const l = spawn('new', pre).lines[0]!;
    expect(l).toContain(' --tools Agent,Skill ');
    expect(l).toContain(` CCRC_LAUNCH_PROFILE=overlord:${d} `);
    expect(l).not.toContain('CLAUDE_CODE_DISABLE_AUTO_MEMORY');
  });
});

describe('the union arm of SETTINGS_UNION_JQ keeps the browser lane\'s deniedMcpServers beside the row\'s keep-off (D-9864, wave 394 F1)', () => {
  // The harness pins the browser default to `on`, so the case above never runs the browser lane's denial. Here the box default is
  // unset, which reads `off`: the browser lane composes its two servers' denial first, and the row's settings merge over it
  // through `SETTINGS_UNION_JQ` (`ccd/ccd`), whose union arm joins the two `deniedMcpServers` lists. Without that arm the row's
  // list would replace the browser denial: review 6273 measured a first-list-wins variant of the arm red on these two cases alone
  // (wave 397 rewords this after its F1, in the order `_spawn_start` runs the composers).
  const BOX_OFF = { CCRC_BROWSER_MCP_DEFAULT: '' };
  const cases: { role: 'overlord' | 'researcher' }[] = [{ role: 'overlord' }, { role: 'researcher' }];
  for (const { role } of cases) {
    it(`${role}: with the browser lane off, the one --settings carries the plugin keep-off beside the browser denial, on both lines`, () => {
      seed([['profile', role], ['profiledigest', committedDigest(role)]]);
      const row = JSON.parse(fs.readFileSync(PROFILES, 'utf8'))[role] as { surfaceSettings: { enabledPlugins: Record<string, boolean>;
        deniedMcpServers: { serverName: string }[] } };
      // Needs to be in the row, or the loop below proves nothing.
      expect(row.surfaceSettings.enabledPlugins['cc-plugin-easel@builtin']).toBe(false);
      expect(row.surfaceSettings.deniedMcpServers).toContainEqual({ serverName: 'easel' });
      const { lines, status } = spawn('resume', '', BOX_OFF);
      expect(status).toBe(0);
      expect(lines).toHaveLength(2);
      expect(h.reg(ID, 'browsermcp'), 'the browser lane composed its denial').toBe('off');
      for (const l of lines) {
        const s = settingsOf(l);
        expect(s.deniedMcpServers, 'the browser servers, denied by the lane').toEqual(expect.arrayContaining(
          BROWSER_MCP_SERVERS_DEFAULT.split(',').map((serverName) => ({ serverName }))));
        expect(s.deniedMcpServers, 'the plugin keep-off, from the row').toContainEqual({ serverName: 'easel' });
        expect(s.enabledPlugins, 'the plugin kept off').toStrictEqual(row.surfaceSettings.enabledPlugins);
        expect(l).toContain(' CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS=1 ');
      }
    });
  }
});

describe('each failure refuses the spawn: no pane, one journal line naming its reason, rc 1 (Review Focus 2; review 2135 F8)', () => {
  const OTHER = 'f'.repeat(64);
  const NO_ROW = 'row overlord does not hash to profiledigest';
  const NO_PROFILE = 'profile absent or unreadable';
  const cases: [string, readonly (readonly [string, string])[], (() => string) | string, string][] = [
    ['an unreadable profiles file', OVERLORD, () => `LAUNCH_PROFILES_JSON='${path.join(h.home, 'nope.json')}';`, 'launch profiles unreadable'],
    ['a missing row', OVERLORD, () => altFile((rows) => { delete rows.overlord; return rows; }), NO_ROW],
    ['a digest that differs', [['profile', 'overlord'], ['profiledigest', OTHER]], '', NO_ROW],
    ['a profile field of a bad shape', [['profile', 'Not A Row'], ['profiledigest', DIGEST]], '', NO_PROFILE],
    ['a standing digest with profile absent', [['profiledigest', DIGEST]], '', NO_PROFILE],
    ['a profile field present but unreadable (a directory)', [['profiledigest', DIGEST]], `mkdir "$REG/${ID}.profile";`, NO_PROFILE],
  ];
  for (const [name, r, pre, why] of cases) {
    it(name, () => {
      seed(r);
      const out = spawn('new', typeof pre === 'string' ? pre : pre());
      expect(out.status).not.toBe(0);
      expect(out.lines).toStrictEqual([]);
      expect(out.journal).toHaveLength(1);
      expect(out.journal[0]).toContain(`launch-profile-refused ${ID}: ${why} — no pane started`);
    });
  }
  const MALFORMED = 'row overlord malformed';
  const doctored: [string, (rows: Record<string, any>) => unknown, string][] = [
    ['a malformed flag word', (rows) => { rows.overlord.flags[1] = 'project;rm'; return rows; }, MALFORMED],
    ['an agents value carrying a single quote', (rows) => { rows.overlord.flags[6] = "{'x'}"; return rows; }, MALFORMED],
    ['an agents value carrying a control character (a newline)', (rows) => { rows.overlord.flags[6] = '{"x":\n1}'; return rows; }, MALFORMED],
    ['an agents value carrying the unit separator', (rows) => { rows.overlord.flags[6] = '{"x":\u001f1}'; return rows; }, MALFORMED],
    ['a settings merge that fails (a quote in a hook command)', (rows) => { rows.overlord.surfaceSettings.statusLine.command = "it's"; return rows; }, 'settings merge failed'],
  ];
  for (const [name, edit, why] of doctored) {
    it(name, () => {
      seed([['profile', 'overlord']]);
      const pre = altFile(edit);
      const d = altDigest();
      h.sh(`_reg_set ${ID} profiledigest '${d}'`);
      const out = spawn('new', pre);
      expect(out.status).not.toBe(0);
      expect(out.lines).toStrictEqual([]);
      expect(out.journal).toHaveLength(1);
      expect(out.journal[0]).toContain(`launch-profile-refused ${ID}: ${why} — no pane started`);
    });
  }
  it('a surfaced spawn reads the profiles file once: it renders the row the digest covered (review 2135 F7)', () => {
    seed(OVERLORD);
    const log = path.join(h.home, 'jq-reads');
    const out = spawn('new', `jq() { local a; for a in "$@"; do [[ "$a" == "$LAUNCH_PROFILES_JSON" ]] && echo x >> '${log}'; done; command jq "$@"; };`);
    expect(out.status).toBe(0);
    expect(out.lines).toHaveLength(1);
    expect(fs.readFileSync(log, 'utf8').split('\n').filter(Boolean)).toHaveLength(1);
  });
});

describe('the workspace entries and the workspace refusal (PR A2, Task 6; question 2, slug workspace-links-for-skill-and-constitution)', () => {
  const SKILL = '.claude/skills/ccrc-overlord';
  const exclude = (): string[] => fs.readFileSync(path.join(wsDir(), '.git', 'info', 'exclude'), 'utf8').split('\n').filter((l) => l.startsWith('/'));
  const linkOf = (rel: string): string => fs.readlinkSync(path.join(wsDir(), rel));
  const refused = (out: ReturnType<typeof spawn>, why: string): void => {
    expect(out.status).not.toBe(0);
    expect(out.lines).toStrictEqual([]);
    expect(out.journal).toHaveLength(1);
    expect(out.journal[0]).toContain(`launch-profile-refused ${ID}: ${why}`);
  };
  it('a first spawn links the staged skill and the constitution, and excludes both names once', () => {
    seed(OVERLORD);
    expect(spawn('new').lines).toHaveLength(1);
    expect(linkOf(SKILL)).toBe(path.join(h.home, '.cc-sessions', 'overlord-skill'));
    expect(linkOf('CLAUDE.md')).toBe(path.join(h.home, '.cc-sessions', 'lib', 'overlord-constitution.md'));
    expect(exclude().sort()).toStrictEqual([`/${SKILL}`, '/CLAUDE.md']);
    // An own repository keeps its exclude file: the linked worktree's .gitignore is not written here (overlord-start-own-repo).
    expect(fs.existsSync(path.join(wsDir(), '.gitignore'))).toBe(false);
  });
  it('a respawn finds its own links and makes nothing new', () => {
    seed(OVERLORD);
    spawn('new');
    const before = fs.lstatSync(path.join(wsDir(), 'CLAUDE.md')).ino;
    expect(spawn('resume').status).toBe(0);
    expect(fs.lstatSync(path.join(wsDir(), 'CLAUDE.md')).ino).toBe(before);
    expect(exclude().sort()).toStrictEqual([`/${SKILL}`, '/CLAUDE.md']);
  });
  it('the check every move asks writes nothing; only the spawn (make) links and excludes (fix round 1 F1)', () => {
    seed(OVERLORD);
    h.sh(`_profile_launch_ok ${ID}`);
    expect(fs.existsSync(path.join(wsDir(), 'CLAUDE.md'))).toBe(false);
    expect(fs.existsSync(path.join(wsDir(), '.claude'))).toBe(false);
    expect(fs.existsSync(path.join(wsDir(), '.git', 'info', 'exclude')) ? exclude() : []).toStrictEqual([]);
    h.sh(`_profile_launch_ok ${ID} make`);
    expect(linkOf('CLAUDE.md')).toBe(path.join(h.home, '.cc-sessions', 'lib', 'overlord-constitution.md'));
    expect(exclude().sort()).toStrictEqual([`/${SKILL}`, '/CLAUDE.md']);
  });
  it('a route without profiledigest makes no entry (Review Focus 1)', () => {
    seed([['profile', 'overlord']]);
    expect(spawn('new').status).toBe(0);
    expect(fs.existsSync(path.join(wsDir(), '.claude'))).toBe(false);
    expect(fs.existsSync(path.join(wsDir(), 'CLAUDE.md'))).toBe(false);
  });
  const planted: [string, (ws: string) => void, string][] = [
    ['a CLAUDE.md that is a regular file', (ws) => fs.writeFileSync(path.join(ws, 'CLAUDE.md'), 'mine\n'), 'CLAUDE.md is not ccd\'s link'],
    ['a skill link that points elsewhere', (ws) => { fs.mkdirSync(path.join(ws, '.claude', 'skills'), { recursive: true }); fs.symlinkSync('/elsewhere', path.join(ws, SKILL)); }, `${SKILL} is not ccd's link`],
    ...['settings.json', 'settings.local.json', 'agents/a.md', 'commands/c.md', 'hooks/h.sh', 'rules/r.md', 'other'].map((rel) =>
      [`.claude/${rel}`, (ws: string) => { fs.mkdirSync(path.dirname(path.join(ws, '.claude', rel)), { recursive: true }); fs.writeFileSync(path.join(ws, '.claude', rel), '{}\n'); }, 'a project source stands'] as [string, (ws: string) => void, string]),
    ['a second skill beside ccd\'s', (ws) => fs.mkdirSync(path.join(ws, '.claude', 'skills', 'mine'), { recursive: true }), 'a project source stands'],
    ['.mcp.json', (ws) => fs.writeFileSync(path.join(ws, '.mcp.json'), '{}\n'), 'a project source stands'],
    ['CLAUDE.local.md', (ws) => fs.writeFileSync(path.join(ws, 'CLAUDE.local.md'), 'x\n'), 'a project source stands'],
    ['a nested CLAUDE.md', (ws) => { fs.mkdirSync(path.join(ws, 'sub'), { recursive: true }); fs.writeFileSync(path.join(ws, 'sub', 'CLAUDE.md'), 'x\n'); }, 'a project source stands'],
    ['a nested .claude', (ws) => { fs.mkdirSync(path.join(ws, 'sub', '.claude'), { recursive: true }); }, 'a project source stands'],
    ['a .claude that is a link to a directory holding settings', (ws) => { const d = path.join(ws, '..', 'elsewhere'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'settings.json'), '{}\n'); fs.symlinkSync(d, path.join(ws, '.claude')); }, 'a project source stands: .claude'],
    ['a linked directory, which find does not follow', (ws) => { const d = path.join(ws, '..', 'elsewhere'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'CLAUDE.md'), 'x\n'); fs.symlinkSync(d, path.join(ws, 'sub')); }, 'a project source stands: sub'],
    ['a linked .claude/skills', (ws) => { const d = path.join(ws, '..', 'skills'); fs.mkdirSync(path.join(d, 'mine'), { recursive: true }); fs.mkdirSync(path.join(ws, '.claude'), { recursive: true }); fs.symlinkSync(d, path.join(ws, '.claude', 'skills')); }, 'a project source stands: .claude/skills'],
    ['a CLAUDE.md in a directory above the workspace', (ws) => fs.writeFileSync(path.join(ws, '..', 'CLAUDE.md'), 'x\n'), 'a CLAUDE.md stands above the workspace'],
    ['a CLAUDE.local.md in a directory above the workspace', (ws) => fs.writeFileSync(path.join(ws, '..', '..', 'CLAUDE.local.md'), 'x\n'), 'a CLAUDE.md stands above the workspace'],
  ];
  for (const [name, plant, why] of planted) {
    it(`refuses, with no pane and no new entry: ${name}`, () => {
      seed(OVERLORD);
      plant(wsDir());
      refused(spawn('new'), why);
      expect(fs.existsSync(path.join(wsDir(), '.git', 'info', 'exclude')) ? exclude() : []).toStrictEqual([]);
    });
  }
  it('a file under .git is not a project source (the bounded find prunes .git)', () => {
    seed(OVERLORD);
    fs.writeFileSync(path.join(wsDir(), '.git', 'CLAUDE.md'), 'x\n');
    expect(spawn('new').lines).toHaveLength(1);
  });
  const NOT_A_WORK_TREE = 'the workspace is not a git work tree: .git is neither a directory nor a regular file';
  it('refuses a workspace that is not a git work tree (no exclude file of its own to write)', () => {
    seed(OVERLORD);
    fs.rmSync(path.join(wsDir(), '.git'), { recursive: true });
    refused(spawn('new'), NOT_A_WORK_TREE);
  });
  it('refuses a .git that is a link, whatever it points at', () => {
    seed(OVERLORD);
    const real = path.join(h.home, 'projects', 'overlord-git');
    fs.renameSync(path.join(wsDir(), '.git'), real);
    fs.symlinkSync(real, path.join(wsDir(), '.git'));
    refused(spawn('new'), NOT_A_WORK_TREE);
    expect(fs.existsSync(path.join(wsDir(), 'CLAUDE.md'))).toBe(false);
  });

  // A LINKED WORKTREE, as `ws-add` makes every workspace (overlord-start-own-repo). Its `info/exclude` is the parent repository's
  // file, shared by every sibling worktree, so ccd never writes there (fix round 1 F5's guarantee, kept); the entries are excluded
  // by the tree's own top-level .gitignore, which names itself, and which ccd writes only where none stands or the one that
  // stands is ccd's (its first line). `ccd-overlord-ws-add.test.ts` runs the same through ws-add itself.
  const HEAD = (): string => h.sh('printf %s "$PROFILE_GITIGNORE_HEAD"');
  /** A linked worktree of a parent repository, the workspace's registry workdir; `tracked` is a .gitignore the parent commits first. */
  const linked = (name = 'overlord-wt', tracked?: string): { parent: string; wt: string } => {
    const parent = path.join(h.home, 'projects', 'parent');
    const wt = path.join(h.home, 'projects', name);
    if (!fs.existsSync(parent)) {
      fs.mkdirSync(parent, { recursive: true });
      execFileSync('git', ['-C', parent, 'init', '-q']);
      if (tracked !== undefined) {
        fs.writeFileSync(path.join(parent, '.gitignore'), tracked);
        execFileSync('git', ['-C', parent, 'add', '-f', '.gitignore']); // -f: ccd's own file ignores itself
      }
      execFileSync('git', ['-C', parent, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'x']);
    }
    execFileSync('git', ['-C', parent, 'worktree', 'add', '-q', wt]);
    h.sh(`_reg_set ${ID} workdir '${wt}'`);
    return { parent, wt };
  };
  const parentLines = (parent: string): string[] => {
    const ex = path.join(parent, '.git', 'info', 'exclude');
    return fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8').split('\n').filter((l) => l.startsWith('/')) : [];
  };
  const gitignore = (wt: string): string[] => fs.readFileSync(path.join(wt, '.gitignore'), 'utf8').split('\n').filter(Boolean);
  /** What git would show or stage in `wt`: `status`, `status -uall` and an `add -A` dry run, each empty when the tree is clean. */
  const clean = (wt: string): string[] => [['status', '--porcelain'], ['status', '--porcelain', '--untracked-files=all'], ['add', '-A', '--dry-run']]
    .map((args) => execFileSync('git', ['-C', wt, ...args], { encoding: 'utf8' }));
  it('a linked worktree, whose exclude file is the parent repository\'s, excludes its entries in its own .gitignore and writes nothing there (fix round 1 F5)', () => {
    seed(OVERLORD);
    const { parent, wt } = linked();
    expect(spawn('new').lines).toHaveLength(1);
    expect(fs.readlinkSync(path.join(wt, 'CLAUDE.md'))).toBe(path.join(h.home, '.cc-sessions', 'lib', 'overlord-constitution.md'));
    expect(fs.readlinkSync(path.join(wt, SKILL))).toBe(path.join(h.home, '.cc-sessions', 'overlord-skill'));
    expect(gitignore(wt)).toStrictEqual([HEAD(), '/.gitignore', `/${SKILL}`, '/CLAUDE.md']);
    expect(clean(wt)).toStrictEqual(['', '', '']);
    expect(parentLines(parent)).toStrictEqual([]);
  });
  it('a sibling worktree of the same parent sees none of it', () => {
    seed(OVERLORD);
    const { parent } = linked();
    const sibling = path.join(h.home, 'projects', 'sibling-wt');
    execFileSync('git', ['-C', parent, 'worktree', 'add', '-q', sibling]);
    expect(spawn('new').lines).toHaveLength(1);
    fs.writeFileSync(path.join(sibling, 'CLAUDE.md'), 'its own\n');
    expect(clean(sibling)).toStrictEqual(['?? CLAUDE.md\n', '?? CLAUDE.md\n', 'add \'CLAUDE.md\'\n']);
  });
  it('a respawn in a linked worktree finds its own .gitignore and links, and makes nothing new', () => {
    seed(OVERLORD);
    const { wt } = linked();
    spawn('new');
    const before = fs.readFileSync(path.join(wt, '.gitignore'), 'utf8');
    const ino = fs.lstatSync(path.join(wt, 'CLAUDE.md')).ino;
    expect(spawn('resume').status).toBe(0);
    expect(fs.readFileSync(path.join(wt, '.gitignore'), 'utf8')).toBe(before);
    expect(fs.lstatSync(path.join(wt, 'CLAUDE.md')).ino).toBe(ino);
  });
  it('ccd\'s own .gitignore with a line an older profile wrote is kept and added to, never replaced', () => {
    seed(OVERLORD);
    const { wt } = linked();
    fs.writeFileSync(path.join(wt, '.gitignore'), `${HEAD()}\n/.gitignore\n/.claude/skills/old-skill\n`);
    expect(spawn('new').lines).toHaveLength(1);
    expect(gitignore(wt)).toStrictEqual([HEAD(), '/.gitignore', '/.claude/skills/old-skill', `/${SKILL}`, '/CLAUDE.md']);
    // A second spawn over it is idempotent: every name already stands once.
    expect(spawn('resume').status).toBe(0);
    expect(gitignore(wt)).toStrictEqual([HEAD(), '/.gitignore', '/.claude/skills/old-skill', `/${SKILL}`, '/CLAUDE.md']);
  });
  it('refuses a linked worktree whose .git file is a link, whatever it points at', () => {
    seed(OVERLORD);
    const { wt } = linked();
    const real = path.join(h.home, 'projects', 'overlord-wt-gitfile');
    fs.renameSync(path.join(wt, '.git'), real);
    fs.symlinkSync(real, path.join(wt, '.git'));
    refused(spawn('new'), NOT_A_WORK_TREE);
    expect(fs.existsSync(path.join(wt, '.gitignore'))).toBe(false);
    expect(fs.existsSync(path.join(wt, 'CLAUDE.md'))).toBe(false);
  });
  it('refuses a linked worktree git cannot read, since it cannot say whether a .gitignore is tracked, and writes nothing', () => {
    seed(OVERLORD);
    const { wt } = linked();
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(h.home, 'no-such-gitdir')}\n`);
    refused(spawn('new'), 'the workspace\'s .gitignore could not be checked: git could not read the work tree');
    expect(fs.existsSync(path.join(wt, '.gitignore'))).toBe(false);
    expect(fs.existsSync(path.join(wt, 'CLAUDE.md'))).toBe(false);
  });
  it('the git read of whether the .gitignore is tracked runs no program the repository\'s config names (core.fsmonitor)', () => {
    seed(OVERLORD);
    const { parent, wt } = linked();
    const marker = path.join(h.home, 'fsmonitor-ran');
    const monitor = path.join(h.home, 'fsmonitor.sh');
    fs.writeFileSync(monitor, `#!/bin/sh\necho ran >> '${marker}'\n`, { mode: 0o755 });
    execFileSync('git', ['-C', parent, 'config', 'core.fsmonitor', monitor]);
    h.sh(`_profile_launch_ok ${ID}`);
    expect(spawn('new').lines).toHaveLength(1);
    expect(fs.existsSync(path.join(wt, '.gitignore'))).toBe(true);
    expect(fs.existsSync(marker)).toBe(false);
  });
  it('refuses a .gitignore it cannot read, saying so, and writes nothing', () => {
    seed(OVERLORD);
    const { wt } = linked();
    const gi = path.join(wt, '.gitignore');
    fs.writeFileSync(gi, `${HEAD()}\n/.gitignore\n`, { mode: 0o000 });
    try {
      refused(spawn('new'), 'the workspace\'s .gitignore could not be checked: it cannot be read');
      expect(fs.existsSync(path.join(wt, 'CLAUDE.md'))).toBe(false);
    } finally { fs.chmodSync(gi, 0o644); }
    expect(fs.readFileSync(gi, 'utf8')).toBe(`${HEAD()}\n/.gitignore\n`);
  });
  it('ccd\'s own .gitignore that lost its self-ignore line gets it back, so the file never shows as untracked', () => {
    seed(OVERLORD);
    const { wt } = linked();
    fs.writeFileSync(path.join(wt, '.gitignore'), `${HEAD()}\n/CLAUDE.md\n`);
    expect(spawn('new').lines).toHaveLength(1);
    expect(gitignore(wt)).toStrictEqual([HEAD(), '/CLAUDE.md', '/.gitignore', `/${SKILL}`]);
    expect(clean(wt)).toStrictEqual(['', '', '']);
  });
  // A link planted where the .gitignore goes AFTER the checks passed (here, as the bounded find returns, so the find never sees it):
  // ccd never follows it to make a file elsewhere or to append to one, and makes no entry.
  for (const [name, target] of [['a dangling link', 'escape-gitignore'], ['a link to the parent repository\'s exclude file', null]] as const) {
    it(`a make that finds ${name} where it checked for none writes through nothing and makes no entry`, () => {
      seed(OVERLORD);
      const { parent, wt } = linked();
      const exclude = path.join(parent, '.git', 'info', 'exclude');
      const to = target === null ? exclude : path.join(h.home, target);
      const before = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : null;
      const out = h.sh(`_plat_timeout() { local rc; shift; "$@"; rc=$?; ln -s '${to}' '${wt}/.gitignore'; return $rc; }; _profile_launch_ok ${ID} make; echo "rc=$?"`);
      expect(out.trim().split('\n').pop()).toBe('rc=1');
      expect(fs.lstatSync(path.join(wt, '.gitignore')).isSymbolicLink()).toBe(true);
      if (target !== null) expect(fs.existsSync(to)).toBe(false);
      expect(fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : null).toBe(before);
      expect(fs.existsSync(path.join(wt, 'CLAUDE.md'))).toBe(false);
    });
  }
  it('the check every move asks writes no .gitignore in a linked worktree (fix round 1 F1)', () => {
    seed(OVERLORD);
    const { wt } = linked();
    h.sh(`_profile_launch_ok ${ID}`);
    expect(fs.existsSync(path.join(wt, '.gitignore'))).toBe(false);
    expect(fs.existsSync(path.join(wt, 'CLAUDE.md'))).toBe(false);
  });
  // What stands where ccd would write its .gitignore, and why ccd refuses it: ccd's file is known by its first line alone, never
  // overwritten when that line differs, and never one git tracks (a tracked file is the project's, and a change to it is not ignored).
  const mine = (): string => `${HEAD()}\n/.gitignore\n`;
  const foreign: [string, string, { tracked?: () => string; plant?: (wt: string) => void }][] = [
    ['a project\'s .gitignore', 'its first line is not ccd\'s mark', { plant: (wt) => fs.writeFileSync(path.join(wt, '.gitignore'), 'node_modules\n') }],
    ['an empty .gitignore', 'its first line is not ccd\'s mark', { plant: (wt) => fs.writeFileSync(path.join(wt, '.gitignore'), '') }],
    ['a .gitignore whose second line is ccd\'s mark', 'its first line is not ccd\'s mark', { plant: (wt) => fs.writeFileSync(path.join(wt, '.gitignore'), `node_modules\n${mine()}`) }],
    ['a .gitignore whose first line is ccd\'s mark and a space', 'its first line is not ccd\'s mark', { plant: (wt) => fs.writeFileSync(path.join(wt, '.gitignore'), `${HEAD()} \n/.gitignore\n`) }],
    ['a .gitignore that is a link to a file that reads as ccd\'s', 'it is a link', { plant: (wt) => {
      const f = path.join(h.home, 'elsewhere-gitignore');
      fs.writeFileSync(f, mine());
      fs.symlinkSync(f, path.join(wt, '.gitignore'));
    } }],
    ['a .gitignore that is a directory', 'it is not a regular file', { plant: (wt) => fs.mkdirSync(path.join(wt, '.gitignore')) }],
    ['a tracked project .gitignore', 'its first line is not ccd\'s mark', { tracked: () => 'node_modules\n' }],
    ['a tracked .gitignore that reads as ccd\'s', 'it is tracked', { tracked: mine }],
    ['a tracked .gitignore deleted from the tree', 'it is tracked', { tracked: mine, plant: (wt) => fs.rmSync(path.join(wt, '.gitignore')) }],
  ];
  /** What stands at `f`, by kind and content, so a refusal is seen to leave it as it was. */
  const snapshot = (f: string): string => {
    const st = fs.lstatSync(f, { throwIfNoEntry: false });
    if (st === undefined) return 'absent';
    return st.isSymbolicLink() ? `link:${fs.readlinkSync(f)}` : st.isDirectory() ? 'dir' : `file:${fs.readFileSync(f, 'utf8')}`;
  };
  for (const [name, why, { tracked, plant }] of foreign) {
    it(`refuses a linked worktree holding ${name}, naming the file and why, with no pane and nothing written`, () => {
      seed(OVERLORD);
      const { parent, wt } = linked('overlord-wt', tracked?.());
      plant?.(wt);
      const target = path.join(wt, '.gitignore');
      const was = snapshot(target);
      refused(spawn('new'), `the workspace's .gitignore is not ccd's: ${why}`);
      expect(snapshot(target)).toBe(was);
      expect(fs.existsSync(path.join(wt, 'CLAUDE.md'))).toBe(false);
      expect(fs.existsSync(path.join(wt, '.claude'))).toBe(false);
      expect(parentLines(parent)).toStrictEqual([]);
    });
  }
  it('a workspace reached through a link is walked through it: a source behind the link refuses (fix round 1 F3)', () => {
    seed(OVERLORD);
    const via = path.join(h.home, 'projects', 'overlord-via');
    fs.symlinkSync(wsDir(), via);
    fs.writeFileSync(path.join(wsDir(), '.mcp.json'), '{}\n');
    h.sh(`_reg_set ${ID} workdir '${via}'`);
    refused(spawn('new'), 'a project source stands: .mcp.json');
  });
  for (const [name, wd] of [['a relative workdir', 'projects/overlord'], ['a workdir with a trailing slash', 'TRAILING']] as const) {
    it(`refuses ${name} before the walk above it (fix round 1 F4)`, () => {
      seed(OVERLORD);
      h.sh(`_reg_set ${ID} workdir '${wd === 'TRAILING' ? `${wsDir()}/` : wd}'`);
      refused(spawn('new'), 'workspace entries could not be made');
      expect(fs.existsSync(path.join(wsDir(), 'CLAUDE.md'))).toBe(false);
    });
  }
  const shapes: [string, (rows: Record<string, any>) => unknown][] = [
    ['a skill name of a bad shape', (rows) => { rows.overlord.stagedSkills = { 'Bad Name': 'overlord-skill' }; return rows; }],
    ['a skill target with a .. segment', (rows) => { rows.overlord.stagedSkills = { 'ccrc-overlord': '../overlord-skill' }; return rows; }],
    ['an absolute memory target', (rows) => { rows.overlord.memory = '/etc/passwd'; return rows; }],
    ['a memory target with a .. segment', (rows) => { rows.overlord.memory = 'lib/../../x.md'; return rows; }],
  ];
  for (const [name, edit] of shapes) {
    it(`refuses ${name} (fed through a doctored profiles file), making nothing`, () => {
      seed([['profile', 'overlord']]);
      const pre = altFile(edit);
      h.sh(`_reg_set ${ID} profiledigest '${altDigest()}'`);
      refused(spawn('new', pre), 'workspace entries could not be made');
      expect(fs.existsSync(path.join(wsDir(), 'CLAUDE.md'))).toBe(false);
      expect(fs.existsSync(path.join(wsDir(), '.claude'))).toBe(false);
    });
  }
});

describe('no field, no change (Review Focus 1)', () => {
  it('the same overlord route without profiledigest spawns as W1a does: no surface, fail-open on a missing row', () => {
    seed([['profile', 'overlord']]);
    const ok = spawn('new');
    expect(ok.status).toBe(0);
    expect(ok.lines[0]).not.toContain('--tools');
    expect(ok.lines[0]).not.toContain('CCRC_LAUNCH_PROFILE');
    const missing = spawn('new', altFile((rows) => { delete rows.overlord; return rows; }));
    expect(missing.status).toBe(0);
    expect(missing.lines).toHaveLength(1);
    expect(missing.journal).toStrictEqual([]);
    expect(missing.err).toContain('spawning without it');
  });
});

describe('the route field (Task 3)', () => {
  it('the route verb accepts a 64-hex profiledigest and refuses any other value', () => {
    seed([]);
    expect(route(`--session ${ID} --set profiledigest=${DIGEST}`).status).toBe(0);
    expect(h.reg(ID, 'profiledigest')).toBe(DIGEST);
    for (const v of ['A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), 'overlord']) {
      expect(route(`--session ${ID} --set profiledigest=${v}`).status, v).not.toBe(0);
    }
  });
  it('an empty value clears it', () => {
    seed([['profiledigest', DIGEST]]);
    expect(route(`--session ${ID} --set profiledigest=`).status).toBe(0);
    expect(fs.existsSync(path.join(h.home, '.cc-sessions', `${ID}.profiledigest`))).toBe(false);
  });
  it('_route_any does not count a row whose only fields are profile and profiledigest as routed', () => {
    seed(OVERLORD);
    expect(spawnSync('bash', ['-c', `source "${CCD}"; _route_any ${ID}`], { env: ghContainedEnv(h.home, h.env(), { systemd: true, tmux: true }), cwd: h.home }).status).toBe(1);
    h.sh(`_reg_set ${ID} effort high`);
    expect(spawnSync('bash', ['-c', `source "${CCD}"; _route_any ${ID}`], { env: ghContainedEnv(h.home, h.env(), { systemd: true, tmux: true }), cwd: h.home }).status).toBe(0);
  });
});

// The Overlord's start line (spec 2026-12-25-overlord-start-and-mail-prompts-design.md): ccd composes each launch itself, the pane
// command it composed is run, and a stand-in for the account's launcher runs the real session hook in that environment, once per
// start source. The test names no variable of the launch, so what decides the line is what ccd set. Every text is a literal.
// `must` holds what is already true today: a control that breaks fails the run by itself.
// @promise OVD-S225
it('a start ccd makes with the Overlord\'s profile reads the Overlord\'s line; every other start reads today\'s', () => {
  const broken: string[] = [];
  const must = (held: boolean, what: string): void => { if (!held) { broken.push(what); void Promise.reject(new Error(`control: ${what}`)); } };
  const OWN_FRESH = 'ccrc-role: You are the Overlord. Load the `ccrc-overlord` skill now, before anything else, and act as it says: '
    + 'read your card, then take your work from your inbox door, in its order.';
  const OWN_AGAIN = 'ccrc-role: You are still the Overlord. If the `ccrc-overlord` skill is not loaded in this context, load it now.';
  const LEAD_FRESH = 'ccrc-role: You are this project\'s coordinator from your first turn. Load the `ccrc-coordinator` skill now, before anything else, '
    + 'and act as it says. When your work belongs to a programme, read its goals and definition of done in its ledger '
    + '(`docs/superpowers/programs/<slug>.md`) before you plan or ask. Your children\'s questions and permission prompts come to you first; '
    + 'your own you work out from the programme\'s goals first; only operator-only decisions go to the operator.';
  const LEAD_AGAIN = 'ccrc-role: You are still this project\'s coordinator. If the `ccrc-coordinator` skill is not loaded in this context, load it now. '
    + 'Your children\'s questions and permission prompts come to you first; your own you work out from the programme\'s goals first; '
    + 'only operator-only decisions go to the operator.';
  const FRESH = ['startup', 'clear'];
  const SOURCES = [...FRESH, 'resume', 'fork', 'compact'];
  const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
  const pane = path.join(h.home, 'pane');
  fs.mkdirSync(path.join(pane, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(pane, 'bin', 'tmux'), `#!/bin/sh\necho 'cc-${ID}'\n`, { mode: 0o755 });
  for (const source of SOURCES) {
    fs.writeFileSync(path.join(pane, `${source}.json`), JSON.stringify({ session_id: UUID, transcript_path: path.join(pane, `${UUID}.jsonl`),
      cwd: wsDir(), hook_event_name: 'SessionStart', source, model: 'claude-model-a' }));
  }
  fs.writeFileSync(path.join(h.home, '.local', 'bin', 'claude'),
    `#!/bin/sh\nfor s in ${SOURCES.join(' ')}; do bash '${HOOK}' < '${pane}'/"$s".json > '${pane}'/"$s".out || echo "exit $?" > '${pane}'/"$s".out; done\n`, { mode: 0o755 });

  // The committed profiles plus two surfaced rows with the Overlord's own surface: another role's word, and one that only starts with its word.
  const pre = altFile((rows) => ({ ...rows, coordinator: { ...rows.overlord }, overlords: { ...rows.overlord } }));
  const digestOf = (profile: string): string => createHash('sha256')
    .update(execFileSync('jq', ['-cS', `.${profile}`, path.join(h.home, 'alt-profiles.json')], { encoding: 'utf8' })).digest('hex');
  /** The start line of each source, in `SOURCES` order: what the hook handed the session, or what it answered instead. */
  const startsOf = (profile: string, surfaced: boolean): string[] => {
    for (const f of ['profile', 'profiledigest']) fs.rmSync(path.join(h.home, '.cc-sessions', `${ID}.${f}`), { force: true });
    for (const source of SOURCES) fs.rmSync(path.join(pane, `${source}.out`), { force: true });
    fs.rmSync(wsDir(), { recursive: true, force: true });   // a surface links its own entries into the workspace: each start gets a fresh one
    seed(surfaced ? [['profile', profile], ['profiledigest', digestOf(profile)]] : [['profile', profile]]);
    const { lines, status, err } = spawn('new', pre);
    must(status === 0 && lines.length === 1, `${profile}: ccd starts one pane (${err})`);
    const line = lines[0] ?? '';
    const contained = ghContainedEnv(h.home, h.env(), { systemd: true, tmux: true, net: true });
    const r = spawnSync('sh', ['-c', line.slice(line.indexOf('cd \''))], { cwd: h.home, encoding: 'utf8',
      env: { ...contained, PATH: `${path.join(pane, 'bin')}:${contained.PATH}`, TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242' } });
    must(r.status === 0, `${profile}: the pane command runs (${r.stderr})`);
    return SOURCES.map((source) => {
      const out = fs.existsSync(path.join(pane, `${source}.out`)) ? fs.readFileSync(path.join(pane, `${source}.out`), 'utf8').trim() : 'no answer';
      if (!out.startsWith('{')) return out;
      return (JSON.parse(out) as { hookSpecificOutput?: { additionalContext: string } }).hookSpecificOutput?.additionalContext ?? 'nothing said';
    });
  };
  const today = SOURCES.map((s) => (FRESH.includes(s) ? LEAD_FRESH : LEAD_AGAIN));
  const same = (a: string[], b: string[]): boolean => a.join('\n') === b.join('\n');

  const overlord = startsOf('overlord', true);
  must(same(startsOf('coordinator', true), today), 'another profile reads today\'s lines');
  must(same(startsOf('overlords', true), today), 'a word that only starts with the Overlord\'s reads today\'s lines');
  must(same(startsOf('coordinator', false), today), 'a start with no profile word reads today\'s lines');
  must(same(startsOf('overlord', false), today), 'an Overlord started without a profile word reads today\'s lines');
  must(same(startsOf('researcher', true), SOURCES.map(() => 'nothing said')), 'a researcher is told nothing');

  expect(overlord, 'the Overlord\'s line names its own skill').toEqual(SOURCES.map((s) => (FRESH.includes(s) ? OWN_FRESH : OWN_AGAIN)));
  expect(overlord.join('\n'), 'and never the coordinator\'s').not.toContain('ccrc-coordinator');
  expect(broken, 'every other start reads what it reads today').toEqual([]);
}, 180_000);

// Section 2.2 of the same spec: the Overlord's start line gives way where every start line does. ccd composes each launch over the
// standing marker, and the pane command it composed runs the real hook on a fresh start and on a resume.
describe('the Overlord\'s start line still gives way (#5345)', () => {
  const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
  const roleLines = (mark: string | null): { fresh: string; again: string } => {
    const pane = path.join(h.home, 'pane');
    fs.mkdirSync(path.join(pane, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(pane, 'bin', 'tmux'), `#!/bin/sh\necho 'cc-${ID}'\n`, { mode: 0o755 });
    for (const source of ['startup', 'resume']) {
      fs.writeFileSync(path.join(pane, `${source}.json`), JSON.stringify({ session_id: UUID, transcript_path: path.join(pane, `${UUID}.jsonl`),
        cwd: wsDir(), hook_event_name: 'SessionStart', source, model: 'claude-model-a' }));
    }
    fs.writeFileSync(path.join(h.home, '.local', 'bin', 'claude'),
      `#!/bin/sh\nfor s in startup resume; do bash '${HOOK}' < '${pane}'/"$s".json > '${pane}'/"$s".out; echo "exit $?" >> '${pane}'/"$s".out; done\n`, { mode: 0o755 });
    seed(OVERLORD);
    if (mark !== null) {
      const f = path.join(h.home, mark);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, '1');
    }
    const { lines, status, err } = spawn('new');
    expect(status, err).toBe(0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(` CCRC_LAUNCH_PROFILE=overlord:${DIGEST} CCRC_LAUNCH_OWN_LINE=on `);
    const contained = ghContainedEnv(h.home, h.env(), { systemd: true, tmux: true, net: true });
    const r = spawnSync('sh', ['-c', lines[0]!.slice(lines[0]!.indexOf('cd \''))], { cwd: h.home, encoding: 'utf8',
      env: { ...contained, PATH: `${path.join(pane, 'bin')}:${contained.PATH}`, TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242' } });
    expect(r.status, r.stderr).toBe(0);
    const [fresh, again] = ['startup', 'resume'].map((s) => fs.readFileSync(path.join(pane, `${s}.out`), 'utf8'));
    for (const out of [fresh!, again!]) expect(out, 'the hook ran to its end').toMatch(/exit 0\n$/);
    return { fresh: fresh!, again: again! };
  };
  it('control: with no marker the same launch is told its role on both starts', () => {
    const { fresh, again } = roleLines(null);
    expect(fresh).toContain('ccrc-role: You are the Overlord.');
    expect(again).toContain('ccrc-role: You are still the Overlord.');
  }, 60_000);
  for (const [name, mark] of [['that is held', `.cc-sessions/${ID}.hold`], ['that is a child', `.cc-sessions/${ID}.child`],
    ['whose start line is switched off', '.ccrc/ccrc-card-off']] as const) {
    it(`an Overlord ${name} is told no role on either start`, () => {
      const { fresh, again } = roleLines(mark);
      expect(fresh).not.toContain('ccrc-role:');
      expect(again).not.toContain('ccrc-role:');
    }, 60_000);
  }
});
