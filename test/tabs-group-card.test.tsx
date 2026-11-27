// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import type { UseDroppableArguments } from "@dnd-kit/core";
import type { BrowserTabGroup } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";
import type { DragData } from "@/lib/drag-data";
import { chromeGroupDropId } from "@/lib/drop-ids";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

type DndState = ReturnType<typeof import("@/components/dashboard/tabs-dnd-provider").useTabsDndContext>;

const replacer = createModuleReplacer();
let app: AppModules;
let GroupCard: typeof import("@/components/dashboard/tabs-panel/group-card").GroupCard;
let view: RenderResult | null = null;
let dnd: DndState = { activeData: null, overCollectionId: null, highlightedDropId: null };
/** What dnd-kit's useDroppable reports as isOver: the pointer is over the droppable, whatever the drop policy says. */
let pointerOver = false;
/** The ids the card registered as drop targets. */
const droppableIds = new Set<string>();

const GROUP: BrowserTabGroup = { id: 7, title: "Research", color: "blue", collapsed: false, windowId: 1 };
const OTHER_GROUP_ID = 8;

function makeTab(id: number): BrowserTab {
  return { id, title: `Tab ${id}`, url: `https://example.com/${id}`, favIconUrl: "", windowId: 1, active: false, index: id, groupId: GROUP.id };
}

const tabDrag: DragData = { type: "tab", tabId: 21, fromGroupId: -1, title: "Dragged", url: "https://example.com/dragged", favIconUrl: "" };
const tabGroupDrag: DragData = {
  type: "tab-group",
  groupId: OTHER_GROUP_ID,
  groupName: "Other",
  groupColor: "red",
  tabs: [makeTab(31)],
};

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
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
  ({ GroupCard } = await importFresh<typeof import("@/components/dashboard/tabs-panel/group-card")>(
    "components/dashboard/tabs-panel/group-card.tsx",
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
});

function renderCard(tabs: BrowserTab[] = [makeTab(1)]): void {
  view = render(app, createElement(GroupCard, { group: GROUP, tabs, onJoinRequest: () => {} }));
}

function cardRoot(): Element {
  const root = view?.container.firstElementChild;
  if (!root) {
    throw new Error("The card is not rendered");
  }
  return root;
}

/** The card border and tint GroupCardBase gives a highlighted drop target. */
const isHighlighted = () => cardRoot().className.includes("border-primary/50");
/** The line above the tab rows that shows where a dropped tab goes. */
const hasDropLine = () => cardRoot().querySelector('[class~="h-0.5"][class~="bg-primary/60"]') !== null;

describe("GroupCard drop highlight", () => {
  test("is plain while nothing is dragged", () => {
    renderCard();
    expect(isHighlighted()).toBe(false);
    expect(hasDropLine()).toBe(false);
  });

  test("registers its browser tab group as a drop target", () => {
    renderCard();
    expect(droppableIds.has(chromeGroupDropId(GROUP.id))).toBe(true);
  });

  test("a tab group dragged over it is not highlighted, because the policy cancels that drop", () => {
    pointerOver = true;
    dnd = { activeData: tabGroupDrag, overCollectionId: null, highlightedDropId: null };
    renderCard();
    expect(isHighlighted()).toBe(false);
    expect(hasDropLine()).toBe(false);
  });

  test("is not highlighted while the policy highlights another target, although the pointer is over it", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: chromeGroupDropId(OTHER_GROUP_ID) };
    renderCard();
    expect(isHighlighted()).toBe(false);
    expect(hasDropLine()).toBe(false);
  });

  test("is highlighted, with the drop line, while the policy highlights its drop id", () => {
    pointerOver = true;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: chromeGroupDropId(GROUP.id) };
    renderCard();
    expect(isHighlighted()).toBe(true);
    expect(hasDropLine()).toBe(true);
  });

  test("the highlight comes from the policy alone, not from where the pointer is", () => {
    pointerOver = false;
    dnd = { activeData: tabDrag, overCollectionId: null, highlightedDropId: chromeGroupDropId(GROUP.id) };
    renderCard();
    expect(isHighlighted()).toBe(true);
    expect(hasDropLine()).toBe(true);
  });
});
