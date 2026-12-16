// The rules whose value is a run of pieces (masker-length-1, plan `docs/superpowers/plans/2026-12-16-redact-long-values-bound.md`):
// `secret-assigns`, `secret-flag`, `single-dash-secret`, `camel-secret-flag` and `program-flags` read a value as bash
// joins it into one word (`VALUE` in `shared/redact.mjs`), and `json-pair` reads a JSON string. This file pins what each
// rule answers today, input by input, and that a value of up to 4 MiB is masked exactly as a short value of the same
// shape is. Each rule is driven alone, through `ruleStep`.
import { describe, it, expect } from 'vitest';
import { ruleStep } from '../../shared/redact.js';
import { credentialMaskSource } from '../../shared/api.js';
import { VALUE_LOOP_RULES, longValueCases } from './redactValueShapes.js';

const SHAPES = { genericSk: credentialMaskSource('genericSk'), jwt: credentialMaskSource('jwt') };
const MiB = 1024 * 1024;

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
};

describe('each value-loop rule answers what it answered before the loop changed', () => {
  it('every value-loop rule has pinned rows', () => {
    expect(Object.keys(PINNED).sort()).toEqual([...VALUE_LOOP_RULES].sort());
  });

  it.each(VALUE_LOOP_RULES)('%s', (id) => {
    const step = ruleStep(id, SHAPES);
    for (const [input, text, masked] of PINNED[id]!) {
      expect(step(input), JSON.stringify(input)).toEqual({ text, masked });
    }
  });
});

describe('a value of up to 4 MiB is masked as a short value of the same shape is', () => {
  it('the cases cover every value-loop rule', () => {
    expect([...new Set(longValueCases(64).map((c) => c.id))].sort()).toEqual([...VALUE_LOOP_RULES].sort());
  });

  it.each([64, MiB, 4 * MiB])('at %i characters', (n) => {
    for (const { id, shape, input, output } of longValueCases(n)) {
      expect(ruleStep(id, SHAPES)(input), `${id} ${shape}`).toEqual({ text: output, masked: 1 });
    }
  }, 300_000);
});
