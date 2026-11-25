import type { Collection } from "@/lib/types";

/**
 * Where a bookmark coming back from the trash goes: its own collection when
 * that is still active, otherwise an active collection with the same name
 * (e.g. the collection was re-created), otherwise the default collection.
 * Returns "" when the workspace has no default collection.
 */
export function resolveRestoreCollectionId(
  originalCollectionId: string,
  activeCollections: readonly Collection[],
  allCollections: readonly Collection[],
): string {
  const original = activeCollections.find((collection) => collection.id === originalCollectionId);
  if (original) {
    return original.id;
  }
  const source = allCollections.find((collection) => collection.id === originalCollectionId);
  const sameName = source ? activeCollections.find((collection) => collection.name === source.name) : undefined;
  if (sameName) {
    return sameName.id;
  }
  return activeCollections.find((collection) => collection.isDefault)?.id ?? "";
}
