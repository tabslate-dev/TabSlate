// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { ShelfHeaderRow } from "@/lib/shelf-rows";
import type { Collection } from "@/lib/types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  openDropdown,
  queryByText,
  render,
  rightClick,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let ShelfHeader: typeof import("@/components/dashboard/content/shelf-header").ShelfHeader;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let view: RenderResult | null = null;

const projects = makeCollection("projects", "home", { name: "Projects", icon: "code", position: 1 });
const inbox = makeCollection("inbox", "home", { name: "Inbox", isDefault: true });
const onToggleCollapsed = mock((_collectionId: string) => {});
const onShowLess = mock((_collectionId: string) => {});
const archiveCollection = mock((_id: string) => {});
const deleteCollection = mock((_id: string) => {});

function headerRow(overrides: Partial<ShelfHeaderRow> = {}): ShelfHeaderRow {
  return {
    type: "shelf_header",
    collectionId: "projects",
    name: "Projects",
    icon: "code",
    count: 3,
    bookmarkIds: ["a", "b", "c"],
    collapsed: false,
    expanded: false,
    ...overrides,
  };
}

function renderHeader(row: ShelfHeaderRow, collection: Collection | undefined): HTMLElement {
  view = render(app, createElement(ShelfHeader, { row, collection, onToggleCollapsed, onShowLess }));
  return getBySelector(`[data-shelf-header="${row.collectionId}"]`);
}

const checkbox = (name: string) => getBySelector(`[aria-label="bookmarksContent_selectCollection[${name}]"]`);

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ ShelfHeader } = await importFresh<typeof import("@/components/dashboard/content/shelf-header")>(
    "components/dashboard/content/shelf-header.tsx",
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
  onToggleCollapsed.mockClear();
  onShowLess.mockClear();
  archiveCollection.mockClear();
  deleteCollection.mockClear();
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [inbox, projects],
    archiveCollection,
    deleteCollection,
  });
  act(() => useSelectionStore.getState().clear());
});

test("shows the collapse arrow, the name as a heading and the count", () => {
  const header = renderHeader(headerRow(), projects);

  expect(header.querySelector("h2")?.textContent).toBe("Projects");
  expect(header.textContent).toContain("3");
  const arrow = getBySelector('[aria-label="shelf_collapse[Projects]"]', header);
  expect(arrow.getAttribute("aria-expanded")).toBe("true");

  click(arrow);
  expect(onToggleCollapsed).toHaveBeenCalledWith("projects");
});

test("a collapsed shelf's arrow offers to expand it", () => {
  const header = renderHeader(headerRow({ collapsed: true }), projects);
  const arrow = getBySelector('[aria-label="shelf_expand[Projects]"]', header);
  expect(arrow.getAttribute("aria-expanded")).toBe("false");
});

test("Show less appears only while the shelf shows everything", () => {
  renderHeader(headerRow(), projects);
  expect(queryByText("shelf_showLess")).toBeNull();

  view?.unmount();
  renderHeader(headerRow({ expanded: true }), projects);
  click(getByText("shelf_showLess"));
  expect(onShowLess).toHaveBeenCalledWith("projects");

  view?.unmount();
  renderHeader(headerRow({ expanded: true, collapsed: true }), projects);
  expect(queryByText("shelf_showLess")).toBeNull();
});

test("the checkbox selects the whole shelf, shows a partial selection and clears it", () => {
  renderHeader(headerRow(), projects);
  expect(checkbox("Projects").getAttribute("aria-checked")).toBe("false");

  click(checkbox("Projects"));
  expect([...useSelectionStore.getState().selectedIds].sort()).toEqual(["a", "b", "c"]);
  expect(checkbox("Projects").getAttribute("aria-checked")).toBe("true");

  act(() => useSelectionStore.getState().toggle("b"));
  expect(checkbox("Projects").getAttribute("aria-checked")).toBe("mixed");

  click(checkbox("Projects"));
  click(checkbox("Projects"));
  expect(useSelectionStore.getState().selectedIds.size).toBe(0);
});

test("a shelf without bookmarks has no checkbox", () => {
  renderHeader(headerRow({ count: 0, bookmarkIds: [] }), projects);
  expect(document.querySelector('[role="checkbox"]')).toBeNull();
});

test("the controls stay hidden until the header is hovered or focused, and show during a selection", () => {
  const header = renderHeader(headerRow(), projects);
  const controls = () => getBySelector("[data-shelf-controls]", header);
  expect(controls().className).toContain("opacity-0");
  expect(controls().className).toContain("group-hover/shelf:opacity-100");
  expect(controls().className).toContain("group-focus-within/shelf:opacity-100");

  act(() => useSelectionStore.getState().toggle("elsewhere"));
  expect(controls().className).not.toContain("opacity-0");
});

test("the ⋯ menu and the right-click menu offer the collection's actions", async () => {
  const header = renderHeader(headerRow(), projects);

  await act(async () => {
    openDropdown(getBySelector('[aria-label="collectionMenu_more"]', header));
  });
  expect(getByText("collectionMenu_edit")).toBeTruthy();
  click(getByText("sidebar_archiveCollection"));
  expect(archiveCollection).toHaveBeenCalledWith("projects");

  await act(async () => {
    rightClick(header);
  });
  click(getByText("sidebar_deleteCollection"));
  expect(deleteCollection).toHaveBeenCalledWith("projects");
});

test("Edit opens the collection dialog with the current name", async () => {
  const header = renderHeader(headerRow(), projects);
  await act(async () => {
    rightClick(header);
  });
  click(getByText("collectionMenu_edit"));
  expect(getBySelector<HTMLInputElement>("#collection-name").value).toBe("Projects");
});

test("the default collection can only be edited", async () => {
  const header = renderHeader(headerRow({ collectionId: "inbox", name: "Inbox" }), inbox);
  await act(async () => {
    rightClick(header);
  });
  expect(getByText("collectionMenu_edit")).toBeTruthy();
  expect(queryByText("sidebar_archiveCollection")).toBeNull();
  expect(queryByText("sidebar_deleteCollection")).toBeNull();
});

test("the uncategorized shelf has no menu", async () => {
  const header = renderHeader(headerRow({ collectionId: "uncategorized", name: "Uncategorized" }), undefined);
  expect(header.querySelector('[aria-label="collectionMenu_more"]')).toBeNull();
  await act(async () => {
    rightClick(header);
  });
  expect(queryByText("collectionMenu_edit")).toBeNull();
  expect(checkbox("Uncategorized")).toBeTruthy();
});
