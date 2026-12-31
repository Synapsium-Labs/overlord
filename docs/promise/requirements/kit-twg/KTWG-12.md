---
format: promise-requirement@0.1.0
id: KTWG-12
capability: kit-twg
status: live
---
### Requirement: KTWG-12 - Keep the contract, and place the package on a Confirm

The server SHALL work out the content id again, SHALL store the contract of a check that passes under its manifest id with or without a Confirm, SHALL place the package only on the operator's Confirm, and SHALL refuse any other install under the source name `twg-release`; the package SHALL hold the three skills and `CCRC.md` and no binary, setup skill, link or installer text, and the test box SHALL pack nothing when the capture unit left a named pipe, a record that is a link, or more than an install's limits allow.

code: `server/src/kit/installDecide.ts#checkMatchesSource`, `server/src/kit/installLane.ts#createInstallLane`, `shared/kitInstall.ts#readKitInstallSource`

#### Scenario: OVD-S205 - A release that passes
- WHEN The check reaches the server
- THEN The contract is stored under the manifest id, with or without a Confirm

#### Scenario: OVD-S206 - A release that passes, on the box
- WHEN The package is built
- THEN It holds the three skills and `CCRC.md`, and no binary, no `twg-setup`, no link and no installer text

#### Scenario: OVD-S207 - A checked package
- WHEN The operator confirms, declines or lets it expire
- THEN Only a Confirm places it, by `kit-pull`; capturing the same content again gives the same version

#### Scenario: OVD-S208 - A repository whose source name is `twg-release`
- WHEN An install of it is started
- THEN It is refused
