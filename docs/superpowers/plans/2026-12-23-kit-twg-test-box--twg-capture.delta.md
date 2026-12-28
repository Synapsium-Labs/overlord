```promise-delta
item: none
cause: delivery
summary: Check the pinned Atlassian CLI on the test box, record its contract, pack its skills, and give the box the terminal module staging needs.

capability: kit-twg
### Requirements to add
- TBD-twg-capture - Check the release before anything of it runs
  Body: The server SHALL start a capture that names only the manifest id, and the test box SHALL run or pack nothing of the release until the binary, the checksums file, the pinned distribution file, the registry's integrity and both signatures, and the binary inside the registry's tarball all agree with its own pins, SHALL otherwise refuse and name the check, and SHALL refuse before any fetch when the capture unit is not installed; a test box or fleet agent that does not know the source SHALL end the install refused in its own word.
  code: `agent/src/testbox/kitFetch.ts#runKitFetch`, `server/src/kit/installLane.ts#createInstallLane`, `server/src/remote/io.ts#createIo`
  Scenario: TBD-capture-check - Release files where one of the five checks fails, each in turn
    - WHEN The box checks the release
    - THEN It refuses `twg-release-mismatch`, names the check, and runs and packs nothing
  Scenario: TBD-capture-older - A test box without the source, then a fleet agent without it
    - WHEN A capture is started
    - THEN The install ends refused with `box-unsupported`, then `fleet-not-ready`, and no contract or package is stored
  Scenario: TBD-capture-applied - A box that tool sync moved to a release with the capture unit, before Apply release
    - WHEN A capture is started
    - THEN The install ends refused with `twg-box-not-applied`; no release file is fetched, and no contract or package is stored
- TBD-twg-unit - Run the vendor's program alone
  Body: The test box SHALL run the checked binary only in a unit with a user of its own, no network, no way to read the service's token and a bound of five minutes.
  code: `deploy/testbox/box-steps#tbs_units`, `agent/src/testbox/systemd.ts#UNIT_NAME`
  Scenario: TBD-capture-isolated - The capture unit as installed
    - WHEN Its rules are read
    - THEN It runs as its own user with no network, and cannot read the service's token
- TBD-twg-package - Keep the contract, and place the package on a Confirm
  Body: The server SHALL work out the content id again, SHALL store the contract of a check that passes under its manifest id with or without a Confirm, SHALL place the package only on the operator's Confirm, and SHALL refuse any other install under the source name `twg-release`; the package SHALL hold the three skills and `CCRC.md` and no binary, setup skill, link or installer text, and the test box SHALL pack nothing when the capture unit left a named pipe, a record that is a link, or more than an install's limits allow.
  code: `server/src/kit/installDecide.ts#checkMatchesSource`, `server/src/kit/installLane.ts#createInstallLane`, `shared/kitInstall.ts#readKitInstallSource`
  Scenario: TBD-capture-record - A release that passes
    - WHEN The check reaches the server
    - THEN The contract is stored under the manifest id, with or without a Confirm
  Scenario: TBD-capture-package - A release that passes, on the box
    - WHEN The package is built
    - THEN It holds the three skills and `CCRC.md`, and no binary, no `twg-setup`, no link and no installer text
  Scenario: TBD-capture-confirm - A checked package
    - WHEN The operator confirms, declines or lets it expire
    - THEN Only a Confirm places it, by `kit-pull`; capturing the same content again gives the same version
  Scenario: TBD-capture-name - A repository whose source name is `twg-release`
    - WHEN An install of it is started
    - THEN It is refused
- TBD-twg-egress - Refresh the firewall across a release change
  Body: The firewall refresh SHALL leave out, and succeed past, a row the installer has not brought yet, which has no address sets and no name, SHALL refresh the other rows and then fail naming a row that has a name but not both of its sets, and SHALL change nothing and fail when the loaded table cannot be read.
  code: `deploy/testbox/bin/egress`
  Scenario: TBD-egress-waiting - The new release's refresh script on a box still set up by the install before it, then after Apply release
    - WHEN The refresh runs each time, over the names file and the firewall sets that stand
    - THEN First every existing row gets its new addresses, the new row is left alone, and the refresh succeeds; after Apply release the new row is filled too
  Scenario: TBD-egress-fault - A row that has a name but no sets, or only one of its two, in the firewall, then a firewall table that cannot be read
    - WHEN The refresh runs
    - THEN First the other rows are refreshed, and it fails and names that row; then nothing is changed, and it fails
- TBD-twg-terminal - Build the terminal module for the box's release
  Body: The test box SHALL build `node-pty` from its release's own lockfile as the unprivileged install user, for each new release and each new Node version, and SHALL place the module in that release tree at `node-pty`'s own `build/Release`, refusing a link or a wrong kind of entry anywhere on the way and any name that is not a release tag.
  code: `agent/src/testbox/service.ts#TestboxService`, `deploy/testbox/bin/install-post`
  Scenario: TBD-pty-build - A new release tree on the box, then the same tree after a new Node version
    - WHEN The box prepares it for staging
    - THEN The terminal module is built from that release's lockfile by the unprivileged install user, and placed as root's in `node-pty`'s own `build/Release`
  Scenario: TBD-pty-load - A release tree installed without install scripts, before and after the placement
    - WHEN The server's sign-in module is imported from that tree
    - THEN It fails to load before, and loads and opens a terminal after
  Scenario: TBD-pty-links - A build that left a link at the file, then at a folder above it, each to something only root may read
    - WHEN The placement runs
    - THEN It refuses each, and nothing is written to the release tree
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The Kit page carries the steps in its own words.
```
