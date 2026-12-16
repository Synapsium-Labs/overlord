// The side panel's view, kept per device (programme console C1, D-9811): the project tree (the default) or the repository
// cards, which keep the doors the tree has no place for yet. Ring L1 over the one storage port (`lib/storage.ts`, D-7190): one
// key, one of two words. Anything else stored, or nothing, reads as the tree.
import { readKey, writeKey, type StorageSource } from '../lib/storage';

export const PANEL_VIEW_KEY = 'ccrc.panel-view.v1';
export const PANEL_VIEWS = ['projects', 'repositories'] as const;
export type PanelView = (typeof PANEL_VIEWS)[number];

export function storedPanelView(from?: StorageSource): PanelView {
  return readKey(PANEL_VIEW_KEY, from) === 'repositories' ? 'repositories' : 'projects';
}

/** Keep the choice; false when the store refused it (the page then holds it for the visit). */
export function rememberPanelView(view: PanelView, from?: StorageSource): boolean {
  return writeKey(PANEL_VIEW_KEY, view, from);
}

/** The switch's words. */
export const PANEL_VIEW_WORDS: Readonly<Record<PanelView, string>> = { projects: 'By project', repositories: 'By repository' };
