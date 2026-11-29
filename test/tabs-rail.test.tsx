// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { ExtensionMessage } from "@/lib/messages";
import type { Ad } from "@/store/ads-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietAdsStore } from "./helpers/virtualizer";

interface FakeTab {
  id: number;
  windowId: number;
  title: string;
  url: string;
  active: boolean;
  favIconUrl?: string;
}
interface FakeWindow {
  id: number;
  focused: boolean;
  tabs: FakeTab[];
}

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const updateWindow = mock((_windowId: number, _info: object, callback: () => void) => callback());
const updateTab = mock((_tabId: number, _info: object, callback: () => void) => callback());
const getAllWindows = mock((_query: object, callback: (found: FakeWindow[]) => void) => callback(windows));
let app: AppModules;
let useAdsStore: typeof import("@/store/ads-store").useAdsStore;
let TabsRail: typeof import("@/components/dashboard/tabs-rail").TabsRail;
let cardSurfaceClasses: string[] = [];
let view: RenderResult | null = null;
let windows: FakeWindow[] = [];
let messageListeners: Array<(message: ExtensionMessage) => void> = [];

const docs: FakeTab = { id: 1, windowId: 10, title: "TanStack Virtual", url: "https://www.tanstack.com/virtual", active: false };
const mail: FakeTab = { id: 2, windowId: 10, title: "Inbox", url: "https://mail.example.com/inbox", active: true };
const other: FakeTab = { id: 3, windowId: 20, title: "Other window", url: "https://other.example.com/", active: true };
const internal: FakeTab = { id: 4, windowId: 10, title: "Extensions", url: "chrome://extensions", active: false };
const notes: FakeTab = { id: 5, windowId: 10, title: "notes.txt", url: "file:///Users/me/notes.txt", active: false };

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  useAdsStore = await installQuietAdsStore(replacer);
  Reflect.set(globalThis, "chrome", {
    windows: { getAll: getAllWindows, update: updateWindow },
    tabs: { update: updateTab },
    runtime: {
      onMessage: {
        addListener: (listener: (message: ExtensionMessage) => void) => {
          messageListeners.push(listener);
        },
        removeListener: (listener: (message: ExtensionMessage) => void) => {
          messageListeners = messageListeners.filter((candidate) => candidate !== listener);
        },
      },
    },
  });
  const { CARD_SURFACE_CLASSES } = await importFresh<typeof import("@/components/dashboard/bookmark-card/card-state")>(
    "components/dashboard/bookmark-card/card-state.ts",
  );
  cardSurfaceClasses = CARD_SURFACE_CLASSES.split(/\s+/);
  ({ TabsRail } = await importFresh<typeof import("@/components/dashboard/tabs-rail")>("components/dashboard/tabs-rail.tsx"));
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
  windows = [{ id: 10, focused: true, tabs: [docs, mail, internal] }];
  getAllWindows.mockClear();
  updateWindow.mockClear();
  updateTab.mockClear();
  act(() => {
    app.useSettingsStore.getState().reset();
    useAdsStore.setState({ sidebarAds: [] });
    app.useBookmarksStore.setState({ bookmarks: new Map() });
    app.useWorkspaceStore.setState({
      activeWorkspaceId: "home",
      workspaces: [makeWorkspace("home"), makeWorkspace("work")],
      collections: [makeCollection("reading", "home", { isDefault: true }), makeCollection("elsewhere", "work")],
    });
  });
});

/** The rail reads the windows asynchronously; wait for that before asserting. */
async function renderRail(): Promise<void> {
  view = render(app, createElement(TabsRail));
  await act(async () => {});
}
const rows = () => Array.from(document.querySelectorAll("[data-rail-tab]"));

test("lists the focused window's tabs as two-line cards, with the count in the header", async () => {
  await renderRail();

  expect(rows().map((row) => row.getAttribute("data-rail-tab"))).toEqual(["1", "2"]);
  const first = rows()[0];
  expect(first?.className).toContain("h-[46px]");
  expect(first?.querySelector("[data-rail-tab-title]")?.textContent).toBe("TanStack Virtual");
  expect(first?.querySelector("[data-rail-tab-host]")?.textContent).toBe("tanstack.com");
  // In document order the title line comes before the host line.
  const lines = Array.from(first?.querySelectorAll("[data-rail-tab-title], [data-rail-tab-host]") ?? []);
  expect(lines.map((line) => line.textContent)).toEqual(["TanStack Virtual", "tanstack.com"]);
  expect(first?.getAttribute("title")).toContain("tanstack.com");
  const header = getBySelector("[data-tabs-rail] header");
  expect(header.textContent).toContain("tabsRail_title");
  expect(header.textContent).toContain("2");
});

test("a tab whose address has no host shows the title alone, in a card of the same height", async () => {
  windows = [{ id: 10, focused: true, tabs: [notes] }];
  await renderRail();

  const row = rows()[0];
  expect(row?.className).toContain("h-[46px]");
  expect(row?.querySelector("[data-rail-tab-title]")?.textContent).toBe("notes.txt");
  expect(row?.querySelectorAll("[data-rail-tab-host]").length).toBe(0);
  expect(row?.getAttribute("title")).toBe("notes.txt");
});

test("each tab card has the bookmark cards' surface, and no hover tint of its own", async () => {
  await renderRail();

  expect(rows()).toHaveLength(2);
  for (const row of rows()) {
    expect(cardSurfaceClasses.filter((name) => !row.classList.contains(name))).toEqual([]);
    expect(row.classList.contains("hover:bg-foreground/5")).toBe(false);
  }
});

test("is 248px wide, hidden below lg, and divided from the content by one line", async () => {
  await renderRail();
  const rail = getBySelector("[data-tabs-rail]");
  expect(rail.className).toContain("w-[248px]");
  expect(rail.className).toContain("hidden");
  expect(rail.className).toContain("lg:flex");
  expect(rail.className).toContain("border-l");
});

test("marks the current tab with the dot alone, not with a tint", async () => {
  await renderRail();
  expect(rows()[0]?.querySelector('[aria-label="tabsRail_activeTab"]')).toBeNull();
  expect(rows()[1]?.querySelector('[data-rail-tab-status] [aria-label="tabsRail_activeTab"]')).not.toBeNull();
  expect(rows()[1]?.classList.contains("bg-foreground/[0.04]")).toBe(false);
});

test("a click switches to the tab, and the whole row is the drag source", async () => {
  await renderRail();
  expect(rows()[0]?.hasAttribute("data-drag-handle")).toBe(true);

  await act(async () => {
    click(getBySelector('[data-rail-tab="1"]'));
  });

  expect(updateWindow.mock.calls[0]?.[0]).toBe(10);
  expect(updateWindow.mock.calls[0]?.[1]).toEqual({ focused: true });
  expect(updateTab.mock.calls[0]?.[0]).toBe(1);
  expect(updateTab.mock.calls[0]?.[1]).toEqual({ active: true });
});

test("with several windows a menu picks the window to list", async () => {
  windows = [
    { id: 10, focused: true, tabs: [docs, mail] },
    { id: 20, focused: false, tabs: [other] },
  ];
  await renderRail();
  expect(rows()).toHaveLength(2);

  await act(async () => {
    openDropdown(getByText("tabsRail_thisWindow[1]"));
  });
  await act(async () => {
    click(getByText("tabsRail_window[2]"));
  });

  expect(rows().map((row) => row.getAttribute("data-rail-tab"))).toEqual(["3"]);
});

test("a single window has no window menu, and an empty one says so", async () => {
  windows = [{ id: 10, focused: true, tabs: [internal] }];
  await renderRail();
  expect(document.body.textContent).not.toContain("tabsRail_thisWindow");
  expect(document.body.textContent).toContain("tabsRail_empty");
});

test("reloads when the background reports a tab change", async () => {
  await renderRail();
  windows = [{ id: 10, focused: true, tabs: [mail] }];

  await act(async () => {
    for (const listener of messageListeners) {
      listener({ type: "TABS_CHANGED" });
    }
  });

  expect(rows().map((row) => row.getAttribute("data-rail-tab"))).toEqual(["2"]);
});

test("renders nothing and reads no windows while it is switched off", async () => {
  act(() => app.useSettingsStore.setState({ tabsRailOpen: false }));
  await renderRail();
  expect(document.querySelector("[data-tabs-rail]")).toBeNull();
  expect(getAllWindows).not.toHaveBeenCalled();

  await act(async () => {
    app.useSettingsStore.setState({ tabsRailOpen: true });
  });
  expect(rows()).toHaveLength(2);
});

test("keeps the ad strip above the tabs, under a translated label", async () => {
  const ad: Ad = {
    id: "ad",
    title: "Sponsor",
    description: "About the sponsor",
    badge: "AD",
    action: "Learn more",
    websiteUrl: "https://ads.example.com/",
    weight: 1,
    gradient: "from-blue-500/20 to-cyan-500/20",
    iconColor: "text-blue-500/80",
  };
  act(() => useAdsStore.setState({ sidebarAds: [ad] }));
  await renderRail();
  expect(document.body.textContent).toContain("tabsRail_ads");
  expect(document.body.textContent).toContain("Sponsor");
});

test("a tab already saved as a bookmark here shows a check in place of the current-tab dot", async () => {
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap([
      makeBookmark("saved-mail", { collectionId: "reading", url: "https://mail.example.com/inbox" }),
      makeBookmark("saved-elsewhere", { collectionId: "elsewhere", url: "https://www.tanstack.com/virtual" }),
    ]),
  });
  await renderRail();
  const status = (row: Element | undefined) => row?.querySelector("[data-rail-tab-status]");
  expect(status(rows()[1])?.querySelector('[aria-label="tabsRail_saved"]')).not.toBeNull();
  expect(status(rows()[1])?.querySelector('[aria-label="tabsRail_activeTab"]')).toBeNull();
  // A bookmark in another workspace does not make a tab saved.
  expect(status(rows()[0])?.querySelector('[aria-label="tabsRail_saved"]')).toBeNull();
});

test("the check follows the bookmarks: it goes when the bookmark goes", async () => {
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap([makeBookmark("saved-docs", { collectionId: "", url: "https://www.tanstack.com/virtual" })]),
  });
  await renderRail();
  expect(rows()[0]?.querySelector('[aria-label="tabsRail_saved"]')).not.toBeNull();

  act(() => app.useBookmarksStore.setState({ bookmarks: new Map() }));
  expect(rows()[0]?.querySelector('[aria-label="tabsRail_saved"]')).toBeNull();
});

test("says at the bottom that tabs can be dragged to a collection", async () => {
  await renderRail();
  expect(getBySelector("[data-rail-hint]").textContent).toBe("tabsRail_dragHint");
});
