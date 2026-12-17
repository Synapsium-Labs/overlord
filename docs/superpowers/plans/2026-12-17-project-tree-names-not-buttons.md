# The project tree and the project page draw names, not ghost buttons

**Spec:** [Programme console design](../specs/2026-12-15-programme-console-design.md) §5.1 and §5.2: the tree and the project page as C1 built them.

**Goal:** the side panel's project tree and the project page's cards read as lists of names, on every skin, as the design drew them.

**Change:** `pwa/src/ledgers/ledgers.css` and `ProjectTreePanel.tsx` (the row class), `ProjectScreen.tsx` (a session link's hook class);
`pwa/browser/project-tree-names.browser.test.ts` measures it in a real Chrome, both skins.

## Deviations found

- **D-9902** (project-tree-names-not-buttons): C1 drew the tree's and the project page's names with `GHOST_ANCHOR`, the ghost
  button's shape (a hairline box, text centred), and named the tree's row `pt-row`, which Tailwind also reads as a padding-top
  utility (`var(--row-h)`) and emits. The rows were 76 to 96px tall, each chevron took a share of its row (`BareRow`'s `w-full`), and
  a card's title sat centred in a full-width box, off-screen in a narrow column. The row is `tree-row`; the names keep the anchor's
  tap floor and lift without its hairline and start at the start; the chevron is a tap square; the chosen side-panel view is drawn
  as chosen.
