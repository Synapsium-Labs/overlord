```promise-delta
item: none
cause: delivery
summary: Poll Automation choices only on their page.

capability: automation-settings
### Requirements to add
- TBD-polling - Limit routine reads to Automation
  Body: Settings SHALL poll dispatch abandonment, scope sweeping and delegation adoption only on Automation.
  It SHALL cancel routine reads on departure and refresh once per control on return.
  code: `pwa/src/screens/settings/SettingsDataProvider.tsx#SettingsReads`
  Scenario: TBD-quiet - Keeping the index quiet
    - GIVEN the operator opens the Settings index
    - WHEN two minutes pass and the tab returns
    - THEN shared status stays available without polling those three choices
  Scenario: TBD-leave - Stopping routine reads on departure
    - GIVEN the three Automation reads are pending
    - WHEN the operator returns to the index
    - THEN each request is aborted and routine refreshes stop
  Scenario: TBD-reopen - Refreshing a new visit
    - GIVEN earlier requests ignore cancellation
    - WHEN Automation reopens before the next timer tick
    - THEN each choice refreshes once and late replies cannot replace the display or cache
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and recovery steps stay unchanged.
```
