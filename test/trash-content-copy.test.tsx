// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { GroupTab, SavedGroup } from "@/store/groups-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

type Locale = "en" | "zh_CN";

interface Copy {
  title: string;
  description: string;
}

/**
 * The trash page asked "Delete collection permanently?", "Delete tab permanently?" and "Delete bookmark permanently?"
 * in English whatever the language, and its empty state was English too, while the group confirmation next to them
 * was translated. These tests reach each confirmation through its card's menu and render through the real translation
 * hook and the real message files, as a Chinese UI would: English left behind shows up as the received text, and a
 * missing message cannot hide behind a translator that answers with the key. Assertions are on strings, because Bun
 * takes minutes to print a DOM element when an assertion on one fails.
 *
 * The confirmation for a tab of a saved group did not say which tab ("This tab will be permanently deleted…"), where
 * the bookmark, collection and group ones name theirs. It names the tab by its title, or by its URL when the title is
 * empty or only spaces: the tab row shows the URL under the title, so the URL is what identifies such a tab.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let useGroupsStore: typeof import("@/store/groups-store").useGroupsStore;
let TrashContent: typeof import("@/components/dashboard/trash-content").TrashContent;
let view: RenderResult | null = null;

const HOME = "home";
const COLLECTION_NAME = "Reading list";
const BOOKMARK_TITLE = "Example page";
const GROUP_NAME = "Research";
const TAB_TITLE = "Tab one";
const TAB_URL = "https://example.com/tab-1";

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
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  await replacer.replace("@/store/groups-store", groups);
  useGroupsStore = groups.useGroupsStore;
  ({ TrashContent } = await importFresh<typeof import("@/components/dashboard/trash-content")>(
    "components/dashboard/trash-content.tsx",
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
  // An empty trash. Each case puts the one item it deletes into it.
  app.useWorkspaceStore.setState({ activeWorkspaceId: HOME, workspaces: [makeWorkspace(HOME)], collections: [] });
  app.useBookmarksStore.setState({ trashedBookmarks: [] });
  useGroupsStore.setState({ groups: [], groupTabs: [] });
});

/** Shows the trash page in the language, in place of whatever the last test showed, and returns its container. */
function mount(locale: Locale): HTMLElement {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, createElement(TrashContent));
  return view.container;
}

function makeTrashedGroup(): SavedGroup {
  return { id: "research", name: GROUP_NAME, color: "blue", isCompact: false, createdAt: "2026-01-01T00:00:00.000Z", seq: 0, deletedAt: 100, workspaceId: HOME };
}

function makeGroupTab(overrides: Partial<GroupTab> = {}): GroupTab {
  return { id: "tab-1", groupId: "research", title: TAB_TITLE, url: TAB_URL, favicon: "", position: 0, ...overrides };
}

/** The last menu button under root, in document order. */
function lastMenuButton(root: ParentNode): Element {
  const buttons = root.querySelectorAll('[aria-haspopup="menu"]');
  const last = buttons.item(buttons.length - 1);
  if (!last) {
    throw new Error("No menu button on the page");
  }
  return last;
}

/** The menu button of the last tab row of the saved group on the page. */
function lastTabMenuButton(page: HTMLElement): Element {
  // The group card opens on a click, and its tab rows follow the group's own menu button.
  click(getByText(GROUP_NAME));
  return lastMenuButton(page);
}

interface Confirmation {
  /** What is deleted, for the test names. */
  target: string;
  /** Puts this one item in the trash. */
  stage: () => void;
  /** The menu button of the card that holds the item. */
  menuButton: (page: HTMLElement) => Element;
  copy: Record<Locale, Copy>;
}

/** The confirmation for deleting this one tab of a saved group, which names the tab by `name`. */
function tabConfirmation(target: string, tab: GroupTab, name: string): Confirmation {
  return {
    target,
    stage: () => {
      useGroupsStore.setState({ groups: [makeTrashedGroup()], groupTabs: [tab] });
    },
    menuButton: lastTabMenuButton,
    copy: {
      en: {
        title: "Delete tab permanently?",
        description: `“${name}” will be permanently deleted and cannot be recovered.`,
      },
      zh_CN: {
        title: "确定永久删除标签页？",
        description: `“${name}”将被永久删除且无法恢复。`,
      },
    },
  };
}

const CONFIRMATIONS: readonly Confirmation[] = [
  {
    target: "a collection",
    stage: () => {
      app.useWorkspaceStore.setState({ collections: [makeCollection("old", HOME, { name: COLLECTION_NAME, deletedAt: 100 })] });
    },
    menuButton: lastMenuButton,
    copy: {
      en: {
        title: "Delete collection permanently?",
        description: `“${COLLECTION_NAME}” and all its bookmarks will be permanently deleted.`,
      },
      zh_CN: {
        title: "确定永久删除收藏集？",
        description: `“${COLLECTION_NAME}”及其中的所有书签都将被永久删除。`,
      },
    },
  },
  {
    target: "a saved group",
    stage: () => {
      useGroupsStore.setState({ groups: [makeTrashedGroup()], groupTabs: [makeGroupTab()] });
    },
    menuButton: lastMenuButton,
    copy: {
      en: {
        title: "Delete group permanently?",
        description: `“${GROUP_NAME}” and all its tabs will be permanently deleted.`,
      },
      zh_CN: {
        title: "确定永久删除分组？",
        description: `“${GROUP_NAME}”及其中的所有标签页都将被永久删除。`,
      },
    },
  },
  tabConfirmation("a tab of a saved group", makeGroupTab(), TAB_TITLE),
  tabConfirmation("a tab of a saved group with an empty title", makeGroupTab({ title: "" }), TAB_URL),
  tabConfirmation("a tab of a saved group with a title of only spaces", makeGroupTab({ title: "   " }), TAB_URL),
  {
    target: "a bookmark",
    stage: () => {
      app.useBookmarksStore.setState({ trashedBookmarks: [makeBookmark("trashed", { title: BOOKMARK_TITLE })] });
    },
    menuButton: lastMenuButton,
    copy: {
      en: {
        title: "Delete bookmark permanently?",
        description: `“${BOOKMARK_TITLE}” will be permanently deleted and cannot be recovered.`,
      },
      zh_CN: {
        title: "确定永久删除书签？",
        description: `“${BOOKMARK_TITLE}”将被永久删除且无法恢复。`,
      },
    },
  },
];

const DELETE_PERMANENTLY: Record<Locale, string> = { en: "Delete Permanently", zh_CN: "永久删除" };

/** Opens the menu of the button and chooses its permanent delete item, which opens the confirmation. */
async function chooseDeletePermanently(locale: Locale, menuButton: Element): Promise<void> {
  // The menu positions itself in a microtask, which has to settle inside act.
  await act(async () => {
    openDropdown(menuButton);
  });
  click(getByText(DELETE_PERMANENTLY[locale]));
}

/** Chooses the permanent delete item of the card's menu and reads the title and the description of the dialog that opens. */
async function confirmationCopy(locale: Locale, confirmation: Confirmation): Promise<Copy> {
  confirmation.stage();
  // Found before the act in chooseDeletePermanently: a nested act flushes its renders only when the outer one ends,
  // so a card opened while finding its button would still be closed.
  await chooseDeletePermanently(locale, confirmation.menuButton(mount(locale)));
  // The dialog is portaled out of the page.
  return {
    title: getBySelector('[role="dialog"] h2').textContent ?? "",
    description: getBySelector('[role="dialog"] p').textContent ?? "",
  };
}

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

/** Each confirmation reads the same in both languages, apart from the words: the name, where it has one, is in curly quotes. */
for (const locale of LOCALES) {
  describe(`TrashContent permanent delete confirmation, ${locale}`, () => {
    for (const confirmation of CONFIRMATIONS) {
      test(`${locale}: deleting ${confirmation.target} asks in ${locale === "en" ? "English" : "Chinese"}`, async () => {
        expect(await confirmationCopy(locale, confirmation)).toEqual(confirmation.copy[locale]);
      });
    }
  });
}

describe("TrashContent confirming the permanent delete of a tab", () => {
  test("en: deletes the chosen tab and leaves the others of its group", async () => {
    const kept = makeGroupTab();
    const chosen = makeGroupTab({ id: "tab-2", title: "Tab two", url: "https://example.com/tab-2", position: 1 });
    useGroupsStore.setState({ groups: [makeTrashedGroup()], groupTabs: [kept, chosen] });
    // The chosen tab is the last row of the card, so its menu button is the last on the page.
    await chooseDeletePermanently("en", lastTabMenuButton(mount("en")));
    const confirmButton = getByText("Delete", getBySelector('[role="dialog"]'));
    // handleConfirm is async, so its state updates have to settle inside act.
    await act(async () => {
      click(confirmButton);
    });
    await wait(0);
    expect(useGroupsStore.getState().groupTabs.map((tab) => tab.id)).toEqual([kept.id]);
  });
});

const EMPTY_STATE: Record<Locale, Copy> = {
  en: {
    title: "Trash is empty",
    description: "Deleted bookmarks, collections, and groups will appear here.",
  },
  zh_CN: {
    title: "回收站为空",
    description: "已删除的书签、收藏集和分组将显示在此处。",
  },
};

/** The title and the description of the empty state. Its title is the only h3 on the page. */
function emptyStateCopy(locale: Locale): Copy {
  const page = mount(locale);
  return {
    title: getBySelector("h3", page).textContent ?? "",
    description: getBySelector("h3 + p", page).textContent ?? "",
  };
}

describe("TrashContent empty state", () => {
  test("zh_CN: an empty trash says so in Chinese", () => {
    expect(emptyStateCopy("zh_CN")).toEqual(EMPTY_STATE.zh_CN);
  });

  test("en: an empty trash says so in English", () => {
    expect(emptyStateCopy("en")).toEqual(EMPTY_STATE.en);
  });
});

interface MessageEntry {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

const MESSAGE_FILES: Record<Locale, Record<string, MessageEntry>> = { en, zh_CN: zhCN };

/** The messages that take the name of what is deleted as $1. */
const NAME_MESSAGES = [
  "trashContent_groupDeleteConfirmDesc",
  "trashContent_collectionDeleteConfirmDesc",
  "trashContent_tabDeleteConfirmDesc",
  "trashContent_bookmarkDeleteConfirmDesc",
];

describe("messages", () => {
  for (const locale of LOCALES) {
    // The page above reads the text itself. Chrome's own lookup, which an unset language uses, also needs $1 declared.
    test(`${locale}: every message that takes a name has $1 in its text and declares it`, () => {
      for (const key of NAME_MESSAGES) {
        const entry = MESSAGE_FILES[locale][key];
        expect(entry?.message ?? "", key).toContain("$1");
        expect(entry?.placeholders?.["1"]?.content, key).toBe("$1");
      }
    });
  }
});
