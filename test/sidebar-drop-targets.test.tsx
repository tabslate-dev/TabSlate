// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import type { DragData } from "@/lib/drag-data";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";

interface DndState {
  activeData: DragData | null;
  overCollectionId: string | null;
  highlightedDropId: string | null;
}

const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let SidebarNav: typeof import("@/components/dashboard/sidebar/sidebar-nav").SidebarNav;
let DroppableZone: typeof import("@/components/dashboard/sidebar/droppable-zone").DroppableZone;
let view: RenderResult | null = null;
let dnd: DndState = { activeData: null, overCollectionId: null, highlightedDropId: null };

const bookmarkDrag: DragData = { type: "bookmark", bookmarkId: "a", title: "A", url: "https://example.com/a", favicon: "" };
const tabDrag: DragData = { type: "tab", tabId: 1, fromGroupId: -1, title: "Tab", url: "https://example.com/t", favIconUrl: "" };

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const realDnd = await import("@/components/dashboard/tabs-dnd-provider");
  await replacer.replace("@/components/dashboard/tabs-dnd-provider", { ...realDnd, useTabsDndContext: () => dnd });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ SidebarNav } = await importFresh<typeof import("@/components/dashboard/sidebar/sidebar-nav")>("components/dashboard/sidebar/sidebar-nav.tsx"));
  ({ DroppableZone } = await importFresh<typeof import("@/components/dashboard/sidebar/droppable-zone")>(
    "components/dashboard/sidebar/droppable-zone.tsx",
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
  dnd = { activeData: null, overCollectionId: null, highlightedDropId: null };
});

function renderSidebar(): void {
  view = render(app, createElement(
    MemoryRouter,
    null,
    createElement(
      SidebarProvider,
      null,
      createElement(SidebarNav),
      createElement(DroppableZone, { id: "sidebar-collection-reading", children: createElement("span", null, "Reading") }),
    ),
  ));
}

const target = (id: string) => getBySelector(`[data-drop-target="${id}"]`);
const icon = (href: string) => getBySelector(`[data-nav-item="${href}"] svg`);
const HIGHLIGHT = "shadow-[inset_0_0_0_1.5px_var(--selection)]";
const ICON_HIGHLIGHT = "[&_a>svg:first-child]:text-selection";

describe("sidebar drop targets", () => {
  test("Favorites, Archive and Trash take drops; Open Tabs does not", () => {
    renderSidebar();
    const ids = Array.from(document.querySelectorAll("nav [data-drop-target]")).map((element) => element.getAttribute("data-drop-target"));
    expect(ids).toEqual(["sidebar-nav-favorites", "sidebar-nav-archive", "sidebar-nav-trash"]);
    expect(getBySelector('[data-nav-item="/tabs"]').hasAttribute("data-drop-target")).toBe(false);
  });

  test("while a bookmark is dragged their icons use the selection colour; a tab drag leaves them alone", () => {
    dnd = { ...dnd, activeData: bookmarkDrag };
    renderSidebar();
    for (const href of ["/favorites", "/archive", "/trash"]) {
      expect(icon(href).getAttribute("class")).toContain("text-selection");
    }
    expect(icon("/tabs").getAttribute("class")).not.toContain("text-selection");

    view?.unmount();
    dnd = { ...dnd, activeData: tabDrag };
    renderSidebar();
    expect(icon("/trash").getAttribute("class")).not.toContain("text-selection");
  });

  test("only the target the policy highlights is highlighted", () => {
    dnd = { activeData: bookmarkDrag, overCollectionId: null, highlightedDropId: "sidebar-nav-archive" };
    renderSidebar();
    expect(target("sidebar-nav-archive").className).toContain(HIGHLIGHT);
    expect(target("sidebar-nav-trash").className).not.toContain(HIGHLIGHT);
    expect(target("sidebar-collection-reading").className).not.toContain(HIGHLIGHT);

    view?.unmount();
    dnd = { activeData: bookmarkDrag, overCollectionId: null, highlightedDropId: "sidebar-collection-reading" };
    renderSidebar();
    expect(target("sidebar-collection-reading").className).toContain(HIGHLIGHT);
    expect(target("sidebar-collection-reading").className).toContain(ICON_HIGHLIGHT);
    expect(target("sidebar-nav-archive").className).not.toContain(HIGHLIGHT);
  });
});
