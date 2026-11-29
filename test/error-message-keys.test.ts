// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { ApiErrorCode } from "@/lib/api";
import type { SyncError, SyncErrorCode } from "@/lib/sync-engine";
import { importFresh } from "./helpers/module-replacer";

type Locale = "en" | "zh_CN";

/**
 * The API client and the sync engine used to hand the interface English sentences, and the interface showed them as
 * they were. They now name each failure they detect themselves with a code (ApiErrorCode, SyncErrorCode), and these
 * two tables turn a code into a message key, so a code cannot be added without a message. The tests use translators
 * built from the real message files, as a Chinese UI would: English left behind shows up as the received text, and a
 * missing message cannot hide behind a translator that answers with the key. What the server says is not translated.
 */
const { ApiError, API_ERROR_MESSAGE_KEYS, apiErrorMessage } = await import("@/lib/api");
const { SYNC_ERROR_MESSAGE_KEYS, syncErrorMessage } = await importFresh<typeof import("@/lib/sync-engine")>(
  "lib/sync-engine.ts",
);

const LOCALES: readonly Locale[] = ["zh_CN", "en"];
const MESSAGES: Record<Locale, Record<string, { message: string }>> = { en, zh_CN: zhCN };

/** What the interface does with a message file: the message for the key, or the key itself when the file has none. */
function translator(locale: Locale): (key: string) => string {
  return (key) => MESSAGES[locale][key]?.message ?? key;
}

interface CodeMessage {
  key: string;
  text: Record<Locale, string>;
}

/** The English is what the API client and the engine said before they said codes, character for character. */
const API_MESSAGES: Record<ApiErrorCode, CodeMessage> = {
  account_data_consent_required: {
    key: "apiError_accountDataConsentRequired",
    text: {
      en: "Firefox hasn't allowed TabSlate to send account data to the sync server yet.",
      zh_CN: "Firefox 尚未允许 TabSlate 向同步服务器发送账户数据。",
    },
  },
  server_url_missing: {
    key: "apiError_serverUrlMissing",
    text: {
      en: "Server URL is not configured. Open Advanced settings and enter your server URL.",
      zh_CN: "尚未配置服务器地址。请打开“高级选项”并输入服务器地址。",
    },
  },
  server_url_insecure: {
    key: "apiError_serverUrlInsecure",
    text: {
      en: "Server URL must use https://, or http:// for localhost/127.0.0.1 only.",
      zh_CN: "服务器地址必须使用 https://，或仅限 localhost/127.0.0.1 使用 http://。",
    },
  },
  network_failed: {
    key: "apiError_networkFailed",
    text: {
      en: "Network request failed. Check your server URL and network connection.",
      zh_CN: "网络请求失败。请检查服务器地址和网络连接。",
    },
  },
  network_failed_firefox: {
    key: "apiError_networkFailedFirefox",
    text: {
      en: "Network request failed. If you are using Firefox, ensure the server allows requests from Firefox extension origins (moz-extension://...).",
      zh_CN: "网络请求失败。如果您使用的是 Firefox，请确认服务器允许来自 Firefox 扩展来源（moz-extension://...）的请求。",
    },
  },
};

const SYNC_MESSAGES: Record<SyncErrorCode, CodeMessage> = {
  sync_recovery_failed: {
    key: "sync_recoveryFailed",
    text: { en: "Sync recovery failed", zh_CN: "同步恢复失败" },
  },
  pull_failed: {
    key: "sync_pullFailed",
    text: { en: "Pull failed", zh_CN: "获取服务器更改失败" },
  },
};

const isApiErrorCode = (value: string): value is ApiErrorCode => value in API_MESSAGES;
const isSyncErrorCode = (value: string): value is SyncErrorCode => value in SYNC_MESSAGES;
const API_CODES = Object.keys(API_MESSAGES).filter(isApiErrorCode);
const SYNC_CODES = Object.keys(SYNC_MESSAGES).filter(isSyncErrorCode);

/** A failure the client detected itself: the English sentence is the message, whatever the code. */
const detected = (code: ApiErrorCode) => new ApiError("the English sentence", 0, undefined, undefined, code);

for (const locale of LOCALES) {
  describe(`apiErrorMessage, ${locale}`, () => {
    for (const code of API_CODES) {
      const { key, text } = API_MESSAGES[code];

      test(`${locale}: ${code} is "${text[locale]}", whatever the error's own message says`, () => {
        expect(apiErrorMessage(detected(code), translator(locale))).toBe(text[locale]);
      });

      test(`${locale}: ${code} is ${key} in the message file`, () => {
        expect(API_ERROR_MESSAGE_KEYS[code]).toBe(key);
        expect(MESSAGES[locale][key]?.message).toBe(text[locale]);
      });
    }

    test(`${locale}: an error the server answered is shown as the server wrote it`, () => {
      expect(apiErrorMessage(new ApiError("invalid email or password", 401), translator(locale))).toBe(
        "invalid email or password",
      );
    });
  });

  describe(`syncErrorMessage, ${locale}`, () => {
    for (const code of SYNC_CODES) {
      const { key, text } = SYNC_MESSAGES[code];

      test(`${locale}: the engine's ${code} is "${text[locale]}"`, () => {
        expect(syncErrorMessage({ kind: "sync", code }, translator(locale))).toBe(text[locale]);
      });

      test(`${locale}: ${code} is ${key} in the message file`, () => {
        expect(SYNC_ERROR_MESSAGE_KEYS[code]).toBe(key);
        expect(MESSAGES[locale][key]?.message).toBe(text[locale]);
      });
    }

    for (const code of API_CODES) {
      test(`${locale}: the API's ${code} is "${API_MESSAGES[code].text[locale]}"`, () => {
        expect(syncErrorMessage({ kind: "api", code }, translator(locale))).toBe(API_MESSAGES[code].text[locale]);
      });
    }

    test(`${locale}: text, from the server or already translated, is shown as it is`, () => {
      const error: SyncError = { kind: "text", text: "Some local data needs attention" };
      expect(syncErrorMessage(error, translator(locale))).toBe("Some local data needs attention");
    });
  });
}

describe("message keys", () => {
  const KEYS = [...Object.values(API_ERROR_MESSAGE_KEYS), ...Object.values(SYNC_ERROR_MESSAGE_KEYS)];

  for (const locale of LOCALES) {
    test(`every key in the two tables has a message in ${locale}`, () => {
      expect(KEYS.filter((key) => !MESSAGES[locale][key]?.message)).toEqual([]);
    });
  }

  test("the two tables hold a key for every code, and no other", () => {
    expect(Object.keys(API_ERROR_MESSAGE_KEYS).sort()).toEqual([...API_CODES].sort());
    expect(Object.keys(SYNC_ERROR_MESSAGE_KEYS).sort()).toEqual([...SYNC_CODES].sort());
  });
});
