---
format: promise-requirement@0.1.0
id: SDOC-1
capability: settings-document
status: live
---
### Requirement: SDOC-1 - Read and write a box's keys from the console

Export, Check and Apply SHALL read each box's settings fresh over the agent link when they run, and SHALL write a box key only through the box's own verb, guarded by the value the export showed.

code: `server/src/update/boxSettingWriter.ts#boxSettingWriters`

#### Scenario: OVD-S101 - A box that answers, and one that does not
- WHEN Export, then paste the export back
- THEN The first box's values are current and plan no line; the second shows as unreadable

#### Scenario: OVD-S102 - A pasted change to a box key
- WHEN Apply
- THEN The box verb writes it guarded by the exported value, and a value changed since is reported moved and not written
