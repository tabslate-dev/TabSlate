// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { installQuietAdsStore, installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let DashboardFrame: typeof import("@/components/dashboard/dashboard-frame").DashboardFrame;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  await installQuietAdsStore(replacer);
  Reflect.set(globalThis, "chrome", {
    commands: { getAll: (callback: (found: chrome.commands.Command[]) => void) => callback([]) },
    windows: { getAll: (_query: object, callback: (found: chrome.windows.Window[]) => void) => callback([]) },
    runtime: { onMessage: { addListener: () => {}, removeListener: () => {} } },
  });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ DashboardFrame } = await importFresh<typeof import("@/components/dashboard/dashboard-frame")>(
    "components/dashboard/dashboard-frame.tsx",
  ));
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
  app.useBookmarksStore.setState({ selectedCollection: "all" });
  act(() => app.useSettingsStore.getState().reset());
});

/** The rail reads the windows asynchronously; wait for that before asserting. */
async function renderFrame(path: string): Promise<void> {
  view = render(app, createElement(
    MemoryRouter,
    { initialEntries: [path] },
    createElement(
      SidebarProvider,
      null,
      createElement(
        Routes,
        null,
        createElement(
          Route,
          { path: "/", element: createElement(DashboardFrame) },
          createElement(Route, { index: true, element: createElement("div", { "data-page": "library" }) }),
          createElement(Route, { path: "archive", element: createElement("div", { "data-page": "archive" }) }),
        ),
      ),
    ),
  ));
  await act(async () => {});
}

test("the bars sit above the route's page, and the rail beside the column", async () => {
  await renderFrame("/");

  const frame = getBySelector("[data-dashboard-frame]");
  expect(frame.className).toContain("bg-canvas");
  const column = frame.firstElementChild;
  expect(column?.className).toContain("border-l");
  expect(Array.from(column?.children ?? []).map((child) => child.tagName === "HEADER" ? "top-bar" : (child.getAttribute("data-page") ?? (child.hasAttribute("data-bookmarks-toolbar") ? "toolbar" : "?"))))
    .toEqual(["top-bar", "toolbar", "library"]);
  expect(frame.lastElementChild?.hasAttribute("data-tabs-rail")).toBe(true);
  expect(frame.children).toHaveLength(2);
});

test("a route that is not a bookmark list has no toolbar", async () => {
  await renderFrame("/archive");
  expect(document.querySelector("[data-bookmarks-toolbar]")).toBeNull();
  expect(getBySelector("[data-dashboard-frame] header h1").textContent).toBe("sidebar_navArchive");
  expect(document.querySelector('[data-page="archive"]')).not.toBeNull();
});

test("the top bar's switch takes the rail away and brings it back", async () => {
  await renderFrame("/");

  click(getBySelector('[aria-label="topBar_toggleTabsRail"]'));
  expect(document.querySelector("[data-tabs-rail]")).toBeNull();
  expect(getBySelector("[data-dashboard-frame]").children).toHaveLength(1);

  await act(async () => {
    click(getBySelector('[aria-label="topBar_toggleTabsRail"]'));
  });
  expect(document.querySelector("[data-tabs-rail]")).not.toBeNull();
});
