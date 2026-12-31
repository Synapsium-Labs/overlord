---
format: promise-requirement@0.1.0
id: KTWG-15
capability: kit-twg
status: live
---
### Requirement: KTWG-15 - Take staging orders from the server alone

The test box SHALL start, answer for or cancel a staging run only on a frame signed with the server's key that names this box's own unexpired one-time value, SHALL otherwise refuse and do nothing, and SHALL name a missing or different key; the server SHALL sign and send no such frame while the operator's switch for signing stands.

code: `agent/src/testbox/service.ts#TestboxService`, `server/src/coord/approvalsign.ts#loadOrCreateApprovalSigner`

#### Scenario: OVD-S239 - A start, ask or cancel frame that is unsigned, altered, replayed or expired
- WHEN It reaches the box with a valid box token
- THEN It is refused `twg-frame-refused`, and nothing is started, told or stopped

#### Scenario: OVD-S240 - A box holding another public key than the server's, then none
- WHEN Staging is started
- THEN It answers `twg-box-key-mismatch`, then `twg-box-key-missing`, and works once the key is placed

#### Scenario: OVD-S241 - The operator's kill switch for signing stands on the server
- WHEN Staging is started, asked about or cancelled
- THEN Start and cancel answer `twg-signing-off`, no frame is signed or sent, and the state read keeps the last known step
