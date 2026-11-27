// @ts-expect-error Bun provides this test module at runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { SyncEntity, SyncPushEntities, SyncPushPayload } from "@/lib/api";
import { runsInIsolatedProcess } from "./helpers/isolated-run";
import { installScriptedIndexedDB } from "./helpers/scripted-indexeddb";

interface StoredDeferred {
  key: string;
  value: { version: 1; payloadsByWorkspaceId: Record<string, SyncPushPayload> };
}

if (runsInIsolatedProcess(import.meta.filename)) {
  const idb = installScriptedIndexedDB();
  // The default confirmation also updates the stores in memory; these tests only look at what it writes to IndexedDB.
  mock.module("@/store/workspace-store", () => ({
    useWorkspaceStore: { getState: () => ({ confirmWorkspaceStoreEntitySeqs: () => {} }) },
  }));
  mock.module("@/store/bookmarks-store", () => ({
    useBookmarksStore: { getState: () => ({ confirmBookmarkEntitySeqs: () => {} }) },
  }));
  mock.module("@/store/groups-store", () => ({
    useGroupsStore: { getState: () => ({ confirmGroupEntitySeqs: () => {} }) },
  }));
  const { confirmSyncPayload } = await import("@/lib/sync-confirmation");
  const { WORKSPACE_LIFECYCLE_DEFERRED_SYNC_KEY: DEFERRED_KEY } = await import("@/lib/workspace-lifecycle-state");

  function payload(entities: Partial<SyncPushEntities>): SyncPushPayload {
    return {
      entities: { workspaces: [], collections: [], bookmarks: [], tags: [], groups: [], ...entities },
    };
  }

  function scriptDeferred(payloadsByWorkspaceId: Record<string, SyncPushPayload>): void {
    idb.records.set("kv", new Map([[DEFERRED_KEY, {
      key: DEFERRED_KEY,
      value: { version: 1, payloadsByWorkspaceId },
    }]]));
  }

  function isStoredDeferred(value: unknown): value is StoredDeferred {
    return typeof value === "object" && value !== null && "key" in value && value.key === DEFERRED_KEY &&
      "value" in value;
  }

  /** The deferred pushes the confirmation left behind, or "deleted" when none were left. */
  function storedDeferred(): StoredDeferred["value"] | "deleted" {
    for (const write of idb.writes) {
      if (write.store !== "kv") {
        continue;
      }
      if (write.type === "delete" && write.key === DEFERRED_KEY) {
        return "deleted";
      }
      if (write.type === "put" && isStoredDeferred(write.record)) {
        return write.record.value;
      }
    }
    throw new Error("the confirmation did not write the deferred pushes");
  }

  function deferredTags(workspaceId: string): SyncEntity[] {
    const stored = storedDeferred();
    if (stored === "deleted") {
      throw new Error("the confirmation deleted the deferred pushes");
    }
    return stored.payloadsByWorkspaceId[workspaceId]?.entities.tags ?? [];
  }

  describe("confirming a payload prunes the deferred pushes", () => {
    beforeEach(() => {
      idb.reset();
    });

    test("drops a deferred entity that equals any confirmed entity with its id and keeps the others in order", async () => {
      idb.stores.set("tags", [{ id: "t", name: "Tag", color: "blue", seq: 0 }]);
      // Both match the stored tag, so both are confirmed under the same id.
      const first: SyncEntity = { id: "t", name: "Tag", color: "blue" };
      const second: SyncEntity = { id: "t", name: "Tag", color: "blue", icon: "second" };
      const keptSameId: SyncEntity = { id: "t", name: "Tag", color: "blue", icon: "neither" };
      const keptOtherId: SyncEntity = { id: "other", name: "Tag", color: "blue" };
      const keptBookmark: SyncEntity = { id: "t", title: "Same id, another kind" };
      scriptDeferred({
        "workspace-mixed": payload({
          tags: [
            // seq and updated_at never count when comparing entities on the wire.
            { ...first, seq: 7, updated_at: 9 },
            keptSameId,
            second,
            keptOtherId,
          ],
          bookmarks: [keptBookmark],
        }),
        "workspace-all-confirmed": payload({ tags: [first, second] }),
      });

      await confirmSyncPayload(payload({ tags: [first, second] }), 5);

      expect(storedDeferred()).toEqual({
        version: 1,
        payloadsByWorkspaceId: {
          "workspace-mixed": payload({ tags: [keptSameId, keptOtherId], bookmarks: [keptBookmark] }),
        },
      });
    });

    test("a million deferred entities that stay do not overflow the call arguments", async () => {
      const count = 1_000_000;
      // The same entity a million times: how many entities stay is what overflows a spread.
      const entity: SyncEntity = { id: "deferred-tag", name: "Tag", color: "blue" };
      const tags = Array.from({ length: count }, () => entity);
      scriptDeferred({ "workspace-large": payload({ tags }) });

      await confirmSyncPayload(payload({}), 5);

      const kept = deferredTags("workspace-large");
      expect(kept).toHaveLength(count);
      expect(kept[0]).toBe(entity);
      expect(kept[count - 1]).toBe(entity);
    });

    test("prunes a large deferred payload against a large confirmed payload in linear time", async () => {
      const count = 40_000;
      const confirmed = Array.from({ length: count }, (_, index): SyncEntity => ({
        id: `confirmed-${index}`,
        name: "Tag",
        color: "blue",
      }));
      const deferred = Array.from({ length: count }, (_, index): SyncEntity => ({
        id: `deferred-${index}`,
        name: "Tag",
        color: "blue",
      }));
      idb.stores.set("tags", confirmed.map((tag) => ({ ...tag, seq: 0 })));
      scriptDeferred({ "workspace-large": payload({ tags: deferred }) });

      const started = performance.now();
      await confirmSyncPayload(payload({ tags: confirmed }), 5);
      const elapsed = performance.now() - started;

      expect(deferredTags("workspace-large")).toHaveLength(count);
      // Comparing every deferred entity with every confirmed one takes many seconds at this size; an index by id takes tens of milliseconds.
      expect(elapsed).toBeLessThan(1_000);
    });
  });
}
