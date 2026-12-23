import { startAgent } from './server.js';

// Last-resort backstop: log and keep running rather than let Node's default
// behavior (terminate the process) turn any missed rejection anywhere in
// the agent into a fleet-wide outage. The dispatch path in server.ts is the
// real fix (validated request shapes + a `.catch` on every handler
// invocation) — this is defense in depth for whatever that misses.
process.on('unhandledRejection', (reason) => {
  console.error('ccrc-agent: unhandled rejection (ignored, process stays up):', reason);
});

// A fleet box installed before its pairing (host pairing, pair-step) has no token yet: the agent stays up, unpaired, and
// refuses every connection until the pairing step commits one. It then adopts that token at the next connection, with
// no restart, and holds it for the life of the process (pairing.ts, call 7215).
const token = process.env.CCRC_AGENT_TOKEN || null;
if (token === null) console.error('ccrc-agent: not paired (no CCRC_AGENT_TOKEN): every connection is refused until a pairing is committed');

const agent = await startAgent({
  host: process.env.CCRC_AGENT_HOST,
  port: process.env.CCRC_AGENT_PORT ? Number(process.env.CCRC_AGENT_PORT) : undefined,
  token,
  projectsRoot: process.env.CCRC_PROJECTS_ROOT,
});

console.log(`ccrc-agent on ${process.env.CCRC_AGENT_HOST ?? '127.0.0.1'}:${agent.port}`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    void agent.close().finally(() => process.exit(0));
  });
}
