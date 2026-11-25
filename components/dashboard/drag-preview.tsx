import { coverHost } from "@/components/dashboard/bookmark-cover";
import { FaviconImage } from "@/components/ui/favicon-image";
import { TAB_GROUP_COLORS } from "@/lib/chrome/tab-groups";
import type { DragData } from "@/lib/drag-data";
import type { Translate } from "@/lib/message-ref";
import { cn } from "@/lib/utils";

/** What the drag preview shows about the dragged item. */
export interface DragPreviewContent {
  title: string;
  /** The host of a bookmark or a tab, or the size of a tab group. */
  subtitle: string;
  /** The favicon of a bookmark or a tab; null for a tab group, which shows its colour. */
  favicon: string | null;
  /** The colour of a tab group; null otherwise. */
  groupColor: string | null;
}

export function dragPreviewContent(data: DragData, t: Translate): DragPreviewContent {
  if (data.type === "tab-group") {
    const count = data.tabs.length;
    return {
      title: data.groupName || t("tabsPanel_unnamedGroup"),
      subtitle: t(count === 1 ? "trashContent_tabCount_one" : "trashContent_tabCount_other", [String(count)]),
      favicon: null,
      groupColor: TAB_GROUP_COLORS[data.groupColor],
    };
  }
  return {
    title: data.title || data.url,
    subtitle: coverHost(data.url) || data.url,
    favicon: data.type === "tab" ? data.favIconUrl : data.favicon,
    groupColor: null,
  };
}

interface DragPreviewProps {
  content: DragPreviewContent;
  /** How many items the drag carries; above one, the card is stacked and shows the count. */
  count: number;
  /** What releasing the pointer here would do. */
  label: string;
  /** Whether releasing here changes data; the label is coloured only then. */
  executable: boolean;
  width: number;
}

const STACK_LAYER_CLASSES =
  "absolute inset-0 rounded-[10px] bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.07),0_4px_10px_rgb(0_0_0/0.08)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_4px_10px_rgb(0_0_0/0.4)]";

/**
 * The compact card that follows the pointer during a drag, and the label
 * under it that says what releasing would do. It only displays what it is
 * given, so moving between targets re-renders nothing else.
 */
export function DragPreview({ content, count, label, executable, width }: DragPreviewProps) {
  return (
    <div data-drag-preview="" className="pointer-events-none" style={{ width }}>
      <div className="relative">
        {count > 2 && <div aria-hidden="true" data-drag-stack="" className={cn(STACK_LAYER_CLASSES, "translate-x-3 translate-y-3")} />}
        {count > 1 && <div aria-hidden="true" data-drag-stack="" className={cn(STACK_LAYER_CLASSES, "translate-x-1.5 translate-y-1.5")} />}
        <div className="relative flex h-[52px] items-center gap-2.5 rounded-[10px] bg-card px-3 text-foreground shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_14px_34px_rgb(0_0_0/0.2)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.14),0_16px_40px_rgb(0_0_0/0.7)]">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-muted">
            {content.favicon !== null ? (
              <FaviconImage src={content.favicon} className="size-4" />
            ) : (
              <span className="size-2.5 rounded-full" style={{ backgroundColor: content.groupColor ?? undefined }} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">{content.title}</div>
            <div className="truncate text-[11.5px] text-muted-foreground">{content.subtitle}</div>
          </div>
        </div>
        {count > 1 && (
          <span
            data-drag-count=""
            className="absolute -right-2 -top-2 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-selection px-1.5 text-xs font-semibold tabular-nums text-selection-foreground shadow-[0_0_0_2px_var(--canvas)]"
          >
            {count}
          </span>
        )}
      </div>
      <div
        data-drag-label=""
        className={cn(
          "mt-4 inline-flex h-6 items-center whitespace-nowrap rounded-[7px] px-2 text-xs font-medium shadow-lg",
          executable ? "bg-selection text-selection-foreground" : "bg-neutral-900 text-white",
        )}
      >
        {label}
      </div>
    </div>
  );
}
