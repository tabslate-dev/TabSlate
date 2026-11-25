// @ts-expect-error Bun provides this test module at runtime.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface LocaleEntry {
  message: string;
  hasPlaceholders: boolean;
}

function readMessages(locale: string): Map<string, LocaleEntry> {
  const parsed: unknown = JSON.parse(
    readFileSync(join(process.cwd(), "public", "_locales", locale, "messages.json"), "utf8"),
  );
  const result = new Map<string, LocaleEntry>();
  if (typeof parsed !== "object" || parsed === null) {
    return result;
  }
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "object" || value === null) {
      continue;
    }
    const message: unknown = Reflect.get(value, "message");
    if (typeof message === "string") {
      result.set(key, { message, hasPlaceholders: typeof Reflect.get(value, "placeholders") === "object" });
    }
  }
  return result;
}

const PLAIN_KEYS = [
  "toolbar_filterAll",
  "toolbar_filterFavorites",
  "toolbar_filterWithTags",
  "toolbar_filterWithoutTags",
  "toolbar_viewCards",
  "toolbar_viewList",
  "toolbar_viewGallery",
  "displayOptions_label",
  "displayOptions_previewRows",
  "displayOptions_allRows",
  "displayOptions_show",
  "displayOptions_cardMeta",
  "displayOptions_quickAccess",
  "shelf_showLess",
  "quickAccess_label",
  "quickAccess_removeFavorite",
  "sponsoredCard_label",
  "bookmarkCard_favorite",
  "bookmarkCard_unfavorite",
  "bookmarkCard_copyLink",
  "bookmarkCard_isFavorite",
  "topBar_toggleTabsRail",
  "topBar_github",
  "topBar_titleGroup",
  "tabsRail_title",
  "tabsRail_empty",
  "tabsRail_ads",
  "tabsRail_activeTab",
];

const ONE_ARGUMENT_KEYS = [
  "displayOptions_rows",
  "shelf_more",
  "shelf_showRest",
  "shelf_collapse",
  "shelf_expand",
  "tabsRail_window",
  "tabsRail_thisWindow",
];

/** Copy of the old header, of the two page title blocks and of the type-filter chip. No component reads it any more. */
const REMOVED_KEYS = [
  "header_filterAll",
  "header_filterFavorites",
  "header_filterWithTags",
  "header_filterWithoutTags",
  "header_titleBookmarks",
  "header_filterBy",
  "header_clearFilter",
  "header_viewSmallCards",
  "header_viewLargeCards",
  "bookmarksContent_filtered",
  "bookmarksContent_favoritesOnly",
  "bookmarksContent_withTags",
  "bookmarksContent_withoutTags",
  "activeFilterChips_removeTypeFilter",
  "favoritesContent_title",
  "favoritesContent_count_one",
  "favoritesContent_count_other",
  "favoritesContent_markedAsFavorite",
  "favoritesContent_filtered",
];

for (const locale of ["en", "zh_CN"]) {
  test(`${locale} no longer carries the copy of the removed header, title blocks and type chip`, () => {
    const messages = readMessages(locale);
    for (const key of REMOVED_KEYS) {
      expect(messages.has(key), key).toBe(false);
    }
  });

  test(`${locale} has every plain string`, () => {
    const messages = readMessages(locale);
    for (const key of PLAIN_KEYS) {
      expect(messages.get(key)?.message ?? "", key).not.toBe("");
    }
  });

  test(`${locale} declares the substitution of every string that takes one`, () => {
    const messages = readMessages(locale);
    for (const key of ONE_ARGUMENT_KEYS) {
      const entry = messages.get(key);
      expect(entry?.message ?? "", key).toContain("$1");
      expect(entry?.hasPlaceholders ?? false, key).toBe(true);
    }
  });
}
