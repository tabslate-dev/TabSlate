// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { act, createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { create } from "zustand";
import type { ApiUser } from "@/lib/api";
import type { Bookmark } from "@/lib/types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, translateKey, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

/**
 * The extension ships English and Simplified Chinese. A browser in any other language shows the English
 * messages, so every date on the dashboard must come out in the language of the messages on screen
 * and not in the browser's own, which here is Russian.
 */
const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let BookmarkForm: typeof import("@/components/dashboard/shared/bookmark-form").BookmarkForm;
let DashboardTopBar: typeof import("@/components/dashboard/top-bar").DashboardTopBar;
let SettingsDialog: typeof import("@/components/dashboard/settings-dialog").SettingsDialog;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;
let WorkspaceCard: typeof import("@/components/dashboard/workspace-manager/workspace-card").WorkspaceCard;
let view: RenderResult | null = null;
let restoreNavigatorLanguage: () => void = () => {};
/** The locale tag of the message file the browser picked for the interface. */
let interfaceLocale = "en";

interface AuthStub {
  user: ApiUser | null;
  requestAccountDeletion: () => Promise<{ scheduled_at: number; executes_at: number }>;
  logout: () => void;
}

/** The settings dialog reads the signed-in user; the real store would persist through the extension's storage. */
const useAuthStore = create<AuthStub>()(() => ({
  user: null,
  requestAccountDeletion: async () => ({ scheduled_at: 0, executes_at: 0 }),
  logout: () => {},
}));

const added = new Date(2026, 0, 2, 12);
const updated = new Date(2026, 2, 4, 12);
const saved: Bookmark = makeBookmark("saved", {
  title: "Saved",
  url: "https://example.com/saved",
  collectionId: "reading",
  createdAt: added.toISOString(),
  updatedAt: updated.getTime(),
});

function stubNavigatorLanguage(language: string): () => void {
  const target = navigator;
  const previous = Object.getOwnPropertyDescriptor(target, "language");
  Object.defineProperty(target, "language", { configurable: true, get: () => language });
  return () => {
    if (previous) {
      Object.defineProperty(target, "language", previous);
    } else {
      Reflect.deleteProperty(target, "language");
    }
  };
}

beforeAll(async () => {
  setupDom();
  restoreNavigatorLanguage = stubNavigatorLanguage("ru-RU");
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  ({ useI18nStore } = await import("@/store/i18n-store"));
  // Like the real hook, this follows the language setting, which starts as "auto": the browser chose the
  // messages, and the stand-in for its i18n API (below) reports which file that was.
  await replacer.replace("@/hooks/use-translation", {
    useTranslation: () => ({
      t: translateKey,
      tNode: (_key: string, node: ReactNode) => node,
      language: useI18nStore((state) => state.language),
    }),
  });
  await replacer.replace("wxt/browser", {
    browser: { i18n: { getMessage: (key: string) => (key === "i18n_dateLocale" ? interfaceLocale : "") } },
  });
  await replacer.replace("@/store/auth-store", { useAuthStore });
  Reflect.set(globalThis, "chrome", {
    commands: { getAll: (callback: (found: chrome.commands.Command[]) => void) => callback([]) },
  });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ usePlanStore } = await import("@/store/plan-store"));
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card/index.tsx"));
  ({ BookmarkForm } = await importFresh<typeof import("@/components/dashboard/shared/bookmark-form")>("components/dashboard/shared/bookmark-form.tsx"));
  ({ DashboardTopBar } = await importFresh<typeof import("@/components/dashboard/top-bar")>("components/dashboard/top-bar.tsx"));
  ({ SettingsDialog } = await importFresh<typeof import("@/components/dashboard/settings-dialog")>("components/dashboard/settings-dialog.tsx"));
  ({ WorkspaceCard } = await importFresh<typeof import("@/components/dashboard/workspace-manager/workspace-card")>("components/dashboard/workspace-manager/workspace-card.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  restoreNavigatorLanguage();
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  interfaceLocale = "en";
  useI18nStore.setState({ language: "auto", messages: null });
  useAuthStore.setState({ user: null });
  usePlanStore.setState({ subscription: null });
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { name: "Reading", isDefault: true })],
    tags: [],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap([saved]),
    countsByCollection: countsByCollection([saved]),
    selectedCollection: "all",
    sortBy: "date-newest",
  });
});
afterEach(() => {
  setSystemTime();
});

describe("a list row's date", () => {
  const row = makeBookmark("row", { title: "Row", createdAt: new Date(2020, 0, 2, 12).toISOString() });
  const rowDate = () => getBySelector("[data-card-date]").textContent;

  test("is English when the interface shows the English messages, whatever the browser's language", () => {
    view = render(app, createElement(BookmarkCard, { bookmark: row, variant: "list" }));
    expect(rowDate()).toBe("Jan 2, 2020");
  });

  test("is Chinese when the interface shows the Chinese messages", () => {
    interfaceLocale = "zh-CN";
    view = render(app, createElement(BookmarkCard, { bookmark: row, variant: "list" }));
    expect(rowDate()).toBe("2020年1月2日");
  });

  test("changes with the language setting", () => {
    view = render(app, createElement(BookmarkCard, { bookmark: row, variant: "list" }));
    expect(rowDate()).toBe("Jan 2, 2020");

    act(() => useI18nStore.setState({ language: "zh_CN" }));
    expect(rowDate()).toBe("2020年1月2日");

    act(() => useI18nStore.setState({ language: "en" }));
    expect(rowDate()).toBe("Jan 2, 2020");

    interfaceLocale = "zh-CN";
    act(() => useI18nStore.setState({ language: "auto" }));
    expect(rowDate()).toBe("2020年1月2日");
  });
});

describe("the top bar's full date", () => {
  function renderBar(): void {
    setSystemTime(new Date(2026, 10, 27, 9, 5));
    view = render(app, createElement(
      MemoryRouter,
      { initialEntries: ["/"] },
      createElement(SidebarProvider, null, createElement(DashboardTopBar)),
    ));
  }

  test("is English when the interface shows the English messages", () => {
    renderBar();
    const clock = getBySelector("[data-topbar-clock]");
    expect(clock.textContent).toBe("09:05");
    expect(clock.getAttribute("title")).toBe("Friday, November 27, 2026");
    expect(clock.getAttribute("aria-label")).toBe("Friday, November 27, 2026 09:05");
  });

  test("is Chinese when the interface shows the Chinese messages", () => {
    interfaceLocale = "zh-CN";
    renderBar();
    expect(getBySelector("[data-topbar-clock]").getAttribute("title")).toContain("2026年11月27日");
  });
});

describe("the bookmark form's added and updated dates", () => {
  const renderForm = () => render(app, createElement(
    MemoryRouter,
    { initialEntries: ["/"] },
    createElement(BookmarkForm, { bookmark: saved, onDone: () => {}, onCancel: () => {} }),
  ));

  test("are English when the interface shows the English messages", () => {
    view = renderForm();
    const text = view.container.textContent ?? "";
    expect(text).toContain("bookmarkForm_added[Jan 2, 2026]");
    expect(text).toContain("bookmarkForm_updated[Mar 4, 2026]");
  });

  test("are Chinese when the interface shows the Chinese messages", () => {
    interfaceLocale = "zh-CN";
    view = renderForm();
    const text = view.container.textContent ?? "";
    expect(text).toContain("bookmarkForm_added[2026年1月2日]");
    expect(text).toContain("bookmarkForm_updated[2026年3月4日]");
  });
});

describe("a deleted workspace's deletion date", () => {
  const deletedAt = new Date(2026, 7, 1, 12);
  const renderCard = () => render(app, createElement(WorkspaceCard, {
    workspace: makeWorkspace("old", { deletedAt: deletedAt.getTime() }),
    counts: { collections: 1, bookmarks: 2, savedGroups: 0 },
    retentionLabel: "retention",
    canDelete: true,
    onSwitch: () => {},
    onRename: () => {},
    onRecolor: () => {},
    onDelete: () => {},
    onRestore: () => {},
    onPermanentlyDelete: () => {},
  }));

  test("is English when the interface shows the English messages", () => {
    view = renderCard();
    expect(view.container.textContent).toContain(`workspaceManager_deletedAt[${new Intl.DateTimeFormat("en").format(deletedAt)}]`);
  });

  test("is Chinese when the interface shows the Chinese messages", () => {
    interfaceLocale = "zh-CN";
    view = renderCard();
    expect(view.container.textContent).toContain(`workspaceManager_deletedAt[${new Intl.DateTimeFormat("zh-CN").format(deletedAt)}]`);
  });
});

describe("the settings dialog's dates", () => {
  const memberSince = new Date(2024, 4, 6, 12);
  const renewal = new Date(2027, 0, 9, 12);
  const deletion = new Date(2026, 11, 5, 12);
  const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

  function renderSettings(initialTab: "plan" | "account"): string {
    view = render(app, createElement(
      MemoryRouter,
      null,
      createElement(SettingsDialog, { open: true, onOpenChange: () => {}, initialTab }),
    ));
    return getBySelector('[role="dialog"]').textContent ?? "";
  }
  function subscribe(): void {
    usePlanStore.setState({ subscription: { plan: "pro", status: "ACTIVE", expires_at: seconds(renewal) } });
  }
  function signInWithPendingDeletion(): void {
    useAuthStore.setState({
      user: {
        id: "user",
        name: "User",
        email: "user@example.com",
        is_verified: true,
        created_at: seconds(memberSince),
        updated_at: seconds(memberSince),
        deletion_scheduled_at: seconds(deletion),
      },
    });
  }

  test("the plan's renewal date is English when the interface shows the English messages", () => {
    subscribe();
    expect(renderSettings("plan")).toContain("settings_planRenewsOn[Jan 9, 2027]");
  });

  test("the plan's renewal date is Chinese when the interface shows the Chinese messages", () => {
    interfaceLocale = "zh-CN";
    subscribe();
    expect(renderSettings("plan")).toContain("settings_planRenewsOn[2027年1月9日]");
  });

  test("the member-since and deletion dates are English when the interface shows the English messages", () => {
    signInWithPendingDeletion();
    const text = renderSettings("account");
    expect(text).toContain("May 6, 2024");
    expect(text).toContain("settings_accountDeletionPendingDesc[December 5, 2026]");
  });

  test("the member-since and deletion dates are Chinese when the interface shows the Chinese messages", () => {
    interfaceLocale = "zh-CN";
    signInWithPendingDeletion();
    const text = renderSettings("account");
    expect(text).toContain("2024年5月6日");
    expect(text).toContain("settings_accountDeletionPendingDesc[2026年12月5日]");
  });
});
