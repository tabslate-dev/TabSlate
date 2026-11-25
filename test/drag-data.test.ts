// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { isDragData } from "@/lib/drag-data";

describe("isDragData", () => {
  test("accepts the three drags of the dashboard", () => {
    expect(isDragData({ type: "tab", tabId: 1, fromGroupId: -1, title: "", url: "", favIconUrl: "" })).toBe(true);
    expect(isDragData({ type: "tab-group", groupId: 1, groupName: "", groupColor: "blue", tabs: [] })).toBe(true);
    expect(isDragData({ type: "bookmark", bookmarkId: "a", title: "", url: "", favicon: "", imageUrl: "", variant: "grid" })).toBe(true);
  });

  test("rejects anything else", () => {
    expect(isDragData(undefined)).toBe(false);
    expect(isDragData(null)).toBe(false);
    expect(isDragData("bookmark")).toBe(false);
    expect(isDragData({ type: "collection" })).toBe(false);
    expect(isDragData({})).toBe(false);
  });
});
