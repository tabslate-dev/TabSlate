// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, Profiler } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  openDropdown,
  queryByText,
  render,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let BookmarksToolbar: typeof import("@/components/dashboard/bookmarks-toolbar").BookmarksToolbar;
let view: RenderResult | null = null;
let commits = 0;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ BookmarksToolbar } = await importFresh<typeof import("@/components/dashboard/bookmarks-toolbar")>(
    "components/dashboard/bookmarks-toolbar.tsx",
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
  app.useBookmarksStore.setState({ selectedCollection: "all", filterType: "all", sortBy: "date-newest", viewMode: "grid" });
  act(() => app.useSettingsStore.getState().reset());
});

function renderToolbar(path: string): void {
  view?.unmount();
  commits = 0;
  view = render(app, createElement(
    MemoryRouter,
    { initialEntries: [path] },
    createElement(Profiler, { id: "toolbar", onRender: () => { commits += 1; } }, createElement(BookmarksToolbar)),
  ));
}
const group = (name: string) => getBySelector(`[role="group"][aria-label="${name}"]`);
const pressedIn = (name: string) =>
  Array.from(group(name).querySelectorAll('[aria-pressed="true"]')).map((button) => button.getAttribute("aria-label") ?? button.textContent);
/** The popover positions itself in a microtask, so opening it has to be awaited inside act. */
async function openDisplayOptions(): Promise<void> {
  await act(async () => {
    click(getBySelector('[aria-label="displayOptions_label"]'));
  });
}
const switchOf = (label: string) => {
  const control = getByText(label).closest("label")?.querySelector('[role="switch"]');
  if (!control) {
    throw new Error(`No switch labelled ${label}`);
  }
  return control;
};

describe("where the toolbar shows", () => {
  test("only the library and Favorites have it", () => {
    renderToolbar("/");
    expect(document.querySelector("[data-bookmarks-toolbar]")).not.toBeNull();
    renderToolbar("/favorites");
    expect(document.querySelector("[data-bookmarks-toolbar]")).not.toBeNull();
    for (const path of ["/archive", "/trash", "/tabs", "/groups/g1"]) {
      renderToolbar(path);
      expect(document.querySelector("[data-bookmarks-toolbar]")).toBeNull();
    }
  });
});

describe("type filter", () => {
  test("the library offers the four types as pressed buttons", () => {
    renderToolbar("/");
    const labels = Array.from(group("header_filter").querySelectorAll("button")).map((button) => button.textContent);
    expect(labels).toEqual(["toolbar_filterAll", "toolbar_filterFavorites", "toolbar_filterWithTags", "toolbar_filterWithoutTags"]);
    expect(pressedIn("header_filter")).toEqual(["toolbar_filterAll"]);

    click(getByText("toolbar_filterWithTags"));

    expect(app.useBookmarksStore.getState().filterType).toBe("with-tags");
    expect(pressedIn("header_filter")).toEqual(["toolbar_filterWithTags"]);
  });

  test("Favorites has no type filter", () => {
    renderToolbar("/favorites");
    expect(document.querySelector('[role="group"][aria-label="header_filter"]')).toBeNull();
  });
});

describe("sorting and layout", () => {
  test("labels the sort button with the current order's short name", () => {
    app.useBookmarksStore.setState({ sortBy: "updated-newest" });
    renderToolbar("/");
    expect(document.body.textContent).toContain("header_sortShortUpdatedNewest");

    act(() => app.useBookmarksStore.getState().setSortBy("site-az"));
    expect(document.body.textContent).toContain("header_sortShortSite");
  });

  test("the sort menu offers the seven orders and applies the chosen one", async () => {
    renderToolbar("/favorites");
    await act(async () => {
      openDropdown(getByText("header_sortShortAddedNewest"));
    });
    expect(document.querySelectorAll('[data-slot="dropdown-menu-item"]')).toHaveLength(7);

    click(getByText("header_sortAlphaAZ"));
    expect(app.useBookmarksStore.getState().sortBy).toBe("alpha-az");
  });

  test("the layout switch has three views and presses the current one", () => {
    app.useBookmarksStore.setState({ viewMode: "gallery" });
    renderToolbar("/");
    const names = Array.from(group("header_viewModes").querySelectorAll("button")).map((button) => button.getAttribute("aria-label"));
    expect(names).toEqual(["toolbar_viewCards", "toolbar_viewList", "toolbar_viewGallery"]);
    expect(pressedIn("header_viewModes")).toEqual(["toolbar_viewGallery"]);

    click(getBySelector('[aria-label="toolbar_viewList"]'));

    expect(app.useBookmarksStore.getState().viewMode).toBe("list");
    expect(pressedIn("header_viewModes")).toEqual(["toolbar_viewList"]);
  });

  test("does not re-render when bookmark data changes", () => {
    renderToolbar("/");
    const commitsAfterMount = commits;
    act(() => {
      app.useBookmarksStore.setState({ bookmarks: new Map() });
    });
    expect(commits).toBe(commitsAfterMount);
  });
});

describe("display options", () => {
  test("All bookmarks in the card view offers the preview, the card line and the quick-access row", async () => {
    renderToolbar("/");
    await openDisplayOptions();

    expect(pressedIn("displayOptions_previewRows")).toEqual(["displayOptions_rows[2]"]);
    expect(switchOf("displayOptions_cardMeta").getAttribute("aria-checked")).toBe("true");
    expect(switchOf("displayOptions_quickAccess").getAttribute("aria-checked")).toBe("true");
  });

  test("the options write the device's display preferences", async () => {
    renderToolbar("/");
    await openDisplayOptions();

    click(getByText("displayOptions_rows[4]"));
    expect(app.useSettingsStore.getState().display.previewRows).toBe(4);
    click(getByText("displayOptions_allRows"));
    expect(app.useSettingsStore.getState().display.previewRows).toBe(0);
    expect(pressedIn("displayOptions_previewRows")).toEqual(["displayOptions_allRows"]);

    click(switchOf("displayOptions_cardMeta"));
    click(switchOf("displayOptions_quickAccess"));
    expect(app.useSettingsStore.getState().display).toEqual({ previewRows: 0, showCardMeta: false, showQuickAccess: false });
  });

  test("a single collection has no preview setting, and other views no card line", async () => {
    app.useBookmarksStore.setState({ selectedCollection: "reading", viewMode: "list" });
    renderToolbar("/");
    await openDisplayOptions();

    expect(document.querySelector('[role="group"][aria-label="displayOptions_previewRows"]')).toBeNull();
    expect(queryByText("displayOptions_cardMeta")).toBeNull();
    expect(switchOf("displayOptions_quickAccess")).toBeTruthy();
  });

  test("Favorites offers only the card line, and nothing at all outside the card view", async () => {
    renderToolbar("/favorites");
    await openDisplayOptions();
    expect(document.querySelector('[role="group"][aria-label="displayOptions_previewRows"]')).toBeNull();
    expect(queryByText("displayOptions_quickAccess")).toBeNull();
    expect(switchOf("displayOptions_cardMeta")).toBeTruthy();

    act(() => app.useBookmarksStore.setState({ viewMode: "gallery" }));
    expect(document.querySelector('[aria-label="displayOptions_label"]')).toBeNull();
  });
});
