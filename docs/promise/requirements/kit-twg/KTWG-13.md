---
format: promise-requirement@0.1.0
id: KTWG-13
capability: kit-twg
status: live
---
### Requirement: KTWG-13 - Refresh the firewall across a release change

The firewall refresh SHALL leave out, and succeed past, a row the installer has not brought yet, which has no address sets and no name, SHALL refresh the other rows and then fail naming a row that has a name but not both of its sets, and SHALL change nothing and fail when the loaded table cannot be read.

code: `deploy/testbox/bin/egress`

#### Scenario: OVD-S209 - The new release's refresh script on a box still set up by the install before it, then after Apply release
- WHEN The refresh runs each time, over the names file and the firewall sets that stand
- THEN First every existing row gets its new addresses, the new row is left alone, and the refresh succeeds; after Apply release the new row is filled too

#### Scenario: OVD-S210 - A row that has a name but no sets, or only one of its two, in the firewall, then a firewall table that cannot be read
- WHEN The refresh runs
- THEN First the other rows are refreshed, and it fails and names that row; then nothing is changed, and it fails
