import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Tag } from "@/lib/types";
import { cn } from "@/lib/utils";

interface InlineTagsProps {
  tags: readonly Tag[];
  /** Tags shown before the "+N" count. */
  max: number;
  /** Full path of each tag, e.g. "Frontend › React"; the accessible name and the tooltip. */
  pathByTagId: ReadonlyMap<string, string>;
  /** Tags currently used as filters. */
  selectedTagIds: readonly string[];
  onTagClick: (tagId: string) => void;
}

/** A tag's colour is stored as "bg-… text-…"; inline tags use only the text colour. */
function textColorClass(color: string): string {
  return color.split(" ").filter((name) => name.startsWith("text-")).join(" ") || "text-muted-foreground";
}

interface InlineTagProps {
  tag: Tag;
  path: string | undefined;
  pressed: boolean;
  onTagClick: (tagId: string) => void;
}

function InlineTag({ tag, path, pressed, onTagClick }: InlineTagProps) {
  const button = (
    <button
      type="button"
      data-tag-id={tag.id}
      data-no-drag=""
      aria-label={path ?? tag.name}
      aria-pressed={pressed}
      onClick={(event) => {
        event.stopPropagation();
        onTagClick(tag.id);
      }}
      onMouseDown={(event) => {
        event.stopPropagation();
      }}
      className={cn(
        "shrink-0 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        textColorClass(tag.color),
        pressed && "font-medium underline",
      )}
    >
      <span aria-hidden="true">#</span>
      {tag.name}
    </button>
  );
  if (path === undefined || path === tag.name) {
    return button;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="top">{path}</TooltipContent>
    </Tooltip>
  );
}

/** A bookmark's tags written as `#name`; each one toggles the tag filter. */
export function InlineTags({ tags, max, pathByTagId, selectedTagIds, onTagClick }: InlineTagsProps) {
  if (tags.length === 0) {
    return null;
  }
  const visible = tags.slice(0, max);
  const overflow = tags.length - visible.length;
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {visible.map((tag) => (
        <InlineTag
          key={tag.id}
          tag={tag}
          path={pathByTagId.get(tag.id)}
          pressed={selectedTagIds.includes(tag.id)}
          onTagClick={onTagClick}
        />
      ))}
      {overflow > 0 && (
        <span data-tag-overflow="" className="shrink-0 text-muted-foreground">+{overflow}</span>
      )}
    </span>
  );
}
