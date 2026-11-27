// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, type ReactNode } from "react";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { TAB_GROUP_COLOR_KEYS, type TabGroupColor } from "@/lib/chrome/tab-groups";
import type { BrowserTab } from "@/lib/chrome/tabs";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

type Locale = "en" | "zh_CN";
type Variant = "list" | "card";

/**
 * The tab row's buttons, the tab group color picker and the dialog's close button wrote English into the markup,
 * so a Chinese UI showed English tooltips, raw Chrome color keys and an English screen reader label. These
 * tests render them through the real translation hook and the real message files, as a Chinese UI would: English
 * left behind shows up as the received text, and a missing message cannot hide behind a translator that answers
 * with the key.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let TabRow: typeof import("@/components/dashboard/tab-row").TabRow;
let ColorPicker: typeof import("@/components/ui/color-picker").ColorPicker;
let dialog: typeof import("@/components/ui/dialog");
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  // installAppModules registers a stand-in translator that answers with the key. Swap in the real hook, which links to
  // the i18n store copy imported here and turns the message files into the text on screen.
  ({ useI18nStore } = await import("@/store/i18n-store"));
  await replacer.replace(
    "@/hooks/use-translation",
    await importFresh<typeof import("@/hooks/use-translation")>("hooks/use-translation.ts"),
  );
  await installQuietTabsStore(replacer);
  ({ TabRow } = await importFresh<typeof import("@/components/dashboard/tab-row")>("components/dashboard/tab-row.tsx"));
  ({ ColorPicker } = await importFresh<typeof import("@/components/ui/color-picker")>("components/ui/color-picker.tsx"));
  dialog = await importFresh<typeof import("@/components/ui/dialog")>("components/ui/dialog.tsx");
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  // Saving needs a collection to save to in the active workspace. The store action is replaced because the real
  // one reaches the plan store and IndexedDB, which have nothing to do with the title the button ends up with.
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("inbox", "home", { name: "Inbox" })],
  });
  app.useBookmarksStore.setState({ addBookmark: () => makeBookmark("saved") });
});

/** Shows the element in the language, in place of whatever the last test showed, and returns its container. */
function mount(locale: Locale, element: ReactNode): HTMLElement {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, element);
  return view.container;
}

const GROUPED = 7;
const UNGROUPED = -1;

function makeTab(groupId: number): BrowserTab {
  return { id: 1, title: "Tab 1", url: "https://example.com/1", favIconUrl: "", windowId: 1, active: false, index: 0, groupId };
}

function renderRow(locale: Locale, variant: Variant, groupId: number): HTMLElement {
  return mount(locale, createElement(TabRow, { tab: makeTab(groupId), variant }));
}

/** The tooltip of every button in the row, in order. */
function buttonTitles(row: ParentNode): Array<string | null> {
  return Array.from(row.querySelectorAll("button"), (button) => button.getAttribute("title"));
}

/** The items of the dropdown menu that is open. It is portaled out of the row. */
const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-item"]'));

async function openSaveMenu(row: HTMLElement): Promise<void> {
  // The menu positions itself in a microtask, which has to settle inside act.
  await act(async () => {
    openDropdown(getBySelector('[aria-haspopup="menu"]', row));
  });
}

const VARIANTS: readonly Variant[] = ["list", "card"];

for (const variant of VARIANTS) {
  describe(`TabRow, ${variant} variant`, () => {
    test("zh_CN: a tab in a group has Chinese titles on its ungroup, save, open and close buttons", () => {
      expect(buttonTitles(renderRow("zh_CN", variant, GROUPED))).toEqual([
        "取消分组",
        "保存到收藏集",
        "在新标签页中打开",
        "关闭标签页",
      ]);
    });

    test("zh_CN: a tab outside any group has a Chinese join button in place of ungroup", () => {
      expect(buttonTitles(renderRow("zh_CN", variant, UNGROUPED))).toEqual([
        "加入分组",
        "保存到收藏集",
        "在新标签页中打开",
        "关闭标签页",
      ]);
    });

    test("zh_CN: choosing a collection turns the save button's title into the Chinese saved message", async () => {
      const row = renderRow("zh_CN", variant, GROUPED);
      await openSaveMenu(row);
      click(getByText("Inbox"));
      expect(buttonTitles(row)[1]).toBe("保存成功！");
    });

    test("zh_CN: the save menu lists the collections, then the new collection item in Chinese", async () => {
      const row = renderRow("zh_CN", variant, GROUPED);
      await openSaveMenu(row);
      expect(menuItems().map((item) => item.textContent?.trim())).toEqual(["Inbox", "新建收藏集…"]);
    });

    test("en: the titles read as before, and the open button says the same in both variants", () => {
      expect(buttonTitles(renderRow("en", variant, GROUPED))).toEqual([
        "Ungroup tab",
        "Save to collection",
        "Open in new tab",
        "Close tab",
      ]);
      expect(buttonTitles(renderRow("en", variant, UNGROUPED))).toEqual([
        "Join group",
        "Save to collection",
        "Open in new tab",
        "Close tab",
      ]);
    });
  });
}

/** What each Chrome tab group color is called in the two languages. Typed by color, so a new color needs its names here. */
const COLOR_NAMES: Record<TabGroupColor, Record<Locale, string>> = {
  grey: { en: "Grey", zh_CN: "灰色" },
  blue: { en: "Blue", zh_CN: "蓝色" },
  red: { en: "Red", zh_CN: "红色" },
  yellow: { en: "Yellow", zh_CN: "黄色" },
  green: { en: "Green", zh_CN: "绿色" },
  pink: { en: "Pink", zh_CN: "粉色" },
  purple: { en: "Purple", zh_CN: "紫色" },
  cyan: { en: "Cyan", zh_CN: "青色" },
  orange: { en: "Orange", zh_CN: "橙色" },
};

function colorTitles(locale: Locale): Array<string | null> {
  return buttonTitles(mount(locale, createElement(ColorPicker, { value: "blue", onChange: () => {} })));
}

describe("ColorPicker", () => {
  test("zh_CN: every color button is titled with its Chinese name, not the Chrome color key", () => {
    expect(colorTitles("zh_CN")).toEqual(TAB_GROUP_COLOR_KEYS.map((color) => COLOR_NAMES[color].zh_CN));
  });

  test("en: every color button is titled with its capitalised English name", () => {
    expect(colorTitles("en")).toEqual(TAB_GROUP_COLOR_KEYS.map((color) => COLOR_NAMES[color].en));
  });
});

/** The name a screen reader announces for a button: its aria-label, else the text it holds. The close icon has none. */
function accessibleName(button: Element): string {
  return button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "";
}

/**
 * Opens a dialog with nothing in it but a title and a description, and returns the screen reader name of each of its
 * buttons. Its close button is the only one it can have. Names rather than elements, because Bun takes minutes to
 * print a DOM element when an assertion on one fails.
 */
function dialogButtonNames(locale: Locale, showCloseButton: boolean): string[] {
  mount(
    locale,
    createElement(
      dialog.Dialog,
      { open: true },
      createElement(
        dialog.DialogContent,
        { showCloseButton },
        createElement(dialog.DialogTitle, null, "Title"),
        createElement(dialog.DialogDescription, null, "Description"),
      ),
    ),
  );
  // The content is portaled out of the container.
  return Array.from(document.querySelectorAll('[role="dialog"] button'), accessibleName);
}

describe("DialogContent close button", () => {
  test("zh_CN: the screen reader name is 关闭", () => {
    expect(dialogButtonNames("zh_CN", true)).toEqual(["关闭"]);
  });

  test("en: the screen reader name is Close", () => {
    expect(dialogButtonNames("en", true)).toEqual(["Close"]);
  });

  test("showCloseButton={false} leaves the dialog without one", () => {
    expect(dialogButtonNames("zh_CN", false)).toEqual([]);
  });
});

/** The messages this change added. The tab row also reuses groupsPanel_saved, groupsPanel_saveToCollection, groupsPanel_newCollection and bookmarkCard_openNewTab. */
const NEW_MESSAGES: Record<string, Record<Locale, string>> = {
  tabRow_ungroupTab: { en: "Ungroup tab", zh_CN: "取消分组" },
  tabRow_joinGroup: { en: "Join group", zh_CN: "加入分组" },
  tabRow_closeTab: { en: "Close tab", zh_CN: "关闭标签页" },
  dialog_close: { en: "Close", zh_CN: "关闭" },
};

/** What a locale file holds for the key, or undefined when it has no such message. */
function messageOf(messages: Record<string, { message: string }>, key: string): string | undefined {
  return messages[key]?.message;
}

describe("messages", () => {
  test("each new message exists in both locale files, in English and in Chinese", () => {
    for (const [key, texts] of Object.entries(NEW_MESSAGES)) {
      expect(messageOf(en, key), `en ${key}`).toBe(texts.en);
      expect(messageOf(zhCN, key), `zh_CN ${key}`).toBe(texts.zh_CN);
    }
  });

  test("there is one color message per Chrome tab group color, in both locale files", () => {
    for (const color of TAB_GROUP_COLOR_KEYS) {
      const key = `colorPicker_${color}`;
      expect(messageOf(en, key), `en ${key}`).toBe(COLOR_NAMES[color].en);
      expect(messageOf(zhCN, key), `zh_CN ${key}`).toBe(COLOR_NAMES[color].zh_CN);
    }
  });
});
