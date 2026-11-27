const SIDEBAR_COLLECTION_PREFIX = "sidebar-collection-";
const CONTENT_COLLECTION_PREFIX = "content-collection-";

/**
 * Build the drop id for a Collection band in the content list.
 *
 * The virtualizer renders a Collection's header and each of its bookmark rows
 * as separate absolutely-positioned nodes, so covering the whole band takes one
 * droppable per node. `suffix` keeps those ids unique while still naming the
 * same Collection; Collection ids are UUIDs, so "#" cannot collide with one.
 */
export function contentCollectionDropId(collectionId: string, suffix?: string) {
  return `${CONTENT_COLLECTION_PREFIX}${collectionId}${suffix === undefined ? "" : `#${suffix}`}`;
}

export function isCollectionDropId(dropId: string) {
  return dropId.startsWith(SIDEBAR_COLLECTION_PREFIX)
    || dropId.startsWith(CONTENT_COLLECTION_PREFIX);
}

export function parseCollectionDropId(dropId: string) {
  const raw = dropId.startsWith(SIDEBAR_COLLECTION_PREFIX)
    ? dropId.slice(SIDEBAR_COLLECTION_PREFIX.length)
    : dropId.slice(CONTENT_COLLECTION_PREFIX.length);
  return raw.split("#")[0];
}

const SAVED_GROUP_PREFIX = "saved-group-";

/** Drop id of the saved group card on the group detail page (`/groups/:groupId`). */
export function savedGroupDropId(groupId: string) {
  return `${SAVED_GROUP_PREFIX}${groupId}`;
}

export function isSavedGroupDropId(dropId: string) {
  return dropId.startsWith(SAVED_GROUP_PREFIX);
}

export function parseSavedGroupDropId(dropId: string) {
  return dropId.slice(SAVED_GROUP_PREFIX.length);
}

/** Whether a collection drop id belongs to a shelf in the content list, not to a sidebar row. */
export function isContentCollectionDropId(dropId: string) {
  return dropId.startsWith(CONTENT_COLLECTION_PREFIX);
}

const SIDEBAR_NAV_PREFIX = "sidebar-nav-";
const SIDEBAR_NAV_TARGETS = ["favorites", "archive", "trash"] as const;

/** The sidebar navigation rows a bookmark can be dropped on. */
export type SidebarNavTarget = (typeof SIDEBAR_NAV_TARGETS)[number];

/** Drop id for the Favorites, Archive or Trash row of the sidebar. */
export function sidebarNavDropId(target: SidebarNavTarget) {
  return `${SIDEBAR_NAV_PREFIX}${target}`;
}

export function parseSidebarNavDropId(dropId: string): SidebarNavTarget | null {
  if (!dropId.startsWith(SIDEBAR_NAV_PREFIX)) {
    return null;
  }
  const target = dropId.slice(SIDEBAR_NAV_PREFIX.length);
  return SIDEBAR_NAV_TARGETS.find((candidate) => candidate === target) ?? null;
}

export function isSidebarNavDropId(dropId: string) {
  return parseSidebarNavDropId(dropId) !== null;
}

/** Drop id of the sidebar's saved-groups area, where a browser tab group is saved as a new group. */
export const SIDEBAR_GROUPS_DROP_ID = "sidebar-groups";

const CHROME_GROUP_PREFIX = "group-drop-";

/** Drop id of a `/tabs` group card, for the browser tab group `groupId`. */
export function chromeGroupDropId(groupId: number) {
  return `${CHROME_GROUP_PREFIX}${groupId}`;
}

/** The browser tab group behind a `/tabs` group card's drop id, or null. */
export function parseChromeGroupDropId(dropId: string): number | null {
  if (!dropId.startsWith(CHROME_GROUP_PREFIX)) {
    return null;
  }
  const groupId = Number.parseInt(dropId.slice(CHROME_GROUP_PREFIX.length), 10);
  return Number.isNaN(groupId) ? null : groupId;
}
