---
format: promise-requirement@0.1.0
id: HPAIR-7
capability: host-pairing
status: live
---
### Requirement: HPAIR-7 - Resume an interrupted step only on proof

A re-run of the pairing step SHALL continue an interrupted step only when the pending record is readable, names the destination and host key verified now and the endpoints this run is given, the token file's digest matches it and every committed side carries its pairing id and token, SHALL then commit only what is missing with the recorded token, or only remove the record, SHALL discard a token file with no record and start again, SHALL answer 11 and write nothing for a readable side or record it cannot account for, and 13 and write nothing for one it cannot read, and the status check SHALL report `interrupted` as record-only or one-side.

code: `ccd/ccrc#_pair_status`

#### Scenario: OVD-S135 - A step interrupted after one commit, for the same verified pair of hosts
- WHEN Run the status check, then the step again, and repeat after a second interruption
- THEN The status reads exactly {"status":"not-paired","interrupted":"one-side"}, only the missing side is committed with the same token, nothing is overwritten or rotated, and the status reads paired

#### Scenario: OVD-S136 - A step interrupted after the pending record, before either commit
- WHEN Run the status check, then the step again
- THEN The status reads exactly {"status":"not-paired","interrupted":"record-only"}, both sides are committed with the recorded token, and a token file with no record is discarded and the step starts again

#### Scenario: OVD-S137 - A proven interrupted transaction re-run with another agent endpoint or server origin
- WHEN Run the step again
- THEN It answers 11 and writes nothing on either box

#### Scenario: OVD-S138 - A step interrupted after both commits, before the record is removed
- WHEN Run the status check, then the step
- THEN The status reads exactly {"status":"paired"}, and the step only removes the record, rewriting neither side

#### Scenario: OVD-S139 - A readable side with no pending record, or a record with another pairing id, host key, destination or digest
- WHEN Run the pairing step
- THEN It answers 11, writes nothing on either box and reaches no agent

#### Scenario: OVD-S140 - A side or the pending record that cannot be read, torn or empty
- WHEN Run the status check, then the step
- THEN The status answers exactly unmeasured (13), and the step exits 13 and writes nothing
