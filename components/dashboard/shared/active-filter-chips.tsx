import * as React from "react";
import { X } from "lucide-react";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { useTranslation } from "@/hooks/use-translation";
import { useTagTree } from "@/hooks/use-tag-tree";
import { displayTagPath } from "@/lib/tag-tree";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** The selected tags as removable chips, with a control that clears them all. */
export function ActiveFilterChips() {
  const { t } = useTranslation();
  const selectedTags = useBookmarksStore((s) => s.selectedTags);
  const toggleTag = useBookmarksStore((s) => s.toggleTag);
  const clearTags = useBookmarksStore((s) => s.clearTags);
  const tags = useWorkspaceStore((s) => s.tags);
  const tree = useTagTree();

  const activeTags = React.useMemo(
    () => tags.filter((tag) => selectedTags.includes(tag.id)),
    [tags, selectedTags],
  );
  if (activeTags.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {activeTags.map((tag) => {
        const path = displayTagPath(tree, tag.id) || tag.name;
        return (
          <span
            key={tag.id}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-primary text-primary-foreground max-w-xs"
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  tabIndex={0}
                  className="truncate cursor-default focus:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded-xs"
                >
                  {path}
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">{path}</TooltipContent>
            </Tooltip>
            <button
              type="button"
              aria-label={t("activeFilterChips_removeTag", [path])}
              onClick={() => toggleTag(tag.id)}
              className="hover:bg-primary-foreground/20 rounded-full p-0.5 shrink-0"
            >
              <X className="size-3" />
            </button>
          </span>
        );
      })}
      <button
        type="button"
        onClick={clearTags}
        className="text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        {t("activeFilterChips_clearAll")}
      </button>
    </div>
  );
}
