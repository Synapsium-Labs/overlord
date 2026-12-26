```promise-delta
item: none
cause: delivery
summary: Re-check each standing account hold's stored start report against today's launch check, in one read that changes nothing.

capability: launch-check-diagnosis
### Requirements to add
- TBD-hold-recheck - Tell whether a standing hold's start would still fail
  Body: The server SHALL answer one session-gated read that runs each standing account hold's own stored start report through today's launch check and says `still-fails`, `passes-now` or `cannot-tell`, and SHALL write nothing. A report that is missing, unreadable, of another launch profile, or not measured in full with no failed check SHALL be `cannot-tell`, never `passes-now`, and SHALL not change another hold's answer. The console SHALL show each answer beside its hold in safe words, and SHALL never say that a hold is cleared, that clearing is safe or that an account is at fault.
  code: `server/src/continuity/accountHolds.ts#standingHolds`
  Scenario: TBD-recheck - Standing holds with stored, missing or unreadable start reports
    - WHEN The operator re-checks
    - THEN Each answers still fails, passes now or cannot tell, and no hold or setting changes
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The words are the console's own and add no new operator act.
```
