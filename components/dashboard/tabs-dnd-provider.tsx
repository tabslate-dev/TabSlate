import * as React from "react";
import {
  DndContext,
  DragOverlay,
  useSensor,
  useSensors,
  type Announcements,
  type AutoScrollOptions,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type Modifiers,
  type ScreenReaderInstructions,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { ActionNotice } from "@/components/dashboard/action-notice";
import { DragPreview, dragPreviewContent, type DragPreviewContent } from "@/components/dashboard/drag-preview";
import { useTranslation } from "@/hooks/use-translation";
import { pointerCollision } from "@/lib/drag-collision";
import { isDragData, type DragData } from "@/lib/drag-data";
import { createDropAnimation, previewWidth, snapPreviewToPointer, type DropOutcome } from "@/lib/drag-overlay";
import {
  DashboardMouseSensor,
  DashboardTouchSensor,
  MOUSE_DRAG_CONSTRAINT,
  TOUCH_DRAG_CONSTRAINT,
} from "@/lib/drag-sensors";
import { executeDrop } from "@/lib/drop-execution";
import { isContentCollectionDropId, parseCollectionDropId } from "@/lib/drop-ids";
import { decideDrop, type DropDecision, type DropSnapshot } from "@/lib/drop-policy";
import { translateMessage } from "@/lib/message-ref";
import { useActionNoticeStore } from "@/store/action-notice-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useDragFeedbackStore } from "@/store/drag-feedback-store";
import { useGroupsStore } from "@/store/groups-store";
import { useSelectionStore } from "@/store/selection-store";
import { useTabsStore } from "@/store/tabs-store";
import { useWorkspaceStore } from "@/store/workspace-store";

interface TabsDndContextValue {
  activeData: DragData | null;
  /**
   * The collection whose shelf is highlighted: the one under the pointer in
   * the content list, while releasing there would change data. A shelf is
   * several drop targets (its header and each row), so they share this value
   * to light up as one band.
   */
  overCollectionId: string | null;
  /** The drop target under the pointer while releasing there would change data. Only it is highlighted. */
  highlightedDropId: string | null;
}

const TabsDndCtx = React.createContext<TabsDndContextValue>({
  activeData: null,
  overCollectionId: null,
  highlightedDropId: null,
});

export function useTabsDndContext() {
  return React.useContext(TabsDndCtx);
}

/** The drag in progress, as it was when it started. */
interface ActiveDrag {
  data: DragData;
  /** The bookmarks the drag carries; empty for a tab or a tab group. */
  bookmarkIds: string[];
  /** It started on a selected card, so it carries the selection; a successful drop clears the selection. */
  fromSelection: boolean;
  preview: DragPreviewContent;
  previewWidth: number;
}

const OVERLAY_MODIFIERS: Modifiers = [snapPreviewToPointer];

/**
 * Whether dnd-kit may auto-scroll this container during a drag. It scrolls the
 * containers around the drop target under the pointer, or around the drag
 * source when there is none, and compares only the pointer's height with
 * theirs. The right rail has no drop targets and its tabs cannot be reordered,
 * so a rail tab dragged over the top bar, the toolbar or the bottom of the
 * window must not scroll the rail's list.
 */
export function canAutoScroll(element: Element): boolean {
  return element.closest("[data-tabs-rail]") === null;
}

/** Only `canScroll` is set, so every other auto-scroll default stays; module level keeps the reference stable. */
const AUTO_SCROLL: AutoScrollOptions = { canScroll: canAutoScroll };

/** Everything the drop policy reads, as it is now. */
function currentSnapshot(): DropSnapshot {
  const workspace = useWorkspaceStore.getState();
  const tabs = useTabsStore.getState();
  return {
    bookmarks: useBookmarksStore.getState().bookmarks,
    activeWorkspaceId: workspace.activeWorkspaceId,
    workspaces: workspace.workspaces,
    collections: workspace.collections,
    savedGroups: useGroupsStore.getState().groups,
    tabGroupTitles: new Map(tabs.tabGroups.map((group) => [group.id, tabs.fullTitles[group.id] ?? group.title])),
  };
}

function dropIdOf(id: UniqueIdentifier | undefined): string | null {
  return id === undefined ? null : String(id);
}

/** The bookmarks a drag carries: the card's own, or the whole selection when it started on a selected card. */
function carriedBookmarkIds(data: DragData): string[] {
  if (data.type !== "bookmark") {
    return [];
  }
  const ids = data.getDragIds?.() ?? [];
  return ids.length > 0 ? [...ids] : [data.bookmarkId];
}

/**
 * The one drag-and-drop context of the dashboard. Every drag goes through the
 * drop policy: while the pointer moves between targets it decides the label
 * and the highlight, and on release it decides again with fresh data and the
 * result is carried out, reported and, where possible, made undoable.
 */
export function TabsDndProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const showNotice = useActionNoticeStore((s) => s.show);
  const [drag, setDrag] = React.useState<ActiveDrag | null>(null);
  const [decision, setDecision] = React.useState<DropDecision | null>(null);
  const [overDropId, setOverDropId] = React.useState<string | null>(null);
  // Handlers and the drop animation read these synchronously, before React re-renders.
  const dragRef = React.useRef<ActiveDrag | null>(null);
  const outcomeRef = React.useRef<DropOutcome>("returned");

  const sensors = useSensors(
    useSensor(DashboardMouseSensor, { activationConstraint: MOUSE_DRAG_CONSTRAINT }),
    useSensor(DashboardTouchSensor, { activationConstraint: TOUCH_DRAG_CONSTRAINT }),
  );

  const dropAnimation = React.useMemo(() => createDropAnimation(() => outcomeRef.current), []);

  const finishDrag = () => {
    dragRef.current = null;
    setDrag(null);
    setDecision(null);
    setOverDropId(null);
    useDragFeedbackStore.getState().endDrag();
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current;
    if (!isDragData(data)) {
      return;
    }
    const bookmarkIds = carriedBookmarkIds(data);
    const next: ActiveDrag = {
      data,
      bookmarkIds,
      fromSelection: data.type === "bookmark" && useSelectionStore.getState().selectedIds.has(data.bookmarkId),
      preview: dragPreviewContent(data, t),
      previewWidth: previewWidth(event.active.rect.current.initial?.width ?? 0),
    };
    dragRef.current = next;
    outcomeRef.current = "returned";
    setDrag(next);
    setDecision(decideDrop(data, bookmarkIds, null, currentSnapshot()));
    setOverDropId(null);
    useDragFeedbackStore.getState().startDrag(bookmarkIds, data.type === "bookmark" ? data.bookmarkId : null);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const current = dragRef.current;
    if (!current) {
      return;
    }
    const dropId = dropIdOf(event.over?.id);
    const next = decideDrop(current.data, current.bookmarkIds, dropId, currentSnapshot());
    outcomeRef.current = next.executable ? "landed" : "returned";
    setDecision(next);
    setOverDropId(dropId);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const current = dragRef.current;
    finishDrag();
    if (!current) {
      return;
    }
    // Decide again: the library may have changed since the pointer reached the target.
    const final = decideDrop(current.data, current.bookmarkIds, dropIdOf(event.over?.id), currentSnapshot());
    outcomeRef.current = final.executable ? "landed" : "returned";
    const result = executeDrop(final.action, t);
    if (result.notice) {
      showNotice(result.notice);
    }
    if (result.landedIds.length > 0) {
      useDragFeedbackStore.getState().markLanded(result.landedIds, result.landedCollectionId);
    }
    if (result.changed && current.fromSelection) {
      useSelectionStore.getState().clear();
    }
  };

  const handleDragCancel = () => {
    outcomeRef.current = "returned";
    finishDrag();
  };

  // Screen readers hear the same label the pointer shows; the notice reports the result.
  const announcements = React.useMemo<Announcements>(() => ({
    onDragStart({ active }) {
      const data = active.data.current;
      if (!isDragData(data)) {
        return undefined;
      }
      const count = dragRef.current?.bookmarkIds.length ?? carriedBookmarkIds(data).length;
      return count > 1
        ? t("dragAnnounce_picked_other", [String(count)])
        : t("dragAnnounce_picked_one", [dragPreviewContent(data, t).title]);
    },
    onDragOver({ active, over }) {
      const data = active.data.current;
      if (!isDragData(data)) {
        return undefined;
      }
      const bookmarkIds = dragRef.current?.bookmarkIds ?? carriedBookmarkIds(data);
      return translateMessage(t, decideDrop(data, bookmarkIds, dropIdOf(over?.id), currentSnapshot()).label);
    },
    onDragEnd() {
      return undefined;
    },
    onDragCancel() {
      return t("dragAnnounce_cancelled");
    },
  }), [t]);

  // The text every draggable's aria-describedby points to. dnd-kit's own is English and describes dragging with the
  // keyboard, which the dashboard does not offer: a drag starts with the mouse or a held touch, and Escape cancels it.
  const screenReaderInstructions = React.useMemo<ScreenReaderInstructions>(
    () => ({ draggable: t("dragAnnounce_instructions") }),
    [t],
  );

  const highlightedDropId = decision?.executable ? overDropId : null;
  const overCollectionId = highlightedDropId !== null && isContentCollectionDropId(highlightedDropId)
    ? parseCollectionDropId(highlightedDropId)
    : null;
  const activeData = drag?.data ?? null;
  const contextValue = React.useMemo(
    () => ({ activeData, overCollectionId, highlightedDropId }),
    [activeData, overCollectionId, highlightedDropId],
  );

  return (
    <TabsDndCtx.Provider value={contextValue}>
      <DndContext
        sensors={sensors}
        autoScroll={AUTO_SCROLL}
        collisionDetection={pointerCollision}
        accessibility={{ announcements, screenReaderInstructions }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <ActionNotice />
        {children}
        <DragOverlay dropAnimation={dropAnimation} modifiers={OVERLAY_MODIFIERS}>
          {drag && (
            <DragPreview
              content={drag.preview}
              count={drag.data.type === "bookmark" ? drag.bookmarkIds.length : 1}
              label={decision ? translateMessage(t, decision.label) : ""}
              executable={decision?.executable ?? false}
              width={drag.previewWidth}
            />
          )}
        </DragOverlay>
      </DndContext>
    </TabsDndCtx.Provider>
  );
}
