// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { buildTobyImportPlan, parseTobyJSON, type TobyImport, validateTobyFile } from "@/lib/import-toby";
import type { ImportTagOptions } from "@/lib/import-types";
import type { Tag } from "@/lib/types";

const SAMPLE_TOBY: TobyImport = {
  version: 3,
  lists: [
    {
      title: "Work List",
      cards: [
        { title: "Task 1", url: "https://example.com/task1" },
        { title: "Task 2", url: "https://example.com/task2" },
      ],
      labels: ["dev/ops", "reading"],
    },
  ],
};

const emptyTags: Tag[] = [];

function exportFile(data: object): File {
  return new File([JSON.stringify(data)], "toby.json");
}

describe("Toby JSON exports", () => {
  test("v3 still reads top-level lists, labels and custom card fields", async () => {
    const data = {
      version: 3,
      lists: [{
        title: " Reading ",
        labels: [" Work ", ""],
        cards: [{ title: "Page", customTitle: " Custom ", customDescription: " Notes ", url: "https://example.com/" }],
      }],
    };
    expect(await validateTobyFile(exportFile(data))).toEqual({ valid: true, preview: { collections: 1, bookmarks: 1 } });
    const parsed = parseTobyJSON(data);
    expect(parsed?.version).toBe(3);
    expect(parsed?.lists[0].labels).toEqual(["Work"]);
    const plan = buildTobyImportPlan(parsed, "ws", new Set(), [], false);
    expect(plan.collections[0].name).toBe("Reading");
    expect(plan.bookmarks[0]).toMatchObject({ title: "Custom", description: "Notes" });
  });

  test("the v4 export in #15 previews and imports its collection and link", async () => {
    const data = {
      version: 4,
      groups: [{
        name: "My Collections",
        type: "personal",
        lists: [{
          title: "Example collection",
          labelIds: [],
          cards: [{ title: "Example", url: "https://example.com/" }],
        }],
      }],
      labels: {},
    };
    expect(await validateTobyFile(exportFile(data))).toEqual({ valid: true, preview: { collections: 1, bookmarks: 1 } });
    const parsed = parseTobyJSON(data);
    expect(parsed?.version).toBe(4);
    const plan = buildTobyImportPlan(parsed, "ws", new Set(), [], false);
    expect(plan.collections.map(c => c.name)).toEqual(["Example collection"]);
    expect(plan.bookmarks).toHaveLength(1);
    expect(plan.bookmarks[0]).toMatchObject({
      title: "Example", url: "https://example.com/", collectionId: plan.collections[0].id, tags: [],
    });
  });

  test("v4 preserves group and list order and resolves label IDs before planning", async () => {
    const data = {
      version: 4,
      groups: [
        {
          lists: [
            { title: "First", labelIds: ["a", "b"], cards: [{ url: "https://example.com/1" }] },
            { title: "Empty", cards: [] },
            { title: "Second", cards: [{ url: "https://example.com/2" }] },
          ],
        },
        { lists: [] },
        { lists: [{ title: "Third", labelIds: ["b"], cards: [{ url: "https://example.com/3" }] }] },
      ],
      labels: { a: " Work ", b: { name: "Reading" } },
    };
    expect(await validateTobyFile(exportFile(data))).toEqual({ valid: true, preview: { collections: 3, bookmarks: 3 } });
    const parsed = parseTobyJSON(data);
    expect(parsed?.lists.map(list => list.title)).toEqual(["First", "Empty", "Second", "Third"]);
    const plan = buildTobyImportPlan(parsed, "ws", new Set(), [], false, 5);
    expect(plan.collections.map(c => [c.name, c.position])).toEqual([["First", 5], ["Second", 6], ["Third", 7]]);
    expect(plan.bookmarks.map(b => b.collectionId)).toEqual(plan.collections.map(c => c.id));
    expect(plan.tags.map(tag => tag.name)).toEqual(["Work", "Reading"]);
    expect(plan.bookmarks.map(b => b.tags)).toEqual([[plan.tags[0].id, plan.tags[1].id], [], [plan.tags[1].id]]);
  });

  test("malformed v4 groups or unresolved labels reject the entire file", async () => {
    const valid = { lists: [{ cards: [{ url: "https://example.com/" }] }] };
    for (const badGroup of [
      null, {}, { lists: "bad" }, { lists: [null] }, { lists: [{ cards: {} }] },
      { lists: [{ cards: [null] }] }, { lists: [{ labels: [{ name: "ignored" }] }] },
      { lists: [{ labelIds: "a" }] }, { lists: [{ labelIds: ["missing"] }] },
      { lists: [{ labelIds: ["constructor"] }] }, { lists: [{ labelIds: ["empty"] }] },
    ]) {
      const data = { version: 4, groups: [valid, badGroup], labels: { empty: { name: " " } } };
      expect(parseTobyJSON(data)).toBeNull();
      expect(await validateTobyFile(exportFile(data))).toEqual({ valid: false, error: "toby_unrecognized_format" });
    }
  });

  test("v4 looks up only a label dictionary's own entries", () => {
    const groups = [{ lists: [{ cards: [{ url: "https://example.com/" }], labelIds: ["work"] }] }];
    const labels: Record<string, string> = Object.create({ work: "Inherited" });
    expect(parseTobyJSON({ version: 4, groups, labels })).toBeNull();
    expect(parseTobyJSON({ version: 4, groups, labels: [] })).toBeNull();
  });

  test("empty, mismatched and unsupported exports keep distinct validation errors", async () => {
    const cases: [object, string][] = [
      [{ version: 4, groups: [] }, "toby_no_collections"],
      [{ version: 4, groups: [{ lists: [{ cards: [] }] }] }, "toby_no_collections"],
      [{ version: 4, lists: [] }, "toby_unrecognized_format"],
      [{ version: 3, groups: [] }, "toby_unrecognized_format"],
      [{ version: 5, groups: [] }, "toby_unsupported_version"],
    ];
    for (const [data, error] of cases) {
      expect(await validateTobyFile(exportFile(data))).toEqual({ valid: false, error });
    }
  });
});

describe("buildTobyImportPlan", () => {
  test("reuses existing literal top-level Toby labels by name first, including legacy /", () => {
    const existingTags: Tag[] = [
      { id: "tag-slash", name: "dev/ops", parentId: undefined, color: "blue", seq: 1 },
    ];
    const tagOptions: ImportTagOptions = {
      enabled: true,
      rootName: "Toby import 2026-10-21",
      existingTags,
      availableTags: -1,
    };

    const plan = buildTobyImportPlan(
      SAMPLE_TOBY,
      "ws-1",
      new Set(),
      existingTags,
      false,
      0,
      tagOptions,
    );

    // dev/ops should be reused (tag-slash), reading should be created as reading
    const bm = plan.bookmarks[0];
    expect(bm.tags).toContain("tag-slash");

    // Only reading and the provenance root tag should be newly created in plan.tags
    const devOpsCreated = plan.tags.find(t => t.id === "tag-slash");
    expect(devOpsCreated).toBeUndefined(); // Reused tag is not in plan.tags (only new tags are in plan.tags)
    expect(plan.tags.some(t => t.name === "reading")).toBe(true);
  });

  test("existing nested labels with the same name are not Toby reuse targets", () => {
    const existingTags: Tag[] = [
      { id: "nested-reading", name: "reading", parentId: "parent-1", color: "blue", seq: 1 },
    ];
    const tagOptions: ImportTagOptions = {
      enabled: true,
      rootName: "Toby import 2026-10-21",
      existingTags,
      availableTags: -1,
    };

    const plan = buildTobyImportPlan(
      SAMPLE_TOBY,
      "ws-1",
      new Set(),
      existingTags,
      false,
      0,
      tagOptions,
    );

    const bm = plan.bookmarks[0];
    expect(bm.tags).not.toContain("nested-reading");
    const readingTag = plan.tags.find(t => t.name === "reading");
    expect(readingTag).toBeDefined();
    expect(readingTag?.id).not.toBe("nested-reading");
    expect(readingTag?.parentId).toBeUndefined();
  });

  test("mandatory Toby label tags are reserved first; if optional root cannot fit, mode is none", () => {
    // 2 mandatory labels: "dev/ops" (becomes "dev／ops") and "reading".
    // availableTags: 2 -> exactly enough for mandatory labels, 0 left for optional root.
    const tagOptions: ImportTagOptions = {
      enabled: true,
      rootName: "Toby import 2026-10-21",
      existingTags: emptyTags,
      availableTags: 2,
    };

    const plan = buildTobyImportPlan(
      SAMPLE_TOBY,
      "ws-1",
      new Set(),
      emptyTags,
      false,
      0,
      tagOptions,
    );

    expect(plan.provenance?.mode).toBe("none");
    expect(plan.tags).toHaveLength(2); // Only the 2 mandatory labels
    expect(plan.tags.some(t => t.name.startsWith("Toby import"))).toBe(false);

    // Bookmarks carry the 2 mandatory label tags, but no root tag
    const bm = plan.bookmarks[0];
    expect(bm.tags).toHaveLength(2);
  });

  test("mandatory labels exceeding available tags are not partially applied", () => {
    // 2 mandatory labels, but only 1 available tag slot
    const tagOptions: ImportTagOptions = {
      enabled: true,
      rootName: "Toby import 2026-10-21",
      existingTags: emptyTags,
      availableTags: 1,
    };

    const plan = buildTobyImportPlan(
      SAMPLE_TOBY,
      "ws-1",
      new Set(),
      emptyTags,
      false,
      0,
      tagOptions,
    );

    // Both mandatory tags must be present in plan.tags so quota check can fail atomically
    expect(plan.tags.length).toBeGreaterThanOrEqual(2);
  });

  test("when space allows, bookmarks carry mandatory labels and provenance root tag", () => {
    const tagOptions: ImportTagOptions = {
      enabled: true,
      rootName: "Toby import 2026-10-21",
      existingTags: emptyTags,
      availableTags: -1,
    };

    const plan = buildTobyImportPlan(
      SAMPLE_TOBY,
      "ws-1",
      new Set(),
      emptyTags,
      false,
      0,
      tagOptions,
    );

    expect(plan.provenance?.mode).toBe("full");
    const rootTag = plan.tags.find(t => t.id === plan.provenance?.rootTagId);
    expect(rootTag).toBeDefined();

    const bm = plan.bookmarks[0];
    expect(bm.tags).toContain(rootTag!.id);
    expect(bm.tags).toHaveLength(3); // 2 labels + 1 root
  });

  test("calling without tagOptions preserves prior behavior", () => {
    const plan = buildTobyImportPlan(SAMPLE_TOBY, "ws-1", new Set(), emptyTags, false);

    expect(plan.provenance).toBeUndefined();
    // 2 mandatory label tags
    expect(plan.tags).toHaveLength(2);
    const bm = plan.bookmarks[0];
    expect(bm.tags).toHaveLength(2);
  });

  test("empty label yields supplied localized untitledLabel", () => {
    const tobyWithEmpty: TobyImport = {
      version: 3,
      lists: [
        {
          title: "List",
          cards: [{ title: "Task", url: "https://example.com/task" }],
          labels: ["   "],
        },
      ],
    };
    const tagOptions: ImportTagOptions = {
      enabled: true,
      rootName: "Toby import 2026-10-21",
      existingTags: emptyTags,
      availableTags: -1,
      untitledLabel: "未命名",
    };

    const plan = buildTobyImportPlan(tobyWithEmpty, "ws-1", new Set(), emptyTags, false, 0, tagOptions);

    expect(plan.tags.some(t => t.name === "未命名")).toBe(true);
  });
});
