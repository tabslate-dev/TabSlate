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

/** Strings the group pages (group detail, the open tabs page's group cards, the join dialog, the ungrouped form) added. */
const NEW_PLAIN_KEYS = [
  "groupDetail_notFound",
  "groupDetail_backToTabs",
  "groupDetail_openGroup",
  "groupDetail_emptyTitle",
  "groupDetail_emptyDesc",
  "groupDetail_deleteFromList",
  "tabsPanel_compact",
  "tabsPanel_toggleCompact",
  "tabsPanel_joinOpenInBrowser",
  "tabsPanel_joinSavedGroup",
  "groupCardBase_dragToSave",
];

/** Counts: each has a `_one` and an `_other` message that take the number as $1. */
const NEW_PLURAL_KEYS = [
  "groupDetail_removeSelected",
  "tabsPanel_ungroupSelected",
  "tabsPanel_closeSelected",
];

/** Messages that already existed and say the same thing, so the group pages use them. */
const REUSED_PLAIN_KEYS = [
  "tabsPanel_unnamedGroup",
  "tabsPanel_saveAsCollection",
  "groupsPanel_renameGroup",
  "groupsPanel_deleteGroup",
  "groupsPanel_saved",
  "groupsPanel_saveToCollection",
  "groupsPanel_newCollection",
  "groupsPanel_groupName",
  "groupsPanel_create",
  "bookmarkCard_openNewTab",
];

/** Reused messages that take one substitution. */
const REUSED_ONE_ARGUMENT_KEYS = ["tabsPanel_saved", "trashContent_tabCount_one", "trashContent_tabCount_other"];

const pluralForms = (bases: readonly string[]) => bases.flatMap((base) => [`${base}_one`, `${base}_other`]);

for (const locale of ["en", "zh_CN"]) {
  test(`${locale} has every new and reused plain string`, () => {
    const messages = readMessages(locale);
    for (const key of [...NEW_PLAIN_KEYS, ...REUSED_PLAIN_KEYS]) {
      expect(messages.get(key)?.message ?? "", key).not.toBe("");
    }
  });

  test(`${locale} takes the number of every new count as $1 and declares it`, () => {
    const messages = readMessages(locale);
    for (const key of pluralForms(NEW_PLURAL_KEYS)) {
      const entry = messages.get(key);
      expect(entry?.message ?? "", key).toContain("$1");
      expect(entry?.hasPlaceholders ?? false, key).toBe(true);
    }
  });

  test(`${locale} takes the number in every reused message that has one as $1`, () => {
    const messages = readMessages(locale);
    for (const key of REUSED_ONE_ARGUMENT_KEYS) {
      expect(messages.get(key)?.message ?? "", key).toContain("$1");
    }
  });
}

test("zh_CN has the new strings in Chinese, not copied from English", () => {
  const english = readMessages("en");
  const chinese = readMessages("zh_CN");
  for (const key of [...NEW_PLAIN_KEYS, ...pluralForms(NEW_PLURAL_KEYS)]) {
    const message = chinese.get(key)?.message ?? "";
    expect(message, key).toMatch(/\p{Script=Han}/u);
    expect(message, key).not.toBe(english.get(key)?.message);
  }
});

test("English counts differ between one and many", () => {
  const english = readMessages("en");
  for (const base of NEW_PLURAL_KEYS) {
    expect(english.get(`${base}_one`)?.message, base).not.toBe(english.get(`${base}_other`)?.message);
  }
});

test("both locales carry the same keys", () => {
  const english = readMessages("en");
  const chinese = readMessages("zh_CN");
  expect([...english.keys()].filter((key) => !chinese.has(key))).toEqual([]);
  expect([...chinese.keys()].filter((key) => !english.has(key))).toEqual([]);
});
