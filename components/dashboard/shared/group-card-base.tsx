import * as React from "react";
import { ChevronDown, ChevronRight, GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import { TAB_GROUP_COLORS, type TabGroupColor } from "@/lib/chrome/tab-groups";
import { useTranslation } from "@/hooks/use-translation";

/** A ref callback for a dnd-kit node: the `setNodeRef` of useDraggable and useDroppable. */
type NodeRef = (element: HTMLElement | null) => void;

/** Whatever the card does not declare itself goes to its root element, so it takes that element's attributes. */
export interface GroupCardBaseProps extends React.HTMLAttributes<HTMLDivElement> {
  id: string;
  name: string;
  color: TabGroupColor;
  isCompact?: boolean;
  expanded?: boolean;
  onToggleExpand?: (v: boolean) => void;
  tabCount: number;
  
  // Custom slots for header content
  titleSlot?: React.ReactNode;
  headerActions?: React.ReactNode;
  
  // Drag and drop related (optional)
  /** The ref of the drag handle, which is drawn only when it is given. */
  dragRef?: NodeRef;
  /** The attributes and listeners dnd-kit's useDraggable gives the handle. */
  dragHandleProps?: React.HTMLAttributes<HTMLSpanElement>;
  /** The ref of the card, as a drop target. */
  dropRef?: NodeRef;
  isDragging?: boolean;
  isOver?: boolean;
  
  children: React.ReactNode;
  className?: string;
}

export function GroupCardBase({
  id,
  name,
  color,
  isCompact,
  expanded = true,
  onToggleExpand,
  tabCount,
  titleSlot,
  headerActions,
  dragHandleProps,
  dragRef,
  dropRef,
  isDragging,
  isOver,
  children,
  className,
  ...rest // The root element's own attributes
}: GroupCardBaseProps) {
  const { t } = useTranslation();
  const groupColor = TAB_GROUP_COLORS[color];

  return (
    <div
      ref={dropRef}
      className={cn(
        "rounded-lg border overflow-hidden transition-colors",
        isDragging && "opacity-50",
        isOver && "border-primary/50 bg-primary/5",
        className
      )}
      style={{ borderLeftColor: groupColor, borderLeftWidth: 3 }}
      {...rest}
    >
      {/* Group header */}
      <div className="flex items-center gap-2 px-3 py-2.5 bg-card">
        {dragRef && (
          <span
            ref={dragRef}
            {...dragHandleProps}
            data-drag-handle
            className="shrink-0 cursor-grab active:cursor-grabbing touch-none text-muted-foreground/30 hover:text-muted-foreground/60 transition-colors"
            title={t("groupCardBase_dragToSave")}
          >
            <GripVertical className="size-4" />
          </span>
        )}

        <button
          onClick={() => onToggleExpand?.(!expanded)}
          className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
        >
          {expanded ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>

        {/* Color dot */}
        <span
          className="inline-block size-3 rounded-full shrink-0"
          style={{ backgroundColor: groupColor }}
        />

        {/* Title Area */}
        <div className="flex-1 min-w-0">
          {titleSlot ? (
            titleSlot
          ) : (
            <span className="text-sm font-semibold truncate block">
              {name || t("tabsPanel_unnamedGroup")}
            </span>
          )}
        </div>

        {/* Right side actions and info */}
        <div className="flex items-center gap-1 shrink-0 ml-auto">
          <span className="text-xs text-muted-foreground mr-2 shrink-0">
            {t(tabCount === 1 ? "trashContent_tabCount_one" : "trashContent_tabCount_other", [tabCount.toString()])}
          </span>
          {headerActions}
        </div>
      </div>

      {/* Children (Tabs) */}
      {expanded && (
        <div className="px-2 pb-2 pt-1 bg-card/50 space-y-0.5">
          {children}
        </div>
      )}
    </div>
  );
}
