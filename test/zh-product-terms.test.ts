// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";

/**
 * The Chinese UI names the four things TabSlate organizes in Chinese, as the user chose: Workspace is 工作区, Collection
 * is 收藏集, Bookmark is 书签 and Saved Group is 已保存分组. The workspace manager and a few strings of the sidebar and the
 * tabs panel left the English words in the middle of Chinese sentences, and six collection messages said 集合 where the
 * rest said 收藏集. Product and proper names such as TabSlate, Chrome, Toby, Firefox and GitHub are not in this list and
 * stay as they are. These tests read the real message files, and a failure lists every message at fault.
 */
const EN: Record<string, { message: string }> = en;
const ZH_CN: Record<string, { message: string }> = zhCN;

/** The English names of the four things, as whole words, in any case, singular or plural. */
const ENGLISH_PRODUCT_TERMS = /\b(?:Workspaces?|Collections?|Bookmarks?|Saved Groups?)\b/i;

/** 集合 anywhere but inside 收藏集. */
const COLLECTION_AS_JIHE = /(?<!收藏)集合/;

/** "key: message" for each Chinese message the pattern finds, so that a failure lists all of them. */
function zhMessagesMatching(pattern: RegExp): string[] {
  return Object.entries(ZH_CN)
    .filter(([, entry]) => pattern.test(entry.message))
    .map(([key, entry]) => `${key}: ${entry.message}`);
}

/** What a locale file holds for the key, or undefined when it has no such message. */
function messageOf(messages: Record<string, { message: string }>, key: string): string | undefined {
  return messages[key]?.message;
}

describe("Chinese product terms", () => {
  test("no zh_CN message leaves Workspace, Collection, Bookmark or Saved Group in English", () => {
    expect(zhMessagesMatching(ENGLISH_PRODUCT_TERMS)).toEqual([]);
  });

  test("no zh_CN message says 集合 where the rest of the UI says 收藏集", () => {
    expect(zhMessagesMatching(COLLECTION_AS_JIHE)).toEqual([]);
  });

  test("the New Saved Group dialog's color label names what it colors, not the app theme", () => {
    expect({
      en: messageOf(EN, "groupDialog_themeColor"),
      zh_CN: messageOf(ZH_CN, "groupDialog_themeColor"),
    }).toEqual({ en: "Group Color", zh_CN: "分组颜色" });
  });
});
