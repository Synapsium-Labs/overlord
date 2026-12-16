// The rules masker-length-1 bounds (plan `docs/superpowers/plans/2026-12-16-redact-long-values-bound.md`):
// `secret-assigns`, `secret-flag`, `single-dash-secret`, `camel-secret-flag` and `program-flags` read a value as bash
// joins it into one word (`VALUE` in `shared/redact.mjs`), and `json-pair` reads a JSON string; `secret-word`,
// `yaml-secret` and `camel-secret-flag` read a name as a run of parts; `known-token`, `token-segments`, `p-flag` and
// `telegram-bot` read a run with a counted lower bound (D-9743). This file pins what each rule answers today, input by
// input, and that a long run is masked exactly as a short run of the same shape is; each of those rules is driven
// alone, through `ruleStep`. The differential holds a frozen copy of every changed pattern and step, and checks that
// each bounded rule, and the egress and linear-egress profiles whole, answer what the copy answers over generated
// short inputs. The last block reads every caller credential shape (`CREDENTIAL_MASKS`) through `boundedRepeats` and
// checks that the rewritten shape matches where the original does; it calls no rule.
import { describe, it, expect } from 'vitest';
import { PROFILES, redactCount, ruleStep } from '../../shared/redact.js';
import { boundedRepeats } from '../../shared/redact.mjs';
import { CREDENTIAL_MASKS, credentialMaskSource, type CredentialMaskId } from '../../shared/api.js';
import { BOUNDED_RULES, checkCase, longValueCases } from './redactValueShapes.js';

const SHAPES = { genericSk: credentialMaskSource('genericSk'), jwt: credentialMaskSource('jwt') };
const MiB = 1024 * 1024;
/** A token head and a run of `n` letters: the rows at a counted minimum and one either side of it. */
const run = (head: string, n: number): string => head + 'a'.repeat(n);

/** Each rule's inputs, its answer and its count, as the table answered them before the value loop changed. */
const PINNED: Readonly<Record<string, readonly (readonly [input: string, text: string, masked: number])[]>> = {
  "secret-assigns": [
    ["TOKEN=abc", "TOKEN=[REDACTED]", 1],
    ["GH_TOKEN=\"a b\" next", "GH_TOKEN=[REDACTED] next", 1],
    ["PGPASSWORD='x y'z rest", "PGPASSWORD=[REDACTED] rest", 1],
    ["API_KEY=$'a\\'b' tail", "API_KEY=[REDACTED]' tail", 1],
    ["SECRET=a\\ b c", "SECRET=[REDACTED] c", 1],
    ["PASS=pre\"fix\"post;echo", "PASS=[REDACTED];echo", 1],
    ["TOKEN=\"unclosed rest", "TOKEN=\"unclosed rest", 0],
    ["TOKEN='unclosed", "TOKEN='unclosed", 0],
    ["TOKEN=$'unclosed", "TOKEN=[REDACTED]'unclosed", 1],
    ["TOKEN=$x|y", "TOKEN=[REDACTED]|y", 1],
    ["TOKEN=a&b", "TOKEN=[REDACTED]&b", 1],
    ["TOKEN=", "TOKEN=", 0],
    ["TOKEN= x", "TOKEN= x", 0],
    ["x=a,TOKEN=b", "x=a,TOKEN=[REDACTED]", 1],
    ["PATH=/usr/bin", "PATH=/usr/bin", 0],
    ["GIT_AUTHOR_NAME=me", "GIT_AUTHOR_NAME=me", 0],
    ["auth=q&TOKEN=z", "auth=[REDACTED]&TOKEN=[REDACTED]", 2],
    ["TOKEN=a\\", "TOKEN=[REDACTED]\\", 1],
    ["TOKEN=a\\\nb", "TOKEN=[REDACTED]\\\nb", 1],
    ["TOKEN=é✓ b", "TOKEN=[REDACTED] b", 1],
    ["TOKEN=[REDACTED]", "TOKEN=[REDACTED]", 0],
    ["A_KEY=1 B_SECRET=2 C=3", "A_KEY=[REDACTED] B_SECRET=[REDACTED] C=3", 2],
  ],
  "secret-flag": [
    ["--password hunter2", "--password [REDACTED]", 1],
    ["--password=hunter2", "--password=[REDACTED]", 1],
    ["--auth-token \"a b\" x", "--auth-token [REDACTED] x", 1],
    ["--client-secret 'p q'r", "--client-secret [REDACTED]", 1],
    ["--password \"hun\"ter2 next", "--password [REDACTED] next", 1],
    ["--password <file", "--password <file", 0],
    ["--password -x", "--password -x", 0],
    ["--password >out", "--password >out", 0],
    ["--key-file f", "--key-file f", 0],
    ["--bypass x", "--bypass x", 0],
    ["--dbpassword a;b", "--dbpassword [REDACTED];b", 1],
    ["--token $'a b'", "--token [REDACTED]", 1],
    ["--secret a\\ b", "--secret [REDACTED]", 1],
    ["--password \"unclosed", "--password \"unclosed", 0],
    ["--creds a|b", "--creds [REDACTED]|b", 1],
    ["--Password X", "--Password [REDACTED]", 1],
    ["x --pw\ty", "x --pw\t[REDACTED]", 1],
    ["--password é✓", "--password [REDACTED]", 1],
    ["--password [REDACTED]", "--password [REDACTED]", 0],
    ["--token a --secret b", "--token [REDACTED] --secret [REDACTED]", 2],
  ],
  "single-dash-secret": [
    ["keytool -storepass changeit", "keytool -storepass [REDACTED]", 1],
    ["-keypass=a", "-keypass=[REDACTED]", 1],
    ["-password 'x y'", "-password [REDACTED]", 1],
    ["-token \"a\"b", "-token [REDACTED]", 1],
    ["-storepass <in", "-storepass <in", 0],
    ["--storepass x", "--storepass x", 0],
    ["-srcstorepass a\\ b c", "-srcstorepass [REDACTED] c", 1],
    ["-secret $'q'", "-secret [REDACTED]", 1],
    ["-storepass \"open", "-storepass \"open", 0],
    ["-token é✓;x", "-token [REDACTED];x", 1],
  ],
  "camel-secret-flag": [
    ["--accessToken abc", "--accessToken [REDACTED]", 1],
    ["--clientSecret=\"a b\"", "--clientSecret=[REDACTED]", 1],
    ["-dbPassword x", "-dbPassword [REDACTED]", 1],
    ["--apiKey k1 --refreshToken k2", "--apiKey [REDACTED] --refreshToken [REDACTED]", 2],
    ["--accessToken <x", "--accessToken <x", 0],
    ["--accesstoken x", "--accesstoken x", 0],
    ["--accessToken a\\ b", "--accessToken [REDACTED]", 1],
    ["--accessToken $'x'y", "--accessToken [REDACTED]", 1],
    ["--myPass \"unclosed", "--myPass \"unclosed", 0],
    ["--fooKey é✓", "--fooKey [REDACTED]", 1],
    ["--aBcDeToken x", "--aBcDeToken [REDACTED]", 1],
    ["--a1B2Key=v", "--a1B2Key=[REDACTED]", 1],
    ["--abcXyzApiKey \"q\"", "--abcXyzApiKey [REDACTED]", 1],
    ["-xPass y", "-xPass [REDACTED]", 1],
    ["--ABToken x", "--ABToken x", 0],
    ["--aToken-x y", "--aToken-x y", 0],
    ["--aBToken\tz", "--aBToken\t[REDACTED]", 1],
  ],
  "json-pair": [
    ["{\"password\":\"hunter2\"}", "{\"password\":\"[REDACTED]\"}", 1],
    ["{\"password\": \"a\\\"b\"}", "{\"password\": \"[REDACTED]\"}", 1],
    ["{\"api_key\" : \"x\\\\\"}", "{\"api_key\" : \"[REDACTED]\"}", 1],
    ["{\"user\":\"me\",\"token\":\"t\"}", "{\"user\":\"me\",\"token\":\"[REDACTED]\"}", 1],
    ["{\"password\":\"multi\nline\"}", "{\"password\":\"multi\nline\"}", 0],
    ["{\"password\":\"unclosed", "{\"password\":\"unclosed", 0],
    ["{\"author\":\"me\"}", "{\"author\":\"me\"}", 0],
    ["{\"password\":\"\"}", "{\"password\":\"[REDACTED]\"}", 1],
    ["{\"secret\":\"é✓\"}", "{\"secret\":\"[REDACTED]\"}", 1],
    ["{\"pass\":\"a\\u0041b\",\"pwd\":\"c\"}", "{\"pass\":\"[REDACTED]\",\"pwd\":\"[REDACTED]\"}", 2],
    ["{\"password\":\"a\\", "{\"password\":\"a\\", 0],
    ["{\"privateKey\":\"k\"}", "{\"privateKey\":\"[REDACTED]\"}", 1],
    ["{\"password\":\"[REDACTED]\"}", "{\"password\":\"[REDACTED]\"}", 0],
  ],
  "program-flags": [
    ["docker login -p secret1 host", "docker login -p [REDACTED] host", 1],
    ["mysql -u root -p pw db", "mysql -u root -p [REDACTED] db", 1],
    ["sshpass -p \"a b\" ssh h", "sshpass -p [REDACTED] ssh h", 1],
    ["redis-cli -a pw ping", "redis-cli -a [REDACTED] ping", 1],
    ["ldapsearch -w pw -x", "ldapsearch -w [REDACTED] -x", 1],
    ["ldapsearch -wpw", "ldapsearch -w[REDACTED]", 1],
    ["gh secret set X --body v", "gh secret set X --body [REDACTED]", 1],
    ["gh secret set X -b \"v w\"", "gh secret set X -b [REDACTED]", 1],
    ["gh secret set X --body=v", "gh secret set X --body=[REDACTED]", 1],
    ["curl -E cert.pem:pw https://h", "curl -E cert.pem:[REDACTED] https://h", 1],
    ["docker run -p 80:80 img", "docker run -p [REDACTED] img", 1],
    ["echo -p x", "echo -p x", 0],
    ["docker login -p <in; mysql -p a\\ b|cat", "docker login -p <in; mysql -p [REDACTED]|cat", 1],
    ["mongosh -p \"x\"y", "mongosh -p [REDACTED]", 1],
    ["docker login -p é✓", "docker login -p [REDACTED]", 1],
    ["security add-generic-password -w pw", "security add-generic-password -w [REDACTED]", 1],
  ],
  "secret-word": [
    ["aws_secret_access_key VALUE", "aws_secret_access_key [REDACTED]", 1],
    ["MY_DB_PASSWORD secret", "MY_DB_PASSWORD [REDACTED]", 1],
    ["a__TOKEN x", "a__TOKEN x", 0],
    ["_A_TOKEN x", "_A_TOKEN x", 0],
    ["A_B_C_KEY \"q r\"", "A_B_C_KEY [REDACTED]", 1],
    ["A_TOKEN -x", "A_TOKEN -x", 0],
    ["X_PAT y", "X_PAT [REDACTED]", 1],
    ["x_token\tv", "x_token\t[REDACTED]", 1],
    ["A_TOKENS x", "A_TOKENS x", 0],
    ["a_b_pass=1", "a_b_pass=1", 0],
  ],
  "yaml-secret": [
    ["token: abc", "token: [REDACTED]", 1],
    ["my_api_key: k1", "my_api_key: [REDACTED]", 1],
    ["db_password:   p w ", "db_password:   [REDACTED] ", 1],
    ["a__token: x", "a__token: x", 0],
    ["secret : v", "secret : [REDACTED]", 1],
    ["api_key: \"q\"", "api_key: \"q\"", 0],
    ["x-token: v", "x-token: v", 0],
    ["a_b_c_passwd: z", "a_b_c_passwd: [REDACTED]", 1],
    ["tokenx: y", "tokenx: y", 0],
    ["my_secret:\tq", "my_secret:\t[REDACTED]", 1],
  ],
  "p-flag": [
    [" -pabcd", " -p[REDACTED]", 1],
    [" -pabc", " -pabc", 0],
    [" -password x", " -password x", 0],
    [" -passin", " -passin", 0],
    [" -p'quoted'", " -p'quoted'", 0],
    [" -p[REDACTED]", " -p[REDACTED]", 0],
    [" -p=abcd", " -p=abcd", 0],
    ["mysql -pS3cret!", "mysql -p[REDACTED]", 1],
    [" -pass1234", " -p[REDACTED]", 1],
  ],
  "telegram-bot": [
    ["bot12345:aaaaaaaaaaaaaaaaaaaa", "[REDACTED]", 1],
    ["bot1234:aaaaaaaaaaaaaaaaaaaa", "bot1234:aaaaaaaaaaaaaaaaaaaa", 0],
    ["bot12345:aaaaaaaaaaaaaaaaaaa", "bot12345:aaaaaaaaaaaaaaaaaaa", 0],
    ["xbot12345:aaaaaaaaaaaaaaaaaaaaaaaaa", "xbot12345:aaaaaaaaaaaaaaaaaaaaaaaaa", 0],
    ["bot123456789:A-_bA-_bA-_bA-_bA-_bA-_bA-_bA-_b tail", "[REDACTED] tail", 1],
  ],
  "known-token": [
    ["ghp_aaaaaaaaaa", "[REDACTED]", 1],
    ["sk-aaaaaaaa", "[REDACTED]", 1],
    ["sk-aaaaaaa", "sk-aaaaaaa", 0],
    ["AIzaaaaaaaaaaaaaaaaaaaaa", "[REDACTED]", 1],
    ["AIzaaaaaaaaaaaaaaaaaaaa", "AIzaaaaaaaaaaaaaaaaaaaa", 0],
    ["hf_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "[REDACTED]", 1],
    ["hf_aaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "hf_aaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 0],
    ["hvs.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "[REDACTED]", 1],
    ["hvs.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "hvs.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 0],
    ["hvb.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "[REDACTED]", 1],
    [run('hvb.', 137), run('hvb.', 137), 0],
    [run('hvb.', 139), "[REDACTED]", 1],
    [run('hvs.', 91), "[REDACTED]", 1],
    [run('AIza', 21), "[REDACTED]", 1],
    [run('hf_', 31), "[REDACTED]", 1],
    [run('sk-', 9), "[REDACTED]", 1],
    ["ya29.aaaaaaaaaaaaaaaaaaaa", "[REDACTED]", 1],
    ["ya29.aaaaaaaaaaaaaaaaaaa", "ya29.aaaaaaaaaaaaaaaaaaa", 0],
    ["ya29.a.b.c.d.e.f.g.h.i.j.k.l.m.n.o.p.q.r.s.t.", "[REDACTED].", 1],
    ["ya29.aaaaaaaaaaaaaaaaaaaaaaaaa..x", "[REDACTED]..x", 1],
    ["ya29.aaaaaaaaaaaaaaaaaaaaaaaaa.", "[REDACTED].", 1],
    ["xya29.aaaaaaaaaaaaaaaaaaaaaaaaa", "xya29.aaaaaaaaaaaaaaaaaaaaaaaaa", 0],
    ["\\nya29.aaaaaaaaaaaaaaaaaaaaaaaaa", "\\n[REDACTED]", 1],
    ["ya29.aaaaaaaaaa.aaaaaaaaaa.aaa rest", "[REDACTED] rest", 1],
  ],
  "token-segments": [
    ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1", "[REDACTED]", 1],
    ["a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1", "[REDACTED]", 1],
    ["a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1==", "[REDACTED]", 1],
    ["a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1/b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2", "[REDACTED]/b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2", 1],
    ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 0],
    ["1111111111111111111111111111111111111111", "1111111111111111111111111111111111111111", 0],
    ["path/a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1/end", "path/[REDACTED]/end", 1],
    ["x+y-z_x+y-z_x+y-z_x+y-z_x+y-z_x+y-z_1", "[REDACTED]", 1],
    ["a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1===", "[REDACTED]=", 1],
    ["a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1=x", "[REDACTED]x", 1],
  ],
};

describe('each bounded rule answers what it answered before it was bounded', () => {
  it('every bounded rule has pinned rows', () => {
    expect(Object.keys(PINNED).sort()).toEqual([...BOUNDED_RULES].sort());
  });

  it.each(BOUNDED_RULES)('%s', (id) => {
    const step = ruleStep(id, SHAPES);
    for (const [input, text, masked] of PINNED[id]!) {
      expect(step(input), JSON.stringify(input)).toEqual({ text, masked });
    }
  });
});

describe('a run of up to 4 MiB is masked as a short run of the same shape is', () => {
  it('the cases cover every bounded rule', () => {
    expect([...new Set(longValueCases(64).map((c) => c.id))].sort()).toEqual([...BOUNDED_RULES].sort());
  });

  it.each([64, MiB, 4 * MiB])('at %i characters', (n) => {
    const wrong = longValueCases(n).map((c) => checkCase(c, ruleStep(c.id, SHAPES))).filter((m) => m !== '');
    expect(wrong).toEqual([]);
  }, 300_000);
});

// ---- the differential -----------------------------------------------------------------------------------------------
// The bounded rules as they were before masker-length-1, frozen here and only here, byte for byte from
// `shared/redact.mjs` at 2199a855f1 (with the constants they read, so a later change to one cannot move the old side).
// Each is run against `ruleStep` on identical text, text and count both, over inputs short enough for the old rules.

type Tally = { masked: number };
type OldStep = (text: string, tally: Tally) => string;
const OLD_R = '[REDACTED]';
function oldReplaceCounted(text: string, re: RegExp, fn: (...args: string[]) => string, tally: Tally): string {
  return text.replace(re, (...args: string[]) => {
    const out = fn(...args);
    if (out !== args[0]) tally.masked += 1;
    return out;
  });
}
const OLD_SECRET_NAME_TEST = /SECRET|TOKEN|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|AUTH(?!OR)|PWD|KEY|PASS$|PAT$/i;
const OLD_ASSIGN_HEAD = /(?<![A-Za-z0-9_])[A-Za-z0-9_]+=/g;
const OLD_VALUE = String.raw`(?:"[^"]*"|\$?'[^']*'|\\.|[^\s;&|'"\\])+`;
const OLD_ASSIGN_VALUE = new RegExp(OLD_VALUE, 'y');
const OLD_SECRET_WORD = new RegExp(String.raw`(?<![A-Za-z0-9_])((?:[A-Za-z0-9]+_)+(?:TOKEN|KEY|SECRET|PASSWORD|PASSWD|PASS|PAT|PWD))([ \t]+)(?:"[^"]*"|'[^']*'|[^\s;&|'"=\[-][^\s;&|'"=\[]*)`, 'gi');
const OLD_CURL_E_PASS = /(^|[\s'"])(-E)(\s*)(['"]?)([^\s:'"]+):[^\s'"]+/g;
const OLD_CURL_PROGRAMS = /(?<![\w-])curl(?![\w-])/;
const OLD_P_FLAG = /(^|[\s'"])-p(?![\s'"=-])(?!\[REDACTED\])(?!ass[A-Za-z]*(?=$|[\s'"=]))[^\s'"]{4,}/g;
const OLD_SECRET_FLAG = new RegExp(String.raw`(^|[\s'"])(--(?!bypass(?![A-Za-z0-9-]))[A-Za-z0-9-]*(?:pass|password|passwd|passphrase|secret|token|key|apikey|auth|pw|pwd|bearer|credentials?|creds))(\s+(?![<>-])|=)${OLD_VALUE}`, 'gi');
const OLD_SINGLE_DASH_SECRET = new RegExp(String.raw`(^|[\s'"])(-(?!-)[A-Za-z0-9-]*(?:pass|password|passwd|passphrase|token|secret))(\s+(?![<>-])|=)${OLD_VALUE}`, 'gi');
const OLD_CAMEL_SECRET_FLAG = new RegExp(String.raw`(^|[\s'"])(--?[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)*?(?:Token|Secret|Password|Passwd|Pass|ApiKey|Key))(\s+(?![<>-])|=)${OLD_VALUE}`, 'g');
const OLD_TOKEN_LEFT_ESCAPE = String.raw`(?<=\\[nrt]|(?:\x1b|\\u001[bB])\[[0-?]*[ -/]*[@-~])`;
const OLD_KNOWN_TOKEN_PREFIX = String.raw`(?:(?<![A-Za-z0-9_-])|` + OLD_TOKEN_LEFT_ESCAPE + String.raw`)(?:(?:sk|rk)_(?:live|test)_|gh[pousr]_|github_pat_|glpat-|lin_api_|xox[abprs]-|xapp-|npm_|pypi-)[A-Za-z0-9_-]+|(?:(?<![A-Za-z0-9])|` + OLD_TOKEN_LEFT_ESCAPE + String.raw`)(?:(?:AKIA|ASIA)[0-9A-Z]{16}|hf_[A-Za-z0-9]{30,}|AIza[0-9A-Za-z_-]{20,}|`
  + String.raw`SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_=-])|`
  + String.raw`(?:do[op]_v1_[a-f0-9]{64}|[dD][oO][rR]_[vV]1_[a-fA-F0-9]{64}|AGE-SECRET-KEY-(?:PQ-)?1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58})(?![A-Za-z0-9_-])|`
  + String.raw`hvs\.[A-Za-z0-9_-]{90,}|hvb\.[A-Za-z0-9_-]{138,}|(?<![_-])key-[a-f0-9]{32}(?![A-Za-z0-9_-])|`
  + String.raw`ya29\.(?=(?:\.?[A-Za-z0-9_-]){20})[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*|`;
const OLD_TELEGRAM_BOT = /\bbot[0-9]{5,}:[A-Za-z0-9_-]{20,}/g;
const OLD_TOKEN_RUN = /[A-Za-z0-9+/_-]{32,}={0,2}/g;
const OLD_TOKEN_SEGMENT = /^(?=[^/]*[0-9])(?=[^/]*[A-Za-z])[A-Za-z0-9+_-]{32,}={0,2}$/;
const OLD_P_WORD_PROGRAMS = /(?<![\w-])(?:docker|podman|buildah|nerdctl|twine|helm\s+registry|sshpass|mysql|mariadb|mongo(?:sh|dump|restore|export|import)?)(?![\w-])/;
const OLD_W_WORD_PROGRAMS = /(?<![\w-])(?:ldap(?:search|modify|add|delete|modrdn|compare|passwd|whoami)|security\s+add-[a-z]+-password)(?![\w-])/;
const OLD_W_WORD = new RegExp(String.raw`(^|\s)-w([ \t]+(?![<>-])|(?=[^\s'"-]))${OLD_VALUE}`, 'g');
const OLD_A_WORD_PROGRAMS = /(?<![\w-])redis-cli(?![\w-])/;
const OLD_P_WORD = new RegExp(String.raw`(^|\s)-p([ \t]+(?![<>-]))${OLD_VALUE}`, 'g');
const OLD_A_WORD = new RegExp(String.raw`(^|\s)-a([ \t]+(?![<>-]))${OLD_VALUE}`, 'g');
const OLD_GH_SECRET_SET = /(?<![\w-])gh\s+secret\s+set(?![\w-])/;
const OLD_BODY_WORD = new RegExp(String.raw`(^|\s)(--body|-b)([ \t]+(?![<>-])|=)${OLD_VALUE}`, 'g');
const OLD_YAML_SECRET = /(?<![\w-])((?:[A-Za-z0-9]+_)*(?:token|password|passwd|secret|api_?key))(\s*:[ \t]+)[^\s'"](?:[^\r\n'"]*[^\s'"])?/gi;
const OLD_JSON_PAIR = /"([A-Za-z0-9_-]+)"(\s*:\s*)"(?:[^"\\\n]|\\.)*"/g;
const OLD_JSON_SECRET_KEY = /password|passwd|passphrase|pass|pwd|credential|auth(?!or)|secret|token|api_?key|private_?key/i;

function oldMaskSecretAssigns(text: string, tally: Tally): string {
  let out = ''; let from = 0;
  OLD_ASSIGN_HEAD.lastIndex = 0;
  for (let m = OLD_ASSIGN_HEAD.exec(text); m !== null; m = OLD_ASSIGN_HEAD.exec(text)) {
    if (!OLD_SECRET_NAME_TEST.test(m[0].slice(0, -1))) continue;
    const at = m.index + m[0].length;
    OLD_ASSIGN_VALUE.lastIndex = at;
    const v = OLD_ASSIGN_VALUE.exec(text);
    if (v === null) continue;
    out += `${text.slice(from, at)}${OLD_R}`;
    if (v[0] !== OLD_R) tally.masked += 1;
    from = at + v[0].length;
    OLD_ASSIGN_HEAD.lastIndex = from;
  }
  return out + text.slice(from);
}
function oldMaskProgramFlags(text: string, tally: Tally): string {
  return text.replace(/[^;&|\n]+/g, (seg) => {
    let out = seg;
    if (OLD_P_WORD_PROGRAMS.test(out)) out = oldReplaceCounted(out, OLD_P_WORD, (_m, lead, gap) => `${lead}-p${gap}${OLD_R}`, tally);
    if (OLD_W_WORD_PROGRAMS.test(out)) out = oldReplaceCounted(out, OLD_W_WORD, (_m, lead, gap) => `${lead}-w${gap}${OLD_R}`, tally);
    if (OLD_CURL_PROGRAMS.test(out)) {
      out = oldReplaceCounted(out, OLD_CURL_E_PASS, (_m, lead, flag, gap, q, file) => `${lead}${flag}${gap}${q}${file}:${OLD_R}`, tally);
    }
    if (OLD_A_WORD_PROGRAMS.test(out)) out = oldReplaceCounted(out, OLD_A_WORD, (_m, lead, gap) => `${lead}-a${gap}${OLD_R}`, tally);
    if (OLD_GH_SECRET_SET.test(out)) out = oldReplaceCounted(out, OLD_BODY_WORD, (_m, lead, flag, gap) => `${lead}${flag}${gap}${OLD_R}`, tally);
    return out;
  });
}
const oldSub = (re: RegExp, fn: (...args: string[]) => string): OldStep => (text, tally) => oldReplaceCounted(text, re, fn, tally);
const oldKnownToken = new RegExp(OLD_KNOWN_TOKEN_PREFIX + SHAPES.genericSk + ')', 'g');

/** The old step of every bounded rule. */
const OLD_STEPS: Readonly<Record<string, OldStep>> = {
  'json-pair': oldSub(OLD_JSON_PAIR, (m, key, sep) => (OLD_JSON_SECRET_KEY.test(key!) ? `"${key}"${sep}"${OLD_R}"` : m!)),
  'yaml-secret': oldSub(OLD_YAML_SECRET, (_m, name, sep) => `${name}${sep}${OLD_R}`),
  'secret-assigns': oldMaskSecretAssigns,
  'program-flags': oldMaskProgramFlags,
  'secret-word': oldSub(OLD_SECRET_WORD, (_m, name, gap) => `${name}${gap}${OLD_R}`),
  'p-flag': oldSub(OLD_P_FLAG, (_m, lead) => `${lead}-p${OLD_R}`),
  'secret-flag': oldSub(OLD_SECRET_FLAG, (_m, lead, flag, gap) => `${lead}${flag}${gap}${OLD_R}`),
  'single-dash-secret': oldSub(OLD_SINGLE_DASH_SECRET, (_m, lead, flag, gap) => `${lead}${flag}${gap}${OLD_R}`),
  'camel-secret-flag': oldSub(OLD_CAMEL_SECRET_FLAG, (_m, lead, flag, gap) => `${lead}${flag}${gap}${OLD_R}`),
  'telegram-bot': oldSub(OLD_TELEGRAM_BOT, () => OLD_R),
  'known-token': oldSub(oldKnownToken, () => OLD_R),
  'token-segments': (text, tally) => text.replace(OLD_TOKEN_RUN, (run) => run.split('/').map((seg) => {
    if (!OLD_TOKEN_SEGMENT.test(seg)) return seg;
    tally.masked += 1;
    return OLD_R;
  }).join('/')),
};
const oldRun = (id: string, text: string): { text: string; masked: number } => {
  const tally = { masked: 0 };
  return { text: OLD_STEPS[id]!(text, tally), masked: tally.masked };
};

/** A seeded generator (mulberry32), so a red names an input that can be found again. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What starts each bounded rule's match, and near-misses of it. */
const HEADS = [
  'TOKEN=', 'GH_TOKEN=', 'x=', 'auth=', 'PATH=', 'A_KEY=', ' --password ', ' --password=', ' --auth-token ', ' --key-file ',
  ' --bypass ', ' --dbpassword\t', ' -storepass ', ' -token=', ' --storepass ', ' --accessToken ', ' -aBcKey ', ' --ABToken ',
  ' --a1B2Secret=', ' --aToken-', 'docker login -p ', 'mysql -p', 'sshpass -p ', 'ldapsearch -w', 'ldapsearch -w ', 'redis-cli -a ',
  'gh secret set X --body ', 'gh secret set X -b ', 'gh secret set X --body=', 'curl -E c.pem:', '{"password":"', '{"password" : "',
  '"token":"', '"author":"', '"pwd": "', 'a_b_TOKEN ', 'A__KEY ', '_A_TOKEN ', 'MY_PAT ', 'aws_secret_access_key\t', 'token: ',
  'my_api_key: ', 'a__token: ', 'db_password :  ', 'x-token: ', ' -p', ' -pass', ' -passin ', ' -p[REDACTED]', 'bot12345:', 'bot1234:',
  'bot123456:', 'sk-', 'sk_live_', 'AIza', 'hf_', 'hvs.', 'hvb.', 'ya29.', 'ghp_', 'key-', '\\n', '\x1b[31m', '\\u001b[1m',
];
/** Single pieces: quotes, escapes, separators, whitespace, Unicode, an astral pair and a lone surrogate, and words. */
const PIECES = [
  '"', "'", "$'", '$', '\\', '\\"', '\\\\', '\\\n', ' ', '  ', '\t', '\n', '\r', '\r\n', ';', '&', '|', '=', '<', '>', '-', '--',
  '_', '__', '.', '..', '/', ':', ',', 'a', 'Z', '1', 'é', '✓', '\u2028', '\u2029', '\\\u2029', '\u00a0', '\u3000', '\ufeff', '😀', '\ud800',
  '[REDACTED]', 'Token', 'Key', 'TOKEN', 'token', 'Pass', 'pass', 'ApiKey', 'secret', 'password', '==', '{', '}', '[', ']',
];
/** Runs of one shape, for the counted bounds and the scanned spans. */
const RUN_UNITS = ['a', 'a1', 'A', '1', 'aB', 'a.', 'a_', '-_', 'x+y/', 'ab12', '\\a', '""', "''", 'a b', '\\"'];

function generated(seed: number, count: number): string[] {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let s = '';
    const parts = 1 + Math.floor(r() * 12);
    for (let p = 0; p < parts; p++) {
      const k = r();
      if (k < 0.3) s += pick(HEADS);
      else if (k < 0.7) s += pick(PIECES);
      else s += pick(RUN_UNITS).repeat(1 + Math.floor(r() * 80));
    }
    out.push(s);
  }
  return out;
}

/** Every tail of up to three characters from a small alphabet after every head. */
function tails(): string[] {
  const alphabet = ['a', '1', '"', "'", '\\', ' ', '\n', '.', '_', '=', '-', '$'];
  const words: string[] = [''];
  for (let len = 1; len <= 3; len++) {
    for (const w of words.filter((x) => x.length === len - 1)) for (const c of alphabet) words.push(w + c);
  }
  return HEADS.flatMap((h) => words.map((w) => h + w));
}

describe('the differential: each bounded rule answers what its frozen old copy answers', () => {
  const INPUTS = [...generated(0x6c656e67, 20_000), ...tails(), ...Object.values(PINNED).flatMap((rows) => rows.map(([i]) => i))];

  it('the frozen copies cover every bounded rule, over 140,806 inputs', () => {
    expect(Object.keys(OLD_STEPS).sort()).toEqual([...BOUNDED_RULES].sort());
    // 20,000 generated, every tail of up to three characters after each of 64 heads (64 x 1,885), the 166 pinned rows.
    expect(INPUTS.length).toBe(140_806);
  });

  it.each(BOUNDED_RULES)('%s', (id) => {
    const step = ruleStep(id, SHAPES);
    const differ = INPUTS.filter((input) => {
      const a = oldRun(id, input); const b = step(input);
      return a.text !== b.text || a.masked !== b.masked;
    });
    expect(differ.slice(0, 5)).toEqual([]);
  }, 300_000);

  it.each(['egress', 'linear-egress'] as const)('the %s profile whole, its bounded rules run by their old copies', (profile) => {
    const others = Object.fromEntries(PROFILES[profile].filter((id) => !(id in OLD_STEPS)).map((id) => [id, ruleStep(id, SHAPES)]));
    const old = (input: string): { text: string; masked: number } => {
      let text = input; let masked = 0;
      for (const id of PROFILES[profile]) {
        const c = id in OLD_STEPS ? oldRun(id, text) : others[id]!(text);
        text = c.text; masked += c.masked;
      }
      return { text, masked };
    };
    const differ = INPUTS.filter((input) => {
      const a = old(input); const b = redactCount(profile, input, SHAPES);
      return a.text !== b.text || a.masked !== b.masked;
    });
    expect(differ.slice(0, 5)).toEqual([]);
  }, 300_000);
});

describe('every caller shape reads the same through boundedRepeats', () => {
  const hex = '0123456789abcdef';
  /** Each shape's own samples: its counted minimum and one either side, its classes' edges, and near-misses. */
  const SAMPLES: Readonly<Record<CredentialMaskId, readonly string[]>> = {
    anthropic: [run('sk-ant-oat01-', 7), run('sk-ant-oat01-', 8), run('sk-ant-oat01-', 9), 'sk-ant-api03-ab_-cdEF9',
      'sk-ant-ort01-' + 'x'.repeat(40), 'sk-ant-oa01-aaaaaaaaa', 'sk-ant-OAT01-aaaaaaaaa'],
    openrouter: [run('sk-or-v1-', 7), run('sk-or-v1-', 8), run('sk-or-v1-', 9), 'sk-or-v1-abc_def12345', 'sk-or-v2-aaaaaaaaa'],
    codexGateway: ['sk-' + hex.repeat(3), 'sk-' + hex.repeat(3).slice(1), 'sk-' + hex.repeat(3) + 'a', 'sk-' + hex.toUpperCase().repeat(3)],
    genericSk: [run('sk-', 7), run('sk-', 8), run('sk-', 9), 'sk-ab_-CD12', 'sk-aaaa aaaa', 'sk-' + 'a_'.repeat(40)],
    jwt: ['eyJa.eyJb.c', 'eyJa.eyJb.', 'eyJ.eyJb.c', 'eyJhbGciOi.eyJzdWIi.sig-_x', 'eyJa.eyb.c'],
    codexTokenField: ['"access_token": "abc"', '"id_token":"a\\"b\\\\c"', '"refresh_token" : ""', '"OPENAI_API_KEY":"sk-x\\n"',
      '"access_token":"a\nb"'],
  };
  const spans = (re: RegExp, text: string): [number, string][] => [...text.matchAll(re)].map((m) => [m.index, m[0]]);

  it('every shape has samples', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(CREDENTIAL_MASKS.map((m) => m.id).sort());
  });

  it.each(CREDENTIAL_MASKS.map((m) => [m.id, m.source] as const))('%s: no counted lower bound is left, and it matches where the shape matches', (id, source) => {
    const bounded = boundedRepeats(source);
    expect(bounded).not.toMatch(/\{\d+,\}/);
    const before = new RegExp(source, 'g'); const after = new RegExp(bounded, 'g');
    for (const s of SAMPLES[id]) {
      for (const text of [s, `x ${s} y`, s + s, `${s}!${s}`, `"${s}"`]) expect(spans(after, text)).toEqual(spans(before, text));
    }
  });
});
