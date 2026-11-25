# Sidebar Tag Cloud and Pinned Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the sidebar's tags as a compact, usage-ordered tag cloud with in-place child tags, and keep the four navigation rows (Open Tabs & Groups, Favorites, Archive, Trash) pinned below the scrolling lists.

**Architecture:** Pure helpers in `lib/tag-cloud.ts` decide the order and the top-level cap. `TagCloudChip` replaces `TagTreeRow` and keeps its context menu; `SidebarTagsSection` renders nested wrapping groups with the existing expansion hook. For navigation, `SidebarBody` splits the sidebar into a scrolling region and a pinned region, `SidebarNav` holds the four rows, and `useSettledHeight` measures the floating quota and sync overlay so the pinned region reserves exactly its collapsed height. A `short` Tailwind variant unpins the rows when the window is under 640px tall.

**Tech Stack:** TypeScript, React 19, Zustand, Tailwind CSS v4, Radix UI (context menu, tooltip), react-router-dom, Bun tests with happy-dom.

**Spec:** [2026-11-25-dashboard-shelves-and-drag-design.md](../specs/2026-11-25-dashboard-shelves-and-drag-design.md), sections 6.13 and 6.14. This is plan 1 of 3 (spec section 13) and does not depend on the other two.

**Status:** Not started. Work on a new branch from `main` (suggested name `feat/sidebar-tag-cloud`). Commit after each task. Do not push.

## Global Constraints

From the spec:

- Only the expanded content of the tag section changes. The section header (clear, search, cleanup unused tags, new tag), its default collapsed state, every dialog, and how counts are computed stay as they are.
- A chip is `#`, the name, and the count, in the tag's own colour classes. A selected chip uses `bg-primary text-primary-foreground`, as today.
- Every level is ordered by usage count, highest first; equal counts sort by name. The usage count is the number already shown on the chip (active workspace, descendants rolled up).
- Top-level tags are capped at **12**. The rest sit behind a text button "还有 N 个" / "N more". Showing all lasts only for the current page. There is no cap while searching, and no cap while a selected tag or its top-level ancestor falls outside the first 12.
- A tag with children has an expand arrow at the right end of its chip. The arrow is its own button and never toggles the filter. Expanded children form a nested cloud on the lines below the chip, indented **9px**, with a vertical line in the parent tag's colour.
- Expansion keeps using `useTagTreeExpansion` and `kv["tag-tree-expanded"]`.
- The context menu items do not change: new child, move, merge, rename, colour, delete.
- All four navigation rows are pinned as one group below the scrolling lists. Rows are **32px** tall; a 1px separator sits between the lists and the rows. Icons, labels, links and the active state do not change.
- The quota card and sync status stay in the floating overlay at the bottom. The pinned region reserves the overlay's measured collapsed height. While the pointer is on the quota card the measurement is held, so the expanded card covers the rows and does not push them. The overlay's top gradient shrinks to **16px**.
- When the window is under **640px** tall, the rows are not pinned: they scroll at the end of the lists as today. This is done with a CSS height media query only; the rows exist once in the DOM.

From `CLAUDE.md`:

- Use bun for everything. Tests run with `bun test test/<file>`; type check with `bun run compile`.
- Strict TypeScript. Never use `any`. Avoid type assertions (`as`, `!`). Always use curly braces for `if`. Prefer `interface` for object shapes.
- Named exports for new components. Event handlers are named `handle…`.
- Zustand: one fine-grained selector per value; never destructure a store; never derive (filter, sort, map) inside a selector. Derived data in render goes through `useMemo`.
- Callbacks passed to a `React.memo` component must be wrapped in `useCallback`.
- Read text only through `useTranslation().t`. Every new string goes into both `public/_locales/en/messages.json` and `public/_locales/zh_CN/messages.json`, with keys shaped `[module]_[description]`.
- Do not create new markdown files. Do not replace smart quotes with straight quotes.

In component tests the translation function is stubbed: `t("key")` returns `"key"`, and `t("key", ["a"])` returns `"key[a]"`.

---

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `lib/tag-cloud.ts` | Create | Pure helpers: order sibling tags by usage, find a tag's top-level ancestor, cut the top-level list at the cap, pick a tag's text colour class |
| `test/tag-cloud.test.ts` | Create | Unit tests for the helpers |
| `components/dashboard/sidebar/tag-cloud-chip.tsx` | Create | One tag in the cloud: select button, optional expand button, context menu, tooltip |
| `test/tag-cloud-chip.test.tsx` | Create | Component tests for the chip |
| `components/dashboard/sidebar/tags-section.tsx` | Modify | Render the cloud instead of the tree rows |
| `components/dashboard/sidebar/tag-tree-row.tsx` | Delete | Replaced by `tag-cloud-chip.tsx` |
| `test/sidebar-tag-cloud.test.tsx` | Create | Section tests: order, nesting, cap |
| `hooks/use-settled-height.ts` | Create | Track an element's height, holding the last value on request |
| `test/use-settled-height.test.tsx` | Create | Hook tests |
| `components/dashboard/sidebar/sidebar-nav.tsx` | Create | The four navigation rows |
| `components/dashboard/sidebar/sidebar-body.tsx` | Create | Scrolling lists plus the pinned region |
| `test/sidebar-pinned-nav.test.tsx` | Create | Tests for `SidebarNav` and `SidebarBody` |
| `components/dashboard/sidebar/index.tsx` | Modify | Use `SidebarBody` and `SidebarNav`; measure the overlay |
| `assets/globals.css` | Modify | `short` custom variant |
| `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json` | Modify | Three new keys |
| `ARCHITECTURE.md`, `CLAUDE.md` | Modify | Describe the new files and behaviour |

`test/sidebar-tags-section.test.tsx` and `test/sidebar-tag-menu.test.tsx` already cover counts, selection, search, expansion persistence and the context menu through `[data-tag-id]`, `[data-tag-count]` and the `tagTree_expandTag[…]` labels. The chip keeps all of those, so both files must pass unchanged.

---

### Task 1: Tag cloud ordering and top-level cap

**Files:**
- Create: `lib/tag-cloud.ts`
- Test: `test/tag-cloud.test.ts`

**Interfaces:**
- Consumes: `TagTree` and `tagAncestors(tree, id): string[]` (root-to-parent order) from `@/lib/tag-tree`.
- Produces:
  - `TAG_CLOUD_ROOT_LIMIT: 12`
  - `orderTagsByUsage(tree: TagTree, ids: readonly string[], counts: ReadonlyMap<string, number>): string[]`
  - `rootTagId(tree: TagTree, id: string): string`
  - `interface RootTagWindow { visibleIds: string[]; hiddenCount: number }`
  - `interface RootTagWindowOptions { showAll: boolean; mustShowIds: readonly string[] }`
  - `visibleRootTags(orderedRootIds: readonly string[], options: RootTagWindowOptions): RootTagWindow`
  - `tagTextClass(color: string): string`

- [ ] **Step 1: Write the failing tests**

Create `test/tag-cloud.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { buildTagTree } from "@/lib/tag-tree";
import {
  TAG_CLOUD_ROOT_LIMIT,
  orderTagsByUsage,
  rootTagId,
  tagTextClass,
  visibleRootTags,
} from "@/lib/tag-cloud";
import { makeTag, makeTagChain } from "./helpers/library-fixtures";

describe("orderTagsByUsage", () => {
  const tree = buildTagTree(
    [makeTag("go", "Go"), makeTag("design", "Design"), makeTag("frontend", "Frontend")],
    "en",
  );

  test("puts the most used tag first", () => {
    const counts = new Map([["go", 1], ["design", 0], ["frontend", 3]]);
    expect(orderTagsByUsage(tree, tree.roots, counts)).toEqual(["frontend", "go", "design"]);
  });

  test("breaks ties by name, then by id", () => {
    const counts = new Map([["go", 2], ["design", 2], ["frontend", 2]]);
    expect(orderTagsByUsage(tree, ["go", "frontend", "design"], counts)).toEqual(["design", "frontend", "go"]);

    const twins = buildTagTree([makeTag("b", "Same"), makeTag("a", "Same")], "en");
    expect(orderTagsByUsage(twins, ["b", "a"], new Map())).toEqual(["a", "b"]);
  });

  test("treats a missing count as zero and leaves its input alone", () => {
    const ids = ["go", "frontend"];
    expect(orderTagsByUsage(tree, ids, new Map([["frontend", 1]]))).toEqual(["frontend", "go"]);
    expect(ids).toEqual(["go", "frontend"]);
  });
});

describe("rootTagId", () => {
  const tree = buildTagTree([...makeTagChain(["a", "b", "c"]), makeTag("solo", "Solo")], "en");

  test("walks up to the top-level tag", () => {
    expect(rootTagId(tree, "c")).toBe("a");
    expect(rootTagId(tree, "b")).toBe("a");
  });

  test("returns the tag itself when it is top-level or unknown", () => {
    expect(rootTagId(tree, "solo")).toBe("solo");
    expect(rootTagId(tree, "missing")).toBe("missing");
  });
});

describe("visibleRootTags", () => {
  const ids = Array.from({ length: 15 }, (_, index) => `t${index + 1}`);

  test("the cap is twelve", () => {
    expect(TAG_CLOUD_ROOT_LIMIT).toBe(12);
  });

  test("shows everything when the tags fit the cap", () => {
    expect(visibleRootTags(ids.slice(0, 12), { showAll: false, mustShowIds: [] })).toEqual({
      visibleIds: ids.slice(0, 12),
      hiddenCount: 0,
    });
  });

  test("cuts the list at the cap and counts the rest", () => {
    expect(visibleRootTags(ids, { showAll: false, mustShowIds: [] })).toEqual({
      visibleIds: ids.slice(0, 12),
      hiddenCount: 3,
    });
  });

  test("shows everything on request", () => {
    expect(visibleRootTags(ids, { showAll: true, mustShowIds: [] })).toEqual({ visibleIds: ids, hiddenCount: 0 });
  });

  test("shows everything when a tag that must stay visible would be cut off", () => {
    expect(visibleRootTags(ids, { showAll: false, mustShowIds: ["t14"] })).toEqual({
      visibleIds: ids,
      hiddenCount: 0,
    });
  });

  test("keeps the cut when the tags that must stay visible are already in view", () => {
    expect(visibleRootTags(ids, { showAll: false, mustShowIds: ["t2", "unknown"] })).toEqual({
      visibleIds: ids.slice(0, 12),
      hiddenCount: 3,
    });
  });
});

describe("tagTextClass", () => {
  test("picks the text colour out of a tag's classes", () => {
    expect(tagTextClass("bg-blue-500/10 text-blue-500")).toBe("text-blue-500");
  });

  test("falls back to the muted text colour", () => {
    expect(tagTextClass("blue")).toBe("text-muted-foreground");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/tag-cloud.test.ts`
Expected: FAIL. Bun reports that it cannot find module `@/lib/tag-cloud`.

- [ ] **Step 3: Write the implementation**

Create `lib/tag-cloud.ts`:

```ts
import { tagAncestors, type TagTree } from "@/lib/tag-tree";

/** How many top-level tags the sidebar cloud shows before folding the rest behind "N more". */
export const TAG_CLOUD_ROOT_LIMIT = 12;

/** Sibling tags, most used first. Equal counts sort by name in the tree's locale, then by id. */
export function orderTagsByUsage(
  tree: TagTree,
  ids: readonly string[],
  counts: ReadonlyMap<string, number>,
): string[] {
  const collator = new Intl.Collator(tree.locale, { sensitivity: "base" });
  return [...ids].sort((a, b) => {
    const byCount = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
    if (byCount !== 0) {
      return byCount;
    }
    const byName = collator.compare(tree.tagsById.get(a)?.name ?? "", tree.tagsById.get(b)?.name ?? "");
    if (byName !== 0) {
      return byName;
    }
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/** The top-level ancestor of a tag, or the tag itself when it has none. */
export function rootTagId(tree: TagTree, id: string): string {
  return tagAncestors(tree, id)[0] ?? id;
}

export interface RootTagWindow {
  visibleIds: string[];
  hiddenCount: number;
}

export interface RootTagWindowOptions {
  /** The user asked for every tag, or is searching. */
  showAll: boolean;
  /** Top-level tags that may not be cut off, e.g. the roots of the selected tags. */
  mustShowIds: readonly string[];
}

/** The top-level tags to show, already ordered, and how many are folded away. */
export function visibleRootTags(orderedRootIds: readonly string[], options: RootTagWindowOptions): RootTagWindow {
  if (options.showAll || orderedRootIds.length <= TAG_CLOUD_ROOT_LIMIT) {
    return { visibleIds: [...orderedRootIds], hiddenCount: 0 };
  }
  const cutOff = new Set(orderedRootIds.slice(TAG_CLOUD_ROOT_LIMIT));
  if (options.mustShowIds.some((id) => cutOff.has(id))) {
    return { visibleIds: [...orderedRootIds], hiddenCount: 0 };
  }
  return { visibleIds: orderedRootIds.slice(0, TAG_CLOUD_ROOT_LIMIT), hiddenCount: cutOff.size };
}

/** The text colour class among a tag's colour classes, e.g. "text-blue-500". */
export function tagTextClass(color: string): string {
  return color.split(" ").find((part) => part.startsWith("text-")) ?? "text-muted-foreground";
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test test/tag-cloud.test.ts`
Expected: PASS, 13 tests.

- [ ] **Step 5: Commit**

```bash
git add lib/tag-cloud.ts test/tag-cloud.test.ts
git commit -m "feat(tags): order sidebar tags by usage and cap the top level"
```

---

### Task 2: `TagCloudChip`

**Files:**
- Create: `components/dashboard/sidebar/tag-cloud-chip.tsx`
- Test: `test/tag-cloud-chip.test.tsx`

**Interfaces:**
- Consumes: `Tag` from `@/lib/types`; `TAG_COLORS` from `@/store/workspace-store`; the existing message keys `tagTree_expandTag`, `tagTree_collapseTag`, `tagMenu_newChild`, `tagMenu_move`, `tagMenu_merge`, `tagMenu_rename`, `tagMenu_color`, `tagMenu_delete`, `tagDialog_colorOption`, `sidebar_tagRightClickHint`.
- Produces: `TagCloudChip` (a `React.memo` component) and `TagCloudChipProps`:

```ts
export interface TagCloudChipProps {
  tag: Tag;
  /** 0 for a top-level tag. */
  depth: number;
  count: number;
  selected: boolean;
  expanded: boolean;
  hasChildren: boolean;
  query: string;
  onSelect: (tagId: string) => void;
  onToggleExpand: (tagId: string) => void;
  onNewChild: (tag: Tag) => void;
  onMove: (tag: Tag) => void;
  onMerge: (tag: Tag) => void;
  onEdit: (tag: Tag) => void;
  onColorChange: (tagId: string, color: string) => void;
  onDelete: (tag: Tag) => void;
}
```

DOM contract that tests and Task 3 rely on: the outer element has `data-tag-chip="<tag id>"`; the select button has `data-tag-id="<tag id>"` and `aria-pressed`; the count sits in an element with `data-tag-count`; the expand button has `aria-expanded` and the label `tagTree_expandTag` or `tagTree_collapseTag`.

- [ ] **Step 1: Write the failing tests**

Create `test/tag-cloud-chip.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { createElement } from "react";
import { createModuleReplacer } from "./helpers/module-replacer";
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
import { makeTag } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let TagCloudChip: typeof import("@/components/dashboard/sidebar/tag-cloud-chip").TagCloudChip;
let view: RenderResult | null = null;

const frontend = makeTag("frontend", "Frontend");
const handlers = {
  onSelect: mock(() => {}),
  onToggleExpand: mock(() => {}),
  onNewChild: mock(() => {}),
  onMove: mock(() => {}),
  onMerge: mock(() => {}),
  onEdit: mock(() => {}),
  onColorChange: mock(() => {}),
  onDelete: mock(() => {}),
};

interface ChipOptions {
  depth?: number;
  count?: number;
  selected?: boolean;
  expanded?: boolean;
  hasChildren?: boolean;
  query?: string;
}

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ TagCloudChip } = await import("@/components/dashboard/sidebar/tag-cloud-chip"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  for (const handler of Object.values(handlers)) {
    handler.mockClear();
  }
});

function renderChip(options: ChipOptions = {}) {
  view = render(
    app,
    createElement(
      SidebarProvider,
      null,
      createElement(TagCloudChip, {
        tag: frontend,
        depth: options.depth ?? 0,
        count: options.count ?? 3,
        selected: options.selected ?? false,
        expanded: options.expanded ?? false,
        hasChildren: options.hasChildren ?? false,
        query: options.query ?? "",
        ...handlers,
      }),
    ),
  );
}

const chip = () => getBySelector('[data-tag-chip="frontend"]');
const selectButton = () => getBySelector('[data-tag-id="frontend"]');

describe("TagCloudChip", () => {
  test("is an inline chip showing a hash, the name and the count", () => {
    renderChip();
    expect(chip().className).toContain("inline-flex");
    expect(chip().className).not.toContain("flex-1");
    expect(selectButton().textContent).toBe("#Frontend3");
    expect(selectButton().querySelector("[data-tag-count]")?.textContent).toBe("3");
  });

  test("clicking the name selects the tag and reports the pressed state", () => {
    renderChip({ selected: true });
    expect(selectButton().getAttribute("aria-pressed")).toBe("true");
    click(selectButton());
    expect(handlers.onSelect).toHaveBeenCalledWith("frontend");
  });

  test("a tag without children has no expand button", () => {
    renderChip();
    expect(chip().querySelector("[aria-expanded]")).toBeNull();
  });

  test("the expand button toggles the children without selecting the tag", () => {
    renderChip({ hasChildren: true });
    const expand = getBySelector('[aria-label="tagTree_expandTag[Frontend]"]');
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    click(expand);
    expect(handlers.onToggleExpand).toHaveBeenCalledWith("frontend");
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });

  test("an expanded tag offers to collapse", () => {
    renderChip({ hasChildren: true, expanded: true });
    const collapse = getBySelector('[aria-label="tagTree_collapseTag[Frontend]"]');
    expect(collapse.getAttribute("aria-expanded")).toBe("true");
  });

  test("highlights the part of the name that matches the search", () => {
    renderChip({ query: "ront" });
    expect(getBySelector('[data-tag-id="frontend"] mark').textContent).toBe("ront");
  });

  test("the right-click menu keeps every tag action and blocks a sixth level", () => {
    renderChip({ depth: 4 });
    rightClick(selectButton());
    for (const key of ["tagMenu_newChild", "tagMenu_move", "tagMenu_merge", "tagMenu_rename", "tagMenu_color", "tagMenu_delete"]) {
      expect(getByText(key)).toBeTruthy();
    }
    expect(getByText("tagMenu_newChild").getAttribute("aria-disabled")).toBe("true");
    click(getByText("tagMenu_rename"));
    expect(handlers.onEdit).toHaveBeenCalledWith(frontend);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/tag-cloud-chip.test.tsx`
Expected: FAIL. Bun reports that it cannot find module `@/components/dashboard/sidebar/tag-cloud-chip`.

- [ ] **Step 3: Write the component**

Create `components/dashboard/sidebar/tag-cloud-chip.tsx`. The context menu is the one from `tag-tree-row.tsx`, unchanged; what changes is the layout around it.

```tsx
import * as React from "react";
import { Check, ChevronRight, FolderPlus, Move, Palette, Pencil, Split, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { TAG_COLORS } from "@/store/workspace-store";
import { useTranslation } from "@/hooks/use-translation";
import type { Tag } from "@/lib/types";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Tags nest five levels deep, so a tag at depth 4 (the fifth level) cannot get a child. */
const DEEPEST_PARENT_DEPTH = 4;

function swatchClass(color: string): string {
  return color.split(" ")[0].replace("/10", "");
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const index = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (index === -1) {
    return <>{name}</>;
  }
  return (
    <>
      {name.slice(0, index)}
      <mark className="rounded-sm bg-yellow-300/60 text-inherit dark:bg-yellow-500/40">
        {name.slice(index, index + query.length)}
      </mark>
      {name.slice(index + query.length)}
    </>
  );
}

export interface TagCloudChipProps {
  tag: Tag;
  /** 0 for a top-level tag. */
  depth: number;
  count: number;
  selected: boolean;
  expanded: boolean;
  hasChildren: boolean;
  query: string;
  onSelect: (tagId: string) => void;
  onToggleExpand: (tagId: string) => void;
  onNewChild: (tag: Tag) => void;
  onMove: (tag: Tag) => void;
  onMerge: (tag: Tag) => void;
  onEdit: (tag: Tag) => void;
  onColorChange: (tagId: string, color: string) => void;
  onDelete: (tag: Tag) => void;
}

/** One tag in the sidebar cloud: a filter toggle, an optional expand arrow, and the tag's context menu. */
export const TagCloudChip = React.memo(function TagCloudChip({
  tag,
  depth,
  count,
  selected,
  expanded,
  hasChildren,
  query,
  onSelect,
  onToggleExpand,
  onNewChild,
  onMove,
  onMerge,
  onEdit,
  onColorChange,
  onDelete,
}: TagCloudChipProps) {
  const { t } = useTranslation();

  const handleSelect = () => {
    onSelect(tag.id);
  };

  // The arrow sits inside the chip but is not part of the filter toggle.
  const handleToggleExpand = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onToggleExpand(tag.id);
  };

  return (
    <span
      data-tag-chip={tag.id}
      className={cn(
        "inline-flex max-w-full items-stretch rounded-md text-xs font-medium transition-colors",
        selected ? "bg-primary text-primary-foreground" : tag.color,
      )}
    >
      <Tooltip delayDuration={1000}>
        <ContextMenu>
          <TooltipTrigger asChild>
            <ContextMenuTrigger asChild>
              <button
                type="button"
                data-tag-id={tag.id}
                aria-pressed={selected}
                onClick={handleSelect}
                className="inline-flex min-w-0 items-center gap-1 rounded-md px-2 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden="true" className="shrink-0 opacity-60">#</span>
                <span className="truncate">
                  <HighlightedName name={tag.name} query={query} />
                </span>
                <span
                  data-tag-count
                  className={cn("shrink-0 tabular-nums text-[10px]", count === 0 ? "opacity-50" : "opacity-80")}
                >
                  {count}
                </span>
              </button>
            </ContextMenuTrigger>
          </TooltipTrigger>
          <ContextMenuContent>
            <ContextMenuItem disabled={depth >= DEEPEST_PARENT_DEPTH} onSelect={() => onNewChild(tag)}>
              <FolderPlus className="size-4" />
              {t("tagMenu_newChild")}
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onMove(tag)}>
              <Move className="size-4" />
              {t("tagMenu_move")}
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onMerge(tag)}>
              <Split className="size-4" />
              {t("tagMenu_merge")}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => onEdit(tag)}>
              <Pencil className="size-4" />
              {t("tagMenu_rename")}
            </ContextMenuItem>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <Palette className="size-4" />
                {t("tagMenu_color")}
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                {TAG_COLORS.map((color, index) => (
                  <ContextMenuItem key={color} onSelect={() => onColorChange(tag.id, color)}>
                    <span className={cn("size-3 rounded-full", swatchClass(color))} />
                    {t("tagDialog_colorOption", [String(index + 1)])}
                    {tag.color === color && <Check className="ml-auto size-4" />}
                  </ContextMenuItem>
                ))}
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onSelect={() => onDelete(tag)}>
              <Trash2 className="size-4" />
              {t("tagMenu_delete")}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        <TooltipContent side="top">{t("sidebar_tagRightClickHint")}</TooltipContent>
      </Tooltip>

      {hasChildren && (
        <button
          type="button"
          aria-label={t(expanded ? "tagTree_collapseTag" : "tagTree_expandTag", [tag.name])}
          aria-expanded={expanded}
          onClick={handleToggleExpand}
          className="-ml-1 flex w-5 shrink-0 items-center justify-center rounded-r-md opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight className={cn("size-3 transition-transform", expanded && "rotate-90")} />
        </button>
      )}
    </span>
  );
});
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test test/tag-cloud-chip.test.tsx`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add components/dashboard/sidebar/tag-cloud-chip.tsx test/tag-cloud-chip.test.tsx
git commit -m "feat(tags): add the sidebar tag cloud chip"
```

---

### Task 3: Render the cloud in `SidebarTagsSection`

**Files:**
- Modify: `components/dashboard/sidebar/tags-section.tsx`
- Delete: `components/dashboard/sidebar/tag-tree-row.tsx`
- Modify: `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json`
- Test: `test/sidebar-tag-cloud.test.tsx`

**Interfaces:**
- Consumes: `orderTagsByUsage`, `rootTagId`, `tagTextClass`, `visibleRootTags` from `@/lib/tag-cloud` (Task 1); `TagCloudChip` (Task 2); the existing `useTagTreeExpansion(tree, selectedTags, query)` returning `{ expandedIds, toggle }`.
- Produces: the same `SidebarTagsSection` export. New DOM contract: the cloud container has `data-tag-cloud`; each nested group has `data-tag-children="<parent id>"`, `role="group"` and the label `sidebar_childTags`; the "more" button has `data-tag-more`. New message keys `sidebar_moreTags` and `sidebar_childTags`, each with one `$1` placeholder.

- [ ] **Step 1: Write the failing tests**

Create `test/sidebar-tag-cloud.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  typeInto,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import {
  bookmarkMap,
  countsByCollection,
  makeBookmark,
  makeCollection,
  makeTag,
  makeWorkspace,
} from "./helpers/library-fixtures";
import { createTagIdb } from "./helpers/tag-idb";

const db = createTagIdb();
const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let SidebarTagsSection: typeof import("@/components/dashboard/sidebar/tags-section").SidebarTagsSection;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await replacer.replace("@/lib/idb", { ...await import("@/lib/idb"), ...db.module });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ SidebarTagsSection } = await import("@/components/dashboard/sidebar/tags-section"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  db.tables.clear();
  const bookmarks = [
    makeBookmark("b1", { collectionId: "reading", tags: ["frontend", "go"] }),
    makeBookmark("b2", { collectionId: "reading", tags: ["frontend"] }),
    makeBookmark("b3", { collectionId: "", tags: ["frontend"] }),
    makeBookmark("b4", { collectionId: "projects", tags: ["frontend", "design"] }),
  ];
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home"), makeWorkspace("work")],
    collections: [makeCollection("reading", "home", { isDefault: true }), makeCollection("projects", "work")],
    tags: [makeTag("design", "Design"), makeTag("go", "Go"), makeTag("frontend", "Frontend")],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(bookmarks),
    countsByCollection: countsByCollection(bookmarks),
    selectedTags: [],
  });
  view = render(app, createElement(SidebarProvider, null, createElement(SidebarTagsSection)));
  click(getByText("sidebar_tags"));
});

/** Tag ids in the order the cloud shows them, nested groups included. */
const cloudOrder = () =>
  Array.from(document.querySelectorAll("[data-tag-cloud] [data-tag-id]")).map((element) =>
    element.getAttribute("data-tag-id"),
  );

/** Fourteen top-level tags named "Tag 01" to "Tag 14" with the ids "t01" to "t14". */
const manyTags = () =>
  Array.from({ length: 14 }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    return makeTag(`t${number}`, `Tag ${number}`);
  });

describe("sidebar tag cloud", () => {
  test("lays the tags out as a wrapping cloud, most used first", () => {
    expect(getBySelector("[data-tag-cloud]").className).toContain("flex-wrap");
    // In the active workspace: Frontend 3, Go 1, Design 0.
    expect(cloudOrder()).toEqual(["frontend", "go", "design"]);
  });

  test("tags used equally often sort by name", () => {
    act(() => {
      const bookmarks = [makeBookmark("only", { collectionId: "reading", tags: ["frontend"] })];
      app.useBookmarksStore.setState({
        bookmarks: bookmarkMap(bookmarks),
        countsByCollection: countsByCollection(bookmarks),
      });
    });
    expect(cloudOrder()).toEqual(["frontend", "design", "go"]);
  });

  test("child tags open in a nested group under their parent, most used first", () => {
    act(() => {
      app.useWorkspaceStore.setState({
        tags: [
          makeTag("frontend", "Frontend"),
          makeTag("css", "CSS", { parentId: "frontend" }),
          makeTag("react", "React", { parentId: "frontend" }),
        ],
      });
      const bookmarks = [
        makeBookmark("n1", { collectionId: "reading", tags: ["react"] }),
        makeBookmark("n2", { collectionId: "reading", tags: ["react"] }),
        makeBookmark("n3", { collectionId: "reading", tags: ["css"] }),
      ];
      app.useBookmarksStore.setState({
        bookmarks: bookmarkMap(bookmarks),
        countsByCollection: countsByCollection(bookmarks),
      });
    });
    expect(document.querySelector('[data-tag-children="frontend"]')).toBeNull();

    click(getBySelector('[aria-label="tagTree_expandTag[Frontend]"]'));

    const group = getBySelector('[data-tag-children="frontend"]');
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("sidebar_childTags[Frontend]");
    expect(group.className).toContain("basis-full");
    expect(
      Array.from(group.querySelectorAll("[data-tag-id]")).map((element) => element.getAttribute("data-tag-id")),
    ).toEqual(["react", "css"]);
  });

  test("shows the first twelve top-level tags and a button for the rest", () => {
    act(() => {
      app.useWorkspaceStore.setState({ tags: manyTags() });
    });
    expect(cloudOrder()).toEqual(manyTags().slice(0, 12).map((tag) => tag.id));

    const more = getBySelector("[data-tag-more]");
    expect(more.textContent).toBe("sidebar_moreTags[2]");
    click(more);

    expect(cloudOrder().length).toBe(14);
    expect(document.querySelector("[data-tag-more]")).toBeNull();
  });

  test("a selected tag beyond the first twelve brings every tag into view", () => {
    act(() => {
      app.useWorkspaceStore.setState({ tags: manyTags() });
    });
    act(() => {
      app.useBookmarksStore.getState().toggleTag("t14");
    });
    expect(cloudOrder().length).toBe(14);
    expect(document.querySelector("[data-tag-more]")).toBeNull();
    expect(getBySelector('[data-tag-id="t14"]').getAttribute("aria-pressed")).toBe("true");
  });

  test("searching ignores the cap", () => {
    act(() => {
      app.useWorkspaceStore.setState({ tags: manyTags() });
    });
    click(getBySelector('[aria-label="sidebar_searchTags"]'));
    typeInto(getBySelector<HTMLInputElement>('input[aria-label="sidebar_searchTags"]'), "tag");
    expect(cloudOrder().length).toBe(14);
    expect(document.querySelector("[data-tag-more]")).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/sidebar-tag-cloud.test.tsx`
Expected: FAIL. The first test fails with `No element matches [data-tag-cloud]`.

- [ ] **Step 3: Add the message keys**

In `public/_locales/en/messages.json`, insert these two entries directly after the `"tagTree_collapseTag"` entry (it ends with `},` before `"tagTreePicker_root"`):

```json
  "sidebar_moreTags": {
    "message": "$1 more",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "sidebar_childTags": {
    "message": "Tags under $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
```

In `public/_locales/zh_CN/messages.json`, insert these two entries at the same place:

```json
  "sidebar_moreTags": {
    "message": "还有 $1 个",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "sidebar_childTags": {
    "message": "$1 的子标签",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
```

Verify both files still parse:

Run: `bun -e 'for (const l of ["en","zh_CN"]) { const m = JSON.parse(require("fs").readFileSync("public/_locales/"+l+"/messages.json","utf8")); console.log(l, m.sidebar_moreTags.message, "|", m.sidebar_childTags.message); }'`
Expected:

```
en $1 more | Tags under $1
zh_CN 还有 $1 个 | $1 的子标签
```

- [ ] **Step 4: Switch the section's imports and state**

In `components/dashboard/sidebar/tags-section.tsx`:

Replace

```tsx
import { TagTreeRow } from "./tag-tree-row";
```

with

```tsx
import { TagCloudChip } from "./tag-cloud-chip";
```

Add these two imports next to the other `@/lib` imports:

```tsx
import { cn } from "@/lib/utils";
import { orderTagsByUsage, rootTagId, tagTextClass, visibleRootTags } from "@/lib/tag-cloud";
```

Directly after the line `const [childParentTag, setChildParentTag] = React.useState<Tag | null>(null);` add:

```tsx
  const [showAllTags, setShowAllTags] = React.useState(false);
```

- [ ] **Step 5: Replace the tree renderer with the cloud renderer**

In the same file, delete the whole `renderTreeNodes` function (it starts with `const renderTreeNodes = (parentId: string | undefined, depth: number) => {` and ends with the `};` just before `return (`). Put this in its place:

```tsx
  // Every sibling list, most used first. Keyed by parent id; top-level tags sit under `undefined`.
  const orderedChildren = React.useMemo(() => {
    const ordered = new Map<string | undefined, string[]>();
    for (const [parentId, ids] of tree.childrenByParent) {
      ordered.set(parentId, orderTagsByUsage(tree, ids, tagCounts));
    }
    return ordered;
  }, [tree, tagCounts]);

  const selectedRootIds = React.useMemo(
    () => selectedTags.map((id) => rootTagId(tree, id)),
    [selectedTags, tree],
  );

  const rootWindow = React.useMemo(
    () =>
      visibleRootTags(orderedChildren.get(undefined) ?? [], {
        showAll: showAllTags || trimmedQuery !== "",
        mustShowIds: selectedRootIds,
      }),
    [orderedChildren, showAllTags, trimmedQuery, selectedRootIds],
  );

  // TagCloudChip is memoized, so the callbacks it receives must keep their identity.
  const handleShowAllTags = React.useCallback(() => setShowAllTags(true), []);
  const handleNewChild = React.useCallback((parentTag: Tag) => setChildParentTag(parentTag), []);
  const handleMove = React.useCallback((targetTag: Tag) => {
    setMovingTag(targetTag);
    setMovePending(false);
    setMoveError(null);
  }, []);
  const handleMerge = React.useCallback((targetTag: Tag) => setMergingTag(targetTag), []);
  const handleEdit = React.useCallback((targetTag: Tag) => setEditingTag(targetTag), []);
  const handleRequestDelete = React.useCallback((targetTag: Tag) => setDeletingTag(targetTag), []);

  const renderChips = (ids: readonly string[], depth: number): React.ReactNode =>
    ids.map((id) => {
      if (matchingOrAncestorIds && !matchingOrAncestorIds.has(id)) {
        return null;
      }
      const tag = tree.tagsById.get(id);
      if (!tag) {
        return null;
      }
      const childIds = orderedChildren.get(id) ?? [];
      const hasChildren = childIds.length > 0;
      const isExpanded = expandedIds.has(id);

      return (
        <React.Fragment key={id}>
          <TagCloudChip
            tag={tag}
            depth={depth}
            count={tagCounts.get(id) ?? 0}
            selected={selectedTags.includes(id)}
            expanded={isExpanded}
            hasChildren={hasChildren}
            query={trimmedQuery}
            onSelect={toggleTag}
            onToggleExpand={toggleExpand}
            onNewChild={handleNewChild}
            onMove={handleMove}
            onMerge={handleMerge}
            onEdit={handleEdit}
            onColorChange={handleColorChange}
            onDelete={handleRequestDelete}
          />
          {hasChildren && isExpanded && (
            <div
              role="group"
              aria-label={t("sidebar_childTags", [tag.name])}
              data-tag-children={id}
              className={cn(
                "ml-[9px] flex basis-full flex-wrap gap-1.5 border-l-[1.5px] border-current/30 pl-[9px]",
                tagTextClass(tag.color),
              )}
            >
              {renderChips(childIds, depth + 1)}
            </div>
          )}
        </React.Fragment>
      );
    });
```

The nested group takes the parent tag's text colour only so that `border-current/30` draws the guide line in that colour. Every chip inside sets its own text colour.

- [ ] **Step 6: Replace the list markup with the cloud markup**

Still in `tags-section.tsx`, replace

```tsx
      {open && (
        <SidebarGroupContent>
          <div className="flex flex-col gap-0.5 mt-2 px-1">
            {tags.length === 0 ? (
              <p className="text-xs text-muted-foreground w-full py-1">{t("sidebar_noTagsYet")}</p>
            ) : (
              renderTreeNodes(undefined, 0)
            )}
          </div>
        </SidebarGroupContent>
      )}
```

with

```tsx
      {open && (
        <SidebarGroupContent>
          <div data-tag-cloud className="mt-2 flex flex-wrap gap-1.5 px-1">
            {tags.length === 0 ? (
              <p className="text-xs text-muted-foreground w-full py-1">{t("sidebar_noTagsYet")}</p>
            ) : (
              <>
                {renderChips(rootWindow.visibleIds, 0)}
                {rootWindow.hiddenCount > 0 && (
                  <button
                    type="button"
                    data-tag-more
                    onClick={handleShowAllTags}
                    className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("sidebar_moreTags", [String(rootWindow.hiddenCount)])}
                  </button>
                )}
              </>
            )}
          </div>
        </SidebarGroupContent>
      )}
```

- [ ] **Step 7: Delete the old row component**

```bash
git rm components/dashboard/sidebar/tag-tree-row.tsx
```

Run: `grep -rn "tag-tree-row\|TagTreeRow" components lib hooks store entrypoints test`
Expected: no output.

- [ ] **Step 8: Run the new tests and the two existing sidebar tag suites**

Run: `bun test test/sidebar-tag-cloud.test.tsx test/sidebar-tags-section.test.tsx test/sidebar-tag-menu.test.tsx`
Expected: PASS. `sidebar-tag-cloud.test.tsx` has 6 tests; the other two files pass with the same counts as before this task, without any edit to them.

- [ ] **Step 9: Type check**

Run: `bun run compile`
Expected: exits with no errors.

- [ ] **Step 10: Commit**

```bash
git add components/dashboard/sidebar/tags-section.tsx test/sidebar-tag-cloud.test.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json
git commit -m "feat(tags): show sidebar tags as a usage-ordered cloud"
```

(`git rm` in Step 7 already staged the deletion.)

---

### Task 4: `useSettledHeight`

**Files:**
- Create: `hooks/use-settled-height.ts`
- Test: `test/use-settled-height.test.tsx`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:

```ts
export interface SettledHeight<T extends HTMLElement> {
  /** Attach to the element to measure. */
  ref: React.RefObject<T | null>;
  /** The element's last settled `offsetHeight` in px; 0 before the first measurement. */
  height: number;
  /** Stop following size changes and keep the current height. */
  hold: () => void;
  /** Follow size changes again after `releaseDelayMs`, then measure once. */
  release: () => void;
}

export function useSettledHeight<T extends HTMLElement>(releaseDelayMs?: number): SettledHeight<T>;
```

`releaseDelayMs` defaults to 600. The quota card animates its height for 500ms, so the measurement resumes only after the card has finished collapsing.

- [ ] **Step 1: Write the failing tests**

Create `test/use-settled-height.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

const RELEASE_DELAY_MS = 20;

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/** Reports a size change to every observer, the way the browser would after a layout change. */
function resize(): void {
  act(() => {
    for (const instance of FakeResizeObserver.instances) {
      instance.callback([], instance);
    }
  });
}

const replacer = createModuleReplacer();
let app: AppModules;
let useSettledHeight: typeof import("@/hooks/use-settled-height").useSettledHeight;
let view: RenderResult | null = null;
let fakeHeight = 0;
let originalOffsetHeight: PropertyDescriptor | undefined;
let originalResizeObserver: typeof ResizeObserver | undefined;

function Probe() {
  const settled = useSettledHeight<HTMLDivElement>(RELEASE_DELAY_MS);
  return createElement(
    "div",
    null,
    createElement("div", { ref: settled.ref }),
    createElement("output", { "data-height": "" }, String(settled.height)),
    createElement("button", { type: "button", "data-hold": "", onClick: settled.hold }),
    createElement("button", { type: "button", "data-release": "", onClick: settled.release }),
  );
}

const shownHeight = () => getBySelector("[data-height]").textContent;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => fakeHeight,
  });
  originalResizeObserver = globalThis.ResizeObserver;
  Reflect.set(globalThis, "ResizeObserver", FakeResizeObserver);
  ({ useSettledHeight } = await import("@/hooks/use-settled-height"));
});

afterAll(async () => {
  view?.unmount();
  if (originalOffsetHeight) {
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", originalOffsetHeight);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  }
  Reflect.set(globalThis, "ResizeObserver", originalResizeObserver);
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  FakeResizeObserver.instances = [];
  fakeHeight = 120;
  view = render(app, createElement(Probe));
});

describe("useSettledHeight", () => {
  test("reports the element's height once it is mounted", () => {
    expect(shownHeight()).toBe("120");
  });

  test("follows size changes", () => {
    fakeHeight = 200;
    resize();
    expect(shownHeight()).toBe("200");
  });

  test("keeps the last height while it is held", () => {
    click(getBySelector("[data-hold]"));
    fakeHeight = 400;
    resize();
    expect(shownHeight()).toBe("120");
  });

  test("measures again once the release delay has passed", async () => {
    click(getBySelector("[data-hold]"));
    fakeHeight = 400;
    resize();
    click(getBySelector("[data-release]"));
    expect(shownHeight()).toBe("120");

    fakeHeight = 150;
    await wait(RELEASE_DELAY_MS * 3);
    expect(shownHeight()).toBe("150");
  });

  test("a new hold cancels a release that has not happened yet", async () => {
    click(getBySelector("[data-hold]"));
    click(getBySelector("[data-release]"));
    click(getBySelector("[data-hold]"));
    fakeHeight = 500;
    await wait(RELEASE_DELAY_MS * 3);
    resize();
    expect(shownHeight()).toBe("120");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/use-settled-height.test.tsx`
Expected: FAIL. Bun reports that it cannot find module `@/hooks/use-settled-height`.

- [ ] **Step 3: Write the hook**

Create `hooks/use-settled-height.ts`:

```ts
import * as React from "react";

const DEFAULT_RELEASE_DELAY_MS = 600;

export interface SettledHeight<T extends HTMLElement> {
  /** Attach to the element to measure. */
  ref: React.RefObject<T | null>;
  /** The element's last settled `offsetHeight` in px; 0 before the first measurement. */
  height: number;
  /** Stop following size changes and keep the current height. */
  hold: () => void;
  /** Follow size changes again after the release delay, then measure once. */
  release: () => void;
}

/**
 * Tracks an element's height, except while it is held.
 *
 * The sidebar uses this for the floating quota overlay: the card grows while
 * the pointer is on it, and the rows above must keep clearing its collapsed
 * height instead of following the growth. The release waits for the card's
 * collapse animation to end before measuring again.
 */
export function useSettledHeight<T extends HTMLElement>(
  releaseDelayMs: number = DEFAULT_RELEASE_DELAY_MS,
): SettledHeight<T> {
  const ref = React.useRef<T | null>(null);
  const [height, setHeight] = React.useState(0);
  const heldRef = React.useRef(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const measure = React.useCallback(() => {
    const element = ref.current;
    if (!element || heldRef.current) {
      return;
    }
    setHeight(element.offsetHeight);
  }, []);

  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [measure]);

  const hold = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    heldRef.current = true;
  }, []);

  const release = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      heldRef.current = false;
      measure();
    }, releaseDelayMs);
  }, [measure, releaseDelayMs]);

  return { ref, height, hold, release };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test test/use-settled-height.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add hooks/use-settled-height.ts test/use-settled-height.test.tsx
git commit -m "feat(sidebar): add a height hook that can hold its last value"
```

---

### Task 5: Pin the navigation rows

**Files:**
- Create: `components/dashboard/sidebar/sidebar-nav.tsx`
- Create: `components/dashboard/sidebar/sidebar-body.tsx`
- Modify: `components/dashboard/sidebar/index.tsx`
- Modify: `assets/globals.css`
- Modify: `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json`
- Test: `test/sidebar-pinned-nav.test.tsx`

**Interfaces:**
- Consumes: `useSettledHeight` (Task 4); `SidebarContent`, `SidebarMenu`, `SidebarMenuButton`, `SidebarMenuItem` from `@/components/ui/sidebar`; the existing keys `sidebar_navOpenTabs`, `sidebar_navFavorites`, `sidebar_navArchive`, `sidebar_navTrash`.
- Produces:
  - `SidebarNav()` — no props. Renders a `nav` labelled `sidebar_navLabel` with four links, in this order: `/tabs`, `/favorites`, `/archive`, `/trash`. Each `SidebarMenuItem` has `data-nav-item="<href>"`. Plan 3 wraps the Favorites, Archive and Trash items in drop targets here.
  - `SidebarBody({ children, pinned, reserve })` — `children` are the scrolling lists, `pinned` is rendered below them outside the scroll container, `reserve` is the bottom padding of the pinned region in px. DOM: the root has `data-slot="sidebar-body"`, the pinned wrapper has `data-slot="sidebar-pinned"`.
  - The Tailwind variant `short:` (applies when the window is under 640px tall).
  - The message key `sidebar_navLabel`.

- [ ] **Step 1: Write the failing tests**

Create `test/sidebar-pinned-nav.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  getBySelector,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let SidebarNav: typeof import("@/components/dashboard/sidebar/sidebar-nav").SidebarNav;
let SidebarBody: typeof import("@/components/dashboard/sidebar/sidebar-body").SidebarBody;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ SidebarNav } = await import("@/components/dashboard/sidebar/sidebar-nav"));
  ({ SidebarBody } = await import("@/components/dashboard/sidebar/sidebar-body"));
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

function renderNav(path: string) {
  view = render(
    app,
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(SidebarProvider, null, createElement(SidebarNav)),
    ),
  );
}

describe("SidebarNav", () => {
  test("lists the four pages in order with their labels", () => {
    renderNav("/");
    const nav = getBySelector('nav[aria-label="sidebar_navLabel"]');
    const links = Array.from(nav.querySelectorAll("a"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/tabs", "/favorites", "/archive", "/trash"]);
    expect(links.map((link) => link.textContent)).toEqual([
      "sidebar_navOpenTabs",
      "sidebar_navFavorites",
      "sidebar_navArchive",
      "sidebar_navTrash",
    ]);
    expect(
      Array.from(nav.querySelectorAll("[data-nav-item]")).map((item) => item.getAttribute("data-nav-item")),
    ).toEqual(["/tabs", "/favorites", "/archive", "/trash"]);
  });

  test("marks only the current page as active", () => {
    renderNav("/archive");
    expect(getBySelector('a[href="/archive"]').getAttribute("data-active")).toBe("true");
    expect(getBySelector('a[href="/trash"]').getAttribute("data-active")).toBe("false");
  });

  test("rows are 32px tall", () => {
    renderNav("/");
    expect(getBySelector('a[href="/favorites"]').className).toContain("h-8");
  });
});

describe("SidebarBody", () => {
  function renderBody(reserve: number) {
    view = render(
      app,
      createElement(
        SidebarProvider,
        null,
        createElement(SidebarBody, {
          pinned: createElement("div", { "data-probe": "pinned" }),
          reserve,
          children: createElement("div", { "data-probe": "lists" }),
        }),
      ),
    );
  }

  test("keeps the pinned rows outside the scrolling lists", () => {
    renderBody(0);
    const content = getBySelector('[data-slot="sidebar-content"]');
    expect(content.querySelector('[data-probe="lists"]')).toBeTruthy();
    expect(content.querySelector('[data-probe="pinned"]')).toBeNull();
    expect(getBySelector('[data-slot="sidebar-pinned"]').querySelector('[data-probe="pinned"]')).toBeTruthy();
  });

  test("the pinned region clears the floating overlay by the reserved height", () => {
    renderBody(128);
    expect(getBySelector<HTMLElement>('[data-slot="sidebar-pinned"]').style.paddingBottom).toBe("128px");
  });

  test("a short window scrolls the lists and the rows together", () => {
    renderBody(0);
    expect(getBySelector('[data-slot="sidebar-body"]').className).toContain("short:overflow-auto");
    const contentClasses = getBySelector('[data-slot="sidebar-content"]').className;
    expect(contentClasses).toContain("short:overflow-visible");
    expect(contentClasses).toContain("short:flex-none");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/sidebar-pinned-nav.test.tsx`
Expected: FAIL. Bun reports that it cannot find module `@/components/dashboard/sidebar/sidebar-nav`.

- [ ] **Step 3: Add the `short` variant**

In `assets/globals.css`, directly after the line

```css
@custom-variant dark (&:is(.dark *));
```

add

```css
/* Windows under 640px tall: too short to pin rows below the sidebar lists. */
@custom-variant short (@media (max-height: 639px));
```

- [ ] **Step 4: Add the message key**

In `public/_locales/en/messages.json`, insert directly after the `"sidebar_childTags"` entry added in Task 3:

```json
  "sidebar_navLabel": {
    "message": "Navigation"
  },
```

In `public/_locales/zh_CN/messages.json`, at the same place:

```json
  "sidebar_navLabel": {
    "message": "导航"
  },
```

Run: `bun -e 'for (const l of ["en","zh_CN"]) { console.log(l, JSON.parse(require("fs").readFileSync("public/_locales/"+l+"/messages.json","utf8")).sidebar_navLabel.message); }'`
Expected:

```
en Navigation
zh_CN 导航
```

- [ ] **Step 5: Write `SidebarNav`**

Create `components/dashboard/sidebar/sidebar-nav.tsx`:

```tsx
import { Link, useLocation } from "react-router-dom";
import { Archive, Heart, Monitor, Trash2 } from "lucide-react";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useTranslation } from "@/hooks/use-translation";

const NAV_ITEMS = [
  { icon: Monitor, labelKey: "sidebar_navOpenTabs", href: "/tabs" },
  { icon: Heart, labelKey: "sidebar_navFavorites", href: "/favorites" },
  { icon: Archive, labelKey: "sidebar_navArchive", href: "/archive" },
  { icon: Trash2, labelKey: "sidebar_navTrash", href: "/trash" },
] as const;

/** The four page links that stay below the sidebar's scrolling lists. */
export function SidebarNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  return (
    <nav aria-label={t("sidebar_navLabel")}>
      <SidebarMenu>
        {NAV_ITEMS.map((item) => (
          <SidebarMenuItem key={item.href} data-nav-item={item.href}>
            <SidebarMenuButton asChild isActive={pathname === item.href} className="h-8">
              <Link to={item.href}>
                <item.icon className="size-4" />
                <span className="text-sm">{t(item.labelKey)}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </nav>
  );
}
```

- [ ] **Step 6: Write `SidebarBody`**

Create `components/dashboard/sidebar/sidebar-body.tsx`:

```tsx
import type * as React from "react";
import { SidebarContent } from "@/components/ui/sidebar";

interface SidebarBodyProps {
  /** The lists that scroll: collections, saved groups, tags. */
  children: React.ReactNode;
  /** Rows that stay below the lists instead of scrolling with them. */
  pinned: React.ReactNode;
  /** Height in px of the floating quota and sync overlay that the pinned rows must clear. */
  reserve: number;
}

/**
 * The sidebar between the profile header and the floating quota overlay:
 * lists that scroll, then rows pinned under them.
 *
 * In a window under 640px tall the pinned rows would leave the lists almost
 * no room, so the `short` variant turns the whole body into one scroll
 * container and the rows scroll at the end of the lists.
 */
export function SidebarBody({ children, pinned, reserve }: SidebarBodyProps) {
  return (
    <div data-slot="sidebar-body" className="flex min-h-0 flex-1 flex-col short:overflow-auto">
      <SidebarContent className="px-3 pt-3 pb-3 short:flex-none short:overflow-visible">
        {children}
      </SidebarContent>
      <div
        data-slot="sidebar-pinned"
        className="shrink-0 border-t border-sidebar-border px-3 pt-1.5"
        style={{ paddingBottom: reserve }}
      >
        {pinned}
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `bun test test/sidebar-pinned-nav.test.tsx`
Expected: PASS, 6 tests.

- [ ] **Step 8: Use both components in the sidebar**

In `components/dashboard/sidebar/index.tsx`:

1. In the import from `@/components/ui/sidebar`, remove `SidebarContent`. It is now used only inside `SidebarBody`.

2. In the import from `lucide-react`, remove `Heart`, `Monitor`, `Archive` and `Trash2`. Keep `Bookmark`, `ChevronRight`, `Plus`, `Search` and `Trash`.

3. Add these imports next to the other local imports:

```tsx
import { SidebarBody } from "./sidebar-body";
import { SidebarNav } from "./sidebar-nav";
import { useSettledHeight } from "@/hooks/use-settled-height";
```

4. Delete the `navItems` constant:

```tsx
const navItems = [
  { icon: Monitor, labelKey: "sidebar_navOpenTabs", href: "/tabs" },
  { icon: Heart, labelKey: "sidebar_navFavorites", href: "/favorites" },
  { icon: Archive, labelKey: "sidebar_navArchive", href: "/archive" },
  { icon: Trash2, labelKey: "sidebar_navTrash", href: "/trash" },
] as const;
```

5. Inside `BookmarksSidebar`, directly after `const [targetUnavailable, setTargetUnavailable] = React.useState(false);`, add:

```tsx
  // The pinned navigation rows clear the floating quota and sync overlay by its collapsed height.
  const overlay = useSettledHeight<HTMLDivElement>();
```

6. Replace the opening tag

```tsx
        <SidebarContent className={cn("px-3 pt-3", isGuest ? "pb-24" : "pb-72")}>
```

with

```tsx
        <SidebarBody pinned={<SidebarNav />} reserve={overlay.height}>
```

7. Delete the navigation group at the end of the lists and close `SidebarBody` instead. Replace

```tsx
          {/* Tags */}
          <SidebarTagsSection />

          {/* Nav */}
          <SidebarGroup className="p-0 mt-1">
            <SidebarGroupContent>
              <SidebarMenu>
                {navItems.map((item) => (
                  <SidebarMenuItem key={item.labelKey}>
                    <SidebarMenuButton asChild isActive={pathname === item.href} className="h-9">
                      <Link to={item.href}>
                        <item.icon className="size-4" />
                        <span className="text-sm">{t(item.labelKey)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

        </SidebarContent>
```

with

```tsx
          {/* Tags */}
          <SidebarTagsSection />
        </SidebarBody>
```

8. Measure the overlay, shorten its gradient, and hold the measurement while the pointer is on the quota card. Replace

```tsx
        <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-[var(--sidebar)] via-[var(--sidebar)]/98 to-transparent pt-16 pb-4 z-20 pointer-events-none flex flex-col gap-3.5">
          {!isGuest && (
            <div className="pointer-events-auto">
              <QuotaCard />
            </div>
          )}
```

with

```tsx
        <div
          ref={overlay.ref}
          className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-[var(--sidebar)] via-[var(--sidebar)]/98 to-transparent pt-4 pb-4 z-20 pointer-events-none flex flex-col gap-3.5"
        >
          {!isGuest && (
            <div className="pointer-events-auto" onMouseEnter={overlay.hold} onMouseLeave={overlay.release}>
              <QuotaCard />
            </div>
          )}
```

The only class that changes on the overlay is `pt-16`, which becomes `pt-4` (a 16px gradient).

- [ ] **Step 9: Type check and run the sidebar suites**

Run: `bun run compile`
Expected: exits with no errors. If it reports an unused import in `components/dashboard/sidebar/index.tsx`, remove exactly that import and run it again.

Run: `bun test test/sidebar-pinned-nav.test.tsx test/sidebar-collection-row.test.tsx test/sidebar-tags-section.test.tsx test/sidebar-tag-cloud.test.tsx`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add components/dashboard/sidebar/sidebar-nav.tsx components/dashboard/sidebar/sidebar-body.tsx components/dashboard/sidebar/index.tsx assets/globals.css public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/sidebar-pinned-nav.test.tsx
git commit -m "feat(sidebar): pin the navigation rows below the scrolling lists"
```

---

### Task 6: Documentation and full verification

**Files:**
- Modify: `ARCHITECTURE.md`
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: everything from Tasks 1 to 5.
- Produces: nothing new.

- [ ] **Step 1: Update the sidebar file list in `ARCHITECTURE.md`**

Replace the line

```
│       │   ├── tags-section.tsx      # 标签分区：计数、搜索、右键菜单（重命名/改色/删除）
```

with

```
│       │   ├── sidebar-body.tsx      # 滚动列表区 + 固定在其下方的区域（窗口高度 < 640px 时整体滚动）
│       │   ├── sidebar-nav.tsx       # 固定的导航四行：打开的标签页与分组、收藏、归档、回收站
│       │   ├── tags-section.tsx      # 标签分区：标签云（按使用次数排序、顶层最多 12 个）、搜索、对话框
│       │   ├── tag-cloud-chip.tsx    # 标签云里的一个标签：筛选按钮、展开子标签按钮、右键菜单
```

Replace the line

```
│   ├── url-match.ts        # 重复检测 URL 规则：strictUrlKey()（拦截）/ looseUrlKey()（提示）/ findUrlMatches()
```

with

```
│   ├── url-match.ts        # 重复检测 URL 规则：strictUrlKey()（拦截）/ looseUrlKey()（提示）/ findUrlMatches()
│   ├── tag-cloud.ts        # 侧栏标签云：orderTagsByUsage()、visibleRootTags()（顶层上限 12）、rootTagId()
```

Replace the line

```
│   └── use-mobile.ts          # 响应式断点检测
```

with

```
│   ├── use-settled-height.ts  # 跟踪元素高度，可按需保持上一次的值（侧栏底部浮层的留白）
│   └── use-mobile.ts          # 响应式断点检测
```

- [ ] **Step 2: Add two notes to `CLAUDE.md`**

In `CLAUDE.md`, find the bullet that starts with `- **右键菜单**：` in the 注意事项 list. Insert these two bullets directly after it:

```markdown
- **侧栏标签云**（`components/dashboard/sidebar/tags-section.tsx`、`tag-cloud-chip.tsx`、`lib/tag-cloud.ts`）：标签区展开后是标签云。每一层按使用次数从多到少排列，次数相同按名称；顶层超过 12 个（`TAG_CLOUD_ROOT_LIMIT`）时其余收在「还有 N 个」里，展开只在当前页面有效；搜索时、或已选标签的顶层祖先排在 12 个之外时不设上限。有子标签的小块右端有独立的展开按钮，子标签在父标签下方另起一片（`data-tag-children`）。展开状态仍由 `useTagTreeExpansion` 和 `kv["tag-tree-expanded"]` 管理；右键菜单项不变。
- **侧栏固定导航**（`sidebar-body.tsx`、`sidebar-nav.tsx`、`hooks/use-settled-height.ts`）：导航四行在滚动区之外，固定在列表下方；滚动区里只有收藏集、标签页组和标签。套餐卡片与同步状态仍是底部的浮层，导航区的底部留白等于 `useSettledHeight` 测得的浮层高度；指针在套餐卡片上时保持上一次的测量值，卡片展开会盖住导航行而不是把它们顶上去。窗口高度小于 640px 时由 Tailwind 的 `short:` 变体（`assets/globals.css`）取消固定，导航随列表一起滚动。不要给导航区或滚动区写固定的底部留白。
```

- [ ] **Step 3: Run the whole test suite**

Run: `bun test`
Expected: every test passes. No file other than the ones this plan created or touched should change its result.

- [ ] **Step 4: Type check and build**

Run: `bun run compile`
Expected: exits with no errors.

Run: `bun run build`
Expected: the build finishes and writes `.output/chrome-mv3`.

- [ ] **Step 5: Check the result in Chrome**

Load `.output/chrome-mv3` as an unpacked extension (`chrome://extensions`, developer mode on) and open a new tab. Work through this list and fix anything that does not match before committing.

1. Open the tag section. The tags wrap as chips; the most used tag is first.
2. Click the arrow on a tag that has children. The children appear below it, indented, with a line in the parent's colour. The filter does not change. Open a new tab: the same tag is still expanded.
3. Click a chip. The bookmark list filters and the chip turns to the primary colour. Right-click a chip: the menu has new child, move, merge, rename, colour and delete.
4. With more than 12 top-level tags, only 12 show, followed by "还有 N 个" (or "N more"). Clicking it shows the rest. Open a new tab: the list is capped again.
5. Add collections and expand the tag section until the sidebar lists overflow. The four navigation rows stay visible below the lists while the lists scroll.
6. Signed in: the Trash row sits 16px above the quota card and is not faded. Move the pointer onto the quota card: the card expands over the navigation rows and the rows do not move. Move the pointer away: the card collapses and the rows are where they were.
7. Signed out: the Trash row sits 16px above the sync status row.
8. Shrink the window to under 640px tall. The navigation rows are at the end of the lists and scroll with them. Make the window taller again: the rows are pinned again.
9. Dark theme: repeat items 1 and 5.

- [ ] **Step 6: Commit**

```bash
git add ARCHITECTURE.md CLAUDE.md
git commit -m "docs(sidebar): document the tag cloud and the pinned navigation"
```

---

## Self-Review

**Spec coverage.**

| Spec requirement | Task |
|---|---|
| 6.13 chips wrap; `#`, name, count; tag colours; selected uses the primary colour | 2, 3 |
| 6.13 expand arrow is its own button; nested group indented 9px with a coloured line; recursion | 2, 3 |
| 6.13 expansion state through `useTagTreeExpansion` | 3 (unchanged hook; covered by the existing section tests) |
| 6.13 order by usage, ties by name | 1, 3 |
| 6.13 cap of 12, "还有 N 个", page-only, no cap while searching or when a selected root is cut off | 1, 3 |
| 6.13 header actions, dialogs, context menu unchanged | 2 (menu), 3 (no edits to header or dialogs), existing suites |
| 6.14 four rows pinned as a group, 32px, separator | 5 |
| 6.14 overlay stays floating; reserve equals measured collapsed height; hold while on the quota card | 4, 5 |
| 6.14 gradient shortened to 16px | 5 |
| 6.14 under 640px the rows scroll with the lists; CSS only; one DOM copy | 5 |
| Section 9 documentation | 6 |
| Section 12 tests and manual checks 13 to 15 | 1 to 5, 6 |

**Placeholder scan.** Every code step contains the full code. The two manual steps (Task 5 Step 9 and Task 6 Step 5) name exact commands and expected results.

**Dry run.** On 2026-11-25 every code block and edit in Tasks 1 to 5 was applied, exactly as written, to a scratch copy of `main` at `00f02ce`. Results there: the five new test files pass (13, 7, 6, 5 and 6 tests); `test/sidebar-tags-section.test.tsx` (11) and `test/sidebar-tag-menu.test.tsx` (14) pass unchanged; the full suite reports 855 pass, 0 fail across 126 files; `bun run compile` is clean; `bun run build` succeeds and the built CSS contains the `short:` rules inside `@media (height<=639px)`. The layout itself (pinned rows, measured reserve, quota card hover) was not checked in a browser; Task 6 Step 5 covers that.

**Type consistency.** `TagCloudChipProps` in Task 2 matches the props passed in Task 3. `orderTagsByUsage(tree, ids, counts)`, `rootTagId(tree, id)`, `visibleRootTags(ids, { showAll, mustShowIds })` and `tagTextClass(color)` are used in Task 3 with the signatures defined in Task 1. `useSettledHeight<HTMLDivElement>()` returns `{ ref, height, hold, release }` in Task 4 and is used with exactly those names in Task 5. `SidebarBody` takes `children`, `pinned`, `reserve` in both its definition and its use.
