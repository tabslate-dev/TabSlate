# Dashboard Drag and Undo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every drag on the dashboard say what releasing will do and report what it did: cards drag from anywhere after 5px of movement, a selected card carries the whole selection, the target under the pointer is highlighted only when the drop would change data, and every result of a drag or of the bulk action bar comes with an undo.

**Architecture:** One pure function, `decideDrop` (`lib/drop-policy.ts`), maps a drag, its bookmarks, the target under the pointer and a snapshot of the stores to "executable or not", a label and an action. `TabsDndProvider` asks it on every target change (for the label, the highlight and the screen-reader announcement) and again on release with fresh data; `executeDrop` (`lib/drop-execution.ts`) carries the action out through the existing store actions and returns the notice (with its undo) and the bookmarks that landed. Transient drag state lives in `useDragFeedbackStore`, which cards read with boolean selectors, and the single floating notice lives in `useActionNoticeStore`, shown by `ActionNotice`.

**Tech Stack:** TypeScript, React 19, Zustand, `@dnd-kit/core` 6.3 (`MouseSensor`, `TouchSensor`, `DragOverlay`, modifiers, announcements), `@tanstack/react-virtual` 3.14, Tailwind CSS v4, Radix UI, react-router-dom, Bun tests with happy-dom.

**Spec:** [2026-11-25-dashboard-shelves-and-drag-design.md](../specs/2026-11-25-dashboard-shelves-and-drag-design.md), sections 6.9 to 6.11, the rail's check mark and hint from 6.12, the "Move to…" item of 6.7, the dragged-row rule of section 8, section 10, and the drag parts of sections 11 and 12, with decisions D1 (the notice stays the top `Alert`), D2 (undoing a tab save moves the new bookmarks to the trash), D6 (Favorites cards are draggable), D7 (every drag starts by distance, `/tabs` included) and D9 (the rail's check mark). This is plan 3 of 3 (spec section 13).

**Depends on:** [Plan 1](2026-11-25-sidebar-tag-cloud-and-pinned-nav.md) (`SidebarNav`, `sidebar-body.tsx`) and [Plan 2](2026-11-25-dashboard-shelves-and-cards.md) (the card components, `BookmarksContent`, `createRangeExtractor`, `RailTabRow`, the `selection` colours). Every "replace" step below quotes the files as they are after both.

**Status:** Not started. Work on the branch that already contains Plans 1 and 2. Commit after each task. Do not push.

## Global Constraints

From the spec:

- A mouse drag starts once the pointer has moved more than **5px**; no hold is needed. A touch drag starts after a **250ms** hold and is abandoned if the finger moves more than **5px** first. A pen is handled as a mouse.
- A drag never starts from the selection badge, the hover actions, a tag, the notes button, a text field, or an open menu or popover. These controls carry `data-no-drag`. The cards lose their grip handle; the `/tabs` page keeps its handles, without any special treatment.
- Pressing a selected card drags every selected bookmark, including those beyond a preview, in view order. Pressing an unselected card drags only that card and leaves the selection as it is. Tabs and tab groups are dragged one at a time.
- One pure function decides every drop: it returns whether releasing changes data ("executable"), the label that follows the pointer, and the action. It is asked while the pointer moves between targets and again, with the latest store state, on release. The full table is spec section 6.9; the existing outcomes for tabs and tab groups do not change.
- The preview is a compact card: a **28px** icon tile, a one-line title and the host, between **200px** and **280px** wide, **52px** tall. Several items show one or two stacked edges and a count badge; one item shows neither. The label sits **16px** below it, on the `selection` colour when executable and on dark grey otherwise. The preview is placed by a custom dnd-kit modifier, without a new dependency.
- The dragged cards stay where they are at **40%** opacity.
- Only the target under the pointer is highlighted, and only when releasing there would change data. A shelf lights up as one band from its title to its last row (Plan 2's `ShelfHighlight`); a sidebar row gets a 7% `selection` tint, a 1.5px inset outline and a `selection`-coloured icon. While a bookmark is dragged, the icons of the sidebar's Favorites, Archive and Trash rows use the `selection` colour from the start. During any drag the cards' hover actions are not rendered and the bulk action bar fades out.
- On an executable release the data changes at once and the preview fades out within **160ms**. On a release that changes nothing, or on Esc, the preview flies back to its source within **200ms**. Esc during a drag cancels only the drag; it does not clear the selection. A successful drop of a dragged selection clears the selection; a cancelled one keeps it.
- After a move or a save, the resulting cards that are on screen are highlighted for **700ms**; when a result is out of sight (collapsed shelf, beyond a preview), that shelf's count and its "N more" light up in the `selection` colour for the same time. Archive and Trash drops have no landing highlight.
- With `prefers-reduced-motion`, the preview neither flies back nor fades, and the landing highlight (on a card, on a shelf's count) comes and goes without a transition; its duration is unchanged.
- There is one floating notice: the top-centre `Alert` from `CLAUDE.md`. A notice without undo stays **3 seconds**, one with undo **8 seconds**; hovering or focusing it pauses the countdown; a new notice replaces the old one and the old undo stops working. While a notice with undo is shown, Cmd+Z (macOS) or Ctrl+Z (elsewhere) runs the undo, except when focus is in a text field.
- Undo works on the result that is still there: a move puts back the bookmarks still in the target collection, a favorite clears only the marks it set, archive and trash restore what is still in those buckets, and saving tabs moves the bookmarks it created to the trash (decision D2). An undo is an ordinary user edit: it writes a new `updatedAt` and is enqueued for sync.
- Restoring from the trash uses the Trash page's three-level rule (own collection, an active collection with the same name, the default collection), moved into one shared function.
- In the tabs rail, a tab whose address matches an active bookmark visible in the current workspace under the strict rule shows a check mark instead of the current-tab dot; the rail ends with the line "拖到收藏集即可保存". Saving does not close tabs.
- Do not add dependencies. Do not switch to `@dnd-kit/react`. Do not change the server, sync protocol or quotas.

From `CLAUDE.md`:

- Use bun for everything. Tests run with `bun test test/<file>`; type check with `bun run compile`.
- Strict TypeScript. Never use `any`. Avoid type assertions (`as`, `!`). Always use curly braces for `if`. Prefer `interface` for object shapes.
- Named exports for new components. Event handlers are named `handle…`.
- Zustand: one fine-grained selector per value; never destructure a store; never derive (filter, sort, map) inside a selector. Derived data in render goes through `useMemo`.
- `syncEngine?.enqueue()` is called outside any `set()` updater.
- Read text only through `useTranslation().t`. Every new string goes into both `public/_locales/en/messages.json` and `public/_locales/zh_CN/messages.json`, keys shaped `[module]_[description]`, counts through `_one` / `_other` pairs.
- Floating notices use `<Alert>` with fixed positioning, not custom pills.
- Do not create new markdown files. Do not replace smart quotes with straight quotes.

In component tests the translation function is stubbed: `t("key")` returns `"key"`, and `t("key", ["a", "b"])` returns `"key[a,b]"`. happy-dom has no layout, so the drag tests give the dragged and target elements their rectangles by stubbing `getBoundingClientRect`, and they move the pointer once past 5px before moving onto a target, because dnd-kit measures the targets only after a drag has started.

---

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `lib/drop-ids.ts` | Modify | Drop ids of the sidebar's Favorites, Archive and Trash rows, the saved-groups area and the `/tabs` group cards; telling content ids from sidebar ids |
| `lib/drag-data.ts` | Create | The three kinds of drag data (moved out of the provider), `isDragData`, and the bookmark drag's `getDragIds` |
| `lib/message-ref.ts` | Create | A message key with its substitutions, for code that has no `t` at hand |
| `lib/drop-policy.ts` | Create | `decideDrop`: executable, label, action for every drag and target |
| `lib/drag-sensors.ts` | Rewrite | `DashboardMouseSensor` (5px), `DashboardTouchSensor` (250ms), `canStartDragFrom` |
| `lib/drag-collision.ts` | Create | `pointerCollision`: the target under the pointer, or the nearest one within 24px of a gap |
| `lib/restore-target.ts` | Create | Where a bookmark coming back from the trash goes |
| `store/bookmarks-store.ts` | Modify | `restoreBookmarksFromArchive`, `restoreBookmarksFromTrash` |
| `store/action-notice-store.ts` | Create | The current notice, its undo and its countdown |
| `components/dashboard/action-notice.tsx` | Create | The notice itself, with Undo and Cmd/Ctrl+Z |
| `lib/editable-target.ts` | Create | `isEditableTarget`, shared by the selection scope and the notice |
| `components/dashboard/bulk-actions/bulk-notice.tsx` | Delete | Replaced by the shared notice |
| `components/dashboard/bulk-actions/index.tsx` | Modify | Shows its results through the shared notice, with undo for Move, Archive and Delete; fades out during a drag |
| `lib/undo-actions.ts` | Create | Undo of move, favorite, archive, trash and saved tabs, and how an undo is reported |
| `store/drag-feedback-store.ts` | Create | What is dragged, from which card, and what just landed |
| `components/dashboard/bookmark-card/` | Modify | Landed and drag-source states; no hover actions during a drag; "Move to…" |
| `lib/drag-overlay.ts` | Create | Preview width, the pointer modifier, the drop animation |
| `components/dashboard/drag-preview.tsx` | Create | The compact preview and its label |
| `lib/drop-execution.ts` | Create | `executeDrop`: runs an action and describes the result |
| `components/dashboard/tabs-dnd-provider.tsx` | Rewrite | Sensors, collision, policy, preview, announcements, notices, landing |
| `components/dashboard/content/draggable-bookmark-card.tsx` | Rewrite | Carries the selection; no dashed outline |
| `components/dashboard/favorites-content.tsx` | Modify | Its cards are draggable |
| `components/dashboard/sidebar/droppable-zone.tsx` | Create | Sidebar drop targets, highlighted only when executable (moved out of `sidebar/index.tsx`) |
| `components/dashboard/sidebar/sidebar-nav.tsx` | Rewrite | Favorites, Archive and Trash become drop targets |
| `components/dashboard/content/index.tsx`, `content/shelf-header.tsx` | Modify | The dragged card's row stays rendered; the landing flash |
| `components/dashboard/tabs-rail.tsx` | Modify | Saved check mark; drag hint |
| `components/dashboard/shared/bookmark-menu-items.tsx`, `bookmark-dialog.tsx`, `lib/bookmark-dialog-events.ts` | Modify | "Move to…" opens the form on its collection field |
| `components/dashboard/trash-content.tsx` | Modify | Uses the shared restore rule |
| `hooks/use-selection-scope.ts` | Modify | Esc during a drag leaves the selection alone |
| `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json` | Modify | Labels, notices, announcements, rail copy, "Move to…" |
| `ARCHITECTURE.md`, `CLAUDE.md` | Modify | The drag system, the notice, the new files |

---

### Task 1: Drop ids

**Files:**
- Modify: `lib/drop-ids.ts`
- Test: `test/drop-ids.test.ts`

**Interfaces:**
- Consumes: the existing `contentCollectionDropId`, `isCollectionDropId`, `parseCollectionDropId`, `savedGroupDropId`, `isSavedGroupDropId`.
- Produces: `isContentCollectionDropId(dropId): boolean`; `type SidebarNavTarget = "favorites" | "archive" | "trash"`; `sidebarNavDropId(target): string` (`"sidebar-nav-favorites"` and so on); `parseSidebarNavDropId(dropId): SidebarNavTarget | null`; `isSidebarNavDropId(dropId): boolean`; `SIDEBAR_GROUPS_DROP_ID = "sidebar-groups"`; `parseChromeGroupDropId(dropId): number | null` for the `/tabs` page's `group-drop-{id}` cards.

- [ ] **Step 1: Write the failing tests**

In `test/drop-ids.test.ts`, replace:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import {
  contentCollectionDropId,
  isCollectionDropId,
  isSavedGroupDropId,
  parseCollectionDropId,
  parseSavedGroupDropId,
  savedGroupDropId,
} from "@/lib/drop-ids";

describe("collection drop ids", () => {
```

with:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import {
  SIDEBAR_GROUPS_DROP_ID,
  contentCollectionDropId,
  isCollectionDropId,
  isContentCollectionDropId,
  isSavedGroupDropId,
  isSidebarNavDropId,
  parseChromeGroupDropId,
  parseCollectionDropId,
  parseSavedGroupDropId,
  parseSidebarNavDropId,
  savedGroupDropId,
  sidebarNavDropId,
} from "@/lib/drop-ids";

describe("collection drop ids", () => {
```

In `test/drop-ids.test.ts`, replace:

```ts
  });
});
```

with:

```ts
  });
});

describe("sidebar navigation drop ids", () => {
  test("each navigation target has its own id and parses back", () => {
    expect(sidebarNavDropId("favorites")).toBe("sidebar-nav-favorites");
    expect(parseSidebarNavDropId(sidebarNavDropId("favorites"))).toBe("favorites");
    expect(parseSidebarNavDropId(sidebarNavDropId("archive"))).toBe("archive");
    expect(parseSidebarNavDropId(sidebarNavDropId("trash"))).toBe("trash");
  });

  test("only the three targets are navigation drop ids", () => {
    expect(isSidebarNavDropId("sidebar-nav-trash")).toBe(true);
    expect(isSidebarNavDropId("sidebar-nav-tabs")).toBe(false);
    expect(parseSidebarNavDropId("sidebar-nav-tabs")).toBeNull();
    expect(isSidebarNavDropId("sidebar-collection-col-1")).toBe(false);
    expect(isCollectionDropId("sidebar-nav-trash")).toBe(false);
  });
});

describe("other drop ids", () => {
  test("a content id is told apart from a sidebar collection id", () => {
    expect(isContentCollectionDropId(contentCollectionDropId("col-1", "row-0"))).toBe(true);
    expect(isContentCollectionDropId("sidebar-collection-col-1")).toBe(false);
  });

  test("the saved-groups area has a fixed id that is not a saved group", () => {
    expect(SIDEBAR_GROUPS_DROP_ID).toBe("sidebar-groups");
    expect(isSavedGroupDropId(SIDEBAR_GROUPS_DROP_ID)).toBe(false);
  });

  test("a browser tab group id parses to its number", () => {
    expect(parseChromeGroupDropId("group-drop-42")).toBe(42);
    expect(parseChromeGroupDropId("group-drop-x")).toBeNull();
    expect(parseChromeGroupDropId("saved-group-42")).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/drop-ids.test.ts`
Expected: FAIL. The test file does not load: `lib/drop-ids.ts` does not export the new functions yet.

- [ ] **Step 3: Write the implementation**

In `lib/drop-ids.ts`, replace:

```ts
  return dropId.slice(SAVED_GROUP_PREFIX.length);
}
```

with:

```ts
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

/** The browser tab group behind a `/tabs` group card's drop id, or null. */
export function parseChromeGroupDropId(dropId: string): number | null {
  if (!dropId.startsWith(CHROME_GROUP_PREFIX)) {
    return null;
  }
  const groupId = Number.parseInt(dropId.slice(CHROME_GROUP_PREFIX.length), 10);
  return Number.isNaN(groupId) ? null : groupId;
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test test/drop-ids.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 5: Commit**

```bash
git add lib/drop-ids.ts test/drop-ids.test.ts
git commit -m "feat(dnd): add drop ids for the sidebar targets and the /tabs groups"
```

---

### Task 2: Drag data types

The three kinds of drag data move out of the provider into their own module, so the drop policy can use them without importing a component. `isDragData` replaces the provider's `as DragData` casts.

**Files:**
- Create: `lib/drag-data.ts`
- Modify: `components/dashboard/tabs-dnd-provider.tsx`, `components/dashboard/tabs-rail.tsx`, `components/dashboard/tabs-panel/draggable-tab.tsx`, `components/dashboard/tabs-panel/group-card.tsx`, `components/dashboard/content/draggable-bookmark-card.tsx`
- Test: `test/drag-data.test.ts`, `test/shelves-view.test.tsx`

**Interfaces:**
- Produces: `TabDragData`, `TabGroupDragData`, `BookmarkDragData` (unchanged fields for now), `DragData`, and `isDragData(value: unknown): value is DragData` in `lib/drag-data.ts`. The provider no longer exports the types.

- [ ] **Step 1: Write the failing tests**

Create `test/drag-data.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { isDragData } from "@/lib/drag-data";

describe("isDragData", () => {
  test("accepts the three drags of the dashboard", () => {
    expect(isDragData({ type: "tab", tabId: 1, fromGroupId: -1, title: "", url: "", favIconUrl: "" })).toBe(true);
    expect(isDragData({ type: "tab-group", groupId: 1, groupName: "", groupColor: "blue", tabs: [] })).toBe(true);
    expect(isDragData({ type: "bookmark", bookmarkId: "a", title: "", url: "", favicon: "", imageUrl: "", variant: "grid" })).toBe(true);
  });

  test("rejects anything else", () => {
    expect(isDragData(undefined)).toBe(false);
    expect(isDragData(null)).toBe(false);
    expect(isDragData("bookmark")).toBe(false);
    expect(isDragData({ type: "collection" })).toBe(false);
    expect(isDragData({})).toBe(false);
  });
});
```

In `test/shelves-view.test.tsx`, replace:

```tsx
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import type { DragData } from "@/components/dashboard/tabs-dnd-provider";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
```

with:

```tsx
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import type { DragData } from "@/lib/drag-data";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/drag-data.test.ts test/shelves-view.test.tsx`
Expected: FAIL. Bun cannot find module `@/lib/drag-data`.

- [ ] **Step 3: Move the types**

In `components/dashboard/content/draggable-bookmark-card.tsx`, replace:

```tsx
import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import type { BookmarkDragData } from "@/components/dashboard/tabs-dnd-provider";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { BookmarkViewMode } from "@/lib/view-preferences";
```

with:

```tsx
import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import type { BookmarkDragData } from "@/lib/drag-data";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { BookmarkViewMode } from "@/lib/view-preferences";
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
import type { BookmarkViewMode } from "@/lib/view-preferences";
import React, { createContext, useContext, useState } from "react";
import {
  DndContext,
```

with:

```tsx
import React, { createContext, useContext, useState } from "react";
import {
  DndContext,
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { generateId } from "@/lib/id";
import { TAB_GROUP_COLOR_KEYS, type TabGroupColor } from "@/lib/chrome/tab-groups";
import { findDuplicateBookmark } from "@/lib/bookmark-utils";
import type { BrowserTab } from "@/lib/chrome/tabs";
import { TAB_GROUP_COLORS } from "@/lib/chrome/tab-groups";
import { FaviconImage } from "@/components/ui/favicon-image";
import { AlertCircle } from "lucide-react";
```

with:

```tsx
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { generateId } from "@/lib/id";
import { TAB_GROUP_COLOR_KEYS } from "@/lib/chrome/tab-groups";
import { findDuplicateBookmark } from "@/lib/bookmark-utils";
import { TAB_GROUP_COLORS } from "@/lib/chrome/tab-groups";
import { FaviconImage } from "@/components/ui/favicon-image";
import { AlertCircle } from "lucide-react";
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
  parseSavedGroupDropId,
} from "@/lib/drop-ids";
import { useTranslation } from "@/hooks/use-translation";

export type TabDragData = {
  type: "tab";
  tabId: number;
  fromGroupId: number; // -1 if ungrouped
  title: string;
  url: string;
  favIconUrl: string;
};

export type TabGroupDragData = {
  type: "tab-group";
  groupId: number;
  groupName: string;
  groupColor: TabGroupColor;
  tabs: BrowserTab[];
};

export type BookmarkDragData = {
  type: "bookmark";
  bookmarkId: string;
  title: string;
  url: string;
  favicon: string;
  imageUrl: string;
  variant: BookmarkViewMode;
};

export type DragData = TabDragData | TabGroupDragData | BookmarkDragData;

interface TabsDndContextValue {
  activeData: DragData | null;
```

with:

```tsx
  parseSavedGroupDropId,
} from "@/lib/drop-ids";
import { useTranslation } from "@/hooks/use-translation";
import { isDragData, type DragData } from "@/lib/drag-data";

interface TabsDndContextValue {
  activeData: DragData | null;
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveData((event.active.data.current as DragData) ?? null);
  };

  const handleDragOver = (event: DragOverEvent) => {
```

with:

```tsx
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current;
    setActiveData(isDragData(data) ? data : null);
  };

  const handleDragOver = (event: DragOverEvent) => {
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
    setOverCollectionId(null);
    const { active, over } = event;

    const dragData = active.data.current as DragData | undefined;
    if (!dragData) { return; }

    // Tab dropped on empty space → ungroup if it was in a group
    if (!over) {
```

with:

```tsx
    setOverCollectionId(null);
    const { active, over } = event;

    const dragData = active.data.current;
    if (!isDragData(dragData)) { return; }

    // Tab dropped on empty space → ungroup if it was in a group
    if (!over) {
```

In `components/dashboard/tabs-panel/draggable-tab.tsx`, replace:

```tsx
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BrowserTab } from "@/lib/chrome/tabs";
import type { TabDragData } from "@/components/dashboard/tabs-dnd-provider";

interface DraggableTabProps {
  tab: BrowserTab;
```

with:

```tsx
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BrowserTab } from "@/lib/chrome/tabs";
import type { TabDragData } from "@/lib/drag-data";

interface DraggableTabProps {
  tab: BrowserTab;
```

In `components/dashboard/tabs-panel/group-card.tsx`, replace:

```tsx
import { TabRow } from "@/components/dashboard/tab-row";
import { DraggableTab } from "./draggable-tab";
import { SaveCollectionDialog } from "./save-collection-dialog";
import { useTabsDndContext, type TabGroupDragData } from "@/components/dashboard/tabs-dnd-provider";
import type { BrowserTabGroup } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";
```

with:

```tsx
import { TabRow } from "@/components/dashboard/tab-row";
import { DraggableTab } from "./draggable-tab";
import { SaveCollectionDialog } from "./save-collection-dialog";
import { useTabsDndContext } from "@/components/dashboard/tabs-dnd-provider";
import type { TabGroupDragData } from "@/lib/drag-data";
import type { BrowserTabGroup } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";
```

In `components/dashboard/tabs-rail.tsx`, replace:

```tsx
} from "@/components/ui/dropdown-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import type { ExtensionMessage } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { useAdsStore } from "@/store/ads-store";
import { useSettingsStore } from "@/store/settings-store";
import { TabsAdStrip } from "./tabs-panel/tabs-ad-strip";
import type { TabDragData } from "./tabs-dnd-provider";

export interface RailTab {
  id: number;
```

with:

```tsx
} from "@/components/ui/dropdown-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import type { TabDragData } from "@/lib/drag-data";
import type { ExtensionMessage } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { useAdsStore } from "@/store/ads-store";
import { useSettingsStore } from "@/store/settings-store";
import { TabsAdStrip } from "./tabs-panel/tabs-ad-strip";

export interface RailTab {
  id: number;
```

Create `lib/drag-data.ts`:

```ts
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
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/drag-data.test.ts test/shelves-view.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS, no output after `tsc --noEmit`.

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/content/draggable-bookmark-card.tsx components/dashboard/tabs-dnd-provider.tsx components/dashboard/tabs-panel/draggable-tab.tsx components/dashboard/tabs-panel/group-card.tsx components/dashboard/tabs-rail.tsx lib/drag-data.ts test/drag-data.test.ts test/shelves-view.test.tsx
git commit -m "refactor(dnd): move the drag data types into lib/drag-data"
```

---

### Task 3: The drop policy

`decideDrop` is the whole table of spec section 6.9. It reads only its arguments, so every row is a unit test. Labels are message references (`{ key, args }`), translated by whoever shows them; counts use `_one` / `_other` keys, where `_one` leaves the count out of the substitutions.

**Files:**
- Create: `lib/message-ref.ts`, `lib/drop-policy.ts`
- Test: `test/drop-policy.test.ts`

**Interfaces:**
- Consumes: `lib/drag-data.ts` (Task 2), `lib/drop-ids.ts` (Task 1), `findDuplicateBookmark` (strict rule) from `lib/bookmark-utils.ts`, and `getActiveWorkspaceCollectionIds`, `getActiveWorkspaceCollections`, `isActiveWorkspace`, `resolveActiveWorkspaceCollectionTarget` from `lib/workspace-visibility.ts`.
- Produces:
  - `type Translate = (key: string, substitutions?: string | string[]) => string`, `interface MessageRef { key: string; args: string[] }`, `translateMessage(t, message): string`.
  - `interface DropSnapshot { bookmarks; activeWorkspaceId; workspaces; collections; savedGroups: readonly DropSavedGroup[]; tabGroupTitles: ReadonlyMap<number, string> }`.
  - `interface DropDecision { executable: boolean; label: MessageRef; action: DropAction }`.
  - `type DropAction` with the members `none`, `target-unavailable`, `move-bookmarks { ids, collectionId, collectionName }`, `favorite-bookmarks { ids }`, `archive-bookmarks { ids }`, `trash-bookmarks { ids }`, `save-tabs { tabs, collectionId, collectionName, duplicates }`, `show-duplicates { duplicates }`, `move-tab-to-group { tabId, groupId }`, `add-tabs-to-saved-group { savedGroupId, tabs }`, `save-tab-group { name, color, tabs }`, `ungroup-tab { tabId }`; `DroppedTab`, `DuplicateTabs`.
  - `decideDrop(drag: DragData, dragIds: readonly string[], dropId: string | null, snapshot: DropSnapshot): DropDecision`. `dropId` is null over empty space.
  - Label keys (added in Task 13): `dragLabel_cancel`, `dragLabel_alreadyIn`, `dragLabel_move_one|_other`, `dragLabel_favorite_one|_other`, `dragLabel_alreadyFavorite`, `dragLabel_archive_one|_other`, `dragLabel_trash_one|_other`, `dragLabel_saveTab`, `dragLabel_saveTabs_one|_other`, `dragLabel_alreadySaved`, `dragLabel_moveToGroup`, `dragLabel_moveToUnnamedGroup`, `dragLabel_addToSavedGroup`, `dragLabel_saveGroup`, `dragLabel_ungroup`.

- [ ] **Step 1: Write the failing tests**

Create `test/drop-policy.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import type { BookmarkDragData, TabDragData, TabGroupDragData } from "@/lib/drag-data";
import { SIDEBAR_GROUPS_DROP_ID, contentCollectionDropId, savedGroupDropId, sidebarNavDropId } from "@/lib/drop-ids";
import { decideDrop, type DropSnapshot } from "@/lib/drop-policy";
import { bookmarkMap, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const library = [
  makeBookmark("a", { collectionId: "reading" }),
  makeBookmark("b", { collectionId: "projects", isFavorite: true }),
  makeBookmark("c", { collectionId: "reading" }),
  makeBookmark("u", { collectionId: "" }),
  makeBookmark("dup", { collectionId: "reading", url: "https://example.com/dup" }),
  makeBookmark("far", { collectionId: "away", url: "https://example.com/far" }),
];

function snapshot(overrides: Partial<DropSnapshot> = {}): DropSnapshot {
  return {
    bookmarks: bookmarkMap(library),
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home"), makeWorkspace("other")],
    collections: [
      makeCollection("reading", "home", { name: "Reading", isDefault: true }),
      makeCollection("projects", "home", { name: "Projects", position: 1 }),
      makeCollection("shelved", "home", { name: "Shelved", position: 2, archivedAt: 1 }),
      makeCollection("away", "other", { name: "Away" }),
    ],
    savedGroups: [
      { id: "later", name: "Later", workspaceId: "home" },
      { id: "gone", name: "Gone", workspaceId: "home", deletedAt: 1 },
      { id: "elsewhere", name: "Elsewhere", workspaceId: "other" },
    ],
    tabGroupTitles: new Map([[7, "Research"], [8, ""]]),
    ...overrides,
  };
}

const bookmarkDrag: BookmarkDragData = {
  type: "bookmark",
  bookmarkId: "a",
  title: "a",
  url: "https://example.com/a",
  favicon: "",
  imageUrl: "",
  variant: "grid",
};

function tabDrag(overrides: Partial<TabDragData> = {}): TabDragData {
  return { type: "tab", tabId: 1, fromGroupId: -1, title: "New", url: "https://example.com/new", favIconUrl: "", ...overrides };
}

function tabGroupDrag(urls: readonly string[], groupName = "Sprint"): TabGroupDragData {
  return {
    type: "tab-group",
    groupId: 7,
    groupName,
    groupColor: "blue",
    tabs: urls.map((url, index) => ({
      id: index + 1,
      title: `Tab ${index + 1}`,
      url,
      favIconUrl: "",
      windowId: 1,
      active: false,
      index,
      groupId: 7,
    })),
  };
}

const shelf = (collectionId: string) => contentCollectionDropId(collectionId, "row-0");
const sidebarRow = (collectionId: string) => `sidebar-collection-${collectionId}`;
const CANCEL = { executable: false, label: { key: "dragLabel_cancel", args: [] }, action: { type: "none" } };
const UNAVAILABLE = { executable: false, label: { key: "dragLabel_cancel", args: [] }, action: { type: "target-unavailable" } };

describe("bookmarks onto a collection", () => {
  test("one bookmark moves to the shelf or the sidebar row under the pointer", () => {
    const expected = {
      executable: true,
      label: { key: "dragLabel_move_one", args: ["Projects"] },
      action: { type: "move-bookmarks", ids: ["a"], collectionId: "projects", collectionName: "Projects" },
    };
    expect(decideDrop(bookmarkDrag, ["a"], shelf("projects"), snapshot())).toEqual(expected);
    expect(decideDrop(bookmarkDrag, ["a"], sidebarRow("projects"), snapshot())).toEqual(expected);
  });

  test("a selection moves only the bookmarks that live elsewhere, and the label counts those", () => {
    expect(decideDrop(bookmarkDrag, ["a", "b", "c"], shelf("projects"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_move_other", args: ["2", "Projects"] },
      action: { type: "move-bookmarks", ids: ["a", "c"], collectionId: "projects", collectionName: "Projects" },
    });
  });

  test("bookmarks that are all in the collection already cannot be dropped there", () => {
    expect(decideDrop(bookmarkDrag, ["a", "c"], shelf("reading"), snapshot())).toEqual({
      executable: false,
      label: { key: "dragLabel_alreadyIn", args: ["Reading"] },
      action: { type: "none" },
    });
  });

  test("the All bookmarks row and the Uncategorized shelf stand for the default collection", () => {
    const expected = {
      executable: true,
      label: { key: "dragLabel_move_one", args: ["Reading"] },
      action: { type: "move-bookmarks", ids: ["b"], collectionId: "reading", collectionName: "Reading" },
    };
    expect(decideDrop(bookmarkDrag, ["b"], sidebarRow("all"), snapshot())).toEqual(expected);
    expect(decideDrop(bookmarkDrag, ["b"], shelf("all"), snapshot())).toEqual(expected);
    expect(decideDrop(bookmarkDrag, ["u"], shelf("all"), snapshot()).action).toEqual({
      type: "move-bookmarks",
      ids: ["u"],
      collectionId: "reading",
      collectionName: "Reading",
    });
  });

  test("a collection that is archived, or a retired workspace, is not available", () => {
    expect(decideDrop(bookmarkDrag, ["a"], sidebarRow("shelved"), snapshot())).toEqual(UNAVAILABLE);
    const retired = snapshot({ workspaces: [makeWorkspace("home", { deletedAt: 1 }), makeWorkspace("other")] });
    expect(decideDrop(bookmarkDrag, ["a"], shelf("projects"), retired)).toEqual(UNAVAILABLE);
  });

  test("ids that are no longer active are ignored and repeated ids count once", () => {
    expect(decideDrop(bookmarkDrag, ["a", "missing", "a"], shelf("projects"), snapshot()).action).toEqual({
      type: "move-bookmarks",
      ids: ["a"],
      collectionId: "projects",
      collectionName: "Projects",
    });
    expect(decideDrop(bookmarkDrag, ["missing"], shelf("projects"), snapshot())).toEqual(CANCEL);
  });
});

describe("bookmarks onto the sidebar navigation", () => {
  test("Favorites favorites the bookmarks that are not favorites yet", () => {
    expect(decideDrop(bookmarkDrag, ["a", "b"], sidebarNavDropId("favorites"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_favorite_one", args: [] },
      action: { type: "favorite-bookmarks", ids: ["a"] },
    });
    expect(decideDrop(bookmarkDrag, ["a", "c"], sidebarNavDropId("favorites"), snapshot()).label).toEqual({
      key: "dragLabel_favorite_other",
      args: ["2"],
    });
  });

  test("bookmarks that are all favorites already cannot be dropped on Favorites", () => {
    expect(decideDrop(bookmarkDrag, ["b"], sidebarNavDropId("favorites"), snapshot())).toEqual({
      executable: false,
      label: { key: "dragLabel_alreadyFavorite", args: [] },
      action: { type: "none" },
    });
  });

  test("Archive archives every dragged bookmark", () => {
    expect(decideDrop(bookmarkDrag, ["a"], sidebarNavDropId("archive"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_archive_one", args: [] },
      action: { type: "archive-bookmarks", ids: ["a"] },
    });
    expect(decideDrop(bookmarkDrag, ["a", "b"], sidebarNavDropId("archive"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_archive_other", args: ["2"] },
      action: { type: "archive-bookmarks", ids: ["a", "b"] },
    });
  });

  test("Trash trashes every dragged bookmark", () => {
    expect(decideDrop(bookmarkDrag, ["a"], sidebarNavDropId("trash"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_trash_one", args: [] },
      action: { type: "trash-bookmarks", ids: ["a"] },
    });
    expect(decideDrop(bookmarkDrag, ["a", "b", "c"], sidebarNavDropId("trash"), snapshot()).label).toEqual({
      key: "dragLabel_trash_other",
      args: ["3"],
    });
  });
});

describe("tabs onto a collection", () => {
  test("a tab is saved to the collection under the pointer", () => {
    expect(decideDrop(tabDrag(), [], shelf("projects"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_saveTab", args: ["Projects"] },
      action: {
        type: "save-tabs",
        tabs: [{ id: 1, title: "New", url: "https://example.com/new", favIconUrl: "" }],
        collectionId: "projects",
        collectionName: "Projects",
        duplicates: { tabIds: [], collectionIds: [], firstBookmarkId: null },
      },
    });
  });

  test("a tab that is already a bookmark under the strict rule is not saved again", () => {
    expect(decideDrop(tabDrag({ url: "https://example.com/dup/" }), [], sidebarRow("projects"), snapshot())).toEqual({
      executable: false,
      label: { key: "dragLabel_alreadySaved", args: [] },
      action: { type: "show-duplicates", duplicates: { tabIds: [1], collectionIds: ["reading"], firstBookmarkId: "dup" } },
    });
  });

  test("a bookmark in another workspace does not make a tab a duplicate", () => {
    expect(decideDrop(tabDrag({ url: "https://example.com/far" }), [], shelf("projects"), snapshot()).executable).toBe(true);
  });

  test("a tab group saves the tabs that are not bookmarks yet and counts them", () => {
    const drag = tabGroupDrag(["https://example.com/dup", "https://example.com/one", "https://example.com/two"]);
    const decision = decideDrop(drag, [], shelf("projects"), snapshot());
    expect(decision.executable).toBe(true);
    expect(decision.label).toEqual({ key: "dragLabel_saveTabs_other", args: ["2", "Projects"] });
    expect(decision.action).toEqual({
      type: "save-tabs",
      tabs: [
        { id: 2, title: "Tab 2", url: "https://example.com/one", favIconUrl: "" },
        { id: 3, title: "Tab 3", url: "https://example.com/two", favIconUrl: "" },
      ],
      collectionId: "projects",
      collectionName: "Projects",
      duplicates: { tabIds: [1], collectionIds: ["reading"], firstBookmarkId: "dup" },
    });
  });

  test("a tab group with one new tab uses the singular label, and one with none cannot be dropped", () => {
    const oneNew = tabGroupDrag(["https://example.com/dup", "https://example.com/one"]);
    expect(decideDrop(oneNew, [], shelf("projects"), snapshot()).label).toEqual({
      key: "dragLabel_saveTabs_one",
      args: ["Projects"],
    });
    const allSaved = tabGroupDrag(["https://example.com/dup"]);
    expect(decideDrop(allSaved, [], shelf("projects"), snapshot())).toEqual({
      executable: false,
      label: { key: "dragLabel_alreadySaved", args: [] },
      action: { type: "show-duplicates", duplicates: { tabIds: [1], collectionIds: ["reading"], firstBookmarkId: "dup" } },
    });
    expect(decideDrop(tabGroupDrag([]), [], shelf("projects"), snapshot())).toEqual(CANCEL);
  });

  test("a collection that is not available takes no tabs", () => {
    expect(decideDrop(tabDrag(), [], sidebarRow("shelved"), snapshot())).toEqual(UNAVAILABLE);
    expect(decideDrop(tabGroupDrag(["https://example.com/one"]), [], sidebarRow("away"), snapshot())).toEqual(UNAVAILABLE);
  });
});

describe("tabs onto groups", () => {
  test("a tab moves into the browser tab group under the pointer", () => {
    expect(decideDrop(tabDrag(), [], "group-drop-7", snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_moveToGroup", args: ["Research"] },
      action: { type: "move-tab-to-group", tabId: 1, groupId: 7 },
    });
    expect(decideDrop(tabDrag(), [], "group-drop-8", snapshot()).label).toEqual({
      key: "dragLabel_moveToUnnamedGroup",
      args: [],
    });
  });

  test("a tab or a tab group is added to a saved tab group of the active workspace", () => {
    expect(decideDrop(tabDrag(), [], savedGroupDropId("later"), snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_addToSavedGroup", args: ["Later"] },
      action: {
        type: "add-tabs-to-saved-group",
        savedGroupId: "later",
        tabs: [{ id: 1, title: "New", url: "https://example.com/new", favIconUrl: "" }],
      },
    });
    const group = decideDrop(tabGroupDrag(["https://example.com/one", "https://example.com/two"]), [], savedGroupDropId("later"), snapshot());
    expect(group.label).toEqual({ key: "dragLabel_addToSavedGroup", args: ["Later"] });
    expect(group.action.type === "add-tabs-to-saved-group" && group.action.tabs.length).toBe(2);
  });

  test("a deleted saved group, or one of another workspace, is not available", () => {
    expect(decideDrop(tabDrag(), [], savedGroupDropId("gone"), snapshot())).toEqual(UNAVAILABLE);
    expect(decideDrop(tabDrag(), [], savedGroupDropId("elsewhere"), snapshot())).toEqual(UNAVAILABLE);
  });

  test("a tab group dropped on the sidebar's saved groups becomes a new saved group", () => {
    const decision = decideDrop(tabGroupDrag(["https://example.com/one"]), [], SIDEBAR_GROUPS_DROP_ID, snapshot());
    expect(decision.executable).toBe(true);
    expect(decision.label).toEqual({ key: "dragLabel_saveGroup", args: [] });
    expect(decision.action).toEqual({
      type: "save-tab-group",
      name: "Sprint",
      color: "blue",
      tabs: [{ id: 1, title: "Tab 1", url: "https://example.com/one", favIconUrl: "" }],
    });
    const unnamed = decideDrop(tabGroupDrag(["https://example.com/one"], ""), [], SIDEBAR_GROUPS_DROP_ID, snapshot());
    expect(unnamed.action.type === "save-tab-group" && unnamed.action.name).toBe("Unnamed");
  });

  test("a grouped tab released on empty space leaves its group; an ungrouped one cancels", () => {
    expect(decideDrop(tabDrag({ fromGroupId: 7 }), [], null, snapshot())).toEqual({
      executable: true,
      label: { key: "dragLabel_ungroup", args: [] },
      action: { type: "ungroup-tab", tabId: 1 },
    });
    expect(decideDrop(tabDrag(), [], null, snapshot())).toEqual(CANCEL);
  });
});

describe("everything else cancels", () => {
  test("a bookmark on empty space, a saved group, a browser group or the saved groups area", () => {
    for (const dropId of [null, savedGroupDropId("later"), "group-drop-7", SIDEBAR_GROUPS_DROP_ID]) {
      expect(decideDrop(bookmarkDrag, ["a"], dropId, snapshot())).toEqual(CANCEL);
    }
  });

  test("a tab on the sidebar navigation or the saved groups area", () => {
    for (const dropId of [sidebarNavDropId("favorites"), sidebarNavDropId("trash"), SIDEBAR_GROUPS_DROP_ID]) {
      expect(decideDrop(tabDrag(), [], dropId, snapshot())).toEqual(CANCEL);
    }
  });

  test("a tab group on empty space, a browser group or the sidebar navigation", () => {
    const drag = tabGroupDrag(["https://example.com/one"]);
    for (const dropId of [null, "group-drop-7", sidebarNavDropId("archive")]) {
      expect(decideDrop(drag, [], dropId, snapshot())).toEqual(CANCEL);
    }
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/drop-policy.test.ts`
Expected: FAIL. Bun cannot find module `@/lib/drop-policy`.

- [ ] **Step 3: Write the policy**

Create `lib/drop-policy.ts`:

```ts
import { findDuplicateBookmark } from "@/lib/bookmark-utils";
import type { TabGroupColor } from "@/lib/chrome/tab-groups";
import type { DragData, TabDragData, TabGroupDragData } from "@/lib/drag-data";
import {
  SIDEBAR_GROUPS_DROP_ID,
  isCollectionDropId,
  isSavedGroupDropId,
  parseChromeGroupDropId,
  parseCollectionDropId,
  parseSavedGroupDropId,
  parseSidebarNavDropId,
} from "@/lib/drop-ids";
import type { MessageRef } from "@/lib/message-ref";
import type { Bookmark, Collection, Workspace } from "@/lib/types";
import {
  getActiveWorkspaceCollectionIds,
  getActiveWorkspaceCollections,
  isActiveWorkspace,
  resolveActiveWorkspaceCollectionTarget,
} from "@/lib/workspace-visibility";

/** The text that follows the pointer, as a message key and its substitutions. */
export type DropLabel = MessageRef;

export interface DroppedTab {
  id: number;
  title: string;
  url: string;
  favIconUrl: string;
}

/** Dragged tabs that are not saved because a bookmark with the same address exists (strict rule). */
export interface DuplicateTabs {
  tabIds: number[];
  /** Collections holding the existing bookmarks, for the sidebar highlight. */
  collectionIds: string[];
  firstBookmarkId: string | null;
}

export type DropAction =
  | { type: "none" }
  | { type: "target-unavailable" }
  | { type: "move-bookmarks"; ids: string[]; collectionId: string; collectionName: string }
  | { type: "favorite-bookmarks"; ids: string[] }
  | { type: "archive-bookmarks"; ids: string[] }
  | { type: "trash-bookmarks"; ids: string[] }
  | { type: "save-tabs"; tabs: DroppedTab[]; collectionId: string; collectionName: string; duplicates: DuplicateTabs }
  | { type: "show-duplicates"; duplicates: DuplicateTabs }
  | { type: "move-tab-to-group"; tabId: number; groupId: number }
  | { type: "add-tabs-to-saved-group"; savedGroupId: string; tabs: DroppedTab[] }
  | { type: "save-tab-group"; name: string; color: TabGroupColor; tabs: DroppedTab[] }
  | { type: "ungroup-tab"; tabId: number };

export interface DropDecision {
  /** Whether releasing here changes data. Only executable targets are highlighted. */
  executable: boolean;
  /** The text that follows the pointer. */
  label: DropLabel;
  /** What releasing here does; a non-executable drop can still point at something, e.g. an existing duplicate. */
  action: DropAction;
}

/** The fields of a saved tab group the policy reads. */
export interface DropSavedGroup {
  id: string;
  name: string;
  workspaceId: string;
  deletedAt?: number;
}

/** Everything the policy needs to know about the library at one moment. */
export interface DropSnapshot {
  bookmarks: ReadonlyMap<string, Bookmark>;
  activeWorkspaceId: string;
  workspaces: readonly Workspace[];
  collections: readonly Collection[];
  savedGroups: readonly DropSavedGroup[];
  /** Display titles of the browser's tab groups, by group id. */
  tabGroupTitles: ReadonlyMap<number, string>;
}

function cancel(): DropDecision {
  return { executable: false, label: { key: "dragLabel_cancel", args: [] }, action: { type: "none" } };
}

/** The target exists as a drop zone but can no longer take the drop, e.g. its workspace was retired. */
function unavailable(): DropDecision {
  return { executable: false, label: { key: "dragLabel_cancel", args: [] }, action: { type: "target-unavailable" } };
}

/** `<base>_one` with the extra substitutions, or `<base>_other` with the count first. */
function countLabel(base: string, count: number, ...extra: string[]): DropLabel {
  return count === 1
    ? { key: `${base}_one`, args: extra }
    : { key: `${base}_other`, args: [String(count), ...extra] };
}

/** The collection behind a collection drop id; the "all" sentinel means the default collection. */
function resolveCollection(dropId: string, snapshot: DropSnapshot): Collection | undefined {
  const raw = parseCollectionDropId(dropId);
  const collectionId = raw === "all"
    ? getActiveWorkspaceCollections(snapshot.activeWorkspaceId, snapshot.workspaces, snapshot.collections)
      .find((collection) => collection.isDefault)?.id ?? ""
    : raw;
  return resolveActiveWorkspaceCollectionTarget(
    collectionId,
    snapshot.activeWorkspaceId,
    snapshot.workspaces,
    snapshot.collections,
  );
}

function decideBookmarkDrop(dragIds: readonly string[], dropId: string | null, snapshot: DropSnapshot): DropDecision {
  const dragged: Bookmark[] = [];
  const seen = new Set<string>();
  for (const id of dragIds) {
    const bookmark = snapshot.bookmarks.get(id);
    if (bookmark && !seen.has(id)) {
      seen.add(id);
      dragged.push(bookmark);
    }
  }
  if (dropId === null || dragged.length === 0) {
    return cancel();
  }

  if (isCollectionDropId(dropId)) {
    const target = resolveCollection(dropId, snapshot);
    if (!target) {
      return unavailable();
    }
    const moving = dragged.filter((bookmark) => bookmark.collectionId !== target.id);
    if (moving.length === 0) {
      return { executable: false, label: { key: "dragLabel_alreadyIn", args: [target.name] }, action: { type: "none" } };
    }
    return {
      executable: true,
      label: countLabel("dragLabel_move", moving.length, target.name),
      action: {
        type: "move-bookmarks",
        ids: moving.map((bookmark) => bookmark.id),
        collectionId: target.id,
        collectionName: target.name,
      },
    };
  }

  const navTarget = parseSidebarNavDropId(dropId);
  if (navTarget === "favorites") {
    const fresh = dragged.filter((bookmark) => !bookmark.isFavorite);
    if (fresh.length === 0) {
      return { executable: false, label: { key: "dragLabel_alreadyFavorite", args: [] }, action: { type: "none" } };
    }
    return {
      executable: true,
      label: countLabel("dragLabel_favorite", fresh.length),
      action: { type: "favorite-bookmarks", ids: fresh.map((bookmark) => bookmark.id) },
    };
  }
  if (navTarget === "archive") {
    return {
      executable: true,
      label: countLabel("dragLabel_archive", dragged.length),
      action: { type: "archive-bookmarks", ids: dragged.map((bookmark) => bookmark.id) },
    };
  }
  if (navTarget === "trash") {
    return {
      executable: true,
      label: countLabel("dragLabel_trash", dragged.length),
      action: { type: "trash-bookmarks", ids: dragged.map((bookmark) => bookmark.id) },
    };
  }
  return cancel();
}

/** Splits tabs into the ones to save and the ones an active, visible bookmark already covers. */
function splitDuplicates(tabs: readonly DroppedTab[], snapshot: DropSnapshot): { unique: DroppedTab[]; duplicates: DuplicateTabs } {
  const activeCollectionIds = getActiveWorkspaceCollectionIds(
    snapshot.activeWorkspaceId,
    snapshot.workspaces,
    snapshot.collections,
  );
  const existing = [...snapshot.bookmarks.values()].filter(
    (bookmark) => bookmark.collectionId === "" || activeCollectionIds.has(bookmark.collectionId),
  );
  const unique: DroppedTab[] = [];
  const tabIds: number[] = [];
  const collectionIds = new Set<string>();
  let firstBookmarkId: string | null = null;
  for (const tab of tabs) {
    const match = findDuplicateBookmark(existing, tab.url);
    if (!match) {
      unique.push(tab);
      continue;
    }
    tabIds.push(tab.id);
    firstBookmarkId = firstBookmarkId ?? match.id;
    if (match.collectionId) {
      collectionIds.add(match.collectionId);
    }
  }
  return { unique, duplicates: { tabIds, collectionIds: [...collectionIds], firstBookmarkId } };
}

function decideTabsToCollection(
  tabs: readonly DroppedTab[],
  dropId: string,
  snapshot: DropSnapshot,
  single: boolean,
): DropDecision {
  if (tabs.length === 0) {
    return cancel();
  }
  const target = resolveCollection(dropId, snapshot);
  if (!target) {
    return unavailable();
  }
  const { unique, duplicates } = splitDuplicates(tabs, snapshot);
  if (unique.length === 0) {
    return {
      executable: false,
      label: { key: "dragLabel_alreadySaved", args: [] },
      action: { type: "show-duplicates", duplicates },
    };
  }
  return {
    executable: true,
    label: single
      ? { key: "dragLabel_saveTab", args: [target.name] }
      : countLabel("dragLabel_saveTabs", unique.length, target.name),
    action: { type: "save-tabs", tabs: unique, collectionId: target.id, collectionName: target.name, duplicates },
  };
}

function decideTabsToSavedGroup(tabs: DroppedTab[], dropId: string, snapshot: DropSnapshot): DropDecision {
  const savedGroupId = parseSavedGroupDropId(dropId);
  const workspace = snapshot.workspaces.find((candidate) => candidate.id === snapshot.activeWorkspaceId);
  const group = snapshot.savedGroups.find(
    (candidate) => candidate.id === savedGroupId
      && !candidate.deletedAt
      && candidate.workspaceId === snapshot.activeWorkspaceId,
  );
  if (!isActiveWorkspace(workspace) || !group) {
    return unavailable();
  }
  return {
    executable: true,
    label: { key: "dragLabel_addToSavedGroup", args: [group.name] },
    action: { type: "add-tabs-to-saved-group", savedGroupId: group.id, tabs },
  };
}

function decideTabDrop(drag: TabDragData, dropId: string | null, snapshot: DropSnapshot): DropDecision {
  if (dropId === null) {
    // Existing behaviour of the Tabs page: a grouped tab released on empty space leaves its group.
    return drag.fromGroupId !== -1
      ? { executable: true, label: { key: "dragLabel_ungroup", args: [] }, action: { type: "ungroup-tab", tabId: drag.tabId } }
      : cancel();
  }
  const tab: DroppedTab = { id: drag.tabId, title: drag.title, url: drag.url, favIconUrl: drag.favIconUrl };
  const chromeGroupId = parseChromeGroupDropId(dropId);
  if (chromeGroupId !== null) {
    const title = snapshot.tabGroupTitles.get(chromeGroupId) ?? "";
    return {
      executable: true,
      label: title === ""
        ? { key: "dragLabel_moveToUnnamedGroup", args: [] }
        : { key: "dragLabel_moveToGroup", args: [title] },
      action: { type: "move-tab-to-group", tabId: drag.tabId, groupId: chromeGroupId },
    };
  }
  if (isSavedGroupDropId(dropId)) {
    return decideTabsToSavedGroup([tab], dropId, snapshot);
  }
  if (isCollectionDropId(dropId)) {
    return decideTabsToCollection([tab], dropId, snapshot, true);
  }
  return cancel();
}

function decideTabGroupDrop(drag: TabGroupDragData, dropId: string | null, snapshot: DropSnapshot): DropDecision {
  if (dropId === null) {
    return cancel();
  }
  const tabs: DroppedTab[] = drag.tabs.map((tab) => ({
    id: tab.id,
    title: tab.title,
    url: tab.url,
    favIconUrl: tab.favIconUrl || "",
  }));
  if (isSavedGroupDropId(dropId)) {
    return decideTabsToSavedGroup(tabs, dropId, snapshot);
  }
  if (dropId === SIDEBAR_GROUPS_DROP_ID) {
    const workspace = snapshot.workspaces.find((candidate) => candidate.id === snapshot.activeWorkspaceId);
    if (!isActiveWorkspace(workspace)) {
      return unavailable();
    }
    return {
      executable: true,
      label: { key: "dragLabel_saveGroup", args: [] },
      action: { type: "save-tab-group", name: drag.groupName || "Unnamed", color: drag.groupColor, tabs },
    };
  }
  if (isCollectionDropId(dropId)) {
    return decideTabsToCollection(tabs, dropId, snapshot, false);
  }
  return cancel();
}

/**
 * The single rule for every drag in the dashboard: what releasing `drag` on
 * `dropId` would do, whether that changes data, and the label that says so.
 * The provider asks while the pointer moves between targets, and asks again
 * with a fresh snapshot when the pointer is released, so the label and the
 * result can never disagree.
 *
 * `dragIds` are the bookmarks a bookmark drag carries; other drags ignore it.
 * `dropId` is null over empty space.
 */
export function decideDrop(
  drag: DragData,
  dragIds: readonly string[],
  dropId: string | null,
  snapshot: DropSnapshot,
): DropDecision {
  if (drag.type === "bookmark") {
    return decideBookmarkDrop(dragIds, dropId, snapshot);
  }
  if (drag.type === "tab") {
    return decideTabDrop(drag, dropId, snapshot);
  }
  return decideTabGroupDrop(drag, dropId, snapshot);
}
```

Create `lib/message-ref.ts`:

```ts
/** The translation function `useTranslation()` returns. */
export type Translate = (key: string, substitutions?: string | string[]) => string;

/** A message key with its substitutions, produced where there is no translation function at hand. */
export interface MessageRef {
  key: string;
  args: string[];
}

/** Translates a message reference. A message without substitutions is requested without an empty list. */
export function translateMessage(t: Translate, message: MessageRef): string {
  return message.args.length > 0 ? t(message.key, message.args) : t(message.key);
}
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/drop-policy.test.ts`
Expected: PASS, 24 tests.

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/drop-policy.ts lib/message-ref.ts test/drop-policy.test.ts
git commit -m "feat(dnd): decide every drop in one pure policy"
```

---

### Task 4: Sensors and collision detection

The single `SmartPointerSensor` (250ms hold, and a 1px special case that rewrote the shared options object) becomes two dnd-kit sensors with fixed constraints. The collision detection keeps "the target under the pointer" but replaces the `rectIntersection` fallback, which could drop on a target the pointer was not over, with a narrow rule for the gaps inside one column of targets.

**Files:**
- Rewrite: `lib/drag-sensors.ts`
- Create: `lib/drag-collision.ts`
- Modify: `components/dashboard/tabs-dnd-provider.tsx`
- Test: `test/drag-sensors.test.ts`, `test/drag-collision.test.ts`, `test/bookmark-card-menu.test.tsx`, `test/bookmark-notes-popover.test.tsx`

**Interfaces:**
- Produces: `canStartDragFrom(target: EventTarget | null): boolean`; `MOUSE_DRAG_CONSTRAINT = { distance: 5 }`; `TOUCH_DRAG_CONSTRAINT = { delay: 250, tolerance: 5 }`; `class DashboardMouseSensor extends MouseSensor` and `class DashboardTouchSensor extends TouchSensor`, whose `activators[0].handler(press)` take `MousePress` / `TouchPress`; `DROP_GAP_TOLERANCE = 24`; `pointerCollision: CollisionDetection`.
- `SmartPointerSensor` no longer exists.

- [ ] **Step 1: Write the failing tests**

The two card tests that exercised the old sensor now press with `mousedown` and ask `DashboardMouseSensor`.

In `test/bookmark-card-menu.test.tsx`, replace:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement, type PointerEvent as ReactPointerEvent } from "react";
import type { PointerSensorOptions } from "@dnd-kit/core";
import { OPEN_BOOKMARK_DIALOG_EVENT, readOpenBookmarkDialogRequest, type OpenBookmarkDialogRequest } from "@/lib/bookmark-dialog-events";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
```

with:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement, type MouseEvent as ReactMouseEvent } from "react";
import { OPEN_BOOKMARK_DIALOG_EVENT, readOpenBookmarkDialogRequest, type OpenBookmarkDialogRequest } from "@/lib/bookmark-dialog-events";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
```

In `test/bookmark-card-menu.test.tsx`, replace:

```tsx
const openInNewTab = mock(async () => {});
let app: AppModules;
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let SmartPointerSensor: typeof import("@/lib/drag-sensors").SmartPointerSensor;
let view: RenderResult | null = null;

const MENU_ITEMS = [
```

with:

```tsx
const openInNewTab = mock(async () => {});
let app: AppModules;
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let DashboardMouseSensor: typeof import("@/lib/drag-sensors").DashboardMouseSensor;
let view: RenderResult | null = null;

const MENU_ITEMS = [
```

In `test/bookmark-card-menu.test.tsx`, replace:

```tsx
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>(
    "components/dashboard/bookmark-card/index.tsx",
  ));
  ({ SmartPointerSensor } = await import("@/lib/drag-sensors"));
});

afterAll(async () => {
```

with:

```tsx
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>(
    "components/dashboard/bookmark-card/index.tsx",
  ));
  ({ DashboardMouseSensor } = await import("@/lib/drag-sensors"));
});

afterAll(async () => {
```

In `test/bookmark-card-menu.test.tsx`, replace:

```tsx
  Array.from(document.querySelectorAll(`[data-slot="${slot}"]`)).map((item) => item.textContent?.trim());

/** A primary mouse press, like the ones that start a card drag. */
function pointerDown(target: EventTarget): void {
  act(() => {
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "mouse" }));
```

with:

```tsx
  Array.from(document.querySelectorAll(`[data-slot="${slot}"]`)).map((item) => item.textContent?.trim());

/** A primary mouse press, like the ones that start a card drag. */
function mouseDown(target: EventTarget): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
  });
}

/** The pointer press Radix listens for to close a menu. */
function pointerDown(target: EventTarget): void {
  act(() => {
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "mouse" }));
```

In `test/bookmark-card-menu.test.tsx`, replace:

```tsx
    });

    test("the drag sensor ignores presses inside an open card menu but not presses on the card", async () => {
      const presses: ReactPointerEvent[] = [];
      view?.rerender(createElement(
        "div",
        { onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => { presses.push(event); } },
        createElement(BookmarkCard, { bookmark: article, variant }),
      ));
      const [activator] = SmartPointerSensor.activators;
      // Card menus render in portals, but React still bubbles their presses to the card's drag wrapper.
      const activates = (target: EventTarget, options: PointerSensorOptions = {}): boolean => {
        const before = presses.length;
        pointerDown(target);
        const press = presses[before];
        if (!press) {
          throw new Error("the press did not reach the card's parent");
        }
        return activator.handler(press, options);
      };

      await act(async () => {
```

with:

```tsx
    });

    test("the drag sensor ignores presses inside an open card menu but not presses on the card", async () => {
      const presses: ReactMouseEvent[] = [];
      view?.rerender(createElement(
        "div",
        { onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => { presses.push(event); } },
        createElement(BookmarkCard, { bookmark: article, variant }),
      ));
      const [activator] = DashboardMouseSensor.activators;
      // Card menus render in portals, but React still bubbles their presses to the card's drag wrapper.
      const activates = (target: EventTarget): boolean => {
        const before = presses.length;
        mouseDown(target);
        const press = presses[before];
        if (!press) {
          throw new Error("the press did not reach the card's parent");
        }
        return activator.handler(press);
      };

      await act(async () => {
```

In `test/bookmark-notes-popover.test.tsx`, replace:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement, Fragment, type PointerEvent as ReactPointerEvent } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
```

with:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement, Fragment, type MouseEvent as ReactMouseEvent } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
```

In `test/bookmark-notes-popover.test.tsx`, replace:

```tsx
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let BookmarkDialog: typeof import("@/components/dashboard/shared/bookmark-dialog").BookmarkDialog;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let SmartPointerSensor: typeof import("@/lib/drag-sensors").SmartPointerSensor;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
```

with:

```tsx
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let BookmarkDialog: typeof import("@/components/dashboard/shared/bookmark-dialog").BookmarkDialog;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let DashboardMouseSensor: typeof import("@/lib/drag-sensors").DashboardMouseSensor;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
```

In `test/bookmark-notes-popover.test.tsx`, replace:

```tsx
  ({ BookmarkDialog } = await importFresh<typeof import("@/components/dashboard/shared/bookmark-dialog")>("components/dashboard/shared/bookmark-dialog.tsx"));
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ SmartPointerSensor } = await import("@/lib/drag-sensors"));
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
});
afterAll(async () => {
```

with:

```tsx
  ({ BookmarkDialog } = await importFresh<typeof import("@/components/dashboard/shared/bookmark-dialog")>("components/dashboard/shared/bookmark-dialog.tsx"));
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ DashboardMouseSensor } = await import("@/lib/drag-sensors"));
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
});
afterAll(async () => {
```

In `test/bookmark-notes-popover.test.tsx`, replace:

```tsx

  test("a press inside the popover never starts a card drag", async () => {
    // Card menus and popovers render in portals, but React still bubbles their presses to the card's drag wrapper.
    const presses: ReactPointerEvent[] = [];
    view?.unmount();
    view = render(app, createElement(
      "div",
      { onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => { presses.push(event); } },
      createElement(BookmarkCard, { bookmark: noted, variant: "grid" }),
    ));
    await act(async () => { click(notesButton()); });
    act(() => {
      popover().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "mouse" }));
    });
    const [press] = presses;
    if (!press) {
      throw new Error("the press did not reach the card's parent");
    }
    const [activator] = SmartPointerSensor.activators;
    expect(activator.handler(press, {})).toBe(false);
  });
});
```

with:

```tsx

  test("a press inside the popover never starts a card drag", async () => {
    // Card menus and popovers render in portals, but React still bubbles their presses to the card's drag wrapper.
    const presses: ReactMouseEvent[] = [];
    view?.unmount();
    view = render(app, createElement(
      "div",
      { onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => { presses.push(event); } },
      createElement(BookmarkCard, { bookmark: noted, variant: "grid" }),
    ));
    await act(async () => { click(notesButton()); });
    act(() => {
      popover().dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    });
    const [press] = presses;
    if (!press) {
      throw new Error("the press did not reach the card's parent");
    }
    const [activator] = DashboardMouseSensor.activators;
    expect(activator.handler(press)).toBe(false);
  });
});
```

Create `test/drag-collision.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import type { Active, ClientRect, DroppableContainer } from "@dnd-kit/core";
import { DROP_GAP_TOLERANCE, pointerCollision } from "@/lib/drag-collision";

function rect(left: number, top: number, width: number, height: number): ClientRect {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function container(id: string): DroppableContainer {
  return { id, key: id, data: { current: undefined }, disabled: false, node: { current: null }, rect: { current: null } };
}

const active: Active = { id: "card", data: { current: undefined }, rect: { current: { initial: null, translated: null } } };

/** Two rows of one shelf with a 12px gap, and a sidebar row far to the left. */
const rects = new Map<string, ClientRect>([
  ["row-0", rect(300, 100, 600, 80)],
  ["row-1", rect(300, 192, 600, 80)],
  ["sidebar", rect(0, 100, 200, 32)],
]);

function collide(x: number, y: number): string[] {
  return pointerCollision({
    active,
    collisionRect: rect(x, y, 10, 10),
    droppableRects: rects,
    droppableContainers: [...rects.keys()].map(container),
    pointerCoordinates: { x, y },
  }).map((collision) => String(collision.id));
}

describe("pointerCollision", () => {
  test("a pointer on a target drops there", () => {
    expect(collide(400, 120)).toEqual(["row-0"]);
    expect(collide(100, 110)).toEqual(["sidebar"]);
  });

  test("a pointer in the gap between two rows drops on the nearer row", () => {
    expect(collide(400, 183)).toEqual(["row-0"]);
    expect(collide(400, 189)).toEqual(["row-1"]);
  });

  test("a pointer just above or below a target still drops on it", () => {
    expect(collide(400, 100 - DROP_GAP_TOLERANCE)).toEqual(["row-0"]);
    expect(collide(400, 272 + DROP_GAP_TOLERANCE)).toEqual(["row-1"]);
  });

  test("empty space beyond the tolerance or beside a target drops nowhere", () => {
    expect(collide(400, 100 - DROP_GAP_TOLERANCE - 1)).toEqual([]);
    expect(collide(250, 120)).toEqual([]);
  });

  test("without pointer coordinates nothing collides", () => {
    expect(pointerCollision({
      active,
      collisionRect: rect(400, 120, 10, 10),
      droppableRects: rects,
      droppableContainers: [...rects.keys()].map(container),
      pointerCoordinates: null,
    })).toEqual([]);
  });
});
```

Create `test/drag-sensors.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { MousePress, TouchPress } from "@/lib/drag-sensors";
import { setupDom, teardownDom } from "./helpers/dom-environment";

let sensors: typeof import("@/lib/drag-sensors");

beforeAll(async () => {
  setupDom();
  sensors = await import("@/lib/drag-sensors");
});

afterAll(async () => {
  await teardownDom();
});

beforeEach(() => {
  document.body.innerHTML = `
    <div id="card">
      <span id="title">Title</span>
      <button id="badge" data-no-drag><span id="badge-icon">v</span></button>
      <input id="field" />
      <div id="editable" contenteditable="true"><span id="editable-text">text</span></div>
      <div id="not-editable" contenteditable="false">fixed</div>
    </div>
    <div role="menu"><div id="menu-item">Archive</div></div>
    <div role="dialog"><p id="popover-text">Notes</p></div>
  `;
});

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`No element #${id}`);
  }
  return found;
};

function mouseDown(target: EventTarget, button = 0): MousePress {
  return { nativeEvent: { target, button } };
}

function touchStart(target: EventTarget, touches: number): TouchPress {
  return { nativeEvent: { target, touches: { length: touches } } };
}

describe("canStartDragFrom", () => {
  test("allows the card itself and its plain content", () => {
    expect(sensors.canStartDragFrom(element("card"))).toBe(true);
    expect(sensors.canStartDragFrom(element("title"))).toBe(true);
    expect(sensors.canStartDragFrom(element("not-editable"))).toBe(true);
  });

  test("allows a text node inside plain content and refuses one inside a control", () => {
    const titleText = element("title").firstChild;
    const badgeText = element("badge-icon").firstChild;
    expect(sensors.canStartDragFrom(titleText)).toBe(true);
    expect(sensors.canStartDragFrom(badgeText)).toBe(false);
  });

  test("refuses controls marked data-no-drag and anything inside them", () => {
    expect(sensors.canStartDragFrom(element("badge"))).toBe(false);
    expect(sensors.canStartDragFrom(element("badge-icon"))).toBe(false);
  });

  test("refuses text fields and editable content", () => {
    expect(sensors.canStartDragFrom(element("field"))).toBe(false);
    expect(sensors.canStartDragFrom(element("editable-text"))).toBe(false);
  });

  test("refuses open menus and popovers", () => {
    expect(sensors.canStartDragFrom(element("menu-item"))).toBe(false);
    expect(sensors.canStartDragFrom(element("popover-text"))).toBe(false);
  });

  test("allows a press with no target", () => {
    expect(sensors.canStartDragFrom(null)).toBe(true);
  });
});

describe("DashboardMouseSensor", () => {
  test("listens for mouse presses", () => {
    expect(sensors.DashboardMouseSensor.activators.map((activator) => activator.eventName)).toEqual(["onMouseDown"]);
  });

  test("starts from the card with the left button only", () => {
    const [activator] = sensors.DashboardMouseSensor.activators;
    expect(activator.handler(mouseDown(element("title")))).toBe(true);
    expect(activator.handler(mouseDown(element("title"), 1))).toBe(false);
    expect(activator.handler(mouseDown(element("title"), 2))).toBe(false);
  });

  test("does not start from a control or an open menu", () => {
    const [activator] = sensors.DashboardMouseSensor.activators;
    expect(activator.handler(mouseDown(element("badge")))).toBe(false);
    expect(activator.handler(mouseDown(element("menu-item")))).toBe(false);
  });
});

describe("DashboardTouchSensor", () => {
  test("listens for touches", () => {
    expect(sensors.DashboardTouchSensor.activators.map((activator) => activator.eventName)).toEqual(["onTouchStart"]);
  });

  test("starts from the card with one finger only", () => {
    const [activator] = sensors.DashboardTouchSensor.activators;
    expect(activator.handler(touchStart(element("title"), 1))).toBe(true);
    expect(activator.handler(touchStart(element("title"), 2))).toBe(false);
    expect(activator.handler(touchStart(element("badge"), 1))).toBe(false);
  });
});

describe("activation constraints", () => {
  test("a mouse drag starts after 5px, a touch drag after a 250ms hold", () => {
    expect(sensors.MOUSE_DRAG_CONSTRAINT).toEqual({ distance: 5 });
    expect(sensors.TOUCH_DRAG_CONSTRAINT).toEqual({ delay: 250, tolerance: 5 });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/drag-sensors.test.ts test/drag-collision.test.ts test/bookmark-card-menu.test.tsx test/bookmark-notes-popover.test.tsx`
Expected: FAIL. `lib/drag-collision.ts` does not exist and `lib/drag-sensors.ts` has no `DashboardMouseSensor`.

- [ ] **Step 3: Write the sensors and the collision detection, and use them**

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  DragOverlay,
} from "@dnd-kit/core";
import type { CollisionDetection } from "@dnd-kit/core";
import { SmartPointerSensor } from "@/lib/drag-sensors";
import { useTabsStore } from "@/store/tabs-store";
import { useGroupsStore } from "@/store/groups-store";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
```

with:

```tsx
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  useSensor,
  useSensors,
  DragOverlay,
} from "@dnd-kit/core";
import { pointerCollision } from "@/lib/drag-collision";
import {
  DashboardMouseSensor,
  DashboardTouchSensor,
  MOUSE_DRAG_CONSTRAINT,
  TOUCH_DRAG_CONSTRAINT,
} from "@/lib/drag-sensors";
import { useTabsStore } from "@/store/tabs-store";
import { useGroupsStore } from "@/store/groups-store";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
  return useContext(TabsDndCtx);
}

/**
 * Drop on whatever is under the cursor.
 *
 * dnd-kit's default `rectIntersection` ranks by intersection-over-union, which
 * penalises large drop zones: a full-width Collection row loses to the much
 * smaller Collection header sitting next to it, so only headers ever won. The
 * rect pass is kept as a fallback for the moment the pointer leaves every zone
 * mid-drag.
 */
const collisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  return pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);
};

export function TabsDndProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [activeData, setActiveData] = useState<DragData | null>(null);
```

with:

```tsx
  return useContext(TabsDndCtx);
}

export function TabsDndProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [activeData, setActiveData] = useState<DragData | null>(null);
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
  const [notification, setNotification] = useState<{ text: string; type: "duplicate" } | null>(null);

  const sensors = useSensors(
    useSensor(SmartPointerSensor, { activationConstraint: { delay: 250, tolerance: 5 } })
  );

  const showNotification = (text: string, durationMs = 3000) => {
```

with:

```tsx
  const [notification, setNotification] = useState<{ text: string; type: "duplicate" } | null>(null);

  const sensors = useSensors(
    useSensor(DashboardMouseSensor, { activationConstraint: MOUSE_DRAG_CONSTRAINT }),
    useSensor(DashboardTouchSensor, { activationConstraint: TOUCH_DRAG_CONSTRAINT }),
  );

  const showNotification = (text: string, durationMs = 3000) => {
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
    <TabsDndCtx.Provider value={contextValue}>
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
```

with:

```tsx
    <TabsDndCtx.Provider value={contextValue}>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerCollision}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
```

Create `lib/drag-collision.ts`:

```ts
import { pointerWithin, type Collision, type CollisionDetection } from "@dnd-kit/core";

/** How far above or below a drop target the pointer may be and still count as on it, in px. */
export const DROP_GAP_TOLERANCE = 24;

/**
 * Drops on what is under the pointer. A shelf is several drop targets in a
 * column (its header and each of its rows) with gaps between them, so a
 * pointer in such a gap counts as on the nearest target above or below it,
 * within DROP_GAP_TOLERANCE, as long as it is between that target's left and
 * right edges. Anywhere else is empty space, where releasing cancels.
 */
export const pointerCollision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  if (within.length > 0 || !args.pointerCoordinates) {
    return within;
  }
  const { x, y } = args.pointerCoordinates;
  let nearest: Collision | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const container of args.droppableContainers) {
    const rect = args.droppableRects.get(container.id);
    if (!rect || x < rect.left || x > rect.right) {
      continue;
    }
    const distance = y < rect.top ? rect.top - y : y - rect.bottom;
    if (distance <= DROP_GAP_TOLERANCE && distance < nearestDistance) {
      nearest = { id: container.id, data: { droppableContainer: container, value: distance } };
      nearestDistance = distance;
    }
  }
  return nearest ? [nearest] : [];
};
```

Replace the contents of `lib/drag-sensors.ts` with:

```ts
import { MouseSensor, TouchSensor } from "@dnd-kit/core";

/**
 * Places a press must not start a drag from: controls marked `data-no-drag`
 * (selection badge, card actions, tags, notes), open menus and popovers, and
 * text fields. Menus and popovers render in portals, but React still bubbles
 * their presses to the draggable they belong to.
 */
const NO_DRAG_SELECTOR = [
  "[data-no-drag]",
  '[role="menu"]',
  '[role="dialog"]',
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
].join(", ");

/** Whether a press on `target` may start a drag. */
export function canStartDragFrom(target: EventTarget | null): boolean {
  if (!(target instanceof Node)) {
    return true;
  }
  const element = target instanceof Element ? target : target.parentElement;
  return element === null || element.closest(NO_DRAG_SELECTOR) === null;
}

/** The part of a React mouse event the mouse activator reads. */
export interface MousePress {
  nativeEvent: { target: EventTarget | null; button: number };
}

/** The part of a React touch event the touch activator reads. */
export interface TouchPress {
  nativeEvent: { target: EventTarget | null; touches: { length: number } };
}

/** A mouse drag starts once the pointer has moved this far, so a plain click still opens the card. */
export const MOUSE_DRAG_CONSTRAINT = { distance: 5 };

/** A touch drag starts after a hold; moving further than the tolerance first means the user is scrolling. */
export const TOUCH_DRAG_CONSTRAINT = { delay: 250, tolerance: 5 };

/**
 * dnd-kit's MouseSensor for the dashboard: left button only, and never from a
 * place `canStartDragFrom` rules out. A pen is reported as a mouse.
 */
export class DashboardMouseSensor extends MouseSensor {
  static activators = [
    {
      eventName: "onMouseDown" as const,
      handler: ({ nativeEvent: event }: MousePress): boolean => {
        if (event.button !== 0) {
          return false;
        }
        return canStartDragFrom(event.target);
      },
    },
  ];
}

/** dnd-kit's TouchSensor for the dashboard: one finger, and never from a place `canStartDragFrom` rules out. */
export class DashboardTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: ({ nativeEvent: event }: TouchPress): boolean => {
        if (event.touches.length > 1) {
          return false;
        }
        return canStartDragFrom(event.target);
      },
    },
  ];
}
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/drag-sensors.test.ts test/drag-collision.test.ts test/bookmark-card-menu.test.tsx test/bookmark-notes-popover.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/tabs-dnd-provider.tsx lib/drag-collision.ts lib/drag-sensors.ts test/bookmark-card-menu.test.tsx test/bookmark-notes-popover.test.tsx test/drag-collision.test.ts test/drag-sensors.test.ts
git commit -m "feat(dnd): start mouse drags after 5px and drop only under the pointer"
```

---

### Task 5: "Move to…" in the card menu

Moving without dragging (WCAG 2.2, 2.5.7): the card menu gets "Move to…", which opens the bookmark form with the cursor on its collection field.

**Files:**
- Modify: `lib/bookmark-dialog-events.ts`, `components/dashboard/shared/bookmark-dialog.tsx`, `components/dashboard/shared/bookmark-menu-items.tsx`, `components/dashboard/bookmark-card/use-bookmark-card.tsx`, both `messages.json`
- Test: `test/bookmark-form.test.tsx`, `test/bookmark-card-menu.test.tsx`

**Interfaces:**
- Produces: `BookmarkFormFocus = "tags" | "notes" | "collection"`; `BookmarkMenuItems` takes `onMoveTo: () => void`; the key `bookmarkCard_moveTo`.

- [ ] **Step 1: Write the failing tests**

In `test/bookmark-card-menu.test.tsx`, replace:

```tsx
  "bookmarkCard_openNewTab",
  "bookmarkCard_edit",
  "bookmarkCard_addTags",
  "bookmarkCard_archive",
  "bookmarkCard_delete",
];
```

with:

```tsx
  "bookmarkCard_openNewTab",
  "bookmarkCard_edit",
  "bookmarkCard_addTags",
  "bookmarkCard_moveTo",
  "bookmarkCard_archive",
  "bookmarkCard_delete",
];
```

In `test/bookmark-card-menu.test.tsx`, replace:

```tsx
      expect(itemTexts("dropdown-menu-item")).toEqual(MENU_ITEMS);
    });

    test("Edit and Add tags open the bookmark form", async () => {
      const requests: OpenBookmarkDialogRequest[] = [];
      const handleOpenRequest = (event: Event) => {
        requests.push(readOpenBookmarkDialogRequest(event));
```

with:

```tsx
      expect(itemTexts("dropdown-menu-item")).toEqual(MENU_ITEMS);
    });

    test("Edit, Add tags and Move to open the bookmark form", async () => {
      const requests: OpenBookmarkDialogRequest[] = [];
      const handleOpenRequest = (event: Event) => {
        requests.push(readOpenBookmarkDialogRequest(event));
```

In `test/bookmark-card-menu.test.tsx`, replace:

```tsx
          openDropdown(getBySelector('[aria-label="bookmarkCard_moreActions"]'));
        });
        click(getByText("bookmarkCard_addTags"));
      } finally {
        window.removeEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpenRequest);
      }
      expect(requests).toEqual([{ bookmarkId: "b1" }, { bookmarkId: "b1", focus: "tags" }]);
    });

    test("the drag sensor ignores presses inside an open card menu but not presses on the card", async () => {
```

with:

```tsx
          openDropdown(getBySelector('[aria-label="bookmarkCard_moreActions"]'));
        });
        click(getByText("bookmarkCard_addTags"));
        await act(async () => {
          openDropdown(getBySelector('[aria-label="bookmarkCard_moreActions"]'));
        });
        click(getByText("bookmarkCard_moveTo"));
      } finally {
        window.removeEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpenRequest);
      }
      expect(requests).toEqual([
        { bookmarkId: "b1" },
        { bookmarkId: "b1", focus: "tags" },
        { bookmarkId: "b1", focus: "collection" },
      ]);
    });

    test("the drag sensor ignores presses inside an open card menu but not presses on the card", async () => {
```

In `test/bookmark-form.test.tsx`, replace:

```tsx
    expect(dialogOpen()).toBe(false);
  });

  test("a focus request puts the cursor in the notes or the tags field", () => {
    open({ bookmarkId: "saved", focus: "notes" });
    const notes = field<HTMLTextAreaElement>("notes");
    expect(document.activeElement === notes).toBe(true);
```

with:

```tsx
    expect(dialogOpen()).toBe(false);
  });

  test("a focus request puts the cursor in the notes, the tags or the collection field", () => {
    open({ bookmarkId: "saved", focus: "notes" });
    const notes = field<HTMLTextAreaElement>("notes");
    expect(document.activeElement === notes).toBe(true);
```

In `test/bookmark-form.test.tsx`, replace:

```tsx

    open({ bookmarkId: "saved", focus: "tags" });
    expect(document.activeElement === tagField()).toBe(true);
  });

  test("shows when the bookmark was added and last updated", () => {
```

with:

```tsx

    open({ bookmarkId: "saved", focus: "tags" });
    expect(document.activeElement === tagField()).toBe(true);
    click(getByText("settings_cancel"));

    open({ bookmarkId: "saved", focus: "collection" });
    expect(document.activeElement?.id.endsWith("-collection")).toBe(true);
    expect(document.activeElement?.textContent).toContain("Reading");
  });

  test("shows when the bookmark was added and last updated", () => {
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/bookmark-card-menu.test.tsx test/bookmark-form.test.tsx`
Expected: FAIL. The menus have no "Move to…" item and the form ignores `focus: "collection"`.

- [ ] **Step 3: Add the focus request, the menu item and the message**

In `components/dashboard/bookmark-card/use-bookmark-card.tsx`, replace:

```tsx
    () => openBookmarkDialog({ bookmarkId: bookmark.id, focus: "tags" }),
    [bookmark.id],
  );
  const handleArchive = React.useCallback(() => archiveBookmark(bookmark.id), [archiveBookmark, bookmark.id]);
  const handleDelete = React.useCallback(() => trashBookmark(bookmark.id), [trashBookmark, bookmark.id]);
```

with:

```tsx
    () => openBookmarkDialog({ bookmarkId: bookmark.id, focus: "tags" }),
    [bookmark.id],
  );
  const handleMoveTo = React.useCallback(
    () => openBookmarkDialog({ bookmarkId: bookmark.id, focus: "collection" }),
    [bookmark.id],
  );
  const handleArchive = React.useCallback(() => archiveBookmark(bookmark.id), [archiveBookmark, bookmark.id]);
  const handleDelete = React.useCallback(() => trashBookmark(bookmark.id), [trashBookmark, bookmark.id]);
```

In `components/dashboard/bookmark-card/use-bookmark-card.tsx`, replace:

```tsx
      onOpenNewTab={handleNewTabOpen}
      onEdit={handleEdit}
      onAddTags={handleAddTags}
      onArchive={handleArchive}
      onDelete={handleDelete}
    />
  ), [handleSmartOpen, handleNewTabOpen, handleEdit, handleAddTags, handleArchive, handleDelete]);

  return {
    ...selection,
```

with:

```tsx
      onOpenNewTab={handleNewTabOpen}
      onEdit={handleEdit}
      onAddTags={handleAddTags}
      onMoveTo={handleMoveTo}
      onArchive={handleArchive}
      onDelete={handleDelete}
    />
  ), [handleSmartOpen, handleNewTabOpen, handleEdit, handleAddTags, handleMoveTo, handleArchive, handleDelete]);

  return {
    ...selection,
```

In `components/dashboard/shared/bookmark-dialog.tsx`, replace:

```tsx
import { isActiveWorkspace } from "@/lib/workspace-visibility";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";

interface DialogRequest {
  /** Remounts the form for every request, so it always starts from that request. */
```

with:

```tsx
import { isActiveWorkspace } from "@/lib/workspace-visibility";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";

/** The element each focus request puts the cursor in, inside the dialog. */
const FOCUS_SELECTORS: Record<BookmarkFormFocus, string> = {
  tags: '[role="combobox"]',
  notes: 'textarea[name="notes"]',
  collection: 'button[id$="-collection"]',
};

interface DialogRequest {
  /** Remounts the form for every request, so it always starts from that request. */
```

In `components/dashboard/shared/bookmark-dialog.tsx`, replace:

```tsx
    if (!request?.focus || !(event.currentTarget instanceof HTMLElement)) {
      return;
    }
    const selector = request.focus === "tags" ? '[role="combobox"]' : 'textarea[name="notes"]';
    const field = event.currentTarget.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
    if (!field) {
      return;
    }
```

with:

```tsx
    if (!request?.focus || !(event.currentTarget instanceof HTMLElement)) {
      return;
    }
    const field = event.currentTarget.querySelector<HTMLElement>(FOCUS_SELECTORS[request.focus]);
    if (!field) {
      return;
    }
```

In `components/dashboard/shared/bookmark-dialog.tsx`, replace:

```tsx
    // invokes this after activating the dialog's own focus scope.
    event.preventDefault();
    field.focus();
    if (request.focus === "notes") {
      field.setSelectionRange(field.value.length, field.value.length);
    }
  }, [request?.focus]);
```

with:

```tsx
    // invokes this after activating the dialog's own focus scope.
    event.preventDefault();
    field.focus();
    if (field instanceof HTMLTextAreaElement) {
      field.setSelectionRange(field.value.length, field.value.length);
    }
  }, [request?.focus]);
```

In `components/dashboard/shared/bookmark-menu-items.tsx`, replace:

```tsx
import { Archive, ExternalLink, Pencil, Tag as TagIcon, Trash2 } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import type { MenuPrimitives } from "./menu-primitives";
```

with:

```tsx
import { Archive, ExternalLink, FolderInput, Pencil, Tag as TagIcon, Trash2 } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import type { MenuPrimitives } from "./menu-primitives";
```

In `components/dashboard/shared/bookmark-menu-items.tsx`, replace:

```tsx
  onOpenNewTab: () => void;
  onEdit: () => void;
  onAddTags: () => void;
  onArchive: () => void;
  onDelete: () => void;
}
```

with:

```tsx
  onOpenNewTab: () => void;
  onEdit: () => void;
  onAddTags: () => void;
  /** Opens the bookmark form on its collection field: moving without dragging. */
  onMoveTo: () => void;
  onArchive: () => void;
  onDelete: () => void;
}
```

In `components/dashboard/shared/bookmark-menu-items.tsx`, replace:

```tsx
  onOpenNewTab,
  onEdit,
  onAddTags,
  onArchive,
  onDelete,
}: BookmarkMenuItemsProps) {
```

with:

```tsx
  onOpenNewTab,
  onEdit,
  onAddTags,
  onMoveTo,
  onArchive,
  onDelete,
}: BookmarkMenuItemsProps) {
```

In `components/dashboard/shared/bookmark-menu-items.tsx`, replace:

```tsx
        <TagIcon className="size-4" />
        {t("bookmarkCard_addTags")}
      </Item>
      <Separator />
      <Item onSelect={onArchive}>
        <Archive className="size-4" />
```

with:

```tsx
        <TagIcon className="size-4" />
        {t("bookmarkCard_addTags")}
      </Item>
      <Item onSelect={onMoveTo}>
        <FolderInput className="size-4" />
        {t("bookmarkCard_moveTo")}
      </Item>
      <Separator />
      <Item onSelect={onArchive}>
        <Archive className="size-4" />
```

In `lib/bookmark-dialog-events.ts`, replace:

```ts
/** The window event that opens the bookmark dialog mounted by WorkspaceRail. */
export const OPEN_BOOKMARK_DIALOG_EVENT = "tabslate-open-bookmark";

export type BookmarkFormFocus = "tags" | "notes";

export interface OpenBookmarkDialogRequest {
  /** The bookmark to edit; omitted to add one. */
```

with:

```ts
/** The window event that opens the bookmark dialog mounted by WorkspaceRail. */
export const OPEN_BOOKMARK_DIALOG_EVENT = "tabslate-open-bookmark";

export type BookmarkFormFocus = "tags" | "notes" | "collection";

export interface OpenBookmarkDialogRequest {
  /** The bookmark to edit; omitted to add one. */
```

In `lib/bookmark-dialog-events.ts`, replace:

```ts
}

function isBookmarkFormFocus(value: unknown): value is BookmarkFormFocus {
  return value === "tags" || value === "notes";
}

/** Reads a request from the event, ignoring anything malformed. */
```

with:

```ts
}

function isBookmarkFormFocus(value: unknown): value is BookmarkFormFocus {
  return value === "tags" || value === "notes" || value === "collection";
}

/** Reads a request from the event, ignoring anything malformed. */
```

In `public/_locales/en/messages.json`, replace:

```json
  },
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  }
}
```

with:

```json
  },
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "bookmarkCard_moveTo": {
    "message": "Move to…"
  }
}
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  },
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  }
}
```

with:

```json
  },
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "bookmarkCard_moveTo": {
    "message": "移动到…"
  }
}
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/bookmark-card-menu.test.tsx test/bookmark-form.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/bookmark-card/use-bookmark-card.tsx components/dashboard/shared/bookmark-dialog.tsx components/dashboard/shared/bookmark-menu-items.tsx lib/bookmark-dialog-events.ts public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/bookmark-card-menu.test.tsx test/bookmark-form.test.tsx
git commit -m "feat(cards): add Move to to the card menu"
```

---

### Task 6: Restore target and batch restores

Undoing an archive or a trash drop restores many bookmarks at once, so the store gets batch versions of the two restore actions. They follow the existing batch rules: one `set()`, one `idbBulkWrite` and one `enqueue` per call; when the bucket is not loaded they read and write IndexedDB without touching the state array; a record marked `isTrashed: 2` (a pending permanent deletion) never comes back. The Trash page's three-level target rule moves into `lib/restore-target.ts`.

**Files:**
- Create: `lib/restore-target.ts`
- Modify: `store/bookmarks-store.ts`, `components/dashboard/trash-content.tsx`
- Test: `test/restore-target.test.ts`, `test/bookmarks-batch-restore.test.ts`

**Interfaces:**
- Produces: `resolveRestoreCollectionId(originalCollectionId, activeCollections, allCollections): string`; `interface TrashRestoreEntry { id: string; collectionId?: string }`; `restoreBookmarksFromArchive(ids: readonly string[]): Promise<number>` and `restoreBookmarksFromTrash(entries: readonly TrashRestoreEntry[]): Promise<number>`, each resolving to how many bookmarks came back.

- [ ] **Step 1: Write the failing tests**

Create `test/bookmarks-batch-restore.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import type { BulkWriteOp } from "@/lib/idb";
import type { Bookmark } from "@/lib/types";
import { createModuleReplacer } from "./helpers/module-replacer";
import { setupDom, teardownDom } from "./helpers/dom-environment";
import { installBookmarksStoreHarness, type BookmarksStoreHarness } from "./helpers/bookmarks-store-harness";
import { bookmarkMap, countsByCollection, makeBookmark } from "./helpers/library-fixtures";

const NOW = 60_000;
const replacer = createModuleReplacer();
let harness: BookmarksStoreHarness;

beforeAll(async () => {
  setupDom();
  harness = await installBookmarksStoreHarness(replacer);
});
afterAll(async () => {
  replacer.restore();
  await teardownDom();
});
beforeEach(() => {
  harness.reset();
  setSystemTime(new Date(NOW));
});
afterEach(() => {
  setSystemTime();
});

function store() {
  return harness.useBookmarksStore.getState();
}

function seedActive(bookmarks: Bookmark[]): void {
  harness.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks) });
}

async function countNotifications(action: () => Promise<unknown>): Promise<number> {
  let notifications = 0;
  const unsubscribe = harness.useBookmarksStore.subscribe(() => { notifications += 1; });
  try {
    await action();
  } finally {
    unsubscribe();
  }
  return notifications;
}

function describeOps(ops: BulkWriteOp[]): string[] {
  return ops.map((op) => (op.type === "put" ? `put ${op.store} ${String(Reflect.get(op.value, "id"))}` : `delete ${op.store} ${String(op.key)}`));
}

const reading = { collectionId: "reading", updatedAt: 1 };
const trashed = { collectionId: "reading", updatedAt: 1, deletedAt: 5 };

describe("restoreBookmarksFromArchive", () => {
  test("brings archived bookmarks back in one state update, one transaction and one enqueue", async () => {
    harness.useBookmarksStore.setState({
      archivedBookmarks: [makeBookmark("a", reading), makeBookmark("b", reading), makeBookmark("c", reading)],
    });

    let restored = 0;
    const notifications = await countNotifications(async () => {
      restored = await store().restoreBookmarksFromArchive(["a", "b", "a", "missing"]);
    });

    expect(restored).toBe(2);
    expect(notifications).toBe(1);
    expect(harness.writes).toEqual([]);
    const state = store();
    expect([...state.bookmarks.values()].map((bookmark) => [bookmark.id, bookmark.updatedAt])).toEqual([["a", NOW], ["b", NOW]]);
    expect(state.countsByCollection).toEqual({ reading: 2 });
    expect(state.archivedBookmarks.map((bookmark) => bookmark.id)).toEqual(["c"]);
    expect(harness.bulkWrites.map(describeOps)).toEqual([[
      "delete archived-bookmarks a", "put bookmarks a",
      "delete archived-bookmarks b", "put bookmarks b",
    ]]);
    expect(harness.enqueued).toHaveLength(1);
    expect(harness.enqueued[0]?.bookmarks?.map((entity) => [entity.id, entity.is_archived, entity.is_trashed])).toEqual([
      ["a", false, 0],
      ["b", false, 0],
    ]);
  });

  test("an archive that is not loaded is read from IndexedDB and its state array is left alone", async () => {
    const unloaded: Bookmark[] = [];
    harness.useBookmarksStore.setState({ _archivedLoaded: false, archivedBookmarks: unloaded });
    harness.records.set("archived-bookmarks", new Map([["a", makeBookmark("a", reading)]]));

    expect(await store().restoreBookmarksFromArchive(["a", "missing"])).toBe(1);

    expect(store().archivedBookmarks).toBe(unloaded);
    expect(store().bookmarks.get("a")?.updatedAt).toBe(NOW);
    expect(harness.bulkWrites.map(describeOps)).toEqual([["delete archived-bookmarks a", "put bookmarks a"]]);
  });

  test("does nothing when none of the ids are archived or one is already active", async () => {
    seedActive([makeBookmark("a", reading)]);
    harness.useBookmarksStore.setState({ archivedBookmarks: [makeBookmark("a", reading)] });

    expect(await store().restoreBookmarksFromArchive(["a", "missing"])).toBe(0);
    expect(await store().restoreBookmarksFromArchive([])).toBe(0);

    expect(harness.bulkWrites).toEqual([]);
    expect(harness.enqueued).toEqual([]);
    expect(store().countsByCollection).toEqual({ reading: 1 });
  });
});

describe("restoreBookmarksFromTrash", () => {
  test("brings trashed bookmarks back, each into its own or the given collection, and restores usage once", async () => {
    harness.useBookmarksStore.setState({
      trashedBookmarks: [makeBookmark("a", trashed), makeBookmark("b", trashed), makeBookmark("c", trashed)],
    });
    const restores: Array<[string, number | undefined]> = [];
    const originalRestore = harness.usePlanStore.getState().restoreUsageFromTrash;
    harness.usePlanStore.setState({ restoreUsageFromTrash: (resource, by) => { restores.push([resource, by]); } });
    let notifications = 0;
    try {
      notifications = await countNotifications(() => store().restoreBookmarksFromTrash([{ id: "a" }, { id: "b", collectionId: "projects" }, { id: "missing" }]));
    } finally {
      harness.usePlanStore.setState({ restoreUsageFromTrash: originalRestore });
    }

    expect(notifications).toBe(1);
    const state = store();
    expect([...state.bookmarks.values()].map((bookmark) => [bookmark.id, bookmark.collectionId, bookmark.deletedAt, bookmark.updatedAt])).toEqual([
      ["a", "reading", undefined, NOW],
      ["b", "projects", undefined, NOW],
    ]);
    expect(state.countsByCollection).toEqual({ reading: 1, projects: 1 });
    expect(state.trashedBookmarks.map((bookmark) => bookmark.id)).toEqual(["c"]);
    expect(harness.bulkWrites.map(describeOps)).toEqual([[
      "delete trashed-bookmarks a", "put bookmarks a",
      "delete trashed-bookmarks b", "put bookmarks b",
    ]]);
    expect(harness.enqueued).toHaveLength(1);
    expect(harness.enqueued[0]?.bookmarks?.map((entity) => [entity.id, entity.collection_id, entity.is_trashed, entity.deleted_at])).toEqual([
      ["a", "reading", 0, null],
      ["b", "projects", 0, null],
    ]);
    expect(restores).toEqual([["bookmark", 2]]);
  });

  test("a trash that is not loaded is read from IndexedDB, skipping pending permanent deletions", async () => {
    const unloaded: Bookmark[] = [];
    harness.useBookmarksStore.setState({ _trashedLoaded: false, trashedBookmarks: unloaded });
    harness.records.set("trashed-bookmarks", new Map<string, object>([
      ["a", makeBookmark("a", trashed)],
      ["purged", { ...makeBookmark("purged", trashed), isTrashed: 2 }],
    ]));

    expect(await store().restoreBookmarksFromTrash([{ id: "a" }, { id: "purged" }])).toBe(1);

    expect(store().trashedBookmarks).toBe(unloaded);
    expect([...store().bookmarks.keys()]).toEqual(["a"]);
    expect(harness.bulkWrites.map(describeOps)).toEqual([["delete trashed-bookmarks a", "put bookmarks a"]]);
  });

  test("does nothing when there is nothing to restore", async () => {
    expect(await store().restoreBookmarksFromTrash([{ id: "missing" }])).toBe(0);
    expect(await store().restoreBookmarksFromTrash([])).toBe(0);
    expect(harness.bulkWrites).toEqual([]);
    expect(harness.enqueued).toEqual([]);
  });
});
```

Create `test/restore-target.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { resolveRestoreCollectionId } from "@/lib/restore-target";
import { makeCollection } from "./helpers/library-fixtures";

const reading = makeCollection("reading", "home", { name: "Reading", isDefault: true });
const projects = makeCollection("projects", "home", { name: "Projects", position: 1 });
const oldProjects = makeCollection("old-projects", "home", { name: "Projects", deletedAt: 1 });
const retired = makeCollection("retired", "home", { name: "Retired", deletedAt: 1 });
const active = [reading, projects];
const all = [reading, projects, oldProjects, retired];

describe("resolveRestoreCollectionId", () => {
  test("keeps the bookmark's own collection while it is active", () => {
    expect(resolveRestoreCollectionId("projects", active, all)).toBe("projects");
  });

  test("falls back to an active collection with the same name", () => {
    expect(resolveRestoreCollectionId("old-projects", active, all)).toBe("projects");
  });

  test("falls back to the default collection", () => {
    expect(resolveRestoreCollectionId("retired", active, all)).toBe("reading");
    expect(resolveRestoreCollectionId("unknown", active, all)).toBe("reading");
    expect(resolveRestoreCollectionId("", active, all)).toBe("reading");
  });

  test("returns the uncategorized id when there is no default collection", () => {
    expect(resolveRestoreCollectionId("retired", [projects], all)).toBe("");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/restore-target.test.ts test/bookmarks-batch-restore.test.ts`
Expected: FAIL. Bun cannot find module `@/lib/restore-target`, and the store has no batch restore actions.

- [ ] **Step 3: Write the rule and the actions, and use the rule on the Trash page**

In `components/dashboard/trash-content.tsx`, replace:

```tsx
  type PurgeTargets,
} from "@/lib/workspace-visibility";
import { compareBookmarksTrashedFirst } from "@/lib/bookmark-utils";

export interface GroupPurgeUiOutcome {
  shouldClose: boolean;
```

with:

```tsx
  type PurgeTargets,
} from "@/lib/workspace-visibility";
import { compareBookmarksTrashedFirst } from "@/lib/bookmark-utils";
import { resolveRestoreCollectionId } from "@/lib/restore-target";

export interface GroupPurgeUiOutcome {
  shouldClose: boolean;
```

In `components/dashboard/trash-content.tsx`, replace:

```tsx
      return;
    }

    // 1. collectionId still points to an active collection
    const byId = active.find(c => c.id === bookmark.collectionId);
    if (byId) {
      restoreFromTrash(bookmark.id, byId.id);
      return;
    }

    // 2. Original collection name exists under a different id (e.g. re-created)
    const srcCol = state.collections.find(c => c.id === bookmark.collectionId);
    const byName = srcCol ? active.find(c => c.name === srcCol.name) : undefined;
    if (byName) {
      restoreFromTrash(bookmark.id, byName.id);
      return;
    }

    // 3. Fall back to default collection
    const defaultCol = active.find(c => c.isDefault);
    restoreFromTrash(bookmark.id, defaultCol?.id ?? "");
    setTargetUnavailable(false);
  }
```

with:

```tsx
      return;
    }

    restoreFromTrash(bookmark.id, resolveRestoreCollectionId(bookmark.collectionId, active, state.collections));
    setTargetUnavailable(false);
  }
```

In `components/dashboard/trash-content.tsx`, replace:

```tsx
      const bm = trashedBookmarks.find(b => b.id === bmId);
      if (!bm) { continue; }

      let targetColId = defaultCol?.id ?? "";
      if (selectedColIds.has(bm.collectionId)) {
        targetColId = bm.collectionId;
      } else {
        const isAlreadyActive = active.find(c => c.id === bm.collectionId);
        if (isAlreadyActive) {
          targetColId = isAlreadyActive.id;
        } else {
          const srcCol = workspaceState.collections.find(c => c.id === bm.collectionId);
          const byName = srcCol ? active.find(c => c.name === srcCol.name) : undefined;
          if (byName) { targetColId = byName.id; }
        }
      }
      restoreFromTrash(bmId, targetColId);
    }
```

with:

```tsx
      const bm = trashedBookmarks.find(b => b.id === bmId);
      if (!bm) { continue; }

      const targetColId = selectedColIds.has(bm.collectionId)
        ? bm.collectionId
        : resolveRestoreCollectionId(bm.collectionId, active, workspaceState.collections);
      restoreFromTrash(bmId, targetColId);
    }
```

Create `lib/restore-target.ts`:

```ts
import type { Collection } from "@/lib/types";

/**
 * Where a bookmark coming back from the trash goes: its own collection when
 * that is still active, otherwise an active collection with the same name
 * (e.g. the collection was re-created), otherwise the default collection.
 * Returns "" when the workspace has no default collection.
 */
export function resolveRestoreCollectionId(
  originalCollectionId: string,
  activeCollections: readonly Collection[],
  allCollections: readonly Collection[],
): string {
  const original = activeCollections.find((collection) => collection.id === originalCollectionId);
  if (original) {
    return original.id;
  }
  const source = allCollections.find((collection) => collection.id === originalCollectionId);
  const sameName = source ? activeCollections.find((collection) => collection.name === source.name) : undefined;
  if (sameName) {
    return sameName.id;
  }
  return activeCollections.find((collection) => collection.isDefault)?.id ?? "";
}
```

In `store/bookmarks-store.ts`, replace:

```ts

interface TrashedBookmarkRecord extends Bookmark {
  isTrashed?: number;
}

let _tagReplacementRevision = 0;
```

with:

```ts

interface TrashedBookmarkRecord extends Bookmark {
  isTrashed?: number;
}

/** One bookmark to bring back from the trash, optionally into another collection than its own. */
export interface TrashRestoreEntry {
  id: string;
  collectionId?: string;
}

let _tagReplacementRevision = 0;
```

In `store/bookmarks-store.ts`, replace:

```ts
  trashBookmark: (bookmarkId: string) => void;
  trashBookmarks: (ids: readonly string[]) => void;
  restoreFromTrash: (bookmarkId: string, collectionIdOverride?: string) => void;
  permanentlyDelete: (bookmarkId: string) => void;
  permanentlyDeleteBatch: (bookmarkIds: string[]) => void;
  mergeFromServer: (resp: SyncPullResponse) => Promise<void>;
```

with:

```ts
  trashBookmark: (bookmarkId: string) => void;
  trashBookmarks: (ids: readonly string[]) => void;
  restoreFromTrash: (bookmarkId: string, collectionIdOverride?: string) => void;
  /** Restores archived bookmarks in one batch; resolves to how many came back. */
  restoreBookmarksFromArchive: (ids: readonly string[]) => Promise<number>;
  /** Restores trashed bookmarks in one batch; resolves to how many came back. */
  restoreBookmarksFromTrash: (entries: readonly TrashRestoreEntry[]) => Promise<number>;
  permanentlyDelete: (bookmarkId: string) => void;
  permanentlyDeleteBatch: (bookmarkIds: string[]) => void;
  mergeFromServer: (resp: SyncPullResponse) => Promise<void>;
```

In `store/bookmarks-store.ts`, replace:

```ts
        })();
      },

      permanentlyDelete: (bookmarkId) => {
        void (async () => {
          const state = get();
```

with:

```ts
        })();
      },

      restoreBookmarksFromArchive: async (ids) => {
        const wantedIds = [...new Set(ids)];
        if (wantedIds.length === 0) { return 0; }
        const wanted = new Set(wantedIds);
        // A loaded archive is read from state; otherwise only the wanted records are read from IndexedDB.
        const found = get()._archivedLoaded
          ? get().archivedBookmarks.filter((bookmark) => wanted.has(bookmark.id))
          : (await idbGetMany<Bookmark>("archived-bookmarks", wantedIds))
            .flatMap((bookmark) => (bookmark ? [migrateBookmarkForStore("archived-bookmarks", bookmark)] : []));

        const state = get();
        const restoredAt = Date.now();
        const restored = found
          .filter((bookmark) => !state.bookmarks.has(bookmark.id))
          .map((bookmark) => ({ ...bookmark, updatedAt: restoredAt }));
        if (restored.length === 0) { return 0; }

        const restoredIds = new Set(restored.map((bookmark) => bookmark.id));
        const nextBookmarks = new Map(state.bookmarks);
        const nextCounts = { ...state.countsByCollection };
        for (const bookmark of restored) {
          nextBookmarks.set(bookmark.id, bookmark);
          incrementCollectionCount(nextCounts, bookmark.collectionId);
        }
        set({
          bookmarks: nextBookmarks,
          countsByCollection: nextCounts,
          archivedBookmarks: state._archivedLoaded
            ? state.archivedBookmarks.filter((bookmark) => !restoredIds.has(bookmark.id))
            : state.archivedBookmarks,
        });
        assertCountsInvariant(get());
        void idbBulkWrite(restored.flatMap((bookmark) => [
          { type: "delete" as const, store: "archived-bookmarks" as const, key: bookmark.id },
          { type: "put" as const, store: "bookmarks" as const, value: bookmark },
        ]));
        syncEngine?.enqueue({ bookmarks: restored.map((bookmark) => toServerBookmark(bookmark)) });
        return restored.length;
      },

      restoreBookmarksFromTrash: async (entries) => {
        const targetById = new Map<string, string | undefined>();
        for (const entry of entries) {
          targetById.set(entry.id, entry.collectionId);
        }
        const wantedIds = [...targetById.keys()];
        if (wantedIds.length === 0) { return 0; }
        // A record marked isTrashed: 2 is a pending permanent deletion and must never come back.
        const found = get()._trashedLoaded
          ? get().trashedBookmarks.filter((bookmark) => targetById.has(bookmark.id))
          : (await idbGetMany<TrashedBookmarkRecord>("trashed-bookmarks", wantedIds))
            .flatMap((bookmark) => (bookmark && bookmark.isTrashed !== 2 ? [migrateBookmarkForStore("trashed-bookmarks", bookmark)] : []));

        const state = get();
        const restoredAt = Date.now();
        const restored = found
          .filter((bookmark) => !state.bookmarks.has(bookmark.id))
          .map((bookmark): Bookmark => ({
            ...bookmark,
            collectionId: targetById.get(bookmark.id) ?? bookmark.collectionId,
            deletedAt: undefined,
            updatedAt: restoredAt,
          }));
        if (restored.length === 0) { return 0; }

        const restoredIds = new Set(restored.map((bookmark) => bookmark.id));
        const nextBookmarks = new Map(state.bookmarks);
        const nextCounts = { ...state.countsByCollection };
        for (const bookmark of restored) {
          nextBookmarks.set(bookmark.id, bookmark);
          incrementCollectionCount(nextCounts, bookmark.collectionId);
        }
        set({
          bookmarks: nextBookmarks,
          countsByCollection: nextCounts,
          trashedBookmarks: state._trashedLoaded
            ? state.trashedBookmarks.filter((bookmark) => !restoredIds.has(bookmark.id))
            : state.trashedBookmarks,
        });
        assertCountsInvariant(get());
        void idbBulkWrite(restored.flatMap((bookmark) => [
          { type: "delete" as const, store: "trashed-bookmarks" as const, key: bookmark.id },
          { type: "put" as const, store: "bookmarks" as const, value: bookmark },
        ]));
        syncEngine?.enqueue({ bookmarks: restored.map((bookmark) => toServerBookmark(bookmark)) });
        usePlanStore.getState().restoreUsageFromTrash("bookmark", restored.length);
        return restored.length;
      },

      permanentlyDelete: (bookmarkId) => {
        void (async () => {
          const state = get();
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/restore-target.test.ts test/bookmarks-batch-restore.test.ts test/trash-content-group-purge.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/trash-content.tsx lib/restore-target.ts store/bookmarks-store.ts test/bookmarks-batch-restore.test.ts test/restore-target.test.ts
git commit -m "feat(bookmarks): restore archived and trashed bookmarks in batches"
```

---

### Task 7: The action notice

Two floating notices, the bulk bar's and the provider's inline `Alert`, become one: a store holds the current notice and its countdown, and `ActionNotice`, mounted once inside `TabsDndProvider`, shows it. The bulk bar and the provider publish to the store. Undo is wired in Task 8; this task already supports a notice's `undo`.

**Files:**
- Create: `store/action-notice-store.ts`, `components/dashboard/action-notice.tsx`, `lib/editable-target.ts`
- Delete: `components/dashboard/bulk-actions/bulk-notice.tsx`
- Modify: `components/dashboard/bulk-actions/index.tsx`, `components/dashboard/tabs-dnd-provider.tsx`, `hooks/use-selection-scope.ts`, both `messages.json`
- Test: `test/action-notice.test.tsx`, `test/bulk-action-bar.test.tsx`, `test/bulk-open-copy.test.tsx`, `test/bookmark-selection.test.tsx`

**Interfaces:**
- Produces: `type ActionNoticeTone = "success" | "error" | "info"`; `interface ActionNoticeLink { label; to }`; `interface ActionNoticeContent { message; tone; link?; undo?: () => ActionNoticeContent | Promise<ActionNoticeContent> }`; `ACTION_NOTICE_DURATIONS = { plain: 3000, undo: 8000 }` (tests shorten it); `useActionNoticeStore` with `notice`, `show(content)`, `dismiss()`, `pause()`, `resume()`, `takeUndo()`; `ActionNotice`; `isEditableTarget(target): boolean`; the key `actionNotice_undo`.
- Views that show bulk-bar notices in tests now render `ActionNotice` next to them.

- [ ] **Step 1: Write the failing tests**

Create `test/action-notice.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  installAppModules,
  pressKey,
  render,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

const PLAIN_MS = 60;
const UNDO_MS = 160;
const replacer = createModuleReplacer();
let app: AppModules;
let noticeStore: typeof import("@/store/action-notice-store");
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let view: RenderResult | null = null;
let originalDurations = { plain: 0, undo: 0 };

function GoToArchive() {
  const navigate = useNavigate();
  return createElement("button", { type: "button", "data-go": "", onClick: () => navigate("/archive") });
}

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  noticeStore = await import("@/store/action-notice-store");
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  originalDurations = { ...noticeStore.ACTION_NOTICE_DURATIONS };
  noticeStore.ACTION_NOTICE_DURATIONS.plain = PLAIN_MS;
  noticeStore.ACTION_NOTICE_DURATIONS.undo = UNDO_MS;
});

afterAll(async () => {
  view?.unmount();
  noticeStore.ACTION_NOTICE_DURATIONS.plain = originalDurations.plain;
  noticeStore.ACTION_NOTICE_DURATIONS.undo = originalDurations.undo;
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  act(() => {
    noticeStore.useActionNoticeStore.getState().dismiss();
  });
});

const state = () => noticeStore.useActionNoticeStore.getState();
const show = (content: import("@/store/action-notice-store").ActionNoticeContent) => {
  act(() => {
    state().show(content);
  });
};
const status = () => document.querySelector('[role="status"]');

function renderNotice(): void {
  view = render(
    app,
    createElement(
      MemoryRouter,
      { initialEntries: ["/"] },
      createElement(ActionNotice),
      createElement(GoToArchive),
      createElement("input", { "data-field": "" }),
    ),
  );
}

describe("action notice store", () => {
  test("a plain notice goes away after its duration", async () => {
    show({ tone: "success", message: "Saved" });
    expect(state().notice?.message).toBe("Saved");
    await wait(PLAIN_MS + 60);
    expect(state().notice).toBeNull();
  });

  test("a notice with an undo stays longer", async () => {
    show({ tone: "success", message: "Moved", undo: () => ({ tone: "success", message: "Undone" }) });
    await wait(PLAIN_MS + 40);
    expect(state().notice?.message).toBe("Moved");
    await wait(UNDO_MS);
    expect(state().notice).toBeNull();
  });

  test("a new notice replaces the old one, takes its undo away and gets its own time", async () => {
    show({ tone: "success", message: "First", undo: () => ({ tone: "success", message: "Undone" }) });
    await wait(30);
    show({ tone: "error", message: "Second" });
    expect(state().takeUndo()).toBeUndefined();
    expect(state().notice?.message).toBe("Second");
    await wait(PLAIN_MS + 60);
    expect(state().notice).toBeNull();
  });

  test("pause holds the notice and resume continues with the time that was left", async () => {
    show({ tone: "success", message: "Held" });
    await wait(20);
    act(() => {
      state().pause();
    });
    await wait(PLAIN_MS * 3);
    expect(state().notice?.message).toBe("Held");
    act(() => {
      state().resume();
    });
    await wait(PLAIN_MS + 60);
    expect(state().notice).toBeNull();
  });

  test("the undo is handed out once and removes the notice", () => {
    const undo = () => ({ tone: "success" as const, message: "Undone" });
    show({ tone: "success", message: "Moved", undo });
    expect(state().takeUndo() === undo).toBe(true);
    expect(state().notice).toBeNull();
    expect(state().takeUndo()).toBeUndefined();
  });
});

describe("ActionNotice", () => {
  test("shows the message as a status and lets clicks through when it has no action", () => {
    renderNotice();
    expect(status()).toBeNull();
    show({ tone: "success", message: "Copied" });
    const notice = getBySelector('[role="status"]');
    expect(notice.textContent).toContain("Copied");
    expect(notice.className).toContain("pointer-events-none");
    expect(notice.querySelector("[data-notice-undo]")).toBeNull();
  });

  test("an error uses the destructive style", () => {
    renderNotice();
    show({ tone: "error", message: "Failed" });
    expect(getBySelector('[role="status"]').className).toContain("text-destructive");
  });

  test("a link makes the notice clickable", () => {
    renderNotice();
    show({ tone: "success", message: "Archived", link: { label: "Open Archive", to: "/archive" } });
    expect(getBySelector('[role="status"]').className).toContain("pointer-events-auto");
    expect(getBySelector('[role="status"] a').getAttribute("href")).toBe("/archive");
  });

  test("Undo runs the undo and shows the notice it returns", async () => {
    const undo = mock(async () => ({ tone: "success" as const, message: "Undone" }));
    renderNotice();
    show({ tone: "success", message: "Moved", undo });
    await act(async () => {
      click(getBySelector("[data-notice-undo]"));
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(getBySelector('[role="status"]').textContent).toContain("Undone");
    expect(document.querySelector("[data-notice-undo]")).toBeNull();
  });

  test("Cmd or Ctrl+Z triggers the undo, but not from a text field", async () => {
    const undo = mock(() => ({ tone: "success" as const, message: "Undone" }));
    renderNotice();
    show({ tone: "success", message: "Moved", undo });

    pressKey(getBySelector("[data-field]"), "z", { metaKey: true, ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();

    await act(async () => {
      pressKey(document.body, "z", { metaKey: true, ctrlKey: true });
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(getBySelector('[role="status"]').textContent).toContain("Undone");
  });

  test("keyboard focus on the notice holds it", async () => {
    renderNotice();
    show({ tone: "success", message: "Moved", undo: () => ({ tone: "success", message: "Undone" }) });
    const button = getBySelector<HTMLButtonElement>("[data-notice-undo]");
    act(() => {
      button.focus();
    });
    await wait(UNDO_MS + 80);
    expect(status()).not.toBeNull();
    act(() => {
      button.blur();
    });
    await wait(UNDO_MS + 80);
    expect(status()).toBeNull();
  });

  test("a notice does not follow the user to another page", () => {
    renderNotice();
    show({ tone: "success", message: "Archived" });
    click(getBySelector("[data-go]"));
    expect(status()).toBeNull();
    expect(state().notice).toBeNull();
  });

  test("unmounting removes the notice", () => {
    renderNotice();
    show({ tone: "success", message: "Archived" });
    view?.unmount();
    view = null;
    expect(state().notice).toBeNull();
  });
});
```

In `test/bookmark-selection.test.tsx`, replace:

```tsx
const smartOpenUrl = mock(async () => {});
let app: AppModules;
let FavoritesContent: typeof import("@/components/dashboard/favorites-content").FavoritesContent;
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let isMacPlatform: typeof import("@/lib/platform").isMacPlatform;
```

with:

```tsx
const smartOpenUrl = mock(async () => {});
let app: AppModules;
let FavoritesContent: typeof import("@/components/dashboard/favorites-content").FavoritesContent;
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let isMacPlatform: typeof import("@/lib/platform").isMacPlatform;
```

In `test/bookmark-selection.test.tsx`, replace:

```tsx
  ({ isMacPlatform } = await import("@/lib/platform"));
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
  ({ FavoritesContent } = await importFresh<typeof import("@/components/dashboard/favorites-content")>("components/dashboard/favorites-content.tsx"));
});
afterAll(async () => {
  view?.unmount();
```

with:

```tsx
  ({ isMacPlatform } = await import("@/lib/platform"));
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
  ({ FavoritesContent } = await importFresh<typeof import("@/components/dashboard/favorites-content")>("components/dashboard/favorites-content.tsx"));
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
});
afterAll(async () => {
  view?.unmount();
```

In `test/bookmark-selection.test.tsx`, replace:

```tsx
  act(() => {
    useSelectionStore.getState().clear();
  });
  view = render(app, createElement(MemoryRouter, null, createElement(FavoritesContent)));
});

const card = (id: string) => getBySelector(`[data-bookmark-id="${id}"]`);
```

with:

```tsx
  act(() => {
    useSelectionStore.getState().clear();
  });
  view = render(app, createElement(MemoryRouter, null, createElement(ActionNotice), createElement(FavoritesContent)));
});

const card = (id: string) => getBySelector(`[data-bookmark-id="${id}"]`);
```

In `test/bulk-action-bar.test.tsx`, replace:

```tsx
let app: AppModules;
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
let retireMoveTargets = false;
```

with:

```tsx
let app: AppModules;
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
let retireMoveTargets = false;
```

In `test/bulk-action-bar.test.tsx`, replace:

```tsx
  });
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ BulkActionBar } = await importFresh<typeof import("@/components/dashboard/bulk-actions")>("components/dashboard/bulk-actions/index.tsx"));
});
afterAll(async () => {
```

with:

```tsx
  });
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  ({ BulkActionBar } = await importFresh<typeof import("@/components/dashboard/bulk-actions")>("components/dashboard/bulk-actions/index.tsx"));
});
afterAll(async () => {
```

In `test/bulk-action-bar.test.tsx`, replace:

```tsx

function renderBar(viewOrder: readonly string[] = ["a", "b", "c"], onScreenOrder: readonly string[] = viewOrder): void {
  view?.unmount();
  view = render(app, createElement(MemoryRouter, null, createElement(SelectionOrdersProvider, {
    viewOrder,
    onScreenOrder,
    children: createElement(BulkActionBar),
```

with:

```tsx

function renderBar(viewOrder: readonly string[] = ["a", "b", "c"], onScreenOrder: readonly string[] = viewOrder): void {
  view?.unmount();
  view = render(app, createElement(MemoryRouter, null, createElement(ActionNotice), createElement(SelectionOrdersProvider, {
    viewOrder,
    onScreenOrder,
    children: createElement(BulkActionBar),
```

In `test/bulk-open-copy.test.tsx`, replace:

```tsx
let app: AppModules;
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
```

with:

```tsx
let app: AppModules;
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
```

In `test/bulk-open-copy.test.tsx`, replace:

```tsx
  ({ useTabsStore } = await import("@/store/tabs-store"));
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ BulkActionBar } = await importFresh<typeof import("@/components/dashboard/bulk-actions")>("components/dashboard/bulk-actions/index.tsx"));
});
afterAll(async () => {
```

with:

```tsx
  ({ useTabsStore } = await import("@/store/tabs-store"));
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  ({ BulkActionBar } = await importFresh<typeof import("@/components/dashboard/bulk-actions")>("components/dashboard/bulk-actions/index.tsx"));
});
afterAll(async () => {
```

In `test/bulk-open-copy.test.tsx`, replace:

```tsx
    useSelectionStore.getState().clear();
    useSelectionStore.getState().setMany(selectedIds, true);
  });
  view = render(app, createElement(MemoryRouter, null, createElement(SelectionOrdersProvider, {
    viewOrder,
    onScreenOrder: viewOrder,
    children: createElement(BulkActionBar),
```

with:

```tsx
    useSelectionStore.getState().clear();
    useSelectionStore.getState().setMany(selectedIds, true);
  });
  view = render(app, createElement(MemoryRouter, null, createElement(ActionNotice), createElement(SelectionOrdersProvider, {
    viewOrder,
    onScreenOrder: viewOrder,
    children: createElement(BulkActionBar),
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/action-notice.test.tsx test/bulk-action-bar.test.tsx test/bulk-open-copy.test.tsx test/bookmark-selection.test.tsx`
Expected: FAIL. Bun cannot find modules `@/store/action-notice-store` and `@/components/dashboard/action-notice`.

- [ ] **Step 3: Write the store and the notice, and switch the bulk bar and the provider to them**

Create `components/dashboard/action-notice.tsx`:

```tsx
import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useTranslation } from "@/hooks/use-translation";
import { isEditableTarget } from "@/lib/editable-target";
import { isMacPlatform } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useActionNoticeStore } from "@/store/action-notice-store";

/**
 * The dashboard's one floating notice (the top-centre Alert from CLAUDE.md),
 * mounted once by TabsDndProvider. A notice belongs to the page that raised
 * it: it goes away when the route changes. While it offers an undo, Cmd+Z on
 * macOS and Ctrl+Z elsewhere trigger it, unless the key is typed in a field.
 */
export function ActionNotice() {
  const { t } = useTranslation();
  const notice = useActionNoticeStore((s) => s.notice);
  const show = useActionNoticeStore((s) => s.show);
  const dismiss = useActionNoticeStore((s) => s.dismiss);
  const pause = useActionNoticeStore((s) => s.pause);
  const resume = useActionNoticeStore((s) => s.resume);
  const takeUndo = useActionNoticeStore((s) => s.takeUndo);
  const { pathname } = useLocation();

  // Runs when the route changes and when this component unmounts.
  React.useEffect(() => () => dismiss(), [pathname, dismiss]);

  const handleUndo = React.useCallback(async () => {
    const undo = takeUndo();
    if (!undo) {
      return;
    }
    show(await undo());
  }, [takeUndo, show]);

  const hasUndo = notice?.undo !== undefined;
  React.useEffect(() => {
    if (!hasUndo) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const modifier = isMacPlatform() ? event.metaKey : event.ctrlKey;
      if (!modifier || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z") {
        return;
      }
      if (event.defaultPrevented || isEditableTarget(event.target)) {
        return;
      }
      event.preventDefault();
      void handleUndo();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasUndo, handleUndo]);

  if (!notice) {
    return null;
  }

  const Icon = notice.tone === "error" ? AlertCircle : notice.tone === "info" ? Info : CheckCircle2;
  const variant = notice.tone === "error" ? "destructive" : notice.tone === "info" ? "info" : "default";
  const interactive = notice.link !== undefined || notice.undo !== undefined;

  return (
    <Alert
      role="status"
      variant={variant}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className={cn(
        "fixed top-4 left-1/2 -translate-x-1/2 z-100 w-auto shadow-lg animate-in fade-in slide-in-from-top-2 whitespace-nowrap",
        interactive ? "pointer-events-auto" : "pointer-events-none",
      )}
    >
      <Icon />
      <AlertDescription className="flex items-center gap-2">
        <span>{notice.message}</span>
        {notice.undo && (
          <button
            type="button"
            data-notice-undo
            onClick={() => void handleUndo()}
            className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("actionNotice_undo")}
          </button>
        )}
        {notice.link && (
          <Link to={notice.link.to} className="font-medium text-foreground underline underline-offset-4">
            {notice.link.label}
          </Link>
        )}
      </AlertDescription>
    </Alert>
  );
}
```

Delete `components/dashboard/bulk-actions/bulk-notice.tsx`.

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { BulkNotice, useBulkNotice } from "./bulk-notice";
import { BulkTagsMenu } from "./tags-menu";

/** Opening more tabs than this asks first. */
```

with:

```tsx
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { useActionNoticeStore } from "@/store/action-notice-store";
import { BulkTagsMenu } from "./tags-menu";

/** Opening more tabs than this asks first. */
```

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
  const updateBookmarks = useBookmarksStore((s) => s.updateBookmarks);
  const archiveBookmarks = useBookmarksStore((s) => s.archiveBookmarks);
  const trashBookmarks = useBookmarksStore((s) => s.trashBookmarks);
  const [notice, showNotice] = useBulkNotice();
  const openUrlsAsGroup = useTabsStore((s) => s.openUrlsAsGroup);
  const [pendingOpen, setPendingOpen] = React.useState<OpenMode | null>(null);
```

with:

```tsx
  const updateBookmarks = useBookmarksStore((s) => s.updateBookmarks);
  const archiveBookmarks = useBookmarksStore((s) => s.archiveBookmarks);
  const trashBookmarks = useBookmarksStore((s) => s.trashBookmarks);
  const showNotice = useActionNoticeStore((s) => s.show);
  const openUrlsAsGroup = useTabsStore((s) => s.openUrlsAsGroup);
  const [pendingOpen, setPendingOpen] = React.useState<OpenMode | null>(null);
```

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx

  return (
    <>
      {notice && <BulkNotice notice={notice} />}
      <div className="sr-only" aria-live="polite">{countText}</div>
      {selected.length > 0 && (
        <div className="pointer-events-none sticky bottom-0 z-20 flex justify-center px-4 pb-4">
```

with:

```tsx

  return (
    <>
      <div className="sr-only" aria-live="polite">{countText}</div>
      {selected.length > 0 && (
        <div className="pointer-events-none sticky bottom-0 z-20 flex justify-center px-4 pb-4">
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
import { findDuplicateBookmark } from "@/lib/bookmark-utils";
import { TAB_GROUP_COLORS } from "@/lib/chrome/tab-groups";
import { FaviconImage } from "@/components/ui/favicon-image";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import {
  getActiveWorkspaceCollectionIds,
```

with:

```tsx
import { findDuplicateBookmark } from "@/lib/bookmark-utils";
import { TAB_GROUP_COLORS } from "@/lib/chrome/tab-groups";
import { FaviconImage } from "@/components/ui/favicon-image";
import { ActionNotice } from "@/components/dashboard/action-notice";
import { useActionNoticeStore } from "@/store/action-notice-store";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import {
  getActiveWorkspaceCollectionIds,
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
  const { t } = useTranslation();
  const [activeData, setActiveData] = useState<DragData | null>(null);
  const [overCollectionId, setOverCollectionId] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ text: string; type: "duplicate" } | null>(null);

  const sensors = useSensors(
    useSensor(DashboardMouseSensor, { activationConstraint: MOUSE_DRAG_CONSTRAINT }),
    useSensor(DashboardTouchSensor, { activationConstraint: TOUCH_DRAG_CONSTRAINT }),
  );

  const showNotification = (text: string, durationMs = 3000) => {
    setNotification({ text, type: "duplicate" });
    setTimeout(() => setNotification(null), durationMs);
  };

  const handleDragStart = (event: DragStartEvent) => {
```

with:

```tsx
  const { t } = useTranslation();
  const [activeData, setActiveData] = useState<DragData | null>(null);
  const [overCollectionId, setOverCollectionId] = useState<string | null>(null);
  const showNotice = useActionNoticeStore((s) => s.show);

  const sensors = useSensors(
    useSensor(DashboardMouseSensor, { activationConstraint: MOUSE_DRAG_CONSTRAINT }),
    useSensor(DashboardTouchSensor, { activationConstraint: TOUCH_DRAG_CONSTRAINT }),
  );

  const showNotification = (text: string) => {
    showNotice({ tone: "info", message: text });
  };

  const handleDragStart = (event: DragStartEvent) => {
```

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {notification && (
          <Alert className="fixed top-4 left-1/2 -translate-x-1/2 z-100 w-auto shadow-lg animate-in fade-in slide-in-from-top-2 pointer-events-none whitespace-nowrap border-amber-500/50 text-amber-600 bg-amber-50/90 dark:bg-amber-950/20">
            <AlertCircle />
            <AlertDescription className="text-amber-600 dark:text-amber-500">{notification.text}</AlertDescription>
          </Alert>
        )}
        {children}
        <DragOverlay dropAnimation={null}>
          {activeData && <DragPreview data={activeData} />}
```

with:

```tsx
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <ActionNotice />
        {children}
        <DragOverlay dropAnimation={null}>
          {activeData && <DragPreview data={activeData} />}
```

In `hooks/use-selection-scope.ts`, replace:

```ts
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || target.closest("input, textarea, select") !== null;
}

/**
 * Ties the selection to the view that shows it. The selection keeps only
```

with:

```ts
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { isEditableTarget } from "@/lib/editable-target";

/**
 * Ties the selection to the view that shows it. The selection keeps only
```

Create `lib/editable-target.ts`:

```ts
/** Whether an event came from a text field, so page-wide shortcuts must leave the key to the field. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || target.closest("input, textarea, select") !== null;
}
```

In `public/_locales/en/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "bookmarkCard_moveTo": {
    "message": "Move to…"
  }
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "actionNotice_undo": {
    "message": "Undo"
  },
  "bookmarkCard_moveTo": {
    "message": "Move to…"
  }
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "bookmarkCard_moveTo": {
    "message": "移动到…"
  }
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "actionNotice_undo": {
    "message": "撤销"
  },
  "bookmarkCard_moveTo": {
    "message": "移动到…"
  }
```

Create `store/action-notice-store.ts`:

```ts
import { create } from "zustand";

export type ActionNoticeTone = "success" | "error" | "info";

export interface ActionNoticeLink {
  label: string;
  to: string;
}

export interface ActionNoticeContent {
  message: string;
  tone: ActionNoticeTone;
  /** A page that shows the result, e.g. the Archive. */
  link?: ActionNoticeLink;
  /** Reverts the reported action and returns the notice that reports how the undo went. */
  undo?: () => ActionNoticeContent | Promise<ActionNoticeContent>;
}

export interface ShownActionNotice extends ActionNoticeContent {
  /** Distinguishes one showing from the next, even when the content is the same. */
  id: number;
}

/** How long a notice stays, in ms: `undo` when it offers an undo, `plain` otherwise. Tests shorten these. */
export const ACTION_NOTICE_DURATIONS = { plain: 3000, undo: 8000 };

interface ActionNoticeState {
  notice: ShownActionNotice | null;
  /** Shows a notice, replacing the current one together with its undo. */
  show: (content: ActionNoticeContent) => void;
  dismiss: () => void;
  /** Stops the countdown, e.g. while the pointer is on the notice. */
  pause: () => void;
  /** Continues the countdown with the time that was left. */
  resume: () => void;
  /** Hands out the current notice's undo, once, and removes the notice. */
  takeUndo: () => ActionNoticeContent["undo"];
}

let _noticeTimer: ReturnType<typeof setTimeout> | null = null;
let _noticeDeadline = 0;
let _noticeRemaining = 0;
let _nextNoticeId = 0;

function clearNoticeTimer(): void {
  if (_noticeTimer) {
    clearTimeout(_noticeTimer);
    _noticeTimer = null;
  }
}

/** The one floating notice of the dashboard. Never persisted. */
export const useActionNoticeStore = create<ActionNoticeState>()((set, get) => {
  const startTimer = (id: number, ms: number): void => {
    clearNoticeTimer();
    _noticeDeadline = Date.now() + ms;
    _noticeTimer = setTimeout(() => {
      _noticeTimer = null;
      if (get().notice?.id === id) {
        set({ notice: null });
      }
    }, ms);
  };

  return {
    notice: null,

    show: (content) => {
      _nextNoticeId += 1;
      const id = _nextNoticeId;
      _noticeRemaining = 0;
      set({ notice: { ...content, id } });
      startTimer(id, content.undo ? ACTION_NOTICE_DURATIONS.undo : ACTION_NOTICE_DURATIONS.plain);
    },

    dismiss: () => {
      clearNoticeTimer();
      _noticeRemaining = 0;
      if (get().notice) {
        set({ notice: null });
      }
    },

    pause: () => {
      if (!_noticeTimer) {
        return;
      }
      _noticeRemaining = Math.max(1, _noticeDeadline - Date.now());
      clearNoticeTimer();
    },

    resume: () => {
      const current = get().notice;
      if (!current || _noticeTimer || _noticeRemaining === 0) {
        return;
      }
      const remaining = _noticeRemaining;
      _noticeRemaining = 0;
      startTimer(current.id, remaining);
    },

    takeUndo: () => {
      const undo = get().notice?.undo;
      if (!undo) {
        return undefined;
      }
      clearNoticeTimer();
      _noticeRemaining = 0;
      set({ notice: null });
      return undo;
    },
  };
});
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/action-notice.test.tsx test/bulk-action-bar.test.tsx test/bulk-open-copy.test.tsx test/bookmark-selection.test.tsx test/selection-scope.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/action-notice.tsx components/dashboard/bulk-actions/bulk-notice.tsx components/dashboard/bulk-actions/index.tsx components/dashboard/tabs-dnd-provider.tsx hooks/use-selection-scope.ts lib/editable-target.ts public/_locales/en/messages.json public/_locales/zh_CN/messages.json store/action-notice-store.ts test/action-notice.test.tsx test/bookmark-selection.test.tsx test/bulk-action-bar.test.tsx test/bulk-open-copy.test.tsx
git commit -m "feat(notice): show one floating notice for the whole dashboard"
```

---

### Task 8: Undo actions

Each undo works on the state after the action, not on a snapshot: it only touches bookmarks whose result is still there, and reports how many it put back. `reportingUndo` turns an undo into the notice that reports it. The bulk bar's Move, Archive and Delete get their undo.

**Files:**
- Create: `lib/undo-actions.ts`
- Modify: `components/dashboard/bulk-actions/index.tsx`, both `messages.json`
- Test: `test/undo-actions.test.ts`, `test/bulk-action-bar.test.tsx`

**Interfaces:**
- Consumes: `restoreBookmarksFromArchive`, `restoreBookmarksFromTrash` (Task 6), `resolveRestoreCollectionId` (Task 6), `ActionNoticeContent` (Task 7), `translateMessage` (Task 3).
- Produces: `interface UndoOutcome { undone: number; skipped: number }`; `undoMove(moved: { id; fromCollectionId }[], targetCollectionId)`, `undoFavorite(ids)`, `undoArchive(ids): Promise<UndoOutcome>`, `undoTrash(trashed: { id; collectionId }[]): Promise<UndoOutcome>`, `undoSaveTabs(createdIds)`; `describeUndoOutcome(outcome): MessageRef`; `reportingUndo(t, run, link?): () => Promise<ActionNoticeContent>`; the keys `actionNotice_undone`, `actionNotice_undoNothing`, `actionNotice_undonePartial`.

- [ ] **Step 1: Write the failing tests**

In `test/bulk-action-bar.test.tsx`, replace:

```tsx
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
let retireMoveTargets = false;
```

with:

```tsx
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let noticeDurations: typeof import("@/store/action-notice-store").ACTION_NOTICE_DURATIONS;
let originalUndoDuration = 0;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
let retireMoveTargets = false;
```

In `test/bulk-action-bar.test.tsx`, replace:

```tsx
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  ({ BulkActionBar } = await importFresh<typeof import("@/components/dashboard/bulk-actions")>("components/dashboard/bulk-actions/index.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});
```

with:

```tsx
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  ({ ACTION_NOTICE_DURATIONS: noticeDurations } = await import("@/store/action-notice-store"));
  // Archive and Delete now offer an undo; keep their notices at three seconds so the timing test stays short.
  originalUndoDuration = noticeDurations.undo;
  noticeDurations.undo = 3000;
  ({ BulkActionBar } = await importFresh<typeof import("@/components/dashboard/bulk-actions")>("components/dashboard/bulk-actions/index.tsx"));
});
afterAll(async () => {
  view?.unmount();
  noticeDurations.undo = originalUndoDuration;
  replacer.restore();
  await teardownDom();
});
```

In `test/bulk-action-bar.test.tsx`, replace:

```tsx
    expect(selected()).toEqual(["a", "b"]);
  });

  test("the close button clears the selection", () => {
    select("a", "b");
    click(getBySelector('[aria-label="bulkActions_clear"]'));
```

with:

```tsx
    expect(selected()).toEqual(["a", "b"]);
  });

  test("Move to can be undone from its notice", async () => {
    select("a", "b");
    await act(async () => { click(getByText("bulkActions_moveTo")); });
    click(getByText("Projects"));
    expect(bookmark("a")?.collectionId).toBe("projects");

    await act(async () => { click(getBySelector("[data-notice-undo]")); });

    expect(bookmark("a")?.collectionId).toBe("reading");
    expect(getBySelector('[role="status"]').textContent).toContain("actionNotice_undone");
    expect(document.querySelector("[data-notice-undo]")).toBeNull();
  });

  test("Archive and Delete can be undone from their notices", async () => {
    select("a", "c");
    click(getByText("bulkActions_archive"));
    await act(async () => { click(getBySelector("[data-notice-undo]")); });
    expect([...app.useBookmarksStore.getState().bookmarks.keys()].sort()).toEqual(["a", "b", "c"]);
    expect(app.useBookmarksStore.getState().archivedBookmarks).toEqual([]);

    select("b");
    click(getByText("bulkActions_delete"));
    await act(async () => { click(getBySelector("[data-notice-undo]")); });
    expect(bookmark("b")?.collectionId).toBe("projects");
    expect(app.useBookmarksStore.getState().trashedBookmarks).toEqual([]);
  });

  test("the close button clears the selection", () => {
    select("a", "b");
    click(getBySelector('[aria-label="bulkActions_clear"]'));
```

Create `test/undo-actions.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer } from "./helpers/module-replacer";
import { installAppModules, setupDom, teardownDom, translateKey, type AppModules } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import type { Bookmark } from "@/lib/types";

const replacer = createModuleReplacer();
let app: AppModules;
let undo: typeof import("@/lib/undo-actions");

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  undo = await import("@/lib/undo-actions");
});
afterAll(async () => {
  replacer.restore();
  await teardownDom();
});

function seed(active: Bookmark[], buckets: { archived?: Bookmark[]; trashed?: Bookmark[] } = {}): void {
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(active),
    countsByCollection: countsByCollection(active),
    archivedBookmarks: buckets.archived ?? [],
    trashedBookmarks: buckets.trashed ?? [],
    _archivedLoaded: true,
    _trashedLoaded: true,
  });
}

beforeEach(() => {
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [
      makeCollection("reading", "home", { name: "Reading", isDefault: true }),
      makeCollection("projects", "home", { name: "Projects", position: 1 }),
      makeCollection("retired", "home", { name: "Retired", position: 2, deletedAt: 1 }),
    ],
  });
});

const bookmark = (id: string) => app.useBookmarksStore.getState().bookmarks.get(id);

describe("undoMove", () => {
  test("puts bookmarks back where they came from, including uncategorized", () => {
    seed([makeBookmark("a", { collectionId: "projects" }), makeBookmark("u", { collectionId: "projects" })]);
    expect(undo.undoMove([{ id: "a", fromCollectionId: "reading" }, { id: "u", fromCollectionId: "" }], "projects")).toEqual({ undone: 2, skipped: 0 });
    expect([bookmark("a")?.collectionId, bookmark("u")?.collectionId]).toEqual(["reading", ""]);
  });

  test("leaves alone a bookmark that moved again, is gone, or came from a collection that is no longer usable", () => {
    seed([
      makeBookmark("a", { collectionId: "projects" }),
      makeBookmark("b", { collectionId: "reading" }),
      makeBookmark("c", { collectionId: "projects" }),
    ]);
    const outcome = undo.undoMove(
      [
        { id: "a", fromCollectionId: "reading" },
        { id: "b", fromCollectionId: "" },
        { id: "c", fromCollectionId: "retired" },
        { id: "gone", fromCollectionId: "reading" },
      ],
      "projects",
    );
    expect(outcome).toEqual({ undone: 1, skipped: 3 });
    expect([bookmark("a")?.collectionId, bookmark("b")?.collectionId, bookmark("c")?.collectionId]).toEqual(["reading", "reading", "projects"]);
  });
});

describe("undoFavorite", () => {
  test("clears the favorite mark only where it is still set", () => {
    seed([makeBookmark("a", { isFavorite: true }), makeBookmark("b", { isFavorite: false })]);
    expect(undo.undoFavorite(["a", "b", "gone"])).toEqual({ undone: 1, skipped: 2 });
    expect(bookmark("a")?.isFavorite).toBe(false);
  });
});

describe("undoArchive and undoTrash", () => {
  test("bring back what is still in the bucket", async () => {
    seed([], {
      archived: [makeBookmark("a", { collectionId: "reading" })],
      trashed: [makeBookmark("t", { collectionId: "projects", deletedAt: 5 })],
    });
    expect(await undo.undoArchive(["a", "gone"])).toEqual({ undone: 1, skipped: 1 });
    expect(await undo.undoTrash([{ id: "t", collectionId: "projects" }, { id: "gone", collectionId: "reading" }])).toEqual({ undone: 1, skipped: 1 });
    expect([bookmark("a")?.collectionId, bookmark("t")?.collectionId, bookmark("t")?.deletedAt]).toEqual(["reading", "projects", undefined]);
  });

  test("a trashed bookmark whose collection is gone returns to the default collection, an uncategorized one stays uncategorized", async () => {
    seed([], {
      trashed: [
        makeBookmark("r", { collectionId: "retired", deletedAt: 5 }),
        makeBookmark("u", { collectionId: "", deletedAt: 5 }),
      ],
    });
    expect(await undo.undoTrash([{ id: "r", collectionId: "retired" }, { id: "u", collectionId: "" }])).toEqual({ undone: 2, skipped: 0 });
    expect([bookmark("r")?.collectionId, bookmark("u")?.collectionId]).toEqual(["reading", ""]);
  });
});

describe("undoSaveTabs", () => {
  test("moves the bookmarks the save created to the trash", () => {
    seed([makeBookmark("new1", { collectionId: "reading" }), makeBookmark("keep", { collectionId: "reading" })]);
    expect(undo.undoSaveTabs(["new1", "gone"])).toEqual({ undone: 1, skipped: 1 });
    const state = app.useBookmarksStore.getState();
    expect([...state.bookmarks.keys()]).toEqual(["keep"]);
    expect(state.trashedBookmarks.map((trashed) => trashed.id)).toEqual(["new1"]);
  });
});

describe("reporting an undo", () => {
  test("names the outcome", () => {
    expect(undo.describeUndoOutcome({ undone: 2, skipped: 0 })).toEqual({ key: "actionNotice_undone", args: [] });
    expect(undo.describeUndoOutcome({ undone: 0, skipped: 2 })).toEqual({ key: "actionNotice_undoNothing", args: [] });
    expect(undo.describeUndoOutcome({ undone: 2, skipped: 1 })).toEqual({ key: "actionNotice_undonePartial", args: ["2", "1"] });
  });

  test("a reporting undo answers with a notice, and keeps the link only when something was undone", async () => {
    const link = { label: "Open Trash", to: "/trash" };
    expect(await undo.reportingUndo(translateKey, () => ({ undone: 1, skipped: 0 }), link)()).toEqual({
      tone: "success",
      message: "actionNotice_undone",
      link,
    });
    expect(await undo.reportingUndo(translateKey, async () => ({ undone: 0, skipped: 1 }), link)()).toEqual({
      tone: "info",
      message: "actionNotice_undoNothing",
      link: undefined,
    });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/undo-actions.test.ts test/bulk-action-bar.test.tsx`
Expected: FAIL. Bun cannot find module `@/lib/undo-actions`, and the bulk bar's notices offer no undo.

- [ ] **Step 3: Write the undo actions and offer them from the bulk bar**

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";
import { useTranslation } from "@/hooks/use-translation";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { resolveActiveWorkspaceCollectionTarget } from "@/lib/workspace-visibility";
import { useBookmarksStore } from "@/store/bookmarks-store";
```

with:

```tsx
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";
import { useTranslation } from "@/hooks/use-translation";
import type { Bookmark } from "@/lib/types";
import { reportingUndo, undoArchive, undoMove, undoTrash } from "@/lib/undo-actions";
import { cn } from "@/lib/utils";
import { resolveActiveWorkspaceCollectionTarget } from "@/lib/workspace-visibility";
import { useBookmarksStore } from "@/store/bookmarks-store";
```

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
      return;
    }
    const moving = selected.filter((bookmark) => bookmark.collectionId !== target.id);
    updateBookmarks(moving.map((bookmark) => ({ id: bookmark.id, patch: { collectionId: target.id } })));
    clearSelection();
    showNotice({
```

with:

```tsx
      return;
    }
    const moving = selected.filter((bookmark) => bookmark.collectionId !== target.id);
    const moved = moving.map((bookmark) => ({ id: bookmark.id, fromCollectionId: bookmark.collectionId }));
    updateBookmarks(moving.map((bookmark) => ({ id: bookmark.id, patch: { collectionId: target.id } })));
    clearSelection();
    showNotice({
```

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
      message: moving.length === 1
        ? t("bulkActions_movedOne", [target.name])
        : t("bulkActions_movedOther", [String(moving.length), target.name]),
    });
  };
```

with:

```tsx
      message: moving.length === 1
        ? t("bulkActions_movedOne", [target.name])
        : t("bulkActions_movedOther", [String(moving.length), target.name]),
      undo: moved.length > 0 ? reportingUndo(t, () => undoMove(moved, target.id)) : undefined,
    });
  };
```

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
  };

  const handleArchive = () => {
    archiveBookmarks(selected.map((bookmark) => bookmark.id));
    clearSelection();
    showNotice({
      tone: "success",
      message: selected.length === 1 ? t("bulkActions_archivedOne") : t("bulkActions_archivedOther", [String(selected.length)]),
      link: { label: t("bulkActions_viewArchive"), to: "/archive" },
    });
  };

  const handleDelete = () => {
    trashBookmarks(selected.map((bookmark) => bookmark.id));
    clearSelection();
    showNotice({
      tone: "success",
      message: selected.length === 1 ? t("bulkActions_trashedOne") : t("bulkActions_trashedOther", [String(selected.length)]),
      link: { label: t("bulkActions_viewTrash"), to: "/trash" },
    });
  };
```

with:

```tsx
  };

  const handleArchive = () => {
    const ids = selected.map((bookmark) => bookmark.id);
    archiveBookmarks(ids);
    clearSelection();
    showNotice({
      tone: "success",
      message: ids.length === 1 ? t("bulkActions_archivedOne") : t("bulkActions_archivedOther", [String(ids.length)]),
      link: { label: t("bulkActions_viewArchive"), to: "/archive" },
      undo: reportingUndo(t, () => undoArchive(ids)),
    });
  };

  const handleDelete = () => {
    const origins = selected.map((bookmark) => ({ id: bookmark.id, collectionId: bookmark.collectionId }));
    trashBookmarks(origins.map((origin) => origin.id));
    clearSelection();
    showNotice({
      tone: "success",
      message: origins.length === 1 ? t("bulkActions_trashedOne") : t("bulkActions_trashedOther", [String(origins.length)]),
      link: { label: t("bulkActions_viewTrash"), to: "/trash" },
      undo: reportingUndo(t, () => undoTrash(origins)),
    });
  };
```

Create `lib/undo-actions.ts`:

```ts
import { translateMessage, type MessageRef, type Translate } from "@/lib/message-ref";
import { resolveRestoreCollectionId } from "@/lib/restore-target";
import { getActiveWorkspaceCollections, resolveActiveWorkspaceCollectionTarget } from "@/lib/workspace-visibility";
import type { ActionNoticeContent, ActionNoticeLink } from "@/store/action-notice-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";

/** How an undo went: bookmarks put back, and bookmarks left alone because they changed since. */
export interface UndoOutcome {
  undone: number;
  skipped: number;
}

export interface MovedBookmark {
  id: string;
  fromCollectionId: string;
}

export interface TrashedBookmarkOrigin {
  id: string;
  collectionId: string;
}

/**
 * Moves bookmarks back to the collection each came from. A bookmark is put
 * back only while it is still in `targetCollectionId` and its old collection
 * is still usable; "" (uncategorized) always is.
 */
export function undoMove(moved: readonly MovedBookmark[], targetCollectionId: string): UndoOutcome {
  const workspace = useWorkspaceStore.getState();
  const store = useBookmarksStore.getState();
  const patches = moved
    .filter((entry) => store.bookmarks.get(entry.id)?.collectionId === targetCollectionId)
    .filter((entry) => entry.fromCollectionId === "" || resolveActiveWorkspaceCollectionTarget(
      entry.fromCollectionId,
      workspace.activeWorkspaceId,
      workspace.workspaces,
      workspace.collections,
    ) !== undefined)
    .map((entry) => ({ id: entry.id, patch: { collectionId: entry.fromCollectionId } }));
  store.updateBookmarks(patches);
  return { undone: patches.length, skipped: moved.length - patches.length };
}

/** Removes the favorite mark from the bookmarks an action favorited, as long as they still carry it. */
export function undoFavorite(ids: readonly string[]): UndoOutcome {
  const store = useBookmarksStore.getState();
  const patches = ids
    .filter((id) => store.bookmarks.get(id)?.isFavorite === true)
    .map((id) => ({ id, patch: { isFavorite: false } }));
  store.updateBookmarks(patches);
  return { undone: patches.length, skipped: ids.length - patches.length };
}

/** Brings back the bookmarks that are still in the archive. */
export async function undoArchive(ids: readonly string[]): Promise<UndoOutcome> {
  const undone = await useBookmarksStore.getState().restoreBookmarksFromArchive(ids);
  return { undone, skipped: ids.length - undone };
}

/**
 * Brings back the bookmarks that are still in the trash. Each returns to its
 * own collection, or, when that is gone, to where the Trash page would put it.
 */
export async function undoTrash(trashed: readonly TrashedBookmarkOrigin[]): Promise<UndoOutcome> {
  const workspace = useWorkspaceStore.getState();
  const active = getActiveWorkspaceCollections(workspace.activeWorkspaceId, workspace.workspaces, workspace.collections);
  const entries = trashed.map((entry) => ({
    id: entry.id,
    collectionId: entry.collectionId === ""
      ? ""
      : resolveRestoreCollectionId(entry.collectionId, active, workspace.collections),
  }));
  const undone = await useBookmarksStore.getState().restoreBookmarksFromTrash(entries);
  return { undone, skipped: trashed.length - undone };
}

/** Undoes saving tabs: the bookmarks the save created, if still active, go to the trash. */
export function undoSaveTabs(createdIds: readonly string[]): UndoOutcome {
  const store = useBookmarksStore.getState();
  const remaining = createdIds.filter((id) => store.bookmarks.has(id));
  store.trashBookmarks(remaining);
  return { undone: remaining.length, skipped: createdIds.length - remaining.length };
}

/** The message that reports an undo. */
export function describeUndoOutcome(outcome: UndoOutcome): MessageRef {
  if (outcome.skipped === 0) {
    return { key: "actionNotice_undone", args: [] };
  }
  if (outcome.undone === 0) {
    return { key: "actionNotice_undoNothing", args: [] };
  }
  return { key: "actionNotice_undonePartial", args: [String(outcome.undone), String(outcome.skipped)] };
}

/** Wraps an undo so that it answers with the notice that reports its result. */
export function reportingUndo(
  t: Translate,
  run: () => UndoOutcome | Promise<UndoOutcome>,
  link?: ActionNoticeLink,
): () => Promise<ActionNoticeContent> {
  return async () => {
    const outcome = await run();
    return {
      tone: outcome.undone > 0 ? "success" : "info",
      message: translateMessage(t, describeUndoOutcome(outcome)),
      link: outcome.undone > 0 ? link : undefined,
    };
  };
}
```

In `public/_locales/en/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "actionNotice_undo": {
    "message": "Undo"
  },
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "actionNotice_undone": {
    "message": "Undone"
  },
  "actionNotice_undoNothing": {
    "message": "Nothing was undone: those bookmarks have changed since"
  },
  "actionNotice_undonePartial": {
    "message": "Undid $1; $2 had changed since and were left as they are",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "actionNotice_undo": {
    "message": "Undo"
  },
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "actionNotice_undo": {
    "message": "撤销"
  },
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "actionNotice_undone": {
    "message": "已撤销"
  },
  "actionNotice_undoNothing": {
    "message": "未撤销：这些书签之后已有改动"
  },
  "actionNotice_undonePartial": {
    "message": "已撤销 $1 个，另有 $2 个之后已有改动，保持不变",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "actionNotice_undo": {
    "message": "撤销"
  },
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/undo-actions.test.ts test/bulk-action-bar.test.tsx test/bulk-open-copy.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/bulk-actions/index.tsx lib/undo-actions.ts public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/bulk-action-bar.test.tsx test/undo-actions.test.ts
git commit -m "feat(bulk): undo Move, Archive and Delete from their notices"
```

---

### Task 9: Drag feedback store

The transient state of a drag lives outside React components, so cards can subscribe to one boolean each and nothing re-renders while the pointer moves. The landing highlight uses the module-level timer pattern from `CLAUDE.md`.

**Files:**
- Create: `store/drag-feedback-store.ts`
- Modify: `hooks/use-selection-scope.ts`, `components/dashboard/bulk-actions/index.tsx`
- Test: `test/drag-feedback.test.tsx`, `test/bulk-action-bar.test.tsx`

**Interfaces:**
- Produces: `LANDED_HIGHLIGHT_MS = 700`; `useDragFeedbackStore` with `dragging: boolean`, `draggedIds: ReadonlySet<string>`, `sourceId: string | null` (the card the drag started on), `landedIds: ReadonlySet<string>`, `landedCollectionId: string | null`, `startDrag(bookmarkIds, sourceId)`, `endDrag()`, `markLanded(bookmarkIds, collectionId)`.
- While `dragging`, Esc no longer clears the selection and the bulk bar is transparent and takes no pointer events.

- [ ] **Step 1: Write the failing tests**

In `test/bulk-action-bar.test.tsx`, replace:

```tsx
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let noticeDurations: typeof import("@/store/action-notice-store").ACTION_NOTICE_DURATIONS;
let originalUndoDuration = 0;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
```

with:

```tsx
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let useDragFeedbackStore: typeof import("@/store/drag-feedback-store").useDragFeedbackStore;
let noticeDurations: typeof import("@/store/action-notice-store").ACTION_NOTICE_DURATIONS;
let originalUndoDuration = 0;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
```

In `test/bulk-action-bar.test.tsx`, replace:

```tsx
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  ({ ACTION_NOTICE_DURATIONS: noticeDurations } = await import("@/store/action-notice-store"));
  // Archive and Delete now offer an undo; keep their notices at three seconds so the timing test stays short.
  originalUndoDuration = noticeDurations.undo;
```

with:

```tsx
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  ({ useDragFeedbackStore } = await import("@/store/drag-feedback-store"));
  ({ ACTION_NOTICE_DURATIONS: noticeDurations } = await import("@/store/action-notice-store"));
  // Archive and Delete now offer an undo; keep their notices at three seconds so the timing test stays short.
  originalUndoDuration = noticeDurations.undo;
```

In `test/bulk-action-bar.test.tsx`, replace:

```tsx
    expect(app.useBookmarksStore.getState().trashedBookmarks).toEqual([]);
  });

  test("the close button clears the selection", () => {
    select("a", "b");
    click(getBySelector('[aria-label="bulkActions_clear"]'));
```

with:

```tsx
    expect(app.useBookmarksStore.getState().trashedBookmarks).toEqual([]);
  });

  test("the toolbar fades out while a drag is under way and comes back after it", () => {
    select("a");
    const wrapper = () => getBySelector('[role="toolbar"]').parentElement;
    expect(wrapper()?.className).not.toContain("opacity-0");

    act(() => {
      useDragFeedbackStore.getState().startDrag(["a"], "a");
    });
    expect(wrapper()?.className).toContain("opacity-0");
    expect(getBySelector('[role="toolbar"]').className).not.toContain("pointer-events-auto");

    act(() => {
      useDragFeedbackStore.getState().endDrag();
    });
    expect(wrapper()?.className).not.toContain("opacity-0");
    expect(getBySelector('[role="toolbar"]').className).toContain("pointer-events-auto");
  });

  test("the close button clears the selection", () => {
    select("a", "b");
    click(getBySelector('[aria-label="bulkActions_clear"]'));
```

Create `test/drag-feedback.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer } from "./helpers/module-replacer";
import { installAppModules, pressKey, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let feedback: typeof import("@/store/drag-feedback-store");
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let useSelectionScope: typeof import("@/hooks/use-selection-scope").useSelectionScope;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  feedback = await import("@/store/drag-feedback-store");
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ useSelectionScope } = await import("@/hooks/use-selection-scope"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  act(() => {
    feedback.useDragFeedbackStore.getState().endDrag();
    feedback.useDragFeedbackStore.getState().markLanded([], null);
    useSelectionStore.getState().clear();
  });
});

const state = () => feedback.useDragFeedbackStore.getState();

describe("drag feedback store", () => {
  test("a drag carries its bookmarks and its source card until it ends", () => {
    state().startDrag(["a", "b"], "b");
    expect(state().dragging).toBe(true);
    expect([...state().draggedIds]).toEqual(["a", "b"]);
    expect(state().sourceId).toBe("b");

    state().endDrag();
    expect(state().dragging).toBe(false);
    expect(state().draggedIds.size).toBe(0);
    expect(state().sourceId).toBeNull();
  });

  test("a drag without bookmarks, such as a tab, is still a drag", () => {
    state().startDrag([], null);
    expect(state().dragging).toBe(true);
    expect(state().draggedIds.size).toBe(0);
    expect(state().sourceId).toBeNull();
  });

  test("ending when nothing is dragged does not notify subscribers", () => {
    let notifications = 0;
    const unsubscribe = feedback.useDragFeedbackStore.subscribe(() => { notifications += 1; });
    state().endDrag();
    unsubscribe();
    expect(notifications).toBe(0);
  });

  test("landed bookmarks stay marked for the highlight time, then clear", async () => {
    state().markLanded(["a"], "projects");
    expect(state().landedIds.has("a")).toBe(true);
    expect(state().landedCollectionId).toBe("projects");

    await wait(feedback.LANDED_HIGHLIGHT_MS - 250);
    expect(state().landedIds.has("a")).toBe(true);
    await wait(400);
    expect(state().landedIds.size).toBe(0);
    expect(state().landedCollectionId).toBeNull();
  });

  test("a second landing restarts the highlight time", async () => {
    state().markLanded(["a"], "projects");
    await wait(feedback.LANDED_HIGHLIGHT_MS - 200);
    state().markLanded(["b"], null);
    await wait(350);
    expect([...state().landedIds]).toEqual(["b"]);
    expect(state().landedCollectionId).toBeNull();
  });
});

describe("Esc during a drag", () => {
  function Scope() {
    useSelectionScope(["a", "b"]);
    return null;
  }

  test("does not clear the selection; without a drag it does", () => {
    view = render(app, createElement(Scope));
    act(() => {
      useSelectionStore.getState().setMany(["a", "b"], true);
      state().startDrag(["a", "b"], "a");
    });
    pressKey(document.body, "Escape");
    expect(useSelectionStore.getState().selectedIds.size).toBe(2);

    act(() => {
      state().endDrag();
    });
    pressKey(document.body, "Escape");
    expect(useSelectionStore.getState().selectedIds.size).toBe(0);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/drag-feedback.test.tsx test/bulk-action-bar.test.tsx`
Expected: FAIL. Bun cannot find module `@/store/drag-feedback-store`.

- [ ] **Step 3: Write the store and use it in the selection scope and the bulk bar**

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { useActionNoticeStore } from "@/store/action-notice-store";
import { BulkTagsMenu } from "./tags-menu";

/** Opening more tabs than this asks first. */
```

with:

```tsx
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { useActionNoticeStore } from "@/store/action-notice-store";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { BulkTagsMenu } from "./tags-menu";

/** Opening more tabs than this asks first. */
```

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
  const archiveBookmarks = useBookmarksStore((s) => s.archiveBookmarks);
  const trashBookmarks = useBookmarksStore((s) => s.trashBookmarks);
  const showNotice = useActionNoticeStore((s) => s.show);
  const openUrlsAsGroup = useTabsStore((s) => s.openUrlsAsGroup);
  const [pendingOpen, setPendingOpen] = React.useState<OpenMode | null>(null);
```

with:

```tsx
  const archiveBookmarks = useBookmarksStore((s) => s.archiveBookmarks);
  const trashBookmarks = useBookmarksStore((s) => s.trashBookmarks);
  const showNotice = useActionNoticeStore((s) => s.show);
  const dragging = useDragFeedbackStore((s) => s.dragging);
  const openUrlsAsGroup = useTabsStore((s) => s.openUrlsAsGroup);
  const [pendingOpen, setPendingOpen] = React.useState<OpenMode | null>(null);
```

In `components/dashboard/bulk-actions/index.tsx`, replace:

```tsx
    <>
      <div className="sr-only" aria-live="polite">{countText}</div>
      {selected.length > 0 && (
        <div className="pointer-events-none sticky bottom-0 z-20 flex justify-center px-4 pb-4">
          <div
            role="toolbar"
            aria-label={t("bulkActions_toolbarLabel")}
            className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
          >
            <span className="whitespace-nowrap px-2 text-sm font-medium">{countText}</span>
            <CollectionPicker selectedId={null} onSelect={handleMove} align="center">
```

with:

```tsx
    <>
      <div className="sr-only" aria-live="polite">{countText}</div>
      {selected.length > 0 && (
        <div
          className={cn(
            "pointer-events-none sticky bottom-0 z-20 flex justify-center px-4 pb-4 transition-opacity duration-[120ms]",
            dragging && "opacity-0",
          )}
        >
          <div
            role="toolbar"
            aria-label={t("bulkActions_toolbarLabel")}
            aria-hidden={dragging || undefined}
            className={cn(
              "flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg",
              !dragging && "pointer-events-auto",
            )}
          >
            <span className="whitespace-nowrap px-2 text-sm font-medium">{countText}</span>
            <CollectionPicker selectedId={null} onSelect={handleMove} align="center">
```

In `hooks/use-selection-scope.ts`, replace:

```ts
import * as React from "react";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { isEditableTarget } from "@/lib/editable-target";
```

with:

```ts
import * as React from "react";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { isEditableTarget } from "@/lib/editable-target";
```

In `hooks/use-selection-scope.ts`, replace:

```ts
 * bookmarks still in `viewOrder`; it clears when the active workspace,
 * selected collection, tags, filter or search change, when the view unmounts
 * (a route change), and on Esc, unless another component handled the key
 * (Radix calls preventDefault when it closes a menu or dialog) or it came
 * from a field.
 */
export function useSelectionScope(viewOrder: readonly string[]): void {
  const retain = useSelectionStore((s) => s.retain);
```

with:

```ts
 * bookmarks still in `viewOrder`; it clears when the active workspace,
 * selected collection, tags, filter or search change, when the view unmounts
 * (a route change), and on Esc, unless another component handled the key
 * (Radix calls preventDefault when it closes a menu or dialog), it came
 * from a field, or a drag is in progress (Esc then only cancels the drag).
 */
export function useSelectionScope(viewOrder: readonly string[]): void {
  const retain = useSelectionStore((s) => s.retain);
```

In `hooks/use-selection-scope.ts`, replace:

```ts
      if (event.key !== "Escape" || event.defaultPrevented || isEditableTarget(event.target)) {
        return;
      }
      clear();
    };
    window.addEventListener("keydown", handleKeyDown);
```

with:

```ts
      if (event.key !== "Escape" || event.defaultPrevented || isEditableTarget(event.target)) {
        return;
      }
      if (useDragFeedbackStore.getState().dragging) {
        return;
      }
      clear();
    };
    window.addEventListener("keydown", handleKeyDown);
```

Create `store/drag-feedback-store.ts`:

```ts
import { create } from "zustand";

/** How long a landed bookmark stays highlighted, in ms. */
export const LANDED_HIGHLIGHT_MS = 700;

interface DragFeedbackState {
  /** Whether a drag is in progress. */
  dragging: boolean;
  /** Bookmarks the current drag carries. Replaced, never mutated. */
  draggedIds: ReadonlySet<string>;
  /** The bookmark whose card the drag started from, or null for a tab or a tab group. */
  sourceId: string | null;
  /** Bookmarks that just landed. Replaced, never mutated. */
  landedIds: ReadonlySet<string>;
  /** The collection the landed bookmarks went to, or null. */
  landedCollectionId: string | null;
  startDrag: (bookmarkIds: readonly string[], sourceId: string | null) => void;
  endDrag: () => void;
  /** Highlights a drop's results for LANDED_HIGHLIGHT_MS. */
  markLanded: (bookmarkIds: readonly string[], collectionId: string | null) => void;
}

const NONE: ReadonlySet<string> = new Set<string>();

let _landedTimer: ReturnType<typeof setTimeout> | null = null;

/** What the cards, shelves and toolbars show during and right after a drag. Never persisted. */
export const useDragFeedbackStore = create<DragFeedbackState>()((set) => ({
  dragging: false,
  draggedIds: NONE,
  sourceId: null,
  landedIds: NONE,
  landedCollectionId: null,

  startDrag: (bookmarkIds, sourceId) => set({
    dragging: true,
    draggedIds: bookmarkIds.length > 0 ? new Set(bookmarkIds) : NONE,
    sourceId,
  }),

  endDrag: () => set((state) => (
    state.dragging || state.draggedIds.size > 0 || state.sourceId !== null
      ? { dragging: false, draggedIds: NONE, sourceId: null }
      : state
  )),

  markLanded: (bookmarkIds, collectionId) => {
    if (_landedTimer) {
      clearTimeout(_landedTimer);
      _landedTimer = null;
    }
    if (bookmarkIds.length === 0) {
      set({ landedIds: NONE, landedCollectionId: null });
      return;
    }
    set({ landedIds: new Set(bookmarkIds), landedCollectionId: collectionId });
    _landedTimer = setTimeout(() => {
      _landedTimer = null;
      set({ landedIds: NONE, landedCollectionId: null });
    }, LANDED_HIGHLIGHT_MS);
  },
}));
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/drag-feedback.test.tsx test/bulk-action-bar.test.tsx test/selection-scope.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/bulk-actions/index.tsx hooks/use-selection-scope.ts store/drag-feedback-store.ts test/bulk-action-bar.test.tsx test/drag-feedback.test.tsx
git commit -m "feat(dnd): keep drag feedback in its own store"
```

---

### Task 10: Card drag states

`CardVisualState` gets two optional fields, so Plan 2's callers and tests stay valid. `useCardDragState` subscribes a card to two booleans of the drag feedback store; `HoverActions` subscribes to `dragging` itself, so starting a drag re-renders the action clusters and not the cards. Under reduced motion the three cards drop their 120ms transition, so the landed state comes and goes at once in both directions (a transition on the state classes alone would still animate the way out).

**Files:**
- Modify: `components/dashboard/bookmark-card/card-state.ts`, `use-bookmark-card.tsx`, `grid-card.tsx`, `list-card.tsx`, `gallery-card.tsx`, `hover-actions.tsx`
- Test: `test/bookmark-card-drag-state.test.tsx`

**Interfaces:**
- Consumes: `useDragFeedbackStore` (Task 9).
- Produces: `CardVisualState.landed?: boolean` and `dragSource?: boolean`; `interface CardDragState { landed; dragSource }`; `useCardDragState(bookmarkId): CardDragState`; `BookmarkCardModel` includes `landed` and `dragSource`; the cards' root elements carry `motion-reduce:transition-none`.

- [ ] **Step 1: Write the failing tests**

Create `test/bookmark-card-drag-state.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeBookmark } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let cardState: typeof import("@/components/dashboard/bookmark-card/card-state");
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let useDragFeedbackStore: typeof import("@/store/drag-feedback-store").useDragFeedbackStore;
let view: RenderResult | null = null;

const article = makeBookmark("b1", { title: "Article", collectionId: "reading" });

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ useDragFeedbackStore } = await import("@/store/drag-feedback-store"));
  cardState = await importFresh<typeof import("@/components/dashboard/bookmark-card/card-state")>(
    "components/dashboard/bookmark-card/card-state.ts",
  );
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>(
    "components/dashboard/bookmark-card/index.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  act(() => {
    useDragFeedbackStore.getState().endDrag();
    useDragFeedbackStore.getState().markLanded([], null);
  });
});

const card = () => getBySelector('[data-bookmark-id="b1"]');

describe("cardStateClassName for drags", () => {
  test("a landed card is tinted and ringed more strongly than a selected one", () => {
    const classes = cardState.cardStateClassName({ selected: false, highlighted: false, landed: true }, "card");
    expect(classes).toContain("var(--selection)_10%");
    expect(classes).toContain("shadow-[0_0_0_2px_var(--selection)]");
    expect(cardState.cardStateClassName({ selected: false, highlighted: false, landed: true }, "row")).toContain("bg-selection/15");
  });

  test("a card the drag carries stays in place at 40% opacity", () => {
    expect(cardState.cardStateClassName({ selected: false, highlighted: false, dragSource: true }, "card")).toContain("opacity-40");
    expect(cardState.cardStateClassName({ selected: false, highlighted: false, dragSource: true }, "row")).toContain("opacity-40");
  });
});

const variants: BookmarkViewMode[] = ["grid", "list", "gallery"];
for (const variant of variants) {
  describe(`BookmarkCard ${variant} during a drag`, () => {
    beforeEach(() => {
      view = render(app, createElement(BookmarkCard, { bookmark: article, variant }));
    });

    test("fades while the drag carries it and hides its hover actions while any drag is under way", () => {
      expect(card().querySelector("[data-hover-actions]")).not.toBeNull();

      act(() => {
        useDragFeedbackStore.getState().startDrag(["other"], "other");
      });
      expect(card().className).not.toContain("opacity-40");
      expect(card().querySelector("[data-hover-actions]")).toBeNull();

      act(() => {
        useDragFeedbackStore.getState().startDrag(["b1", "other"], "other");
      });
      expect(card().className).toContain("opacity-40");

      act(() => {
        useDragFeedbackStore.getState().endDrag();
      });
      expect(card().className).not.toContain("opacity-40");
      expect(card().querySelector("[data-hover-actions]")).not.toBeNull();
    });

    test("shows the landed state while it is marked as landed", () => {
      const landedClass = variant === "list" ? "bg-selection/15" : "var(--selection)_10%";
      act(() => {
        useDragFeedbackStore.getState().markLanded(["b1"], "reading");
      });
      expect(card().className).toContain(landedClass);

      act(() => {
        useDragFeedbackStore.getState().markLanded([], null);
      });
      expect(card().className).not.toContain(landedClass);
    });

    test("changes state without a transition when the system asks for reduced motion", () => {
      expect(card().className).toContain("motion-reduce:transition-none");
    });
  });
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/bookmark-card-drag-state.test.tsx`
Expected: FAIL. `cardStateClassName` ignores `landed` and `dragSource`, the hover actions stay during a drag, and the cards keep their transition under reduced motion.

- [ ] **Step 3: Add the states to the cards**

In `components/dashboard/bookmark-card/card-state.ts`, replace:

```ts
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";
import { isToggleSelectionClick } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useSelectionStore } from "@/store/selection-store";

export interface CardVisualState {
  selected: boolean;
  /** Flashed by reveal and by the duplicate notice. */
  highlighted: boolean;
}

const HIGHLIGHTED_CLASSES =
```

with:

```ts
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";
import { isToggleSelectionClick } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { useSelectionStore } from "@/store/selection-store";

export interface CardVisualState {
  selected: boolean;
  /** Flashed by reveal and by the duplicate notice. */
  highlighted: boolean;
  /** Just moved or saved here by a drop; lasts LANDED_HIGHLIGHT_MS. */
  landed?: boolean;
  /** Carried by the drag in progress: it stays in place, faded. */
  dragSource?: boolean;
}

const HIGHLIGHTED_CLASSES =
```

In `components/dashboard/bookmark-card/card-state.ts`, replace:

```ts
const SELECTED_CARD_CLASSES =
  "bg-[color-mix(in_oklab,var(--selection)_6%,var(--card))] shadow-[0_0_0_1.5px_var(--selection)] hover:shadow-[0_0_0_1.5px_var(--selection)] dark:shadow-[0_0_0_1.5px_var(--selection)] dark:hover:shadow-[0_0_0_1.5px_var(--selection)]";
const SELECTED_ROW_CLASSES = "bg-selection/10 hover:bg-selection/10";

/** The surface of a card or gallery tile: no border, a faint outline and shadow that deepen on hover. */
export const CARD_SURFACE_CLASSES =
```

with:

```ts
const SELECTED_CARD_CLASSES =
  "bg-[color-mix(in_oklab,var(--selection)_6%,var(--card))] shadow-[0_0_0_1.5px_var(--selection)] hover:shadow-[0_0_0_1.5px_var(--selection)] dark:shadow-[0_0_0_1.5px_var(--selection)] dark:hover:shadow-[0_0_0_1.5px_var(--selection)]";
const SELECTED_ROW_CLASSES = "bg-selection/10 hover:bg-selection/10";
const LANDED_CARD_CLASSES =
  "bg-[color-mix(in_oklab,var(--selection)_10%,var(--card))] shadow-[0_0_0_2px_var(--selection)] hover:shadow-[0_0_0_2px_var(--selection)] dark:shadow-[0_0_0_2px_var(--selection)] dark:hover:shadow-[0_0_0_2px_var(--selection)]";
const LANDED_ROW_CLASSES = "bg-selection/15 hover:bg-selection/15";

/** The surface of a card or gallery tile: no border, a faint outline and shadow that deepen on hover. */
export const CARD_SURFACE_CLASSES =
```

In `components/dashboard/bookmark-card/card-state.ts`, replace:

```ts
  return cn(
    state.highlighted && HIGHLIGHTED_CLASSES,
    state.selected && (surface === "card" ? SELECTED_CARD_CLASSES : SELECTED_ROW_CLASSES),
  );
}

export interface CardSelection {
```

with:

```ts
  return cn(
    state.highlighted && HIGHLIGHTED_CLASSES,
    state.selected && (surface === "card" ? SELECTED_CARD_CLASSES : SELECTED_ROW_CLASSES),
    state.landed && (surface === "card" ? LANDED_CARD_CLASSES : LANDED_ROW_CLASSES),
    state.dragSource && "opacity-40",
  );
}

export interface CardDragState {
  landed: boolean;
  dragSource: boolean;
}

/** Whether a card just landed from a drop, and whether the drag in progress carries it. */
export function useCardDragState(bookmarkId: string): CardDragState {
  const landed = useDragFeedbackStore((s) => s.landedIds.has(bookmarkId));
  const dragSource = useDragFeedbackStore((s) => s.draggedIds.has(bookmarkId));
  return { landed, dragSource };
}

export interface CardSelection {
```

In `components/dashboard/bookmark-card/gallery-card.tsx`, replace:

```tsx
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex cursor-pointer flex-col rounded-xl transition-shadow duration-[120ms]",
            CARD_SURFACE_CLASSES,
            cardStateClassName({ selected: card.isSelected, highlighted: isHighlighted }, "card"),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
```

with:

```tsx
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex cursor-pointer flex-col rounded-xl transition-shadow duration-[120ms] motion-reduce:transition-none",
            CARD_SURFACE_CLASSES,
            cardStateClassName(
              { selected: card.isSelected, highlighted: isHighlighted, landed: card.landed, dragSource: card.dragSource },
              "card",
            ),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
```

In `components/dashboard/bookmark-card/grid-card.tsx`, replace:

```tsx
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex cursor-pointer items-center gap-2.5 rounded-[10px] px-3 transition-shadow duration-[120ms]",
            compact ? "h-12" : "h-20",
            CARD_SURFACE_CLASSES,
            cardStateClassName({ selected: card.isSelected, highlighted: isHighlighted }, "card"),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
```

with:

```tsx
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex cursor-pointer items-center gap-2.5 rounded-[10px] px-3 transition-shadow duration-[120ms] motion-reduce:transition-none",
            compact ? "h-12" : "h-20",
            CARD_SURFACE_CLASSES,
            cardStateClassName(
              { selected: card.isSelected, highlighted: isHighlighted, landed: card.landed, dragSource: card.dragSource },
              "card",
            ),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
```

In `components/dashboard/bookmark-card/hover-actions.tsx`, replace:

```tsx
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

interface HoverActionsProps {
  isFavorite: boolean;
```

with:

```tsx
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";

interface HoverActionsProps {
  isFavorite: boolean;
```

In `components/dashboard/bookmark-card/hover-actions.tsx`, replace:

```tsx
 * Favourite, copy link and the ⋯ menu, floating over a card's top-right corner
 * so they never push the title. They show on hover, on keyboard focus inside
 * the card (the card is a `group`), and while the menu is open. Touch devices
 * have no hover, so the ⋯ button alone stays visible there.
 */
export function HoverActions({
  isFavorite,
```

with:

```tsx
 * Favourite, copy link and the ⋯ menu, floating over a card's top-right corner
 * so they never push the title. They show on hover, on keyboard focus inside
 * the card (the card is a `group`), and while the menu is open. Touch devices
 * have no hover, so the ⋯ button alone stays visible there. They are not
 * rendered while a drag is under way, so they never cover a card the pointer
 * passes over.
 */
export function HoverActions({
  isFavorite,
```

In `components/dashboard/bookmark-card/hover-actions.tsx`, replace:

```tsx
  className,
}: HoverActionsProps) {
  const { t } = useTranslation();
  return (
    <div
      data-hover-actions=""
```

with:

```tsx
  className,
}: HoverActionsProps) {
  const { t } = useTranslation();
  const dragging = useDragFeedbackStore((s) => s.dragging);
  if (dragging) {
    return null;
  }
  return (
    <div
      data-hover-actions=""
```

In `components/dashboard/bookmark-card/list-card.tsx`, replace:

```tsx
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors duration-[120ms] hover:bg-foreground/5",
            cardStateClassName({ selected: card.isSelected, highlighted: isHighlighted }, "row"),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
```

with:

```tsx
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors duration-[120ms] motion-reduce:transition-none hover:bg-foreground/5",
            cardStateClassName(
              { selected: card.isSelected, highlighted: isHighlighted, landed: card.landed, dragSource: card.dragSource },
              "row",
            ),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
```

In `components/dashboard/bookmark-card/use-bookmark-card.tsx`, replace:

```tsx
import { displayTagPath } from "@/lib/tag-tree";
import type { Bookmark, Tag } from "@/lib/types";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useCardSelection, type CardSelection } from "./card-state";

const EMPTY_TAGS: readonly Tag[] = [];
const EMPTY_PATH_MAP: ReadonlyMap<string, string> = new Map();
const COPIED_NOTICE_MS = 1500;

export interface BookmarkCardModel extends CardSelection {
  tags: readonly Tag[];
  pathByTagId: ReadonlyMap<string, string>;
  /** Tags currently used as filters. */
```

with:

```tsx
import { displayTagPath } from "@/lib/tag-tree";
import type { Bookmark, Tag } from "@/lib/types";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useCardDragState, useCardSelection, type CardDragState, type CardSelection } from "./card-state";

const EMPTY_TAGS: readonly Tag[] = [];
const EMPTY_PATH_MAP: ReadonlyMap<string, string> = new Map();
const COPIED_NOTICE_MS = 1500;

export interface BookmarkCardModel extends CardSelection, CardDragState {
  tags: readonly Tag[];
  pathByTagId: ReadonlyMap<string, string>;
  /** Tags currently used as filters. */
```

In `components/dashboard/bookmark-card/use-bookmark-card.tsx`, replace:

```tsx
  const selectedTagIds = useBookmarksStore((s) => s.selectedTags);
  const toggleTag = useBookmarksStore((s) => s.toggleTag);
  const selection = useCardSelection(bookmark.id);
  const { selectOnClick } = selection;

  const tree = useTagTree();
```

with:

```tsx
  const selectedTagIds = useBookmarksStore((s) => s.selectedTags);
  const toggleTag = useBookmarksStore((s) => s.toggleTag);
  const selection = useCardSelection(bookmark.id);
  const dragState = useCardDragState(bookmark.id);
  const { selectOnClick } = selection;

  const tree = useTagTree();
```

In `components/dashboard/bookmark-card/use-bookmark-card.tsx`, replace:

```tsx

  return {
    ...selection,
    tags,
    pathByTagId,
    selectedTagIds,
```

with:

```tsx

  return {
    ...selection,
    ...dragState,
    tags,
    pathByTagId,
    selectedTagIds,
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/bookmark-card-drag-state.test.tsx test/bookmark-card-parts.test.tsx test/bookmark-card-gallery.test.tsx test/bookmark-card-list.test.tsx test/bookmark-card-menu.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/bookmark-card/card-state.ts components/dashboard/bookmark-card/gallery-card.tsx components/dashboard/bookmark-card/grid-card.tsx components/dashboard/bookmark-card/hover-actions.tsx components/dashboard/bookmark-card/list-card.tsx components/dashboard/bookmark-card/use-bookmark-card.tsx test/bookmark-card-drag-state.test.tsx
git commit -m "feat(cards): show the landed and dragged states"
```

---

### Task 11: The drag preview

The overlay helpers are plain functions so they can be tested without dnd-kit running. dnd-kit picks the drop animation it was given in an earlier render (its `useEvent` updates after the animation has started), so `createDropAnimation` reads the outcome through a getter that the provider points at a ref it sets synchronously in its drop handlers. dnd-kit animates only while the dragged node still exists; when the card has unmounted (archived, moved into a collapsed shelf) the preview simply disappears.

**Files:**
- Create: `lib/drag-overlay.ts`, `components/dashboard/drag-preview.tsx`
- Test: `test/drag-overlay.test.ts`, `test/drag-preview.test.tsx`

**Interfaces:**
- Produces: `PREVIEW_MIN_WIDTH = 200`, `PREVIEW_MAX_WIDTH = 280`, `POINTER_INSET_X = 24`, `POINTER_MAX_OFFSET_Y = 40`, `LANDED_FADE_MS = 160`, `RETURN_MS = 200`; `previewWidth(sourceWidth)`; `snapPreviewToPointer: Modifier`; `type DropOutcome = "landed" | "returned"`; `interface DropAnimationArgs`; `prefersReducedMotion()`; `createDropAnimation(getOutcome, reducedMotion?)`; `interface DragPreviewContent { title; subtitle; favicon: string | null; groupColor: string | null }`; `dragPreviewContent(data, t)`; `DragPreview({ content, count, label, executable, width })`.

- [ ] **Step 1: Write the failing tests**

Create `test/drag-overlay.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Active, ClientRect } from "@dnd-kit/core";
import type { DropAnimationArgs } from "@/lib/drag-overlay";
import { setupDom, teardownDom } from "./helpers/dom-environment";

let overlay: typeof import("@/lib/drag-overlay");

beforeAll(async () => {
  setupDom();
  overlay = await import("@/lib/drag-overlay");
});

afterAll(async () => {
  await teardownDom();
});

function rect(left: number, top: number, width: number, height: number): ClientRect {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function active(initial: ClientRect | null): Active {
  return { id: "card", data: { current: undefined }, rect: { current: { initial, translated: null } } };
}

const press = (x: number, y: number) => new MouseEvent("mousedown", { clientX: x, clientY: y });
const moved = { x: 30, y: 40, scaleX: 1, scaleY: 1 };

function snap(source: ClientRect, pointerX: number, pointerY: number) {
  return overlay.snapPreviewToPointer({
    activatorEvent: press(pointerX, pointerY),
    active: active(source),
    activeNodeRect: source,
    draggingNodeRect: null,
    containerNodeRect: null,
    over: null,
    overlayNodeRect: null,
    scrollableAncestors: [],
    scrollableAncestorRects: [],
    transform: moved,
    windowRect: null,
  });
}

describe("previewWidth", () => {
  test("follows the dragged item between 200 and 280px", () => {
    expect(overlay.previewWidth(120)).toBe(200);
    expect(overlay.previewWidth(240)).toBe(240);
    expect(overlay.previewWidth(900)).toBe(280);
  });
});

describe("snapPreviewToPointer", () => {
  test("leaves the preview alone when the press was near the item's top-left corner", () => {
    expect(snap(rect(100, 100, 240, 80), 110, 120)).toEqual(moved);
  });

  test("brings the preview to a press far into a wide list row", () => {
    // Pressed 600px into the row: the 280px preview keeps the pointer 256px in.
    expect(snap(rect(100, 100, 900, 36), 700, 118)).toEqual({ ...moved, x: 30 + 600 - 256 });
  });

  test("keeps the pointer within 40px of the preview's top edge", () => {
    expect(snap(rect(100, 100, 240, 300), 110, 300)).toEqual({ ...moved, y: 40 + 200 - 40 });
  });

  test("leaves the transform alone without a press", () => {
    expect(overlay.snapPreviewToPointer({
      activatorEvent: null,
      active: active(rect(0, 0, 240, 80)),
      activeNodeRect: null,
      draggingNodeRect: null,
      containerNodeRect: null,
      over: null,
      overlayNodeRect: null,
      scrollableAncestors: [],
      scrollableAncestorRects: [],
      transform: moved,
      windowRect: null,
    })).toEqual(moved);
  });
});

describe("createDropAnimation", () => {
  interface Played {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
  }

  function play(outcome: "landed" | "returned", reducedMotion = false): Played[] {
    const played: Played[] = [];
    const node = document.createElement("div");
    node.animate = (keyframes: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) => {
      played.push({
        keyframes: Array.isArray(keyframes) ? keyframes : [],
        options: typeof options === "object" ? options : {},
      });
      return new Animation();
    };
    const args: DropAnimationArgs = {
      active: { rect: rect(100, 100, 240, 80) },
      dragOverlay: { node, rect: rect(400, 300, 240, 52) },
      transform: { x: 300, y: 200, scaleX: 1, scaleY: 1 },
    };
    void overlay.createDropAnimation(() => outcome, () => reducedMotion)(args);
    return played;
  }

  test("a drop that changed data fades the preview out where it is", () => {
    const [animation] = play("landed");
    expect(animation.options.duration).toBe(overlay.LANDED_FADE_MS);
    expect(animation.keyframes.map((frame) => frame.opacity)).toEqual([1, 0]);
    expect(animation.keyframes[0].transform).toBe(animation.keyframes[1].transform);
  });

  test("a cancelled drop flies the preview back to where the drag started", () => {
    const [animation] = play("returned");
    expect(animation.options.duration).toBe(overlay.RETURN_MS);
    expect(animation.keyframes[0].transform).toBe("translate3d(300px, 200px, 0) scaleX(1) scaleY(1)");
    expect(animation.keyframes[1].transform).toBe("translate3d(0px, 0px, 0) scaleX(1) scaleY(1)");
  });

  test("with reduced motion nothing animates", () => {
    expect(play("landed", true)).toEqual([]);
    expect(play("returned", true)).toEqual([]);
  });
});
```

Create `test/drag-preview.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import type { DragPreviewContent } from "@/components/dashboard/drag-preview";
import { createModuleReplacer } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, translateKey, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let preview: typeof import("@/components/dashboard/drag-preview");
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  preview = await import("@/components/dashboard/drag-preview");
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
});

const article: DragPreviewContent = { title: "Article", subtitle: "example.com", favicon: "", groupColor: null };

function renderPreview(count: number, executable: boolean): void {
  view = render(app, createElement(preview.DragPreview, { content: article, count, label: "Move 3 to Work", executable, width: 240 }));
}

describe("dragPreviewContent", () => {
  test("a bookmark or a tab shows its title, its host and its favicon", () => {
    expect(preview.dragPreviewContent({
      type: "bookmark",
      bookmarkId: "a",
      title: "Article",
      url: "https://www.example.com/a",
      favicon: "https://example.com/icon.png",
      imageUrl: "",
      variant: "grid",
    }, translateKey)).toEqual({ title: "Article", subtitle: "example.com", favicon: "https://example.com/icon.png", groupColor: null });
    expect(preview.dragPreviewContent({
      type: "tab",
      tabId: 1,
      fromGroupId: -1,
      title: "",
      url: "https://news.example.org/",
      favIconUrl: "",
    }, translateKey)).toEqual({ title: "https://news.example.org/", subtitle: "news.example.org", favicon: "", groupColor: null });
  });

  test("a tab group shows its name, its size and its colour", () => {
    const group = preview.dragPreviewContent({ type: "tab-group", groupId: 7, groupName: "", groupColor: "blue", tabs: [] }, translateKey);
    expect(group.title).toBe("tabsPanel_unnamedGroup");
    expect(group.subtitle).toBe("trashContent_tabCount_other[0]");
    expect(group.favicon).toBeNull();
    expect(group.groupColor).not.toBeNull();
  });
});

describe("DragPreview", () => {
  test("shows the item, the width it is given and the label", () => {
    renderPreview(1, true);
    const root = getBySelector("[data-drag-preview]");
    expect(root.style.width).toBe("240px");
    expect(root.textContent).toContain("Article");
    expect(root.textContent).toContain("example.com");
    expect(getBySelector("[data-drag-label]").textContent).toBe("Move 3 to Work");
  });

  test("a single item has no stack and no count", () => {
    renderPreview(1, true);
    expect(document.querySelector("[data-drag-count]")).toBeNull();
    expect(document.querySelectorAll("[data-drag-stack]").length).toBe(0);
  });

  test("several items are stacked and counted", () => {
    renderPreview(3, true);
    expect(getBySelector("[data-drag-count]").textContent).toBe("3");
    expect(document.querySelectorAll("[data-drag-stack]").length).toBe(2);
  });

  test("the label is coloured only when releasing would change data", () => {
    renderPreview(1, true);
    expect(getBySelector("[data-drag-label]").className).toContain("bg-selection");
    view?.unmount();
    renderPreview(1, false);
    expect(getBySelector("[data-drag-label]").className).not.toContain("bg-selection");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/drag-overlay.test.ts test/drag-preview.test.tsx`
Expected: FAIL. Bun cannot find module `@/lib/drag-overlay`.

- [ ] **Step 3: Write the helpers and the preview**

Create `components/dashboard/drag-preview.tsx`:

```tsx
import { coverHost } from "@/components/dashboard/bookmark-cover";
import { FaviconImage } from "@/components/ui/favicon-image";
import { TAB_GROUP_COLORS } from "@/lib/chrome/tab-groups";
import type { DragData } from "@/lib/drag-data";
import type { Translate } from "@/lib/message-ref";
import { cn } from "@/lib/utils";

/** What the drag preview shows about the dragged item. */
export interface DragPreviewContent {
  title: string;
  /** The host of a bookmark or a tab, or the size of a tab group. */
  subtitle: string;
  /** The favicon of a bookmark or a tab; null for a tab group, which shows its colour. */
  favicon: string | null;
  /** The colour of a tab group; null otherwise. */
  groupColor: string | null;
}

export function dragPreviewContent(data: DragData, t: Translate): DragPreviewContent {
  if (data.type === "tab-group") {
    const count = data.tabs.length;
    return {
      title: data.groupName || t("tabsPanel_unnamedGroup"),
      subtitle: t(count === 1 ? "trashContent_tabCount_one" : "trashContent_tabCount_other", [String(count)]),
      favicon: null,
      groupColor: TAB_GROUP_COLORS[data.groupColor],
    };
  }
  return {
    title: data.title || data.url,
    subtitle: coverHost(data.url) || data.url,
    favicon: data.type === "tab" ? data.favIconUrl : data.favicon,
    groupColor: null,
  };
}

interface DragPreviewProps {
  content: DragPreviewContent;
  /** How many items the drag carries; above one, the card is stacked and shows the count. */
  count: number;
  /** What releasing the pointer here would do. */
  label: string;
  /** Whether releasing here changes data; the label is coloured only then. */
  executable: boolean;
  width: number;
}

const STACK_LAYER_CLASSES =
  "absolute inset-0 rounded-[10px] bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.07),0_4px_10px_rgb(0_0_0/0.08)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_4px_10px_rgb(0_0_0/0.4)]";

/**
 * The compact card that follows the pointer during a drag, and the label
 * under it that says what releasing would do. It only displays what it is
 * given, so moving between targets re-renders nothing else.
 */
export function DragPreview({ content, count, label, executable, width }: DragPreviewProps) {
  return (
    <div data-drag-preview="" className="pointer-events-none" style={{ width }}>
      <div className="relative">
        {count > 2 && <div aria-hidden="true" data-drag-stack="" className={cn(STACK_LAYER_CLASSES, "translate-x-3 translate-y-3")} />}
        {count > 1 && <div aria-hidden="true" data-drag-stack="" className={cn(STACK_LAYER_CLASSES, "translate-x-1.5 translate-y-1.5")} />}
        <div className="relative flex h-[52px] items-center gap-2.5 rounded-[10px] bg-card px-3 text-foreground shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_14px_34px_rgb(0_0_0/0.2)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.14),0_16px_40px_rgb(0_0_0/0.7)]">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-muted">
            {content.favicon !== null ? (
              <FaviconImage src={content.favicon} className="size-4" />
            ) : (
              <span className="size-2.5 rounded-full" style={{ backgroundColor: content.groupColor ?? undefined }} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">{content.title}</div>
            <div className="truncate text-[11.5px] text-muted-foreground">{content.subtitle}</div>
          </div>
        </div>
        {count > 1 && (
          <span
            data-drag-count=""
            className="absolute -right-2 -top-2 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-selection px-1.5 text-xs font-semibold tabular-nums text-selection-foreground shadow-[0_0_0_2px_var(--canvas)]"
          >
            {count}
          </span>
        )}
      </div>
      <div
        data-drag-label=""
        className={cn(
          "mt-4 inline-flex h-6 items-center whitespace-nowrap rounded-[7px] px-2 text-xs font-medium shadow-lg",
          executable ? "bg-selection text-selection-foreground" : "bg-neutral-900 text-white",
        )}
      >
        {label}
      </div>
    </div>
  );
}
```

Create `lib/drag-overlay.ts`:

```ts
import type { ClientRect, Modifier } from "@dnd-kit/core";
import { CSS, getEventCoordinates, type Transform } from "@dnd-kit/utilities";

/** The drag preview is the dragged item's width, kept between these bounds, in px. */
export const PREVIEW_MIN_WIDTH = 200;
export const PREVIEW_MAX_WIDTH = 280;
/** At least this much of the preview stays to the right of the pointer, in px. */
export const POINTER_INSET_X = 24;
/** The pointer is never further than this below the preview's top edge, in px. */
export const POINTER_MAX_OFFSET_Y = 40;
/** After a drop that changed data, the preview fades out in place. */
export const LANDED_FADE_MS = 160;
/** After a cancelled drop, the preview flies back to where the drag started. */
export const RETURN_MS = 200;

/** The width of the drag preview for an item of the given width. */
export function previewWidth(sourceWidth: number): number {
  return Math.min(PREVIEW_MAX_WIDTH, Math.max(PREVIEW_MIN_WIDTH, sourceWidth));
}

/**
 * Keeps the preview next to the pointer. dnd-kit places the overlay where the
 * dragged item was, so a press far into a wide card or a list row would leave
 * the smaller preview far from the pointer. This moves the preview so the
 * pointer keeps its place inside it, but never further in than the preview
 * allows.
 */
export const snapPreviewToPointer: Modifier = ({ activatorEvent, active, activeNodeRect, transform }) => {
  const start = active?.rect.current.initial ?? activeNodeRect;
  if (!activatorEvent || !start) {
    return transform;
  }
  const pointer = getEventCoordinates(activatorEvent);
  if (!pointer) {
    return transform;
  }
  const grabX = pointer.x - start.left;
  const grabY = pointer.y - start.top;
  const keepX = Math.max(0, Math.min(grabX, previewWidth(start.width) - POINTER_INSET_X));
  const keepY = Math.max(0, Math.min(grabY, POINTER_MAX_OFFSET_Y));
  return { ...transform, x: transform.x + grabX - keepX, y: transform.y + grabY - keepY };
};

/** "landed": the drop changed data. "returned": it was cancelled or could not be done. */
export type DropOutcome = "landed" | "returned";

/** The part of dnd-kit's drop animation arguments the animation reads. */
export interface DropAnimationArgs {
  active: { rect: ClientRect };
  dragOverlay: { node: HTMLElement; rect: ClientRect };
  /** The overlay's transform when the pointer was released. */
  transform: Transform;
}

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The preview's animation when the pointer is released. dnd-kit picks the
 * animation it was given in an earlier render, so the outcome is read when the
 * animation starts, not passed in. With reduced motion the preview just goes.
 */
export function createDropAnimation(
  getOutcome: () => DropOutcome,
  reducedMotion: () => boolean = prefersReducedMotion,
): (args: DropAnimationArgs) => Promise<void> | undefined {
  return ({ active, dragOverlay, transform }) => {
    if (reducedMotion() || typeof dragOverlay.node.animate !== "function") {
      return undefined;
    }
    const from = CSS.Transform.toString(transform);
    const landed = getOutcome() === "landed";
    const keyframes: Keyframe[] = landed
      ? [{ opacity: 1, transform: from }, { opacity: 0, transform: from }]
      : [
          { transform: from },
          {
            transform: CSS.Transform.toString({
              ...transform,
              x: transform.x - (dragOverlay.rect.left - active.rect.left),
              y: transform.y - (dragOverlay.rect.top - active.rect.top),
            }),
          },
        ];
    const animation = dragOverlay.node.animate(keyframes, {
      duration: landed ? LANDED_FADE_MS : RETURN_MS,
      easing: landed ? "ease-out" : "cubic-bezier(0.2, 0, 0, 1)",
      fill: "forwards",
    });
    return new Promise<void>((resolve) => {
      animation.onfinish = () => resolve();
    });
  };
}
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/drag-overlay.test.ts test/drag-preview.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/drag-preview.tsx lib/drag-overlay.ts test/drag-overlay.test.ts test/drag-preview.test.tsx
git commit -m "feat(dnd): add the compact drag preview and its animations"
```

---

### Task 12: Drop execution

`executeDrop` performs a `DropAction` through the existing store actions and says what happened. Move, Archive and Trash reuse the bulk bar's messages. Saving tabs is judged by what is in the store afterwards: over the bookmark quota `addBookmarks` writes nothing and shows the quota alert, and then there is no notice and nothing landed. The `/tabs` actions keep their current behaviour and show no notice.

**Files:**
- Create: `lib/drop-execution.ts`
- Modify: both `messages.json`
- Test: `test/drop-execution.test.ts`

**Interfaces:**
- Consumes: `DropAction`, `DuplicateTabs` (Task 3); the undo actions (Task 8); `ActionNoticeContent` (Task 7).
- Produces: `interface DropResult { changed: boolean; notice: ActionNoticeContent | null; landedIds: string[]; landedCollectionId: string | null }`; `executeDrop(action: DropAction, t: Translate): DropResult`; the keys `dragNotice_favorited_one|_other`, `dragNotice_savedTab`, `dragNotice_savedTabs`, `dragNotice_savedTabsWithDuplicates`.

- [ ] **Step 1: Write the failing tests**

Create `test/drop-execution.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { DropAction } from "@/lib/drop-policy";
import type { Bookmark } from "@/lib/types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, setupDom, teardownDom, translateKey, type AppModules } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let execution: typeof import("@/lib/drop-execution");
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;

const tabsCalls = {
  moveTabsToGroup: mock(async (_tabIds: number[], _groupId: number) => {}),
  ungroupSpecificTabs: mock(async (_tabIds: number[]) => {}),
  setHighlightedTabs: mock((_tabIds: number[]) => {}),
};
const groupsCalls = {
  createGroup: mock((_name: string, _color: string, _compact: boolean, _workspaceId: string) => "saved-1"),
  addTabToGroup: mock((_groupId: string, _tab: { title: string; url: string; favicon: string }) => {}),
};

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const tabs = await importFresh<typeof import("@/store/tabs-store")>("store/tabs-store.ts");
  tabs.useTabsStore.setState(tabsCalls);
  await replacer.replace("@/store/tabs-store", tabs);
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  groups.useGroupsStore.setState(groupsCalls);
  await replacer.replace("@/store/groups-store", groups);
  ({ usePlanStore } = await import("@/store/plan-store"));
  execution = await importFresh<typeof import("@/lib/drop-execution")>("lib/drop-execution.ts");
});

afterAll(async () => {
  replacer.restore();
  await teardownDom();
});

function seed(active: Bookmark[]): void {
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(active),
    countsByCollection: countsByCollection(active),
    archivedBookmarks: [],
    trashedBookmarks: [],
    _archivedLoaded: true,
    _trashedLoaded: true,
    highlightedBookmarkId: null,
  });
}

beforeEach(() => {
  for (const call of [...Object.values(tabsCalls), ...Object.values(groupsCalls)]) {
    call.mockClear();
  }
  usePlanStore.setState({ limits: null, usage: null });
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [
      makeCollection("reading", "home", { name: "Reading", isDefault: true }),
      makeCollection("projects", "home", { name: "Projects", position: 1 }),
    ],
  });
  seed([
    makeBookmark("a", { collectionId: "reading" }),
    makeBookmark("b", { collectionId: "reading" }),
    makeBookmark("c", { collectionId: "projects", isFavorite: true }),
  ]);
});

const bookmark = (id: string) => app.useBookmarksStore.getState().bookmarks.get(id);
const run = (action: DropAction) => execution.executeDrop(action, translateKey);

describe("bookmark drops", () => {
  test("moving reports the move, marks the bookmarks as landed and can be undone", async () => {
    const result = run({ type: "move-bookmarks", ids: ["a", "b"], collectionId: "projects", collectionName: "Projects" });
    expect([bookmark("a")?.collectionId, bookmark("b")?.collectionId]).toEqual(["projects", "projects"]);
    expect(result.changed).toBe(true);
    expect(result.landedIds).toEqual(["a", "b"]);
    expect(result.landedCollectionId).toBe("projects");
    expect(result.notice?.message).toBe("bulkActions_movedOther[2,Projects]");

    const undone = await result.notice?.undo?.();
    expect(undone?.message).toBe("actionNotice_undone");
    expect([bookmark("a")?.collectionId, bookmark("b")?.collectionId]).toEqual(["reading", "reading"]);
  });

  test("favoriting marks only the bookmarks that were not favorites, and undo clears only those", async () => {
    const result = run({ type: "favorite-bookmarks", ids: ["a", "c"] });
    expect(bookmark("a")?.isFavorite).toBe(true);
    expect(result.notice?.message).toBe("dragNotice_favorited_one");
    expect(result.landedIds).toEqual([]);

    await result.notice?.undo?.();
    expect([bookmark("a")?.isFavorite, bookmark("c")?.isFavorite]).toEqual([false, true]);
  });

  test("archiving links to the Archive and can be undone", async () => {
    const result = run({ type: "archive-bookmarks", ids: ["a", "b"] });
    expect(bookmark("a")).toBeUndefined();
    expect(result.notice?.message).toBe("bulkActions_archivedOther[2]");
    expect(result.notice?.link).toEqual({ label: "bulkActions_viewArchive", to: "/archive" });

    await result.notice?.undo?.();
    expect([bookmark("a")?.collectionId, bookmark("b")?.collectionId]).toEqual(["reading", "reading"]);
  });

  test("trashing links to the Trash and undo puts each bookmark back in its own collection", async () => {
    const result = run({ type: "trash-bookmarks", ids: ["a", "c"] });
    expect(bookmark("c")).toBeUndefined();
    expect(result.notice?.message).toBe("bulkActions_trashedOther[2]");
    expect(result.notice?.link?.to).toBe("/trash");

    await result.notice?.undo?.();
    expect([bookmark("a")?.collectionId, bookmark("c")?.collectionId]).toEqual(["reading", "projects"]);
  });

  test("bookmarks that are gone by the time of the drop do nothing", () => {
    expect(run({ type: "move-bookmarks", ids: ["gone"], collectionId: "projects", collectionName: "Projects" })).toEqual({
      changed: false,
      notice: null,
      landedIds: [],
      landedCollectionId: null,
    });
  });
});

describe("tab drops", () => {
  const newTab = { id: 1, title: "New", url: "https://example.com/new", favIconUrl: "" };
  const noDuplicates = { tabIds: [], collectionIds: [], firstBookmarkId: null };

  test("saving a tab creates a bookmark, keeps the tab and can be undone into the trash", async () => {
    const result = run({ type: "save-tabs", tabs: [newTab], collectionId: "projects", collectionName: "Projects", duplicates: noDuplicates });
    const [savedId] = result.landedIds;
    expect(bookmark(savedId)?.url).toBe("https://example.com/new");
    expect(bookmark(savedId)?.collectionId).toBe("projects");
    expect(result.landedCollectionId).toBe("projects");
    expect(result.notice?.message).toBe("dragNotice_savedTab[Projects]");
    expect(tabsCalls.setHighlightedTabs).not.toHaveBeenCalled();

    await result.notice?.undo?.();
    expect(bookmark(savedId)).toBeUndefined();
    expect(app.useBookmarksStore.getState().trashedBookmarks.map((trashed) => trashed.id)).toEqual([savedId]);
  });

  test("saving a group with tabs already saved reports both and points at the existing bookmark", () => {
    const result = run({
      type: "save-tabs",
      tabs: [newTab, { ...newTab, id: 2, url: "https://example.com/two" }],
      collectionId: "reading",
      collectionName: "Reading",
      duplicates: { tabIds: [3], collectionIds: ["projects"], firstBookmarkId: "c" },
    });
    expect(result.landedIds.length).toBe(2);
    expect(result.notice?.message).toBe("dragNotice_savedTabsWithDuplicates[2,Reading,1]");
    expect(tabsCalls.setHighlightedTabs).toHaveBeenCalledWith([3]);
    expect(app.useBookmarksStore.getState().highlightedBookmarkId).toBe("c");
  });

  test("over the bookmark quota nothing is saved and no notice is shown", () => {
    usePlanStore.setState({
      limits: { max_bookmarks: 3, max_collections: -1, max_tags: -1, max_workspaces: -1, max_saved_groups: -1, trash_grace_days: 0 },
      usage: { bookmarks: 3, collections: 0, tags: 0, workspaces: 0, saved_groups: 0 },
    });
    const result = run({ type: "save-tabs", tabs: [newTab], collectionId: "reading", collectionName: "Reading", duplicates: noDuplicates });
    expect(result).toEqual({ changed: false, notice: null, landedIds: [], landedCollectionId: null });
    expect(app.useBookmarksStore.getState().bookmarks.size).toBe(3);
  });

  test("a tab that is already a bookmark is pointed at, not saved", () => {
    const result = run({ type: "show-duplicates", duplicates: { tabIds: [1], collectionIds: ["reading"], firstBookmarkId: "a" } });
    expect(result.changed).toBe(false);
    expect(result.notice).toEqual({ tone: "info", message: "workspaceVisibility_duplicateTab_one[1]" });
    expect(app.useBookmarksStore.getState().highlightedBookmarkId).toBe("a");
  });

  test("the Tabs page drops call the tabs and saved-groups stores as before", () => {
    run({ type: "move-tab-to-group", tabId: 4, groupId: 9 });
    expect(tabsCalls.moveTabsToGroup).toHaveBeenCalledWith([4], 9);
    run({ type: "ungroup-tab", tabId: 4 });
    expect(tabsCalls.ungroupSpecificTabs).toHaveBeenCalledWith([4]);
    run({ type: "add-tabs-to-saved-group", savedGroupId: "later", tabs: [newTab] });
    expect(groupsCalls.addTabToGroup).toHaveBeenCalledWith("later", { title: "New", url: "https://example.com/new", favicon: "" });
    run({ type: "save-tab-group", name: "Sprint", color: "blue", tabs: [newTab] });
    expect(groupsCalls.createGroup).toHaveBeenCalledWith("Sprint", "blue", true, "home");
    expect(groupsCalls.addTabToGroup).toHaveBeenLastCalledWith("saved-1", { title: "New", url: "https://example.com/new", favicon: "" });
  });

  test("an unavailable target reports it, and no action does nothing", () => {
    expect(run({ type: "target-unavailable" }).notice).toEqual({ tone: "error", message: "workspaceVisibility_targetUnavailable" });
    expect(run({ type: "none" })).toEqual({ changed: false, notice: null, landedIds: [], landedCollectionId: null });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/drop-execution.test.ts`
Expected: FAIL. `lib/drop-execution.ts` does not exist.

- [ ] **Step 3: Write the execution and its messages**

Create `lib/drop-execution.ts`:

```ts
import type { DropAction, DuplicateTabs } from "@/lib/drop-policy";
import { generateId } from "@/lib/id";
import type { Translate } from "@/lib/message-ref";
import type { Bookmark } from "@/lib/types";
import { reportingUndo, undoArchive, undoFavorite, undoMove, undoSaveTabs, undoTrash } from "@/lib/undo-actions";
import type { ActionNoticeContent } from "@/store/action-notice-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useGroupsStore } from "@/store/groups-store";
import { useTabsStore } from "@/store/tabs-store";
import { useWorkspaceStore } from "@/store/workspace-store";

/** What a drop did. */
export interface DropResult {
  /** Whether data changed. A dragged selection is cleared only then. */
  changed: boolean;
  /** The notice that reports the drop, or null when it needs none. */
  notice: ActionNoticeContent | null;
  /** Bookmarks to highlight where they landed. */
  landedIds: string[];
  /** The collection they landed in, or null. */
  landedCollectionId: string | null;
}

const NOTHING: DropResult = { changed: false, notice: null, landedIds: [], landedCollectionId: null };

/** Points at the bookmarks that already hold dragged tabs: the tabs, their collections and the first bookmark flash. */
function highlightDuplicates(duplicates: DuplicateTabs): void {
  if (duplicates.tabIds.length === 0) {
    return;
  }
  useTabsStore.getState().setHighlightedTabs(duplicates.tabIds);
  useWorkspaceStore.getState().setHighlightedCollectionIds(duplicates.collectionIds);
  useBookmarksStore.getState().setHighlightedBookmarkId(duplicates.firstBookmarkId);
}

function saveTabs(action: Extract<DropAction, { type: "save-tabs" }>, t: Translate): DropResult {
  const createdAt = new Date().toISOString();
  const created: Bookmark[] = action.tabs.map((tab) => ({
    id: generateId(),
    title: tab.title,
    url: tab.url,
    favicon: tab.favIconUrl || "",
    description: "",
    collectionId: action.collectionId,
    tags: [],
    createdAt,
    isFavorite: false,
    seq: 0,
  }));
  useBookmarksStore.getState().addBookmarks(created);
  highlightDuplicates(action.duplicates);
  // Over the bookmark quota nothing is written and the quota alert explains why.
  const active = useBookmarksStore.getState().bookmarks;
  const saved = created.filter((bookmark) => active.has(bookmark.id)).map((bookmark) => bookmark.id);
  if (saved.length === 0) {
    return NOTHING;
  }
  const skipped = action.duplicates.tabIds.length;
  const message = skipped > 0
    ? t("dragNotice_savedTabsWithDuplicates", [String(saved.length), action.collectionName, String(skipped)])
    : saved.length === 1
      ? t("dragNotice_savedTab", [action.collectionName])
      : t("dragNotice_savedTabs", [String(saved.length), action.collectionName]);
  return {
    changed: true,
    notice: { tone: "success", message, undo: reportingUndo(t, () => undoSaveTabs(saved)) },
    landedIds: saved,
    landedCollectionId: action.collectionId,
  };
}

/**
 * Carries out what the drop policy decided, through the same store actions
 * the rest of the dashboard uses, and describes the result: the notice to
 * show (with its undo) and the bookmarks to highlight where they landed.
 */
export function executeDrop(action: DropAction, t: Translate): DropResult {
  switch (action.type) {
    case "none":
      return NOTHING;
    case "target-unavailable":
      return { ...NOTHING, notice: { tone: "error", message: t("workspaceVisibility_targetUnavailable") } };
    case "move-bookmarks": {
      const store = useBookmarksStore.getState();
      const moved = action.ids.flatMap((id) => {
        const bookmark = store.bookmarks.get(id);
        return bookmark ? [{ id, fromCollectionId: bookmark.collectionId }] : [];
      });
      if (moved.length === 0) {
        return NOTHING;
      }
      store.updateBookmarks(moved.map((entry) => ({ id: entry.id, patch: { collectionId: action.collectionId } })));
      return {
        changed: true,
        notice: {
          tone: "success",
          message: moved.length === 1
            ? t("bulkActions_movedOne", [action.collectionName])
            : t("bulkActions_movedOther", [String(moved.length), action.collectionName]),
          undo: reportingUndo(t, () => undoMove(moved, action.collectionId)),
        },
        landedIds: moved.map((entry) => entry.id),
        landedCollectionId: action.collectionId,
      };
    }
    case "favorite-bookmarks": {
      const store = useBookmarksStore.getState();
      const favorited = action.ids.filter((id) => store.bookmarks.get(id)?.isFavorite === false);
      if (favorited.length === 0) {
        return NOTHING;
      }
      store.updateBookmarks(favorited.map((id) => ({ id, patch: { isFavorite: true } })));
      return {
        ...NOTHING,
        changed: true,
        notice: {
          tone: "success",
          message: favorited.length === 1
            ? t("dragNotice_favorited_one")
            : t("dragNotice_favorited_other", [String(favorited.length)]),
          undo: reportingUndo(t, () => undoFavorite(favorited)),
        },
      };
    }
    case "archive-bookmarks": {
      const ids = action.ids.filter((id) => useBookmarksStore.getState().bookmarks.has(id));
      if (ids.length === 0) {
        return NOTHING;
      }
      useBookmarksStore.getState().archiveBookmarks(ids);
      const link = { label: t("bulkActions_viewArchive"), to: "/archive" };
      return {
        ...NOTHING,
        changed: true,
        notice: {
          tone: "success",
          message: ids.length === 1 ? t("bulkActions_archivedOne") : t("bulkActions_archivedOther", [String(ids.length)]),
          link,
          undo: reportingUndo(t, () => undoArchive(ids)),
        },
      };
    }
    case "trash-bookmarks": {
      const store = useBookmarksStore.getState();
      const origins = action.ids.flatMap((id) => {
        const bookmark = store.bookmarks.get(id);
        return bookmark ? [{ id, collectionId: bookmark.collectionId }] : [];
      });
      if (origins.length === 0) {
        return NOTHING;
      }
      store.trashBookmarks(origins.map((origin) => origin.id));
      return {
        ...NOTHING,
        changed: true,
        notice: {
          tone: "success",
          message: origins.length === 1 ? t("bulkActions_trashedOne") : t("bulkActions_trashedOther", [String(origins.length)]),
          link: { label: t("bulkActions_viewTrash"), to: "/trash" },
          undo: reportingUndo(t, () => undoTrash(origins)),
        },
      };
    }
    case "save-tabs":
      return saveTabs(action, t);
    case "show-duplicates": {
      highlightDuplicates(action.duplicates);
      const count = action.duplicates.tabIds.length;
      return {
        ...NOTHING,
        notice: {
          tone: "info",
          message: t(count === 1 ? "workspaceVisibility_duplicateTab_one" : "workspaceVisibility_duplicateTab_other", [String(count)]),
        },
      };
    }
    case "move-tab-to-group":
      void useTabsStore.getState().moveTabsToGroup([action.tabId], action.groupId);
      return { ...NOTHING, changed: true };
    case "add-tabs-to-saved-group": {
      const { addTabToGroup } = useGroupsStore.getState();
      for (const tab of action.tabs) {
        addTabToGroup(action.savedGroupId, { title: tab.title, url: tab.url, favicon: tab.favIconUrl || "" });
      }
      return { ...NOTHING, changed: true };
    }
    case "save-tab-group": {
      const { createGroup, addTabToGroup } = useGroupsStore.getState();
      const savedGroupId = createGroup(action.name, action.color, true, useWorkspaceStore.getState().activeWorkspaceId);
      for (const tab of action.tabs) {
        addTabToGroup(savedGroupId, { title: tab.title, url: tab.url, favicon: tab.favIconUrl || "" });
      }
      return { ...NOTHING, changed: true };
    }
    case "ungroup-tab":
      void useTabsStore.getState().ungroupSpecificTabs([action.tabId]);
      return { ...NOTHING, changed: true };
  }
}
```

In `public/_locales/en/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "actionNotice_undone": {
    "message": "Undone"
  },
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "dragNotice_favorited_one": {
    "message": "Added 1 bookmark to Favorites"
  },
  "dragNotice_favorited_other": {
    "message": "Added $1 bookmarks to Favorites",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragNotice_savedTab": {
    "message": "Saved to $1. The tab stays open.",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragNotice_savedTabs": {
    "message": "Saved $1 tabs to $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "dragNotice_savedTabsWithDuplicates": {
    "message": "Saved $1 to $2; $3 were already saved",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      },
      "3": {
        "content": "$3"
      }
    }
  },
  "actionNotice_undone": {
    "message": "Undone"
  },
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "actionNotice_undone": {
    "message": "已撤销"
  },
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "dragNotice_favorited_one": {
    "message": "已收藏 1 个书签"
  },
  "dragNotice_favorited_other": {
    "message": "已收藏 $1 个书签",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragNotice_savedTab": {
    "message": "已保存到 $1，标签页保持打开",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragNotice_savedTabs": {
    "message": "已将 $1 个标签页保存到 $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "dragNotice_savedTabsWithDuplicates": {
    "message": "已保存 $1 个到 $2，$3 个已保存过",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      },
      "3": {
        "content": "$3"
      }
    }
  },
  "actionNotice_undone": {
    "message": "已撤销"
  },
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/drop-execution.test.ts`
Expected: PASS, 11 tests.

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/drop-execution.ts public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/drop-execution.test.ts
git commit -m "feat(dnd): carry out drops and describe their results"
```

---

### Task 13: The provider

`TabsDndProvider` is rewritten around the policy. It keeps the drag in a ref for its handlers and in state for rendering; on every target change it asks `decideDrop` for the label, the highlight and the announcement; on release it asks again with fresh data, runs `executeDrop`, shows the notice, marks the landing and clears a dragged selection. The context gains `highlightedDropId`, and `overCollectionId` now comes only from the content list's targets, so hovering a sidebar row no longer lights up a shelf. `BookmarkDragData` loses `imageUrl` and `variant`, which only the old full-card preview used, and gains `getDragIds`.

**Files:**
- Rewrite: `components/dashboard/tabs-dnd-provider.tsx`
- Modify: `lib/drag-data.ts`, `components/dashboard/content/draggable-bookmark-card.tsx`, both `messages.json`
- Test: `test/tabs-dnd-provider.test.tsx` (real dnd-kit drags driven by mouse events), and the drag data literals in `test/drag-data.test.ts`, `test/drag-preview.test.tsx`, `test/drop-policy.test.ts`, `test/shelves-view.test.tsx`

**Interfaces:**
- Consumes: Tasks 1 to 12.
- Produces: `useTabsDndContext(): { activeData: DragData | null; overCollectionId: string | null; highlightedDropId: string | null }`; `BookmarkDragData { type; bookmarkId; title; url; favicon; getDragIds?: () => readonly string[] }`; the label keys listed in Task 3 and `dragAnnounce_picked_one|_other`, `dragAnnounce_cancelled`.

- [ ] **Step 1: Write the failing tests**

In `test/drag-data.test.ts`, replace:

```ts
  test("accepts the three drags of the dashboard", () => {
    expect(isDragData({ type: "tab", tabId: 1, fromGroupId: -1, title: "", url: "", favIconUrl: "" })).toBe(true);
    expect(isDragData({ type: "tab-group", groupId: 1, groupName: "", groupColor: "blue", tabs: [] })).toBe(true);
    expect(isDragData({ type: "bookmark", bookmarkId: "a", title: "", url: "", favicon: "", imageUrl: "", variant: "grid" })).toBe(true);
  });

  test("rejects anything else", () => {
```

with:

```ts
  test("accepts the three drags of the dashboard", () => {
    expect(isDragData({ type: "tab", tabId: 1, fromGroupId: -1, title: "", url: "", favIconUrl: "" })).toBe(true);
    expect(isDragData({ type: "tab-group", groupId: 1, groupName: "", groupColor: "blue", tabs: [] })).toBe(true);
    expect(isDragData({ type: "bookmark", bookmarkId: "a", title: "", url: "", favicon: "" })).toBe(true);
  });

  test("rejects anything else", () => {
```

In `test/drag-preview.test.tsx`, replace:

```tsx
      title: "Article",
      url: "https://www.example.com/a",
      favicon: "https://example.com/icon.png",
      imageUrl: "",
      variant: "grid",
    }, translateKey)).toEqual({ title: "Article", subtitle: "example.com", favicon: "https://example.com/icon.png", groupColor: null });
    expect(preview.dragPreviewContent({
      type: "tab",
```

with:

```tsx
      title: "Article",
      url: "https://www.example.com/a",
      favicon: "https://example.com/icon.png",
    }, translateKey)).toEqual({ title: "Article", subtitle: "example.com", favicon: "https://example.com/icon.png", groupColor: null });
    expect(preview.dragPreviewContent({
      type: "tab",
```

In `test/drop-policy.test.ts`, replace:

```ts
  };
}

const bookmarkDrag: BookmarkDragData = {
  type: "bookmark",
  bookmarkId: "a",
  title: "a",
  url: "https://example.com/a",
  favicon: "",
  imageUrl: "",
  variant: "grid",
};

function tabDrag(overrides: Partial<TabDragData> = {}): TabDragData {
  return { type: "tab", tabId: 1, fromGroupId: -1, title: "New", url: "https://example.com/new", favIconUrl: "", ...overrides };
```

with:

```ts
  };
}

const bookmarkDrag: BookmarkDragData = { type: "bookmark", bookmarkId: "a", title: "a", url: "https://example.com/a", favicon: "" };

function tabDrag(overrides: Partial<TabDragData> = {}): TabDragData {
  return { type: "tab", tabId: 1, fromGroupId: -1, title: "New", url: "https://example.com/new", favIconUrl: "", ...overrides };
```

In `test/shelves-view.test.tsx`, replace:

```tsx
  title: "i1",
  url: "https://example.com/i1",
  favicon: "",
  imageUrl: "",
  variant: "grid",
};

beforeAll(async () => {
```

with:

```tsx
  title: "i1",
  url: "https://example.com/i1",
  favicon: "",
};

beforeAll(async () => {
```

Create `test/tabs-dnd-provider.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { BookmarkDragData } from "@/lib/drag-data";
import { contentCollectionDropId, sidebarNavDropId } from "@/lib/drop-ids";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
let app: AppModules;
let dnd: typeof import("@/components/dashboard/tabs-dnd-provider");
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let useDragFeedbackStore: typeof import("@/store/drag-feedback-store").useDragFeedbackStore;
let useActionNoticeStore: typeof import("@/store/action-notice-store").useActionNoticeStore;
let view: RenderResult | null = null;

const SHELF = contentCollectionDropId("projects", "row-0");
const ARCHIVE = sidebarNavDropId("archive");
const RECTS: Record<string, { left: number; top: number; width: number; height: number }> = {
  card: { left: 0, top: 0, width: 200, height: 80 },
  [SHELF]: { left: 300, top: 0, width: 400, height: 80 },
  [ARCHIVE]: { left: 0, top: 300, width: 200, height: 32 },
};

/** happy-dom has no layout: every element measures where this test says it is. */
function placeAt(element: HTMLElement | null, key: string): void {
  const box = RECTS[key];
  if (!element || !box) {
    return;
  }
  element.getBoundingClientRect = () => DOMRect.fromRect({ x: box.left, y: box.top, width: box.width, height: box.height });
}

function Card({ selectionIds }: { selectionIds: readonly string[] }) {
  const data: BookmarkDragData = {
    type: "bookmark",
    bookmarkId: "a",
    title: "Alpha",
    url: "https://example.com/a",
    favicon: "",
    getDragIds: () => (useSelectionStore.getState().selectedIds.has("a") ? selectionIds : ["a"]),
  };
  const { setNodeRef, listeners, attributes } = useDraggable({ id: "bookmark-a", data });
  return createElement("div", {
    ref: (node: HTMLElement | null) => {
      setNodeRef(node);
      placeAt(node, "card");
    },
    "data-card": "",
    ...listeners,
    ...attributes,
  }, "Alpha");
}

function Target({ id }: { id: string }) {
  const { setNodeRef } = useDroppable({ id });
  return createElement("div", {
    ref: (node: HTMLElement | null) => {
      setNodeRef(node);
      placeAt(node, id);
    },
    "data-target": id,
  });
}

function Probe() {
  const context = dnd.useTabsDndContext();
  return createElement("output", {
    "data-over": context.overCollectionId ?? "",
    "data-highlight": context.highlightedDropId ?? "",
    "data-active": context.activeData?.type ?? "",
  });
}

function renderBoard(selectionIds: readonly string[] = ["a"]): void {
  const children: ReactNode[] = [
    createElement(Card, { key: "card", selectionIds }),
    createElement(Target, { key: "shelf", id: SHELF }),
    createElement(Target, { key: "archive", id: ARCHIVE }),
    createElement(Probe, { key: "probe" }),
  ];
  view = render(app, createElement(MemoryRouter, null, createElement(dnd.TabsDndProvider, null, ...children)));
}

async function press(x: number, y: number): Promise<void> {
  await act(async () => {
    getBySelector("[data-card]").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
  });
}

async function moveTo(x: number, y: number): Promise<void> {
  await act(async () => {
    document.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  });
  await wait(20);
}

/** The first move past 5px starts the drag; dnd-kit measures the drop targets after that. */
async function startDrag(): Promise<void> {
  await press(10, 10);
  await moveTo(40, 30);
}

async function release(x: number, y: number): Promise<void> {
  await act(async () => {
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
  });
  await wait(20);
}

const probe = () => getBySelector("output");
const label = () => document.querySelector("[data-drag-label]")?.textContent ?? null;
const bookmark = (id: string) => app.useBookmarksStore.getState().bookmarks.get(id);

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ useDragFeedbackStore } = await import("@/store/drag-feedback-store"));
  ({ useActionNoticeStore } = await import("@/store/action-notice-store"));
  dnd = await importFresh<typeof import("@/components/dashboard/tabs-dnd-provider")>("components/dashboard/tabs-dnd-provider.tsx");
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  const bookmarks = [makeBookmark("a", { collectionId: "reading" }), makeBookmark("b", { collectionId: "reading" })];
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [
      makeCollection("reading", "home", { name: "Reading", isDefault: true }),
      makeCollection("projects", "home", { name: "Projects", position: 1 }),
    ],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(bookmarks),
    countsByCollection: countsByCollection(bookmarks),
    archivedBookmarks: [],
    _archivedLoaded: true,
  });
  act(() => {
    useSelectionStore.getState().clear();
    useActionNoticeStore.getState().dismiss();
    useDragFeedbackStore.getState().endDrag();
    useDragFeedbackStore.getState().markLanded([], null);
  });
});

describe("TabsDndProvider", () => {
  test("a press that moves less than 5px is not a drag", async () => {
    renderBoard();
    await press(10, 10);
    await moveTo(13, 12);
    expect(probe().getAttribute("data-active")).toBe("");
    await release(13, 12);
  });

  test("dragging a card over a shelf labels and highlights the move, and releasing does it", async () => {
    renderBoard();
    await startDrag();
    expect(probe().getAttribute("data-active")).toBe("bookmark");
    expect(useDragFeedbackStore.getState().draggedIds.has("a")).toBe(true);
    expect(label()).toBe("dragLabel_cancel");

    await moveTo(320, 20);
    expect(label()).toBe("dragLabel_move_one[Projects]");
    expect(probe().getAttribute("data-over")).toBe("projects");
    expect(probe().getAttribute("data-highlight")).toBe(SHELF);

    await release(320, 20);
    expect(bookmark("a")?.collectionId).toBe("projects");
    expect(probe().getAttribute("data-active")).toBe("");
    expect(useDragFeedbackStore.getState().dragging).toBe(false);
    expect(useDragFeedbackStore.getState().landedIds.has("a")).toBe(true);
    expect(useActionNoticeStore.getState().notice?.message).toBe("bulkActions_movedOne[Projects]");
    expect(useActionNoticeStore.getState().notice?.undo).toBeDefined();
  });

  test("a selected card carries the selection; a successful drop clears it", async () => {
    act(() => {
      useSelectionStore.getState().setMany(["a", "b"], true);
    });
    renderBoard(["a", "b"]);
    await startDrag();
    await moveTo(20, 310);
    expect(label()).toBe("dragLabel_archive_other[2]");
    expect(getBySelector("[data-drag-count]").textContent).toBe("2");

    await release(20, 310);
    expect(app.useBookmarksStore.getState().bookmarks.size).toBe(0);
    expect(useSelectionStore.getState().selectedIds.size).toBe(0);
    expect(useActionNoticeStore.getState().notice?.message).toBe("bulkActions_archivedOther[2]");
  });

  test("releasing on empty space changes nothing and keeps the selection", async () => {
    act(() => {
      useSelectionStore.getState().setMany(["a"], true);
    });
    renderBoard();
    await startDrag();
    await moveTo(320, 20);
    await moveTo(900, 600);
    expect(label()).toBe("dragLabel_cancel");
    expect(probe().getAttribute("data-highlight")).toBe("");

    await release(900, 600);
    expect(bookmark("a")?.collectionId).toBe("reading");
    expect(useSelectionStore.getState().selectedIds.has("a")).toBe(true);
    expect(useActionNoticeStore.getState().notice).toBeNull();
  });

  test("Esc cancels the drag over a target and keeps the selection", async () => {
    act(() => {
      useSelectionStore.getState().setMany(["a"], true);
    });
    renderBoard();
    await startDrag();
    await moveTo(320, 20);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape", code: "Escape" }));
    });
    await wait(20);
    expect(probe().getAttribute("data-active")).toBe("");
    expect(useDragFeedbackStore.getState().dragging).toBe(false);
    expect(bookmark("a")?.collectionId).toBe("reading");
    expect(useSelectionStore.getState().selectedIds.has("a")).toBe(true);
  });

  test("a shelf the bookmark is already in is labelled but neither highlighted nor dropped on", async () => {
    app.useBookmarksStore.setState({ bookmarks: bookmarkMap([makeBookmark("a", { collectionId: "projects" })]) });
    renderBoard();
    await startDrag();
    await moveTo(320, 20);
    expect(label()).toBe("dragLabel_alreadyIn[Projects]");
    expect(probe().getAttribute("data-highlight")).toBe("");
    expect(probe().getAttribute("data-over")).toBe("");
    await release(320, 20);
    expect(useActionNoticeStore.getState().notice).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/tabs-dnd-provider.test.tsx test/drag-data.test.ts test/drag-preview.test.tsx test/drop-policy.test.ts test/shelves-view.test.tsx`
Expected: FAIL. The old provider shows no label and does not use the policy.

- [ ] **Step 3: Rewrite the provider and add the labels**

In `components/dashboard/content/draggable-bookmark-card.tsx`, replace:

```tsx
    title: bookmark.title,
    url: bookmark.url,
    favicon: bookmark.favicon,
    imageUrl: bookmark.imageUrl ?? "",
    variant,
  }), [bookmark.id, bookmark.title, bookmark.url, bookmark.favicon, bookmark.imageUrl, variant]);
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `bookmark-${bookmark.id}`,
    data: dragData,
```

with:

```tsx
    title: bookmark.title,
    url: bookmark.url,
    favicon: bookmark.favicon,
  }), [bookmark.id, bookmark.title, bookmark.url, bookmark.favicon]);
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `bookmark-${bookmark.id}`,
    data: dragData,
```

Replace the contents of `components/dashboard/tabs-dnd-provider.tsx` with:

```tsx
import * as React from "react";
import {
  DndContext,
  DragOverlay,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type Modifiers,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { ActionNotice } from "@/components/dashboard/action-notice";
import { DragPreview, dragPreviewContent, type DragPreviewContent } from "@/components/dashboard/drag-preview";
import { useTranslation } from "@/hooks/use-translation";
import { pointerCollision } from "@/lib/drag-collision";
import { isDragData, type DragData } from "@/lib/drag-data";
import { createDropAnimation, previewWidth, snapPreviewToPointer, type DropOutcome } from "@/lib/drag-overlay";
import {
  DashboardMouseSensor,
  DashboardTouchSensor,
  MOUSE_DRAG_CONSTRAINT,
  TOUCH_DRAG_CONSTRAINT,
} from "@/lib/drag-sensors";
import { executeDrop } from "@/lib/drop-execution";
import { isContentCollectionDropId, parseCollectionDropId } from "@/lib/drop-ids";
import { decideDrop, type DropDecision, type DropSnapshot } from "@/lib/drop-policy";
import { translateMessage } from "@/lib/message-ref";
import { useActionNoticeStore } from "@/store/action-notice-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { useGroupsStore } from "@/store/groups-store";
import { useSelectionStore } from "@/store/selection-store";
import { useTabsStore } from "@/store/tabs-store";
import { useWorkspaceStore } from "@/store/workspace-store";

interface TabsDndContextValue {
  activeData: DragData | null;
  /**
   * The collection whose shelf is highlighted: the one under the pointer in
   * the content list, while releasing there would change data. A shelf is
   * several drop targets (its header and each row), so they share this value
   * to light up as one band.
   */
  overCollectionId: string | null;
  /** The drop target under the pointer while releasing there would change data. Only it is highlighted. */
  highlightedDropId: string | null;
}

const TabsDndCtx = React.createContext<TabsDndContextValue>({
  activeData: null,
  overCollectionId: null,
  highlightedDropId: null,
});

export function useTabsDndContext() {
  return React.useContext(TabsDndCtx);
}

/** The drag in progress, as it was when it started. */
interface ActiveDrag {
  data: DragData;
  /** The bookmarks the drag carries; empty for a tab or a tab group. */
  bookmarkIds: string[];
  /** It started on a selected card, so it carries the selection; a successful drop clears the selection. */
  fromSelection: boolean;
  preview: DragPreviewContent;
  previewWidth: number;
}

const OVERLAY_MODIFIERS: Modifiers = [snapPreviewToPointer];

/** Everything the drop policy reads, as it is now. */
function currentSnapshot(): DropSnapshot {
  const workspace = useWorkspaceStore.getState();
  const tabs = useTabsStore.getState();
  return {
    bookmarks: useBookmarksStore.getState().bookmarks,
    activeWorkspaceId: workspace.activeWorkspaceId,
    workspaces: workspace.workspaces,
    collections: workspace.collections,
    savedGroups: useGroupsStore.getState().groups,
    tabGroupTitles: new Map(tabs.tabGroups.map((group) => [group.id, tabs.fullTitles[group.id] ?? group.title])),
  };
}

function dropIdOf(id: UniqueIdentifier | undefined): string | null {
  return id === undefined ? null : String(id);
}

/** The bookmarks a drag carries: the card's own, or the whole selection when it started on a selected card. */
function carriedBookmarkIds(data: DragData): string[] {
  if (data.type !== "bookmark") {
    return [];
  }
  const ids = data.getDragIds?.() ?? [];
  return ids.length > 0 ? [...ids] : [data.bookmarkId];
}

/**
 * The one drag-and-drop context of the dashboard. Every drag goes through the
 * drop policy: while the pointer moves between targets it decides the label
 * and the highlight, and on release it decides again with fresh data and the
 * result is carried out, reported and, where possible, made undoable.
 */
export function TabsDndProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const showNotice = useActionNoticeStore((s) => s.show);
  const [drag, setDrag] = React.useState<ActiveDrag | null>(null);
  const [decision, setDecision] = React.useState<DropDecision | null>(null);
  const [overDropId, setOverDropId] = React.useState<string | null>(null);
  // Handlers and the drop animation read these synchronously, before React re-renders.
  const dragRef = React.useRef<ActiveDrag | null>(null);
  const outcomeRef = React.useRef<DropOutcome>("returned");

  const sensors = useSensors(
    useSensor(DashboardMouseSensor, { activationConstraint: MOUSE_DRAG_CONSTRAINT }),
    useSensor(DashboardTouchSensor, { activationConstraint: TOUCH_DRAG_CONSTRAINT }),
  );

  const dropAnimation = React.useMemo(() => createDropAnimation(() => outcomeRef.current), []);

  const finishDrag = () => {
    dragRef.current = null;
    setDrag(null);
    setDecision(null);
    setOverDropId(null);
    useDragFeedbackStore.getState().endDrag();
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current;
    if (!isDragData(data)) {
      return;
    }
    const bookmarkIds = carriedBookmarkIds(data);
    const next: ActiveDrag = {
      data,
      bookmarkIds,
      fromSelection: data.type === "bookmark" && useSelectionStore.getState().selectedIds.has(data.bookmarkId),
      preview: dragPreviewContent(data, t),
      previewWidth: previewWidth(event.active.rect.current.initial?.width ?? 0),
    };
    dragRef.current = next;
    outcomeRef.current = "returned";
    setDrag(next);
    setDecision(decideDrop(data, bookmarkIds, null, currentSnapshot()));
    setOverDropId(null);
    useDragFeedbackStore.getState().startDrag(bookmarkIds, data.type === "bookmark" ? data.bookmarkId : null);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const current = dragRef.current;
    if (!current) {
      return;
    }
    const dropId = dropIdOf(event.over?.id);
    const next = decideDrop(current.data, current.bookmarkIds, dropId, currentSnapshot());
    outcomeRef.current = next.executable ? "landed" : "returned";
    setDecision(next);
    setOverDropId(dropId);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const current = dragRef.current;
    finishDrag();
    if (!current) {
      return;
    }
    // Decide again: the library may have changed since the pointer reached the target.
    const final = decideDrop(current.data, current.bookmarkIds, dropIdOf(event.over?.id), currentSnapshot());
    outcomeRef.current = final.executable ? "landed" : "returned";
    const result = executeDrop(final.action, t);
    if (result.notice) {
      showNotice(result.notice);
    }
    if (result.landedIds.length > 0) {
      useDragFeedbackStore.getState().markLanded(result.landedIds, result.landedCollectionId);
    }
    if (result.changed && current.fromSelection) {
      useSelectionStore.getState().clear();
    }
  };

  const handleDragCancel = () => {
    outcomeRef.current = "returned";
    finishDrag();
  };

  // Screen readers hear the same label the pointer shows; the notice reports the result.
  const announcements = React.useMemo<Announcements>(() => ({
    onDragStart({ active }) {
      const data = active.data.current;
      if (!isDragData(data)) {
        return undefined;
      }
      const count = dragRef.current?.bookmarkIds.length ?? carriedBookmarkIds(data).length;
      return count > 1
        ? t("dragAnnounce_picked_other", [String(count)])
        : t("dragAnnounce_picked_one", [dragPreviewContent(data, t).title]);
    },
    onDragOver({ active, over }) {
      const data = active.data.current;
      if (!isDragData(data)) {
        return undefined;
      }
      const bookmarkIds = dragRef.current?.bookmarkIds ?? carriedBookmarkIds(data);
      return translateMessage(t, decideDrop(data, bookmarkIds, dropIdOf(over?.id), currentSnapshot()).label);
    },
    onDragEnd() {
      return undefined;
    },
    onDragCancel() {
      return t("dragAnnounce_cancelled");
    },
  }), [t]);

  const highlightedDropId = decision?.executable ? overDropId : null;
  const overCollectionId = highlightedDropId !== null && isContentCollectionDropId(highlightedDropId)
    ? parseCollectionDropId(highlightedDropId)
    : null;
  const activeData = drag?.data ?? null;
  const contextValue = React.useMemo(
    () => ({ activeData, overCollectionId, highlightedDropId }),
    [activeData, overCollectionId, highlightedDropId],
  );

  return (
    <TabsDndCtx.Provider value={contextValue}>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerCollision}
        accessibility={{ announcements }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <ActionNotice />
        {children}
        <DragOverlay dropAnimation={dropAnimation} modifiers={OVERLAY_MODIFIERS}>
          {drag && (
            <DragPreview
              content={drag.preview}
              count={drag.data.type === "bookmark" ? drag.bookmarkIds.length : 1}
              label={decision ? translateMessage(t, decision.label) : ""}
              executable={decision?.executable ?? false}
              width={drag.previewWidth}
            />
          )}
        </DragOverlay>
      </DndContext>
    </TabsDndCtx.Provider>
  );
}
```

In `lib/drag-data.ts`, replace:

```ts
import type { TabGroupColor } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";
import type { BookmarkViewMode } from "@/lib/view-preferences";

/** An open browser tab being dragged. */
export interface TabDragData {
```

with:

```ts
import type { TabGroupColor } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";

/** An open browser tab being dragged. */
export interface TabDragData {
```

In `lib/drag-data.ts`, replace:

```ts
  title: string;
  url: string;
  favicon: string;
  imageUrl: string;
  variant: BookmarkViewMode;
}

/** Everything the dashboard lets the user drag. */
```

with:

```ts
  title: string;
  url: string;
  favicon: string;
  /**
   * Every bookmark this drag carries, in view order: the whole selection when
   * the card is selected, otherwise just this one. Read once, when the drag starts.
   */
  getDragIds?: () => readonly string[];
}

/** Everything the dashboard lets the user drag. */
```

In `public/_locales/en/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "dragNotice_favorited_one": {
    "message": "Added 1 bookmark to Favorites"
  },
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "dragLabel_cancel": {
    "message": "Release to cancel"
  },
  "dragLabel_alreadyIn": {
    "message": "Already in $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_move_one": {
    "message": "Move to $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_move_other": {
    "message": "Move $1 to $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "dragLabel_favorite_one": {
    "message": "Add to Favorites"
  },
  "dragLabel_favorite_other": {
    "message": "Add $1 to Favorites",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_alreadyFavorite": {
    "message": "Already in Favorites"
  },
  "dragLabel_archive_one": {
    "message": "Archive"
  },
  "dragLabel_archive_other": {
    "message": "Archive $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_trash_one": {
    "message": "Move to Trash"
  },
  "dragLabel_trash_other": {
    "message": "Move $1 to Trash",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_saveTab": {
    "message": "Save to $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_saveTabs_one": {
    "message": "Save 1 tab to $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_saveTabs_other": {
    "message": "Save $1 tabs to $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "dragLabel_alreadySaved": {
    "message": "Already saved"
  },
  "dragLabel_moveToGroup": {
    "message": "Move into group $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_moveToUnnamedGroup": {
    "message": "Move into this group"
  },
  "dragLabel_addToSavedGroup": {
    "message": "Add to tab group $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_saveGroup": {
    "message": "Save as a tab group"
  },
  "dragLabel_ungroup": {
    "message": "Remove from group"
  },
  "dragAnnounce_picked_one": {
    "message": "Picked up $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragAnnounce_picked_other": {
    "message": "Picked up $1 bookmarks",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragAnnounce_cancelled": {
    "message": "Drag cancelled"
  },
  "dragNotice_favorited_one": {
    "message": "Added 1 bookmark to Favorites"
  },
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "dragNotice_favorited_one": {
    "message": "已收藏 1 个书签"
  },
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "dragLabel_cancel": {
    "message": "松开取消"
  },
  "dragLabel_alreadyIn": {
    "message": "已在「$1」",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_move_one": {
    "message": "移动到「$1」",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_move_other": {
    "message": "移动 $1 个到「$2」",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "dragLabel_favorite_one": {
    "message": "加入收藏"
  },
  "dragLabel_favorite_other": {
    "message": "收藏 $1 个",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_alreadyFavorite": {
    "message": "已在收藏"
  },
  "dragLabel_archive_one": {
    "message": "归档"
  },
  "dragLabel_archive_other": {
    "message": "归档 $1 个",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_trash_one": {
    "message": "移到回收站"
  },
  "dragLabel_trash_other": {
    "message": "将 $1 个移到回收站",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_saveTab": {
    "message": "保存到「$1」",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_saveTabs_one": {
    "message": "保存 1 个标签页到「$1」",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_saveTabs_other": {
    "message": "保存 $1 个标签页到「$2」",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "dragLabel_alreadySaved": {
    "message": "已保存过"
  },
  "dragLabel_moveToGroup": {
    "message": "移入分组「$1」",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_moveToUnnamedGroup": {
    "message": "移入此分组"
  },
  "dragLabel_addToSavedGroup": {
    "message": "添加到标签页组「$1」",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragLabel_saveGroup": {
    "message": "保存为标签页组"
  },
  "dragLabel_ungroup": {
    "message": "移出分组"
  },
  "dragAnnounce_picked_one": {
    "message": "已拿起 $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragAnnounce_picked_other": {
    "message": "已拿起 $1 个书签",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "dragAnnounce_cancelled": {
    "message": "已取消拖动"
  },
  "dragNotice_favorited_one": {
    "message": "已收藏 1 个书签"
  },
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/tabs-dnd-provider.test.tsx test/drag-data.test.ts test/drag-preview.test.tsx test/drop-policy.test.ts test/shelves-view.test.tsx test/sidebar-pinned-nav.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/content/draggable-bookmark-card.tsx components/dashboard/tabs-dnd-provider.tsx lib/drag-data.ts public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/drag-data.test.ts test/drag-preview.test.tsx test/drop-policy.test.ts test/shelves-view.test.tsx test/tabs-dnd-provider.test.tsx
git commit -m "feat(dnd): run every drag through the drop policy"
```

---

### Task 14: Draggable cards carry the selection

**Files:**
- Rewrite: `components/dashboard/content/draggable-bookmark-card.tsx`
- Modify: `components/dashboard/favorites-content.tsx`
- Test: `test/draggable-bookmark-card.test.tsx`, `test/favorites-content.test.tsx`

**Interfaces:**
- Consumes: `useSelectionOrders` (`viewOrder`), `useSelectionStore`, `BookmarkDragData.getDragIds` (Task 13), the card's `dragSource` state (Task 10).
- Produces: `DraggableBookmarkCard` with the same props as before; its drag data's `getDragIds()` returns the selection in view order when the card is selected and `[bookmark.id]` otherwise. Favorites cards are wrapped in it.

- [ ] **Step 1: Write the failing tests**

Create `test/draggable-bookmark-card.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
let app: AppModules;
let TabsDndProvider: typeof import("@/components/dashboard/tabs-dnd-provider").TabsDndProvider;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let DraggableBookmarkCard: typeof import("@/components/dashboard/content/draggable-bookmark-card").DraggableBookmarkCard;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let useDragFeedbackStore: typeof import("@/store/drag-feedback-store").useDragFeedbackStore;
let view: RenderResult | null = null;

/** The view's order: c, a, b. Only a and c are on screen. */
const VIEW_ORDER = ["c", "a", "b"];
const library = ["a", "b", "c"].map((id) => makeBookmark(id, { collectionId: "reading", title: id.toUpperCase() }));

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ useDragFeedbackStore } = await import("@/store/drag-feedback-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ TabsDndProvider } = await importFresh<typeof import("@/components/dashboard/tabs-dnd-provider")>("components/dashboard/tabs-dnd-provider.tsx"));
  ({ DraggableBookmarkCard } = await importFresh<typeof import("@/components/dashboard/content/draggable-bookmark-card")>(
    "components/dashboard/content/draggable-bookmark-card.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { name: "Reading", isDefault: true })],
  });
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(library), countsByCollection: countsByCollection(library) });
  act(() => {
    useSelectionStore.getState().clear();
    useDragFeedbackStore.getState().endDrag();
  });
  const cards = ["a", "c"].map((id) => {
    const bookmark = library.find((candidate) => candidate.id === id);
    return bookmark
      ? createElement(DraggableBookmarkCard, { key: id, bookmark, variant: "grid", compact: false, isHighlighted: false })
      : null;
  });
  view = render(app, createElement(
    MemoryRouter,
    null,
    createElement(TabsDndProvider, null, createElement(SelectionOrdersProvider, { viewOrder: VIEW_ORDER, onScreenOrder: ["c", "a"], children: cards })),
  ));
});

const card = (id: string) => getBySelector(`[data-bookmark-id="${id}"]`);

/** Presses card `id` and moves 30px: a drag starts once the pointer has moved 5px. */
async function startDragOn(id: string): Promise<void> {
  await act(async () => {
    card(id).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 }));
  });
  await act(async () => {
    document.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX: 40, clientY: 30 }));
  });
  await wait(20);
}

async function endDrag(): Promise<void> {
  await act(async () => {
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0, clientX: 40, clientY: 30 }));
  });
  await wait(20);
}

describe("DraggableBookmarkCard", () => {
  test("a selected card carries the whole selection in view order, including bookmarks not on screen", async () => {
    act(() => {
      useSelectionStore.getState().setMany(["a", "b", "c"], true);
    });
    await startDragOn("a");
    expect([...useDragFeedbackStore.getState().draggedIds]).toEqual(["c", "a", "b"]);
    expect(useDragFeedbackStore.getState().sourceId).toBe("a");
    await endDrag();
  });

  test("an unselected card carries only itself and leaves the selection alone", async () => {
    act(() => {
      useSelectionStore.getState().setMany(["c"], true);
    });
    await startDragOn("a");
    expect([...useDragFeedbackStore.getState().draggedIds]).toEqual(["a"]);
    await endDrag();
    expect([...useSelectionStore.getState().selectedIds]).toEqual(["c"]);
  });

  test("the carried cards stay in place, faded, with no outline in their place", async () => {
    act(() => {
      useSelectionStore.getState().setMany(["a", "c"], true);
    });
    await startDragOn("a");
    expect(card("a").className).toContain("opacity-40");
    expect(card("c").className).toContain("opacity-40");
    expect(document.querySelector(".border-dashed")).toBeNull();
    await endDrag();
    expect(card("a").className).not.toContain("opacity-40");
  });
});
```

In `test/favorites-content.test.tsx`, replace:

```tsx
  expect(useContentSummaryStore.getState().visibleCount).toBe(0);
});
```

with:

```tsx
  expect(useContentSummaryStore.getState().visibleCount).toBe(0);
});

test("each favourite can be dragged, to a collection or to the sidebar", () => {
  renderPage();
  const draggables = Array.from(grid().children);
  expect(draggables).toHaveLength(3);
  for (const draggable of draggables) {
    expect(draggable.getAttribute("aria-roledescription")).toBe("draggable");
    expect(draggable.querySelector("[data-bookmark-id]")).not.toBeNull();
  }
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/draggable-bookmark-card.test.tsx test/favorites-content.test.tsx`
Expected: FAIL. A selected card still drags alone, the source is hidden behind a dashed outline, and Favorites cards are not draggable.

- [ ] **Step 3: Carry the selection and keep the source visible**

Replace the contents of `components/dashboard/content/draggable-bookmark-card.tsx` with:

```tsx
import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";
import type { BookmarkDragData } from "@/lib/drag-data";
import type { Bookmark } from "@/lib/types";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { useSelectionStore } from "@/store/selection-store";

interface DraggableBookmarkCardProps {
  bookmark: Bookmark;
  variant: BookmarkViewMode;
  compact: boolean;
  isHighlighted: boolean;
}

/**
 * A card that can be dragged to a collection or to the sidebar. Dragging a
 * selected card carries the whole selection, in view order, including
 * bookmarks outside the preview; dragging an unselected card carries only it.
 * The card stays in place and shows itself as carried (BookmarkCard reads
 * the drag feedback store).
 */
export const DraggableBookmarkCard = React.memo(function DraggableBookmarkCard({
  bookmark,
  variant,
  compact,
  isHighlighted,
}: DraggableBookmarkCardProps) {
  const orders = useSelectionOrders();
  const bookmarkId = bookmark.id;
  const getDragIds = React.useCallback((): readonly string[] => {
    const selectedIds = useSelectionStore.getState().selectedIds;
    if (!orders || !selectedIds.has(bookmarkId)) {
      return [bookmarkId];
    }
    return orders.current.viewOrder.filter((id) => selectedIds.has(id));
  }, [orders, bookmarkId]);
  const dragData = React.useMemo<BookmarkDragData>(() => ({
    type: "bookmark",
    bookmarkId,
    title: bookmark.title,
    url: bookmark.url,
    favicon: bookmark.favicon,
    getDragIds,
  }), [bookmarkId, bookmark.title, bookmark.url, bookmark.favicon, getDragIds]);
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: `bookmark-${bookmarkId}`,
    data: dragData,
  });

  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className="relative h-full min-w-0">
      <BookmarkCard bookmark={bookmark} variant={variant} compact={compact} isHighlighted={isHighlighted} />
    </div>
  );
});
```

In `components/dashboard/favorites-content.tsx`, replace:

```tsx
import * as React from "react";
import { Heart } from "lucide-react";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import { BulkActionBar } from "@/components/dashboard/bulk-actions";
import { CONTENT_PADDING_BOTTOM, CONTENT_PADDING_TOP } from "@/components/dashboard/content/row-metrics";
import { ActiveFilterChips } from "@/components/dashboard/shared/active-filter-chips";
import { SelectionOrdersProvider } from "@/components/dashboard/shared/selection-orders";
```

with:

```tsx
import * as React from "react";
import { Heart } from "lucide-react";
import { BulkActionBar } from "@/components/dashboard/bulk-actions";
import { DraggableBookmarkCard } from "@/components/dashboard/content/draggable-bookmark-card";
import { CONTENT_PADDING_BOTTOM, CONTENT_PADDING_TOP } from "@/components/dashboard/content/row-metrics";
import { ActiveFilterChips } from "@/components/dashboard/shared/active-filter-chips";
import { SelectionOrdersProvider } from "@/components/dashboard/shared/selection-orders";
```

In `components/dashboard/favorites-content.tsx`, replace:

```tsx
              }
            >
              {favoriteBookmarks.map((bookmark) => (
                <BookmarkCard key={bookmark.id} bookmark={bookmark} variant={viewMode} compact={compact} />
              ))}
            </div>
          )}
```

with:

```tsx
              }
            >
              {favoriteBookmarks.map((bookmark) => (
                <DraggableBookmarkCard
                  key={bookmark.id}
                  bookmark={bookmark}
                  variant={viewMode}
                  compact={compact}
                  isHighlighted={false}
                />
              ))}
            </div>
          )}
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/draggable-bookmark-card.test.tsx test/favorites-content.test.tsx test/shelves-view.test.tsx test/bookmark-selection.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/content/draggable-bookmark-card.tsx components/dashboard/favorites-content.tsx test/draggable-bookmark-card.test.tsx test/favorites-content.test.tsx
git commit -m "feat(dnd): drag the whole selection from a selected card"
```

---

### Task 15: Sidebar drop targets

`DroppableZone` moves out of `sidebar/index.tsx` so it can be tested, and highlights from `highlightedDropId` instead of its own `isOver`. Plan 1's `SidebarNav` turns its Favorites, Archive and Trash rows into drop targets.

**Files:**
- Create: `components/dashboard/sidebar/droppable-zone.tsx`
- Rewrite: `components/dashboard/sidebar/sidebar-nav.tsx`
- Modify: `components/dashboard/sidebar/index.tsx`
- Test: `test/sidebar-drop-targets.test.tsx`

**Interfaces:**
- Consumes: `sidebarNavDropId`, `SidebarNavTarget` (Task 1); `useTabsDndContext().highlightedDropId` and `activeData` (Task 13).
- Produces: `SIDEBAR_DROP_HIGHLIGHT` (tint, inset outline, and `[&_a>svg:first-child]:text-selection` for the row's leading icon); `DroppableZone({ id, children })` with `data-drop-target={id}`; Favorites, Archive and Trash rows carry `data-drop-target="sidebar-nav-…"`. Plan 1's DOM contract (`nav[aria-label]`, `data-nav-item`, link order, 32px rows) is unchanged.

- [ ] **Step 1: Write the failing tests**

Create `test/sidebar-drop-targets.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import type { DragData } from "@/lib/drag-data";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";

interface DndState {
  activeData: DragData | null;
  overCollectionId: string | null;
  highlightedDropId: string | null;
}

const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let SidebarNav: typeof import("@/components/dashboard/sidebar/sidebar-nav").SidebarNav;
let DroppableZone: typeof import("@/components/dashboard/sidebar/droppable-zone").DroppableZone;
let view: RenderResult | null = null;
let dnd: DndState = { activeData: null, overCollectionId: null, highlightedDropId: null };

const bookmarkDrag: DragData = { type: "bookmark", bookmarkId: "a", title: "A", url: "https://example.com/a", favicon: "" };
const tabDrag: DragData = { type: "tab", tabId: 1, fromGroupId: -1, title: "Tab", url: "https://example.com/t", favIconUrl: "" };

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const realDnd = await import("@/components/dashboard/tabs-dnd-provider");
  await replacer.replace("@/components/dashboard/tabs-dnd-provider", { ...realDnd, useTabsDndContext: () => dnd });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ SidebarNav } = await importFresh<typeof import("@/components/dashboard/sidebar/sidebar-nav")>("components/dashboard/sidebar/sidebar-nav.tsx"));
  ({ DroppableZone } = await importFresh<typeof import("@/components/dashboard/sidebar/droppable-zone")>(
    "components/dashboard/sidebar/droppable-zone.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  dnd = { activeData: null, overCollectionId: null, highlightedDropId: null };
});

function renderSidebar(): void {
  view = render(app, createElement(
    MemoryRouter,
    null,
    createElement(
      SidebarProvider,
      null,
      createElement(SidebarNav),
      createElement(DroppableZone, { id: "sidebar-collection-reading", children: createElement("span", null, "Reading") }),
    ),
  ));
}

const target = (id: string) => getBySelector(`[data-drop-target="${id}"]`);
const icon = (href: string) => getBySelector(`[data-nav-item="${href}"] svg`);
const HIGHLIGHT = "shadow-[inset_0_0_0_1.5px_var(--selection)]";
const ICON_HIGHLIGHT = "[&_a>svg:first-child]:text-selection";

describe("sidebar drop targets", () => {
  test("Favorites, Archive and Trash take drops; Open Tabs does not", () => {
    renderSidebar();
    const ids = Array.from(document.querySelectorAll("nav [data-drop-target]")).map((element) => element.getAttribute("data-drop-target"));
    expect(ids).toEqual(["sidebar-nav-favorites", "sidebar-nav-archive", "sidebar-nav-trash"]);
    expect(getBySelector('[data-nav-item="/tabs"]').hasAttribute("data-drop-target")).toBe(false);
  });

  test("while a bookmark is dragged their icons use the selection colour; a tab drag leaves them alone", () => {
    dnd = { ...dnd, activeData: bookmarkDrag };
    renderSidebar();
    for (const href of ["/favorites", "/archive", "/trash"]) {
      expect(icon(href).getAttribute("class")).toContain("text-selection");
    }
    expect(icon("/tabs").getAttribute("class")).not.toContain("text-selection");

    view?.unmount();
    dnd = { ...dnd, activeData: tabDrag };
    renderSidebar();
    expect(icon("/trash").getAttribute("class")).not.toContain("text-selection");
  });

  test("only the target the policy highlights is highlighted", () => {
    dnd = { activeData: bookmarkDrag, overCollectionId: null, highlightedDropId: "sidebar-nav-archive" };
    renderSidebar();
    expect(target("sidebar-nav-archive").className).toContain(HIGHLIGHT);
    expect(target("sidebar-nav-trash").className).not.toContain(HIGHLIGHT);
    expect(target("sidebar-collection-reading").className).not.toContain(HIGHLIGHT);

    view?.unmount();
    dnd = { activeData: bookmarkDrag, overCollectionId: null, highlightedDropId: "sidebar-collection-reading" };
    renderSidebar();
    expect(target("sidebar-collection-reading").className).toContain(HIGHLIGHT);
    expect(target("sidebar-collection-reading").className).toContain(ICON_HIGHLIGHT);
    expect(target("sidebar-nav-archive").className).not.toContain(HIGHLIGHT);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/sidebar-drop-targets.test.tsx`
Expected: FAIL. `components/dashboard/sidebar/droppable-zone.tsx` does not exist.

- [ ] **Step 3: Extract the zone and make the navigation rows targets**

Create `components/dashboard/sidebar/droppable-zone.tsx`:

```tsx
import type * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { useTabsDndContext } from "@/components/dashboard/tabs-dnd-provider";
import { cn } from "@/lib/utils";

/**
 * The look of a sidebar drop target while releasing on it would change data:
 * a tint, an inset outline, and the row's leading icon in the selection colour.
 */
export const SIDEBAR_DROP_HIGHLIGHT =
  "bg-selection/[0.07] shadow-[inset_0_0_0_1.5px_var(--selection)] [&_a>svg:first-child]:text-selection";

interface DroppableZoneProps {
  id: string;
  children: React.ReactNode;
}

/**
 * A sidebar drop target: a collection row, All bookmarks, or the saved tab
 * groups. It is highlighted only while it is the target under the pointer and
 * the drop policy says releasing there would change data. It owns its drag
 * subscription, so the sidebar itself does not re-render during a drag.
 */
export function DroppableZone({ id, children }: DroppableZoneProps) {
  const { setNodeRef } = useDroppable({ id });
  const { highlightedDropId } = useTabsDndContext();
  return (
    <div
      ref={setNodeRef}
      data-drop-target={id}
      className={cn("rounded-md transition-colors duration-[120ms]", highlightedDropId === id && SIDEBAR_DROP_HIGHLIGHT)}
    >
      {children}
    </div>
  );
}
```

In `components/dashboard/sidebar/index.tsx`, replace:

```tsx
import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { useTabsDndContext } from "@/components/dashboard/tabs-dnd-provider";
import { Link, useLocation } from "react-router-dom";
import {
  Sidebar,
```

with:

```tsx
import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Sidebar,
```

In `components/dashboard/sidebar/index.tsx`, replace:

```tsx
import type { SyncStatus } from "@/lib/sync-engine";
import { QuotaCard } from "./quota-card";
import { UserProfile } from "./user-profile";
import { SidebarBody } from "./sidebar-body";
import { SidebarNav } from "./sidebar-nav";
import { useSettledHeight } from "@/hooks/use-settled-height";
```

with:

```tsx
import type { SyncStatus } from "@/lib/sync-engine";
import { QuotaCard } from "./quota-card";
import { UserProfile } from "./user-profile";
import { DroppableZone } from "./droppable-zone";
import { SidebarBody } from "./sidebar-body";
import { SidebarNav } from "./sidebar-nav";
import { useSettledHeight } from "@/hooks/use-settled-height";
```

In `components/dashboard/sidebar/index.tsx`, replace:

```tsx
import { getActiveWorkspaceCollections, isActiveWorkspace } from "@/lib/workspace-visibility";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";

// ---------------------------------------------------------------------------
// DroppableZone — generic drop target wrapper.
// Owns its own DnD subscriptions so BookmarksSidebar never re-renders on drag.
// ---------------------------------------------------------------------------
function DroppableZone({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const { activeData } = useTabsDndContext();

  const isAccepting = React.useMemo(() => {
    if (!activeData) { return false; }
    // Collection zones accept tabs, groups (to save all tabs), and bookmarks (to move/copy)
    if (id.startsWith("sidebar-collection-")) {
      return ["tab", "tab-group", "bookmark"].includes(activeData.type);
    }
    // Groups zone currently only accepts tab-groups to save them
    if (id === "sidebar-groups") {
      return activeData.type === "tab-group";
    }
    return false;
  }, [id, activeData]);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-md transition-all duration-200",
        isOver && isAccepting && "ring-1 ring-primary/40 bg-primary/5"
      )}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AddItemButton
```

with:

```tsx
import { getActiveWorkspaceCollections, isActiveWorkspace } from "@/lib/workspace-visibility";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";

// ---------------------------------------------------------------------------
// AddItemButton
```

Replace the contents of `components/dashboard/sidebar/sidebar-nav.tsx` with:

```tsx
import { useDroppable } from "@dnd-kit/core";
import { Link, useLocation } from "react-router-dom";
import { Archive, Heart, Monitor, Trash2, type LucideIcon } from "lucide-react";
import { useTabsDndContext } from "@/components/dashboard/tabs-dnd-provider";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useTranslation } from "@/hooks/use-translation";
import { sidebarNavDropId, type SidebarNavTarget } from "@/lib/drop-ids";
import { cn } from "@/lib/utils";
import { SIDEBAR_DROP_HIGHLIGHT } from "./droppable-zone";

interface NavItem {
  icon: LucideIcon;
  labelKey: string;
  href: string;
  /** Bookmarks can be dropped on this row; null when it is only a link. */
  dropTarget: SidebarNavTarget | null;
}

const NAV_ITEMS: readonly NavItem[] = [
  { icon: Monitor, labelKey: "sidebar_navOpenTabs", href: "/tabs", dropTarget: null },
  { icon: Heart, labelKey: "sidebar_navFavorites", href: "/favorites", dropTarget: "favorites" },
  { icon: Archive, labelKey: "sidebar_navArchive", href: "/archive", dropTarget: "archive" },
  { icon: Trash2, labelKey: "sidebar_navTrash", href: "/trash", dropTarget: "trash" },
];

interface NavRowProps {
  item: NavItem;
  active: boolean;
}

function NavLink({ item, active, accepting }: NavRowProps & { accepting: boolean }) {
  const { t } = useTranslation();
  return (
    <SidebarMenuButton asChild isActive={active} className="h-8">
      <Link to={item.href}>
        <item.icon className={cn("size-4 transition-colors duration-[120ms]", accepting && "text-selection")} />
        <span className="text-sm">{t(item.labelKey)}</span>
      </Link>
    </SidebarMenuButton>
  );
}

/**
 * Favorites, Archive and Trash take dropped bookmarks. While a bookmark is
 * dragged their icons turn to the selection colour, so they read as targets
 * from the start; the row under the pointer is highlighted when releasing
 * there would change data.
 */
function DroppableNavRow({ item, active, target }: NavRowProps & { target: SidebarNavTarget }) {
  const dropId = sidebarNavDropId(target);
  const { setNodeRef } = useDroppable({ id: dropId });
  const { activeData, highlightedDropId } = useTabsDndContext();
  return (
    <SidebarMenuItem
      ref={setNodeRef}
      data-nav-item={item.href}
      data-drop-target={dropId}
      className={cn("rounded-md transition-colors duration-[120ms]", highlightedDropId === dropId && SIDEBAR_DROP_HIGHLIGHT)}
    >
      <NavLink item={item} active={active} accepting={activeData?.type === "bookmark"} />
    </SidebarMenuItem>
  );
}

/** The four page links that stay below the sidebar's scrolling lists. */
export function SidebarNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  return (
    <nav aria-label={t("sidebar_navLabel")}>
      <SidebarMenu>
        {NAV_ITEMS.map((item) => (
          item.dropTarget === null ? (
            <SidebarMenuItem key={item.href} data-nav-item={item.href}>
              <NavLink item={item} active={pathname === item.href} accepting={false} />
            </SidebarMenuItem>
          ) : (
            <DroppableNavRow key={item.href} item={item} active={pathname === item.href} target={item.dropTarget} />
          )
        ))}
      </SidebarMenu>
    </nav>
  );
}
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/sidebar-drop-targets.test.tsx test/sidebar-pinned-nav.test.tsx test/sidebar-collection-row.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/sidebar/droppable-zone.tsx components/dashboard/sidebar/index.tsx components/dashboard/sidebar/sidebar-nav.tsx test/sidebar-drop-targets.test.tsx
git commit -m "feat(sidebar): take dropped bookmarks on Favorites, Archive and Trash"
```

---

### Task 16: Shelves keep the dragged row and flash hidden landings

Without a pinned row, dragging a card and scrolling far away unmounts its row, and dnd-kit loses the node it is dragging. Plan 2's `createRangeExtractor` already takes a pinned list; the row of `sourceId` goes there. A new extractor is created whenever that row changes, because the virtualizer only recomputes its rows when the extractor changes.

**Files:**
- Modify: `components/dashboard/content/index.tsx`, `components/dashboard/content/shelf-header.tsx`
- Test: `test/shelves-view.test.tsx`

**Interfaces:**
- Consumes: `useDragFeedbackStore` (`sourceId`, `landedIds`, `landedCollectionId`), `findBookmarkRowIndex`, `createRangeExtractor`.
- Produces: `ShelfHeader` takes `countFlash?: boolean`; its count carries `data-shelf-count`; the "N more" / "Show N more" buttons light up the same way. Both change colour without a transition under reduced motion.

- [ ] **Step 1: Write the failing tests**

In `test/shelves-view.test.tsx`, replace:

```tsx
let BookmarksContent: typeof import("@/components/dashboard/content").BookmarksContent;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let useContentSummaryStore: typeof import("@/store/content-summary-store").useContentSummaryStore;
let view: RenderResult | null = null;
/** 700px of scroll width: 16px of padding, three card columns, two gallery columns. */
let scrollWidth = 700;
```

with:

```tsx
let BookmarksContent: typeof import("@/components/dashboard/content").BookmarksContent;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let useContentSummaryStore: typeof import("@/store/content-summary-store").useContentSummaryStore;
let useDragFeedbackStore: typeof import("@/store/drag-feedback-store").useDragFeedbackStore;
let view: RenderResult | null = null;
/** 700px of scroll width: 16px of padding, three card columns, two gallery columns. */
let scrollWidth = 700;
```

In `test/shelves-view.test.tsx`, replace:

```tsx
  await replacer.replace("@/components/dashboard/tabs-dnd-provider", { ...realDnd, useTabsDndContext: () => dnd });
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ useContentSummaryStore } = await import("@/store/content-summary-store"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content/index.tsx"));
});
afterAll(async () => {
```

with:

```tsx
  await replacer.replace("@/components/dashboard/tabs-dnd-provider", { ...realDnd, useTabsDndContext: () => dnd });
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ useContentSummaryStore } = await import("@/store/content-summary-store"));
  ({ useDragFeedbackStore } = await import("@/store/drag-feedback-store"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content/index.tsx"));
});
afterAll(async () => {
```

In `test/shelves-view.test.tsx`, replace:

```tsx
  act(() => {
    useSelectionStore.getState().clear();
    app.useSettingsStore.getState().reset();
  });
});
```

with:

```tsx
  act(() => {
    useSelectionStore.getState().clear();
    app.useSettingsStore.getState().reset();
    useDragFeedbackStore.getState().endDrag();
    useDragFeedbackStore.getState().markLanded([], null);
  });
});
```

In `test/shelves-view.test.tsx`, replace:

```tsx
    expect(tinted).toEqual([]);
  });
});
```

with:

```tsx
    expect(tinted).toEqual([]);
  });
});

describe("drag feedback in the shelves", () => {
  test("the row of the card being dragged stays rendered when the list would leave it out", () => {
    const many = Array.from({ length: 120 }, (_, index) => makeBookmark(`x${String(index).padStart(3, "0")}`, { collectionId: "work" }));
    app.useBookmarksStore.setState({
      bookmarks: bookmarkMap(many),
      countsByCollection: countsByCollection(many),
      selectedCollection: "work",
      viewMode: "list",
    });
    renderContent();
    expect(document.querySelector('[data-bookmark-id="x110"]')).toBeNull();

    act(() => {
      useDragFeedbackStore.getState().startDrag(["x110"], "x110");
    });
    expect(document.querySelector('[data-bookmark-id="x110"]')).not.toBeNull();

    act(() => {
      useDragFeedbackStore.getState().endDrag();
    });
    expect(document.querySelector('[data-bookmark-id="x110"]')).toBeNull();
  });

  test("a bookmark that lands beyond the preview lights up its shelf's count and the rest", () => {
    renderContent();
    const count = () => getBySelector('[data-shelf-header="work"] [data-shelf-count]');
    const more = () => getBySelector('[data-shelf-more="work"]');
    expect(count().className).not.toContain("text-selection");

    act(() => {
      useDragFeedbackStore.getState().markLanded(["w8"], "work");
    });
    expect(count().className).toContain("text-selection");
    expect(more().className).toContain("text-selection");
    // Under reduced motion the flash comes and goes without a transition.
    expect(count().className).toContain("motion-reduce:transition-none");
    expect(more().className).toContain("motion-reduce:transition-none");

    act(() => {
      useDragFeedbackStore.getState().markLanded(["w1"], "work");
    });
    expect(count().className).not.toContain("text-selection");
    expect(more().className).not.toContain("text-selection");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/shelves-view.test.tsx`
Expected: FAIL. The dragged row is not rendered and the header has no `data-shelf-count`.

- [ ] **Step 3: Pin the row and add the flash**

In `components/dashboard/content/index.tsx`, replace:

```tsx
import { useAdsStore } from "@/store/ads-store";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useContentSummaryStore } from "@/store/content-summary-store";
import { useSettingsStore } from "@/store/settings-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { DraggableBookmarkCard } from "./draggable-bookmark-card";
```

with:

```tsx
import { useAdsStore } from "@/store/ads-store";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useContentSummaryStore } from "@/store/content-summary-store";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { useSettingsStore } from "@/store/settings-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { DraggableBookmarkCard } from "./draggable-bookmark-card";
```

In `components/dashboard/content/index.tsx`, replace:

```tsx
import { ShelfHighlight } from "./shelf-highlight";

const NO_SHELVES: ReadonlySet<string> = new Set<string>();
/** Plan 3 pins the dragged card's row here; nothing is pinned yet. */
const NO_PINNED_ROWS: readonly number[] = [];
/** The highlight reaches this far into the list's side padding. */
const BAND_SIDE_OUTSET = 10;
```

with:

```tsx
import { ShelfHighlight } from "./shelf-highlight";

const NO_SHELVES: ReadonlySet<string> = new Set<string>();
/** No row is pinned while no card is being dragged. */
const NO_PINNED_ROWS: readonly number[] = [];
/** The highlight reaches this far into the list's side padding. */
const BAND_SIDE_OUTSET = 10;
```

In `components/dashboard/content/index.tsx`, replace:

```tsx
  collectionId: string;
  label: string;
  className: string;
  onShowAll: (collectionId: string) => void;
}

/** "N more" at the end of a card shelf, or "Show N more" under a list or gallery shelf. */
function ShowAllButton({ collectionId, label, className, onShowAll }: ShowAllButtonProps) {
  return (
    <button
      type="button"
      data-shelf-more={collectionId}
      onClick={() => onShowAll(collectionId)}
      className={cn(
        "text-[13px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
```

with:

```tsx
  collectionId: string;
  label: string;
  className: string;
  /** A dropped bookmark landed beyond the preview, behind this button. */
  flash: boolean;
  onShowAll: (collectionId: string) => void;
}

/** "N more" at the end of a card shelf, or "Show N more" under a list or gallery shelf. */
function ShowAllButton({ collectionId, label, className, flash, onShowAll }: ShowAllButtonProps) {
  return (
    <button
      type="button"
      data-shelf-more={collectionId}
      onClick={() => onShowAll(collectionId)}
      className={cn(
        "text-[13px] text-muted-foreground transition-colors duration-[120ms] motion-reduce:transition-none hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        flash && "text-selection",
        className,
      )}
    >
```

In `components/dashboard/content/index.tsx`, replace:

```tsx
  const collapsedCollectionIds = useSettingsStore((s) => s.collapsedCollectionIds);
  const toggleCollectionCollapsed = useSettingsStore((s) => s.toggleCollectionCollapsed);
  const pruneCollapsedCollections = useSettingsStore((s) => s.pruneCollapsedCollections);

  const hasHomepageAds = useAdsStore((s) => s.homepageAds.length > 0);
  const ensureAdsFresh = useAdsStore((s) => s.ensureFresh);
```

with:

```tsx
  const collapsedCollectionIds = useSettingsStore((s) => s.collapsedCollectionIds);
  const toggleCollectionCollapsed = useSettingsStore((s) => s.toggleCollectionCollapsed);
  const pruneCollapsedCollections = useSettingsStore((s) => s.pruneCollapsedCollections);

  const dragSourceId = useDragFeedbackStore((s) => s.sourceId);
  const landedIds = useDragFeedbackStore((s) => s.landedIds);
  const landedCollectionId = useDragFeedbackStore((s) => s.landedCollectionId);

  const hasHomepageAds = useAdsStore((s) => s.homepageAds.length > 0);
  const ensureAdsFresh = useAdsStore((s) => s.ensureFresh);
```

In `components/dashboard/content/index.tsx`, replace:

```tsx
    (index: number) => rowKey(rows[index], index, variantKey),
    [rows, variantKey],
  );
  // A new extractor whenever the headers move, so the list recomputes which rows it renders.
  const rangeExtractor = React.useMemo(
    () => createRangeExtractor(() => model.headerIndexes, () => NO_PINNED_ROWS),
    [model.headerIndexes],
  );
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
```

with:

```tsx
    (index: number) => rowKey(rows[index], index, variantKey),
    [rows, variantKey],
  );
  // The dragged card stays mounted however far the list scrolls: dnd-kit needs its node until the drop.
  const pinnedRows = React.useMemo(() => {
    const index = dragSourceId === null ? -1 : findBookmarkRowIndex(rows, dragSourceId);
    return index === -1 ? NO_PINNED_ROWS : [index];
  }, [dragSourceId, rows]);
  // A new extractor whenever the headers move or the pinned row changes, so the list recomputes which rows it renders.
  const rangeExtractor = React.useMemo(
    () => createRangeExtractor(() => model.headerIndexes, () => pinnedRows),
    [model.headerIndexes, pinnedRows],
  );
  // A drop that lands where it cannot be seen (a collapsed shelf, beyond a preview) flashes that shelf's count.
  const flashShelfId = React.useMemo(() => {
    if (landedCollectionId === null) {
      return null;
    }
    const onScreen = new Set(onScreenOrder);
    return [...landedIds].some((id) => !onScreen.has(id)) ? landedCollectionId : null;
  }, [landedIds, landedCollectionId, onScreenOrder]);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
```

In `components/dashboard/content/index.tsx`, replace:

```tsx
        <ShelfHeader
          row={row}
          collection={collectionsById.get(row.collectionId)}
          onToggleCollapsed={toggleCollectionCollapsed}
          onShowLess={handleShowLess}
        />
```

with:

```tsx
        <ShelfHeader
          row={row}
          collection={collectionsById.get(row.collectionId)}
          countFlash={row.collectionId === flashShelfId}
          onToggleCollapsed={toggleCollectionCollapsed}
          onShowLess={handleShowLess}
        />
```

In `components/dashboard/content/index.tsx`, replace:

```tsx
                "flex items-center justify-center rounded-[10px] border border-dashed border-foreground/15 hover:border-foreground/30",
                compact ? "h-12" : "h-20",
              )}
              onShowAll={handleShowAll}
            />
          )}
```

with:

```tsx
                "flex items-center justify-center rounded-[10px] border border-dashed border-foreground/15 hover:border-foreground/30",
                compact ? "h-12" : "h-20",
              )}
              flash={row.collectionId === flashShelfId}
              onShowAll={handleShowAll}
            />
          )}
```

In `components/dashboard/content/index.tsx`, replace:

```tsx
            collectionId={row.collectionId}
            label={t("shelf_showRest", [row.moreCount.toString()])}
            className="h-8 rounded-md px-2 hover:bg-foreground/5"
            onShowAll={handleShowAll}
          />
        </DroppableBand>
```

with:

```tsx
            collectionId={row.collectionId}
            label={t("shelf_showRest", [row.moreCount.toString()])}
            className="h-8 rounded-md px-2 hover:bg-foreground/5"
            flash={row.collectionId === flashShelfId}
            onShowAll={handleShowAll}
          />
        </DroppableBand>
```

In `components/dashboard/content/shelf-header.tsx`, replace:

```tsx
  row: ShelfHeaderRow;
  /** The collection behind the shelf; undefined for the uncategorized shelf, which has no menu. */
  collection: Collection | undefined;
  onToggleCollapsed: (collectionId: string) => void;
  onShowLess: (collectionId: string) => void;
}
```

with:

```tsx
  row: ShelfHeaderRow;
  /** The collection behind the shelf; undefined for the uncategorized shelf, which has no menu. */
  collection: Collection | undefined;
  /** A dropped bookmark landed in this shelf where it cannot be seen: the count lights up for a moment. */
  countFlash?: boolean;
  onToggleCollapsed: (collectionId: string) => void;
  onShowLess: (collectionId: string) => void;
}
```

In `components/dashboard/content/shelf-header.tsx`, replace:

```tsx
export const ShelfHeader = React.memo(function ShelfHeader({
  row,
  collection,
  onToggleCollapsed,
  onShowLess,
}: ShelfHeaderProps) {
```

with:

```tsx
export const ShelfHeader = React.memo(function ShelfHeader({
  row,
  collection,
  countFlash = false,
  onToggleCollapsed,
  onShowLess,
}: ShelfHeaderProps) {
```

In `components/dashboard/content/shelf-header.tsx`, replace:

```tsx
      </button>
      <CollectionIcon icon={row.icon} className="text-muted-foreground" />
      <h2 className="min-w-0 truncate text-[13px] font-semibold">{row.name}</h2>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{row.count}</span>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {row.expanded && !row.collapsed && (
          <button
```

with:

```tsx
      </button>
      <CollectionIcon icon={row.icon} className="text-muted-foreground" />
      <h2 className="min-w-0 truncate text-[13px] font-semibold">{row.name}</h2>
      <span
        data-shelf-count=""
        className={cn(
          "shrink-0 text-xs tabular-nums transition-colors duration-[120ms] motion-reduce:transition-none",
          countFlash ? "font-semibold text-selection" : "text-muted-foreground",
        )}
      >
        {row.count}
      </span>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {row.expanded && !row.collapsed && (
          <button
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/shelves-view.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/content/index.tsx components/dashboard/content/shelf-header.tsx test/shelves-view.test.tsx
git commit -m "feat(shelves): keep the dragged row and flash hidden landings"
```

---

### Task 17: The rail's saved mark and drag hint

"Already a bookmark" is derived from the data with the strict rule, so the check appears after a save and disappears after an undo without any drop state.

**Files:**
- Modify: `components/dashboard/tabs-rail.tsx`, both `messages.json`
- Test: `test/tabs-rail.test.tsx`

**Interfaces:**
- Consumes: `getNormalizedUrlSet`, `normalizeUrl` (strict rule), `getActiveWorkspaceCollectionIds`.
- Produces: `RailTabRow({ tab, saved, onFocus })`; the status slot shows `[aria-label="tabsRail_saved"]` when saved, otherwise the current-tab dot; `footer[data-rail-hint]`; the keys `tabsRail_saved`, `tabsRail_dragHint`.

- [ ] **Step 1: Write the failing tests**

In `test/tabs-rail.test.tsx`, replace:

```tsx
import type { Ad } from "@/store/ads-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { installQuietAdsStore } from "./helpers/virtualizer";

interface FakeTab {
```

with:

```tsx
import type { Ad } from "@/store/ads-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietAdsStore } from "./helpers/virtualizer";

interface FakeTab {
```

In `test/tabs-rail.test.tsx`, replace:

```tsx
  act(() => {
    app.useSettingsStore.getState().reset();
    useAdsStore.setState({ sidebarAds: [] });
  });
});
```

with:

```tsx
  act(() => {
    app.useSettingsStore.getState().reset();
    useAdsStore.setState({ sidebarAds: [] });
    app.useBookmarksStore.setState({ bookmarks: new Map() });
    app.useWorkspaceStore.setState({
      activeWorkspaceId: "home",
      workspaces: [makeWorkspace("home"), makeWorkspace("work")],
      collections: [makeCollection("reading", "home", { isDefault: true }), makeCollection("elsewhere", "work")],
    });
  });
});
```

In `test/tabs-rail.test.tsx`, replace:

```tsx
  expect(document.body.textContent).toContain("Sponsor");
});
```

with:

```tsx
  expect(document.body.textContent).toContain("Sponsor");
});

test("a tab already saved as a bookmark here shows a check in place of the current-tab dot", async () => {
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap([
      makeBookmark("saved-mail", { collectionId: "reading", url: "https://mail.example.com/inbox" }),
      makeBookmark("saved-elsewhere", { collectionId: "elsewhere", url: "https://www.tanstack.com/virtual" }),
    ]),
  });
  await renderRail();
  const status = (row: Element | undefined) => row?.querySelector("[data-rail-tab-status]");
  expect(status(rows()[1])?.querySelector('[aria-label="tabsRail_saved"]')).not.toBeNull();
  expect(status(rows()[1])?.querySelector('[aria-label="tabsRail_activeTab"]')).toBeNull();
  // A bookmark in another workspace does not make a tab saved.
  expect(status(rows()[0])?.querySelector('[aria-label="tabsRail_saved"]')).toBeNull();
});

test("the check follows the bookmarks: it goes when the bookmark goes", async () => {
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap([makeBookmark("saved-docs", { collectionId: "", url: "https://www.tanstack.com/virtual" })]),
  });
  await renderRail();
  expect(rows()[0]?.querySelector('[aria-label="tabsRail_saved"]')).not.toBeNull();

  act(() => app.useBookmarksStore.setState({ bookmarks: new Map() }));
  expect(rows()[0]?.querySelector('[aria-label="tabsRail_saved"]')).toBeNull();
});

test("says at the bottom that tabs can be dragged to a collection", async () => {
  await renderRail();
  expect(getBySelector("[data-rail-hint]").textContent).toBe("tabsRail_dragHint");
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/tabs-rail.test.tsx`
Expected: FAIL. No row shows a saved mark and the rail has no hint.

- [ ] **Step 3: Add the mark and the hint**

In `components/dashboard/tabs-rail.tsx`, replace:

```tsx
import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { ChevronDown, Globe, Loader2 } from "lucide-react";
import { coverHost } from "@/components/dashboard/bookmark-cover";
import {
  DropdownMenu,
```

with:

```tsx
import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { Check, ChevronDown, Globe, GripVertical, Loader2 } from "lucide-react";
import { coverHost } from "@/components/dashboard/bookmark-cover";
import {
  DropdownMenu,
```

In `components/dashboard/tabs-rail.tsx`, replace:

```tsx
} from "@/components/ui/dropdown-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import type { TabDragData } from "@/lib/drag-data";
import type { ExtensionMessage } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { useAdsStore } from "@/store/ads-store";
import { useSettingsStore } from "@/store/settings-store";
import { TabsAdStrip } from "./tabs-panel/tabs-ad-strip";

export interface RailTab {
```

with:

```tsx
} from "@/components/ui/dropdown-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import { getNormalizedUrlSet, normalizeUrl } from "@/lib/bookmark-utils";
import type { TabDragData } from "@/lib/drag-data";
import type { ExtensionMessage } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { getActiveWorkspaceCollectionIds } from "@/lib/workspace-visibility";
import { useAdsStore } from "@/store/ads-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSettingsStore } from "@/store/settings-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { TabsAdStrip } from "./tabs-panel/tabs-ad-strip";

export interface RailTab {
```

In `components/dashboard/tabs-rail.tsx`, replace:

```tsx

interface RailTabRowProps {
  tab: RailTab;
  onFocus: (tab: RailTab) => void;
}

/** One open tab: a 32px line that switches to the tab on click and can be dragged to a collection. */
export const RailTabRow = React.memo(function RailTabRow({ tab, onFocus }: RailTabRowProps) {
  const { t } = useTranslation();
  const dragData = React.useMemo<TabDragData>(() => ({
    type: "tab",
```

with:

```tsx

interface RailTabRowProps {
  tab: RailTab;
  /** A visible bookmark of this workspace has the same address (strict rule). */
  saved: boolean;
  onFocus: (tab: RailTab) => void;
}

/**
 * One open tab: a 32px line that switches to the tab on click and can be
 * dragged to a collection. A tab already saved as a bookmark shows a check,
 * which takes the place of the current-tab dot.
 */
export const RailTabRow = React.memo(function RailTabRow({ tab, saved, onFocus }: RailTabRowProps) {
  const { t } = useTranslation();
  const dragData = React.useMemo<TabDragData>(() => ({
    type: "tab",
```

In `components/dashboard/tabs-rail.tsx`, replace:

```tsx
      <FaviconImage src={tab.favIconUrl} className="size-4 shrink-0 rounded-sm" />
      <span className="min-w-0 flex-1 truncate text-[13px]">{tab.title}</span>
      <span data-rail-tab-status="" className="flex shrink-0 items-center">
        {tab.active && (
          <span role="img" aria-label={t("tabsRail_activeTab")} className="size-2 rounded-full bg-green-500" />
        )}
      </span>
    </button>
```

with:

```tsx
      <FaviconImage src={tab.favIconUrl} className="size-4 shrink-0 rounded-sm" />
      <span className="min-w-0 flex-1 truncate text-[13px]">{tab.title}</span>
      <span data-rail-tab-status="" className="flex shrink-0 items-center">
        {saved ? (
          <span role="img" aria-label={t("tabsRail_saved")} className="flex">
            <Check className="size-3.5 text-selection" aria-hidden="true" />
          </span>
        ) : (
          tab.active && <span role="img" aria-label={t("tabsRail_activeTab")} className="size-2 rounded-full bg-green-500" />
        )}
      </span>
    </button>
```

In `components/dashboard/tabs-rail.tsx`, replace:

```tsx
  const [selectedWindowId, setSelectedWindowId] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);
  const hasAds = useAdsStore((s) => s.sidebarAds.length > 0);

  React.useEffect(() => {
    let mounted = true;
```

with:

```tsx
  const [selectedWindowId, setSelectedWindowId] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);
  const hasAds = useAdsStore((s) => s.sidebarAds.length > 0);
  const bookmarks = useBookmarksStore((s) => s.bookmarks);
  const collections = useWorkspaceStore((s) => s.collections);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);

  /** Addresses of the bookmarks a dropped tab would duplicate: the strict rule, active and visible bookmarks only. */
  const savedUrls = React.useMemo(() => {
    const visibleCollectionIds = getActiveWorkspaceCollectionIds(activeWorkspaceId, workspaces, collections);
    return getNormalizedUrlSet(
      [...bookmarks.values()].filter((bookmark) => bookmark.collectionId === "" || visibleCollectionIds.has(bookmark.collectionId)),
    );
  }, [bookmarks, collections, workspaces, activeWorkspaceId]);

  React.useEffect(() => {
    let mounted = true;
```

In `components/dashboard/tabs-rail.tsx`, replace:

```tsx
          <p className="px-3 py-8 text-center text-xs text-muted-foreground">{t("tabsRail_empty")}</p>
        )}
        {!loading && tabs.map((tab) => (
          <RailTabRow key={tab.id} tab={tab} onFocus={handleFocus} />
        ))}
      </div>
    </aside>
  );
}
```

with:

```tsx
          <p className="px-3 py-8 text-center text-xs text-muted-foreground">{t("tabsRail_empty")}</p>
        )}
        {!loading && tabs.map((tab) => (
          <RailTabRow key={tab.id} tab={tab} saved={savedUrls.has(normalizeUrl(tab.url))} onFocus={handleFocus} />
        ))}
      </div>

      <footer data-rail-hint="" className="flex shrink-0 items-center gap-2 border-t px-4 py-2.5 text-xs text-muted-foreground">
        <GripVertical className="size-3.5" aria-hidden="true" />
        {t("tabsRail_dragHint")}
      </footer>
    </aside>
  );
}
```

In `public/_locales/en/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "dragLabel_cancel": {
    "message": "Release to cancel"
  },
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "The page has no title, description, or cover to use."
  },
  "tabsRail_saved": {
    "message": "Already a bookmark"
  },
  "tabsRail_dragHint": {
    "message": "Drag to a collection to save"
  },
  "dragLabel_cancel": {
    "message": "Release to cancel"
  },
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "dragLabel_cancel": {
    "message": "松开取消"
  },
```

with:

```json
  "bookmarkForm_fetchNoMetadata": {
    "message": "该网页没有可用的标题、描述或封面。"
  },
  "tabsRail_saved": {
    "message": "已在书签中"
  },
  "tabsRail_dragHint": {
    "message": "拖到收藏集即可保存"
  },
  "dragLabel_cancel": {
    "message": "松开取消"
  },
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/tabs-rail.test.tsx`
Expected: PASS

Run: `bun run compile`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/tabs-rail.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/tabs-rail.test.tsx
git commit -m "feat(rail): mark saved tabs and say they can be dragged"
```

---

### Task 18: Documentation and full verification

**Files:**
- Modify: `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:**
- Consumes: everything from Tasks 1 to 17.

The two removed sections of `ARCHITECTURE.md` ("HTML5 原生拖拽", with their `use-tab-drag-drop.ts` and `use-group-drag-drop.ts` lines) describe hooks that no longer exist in the repository; with them gone, the DnD section's "两套独立的拖拽系统" is true again.

- [ ] **Step 1: Update the documentation**

In `CLAUDE.md`, replace:

```markdown
`openBookmarkDialog({ bookmarkId?, focus?: "tags" | "notes" })`
```

with:

```markdown
`openBookmarkDialog({ bookmarkId?, focus?: "tags" | "notes" | "collection" })`
```

In `CLAUDE.md`, replace:

```markdown
在 Radix 激活焦点范围后聚焦指定的标签或备注字段，备注光标置于末尾
```

with:

```markdown
在 Radix 激活焦点范围后聚焦指定的标签、备注或收藏集字段，备注光标置于末尾；卡片菜单的「移动到…」以 `focus: "collection"` 打开它，是拖拽移动的替代做法
```

In `CLAUDE.md`, replace:

```markdown
（移动、标签、收藏、归档、删除、打开、复制链接）；常驻挂载，使提示在选中清空后仍能显示
```

with:

```markdown
（移动、标签、收藏、归档、删除、打开、复制链接）；结果提示交给 `ActionNotice`，移动、归档、删除都带撤销；拖拽进行中淡出且不接收指针
- **ActionNotice** (`components/dashboard/action-notice.tsx`、`store/action-notice-store.ts`) — 仪表盘唯一的浮动提示（顶部居中的 `Alert`，`role="status"`），由 `TabsDndProvider` 挂载一次；调用方用 `useActionNoticeStore.getState().show({ message, tone, link?, undo? })`。不带撤销显示 3 秒、带撤销 8 秒，悬停或聚焦时暂停计时；新提示替换旧提示，旧提示的撤销随之失效；提示显示期间 Cmd（macOS）/ Ctrl+Z 等同点「撤销」，焦点在输入框里时不拦截；路由变化时关闭。撤销按操作后的状态执行（`lib/undo-actions.ts`），只作用于结果还在的书签，是一次普通的用户改动
- **DragPreview** (`components/dashboard/drag-preview.tsx`) — 拖拽时跟随指针的紧凑卡片（图标、单行标题、域名，多项时叠层加数量角标）和下方的标签；纯展示，`dragPreviewContent(data, t)` 算出要显示的内容
```

In `CLAUDE.md`, replace:

```markdown
Esc 清空，但已被其他组件处理（`defaultPrevented`）或来自输入框的 Esc 除外。
```

with:

```markdown
Esc 清空，但已被其他组件处理（`defaultPrevented`）、来自输入框或拖拽进行中的 Esc 除外（拖拽中 Esc 只取消拖拽）。拖动一张已选中的卡片会带上全部选中项（按视图顺序，含预览之外的），放下成功后清空选择，取消时保留；拖动未选中的卡片只带它自己，选择不变。
```

In `CLAUDE.md`, replace:

```markdown
被定位的书签没有卡片时（书架折叠或在预览之外），视图展开那一段。
```

with:

```markdown
被定位的书签没有卡片时（书架折叠或在预览之外），视图展开那一段。被拖动的卡片所在的行经同一个 `rangeExtractor` 固定渲染，直到放下，否则滚远后 dnd-kit 会失去它的节点；放下的书签落在看不见的位置（折叠的书架、预览之外）时，那一段的书签数和「还有 N 个」变为 `selection` 色 700ms。
```

In `CLAUDE.md`, replace:

```markdown
不要给导航区或滚动区写固定的底部留白。
```

with:

```markdown
不要给导航区或滚动区写固定的底部留白。
- **拖放**（`components/dashboard/tabs-dnd-provider.tsx`、`lib/drop-policy.ts`、`lib/drop-execution.ts`、`lib/drag-sensors.ts`、`lib/drag-collision.ts`、`lib/drag-overlay.ts`、`store/drag-feedback-store.ts`）：整个 newtab 只有一个 `TabsDndProvider`。每次拖拽都由纯函数 `decideDrop(drag, bookmarkIds, dropId, snapshot)` 决定能否放下、跟随指针的标签和要执行的动作：拖动中用它算标签和高亮，松手时用最新状态再算一次，交给 `executeDrop` 执行并返回提示（带撤销）与落点。不要在拖放处理里绕过它直接改数据；新增拖放目标时，在 `lib/drop-ids.ts` 定义 id，在 `decideDrop` 加规则和测试，在 `executeDrop` 加执行。鼠标移动 5px 起拖，触屏按住 250ms（`DashboardMouseSensor` / `DashboardTouchSensor`），带 `data-no-drag` 的控件、打开的菜单与弹出层、输入框里不起拖。碰撞检测是指针所在的落点；指针在同一列落点之间 24px 以内的缝隙里时算作最近的那个，其余空白处松手取消。只有可执行的落点高亮：内容区的书架读 `overCollectionId`（只来自内容区的落点），侧栏的行读 `highlightedDropId`，高亮时行首图标变为 `selection` 色；拖动书签时侧栏收藏、归档、回收站三行的图标从一开始就是 `selection` 色。被拖的卡片留在原位、不透明度 40%，刚落下的卡片高亮 700ms，都由 `useDragFeedbackStore` 驱动，卡片只订阅布尔值；拖拽中卡片的悬停操作不渲染。预览由 `snapPreviewToPointer` 贴着指针，放下成功淡出 160ms、取消飞回原位 200ms；系统减少动态效果时预览不做动画，卡片与书架数量的落点高亮也不带过渡。拖拽标签同时作为读屏播报内容。右栏中已在书签里的标签页（严格规则，只看当前工作区可见的活跃书签）显示对勾，由数据推出。
```

In `ARCHITECTURE.md`, replace:

```markdown
│       │   ├── sidebar-nav.tsx       # 固定的导航四行：打开的标签页与分组、收藏、归档、回收站
```

with:

```markdown
│       │   ├── sidebar-nav.tsx       # 固定的导航四行：打开的标签页与分组、收藏、归档、回收站（后三行是书签的拖放目标）
│       │   ├── droppable-zone.tsx    # 侧栏的拖放目标（收藏集行、全部书签、标签页组）；只在可执行时高亮
```

In `ARCHITECTURE.md`, replace:

```markdown
│       ├── bulk-actions/       # 批量操作栏（移动、标签、收藏、归档、删除、打开、复制）与提示
```

with:

```markdown
│       ├── bulk-actions/       # 批量操作栏（移动、标签、收藏、归档、删除、打开、复制）；结果提示交给 ActionNotice
```

In `ARCHITECTURE.md`, replace:

```markdown
│       ├── tabs-dnd-provider.tsx # 全局 DnD context（tab → collection/saved-group）
```

with:

```markdown
│       ├── tabs-dnd-provider.tsx # 唯一的 DnD context：传感器、碰撞检测、拖拽预览与标签；经 decideDrop / executeDrop 放下
│       ├── drag-preview.tsx    # 跟随指针的紧凑卡片与标签（纯展示）
│       ├── action-notice.tsx   # 仪表盘唯一的浮动提示：链接、撤销、Cmd/Ctrl+Z
```

In `ARCHITECTURE.md`, replace:

```markdown
│       │   ├── draggable-bookmark-card.tsx # 可拖拽的书签卡片
```

with:

```markdown
│       │   ├── draggable-bookmark-card.tsx # 可拖拽的书签卡片；拖动已选卡片时带上整个选择（getDragIds）
```

In `ARCHITECTURE.md`, replace:

```markdown
│       │   ├── card-state.ts   # 状态样式（cardStateClassName）与选择逻辑（useCardSelection）
```

with:

```markdown
│       │   ├── card-state.ts   # 状态样式（cardStateClassName）、选择逻辑（useCardSelection）与拖拽状态（useCardDragState：刚落下、被拖动）
```

In `ARCHITECTURE.md`, replace:

```markdown
│       ├── tabs-rail.tsx       # 最右侧打开的标签页面板（248px，由顶栏开关收起）；TabsRail、RailTabRow
```

with:

```markdown
│       ├── tabs-rail.tsx       # 最右侧打开的标签页面板（248px，由顶栏开关收起）；TabsRail、RailTabRow；已在书签中的标签页显示对勾，底部是拖拽提示
```

In `ARCHITECTURE.md`, replace:

```markdown
│   ├── content-summary-store.ts # 当前页面报给顶栏的筛选后书签数（仅内存）
```

with:

```markdown
│   ├── content-summary-store.ts # 当前页面报给顶栏的筛选后书签数（仅内存）
│   ├── action-notice-store.ts # 当前的浮动提示与它的撤销、计时（仅内存）
│   ├── drag-feedback-store.ts # 拖拽中带着的书签、起拖的卡片、刚落下的书签（仅内存）
```

In `ARCHITECTURE.md`, replace:

```markdown
│   ├── virtual-range.ts    # 虚拟列表的 rangeExtractor：吸顶行与固定渲染的行
```

with:

```markdown
│   ├── virtual-range.ts    # 虚拟列表的 rangeExtractor：吸顶行与固定渲染的行
│   ├── drag-data.ts        # 拖拽数据类型（书签、标签页、标签页分组）与 isDragData
│   ├── drop-ids.ts         # 拖放目标 id：收藏集（侧栏与内容区）、侧栏收藏/归档/回收站、标签页组
│   ├── drop-policy.ts      # decideDrop：每种拖放的可执行性、标签与动作（纯函数）
│   ├── drop-execution.ts   # executeDrop：执行动作，返回提示（带撤销）与落点
│   ├── drag-sensors.ts     # DashboardMouseSensor（移动 5px）/ DashboardTouchSensor（按住 250ms）；data-no-drag
│   ├── drag-collision.ts   # pointerCollision：指针所在落点，缝隙 24px 以内取最近的
│   ├── drag-overlay.ts     # 预览宽度、贴指针的 modifier、放下动画
│   ├── undo-actions.ts     # 移动、收藏、归档、回收站、保存标签页的撤销
│   ├── restore-target.ts   # 从回收站恢复时的目标收藏集（原处、同名、默认）
│   ├── message-ref.ts      # 不在组件里时用的 message key 与参数，及 translateMessage
│   ├── editable-target.ts  # isEditableTarget：键盘快捷键要让给输入框
```

In `ARCHITECTURE.md`, replace:

```markdown
├── hooks/
│   ├── use-tab-drag-drop.ts   # 原生 HTML drag-and-drop（tab → 书签内容区）
│   ├── use-group-drag-drop.ts # 原生 HTML drag-and-drop（tab → 保存组详情页）
```

with:

```markdown
├── hooks/
```

In `ARCHITECTURE.md`, replace:

```markdown
- `BookmarksSidebar`：左侧，集合/分组/标签导航，同时是 DnD drop target
```

with:

```markdown
- `BookmarksSidebar`：左侧，集合/分组/标签导航；收藏集行、全部书签、标签页组区域与固定导航的收藏/归档/回收站是拖放目标
```

In `ARCHITECTURE.md`, replace:

```markdown
项目存在两套独立的拖拽系统：

### 1. TabsDndProvider（主 DnD context）
- 范围：整个 newtab 应用（`tabs-dnd-provider.tsx`）
- 用途：从 `TabsPanel` 拖 tab/tab-group → 到 `BookmarksSidebar`（保存为书签/保存组）
- 技术：dnd-kit `DndContext`
- Drop targets：`sidebar-collection-{id}`、`sidebar-groups`
```

with:

```markdown
项目存在两套独立的拖拽系统：

### 1. TabsDndProvider（主 DnD context）
- 范围：整个 newtab 应用（`tabs-dnd-provider.tsx`）
- 拖动来源：书签库与收藏页的书签卡片（选中时带上整个选择）、右栏的标签页、`/tabs` 页的标签页与标签页分组
- 拖放目标（`lib/drop-ids.ts`）：内容区的书架（`content-collection-{id}#…`）、侧栏收藏集行（`sidebar-collection-{id}`）、侧栏收藏/归档/回收站（`sidebar-nav-favorites|archive|trash`）、侧栏标签页组区域（`sidebar-groups`）、`/tabs` 的浏览器分组（`group-drop-{id}`）、已保存的标签页组（`saved-group-{id}`）
- 规则：`decideDrop`（`lib/drop-policy.ts`）决定每种组合能否放下、标签和动作；`executeDrop`（`lib/drop-execution.ts`）执行并给出提示、撤销与落点
- 技术：dnd-kit `DndContext`；`DashboardMouseSensor`（移动 5px）与 `DashboardTouchSensor`（按住 250ms）；`pointerCollision`；`DragOverlay` 显示 `DragPreview`
```

In `ARCHITECTURE.md`, replace:

```markdown
- 技术：独立的 dnd-kit `DndContext`（不与外层 context 共享）

### 3. HTML5 原生拖拽（use-tab-drag-drop）
- 范围：`TabsRail` → `BookmarksContent`
- 用途：从右侧标签页轨道拖 tab 到书签内容区，含重复检测与高亮
- 技术：原生 `draggable` + `dragover` 事件，MIME type `application/tabslate-tab`

### 4. HTML5 原生拖拽（use-group-drag-drop）
- 范围：`TabsRail` → `GroupDetail`
- 用途：从右侧标签页轨道拖 tab 到保存组详情页
- 技术：与 system 3 相同 MIME type，drop 后调用 `addTabToGroup()`（自动去重）
```

with:

```markdown
- 技术：独立的 dnd-kit `DndContext`（不与外层 context 共享）
```

- [ ] **Step 2: Run the whole test suite**

Run: `bun test`
Expected: PASS. Every test passes.

- [ ] **Step 3: Type check and build**

Run: `bun run compile`
Expected: PASS

Run: `bun run build`
Expected: PASS. The build writes `.output/chrome-mv3`.

- [ ] **Step 4: Check the result in Chrome**

Load `.output/chrome-mv3` as an unpacked extension (`chrome://extensions`, developer mode on) and open a new tab. Fix anything that does not match before committing.

1. Press a card and move it a few pixels: the drag starts without holding. A plain click still opens the page; clicking the badge, a tag, the notes icon or the hover actions does what they do and never starts a drag.
2. Select three cards and drag one of them: the preview shows the count 3, the three cards stay in place at 40% opacity, the other cards show no hover actions and the bulk bar fades out.
3. Over a shelf the whole shelf is highlighted and the label reads 移动 3 个到「X」; over the shelf they are all in, it reads 已在「X」 and nothing is highlighted; over empty space it reads 松开取消.
4. Release on the shelf: the cards move, flash for a moment, the selection is cleared, and the top notice offers 撤销. Press Cmd+Z (Ctrl+Z on Windows): they go back to where they were.
5. Drag to the sidebar's 收藏, 归档 and 回收站 rows: their icons turn blue as soon as the drag starts, the row under the pointer is highlighted, and each notice can be undone. Over a collection row in the sidebar, that row is highlighted and its icon turns blue.
6. Drag a tab from the right rail to a shelf: it is saved, the tab stays open, its row in the rail shows a check. Drag it again: the label reads 已保存过 and the existing bookmark flashes.
7. Start a drag and press Esc: the preview flies back, nothing changes, the selection is still there.
8. In a long list, start a drag and scroll far down with the pointer near the bottom edge, then release on a shelf: the drop works.
9. Drop a card into a collapsed shelf: that shelf's count turns blue for a moment.
10. On `/tabs`, drag a tab into a group, out of a group onto empty space, and a group onto the sidebar's 标签页组 area: all three work as before.
11. Turn on "reduce motion" in the system settings: a cancelled drag's preview disappears instead of flying back, and a moved card's highlight appears and goes without fading.
12. Dark theme: repeat items 2 and 3.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md ARCHITECTURE.md
git commit -m "docs(dnd): document the drop policy, the notice and the drag feedback"
```

---

## Self-Review

**Spec coverage.**

| Spec requirement | Task |
|---|---|
| 6.9 sources, activation (5px mouse, 250ms touch, pen as mouse), no-drag zones, no card handle | 4, 14 |
| 6.9 payload: the selection in view order from a selected card, the card alone otherwise | 13, 14 |
| 6.9 the target table and the single policy, asked on move and again on release | 3, 12, 13 |
| 6.9 auto-scroll unchanged | 13 (dnd-kit default kept) |
| 6.10 preview, stacked edges, count, label colours, pointer modifier | 11, 13 |
| 6.10 source stays at 40% | 10, 14 |
| 6.10 highlight only the executable target; whole shelf; sidebar rows; icons from the start | 13, 15 |
| 6.10 hover actions hidden, bulk bar fades | 9, 10 |
| 6.10 release: fade 160ms or return 200ms; Esc cancels only the drag; selection cleared on success only | 9, 11, 13 |
| 6.10 landing highlight 700ms; hidden landing flashes the count and "N more"; none for Archive and Trash | 9, 10, 12, 16 |
| 6.10 reduced motion | 10, 11, 16 |
| 6.11 one notice: 3s / 8s, pause on hover and focus, replacement, Cmd/Ctrl+Z, not in fields | 7 |
| 6.11 undo table and rules, partial undo report | 8, 12 |
| 6.11 batch restore actions and the shared restore rule | 6 |
| 6.12 saved check mark (strict rule, visible active bookmarks), check over dot, drag hint | 17 |
| 6.7 "Move to…" | 5 |
| D6 Favorites cards draggable | 14 |
| D1 notice stays the top `Alert`; D2 undoing a tab save trashes the new bookmarks; D7 every drag starts by distance; D9 the rail's check mark | 7; 8 and 12; 4; 17 |
| 8 the dragged row stays rendered; cards subscribe to booleans | 10, 16 |
| 10 data changing during a drag; unavailable target; quota; duplicates | 3, 12, 13 |
| 11 announcements; notice `role="status"`; non-drag alternatives | 5, 7, 13 |
| 12 tests, manual checks 4 to 10 and 16 | every task; 18 |

**Placeholder scan.** Every step carries its code, its command and its expected result.

**Type consistency.** `decideDrop(drag, dragIds, dropId, snapshot)` is called with those arguments in Task 13's handlers and announcements. `DropResult` from Task 12 is read field by field in Task 13. `startDrag(bookmarkIds, sourceId)` is called with a source id in Tasks 9, 13, 14 and 16. `CardVisualState`'s new fields are optional, so Plan 2's two-field literals still type-check. `useTabsDndContext()` returns `highlightedDropId`, read in Task 15; `shelves-view.test.tsx` mocks the context with the two fields `ShelfHighlight` reads.

**Dry run.** A script applied this document to a copy of the repository at `HEAD` (`00f02ce`) that already held Plans 1 and 2, including their `CLAUDE.md` and `ARCHITECTURE.md` edits. It did only what the steps say: it wrote 34 files from the "Create" and "Replace the contents" blocks, made 159 "replace" edits (18 of them in `CLAUDE.md` and `ARCHITECTURE.md`), each of which matched its old text exactly once, deleted 1 file, and executed all 53 `Run:` lines (17 expected to fail, 36 expected to pass). All 247 operations gave the stated result. The run was repeated from a clean copy after the last change to any step; later edits changed only prose, and the operations read from the final document are identical. At the end `bun test` reported 1175 pass and 0 fail in 160 files (1033 pass in 144 files before this plan), `bun run compile` printed nothing, and `bun run build` finished; the built CSS contains the `prefers-reduced-motion` rule for `motion-reduce:transition-none`, the sidebar rule `a>svg:first-child{color:var(--selection)}` and the 7% `selection` tint. The code as it stands at the end of each task was also checked on its own: after every task `bun run compile` printed nothing and the whole suite passed, from 1038 tests in 144 files after Task 1 to 1175 in 160 files after Task 17.

The dry run shows nothing that needs layout, a real pointer or a browser. happy-dom has no layout: the drags in `test/tabs-dnd-provider.test.tsx` are real dnd-kit drags, but over stubbed rectangles and driven by synthetic mouse events, so nobody has seen the preview follow the pointer, the drop animations, auto-scroll, the highlights in either theme, a touch drag, or reduced motion at work. No extension was loaded: the `chrome.*` calls were faked, and the Firefox build was not exercised. Step 4 of Task 18 is the check for all of that.
