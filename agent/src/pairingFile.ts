// The one measured read of the agent's env file for the pairing pick-up (`pairing.ts` decides; call 7215).
//
// Absent is a proven ENOENT and nothing else: a directory, a file it may not open, a FIFO or any other failure is
// `unreadable`. A file over READ_CAP bytes, or one holding a byte systemd would not take in a unit's env file (>= 0x80),
// is `malformed`. The read never throws, and nothing it reads reaches a log: the caller gets the decision only.
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { pairingFromText, type PairingRead } from './pairing.js';

const READ_CAP = 64 * 1024;

export function readPairingFile(file: string): PairingRead {
  let fd: number;
  try {
    // O_NONBLOCK: a FIFO standing at the path must not hold the connection open; it is answered unreadable below.
    fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'absent' } : { kind: 'unreadable' };
  }
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) return { kind: 'unreadable' };
    if (st.size > READ_CAP) return { kind: 'malformed' };
    const buf = Buffer.alloc(READ_CAP + 1);
    let n = 0;
    for (;;) {
      const got = readSync(fd, buf, n, buf.length - n, null);
      if (got === 0) break;
      n += got;
      if (n > READ_CAP) return { kind: 'malformed' };
    }
    const bytes = buf.subarray(0, n);
    if (bytes.some((b) => b >= 0x80)) return { kind: 'malformed' };
    return pairingFromText(bytes.toString('latin1'));
  } catch {
    return { kind: 'unreadable' };
  } finally {
    closeSync(fd);
  }
}
