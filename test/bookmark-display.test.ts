// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { formatListDate, listTimestamp, quickAccessName } from "@/lib/bookmark-display";
import { makeBookmark } from "./helpers/library-fixtures";

describe("quickAccessName", () => {
  test("keeps the part before the first separator", () => {
    expect(quickAccessName("Linear – Plan and build products")).toBe("Linear");
    expect(quickAccessName("Raindrop.io — All-in-one bookmark manager")).toBe("Raindrop.io");
    expect(quickAccessName("TanStack Virtual: Headless UI")).toBe("TanStack Virtual");
    expect(quickAccessName("Docs | Bun")).toBe("Docs");
    expect(quickAccessName("Pull requests · GitHub")).toBe("Pull requests");
  });

  test("uses the earliest separator when a title has several", () => {
    expect(quickAccessName("A: B – C")).toBe("A");
    expect(quickAccessName("A – B: C")).toBe("A");
  });

  test("returns the whole title when there is no separator or nothing before it", () => {
    expect(quickAccessName("MDN Web Docs")).toBe("MDN Web Docs");
    expect(quickAccessName(" – Untitled")).toBe("– Untitled");
    expect(quickAccessName("12:30 Lunch")).toBe("12:30 Lunch");
  });
});

describe("formatListDate", () => {
  const now = new Date(2026, 10, 25, 15, 0).getTime();
  const at = (year: number, month: number, day: number, hour = 9) => new Date(year, month, day, hour).getTime();

  test("names the last seven days relative to today", () => {
    expect(formatListDate(at(2026, 10, 25, 1), now, "en-US")).toBe("today");
    expect(formatListDate(at(2026, 10, 24, 23), now, "en-US")).toBe("yesterday");
    expect(formatListDate(at(2026, 10, 22), now, "en-US")).toBe("3 days ago");
    expect(formatListDate(at(2026, 10, 19), now, "en-US")).toBe("6 days ago");
  });

  test("shows the month and day for anything older in the same year", () => {
    expect(formatListDate(at(2026, 10, 18), now, "en-US")).toBe("Nov 18");
    expect(formatListDate(at(2026, 0, 2), now, "en-US")).toBe("Jan 2");
  });

  test("adds the year when the date is not in the current year", () => {
    expect(formatListDate(at(2025, 10, 18), now, "en-US")).toBe("Nov 18, 2025");
    const chinese = formatListDate(at(2025, 10, 18), now, "zh-CN");
    expect(chinese).toContain("2025");
    expect(chinese).toContain("11月18日");
  });

  test("shows the month and day for a time in the future", () => {
    expect(formatListDate(at(2026, 10, 27), now, "en-US")).toBe("Nov 27");
  });

  test("follows the locale", () => {
    expect(formatListDate(at(2026, 10, 25, 1), now, "zh-CN")).toBe("今天");
    expect(formatListDate(at(2026, 10, 22), now, "zh-CN")).toBe("3天前");
    expect(formatListDate(at(2026, 10, 10), now, "zh-CN")).toBe("11月10日");
  });
});

describe("listTimestamp", () => {
  const bookmark = makeBookmark("b", { createdAt: "2026-01-02T00:00:00.000Z", updatedAt: 1_800_000_000_000 });

  test("is the edit time when sorting by update time", () => {
    expect(listTimestamp(bookmark, "updated-newest")).toBe(1_800_000_000_000);
    expect(listTimestamp(bookmark, "updated-oldest")).toBe(1_800_000_000_000);
  });

  test("is the creation time for every other order", () => {
    const created = new Date("2026-01-02T00:00:00.000Z").getTime();
    expect(listTimestamp(bookmark, "date-newest")).toBe(created);
    expect(listTimestamp(bookmark, "alpha-az")).toBe(created);
    expect(listTimestamp(bookmark, "site-az")).toBe(created);
  });

  test("falls back to the creation time for a bookmark that was never edited", () => {
    const untouched = makeBookmark("u", { createdAt: "2026-01-02T00:00:00.000Z" });
    expect(listTimestamp(untouched, "updated-newest")).toBe(new Date("2026-01-02T00:00:00.000Z").getTime());
  });
});
