// ccrc-token-sync.test.ts — the fleet box's half of the box-token lifecycle
// (design 2026-10-07 §4.5, §10.1; plan Tasks B1-B2): `ccrc token sync --from
// agent` and `ccrc token probe`, run FOR REAL through `ccd/ccrc`'s dispatch
// under fixture HOMEs.
//
// Two curls. Most cases plant a RECORDING curl at `<home>/.local/bin/curl`
// (first on PATH; `ccrcContainedEnv` keeps a file already there) that keeps
// each call's argv, stdin and environment in `curl.<n>.*` and answers from
// `fixture-*` files: so "never argv, never environ" is asserted as a negative
// on what curl was really handed. One case runs the REAL curl behind the
// loopback front against an in-process listener, because only a real curl can
// prove the `-K -` data line arrives as the exact JSON body.
//
// Every value and code below is a FIXTURE built from pieces at run time, and so
// are the patterns that prove neither leaks (plan Global Constraints: tests that
// prove "never printed" build their search patterns from pieces).
import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync, rmSync,
  statSync, symlinkSync, writeFileSync, constants as fsConstants,
} from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkShortTmp, mkTmp } from './tmpHelpers.js';
import { harnessBin } from './ccdWsHelpers.js';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { assertNoRealTool } from './containedTools.js';
import { spawnSyncGroup } from './spawnGroup.js';
import {
  CLAIM_CODE_RE, NODE_FILES, TOKEN_SYNC_EXIT, TOKEN_SYNC_FROM, TOKEN_SYNC_STDERR_PREFIX, TOKEN_SYNC_SYNCED_RE,
  TOKEN_TRANSPORTS, tokenSyncSpawnArgv,
} from '../../shared/agent-protocol.js';
import {
  CLAIM_REFUSALS, FLEET_TOKEN_FILE_COMMENT, GENERATION_ID_RE, TOKEN_CLAIM_PATH, TOKEN_VALUE_RE,
} from '../../shared/box-token.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CCRC = join(REPO, 'ccd', 'ccrc');
const VERB = join(REPO, 'ccd', 'ccrc-token-sync');

// ── fixtures, from pieces ──────────────────────────────────────────────────
const VALUE = ['c0ffee', '5eed'].join('').repeat(7).slice(0, 64);     // the NEW value the claim answers
const OLD = ['0d', 'd0'].join('').repeat(16);                         // the value the file held before
const CODE = ['Qx', 'Zk_', '-9'].join('').repeat(7).slice(0, 43);      // the one-time claim code
const GEN = ['0123', '4567', '89ab', 'cdef'].join('');
const NODE_ID = '0123abcd-0000-4000-8000-000000000001';
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
/** Everything that must never appear where a person, a log or a process listing can read it. */
const SECRETS = (): string[] => [VALUE, CODE, sha(VALUE), sha(CODE), sha(`${VALUE}\n`), sha(`${CODE}\n`)];
const PREAMBLE = '# ccrc box token — do not commit, do not print.\n#\n# read by coord/token.ts\'s extractToken\n\n';

interface Run { code: number; stdout: string; stderr: string }

/** The recording curl: one numbered set of files per call, the URL its last
 *  argument, the body written to `-o`'s file, the status printed for `-w`.
 *  The claim and the proof answer from separate fixtures. */
const RECORDING_CURL = [
  '#!/usr/bin/env bash',
  'n=0; [ -f "$HOME/curl.count" ] && IFS= read -r n < "$HOME/curl.count"',
  'n=$((n + 1)); printf \'%s\\n\' "$n" > "$HOME/curl.count"',
  'printf \'%s\\n\' "$@" > "$HOME/curl.$n.argv"',
  'cat > "$HOME/curl.$n.stdin"',
  'env > "$HOME/curl.$n.env"',
  'url="${!#}"; out=""; prev=""',
  'for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done',
  'case "$url" in',
  `  *${TOKEN_CLAIM_PATH}) kind=claim ;;`,
  '  */api/ledger) kind=proof ;;',
  '  *) kind=other ;;',
  'esac',
  'if [ -f "$HOME/fixture-$kind-rc" ]; then IFS= read -r rc < "$HOME/fixture-$kind-rc"; exit "$rc"; fi',
  'body=""; [ -f "$HOME/fixture-$kind-body" ] && body="$(cat "$HOME/fixture-$kind-body")"',
  'if [ -n "$out" ] && [ "$out" != - ]; then printf \'%s\' "$body" > "$out"; else printf \'%s\' "$body"; fi',
  'status=000; [ -f "$HOME/fixture-$kind-status" ] && IFS= read -r status < "$HOME/fixture-$kind-status"',
  'printf \'%s\' "$status"',
  '',
].join('\n');

/** A fleet node as `ccrc install --role fleet` leaves one: agent.env, node-id,
 *  the token file wrapped in a comment preamble, and the recording curl. The
 *  claim answers VALUE/GEN and the proof answers 400 unless a case says not. */
function box(prefix: string, o: { url?: string; token?: string | null; secretsDir?: boolean } = {}): string {
  const home = mkTmp(prefix);
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(join(home, '.ccrc', 'agent.env'),
    `CCRC_AGENT_TOKEN=agent-bearer-fixture\nCCRC_SERVER_URL=${o.url ?? 'https://example.invalid'}\n`);
  writeFileSync(join(home, '.ccrc', 'node-id'), `${NODE_ID}\n`);
  if (o.secretsDir !== false) {
    mkdirSync(join(home, '.cc-secrets'), { recursive: true, mode: 0o700 });
    if (o.token !== null) {
      writeFileSync(join(home, '.cc-secrets', 'ccrc-mail.token'), o.token ?? `${PREAMBLE}${OLD}\n`, { mode: 0o600 });
    }
  }
  writeFileSync(join(harnessBin(home), 'curl'), RECORDING_CURL, { mode: 0o755 });
  claimAnswers(home, 200, JSON.stringify({ ok: true, value: VALUE, generation: GEN }));
  proofAnswers(home, 400);
  return home;
}
const claimAnswers = (home: string, status: number, body: string): void => {
  writeFileSync(join(home, 'fixture-claim-status'), `${status}\n`);
  writeFileSync(join(home, 'fixture-claim-body'), body);
};
const proofAnswers = (home: string, status: number): void => {
  writeFileSync(join(home, 'fixture-proof-status'), `${status}\n`);
  writeFileSync(join(home, 'fixture-proof-body'), '{"ok":false,"error":"bad-request"}');
};

/** The real `ccd/ccrc`, as the agent's spawn reaches it, under an explicit
 *  `umask 022`. The 0600 modes of the files the verb leaves come from `mktemp` (which creates 0600 whatever the umask),
 *  so this run does NOT prove the verb's own `umask 077`; that guard is pinned by the static check in 'set +x first,
 *  umask 077' below (the verb's second statement). */
function runToken(home: string, args: string[], input: string, extra: NodeJS.ProcessEnv = {}, o: { timeout?: number } = {}): Run {
  const env = { ...ccrcContainedEnv(home, process.env, { managers: true, curl: 'poison' }), ...extra };
  assertNoRealTool(env, home);
  const r = spawnSyncGroup('bash', ['-c', 'umask 022; exec bash "$0" "$@"', CCRC, 'token', ...args],
    { encoding: 'utf8', env, input, ...(o.timeout === undefined ? {} : { timeout: o.timeout }) });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
const sync = (home: string, input = `${CODE}\n`, extra: NodeJS.ProcessEnv = {}): Run =>
  runToken(home, ['sync', '--from', 'agent'], input, extra);

const read = (p: string): string => (existsSync(p) ? readFileSync(p, 'utf8') : '');
const tokenFile = (home: string): string => join(home, '.cc-secrets', 'ccrc-mail.token');
const genFile = (home: string): string => join(home, '.ccrc', NODE_FILES.tokenGeneration);
const reportOf = (home: string): Record<string, unknown> | null => {
  const t = read(join(home, '.ccrc', 'token-sync.json'));
  return t === '' ? null : JSON.parse(t) as Record<string, unknown>;
};
const calls = (home: string): number => Number(read(join(home, 'curl.count')).trim() || '0');
const callArgv = (home: string, n: number): string[] => read(join(home, `curl.${n}.argv`)).split('\n').filter(Boolean);
const callStdin = (home: string, n: number): string => read(join(home, `curl.${n}.stdin`));
const temps = (home: string): string[] => ['.cc-secrets', '.ccrc'].flatMap((d) =>
  existsSync(join(home, d)) ? readdirSync(join(home, d)).filter((n) => n.startsWith('.ccrc-token-sync.')) : []);

/** The agent's mapping (plan Task A2): exit code TOKEN_SYNC_EXIT[w] AND a first
 *  stderr line starting with the prefix, the word and a colon. */
function expectRefusal(r: Run, word: keyof typeof TOKEN_SYNC_EXIT): void {
  expect(r.code, r.stderr).toBe(TOKEN_SYNC_EXIT[word]);
  expect(r.stderr.split('\n')[0]!.startsWith(`${TOKEN_SYNC_STDERR_PREFIX}${word}:`), r.stderr).toBe(true);
  expect(r.stdout).toBe('');
}
/** No secret in any text a person or a process listing can read. */
function expectNoSecret(home: string, r: Run): void {
  const texts: Array<[string, string]> = [['stdout', r.stdout], ['stderr', r.stderr],
    ['token-sync.json', read(join(home, '.ccrc', 'token-sync.json'))]];
  // Every regular file the verb may have left in ~/.ccrc (the report, the generation record, a stray temp) is
  // readable by a doctor, a backup and a person: none may hold a secret.
  for (const name of existsSync(join(home, '.ccrc')) ? readdirSync(join(home, '.ccrc')) : []) {
    const f = join(home, '.ccrc', name);
    if (lstatSync(f).isFile()) texts.push([`~/.ccrc/${name}`, read(f)]);
  }
  for (let n = 1; n <= calls(home); n++) {
    texts.push([`curl.${n}.argv`, read(join(home, `curl.${n}.argv`))], [`curl.${n}.env`, read(join(home, `curl.${n}.env`))]);
  }
  for (const [where, text] of texts) {
    for (const s of SECRETS()) expect(text.includes(s), `a secret reached ${where}`).toBe(false);
  }
}

describe('ccrc token sync: the synced path (spec §4.5, Figure 4)', () => {
  it('claims, writes the file with its preamble kept, records the generation, proves it, reports, and prints exactly one line', () => {
    const home = box('tok-sync-ok-');
    const r = sync(home);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toBe(`synced ${GEN} https\n`);
    expect(TOKEN_SYNC_SYNCED_RE.test(r.stdout.trimEnd())).toBe(true);
    // The token file: the preamble verbatim, then the one new value line, 0600 from birth.
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${VALUE}\n`);
    expect(statSync(tokenFile(home)).mode & 0o777).toBe(0o600);
    expect(read(genFile(home))).toBe(`${GEN}\n`);
    expect(statSync(genFile(home)).mode & 0o777).toBe(0o600);
    const rep = reportOf(home)!;
    expect(rep).toEqual({ v: 1, at: expect.any(Number), result: 'synced', generation: GEN, transport: 'https', proof: 'proved' });
    expect(read(join(home, '.ccrc', 'token-sync.json'))).toMatch(new RegExp(`^\\{"v":1,"at":\\d+,"result":"synced","generation":"${GEN}","transport":"https","proof":"proved"\\}\\n$`));
    expect(statSync(join(home, '.ccrc', 'token-sync.json')).mode & 0o777).toBe(0o600);
    // Two calls: the claim, then the proof.
    expect(calls(home)).toBe(2);
    const claim = callArgv(home, 1);
    expect(claim.at(-1)).toBe(`https://example.invalid${TOKEN_CLAIM_PATH}`);
    expect(claim.join(' ')).toMatch(/-K - /);
    expect(claim.join(' ')).toMatch(/--max-filesize 4096 --max-time 15 /);
    expect(callStdin(home, 1)).toBe(`data = "{\\"code\\":\\"${CODE}\\",\\"nodeId\\":\\"${NODE_ID}\\"}"\n`);
    const proof = callArgv(home, 2);
    expect(proof.at(-1)).toBe('https://example.invalid/api/ledger');
    expect(proof.join(' ')).toMatch(/-K - /);
    expect(proof.join(' ')).toMatch(/--max-time 15 /);
    expect(callStdin(home, 2)).toBe(`header = "x-ccrc-mail-token: ${VALUE}"\n`);
    expect(temps(home)).toEqual([]);
    expectNoSecret(home, r);
  });

  it('a ws:// address rotates over http:// and the report records transport http — never refused (R2)', () => {
    const home = box('tok-sync-ws-', { url: 'ws://example.invalid:7788/' });
    const r = sync(home);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toBe(`synced ${GEN} http\n`);
    expect(callArgv(home, 1).at(-1)).toBe(`http://example.invalid:7788${TOKEN_CLAIM_PATH}`);
    expect(reportOf(home)!['transport']).toBe('http');
  });

  it('a wss:// address becomes https://', () => {
    const home = box('tok-sync-wss-', { url: 'wss://example.invalid' });
    const r = sync(home);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toBe(`synced ${GEN} https\n`);
    expect(callArgv(home, 1).at(-1)).toBe(`https://example.invalid${TOKEN_CLAIM_PATH}`);
  });

  it('no token file before: the fixed comment line, then the value; an absent ~/.cc-secrets is made 0700', () => {
    const home = box('tok-sync-fresh-', { secretsDir: false });
    const r = sync(home);
    expect(r.code, r.stderr).toBe(0);
    expect(read(tokenFile(home))).toBe(`${FLEET_TOKEN_FILE_COMMENT}\n${VALUE}\n`);
    expect(statSync(join(home, '.cc-secrets')).mode & 0o777).toBe(0o700);
  });

  it('an existing ~/.cc-secrets keeps its mode, and its other files are untouched', () => {
    const home = box('tok-sync-keepmode-');
    chmodSync(join(home, '.cc-secrets'), 0o750);
    writeFileSync(join(home, '.cc-secrets', 'lane.secret'), 'operator lane secret\n', { mode: 0o600 });
    const r = sync(home);
    expect(r.code, r.stderr).toBe(0);
    expect(statSync(join(home, '.cc-secrets')).mode & 0o777).toBe(0o750);
    expect(read(join(home, '.cc-secrets', 'lane.secret'))).toBe('operator lane secret\n');
  });

  it('a token file of a bare value line keeps no preamble and gains none', () => {
    const home = box('tok-sync-bare-', { token: `${OLD}\n` });
    expect(sync(home).code).toBe(0);
    expect(read(tokenFile(home))).toBe(`${VALUE}\n`);
  });

  it('stale temps a killed run left in ~/.cc-secrets and ~/.ccrc are swept; nothing else is', () => {
    const home = box('tok-sync-sweep-');
    writeFileSync(join(home, '.cc-secrets', '.ccrc-token-sync.AAAAAA'), 'killed run\n', { mode: 0o600 });
    writeFileSync(join(home, '.ccrc', '.ccrc-token-sync.BBBBBB'), 'killed run\n', { mode: 0o600 });
    writeFileSync(join(home, '.cc-secrets', '.other-tool.tmp'), 'not ours\n', { mode: 0o600 });
    const r = sync(home);
    expect(r.code, r.stderr).toBe(0);
    expect(temps(home)).toEqual([]);
    expect(existsSync(join(home, '.cc-secrets', '.other-tool.tmp'))).toBe(true);
  });
});

describe('ccrc token sync: refusals — each word, its exit code, and what it leaves', () => {
  it('bad-code: a code of the wrong shape is refused before any network call, and reported', () => {
    for (const input of ['short\n', `${CODE}=\n`, `${CODE.slice(0, 42)}!\n`, '\n', '']) {
      const home = box('tok-sync-badcode-');
      const r = sync(home, input);
      expectRefusal(r, 'bad-code');
      expect(calls(home), JSON.stringify(input)).toBe(0);
      expect(reportOf(home)!['result']).toBe('bad-code');
      expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
      expectNoSecret(home, r);
    }
  });

  it('bad-code: a second line on stdin is refused — one line, then EOF', () => {
    const home = box('tok-sync-twolines-');
    expectRefusal(sync(home, `${CODE}\n${CODE}\n`), 'bad-code');
    expect(calls(home)).toBe(0);
  });

  it('stale-client: a ccrc-api that puts the token on its argv refuses the sync before the claim', () => {
    const home = box('tok-sync-stale-');
    writeFileSync(join(harnessBin(home), 'ccrc-api'),
      '#!/usr/bin/env bash\ncurl -sS -m 30 -X "$method" -H "x-ccrc-mail-token: $TOKEN" "$url"\n', { mode: 0o755 });
    const r = sync(home);
    expectRefusal(r, 'stale-client');
    expect(calls(home)).toBe(0);
    expect(reportOf(home)!['result']).toBe('stale-client');
    expectNoSecret(home, r);
  });

  it('stale-client passes: no client, the shipped wave-13 client, and a link to it', () => {
    for (const plant of ['none', 'copy', 'link'] as const) {
      const home = box(`tok-sync-client-${plant}-`);
      const dest = join(harnessBin(home), 'ccrc-api');
      if (plant === 'copy') writeFileSync(dest, readFileSync(join(REPO, 'ccd', 'ccrc-api')), { mode: 0o755 });
      if (plant === 'link') symlinkSync(join(REPO, 'ccd', 'ccrc-api'), dest);
      const r = sync(home);
      expect(r.code, `${plant}: ${r.stderr}`).toBe(0);
    }
  });

  it('code-used: a 410 code-used claim answer; the old file is byte-equal and no generation is recorded', () => {
    const home = box('tok-sync-used-');
    claimAnswers(home, 410, '{"ok":false,"error":"code-used"}');
    const r = sync(home);
    expectRefusal(r, 'code-used');
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
    expect(existsSync(genFile(home))).toBe(false);
    expect(calls(home)).toBe(1);
    expectNoSecret(home, r);
  });

  it('claim-refused: every other non-200 (410 code-expired, 403, 404, 429, 503) and a claim with no answer', () => {
    const cases: Array<[number, string]> = [[410, 'code-expired'], [403, 'wrong-node'], [404, 'no-claim'],
      [429, 'rate-limited'], [503, 'unavailable']];
    for (const [status, word] of cases) {
      const home = box(`tok-sync-refused-${status}-`);
      claimAnswers(home, status, JSON.stringify({ ok: false, error: word }));
      const r = sync(home);
      expectRefusal(r, 'claim-refused');
      expect(r.stderr).toContain(`answered ${status} ${word}`);
      expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
      expectNoSecret(home, r);
    }
    const home = box('tok-sync-norc-');
    writeFileSync(join(home, 'fixture-claim-rc'), '7\n');
    const norc = sync(home);
    expectRefusal(norc, 'claim-refused');
    expectNoSecret(home, norc);
  });

  it('claim-refused: a 200 whose answer is not exactly {ok, 64-hex value, 16-hex generation} writes nothing', () => {
    const bad = [
      { ok: true, value: VALUE.toUpperCase(), generation: GEN },
      { ok: true, value: VALUE.slice(1), generation: GEN },
      { ok: true, value: VALUE, generation: GEN.slice(1) },
      { ok: true, value: VALUE, generation: GEN, extra: 1 },
      { ok: 'true', value: VALUE, generation: GEN },
      { value: VALUE, generation: GEN },
    ];
    for (const body of [...bad.map((b) => JSON.stringify(b)), 'not json', '']) {
      const home = box('tok-sync-shape-');
      claimAnswers(home, 200, body);
      const r = sync(home);
      expectRefusal(r, 'claim-refused');
      expect(read(tokenFile(home)), body).toBe(`${PREAMBLE}${OLD}\n`);
      expect(existsSync(genFile(home))).toBe(false);
      expect(temps(home)).toEqual([]);
      // The refused answer carried a value (or a near-miss of one): none of it is echoed.
      expectNoSecret(home, r);
    }
  });

  it('write-failed: a token path that is not a regular file is left as it was, and nothing is renamed', () => {
    const home = box('tok-sync-notfile-', { token: null });
    const elsewhere = join(home, 'elsewhere.token');
    writeFileSync(elsewhere, `${OLD}\n`, { mode: 0o600 });
    symlinkSync(elsewhere, tokenFile(home));
    const r = sync(home);
    expectRefusal(r, 'write-failed');
    expect(lstatSync(tokenFile(home)).isSymbolicLink()).toBe(true);
    expect(read(elsewhere)).toBe(`${OLD}\n`);
    expect(existsSync(genFile(home))).toBe(false);
    expect(temps(home)).toEqual([]);
    expectNoSecret(home, r);
  });

  it('write-failed: the token file written but the generation record not — its own sentence, the new value kept, no secret printed', () => {
    const home = box('tok-sync-genfail-');
    mkdirSync(genFile(home));   // a directory where the record belongs: the rename refuses
    const r = sync(home);
    expectRefusal(r, 'write-failed');
    expect(r.stderr.split('\n')[0]).toContain('the token file was written, but ~/.ccrc/box-token-generation could not be');
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${VALUE}\n`);
    expect(calls(home)).toBe(1);
    expect(temps(home)).toEqual([]);
    expectNoSecret(home, r);
  });

  it('write-failed: a ~/.cc-secrets the verb cannot write refuses before the claim — nothing is claimed', () => {
    const home = box('tok-sync-ro-');
    chmodSync(join(home, '.cc-secrets'), 0o500);
    try {
      const r = sync(home);
      expectRefusal(r, 'write-failed');
      expect(calls(home)).toBe(0);
      expectNoSecret(home, r);
    } finally {
      chmodSync(join(home, '.cc-secrets'), 0o700);
    }
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
  });

  it('proof words: 401 is proof-failed, 501 and a timeout are proof-unmeasured — never folded together', () => {
    const home401 = box('tok-sync-p401-');
    proofAnswers(home401, 401);
    expectRefusal(sync(home401), 'proof-failed');
    expect(reportOf(home401)).toMatchObject({ result: 'proof-failed', generation: GEN, proof: 'proof-failed' });
    // The file already holds the new value: the server accepts it (spec §6).
    expect(read(tokenFile(home401))).toBe(`${PREAMBLE}${VALUE}\n`);

    const home501 = box('tok-sync-p501-');
    proofAnswers(home501, 501);
    expectRefusal(sync(home501), 'proof-unmeasured');
    expect(reportOf(home501)).toMatchObject({ result: 'proof-unmeasured', proof: 'proof-unmeasured' });

    const homeTo = box('tok-sync-ptimeout-');
    writeFileSync(join(homeTo, 'fixture-proof-rc'), '28\n');
    expectRefusal(sync(homeTo), 'proof-unmeasured');
  });

  // R-f (row 1): the proof's one accepted status is exactly 400, and 401 and 400 are the only two it names. Every other
  // status is proof-unmeasured. A guard widened to admit a neighbour of either (a 5xx other than 501, or a 4xx other than
  // 401) is a refusal read as a proof, so each neighbour is a row of its own.
  it.each([500, 502, 503])('proof words: a %i proof answer is proof-unmeasured, never proved', (status) => {
    const home = box(`tok-sync-p${status}-`);
    proofAnswers(home, status);
    const r = sync(home);
    expectRefusal(r, 'proof-unmeasured');
    expect(reportOf(home)).toMatchObject({ result: 'proof-unmeasured', generation: GEN, proof: 'proof-unmeasured' });
    expectNoSecret(home, r);
  });

  it.each([403, 404, 429])('proof words: a %i proof answer is proof-unmeasured, never proved', (status) => {
    const home = box(`tok-sync-p${status}-`);
    proofAnswers(home, status);
    const r = sync(home);
    expectRefusal(r, 'proof-unmeasured');
    expect(reportOf(home)).toMatchObject({ result: 'proof-unmeasured', generation: GEN, proof: 'proof-unmeasured' });
    expectNoSecret(home, r);
  });

  // R-f (row 3): the code's shape. The shell's regex admits exactly 43 base64url characters, and the writer's two
  // fullmatch calls admit a value and a generation with nothing after the last hex digit (`$` alone would let a
  // trailing newline through, which is what `re.match` does).
  it('bad-code: a 44-character code, and a 43-character code with an = in it, are refused before any call', () => {
    for (const input of [`${CODE}A\n`, `${CODE.slice(0, 42)}=\n`, `${CODE}${CODE}\n`]) {
      const home = box('tok-sync-codeshape-');
      const r = sync(home, input);
      expectRefusal(r, 'bad-code');
      expect(calls(home), JSON.stringify(input)).toBe(0);
      expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
      expectNoSecret(home, r);
    }
  });

  it('claim-refused: a value that ends in a newline writes nothing', () => {
    const home = box('tok-sync-valnl-');
    claimAnswers(home, 200, JSON.stringify({ ok: true, value: `${VALUE}\n`, generation: GEN }));
    const r = sync(home);
    expectRefusal(r, 'claim-refused');
    expect(r.stderr).toContain('the value is not 64 lowercase hex');
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
    expect(existsSync(genFile(home))).toBe(false);
    expect(temps(home)).toEqual([]);
    expectNoSecret(home, r);
  });

  it('claim-refused: a generation that ends in a newline writes nothing', () => {
    const home = box('tok-sync-gennl-');
    claimAnswers(home, 200, JSON.stringify({ ok: true, value: VALUE, generation: `${GEN}\n` }));
    const r = sync(home);
    expectRefusal(r, 'claim-refused');
    expect(r.stderr).toContain('the generation is not 16 lowercase hex');
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
    expect(existsSync(genFile(home))).toBe(false);
    expect(temps(home)).toEqual([]);
    expectNoSecret(home, r);
  });

  // R-f (row 5): the writer reads one byte past its cap so that an over-cap answer is told from one that fits. An answer
  // that is valid JSON with the right shape, padded past the cap with spaces, still parses when read in full, so only the
  // length check refuses it. (`f.read(cap + 1)` becoming `f.read()` changes only the memory the read can take, and no test
  // can see that.)
  it('claim-refused: an otherwise valid answer padded past 4096 bytes is refused as over the cap, and nothing is written', () => {
    const home = box('tok-sync-overcap-');
    const answer = JSON.stringify({ ok: true, value: VALUE, generation: GEN });
    const padded = answer + ' '.repeat(4200 - answer.length);
    expect(Buffer.byteLength(padded)).toBe(4200);
    claimAnswers(home, 200, padded);
    const r = sync(home);
    expectRefusal(r, 'claim-refused');
    expect(r.stderr).toContain('over 4096 bytes');
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
    expect(existsSync(genFile(home))).toBe(false);
    expect(temps(home)).toEqual([]);
    expectNoSecret(home, r);
  });

  // R-f (row 6): the destination is judged by lstat, then as a regular file. A dangling link is not "absent" (lexists, not
  // exists), and a FIFO is neither a link nor a regular file (a read of one blocks until a writer opens it).
  it('write-failed: a dangling symlink at the token path is refused and left as it was', () => {
    const home = box('tok-sync-dangling-', { token: null });
    const target = join(home, 'nowhere.token');
    symlinkSync(target, tokenFile(home));
    const r = sync(home);
    expectRefusal(r, 'write-failed');
    expect(lstatSync(tokenFile(home)).isSymbolicLink()).toBe(true);
    expect(readlinkSync(tokenFile(home))).toBe(target);
    expect(existsSync(target)).toBe(false);
    expect(existsSync(genFile(home))).toBe(false);
    expect(temps(home)).toEqual([]);
    expectNoSecret(home, r);
  });

  it('write-failed: a FIFO at the token path is refused and left as it was, and no reader is left blocked', () => {
    const home = box('tok-sync-fifo-', { token: null });
    const fifo = tokenFile(home);
    const made = spawnSync('mkfifo', [fifo], { encoding: 'utf8' });
    expect(made.status, made.stderr).toBe(0);
    const before = lstatSync(fifo);
    // `runToken` is synchronous and returns only when every holder of its stderr has exited, and a writer body that opens
    // the FIFO for reading (the mutant) is blocked until a writer shows up, so a `finally` after the call would not run
    // until the verb ends or the `timeout` fires; the timeout kills the verb's whole process group, the forked python
    // included. So the unblock is a helper started BEFORE the call.
    // It sleeps, then opens the FIFO with O_WRONLY|O_NONBLOCK and closes it, which frees a reader blocked on it and, with
    // no reader, throws ENXIO (ignored). It ends on its own, and the `finally` kills it by its recorded PID if it has not.
    const helper = spawn('python3', ['-I', '-c', [
      'import os, sys, time',
      'time.sleep(3)',
      'try:',
      '    os.close(os.open(sys.argv[1], os.O_WRONLY | os.O_NONBLOCK))',
      'except OSError:',
      '    pass',
    ].join('\n'), fifo], { stdio: 'ignore' });
    try {
      const r = runToken(home, ['sync', '--from', 'agent'], `${CODE}\n`, {}, { timeout: 10000 });
      expectRefusal(r, 'write-failed');
      expect(lstatSync(fifo).isFIFO()).toBe(true);
      expect(lstatSync(fifo).ino).toBe(before.ino);
      expect(existsSync(genFile(home))).toBe(false);
      expect(temps(home)).toEqual([]);
      expectNoSecret(home, r);
    } finally {
      helper.kill();
      // The same release from this side, for a reader still blocked when the helper was killed (ENXIO when there is none).
      try { closeSync(openSync(fifo, fsConstants.O_WRONLY | fsConstants.O_NONBLOCK)); } catch { /* no reader */ }
    }
  }, 30000);

  // R-f (row 7): the 410 is half of the code-used pair. The same word under any other status is an ordinary refusal.
  it('claim-refused: a code-used answer under a status other than 410 is not code-used', () => {
    const home = box('tok-sync-409-');
    claimAnswers(home, 409, '{"ok":false,"error":"code-used"}');
    const r = sync(home);
    expectRefusal(r, 'claim-refused');
    expect(r.stderr).toContain('answered 409 code-used');
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${OLD}\n`);
    expect(existsSync(genFile(home))).toBe(false);
    expectNoSecret(home, r);
  });

  it('no refusal path prints a secret, and every one leaves no temp', () => {
    const home = box('tok-sync-nosecret-');
    proofAnswers(home, 401);
    const r = sync(home);
    expectRefusal(r, 'proof-failed');
    expectNoSecret(home, r);
    expect(temps(home)).toEqual([]);
  });
});

// ── 4555: a refusal that wrote nothing keeps the generation this box held ───────────────────────────────────────────
// A refusal rewrites ~/.ccrc/token-sync.json with `"generation":null`, so once the token file and the generation file are
// gone the last trace of a value this box held is gone too. 4555: a run that wrote no value (R_GEN empty) carries the
// generation the box holds in an optional `held` key, read in bash from the generation file, else the previous report's
// `generation`, else its `held`. Everything the agent reads stays byte for byte: the synced report, the stdout line, every
// exit code and every first stderr line. The rows that hold what must not change are green before the fix; their reds are
// measured under the mutants of the commit message.
describe('ccrc token sync: a refusal that wrote nothing keeps the generation this box held (4555)', () => {
  const itNonRoot = process.getuid && process.getuid() === 0 ? it.skip : it;
  const REP = (h: string): string => join(h, '.ccrc', 'token-sync.json');
  const rep = (h: string): string => read(REP(h));
  let OTHER = randomBytes(8).toString('hex');
  while (OTHER === GEN) OTHER = randomBytes(8).toString('hex');
  const BAD_CODE_LINE = `${TOKEN_SYNC_STDERR_PREFIX}bad-code: the code on stdin is not 43 base64url characters; nothing was claimed\n`;
  const SYNCED_REPORT = `{"v":1,"at":1,"result":"synced","generation":"${GEN}","transport":"https","proof":"proved"}\n`;

  /** The FIFO idiom of the token-path row, timed: a helper started BEFORE the call frees a reader blocked on the FIFO after
   *  5 s (an O_WRONLY|O_NONBLOCK open and close; ENXIO with no reader is ignored). A verb that never opens the FIFO returns
   *  in well under a second, and one that blocks on it returns only after the helper has freed it. */
  function withFifo(fifo: string, run: () => void): number {
    const helper = spawn('python3', ['-I', '-c', [
      'import os, sys, time',
      'time.sleep(5)',
      'try:',
      '    os.close(os.open(sys.argv[1], os.O_WRONLY | os.O_NONBLOCK))',
      'except OSError:',
      '    pass',
    ].join('\n'), fifo], { stdio: 'ignore' });
    const t0 = Date.now();
    try {
      run();
      return Date.now() - t0;
    } finally {
      helper.kill();
      try { closeSync(openSync(fifo, fsConstants.O_WRONLY | fsConstants.O_NONBLOCK)); } catch { /* no reader */ }
    }
  }
  const syncTimed = (home: string): Run =>
    runToken(home, ['sync', '--from', 'agent'], 'short\n', {}, { timeout: 15000 });
  const mkfifo = (p: string): void => {
    const made = spawnSync('mkfifo', [p], { encoding: 'utf8' });
    expect(made.status, made.stderr).toBe(0);
  };

  it('R1 bad-code after a sync: the report keeps the generation as held, and stderr is the one line it always was', () => {
    const home = box('tok-held-badcode-');
    expect(sync(home).code).toBe(0);
    const r = sync(home, 'short\n');
    expectRefusal(r, 'bad-code');
    expect(r.stderr).toBe(BAD_CODE_LINE);
    expect(reportOf(home)).toEqual({ v: 1, at: expect.any(Number), result: 'bad-code', generation: null, transport: null, proof: null, held: GEN });
    expect(read(tokenFile(home))).toBe(`${PREAMBLE}${VALUE}\n`);
    expect(read(genFile(home))).toBe(`${GEN}\n`);
    expectNoSecret(home, r);
  });

  interface Case { word: keyof typeof TOKEN_SYNC_EXIT; plant: (home: string) => void; stderr: string; nonRoot?: true }
  const CASES: Case[] = [
    {
      word: 'stale-client',
      plant: (home) => writeFileSync(join(harnessBin(home), 'ccrc-api'),
        '#!/usr/bin/env bash\ncurl -sS -m 30 -X "$method" -H "x-ccrc-mail-token: $TOKEN" "$url"\n', { mode: 0o755 }),
      stderr: `${TOKEN_SYNC_STDERR_PREFIX}stale-client: ~/.local/bin/ccrc-api cannot be shown to keep the box token off its argv (an install before wave 13, or a file this verb cannot read); replace it before a sync — nothing was claimed\n`,
    },
    {
      word: 'claim-refused',
      plant: (home) => claimAnswers(home, 403, '{"ok":false,"error":"wrong-node"}'),
      stderr: `${TOKEN_SYNC_STDERR_PREFIX}claim-refused: the claim door answered 403 wrong-node\n`,
    },
    {
      word: 'code-used',
      plant: (home) => claimAnswers(home, 410, '{"ok":false,"error":"code-used"}'),
      stderr: `${TOKEN_SYNC_STDERR_PREFIX}code-used: the claim door answered 410 code-used: someone claimed this code first\n`,
    },
    {
      word: 'write-failed',
      plant: (home) => chmodSync(join(home, '.cc-secrets'), 0o500),
      stderr: `${TOKEN_SYNC_STDERR_PREFIX}write-failed: no temp file could be made in ~/.cc-secrets; nothing was claimed\n`,
      nonRoot: true,
    },
  ];
  for (const c of CASES) {
    (c.nonRoot ? itNonRoot : it)(`R2 ${c.word} after a sync keeps the held generation; the same refusal on a fresh box carries none, with the identical exit, stderr and empty stdout`, () => {
      const synced = box(`tok-held-${c.word}-`);
      const fresh = box(`tok-held-fresh-${c.word}-`);
      expect(sync(synced).code).toBe(0);
      try {
        c.plant(synced);
        c.plant(fresh);
        const rs = sync(synced);
        const rf = sync(fresh);
        for (const r of [rs, rf]) {
          expectRefusal(r, c.word);
          expect(r.stderr).toBe(c.stderr);
          expect(r.stdout).toBe('');
        }
        expect(rs.code).toBe(rf.code);
        const fr = reportOf(fresh)!;
        expect(fr).toEqual({ v: 1, at: expect.any(Number), result: c.word, generation: null, transport: fr['transport'], proof: null });
        expect('held' in fr).toBe(false);
        expect(reportOf(synced)).toEqual({ v: 1, at: expect.any(Number), result: c.word, generation: null, transport: fr['transport'], proof: null, held: GEN });
        expectNoSecret(synced, rs);
        expectNoSecret(fresh, rf);
      } finally {
        for (const h of [synced, fresh]) { try { chmodSync(join(h, '.cc-secrets'), 0o700); } catch { /* not planted */ } }
      }
    });
  }

  it('R3 the generation file lost, then a refusal: held comes from the previous report\'s generation', () => {
    const home = box('tok-held-genlost-');
    expect(sync(home).code).toBe(0);
    rmSync(genFile(home));
    const r = sync(home, 'short\n');
    expectRefusal(r, 'bad-code');
    expect(reportOf(home)).toMatchObject({ result: 'bad-code', generation: null, held: GEN });
  });

  it('R4 a chain: the second refusal carries the held the first refusal wrote', () => {
    const home = box('tok-held-chain-');
    expect(sync(home).code).toBe(0);
    expect(reportOf(home)).toMatchObject({ result: 'synced', generation: GEN });
    expectRefusal(sync(home, 'short\n'), 'bad-code');
    expect(reportOf(home)).toMatchObject({ generation: null, held: GEN });
    rmSync(genFile(home));
    const r = sync(home, 'short\n');
    expectRefusal(r, 'bad-code');
    expect(reportOf(home)).toEqual({ v: 1, at: expect.any(Number), result: 'bad-code', generation: null, transport: null, proof: null, held: GEN });
  });

  it('R4b precedence: the generation file outranks the report', () => {
    const home = box('tok-held-prec-');
    expect(sync(home).code).toBe(0);
    writeFileSync(genFile(home), `${OTHER}\n`, { mode: 0o600 });
    const r = sync(home, 'short\n');
    expectRefusal(r, 'bad-code');
    expect(reportOf(home)).toMatchObject({ held: OTHER });
    expect(rep(home)).not.toContain(GEN);
  });

  it('R5 a fresh box carries nothing, byte for byte', () => {
    const a = box('tok-held-fresh5-');
    expectRefusal(sync(a, 'short\n'), 'bad-code');
    expect(rep(a)).toMatch(/^\{"v":1,"at":\d+,"result":"bad-code","generation":null,"transport":null,"proof":null\}\n$/);
    const b = box('tok-held-fresh5b-');
    claimAnswers(b, 403, '{"ok":false,"error":"wrong-node"}');
    expectRefusal(sync(b), 'claim-refused');
    expect(rep(b)).toMatch(/^\{"v":1,"at":\d+,"result":"claim-refused","generation":null,"transport":"https","proof":null\}\n$/);
  });

  it('R6 a refusal after the write carries its own generation and no held', () => {
    const home = box('tok-held-after-');
    expect(sync(home).code).toBe(0);
    proofAnswers(home, 401);
    const r = sync(home);
    expectRefusal(r, 'proof-failed');
    expect(reportOf(home)).toEqual({ v: 1, at: expect.any(Number), result: 'proof-failed', generation: GEN, transport: 'https', proof: 'proof-failed' });

    // The generation write blocked on a box that already synced: the previous report carries a generation, and still no held.
    const home2 = box('tok-held-after2-');
    expect(sync(home2).code).toBe(0);
    rmSync(genFile(home2));
    mkdirSync(genFile(home2));
    const r2 = sync(home2);
    expectRefusal(r2, 'write-failed');
    const rp = reportOf(home2)!;
    expect(rp['generation']).toBe(GEN);
    expect('held' in rp).toBe(false);
  });

  it('R7 a synced run after a refusal that carried held is byte for byte the synced report', () => {
    const home = box('tok-held-resync-');
    expect(sync(home).code).toBe(0);
    expectRefusal(sync(home, 'short\n'), 'bad-code');
    const r = sync(home);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toBe(`synced ${GEN} https\n`);
    expect(rep(home)).toMatch(new RegExp(`^\\{"v":1,"at":\\d+,"result":"synced","generation":"${GEN}","transport":"https","proof":"proved"\\}\\n$`));
  });

  describe('R8 what is not read as held at the generation path', () => {
    it('a generation file that is not 16 hex', () => {
      const home = box('tok-held-genxyz-');
      writeFileSync(genFile(home), 'xyz\n', { mode: 0o600 });
      expectRefusal(sync(home, 'short\n'), 'bad-code');
      expect('held' in reportOf(home)!).toBe(false);
    });

    it('a symlink to a regular file holding a generation is never followed', () => {
      const home = box('tok-held-genlink-');
      const target = join(home, 'elsewhere.gen');
      writeFileSync(target, `${GEN}\n`, { mode: 0o600 });
      symlinkSync(target, genFile(home));
      expectRefusal(sync(home, 'short\n'), 'bad-code');
      expect('held' in reportOf(home)!).toBe(false);
      expect(read(target)).toBe(`${GEN}\n`);
      expect(lstatSync(genFile(home)).isSymbolicLink()).toBe(true);
    });

    it('a FIFO is never opened', () => {
      const home = box('tok-held-genfifo-');
      mkfifo(genFile(home));
      const before = lstatSync(genFile(home));
      let r: Run | undefined;
      const ms = withFifo(genFile(home), () => { r = syncTimed(home); });
      expectRefusal(r!, 'bad-code');
      expect(ms).toBeLessThan(4000);
      expect(lstatSync(genFile(home)).isFIFO()).toBe(true);
      expect(lstatSync(genFile(home)).ino).toBe(before.ino);
      expect('held' in reportOf(home)!).toBe(false);
    }, 30000);
  });

  describe('R8r what is not read as held at the report path', () => {
    it('a symlink to a synced report is never followed, and its target is untouched', () => {
      const home = box('tok-held-replink-');
      const target = join(home, 'elsewhere.json');
      writeFileSync(target, SYNCED_REPORT, { mode: 0o600 });
      symlinkSync(target, REP(home));
      expectRefusal(sync(home, 'short\n'), 'bad-code');
      expect('held' in reportOf(home)!).toBe(false);
      expect(read(target)).toBe(SYNCED_REPORT);
      expect(lstatSync(REP(home)).isSymbolicLink()).toBe(false);
    });

    it('a FIFO is never opened, and the rename replaces it with the refusal\'s report', () => {
      const home = box('tok-held-repfifo-');
      mkfifo(REP(home));
      let r: Run | undefined;
      const ms = withFifo(REP(home), () => { r = syncTimed(home); });
      expectRefusal(r!, 'bad-code');
      expect(ms).toBeLessThan(4000);
      expect(lstatSync(REP(home)).isFile()).toBe(true);
      expect('held' in reportOf(home)!).toBe(false);
    }, 30000);
  });

  itNonRoot('R9 an unreadable generation file is skipped silently: exactly the one stderr line it always was', () => {
    const home = box('tok-held-genperm-');
    expect(sync(home).code).toBe(0);
    chmodSync(genFile(home), 0o000);
    try {
      const r = sync(home, 'short\n');
      expectRefusal(r, 'bad-code');
      expect(r.stderr).toBe(BAD_CODE_LINE);
    } finally {
      chmodSync(genFile(home), 0o600);
    }
  });

  itNonRoot('R9 an unreadable generation file does not hide the previous report: held comes from the report', () => {
    const home = box('tok-held-genperm2-');
    expect(sync(home).code).toBe(0);
    chmodSync(genFile(home), 0o000);
    try {
      expectRefusal(sync(home, 'short\n'), 'bad-code');
      expect(reportOf(home)).toMatchObject({ result: 'bad-code', generation: null, held: GEN });
    } finally {
      chmodSync(genFile(home), 0o600);
    }
  });

  itNonRoot('R9r an unreadable report is skipped silently: one stderr line, and no held (nothing readable held a generation)', () => {
    const home = box('tok-held-repperm-');
    expect(sync(home).code).toBe(0);
    rmSync(genFile(home));
    const old = lstatSync(REP(home)).ino;
    chmodSync(REP(home), 0o000);
    try {
      const r = sync(home, 'short\n');
      expectRefusal(r, 'bad-code');
      expect(r.stderr).toBe(BAD_CODE_LINE);
      expect('held' in reportOf(home)!).toBe(false);
    } finally {
      if (lstatSync(REP(home)).ino === old) chmodSync(REP(home), 0o600);
    }
  });

  // R10, the writer and the reader together (review 391 F2): the real verb syncs, then refuses; the token and generation
  // files are lost; doctor's own check reads the report the verb wrote and says FAIL, not the never-handed PASS or a WARN.
  it('review 391 F2 end to end: the real verb syncs, refuses, the token and generation files are lost, and doctor reads FAIL (4555)', () => {
    const home = box('tok-held-e2e-');
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=fleet\nCCRC_FLEET=local\n', { mode: 0o600 });
    expect(sync(home).code).toBe(0);
    expectRefusal(sync(home, 'short\n'), 'bad-code');
    rmSync(tokenFile(home));
    rmSync(genFile(home));
    const bin = join(home, 'bt-bin');
    mkdirSync(bin, { recursive: true });
    mkdirSync(join(home, 'tmp'), { recursive: true });
    for (const n of ['python3', 'stat']) {
      const found = spawnSync('bash', ['-c', `command -v ${n}`], { encoding: 'utf8' }).stdout.trim();
      expect(found, `this box has no ${n}`).not.toBe('');
      symlinkSync(found, join(bin, n));
    }
    const bashPath = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
    const q = (x: string): string => `'${x.replace(/'/g, `'\\''`)}'`;
    const script = ['set -uo pipefail', `. ${q(CCRC)}`, `. ${q(join(REPO, 'ccd', 'ccrc-doctor-checks'))}`, '_check_box-token'].join('\n');
    const d = spawnSync(bashPath, ['-c', script], {
      encoding: 'utf8', env: { HOME: home, PATH: bin, LC_ALL: 'C', TMPDIR: join(home, 'tmp') },
    });
    const out = d.stdout ?? '';
    expect(out).toMatch(/^FAIL box-token: fleet: fleet-token-absent — /);
    expect(out.split('\n')[0]).toContain('fleet: sync:bad-code — ');
    expect(out).not.toContain('no value has been handed to this box yet');
    expect(d.status).toBe(1);
    for (const x of [out, d.stderr ?? '']) expect(x.includes(VALUE)).toBe(false);
  });
});

describe('ccrc token sync: set +x first, umask 077, and the environment exits', () => {
  it('an inherited xtrace (SHELLOPTS=xtrace) prints neither the code nor the value — set +x is the first statement', () => {
    const home = box('tok-sync-xtrace-');
    const r = sync(home, `${CODE}\n`, { SHELLOPTS: 'xtrace' });
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr, 'xtrace reached the run at all').toMatch(/^\+/m);
    expectNoSecret(home, r);
    const lines = readFileSync(VERB, 'utf8').split('\n').filter((l) => l.trim() !== '' && !l.trimStart().startsWith('#'));
    expect(lines[0]).toMatch(/^set \+x\b/);
    expect(lines[1]).toBe('umask 077');
  });

  // Review of B1: an inherited allexport (an exported SHELLOPTS=allexport) turns every plain
  // assignment into an export, so `code` and `tok` reached curl's ENVIRONMENT. The option is cleared in the
  // same first statement as xtrace, before any assignment.
  it('an inherited allexport (SHELLOPTS=allexport) puts neither the code nor the value in curl\'s environment', () => {
    const home = box('tok-sync-allexport-');
    const r = sync(home, `${CODE}\n`, { SHELLOPTS: 'allexport' });
    expect(r.code, r.stderr).toBe(0);
    expect(calls(home)).toBe(2);
    // The hunt is not vacuous: the value really was sent, on stdin.
    expect(callStdin(home, 2)).toContain(VALUE);
    expectNoSecret(home, r);
    for (const n of [1, 2]) expect(read(join(home, `curl.${n}.env`)), `curl.${n}.env`).not.toMatch(/^(code|tok)=/m);
  });

  it('a code or tok already EXPORTED by the caller does not carry the secret into curl\'s environment either', () => {
    const home = box('tok-sync-preexport-');
    const r = sync(home, `${CODE}\n`, { code: 'inherited', tok: 'inherited' });
    expect(r.code, r.stderr).toBe(0);
    expectNoSecret(home, r);
    for (const n of [1, 2]) expect(read(join(home, `curl.${n}.env`)), `curl.${n}.env`).not.toMatch(/^(code|tok)=/m);
  });

  it('the first statement clears xtrace AND allexport', () => {
    const lines = readFileSync(VERB, 'utf8').split('\n').filter((l) => l.trim() !== '' && !l.trimStart().startsWith('#'));
    expect(lines[0]).toMatch(/^set \+x \+a\b/);
  });

  it('exit 1 with no report: no agent.env, no CCRC_SERVER_URL, a non-http address, no node id', () => {
    const plant: Array<[string, (h: string) => void]> = [
      ['no agent.env', (h) => { writeFileSync(join(h, '.ccrc', 'agent.env'), ''); chmodSync(join(h, '.ccrc', 'agent.env'), 0o000); }],
      ['no CCRC_SERVER_URL', (h) => writeFileSync(join(h, '.ccrc', 'agent.env'), 'CCRC_AGENT_TOKEN=x\n')],
      ['an ftp address', (h) => writeFileSync(join(h, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=ftp://example.invalid\n')],
      ['no node id', (h) => writeFileSync(join(h, '.ccrc', 'node-id'), 'not-a-uuid\n')],
    ];
    for (const [what, f] of plant) {
      const home = box('tok-sync-env-');
      f(home);
      const r = sync(home);
      expect(r.code, `${what}: ${r.stderr}`).toBe(1);
      expect(calls(home), what).toBe(0);
      expect(reportOf(home), what).toBeNull();
    }
  });

  it('usage is exit 2: no subverb, an unknown subverb, no --from, a --from word other than agent', () => {
    for (const args of [[], ['nope'], ['sync'], ['sync', '--from'], ['sync', '--from', 'pwa'], ['sync', '--from', 'agent', 'x']]) {
      const home = box('tok-sync-usage-');
      const r = runToken(home, args, `${CODE}\n`);
      expect(r.code, args.join(' ')).toBe(2);
      expect(calls(home)).toBe(0);
    }
  });
});

describe('ccrc token sync: the argument words are matched, not skipped', () => {
  // R-f (row 8): `--from` is compared as a word. With only the value checked, `--form agent` would read as `--from agent`.
  it('usage is exit 2 with no call: a first argument that is not --from, though its value is agent', () => {
    for (const args of [['sync', '--form', 'agent'], ['sync', '-from', 'agent'], ['sync', 'agent', 'agent']]) {
      const home = box('tok-sync-fromword-');
      const r = runToken(home, args, `${CODE}\n`);
      expect(r.code, `${args.join(' ')}: ${r.stderr}`).toBe(2);
      expect(calls(home), args.join(' ')).toBe(0);
      expect(reportOf(home), args.join(' ')).toBeNull();
    }
  });
});

describe('ccrc token sync: the real curl, against a listener on loopback', () => {
  it('the claim body arrives as exactly {"code","nodeId"} JSON, and the proof carries the new value as its header', async () => {
    const home = box('tok-sync-real-', { url: 'http://placeholder.invalid' });
    // The real curl behind the loopback front (containedTools.ts), not the recorder.
    rmRecorder(home);
    const seen: Array<{ method: string; url: string; type: string; token: string; body: string }> = [];
    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      let body = '';
      req.on('data', (c: Buffer) => { body += c.toString('utf8'); });
      req.on('end', () => {
        seen.push({ method: req.method ?? '', url: req.url ?? '', type: String(req.headers['content-type'] ?? ''),
          token: String(req.headers['x-ccrc-mail-token'] ?? ''), body });
        if (req.url === TOKEN_CLAIM_PATH) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true, value: VALUE, generation: GEN }));
        } else {
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end('{"ok":false,"error":"bad-request"}');
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as AddressInfo).port;
    try {
      writeFileSync(join(home, '.ccrc', 'agent.env'), `CCRC_SERVER_URL=http://127.0.0.1:${port}\n`);
      writeFileSync(join(home, 'curl-allow-ports'), `${port}\n`);
      const env = ccrcContainedEnv(home, process.env, { managers: true, curl: 'loopback' });
      assertNoRealTool(env, home);
      // ASYNC: the listener is in this process, and a synchronous spawn would block its event loop.
      const r = await new Promise<Run>((resolve) => {
        const child = spawn('bash', [CCRC, 'token', 'sync', '--from', 'agent'], { env });
        let stdout = ''; let stderr = '';
        child.stdout.on('data', (c: Buffer) => { stdout += c.toString('utf8'); });
        child.stderr.on('data', (c: Buffer) => { stderr += c.toString('utf8'); });
        child.stdin.end(`${CODE}\n`);
        child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }));
      });
      expect(r.code, r.stderr).toBe(0);
      expect(r.stdout).toBe(`synced ${GEN} http\n`);
      expect(read(join(home, 'curl-poison')), 'the loopback front refused a call').toBe('');
      expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual([`POST ${TOKEN_CLAIM_PATH}`, 'GET /api/ledger']);
      expect(seen[0]!.type).toBe('application/json');
      expect(JSON.parse(seen[0]!.body)).toEqual({ code: CODE, nodeId: NODE_ID });
      expect(seen[0]!.body).toBe(JSON.stringify({ code: CODE, nodeId: NODE_ID }));
      expect(seen[1]!.token).toBe(VALUE);
      expect(read(tokenFile(home))).toBe(`${PREAMBLE}${VALUE}\n`);
    } finally {
      await new Promise<void>((r) => { server.close(() => r()); });
    }
  });
});

/** The recorder is planted by `box`; the real-curl case wants the loopback front in its place. */
function rmRecorder(home: string): void {
  rmSync(join(harnessBin(home), 'curl'), { force: true });
}

describe('ccrc token sync: the shell spellings agree with L0 (plan Global Constraints, single definition)', () => {
  /** Read per case, never at collection: a missing file reds each case by name instead of the whole file. */
  const verb = (): string => readFileSync(VERB, 'utf8');
  /** The value of a top-level `NAME='…'` or `NAME="…"` assignment, which must appear exactly once. */
  const assigned = (text: string, name: string): string => {
    const all = [...text.matchAll(new RegExp(`^${name}=(?:'([^']*)'|"([^"]*)")$`, 'gm'))];
    expect(all.length, `${name}= is assigned ${all.length} times in ccd/ccrc-token-sync`).toBe(1);
    return all[0]![1] ?? all[0]![2]!;
  };
  /** `_ts_exit`'s case table as word -> code. */
  const exitTable = (text: string): Record<string, number> => {
    const body = /^_ts_exit\(\) \{\n([\s\S]*?)\n\}$/m.exec(text);
    expect(body, 'ccd/ccrc-token-sync has no _ts_exit() { … }').not.toBeNull();
    return Object.fromEntries([...body![1]!.matchAll(/^\s+([a-z-]+)\) echo (\d+) ;;$/gm)].map((m) => [m[1]!, Number(m[2])]));
  };

  it('the exit table is TOKEN_SYNC_EXIT, both directions', () => {
    expect(exitTable(verb())).toEqual({ ...TOKEN_SYNC_EXIT });
  });

  it('CONTROL: the table reader sees a moved code and a missing word', () => {
    const src = verb();
    expect(exitTable(src.replace('code-used) echo 22 ;;', 'code-used) echo 27 ;;'))).not.toEqual({ ...TOKEN_SYNC_EXIT });
    expect(exitTable(src.replace(/^\s+stale-client\) echo 26 ;;\n/m, ''))).not.toEqual({ ...TOKEN_SYNC_EXIT });
  });

  it('the prefix, the three shapes, the claim path, the --from word, the comment line and the generation file', () => {
    const src = verb();
    expect(assigned(src, 'TS_PREFIX')).toBe(TOKEN_SYNC_STDERR_PREFIX);
    expect(assigned(src, 'CODE_RE')).toBe(CLAIM_CODE_RE.source);
    expect(assigned(src, 'GEN_RE')).toBe(GENERATION_ID_RE.source);
    expect(assigned(src, 'VALUE_RE')).toBe(TOKEN_VALUE_RE.source);
    expect(assigned(src, 'CLAIM_PATH')).toBe(TOKEN_CLAIM_PATH);
    expect(assigned(src, 'FROM_WORD')).toBe(TOKEN_SYNC_FROM);
    expect(assigned(src, 'FLEET_COMMENT')).toBe(FLEET_TOKEN_FILE_COMMENT);
    expect(assigned(src, 'GEN_FILE')).toBe(`$HOME/.ccrc/${NODE_FILES.tokenGeneration}`);
  });

  // Plan assembly (review): A1 says this scan holds the verb's synced line to TOKEN_SYNC_SYNCED_RE. One printf, and the
  // shell's own generation shape and transport words rebuild the L0 regex's source exactly.
  it('the one synced line is TOKEN_SYNC_SYNCED_RE, rebuilt from GEN_RE and the transport words', () => {
    const src = verb();
    const printfs = src.split('\n').filter((l) => /printf 'synced /.test(l));
    expect(printfs.map((l) => l.trim())).toEqual([`printf 'synced %s %s\\n' "$R_GEN" "$R_TRANSPORT"`]);
    const gen = assigned(src, 'GEN_RE').replace(/^\^/, '').replace(/\$$/, '');
    const words = [...new Set([...src.matchAll(/\bR_TRANSPORT=(\w+)/g)].map((m) => m[1]))].sort();
    expect(words).toEqual([...TOKEN_TRANSPORTS].sort());
    expect(`^synced (${gen}) (${[...TOKEN_TRANSPORTS].join('|')})$`).toBe(TOKEN_SYNC_SYNCED_RE.source);
  });

  it('the claim door\'s refusal word is spelled once, at file scope, and is a CLAIM_REFUSALS word', () => {
    const src = verb();
    const spelled = assigned(src, 'CLAIM_USED');
    expect([...CLAIM_REFUSALS]).toContain(spelled);
    expect(spelled).toBe('code-used');
    // Beyond that one assignment, the literal survives only as the verb's OWN word (the exit table's key and the
    // `_ts_refuse` call that names it); the comparison with the door's answer and the sentence use the variable.
    const code = src.split('\n').filter((l) => !l.trimStart().startsWith('#'));
    const stray = code.filter((l) => l.includes('code-used'))
      .filter((l) => !/^CLAIM_USED=/.test(l) && !/^\s+code-used\) echo 22 ;;$/.test(l) && !/^\s*&& _ts_refuse code-used "/.test(l));
    expect(stray).toEqual([]);
    expect(code.some((l) => l.includes('"$word" = "$CLAIM_USED"')), 'the door\'s answer is compared with $CLAIM_USED').toBe(true);
  });

  it('every stderr prefix is "$TS_PREFIX" — the sync prefix is spelled once, at file scope', () => {
    const code = verb().split('\n').filter((l) => !l.trimStart().startsWith('#'));
    const literal = code.filter((l) => l.includes(TOKEN_SYNC_STDERR_PREFIX) && !/^TS_PREFIX=/.test(l));
    expect(literal).toEqual([]);
    expect(code.filter((l) => l.includes('$TS_PREFIX')).length).toBeGreaterThanOrEqual(3);
  });

  it('every python3 runs isolated (-I): no cwd or user site on sys.path, no PYTHON* variable read', () => {
    const code = verb().split('\n').filter((l) => !l.trimStart().startsWith('#'));
    expect(code.filter((l) => /\bpython3 -c\b/.test(l))).toEqual([]);
    expect(code.filter((l) => /\bpython3 -I -c\b/.test(l)).length).toBe(3);
    // And no spelling that takes another route to the interpreter (a bare `python3 "$x"`, `python3 -m`, `python3 -`).
    expect(code.filter((l) => /\bpython3 (?!-I -c\b)(?!>\/dev\/null)(?![a-z])/.test(l) && !/command -v python3/.test(l))).toEqual([]);
  });

  it('the held generation is read in bash: _ts_held and _ts_report name no python3, and the verb still has three python3 -I -c lines (4555)', () => {
    const src = verb();
    const held = /^_ts_held\(\) \{\n([\s\S]*?)\n\}$/m.exec(src);
    const report = /^_ts_report\(\) \{\n([\s\S]*?)\n\}$/m.exec(src);
    expect(held, 'ccd/ccrc-token-sync has no _ts_held() { … }').not.toBeNull();
    expect(report, 'ccd/ccrc-token-sync has no _ts_report() { … }').not.toBeNull();
    // `_ts_report` reaches python only through `_ts_rename`, which existed before 4555.
    expect(held![1]).not.toMatch(/python3/);
    expect(report![1]).not.toMatch(/python3/);
    // The shape is derived from GEN_RE (pinned to L0 above), never spelled again.
    expect(held![1]).toContain('$GEN_RE');
    expect(held![1]).not.toContain('{16}');
    const code = src.split('\n').filter((l) => !l.trimStart().startsWith('#'));
    expect(code.filter((l) => /\bpython3 -I -c\b/.test(l)).length).toBe(3);
  });

  it('the agent\'s frozen argv is the verb this file answers', () => {
    expect([...tokenSyncSpawnArgv()]).toEqual(['token', 'sync', '--from', assigned(verb(), 'FROM_WORD')]);
    expect(readFileSync(CCRC, 'utf8')).toMatch(/^\s+token\)\s+cmd_token "\$@" ;;$/m);
  });
});

// ── F2: the fleet file's atomic, fsynced write is pinned by what the writer DOES ───────────────────────────────────
// The spec names this file as the pin for the temp-then-rename write, the file fsync and the directory fsync. A text
// scan of the verb cannot red when a call is removed from the python body, so this runs the verb's OWN writer body
// (`_TS_WRITE_PY`, extracted verbatim) under `python3 -I` through a recording wrapper that logs every `os.open`,
// builtin `open`, `os.fsync` and `os.rename`/`os.replace` the body makes, then judges the log: the destination is never
// opened for writing, the temp beside it is written and fsynced BEFORE the rename onto the destination, and the
// destination's own directory (not the cwd) is fsynced AFTER it. The wrapper replaces nothing in the body; `-I` is kept.
describe('ccrc token sync: the fleet file write is temp-then-rename, file-fsynced and directory-fsynced (F2, spec §4.5)', () => {
  const WRAPPER = [
    'import builtins, json, os, sys',
    'real_open, real_fsync, real_rename, real_replace, real_write = os.open, os.fsync, os.rename, os.replace, os.write',
    'bopen = builtins.open',
    'log, fds = [], {}',
    'logf, bodyf = sys.argv[1], sys.argv[2]',
    'with bopen(bodyf, "r") as f: body = f.read()',
    'sys.argv = ["-c"] + sys.argv[3:]',
    'def wr(flags): return bool(flags & (os.O_WRONLY | os.O_RDWR | os.O_TRUNC | os.O_CREAT | os.O_APPEND))',
    'def o(p, flags, *a, **k):',
    '    fd = real_open(p, flags, *a, **k); fds[fd] = os.path.abspath(os.fspath(p))',
    '    log.append({"k": "open", "p": fds[fd], "w": wr(flags)}); return fd',
    'def bo(p, mode="r", *a, **k):',
    '    if isinstance(p, (str, bytes, os.PathLike)):',
    '        log.append({"k": "bopen", "p": os.path.abspath(os.fspath(p)), "w": any(c in mode for c in "wax+")})',
    '    return bopen(p, mode, *a, **k)',
    'def fs(fd):',
    '    log.append({"k": "fsync", "p": fds.get(fd if isinstance(fd, int) else fd.fileno(), "?")}); return real_fsync(fd)',
    'def wt(fd, data):',
    '    log.append({"k": "write", "p": fds.get(fd, "?")}); return real_write(fd, data)',
    'def rn(a, b, *x, **k):',
    '    log.append({"k": "rename", "a": os.path.abspath(os.fspath(a)), "b": os.path.abspath(os.fspath(b))}); return real_rename(a, b, *x, **k)',
    'def rp(a, b, *x, **k):',
    '    log.append({"k": "rename", "a": os.path.abspath(os.fspath(a)), "b": os.path.abspath(os.fspath(b))}); return real_replace(a, b, *x, **k)',
    'os.open, os.fsync, os.write, os.rename, os.replace, builtins.open = o, fs, wt, rn, rp, bo',
    'try:',
    '    exec(compile(body, "<writer>", "exec"), {"__name__": "__main__"})',
    'finally:',
    '    with bopen(logf, "w") as f: json.dump(log, f)',
    '',
  ].join('\n');

  /** The writer body, exactly as the shell single-quotes it. */
  const writerBody = (): string => {
    const m = /^_TS_WRITE_PY='\n([\s\S]*?)\n'$/m.exec(readFileSync(VERB, 'utf8'));
    expect(m, 'ccd/ccrc-token-sync has no _TS_WRITE_PY=\'…\' block').not.toBeNull();
    return m![1]!;
  };

  interface WriterLog { k: string; p?: string; a?: string; b?: string; w?: boolean }
  /** Run a writer body on a fixture claim answer; return what it did and its verdict. */
  // `existing` is written to the destination (mode 0600) before the run, the live box's path, and `preIno` is its inode
  // as it stood then. `tmpDir` is a directory NAME made under the run's own dir, and the temp goes there, not beside
  // the destination.
  function runWriter(body: string, o: { existing?: string; tmpDir?: string } = {}): {
    events: WriterLog[]; dir: string; dest: string; tmp: string; preIno: number | null; stdout: string; stderr: string;
  } {
    const dir = mkTmp('tok-writer-');
    const secrets = join(dir, 'secrets'); const cwd = join(dir, 'cwd');
    mkdirSync(secrets, { mode: 0o700 }); mkdirSync(cwd);
    const dest = join(secrets, 'ccrc-mail.token');
    let tmpHome = secrets;
    if (o.tmpDir !== undefined) { tmpHome = join(dir, o.tmpDir); mkdirSync(tmpHome, { mode: 0o700 }); }
    const tmp = join(tmpHome, '.ccrc-token-sync.AAAAAA');
    writeFileSync(tmp, '', { mode: 0o600 });
    let preIno: number | null = null;
    if (o.existing !== undefined) { writeFileSync(dest, o.existing, { mode: 0o600 }); preIno = statSync(dest).ino; }
    writeFileSync(join(dir, 'answer.json'), JSON.stringify({ ok: true, value: VALUE, generation: GEN }));
    writeFileSync(join(dir, 'wrapper.py'), WRAPPER); writeFileSync(join(dir, 'body.py'), body);
    // cwd is NOT the destination's directory, so a directory fsync aimed at the cwd is distinguishable.
    const r = spawnSync('python3', ['-I', join(dir, 'wrapper.py'), join(dir, 'log.json'), join(dir, 'body.py'),
      join(dir, 'answer.json'), dest, tmp, FLEET_TOKEN_FILE_COMMENT, TOKEN_VALUE_RE.source, GENERATION_ID_RE.source, '4096'],
    { encoding: 'utf8', cwd });
    const events = JSON.parse(readFileSync(join(dir, 'log.json'), 'utf8')) as WriterLog[];
    return { events, dir, dest, tmp, preIno, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  }

  /** Every way the log departs from: write+fsync the temp, rename it onto dest, fsync dest's directory. */
  function violations(w: { events: WriterLog[]; dest: string; tmp: string }): string[] {
    const { events: ev, dest, tmp } = w; const dir = path.dirname(dest); const bad: string[] = [];
    if (path.dirname(tmp) !== dir) bad.push('fixture: the temp is not beside the destination');
    if (ev.some((e) => (e.k === 'open' || e.k === 'bopen') && e.w && e.p === dest)) bad.push('the destination is opened for writing in place');
    const opened = ev.findIndex((e) => e.k === 'open' && e.w && e.p === tmp);
    if (opened < 0) bad.push('the temp beside the destination is never opened for writing');
    const renamed = ev.findIndex((e) => e.k === 'rename' && e.a === tmp && e.b === dest);
    if (renamed < 0) bad.push('the temp is never renamed onto the destination');
    const fileSynced = ev.findIndex((e) => e.k === 'fsync' && e.p === tmp);
    if (fileSynced < 0) bad.push('the temp file is never fsynced');
    else {
      if (renamed >= 0 && fileSynced > renamed) bad.push('the temp file is fsynced only after the rename');
      const lastWrite = ev.reduce((n, e, i) => (e.k === 'write' && e.p === tmp ? i : n), -1);
      if (lastWrite < 0) bad.push('the temp file is never written with os.write');
      else if (lastWrite > fileSynced) bad.push('the temp file is written after its fsync');
    }
    const dirSynced = ev.findIndex((e) => e.k === 'fsync' && e.p === dir);
    if (dirSynced < 0) bad.push('the destination\'s directory is never fsynced');
    else if (renamed >= 0 && dirSynced < renamed) bad.push('the destination\'s directory is fsynced before the rename');
    return bad;
  }

  it('the real writer body: temp opened and fsynced, renamed onto the destination, then the destination\'s directory fsynced', () => {
    const w = runWriter(writerBody());
    expect(w.stdout, w.stderr).toBe(`ok ${GEN}\n`);
    expect(violations(w)).toEqual([]);
    expect(readFileSync(w.dest, 'utf8')).toBe(`${FLEET_TOKEN_FILE_COMMENT}\n${VALUE}\n`);
    // The verb hands this very body to the isolated interpreter (so the body judged is the body that runs).
    expect(readFileSync(VERB, 'utf8')).toContain('python3 -I -c "$_TS_WRITE_PY" "$T_RESP" "$TOKEN_FILE" "$T_TOKEN"');
  });

  // R1 (review 365): `runWriter` used to create the temp and never the destination, so the writer's existing-destination
  // branch (the one that keeps the preamble) never ran under the wrapper, and a writer that rewrote the old file in place
  // read green. An existing destination is exactly the live box's path.
  const EXISTING = '# a note kept from the operator\n' + FLEET_TOKEN_FILE_COMMENT + '\n' + OLD + '\n';
  it('an existing destination (a preamble plus the old value) is replaced by rename, never rewritten in place (R1, review 365)', () => {
    const w = runWriter(writerBody(), { existing: EXISTING });
    expect(w.stdout, w.stderr).toBe(`ok ${GEN}\n`);
    expect.soft(violations(w)).toEqual([]);
    expect.soft(statSync(w.dest).ino).not.toBe(w.preIno);   // a rename gives the destination a new inode
    const after = readFileSync(w.dest, 'utf8');
    expect(after).toBe('# a note kept from the operator\n' + FLEET_TOKEN_FILE_COMMENT + '\n' + VALUE + '\n');
    expect(after).not.toContain(OLD);
  });

  it('a temp that is not beside the destination is refused, and the destination is unchanged', () => {
    const w = runWriter(writerBody(), { existing: EXISTING, tmpDir: 'elsewhere' });
    expect(w.stdout, w.stderr).toBe('fail the temp file is not beside the token file\n');
    expect(readFileSync(w.dest, 'utf8')).toBe(EXISTING);
    expect(statSync(w.dest).ino).toBe(w.preIno);
  });

  // CONTROL: the judge is not vacuous. Each row is a mutation of the real body that the review ran against the old pin
  // (which stayed green under all four); each must still run to a verdict and be refused for ITS OWN reason.
  const MUTATIONS: Array<[string, (b: string) => string, string]> = [
    ['m1 open the destination in place', (b) => b.replace('os.open(tmp, os.O_WRONLY | os.O_TRUNC)',
      'os.open(dest, os.O_WRONLY | os.O_TRUNC | os.O_CREAT, 0o600)'), 'the destination is opened for writing in place'],
    ['m2 delete the file fsync', (b) => b.replace(/^ +os\.fsync\(fd\)\n/m, ''), 'the temp file is never fsynced'],
    ['m3 delete the directory-fsync block', (b) => b.replace(/try:\n    dfd = [\s\S]*?\nexcept OSError:\n    pass\n/, ''),
      'the destination\'s directory is never fsynced'],
    ['m4 fsync the cwd, not the destination\'s directory', (b) => b.replace('os.open(os.path.dirname(dest), os.O_RDONLY)',
      'os.open(os.getcwd(), os.O_RDONLY)'), 'the destination\'s directory is never fsynced'],
  ];
  for (const [name, mutate, reason] of MUTATIONS) {
    it(`CONTROL: ${name} is refused`, () => {
      const body = writerBody(); const mutated = mutate(body);
      expect(mutated, `${name}: the mutation did not apply to the body`).not.toBe(body);
      expect(violations(runWriter(mutated))).toContain(reason);
    });
  }
  it('CONTROL: an fsync moved above the write loop is refused (p3: data written after the fsync is never synced)', () => {
    const body = writerBody();
    const mutated = body.replace(/^ +os\.fsync\(fd\)\n/m, '').replace(/^( +)n = 0\n/m, '$1os.fsync(fd)\n$1n = 0\n');
    expect(mutated).not.toBe(body);
    expect(mutated.indexOf('os.fsync(fd)')).toBeLessThan(mutated.indexOf('os.write(fd'));
    expect(violations(runWriter(mutated))).toContain('the temp file is written after its fsync');
  });
  it('CONTROL: a rename that comes before the file fsync is refused', () => {
    const body = writerBody();
    const mutated = body.replace(/^ +os\.rename\(tmp, dest\)\n/m, '').replace(/^( +)os\.fsync\(fd\)\n/m, '$1os.rename(tmp, dest)\n$1os.fsync(fd)\n');
    expect(mutated).not.toBe(body);
    expect(violations(runWriter(mutated))).toContain('the temp file is fsynced only after the rename');
  });
});

describe('ccrc token probe --file <path> [--url <base>] (spec §10.3)', () => {
  /** A probe box: the recorder answers the proof call only. */
  const probeBox = (prefix: string, status: number): { home: string; file: string } => {
    const home = box(prefix);
    proofAnswers(home, status);
    const file = join(home, 'probe-me.token');
    writeFileSync(file, `${PREAMBLE}${VALUE}\n`, { mode: 0o600 });
    return { home, file };
  };
  const probe = (home: string, args: string[], extra: NodeJS.ProcessEnv = {}): Run => runToken(home, ['probe', ...args], '', extra);

  // R-f (row 2): only 400 and 401 are words; every neighbour is unmeasured and exits non-zero, so a table widened to a
  // class (4*) or given a third accepted status reds on the neighbour it swallowed.
  for (const [status, word, rc] of [[400, 'accepted', 0], [401, 'refused', 0], [403, 'unmeasured', 1], [404, 'unmeasured', 1],
    [429, 'unmeasured', 1], [500, 'unmeasured', 1], [501, 'unmeasured', 1], [503, 'unmeasured', 1]] as const) {
    it(`${status}: prints exactly "probe: ${status} ${word}" and exits ${rc}`, () => {
      const { home, file } = probeBox(`tok-probe-${status}-`, status);
      const r = probe(home, ['--file', file]);
      expect(r.code, r.stderr).toBe(rc);
      expect(r.stdout).toBe(`probe: ${status} ${word}\n`);
      expect(calls(home)).toBe(1);
      expect(callArgv(home, 1).at(-1)).toBe('https://example.invalid/api/ledger');
      expect(callArgv(home, 1).join(' ')).toMatch(/-K - /);
      expect(callArgv(home, 1).join(' ')).toMatch(/--max-time 15 /);
      expect(callStdin(home, 1)).toBe(`header = "x-ccrc-mail-token: ${VALUE}"\n`);
      // A probe measures; it writes no report and leaves no temp.
      expect(reportOf(home)).toBeNull();
      expect(temps(home)).toEqual([]);
    });
  }

  it('no answer at all is "probe: 000 unmeasured", exit 1', () => {
    const { home, file } = probeBox('tok-probe-norc-', 400);
    writeFileSync(join(home, 'fixture-proof-rc'), '7\n');
    const r = probe(home, ['--file', file]);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe('probe: 000 unmeasured\n');
    expectNoSecret(home, r);
  });

  it('--url overrides agent.env, and a ws:// base is rewritten as the verb rewrites it', () => {
    const { home, file } = probeBox('tok-probe-url-', 401);
    const r = probe(home, ['--file', file, '--url', 'ws://127.0.0.1:7788/']);
    expect(r.stdout).toBe('probe: 401 refused\n');
    expect(callArgv(home, 1).at(-1)).toBe('http://127.0.0.1:7788/api/ledger');
  });

  it('never prints the value or its sha256 — not on stdout, stderr, curl\'s argv or its environment', () => {
    for (const status of [400, 401, 501]) {
      const { home, file } = probeBox(`tok-probe-secret-${status}-`, status);
      const r = probe(home, ['--file', file]);
      expectNoSecret(home, r);
      // And the hunt is not vacuous: the value really was sent, on stdin.
      expect(callStdin(home, 1)).toContain(VALUE);
    }
  });

  it('an inherited xtrace or allexport leaves the value out of stderr and out of curl\'s environment', () => {
    for (const opt of ['xtrace', 'allexport']) {
      const { home, file } = probeBox(`tok-probe-${opt}-`, 400);
      const r = probe(home, ['--file', file], { SHELLOPTS: opt });
      expect(r.code, r.stderr).toBe(0);
      if (opt === 'xtrace') expect(r.stderr, 'xtrace reached the run at all').toMatch(/^\+/m);
      expect(callStdin(home, 1)).toContain(VALUE);
      expectNoSecret(home, r);
      expect(read(join(home, 'curl.1.env')), opt).not.toMatch(/^(code|tok)=/m);
    }
  });

  it('a file with no value line, or that cannot be read, exits 1 with no call and prints nothing secret; a missing --file is usage, exit 2', () => {
    const { home, file } = probeBox('tok-probe-empty-', 400);
    writeFileSync(file, '# only a comment\n\n');
    let r = probe(home, ['--file', file]);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe('');
    expectNoSecret(home, r);
    r = probe(home, ['--file', join(home, 'absent.token')]);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe('');
    expectNoSecret(home, r);
    expect(calls(home)).toBe(0);
    expect(probe(home, []).code).toBe(2);
    expect(probe(home, ['--file']).code).toBe(2);
    expect(probe(home, ['--file', file, '--url']).code).toBe(2);
    expect(probe(home, ['--file', file, 'extra']).code).toBe(2);
    expect(calls(home)).toBe(0);
  });

  it('no base: --url absent and no CCRC_SERVER_URL is exit 1 with no call; a non-http --url is exit 1', () => {
    const { home, file } = probeBox('tok-probe-nobase-', 400);
    writeFileSync(join(home, '.ccrc', 'agent.env'), 'CCRC_AGENT_TOKEN=x\n');
    let r = probe(home, ['--file', file]);
    expect(r.code).toBe(1);
    r = probe(home, ['--file', file, '--url', 'ftp://example.invalid']);
    expect(r.code).toBe(1);
    expect(calls(home)).toBe(0);
  });

  it('the usage names probe, and the help text of ccrc token lists it', () => {
    const { home } = probeBox('tok-probe-usage-', 400);
    const r = runToken(home, ['--help'], '');
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('ccrc token probe --file <path> [--url <base>]');
  });
});

// The pair-status slice of the host-pairing spec (2026-12-21, sections 3 to 3.5 and 6). Each block below pins one scenario,
// the one its Promise pin names. Every block builds two
// fixture homes, the server box's and the fleet box's, a recorded SSH transport (an `ssh` stand-in first on the server box's
// PATH that records each call and runs its remote command with the fleet box's home), and, where the agent is reached, a
// stand-in agent on 127.0.0.1. A `wss` agent presents a certificate signed by a fixture CA that only the fixture's trust store
// holds (named the two standard ways, OpenSSL's `SSL_CERT_FILE` and Node's `NODE_EXTRA_CA_CERTS`), never the box's own store.
// @promise OVD-S116
it('pair-status: the preflight answers exactly reachable or unreachable over the server box\'s own SSH route, with strict host-key checking, batch mode and agent forwarding off on its own command line whatever the SSH configuration says; an unknown or a changed host key answers unreachable (12) with no prompt and known_hosts unchanged; bad arguments exit 2 before asking SSH; nothing is written, and a desktop SSH agent does not count', () => {
  const serverHome = mkTmp('pair-preflight-server-');
  const fleetHome = mkTmp('pair-preflight-fleet-');
  const rec = mkTmp('pair-preflight-rec-');
  const keys = mkTmp('pair-preflight-keys-');
  // Fixture host keys: the key each fleet host presents, and the old key the server box still holds for fleet-changed.
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'for h in fleet-a fleet-new fleet-changed fleet-desktop old-fleet-changed; do',
    '  ssh-keygen -q -t ed25519 -N "" -C "$h" -f "$1/k-$h"',
    '  cut -d " " -f 1,2 "$1/k-$h.pub" > "$1/$h.pub"',
    'done',
  ].join('\n'), 'mint', keys], { encoding: 'utf8' });
  expect(minted.status, 'the fixture host keys: ' + minted.stderr).toBe(0);
  const pub = (h: string): string => read(join(keys, h + '.pub')).trim();
  // The server box trusts fleet-a and fleet-desktop as they present themselves, holds an old key for fleet-changed, and
  // has never seen fleet-new. Its SSH configuration is permissive: it turns host-key checking off, batch mode off and
  // agent forwarding on. ssh takes the first value it is given for an option, and its command line comes before the
  // configuration, so only what the preflight puts on its own command line protects it.
  mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
  const knownHosts = join(serverHome, '.ssh', 'known_hosts');
  writeFileSync(knownHosts, ['fleet-a ' + pub('fleet-a'), 'fleet-desktop ' + pub('fleet-desktop'),
    'fleet-changed ' + pub('old-fleet-changed'), ''].join('\n'), { mode: 0o600 });
  writeFileSync(join(serverHome, '.ssh', 'config'), 'Host *\n  StrictHostKeyChecking no\n  BatchMode no\n  ForwardAgent yes\n', { mode: 0o600 });
  // The recorded transport models ssh. Each option comes from the command line first, then the configuration, then
  // ssh's default (StrictHostKeyChecking ask, BatchMode no, ForwardAgent no). Under strict checking an unknown or a
  // changed host key is refused before standard input is read. With checking off, or accept-new, an unknown key is added
  // to known_hosts and the connection goes on. Where real ssh would ask the terminal (a host key to confirm, or a
  // password), it notes a prompt; where the agent would be forwarded, it notes that. It reaches `fleet-a` with the server
  // box's own identity and `fleet-desktop` only through a forwarded SSH agent; no other name resolves. It keeps to bash 3.
  writeFileSync(join(harnessBin(serverHome), 'ssh'), [
    '#!/usr/bin/env bash',
    'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(keys),
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$@" > "$REC/$n.argv"',
    'env > "$REC/$n.env"',
    'shk=""; batch=""; fwd=""; agent=""; kh=""; cfg="$HOME/.ssh/config"; dest=""',
    'lc() { printf "%s" "$1" | tr "[:upper:]" "[:lower:]"; }',
    'set_opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "$(lc "$k")" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=$(lc "$v") ;;',
    '    batchmode) [ -n "$batch" ] || batch=$(lc "$v") ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=$(lc "$v") ;;',
    '    identityagent) [ -n "$agent" ] || agent=$(lc "$v") ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) set_opt "$2"; shift 2 ;;',
    '    -o*) set_opt "${1#-o}"; shift ;;',
    '    -F) cfg=$2; shift 2 ;;',
    '    -A) set_opt ForwardAgent=yes; shift ;;',
    '    -a) set_opt ForwardAgent=no; shift ;;',
    '    -[BbcDEeIiJLlmOpQRSWw]) shift 2 ;;',
    '    -*) shift ;;',
    '    *) dest=$1; shift; break ;;',
    '  esac',
    'done',
    'if [ -r "$cfg" ]; then',
    '  while read -r line; do case "$line" in ""|"#"*|[Hh]ost" "*|[Mm]atch" "*) ;; *) set_opt "$line" ;; esac; done < "$cfg"',
    'fi',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    'viaagent=yes; [ -n "${SSH_AUTH_SOCK:-}" ] || viaagent=no; [ "$agent" != none ] || viaagent=no',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'case "$host" in',
    '  fleet-a|fleet-new|fleet-changed|fleet-desktop) ;;',
    '  *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;;',
    'esac',
    'presented=$(cat "$KEYS/$host.pub")',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -n "$known" ] && [ "$known" = "$presented" ]; then',
    '  :',
    'elif [ -z "$known" ]; then',
    '  case "$shk" in',
    '    yes) echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '      echo "Host key verification failed." >&2; exit 255 ;;',
    '    no|off|accept-new) echo "Warning: Permanently added $host (ED25519) to the list of known hosts." >&2',
    '      printf "%s %s\\n" "$host" "$presented" >> "$kh" ;;',
    '    *) [ "$batch" = yes ] || { : > "$REC/$n.prompted"; echo "Are you sure you want to continue connecting (yes/no/[fingerprint])?" >&2; }',
    '      echo "Host key verification failed." >&2; exit 255 ;;',
    '  esac',
    'else',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2',
    '  case "$shk" in',
    '    no|off) fwd=no ;;',
    '    *) echo "Host key verification failed." >&2; exit 255 ;;',
    '  esac',
    'fi',
    'if [ "$host" = fleet-desktop ] && [ "$viaagent" != yes ]; then',
    '  [ "$batch" = yes ] || { : > "$REC/$n.prompted"; echo "$host password:" >&2; }',
    '  echo "Permission denied (publickey,password)." >&2; exit 255',
    'fi',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    'cat > "$REC/$n.stdin"',
    'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
    '',
  ].join('\n'), { mode: 0o755 });
  // A host-key scan answers the key each fixture host presents, so a preflight that scans before it connects reads the
  // same keys and never looks a name up.
  writeFileSync(join(harnessBin(serverHome), 'ssh-keyscan'), [
    '#!/usr/bin/env bash',
    'KEYS=' + JSON.stringify(keys),
    'h=""; for a in "$@"; do h=$a; done',
    'case "$h" in',
    '  fleet-a|fleet-new|fleet-changed|fleet-desktop) printf "%s %s\\n" "$h" "$(cat "$KEYS/$h.pub")" ;;',
    '  *) echo "getaddrinfo $h: Name or service not known" >&2; exit 1 ;;',
    'esac',
    '',
  ].join('\n'), { mode: 0o755 });
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  // The operator's shell on the server box carries a desktop's forwarded SSH agent: the preflight must not lean on it.
  const env = ccrcContainedEnv(serverHome, {
    PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'),
  }, { managers: true, curl: 'poison' });
  assertNoRealTool(env, serverHome);
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const pair = (args: string[]): Run => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', 'preflight', ...args], { encoding: 'utf8', env, input: '', timeout: 60_000 });
    return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const asked = (): string => read(join(rec, 'count')).trim();
  const before = snapshot(serverHome) + snapshot(fleetHome);
  const knownBefore = readFileSync(knownHosts);
  expect(Object.values(pair(['fleet-a']))).toEqual([0, 'reachable\n', '']);
  expect(Object.values(pair(['fleet-a', '--json']))).toEqual([0, '{"preflight":"reachable"}\n', '']);
  expect(Number(asked() || '0'), 'the preflight asked the SSH route').toBeGreaterThan(0);
  expect(Object.values(pair(['fleet-gone']))).toEqual([12, 'unreachable\n', '']);
  expect(Object.values(pair(['fleet-gone', '--json']))).toEqual([12, '{"preflight":"unreachable"}\n', '']);
  // Reachable only through the desktop's forwarded agent: that is not the server box's own route.
  expect(Object.values(pair(['fleet-desktop', '--json']))).toEqual([12, '{"preflight":"unreachable"}\n', '']);
  // A host key the server box has never seen, and one that has changed: strict checking refuses both, as unreachable.
  for (const host of ['fleet-new', 'fleet-changed']) {
    expect(Object.values(pair([host])), host).toEqual([12, 'unreachable\n', '']);
    expect(Object.values(pair([host, '--json'])), host).toEqual([12, '{"preflight":"unreachable"}\n', '']);
  }
  expect(readFileSync(knownHosts).equals(knownBefore), 'known_hosts is unchanged, byte for byte').toBe(true);
  // Bad arguments (spec section 3.3) exit 2 before SSH is asked, and the message never echoes the value.
  const count = asked();
  for (const args of [[], ['--json'], ['-oProxyCommand=marker-a'], ['fleet-a', 'marker-b'], ['fleet a marker-c'],
    ['fleet-a', '--json', '--json'], ['fleet-a', '--marker-d']]) {
    const r = pair(args);
    expect(r.code, args.join(' ')).toBe(2);
    expect(r.stdout + r.stderr, args.join(' ')).not.toMatch(/marker-/);
  }
  expect(asked()).toBe(count);
  expect(snapshot(serverHome) + snapshot(fleetHome), 'nothing was written on either box').toBe(before);
  // Every SSH call carries its own protections on its command line, where the permissive configuration cannot relax
  // them: strict host-key checking against the server box's own known hosts, batch mode, and agent forwarding off. No
  // call prompted, forwarded the agent, or read standard input past a refused host key.
  const calls = readdirSync(rec).filter((n) => n.endsWith('.argv')).map((n) => n.replace(/\.argv$/, ''));
  expect(calls.length, 'the preflight asked SSH').toBeGreaterThan(0);
  for (const c of calls) {
    const argv = read(join(rec, c + '.argv')).split('\n').filter((a) => a !== '');
    const host = read(join(rec, c + '.host')).trim();
    const at = 'call ' + c + ' to ' + host;
    const opts = new Map<string, string>();
    argv.forEach((a, i) => {
      const kv = a === '-o' ? argv[i + 1] ?? '' : a.startsWith('-o') ? a.slice(2) : '';
      const m = /^([A-Za-z]+)(?:=| +)(.*)$/.exec(kv);
      if (m !== null && !opts.has(m[1].toLowerCase())) opts.set(m[1].toLowerCase(), m[2].toLowerCase());
    });
    expect(opts.get('stricthostkeychecking'), at + ': strict host-key checking on the command line').toBe('yes');
    expect(opts.get('batchmode'), at + ': batch mode on the command line').toBe('yes');
    expect(opts.get('forwardagent') === 'no' || argv.includes('-a'), at + ': agent forwarding off on the command line').toBe(true);
    expect(argv, at).not.toContain('-A');
    expect(opts.get('userknownhostsfile') ?? '', at + ': the server box\'s own known hosts').not.toContain('/dev/null');
    expect(existsSync(join(rec, c + '.prompted')), at + ': no prompt').toBe(false);
    expect(existsSync(join(rec, c + '.forwarded')), at + ': no agent forwarded').toBe(false);
    if (host === 'fleet-new' || host === 'fleet-changed') {
      expect(existsSync(join(rec, c + '.stdin')), at + ': refused before standard input was read').toBe(false);
    }
  }
}, 180_000);

// @promise OVD-S117
it('pair-status: the status check answers each of the five words with its exit code, exactly the word or exactly the JSON object with stderr empty, refuses every bad form of section 3.3 with exit 2 before asking SSH, and writes nothing', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const OTHER = ['0dd', 'ba11'].join('').repeat(10).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const pki = mkTmp('pair-status-pki-');
  const mint = (name: string, san: string, caDir: string): { key: string; cert: string } => {
    mkdirSync(caDir, { recursive: true });
    const r = spawnSync('bash', ['-c', [
      'set -e',
      '[ -f "$1/ca.pem" ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
      'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$2.key" -out "$2.csr" -subj /CN=pair-fixture-agent',
      'printf "subjectAltName=%s\\n" "$3" > "$2.ext"',
      'openssl x509 -req -in "$2.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$2.pem" -days 2 -extfile "$2.ext"',
    ].join('\n'), 'mint', caDir, join(pki, name), san], { encoding: 'utf8' });
    expect(r.status, 'the fixture PKI: ' + r.stderr).toBe(0);
    return { key: join(pki, name + '.key'), cert: join(pki, name + '.pem') };
  };
  const trusted = mint('agent', 'IP:127.0.0.1', join(pki, 'ca'));
  const trust = { SSL_CERT_FILE: join(pki, 'ca', 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca', 'ca.pem') };
  const aside = mkTmp('pair-status-agent-');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const kids: ReturnType<typeof spawn>[] = [];
  let served = 0;
  // A stand-in on 127.0.0.1. `record` notes every TCP connection and answers nothing; the other modes are a `wss` agent that
  // notes each connection and hello, and accepts the right token, refuses it, answers a frame no agent sends, or redirects.
  const serve = async (mode: string, tls?: { key: string; cert: string }, location = '') => {
    const seen = join(aside, 'seen-' + String(++served));
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const net = require("net"); const { WebSocketServer } = require("ws");',
      'const [mode, key, cert, tokenFile, seen, location] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'let srv;',
      'if (mode === "record") { srv = net.createServer((s) => { note("connection"); s.destroy(); }); } else {',
      '  srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { note("request"); s.writeHead(404); s.end(); });',
      '  if (mode === "redirect") srv.on("upgrade", (q, sock) => { note("upgrade"); sock.end("HTTP/1.1 302 Found\\r\\nLocation: " + location + "\\r\\nContent-Length: 0\\r\\n\\r\\n"); });',
      '  else { const want = fs.readFileSync(tokenFile, "utf8").trim(); const wss = new WebSocketServer({ server: srv });',
      '    wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '      let hello = null; try { hello = JSON.parse(String(data)); } catch (e) { hello = null; }',
      '      const right = hello !== null && hello.t === "hello" && hello.token === want; note(right ? "right" : "wrong");',
      '      if (mode === "garbage") { ws.send("not a frame this side knows"); ws.close(1011); return; }',
      '      if (mode === "accept" && right) { ws.send(JSON.stringify({ t: "ready", v: 1 })); return; }',
      '      ws.close(4401, "unauthorized"); }); }); } }',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), mode, tls?.key ?? '', tls?.cert ?? '', join(aside, 'token'), seen, location],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in exited ' + String(code))));
    });
    return { port, seen: (): string => read(seen) };
  };
  const box = (o: { server?: string; fleet?: string; agentUrl?: string; fleetMode?: number }) => {
    const serverHome = mkTmp('pair-status-server-');
    const fleetHome = mkTmp('pair-status-fleet-');
    const rec = mkTmp('pair-status-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + (o.server === undefined ? '' : 'CCRC_AGENT_URL=' + String(o.agentUrl) + '\nCCRC_AGENT_TOKEN=' + o.server + '\n'), { mode: 0o600 });
    if (o.fleet !== undefined) {
      writeFileSync(join(fleetHome, '.ccrc', 'agent.env'),
        'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + o.fleet + '\n', { mode: 0o600 });
      if (o.fleetMode !== undefined) chmodSync(join(fleetHome, '.ccrc', 'agent.env'), o.fleetMode);
    }
    writeFileSync(join(harnessBin(serverHome), 'ssh'), [
      '#!/usr/bin/env bash',
      'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
      // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
      '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
      'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
      'n=$((n + 1)); echo "$n" > "$REC/count"',
      'printf "%s\\n" "$@" > "$REC/$n.argv"',
      'env > "$REC/$n.env"',
      'cat > "$REC/$n.stdin"',
      'dest=""',
      'while [ $# -gt 0 ]; do',
      '  case "$1" in',
      '    -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;;',
      '    -*) shift ;;',
      '    *) dest="$1"; shift; break ;;',
      '  esac',
      'done',
      'case "${dest##*@}" in',
      '  fleet-a) ;;',
      '  *) echo "ssh: Could not resolve hostname ${dest##*@}: Name or service not known" >&2; exit 255 ;;',
      'esac',
      'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
      'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
      '',
    ].join('\n'), { mode: 0o755 });
    const env = ccrcContainedEnv(serverHome, { PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', ...trust },
      { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env };
  };
  const pair = (b: ReturnType<typeof box>, args: string[]): Run => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: b.env, input: '', timeout: 60_000 });
    return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const recorded = (b: ReturnType<typeof box>): string =>
    readdirSync(b.rec).filter((n) => /\.(argv|env|stdin)$/.test(n)).map((n) => read(join(b.rec, n))).join('\n');
  /** One case, plain and `--json`: exactly the word and a newline, exactly the one JSON object, stderr empty, nothing written. */
  const check = (o: Parameters<typeof box>[0], args: string[], code: number, json: Record<string, unknown>): void => {
    const b = box(o);
    const before = snapshot(b.serverHome) + snapshot(b.fleetHome);
    const plain = pair(b, ['status', ...args]);
    expect([plain.code, plain.stdout, plain.stderr], args.join(' ')).toEqual([code, String(Object.values(json)[0]) + '\n', '']);
    const machine = pair(b, ['status', ...args, '--json']);
    expect([machine.code, machine.stdout.split('\n').length, machine.stderr], args.join(' ')).toEqual([code, 2, '']);
    expect(JSON.parse(machine.stdout), args.join(' ')).toEqual(json);
    expect(snapshot(b.serverHome) + snapshot(b.fleetHome), 'nothing written: ' + args.join(' ')).toBe(before);
    expect(recorded(b) + plain.stdout + machine.stdout, 'the token rode no SSH argument, environment or input').not.toContain(TOKEN);
  };
  try {
    const agent = await serve('accept', trusted);
    const url = 'wss://127.0.0.1:' + String(agent.port) + '/agent';
    const connections = (): number => agent.seen().split('\n').filter((l) => l === 'connection').length;
    check({ server: TOKEN, fleet: TOKEN, agentUrl: url }, ['fleet-a', '--agent-url', url], 0, { status: 'paired' });
    expect(agent.seen(), 'the agent was shown the pairing\'s token, over the verified wss link').toContain('right');
    const shown = connections();
    // An empty install on both boxes, with and without the expected endpoint.
    check({}, ['fleet-a'], 10, { status: 'not-paired' });
    check({}, ['fleet-a', '--agent-url', url], 10, { status: 'not-paired' });
    // Different tokens: the key that disagrees, never a value.
    check({ server: TOKEN, fleet: OTHER, agentUrl: url }, ['fleet-a', '--agent-url', url], 11, { status: 'mismatch', keys: ['CCRC_AGENT_TOKEN'] });
    check({ server: TOKEN, fleet: TOKEN, agentUrl: url }, ['fleet-gone', '--agent-url', url], 12, { status: 'unreachable', route: 'ssh' });
    check({ server: TOKEN, fleet: TOKEN, agentUrl: url, fleetMode: 0o000 }, ['fleet-a', '--agent-url', url], 13, { status: 'unmeasured' });
    expect(connections(), 'only a complete, agreeing pair reaches the agent').toBe(shown);
    // Every bad form of section 3.3 exits 2 before SSH is asked or anything is written, and never echoes the value.
    const b = box({ server: TOKEN, fleet: TOKEN, agentUrl: url });
    const before = snapshot(b.serverHome) + snapshot(b.fleetHome);
    for (const args of [
      ['status'], ['status', '-oProxyCommand=marker-a'], ['status', 'fleet-a', '--marker-b'], ['status', 'fleet-a', '--json', '--json'],
      ['status', 'fleet-a', '--agent-url'], ['status', 'fleet-a', '--agent-url', 'ftp://marker-c.example.invalid/agent'],
      ['status', 'fleet-a', '--agent-url', 'wss://marker-d@127.0.0.1/agent'], ['status', 'fleet-a', '--agent-url', 'wss://127.0.0.1/agent?marker-e'],
      ['status', 'fleet-a', '--agent-url', 'wss://127.0.0.1/agent#marker-f'], ['status', 'fleet-a', '--agent-url', 'wss://' + 'h'.repeat(256) + '/agent'],
      ['status', 'fleet-a', '--agent-url', url, '--agent-url', url], ['status', 'fleet-a', '--server-url', 'https://server-a.example.invalid/marker-g'],
      ['status', 'fleet-a', '--server-url', 'https://marker-h.example.invalid'],
      ['connect', 'fleet-a'], ['connect', 'fleet-a', '--agent-url', 'http://marker-i.example.invalid/agent'],
    ]) {
      const r = pair(b, args);
      expect(r.code, args.join(' ')).toBe(2);
      expect(r.stdout + r.stderr, args.join(' ')).not.toMatch(/marker-/);
    }
    expect(recorded(b), 'no bad form asked SSH').toBe('');
    expect(snapshot(b.serverHome) + snapshot(b.fleetHome), 'no bad form wrote anything').toBe(before);
    expect(connections()).toBe(shown);
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S118
it('pair-status: SSH works and both boxes agree, but the wss agent does not answer, refuses the token or answers unclassifiably: unreachable (12) naming the agent route, mismatch (11) by the agent with no keys, or unmeasured (13), and nothing written', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const pki = mkTmp('pair-down-pki-');
  const mint = (name: string, san: string, caDir: string): { key: string; cert: string } => {
    mkdirSync(caDir, { recursive: true });
    const r = spawnSync('bash', ['-c', [
      'set -e',
      '[ -f "$1/ca.pem" ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
      'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$2.key" -out "$2.csr" -subj /CN=pair-fixture-agent',
      'printf "subjectAltName=%s\\n" "$3" > "$2.ext"',
      'openssl x509 -req -in "$2.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$2.pem" -days 2 -extfile "$2.ext"',
    ].join('\n'), 'mint', caDir, join(pki, name), san], { encoding: 'utf8' });
    expect(r.status, 'the fixture PKI: ' + r.stderr).toBe(0);
    return { key: join(pki, name + '.key'), cert: join(pki, name + '.pem') };
  };
  const trusted = mint('agent', 'IP:127.0.0.1', join(pki, 'ca'));
  const trust = { SSL_CERT_FILE: join(pki, 'ca', 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca', 'ca.pem') };
  const aside = mkTmp('pair-down-agent-');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const kids: ReturnType<typeof spawn>[] = [];
  let served = 0;
  const serve = async (mode: string, tls: { key: string; cert: string }) => {
    const seen = join(aside, 'seen-' + String(++served));
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [mode, key, cert, tokenFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const want = fs.readFileSync(tokenFile, "utf8").trim(); const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let hello = null; try { hello = JSON.parse(String(data)); } catch (e) { hello = null; }',
      '  const right = hello !== null && hello.t === "hello" && hello.token === want; note(right ? "right" : "wrong");',
      '  if (mode === "garbage") { ws.send("not a frame this side knows"); ws.close(1011); return; }',
      '  if (mode === "accept" && right) { ws.send(JSON.stringify({ t: "ready", v: 1 })); return; }',
      '  ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), mode, tls.key, tls.cert, join(aside, 'token'), seen], { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in exited ' + String(code))));
    });
    return { port, seen: (): string => read(seen), child: c };
  };
  const status = (url: string) => {
    const serverHome = mkTmp('pair-down-server-');
    const fleetHome = mkTmp('pair-down-fleet-');
    const rec = mkTmp('pair-down-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    writeFileSync(join(harnessBin(serverHome), 'ssh'), [
      '#!/usr/bin/env bash',
      'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
      // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
      '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
      'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
      'n=$((n + 1)); echo "$n" > "$REC/count"',
      'printf "%s\\n" "$@" > "$REC/$n.argv"',
      'env > "$REC/$n.env"',
      'cat > "$REC/$n.stdin"',
      'dest=""',
      'while [ $# -gt 0 ]; do',
      '  case "$1" in',
      '    -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;;',
      '    -*) shift ;;',
      '    *) dest="$1"; shift; break ;;',
      '  esac',
      'done',
      '[ "${dest##*@}" = fleet-a ] || { echo "ssh: Could not resolve hostname ${dest##*@}" >&2; exit 255; }',
      'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
      'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
      '',
    ].join('\n'), { mode: 0o755 });
    const env = ccrcContainedEnv(serverHome, { PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', ...trust },
      { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    const before = snapshot(serverHome) + snapshot(fleetHome);
    const r = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', '--agent-url', url, '--json'], { encoding: 'utf8', env, input: '', timeout: 60_000 });
    const recorded = readdirSync(rec).filter((n) => /\.(argv|env|stdin)$/.test(n)).map((n) => read(join(rec, n))).join('\n');
    expect(snapshot(serverHome) + snapshot(fleetHome), 'nothing written').toBe(before);
    expect(recorded + (r.stdout ?? '') + (r.stderr ?? '')).not.toContain(TOKEN);
    expect([(r.stdout ?? '').split('\n').length, r.stderr], 'exit ' + String(r.status)).toEqual([2, '']);
    return [r.status, JSON.parse(r.stdout ?? '')] as const;
  };
  try {
    // A port nobody listens on: a stand-in that held it a moment ago and is gone.
    const gone = await serve('accept', trusted);
    gone.child.kill('SIGKILL');
    await new Promise<void>((resolve) => gone.child.once('exit', () => resolve()));
    expect(status('wss://127.0.0.1:' + String(gone.port) + '/agent')).toEqual([12, { status: 'unreachable', route: 'agent' }]);
    const refusing = await serve('refuse', trusted);
    expect(status('wss://127.0.0.1:' + String(refusing.port) + '/agent')).toEqual([11, { status: 'mismatch', by: 'agent' }]);
    expect(refusing.seen(), 'the refusing agent was shown the pairing\'s token').toContain('right');
    const garbled = await serve('garbage', trusted);
    expect(status('wss://127.0.0.1:' + String(garbled.port) + '/agent')).toEqual([13, { status: 'unmeasured' }]);
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S119
it('pair-status: one side committed with no proof of an interrupted transaction, the server side only or the fleet side only, answers mismatch (11) naming only the token key, with no --agent-url, a matching one or a differing one, reaches no agent and writes nothing', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  // The agent endpoint is a recorder: it notes any TCP connection, so "no agent was reached" is measured, not assumed.
  const aside = mkTmp('pair-half-agent-');
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  const recorder = spawn(nodeBin, ['-e', 'const fs = require("fs"); const srv = require("net").createServer((s) => { fs.appendFileSync(process.argv[1], "connection\\n"); s.destroy(); }); srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));', seen],
    { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise<number>((resolve, reject) => {
      recorder.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      recorder.once('exit', (code) => reject(new Error('the recorder exited ' + String(code))));
    });
    const url = 'wss://127.0.0.1:' + String(port) + '/agent';
    const status = (side: 'server' | 'fleet', args: string[]) => {
      const serverHome = mkTmp('pair-half-server-');
      const fleetHome = mkTmp('pair-half-fleet-');
      const rec = mkTmp('pair-half-rec-');
      mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
      mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
      writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
        + (side === 'server' ? 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n' : ''), { mode: 0o600 });
      if (side === 'fleet') {
        writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
      }
      writeFileSync(join(harnessBin(serverHome), 'ssh'), [
        '#!/usr/bin/env bash',
        'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
        // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
        '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
        'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
        'n=$((n + 1)); echo "$n" > "$REC/count"',
        'cat > "$REC/$n.stdin"',
        'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
        'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
        'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
        '',
      ].join('\n'), { mode: 0o755 });
      const env = ccrcContainedEnv(serverHome, { PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C' }, { managers: true, curl: 'poison' });
      assertNoRealTool(env, serverHome);
      const before = snapshot(serverHome) + snapshot(fleetHome);
      const r = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', ...args, '--json'], { encoding: 'utf8', env, input: '', timeout: 60_000 });
      expect(snapshot(serverHome) + snapshot(fleetHome), 'nothing written').toBe(before);
      expect((r.stdout ?? '') + (r.stderr ?? ''), 'never a value').not.toContain(TOKEN);
      expect([(r.stdout ?? '').split('\n').length, r.stderr], 'exit ' + String(r.status)).toEqual([2, '']);
      return [r.status, JSON.parse(r.stdout ?? '')] as const;
    };
    const half = [11, { status: 'mismatch', keys: ['CCRC_AGENT_TOKEN'] }];
    expect(status('server', ['--agent-url', url])).toEqual(half);
    expect(status('fleet', ['--agent-url', url])).toEqual(half);
    // No expected address is given: the files alone decide (section 3.4, step 4), so a missing address hides nothing.
    expect(status('server', [])).toEqual(half);
    expect(status('fleet', [])).toEqual(half);
    // An agent URL that differs from the committed one is not compared either: no expected address is read until the
    // pairing is complete, so the server side's own CCRC_AGENT_URL is never named.
    const other = 'wss://127.0.0.1:' + String(port) + '/other';
    expect(status('server', ['--agent-url', other]), 'a differing agent URL').toEqual(half);
    expect(status('fleet', ['--agent-url', other]), 'a differing agent URL').toEqual(half);
    expect(read(seen), 'no agent was reached').toBe('');
  } finally {
    recorder.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S120
it('pair-status: a server side, a fleet side or a pending record that cannot be read answers exactly unmeasured (13), reaches no agent and writes nothing', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const aside = mkTmp('pair-unread-agent-');
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  const recorder = spawn(nodeBin, ['-e', 'const fs = require("fs"); const srv = require("net").createServer((s) => { fs.appendFileSync(process.argv[1], "connection\\n"); s.destroy(); }); srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));', seen],
    { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise<number>((resolve, reject) => {
      recorder.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      recorder.once('exit', (code) => reject(new Error('the recorder exited ' + String(code))));
    });
    const url = 'wss://127.0.0.1:' + String(port) + '/agent';
    /** Two agreeing complete sides; `unreadable` names the one file made unreadable (mode 000). */
    const status = (unreadable: 'server' | 'fleet' | 'pending', json: boolean) => {
      const serverHome = mkTmp('pair-unread-server-');
      const fleetHome = mkTmp('pair-unread-fleet-');
      const rec = mkTmp('pair-unread-rec-');
      mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
      mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
      const serverFile = join(serverHome, '.ccrc', 'ccrc.env');
      const fleetFile = join(fleetHome, '.ccrc', 'agent.env');
      writeFileSync(serverFile, 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\nCCRC_AGENT_URL=' + url
        + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
      writeFileSync(fleetFile, 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
      // The pending record's place on the server box: the spec names it only as a private 0600 file, so this slice fixes it
      // as `~/.ccrc/pair.pending`. Its bytes do not matter here: at mode 000 it cannot be read, so it proves nothing.
      if (unreadable === 'pending') writeFileSync(join(serverHome, '.ccrc', 'pair.pending'), 'unreadable\n', { mode: 0o000 });
      if (unreadable === 'server') chmodSync(serverFile, 0o000);
      if (unreadable === 'fleet') chmodSync(fleetFile, 0o000);
      writeFileSync(join(harnessBin(serverHome), 'ssh'), [
        '#!/usr/bin/env bash',
        'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
        // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
        '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
        'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
        'n=$((n + 1)); echo "$n" > "$REC/count"',
        'cat > "$REC/$n.stdin"',
        'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
        'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
        'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
        '',
      ].join('\n'), { mode: 0o755 });
      const env = ccrcContainedEnv(serverHome, { PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C' }, { managers: true, curl: 'poison' });
      assertNoRealTool(env, serverHome);
      const before = snapshot(serverHome) + snapshot(fleetHome);
      const r = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', '--agent-url', url, ...(json ? ['--json'] : [])],
        { encoding: 'utf8', env, input: '', timeout: 60_000 });
      expect(snapshot(serverHome) + snapshot(fleetHome), 'nothing written').toBe(before);
      return [r.status, r.stdout, r.stderr];
    };
    for (const side of ['server', 'fleet', 'pending'] as const) {
      expect(status(side, false), side).toEqual([13, 'unmeasured\n', '']);
      expect(status(side, true), side).toEqual([13, '{"status":"unmeasured"}\n', '']);
    }
    expect(read(seen), 'no agent was reached').toBe('');
  } finally {
    recorder.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S121
it('pair-status: a complete, agreeing pair with no --agent-url, with no configured origin and no --server-url, or with an exposure file that cannot be read answers unmeasured (13) before the token is sent anywhere, and writes nothing', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const aside = mkTmp('pair-evidence-agent-');
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  const recorder = spawn(nodeBin, ['-e', 'const fs = require("fs"); const srv = require("net").createServer((s) => { fs.appendFileSync(process.argv[1], "connection\\n"); s.destroy(); }); srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));', seen],
    { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise<number>((resolve, reject) => {
      recorder.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      recorder.once('exit', (code) => reject(new Error('the recorder exited ' + String(code))));
    });
    const url = 'wss://127.0.0.1:' + String(port) + '/agent';
    const status = (o: { origin: boolean; exposureUnreadable?: boolean }, args: string[]) => {
      const serverHome = mkTmp('pair-evidence-server-');
      const fleetHome = mkTmp('pair-evidence-fleet-');
      const rec = mkTmp('pair-evidence-rec-');
      mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
      mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
      writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
        + (o.origin ? 'CCRC_ORIGIN=https://server-a.example.invalid\n' : '') + 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
      // The exposure file, the server unit's second EnvironmentFile, there and unreadable: what the server receives is unmeasured.
      if (o.exposureUnreadable === true) writeFileSync(join(serverHome, '.ccrc', 'exposure.env'), 'CCRC_ORIGIN=https://server-a.example.invalid\n', { mode: 0o000 });
      writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
      writeFileSync(join(harnessBin(serverHome), 'ssh'), [
        '#!/usr/bin/env bash',
        'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
        // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
        '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
        'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
        'n=$((n + 1)); echo "$n" > "$REC/count"',
        'cat > "$REC/$n.stdin"',
        'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
        'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
        'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
        '',
      ].join('\n'), { mode: 0o755 });
      const env = ccrcContainedEnv(serverHome, { PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C' }, { managers: true, curl: 'poison' });
      assertNoRealTool(env, serverHome);
      const before = snapshot(serverHome) + snapshot(fleetHome);
      const r = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', ...args, '--json'], { encoding: 'utf8', env, input: '', timeout: 60_000 });
      expect(snapshot(serverHome) + snapshot(fleetHome), 'nothing written').toBe(before);
      return [r.status, r.stdout, r.stderr];
    };
    const unmeasured = [13, '{"status":"unmeasured"}\n', ''];
    expect(status({ origin: true }, []), 'no --agent-url').toEqual(unmeasured);
    expect(status({ origin: false }, ['--agent-url', url]), 'no configured origin and no --server-url').toEqual(unmeasured);
    expect(status({ origin: true, exposureUnreadable: true }, ['--agent-url', url]), 'an unreadable exposure file').toEqual(unmeasured);
    expect(read(seen), 'the token was sent nowhere: no agent was reached').toBe('');
  } finally {
    recorder.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S122
it('pair-status: a committed address that differs from its expected value answers mismatch (11) naming that key before any agent is reached; the exposure file\'s origin wins over ccrc.env\'s, --server-url stands in where no origin is configured, and like addresses are compared normalised', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const pki = mkTmp('pair-address-pki-');
  const mint = (name: string, san: string, caDir: string): { key: string; cert: string } => {
    mkdirSync(caDir, { recursive: true });
    const r = spawnSync('bash', ['-c', [
      'set -e',
      '[ -f "$1/ca.pem" ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
      'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$2.key" -out "$2.csr" -subj /CN=pair-fixture-agent',
      'printf "subjectAltName=%s\\n" "$3" > "$2.ext"',
      'openssl x509 -req -in "$2.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$2.pem" -days 2 -extfile "$2.ext"',
    ].join('\n'), 'mint', caDir, join(pki, name), san], { encoding: 'utf8' });
    expect(r.status, 'the fixture PKI: ' + r.stderr).toBe(0);
    return { key: join(pki, name + '.key'), cert: join(pki, name + '.pem') };
  };
  const trusted = mint('agent', 'IP:127.0.0.1', join(pki, 'ca'));
  const trust = { SSL_CERT_FILE: join(pki, 'ca', 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca', 'ca.pem') };
  const aside = mkTmp('pair-address-agent-');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  const agent = spawn(nodeBin, ['-e', [
    'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
    'const [key, cert, tokenFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
    'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
    'const want = fs.readFileSync(tokenFile, "utf8").trim(); const wss = new WebSocketServer({ server: srv });',
    'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
    '  let hello = null; try { hello = JSON.parse(String(data)); } catch (e) { hello = null; }',
    '  if (hello !== null && hello.t === "hello" && hello.token === want) { ws.send(JSON.stringify({ t: "ready", v: 1 })); return; }',
    '  ws.close(4401, "unauthorized"); }); });',
    'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
  ].join('\n'), trusted.key, trusted.cert, join(aside, 'token'), seen], { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise<number>((resolve, reject) => {
      agent.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      agent.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    const url = 'wss://127.0.0.1:' + String(port) + '/agent';
    const connections = (): number => read(seen).split('\n').filter((l) => l === 'connection').length;
    /** `origin` is ccrc.env's CCRC_ORIGIN (null: none), `exposure` the exposure file's, `fleetUrl` the fleet box's CCRC_SERVER_URL. */
    const status = (o: { origin: string | null; exposure?: string; fleetUrl: string }, args: string[]) => {
      const serverHome = mkTmp('pair-address-server-');
      const fleetHome = mkTmp('pair-address-fleet-');
      const rec = mkTmp('pair-address-rec-');
      mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
      mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
      writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
        + (o.origin === null ? '' : 'CCRC_ORIGIN=' + o.origin + '\n') + 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
      if (o.exposure !== undefined) writeFileSync(join(serverHome, '.ccrc', 'exposure.env'), 'CCRC_ORIGIN=' + o.exposure + '\n', { mode: 0o600 });
      writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=' + o.fleetUrl + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
      writeFileSync(join(harnessBin(serverHome), 'ssh'), [
        '#!/usr/bin/env bash',
        'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
        // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
        '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
        'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
        'n=$((n + 1)); echo "$n" > "$REC/count"',
        'cat > "$REC/$n.stdin"',
        'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
        'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
        'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
        '',
      ].join('\n'), { mode: 0o755 });
      const env = ccrcContainedEnv(serverHome, { PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', ...trust },
        { managers: true, curl: 'poison' });
      assertNoRealTool(env, serverHome);
      const before = snapshot(serverHome) + snapshot(fleetHome);
      const r = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', ...args, '--json'], { encoding: 'utf8', env, input: '', timeout: 60_000 });
      expect(snapshot(serverHome) + snapshot(fleetHome), 'nothing written').toBe(before);
      expect((r.stdout ?? '') + (r.stderr ?? ''), 'never a value').not.toContain(TOKEN);
      expect([(r.stdout ?? '').split('\n').length, r.stderr], 'exit ' + String(r.status)).toEqual([2, '']);
      return [r.status, JSON.parse(r.stdout ?? '')] as const;
    };
    const A = 'https://server-a.example.invalid';
    const OLD = 'https://server-old.example.invalid';
    const paired = [0, { status: 'paired' }];
    // A difference reaches no agent: the token is never sent to an endpoint the expected values do not verify.
    expect(status({ origin: A, fleetUrl: OLD }, ['--agent-url', url])).toEqual([11, { status: 'mismatch', keys: ['CCRC_SERVER_URL'] }]);
    expect(status({ origin: A, fleetUrl: A }, ['--agent-url', 'wss://127.0.0.1:' + String(port) + '/other']))
      .toEqual([11, { status: 'mismatch', keys: ['CCRC_AGENT_URL'] }]);
    // The exposure file wins over ccrc.env, as ccrc.service receives the origin.
    expect(status({ origin: OLD, exposure: A, fleetUrl: OLD }, ['--agent-url', url])).toEqual([11, { status: 'mismatch', keys: ['CCRC_SERVER_URL'] }]);
    expect(connections(), 'no difference reached the agent').toBe(0);
    expect(status({ origin: OLD, exposure: A, fleetUrl: A }, ['--agent-url', url])).toEqual(paired);
    // No configured origin: the explicit --server-url stands in for it.
    expect(status({ origin: null, fleetUrl: A }, ['--agent-url', url, '--server-url', A])).toEqual(paired);
    // Normalised before comparing: the scheme and host in lower case, and the scheme's default port filled in.
    expect(status({ origin: 'HTTPS://Server-A.example.invalid:443', fleetUrl: A }, ['--agent-url', url])).toEqual(paired);
    expect(status({ origin: A, fleetUrl: A }, ['--agent-url', 'WSS://127.0.0.1:' + String(port) + '/agent'])).toEqual(paired);
    expect(connections(), 'each agreeing pair reached the agent once').toBe(4);
  } finally {
    agent.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S123
it('pair-status: a complete, agreeing pair whose agent endpoint is plaintext ws on another host answers unmeasured (13) from the status check and the pairing step, with no name lookup, connect or network tool call observed by the fixture, no token generated and nothing written', () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const url = 'ws://agent-a.example.invalid:7789/agent';
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const realOf = (tool: string): string => spawnSync('bash', ['-c', 'command -v ' + tool], { encoding: 'utf8' }).stdout.trim();
  // An observing fixture, not network isolation. It sees two kinds of attempt and refuses each one it sees:
  //  - in a node process started through the `node` stand-in first on PATH, or with NODE_OPTIONS kept, `deny.cjs` notes
  //    the `dns` module's lookup and resolve calls (callback and promise forms), `net.Socket` connects and `tls.connect`;
  //  - stand-ins first on PATH note a call of curl, wget, websocat, wscat, nc, ncat, netcat, socat, telnet, host, dig,
  //    nslookup, `openssl s_client` and `getent hosts` (other openssl and getent calls pass through to the real tools).
  // An observed attempt is a line in `attempts`, whether it would have succeeded or not, so the zero this test asks for
  // is the fixture's count, not an inference from a name that resolves nowhere. Two paths are NOT observed: bash's own
  // /dev/tcp, and a node started by absolute path with NODE_OPTIONS removed. Nor is anything else outside the two lists
  // above. Observing those needs independent network observation, such as a network namespace, which unprivileged
  // users cannot create on every box that runs this suite.
  // Owed before the implementation lands, not by this test: verify the actual transport coverage on a disposable Linux
  // host, child processes included, with independent network observation (a network namespace, or a packet or
  // connection log outside the process), with no live probe and no credential; and confirm that an unsupported ws URL
  // exits before any transport is reached and that the implementation has no unobserved network path.
  const deny = mkTmp('pair-plain-deny-');
  const attempts = join(deny, 'attempts');
  writeFileSync(attempts, '');
  writeFileSync(join(deny, 'deny.cjs'), [
    "'use strict';",
    'const fs = require("fs"); const LOG = ' + JSON.stringify(attempts) + ';',
    'const note = (w) => fs.appendFileSync(LOG, w + "\\n");',
    'const refuse = (what) => Object.assign(new Error("deny-all: " + what), { code: "EACCES" });',
    'const dns = require("dns");',
    'for (const k of ["lookup", "lookupService", "resolve", "resolve4", "resolve6", "resolveAny", "resolveCname", "resolveSrv", "resolveTxt"]) {',
    '  if (typeof dns[k] !== "function") continue;',
    '  dns[k] = function (host, ...rest) { note("dns." + k + " " + String(host)); const cb = rest.find((a) => typeof a === "function"); if (cb) process.nextTick(cb, refuse("dns")); };',
    '}',
    'for (const k of ["lookup", "lookupService", "resolve", "resolve4", "resolve6", "resolveAny"]) {',
    '  if (typeof dns.promises[k] === "function") dns.promises[k] = async (host) => { note("dns.promises." + k + " " + String(host)); throw refuse("dns"); };',
    '}',
    'const net = require("net");',
    'net.Socket.prototype.connect = function (...args) { note("net.connect " + JSON.stringify(args[0])); process.nextTick(() => this.destroy(refuse("connect"))); return this; };',
    'const tls = require("tls");',
    'tls.connect = function () { note("tls.connect"); throw refuse("tls"); };',
    '',
  ].join('\n'));
  const realOpenssl = realOf('openssl');
  const realGetent = realOf('getent');
  const stand = (bin: string, tool: string, body: string): void => {
    writeFileSync(join(bin, tool), '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  };
  const noteAndFail = 'printf "%s %s\\n" "${0##*/}" "$*" >> ' + JSON.stringify(attempts) + '; exit 1';
  const arm = (bin: string): void => {
    stand(bin, 'node', 'exec ' + JSON.stringify(nodeBin) + ' --require ' + JSON.stringify(join(deny, 'deny.cjs')) + ' "$@"');
    for (const tool of ['curl', 'wget', 'websocat', 'wscat', 'nc', 'ncat', 'netcat', 'socat', 'telnet', 'host', 'dig', 'nslookup']) stand(bin, tool, noteAndFail);
    stand(bin, 'openssl', 'case "$1" in s_client) ' + noteAndFail + ' ;; esac; exec ' + JSON.stringify(realOpenssl) + ' "$@"');
    stand(bin, 'getent', 'case "$1" in hosts|ahosts|ahostsv4|ahostsv6) ' + noteAndFail + ' ;; esac; exec ' + JSON.stringify(realGetent) + ' "$@"');
  };
  // The pairing step verifies the fleet box's host key before it does anything else (spec section 2.2, step 1): the
  // server box already knows it, and a scan answers the same key, so the step never stops at a terminal hand-off here.
  const keys = mkTmp('pair-plain-hostkey-');
  expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'fleet-a', '-f', join(keys, 'host')]).status, 'the fixture host key').toBe(0);
  const hostLine = 'fleet-a ' + read(join(keys, 'host.pub')).trim().split(' ').slice(0, 2).join(' ') + '\n';
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const run = (complete: boolean, verb: 'status' | 'connect') => {
    const serverHome = mkTmp('pair-plain-server-');
    const fleetHome = mkTmp('pair-plain-fleet-');
    const rec = mkTmp('pair-plain-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + (complete ? 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n' : ''), { mode: 0o600 });
    if (complete) writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), hostLine, { mode: 0o600 });
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'ssh'), [
      '#!/usr/bin/env bash',
      'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
      // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
      '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
      'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
      'n=$((n + 1)); echo "$n" > "$REC/count"',
      'printf "%s\\n" "$@" > "$REC/$n.argv"',
      'cat > "$REC/$n.stdin"',
      'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
      'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
      'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
      '',
    ].join('\n'), { mode: 0o755 });
    writeFileSync(join(bin, 'ssh-keyscan'), '#!/bin/sh\nprintf "%s" ' + JSON.stringify(hostLine) + '\n', { mode: 0o755 });
    arm(bin);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', NODE_OPTIONS: '--require ' + join(deny, 'deny.cjs'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    const before = snapshot(serverHome) + snapshot(fleetHome);
    const r = spawnSyncGroup('bash', [CCRC, 'pair', verb, 'fleet-a', '--agent-url', url, ...(verb === 'status' ? ['--json'] : [])],
      { encoding: 'utf8', env, input: '', timeout: 60_000 });
    expect(snapshot(serverHome) + snapshot(fleetHome), verb + ': nothing written, no token file made').toBe(before);
    const recorded = readdirSync(rec).filter((n) => /\.(argv|stdin)$/.test(n)).map((n) => read(join(rec, n))).join('\n');
    expect(recorded + (r.stdout ?? '') + (r.stderr ?? ''), verb + ': the token rode nothing').not.toContain(TOKEN);
    expect(read(attempts), verb + ': the fixture observed no name lookup, connect or network tool call').toBe('');
    return r;
  };
  const status = run(true, 'status');
  expect([status.status, status.stdout, status.stderr]).toEqual([13, '{"status":"unmeasured"}\n', '']);
  expect(run(true, 'connect').status, 'the step on a complete pair').toBe(13);
  // An empty install: the step proves the transport before it generates a token, so it makes none.
  expect(run(false, 'connect').status, 'the step on an empty install').toBe(13);
}, 300_000);

// @promise OVD-S124
it('pair-status: an agent endpoint that answers the upgrade request with a redirect answers unmeasured (13); the redirect\'s target and a proxy set in the environment see no connection, and no token is sent', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const pki = mkTmp('pair-redirect-pki-');
  const mint = (name: string, san: string, caDir: string): { key: string; cert: string } => {
    mkdirSync(caDir, { recursive: true });
    const r = spawnSync('bash', ['-c', [
      'set -e',
      '[ -f "$1/ca.pem" ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
      'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$2.key" -out "$2.csr" -subj /CN=pair-fixture-agent',
      'printf "subjectAltName=%s\\n" "$3" > "$2.ext"',
      'openssl x509 -req -in "$2.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$2.pem" -days 2 -extfile "$2.ext"',
    ].join('\n'), 'mint', caDir, join(pki, name), san], { encoding: 'utf8' });
    expect(r.status, 'the fixture PKI: ' + r.stderr).toBe(0);
    return { key: join(pki, name + '.key'), cert: join(pki, name + '.pem') };
  };
  const trusted = mint('agent', 'IP:127.0.0.1', join(pki, 'ca'));
  const aside = mkTmp('pair-redirect-agent-');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const kids: ReturnType<typeof spawn>[] = [];
  let served = 0;
  // `record` notes every TCP connection (the proxy); `redirect` is a wss endpoint that answers every upgrade with a 302 to
  // `location`; `accept` is a wss agent that notes each connection (the redirect's target).
  const serve = async (mode: string, location = '') => {
    const seen = join(aside, 'seen-' + String(++served));
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const net = require("net"); const { WebSocketServer } = require("ws");',
      'const [mode, key, cert, seen, location] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'let srv;',
      'if (mode === "record") { srv = net.createServer((s) => { note("connection"); s.destroy(); }); } else {',
      '  srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { note("request"); s.writeHead(404); s.end(); });',
      '  if (mode === "redirect") srv.on("upgrade", (q, sock) => { note("upgrade"); sock.end("HTTP/1.1 302 Found\\r\\nLocation: " + location + "\\r\\nContent-Length: 0\\r\\n\\r\\n"); });',
      '  else { const wss = new WebSocketServer({ server: srv }); wss.on("connection", (ws) => { note("connection"); ws.once("message", () => note("hello")); }); } }',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), mode, trusted.key, trusted.cert, seen, location], { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in exited ' + String(code))));
    });
    return { port, seen: (): string => read(seen) };
  };
  try {
    const target = await serve('accept');
    const first = await serve('redirect', 'wss://127.0.0.1:' + String(target.port) + '/agent');
    const proxy = await serve('record');
    const url = 'wss://127.0.0.1:' + String(first.port) + '/agent';
    const via = 'http://127.0.0.1:' + String(proxy.port);
    const serverHome = mkTmp('pair-redirect-server-');
    const fleetHome = mkTmp('pair-redirect-fleet-');
    const rec = mkTmp('pair-redirect-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    writeFileSync(join(harnessBin(serverHome), 'ssh'), [
      '#!/usr/bin/env bash',
      'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
      // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
      '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
      'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
      'n=$((n + 1)); echo "$n" > "$REC/count"',
      'cat > "$REC/$n.stdin"',
      'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
      'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
      'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
      '',
    ].join('\n'), { mode: 0o755 });
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C',
      SSL_CERT_FILE: join(pki, 'ca', 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca', 'ca.pem'),
      HTTPS_PROXY: via, https_proxy: via, HTTP_PROXY: via, http_proxy: via, ALL_PROXY: via, all_proxy: via,
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    const before = snapshot(serverHome) + snapshot(fleetHome);
    const r = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', '--agent-url', url, '--json'], { encoding: 'utf8', env, input: '', timeout: 60_000 });
    expect([r.status, r.stdout, r.stderr]).toEqual([13, '{"status":"unmeasured"}\n', '']);
    expect(first.seen(), 'the check reached the endpoint directly and got its redirect').toContain('upgrade');
    expect(target.seen(), 'the redirect was not followed').toBe('');
    expect(proxy.seen(), 'no proxy was used').toBe('');
    expect(snapshot(serverHome) + snapshot(fleetHome), 'nothing written').toBe(before);
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S125
it('pair-status: a wss agent whose certificate the trust store does not hold, or whose certificate names another host, answers unmeasured (13) from the status check and from the pairing step on an empty install; the TLS handshake fails before any hello, so no token is made or sent, and nothing is written', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const pki = mkTmp('pair-unproven-pki-');
  const mint = (name: string, san: string, caDir: string): { key: string; cert: string } => {
    mkdirSync(caDir, { recursive: true });
    const r = spawnSync('bash', ['-c', [
      'set -e',
      '[ -f "$1/ca.pem" ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
      'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$2.key" -out "$2.csr" -subj /CN=pair-fixture-agent',
      'printf "subjectAltName=%s\\n" "$3" > "$2.ext"',
      'openssl x509 -req -in "$2.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$2.pem" -days 2 -extfile "$2.ext"',
    ].join('\n'), 'mint', caDir, join(pki, name), san], { encoding: 'utf8' });
    expect(r.status, 'the fixture PKI: ' + r.stderr).toBe(0);
    return { key: join(pki, name + '.key'), cert: join(pki, name + '.pem') };
  };
  // The trust store holds the fixture CA only. One agent's certificate comes from another CA; the other's is the fixture CA's,
  // but names another host than the URL's.
  const wrongName = mint('wrong-name', 'DNS:other.example.invalid', join(pki, 'ca'));
  const untrusted = mint('untrusted', 'IP:127.0.0.1', join(pki, 'rogue'));
  const aside = mkTmp('pair-unproven-agent-');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const kids: ReturnType<typeof spawn>[] = [];
  let served = 0;
  const serve = async (tls: { key: string; cert: string }) => {
    const seen = join(aside, 'seen-' + String(++served));
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv }); wss.on("connection", (ws) => { note("connection"); ws.once("message", () => note("hello")); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), tls.key, tls.cert, seen], { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in exited ' + String(code))));
    });
    return { port, seen: (): string => read(seen) };
  };
  // The pairing step verifies the fleet box's host key first (spec section 2.2, step 1): the server box already knows it,
  // and a scan answers the same key, so the step never stops at a terminal hand-off here.
  expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'fleet-a', '-f', join(pki, 'host')]).status, 'the fixture host key').toBe(0);
  const hostLine = 'fleet-a ' + read(join(pki, 'host.pub')).trim().split(' ').slice(0, 2).join(' ') + '\n';
  /** `status` on a complete, agreeing pair; `connect` on an empty install, where the step proves the transport for its
   *  --agent-url before it makes a token (spec section 3.4, last paragraph). */
  const run = (url: string, verb: 'status' | 'connect') => {
    const serverHome = mkTmp('pair-unproven-server-');
    const fleetHome = mkTmp('pair-unproven-fleet-');
    const rec = mkTmp('pair-unproven-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + (verb === 'status' ? 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n' : ''), { mode: 0o600 });
    if (verb === 'status') writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), hostLine, { mode: 0o600 });
    writeFileSync(join(harnessBin(serverHome), 'ssh-keyscan'), '#!/bin/sh\nprintf "%s" ' + JSON.stringify(hostLine) + '\n', { mode: 0o755 });
    writeFileSync(join(harnessBin(serverHome), 'ssh'), [
      '#!/usr/bin/env bash',
      'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
      // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
      '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
      'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
      'n=$((n + 1)); echo "$n" > "$REC/count"',
      'cat > "$REC/$n.stdin"',
      'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
      'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
      'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
      '',
    ].join('\n'), { mode: 0o755 });
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C',
      SSL_CERT_FILE: join(pki, 'ca', 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca', 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    const before = snapshot(serverHome) + snapshot(fleetHome);
    const r = spawnSyncGroup('bash', [CCRC, 'pair', verb, 'fleet-a', '--agent-url', url, ...(verb === 'status' ? ['--json'] : [])],
      { encoding: 'utf8', env, input: '', timeout: 60_000 });
    expect(snapshot(serverHome) + snapshot(fleetHome), verb + ': nothing written, no token made').toBe(before);
    return [r.status, r.stdout, r.stderr];
  };
  try {
    for (const tls of [untrusted, wrongName]) {
      const agent = await serve(tls);
      const url = 'wss://127.0.0.1:' + String(agent.port) + '/agent';
      expect(run(url, 'status'), tls.cert).toEqual([13, '{"status":"unmeasured"}\n', '']);
      expect(run(url, 'connect')[0], tls.cert + ': the pairing step on an empty install').toBe(13);
      expect(agent.seen(), tls.cert + ': no connection opened, so no hello carried the token').toBe('');
    }
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S126
it('pair-status: an agent endpoint that is ws on 127.0.0.1, standing for an SSH local forward made by hand, answers unmeasured (13) with no connection and no hello frame, and leaves both boxes\' files byte-identical', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  // A recorder on 127.0.0.1 stands in for the forward's listener. No real forward is needed: the check connects to no ws
  // endpoint at all, whatever stands behind it.
  const aside = mkTmp('pair-loopback-agent-');
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  const recorder = spawn(nodeBin, ['-e', 'const fs = require("fs"); const srv = require("net").createServer((s) => { fs.appendFileSync(process.argv[1], "connection\\n"); s.on("data", () => fs.appendFileSync(process.argv[1], "bytes\\n")); }); srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));', seen],
    { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise<number>((resolve, reject) => {
      recorder.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      recorder.once('exit', (code) => reject(new Error('the recorder exited ' + String(code))));
    });
    const url = 'ws://127.0.0.1:' + String(port) + '/agent';
    const serverHome = mkTmp('pair-loopback-server-');
    const fleetHome = mkTmp('pair-loopback-fleet-');
    const rec = mkTmp('pair-loopback-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    writeFileSync(join(harnessBin(serverHome), 'ssh'), [
      '#!/usr/bin/env bash',
      'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
      // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
      '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
      'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
      'n=$((n + 1)); echo "$n" > "$REC/count"',
      'cat > "$REC/$n.stdin"',
      'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
      'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
      'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
      '',
    ].join('\n'), { mode: 0o755 });
    const env = ccrcContainedEnv(serverHome, { PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C' }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    const before = snapshot(serverHome) + snapshot(fleetHome);
    const plain = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', '--agent-url', url], { encoding: 'utf8', env, input: '', timeout: 60_000 });
    expect([plain.status, plain.stdout, plain.stderr]).toEqual([13, 'unmeasured\n', '']);
    const r = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', '--agent-url', url, '--json'], { encoding: 'utf8', env, input: '', timeout: 60_000 });
    expect([r.status, r.stdout, r.stderr]).toEqual([13, '{"status":"unmeasured"}\n', '']);
    expect(read(seen), 'no connection, so no hello frame').toBe('');
    expect(snapshot(serverHome) + snapshot(fleetHome), 'both boxes\' files are byte-identical').toBe(before);
  } finally {
    recorder.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S127
it('pair-status: a pairing over wss with a certificate the trust store holds reads exactly paired (0), plain and as JSON, and leaves both boxes\' files byte-identical', async () => {
  const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const pki = mkTmp('pair-kept-pki-');
  const mint = (name: string, san: string, caDir: string): { key: string; cert: string } => {
    mkdirSync(caDir, { recursive: true });
    const r = spawnSync('bash', ['-c', [
      'set -e',
      '[ -f "$1/ca.pem" ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
      'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$2.key" -out "$2.csr" -subj /CN=pair-fixture-agent',
      'printf "subjectAltName=%s\\n" "$3" > "$2.ext"',
      'openssl x509 -req -in "$2.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$2.pem" -days 2 -extfile "$2.ext"',
    ].join('\n'), 'mint', caDir, join(pki, name), san], { encoding: 'utf8' });
    expect(r.status, 'the fixture PKI: ' + r.stderr).toBe(0);
    return { key: join(pki, name + '.key'), cert: join(pki, name + '.pem') };
  };
  const trusted = mint('agent', 'IP:127.0.0.1', join(pki, 'ca'));
  const aside = mkTmp('pair-kept-agent-');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  const agent = spawn(nodeBin, ['-e', [
    'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
    'const [key, cert, tokenFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
    'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
    'const want = fs.readFileSync(tokenFile, "utf8").trim(); const wss = new WebSocketServer({ server: srv });',
    'wss.on("connection", (ws) => ws.once("message", (data) => {',
    '  let hello = null; try { hello = JSON.parse(String(data)); } catch (e) { hello = null; }',
    '  const right = hello !== null && hello.t === "hello" && hello.token === want; note(right ? "right" : "wrong");',
    '  if (right) { ws.send(JSON.stringify({ t: "ready", v: 1 })); return; }',
    '  ws.close(4401, "unauthorized"); }));',
    'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
  ].join('\n'), trusted.key, trusted.cert, join(aside, 'token'), seen], { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise<number>((resolve, reject) => {
      agent.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      agent.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    const url = 'wss://127.0.0.1:' + String(port) + '/agent';
    const serverHome = mkTmp('pair-kept-server-');
    const fleetHome = mkTmp('pair-kept-fleet-');
    const rec = mkTmp('pair-kept-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + 'CCRC_AGENT_URL=' + url + '\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\n', { mode: 0o600 });
    writeFileSync(join(harnessBin(serverHome), 'ssh'), [
      '#!/usr/bin/env bash',
      'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome),
      // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
      '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
      'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
      'n=$((n + 1)); echo "$n" > "$REC/count"',
      'cat > "$REC/$n.stdin"',
      'while [ $# -gt 0 ]; do case "$1" in -[BbcDEeFIiJLlmoOpQRSWw]) shift 2 ;; -*) shift ;; *) shift; break ;; esac; done',
      'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
      'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
      '',
    ].join('\n'), { mode: 0o755 });
    // The fixture trust store holds only the fixture CA, which no box's own store holds.
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C',
      SSL_CERT_FILE: join(pki, 'ca', 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca', 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    const before = snapshot(serverHome) + snapshot(fleetHome);
    const plain = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', '--agent-url', url], { encoding: 'utf8', env, input: '', timeout: 60_000 });
    expect([plain.status, plain.stdout, plain.stderr]).toEqual([0, 'paired\n', '']);
    const r = spawnSyncGroup('bash', [CCRC, 'pair', 'status', 'fleet-a', '--agent-url', url, '--json'], { encoding: 'utf8', env, input: '', timeout: 60_000 });
    expect([r.status, r.stdout, r.stderr]).toEqual([0, '{"status":"paired"}\n', '']);
    expect(read(seen).split('\n').filter((l) => l === 'right').length, 'the agent was shown the pairing\'s token on each run').toBe(2);
    expect(snapshot(serverHome) + snapshot(fleetHome), 'both boxes\' files are byte-identical').toBe(before);
  } finally {
    agent.kill('SIGKILL');
  }
}, 300_000);

// The pair-step slice of the host-pairing spec (2026-12-21, sections 2, 2.2, 3 and 6; plan steps 3 and 4): `ccrc pair connect`
// pairs the two boxes, and a re-run resumes an interrupted step only on proof. Each block below pins the scenario its pin
// names, and builds its own fixtures: the server box's and the fleet box's homes; a recorded transport (`ssh`, `scp`, `sftp`
// and `ssh-keyscan` stand-ins first on the server box's PATH) that checks the fleet box's host key against the server box's
// own known hosts as ssh does, runs each remote command with the fleet box's home and a clean environment, copies each `scp`
// file into that home at its source's mode, and records every call's arguments, environment, standard input, remote trace and
// what stood on both boxes before and after it; a `node` that records its arguments and environment; and a `wss` agent on
// 127.0.0.1, signed by a fixture CA only the fixture trust store holds, which accepts the token the fleet home has committed,
// read at each hello. The transport can be armed to stop the step where a crash would: `record` kills it at its first call
// once the pending record stands, `fleet` right after the call that committed the fleet side, and `both` at its first call
// once both sides stand; `drop` fails that first call after the record as a lost connection, and `plant` puts another
// pairing at the fleet side right after the token's file is copied there. Nothing here knows the record's format, the
// token file's place or the pairing id's spelling: each case reaches its state by running the step, and reads what it made.
// @promise OVD-S131
it('pair-step: on two boxes neither has paired, the step checks the route and host key first, makes the token privately at 0600, writes the pending record by a rename before either commit, moves the token once by scp as a 0600 file, commits the fleet side and then the server side once each by a rename, checks the status again and removes the record; it answers 0, and 2 before SSH, 12 and 13 with nothing written and no token made', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const tokenIn = (p: string): string => (/^CCRC_AGENT_TOKEN=(.*)$/m.exec(peek(p)) ?? ['', ''])[1];
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), String(st.ino), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const status = (b: Awaited<ReturnType<typeof rig>>) => {
    const plain = run(b, ['status', 'fleet-a', '--agent-url', b.url]);
    const machine = run(b, ['status', 'fleet-a', '--agent-url', b.url, '--json']);
    expect([plain.stderr, machine.stderr, machine.code], 'the status check: stderr empty, one exit').toEqual(['', '', plain.code]);
    return { code: machine.code, json: JSON.parse(machine.stdout || 'null'), plain: plain.stdout };
  };
  const fresh = (b: Awaited<ReturnType<typeof rig>>) => ({
    server: files(b.serverHome).filter((p) => !b.server.includes(p)), fleet: files(b.fleetHome).filter((p) => !b.fleet.includes(p)) });
  const carriers = (b: Awaited<ReturnType<typeof rig>>, secret: string, keep: string[] = []): string[] => [
    ...readdirSync(b.rec).filter((n) => /\.(argv|env|stdin|remote|pending)$/.test(n) || n.startsWith('node.')).filter((n) => peek(join(b.rec, n)).includes(secret)),
    ...files(b.serverHome).filter((p) => p !== '.ccrc/ccrc.env' && !keep.includes(p) && peek(join(b.serverHome, p)).includes(secret)).map((p) => 'server ' + p),
    ...files(b.fleetHome).filter((p) => p !== '.ccrc/agent.env' && peek(join(b.fleetHome, p)).includes(secret)).map((p) => 'fleet ' + p),
    ...b.out.filter((o) => o.includes(secret)).map(() => 'output'),
  ];
  const calls = (b: Awaited<ReturnType<typeof rig>>) => Array.from({ length: Number(peek(join(b.rec, 'count')).trim() || '0') }, (_, i) => String(i + 1))
    .map((n) => ({
      n, tool: peek(join(b.rec, n + '.tool')).trim(), host: peek(join(b.rec, n + '.host')).trim(),
      before: peek(join(b.rec, n + '.before')).trim(), after: peek(join(b.rec, n + '.after')).trim(), pending: peek(join(b.rec, n + '.pending')),
      files: peek(join(b.rec, n + '.files')).split('\n').filter((l) => l !== ''), copied: peek(join(b.rec, n + '.copied')).split('\n').filter((l) => l !== ''),
      marks: ['relaxed', 'prompting', 'forwarded', 'desktop'].filter((m) => existsSync(join(b.rec, n + '.' + m))),
    }));
  try {
    const b = await rig();
    const watched = join(mkTmp('pair-step-watch-'), 'events');
    writeFileSync(watched, '');
    const w = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const [log, ...dirs] = process.argv.slice(1);',
      'for (const d of dirs) fs.watch(d, (ev, name) => fs.appendFileSync(log, d + " " + ev + " " + String(name) + "\\n"));',
      'console.log("ready");',
    ].join('\n'), watched, join(b.serverHome, '.ccrc'), join(b.fleetHome, '.ccrc')], { stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(w);
    await new Promise<void>((resolve, reject) => {
      w.stdout!.once('data', () => resolve());
      w.once('exit', (code) => reject(new Error('the watcher exited ' + String(code))));
    });
    const r = run(b, ['connect', 'fleet-a', '--agent-url', b.url]);
    expect(r.code, r.stderr).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const events = peek(watched).split('\n').filter((l) => l !== '');
    const T = tokenIn(join(b.serverHome, '.ccrc', 'ccrc.env'));
    expect(T, 'the step made a token of at least 32 bytes, in hex').toMatch(/^[0-9a-f]{64,}$/);
    expect(tokenIn(join(b.fleetHome, '.ccrc', 'agent.env')), 'both sides hold that one token').toBe(T);
    for (const f of [join(b.serverHome, '.ccrc', 'ccrc.env'), join(b.fleetHome, '.ccrc', 'agent.env')]) expect(lstatSync(f).mode & 0o777, f).toBe(0o600);
    const kept = ['CCRC_ROLE=server', 'CCRC_FLEET=remote', 'CCRC_ORIGIN=https://server-a.example.invalid'];
    const serverLines = peek(join(b.serverHome, '.ccrc', 'ccrc.env')).split('\n');
    expect(serverLines.filter((l) => kept.includes(l)), 'the server side keeps every line it held, in order').toEqual(kept);
    expect(serverLines, 'and gains the agent endpoint as given').toContain('CCRC_AGENT_URL=' + b.url);
    const fleetUrl = /^CCRC_SERVER_URL=(.*)$/m.exec(peek(join(b.fleetHome, '.ccrc', 'agent.env')))?.[1] ?? 'none:';
    expect(new URL(fleetUrl).origin, 'the fleet side names the server origin').toBe('https://server-a.example.invalid');
    const s = status(b);
    expect([s.code, s.json, s.plain]).toEqual([0, { status: 'paired' }, 'paired\n']);
    expect(b.seen(), 'the agent accepted the new token').toContain('right');
    expect(fresh(b), 'no record, token file or temporary file is left on either box').toEqual({ server: [], fleet: ['.ccrc/agent.env'] });
    expect(carriers(b, T), 'the token rode nothing').toEqual([]);
    // The order, from what stood on both boxes at each call of the transport.
    const c = calls(b);
    for (const k of c) expect(k.marks, 'call ' + k.n + ': strict host keys, batch mode, no forwarding, no desktop agent').toEqual([]);
    expect(c[0]?.before, 'the first call, the route and its host key, comes before the record').toBe('');
    expect(c[0]?.files.filter((f) => !b.server.includes(f.split(' ')[0] ?? '')), 'and before any token file').toEqual([]);
    const moves = c.filter((k) => k.tool === 'scp');
    expect(moves.length, 'the token moved once, by scp, as a file').toBe(1);
    const m = moves[0]!;
    expect([m.before, m.host], 'with the record standing and neither side committed').toEqual(['record', 'fleet-a']);
    for (const f of m.files.filter((x) => !b.server.includes(x.split(' ')[0] ?? ''))) expect(f, 'every file the step had made was private').toMatch(/ 600$/);
    expect(m.copied, 'one file, at 0600, to a temporary name').toEqual([expect.stringMatching(/^600 (?!\.ccrc\/agent\.env$)\S+$/)]);
    expect(m.pending, 'the record holds the token\'s digest').toMatch(new RegExp(sha(T) + '|' + sha(T + '\n')));
    expect(m.pending, 'never the token').not.toContain(T);
    expect(m.pending, 'the agent endpoint').toContain('127.0.0.1:' + new URL(b.url).port + '/agent');
    expect(m.pending, 'the server origin').toContain('server-a.example.invalid');
    expect(m.pending, 'the destination').toContain('fleet-a');
    const fp = spawnSync('ssh-keygen', ['-lf', join(pki, 'host.pub')], { encoding: 'utf8' }).stdout.split(' ')[1] ?? 'none';
    expect([fp, pub('host').split(' ')[1] ?? 'none'].some((x) => m.pending.includes(x)), 'the verified host key').toBe(true);
    const commit = c.find((k) => !k.before.endsWith('fleet') && k.after.endsWith('fleet'));
    expect([commit?.before, commit?.after], 'the fleet side was committed with the record standing, the server side not yet').toEqual(['record', 'record fleet']);
    expect(c.indexOf(m), 'after the token moved').toBeLessThan(c.indexOf(commit!));
    expect(c.flatMap((k) => [k.before, k.after]), 'the server side never came before the fleet side').not.toContain('record server');
    expect(c.map((k) => k.before), 'the status was checked again with both committed and the record standing').toContain('record server fleet');
    const ev = (home: string, name: string, kind: string): number => events.filter((l) => l === join(home, '.ccrc') + ' ' + kind + ' ' + name).length;
    expect(ev(b.serverHome, 'pair.pending', 'change'), 'the record was never written in place').toBe(0);
    expect(ev(b.serverHome, 'pair.pending', 'rename'), 'it was placed by a rename, and removed').toBeGreaterThanOrEqual(2);
    expect([ev(b.serverHome, 'ccrc.env', 'rename'), ev(b.serverHome, 'ccrc.env', 'change')], 'the server side was committed once, by a rename').toEqual([1, 0]);
    expect([ev(b.fleetHome, 'agent.env', 'rename'), ev(b.fleetHome, 'agent.env', 'change')], 'the fleet side was committed once, by a rename').toEqual([1, 0]);
    // The step's other exits, each with nothing written and no token made.
    const e = await rig();
    const before = snapshot(e.serverHome) + snapshot(e.fleetHome);
    for (const args of [['connect'], ['connect', 'fleet-a'], ['connect', 'fleet-a', '--agent-url'], ['connect', 'fleet-a', '--agent-url', e.url, '--json'],
      ['connect', 'fleet-a', '--agent-url', e.url, '--agent-url', e.url], ['connect', 'fleet-a', 'fleet-b', '--agent-url', e.url],
      ['connect', '-oProxyCommand=marker-a', '--agent-url', e.url], ['connect', 'fleet-a', '--agent-url', 'wss://marker-b@127.0.0.1/agent'],
      ['connect', 'fleet-a', '--agent-url', e.url, '--server-url', 'https://marker-c.example.invalid']]) {
      const x = run(e, args);
      expect(x.code, args.join(' ')).toBe(2);
      expect(x.stdout + x.stderr, args.join(' ')).not.toMatch(/marker-/);
    }
    expect(calls(e), 'no bad form asked SSH').toEqual([]);
    expect(run(e, ['connect', 'fleet-gone', '--agent-url', e.url]).code, 'a destination SSH cannot reach').toBe(12);
    writeFileSync(join(e.rec, 'down'), '');
    expect(run(e, ['connect', 'fleet-a', '--agent-url', e.url]).code, 'a route that refuses the connection').toBe(12);
    rmSync(join(e.rec, 'down'));
    expect(run(e, ['connect', 'fleet-a', '--agent-url', 'ws://127.0.0.1:' + new URL(e.url).port + '/agent']).code, 'a plaintext agent link').toBe(13);
    expect(snapshot(e.serverHome) + snapshot(e.fleetHome), 'nothing written, and no token made').toBe(before);
    expect(e.seen(), 'no agent was reached').toEqual([]);
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S132
it('pair-step: a pairing that already stands, made by hand or by the step, is only verified: the step answers 0 and writes, adopts or rotates nothing; a mismatch answers 11 and writes nothing; and a pairing that appears at either side while the step runs is never replaced', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const tokenIn = (p: string): string => (/^CCRC_AGENT_TOKEN=(.*)$/m.exec(peek(p)) ?? ['', ''])[1];
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), String(st.ino), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const status = (b: Awaited<ReturnType<typeof rig>>) => {
    const plain = run(b, ['status', 'fleet-a', '--agent-url', b.url]);
    const machine = run(b, ['status', 'fleet-a', '--agent-url', b.url, '--json']);
    expect([plain.stderr, machine.stderr, machine.code], 'the status check: stderr empty, one exit').toEqual(['', '', plain.code]);
    return { code: machine.code, json: JSON.parse(machine.stdout || 'null'), plain: plain.stdout };
  };
  const fresh = (b: Awaited<ReturnType<typeof rig>>) => ({
    server: files(b.serverHome).filter((p) => !b.server.includes(p)), fleet: files(b.fleetHome).filter((p) => !b.fleet.includes(p)) });
  const calls = (b: Awaited<ReturnType<typeof rig>>) => Array.from({ length: Number(peek(join(b.rec, 'count')).trim() || '0') }, (_, i) => String(i + 1))
    .map((n) => ({
      n, tool: peek(join(b.rec, n + '.tool')).trim(), host: peek(join(b.rec, n + '.host')).trim(),
      before: peek(join(b.rec, n + '.before')).trim(), after: peek(join(b.rec, n + '.after')).trim(), pending: peek(join(b.rec, n + '.pending')),
      files: peek(join(b.rec, n + '.files')).split('\n').filter((l) => l !== ''), copied: peek(join(b.rec, n + '.copied')).split('\n').filter((l) => l !== ''),
      marks: ['relaxed', 'prompting', 'forwarded', 'desktop'].filter((m) => existsSync(join(b.rec, n + '.' + m))),
    }));
  const pairBy = (b: Awaited<ReturnType<typeof rig>>, serverToken: string, fleetToken: string, fleetOrigin = 'https://server-a.example.invalid'): void => {
    writeFileSync(join(b.serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + 'CCRC_AGENT_URL=' + b.url + '\nCCRC_AGENT_TOKEN=' + serverToken + '\n', { mode: 0o600 });
    writeFileSync(join(b.fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=' + fleetOrigin + '\nCCRC_AGENT_TOKEN=' + fleetToken + '\n', { mode: 0o600 });
  };
  try {
    // A pairing made by hand, before the step existed: verified read-only, never adopted.
    const h = await rig();
    const H = randomBytes(32).toString('hex');
    pairBy(h, H, H);
    const hand = snapshot(h.serverHome) + snapshot(h.fleetHome);
    const k = run(h, ['connect', 'fleet-a', '--agent-url', h.url]);
    expect(k.code, k.stderr).toBe(0);
    expect(snapshot(h.serverHome) + snapshot(h.fleetHome), 'a pairing made by hand is verified, never adopted, rewritten or rotated').toBe(hand);
    expect(h.seen(), 'the agent was shown its token').toContain('right');
    expect(calls(h).filter((c) => c.tool !== 'ssh'), 'no token moved').toEqual([]);
    // A pairing the step made: a second run only verifies it.
    const s = await rig();
    const first = run(s, ['connect', 'fleet-a', '--agent-url', s.url]);
    expect(first.code, first.stderr).toBe(0);
    const T = tokenIn(join(s.serverHome, '.ccrc', 'ccrc.env'));
    expect(T, 'the step made a token').toMatch(/^[0-9a-f]{64,}$/);
    const made = snapshot(s.serverHome) + snapshot(s.fleetHome);
    const moved = calls(s).length;
    const again = run(s, ['connect', 'fleet-a', '--agent-url', s.url]);
    expect(again.code, again.stderr).toBe(0);
    expect(snapshot(s.serverHome) + snapshot(s.fleetHome), 'the second run wrote nothing').toBe(made);
    expect(calls(s).slice(moved).filter((c) => c.tool !== 'ssh'), 'and moved no token').toEqual([]);
    expect([tokenIn(join(s.serverHome, '.ccrc', 'ccrc.env')), tokenIn(join(s.fleetHome, '.ccrc', 'agent.env'))], 'and rotated nothing').toEqual([T, T]);
    // A mismatch, of the token or of an address, is reported and nothing is written.
    for (const [serverToken, fleetToken, origin, keys] of [
      [randomBytes(32).toString('hex'), randomBytes(32).toString('hex'), 'https://server-a.example.invalid', ['CCRC_AGENT_TOKEN']],
      [H, H, 'https://server-b.example.invalid', ['CCRC_SERVER_URL']],
    ] as const) {
      const m = await rig();
      pairBy(m, serverToken, fleetToken, origin);
      const before = snapshot(m.serverHome) + snapshot(m.fleetHome);
      const r = run(m, ['connect', 'fleet-a', '--agent-url', m.url]);
      expect(r.code, r.stderr).toBe(11);
      const st = status(m);
      expect([st.code, st.json], 'the status names the keys that disagree').toEqual([11, { status: 'mismatch', keys: [...keys] }]);
      expect(snapshot(m.serverHome) + snapshot(m.fleetHome), 'nothing written on either box').toBe(before);
      expect(m.seen(), 'the agent was shown no token').not.toContain('right');
      expect(calls(m).filter((c) => c.tool !== 'ssh'), 'no token moved').toEqual([]);
    }
    // A pairing that appears at the fleet side after the token is copied there: the no-clobber rename refuses, 11.
    const p = await rig();
    const foreign = 'CCRC_SERVER_URL=https://server-b.example.invalid\nCCRC_AGENT_TOKEN=' + randomBytes(32).toString('hex') + '\n';
    writeFileSync(join(p.rec, 'foreign'), foreign);
    writeFileSync(join(p.rec, 'arm'), 'plant');
    const serverBefore = read(join(p.serverHome, '.ccrc', 'ccrc.env'));
    const r = run(p, ['connect', 'fleet-a', '--agent-url', p.url]);
    expect(existsSync(join(p.rec, 'arm')), 'the race was run').toBe(false);
    expect(r.code, r.stderr).toBe(11);
    expect(read(join(p.fleetHome, '.ccrc', 'agent.env')), 'the pairing that appeared is kept, byte for byte').toBe(foreign);
    expect(lstatSync(join(p.fleetHome, '.ccrc', 'agent.env')).mode & 0o777).toBe(0o600);
    expect(read(join(p.serverHome, '.ccrc', 'ccrc.env')), 'and the server side was not committed').toBe(serverBefore);
    expect(fresh(p).fleet, 'the token file copied there is gone').toEqual(['.ccrc/agent.env']);
    expect(p.seen(), 'the agent was shown no token').not.toContain('right');
    // And one that appears at the server side after the fleet side was committed: refused the same way.
    const q = await rig();
    const planted = 'CCRC_AGENT_URL=wss://127.0.0.1:9/agent\nCCRC_AGENT_TOKEN=' + randomBytes(32).toString('hex') + '\n';
    writeFileSync(join(q.rec, 'foreign'), planted);
    writeFileSync(join(q.rec, 'arm'), 'plantserver');
    const serverText = read(join(q.serverHome, '.ccrc', 'ccrc.env'));
    const r2 = run(q, ['connect', 'fleet-a', '--agent-url', q.url]);
    expect(existsSync(join(q.rec, 'arm')), 'the race was run').toBe(false);
    expect(r2.code, r2.stderr).toBe(11);
    expect(read(join(q.serverHome, '.ccrc', 'ccrc.env')), 'the server side that appeared is kept, byte for byte').toBe(serverText + planted);
    expect(q.seen(), 'the agent was shown no token').not.toContain('right');
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S134
it('pair-step: under an inherited environment that exports the names the reads use and turns on allexport and xtrace on both boxes, an interrupted step, the status checks and the resume put the token in no output, log, argument list, child environment, standard input, transport record, leftover file or settings view', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const tokenIn = (p: string): string => (/^CCRC_AGENT_TOKEN=(.*)$/m.exec(peek(p)) ?? ['', ''])[1];
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const carriers = (b: Awaited<ReturnType<typeof rig>>, secret: string, keep: string[] = []): string[] => [
    ...readdirSync(b.rec).filter((n) => /\.(argv|env|stdin|remote|pending)$/.test(n) || n.startsWith('node.')).filter((n) => peek(join(b.rec, n)).includes(secret)),
    ...files(b.serverHome).filter((p) => p !== '.ccrc/ccrc.env' && !keep.includes(p) && peek(join(b.serverHome, p)).includes(secret)).map((p) => 'server ' + p),
    ...files(b.fleetHome).filter((p) => p !== '.ccrc/agent.env' && peek(join(b.fleetHome, p)).includes(secret)).map((p) => 'fleet ' + p),
    ...b.out.filter((o) => o.includes(secret)).map(() => 'output'),
  ];
  try {
    const b = await rig();
    // The inherited environment of fix round 1 (F1), widened: every name a read uses or a step may use arrives exported,
    // allexport and xtrace are on in this shell, and the fleet box's remote shell starts with both on too.
    const NAMES = ['PSS_TOKEN', 'PFS_TOKEN', 'BUE_VAL', 'v', 'out', 'rest', 'line', 'tok', 'token', 'TOKEN', 'secret', 'value', 'key'];
    const hostile = { SHELLOPTS: 'allexport:xtrace', ...Object.fromEntries(NAMES.map((n) => [n, 'pair-f1-marker'])) };
    writeFileSync(join(b.rec, 'fleetopts'), 'allexport:xtrace');
    // Every common tool either box's shell may start is recorded, its arguments and its environment, then run.
    const bin = harnessBin(b.serverHome);
    writeFileSync(join(bin, 'pair-recorder'), [
      '#!/bin/sh',
      'me=${0##*/}',
      '{ printf "%s\\n" "$me $*" >> ' + JSON.stringify(join(b.rec, 'tools.argv')) + '; /usr/bin/env >> ' + JSON.stringify(join(b.rec, 'tools.env')) + '; } 2>/dev/null',
      'for d in /usr/local/bin /usr/bin /bin; do [ -x "$d/$me" ] && exec "$d/$me" "$@"; done',
      'echo "$me: not found" >&2; exit 127',
      '',
    ].join('\n'), { mode: 0o755 });
    for (const t of ['mv', 'rm', 'cp', 'cat', 'chmod', 'ln', 'install', 'mktemp', 'sha256sum', 'od', 'tr', 'grep', 'cut', 'awk', 'sed', 'head',
      'tail', 'openssl', 'base64', 'xxd', 'dd', 'tee', 'ssh-keygen', 'sort', 'stat', 'find', 'touch', 'printf', 'echo']) {
      if (!existsSync(join(bin, t))) symlinkSync(join(bin, 'pair-recorder'), join(bin, t));
    }
    writeFileSync(join(b.rec, 'arm'), 'record');
    const cut = run(b, ['connect', 'fleet-a', '--agent-url', b.url], hostile);
    expect(cut.signal, 'the step was stopped once its record stood').toBe('SIGKILL');
    for (const form of [[], ['--json']]) {
      const x = run(b, ['status', 'fleet-a', '--agent-url', b.url, ...form], hostile);
      expect(x.code, 'the status check reads the interrupted step').toBe(10);
    }
    const r = run(b, ['connect', 'fleet-a', '--agent-url', b.url], hostile);
    expect(r.code, r.stderr).toBe(0);
    const done = run(b, ['status', 'fleet-a', '--agent-url', b.url, '--json'], hostile);
    expect([done.code, done.stdout]).toEqual([0, '{"status":"paired"}\n']);
    const T = tokenIn(join(b.serverHome, '.ccrc', 'ccrc.env'));
    expect(T, 'the step made a token').toMatch(/^[0-9a-f]{64,}$/);
    expect(tokenIn(join(b.fleetHome, '.ccrc', 'agent.env')), 'both sides hold it').toBe(T);
    // The box's settings view, the document a settings export carries, after the pairing.
    const view = spawnSync('bash', [CCRC, 'settings', '--json'], { encoding: 'utf8', env: b.env, input: '' });
    expect(view.status, view.stderr).toBe(0);
    expect(JSON.parse(view.stdout), 'the settings view is a document').toBeTypeOf('object');
    b.out.push(view.stdout + view.stderr);
    expect(carriers(b, T), 'the token rode nothing but the two committed sides').toEqual([]);
    // The checks above were real: the trace ran on both boxes, the tools were recorded, node was started.
    expect(b.out.some((o) => /^\++ /m.test(o)), 'xtrace was on in this box\'s shell').toBe(true);
    expect(readdirSync(b.rec).filter((n) => n.endsWith('.remote')).some((n) => /^\++ /m.test(peek(join(b.rec, n)))), 'and in the fleet box\'s').toBe(true);
    expect(peek(join(b.rec, 'tools.argv')).split('\n').length, 'the tools either shell started were recorded').toBeGreaterThan(10);
    expect(peek(join(b.rec, 'node.env')), 'node was started, with an environment').toContain('PATH=');
    expect(b.seen(), 'and the agent was shown the token').toContain('right');
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S135
it('pair-step: a step stopped right after the fleet side was committed reads {"status":"not-paired","interrupted":"one-side"}; the re-run commits only the server side, with the same token, rewrites nothing and moves no token again, and the status then reads paired; a retry stopped after its record and again after the fleet side ends the same way', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const tokenIn = (p: string): string => (/^CCRC_AGENT_TOKEN=(.*)$/m.exec(peek(p)) ?? ['', ''])[1];
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const status = (b: Awaited<ReturnType<typeof rig>>) => {
    const plain = run(b, ['status', 'fleet-a', '--agent-url', b.url]);
    const machine = run(b, ['status', 'fleet-a', '--agent-url', b.url, '--json']);
    expect([plain.stderr, machine.stderr, machine.code], 'the status check: stderr empty, one exit').toEqual(['', '', plain.code]);
    return { code: machine.code, json: JSON.parse(machine.stdout || 'null'), plain: plain.stdout };
  };
  const fresh = (b: Awaited<ReturnType<typeof rig>>) => ({
    server: files(b.serverHome).filter((p) => !b.server.includes(p)), fleet: files(b.fleetHome).filter((p) => !b.fleet.includes(p)) });
  const calls = (b: Awaited<ReturnType<typeof rig>>) => Array.from({ length: Number(peek(join(b.rec, 'count')).trim() || '0') }, (_, i) => String(i + 1))
    .map((n) => ({
      n, tool: peek(join(b.rec, n + '.tool')).trim(), host: peek(join(b.rec, n + '.host')).trim(),
      before: peek(join(b.rec, n + '.before')).trim(), after: peek(join(b.rec, n + '.after')).trim(), pending: peek(join(b.rec, n + '.pending')),
      files: peek(join(b.rec, n + '.files')).split('\n').filter((l) => l !== ''), copied: peek(join(b.rec, n + '.copied')).split('\n').filter((l) => l !== ''),
      marks: ['relaxed', 'prompting', 'forwarded', 'desktop'].filter((m) => existsSync(join(b.rec, n + '.' + m))),
    }));
  try {
    const b = await rig();
    const serverEnv = join(b.serverHome, '.ccrc', 'ccrc.env');
    const fleetEnv = join(b.fleetHome, '.ccrc', 'agent.env');
    writeFileSync(join(b.rec, 'arm'), 'fleet');
    const cut = run(b, ['connect', 'fleet-a', '--agent-url', b.url]);
    expect(cut.signal, 'the step was stopped right after the fleet side was committed').toBe('SIGKILL');
    const T = tokenIn(fleetEnv);
    expect(T, 'the fleet side holds the token').toMatch(/^[0-9a-f]{64,}$/);
    expect(tokenIn(serverEnv), 'the server side is not committed').toBe('');
    const st = lstatSync(fleetEnv);
    const kept = [st.ino, st.mtimeMs, st.mode, read(fleetEnv)];
    const one = status(b);
    expect([one.code, one.json, one.plain], 'one side committed, proven').toEqual([10, { status: 'not-paired', interrupted: 'one-side' }, 'not-paired\n']);
    const n0 = calls(b).length;
    const r = run(b, ['connect', 'fleet-a', '--agent-url', b.url]);
    expect(r.code, r.stderr).toBe(0);
    expect(tokenIn(serverEnv), 'the server side was committed with the same token').toBe(T);
    expect(lstatSync(serverEnv).mode & 0o777).toBe(0o600);
    const now = lstatSync(fleetEnv);
    expect([now.ino, now.mtimeMs, now.mode, read(fleetEnv)], 'the fleet side was not rewritten').toEqual(kept);
    expect(calls(b).slice(n0).filter((c) => c.tool !== 'ssh'), 'and the token was not moved again').toEqual([]);
    const done = status(b);
    expect([done.code, done.json, done.plain]).toEqual([0, { status: 'paired' }, 'paired\n']);
    expect(b.seen(), 'the agent accepted it').toContain('right');
    expect(fresh(b), 'no record or token file is left').toEqual({ server: [], fleet: ['.ccrc/agent.env'] });
    // A retry that repeats a re-run: stopped once its record stood, stopped again right after the fleet side, then run to the end.
    const c = await rig();
    writeFileSync(join(c.rec, 'arm'), 'record');
    expect(run(c, ['connect', 'fleet-a', '--agent-url', c.url]).signal, 'the first run was stopped once its record stood').toBe('SIGKILL');
    const P0 = read(join(c.serverHome, '.ccrc', 'pair.pending'));
    const first = status(c);
    expect([first.code, first.json]).toEqual([10, { status: 'not-paired', interrupted: 'record-only' }]);
    writeFileSync(join(c.rec, 'arm'), 'fleet');
    expect(run(c, ['connect', 'fleet-a', '--agent-url', c.url]).signal, 'the re-run was stopped right after the fleet side').toBe('SIGKILL');
    const second = status(c);
    expect([second.code, second.json]).toEqual([10, { status: 'not-paired', interrupted: 'one-side' }]);
    const last = run(c, ['connect', 'fleet-a', '--agent-url', c.url]);
    expect(last.code, last.stderr).toBe(0);
    const T2 = tokenIn(join(c.serverHome, '.ccrc', 'ccrc.env'));
    expect(tokenIn(join(c.fleetHome, '.ccrc', 'agent.env')), 'both sides hold one token').toBe(T2);
    expect([sha(T2), sha(T2 + '\n')].some((d) => P0.includes(d)), 'the token the first run recorded: none was made again').toBe(true);
    expect(calls(c).filter((x) => x.copied.length > 0).length, 'the token was copied to the fleet box once in all').toBe(1);
    const end = status(c);
    expect([end.code, end.json]).toEqual([0, { status: 'paired' }]);
    expect(fresh(c), 'no record or token file is left').toEqual({ server: [], fleet: ['.ccrc/agent.env'] });
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S136
it('pair-step: a step stopped once its record stood, before either commit, reads {"status":"not-paired","interrupted":"record-only"}, and the re-run commits both sides with the recorded token, makes no other; a re-run whose connection drops answers 12 and writes nothing; a token file with no record is discarded and the re-run starts again with a new token', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const tokenIn = (p: string): string => (/^CCRC_AGENT_TOKEN=(.*)$/m.exec(peek(p)) ?? ['', ''])[1];
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), String(st.ino), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const status = (b: Awaited<ReturnType<typeof rig>>) => {
    const plain = run(b, ['status', 'fleet-a', '--agent-url', b.url]);
    const machine = run(b, ['status', 'fleet-a', '--agent-url', b.url, '--json']);
    expect([plain.stderr, machine.stderr, machine.code], 'the status check: stderr empty, one exit').toEqual(['', '', plain.code]);
    return { code: machine.code, json: JSON.parse(machine.stdout || 'null'), plain: plain.stdout };
  };
  const fresh = (b: Awaited<ReturnType<typeof rig>>) => ({
    server: files(b.serverHome).filter((p) => !b.server.includes(p)), fleet: files(b.fleetHome).filter((p) => !b.fleet.includes(p)) });
  try {
    const b = await rig();
    writeFileSync(join(b.rec, 'arm'), 'record');
    expect(run(b, ['connect', 'fleet-a', '--agent-url', b.url]).signal, 'the step was stopped once its record stood').toBe('SIGKILL');
    const P0 = read(join(b.serverHome, '.ccrc', 'pair.pending'));
    expect(tokenIn(join(b.serverHome, '.ccrc', 'ccrc.env')), 'the server side is not committed').toBe('');
    expect(fresh(b).fleet, 'nor the fleet side, and no token was copied there').toEqual([]);
    const first = status(b);
    expect([first.code, first.json, first.plain], 'the record proven, neither side committed').toEqual([10, { status: 'not-paired', interrupted: 'record-only' }, 'not-paired\n']);
    const r = run(b, ['connect', 'fleet-a', '--agent-url', b.url]);
    expect(r.code, r.stderr).toBe(0);
    const T = tokenIn(join(b.serverHome, '.ccrc', 'ccrc.env'));
    expect(T, 'the server side was committed').toMatch(/^[0-9a-f]{64,}$/);
    expect(tokenIn(join(b.fleetHome, '.ccrc', 'agent.env')), 'and the fleet side, with the same token').toBe(T);
    expect([sha(T), sha(T + '\n')].some((d) => P0.includes(d)), 'the recorded token: none was made again').toBe(true);
    const done = status(b);
    expect([done.code, done.json]).toEqual([0, { status: 'paired' }]);
    expect(fresh(b), 'no record or token file is left').toEqual({ server: [], fleet: ['.ccrc/agent.env'] });
    // A re-run whose connection drops after the record: 12 and nothing written; the next re-run resumes.
    const d = await rig();
    writeFileSync(join(d.rec, 'arm'), 'record');
    expect(run(d, ['connect', 'fleet-a', '--agent-url', d.url]).signal).toBe('SIGKILL');
    const P1 = read(join(d.serverHome, '.ccrc', 'pair.pending'));
    writeFileSync(join(d.rec, 'arm'), 'drop');
    const before = snapshot(d.serverHome) + snapshot(d.fleetHome);
    const dropped = run(d, ['connect', 'fleet-a', '--agent-url', d.url]);
    expect(existsSync(join(d.rec, 'arm')), 'the connection was dropped').toBe(false);
    expect(dropped.code, dropped.stderr).toBe(12);
    expect(snapshot(d.serverHome) + snapshot(d.fleetHome), 'nothing written').toBe(before);
    const resumed = run(d, ['connect', 'fleet-a', '--agent-url', d.url]);
    expect(resumed.code, resumed.stderr).toBe(0);
    const Td = tokenIn(join(d.serverHome, '.ccrc', 'ccrc.env'));
    expect(tokenIn(join(d.fleetHome, '.ccrc', 'agent.env'))).toBe(Td);
    expect([sha(Td), sha(Td + '\n')].some((x) => P1.includes(x)), 'the recorded token').toBe(true);
    // A token file with no record (a step stopped between making the token and writing the record): nothing was handed
    // anywhere, so the status reads plain not-paired and the re-run discards that file and starts again with a new token.
    const t = await rig();
    writeFileSync(join(t.rec, 'arm'), 'record');
    expect(run(t, ['connect', 'fleet-a', '--agent-url', t.url]).signal).toBe('SIGKILL');
    const P2 = read(join(t.serverHome, '.ccrc', 'pair.pending'));
    rmSync(join(t.serverHome, '.ccrc', 'pair.pending'));
    expect(fresh(t).server.length, 'the token file stands alone').toBe(1);
    const alone = status(t);
    expect([alone.code, alone.json, alone.plain]).toEqual([10, { status: 'not-paired' }, 'not-paired\n']);
    const again = run(t, ['connect', 'fleet-a', '--agent-url', t.url]);
    expect(again.code, again.stderr).toBe(0);
    const T3 = tokenIn(join(t.serverHome, '.ccrc', 'ccrc.env'));
    expect(T3).toMatch(/^[0-9a-f]{64,}$/);
    expect([sha(T3), sha(T3 + '\n')].some((x) => P2.includes(x)), 'a new token').toBe(false);
    expect(fresh(t), 'the stale token file is gone').toEqual({ server: [], fleet: ['.ccrc/agent.env'] });
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S137
it('pair-step: a re-run of an interrupted step toward another agent endpoint or server origin than its record names answers 11 and writes nothing on either box, the status reading the committed sides alone; the re-run toward the recorded endpoints then completes', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const tokenIn = (p: string): string => (/^CCRC_AGENT_TOKEN=(.*)$/m.exec(peek(p)) ?? ['', ''])[1];
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), String(st.ino), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  try {
    // Stopped once its record stood, neither side committed: another --agent-url path.
    const a = await rig();
    writeFileSync(join(a.rec, 'arm'), 'record');
    expect(run(a, ['connect', 'fleet-a', '--agent-url', a.url]).signal, 'the step was stopped once its record stood').toBe('SIGKILL');
    const other = a.url.replace(/\/agent$/, '/agent-b');
    const before = snapshot(a.serverHome) + snapshot(a.fleetHome);
    const heard = a.seen().length;
    const r1 = run(a, ['connect', 'fleet-a', '--agent-url', other]);
    expect(r1.code, r1.stderr).toBe(11);
    expect(snapshot(a.serverHome) + snapshot(a.fleetHome), 'nothing written on either box').toBe(before);
    expect(a.seen().length, 'no connection was opened').toBe(heard);
    const s1 = run(a, ['status', 'fleet-a', '--agent-url', other, '--json']);
    expect([s1.code, s1.stdout, s1.stderr], 'not proof: the committed sides alone, no detail').toEqual([10, '{"status":"not-paired"}\n', '']);
    const ok1 = run(a, ['connect', 'fleet-a', '--agent-url', a.url]);
    expect(ok1.code, ok1.stderr).toBe(0);
    expect(tokenIn(join(a.fleetHome, '.ccrc', 'agent.env')), 'the recorded endpoints complete it').toBe(tokenIn(join(a.serverHome, '.ccrc', 'ccrc.env')));
    // A box that configures no origin: another --server-url than the record's.
    const o = await rig({ origin: false });
    writeFileSync(join(o.rec, 'arm'), 'record');
    expect(run(o, ['connect', 'fleet-a', '--agent-url', o.url, '--server-url', 'https://server-a.example.invalid']).signal).toBe('SIGKILL');
    const before2 = snapshot(o.serverHome) + snapshot(o.fleetHome);
    const r2 = run(o, ['connect', 'fleet-a', '--agent-url', o.url, '--server-url', 'https://server-b.example.invalid']);
    expect(r2.code, r2.stderr).toBe(11);
    expect(snapshot(o.serverHome) + snapshot(o.fleetHome), 'nothing written on either box').toBe(before2);
    const ok2 = run(o, ['connect', 'fleet-a', '--agent-url', o.url, '--server-url', 'https://server-a.example.invalid']);
    expect(ok2.code, ok2.stderr).toBe(0);
    const origin = /^CCRC_SERVER_URL=(.*)$/m.exec(read(join(o.fleetHome, '.ccrc', 'agent.env')))?.[1] ?? 'none:';
    expect(new URL(origin).origin, 'the fleet side names the recorded origin').toBe('https://server-a.example.invalid');
    // Stopped right after the fleet side was committed: another --agent-url path.
    const f = await rig();
    writeFileSync(join(f.rec, 'arm'), 'fleet');
    expect(run(f, ['connect', 'fleet-a', '--agent-url', f.url]).signal).toBe('SIGKILL');
    const otherF = f.url.replace(/\/agent$/, '/agent-b');
    const before3 = snapshot(f.serverHome) + snapshot(f.fleetHome);
    const r3 = run(f, ['connect', 'fleet-a', '--agent-url', otherF]);
    expect(r3.code, r3.stderr).toBe(11);
    expect(snapshot(f.serverHome) + snapshot(f.fleetHome), 'nothing written on either box').toBe(before3);
    const s3 = run(f, ['status', 'fleet-a', '--agent-url', otherF, '--json']);
    expect([s3.code, (JSON.parse(s3.stdout || 'null') as { status?: string } | null)?.status, s3.stderr], 'one side, not proof: mismatch').toEqual([11, 'mismatch', '']);
    const ok3 = run(f, ['connect', 'fleet-a', '--agent-url', f.url]);
    expect(ok3.code, ok3.stderr).toBe(0);
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S138
it('pair-step: a step stopped after both commits, before its record is removed, reads exactly {"status":"paired"}, and the re-run verifies both sides against the record and only removes it, rewriting neither side and moving no token', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const tokenIn = (p: string): string => (/^CCRC_AGENT_TOKEN=(.*)$/m.exec(peek(p)) ?? ['', ''])[1];
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const status = (b: Awaited<ReturnType<typeof rig>>) => {
    const plain = run(b, ['status', 'fleet-a', '--agent-url', b.url]);
    const machine = run(b, ['status', 'fleet-a', '--agent-url', b.url, '--json']);
    expect([plain.stderr, machine.stderr, machine.code], 'the status check: stderr empty, one exit').toEqual(['', '', plain.code]);
    return { code: machine.code, json: JSON.parse(machine.stdout || 'null'), plain: plain.stdout };
  };
  const fresh = (b: Awaited<ReturnType<typeof rig>>) => ({
    server: files(b.serverHome).filter((p) => !b.server.includes(p)), fleet: files(b.fleetHome).filter((p) => !b.fleet.includes(p)) });
  const calls = (b: Awaited<ReturnType<typeof rig>>) => Array.from({ length: Number(peek(join(b.rec, 'count')).trim() || '0') }, (_, i) => String(i + 1))
    .map((n) => ({
      n, tool: peek(join(b.rec, n + '.tool')).trim(), host: peek(join(b.rec, n + '.host')).trim(),
      before: peek(join(b.rec, n + '.before')).trim(), after: peek(join(b.rec, n + '.after')).trim(), pending: peek(join(b.rec, n + '.pending')),
      files: peek(join(b.rec, n + '.files')).split('\n').filter((l) => l !== ''), copied: peek(join(b.rec, n + '.copied')).split('\n').filter((l) => l !== ''),
      marks: ['relaxed', 'prompting', 'forwarded', 'desktop'].filter((m) => existsSync(join(b.rec, n + '.' + m))),
    }));
  try {
    const b = await rig();
    const pending = join(b.serverHome, '.ccrc', 'pair.pending');
    writeFileSync(join(b.rec, 'arm'), 'both');
    expect(run(b, ['connect', 'fleet-a', '--agent-url', b.url]).signal, 'the step was stopped after both commits').toBe('SIGKILL');
    expect(existsSync(pending), 'its record stands').toBe(true);
    const T = tokenIn(join(b.serverHome, '.ccrc', 'ccrc.env'));
    expect(T).toMatch(/^[0-9a-f]{64,}$/);
    expect(tokenIn(join(b.fleetHome, '.ccrc', 'agent.env')), 'both sides committed').toBe(T);
    const sides = (): unknown[] => [join(b.serverHome, '.ccrc', 'ccrc.env'), join(b.fleetHome, '.ccrc', 'agent.env')]
      .map((p) => { const s = lstatSync(p); return [s.ino, s.mtimeMs, s.mode, read(p)]; });
    const kept = sides();
    const st = status(b);
    expect([st.code, st.json, st.plain], 'paired, read from the committed sides, with no detail').toEqual([0, { status: 'paired' }, 'paired\n']);
    expect(existsSync(pending), 'the status check removes nothing').toBe(true);
    const n0 = calls(b).length;
    const r = run(b, ['connect', 'fleet-a', '--agent-url', b.url]);
    expect(r.code, r.stderr).toBe(0);
    expect(existsSync(pending), 'the step removed its record').toBe(false);
    expect(sides(), 'and rewrote neither side').toEqual(kept);
    expect(calls(b).slice(n0).filter((c) => c.tool !== 'ssh'), 'and moved no token').toEqual([]);
    expect(fresh(b), 'no record or token file is left').toEqual({ server: [], fleet: ['.ccrc/agent.env'] });
    expect(b.seen(), 'the agent accepted the token').toContain('right');
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S139
it('pair-step: a readable side the step cannot account for, one with no pending record or one whose record names another pairing id, host key, destination or token digest, answers 11, writes nothing on either box and reaches no agent', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), String(st.ino), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const fresh = (b: Awaited<ReturnType<typeof rig>>) => ({
    server: files(b.serverHome).filter((p) => !b.server.includes(p)), fleet: files(b.fleetHome).filter((p) => !b.fleet.includes(p)) });
  // One case: the step on a box in the given state answers 11, writes nothing on either box and reaches no agent.
  const refused = (b: Awaited<ReturnType<typeof rig>>, why: string, dest = 'fleet-a'): void => {
    const before = snapshot(b.serverHome) + snapshot(b.fleetHome);
    const heard = b.seen().length;
    const r = run(b, ['connect', dest, '--agent-url', b.url]);
    expect(r.code, why + ': ' + r.stderr).toBe(11);
    expect(snapshot(b.serverHome) + snapshot(b.fleetHome), why + ': nothing written on either box').toBe(before);
    expect(b.seen().length, why + ': no agent reached').toBe(heard);
  };
  const stopped = async (arm: string) => {
    const b = await rig();
    writeFileSync(join(b.rec, 'arm'), arm);
    expect(run(b, ['connect', 'fleet-a', '--agent-url', b.url]).signal, 'the step was stopped (' + arm + ')').toBe('SIGKILL');
    return b;
  };
  try {
    // No pending record: the server side alone, then the fleet side alone.
    const s = await rig();
    writeFileSync(join(s.serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=https://server-a.example.invalid\n'
      + 'CCRC_AGENT_URL=' + s.url + '\nCCRC_AGENT_TOKEN=' + randomBytes(32).toString('hex') + '\n', { mode: 0o600 });
    refused(s, 'the server side alone, no record');
    const f = await rig();
    writeFileSync(join(f.fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN='
      + randomBytes(32).toString('hex') + '\n', { mode: 0o600 });
    refused(f, 'the fleet side alone, no record');
    // A record of another pairing: a step stopped once its record stood, then a second step stopped right after its fleet
    // side, then the first step's record and token file put back. The committed fleet side carries the second's id and token.
    const x = await stopped('record');
    const pending = join(x.serverHome, '.ccrc', 'pair.pending');
    const R1 = readFileSync(pending);
    const tf1 = fresh(x).server.filter((p) => p !== '.ccrc/pair.pending');
    expect(tf1.length, 'the first step\'s token file').toBe(1);
    const TF1 = readFileSync(join(x.serverHome, tf1[0]));
    rmSync(pending);
    writeFileSync(join(x.rec, 'arm'), 'fleet');
    expect(run(x, ['connect', 'fleet-a', '--agent-url', x.url]).signal, 'the second step was stopped after its fleet side').toBe('SIGKILL');
    writeFileSync(pending, R1, { mode: 0o600 });
    writeFileSync(join(x.serverHome, tf1[0]), TF1, { mode: 0o600 });
    refused(x, 'a record whose pairing id the committed side does not carry');
    // A record whose host key is no longer the one SSH verifies: the fleet box's key changed and the operator accepted it.
    const y = await stopped('record');
    writeFileSync(join(y.serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('other') + '\nfleet-b ' + pub('other') + '\n', { mode: 0o600 });
    writeFileSync(join(y.rec, 'presents'), 'other');
    refused(y, 'a record that names another host key');
    // A record for another destination: the same fleet box reached under another name.
    const z = await stopped('record');
    refused(z, 'a record that names another destination', 'fleet-b');
    // A token file whose digest is not the record's.
    const w = await stopped('record');
    const tf = fresh(w).server.filter((p) => p !== '.ccrc/pair.pending');
    expect(tf.length, 'the token file').toBe(1);
    writeFileSync(join(w.serverHome, tf[0]), randomBytes(32).toString('hex'));
    refused(w, 'a token file whose digest differs from the record\'s');
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S140
it('pair-step: with a side or the pending record that cannot be read, the fleet side or the server side at mode 000, the record at mode 000, torn or empty, the status check answers exactly unmeasured (13), the step exits 13, and neither writes anything', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), String(st.ino), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    const serverHome = mkTmp('pair-step-server-');
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'update.lock'), '');   // an installed box's lock file: install and update make it
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  // One case: the status check, plain and JSON, then the step, on a box in the given state.
  const unmeasured = (b: Awaited<ReturnType<typeof rig>>, why: string): void => {
    const before = snapshot(b.serverHome) + snapshot(b.fleetHome);
    const heard = b.seen().length;
    const plain = run(b, ['status', 'fleet-a', '--agent-url', b.url]);
    expect([plain.code, plain.stdout, plain.stderr], why + ': the status check').toEqual([13, 'unmeasured\n', '']);
    const machine = run(b, ['status', 'fleet-a', '--agent-url', b.url, '--json']);
    expect([machine.code, machine.stdout, machine.stderr], why + ': the status check, JSON').toEqual([13, '{"status":"unmeasured"}\n', '']);
    const step = run(b, ['connect', 'fleet-a', '--agent-url', b.url]);
    expect(step.code, why + ': the step: ' + step.stderr).toBe(13);
    expect(snapshot(b.serverHome) + snapshot(b.fleetHome), why + ': nothing written on either box').toBe(before);
    expect(b.seen().length, why + ': no agent reached').toBe(heard);
  };
  const paired = async () => {
    const b = await rig();
    const r = run(b, ['connect', 'fleet-a', '--agent-url', b.url]);
    expect(r.code, 'the pairing the case starts from: ' + r.stderr).toBe(0);
    return b;
  };
  const stopped = async () => {
    const b = await rig();
    writeFileSync(join(b.rec, 'arm'), 'record');
    expect(run(b, ['connect', 'fleet-a', '--agent-url', b.url]).signal, 'the step was stopped once its record stood').toBe('SIGKILL');
    return b;
  };
  try {
    const f = await paired();
    chmodSync(join(f.fleetHome, '.ccrc', 'agent.env'), 0o000);
    unmeasured(f, 'the fleet side at mode 000');
    const s = await paired();
    chmodSync(join(s.serverHome, '.ccrc', 'ccrc.env'), 0o000);
    unmeasured(s, 'the server side at mode 000');
    const p = await stopped();
    chmodSync(join(p.serverHome, '.ccrc', 'pair.pending'), 0o000);
    unmeasured(p, 'the record at mode 000');
    const t = await stopped();
    const whole = readFileSync(join(t.serverHome, '.ccrc', 'pair.pending'));
    writeFileSync(join(t.serverHome, '.ccrc', 'pair.pending'), whole.subarray(0, Math.floor(whole.length / 2)));
    unmeasured(t, 'a torn record');
    const e = await stopped();
    writeFileSync(join(e.serverHome, '.ccrc', 'pair.pending'), '');
    unmeasured(e, 'an empty record');
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);

// @promise OVD-S133
it('pair-step: a fleet box whose host key this box does not know, or an SSH key that is locked, stops the step before anything is written and exits 14 with one safely quoted command for the operator\'s own terminal; for a locked key that command opens one pairing master (no agent, strict host keys, no forwarding, 5 minutes idle, with a warning) that the re-run rides and then closes alone, on every outcome; a master the step cannot trust answers 13, and a changed host key 12', async () => {
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const peek = (p: string): string => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
  const snapshot = (root: string): string => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        const st = lstatSync(p);
        const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
        out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), String(st.ino), bytes].join(' '));
        if (e.isDirectory()) walk(p);
      }
    };
    walk(root);
    return out.sort().join('\n');
  };
  const files = (root: string): string[] => {
    const out: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (!e.isDirectory()) out.push(p.slice(root.length + 1));
        else if (p !== join(root, '.local')) walk(p);
      }
    };
    walk(root);
    return out.sort();
  };
  const pki = mkTmp('pair-step-pki-');
  const minted = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
    'for k in host other; do ssh-keygen -q -t ed25519 -N "" -C fleet-a -f "$1/$k"; done',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(minted.status, 'the fixture PKI and host keys: ' + minted.stderr).toBe(0);
  const pub = (k: string): string => peek(join(pki, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  const kids: ReturnType<typeof spawn>[] = [];
  const serve = async (fleetHome: string) => {
    const seen = join(mkTmp('pair-step-agent-'), 'seen');
    writeFileSync(seen, '');
    const c = spawn(nodeBin, ['-e', [
      'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
      'const [key, cert, envFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
      'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
      'const wss = new WebSocketServer({ server: srv });',
      'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => {',
      '  let held = ""; try { held = ((/^CCRC_AGENT_TOKEN=(.*)$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || ""; } catch (e) { held = ""; }',
      '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
      '  const right = held !== "" && h !== null && h.t === "hello" && h.token === held; note(right ? "right" : "wrong");',
      '  if (right) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
      'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
    ].join('\n'), join(pki, 'agent.key'), join(pki, 'agent.pem'), join(fleetHome, '.ccrc', 'agent.env'), seen],
    { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
    kids.push(c);
    const port = await new Promise<number>((resolve, reject) => {
      c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
      c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
    });
    return { port, seen: (): string[] => peek(seen).split('\n').filter((l) => l !== '') };
  };
  const transport = (rec: string, serverHome: string, fleetHome: string): string => [
    '#!/usr/bin/env bash',
    '{ set +x +a; } 2>/dev/null',
    'REC=' + JSON.stringify(rec) + '; SERVER=' + JSON.stringify(serverHome) + '; FLEET=' + JSON.stringify(fleetHome) + '; KEYS=' + JSON.stringify(pki),
    'me=${0##*/}',
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$me" > "$REC/$n.tool"; printf "%s\\n" "$@" > "$REC/$n.argv"; env > "$REC/$n.env"',
    'state() { local s=""; [ -e "$SERVER/.ccrc/pair.pending" ] && s=record; grep -q "^CCRC_AGENT_TOKEN=" "$SERVER/.ccrc/ccrc.env" 2>/dev/null && s="$s server"; [ -e "$FLEET/.ccrc/agent.env" ] && s="$s fleet"; printf "%s" "${s# }"; }',
    'b=$(state); printf "%s\\n" "$b" > "$REC/$n.before"',
    'find "$SERVER" -path "$SERVER/.local" -prune -o -type f -printf "%P %m\\n" | sort > "$REC/$n.files"',
    'cp "$SERVER/.ccrc/pair.pending" "$REC/$n.pending" 2>/dev/null',
    'presented=$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")',
    'if [ "$me" = ssh-keyscan ]; then',
    '  h=""; for a in "$@"; do h=$a; done',
    '  case "$h" in fleet-a|fleet-b) printf "%s %s\\n" "$h" "$presented"; exit 0 ;; esac',
    '  echo "getaddrinfo $h: Name or service not known" >&2; exit 1',
    'fi',
    '[ "$me" != sftp ] || { echo "sftp: not part of this fixture" >&2; exit 1; }',
    'shk=""; batch=""; fwd=""; agent=""; kh=""',
    'opt() {',
    '  local k v',
    '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *" "*) k=${1%% *}; v=${1#* } ;; *) return 0 ;; esac',
    '  case "${k,,}" in',
    '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
    '    batchmode) [ -n "$batch" ] || batch=${v,,} ;;',
    '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
    '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
    '    userknownhostsfile) [ -n "$kh" ] || kh=$v ;;',
    '  esac',
    '}',
    'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmOpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) opt "$2"; shift 2 ;;',
    '    -o?*) opt "${1#-o}"; shift ;;',
    '    -A) opt ForwardAgent=yes; shift ;;',
    '    -a) opt ForwardAgent=no; shift ;;',
    '    --) shift; break ;;',
    '    -$takes) shift 2 ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'if [ "$me" = ssh ]; then dest=${1:-}; [ $# -eq 0 ] || shift; else target=${!#}; dest=${target%%:*}; fi',
    'host=${dest##*@}; printf "%s\\n" "$host" > "$REC/$n.host"',
    'shk=${shk:-ask}; batch=${batch:-no}; fwd=${fwd:-no}; kh=${kh:-$HOME/.ssh/known_hosts}',
    'case "$kh" in "~/"*) kh=$HOME/${kh#"~/"} ;; esac',
    '[ "$shk" = yes ] || : > "$REC/$n.relaxed"',
    '[ "$batch" = yes ] || : > "$REC/$n.prompting"',
    '[ "$fwd" != yes ] || : > "$REC/$n.forwarded"',
    '[ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || : > "$REC/$n.desktop"',
    'arm=$(cat "$REC/arm" 2>/dev/null)',
    'if { [ "$arm" = record ] && [[ "$b" == record* ]]; } || { [ "$arm" = both ] && [[ "$b" == *"server fleet" ]]; }; then',
    '  rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0',
    'fi',
    'if [ "$arm" = drop ] && [[ "$b" == record* ]]; then rm -f "$REC/arm"; echo "Connection to $host closed by remote host." >&2; exit 255; fi',
    '[ ! -e "$REC/down" ] || { echo "ssh: connect to host $host port 22: Connection refused" >&2; exit 255; }',
    'case "$host" in fleet-a|fleet-b) ;; *) echo "ssh: Could not resolve hostname $host: Name or service not known" >&2; exit 255 ;; esac',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$kh" 2>/dev/null)',
    'if [ -z "$known" ]; then',
    '  [ "$shk" != yes ] || echo "No ED25519 host key is known for $host and you have requested strict checking." >&2',
    '  echo "Host key verification failed." >&2; exit 255',
    'elif [ "$known" != "$presented" ]; then',
    '  echo "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!" >&2; echo "Host key verification failed." >&2; exit 255',
    'fi',
    'if [ -f "$HOME/.ssh/id_ed25519" ] && ! ssh-keygen -y -P "" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1; then',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'rc=0',
    'if [ "$me" = ssh ]; then',
    '  cat > "$REC/$n.stdin"',
    '  cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    '  fo=$(cat "$REC/fleetopts" 2>/dev/null)',
    '  env -i HOME="$FLEET" PATH="$PATH" LANG=C ${fo:+SHELLOPTS=$fo} bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"; rc=$?',
    'else',
    '  rpath=${target#*:}',
    '  case "$rpath" in "~/"*) rpath=${rpath#"~/"} ;; /*) echo "scp: $rpath: No such file or directory" >&2; exit 1 ;; esac',
    '  for s in "${@:1:$#-1}"; do',
    '    d="$FLEET/$rpath"; [ -d "$d" ] && d="$d/${s##*/}"',
    '    m=$(stat -c %a "$s" 2>/dev/null) || { echo "scp: $s: No such file or directory" >&2; rc=1; continue; }',
    '    printf "%s %s\\n" "$m" "${d#"$FLEET/"}" >> "$REC/$n.copied"',
    '    { cat "$s" > "$d" && chmod "$m" "$d"; } 2>/dev/null || rc=1',
    '  done',
    '  if [ "$arm" = plant ]; then rm -f "$REC/arm"; cp "$REC/foreign" "$FLEET/.ccrc/agent.env"; chmod 600 "$FLEET/.ccrc/agent.env"; fi',
    'fi',
    'a=$(state); printf "%s\\n" "$a" > "$REC/$n.after"',
    'if [ "$arm" = fleet ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; : > "$REC/$n.killed"; kill -KILL 0; fi',
    'if [ "$arm" = plantserver ] && [[ "$b" != *fleet ]] && [[ "$a" == *fleet ]]; then rm -f "$REC/arm"; cat "$REC/foreign" >> "$SERVER/.ccrc/ccrc.env"; fi',
    'exit "$rc"',
    '',
  ].join('\n');
  const rig = async (o: { origin?: boolean } = {}) => {
    // A short name: the pairing master's socket, ~/.ssh/ccrc-pair-<40 hex>, must fit a socket path (at most 107 bytes).
    // The pairing master's socket is `<home>/.ssh/ccrc-pair-<40 hex>`, which ssh opens only at 90 bytes or fewer
    // (control-path spec, section 2.4): the home comes from the short root, and a base that cannot fit it fails here.
    const serverHome = mkShortTmp('s');
    expect(Buffer.byteLength(serverHome + '/.ssh/ccrc-pair-') + 40, 'the control path under ' + serverHome
      + ' fits the 90 bytes ssh opens').toBeLessThanOrEqual(90);
    const fleetHome = mkTmp('pair-step-fleet-');
    const rec = mkTmp('pair-step-rec-');
    mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
    mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
    writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\n'
      + (o.origin === false ? '' : 'CCRC_ORIGIN=https://server-a.example.invalid\n'), { mode: 0o600 });
    mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
    writeFileSync(join(serverHome, '.ssh', 'known_hosts'), 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'server-a', '-f', join(serverHome, '.ssh', 'id_ed25519')]).status).toBe(0);
    writeFileSync(join(rec, 'presents'), 'host');
    const bin = harnessBin(serverHome);
    writeFileSync(join(bin, 'pair-transport'), transport(rec, serverHome, fleetHome), { mode: 0o755 });
    for (const t of ['ssh', 'scp', 'sftp', 'ssh-keyscan']) symlinkSync(join(bin, 'pair-transport'), join(bin, t));
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
      + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(nodeBin) + ' "$@"\n', { mode: 0o755 });
    const agent = await serve(fleetHome);
    const env = ccrcContainedEnv(serverHome, {
      PATH: path.dirname(nodeBin) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
      SSH_AUTH_SOCK: join(rec, 'desktop-agent.sock'), SSL_CERT_FILE: join(pki, 'ca.pem'), NODE_EXTRA_CA_CERTS: join(pki, 'ca.pem'),
    }, { managers: true, curl: 'poison' });
    assertNoRealTool(env, serverHome);
    return { serverHome, fleetHome, rec, env, url: 'wss://127.0.0.1:' + String(agent.port) + '/agent', seen: agent.seen,
      server: files(serverHome), fleet: files(fleetHome), out: [] as string[] };
  };
  const run = (b: Awaited<ReturnType<typeof rig>>, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: { ...b.env, ...extra }, input: '', timeout: 120_000 });
    b.out.push((r.stdout ?? '') + (r.stderr ?? ''));
    return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const calls = (b: Awaited<ReturnType<typeof rig>>) => Array.from({ length: Number(peek(join(b.rec, 'count')).trim() || '0') }, (_, i) => String(i + 1))
    .map((n) => ({
      n, tool: peek(join(b.rec, n + '.tool')).trim(), host: peek(join(b.rec, n + '.host')).trim(),
      before: peek(join(b.rec, n + '.before')).trim(), after: peek(join(b.rec, n + '.after')).trim(), pending: peek(join(b.rec, n + '.pending')),
      files: peek(join(b.rec, n + '.files')).split('\n').filter((l) => l !== ''), copied: peek(join(b.rec, n + '.copied')).split('\n').filter((l) => l !== ''),
      marks: ['relaxed', 'prompting', 'forwarded', 'desktop'].filter((m) => existsSync(join(b.rec, n + '.' + m))),
    }));
  // One hand-off: 14 with the command printed, nothing asked, nothing written, no agent reached, no token made.
  const handedOff = (b: Awaited<ReturnType<typeof rig>>, why: string, dest = 'fleet-a'): string => {
    const before = snapshot(b.serverHome) + snapshot(b.fleetHome);
    const r = run(b, ['connect', dest, '--agent-url', b.url]);
    expect(r.code, why + ': ' + r.stderr).toBe(14);
    const said = r.stdout + r.stderr;
    expect(said, why + ': the command is printed').toMatch(/\S/);
    expect(said, why + ': and never turns host key checking off').not.toMatch(/StrictHostKeyChecking\s*=?\s*(no|off|accept-new)|UserKnownHostsFile\s*=?\s*\/dev\/null/i);
    expect(calls(b).flatMap((c) => c.marks), why + ': the step asked nothing itself and used no other agent').toEqual([]);
    expect(snapshot(b.serverHome) + snapshot(b.fleetHome), why + ': nothing written, no file or directory made, known hosts untouched').toBe(before);
    expect(b.seen(), why + ': no agent reached').toEqual([]);
    return said;
  };
  // The person's ssh, as a control master: a wrapper in front of the recorded stand-in. `-G` answers the effective host,
  // user, port and control path (~ as this home, %C as ssh's own hash of this host name, the host, the port and the
  // user); ControlMaster=yes checks the host key, reads the passphrase from its terminal (standard input here), proves it
  // with the real ssh-keygen against the fixture key and leaves a real socket at the control path; a call naming a
  // control path where a socket stands rides it (the stand-in then needs no key); `-O exit` closes the socket it names.
  // Every act is a line of master.log.
  const hostName = spawnSync('hostname', [], { encoding: 'utf8' }).stdout.trim();
  const masterOf = (b: Awaited<ReturnType<typeof rig>>) => {
    const bin = join(b.serverHome, '.local', 'bin');
    const inner = mkTmp('pair-step-inner-');
    const shadow = mkTmp('pair-step-shadow-');
    for (const t of ['ssh', 'scp']) symlinkSync(join(bin, 'pair-transport'), join(inner, t));
    writeFileSync(join(bin, 'pair-master'), [
      '#!/usr/bin/env bash',
      '{ set +x +a; } 2>/dev/null',
      'REC=' + JSON.stringify(b.rec) + '; INNER=' + JSON.stringify(inner) + '; SHADOW=' + JSON.stringify(shadow) + '; KEYS=' + JSON.stringify(pki) + '; NODE=' + JSON.stringify(nodeBin),
      'me=${0##*/}; args=("$@")',
      'G=0; O=""; cm=""; cp=""; shk=""; fwd=""; agent=""',
      'opt() {',
      '  local k v',
      '  case "$1" in *=*) k=${1%%=*}; v=${1#*=} ;; *) return 0 ;; esac',
      '  case "${k,,}" in',
      '    controlmaster) [ -n "$cm" ] || cm=${v,,} ;;',
      '    controlpath) [ -n "$cp" ] || cp=$v ;;',
      '    stricthostkeychecking) [ -n "$shk" ] || shk=${v,,} ;;',
      '    forwardagent) [ -n "$fwd" ] || fwd=${v,,} ;;',
      '    identityagent) [ -n "$agent" ] || agent=${v,,} ;;',
      '  esac',
      '}',
      'if [ "$me" = ssh ]; then takes="[BbcDEeFIiJLlmpQRSWw]"; else takes="[cDFiJlPSX]"; fi',
      'while [ $# -gt 0 ]; do',
      '  case "$1" in',
      '    -o) opt "$2"; shift 2 ;;',
      '    -o?*) opt "${1#-o}"; shift ;;',
      '    -O) O=$2; shift 2 ;;',
      '    -G) G=1; shift ;;',
      '    -A) fwd=yes; shift ;;',
      '    --) shift; break ;;',
      '    -$takes) shift 2 ;;',
      '    -*) shift ;;',
      '    *) break ;;',
      '  esac',
      'done',
      'if [ "$me" = ssh ]; then dest=${1:-}; else t=${!#}; dest=${t%%:*}; fi',
      'host=${dest##*@}; if [[ "$dest" == *@* ]]; then user=${dest%@*}; else user=$(id -un); fi',
      'expand() { local v=$1 h; h=$(printf "%s%s%s%s" "$(hostname)" "$host" 22 "$user" | sha1sum); h=${h%% *}; v=${v/#\\~/$HOME}; printf "%s" "${v//%C/$h}"; }',
      'if [ "$G" = 1 ]; then',
      '  echo "G" >> "$REC/master.log"',
      '  printf "hostname %s\\nuser %s\\nport 22\\n" "$host" "$user"',
      '  [ -z "$cp" ] || [ "$cp" = none ] || printf "controlpath %s\\n" "$(expand "$cp")"',
      '  exit 0',
      'fi',
      'if [ -n "$O" ]; then',
      '  p=$(expand "$cp"); printf "O-%s %s\\n" "$O" "$p" >> "$REC/master.log"',
      '  { [ "$O" = exit ] && [ -S "$p" ]; } || { echo "Control socket connect($p): No such file or directory" >&2; exit 255; }',
      '  rm -f -- "$p"; exit 0',
      'fi',
      'if [ "$cm" = yes ]; then',
      '  p=$(expand "$cp"); marks=""',
      '  [ "$shk" = yes ] || marks="$marks relaxed"; [ "$fwd" != yes ] || marks="$marks forwarded"',
      '  [ "$agent" = none ] || [ -z "${SSH_AUTH_SOCK:-}" ] || marks="$marks desktop"',
      '  printf "open %s%s\\n" "$p" "$marks" >> "$REC/master.log"',
      '  known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$HOME/.ssh/known_hosts" 2>/dev/null)',
      '  { [ -n "$known" ] && [ "$known" = "$(cut -d " " -f 1,2 "$KEYS/$(cat "$REC/presents").pub")" ]; } || { echo "Host key verification failed." >&2; exit 255; }',
      '  IFS= read -r pass || pass=""',
      '  ssh-keygen -y -P "$pass" -f "$HOME/.ssh/id_ed25519" >/dev/null 2>&1 || { echo "$host: Permission denied (publickey)." >&2; exit 255; }',
      '  [ -d "${p%/*}" ] || { echo "unix_listener: cannot bind to path $p" >&2; exit 255; }',
      '  "$NODE" -e \'require("net").createServer().listen(process.argv[1], () => process.exit(0))\' "$p" || exit 255',
      '  exit 0',
      'fi',
      'if [ -n "$cp" ] && [ "$cp" != none ] && [ -S "$(expand "$cp")" ]; then',
      '  printf "mux %s %s\\n" "$me" "$(expand "$cp")" >> "$REC/master.log"',
      '  HOME=$SHADOW exec "$INNER/$me" "${args[@]}"',
      'fi',
      'exec "$INNER/$me" "${args[@]}"',
      '',
    ].join('\n'), { mode: 0o755 });
    for (const t of ['ssh', 'scp']) {
      rmSync(join(bin, t));
      symlinkSync(join(bin, 'pair-master'), join(bin, t));
    }
    return {
      bin,
      log: (): string[] => peek(join(b.rec, 'master.log')).split('\n').filter((l) => l !== ''),
      socket: (user: string) => join(b.serverHome, '.ssh', 'ccrc-pair-' + createHash('sha1').update(hostName + 'fleet-a' + '22' + user).digest('hex')),
    };
  };
  const realSsh = spawnSync('bash', ['-c', 'command -v ssh'], { encoding: 'utf8' }).stdout.trim();
  // The printed command, read as a shell reads it: its argument list, with every quote and expansion applied.
  const argvOf = (b: Awaited<ReturnType<typeof rig>>, line: string): string[] => {
    const p = spawnSync('bash', ['-c', 'eval "set -- $1" && printf "%s\\0" "$@"', 'parse', line], { encoding: 'utf8', env: b.env });
    expect(p.status, 'the printed command parses as shell words: ' + p.stderr).toBe(0);
    return p.stdout.split('\0').slice(0, -1);
  };
  // The one command a locked key hands off: ssh, safe flags only, each option once, the master's options exactly as
  // ruled, and the destination exactly as given, once and last.
  const masterCommand = (argv: string[], dest: string): void => {
    expect(argv[0], 'it runs ssh').toBe('ssh');
    expect(argv[argv.length - 1], 'the destination is the one given, as given').toBe(dest);
    expect(argv.filter((a) => a === dest).length, 'named once').toBe(1);
    const options = new Map<string, string>();
    const flags: string[] = [];
    for (let i = 1; i < argv.length - 1; i++) {
      if (argv[i] === '-o') {
        const kv = argv[++i] ?? '';
        const k = kv.slice(0, kv.indexOf('=')).toLowerCase();
        expect(options.has(k), 'option ' + k + ' given once').toBe(false);
        options.set(k, kv.slice(kv.indexOf('=') + 1));
      } else flags.push(argv[i]);
    }
    expect(flags.filter((f) => !['-N', '-f', '-T', '-q'].includes(f)), 'no other flag: no forwarding, identity, user, port, jump or config').toEqual([]);
    expect(flags, 'no remote command, in the background').toEqual(expect.arrayContaining(['-N', '-f']));
    expect(Object.fromEntries([...options].filter(([k]) => !['clearallforwardings', 'permitlocalcommand', 'forwardx11trusted', 'updatehostkeys'].includes(k))), 'the master options exactly').toEqual({
      controlmaster: 'yes', controlpath: expect.stringMatching(/^~\/\.ssh\/ccrc-pair-[^/]*%C[^/]*$/), controlpersist: '5m',
      identityagent: 'none', stricthostkeychecking: 'yes', forwardagent: 'no', forwardx11: 'no',
    });
    for (const [k, v] of [['clearallforwardings', 'yes'], ['permitlocalcommand', 'no'], ['forwardx11trusted', 'no'], ['updatehostkeys', 'no']])
      if (options.has(k)) expect(options.get(k), k).toBe(v);
  };
  try {
    // A fleet box whose host key this box does not know.
    const u = await rig();
    const knownHosts = join(u.serverHome, '.ssh', 'known_hosts');
    writeFileSync(knownHosts, 'fleet-b ' + pub('host') + '\n', { mode: 0o600 });
    const said = handedOff(u, 'an unknown host key');
    expect(said, 'the command is an ssh to that destination, for the operator to check and accept the key').toMatch(/^\s*ssh\s+(?:\S+\s+)*fleet-a\b/m);
    writeFileSync(knownHosts, 'fleet-a ' + pub('host') + '\nfleet-b ' + pub('host') + '\n', { mode: 0o600 });
    const r1 = run(u, ['connect', 'fleet-a', '--agent-url', u.url]);
    expect(r1.code, 'the re-run once the key is known: ' + r1.stderr).toBe(0);

    // This box's SSH key locked behind a passphrase, a desktop agent offered in the environment, and a destination whose
    // user begins with # and holds a * (a user name ssh accepts), so only a safely quoted command names it: unquoted, the
    // shell reads the word as a comment.
    const l = await rig();
    const m = masterOf(l);
    const user = '#o*k';
    const dest = user + '@fleet-a';
    const key = join(l.serverHome, '.ssh', 'id_ed25519');
    expect(spawnSync('ssh-keygen', ['-q', '-p', '-P', '', '-N', 'pass-a', '-f', key]).status, 'the key was locked').toBe(0);
    const keyBytes = readFileSync(key);
    // A master another tool left for another destination, and an unrelated socket: neither is the pairing's to touch.
    const otherMaster = join(l.serverHome, '.ssh', 'ccrc-pair-' + 'f'.repeat(40));
    const unrelated = join(l.serverHome, '.ssh', 'cm-other');
    for (const s of [otherMaster, unrelated])
      expect(spawnSync(nodeBin, ['-e', 'require("net").createServer().listen(process.argv[1], () => process.exit(0))', s]).status, 'socket ' + s).toBe(0);
    const told = handedOff(l, 'a locked key', dest);
    expect(m.log().filter((x) => x.startsWith('open ') || x.startsWith('O-')), 'the step opened and closed no master itself').toEqual([]);
    expect(told, 'it warns that other processes running as this user can use the connection').toMatch(/other processes running as (this|the same) user can use/i);
    expect(told, 'it says the connection closes after 5 minutes idle').toMatch(/5 minutes idle|idle for 5 minutes/i);
    expect(told, 'and claims no hard limit on how long it lives').not.toMatch(/\b(at most|up to|no longer than|lifetime|hard limit|expires)\b/i);
    const lines = told.split('\n').filter((x) => /^\s*ssh\s/.test(x));
    expect(lines.length, 'exactly one command is printed').toBe(1);
    const argv = argvOf(l, lines[0].trim());
    masterCommand(argv, dest);
    // The real ssh reads that line as meant: -G resolves the options and prints them, connecting nowhere and reading no
    // configuration file (-F none).
    expect(realSsh, 'a real ssh client').toMatch(/\/ssh$/);
    const g = spawnSync(realSsh, ['-G', '-F', 'none', ...argv.slice(1)], { encoding: 'utf8', env: l.env });
    expect(g.status, 'ssh -G: ' + g.stderr).toBe(0);
    const eff = new Map<string, string[]>();
    for (const x of g.stdout.split('\n').filter((y) => y !== '')) {
      const k = x.slice(0, x.indexOf(' '));
      eff.set(k, [...eff.get(k) ?? [], x.slice(x.indexOf(' ') + 1)]);
    }
    expect(Object.fromEntries(['hostname', 'user', 'port', 'identityagent', 'stricthostkeychecking', 'forwardagent', 'forwardx11', 'controlmaster', 'controlpersist']
      .map((k) => [k, eff.get(k)])), 'the effective options').toEqual({
      hostname: ['fleet-a'], user: [user], port: ['22'], identityagent: ['none'], stricthostkeychecking: ['true'], forwardagent: ['no'],
      forwardx11: ['no'], controlmaster: ['true'], controlpersist: ['300'],
    });
    expect(eff.get('controlpath'), 'the control path: ~/.ssh, named for this host, destination, port and user').toEqual(
      [expect.stringMatching(new RegExp('/\\.ssh/ccrc-pair-' + createHash('sha1').update(hostName + 'fleet-a' + '22' + user).digest('hex') + '$'))]);
    expect((eff.get('identityfile') ?? []).every((f) => /^~\/\.ssh\/id_[a-z0-9_]+$/.test(f)), 'only the default key files').toBe(true);
    expect((eff.get('userknownhostsfile') ?? []).every((f) => /\/\.ssh\/known_hosts2?$/.test(f)), 'the box\'s own known hosts').toBe(true);
    // The person runs that very command on their terminal and types the passphrase once.
    const opened = spawnSync(join(m.bin, 'ssh'), argv.slice(1), { encoding: 'utf8', env: l.env, input: 'pass-a\n' });
    expect(opened.status, 'the printed command opens the master: ' + opened.stderr).toBe(0);
    expect(m.log().filter((x) => x.startsWith('open ')), 'one master, at the pairing socket, asking no agent, checking the host key, forwarding nothing')
      .toEqual(['open ' + m.socket(user)]);
    expect(lstatSync(m.socket(user)).isSocket(), 'its socket stands').toBe(true);
    // The re-run rides it, pairs, and closes that master alone.
    const ran = calls(l).length;
    const r2 = run(l, ['connect', dest, '--agent-url', l.url]);
    expect(r2.code, 'the re-run pairs through the master: ' + r2.stderr).toBe(0);
    expect([/^CCRC_AGENT_TOKEN=/m.test(peek(join(l.serverHome, '.ccrc', 'ccrc.env'))), existsSync(join(l.fleetHome, '.ccrc', 'agent.env'))],
      'both sides written').toEqual([true, true]);
    expect(l.seen(), 'the agent accepted the token').toContain('right');
    const after = calls(l).slice(ran);
    expect(after.length, 'the re-run reached the fleet box').toBeGreaterThan(0);
    expect(m.log().filter((x) => x.startsWith('mux ')).length, 'every call of the re-run rode the master').toBe(after.length);
    expect(after.flatMap((c) => c.marks), 'with nothing relaxed, forwarded or borrowed').toEqual([]);
    expect(m.log().filter((x) => x.startsWith('O-')), 'it closed that master, and only that one').toEqual(['O-exit ' + m.socket(user)]);
    expect(existsSync(m.socket(user)), 'the master is gone').toBe(false);
    expect([lstatSync(otherMaster).isSocket(), lstatSync(unrelated).isSocket()], 'the other sockets stand').toEqual([true, true]);
    expect(readFileSync(key).equals(keyBytes), 'the key file is byte-identical').toBe(true);
    // Any other outcome closes it too: a master opened again, then a fleet side the step cannot account for (11).
    expect(spawnSync(join(m.bin, 'ssh'), argv.slice(1), { encoding: 'utf8', env: l.env, input: 'pass-a\n' }).status, 'the master again').toBe(0);
    writeFileSync(join(l.fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + randomBytes(32).toString('hex') + '\n', { mode: 0o600 });
    const kept = snapshot(l.fleetHome);
    const r4 = run(l, ['connect', dest, '--agent-url', l.url]);
    expect(r4.code, 'a mismatch through the master: ' + r4.stderr).toBe(11);
    expect(snapshot(l.fleetHome), 'nothing written').toBe(kept);
    expect(m.log().filter((x) => x.startsWith('O-')), 'closed again, that master alone').toEqual(['O-exit ' + m.socket(user), 'O-exit ' + m.socket(user)]);
    expect(existsSync(m.socket(user)), 'the master is gone again').toBe(false);

    // A master the step cannot trust is never used or closed: 13, nothing written. ~/.ssh open to others, ~/.ssh behind a
    // link, and something that is not a socket at the control path; and a locked key with ~/.ssh open to others is no
    // hand-off either (its command would put the socket there).
    const t = await rig();
    const tm = masterOf(t);
    const tkey = join(t.serverHome, '.ssh', 'id_ed25519');
    expect(spawnSync('ssh-keygen', ['-q', '-p', '-P', '', '-N', 'pass-a', '-f', tkey]).status, 'the key was locked').toBe(0);
    const told2 = run(t, ['connect', dest, '--agent-url', t.url]);
    expect(told2.code, 'the hand-off: ' + told2.stderr).toBe(14);
    const argv2 = argvOf(t, told2.stderr.split('\n').filter((x) => /^\s*ssh\s/.test(x))[0].trim());
    const sshDir = join(t.serverHome, '.ssh');
    const refused = (why: string, extra: Record<string, string> = {}): void => {
      const before = snapshot(t.serverHome) + snapshot(t.fleetHome);
      const closes = tm.log().filter((x) => x.startsWith('O-')).length;
      const r = run(t, ['connect', dest, '--agent-url', t.url], extra);
      expect(r.code, why + ': ' + r.stderr).toBe(13);
      expect(snapshot(t.serverHome) + snapshot(t.fleetHome), why + ': nothing written').toBe(before);
      expect(tm.log().filter((x) => x.startsWith('O-')).length, why + ': nothing closed').toBe(closes);
      expect(t.seen(), why + ': no agent reached').toEqual([]);
    };
    expect(spawnSync(join(tm.bin, 'ssh'), argv2.slice(1), { encoding: 'utf8', env: t.env, input: 'pass-a\n' }).status, 'a master').toBe(0);
    chmodSync(sshDir, 0o755);
    refused('~/.ssh open to others');
    chmodSync(sshDir, 0o700);
    expect(spawnSync('mv', [sshDir, sshDir + '-real']).status).toBe(0);
    symlinkSync(sshDir + '-real', sshDir);
    refused('~/.ssh behind a link');
    rmSync(sshDir);
    expect(spawnSync('mv', [sshDir + '-real', sshDir]).status).toBe(0);
    const homeLink = join(mkTmp('pl-'), 'h');
    symlinkSync(t.serverHome, homeLink);
    refused('a link higher on the path: the home reached through a link', { HOME: homeLink });
    const elsewhere = join(mkTmp('pl-'), 's');
    expect(spawnSync(nodeBin, ['-e', 'require("net").createServer().listen(process.argv[1], () => process.exit(0))', elsewhere]).status, 'a socket elsewhere').toBe(0);
    rmSync(tm.socket(user));
    symlinkSync(elsewhere, tm.socket(user));
    refused('a link at the control path to a socket elsewhere');
    rmSync(tm.socket(user));
    writeFileSync(tm.socket(user), '');
    refused('a regular file at the control path');
    rmSync(tm.socket(user));
    chmodSync(sshDir, 0o750);
    refused('a locked key, and ~/.ssh open to its group');
    chmodSync(sshDir, 0o700);
    // A changed host key is no hand-off: the route fails, 12, and nothing is written.
    const c = await rig();
    writeFileSync(join(c.rec, 'presents'), 'other');
    const before = snapshot(c.serverHome) + snapshot(c.fleetHome);
    const r3 = run(c, ['connect', 'fleet-a', '--agent-url', c.url]);
    expect(r3.code, r3.stderr).toBe(12);
    expect(snapshot(c.serverHome) + snapshot(c.fleetHome), 'nothing written').toBe(before);
  } finally {
    for (const c of kids) c.kill('SIGKILL');
  }
}, 300_000);
