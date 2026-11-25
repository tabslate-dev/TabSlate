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

test("each favourite can be dragged, to a collection or to the sidebar", () => {
  renderPage();
  const draggables = Array.from(grid().children);
  expect(draggables).toHaveLength(3);
  for (const draggable of draggables) {
    expect(draggable.getAttribute("aria-roledescription")).toBe("draggable");
    expect(draggable.querySelector("[data-bookmark-id]")).not.toBeNull();
  }
});
