// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { BrowserTab } from "@/lib/chrome/tabs";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { installQuietTabsStore } from "./helpers/virtualizer";

type Locale = "en" | "zh_CN";

/**
 * The sidebar's New Saved Group dialog wrote English into the markup: its title, its screen reader description, its
 * labels, the name placeholder, the compact name toggle, the select-all button, the text for a window without tabs and
 * both buttons. A Chinese UI showed an English dialog. These tests open it through the real translation hook and the
 * real message files, as a Chinese UI would: English left behind shows up as the received text, and a missing message
 * cannot hide behind a translator that answers with the key. Assertions are on strings, because Bun takes minutes to
 * print a DOM element when an assertion on one fails.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let useTabsStore: typeof import("@/store/tabs-store").useTabsStore;
let GroupDialog: typeof import("@/components/dashboard/sidebar/group-dialog").GroupDialog;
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
  // The dialog loads the open tabs when it opens; tests have no tabs API.
  await installQuietTabsStore(replacer);
  ({ useTabsStore } = await import("@/store/tabs-store"));
  ({ GroupDialog } = await importFresh<typeof import("@/components/dashboard/sidebar/group-dialog")>(
    "components/dashboard/sidebar/group-dialog.tsx",
  ));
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
});

function makeTab(id: number): BrowserTab {
  return { id, title: `Tab ${id}`, url: `https://example.com/${id}`, favIconUrl: "", windowId: 1, active: false, index: id, groupId: -1 };
}

/** Opens the dialog in the language, in place of whatever the last test showed, for a window with this many tabs. */
function open(locale: Locale, tabCount: number): void {
  useTabsStore.setState({ openTabs: Array.from({ length: tabCount }, (_, index) => makeTab(index + 1)) });
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, createElement(GroupDialog, { open: true, onOpenChange: () => {}, onSubmit: () => {} }));
}

/** The dialog is portaled out of the container. */
const dialog = () => getBySelector('[role="dialog"]');

const textOf = (element: Element) => element.textContent?.trim() ?? "";

/** The text an element holds directly: a label that also holds a counter has the counter in a child. */
function ownText(element: Element): string {
  return Array.from(element.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? "")
    .join("")
    .trim();
}

/** The text of the element the dialog points to with the attribute, which is what a screen reader reads out. */
function referencedText(root: Element, attribute: "aria-labelledby" | "aria-describedby"): string {
  const id = root.getAttribute(attribute);
  return id ? textOf(document.getElementById(id) ?? root) : "";
}

/** The labels of the dialog's fields, in order: the group name, the theme color and the list of tabs to save. */
const labels = () => Array.from(dialog().querySelectorAll("label"), ownText);

/** The buttons of the footer, in order: cancel, then save. */
function footerButtons(): string[] {
  const save = getBySelector('button[type="submit"]', dialog());
  return Array.from(save.parentElement?.querySelectorAll("button") ?? [], textOf);
}

/** The row above the tabs: the label that counts them, and the select-all button when there are tabs. */
function tabsHeader(): Element {
  const header = Array.from(dialog().querySelectorAll("label")).at(-1)?.parentElement;
  if (!header) {
    throw new Error("The dialog has no row above its tabs");
  }
  return header;
}

const selectAllButton = () => getBySelector("button", tabsHeader());

/** What the dialog shows in place of the tabs when the window has none. */
const belowTabsHeader = () => textOf(tabsHeader().nextElementSibling ?? dialog());

/** The text the compact toggle shows, and the text of the invisible copy that holds its width. */
function compactToggle(): { sizer: string; label: string } {
  return {
    sizer: textOf(getBySelector('#compact-name ~ div > span[aria-hidden="true"]', dialog())),
    label: textOf(getBySelector("#compact-name ~ div > span:not([aria-hidden])", dialog())),
  };
}

interface Copy {
  title: string;
  description: string;
  labels: string[];
  namePlaceholder: string;
  compactName: string;
  fullName: string;
  selectAll: string;
  deselectAll: string;
  emptyWindow: string;
  buttons: string[];
}

/**
 * The group name label and the save button reuse groupsPanel_groupName and tabsPanel_saveGroup, which say the same
 * in both languages in sentence case, so the English of those two is "Group name" and "Save group" now.
 */
const COPY: Record<Locale, Copy> = {
  zh_CN: {
    title: "新建已保存分组",
    description: "创建新的已保存分组，设置名称、颜色并选择要保存的标签页。",
    labels: ["分组名称", "主题颜色", "选择要保存的标签页"],
    namePlaceholder: "例如：工作、社交…",
    compactName: "显示简称",
    fullName: "显示全称",
    selectAll: "全选",
    deselectAll: "取消全选",
    emptyWindow: "当前窗口中未找到打开的标签页。",
    buttons: ["取消", "保存分组"],
  },
  en: {
    title: "New Saved Group",
    description: "Create a new saved tab group with a name, color, and selected tabs.",
    labels: ["Group name", "Theme Color", "Select Tabs to Save"],
    namePlaceholder: "e.g. Work, Social...",
    compactName: "Show compact name",
    fullName: "Show full name",
    selectAll: "Select All",
    deselectAll: "Deselect All",
    emptyWindow: "No open tabs found in current window.",
    buttons: ["Cancel", "Save group"],
  },
};

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

for (const locale of LOCALES) {
  const copy = COPY[locale];

  describe(`GroupDialog, ${locale}`, () => {
    test(`${locale}: the title, the screen reader description, the labels, the name placeholder and the buttons`, () => {
      open(locale, 2);
      expect({
        title: referencedText(dialog(), "aria-labelledby"),
        description: referencedText(dialog(), "aria-describedby"),
        labels: labels(),
        namePlaceholder: getBySelector("#group-name", dialog()).getAttribute("placeholder"),
        buttons: footerButtons(),
      }).toEqual({
        title: copy.title,
        description: copy.description,
        labels: copy.labels,
        namePlaceholder: copy.namePlaceholder,
        buttons: copy.buttons,
      });
    });

    test(`${locale}: the compact toggle names each state, and the invisible copy that holds its width always has the compact text`, () => {
      open(locale, 2);
      const compact = compactToggle();
      click(getBySelector("#compact-name", dialog()));
      const full = compactToggle();
      expect({ compact, full }).toEqual({
        compact: { sizer: copy.compactName, label: copy.compactName },
        full: { sizer: copy.compactName, label: copy.fullName },
      });
    });

    test(`${locale}: the select-all button offers to select all, then to deselect all`, () => {
      open(locale, 2);
      const before = textOf(selectAllButton());
      click(selectAllButton());
      const after = textOf(selectAllButton());
      expect([before, after]).toEqual([copy.selectAll, copy.deselectAll]);
    });

    test(`${locale}: a window without tabs says so, and has no select-all button`, () => {
      open(locale, 0);
      expect({
        message: belowTabsHeader(),
        hasSelectAll: tabsHeader().querySelector("button") !== null,
      }).toEqual({ message: copy.emptyWindow, hasSelectAll: false });
    });
  });
}

/**
 * The messages this change added. The dialog also reuses groupsPanel_groupName (Group name), archiveContent_selectAll and
 * archiveContent_deselectAll (Select All, Deselect All), settings_cancel (Cancel) and tabsPanel_saveGroup (Save group).
 */
const NEW_MESSAGES: Record<string, Record<Locale, string>> = {
  groupDialog_title: { en: COPY.en.title, zh_CN: COPY.zh_CN.title },
  groupDialog_description: { en: COPY.en.description, zh_CN: COPY.zh_CN.description },
  groupDialog_namePlaceholder: { en: COPY.en.namePlaceholder, zh_CN: COPY.zh_CN.namePlaceholder },
  groupDialog_showCompactName: { en: COPY.en.compactName, zh_CN: COPY.zh_CN.compactName },
  groupDialog_showFullName: { en: COPY.en.fullName, zh_CN: COPY.zh_CN.fullName },
  groupDialog_themeColor: { en: "Theme Color", zh_CN: "主题颜色" },
  groupDialog_selectTabs: { en: "Select Tabs to Save", zh_CN: "选择要保存的标签页" },
  groupDialog_noOpenTabs: { en: COPY.en.emptyWindow, zh_CN: COPY.zh_CN.emptyWindow },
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
});
