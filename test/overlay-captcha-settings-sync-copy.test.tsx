// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { ApiUser } from "@/lib/api";
import type { SyncStatus } from "@/lib/sync-engine";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, submitForm, teardownDom, typeInto, type AppModules, type RenderResult } from "./helpers/dom-environment";

type Locale = "en" | "zh_CN";

/**
 * Five single strings were written as English into the markup: the placeholder of the search overlay's input, the title
 * of the captcha frame, the disabled upgrade button on the free plan, the settings dialog's fallback when deleting the
 * account fails with something that is not an Error, and the name of the sync status that screen readers announce. A
 * Chinese UI showed all five in English. These tests render each one through the real translation hook and the real
 * message files, as a Chinese UI would: English left behind shows up as the received text, and a missing message cannot
 * hide behind a translator that answers with the key. Assertions are on strings, because Bun takes minutes to print a
 * DOM element when an assertion on one fails.
 */
const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;
let SearchOverlay: typeof import("@/components/search/search-overlay").SearchOverlay;
let Procaptcha: typeof import("@/components/procaptcha").Procaptcha;
let SettingsDialog: typeof import("@/components/dashboard/settings-dialog").SettingsDialog;
let SyncStatusIndicator: typeof import("@/components/dashboard/sidebar/sync-status").SyncStatusIndicator;
let view: RenderResult | null = null;

interface DeletionSchedule {
  scheduled_at: number;
  executes_at: number;
}

interface AuthStub {
  user: ApiUser | null;
  requestAccountDeletion: () => Promise<DeletionSchedule>;
  logout: () => void;
}

/** The settings dialog reads the signed-in user and asks this store to delete the account; the real one would reach the sync server. */
const useAuthStore = create<AuthStub>()(() => ({
  user: null,
  requestAccountDeletion: async () => ({ scheduled_at: 0, executes_at: 0 }),
  logout: () => {},
}));

const MEMBER: ApiUser = {
  id: "user",
  name: "User",
  email: "user@example.com",
  is_verified: true,
  created_at: 1_700_000_000,
  updated_at: 1_700_000_000,
};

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
  await replacer.replace("@/store/auth-store", { useAuthStore });
  // The sync status shows its normal controls once the account data collection is allowed, which a Chromium build always
  // has. test/sync-status-consent.test.tsx registers a hook that says it is not, and Bun registers it for every test file.
  await replacer.replace("@/hooks/use-account-data-consent", { useAccountDataConsent: () => true });
  ({ usePlanStore } = await import("@/store/plan-store"));
  ({ SearchOverlay } = await importFresh<typeof import("@/components/search/search-overlay")>("components/search/search-overlay.tsx"));
  ({ Procaptcha } = await importFresh<typeof import("@/components/procaptcha")>("components/procaptcha.tsx"));
  ({ SettingsDialog } = await importFresh<typeof import("@/components/dashboard/settings-dialog")>("components/dashboard/settings-dialog.tsx"));
  ({ SyncStatusIndicator } = await importFresh<typeof import("@/components/dashboard/sidebar/sync-status")>("components/dashboard/sidebar/sync-status.tsx"));
  // The overlay asks the background for the open tabs as soon as it mounts. Nothing answers here, so it shows none.
  // Set last: the modules above must not capture this stand-in when they load.
  Reflect.set(globalThis, "chrome", { runtime: { sendMessage: () => {} } });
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
  useAuthStore.setState({
    user: MEMBER,
    requestAccountDeletion: async () => ({ scheduled_at: 0, executes_at: 0 }),
  });
  usePlanStore.setState({ subscription: null });
});

/** Shows the element in the language, in place of whatever the last test showed, and returns its container. */
function mount(locale: Locale, element: ReactNode): HTMLElement {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, element);
  return view.container;
}

const textOf = (element: Element) => element.textContent?.trim() ?? "";

/** Opens the settings dialog on one of its tabs. It is portaled out of the container, so what it holds is found from the document. */
function mountSettings(locale: Locale, initialTab: "plan" | "account"): void {
  mount(locale, createElement(SettingsDialog, { open: true, onOpenChange: () => {}, initialTab }));
}

/** What the text of the delete account form's error line is once its request fails the way the test's stand-in store says. */
async function deletionErrorText(locale: Locale): Promise<string> {
  mountSettings(locale, "account");
  // The danger zone's button is the only destructive one until the confirmation opens.
  click(getBySelector('button[data-variant="destructive"]'));
  typeInto(getBySelector<HTMLInputElement>("#delete-account-password"), "password");
  await submitForm(getBySelector<HTMLFormElement>("form"));
  return textOf(getBySelector("form p"));
}

/**
 * The captcha frame, rendered into a container that never joins the document. The frame's page is never loaded in tests,
 * and happy-dom logs an error for every frame with a src that does join it.
 */
function mountCaptchaFrame(locale: Locale): HTMLElement {
  const detached = document.createElement("div");
  mount(
    locale,
    createPortal(
      createElement(Procaptcha, { siteKey: "site-key", serverUrl: "https://sync.example.com", onToken: () => {} }),
      detached,
    ),
  );
  return detached;
}

/** The names of everything in the sync status row that a screen reader announces by label: the status, then the sync button. */
function syncRowLabels(locale: Locale, status: SyncStatus): Array<string | null> {
  const container = mount(
    locale,
    createElement(SyncStatusIndicator, {
      status,
      errorMessage: null,
      onForceSync: () => {},
      isGuest: false,
      onRegister: () => {},
    }),
  );
  return Array.from(container.querySelectorAll("[aria-label]"), (element) => element.getAttribute("aria-label"));
}

interface Copy {
  overlayPlaceholder: string;
  captchaTitle: string;
  comingSoon: string;
  deletionFallback: string;
  /** The name of the status element for each status. */
  syncStatus: Record<SyncStatus, string>;
  /** The name of the sync button beside it, which was translated already. */
  syncNow: string;
}

const COPY: Record<Locale, Copy> = {
  zh_CN: {
    overlayPlaceholder: "搜索书签、标签页或网页…",
    captchaTitle: "人机验证",
    comingSoon: "即将推出…",
    deletionFallback: "出了点问题。",
    syncStatus: {
      idle: "同步状态：已同步",
      syncing: "同步状态：同步中…",
      error: "同步状态：同步失败",
      offline: "同步状态：离线",
    },
    syncNow: "立即同步",
  },
  en: {
    // What the overlay said before was "Search bookmarks, tabs, or the web…". It now says what the dashboard's search box says.
    overlayPlaceholder: "Search your bookmarks, tabs, or the web...",
    captchaTitle: "CAPTCHA verification",
    comingSoon: "Coming Soon...",
    deletionFallback: "Something went wrong.",
    syncStatus: {
      idle: "Sync status: Synced",
      syncing: "Sync status: Syncing...",
      error: "Sync status: Sync error",
      offline: "Sync status: Offline",
    },
    syncNow: "Sync now",
  },
};

const LOCALES: readonly Locale[] = ["zh_CN", "en"];
const SYNC_STATUSES: readonly SyncStatus[] = ["idle", "syncing", "error", "offline"];

for (const locale of LOCALES) {
  const copy = COPY[locale];

  describe(`search overlay, ${locale}`, () => {
    test(`${locale}: the input's placeholder is "${copy.overlayPlaceholder}"`, () => {
      const container = mount(locale, createElement(SearchOverlay, { onClose: () => {}, session: "session" }));
      expect(getBySelector("input", container).getAttribute("placeholder")).toBe(copy.overlayPlaceholder);
    });
  });

  describe(`captcha frame, ${locale}`, () => {
    test(`${locale}: the frame is titled "${copy.captchaTitle}"`, () => {
      expect(getBySelector("iframe", mountCaptchaFrame(locale)).getAttribute("title")).toBe(copy.captchaTitle);
    });
  });

  describe(`settings dialog, ${locale}`, () => {
    test(`${locale}: on the free plan the disabled upgrade button reads "${copy.comingSoon}"`, () => {
      mountSettings(locale, "plan");
      expect(textOf(getBySelector('[role="dialog"] button[disabled]'))).toBe(copy.comingSoon);
    });

    test(`${locale}: a failed account deletion that threw something other than an Error says "${copy.deletionFallback}"`, async () => {
      useAuthStore.setState({
        requestAccountDeletion: async () => {
          throw "the request was dropped";
        },
      });
      expect(await deletionErrorText(locale)).toBe(copy.deletionFallback);
    });

    test(`${locale}: a failed account deletion that threw an Error shows the Error's own text, which comes from the server or the network`, async () => {
      useAuthStore.setState({
        requestAccountDeletion: async () => {
          throw new Error("Failed to fetch");
        },
      });
      expect(await deletionErrorText(locale)).toBe("Failed to fetch");
    });
  });

  describe(`sync status, ${locale}`, () => {
    for (const status of SYNC_STATUSES) {
      test(`${locale}: with the status ${status} its screen reader name is "${copy.syncStatus[status]}"`, () => {
        expect(syncRowLabels(locale, status)).toEqual([copy.syncStatus[status], copy.syncNow]);
      });
    }
  });
}

/** The messages this change added. The overlay reuses search_placeholderGlobal and the deletion fallback popup_somethingWentWrong. */
const NEW_MESSAGES: Record<string, Record<Locale, string>> = {
  procaptcha_frameTitle: { en: COPY.en.captchaTitle, zh_CN: COPY.zh_CN.captchaTitle },
  settings_planComingSoon: { en: COPY.en.comingSoon, zh_CN: COPY.zh_CN.comingSoon },
  sync_statusLabel: { en: "Sync status: $1", zh_CN: "同步状态：$1" },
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
