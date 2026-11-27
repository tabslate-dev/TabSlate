// @ts-expect-error Bun provides this test module at runtime.
import { beforeEach, describe, expect, test } from "bun:test";
import { runsInIsolatedProcess } from "./helpers/isolated-run";
import { installScriptedIndexedDB } from "./helpers/scripted-indexeddb";

if (runsInIsolatedProcess(import.meta.filename)) {
  const idb = installScriptedIndexedDB();
  const { recoverLegacyGuestWorkspaceOrphans } = await import("@/lib/guest-workspace-orphan-recovery");

  describe("legacy Guest orphan recovery of a very large workspace", () => {
    beforeEach(() => {
      idb.reset();
    });

    test("a million deleted bookmarks do not overflow the call arguments of the earliest deletion time", async () => {
      const count = 1_000_000;
      // The same bookmark a million times, with the earliest deletion last: how many deletion times there are is what overflows a spread.
      const deleted = { id: "deleted", collectionId: "collection", deletedAt: 200 };
      const earliest = { id: "earliest", collectionId: "collection", deletedAt: 100 };
      const bookmarks = Array.from({ length: count }, () => deleted);
      bookmarks[count - 1] = earliest;
      idb.stores.set("collections", [
        { id: "collection", workspaceId: "missing-workspace", deletedAt: 300 },
      ]);
      idb.stores.set("bookmarks", bookmarks);

      const records = await recoverLegacyGuestWorkspaceOrphans();

      expect(records).toEqual([{
        workspaceId: "missing-workspace",
        collectionIds: ["collection"],
        groupIds: [],
        recoveredAt: expect.any(Number),
      }]);
      const workspace = idb.writes.find((write) => write.type === "put" && write.store === "workspaces");
      expect(workspace).toMatchObject({ record: { id: "missing-workspace", deletedAt: 100 } });
    });
  });
}
