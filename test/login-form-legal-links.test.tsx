// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { create } from "zustand";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  getByText,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  translateKey,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

/**
 * The register page links to the terms of service and the privacy policy, and the site keeps a Chinese copy
 * of each under /zh/. A link opens the copy in the language of the messages on screen. With the setting on
 * "auto" the browser chose those messages, and the stand-in for its i18n API (below) reports which file that
 * was; the browser's own language does not decide it, because the extension has no messages in most languages.
 */
const ENGLISH_PAGES = {
  terms: "https://tabslate.com/terms",
  privacy: "https://tabslate.com/privacy-policy",
};
const CHINESE_PAGES = {
  terms: "https://tabslate.com/zh/terms",
  privacy: "https://tabslate.com/zh/privacy-policy",
};

const replacer = createModuleReplacer();
let app: AppModules;
let LoginForm: typeof import("@/components/login-form").LoginForm;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let view: RenderResult | null = null;
/** The locale tag of the message file the browser picked for the interface. */
let interfaceLocale = "en";

interface AuthStub {
  login: () => Promise<void>;
  register: () => Promise<void>;
  forgotPassword: () => Promise<void>;
  resetPassword: () => Promise<void>;
  serverUrl: string;
  setServerUrl: (url: string) => void;
}

/** The real store persists through the extension's storage. An empty server URL also keeps the API client from sending anything. */
const useAuthStore = create<AuthStub>()(() => ({
  login: async () => {},
  register: async () => {},
  forgotPassword: async () => {},
  resetPassword: async () => {},
  serverUrl: "",
  setServerUrl: () => {},
}));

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
  app = await installAppModules(replacer);
  ({ useI18nStore } = await import("@/store/i18n-store"));
  // Like the real hook, this follows the language setting, which starts as "auto".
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
  ({ LoginForm } = await importFresh<typeof import("@/components/login-form")>("components/login-form.tsx"));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  interfaceLocale = "en";
  useI18nStore.setState({ language: "auto", messages: null });
});

function renderRegisterPage(): void {
  view = render(app, createElement(LoginForm, { initialMode: "register" }));
}

function legalLinks(): { terms: string | null; privacy: string | null } {
  return {
    terms: getByText("auth_termsOfService").getAttribute("href"),
    privacy: getByText("auth_privacyPolicy").getAttribute("href"),
  };
}

describe("the register page's terms and privacy links", () => {
  test("open the Chinese pages when the setting is auto and the browser picked the Chinese messages", () => {
    interfaceLocale = "zh-CN";
    renderRegisterPage();
    expect(legalLinks()).toEqual(CHINESE_PAGES);
  });

  test("open the English pages when the setting is auto and the browser picked the English messages", () => {
    renderRegisterPage();
    expect(legalLinks()).toEqual(ENGLISH_PAGES);
  });

  test("open the English pages for a Chinese browser that shows the English messages", () => {
    // A browser in Traditional Chinese has no messages here, so the interface is English.
    const restoreNavigatorLanguage = stubNavigatorLanguage("zh-TW");
    try {
      renderRegisterPage();
      expect(legalLinks()).toEqual(ENGLISH_PAGES);
    } finally {
      restoreNavigatorLanguage();
    }
  });

  test("open the Chinese pages when the setting is Chinese, whichever messages the browser picked", () => {
    useI18nStore.setState({ language: "zh_CN" });
    renderRegisterPage();
    expect(legalLinks()).toEqual(CHINESE_PAGES);
  });

  test("open the English pages when the setting is English, whichever messages the browser picked", () => {
    interfaceLocale = "zh-CN";
    useI18nStore.setState({ language: "en" });
    renderRegisterPage();
    expect(legalLinks()).toEqual(ENGLISH_PAGES);
  });
});
