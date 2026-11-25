import * as React from "react";
import { coverHost } from "@/components/dashboard/bookmark-cover";
import { BookmarkMenuItems } from "@/components/dashboard/shared/bookmark-menu-items";
import type { MenuPrimitives } from "@/components/dashboard/shared/menu-primitives";
import { useTagTree } from "@/hooks/use-tag-tree";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { openInNewTab, smartOpenUrl } from "@/lib/chrome/tabs";
import { displayTagPath } from "@/lib/tag-tree";
import type { Bookmark, Tag } from "@/lib/types";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useCardDragState, useCardSelection, type CardDragState, type CardSelection } from "./card-state";

const EMPTY_TAGS: readonly Tag[] = [];
const EMPTY_PATH_MAP: ReadonlyMap<string, string> = new Map();
const COPIED_NOTICE_MS = 1500;

export interface BookmarkCardModel extends CardSelection, CardDragState {
  tags: readonly Tag[];
  pathByTagId: ReadonlyMap<string, string>;
  /** Tags currently used as filters. */
  selectedTagIds: readonly string[];
  /** The address without "www.", or the whole address when it does not parse. */
  host: string;
  notes: string;
  copied: boolean;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  handleCardClick: (event: React.MouseEvent) => void;
  handleToggleFavorite: () => void;
  handleCopyUrl: () => void;
  handleTagClick: (tagId: string) => void;
  renderMenuItems: (menu: MenuPrimitives) => React.ReactNode;
}

/** Everything the three card variants share: selection, tags, actions and the menu. */
export function useBookmarkCard(bookmark: Bookmark): BookmarkCardModel {
  const toggleFavorite = useBookmarksStore((s) => s.toggleFavorite);
  const archiveBookmark = useBookmarksStore((s) => s.archiveBookmark);
  const trashBookmark = useBookmarksStore((s) => s.trashBookmark);
  const selectedTagIds = useBookmarksStore((s) => s.selectedTags);
  const toggleTag = useBookmarksStore((s) => s.toggleTag);
  const selection = useCardSelection(bookmark.id);
  const dragState = useCardDragState(bookmark.id);
  const { selectOnClick } = selection;

  const tree = useTagTree();
  const tags = React.useMemo(
    () =>
      bookmark.tags.length === 0
        ? EMPTY_TAGS
        : bookmark.tags.flatMap((id) => {
            const tag = tree.tagsById.get(id);
            return tag ? [tag] : [];
          }),
    [tree.tagsById, bookmark.tags],
  );
  const pathByTagId = React.useMemo(() => {
    if (tags.length === 0) {
      return EMPTY_PATH_MAP;
    }
    const map = new Map<string, string>();
    for (const tag of tags) {
      map.set(tag.id, displayTagPath(tree, tag.id));
    }
    return map;
  }, [tree, tags]);

  const host = React.useMemo(() => coverHost(bookmark.url) || bookmark.url, [bookmark.url]);
  const [copied, setCopied] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);

  const handleSmartOpen = React.useCallback(() => smartOpenUrl(bookmark.url), [bookmark.url]);
  const handleNewTabOpen = React.useCallback(() => openInNewTab(bookmark.url), [bookmark.url]);
  const handleEdit = React.useCallback(() => openBookmarkDialog({ bookmarkId: bookmark.id }), [bookmark.id]);
  const handleAddTags = React.useCallback(
    () => openBookmarkDialog({ bookmarkId: bookmark.id, focus: "tags" }),
    [bookmark.id],
  );
  const handleMoveTo = React.useCallback(
    () => openBookmarkDialog({ bookmarkId: bookmark.id, focus: "collection" }),
    [bookmark.id],
  );
  const handleArchive = React.useCallback(() => archiveBookmark(bookmark.id), [archiveBookmark, bookmark.id]);
  const handleDelete = React.useCallback(() => trashBookmark(bookmark.id), [trashBookmark, bookmark.id]);

  const handleCardClick = React.useCallback((event: React.MouseEvent) => {
    if (selectOnClick(event)) {
      return;
    }
    void handleSmartOpen();
  }, [selectOnClick, handleSmartOpen]);

  const handleToggleFavorite = React.useCallback(() => toggleFavorite(bookmark.id), [toggleFavorite, bookmark.id]);

  const handleCopyUrl = React.useCallback(() => {
    void navigator.clipboard.writeText(bookmark.url);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_NOTICE_MS);
  }, [bookmark.url]);

  const renderMenuItems = React.useCallback((menu: MenuPrimitives) => (
    <BookmarkMenuItems
      menu={menu}
      onOpenSmart={handleSmartOpen}
      onOpenNewTab={handleNewTabOpen}
      onEdit={handleEdit}
      onAddTags={handleAddTags}
      onMoveTo={handleMoveTo}
      onArchive={handleArchive}
      onDelete={handleDelete}
    />
  ), [handleSmartOpen, handleNewTabOpen, handleEdit, handleAddTags, handleMoveTo, handleArchive, handleDelete]);

  return {
    ...selection,
    ...dragState,
    tags,
    pathByTagId,
    selectedTagIds,
    host,
    notes: bookmark.notes ?? "",
    copied,
    menuOpen,
    setMenuOpen,
    handleCardClick,
    handleToggleFavorite,
    handleCopyUrl,
    handleTagClick: toggleTag,
    renderMenuItems,
  };
}
