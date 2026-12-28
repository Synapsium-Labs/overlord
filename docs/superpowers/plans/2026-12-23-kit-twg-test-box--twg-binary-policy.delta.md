```promise-delta
item: none
cause: delivery
summary: Place the pinned Atlassian CLI on the server, read its update policy once a day, and check each live call when it runs.

capability: kit-twg
title: Atlassian through its own CLI
id prefix: KTWG
workspaces: agent, server, shared, pwa, deploy, ccd
purpose: Let sessions use Jira and Confluence through a pinned Atlassian CLI that only the server signs in to, after the test box has checked the release and a staging run has passed.
out of scope:
 - Arming the gateway row, the forwarding command on the fleet box, and files in or out of a call.
manual: none - The Kit page carries the steps in its own words, and the manual's Kit section is updated by the slice that ships each one.
### Requirements to add
- TBD-twg-place - Place only the pinned release
  Body: The server SHALL place the Atlassian CLI only through a door that asks for a recent sign-in, only from the pinned address and only when the bytes match the pinned SHA-256, SHALL otherwise place nothing and name the reason, and SHALL check the file again before the first run after a placement.
  code: `server/src/kit/twgBinary.ts#placeTwgBinary`, `server/src/kit/twgRoutes.ts#registerKitTwgRoutes`, `server/src/kit/twgRunner.ts#makeTwgRunner`
  Scenario: TBD-binary-place - The pinned address serves other bytes, redirects to another origin, or serves the pinned bytes
    - WHEN The operator places the binary with a step-up
    - THEN Only the pinned bytes are placed; otherwise nothing is, and the reason is named
  Scenario: TBD-binary-forget - A binary check is under way
    - WHEN A placement finishes before that check does
    - THEN The next run checks the file again, and the older answer is never used
- TBD-twg-policy - Read the update policy once a day
  Body: While the pinned binary is placed, the server SHALL read the release's update policy at most once a day, and one hour after a failed read, SHALL raise one notice for each new minimum version, and SHALL refuse each live call only while a policy it has read refuses the pinned version.
  code: `server/src/kit/twgWiring.ts#twgWiringOf`, `server/src/kit/twgOutcome.ts#twgPolicyOf`
  Scenario: TBD-policy-daily - A placed binary, then none
    - WHEN A day of watcher ticks passes
    - THEN One read is made, one notice is raised per new minimum, and with no binary nothing is read
  Scenario: TBD-policy-refuses - A Live row
    - WHEN The policy enforces a minimum above the pin, then becomes unreadable
    - THEN Each call refuses `twg-upgrade-required`, then no call is refused for it
- TBD-twg-call - Check each live call when it runs
  Body: After the launch, kit and role checks, the gateway SHALL refuse a live call while sessions run on the server's own host, and while no passed staging record stands for the current manifest id and run digest, and SHALL NOT refuse a call because the host is unmeasured.
  code: `server/src/kit/gatewayVerdict.ts#gatewayVerdict`, `server/src/kit/twgArm.ts#twgStagingPassed`
  Scenario: TBD-call-host - A Live row
    - WHEN Sessions come to run on the server's host, then the host is unmeasured
    - THEN The call refuses `twg-sessions-here`, then no call is refused for it
  Scenario: TBD-call-staging - A Live row and a pass for another manifest id or run digest
    - WHEN A session calls
    - THEN It refuses `twg-staging-unpassed` and nothing runs
- TBD-twg-held - Hold a pass and a contract to the pinned release
  Body: A staging pass SHALL count only while the full command the server builds for every operation and server act is the one the pass was made under, and a recorded contract SHALL count only when its version, its SHA-256 and its manifest id equal the pinned ones.
  code: `server/src/kit/twgPolicy.ts#twgExecOf`, `server/src/kit/twgOutcome.ts#twgContractHolds`
  Scenario: TBD-run-digest - The live run rules, then the same rules with one variable's value changed, and with `-i` dropped
    - WHEN The run digest is worked out for each
    - THEN Each change gives another digest, and a pass held under the first no longer counts
  Scenario: TBD-contract-version - A contract for another version, SHA-256 or manifest id
    - WHEN The arm is asked
    - THEN The contract does not count
- TBD-twg-cursor - Refuse a page token that is an address
  Body: The gateway SHALL refuse a page token that begins with `https:`, `http:` or `file:`, in any letter case, before anything runs, and SHALL keep accepting a page token of the measured form.
  code: `server/src/kit/twgPolicy.ts#twgCallOf`
  Scenario: TBD-cursor-scheme - A page token beginning `https:`, `HTTP:` or `file:`
    - WHEN A session calls
    - THEN It refuses `twg-input-refused`; a measured token form still passes
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The Kit page carries the steps in its own words.
```
