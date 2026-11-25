// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { act, createElement, Profiler } from "react";
import { MemoryRouter } from "react-router-dom";
import { OPEN_BOOKMARK_DIALOG_EVENT, readOpenBookmarkDialogRequest, type OpenBookmarkDialogRequest } from "@/lib/bookmark-dialog-events";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let DashboardTopBar: typeof import("@/components/dashboard/top-bar").DashboardTopBar;
let useContentSummaryStore: typeof import("@/store/content-summary-store").useContentSummaryStore;
let view: RenderResult | null = null;
let commands: chrome.commands.Command[] = [];
let commits = 0;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  Reflect.set(globalThis, "chrome", {
    commands: { getAll: (callback: (found: chrome.commands.Command[]) => void) => callback(commands) },
  });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ useContentSummaryStore } = await import("@/store/content-summary-store"));
  ({ DashboardTopBar } = await importFresh<typeof import("@/components/dashboard/top-bar")>("components/dashboard/top-bar.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  commands = [{ name: "open-search", shortcut: "Ctrl+Shift+K" }];
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { name: "Reading", isDefault: true })],
  });
  app.useBookmarksStore.setState({ selectedCollection: "all" });
  act(() => {
    app.useSettingsStore.getState().reset();
    useContentSummaryStore.getState().setVisibleCount(null);
  });
});

function renderBar(path: string): void {
  view?.unmount();
  commits = 0;
  view = render(app, createElement(
    MemoryRouter,
    { initialEntries: [path] },
    createElement(
      SidebarProvider,
      null,
      createElement(Profiler, { id: "top-bar", onRender: () => { commits += 1; } }, createElement(DashboardTopBar)),
    ),
  ));
}
const title = () => getBySelector("header h1").textContent;
const searchInput = () => getBySelector<HTMLInputElement>('header input[name="q"]');

test("the library's title is the selected collection, or All bookmarks", () => {
  renderBar("/");
  expect(title()).toBe("bookmarksContent_allBookmarks");

  act(() => app.useBookmarksStore.setState({ selectedCollection: "reading" }));
  expect(title()).toBe("Reading");
});

test("every other route shows its own title", () => {
  const titles: Array<[string, string]> = [
    ["/favorites", "sidebar_navFavorites"],
    ["/archive", "sidebar_navArchive"],
    ["/trash", "sidebar_navTrash"],
    ["/tabs", "sidebar_navOpenTabs"],
    ["/groups/g1", "topBar_titleGroup"],
  ];
  for (const [path, expected] of titles) {
    renderBar(path);
    expect(title()).toBe(expected);
  }
});

test("shows the count a bookmark list reports, with a spoken label", () => {
  renderBar("/");
  expect(document.querySelector("[data-topbar-count]")).toBeNull();

  act(() => useContentSummaryStore.getState().setVisibleCount(1));
  expect(getBySelector("[data-topbar-count]").textContent).toBe("1");
  expect(getBySelector("[data-topbar-count]").getAttribute("aria-label")).toBe("bookmarksContent_bookmarkCount_one[1]");

  act(() => useContentSummaryStore.getState().setVisibleCount(12));
  expect(getBySelector("[data-topbar-count]").getAttribute("aria-label")).toBe("bookmarksContent_bookmarkCount_other[12]");
});

test("routes that are not a bookmark list show no count", () => {
  act(() => useContentSummaryStore.getState().setVisibleCount(5));
  renderBar("/archive");
  expect(document.querySelector("[data-topbar-count]")).toBeNull();
});

test("Add opens the bookmark form in add mode", () => {
  const requests: OpenBookmarkDialogRequest[] = [];
  const handleOpenRequest = (event: Event) => {
    requests.push(readOpenBookmarkDialogRequest(event));
  };
  renderBar("/");
  window.addEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpenRequest);
  try {
    click(getByText("header_addBookmark"));
    expect(requests).toEqual([{}]);
  } finally {
    window.removeEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpenRequest);
  }
});

test("does not re-render when bookmark data changes", () => {
  renderBar("/");
  const commitsAfterMount = commits;
  act(() => {
    app.useBookmarksStore.setState({ bookmarks: new Map() });
  });
  expect(commits).toBe(commitsAfterMount);
});

test("the search box is scoped to the selected collection on the library only", () => {
  renderBar("/");
  expect(searchInput().getAttribute("placeholder")).toBe("search_placeholderGlobal");

  act(() => app.useBookmarksStore.setState({ selectedCollection: "reading" }));
  expect(searchInput().getAttribute("placeholder")).toBe("search_placeholderCollection");

  renderBar("/favorites");
  expect(searchInput().getAttribute("placeholder")).toBe("search_placeholderGlobal");
});

test("the search box shows the bound shortcut and takes the focus when the shortcut fires", () => {
  renderBar("/archive");
  const hint = getBySelector("[data-search-shortcut]");
  expect(hint.textContent).toBe("Ctrl+Shift+K");
  expect(hint.className).toContain("@min-[760px]/topbar:inline-flex");

  act(() => {
    window.dispatchEvent(new Event("tabslate-focus-search"));
  });
  expect(document.activeElement).toBe(searchInput());
});

test("an unbound search shortcut shows no hint", () => {
  commands = [{ name: "open-search", shortcut: "" }];
  renderBar("/");
  expect(document.querySelector("[data-search-shortcut]")).toBeNull();
});

test("the rail switch flips the stored preference", () => {
  renderBar("/");
  const toggle = getBySelector('[aria-label="topBar_toggleTabsRail"]');
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  expect(toggle.className).toContain("lg:inline-flex");

  click(toggle);

  expect(app.useSettingsStore.getState().tabsRailOpen).toBe(false);
  expect(getBySelector('[aria-label="topBar_toggleTabsRail"]').getAttribute("aria-pressed")).toBe("false");
});

test("the clock shows hours and minutes and carries the full date", () => {
  renderBar("/");
  const clock = getBySelector("[data-topbar-clock]");
  expect(clock.textContent).toMatch(/^\d{2}:\d{2}$/);
  expect(clock.getAttribute("title")).toContain(new Date().getFullYear().toString());
  expect(clock.getAttribute("aria-label")).toContain(clock.textContent ?? "");
  expect(clock.className).toContain("@min-[760px]/topbar:block");
  expect(getBySelector("header").className).toContain("@container/topbar");
});

test("links to the project on GitHub", () => {
  renderBar("/");
  const link = getBySelector<HTMLAnchorElement>('[aria-label="topBar_github"]');
  expect(link.getAttribute("href")).toBe("https://github.com/TabSlate-dev/TabSlate");
  expect(link.getAttribute("target")).toBe("_blank");
});
