// Settings › Edit as JSON (settings plan 2026-12-13, wave S1, Task 5; spec 2026-12-08 §4): the page's words and its one pure helper.
// Ring L1: pure, no React, no fetch, no DOM. The section (`EditAsJsonSection.tsx`) draws them. Wave S2 adds Paste, Check and Apply
// to the same two files; their words join this one.
import type { SettingsDocument } from '../../../../shared/settingsDoc';

/** The page's one-line lead, under its title. */
export const EDIT_AS_JSON_LEAD =
  'The whole settings document as this server reads it now. Copy it or save it as a file; this page changes nothing.';

/** The text box's accessible name. */
export const EDIT_AS_JSON_LABEL = 'Settings document';

/** The two buttons. */
export const EDIT_AS_JSON_COPY = 'Copy all';
export const EDIT_AS_JSON_DOWNLOAD = 'Download';

/** The file Download saves. */
export const EDIT_AS_JSON_FILE_NAME = 'overlord-settings.json';

/** Said while the first read is out. */
export const EDIT_AS_JSON_READING = 'Reading the settings…';

/** Said when the read failed or answered no document, with the button that reads again. */
export const EDIT_AS_JSON_READ_FAILED = 'The settings document could not be read.';
export const EDIT_AS_JSON_RETRY = 'Retry';

/** Said after Copy all: it worked, or the browser refused (no clipboard outside a secure context, or a refusal). */
export const EDIT_AS_JSON_COPIED = 'Copied';
export const EDIT_AS_JSON_COPY_FAILED = 'The browser did not allow the copy. Select the text above and copy it by hand.';

/** The one text the page shows, copies and saves: the document, two-space indented. */
export function documentText(doc: SettingsDocument): string {
  return JSON.stringify(doc, null, 2);
}
