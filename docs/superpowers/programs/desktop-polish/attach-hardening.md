# Desktop polish wave 246: harden stored attachments (`attach-hardening`)

Completion plan Task 6m, run 5999. The ticket collects what the reviews of attach any file (reviews 3647 and 3686 of
wave 172) and of the long paste (review 4157 of wave 194) left for later. Nothing rendered or ran before this wave; the
hardening matters more now that any file can be attached. Each claim below is labelled **measured** (a command was run
and its result seen), **sourced** (read from the code) or **inferred**.

## What changed

- **Sourced.** The store is private. `agent/src/fileops.ts#writePrivateFile` is the one writer rule for both stores:
  the clip `0600`, its session folder `0700`, applied with `chmod` after the `mkdir` and the write, so the umask has no
  say and a session folder an older build left `0755` is narrowed. The agent's `writeB64` (the fleet box) and the local
  server's `writeFileB64` (`server/src/io.ts`, which already imported from that file) both call it. No wire change.
- **Sourced.** The serve reply's headers are decided once, in `server/src/clip.ts#clipServeHeaders`, and the clip route
  in `server/src/server.ts` only sends them: the serve table's type, else `application/octet-stream`; `nosniff`;
  `content-security-policy: sandbox`; `content-disposition: inline` with the stored name for a row of the table, and
  `attachment` with the stored name for anything else; the immutable private cache line as before. The stored name
  passed `CLIP_NAME_RE` (`[A-Za-z0-9._-]`), so it needs no escaping inside the quotes.
- **Sourced.** The serve table's text rows (`md`, `txt`, `log`, `csv`, `tsv`, `yaml`, `yml`) declare
  `; charset=utf-8` in `shared/clipServe.ts`. `application/json`, `application/rtf`, `application/pdf` and the four
  picture rows are unchanged.
- **Sourced.** One definition of the limits. The server's own copies (`MAX_UPLOAD_BYTES`, `MAX_ATTACHMENTS` in
  `server/src/server.ts`) are gone; the upload and prompt routes read `CLIP_MAX_BYTES` and `CLIP_MAX_PER_MESSAGE` from
  `shared/api.ts`, as the composer already did. The console's refusal words derive the megabyte figure from the same
  constant through one owner, `CLIP_LIMIT_MB_WORDS` in `pwa/src/lib/refusalWords.ts`, which `useAttachImage.ts` reads
  too. Rendered strings are byte-identical. `shared/api.ts` is not touched (it sits at its growth cap). The guard reads
  both route handlers from the parse census: no comparison there has a numeric constant other than 0 or 1, and each
  handler reads its shared limit (review 6013 F2).
- **Sourced. Legitimately different: the agent's read cap.** `MAX_READ_B64_BYTES` in `agent/src/fileops.ts` stays a
  12 MB constant of its own. It bounds every base64 read the agent serves (one reply frame), not only a clip's, so it
  is a different fact from the clip limit. The invariant that matters, that the agent can read back anything the
  server stored, is pinned: `server/test/clip-hardening.test.ts` goes red when the cap falls below `CLIP_MAX_BYTES`.
  Its comment now names the shared limit instead of the deleted server constant (review 6013 F1).
- **Sourced.** Review 3686's four items, in `pwa/src/session/useAttachImage.ts`:
  - F1: a declared picture whose name has no usable extension (`Makefile`, `shot`, `photo.`, `x.t~t`, an extension over
    12 characters, a nameless paste) is now registered for the document fallback, under the name the composer gives any
    document with no usable extension (`<stem>.noext`, `pasted-<ms>.noext`), so undecodable bytes go up untouched.
  - F2: the size check sits in the as-is upload, so Retry on a fallback chip that is over the limit refuses with the
    too-large words and sends no request. Such a file still takes a tray slot (below).
  - F3: a picture already within the 2048 px edge (or under the small-PNG rule) whose re-encode is not smaller keeps
    the original (uploaded as it arrived when it fits). A picture over 2048 px always goes up as its re-encode, so the
    edge cap holds whatever the bytes do (review 6013 F3, the coordinator's ruling: no departure). "still … after
    shrinking" is said only when the re-encode really is smaller in bytes and still over; otherwise the words are the
    plain too-large words.
  - F4: a pin that the table's `image/` rows are exactly the four picture extensions (`server/test/clip-hardening.test.ts`).
- **Sourced.** Review 4157's items, in `pwa/src/session/Composer.tsx`, `usePasteSave.ts` and their tests:
  - A1: when the draft changed while a paste was saving (a cut of a selected chip, the slash menu's pick, an extension
    or autofill), nothing is sent, as before, and the composer now says why in its status line: "The draft changed while
    the pasted text was saving, so nothing was sent." The sentence lives in `longPasteWords.ts`. It shows after a failed
    save too (the failing chip cut while it saved), beside any still-live chip's own failure words, and never when a
    send went out.
  - A2: a second session-change case has an upload that rejects after the re-render, so it goes red if the id-change
    arm keeps the failures. The original case, an upload that succeeds after the id changes, stays beside it (review
    6013 F4).
  - The draft-moved words go when the next Send is tapped, with no edit between, and stay gone while that save runs
    (review 6013 F5).
  - A4: a case presses Send, then Enter, after an unpointable failure: nothing is sent as typed text without the
    operator's tap, and the notice stays. There is one upload in total: the saved file is reused, so no later press
    (Send, Ctrl+Enter, Enter, the typed-text tap) uploads again. Today's behaviour, pinned, not changed.
  - A6: no observable consequence of dropping `pasteSave.reset()` from the deliver path was found (chip numbers are never
    reused, and the bar draws a failure only for a live chip), so it is pinned with a transparent module wrapper of
    `usePasteSave` that counts the calls.
  - F1 (browser leg): the pricing case in `pwa/browser/long-paste-attach.browser.test.ts` seeds the chat list's row
    model from rows measured in a first page, then compares the drawn pointer row with the list's own price,
    `estimateRow(model, 2 + PASTED_CHIP_LINES)`, within 2 px, and keeps the no-jump check.
- **Sourced.** One existing pin changed on purpose: `server/test/paste-pointer-send.test.ts`'s pasted-text serve case
  read "opens as text/plain with no charset, as every attached text document does today"; it now expects
  `text/plain; charset=utf-8` and the sandbox policy.

## The browser measurement

- **Measured, 2026-12-15, Chromium 153.0.8010.12 (headless, Playwright's build on the fleet box), locales en-US, ru-RU
  and ja-JP.** A UTF-8 file served as `text/plain`, `text/markdown` or `text/yaml` with no charset is decoded as
  windows-1252: Cyrillic, CJK and Greek text show as mojibake in the opened tab. With `; charset=utf-8` it reads
  correctly. `application/json` with no charset reads correctly. `text/csv` and `text/tab-separated-values` are
  downloaded rather than shown. So the fault shows, and the text rows declare UTF-8.
- **Measured, same build.** Under `content-security-policy: sandbox`: a PDF still opens in the built-in viewer (a
  one-page PDF drew its page with the toolbar); a picture opened on its own and the same picture as an `<img>` in a
  page both drew at 40 by 40; UTF-8 text read correctly; an HTML file's script did not run. The same held with
  `sandbox; default-src 'none'`; the reply sends `sandbox` alone, the ticket's word.
- **Unmeasured.** WebKit (Playwright's 2359 build would not launch on the fleet box), so Safari on a phone or a Mac is
  not measured, for the charset nor for the sandboxed PDF viewer. Firefox is not installed on the fleet box. The charset
  declaration is right for every browser by the HTTP rules; whether Safari's or Firefox's PDF viewer opens a sandboxed
  PDF is the open question.

## Red first

- **Measured.** `server/test/clip-hardening.test.ts` on main's code: 15 of 16 red (the F4 pin is green on main, as it
  pins a property main already has; its mutant is below). The route cases added to `server/test/clip-any-file.test.ts`
  and the store-mode cases were red until the serve route and the writer were wired.
- **Measured.** `agent/test/clip-write-mode.test.ts`'s two new cases with main's `writeB64` body: red, file mode 436
  (`0664`) against 384 (`0600`), folder 493 (`0755`) against 448 (`0700`).
- **Measured.** `pwa/test/attach-hardening.test.tsx` on main's engine: 11 of 15 red (F1's six, F2, F3's three, the
  limit words). Its later cases were added after that run and were not run on main's engine; their red evidence is
  the mutants below. The over-limit `Makefile` case could not pass there: main uploads that file as `Makefile.png`,
  never `Makefile.noext`, which the case waits for.
- **Measured.** Review 4157 A1's case red before the fix; A2, A4, A6 and the browser leg each red under the mutant
  that names its defect (below).

## Mutation table

Each mutant applied alone, the named case run, the file restored byte for byte (`git diff` empty after each).

| guard | mutant | case that went red |
|---|---|---|
| sandbox policy | drop the `content-security-policy` line from `clipServeHeaders` | 9 cases in `clip-hardening` (picture, text row, the six opaque types, every row) |
| download disposition | disposition always `inline` | the six opaque-download cases in `clip-hardening` |
| inline for table rows (D-9737) | the `pdf` row sent as `attachment` | "sends every table row with the sandbox policy and a disposition (no row is exempt)"; `clip-any-file` "serves an uploaded .pdf inline as application/pdf, with nosniff" |
| UTF-8 rows | `txt: 'text/plain'` | "declares UTF-8 on every text row, and on no other"; `clip.test.ts` "is exactly the fourteen inline types" |
| picture rows (review 3686 F4) | add `gif: 'image/gif'` to the table | "types exactly the four picture extensions as images" |
| private folder | drop `chmod(dir, …)` in `writePrivateFile` | agent and server "narrows a session folder an older build left open" |
| private file | drop `chmod(p, …)` in `writePrivateFile` | agent "narrows … and a file it overwrites" |
| private store | main's `writeB64` body | both agent mode cases |
| one limit definition | a `MAX_UPLOAD_BYTES = 12 * 1024 * 1024` binding back in the upload route | "the server imports both limits from shared/api.ts and binds no value of its own" |
| one limit definition (review 6013 F2) | the four-file limit inline in the prompt route, `raw.length > 4` | "the upload and prompt routes compare against the shared limits, never a number of their own" |
| one limit definition | the upload route's check as `12 << 20`, `12582912` or `12 * 1024 * 1024`, each alone, written inline in the comparison (as a bound initialiser only `12 * 1024 * 1024` is caught: review 6021, corrected in the ledger) | the same case |
| one limit definition | the upload route compares against another imported constant, so `CLIP_MAX_BYTES` is imported but unused | the same case ("the upload route reads CLIP_MAX_BYTES") |
| agent read cap (review 6013 F1) | `MAX_READ_B64_BYTES = 11 * 1024 * 1024` | "the agent can read back a clip of the largest size the server stores" |
| F1 registration | the third branch's registration never taken | the six F1 cases (`Makefile`, `shot`, `photo.`, `x.t~t`, a 13-letter extension, a nameless paste) and "an undecodable declared picture with no usable extension, over the limit, is refused and its Retry sends nothing" |
| F2 size check | delete the size throw in the as-is upload | "says the too-large words again and makes no request" and "an undecodable declared picture with no usable extension, over the limit, is refused and its Retry sends nothing" |
| F3 keep original | always take the re-encode | "uploads the original … larger and the original fits", "keeps the original when the re-encode is exactly as large", the over-limit words case |
| F3 word choice | always the "still … after shrinking" words | "refuses, without "still" or "after shrinking" …" |
| F3 edge cap (review 6013 F3) | keep the original whenever the re-encode is not smaller, whatever its edge | "a picture over 2048 px goes up as its re-encode even when the re-encode is not smaller" and "a picture over 2048 px whose re-encode is larger and over the limit is refused in the plain words" |
| limit words | the literal `'That file is too large — 12 MB is the limit.'` | "follows the constant: a different limit is a different sentence" |
| A1 words | the draft-moved flag never set | "a cut of a selected chip during a save is not sent, and the composer says why (review 4157 A1)" and "a draft changed while saving by any way the hold does not cover is not sent, and stays" |
| A2 failures reset | id-change arm `setFailures(failed)` | "a session change in place while a save runs ends the hold: the answer is dropped, nothing fails" |
| id-change arm (review 6013 F4) | `if (idNow.current !== sid && failed.size > 0)` | "a session change in place while a save runs, then the upload succeeds: nothing is sent, the hold ends, no failure shows" |
| send-time clear (review 6013 F5) | delete `setDraftMoved(false)` at the start of a send | "the draft-moved words go when the next Send is tapped, with no edit between, and stay gone while it saves" |
| A4 no typed send | the unpointable arm also delivers the typed text | "after that failure Send and Enter meet it again …" |
| A6 reset call | delete `pasteSave.reset()` from deliver | both "composer forgets the saved files …" cases |
| browser price | the list prices a chip at 0 lines | the pricing case, in all 8 views (8 failed, 32 passed of 40; drawn 148 px against the list's first-held 96 px), measured again by review 6013 |

Equivalent under test, kept on purpose: the `mode` given to `mkdir` and to the write. The `chmod`s after them cover
both; the create modes close the moment between creating the file and narrowing it, which no test can observe.

## Departures from the plan (defined in `docs/superpowers/plans/2026-12-15-attach-hardening-departures.md`)

- **D-9737 (`inline-for-table-rows`).** The ticket says "a download disposition on the reply". The reply sends `attachment`
  only for a type the serve table does not know (every such file is already an opaque download by its type), and
  `inline` with the stored name for a row of the table, because the console opens a picture, a PDF or a text file in a
  tab and an `attachment` there would turn each into a download. Cost if wrong: one word per row in `clipServeHeaders`, the rule's one home. A table row
  flipped to `attachment`, or an unknown type to `inline`, turns a named case red (mutation table).
- **D-9738 (`a5-corrections-in-new-note`).** Review 4157 A5 asks that the long-paste note's mutant rows be corrected. A
  worker does not edit an existing note under `docs/superpowers/programs/`, so the corrections are here, for the
  ledger to fold in:
  - `F7a-drop-cancel` (that note's mutant list) is cut off with an ellipsis. Its mutant is `|| saving` added to the
    drop guard in `Composer.tsx`, `if (id === undefined || disabled || saving) return;`, read by the composer-long-paste
    case for a drop during a save.
  - `F9c-look-alike-priced` is cut off. The reviewer's rebuild: "any session with a clips folder is priced as a chip",
    red in "a look-alike is priced as the text it is drawn as" and "only a pointer of this session is a chip".
  - `H12-identity-store` replaces the stored text with `chips0`, a name that exists nowhere in `usePasteSave.ts`: it is
    a reference error caught as an upload failure, so its case goes red because nothing is sent, not because a wrong
    text was stored. The identity store's real pins are other rows (M08 in round 1).
  - "82 of 82" is 80 distinct mutants: `P1-plural-always` and `F8-word-owner` rewrite the same occurrence, and
    `C3-cansend-saving` and `X4-cansend-saving-merged` produce the same line.

## Known limits

- **Design work, carried.** The tray and the leading control have no held look of their own while a paste saves
  (review 4157 A3): the hold is real and exposed to assistive tech (a disabled group, `aria-busy` on Send, the
  "Saving pasted text…" status line), but nothing on the tray or the leading control changes how it looks. The spec
  draws none.
- **Sourced.** A declared picture that does not decode and is over the limit still takes a tray slot until it is
  removed: the composer cannot know it will not decode without decoding it.
- **Sourced.** Only the session folder is narrowed. The `~/.cc-clips` root keeps whatever mode it has (`mkdir` makes it
  `0700` only when it creates it); the session folder's `0700` already stops anyone else reaching the files.
- **Inferred.** A fleet box still on an older agent writes clips without the private modes until its agent is updated;
  the server cannot tell, and nothing on the wire changed. A box updated to this build narrows each session folder the
  next time a clip is written there; clips written before stay as they were.
- **Sourced.** The browser leg's "list's own price" is the first row size a mutation observer sees, which relies on
  the observer running before the list measures the row. It was 8 of 8 green and red under its mutant; if it ever
  flakes, read the first value after the wait instead (task review of this wave, minor 3).
- **Sourced (review 6013).** The operator's screenshot verb (`ccd clip`) writes into the same session folder with a
  plain `mkdir -p` and a move, so a session folder that only that verb has written keeps the umask's mode until a
  console write narrows it. The console's attach path never reaches that verb, and `ccd` is outside this wave.
- **Unchanged from main.** No per-session upload quota; the multipart bound (25 MB) is looser than the 12 MB check that
  follows it.

## Claims and consent

`server/src/server.ts` (the serve route, the two limits) is held by another programme's run; its holder agreed to the
exact hunks before the edit. `agent/src/fileops.ts` is held by wave 245's run; its holder agreed to the exact hunks
before the edit. `pwa/src/lib/api.ts` and `pwa/test/control-census.test.ts` are not touched.
