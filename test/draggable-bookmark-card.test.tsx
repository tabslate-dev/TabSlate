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
