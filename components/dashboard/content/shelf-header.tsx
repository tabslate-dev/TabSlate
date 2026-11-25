import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { Check, ChevronDown, Minus, MoreHorizontal } from "lucide-react";
import { CollectionIcon } from "@/components/dashboard/shared/collection-icon";
import { CollectionMenuItems } from "@/components/dashboard/shared/collection-menu-items";
import { contextMenuPrimitives, dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { CollectionDialog } from "@/components/dashboard/sidebar/collection-dialog";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import type { ShelfHeaderRow } from "@/lib/shelf-rows";
import type { Collection } from "@/lib/types";
import { cn } from "@/lib/utils";
import { selectionStateOf, useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { bandDropId } from "./droppable-band";

interface CollectionSelectionCheckboxProps {
  name: string;
  /** Every bookmark of the shelf under the current filter, shown or not. */
  bookmarkIds: readonly string[];
}

/** Checked when the whole shelf is selected, mixed when part of it is; a click selects or clears the shelf. */
export function CollectionSelectionCheckbox({ name, bookmarkIds }: CollectionSelectionCheckboxProps) {
  const { t } = useTranslation();
  const state = useSelectionStore((s) => selectionStateOf(s.selectedIds, bookmarkIds));
  const setMany = useSelectionStore((s) => s.setMany);
  if (bookmarkIds.length === 0) {
    return null;
  }
  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setMany(bookmarkIds, state !== "all");
  };
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "all" ? true : state === "some" ? "mixed" : false}
      aria-label={t("bookmarksContent_selectCollection", [name])}
      onClick={handleClick}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        state === "none"
          ? "shadow-[inset_0_0_0_1.5px_var(--muted-foreground)] hover:shadow-[inset_0_0_0_1.5px_var(--selection)]"
          : "bg-selection text-selection-foreground",
      )}
    >
      {state === "all" && <Check className="size-3" strokeWidth={3} />}
      {state === "some" && <Minus className="size-3" strokeWidth={3} />}
    </button>
  );
}

interface ShelfHeaderProps {
  row: ShelfHeaderRow;
  /** The collection behind the shelf; undefined for the uncategorized shelf, which has no menu. */
  collection: Collection | undefined;
  /** A dropped bookmark landed in this shelf where it cannot be seen: the count lights up for a moment. */
  countFlash?: boolean;
  onToggleCollapsed: (collectionId: string) => void;
  onShowLess: (collectionId: string) => void;
}

/**
 * A shelf's title line. The shelf's rows are separate rows of the virtual
 * list, so the checkbox and the menu follow the header's own hover and focus.
 */
export const ShelfHeader = React.memo(function ShelfHeader({
  row,
  collection,
  countFlash = false,
  onToggleCollapsed,
  onShowLess,
}: ShelfHeaderProps) {
  const { t } = useTranslation();
  const { setNodeRef } = useDroppable({ id: bandDropId(row.collectionId) });
  const selectionActive = useSelectionStore((s) => s.selectedIds.size > 0);
  const updateCollection = useWorkspaceStore((s) => s.updateCollection);
  const archiveCollection = useWorkspaceStore((s) => s.archiveCollection);
  const deleteCollection = useWorkspaceStore((s) => s.deleteCollection);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [editing, setEditing] = React.useState(false);

  const collectionId = row.collectionId;
  const handleToggle = React.useCallback(() => onToggleCollapsed(collectionId), [onToggleCollapsed, collectionId]);
  const handleShowLess = React.useCallback(() => onShowLess(collectionId), [onShowLess, collectionId]);
  const handleEdit = React.useCallback(() => setEditing(true), []);
  const handleArchive = React.useCallback(() => archiveCollection(collectionId), [archiveCollection, collectionId]);
  const handleDelete = React.useCallback(() => deleteCollection(collectionId), [deleteCollection, collectionId]);

  const header = (
    <div
      ref={setNodeRef}
      data-shelf-header={collectionId}
      className="group/shelf flex h-[30px] items-center gap-1.5"
    >
      <button
        type="button"
        aria-expanded={!row.collapsed}
        aria-label={t(row.collapsed ? "shelf_expand" : "shelf_collapse", [row.name])}
        onClick={handleToggle}
        className="-ml-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown className={cn("size-4 transition-transform duration-[120ms]", row.collapsed && "-rotate-90")} />
      </button>
      <CollectionIcon icon={row.icon} className="text-muted-foreground" />
      <h2 className="min-w-0 truncate text-[13px] font-semibold">{row.name}</h2>
      <span
        data-shelf-count=""
        className={cn(
          "shrink-0 text-xs tabular-nums transition-colors duration-[120ms] motion-reduce:transition-none",
          countFlash ? "font-semibold text-selection" : "text-muted-foreground",
        )}
      >
        {row.count}
      </span>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {row.expanded && !row.collapsed && (
          <button
            type="button"
            onClick={handleShowLess}
            className="rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("shelf_showLess")}
          </button>
        )}
        <div
          data-shelf-controls=""
          className={cn(
            "flex items-center gap-1.5 transition-opacity duration-[120ms]",
            !(selectionActive || menuOpen) && "opacity-0 group-hover/shelf:opacity-100 group-focus-within/shelf:opacity-100",
          )}
        >
          <CollectionSelectionCheckbox name={row.name} bookmarkIds={row.bookmarkIds} />
          {collection && (
            <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon-xs" aria-label={t("collectionMenu_more")}>
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <CollectionMenuItems
                  menu={dropdownMenuPrimitives}
                  collection={collection}
                  onEdit={handleEdit}
                  onArchive={handleArchive}
                  onDelete={handleDelete}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </div>
  );

  if (!collection) {
    return header;
  }
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{header}</ContextMenuTrigger>
        <ContextMenuContent>
          <CollectionMenuItems
            menu={contextMenuPrimitives}
            collection={collection}
            onEdit={handleEdit}
            onArchive={handleArchive}
            onDelete={handleDelete}
          />
        </ContextMenuContent>
      </ContextMenu>
      {editing && (
        <CollectionDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setEditing(false);
            }
          }}
          initial={collection}
          onSubmit={(name, icon) => updateCollection(collection.id, { name, icon })}
        />
      )}
    </>
  );
});
