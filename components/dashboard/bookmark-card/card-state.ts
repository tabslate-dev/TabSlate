import * as React from "react";
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";
import { isToggleSelectionClick } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { useSelectionStore } from "@/store/selection-store";

export interface CardVisualState {
  selected: boolean;
  /** Flashed by reveal and by the duplicate notice. */
  highlighted: boolean;
  /** Just moved or saved here by a drop; lasts LANDED_HIGHLIGHT_MS. */
  landed?: boolean;
  /** Carried by the drag in progress: it stays in place, faded. */
  dragSource?: boolean;
}

const HIGHLIGHTED_CLASSES =
  "ring-2 ring-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.3)] bg-amber-50/50 dark:ring-amber-400 dark:shadow-[0_0_20px_rgba(251,191,36,0.2)] dark:bg-amber-950/20 animate-pulse-subtle";
// A card deepens its shadow on hover and a list row tints its background; the highlight restates its own glow and tint there.
const HIGHLIGHTED_CARD_HOVER_CLASSES =
  "hover:shadow-[0_0_15px_rgba(245,158,11,0.3)] dark:hover:shadow-[0_0_20px_rgba(251,191,36,0.2)]";
const HIGHLIGHTED_ROW_HOVER_CLASSES = "hover:bg-amber-50/50 dark:hover:bg-amber-950/20";
const SELECTED_CARD_CLASSES =
  "bg-[color-mix(in_oklab,var(--selection)_6%,var(--card))] shadow-[0_0_0_1.5px_var(--selection)] hover:shadow-[0_0_0_1.5px_var(--selection)] dark:shadow-[0_0_0_1.5px_var(--selection)] dark:hover:shadow-[0_0_0_1.5px_var(--selection)]";
const SELECTED_ROW_CLASSES = "bg-selection/10 hover:bg-selection/10";
const LANDED_CARD_CLASSES =
  "bg-[color-mix(in_oklab,var(--selection)_10%,var(--card))] shadow-[0_0_0_2px_var(--selection)] hover:shadow-[0_0_0_2px_var(--selection)] dark:shadow-[0_0_0_2px_var(--selection)] dark:hover:shadow-[0_0_0_2px_var(--selection)]";
const LANDED_ROW_CLASSES = "bg-selection/15 hover:bg-selection/15";

/** The surface of a card or gallery tile: no border, a faint outline and shadow that deepen on hover. */
export const CARD_SURFACE_CLASSES =
  "bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_2px_rgb(0_0_0/0.04)] hover:shadow-[0_0_0_1px_rgb(0_0_0/0.11),0_4px_14px_rgb(0_0_0/0.07)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.07)] dark:hover:shadow-[0_0_0_1px_rgb(255_255_255/0.17),0_6px_18px_rgb(0_0_0/0.5)]";

/**
 * The classes of a card's states, to be merged after its base classes.
 * "card" is a card or a gallery tile, "row" a list row.
 */
export function cardStateClassName(state: CardVisualState, surface: "card" | "row"): string {
  return cn(
    state.highlighted && HIGHLIGHTED_CLASSES,
    state.highlighted && (surface === "card" ? HIGHLIGHTED_CARD_HOVER_CLASSES : HIGHLIGHTED_ROW_HOVER_CLASSES),
    state.selected && (surface === "card" ? SELECTED_CARD_CLASSES : SELECTED_ROW_CLASSES),
    state.landed && (surface === "card" ? LANDED_CARD_CLASSES : LANDED_ROW_CLASSES),
    state.dragSource && "opacity-40",
  );
}

export interface CardDragState {
  landed: boolean;
  dragSource: boolean;
}

/** Whether a card just landed from a drop, and whether the drag in progress carries it. */
export function useCardDragState(bookmarkId: string): CardDragState {
  const landed = useDragFeedbackStore((s) => s.landedIds.has(bookmarkId));
  const dragSource = useDragFeedbackStore((s) => s.draggedIds.has(bookmarkId));
  return { landed, dragSource };
}

export interface CardSelection {
  /** False outside a selectable view: the card has no badge and always opens on click. */
  selectable: boolean;
  isSelected: boolean;
  /** At least one bookmark of the view is selected. */
  selectionActive: boolean;
  /** Handles a card click that selects (Shift, Cmd/Ctrl, or any click during a selection); false when it did not. */
  selectOnClick: (event: React.MouseEvent) => boolean;
  handleBadgeClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** Shift+click selects a range of cards, not the page text between them. */
  handleMouseDown: (event: React.MouseEvent) => void;
}

export function useCardSelection(bookmarkId: string): CardSelection {
  const orders = useSelectionOrders();
  const selectable = orders !== null;
  const isSelected = useSelectionStore((s) => selectable && s.selectedIds.has(bookmarkId));
  const selectionActive = useSelectionStore((s) => selectable && s.selectedIds.size > 0);
  const toggle = useSelectionStore((s) => s.toggle);
  const selectRange = useSelectionStore((s) => s.selectRange);

  const selectOnClick = React.useCallback((event: React.MouseEvent): boolean => {
    if (!orders) {
      return false;
    }
    if (event.shiftKey) {
      selectRange(orders.current.onScreenOrder, bookmarkId);
      return true;
    }
    if (isToggleSelectionClick(event) || selectionActive) {
      toggle(bookmarkId);
      return true;
    }
    return false;
  }, [orders, selectionActive, selectRange, toggle, bookmarkId]);

  const handleBadgeClick = React.useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (orders && event.shiftKey) {
      selectRange(orders.current.onScreenOrder, bookmarkId);
      return;
    }
    toggle(bookmarkId);
  }, [orders, selectRange, toggle, bookmarkId]);

  const handleMouseDown = React.useCallback((event: React.MouseEvent) => {
    if (selectable && event.shiftKey) {
      event.preventDefault();
    }
  }, [selectable]);

  return { selectable, isSelected, selectionActive, selectOnClick, handleBadgeClick, handleMouseDown };
}
