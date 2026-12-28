// The unpaired agent's pick-up of a committed pairing (host pairing, pair-step; call 7215). Pure: no IO here.
//
// An agent started with no token is unpaired and refuses every hello. While it is unpaired, each new connection asks
// its env file once (the measured read is `pairingFile.ts`); the first read that finds the token the pairing step
// committed makes the agent adopt it, and from then on the token is held for the life of the process and the file is
// never read again, so an edited file cannot rotate a live agent's token. Every other answer keeps it unpaired: an
// absent file, one that holds no token line, one it could not read and one whose token line it cannot decide. Unreadable
// is never folded into absent: the two are separate answers, though both refuse.

/** What one read of the env file found. `token` carries the value and is never logged, echoed or returned elsewhere. */
export type PairingRead =
  | { kind: 'token'; token: string }
  | { kind: 'no-token' }      // the file stands and holds no CCRC_AGENT_TOKEN line (an address-only file)
  | { kind: 'absent' }        // a proven ENOENT
  | { kind: 'unreadable' }    // any other failure, or not a regular file
  | { kind: 'malformed' };    // a token line this reader cannot decide

/** The token the pairing step commits: 32 random bytes as lowercase hex, written as one plain line. */
const COMMITTED_LINE = /^CCRC_AGENT_TOKEN=([0-9a-f]{64})$/;
/** Any line systemd's EnvironmentFile could read as the token key: leading blanks, an `export` word, blanks before `=`. */
const TOKEN_KEY = /^[ \t]*(?:export[ \t]+)?CCRC_AGENT_TOKEN[ \t]*=/;

/** Decides the env file's text. A CR or NUL anywhere, a second token line, a token line under a line that ends in a
 *  backslash (systemd may join the two), or a token line in any shape but the committed one is `malformed`. */
export function pairingFromText(text: string): PairingRead {
  if (/[\r\0]/.test(text)) return { kind: 'malformed' };
  const lines = text.split('\n');
  let found: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!TOKEN_KEY.test(line)) continue;
    if (found !== null) return { kind: 'malformed' };
    if (i > 0 && lines[i - 1]!.endsWith('\\')) return { kind: 'malformed' };
    const m = COMMITTED_LINE.exec(line);
    if (m === null) return { kind: 'malformed' };
    found = m[1]!;
  }
  return found === null ? { kind: 'no-token' } : { kind: 'token', token: found };
}

/** One connection's pick-up: a held token is kept and nothing is read; an unpaired agent reads once and adopts only a
 *  committed token. */
export function adoptPairing(held: string | null, read: () => PairingRead): string | null {
  if (held !== null) return held;
  const r = read();
  return r.kind === 'token' ? r.token : null;
}
