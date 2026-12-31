import { generateId } from "@/lib/id";
import { addImportTags, normalizeImportSegment } from "@/lib/import-tags";
import type { ImportPlan, ImportTagOptions, ValidationResult } from "@/lib/import-types";
import { MAX_TAG_NAME_LENGTH, normalizeTagName } from "@/lib/tag-name";
import type { Bookmark, Collection, Tag } from "@/lib/types";

const SAFE_SCHEMES = new Set(["http:", "https:", "ftp:", "ftps:"]);
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_URL_LENGTH = 2048;
const MAX_TITLE_LENGTH = 500;
const MAX_DESCRIPTION_LENGTH = 2000;
const DEFAULT_TAG_COLOR = "bg-blue-500/10 text-blue-500";

function truncateWithSuffix(baseName: string, suffix?: number): string {
  if (suffix === undefined) {
    return Array.from(baseName).slice(0, MAX_TAG_NAME_LENGTH).join("");
  }
  const ending = ` (${suffix})`;
  return Array.from(baseName).slice(0, MAX_TAG_NAME_LENGTH - Array.from(ending).length).join("") + ending;
}

interface TobyCard {
  title?: string;
  url?: string;
  customTitle?: string;
  customDescription?: string;
}

interface TobyList {
  title?: string;
  cards?: TobyCard[];
  labels?: string[];
}

export interface TobyImport {
  version: number;
  lists: TobyList[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  return value.trim();
}

function parseTobyCard(raw: unknown): TobyCard {
  if (!isRecord(raw)) {
    return {};
  }

  return {
    title: asTrimmedString(raw.title),
    url: asTrimmedString(raw.url),
    customTitle: asTrimmedString(raw.customTitle),
    customDescription: asTrimmedString(raw.customDescription),
  };
}

function parseTobyList(raw: unknown): TobyList {
  if (!isRecord(raw)) {
    return {};
  }

  const cards = Array.isArray(raw.cards) ? raw.cards.map(parseTobyCard) : undefined;
  const labels = Array.isArray(raw.labels)
    ? raw.labels
      .filter((label): label is string => typeof label === "string")
      .map((label) => label.trim())
      .filter((label) => label.length > 0)
    : undefined;

  return {
    title: asTrimmedString(raw.title),
    cards,
    labels,
  };
}

function parseTobyV4List(raw: unknown, labels: Record<string, unknown>): TobyList | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (raw.cards !== undefined && (!Array.isArray(raw.cards) || !raw.cards.every(isRecord))) {
    return null;
  }
  if (raw.labels !== undefined && (!Array.isArray(raw.labels) || raw.labels.some(label => typeof label !== "string"))) {
    return null;
  }

  const ids = raw.labelIds === undefined ? [] : raw.labelIds;
  if (!Array.isArray(ids)) {
    return null;
  }

  const list = parseTobyList(raw);
  for (const id of ids) {
    // An unresolved reference would silently lose a tag on every bookmark in this list.
    if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(labels, id)) {
      return null;
    }
    const label = labels[id];
    const name = asTrimmedString(isRecord(label) ? label.name : label);
    if (!name) {
      return null;
    }
    (list.labels ??= []).push(name);
  }
  return list;
}

function isSafeUrl(url: string): boolean {
  if (url.length > MAX_URL_LENGTH) {
    return false;
  }

  try {
    return SAFE_SCHEMES.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

function truncate(value: string, maxLength: number): string {
  return value.slice(0, maxLength);
}

export function parseTobyJSON(raw: unknown): TobyImport | null {
  if (!isRecord(raw)) {
    return null;
  }

  if (raw.version === 3 && Array.isArray(raw.lists)) {
    return { version: 3, lists: raw.lists.map(parseTobyList) };
  }

  if (raw.version !== 4 || !Array.isArray(raw.groups)) {
    return null;
  }

  const labels = raw.labels === undefined ? {} : raw.labels;
  if (!isRecord(labels)) {
    return null;
  }

  const lists: TobyList[] = [];
  for (const group of raw.groups) {
    if (!isRecord(group) || !Array.isArray(group.lists)) {
      return null;
    }
    for (const rawList of group.lists) {
      const list = parseTobyV4List(rawList, labels);
      if (!list) {
        return null;
      }
      lists.push(list);
    }
  }

  return { version: 4, lists };
}

export async function validateTobyFile(file: File): Promise<ValidationResult> {
  if (file.size > MAX_FILE_SIZE) {
    return { valid: false, error: "toby_file_too_large" };
  }

  if (!file.name.toLowerCase().endsWith(".json")) {
    return { valid: false, error: "toby_unrecognized_format" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { valid: false, error: "toby_not_export" };
  }

  if (!isRecord(parsed) || !("version" in parsed) || (!("lists" in parsed) && !("groups" in parsed))) {
    return { valid: false, error: "toby_unrecognized_format" };
  }

  if (parsed.version !== 3 && parsed.version !== 4) {
    return { valid: false, error: "toby_unsupported_version" };
  }

  const toby = parseTobyJSON(parsed);
  if (!toby) {
    return { valid: false, error: "toby_unrecognized_format" };
  }

  const nonEmptyLists = toby.lists.filter((list) => (list.cards?.length ?? 0) > 0);
  if (nonEmptyLists.length === 0) {
    return { valid: false, error: "toby_no_collections" };
  }

  const bookmarkCount = nonEmptyLists.reduce((count, list) => count + (list.cards?.length ?? 0), 0);

  return {
    valid: true,
    preview: {
      collections: nonEmptyLists.length,
      bookmarks: bookmarkCount,
    },
  };
}

export function buildTobyImportPlan(
  toby: TobyImport | null,
  workspaceId: string,
  existingBookmarkUrls: Set<string>,
  existingTags: readonly Pick<Tag, "id" | "name" | "parentId">[],
  skipDuplicates: boolean,
  startPosition = 0,
  tagOptions?: ImportTagOptions,
): ImportPlan {
  if (!toby) {
    return {
      collections: [],
      bookmarks: [],
      tags: [],
      duplicatesSkipped: 0,
      rejectedUrls: [],
    };
  }

  const reusableTopLevelTags = new Map<string, string>();
  const allUsedTopLevelNames = new Set<string>();

  for (const existingTag of existingTags) {
    if (existingTag.parentId === undefined) {
      const normalizedName = normalizeTagName(existingTag.name);
      if (normalizedName.length > 0) {
        if (!reusableTopLevelTags.has(normalizedName)) {
          reusableTopLevelTags.set(normalizedName, existingTag.id);
        }
        allUsedTopLevelNames.add(normalizedName);
      }
    }
  }

  const createdMandatoryTagIds = new Map<string, string>();
  const untitledLabel = tagOptions?.untitledLabel ?? "Untitled";
  const collections: Omit<Collection, "seq">[] = [];
  const bookmarks: Omit<Bookmark, "seq">[] = [];
  const tags: Omit<Tag, "seq">[] = [];
  const rejectedUrls: string[] = [];
  const seenUrls = new Set(existingBookmarkUrls);
  const createdAt = new Date().toISOString();
  let duplicatesSkipped = 0;
  let position = startPosition;

  for (const list of toby.lists) {
    const cards = list.cards ?? [];
    if (cards.length === 0) {
      continue;
    }

    const tagIds: string[] = [];
    const seenLabels = new Set<string>();
    for (const label of list.labels ?? []) {
      const trimmed = label.trim();
      const literalKey = normalizeTagName(trimmed);

      // Check existing literal top-level tags first (including legacy /)
      const existingTagId = trimmed.length > 0 ? reusableTopLevelTags.get(literalKey) : undefined;
      if (existingTagId) {
        if (!seenLabels.has(existingTagId)) {
          seenLabels.add(existingTagId);
          tagIds.push(existingTagId);
        }
        continue;
      }

      // Normalize missing label
      const base = normalizeImportSegment(trimmed, untitledLabel);
      const normalizedLabel = normalizeTagName(base);
      if (seenLabels.has(normalizedLabel)) {
        continue;
      }

      seenLabels.add(normalizedLabel);

      const alreadyCreatedTagId = createdMandatoryTagIds.get(normalizedLabel);
      if (alreadyCreatedTagId) {
        tagIds.push(alreadyCreatedTagId);
        continue;
      }

      let candidate = truncateWithSuffix(base);
      let suffix = 2;
      while (allUsedTopLevelNames.has(normalizeTagName(candidate))) {
        candidate = truncateWithSuffix(base, suffix++);
      }
      allUsedTopLevelNames.add(normalizeTagName(candidate));

      const tagId = generateId();
      createdMandatoryTagIds.set(normalizedLabel, tagId);
      tags.push({
        id: tagId,
        name: candidate,
        color: DEFAULT_TAG_COLOR,
        parentId: undefined,
      });
      tagIds.push(tagId);
    }

    const collectionId = generateId();
    collections.push({
      id: collectionId,
      workspaceId,
      name: truncate(list.title || untitledLabel, MAX_TITLE_LENGTH),
      icon: "",
      position,
    });
    position++;

    for (const card of cards) {
      const url = card.url?.trim() ?? "";
      if (!isSafeUrl(url)) {
        if (url.length > 0) {
          rejectedUrls.push(url);
        }
        continue;
      }

      if (skipDuplicates && seenUrls.has(url)) {
        duplicatesSkipped++;
        continue;
      }

      if (skipDuplicates) {
        seenUrls.add(url);
      }

      const title = card.customTitle || card.title || url;
      bookmarks.push({
        id: generateId(),
        title: truncate(title, MAX_TITLE_LENGTH),
        url,
        description: truncate(card.customDescription ?? "", MAX_DESCRIPTION_LENGTH),
        favicon: "",
        collectionId,
        tags: [...tagIds],
        createdAt,
        isFavorite: false,
      });
    }
  }

  const basePlan: ImportPlan = {
    collections,
    bookmarks,
    tags,
    duplicatesSkipped,
    rejectedUrls,
  };

  if (!tagOptions || !tagOptions.enabled) {
    return basePlan;
  }

  const mandatoryCount = tags.length;
  if (tagOptions.availableTags !== -1 && mandatoryCount > tagOptions.availableTags) {
    return {
      ...basePlan,
      provenance: {
        mode: "none",
        requestedTagCount: 1,
      },
    };
  }

  const remainingAvailable = tagOptions.availableTags === -1 ? -1 : tagOptions.availableTags - mandatoryCount;
  const pathsByBookmarkId = new Map<string, readonly string[]>();
  return addImportTags(basePlan, "toby", pathsByBookmarkId, {
    ...tagOptions,
    availableTags: remainingAvailable,
  });
}
