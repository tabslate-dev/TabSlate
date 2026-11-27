// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import {
  SIDEBAR_GROUPS_DROP_ID,
  chromeGroupDropId,
  contentCollectionDropId,
  isCollectionDropId,
  isContentCollectionDropId,
  isSavedGroupDropId,
  isSidebarNavDropId,
  parseChromeGroupDropId,
  parseCollectionDropId,
  parseSavedGroupDropId,
  parseSidebarNavDropId,
  savedGroupDropId,
  sidebarNavDropId,
} from "@/lib/drop-ids";

describe("collection drop ids", () => {
  test("a suffixed content id still names its collection", () => {
    const collectionId = "6f1c0a2e-9d3b-4c77-8a51-2f0e6b4d9c13";
    expect(parseCollectionDropId(contentCollectionDropId(collectionId))).toBe(collectionId);
    expect(parseCollectionDropId(contentCollectionDropId(collectionId, "row-0"))).toBe(collectionId);
    expect(parseCollectionDropId(contentCollectionDropId(collectionId, "dropzone"))).toBe(collectionId);
    expect(parseCollectionDropId(contentCollectionDropId(collectionId, "empty-state"))).toBe(collectionId);
  });

  test("every row of one collection is a distinct droppable", () => {
    const ids = new Set([
      contentCollectionDropId("col-1"),
      contentCollectionDropId("col-1", "row-0"),
      contentCollectionDropId("col-1", "row-1"),
      contentCollectionDropId("col-1", "dropzone"),
    ]);
    expect(ids.size).toBe(4);
  });

  test("sidebar ids keep parsing", () => {
    expect(parseCollectionDropId("sidebar-collection-col-1")).toBe("col-1");
    expect(parseCollectionDropId("sidebar-collection-all")).toBe("all");
  });

  test("the all sentinel survives the round trip", () => {
    expect(parseCollectionDropId(contentCollectionDropId("all", "row-2"))).toBe("all");
  });

  test("saved-group ids stay distinct from collection ids", () => {
    const dropId = savedGroupDropId("group-7");
    expect(isSavedGroupDropId(dropId)).toBe(true);
    expect(isCollectionDropId(dropId)).toBe(false);
    expect(parseSavedGroupDropId(dropId)).toBe("group-7");
  });

  test("a chrome group-drop id is not mistaken for a saved group", () => {
    expect(isSavedGroupDropId("group-drop-42")).toBe(false);
    expect(isCollectionDropId("group-drop-42")).toBe(false);
  });
});

describe("sidebar navigation drop ids", () => {
  test("each navigation target has its own id and parses back", () => {
    expect(sidebarNavDropId("favorites")).toBe("sidebar-nav-favorites");
    expect(parseSidebarNavDropId(sidebarNavDropId("favorites"))).toBe("favorites");
    expect(parseSidebarNavDropId(sidebarNavDropId("archive"))).toBe("archive");
    expect(parseSidebarNavDropId(sidebarNavDropId("trash"))).toBe("trash");
  });

  test("only the three targets are navigation drop ids", () => {
    expect(isSidebarNavDropId("sidebar-nav-trash")).toBe(true);
    expect(isSidebarNavDropId("sidebar-nav-tabs")).toBe(false);
    expect(parseSidebarNavDropId("sidebar-nav-tabs")).toBeNull();
    expect(isSidebarNavDropId("sidebar-collection-col-1")).toBe(false);
    expect(isCollectionDropId("sidebar-nav-trash")).toBe(false);
  });
});

describe("other drop ids", () => {
  test("a content id is told apart from a sidebar collection id", () => {
    expect(isContentCollectionDropId(contentCollectionDropId("col-1", "row-0"))).toBe(true);
    expect(isContentCollectionDropId("sidebar-collection-col-1")).toBe(false);
  });

  test("the saved-groups area has a fixed id that is not a saved group", () => {
    expect(SIDEBAR_GROUPS_DROP_ID).toBe("sidebar-groups");
    expect(isSavedGroupDropId(SIDEBAR_GROUPS_DROP_ID)).toBe(false);
  });

  test("a browser tab group id parses to its number", () => {
    expect(parseChromeGroupDropId("group-drop-42")).toBe(42);
    expect(parseChromeGroupDropId("group-drop-x")).toBeNull();
    expect(parseChromeGroupDropId("saved-group-42")).toBeNull();
  });

  test("a browser tab group's drop id is built from its number and parses back", () => {
    expect(chromeGroupDropId(42)).toBe("group-drop-42");
    expect(parseChromeGroupDropId(chromeGroupDropId(42))).toBe(42);
  });
});
