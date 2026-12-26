---
format: promise-requirement@0.1.0
id: KTWG-10
capability: kit-twg
status: live
---
### Requirement: KTWG-10 - Check the release before anything of it runs

The server SHALL start a capture that names only the manifest id, and the test box SHALL run or pack nothing of the release until the binary, the checksums file, the pinned distribution file, the registry's integrity and both signatures, and the binary inside the registry's tarball all agree with its own pins, SHALL otherwise refuse and name the check, and SHALL refuse before any fetch when the capture unit is not installed; a test box or fleet agent that does not know the source SHALL end the install refused in its own word.

code: `agent/src/testbox/kitFetch.ts#runKitFetch`, `server/src/kit/installLane.ts#createInstallLane`, `server/src/remote/io.ts#createIo`

#### Scenario: OVD-S201 - Release files where one of the five checks fails, each in turn
- WHEN The box checks the release
- THEN It refuses `twg-release-mismatch`, names the check, and runs and packs nothing

#### Scenario: OVD-S202 - A test box without the source, then a fleet agent without it
- WHEN A capture is started
- THEN The install ends refused with `box-unsupported`, then `fleet-not-ready`, and no contract or package is stored

#### Scenario: OVD-S203 - A box that tool sync moved to a release with the capture unit, before Apply release
- WHEN A capture is started
- THEN The install ends refused with `twg-box-not-applied`; no release file is fetched, and no contract or package is stored
