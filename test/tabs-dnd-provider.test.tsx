// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { useDraggable, useDroppable, type DndContextProps } from "@dnd-kit/core";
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
let useSelectionScope: typeof import("@/hooks/use-selection-scope").useSelectionScope;
let view: RenderResult | null = null;
/** The props the provider gave the DndContext on its latest render. */
let dndContextProps: DndContextProps | null = null;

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
  ({ useSelectionScope } = await import("@/hooks/use-selection-scope"));
  // The provider renders the real DndContext through a stand-in that records the props it is given.
  const realCore = await import("@dnd-kit/core");
  // Bun patches loaded modules in place, so the real component must be taken before the module is replaced.
  const RealDndContext = realCore.DndContext;
  await replacer.replace("@dnd-kit/core", {
    ...realCore,
    DndContext: (props: DndContextProps) => {
      dndContextProps = props;
      return createElement(RealDndContext, props);
    },
  });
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

  test("Esc during a real drag keeps the selection of a view that clears it on Esc", async () => {
    const viewOrder = ["a", "b"];
    function Scope() {
      useSelectionScope(viewOrder);
      return null;
    }
    view = render(app, createElement(MemoryRouter, null, createElement(dnd.TabsDndProvider, null,
      createElement(Card, { key: "card", selectionIds: ["a"] }),
      createElement(Target, { key: "shelf", id: SHELF }),
      createElement(Probe, { key: "probe" }),
      createElement(Scope, { key: "scope" }),
    )));
    // The scope clears the selection when it mounts, so select afterwards.
    act(() => {
      useSelectionStore.getState().setMany(["a"], true);
    });
    await startDrag();
    await moveTo(320, 20);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape", code: "Escape" }));
    });
    await wait(20);
    expect(probe().getAttribute("data-active")).toBe("");
    expect(useDragFeedbackStore.getState().dragging).toBe(false);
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

describe("auto-scroll", () => {
  describe("canAutoScroll", () => {
    let page: HTMLElement;

    beforeEach(() => {
      page = document.createElement("div");
      page.innerHTML = [
        '<aside data-tabs-rail=""><div class="rail-list"><button class="rail-tab"></button></div></aside>',
        '<main><div class="content"></div></main>',
        '<nav><div class="sidebar-list"></div></nav>',
      ].join("");
      document.body.append(page);
    });

    afterEach(() => {
      page.remove();
    });

    test("the right rail's tab list, and the tabs inside it, are left out", () => {
      expect(dnd.canAutoScroll(getBySelector(".rail-list", page))).toBe(false);
      expect(dnd.canAutoScroll(getBySelector(".rail-tab", page))).toBe(false);
    });

    test("the content area and a sidebar list still auto-scroll", () => {
      expect(dnd.canAutoScroll(getBySelector(".content", page))).toBe(true);
      expect(dnd.canAutoScroll(getBySelector(".sidebar-list", page))).toBe(true);
    });
  });

  test("the DndContext gets only the rail-excluding option, and the same object on every render", () => {
    renderBoard();
    const options = dndContextProps?.autoScroll;
    expect(typeof options).toBe("object");
    if (typeof options !== "object") {
      return;
    }
    expect(Object.keys(options)).toEqual(["canScroll"]);
    expect(options.canScroll).toBe(dnd.canAutoScroll);

    view?.unmount();
    renderBoard();
    expect(dndContextProps?.autoScroll).toBe(options);
  });
});
