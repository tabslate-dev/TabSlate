import * as React from "react";
import { Check, ChevronRight, FolderPlus, Move, Palette, Pencil, Split, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { TAG_COLORS } from "@/store/workspace-store";
import { useTranslation } from "@/hooks/use-translation";
import type { Tag } from "@/lib/types";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Tags nest five levels deep, so a tag at depth 4 (the fifth level) cannot get a child. */
const DEEPEST_PARENT_DEPTH = 4;

function swatchClass(color: string): string {
  return color.split(" ")[0].replace("/10", "");
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const index = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (index === -1) {
    return <>{name}</>;
  }
  return (
    <>
      {name.slice(0, index)}
      <mark className="rounded-sm bg-yellow-300/60 text-inherit dark:bg-yellow-500/40">
        {name.slice(index, index + query.length)}
      </mark>
      {name.slice(index + query.length)}
    </>
  );
}

export interface TagCloudChipProps {
  tag: Tag;
  /** 0 for a top-level tag. */
  depth: number;
  count: number;
  selected: boolean;
  expanded: boolean;
  hasChildren: boolean;
  query: string;
  onSelect: (tagId: string) => void;
  onToggleExpand: (tagId: string) => void;
  onNewChild: (tag: Tag) => void;
  onMove: (tag: Tag) => void;
  onMerge: (tag: Tag) => void;
  onEdit: (tag: Tag) => void;
  onColorChange: (tagId: string, color: string) => void;
  onDelete: (tag: Tag) => void;
}

/** One tag in the sidebar cloud: a filter toggle, an optional expand arrow, and the tag's context menu. */
export const TagCloudChip = React.memo(function TagCloudChip({
  tag,
  depth,
  count,
  selected,
  expanded,
  hasChildren,
  query,
  onSelect,
  onToggleExpand,
  onNewChild,
  onMove,
  onMerge,
  onEdit,
  onColorChange,
  onDelete,
}: TagCloudChipProps) {
  const { t } = useTranslation();

  const handleSelect = () => {
    onSelect(tag.id);
  };

  // The arrow sits inside the chip but is not part of the filter toggle.
  const handleToggleExpand = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onToggleExpand(tag.id);
  };

  // The whole chip, arrow included, is the menu trigger. The tooltip content stays outside it: it renders
  // in a portal, but React events still bubble to the trigger, so a right-click on the hint would open the menu.
  return (
    <Tooltip delayDuration={1000}>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <span
            data-tag-chip={tag.id}
            className={cn(
              "inline-flex max-w-full items-stretch rounded-md text-xs font-medium transition-colors",
              selected ? "bg-primary text-primary-foreground" : tag.color,
            )}
          >
            <TooltipTrigger asChild>
              <button
                type="button"
                data-tag-id={tag.id}
                aria-pressed={selected}
                onClick={handleSelect}
                className="inline-flex min-w-0 items-center gap-1 rounded-md px-2 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden="true" className="shrink-0 opacity-60">#</span>
                <span className="truncate">
                  <HighlightedName name={tag.name} query={query} />
                </span>
                <span
                  data-tag-count
                  className={cn("shrink-0 tabular-nums text-[10px]", count === 0 ? "opacity-50" : "opacity-80")}
                >
                  {count}
                </span>
              </button>
            </TooltipTrigger>

            {hasChildren && (
              <button
                type="button"
                aria-label={t(expanded ? "tagTree_collapseTag" : "tagTree_expandTag", [tag.name])}
                aria-expanded={expanded}
                onClick={handleToggleExpand}
                className="-ml-1 flex w-5 shrink-0 items-center justify-center rounded-r-md opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronRight className={cn("size-3 transition-transform", expanded && "rotate-90")} />
              </button>
            )}
          </span>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem disabled={depth >= DEEPEST_PARENT_DEPTH} onSelect={() => onNewChild(tag)}>
            <FolderPlus className="size-4" />
            {t("tagMenu_newChild")}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => onMove(tag)}>
            <Move className="size-4" />
            {t("tagMenu_move")}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => onMerge(tag)}>
            <Split className="size-4" />
            {t("tagMenu_merge")}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => onEdit(tag)}>
            <Pencil className="size-4" />
            {t("tagMenu_rename")}
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Palette className="size-4" />
              {t("tagMenu_color")}
            </ContextMenuSubTrigger>
            <ContextMenuSubContent>
              {TAG_COLORS.map((color, index) => (
                <ContextMenuItem key={color} onSelect={() => onColorChange(tag.id, color)}>
                  <span className={cn("size-3 rounded-full", swatchClass(color))} />
                  {t("tagDialog_colorOption", [String(index + 1)])}
                  {tag.color === color && <Check className="ml-auto size-4" />}
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onSelect={() => onDelete(tag)}>
            <Trash2 className="size-4" />
            {t("tagMenu_delete")}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <TooltipContent side="top">{t("sidebar_tagRightClickHint")}</TooltipContent>
    </Tooltip>
  );
});
