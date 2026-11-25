// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  getBySelector,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let SidebarNav: typeof import("@/components/dashboard/sidebar/sidebar-nav").SidebarNav;
let SidebarBody: typeof import("@/components/dashboard/sidebar/sidebar-body").SidebarBody;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ SidebarNav } = await import("@/components/dashboard/sidebar/sidebar-nav"));
  ({ SidebarBody } = await import("@/components/dashboard/sidebar/sidebar-body"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
});

function renderNav(path: string) {
  view = render(
    app,
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(SidebarProvider, null, createElement(SidebarNav)),
    ),
  );
}

describe("SidebarNav", () => {
  test("lists the four pages in order with their labels", () => {
    renderNav("/");
    const nav = getBySelector('nav[aria-label="sidebar_navLabel"]');
    const links = Array.from(nav.querySelectorAll("a"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/tabs", "/favorites", "/archive", "/trash"]);
    expect(links.map((link) => link.textContent)).toEqual([
      "sidebar_navOpenTabs",
      "sidebar_navFavorites",
      "sidebar_navArchive",
      "sidebar_navTrash",
    ]);
    expect(
      Array.from(nav.querySelectorAll("[data-nav-item]")).map((item) => item.getAttribute("data-nav-item")),
    ).toEqual(["/tabs", "/favorites", "/archive", "/trash"]);
  });

  test("marks only the current page as active", () => {
    renderNav("/archive");
    expect(getBySelector('a[href="/archive"]').getAttribute("data-active")).toBe("true");
    expect(getBySelector('a[href="/trash"]').getAttribute("data-active")).toBe("false");
  });

  test("rows are 32px tall", () => {
    renderNav("/");
    expect(getBySelector('a[href="/favorites"]').className).toContain("h-8");
  });
});

describe("SidebarBody", () => {
  function renderBody(reserve: number) {
    view = render(
      app,
      createElement(
        SidebarProvider,
        null,
        createElement(SidebarBody, {
          pinned: createElement("div", { "data-probe": "pinned" }),
          reserve,
          children: createElement("div", { "data-probe": "lists" }),
        }),
      ),
    );
  }

  test("keeps the pinned rows outside the scrolling lists", () => {
    renderBody(0);
    const content = getBySelector('[data-slot="sidebar-content"]');
    expect(content.querySelector('[data-probe="lists"]')).toBeTruthy();
    expect(content.querySelector('[data-probe="pinned"]')).toBeNull();
    expect(getBySelector('[data-slot="sidebar-pinned"]').querySelector('[data-probe="pinned"]')).toBeTruthy();
  });

  test("the pinned region clears the floating overlay by the reserved height", () => {
    renderBody(128);
    expect(getBySelector<HTMLElement>('[data-slot="sidebar-pinned"]').style.paddingBottom).toBe("128px");
  });

  test("a short window scrolls the lists and the rows together", () => {
    renderBody(0);
    expect(getBySelector('[data-slot="sidebar-body"]').className).toContain("short:overflow-auto");
    const contentClasses = getBySelector('[data-slot="sidebar-content"]').className;
    expect(contentClasses).toContain("short:overflow-visible");
    expect(contentClasses).toContain("short:flex-none");
  });
});
