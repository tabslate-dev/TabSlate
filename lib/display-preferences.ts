import { idbGet, idbPut } from "@/lib/idb";

/** Rows each shelf previews in the "All bookmarks" view; 0 shows every bookmark. */
export type PreviewRows = 2 | 4 | 0;

export interface ContentDisplayPrefs {
  previewRows: PreviewRows;
  /** Cards show the address and tags line; off gives the compact one-line card. */
  showCardMeta: boolean;
  showQuickAccess: boolean;
}

export const DEFAULT_CONTENT_DISPLAY_PREFS: ContentDisplayPrefs = {
  previewRows: 2,
  showCardMeta: true,
  showQuickAccess: true,
};

export const CONTENT_DISPLAY_PREFS_KV_KEY = "content-display-prefs";
export const COLLAPSED_COLLECTIONS_KV_KEY = "collapsed-collections";
export const TABS_RAIL_OPEN_KV_KEY = "tabs-rail-open";

/** What this device remembers about how the content area is laid out. Never synced. */
export interface LocalDisplayState {
  display: ContentDisplayPrefs;
  collapsedCollectionIds: string[];
  tabsRailOpen: boolean;
}

interface KvRecord {
  key: string;
  value: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPreviewRows(value: unknown): value is PreviewRows {
  return value === 2 || value === 4 || value === 0;
}

/** Reads a stored value, defaulting each field another version may have written differently. */
export function parseContentDisplayPrefs(value: unknown): ContentDisplayPrefs {
  if (!isRecord(value)) {
    return DEFAULT_CONTENT_DISPLAY_PREFS;
  }
  return {
    previewRows: isPreviewRows(value.previewRows) ? value.previewRows : DEFAULT_CONTENT_DISPLAY_PREFS.previewRows,
    showCardMeta: typeof value.showCardMeta === "boolean" ? value.showCardMeta : DEFAULT_CONTENT_DISPLAY_PREFS.showCardMeta,
    showQuickAccess: typeof value.showQuickAccess === "boolean"
      ? value.showQuickAccess
      : DEFAULT_CONTENT_DISPLAY_PREFS.showQuickAccess,
  };
}

export function parseCollapsedCollections(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value.filter((id): id is string => typeof id === "string"))];
}

export function parseTabsRailOpen(value: unknown): boolean {
  return typeof value === "boolean" ? value : true;
}

export async function readLocalDisplayState(): Promise<LocalDisplayState> {
  const [display, collapsed, rail] = await Promise.all([
    idbGet<KvRecord>("kv", CONTENT_DISPLAY_PREFS_KV_KEY),
    idbGet<KvRecord>("kv", COLLAPSED_COLLECTIONS_KV_KEY),
    idbGet<KvRecord>("kv", TABS_RAIL_OPEN_KV_KEY),
  ]);
  return {
    display: parseContentDisplayPrefs(display?.value),
    collapsedCollectionIds: parseCollapsedCollections(collapsed?.value),
    tabsRailOpen: parseTabsRailOpen(rail?.value),
  };
}

export async function writeContentDisplayPrefs(prefs: ContentDisplayPrefs): Promise<void> {
  await idbPut<KvRecord>("kv", { key: CONTENT_DISPLAY_PREFS_KV_KEY, value: prefs });
}

export async function writeCollapsedCollections(ids: readonly string[]): Promise<void> {
  await idbPut<KvRecord>("kv", { key: COLLAPSED_COLLECTIONS_KV_KEY, value: [...ids] });
}

export async function writeTabsRailOpen(open: boolean): Promise<void> {
  await idbPut<KvRecord>("kv", { key: TABS_RAIL_OPEN_KV_KEY, value: open });
}
