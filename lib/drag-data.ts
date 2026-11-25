import type { TabGroupColor } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";
import type { BookmarkViewMode } from "@/lib/view-preferences";

/** An open browser tab being dragged. */
export interface TabDragData {
  type: "tab";
  tabId: number;
  /** The browser tab group the tab is in; -1 when it is in none. */
  fromGroupId: number;
  title: string;
  url: string;
  favIconUrl: string;
}

/** A browser tab group being dragged from the Tabs page. */
export interface TabGroupDragData {
  type: "tab-group";
  groupId: number;
  groupName: string;
  groupColor: TabGroupColor;
  tabs: BrowserTab[];
}

/** A bookmark card being dragged. */
export interface BookmarkDragData {
  type: "bookmark";
  bookmarkId: string;
  title: string;
  url: string;
  favicon: string;
  imageUrl: string;
  variant: BookmarkViewMode;
}

/** Everything the dashboard lets the user drag. */
export type DragData = TabDragData | TabGroupDragData | BookmarkDragData;

/** Whether a draggable's data is one of the dashboard's drags; dnd-kit types it as unknown. */
export function isDragData(value: unknown): value is DragData {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const type: unknown = Reflect.get(value, "type");
  return type === "tab" || type === "tab-group" || type === "bookmark";
}
