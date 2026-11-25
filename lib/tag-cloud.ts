import { tagAncestors, type TagTree } from "@/lib/tag-tree";

/** How many top-level tags the sidebar cloud shows before folding the rest behind "N more". */
export const TAG_CLOUD_ROOT_LIMIT = 12;

/** Sibling tags, most used first. Equal counts sort by name in the tree's locale, then by id. */
export function orderTagsByUsage(
  tree: TagTree,
  ids: readonly string[],
  counts: ReadonlyMap<string, number>,
): string[] {
  const collator = new Intl.Collator(tree.locale, { sensitivity: "base" });
  return [...ids].sort((a, b) => {
    const byCount = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
    if (byCount !== 0) {
      return byCount;
    }
    const byName = collator.compare(tree.tagsById.get(a)?.name ?? "", tree.tagsById.get(b)?.name ?? "");
    if (byName !== 0) {
      return byName;
    }
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/** The top-level ancestor of a tag, or the tag itself when it has none. */
export function rootTagId(tree: TagTree, id: string): string {
  return tagAncestors(tree, id)[0] ?? id;
}

export interface RootTagWindow {
  visibleIds: string[];
  hiddenCount: number;
}

export interface RootTagWindowOptions {
  /** The user asked for every tag, or is searching. */
  showAll: boolean;
  /** Top-level tags that may not be cut off, e.g. the roots of the selected tags. */
  mustShowIds: readonly string[];
}

/** The top-level tags to show, already ordered, and how many are folded away. */
export function visibleRootTags(orderedRootIds: readonly string[], options: RootTagWindowOptions): RootTagWindow {
  if (options.showAll || orderedRootIds.length <= TAG_CLOUD_ROOT_LIMIT) {
    return { visibleIds: [...orderedRootIds], hiddenCount: 0 };
  }
  const cutOff = new Set(orderedRootIds.slice(TAG_CLOUD_ROOT_LIMIT));
  if (options.mustShowIds.some((id) => cutOff.has(id))) {
    return { visibleIds: [...orderedRootIds], hiddenCount: 0 };
  }
  return { visibleIds: orderedRootIds.slice(0, TAG_CLOUD_ROOT_LIMIT), hiddenCount: cutOff.size };
}

/** The text colour class among a tag's colour classes, e.g. "text-blue-500". */
export function tagTextClass(color: string): string {
  return color.split(" ").find((part) => part.startsWith("text-")) ?? "text-muted-foreground";
}
