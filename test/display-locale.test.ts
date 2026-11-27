// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

const DATE_LOCALE_KEY = "i18n_dateLocale";

const replacer = createModuleReplacer();
let resolveDisplayLocale: typeof import("@/store/i18n-store").resolveDisplayLocale;
/** What the browser's own i18n API answers for every message. */
let nativeMessage = "";
const requestedKeys: string[] = [];

beforeAll(async () => {
  // Tests have no extension runtime, so the browser object is a stand-in with only the i18n API.
  await replacer.replace("wxt/browser", {
    browser: {
      i18n: {
        getMessage: (key: string) => {
          requestedKeys.push(key);
          return nativeMessage;
        },
      },
    },
  });
  ({ resolveDisplayLocale } = await importFresh<typeof import("@/store/i18n-store")>("store/i18n-store.ts"));
});
afterAll(() => {
  replacer.restore();
});
beforeEach(() => {
  nativeMessage = "";
  requestedKeys.length = 0;
});

describe("resolveDisplayLocale", () => {
  test("maps an explicit setting directly, whatever the browser's messages are", () => {
    nativeMessage = "zh-CN";
    expect(resolveDisplayLocale("en")).toBe("en");
    nativeMessage = "en";
    expect(resolveDisplayLocale("zh_CN")).toBe("zh-CN");
  });

  test("never asks the browser for an explicit setting", () => {
    resolveDisplayLocale("en");
    resolveDisplayLocale("zh_CN");
    expect(requestedKeys).toEqual([]);
  });

  test("auto takes the locale tag of the messages the browser picked", () => {
    nativeMessage = "zh-CN";
    expect(resolveDisplayLocale("auto")).toBe("zh-CN");
    nativeMessage = "en";
    expect(resolveDisplayLocale("auto")).toBe("en");
    expect(requestedKeys).toEqual([DATE_LOCALE_KEY, DATE_LOCALE_KEY]);
  });

  test("auto falls back to en for an empty answer, the key itself or any other tag", () => {
    for (const answer of ["", DATE_LOCALE_KEY, "fr-FR", "zh_CN", "ru"]) {
      nativeMessage = answer;
      expect(resolveDisplayLocale("auto"), `answer ${JSON.stringify(answer)}`).toBe("en");
    }
  });
});

describe("the date locale message", () => {
  test("each locale file carries the tag of its own language", () => {
    expect(en.i18n_dateLocale.message).toBe("en");
    expect(zhCN.i18n_dateLocale.message).toBe("zh-CN");
  });

  test("each locale file explains the message to translators", () => {
    expect(en.i18n_dateLocale.description).not.toBe("");
    expect(zhCN.i18n_dateLocale.description).not.toBe("");
  });
});
