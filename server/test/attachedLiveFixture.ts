// D-8808 (Linear hierarchy wave 8, Task 8.3): the attached-issues read's LIVE fixture, `fixtures/linking/attached-issues-live.json`,
// built from the one live capture of Linear's answer (#3123): every call of every slot, as the read is asked it, at `callLinear`'s
// FetchLike. Its own fields say how the scrub's stand-ins were mapped to Linear-shaped fixture values, and what the capture could
// not keep. This is its one loader; nothing here reaches a network.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** One call's answer: the URL asked, the status and the body Linear sent. */
export interface LiveAnswer { url: string; status: number; body: unknown }
/** One slot (one Linear workspace) of the capture: its stand-in, the team keys its key reaches, and its answers in order. */
export interface LiveSlot { workspace: string; teamKeys: string[]; answers: LiveAnswer[] }
export interface LiveFixture { name: string; document: string; urls: string[]; slots: LiveSlot[] }

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'linking', 'attached-issues-live.json');

/** The fixture, read once. */
export const LIVE: LiveFixture = JSON.parse(readFileSync(FILE, 'utf8')) as LiveFixture;

/** The answer slot `slot` (0-based, the capture's order) gave for `url`: a fresh copy of the body each time, so a shaper can
 *  never change the fixture. Throws for a URL the capture never asked that slot, so a test never answers with a made-up call. */
export function liveAnswer(slot: number, url: string): { status: number; body: unknown } {
  const a = LIVE.slots[slot]?.answers.find((x) => x.url === url);
  if (a === undefined) throw new Error(`the live capture never asked slot ${slot} about ${url}`);
  return { status: a.status, body: JSON.parse(JSON.stringify(a.body)) as unknown };
}

/** The live team key the read decides on: the one team every attached issue of the capture belongs to (`TEAM-M`, mapped). */
export const LIVE_TEAM = 'TEAMM';
