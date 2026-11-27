// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { UseDroppableArguments } from "@dnd-kit/core";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { DragData } from "@/lib/drag-data";
import { savedGroupDropId } from "@/lib/drop-ids";
import type { SavedGroup } from "@/store/groups-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, queryByText, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeWorkspace } from "./helpers/library-fixtures";

type DndState = ReturnType<typeof import("@/components/dashboard/tabs-dnd-provider").useTabsDndContext>;

const replacer = createModuleReplacer();
let app: AppModules;
let useGroupsStore: typeof import("@/store/groups-store").useGroupsStore;
let GroupDetail: typeof import("@/components/dashboard/group-detail").GroupDetail;
let view: RenderResult | null = null;
let dnd: DndState = { activeData: null, overCollectionId: null, highlightedDropId: null };
/** What dnd-kit's useDroppable reports as isOver: the pointer is over the droppable, whatever the drop policy says. */
let pointerOver = false;
/** The ids the page registered as drop targets. */
const droppableIds = new Set<string>();

const GROUP: SavedGroup = {
  id: "reading",
  name: "Reading list",
  color: "blue",
  isCompact: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  seq: 0,
  workspaceId: "home",
};

const tabDrag: DragData = { type: "tab", tabId: 21, fromGroupId: -1, title: "Dragged", url: "https://example.com/dragged", favIconUrl: "" };
/** A browser tab group with no tabs: the policy refuses to drop it anywhere. */
const emptyTabGroupDrag: DragData = { type: "tab-group", groupId: 8, groupName: "Empty", groupColor: "red", tabs: [] };

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  await replacer.replace("@/store/groups-store", groups);
  useGroupsStore = groups.useGroupsStore;
  const realDnd = await import("@/components/dashboard/tabs-dnd-provider");
  await replacer.replace("@/components/dashboard/tabs-dnd-provider", { ...realDnd, useTabsDndContext: () => dnd });
  // happy-dom has no layout, so dnd-kit never finds the pointer over anything; the test says where the pointer is.
  const realCore = await import("@dnd-kit/core");
  // Bun patches loaded modules in place, so the real hook must be taken before the module is replaced.
  const useRealDroppable = realCore.useDroppable;
  await replacer.replace("@dnd-kit/core", {
    ...realCore,
    useDroppable: (args: UseDroppableArguments) => {
      droppableIds.add(String(args.id));
      return { ...useRealDroppable(args), isOver: pointerOver };
    },
  });
  ({ GroupDetail } = await importFresh<typeof import("@/components/dashboard/group-detail")>(
    "components/dashboard/group-detail/index.tsx",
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
  pointerOver = false;
  droppableIds.clear();
  app.useWorkspaceStore.setState({ activeWorkspaceId: "home", workspaces: [makeWorkspace("home")], collections: [] });
  useGroupsStore.setState({ groups: [GROUP], groupTabs: [] });
});

function renderPage(): void {
  view = render(app, createElement(
    MemoryRouter,
    { initialEntries: [`/groups/${GROUP.id}`] },
    createElement(Routes, null, createElement(Route, { path: "/groups/:groupId", element: createElement(GroupDetail) })),
  ));
}

function cardRoot(): Element {
  return getBySelector('[class~="rounded-lg"][class~="overflow-hidden"]', view?.container);
}

/** The card border and tint GroupCardBase gives a highlighted drop target. */
const isHighlighted = () => cardRoot().className.includes("border-primary/50");
/** The dashed box that says a drop adds the tabs to the group. */
const hasDropBox = () => cardRoot().querySelector('[class~="border-dashed"]') !== null;
/** The text an empty group shows while nothing is about to be dropped on it (still a literal in the page). */
const hasEmptyState = () => queryByText("No tabs in this group", cardRoot()) !== null;

describe("GroupDetail drop highlight", () => {
  test("is plain, and shows its empty state, while nothing is dragged", () => {
    renderPage();
    expect(isHighlighted()).toBe(false);
    expect(hasDropBox()).toBe(false);
    expect(hasEmptyState()).toBe(true);
  });

  test("registers its saved group as a drop target", () => {
    renderPage();
    expect(droppableIds.has(savedGroupDropId(GROUP.id))).toBe(true);
  });

  test("a tab group the policy refuses is not highlighted when dragged over it", () => {
    pointerOver = true;
    dnd = { activeData: emptyTabGroupDrag, overCollectionId: null, highlightedDropId: null };
    renderPage();
    expect(isHighlighted()).toBe(false);
    expect(hasDropBox()).toBe(false);
    expect(hasEmptyState()).toBe(true);
  });

  test("is not highlighted while the policy highlights another target, although the pointer is over it", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: savedGroupDropId("other") };
    renderPage();
    expect(isHighlighted()).toBe(false);
    expect(hasDropBox()).toBe(false);
    expect(hasEmptyState()).toBe(true);
  });

  test("is highlighted, with the drop box in place of the empty state, while the policy highlights its drop id", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: savedGroupDropId(GROUP.id) };
    renderPage();
    expect(isHighlighted()).toBe(true);
    expect(hasDropBox()).toBe(true);
    expect(hasEmptyState()).toBe(false);
  });

  test("the highlight comes from the policy alone, not from where the pointer is", () => {
    pointerOver = false;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: savedGroupDropId(GROUP.id) };
    renderPage();
    expect(isHighlighted()).toBe(true);
    expect(hasDropBox()).toBe(true);
    expect(hasEmptyState()).toBe(false);
  });

  test("the drop box takes its text from the locale", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: savedGroupDropId(GROUP.id) };
    renderPage();
    expect(queryByText("groupDetail_dropToAdd", cardRoot())).not.toBeNull();
  });

  test("the drop box text exists in both locales", () => {
    expect(en.groupDetail_dropToAdd.message).toBe("Drop to add to group");
    expect(zhCN.groupDetail_dropToAdd.message).toBe("松开即可添加到此标签页组");
  });
});
