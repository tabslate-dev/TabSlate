import { create } from "zustand";
import { persist } from "zustand/middleware";
import { browser } from "wxt/browser";

export type SupportedLanguage = "auto" | "en" | "zh_CN";

interface I18nState {
  language: SupportedLanguage;
  messages: Record<string, { message: string }> | null;
  isHydrated: boolean;
  setLanguage: (lang: SupportedLanguage) => Promise<void>;
  _hasHydrated: () => void;
}

export function resolveAcceptLanguage(lang: SupportedLanguage): string {
  if (lang === "zh_CN") return "zh-CN";
  if (lang === "en") return "en";
  return navigator.language;
}

/**
 * The locale of the messages the UI is showing. Use it for whatever has to match the language on screen
 * besides the messages themselves: the format of every date and time shown, and which localized copy of a
 * web page a link opens. Unlike `resolveAcceptLanguage`, which is for the HTTP header, "auto" is not
 * `navigator.language`: the browser may be in a language the extension has no messages in, and then the text
 * is English. The browser has already picked a message file, so ask it for that file's own locale tag instead
 * of matching locales again. Anything but a known tag (an empty answer, or the key itself) is English, the
 * default locale.
 */
export function resolveDisplayLocale(lang: SupportedLanguage): "en" | "zh-CN" {
  if (lang === "zh_CN") {
    return "zh-CN";
  }
  if (lang === "en") {
    return "en";
  }
  return browser.i18n.getMessage("i18n_dateLocale") === "zh-CN" ? "zh-CN" : "en";
}

export const useI18nStore = create<I18nState>()(
  persist(
    (set, get) => ({
      language: "auto",
      messages: null,
      isHydrated: false,
      setLanguage: async (lang) => {
        if (lang === "auto") {
          set({ language: lang, messages: null });
          return;
        }
        
        try {
          const url = browser.runtime.getURL(`_locales/${lang}/messages.json` as any);
          const response = await fetch(url);
          const data = await response.json();
          set({ language: lang, messages: data });
        } catch (err) {
          console.error(`Failed to load locales for ${lang}:`, err);
          // Fallback to auto if loading fails
          set({ language: "auto", messages: null });
        }
      },
      _hasHydrated: () => {
        set({ isHydrated: true });
      }
    }),
    {
      name: "tabslate-i18n",
      onRehydrateStorage: () => (state) => {
        if (state) {
          // Re-fetch the language file on load to ensure it's up to date
          // if a specific language is set.
          if (state.language !== "auto") {
            state.setLanguage(state.language).then(() => {
              state._hasHydrated();
            });
          } else {
            state._hasHydrated();
          }
        }
      },
    }
  )
);

/**
 * Sets the page's lang to the display locale and keeps it current when the in-app language changes. Pages ship
 * with lang="en", so without this the browser and screen readers would treat Chinese text as English. Returns the
 * unsubscribe function.
 */
export function syncDocumentLanguage(): () => void {
  document.documentElement.lang = resolveDisplayLocale(useI18nStore.getState().language);
  return useI18nStore.subscribe((state, previous) => {
    if (state.language === previous.language) {
      return;
    }
    document.documentElement.lang = resolveDisplayLocale(state.language);
  });
}
