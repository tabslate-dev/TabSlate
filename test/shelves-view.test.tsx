// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import type { DragData } from "@/lib/drag-data";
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
let useDragFeedbackStore: typeof import("@/store/drag-feedback-store").useDragFeedbackStore;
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
  ({ useDragFeedbackStore } = await import("@/store/drag-feedback-store"));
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
    useDragFeedbackStore.getState().endDrag();
    useDragFeedbackStore.getState().markLanded([], null);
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
