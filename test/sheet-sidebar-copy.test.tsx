// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

type Locale = "en" | "zh_CN";

/**
 * The sheet's close button and the sidebar's trigger and mobile sheet wrote English into the markup. They are read by
 * screen readers only, so a Chinese UI announced "Close", "Toggle Sidebar", "Sidebar" and "Displays the mobile
 * sidebar." in English. These tests render them through the real translation hook and the real message files, as a
 * Chinese UI would: English left behind shows up as the received text, and a missing message cannot hide behind a
 * translator that answers with the key. Assertions are on strings, because Bun takes minutes to print a DOM element
 * when an assertion on one fails.
 */
const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let sheet: typeof import("@/components/ui/sheet");
let sidebar: typeof import("@/components/ui/sidebar");
let DashboardTopBar: typeof import("@/components/dashboard/top-bar").DashboardTopBar;
let view: RenderResult | null = null;
let desktopWidth = 0;

/** Narrower than the 768px breakpoint below which useIsMobile reports a phone. */
const MOBILE_WIDTH = 500;

beforeAll(async () => {
  setupDom();
  desktopWidth = window.innerWidth;
  app = await installAppModules(replacer);
  // installAppModules registers a stand-in translator that answers with the key. Swap in the real hook, which links to
  // the i18n store copy imported here and turns the message files into the text on screen.
  ({ useI18nStore } = await import("@/store/i18n-store"));
  await replacer.replace(
    "@/hooks/use-translation",
    await importFresh<typeof import("@/hooks/use-translation")>("hooks/use-translation.ts"),
  );
  await installQuietTabsStore(replacer);
  // The sidebar renders its mobile sheet from the sheet module, and the top bar renders its trigger from the sidebar
  // module. Fresh copies registered under their specifiers make the three link to each other, and to the real hook,
  // whatever another test file left registered.
  await replacer.replace("@/components/ui/sheet", await importFresh<typeof import("@/components/ui/sheet")>("components/ui/sheet.tsx"));
  await replacer.replace("@/components/ui/sidebar", await importFresh<typeof import("@/components/ui/sidebar")>("components/ui/sidebar.tsx"));
  sheet = await import("@/components/ui/sheet");
  sidebar = await import("@/components/ui/sidebar");
  ({ DashboardTopBar } = await importFresh<typeof import("@/components/dashboard/top-bar")>("components/dashboard/top-bar.tsx"));
  // The top bar asks the browser for the global search shortcut.
  Reflect.set(globalThis, "chrome", {
    commands: { getAll: (callback: (found: chrome.commands.Command[]) => void) => callback([]) },
  });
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
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { name: "Reading", isDefault: true })],
  });
  app.useBookmarksStore.setState({ selectedCollection: "all" });
  act(() => {
    app.useSettingsStore.getState().reset();
  });
});

afterEach(() => {
  // The mobile cases narrow the window. Every case after them must see the desktop width again.
  Reflect.set(window, "innerWidth", desktopWidth);
});

/** Shows the element in the language, in place of whatever the last test showed, and returns its container. */
function mount(locale: Locale, element: ReactNode): HTMLElement {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, element);
  return view.container;
}

/** The name a screen reader announces for a button: its aria-label, else the text it holds. The icons have none. */
function accessibleName(button: Element): string {
  return button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "";
}

/** The text of the element that one of the dialog's aria attributes (aria-labelledby, aria-describedby) points to. */
function referencedText(dialog: Element, attribute: string): string {
  const id = dialog.getAttribute(attribute);
  return (id === null ? null : document.getElementById(id)?.textContent?.trim()) ?? "";
}

/** The name of the sidebar trigger in the dashboard's top bar, which sits in a sidebar provider and a router. */
function topBarTriggerName(locale: Locale): string {
  const container = mount(
    locale,
    createElement(
      MemoryRouter,
      { initialEntries: ["/"] },
      createElement(sidebar.SidebarProvider, null, createElement(DashboardTopBar)),
    ),
  );
  return accessibleName(getBySelector('header [data-slot="sidebar-trigger"]', container));
}

/**
 * Opens a sheet with nothing in it but a title and a description, and returns the screen reader name of each of its
 * buttons. Its close button is the only one it can have.
 */
function sheetButtonNames(locale: Locale): string[] {
  mount(
    locale,
    createElement(
      sheet.Sheet,
      { open: true },
      createElement(
        sheet.SheetContent,
        null,
        createElement(sheet.SheetTitle, null, "Title"),
        createElement(sheet.SheetDescription, null, "Description"),
      ),
    ),
  );
  // The content is portaled out of the container.
  return Array.from(document.querySelectorAll('[role="dialog"] button'), accessibleName);
}

/**
 * Shows the sidebar in a window narrower than the mobile breakpoint, where it is a sheet, and opens the sheet with the
 * trigger. The width is read when the sidebar mounts, so it is narrowed first; the afterEach above puts it back.
 */
function openMobileSidebar(locale: Locale): HTMLElement {
  Reflect.set(window, "innerWidth", MOBILE_WIDTH);
  mount(
    locale,
    createElement(
      sidebar.SidebarProvider,
      null,
      createElement(sidebar.SidebarTrigger),
      createElement(sidebar.Sidebar, null, createElement("p", null, "Body")),
    ),
  );
  click(getBySelector('[data-slot="sidebar-trigger"]'));
  // The sheet is portaled out of the container. Only the mobile sidebar carries data-mobile.
  return getBySelector('[role="dialog"][data-mobile="true"]');
}

interface Copy {
  close: string;
  toggleSidebar: string;
  sidebarTitle: string;
  sidebarDescription: string;
}

const COPY: Record<Locale, Copy> = {
  zh_CN: {
    close: "关闭",
    toggleSidebar: "切换侧边栏",
    sidebarTitle: "侧边栏",
    sidebarDescription: "显示移动端侧边栏。",
  },
  en: {
    close: "Close",
    toggleSidebar: "Toggle Sidebar",
    sidebarTitle: "Sidebar",
    sidebarDescription: "Displays the mobile sidebar.",
  },
};

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

for (const locale of LOCALES) {
  const copy = COPY[locale];

  describe(`sheet and sidebar, ${locale}`, () => {
    test(`${locale}: the top bar's sidebar trigger is named "${copy.toggleSidebar}"`, () => {
      expect(topBarTriggerName(locale)).toBe(copy.toggleSidebar);
    });

    test(`${locale}: an open sheet's close button is named "${copy.close}"`, () => {
      expect(sheetButtonNames(locale)).toEqual([copy.close]);
    });

    test(`${locale}: the mobile sidebar sheet is titled "${copy.sidebarTitle}"`, () => {
      expect(referencedText(openMobileSidebar(locale), "aria-labelledby")).toBe(copy.sidebarTitle);
    });

    test(`${locale}: the mobile sidebar sheet is described as "${copy.sidebarDescription}"`, () => {
      expect(referencedText(openMobileSidebar(locale), "aria-describedby")).toBe(copy.sidebarDescription);
    });
  });
}

/** The messages this change added. The sheet's close button adds none: it reads dialog_close, as the dialog's does. */
const NEW_MESSAGES: Record<string, Record<Locale, string>> = {
  sidebar_toggle: { en: COPY.en.toggleSidebar, zh_CN: COPY.zh_CN.toggleSidebar },
  sidebar_mobileTitle: { en: COPY.en.sidebarTitle, zh_CN: COPY.zh_CN.sidebarTitle },
  sidebar_mobileDescription: { en: COPY.en.sidebarDescription, zh_CN: COPY.zh_CN.sidebarDescription },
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

  test("the close message the sheet reuses reads Close in English and 关闭 in Chinese", () => {
    expect(messageOf(en, "dialog_close")).toBe(COPY.en.close);
    expect(messageOf(zhCN, "dialog_close")).toBe(COPY.zh_CN.close);
  });
});
