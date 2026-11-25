// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import type { DragPreviewContent } from "@/components/dashboard/drag-preview";
import { createModuleReplacer } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, translateKey, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let preview: typeof import("@/components/dashboard/drag-preview");
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  preview = await import("@/components/dashboard/drag-preview");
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

const article: DragPreviewContent = { title: "Article", subtitle: "example.com", favicon: "", groupColor: null };

function renderPreview(count: number, executable: boolean): void {
  view = render(app, createElement(preview.DragPreview, { content: article, count, label: "Move 3 to Work", executable, width: 240 }));
}

describe("dragPreviewContent", () => {
  test("a bookmark or a tab shows its title, its host and its favicon", () => {
    expect(preview.dragPreviewContent({
      type: "bookmark",
      bookmarkId: "a",
      title: "Article",
      url: "https://www.example.com/a",
      favicon: "https://example.com/icon.png",
      imageUrl: "",
      variant: "grid",
    }, translateKey)).toEqual({ title: "Article", subtitle: "example.com", favicon: "https://example.com/icon.png", groupColor: null });
    expect(preview.dragPreviewContent({
      type: "tab",
      tabId: 1,
      fromGroupId: -1,
      title: "",
      url: "https://news.example.org/",
      favIconUrl: "",
    }, translateKey)).toEqual({ title: "https://news.example.org/", subtitle: "news.example.org", favicon: "", groupColor: null });
  });

  test("a tab group shows its name, its size and its colour", () => {
    const group = preview.dragPreviewContent({ type: "tab-group", groupId: 7, groupName: "", groupColor: "blue", tabs: [] }, translateKey);
    expect(group.title).toBe("tabsPanel_unnamedGroup");
    expect(group.subtitle).toBe("trashContent_tabCount_other[0]");
    expect(group.favicon).toBeNull();
    expect(group.groupColor).not.toBeNull();
  });
});

describe("DragPreview", () => {
  test("shows the item, the width it is given and the label", () => {
    renderPreview(1, true);
    const root = getBySelector("[data-drag-preview]");
    expect(root.style.width).toBe("240px");
    expect(root.textContent).toContain("Article");
    expect(root.textContent).toContain("example.com");
    expect(getBySelector("[data-drag-label]").textContent).toBe("Move 3 to Work");
  });

  test("a single item has no stack and no count", () => {
    renderPreview(1, true);
    expect(document.querySelector("[data-drag-count]")).toBeNull();
    expect(document.querySelectorAll("[data-drag-stack]").length).toBe(0);
  });

  test("several items are stacked and counted", () => {
    renderPreview(3, true);
    expect(getBySelector("[data-drag-count]").textContent).toBe("3");
    expect(document.querySelectorAll("[data-drag-stack]").length).toBe(2);
  });

  test("the label is coloured only when releasing would change data", () => {
    renderPreview(1, true);
    expect(getBySelector("[data-drag-label]").className).toContain("bg-selection");
    view?.unmount();
    renderPreview(1, false);
    expect(getBySelector("[data-drag-label]").className).not.toContain("bg-selection");
  });
});
