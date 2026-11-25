# Dashboard Shelves and Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the new-tab content area with the shelf layout: a shared top bar and toolbar, one shelf per collection with a two-row preview, three card views (cards, list, gallery), a corner selection badge that never covers the site icon, device-local display options, and a collapsible single-line tabs rail. Drag behaviour does not change in this plan.

**Architecture:** Pure modules (`lib/shelf-rows.ts`, `lib/virtual-range.ts`, `lib/display-preferences.ts`, `lib/bookmark-display.ts`) compute everything the views render, so the logic is unit-tested without a DOM and the React components stay thin. `BookmarksContent` keeps one TanStack virtual list whose rows come from `buildShelfRows`; the title, search, filters and view controls move out of the list into a top bar and a toolbar, which `DashboardFrame` stacks above the route's page. Display preferences that stay on the device live in `useSettingsStore` and IndexedDB `kv`; the only synced change is the `list` view mode.

**Tech Stack:** TypeScript, React 19, Zustand, WXT, Tailwind CSS v4, shadcn/ui on Radix, `@tanstack/react-virtual` 3.14 (virtual-core 3.17), `@dnd-kit/core` 6.3, react-router-dom (HashRouter), Bun tests with happy-dom, IndexedDB `kv`.

**Spec:** [2026-11-25-dashboard-shelves-and-drag-design.md](../specs/2026-11-25-dashboard-shelves-and-drag-design.md), sections 6.1 to 6.8, the non-drag parts of 6.12, 6.15, 7 and 8. This is plan 2 of 3 (spec section 13). Plan 1 (`2026-11-25-sidebar-tag-cloud-and-pinned-nav.md`) is applied first; Plan 3 (drag and undo) builds on the interfaces listed below.

**Status:** Not started. Work on a branch that already contains Plan 1. Commit after each task. Do not push.

## Global Constraints

From the spec:

- Drag behaviour stays exactly as it is: `SmartPointerSensor` with the 250ms hold, one bookmark per drag, the existing drop targets and notices. Only the card's grip handle goes away; the card body is already draggable after the hold.
- The frame has no nested borders. The centre column and the rail use `--canvas`; cards use `--card`. Columns are separated by a 1px line.
- Top bar height **56px**; toolbar height **40px**, rendered only on `/` and `/favorites`. Neither scrolls with the content.
- Scroll area padding: top **14px**, left and right **24px** (**16px** when the scroll area is narrower than **760px**), bottom **104px**.
- Columns: `cols = max(1, floor((W + gap) / (minCol + gap)))`, where `W` is the scroll area's content width. Cards: `minCol` **200px**, `gap` **12px**, card height **80px** (**48px** with "Address and tags" off). Gallery: `minCol` **236px**, `gap` **16px**. List: one column, row height **36px**.
- Shelf preview with `cols` columns: cards show `cols × 2` or `cols × 4` cells and the last cell becomes "N more"; the list shows **6** or **12** rows and gallery `cols × 1` or `cols × 2` cards, each followed by a text button "Show N more". "All" has no limit.
- Every shelf starts expanded. "Show all" for a shelf lasts for the current page only. Collapsing a shelf is stored on the device.
- With a type, tag or search filter active, shelves without a match are not rendered.
- The selection control never replaces the site icon. Cards and gallery: a **16px** round badge that sticks **5px** out of the top-left corner and is a direct child of the card. List: a **14px** circle at the start of the row. The clickable area extends **6px** beyond the visible circle on every side.
- `onScreenOrder` contains only rendered cards (no collapsed shelves, nothing beyond a preview). `viewOrder` contains every bookmark of the view.
- Tags on cards are written `#name` in the tag's own text colour, with no background: at most **2** on cards and gallery, **3** in the list, then `+N`.
- The hover actions (favourite, copy link, `⋯`) float over the top-right corner and never push the title. They are not rendered while a selection is active.
- Tokens: `--canvas` `oklch(0.976 0 0)` / dark `oklch(0.178 0 0)`; `--selection` `oklch(0.526 0.199 268)` / dark `oklch(0.707 0.153 272)`; `--selection-foreground` `oklch(1 0 0)` / dark `oklch(0.178 0 0)`.
- Hover and show/hide transitions last **120ms** (`duration-[120ms]`).
- Device-only state in IndexedDB `kv`: `content-display-prefs` (`{ previewRows: 2 | 4 | 0, showCardMeta: boolean, showQuickAccess: boolean }`), `collapsed-collections` (`string[]`), `tabs-rail-open` (`boolean`, default `true`). Unknown values fall back to the defaults. None of them syncs.
- `viewMode` gains the value `list`. A stored `list` is honoured again; older extensions still fall back to `grid`.
- Rail: width **248px**, one **32px** row per tab, the ad strip at the top stays.

From `CLAUDE.md`:

- Use bun for everything. Tests run with `bun test test/<file>`; type check with `bun run compile`; build with `bun run build`.
- Strict TypeScript. Never use `any`. Avoid type assertions (`as`, `!`). Always use curly braces for `if`. Prefer `interface` for object shapes.
- Named exports for new components. Event handlers are named `handle…`. Do not import React unless it is used.
- Zustand: one fine-grained selector per value; never destructure a store; never derive (filter, sort, map) inside a selector. Derived data in render goes through `useMemo`.
- Callbacks passed to a `React.memo` component are wrapped in `useCallback`.
- Read text only through `useTranslation().t`. Every new string is in both `public/_locales/en/messages.json` and `public/_locales/zh_CN/messages.json`, with keys shaped `[module]_[description]`.
- Every favicon is rendered with `FaviconImage`.
- A store's `syncEngine?.enqueue()` is never called inside a `set()` updater. This plan adds no synced writes.
- Do not create new markdown files. Do not replace smart quotes with straight quotes.

In component tests the translation function is stubbed: `t("key")` returns `"key"`, and `t("key", ["a"])` returns `"key[a]"`.

How to read the steps: "Create `path`:" is followed by the whole file. "In `path`, replace:" is followed by the exact current text, then "with:" and the new text; the old text occurs once in that file, and in `CLAUDE.md` it is sometimes a phrase inside a long line. "Replace the contents of `path` with:" swaps a whole existing file. "Delete `path`." removes the file.

---

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `assets/globals.css` | Modify | `--canvas`, `--selection`, `--selection-foreground` and their Tailwind colours |
| `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json` | Modify | New copy (Task 2); nineteen keys nothing reads any more are removed (Task 20) |
| `lib/view-preferences.ts` | Modify | `BookmarkViewMode` gains `list` |
| `lib/display-preferences.ts` | Create | Types, defaults, parsing and `kv` access for the device-only display state |
| `store/settings-store.ts` | Modify | Holds and persists the display state |
| `lib/bookmark-display.ts` | Create | Quick-access name, list date label |
| `lib/shelf-rows.ts` | Create | Columns, preview capacity, grouping, the virtual row model, selection orders, row ranges |
| `lib/virtual-range.ts` | Create | Range extractor that keeps the sticky header and pinned rows rendered |
| `lib/browser/commands.ts` | Modify | `findSearchShortcut` |
| `lib/route-titles.ts` | Create | Route → title message key; which routes list bookmarks |
| `hooks/use-element-width.ts` | Create | Width of an element, tracked with `ResizeObserver` |
| `store/content-summary-store.ts` | Create | The number of bookmarks the current page lists, for the top bar |
| `components/dashboard/bookmark-card/` | Create (replaces `bookmark-card.tsx`) | `index.tsx` (`BookmarkCard`), `grid-card.tsx`, `list-card.tsx`, `gallery-card.tsx`, `use-bookmark-card.tsx`, `card-state.ts`, `selection-badge.tsx`, `inline-tags.tsx`, `hover-actions.tsx`, `card-status.tsx` |
| `components/dashboard/shared/bookmark-notes-popover.tsx` | Modify | Trigger size and `data-no-drag` |
| `components/dashboard/shared/collection-icon.tsx` | Create | A collection's icon by its stored name |
| `components/dashboard/shared/active-filter-chips.tsx` | Modify | Tags only; the type filter moved to the toolbar |
| `components/dashboard/content/` | Create (replaces `content.tsx`) | `index.tsx` (`BookmarksContent`), `shelf-header.tsx`, `droppable-band.tsx`, `draggable-bookmark-card.tsx`, `shelf-highlight.tsx`, `quick-access.tsx`, `sponsored-card.tsx`, `row-metrics.ts` |
| `components/dashboard/top-bar.tsx` | Create | `DashboardTopBar` |
| `components/dashboard/bookmarks-toolbar.tsx`, `components/dashboard/display-options.tsx` | Create | Type filter, sort, layout, display options |
| `components/dashboard/dashboard-frame.tsx` | Create | `DashboardFrame`: top bar, toolbar, the route's page and the rail |
| `components/dashboard/search-box.tsx` | Modify | One size (the hero's large variant is gone) and the shortcut hint |
| `components/dashboard/favorites-content.tsx` | Modify | Shared cards and layout, measured columns, no title box |
| `components/dashboard/tabs-rail.tsx` | Modify | Single-line rows, translated copy, `RailTabRow`, hidden while switched off |
| `entrypoints/newtab/App.tsx` | Modify | `Layout` renders `DashboardFrame`; the hard-coded route titles go |
| `components/dashboard/bookmark-card.tsx`, `content.tsx`, `header.tsx`, `hero-section.tsx`, `ad-banner.tsx` | Delete | Replaced by the folders above, the top bar and the sponsored card |
| `test/helpers/dom-environment.ts`, `test/helpers/virtualizer.ts` | Modify | A fresh settings store per test file; a quiet ads store; 40px rows in the measured virtual list |
| `ARCHITECTURE.md`, `CLAUDE.md` | Modify | New files, storage keys, view modes, the shelves view |

New test files: `theme-tokens`, `shelves-copy`, `display-preferences`, `settings-store-display-prefs`, `bookmark-display`, `shelf-rows`, `virtual-range`, `bookmark-card-parts`, `bookmark-card-list`, `shelf-header`, `row-metrics`, `quick-access`, `shelves-view`, `route-titles`, `top-bar`, `bookmarks-toolbar`, `favorites-content`, `tabs-rail`, `dashboard-frame`. Existing test files that change: `view-preferences`, `bookmark-card-gallery` (rewritten), `bookmark-card-menu`, `bookmark-selection`, `bookmark-notes-popover`, `tag-path-display`, `library-selection`, `library-visible-filters`, `browser-commands`. `bookmarks-header-subscription` is deleted with the header; the top bar's and the toolbar's tests keep what it covered.

## Interfaces Plan 3 Builds On

Plan 3 changes drag behaviour. It relies on these names; do not rename them.

**Cards**

- `@/components/dashboard/bookmark-card` (`bookmark-card/index.tsx`) exports `BookmarkCard` with props `{ bookmark: Bookmark; variant?: BookmarkViewMode; compact?: boolean; isHighlighted?: boolean }`, and re-exports `SelectionBadge`. `variant` is `"grid"` (card, the default), `"list"` (row) or `"gallery"`. Every variant's root element carries `data-bookmark-id`, and `data-selected` while selected.
- `bookmark-card/card-state.ts` is the one place state classes are computed: `cardStateClassName(state: CardVisualState, surface: "card" | "row"): string` with `interface CardVisualState { selected: boolean; highlighted: boolean }`, `CARD_SURFACE_CLASSES`, and `useCardSelection(bookmarkId: string): CardSelection`. A new state (just dropped, being dragged) is a new field of `CardVisualState`.
- `bookmark-card/use-bookmark-card.tsx` exports `useBookmarkCard(bookmark): BookmarkCardModel`; its `renderMenuItems(menu)` renders `BookmarkMenuItems` for both the `⋯` menu and the right-click menu, so a new menu item is added once, in `shared/bookmark-menu-items.tsx` and here.
- Interactive children of a card carry the inert attribute `data-no-drag`: the selection badge (`data-selection-badge="corner" | "leading"`), the hover action cluster (`data-hover-actions`), each tag button (`data-tag-id`), the notes button. Nothing reads `data-no-drag` yet.
- The Favorites page renders plain `BookmarkCard`s inside `[data-favorites-grid]`; they are not draggable.

**The shelves view**

- `@/components/dashboard/content` (`content/index.tsx`) exports `BookmarksContent`. The scroll element is `[data-content-scroll]`; each row's positioned wrapper carries `data-index`, `data-row-type` (`filter_chips`, `quick_access`, `shelf_header`, `bookmarks_row`, `shelf_more`, `shelf_empty`, `empty_state`) and, for rows of a shelf, `data-shelf={collectionId}`.
- `content/draggable-bookmark-card.tsx` exports `DraggableBookmarkCard` with props `{ bookmark: Bookmark; variant: BookmarkViewMode; compact: boolean; isHighlighted: boolean }`. Drag id `bookmark-${bookmark.id}`, drag data `BookmarkDragData`, unchanged. The source is hidden behind a dashed outline while it is dragged, as before.
- `content/droppable-band.tsx` exports `DroppableBand({ collectionId, suffix, className?, style?, children })`, `bandCollectionKey(collectionId)`, `bandDropId(collectionId, suffix?)` and `ACCEPTED_DRAG_TYPES`. Drop ids are unchanged: a header is `contentCollectionDropId(key)`, a row `contentCollectionDropId(key, "row-N" | "more" | "dropzone" | "empty-state")`, and the uncategorized shelf's key is `"all"`.
- `content/shelf-highlight.tsx` exports `ShelfHighlight({ getRect, insetX })`, the only element of the list that reads `useTabsDndContext()`. It renders `[data-shelf-highlight={collectionKey}]` for `overCollectionId`.
- `content/shelf-header.tsx` exports `ShelfHeader` and `CollectionSelectionCheckbox`; the header's root is `[data-shelf-header={collectionId}]` and is itself a drop target.
- `content/row-metrics.ts` exports `CONTENT_PADDING_TOP`, `CONTENT_PADDING_BOTTOM`, `SHELF_GAP`, `rowPaddingBottom`, `estimateRowHeight`, `shelfBandRect`, `quickAccessCapacity`.
- `lib/shelf-rows.ts` exports `buildShelfRows(input: BuildShelfRowsInput): ShelfRowsResult` (`{ rows, viewOrder, onScreenOrder, ranges, headerIndexes }`), the `ShelfRow` union and its member interfaces, `groupBookmarksByShelf`, `previewCapacity`, `columnsForWidth`, `contentPaddingX`, `cardGap`, `findBookmarkRowIndex(rows, bookmarkId)`, `UNCATEGORIZED_SHELF_ID` and `NARROW_SCROLL_WIDTH`.
- `lib/virtual-range.ts` exports `createRangeExtractor(getStickyIndexes: () => readonly number[], getPinnedIndexes: () => readonly number[])` and `activeStickyIndex(stickyIndexes, startIndex)`. `BookmarksContent` passes the constant `NO_PINNED_ROWS` as the pinned list; the row of a dragged card goes there. The extractor is rebuilt whenever the header indexes change, because the virtual list only recomputes its rows when the extractor is a new function; the same holds for a pinned list that changes.

**Frame, rail, state**

- `components/dashboard/dashboard-frame.tsx` exports `DashboardFrame`; `top-bar.tsx` exports `DashboardTopBar`; `bookmarks-toolbar.tsx` exports `BookmarksToolbar`. `header.tsx`, `hero-section.tsx` and `ad-banner.tsx` no longer exist.
- `components/dashboard/tabs-rail.tsx` exports `TabsRail`, `RailTabRow({ tab: RailTab; onFocus: (tab: RailTab) => void })` and `RailTab`. A row is `button[data-rail-tab={tab.id}]` with the drag id `rail-tab-${tab.id}`, `TabDragData` and `data-drag-handle`, all unchanged; its trailing `[data-rail-tab-status]` slot holds the current-tab dot. The rail has no footer.
- `useSettingsStore` has `display: ContentDisplayPrefs`, `collapsedCollectionIds`, `tabsRailOpen`, `setDisplayPrefs(patch)`, `toggleCollectionCollapsed(collectionId)`, `pruneCollapsedCollections(knownIds)`, `setTabsRailOpen(open)`. Parsing and `kv` access are in `lib/display-preferences.ts`.
- `useContentSummaryStore` (`store/content-summary-store.ts`) has `visibleCount: number | null` and `setVisibleCount`.
- Tailwind colours `canvas`, `selection`, `selection-foreground`. The scroll area is the container `content`, the top bar the container `topbar`.
- `components/dashboard/tabs-dnd-provider.tsx`, `lib/drag-sensors.ts`, `lib/drop-ids.ts`, `hooks/use-selection-scope.ts`, `shared/bookmark-menu-items.tsx` and `bulk-actions/` are not changed by this plan.

---

### Task 1: Theme tokens

**Files:**
- Create: `test/theme-tokens.test.ts`
- Modify: `assets/globals.css`

**Interfaces:**
- Consumes: nothing.
- Produces: CSS variables `--canvas`, `--selection`, `--selection-foreground`; Tailwind colour names `canvas`, `selection`, `selection-foreground` (so `bg-canvas`, `text-selection`, `bg-selection`, `text-selection-foreground` exist).

- [ ] **Step 1: Write the failing test**

Create `test/theme-tokens.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(process.cwd(), "assets", "globals.css"), "utf8");

/** The declarations of the first rule that starts with `selector {`. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) {
    throw new Error(`globals.css has no ${selector} block`);
  }
  return css.slice(start, css.indexOf("\n}", start));
}

test("the light theme defines the canvas and selection tokens", () => {
  const light = block(":root");
  expect(light).toContain("--canvas: oklch(0.976 0 0);");
  expect(light).toContain("--selection: oklch(0.526 0.199 268);");
  expect(light).toContain("--selection-foreground: oklch(1 0 0);");
});

test("the dark theme defines the canvas and selection tokens", () => {
  const dark = block(".dark");
  expect(dark).toContain("--canvas: oklch(0.178 0 0);");
  expect(dark).toContain("--selection: oklch(0.707 0.153 272);");
  expect(dark).toContain("--selection-foreground: oklch(0.178 0 0);");
});

test("the tokens are Tailwind colours", () => {
  const theme = block("@theme inline");
  expect(theme).toContain("--color-canvas: var(--canvas);");
  expect(theme).toContain("--color-selection: var(--selection);");
  expect(theme).toContain("--color-selection-foreground: var(--selection-foreground);");
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/theme-tokens.test.ts`
Expected: FAIL — three tests fail because the tokens are missing.

- [ ] **Step 3: Add the tokens**

In `assets/globals.css`, replace:

```css
  --color-card: var(--card);
```

with:

```css
  --color-card: var(--card);
  --color-canvas: var(--canvas);
  --color-selection-foreground: var(--selection-foreground);
  --color-selection: var(--selection);
```

In `assets/globals.css`, replace:

```css
:root {
  --background: oklch(1 0 0);
  --foreground: oklch(0.1450 0 0);
  --card: oklch(1 0 0);
```

with:

```css
:root {
  --background: oklch(1 0 0);
  --foreground: oklch(0.1450 0 0);
  --card: oklch(1 0 0);
  --canvas: oklch(0.976 0 0);
  --selection: oklch(0.526 0.199 268);
  --selection-foreground: oklch(1 0 0);
```

In `assets/globals.css`, replace:

```css
.dark {
  --background: oklch(0.1450 0 0);
  --foreground: oklch(0.9850 0 0);
  --card: oklch(0.2050 0 0);
```

with:

```css
.dark {
  --background: oklch(0.1450 0 0);
  --foreground: oklch(0.9850 0 0);
  --card: oklch(0.2050 0 0);
  --canvas: oklch(0.178 0 0);
  --selection: oklch(0.707 0.153 272);
  --selection-foreground: oklch(0.178 0 0);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test test/theme-tokens.test.ts`
Expected: PASS — 3 pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add assets/globals.css test/theme-tokens.test.ts
git commit -m "feat(theme): add canvas and selection tokens"
```

### Task 2: Copy for the new surfaces

**Files:**
- Create: `test/shelves-copy.test.ts`
- Modify: `public/_locales/en/messages.json`
- Modify: `public/_locales/zh_CN/messages.json`

**Interfaces:**
- Consumes: nothing.
- Produces: the message keys listed in the test. Later tasks read them with `t(key)`; keys marked with a substitution take one argument.

- [ ] **Step 1: Write the failing test**

Create `test/shelves-copy.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface LocaleEntry {
  message: string;
  hasPlaceholders: boolean;
}

function readMessages(locale: string): Map<string, LocaleEntry> {
  const parsed: unknown = JSON.parse(
    readFileSync(join(process.cwd(), "public", "_locales", locale, "messages.json"), "utf8"),
  );
  const result = new Map<string, LocaleEntry>();
  if (typeof parsed !== "object" || parsed === null) {
    return result;
  }
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "object" || value === null) {
      continue;
    }
    const message: unknown = Reflect.get(value, "message");
    if (typeof message === "string") {
      result.set(key, { message, hasPlaceholders: typeof Reflect.get(value, "placeholders") === "object" });
    }
  }
  return result;
}

const PLAIN_KEYS = [
  "toolbar_filterAll",
  "toolbar_filterFavorites",
  "toolbar_filterWithTags",
  "toolbar_filterWithoutTags",
  "toolbar_viewCards",
  "toolbar_viewList",
  "toolbar_viewGallery",
  "displayOptions_label",
  "displayOptions_previewRows",
  "displayOptions_allRows",
  "displayOptions_show",
  "displayOptions_cardMeta",
  "displayOptions_quickAccess",
  "shelf_showLess",
  "quickAccess_label",
  "quickAccess_removeFavorite",
  "sponsoredCard_label",
  "bookmarkCard_favorite",
  "bookmarkCard_unfavorite",
  "bookmarkCard_copyLink",
  "bookmarkCard_isFavorite",
  "topBar_toggleTabsRail",
  "topBar_github",
  "topBar_titleGroup",
  "tabsRail_title",
  "tabsRail_empty",
  "tabsRail_ads",
  "tabsRail_activeTab",
];

const ONE_ARGUMENT_KEYS = [
  "displayOptions_rows",
  "shelf_more",
  "shelf_showRest",
  "shelf_collapse",
  "shelf_expand",
  "tabsRail_window",
  "tabsRail_thisWindow",
];

for (const locale of ["en", "zh_CN"]) {
  test(`${locale} has every plain string`, () => {
    const messages = readMessages(locale);
    for (const key of PLAIN_KEYS) {
      expect(messages.get(key)?.message ?? "", key).not.toBe("");
    }
  });

  test(`${locale} declares the substitution of every string that takes one`, () => {
    const messages = readMessages(locale);
    for (const key of ONE_ARGUMENT_KEYS) {
      const entry = messages.get(key);
      expect(entry?.message ?? "", key).toContain("$1");
      expect(entry?.hasPlaceholders ?? false, key).toBe(true);
    }
  });
}
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/shelves-copy.test.ts`
Expected: FAIL — the keys do not exist yet.

- [ ] **Step 3: Add the English copy**

In `public/_locales/en/messages.json`, replace:

```json
  "header_addBookmark": {
    "message": "Add Bookmark"
  },
```

with:

```json
  "header_addBookmark": {
    "message": "Add Bookmark"
  },
  "toolbar_filterAll": {
    "message": "All"
  },
  "toolbar_filterFavorites": {
    "message": "Favorites"
  },
  "toolbar_filterWithTags": {
    "message": "Tagged"
  },
  "toolbar_filterWithoutTags": {
    "message": "Untagged"
  },
  "toolbar_viewCards": {
    "message": "Cards"
  },
  "toolbar_viewList": {
    "message": "List"
  },
  "toolbar_viewGallery": {
    "message": "Gallery"
  },
  "displayOptions_label": {
    "message": "Display options"
  },
  "displayOptions_previewRows": {
    "message": "Preview per collection"
  },
  "displayOptions_rows": {
    "message": "$1 rows",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "displayOptions_allRows": {
    "message": "All"
  },
  "displayOptions_show": {
    "message": "Show"
  },
  "displayOptions_cardMeta": {
    "message": "Address and tags"
  },
  "displayOptions_quickAccess": {
    "message": "Quick access"
  },
  "shelf_more": {
    "message": "$1 more",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "shelf_showRest": {
    "message": "Show $1 more",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "shelf_showLess": {
    "message": "Show less"
  },
  "shelf_collapse": {
    "message": "Collapse $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "shelf_expand": {
    "message": "Expand $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "quickAccess_label": {
    "message": "Quick access"
  },
  "quickAccess_removeFavorite": {
    "message": "Remove from favorites"
  },
  "sponsoredCard_label": {
    "message": "Sponsored"
  },
  "bookmarkCard_favorite": {
    "message": "Add to favorites"
  },
  "bookmarkCard_unfavorite": {
    "message": "Remove from favorites"
  },
  "bookmarkCard_copyLink": {
    "message": "Copy link"
  },
  "bookmarkCard_isFavorite": {
    "message": "Favorite"
  },
  "topBar_toggleTabsRail": {
    "message": "Show or hide open tabs"
  },
  "topBar_github": {
    "message": "TabSlate on GitHub"
  },
  "topBar_titleGroup": {
    "message": "Tab group"
  },
  "tabsRail_title": {
    "message": "Open tabs"
  },
  "tabsRail_empty": {
    "message": "No open tabs"
  },
  "tabsRail_window": {
    "message": "Window $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "tabsRail_thisWindow": {
    "message": "Window $1 (this)",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "tabsRail_ads": {
    "message": "Ads"
  },
  "tabsRail_activeTab": {
    "message": "Current tab"
  },
```

- [ ] **Step 4: Add the Chinese copy**

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "header_addBookmark": {
    "message": "添加书签"
  },
```

with:

```json
  "header_addBookmark": {
    "message": "添加书签"
  },
  "toolbar_filterAll": {
    "message": "全部"
  },
  "toolbar_filterFavorites": {
    "message": "收藏"
  },
  "toolbar_filterWithTags": {
    "message": "有标签"
  },
  "toolbar_filterWithoutTags": {
    "message": "无标签"
  },
  "toolbar_viewCards": {
    "message": "卡片"
  },
  "toolbar_viewList": {
    "message": "列表"
  },
  "toolbar_viewGallery": {
    "message": "画廊"
  },
  "displayOptions_label": {
    "message": "显示选项"
  },
  "displayOptions_previewRows": {
    "message": "每个收藏集预览"
  },
  "displayOptions_rows": {
    "message": "$1 行",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "displayOptions_allRows": {
    "message": "全部"
  },
  "displayOptions_show": {
    "message": "显示"
  },
  "displayOptions_cardMeta": {
    "message": "网址与标签"
  },
  "displayOptions_quickAccess": {
    "message": "常用栏"
  },
  "shelf_more": {
    "message": "还有 $1 个",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "shelf_showRest": {
    "message": "显示其余 $1 个",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "shelf_showLess": {
    "message": "收起"
  },
  "shelf_collapse": {
    "message": "折叠 $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "shelf_expand": {
    "message": "展开 $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "quickAccess_label": {
    "message": "常用"
  },
  "quickAccess_removeFavorite": {
    "message": "取消收藏"
  },
  "sponsoredCard_label": {
    "message": "赞助"
  },
  "bookmarkCard_favorite": {
    "message": "收藏"
  },
  "bookmarkCard_unfavorite": {
    "message": "取消收藏"
  },
  "bookmarkCard_copyLink": {
    "message": "复制链接"
  },
  "bookmarkCard_isFavorite": {
    "message": "已收藏"
  },
  "topBar_toggleTabsRail": {
    "message": "显示或隐藏标签页面板"
  },
  "topBar_github": {
    "message": "GitHub 上的 TabSlate"
  },
  "topBar_titleGroup": {
    "message": "标签页组"
  },
  "tabsRail_title": {
    "message": "打开的标签页"
  },
  "tabsRail_empty": {
    "message": "没有打开的标签页"
  },
  "tabsRail_window": {
    "message": "窗口 $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "tabsRail_thisWindow": {
    "message": "窗口 $1（当前）",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "tabsRail_ads": {
    "message": "广告"
  },
  "tabsRail_activeTab": {
    "message": "当前标签页"
  },
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `bun test test/shelves-copy.test.ts`
Expected: PASS — 4 pass, 0 fail.

- [ ] **Step 6: Commit**

```bash
git add public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/shelves-copy.test.ts
git commit -m "feat(i18n): add copy for shelves, toolbar and tabs rail"
```

### Task 3: The `list` view mode

**Files:**
- Modify: `lib/view-preferences.ts`
- Modify: `test/view-preferences.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `BookmarkViewMode = "grid" | "list" | "gallery"`. `parseViewPrefs` keeps a stored `list`.

- [ ] **Step 1: Change the test that expected `list` to fall back**

In `test/view-preferences.test.ts`, replace:

```ts
  test("a list view stored before large cards falls back to small cards", () => {
    expect(viewPrefs.parseViewPrefs({ viewMode: "list", sortBy: "alpha-za", updatedAt: 42 })).toEqual({
      viewMode: "grid",
      sortBy: "alpha-za",
      updatedAt: 42,
    });
  });
```

with:

```ts
  test("keeps a stored list view", () => {
    expect(viewPrefs.parseViewPrefs({ viewMode: "list", sortBy: "alpha-za", updatedAt: 42 })).toEqual({
      viewMode: "list",
      sortBy: "alpha-za",
      updatedAt: 42,
    });
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/view-preferences.test.ts`
Expected: FAIL — "keeps a stored list view" receives `viewMode: "grid"`.

- [ ] **Step 3: Accept `list`**

In `lib/view-preferences.ts`, replace:

```ts
export type BookmarkViewMode = "grid" | "gallery";
```

with:

```ts
/** `grid` is the card view, `list` one row per bookmark, `gallery` cards with a cover. */
export type BookmarkViewMode = "grid" | "list" | "gallery";
```

In `lib/view-preferences.ts`, replace:

```ts
const VIEW_MODES: readonly BookmarkViewMode[] = ["grid", "gallery"];
```

with:

```ts
const VIEW_MODES: readonly BookmarkViewMode[] = ["grid", "list", "gallery"];
```

- [ ] **Step 4: Run the tests and the type check**

Run: `bun test test/view-preferences.test.ts test/settings-store-view-prefs.test.ts`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 5: Commit**

```bash
git add lib/view-preferences.ts test/view-preferences.test.ts
git commit -m "feat(view): accept the list view mode"
```

### Task 4: Device-only display preferences

**Files:**
- Create: `test/display-preferences.test.ts`
- Create: `lib/display-preferences.ts`
- Create: `test/settings-store-display-prefs.test.ts`
- Modify: `store/settings-store.ts`
- Modify: `test/helpers/dom-environment.ts`

**Interfaces:**
- Consumes: `idbGet`, `idbPut` from `@/lib/idb`.
- Produces:
  - `lib/display-preferences.ts`: `type PreviewRows = 2 | 4 | 0`; `interface ContentDisplayPrefs { previewRows: PreviewRows; showCardMeta: boolean; showQuickAccess: boolean }`; `DEFAULT_CONTENT_DISPLAY_PREFS`; `CONTENT_DISPLAY_PREFS_KV_KEY`, `COLLAPSED_COLLECTIONS_KV_KEY`, `TABS_RAIL_OPEN_KV_KEY`; `parseContentDisplayPrefs(value: unknown): ContentDisplayPrefs`; `parseCollapsedCollections(value: unknown): string[]`; `parseTabsRailOpen(value: unknown): boolean`; `interface LocalDisplayState { display: ContentDisplayPrefs; collapsedCollectionIds: string[]; tabsRailOpen: boolean }`; `readLocalDisplayState(): Promise<LocalDisplayState>`; `writeContentDisplayPrefs(prefs)`, `writeCollapsedCollections(ids)`, `writeTabsRailOpen(open)`.
  - `useSettingsStore` state: `display: ContentDisplayPrefs`, `collapsedCollectionIds: readonly string[]`, `tabsRailOpen: boolean`; actions `setDisplayPrefs(patch: Partial<ContentDisplayPrefs>): void`, `toggleCollectionCollapsed(collectionId: string): void`, `pruneCollapsedCollections(knownIds: ReadonlySet<string>): void`, `setTabsRailOpen(open: boolean): void`.
  - `installAppModules` returns `useSettingsStore` as well.

- [ ] **Step 1: Write the failing tests for parsing and storage**

Create `test/display-preferences.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

const kv = new Map<string, unknown>();
const replacer = createModuleReplacer();
let prefs: typeof import("@/lib/display-preferences");

beforeAll(async () => {
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGet: async (_store: string, key: string) => (kv.has(key) ? { key, value: kv.get(key) } : undefined),
    idbPut: async (_store: string, record: { key: string; value: unknown }) => {
      kv.set(record.key, record.value);
    },
  });
  prefs = await importFresh<typeof import("@/lib/display-preferences")>("lib/display-preferences.ts");
});

afterAll(() => {
  replacer.restore();
});

beforeEach(() => {
  kv.clear();
});

describe("parseContentDisplayPrefs", () => {
  test("returns the defaults for anything that is not an object", () => {
    expect(prefs.parseContentDisplayPrefs(undefined)).toEqual({ previewRows: 2, showCardMeta: true, showQuickAccess: true });
    expect(prefs.parseContentDisplayPrefs("4")).toEqual(prefs.DEFAULT_CONTENT_DISPLAY_PREFS);
    expect(prefs.parseContentDisplayPrefs([4])).toEqual(prefs.DEFAULT_CONTENT_DISPLAY_PREFS);
  });

  test("keeps valid values", () => {
    expect(prefs.parseContentDisplayPrefs({ previewRows: 0, showCardMeta: false, showQuickAccess: false })).toEqual({
      previewRows: 0,
      showCardMeta: false,
      showQuickAccess: false,
    });
    expect(prefs.parseContentDisplayPrefs({ previewRows: 4, showCardMeta: true, showQuickAccess: true }).previewRows).toBe(4);
  });

  test("falls back field by field", () => {
    expect(prefs.parseContentDisplayPrefs({ previewRows: 3, showCardMeta: "no", showQuickAccess: false })).toEqual({
      previewRows: 2,
      showCardMeta: true,
      showQuickAccess: false,
    });
  });
});

describe("parseCollapsedCollections", () => {
  test("keeps strings once and drops everything else", () => {
    expect(prefs.parseCollapsedCollections(["a", 7, "b", "a", null])).toEqual(["a", "b"]);
    expect(prefs.parseCollapsedCollections("a")).toEqual([]);
    expect(prefs.parseCollapsedCollections(undefined)).toEqual([]);
  });
});

describe("parseTabsRailOpen", () => {
  test("is open unless a boolean says otherwise", () => {
    expect(prefs.parseTabsRailOpen(undefined)).toBe(true);
    expect(prefs.parseTabsRailOpen("false")).toBe(true);
    expect(prefs.parseTabsRailOpen(false)).toBe(false);
  });
});

describe("local storage", () => {
  test("an empty kv store reads as the defaults", async () => {
    expect(await prefs.readLocalDisplayState()).toEqual({
      display: prefs.DEFAULT_CONTENT_DISPLAY_PREFS,
      collapsedCollectionIds: [],
      tabsRailOpen: true,
    });
  });

  test("each value is written under its own key and read back", async () => {
    await prefs.writeContentDisplayPrefs({ previewRows: 4, showCardMeta: false, showQuickAccess: true });
    await prefs.writeCollapsedCollections(["reading", "uncategorized"]);
    await prefs.writeTabsRailOpen(false);

    expect(kv.get("content-display-prefs")).toEqual({ previewRows: 4, showCardMeta: false, showQuickAccess: true });
    expect(kv.get("collapsed-collections")).toEqual(["reading", "uncategorized"]);
    expect(kv.get("tabs-rail-open")).toBe(false);
    expect(await prefs.readLocalDisplayState()).toEqual({
      display: { previewRows: 4, showCardMeta: false, showQuickAccess: true },
      collapsedCollectionIds: ["reading", "uncategorized"],
      tabsRailOpen: false,
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/display-preferences.test.ts`
Expected: FAIL — `lib/display-preferences.ts` does not exist.

- [ ] **Step 3: Write the module**

Create `lib/display-preferences.ts`:

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test test/display-preferences.test.ts`
Expected: PASS — 7 pass, 0 fail.

- [ ] **Step 5: Write the failing store test**

Create `test/settings-store-display-prefs.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { setupDom, teardownDom } from "./helpers/dom-environment";

const kv = new Map<string, unknown>();
const replacer = createModuleReplacer();
let useSettingsStore: typeof import("@/store/settings-store").useSettingsStore;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeAll(async () => {
  setupDom();
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGet: async (_store: string, key: string) => (kv.has(key) ? { key, value: kv.get(key) } : undefined),
    idbPut: async (_store: string, record: { key: string; value: unknown }) => {
      kv.set(record.key, record.value);
    },
  });
  const bookmarksStore = await importFresh<typeof import("@/store/bookmarks-store")>("store/bookmarks-store.ts");
  await replacer.replace("@/store/bookmarks-store", bookmarksStore);
  await replacer.replace(
    "@/lib/display-preferences",
    await importFresh<typeof import("@/lib/display-preferences")>("lib/display-preferences.ts"),
  );
  ({ useSettingsStore } = await importFresh<typeof import("@/store/settings-store")>("store/settings-store.ts"));
});

afterAll(async () => {
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  kv.clear();
  useSettingsStore.getState().reset();
});

describe("display preferences in the settings store", () => {
  test("starts with the defaults", () => {
    const state = useSettingsStore.getState();
    expect(state.display).toEqual({ previewRows: 2, showCardMeta: true, showQuickAccess: true });
    expect(state.collapsedCollectionIds).toEqual([]);
    expect(state.tabsRailOpen).toBe(true);
  });

  test("hydrate loads what the device stored", async () => {
    kv.set("content-display-prefs", { previewRows: 4, showCardMeta: false, showQuickAccess: false });
    kv.set("collapsed-collections", ["reading"]);
    kv.set("tabs-rail-open", false);

    await useSettingsStore.getState().hydrate();

    const state = useSettingsStore.getState();
    expect(state._hydrated).toBe(true);
    expect(state.display).toEqual({ previewRows: 4, showCardMeta: false, showQuickAccess: false });
    expect(state.collapsedCollectionIds).toEqual(["reading"]);
    expect(state.tabsRailOpen).toBe(false);
  });

  test("setDisplayPrefs merges the change and stores the whole value", async () => {
    useSettingsStore.getState().setDisplayPrefs({ previewRows: 0 });
    await flush();
    expect(useSettingsStore.getState().display).toEqual({ previewRows: 0, showCardMeta: true, showQuickAccess: true });
    expect(kv.get("content-display-prefs")).toEqual({ previewRows: 0, showCardMeta: true, showQuickAccess: true });
  });

  test("toggleCollectionCollapsed adds and removes a collection", async () => {
    useSettingsStore.getState().toggleCollectionCollapsed("reading");
    useSettingsStore.getState().toggleCollectionCollapsed("projects");
    await flush();
    expect(useSettingsStore.getState().collapsedCollectionIds).toEqual(["reading", "projects"]);
    expect(kv.get("collapsed-collections")).toEqual(["reading", "projects"]);

    useSettingsStore.getState().toggleCollectionCollapsed("reading");
    await flush();
    expect(useSettingsStore.getState().collapsedCollectionIds).toEqual(["projects"]);
    expect(kv.get("collapsed-collections")).toEqual(["projects"]);
  });

  test("pruneCollapsedCollections drops unknown collections and writes only when something changed", async () => {
    useSettingsStore.getState().toggleCollectionCollapsed("reading");
    useSettingsStore.getState().toggleCollectionCollapsed("gone");
    await flush();
    kv.delete("collapsed-collections");

    useSettingsStore.getState().pruneCollapsedCollections(new Set(["reading", "gone"]));
    await flush();
    expect(kv.has("collapsed-collections")).toBe(false);

    useSettingsStore.getState().pruneCollapsedCollections(new Set(["reading"]));
    await flush();
    expect(useSettingsStore.getState().collapsedCollectionIds).toEqual(["reading"]);
    expect(kv.get("collapsed-collections")).toEqual(["reading"]);
  });

  test("setTabsRailOpen stores the flag", async () => {
    useSettingsStore.getState().setTabsRailOpen(false);
    await flush();
    expect(useSettingsStore.getState().tabsRailOpen).toBe(false);
    expect(kv.get("tabs-rail-open")).toBe(false);
  });

  test("reset returns to the defaults", async () => {
    useSettingsStore.getState().setDisplayPrefs({ showQuickAccess: false });
    useSettingsStore.getState().toggleCollectionCollapsed("reading");
    useSettingsStore.getState().setTabsRailOpen(false);
    await flush();

    useSettingsStore.getState().reset();

    const state = useSettingsStore.getState();
    expect(state.display).toEqual({ previewRows: 2, showCardMeta: true, showQuickAccess: true });
    expect(state.collapsedCollectionIds).toEqual([]);
    expect(state.tabsRailOpen).toBe(true);
  });
});
```

- [ ] **Step 6: Run the test to verify it fails**

Run: `bun test test/settings-store-display-prefs.test.ts`
Expected: FAIL — `state.display` is undefined and the new actions do not exist.

- [ ] **Step 7: Add the state and actions to the settings store**

In `store/settings-store.ts`, replace:

```ts
} from "@/lib/view-preferences";

const PUSH_DEBOUNCE_MS = 1000;
```

with:

```ts
} from "@/lib/view-preferences";
import {
  DEFAULT_CONTENT_DISPLAY_PREFS,
  readLocalDisplayState,
  writeCollapsedCollections,
  writeContentDisplayPrefs,
  writeTabsRailOpen,
  type ContentDisplayPrefs,
  type LocalDisplayState,
} from "@/lib/display-preferences";

const PUSH_DEBOUNCE_MS = 1000;
```

In `store/settings-store.ts`, replace:

```ts
interface SettingsState {
  _hydrated: boolean;
  hydrate: () => Promise<void>;
  reset: () => void;
```

with:

```ts
interface SettingsState {
  _hydrated: boolean;
  /** How the content area is laid out on this device. Not synced. */
  display: ContentDisplayPrefs;
  /** Shelves the user collapsed, by collection id ("uncategorized" for the uncategorized shelf). */
  collapsedCollectionIds: readonly string[];
  tabsRailOpen: boolean;
  hydrate: () => Promise<void>;
  reset: () => void;
  setDisplayPrefs: (patch: Partial<ContentDisplayPrefs>) => void;
  toggleCollectionCollapsed: (collectionId: string) => void;
  /** Forgets collapsed shelves whose collection no longer exists. */
  pruneCollapsedCollections: (knownIds: ReadonlySet<string>) => void;
  setTabsRailOpen: (open: boolean) => void;
```

In `store/settings-store.ts`, replace:

```ts
export const useSettingsStore = create<SettingsState>((set) => ({
  _hydrated: false,
  hydrate: async () => {
    try {
      const local = await readLocalViewPrefs();
      if (local) {
        applyViewPrefs(local);
      }
    } catch {
      // Unreadable preferences keep the defaults.
    }
```

with:

```ts
export const useSettingsStore = create<SettingsState>((set, get) => ({
  _hydrated: false,
  display: DEFAULT_CONTENT_DISPLAY_PREFS,
  collapsedCollectionIds: [],
  tabsRailOpen: true,
  hydrate: async () => {
    try {
      const local = await readLocalViewPrefs();
      if (local) {
        applyViewPrefs(local);
      }
    } catch {
      // Unreadable preferences keep the defaults.
    }
    let localDisplay: LocalDisplayState | null = null;
    try {
      localDisplay = await readLocalDisplayState();
    } catch {
      // Unreadable display preferences keep the defaults.
    }
```

In `store/settings-store.ts`, replace:

```ts
    set({ _hydrated: true });
  },
  reset: () => {
    clearPushTimer();
    preferenceCredentials = null;
    sessionVersion += 1;
    set({ _hydrated: true });
  },
```

with:

```ts
    set(localDisplay ? { _hydrated: true, ...localDisplay } : { _hydrated: true });
  },
  reset: () => {
    clearPushTimer();
    preferenceCredentials = null;
    sessionVersion += 1;
    set({
      _hydrated: true,
      display: DEFAULT_CONTENT_DISPLAY_PREFS,
      collapsedCollectionIds: [],
      tabsRailOpen: true,
    });
  },
  setDisplayPrefs: (patch) => {
    const display = { ...get().display, ...patch };
    set({ display });
    void writeContentDisplayPrefs(display).catch(() => {});
  },
  toggleCollectionCollapsed: (collectionId) => {
    const current = get().collapsedCollectionIds;
    const next = current.includes(collectionId)
      ? current.filter((id) => id !== collectionId)
      : [...current, collectionId];
    set({ collapsedCollectionIds: next });
    void writeCollapsedCollections(next).catch(() => {});
  },
  pruneCollapsedCollections: (knownIds) => {
    const current = get().collapsedCollectionIds;
    const next = current.filter((id) => knownIds.has(id));
    if (next.length === current.length) {
      return;
    }
    set({ collapsedCollectionIds: next });
    void writeCollapsedCollections(next).catch(() => {});
  },
  setTabsRailOpen: (open) => {
    if (get().tabsRailOpen === open) {
      return;
    }
    set({ tabsRailOpen: open });
    void writeTabsRailOpen(open).catch(() => {});
  },
```

- [ ] **Step 8: Run the store tests**

Run: `bun test test/settings-store-display-prefs.test.ts test/settings-store-view-prefs.test.ts`
Expected: PASS — 0 fail.

- [ ] **Step 9: Give every component test its own settings store**

Component tests render views that read `useSettingsStore`. The shared helper hands each test file a fresh copy, linked against that file's bookmarks store.

In `test/helpers/dom-environment.ts`, replace:

```ts
export interface AppModules {
  createRoot: typeof import("react-dom/client").createRoot;
  useBookmarksStore: typeof import("@/store/bookmarks-store").useBookmarksStore;
  useWorkspaceStore: typeof import("@/store/workspace-store").useWorkspaceStore;
}
```

with:

```ts
export interface AppModules {
  createRoot: typeof import("react-dom/client").createRoot;
  useBookmarksStore: typeof import("@/store/bookmarks-store").useBookmarksStore;
  useWorkspaceStore: typeof import("@/store/workspace-store").useWorkspaceStore;
  useSettingsStore: typeof import("@/store/settings-store").useSettingsStore;
}
```

In `test/helpers/dom-environment.ts`, replace:

```ts
  return {
    createRoot: reactDomClient.createRoot,
    useBookmarksStore: bookmarksStore.useBookmarksStore,
    useWorkspaceStore: workspaceStore.useWorkspaceStore,
  };
```

with:

```ts
  // Views read their layout preferences from the settings store, which subscribes to the bookmarks store above.
  const settingsStore = await importFresh<typeof import("@/store/settings-store")>("store/settings-store.ts");
  await replacer.replace("@/store/settings-store", settingsStore);
  return {
    createRoot: reactDomClient.createRoot,
    useBookmarksStore: bookmarksStore.useBookmarksStore,
    useWorkspaceStore: workspaceStore.useWorkspaceStore,
    useSettingsStore: settingsStore.useSettingsStore,
  };
```

- [ ] **Step 10: Run component tests that use the helper, and the type check**

Run: `bun test test/bookmark-selection.test.tsx test/library-selection.test.tsx test/sidebar-tags-section.test.tsx`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 11: Commit**

```bash
git add lib/display-preferences.ts store/settings-store.ts test/display-preferences.test.ts test/settings-store-display-prefs.test.ts test/helpers/dom-environment.ts
git commit -m "feat(settings): keep content display preferences on the device"
```

### Task 5: Display helpers for bookmarks

**Files:**
- Create: `test/bookmark-display.test.ts`
- Create: `lib/bookmark-display.ts`

**Interfaces:**
- Consumes: `bookmarkCreatedAtTime`, `bookmarkEditedAt` from `@/lib/bookmark-utils`.
- Produces: `quickAccessName(title: string): string`; `formatListDate(timestamp: number, now: number, locale: string): string`; `listTimestamp(bookmark: Bookmark, sortBy: BookmarkSortBy): number`.

- [ ] **Step 1: Write the failing test**

Create `test/bookmark-display.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { formatListDate, listTimestamp, quickAccessName } from "@/lib/bookmark-display";
import { makeBookmark } from "./helpers/library-fixtures";

describe("quickAccessName", () => {
  test("keeps the part before the first separator", () => {
    expect(quickAccessName("Linear – Plan and build products")).toBe("Linear");
    expect(quickAccessName("Raindrop.io — All-in-one bookmark manager")).toBe("Raindrop.io");
    expect(quickAccessName("TanStack Virtual: Headless UI")).toBe("TanStack Virtual");
    expect(quickAccessName("Docs | Bun")).toBe("Docs");
    expect(quickAccessName("Pull requests · GitHub")).toBe("Pull requests");
  });

  test("uses the earliest separator when a title has several", () => {
    expect(quickAccessName("A: B – C")).toBe("A");
    expect(quickAccessName("A – B: C")).toBe("A");
  });

  test("returns the whole title when there is no separator or nothing before it", () => {
    expect(quickAccessName("MDN Web Docs")).toBe("MDN Web Docs");
    expect(quickAccessName(" – Untitled")).toBe("– Untitled");
    expect(quickAccessName("12:30 Lunch")).toBe("12:30 Lunch");
  });
});

describe("formatListDate", () => {
  const now = new Date(2026, 10, 25, 15, 0).getTime();
  const at = (year: number, month: number, day: number, hour = 9) => new Date(year, month, day, hour).getTime();

  test("names the last seven days relative to today", () => {
    expect(formatListDate(at(2026, 10, 25, 1), now, "en-US")).toBe("today");
    expect(formatListDate(at(2026, 10, 24, 23), now, "en-US")).toBe("yesterday");
    expect(formatListDate(at(2026, 10, 22), now, "en-US")).toBe("3 days ago");
    expect(formatListDate(at(2026, 10, 19), now, "en-US")).toBe("6 days ago");
  });

  test("shows the month and day for anything older", () => {
    expect(formatListDate(at(2026, 10, 18), now, "en-US")).toBe("Nov 18");
    expect(formatListDate(at(2025, 0, 2), now, "en-US")).toBe("Jan 2");
  });

  test("shows the month and day for a time in the future", () => {
    expect(formatListDate(at(2026, 10, 27), now, "en-US")).toBe("Nov 27");
  });

  test("follows the locale", () => {
    expect(formatListDate(at(2026, 10, 25, 1), now, "zh-CN")).toBe("今天");
    expect(formatListDate(at(2026, 10, 22), now, "zh-CN")).toBe("3天前");
    expect(formatListDate(at(2026, 10, 10), now, "zh-CN")).toBe("11月10日");
  });
});

describe("listTimestamp", () => {
  const bookmark = makeBookmark("b", { createdAt: "2026-01-02T00:00:00.000Z", updatedAt: 1_800_000_000_000 });

  test("is the edit time when sorting by update time", () => {
    expect(listTimestamp(bookmark, "updated-newest")).toBe(1_800_000_000_000);
    expect(listTimestamp(bookmark, "updated-oldest")).toBe(1_800_000_000_000);
  });

  test("is the creation time for every other order", () => {
    const created = new Date("2026-01-02T00:00:00.000Z").getTime();
    expect(listTimestamp(bookmark, "date-newest")).toBe(created);
    expect(listTimestamp(bookmark, "alpha-az")).toBe(created);
    expect(listTimestamp(bookmark, "site-az")).toBe(created);
  });

  test("falls back to the creation time for a bookmark that was never edited", () => {
    const untouched = makeBookmark("u", { createdAt: "2026-01-02T00:00:00.000Z" });
    expect(listTimestamp(untouched, "updated-newest")).toBe(new Date("2026-01-02T00:00:00.000Z").getTime());
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/bookmark-display.test.ts`
Expected: FAIL — `lib/bookmark-display.ts` does not exist.

- [ ] **Step 3: Write the module**

Create `lib/bookmark-display.ts`:

```ts
import { bookmarkCreatedAtTime, bookmarkEditedAt } from "@/lib/bookmark-utils";
import type { Bookmark } from "@/lib/types";
import type { BookmarkSortBy } from "@/lib/view-preferences";

const TITLE_SEPARATORS = [" – ", " — ", ": ", " | ", " · "];
const DAY_MS = 86_400_000;
const RELATIVE_DAYS = 7;

/** The part of a title before its first separator: a short name for a quick-access tile. */
export function quickAccessName(title: string): string {
  let end = title.length;
  for (const separator of TITLE_SEPARATORS) {
    const index = title.indexOf(separator);
    if (index > 0 && index < end) {
      end = index;
    }
  }
  return title.slice(0, end).trim() || title.trim();
}

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** "today" or "3 days ago" within a week of `now`, otherwise the month and day, in `locale`. */
export function formatListDate(timestamp: number, now: number, locale: string): string {
  const days = Math.round((startOfDay(now) - startOfDay(timestamp)) / DAY_MS);
  if (days >= 0 && days < RELATIVE_DAYS) {
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-days, "day");
  }
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(new Date(timestamp));
}

/** The time a list row shows: the edit time when the list is ordered by it, else the creation time. */
export function listTimestamp(bookmark: Bookmark, sortBy: BookmarkSortBy): number {
  if (sortBy === "updated-newest" || sortBy === "updated-oldest") {
    return bookmarkEditedAt(bookmark.updatedAt, bookmark.createdAt);
  }
  return bookmarkCreatedAtTime(bookmark.createdAt);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test test/bookmark-display.test.ts`
Expected: PASS — 10 pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add lib/bookmark-display.ts test/bookmark-display.test.ts
git commit -m "feat(bookmarks): add quick-access names and list dates"
```

### Task 6: The shelf row model

**Files:**
- Create: `test/shelf-rows.test.ts`
- Create: `lib/shelf-rows.ts`

**Interfaces:**
- Consumes: `PreviewRows` from `@/lib/display-preferences` (Task 4); `BookmarkViewMode` from `@/lib/view-preferences` (Task 3).
- Produces (all from `lib/shelf-rows.ts`):
  - `UNCATEGORIZED_SHELF_ID = "uncategorized"`, `NARROW_SCROLL_WIDTH = 760`
  - `contentPaddingX(scrollWidth: number): number`, `cardGap(viewMode): number`, `columnsForWidth(viewMode, contentWidth: number): number`, `previewCapacity(viewMode, previewRows: PreviewRows, columns: number): number`
  - `interface ShelfGroup { collectionId: string; name: string; icon: string; isDefault: boolean; bookmarks: readonly Bookmark[] }`
  - `groupBookmarksByShelf(bookmarks: readonly Bookmark[], collections: readonly Collection[], uncategorizedName: string): ShelfGroup[]`
  - Row interfaces `FilterChipsRow`, `QuickAccessRow`, `ShelfHeaderRow`, `BookmarksRow`, `ShelfMoreRow`, `ShelfEmptyRow`, `EmptyStateRow`, and `type ShelfRow` (their union, discriminated by `type`)
  - `interface BuildShelfRowsInput` and `interface ShelfRowsResult { rows: ShelfRow[]; viewOrder: string[]; onScreenOrder: string[]; ranges: Map<string, ShelfRange>; headerIndexes: number[] }`
  - `buildShelfRows(input: BuildShelfRowsInput): ShelfRowsResult`
  - `findBookmarkRowIndex(rows: readonly ShelfRow[], bookmarkId: string): number`

- [ ] **Step 1: Write the failing test**

Create `test/shelf-rows.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import {
  UNCATEGORIZED_SHELF_ID,
  buildShelfRows,
  cardGap,
  columnsForWidth,
  contentPaddingX,
  findBookmarkRowIndex,
  groupBookmarksByShelf,
  previewCapacity,
  type BuildShelfRowsInput,
  type ShelfGroup,
  type ShelfRow,
} from "@/lib/shelf-rows";
import { makeBookmark, makeCollection } from "./helpers/library-fixtures";

function shelf(id: string, count: number): ShelfGroup {
  return {
    collectionId: id,
    name: id,
    icon: "folder",
    isDefault: false,
    bookmarks: Array.from({ length: count }, (_, index) => makeBookmark(`${id}-${index + 1}`, { collectionId: id })),
  };
}

function input(overrides: Partial<BuildShelfRowsInput>): BuildShelfRowsInput {
  return {
    groups: null,
    bookmarks: [],
    collectionId: "all",
    viewMode: "grid",
    columns: 4,
    previewRows: 2,
    collapsedIds: new Set(),
    expandedIds: new Set(),
    filtering: false,
    showFilterChips: false,
    showQuickAccess: false,
    ...overrides,
  };
}

const types = (rows: readonly ShelfRow[]) => rows.map((row) => row.type);

function bookmarkRows(rows: readonly ShelfRow[]) {
  return rows.flatMap((row) => (row.type === "bookmarks_row" ? [row] : []));
}

describe("layout numbers", () => {
  test("the scroll area pads 24px, or 16px when it is narrower than 760px", () => {
    expect(contentPaddingX(760)).toBe(24);
    expect(contentPaddingX(759)).toBe(16);
  });

  test("cards sit 12px apart, gallery cards 16px, list rows touch", () => {
    expect(cardGap("grid")).toBe(12);
    expect(cardGap("gallery")).toBe(16);
    expect(cardGap("list")).toBe(0);
  });

  test("columns follow the minimum card width", () => {
    expect(columnsForWidth("grid", 860)).toBe(4);
    expect(columnsForWidth("grid", 1108)).toBe(5);
    expect(columnsForWidth("grid", 411)).toBe(1);
    expect(columnsForWidth("grid", 412)).toBe(2);
    expect(columnsForWidth("grid", 0)).toBe(1);
    expect(columnsForWidth("gallery", 860)).toBe(3);
    expect(columnsForWidth("gallery", 487)).toBe(1);
    expect(columnsForWidth("gallery", 488)).toBe(2);
    expect(columnsForWidth("list", 2000)).toBe(1);
  });

  test("a preview holds two or four rows of cards, six or twelve list rows, one or two gallery rows", () => {
    expect(previewCapacity("grid", 2, 4)).toBe(8);
    expect(previewCapacity("grid", 4, 4)).toBe(16);
    expect(previewCapacity("list", 2, 1)).toBe(6);
    expect(previewCapacity("list", 4, 1)).toBe(12);
    expect(previewCapacity("gallery", 2, 3)).toBe(3);
    expect(previewCapacity("gallery", 4, 3)).toBe(6);
    expect(previewCapacity("grid", 0, 4)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("groupBookmarksByShelf", () => {
  const collections = [makeCollection("reading", "home", { name: "Reading", isDefault: true }), makeCollection("projects", "home")];

  test("keeps the collection order and puts everything else in a last shelf", () => {
    const bookmarks = [
      makeBookmark("p1", { collectionId: "projects" }),
      makeBookmark("loose", { collectionId: "" }),
      makeBookmark("r1", { collectionId: "reading" }),
      makeBookmark("orphan", { collectionId: "deleted-collection" }),
    ];
    const groups = groupBookmarksByShelf(bookmarks, collections, "Uncategorized");
    expect(groups.map((group) => group.collectionId)).toEqual(["reading", "projects", UNCATEGORIZED_SHELF_ID]);
    expect(groups[0]).toMatchObject({ name: "Reading", isDefault: true });
    expect(groups[2]).toMatchObject({ name: "Uncategorized", icon: "bookmark", isDefault: false });
    expect(groups[2]?.bookmarks.map((bookmark) => bookmark.id)).toEqual(["loose", "orphan"]);
  });

  test("keeps empty collections and adds no uncategorized shelf without loose bookmarks", () => {
    const groups = groupBookmarksByShelf([makeBookmark("r1", { collectionId: "reading" })], collections, "Uncategorized");
    expect(groups.map((group) => [group.collectionId, group.bookmarks.length])).toEqual([["reading", 1], ["projects", 0]]);
  });
});

describe("buildShelfRows in the all-bookmarks view", () => {
  test("a card shelf past its preview ends with a more cell", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 9)] }));
    expect(types(result.rows)).toEqual(["shelf_header", "bookmarks_row", "bookmarks_row"]);
    const [first, second] = bookmarkRows(result.rows);
    expect(first?.bookmarks.map((bookmark) => bookmark.id)).toEqual(["a-1", "a-2", "a-3", "a-4"]);
    expect(first?.moreCount).toBe(0);
    expect(second?.bookmarks.map((bookmark) => bookmark.id)).toEqual(["a-5", "a-6", "a-7"]);
    expect(second?.moreCount).toBe(2);
    expect(result.viewOrder).toHaveLength(9);
    expect(result.onScreenOrder).toEqual(["a-1", "a-2", "a-3", "a-4", "a-5", "a-6", "a-7"]);
    expect(result.ranges.get("a")).toEqual({ first: 0, last: 2 });
    expect(result.headerIndexes).toEqual([0]);
  });

  test("a shelf that exactly fills its preview has no more cell", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 8)] }));
    expect(bookmarkRows(result.rows).map((row) => [row.bookmarks.length, row.moreCount])).toEqual([[4, 0], [4, 0]]);
    expect(result.onScreenOrder).toHaveLength(8);
  });

  test("the header reports the count, every id, and whether the shelf is collapsed or expanded", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 9)], expandedIds: new Set(["a"]) }));
    const header = result.rows[0];
    expect(header).toMatchObject({ type: "shelf_header", collectionId: "a", name: "a", count: 9, collapsed: false, expanded: true });
    expect(header?.type === "shelf_header" ? header.bookmarkIds : []).toHaveLength(9);
    expect(bookmarkRows(result.rows).map((row) => [row.bookmarks.length, row.moreCount])).toEqual([[4, 0], [4, 0], [1, 0]]);
    expect(result.onScreenOrder).toHaveLength(9);
  });

  test("a list shelf shows six rows and a separate row for the rest", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 9)], viewMode: "list", columns: 1 }));
    expect(types(result.rows)).toEqual([
      "shelf_header",
      "bookmarks_row", "bookmarks_row", "bookmarks_row", "bookmarks_row", "bookmarks_row", "bookmarks_row",
      "shelf_more",
    ]);
    expect(result.rows.at(-1)).toEqual({ type: "shelf_more", collectionId: "a", moreCount: 3 });
    expect(result.onScreenOrder).toEqual(["a-1", "a-2", "a-3", "a-4", "a-5", "a-6"]);
    expect(result.ranges.get("a")).toEqual({ first: 0, last: 7 });
  });

  test("a gallery shelf shows one full row and a separate row for the rest", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 5)], viewMode: "gallery", columns: 3 }));
    expect(types(result.rows)).toEqual(["shelf_header", "bookmarks_row", "shelf_more"]);
    expect(bookmarkRows(result.rows)[0]?.bookmarks).toHaveLength(3);
    expect(result.rows.at(-1)).toEqual({ type: "shelf_more", collectionId: "a", moreCount: 2 });
  });

  test("previewing all rows never cuts a shelf", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 21)], previewRows: 0 }));
    expect(bookmarkRows(result.rows)).toHaveLength(6);
    expect(result.onScreenOrder).toHaveLength(21);
  });

  test("a collapsed shelf keeps its header and its bookmarks in the view order only", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 3), shelf("b", 2)], collapsedIds: new Set(["a"]) }));
    expect(types(result.rows)).toEqual(["shelf_header", "shelf_header", "bookmarks_row"]);
    expect(result.rows[0]).toMatchObject({ collectionId: "a", collapsed: true });
    expect(result.viewOrder).toEqual(["a-1", "a-2", "a-3", "b-1", "b-2"]);
    expect(result.onScreenOrder).toEqual(["b-1", "b-2"]);
    expect(result.ranges.get("a")).toEqual({ first: 0, last: 0 });
    expect(result.ranges.get("b")).toEqual({ first: 1, last: 2 });
    expect(result.headerIndexes).toEqual([0, 1]);
  });

  test("an empty collection shows a drop hint, unless a filter is active", () => {
    const groups = [shelf("a", 2), shelf("b", 0)];
    expect(types(buildShelfRows(input({ groups })).rows)).toEqual(["shelf_header", "bookmarks_row", "shelf_header", "shelf_empty"]);
    expect(types(buildShelfRows(input({ groups, filtering: true })).rows)).toEqual(["shelf_header", "bookmarks_row"]);
  });

  test("no bookmark at all gives the empty state as the only drop row", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 0), shelf("b", 0)], filtering: true }));
    expect(types(result.rows)).toEqual(["empty_state"]);
    expect(result.ranges.get("all")).toEqual({ first: 0, last: 0 });
    expect(types(buildShelfRows(input({ groups: [shelf("a", 0)] })).rows)).toEqual(["empty_state"]);
    expect(types(buildShelfRows(input({ groups: [] })).rows)).toEqual(["empty_state"]);
  });

  test("the filter chips and the quick-access row come first", () => {
    const result = buildShelfRows(input({ groups: [shelf("a", 1)], showFilterChips: true, showQuickAccess: true }));
    expect(types(result.rows)).toEqual(["filter_chips", "quick_access", "shelf_header", "bookmarks_row"]);
    expect(result.headerIndexes).toEqual([2]);
    expect(result.ranges.get("a")).toEqual({ first: 2, last: 3 });
  });
});

describe("buildShelfRows for one collection", () => {
  const bookmarks = Array.from({ length: 10 }, (_, index) => makeBookmark(`b${index + 1}`, { collectionId: "reading" }));

  test("lists every bookmark without a header or a preview", () => {
    const result = buildShelfRows(input({ bookmarks, collectionId: "reading" }));
    expect(types(result.rows)).toEqual(["bookmarks_row", "bookmarks_row", "bookmarks_row"]);
    expect(bookmarkRows(result.rows).map((row) => row.bookmarks.length)).toEqual([4, 4, 2]);
    expect(result.viewOrder).toHaveLength(10);
    expect(result.onScreenOrder).toEqual(result.viewOrder);
    expect(result.ranges.get("reading")).toEqual({ first: 0, last: 2 });
    expect(result.headerIndexes).toEqual([]);
  });

  test("puts one bookmark on each list row", () => {
    const result = buildShelfRows(input({ bookmarks, collectionId: "reading", viewMode: "list", columns: 1 }));
    expect(bookmarkRows(result.rows)).toHaveLength(10);
  });

  test("an empty collection gives the empty state", () => {
    const result = buildShelfRows(input({ collectionId: "reading", showFilterChips: true }));
    expect(types(result.rows)).toEqual(["filter_chips", "empty_state"]);
    expect(result.ranges.get("reading")).toEqual({ first: 1, last: 1 });
  });
});

describe("findBookmarkRowIndex", () => {
  test("finds the row that renders a bookmark, or -1", () => {
    const { rows } = buildShelfRows(input({ groups: [shelf("a", 9)] }));
    expect(findBookmarkRowIndex(rows, "a-1")).toBe(1);
    expect(findBookmarkRowIndex(rows, "a-6")).toBe(2);
    expect(findBookmarkRowIndex(rows, "a-9")).toBe(-1);
    expect(findBookmarkRowIndex(rows, "missing")).toBe(-1);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/shelf-rows.test.ts`
Expected: FAIL — `lib/shelf-rows.ts` does not exist.

- [ ] **Step 3: Write the module**

Create `lib/shelf-rows.ts`:

```ts
import type { PreviewRows } from "@/lib/display-preferences";
import type { Bookmark, Collection } from "@/lib/types";
import type { BookmarkViewMode } from "@/lib/view-preferences";

/** The shelf for bookmarks whose collection is empty or no longer exists. */
export const UNCATEGORIZED_SHELF_ID = "uncategorized";

const GRID_MIN_COLUMN = 200;
const GRID_GAP = 12;
const GALLERY_MIN_COLUMN = 236;
const GALLERY_GAP = 16;
const LIST_ROWS_PER_PREVIEW_ROW = 3;
/** Below this width of the scroll area the layout tightens: less padding, and the sponsored card wraps under the tiles. */
export const NARROW_SCROLL_WIDTH = 760;

/** Left and right padding of the scroll area. */
export function contentPaddingX(scrollWidth: number): number {
  return scrollWidth < NARROW_SCROLL_WIDTH ? 16 : 24;
}

/** Space between cards, both across and down. */
export function cardGap(viewMode: BookmarkViewMode): number {
  if (viewMode === "list") {
    return 0;
  }
  return viewMode === "gallery" ? GALLERY_GAP : GRID_GAP;
}

/** How many cards fit across `contentWidth`, the scroll area's width without its padding. */
export function columnsForWidth(viewMode: BookmarkViewMode, contentWidth: number): number {
  if (viewMode === "list") {
    return 1;
  }
  const minColumn = viewMode === "gallery" ? GALLERY_MIN_COLUMN : GRID_MIN_COLUMN;
  const gap = cardGap(viewMode);
  return Math.max(1, Math.floor((contentWidth + gap) / (minColumn + gap)));
}

/** How many cells a shelf previews; infinite when the preview is off. */
export function previewCapacity(viewMode: BookmarkViewMode, previewRows: PreviewRows, columns: number): number {
  if (previewRows === 0) {
    return Number.POSITIVE_INFINITY;
  }
  if (viewMode === "list") {
    return previewRows * LIST_ROWS_PER_PREVIEW_ROW;
  }
  if (viewMode === "gallery") {
    return columns * (previewRows / 2);
  }
  return columns * previewRows;
}

export interface ShelfGroup {
  /** A collection id, or UNCATEGORIZED_SHELF_ID. */
  collectionId: string;
  name: string;
  icon: string;
  isDefault: boolean;
  bookmarks: readonly Bookmark[];
}

/** One shelf per collection, in the given order, then the uncategorized shelf when it has bookmarks. */
export function groupBookmarksByShelf(
  bookmarks: readonly Bookmark[],
  collections: readonly Collection[],
  uncategorizedName: string,
): ShelfGroup[] {
  const byCollection = new Map<string, Bookmark[]>(collections.map((collection) => [collection.id, []]));
  const uncategorized: Bookmark[] = [];
  for (const bookmark of bookmarks) {
    const shelf = byCollection.get(bookmark.collectionId);
    if (shelf) {
      shelf.push(bookmark);
    } else {
      uncategorized.push(bookmark);
    }
  }
  const groups: ShelfGroup[] = collections.map((collection) => ({
    collectionId: collection.id,
    name: collection.name,
    icon: collection.icon,
    isDefault: collection.isDefault ?? false,
    bookmarks: byCollection.get(collection.id) ?? [],
  }));
  if (uncategorized.length > 0) {
    groups.push({
      collectionId: UNCATEGORIZED_SHELF_ID,
      name: uncategorizedName,
      icon: "bookmark",
      isDefault: false,
      bookmarks: uncategorized,
    });
  }
  return groups;
}

export interface FilterChipsRow {
  type: "filter_chips";
}

export interface QuickAccessRow {
  type: "quick_access";
}

export interface ShelfHeaderRow {
  type: "shelf_header";
  collectionId: string;
  name: string;
  icon: string;
  count: number;
  /** Every bookmark of the shelf under the current filter, shown or not. */
  bookmarkIds: readonly string[];
  collapsed: boolean;
  /** The user asked to see past the preview. */
  expanded: boolean;
}

export interface BookmarksRow {
  type: "bookmarks_row";
  collectionId: string;
  rowIndex: number;
  bookmarks: readonly Bookmark[];
  /** Above zero on a card shelf's last row: the cell after the bookmarks reads "N more". */
  moreCount: number;
}

export interface ShelfMoreRow {
  type: "shelf_more";
  collectionId: string;
  moreCount: number;
}

export interface ShelfEmptyRow {
  type: "shelf_empty";
  collectionId: string;
}

export interface EmptyStateRow {
  type: "empty_state";
}

export type ShelfRow =
  | FilterChipsRow
  | QuickAccessRow
  | ShelfHeaderRow
  | BookmarksRow
  | ShelfMoreRow
  | ShelfEmptyRow
  | EmptyStateRow;

export interface BuildShelfRowsInput {
  /** Shelves in display order for the "All bookmarks" view; null when one collection is selected. */
  groups: readonly ShelfGroup[] | null;
  /** The filtered, sorted bookmarks of the selected collection. Used when `groups` is null. */
  bookmarks: readonly Bookmark[];
  /** The selected collection id, or "all". The empty state and a single collection are keyed by it. */
  collectionId: string;
  viewMode: BookmarkViewMode;
  columns: number;
  previewRows: PreviewRows;
  collapsedIds: ReadonlySet<string>;
  expandedIds: ReadonlySet<string>;
  /** A type, tag or search filter is active: shelves without a match are left out. */
  filtering: boolean;
  showFilterChips: boolean;
  showQuickAccess: boolean;
}

/** First and last row index of a shelf, or of the single collection. */
export interface ShelfRange {
  first: number;
  last: number;
}

export interface ShelfRowsResult {
  rows: ShelfRow[];
  /** Every bookmark of the view in display order, including collapsed and cut-off ones. */
  viewOrder: string[];
  /** Only the bookmarks that have a card on the page. */
  onScreenOrder: string[];
  ranges: Map<string, ShelfRange>;
  /** Indexes of the shelf header rows, ascending. */
  headerIndexes: number[];
}

function pushBookmarkRows(
  rows: ShelfRow[],
  collectionId: string,
  bookmarks: readonly Bookmark[],
  perRow: number,
  moreCount: number,
): void {
  const cells = bookmarks.length + (moreCount > 0 ? 1 : 0);
  for (let rowIndex = 0; rowIndex * perRow < cells; rowIndex += 1) {
    const isLast = (rowIndex + 1) * perRow >= cells;
    rows.push({
      type: "bookmarks_row",
      collectionId,
      rowIndex,
      bookmarks: bookmarks.slice(rowIndex * perRow, (rowIndex + 1) * perRow),
      moreCount: isLast ? moreCount : 0,
    });
  }
}

/** Turns the filtered bookmarks into the rows the virtual list renders. */
export function buildShelfRows(input: BuildShelfRowsInput): ShelfRowsResult {
  const rows: ShelfRow[] = [];
  const viewOrder: string[] = [];
  const onScreenOrder: string[] = [];
  const ranges = new Map<string, ShelfRange>();
  const headerIndexes: number[] = [];
  const perRow = input.viewMode === "list" ? 1 : Math.max(1, input.columns);
  const result: ShelfRowsResult = { rows, viewOrder, onScreenOrder, ranges, headerIndexes };

  if (input.showFilterChips) {
    rows.push({ type: "filter_chips" });
  }
  if (input.showQuickAccess) {
    rows.push({ type: "quick_access" });
  }

  const pushEmptyState = () => {
    rows.push({ type: "empty_state" });
    ranges.set(input.collectionId, { first: rows.length - 1, last: rows.length - 1 });
  };

  if (input.groups === null) {
    if (input.bookmarks.length === 0) {
      pushEmptyState();
      return result;
    }
    const first = rows.length;
    for (const bookmark of input.bookmarks) {
      viewOrder.push(bookmark.id);
      onScreenOrder.push(bookmark.id);
    }
    pushBookmarkRows(rows, input.collectionId, input.bookmarks, perRow, 0);
    ranges.set(input.collectionId, { first, last: rows.length - 1 });
    return result;
  }

  const total = input.groups.reduce((sum, group) => sum + group.bookmarks.length, 0);
  if (total === 0) {
    pushEmptyState();
    return result;
  }

  for (const group of input.groups) {
    if (group.bookmarks.length === 0 && input.filtering) {
      continue;
    }
    const collapsed = input.collapsedIds.has(group.collectionId);
    const expanded = input.expandedIds.has(group.collectionId);
    const bookmarkIds = group.bookmarks.map((bookmark) => bookmark.id);
    const first = rows.length;
    viewOrder.push(...bookmarkIds);
    headerIndexes.push(first);
    rows.push({
      type: "shelf_header",
      collectionId: group.collectionId,
      name: group.name,
      icon: group.icon,
      count: group.bookmarks.length,
      bookmarkIds,
      collapsed,
      expanded,
    });
    if (!collapsed) {
      if (group.bookmarks.length === 0) {
        rows.push({ type: "shelf_empty", collectionId: group.collectionId });
      } else {
        const capacity = expanded ? Number.POSITIVE_INFINITY : previewCapacity(input.viewMode, input.previewRows, perRow);
        const overflows = group.bookmarks.length > capacity;
        const moreInGrid = overflows && input.viewMode === "grid";
        const shownCount = overflows ? (moreInGrid ? capacity - 1 : capacity) : group.bookmarks.length;
        const shown = group.bookmarks.slice(0, shownCount);
        const moreCount = group.bookmarks.length - shown.length;
        for (const bookmark of shown) {
          onScreenOrder.push(bookmark.id);
        }
        pushBookmarkRows(rows, group.collectionId, shown, perRow, moreInGrid ? moreCount : 0);
        if (overflows && !moreInGrid) {
          rows.push({ type: "shelf_more", collectionId: group.collectionId, moreCount });
        }
      }
    }
    ranges.set(group.collectionId, { first, last: rows.length - 1 });
  }
  return result;
}

/** The index of the row that renders a bookmark's card, or -1 when it has none. */
export function findBookmarkRowIndex(rows: readonly ShelfRow[], bookmarkId: string): number {
  return rows.findIndex(
    (row) => row.type === "bookmarks_row" && row.bookmarks.some((bookmark) => bookmark.id === bookmarkId),
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test test/shelf-rows.test.ts`
Expected: PASS — 20 pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add lib/shelf-rows.ts test/shelf-rows.test.ts
git commit -m "feat(content): compute shelf rows, previews and selection orders"
```

### Task 7: Range extractor for sticky and pinned rows

**Files:**
- Create: `test/virtual-range.test.ts`
- Create: `lib/virtual-range.ts`

**Interfaces:**
- Consumes: `defaultRangeExtractor`, `Range` from `@tanstack/react-virtual`.
- Produces: `activeStickyIndex(stickyIndexes: readonly number[], startIndex: number): number | null`; `createRangeExtractor(getStickyIndexes: () => readonly number[], getPinnedIndexes: () => readonly number[]): (range: Range) => number[]`.

- [ ] **Step 1: Write the failing test**

Create `test/virtual-range.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import type { Range } from "@tanstack/react-virtual";
import { activeStickyIndex, createRangeExtractor } from "@/lib/virtual-range";

const range = (startIndex: number, endIndex: number): Range => ({ startIndex, endIndex, overscan: 2, count: 40 });

describe("activeStickyIndex", () => {
  test("is the last sticky row at or above the first visible row", () => {
    expect(activeStickyIndex([2, 9, 30], 0)).toBeNull();
    expect(activeStickyIndex([2, 9, 30], 2)).toBe(2);
    expect(activeStickyIndex([2, 9, 30], 8)).toBe(2);
    expect(activeStickyIndex([2, 9, 30], 9)).toBe(9);
    expect(activeStickyIndex([2, 9, 30], 39)).toBe(30);
    expect(activeStickyIndex([], 5)).toBeNull();
  });
});

describe("createRangeExtractor", () => {
  test("without sticky or pinned rows it is the default extractor", () => {
    const extract = createRangeExtractor(() => [], () => []);
    expect(extract(range(10, 14))).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16]);
  });

  test("keeps the active sticky row rendered when it scrolled out of the range", () => {
    const extract = createRangeExtractor(() => [2, 30], () => []);
    expect(extract(range(20, 22))).toEqual([2, 18, 19, 20, 21, 22, 23, 24]);
  });

  test("adds no sticky row before the first one is reached", () => {
    const extract = createRangeExtractor(() => [5], () => []);
    expect(extract(range(0, 2))).toEqual([0, 1, 2, 3, 4]);
  });

  test("keeps pinned rows rendered and ignores indexes outside the list", () => {
    const extract = createRangeExtractor(() => [], () => [3, 38, 40, -1]);
    expect(extract(range(20, 22))).toEqual([3, 18, 19, 20, 21, 22, 23, 24, 38]);
  });

  test("reads the sticky and pinned rows on every call and returns each index once, ascending", () => {
    let sticky: readonly number[] = [0];
    let pinned: readonly number[] = [];
    const extract = createRangeExtractor(() => sticky, () => pinned);
    expect(extract(range(10, 11))).toEqual([0, 8, 9, 10, 11, 12, 13]);
    sticky = [9];
    pinned = [9, 12];
    expect(extract(range(10, 11))).toEqual([8, 9, 10, 11, 12, 13]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/virtual-range.test.ts`
Expected: FAIL — `lib/virtual-range.ts` does not exist.

- [ ] **Step 3: Write the module**

Create `lib/virtual-range.ts`:

```ts
import { defaultRangeExtractor, type Range } from "@tanstack/react-virtual";

/** The last sticky row at or above the first visible row: the one that sticks to the top. */
export function activeStickyIndex(stickyIndexes: readonly number[], startIndex: number): number | null {
  let active: number | null = null;
  for (const index of stickyIndexes) {
    if (index > startIndex) {
      break;
    }
    active = index;
  }
  return active;
}

/**
 * A range extractor that also renders the active sticky row and every pinned
 * row. `getStickyIndexes` returns ascending indexes; both getters are read on
 * each call, so they can follow the latest rows without a new extractor.
 */
export function createRangeExtractor(
  getStickyIndexes: () => readonly number[],
  getPinnedIndexes: () => readonly number[],
): (range: Range) => number[] {
  return (range) => {
    const indexes = new Set(defaultRangeExtractor(range));
    const sticky = activeStickyIndex(getStickyIndexes(), range.startIndex);
    if (sticky !== null) {
      indexes.add(sticky);
    }
    for (const pinned of getPinnedIndexes()) {
      if (pinned >= 0 && pinned < range.count) {
        indexes.add(pinned);
      }
    }
    return [...indexes].sort((a, b) => a - b);
  };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test test/virtual-range.test.ts`
Expected: PASS — 6 pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add lib/virtual-range.ts test/virtual-range.test.ts
git commit -m "feat(content): add a range extractor for sticky and pinned rows"
```

### Task 8: Card building blocks

The three card variants share five small pieces. They are built and tested on their own here; Task 9 assembles them.

**Files:**
- Create: `test/bookmark-card-parts.test.tsx`
- Create: `components/dashboard/bookmark-card/card-state.ts`
- Create: `components/dashboard/bookmark-card/selection-badge.tsx`
- Create: `components/dashboard/bookmark-card/inline-tags.tsx`
- Create: `components/dashboard/bookmark-card/hover-actions.tsx`
- Create: `components/dashboard/bookmark-card/card-status.tsx`
- Modify: `components/dashboard/shared/bookmark-notes-popover.tsx`

**Interfaces:**
- Consumes: `useSelectionStore` (`@/store/selection-store`), `useSelectionOrders` (`@/components/dashboard/shared/selection-orders`), `isToggleSelectionClick` (`@/lib/platform`), `BookmarkNotesPopover`, the `selection` colours from Task 1, the `bookmarkCard_*` keys from Task 2.
- Produces:
  - `card-state.ts`: `CARD_SURFACE_CLASSES: string`; `interface CardVisualState { selected: boolean; highlighted: boolean }`; `cardStateClassName(state: CardVisualState, surface: "card" | "row"): string`; `interface CardSelection { selectable: boolean; isSelected: boolean; selectionActive: boolean; selectOnClick: (event: React.MouseEvent) => boolean; handleBadgeClick: (event: React.MouseEvent<HTMLButtonElement>) => void; handleMouseDown: (event: React.MouseEvent) => void }`; `useCardSelection(bookmarkId: string): CardSelection`.
  - `selection-badge.tsx`: `SelectionBadge({ title, checked, visible, placement: "corner" | "leading", onClick })`.
  - `inline-tags.tsx`: `InlineTags({ tags, max, pathByTagId, selectedTagIds, onTagClick })`.
  - `hover-actions.tsx`: `HoverActions({ isFavorite, copied, menuOpen, onMenuOpenChange, onToggleFavorite, onCopyUrl, menuItems, className? })`.
  - `card-status.tsx`: `CardStatus({ bookmarkId, notes, isFavorite, className? })`.
  - `BookmarkNotesPopover` accepts `triggerClassName?: string`; its trigger carries `data-no-drag`.

- [ ] **Step 1: Write the failing test**

Create `test/bookmark-card-parts.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { createElement } from "react";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeTag } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let cardState: typeof import("@/components/dashboard/bookmark-card/card-state");
let SelectionBadge: typeof import("@/components/dashboard/bookmark-card/selection-badge").SelectionBadge;
let InlineTags: typeof import("@/components/dashboard/bookmark-card/inline-tags").InlineTags;
let HoverActions: typeof import("@/components/dashboard/bookmark-card/hover-actions").HoverActions;
let CardStatus: typeof import("@/components/dashboard/bookmark-card/card-status").CardStatus;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  cardState = await importFresh<typeof import("@/components/dashboard/bookmark-card/card-state")>(
    "components/dashboard/bookmark-card/card-state.ts",
  );
  ({ SelectionBadge } = await importFresh<typeof import("@/components/dashboard/bookmark-card/selection-badge")>(
    "components/dashboard/bookmark-card/selection-badge.tsx",
  ));
  ({ InlineTags } = await importFresh<typeof import("@/components/dashboard/bookmark-card/inline-tags")>(
    "components/dashboard/bookmark-card/inline-tags.tsx",
  ));
  ({ HoverActions } = await importFresh<typeof import("@/components/dashboard/bookmark-card/hover-actions")>(
    "components/dashboard/bookmark-card/hover-actions.tsx",
  ));
  ({ CardStatus } = await importFresh<typeof import("@/components/dashboard/bookmark-card/card-status")>(
    "components/dashboard/bookmark-card/card-status.tsx",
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
});

describe("cardStateClassName", () => {
  test("a plain card has no state classes", () => {
    expect(cardState.cardStateClassName({ selected: false, highlighted: false }, "card")).toBe("");
  });

  test("a selected card is tinted and ringed with the selection colour", () => {
    const classes = cardState.cardStateClassName({ selected: true, highlighted: false }, "card");
    expect(classes).toContain("var(--selection)_6%");
    expect(classes).toContain("shadow-[0_0_0_1.5px_var(--selection)]");
  });

  test("a selected list row is tinted without a ring", () => {
    const classes = cardState.cardStateClassName({ selected: true, highlighted: false }, "row");
    expect(classes).toContain("bg-selection/10");
    expect(classes).not.toContain("shadow-");
  });

  test("a highlighted card keeps the amber ring", () => {
    expect(cardState.cardStateClassName({ selected: false, highlighted: true }, "card")).toContain("ring-2");
    expect(cardState.cardStateClassName({ selected: false, highlighted: true }, "row")).toContain("ring-amber-500");
  });
});

describe("SelectionBadge", () => {
  const renderBadge = (props: { checked: boolean; visible: boolean; placement: "corner" | "leading"; onClick?: () => void }) => {
    view = render(app, createElement("div", { className: "group" }, createElement(SelectionBadge, {
      title: "Article",
      checked: props.checked,
      visible: props.visible,
      placement: props.placement,
      onClick: props.onClick ?? (() => {}),
    })));
    return getBySelector('[role="checkbox"]');
  };

  test("is a labelled checkbox that does not start drags", () => {
    const handleClick = mock(() => {});
    const badge = renderBadge({ checked: false, visible: false, placement: "corner", onClick: handleClick });
    expect(badge.tagName).toBe("BUTTON");
    expect(badge.getAttribute("aria-label")).toBe("bookmarkCard_select[Article]");
    expect(badge.getAttribute("aria-checked")).toBe("false");
    expect(badge.hasAttribute("data-no-drag")).toBe(true);
    click(badge);
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  test("an unchecked badge is hidden until the card is hovered or a selection is active", () => {
    expect(renderBadge({ checked: false, visible: false, placement: "corner" }).className).toContain("opacity-0");
    view?.unmount();
    expect(renderBadge({ checked: false, visible: true, placement: "corner" }).className).not.toContain("opacity-0");
  });

  test("a checked badge is filled and always shown", () => {
    const badge = renderBadge({ checked: true, visible: false, placement: "corner" });
    expect(badge.getAttribute("aria-checked")).toBe("true");
    expect(badge.className).toContain("bg-selection");
    expect(badge.className).not.toContain("opacity-0");
  });

  test("the corner badge is 16px and sticks out of the corner; the leading one is 14px in the row", () => {
    const corner = renderBadge({ checked: false, visible: true, placement: "corner" });
    expect(corner.getAttribute("data-selection-badge")).toBe("corner");
    expect(corner.className).toContain("size-4");
    expect(corner.className).toContain("-left-[5px]");
    expect(corner.className).toContain("-top-[5px]");
    view?.unmount();
    const leading = renderBadge({ checked: false, visible: true, placement: "leading" });
    expect(leading.getAttribute("data-selection-badge")).toBe("leading");
    expect(leading.className).toContain("size-3.5");
    expect(leading.className).not.toContain("absolute -left");
  });
});

describe("InlineTags", () => {
  const tags = [
    makeTag("frontend", "Frontend", { color: "bg-emerald-500/10 text-emerald-500" }),
    makeTag("react", "React", { parentId: "frontend" }),
    makeTag("css", "CSS"),
  ];
  const paths = new Map([["frontend", "Frontend"], ["react", "Frontend › React"], ["css", "CSS"]]);

  test("writes each tag as #name in the tag's text colour, without its background", () => {
    view = render(app, createElement(InlineTags, { tags, max: 3, pathByTagId: paths, selectedTagIds: [], onTagClick: () => {} }));
    const frontend = getBySelector('button[data-tag-id="frontend"]');
    expect(frontend.textContent).toBe("#Frontend");
    expect(frontend.className).toContain("text-emerald-500");
    expect(frontend.className).not.toContain("bg-emerald-500/10");
    expect(frontend.hasAttribute("data-no-drag")).toBe(true);
  });

  test("names a nested tag by its full path and marks selected tags", () => {
    view = render(app, createElement(InlineTags, { tags, max: 3, pathByTagId: paths, selectedTagIds: ["react"], onTagClick: () => {} }));
    const react = getBySelector('button[data-tag-id="react"]');
    expect(react.getAttribute("aria-label")).toBe("Frontend › React");
    expect(react.getAttribute("aria-pressed")).toBe("true");
    expect(getBySelector('button[data-tag-id="css"]').getAttribute("aria-pressed")).toBe("false");
  });

  test("shows at most max tags and counts the rest", () => {
    view = render(app, createElement(InlineTags, { tags, max: 2, pathByTagId: paths, selectedTagIds: [], onTagClick: () => {} }));
    expect(document.querySelectorAll("button[data-tag-id]")).toHaveLength(2);
    expect(getBySelector("[data-tag-overflow]").textContent).toBe("+1");
  });

  test("a click reports the tag and does not reach the card", () => {
    const handleTagClick = mock((_tagId: string) => {});
    const handleCardClick = mock(() => {});
    view = render(app, createElement("div", { onClick: handleCardClick },
      createElement(InlineTags, { tags, max: 3, pathByTagId: paths, selectedTagIds: [], onTagClick: handleTagClick }),
    ));
    click(getBySelector('button[data-tag-id="css"]'));
    expect(handleTagClick).toHaveBeenCalledWith("css");
    expect(handleCardClick).not.toHaveBeenCalled();
  });

  test("renders nothing without tags", () => {
    view = render(app, createElement(InlineTags, { tags: [], max: 2, pathByTagId: paths, selectedTagIds: [], onTagClick: () => {} }));
    expect(view.container.innerHTML).toBe("");
  });
});

describe("HoverActions", () => {
  const renderActions = (isFavorite: boolean, handlers: { onToggleFavorite?: () => void; onCopyUrl?: () => void; onCardClick?: () => void } = {}) => {
    view = render(app, createElement("div", { className: "group", onClick: handlers.onCardClick ?? (() => {}) },
      createElement(HoverActions, {
        isFavorite,
        copied: false,
        menuOpen: false,
        onMenuOpenChange: () => {},
        onToggleFavorite: handlers.onToggleFavorite ?? (() => {}),
        onCopyUrl: handlers.onCopyUrl ?? (() => {}),
        menuItems: null,
      }),
    ));
  };

  test("offers favourite, copy link and the menu, and does not start drags", () => {
    renderActions(false);
    expect(getBySelector("[data-hover-actions]").hasAttribute("data-no-drag")).toBe(true);
    expect(getBySelector('[aria-label="bookmarkCard_favorite"]').getAttribute("aria-pressed")).toBe("false");
    expect(getBySelector('[aria-label="bookmarkCard_copyLink"]')).toBeTruthy();
    expect(getBySelector('[aria-label="bookmarkCard_moreActions"]')).toBeTruthy();
  });

  test("a favourite's button reads as remove and is pressed", () => {
    renderActions(true);
    expect(getBySelector('[aria-label="bookmarkCard_unfavorite"]').getAttribute("aria-pressed")).toBe("true");
  });

  test("clicks run the action without opening the card", () => {
    const onToggleFavorite = mock(() => {});
    const onCopyUrl = mock(() => {});
    const onCardClick = mock(() => {});
    renderActions(false, { onToggleFavorite, onCopyUrl, onCardClick });
    click(getBySelector('[aria-label="bookmarkCard_favorite"]'));
    click(getBySelector('[aria-label="bookmarkCard_copyLink"]'));
    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    expect(onCopyUrl).toHaveBeenCalledTimes(1);
    expect(onCardClick).not.toHaveBeenCalled();
  });
});

describe("CardStatus", () => {
  test("shows the notes button and the favourite mark only when they apply", () => {
    view = render(app, createElement(CardStatus, { bookmarkId: "b1", notes: "", isFavorite: false }));
    expect(view.container.innerHTML).toBe("");
    view.unmount();

    view = render(app, createElement(CardStatus, { bookmarkId: "b1", notes: "Read this", isFavorite: true }));
    const notes = getBySelector('[aria-label="bookmarkNotes_show"]');
    expect(notes.hasAttribute("data-no-drag")).toBe(true);
    expect(notes.className).toContain("size-5");
    expect(getBySelector('[aria-label="bookmarkCard_isFavorite"]')).toBeTruthy();
  });

  test("whitespace-only notes have no button", () => {
    view = render(app, createElement(CardStatus, { bookmarkId: "b1", notes: " \n ", isFavorite: true }));
    expect(document.querySelector('[aria-label="bookmarkNotes_show"]')).toBeNull();
    expect(getBySelector('[aria-label="bookmarkCard_isFavorite"]')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/bookmark-card-parts.test.tsx`
Expected: FAIL — the `bookmark-card/` modules do not exist.

- [ ] **Step 3: Write the state helpers**

Create `components/dashboard/bookmark-card/card-state.ts`:

```ts
import * as React from "react";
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
  "ring-2 ring-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.3)] bg-amber-50/50 dark:ring-amber-400 dark:shadow-[0_0_20px_rgba(251,191,36,0.2)] dark:bg-amber-950/20 animate-pulse-subtle";
const SELECTED_CARD_CLASSES =
  "bg-[color-mix(in_oklab,var(--selection)_6%,var(--card))] shadow-[0_0_0_1.5px_var(--selection)] hover:shadow-[0_0_0_1.5px_var(--selection)] dark:shadow-[0_0_0_1.5px_var(--selection)] dark:hover:shadow-[0_0_0_1.5px_var(--selection)]";
const SELECTED_ROW_CLASSES = "bg-selection/10 hover:bg-selection/10";

/** The surface of a card or gallery tile: no border, a faint outline and shadow that deepen on hover. */
export const CARD_SURFACE_CLASSES =
  "bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_2px_rgb(0_0_0/0.04)] hover:shadow-[0_0_0_1px_rgb(0_0_0/0.11),0_4px_14px_rgb(0_0_0/0.07)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.07)] dark:hover:shadow-[0_0_0_1px_rgb(255_255_255/0.17),0_6px_18px_rgb(0_0_0/0.5)]";

/**
 * The classes of a card's states, to be merged after its base classes.
 * "card" is a card or a gallery tile, "row" a list row.
 */
export function cardStateClassName(state: CardVisualState, surface: "card" | "row"): string {
  return cn(
    state.highlighted && HIGHLIGHTED_CLASSES,
    state.selected && (surface === "card" ? SELECTED_CARD_CLASSES : SELECTED_ROW_CLASSES),
  );
}

export interface CardSelection {
  /** False outside a selectable view: the card has no badge and always opens on click. */
  selectable: boolean;
  isSelected: boolean;
  /** At least one bookmark of the view is selected. */
  selectionActive: boolean;
  /** Handles a card click that selects (Shift, Cmd/Ctrl, or any click during a selection); false when it did not. */
  selectOnClick: (event: React.MouseEvent) => boolean;
  handleBadgeClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** Shift+click selects a range of cards, not the page text between them. */
  handleMouseDown: (event: React.MouseEvent) => void;
}

export function useCardSelection(bookmarkId: string): CardSelection {
  const orders = useSelectionOrders();
  const selectable = orders !== null;
  const isSelected = useSelectionStore((s) => selectable && s.selectedIds.has(bookmarkId));
  const selectionActive = useSelectionStore((s) => selectable && s.selectedIds.size > 0);
  const toggle = useSelectionStore((s) => s.toggle);
  const selectRange = useSelectionStore((s) => s.selectRange);

  const selectOnClick = React.useCallback((event: React.MouseEvent): boolean => {
    if (!orders) {
      return false;
    }
    if (event.shiftKey) {
      selectRange(orders.current.onScreenOrder, bookmarkId);
      return true;
    }
    if (isToggleSelectionClick(event) || selectionActive) {
      toggle(bookmarkId);
      return true;
    }
    return false;
  }, [orders, selectionActive, selectRange, toggle, bookmarkId]);

  const handleBadgeClick = React.useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (orders && event.shiftKey) {
      selectRange(orders.current.onScreenOrder, bookmarkId);
      return;
    }
    toggle(bookmarkId);
  }, [orders, selectRange, toggle, bookmarkId]);

  const handleMouseDown = React.useCallback((event: React.MouseEvent) => {
    if (selectable && event.shiftKey) {
      event.preventDefault();
    }
  }, [selectable]);

  return { selectable, isSelected, selectionActive, selectOnClick, handleBadgeClick, handleMouseDown };
}
```

- [ ] **Step 4: Write the selection badge**

Create `components/dashboard/bookmark-card/selection-badge.tsx`:

```tsx
import type * as React from "react";
import { Check } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

interface SelectionBadgeProps {
  title: string;
  checked: boolean;
  /** Shown without hovering, i.e. while any bookmark of the view is selected. */
  visible: boolean;
  /** "corner" sticks out of a card's top-left corner; "leading" sits at the start of a list row. */
  placement: "corner" | "leading";
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * The selection control of a card. It never replaces the site icon. The
 * `before` box extends the clickable area 6px beyond the visible circle.
 */
export function SelectionBadge({ title, checked, visible, placement, onClick }: SelectionBadgeProps) {
  const { t } = useTranslation();
  const corner = placement === "corner";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={t("bookmarkCard_select", [title])}
      data-no-drag=""
      data-selection-badge={placement}
      onClick={onClick}
      className={cn(
        "z-[3] flex shrink-0 items-center justify-center rounded-full transition-opacity duration-[120ms] before:absolute before:-inset-1.5 before:content-[''] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        corner ? "absolute -left-[5px] -top-[5px] size-4" : "relative size-3.5",
        checked && "bg-selection text-selection-foreground",
        checked && corner && "shadow-[0_0_0_2px_var(--canvas)]",
        !checked && "text-transparent hover:text-selection",
        !checked && corner && "bg-card shadow-[inset_0_0_0_1.5px_var(--muted-foreground),0_1px_2px_rgb(0_0_0/0.12)] hover:shadow-[inset_0_0_0_1.5px_var(--selection),0_1px_2px_rgb(0_0_0/0.12)]",
        !checked && !corner && "shadow-[inset_0_0_0_1.5px_var(--muted-foreground)] hover:shadow-[inset_0_0_0_1.5px_var(--selection)]",
        !checked && !visible && "opacity-0 group-hover:opacity-100",
      )}
    >
      <Check className={corner ? "size-2.5" : "size-[9px]"} strokeWidth={3} />
    </button>
  );
}
```

- [ ] **Step 5: Write the inline tags**

Create `components/dashboard/bookmark-card/inline-tags.tsx`:

```tsx
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Tag } from "@/lib/types";
import { cn } from "@/lib/utils";

interface InlineTagsProps {
  tags: readonly Tag[];
  /** Tags shown before the "+N" count. */
  max: number;
  /** Full path of each tag, e.g. "Frontend › React"; the accessible name and the tooltip. */
  pathByTagId: ReadonlyMap<string, string>;
  /** Tags currently used as filters. */
  selectedTagIds: readonly string[];
  onTagClick: (tagId: string) => void;
}

/** A tag's colour is stored as "bg-… text-…"; inline tags use only the text colour. */
function textColorClass(color: string): string {
  return color.split(" ").filter((name) => name.startsWith("text-")).join(" ") || "text-muted-foreground";
}

interface InlineTagProps {
  tag: Tag;
  path: string | undefined;
  pressed: boolean;
  onTagClick: (tagId: string) => void;
}

function InlineTag({ tag, path, pressed, onTagClick }: InlineTagProps) {
  const button = (
    <button
      type="button"
      data-tag-id={tag.id}
      data-no-drag=""
      aria-label={path ?? tag.name}
      aria-pressed={pressed}
      onClick={(event) => {
        event.stopPropagation();
        onTagClick(tag.id);
      }}
      onMouseDown={(event) => {
        event.stopPropagation();
      }}
      className={cn(
        "shrink-0 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        textColorClass(tag.color),
        pressed && "font-medium underline",
      )}
    >
      <span aria-hidden="true">#</span>
      {tag.name}
    </button>
  );
  if (path === undefined || path === tag.name) {
    return button;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="top">{path}</TooltipContent>
    </Tooltip>
  );
}

/** A bookmark's tags written as `#name`; each one toggles the tag filter. */
export function InlineTags({ tags, max, pathByTagId, selectedTagIds, onTagClick }: InlineTagsProps) {
  if (tags.length === 0) {
    return null;
  }
  const visible = tags.slice(0, max);
  const overflow = tags.length - visible.length;
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {visible.map((tag) => (
        <InlineTag
          key={tag.id}
          tag={tag}
          path={pathByTagId.get(tag.id)}
          pressed={selectedTagIds.includes(tag.id)}
          onTagClick={onTagClick}
        />
      ))}
      {overflow > 0 && (
        <span data-tag-overflow="" className="shrink-0 text-muted-foreground">+{overflow}</span>
      )}
    </span>
  );
}
```

- [ ] **Step 6: Write the hover actions**

Create `components/dashboard/bookmark-card/hover-actions.tsx`:

```tsx
import type * as React from "react";
import { Check, Copy, Heart, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

interface HoverActionsProps {
  isFavorite: boolean;
  /** The link was copied a moment ago. */
  copied: boolean;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onToggleFavorite: () => void;
  onCopyUrl: () => void;
  /** The ⋯ menu's items, rendered with the dropdown primitives. */
  menuItems: React.ReactNode;
  className?: string;
}

/**
 * Favourite, copy link and the ⋯ menu, floating over a card's top-right corner
 * so they never push the title. They show on hover, on keyboard focus inside
 * the card (the card is a `group`), and while the menu is open. Touch devices
 * have no hover, so the ⋯ button alone stays visible there.
 */
export function HoverActions({
  isFavorite,
  copied,
  menuOpen,
  onMenuOpenChange,
  onToggleFavorite,
  onCopyUrl,
  menuItems,
  className,
}: HoverActionsProps) {
  const { t } = useTranslation();
  return (
    <div
      data-hover-actions=""
      data-no-drag=""
      onClick={(event) => event.stopPropagation()}
      className={cn(
        "absolute right-1.5 top-1.5 z-[2] flex items-center gap-px rounded-lg bg-card p-0.5 shadow-[0_0_0_1px_rgb(0_0_0/0.11),0_4px_14px_rgb(0_0_0/0.07)] transition-opacity duration-[120ms] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.17),0_6px_18px_rgb(0_0_0/0.5)]",
        !menuOpen && "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
        className,
      )}
    >
      {copied && (
        <div className="pointer-events-none absolute bottom-full right-0 mb-1 whitespace-nowrap rounded bg-green-500 px-1.5 py-0.5 text-xs font-medium text-white animate-in fade-in slide-in-from-bottom-2 duration-150">
          {t("bookmarkCard_copied")}
        </div>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="[@media(hover:none)]:hidden"
        aria-label={t(isFavorite ? "bookmarkCard_unfavorite" : "bookmarkCard_favorite")}
        aria-pressed={isFavorite}
        onClick={onToggleFavorite}
      >
        <Heart className={cn("size-3.5", isFavorite && "fill-red-500 text-red-500")} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="[@media(hover:none)]:hidden"
        aria-label={t("bookmarkCard_copyLink")}
        onClick={onCopyUrl}
      >
        {copied ? <Check className="size-3.5 text-green-500" /> : <Copy className="size-3.5" />}
      </Button>
      <DropdownMenu open={menuOpen} onOpenChange={onMenuOpenChange}>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-xs" aria-label={t("bookmarkCard_moreActions")}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">{menuItems}</DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
```

- [ ] **Step 7: Let the notes button shrink and mark it**

In `components/dashboard/shared/bookmark-notes-popover.tsx`, replace:

```tsx
import { linkifySegments } from "@/lib/linkify";

interface BookmarkNotesPopoverProps {
  bookmarkId: string;
  notes: string;
}
```

with:

```tsx
import { linkifySegments } from "@/lib/linkify";
import { cn } from "@/lib/utils";

interface BookmarkNotesPopoverProps {
  bookmarkId: string;
  notes: string;
  /** Extra classes for the button, e.g. a smaller size inside a card's meta line. */
  triggerClassName?: string;
}
```

In `components/dashboard/shared/bookmark-notes-popover.tsx`, replace:

```tsx
export function BookmarkNotesPopover({ bookmarkId, notes }: BookmarkNotesPopoverProps) {
```

with:

```tsx
export function BookmarkNotesPopover({ bookmarkId, notes, triggerClassName }: BookmarkNotesPopoverProps) {
```

In `components/dashboard/shared/bookmark-notes-popover.tsx`, replace:

```tsx
          className="shrink-0"
          aria-label={t("bookmarkNotes_show")}
```

with:

```tsx
          className={cn("shrink-0", triggerClassName)}
          data-no-drag=""
          aria-label={t("bookmarkNotes_show")}
```

- [ ] **Step 8: Write the status icons**

Create `components/dashboard/bookmark-card/card-status.tsx`:

```tsx
import { Heart } from "lucide-react";
import { BookmarkNotesPopover } from "@/components/dashboard/shared/bookmark-notes-popover";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

interface CardStatusProps {
  bookmarkId: string;
  notes: string;
  isFavorite: boolean;
  className?: string;
}

/** The notes button and the favourite mark at the end of a card's meta line. */
export function CardStatus({ bookmarkId, notes, isFavorite, className }: CardStatusProps) {
  const { t } = useTranslation();
  const hasNotes = notes.trim() !== "";
  if (!hasNotes && !isFavorite) {
    return null;
  }
  return (
    <span className={cn("flex shrink-0 items-center gap-1", className)}>
      {hasNotes && (
        <BookmarkNotesPopover bookmarkId={bookmarkId} notes={notes} triggerClassName="size-5 text-muted-foreground" />
      )}
      {isFavorite && (
        <Heart role="img" aria-label={t("bookmarkCard_isFavorite")} className="size-3.5 fill-red-500 text-red-500" />
      )}
    </span>
  );
}
```

- [ ] **Step 9: Run the tests**

Run: `bun test test/bookmark-card-parts.test.tsx test/bookmark-notes-popover.test.tsx`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 10: Commit**

```bash
git add components/dashboard/bookmark-card components/dashboard/shared/bookmark-notes-popover.tsx test/bookmark-card-parts.test.tsx
git commit -m "feat(cards): add the selection badge, inline tags and hover actions"
```

### Task 9: The card and gallery variants

`BookmarkCard` moves into its folder and is rebuilt from the Task 8 parts. This task covers the two variants that exist today (`grid`, `gallery`) plus the compact card; Task 10 adds the list row. The grip handle is removed: after the 250ms hold the card body already starts the drag.

**Files:**
- Create: `components/dashboard/bookmark-card/use-bookmark-card.tsx`
- Create: `components/dashboard/bookmark-card/grid-card.tsx`
- Create: `components/dashboard/bookmark-card/gallery-card.tsx`
- Create: `components/dashboard/bookmark-card/index.tsx`
- Delete: `components/dashboard/bookmark-card.tsx`
- Modify: `components/dashboard/content.tsx` (stop passing the handle props)
- Modify: `test/bookmark-card-gallery.test.tsx`, `test/bookmark-card-menu.test.tsx`, `test/bookmark-selection.test.tsx`, `test/bookmark-notes-popover.test.tsx`, `test/tag-path-display.test.tsx`

**Interfaces:**
- Consumes: everything Task 8 produces; `BookmarkMenuItems`, `contextMenuPrimitives`, `dropdownMenuPrimitives`; `BookmarkCover` and `coverHost` from `@/components/dashboard/bookmark-cover`; `smartOpenUrl`, `openInNewTab`; `openBookmarkDialog`; `useTagTree`, `displayTagPath`.
- Produces:
  - `use-bookmark-card.tsx`: `interface BookmarkCardModel extends CardSelection { tags: readonly Tag[]; pathByTagId: ReadonlyMap<string, string>; selectedTagIds: readonly string[]; host: string; notes: string; copied: boolean; menuOpen: boolean; setMenuOpen: (open: boolean) => void; handleCardClick: (event: React.MouseEvent) => void; handleToggleFavorite: () => void; handleCopyUrl: () => void; handleTagClick: (tagId: string) => void; renderMenuItems: (menu: MenuPrimitives) => React.ReactNode }`; `useBookmarkCard(bookmark: Bookmark): BookmarkCardModel`.
  - `index.tsx`: `interface BookmarkCardProps { bookmark: Bookmark; variant?: BookmarkViewMode; compact?: boolean; isHighlighted?: boolean }`; `BookmarkCard` (memoized); re-exports `SelectionBadge`.
  - `@/components/dashboard/bookmark-card` now resolves to `bookmark-card/index.tsx`. Tests load it fresh from `components/dashboard/bookmark-card/index.tsx`.

- [ ] **Step 1: Rewrite the card structure test**

Replace the contents of `test/bookmark-card-gallery.test.tsx` with:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { act, createElement } from "react";
import type { Bookmark } from "@/lib/types";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeBookmark, makeTag } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;

const covered = makeBookmark("covered", { title: "Covered", collectionId: "reading", imageUrl: "https://cdn.example.com/covered.png" });
const bare = makeBookmark("bare", { title: "Bare", url: "https://www.bare.example.com/page", collectionId: "reading" });
const tagged = makeBookmark("tagged", { title: "Tagged", collectionId: "reading", tags: ["a", "b", "c"] });

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  app.useWorkspaceStore.setState({ tags: [makeTag("a", "Alpha"), makeTag("b", "Beta"), makeTag("c", "Gamma")] });
  app.useBookmarksStore.setState({ selectedTags: [] });
  act(() => useSelectionStore.getState().clear());
});

function renderCard(bookmark: Bookmark, variant: BookmarkViewMode, compact = false): HTMLElement {
  view = render(app, createElement(SelectionOrdersProvider, {
    viewOrder: [bookmark.id, "other"],
    onScreenOrder: [bookmark.id, "other"],
    children: createElement(BookmarkCard, { bookmark, variant, compact }),
  }));
  return getBySelector(`[data-bookmark-id="${bookmark.id}"]`);
}

test("a gallery card shows the cover above a two-line title and the site's host", () => {
  const card = renderCard(covered, "gallery");

  expect(card.firstElementChild?.hasAttribute("data-bookmark-cover")).toBe(true);
  expect(card.querySelector("[data-bookmark-cover] img")?.getAttribute("src")).toBe("https://cdn.example.com/covered.png");
  expect(card.querySelector("h3")?.className).toContain("line-clamp-2");
  expect(card.textContent).toContain("example.com");
  expect(card.textContent).not.toContain("https://example.com/covered");
  expect(card.querySelector('[title="https://example.com/covered"]')?.textContent).toBe("example.com");
  expect(card.querySelector('[aria-label="bookmarkCard_moreActions"]')).not.toBeNull();
});

test("a gallery card without a cover shows the site's placeholder", () => {
  const card = renderCard(bare, "gallery");
  expect(card.querySelector("[data-bookmark-cover] [data-cover-placeholder]")?.textContent).toBe("bare.example.com");
});

test("a gallery card with tags shows them instead of the host", () => {
  const card = renderCard(tagged, "gallery");
  expect(card.querySelectorAll("button[data-tag-id]")).toHaveLength(2);
  expect(card.querySelector("[data-tag-overflow]")?.textContent).toBe("+1");
  expect(card.querySelector("[data-card-host]")).toBeNull();
});

test("the selection badge is a direct child of the card, never part of the cover or the icon", () => {
  for (const variant of ["gallery", "grid"] as const) {
    view?.unmount();
    act(() => useSelectionStore.getState().clear());
    const card = renderCard(covered, variant);
    const boxes = card.querySelectorAll('[role="checkbox"]');
    expect(boxes).toHaveLength(1);
    expect(boxes[0]?.parentElement).toBe(card);
    expect(boxes[0]?.getAttribute("data-selection-badge")).toBe("corner");
    expect(boxes[0]?.closest("[data-bookmark-cover]")).toBeNull();
    expect(card.querySelector('[data-card-icon] [role="checkbox"]')).toBeNull();

    click(getBySelector('[data-bookmark-id="covered"] [role="checkbox"]'));

    expect(useSelectionStore.getState().selectedIds.has("covered")).toBe(true);
    expect(getBySelector('[data-bookmark-id="covered"] [role="checkbox"]').getAttribute("aria-checked")).toBe("true");
    expect(getBySelector('[data-bookmark-id="covered"]').hasAttribute("data-selected")).toBe(true);
  }
});

test("a card has no cover: the icon, a two-line title, then the host and at most two tags", () => {
  const card = renderCard(tagged, "grid");
  expect(card.querySelector("[data-bookmark-cover]")).toBeNull();
  expect(card.querySelector("[data-card-icon]")).not.toBeNull();
  expect(card.querySelector("h3")?.className).toContain("line-clamp-2");
  expect(card.className).toContain("h-20");
  expect(card.querySelector("[data-card-host]")?.textContent).toBe("example.com");
  expect(card.querySelector("[data-card-host]")?.getAttribute("title")).toBe("https://example.com/tagged");
  expect(card.querySelectorAll("button[data-tag-id]")).toHaveLength(2);
  expect(card.querySelector("[data-tag-overflow]")?.textContent).toBe("+1");
});

test("an address that does not parse is shown as it is", () => {
  const card = renderCard(makeBookmark("odd", { title: "Odd", url: "not a url" }), "grid");
  expect(card.querySelector("[data-card-host]")?.textContent).toBe("not a url");
});

test("a compact card is one line: the icon and a single-line title", () => {
  const card = renderCard(tagged, "grid", true);
  expect(card.className).toContain("h-12");
  expect(card.querySelector("h3")?.className).toContain("truncate");
  expect(card.querySelector("[data-card-host]")).toBeNull();
  expect(card.querySelector("button[data-tag-id]")).toBeNull();
});

test("the hover actions are not rendered while a selection is active", () => {
  const card = renderCard(covered, "grid");
  expect(card.querySelector("[data-hover-actions]")).not.toBeNull();
  act(() => useSelectionStore.getState().setMany(["other"], true));
  expect(getBySelector('[data-bookmark-id="covered"]').querySelector("[data-hover-actions]")).toBeNull();
});

test("a highlighted card keeps the amber ring", () => {
  view = render(app, createElement(BookmarkCard, { bookmark: covered, variant: "grid", isHighlighted: true }));
  expect(getBySelector('[data-bookmark-id="covered"]').className).toContain("ring-2");
});
```

- [ ] **Step 2: Point the other card tests at the new module and drop the handle**

In `test/bookmark-card-menu.test.tsx`, replace:

```ts
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>(
    "components/dashboard/bookmark-card.tsx",
  ));
```

with:

```ts
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>(
    "components/dashboard/bookmark-card/index.tsx",
  ));
```

In `test/bookmark-card-menu.test.tsx`, replace:

```ts
        createElement(BookmarkCard, { bookmark: article, variant, dragHandleProps: { "data-drag-handle": true } }),
```

with:

```ts
        createElement(BookmarkCard, { bookmark: article, variant }),
```

In `test/bookmark-card-menu.test.tsx`, replace:

```ts
      expect(activates(getBySelector('[data-bookmark-id="b1"] h3'))).toBe(true);
      const handleOptions: PointerSensorOptions = { activationConstraint: { delay: 250, tolerance: 5 } };
      expect(activates(getBySelector("[data-drag-handle]"), handleOptions)).toBe(true);
      expect(handleOptions.activationConstraint).toEqual({ distance: 1 });
    });
```

with:

```ts
      expect(activates(getBySelector('[data-bookmark-id="b1"] h3'))).toBe(true);
      expect(document.querySelector("[data-drag-handle]")).toBeNull();
    });
```

In `test/bookmark-card-menu.test.tsx`, replace:

```ts
    test("card clicks still open the bookmark and drag handle pointer events remain available", () => {
      const handleDragStart = mock(() => {});
      view?.rerender(createElement(BookmarkCard, {
        bookmark: article,
        variant,
        dragHandleProps: { "data-drag-handle": true, onPointerDown: handleDragStart },
      }));
      const handle = getBySelector("[data-drag-handle]");
      act(() => {
        handle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }));
      });
      expect(handleDragStart).toHaveBeenCalledTimes(1);
      click(handle);
      expect(smartOpenUrl).not.toHaveBeenCalled();
      click(getBySelector('[data-bookmark-id="b1"]'));
      expect(smartOpenUrl).toHaveBeenCalledWith(article.url);
    });
```

with:

```ts
    test("a click on the card opens the bookmark, and the card has no drag handle", () => {
      expect(document.querySelector("[data-drag-handle]")).toBeNull();
      click(getBySelector('[data-bookmark-id="b1"]'));
      expect(smartOpenUrl).toHaveBeenCalledWith(article.url);
    });
```

In `test/bookmark-selection.test.tsx`, replace:

```ts
import { click, getBySelector, getByText, installAppModules, openDropdown, pressKey, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
```

with:

```ts
import { click, getBySelector, getByText, installAppModules, pressKey, render, rightClick, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
```

In `test/bookmark-selection.test.tsx`, replace:

```ts
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card.tsx"));
```

with:

```ts
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
```

In `test/bookmark-selection.test.tsx`, replace:

```ts
  test("large cards expose the same selectable checkbox, on the cover", () => {
    act(() => { app.useBookmarksStore.setState({ viewMode: "gallery" }); });
    expect(checkbox("c").closest("[data-bookmark-cover]")).not.toBeNull();
```

with:

```ts
  test("gallery cards expose the same selectable checkbox, at the card's corner", () => {
    act(() => { app.useBookmarksStore.setState({ viewMode: "gallery" }); });
    expect(checkbox("c").closest("[data-bookmark-cover]")).toBeNull();
    expect(checkbox("c").parentElement).toBe(card("c"));
```

In `test/bookmark-selection.test.tsx`, replace:

```ts
  test("the explicit menu open action still opens while a selection is active", async () => {
    click(checkbox("a"));
    await act(async () => {
      openDropdown(getBySelector('[data-bookmark-id="b"] [aria-label="bookmarkCard_moreActions"]'));
    });
```

with:

```ts
  test("the right-click menu's open action still opens while a selection is active", async () => {
    click(checkbox("a"));
    expect(document.querySelector('[data-bookmark-id="b"] [data-hover-actions]')).toBeNull();
    await act(async () => {
      rightClick(card("b"));
    });
```

In `test/bookmark-notes-popover.test.tsx`, replace:

```ts
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card.tsx"));
```

with:

```ts
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
```

In `test/tag-path-display.test.tsx`, replace:

```ts
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card.tsx"));
```

with:

```ts
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
```

In `test/tag-path-display.test.tsx`, replace:

```ts
  expect(tagBtn.textContent?.trim()).toBe("Child");
```

with:

```ts
  expect(tagBtn.textContent?.trim()).toBe("#Child");
```

- [ ] **Step 3: Run the card tests to verify they fail**

Run: `bun test test/bookmark-card-gallery.test.tsx test/bookmark-card-menu.test.tsx`
Expected: FAIL — `components/dashboard/bookmark-card/index.tsx` does not exist.

- [ ] **Step 4: Write the shared card hook**

Create `components/dashboard/bookmark-card/use-bookmark-card.tsx`:

```tsx
import * as React from "react";
import { coverHost } from "@/components/dashboard/bookmark-cover";
import { BookmarkMenuItems } from "@/components/dashboard/shared/bookmark-menu-items";
import type { MenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { useTagTree } from "@/hooks/use-tag-tree";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { openInNewTab, smartOpenUrl } from "@/lib/chrome/tabs";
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
  selectedTagIds: readonly string[];
  /** The address without "www.", or the whole address when it does not parse. */
  host: string;
  notes: string;
  copied: boolean;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  handleCardClick: (event: React.MouseEvent) => void;
  handleToggleFavorite: () => void;
  handleCopyUrl: () => void;
  handleTagClick: (tagId: string) => void;
  renderMenuItems: (menu: MenuPrimitives) => React.ReactNode;
}

/** Everything the three card variants share: selection, tags, actions and the menu. */
export function useBookmarkCard(bookmark: Bookmark): BookmarkCardModel {
  const toggleFavorite = useBookmarksStore((s) => s.toggleFavorite);
  const archiveBookmark = useBookmarksStore((s) => s.archiveBookmark);
  const trashBookmark = useBookmarksStore((s) => s.trashBookmark);
  const selectedTagIds = useBookmarksStore((s) => s.selectedTags);
  const toggleTag = useBookmarksStore((s) => s.toggleTag);
  const selection = useCardSelection(bookmark.id);
  const { selectOnClick } = selection;

  const tree = useTagTree();
  const tags = React.useMemo(
    () =>
      bookmark.tags.length === 0
        ? EMPTY_TAGS
        : bookmark.tags.flatMap((id) => {
            const tag = tree.tagsById.get(id);
            return tag ? [tag] : [];
          }),
    [tree.tagsById, bookmark.tags],
  );
  const pathByTagId = React.useMemo(() => {
    if (tags.length === 0) {
      return EMPTY_PATH_MAP;
    }
    const map = new Map<string, string>();
    for (const tag of tags) {
      map.set(tag.id, displayTagPath(tree, tag.id));
    }
    return map;
  }, [tree, tags]);

  const host = React.useMemo(() => coverHost(bookmark.url) || bookmark.url, [bookmark.url]);
  const [copied, setCopied] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);

  const handleSmartOpen = React.useCallback(() => smartOpenUrl(bookmark.url), [bookmark.url]);
  const handleNewTabOpen = React.useCallback(() => openInNewTab(bookmark.url), [bookmark.url]);
  const handleEdit = React.useCallback(() => openBookmarkDialog({ bookmarkId: bookmark.id }), [bookmark.id]);
  const handleAddTags = React.useCallback(
    () => openBookmarkDialog({ bookmarkId: bookmark.id, focus: "tags" }),
    [bookmark.id],
  );
  const handleArchive = React.useCallback(() => archiveBookmark(bookmark.id), [archiveBookmark, bookmark.id]);
  const handleDelete = React.useCallback(() => trashBookmark(bookmark.id), [trashBookmark, bookmark.id]);

  const handleCardClick = React.useCallback((event: React.MouseEvent) => {
    if (selectOnClick(event)) {
      return;
    }
    void handleSmartOpen();
  }, [selectOnClick, handleSmartOpen]);

  const handleToggleFavorite = React.useCallback(() => toggleFavorite(bookmark.id), [toggleFavorite, bookmark.id]);

  const handleCopyUrl = React.useCallback(() => {
    void navigator.clipboard.writeText(bookmark.url);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_NOTICE_MS);
  }, [bookmark.url]);

  const renderMenuItems = React.useCallback((menu: MenuPrimitives) => (
    <BookmarkMenuItems
      menu={menu}
      onOpenSmart={handleSmartOpen}
      onOpenNewTab={handleNewTabOpen}
      onEdit={handleEdit}
      onAddTags={handleAddTags}
      onArchive={handleArchive}
      onDelete={handleDelete}
    />
  ), [handleSmartOpen, handleNewTabOpen, handleEdit, handleAddTags, handleArchive, handleDelete]);

  return {
    ...selection,
    tags,
    pathByTagId,
    selectedTagIds,
    host,
    notes: bookmark.notes ?? "",
    copied,
    menuOpen,
    setMenuOpen,
    handleCardClick,
    handleToggleFavorite,
    handleCopyUrl,
    handleTagClick: toggleTag,
    renderMenuItems,
  };
}
```

- [ ] **Step 5: Write the card variant**

Create `components/dashboard/bookmark-card/grid-card.tsx`:

```tsx
import { contextMenuPrimitives, dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CARD_SURFACE_CLASSES, cardStateClassName } from "./card-state";
import { CardStatus } from "./card-status";
import { HoverActions } from "./hover-actions";
import { InlineTags } from "./inline-tags";
import { SelectionBadge } from "./selection-badge";
import { useBookmarkCard } from "./use-bookmark-card";

const MAX_TAGS = 2;

interface GridCardProps {
  bookmark: Bookmark;
  /** One line: the icon and the title, without the address and tags. */
  compact: boolean;
  isHighlighted: boolean;
}

/** The card view: icon, a title of up to two lines, then host, tags and status on one line. */
export function GridCard({ bookmark, compact, isHighlighted }: GridCardProps) {
  const card = useBookmarkCard(bookmark);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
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
        >
          {card.selectable && (
            <SelectionBadge
              title={bookmark.title}
              checked={card.isSelected}
              visible={card.selectionActive}
              placement="corner"
              onClick={card.handleBadgeClick}
            />
          )}
          <div
            data-card-icon=""
            className={cn(
              "flex shrink-0 items-center justify-center bg-muted",
              compact ? "size-6 rounded-md" : "size-8 rounded-lg",
            )}
          >
            <FaviconImage src={bookmark.favicon} className={compact ? "size-4" : "size-5"} hasDarkIcon={bookmark.hasDarkIcon} />
          </div>
          <div className="min-w-0 flex-1">
            <h3
              title={bookmark.title}
              className={cn("text-[13px] font-medium leading-[18px]", compact ? "truncate" : "line-clamp-2 break-words")}
            >
              {bookmark.title}
            </h3>
            {!compact && (
              <div className="mt-0.5 flex h-5 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11.5px] leading-4 text-muted-foreground">
                <span data-card-host="" title={bookmark.url} className="min-w-0 truncate">{card.host}</span>
                <InlineTags
                  tags={card.tags}
                  max={MAX_TAGS}
                  pathByTagId={card.pathByTagId}
                  selectedTagIds={card.selectedTagIds}
                  onTagClick={card.handleTagClick}
                />
                <CardStatus bookmarkId={bookmark.id} notes={card.notes} isFavorite={bookmark.isFavorite} className="ml-auto" />
              </div>
            )}
          </div>
          {!card.selectionActive && (
            <HoverActions
              isFavorite={bookmark.isFavorite}
              copied={card.copied}
              menuOpen={card.menuOpen}
              onMenuOpenChange={card.setMenuOpen}
              onToggleFavorite={card.handleToggleFavorite}
              onCopyUrl={card.handleCopyUrl}
              menuItems={card.renderMenuItems(dropdownMenuPrimitives)}
            />
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>{card.renderMenuItems(contextMenuPrimitives)}</ContextMenuContent>
    </ContextMenu>
  );
}
```

- [ ] **Step 6: Write the gallery variant**

Create `components/dashboard/bookmark-card/gallery-card.tsx`:

```tsx
import { BookmarkCover } from "@/components/dashboard/bookmark-cover";
import { contextMenuPrimitives, dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CARD_SURFACE_CLASSES, cardStateClassName } from "./card-state";
import { CardStatus } from "./card-status";
import { HoverActions } from "./hover-actions";
import { InlineTags } from "./inline-tags";
import { SelectionBadge } from "./selection-badge";
import { useBookmarkCard } from "./use-bookmark-card";

const MAX_TAGS = 2;

interface GalleryCardProps {
  bookmark: Bookmark;
  isHighlighted: boolean;
}

/** The gallery view: the page's cover, a title of up to two lines, then tags (or the host when there are none). */
export function GalleryCard({ bookmark, isHighlighted }: GalleryCardProps) {
  const card = useBookmarkCard(bookmark);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex cursor-pointer flex-col rounded-xl transition-shadow duration-[120ms]",
            CARD_SURFACE_CLASSES,
            cardStateClassName({ selected: card.isSelected, highlighted: isHighlighted }, "card"),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
        >
          <div className="relative" data-bookmark-cover="">
            <BookmarkCover
              imageUrl={bookmark.imageUrl}
              url={bookmark.url}
              favicon={bookmark.favicon}
              hasDarkIcon={bookmark.hasDarkIcon}
            />
          </div>
          {card.selectable && (
            <SelectionBadge
              title={bookmark.title}
              checked={card.isSelected}
              visible={card.selectionActive}
              placement="corner"
              onClick={card.handleBadgeClick}
            />
          )}
          <div className="px-3 pb-2.5 pt-2.5">
            <h3 title={bookmark.title} className="line-clamp-2 min-h-9 break-words text-[13px] font-medium leading-[18px]">
              {bookmark.title}
            </h3>
            <div className="mt-0.5 flex h-5 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11.5px] leading-4 text-muted-foreground">
              {card.tags.length > 0 ? (
                <InlineTags
                  tags={card.tags}
                  max={MAX_TAGS}
                  pathByTagId={card.pathByTagId}
                  selectedTagIds={card.selectedTagIds}
                  onTagClick={card.handleTagClick}
                />
              ) : (
                <span data-card-host="" title={bookmark.url} className="min-w-0 truncate">{card.host}</span>
              )}
              <CardStatus bookmarkId={bookmark.id} notes={card.notes} isFavorite={bookmark.isFavorite} className="ml-auto" />
            </div>
          </div>
          {!card.selectionActive && (
            <HoverActions
              className="right-2 top-2"
              isFavorite={bookmark.isFavorite}
              copied={card.copied}
              menuOpen={card.menuOpen}
              onMenuOpenChange={card.setMenuOpen}
              onToggleFavorite={card.handleToggleFavorite}
              onCopyUrl={card.handleCopyUrl}
              menuItems={card.renderMenuItems(dropdownMenuPrimitives)}
            />
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>{card.renderMenuItems(contextMenuPrimitives)}</ContextMenuContent>
    </ContextMenu>
  );
}
```

- [ ] **Step 7: Replace the old card with the folder's entry point**

Delete `components/dashboard/bookmark-card.tsx`.

Create `components/dashboard/bookmark-card/index.tsx`:

```tsx
import * as React from "react";
import type { Bookmark } from "@/lib/types";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { GalleryCard } from "./gallery-card";
import { GridCard } from "./grid-card";

export { SelectionBadge } from "./selection-badge";

export interface BookmarkCardProps {
  bookmark: Bookmark;
  /** `grid` is the card, `gallery` the card with a cover. */
  variant?: BookmarkViewMode;
  /** Cards only: one line without the address and tags. */
  compact?: boolean;
  isHighlighted?: boolean;
}

export const BookmarkCard = React.memo(function BookmarkCard({
  bookmark,
  variant = "grid",
  compact = false,
  isHighlighted = false,
}: BookmarkCardProps) {
  if (variant === "gallery") {
    return <GalleryCard bookmark={bookmark} isHighlighted={isHighlighted} />;
  }
  return <GridCard bookmark={bookmark} compact={compact} isHighlighted={isHighlighted} />;
});
```

In `components/dashboard/content.tsx`, replace:

```tsx
          isHighlighted={isHighlighted}
          dragHandleProps={{ "data-drag-handle": true }}
        />
```

with:

```tsx
          isHighlighted={isHighlighted}
        />
```

- [ ] **Step 8: Run the card tests and the type check**

Run: `bun test test/bookmark-card-gallery.test.tsx test/bookmark-card-menu.test.tsx test/bookmark-selection.test.tsx test/bookmark-notes-popover.test.tsx test/tag-path-display.test.tsx test/bookmark-card-parts.test.tsx`
Expected: PASS — 0 fail.

Run: `bun test test/library-selection.test.tsx test/library-visible-filters.test.tsx test/favorites-bookmark-form.test.tsx`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 9: Commit**

```bash
git add -A components/dashboard/bookmark-card components/dashboard/bookmark-card.tsx components/dashboard/content.tsx test/bookmark-card-gallery.test.tsx test/bookmark-card-menu.test.tsx test/bookmark-selection.test.tsx test/bookmark-notes-popover.test.tsx test/tag-path-display.test.tsx
git commit -m "feat(cards): rebuild the card and gallery variants around the corner badge"
```

### Task 10: The list variant

A list row is 36px high: the selection circle, a 20px icon tile, a one-line title followed by up to three tags and the status marks, then the host (168px, right-aligned) and the date (60px). The two right-hand columns hide by the scroll area's width through container queries, so a row does not re-render when the window is resized: the scroll area is the `content` container (Tasks 14 and 17 add `@container/content` to it).

**Files:**
- Create: `components/dashboard/bookmark-card/list-card.tsx`
- Modify: `components/dashboard/bookmark-card/index.tsx`
- Test: `test/bookmark-card-list.test.tsx`

**Interfaces:**
- Consumes: `useBookmarkCard`, `cardStateClassName`, `SelectionBadge`, `InlineTags`, `CardStatus`, `HoverActions` (Tasks 8 and 9); `formatListDate`, `listTimestamp` (Task 5); `resolveAcceptLanguage` from `@/store/i18n-store`; `useTranslation().language`.
- Produces: `ListCard({ bookmark, isHighlighted })`; `BookmarkCard` renders it for `variant="list"`. The host column carries `data-card-host`, the date column `data-card-date`.

- [ ] **Step 1: Write the failing test**

Create `test/bookmark-card-list.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { act, createElement } from "react";
import type { Bookmark } from "@/lib/types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeBookmark, makeTag } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;

const row = makeBookmark("row", {
  title: "Row",
  url: "https://www.site.example.com/a/b",
  collectionId: "reading",
  tags: ["a", "b", "c", "d"],
  createdAt: new Date(2020, 0, 2, 12).toISOString(),
  updatedAt: new Date(2021, 5, 15, 12).getTime(),
  notes: "Remember this",
  isFavorite: true,
});

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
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
    tags: [makeTag("a", "Alpha"), makeTag("b", "Beta"), makeTag("c", "Gamma"), makeTag("d", "Delta")],
  });
  app.useBookmarksStore.setState({ selectedTags: [], sortBy: "date-newest" });
  act(() => useSelectionStore.getState().clear());
});

function renderRow(bookmark: Bookmark): HTMLElement {
  view = render(app, createElement(SelectionOrdersProvider, {
    viewOrder: [bookmark.id, "other"],
    onScreenOrder: [bookmark.id, "other"],
    children: createElement(BookmarkCard, { bookmark, variant: "list" }),
  }));
  return getBySelector(`[data-bookmark-id="${bookmark.id}"]`);
}

test("a list row is one 36px line: circle, icon, title, tags, status, host and date", () => {
  const card = renderRow(row);

  expect(card.className).toContain("h-9");
  expect(card.querySelector("[data-bookmark-cover]")).toBeNull();
  expect(card.firstElementChild?.getAttribute("data-selection-badge")).toBe("leading");
  expect(card.firstElementChild?.nextElementSibling?.hasAttribute("data-card-icon")).toBe(true);
  expect(card.querySelector("h3")?.className).toContain("truncate");
  expect(card.querySelector("h3")?.textContent).toBe("Row");
  expect(card.querySelectorAll("button[data-tag-id]")).toHaveLength(3);
  expect(card.querySelector("[data-tag-overflow]")?.textContent).toBe("+1");
  expect(card.querySelector('[aria-label="bookmarkCard_isFavorite"]')).not.toBeNull();
  expect(card.querySelector("[data-card-host]")?.textContent).toBe("site.example.com");
  expect(card.querySelector("[data-card-host]")?.getAttribute("title")).toBe("https://www.site.example.com/a/b");
  expect(card.querySelector("[data-card-date]")?.textContent).toBe("Jan 2");
});

test("the host hides below 720px of scroll width and the date below 560px", () => {
  const card = renderRow(row);
  const host = getBySelector("[data-card-host]", card);
  const date = getBySelector("[data-card-date]", card);
  expect(host.className).toContain("hidden");
  expect(host.className).toContain("@min-[720px]/content:block");
  expect(date.className).toContain("hidden");
  expect(date.className).toContain("@min-[560px]/content:block");
});

test("the date is the edit time when the list is ordered by update time", () => {
  app.useBookmarksStore.setState({ sortBy: "updated-newest" });
  const card = renderRow(row);
  expect(card.querySelector("[data-card-date]")?.textContent).toBe("Jun 15");
});

test("a bookmark without a creation time shows no date", () => {
  const card = renderRow(makeBookmark("undated", { createdAt: "" }));
  expect(card.querySelector("[data-card-date]")?.textContent).toBe("");
});

test("the circle selects the row and the hover actions leave during a selection", () => {
  const card = renderRow(row);
  expect(card.querySelector("[data-hover-actions]")).not.toBeNull();

  click(getBySelector('[data-bookmark-id="row"] [role="checkbox"]'));

  const selected = getBySelector('[data-bookmark-id="row"]');
  expect(useSelectionStore.getState().selectedIds.has("row")).toBe(true);
  expect(selected.hasAttribute("data-selected")).toBe(true);
  expect(selected.className).toContain("bg-selection/10");
  expect(selected.querySelector("[data-hover-actions]")).toBeNull();
});

test("a highlighted row keeps the amber ring", () => {
  view = render(app, createElement(BookmarkCard, { bookmark: row, variant: "list", isHighlighted: true }));
  const card = getBySelector('[data-bookmark-id="row"]');
  expect(card.className).toContain("ring-2");
  expect(card.querySelector('[role="checkbox"]')).toBeNull();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/bookmark-card-list.test.tsx`
Expected: FAIL — the row still renders as a card (`h-20`, no `data-card-date`).

- [ ] **Step 3: Write the list row**

Create `components/dashboard/bookmark-card/list-card.tsx`:

```tsx
import * as React from "react";
import { contextMenuPrimitives, dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import { formatListDate, listTimestamp } from "@/lib/bookmark-display";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { resolveAcceptLanguage } from "@/store/i18n-store";
import { cardStateClassName } from "./card-state";
import { CardStatus } from "./card-status";
import { HoverActions } from "./hover-actions";
import { InlineTags } from "./inline-tags";
import { SelectionBadge } from "./selection-badge";
import { useBookmarkCard } from "./use-bookmark-card";

const MAX_TAGS = 3;

interface ListCardProps {
  bookmark: Bookmark;
  isHighlighted: boolean;
}

/**
 * The list view: one 36px line per bookmark. The host and date columns hide by
 * the width of the `content` container (the scroll area), not of the window.
 */
export function ListCard({ bookmark, isHighlighted }: ListCardProps) {
  const { language } = useTranslation();
  const sortBy = useBookmarksStore((s) => s.sortBy);
  const card = useBookmarkCard(bookmark);
  const timestamp = listTimestamp(bookmark, sortBy);
  const date = React.useMemo(
    () => (timestamp > 0 ? formatListDate(timestamp, Date.now(), resolveAcceptLanguage(language)) : ""),
    [timestamp, language],
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          data-bookmark-id={bookmark.id}
          data-selected={card.isSelected || undefined}
          className={cn(
            "group relative flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors duration-[120ms] hover:bg-foreground/5",
            cardStateClassName({ selected: card.isSelected, highlighted: isHighlighted }, "row"),
          )}
          onClick={card.handleCardClick}
          onMouseDown={card.handleMouseDown}
        >
          {card.selectable && (
            <SelectionBadge
              title={bookmark.title}
              checked={card.isSelected}
              visible={card.selectionActive}
              placement="leading"
              onClick={card.handleBadgeClick}
            />
          )}
          <div data-card-icon="" className="flex size-5 shrink-0 items-center justify-center rounded bg-muted">
            <FaviconImage src={bookmark.favicon} className="size-3.5" hasDarkIcon={bookmark.hasDarkIcon} />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap text-[11.5px] text-muted-foreground">
            <h3 title={bookmark.title} className="min-w-0 truncate text-[13px] font-medium text-foreground">
              {bookmark.title}
            </h3>
            <InlineTags
              tags={card.tags}
              max={MAX_TAGS}
              pathByTagId={card.pathByTagId}
              selectedTagIds={card.selectedTagIds}
              onTagClick={card.handleTagClick}
            />
            <CardStatus bookmarkId={bookmark.id} notes={card.notes} isFavorite={bookmark.isFavorite} />
          </div>
          <span
            data-card-host=""
            title={bookmark.url}
            className="hidden w-[168px] shrink-0 truncate text-right text-xs text-muted-foreground @min-[720px]/content:block"
          >
            {card.host}
          </span>
          <span
            data-card-date=""
            className="hidden w-[60px] shrink-0 truncate text-right text-xs text-muted-foreground @min-[560px]/content:block"
          >
            {date}
          </span>
          {!card.selectionActive && (
            <HoverActions
              className="top-1/2 -translate-y-1/2"
              isFavorite={bookmark.isFavorite}
              copied={card.copied}
              menuOpen={card.menuOpen}
              onMenuOpenChange={card.setMenuOpen}
              onToggleFavorite={card.handleToggleFavorite}
              onCopyUrl={card.handleCopyUrl}
              menuItems={card.renderMenuItems(dropdownMenuPrimitives)}
            />
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>{card.renderMenuItems(contextMenuPrimitives)}</ContextMenuContent>
    </ContextMenu>
  );
}
```

- [ ] **Step 4: Route the `list` variant to it**

In `components/dashboard/bookmark-card/index.tsx`, replace:

```tsx
import { GridCard } from "./grid-card";
```

with:

```tsx
import { GridCard } from "./grid-card";
import { ListCard } from "./list-card";
```

In `components/dashboard/bookmark-card/index.tsx`, replace:

```tsx
  /** `grid` is the card, `gallery` the card with a cover. */
  variant?: BookmarkViewMode;
```

with:

```tsx
  /** `grid` is the card, `list` the one-line row, `gallery` the card with a cover. */
  variant?: BookmarkViewMode;
```

In `components/dashboard/bookmark-card/index.tsx`, replace:

```tsx
    return <GalleryCard bookmark={bookmark} isHighlighted={isHighlighted} />;
  }
```

with:

```tsx
    return <GalleryCard bookmark={bookmark} isHighlighted={isHighlighted} />;
  }
  if (variant === "list") {
    return <ListCard bookmark={bookmark} isHighlighted={isHighlighted} />;
  }
```

- [ ] **Step 5: Run the tests and the type check**

Run: `bun test test/bookmark-card-list.test.tsx test/bookmark-card-gallery.test.tsx test/bookmark-card-menu.test.tsx`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 6: Commit**

```bash
git add components/dashboard/bookmark-card/list-card.tsx components/dashboard/bookmark-card/index.tsx test/bookmark-card-list.test.tsx
git commit -m "feat(cards): add the list row variant"
```

### Task 11: The shelf header and the drop band

From this task on, new files go into `components/dashboard/content/`. The folder lives next to the old `components/dashboard/content.tsx` until Task 14 adds `content/index.tsx` and deletes the old file; until then `@/components/dashboard/content` still resolves to the file.

A shelf header is 30px high: the collapse arrow, the collection's icon, name and count, then on the right "Show less" (only while the shelf shows everything), the tri-state checkbox and the `⋯` menu. The checkbox and the menu show while the pointer or the keyboard focus is on the header, and during a selection. The header is a drop target of its collection, like today.

**Files:**
- Create: `components/dashboard/shared/collection-icon.tsx`
- Create: `components/dashboard/content/droppable-band.tsx`
- Create: `components/dashboard/content/shelf-header.tsx`
- Test: `test/shelf-header.test.tsx`

**Interfaces:**
- Consumes: `ShelfHeaderRow`, `UNCATEGORIZED_SHELF_ID` (Task 6); `contentCollectionDropId`; `CollectionMenuItems`; `CollectionDialog` from `@/components/dashboard/sidebar/collection-dialog`; `selectionStateOf`, `useSelectionStore`; copy `shelf_collapse`, `shelf_expand`, `shelf_showLess` (Task 2).
- Produces:
  - `collection-icon.tsx`: `CollectionIcon({ icon: string; className?: string })`.
  - `droppable-band.tsx`: `ACCEPTED_DRAG_TYPES: readonly string[]`; `bandCollectionKey(collectionId: string): string` (`"uncategorized"` and `""` become `"all"`); `bandDropId(collectionId: string, suffix?: string): string`; `DroppableBand({ collectionId, suffix, className?, style?, children })`.
  - `shelf-header.tsx`: `CollectionSelectionCheckbox({ name, bookmarkIds })` (moved from `content.tsx`); `ShelfHeader({ row: ShelfHeaderRow; collection: Collection | undefined; onToggleCollapsed: (collectionId: string) => void; onShowLess: (collectionId: string) => void })`, memoized. Its root carries `data-shelf-header={collectionId}`, the right-hand controls `data-shelf-controls`.

- [ ] **Step 1: Write the failing test**

Create `test/shelf-header.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { ShelfHeaderRow } from "@/lib/shelf-rows";
import type { Collection } from "@/lib/types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  openDropdown,
  queryByText,
  render,
  rightClick,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let ShelfHeader: typeof import("@/components/dashboard/content/shelf-header").ShelfHeader;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;

const projects = makeCollection("projects", "home", { name: "Projects", icon: "code", position: 1 });
const inbox = makeCollection("inbox", "home", { name: "Inbox", isDefault: true });
const onToggleCollapsed = mock((_collectionId: string) => {});
const onShowLess = mock((_collectionId: string) => {});
const archiveCollection = mock((_id: string) => {});
const deleteCollection = mock((_id: string) => {});

function headerRow(overrides: Partial<ShelfHeaderRow> = {}): ShelfHeaderRow {
  return {
    type: "shelf_header",
    collectionId: "projects",
    name: "Projects",
    icon: "code",
    count: 3,
    bookmarkIds: ["a", "b", "c"],
    collapsed: false,
    expanded: false,
    ...overrides,
  };
}

function renderHeader(row: ShelfHeaderRow, collection: Collection | undefined): HTMLElement {
  view = render(app, createElement(ShelfHeader, { row, collection, onToggleCollapsed, onShowLess }));
  return getBySelector(`[data-shelf-header="${row.collectionId}"]`);
}

const checkbox = (name: string) => getBySelector(`[aria-label="bookmarksContent_selectCollection[${name}]"]`);

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ ShelfHeader } = await importFresh<typeof import("@/components/dashboard/content/shelf-header")>(
    "components/dashboard/content/shelf-header.tsx",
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
  onToggleCollapsed.mockClear();
  onShowLess.mockClear();
  archiveCollection.mockClear();
  deleteCollection.mockClear();
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [inbox, projects],
    archiveCollection,
    deleteCollection,
  });
  act(() => useSelectionStore.getState().clear());
});

test("shows the collapse arrow, the name as a heading and the count", () => {
  const header = renderHeader(headerRow(), projects);

  expect(header.querySelector("h2")?.textContent).toBe("Projects");
  expect(header.textContent).toContain("3");
  const arrow = getBySelector('[aria-label="shelf_collapse[Projects]"]', header);
  expect(arrow.getAttribute("aria-expanded")).toBe("true");

  click(arrow);
  expect(onToggleCollapsed).toHaveBeenCalledWith("projects");
});

test("a collapsed shelf's arrow offers to expand it", () => {
  const header = renderHeader(headerRow({ collapsed: true }), projects);
  const arrow = getBySelector('[aria-label="shelf_expand[Projects]"]', header);
  expect(arrow.getAttribute("aria-expanded")).toBe("false");
});

test("Show less appears only while the shelf shows everything", () => {
  renderHeader(headerRow(), projects);
  expect(queryByText("shelf_showLess")).toBeNull();

  view?.unmount();
  renderHeader(headerRow({ expanded: true }), projects);
  click(getByText("shelf_showLess"));
  expect(onShowLess).toHaveBeenCalledWith("projects");

  view?.unmount();
  renderHeader(headerRow({ expanded: true, collapsed: true }), projects);
  expect(queryByText("shelf_showLess")).toBeNull();
});

test("the checkbox selects the whole shelf, shows a partial selection and clears it", () => {
  renderHeader(headerRow(), projects);
  expect(checkbox("Projects").getAttribute("aria-checked")).toBe("false");

  click(checkbox("Projects"));
  expect([...useSelectionStore.getState().selectedIds].sort()).toEqual(["a", "b", "c"]);
  expect(checkbox("Projects").getAttribute("aria-checked")).toBe("true");

  act(() => useSelectionStore.getState().toggle("b"));
  expect(checkbox("Projects").getAttribute("aria-checked")).toBe("mixed");

  click(checkbox("Projects"));
  click(checkbox("Projects"));
  expect(useSelectionStore.getState().selectedIds.size).toBe(0);
});

test("a shelf without bookmarks has no checkbox", () => {
  renderHeader(headerRow({ count: 0, bookmarkIds: [] }), projects);
  expect(document.querySelector('[role="checkbox"]')).toBeNull();
});

test("the controls stay hidden until the header is hovered or focused, and show during a selection", () => {
  const header = renderHeader(headerRow(), projects);
  const controls = () => getBySelector("[data-shelf-controls]", header);
  expect(controls().className).toContain("opacity-0");
  expect(controls().className).toContain("group-hover/shelf:opacity-100");
  expect(controls().className).toContain("group-focus-within/shelf:opacity-100");

  act(() => useSelectionStore.getState().toggle("elsewhere"));
  expect(controls().className).not.toContain("opacity-0");
});

test("the ⋯ menu and the right-click menu offer the collection's actions", async () => {
  const header = renderHeader(headerRow(), projects);

  await act(async () => {
    openDropdown(getBySelector('[aria-label="collectionMenu_more"]', header));
  });
  expect(getByText("collectionMenu_edit")).toBeTruthy();
  click(getByText("sidebar_archiveCollection"));
  expect(archiveCollection).toHaveBeenCalledWith("projects");

  await act(async () => {
    rightClick(header);
  });
  click(getByText("sidebar_deleteCollection"));
  expect(deleteCollection).toHaveBeenCalledWith("projects");
});

test("Edit opens the collection dialog with the current name", async () => {
  const header = renderHeader(headerRow(), projects);
  await act(async () => {
    rightClick(header);
  });
  click(getByText("collectionMenu_edit"));
  expect(getBySelector<HTMLInputElement>("#collection-name").value).toBe("Projects");
});

test("the default collection can only be edited", async () => {
  const header = renderHeader(headerRow({ collectionId: "inbox", name: "Inbox" }), inbox);
  await act(async () => {
    rightClick(header);
  });
  expect(getByText("collectionMenu_edit")).toBeTruthy();
  expect(queryByText("sidebar_archiveCollection")).toBeNull();
  expect(queryByText("sidebar_deleteCollection")).toBeNull();
});

test("the uncategorized shelf has no menu", async () => {
  const header = renderHeader(headerRow({ collectionId: "uncategorized", name: "Uncategorized" }), undefined);
  expect(header.querySelector('[aria-label="collectionMenu_more"]')).toBeNull();
  await act(async () => {
    rightClick(header);
  });
  expect(queryByText("collectionMenu_edit")).toBeNull();
  expect(checkbox("Uncategorized")).toBeTruthy();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/shelf-header.test.tsx`
Expected: FAIL — `components/dashboard/content/shelf-header.tsx` does not exist.

- [ ] **Step 3: Write the shared collection icon**

Create `components/dashboard/shared/collection-icon.tsx`:

```tsx
import type * as React from "react";
import { Bookmark, BookOpen, Code, Folder, Globe, Heart, Inbox, Palette, Sparkles, Star, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, React.ElementType> = {
  folder: Folder,
  bookmark: Bookmark,
  code: Code,
  palette: Palette,
  wrench: Wrench,
  "book-open": BookOpen,
  sparkles: Sparkles,
  star: Star,
  heart: Heart,
  globe: Globe,
  inbox: Inbox,
};

interface CollectionIconProps {
  /** The icon name a collection stores; unknown names show the folder. */
  icon: string;
  className?: string;
}

export function CollectionIcon({ icon, className }: CollectionIconProps) {
  const Icon = ICON_MAP[icon] ?? Folder;
  return <Icon aria-hidden="true" className={cn("size-4 shrink-0", className)} />;
}
```

- [ ] **Step 4: Write the drop band**

Create `components/dashboard/content/droppable-band.tsx`:

```tsx
import type * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { contentCollectionDropId } from "@/lib/drop-ids";
import { UNCATEGORIZED_SHELF_ID } from "@/lib/shelf-rows";

/** The drag types a collection accepts. */
export const ACCEPTED_DRAG_TYPES: readonly string[] = ["tab", "tab-group", "bookmark"];

/**
 * The collection a band's drop resolves to. The uncategorized shelf and ""
 * have no collection behind them, so they borrow the "all" sentinel the drop
 * handler already resolves to the default collection.
 */
export function bandCollectionKey(collectionId: string): string {
  return collectionId === UNCATEGORIZED_SHELF_ID || collectionId === "" ? "all" : collectionId;
}

export function bandDropId(collectionId: string, suffix?: string): string {
  return contentCollectionDropId(bandCollectionKey(collectionId), suffix);
}

interface DroppableBandProps {
  collectionId: string;
  /** Keeps the dnd-kit id of each row of a collection unique. */
  suffix: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * One row of a collection, registered as a drop target.
 *
 * It must never be the element the virtual list positions. dnd-kit measures
 * droppables with `getTransformAgnosticClientRect`, which strips the element's
 * own CSS transform, so a row carrying the list's `translateY` would be
 * measured at the top of the list and the pointer would never land in it. The
 * positioned wrapper goes around this element.
 */
export function DroppableBand({ collectionId, suffix, className, style, children }: DroppableBandProps) {
  const { setNodeRef } = useDroppable({ id: bandDropId(collectionId, suffix) });
  return (
    <div ref={setNodeRef} className={className} style={style}>
      {children}
    </div>
  );
}
```

- [ ] **Step 5: Write the shelf header**

Create `components/dashboard/content/shelf-header.tsx`:

```tsx
import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { Check, ChevronDown, Minus, MoreHorizontal } from "lucide-react";
import { CollectionIcon } from "@/components/dashboard/shared/collection-icon";
import { CollectionMenuItems } from "@/components/dashboard/shared/collection-menu-items";
import { contextMenuPrimitives, dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { CollectionDialog } from "@/components/dashboard/sidebar/collection-dialog";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import type { ShelfHeaderRow } from "@/lib/shelf-rows";
import type { Collection } from "@/lib/types";
import { cn } from "@/lib/utils";
import { selectionStateOf, useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { bandDropId } from "./droppable-band";

interface CollectionSelectionCheckboxProps {
  name: string;
  /** Every bookmark of the shelf under the current filter, shown or not. */
  bookmarkIds: readonly string[];
}

/** Checked when the whole shelf is selected, mixed when part of it is; a click selects or clears the shelf. */
export function CollectionSelectionCheckbox({ name, bookmarkIds }: CollectionSelectionCheckboxProps) {
  const { t } = useTranslation();
  const state = useSelectionStore((s) => selectionStateOf(s.selectedIds, bookmarkIds));
  const setMany = useSelectionStore((s) => s.setMany);
  if (bookmarkIds.length === 0) {
    return null;
  }
  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setMany(bookmarkIds, state !== "all");
  };
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "all" ? true : state === "some" ? "mixed" : false}
      aria-label={t("bookmarksContent_selectCollection", [name])}
      onClick={handleClick}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        state === "none"
          ? "shadow-[inset_0_0_0_1.5px_var(--muted-foreground)] hover:shadow-[inset_0_0_0_1.5px_var(--selection)]"
          : "bg-selection text-selection-foreground",
      )}
    >
      {state === "all" && <Check className="size-3" strokeWidth={3} />}
      {state === "some" && <Minus className="size-3" strokeWidth={3} />}
    </button>
  );
}

interface ShelfHeaderProps {
  row: ShelfHeaderRow;
  /** The collection behind the shelf; undefined for the uncategorized shelf, which has no menu. */
  collection: Collection | undefined;
  onToggleCollapsed: (collectionId: string) => void;
  onShowLess: (collectionId: string) => void;
}

/**
 * A shelf's title line. The shelf's rows are separate rows of the virtual
 * list, so the checkbox and the menu follow the header's own hover and focus.
 */
export const ShelfHeader = React.memo(function ShelfHeader({
  row,
  collection,
  onToggleCollapsed,
  onShowLess,
}: ShelfHeaderProps) {
  const { t } = useTranslation();
  const { setNodeRef } = useDroppable({ id: bandDropId(row.collectionId) });
  const selectionActive = useSelectionStore((s) => s.selectedIds.size > 0);
  const updateCollection = useWorkspaceStore((s) => s.updateCollection);
  const archiveCollection = useWorkspaceStore((s) => s.archiveCollection);
  const deleteCollection = useWorkspaceStore((s) => s.deleteCollection);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [editing, setEditing] = React.useState(false);

  const collectionId = row.collectionId;
  const handleToggle = React.useCallback(() => onToggleCollapsed(collectionId), [onToggleCollapsed, collectionId]);
  const handleShowLess = React.useCallback(() => onShowLess(collectionId), [onShowLess, collectionId]);
  const handleEdit = React.useCallback(() => setEditing(true), []);
  const handleArchive = React.useCallback(() => archiveCollection(collectionId), [archiveCollection, collectionId]);
  const handleDelete = React.useCallback(() => deleteCollection(collectionId), [deleteCollection, collectionId]);

  const header = (
    <div
      ref={setNodeRef}
      data-shelf-header={collectionId}
      className="group/shelf flex h-[30px] items-center gap-1.5"
    >
      <button
        type="button"
        aria-expanded={!row.collapsed}
        aria-label={t(row.collapsed ? "shelf_expand" : "shelf_collapse", [row.name])}
        onClick={handleToggle}
        className="-ml-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown className={cn("size-4 transition-transform duration-[120ms]", row.collapsed && "-rotate-90")} />
      </button>
      <CollectionIcon icon={row.icon} className="text-muted-foreground" />
      <h2 className="min-w-0 truncate text-[13px] font-semibold">{row.name}</h2>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{row.count}</span>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {row.expanded && !row.collapsed && (
          <button
            type="button"
            onClick={handleShowLess}
            className="rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("shelf_showLess")}
          </button>
        )}
        <div
          data-shelf-controls=""
          className={cn(
            "flex items-center gap-1.5 transition-opacity duration-[120ms]",
            !(selectionActive || menuOpen) && "opacity-0 group-hover/shelf:opacity-100 group-focus-within/shelf:opacity-100",
          )}
        >
          <CollectionSelectionCheckbox name={row.name} bookmarkIds={row.bookmarkIds} />
          {collection && (
            <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon-xs" aria-label={t("collectionMenu_more")}>
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <CollectionMenuItems
                  menu={dropdownMenuPrimitives}
                  collection={collection}
                  onEdit={handleEdit}
                  onArchive={handleArchive}
                  onDelete={handleDelete}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </div>
  );

  if (!collection) {
    return header;
  }
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{header}</ContextMenuTrigger>
        <ContextMenuContent>
          <CollectionMenuItems
            menu={contextMenuPrimitives}
            collection={collection}
            onEdit={handleEdit}
            onArchive={handleArchive}
            onDelete={handleDelete}
          />
        </ContextMenuContent>
      </ContextMenu>
      {editing && (
        <CollectionDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setEditing(false);
            }
          }}
          initial={collection}
          onSubmit={(name, icon) => updateCollection(collection.id, { name, icon })}
        />
      )}
    </>
  );
});
```

- [ ] **Step 6: Run the test and the type check**

Run: `bun test test/shelf-header.test.tsx`
Expected: PASS — 10 pass.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 7: Commit**

```bash
git add components/dashboard/shared/collection-icon.tsx components/dashboard/content/droppable-band.tsx components/dashboard/content/shelf-header.tsx test/shelf-header.test.tsx
git commit -m "feat(content): add the shelf header and the drop band"
```

### Task 12: Row metrics

The numbers of the scroll area in one pure module: its padding, the space under each kind of row, the height the virtual list assumes for a row before it is measured, how many quick-access tiles fit, and where a shelf's highlight sits.

**Files:**
- Create: `components/dashboard/content/row-metrics.ts`
- Test: `test/row-metrics.test.ts`

**Interfaces:**
- Consumes: `ShelfRow`, `cardGap` (Task 6).
- Produces:
  - `CONTENT_PADDING_TOP = 14`, `CONTENT_PADDING_BOTTOM = 104`, `SHELF_GAP = 20`, `QUICK_TILE_WIDTH = 76`, `SPONSORED_CARD_WIDTH = 236`.
  - `quickAccessCapacity(width: number, adBeside: boolean): number`.
  - `rowPaddingBottom(row: ShelfRow, viewMode: BookmarkViewMode, lastOfShelf: boolean): number`.
  - `interface RowMetrics { viewMode: BookmarkViewMode; compact: boolean; columnWidth: number }`; `estimateRowHeight(row: ShelfRow, metrics: RowMetrics, lastOfShelf: boolean, first: boolean): number`.
  - `interface BandRect { top: number; height: number }`; `shelfBandRect(start: number, end: number, startsAtTop: boolean, trailing: number): BandRect`.

- [ ] **Step 1: Write the failing test**

Create `test/row-metrics.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import {
  CONTENT_PADDING_TOP,
  SHELF_GAP,
  estimateRowHeight,
  quickAccessCapacity,
  rowPaddingBottom,
  shelfBandRect,
  type RowMetrics,
} from "@/components/dashboard/content/row-metrics";
import type { BookmarksRow, ShelfHeaderRow, ShelfRow } from "@/lib/shelf-rows";

const header: ShelfHeaderRow = {
  type: "shelf_header",
  collectionId: "c",
  name: "C",
  icon: "folder",
  count: 0,
  bookmarkIds: [],
  collapsed: false,
  expanded: false,
};
const cards: BookmarksRow = { type: "bookmarks_row", collectionId: "c", rowIndex: 0, bookmarks: [], moreCount: 0 };
const more: ShelfRow = { type: "shelf_more", collectionId: "c", moreCount: 3 };
const empty: ShelfRow = { type: "shelf_empty", collectionId: "c" };

describe("quickAccessCapacity", () => {
  test("counts 76px tiles with a 2px gap", () => {
    expect(quickAccessCapacity(0, false)).toBe(0);
    expect(quickAccessCapacity(75, false)).toBe(0);
    expect(quickAccessCapacity(76, false)).toBe(1);
    expect(quickAccessCapacity(400, false)).toBe(5);
    expect(quickAccessCapacity(1100, false)).toBe(14);
  });

  test("a sponsored card beside the tiles takes 236px and its gap first", () => {
    expect(quickAccessCapacity(400, true)).toBe(1);
    expect(quickAccessCapacity(1100, true)).toBe(10);
    expect(quickAccessCapacity(200, true)).toBe(0);
  });
});

describe("rowPaddingBottom", () => {
  test("rows of cards are spaced by the view's gap", () => {
    expect(rowPaddingBottom(cards, "grid", false)).toBe(12);
    expect(rowPaddingBottom(cards, "gallery", false)).toBe(16);
    expect(rowPaddingBottom(cards, "list", false)).toBe(0);
  });

  test("the last row of a shelf leaves the shelf gap instead", () => {
    expect(rowPaddingBottom(cards, "grid", true)).toBe(SHELF_GAP);
    expect(rowPaddingBottom(cards, "list", true)).toBe(SHELF_GAP);
    expect(rowPaddingBottom(more, "list", true)).toBe(SHELF_GAP);
    expect(rowPaddingBottom(empty, "grid", true)).toBe(SHELF_GAP);
  });

  test("a header keeps its own small gap, also when its shelf is collapsed", () => {
    expect(rowPaddingBottom(header, "grid", false)).toBe(8);
    expect(rowPaddingBottom({ ...header, collapsed: true }, "grid", true)).toBe(8);
  });

  test("the rows above the shelves and the empty state", () => {
    expect(rowPaddingBottom({ type: "filter_chips" }, "grid", false)).toBe(12);
    expect(rowPaddingBottom({ type: "quick_access" }, "grid", false)).toBe(18);
    expect(rowPaddingBottom({ type: "empty_state" }, "grid", true)).toBe(0);
  });
});

describe("estimateRowHeight", () => {
  const grid: RowMetrics = { viewMode: "grid", compact: false, columnWidth: 240 };

  test("adds the space under the row to the height of its content", () => {
    expect(estimateRowHeight(header, grid, false, false)).toBe(38);
    expect(estimateRowHeight(cards, grid, false, false)).toBe(92);
    expect(estimateRowHeight(cards, { ...grid, compact: true }, false, false)).toBe(60);
    expect(estimateRowHeight(cards, { ...grid, viewMode: "list" }, false, false)).toBe(36);
    expect(estimateRowHeight(cards, grid, true, false)).toBe(100);
  });

  test("a gallery row follows the cover's 1.91:1 ratio", () => {
    expect(estimateRowHeight(cards, { viewMode: "gallery", compact: false, columnWidth: 382 }, false, false)).toBe(200 + 78 + 16);
  });

  test("the first row also carries the padding above the list", () => {
    expect(estimateRowHeight(header, grid, false, true)).toBe(38 + CONTENT_PADDING_TOP);
  });
});

describe("shelfBandRect", () => {
  test("wraps a shelf from above its header to below its last card", () => {
    expect(shelfBandRect(100, 400, false, 20)).toEqual({ top: 94, height: 292 });
  });

  test("skips the padding above the list when the shelf starts at the top", () => {
    expect(shelfBandRect(0, 300, true, 20)).toEqual({ top: 8, height: 278 });
  });

  test("never has a negative height", () => {
    expect(shelfBandRect(10, 10, false, 20).height).toBe(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/row-metrics.test.ts`
Expected: FAIL — `components/dashboard/content/row-metrics.ts` does not exist.

- [ ] **Step 3: Write the module**

Create `components/dashboard/content/row-metrics.ts`:

```ts
import { cardGap, type ShelfRow } from "@/lib/shelf-rows";
import type { BookmarkViewMode } from "@/lib/view-preferences";

/** Space above the first row of the scroll area. */
export const CONTENT_PADDING_TOP = 14;
/** Space below the last row; it leaves room for the bulk action bar. */
export const CONTENT_PADDING_BOTTOM = 104;
/** Space under the last row of a shelf. */
export const SHELF_GAP = 20;

export const QUICK_TILE_WIDTH = 76;
const QUICK_TILE_GAP = 2;
export const SPONSORED_CARD_WIDTH = 236;
const SPONSORED_CARD_GAP = 12;

const SHELF_HEADER_HEIGHT = 30;
const SHELF_HEADER_GAP = 8;
const FILTER_CHIPS_HEIGHT = 28;
const FILTER_CHIPS_GAP = 12;
const QUICK_ACCESS_HEIGHT = 74;
const QUICK_ACCESS_GAP = 18;
const GRID_CARD_HEIGHT = 80;
const COMPACT_CARD_HEIGHT = 48;
const LIST_ROW_HEIGHT = 36;
const GALLERY_BODY_HEIGHT = 78;
const COVER_RATIO = 1.91;
const MORE_ROW_HEIGHT = 32;
const EMPTY_SHELF_HEIGHT = 44;
const EMPTY_STATE_HEIGHT = 260;
/** How far a shelf's highlight reaches beyond its header and its last card. */
const BAND_OUTSET = 6;

/** How many quick-access tiles fit in `width`; a sponsored card beside them takes its share first. */
export function quickAccessCapacity(width: number, adBeside: boolean): number {
  const available = adBeside ? width - SPONSORED_CARD_WIDTH - SPONSORED_CARD_GAP : width;
  return Math.max(0, Math.floor((available + QUICK_TILE_GAP) / (QUICK_TILE_WIDTH + QUICK_TILE_GAP)));
}

/** The space under a row. It is part of the row, so the virtual list measures it with the row. */
export function rowPaddingBottom(row: ShelfRow, viewMode: BookmarkViewMode, lastOfShelf: boolean): number {
  if (row.type === "shelf_header") {
    return SHELF_HEADER_GAP;
  }
  if (row.type === "filter_chips") {
    return FILTER_CHIPS_GAP;
  }
  if (row.type === "quick_access") {
    return QUICK_ACCESS_GAP;
  }
  if (row.type === "empty_state") {
    return 0;
  }
  return lastOfShelf ? SHELF_GAP : cardGap(viewMode);
}

export interface RowMetrics {
  viewMode: BookmarkViewMode;
  /** Cards without the address and tags line. */
  compact: boolean;
  /** Width of one column, for the height of a gallery cover. */
  columnWidth: number;
}

function contentHeight(row: ShelfRow, metrics: RowMetrics): number {
  if (row.type === "shelf_header") {
    return SHELF_HEADER_HEIGHT;
  }
  if (row.type === "filter_chips") {
    return FILTER_CHIPS_HEIGHT;
  }
  if (row.type === "quick_access") {
    return QUICK_ACCESS_HEIGHT;
  }
  if (row.type === "shelf_more") {
    return MORE_ROW_HEIGHT;
  }
  if (row.type === "shelf_empty") {
    return EMPTY_SHELF_HEIGHT;
  }
  if (row.type === "empty_state") {
    return EMPTY_STATE_HEIGHT;
  }
  if (metrics.viewMode === "list") {
    return LIST_ROW_HEIGHT;
  }
  if (metrics.viewMode === "gallery") {
    return Math.round(metrics.columnWidth / COVER_RATIO) + GALLERY_BODY_HEIGHT;
  }
  return metrics.compact ? COMPACT_CARD_HEIGHT : GRID_CARD_HEIGHT;
}

/** The height the virtual list assumes for a row until the row is measured. */
export function estimateRowHeight(row: ShelfRow, metrics: RowMetrics, lastOfShelf: boolean, first: boolean): number {
  return contentHeight(row, metrics)
    + rowPaddingBottom(row, metrics.viewMode, lastOfShelf)
    + (first ? CONTENT_PADDING_TOP : 0);
}

export interface BandRect {
  top: number;
  height: number;
}

/**
 * Where a shelf's highlight sits. `start` is where the shelf's first row
 * starts and `end` where its last row ends; `trailing` is the space under the
 * last row, and `startsAtTop` says the first row carries the list's top padding.
 */
export function shelfBandRect(start: number, end: number, startsAtTop: boolean, trailing: number): BandRect {
  const top = start + (startsAtTop ? CONTENT_PADDING_TOP : 0) - BAND_OUTSET;
  const bottom = end - trailing + BAND_OUTSET;
  return { top, height: Math.max(0, bottom - top) };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test test/row-metrics.test.ts`
Expected: PASS — 12 pass.

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/content/row-metrics.ts test/row-metrics.test.ts
git commit -m "feat(content): add the row metrics of the shelves view"
```

### Task 13: The quick-access row and the sponsored card

One row at the top of the "All bookmarks" view: the workspace's favourites as 76px tiles, as many as fit, and one sponsored card at the right end. The row replaces `HeroSection`'s ad carousel; the old components are deleted in Task 14, when nothing imports them any more.

**Files:**
- Create: `components/dashboard/content/sponsored-card.tsx`
- Create: `components/dashboard/content/quick-access.tsx`
- Modify: `test/helpers/virtualizer.ts` (a quiet ads store for tests)
- Test: `test/quick-access.test.tsx`

**Interfaces:**
- Consumes: `quickAccessCapacity` (Task 12); `quickAccessName` (Task 5); `CARD_SURFACE_CLASSES` (Task 8); `useAdsStore` and `Ad` from `@/store/ads-store`; `smartOpenUrl`, `openInNewTab`; `openBookmarkDialog`; copy `quickAccess_label`, `quickAccess_removeFavorite`, `sponsoredCard_label` (Task 2).
- Produces:
  - `sponsored-card.tsx`: `pickSponsoredAd(ads: readonly Ad[], seed: number): Ad | null`; `useSponsoredAd(): Ad | null` (one draw per page load); `SponsoredCard({ ad: Ad; className?: string })`, an `<a>` with `data-sponsored-card={ad.id}`.
  - `quick-access.tsx`: `QuickAccess({ favorites: readonly Bookmark[]; width: number; narrow: boolean })`, memoized; each tile is a `<button>` with `data-quick-access-id={bookmark.id}`. Tiles are neither selectable nor draggable.
  - `test/helpers/virtualizer.ts`: `installQuietAdsStore(replacer): Promise<typeof useAdsStore>`.

- [ ] **Step 1: Give tests an ads store that never fetches**

In `test/helpers/virtualizer.ts`, replace:

```ts
  tabs.useTabsStore.setState({ loadTabs: async () => {} });
  await replacer.replace("@/store/tabs-store", tabs);
}
```

with:

```ts
  tabs.useTabsStore.setState({ loadTabs: async () => {} });
  await replacer.replace("@/store/tabs-store", tabs);
}

/** Views with a sponsored card refresh the ads when they mount; tests must never reach the ads API. */
export async function installQuietAdsStore(
  replacer: ModuleReplacer,
): Promise<typeof import("@/store/ads-store").useAdsStore> {
  const ads = await importFresh<typeof import("@/store/ads-store")>("store/ads-store.ts");
  ads.useAdsStore.setState({ ensureFresh: () => {} });
  await replacer.replace("@/store/ads-store", ads);
  return ads.useAdsStore;
}
```

- [ ] **Step 2: Write the failing test**

Create `test/quick-access.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { Ad } from "@/store/ads-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  rightClick,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { makeBookmark } from "./helpers/library-fixtures";
import { installQuietAdsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const smartOpenUrl = mock(async (_url: string) => {});
const openInNewTab = mock(async (_url: string) => {});
const toggleFavorite = mock((_id: string) => {});
let app: AppModules;
let useAdsStore: typeof import("@/store/ads-store").useAdsStore;
let QuickAccess: typeof import("@/components/dashboard/content/quick-access").QuickAccess;
let pickSponsoredAd: typeof import("@/components/dashboard/content/sponsored-card").pickSponsoredAd;
let view: RenderResult | null = null;

const favorites = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) =>
  makeBookmark(id, { title: `${id.toUpperCase()} – The long name of ${id}`, isFavorite: true }),
);

function makeAd(id: string): Ad {
  return {
    id,
    title: `Ad ${id}`,
    description: `About ${id}`,
    badge: "AD",
    action: "Learn more",
    websiteUrl: `https://ads.example.com/${id}`,
    weight: 1,
    gradient: "from-blue-500/20 to-cyan-500/20",
    iconColor: "text-blue-500/80",
  };
}

const tiles = () => Array.from(document.querySelectorAll("[data-quick-access-id]"));

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  useAdsStore = await installQuietAdsStore(replacer);
  const realTabs = await importFresh<typeof import("@/lib/chrome/tabs")>("lib/chrome/tabs.ts");
  await replacer.replace("@/lib/chrome/tabs", { ...realTabs, smartOpenUrl, openInNewTab });
  ({ pickSponsoredAd } = await importFresh<typeof import("@/components/dashboard/content/sponsored-card")>(
    "components/dashboard/content/sponsored-card.tsx",
  ));
  ({ QuickAccess } = await importFresh<typeof import("@/components/dashboard/content/quick-access")>(
    "components/dashboard/content/quick-access.tsx",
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
  smartOpenUrl.mockClear();
  openInNewTab.mockClear();
  toggleFavorite.mockClear();
  app.useBookmarksStore.setState({ toggleFavorite });
  act(() => useAdsStore.setState({ homepageAds: [] }));
});

test("shows as many favourites as fit, named by the start of their titles", () => {
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: false }));

  expect(tiles().map((tile) => tile.getAttribute("data-quick-access-id"))).toEqual(["a", "b", "c", "d", "e"]);
  const first = getBySelector('[data-quick-access-id="a"]');
  expect(first.textContent).toBe("A");
  expect(first.getAttribute("title")).toBe("A – The long name of a");
  expect(getBySelector("[data-quick-access]").getAttribute("aria-label")).toBe("quickAccess_label");
});

test("a tile opens its bookmark and is neither selectable nor a bookmark card", () => {
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: false }));

  click(getBySelector('[data-quick-access-id="b"]'));

  expect(smartOpenUrl).toHaveBeenCalledWith("https://example.com/b");
  expect(document.querySelector('[role="checkbox"]')).toBeNull();
  expect(document.querySelector("[data-bookmark-id]")).toBeNull();
});

test("right-click offers open, open in a new tab, edit and remove from favourites", async () => {
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: false }));
  await act(async () => {
    rightClick(getBySelector('[data-quick-access-id="c"]'));
  });

  const items = Array.from(document.querySelectorAll('[data-slot="context-menu-item"]')).map((item) => item.textContent?.trim());
  expect(items).toEqual(["bookmarkCard_openSmart", "bookmarkCard_openNewTab", "bookmarkCard_edit", "quickAccess_removeFavorite"]);

  click(getByText("quickAccess_removeFavorite"));
  expect(toggleFavorite).toHaveBeenCalledWith("c");
});

test("a sponsored card sits at the end of the row and takes its width from the tiles", () => {
  act(() => useAdsStore.setState({ homepageAds: [makeAd("one")] }));
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: false }));

  expect(tiles()).toHaveLength(1);
  const card = getBySelector<HTMLAnchorElement>("[data-sponsored-card]");
  expect(card.getAttribute("href")).toBe("https://ads.example.com/one");
  expect(card.textContent).toContain("Ad one");
  expect(card.textContent).toContain("About one");
  expect(card.textContent).toContain("sponsoredCard_label");
  expect(card.className).toContain("w-[236px]");
});

test("in a narrow scroll area the card wraps below the tiles and spans the row", () => {
  act(() => useAdsStore.setState({ homepageAds: [makeAd("one")] }));
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: true }));

  expect(tiles()).toHaveLength(5);
  expect(getBySelector("[data-quick-access]").className).toContain("flex-col");
  expect(getBySelector("[data-sponsored-card]").className).toContain("w-full");
});

test("without favourites the row is the sponsored card alone, and nothing without either", () => {
  view = render(app, createElement(QuickAccess, { favorites: [], width: 400, narrow: false }));
  expect(document.querySelector("[data-quick-access]")).toBeNull();

  act(() => useAdsStore.setState({ homepageAds: [makeAd("one")] }));
  expect(tiles()).toHaveLength(0);
  expect(document.querySelector("[data-sponsored-card]")).not.toBeNull();
});

test("the sponsored ad is picked by one draw", () => {
  const ads = [makeAd("one"), makeAd("two"), makeAd("three")];
  expect(pickSponsoredAd([], 0.5)).toBeNull();
  expect(pickSponsoredAd(ads, 0)?.id).toBe("one");
  expect(pickSponsoredAd(ads, 0.5)?.id).toBe("two");
  expect(pickSponsoredAd(ads, 0.999)?.id).toBe("three");
  expect(pickSponsoredAd(ads, 1)?.id).toBe("three");
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `bun test test/quick-access.test.tsx`
Expected: FAIL — `components/dashboard/content/sponsored-card.tsx` does not exist.

- [ ] **Step 4: Write the sponsored card**

Create `components/dashboard/content/sponsored-card.tsx`:

```tsx
import * as React from "react";
import { Sparkles } from "lucide-react";
import { CARD_SURFACE_CLASSES } from "@/components/dashboard/bookmark-card/card-state";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { useAdsStore, type Ad } from "@/store/ads-store";

/** One draw per page load, so the card shows the same ad for as long as the page is open. */
const PAGE_SEED = Math.random();

/** The ad at `seed`'s share of the list; `seed` is in [0, 1]. */
export function pickSponsoredAd(ads: readonly Ad[], seed: number): Ad | null {
  if (ads.length === 0) {
    return null;
  }
  return ads[Math.min(ads.length - 1, Math.floor(seed * ads.length))] ?? null;
}

/** The homepage ad of this page load, or null when there is none. */
export function useSponsoredAd(): Ad | null {
  const ads = useAdsStore((s) => s.homepageAds);
  return React.useMemo(() => pickSponsoredAd(ads, PAGE_SEED), [ads]);
}

interface SponsoredCardProps {
  ad: Ad;
  className?: string;
}

/** A single quiet ad: icon, title, one line of text and the "Sponsored" mark. It opens in this tab, like the old banner. */
export function SponsoredCard({ ad, className }: SponsoredCardProps) {
  const { t } = useTranslation();
  return (
    <a
      href={ad.websiteUrl}
      rel="noopener noreferrer sponsored"
      data-sponsored-card={ad.id}
      className={cn(
        "flex h-[60px] w-[236px] shrink-0 items-center gap-2.5 rounded-[10px] px-3 transition-shadow duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        CARD_SURFACE_CLASSES,
        className,
      )}
    >
      <span className={cn("flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br", ad.gradient)}>
        {ad.iconUrl ? (
          <FaviconImage src={ad.iconUrl} className="size-5 object-contain" />
        ) : (
          <Sparkles aria-hidden="true" className={cn("size-4", ad.iconColor)} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 truncate text-[13px] font-medium leading-[18px]">{ad.title}</span>
          <span className="shrink-0 rounded bg-muted px-1 text-[10px] leading-4 text-muted-foreground">
            {t("sponsoredCard_label")}
          </span>
        </span>
        <span className="block truncate text-[11.5px] leading-4 text-muted-foreground">{ad.description}</span>
      </span>
    </a>
  );
}
```

- [ ] **Step 5: Write the quick-access row**

Create `components/dashboard/content/quick-access.tsx`:

```tsx
import * as React from "react";
import { ExternalLink, HeartOff, Pencil } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { quickAccessName } from "@/lib/bookmark-display";
import { openInNewTab, smartOpenUrl } from "@/lib/chrome/tabs";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { quickAccessCapacity } from "./row-metrics";
import { SponsoredCard, useSponsoredAd } from "./sponsored-card";

interface QuickAccessTileProps {
  bookmark: Bookmark;
}

function QuickAccessTile({ bookmark }: QuickAccessTileProps) {
  const { t } = useTranslation();
  const toggleFavorite = useBookmarksStore((s) => s.toggleFavorite);
  const handleOpen = React.useCallback(() => {
    void smartOpenUrl(bookmark.url);
  }, [bookmark.url]);
  const handleOpenNewTab = React.useCallback(() => {
    void openInNewTab(bookmark.url);
  }, [bookmark.url]);
  const handleEdit = React.useCallback(() => openBookmarkDialog({ bookmarkId: bookmark.id }), [bookmark.id]);
  const handleRemove = React.useCallback(() => toggleFavorite(bookmark.id), [toggleFavorite, bookmark.id]);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          data-quick-access-id={bookmark.id}
          title={bookmark.title}
          onClick={handleOpen}
          className="flex w-[76px] shrink-0 flex-col items-center gap-1.5 rounded-[10px] p-1.5 hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex size-10 items-center justify-center rounded-[10px] bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_2px_rgb(0_0_0/0.04)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.07)]">
            <FaviconImage src={bookmark.favicon} className="size-5" hasDarkIcon={bookmark.hasDarkIcon} />
          </span>
          <span className="w-full truncate text-center text-[11.5px] leading-4 text-muted-foreground">
            {quickAccessName(bookmark.title)}
          </span>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={handleOpen}>
          <ExternalLink className="size-4" />
          {t("bookmarkCard_openSmart")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={handleOpenNewTab}>
          <ExternalLink className="size-4" />
          {t("bookmarkCard_openNewTab")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={handleEdit}>
          <Pencil className="size-4" />
          {t("bookmarkCard_edit")}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={handleRemove}>
          <HeartOff className="size-4" />
          {t("quickAccess_removeFavorite")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

interface QuickAccessProps {
  /** The workspace's favourites in the current order; the row shows as many as fit. */
  favorites: readonly Bookmark[];
  /** The row's width in px: the scroll area without its padding. */
  width: number;
  /** The scroll area is under 760px wide: the sponsored card wraps below the tiles. */
  narrow: boolean;
}

/** Shortcuts to the favourites, with one sponsored card at the end. Renders nothing when it has neither. */
export const QuickAccess = React.memo(function QuickAccess({ favorites, width, narrow }: QuickAccessProps) {
  const { t } = useTranslation();
  const ad = useSponsoredAd();
  const tiles = React.useMemo(
    () => favorites.slice(0, quickAccessCapacity(width, ad !== null && !narrow)),
    [favorites, width, ad, narrow],
  );
  if (tiles.length === 0 && !ad) {
    return null;
  }
  return (
    <div
      role="group"
      aria-label={t("quickAccess_label")}
      data-quick-access=""
      className={cn("flex", narrow ? "flex-col gap-2" : "items-center gap-3")}
    >
      {tiles.length > 0 && (
        <div className="flex min-w-0 flex-1 gap-0.5 overflow-hidden">
          {tiles.map((bookmark) => (
            <QuickAccessTile key={bookmark.id} bookmark={bookmark} />
          ))}
        </div>
      )}
      {ad && <SponsoredCard ad={ad} className={narrow ? "w-full" : undefined} />}
    </div>
  );
});
```

- [ ] **Step 6: Run the test and the type check**

Run: `bun test test/quick-access.test.tsx`
Expected: PASS — 7 pass.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 7: Commit**

```bash
git add components/dashboard/content/sponsored-card.tsx components/dashboard/content/quick-access.tsx test/helpers/virtualizer.ts test/quick-access.test.tsx
git commit -m "feat(content): add the quick-access row and the sponsored card"
```

### Task 14: The shelves view

`components/dashboard/content.tsx` becomes `components/dashboard/content/index.tsx`. `BookmarksContent` now renders the rows of `buildShelfRows`: the tag chips, the quick-access row, and one shelf per collection with a preview. Every shelf is open by default. The hero (clock, search, ad carousel) and the title block leave the scroll area, and `hero-section.tsx` and `ad-banner.tsx` are deleted with the old view. The top bar of Task 15 takes the title, count, clock and search; it is mounted in Task 19, so between this task and Task 19 the page has no search box and no clock, and the old header still sits above the new view.

What stays exactly as it is: the drag sensor, the draggable wrapper with its dashed placeholder, one drop target per header and per row, and the drop ids. What changes for drops is only the highlight: a row no longer tints itself; one `ShelfHighlight` element under the rows covers the whole shelf.

**Files:**
- Create: `hooks/use-element-width.ts`
- Create: `store/content-summary-store.ts`
- Create: `components/dashboard/content/draggable-bookmark-card.tsx`
- Create: `components/dashboard/content/shelf-highlight.tsx`
- Create: `components/dashboard/content/index.tsx`
- Delete: `components/dashboard/content.tsx`, `components/dashboard/hero-section.tsx`, `components/dashboard/ad-banner.tsx`
- Modify: `test/helpers/virtualizer.ts`, `test/library-selection.test.tsx`, `test/library-visible-filters.test.tsx`
- Test: `test/shelves-view.test.tsx`

**Interfaces:**
- Consumes: `buildShelfRows`, `groupBookmarksByShelf`, `columnsForWidth`, `contentPaddingX`, `cardGap`, `findBookmarkRowIndex`, `NARROW_SCROLL_WIDTH`, `UNCATEGORIZED_SHELF_ID` (Task 6); `createRangeExtractor`, `activeStickyIndex` (Task 7); `BookmarkCard` (Tasks 9 and 10); `ShelfHeader`, `DroppableBand`, `bandCollectionKey`, `ACCEPTED_DRAG_TYPES` (Task 11); the row metrics (Task 12); `QuickAccess` (Task 13); `useSettingsStore` display state (Task 4); `useTabsDndContext` and `BookmarkDragData` from `@/components/dashboard/tabs-dnd-provider`.
- Produces:
  - `hooks/use-element-width.ts`: `useElementWidth(ref: React.RefObject<HTMLElement | null>): number`.
  - `store/content-summary-store.ts`: `useContentSummaryStore` with `visibleCount: number | null` and `setVisibleCount(count: number | null)`. The page under the top bar reports how many bookmarks it lists; the top bar reads it.
  - `content/draggable-bookmark-card.tsx`: `DraggableBookmarkCard({ bookmark: Bookmark; variant: BookmarkViewMode; compact: boolean; isHighlighted: boolean })`, memoized. Drag id `bookmark-${id}`, drag data `BookmarkDragData`, both unchanged.
  - `content/shelf-highlight.tsx`: `ShelfHighlight({ getRect: (collectionKey: string) => BandRect | null; insetX: number })`. The element carries `data-shelf-highlight={collectionKey}`.
  - `content/index.tsx`: `BookmarksContent`. The scroll element carries `data-content-scroll` and is the `content` container (`@container/content`). Each row's positioned wrapper carries `data-row-type={row.type}`, `data-index`, and `data-shelf={collectionId}` when the row belongs to a shelf. The "N more" cell and the "Show N more" button carry `data-shelf-more={collectionId}`.
  - `test/helpers/virtualizer.ts`: `installMeasuredVirtualizer` now also measures every row as 40px.

- [ ] **Step 1: Give rows a height in component tests**

happy-dom has no layout, so every row of the virtual list measures 0. Rows that all start at offset 0 make the list's binary search land in the middle of the list, and a view with more than about ten rows then leaves out the first ones. Give every row a fixed height.

In `test/helpers/virtualizer.ts`, replace:

```ts
/**
 * happy-dom has no layout, so @tanstack/react-virtual would render no rows.
 * This makes every scroll element measure 1200×2000 and records scroll requests.
 */
export async function installMeasuredVirtualizer(replacer: ModuleReplacer, scrollOffsets: number[] = []): Promise<void> {
  const virtual = await import("@tanstack/react-virtual");
  const useRealVirtualizer = virtual.useVirtualizer;
  await replacer.replace("@tanstack/react-virtual", {
    ...virtual,
    useVirtualizer: (options: Parameters<typeof virtual.useVirtualizer>[0]) => useRealVirtualizer({
      ...options,
      initialRect: { width: 1200, height: 2000 },
```

with:

```ts
const MEASURED_ROW_HEIGHT = 40;

/**
 * happy-dom has no layout, so @tanstack/react-virtual would render no rows.
 * This makes every scroll element measure 1200×2000 and every row 40px, and
 * records scroll requests. Rows need a height: rows that all measure 0 share
 * one offset, and a long list then skips its first rows.
 */
export async function installMeasuredVirtualizer(replacer: ModuleReplacer, scrollOffsets: number[] = []): Promise<void> {
  const virtual = await import("@tanstack/react-virtual");
  const useRealVirtualizer = virtual.useVirtualizer;
  await replacer.replace("@tanstack/react-virtual", {
    ...virtual,
    useVirtualizer: (options: Parameters<typeof virtual.useVirtualizer>[0]) => useRealVirtualizer({
      ...options,
      initialRect: { width: 1200, height: 2000 },
      measureElement: () => MEASURED_ROW_HEIGHT,
```

- [ ] **Step 2: Update the selection test of the library**

Shelves are open by default now and collapse through the header's arrow, so the tests collapse a shelf themselves.

In `test/library-selection.test.tsx`, replace:

```ts
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { installMeasuredVirtualizer, installQuietTabsStore } from "./helpers/virtualizer";
```

with:

```ts
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { installMeasuredVirtualizer, installQuietAdsStore, installQuietTabsStore } from "./helpers/virtualizer";
```

In `test/library-selection.test.tsx`, replace:

```ts
  await installQuietTabsStore(replacer);
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content.tsx"));
```

with:

```ts
  await installQuietTabsStore(replacer);
  await installQuietAdsStore(replacer);
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content/index.tsx"));
```

In `test/library-selection.test.tsx`, replace:

```ts
  act(() => {
    useSelectionStore.getState().clear();
  });
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
});

const headerCheckbox = (name: string) => getBySelector(`[aria-label="bookmarksContent_selectCollection[${name}]"]`);
```

with:

```ts
  act(() => {
    useSelectionStore.getState().clear();
    app.useSettingsStore.getState().reset();
  });
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
});

const headerCheckbox = (name: string) => getBySelector(`[aria-label="bookmarksContent_selectCollection[${name}]"]`);
const collapseArrow = (name: string) => getBySelector(`[aria-label="shelf_collapse[${name}]"]`);
```

In `test/library-selection.test.tsx`, replace:

```ts
  test("a header checkbox selects its whole group, even collapsed, and clears it again", () => {
    expect(document.querySelector('[data-bookmark-id="p1"]')).toBeNull();
```

with:

```ts
  test("a header checkbox selects its whole group, even collapsed, and clears it again", () => {
    click(collapseArrow("projects"));
    expect(document.querySelector('[data-bookmark-id="p1"]')).toBeNull();
```

In `test/library-selection.test.tsx`, replace:

```ts
    click(getByText("bookmarksContent_uncategorized"));
    click(getBySelector('[data-bookmark-id="r1"] [role="checkbox"]'));
```

with:

```ts
    click(collapseArrow("projects"));
    click(getBySelector('[data-bookmark-id="r1"] [role="checkbox"]'));
```

In `test/library-selection.test.tsx`, replace:

```ts
    click(getByText("reading"));
    expect(document.querySelector('[data-bookmark-id="r1"]')).toBeNull();
```

with:

```ts
    click(collapseArrow("reading"));
    expect(document.querySelector('[data-bookmark-id="r1"]')).toBeNull();
```

- [ ] **Step 3: Update the filter test of the library**

The Favorites tests of this file change in Task 17. Three library tests change here: the chips no longer include the type filter, the hero is gone, and the uncategorized shelf is open unless the user collapsed it.

In `test/library-visible-filters.test.tsx`, replace:

```ts
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
```

with:

```ts
import { click, getBySelector, getByText, installAppModules, queryByText, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
```

In `test/library-visible-filters.test.tsx`, replace:

```ts
import { installMeasuredVirtualizer, installQuietTabsStore } from "./helpers/virtualizer";
```

with:

```ts
import { installMeasuredVirtualizer, installQuietAdsStore, installQuietTabsStore } from "./helpers/virtualizer";
```

In `test/library-visible-filters.test.tsx`, replace:

```ts
  await installQuietTabsStore(replacer);
  ({ FavoritesContent } = await importFresh<typeof import("@/components/dashboard/favorites-content")>("components/dashboard/favorites-content.tsx"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content.tsx"));
```

with:

```ts
  await installQuietTabsStore(replacer);
  await installQuietAdsStore(replacer);
  ({ FavoritesContent } = await importFresh<typeof import("@/components/dashboard/favorites-content")>("components/dashboard/favorites-content.tsx"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content/index.tsx"));
```

In `test/library-visible-filters.test.tsx`, replace:

```ts
  scrollOffsets.length = 0;
  app.useWorkspaceStore.setState({ activeWorkspaceId: "home", workspaces: [makeWorkspace("home")], collections: [makeCollection("reading", "home")], tags: [makeTag("frontend", "Frontend"), makeTag("other", "Other")] });
```

with:

```ts
  scrollOffsets.length = 0;
  app.useSettingsStore.getState().reset();
  app.useWorkspaceStore.setState({ activeWorkspaceId: "home", workspaces: [makeWorkspace("home")], collections: [makeCollection("reading", "home")], tags: [makeTag("frontend", "Frontend"), makeTag("other", "Other")] });
```

In `test/library-visible-filters.test.tsx`, replace:

```ts
test("the library shows the same chips plus its type filter, and clearing resets both", () => {
  const bookmarks = [makeBookmark("article", { collectionId: "reading", tags: ["frontend"] })];
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks), selectedTags: ["frontend"], filterType: "with-tags" });
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
  expect(getByText("bookmarksContent_withTags")).toBeTruthy();
  expect(getBySelector('[aria-label="activeFilterChips_removeTag[Frontend]"]')).toBeTruthy();

  click(getByText("activeFilterChips_clearAll"));

  expect(app.useBookmarksStore.getState().selectedTags).toEqual([]);
  expect(app.useBookmarksStore.getState().filterType).toBe("all");
  expect(document.querySelector('[aria-label="activeFilterChips_removeTag[Frontend]"]')).toBeNull();
});

test("a saved sort keeps the new-tab hero and does not mark the list as filtered", () => {
  const bookmarks = [makeBookmark("article", { collectionId: "reading" })];
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks), sortBy: "alpha-az" });
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
  expect(document.querySelector('input[placeholder="search_placeholderGlobal"]')).not.toBeNull();
  expect(document.body.textContent).toContain("bookmarksContent_bookmarkCount_one[1]");
  expect(document.body.textContent).not.toContain("bookmarksContent_filtered");
});

test("reveal expands a collapsed Uncategorized group before rendering and scrolling to its highlighted card", () => {
  const bookmarks = [makeBookmark("uncategorized", { collectionId: "" })];
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks) });
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
  expect(document.body.textContent).toContain("bookmarksContent_uncategorized");
  expect(document.querySelector('[data-bookmark-id="uncategorized"]')).toBeNull();
  scrollOffsets.length = 0;
  act(() => { expect(revealBookmark("uncategorized")).toBe(true); });
  const card = getBySelector('[data-bookmark-id="uncategorized"]');
  expect(card.className).toContain("ring-2");
  expect(scrollOffsets.length).toBeGreaterThan(0);
});
```

with:

```ts
test("the library shows the tag chips; the type filter belongs to the toolbar and survives clearing them", () => {
  const bookmarks = [makeBookmark("article", { collectionId: "reading", tags: ["frontend"] })];
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks), selectedTags: ["frontend"], filterType: "with-tags" });
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
  expect(queryByText("bookmarksContent_withTags")).toBeNull();
  expect(getBySelector('[aria-label="activeFilterChips_removeTag[Frontend]"]')).toBeTruthy();

  click(getByText("activeFilterChips_clearAll"));

  expect(app.useBookmarksStore.getState().selectedTags).toEqual([]);
  expect(app.useBookmarksStore.getState().filterType).toBe("with-tags");
  expect(document.querySelector('[aria-label="activeFilterChips_removeTag[Frontend]"]')).toBeNull();
});

test("a saved sort is not a filter: the quick-access row stays above the shelves", () => {
  const bookmarks = [makeBookmark("article", { collectionId: "reading", isFavorite: true })];
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks), sortBy: "alpha-az" });
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
  expect(document.querySelector('[data-row-type="quick_access"]')).not.toBeNull();
  expect(document.querySelector('[data-bookmark-id="article"]')).not.toBeNull();
  expect(document.querySelector('input[placeholder="search_placeholderGlobal"]')).toBeNull();
});

test("reveal expands a collapsed Uncategorized shelf before rendering and scrolling to its highlighted card", () => {
  const bookmarks = [makeBookmark("uncategorized", { collectionId: "" })];
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks) });
  app.useSettingsStore.setState({ collapsedCollectionIds: ["uncategorized"] });
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
  expect(document.body.textContent).toContain("bookmarksContent_uncategorized");
  expect(document.querySelector('[data-bookmark-id="uncategorized"]')).toBeNull();
  scrollOffsets.length = 0;
  act(() => { expect(revealBookmark("uncategorized")).toBe(true); });
  const card = getBySelector('[data-bookmark-id="uncategorized"]');
  expect(card.className).toContain("ring-2");
  expect(scrollOffsets.length).toBeGreaterThan(0);
  expect(app.useSettingsStore.getState().collapsedCollectionIds).toEqual([]);
});
```

- [ ] **Step 4: Write the failing test of the shelves view**

Create `test/shelves-view.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import type { DragData } from "@/components/dashboard/tabs-dnd-provider";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  queryByText,
  render,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeTag, makeWorkspace } from "./helpers/library-fixtures";
import { installMeasuredVirtualizer, installQuietAdsStore, installQuietTabsStore } from "./helpers/virtualizer";

interface DndState {
  activeData: DragData | null;
  overCollectionId: string | null;
}

const replacer = createModuleReplacer();
let app: AppModules;
let BookmarksContent: typeof import("@/components/dashboard/content").BookmarksContent;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let useContentSummaryStore: typeof import("@/store/content-summary-store").useContentSummaryStore;
let view: RenderResult | null = null;
/** 700px of scroll width: 16px of padding, three card columns, two gallery columns. */
let scrollWidth = 700;
let dnd: DndState = { activeData: null, overCollectionId: null };

const inbox = ["i1", "i2"].map((id) => makeBookmark(id, { collectionId: "inbox" }));
const work = ["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8"].map((id) => makeBookmark(id, { collectionId: "work" }));
const loose = makeBookmark("u1", { collectionId: "" });
const everything = [...inbox, ...work, loose];
const bookmarkDrag: DragData = {
  type: "bookmark",
  bookmarkId: "i1",
  title: "i1",
  url: "https://example.com/i1",
  favicon: "",
  imageUrl: "",
  variant: "grid",
};

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installMeasuredVirtualizer(replacer);
  await installQuietTabsStore(replacer);
  await installQuietAdsStore(replacer);
  await replacer.replace("@/hooks/use-element-width", { useElementWidth: () => scrollWidth });
  const realDnd = await import("@/components/dashboard/tabs-dnd-provider");
  await replacer.replace("@/components/dashboard/tabs-dnd-provider", { ...realDnd, useTabsDndContext: () => dnd });
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ useContentSummaryStore } = await import("@/store/content-summary-store"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content/index.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  scrollWidth = 700;
  dnd = { activeData: null, overCollectionId: null };
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [
      makeCollection("inbox", "home", { name: "Inbox", isDefault: true, position: 0 }),
      makeCollection("play", "home", { name: "Play", position: 1 }),
      makeCollection("work", "home", { name: "Work", position: 2 }),
    ],
    tags: [makeTag("frontend", "Frontend")],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(everything),
    countsByCollection: countsByCollection(everything),
    selectedCollection: "all",
    selectedTags: [],
    filterType: "all",
    searchQuery: "",
    sortBy: "alpha-az",
    viewMode: "grid",
    highlightedBookmarkId: null,
  });
  act(() => {
    useSelectionStore.getState().clear();
    app.useSettingsStore.getState().reset();
  });
});

function renderContent(): void {
  view?.unmount();
  view = render(app, createElement(MemoryRouter, null, createElement(BookmarksContent)));
}
function rerenderContent(): void {
  view?.rerender(createElement(MemoryRouter, null, createElement(BookmarksContent)));
}
const ids = (selector: string, attribute: string) =>
  Array.from(document.querySelectorAll(selector)).map((element) => element.getAttribute(attribute));
const shelves = () => ids("[data-shelf-header]", "data-shelf-header");
const cardsOf = (shelf: string) => ids(`[data-shelf="${shelf}"] [data-bookmark-id]`, "data-bookmark-id");
const card = (id: string) => getBySelector(`[data-bookmark-id="${id}"]`);
const selected = () => [...useSelectionStore.getState().selectedIds].sort();

describe("shelves", () => {
  test("every shelf is open, in sidebar order, with the uncategorized shelf last", () => {
    renderContent();

    expect(shelves()).toEqual(["inbox", "work", "play", "uncategorized"]);
    expect(cardsOf("inbox")).toEqual(["i1", "i2"]);
    expect(cardsOf("uncategorized")).toEqual(["u1"]);
    expect(getBySelector('[data-shelf="play"][data-row-type="shelf_empty"]').textContent).toBe("bookmarksContent_emptyCollectionDropHint");
    expect(getBySelector("[data-content-scroll]").className).toContain("@container/content");
  });

  test("a card shelf previews two rows and turns its last cell into the rest", () => {
    renderContent();
    expect(cardsOf("work")).toEqual(["w1", "w2", "w3", "w4", "w5"]);
    const more = getBySelector('[data-shelf-more="work"]');
    expect(more.textContent).toBe("shelf_more[3]");
    expect(queryByText("shelf_showLess")).toBeNull();

    click(more);
    expect(cardsOf("work")).toHaveLength(8);
    expect(document.querySelector('[data-shelf-more="work"]')).toBeNull();

    click(getByText("shelf_showLess"));
    expect(cardsOf("work")).toHaveLength(5);
  });

  test("a list shelf previews six rows and offers the rest on a line below", () => {
    app.useBookmarksStore.setState({ viewMode: "list" });
    renderContent();
    expect(cardsOf("work")).toEqual(["w1", "w2", "w3", "w4", "w5", "w6"]);
    expect(card("w1").className).toContain("h-9");
    const more = getBySelector('[data-shelf-more="work"]');
    expect(more.textContent).toBe("shelf_showRest[2]");

    click(more);
    expect(cardsOf("work")).toHaveLength(8);
  });

  test("a gallery shelf previews one row of covers", () => {
    app.useBookmarksStore.setState({ viewMode: "gallery" });
    renderContent();
    expect(cardsOf("work")).toEqual(["w1", "w2"]);
    expect(card("w1").querySelector("[data-bookmark-cover]")).not.toBeNull();
    expect(getBySelector('[data-shelf-more="work"]').textContent).toBe("shelf_showRest[6]");
  });

  test("the preview follows the display options and the width", () => {
    renderContent();
    act(() => app.useSettingsStore.getState().setDisplayPrefs({ previewRows: 4 }));
    expect(cardsOf("work")).toHaveLength(8);

    act(() => app.useSettingsStore.getState().setDisplayPrefs({ previewRows: 2 }));
    scrollWidth = 500;
    rerenderContent();
    expect(cardsOf("work")).toEqual(["w1", "w2", "w3"]);
    expect(getBySelector('[data-shelf-more="work"]').textContent).toBe("shelf_more[5]");

    act(() => app.useSettingsStore.getState().setDisplayPrefs({ previewRows: 0 }));
    expect(cardsOf("work")).toHaveLength(8);
  });

  test("cards lose the address and tags line when the option is off", () => {
    renderContent();
    expect(card("i1").className).toContain("h-20");
    act(() => app.useSettingsStore.getState().setDisplayPrefs({ showCardMeta: false }));
    expect(card("i1").className).toContain("h-12");
    expect(getBySelector('[data-shelf-more="work"]').className).toContain("h-12");
  });

  test("collapsing a shelf hides its rows and is remembered", () => {
    renderContent();
    click(getBySelector('[aria-label="shelf_collapse[Work]"]'));

    expect(cardsOf("work")).toEqual([]);
    expect(document.querySelector('[data-shelf-more="work"]')).toBeNull();
    expect(app.useSettingsStore.getState().collapsedCollectionIds).toEqual(["work"]);
    expect(getBySelector('[aria-label="shelf_expand[Work]"]').getAttribute("aria-expanded")).toBe("false");
    expect(shelves()).toEqual(["inbox", "work", "play", "uncategorized"]);
  });

  test("collapsed shelves of collections that no longer exist are forgotten", () => {
    app.useSettingsStore.setState({ collapsedCollectionIds: ["gone", "work", "uncategorized"] });
    renderContent();
    expect(app.useSettingsStore.getState().collapsedCollectionIds).toEqual(["work", "uncategorized"]);
  });

  test("one collection lists everything without shelves or a preview", () => {
    app.useBookmarksStore.setState({ selectedCollection: "work" });
    renderContent();
    expect(shelves()).toEqual([]);
    expect(ids("[data-bookmark-id]", "data-bookmark-id")).toHaveLength(8);
    expect(document.querySelector("[data-shelf-more]")).toBeNull();
  });
});

describe("filters and the quick-access row", () => {
  test("a filter hides the shelves without a match", () => {
    const starred = everything.map((bookmark) => (bookmark.id === "w2" ? { ...bookmark, isFavorite: true } : bookmark));
    app.useBookmarksStore.setState({ bookmarks: bookmarkMap(starred), filterType: "favorites" });
    renderContent();
    expect(shelves()).toEqual(["work"]);
    expect(cardsOf("work")).toEqual(["w2"]);
    expect(queryByText("bookmarksContent_emptyCollectionDropHint")).toBeNull();
  });

  test("a filter without any match shows the empty state, which clears the filters", () => {
    app.useBookmarksStore.setState({ selectedTags: ["frontend"], filterType: "favorites" });
    renderContent();
    expect(shelves()).toEqual([]);
    expect(getByText("bookmarksContent_emptyTitle")).toBeTruthy();
    expect(getBySelector('[aria-label="activeFilterChips_removeTag[Frontend]"]')).toBeTruthy();

    click(getByText("bookmarksContent_clearFilters"));

    expect(app.useBookmarksStore.getState().selectedTags).toEqual([]);
    expect(app.useBookmarksStore.getState().filterType).toBe("all");
    expect(shelves()).toEqual(["inbox", "work", "play", "uncategorized"]);
  });

  test("the quick-access row shows the favourites on All bookmarks only", () => {
    const starred = everything.map((bookmark) => (bookmark.id === "w2" ? { ...bookmark, isFavorite: true } : bookmark));
    app.useBookmarksStore.setState({ bookmarks: bookmarkMap(starred) });
    renderContent();
    expect(ids("[data-quick-access-id]", "data-quick-access-id")).toEqual(["w2"]);
    expect(getBySelector("[data-content-scroll] [data-index]").getAttribute("data-row-type")).toBe("quick_access");

    act(() => app.useBookmarksStore.setState({ filterType: "favorites" }));
    expect(document.querySelector('[data-row-type="quick_access"]')).toBeNull();

    act(() => app.useBookmarksStore.setState({ filterType: "all", selectedCollection: "work" }));
    expect(document.querySelector('[data-row-type="quick_access"]')).toBeNull();

    act(() => app.useBookmarksStore.setState({ selectedCollection: "all" }));
    expect(document.querySelector('[data-row-type="quick_access"]')).not.toBeNull();
    act(() => app.useSettingsStore.getState().setDisplayPrefs({ showQuickAccess: false }));
    expect(document.querySelector('[data-row-type="quick_access"]')).toBeNull();
  });

  test("without favourites and ads there is no quick-access row", () => {
    renderContent();
    expect(document.querySelector('[data-row-type="quick_access"]')).toBeNull();
  });

  test("the page reports how many bookmarks it lists, and nothing once it is gone", () => {
    renderContent();
    expect(useContentSummaryStore.getState().visibleCount).toBe(11);

    act(() => app.useBookmarksStore.setState({ selectedCollection: "work" }));
    expect(useContentSummaryStore.getState().visibleCount).toBe(8);

    view?.unmount();
    view = null;
    expect(useContentSummaryStore.getState().visibleCount).toBeNull();
  });
});

describe("selection, reveal and drops", () => {
  test("Shift+click ranges cover only the cards on the page", () => {
    renderContent();
    click(getBySelector('[data-bookmark-id="w5"] [role="checkbox"]'));
    click(card("u1"), { shiftKey: true });
    expect(selected()).toEqual(["u1", "w5"]);
  });

  test("a shelf's checkbox selects its bookmarks beyond the preview too", () => {
    renderContent();
    click(getBySelector('[aria-label="bookmarksContent_selectCollection[Work]"]'));
    expect(selected()).toHaveLength(8);
  });

  test("revealing a bookmark beyond the preview shows its whole shelf", () => {
    renderContent();
    expect(document.querySelector('[data-bookmark-id="w8"]')).toBeNull();

    act(() => app.useBookmarksStore.getState().setHighlightedBookmarkId("w8"));

    expect(card("w8").className).toContain("ring-2");
    expect(getByText("shelf_showLess")).toBeTruthy();
  });

  test("the shelf at the top keeps its header stuck; the other headers are positioned by the list", () => {
    renderContent();
    const header = (shelf: string) => getBySelector(`[data-row-type="shelf_header"][data-shelf="${shelf}"]`);
    expect(header("inbox").style.position).toBe("sticky");
    expect(header("inbox").className).toContain("bg-canvas");
    expect(header("work").style.position).toBe("absolute");
    expect(header("work").style.transform).toContain("translateY(");
    expect(card("i1").closest("[data-row-type]")?.getAttribute("style")).toContain("translateY(");
  });

  test("a drag over a collection highlights its whole shelf, under the rows", () => {
    renderContent();
    expect(document.querySelector("[data-shelf-highlight]")).toBeNull();

    dnd = { activeData: bookmarkDrag, overCollectionId: "work" };
    rerenderContent();
    const highlight = getBySelector("[data-shelf-highlight]");
    expect(highlight.getAttribute("data-shelf-highlight")).toBe("work");
    expect(highlight.className).toContain("pointer-events-none");
    expect(highlight.previousElementSibling).toBeNull();
    expect(highlight.nextElementSibling?.hasAttribute("data-row-type")).toBe(true);
    // Three 40px rows, without the 20px under the shelf, plus 6px above and below.
    expect(highlight.style.height).toBe("112px");

    dnd = { activeData: bookmarkDrag, overCollectionId: "all" };
    rerenderContent();
    expect(document.querySelector('[data-shelf-highlight="all"]')).not.toBeNull();

    dnd = { activeData: bookmarkDrag, overCollectionId: "elsewhere" };
    rerenderContent();
    expect(document.querySelector("[data-shelf-highlight]")).toBeNull();

    dnd = { activeData: null, overCollectionId: "work" };
    rerenderContent();
    expect(document.querySelector("[data-shelf-highlight]")).toBeNull();
  });

  test("rows do not carry a drop tint of their own", () => {
    dnd = { activeData: bookmarkDrag, overCollectionId: "work" };
    renderContent();
    const tinted = Array.from(document.querySelectorAll("[data-row-type] *")).filter((element) => element.className.toString().includes("bg-primary/5"));
    expect(tinted).toEqual([]);
  });
});
```

- [ ] **Step 5: Run the tests to verify they fail**

Run: `bun test test/shelves-view.test.tsx test/library-selection.test.tsx`
Expected: FAIL — `@/hooks/use-element-width` and `components/dashboard/content/index.tsx` do not exist.

- [ ] **Step 6: Write the width hook and the summary store**

Create `hooks/use-element-width.ts`:

```ts
import * as React from "react";

/**
 * The element's inner width in px, kept current by a ResizeObserver. It is 0
 * until the element is measured; the first measurement happens before paint.
 */
export function useElementWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    setWidth(element.clientWidth);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setWidth(entry.contentRect.width);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
```

Create `store/content-summary-store.ts`:

```ts
import { create } from "zustand";

interface ContentSummaryState {
  /** How many bookmarks the current page lists after filtering; null on pages that report none. */
  visibleCount: number | null;
  setVisibleCount: (count: number | null) => void;
}

/** What the page under the top bar tells it. Memory only. */
export const useContentSummaryStore = create<ContentSummaryState>()((set) => ({
  visibleCount: null,
  setVisibleCount: (visibleCount) => set({ visibleCount }),
}));
```

- [ ] **Step 7: Write the draggable card and the shelf highlight**

Create `components/dashboard/content/draggable-bookmark-card.tsx`:

```tsx
import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import type { BookmarkDragData } from "@/components/dashboard/tabs-dnd-provider";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { BookmarkViewMode } from "@/lib/view-preferences";

interface DraggableBookmarkCardProps {
  bookmark: Bookmark;
  variant: BookmarkViewMode;
  compact: boolean;
  isHighlighted: boolean;
}

/** A card of the library, draggable to a collection. While it is dragged, a dashed outline keeps its place. */
export const DraggableBookmarkCard = React.memo(function DraggableBookmarkCard({
  bookmark,
  variant,
  compact,
  isHighlighted,
}: DraggableBookmarkCardProps) {
  const dragData = React.useMemo<BookmarkDragData>(() => ({
    type: "bookmark",
    bookmarkId: bookmark.id,
    title: bookmark.title,
    url: bookmark.url,
    favicon: bookmark.favicon,
    imageUrl: bookmark.imageUrl ?? "",
    variant,
  }), [bookmark.id, bookmark.title, bookmark.url, bookmark.favicon, bookmark.imageUrl, variant]);
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `bookmark-${bookmark.id}`,
    data: dragData,
  });

  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className="relative h-full min-w-0">
      <div className={cn("h-full", isDragging && "pointer-events-none opacity-0")}>
        <BookmarkCard bookmark={bookmark} variant={variant} compact={compact} isHighlighted={isHighlighted} />
      </div>
      {isDragging && (
        <div
          className={cn(
            "absolute inset-0 border-2 border-dashed border-muted-foreground/25 bg-muted/10",
            variant === "gallery" ? "rounded-xl" : "rounded-[10px]",
          )}
        />
      )}
    </div>
  );
});
```

Create `components/dashboard/content/shelf-highlight.tsx`:

```tsx
import { useTabsDndContext } from "@/components/dashboard/tabs-dnd-provider";
import { ACCEPTED_DRAG_TYPES } from "./droppable-band";
import type { BandRect } from "./row-metrics";

interface ShelfHighlightProps {
  /** The band of the collection under the pointer, in the list's coordinates; null when it has no rows here. */
  getRect: (collectionKey: string) => BandRect | null;
  /** Distance from the list's left and right edges. */
  insetX: number;
}

/**
 * The highlight of the shelf a drag is over. It is the only part of the list
 * that reads the drag context, so moving the pointer from one shelf to another
 * re-renders this element and no card. It is drawn before the rows, so cards
 * paint above it, and it takes no pointer events.
 */
export function ShelfHighlight({ getRect, insetX }: ShelfHighlightProps) {
  const { activeData, overCollectionId } = useTabsDndContext();
  if (!activeData || overCollectionId === null || !ACCEPTED_DRAG_TYPES.includes(activeData.type)) {
    return null;
  }
  const rect = getRect(overCollectionId);
  if (!rect) {
    return null;
  }
  return (
    <div
      aria-hidden="true"
      data-shelf-highlight={overCollectionId}
      className="pointer-events-none absolute rounded-[14px] bg-selection/[0.07] shadow-[inset_0_0_0_1.5px_var(--selection)]"
      style={{ top: rect.top, height: rect.height, left: insetX, right: insetX }}
    />
  );
}
```

- [ ] **Step 8: Replace the content view**

Delete `components/dashboard/content.tsx`.

Nothing imports the hero any more, and the ad carousel was only used by the hero:

Delete `components/dashboard/hero-section.tsx`.

Delete `components/dashboard/ad-banner.tsx`.

Create `components/dashboard/content/index.tsx`:

```tsx
import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Bookmark as BookmarkIcon } from "lucide-react";
import { BulkActionBar } from "@/components/dashboard/bulk-actions";
import { ActiveFilterChips } from "@/components/dashboard/shared/active-filter-chips";
import { SelectionOrdersProvider } from "@/components/dashboard/shared/selection-orders";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useElementWidth } from "@/hooks/use-element-width";
import { useHighlightDeepLink } from "@/hooks/use-highlight-deep-link";
import { useSelectionScope } from "@/hooks/use-selection-scope";
import { useTagTree } from "@/hooks/use-tag-tree";
import { useTranslation } from "@/hooks/use-translation";
import { useWorkspaceCollectionReset } from "@/hooks/use-workspace-collection-reset";
import { sortBookmarks } from "@/lib/bookmark-utils";
import {
  buildShelfRows,
  cardGap,
  columnsForWidth,
  contentPaddingX,
  findBookmarkRowIndex,
  groupBookmarksByShelf,
  NARROW_SCROLL_WIDTH,
  UNCATEGORIZED_SHELF_ID,
  type ShelfRange,
  type ShelfRow,
} from "@/lib/shelf-rows";
import { expandTagSelection } from "@/lib/tag-tree";
import type { Collection } from "@/lib/types";
import { cn } from "@/lib/utils";
import { activeStickyIndex, createRangeExtractor } from "@/lib/virtual-range";
import { getActiveWorkspaceCollectionIds, getActiveWorkspaceCollections } from "@/lib/workspace-visibility";
import { useAdsStore } from "@/store/ads-store";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useContentSummaryStore } from "@/store/content-summary-store";
import { useSettingsStore } from "@/store/settings-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { DraggableBookmarkCard } from "./draggable-bookmark-card";
import { bandCollectionKey, DroppableBand } from "./droppable-band";
import { QuickAccess } from "./quick-access";
import {
  CONTENT_PADDING_BOTTOM,
  CONTENT_PADDING_TOP,
  estimateRowHeight,
  rowPaddingBottom,
  shelfBandRect,
  type BandRect,
  type RowMetrics,
} from "./row-metrics";
import { ShelfHeader } from "./shelf-header";
import { ShelfHighlight } from "./shelf-highlight";

const NO_SHELVES: ReadonlySet<string> = new Set<string>();
/** Plan 3 pins the dragged card's row here; nothing is pinned yet. */
const NO_PINNED_ROWS: readonly number[] = [];
/** The highlight reaches this far into the list's side padding. */
const BAND_SIDE_OUTSET = 10;
const STICKY_HEADER_Z_INDEX = 5;

/** A row's key in the virtual list. `variant` separates the views, whose rows have different heights. */
function rowKey(row: ShelfRow | undefined, index: number, variant: string): string | number {
  if (!row) {
    return index;
  }
  if (row.type === "shelf_header") {
    return `header:${row.collectionId}`;
  }
  if (row.type === "bookmarks_row") {
    return `cards:${variant}:${row.collectionId}:${row.rowIndex}`;
  }
  if (row.type === "shelf_more") {
    return `more:${variant}:${row.collectionId}`;
  }
  if (row.type === "shelf_empty") {
    return `empty:${row.collectionId}`;
  }
  return row.type;
}

/** The collection a row belongs to, or undefined for the rows above the shelves. */
function rowShelf(row: ShelfRow): string | undefined {
  if (row.type === "shelf_header" || row.type === "bookmarks_row" || row.type === "shelf_more" || row.type === "shelf_empty") {
    return row.collectionId;
  }
  return undefined;
}

/** The style of a row's wrapper: the list positions it, except the shelf header that sticks to the top. */
function rowStyle(
  start: number,
  sticky: boolean,
  first: boolean,
  paddingX: number,
  paddingBottom: number,
): React.CSSProperties {
  const padding: React.CSSProperties = {
    paddingLeft: paddingX,
    paddingRight: paddingX,
    paddingTop: first ? CONTENT_PADDING_TOP : 0,
    paddingBottom,
  };
  if (sticky) {
    return { ...padding, position: "sticky", top: first ? -CONTENT_PADDING_TOP : 0, zIndex: STICKY_HEADER_Z_INDEX };
  }
  return { ...padding, position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${start}px)` };
}

interface ShowAllButtonProps {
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
      {label}
    </button>
  );
}

export function BookmarksContent() {
  const { t } = useTranslation();

  const selectedCollection = useBookmarksStore((s) => s.selectedCollection);
  const setSelectedCollection = useBookmarksStore((s) => s.setSelectedCollection);
  const viewMode = useBookmarksStore((s) => s.viewMode);
  const selectedTags = useBookmarksStore((s) => s.selectedTags);
  const clearTags = useBookmarksStore((s) => s.clearTags);
  const filterType = useBookmarksStore((s) => s.filterType);
  const setFilterType = useBookmarksStore((s) => s.setFilterType);
  const sortBy = useBookmarksStore((s) => s.sortBy);
  const bookmarks = useBookmarksStore((s) => bookmarksAsArray(s.bookmarks));
  const searchQuery = useBookmarksStore((s) => s.searchQuery);
  const setSearchQuery = useBookmarksStore((s) => s.setSearchQuery);
  const getFilteredBookmarks = useBookmarksStore((s) => s.getFilteredBookmarks);
  const highlightedBookmarkId = useBookmarksStore((s) => s.highlightedBookmarkId);

  const collections = useWorkspaceStore((s) => s.collections);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);

  const display = useSettingsStore((s) => s.display);
  const collapsedCollectionIds = useSettingsStore((s) => s.collapsedCollectionIds);
  const toggleCollectionCollapsed = useSettingsStore((s) => s.toggleCollectionCollapsed);
  const pruneCollapsedCollections = useSettingsStore((s) => s.pruneCollapsedCollections);

  const hasHomepageAds = useAdsStore((s) => s.homepageAds.length > 0);
  const ensureAdsFresh = useAdsStore((s) => s.ensureFresh);
  const setVisibleCount = useContentSummaryStore((s) => s.setVisibleCount);

  /** Shelves showing everything instead of their preview. Lasts until the page is reloaded. */
  const [expandedIds, setExpandedIds] = React.useState<ReadonlySet<string>>(NO_SHELVES);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const scrollWidth = useElementWidth(scrollRef);
  const paddingX = contentPaddingX(scrollWidth);
  const contentWidth = Math.max(0, scrollWidth - 2 * paddingX);
  const columns = columnsForWidth(viewMode, contentWidth);
  const gap = cardGap(viewMode);
  const compact = viewMode === "grid" && !display.showCardMeta;

  const workspaceCollectionIds = React.useMemo(
    () => getActiveWorkspaceCollectionIds(activeWorkspaceId, workspaces, collections),
    [activeWorkspaceId, workspaces, collections],
  );
  const activeCollections = React.useMemo(
    () => getActiveWorkspaceCollections(activeWorkspaceId, workspaces, collections),
    [activeWorkspaceId, workspaces, collections],
  );
  const collectionsById = React.useMemo(
    () => new Map<string, Collection>(activeCollections.map((collection) => [collection.id, collection])),
    [activeCollections],
  );

  const tree = useTagTree();
  const expandedTagIds = React.useMemo(() => expandTagSelection(tree, selectedTags), [tree, selectedTags]);
  const filteredBookmarks = React.useMemo(
    () => getFilteredBookmarks(workspaceCollectionIds, expandedTagIds),
    [bookmarks, selectedCollection, selectedTags, filterType, searchQuery, sortBy, workspaceCollectionIds, expandedTagIds],
  );
  const favorites = React.useMemo(
    () => sortBookmarks(
      bookmarks.filter((bookmark) =>
        bookmark.isFavorite && (bookmark.collectionId === "" || workspaceCollectionIds.has(bookmark.collectionId))),
      sortBy,
    ),
    [bookmarks, workspaceCollectionIds, sortBy],
  );

  useWorkspaceCollectionReset(selectedCollection, workspaceCollectionIds, setSelectedCollection);
  useHighlightDeepLink();

  const showsShelves = selectedCollection === "all";
  const filtering = selectedTags.length > 0 || filterType !== "all" || searchQuery.trim() !== "";
  const showFilterChips = selectedTags.some((tagId) => tree.tagsById.has(tagId));
  const showQuickAccess = showsShelves && !filtering && display.showQuickAccess
    && (favorites.length > 0 || hasHomepageAds);
  const uncategorizedName = t("bookmarksContent_uncategorized");

  const groups = React.useMemo(
    () => (showsShelves ? groupBookmarksByShelf(filteredBookmarks, activeCollections, uncategorizedName) : null),
    [showsShelves, filteredBookmarks, activeCollections, uncategorizedName],
  );
  const collapsedIds = React.useMemo(() => new Set(collapsedCollectionIds), [collapsedCollectionIds]);
  const model = React.useMemo(
    () => buildShelfRows({
      groups,
      bookmarks: filteredBookmarks,
      collectionId: selectedCollection,
      viewMode,
      columns,
      previewRows: display.previewRows,
      collapsedIds,
      expandedIds,
      filtering,
      showFilterChips,
      showQuickAccess,
    }),
    [
      groups,
      filteredBookmarks,
      selectedCollection,
      viewMode,
      columns,
      display.previewRows,
      collapsedIds,
      expandedIds,
      filtering,
      showFilterChips,
      showQuickAccess,
    ],
  );
  const { rows, viewOrder, onScreenOrder } = model;
  useSelectionScope(viewOrder);

  const lastRowIndexes = React.useMemo(() => {
    const indexes = new Set<number>();
    for (const range of model.ranges.values()) {
      indexes.add(range.last);
    }
    return indexes;
  }, [model.ranges]);
  /** Shelf ranges by the collection a drop on them resolves to. */
  const rangesByKey = React.useMemo(() => {
    const byKey = new Map<string, ShelfRange>();
    for (const [collectionId, range] of model.ranges) {
      byKey.set(bandCollectionKey(collectionId), range);
    }
    return byKey;
  }, [model.ranges]);

  const metrics = React.useMemo<RowMetrics>(
    () => ({
      viewMode,
      compact,
      columnWidth: (contentWidth - gap * (columns - 1)) / columns,
    }),
    [viewMode, compact, contentWidth, gap, columns],
  );
  const variantKey = `${viewMode}:${compact ? "compact" : "full"}`;
  const getItemKey = React.useCallback(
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
    estimateSize: (index) => {
      const row = rows[index];
      return row ? estimateRowHeight(row, metrics, lastRowIndexes.has(index), index === 0) : 0;
    },
    getItemKey,
    rangeExtractor,
    paddingEnd: CONTENT_PADDING_BOTTOM,
    overscan: 5,
  });

  React.useEffect(() => {
    ensureAdsFresh();
  }, [ensureAdsFresh]);

  React.useEffect(() => {
    setVisibleCount(filteredBookmarks.length);
  }, [filteredBookmarks.length, setVisibleCount]);
  React.useEffect(() => () => setVisibleCount(null), [setVisibleCount]);

  React.useEffect(() => {
    const known = new Set(collections.map((collection) => collection.id));
    known.add(UNCATEGORIZED_SHELF_ID);
    pruneCollapsedCollections(known);
  }, [collections, pruneCollapsedCollections]);

  // A highlighted bookmark that has no card is in a collapsed shelf or beyond a preview: open that shelf.
  React.useEffect(() => {
    if (!highlightedBookmarkId) {
      return;
    }
    const rowIndex = findBookmarkRowIndex(rows, highlightedBookmarkId);
    if (rowIndex !== -1) {
      virtualizer.scrollToIndex(rowIndex, { align: "center" });
      return;
    }
    const bookmark = filteredBookmarks.find((candidate) => candidate.id === highlightedBookmarkId);
    if (!bookmark || !groups) {
      return;
    }
    const shelfId = groups.some((group) => group.collectionId === bookmark.collectionId)
      ? bookmark.collectionId
      : UNCATEGORIZED_SHELF_ID;
    if (collapsedIds.has(shelfId)) {
      toggleCollectionCollapsed(shelfId);
    }
    setExpandedIds((current) => (current.has(shelfId) ? current : new Set(current).add(shelfId)));
  }, [highlightedBookmarkId, rows, virtualizer, filteredBookmarks, groups, collapsedIds, toggleCollectionCollapsed]);

  const handleShowAll = React.useCallback((collectionId: string) => {
    setExpandedIds((current) => new Set(current).add(collectionId));
  }, []);
  const handleShowLess = React.useCallback((collectionId: string) => {
    setExpandedIds((current) => {
      const next = new Set(current);
      next.delete(collectionId);
      return next;
    });
    // The header sticks while its shelf scrolls under it; bring the shortened shelf back into view.
    const headerIndex = model.ranges.get(collectionId)?.first;
    if (headerIndex === undefined) {
      return;
    }
    const start = virtualizer.measurementsCache[headerIndex]?.start;
    if (start !== undefined && (virtualizer.scrollOffset ?? 0) > start) {
      virtualizer.scrollToIndex(headerIndex, { align: "start" });
    }
  }, [model.ranges, virtualizer]);
  const handleClearFilters = React.useCallback(() => {
    setFilterType("all");
    clearTags();
    setSearchQuery("");
  }, [setFilterType, clearTags, setSearchQuery]);

  const getBandRect = React.useCallback((collectionKey: string): BandRect | null => {
    const range = rangesByKey.get(collectionKey);
    if (!range) {
      return null;
    }
    const first = virtualizer.measurementsCache[range.first];
    const last = virtualizer.measurementsCache[range.last];
    const lastRow = rows[range.last];
    if (!first || !last || !lastRow) {
      return null;
    }
    return shelfBandRect(first.start, last.end, range.first === 0, rowPaddingBottom(lastRow, viewMode, true));
  }, [rangesByKey, virtualizer, rows, viewMode]);

  const renderRow = (row: ShelfRow) => {
    if (row.type === "filter_chips") {
      return <ActiveFilterChips />;
    }
    if (row.type === "quick_access") {
      return <QuickAccess favorites={favorites} width={contentWidth} narrow={scrollWidth < NARROW_SCROLL_WIDTH} />;
    }
    if (row.type === "shelf_header") {
      return (
        <ShelfHeader
          row={row}
          collection={collectionsById.get(row.collectionId)}
          onToggleCollapsed={toggleCollectionCollapsed}
          onShowLess={handleShowLess}
        />
      );
    }
    if (row.type === "bookmarks_row") {
      return (
        <DroppableBand
          collectionId={row.collectionId}
          suffix={`row-${row.rowIndex}`}
          className={viewMode === "list" ? undefined : "grid"}
          style={viewMode === "list" ? undefined : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap }}
        >
          {row.bookmarks.map((bookmark) => (
            <DraggableBookmarkCard
              key={bookmark.id}
              bookmark={bookmark}
              variant={viewMode}
              compact={compact}
              isHighlighted={bookmark.id === highlightedBookmarkId}
            />
          ))}
          {row.moreCount > 0 && (
            <ShowAllButton
              collectionId={row.collectionId}
              label={t("shelf_more", [row.moreCount.toString()])}
              className={cn(
                "flex items-center justify-center rounded-[10px] border border-dashed border-foreground/15 hover:border-foreground/30",
                compact ? "h-12" : "h-20",
              )}
              onShowAll={handleShowAll}
            />
          )}
        </DroppableBand>
      );
    }
    if (row.type === "shelf_more") {
      return (
        <DroppableBand collectionId={row.collectionId} suffix="more">
          <ShowAllButton
            collectionId={row.collectionId}
            label={t("shelf_showRest", [row.moreCount.toString()])}
            className="h-8 rounded-md px-2 hover:bg-foreground/5"
            onShowAll={handleShowAll}
          />
        </DroppableBand>
      );
    }
    if (row.type === "shelf_empty") {
      return (
        <DroppableBand
          collectionId={row.collectionId}
          suffix="dropzone"
          className="flex h-11 items-center justify-center rounded-[10px] border border-dashed border-foreground/15 text-xs text-muted-foreground"
        >
          {t("bookmarksContent_emptyCollectionDropHint")}
        </DroppableBand>
      );
    }
    return (
      <DroppableBand collectionId={selectedCollection} suffix="empty-state">
        <EmptyState
          icon={BookmarkIcon}
          title={t("bookmarksContent_emptyTitle")}
          description={t("bookmarksContent_emptyDesc")}
          action={
            filtering ? (
              <Button variant="outline" size="sm" onClick={handleClearFilters}>
                {t("bookmarksContent_clearFilters")}
              </Button>
            ) : undefined
          }
        />
      </DroppableBand>
    );
  };

  const virtualItems = virtualizer.getVirtualItems();
  // Read after getVirtualItems(), which computes the range.
  const stickyIndex = activeStickyIndex(model.headerIndexes, virtualizer.range?.startIndex ?? 0);

  return (
    <SelectionOrdersProvider viewOrder={viewOrder} onScreenOrder={onScreenOrder}>
      <div ref={scrollRef} data-content-scroll="" className="@container/content relative w-full flex-1 overflow-auto">
        <div style={{ height: virtualizer.getTotalSize(), width: "100%", position: "relative" }}>
          <ShelfHighlight getRect={getBandRect} insetX={Math.max(0, paddingX - BAND_SIDE_OUTSET)} />
          {virtualItems.map((item) => {
            const row = rows[item.index];
            if (!row) {
              return null;
            }
            const sticky = item.index === stickyIndex;
            return (
              <div
                key={item.key}
                ref={virtualizer.measureElement}
                data-index={item.index}
                data-row-type={row.type}
                data-shelf={rowShelf(row)}
                className={sticky ? "bg-canvas" : undefined}
                style={rowStyle(
                  item.start,
                  sticky,
                  item.index === 0,
                  paddingX,
                  rowPaddingBottom(row, viewMode, lastRowIndexes.has(item.index)),
                )}
              >
                {renderRow(row)}
              </div>
            );
          })}
        </div>
        <BulkActionBar />
      </div>
    </SelectionOrdersProvider>
  );
}
```

- [ ] **Step 9: Run the tests and the type check**

Run: `bun test test/shelves-view.test.tsx test/library-selection.test.tsx test/library-visible-filters.test.tsx`
Expected: PASS — 0 fail.

Run: `bun test test/shelf-header.test.tsx test/quick-access.test.tsx test/bookmark-selection.test.tsx test/context-menu-save-ack.test.tsx`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 10: Commit**

```bash
git add -A hooks/use-element-width.ts store/content-summary-store.ts components/dashboard/content components/dashboard/content.tsx components/dashboard/hero-section.tsx components/dashboard/ad-banner.tsx test/helpers/virtualizer.ts test/library-selection.test.tsx test/library-visible-filters.test.tsx test/shelves-view.test.tsx
git commit -m "feat(content): show the library as shelves with previews"
```

### Task 15: The top bar

The top bar is shared by every route: sidebar trigger, title and count on the left; the only `SearchBox` of the page in the middle; clock, Add, theme, language, GitHub and the rail switch on the right. It is built and tested here and mounted in Task 19.

`SearchBox` loses its `size` prop: the large variant existed for the hero, which Task 14 removed. It gains a hint for the search shortcut.

**Files:**
- Modify: `lib/browser/commands.ts`, `test/browser-commands.test.ts`
- Create: `lib/route-titles.ts`, `test/route-titles.test.ts`
- Modify: `components/dashboard/search-box.tsx` (whole file)
- Create: `components/dashboard/top-bar.tsx`
- Test: `test/top-bar.test.tsx`

**Interfaces:**
- Consumes: `useContentSummaryStore` (Task 14); `useSettingsStore` `tabsRailOpen` / `setTabsRailOpen` (Task 4); `openBookmarkDialog`; `resolveAcceptLanguage`; `ThemeToggle`, `LanguageSelector`, `SidebarTrigger`; copy `topBar_toggleTabsRail`, `topBar_github`, `topBar_titleGroup` (Task 2) and the existing `sidebar_nav*`, `bookmarksContent_allBookmarks`, `bookmarksContent_bookmarkCount_one/_other`, `header_addBookmark`.
- Produces:
  - `lib/browser/commands.ts`: `findSearchShortcut(commands: readonly chrome.commands.Command[]): string` (the `open-search` binding, `""` when unbound).
  - `lib/route-titles.ts`: `routeTitleKey(pathname: string): string | null` (null on the library, whose title is the selected collection); `isBookmarkListRoute(pathname: string): boolean` (`/` and `/favorites`).
  - `components/dashboard/search-box.tsx`: `SearchBox({ collectionId?: string; className?: string; shortcut?: string; shortcutClassName?: string })`. No `size` prop. The hint is a `<kbd data-search-shortcut>`.
  - `components/dashboard/top-bar.tsx`: `DashboardTopBar()`. Needs a router and a `SidebarProvider` above it. The header is the `topbar` container (`@container/topbar`); the count carries `data-topbar-count`, the clock `data-topbar-clock`.

- [ ] **Step 1: Write the failing tests of the helpers**

In `test/browser-commands.test.ts`, replace:

```ts
const { findSaveShortcut } = await importFresh<typeof import("@/lib/browser/commands")>("lib/browser/commands.ts");
```

with:

```ts
const { findSaveShortcut, findSearchShortcut } = await importFresh<typeof import("@/lib/browser/commands")>("lib/browser/commands.ts");
```

In `test/browser-commands.test.ts`, replace:

```ts
  test("returns an empty string when the command is missing", () => {
    expect(findSaveShortcut([])).toBe("");
  });
});
```

with:

```ts
  test("returns an empty string when the command is missing", () => {
    expect(findSaveShortcut([])).toBe("");
  });
});

describe("findSearchShortcut", () => {
  test("returns the keys bound to the global search", () => {
    expect(findSearchShortcut([
      { name: "_execute_action", shortcut: "Ctrl+Shift+S" },
      { name: "open-search", shortcut: "Ctrl+Shift+K" },
    ])).toBe("Ctrl+Shift+K");
  });
  test("returns an empty string when the binding was removed or the command is missing", () => {
    expect(findSearchShortcut([{ name: "open-search", shortcut: "" }])).toBe("");
    expect(findSearchShortcut([])).toBe("");
  });
});
```

Create `test/route-titles.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { isBookmarkListRoute, routeTitleKey } from "@/lib/route-titles";

describe("routeTitleKey", () => {
  test("names every route but the library", () => {
    expect(routeTitleKey("/favorites")).toBe("sidebar_navFavorites");
    expect(routeTitleKey("/archive")).toBe("sidebar_navArchive");
    expect(routeTitleKey("/trash")).toBe("sidebar_navTrash");
    expect(routeTitleKey("/tabs")).toBe("sidebar_navOpenTabs");
    expect(routeTitleKey("/groups/abc")).toBe("topBar_titleGroup");
  });

  test("leaves the library's title to the selected collection", () => {
    expect(routeTitleKey("/")).toBeNull();
  });
});

describe("isBookmarkListRoute", () => {
  test("is true for the library and Favorites only", () => {
    expect(isBookmarkListRoute("/")).toBe(true);
    expect(isBookmarkListRoute("/favorites")).toBe(true);
    expect(isBookmarkListRoute("/archive")).toBe(false);
    expect(isBookmarkListRoute("/trash")).toBe(false);
    expect(isBookmarkListRoute("/tabs")).toBe(false);
    expect(isBookmarkListRoute("/groups/abc")).toBe(false);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `bun test test/browser-commands.test.ts test/route-titles.test.ts`
Expected: FAIL — `findSearchShortcut` is not a function and `@/lib/route-titles` does not exist.

- [ ] **Step 3: Write the helpers**

In `lib/browser/commands.ts`, replace:

```ts
export function findSaveShortcut(commands: readonly chrome.commands.Command[]): string {
  return commands.find((command) => command.name === "_execute_action")?.shortcut ?? "";
}
```

with:

```ts
export function findSaveShortcut(commands: readonly chrome.commands.Command[]): string {
  return commands.find((command) => command.name === "_execute_action")?.shortcut ?? "";
}

/** The keys bound to the global search, or "" when none are set. */
export function findSearchShortcut(commands: readonly chrome.commands.Command[]): string {
  return commands.find((command) => command.name === "open-search")?.shortcut ?? "";
}
```

Create `lib/route-titles.ts`:

```ts
/**
 * The message key of a route's title. The library ("/") has none: its title is
 * the selected collection's name.
 */
export function routeTitleKey(pathname: string): string | null {
  if (pathname === "/favorites") {
    return "sidebar_navFavorites";
  }
  if (pathname === "/archive") {
    return "sidebar_navArchive";
  }
  if (pathname === "/trash") {
    return "sidebar_navTrash";
  }
  if (pathname === "/tabs") {
    return "sidebar_navOpenTabs";
  }
  if (pathname.startsWith("/groups/")) {
    return "topBar_titleGroup";
  }
  return null;
}

/** The routes that list bookmarks with the shared cards: they have the toolbar and report a count. */
export function isBookmarkListRoute(pathname: string): boolean {
  return pathname === "/" || pathname === "/favorites";
}
```

Run: `bun test test/browser-commands.test.ts test/route-titles.test.ts`
Expected: PASS — 8 pass.

- [ ] **Step 4: Write the failing test of the top bar**

Create `test/top-bar.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { act, createElement, Profiler } from "react";
import { MemoryRouter } from "react-router-dom";
import { OPEN_BOOKMARK_DIALOG_EVENT, readOpenBookmarkDialogRequest, type OpenBookmarkDialogRequest } from "@/lib/bookmark-dialog-events";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let DashboardTopBar: typeof import("@/components/dashboard/top-bar").DashboardTopBar;
let useContentSummaryStore: typeof import("@/store/content-summary-store").useContentSummaryStore;
let view: RenderResult | null = null;
let commands: chrome.commands.Command[] = [];
let commits = 0;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  Reflect.set(globalThis, "chrome", {
    commands: { getAll: (callback: (found: chrome.commands.Command[]) => void) => callback(commands) },
  });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ useContentSummaryStore } = await import("@/store/content-summary-store"));
  ({ DashboardTopBar } = await importFresh<typeof import("@/components/dashboard/top-bar")>("components/dashboard/top-bar.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  commands = [{ name: "open-search", shortcut: "Ctrl+Shift+K" }];
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { name: "Reading", isDefault: true })],
  });
  app.useBookmarksStore.setState({ selectedCollection: "all" });
  act(() => {
    app.useSettingsStore.getState().reset();
    useContentSummaryStore.getState().setVisibleCount(null);
  });
});

function renderBar(path: string): void {
  view?.unmount();
  commits = 0;
  view = render(app, createElement(
    MemoryRouter,
    { initialEntries: [path] },
    createElement(
      SidebarProvider,
      null,
      createElement(Profiler, { id: "top-bar", onRender: () => { commits += 1; } }, createElement(DashboardTopBar)),
    ),
  ));
}
const title = () => getBySelector("header h1").textContent;
const searchInput = () => getBySelector<HTMLInputElement>('header input[name="q"]');

test("the library's title is the selected collection, or All bookmarks", () => {
  renderBar("/");
  expect(title()).toBe("bookmarksContent_allBookmarks");

  act(() => app.useBookmarksStore.setState({ selectedCollection: "reading" }));
  expect(title()).toBe("Reading");
});

test("every other route shows its own title", () => {
  const titles: Array<[string, string]> = [
    ["/favorites", "sidebar_navFavorites"],
    ["/archive", "sidebar_navArchive"],
    ["/trash", "sidebar_navTrash"],
    ["/tabs", "sidebar_navOpenTabs"],
    ["/groups/g1", "topBar_titleGroup"],
  ];
  for (const [path, expected] of titles) {
    renderBar(path);
    expect(title()).toBe(expected);
  }
});

test("shows the count a bookmark list reports, with a spoken label", () => {
  renderBar("/");
  expect(document.querySelector("[data-topbar-count]")).toBeNull();

  act(() => useContentSummaryStore.getState().setVisibleCount(1));
  expect(getBySelector("[data-topbar-count]").textContent).toBe("1");
  expect(getBySelector("[data-topbar-count]").getAttribute("aria-label")).toBe("bookmarksContent_bookmarkCount_one[1]");

  act(() => useContentSummaryStore.getState().setVisibleCount(12));
  expect(getBySelector("[data-topbar-count]").getAttribute("aria-label")).toBe("bookmarksContent_bookmarkCount_other[12]");
});

test("routes that are not a bookmark list show no count", () => {
  act(() => useContentSummaryStore.getState().setVisibleCount(5));
  renderBar("/archive");
  expect(document.querySelector("[data-topbar-count]")).toBeNull();
});

test("Add opens the bookmark form in add mode", () => {
  const requests: OpenBookmarkDialogRequest[] = [];
  const handleOpenRequest = (event: Event) => {
    requests.push(readOpenBookmarkDialogRequest(event));
  };
  renderBar("/");
  window.addEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpenRequest);
  try {
    click(getByText("header_addBookmark"));
    expect(requests).toEqual([{}]);
  } finally {
    window.removeEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpenRequest);
  }
});

test("does not re-render when bookmark data changes", () => {
  renderBar("/");
  const commitsAfterMount = commits;
  act(() => {
    app.useBookmarksStore.setState({ bookmarks: new Map() });
  });
  expect(commits).toBe(commitsAfterMount);
});

test("the search box is scoped to the selected collection on the library only", () => {
  renderBar("/");
  expect(searchInput().getAttribute("placeholder")).toBe("search_placeholderGlobal");

  act(() => app.useBookmarksStore.setState({ selectedCollection: "reading" }));
  expect(searchInput().getAttribute("placeholder")).toBe("search_placeholderCollection");

  renderBar("/favorites");
  expect(searchInput().getAttribute("placeholder")).toBe("search_placeholderGlobal");
});

test("the search box shows the bound shortcut and takes the focus when the shortcut fires", () => {
  renderBar("/archive");
  const hint = getBySelector("[data-search-shortcut]");
  expect(hint.textContent).toBe("Ctrl+Shift+K");
  expect(hint.className).toContain("@min-[760px]/topbar:inline-flex");

  act(() => {
    window.dispatchEvent(new Event("tabslate-focus-search"));
  });
  expect(document.activeElement).toBe(searchInput());
});

test("an unbound search shortcut shows no hint", () => {
  commands = [{ name: "open-search", shortcut: "" }];
  renderBar("/");
  expect(document.querySelector("[data-search-shortcut]")).toBeNull();
});

test("the rail switch flips the stored preference", () => {
  renderBar("/");
  const toggle = getBySelector('[aria-label="topBar_toggleTabsRail"]');
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  expect(toggle.className).toContain("lg:inline-flex");

  click(toggle);

  expect(app.useSettingsStore.getState().tabsRailOpen).toBe(false);
  expect(getBySelector('[aria-label="topBar_toggleTabsRail"]').getAttribute("aria-pressed")).toBe("false");
});

test("the clock shows hours and minutes and carries the full date", () => {
  renderBar("/");
  const clock = getBySelector("[data-topbar-clock]");
  expect(clock.textContent).toMatch(/^\d{2}:\d{2}$/);
  expect(clock.getAttribute("title")).toContain(new Date().getFullYear().toString());
  expect(clock.getAttribute("aria-label")).toContain(clock.textContent ?? "");
  expect(clock.className).toContain("@min-[760px]/topbar:block");
  expect(getBySelector("header").className).toContain("@container/topbar");
});

test("links to the project on GitHub", () => {
  renderBar("/");
  const link = getBySelector<HTMLAnchorElement>('[aria-label="topBar_github"]');
  expect(link.getAttribute("href")).toBe("https://github.com/TabSlate-dev/TabSlate");
  expect(link.getAttribute("target")).toBe("_blank");
});
```

- [ ] **Step 5: Run the test to verify it fails**

Run: `bun test test/top-bar.test.tsx`
Expected: FAIL — `components/dashboard/top-bar.tsx` does not exist.

- [ ] **Step 6: Simplify the search box and add the shortcut hint**

Behaviour is unchanged: the same results in the same order, the same keyboard handling, the same web-search fallback. Only the large variant's classes are gone, the field is 36px high, and the end of the field shows the shortcut instead of the submit button when a shortcut is passed.

Replace the contents of `components/dashboard/search-box.tsx` with:

```tsx
import * as React from "react";
import { Search, Archive, BookmarkIcon, Globe } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTabsStore } from "@/store/tabs-store";
import { useAuthStore } from "@/store/auth-store";
import { searchBookmarks } from "@/lib/api";
import type { SearchBookmark } from "@/lib/api";
import { analytics } from "@/lib/analytics";
import { runWebSearch } from "@/lib/browser/search";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { useWorkspaceStore } from "@/store/workspace-store";
import { getCollectionsUnderActiveWorkspace } from "@/lib/workspace-visibility";

interface SearchBoxProps {
  /** When provided, bookmark results are filtered to this collection. */
  collectionId?: string;
  className?: string;
  /** The keys bound to the global search; shown at the end of the field in place of the submit button. */
  shortcut?: string;
  /** Extra classes for the shortcut hint, e.g. to hide it in a narrow bar. */
  shortcutClassName?: string;
}

const RESULT_ROW_CLASSES =
  "w-full flex text-left transition-all duration-200 border border-transparent cursor-pointer rounded-xl gap-2.5 px-2.5";
const ACTIVE_ROW_CLASSES = "bg-primary/5 border-primary/10 dark:bg-primary/10 font-medium";
const IDLE_ROW_CLASSES = "hover:bg-muted/40 hover:border-muted/30";
const RESULT_ICON_CLASSES =
  "size-5 rounded-md bg-background/85 shadow-xs border border-muted/40 flex items-center justify-center shrink-0";
const SECTION_TITLE_CLASSES =
  "px-3 py-2 text-[10px] font-bold text-muted-foreground/75 uppercase tracking-widest flex items-center gap-1.5 border-b border-muted/20 bg-muted/5 rounded-t-xl";

export function SearchBox({ collectionId, className, shortcut = "", shortcutClassName }: SearchBoxProps) {
  const { t } = useTranslation();
  const [query, setQuery] = React.useState("");
  const [bookmarkResults, setBookmarkResults] = React.useState<SearchBookmark[]>([]);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  // All windows, not just the current one — a tab open elsewhere should still
  // surface here and be switchable.
  const openTabs = useTabsStore(s => s.allTabs);
  const accessToken = useAuthStore(s => s.accessToken);
  const serverUrl = useAuthStore(s => s.serverUrl);
  const workspaces = useWorkspaceStore(s => s.workspaces);
  const collections = useWorkspaceStore(s => s.collections);
  const activeWorkspaceId = useWorkspaceStore(s => s.activeWorkspaceId);

  // Scope search hits to the active workspace only. Archived collections stay
  // in scope because the server deliberately returns archived bookmarks (and
  // the dropdown badges them); it already excludes trashed/deleted parents.
  const activeCollectionIds = React.useMemo(
    () => new Set(getCollectionsUnderActiveWorkspace(
      activeWorkspaceId,
      workspaces,
      collections,
    ).map((collection) => collection.id)),
    [activeWorkspaceId, workspaces, collections],
  );

  React.useEffect(() => {
    const handler = () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("tabslate-focus-search", handler);
    return () => window.removeEventListener("tabslate-focus-search", handler);
  }, []);

  const filteredTabs = React.useMemo(() => {
    if (query.length < 2) { return []; }
    const lower = query.toLowerCase();
    return openTabs.filter(
      t => t.title.toLowerCase().includes(lower) || t.url.toLowerCase().includes(lower),
    );
  }, [openTabs, query]);

  const showDropdown = query.length >= 2;
  const totalItems = bookmarkResults.length + filteredTabs.length + 1;

  React.useEffect(() => {
    if (query.length < 2 || !accessToken) {
      setBookmarkResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await searchBookmarks(serverUrl, accessToken, query);
        const visibleResults = res.bookmarks.filter(
          (bookmark) => bookmark.collectionId === "" || activeCollectionIds.has(bookmark.collectionId),
        );
        const results = collectionId !== undefined
          ? visibleResults.filter(bm => bm.collectionId === collectionId)
          : visibleResults;
        setBookmarkResults(results);
      } catch {
        setBookmarkResults([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, accessToken, serverUrl, collectionId, activeCollectionIds]);

  React.useEffect(() => { setActiveIndex(0); }, [bookmarkResults.length, filteredTabs.length]);

  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const searchWeb = React.useCallback(() => {
    if (!query.trim()) { return; }
    analytics.track("search_used", { type: "web" });
    void runWebSearch({ text: query.trim(), disposition: "CURRENT_TAB" });
    setQuery("");
  }, [query]);

  const handleSelect = React.useCallback((index: number) => {
    if (index < filteredTabs.length) {
      analytics.track("search_used", { type: "tabs" });
      const tab = filteredTabs[index];
      chrome.tabs.update(tab.id, { active: true });
      chrome.windows.update(tab.windowId, { focused: true });
    } else if (index < filteredTabs.length + bookmarkResults.length) {
      analytics.track("search_used", { type: "bookmarks" });
      const url = bookmarkResults[index - filteredTabs.length].url;
      const existingTab = openTabs.find(t => t.url === url);
      if (existingTab) {
        chrome.tabs.update(existingTab.id, { active: true });
        chrome.windows.update(existingTab.windowId, { focused: true });
      } else {
        window.location.href = url;
      }
    } else {
      searchWeb();
      return;
    }
    setQuery("");
  }, [bookmarkResults, filteredTabs, openTabs, searchWeb]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) { return; }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, totalItems - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      if (e.nativeEvent.isComposing) { return; }
      e.preventDefault();
      handleSelect(activeIndex);
    } else if (e.key === "Escape") {
      setQuery("");
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    searchWeb();
  };

  const isActive = (idx: number) => idx === activeIndex;
  const webIndex = filteredTabs.length + bookmarkResults.length;

  const placeholder = collectionId !== undefined
    ? t("search_placeholderCollection")
    : t("search_placeholderGlobal");

  return (
    <div ref={wrapperRef} className={cn("relative", className)}>
      <form onSubmit={handleSearch} className="relative flex items-center w-full group">
        <div className="absolute left-1 z-10 flex size-8 items-center justify-center rounded-full pointer-events-none">
          <Search className="size-4 text-muted-foreground" />
        </div>

        <Input
          ref={inputRef}
          type="text"
          name="q"
          autoComplete="off"
          placeholder={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          className={cn(
            "h-9 w-full rounded-full bg-card border-muted/60 pl-10 text-sm shadow-none focus-visible:ring-1 focus-visible:ring-primary/50 transition-all",
            shortcut ? "pr-28" : "pr-10",
          )}
        />

        {shortcut ? (
          <kbd
            data-search-shortcut=""
            className={cn(
              "pointer-events-none absolute right-2.5 z-10 items-center rounded border bg-muted px-1.5 font-sans text-[10px] font-medium leading-5 text-muted-foreground",
              shortcutClassName ?? "inline-flex",
            )}
          >
            {shortcut}
          </kbd>
        ) : (
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            className="absolute right-1 z-10 size-7 rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-0"
          >
            <Search className="size-4" />
          </Button>
        )}
      </form>

      {showDropdown && (
        <div
          className="absolute top-full left-0 right-0 mt-2 z-50 rounded-2xl border border-muted-foreground/30 dark:border-zinc-700/80 bg-background/95 dark:bg-zinc-950/95 backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.25),0_0_30px_rgba(0,0,0,0.05)] dark:shadow-[0_30px_70px_rgba(0,0,0,0.95),0_0_35px_rgba(99,102,241,0.18),0_0_55px_rgba(168,85,247,0.12)] p-1.5 ring-1 ring-black/10 dark:ring-white/15 overflow-hidden flex flex-col"
          onWheel={(e) => e.stopPropagation()}
        >
          <div className="overflow-y-auto w-full flex flex-col gap-1 pr-1.5 transition-all max-h-80">
            {filteredTabs.length > 0 && (
              <section className="flex flex-col gap-1">
                <div className={SECTION_TITLE_CLASSES}>
                  <Globe className="size-3 text-primary/80" />
                  {t("search_openTabs")} ({filteredTabs.length})
                </div>
                <div className="py-1 flex flex-col gap-1 px-1">
                  {filteredTabs.map((tab, i) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={cn(RESULT_ROW_CLASSES, "items-center py-1.5", isActive(i) ? ACTIVE_ROW_CLASSES : IDLE_ROW_CLASSES)}
                      onMouseEnter={() => setActiveIndex(i)}
                      onClick={() => handleSelect(i)}
                    >
                      <div className={RESULT_ICON_CLASSES}>
                        <FaviconImage src={tab.favIconUrl} className="size-3" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate text-foreground text-xs">{tab.title}</div>
                        <div className="text-muted-foreground/60 truncate mt-0.5 text-[10px]">{tab.url}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {bookmarkResults.length > 0 && (
              <section className="flex flex-col gap-1">
                <div className={SECTION_TITLE_CLASSES}>
                  <BookmarkIcon className="size-3 text-primary/80" />
                  {t("search_bookmarks")} ({bookmarkResults.length})
                </div>
                <div className="py-1 flex flex-col gap-1 px-1">
                  {bookmarkResults.map((bm, i) => {
                    const flatIdx = filteredTabs.length + i;
                    return (
                      <button
                        key={bm.id}
                        type="button"
                        className={cn(RESULT_ROW_CLASSES, "items-start py-1.5", isActive(flatIdx) ? ACTIVE_ROW_CLASSES : IDLE_ROW_CLASSES)}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => handleSelect(flatIdx)}
                      >
                        <div className={cn(RESULT_ICON_CLASSES, "mt-0.5")}>
                          <FaviconImage
                            src={(() => { try { return `https://www.google.com/s2/favicons?domain=${new URL(bm.url).hostname}&sz=16`; } catch { return ""; } })()}
                            className="size-3"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium truncate text-foreground text-xs">{bm.title}</span>
                            {bm.isArchived && (
                              <span className="shrink-0 flex items-center gap-0.5 px-1 py-px rounded border border-muted/50 bg-muted/30 text-muted-foreground font-semibold text-[8px]">
                                <Archive className="size-2" />
                                {t("search_archived")}
                              </span>
                            )}
                          </div>
                          <div className="text-muted-foreground/60 truncate mt-0.5 text-[10px]">{bm.url}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <div className="border-t border-muted/20 px-1.5 py-1.5 mt-1 bg-muted/5">
              <button
                type="button"
                className={cn(RESULT_ROW_CLASSES, "items-center py-2", isActive(webIndex) ? ACTIVE_ROW_CLASSES : IDLE_ROW_CLASSES)}
                onMouseEnter={() => setActiveIndex(webIndex)}
                onClick={() => handleSelect(webIndex)}
              >
                <div className={RESULT_ICON_CLASSES}>
                  <Search className="size-3 text-muted-foreground" />
                </div>
                <span className="text-foreground text-xs">
                  {t("search_searchWeb", query)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 7: Write the top bar**

Create `components/dashboard/top-bar.tsx`:

```tsx
import * as React from "react";
import { GitBranch, PanelRight, Plus } from "lucide-react";
import { useLocation } from "react-router-dom";
import { SearchBox } from "@/components/dashboard/search-box";
import { LanguageSelector } from "@/components/language-selector";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useTranslation } from "@/hooks/use-translation";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { findSearchShortcut } from "@/lib/browser/commands";
import { isBookmarkListRoute, routeTitleKey } from "@/lib/route-titles";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useContentSummaryStore } from "@/store/content-summary-store";
import { resolveAcceptLanguage } from "@/store/i18n-store";
import { useSettingsStore } from "@/store/settings-store";
import { useTabsStore } from "@/store/tabs-store";
import { useWorkspaceStore } from "@/store/workspace-store";

const MINUTE_MS = 60_000;
const GITHUB_URL = "https://github.com/TabSlate-dev/TabSlate";

/** The current time, refreshed at the start of every minute. */
function useMinuteClock(): Date {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      timer = setTimeout(() => {
        setNow(new Date());
        scheduleNext();
      }, MINUTE_MS - (Date.now() % MINUTE_MS));
    };
    scheduleNext();
    return () => {
      if (timer !== null) {
        clearTimeout(timer);
      }
    };
  }, []);
  return now;
}

/** Hours and minutes; the full date is in the tooltip and the accessible name. Hidden in a narrow bar. */
function TopBarClock() {
  const { language } = useTranslation();
  const now = useMinuteClock();
  const locale = resolveAcceptLanguage(language);
  const time = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now),
    [locale, now],
  );
  const fullDate = React.useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(now), [locale, now]);
  return (
    <time
      data-topbar-clock=""
      dateTime={now.toISOString()}
      title={fullDate}
      aria-label={`${fullDate} ${time}`}
      className="hidden px-1 text-[12.5px] tabular-nums text-muted-foreground @min-[760px]/topbar:block"
    >
      {time}
    </time>
  );
}

/** The bar above every route: where you are, the search box, and the page-wide controls. */
export function DashboardTopBar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const selectedCollection = useBookmarksStore((s) => s.selectedCollection);
  const collectionName = useWorkspaceStore((s) =>
    selectedCollection === "all"
      ? null
      : (s.collections.find((collection) => collection.id === selectedCollection)?.name ?? null));
  const visibleCount = useContentSummaryStore((s) => s.visibleCount);
  const tabsRailOpen = useSettingsStore((s) => s.tabsRailOpen);
  const setTabsRailOpen = useSettingsStore((s) => s.setTabsRailOpen);
  const loadTabs = useTabsStore((s) => s.loadTabs);
  const [shortcut, setShortcut] = React.useState("");

  // The search box lists open tabs, and no other part of most routes loads them.
  React.useEffect(() => {
    if (useTabsStore.getState().openTabs.length === 0) {
      void loadTabs(true);
    }
  }, [loadTabs]);

  React.useEffect(() => {
    chrome.commands.getAll((commands) => setShortcut(findSearchShortcut(commands)));
  }, []);

  const handleAdd = React.useCallback(() => openBookmarkDialog(), []);
  const handleToggleRail = React.useCallback(
    () => setTabsRailOpen(!tabsRailOpen),
    [setTabsRailOpen, tabsRailOpen],
  );

  const isLibrary = pathname === "/";
  const titleKey = routeTitleKey(pathname);
  const title = titleKey ? t(titleKey) : (collectionName ?? t("bookmarksContent_allBookmarks"));
  const count = isBookmarkListRoute(pathname) ? visibleCount : null;

  return (
    <header className="@container/topbar flex h-14 shrink-0 items-center gap-3 border-b px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <SidebarTrigger />
        <h1 className="min-w-0 truncate text-[15px] font-semibold">{title}</h1>
        {count !== null && (
          <span
            data-topbar-count=""
            aria-label={t(
              count === 1 ? "bookmarksContent_bookmarkCount_one" : "bookmarksContent_bookmarkCount_other",
              [count.toString()],
            )}
            className="shrink-0 text-[13px] tabular-nums text-muted-foreground"
          >
            {count}
          </span>
        )}
      </div>

      <SearchBox
        collectionId={isLibrary && selectedCollection !== "all" ? selectedCollection : undefined}
        shortcut={shortcut}
        shortcutClassName="hidden @min-[760px]/topbar:inline-flex"
        className="min-w-0 flex-[0_1_440px]"
      />

      <div className="flex flex-1 items-center justify-end gap-1">
        <TopBarClock />
        <Button type="button" size="sm" aria-label={t("header_addBookmark")} onClick={handleAdd}>
          <Plus className="size-4" />
          <span className="hidden @min-[760px]/topbar:inline">{t("header_addBookmark")}</span>
        </Button>
        <ThemeToggle />
        <LanguageSelector />
        <Button variant="ghost" size="icon-sm" asChild>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" aria-label={t("topBar_github")}>
            <GitBranch className="size-4" />
          </a>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="hidden lg:inline-flex"
          aria-label={t("topBar_toggleTabsRail")}
          aria-pressed={tabsRailOpen}
          onClick={handleToggleRail}
        >
          <PanelRight className="size-4" />
        </Button>
      </div>
    </header>
  );
}
```

- [ ] **Step 8: Run the tests and the type check**

Run: `bun test test/top-bar.test.tsx test/browser-commands.test.ts test/route-titles.test.ts`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 9: Commit**

```bash
git add lib/browser/commands.ts lib/route-titles.ts components/dashboard/search-box.tsx components/dashboard/top-bar.tsx test/browser-commands.test.ts test/route-titles.test.ts test/top-bar.test.tsx
git commit -m "feat(dashboard): add the top bar with the page's only search box"
```

### Task 16: The toolbar and the display options

A 40px bar under the top bar, on `/` and `/favorites` only. Left: the type filter as four pressed buttons (library only). Right: the sort menu, the three-way layout switch, and the display options popover, which lists only the options that apply to the current page.

**Files:**
- Create: `components/dashboard/display-options.tsx`
- Create: `components/dashboard/bookmarks-toolbar.tsx`
- Test: `test/bookmarks-toolbar.test.tsx`

**Interfaces:**
- Consumes: `isBookmarkListRoute` (Task 15); `useSettingsStore` `display` / `setDisplayPrefs`, `PreviewRows` (Task 4); `BookmarkViewMode` with `list` (Task 3); copy `toolbar_*`, `displayOptions_*` (Task 2) and the existing `header_sort*`, `header_sortBy`, `header_filter`, `header_viewModes`.
- Produces:
  - `display-options.tsx`: `DisplayOptions({ isLibrary: boolean })`. Renders nothing when no option applies. The trigger's accessible name is `displayOptions_label`.
  - `bookmarks-toolbar.tsx`: `BookmarksToolbar()`. Needs a router above it; renders nothing off the two list routes. Its root carries `data-bookmarks-toolbar`. The filter buttons are a `role="group"` named `header_filter`, the layout buttons a `role="group"` named `header_viewModes` with the accessible names `toolbar_viewCards`, `toolbar_viewList`, `toolbar_viewGallery`.

- [ ] **Step 1: Write the failing test**

Create `test/bookmarks-toolbar.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, Profiler } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  openDropdown,
  queryByText,
  render,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let BookmarksToolbar: typeof import("@/components/dashboard/bookmarks-toolbar").BookmarksToolbar;
let view: RenderResult | null = null;
let commits = 0;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ BookmarksToolbar } = await importFresh<typeof import("@/components/dashboard/bookmarks-toolbar")>(
    "components/dashboard/bookmarks-toolbar.tsx",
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
  app.useBookmarksStore.setState({ selectedCollection: "all", filterType: "all", sortBy: "date-newest", viewMode: "grid" });
  act(() => app.useSettingsStore.getState().reset());
});

function renderToolbar(path: string): void {
  view?.unmount();
  commits = 0;
  view = render(app, createElement(
    MemoryRouter,
    { initialEntries: [path] },
    createElement(Profiler, { id: "toolbar", onRender: () => { commits += 1; } }, createElement(BookmarksToolbar)),
  ));
}
const group = (name: string) => getBySelector(`[role="group"][aria-label="${name}"]`);
const pressedIn = (name: string) =>
  Array.from(group(name).querySelectorAll('[aria-pressed="true"]')).map((button) => button.getAttribute("aria-label") ?? button.textContent);
/** The popover positions itself in a microtask, so opening it has to be awaited inside act. */
async function openDisplayOptions(): Promise<void> {
  await act(async () => {
    click(getBySelector('[aria-label="displayOptions_label"]'));
  });
}
const switchOf = (label: string) => {
  const control = getByText(label).closest("label")?.querySelector('[role="switch"]');
  if (!control) {
    throw new Error(`No switch labelled ${label}`);
  }
  return control;
};

describe("where the toolbar shows", () => {
  test("only the library and Favorites have it", () => {
    renderToolbar("/");
    expect(document.querySelector("[data-bookmarks-toolbar]")).not.toBeNull();
    renderToolbar("/favorites");
    expect(document.querySelector("[data-bookmarks-toolbar]")).not.toBeNull();
    for (const path of ["/archive", "/trash", "/tabs", "/groups/g1"]) {
      renderToolbar(path);
      expect(document.querySelector("[data-bookmarks-toolbar]")).toBeNull();
    }
  });
});

describe("type filter", () => {
  test("the library offers the four types as pressed buttons", () => {
    renderToolbar("/");
    const labels = Array.from(group("header_filter").querySelectorAll("button")).map((button) => button.textContent);
    expect(labels).toEqual(["toolbar_filterAll", "toolbar_filterFavorites", "toolbar_filterWithTags", "toolbar_filterWithoutTags"]);
    expect(pressedIn("header_filter")).toEqual(["toolbar_filterAll"]);

    click(getByText("toolbar_filterWithTags"));

    expect(app.useBookmarksStore.getState().filterType).toBe("with-tags");
    expect(pressedIn("header_filter")).toEqual(["toolbar_filterWithTags"]);
  });

  test("Favorites has no type filter", () => {
    renderToolbar("/favorites");
    expect(document.querySelector('[role="group"][aria-label="header_filter"]')).toBeNull();
  });
});

describe("sorting and layout", () => {
  test("labels the sort button with the current order's short name", () => {
    app.useBookmarksStore.setState({ sortBy: "updated-newest" });
    renderToolbar("/");
    expect(document.body.textContent).toContain("header_sortShortUpdatedNewest");

    act(() => app.useBookmarksStore.getState().setSortBy("site-az"));
    expect(document.body.textContent).toContain("header_sortShortSite");
  });

  test("the sort menu offers the seven orders and applies the chosen one", async () => {
    renderToolbar("/favorites");
    await act(async () => {
      openDropdown(getByText("header_sortShortAddedNewest"));
    });
    expect(document.querySelectorAll('[data-slot="dropdown-menu-item"]')).toHaveLength(7);

    click(getByText("header_sortAlphaAZ"));
    expect(app.useBookmarksStore.getState().sortBy).toBe("alpha-az");
  });

  test("the layout switch has three views and presses the current one", () => {
    app.useBookmarksStore.setState({ viewMode: "gallery" });
    renderToolbar("/");
    const names = Array.from(group("header_viewModes").querySelectorAll("button")).map((button) => button.getAttribute("aria-label"));
    expect(names).toEqual(["toolbar_viewCards", "toolbar_viewList", "toolbar_viewGallery"]);
    expect(pressedIn("header_viewModes")).toEqual(["toolbar_viewGallery"]);

    click(getBySelector('[aria-label="toolbar_viewList"]'));

    expect(app.useBookmarksStore.getState().viewMode).toBe("list");
    expect(pressedIn("header_viewModes")).toEqual(["toolbar_viewList"]);
  });

  test("does not re-render when bookmark data changes", () => {
    renderToolbar("/");
    const commitsAfterMount = commits;
    act(() => {
      app.useBookmarksStore.setState({ bookmarks: new Map() });
    });
    expect(commits).toBe(commitsAfterMount);
  });
});

describe("display options", () => {
  test("All bookmarks in the card view offers the preview, the card line and the quick-access row", async () => {
    renderToolbar("/");
    await openDisplayOptions();

    expect(pressedIn("displayOptions_previewRows")).toEqual(["displayOptions_rows[2]"]);
    expect(switchOf("displayOptions_cardMeta").getAttribute("aria-checked")).toBe("true");
    expect(switchOf("displayOptions_quickAccess").getAttribute("aria-checked")).toBe("true");
  });

  test("the options write the device's display preferences", async () => {
    renderToolbar("/");
    await openDisplayOptions();

    click(getByText("displayOptions_rows[4]"));
    expect(app.useSettingsStore.getState().display.previewRows).toBe(4);
    click(getByText("displayOptions_allRows"));
    expect(app.useSettingsStore.getState().display.previewRows).toBe(0);
    expect(pressedIn("displayOptions_previewRows")).toEqual(["displayOptions_allRows"]);

    click(switchOf("displayOptions_cardMeta"));
    click(switchOf("displayOptions_quickAccess"));
    expect(app.useSettingsStore.getState().display).toEqual({ previewRows: 0, showCardMeta: false, showQuickAccess: false });
  });

  test("a single collection has no preview setting, and other views no card line", async () => {
    app.useBookmarksStore.setState({ selectedCollection: "reading", viewMode: "list" });
    renderToolbar("/");
    await openDisplayOptions();

    expect(document.querySelector('[role="group"][aria-label="displayOptions_previewRows"]')).toBeNull();
    expect(queryByText("displayOptions_cardMeta")).toBeNull();
    expect(switchOf("displayOptions_quickAccess")).toBeTruthy();
  });

  test("Favorites offers only the card line, and nothing at all outside the card view", async () => {
    renderToolbar("/favorites");
    await openDisplayOptions();
    expect(document.querySelector('[role="group"][aria-label="displayOptions_previewRows"]')).toBeNull();
    expect(queryByText("displayOptions_quickAccess")).toBeNull();
    expect(switchOf("displayOptions_cardMeta")).toBeTruthy();

    act(() => app.useBookmarksStore.setState({ viewMode: "gallery" }));
    expect(document.querySelector('[aria-label="displayOptions_label"]')).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/bookmarks-toolbar.test.tsx`
Expected: FAIL — `components/dashboard/bookmarks-toolbar.tsx` does not exist.

- [ ] **Step 3: Write the display options**

Create `components/dashboard/display-options.tsx`:

```tsx
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useTranslation } from "@/hooks/use-translation";
import type { PreviewRows } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSettingsStore } from "@/store/settings-store";

const PREVIEW_ROW_OPTIONS: readonly PreviewRows[] = [2, 4, 0];

interface DisplayOptionsProps {
  /** The page is the library ("/"), not Favorites. */
  isLibrary: boolean;
}

/**
 * How the list is laid out on this device. Only the options that affect the
 * current page are listed; with none, the button is not rendered.
 */
export function DisplayOptions({ isLibrary }: DisplayOptionsProps) {
  const { t } = useTranslation();
  const display = useSettingsStore((s) => s.display);
  const setDisplayPrefs = useSettingsStore((s) => s.setDisplayPrefs);
  const isCardView = useBookmarksStore((s) => s.viewMode === "grid");
  const showsShelves = useBookmarksStore((s) => s.selectedCollection === "all");

  const offersPreviewRows = isLibrary && showsShelves;
  const offersQuickAccess = isLibrary;
  if (!offersPreviewRows && !isCardView && !offersQuickAccess) {
    return null;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t("displayOptions_label")}>
          <SlidersHorizontal className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3 p-3">
        {offersPreviewRows && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">{t("displayOptions_previewRows")}</div>
            <div role="group" aria-label={t("displayOptions_previewRows")} className="flex rounded-md bg-muted p-0.5">
              {PREVIEW_ROW_OPTIONS.map((rows) => (
                <button
                  key={rows}
                  type="button"
                  aria-pressed={display.previewRows === rows}
                  onClick={() => setDisplayPrefs({ previewRows: rows })}
                  className={cn(
                    "h-7 flex-1 rounded-[5px] text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    display.previewRows === rows ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {rows === 0 ? t("displayOptions_allRows") : t("displayOptions_rows", [rows.toString()])}
                </button>
              ))}
            </div>
          </div>
        )}
        {(isCardView || offersQuickAccess) && (
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">{t("displayOptions_show")}</div>
            {isCardView && (
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>{t("displayOptions_cardMeta")}</span>
                <Switch
                  checked={display.showCardMeta}
                  onCheckedChange={(checked) => setDisplayPrefs({ showCardMeta: checked })}
                />
              </label>
            )}
            {offersQuickAccess && (
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>{t("displayOptions_quickAccess")}</span>
                <Switch
                  checked={display.showQuickAccess}
                  onCheckedChange={(checked) => setDisplayPrefs({ showQuickAccess: checked })}
                />
              </label>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
```

- [ ] **Step 4: Write the toolbar**

Create `components/dashboard/bookmarks-toolbar.tsx`:

```tsx
import { ArrowUpDown, Check, GalleryVerticalEnd, LayoutGrid, List, type LucideIcon } from "lucide-react";
import { useLocation } from "react-router-dom";
import { DisplayOptions } from "@/components/dashboard/display-options";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import { isBookmarkListRoute } from "@/lib/route-titles";
import { cn } from "@/lib/utils";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { useBookmarksStore } from "@/store/bookmarks-store";

const SORT_OPTIONS = [
  { value: "date-newest", labelKey: "header_sortDateNewest", shortLabelKey: "header_sortShortAddedNewest" },
  { value: "date-oldest", labelKey: "header_sortDateOldest", shortLabelKey: "header_sortShortAddedOldest" },
  { value: "updated-newest", labelKey: "header_sortUpdatedNewest", shortLabelKey: "header_sortShortUpdatedNewest" },
  { value: "updated-oldest", labelKey: "header_sortUpdatedOldest", shortLabelKey: "header_sortShortUpdatedOldest" },
  { value: "alpha-az", labelKey: "header_sortAlphaAZ", shortLabelKey: "header_sortShortAlphaAZ" },
  { value: "alpha-za", labelKey: "header_sortAlphaZA", shortLabelKey: "header_sortShortAlphaZA" },
  { value: "site-az", labelKey: "header_sortSiteAZ", shortLabelKey: "header_sortShortSite" },
] as const;

const FILTER_OPTIONS = [
  { value: "all", labelKey: "toolbar_filterAll" },
  { value: "favorites", labelKey: "toolbar_filterFavorites" },
  { value: "with-tags", labelKey: "toolbar_filterWithTags" },
  { value: "without-tags", labelKey: "toolbar_filterWithoutTags" },
] as const;

interface ViewOption {
  value: BookmarkViewMode;
  labelKey: string;
  icon: LucideIcon;
}

const VIEW_OPTIONS: readonly ViewOption[] = [
  { value: "grid", labelKey: "toolbar_viewCards", icon: LayoutGrid },
  { value: "list", labelKey: "toolbar_viewList", icon: List },
  { value: "gallery", labelKey: "toolbar_viewGallery", icon: GalleryVerticalEnd },
];

/** The bar of a bookmark list: the type filter (library only), the order, the layout and the display options. */
export function BookmarksToolbar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const viewMode = useBookmarksStore((s) => s.viewMode);
  const setViewMode = useBookmarksStore((s) => s.setViewMode);
  const sortBy = useBookmarksStore((s) => s.sortBy);
  const setSortBy = useBookmarksStore((s) => s.setSortBy);
  const filterType = useBookmarksStore((s) => s.filterType);
  const setFilterType = useBookmarksStore((s) => s.setFilterType);

  if (!isBookmarkListRoute(pathname)) {
    return null;
  }
  const isLibrary = pathname === "/";
  const currentSort = SORT_OPTIONS.find((option) => option.value === sortBy);

  return (
    <div data-bookmarks-toolbar="" className="flex h-10 shrink-0 items-center gap-2 border-b px-4">
      {isLibrary && (
        <div role="group" aria-label={t("header_filter")} className="flex min-w-0 items-center gap-0.5 overflow-hidden">
          {FILTER_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filterType === option.value}
              onClick={() => setFilterType(option.value)}
              className={cn(
                "h-7 shrink-0 rounded-md px-2.5 text-[13px] transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filterType === option.value
                  ? "bg-foreground/[0.07] font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(option.labelKey)}
            </button>
          ))}
        </div>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" title={t("header_sortBy")}>
              <ArrowUpDown className="size-4" />
              {t(currentSort?.shortLabelKey ?? "header_sortShortAddedNewest")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="text-xs text-muted-foreground">{t("header_sortBy")}</DropdownMenuLabel>
            {SORT_OPTIONS.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onClick={() => setSortBy(option.value)}
                className="flex items-center justify-between"
              >
                {t(option.labelKey)}
                {sortBy === option.value && <Check className="size-4" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <div role="group" aria-label={t("header_viewModes")} className="flex items-center rounded-md bg-foreground/[0.05] p-0.5">
          {VIEW_OPTIONS.map(({ value, labelKey, icon: Icon }) => (
            <Button
              key={value}
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t(labelKey)}
              title={t(labelKey)}
              aria-pressed={viewMode === value}
              className={cn("rounded-[5px] text-muted-foreground", viewMode === value && "bg-card text-foreground shadow-sm hover:bg-card")}
              onClick={() => setViewMode(value)}
            >
              <Icon className="size-4" />
            </Button>
          ))}
        </div>

        <DisplayOptions isLibrary={isLibrary} />
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run the test and the type check**

Run: `bun test test/bookmarks-toolbar.test.tsx`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 6: Commit**

```bash
git add components/dashboard/display-options.tsx components/dashboard/bookmarks-toolbar.tsx test/bookmarks-toolbar.test.tsx
git commit -m "feat(dashboard): add the list toolbar and the display options"
```

### Task 17: The Favorites page

Favorites uses the same cards, the same three views and the same selection as the library. Its framed title box goes away: the top bar shows the title, and the page reports its count through `useContentSummaryStore`. The grid takes its columns from the scroll area's width, like the library. The page is still not virtualized, and its cards are still not draggable.

**Files:**
- Modify: `components/dashboard/favorites-content.tsx` (whole file)
- Modify: `test/library-visible-filters.test.tsx`
- Test: `test/favorites-content.test.tsx`

**Interfaces:**
- Consumes: `BookmarkCard` (Tasks 9 and 10); `useElementWidth`, `useContentSummaryStore` (Task 14); `columnsForWidth`, `contentPaddingX`, `cardGap` (Task 6); `CONTENT_PADDING_TOP`, `CONTENT_PADDING_BOTTOM` (Task 12); `useSettingsStore` `display.showCardMeta` (Task 4).
- Produces: `FavoritesContent()`, unchanged in name and still usable without a router. Its scroll element carries `data-content-scroll` and is the `content` container; the cards sit in an element with `data-favorites-grid`.

- [ ] **Step 1: Update the Favorites assertions that read the removed title box**

In `test/library-visible-filters.test.tsx`, replace:

```ts
let revealBookmark: typeof import("@/lib/reveal-bookmark").revealBookmark;
```

with:

```ts
let revealBookmark: typeof import("@/lib/reveal-bookmark").revealBookmark;
let useContentSummaryStore: typeof import("@/store/content-summary-store").useContentSummaryStore;
```

In `test/library-visible-filters.test.tsx`, replace:

```ts
  ({ revealBookmark } = await importFresh<typeof import("@/lib/reveal-bookmark")>("lib/reveal-bookmark.ts"));
```

with:

```ts
  ({ revealBookmark } = await importFresh<typeof import("@/lib/reveal-bookmark")>("lib/reveal-bookmark.ts"));
  ({ useContentSummaryStore } = await import("@/store/content-summary-store"));
```

In `test/library-visible-filters.test.tsx`, replace:

```ts
  expect(document.body.textContent).toContain("favoritesContent_count_other[0]");
  expect(document.body.textContent).toContain("favoritesContent_filtered");
  expect(document.body.textContent).toContain("favoritesContent_noMatchTitle");
```

with:

```ts
  expect(useContentSummaryStore.getState().visibleCount).toBe(0);
  expect(document.body.textContent).toContain("favoritesContent_noMatchTitle");
```

In `test/library-visible-filters.test.tsx`, replace:

```ts
  expect(document.body.textContent).toContain("favoritesContent_count_one[1]");
  expect(document.body.textContent).not.toContain("favoritesContent_filtered");
  expect(document.querySelector('[aria-label="activeFilterChips_removeTag[Frontend]"]')).toBeNull();
```

with:

```ts
  expect(useContentSummaryStore.getState().visibleCount).toBe(1);
  expect(document.querySelector('[aria-label="activeFilterChips_removeTag[Frontend]"]')).toBeNull();
```

- [ ] **Step 2: Write the failing test**

Create `test/favorites-content.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let FavoritesContent: typeof import("@/components/dashboard/favorites-content").FavoritesContent;
let useContentSummaryStore: typeof import("@/store/content-summary-store").useContentSummaryStore;
let view: RenderResult | null = null;
/** 700px of scroll width: 16px of padding, three card columns, two gallery columns. */
let scrollWidth = 700;

const bookmarks = [
  makeBookmark("a", { collectionId: "reading", isFavorite: true }),
  makeBookmark("b", { collectionId: "reading", isFavorite: true }),
  makeBookmark("c", { collectionId: "reading", isFavorite: true }),
  makeBookmark("plain", { collectionId: "reading" }),
];

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await replacer.replace("@/hooks/use-element-width", { useElementWidth: () => scrollWidth });
  ({ useContentSummaryStore } = await import("@/store/content-summary-store"));
  ({ FavoritesContent } = await importFresh<typeof import("@/components/dashboard/favorites-content")>("components/dashboard/favorites-content.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  scrollWidth = 700;
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { isDefault: true })],
    tags: [],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(bookmarks),
    countsByCollection: countsByCollection(bookmarks),
    selectedTags: [],
    sortBy: "alpha-az",
    viewMode: "grid",
  });
  act(() => app.useSettingsStore.getState().reset());
});

const renderPage = () => {
  view = render(app, createElement(FavoritesContent));
};
const grid = () => getBySelector("[data-favorites-grid]");
const card = (id: string) => getBySelector(`[data-bookmark-id="${id}"]`);

test("has no title box of its own and reports its count for the top bar", () => {
  renderPage();
  expect(document.body.textContent).not.toContain("favoritesContent_title");
  expect(document.querySelectorAll("[data-bookmark-id]")).toHaveLength(3);
  expect(useContentSummaryStore.getState().visibleCount).toBe(3);

  view?.unmount();
  view = null;
  expect(useContentSummaryStore.getState().visibleCount).toBeNull();
});

test("the columns follow the scroll area's width in the card and gallery views", () => {
  renderPage();
  expect(grid().style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
  expect(grid().style.gap).toBe("12px");

  act(() => app.useBookmarksStore.setState({ viewMode: "gallery" }));
  expect(grid().style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
  expect(grid().style.gap).toBe("16px");
  expect(card("a").querySelector("[data-bookmark-cover]")).not.toBeNull();
});

test("the list view is one row per bookmark", () => {
  app.useBookmarksStore.setState({ viewMode: "list" });
  renderPage();
  expect(grid().style.gridTemplateColumns).toBe("");
  expect(card("a").className).toContain("h-9");
});

test("cards lose the address and tags line when the option is off", () => {
  renderPage();
  expect(card("a").className).toContain("h-20");
  act(() => app.useSettingsStore.getState().setDisplayPrefs({ showCardMeta: false }));
  expect(card("a").className).toContain("h-12");
});

test("the scroll area is the content container and leaves room for the bulk action bar", () => {
  renderPage();
  const scroller = getBySelector("[data-content-scroll]");
  expect(scroller.className).toContain("@container/content");
  const padded = getBySelector("[data-content-scroll] > div");
  expect(padded.style.paddingTop).toBe("14px");
  expect(padded.style.paddingBottom).toBe("104px");
  expect(padded.style.paddingLeft).toBe("16px");
});

test("without favourites it shows the empty state and no grid", () => {
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap([bookmarks[3]]) });
  renderPage();
  expect(document.body.textContent).toContain("favoritesContent_emptyTitle");
  expect(document.querySelector("[data-favorites-grid]")).toBeNull();
  expect(useContentSummaryStore.getState().visibleCount).toBe(0);
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `bun test test/favorites-content.test.tsx test/library-visible-filters.test.tsx`
Expected: FAIL — the page still renders its title box and does not report a count.

- [ ] **Step 4: Rewrite the page**

Replace the contents of `components/dashboard/favorites-content.tsx` with:

```tsx
import * as React from "react";
import { Heart } from "lucide-react";
import { BookmarkCard } from "@/components/dashboard/bookmark-card";
import { BulkActionBar } from "@/components/dashboard/bulk-actions";
import { CONTENT_PADDING_BOTTOM, CONTENT_PADDING_TOP } from "@/components/dashboard/content/row-metrics";
import { ActiveFilterChips } from "@/components/dashboard/shared/active-filter-chips";
import { SelectionOrdersProvider } from "@/components/dashboard/shared/selection-orders";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useElementWidth } from "@/hooks/use-element-width";
import { useSelectionScope } from "@/hooks/use-selection-scope";
import { useTagTree } from "@/hooks/use-tag-tree";
import { useTranslation } from "@/hooks/use-translation";
import { sortBookmarks } from "@/lib/bookmark-utils";
import { cardGap, columnsForWidth, contentPaddingX } from "@/lib/shelf-rows";
import { expandTagSelection } from "@/lib/tag-tree";
import { getActiveWorkspaceCollectionIds } from "@/lib/workspace-visibility";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useContentSummaryStore } from "@/store/content-summary-store";
import { useSettingsStore } from "@/store/settings-store";
import { useWorkspaceStore } from "@/store/workspace-store";

export function FavoritesContent() {
  const { t } = useTranslation();
  const bookmarks = useBookmarksStore(s => bookmarksAsArray(s.bookmarks));
  const viewMode = useBookmarksStore(s => s.viewMode);
  const sortBy = useBookmarksStore(s => s.sortBy);
  const selectedTags = useBookmarksStore(s => s.selectedTags);
  const clearTags = useBookmarksStore(s => s.clearTags);

  const collections = useWorkspaceStore(s => s.collections);
  const workspaces = useWorkspaceStore(s => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore(s => s.activeWorkspaceId);

  const showCardMeta = useSettingsStore(s => s.display.showCardMeta);
  const setVisibleCount = useContentSummaryStore(s => s.setVisibleCount);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const scrollWidth = useElementWidth(scrollRef);
  const paddingX = contentPaddingX(scrollWidth);
  const columns = columnsForWidth(viewMode, Math.max(0, scrollWidth - 2 * paddingX));
  const compact = viewMode === "grid" && !showCardMeta;

  const workspaceCollectionIds = React.useMemo(
    () => getActiveWorkspaceCollectionIds(activeWorkspaceId, workspaces, collections),
    [activeWorkspaceId, workspaces, collections]
  );

  const allFavorites = React.useMemo(
    () => bookmarks.filter(
      b => b.isFavorite && (b.collectionId === "" || workspaceCollectionIds.has(b.collectionId))
    ),
    [bookmarks, workspaceCollectionIds]
  );

  const tree = useTagTree();
  const expandedTagIds = React.useMemo(
    () => expandTagSelection(tree, selectedTags),
    [tree, selectedTags]
  );

  const favoriteBookmarks = React.useMemo(
    () => sortBookmarks(
      selectedTags.length === 0
        ? allFavorites
        : allFavorites.filter(b => b.tags.some(tag => expandedTagIds.has(tag))),
      sortBy,
    ),
    [allFavorites, selectedTags, expandedTagIds, sortBy]
  );

  const viewOrder = React.useMemo(() => favoriteBookmarks.map((bookmark) => bookmark.id), [favoriteBookmarks]);
  useSelectionScope(viewOrder);

  React.useEffect(() => {
    setVisibleCount(favoriteBookmarks.length);
  }, [favoriteBookmarks.length, setVisibleCount]);
  React.useEffect(() => () => setVisibleCount(null), [setVisibleCount]);

  return (
    <SelectionOrdersProvider viewOrder={viewOrder} onScreenOrder={viewOrder}>
      <div ref={scrollRef} data-content-scroll="" className="@container/content relative w-full flex-1 overflow-auto">
        <div
          className="space-y-3"
          style={{
            paddingTop: CONTENT_PADDING_TOP,
            paddingBottom: CONTENT_PADDING_BOTTOM,
            paddingLeft: paddingX,
            paddingRight: paddingX,
          }}
        >
          <ActiveFilterChips />

          {favoriteBookmarks.length > 0 && (
            <div
              data-favorites-grid=""
              className={viewMode === "list" ? undefined : "grid"}
              style={
                viewMode === "list"
                  ? undefined
                  : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: cardGap(viewMode) }
              }
            >
              {favoriteBookmarks.map((bookmark) => (
                <BookmarkCard key={bookmark.id} bookmark={bookmark} variant={viewMode} compact={compact} />
              ))}
            </div>
          )}

          {favoriteBookmarks.length === 0 && allFavorites.length > 0 && (
            <EmptyState
              icon={Heart}
              title={t("favoritesContent_noMatchTitle")}
              description={t("favoritesContent_noMatchDesc")}
              action={
                <Button variant="outline" size="sm" onClick={() => clearTags()}>
                  {t("favoritesContent_clearTagFilter")}
                </Button>
              }
            />
          )}

          {allFavorites.length === 0 && (
            <EmptyState
              icon={Heart}
              title={t("favoritesContent_emptyTitle")}
              description={t("favoritesContent_emptyDesc")}
            />
          )}
        </div>
        <BulkActionBar />
      </div>
    </SelectionOrdersProvider>
  );
}
```

- [ ] **Step 5: Run the tests and the type check**

Run: `bun test test/favorites-content.test.tsx test/library-visible-filters.test.tsx test/bookmark-selection.test.tsx test/favorites-bookmark-form.test.tsx`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 6: Commit**

```bash
git add components/dashboard/favorites-content.tsx test/favorites-content.test.tsx test/library-visible-filters.test.tsx
git commit -m "feat(favorites): share the list layout and report the count to the top bar"
```

### Task 18: The tabs rail

The rail becomes 248px wide without a frame of its own, shows each tab as one 32px line, takes all its copy from the locale files, and renders nothing while the top bar's switch is off. Dragging a tab works exactly as before: the whole row is the drag source, and a click still switches to the tab.

**Files:**
- Modify: `components/dashboard/tabs-rail.tsx` (whole file)
- Test: `test/tabs-rail.test.tsx`

**Interfaces:**
- Consumes: `useSettingsStore` `tabsRailOpen` (Task 4); `coverHost` from `@/components/dashboard/bookmark-cover`; `TabsAdStrip`; `TabDragData`; copy `tabsRail_*` (Task 2).
- Produces:
  - `interface RailTab { id: number; title: string; url: string; favIconUrl: string; active: boolean; windowId: number }`.
  - `RailTabRow({ tab: RailTab; onFocus: (tab: RailTab) => void })`: a `<button data-rail-tab={tab.id}>`, the drag source `rail-tab-${tab.id}` with the same `TabDragData` as before. The trailing status slot is a `<span data-rail-tab-status>`; today it holds only the current-tab dot.
  - `TabsRail()`: renders nothing while `tabsRailOpen` is false; otherwise an `<aside data-tabs-rail>` that is hidden below `lg`.

- [ ] **Step 1: Write the failing test**

Create `test/tabs-rail.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { ExtensionMessage } from "@/lib/messages";
import type { Ad } from "@/store/ads-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { installQuietAdsStore } from "./helpers/virtualizer";

interface FakeTab {
  id: number;
  windowId: number;
  title: string;
  url: string;
  active: boolean;
  favIconUrl?: string;
}
interface FakeWindow {
  id: number;
  focused: boolean;
  tabs: FakeTab[];
}

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const updateWindow = mock((_windowId: number, _info: object, callback: () => void) => callback());
const updateTab = mock((_tabId: number, _info: object, callback: () => void) => callback());
const getAllWindows = mock((_query: object, callback: (found: FakeWindow[]) => void) => callback(windows));
let app: AppModules;
let useAdsStore: typeof import("@/store/ads-store").useAdsStore;
let TabsRail: typeof import("@/components/dashboard/tabs-rail").TabsRail;
let view: RenderResult | null = null;
let windows: FakeWindow[] = [];
let messageListeners: Array<(message: ExtensionMessage) => void> = [];

const docs: FakeTab = { id: 1, windowId: 10, title: "TanStack Virtual", url: "https://www.tanstack.com/virtual", active: false };
const mail: FakeTab = { id: 2, windowId: 10, title: "Inbox", url: "https://mail.example.com/inbox", active: true };
const other: FakeTab = { id: 3, windowId: 20, title: "Other window", url: "https://other.example.com/", active: true };
const internal: FakeTab = { id: 4, windowId: 10, title: "Extensions", url: "chrome://extensions", active: false };

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  useAdsStore = await installQuietAdsStore(replacer);
  Reflect.set(globalThis, "chrome", {
    windows: { getAll: getAllWindows, update: updateWindow },
    tabs: { update: updateTab },
    runtime: {
      onMessage: {
        addListener: (listener: (message: ExtensionMessage) => void) => {
          messageListeners.push(listener);
        },
        removeListener: (listener: (message: ExtensionMessage) => void) => {
          messageListeners = messageListeners.filter((candidate) => candidate !== listener);
        },
      },
    },
  });
  ({ TabsRail } = await importFresh<typeof import("@/components/dashboard/tabs-rail")>("components/dashboard/tabs-rail.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  windows = [{ id: 10, focused: true, tabs: [docs, mail, internal] }];
  getAllWindows.mockClear();
  updateWindow.mockClear();
  updateTab.mockClear();
  act(() => {
    app.useSettingsStore.getState().reset();
    useAdsStore.setState({ sidebarAds: [] });
  });
});

/** The rail reads the windows asynchronously; wait for that before asserting. */
async function renderRail(): Promise<void> {
  view = render(app, createElement(TabsRail));
  await act(async () => {});
}
const rows = () => Array.from(document.querySelectorAll("[data-rail-tab]"));

test("lists the focused window's tabs as single lines, with the count in the header", async () => {
  await renderRail();

  expect(rows().map((row) => row.getAttribute("data-rail-tab"))).toEqual(["1", "2"]);
  expect(rows()[0]?.className).toContain("h-8");
  expect(rows()[0]?.textContent).toBe("TanStack Virtual");
  expect(rows()[0]?.getAttribute("title")).toContain("tanstack.com");
  const header = getBySelector("[data-tabs-rail] header");
  expect(header.textContent).toContain("tabsRail_title");
  expect(header.textContent).toContain("2");
});

test("is 248px wide, hidden below lg, and divided from the content by one line", async () => {
  await renderRail();
  const rail = getBySelector("[data-tabs-rail]");
  expect(rail.className).toContain("w-[248px]");
  expect(rail.className).toContain("hidden");
  expect(rail.className).toContain("lg:flex");
  expect(rail.className).toContain("border-l");
});

test("marks the current tab", async () => {
  await renderRail();
  expect(rows()[0]?.querySelector('[aria-label="tabsRail_activeTab"]')).toBeNull();
  expect(rows()[1]?.querySelector('[data-rail-tab-status] [aria-label="tabsRail_activeTab"]')).not.toBeNull();
});

test("a click switches to the tab, and the whole row is the drag source", async () => {
  await renderRail();
  expect(rows()[0]?.hasAttribute("data-drag-handle")).toBe(true);

  await act(async () => {
    click(getBySelector('[data-rail-tab="1"]'));
  });

  expect(updateWindow.mock.calls[0]?.[0]).toBe(10);
  expect(updateWindow.mock.calls[0]?.[1]).toEqual({ focused: true });
  expect(updateTab.mock.calls[0]?.[0]).toBe(1);
  expect(updateTab.mock.calls[0]?.[1]).toEqual({ active: true });
});

test("with several windows a menu picks the window to list", async () => {
  windows = [
    { id: 10, focused: true, tabs: [docs, mail] },
    { id: 20, focused: false, tabs: [other] },
  ];
  await renderRail();
  expect(rows()).toHaveLength(2);

  await act(async () => {
    openDropdown(getByText("tabsRail_thisWindow[1]"));
  });
  await act(async () => {
    click(getByText("tabsRail_window[2]"));
  });

  expect(rows().map((row) => row.getAttribute("data-rail-tab"))).toEqual(["3"]);
});

test("a single window has no window menu, and an empty one says so", async () => {
  windows = [{ id: 10, focused: true, tabs: [internal] }];
  await renderRail();
  expect(document.body.textContent).not.toContain("tabsRail_thisWindow");
  expect(document.body.textContent).toContain("tabsRail_empty");
});

test("reloads when the background reports a tab change", async () => {
  await renderRail();
  windows = [{ id: 10, focused: true, tabs: [mail] }];

  await act(async () => {
    for (const listener of messageListeners) {
      listener({ type: "TABS_CHANGED" });
    }
  });

  expect(rows().map((row) => row.getAttribute("data-rail-tab"))).toEqual(["2"]);
});

test("renders nothing and reads no windows while it is switched off", async () => {
  act(() => app.useSettingsStore.setState({ tabsRailOpen: false }));
  await renderRail();
  expect(document.querySelector("[data-tabs-rail]")).toBeNull();
  expect(getAllWindows).not.toHaveBeenCalled();

  await act(async () => {
    app.useSettingsStore.setState({ tabsRailOpen: true });
  });
  expect(rows()).toHaveLength(2);
});

test("keeps the ad strip above the tabs, under a translated label", async () => {
  const ad: Ad = {
    id: "ad",
    title: "Sponsor",
    description: "About the sponsor",
    badge: "AD",
    action: "Learn more",
    websiteUrl: "https://ads.example.com/",
    weight: 1,
    gradient: "from-blue-500/20 to-cyan-500/20",
    iconColor: "text-blue-500/80",
  };
  act(() => useAdsStore.setState({ sidebarAds: [ad] }));
  await renderRail();
  expect(document.body.textContent).toContain("tabsRail_ads");
  expect(document.body.textContent).toContain("Sponsor");
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/tabs-rail.test.tsx`
Expected: FAIL — the rail has no `data-tabs-rail`, shows hard-coded English and ignores the switch.

- [ ] **Step 3: Rewrite the rail**

Replace the contents of `components/dashboard/tabs-rail.tsx` with:

```tsx
import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { ChevronDown, Globe, Loader2 } from "lucide-react";
import { coverHost } from "@/components/dashboard/bookmark-cover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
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
  title: string;
  url: string;
  favIconUrl: string;
  active: boolean;
  windowId: number;
}

interface RailWindow {
  id: number;
  focused: boolean;
  tabs: RailTab[];
}

interface RailTabRowProps {
  tab: RailTab;
  onFocus: (tab: RailTab) => void;
}

/** One open tab: a 32px line that switches to the tab on click and can be dragged to a collection. */
export const RailTabRow = React.memo(function RailTabRow({ tab, onFocus }: RailTabRowProps) {
  const { t } = useTranslation();
  const dragData = React.useMemo<TabDragData>(() => ({
    type: "tab",
    tabId: tab.id,
    fromGroupId: -1,
    title: tab.title,
    url: tab.url,
    favIconUrl: tab.favIconUrl,
  }), [tab.id, tab.title, tab.url, tab.favIconUrl]);
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `rail-tab-${tab.id}`,
    data: dragData,
  });
  const host = coverHost(tab.url);

  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      type="button"
      data-drag-handle
      data-rail-tab={tab.id}
      title={host ? `${tab.title}\n${host}` : tab.title}
      onClick={() => onFocus(tab)}
      className={cn(
        "flex h-8 w-full shrink-0 cursor-grab touch-none items-center gap-2 rounded-md px-2 text-left hover:bg-foreground/5 active:cursor-grabbing",
        tab.active && "bg-foreground/[0.04]",
        isDragging && "opacity-40",
      )}
    >
      <FaviconImage src={tab.favIconUrl} className="size-4 shrink-0 rounded-sm" />
      <span className="min-w-0 flex-1 truncate text-[13px]">{tab.title}</span>
      <span data-rail-tab-status="" className="flex shrink-0 items-center">
        {tab.active && (
          <span role="img" aria-label={t("tabsRail_activeTab")} className="size-2 rounded-full bg-green-500" />
        )}
      </span>
    </button>
  );
});

function isUserUrl(url: string) {
  return (
    !!url &&
    !url.startsWith("chrome://") &&
    !url.startsWith("chrome-extension://") &&
    !url.startsWith("about:") &&
    !url.startsWith("edge://")
  );
}

function toRailTab(tab: chrome.tabs.Tab): RailTab[] {
  if (tab.id === undefined || !tab.url || !isUserUrl(tab.url)) {
    return [];
  }
  return [{
    id: tab.id,
    title: tab.title ?? tab.url,
    url: tab.url,
    favIconUrl: tab.favIconUrl ?? "",
    active: tab.active,
    windowId: tab.windowId,
  }];
}

async function loadWindows(): Promise<RailWindow[]> {
  return new Promise((resolve) => {
    chrome.windows.getAll({ populate: true }, (found) => {
      resolve((found ?? []).flatMap((browserWindow) => {
        if (browserWindow.id === undefined) {
          return [];
        }
        return [{
          id: browserWindow.id,
          focused: browserWindow.focused ?? false,
          tabs: (browserWindow.tabs ?? []).flatMap(toRailTab),
        }];
      }));
    });
  });
}

async function focusTab(tab: RailTab): Promise<void> {
  await new Promise<void>((resolve) =>
    chrome.windows.update(tab.windowId, { focused: true }, () =>
      chrome.tabs.update(tab.id, { active: true }, () => resolve())
    )
  );
}

function TabsRailPanel() {
  const { t } = useTranslation();
  const [windows, setWindows] = React.useState<RailWindow[]>([]);
  const [selectedWindowId, setSelectedWindowId] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);
  const hasAds = useAdsStore((s) => s.sidebarAds.length > 0);

  React.useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      const found = await loadWindows();
      if (!mounted) {
        return;
      }
      setWindows(found);
      // Keep the chosen window while it exists; otherwise follow the focused one.
      setSelectedWindowId((previous) => {
        if (previous !== null && found.some((candidate) => candidate.id === previous)) {
          return previous;
        }
        return found.find((candidate) => candidate.focused)?.id ?? found[0]?.id ?? null;
      });
      setLoading(false);
    };
    void refresh();
    const handleMessage = (message: ExtensionMessage) => {
      if (message.type === "TABS_CHANGED") {
        void refresh();
      }
    };
    chrome.runtime.onMessage.addListener(handleMessage);
    return () => {
      mounted = false;
      chrome.runtime.onMessage.removeListener(handleMessage);
    };
  }, []);

  const handleFocus = React.useCallback((tab: RailTab) => {
    void focusTab(tab);
  }, []);

  const selectedIndex = windows.findIndex((candidate) => candidate.id === selectedWindowId);
  const tabs = selectedIndex === -1 ? [] : windows[selectedIndex].tabs;
  const windowLabel = (candidate: RailWindow, index: number) =>
    t(candidate.focused ? "tabsRail_thisWindow" : "tabsRail_window", [(index + 1).toString()]);

  return (
    <aside
      data-tabs-rail=""
      aria-label={t("tabsRail_title")}
      className="hidden w-[248px] shrink-0 flex-col overflow-hidden border-l lg:flex"
    >
      {hasAds && (
        <div className="shrink-0 border-b px-2 pb-2 pt-2.5">
          <div className="px-1 pb-1.5 text-[11px] font-medium text-muted-foreground">{t("tabsRail_ads")}</div>
          <TabsAdStrip vertical />
        </div>
      )}

      <header className="flex h-10 shrink-0 items-center gap-1.5 px-3">
        <h2 className="text-[13px] font-semibold">{t("tabsRail_title")}</h2>
        {!loading && <span className="text-xs tabular-nums text-muted-foreground">{tabs.length}</span>}
        {windows.length > 1 && selectedIndex !== -1 && (
          <DropdownMenu>
            <DropdownMenuTrigger className="ml-auto flex items-center gap-1 rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              {windowLabel(windows[selectedIndex], selectedIndex)}
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {windows.map((candidate, index) => (
                <DropdownMenuItem
                  key={candidate.id}
                  onClick={() => setSelectedWindowId(candidate.id)}
                  className={cn(selectedWindowId === candidate.id && "bg-muted font-medium")}
                >
                  <Globe className="mr-2 size-3.5 text-muted-foreground" />
                  <span className="min-w-0 truncate">{windowLabel(candidate, index)}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{candidate.tabs.length}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <div className="flex flex-1 flex-col gap-px overflow-y-auto px-2 pb-2">
        {loading && (
          <div className="flex justify-center py-8">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </div>
        )}
        {!loading && tabs.length === 0 && (
          <p className="px-3 py-8 text-center text-xs text-muted-foreground">{t("tabsRail_empty")}</p>
        )}
        {!loading && tabs.map((tab) => (
          <RailTabRow key={tab.id} tab={tab} onFocus={handleFocus} />
        ))}
      </div>
    </aside>
  );
}

/** The open tabs of a window, beside the content. The top bar's switch hides it; below `lg` it never shows. */
export function TabsRail() {
  const open = useSettingsStore((s) => s.tabsRailOpen);
  if (!open) {
    return null;
  }
  return <TabsRailPanel />;
}
```

- [ ] **Step 4: Run the test and the type check**

Run: `bun test test/tabs-rail.test.tsx`
Expected: PASS — 9 pass.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/tabs-rail.tsx test/tabs-rail.test.tsx
git commit -m "feat(tabs-rail): single-line rows, translated copy and a switch to hide the rail"
```

### Task 19: The frame

The centre column and the rail lose their borders, radius and outer margin, sit on the canvas colour and are separated from their neighbours by one line. The column stacks the top bar, the toolbar and the route's page; only the page scrolls. The old header goes away with its test, whose behaviours are now covered by `test/top-bar.test.tsx` and `test/bookmarks-toolbar.test.tsx`.

The frame is a component of its own, so it can be rendered in a test without the workspace rail and the sidebar around it.

**Files:**
- Create: `components/dashboard/dashboard-frame.tsx`
- Modify: `entrypoints/newtab/App.tsx`
- Delete: `components/dashboard/header.tsx`, `test/bookmarks-header-subscription.test.tsx`
- Test: `test/dashboard-frame.test.tsx`

**Interfaces:**
- Consumes: `DashboardTopBar` (Task 15), `BookmarksToolbar` (Task 16), `TabsRail` (Task 18).
- Produces: `DashboardFrame()` in `components/dashboard/dashboard-frame.tsx`: the element of the layout route's content area. It renders `<Outlet />`, so it needs a router and a `SidebarProvider` above it. Its root carries `data-dashboard-frame`.

- [ ] **Step 1: Write the failing test**

Create `test/dashboard-frame.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { installQuietAdsStore, installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let DashboardFrame: typeof import("@/components/dashboard/dashboard-frame").DashboardFrame;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  await installQuietAdsStore(replacer);
  Reflect.set(globalThis, "chrome", {
    commands: { getAll: (callback: (found: chrome.commands.Command[]) => void) => callback([]) },
    windows: { getAll: (_query: object, callback: (found: chrome.windows.Window[]) => void) => callback([]) },
    runtime: { onMessage: { addListener: () => {}, removeListener: () => {} } },
  });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ DashboardFrame } = await importFresh<typeof import("@/components/dashboard/dashboard-frame")>(
    "components/dashboard/dashboard-frame.tsx",
  ));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  app.useBookmarksStore.setState({ selectedCollection: "all" });
  act(() => app.useSettingsStore.getState().reset());
});

/** The rail reads the windows asynchronously; wait for that before asserting. */
async function renderFrame(path: string): Promise<void> {
  view = render(app, createElement(
    MemoryRouter,
    { initialEntries: [path] },
    createElement(
      SidebarProvider,
      null,
      createElement(
        Routes,
        null,
        createElement(
          Route,
          { path: "/", element: createElement(DashboardFrame) },
          createElement(Route, { index: true, element: createElement("div", { "data-page": "library" }) }),
          createElement(Route, { path: "archive", element: createElement("div", { "data-page": "archive" }) }),
        ),
      ),
    ),
  ));
  await act(async () => {});
}

test("the bars sit above the route's page, and the rail beside the column", async () => {
  await renderFrame("/");

  const frame = getBySelector("[data-dashboard-frame]");
  expect(frame.className).toContain("bg-canvas");
  const column = frame.firstElementChild;
  expect(column?.className).toContain("border-l");
  expect(Array.from(column?.children ?? []).map((child) => child.tagName === "HEADER" ? "top-bar" : (child.getAttribute("data-page") ?? (child.hasAttribute("data-bookmarks-toolbar") ? "toolbar" : "?"))))
    .toEqual(["top-bar", "toolbar", "library"]);
  expect(frame.lastElementChild?.hasAttribute("data-tabs-rail")).toBe(true);
  expect(frame.children).toHaveLength(2);
});

test("a route that is not a bookmark list has no toolbar", async () => {
  await renderFrame("/archive");
  expect(document.querySelector("[data-bookmarks-toolbar]")).toBeNull();
  expect(getBySelector("[data-dashboard-frame] header h1").textContent).toBe("sidebar_navArchive");
  expect(document.querySelector('[data-page="archive"]')).not.toBeNull();
});

test("the top bar's switch takes the rail away and brings it back", async () => {
  await renderFrame("/");

  click(getBySelector('[aria-label="topBar_toggleTabsRail"]'));
  expect(document.querySelector("[data-tabs-rail]")).toBeNull();
  expect(getBySelector("[data-dashboard-frame]").children).toHaveLength(1);

  await act(async () => {
    click(getBySelector('[aria-label="topBar_toggleTabsRail"]'));
  });
  expect(document.querySelector("[data-tabs-rail]")).not.toBeNull();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/dashboard-frame.test.tsx`
Expected: FAIL — `components/dashboard/dashboard-frame.tsx` does not exist.

- [ ] **Step 3: Write the frame**

Create `components/dashboard/dashboard-frame.tsx`:

```tsx
import { Outlet } from "react-router-dom";
import { BookmarksToolbar } from "@/components/dashboard/bookmarks-toolbar";
import { TabsRail } from "@/components/dashboard/tabs-rail";
import { DashboardTopBar } from "@/components/dashboard/top-bar";

/**
 * Everything to the right of the sidebar: the centre column and the tabs rail,
 * on the canvas colour, without frames. The bars stay put and the route's page
 * scrolls under them. `h-svh` keeps the height definite for the page's scroller.
 */
export function DashboardFrame() {
  return (
    <div data-dashboard-frame="" className="flex h-svh min-w-0 flex-1 overflow-hidden bg-canvas">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden border-l">
        <DashboardTopBar />
        <BookmarksToolbar />
        <Outlet />
      </div>
      <TabsRail />
    </div>
  );
}
```

Run: `bun test test/dashboard-frame.test.tsx`
Expected: PASS — 3 pass.

- [ ] **Step 4: Use the frame in the layout**

In `entrypoints/newtab/App.tsx`, replace:

```tsx
import { HashRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";
```

with:

```tsx
import { HashRouter, Route, Routes, useLocation } from "react-router-dom";
```

In `entrypoints/newtab/App.tsx`, replace:

```tsx
import { BookmarksHeader } from "@/components/dashboard/header";
```

with:

```tsx
import { DashboardFrame } from "@/components/dashboard/dashboard-frame";
```

In `entrypoints/newtab/App.tsx`, replace:

```tsx
import { GroupDetail } from "@/components/dashboard/group-detail";
import { TabsRail } from "@/components/dashboard/tabs-rail";
import { SidebarProvider } from "@/components/ui/sidebar";
```

with:

```tsx
import { GroupDetail } from "@/components/dashboard/group-detail";
import { SidebarProvider } from "@/components/ui/sidebar";
```

The route titles were hard-coded English; the top bar now takes them from the locale files through `routeTitleKey`.

In `entrypoints/newtab/App.tsx`, replace:

```tsx
const ROUTE_TITLES: Record<string, string> = {
  "/favorites": "Favorites",
  "/archive": "Archive",
  "/trash": "Trash",
  "/tabs": "Open Tabs",
  "/groups": "Groups",
};

function useRouteTitle(): string | undefined {
  const { pathname } = useLocation();

  if (pathname.startsWith("/groups/")) {
    return "Groups";
  }

  return ROUTE_TITLES[pathname];
}

function Layout({
```

with:

```tsx
function Layout({
```

In `entrypoints/newtab/App.tsx`, replace:

```tsx
  const title = useRouteTitle();

  return (
    <div className="flex h-svh overflow-hidden bg-sidebar">
```

with:

```tsx
  return (
    <div className="flex h-svh overflow-hidden bg-sidebar">
```

In `entrypoints/newtab/App.tsx`, replace:

```tsx
          {/* Content area: use h-svh directly so height is always definite */}
          <div className="flex flex-1 h-svh overflow-hidden lg:p-2 lg:gap-2 min-w-0">
            {/* Center content card */}
            <div className="flex-1 flex flex-col lg:border lg:rounded-lg bg-background overflow-hidden min-w-0">
              <BookmarksHeader title={title} />
              <Outlet />
            </div>

            {/* Right open-tabs rail */}
            <div className="hidden lg:flex lg:rounded-lg lg:border overflow-hidden shrink-0">
              <TabsRail />
            </div>
          </div>
```

with:

```tsx
          <DashboardFrame />
```

- [ ] **Step 5: Delete the old header and its test**

Delete `components/dashboard/header.tsx`.

Delete `test/bookmarks-header-subscription.test.tsx`.

- [ ] **Step 6: Run the tests and the type check**

Run: `bun test test/dashboard-frame.test.tsx test/context-menu-save-ack.test.tsx test/top-bar.test.tsx test/bookmarks-toolbar.test.tsx`
Expected: PASS — 0 fail.

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

- [ ] **Step 7: Commit**

```bash
git add -A components/dashboard/dashboard-frame.tsx components/dashboard/header.tsx entrypoints/newtab/App.tsx test/dashboard-frame.test.tsx test/bookmarks-header-subscription.test.tsx
git commit -m "feat(dashboard): frame the content with the top bar, the toolbar and the rail"
```

### Task 20: Clean-up, documentation and full verification

The redesign leaves three things without a reader: the type-filter chip of `ActiveFilterChips` (the toolbar's buttons replaced it), and the copy of the old header, of the library's title block and of the Favorites title box. This task removes them, documents what changed, and runs everything.

**Files:**
- Modify: `components/dashboard/shared/active-filter-chips.tsx`
- Modify: `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json`, `test/shelves-copy.test.ts`
- Modify: `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:**
- Consumes: everything above.
- Produces: `ActiveFilterChips()` takes no props. Nineteen message keys are gone from both locales (listed in `test/shelves-copy.test.ts`).

- [ ] **Step 1: Drop the type filter from the chips**

Nothing passes `includeTypeFilter` any more. `test/library-visible-filters.test.tsx` already asserts that the chips show tags only and that clearing them leaves the type filter alone.

In `components/dashboard/shared/active-filter-chips.tsx`, replace:

```tsx
interface ActiveFilterChipsProps {
  /** Also shows the bookmark type filter, which only the library applies. */
  includeTypeFilter?: boolean;
}

/** The selected tags, and optionally the type filter, as removable chips with a control that clears them all. */
export function ActiveFilterChips({ includeTypeFilter = false }: ActiveFilterChipsProps) {
  const { t } = useTranslation();
  const selectedTags = useBookmarksStore((s) => s.selectedTags);
  const toggleTag = useBookmarksStore((s) => s.toggleTag);
  const clearTags = useBookmarksStore((s) => s.clearTags);
  const storeFilterType = useBookmarksStore((s) => s.filterType);
  const setFilterType = useBookmarksStore((s) => s.setFilterType);
  const tags = useWorkspaceStore((s) => s.tags);
```

with:

```tsx
/** The selected tags as removable chips, with a control that clears them all. */
export function ActiveFilterChips() {
  const { t } = useTranslation();
  const selectedTags = useBookmarksStore((s) => s.selectedTags);
  const toggleTag = useBookmarksStore((s) => s.toggleTag);
  const clearTags = useBookmarksStore((s) => s.clearTags);
  const tags = useWorkspaceStore((s) => s.tags);
```

In `components/dashboard/shared/active-filter-chips.tsx`, replace:

```tsx
  const filterType = includeTypeFilter ? storeFilterType : "all";

  if (activeTags.length === 0 && filterType === "all") {
    return null;
  }

  const handleClearAll = () => {
    clearTags();
    if (includeTypeFilter) {
      setFilterType("all");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {filterType !== "all" && (
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-primary/10 text-primary">
          {filterType === "favorites" && t("bookmarksContent_favoritesOnly")}
          {filterType === "with-tags" && t("bookmarksContent_withTags")}
          {filterType === "without-tags" && t("bookmarksContent_withoutTags")}
          <button
            type="button"
            aria-label={t("activeFilterChips_removeTypeFilter")}
            onClick={() => setFilterType("all")}
            className="hover:bg-primary/20 rounded-full p-0.5"
          >
            <X className="size-3" />
          </button>
        </span>
      )}
      {activeTags.map((tag) => {
```

with:

```tsx
  if (activeTags.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {activeTags.map((tag) => {
```

In `components/dashboard/shared/active-filter-chips.tsx`, replace:

```tsx
      <button
        type="button"
        onClick={handleClearAll}
```

with:

```tsx
      <button
        type="button"
        onClick={clearTags}
```

Run: `bun test test/library-visible-filters.test.tsx test/shelves-view.test.tsx test/favorites-content.test.tsx`
Expected: PASS — 0 fail.

- [ ] **Step 2: Write the failing test for the unused copy**

In `test/shelves-copy.test.ts`, replace:

```ts
for (const locale of ["en", "zh_CN"]) {
  test(`${locale} has every plain string`, () => {
```

with:

```ts
/** Copy of the old header, of the two page title blocks and of the type-filter chip. No component reads it any more. */
const REMOVED_KEYS = [
  "header_filterAll",
  "header_filterFavorites",
  "header_filterWithTags",
  "header_filterWithoutTags",
  "header_titleBookmarks",
  "header_filterBy",
  "header_clearFilter",
  "header_viewSmallCards",
  "header_viewLargeCards",
  "bookmarksContent_filtered",
  "bookmarksContent_favoritesOnly",
  "bookmarksContent_withTags",
  "bookmarksContent_withoutTags",
  "activeFilterChips_removeTypeFilter",
  "favoritesContent_title",
  "favoritesContent_count_one",
  "favoritesContent_count_other",
  "favoritesContent_markedAsFavorite",
  "favoritesContent_filtered",
];

for (const locale of ["en", "zh_CN"]) {
  test(`${locale} no longer carries the copy of the removed header, title blocks and type chip`, () => {
    const messages = readMessages(locale);
    for (const key of REMOVED_KEYS) {
      expect(messages.has(key), key).toBe(false);
    }
  });

  test(`${locale} has every plain string`, () => {
```

Run: `bun test test/shelves-copy.test.ts`
Expected: FAIL — both locales still carry the nineteen keys.

- [ ] **Step 3: Remove the unused copy**

Check first that nothing reads these keys (expected: no output):

```bash
grep -rnE "header_(filterAll|filterFavorites|filterWithTags|filterWithoutTags|titleBookmarks|filterBy|clearFilter|viewSmallCards|viewLargeCards)|bookmarksContent_(filtered|favoritesOnly|withTags|withoutTags)|activeFilterChips_removeTypeFilter|favoritesContent_(title|count_one|count_other|markedAsFavorite|filtered)" components entrypoints lib store hooks
```

Each edit below removes one run of entries and keeps the entry after it.

In `public/_locales/en/messages.json`, replace:

```json
  "header_filterAll": {
    "message": "All Bookmarks"
  },
  "header_filterFavorites": {
    "message": "Favorites Only"
  },
  "header_filterWithTags": {
    "message": "With Tags"
  },
  "header_filterWithoutTags": {
    "message": "Without Tags"
  },
  "header_titleBookmarks": {
    "message": "Bookmarks"
  },
  "header_sortBy": {
```

with:

```json
  "header_sortBy": {
```

In `public/_locales/en/messages.json`, replace:

```json
  "header_filterBy": {
    "message": "Filter by"
  },
  "header_filter": {
```

with:

```json
  "header_filter": {
```

In `public/_locales/en/messages.json`, replace:

```json
  "header_clearFilter": {
    "message": "Clear filter"
  },
  "header_addBookmark": {
```

with:

```json
  "header_addBookmark": {
```

In `public/_locales/en/messages.json`, replace:

```json
  "header_viewSmallCards": {
    "message": "Small cards"
  },
  "header_viewLargeCards": {
    "message": "Large cards"
  },
  "search_placeholderCollection": {
```

with:

```json
  "search_placeholderCollection": {
```

In `public/_locales/en/messages.json`, replace:

```json
  "bookmarksContent_filtered": {
    "message": " (filtered)"
  },
  "bookmarksContent_favoritesOnly": {
    "message": "Favorites only"
  },
  "bookmarksContent_withTags": {
    "message": "With tags"
  },
  "bookmarksContent_withoutTags": {
    "message": "Without tags"
  },
  "bookmarksContent_clearFilters": {
```

with:

```json
  "bookmarksContent_clearFilters": {
```

In `public/_locales/en/messages.json`, replace:

```json
  "activeFilterChips_removeTypeFilter": {
    "message": "Remove filter"
  },
  "activeFilterChips_removeTag": {
```

with:

```json
  "activeFilterChips_removeTag": {
```

In `public/_locales/en/messages.json`, replace:

```json
  "favoritesContent_title": {
    "message": "Favorite Bookmarks"
  },
  "favoritesContent_count_one": {
    "message": "$1 bookmark",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "favoritesContent_count_other": {
    "message": "$1 bookmarks",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "favoritesContent_markedAsFavorite": {
    "message": "marked as favorite"
  },
  "favoritesContent_emptyTitle": {
```

with:

```json
  "favoritesContent_emptyTitle": {
```

In `public/_locales/en/messages.json`, replace:

```json
  "favoritesContent_filtered": {
    "message": " (filtered)"
  },
  "favoritesContent_noMatchTitle": {
```

with:

```json
  "favoritesContent_noMatchTitle": {
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "header_filterAll": {
    "message": "全部书签"
  },
  "header_filterFavorites": {
    "message": "仅收藏"
  },
  "header_filterWithTags": {
    "message": "有标签"
  },
  "header_filterWithoutTags": {
    "message": "无标签"
  },
  "header_titleBookmarks": {
    "message": "书签"
  },
  "header_sortBy": {
```

with:

```json
  "header_sortBy": {
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "header_filterBy": {
    "message": "筛选"
  },
  "header_filter": {
```

with:

```json
  "header_filter": {
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "header_clearFilter": {
    "message": "清除筛选"
  },
  "header_addBookmark": {
```

with:

```json
  "header_addBookmark": {
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "header_viewSmallCards": {
    "message": "小卡片"
  },
  "header_viewLargeCards": {
    "message": "大卡片"
  },
  "search_placeholderCollection": {
```

with:

```json
  "search_placeholderCollection": {
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "bookmarksContent_filtered": {
    "message": "（已筛选）"
  },
  "bookmarksContent_favoritesOnly": {
    "message": "仅收藏"
  },
  "bookmarksContent_withTags": {
    "message": "有标签"
  },
  "bookmarksContent_withoutTags": {
    "message": "无标签"
  },
  "bookmarksContent_clearFilters": {
```

with:

```json
  "bookmarksContent_clearFilters": {
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "activeFilterChips_removeTypeFilter": {
    "message": "移除筛选"
  },
  "activeFilterChips_removeTag": {
```

with:

```json
  "activeFilterChips_removeTag": {
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "favoritesContent_title": {
    "message": "收藏书签"
  },
  "favoritesContent_count_one": {
    "message": "$1 个书签",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "favoritesContent_count_other": {
    "message": "$1 个书签",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "favoritesContent_markedAsFavorite": {
    "message": "已收藏"
  },
  "favoritesContent_emptyTitle": {
```

with:

```json
  "favoritesContent_emptyTitle": {
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "favoritesContent_filtered": {
    "message": "（已筛选）"
  },
  "favoritesContent_noMatchTitle": {
```

with:

```json
  "favoritesContent_noMatchTitle": {
```

Run: `bun test test/shelves-copy.test.ts`
Expected: PASS — 6 pass.

- [ ] **Step 4: Update `CLAUDE.md`**

Each edit replaces one line, or one phrase inside a long line, of the existing file. They are anchored on text Plan 1 does not touch.

In `CLAUDE.md`, replace:

```md
- **SearchBox** (`components/dashboard/search-box.tsx`) — 新标签页英雄区和集合内联搜索栏，合并了原 `HeroSection` 内联搜索与已删除的 `CollectionSearch`；Props：`collectionId?: string`（传入时按集合过滤书签结果，`undefined` 则搜全部；空字符串 `""` 代表未分类集合，同样会过滤，用 `collectionId !== undefined` 判断而非 `collectionId ?`）、`size?: "sm" | "lg"`、`className?: string`；下拉结果顺序：open tabs → bookmarks → 网页搜索回退（`runWebSearch`，`CURRENT_TAB`，详见注意事项「网页搜索回退」）
```

with:

```md
- **SearchBox** (`components/dashboard/search-box.tsx`) — 全页唯一的搜索栏，由 `DashboardTopBar` 挂载，所有路由共用；Props：`collectionId?: string`（传入时按集合过滤书签结果，`undefined` 则搜全部；空字符串 `""` 代表未分类集合，同样会过滤，用 `collectionId !== undefined` 判断而非 `collectionId ?`；顶栏只在 `/` 且选中具体收藏集时传入）、`className?: string`、`shortcut?: string`（全局搜索快捷键，传入时显示在输入框右端并取代提交按钮）、`shortcutClassName?: string`；下拉结果顺序：open tabs → bookmarks → 网页搜索回退（`runWebSearch`，`CURRENT_TAB`，详见注意事项「网页搜索回退」）
```

In `CLAUDE.md`, replace:

```md
- **ActiveFilterChips** (`components/dashboard/shared/active-filter-chips.tsx`) — 当前标签筛选的 chip 栏：每个 chip 带移除按钮，另有一键清除；`includeTypeFilter` 时还显示类型筛选（仅书签库使用）。`BookmarksContent` 与 `FavoritesContent` 共用，不要各自复制
```

with:

```md
- **ActiveFilterChips** (`components/dashboard/shared/active-filter-chips.tsx`) — 当前标签筛选的 chip 栏：每个 chip 带移除按钮，另有一键清除。类型筛选由 `BookmarksToolbar` 的分段按钮表示，不在这里。`BookmarksContent` 与 `FavoritesContent` 共用，不要各自复制
```

In `CLAUDE.md`, replace:

```md
- **BookmarkCover / BookmarkCoverPlaceholder** (`components/dashboard/bookmark-cover.tsx`) — 大卡片封面：1.91:1、`loading="lazy"`、`referrerPolicy="no-referrer"`、`alt=""`；无封面或加载失败时显示占位图（按 host 哈希取色，含 favicon 与 host，`aria-hidden`），加载失败的地址在本页面会话内不再重试
```

with:

```md
- **BookmarkCover / BookmarkCoverPlaceholder** (`components/dashboard/bookmark-cover.tsx`) — 画廊卡片的封面：1.91:1、`loading="lazy"`、`referrerPolicy="no-referrer"`、`alt=""`；无封面或加载失败时显示占位图（按 host 哈希取色，含 favicon 与 host，`aria-hidden`），加载失败的地址在本页面会话内不再重试
- **BookmarkCard** (`components/dashboard/bookmark-card/`) — 书签卡片的三种变体：`variant` 取 `grid`（卡片）、`list`（列表行）、`gallery`（画廊）；`compact` 是关闭「网址与标签」后的 48px 单行卡片。多选角标 `SelectionBadge` 是卡片的直接子元素，任何状态下都不替换站点图标。状态样式只在 `card-state.ts` 的 `cardStateClassName` 里计算，选择逻辑在 `useCardSelection`，三种变体共用的标签、操作与菜单在 `use-bookmark-card.tsx`。卡片内的交互元素带 `data-no-drag`。悬停操作（收藏、复制链接、`⋯`）在多选期间不渲染，此时用右键菜单
- **DashboardFrame / DashboardTopBar / BookmarksToolbar** (`components/dashboard/dashboard-frame.tsx`、`top-bar.tsx`、`bookmarks-toolbar.tsx`) — `DashboardFrame` 是侧栏右边的全部内容：顶栏、工具栏、路由页面（`<Outlet />`）和 `TabsRail`。顶栏所有路由共用（标题、数量、`SearchBox`、时间、添加、右栏开关）；工具栏只在 `/` 和 `/favorites` 渲染（类型筛选、排序、卡片/列表/画廊、`DisplayOptions`）。书签列表页用 `useContentSummaryStore.setVisibleCount` 把筛选后的书签数报给顶栏，卸载时置回 `null`
- **CollectionIcon** (`components/dashboard/shared/collection-icon.tsx`) — 按收藏集存储的图标名渲染图标；新代码用它，不要再复制 `ICON_MAP`
```

In `CLAUDE.md`, replace:

```md
`tag-tree-expanded`（已展开标签 ID 列表 `string[]`，仅本机，不同步）、
```

with:

```md
`tag-tree-expanded`（已展开标签 ID 列表 `string[]`，仅本机，不同步）、`content-display-prefs`（内容区显示偏好 `{ previewRows, showCardMeta, showQuickAccess }`，仅本机）、`collapsed-collections`（折叠的书架，收藏集 ID 列表 `string[]`，仅本机）、`tabs-rail-open`（右栏是否展开，`boolean`，仅本机）、
```

In `CLAUDE.md`, replace:

```md
- `components/dashboard/groups-panel/` — `GroupsPanel`
```

with:

```md
- `components/dashboard/groups-panel/` — `GroupsPanel`
- `components/dashboard/content/` — `BookmarksContent`
- `components/dashboard/bookmark-card/` — `BookmarkCard`
```

In `CLAUDE.md`, replace:

```md
`viewMode` 取值 `grid`（小卡片，默认）与 `gallery`（大卡片，带封面）；旧版本存的 `list` 按未知值回退为 `grid`。
```

with:

```md
`viewMode` 取值 `grid`（卡片，默认）、`list`（列表）与 `gallery`（画廊，带封面）；不认识 `list` 的旧版扩展读到它时按未知值回退为 `grid`。
```

In `CLAUDE.md`, replace:

```md
提供视图顺序（含折叠分组）与屏幕顺序（不含折叠分组）
```

with:

```md
提供视图顺序（视图里的全部书签，含折叠书架里的和预览之外的）与屏幕顺序（只含渲染出来的卡片）
```

In `CLAUDE.md`, replace:

```md
卡片悬停时 favicon 位置显示复选框；
```

with:

```md
卡片悬停时显示多选角标（卡片和画廊在左上角，列表在行首），站点图标不被替换；
```

In `CLAUDE.md`, replace:

```md
- **定位书签与深链**：`revealBookmark(id)`（`lib/reveal-bookmark.ts`）切到书签所在工作区与集合、清空标签/筛选/搜索并高亮；新标签页支持 `#/?highlight=<id>`（`useHighlightDeepLink`），处理后移除参数（空值也会消耗）。
```

with:

```md
- **定位书签与深链**：`revealBookmark(id)`（`lib/reveal-bookmark.ts`）切到书签所在工作区与集合、清空标签/筛选/搜索并高亮；新标签页支持 `#/?highlight=<id>`（`useHighlightDeepLink`），处理后移除参数（空值也会消耗）。
- **书架视图**（`components/dashboard/content/`、`lib/shelf-rows.ts`）：`/` 选中「全部书签」时每个收藏集是一段书架，默认全部展开并只显示预览：卡片视图 `cols × 预览行数` 格，超出时最后一格是「还有 N 个」；列表每个预览行算 3 条；画廊的行数减半；超出时在下方显示「显示其余 N 个」。虚拟行由纯函数 `buildShelfRows` 算出，同时给出 `viewOrder` 与 `onScreenOrder`；列数由滚动区宽度按 `columnsForWidth` 计算（`useElementWidth`），不按视口断点。有类型、标签或搜索筛选时，没有匹配的书架整段不渲染。当前书架的标题行用 `rangeExtractor`（`lib/virtual-range.ts`）保持渲染并 `position: sticky`；行的上下留白算在行内（`row-metrics.ts`），不用 virtualizer 的 `paddingStart`，否则吸顶标题的自然位置会差出这段留白。拖拽经过收藏集时只有 `ShelfHighlight` 一个元素读取拖拽 context 并重渲染，行和卡片都不读；定位用的 `translateY` 与 droppable 仍必须在不同元素上（见 `DroppableBand` 的注释）。被定位的书签没有卡片时（书架折叠或在预览之外），视图展开那一段。组件测试里 `installMeasuredVirtualizer` 让每行量得 40px：happy-dom 下行高全为 0 时，行一多 virtualizer 会漏掉开头的行
- **本机显示偏好**（`lib/display-preferences.ts`、`store/settings-store.ts`）：`kv["content-display-prefs"]`（`previewRows: 2 | 4 | 0`，`0` 表示全部；`showCardMeta`；`showQuickAccess`）、`kv["collapsed-collections"]`（未分类书架的 id 是 `"uncategorized"`）、`kv["tabs-rail-open"]`。三项都不同步，由 `useSettingsStore.hydrate()` 读入，未知取值回退默认值；`BookmarksContent` 用 `pruneCollapsedCollections` 丢弃已不存在的收藏集 id。「展开全部」的书架只存在组件内存里，刷新后回到预览
- **常用栏与赞助卡片**（`components/dashboard/content/quick-access.tsx`、`sponsored-card.tsx`）：只在 `/`、选中「全部书签」、没有筛选且显示选项开启时出现。磁贴是当前工作区的收藏书签，按当前排序取一行能放下的数量，不参与多选与拖拽。赞助卡片取 `useAdsStore.homepageAds` 中的一条，每次页面加载抽一次（模块级种子），点击在当前标签页打开，与原来的 `AdBanner` 相同；`BookmarksContent` 挂载时调 `ensureFresh()`
```

- [ ] **Step 5: Update `ARCHITECTURE.md`**

In `ARCHITECTURE.md`, replace:

```md
│       ├── search-box.tsx      # 统一搜索栏（新标签页英雄区 + 集合内联）；open tabs / 书签 / 网页搜索三段下拉（网页搜索经 runWebSearch 在当前标签页交给浏览器默认搜索引擎）；size="sm|lg"；collectionId 过滤
│       ├── hero-section.tsx    # 新标签页英雄区：时钟 + SearchBox（lg）+ AdBanner
│       ├── content.tsx         # / 路由：书签小卡片/大卡片；全部书签视图（无筛选时）顶部渲染 HeroSection（SearchBox lg）；集合视图内嵌 SearchBox（sm）
│       ├── header.tsx          # 顶部搜索/过滤栏
```

with:

```md
│       ├── search-box.tsx      # 全页唯一的搜索栏（挂在顶栏）；open tabs / 书签 / 网页搜索三段下拉（网页搜索经 runWebSearch 在当前标签页交给浏览器默认搜索引擎）；collectionId 过滤；shortcut 提示
│       ├── dashboard-frame.tsx # 侧栏右边的框架：DashboardTopBar + BookmarksToolbar + <Outlet /> + TabsRail
│       ├── top-bar.tsx         # 顶栏（所有路由）：标题与数量、SearchBox、时间、添加、主题、语言、GitHub、右栏开关
│       ├── bookmarks-toolbar.tsx # 工具栏（仅 / 和 /favorites）：类型筛选、排序、卡片/列表/画廊、显示选项
│       ├── display-options.tsx # 显示选项 Popover：预览行数、网址与标签、常用栏（本机偏好）
│       ├── content/            # / 路由：书架视图
│       │   ├── index.tsx       # BookmarksContent：由 buildShelfRows 的行驱动虚拟列表；吸顶的书架标题
│       │   ├── shelf-header.tsx # 书架标题：折叠箭头、三态复选框（CollectionSelectionCheckbox）、⋯ 菜单
│       │   ├── droppable-band.tsx # 一行落点（DroppableBand）与落点 id（bandDropId / bandCollectionKey）
│       │   ├── draggable-bookmark-card.tsx # 可拖拽的书签卡片
│       │   ├── shelf-highlight.tsx # 拖拽经过时的整段书架高亮（唯一读取拖拽 context 的元素）
│       │   ├── quick-access.tsx # 常用栏：收藏书签磁贴
│       │   ├── sponsored-card.tsx # 赞助卡片（homepageAds 中的一条）
│       │   └── row-metrics.ts  # 滚动区留白、行高估算、常用栏容量、整段高亮的位置
```

In `ARCHITECTURE.md`, replace:

```md
│       ├── tabs-rail.tsx       # 最右侧标签页快速预览轨道
```

with:

```md
│       ├── tabs-rail.tsx       # 最右侧打开的标签页面板（248px，由顶栏开关收起）；TabsRail、RailTabRow
```

In `ARCHITECTURE.md`, replace:

```md
│       ├── bookmark-card.tsx   # 书签小卡片与大卡片（大卡片带封面）
│       ├── bookmark-cover.tsx  # 大卡片封面与占位图
│       ├── favorites-content.tsx
```

with:

```md
│       ├── bookmark-card/      # 书签卡片
│       │   ├── index.tsx       # BookmarkCard：variant = grid（卡片）/ list（列表行）/ gallery（画廊）
│       │   ├── grid-card.tsx、list-card.tsx、gallery-card.tsx # 三种变体
│       │   ├── use-bookmark-card.tsx # 三种变体共用的标签、操作与菜单
│       │   ├── card-state.ts   # 状态样式（cardStateClassName）与选择逻辑（useCardSelection）
│       │   └── selection-badge.tsx、hover-actions.tsx、inline-tags.tsx、card-status.tsx # 多选角标、悬停操作、#标签、备注与收藏标记
│       ├── bookmark-cover.tsx  # 画廊卡片的封面与占位图
│       ├── favorites-content.tsx # /favorites：与书签库共用卡片、三种布局和多选；不虚拟化
```

In `ARCHITECTURE.md`, replace:

```md
│   ├── settings-store.ts   # 书签视图偏好（viewMode/sortBy）：本机 kv["bookmark-view-prefs"] + 经 /preferences 跨设备同步
```

with:

```md
│   ├── settings-store.ts   # 书签视图偏好（viewMode/sortBy）：本机 kv["bookmark-view-prefs"] + 经 /preferences 跨设备同步；本机显示偏好（display、collapsedCollectionIds、tabsRailOpen），不同步
│   ├── content-summary-store.ts # 当前页面报给顶栏的筛选后书签数（仅内存）
```

In `ARCHITECTURE.md`, replace:

```md
│   ├── view-preferences.ts # 书签视图偏好：类型、校验、本机 kv 与 /preferences 读写、updatedAt 先后判定
```

with:

```md
│   ├── view-preferences.ts # 书签视图偏好：类型、校验、本机 kv 与 /preferences 读写、updatedAt 先后判定
│   ├── display-preferences.ts # 本机显示偏好：kv["content-display-prefs"] / ["collapsed-collections"] / ["tabs-rail-open"] 的校验与读写
│   ├── shelf-rows.ts       # 书架视图的行模型：列数、预览容量、buildShelfRows（行、viewOrder、onScreenOrder）
│   ├── virtual-range.ts    # 虚拟列表的 rangeExtractor：吸顶行与固定渲染的行
│   ├── bookmark-display.ts # 常用栏名称、列表日期
│   ├── route-titles.ts     # 路由标题的 message key；哪些路由是书签列表
```

In `ARCHITECTURE.md`, replace:

```md
commands（保存快捷键）
```

with:

```md
commands（保存与全局搜索快捷键）
```

In `ARCHITECTURE.md`, replace:

```md
│   ├── use-highlight-deep-link.ts       # 处理 #/?highlight=<id> 深链
```

with:

```md
│   ├── use-highlight-deep-link.ts       # 处理 #/?highlight=<id> 深链
│   ├── use-element-width.ts   # 元素宽度（ResizeObserver）；书架视图与收藏页按它算列数
```

In `ARCHITECTURE.md`, replace:

```md
| `/` | `BookmarksContent` | 书签主界面（grid/gallery）；顶部搜索栏（书签 + open tabs + 浏览器默认搜索引擎回退）；支持 `?highlight=<bookmarkId>` 深链（`useHighlightDeepLink`） |
```

with:

```md
| `/` | `BookmarksContent` | 书签主界面：书架视图（每个收藏集一段，带预览），卡片/列表/画廊三种布局；支持 `?highlight=<bookmarkId>` 深链（`useHighlightDeepLink`） |
```

In `ARCHITECTURE.md`, replace:

```md
| `/favorites` | `FavoritesContent` | 收藏夹 |
```

with:

```md
| `/favorites` | `FavoritesContent` | 收藏页：与书签主界面共用卡片、布局和多选 |
```

In `ARCHITECTURE.md`, replace:

```md
│ 52px │ 240px    │   flex-1               │ 240px    │
```

with:

```md
│ 52px │ 240px    │   flex-1               │ 248px    │
```

In `ARCHITECTURE.md`, replace:

```md
- 内容区：响应路由
- `TabsRail`：右侧，当前标签页快速浏览（仅桌面端 lg+）
```

with:

```md
- 内容区与右栏由 `DashboardFrame` 组合，底色 `--canvas`，没有外框，列之间只有 1px 分隔线
- 内容区：顶栏（56px，所有路由）、工具栏（40px，仅 `/` 与 `/favorites`）和路由页面；只有路由页面滚动
- `TabsRail`：右侧，打开的标签页（仅桌面端 lg+）；可由顶栏开关收起，状态存 `kv["tabs-rail-open"]`
```

- [ ] **Step 6: Run everything**

Run: `bun test`
Expected: PASS — 0 fail. On a branch with Plan 1 the dry run counted 1033 tests in 144 files (855 tests in 126 files before this plan).

Run: `bun run compile`
Expected: PASS — no output from `tsc`.

Run: `bun run build`
Expected: PASS — the build ends by listing the files under `.output/chrome-mv3`.

- [ ] **Step 7: Check in the browser**

Automated tests run without layout, so widths, sticky positioning, container queries and real drags are only checked here. Load `.output/chrome-mv3` in Chrome (`chrome://extensions` → Load unpacked) and open a new tab at 1440×900.

1. The page shows the top bar, the toolbar, the quick-access row (with at least one favourite) and at least two shelves. No frame surrounds the centre column or the rail; one line separates the columns.
2. In light and dark mode, cards, list and gallery have no nested borders and no text overflows. The toolbar's three layout buttons switch between them; the choice survives a reload.
3. Hovering a card shows the badge at its top-left corner and leaves the site icon alone. After one card is selected every card shows an empty circle, and the hover actions are gone until the selection is cleared.
4. Narrow the window: under 760px of centre width the clock, the "Add" label and the shortcut hint hide and the side padding shrinks; in the list, the host column hides under 720px of scroll width and the date under 560px.
5. A shelf with more bookmarks than its preview ends in "N more" (cards) or "Show N more" (list, gallery). Showing all, scrolling down and choosing "Show less" brings the shelf's header back to the top of the scroll area.
6. Scrolling through a long shelf keeps its header stuck to the top until the next shelf's header replaces it.
7. Collapse a shelf, open another new tab: it is still collapsed. Change the preview to 4 rows and to "All" in the display options: every shelf follows, and the setting survives a reload.
8. Dragging still works as before: hold a card for a moment and drop it on another shelf, on a sidebar collection, and drag a tab from the rail onto a shelf. While the pointer is over a shelf the whole shelf is tinted, header included, and the tint sits behind the cards.
9. The rail's switch in the top bar hides and shows the rail, and the state survives a reload. Each tab is one line; the current tab has a green dot; with two windows the window menu switches between them.
10. `/favorites`, `/archive`, `/trash`, `/tabs` and a tab group's page show their title in the top bar; only Favorites has the toolbar. Press the search shortcut on each of them: the top bar's search box takes the focus.
11. Switch the language in the top bar: the titles, the toolbar, the shelf buttons and the rail change language, and the list dates follow.

- [ ] **Step 8: Commit**

```bash
git add components/dashboard/shared/active-filter-chips.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/shelves-copy.test.ts CLAUDE.md ARCHITECTURE.md
git commit -m "docs: describe the shelves view; remove the copy and the chip it replaced"
```


---

## Self-Review

**Spec coverage**

| Spec section | Tasks |
|---|---|
| 6.1 frame and scroll-area padding | 12, 14, 17, 19 |
| 6.2 top bar | 15, mounted in 19 |
| 6.3 toolbar, display options, tag chips as the first row | 16, 14, 20 |
| 6.4 quick-access row and sponsored card | 5, 12, 13, 14 |
| 6.5 shelves | 6, 11, 12, 14 |
| 6.6 single collection and the Favorites page | 14, 17 |
| 6.7 three views and the cards | 5, 8, 9, 10 |
| 6.8 selection badge and the two orders | 6, 8, 9, 10, 14 |
| 6.12 rail: width, single-line rows, copy, switch | 18, 19 |
| 6.15 tokens and the 120ms transitions | 1 and the components |
| 7 state and storage | 3, 4 |
| 8 virtual list: row model, whole-shelf highlight, sticky header, re-render rules | 6, 7, 12, 14 |
| 11 accessibility and copy | 2, 8, 11, 15, 16 |
| 12 tests | each task; Task 20 runs `bun test`, `bun run compile`, `bun run build` and lists the manual checks |

Left to Plan 3, as spec section 13 splits the work: the new drag activation and multi-drag, the drop policy and pointer label, the new drag preview, the sidebar's Favorites, Archive and Trash drop targets, the landing highlight, the unified notice with undo, the batch restore actions, the rail's "already saved" mark and drag hint, the card menu's "Move to…", draggable Favorites cards, pinning the dragged card's row (the range extractor already takes a pinned list), and hiding the hover actions of other cards while a drag is under way.

**Where the plan reads the spec differently**

1. Section 11 asks for one `section` per shelf. A shelf's rows are separate, absolutely positioned rows of the virtual list, so no element can wrap them. The shelf's name is an `h2` and the collapse arrow carries `aria-expanded`.
2. Section 6.5 shows a shelf's checkbox and `⋯` menu while the pointer is anywhere in the shelf. For the same reason they follow the header's own hover and focus, and show during a selection.
3. The hover actions are not rendered during a selection (the spec says hidden), so the `⋯` menu is unreachable then and the right-click menu takes over. The existing test of that case was changed accordingly.
4. A search query in the store counts as a filter, like the type and tag filters: shelves without a match and the quick-access row are hidden.
5. With no bookmark at all in "All bookmarks", the view shows the existing empty state instead of a list of empty shelves.
6. Collapsed collection ids are pruned when `BookmarksContent` mounts, not when the settings store hydrates: the collections are not loaded yet at that point.
7. Revealing a bookmark in a collapsed shelf un-collapses the shelf for good; revealing one beyond a preview shows the whole shelf until the page reloads.
8. The rail's footer ("N tabs open · M windows") is gone: the count sits in the header and Plan 3 puts the drag hint at the bottom. A tab's host is in the row's native tooltip.
9. Below 760px the "Add" button keeps its icon and hides its label, together with the clock and the shortcut hint.
10. The sponsored card is a link (`<a href>`), so it opens in the same tab like the old banner and also answers to middle-click.

**Placeholder scan.** Every step has its code, its command and the expected result. No step refers to another task for its content.

**Type consistency.** `BookmarkViewMode` (`grid` | `list` | `gallery`), `PreviewRows` (`2 | 4 | 0`) and `ContentDisplayPrefs` are defined once (Tasks 3 and 4) and imported everywhere else. `ShelfRow` and its member interfaces come from `lib/shelf-rows.ts`; `rowPaddingBottom`, `estimateRowHeight` and `shelfBandRect` take them as written in Task 12 and are called that way in Task 14. `BookmarkCard`'s props are the same in Tasks 9, 10, 14 and 17. `RailTab` and `RailTabRow` match between Task 18's test and code. The data attributes the tests read (`data-bookmark-id`, `data-selection-badge`, `data-hover-actions`, `data-card-host`, `data-card-date`, `data-shelf`, `data-shelf-header`, `data-shelf-more`, `data-shelf-highlight`, `data-row-type`, `data-content-scroll`, `data-quick-access-id`, `data-sponsored-card`, `data-topbar-count`, `data-topbar-clock`, `data-search-shortcut`, `data-bookmarks-toolbar`, `data-favorites-grid`, `data-rail-tab`, `data-rail-tab-status`, `data-tabs-rail`, `data-dashboard-frame`) are set by the code of the same task or an earlier one.

**Dry run.** A script applied this document to a copy of the repository at `HEAD` that already held Plan 1's code changes. It did only what the steps say: it wrote 53 files from the "Create" and "Replace the contents" blocks, made 98 "replace" edits, each of which matched its old text exactly once, deleted 6 files, and executed all 65 `Run:` lines (22 expected to fail, 43 expected to pass). All 222 operations gave the stated result, and the run was repeated from a clean copy after the last change to this document. At the end `bun test` reported 1033 pass and 0 fail in 144 files (855 pass in 126 files before this plan), `bun run compile` printed nothing, and `bun run build` finished; the built CSS contains `@container content (width>=720px)`, `@container content (width>=560px)` and `@container topbar (width>=760px)`. Plan 1's two documentation edits were not in that copy, so Task 20's twenty `CLAUDE.md` and `ARCHITECTURE.md` edits were also applied to copies that had them: each matched once.

The dry run shows nothing that needs layout or a real browser. happy-dom has no layout: the column counts were tested with a stubbed width and the rows with a fixed height of 40px, and nobody has seen the sticky header, the container queries taking effect, the transitions, the hover and focus styles, dark mode or the frame's proportions. No extension was loaded: the `chrome.*` calls were faked, and real drags, the ads API, the search shortcut and the Firefox build were not exercised. Step 7 of Task 20 is the check for all of that.
