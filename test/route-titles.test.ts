// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { isBookmarkListRoute, routeTitleKey } from "@/lib/route-titles";

describe("routeTitleKey", () => {
  test("names every route but the library", () => {
    expect(routeTitleKey("/favorites")).toBe("sidebar_navFavorites");
    expect(routeTitleKey("/archive")).toBe("sidebar_navArchive");
    expect(routeTitleKey("/trash")).toBe("sidebar_navTrash");
    expect(routeTitleKey("/tabs")).toBe("sidebar_navOpenTabs");
    expect(routeTitleKey("/groups/abc")).toBe("topBar_titleGroup");
  });

  test("leaves the library's title to the selected collection", () => {
    expect(routeTitleKey("/")).toBeNull();
  });
});

describe("isBookmarkListRoute", () => {
  test("is true for the library and Favorites only", () => {
    expect(isBookmarkListRoute("/")).toBe(true);
    expect(isBookmarkListRoute("/favorites")).toBe(true);
    expect(isBookmarkListRoute("/archive")).toBe(false);
    expect(isBookmarkListRoute("/trash")).toBe(false);
    expect(isBookmarkListRoute("/tabs")).toBe(false);
    expect(isBookmarkListRoute("/groups/abc")).toBe(false);
  });
});
