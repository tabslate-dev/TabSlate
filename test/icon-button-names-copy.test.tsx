// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { GroupTab, SavedGroup } from "@/store/groups-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  typeInto,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

type Locale = "en" | "zh_CN";

/**
 * Seven controls held an icon, or a switch whose text is no label for it, and nothing else named them, so a screen
 * reader announced "button" or "switch": the ✕ at the right of the search overlay's box, the ⋯ of a trashed collection,
 * bookmark and saved group, the ⋯ of each tab row inside an expanded trashed saved group, the open button in the
 * popup's header, and the compact name switch of the New Saved Group dialog. These tests render each one through the
 * real translation hook and the real message files, as a Chinese UI would, and read the aria-label a screen reader
 * announces: a control without a name shows up as no label, English left behind as the received text, and a missing
 * message cannot hide behind a translator that answers with the key. Assertions are on strings, because Bun takes
 * minutes to print a DOM element when an assertion on one fails.
 *
 * The four messages this change added are written out in full below. The four it reuses (collectionMenu_more,
 * bookmarkCard_moreActions, popup_openTabSlate and groupDialog_showCompactName) are read from the message files by key:
 * what these tests pin is which message each control carries, and the wording of those stays with the message files.
 */
const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let useGroupsStore: typeof import("@/store/groups-store").useGroupsStore;
let useTabsStore: typeof import("@/store/tabs-store").useTabsStore;
let SearchOverlay: typeof import("@/components/search/search-overlay").SearchOverlay;
let TrashContent: typeof import("@/components/dashboard/trash-content").TrashContent;
let GroupDialog: typeof import("@/components/dashboard/sidebar/group-dialog").GroupDialog;
let PopupApp: typeof import("@/entrypoints/popup/App").default;
let view: RenderResult | null = null;

const HOME = "home";
const SESSION = "6f1c5f0e-6a3e-4c8e-9f0a-2b7d1c4e5a60";
const QUERY = "ex";
const GROUP_NAME = "Research";

const MESSAGE_FILES: Record<Locale, Record<string, { message: string }>> = { en, zh_CN: zhCN };

/** What a locale file holds for the key. A reused message that is missing or empty fails the test that asks for it. */
function messageOf(locale: Locale, key: string): string {
  const text = MESSAGE_FILES[locale][key]?.message;
  if (!text) {
    throw new Error(`${locale} has no text for ${key}`);
  }
  return text;
}

/** The browser the overlay and the popup reach for. */
function installChrome(): void {
  Reflect.set(globalThis, "chrome", {
    // The overlay asks background for the open tabs and for the bookmark search. Nothing answers.
    runtime: { sendMessage: () => {} },
    commands: { getAll: (callback: (commands: chrome.commands.Command[]) => void) => callback([]) },
    storage: {
      local: { get: async () => ({ "tabslate-auth": JSON.stringify({ state: { refreshToken: "refresh" } }) }) },
      session: { get: async () => ({}) },
    },
    tabs: {
      query: (_queryInfo: chrome.tabs.QueryInfo, callback?: (tabs: object[]) => void) => {
        callback?.([{ id: 1, title: "Example page", url: "https://page.example.com/article", favIconUrl: "" }]);
      },
      sendMessage: async () => undefined,
    },
    scripting: { executeScript: async () => [] },
  });
}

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
  installChrome();
  ({ SearchOverlay } = await importFresh<typeof import("@/components/search/search-overlay")>(
    "components/search/search-overlay.tsx",
  ));
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  await replacer.replace("@/store/groups-store", groups);
  useGroupsStore = groups.useGroupsStore;
  ({ TrashContent } = await importFresh<typeof import("@/components/dashboard/trash-content")>(
    "components/dashboard/trash-content.tsx",
  ));
  // The dialog loads the open tabs when it opens; tests have no tabs API.
  await installQuietTabsStore(replacer);
  ({ useTabsStore } = await import("@/store/tabs-store"));
  ({ GroupDialog } = await importFresh<typeof import("@/components/dashboard/sidebar/group-dialog")>(
    "components/dashboard/sidebar/group-dialog.tsx",
  ));
  // The popup reads the workspace and looks for saved duplicates in IndexedDB, which tests only have as an inert request.
  const realStorage = await importFresh<typeof import("@/lib/storage")>("lib/storage.ts");
  await replacer.replace("@/lib/storage", {
    ...realStorage,
    getWorkspaceState: async () => ({
      activeWorkspaceId: HOME,
      workspaces: [makeWorkspace(HOME)],
      collections: [makeCollection("reading", HOME, { isDefault: true })],
      tags: [],
    }),
    findSavedDuplicates: async () => [],
  });
  ({ default: PopupApp } = await importFresh<typeof import("@/entrypoints/popup/App")>("entrypoints/popup/App.tsx"));
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  // An empty trash. Each trash case puts the one card it reads into it.
  app.useWorkspaceStore.setState({ activeWorkspaceId: HOME, workspaces: [makeWorkspace(HOME)], collections: [] });
  app.useBookmarksStore.setState({ trashedBookmarks: [] });
  useGroupsStore.setState({ groups: [], groupTabs: [] });
});

/** Shows the element in the language, in place of whatever the last test showed, and returns its container. */
function mount(locale: Locale, element: ReactNode): HTMLElement {
  useI18nStore.setState({ language: locale, messages: MESSAGE_FILES[locale] });
  view?.unmount();
  view = render(app, element);
  return view.container;
}

const labelOf = (element: Element) => element.getAttribute("aria-label");

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

const CLEAR_SEARCH: Record<Locale, string> = { en: "Clear search", zh_CN: "清除搜索" };
const CLOSE_SEARCH: Record<Locale, string> = { en: "Close search", zh_CN: "关闭搜索" };
const SAVED_GROUP_ACTIONS: Record<Locale, string> = { en: "Saved group actions", zh_CN: "已保存分组操作" };
const TAB_ACTIONS: Record<Locale, string> = { en: "Tab actions", zh_CN: "标签页操作" };

describe("the ✕ of the search overlay", () => {
  for (const locale of LOCALES) {
    test(`${locale}: it is named for what a click does: "${CLEAR_SEARCH[locale]}" while there is a search, "${CLOSE_SEARCH[locale]}" once the box is empty`, () => {
      let closed = 0;
      const container = mount(
        locale,
        createElement(SearchOverlay, {
          onClose: () => {
            closed += 1;
          },
          session: SESSION,
        }),
      );
      const input = getBySelector<HTMLInputElement>("input", container);
      // The ✕ is the button right after the box.
      const button = () => getBySelector("input + button", container);

      const empty = labelOf(button());
      typeInto(input, QUERY);
      const typed = labelOf(button());
      click(button());
      const cleared = { label: labelOf(button()), value: input.value, closed };
      click(button());

      expect({ empty, typed, cleared, closedAfterSecondClick: closed }).toEqual({
        empty: CLOSE_SEARCH[locale],
        typed: CLEAR_SEARCH[locale],
        // The first click only empties the box, as its name says, and the second one closes the overlay.
        cleared: { label: CLOSE_SEARCH[locale], value: "", closed: 0 },
        closedAfterSecondClick: 1,
      });
    });
  }
});

function makeTrashedGroup(): SavedGroup {
  return { id: "research", name: GROUP_NAME, color: "blue", isCompact: false, createdAt: "2026-01-01T00:00:00.000Z", seq: 0, deletedAt: 100, workspaceId: HOME };
}

function makeGroupTab(): GroupTab {
  return { id: "tab-1", groupId: "research", title: "Tab one", url: "https://example.com/tab-1", favicon: "", position: 0 };
}

interface TrashCard {
  /** The kind of card, for the test names. */
  target: string;
  /** Puts one card of this kind in the trash. */
  stage: () => void;
  /** What the card's ⋯ button is named in the language. */
  name: (locale: Locale) => string;
}

const TRASH_CARDS: readonly TrashCard[] = [
  {
    target: "collection",
    stage: () => {
      app.useWorkspaceStore.setState({ collections: [makeCollection("old", HOME, { name: "Reading list", deletedAt: 100 })] });
    },
    name: (locale) => messageOf(locale, "collectionMenu_more"),
  },
  {
    target: "bookmark",
    stage: () => {
      app.useBookmarksStore.setState({ trashedBookmarks: [makeBookmark("trashed", { title: "Example page" })] });
    },
    name: (locale) => messageOf(locale, "bookmarkCard_moreActions"),
  },
  {
    target: "saved group",
    stage: () => {
      useGroupsStore.setState({ groups: [makeTrashedGroup()], groupTabs: [] });
    },
    name: (locale) => SAVED_GROUP_ACTIONS[locale],
  },
];

describe("the ⋯ button of a card in the trash", () => {
  for (const locale of LOCALES) {
    for (const card of TRASH_CARDS) {
      test(`${locale}: the button of a trashed ${card.target} is named for what its menu acts on`, () => {
        card.stage();
        const page = mount(locale, createElement(TrashContent));
        // The only menu on the page is the card's own: a collapsed card shows no rows with menus of their own.
        const names = Array.from(page.querySelectorAll('[aria-haspopup="menu"]'), labelOf);
        expect(names).toEqual([card.name(locale)]);
      });
    }
  }
});

describe("the ⋯ button of a tab row in a trashed saved group", () => {
  for (const locale of LOCALES) {
    test(`${locale}: an expanded group's tab row has a menu button of its own, named "${TAB_ACTIONS[locale]}", after the group's`, () => {
      useGroupsStore.setState({ groups: [makeTrashedGroup()], groupTabs: [makeGroupTab()] });
      const page = mount(locale, createElement(TrashContent));
      // The group card opens on a click, and its tab rows follow the group's own menu button.
      click(getByText(GROUP_NAME));
      const names = Array.from(page.querySelectorAll('[aria-haspopup="menu"]'), labelOf);
      expect(names).toEqual([SAVED_GROUP_ACTIONS[locale], TAB_ACTIONS[locale]]);
    });
  }
});

describe("the compact name switch of the New Saved Group dialog", () => {
  for (const locale of LOCALES) {
    test(`${locale}: it keeps one name whichever way it is set, and its checked state says whether it is on`, () => {
      useTabsStore.setState({ openTabs: [] });
      mount(locale, createElement(GroupDialog, { open: true, onOpenChange: () => {}, onSubmit: () => {} }));
      // The dialog is portaled out of the container.
      const toggle = getBySelector("#compact-name", getBySelector('[role="dialog"]'));
      const state = () => ({ name: labelOf(toggle), checked: toggle.getAttribute("aria-checked") });

      const before = state();
      click(toggle);
      const after = state();

      // The visible text beside the switch changes with its state, so it cannot be the name.
      const name = messageOf(locale, "groupDialog_showCompactName");
      expect({ before, after }).toEqual({
        before: { name, checked: "true" },
        after: { name, checked: "false" },
      });
    });
  }
});

describe("the open button in the popup's header", () => {
  for (const locale of LOCALES) {
    test(`${locale}: it is named with popup_openTabSlate, the message of the popup's text button that does the same`, async () => {
      useI18nStore.setState({ language: locale, messages: MESSAGE_FILES[locale] });
      view?.unmount();
      view = render(app, createElement(PopupApp));
      // The popup shows a spinner until the tab, the sign-in and the workspace are read.
      await wait(0);
      // The first button of the page is the one in the header, before the theme toggle.
      expect(labelOf(getBySelector("button", view.container))).toBe(messageOf(locale, "popup_openTabSlate"));
    });
  }
});

describe("messages", () => {
  test("each new message exists in both locale files, in English and in Chinese", () => {
    const added: Record<string, Record<Locale, string>> = {
      searchOverlay_clear: CLEAR_SEARCH,
      searchOverlay_close: CLOSE_SEARCH,
      trashContent_groupActions: SAVED_GROUP_ACTIONS,
      trashContent_tabActions: TAB_ACTIONS,
    };
    for (const [key, texts] of Object.entries(added)) {
      for (const locale of LOCALES) {
        expect(MESSAGE_FILES[locale][key]?.message, `${locale} ${key}`).toBe(texts[locale]);
      }
    }
  });
});
