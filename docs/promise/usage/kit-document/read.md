---
capability: kit-document
exposure: external
---
**Read the kit as one document**

The kit document is the whole kit store as one JSON text: every source with whether you trust it, every package with its source and version, and the packages each role and each project adds. It holds names and versions only, never a command, a credential or a path on a machine.

**In the console**

1. Open **Kit** from Settings.
2. At the foot of the page, choose **Edit as JSON**. The document opens to read, with a text box below it where you can edit it.
3. Choose **Copy** to copy the text. If the browser refuses, select the text and copy it by hand.

Choose **Read the document again** after changing the kit elsewhere on the page.

**In a terminal**

On the machine that runs your sessions, run `overlord kit show`. It prints the same document and changes nothing. Any session may run it too.

**What you may see**

- `storeDigest` identifies the kit the document was read from. It changes with any stored source, package or layer, and never with the order of a layer's packages.
- A value recognised as a secret is replaced by a mask. The names of roles and projects are never masked.
- If one stored entry cannot be read, no document is shown at all, so a partial kit is never mistaken for the whole one.
- If the server is older than the console or the command, both say so. Update the server, then try again.
