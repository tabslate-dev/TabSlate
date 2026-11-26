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
  expect(card.querySelector("[data-card-date]")?.textContent).toBe("Jan 2, 2020");
  // 96px: room for the widest dates with a year, "May 30, 2025" and "2025年10月30日".
  expect(card.querySelector("[data-card-date]")?.className).toContain("w-24");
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
  expect(card.querySelector("[data-card-date]")?.textContent).toBe("Jun 15, 2021");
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

test("a highlighted row keeps its amber tint while hovered, in both themes", () => {
  view = render(app, createElement(BookmarkCard, { bookmark: row, variant: "list", isHighlighted: true }));
  const classes = getBySelector('[data-bookmark-id="row"]').className.split(" ");
  // The row tints on hover; the amber tint must be the only hover background left.
  expect(classes.filter((name) => name.startsWith("hover:bg-"))).toEqual(["hover:bg-amber-50/50"]);
  expect(classes.filter((name) => name.startsWith("dark:hover:bg-"))).toEqual(["dark:hover:bg-amber-950/20"]);

  // Only the highlight replaces the hover tint: a plain row keeps it.
  view.unmount();
  view = render(app, createElement(BookmarkCard, { bookmark: row, variant: "list" }));
  expect(getBySelector('[data-bookmark-id="row"]').className).toContain("hover:bg-foreground/5");
});
