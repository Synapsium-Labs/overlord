```promise-delta
item: none
cause: delivery
summary: Read and write each box's own settings keys from the console and from the box's terminal, guarded by the exported value.

capability: settings-document
title: Keep every setting in one document
id prefix: SDOC
workspaces: server, agent, ccd
purpose: Export, check and apply every setting as one document through each setting's owner, and start setup from it.
out of scope:
 - Storing settings in the document, secrets in the document and the test box's keys.
manual: none - The operator manual documents the settings verbs and the installer flag.
### Requirements to add
- TBD-box-console - Read and write a box's keys from the console
  Body: Export, Check and Apply SHALL read each box's settings fresh over the agent link when they run, and SHALL write a box key only through the box's own verb, guarded by the value the export showed.
  code: `server/src/update/boxSettingWriter.ts#boxSettingWriters`
  Scenario: TBD-box-fresh - A box that answers, and one that does not
    - WHEN Export, then paste the export back
    - THEN The first box's values are current and plan no line; the second shows as unreadable
  Scenario: TBD-box-write - A pasted change to a box key
    - WHEN Apply
    - THEN The box verb writes it guarded by the exported value, and a value changed since is reported moved and not written
- TBD-box-terminal - Export and apply a box's keys at its terminal
  Body: The box's terminal SHALL export the console's document and apply only this box's entry of an exported file, as the operator only, and SHALL refuse a file it cannot place or one carrying an outside secret before any change.
  code: `ccd/ccrc#_settings_box_apply`
  Scenario: TBD-box-only - An exported file on a box's terminal
    - WHEN Apply with the box-only form
    - THEN Only this box's keys are written and the rest is saved for the console; no revision, two entries of one role or an outside secret refuse before any change
  Scenario: TBD-box-guard - A Claude Code session
    - WHEN Run the set or apply verbs
    - THEN Both refuse; export and the bare read stay open
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The operator manual's settings section documents the two verbs in the implementation pull request.
```
