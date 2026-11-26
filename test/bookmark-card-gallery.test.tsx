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

test("a highlighted card keeps its amber glow while hovered, in both themes", () => {
  for (const variant of ["grid", "gallery"] as const) {
    view?.unmount();
    view = render(app, createElement(BookmarkCard, { bookmark: covered, variant, isHighlighted: true }));
    const classes = getBySelector('[data-bookmark-id="covered"]').className.split(" ");
    // The card surface deepens its shadow on hover; the glow must be the only hover shadow left.
    expect(classes.filter((name) => name.startsWith("hover:shadow-"))).toEqual(["hover:shadow-[0_0_15px_rgba(245,158,11,0.3)]"]);
    expect(classes.filter((name) => name.startsWith("dark:hover:shadow-"))).toEqual(["dark:hover:shadow-[0_0_20px_rgba(251,191,36,0.2)]"]);
  }
});
