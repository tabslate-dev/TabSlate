// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createElement } from "react";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";

type Locale = "en" | "zh_CN";

/**
 * With the in-app language set explicitly, t() puts the substitutions into the message text itself. It used to call
 * String.prototype.replace(`$n`, sub) once per substitution, and that went wrong with user text in two ways. replace
 * reads "$$", "$&", "$`" and "$'" in a replacement string as patterns, so a collection named "Prices $$" was shown as
 * "Prices $". And each replacement ran on the text the one before it had produced, so a first substitution that looked
 * like "$2" was replaced by the second one. Names and search queries reach t() this way. These tests render through the
 * real translation hook and the real message files: the stand-in translator the other component tests use answers with
 * keys, and could show neither. Assertions are on strings, because Bun takes minutes to print a DOM element when an
 * assertion on one fails.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let useTranslation: typeof import("@/hooks/use-translation").useTranslation;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  // installAppModules registers a stand-in translator that answers with the key. The real hook, loaded fresh, links to
  // the i18n store copy imported here and turns the message files into the text on screen.
  ({ useI18nStore } = await import("@/store/i18n-store"));
  ({ useTranslation } = await importFresh<typeof import("@/hooks/use-translation")>("hooks/use-translation.ts"));
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  replacer.restore();
  await teardownDom();
});

interface ProbeProps {
  messageKey: string;
  substitutions: string | string[];
}

/** Shows what t() answers for the message and its substitutions, the way the pages show it. */
function Probe({ messageKey, substitutions }: ProbeProps) {
  const { t } = useTranslation();
  return createElement("output", null, t(messageKey, substitutions));
}

/**
 * Renders the probe in the language, in place of whatever the last test showed, and returns the text on screen. The
 * last probe goes first: it subscribes to the i18n store, and a language set while it is mounted updates it outside act.
 */
function shown(locale: Locale, messageKey: string, substitutions: string | string[]): string {
  view?.unmount();
  view = null;
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  const rendered = render(app, createElement(Probe, { messageKey, substitutions }));
  view = rendered;
  return rendered.container.textContent ?? "";
}

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

/** Names that String.prototype.replace reads as patterns when they are the replacement. */
const PATTERN_NAMES: readonly string[] = ["Prices $$", "A$&B", "x$`y", "x$'y"];

/** trashContent_bookmarkDeleteConfirmDesc takes the name of the bookmark as $1, in curly quotes. */
const BOOKMARK_DELETE_DESC: Record<Locale, (name: string) => string> = {
  en: (name) => `“${name}” will be permanently deleted and cannot be recovered.`,
  zh_CN: (name) => `“${name}”将被永久删除且无法恢复。`,
};

/** tabsPanel_tabsAndGroups is "$1 · $2" in both languages. */
const TABS_AND_GROUPS = "tabsPanel_tabsAndGroups";

/** What a person might type in the search box. "$&" and "$$" are patterns to String.prototype.replace. */
const SEARCH_QUERY = "A$&B $$";

/** search_searchWeb is `Search "$1" on the web` in English and `在网页上搜索「$1」` in Chinese, with SEARCH_QUERY as $1. */
const SEARCH_WEB_ROW: Record<Locale, string> = {
  en: 'Search "A$&B $$" on the web',
  zh_CN: "在网页上搜索「A$&B $$」",
};

for (const locale of LOCALES) {
  describe(`t() with the language set to ${locale}`, () => {
    for (const name of PATTERN_NAMES) {
      test(`${locale}: the name ${JSON.stringify(name)} is shown exactly as typed`, () => {
        expect(shown(locale, "trashContent_bookmarkDeleteConfirmDesc", [name])).toBe(BOOKMARK_DELETE_DESC[locale](name));
      });
    }

    test(`${locale}: a first substitution that looks like "$2" is not replaced by the second`, () => {
      expect(shown(locale, TABS_AND_GROUPS, ["$2", "b"])).toBe("$2 · b");
    });

    // The search box, the search panel and the search overlay pass the typed query to t() as a bare string, not in an
    // array, and a query is where a person is most likely to type a "$".
    test(`${locale}: the web search row shows the query exactly as typed when it is passed as a bare string, as the search box, panel and overlay do`, () => {
      expect(shown(locale, "search_searchWeb", SEARCH_QUERY)).toBe(SEARCH_WEB_ROW[locale]);
    });

    // The three below pass with and without the fix. They pin what the fix must not change, and the first shows that
    // the expected text above is the message's own wording.
    test(`${locale}: guard: an ordinary name takes the place of the placeholder`, () => {
      expect(shown(locale, "trashContent_bookmarkDeleteConfirmDesc", ["Reading list"])).toBe(BOOKMARK_DELETE_DESC[locale]("Reading list"));
    });

    test(`${locale}: guard: a placeholder with no substitution stays as it is`, () => {
      expect(shown(locale, TABS_AND_GROUPS, ["a"])).toBe("a · $2");
    });

    test(`${locale}: guard: an empty substitution still removes its placeholder`, () => {
      expect(shown(locale, TABS_AND_GROUPS, ["", "b"])).toBe(" · b");
    });
  });
}
