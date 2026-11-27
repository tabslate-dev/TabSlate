import type { Bookmark, Collection, Tag } from "@/lib/types";

/**
 * Why a file failed validation, one code per message the import dialog can show. The validators return the code and
 * the dialog turns it into text in the interface language, so no copy lives here.
 */
export type ImportValidationErrorCode =
  | "chrome_file_too_large"
  | "chrome_not_html"
  | "chrome_not_export"
  | "chrome_no_bookmarks"
  | "toby_file_too_large"
  | "toby_unrecognized_format"
  | "toby_not_export"
  | "toby_unsupported_version"
  | "toby_no_collections";

export interface ValidationResult {
  valid: boolean;
  error?: ImportValidationErrorCode;
  preview?: { collections: number; bookmarks: number };
}

export interface ImportTagOptions {
  enabled: boolean;
  rootName: string;
  existingTags: readonly Tag[];
  availableTags: number; // -1 means unlimited
  untitledLabel?: string;
}

export interface ImportPlan {
  collections: Omit<Collection, "seq">[];
  bookmarks: Omit<Bookmark, "seq">[];
  tags: Omit<Tag, "seq">[];
  duplicatesSkipped: number;
  rejectedUrls: string[];
  provenance?: {
    rootTagId?: string;
    mode: "full" | "root-only" | "none";
    requestedTagCount: number;
  };
}

export type ImportCommitResult =
  | {
      ok: true;
      collectionsCreated: number;
      bookmarksImported: number;
      tagsCreated: number;
      rootTagId?: string;
    }
  | {
      ok: false;
      error: "quota" | "target_unavailable" | "stale_plan" | "storage";
    };
