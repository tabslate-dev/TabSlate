// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  rightClick,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { makeTag } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let TagCloudChip: typeof import("@/components/dashboard/sidebar/tag-cloud-chip").TagCloudChip;
let view: RenderResult | null = null;

const frontend = makeTag("frontend", "Frontend");
const handlers = {
  onSelect: mock(() => {}),
  onToggleExpand: mock(() => {}),
  onNewChild: mock(() => {}),
  onMove: mock(() => {}),
  onMerge: mock(() => {}),
  onEdit: mock(() => {}),
  onColorChange: mock(() => {}),
  onDelete: mock(() => {}),
};

interface ChipOptions {
  depth?: number;
  count?: number;
  selected?: boolean;
  expanded?: boolean;
  hasChildren?: boolean;
  query?: string;
}

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ TagCloudChip } = await import("@/components/dashboard/sidebar/tag-cloud-chip"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  for (const handler of Object.values(handlers)) {
    handler.mockClear();
  }
});

function renderChip(options: ChipOptions = {}) {
  view = render(
    app,
    createElement(
      SidebarProvider,
      null,
      createElement(TagCloudChip, {
        tag: frontend,
        depth: options.depth ?? 0,
        count: options.count ?? 3,
        selected: options.selected ?? false,
        expanded: options.expanded ?? false,
        hasChildren: options.hasChildren ?? false,
        query: options.query ?? "",
        ...handlers,
      }),
    ),
  );
}

const chip = () => getBySelector('[data-tag-chip="frontend"]');
const selectButton = () => getBySelector('[data-tag-id="frontend"]');

describe("TagCloudChip", () => {
  test("is an inline chip showing a hash, the name and the count", () => {
    renderChip();
    expect(chip().className).toContain("inline-flex");
    expect(chip().className).not.toContain("flex-1");
    expect(selectButton().textContent).toBe("#Frontend3");
    expect(selectButton().querySelector("[data-tag-count]")?.textContent).toBe("3");
  });

  test("clicking the name selects the tag and reports the pressed state", () => {
    renderChip({ selected: true });
    expect(selectButton().getAttribute("aria-pressed")).toBe("true");
    click(selectButton());
    expect(handlers.onSelect).toHaveBeenCalledWith("frontend");
  });

  test("a tag without children has no expand button", () => {
    renderChip();
    expect(chip().querySelector("[aria-expanded]")).toBeNull();
  });

  test("the expand button toggles the children without selecting the tag", () => {
    renderChip({ hasChildren: true });
    const expand = getBySelector('[aria-label="tagTree_expandTag[Frontend]"]');
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    click(expand);
    expect(handlers.onToggleExpand).toHaveBeenCalledWith("frontend");
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });

  test("an expanded tag offers to collapse", () => {
    renderChip({ hasChildren: true, expanded: true });
    const collapse = getBySelector('[aria-label="tagTree_collapseTag[Frontend]"]');
    expect(collapse.getAttribute("aria-expanded")).toBe("true");
  });

  test("highlights the part of the name that matches the search", () => {
    renderChip({ query: "ront" });
    expect(getBySelector('[data-tag-id="frontend"] mark').textContent).toBe("ront");
  });

  test("the right-click menu keeps every tag action and blocks a sixth level", () => {
    renderChip({ depth: 4 });
    rightClick(selectButton());
    for (const key of ["tagMenu_newChild", "tagMenu_move", "tagMenu_merge", "tagMenu_rename", "tagMenu_color", "tagMenu_delete"]) {
      expect(getByText(key)).toBeTruthy();
    }
    expect(getByText("tagMenu_newChild").getAttribute("aria-disabled")).toBe("true");
    click(getByText("tagMenu_rename"));
    expect(handlers.onEdit).toHaveBeenCalledWith(frontend);
  });

  test("right-clicking the expand arrow opens the same tag menu", () => {
    renderChip({ hasChildren: true });
    rightClick(getBySelector('[aria-label="tagTree_expandTag[Frontend]"]'));
    expect(getBySelector('[role="menu"]')).toBeTruthy();
    click(getByText("tagMenu_rename"));
    expect(handlers.onEdit).toHaveBeenCalledWith(frontend);
  });

  test("left-clicking the expand arrow only toggles the children", () => {
    renderChip({ hasChildren: true });
    click(getBySelector('[aria-label="tagTree_expandTag[Frontend]"]'));
    expect(handlers.onToggleExpand).toHaveBeenCalledTimes(1);
    expect(handlers.onToggleExpand).toHaveBeenCalledWith("frontend");
    expect(handlers.onSelect).not.toHaveBeenCalled();
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  test("right-clicking the hint does not open the tag menu", async () => {
    renderChip({ hasChildren: true });
    // Radix returns focus in a timer after a menu closes; let an earlier test's timer run before moving focus.
    await wait(0);
    await act(async () => {
      selectButton().focus();
    });
    const hint = getBySelector('[role="tooltip"]');
    await act(async () => {
      hint.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 8, clientY: 8 }));
    });
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});
