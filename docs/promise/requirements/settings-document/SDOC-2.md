---
format: promise-requirement@0.1.0
id: SDOC-2
capability: settings-document
status: live
---
### Requirement: SDOC-2 - Export and apply a box's keys at its terminal

The box's terminal SHALL export the console's document and apply only this box's entry of an exported file, as the operator only, and SHALL refuse a file it cannot place or one carrying an outside secret before any change.

code: `ccd/ccrc#_settings_box_apply`

#### Scenario: OVD-S103 - An exported file on a box's terminal
- WHEN Apply with the box-only form
- THEN Only this box's keys are written and the rest is saved for the console; no revision, two entries of one role or an outside secret refuse before any change

#### Scenario: OVD-S104 - A Claude Code session
- WHEN Run the set or apply verbs
- THEN Both refuse; export and the bare read stay open
