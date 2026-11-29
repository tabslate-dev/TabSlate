import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";

import { SEARCH_OVERLAY_CLOSE_MESSAGE } from "../lib/messages";
import { SearchOverlaySessionStore } from "../lib/search-overlay-session";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

const SESSION = "a49f0fa8-2f92-467f-bda2-c1a2e5906d25";
const TAB_ID = 7;

const render = mock(() => {});
const createRoot = mock(() => ({ render, unmount: () => {} }));

mock.module("react-dom/client", () => ({
  default: { createRoot },
  createRoot,
}));
mock.module("@/components/search/search-overlay", () => ({
  SearchOverlay: () => null,
}));
mock.module("@/components/theme-provider", () => ({
  ThemeProvider: ({ children }) => children,
}));
mock.module("@/assets/globals.css", () => ({}));

const replacer = createModuleReplacer();
const fakedGlobals = ["chrome", "document", "location", "window", "setInterval", "clearInterval"];
let savedGlobals = {};
let postMessage;
let intervals;
let clearedIntervals;
/** The locale tag of the message file the browser picked for the interface. */
let browserLocale = "";
/** A fresh copy of the i18n store for each test, so none inherits another test's language or the pages it loaded. */
let i18nStore;

/** The i18n store keeps its language in the page's localStorage. */
function createMemoryStorage() {
  const items = new Map();
  return {
    getItem: (name) => items.get(name) ?? null,
    setItem: (name, value) => {
      items.set(name, value);
    },
    removeItem: (name) => {
      items.delete(name);
    },
  };
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function stubValidation(validate) {
  globalThis.chrome = { runtime: { sendMessage: mock(validate) } };
}

async function openOverlayPage(search) {
  globalThis.location = { search };
  await import(`../entrypoints/search-overlay/main.tsx?test=${Date.now()}-${Math.random()}`);
  await flush();
}

beforeAll(async () => {
  // The page sets its language from the store, and with the automatic setting the browser's i18n API decides it.
  // Tests have no extension runtime, so the browser object is a stand-in with only that API.
  await replacer.replace("wxt/browser", { browser: { i18n: { getMessage: () => browserLocale } } });
});

afterAll(() => {
  replacer.restore();
});

beforeEach(async () => {
  savedGlobals = Object.fromEntries(
    fakedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  render.mockClear();
  createRoot.mockClear();
  postMessage = mock(() => {});
  intervals = [];
  clearedIntervals = [];
  browserLocale = "";

  globalThis.window = { parent: { postMessage }, localStorage: createMemoryStorage() };
  globalThis.document = {
    documentElement: { style: {} },
    body: { style: {} },
    getElementById: (id) => (id === "root" ? { id } : null),
  };
  globalThis.setInterval = (callback, delay) => {
    intervals.push({ callback, delay });
    return intervals.length;
  };
  globalThis.clearInterval = (handle) => {
    clearedIntervals.push(handle);
  };

  i18nStore = await importFresh("store/i18n-store.ts");
  // The page imports the store by its alias, so it must find this test's copy there.
  await replacer.replace("@/store/i18n-store", i18nStore);
});

afterEach(() => {
  for (const name of fakedGlobals) {
    const descriptor = savedGlobals[name];
    if (descriptor) {
      Object.defineProperty(globalThis, name, descriptor);
    } else {
      delete globalThis[name];
    }
  }
});

describe("search overlay page", () => {
  test("asks the host page to remove it when the URL carries no session", async () => {
    stubValidation(async () => ({ ok: true }));

    await openOverlayPage("");

    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith({ type: SEARCH_OVERLAY_CLOSE_MESSAGE }, "*");
  });

  test("asks the host page to remove it when background rejects the session", async () => {
    stubValidation(async () => ({ ok: false }));

    await openOverlayPage(`?session=${SESSION}`);

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: "VALIDATE_SEARCH_OVERLAY_SESSION",
      session: SESSION,
    });
    expect(render).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith({ type: SEARCH_OVERLAY_CLOSE_MESSAGE }, "*");
  });

  test("asks the host page to remove it when the session check cannot reach background", async () => {
    stubValidation(async () => {
      throw new Error("Could not establish connection. Receiving end does not exist.");
    });

    await openOverlayPage(`?session=${SESSION}`);

    expect(render).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith({ type: SEARCH_OVERLAY_CLOSE_MESSAGE }, "*");
  });

  test("keeps its session valid while open and closes once the session is revoked", async () => {
    const sessions = new SearchOverlaySessionStore();
    let now = 0;
    sessions.register(SESSION, TAB_ID, now);
    stubValidation(async (message) => ({ ok: sessions.validate(message.session, TAB_ID, now) }));

    await openOverlayPage(`?session=${SESSION}`);

    expect(render).toHaveBeenCalledTimes(1);
    expect(intervals).toHaveLength(1);
    const [{ callback: heartbeat, delay }] = intervals;

    // Five idle minutes with the overlay open: only the heartbeat reaches background.
    while (now < 5 * 60_000) {
      now += delay;
      heartbeat();
      await flush();
    }
    expect(postMessage).not.toHaveBeenCalled();

    sessions.revoke(SESSION, TAB_ID);
    now += delay;
    heartbeat();
    await flush();

    expect(postMessage).toHaveBeenCalledWith({ type: SEARCH_OVERLAY_CLOSE_MESSAGE }, "*");
    expect(clearedIntervals).toEqual([1]);
  });

  test("sets the page language before it asks background to check the session", async () => {
    i18nStore.useI18nStore.setState({ language: "zh_CN" });
    let languageWhenChecked;
    stubValidation(async () => {
      languageWhenChecked = document.documentElement.lang;
      return { ok: true };
    });

    await openOverlayPage(`?session=${SESSION}`);

    expect(languageWhenChecked).toBe("zh-CN");
    expect(render).toHaveBeenCalledTimes(1);
  });

  test("sets the page language even when it closes itself for lack of a session", async () => {
    i18nStore.useI18nStore.setState({ language: "zh_CN" });
    stubValidation(async () => ({ ok: true }));

    await openOverlayPage("");

    expect(document.documentElement.lang).toBe("zh-CN");
    expect(postMessage).toHaveBeenCalledWith({ type: SEARCH_OVERLAY_CLOSE_MESSAGE }, "*");
  });
});
