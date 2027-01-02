---
capability: kit-document
exposure: external
---
**Read and change the kit as one document**

The kit document is the whole kit store as one JSON text: every source with whether you trust it, every package with its source and version, and the packages each role and each project adds. It holds names and versions only, never a command, a credential or a path on a machine.

**In the console**

1. Open **Kit** from Settings.
2. At the foot of the page, choose **Edit as JSON**. The document opens to read, with a text box below it where you can edit it.
3. Choose **Copy** to copy the text. If the browser refuses, select the text and copy it by hand.

Choose **Read the document again** after changing the kit elsewhere on the page.

**Change the kit**

1. Edit the document in the text box. You may change what each role and each project adds. Every package's line stays as it is. Every source keeps its line, but you may change whether you trust it.
2. Choose **Preview**. Nothing is changed yet. The page lists, in plain words, what each layer gains and loses, which sources become trusted or stop being trusted, and every hook that joins a layer.
3. Choose **Confirm** once. The whole document is applied, or none of it. If a layer gains a package or a source becomes trusted, you are first asked to confirm it's you, unless you did so in the last few minutes. That is asked once for the whole document; then choose **Confirm** again.

- A refused line says why. Nothing can be applied until every refused line is changed.
- **Kept as is** names a layer you did not change that holds a package today's rules would refuse. It does not stop your other changes.
- If the kit changed after the document was read, nothing is applied and your text stays. Choose **Load the current kit** to see the kit as it stands beside your text. Copy what you want to keep from your text, choose **Replace my text with the kit shown**, then make your change again.
- If what the document would do changed after the preview, the new preview is shown for you to confirm.
- A masked value may stay as it is on its own line. To add a masked package to another layer, write its name in full.
- A text that is not a kit document has its problems listed by where they are. The first 100 are listed, then how many more there are. A very long place name is cut and ends in **…**.
- Some problems are listed alone, and the rest show only once they are fixed: a text that is not JSON, a key written twice, and a version this server does not read.
- A text over 256 KiB cannot be previewed. A kit that large can still be read and copied.
- Changing the kit needs sign-in to be on. Installing a package from the document is not available yet.

**In a terminal**

On the machine that runs your sessions, run `overlord kit show`. It prints the same document and changes nothing. Any session may run it too.

**What you may see**

- `storeDigest` identifies the kit the document was read from. It changes with any stored source, package or layer, and never with the order of a layer's packages.
- A value recognised as a secret is replaced by a mask. The names of roles and projects are never masked.
- If one stored entry cannot be read, no document is shown at all, so a partial kit is never mistaken for the whole one.
- If the server is older than the console or the command, both say so. Update the server, then try again.
