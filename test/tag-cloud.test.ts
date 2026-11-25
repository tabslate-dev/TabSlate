// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { buildTagTree } from "@/lib/tag-tree";
import {
  TAG_CLOUD_ROOT_LIMIT,
  orderTagsByUsage,
  rootTagId,
  tagTextClass,
  visibleRootTags,
} from "@/lib/tag-cloud";
import { makeTag, makeTagChain } from "./helpers/library-fixtures";

describe("orderTagsByUsage", () => {
  const tree = buildTagTree(
    [makeTag("go", "Go"), makeTag("design", "Design"), makeTag("frontend", "Frontend")],
    "en",
  );

  test("puts the most used tag first", () => {
    const counts = new Map([["go", 1], ["design", 0], ["frontend", 3]]);
    expect(orderTagsByUsage(tree, tree.roots, counts)).toEqual(["frontend", "go", "design"]);
  });

  test("breaks ties by name, then by id", () => {
    const counts = new Map([["go", 2], ["design", 2], ["frontend", 2]]);
    expect(orderTagsByUsage(tree, ["go", "frontend", "design"], counts)).toEqual(["design", "frontend", "go"]);

    const twins = buildTagTree([makeTag("b", "Same"), makeTag("a", "Same")], "en");
    expect(orderTagsByUsage(twins, ["b", "a"], new Map())).toEqual(["a", "b"]);
  });

  test("treats a missing count as zero and leaves its input alone", () => {
    const ids = ["go", "frontend"];
    expect(orderTagsByUsage(tree, ids, new Map([["frontend", 1]]))).toEqual(["frontend", "go"]);
    expect(ids).toEqual(["go", "frontend"]);
  });
});

describe("rootTagId", () => {
  const tree = buildTagTree([...makeTagChain(["a", "b", "c"]), makeTag("solo", "Solo")], "en");

  test("walks up to the top-level tag", () => {
    expect(rootTagId(tree, "c")).toBe("a");
    expect(rootTagId(tree, "b")).toBe("a");
  });

  test("returns the tag itself when it is top-level or unknown", () => {
    expect(rootTagId(tree, "solo")).toBe("solo");
    expect(rootTagId(tree, "missing")).toBe("missing");
  });
});

describe("visibleRootTags", () => {
  const ids = Array.from({ length: 15 }, (_, index) => `t${index + 1}`);

  test("the cap is twelve", () => {
    expect(TAG_CLOUD_ROOT_LIMIT).toBe(12);
  });

  test("shows everything when the tags fit the cap", () => {
    expect(visibleRootTags(ids.slice(0, 12), { showAll: false, mustShowIds: [] })).toEqual({
      visibleIds: ids.slice(0, 12),
      hiddenCount: 0,
    });
  });

  test("cuts the list at the cap and counts the rest", () => {
    expect(visibleRootTags(ids, { showAll: false, mustShowIds: [] })).toEqual({
      visibleIds: ids.slice(0, 12),
      hiddenCount: 3,
    });
  });

  test("shows everything on request", () => {
    expect(visibleRootTags(ids, { showAll: true, mustShowIds: [] })).toEqual({ visibleIds: ids, hiddenCount: 0 });
  });

  test("shows everything when a tag that must stay visible would be cut off", () => {
    expect(visibleRootTags(ids, { showAll: false, mustShowIds: ["t14"] })).toEqual({
      visibleIds: ids,
      hiddenCount: 0,
    });
  });

  test("keeps the cut when the tags that must stay visible are already in view", () => {
    expect(visibleRootTags(ids, { showAll: false, mustShowIds: ["t2", "unknown"] })).toEqual({
      visibleIds: ids.slice(0, 12),
      hiddenCount: 3,
    });
  });
});

describe("tagTextClass", () => {
  test("picks the text colour out of a tag's classes", () => {
    expect(tagTextClass("bg-blue-500/10 text-blue-500")).toBe("text-blue-500");
  });

  test("falls back to the muted text colour", () => {
    expect(tagTextClass("blue")).toBe("text-muted-foreground");
  });
});
