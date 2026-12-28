---
format: promise-requirement@0.1.0
id: KTWG-5
capability: kit-twg
status: live
---
### Requirement: KTWG-5 - Refuse a page token that is an address

The gateway SHALL refuse a page token that begins with `https:`, `http:` or `file:`, in any letter case, before anything runs, and SHALL keep accepting a page token of the measured form.

code: `server/src/kit/twgPolicy.ts#twgCallOf`

#### Scenario: OVD-S184 - A page token beginning `https:`, `HTTP:` or `file:`
- WHEN A session calls
- THEN It refuses `twg-input-refused`; a measured token form still passes
