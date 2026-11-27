// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

type Locale = "en" | "zh_CN";

interface MenuItem {
  id?: string;
  title?: string;
  contexts?: string[];
}

interface InstalledDetails {
  reason: string;
}

type InstalledListener = (details: InstalledDetails) => unknown;

/**
 * The right-click menu item "Save to TabSlate" was created with its English title, so every browser language showed
 * it in English. The background registers it when the browser fires onInstalled, and no other test fires that event,
 * so these tests load the real background entrypoint against a fake browser and fire it. The fake browser answers
 * chrome.i18n.getMessage from the real message files, as a browser in that language does, with an empty string for a
 * key a file lacks: a missing message cannot hide behind a translator that answers with the key. The background loads
 * no store, so the item follows the browser's UI language as of the install event, not the in-app language setting.
 */
const LOCALES: Locale[] = ["en", "zh_CN"];
const MESSAGES: Record<Locale, Record<string, { message: string }>> = { en, zh_CN: zhCN };
/** What the item reads in each browser language: the English it always had, and the Chinese this change adds. */
const TITLES: Record<Locale, string> = { en: "Save to TabSlate", zh_CN: "保存到 TabSlate" };

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const originalDefineBackground = Reflect.get(globalThis, "defineBackground");

beforeAll(async () => {
  // Installing reports an extension_installed event, and the environment may have analytics switched on.
  await replacer.replace("@/lib/analytics", { analytics: { init: async () => {}, track: () => {} } });
  Reflect.set(globalThis, "defineBackground", (main: () => void) => main());
});

afterAll(() => {
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  Reflect.set(globalThis, "defineBackground", originalDefineBackground);
});

/**
 * Loads a fresh copy of the background entrypoint in a browser whose UI language is the locale, fires the install
 * event at every listener the background registered, and returns the menu items it created.
 */
async function install(locale: Locale): Promise<MenuItem[]> {
  const installedListeners: InstalledListener[] = [];
  const created: MenuItem[] = [];
  const event = { addListener: () => {}, removeListener: () => {} };
  Reflect.set(globalThis, "chrome", {
    i18n: {
      getMessage: (key: string) => {
        const entry = MESSAGES[locale][key];
        return entry ? entry.message : "";
      },
    },
    runtime: {
      onInstalled: { addListener: (listener: InstalledListener) => { installedListeners.push(listener); } },
      onStartup: event,
      onMessage: event,
      getManifest: () => ({ version: "0.0.0" }),
    },
    permissions: { onAdded: event, onRemoved: event },
    contextMenus: {
      onClicked: event,
      removeAll: (callback: () => void) => { callback(); },
      create: (item: MenuItem) => { created.push(item); },
    },
    commands: { onCommand: event },
    tabs: { onCreated: event, onRemoved: event, onUpdated: event, onActivated: event, onMoved: event },
    tabGroups: { onCreated: event, onRemoved: event, onUpdated: event, onMoved: event },
    // The background asks session storage to hide from content scripts; this one has no such setting to apply.
    storage: { session: {} },
  });
  await importFresh("entrypoints/background.ts");
  for (const listener of installedListeners) {
    await listener({ reason: "install" });
  }
  return created;
}

describe("the right-click menu item registered when the extension is installed", () => {
  for (const locale of LOCALES) {
    test(`is titled in the browser's language (${locale})`, async () => {
      const created = await install(locale);

      expect(created.map((item) => item.title)).toEqual([TITLES[locale]]);
      expect(created.map((item) => item.id)).toEqual(["save-to-tabslate"]);
      expect(created.map((item) => item.contexts)).toEqual([["page", "selection", "link"]]);
    });
  }
});
