// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { resolveRestoreCollectionId } from "@/lib/restore-target";
import { makeCollection } from "./helpers/library-fixtures";

const reading = makeCollection("reading", "home", { name: "Reading", isDefault: true });
const projects = makeCollection("projects", "home", { name: "Projects", position: 1 });
const oldProjects = makeCollection("old-projects", "home", { name: "Projects", deletedAt: 1 });
const retired = makeCollection("retired", "home", { name: "Retired", deletedAt: 1 });
const active = [reading, projects];
const all = [reading, projects, oldProjects, retired];

describe("resolveRestoreCollectionId", () => {
  test("keeps the bookmark's own collection while it is active", () => {
    expect(resolveRestoreCollectionId("projects", active, all)).toBe("projects");
  });

  test("falls back to an active collection with the same name", () => {
    expect(resolveRestoreCollectionId("old-projects", active, all)).toBe("projects");
  });

  test("falls back to the default collection", () => {
    expect(resolveRestoreCollectionId("retired", active, all)).toBe("reading");
    expect(resolveRestoreCollectionId("unknown", active, all)).toBe("reading");
    expect(resolveRestoreCollectionId("", active, all)).toBe("reading");
  });

  test("returns the uncategorized id when there is no default collection", () => {
    expect(resolveRestoreCollectionId("retired", [projects], all)).toBe("");
  });
});
