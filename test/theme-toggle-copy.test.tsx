// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { resolveTheme, ThemeContext, type Theme } from "@/lib/theme";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, openDropdown, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";

type Locale = "en" | "zh_CN";

/**
 * The theme switcher, in the dashboard's top bar and in the popup, wrote English into the markup: the screen reader
 * name of its button, its tooltip and the names of the three themes in its menu. A Chinese UI showed all of it in
 * English. These tests render it through the real translation hook and the real message files, as a Chinese UI would:
 * English left behind shows up as the received text, and a missing message cannot hide behind a translator that
 * answers with the key. Assertions are on strings, because Bun takes minutes to print a DOM element when an assertion
 * on one fails.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let ThemeToggle: typeof import("@/components/theme-toggle").ThemeToggle;
let view: RenderResult | null = null;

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
  ({ ThemeToggle } = await importFresh<typeof import("@/components/theme-toggle")>("components/theme-toggle.tsx"));
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
});

/** Shows the switcher in the language, on a page using the theme, in place of whatever the last test showed, and returns its container. */
function mount(locale: Locale, theme: Theme): HTMLElement {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  const context = { theme, resolvedTheme: resolveTheme(theme, false), setTheme: () => {} };
  view = render(app, createElement(ThemeContext.Provider, { value: context }, createElement(ThemeToggle)));
  return view.container;
}

/** The name a screen reader announces for a button: its aria-label, else the text it holds. The icon has none. */
function accessibleName(button: Element): string {
  return button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "";
}

/** The names of the menu's items, in order, once the menu is open. It is portaled out of the container. */
async function menuItemNames(locale: Locale): Promise<string[]> {
  const container = mount(locale, "system");
  // The menu positions itself in a microtask, which has to settle inside act.
  await act(async () => {
    openDropdown(getBySelector('[aria-haspopup="menu"]', container));
  });
  return Array.from(document.querySelectorAll('[role="menuitem"]'), (item) => item.textContent?.trim() ?? "");
}

/** What the tooltip says once the button has the focus. It is portaled out of the container. */
async function tooltipText(locale: Locale, theme: Theme): Promise<string> {
  const container = mount(locale, theme);
  await act(async () => {
    getBySelector("button", container).focus();
  });
  return getBySelector('[role="tooltip"]').textContent?.trim() ?? "";
}

interface Copy {
  selectTheme: string;
  /** What each theme is called, in the menu and, after the label, in the tooltip. */
  names: Record<Theme, string>;
  tooltips: Record<Theme, string>;
}

const COPY: Record<Locale, Copy> = {
  zh_CN: {
    selectTheme: "选择主题",
    names: { light: "浅色", dark: "深色", system: "跟随系统" },
    tooltips: { light: "主题：浅色", dark: "主题：深色", system: "主题：跟随系统" },
  },
  en: {
    selectTheme: "Select theme",
    names: { light: "Light", dark: "Dark", system: "System" },
    tooltips: { light: "Theme: Light", dark: "Theme: Dark", system: "Theme: System" },
  },
};

const LOCALES: readonly Locale[] = ["zh_CN", "en"];
const THEMES: readonly Theme[] = ["light", "dark", "system"];

for (const locale of LOCALES) {
  const copy = COPY[locale];

  describe(`ThemeToggle, ${locale}`, () => {
    test(`${locale}: the button's screen reader name is "${copy.selectTheme}"`, () => {
      expect(accessibleName(getBySelector("button", mount(locale, "system")))).toBe(copy.selectTheme);
    });

    test(`${locale}: the menu lists the light, dark and system themes by name`, async () => {
      expect(await menuItemNames(locale)).toEqual([copy.names.light, copy.names.dark, copy.names.system]);
    });

    for (const theme of THEMES) {
      test(`${locale}: with the ${theme} theme the tooltip reads "${copy.tooltips[theme]}", the menu's name for it after the label`, async () => {
        expect(await tooltipText(locale, theme)).toBe(copy.tooltips[theme]);
      });
    }
  });
}

/** The messages this change added. */
const NEW_MESSAGES: Record<string, Record<Locale, string>> = {
  themeToggle_selectTheme: { en: COPY.en.selectTheme, zh_CN: COPY.zh_CN.selectTheme },
  themeToggle_tooltip: { en: "Theme: $1", zh_CN: "主题：$1" },
  themeToggle_light: { en: COPY.en.names.light, zh_CN: COPY.zh_CN.names.light },
  themeToggle_dark: { en: COPY.en.names.dark, zh_CN: COPY.zh_CN.names.dark },
  themeToggle_system: { en: COPY.en.names.system, zh_CN: COPY.zh_CN.names.system },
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
