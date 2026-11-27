// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { SearchBookmark } from "@/lib/api";
import type { BrowserTab } from "@/lib/chrome/tabs";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, typeInto, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";

type Locale = "en" | "zh_CN";

/**
 * The search overlay the global shortcut opens on web pages wrote four strings into its markup: the two section headers
 * of the results, the badge on an archived bookmark, and the row that searches the web. The content script that puts the
 * overlay on the page wrote the name of its frame in English too. A Chinese UI showed all five in English. These tests
 * render the overlay through the real translation hook and the real message files, as a Chinese UI would, and run the
 * content script against a browser whose i18n answers from the real message file: English left behind shows up as the
 * received text, and a missing message cannot hide behind a translator that answers with the key. Assertions are on
 * strings, because Bun takes minutes to print a DOM element when an assertion on one fails.
 */
const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const originalDefineContentScript = Reflect.get(globalThis, "defineContentScript");
const originalCreateShadowRootUi = Reflect.get(globalThis, "createShadowRootUi");
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let SearchOverlay: typeof import("@/components/search/search-overlay").SearchOverlay;
let content: ContentScriptModule;
let view: RenderResult | null = null;

interface ContentScriptModule {
  default: { main: (ctx: { onInvalidated: (handler: () => void) => void }) => Promise<void> };
}

interface ShadowUiOptions {
  onMount: (container: HTMLElement) => HTMLIFrameElement;
}

type MessageListener = (message: { type: string }, sender: object, respond: (response?: object) => void) => boolean;

const SESSION = "6f1c5f0e-6a3e-4c8e-9f0a-2b7d1c4e5a60";
const QUERY = "ex";

const TABS: BrowserTab[] = [
  { id: 1, title: "Example tab", url: "https://tab.example.com/", favIconUrl: "", windowId: 1, active: false, index: 0, groupId: -1 },
];

const BOOKMARKS: SearchBookmark[] = [
  {
    id: "archived",
    title: "Example bookmark",
    url: "https://bookmark.example.com/",
    description: "",
    collectionId: "",
    isArchived: true,
  },
];

/** What the background answers the overlay: the open tabs, the bookmark search, and a session to open the overlay with. */
function reply(type: string): object | undefined {
  if (type === "GET_OPEN_TABS") {
    return TABS;
  }
  if (type === "SEARCH_BOOKMARKS") {
    return { ok: true, bookmarks: BOOKMARKS };
  }
  if (type === "REGISTER_SEARCH_OVERLAY_SESSION") {
    return { ok: true };
  }
  return undefined;
}

/**
 * A browser for both pieces: the overlay sends its messages with a callback, the content script awaits them, and
 * i18n answers from the locale's real message file, with an empty string for a missing key as a browser does.
 */
function installChrome(locale: Locale, onMessage: (listener: MessageListener) => void = () => {}): void {
  const messages: Record<string, { message: string }> = locale === "en" ? en : zhCN;
  Reflect.set(globalThis, "chrome", {
    runtime: {
      sendMessage: (message: { type: string }, callback?: (response?: object) => void) => {
        const response = reply(message.type);
        callback?.(response);
        return Promise.resolve(response);
      },
      onMessage: { addListener: onMessage, removeListener: () => {} },
      getURL: (path: string) => `chrome-extension://tabslate/${path}`,
    },
    i18n: { getMessage: (key: string) => messages[key]?.message ?? "" },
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
  ({ SearchOverlay } = await importFresh<typeof import("@/components/search/search-overlay")>("components/search/search-overlay.tsx"));
  Reflect.set(globalThis, "defineContentScript", (config: object) => config);
  content = await importFresh<ContentScriptModule>("entrypoints/content.ts");
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  Reflect.set(globalThis, "defineContentScript", originalDefineContentScript);
  Reflect.set(globalThis, "createShadowRootUi", originalCreateShadowRootUi);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
});

/** Shows the element in the language, in place of whatever the last test showed, and returns its container. */
function mount(locale: Locale, element: ReactNode): HTMLElement {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  installChrome(locale);
  view?.unmount();
  view = render(app, element);
  return view.container;
}

const textOf = (element: Element | null) => element?.textContent?.trim() ?? "";

/**
 * The overlay with a search typed in, and the background's answers in. The bookmark search waits 300 ms after the last
 * keystroke before it asks, so the results arrive after that.
 */
async function searchFor(locale: Locale): Promise<HTMLElement> {
  const container = mount(locale, createElement(SearchOverlay, { onClose: () => {}, session: SESSION }));
  typeInto(getBySelector<HTMLInputElement>("input", container), QUERY);
  await wait(350);
  return container;
}

/** The title of the frame the content script puts the overlay in, once the shortcut's message asks it to open. */
async function overlayFrameTitle(locale: Locale): Promise<string> {
  let listener: MessageListener | undefined;
  installChrome(locale, (registered) => {
    listener = registered;
  });
  const frameParent = document.createElement("div");
  Reflect.set(globalThis, "createShadowRootUi", async (_ctx: object, options: ShadowUiOptions) => ({
    mount: () => {
      options.onMount(frameParent);
    },
    remove: () => {},
  }));
  await content.default.main({ onInvalidated: () => {} });
  listener?.({ type: "OPEN_SEARCH" }, {}, () => {});
  // Opening registers a session with the background, then creates the shadow root UI: both settle within a tick.
  await wait(20);
  return getBySelector<HTMLIFrameElement>("iframe", frameParent).title;
}

interface Copy {
  bookmarksHeader: string;
  tabsHeader: string;
  archivedBadge: string;
  webRow: string;
  frameTitle: string;
}

const COPY: Record<Locale, Copy> = {
  zh_CN: {
    bookmarksHeader: "书签",
    tabsHeader: "打开的标签页",
    archivedBadge: "已归档",
    webRow: `在网页上搜索「${QUERY}」`,
    frameTitle: "TabSlate 搜索",
  },
  en: {
    // The headers were typed in capitals. They now read the messages SearchBox and SearchPanel use and are shown in capitals by CSS.
    bookmarksHeader: "Bookmarks",
    tabsHeader: "Open Tabs",
    archivedBadge: "Archived",
    webRow: `Search "${QUERY}" on the web`,
    frameTitle: "TabSlate Search",
  },
};

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

for (const locale of LOCALES) {
  const copy = COPY[locale];

  describe(`search overlay results, ${locale}`, () => {
    test(`${locale}: the sections are headed "${copy.bookmarksHeader}" and "${copy.tabsHeader}"`, async () => {
      const container = await searchFor(locale);
      expect(Array.from(container.querySelectorAll("section > div:first-child"), textOf)).toEqual([
        copy.bookmarksHeader,
        copy.tabsHeader,
      ]);
    });

    test(`${locale}: the section headers are shown in capitals, as they were typed`, async () => {
      const container = await searchFor(locale);
      const headers = Array.from(container.querySelectorAll("section > div:first-child"));
      expect(headers.map((header) => header.classList.contains("uppercase"))).toEqual([true, true]);
    });

    test(`${locale}: an archived bookmark carries the badge "${copy.archivedBadge}"`, async () => {
      const container = await searchFor(locale);
      expect(textOf(getBySelector("section button span.rounded-full", container))).toBe(copy.archivedBadge);
    });

    test(`${locale}: the last row searches the web: "${copy.webRow}"`, async () => {
      const container = await searchFor(locale);
      expect(textOf(Array.from(container.querySelectorAll("button")).at(-1) ?? null)).toBe(copy.webRow);
    });
  });

  describe(`search overlay frame, ${locale}`, () => {
    test(`${locale}: the frame the content script opens is titled "${copy.frameTitle}"`, async () => {
      expect(await overlayFrameTitle(locale)).toBe(copy.frameTitle);
    });
  });
}

/** What a locale file holds for the key, or undefined when it has no such message. */
function messageOf(messages: Record<string, { message: string }>, key: string): string | undefined {
  return messages[key]?.message;
}

describe("messages", () => {
  test("the new message exists in both locale files, in English and in Chinese", () => {
    expect(messageOf(en, "searchOverlay_frameTitle")).toBe(COPY.en.frameTitle);
    expect(messageOf(zhCN, "searchOverlay_frameTitle")).toBe(COPY.zh_CN.frameTitle);
  });

  test("the messages the overlay reuses are the ones SearchBox and SearchPanel show", () => {
    const reused: Record<string, Record<Locale, string>> = {
      search_bookmarks: { en: COPY.en.bookmarksHeader, zh_CN: COPY.zh_CN.bookmarksHeader },
      search_openTabs: { en: COPY.en.tabsHeader, zh_CN: COPY.zh_CN.tabsHeader },
      search_archived: { en: COPY.en.archivedBadge, zh_CN: COPY.zh_CN.archivedBadge },
      search_searchWeb: { en: 'Search "$1" on the web', zh_CN: "在网页上搜索「$1」" },
    };
    for (const [key, texts] of Object.entries(reused)) {
      expect(messageOf(en, key), `en ${key}`).toBe(texts.en);
      expect(messageOf(zhCN, key), `zh_CN ${key}`).toBe(texts.zh_CN);
    }
  });
});
