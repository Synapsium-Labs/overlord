---
format: promise-requirement@0.1.0
id: KTWG-9
capability: kit-twg
status: live
---
### Requirement: KTWG-9 - Send the server's own key, and only where the fleet box takes it

The server SHALL fill the field `serverKey` of Connect, Apply release and Repair from its own approval signing key, SHALL refuse a request that names the field with nothing run, and SHALL send it only while the fleet box's `ccd caps` announces `testbox-server-key-v1`, so an older admin lane runs the three acts as before.

code: `server/src/testboxAdmin.ts#registerTestboxAdminRoutes`

#### Scenario: OVD-S192 - A placed key outlives a settings edit and a request that names a key
- GIVEN A box holding a key
- WHEN A box settings edit runs, or a request names a key itself
- THEN The placed key is unchanged, and the request is refused

#### Scenario: OVD-S193 - A fleet box whose admin lane does not know the field
- GIVEN A fleet box whose admin lane does not know the field
- WHEN Connect, Apply release and Repair run
- THEN Each works, and the field was not sent
