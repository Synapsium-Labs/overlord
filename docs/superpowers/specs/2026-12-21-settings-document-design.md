# Every setting in one document: the box, the Overlord and setup

[Issue #5571](https://github.com/Synapsium-Labs/overlord/issues/5571) · Vision revision 19 · [Delivery plan](../plans/2026-12-21-settings-document.md) · [Settings file design](2026-12-08-settings-file-design.md) · [Effortless install design](2026-12-05-effortless-install-design.md)

## In short

The console already exports its settings as one JSON document, checks a pasted copy and applies each change through the door that owns it ([settings file design](2026-12-08-settings-file-design.md), slices settings-1 to settings-3 on `main`). This spec covers the four slices left. The box's own keys are read fresh and written from the console and from the box's terminal (settings-3b). The Overlord's authority rows get writers (settings-4a). The Overlord can propose a change, or make a narrowing one (settings-4). Setup can start a new box from an exported document (settings-5). No setting gets a second writer: every line still goes through its owner's door, with that door's checks, step-up and refusals. The reader should check the scenarios in section 7 and the two calls in "Where things stand".

## 1. The box's keys (settings-3b)

Each box holds its own settings in `~/.ccrc/ccrc.env`. Only `ccrc settings set` writes that file. It refuses inside a session, and when it runs without `--expect` it also refuses without a terminal.

- **Fresh reads.** Export, Check and Apply read each box over the agent link, at the moment they run. A box that does not answer shows as unreadable. An older agent that lacks the read plans "Do it there" and names the Box settings card. A document exported right after a box write, pasted back unchanged, plans no line.
- **Writes from the console.** A box line runs `ccrc settings set <KEY> <VALUE> --expect <exported value> --from console` on that box. A value changed by hand since the export is reported `moved` and is not written. A value that the box's own view refuses needs a hand repair: Check says to set it on the box's terminal with the plain form.
- **The terminal.** `ccrc settings export` prints the same document as the console. `ccrc settings apply <file> --box-only` is the operator's only, behind the same guards as `set`. It applies this box's entry, chosen by node id or by the single entry of its role (`--box` overrides). Every other change is written to a file, to apply in the console. It refuses a file with no `revision`, two entries of one role, and a secret-shaped value outside this box's keys, before any change.

## 2. The Overlord's authority rows (settings-4a)

The rung, the model class, the account pools, designate and retire, auto start, and the decision gates and ceilings become writable lines. Each writer reuses its door's existing decider and step-up rule. A paste that sets the model class, the account pools and starts the Overlord writes the two values first, so designate uses them. A line whose authority records cannot be read is refused as unmeasured.

## 3. The Overlord's settings acts (settings-4)

```mermaid
flowchart LR
  P["Overlord plans a change"] --> N{"Narrowing, on an entry the act admits?"}
  N -- "yes" --> C["change door: applied and journalled"]
  N -- "no" --> I["propose door: one settings item"]
  I --> T["Operator taps: each line applied by its owner"]
```
*Figure 1. Where an Overlord settings change goes. Only a narrowing on an admitted entry is applied without the operator.*

- Two act kinds: `propose-setting` raises one settings item for the operator, and `change-setting` applies one narrowing change. Both are journalled.
- `change-setting` never reaches an Automation row, an entry that is the operator's alone, or a line whose door asks the step-up. Each of those becomes an item instead.
- A secret line raises a secret item and nothing else.
- The operator's tap applies the item's lines through Apply's own body. A line whose key moved since the proposal is reported `moved`, and the others apply.
- Three doors, gated by a new server word, with one door tool each. The `overlord` programme's coordinator has agreed the act rows and door shapes; it reviews the door tools and its own tables in that slice.

## 4. Setup from a document (settings-5)

`install.sh --settings <file>` (with `--box <key>`) reads an exported document once, before the plan. It asks no question the file answers: the entry's role answers the role question, and the other box's address answers the pairing question. On a first install the box's keys are written through the same function as `apply --box-only`, and the console's lines are saved as a changes file to apply after sign-in. A re-run writes nothing and prints how to apply by hand. A bad or ambiguous file stops before any change, naming the problem and never a value.

## 5. Decisions

All of these come from the settings file design and its plan, which the operator approved on 2026-12-09.

| # | Decision | Chosen, and why | Status |
|---|---|---|---|
| D1 | How a box write is guarded | A compare-and-set (`--expect`), not a minted token: the box holds no document revision | Agreed |
| D2 | How the console reaches the box verb | `--from console` keeps both session refusals and skips only the terminal test | Agreed |
| D3 | A secret-shaped value in a box-only file | Refuse the file whole and point to the console's Check | Agreed |
| D4 | What the Overlord may change on its own | Narrowing changes only, never Automation rows, the operator's own entries or step-up lines | Agreed |
| D5 | Setup over an existing box | Write nothing and print the hand path | Agreed |

## 6. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: settings-document

capability: settings-document
title: Keep every setting in one document
id prefix: SDOC
workspaces: server, agent, ccd
purpose: Export, check and apply every setting as one document through each setting's owner, and start setup from it.
out of scope:
 - Storing settings in the document, secrets in the document and the test box's keys.
manual: none - The operator manual documents the settings verbs and the installer flag.
```

## 7. Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-box-fresh | A box that answers, and one that does not | Export, then paste the export back | The first box's values are current and plan no line; the second shows as unreadable |
| TBD-box-write | A pasted change to a box key | Apply | The box verb writes it guarded by the exported value, and a value changed since is reported moved and not written |
| TBD-box-only | An exported file on a box's terminal | Apply with the box-only form | Only this box's keys are written and the rest is saved for the console; no revision, two entries of one role or an outside secret refuse before any change |
| TBD-box-guard | A Claude Code session | Run the set or apply verbs | Both refuse; export and the bare read stay open |
| TBD-authority | A paste changing the rung, gates, model class, pools or the Overlord's start | Check and Apply | Each line follows its door's direction and step-up, and the start uses the values written just before it |
| TBD-authority-unread | Unreadable authority records | Check | The affected line is refused as unmeasured |
| TBD-act-narrow | The Overlord at advise, and a narrowing on an admitted entry | It calls the change door | The change applies and is journalled as one act |
| TBD-act-item | Any other change, or one that touches an Automation row, an entry that is the operator's alone or a step-up line | The Overlord proposes it | One settings item is raised, nothing applies, and the operator's tap applies the lines that did not move |
| TBD-install | A first install with an exported document | Run setup with the settings flag | No question the file answers is asked, the box keys are written and the console's lines wait for sign-in |
| TBD-install-refuse | A re-run install, or a bad or ambiguous file | Run setup with the settings flag | A re-run writes nothing and prints the hand path; a bad file stops before any change, naming no value |

## Where things stand

### Agreed

The settings file design and its plan (operator approval of 2026-12-09), with the coordinator's calls on the box-only secret refusal and the hand repair. The `overlord` coordinator's answers on the act rows and doors.

### Waiting on you

Nothing is waiting on a product decision. Whether Automation rows stay outside the Overlord's own changes is asked in a separate item, recommending that they do; this spec builds that reading.

### Later

The defaults rest (`defaults-2`) and the test box's keys stay outside this document.
