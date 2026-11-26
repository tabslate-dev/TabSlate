// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let useDragFeedbackStore: typeof import("@/store/drag-feedback-store").useDragFeedbackStore;
let noticeDurations: typeof import("@/store/action-notice-store").ACTION_NOTICE_DURATIONS;
let originalUndoDuration = 0;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;
let retireMoveTargets = false;

const library = [
  makeBookmark("a", { title: "A", collectionId: "reading" }),
  makeBookmark("b", { title: "B", collectionId: "projects", isFavorite: true }),
  makeBookmark("c", { title: "C", collectionId: "reading" }),
];

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const visibility = await importFresh<typeof import("@/lib/workspace-visibility")>("lib/workspace-visibility.ts");
  // Lets a test retire the Move target between choosing it and the move running.
  await replacer.replace("@/lib/workspace-visibility", {
    ...visibility,
    resolveActiveWorkspaceCollectionTarget: (...args: Parameters<typeof visibility.resolveActiveWorkspaceCollectionTarget>) =>
      retireMoveTargets ? undefined : visibility.resolveActiveWorkspaceCollectionTarget(...args),
  });
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  ({ useDragFeedbackStore } = await import("@/store/drag-feedback-store"));
  ({ ACTION_NOTICE_DURATIONS: noticeDurations } = await import("@/store/action-notice-store"));
  // Archive and Delete offer an undo, so their notices last `undo` ms. Pin it: the timing test's numbers assume three seconds.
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

function renderBar(viewOrder: readonly string[] = ["a", "b", "c"], onScreenOrder: readonly string[] = viewOrder): void {
  view?.unmount();
  view = render(app, createElement(MemoryRouter, null, createElement(ActionNotice), createElement(SelectionOrdersProvider, {
    viewOrder,
    onScreenOrder,
    children: createElement(BulkActionBar),
  })));
}

beforeEach(() => {
  view?.unmount();
  view = null;
  retireMoveTargets = false;
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home", { name: "Home" })],
    collections: [
      makeCollection("reading", "home", { name: "Reading", isDefault: true }),
      makeCollection("projects", "home", { name: "Projects", position: 1 }),
    ],
    tags: [],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(library),
    countsByCollection: countsByCollection(library),
    archivedBookmarks: [],
    trashedBookmarks: [],
    _archivedLoaded: true,
    _trashedLoaded: true,
  });
  act(() => {
    useSelectionStore.getState().clear();
  });
  renderBar();
});

function select(...ids: string[]): void {
  act(() => {
    useSelectionStore.getState().setMany(ids, true);
  });
}
const selected = () => [...useSelectionStore.getState().selectedIds].sort();
const bookmark = (id: string) => app.useBookmarksStore.getState().bookmarks.get(id);

/** Moves the fake clock forward and renders whatever the timers changed. */
function advance(ms: number): void {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe("BulkActionBar", () => {
  test("a replacement notice stays for its own three seconds after the toolbar disappears", () => {
    // A fake clock makes the 150 ms margins around the two deadlines exact and avoids 4 s of real waiting near Bun's 5 s test limit.
    jest.useFakeTimers();
    try {
      select("a");
      click(getByText("bulkActions_archive"));
      advance(1000);
      select("b");
      click(getByText("bulkActions_delete"));
      expect(document.querySelector('[role="toolbar"]')).toBeNull();
      // 2150 ms after the replacement, 150 ms past the first notice's three seconds.
      advance(2150);
      expect(getBySelector('[role="status"]').textContent).toContain("bulkActions_trashedOne");
      // 3150 ms after the replacement, 150 ms past its own three seconds.
      advance(1000);
      expect(document.querySelector('[role="status"]')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  test("unmounting removes a notice and does not carry it into a new view", async () => {
    select("a");
    click(getByText("bulkActions_archive"));
    expect(document.querySelector('[role="status"]')).not.toBeNull();
    renderBar();
    expect(document.querySelector('[role="status"]')).toBeNull();
  });

  test("Favorite publishes one bookmark change for the whole selection", () => {
    select("a", "c");
    let changes = 0;
    const unsubscribe = app.useBookmarksStore.subscribe(() => { changes += 1; });
    try {
      click(getByText("bulkActions_favorite"));
      expect([bookmark("a")?.isFavorite, bookmark("c")?.isFavorite]).toEqual([true, true]);
      expect(changes).toBe(1);
    } finally {
      unsubscribe();
    }
  });

  test("appears with a selection and announces the count", () => {
    expect(document.querySelector('[role="toolbar"]')).toBeNull();
    select("a", "b");
    expect(getBySelector('[role="toolbar"]').getAttribute("aria-label")).toBe("bulkActions_toolbarLabel");
    expect(getBySelector('[aria-live="polite"]').textContent).toBe("bulkActions_selectedCount[2]");
  });

  test("Move to moves the bookmarks that live elsewhere and clears the selection", async () => {
    select("a", "b");
    await act(async () => { click(getByText("bulkActions_moveTo")); });
    click(getByText("Projects"));

    expect(bookmark("a")?.collectionId).toBe("projects");
    expect(bookmark("b")?.updatedAt).toBeUndefined();
    expect(selected()).toEqual([]);
    expect(getBySelector('[role="status"]').textContent).toContain("bulkActions_movedOne[Projects]");
  });

  test("a Move target that is no longer available writes nothing and says so", async () => {
    select("a");
    await act(async () => { click(getByText("bulkActions_moveTo")); });
    retireMoveTargets = true;
    click(getByText("Projects"));

    expect(bookmark("a")?.collectionId).toBe("reading");
    expect(selected()).toEqual(["a"]);
    expect(getBySelector('[role="status"]').textContent).toContain("workspaceVisibility_targetUnavailable");
  });

  test("Favorite favorites every bookmark unless all are favorites, and the label follows", () => {
    select("a", "b");
    click(getByText("bulkActions_favorite"));
    expect([bookmark("a")?.isFavorite, bookmark("b")?.isFavorite]).toEqual([true, true]);

    click(getByText("bulkActions_unfavorite"));
    expect([bookmark("a")?.isFavorite, bookmark("b")?.isFavorite]).toEqual([false, false]);
    expect(selected()).toEqual(["a", "b"]);
  });

  test("Archive archives the selection, clears it and links to the Archive page", () => {
    select("a", "c");
    click(getByText("bulkActions_archive"));

    const state = app.useBookmarksStore.getState();
    expect([...state.bookmarks.keys()]).toEqual(["b"]);
    expect(state.archivedBookmarks.map((archived) => archived.id)).toEqual(["a", "c"]);
    expect(selected()).toEqual([]);
    const notice = getBySelector('[role="status"]');
    expect(notice.textContent).toContain("bulkActions_archivedOther[2]");
    expect(notice.className).toContain("pointer-events-auto");
    expect(getBySelector('[role="status"] a').getAttribute("href")).toBe("/archive");
  });

  test("Delete moves the selection to the trash, clears it and links to the Trash page", () => {
    select("b");
    click(getByText("bulkActions_delete"));

    const state = app.useBookmarksStore.getState();
    expect(state.bookmarks.has("b")).toBe(false);
    expect(state.trashedBookmarks.map((trashed) => trashed.id)).toEqual(["b"]);
    expect(selected()).toEqual([]);
    expect(getBySelector('[role="status"]').textContent).toContain("bulkActions_trashedOne");
    expect(getBySelector('[role="status"] a').getAttribute("href")).toBe("/trash");
  });

  test("Select all selects the bookmarks on screen, not those in collapsed groups", () => {
    renderBar(["a", "b", "c"], ["a", "b"]);
    select("a");
    click(getByText("bulkActions_selectAll"));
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

  test("the toolbar is inert rather than aria-hidden while a drag is under way", () => {
    select("a");
    const toolbar = () => getBySelector('[role="toolbar"]');
    expect(toolbar().hasAttribute("inert")).toBe(false);
    expect(toolbar().hasAttribute("aria-hidden")).toBe(false);

    act(() => {
      useDragFeedbackStore.getState().startDrag(["a"], "a");
    });
    expect(toolbar().hasAttribute("inert")).toBe(true);
    expect(toolbar().hasAttribute("aria-hidden")).toBe(false);

    act(() => {
      useDragFeedbackStore.getState().endDrag();
    });
    expect(toolbar().hasAttribute("inert")).toBe(false);
    expect(toolbar().hasAttribute("aria-hidden")).toBe(false);
  });

  test("the close button clears the selection", () => {
    select("a", "b");
    click(getBySelector('[aria-label="bulkActions_clear"]'));
    expect(selected()).toEqual([]);
    expect(document.querySelector('[role="toolbar"]')).toBeNull();
  });
});
