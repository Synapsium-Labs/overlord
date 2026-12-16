// The own-lists recipe on the capture runner (Overlord own lists W1c, task 5): `captureOwnLists.ts` (the composition and the
// result's word), `captureOwnListsRun.ts` (the drive) and `captureRunner.ts`'s own-lists branch, against a FAKE build: a
// launcher whose "build" writes a transcript fixture, records SessionStart and SessionEnd through the recording file, and
// posts the typed prompt to the real stand-in model. No Claude Code build runs. The process checks read a fake `/proc` through
// the `OwnListsFs` seam, the folders through the real one. Every result the run returns is read back by the one reader
// (`readOwnListsCaptureResult`), for the build and the role asked.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { launchRowOf } from '../../shared/launchRow.js';
import {
  OWN_LISTS_ADDED_NAMES, OWN_LISTS_SWITCHES, OWN_LISTS_TMUX_MARKERS, ownListsArgvRefusal, renderLaunchRow,
} from '../../shared/ownListsLaunch.js';
import { OWN_LISTS_CHECKS, OWN_LISTS_ROLES, ownListsRecipeVersion, readOwnListsCaptureResult, type OwnListsEvidence } from '../../shared/ownListsResult.js';
import { ownListsOfTranscript } from '../../shared/ownListsTranscript.js';
import { captureEnv, capturePaths } from '../src/testbox/capture.js';
import {
  OWN_LISTS_MARK, boxLaunchDigestOf, composeOwnListsLaunch, orderedEvidence, ownListsResultOf, requestHoldsMark,
} from '../src/testbox/captureOwnLists.js';
import { nodeOwnListsFs, type OwnListsFs } from '../src/testbox/captureOwnListsChecks.js';
import { recorderPath } from '../src/testbox/captureRecord.js';
import { CaptureRunner, type CaptureLaunchSpec, type CaptureLauncher, type CaptureRun, type CaptureRunnerDeps } from '../src/testbox/captureRunner.js';
import { startStandIn } from '../src/testbox/captureStub.js';
import { mkTmp } from './tmpHelpers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, '..', '..', 'server', 'test', 'fixtures', 'start-loads', 'transcript-2.1.325-startup.jsonl');
const RECORDER = [process.execPath, '--experimental-strip-types', '--no-warnings', recorderPath()];
const BUILD = '2.1.100';
const ROLE = 'overlord';
const PID = 4242;

// ── transcripts ──────────────────────────────────────────────────────────────────────────────────────────────────

interface Shape {
  readonly skills?: readonly string[] | null;
  readonly agents?: readonly string[] | null;
  readonly builtIn?: readonly string[];
  readonly pluginTypes?: readonly string[];
  readonly marker?: boolean;
}

/** A transcript's start: the skill listing, the initial agent delta, then the first main-thread request. */
function transcriptOf(s: Shape = {}): string {
  const rows: unknown[] = [];
  if (s.skills !== null) rows.push({ type: 'attachment', isSidechain: false, attachment: { type: 'skill_listing', names: s.skills ?? ['alpha', 'beta'], isInitial: true } });
  if (s.agents !== null) {
    const agents = s.agents ?? ['Explore', 'Plan'];
    rows.push({ type: 'attachment', isSidechain: false, attachment: { type: 'agent_listing_delta', addedTypes: agents, builtInTypes: s.builtIn ?? ['Explore', 'Plan'], builtInPluginTypes: s.pluginTypes ?? [], removedTypes: [], isInitial: true } });
  }
  if (s.marker !== false) rows.push({ type: 'api-request', isSidechain: false, querySource: 'repl_main_thread' });
  return `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;
}

// ── the fake build ───────────────────────────────────────────────────────────────────────────────────────────────

interface Behaviour {
  /** The transcript files written when the prompt is typed (each: a project folder and the text); default one of {@link transcriptOf}. */
  readonly transcripts?: readonly { readonly dir: string; readonly name: string; readonly text: string }[];
  /** The build creates `<config>/plugins/x` when the prompt arrives. */
  readonly plugins?: boolean;
  /** The build never sends the request (and writes no transcript). */
  readonly noRequest?: boolean;
  /** `/exit` does nothing: the build stays alive and records no SessionEnd. */
  readonly stays?: boolean;
  /** Typing throws. */
  readonly typeThrows?: boolean;
  /** The start throws. */
  readonly startThrows?: boolean;
  /** The life read throws (the launcher cannot tell). */
  readonly lifeThrows?: boolean;
  /** The build records `SessionStart` this long after it is started, not at once: a prompt typed before it is lost (no request). */
  readonly startDelayMs?: number;
  /** The build never records `SessionStart` (it lives, and `/exit` still ends it). */
  readonly neverStarts?: boolean;
  /** The build has ended by the time the drive asks (its start program's exec failed, or it crashed). */
  readonly goneAtStart?: boolean;
  /** The prompt reaches the stand-in first on the `count_tokens` route, at once; the turn (the transcript and the `messages`
   *  request) follows this long after. */
  readonly countTokensFirst?: number;
}

interface Harness {
  readonly launcher: CaptureLauncher;
  readonly specs: CaptureLaunchSpec[];
  readonly typed: string[];
  /** What the config folder held when the build started. */
  readonly configAtStart: string[][];
  readonly spec: () => CaptureLaunchSpec | null;
}

function fakeBuild(b: Behaviour = {}): Harness {
  const specs: CaptureLaunchSpec[] = [];
  const typed: string[] = [];
  const configAtStart: string[][] = [];
  const launcher: CaptureLauncher = {
    async start(spec) {
      if (b.startThrows === true) throw new Error('the launcher refused');
      specs.push(spec);
      const env = Object.fromEntries(spec.env);
      const config = env['CLAUDE_CONFIG_DIR']!;
      configAtStart.push(readdirSync(config));
      const record = (event: string): void => appendFileSync(env['CCRC_CAPTURE_RECORDING']!, `${JSON.stringify({ kind: 'hook', event, payload: {}, status: null })}\n`);
      let started = false;
      const begin = (): void => { started = true; record('SessionStart'); };
      if (b.neverStarts === true) { /* no SessionStart, ever */ } else if (b.startDelayMs === undefined) begin();
      else setTimeout(begin, b.startDelayMs);
      let exited = b.goneAtStart === true;
      return {
        pid: PID,
        async type(text) {
          typed.push(text);
          if (b.typeThrows === true) throw new Error('tmux send-keys exited 1');
          if (text === OWN_LISTS_MARK) {
            // Before Claude Code reads input the typed text is lost: no request, no transcript.
            if (b.noRequest === true || !started) return;
            const turn = async (): Promise<void> => {
              for (const t of b.transcripts ?? [{ dir: '-work', name: 'a.jsonl', text: transcriptOf() }]) {
                mkdirSync(path.join(config, 'projects', t.dir), { recursive: true });
                writeFileSync(path.join(config, 'projects', t.dir, t.name), t.text);
              }
              if (b.plugins === true) mkdirSync(path.join(config, 'plugins', 'x'), { recursive: true });
              const r = await fetch(`${env['ANTHROPIC_BASE_URL']}/v1/messages`, {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: text }, { role: 'system', content: 'environment' }] }),
              });
              await r.text();
            };
            if (b.countTokensFirst === undefined) { await turn(); return; }
            const c = await fetch(`${env['ANTHROPIC_BASE_URL']}/v1/messages/count_tokens`, {
              method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: text }] }),
            });
            await c.text();
            setTimeout(() => { void turn().catch(() => undefined); }, b.countTokensFirst);
          } else if (text === '/exit' && b.stays !== true) {
            record('SessionEnd');
            exited = true;
          }
        },
        life: async () => { if (b.lifeThrows === true) throw new Error('cannot tell'); return exited ? 'gone' as const : 'alive' as const; },
        stop: async () => { exited = true; },
      };
    },
  };
  return { launcher, specs, typed, configAtStart, spec: () => specs[specs.length - 1] ?? null };
}

/** The checks' seam: the real folders (the real `exists` only under the capture root, so the machine's own parents never read), an
 *  empty system root, and a fake `/proc` that answers what the launcher was asked to start (or what `proc` says). */
function seamFor(root: string, sys: string, h: Harness, over: Partial<OwnListsFs> = {}): OwnListsFs {
  const real = nodeOwnListsFs(sys);
  return {
    ...real,
    exists: (p) => (p.startsWith(root) ? real.exists(p) : false),
    procArgv: () => { const s = h.spec(); return s === null ? null : [s.binary, ...s.argv]; },
    procEnv: () => { const s = h.spec(); return s === null ? null : s.env.map(([k, v]) => `${k}=${v}`); },
    ...over,
  };
}

const freshRoot = (): string => realpathSync(mkTmp('ccrc-capol-'));

interface Rig { readonly root: string; readonly h: Harness; readonly runner: CaptureRunner }

function rig(b: Behaviour = {}, over: Partial<CaptureRunnerDeps> = {}, seam: (root: string, sys: string, h: Harness) => Partial<OwnListsFs> = () => ({})): Rig {
  const root = freshRoot();
  const sys = realpathSync(mkTmp('ccrc-capol-sys-'));
  const h = fakeBuild(b);
  const runner = new CaptureRunner({
    root, tmuxBase: root, recorder: RECORDER, toolsPath: () => path.dirname(process.execPath), launcher: h.launcher,
    standIn: (reply) => startStandIn(reply === undefined ? {} : { reply }),
    stepTimeoutMs: 3_000, exitTimeoutMs: 3_000, pollMs: 20, stopWaitMs: 500, standInCloseMs: 1_000,
    ownLists: { fs: seamFor(root, sys, h, seam(root, sys, h)), processWaitMs: 200 }, ...over,
  });
  return { root, h, runner };
}

/** The run's result, read back by the one reader for the build and the role: never null. */
function read(r: CaptureRun, role: string = ROLE): NonNullable<ReturnType<typeof readOwnListsCaptureResult>> {
  expect(r.result).toBeNull();
  const back = readOwnListsCaptureResult(JSON.parse(JSON.stringify(r.ownLists)), BUILD, role);
  expect(back).not.toBeNull();
  return back!;
}

const gone = (root: string, id: string): boolean => !existsSync(capturePaths(root, id, BUILD, root).dir) && !existsSync(capturePaths(root, id, BUILD, root).tmux);
const checksOf = (es: readonly OwnListsEvidence[]): string[] => es.map((e) => e.check);

// ── the composition ──────────────────────────────────────────────────────────────────────────────────────────────

const baseEnvOf = (): readonly (readonly [string, string])[] => captureEnv(capturePaths('/srv/box', 'cap', BUILD, '/srv/box/tmp'), 41000, null);

describe('the composition of the own-lists launch (the box\'s own release, one role word)', () => {
  it('is the settings value, then the row\'s flag words, and the whole environment: the capture\'s, the switches, the row\'s', () => {
    const plan = composeOwnListsLaunch(launchRowOf(ROLE), RECORDER, baseEnvOf());
    if (!plan.ok) throw new Error(plan.detail);
    const rendered = renderLaunchRow(launchRowOf(ROLE))!;
    expect(plan.argv[0]).toBe('--settings');
    expect(plan.argv.slice(2)).toEqual(rendered.flags);
    const settings = JSON.parse(plan.argv[1]!) as Record<string, any>;
    // The row's permissions ride, with the recorder's mode; the row's hook and status line are replaced by the recorder's.
    expect(settings.permissions.deny).toEqual((rendered.settings as Record<string, any>).permissions.deny);
    expect(settings.permissions.defaultMode).toBe('default');
    expect(JSON.stringify(settings.hooks)).not.toContain('session-hook.sh');
    expect(JSON.stringify(settings.hooks)).toContain(recorderPath());
    expect(JSON.stringify(settings.statusLine)).toContain(recorderPath());
    // No single quote or control character anywhere in the argv: the one grammar passes it.
    expect(ownListsArgvRefusal(plan.argv)).toBeNull();
    const env = Object.fromEntries(plan.env);
    for (const [k, v] of [...OWN_LISTS_SWITCHES, ...rendered.env]) expect(env[k]).toBe(v);
    for (const [k, v] of baseEnvOf()) expect(env[k]).toBe(v);
    expect(plan.env.length).toBe(Object.keys(env).length);
  });

  it('the row\'s own hooks and status line are dropped, whatever events they name: only the recorder\'s ride', () => {
    const row = launchRowOf(ROLE) as Record<string, any>;
    const edited = { ...row, settings: { ...row.settings, hooks: { Zzz: [{ hooks: [{ type: 'command', command: 'row-hook' }] }] }, statusLine: { type: 'command', command: 'row-line' } } };
    const plan = composeOwnListsLaunch(edited, RECORDER, baseEnvOf());
    if (!plan.ok) throw new Error(plan.detail);
    const settings = JSON.parse(plan.argv[1]!) as Record<string, any>;
    expect(Object.keys(settings.hooks)).not.toContain('Zzz');
    expect(plan.argv[1]).not.toContain('row-hook');
    expect(plan.argv[1]).not.toContain('row-line');
  });

  it('a malformed row refuses the composition', () => {
    const plan = composeOwnListsLaunch({ ...launchRowOf(ROLE), flags: 'x' }, RECORDER, baseEnvOf());
    expect(plan.ok).toBe(false);
  });

  it('a key given twice with two values refuses the composition; an equal repeat is kept once', () => {
    const row = launchRowOf(ROLE) as Record<string, any>;
    const differ = composeOwnListsLaunch({ ...row, env: { ...row.env, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '0' } }, RECORDER, baseEnvOf());
    expect(differ.ok).toBe(false);
    if (!differ.ok) expect(differ.detail).toContain('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC');
    const same = composeOwnListsLaunch({ ...row, env: { ...row.env, CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: '1' } }, RECORDER, baseEnvOf());
    expect(same.ok).toBe(true);
    if (same.ok) expect(same.env.filter(([k]) => k === 'CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL').length).toBe(1);
    // The capture's own copy of a switch and the recipe's are equal today, so the repeat is kept once.
    const plan = composeOwnListsLaunch(launchRowOf(ROLE), RECORDER, baseEnvOf());
    if (plan.ok) expect(plan.env.filter(([k]) => k === 'DISABLE_AUTOUPDATER').length).toBe(1);
  });

  it('a name of tmux\'s markers other than TERM in the composed environment refuses it (tmux overwrites those)', () => {
    for (const marker of OWN_LISTS_TMUX_MARKERS.filter((m) => m !== 'TERM')) {
      const plan = composeOwnListsLaunch(launchRowOf(ROLE), RECORDER, [...baseEnvOf(), [marker, '/x']]);
      expect(plan.ok, marker).toBe(false);
      if (!plan.ok) expect(plan.detail).toContain(marker);
    }
    // TERM is the capture's own and is compared elsewhere (the process check), so it does not refuse.
    expect(composeOwnListsLaunch(launchRowOf(ROLE), RECORDER, baseEnvOf()).ok).toBe(true);
  });

  it('a recorder word that a double quote would not hold as one word refuses the composition', () => {
    expect(composeOwnListsLaunch(launchRowOf(ROLE), [...RECORDER, 'a b'], baseEnvOf()).ok).toBe(false);
    expect(composeOwnListsLaunch(launchRowOf(ROLE), [...RECORDER, '$HOME'], baseEnvOf()).ok).toBe(false);
  });

  it('captureEnv\'s key set plus the switches equals the recipe\'s added names plus the switches (a change to captureEnv must change the additions, so the version)', () => {
    const switches = OWN_LISTS_SWITCHES.map(([k]) => k);
    const fromEnv = new Set([...baseEnvOf().map(([k]) => k), ...switches]);
    const named = new Set([...OWN_LISTS_ADDED_NAMES, ...switches]);
    expect([...fromEnv].sort()).toEqual([...named].sort());
  });

  it('the digest the box echoes is the sha256 of the row\'s text, for every role with a surface', () => {
    for (const role of OWN_LISTS_ROLES) expect(boxLaunchDigestOf(role)).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(OWN_LISTS_ROLES.map(boxLaunchDigestOf)).size).toBe(OWN_LISTS_ROLES.length);
  });
});

describe('the wait for the first request reads the last user message', () => {
  it('holds the mark, past a trailing system message; anything off its shape is no', () => {
    expect(requestHoldsMark({ messages: [{ role: 'user', content: OWN_LISTS_MARK }, { role: 'system', content: 'x' }] })).toBe(true);
    expect(requestHoldsMark({ messages: [{ role: 'user', content: [{ type: 'text', text: `a ${OWN_LISTS_MARK}` }] }] })).toBe(true);
    expect(requestHoldsMark({ messages: [{ role: 'user', content: OWN_LISTS_MARK }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'other' }] })).toBe(false);
    expect(requestHoldsMark({ messages: 'x' })).toBe(false);
    expect(requestHoldsMark(null)).toBe(false);
  });
});

describe('the result\'s evidence', () => {
  it('holds each check at most once, in the recipe\'s order, for the checks reached', () => {
    const e = (check: OwnListsEvidence['check'], clean = true): OwnListsEvidence => ({ check, clean, detail: clean ? null : 'x' });
    const out = orderedEvidence([e('process-argv'), e('home-empty'), e('home-empty', false), e('parents')]);
    expect(checksOf(out)).toEqual(['home-empty', 'parents', 'process-argv']);
    expect(out[0]!.clean).toBe(true);
    expect(checksOf(orderedEvidence(OWN_LISTS_CHECKS.map((c) => e(c)).reverse()))).toEqual([...OWN_LISTS_CHECKS]);
  });
});

// ── the run ──────────────────────────────────────────────────────────────────────────────────────────────────────

describe('an own-lists capture of a build that lists its start', () => {
  it('answers listed with the three lists, the version, the digest and all eight checks once each, and removes its directories', async () => {
    const text = readFileSync(FIXTURE, 'utf8');
    const { runner, root, h } = rig({ transcripts: [{ dir: '-work', name: 'a.jsonl', text }] });
    const r = await runner.run('ok1', BUILD, 'own-lists', undefined, ROLE);
    expect(r.detail).toBeNull();
    const res = read(r);
    const want = ownListsOfTranscript(text);
    expect(res.word).toBe('listed');
    expect(res.detail).toBeNull();
    expect(res.skills).toEqual(want.skills);
    expect(res.agents).toEqual(want.agents);
    expect(res.builtInTypes).toEqual(want.builtInTypes);
    expect(res.skills!.length).toBeGreaterThan(0);
    expect(res.version).toBe(ownListsRecipeVersion);
    expect(res.digest).toBe(boxLaunchDigestOf(ROLE));
    expect(checksOf(res.evidence)).toEqual([...OWN_LISTS_CHECKS]);
    expect(res.evidence.every((e) => e.clean)).toBe(true);
    // One prompt, then /exit.
    expect(h.typed).toEqual([OWN_LISTS_MARK, '/exit']);
    // The config folder held `.claude.json` only when the build started: no `settings.json`.
    expect(h.configAtStart).toEqual([['.claude.json']]);
    expect(gone(root, 'ok1')).toBe(true);
  }, 60_000);

  it('hands the launcher exactly the composed argv and environment, started at the build\'s own path in the work folder', async () => {
    const { runner, root, h } = rig();
    const r = await runner.run('argv1', BUILD, 'own-lists', undefined, ROLE);
    read(r);
    const spec = h.specs[0]!;
    const p = capturePaths(root, 'argv1', BUILD, root);
    const plan = composeOwnListsLaunch(launchRowOf(ROLE), RECORDER, captureEnv(p, Number(new URL(Object.fromEntries(spec.env)['ANTHROPIC_BASE_URL']!).port), path.dirname(process.execPath)));
    if (!plan.ok) throw new Error(plan.detail);
    expect(spec.argv).toEqual(plan.argv);
    expect(spec.env).toEqual(plan.env);
    expect(spec.binary).toBe(p.buildFile);
    expect(spec.argv[0]).toBe('--settings');
    expect(spec.argv.slice(2)).toEqual(renderLaunchRow(launchRowOf(ROLE))!.flags);
  }, 60_000);

  it('the role researcher, the one row without --agents, runs end to end: its own row\'s argv and its own digest', async () => {
    const { runner, root, h } = rig();
    const r = await runner.run('res1', BUILD, 'own-lists', undefined, 'researcher');
    const res = read(r, 'researcher');
    expect(res.digest).toBe(boxLaunchDigestOf('researcher'));
    expect(res.digest).not.toBe(boxLaunchDigestOf('overlord'));
    const spec = h.specs[0]!;
    const p = capturePaths(root, 'res1', BUILD, root);
    const plan = composeOwnListsLaunch(launchRowOf('researcher'), RECORDER, captureEnv(p, Number(new URL(Object.fromEntries(spec.env)['ANTHROPIC_BASE_URL']!).port), path.dirname(process.execPath)));
    if (!plan.ok) throw new Error(plan.detail);
    expect(spec.argv).toEqual(plan.argv);
    expect(spec.argv).not.toContain('--agents');
    expect(spec.argv.slice(2)).toEqual(renderLaunchRow(launchRowOf('researcher'))!.flags);
    const other = composeOwnListsLaunch(launchRowOf('overlord'), RECORDER, captureEnv(p, Number(new URL(Object.fromEntries(spec.env)['ANTHROPIC_BASE_URL']!).port), path.dirname(process.execPath)));
    if (!other.ok) throw new Error(other.detail);
    expect(spec.argv).not.toEqual(other.argv);
  }, 60_000);

  it('no value of the submission other than the role reaches the launch: two capture ids give one spec, but for their paths and the stand-in\'s port', async () => {
    const specOf = async (id: string): Promise<string> => {
      const { runner, h, root } = rig();
      await runner.run(id, BUILD, 'own-lists', undefined, ROLE);
      return JSON.stringify(h.specs[0]).split(id).join('<id>').split(root).join('<root>').replace(/127\.0\.0\.1:\d+/g, '127.0.0.1:<port>');
    };
    const a = await specOf('idaaaaaa');
    const b = await specOf('idbbbbbb');
    expect(a).toBe(b);
    expect(a).not.toContain('idaaaaaa');
  }, 60_000);
});

describe('what the word is, in order', () => {
  it('a plugin-prefixed skill is plugin-name: no names are sent', async () => {
    const { runner } = rig({ transcripts: [{ dir: '-work', name: 'a.jsonl', text: transcriptOf({ skills: ['alpha', 'rig-plugin:beta'] }) }] });
    const res = read(await runner.run('pn1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('plugin-name');
    expect(res.skills).toBeNull();
    expect(res.agents).toBeNull();
    expect(res.builtInTypes).toBeNull();
    expect(checksOf(res.evidence)).toEqual([...OWN_LISTS_CHECKS]);
    // The name itself is never in the result.
    expect(JSON.stringify(res)).not.toContain('rig-plugin');
  }, 60_000);

  it('a non-empty builtInPluginTypes is plugin-name too', async () => {
    const { runner } = rig({ transcripts: [{ dir: '-work', name: 'a.jsonl', text: transcriptOf({ pluginTypes: ['some-plugin-agent'] }) }] });
    const res = read(await runner.run('pn2', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('plugin-name');
    expect(res.agents).toBeNull();
    expect(JSON.stringify(res)).not.toContain('some-plugin-agent');
  }, 60_000);

  it('no main-thread request marker in the transcript is unmeasured, never listed', async () => {
    const { runner } = rig({ transcripts: [{ dir: '-work', name: 'a.jsonl', text: transcriptOf({ marker: false }) }] });
    const res = read(await runner.run('um1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unmeasured');
    expect(res.skills).toBeNull();
    expect(res.detail).not.toBeNull();
  }, 60_000);

  it('two transcripts are unmeasured', async () => {
    const t = transcriptOf();
    const { runner } = rig({ transcripts: [{ dir: '-work', name: 'a.jsonl', text: t }, { dir: '-work', name: 'b.jsonl', text: t }] });
    const res = read(await runner.run('um2', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unmeasured');
    expect(res.detail).toContain('more than one');
  }, 60_000);

  it('no transcript at all (the build wrote none) is unmeasured', async () => {
    const { runner } = rig({ transcripts: [] });
    const res = read(await runner.run('um3', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unmeasured');
  }, 60_000);

  it('a list that was not read (no skill listing, no agent delta) is unmeasured, never listed', async () => {
    for (const shape of [{ skills: null }, { agents: null }] as const) {
      const { runner } = rig({ transcripts: [{ dir: '-work', name: 'a.jsonl', text: transcriptOf(shape) }] });
      const res = read(await runner.run('um4', BUILD, 'own-lists', undefined, ROLE));
      expect(res.word, JSON.stringify(shape)).toBe('unmeasured');
      expect(res.skills).toBeNull();
    }
  }, 60_000);

  it('a list the result cannot carry is unmeasured with a detail, never a listed the reader would refuse', async () => {
    const long = 'x'.repeat(129);
    const { runner } = rig({ transcripts: [{ dir: '-work', name: 'a.jsonl', text: transcriptOf({ skills: ['alpha', long] }) }] });
    const res = read(await runner.run('sd1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unmeasured');
    expect(res.detail).not.toBeNull();
    expect(res.skills).toBeNull();
  }, 60_000);

  it('a request that never comes still ends the build, and reads unmeasured', async () => {
    const { runner, h } = rig({ noRequest: true }, { stepTimeoutMs: 300 });
    const res = read(await runner.run('nr1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unmeasured');
    expect(h.typed).toEqual([OWN_LISTS_MARK, '/exit']);
  }, 60_000);

  it('the prompt is typed only after the build records SessionStart: a build that starts late still lists, and a prompt typed early would have been lost', async () => {
    const { runner, h } = rig({ startDelayMs: 400 });
    const res = read(await runner.run('ls1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('listed');
    expect(h.typed).toEqual([OWN_LISTS_MARK, '/exit']);
  }, 60_000);

  it('a build that never records SessionStart is a result, unmeasured with its own detail, the prompt never typed, and it is still asked to exit', async () => {
    const { runner, h } = rig({ neverStarts: true }, { stepTimeoutMs: 300 });
    const res = read(await runner.run('ls2', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unmeasured');
    expect(res.detail).toContain('SessionStart');
    expect(h.typed).toEqual(['/exit']);
    expect(checksOf(res.evidence)).toEqual([...OWN_LISTS_CHECKS]);
  }, 60_000);

  it('the wait for the prompt\'s request counts a messages request only: a count_tokens request that holds the prompt is not the turn', async () => {
    const { runner, h } = rig({ countTokensFirst: 300 });
    const res = read(await runner.run('ct1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('listed');
    expect(h.typed).toEqual([OWN_LISTS_MARK, '/exit']);
  }, 60_000);

  it('a build that does not end is unmeasured, with the checks before its end', async () => {
    const { runner } = rig({ stays: true }, { exitTimeoutMs: 300 });
    const res = read(await runner.run('st1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unmeasured');
    expect(checksOf(res.evidence)).toEqual(OWN_LISTS_CHECKS.filter((c) => c !== 'config-after-exit'));
  }, 60_000);
});

describe('the clean checks', () => {
  it('an entry the build creates in the config folder during the run (plugins/) is unclean after the exit, with no names sent', async () => {
    const { runner } = rig({ plugins: true });
    const res = read(await runner.run('uc1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unclean');
    expect(res.skills).toBeNull();
    expect(res.evidence.find((e) => e.check === 'config-after-exit')?.clean).toBe(false);
    expect(checksOf(res.evidence)).toEqual([...OWN_LISTS_CHECKS]);
  }, 60_000);

  it('a file planted in HOME before the launch is unclean, and nothing is launched, typed or answered but the five checks', async () => {
    const { runner, h, root } = rig({}, {}, (r) => ({
      entries(dir) {
        const real = nodeOwnListsFs('/');
        if (dir === capturePaths(r, 'pl1', BUILD, r).home) writeFileSync(path.join(dir, 'planted'), 'x');
        return real.entries(dir);
      },
    }));
    const res = read(await runner.run('pl1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unclean');
    expect(h.specs).toEqual([]);
    expect(h.typed).toEqual([]);
    expect(checksOf(res.evidence)).toEqual(['home-empty', 'config-only', 'work-folder', 'parents', 'managed-settings']);
    expect(res.evidence.find((e) => e.check === 'home-empty')?.clean).toBe(false);
    expect(gone(root, 'pl1')).toBe(true);
  }, 60_000);

  it('a build whose environment is not the composed one is unclean, and nothing is typed into it', async () => {
    const { runner, h } = rig({}, {}, (_r, _s, hh) => ({
      procEnv: () => [...hh.spec()!.env.map(([k, v]) => `${k}=${v}`), 'EXTRA_KEY=1'],
    }));
    const res = read(await runner.run('pe1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unclean');
    expect(res.evidence.find((e) => e.check === 'process-env')?.clean).toBe(false);
    expect(h.typed).toEqual([]);
    expect(checksOf(res.evidence)).toEqual(OWN_LISTS_CHECKS.filter((c) => c !== 'config-after-exit'));
  }, 60_000);

  it('a build whose command line is not the composed one is unclean', async () => {
    const { runner, h } = rig({}, {}, (_r, _s, hh) => ({ procArgv: () => [hh.spec()!.binary, ...hh.spec()!.argv, '--extra'] }));
    const res = read(await runner.run('pa1', BUILD, 'own-lists', undefined, ROLE));
    expect(res.word).toBe('unclean');
    expect(res.evidence.find((e) => e.check === 'process-argv')?.clean).toBe(false);
    expect(h.typed).toEqual([]);
  }, 60_000);
});

describe('what answers no result at all', () => {
  const none = (r: CaptureRun): void => { expect(r.result).toBeNull(); expect(r.ownLists).toBeNull(); expect(typeof r.detail).toBe('string'); };

  it('an own-lists capture with no role, a role with no launch surface, or a word that is no role launches nothing', async () => {
    const { runner, h, root } = rig();
    for (const role of [undefined, 'worker', 'nonsense', '', '../etc']) {
      const r = await runner.run('nr', BUILD, 'own-lists', undefined, role);
      none(r);
      expect(r.detail).toContain('no role this box launches');
    }
    expect(h.specs).toEqual([]);
    expect(existsSync(capturePaths(root, 'nr', BUILD, root).dir)).toBe(false);
  });

  it('a runner with no own-lists reader answers no result', async () => {
    const { runner, h } = rig({}, { ownLists: undefined });
    none(await runner.run('nd', BUILD, 'own-lists', undefined, ROLE));
    expect(h.specs).toEqual([]);
  });

  it('a composition that is refused launches nothing and answers a detail', async () => {
    const { runner, h, root } = rig({}, { recorder: [...RECORDER, 'a b'] });
    const r = await runner.run('cr', BUILD, 'own-lists', undefined, ROLE);
    none(r);
    expect(r.detail).toContain('nothing is launched');
    expect(h.specs).toEqual([]);
    expect(gone(root, 'cr')).toBe(true);
  });

  it('a build that has ended before it became the composed process (its exec failed, or it crashed) is a fault of the box, never an unclean result; one that lives and cannot be read is unclean; one the launcher cannot read is a fault', async () => {
    const unreadable = (): Partial<OwnListsFs> => ({ procArgv: () => null });
    const gone = await rig({ goneAtStart: true }, {}, unreadable).runner.run('g1', BUILD, 'own-lists', undefined, ROLE);
    none(gone);
    expect(gone.detail).toContain('ended before it became the composed process');
    const alive = await rig({}, {}, unreadable).runner.run('g2', BUILD, 'own-lists', undefined, ROLE);
    expect(read(alive).word).toBe('unclean');
    none(await rig({ lifeThrows: true }, {}, unreadable).runner.run('g3', BUILD, 'own-lists', undefined, ROLE));
  }, 60_000);

  it('a build that has gone with nothing recorded, after it became the composed process, is a fault of the box', async () => {
    const r = await rig({ goneAtStart: true, neverStarts: true }, { stepTimeoutMs: 300 }).runner.run('g4', BUILD, 'own-lists', undefined, ROLE);
    none(r);
    expect(r.detail).toContain('recorded anything');
  }, 60_000);

  it('a launcher that throws at the start, a type that fails while the build lives and a launcher that cannot tell its life are faults of the box', async () => {
    none(await rig({ startThrows: true }).runner.run('f1', BUILD, 'own-lists', undefined, ROLE));
    none(await rig({ typeThrows: true }).runner.run('f2', BUILD, 'own-lists', undefined, ROLE));
    none(await rig({ lifeThrows: true }).runner.run('f3', BUILD, 'own-lists', undefined, ROLE));
  }, 60_000);

  it('the other recipes still answer as they did (the role is ignored, no own-lists answer rides them)', async () => {
    const { runner } = rig({}, { ownLists: undefined });
    const r = await runner.run('d1', BUILD, 'delivery', 0, ROLE);
    expect(r.delivery).toBeNull();
    expect(r.ownLists).toBeUndefined();
  });
});

describe('the result assembly never answers a word the reader would refuse', () => {
  it('every word, for a clean and an unclean evidence set, reads back', () => {
    const clean = OWN_LISTS_CHECKS.map((check): OwnListsEvidence => ({ check, clean: true, detail: null }));
    const dirty = clean.map((e, i) => (i === 0 ? { ...e, clean: false, detail: 'x' } : e));
    const t = transcriptOf();
    const read1 = ownListsOfTranscript(t);
    for (const [evidence, outcome] of [
      [clean, { kind: 'read', read: read1 }], [dirty, { kind: 'read', read: read1 }], [clean, { kind: 'unread', why: 'no transcript was written' }], [dirty, { kind: 'unread', why: 'x' }],
    ] as const) {
      const r = ownListsResultOf({ build: BUILD, role: ROLE, evidence, outcome });
      expect(readOwnListsCaptureResult(JSON.parse(JSON.stringify(r)), BUILD, ROLE)).not.toBeNull();
    }
  });
});
