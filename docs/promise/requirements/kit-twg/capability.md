---
format: promise-capability@0.1.0
capability: kit-twg
title: Atlassian through its own CLI
id_prefix: KTWG
workspaces:
  - agent
  - ccd
  - deploy
  - pwa
  - server
  - shared
manual: none - The Kit page carries the steps in its own words, and the manual's Kit section is updated by the slice that ships each one.
---
## Purpose

Let sessions use Jira and Confluence through a pinned Atlassian CLI that only the server signs in to, after the test box has checked the release and a staging run has passed.

## Out of scope

- Arming the gateway row, the forwarding command on the fleet box, and files in or out of a call.
