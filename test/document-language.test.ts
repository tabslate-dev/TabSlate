// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { SupportedLanguage } from "@/store/i18n-store";
import { setupDom, teardownDom } from "./helpers/dom-environment";
import { runsInIsolatedProcess } from "./helpers/isolated-run";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

if (runsInIsolatedProcess(import.meta.filename)) {
  const DATE_LOCALE_KEY = "i18n_dateLocale";

  const replacer = createModuleReplacer();
  /** A fresh copy of the store for each test, so none inherits another test's language or the pages it loaded. */
  let i18nStore: typeof import("@/store/i18n-store");
  /** What the browser's own i18n API answers for the date locale message: the locale tag of the message file it picked. */
  let browserLocale = "";
  const requestedKeys: string[] = [];
  /** The page's lang at the moment a page asked React to render. */
  const languageAtRender: string[] = [];

  function createRoot() {
    return {
      render: () => {
        languageAtRender.push(document.documentElement.lang);
      },
      unmount: () => {},
    };
  }

  function setLanguage(language: SupportedLanguage): void {
    i18nStore.useI18nStore.setState({ language });
  }

  beforeAll(async () => {
    setupDom();
    // Tests have no extension runtime, so the browser object is a stand-in with only the i18n API.
    await replacer.replace("wxt/browser", {
      browser: {
        i18n: {
          getMessage: (key: string) => {
            requestedKeys.push(key);
            return browserLocale;
          },
        },
      },
    });
    // The pages render through react-dom; here that only notes the page language at the moment of rendering.
    await replacer.replace("react-dom/client", { default: { createRoot }, createRoot });
    // The pages' own apps are not under test, and loading them would load the whole extension. Bun cannot
    // unregister a module mock, so these stand-ins last as long as the process; the guard at the top gives this
    // file a process of its own, where no other test file can import them.
    mock.module("@/entrypoints/newtab/App", () => ({ default: () => null }));
    mock.module("@/entrypoints/popup/App", () => ({ default: () => null }));
    mock.module("@/entrypoints/search/App", () => ({ SearchApp: () => null }));
  });
  afterAll(async () => {
    replacer.restore();
    await teardownDom();
  });
  beforeEach(async () => {
    localStorage.clear();
    browserLocale = "";
    requestedKeys.length = 0;
    languageAtRender.length = 0;
    document.documentElement.removeAttribute("lang");
    i18nStore = await importFresh<typeof import("@/store/i18n-store")>("store/i18n-store.ts");
  });
  afterEach(() => {
    document.getElementById("root")?.remove();
  });

  // Every page ships with lang="en". A screen reader reads the page by that language and the browser picks fonts
  // and hyphenation by it, so when the text on screen is Chinese the page has to say so.
  describe("syncDocumentLanguage", () => {
    test("sets the page language to Chinese at once when the display language is Chinese", () => {
      setLanguage("zh_CN");

      i18nStore.syncDocumentLanguage();

      expect(document.documentElement.lang).toBe("zh-CN");
    });

    test("sets the page language to English at once when the display language is English", () => {
      setLanguage("en");

      i18nStore.syncDocumentLanguage();

      expect(document.documentElement.lang).toBe("en");
    });

    test("follows the display language when it changes", () => {
      setLanguage("zh_CN");
      i18nStore.syncDocumentLanguage();

      setLanguage("en");
      expect(document.documentElement.lang).toBe("en");

      setLanguage("zh_CN");
      expect(document.documentElement.lang).toBe("zh-CN");
    });

    test("with the automatic setting takes the locale of the messages the browser picked", () => {
      browserLocale = "zh-CN";
      setLanguage("auto");

      i18nStore.syncDocumentLanguage();

      expect(document.documentElement.lang).toBe("zh-CN");
      expect(requestedKeys).toEqual([DATE_LOCALE_KEY]);
    });

    test("with the automatic setting a browser in another language gets English", () => {
      browserLocale = "fr-FR";
      setLanguage("auto");

      i18nStore.syncDocumentLanguage();

      expect(document.documentElement.lang).toBe("en");
    });

    test("asks the browser again when the setting goes back to automatic", () => {
      setLanguage("en");
      i18nStore.syncDocumentLanguage();
      expect(requestedKeys).toEqual([]);

      browserLocale = "zh-CN";
      setLanguage("auto");

      expect(document.documentElement.lang).toBe("zh-CN");
      expect(requestedKeys).toEqual([DATE_LOCALE_KEY]);
    });

    test("leaves the page alone when something other than the language changes", () => {
      browserLocale = "zh-CN";
      setLanguage("auto");
      i18nStore.syncDocumentLanguage();
      expect(requestedKeys).toEqual([DATE_LOCALE_KEY]);

      // The messages finishing loading, and the same language being chosen again.
      i18nStore.useI18nStore.setState({ isHydrated: true, messages: {} });
      setLanguage("auto");

      expect(requestedKeys).toEqual([DATE_LOCALE_KEY]);
      expect(document.documentElement.lang).toBe("zh-CN");
    });

    test("stops following the display language once unsubscribed", () => {
      setLanguage("zh_CN");
      const unsubscribe = i18nStore.syncDocumentLanguage();

      unsubscribe();
      setLanguage("en");

      expect(document.documentElement.lang).toBe("zh-CN");
    });
  });

  describe("the pages", () => {
    const pages = [
      { name: "new tab page", script: "entrypoints/newtab/main.tsx" },
      { name: "popup", script: "entrypoints/popup/main.tsx" },
      { name: "search page", script: "entrypoints/search/main.tsx" },
    ];

    for (const page of pages) {
      test(`the ${page.name} sets the page language before it renders`, async () => {
        // The page imports the store by its alias, so it must find this test's copy there. This comes before the
        // language is set: the first replacement loads the registry's own copy of the store, which would hydrate
        // that language from localStorage and try to fetch its messages.
        await replacer.replace("@/store/i18n-store", i18nStore);
        setLanguage("zh_CN");
        const root = document.createElement("div");
        root.id = "root";
        document.body.appendChild(root);

        await importFresh(page.script);

        expect(languageAtRender).toEqual(["zh-CN"]);
      });
    }
  });
}
