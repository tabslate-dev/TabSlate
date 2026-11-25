# Web Snapshots in the Extension Implementation Plan (Sub-project C2-4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the server's web snapshots in the TabSlate extension. The extension:
- syncs the snapshot rows and the server's snapshot capability;
- marks cards that have a snapshot or a link that may be gone, and uses the snapshot's cover copy on large cards;
- saves and updates snapshots and full-page archives from the bookmark menus and the bulk bar;
- shows snapshots in a viewer page inside the new tab app;
- adds a "Web snapshots" settings section, a "Possibly broken" filter, and snapshot snippets in search results.

**Architecture:**
- **Data.**
  - `lib/api.ts` gains the snapshot wire types and endpoints.
  - `lib/snapshots.ts` holds the extension's `Snapshot` type and pure helpers.
  - IndexedDB moves to v4 with two stores keyed by bookmark ID.
  - `store/snapshots-store.ts` keeps the rows, the capability flag, the snapshot actions, and a notice. It is merged in the pull, after bookmarks and before the checkpoint writes `localSeq`.
- **Interface.** Everything new lives in `components/dashboard/snapshot/`: card icons, menu items, a notice, the viewer page and its views, the viewer's menu, and the settings section. Existing components only mount them.
- **Viewer.** It is the route `#/snapshot/:bookmarkId` inside the new tab app. Third-party HTML only ever renders in sandboxed iframes without scripts.

**Tech Stack:** TypeScript (strict), React 19, React Router 7 (`HashRouter`), Zustand 5, WXT, Tailwind CSS 4, shadcn/Radix, lucide-react, Bun test with happy-dom.

**Spec:** `docs/superpowers/specs/2026-10-21-web-snapshots-design.md`. This plan covers:
- section 5's extension data and sync;
- section 6;
- section 7's extension side (search snippets);
- section 9 as it applies to the extension;
- section 11's extension side (`isPossiblyBroken`, the filter, the card icon);
- the extension items of the Testing section, and Accessibility and Internationalization.

It is plan 4 of 5 for C2:
1. C2-1 capture core (server).
2. C2-2 server snapshot service.
3. C2-3 Cloud.
4. C2-4 extension (this plan).
5. C2-5 browser capture: the popup option, the "Always snapshot from the page" switch, SingleFile, and the uploader. This plan only creates the `pending-snapshot-uploads` store, in the v4 upgrade.

## Global Constraints

- **Repository and base.**
  - All code is in `/Users/lieutenant/Documents/github/TabSlate`.
  - Start only after the dashboard content-and-interaction work (`docs/superpowers/plans/2026-10-23-dashboard-content-and-interaction.md`, branch `codex/dashboard-content-and-interaction`) is merged into `main`. It rewrote the cards, the header, the library view, and `App.tsx`, which this plan extends.
  - Create the branch `feat/web-snapshots` from `main`. Do not push, open pull requests, or use git worktrees.
  - The Replace blocks below were written against commit `bd5422a` of that work. Its later drag-and-drop changes (`8794744`, `ffcf406`, and work still in progress) add only a few lines near these spots, such as `data-dashboard-drop-blocker` attributes. If a Replace block's old text differs, make the same change to the code as it is now; the tests stay exactly as written.
- **Commits.**
  - Other sessions use this checkout, so stage files by path: `git add <paths>`, then `git commit -m "…" -- <paths>`. Never `git add -A`.
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Dependencies.** None are added. Use Bun only.
- **Code rules (CLAUDE.md).**
  - Strict TypeScript: no `any`, avoid `as` and `!`, braces on every `if`, `interface` for object shapes.
  - Named exports for components; event handlers named `handle…`.
  - Fine-grained Zustand selectors; derived lists in `useMemo`, never in a selector.
  - Every new string goes through `useTranslation` and into both `public/_locales/en/messages.json` and `public/_locales/zh_CN/messages.json`, with `[component]_[description]` keys.
- **Checks.**
  - Each task runs its own tests with `bun test <files>` and the type check with `bun run compile`.
  - Task 11 runs everything: `bun test`, `bun run compile`, `bun run build`, and `bun run build:firefox`. At `bd5422a`, `bun test` reported 900 pass and 0 fail.
- **Spec values, copied exactly:**
  - One `POST /snapshots` carries at most 100 bookmarks. The bulk bar "sends batches of 100 and then shows 'Queued N, skipped M'".
  - A card shows the camera icon only for a `ready` snapshot: "Queued and failed snapshots show no icon".
  - A large card's cover is "the snapshot's cover copy first, then C1's `og:image` URL, then the placeholder".
  - The viewer is `#/snapshot/:bookmarkId` and keeps the selected view in `?view=`. "The default is Reader, or Screenshot when there is no reader version".
  - Reader: "an `<iframe sandbox srcdoc>` that allows popups but not scripts", a reading width of about 720 px, the dark theme, links in new tabs, and images that fail to load hidden.
  - Full-page archive: `<iframe sandbox="">`. PDF: a plain `<iframe>`. Screenshot and image files: `<img>`.
  - "A file that returns 404 … triggers one pull and one retry with the new URL."
  - Possibly broken: `dns_error`, `connect_error`, or `http_error` with 404 or 410. Timeouts, 5xx responses, and TLS errors do not count.
  - `403 quota_exceeded` shows `QuotaAlert`: "Snapshot storage is full", or "Your plan doesn't include web snapshots" when the plan's limit is 0. `429` shows a "too many requests" notice.
  - IndexedDB v4 has `bookmark-snapshots` and `pending-snapshot-uploads`, keyed by bookmark ID. Logout clears both with the rest of the database (`clearDB` deletes it).
  - The snapshots store "is never imported by the popup or the background".
- **Server contract (C2-2).**
  - `GET /sync/pull` returns `entities.snapshots` and `capabilities.snapshots`. A row is `{bookmark_id, status, kind, captured_at, title, excerpt, size, cover_url, screenshot_url, reader_url, file_url, archive_url, archive_status, archive_at, archive_error, failure_reason, failure_status, failed_at, pending, archive_pending, seq}`.
    - Times are Unix ms.
    - File URLs are `/snapshot-assets/<id>?sig=<hex>`, relative to the server URL, and empty when there is no file.
    - `status` is `queued`, `ready`, `failed`, `unsupported`, or `deleted`.
  - `POST /snapshots` takes `{"bookmark_ids": [...]}` and answers `200 {"queued": [...], "skipped": [{"bookmark_id", "reason"}]}`. Skip reasons are `not_found`, `too_soon`, `unsupported`, and `daily_limit`.
  - `POST /snapshots/:id/archive` answers `202`, `404`, `409` (`code: no_snapshot` or `already_queued`), `403` (`code: quota_exceeded`), or `429` (`code: daily_limit`).
  - `DELETE /snapshots/:id` and `DELETE /snapshots/:id/archive` answer `204` or `404`.
  - `GET` and `PUT /snapshots/settings` use `{"auto": bool}`.
  - Errors are `{"error": "...", "code": "..."}`. Every snapshot endpoint answers `503` while snapshots are off.
  - `GET /api/plan` adds `limits.max_snapshot_storage_mb` (-1 unlimited, 0 none) and `snapshot_storage_bytes`.
  - `GET /search` results add `snippet` for bookmarks that matched only in snapshot text.
  - The server's CORS settings allow extension origins on every route, `/snapshot-assets` included.

## Notes on the Spec

1. **Actions in the store.** The spec lists "API calls" under `lib/snapshots.ts`. Here the endpoint functions are in `lib/api.ts` with the other endpoints. The actions that use them (credentials, refreshing an expired token once, quota alerts, notices) are in `store/snapshots-store.ts`, the way `auth-store` and `plan-store` call the API. `lib/snapshots.ts` stays free of store imports, so cards and pure helpers can use it without loading stores.
2. **"When a snapshot exists"** means a `ready` row:
   - The camera icon and "View snapshot" appear only for a `ready` row.
   - The menu says "Update snapshot" for a `ready` row and "Save snapshot" otherwise.
   - For a possibly broken bookmark without a snapshot, "Save snapshot" checks the link again; section 11 calls it "Update snapshot".
   - The viewer still explains every state, for links and search results that open it.
3. **The capability is remembered.**
   - `capabilities.snapshots` is stored in `kv["snapshots-supported"]`, so icons and covers do not wait for the first pull.
   - A pull from a server without snapshots turns it off.
   - So does Firefox without the account data consent, because snapshot files load from the sync server under that consent (section 9).
   - Entry points also require a verified user, so guests and unverified users see none.
4. **A full pull replaces the rows.** It carries every row the server has, so local rows it lacks are dropped. That covers rows the server removed physically (workspace purges), which never send a `deleted` row.
5. **Pull order.** `orchestrateWorkspacePull` gains an optional `mergeSnapshots` step after `mergeBookmarks`. That places it before `commitCheckpoint`, which writes `localSeq`. Rows of bookmarks the pull permanently deleted (`is_trashed = 2` or `deleted_at`) are dropped in the same merge.
6. **Notices.** Snapshot actions report through one `SnapshotNotice`, mounted next to `QuotaAlert`. The bulk bar keeps its own `BulkNotice` for "Queued N, skipped M". `quota_exceeded` shows only the quota alert, so the two notices never overlap.
7. **Unsupported links.** C2-2 stores only the reason `unsupported`, not the content type. The viewer therefore explains it in general terms ("for example, a video, an audio file, or a download") instead of naming the file type.
8. **Failed reader images.** The reader frame allows neither scripts nor `allow-same-origin` ("Third-party HTML never runs in the extension's origin"), so the extension cannot watch image errors. Images without alt text get `alt=""`, so a failed one renders nothing; images with alt text show that text, which is their accessible fallback.
9. **Iframes cannot report a 404.** Before showing a file in an `<iframe>` or `<img>`, the viewer requests it and reads only the status. The reader version is requested in full anyway.
10. **Reader base URL.** Pull rows do not carry the final URL, so relative links and images in the reader version resolve against the bookmark's URL.
11. **Cards show both icons** when a ready snapshot's last update found the page possibly broken: the camera and the warning, which both open the viewer.
12. **Progress.** "Snapshots: N of M bookmarks" counts what the backfill covers: active `http(s)` bookmarks in active collections of active workspaces (M), and those with a ready snapshot (N).
13. **Settings placement.** The "Web snapshots" section goes in the General tab, under the preference-sync switch. Only deleting a snapshot is confirmed, as the spec says; deleting just the archive is not.
14. **Plan limit keys.** Adding the optional `max_snapshot_storage_mb` to `PlanLimits` breaks two lookups typed as `keyof PlanLimits`. The new `ItemLimitKey` type names the count limits they use.
15. **`pending-snapshot-uploads`** is created in the v4 upgrade, as the spec says, so C2-5 needs no v5. Nothing reads it until C2-5.

## How This Plan Was Checked

- **Tasks 1–5** were implemented in a scratch copy of `bd5422a`. Each task's tests failed before its code and passed after it, and the full suite then passed (963 tests).
- **Tasks 6–11** were not run. Their edits were applied in order to a copy of the code, and the result passes `bun run compile`.
- If one of their tests fails for a reason other than the missing feature, fix the test and keep the behavior it checks.

## File Structure

New:
- `lib/snapshots.ts`: the `Snapshot` type, `fromServerSnapshot`, `hasSnapshot`, `isPossiblyBroken`, `possiblyBrokenIds`, view and URL helpers, `openSnapshotViewer`, `formatSnapshotSize`, and `snapshotProgress`.
- `lib/snapshot-reader.ts`: `buildReaderDocument`, the reader frame's `srcdoc`.
- `store/snapshots-store.ts`: rows, `supported`, `notice`, hydrate and merge, and the actions.
- `hooks/use-snapshots-enabled.ts`: whether entry points show.
- `components/dashboard/snapshot/`:
  - `snapshot-notice.tsx`, `snapshot-badges.tsx`, `snapshot-menu-items.tsx`;
  - `snapshot-views.tsx`: `SnapshotFileView`;
  - `snapshot-viewer.tsx`: the route;
  - `snapshot-viewer-menu.tsx`, `snapshot-settings.tsx`.
- Tests:
  - `test/helpers/snapshot-fixtures.ts`;
  - `test/snapshot-api.test.ts`, `test/snapshots.test.ts`, `test/idb-snapshot-stores.test.ts`;
  - `test/snapshots-store.test.ts`, `test/snapshot-actions.test.ts`, `test/snapshot-alerts.test.tsx`;
  - `test/bookmark-card-snapshots.test.tsx`, `test/bulk-snapshots.test.tsx`, `test/possibly-broken-filter.test.tsx`;
  - `test/snapshot-reader.test.ts`, `test/snapshot-views.test.tsx`, `test/snapshot-viewer.test.tsx`, `test/snapshot-viewer-menu.test.tsx`;
  - `test/snapshot-settings.test.tsx`, `test/search-overlay-snippets.test.tsx`.

Modified:
- `lib/api.ts`, `lib/idb.ts`, `lib/guest-workspace-reconciliation.ts`, `lib/workspace-lifecycle-coordinator.ts`.
- `store/plan-store.ts`, `store/bookmarks-store.ts`.
- `entrypoints/newtab/App.tsx`.
- `components/ui/quota-alert.tsx`.
- `components/dashboard/`: `bookmark-card.tsx`, `bookmark-cover.tsx`, `shared/bookmark-menu-items.tsx`, `shared/menu-primitives.tsx`, `shared/active-filter-chips.tsx`, `archive-content.tsx`, `bulk-actions/index.tsx`, `content/index.tsx`, `header.tsx`, `settings-dialog.tsx`, `search-box.tsx`.
- `components/search/search-overlay.tsx`.
- Both `messages.json` files, `CLAUDE.md`, and `ARCHITECTURE.md`.
- Tests: `test/plan-store.test.ts`, `test/sync-pull-persistence.test.js`, `test/search-box-navigation.test.tsx`.

## Prerequisites

- The dashboard work is merged into `main` (see Global Constraints).
- Before Task 1, check `git branch --show-current` and `git status --short`. If the tree has changes you did not make, stop and ask the user.
- `bun install`, `bun run compile`, and `bun test` pass on `main` before you start. If they do not, record the failures and ask the user before going on.
- Task 11's browser checks need a TabSlate server with snapshots turned on (C2-2, or Cloud with C2-3) and a verified account on it.

---

### Task 1: Snapshot types, endpoints, and IndexedDB v4

**Files:**
- Modify: `lib/api.ts`, `lib/idb.ts`, `store/plan-store.ts`, `lib/guest-workspace-reconciliation.ts`
- Create: `lib/snapshots.ts`
- Test: `test/helpers/snapshot-fixtures.ts`, `test/snapshot-api.test.ts`, `test/snapshots.test.ts`, `test/idb-snapshot-stores.test.ts` (all new)

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - In `lib/api.ts`:
    - `ServerSnapshot` (the pull row), `SyncEntities.snapshots?: ServerSnapshot[]`, `SyncCapabilities.snapshots?: boolean`;
    - `PlanLimits.max_snapshot_storage_mb?: number`, `PlanResponse.snapshot_storage_bytes?: number`, `ItemLimitKey`;
    - `SearchBookmark.snippet?: string`;
    - `SkippedSnapshot`, `SnapshotRequestResponse`, `SnapshotSettings`, and `ApiError.code?: string`;
    - `api.requestSnapshots(baseUrl, token, ids)`, `api.requestSnapshotArchive(baseUrl, token, id)`, `api.deleteSnapshot(...)`, `api.deleteSnapshotArchive(...)`, `api.getSnapshotSettings(baseUrl, token)`, `api.updateSnapshotSettings(baseUrl, token, auto)`.
  - In `lib/snapshots.ts`:
    - the types `Snapshot`, `SnapshotStatus`, `SnapshotKind`, `SnapshotArchiveStatus`, `SnapshotView`, `SnapshotProgress`;
    - `fromServerSnapshot(row): Snapshot | null`, `hasSnapshot(s): s is Snapshot`, `isPossiblyBroken(s)`, `isSnapshotView(value)`;
    - `snapshotViewsFor(s)`, `snapshotViewUrl(s, view)`, `defaultSnapshotView(s)`, `resolveSnapshotView(s, requested)`;
    - `snapshotFileUrl(serverUrl, path)`, `snapshotDownloadUrl(url)`, `snapshotRoute(id)`, `openSnapshotViewer(id, { newTab })`;
    - `formatSnapshotSize(bytes)` and `snapshotProgress(bookmarks, collections, workspaces, snapshots)`.
  - `StoreName` gains `"bookmark-snapshots"` and `"pending-snapshot-uploads"`.
  - Test helpers for later tasks: `makeServerSnapshot(id, overrides)`, `makeSnapshot(id, overrides)`, `snapshotMap(snapshots)`.

- [ ] **Step 1: Create the branch**

```bash
cd /Users/lieutenant/Documents/github/TabSlate
git switch main
git status --short
git switch -c feat/web-snapshots
```

Expected: `git status --short` prints nothing. If it prints changes, stop and ask the user.

- [ ] **Step 2: Write the failing tests**

The fixtures build a ready page snapshot with a reader version, a screenshot, and a cover copy, in both the pulled shape and the extension's shape. Later tasks use them too.

Create `test/helpers/snapshot-fixtures.ts`:

```ts
import type { ServerSnapshot } from "@/lib/api";
import type { Snapshot } from "@/lib/snapshots";

/** A pulled row for a ready page snapshot with a reader version, a screenshot, and a cover copy. */
export function makeServerSnapshot(bookmarkId: string, overrides: Partial<ServerSnapshot> = {}): ServerSnapshot {
  return {
    bookmark_id: bookmarkId,
    status: "ready",
    kind: "page",
    captured_at: Date.UTC(2026, 9, 1),
    title: `Snapshot of ${bookmarkId}`,
    excerpt: "",
    size: 300_000,
    cover_url: `/snapshot-assets/${bookmarkId}-cover?sig=c`,
    screenshot_url: `/snapshot-assets/${bookmarkId}-screenshot?sig=s`,
    reader_url: `/snapshot-assets/${bookmarkId}-reader?sig=r`,
    file_url: "",
    archive_url: "",
    archive_status: "",
    archive_at: null,
    archive_error: "",
    failure_reason: "",
    failure_status: 0,
    failed_at: null,
    pending: false,
    archive_pending: false,
    seq: 1,
    ...overrides,
  };
}

/** The extension's copy of a ready page snapshot with a reader version, a screenshot, and a cover copy. */
export function makeSnapshot(bookmarkId: string, overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    bookmarkId,
    status: "ready",
    kind: "page",
    capturedAt: Date.UTC(2026, 9, 1),
    title: `Snapshot of ${bookmarkId}`,
    excerpt: "",
    size: 300_000,
    coverUrl: `/snapshot-assets/${bookmarkId}-cover?sig=c`,
    screenshotUrl: `/snapshot-assets/${bookmarkId}-screenshot?sig=s`,
    readerUrl: `/snapshot-assets/${bookmarkId}-reader?sig=r`,
    fileUrl: "",
    archiveUrl: "",
    archiveStatus: "",
    archiveAt: null,
    archiveError: "",
    failureReason: "",
    failureStatus: 0,
    failedAt: null,
    pending: false,
    archivePending: false,
    seq: 1,
    ...overrides,
  };
}

export function snapshotMap(snapshots: readonly Snapshot[]): Map<string, Snapshot> {
  return new Map(snapshots.map((snapshot) => [snapshot.bookmarkId, snapshot]));
}
```

Create `test/snapshot-api.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test";

const { api, ApiError } = await import(`../lib/api.ts?snapshots=${Date.now()}-${Math.random()}`);

interface FetchCall {
  url: string;
  init?: RequestInit;
}

const calls: FetchCall[] = [];
let reply: { status: number; body?: object } = { status: 200 };

beforeEach(() => {
  calls.length = 0;
  reply = { status: 200 };
  globalThis.fetch = mock(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
});

const SERVER = "https://sync.example.test/";

function lastCall(): { method: string; url: string; body: unknown; authorization: string | undefined } {
  const call = calls.at(-1);
  if (!call) {
    throw new Error("no request was sent");
  }
  const headers = new Headers(call.init?.headers);
  return {
    method: call.init?.method ?? "GET",
    url: call.url,
    body: call.init?.body === undefined ? undefined : JSON.parse(String(call.init.body)),
    authorization: headers.get("Authorization") ?? undefined,
  };
}

describe("snapshot endpoints", () => {
  test("requestSnapshots posts the bookmark IDs and returns the queued and skipped ones", async () => {
    reply = { status: 200, body: { queued: ["a"], skipped: [{ bookmark_id: "b", reason: "too_soon" }] } };
    const result = await api.requestSnapshots(SERVER, "token", ["a", "b"]);
    expect(lastCall()).toEqual({
      method: "POST",
      url: "https://sync.example.test/snapshots",
      body: { bookmark_ids: ["a", "b"] },
      authorization: "Bearer token",
    });
    expect(result).toEqual({ queued: ["a"], skipped: [{ bookmark_id: "b", reason: "too_soon" }] });
  });

  test("archive and delete requests address one bookmark", async () => {
    reply = { status: 202, body: { queued: true } };
    await api.requestSnapshotArchive(SERVER, "token", "id/1");
    expect(lastCall()).toMatchObject({ method: "POST", url: "https://sync.example.test/snapshots/id%2F1/archive" });

    reply = { status: 204 };
    await api.deleteSnapshot(SERVER, "token", "id/1");
    expect(lastCall()).toMatchObject({ method: "DELETE", url: "https://sync.example.test/snapshots/id%2F1" });
    await api.deleteSnapshotArchive(SERVER, "token", "id/1");
    expect(lastCall()).toMatchObject({
      method: "DELETE",
      url: "https://sync.example.test/snapshots/id%2F1/archive",
      authorization: "Bearer token",
    });
  });

  test("snapshot settings read and write the automatic switch", async () => {
    reply = { status: 200, body: { auto: true } };
    expect(await api.getSnapshotSettings(SERVER, "token")).toEqual({ auto: true });
    expect(lastCall()).toMatchObject({ method: "GET", url: "https://sync.example.test/snapshots/settings" });

    reply = { status: 200, body: { auto: false } };
    expect(await api.updateSnapshotSettings(SERVER, "token", false)).toEqual({ auto: false });
    expect(lastCall()).toMatchObject({ method: "PUT", url: "https://sync.example.test/snapshots/settings", body: { auto: false } });
  });

  test("an error keeps the server's code", async () => {
    reply = { status: 403, body: { error: "snapshot storage is full", code: "quota_exceeded" } };
    const error = await api.requestSnapshots(SERVER, "token", ["a"]).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: "quota_exceeded", message: "snapshot storage is full" });
  });
});
```

Create `test/snapshots.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, mock, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";
import { makeServerSnapshot, makeSnapshot, snapshotMap } from "./helpers/snapshot-fixtures";
import { makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const snapshots = await importFresh<typeof import("@/lib/snapshots")>("lib/snapshots.ts");

describe("pulled snapshot rows", () => {
  test("a row becomes the extension's snapshot", () => {
    const row = makeServerSnapshot("b1", {
      archive_url: "/snapshot-assets/a?sig=1",
      archive_status: "ready",
      archive_at: 5,
      failure_reason: "http_error",
      failure_status: 503,
      failed_at: 6,
      pending: true,
      seq: 12,
    });
    expect(snapshots.fromServerSnapshot(row)).toEqual(makeSnapshot("b1", {
      archiveUrl: "/snapshot-assets/a?sig=1",
      archiveStatus: "ready",
      archiveAt: 5,
      failureReason: "http_error",
      failureStatus: 503,
      failedAt: 6,
      pending: true,
      seq: 12,
    }));
  });

  test("deleted rows and unknown statuses have no snapshot", () => {
    expect(snapshots.fromServerSnapshot(makeServerSnapshot("b1", { status: "deleted", kind: "" }))).toBeNull();
    expect(snapshots.fromServerSnapshot(makeServerSnapshot("b1", { status: "archived-by-a-newer-server" }))).toBeNull();
  });

  test("an unknown kind or archive status is treated as none", () => {
    const snapshot = snapshots.fromServerSnapshot(makeServerSnapshot("b1", { kind: "video", archive_status: "paused" }));
    expect(snapshot?.kind).toBe("");
    expect(snapshot?.archiveStatus).toBe("");
  });
});

describe("possibly broken links", () => {
  const cases: Array<[string, number, boolean]> = [
    ["dns_error", 0, true],
    ["connect_error", 0, true],
    ["http_error", 404, true],
    ["http_error", 410, true],
    ["http_error", 403, false],
    ["http_error", 503, false],
    ["timeout", 0, false],
    ["tls_error", 0, false],
    ["blocked", 0, false],
    ["storage_full", 0, false],
    ["", 0, false],
  ];
  for (const [reason, status, broken] of cases) {
    test(`${reason || "no failure"} ${status || ""} is ${broken ? "" : "not "}possibly broken`, () => {
      expect(snapshots.isPossiblyBroken(makeSnapshot("b1", { failureReason: reason, failureStatus: status }))).toBe(broken);
      expect(snapshots.isPossiblyBroken(makeSnapshot("b1", { status: "failed", failureReason: reason, failureStatus: status }))).toBe(broken);
    });
  }

  test("a bookmark without a snapshot row is not possibly broken", () => {
    expect(snapshots.isPossiblyBroken(undefined)).toBe(false);
  });
});

describe("viewer views", () => {
  test("pages offer the reader version, the screenshot, and the archive; files offer the file", () => {
    expect(snapshots.snapshotViewsFor(makeSnapshot("b1"))).toEqual(["reader", "screenshot", "archive"]);
    expect(snapshots.snapshotViewsFor(makeSnapshot("b1", { kind: "pdf", fileUrl: "/f" }))).toEqual(["file"]);
    expect(snapshots.snapshotViewsFor(makeSnapshot("b1", { kind: "image", fileUrl: "/f" }))).toEqual(["file"]);
  });

  test("the default view is the reader version, else the screenshot", () => {
    expect(snapshots.defaultSnapshotView(makeSnapshot("b1"))).toBe("reader");
    expect(snapshots.defaultSnapshotView(makeSnapshot("b1", { readerUrl: "" }))).toBe("screenshot");
    expect(snapshots.defaultSnapshotView(makeSnapshot("b1", { kind: "pdf", readerUrl: "", screenshotUrl: "", fileUrl: "/f" }))).toBe("file");
    expect(snapshots.defaultSnapshotView(makeSnapshot("b1", { status: "failed", kind: "", readerUrl: "", screenshotUrl: "" }))).toBeNull();
  });

  test("a requested view is used only when the snapshot has its file", () => {
    const withArchive = makeSnapshot("b1", { archiveUrl: "/a" });
    expect(snapshots.resolveSnapshotView(withArchive, "archive")).toBe("archive");
    expect(snapshots.resolveSnapshotView(makeSnapshot("b1"), "archive")).toBe("reader");
    expect(snapshots.resolveSnapshotView(makeSnapshot("b1"), "file")).toBe("reader");
    expect(snapshots.resolveSnapshotView(makeSnapshot("b1"), "anything")).toBe("reader");
    expect(snapshots.resolveSnapshotView(makeSnapshot("b1"), null)).toBe("reader");
  });
});

describe("snapshot addresses", () => {
  test("file URLs are relative to the server URL", () => {
    expect(snapshots.snapshotFileUrl("https://sync.example.test/", "/snapshot-assets/x?sig=1")).toBe("https://sync.example.test/snapshot-assets/x?sig=1");
    expect(snapshots.snapshotFileUrl("https://sync.example.test", "")).toBe("");
    expect(snapshots.snapshotFileUrl("", "/snapshot-assets/x?sig=1")).toBe("");
  });

  test("the download address asks for an attachment", () => {
    expect(snapshots.snapshotDownloadUrl("https://s.test/snapshot-assets/x?sig=1")).toBe("https://s.test/snapshot-assets/x?sig=1&download=1");
  });

  test("the viewer opens in this tab or a new one", () => {
    const originalChrome = Reflect.get(globalThis, "chrome");
    const originalWindow = Reflect.get(globalThis, "window");
    const created: string[] = [];
    const location = { hash: "" };
    Reflect.set(globalThis, "window", { location });
    Reflect.set(globalThis, "chrome", {
      runtime: { getURL: (path: string) => `chrome-extension://id/${path}` },
      tabs: { create: mock(async (properties: { url: string }) => { created.push(properties.url); }) },
    });
    try {
      snapshots.openSnapshotViewer("b 1");
      expect(location.hash).toBe("#/snapshot/b%201");
      snapshots.openSnapshotViewer("b 1", { newTab: true });
      expect(created).toEqual(["chrome-extension://id/newtab.html#/snapshot/b%201"]);
    } finally {
      Reflect.set(globalThis, "chrome", originalChrome);
      Reflect.set(globalThis, "window", originalWindow);
    }
  });
});

describe("sizes and progress", () => {
  test("sizes use binary units", () => {
    expect(snapshots.formatSnapshotSize(512)).toBe("512 B");
    expect(snapshots.formatSnapshotSize(300 * 1024)).toBe("300 KB");
    expect(snapshots.formatSnapshotSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(snapshots.formatSnapshotSize(2 * 1024 ** 3)).toBe("2 GB");
  });

  test("progress counts web bookmarks in active collections of active workspaces", () => {
    const workspaces = [makeWorkspace("home"), makeWorkspace("gone", { deletedAt: 1 })];
    const collections = [
      makeCollection("reading", "home"),
      makeCollection("old", "home", { archivedAt: 1 }),
      makeCollection("binned", "home", { deletedAt: 1 }),
      makeCollection("elsewhere", "gone"),
    ];
    const bookmarks = [
      makeBookmark("saved", { collectionId: "reading" }),
      makeBookmark("waiting", { collectionId: "reading" }),
      makeBookmark("failed", { collectionId: "reading" }),
      makeBookmark("local", { collectionId: "reading", url: "chrome://settings" }),
      makeBookmark("uncategorized", { collectionId: "" }),
      makeBookmark("archived-collection", { collectionId: "old" }),
      makeBookmark("trashed-collection", { collectionId: "binned" }),
      makeBookmark("deleted-workspace", { collectionId: "elsewhere" }),
    ];
    const rows = snapshotMap([
      makeSnapshot("saved"),
      makeSnapshot("failed", { status: "failed", kind: "" }),
      makeSnapshot("deleted-workspace"),
    ]);
    expect(snapshots.snapshotProgress(bookmarks, collections, workspaces, rows)).toEqual({ saved: 1, total: 3 });
  });
});
```

The upgrade test drives the real `getDB` against a fake `indexedDB.open` that reports the old version and records the stores created.

Create `test/idb-snapshot-stores.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterEach, describe, expect, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";

interface CreatedStore {
  name: string;
  keyPath: string;
}

/** Opens a fresh lib/idb against a fake browser that upgrades from `oldVersion`, and lists the stores it creates. */
async function upgradeFrom(oldVersion: number): Promise<{ version: number; created: CreatedStore[] }> {
  const created: CreatedStore[] = [];
  let openedVersion = 0;
  const store = () => ({
    indexNames: { contains: () => false },
    createIndex: () => {},
  });
  const database = {
    createObjectStore: (name: string, options: { keyPath: string }) => {
      created.push({ name, keyPath: options.keyPath });
      return store();
    },
    close: () => {},
    onversionchange: null,
  };
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: {
      open: (_name: string, version: number) => {
        openedVersion = version;
        const request = {
          result: database,
          transaction: { objectStore: store },
          onupgradeneeded: null as ((event: { target: unknown; oldVersion: number }) => void) | null,
          onsuccess: null as (() => void) | null,
          onerror: null,
        };
        queueMicrotask(() => {
          request.onupgradeneeded?.({ target: request, oldVersion });
          request.onsuccess?.();
        });
        return request;
      },
    },
  });
  const idb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await idb.getDB();
  return { version: openedVersion, created };
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "indexedDB");
});

describe("IndexedDB v4", () => {
  test("an existing v3 database gains the two snapshot stores, keyed by bookmark ID", async () => {
    const { version, created } = await upgradeFrom(3);
    expect(version).toBe(4);
    expect(created).toEqual([
      { name: "bookmark-snapshots", keyPath: "bookmarkId" },
      { name: "pending-snapshot-uploads", keyPath: "bookmarkId" },
    ]);
  });

  test("a new database has the snapshot stores too", async () => {
    const { created } = await upgradeFrom(0);
    expect(created.map((store) => store.name)).toContain("bookmark-snapshots");
    expect(created.map((store) => store.name)).toContain("pending-snapshot-uploads");
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
bun test test/snapshot-api.test.ts test/snapshots.test.ts test/idb-snapshot-stores.test.ts
```

Expected: 0 pass, 7 fail, with:
- `Cannot find module '../../lib/snapshots.ts?fresh=1'`;
- `api.requestSnapshots is not a function` (and the same for `requestSnapshotArchive` and `getSnapshotSettings`);
- `Expected: 4 Received: 3` from the upgrade test.

- [ ] **Step 4: Add the wire types and endpoints**

In `lib/api.ts`:

Replace:

```ts
  max_tags: number;
  max_saved_groups: number;
  trash_grace_days: number;
}

export interface PlanUsage {
  workspaces: number;
```

with:

```ts
  max_tags: number;
  max_saved_groups: number;
  trash_grace_days: number;
  /** Snapshot storage in MiB: -1 is unlimited and 0 means no snapshots. Absent from servers without snapshots. */
  max_snapshot_storage_mb?: number;
}

/** The PlanLimits fields that cap a number of items. */
export type ItemLimitKey = "max_workspaces" | "max_bookmarks" | "max_collections" | "max_tags" | "max_saved_groups";

export interface PlanUsage {
  workspaces: number;
```

Replace:

```ts
  saved_groups: number;
}

export interface PlanResponse {
  subscription: { plan: string; status: string; expires_at: number | null };
  limits: PlanLimits;
  usage: PlanUsage;
  trash_usage?: PlanUsage;
}

export interface LoginCaptchaStatusResponse {
```

with:

```ts
  saved_groups: number;
}

/** A bookmark that POST /snapshots did not queue, and why: not_found, too_soon, unsupported, or daily_limit. */
export interface SkippedSnapshot {
  bookmark_id: string;
  reason: string;
}

export interface SnapshotRequestResponse {
  queued: string[];
  skipped: SkippedSnapshot[];
}

export interface SnapshotSettings {
  auto: boolean;
}

export interface PlanResponse {
  subscription: { plan: string; status: string; expires_at: number | null };
  limits: PlanLimits;
  usage: PlanUsage;
  trash_usage?: PlanUsage;
  /** The size of the user's snapshot files in bytes. Absent from servers without snapshots. */
  snapshot_storage_bytes?: number;
}

export interface LoginCaptchaStatusResponse {
```

Replace:

```ts
  tabs: ServerGroupTab[];
}

export interface SyncEntities {
  workspaces: ServerWorkspace[];
  collections: ServerCollection[];
  bookmarks: ServerBookmark[];
  tags: ServerTag[];
  groups: ServerGroup[];
}

export interface SyncEntity {
```

with:

```ts
  tabs: ServerGroupTab[];
}

/**
 * A bookmark's web snapshot as GET /sync/pull returns it. File URLs are
 * relative to the server URL and empty when the file does not exist; times
 * are Unix milliseconds. Status "deleted" tells clients to drop their copy.
 */
export interface ServerSnapshot {
  bookmark_id: string;
  status: string;
  kind: string;
  captured_at: number | null;
  title: string;
  excerpt: string;
  size: number;
  cover_url: string;
  screenshot_url: string;
  reader_url: string;
  file_url: string;
  archive_url: string;
  archive_status: string;
  archive_at: number | null;
  archive_error: string;
  failure_reason: string;
  failure_status: number;
  failed_at: number | null;
  pending: boolean;
  archive_pending: boolean;
  seq: number;
}

export interface SyncEntities {
  workspaces: ServerWorkspace[];
  collections: ServerCollection[];
  bookmarks: ServerBookmark[];
  tags: ServerTag[];
  groups: ServerGroup[];
  /** Absent from servers without snapshots. */
  snapshots?: ServerSnapshot[];
}

export interface SyncEntity {
```

Replace:

```ts
export interface SyncCapabilities {
  workspace_parent_tombstone?: boolean;
}

interface SyncPullWorkspaceWire {
```

with:

```ts
export interface SyncCapabilities {
  workspace_parent_tombstone?: boolean;
  /** True when the server has snapshot storage and a queue. */
  snapshots?: boolean;
}

interface SyncPullWorkspaceWire {
```

Replace:

```ts
  bookmarks: ServerBookmark[];
  tags: ServerTag[];
  groups: ServerGroup[];
}

interface SyncPullResponseWire {
```

with:

```ts
  bookmarks: ServerBookmark[];
  tags: ServerTag[];
  groups: ServerGroup[];
  snapshots?: ServerSnapshot[];
}

interface SyncPullResponseWire {
```

Replace:

```ts
  captchaRequired?: boolean;
  /** Seconds to wait before retrying, populated from the server's retry_after field. */
  retryAfter?: number;

  constructor(
    message: string,
    public readonly status: number,
    captchaRequired?: boolean,
    retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.captchaRequired = captchaRequired;
    this.retryAfter = retryAfter;
  }
}
```

with:

```ts
  captchaRequired?: boolean;
  /** Seconds to wait before retrying, populated from the server's retry_after field. */
  retryAfter?: number;
  /** The server's machine-readable error code, e.g. "quota_exceeded". */
  code?: string;

  constructor(
    message: string,
    public readonly status: number,
    captchaRequired?: boolean,
    retryAfter?: number,
    code?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.captchaRequired = captchaRequired;
    this.retryAfter = retryAfter;
    this.code = code;
  }
}
```

Replace:

```ts
    let message = `HTTP ${res.status}`;
    let captchaRequired: boolean | undefined;
    let retryAfter: number | undefined;
    try {
      const body = await res.json();
      if (typeof body?.error === "string") {
```

with:

```ts
    let message = `HTTP ${res.status}`;
    let captchaRequired: boolean | undefined;
    let retryAfter: number | undefined;
    let code: string | undefined;
    try {
      const body = await res.json();
      if (typeof body?.error === "string") {
```

Replace:

```ts
      if (typeof body?.retry_after === "number") {
        retryAfter = body.retry_after;
      }
    } catch {
      // ignore JSON parse failure — keep the generic message
    }
    throw new ApiError(message, res.status, captchaRequired, retryAfter);
  }

  // 204 No Content or genuinely empty body
```

with:

```ts
      if (typeof body?.retry_after === "number") {
        retryAfter = body.retry_after;
      }
      if (typeof body?.code === "string") {
        code = body.code;
      }
    } catch {
      // ignore JSON parse failure — keep the generic message
    }
    throw new ApiError(message, res.status, captchaRequired, retryAfter, code);
  }

  // 204 No Content or genuinely empty body
```

Replace:

```ts
    ).then(normalizeSyncPullResponse);
  },

  deleteAccount(
    baseUrl: string,
    accessToken: string,
```

with:

```ts
    ).then(normalizeSyncPullResponse);
  },

  /** Queues snapshots of up to 100 bookmarks. */
  requestSnapshots(
    baseUrl: string,
    accessToken: string,
    bookmarkIds: string[],
  ): Promise<SnapshotRequestResponse> {
    return request<SnapshotRequestResponse>(baseUrl, "/snapshots", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ bookmark_ids: bookmarkIds }),
    });
  },

  requestSnapshotArchive(baseUrl: string, accessToken: string, bookmarkId: string): Promise<void> {
    return request<void>(baseUrl, `/snapshots/${encodeURIComponent(bookmarkId)}/archive`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  },

  deleteSnapshot(baseUrl: string, accessToken: string, bookmarkId: string): Promise<void> {
    return request<void>(baseUrl, `/snapshots/${encodeURIComponent(bookmarkId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  },

  deleteSnapshotArchive(baseUrl: string, accessToken: string, bookmarkId: string): Promise<void> {
    return request<void>(baseUrl, `/snapshots/${encodeURIComponent(bookmarkId)}/archive`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  },

  getSnapshotSettings(baseUrl: string, accessToken: string): Promise<SnapshotSettings> {
    return request<SnapshotSettings>(baseUrl, "/snapshots/settings", {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  },

  updateSnapshotSettings(baseUrl: string, accessToken: string, auto: boolean): Promise<SnapshotSettings> {
    return request<SnapshotSettings>(baseUrl, "/snapshots/settings", {
      method: "PUT",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ auto }),
    });
  },

  deleteAccount(
    baseUrl: string,
    accessToken: string,
```

Replace:

```ts
  description: string;
  collectionId: string;
  isArchived: boolean;
}

export interface SearchResponse {
```

with:

```ts
  description: string;
  collectionId: string;
  isArchived: boolean;
  /** About 30 words around the match, set when the bookmark matched only in its snapshot text. */
  snippet?: string;
}

export interface SearchResponse {
```

Two lookups were typed as `keyof PlanLimits` and break on the new optional field. In `store/plan-store.ts`:

Replace:

```ts
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { chromeStorageAdapter } from "@/lib/chrome-storage-adapter";
import { api, type PlanLimits, type PlanResponse, type PlanUsage } from "@/lib/api";
import { useAuthStore } from "@/store/auth-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { notifyPlanRefreshObservers } from "@/lib/plan-refresh-observer";
```

with:

```ts
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { chromeStorageAdapter } from "@/lib/chrome-storage-adapter";
import { api, type ItemLimitKey, type PlanLimits, type PlanResponse, type PlanUsage } from "@/lib/api";
import { useAuthStore } from "@/store/auth-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { notifyPlanRefreshObservers } from "@/lib/plan-refresh-observer";
```

Replace:

```ts
const TTL_MS = 5 * 60 * 1000;

const LIMIT_KEY: Record<QuotaResource, keyof PlanLimits> = {
  bookmark:    "max_bookmarks",
  collection:  "max_collections",
  tag:         "max_tags",
```

with:

```ts
const TTL_MS = 5 * 60 * 1000;

const LIMIT_KEY: Record<QuotaResource, ItemLimitKey> = {
  bookmark:    "max_bookmarks",
  collection:  "max_collections",
  tag:         "max_tags",
```

In `lib/guest-workspace-reconciliation.ts`:

Replace:

```ts
import type {
  PlanResponse,
  SyncEntity,
  SyncEntityType,
```

with:

```ts
import type {
  ItemLimitKey,
  PlanResponse,
  SyncEntity,
  SyncEntityType,
```

Replace:

```ts
  ];
}

function quotaResource(entityType: SyncEntityType): keyof PlanResponse["limits"] {
  if (entityType === "workspace") { return "max_workspaces"; }
  if (entityType === "collection") { return "max_collections"; }
  if (entityType === "bookmark") { return "max_bookmarks"; }
```

with:

```ts
  ];
}

function quotaResource(entityType: SyncEntityType): ItemLimitKey {
  if (entityType === "workspace") { return "max_workspaces"; }
  if (entityType === "collection") { return "max_collections"; }
  if (entityType === "bookmark") { return "max_bookmarks"; }
```

- [ ] **Step 5: Add the snapshot helpers**

Create `lib/snapshots.ts`:

```ts
import type { ServerSnapshot } from "@/lib/api";
import type { Bookmark, Collection, Workspace } from "@/lib/types";

export type SnapshotStatus = "queued" | "ready" | "failed" | "unsupported";
export type SnapshotKind = "page" | "image" | "pdf";
export type SnapshotArchiveStatus = "" | "queued" | "ready" | "failed";
export type SnapshotView = "reader" | "screenshot" | "archive" | "file";

/**
 * A bookmark's web snapshot. File URLs are relative to the sync server and
 * empty when the file does not exist; times are Unix milliseconds. A ready
 * snapshot whose last update failed keeps its files and records the failure.
 */
export interface Snapshot {
  bookmarkId: string;
  status: SnapshotStatus;
  /** "" until a capture succeeds. */
  kind: SnapshotKind | "";
  capturedAt: number | null;
  title: string;
  excerpt: string;
  /** The total size of the snapshot's files in bytes. */
  size: number;
  coverUrl: string;
  screenshotUrl: string;
  readerUrl: string;
  fileUrl: string;
  archiveUrl: string;
  archiveStatus: SnapshotArchiveStatus;
  archiveAt: number | null;
  archiveError: string;
  failureReason: string;
  /** The HTTP status of an http_error failure, otherwise 0. */
  failureStatus: number;
  failedAt: number | null;
  /** A capture or update is queued or running. */
  pending: boolean;
  /** A full-page archive is queued or running. */
  archivePending: boolean;
  seq: number;
}

const SNAPSHOT_STATUSES: readonly string[] = ["queued", "ready", "failed", "unsupported"];
const SNAPSHOT_KINDS: readonly string[] = ["page", "image", "pdf"];
const ARCHIVE_STATUSES: readonly string[] = ["", "queued", "ready", "failed"];
const PAGE_VIEWS: readonly SnapshotView[] = ["reader", "screenshot", "archive"];
const FILE_VIEWS: readonly SnapshotView[] = ["file"];

function isSnapshotStatus(value: string): value is SnapshotStatus {
  return SNAPSHOT_STATUSES.includes(value);
}

function isSnapshotKind(value: string): value is SnapshotKind {
  return SNAPSHOT_KINDS.includes(value);
}

function isArchiveStatus(value: string): value is SnapshotArchiveStatus {
  return ARCHIVE_STATUSES.includes(value);
}

export function isSnapshotView(value: string | null): value is SnapshotView {
  return value === "reader" || value === "screenshot" || value === "archive" || value === "file";
}

/** Converts a pulled row; null for a deleted row or a status this version does not know. */
export function fromServerSnapshot(row: ServerSnapshot): Snapshot | null {
  if (!isSnapshotStatus(row.status)) {
    return null;
  }
  return {
    bookmarkId: row.bookmark_id,
    status: row.status,
    kind: isSnapshotKind(row.kind) ? row.kind : "",
    capturedAt: row.captured_at ?? null,
    title: row.title ?? "",
    excerpt: row.excerpt ?? "",
    size: row.size ?? 0,
    coverUrl: row.cover_url ?? "",
    screenshotUrl: row.screenshot_url ?? "",
    readerUrl: row.reader_url ?? "",
    fileUrl: row.file_url ?? "",
    archiveUrl: row.archive_url ?? "",
    archiveStatus: isArchiveStatus(row.archive_status) ? row.archive_status : "",
    archiveAt: row.archive_at ?? null,
    archiveError: row.archive_error ?? "",
    failureReason: row.failure_reason ?? "",
    failureStatus: row.failure_status ?? 0,
    failedAt: row.failed_at ?? null,
    pending: row.pending === true,
    archivePending: row.archive_pending === true,
    seq: row.seq,
  };
}

/** Whether the snapshot has files to show. */
export function hasSnapshot(snapshot: Snapshot | undefined): snapshot is Snapshot {
  return snapshot?.status === "ready";
}

/**
 * The page probably no longer exists: the latest server capture found no
 * domain, could not connect, or got HTTP 404 or 410. Timeouts, 5xx
 * responses, and TLS errors do not count; they are often temporary.
 */
export function isPossiblyBroken(snapshot: Snapshot | undefined): boolean {
  if (!snapshot) {
    return false;
  }
  if (snapshot.failureReason === "dns_error" || snapshot.failureReason === "connect_error") {
    return true;
  }
  return snapshot.failureReason === "http_error" && (snapshot.failureStatus === 404 || snapshot.failureStatus === 410);
}

/** The views the viewer offers for a snapshot's kind, in menu order. */
export function snapshotViewsFor(snapshot: Snapshot): readonly SnapshotView[] {
  return snapshot.kind === "image" || snapshot.kind === "pdf" ? FILE_VIEWS : PAGE_VIEWS;
}

/** The file a view shows, or "" when the snapshot has none. */
export function snapshotViewUrl(snapshot: Snapshot, view: SnapshotView): string {
  switch (view) {
    case "reader":
      return snapshot.readerUrl;
    case "screenshot":
      return snapshot.screenshotUrl;
    case "archive":
      return snapshot.archiveUrl;
    case "file":
      return snapshot.fileUrl;
  }
}

/** The first view with a file: the reader version, else the screenshot. */
export function defaultSnapshotView(snapshot: Snapshot): SnapshotView | null {
  return snapshotViewsFor(snapshot).find((view) => snapshotViewUrl(snapshot, view) !== "") ?? null;
}

/** The view a `?view=` value asks for when the snapshot has it, else the default view. */
export function resolveSnapshotView(snapshot: Snapshot, requested: string | null): SnapshotView | null {
  if (isSnapshotView(requested) && snapshotViewsFor(snapshot).includes(requested) && snapshotViewUrl(snapshot, requested) !== "") {
    return requested;
  }
  return defaultSnapshotView(snapshot);
}

/** A snapshot file's address: the server returns paths relative to its URL. */
export function snapshotFileUrl(serverUrl: string, path: string): string {
  if (!serverUrl || !path) {
    return "";
  }
  return serverUrl.replace(/\/$/, "") + path;
}

/** The address that downloads a snapshot file instead of showing it. */
export function snapshotDownloadUrl(fileUrl: string): string {
  return `${fileUrl}${fileUrl.includes("?") ? "&" : "?"}download=1`;
}

/** The viewer's route inside the new tab app. */
export function snapshotRoute(bookmarkId: string): string {
  return `/snapshot/${encodeURIComponent(bookmarkId)}`;
}

/** Opens the viewer here, or in a new tab (Cmd/Ctrl+click). */
export function openSnapshotViewer(bookmarkId: string, options: { newTab?: boolean } = {}): void {
  const hash = `#${snapshotRoute(bookmarkId)}`;
  if (options.newTab) {
    void chrome.tabs.create({ url: `${chrome.runtime.getURL("newtab.html")}${hash}` });
    return;
  }
  window.location.hash = hash;
}

/** A size in bytes, e.g. "820 KB" or "1.5 MB". */
export function formatSnapshotSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString(undefined, { maximumFractionDigits: unit === 0 ? 0 : 1 })} ${units[unit]}`;
}

export interface SnapshotProgress {
  /** Bookmarks with a ready snapshot. */
  saved: number;
  /** Bookmarks the automatic snapshots cover. */
  total: number;
}

function isWebUrl(url: string): boolean {
  try {
    const protocol = new URL(url).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * How far the automatic snapshots have come: active web bookmarks in active
 * collections of active workspaces, the bookmarks the server's backfill
 * covers, and how many of them have a ready snapshot.
 */
export function snapshotProgress(
  bookmarks: Iterable<Bookmark>,
  collections: readonly Collection[],
  workspaces: readonly Workspace[],
  snapshots: ReadonlyMap<string, Snapshot>,
): SnapshotProgress {
  const activeWorkspaceIds = new Set(workspaces.filter((workspace) => !workspace.deletedAt).map((workspace) => workspace.id));
  const activeCollectionIds = new Set(
    collections
      .filter((collection) => !collection.deletedAt && !collection.archivedAt && activeWorkspaceIds.has(collection.workspaceId))
      .map((collection) => collection.id),
  );
  let saved = 0;
  let total = 0;
  for (const bookmark of bookmarks) {
    if (!activeCollectionIds.has(bookmark.collectionId) || !isWebUrl(bookmark.url)) {
      continue;
    }
    total += 1;
    if (hasSnapshot(snapshots.get(bookmark.id))) {
      saved += 1;
    }
  }
  return { saved, total };
}
```

- [ ] **Step 6: Upgrade IndexedDB to v4**

Fresh installs run every upgrade block, so the new block also creates the stores for them. In `lib/idb.ts`:

Replace:

```ts
} from "@/lib/workspace-lifecycle-state";

const DB_NAME = "tabslate-db";
const DB_VERSION = 3;
const WORKSPACE_LIFECYCLE_INTENTS_KEY = "workspace-lifecycle-intents-v1";

export type StoreName =
```

with:

```ts
} from "@/lib/workspace-lifecycle-state";

const DB_NAME = "tabslate-db";
const DB_VERSION = 4;
const WORKSPACE_LIFECYCLE_INTENTS_KEY = "workspace-lifecycle-intents-v1";

export type StoreName =
```

Replace:

```ts
  | "groups"
  | "group-tabs"
  | "tab-group-titles"
  | "kv";

let dbPromise: Promise<IDBDatabase> | null = null;
```

with:

```ts
  | "groups"
  | "group-tabs"
  | "tab-group-titles"
  | "kv"
  | "bookmark-snapshots"
  | "pending-snapshot-uploads";

let dbPromise: Promise<IDBDatabase> | null = null;
```

Replace:

```ts
          if (!groupsStore.indexNames.contains("workspaceId")) {
            groupsStore.createIndex("workspaceId", "workspaceId", { unique: false });
          }
        }
      };
      req.onsuccess = () => {
```

with:

```ts
          if (!groupsStore.indexNames.contains("workspaceId")) {
            groupsStore.createIndex("workspaceId", "workspaceId", { unique: false });
          }
        }
        if (event.oldVersion < 4) {
          // Web snapshots: the synced snapshot rows, and browser captures
          // that wait for their bookmark to reach the server.
          db.createObjectStore("bookmark-snapshots", { keyPath: "bookmarkId" });
          db.createObjectStore("pending-snapshot-uploads", { keyPath: "bookmarkId" });
        }
      };
      req.onsuccess = () => {
```

- [ ] **Step 7: Run the tests to verify they pass**

```bash
bun test test/snapshot-api.test.ts test/snapshots.test.ts test/idb-snapshot-stores.test.ts test/api.test.ts test/plan-store.test.ts
bun run compile
```

Expected: 35 pass, 0 fail. `tsc --noEmit` prints no errors.

- [ ] **Step 8: Commit**

```bash
git add lib/api.ts lib/idb.ts lib/snapshots.ts store/plan-store.ts lib/guest-workspace-reconciliation.ts \
  test/helpers/snapshot-fixtures.ts test/snapshot-api.test.ts test/snapshots.test.ts test/idb-snapshot-stores.test.ts
git commit -m "feat(snapshots): add snapshot types, endpoints, and IndexedDB v4

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/api.ts lib/idb.ts lib/snapshots.ts store/plan-store.ts \
  lib/guest-workspace-reconciliation.ts test/helpers/snapshot-fixtures.ts test/snapshot-api.test.ts \
  test/snapshots.test.ts test/idb-snapshot-stores.test.ts
```

---

### Task 2: Snapshots store and the pull merge

**Files:**
- Create: `store/snapshots-store.ts`
- Modify: `lib/workspace-lifecycle-coordinator.ts`, `entrypoints/newtab/App.tsx`
- Test: `test/snapshots-store.test.ts` (new), `test/sync-pull-persistence.test.js`

**Interfaces:**
- Consumes: `fromServerSnapshot`, `Snapshot` (Task 1), `idbBulkWrite`, `idbGet`, `idbGetAll`.
- Produces:
  - `useSnapshotsStore` with `snapshots: ReadonlyMap<string, Snapshot>`, `supported: boolean`, `_hydrated`, `hydrate()`, `mergeFromServer(response, fullPull)`, `setSupported(supported)`, and `reset()`.
  - `kv["snapshots-supported"]`, which remembers the capability.
  - `WorkspacePullOrchestrationDependencies.mergeSnapshots?(): Promise<void>`, called after `mergeBookmarks`.
  - `StoreGate` waits for the snapshots store and resets it on logout.

- [ ] **Step 1: Write the failing tests**

The store test replaces `@/lib/idb` with in-memory tables and records each bulk write.

Create `test/snapshots-store.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { ServerBookmark, ServerSnapshot, SyncPullResponse } from "@/lib/api";
import type { BulkWriteOp, StoreName } from "@/lib/idb";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { makeServerSnapshot, makeSnapshot } from "./helpers/snapshot-fixtures";

const replacer = createModuleReplacer();
const tables = new Map<StoreName, Map<string, object>>();
const writes: BulkWriteOp[][] = [];
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;

function table(name: StoreName): Map<string, object> {
  let records = tables.get(name);
  if (!records) {
    records = new Map();
    tables.set(name, records);
  }
  return records;
}

beforeAll(async () => {
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGetAll: async (store: StoreName) => structuredClone([...table(store).values()]),
    idbGet: async (store: StoreName, key: string) => structuredClone(table(store).get(key)),
    idbBulkWrite: async (ops: BulkWriteOp[]) => {
      writes.push(ops);
      for (const op of ops) {
        if (op.type === "put") {
          const value: object = op.value;
          const key = "bookmarkId" in value ? value.bookmarkId : "key" in value ? value.key : "";
          table(op.store).set(String(key), structuredClone(value));
        } else {
          table(op.store).delete(String(op.key));
        }
      }
    },
  });
  ({ useSnapshotsStore } = await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
});

afterAll(() => {
  replacer.restore();
});

beforeEach(() => {
  tables.clear();
  writes.length = 0;
  useSnapshotsStore.getState().reset();
});

function pull(snapshots: ServerSnapshot[], options: { bookmarks?: Partial<ServerBookmark>[]; supported?: boolean } = {}): SyncPullResponse {
  const bookmarks = (options.bookmarks ?? []).map((bookmark): ServerBookmark => ({
    id: "",
    user_id: "u",
    title: "",
    url: "https://example.com",
    is_favorite: false,
    is_archived: false,
    is_trashed: 0,
    position: 0,
    seq: 1,
    created_at: 1,
    updated_at: 1,
    ...bookmark,
  }));
  return {
    entities: { workspaces: [], collections: [], bookmarks, tags: [], groups: [], snapshots },
    server_seq: 10,
    capabilities: options.supported === false ? { workspace_parent_tombstone: true } : { workspace_parent_tombstone: true, snapshots: true },
  };
}

describe("snapshots store", () => {
  test("hydrate reads the rows and the remembered capability", async () => {
    table("bookmark-snapshots").set("b1", makeSnapshot("b1"));
    table("kv").set("snapshots-supported", { key: "snapshots-supported", value: true });
    await useSnapshotsStore.getState().hydrate();
    const state = useSnapshotsStore.getState();
    expect(state._hydrated).toBe(true);
    expect(state.supported).toBe(true);
    expect(state.snapshots.get("b1")).toEqual(makeSnapshot("b1"));
  });

  test("a pull adds and replaces rows and drops deleted ones", async () => {
    await useSnapshotsStore.getState().mergeFromServer(pull([
      makeServerSnapshot("b1"),
      makeServerSnapshot("b2", { status: "queued", kind: "", pending: true, reader_url: "", screenshot_url: "", cover_url: "" }),
      makeServerSnapshot("b3"),
    ]), false);
    await useSnapshotsStore.getState().mergeFromServer(pull([
      makeServerSnapshot("b2", { status: "failed", kind: "", failure_reason: "timeout", reader_url: "", screenshot_url: "", cover_url: "", seq: 4 }),
      makeServerSnapshot("b3", { status: "deleted", kind: "", seq: 5 }),
    ]), false);

    const state = useSnapshotsStore.getState();
    expect(state.supported).toBe(true);
    expect([...state.snapshots.keys()].sort()).toEqual(["b1", "b2"]);
    expect(state.snapshots.get("b2")?.failureReason).toBe("timeout");
    expect([...table("bookmark-snapshots").keys()].sort()).toEqual(["b1", "b2"]);
    expect(table("kv").get("snapshots-supported")).toEqual({ key: "snapshots-supported", value: true });
  });

  test("permanently deleted bookmarks lose their snapshot rows", async () => {
    await useSnapshotsStore.getState().mergeFromServer(pull([makeServerSnapshot("b1"), makeServerSnapshot("b2")]), false);
    await useSnapshotsStore.getState().mergeFromServer(pull([], { bookmarks: [{ id: "b1", is_trashed: 2 }, { id: "b2", is_trashed: 1 }] }), false);
    expect([...useSnapshotsStore.getState().snapshots.keys()]).toEqual(["b2"]);
    expect([...table("bookmark-snapshots").keys()]).toEqual(["b2"]);
  });

  test("a full pull replaces every row", async () => {
    await useSnapshotsStore.getState().mergeFromServer(pull([makeServerSnapshot("b1"), makeServerSnapshot("b2")]), false);
    await useSnapshotsStore.getState().mergeFromServer(pull([makeServerSnapshot("b2", { seq: 9 })]), true);
    expect([...useSnapshotsStore.getState().snapshots.keys()]).toEqual(["b2"]);
    expect([...table("bookmark-snapshots").keys()]).toEqual(["b2"]);
  });

  test("a server without snapshots turns them off and keeps the rows", async () => {
    await useSnapshotsStore.getState().mergeFromServer(pull([makeServerSnapshot("b1")]), false);
    await useSnapshotsStore.getState().mergeFromServer(pull([], { supported: false }), false);
    expect(useSnapshotsStore.getState().supported).toBe(false);
    expect(useSnapshotsStore.getState().snapshots.has("b1")).toBe(true);
    expect(table("kv").get("snapshots-supported")).toEqual({ key: "snapshots-supported", value: false });
  });

  test("an unchanged pull writes nothing", async () => {
    await useSnapshotsStore.getState().mergeFromServer(pull([makeServerSnapshot("b1")]), false);
    writes.length = 0;
    await useSnapshotsStore.getState().mergeFromServer(pull([]), false);
    expect(writes).toEqual([]);
  });

  test("setSupported remembers the switch and reset forgets everything", async () => {
    await useSnapshotsStore.getState().mergeFromServer(pull([makeServerSnapshot("b1")]), false);
    await useSnapshotsStore.getState().setSupported(false);
    expect(useSnapshotsStore.getState().supported).toBe(false);
    expect(table("kv").get("snapshots-supported")).toEqual({ key: "snapshots-supported", value: false });

    useSnapshotsStore.getState().reset();
    expect(useSnapshotsStore.getState().snapshots.size).toBe(0);
    expect(useSnapshotsStore.getState().supported).toBe(false);
  });
});
```

In `test/sync-pull-persistence.test.js`, the ordering test now expects the snapshot merge right after bookmarks:

Replace:

```js
      async mergeWorkspaces() { events.push("merge-workspaces"); return summary; },
      async mergeGroups() { events.push("merge-groups"); },
      async mergeBookmarks() { events.push("merge-bookmarks"); },
      async cleanTerminalAggregates(received) {
        expect(received).toBe(summary);
        events.push("clean-terminal");
```

with:

```js
      async mergeWorkspaces() { events.push("merge-workspaces"); return summary; },
      async mergeGroups() { events.push("merge-groups"); },
      async mergeBookmarks() { events.push("merge-bookmarks"); },
      async mergeSnapshots() { events.push("merge-snapshots"); },
      async cleanTerminalAggregates(received) {
        expect(received).toBe(summary);
        events.push("clean-terminal");
```

Replace:

```js
      "merge-workspaces",
      "merge-groups",
      "merge-bookmarks",
      "clean-terminal",
      "clear-restored-conflicts",
      "confirm-guest",
```

with:

```js
      "merge-workspaces",
      "merge-groups",
      "merge-bookmarks",
      "merge-snapshots",
      "clean-terminal",
      "clear-restored-conflicts",
      "confirm-guest",
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test test/snapshots-store.test.ts test/sync-pull-persistence.test.js
```

Expected: 7 pass, 2 fail:
- `runs the App pull boundary in exact durable dependency order` fails at `toEqual`, without `"merge-snapshots"`;
- the store test fails with `Cannot find module '../../store/snapshots-store.ts?fresh=…'`.

- [ ] **Step 3: Create the store**

`mergeFromServer` writes only the rows that changed, and skips the write entirely when nothing did.

Create `store/snapshots-store.ts`:

```ts
import { create } from "zustand";
import type { SyncPullResponse } from "@/lib/api";
import { idbBulkWrite, idbGet, idbGetAll, type BulkWriteOp } from "@/lib/idb";
import { fromServerSnapshot, type Snapshot } from "@/lib/snapshots";

/** The kv entry that remembers `capabilities.snapshots`, so entry points show before the first pull. */
const SUPPORTED_KEY = "snapshots-supported";

const NO_SNAPSHOTS: ReadonlyMap<string, Snapshot> = new Map();

interface SnapshotsState {
  /** Snapshot rows by bookmark ID, as the server last sent them. Never pushed. */
  snapshots: ReadonlyMap<string, Snapshot>;
  /** The server has snapshot storage and a queue. While false, every snapshot entry point is hidden. */
  supported: boolean;
  _hydrated: boolean;
  hydrate: () => Promise<void>;
  /**
   * Applies a pull: changed rows, "deleted" rows, rows of permanently deleted
   * bookmarks, and the capability. A full pull carries every row, so it
   * replaces the rows instead.
   */
  mergeFromServer: (response: SyncPullResponse, fullPull: boolean) => Promise<void>;
  setSupported: (supported: boolean) => Promise<void>;
  reset: () => void;
}

export const useSnapshotsStore = create<SnapshotsState>()((set, get) => ({
  snapshots: NO_SNAPSHOTS,
  supported: false,
  _hydrated: false,

  hydrate: async () => {
    try {
      const [rows, supported] = await Promise.all([
        idbGetAll<Snapshot>("bookmark-snapshots"),
        idbGet<{ key: string; value: unknown }>("kv", SUPPORTED_KEY),
      ]);
      set({
        snapshots: new Map(rows.map((row) => [row.bookmarkId, row])),
        supported: supported?.value === true,
        _hydrated: true,
      });
    } catch {
      // Snapshots are server data: the next pull brings them back.
      set({ _hydrated: true });
    }
  },

  mergeFromServer: async (response, fullPull) => {
    const supported = response.capabilities?.snapshots === true;
    const current = get().snapshots;
    const next = new Map(fullPull ? NO_SNAPSHOTS : current);
    for (const row of response.entities.snapshots ?? []) {
      const snapshot = fromServerSnapshot(row);
      if (snapshot) {
        next.set(snapshot.bookmarkId, snapshot);
      } else {
        next.delete(row.bookmark_id);
      }
    }
    for (const bookmark of response.entities.bookmarks) {
      if (bookmark.is_trashed === 2 || bookmark.deleted_at) {
        next.delete(bookmark.id);
      }
    }

    const ops: BulkWriteOp[] = [];
    for (const bookmarkId of current.keys()) {
      if (!next.has(bookmarkId)) {
        ops.push({ type: "delete", store: "bookmark-snapshots", key: bookmarkId });
      }
    }
    for (const [bookmarkId, snapshot] of next) {
      if (current.get(bookmarkId) !== snapshot) {
        ops.push({ type: "put", store: "bookmark-snapshots", value: snapshot });
      }
    }
    if (supported !== get().supported) {
      ops.push({ type: "put", store: "kv", value: { key: SUPPORTED_KEY, value: supported } });
    }
    if (ops.length === 0) {
      return;
    }
    await idbBulkWrite(ops);
    set({ snapshots: next, supported });
  },

  setSupported: async (supported) => {
    if (supported === get().supported) {
      return;
    }
    await idbBulkWrite([{ type: "put", store: "kv", value: { key: SUPPORTED_KEY, value: supported } }]);
    set({ supported });
  },

  reset: () => {
    set({ snapshots: NO_SNAPSHOTS, supported: false, _hydrated: true });
  },
}));
```

- [ ] **Step 4: Merge snapshots in the pull**

In `lib/workspace-lifecycle-coordinator.ts`:

Replace:

```ts
  mergeWorkspaces(): Promise<MergeSummary>;
  mergeGroups(): Promise<void>;
  mergeBookmarks(): Promise<void>;
  cleanTerminalAggregates(summary: MergeSummary): Promise<void>;
  clearRestoredConflictTrees(summary: MergeSummary): Promise<void>;
  confirmGuest(): Promise<void>;
```

with:

```ts
  mergeWorkspaces(): Promise<MergeSummary>;
  mergeGroups(): Promise<void>;
  mergeBookmarks(): Promise<void>;
  /** Snapshot rows follow the bookmarks they belong to. */
  mergeSnapshots?(): Promise<void>;
  cleanTerminalAggregates(summary: MergeSummary): Promise<void>;
  clearRestoredConflictTrees(summary: MergeSummary): Promise<void>;
  confirmGuest(): Promise<void>;
```

Replace:

```ts
    return false;
  }
  await dependencies.mergeBookmarks();
  if (!current()) {
    return false;
  }
```

with:

```ts
    return false;
  }
  await dependencies.mergeBookmarks();
  if (!current()) {
    return false;
  }
  await dependencies.mergeSnapshots?.();
  if (!current()) {
    return false;
  }
```

`App.tsx` hydrates and resets the store with the others, merges each pull's rows, and turns snapshots off when Firefox has no account data consent. In `entrypoints/newtab/App.tsx`:

Replace:

```tsx
import { useGroupsStore } from "@/store/groups-store";
import { useTabsStore } from "@/store/tabs-store";
import { useSettingsStore } from "@/store/settings-store";
import { usePlanStore, type QuotaResource } from "@/store/plan-store";
import { QuotaAlert } from "@/components/ui/quota-alert";
import { SyncRecoveryAlert } from "@/components/ui/sync-recovery-alert";
```

with:

```tsx
import { useGroupsStore } from "@/store/groups-store";
import { useTabsStore } from "@/store/tabs-store";
import { useSettingsStore } from "@/store/settings-store";
import { useSnapshotsStore } from "@/store/snapshots-store";
import { usePlanStore, type QuotaResource } from "@/store/plan-store";
import { QuotaAlert } from "@/components/ui/quota-alert";
import { SyncRecoveryAlert } from "@/components/ui/sync-recovery-alert";
```

Replace:

```tsx
  const authHydrated = useAuthStore((s) => s._hydrated);
  const groupsHydrated = useGroupsStore((s) => s._hydrated);
  const settingsHydrated = useSettingsStore((s) => s._hydrated);
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const user = useAuthStore((s) => s.user);
```

with:

```tsx
  const authHydrated = useAuthStore((s) => s._hydrated);
  const groupsHydrated = useGroupsStore((s) => s._hydrated);
  const settingsHydrated = useSettingsStore((s) => s._hydrated);
  const snapshotsHydrated = useSnapshotsStore((s) => s._hydrated);
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const user = useAuthStore((s) => s.user);
```

Replace:

```tsx
    workspaceHydrated &&
    authHydrated &&
    groupsHydrated &&
    settingsHydrated;
  const sessionStatus = resolveAuthSessionStatus({
    accessToken,
    refreshToken,
```

with:

```tsx
    workspaceHydrated &&
    authHydrated &&
    groupsHydrated &&
    settingsHydrated &&
    snapshotsHydrated;
  const sessionStatus = resolveAuthSessionStatus({
    accessToken,
    refreshToken,
```

Replace:

```tsx
      useWorkspaceStore.getState().hydrate(),
      useGroupsStore.getState().hydrate(),
      useSettingsStore.getState().hydrate(),
    ]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
```

with:

```tsx
      useWorkspaceStore.getState().hydrate(),
      useGroupsStore.getState().hydrate(),
      useSettingsStore.getState().hydrate(),
      useSnapshotsStore.getState().hydrate(),
    ]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
```

Replace:

```tsx
      useBookmarksStore.getState().reset();
      useGroupsStore.getState().reset();
      useSettingsStore.getState().reset();
      usePlanStore.getState().clear();
      syncConflictRegistry.reset();
    }
```

with:

```tsx
      useBookmarksStore.getState().reset();
      useGroupsStore.getState().reset();
      useSettingsStore.getState().reset();
      useSnapshotsStore.getState().reset();
      usePlanStore.getState().clear();
      syncConflictRegistry.reset();
    }
```

Replace:

```tsx
  // collection (requested at sign-in, or from the sidebar's sync status).
  const accountDataConsent = useAccountDataConsent();
  const syncEnabled = canStartSync(sessionStatus, serverUrl) && accountDataConsent === true;

  // Keep refs stable so the engine closure always reads the latest values
  // without needing to be recreated on each localSeq change.
```

with:

```tsx
  // collection (requested at sign-in, or from the sidebar's sync status).
  const accountDataConsent = useAccountDataConsent();
  const syncEnabled = canStartSync(sessionStatus, serverUrl) && accountDataConsent === true;

  // Firefox: without that consent, snapshot files must not load from the server either.
  useEffect(() => {
    if (accountDataConsent === false) {
      void useSnapshotsStore.getState().setSupported(false);
    }
  }, [accountDataConsent]);

  // Keep refs stable so the engine closure always reads the latest values
  // without needing to be recreated on each localSeq change.
```

Replace:

```tsx
          mergeWorkspaces: () => mergeWorkspacesRef.current(authoritativeResponse),
          mergeGroups: () => mergeGroupsRef.current(authoritativeResponse),
          mergeBookmarks: () => mergeBookmarksRef.current(authoritativeResponse),
          cleanTerminalAggregates: (workspaceMerge) =>
            blockPruneAndCleanTerminalAggregates(
              context,
```

with:

```tsx
          mergeWorkspaces: () => mergeWorkspacesRef.current(authoritativeResponse),
          mergeGroups: () => mergeGroupsRef.current(authoritativeResponse),
          mergeBookmarks: () => mergeBookmarksRef.current(authoritativeResponse),
          mergeSnapshots: () => useSnapshotsStore.getState().mergeFromServer(authoritativeResponse, authoritativeFullPull),
          cleanTerminalAggregates: (workspaceMerge) =>
            blockPruneAndCleanTerminalAggregates(
              context,
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
bun test test/snapshots-store.test.ts test/sync-pull-persistence.test.js test/context-menu-save-ack.test.tsx
bun run compile
```

Expected: 23 pass, 0 fail (`context-menu-save-ack` imports `App.tsx`). No type errors.

- [ ] **Step 6: Commit**

```bash
git add store/snapshots-store.ts lib/workspace-lifecycle-coordinator.ts entrypoints/newtab/App.tsx \
  test/snapshots-store.test.ts test/sync-pull-persistence.test.js
git commit -m "feat(snapshots): keep pulled snapshot rows in a store

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- store/snapshots-store.ts \
  lib/workspace-lifecycle-coordinator.ts entrypoints/newtab/App.tsx test/snapshots-store.test.ts \
  test/sync-pull-persistence.test.js
```

---

### Task 3: Snapshot actions, notices, and the storage alert

**Files:**
- Modify: `store/snapshots-store.ts`, `store/plan-store.ts`, `components/ui/quota-alert.tsx`, `entrypoints/newtab/App.tsx`, both `messages.json`
- Create: `components/dashboard/snapshot/snapshot-notice.tsx`
- Test: `test/snapshot-actions.test.ts`, `test/snapshot-alerts.test.tsx` (new), `test/plan-store.test.ts`

**Interfaces:**
- Consumes: the Task 1 endpoints and `ApiError.code`; `useAuthStore` (credentials and `silentRefresh`); `syncEngine.forceSync()`.
- Produces:
  - In `store/snapshots-store.ts`:
    - `SNAPSHOT_REQUEST_LIMIT = 100`, `SnapshotActionError`, `SnapshotRequestResult {queued, skipped, error}`, `SnapshotNotice {messageKey, tone}`;
    - store fields: `notice`, `request(ids)`, `saveSnapshot(id)`, `saveArchive(id)`, `deleteSnapshot(id): Promise<boolean>`, `deleteArchive(id): Promise<boolean>`, `readAuto(): Promise<boolean | null>`, `writeAuto(auto): Promise<boolean>`, `refresh()`, and `showNotice(notice)`.
  - In `store/plan-store.ts`: `snapshotStorageBytes: number | null` (persisted, cleared on logout), `showSnapshotQuotaAlert()`, and the `quotaAlert.resource` value `"snapshot_storage"`.
  - `SnapshotNotice`, mounted in `App.tsx` next to `QuotaAlert`.
  - Message keys: `quotaAlert_snapshotStorageFull`, `quotaAlert_snapshotsNotIncluded`, `snapshot_saving`, `snapshot_savingArchive`, `snapshot_deleted`, `snapshot_archiveDeleted`, `snapshot_tooSoon`, `snapshot_unsupportedLink`, `snapshot_notOnServer`, `snapshot_dailyLimit`, `snapshot_tooManyRequests`, `snapshot_archiveNeedsSnapshot`, and `snapshot_failed`.

- [ ] **Step 1: Write the failing tests**

The actions test replaces the snapshot endpoints with fakes that record each call. It uses fresh copies of the auth and plan stores and a fake sync engine.

Create `test/snapshot-actions.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { StateStorage } from "zustand/middleware";
import type { SnapshotRequestResponse } from "@/lib/api";
import { setupDom, teardownDom } from "./helpers/dom-environment";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

type ApiModule = typeof import("@/lib/api");
type Answer = (args: unknown[]) => Promise<unknown>;

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const sent: Array<{ method: string; args: unknown[] }> = [];
const answers = new Map<string, Answer>();
let forceSyncCalls = 0;
let ApiError: ApiModule["ApiError"];
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;

function memoryStorage(): StateStorage {
  const items = new Map<string, string>();
  return {
    getItem: async (name) => items.get(name) ?? null,
    setItem: async (name, value) => {
      items.set(name, value);
    },
    removeItem: async (name) => {
      items.delete(name);
    },
  };
}

/** A fake endpoint: records the call, then answers with `answers.get(method)`, or `{}`. */
function endpoint(method: string) {
  return (...args: unknown[]) => {
    sent.push({ method, args });
    return answers.get(method)?.(args) ?? Promise.resolve({});
  };
}

function queueFirstSkipRest(args: unknown[]): Promise<SnapshotRequestResponse> {
  const ids = args[2];
  if (!Array.isArray(ids)) {
    throw new Error("bookmark IDs missing");
  }
  const [first, ...rest] = ids.map(String);
  return Promise.resolve({ queued: [first], skipped: rest.map((id) => ({ bookmark_id: id, reason: "too_soon" })) });
}

beforeAll(async () => {
  setupDom();
  const storageArea = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  Reflect.set(globalThis, "chrome", { storage: { local: storageArea, session: storageArea }, runtime: { sendMessage: async () => {} } });
  await replacer.replace("@/lib/chrome-storage-adapter", { chromeStorageAdapter: memoryStorage() });
  const realApi = await importFresh<ApiModule>("lib/api.ts");
  ApiError = realApi.ApiError;
  await replacer.replace("@/lib/api", {
    ...realApi,
    api: {
      ...realApi.api,
      requestSnapshots: endpoint("requestSnapshots"),
      requestSnapshotArchive: endpoint("requestSnapshotArchive"),
      deleteSnapshot: endpoint("deleteSnapshot"),
      deleteSnapshotArchive: endpoint("deleteSnapshotArchive"),
      getSnapshotSettings: endpoint("getSnapshotSettings"),
      updateSnapshotSettings: endpoint("updateSnapshotSettings"),
      getPlan: () => new Promise(() => {}),
    },
  });
  const realEngine = await importFresh<typeof import("@/lib/sync-engine")>("lib/sync-engine.ts");
  await replacer.replace("@/lib/sync-engine", {
    ...realEngine,
    syncEngine: { forceSync: async () => { forceSyncCalls += 1; } },
  });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  await replacer.replace("@/store/plan-store", await importFresh<typeof import("@/store/plan-store")>("store/plan-store.ts"));
  ({ useAuthStore } = await import("@/store/auth-store"));
  ({ usePlanStore } = await import("@/store/plan-store"));
  ({ useSnapshotsStore } = await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
});

afterAll(async () => {
  useSnapshotsStore.getState().reset();
  usePlanStore.getState().clear();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  sent.length = 0;
  answers.clear();
  forceSyncCalls = 0;
  useSnapshotsStore.getState().reset();
  usePlanStore.getState().clear();
  useAuthStore.setState({ serverUrl: "https://sync.test", accessToken: "token", refreshToken: "refresh" });
});

const ids = (count: number) => Array.from({ length: count }, (_, index) => `b${index}`);

describe("snapshot requests", () => {
  test("send 100 bookmarks per request and add up the answers", async () => {
    answers.set("requestSnapshots", queueFirstSkipRest);
    const result = await useSnapshotsStore.getState().request(ids(250));
    expect(sent.map(({ args }) => Array.isArray(args[2]) ? args[2].length : 0)).toEqual([100, 100, 50]);
    expect(result.queued).toEqual(["b0", "b100", "b200"]);
    expect(result.skipped).toHaveLength(247);
    expect(result.error).toBeNull();
    expect(forceSyncCalls).toBe(1);
  });

  test("full storage stops the requests and shows the snapshot storage alert", async () => {
    usePlanStore.setState({ limits: { max_workspaces: 1, max_bookmarks: 10, max_collections: 1, max_tags: 1, max_saved_groups: 1, trash_grace_days: 30, max_snapshot_storage_mb: 0 } });
    let calls = 0;
    answers.set("requestSnapshots", (args) => {
      calls += 1;
      return calls === 1 ? queueFirstSkipRest(args) : Promise.reject(new ApiError("snapshot storage is full", 403, undefined, undefined, "quota_exceeded"));
    });
    const result = await useSnapshotsStore.getState().request(ids(250));
    expect(sent).toHaveLength(2);
    expect(result.queued).toEqual(["b0"]);
    expect(result.error).toBe("quota_exceeded");
    expect(usePlanStore.getState().quotaAlert).toEqual({ resource: "snapshot_storage", limit: 0 });
    expect(useSnapshotsStore.getState().notice).toBeNull();
  });

  test("saving one snapshot reports the outcome", async () => {
    const outcomes: Array<[Answer, string]> = [
      [() => Promise.resolve({ queued: ["b1"], skipped: [] }), "snapshot_saving"],
      [() => Promise.resolve({ queued: [], skipped: [{ bookmark_id: "b1", reason: "too_soon" }] }), "snapshot_tooSoon"],
      [() => Promise.resolve({ queued: [], skipped: [{ bookmark_id: "b1", reason: "unsupported" }] }), "snapshot_unsupportedLink"],
      [() => Promise.resolve({ queued: [], skipped: [{ bookmark_id: "b1", reason: "not_found" }] }), "snapshot_notOnServer"],
      [() => Promise.reject(new ApiError("slow down", 429)), "snapshot_tooManyRequests"],
      [() => Promise.reject(new ApiError("Network request failed", 0)), "snapshot_failed"],
    ];
    for (const [answer, messageKey] of outcomes) {
      answers.set("requestSnapshots", answer);
      await useSnapshotsStore.getState().saveSnapshot("b1");
      expect(useSnapshotsStore.getState().notice?.messageKey).toBe(messageKey);
    }
  });

  test("an expired access token is refreshed once", async () => {
    useAuthStore.setState({
      silentRefresh: async () => {
        useAuthStore.setState({ accessToken: "fresh" });
        return true;
      },
    });
    answers.set("requestSnapshots", (args) =>
      args[1] === "fresh" ? Promise.resolve({ queued: ["b1"], skipped: [] }) : Promise.reject(new ApiError("expired", 401)),
    );
    const result = await useSnapshotsStore.getState().request(["b1"]);
    expect(sent.map(({ args }) => args[1])).toEqual(["token", "fresh"]);
    expect(result.queued).toEqual(["b1"]);
  });

  test("nothing is sent while signed out", async () => {
    useAuthStore.setState({ accessToken: null });
    const result = await useSnapshotsStore.getState().request(["b1"]);
    expect(sent).toEqual([]);
    expect(result.error).toBe("failed");
  });
});

describe("full-page archives and deletion", () => {
  test("an archive that is already queued counts as queued", async () => {
    answers.set("requestSnapshotArchive", () => Promise.reject(new ApiError("already queued", 409, undefined, undefined, "already_queued")));
    await useSnapshotsStore.getState().saveArchive("b1");
    expect(useSnapshotsStore.getState().notice).toEqual({ messageKey: "snapshot_savingArchive", tone: "success" });

    answers.set("requestSnapshotArchive", () => Promise.reject(new ApiError("no page snapshot", 409, undefined, undefined, "no_snapshot")));
    await useSnapshotsStore.getState().saveArchive("b1");
    expect(useSnapshotsStore.getState().notice).toEqual({ messageKey: "snapshot_archiveNeedsSnapshot", tone: "error" });

    answers.set("requestSnapshotArchive", () => Promise.reject(new ApiError("daily limit", 429, undefined, undefined, "daily_limit")));
    await useSnapshotsStore.getState().saveArchive("b1");
    expect(useSnapshotsStore.getState().notice?.messageKey).toBe("snapshot_dailyLimit");
  });

  test("deleting a snapshot another device already deleted succeeds", async () => {
    answers.set("deleteSnapshot", () => Promise.reject(new ApiError("snapshot not found", 404)));
    expect(await useSnapshotsStore.getState().deleteSnapshot("b1")).toBe(true);
    expect(useSnapshotsStore.getState().notice?.messageKey).toBe("snapshot_deleted");

    answers.set("deleteSnapshotArchive", () => Promise.resolve(undefined));
    expect(await useSnapshotsStore.getState().deleteArchive("b1")).toBe(true);
    expect(useSnapshotsStore.getState().notice?.messageKey).toBe("snapshot_archiveDeleted");

    answers.set("deleteSnapshot", () => Promise.reject(new ApiError("snapshot request failed", 500)));
    expect(await useSnapshotsStore.getState().deleteSnapshot("b1")).toBe(false);
    expect(useSnapshotsStore.getState().notice).toEqual({ messageKey: "snapshot_failed", tone: "error" });
  });
});

describe("automatic snapshots setting", () => {
  test("reads and writes through the server", async () => {
    answers.set("getSnapshotSettings", () => Promise.resolve({ auto: true }));
    expect(await useSnapshotsStore.getState().readAuto()).toBe(true);
    answers.set("getSnapshotSettings", () => Promise.reject(new ApiError("unavailable", 503)));
    expect(await useSnapshotsStore.getState().readAuto()).toBeNull();

    answers.set("updateSnapshotSettings", (args) => Promise.resolve({ auto: args[2] }));
    expect(await useSnapshotsStore.getState().writeAuto(false)).toBe(true);
    expect(sent.at(-1)?.args[2]).toBe(false);
    answers.set("updateSnapshotSettings", () => Promise.reject(new ApiError("unavailable", 503)));
    expect(await useSnapshotsStore.getState().writeAuto(true)).toBe(false);
  });
});
```

Create `test/snapshot-alerts.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, render, setupDom, teardownDom, type AppModules } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let QuotaAlert: typeof import("@/components/ui/quota-alert").QuotaAlert;
let SnapshotNotice: typeof import("@/components/dashboard/snapshot/snapshot-notice").SnapshotNotice;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ usePlanStore } = await import("@/store/plan-store"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  ({ QuotaAlert } = await importFresh<typeof import("@/components/ui/quota-alert")>("components/ui/quota-alert.tsx"));
  ({ SnapshotNotice } = await importFresh<typeof import("@/components/dashboard/snapshot/snapshot-notice")>(
    "components/dashboard/snapshot/snapshot-notice.tsx",
  ));
});

afterAll(async () => {
  usePlanStore.getState().clear();
  useSnapshotsStore.getState().reset();
  replacer.restore();
  await teardownDom();
});

describe("snapshot alerts", () => {
  test("the quota alert says whether storage is full or the plan has no snapshots", () => {
    const view = render(app, createElement(QuotaAlert));
    try {
      act(() => {
        usePlanStore.setState({ quotaAlert: { resource: "snapshot_storage", limit: 0 } });
      });
      expect(view.container.textContent).toBe("quotaAlert_snapshotsNotIncluded");
      act(() => {
        usePlanStore.setState({ quotaAlert: { resource: "snapshot_storage", limit: 512 } });
      });
      expect(view.container.textContent).toBe("quotaAlert_snapshotStorageFull");
    } finally {
      view.unmount();
    }
  });

  test("a snapshot notice shows the last action's outcome", () => {
    const view = render(app, createElement(SnapshotNotice));
    try {
      expect(view.container.textContent).toBe("");
      act(() => {
        useSnapshotsStore.getState().showNotice({ messageKey: "snapshot_saving", tone: "success" });
      });
      const notice = view.container.querySelector('[role="status"]');
      expect(notice?.textContent).toBe("snapshot_saving");
    } finally {
      view.unmount();
    }
  });
});
```

In `test/plan-store.test.ts`:

Replace:

```ts
      expect(usePlanStore.getState().inUseUsage).toBeNull();
    });

    test("permanent deletion releases retained total and recycle-bin usage together", async () => {
      const { usePlanStore } = await importPlanStore();
      usePlanStore.setState({
```

with:

```ts
      expect(usePlanStore.getState().inUseUsage).toBeNull();
    });

    test("keeps the snapshot storage usage until logout", async () => {
      getPlanMock.mockImplementationOnce(async () => ({ ...planResponse, snapshot_storage_bytes: 4096 }));
      const { usePlanStore } = await importPlanStore();

      await usePlanStore.getState().fetchPlan();

      expect(usePlanStore.getState().snapshotStorageBytes).toBe(4096);
      expect(JSON.parse(persistedPlanValue ?? "{}").state.snapshotStorageBytes).toBe(4096);
      usePlanStore.getState().clear();
      expect(usePlanStore.getState().snapshotStorageBytes).toBeNull();
    });

    test("the snapshot storage alert carries the plan's storage limit", async () => {
      const { usePlanStore } = await importPlanStore();

      usePlanStore.setState({ limits: { ...planResponse.limits, max_snapshot_storage_mb: 0 } });
      usePlanStore.getState().showSnapshotQuotaAlert();
      expect(usePlanStore.getState().quotaAlert).toEqual({ resource: "snapshot_storage", limit: 0 });

      usePlanStore.setState({ limits: planResponse.limits });
      usePlanStore.getState().showSnapshotQuotaAlert();
      expect(usePlanStore.getState().quotaAlert).toEqual({ resource: "snapshot_storage", limit: -1 });
      usePlanStore.getState().clear();
    });

    test("permanent deletion releases retained total and recycle-bin usage together", async () => {
      const { usePlanStore } = await importPlanStore();
      usePlanStore.setState({
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test test/snapshot-actions.test.ts test/snapshot-alerts.test.tsx test/plan-store.test.ts
```

Expected: 0 pass, 10 fail, including:
- `useSnapshotsStore.getState().request is not a function` (likewise `saveSnapshot`, `saveArchive`, `deleteSnapshot`, and `readAuto`);
- `Cannot find module '../../components/dashboard/snapshot/snapshot-notice.tsx?fresh=…'`;
- `test/plan-store.test.ts did not pass in its own process`, which reports `Expected: 4096 Received: undefined` and `showSnapshotQuotaAlert is not a function`.

- [ ] **Step 3: Add storage usage and the snapshot alert to the plan store**

In `store/plan-store.ts`:

Replace:

```ts
export type QuotaResource = "bookmark" | "collection" | "tag" | "workspace" | "saved_group";

interface QuotaAlert {
  resource: QuotaResource;
  limit: number;
}
```

with:

```ts
export type QuotaResource = "bookmark" | "collection" | "tag" | "workspace" | "saved_group";

interface QuotaAlert {
  /** "snapshot_storage" when a snapshot request found the storage full or the plan without snapshots. */
  resource: QuotaResource | "snapshot_storage";
  limit: number;
}
```

Replace:

```ts
  usage: PlanUsage | null;
  trashUsage: PlanUsage | null;
  inUseUsage: PlanUsage | null;
  fetchedAt: number | null;
  isFetching: boolean;
  quotaAlert: QuotaAlert | null;
```

with:

```ts
  usage: PlanUsage | null;
  trashUsage: PlanUsage | null;
  inUseUsage: PlanUsage | null;
  /** The size of the user's snapshot files in bytes; null until a server with snapshots reports it. */
  snapshotStorageBytes: number | null;
  fetchedAt: number | null;
  isFetching: boolean;
  quotaAlert: QuotaAlert | null;
```

Replace:

```ts
  restoreUsageFromTrash: (resource: QuotaResource, by?: number) => void;
  setGuestUsage: (breakdown: QuotaUsageBreakdown) => void;
  showQuotaAlert: (resource: QuotaResource) => void;
  invalidatePendingFetch: () => void;
  clear: () => void;
}
```

with:

```ts
  restoreUsageFromTrash: (resource: QuotaResource, by?: number) => void;
  setGuestUsage: (breakdown: QuotaUsageBreakdown) => void;
  showQuotaAlert: (resource: QuotaResource) => void;
  /** Reports a 403 quota_exceeded from a snapshot request. */
  showSnapshotQuotaAlert: () => void;
  invalidatePendingFetch: () => void;
  clear: () => void;
}
```

Replace:

```ts
let _alertTimer: ReturnType<typeof setTimeout> | null = null;
let _planRequestGeneration = 0;

interface InFlightPlanRequest {
  serverUrl: string;
  accessToken: string;
```

with:

```ts
let _alertTimer: ReturnType<typeof setTimeout> | null = null;
let _planRequestGeneration = 0;

const QUOTA_ALERT_MS = 3000;

interface InFlightPlanRequest {
  serverUrl: string;
  accessToken: string;
```

Replace:

```ts
      usage: null,
      trashUsage: null,
      inUseUsage: null,
      fetchedAt: null,
      isFetching: false,
      quotaAlert: null,
```

with:

```ts
      usage: null,
      trashUsage: null,
      inUseUsage: null,
      snapshotStorageBytes: null,
      fetchedAt: null,
      isFetching: false,
      quotaAlert: null,
```

Replace:

```ts
              usage: breakdown.total,
              trashUsage: breakdown.trash,
              inUseUsage: breakdown.inUse,
              fetchedAt: Date.now(),
              isFetching: false,
            });
```

with:

```ts
              usage: breakdown.total,
              trashUsage: breakdown.trash,
              inUseUsage: breakdown.inUse,
              snapshotStorageBytes: data.snapshot_storage_bytes ?? null,
              fetchedAt: Date.now(),
              isFetching: false,
            });
```

Replace:

```ts
        _alertTimer = setTimeout(() => {
          set({ quotaAlert: null });
          _alertTimer = null;
        }, 3000);
      },

      // Bumps the request generation without clearing displayed state, so a
```

with:

```ts
        _alertTimer = setTimeout(() => {
          set({ quotaAlert: null });
          _alertTimer = null;
        }, QUOTA_ALERT_MS);
      },

      showSnapshotQuotaAlert: () => {
        if (_alertTimer !== null) { clearTimeout(_alertTimer); }
        // An unknown limit reads as "full": a plan without snapshots reports 0.
        const limit = get().limits?.max_snapshot_storage_mb ?? -1;
        set({ quotaAlert: { resource: "snapshot_storage", limit } });
        _alertTimer = setTimeout(() => {
          set({ quotaAlert: null });
          _alertTimer = null;
        }, QUOTA_ALERT_MS);
      },

      // Bumps the request generation without clearing displayed state, so a
```

Replace:

```ts
          usage: null,
          trashUsage: null,
          inUseUsage: null,
          fetchedAt: null,
          isFetching: false,
          quotaAlert: null,
```

with:

```ts
          usage: null,
          trashUsage: null,
          inUseUsage: null,
          snapshotStorageBytes: null,
          fetchedAt: null,
          isFetching: false,
          quotaAlert: null,
```

Replace:

```ts
        usage: state.usage,
        trashUsage: state.trashUsage,
        inUseUsage: state.inUseUsage,
        fetchedAt: state.fetchedAt,
      }),
    },
```

with:

```ts
        usage: state.usage,
        trashUsage: state.trashUsage,
        inUseUsage: state.inUseUsage,
        snapshotStorageBytes: state.snapshotStorageBytes,
        fetchedAt: state.fetchedAt,
      }),
    },
```

In `components/ui/quota-alert.tsx`:

Replace:

```tsx
  const inUseUsage = usePlanStore((s) => s.inUseUsage);
  if (!alert) { return null; }

  const usageKey = USAGE_KEYS[alert.resource];
  const substitutions = [
    t(LABEL_KEYS[alert.resource]),
    alert.limit.toString(),
    (usage?.[usageKey] ?? 0).toString(),
    (inUseUsage?.[usageKey] ?? 0).toString(),
    (trashUsage?.[usageKey] ?? 0).toString(),
  ];

  return (
    <Alert variant="info" className="fixed top-4 left-1/2 -translate-x-1/2 z-100 w-auto shadow-lg animate-in fade-in slide-in-from-top-2 pointer-events-none whitespace-nowrap">
      <AlertCircle className="h-4 w-4" />
      <AlertDescription>{t("quotaAlert_limitReached", substitutions)}</AlertDescription>
    </Alert>
  );
}
```

with:

```tsx
  const inUseUsage = usePlanStore((s) => s.inUseUsage);
  if (!alert) { return null; }

  let message: string;
  if (alert.resource === "snapshot_storage") {
    message = t(alert.limit === 0 ? "quotaAlert_snapshotsNotIncluded" : "quotaAlert_snapshotStorageFull");
  } else {
    const usageKey = USAGE_KEYS[alert.resource];
    message = t("quotaAlert_limitReached", [
      t(LABEL_KEYS[alert.resource]),
      alert.limit.toString(),
      (usage?.[usageKey] ?? 0).toString(),
      (inUseUsage?.[usageKey] ?? 0).toString(),
      (trashUsage?.[usageKey] ?? 0).toString(),
    ]);
  }

  return (
    <Alert variant="info" className="fixed top-4 left-1/2 -translate-x-1/2 z-100 w-auto shadow-lg animate-in fade-in slide-in-from-top-2 pointer-events-none whitespace-nowrap">
      <AlertCircle className="h-4 w-4" />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
```

- [ ] **Step 4: Add the actions to the snapshots store**

The actions call the server with the current credentials, refresh an expired access token once, and report the outcome:
- `quota_exceeded` goes to the quota alert, and the plan is fetched again;
- every other outcome becomes a notice.

`request` sends 100 bookmarks per call and stops at the first error. After any change, `refresh()` pulls, so the rows show it without waiting for the server's event.

Replace the whole of `store/snapshots-store.ts` with:

```ts
import { create } from "zustand";
import { api, ApiError, type SkippedSnapshot, type SyncPullResponse } from "@/lib/api";
import { idbBulkWrite, idbGet, idbGetAll, type BulkWriteOp } from "@/lib/idb";
import { fromServerSnapshot, type Snapshot } from "@/lib/snapshots";
import { syncEngine } from "@/lib/sync-engine";
import { useAuthStore } from "@/store/auth-store";
import { usePlanStore } from "@/store/plan-store";

/** The kv entry that remembers `capabilities.snapshots`, so entry points show before the first pull. */
const SUPPORTED_KEY = "snapshots-supported";

/** Bookmarks one POST /snapshots request may carry. */
export const SNAPSHOT_REQUEST_LIMIT = 100;

const NOTICE_MS = 3000;

const NO_SNAPSHOTS: ReadonlyMap<string, Snapshot> = new Map();

export type SnapshotActionError =
  | "quota_exceeded"
  | "daily_limit"
  | "too_many_requests"
  | "not_found"
  | "no_snapshot"
  | "failed";

export interface SnapshotRequestResult {
  queued: string[];
  skipped: SkippedSnapshot[];
  /** Why the requests stopped; batches answered before it still count. */
  error: SnapshotActionError | null;
}

/** A floating notice about a snapshot action; SnapshotNotice shows it for three seconds. */
export interface SnapshotNotice {
  messageKey: string;
  tone: "success" | "error";
}

/** The quota alert reports quota_exceeded, so it has no notice. */
const ERROR_NOTICES: Record<Exclude<SnapshotActionError, "quota_exceeded">, string> = {
  daily_limit: "snapshot_dailyLimit",
  too_many_requests: "snapshot_tooManyRequests",
  not_found: "snapshot_notOnServer",
  no_snapshot: "snapshot_archiveNeedsSnapshot",
  failed: "snapshot_failed",
};

const SKIP_NOTICES: Record<string, string> = {
  not_found: "snapshot_notOnServer",
  too_soon: "snapshot_tooSoon",
  unsupported: "snapshot_unsupportedLink",
  daily_limit: "snapshot_dailyLimit",
};

let _noticeTimer: ReturnType<typeof setTimeout> | null = null;

function actionError(error: unknown): SnapshotActionError {
  if (!(error instanceof ApiError)) {
    return "failed";
  }
  if (error.status === 403 && error.code === "quota_exceeded") {
    return "quota_exceeded";
  }
  if (error.status === 429) {
    return error.code === "daily_limit" ? "daily_limit" : "too_many_requests";
  }
  if (error.status === 404) {
    return "not_found";
  }
  if (error.status === 409 && error.code === "no_snapshot") {
    return "no_snapshot";
  }
  return "failed";
}

/** Calls the sync server with the current credentials, refreshing an expired access token once. */
async function callServer<T>(call: (serverUrl: string, accessToken: string) => Promise<T>): Promise<T> {
  const { serverUrl, accessToken } = useAuthStore.getState();
  if (!serverUrl || !accessToken) {
    throw new ApiError("Not signed in", 0);
  }
  try {
    return await call(serverUrl, accessToken);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || !(await useAuthStore.getState().silentRefresh())) {
      throw error;
    }
    const refreshed = useAuthStore.getState();
    if (!refreshed.accessToken) {
      throw error;
    }
    return call(refreshed.serverUrl, refreshed.accessToken);
  }
}

function reportQuotaExceeded(): void {
  usePlanStore.getState().showSnapshotQuotaAlert();
  void usePlanStore.getState().fetchPlan();
}

interface SnapshotsState {
  /** Snapshot rows by bookmark ID, as the server last sent them. Never pushed. */
  snapshots: ReadonlyMap<string, Snapshot>;
  /** The server has snapshot storage and a queue. While false, every snapshot entry point is hidden. */
  supported: boolean;
  notice: SnapshotNotice | null;
  _hydrated: boolean;
  hydrate: () => Promise<void>;
  /**
   * Applies a pull: changed rows, "deleted" rows, rows of permanently deleted
   * bookmarks, and the capability. A full pull carries every row, so it
   * replaces the rows instead.
   */
  mergeFromServer: (response: SyncPullResponse, fullPull: boolean) => Promise<void>;
  setSupported: (supported: boolean) => Promise<void>;
  reset: () => void;

  /** Saves or updates snapshots, 100 bookmarks per request. Stops at the first error. */
  request: (bookmarkIds: readonly string[]) => Promise<SnapshotRequestResult>;
  /** Saves or updates one bookmark's snapshot and reports the outcome in a notice. */
  saveSnapshot: (bookmarkId: string) => Promise<void>;
  /** Saves or updates one bookmark's full-page archive and reports the outcome. */
  saveArchive: (bookmarkId: string) => Promise<void>;
  /** Deletes a snapshot with its archive; true once the server has no snapshot. */
  deleteSnapshot: (bookmarkId: string) => Promise<boolean>;
  deleteArchive: (bookmarkId: string) => Promise<boolean>;
  /** The "Save snapshots automatically" setting, or null when the server cannot be reached. */
  readAuto: () => Promise<boolean | null>;
  /** Changes the setting; false when the server did not take the change. */
  writeAuto: (auto: boolean) => Promise<boolean>;
  /** Pulls now, so the rows show a change the server just made. */
  refresh: () => Promise<void>;
  showNotice: (notice: SnapshotNotice) => void;
}

export const useSnapshotsStore = create<SnapshotsState>()((set, get) => {
  const showError = (error: SnapshotActionError) => {
    if (error !== "quota_exceeded") {
      get().showNotice({ messageKey: ERROR_NOTICES[error], tone: "error" });
    }
  };

  return {
    snapshots: NO_SNAPSHOTS,
    supported: false,
    notice: null,
    _hydrated: false,

    hydrate: async () => {
      try {
        const [rows, supported] = await Promise.all([
          idbGetAll<Snapshot>("bookmark-snapshots"),
          idbGet<{ key: string; value: unknown }>("kv", SUPPORTED_KEY),
        ]);
        set({
          snapshots: new Map(rows.map((row) => [row.bookmarkId, row])),
          supported: supported?.value === true,
          _hydrated: true,
        });
      } catch {
        // Snapshots are server data: the next pull brings them back.
        set({ _hydrated: true });
      }
    },

    mergeFromServer: async (response, fullPull) => {
      const supported = response.capabilities?.snapshots === true;
      const current = get().snapshots;
      const next = new Map(fullPull ? NO_SNAPSHOTS : current);
      for (const row of response.entities.snapshots ?? []) {
        const snapshot = fromServerSnapshot(row);
        if (snapshot) {
          next.set(snapshot.bookmarkId, snapshot);
        } else {
          next.delete(row.bookmark_id);
        }
      }
      for (const bookmark of response.entities.bookmarks) {
        if (bookmark.is_trashed === 2 || bookmark.deleted_at) {
          next.delete(bookmark.id);
        }
      }

      const ops: BulkWriteOp[] = [];
      for (const bookmarkId of current.keys()) {
        if (!next.has(bookmarkId)) {
          ops.push({ type: "delete", store: "bookmark-snapshots", key: bookmarkId });
        }
      }
      for (const [bookmarkId, snapshot] of next) {
        if (current.get(bookmarkId) !== snapshot) {
          ops.push({ type: "put", store: "bookmark-snapshots", value: snapshot });
        }
      }
      if (supported !== get().supported) {
        ops.push({ type: "put", store: "kv", value: { key: SUPPORTED_KEY, value: supported } });
      }
      if (ops.length === 0) {
        return;
      }
      await idbBulkWrite(ops);
      set({ snapshots: next, supported });
    },

    setSupported: async (supported) => {
      if (supported === get().supported) {
        return;
      }
      await idbBulkWrite([{ type: "put", store: "kv", value: { key: SUPPORTED_KEY, value: supported } }]);
      set({ supported });
    },

    reset: () => {
      if (_noticeTimer !== null) {
        clearTimeout(_noticeTimer);
        _noticeTimer = null;
      }
      set({ snapshots: NO_SNAPSHOTS, supported: false, notice: null, _hydrated: true });
    },

    request: async (bookmarkIds) => {
      const result: SnapshotRequestResult = { queued: [], skipped: [], error: null };
      for (let start = 0; start < bookmarkIds.length; start += SNAPSHOT_REQUEST_LIMIT) {
        const batch = bookmarkIds.slice(start, start + SNAPSHOT_REQUEST_LIMIT);
        try {
          const response = await callServer((serverUrl, accessToken) => api.requestSnapshots(serverUrl, accessToken, batch));
          result.queued.push(...response.queued);
          result.skipped.push(...response.skipped);
        } catch (error) {
          result.error = actionError(error);
          break;
        }
      }
      if (result.error === "quota_exceeded") {
        reportQuotaExceeded();
      }
      if (result.queued.length > 0) {
        void get().refresh();
      }
      return result;
    },

    saveSnapshot: async (bookmarkId) => {
      const result = await get().request([bookmarkId]);
      if (result.error) {
        showError(result.error);
        return;
      }
      const [skipped] = result.skipped;
      if (skipped) {
        get().showNotice({ messageKey: SKIP_NOTICES[skipped.reason] ?? "snapshot_failed", tone: "error" });
        return;
      }
      get().showNotice({ messageKey: "snapshot_saving", tone: "success" });
    },

    saveArchive: async (bookmarkId) => {
      try {
        await callServer((serverUrl, accessToken) => api.requestSnapshotArchive(serverUrl, accessToken, bookmarkId));
      } catch (error) {
        // An archive that is already queued is what the user asked for.
        if (!(error instanceof ApiError && error.status === 409 && error.code === "already_queued")) {
          const reason = actionError(error);
          if (reason === "quota_exceeded") {
            reportQuotaExceeded();
          }
          showError(reason);
          return;
        }
      }
      get().showNotice({ messageKey: "snapshot_savingArchive", tone: "success" });
      void get().refresh();
    },

    deleteSnapshot: async (bookmarkId) => {
      try {
        await callServer((serverUrl, accessToken) => api.deleteSnapshot(serverUrl, accessToken, bookmarkId));
      } catch (error) {
        // 404: another device already deleted it.
        if (actionError(error) !== "not_found") {
          showError(actionError(error));
          return false;
        }
      }
      get().showNotice({ messageKey: "snapshot_deleted", tone: "success" });
      void get().refresh();
      void usePlanStore.getState().fetchPlan();
      return true;
    },

    deleteArchive: async (bookmarkId) => {
      try {
        await callServer((serverUrl, accessToken) => api.deleteSnapshotArchive(serverUrl, accessToken, bookmarkId));
      } catch (error) {
        if (actionError(error) !== "not_found") {
          showError(actionError(error));
          return false;
        }
      }
      get().showNotice({ messageKey: "snapshot_archiveDeleted", tone: "success" });
      void get().refresh();
      void usePlanStore.getState().fetchPlan();
      return true;
    },

    readAuto: async () => {
      try {
        return (await callServer((serverUrl, accessToken) => api.getSnapshotSettings(serverUrl, accessToken))).auto;
      } catch {
        return null;
      }
    },

    writeAuto: async (auto) => {
      try {
        const settings = await callServer((serverUrl, accessToken) => api.updateSnapshotSettings(serverUrl, accessToken, auto));
        return settings.auto === auto;
      } catch {
        return false;
      }
    },

    refresh: async () => {
      await syncEngine?.forceSync().catch(() => {});
    },

    showNotice: (notice) => {
      if (_noticeTimer !== null) {
        clearTimeout(_noticeTimer);
      }
      set({ notice });
      _noticeTimer = setTimeout(() => {
        set({ notice: null });
        _noticeTimer = null;
      }, NOTICE_MS);
    },
  };
});
```

- [ ] **Step 5: Show snapshot notices**

Create `components/dashboard/snapshot/snapshot-notice.tsx`:

```tsx
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useTranslation } from "@/hooks/use-translation";
import { useSnapshotsStore } from "@/store/snapshots-store";

/** The outcome of the last snapshot action, mounted once next to QuotaAlert. */
export function SnapshotNotice() {
  const { t } = useTranslation();
  const notice = useSnapshotsStore((s) => s.notice);
  if (!notice) {
    return null;
  }
  const Icon = notice.tone === "error" ? AlertCircle : CheckCircle2;
  return (
    <Alert
      role="status"
      variant={notice.tone === "error" ? "destructive" : "default"}
      className="fixed top-4 left-1/2 -translate-x-1/2 z-100 w-auto shadow-lg animate-in fade-in slide-in-from-top-2 pointer-events-none whitespace-nowrap"
    >
      <Icon />
      <AlertDescription>{t(notice.messageKey)}</AlertDescription>
    </Alert>
  );
}
```

In `entrypoints/newtab/App.tsx`:

Replace:

```tsx
import { useSnapshotsStore } from "@/store/snapshots-store";
import { usePlanStore, type QuotaResource } from "@/store/plan-store";
import { QuotaAlert } from "@/components/ui/quota-alert";
import { SyncRecoveryAlert } from "@/components/ui/sync-recovery-alert";
import { useTranslation } from "@/hooks/use-translation";
import { useAccountDataConsent } from "@/hooks/use-account-data-consent";
```

with:

```tsx
import { useSnapshotsStore } from "@/store/snapshots-store";
import { usePlanStore, type QuotaResource } from "@/store/plan-store";
import { QuotaAlert } from "@/components/ui/quota-alert";
import { SnapshotNotice } from "@/components/dashboard/snapshot/snapshot-notice";
import { SyncRecoveryAlert } from "@/components/ui/sync-recovery-alert";
import { useTranslation } from "@/hooks/use-translation";
import { useAccountDataConsent } from "@/hooks/use-account-data-consent";
```

Replace:

```tsx
    <ThemeProvider>
      <StoreGate>
        <QuotaAlert />
        <SyncProvider>
          {(syncStatus, onForceSync, syncErrorMessage) => (
            <HashRouter>
```

with:

```tsx
    <ThemeProvider>
      <StoreGate>
        <QuotaAlert />
        <SnapshotNotice />
        <SyncProvider>
          {(syncStatus, onForceSync, syncErrorMessage) => (
            <HashRouter>
```

- [ ] **Step 6: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
        "content": "$5"
      }
    }
  },
  "sync_idle": {
    "message": "Synced"
```

with:

```json
        "content": "$5"
      }
    }
  },
  "quotaAlert_snapshotStorageFull": {
    "message": "Snapshot storage is full. Delete snapshots or upgrade your plan to save more."
  },
  "quotaAlert_snapshotsNotIncluded": {
    "message": "Your plan doesn't include web snapshots."
  },
  "snapshot_saving": {
    "message": "Saving a snapshot of the page"
  },
  "snapshot_savingArchive": {
    "message": "Saving a full-page archive"
  },
  "snapshot_deleted": {
    "message": "Snapshot deleted"
  },
  "snapshot_archiveDeleted": {
    "message": "Full-page archive deleted"
  },
  "snapshot_tooSoon": {
    "message": "A snapshot of this page was requested less than 10 minutes ago"
  },
  "snapshot_unsupportedLink": {
    "message": "This link can't be saved as a snapshot"
  },
  "snapshot_notOnServer": {
    "message": "This bookmark hasn't synced yet. Try again in a moment."
  },
  "snapshot_dailyLimit": {
    "message": "You've reached today's snapshot limit"
  },
  "snapshot_tooManyRequests": {
    "message": "Too many requests. Try again in a moment."
  },
  "snapshot_archiveNeedsSnapshot": {
    "message": "Save a snapshot of the page first"
  },
  "snapshot_failed": {
    "message": "Couldn't reach the sync server. Try again."
  },
  "sync_idle": {
    "message": "Synced"
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
        "content": "$5"
      }
    }
  },
  "sync_idle": {
    "message": "已同步"
```

with:

```json
        "content": "$5"
      }
    }
  },
  "quotaAlert_snapshotStorageFull": {
    "message": "快照存储空间已满。删除部分快照或升级套餐后才能继续保存。"
  },
  "quotaAlert_snapshotsNotIncluded": {
    "message": "当前套餐不包含网页快照。"
  },
  "snapshot_saving": {
    "message": "正在保存页面快照"
  },
  "snapshot_savingArchive": {
    "message": "正在保存完整存档"
  },
  "snapshot_deleted": {
    "message": "快照已删除"
  },
  "snapshot_archiveDeleted": {
    "message": "完整存档已删除"
  },
  "snapshot_tooSoon": {
    "message": "10 分钟内已请求过此页面的快照"
  },
  "snapshot_unsupportedLink": {
    "message": "此链接无法保存为快照"
  },
  "snapshot_notOnServer": {
    "message": "此书签尚未同步，请稍后再试。"
  },
  "snapshot_dailyLimit": {
    "message": "今天的快照次数已用完"
  },
  "snapshot_tooManyRequests": {
    "message": "请求过于频繁，请稍后再试。"
  },
  "snapshot_archiveNeedsSnapshot": {
    "message": "请先保存页面快照"
  },
  "snapshot_failed": {
    "message": "无法连接同步服务器，请重试。"
  },
  "sync_idle": {
    "message": "已同步"
```

- [ ] **Step 7: Run the tests to verify they pass**

```bash
bun test test/snapshot-actions.test.ts test/snapshot-alerts.test.tsx test/plan-store.test.ts test/snapshots-store.test.ts
bun run compile
```

Expected: 18 pass, 0 fail (`plan-store.test.ts` counts as one test that runs its 12 in a separate process). No type errors.

- [ ] **Step 8: Commit**

```bash
git add store/snapshots-store.ts store/plan-store.ts components/ui/quota-alert.tsx \
  components/dashboard/snapshot/snapshot-notice.tsx entrypoints/newtab/App.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json \
  test/snapshot-actions.test.ts test/snapshot-alerts.test.tsx test/plan-store.test.ts
git commit -m "feat(snapshots): add snapshot actions, notices, and the storage alert

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- store/snapshots-store.ts store/plan-store.ts \
  components/ui/quota-alert.tsx components/dashboard/snapshot/snapshot-notice.tsx entrypoints/newtab/App.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/snapshot-actions.test.ts \
  test/snapshot-alerts.test.tsx test/plan-store.test.ts
```

---

### Task 4: Card icons, covers, and menu items

**Files:**
- Create: `hooks/use-snapshots-enabled.ts`, `components/dashboard/snapshot/snapshot-badges.tsx`, `components/dashboard/snapshot/snapshot-menu-items.tsx`
- Modify:
  - `components/dashboard/shared/menu-primitives.tsx`, `components/dashboard/shared/bookmark-menu-items.tsx`;
  - `components/dashboard/bookmark-cover.tsx`, `components/dashboard/bookmark-card.tsx`;
  - `components/dashboard/archive-content.tsx`;
  - both `messages.json`.
- Test: `test/bookmark-card-snapshots.test.tsx` (new)

**Interfaces:**
- Consumes: `hasSnapshot`, `isPossiblyBroken`, `openSnapshotViewer`, `snapshotFileUrl` (Task 1); `saveSnapshot`, `saveArchive` (Task 3); `isToggleSelectionClick`.
- Produces:
  - `useSnapshotsEnabled(): boolean`, true when the server supports snapshots and the user is verified.
  - `SnapshotBadges({ bookmarkId })`.
  - `SnapshotMenuItems({ menu, bookmarkId, viewOnly? })`.
  - `MenuItemProps.onClick`.
  - `BookmarkMenuItems` takes `bookmarkId`.
  - `BookmarkCover` takes `snapshotCoverUrl`.
  - Message keys: `snapshot_view`, `snapshot_save`, `snapshot_update`, `snapshot_saveArchive`, `snapshot_updateArchive`, `snapshot_possiblyBroken`.

- [ ] **Step 1: Write the failing tests**

The test signs in a verified user, marks the server as supporting snapshots, and stubs `chrome.tabs.create` to record new tabs. `saveSnapshot` and `saveArchive` are replaced with mocks in the store.

Create `test/bookmark-card-snapshots.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { Bookmark } from "@/lib/types";
import type { Snapshot } from "@/lib/snapshots";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  openDropdown,
  queryByText,
  render,
  rightClick,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { makeSnapshot, snapshotMap } from "./helpers/snapshot-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const createdTabs: string[] = [];
const saveSnapshot = mock(async (_bookmarkId: string) => {});
const saveArchive = mock(async (_bookmarkId: string) => {});
let app: AppModules;
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let SnapshotMenuItems: typeof import("@/components/dashboard/snapshot/snapshot-menu-items").SnapshotMenuItems;
let dropdownMenuPrimitives: typeof import("@/components/dashboard/shared/menu-primitives").dropdownMenuPrimitives;
let DropdownMenu: typeof import("@/components/ui/dropdown-menu").DropdownMenu;
let DropdownMenuContent: typeof import("@/components/ui/dropdown-menu").DropdownMenuContent;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let view: RenderResult | null = null;

const article = makeBookmark("b1", { collectionId: "reading", imageUrl: "https://cdn.example.com/og.png" });

beforeAll(async () => {
  setupDom();
  const storageArea = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  Reflect.set(globalThis, "chrome", {
    storage: { local: storageArea, session: storageArea },
    runtime: { getURL: (path: string) => `chrome-extension://id/${path}`, sendMessage: async () => {} },
    tabs: { create: async (properties: { url: string }) => { createdTabs.push(properties.url); } },
  });
  app = await installAppModules(replacer);
  const realTabs = await importFresh<typeof import("@/lib/chrome/tabs")>("lib/chrome/tabs.ts");
  await replacer.replace("@/lib/chrome/tabs", { ...realTabs, smartOpenUrl: async () => {}, openInNewTab: async () => {} });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ useAuthStore } = await import("@/store/auth-store"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>("components/dashboard/bookmark-card.tsx"));
  ({ SnapshotMenuItems } = await importFresh<typeof import("@/components/dashboard/snapshot/snapshot-menu-items")>(
    "components/dashboard/snapshot/snapshot-menu-items.tsx",
  ));
  ({ dropdownMenuPrimitives } = await import("@/components/dashboard/shared/menu-primitives"));
  ({ DropdownMenu, DropdownMenuContent } = await import("@/components/ui/dropdown-menu"));
});

afterAll(async () => {
  view?.unmount();
  useSnapshotsStore.getState().reset();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  createdTabs.length = 0;
  saveSnapshot.mockClear();
  saveArchive.mockClear();
  window.location.hash = "";
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { isDefault: true })],
  });
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap([article]), countsByCollection: countsByCollection([article]) });
  useAuthStore.setState({
    serverUrl: "https://sync.test",
    accessToken: "token",
    user: { id: "u", name: "U", email: "u@example.com", is_verified: true, created_at: 1, updated_at: 1 },
  });
  useSnapshotsStore.setState({ supported: true, snapshots: new Map(), saveSnapshot, saveArchive });
});

function showCard(snapshot: Snapshot | null, bookmark: Bookmark = article, variant: "grid" | "gallery" = "grid") {
  useSnapshotsStore.setState({ snapshots: snapshotMap(snapshot ? [snapshot] : []) });
  view = render(app, createElement(BookmarkCard, { bookmark, variant }));
}

const menuItems = () =>
  Array.from(document.querySelectorAll('[data-slot="dropdown-menu-item"], [data-slot="context-menu-item"]')).map((item) => item.textContent?.trim());

async function openMoreMenu() {
  await act(async () => {
    openDropdown(getBySelector('[aria-label="bookmarkCard_moreActions"]'));
  });
}

describe("card snapshot icons", () => {
  test("a ready snapshot shows the camera, which opens the viewer here or in a new tab", () => {
    showCard(makeSnapshot("b1"));
    const camera = getBySelector('button[aria-label="snapshot_view"]');
    click(camera);
    expect(window.location.hash).toBe("#/snapshot/b1");
    click(camera, { ctrlKey: true, metaKey: true });
    expect(createdTabs).toEqual(["chrome-extension://id/newtab.html#/snapshot/b1"]);
  });

  test("queued and failed snapshots show no camera", () => {
    for (const snapshot of [
      makeSnapshot("b1", { status: "queued", kind: "", pending: true }),
      makeSnapshot("b1", { status: "failed", kind: "", failureReason: "timeout" }),
      null,
    ]) {
      showCard(snapshot);
      expect(document.querySelector('[aria-label="snapshot_view"]')).toBeNull();
      view?.unmount();
      view = null;
    }
  });

  test("nothing shows without server support or for guests", () => {
    useSnapshotsStore.setState({ supported: false });
    showCard(makeSnapshot("b1"));
    expect(document.querySelector('[aria-label="snapshot_view"]')).toBeNull();
    view?.unmount();

    useSnapshotsStore.setState({ supported: true });
    useAuthStore.setState({ user: null, accessToken: null, refreshToken: null });
    showCard(makeSnapshot("b1"));
    expect(document.querySelector('[aria-label="snapshot_view"]')).toBeNull();
  });

  test("a possibly broken page shows a warning that opens the snapshot when there is one", () => {
    showCard(makeSnapshot("b1", { failureReason: "http_error", failureStatus: 404 }));
    click(getBySelector('button[aria-label="snapshot_possiblyBroken"]'));
    expect(window.location.hash).toBe("#/snapshot/b1");
    view?.unmount();

    showCard(makeSnapshot("b1", { status: "failed", kind: "", failureReason: "dns_error", readerUrl: "", screenshotUrl: "", coverUrl: "" }));
    expect(getBySelector('[role="img"][aria-label="snapshot_possiblyBroken"]').tagName).toBe("SPAN");
    expect(document.querySelector('button[aria-label="snapshot_possiblyBroken"]')).toBeNull();
    expect(document.querySelector('[aria-label="snapshot_view"]')).toBeNull();
  });
});

describe("card snapshot menu items", () => {
  test("a bookmark without a snapshot offers to save one", async () => {
    showCard(null);
    await openMoreMenu();
    expect(menuItems()).toEqual([
      "bookmarkCard_openSmart", "bookmarkCard_openNewTab", "bookmarkCard_edit", "bookmarkCard_addTags",
      "snapshot_save",
      "bookmarkCard_archive", "bookmarkCard_delete",
    ]);
    click(getByText("snapshot_save"));
    expect(saveSnapshot).toHaveBeenCalledWith("b1");
  });

  test("a page snapshot offers to view and update it and to save an archive", async () => {
    showCard(makeSnapshot("b1"));
    await act(async () => {
      rightClick(getBySelector('[data-bookmark-id="b1"]'));
    });
    expect(menuItems()).toContain("snapshot_view");
    expect(menuItems()).toContain("snapshot_update");
    click(getByText("snapshot_saveArchive"));
    expect(saveArchive).toHaveBeenCalledWith("b1");

    await openMoreMenu();
    click(getByText("snapshot_view"), { ctrlKey: true, metaKey: true });
    expect(createdTabs).toEqual(["chrome-extension://id/newtab.html#/snapshot/b1"]);
  });

  test("a page with an archive offers to update the archive; images and PDFs have none", async () => {
    showCard(makeSnapshot("b1", { archiveUrl: "/snapshot-assets/a?sig=1", archiveStatus: "ready" }));
    await openMoreMenu();
    expect(queryByText("snapshot_updateArchive")).not.toBeNull();
    view?.unmount();

    showCard(makeSnapshot("b1", { kind: "pdf", fileUrl: "/snapshot-assets/f?sig=1", readerUrl: "", screenshotUrl: "" }));
    await openMoreMenu();
    expect(queryByText("snapshot_update")).not.toBeNull();
    expect(queryByText("snapshot_saveArchive")).toBeNull();
    expect(queryByText("snapshot_updateArchive")).toBeNull();
  });

  test("the Archive page's menu offers only View snapshot", () => {
    useSnapshotsStore.setState({ snapshots: snapshotMap([makeSnapshot("b1")]) });
    const menu = (bookmarkId: string) => createElement(DropdownMenu, { open: true },
      createElement(DropdownMenuContent, null, createElement(SnapshotMenuItems, { menu: dropdownMenuPrimitives, bookmarkId, viewOnly: true })));
    view = render(app, menu("b1"));
    expect(menuItems()).toEqual(["snapshot_view"]);
    view.unmount();

    view = render(app, menu("b2"));
    expect(menuItems()).toEqual([]);
  });
});

describe("large card cover", () => {
  test("uses the snapshot's cover copy first, then the page's image", () => {
    showCard(makeSnapshot("b1"), article, "gallery");
    const image = getBySelector<HTMLImageElement>("[data-bookmark-cover] img");
    expect(image.getAttribute("src")).toBe("https://sync.test/snapshot-assets/b1-cover?sig=c");
    act(() => {
      image.dispatchEvent(new Event("error"));
    });
    expect(getBySelector("[data-bookmark-cover] img").getAttribute("src")).toBe("https://cdn.example.com/og.png");
  });

  test("keeps the page's image without server support", () => {
    useSnapshotsStore.setState({ supported: false });
    showCard(makeSnapshot("b2"), makeBookmark("b2", { collectionId: "reading", imageUrl: "https://cdn.example.com/og2.png" }), "gallery");
    expect(getBySelector("[data-bookmark-cover] img").getAttribute("src")).toBe("https://cdn.example.com/og2.png");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
bun test test/bookmark-card-snapshots.test.tsx
```

Expected: 0 pass, 1 fail: `Cannot find module '../../components/dashboard/snapshot/snapshot-menu-items.tsx?fresh=…'`.

- [ ] **Step 3: Add the hook, the icons, and the menu items**

Create `hooks/use-snapshots-enabled.ts`:

```ts
import { useAuthStore } from "@/store/auth-store";
import { useSnapshotsStore } from "@/store/snapshots-store";

/**
 * Whether snapshot entry points show: the user is signed in and verified, and
 * the server supports snapshots. Guests and unverified users see none.
 */
export function useSnapshotsEnabled(): boolean {
  const supported = useSnapshotsStore((s) => s.supported);
  const verified = useAuthStore((s) => s.user?.is_verified === true);
  return supported && verified;
}
```

Create `components/dashboard/snapshot/snapshot-badges.tsx`:

```tsx
import type * as React from "react";
import { Camera, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSnapshotsEnabled } from "@/hooks/use-snapshots-enabled";
import { useTranslation } from "@/hooks/use-translation";
import { isToggleSelectionClick } from "@/lib/platform";
import { hasSnapshot, isPossiblyBroken, openSnapshotViewer } from "@/lib/snapshots";
import { useSnapshotsStore } from "@/store/snapshots-store";

interface SnapshotBadgesProps {
  bookmarkId: string;
}

/**
 * A card's snapshot icons, next to the notes button: the camera opens a
 * ready snapshot, and the warning marks a page that may be gone. The warning
 * opens the snapshot too when there is one. Cmd/Ctrl+click opens a new tab.
 */
export function SnapshotBadges({ bookmarkId }: SnapshotBadgesProps) {
  const { t } = useTranslation();
  const enabled = useSnapshotsEnabled();
  const snapshot = useSnapshotsStore((s) => s.snapshots.get(bookmarkId));
  if (!enabled) {
    return null;
  }
  const ready = hasSnapshot(snapshot);
  const broken = isPossiblyBroken(snapshot);
  if (!ready && !broken) {
    return null;
  }

  const handleOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    openSnapshotViewer(bookmarkId, { newTab: isToggleSelectionClick(event) });
  };
  const handleStopPropagation = (event: React.SyntheticEvent) => {
    event.stopPropagation();
  };
  const brokenLabel = t("snapshot_possiblyBroken");

  return (
    <div className="bookmark-card-snapshot flex shrink-0 items-center" onPointerDown={handleStopPropagation}>
      {broken && ready && (
        <Button type="button" variant="ghost" size="icon-xs" aria-label={brokenLabel} title={brokenLabel} className="text-amber-600 dark:text-amber-400" onClick={handleOpen}>
          <TriangleAlert className="size-3.5" />
        </Button>
      )}
      {broken && !ready && (
        <span role="img" aria-label={brokenLabel} title={brokenLabel} className="flex size-6 items-center justify-center text-amber-600 dark:text-amber-400">
          <TriangleAlert className="size-3.5" />
        </span>
      )}
      {ready && (
        <Button type="button" variant="ghost" size="icon-xs" aria-label={t("snapshot_view")} title={t("snapshot_view")} onClick={handleOpen}>
          <Camera className="size-3.5" />
        </Button>
      )}
    </div>
  );
}
```

"View snapshot" reads the modifier keys from the click, which Radix passes to `onClick` before `onSelect`; a keyboard Enter clicks without modifiers. Create `components/dashboard/snapshot/snapshot-menu-items.tsx`:

```tsx
import { Camera, FileArchive, RefreshCw } from "lucide-react";
import { useSnapshotsEnabled } from "@/hooks/use-snapshots-enabled";
import { useTranslation } from "@/hooks/use-translation";
import { isToggleSelectionClick } from "@/lib/platform";
import { hasSnapshot, openSnapshotViewer } from "@/lib/snapshots";
import { useSnapshotsStore } from "@/store/snapshots-store";
import type { MenuPrimitives } from "@/components/dashboard/shared/menu-primitives";

interface SnapshotMenuItemsProps {
  menu: MenuPrimitives;
  bookmarkId: string;
  /** Only "View snapshot", as on the Archive page. */
  viewOnly?: boolean;
}

/** A bookmark's snapshot menu items, after a separator; nothing while snapshots are unavailable. */
export function SnapshotMenuItems({ menu, bookmarkId, viewOnly = false }: SnapshotMenuItemsProps) {
  const { t } = useTranslation();
  const enabled = useSnapshotsEnabled();
  const snapshot = useSnapshotsStore((s) => s.snapshots.get(bookmarkId));
  const saveSnapshot = useSnapshotsStore((s) => s.saveSnapshot);
  const saveArchive = useSnapshotsStore((s) => s.saveArchive);
  const ready = hasSnapshot(snapshot);
  if (!enabled || (viewOnly && !ready)) {
    return null;
  }
  const { Item, Separator } = menu;
  return (
    <>
      <Separator />
      {ready && (
        <Item onClick={(event) => openSnapshotViewer(bookmarkId, { newTab: isToggleSelectionClick(event) })}>
          <Camera className="size-4" />
          {t("snapshot_view")}
        </Item>
      )}
      {!viewOnly && (
        <Item onSelect={() => void saveSnapshot(bookmarkId)}>
          {ready ? <RefreshCw className="size-4" /> : <Camera className="size-4" />}
          {t(ready ? "snapshot_update" : "snapshot_save")}
        </Item>
      )}
      {!viewOnly && ready && snapshot.kind === "page" && (
        <Item onSelect={() => void saveArchive(bookmarkId)}>
          <FileArchive className="size-4" />
          {t(snapshot.archiveUrl ? "snapshot_updateArchive" : "snapshot_saveArchive")}
        </Item>
      )}
    </>
  );
}
```

- [ ] **Step 4: Mount them**

In `components/dashboard/shared/menu-primitives.tsx`:

Replace:

```tsx
export interface MenuItemProps {
  onSelect?: (event: Event) => void;
  variant?: "default" | "destructive";
  className?: string;
  children: React.ReactNode;
```

with:

```tsx
export interface MenuItemProps {
  onSelect?: (event: Event) => void;
  /** Runs before onSelect, with the modifier keys of a mouse click. */
  onClick?: (event: React.MouseEvent<HTMLDivElement>) => void;
  variant?: "default" | "destructive";
  className?: string;
  children: React.ReactNode;
```

In `components/dashboard/shared/bookmark-menu-items.tsx`:

Replace:

```tsx
import { Archive, ExternalLink, Pencil, Tag as TagIcon, Trash2 } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import type { MenuPrimitives } from "./menu-primitives";

interface BookmarkMenuItemsProps {
  menu: MenuPrimitives;
  onOpenSmart: () => void;
  onOpenNewTab: () => void;
  onEdit: () => void;
```

with:

```tsx
import { Archive, ExternalLink, Pencil, Tag as TagIcon, Trash2 } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { SnapshotMenuItems } from "@/components/dashboard/snapshot/snapshot-menu-items";
import type { MenuPrimitives } from "./menu-primitives";

interface BookmarkMenuItemsProps {
  menu: MenuPrimitives;
  bookmarkId: string;
  onOpenSmart: () => void;
  onOpenNewTab: () => void;
  onEdit: () => void;
```

Replace:

```tsx
export function BookmarkMenuItems({
  menu,
  onOpenSmart,
  onOpenNewTab,
  onEdit,
```

with:

```tsx
export function BookmarkMenuItems({
  menu,
  bookmarkId,
  onOpenSmart,
  onOpenNewTab,
  onEdit,
```

Replace:

```tsx
        <TagIcon className="size-4" />
        {t("bookmarkCard_addTags")}
      </Item>
      <Separator />
      <Item onSelect={onArchive}>
        <Archive className="size-4" />
```

with:

```tsx
        <TagIcon className="size-4" />
        {t("bookmarkCard_addTags")}
      </Item>
      <SnapshotMenuItems menu={menu} bookmarkId={bookmarkId} />
      <Separator />
      <Item onSelect={onArchive}>
        <Archive className="size-4" />
```

A cover that fails to load falls through to the next one: the snapshot's cover copy, then `og:image`, then the placeholder. In `components/dashboard/bookmark-cover.tsx`:

Replace:

```tsx
}

interface BookmarkCoverProps {
  imageUrl?: string;
  url: string;
  favicon: string;
  hasDarkIcon?: boolean;
}

/** A large card's cover: the page's image at the og:image ratio, else the placeholder. */
export const BookmarkCover = React.memo(function BookmarkCover({ imageUrl, url, favicon, hasDarkIcon }: BookmarkCoverProps) {
  const [failedUrl, setFailedUrl] = React.useState("");
  const cover = imageUrl && imageUrl !== failedUrl && !failedCoverUrls.has(imageUrl) ? imageUrl : "";

  const handleError = React.useCallback(() => {
    if (!imageUrl) {
      return;
    }
    failedCoverUrls.add(imageUrl);
    setFailedUrl(imageUrl);
  }, [imageUrl]);

  return (
    <div className="aspect-[1.91/1] w-full overflow-hidden rounded-t-xl bg-muted">
```

with:

```tsx
}

interface BookmarkCoverProps {
  /** The snapshot's cover copy on the sync server, tried before imageUrl. */
  snapshotCoverUrl?: string;
  imageUrl?: string;
  url: string;
  favicon: string;
  hasDarkIcon?: boolean;
}

/**
 * A large card's cover at the og:image ratio: the snapshot's cover copy, else
 * the page's image, else the placeholder. A cover that fails to load falls
 * through to the next.
 */
export const BookmarkCover = React.memo(function BookmarkCover({ snapshotCoverUrl, imageUrl, url, favicon, hasDarkIcon }: BookmarkCoverProps) {
  const [failedUrl, setFailedUrl] = React.useState("");
  const cover = [snapshotCoverUrl, imageUrl].find(
    (candidate) => candidate && candidate !== failedUrl && !failedCoverUrls.has(candidate),
  ) ?? "";

  const handleError = React.useCallback(() => {
    if (!cover) {
      return;
    }
    failedCoverUrls.add(cover);
    setFailedUrl(cover);
  }, [cover]);

  return (
    <div className="aspect-[1.91/1] w-full overflow-hidden rounded-t-xl bg-muted">
```

In `components/dashboard/bookmark-card.tsx`:

Replace:

```tsx
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { BookmarkNotesPopover } from "@/components/dashboard/shared/bookmark-notes-popover";
import { BookmarkMenuItems } from "@/components/dashboard/shared/bookmark-menu-items";
import {
  contextMenuPrimitives,
  dropdownMenuPrimitives,
```

with:

```tsx
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { BookmarkNotesPopover } from "@/components/dashboard/shared/bookmark-notes-popover";
import { BookmarkMenuItems } from "@/components/dashboard/shared/bookmark-menu-items";
import { SnapshotBadges } from "@/components/dashboard/snapshot/snapshot-badges";
import {
  contextMenuPrimitives,
  dropdownMenuPrimitives,
```

Replace:

```tsx
import { isToggleSelectionClick } from "@/lib/platform";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";

const EMPTY_TAGS: Tag[] = [];
const EMPTY_PATH_MAP: ReadonlyMap<string, string> = new Map();
```

with:

```tsx
import { isToggleSelectionClick } from "@/lib/platform";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { useSelectionOrders } from "@/components/dashboard/shared/selection-orders";
import { useSnapshotsEnabled } from "@/hooks/use-snapshots-enabled";
import { snapshotFileUrl } from "@/lib/snapshots";
import { useAuthStore } from "@/store/auth-store";
import { useSnapshotsStore } from "@/store/snapshots-store";

const EMPTY_TAGS: Tag[] = [];
const EMPTY_PATH_MAP: ReadonlyMap<string, string> = new Map();
```

Replace:

```tsx
  const selectionActive = useSelectionStore((s) => selectable && s.selectedIds.size > 0);
  const toggleSelection = useSelectionStore((s) => s.toggle);
  const selectRange = useSelectionStore((s) => s.selectRange);

  const tree = useTagTree();
  const bookmarkTags = React.useMemo(
```

with:

```tsx
  const selectionActive = useSelectionStore((s) => selectable && s.selectedIds.size > 0);
  const toggleSelection = useSelectionStore((s) => s.toggle);
  const selectRange = useSelectionStore((s) => s.selectRange);
  const snapshotsEnabled = useSnapshotsEnabled();
  const snapshotCover = useSnapshotsStore((s) => s.snapshots.get(bookmark.id)?.coverUrl ?? "");
  const serverUrl = useAuthStore((s) => s.serverUrl);

  const tree = useTagTree();
  const bookmarkTags = React.useMemo(
```

Replace:

```tsx
  const renderMenuItems = (menu: MenuPrimitives) => (
    <BookmarkMenuItems
      menu={menu}
      onOpenSmart={handleSmartOpen}
      onOpenNewTab={handleNewTabOpen}
      onEdit={handleEdit}
```

with:

```tsx
  const renderMenuItems = (menu: MenuPrimitives) => (
    <BookmarkMenuItems
      menu={menu}
      bookmarkId={bookmark.id}
      onOpenSmart={handleSmartOpen}
      onOpenNewTab={handleNewTabOpen}
      onEdit={handleEdit}
```

Replace:

```tsx
        >
          {variant === "gallery" && (
            <div className="relative" data-bookmark-cover="">
              <BookmarkCover imageUrl={bookmark.imageUrl} url={bookmark.url} favicon={bookmark.favicon} hasDarkIcon={bookmark.hasDarkIcon} />
              {selectable && <SelectionCheckbox title={bookmark.title} checked={isSelected} visible={selectionActive} placement="cover" onClick={handleCheckboxClick} />}
            </div>
          )}
```

with:

```tsx
        >
          {variant === "gallery" && (
            <div className="relative" data-bookmark-cover="">
              <BookmarkCover
                snapshotCoverUrl={snapshotsEnabled ? snapshotFileUrl(serverUrl, snapshotCover) : undefined}
                imageUrl={bookmark.imageUrl}
                url={bookmark.url}
                favicon={bookmark.favicon}
                hasDarkIcon={bookmark.hasDarkIcon}
              />
              {selectable && <SelectionCheckbox title={bookmark.title} checked={isSelected} visible={selectionActive} placement="cover" onClick={handleCheckboxClick} />}
            </div>
          )}
```

Replace:

```tsx
                <TooltipContent className="max-w-96 break-all">{bookmark.url}</TooltipContent>
              </Tooltip>
              {hasNotes && <div className="bookmark-card-notes flex shrink-0"><BookmarkNotesPopover bookmarkId={bookmark.id} notes={notes} /></div>}
            </div>
            {variant === "gallery" && <p className="min-h-10 line-clamp-2 text-xs leading-5 text-muted-foreground">{bookmark.description}</p>}
            <div className="bookmark-card-footer mt-auto flex min-w-0 flex-wrap items-center gap-1" onClick={handleStopPropagation}>
```

with:

```tsx
                <TooltipContent className="max-w-96 break-all">{bookmark.url}</TooltipContent>
              </Tooltip>
              {hasNotes && <div className="bookmark-card-notes flex shrink-0"><BookmarkNotesPopover bookmarkId={bookmark.id} notes={notes} /></div>}
              <SnapshotBadges bookmarkId={bookmark.id} />
            </div>
            {variant === "gallery" && <p className="min-h-10 line-clamp-2 text-xs leading-5 text-muted-foreground">{bookmark.description}</p>}
            <div className="bookmark-card-footer mt-auto flex min-w-0 flex-wrap items-center gap-1" onClick={handleStopPropagation}>
```

The Archive page gets "View snapshot" only. In `components/dashboard/archive-content.tsx`:

Replace:

```tsx
import { useTagTree } from "@/hooks/use-tag-tree";
import { displayTagPath } from "@/lib/tag-tree";
import type { Tag } from "@/lib/types";

const EMPTY_TAGS: Tag[] = [];
const EMPTY_PATH_MAP: ReadonlyMap<string, string> = new Map();
```

with:

```tsx
import { useTagTree } from "@/hooks/use-tag-tree";
import { displayTagPath } from "@/lib/tag-tree";
import type { Tag } from "@/lib/types";
import { SnapshotMenuItems } from "@/components/dashboard/snapshot/snapshot-menu-items";
import { dropdownMenuPrimitives } from "@/components/dashboard/shared/menu-primitives";

const EMPTY_TAGS: Tag[] = [];
const EMPTY_PATH_MAP: ReadonlyMap<string, string> = new Map();
```

Replace:

```tsx
              <ExternalLink className="size-4 mr-2" />
              {t("archiveContent_openUrl")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive"
```

with:

```tsx
              <ExternalLink className="size-4 mr-2" />
              {t("archiveContent_openUrl")}
            </DropdownMenuItem>
            <SnapshotMenuItems menu={dropdownMenuPrimitives} bookmarkId={bookmark.id} viewOnly />
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive"
```

- [ ] **Step 5: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
  },
  "snapshot_failed": {
    "message": "Couldn't reach the sync server. Try again."
  },
  "sync_idle": {
    "message": "Synced"
```

with:

```json
  },
  "snapshot_failed": {
    "message": "Couldn't reach the sync server. Try again."
  },
  "snapshot_view": {
    "message": "View snapshot"
  },
  "snapshot_save": {
    "message": "Save snapshot"
  },
  "snapshot_update": {
    "message": "Update snapshot"
  },
  "snapshot_saveArchive": {
    "message": "Save full-page archive"
  },
  "snapshot_updateArchive": {
    "message": "Update full-page archive"
  },
  "snapshot_possiblyBroken": {
    "message": "The original page may be gone"
  },
  "sync_idle": {
    "message": "Synced"
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
  },
  "snapshot_failed": {
    "message": "无法连接同步服务器，请重试。"
  },
  "sync_idle": {
    "message": "已同步"
```

with:

```json
  },
  "snapshot_failed": {
    "message": "无法连接同步服务器，请重试。"
  },
  "snapshot_view": {
    "message": "查看快照"
  },
  "snapshot_save": {
    "message": "保存快照"
  },
  "snapshot_update": {
    "message": "更新快照"
  },
  "snapshot_saveArchive": {
    "message": "保存完整存档"
  },
  "snapshot_updateArchive": {
    "message": "更新完整存档"
  },
  "snapshot_possiblyBroken": {
    "message": "原页面可能已失效"
  },
  "sync_idle": {
    "message": "已同步"
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
bun test test/bookmark-card-snapshots.test.tsx test/bookmark-card-menu.test.tsx test/bookmark-cover.test.tsx test/bookmark-card-gallery.test.tsx
bun run compile
```

Expected: all pass. The existing menu test still sees its six items, because snapshots are off without a verified user. No type errors.

- [ ] **Step 7: Commit**

```bash
git add hooks/use-snapshots-enabled.ts components/dashboard/snapshot/snapshot-badges.tsx \
  components/dashboard/snapshot/snapshot-menu-items.tsx components/dashboard/shared/menu-primitives.tsx \
  components/dashboard/shared/bookmark-menu-items.tsx components/dashboard/bookmark-cover.tsx \
  components/dashboard/bookmark-card.tsx components/dashboard/archive-content.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/bookmark-card-snapshots.test.tsx
git commit -m "feat(snapshots): show snapshot icons, covers, and menu items on cards

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- hooks/use-snapshots-enabled.ts \
  components/dashboard/snapshot/snapshot-badges.tsx components/dashboard/snapshot/snapshot-menu-items.tsx \
  components/dashboard/shared/menu-primitives.tsx components/dashboard/shared/bookmark-menu-items.tsx \
  components/dashboard/bookmark-cover.tsx components/dashboard/bookmark-card.tsx \
  components/dashboard/archive-content.tsx public/_locales/en/messages.json \
  public/_locales/zh_CN/messages.json test/bookmark-card-snapshots.test.tsx
```

---

### Task 5: Bulk "Save snapshots" and the "Possibly broken" filter

**Files:**
- Modify:
  - `lib/snapshots.ts`, `store/snapshots-store.ts`, `store/bookmarks-store.ts`;
  - `components/dashboard/bulk-actions/index.tsx`, `components/dashboard/content/index.tsx`, `components/dashboard/header.tsx`, `components/dashboard/shared/active-filter-chips.tsx`;
  - both `messages.json`.
- Test: `test/bulk-snapshots.test.tsx`, `test/possibly-broken-filter.test.tsx` (new)

**Interfaces:**
- Consumes: `request` (Task 3), `useSnapshotsEnabled` (Task 4), `isPossiblyBroken` (Task 1).
- Produces:
  - `possiblyBrokenIds(snapshots): Set<string>` and `snapshotErrorNotice(error): string | null`.
  - The filter type `"possibly-broken"`; `getFilteredBookmarks(workspaceCollectionIds, expandedTagIds?, possiblyBrokenIds?)`.
  - Message keys: `header_filterPossiblyBroken`, `bookmarksContent_possiblyBroken`, `bulkActions_saveSnapshots`, `bulkActions_snapshotsQueued`.

- [ ] **Step 1: Write the failing tests**

Create `test/bulk-snapshots.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import type { SnapshotRequestResult } from "@/store/snapshots-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, getByText, installAppModules, openDropdown, queryByText, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let BulkActionBar: typeof import("@/components/dashboard/bulk-actions").BulkActionBar;
let SelectionOrdersProvider: typeof import("@/components/dashboard/shared/selection-orders").SelectionOrdersProvider;
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let view: RenderResult | null = null;
let answer: SnapshotRequestResult = { queued: [], skipped: [], error: null };
const request = mock(async (_bookmarkIds: readonly string[]) => answer);

const library = [
  makeBookmark("a", { collectionId: "reading" }),
  makeBookmark("b", { collectionId: "reading" }),
];

beforeAll(async () => {
  setupDom();
  const storageArea = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  Reflect.set(globalThis, "chrome", { storage: { local: storageArea, session: storageArea }, runtime: { sendMessage: async () => {} } });
  app = await installAppModules(replacer);
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ useAuthStore } = await import("@/store/auth-store"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ SelectionOrdersProvider } = await import("@/components/dashboard/shared/selection-orders"));
  ({ BulkActionBar } = await importFresh<typeof import("@/components/dashboard/bulk-actions")>("components/dashboard/bulk-actions/index.tsx"));
});

afterAll(async () => {
  view?.unmount();
  act(() => {
    useSelectionStore.getState().clear();
  });
  useSnapshotsStore.getState().reset();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  request.mockClear();
  answer = { queued: [], skipped: [], error: null };
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { isDefault: true })],
  });
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(library), countsByCollection: countsByCollection(library) });
  useAuthStore.setState({
    serverUrl: "https://sync.test",
    accessToken: "token",
    user: { id: "u", name: "U", email: "u@example.com", is_verified: true, created_at: 1, updated_at: 1 },
  });
  useSnapshotsStore.setState({ supported: true, request });
  view = render(app, createElement(MemoryRouter, null, createElement(SelectionOrdersProvider, {
    viewOrder: ["a", "b"],
    onScreenOrder: ["a", "b"],
    children: createElement(BulkActionBar),
  })));
  act(() => {
    useSelectionStore.getState().setMany(["a", "b"], true);
  });
});

async function openMore() {
  await act(async () => {
    openDropdown(getBySelector('[aria-label="bulkActions_more"]'));
  });
}

/** Chooses a menu item and lets the request it starts settle. */
async function choose(text: string) {
  await act(async () => {
    getByText(text).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
}

describe("bulk Save snapshots", () => {
  test("requests the selection and reports how many were queued and skipped", async () => {
    answer = { queued: ["a"], skipped: [{ bookmark_id: "b", reason: "too_soon" }], error: null };
    await openMore();
    await choose("bulkActions_saveSnapshots");
    expect(request).toHaveBeenCalledWith(["a", "b"]);
    expect(document.body.textContent).toContain("bulkActions_snapshotsQueued[1,1]");
    expect([...useSelectionStore.getState().selectedIds].sort()).toEqual(["a", "b"]);
  });

  test("reports a failure", async () => {
    answer = { queued: [], skipped: [], error: "too_many_requests" };
    await openMore();
    await choose("bulkActions_saveSnapshots");
    expect(document.body.textContent).toContain("snapshot_tooManyRequests");
  });

  test("leaves full storage to the quota alert", async () => {
    answer = { queued: ["a"], skipped: [], error: "quota_exceeded" };
    await openMore();
    await choose("bulkActions_saveSnapshots");
    expect(request).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("bulkActions_snapshotsQueued");
    expect(document.body.textContent).not.toContain("snapshot_");
  });

  test("is not offered without snapshots", async () => {
    act(() => {
      useSnapshotsStore.setState({ supported: false });
    });
    await openMore();
    expect(queryByText("bulkActions_copyLinks")).not.toBeNull();
    expect(queryByText("bulkActions_saveSnapshots")).toBeNull();
  });
});
```

Create `test/possibly-broken-filter.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { DashboardUiStateProvider } from "@/components/dashboard/layout/dashboard-ui-state";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, queryByText, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { makeSnapshot, snapshotMap } from "./helpers/snapshot-fixtures";
import { installMeasuredVirtualizer, installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let BookmarksContent: typeof import("@/components/dashboard/content").BookmarksContent;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let view: RenderResult | null = null;

const library = [
  makeBookmark("gone", { collectionId: "reading" }),
  makeBookmark("moved", { collectionId: "reading" }),
  makeBookmark("slow", { collectionId: "reading" }),
  makeBookmark("fine", { collectionId: "reading" }),
];

beforeAll(async () => {
  setupDom();
  const storageArea = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  Reflect.set(globalThis, "chrome", { storage: { local: storageArea, session: storageArea }, runtime: { sendMessage: async () => {} } });
  app = await installAppModules(replacer);
  await installMeasuredVirtualizer(replacer);
  await installQuietTabsStore(replacer);
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ useAuthStore } = await import("@/store/auth-store"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content/index.tsx"));
});

afterAll(async () => {
  view?.unmount();
  app.useBookmarksStore.setState({ filterType: "all" });
  useSnapshotsStore.getState().reset();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { isDefault: true })],
    tags: [],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(library),
    countsByCollection: countsByCollection(library),
    selectedCollection: "all",
    selectedTags: [],
    filterType: "all",
    searchQuery: "",
    viewMode: "grid",
  });
  useAuthStore.setState({
    serverUrl: "https://sync.test",
    accessToken: "token",
    user: { id: "u", name: "U", email: "u@example.com", is_verified: true, created_at: 1, updated_at: 1 },
  });
  useSnapshotsStore.setState({
    supported: true,
    snapshots: snapshotMap([
      makeSnapshot("gone", { status: "failed", kind: "", failureReason: "dns_error" }),
      makeSnapshot("moved", { failureReason: "http_error", failureStatus: 404 }),
      makeSnapshot("slow", { status: "failed", kind: "", failureReason: "timeout" }),
      makeSnapshot("fine"),
    ]),
  });
});

const showLibrary = () => {
  view = render(app, createElement(DashboardUiStateProvider, null, createElement(MemoryRouter, null, createElement(BookmarksContent))));
};
const shownIds = () => Array.from(document.querySelectorAll("[data-bookmark-id]")).map((card) => card.getAttribute("data-bookmark-id")).sort();

async function openFilterMenu() {
  await act(async () => {
    openDropdown(getBySelector('[aria-label="header_filter"]'));
  });
}

describe("possibly broken filter", () => {
  test("the filter menu offers it and the library then shows only pages that may be gone", async () => {
    showLibrary();
    expect(shownIds()).toEqual(["fine", "gone", "moved", "slow"]);
    await openFilterMenu();
    click(getByText("header_filterPossiblyBroken"));
    expect(app.useBookmarksStore.getState().filterType).toBe("possibly-broken");
    expect(shownIds()).toEqual(["gone", "moved"]);
    expect(queryByText("bookmarksContent_possiblyBroken")).not.toBeNull();
  });

  test("a capture that clears the failure takes the bookmark out of the filter", () => {
    app.useBookmarksStore.setState({ filterType: "possibly-broken" });
    showLibrary();
    expect(shownIds()).toEqual(["gone", "moved"]);
    act(() => {
      useSnapshotsStore.setState((state) => ({
        snapshots: new Map(state.snapshots).set("moved", makeSnapshot("moved")),
      }));
    });
    expect(shownIds()).toEqual(["gone"]);
  });

  test("is not offered without snapshots", async () => {
    useSnapshotsStore.setState({ supported: false });
    showLibrary();
    await openFilterMenu();
    expect(queryByText("header_filterWithoutTags")).not.toBeNull();
    expect(queryByText("header_filterPossiblyBroken")).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test test/bulk-snapshots.test.tsx test/possibly-broken-filter.test.tsx
```

Expected: 2 pass, 5 fail, with `No element with text "bulkActions_saveSnapshots"`, `No element with text "header_filterPossiblyBroken"`, and a `toEqual` failure. The two "is not offered without snapshots" tests pass already: they guard that the new entries stay hidden.

- [ ] **Step 3: Add the filter**

In `lib/snapshots.ts`:

Replace:

```ts
    return true;
  }
  return snapshot.failureReason === "http_error" && (snapshot.failureStatus === 404 || snapshot.failureStatus === 410);
}

/** The views the viewer offers for a snapshot's kind, in menu order. */
```

with:

```ts
    return true;
  }
  return snapshot.failureReason === "http_error" && (snapshot.failureStatus === 404 || snapshot.failureStatus === 410);
}

/** The bookmarks whose pages are possibly broken, for the library's filter. */
export function possiblyBrokenIds(snapshots: ReadonlyMap<string, Snapshot>): Set<string> {
  const ids = new Set<string>();
  for (const [bookmarkId, snapshot] of snapshots) {
    if (isPossiblyBroken(snapshot)) {
      ids.add(bookmarkId);
    }
  }
  return ids;
}

/** The views the viewer offers for a snapshot's kind, in menu order. */
```

The rows live in the snapshots store, so the library passes the possibly broken IDs in. That keeps `bookmarks-store` from importing the snapshots store. In `store/bookmarks-store.ts`:

Replace:

```ts
type ViewMode = BookmarkViewMode;
type SortBy = BookmarkSortBy;
type FilterType = "all" | "favorites" | "with-tags" | "without-tags";
type BookmarkStoreName = "bookmarks" | "archived-bookmarks" | "trashed-bookmarks";

interface TrashedBookmarkRecord extends Bookmark {
```

with:

```ts
type ViewMode = BookmarkViewMode;
type SortBy = BookmarkSortBy;
type FilterType = "all" | "favorites" | "with-tags" | "without-tags" | "possibly-broken";
type BookmarkStoreName = "bookmarks" | "archived-bookmarks" | "trashed-bookmarks";

interface TrashedBookmarkRecord extends Bookmark {
```

Replace:

```ts
  reassignCollection: (fromId: string, toId: string) => void;

  // Computed
  getFilteredBookmarks: (workspaceCollectionIds: Set<string>, expandedTagIds?: ReadonlySet<string>) => Bookmark[];
  getFavoriteBookmarks: () => Bookmark[];
  getArchivedBookmarks: () => Bookmark[];
  getTrashedBookmarks: () => Bookmark[];
```

with:

```ts
  reassignCollection: (fromId: string, toId: string) => void;

  // Computed
  /** possiblyBrokenIds feeds the "possibly-broken" filter; the snapshot rows live in the snapshots store. */
  getFilteredBookmarks: (
    workspaceCollectionIds: Set<string>,
    expandedTagIds?: ReadonlySet<string>,
    possiblyBrokenIds?: ReadonlySet<string>,
  ) => Bookmark[];
  getFavoriteBookmarks: () => Bookmark[];
  getArchivedBookmarks: () => Bookmark[];
  getTrashedBookmarks: () => Bookmark[];
```

Replace:

```ts
      // workspaceCollectionIds: Set of collection IDs in the active workspace
      // (pass from caller to avoid circular import with workspace-store)
      getFilteredBookmarks: (workspaceCollectionIds, expandedTagIds) => {
        const state = get();
        let filtered = Array.from(state.bookmarks.values()).filter(
          (b) =>
```

with:

```ts
      // workspaceCollectionIds: Set of collection IDs in the active workspace
      // (pass from caller to avoid circular import with workspace-store)
      getFilteredBookmarks: (workspaceCollectionIds, expandedTagIds, possiblyBrokenIds) => {
        const state = get();
        let filtered = Array.from(state.bookmarks.values()).filter(
          (b) =>
```

Replace:

```ts
          case "without-tags":
            filtered = filtered.filter((b) => b.tags.length === 0);
            break;
        }

        return sortBookmarks(applySearch(filtered, state.searchQuery), state.sortBy);
```

with:

```ts
          case "without-tags":
            filtered = filtered.filter((b) => b.tags.length === 0);
            break;
          case "possibly-broken":
            filtered = filtered.filter((b) => possiblyBrokenIds?.has(b.id) === true);
            break;
        }

        return sortBookmarks(applySearch(filtered, state.searchQuery), state.sortBy);
```

The library reads the rows only while the filter is on. In `components/dashboard/content/index.tsx`:

Replace:

```tsx
import { useWorkspaceCollectionReset } from "@/hooks/use-workspace-collection-reset";
import { useHighlightDeepLink } from "@/hooks/use-highlight-deep-link";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { useTabsStore } from "@/store/tabs-store";
import { BulkActionBar } from "@/components/dashboard/bulk-actions";
```

with:

```tsx
import { useWorkspaceCollectionReset } from "@/hooks/use-workspace-collection-reset";
import { useHighlightDeepLink } from "@/hooks/use-highlight-deep-link";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { useSnapshotsStore } from "@/store/snapshots-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { useTabsStore } from "@/store/tabs-store";
import { BulkActionBar } from "@/components/dashboard/bulk-actions";
```

Replace:

```tsx
import { getActiveWorkspaceCollectionIds, getActiveWorkspaceCollections } from "@/lib/workspace-visibility";
import { useTagTree } from "@/hooks/use-tag-tree";
import { expandTagSelection } from "@/lib/tag-tree";
import type { Bookmark as BookmarkType } from "@/lib/types";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { buildContentRows, type BookmarkGroup } from "./row-model";
```

with:

```tsx
import { getActiveWorkspaceCollectionIds, getActiveWorkspaceCollections } from "@/lib/workspace-visibility";
import { useTagTree } from "@/hooks/use-tag-tree";
import { expandTagSelection } from "@/lib/tag-tree";
import { possiblyBrokenIds } from "@/lib/snapshots";
import type { Bookmark as BookmarkType } from "@/lib/types";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { buildContentRows, type BookmarkGroup } from "./row-model";
```

Replace:

```tsx
    [tree, selectedTags]
  );

  const filteredBookmarks = React.useMemo(
    () => getFilteredBookmarks(workspaceCollectionIds, expandedTagIds),
    [bookmarks, selectedCollection, selectedTags, filterType, searchQuery, sortBy, workspaceCollectionIds, expandedTagIds]
  );

  const currentCollection =
```

with:

```tsx
    [tree, selectedTags]
  );

  // Snapshot rows matter only to the "possibly broken" filter.
  const brokenFilterRows = useSnapshotsStore(s => filterType === "possibly-broken" ? s.snapshots : null);
  const brokenIds = React.useMemo(
    () => brokenFilterRows ? possiblyBrokenIds(brokenFilterRows) : undefined,
    [brokenFilterRows]
  );

  const filteredBookmarks = React.useMemo(
    () => getFilteredBookmarks(workspaceCollectionIds, expandedTagIds, brokenIds),
    [bookmarks, selectedCollection, selectedTags, filterType, searchQuery, sortBy, workspaceCollectionIds, expandedTagIds, brokenIds]
  );

  const currentCollection =
```

In `components/dashboard/header.tsx`:

Replace:

```tsx
import { cn } from "@/lib/utils";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { notifyDashboardLayoutChange } from "@/lib/dashboard-layout-events";

const sortOptions = [
  { value: "date-newest", labelKey: "header_sortDateNewest", shortLabelKey: "header_sortShortAddedNewest" },
```

with:

```tsx
import { cn } from "@/lib/utils";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { notifyDashboardLayoutChange } from "@/lib/dashboard-layout-events";
import { useSnapshotsEnabled } from "@/hooks/use-snapshots-enabled";

const sortOptions = [
  { value: "date-newest", labelKey: "header_sortDateNewest", shortLabelKey: "header_sortShortAddedNewest" },
```

Replace:

```tsx
  { value: "favorites", labelKey: "header_filterFavorites" },
  { value: "with-tags", labelKey: "header_filterWithTags" },
  { value: "without-tags", labelKey: "header_filterWithoutTags" },
] as const;

export function BookmarksToolbar({ includeTypeFilter }: { includeTypeFilter: boolean }) {
```

with:

```tsx
  { value: "favorites", labelKey: "header_filterFavorites" },
  { value: "with-tags", labelKey: "header_filterWithTags" },
  { value: "without-tags", labelKey: "header_filterWithoutTags" },
  { value: "possibly-broken", labelKey: "header_filterPossiblyBroken" },
] as const;

export function BookmarksToolbar({ includeTypeFilter }: { includeTypeFilter: boolean }) {
```

Replace:

```tsx
  const setSortBy = useBookmarksStore(s => s.setSortBy);
  const filterType = useBookmarksStore(s => s.filterType);
  const setFilterType = useBookmarksStore(s => s.setFilterType);

  const currentSort = sortOptions.find((opt) => opt.value === sortBy);
  const currentFilter = filterOptions.find((opt) => opt.value === filterType);
```

with:

```tsx
  const setSortBy = useBookmarksStore(s => s.setSortBy);
  const filterType = useBookmarksStore(s => s.filterType);
  const setFilterType = useBookmarksStore(s => s.setFilterType);
  const snapshotsEnabled = useSnapshotsEnabled();

  const currentSort = sortOptions.find((opt) => opt.value === sortBy);
  const currentFilter = filterOptions.find((opt) => opt.value === filterType);
```

Replace:

```tsx
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            {t("header_filterBy")}
          </DropdownMenuLabel>
          {filterOptions.map((option) => (
            <DropdownMenuItem
              key={option.value}
              onClick={() => setFilterType(option.value)}
```

with:

```tsx
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            {t("header_filterBy")}
          </DropdownMenuLabel>
          {filterOptions.filter((option) => option.value !== "possibly-broken" || snapshotsEnabled).map((option) => (
            <DropdownMenuItem
              key={option.value}
              onClick={() => setFilterType(option.value)}
```

In `components/dashboard/shared/active-filter-chips.tsx`:

Replace:

```tsx
          {filterType === "favorites" && t("bookmarksContent_favoritesOnly")}
          {filterType === "with-tags" && t("bookmarksContent_withTags")}
          {filterType === "without-tags" && t("bookmarksContent_withoutTags")}
          <button
            type="button"
            aria-label={t("activeFilterChips_removeTypeFilter")}
```

with:

```tsx
          {filterType === "favorites" && t("bookmarksContent_favoritesOnly")}
          {filterType === "with-tags" && t("bookmarksContent_withTags")}
          {filterType === "without-tags" && t("bookmarksContent_withoutTags")}
          {filterType === "possibly-broken" && t("bookmarksContent_possiblyBroken")}
          <button
            type="button"
            aria-label={t("activeFilterChips_removeTypeFilter")}
```

- [ ] **Step 4: Add the bulk action**

In `store/snapshots-store.ts`, export the notice lookup so the bulk bar reports errors the same way:

Replace:

```ts
};

let _noticeTimer: ReturnType<typeof setTimeout> | null = null;

function actionError(error: unknown): SnapshotActionError {
  if (!(error instanceof ApiError)) {
```

with:

```ts
};

let _noticeTimer: ReturnType<typeof setTimeout> | null = null;

/** The notice for a failed snapshot action; null for quota_exceeded, which the quota alert reports. */
export function snapshotErrorNotice(error: SnapshotActionError): string | null {
  return error === "quota_exceeded" ? null : ERROR_NOTICES[error];
}

function actionError(error: unknown): SnapshotActionError {
  if (!(error instanceof ApiError)) {
```

Replace:

```ts
export const useSnapshotsStore = create<SnapshotsState>()((set, get) => {
  const showError = (error: SnapshotActionError) => {
    if (error !== "quota_exceeded") {
      get().showNotice({ messageKey: ERROR_NOTICES[error], tone: "error" });
    }
  };
```

with:

```ts
export const useSnapshotsStore = create<SnapshotsState>()((set, get) => {
  const showError = (error: SnapshotActionError) => {
    const messageKey = snapshotErrorNotice(error);
    if (messageKey) {
      get().showNotice({ messageKey, tone: "error" });
    }
  };
```

The selection stays, because saving snapshots changes nothing in the library. In `components/dashboard/bulk-actions/index.tsx`:

Replace:

```tsx
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { BulkNotice, useBulkNotice } from "./bulk-notice";
import { BulkTagsMenu } from "./tags-menu";
```

with:

```tsx
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSelectionStore } from "@/store/selection-store";
import { useWorkspaceStore } from "@/store/workspace-store";
import { snapshotErrorNotice, useSnapshotsStore } from "@/store/snapshots-store";
import { useSnapshotsEnabled } from "@/hooks/use-snapshots-enabled";
import { BulkNotice, useBulkNotice } from "./bulk-notice";
import { BulkTagsMenu } from "./tags-menu";
```

Replace:

```tsx
  const trashBookmarks = useBookmarksStore((s) => s.trashBookmarks);
  const [notice, showNotice] = useBulkNotice();
  const openUrlsAsGroup = useTabsStore((s) => s.openUrlsAsGroup);
  const [pendingOpen, setPendingOpen] = React.useState<OpenMode | null>(null);

  // Observe empty transitions directly: clear and reselect can share a React batch.
```

with:

```tsx
  const trashBookmarks = useBookmarksStore((s) => s.trashBookmarks);
  const [notice, showNotice] = useBulkNotice();
  const openUrlsAsGroup = useTabsStore((s) => s.openUrlsAsGroup);
  const requestSnapshots = useSnapshotsStore((s) => s.request);
  const snapshotsEnabled = useSnapshotsEnabled();
  const [pendingOpen, setPendingOpen] = React.useState<OpenMode | null>(null);

  // Observe empty transitions directly: clear and reselect can share a React batch.
```

Replace:

```tsx
    }
  };

  return (
    <>
      {notice && <BulkNotice notice={notice} />}
```

with:

```tsx
    }
  };

  const handleSaveSnapshots = async () => {
    const result = await requestSnapshots(selected.map((bookmark) => bookmark.id));
    if (result.error) {
      const messageKey = snapshotErrorNotice(result.error);
      if (messageKey) {
        showNotice({ tone: "error", message: t(messageKey) });
      }
      return;
    }
    showNotice({
      tone: "success",
      message: t("bulkActions_snapshotsQueued", [String(result.queued.length), String(result.skipped.length)]),
    });
  };

  return (
    <>
      {notice && <BulkNotice notice={notice} />}
```

Replace:

```tsx
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void handleCopy("plain")}>{t("bulkActions_copyLinks")}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleCopy("markdown")}>{t("bulkActions_copyMarkdown")}</DropdownMenuItem>
                {/* Below the sm breakpoint, Open and Archive live here. */}
                <DropdownMenuSeparator className="sm:hidden" />
                <DropdownMenuItem className="sm:hidden" onSelect={() => handleOpen("tabs")}>{t("bulkActions_openAll")}</DropdownMenuItem>
```

with:

```tsx
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void handleCopy("plain")}>{t("bulkActions_copyLinks")}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleCopy("markdown")}>{t("bulkActions_copyMarkdown")}</DropdownMenuItem>
                {snapshotsEnabled && (
                  <DropdownMenuItem onSelect={() => void handleSaveSnapshots()}>{t("bulkActions_saveSnapshots")}</DropdownMenuItem>
                )}
                {/* Below the sm breakpoint, Open and Archive live here. */}
                <DropdownMenuSeparator className="sm:hidden" />
                <DropdownMenuItem className="sm:hidden" onSelect={() => handleOpen("tabs")}>{t("bulkActions_openAll")}</DropdownMenuItem>
```

- [ ] **Step 5: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
  },
  "header_filterWithoutTags": {
    "message": "Without Tags"
  },
  "header_titleBookmarks": {
    "message": "Bookmarks"
```

with:

```json
  },
  "header_filterWithoutTags": {
    "message": "Without Tags"
  },
  "header_filterPossiblyBroken": {
    "message": "Possibly broken"
  },
  "header_titleBookmarks": {
    "message": "Bookmarks"
```

Replace:

```json
  },
  "bookmarksContent_withoutTags": {
    "message": "Without tags"
  },
  "bookmarksContent_clearFilters": {
    "message": "Clear filters"
```

with:

```json
  },
  "bookmarksContent_withoutTags": {
    "message": "Without tags"
  },
  "bookmarksContent_possiblyBroken": {
    "message": "Possibly broken links"
  },
  "bookmarksContent_clearFilters": {
    "message": "Clear filters"
```

Replace:

```json
  "bulkActions_copyMarkdown": {
    "message": "Copy as Markdown list"
  },
  "bulkActions_copiedOne": {
    "message": "Copied 1 link"
  },
```

with:

```json
  "bulkActions_copyMarkdown": {
    "message": "Copy as Markdown list"
  },
  "bulkActions_saveSnapshots": {
    "message": "Save snapshots"
  },
  "bulkActions_snapshotsQueued": {
    "message": "Queued $1, skipped $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "bulkActions_copiedOne": {
    "message": "Copied 1 link"
  },
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
  },
  "header_filterWithoutTags": {
    "message": "无标签"
  },
  "header_titleBookmarks": {
    "message": "书签"
```

with:

```json
  },
  "header_filterWithoutTags": {
    "message": "无标签"
  },
  "header_filterPossiblyBroken": {
    "message": "可能失效"
  },
  "header_titleBookmarks": {
    "message": "书签"
```

Replace:

```json
  },
  "bookmarksContent_withoutTags": {
    "message": "无标签"
  },
  "bookmarksContent_clearFilters": {
    "message": "清除筛选"
```

with:

```json
  },
  "bookmarksContent_withoutTags": {
    "message": "无标签"
  },
  "bookmarksContent_possiblyBroken": {
    "message": "可能失效的链接"
  },
  "bookmarksContent_clearFilters": {
    "message": "清除筛选"
```

Replace:

```json
  "bulkActions_copyMarkdown": {
    "message": "复制为 Markdown 列表"
  },
  "bulkActions_copiedOne": {
    "message": "已复制 1 个链接"
  },
```

with:

```json
  "bulkActions_copyMarkdown": {
    "message": "复制为 Markdown 列表"
  },
  "bulkActions_saveSnapshots": {
    "message": "保存快照"
  },
  "bulkActions_snapshotsQueued": {
    "message": "已排队 $1 个，跳过 $2 个",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "bulkActions_copiedOne": {
    "message": "已复制 1 个链接"
  },
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
bun test test/bulk-snapshots.test.tsx test/possibly-broken-filter.test.tsx test/bulk-action-bar.test.tsx test/library-visible-filters.test.tsx test/snapshots.test.ts
bun run compile
```

Expected: all pass. No type errors.

- [ ] **Step 7: Commit**

```bash
git add lib/snapshots.ts store/snapshots-store.ts store/bookmarks-store.ts \
  components/dashboard/bulk-actions/index.tsx components/dashboard/content/index.tsx \
  components/dashboard/header.tsx components/dashboard/shared/active-filter-chips.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json \
  test/bulk-snapshots.test.tsx test/possibly-broken-filter.test.tsx
git commit -m "feat(snapshots): save snapshots in bulk and filter possibly broken links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/snapshots.ts store/snapshots-store.ts \
  store/bookmarks-store.ts components/dashboard/bulk-actions/index.tsx components/dashboard/content/index.tsx \
  components/dashboard/header.tsx components/dashboard/shared/active-filter-chips.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/bulk-snapshots.test.tsx \
  test/possibly-broken-filter.test.tsx
```

---

### Task 6: Reader document and snapshot file views

**Files:**
- Modify: `lib/snapshots.ts`, both `messages.json`
- Create: `lib/snapshot-reader.ts`, `components/dashboard/snapshot/snapshot-views.tsx`
- Test: `test/snapshot-reader.test.ts`, `test/snapshot-views.test.tsx` (new)

**Interfaces:**
- Consumes: `snapshotFileUrl`, `snapshotViewUrl`, `Snapshot`, `SnapshotView` (Task 1); `refresh()` (Task 3); `useTheme()` from `lib/theme.ts`.
- Produces:
  - `isWebUrl(url)`, now exported from `lib/snapshots.ts`.
  - `buildReaderDocument(readerHtml, { baseUrl, dark }): string`.
  - `SnapshotFileView({ snapshot, view, serverUrl, pageUrl })`, which fills its container.
  - Message keys: `snapshotViewer_loading`, `snapshotViewer_fileMissing`, `snapshotViewer_fileError`, `snapshotViewer_readerFrame`, `snapshotViewer_archiveFrame`, `snapshotViewer_pdfFrame`, `snapshotViewer_screenshotAlt`, `snapshotViewer_imageAlt`.

- [ ] **Step 1: Write the failing tests**

Create `test/snapshot-reader.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { setupDom, teardownDom } from "./helpers/dom-environment";
import { importFresh } from "./helpers/module-replacer";

let buildReaderDocument: typeof import("@/lib/snapshot-reader").buildReaderDocument;

beforeAll(async () => {
  setupDom();
  ({ buildReaderDocument } = await importFresh<typeof import("@/lib/snapshot-reader")>("lib/snapshot-reader.ts"));
});

afterAll(async () => {
  await teardownDom();
});

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("reader document", () => {
  test("links resolve against the page and open in new tabs", () => {
    const document = parse(buildReaderDocument('<p><a href="/next">Next</a></p>', { baseUrl: "https://example.com/post", dark: false }));
    const base = document.querySelector("base");
    expect(base?.getAttribute("href")).toBe("https://example.com/post");
    expect(base?.getAttribute("target")).toBe("_blank");
    const link = document.querySelector("a");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  test("images without alt text render nothing when they fail; alt text stays", () => {
    const document = parse(buildReaderDocument(
      '<img src="https://cdn.example.com/a.png"><img src="https://cdn.example.com/b.png" alt="A chart">',
      { baseUrl: "https://example.com/", dark: false },
    ));
    const [first, second] = Array.from(document.querySelectorAll("img"));
    expect(first?.getAttribute("alt")).toBe("");
    expect(second?.getAttribute("alt")).toBe("A chart");
    expect(first?.getAttribute("loading")).toBe("lazy");
    expect(first?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  test("uses a reading width and the app's light or dark colors", () => {
    const light = buildReaderDocument("<p>Text</p>", { baseUrl: "https://example.com/", dark: false });
    const dark = buildReaderDocument("<p>Text</p>", { baseUrl: "https://example.com/", dark: true });
    expect(light).toContain("max-width: 720px");
    expect(light).toContain("color-scheme: light");
    expect(dark).toContain("color-scheme: dark");
    expect(parse(dark).body.textContent).toBe("Text");
  });

  test("an address that is not http or https is no base", () => {
    const document = parse(buildReaderDocument("<p>Text</p>", { baseUrl: "javascript:alert(1)", dark: false }));
    expect(document.querySelector("base")?.hasAttribute("href")).toBe(false);
  });
});
```

The views test serves files from a map by URL; any other URL answers 404. `Probe` reads the row from the store the way the viewer does, so a pull that replaces the row reaches the view.

Create `test/snapshot-views.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { SnapshotView } from "@/lib/snapshots";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeSnapshot, snapshotMap } from "./helpers/snapshot-fixtures";

const replacer = createModuleReplacer();
const originalFetch = globalThis.fetch;
const fetched: string[] = [];
let files = new Map<string, string>();
let app: AppModules;
let SnapshotFileView: typeof import("@/components/dashboard/snapshot/snapshot-views").SnapshotFileView;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  ({ SnapshotFileView } = await importFresh<typeof import("@/components/dashboard/snapshot/snapshot-views")>(
    "components/dashboard/snapshot/snapshot-views.tsx",
  ));
  globalThis.fetch = mock(async (input: string | URL | Request) => {
    const url = String(input);
    fetched.push(url);
    const body = files.get(url);
    return body === undefined ? new Response("", { status: 404 }) : new Response(body, { status: 200 });
  }) as typeof fetch;
});

afterAll(async () => {
  view?.unmount();
  globalThis.fetch = originalFetch;
  useSnapshotsStore.getState().reset();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  fetched.length = 0;
  files = new Map();
});

function Probe({ shown }: { shown: SnapshotView }) {
  const snapshot = useSnapshotsStore((s) => s.snapshots.get("b1"));
  if (!snapshot) {
    return null;
  }
  return createElement(SnapshotFileView, { snapshot, view: shown, serverUrl: "https://sync.test", pageUrl: "https://example.com/post" });
}

describe("snapshot file views", () => {
  test("the reader version shows in a sandboxed frame without scripts", async () => {
    files.set("https://sync.test/snapshot-assets/b1-reader?sig=r", "<p>Reader text</p>");
    useSnapshotsStore.setState({ snapshots: snapshotMap([makeSnapshot("b1")]), refresh: mock(async () => {}) });
    view = render(app, createElement(Probe, { shown: "reader" }));
    await wait(0);
    const frame = view.container.querySelector("iframe");
    expect(frame?.getAttribute("title")).toBe("snapshotViewer_readerFrame");
    expect(frame?.getAttribute("sandbox")).toBe("allow-popups allow-popups-to-escape-sandbox");
    expect(frame?.getAttribute("srcdoc")).toContain("<p>Reader text</p>");
    expect(frame?.getAttribute("srcdoc")).toContain('<base href="https://example.com/post" target="_blank">');
  });

  test("the archive shows in a frame without permissions, screenshots as images, and PDFs in a plain frame", async () => {
    files.set("https://sync.test/snapshot-assets/a?sig=1", "<html></html>");
    files.set("https://sync.test/snapshot-assets/s?sig=1", "jpeg");
    files.set("https://sync.test/snapshot-assets/f?sig=1", "%PDF");
    useSnapshotsStore.setState({
      snapshots: snapshotMap([makeSnapshot("b1", { archiveUrl: "/snapshot-assets/a?sig=1", screenshotUrl: "/snapshot-assets/s?sig=1" })]),
      refresh: mock(async () => {}),
    });
    view = render(app, createElement(Probe, { shown: "archive" }));
    await wait(0);
    const archive = view.container.querySelector("iframe");
    expect(archive?.getAttribute("sandbox")).toBe("");
    expect(archive?.getAttribute("src")).toBe("https://sync.test/snapshot-assets/a?sig=1");

    view.rerender(createElement(Probe, { shown: "screenshot" }));
    await wait(0);
    expect(view.container.querySelector("img")?.getAttribute("src")).toBe("https://sync.test/snapshot-assets/s?sig=1");

    act(() => {
      useSnapshotsStore.setState({
        snapshots: snapshotMap([makeSnapshot("b1", { kind: "pdf", readerUrl: "", screenshotUrl: "", coverUrl: "", fileUrl: "/snapshot-assets/f?sig=1" })]),
      });
    });
    view.rerender(createElement(Probe, { shown: "file" }));
    await wait(0);
    const pdf = view.container.querySelector("iframe");
    expect(pdf?.getAttribute("title")).toBe("snapshotViewer_pdfFrame");
    expect(pdf?.getAttribute("src")).toBe("https://sync.test/snapshot-assets/f?sig=1");
    expect(pdf?.hasAttribute("sandbox")).toBe(false);
  });

  test("a 404 pulls once and retries with the new URL", async () => {
    files.set("https://sync.test/snapshot-assets/new-reader?sig=n", "<p>New text</p>");
    const pull = mock(async () => {
      useSnapshotsStore.setState({ snapshots: snapshotMap([makeSnapshot("b1", { readerUrl: "/snapshot-assets/new-reader?sig=n" })]) });
    });
    useSnapshotsStore.setState({ snapshots: snapshotMap([makeSnapshot("b1")]), refresh: pull });
    view = render(app, createElement(Probe, { shown: "reader" }));
    await wait(10);
    expect(pull).toHaveBeenCalledTimes(1);
    expect(fetched).toEqual([
      "https://sync.test/snapshot-assets/b1-reader?sig=r",
      "https://sync.test/snapshot-assets/new-reader?sig=n",
    ]);
    expect(view.container.querySelector("iframe")?.getAttribute("srcdoc")).toContain("New text");
  });

  test("a second 404 means the file is gone", async () => {
    const pull = mock(async () => {});
    useSnapshotsStore.setState({ snapshots: snapshotMap([makeSnapshot("b1")]), refresh: pull });
    view = render(app, createElement(Probe, { shown: "screenshot" }));
    await wait(10);
    expect(pull).toHaveBeenCalledTimes(1);
    expect(fetched).toHaveLength(2);
    expect(view.container.textContent).toBe("snapshotViewer_fileMissing");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test test/snapshot-reader.test.ts test/snapshot-views.test.tsx
```

Expected: both files fail to load, with `Cannot find module '../../lib/snapshot-reader.ts?fresh=…'` and `Cannot find module '../../components/dashboard/snapshot/snapshot-views.tsx?fresh=…'`.

- [ ] **Step 3: Export `isWebUrl`**

In `lib/snapshots.ts`:

Replace:

```ts
function isWebUrl(url: string): boolean {
```

with:

```ts
/** Whether a URL uses http or https. */
export function isWebUrl(url: string): boolean {
```

- [ ] **Step 4: Build the reader document**

The colors are fixed values: the frame cannot read the app's CSS variables.

Create `lib/snapshot-reader.ts`:

```ts
import { isWebUrl } from "@/lib/snapshots";

export interface ReaderDocumentOptions {
  /** The bookmark's address: relative links and images in the reader version resolve against it. */
  baseUrl: string;
  dark: boolean;
}

interface ReaderColors {
  background: string;
  text: string;
  muted: string;
  link: string;
  rule: string;
  code: string;
}

const LIGHT: ReaderColors = { background: "#ffffff", text: "#1f2328", muted: "#59636e", link: "#0969da", rule: "#d1d9e0", code: "#f6f8fa" };
const DARK: ReaderColors = { background: "#0d1117", text: "#e6edf3", muted: "#9198a1", link: "#4493f8", rule: "#3d444d", code: "#151b23" };

function readerStyles(dark: boolean): string {
  const colors = dark ? DARK : LIGHT;
  return [
    `:root { color-scheme: ${dark ? "dark" : "light"}; }`,
    `html { background: ${colors.background}; }`,
    `body { box-sizing: border-box; max-width: 720px; margin: 0 auto; padding: 32px 24px 64px; color: ${colors.text}; font: 17px/1.65 system-ui, -apple-system, "Segoe UI", sans-serif; overflow-wrap: break-word; }`,
    `a { color: ${colors.link}; }`,
    "img, svg, video { max-width: 100%; height: auto; }",
    `figcaption, small { color: ${colors.muted}; font-size: 0.875em; }`,
    `blockquote { margin: 1.5em 0; padding-left: 1em; border-left: 3px solid ${colors.rule}; color: ${colors.muted}; }`,
    `pre, code { background: ${colors.code}; border-radius: 6px; font-size: 0.9em; }`,
    "pre { padding: 12px 16px; overflow-x: auto; }",
    `hr { border: 0; border-top: 1px solid ${colors.rule}; }`,
    "table { display: block; overflow-x: auto; border-collapse: collapse; }",
    `th, td { border: 1px solid ${colors.rule}; padding: 4px 8px; }`,
  ].join("\n");
}

/**
 * The document the reader frame shows: the reader version at a reading
 * width of about 720 px, in the app's light or dark colors. Links open in
 * new tabs. Images without alt text get alt="", so one that fails to load
 * renders nothing. The HTML is only parsed here; the frame runs no scripts.
 */
export function buildReaderDocument(readerHtml: string, options: ReaderDocumentOptions): string {
  const parsed = new DOMParser().parseFromString(readerHtml, "text/html");
  for (const image of Array.from(parsed.querySelectorAll("img"))) {
    if (!image.hasAttribute("alt")) {
      image.setAttribute("alt", "");
    }
    image.setAttribute("loading", "lazy");
    image.setAttribute("referrerpolicy", "no-referrer");
  }
  for (const link of Array.from(parsed.querySelectorAll("a[href]"))) {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  }
  const base = parsed.createElement("base");
  if (isWebUrl(options.baseUrl)) {
    base.setAttribute("href", options.baseUrl);
  }
  base.setAttribute("target", "_blank");
  return [
    "<!doctype html>",
    '<html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">',
    base.outerHTML,
    `<style>${readerStyles(options.dark)}</style>`,
    `</head><body>${parsed.body.innerHTML}</body></html>`,
  ].join("");
}
```

- [ ] **Step 5: Add the file views**

`SnapshotFileView` handles one view:
- It requests the file first, the whole text for the reader version and only the status otherwise (Note 9).
- The first 404 pulls and tries again with the URL the pull brings.
- The reader version goes into `srcdoc` with `sandbox="allow-popups allow-popups-to-escape-sandbox"`: no scripts and no `allow-same-origin`.
- The archive frame has an empty `sandbox`, and PDFs use a plain frame, because browsers do not open PDFs in sandboxed documents.

Create `components/dashboard/snapshot/snapshot-views.tsx`:

```tsx
import * as React from "react";
import { Loader2 } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { buildReaderDocument } from "@/lib/snapshot-reader";
import { snapshotFileUrl, snapshotViewUrl, type Snapshot, type SnapshotView } from "@/lib/snapshots";
import { useTheme } from "@/lib/theme";
import { useSnapshotsStore } from "@/store/snapshots-store";

type SnapshotFileState =
  | { status: "loading" }
  | { status: "ready"; text: string }
  | { status: "missing" }
  | { status: "error" };

/**
 * Requests a snapshot file: the whole text for the reader version, only the
 * status for files an <img> or <iframe> shows, since those cannot report a
 * 404. A 404 usually means another device just replaced the snapshot, so the
 * first one pulls the new URLs and tries again; a second one means the file
 * is gone.
 */
function useSnapshotFile(url: string, read: "text" | "status"): SnapshotFileState {
  const refresh = useSnapshotsStore((s) => s.refresh);
  const [state, setState] = React.useState<SnapshotFileState>({ status: "loading" });
  const [attempt, setAttempt] = React.useState(0);
  const retriedRef = React.useRef(false);

  React.useEffect(() => {
    let current = true;
    const controller = new AbortController();
    setState({ status: "loading" });
    const load = async () => {
      try {
        const response = await fetch(url, { credentials: "omit", signal: controller.signal });
        if (!current) {
          return;
        }
        if (response.status === 404) {
          if (retriedRef.current) {
            setState({ status: "missing" });
            return;
          }
          retriedRef.current = true;
          await refresh();
          if (current) {
            setAttempt((count) => count + 1);
          }
          return;
        }
        if (!response.ok) {
          setState({ status: "error" });
          return;
        }
        if (read === "status") {
          // The <img> or <iframe> loads the file itself.
          controller.abort();
          setState({ status: "ready", text: "" });
          return;
        }
        const text = await response.text();
        if (current) {
          setState({ status: "ready", text });
        }
      } catch {
        if (current) {
          setState({ status: "error" });
        }
      }
    };
    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [url, read, attempt, refresh]);

  return state;
}

interface SnapshotFileViewProps {
  snapshot: Snapshot;
  view: SnapshotView;
  serverUrl: string;
  /** The bookmark's address, which the reader version's relative links resolve against. */
  pageUrl: string;
}

/** One view of a snapshot, filling its container. Third-party HTML renders only in sandboxed frames without scripts. */
export function SnapshotFileView({ snapshot, view, serverUrl, pageUrl }: SnapshotFileViewProps) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const url = snapshotFileUrl(serverUrl, snapshotViewUrl(snapshot, view));
  const state = useSnapshotFile(url, view === "reader" ? "text" : "status");
  const readerText = view === "reader" && state.status === "ready" ? state.text : null;
  const readerDocument = React.useMemo(
    () => (readerText === null ? "" : buildReaderDocument(readerText, { baseUrl: pageUrl, dark: resolvedTheme === "dark" })),
    [readerText, pageUrl, resolvedTheme],
  );

  if (state.status === "loading") {
    return (
      <div role="status" className="flex size-full items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
        <span className="sr-only">{t("snapshotViewer_loading")}</span>
      </div>
    );
  }
  if (state.status !== "ready") {
    return (
      <p role="status" className="p-6 text-center text-sm text-muted-foreground">
        {t(state.status === "missing" ? "snapshotViewer_fileMissing" : "snapshotViewer_fileError")}
      </p>
    );
  }
  if (view === "reader") {
    return (
      <iframe
        title={t("snapshotViewer_readerFrame")}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        srcDoc={readerDocument}
        className="size-full border-0"
      />
    );
  }
  if (view === "archive") {
    return <iframe title={t("snapshotViewer_archiveFrame")} sandbox="" src={url} className="size-full border-0 bg-white" />;
  }
  if (view === "file" && snapshot.kind === "pdf") {
    return <iframe title={t("snapshotViewer_pdfFrame")} src={url} className="size-full border-0" />;
  }
  return (
    <div className="flex size-full items-start justify-center overflow-auto p-4">
      <img
        src={url}
        alt={t(view === "screenshot" ? "snapshotViewer_screenshotAlt" : "snapshotViewer_imageAlt")}
        className="h-auto max-w-full rounded-md border shadow-sm"
      />
    </div>
  );
}
```

- [ ] **Step 6: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
  "snapshot_possiblyBroken": {
    "message": "The original page may be gone"
  },
```

with:

```json
  "snapshot_possiblyBroken": {
    "message": "The original page may be gone"
  },
  "snapshotViewer_loading": {
    "message": "Loading the snapshot"
  },
  "snapshotViewer_fileMissing": {
    "message": "This snapshot file isn't available anymore."
  },
  "snapshotViewer_fileError": {
    "message": "Couldn't load the snapshot. Check your connection and try again."
  },
  "snapshotViewer_readerFrame": {
    "message": "Reader version of the page"
  },
  "snapshotViewer_archiveFrame": {
    "message": "Full-page archive"
  },
  "snapshotViewer_pdfFrame": {
    "message": "Saved PDF"
  },
  "snapshotViewer_screenshotAlt": {
    "message": "Screenshot of the page"
  },
  "snapshotViewer_imageAlt": {
    "message": "Saved image"
  },
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
  "snapshot_possiblyBroken": {
    "message": "原页面可能已失效"
  },
```

with:

```json
  "snapshot_possiblyBroken": {
    "message": "原页面可能已失效"
  },
  "snapshotViewer_loading": {
    "message": "正在加载快照"
  },
  "snapshotViewer_fileMissing": {
    "message": "此快照文件已不可用。"
  },
  "snapshotViewer_fileError": {
    "message": "无法加载快照，请检查网络后重试。"
  },
  "snapshotViewer_readerFrame": {
    "message": "页面的阅读版"
  },
  "snapshotViewer_archiveFrame": {
    "message": "完整存档"
  },
  "snapshotViewer_pdfFrame": {
    "message": "保存的 PDF"
  },
  "snapshotViewer_screenshotAlt": {
    "message": "页面截图"
  },
  "snapshotViewer_imageAlt": {
    "message": "保存的图片"
  },
```

- [ ] **Step 7: Run the tests to verify they pass**

```bash
bun test test/snapshot-reader.test.ts test/snapshot-views.test.tsx test/snapshots.test.ts
bun run compile
```

Expected: all pass. No type errors.

- [ ] **Step 8: Commit**

```bash
git add lib/snapshots.ts lib/snapshot-reader.ts components/dashboard/snapshot/snapshot-views.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json \
  test/snapshot-reader.test.ts test/snapshot-views.test.tsx
git commit -m "feat(snapshots): show snapshot files and the reader version in sandboxed views

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/snapshots.ts lib/snapshot-reader.ts \
  components/dashboard/snapshot/snapshot-views.tsx public/_locales/en/messages.json \
  public/_locales/zh_CN/messages.json test/snapshot-reader.test.ts test/snapshot-views.test.tsx
```

---

### Task 7: Snapshot viewer page

**Files:**
- Create: `components/dashboard/snapshot/snapshot-viewer.tsx`
- Modify: `entrypoints/newtab/App.tsx`, both `messages.json`
- Test: `test/snapshot-viewer.test.tsx` (new)

**Interfaces:**
- Consumes:
  - `SnapshotFileView` (Task 6);
  - `hasSnapshot`, `resolveSnapshotView`, `snapshotViewsFor`, `snapshotViewUrl` (Task 1);
  - `saveSnapshot` (Task 3), `useSnapshotsEnabled` (Task 4);
  - `loadArchivedBookmarks()` from the bookmarks store.
- Produces:
  - `SnapshotViewer`, the route `snapshot/:bookmarkId`. It renders `<header>` with the toolbar, the notices, and the body.
  - Message keys: `snapshotViewer_back`, `snapshotViewer_openOriginal`, `snapshotViewer_capturedAt`, `snapshotViewer_viewMenu`, the `snapshotViewer_view*` labels, the `snapshotViewer_*` state and notice messages, and the `snapshotViewer_reason*` failure messages.

- [ ] **Step 1: Write the failing test**

The test renders the viewer in a `MemoryRouter`, next to an `<output>` that shows the current location. `fetch` answers every file with a short reader version.

Create `test/snapshot-viewer.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement, Fragment } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { Snapshot } from "@/lib/snapshots";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  openDropdown,
  render,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark } from "./helpers/library-fixtures";
import { makeSnapshot, snapshotMap } from "./helpers/snapshot-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const originalFetch = globalThis.fetch;
const saveSnapshot = mock(async (_bookmarkId: string) => {});
let app: AppModules;
let SnapshotViewer: typeof import("@/components/dashboard/snapshot/snapshot-viewer").SnapshotViewer;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let view: RenderResult | null = null;

const article = makeBookmark("b1", { title: "Article", collectionId: "reading" });

beforeAll(async () => {
  setupDom();
  const storageArea = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  Reflect.set(globalThis, "chrome", { storage: { local: storageArea, session: storageArea }, runtime: { sendMessage: async () => {} } });
  globalThis.fetch = mock(async () => new Response("<p>Reader</p>", { status: 200 })) as typeof fetch;
  app = await installAppModules(replacer);
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ useAuthStore } = await import("@/store/auth-store"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  ({ SnapshotViewer } = await importFresh<typeof import("@/components/dashboard/snapshot/snapshot-viewer")>(
    "components/dashboard/snapshot/snapshot-viewer.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  useSnapshotsStore.getState().reset();
  globalThis.fetch = originalFetch;
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  saveSnapshot.mockClear();
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap([article]),
    countsByCollection: countsByCollection([article]),
    archivedBookmarks: [],
    _archivedLoaded: true,
  });
  useAuthStore.setState({
    serverUrl: "https://sync.test",
    accessToken: "token",
    user: { id: "u", name: "U", email: "u@example.com", is_verified: true, created_at: 1, updated_at: 1 },
  });
  useSnapshotsStore.setState({ supported: true, snapshots: snapshotMap([makeSnapshot("b1")]), saveSnapshot });
});

function LocationProbe() {
  const location = useLocation();
  return createElement("output", null, `${location.pathname}${location.search}`);
}

async function showViewer(entry = "/snapshot/b1") {
  view = render(app, createElement(MemoryRouter, { initialEntries: [entry] },
    createElement(Routes, null,
      createElement(Route, {
        path: "/snapshot/:bookmarkId",
        element: createElement(Fragment, null, createElement(SnapshotViewer), createElement(LocationProbe)),
      }),
      createElement(Route, { path: "/", element: createElement(LocationProbe) }),
    )));
  await wait(0);
}

function showRow(snapshot: Snapshot | null) {
  useSnapshotsStore.setState({ snapshots: snapshotMap(snapshot ? [snapshot] : []) });
}

const currentLocation = () => document.querySelector("output")?.textContent;

describe("snapshot viewer", () => {
  test("shows the bookmark, its original address, and the capture time, with the reader version first", async () => {
    await showViewer();
    expect(getBySelector("h1").textContent).toBe("Article");
    const original = getBySelector<HTMLAnchorElement>('header a[target="_blank"]');
    expect(original.getAttribute("href")).toBe("https://example.com/b1");
    expect(original.getAttribute("rel")).toBe("noopener noreferrer");
    expect(document.body.textContent).toContain("snapshotViewer_capturedAt[");
    expect(getBySelector("iframe").getAttribute("title")).toBe("snapshotViewer_readerFrame");
  });

  test("keeps the chosen view in the address and offers only views with a file", async () => {
    await showViewer("/snapshot/b1?view=screenshot");
    expect(getBySelector("img").getAttribute("alt")).toBe("snapshotViewer_screenshotAlt");
    view?.unmount();

    await showViewer("/snapshot/b1?view=archive");
    expect(getBySelector("iframe").getAttribute("title")).toBe("snapshotViewer_readerFrame");
    await act(async () => {
      openDropdown(getBySelector('[aria-label="snapshotViewer_viewMenu[snapshotViewer_viewReader]"]'));
    });
    expect(getByText("snapshotViewer_viewArchive").hasAttribute("data-disabled")).toBe(true);
    click(getByText("snapshotViewer_viewScreenshot"));
    await wait(0);
    expect(currentLocation()).toBe("/snapshot/b1?view=screenshot");
    expect(getBySelector("img").getAttribute("alt")).toBe("snapshotViewer_screenshotAlt");
  });

  test("explains every state without a view", async () => {
    const states: Array<[Snapshot | null, string]> = [
      [null, "snapshotViewer_noneTitle"],
      [makeSnapshot("b1", { status: "queued", kind: "", pending: true, readerUrl: "", screenshotUrl: "", coverUrl: "" }), "snapshotViewer_saving"],
      [makeSnapshot("b1", { status: "failed", kind: "", failureReason: "timeout", readerUrl: "", screenshotUrl: "", coverUrl: "" }), "snapshotViewer_reasonTimeout"],
      [makeSnapshot("b1", { status: "failed", kind: "", failureReason: "http_error", failureStatus: 404, readerUrl: "", screenshotUrl: "", coverUrl: "" }), "snapshotViewer_reasonHttp[404]"],
      [makeSnapshot("b1", { status: "failed", kind: "", failureReason: "storage_full", readerUrl: "", screenshotUrl: "", coverUrl: "" }), "snapshotViewer_storageFullDesc"],
      [makeSnapshot("b1", { status: "unsupported", kind: "", failureReason: "unsupported", readerUrl: "", screenshotUrl: "", coverUrl: "" }), "snapshotViewer_unsupportedDesc"],
    ];
    for (const [snapshot, message] of states) {
      showRow(snapshot);
      await showViewer();
      expect(document.body.textContent).toContain(message);
      expect(document.querySelector("iframe")).toBeNull();
      view?.unmount();
      view = null;
    }
  });

  test("Save and Try again request a snapshot", async () => {
    showRow(null);
    await showViewer();
    click(getByText("snapshot_save"));
    expect(saveSnapshot).toHaveBeenCalledWith("b1");
    view?.unmount();

    showRow(makeSnapshot("b1", { status: "failed", kind: "", failureReason: "dns_error", readerUrl: "", screenshotUrl: "", coverUrl: "" }));
    await showViewer();
    click(getByText("snapshotViewer_retry"));
    expect(saveSnapshot).toHaveBeenCalledTimes(2);
  });

  test("a ready snapshot says when its last update failed and what is in progress", async () => {
    showRow(makeSnapshot("b1", { failureReason: "http_error", failureStatus: 404, pending: true, archivePending: true }));
    await showViewer();
    expect(document.body.textContent).toContain("snapshotViewer_keptSnapshot[");
    expect(document.body.textContent).toContain("snapshotViewer_updating");
    expect(document.body.textContent).toContain("snapshotViewer_archiveSaving");
    view?.unmount();

    showRow(makeSnapshot("b1", { archiveError: "too_large" }));
    await showViewer();
    expect(document.body.textContent).toContain("snapshotViewer_archiveTooLarge");
  });

  test("guests and missing bookmarks get a message", async () => {
    useAuthStore.setState({ user: null, accessToken: null, refreshToken: null });
    await showViewer();
    expect(document.body.textContent).toContain("snapshotViewer_unavailable");
    view?.unmount();

    useAuthStore.setState({ accessToken: "token", user: { id: "u", name: "U", email: "u@example.com", is_verified: true, created_at: 1, updated_at: 1 } });
    await showViewer("/snapshot/gone");
    expect(document.body.textContent).toContain("snapshotViewer_bookmarkMissing");
  });

  test("Back returns to the library when the viewer has no earlier page", async () => {
    await showViewer();
    click(getBySelector('[aria-label="snapshotViewer_back"]'));
    await wait(0);
    expect(currentLocation()).toBe("/");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
bun test test/snapshot-viewer.test.tsx
```

Expected: the file fails to load with `Cannot find module '../../components/dashboard/snapshot/snapshot-viewer.tsx?fresh=…'`.

- [ ] **Step 3: Create the viewer**

What the viewer does:
- It finds the bookmark among active bookmarks, then archived ones, which it loads when needed, since the Archive page links here.
- Back goes to the previous page in the app, or to the library when the viewer opened in its own tab. React Router numbers history entries in `history.state.idx`.
- The view menu is a radio group. Views without a file are disabled, and the choice is written to `?view=` with `replace`.
- `SnapshotFileView` is keyed by the view, so each view gets its own single retry.

Create `components/dashboard/snapshot/snapshot-viewer.tsx`:

```tsx
import * as React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useSnapshotsEnabled } from "@/hooks/use-snapshots-enabled";
import { useTranslation } from "@/hooks/use-translation";
import {
  hasSnapshot,
  resolveSnapshotView,
  snapshotViewsFor,
  snapshotViewUrl,
  type Snapshot,
  type SnapshotView,
} from "@/lib/snapshots";
import { useAuthStore } from "@/store/auth-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSnapshotsStore } from "@/store/snapshots-store";
import { SnapshotFileView } from "./snapshot-views";

/** The search parameter that keeps the selected view. */
const VIEW_PARAM = "view";

const VIEW_LABELS: Record<SnapshotView, string> = {
  reader: "snapshotViewer_viewReader",
  screenshot: "snapshotViewer_viewScreenshot",
  archive: "snapshotViewer_viewArchive",
  file: "snapshotViewer_viewFile",
};

/** Explanations of failure reason codes; http_error takes the status as $1. */
const REASON_MESSAGES: Record<string, string> = {
  timeout: "snapshotViewer_reasonTimeout",
  blocked: "snapshotViewer_reasonBlocked",
  dns_error: "snapshotViewer_reasonDns",
  connect_error: "snapshotViewer_reasonConnect",
  tls_error: "snapshotViewer_reasonTls",
  http_error: "snapshotViewer_reasonHttp",
  too_large: "snapshotViewer_reasonTooLarge",
  render_error: "snapshotViewer_reasonRender",
  fetch_error: "snapshotViewer_reasonFetch",
  storage_full: "snapshotViewer_storageFullDesc",
};

function formatSnapshotDate(time: number): string {
  return new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** React Router numbers the entries of this tab's history; 0 is the first page the tab showed. */
function hasEarlierPage(): boolean {
  const state: unknown = window.history.state;
  return typeof state === "object" && state !== null && "idx" in state && typeof state.idx === "number" && state.idx > 0;
}

interface SnapshotStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  busy?: boolean;
}

/** A centered message, and an action when there is one, for states without a view. */
function SnapshotState({ title, description, action, busy = false }: SnapshotStateProps) {
  return (
    <div role="status" className="flex size-full flex-col items-center justify-center gap-2 p-6 text-center">
      {busy && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}

/** Work in progress and the last failures of a ready snapshot. */
function ReadyNotices({ snapshot }: { snapshot: Snapshot }) {
  const { t } = useTranslation();
  const notices: string[] = [];
  if (snapshot.pending) {
    notices.push(t("snapshotViewer_updating"));
  }
  if (snapshot.failureReason) {
    const date = formatSnapshotDate(snapshot.capturedAt ?? 0);
    notices.push(t(snapshot.failureReason === "storage_full" ? "snapshotViewer_keptStorageFull" : "snapshotViewer_keptSnapshot", [date]));
  }
  if (snapshot.archivePending) {
    notices.push(t("snapshotViewer_archiveSaving"));
  } else if (snapshot.archiveError) {
    notices.push(t(snapshot.archiveError === "too_large" ? "snapshotViewer_archiveTooLarge" : "snapshotViewer_archiveFailed"));
  }
  if (notices.length === 0) {
    return null;
  }
  return (
    <div role="status" className="space-y-1 border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground md:px-6">
      {notices.map((notice) => <p key={notice}>{notice}</p>)}
    </div>
  );
}

/** The snapshot viewer, `#/snapshot/:bookmarkId`, filling the content area. */
export function SnapshotViewer() {
  const { t } = useTranslation();
  const { bookmarkId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const enabled = useSnapshotsEnabled();
  const serverUrl = useAuthStore((s) => s.serverUrl);
  const snapshot = useSnapshotsStore((s) => s.snapshots.get(bookmarkId));
  const saveSnapshot = useSnapshotsStore((s) => s.saveSnapshot);
  const activeBookmark = useBookmarksStore((s) => s.bookmarks.get(bookmarkId));
  const archivedBookmarks = useBookmarksStore((s) => s.archivedBookmarks);
  const archivedLoaded = useBookmarksStore((s) => s._archivedLoaded);
  const bookmark = React.useMemo(
    () => activeBookmark ?? archivedBookmarks.find((candidate) => candidate.id === bookmarkId),
    [activeBookmark, archivedBookmarks, bookmarkId],
  );

  // Archived bookmarks load lazily, and the Archive page links here.
  React.useEffect(() => {
    if (!activeBookmark && !archivedLoaded) {
      void useBookmarksStore.getState().loadArchivedBookmarks();
    }
  }, [activeBookmark, archivedLoaded]);

  const handleBack = React.useCallback(() => {
    if (hasEarlierPage()) {
      navigate(-1);
      return;
    }
    navigate("/");
  }, [navigate]);

  const handleSave = React.useCallback(() => {
    void saveSnapshot(bookmarkId);
  }, [saveSnapshot, bookmarkId]);

  const handleViewChange = React.useCallback((value: string) => {
    setSearchParams({ [VIEW_PARAM]: value }, { replace: true });
  }, [setSearchParams]);

  const ready = hasSnapshot(snapshot);
  const view = ready ? resolveSnapshotView(snapshot, searchParams.get(VIEW_PARAM)) : null;
  const title = bookmark?.title || snapshot?.title || "";

  let body: React.ReactNode;
  if (!enabled) {
    body = <SnapshotState title={t("snapshotViewer_unavailable")} />;
  } else if (!bookmark) {
    body = archivedLoaded
      ? <SnapshotState title={t("snapshotViewer_bookmarkMissing")} />
      : <SnapshotState title={t("snapshotViewer_loading")} busy />;
  } else if (!snapshot) {
    body = (
      <SnapshotState
        title={t("snapshotViewer_noneTitle")}
        description={t("snapshotViewer_noneDesc")}
        action={<Button type="button" size="sm" onClick={handleSave}>{t("snapshot_save")}</Button>}
      />
    );
  } else if (snapshot.status !== "ready" && snapshot.pending) {
    body = <SnapshotState title={t("snapshotViewer_saving")} busy />;
  } else if (snapshot.status === "unsupported") {
    body = <SnapshotState title={t("snapshotViewer_unsupportedTitle")} description={t("snapshotViewer_unsupportedDesc")} />;
  } else if (snapshot.status === "failed") {
    const reasonKey = REASON_MESSAGES[snapshot.failureReason] ?? "snapshotViewer_reasonOther";
    body = (
      <SnapshotState
        title={t("snapshotViewer_failedTitle")}
        description={snapshot.failureReason === "http_error" ? t(reasonKey, [String(snapshot.failureStatus)]) : t(reasonKey)}
        action={<Button type="button" size="sm" variant="outline" onClick={handleSave}>{t("snapshotViewer_retry")}</Button>}
      />
    );
  } else if (ready && view) {
    body = <SnapshotFileView key={view} snapshot={snapshot} view={view} serverUrl={serverUrl} pageUrl={bookmark.url} />;
  } else {
    body = <SnapshotState title={t("snapshotViewer_fileMissing")} />;
  }

  return (
    <section aria-labelledby="snapshot-viewer-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b bg-background px-4 py-3 md:px-6">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("snapshotViewer_back")} onClick={handleBack}>
          <ArrowLeft className="size-4" />
        </Button>
        {bookmark && <FaviconImage src={bookmark.favicon} alt="" className="size-5 shrink-0" hasDarkIcon={bookmark.hasDarkIcon} />}
        <div className="min-w-0 flex-1">
          <h1 id="snapshot-viewer-title" tabIndex={-1} className="truncate text-base font-semibold">{title}</h1>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
            {bookmark && (
              <a
                href={bookmark.url}
                target="_blank"
                rel="noopener noreferrer"
                title={t("snapshotViewer_openOriginal")}
                className="max-w-full truncate hover:underline"
              >
                {bookmark.url}
              </a>
            )}
            {ready && snapshot.capturedAt !== null && (
              <span>{t("snapshotViewer_capturedAt", [formatSnapshotDate(snapshot.capturedAt)])}</span>
            )}
          </div>
        </div>
        {enabled && ready && view && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" aria-label={t("snapshotViewer_viewMenu", [t(VIEW_LABELS[view])])}>
                {t(VIEW_LABELS[view])}
                <ChevronDown className="size-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={view} onValueChange={handleViewChange}>
                {snapshotViewsFor(snapshot).map((option) => (
                  <DropdownMenuRadioItem key={option} value={option} disabled={snapshotViewUrl(snapshot, option) === ""}>
                    {t(VIEW_LABELS[option])}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>
      {enabled && ready && <ReadyNotices snapshot={snapshot} />}
      <div className="relative min-h-0 flex-1 overflow-hidden">{body}</div>
    </section>
  );
}
```

- [ ] **Step 4: Add the route**

In `entrypoints/newtab/App.tsx`:

Replace:

```tsx
import { TabsRail } from "@/components/dashboard/tabs-rail";
```

with:

```tsx
import { TabsRail } from "@/components/dashboard/tabs-rail";
import { SnapshotViewer } from "@/components/dashboard/snapshot/snapshot-viewer";
```

Replace:

```tsx
                    <Route path="groups/:groupId" element={<GroupDetail />} />
```

with:

```tsx
                    <Route path="groups/:groupId" element={<GroupDetail />} />
                    <Route path="snapshot/:bookmarkId" element={<SnapshotViewer />} />
```

- [ ] **Step 5: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
  "snapshotViewer_imageAlt": {
    "message": "Saved image"
  },
```

with:

```json
  "snapshotViewer_imageAlt": {
    "message": "Saved image"
  },
  "snapshotViewer_back": {
    "message": "Back"
  },
  "snapshotViewer_openOriginal": {
    "message": "Open the original page"
  },
  "snapshotViewer_capturedAt": {
    "message": "Snapshot from $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_viewMenu": {
    "message": "View: $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_viewReader": {
    "message": "Reader"
  },
  "snapshotViewer_viewScreenshot": {
    "message": "Screenshot"
  },
  "snapshotViewer_viewArchive": {
    "message": "Full-page archive"
  },
  "snapshotViewer_viewFile": {
    "message": "File"
  },
  "snapshotViewer_unavailable": {
    "message": "Web snapshots aren't available. Sign in to a server that supports them."
  },
  "snapshotViewer_bookmarkMissing": {
    "message": "This bookmark no longer exists."
  },
  "snapshotViewer_noneTitle": {
    "message": "No snapshot of this page yet"
  },
  "snapshotViewer_noneDesc": {
    "message": "A snapshot keeps a readable copy of the page in case it changes or disappears."
  },
  "snapshotViewer_saving": {
    "message": "Saving a snapshot of this page…"
  },
  "snapshotViewer_updating": {
    "message": "Updating the snapshot…"
  },
  "snapshotViewer_failedTitle": {
    "message": "The snapshot couldn't be saved"
  },
  "snapshotViewer_retry": {
    "message": "Try again"
  },
  "snapshotViewer_unsupportedTitle": {
    "message": "This link can't be saved as a snapshot"
  },
  "snapshotViewer_unsupportedDesc": {
    "message": "It isn't a web page, an image, or a PDF; for example, it's a video, an audio file, or a download."
  },
  "snapshotViewer_storageFullDesc": {
    "message": "Snapshot storage is full. Delete snapshots or upgrade your plan to make room."
  },
  "snapshotViewer_keptSnapshot": {
    "message": "The original page may be gone. Kept the snapshot from $1.",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_keptStorageFull": {
    "message": "Snapshot storage is full, so the snapshot from $1 was kept.",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_archiveSaving": {
    "message": "Saving the full-page archive…"
  },
  "snapshotViewer_archiveFailed": {
    "message": "The full-page archive couldn't be saved."
  },
  "snapshotViewer_archiveTooLarge": {
    "message": "The full-page archive was larger than 20 MB, so it wasn't kept."
  },
  "snapshotViewer_reasonTimeout": {
    "message": "The page took too long to load."
  },
  "snapshotViewer_reasonBlocked": {
    "message": "The page's address is on a private network, which the sync server doesn't visit."
  },
  "snapshotViewer_reasonDns": {
    "message": "The site's domain no longer resolves."
  },
  "snapshotViewer_reasonConnect": {
    "message": "The site didn't accept the connection."
  },
  "snapshotViewer_reasonTls": {
    "message": "The site's security certificate isn't valid."
  },
  "snapshotViewer_reasonHttp": {
    "message": "The page returned HTTP $1.",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_reasonTooLarge": {
    "message": "The page is too large to save."
  },
  "snapshotViewer_reasonRender": {
    "message": "The page couldn't be rendered."
  },
  "snapshotViewer_reasonFetch": {
    "message": "The page couldn't be downloaded."
  },
  "snapshotViewer_reasonOther": {
    "message": "Something went wrong while saving the page."
  },
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
  "snapshotViewer_imageAlt": {
    "message": "保存的图片"
  },
```

with:

```json
  "snapshotViewer_imageAlt": {
    "message": "保存的图片"
  },
  "snapshotViewer_back": {
    "message": "返回"
  },
  "snapshotViewer_openOriginal": {
    "message": "打开原页面"
  },
  "snapshotViewer_capturedAt": {
    "message": "快照时间：$1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_viewMenu": {
    "message": "视图：$1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_viewReader": {
    "message": "阅读版"
  },
  "snapshotViewer_viewScreenshot": {
    "message": "截图"
  },
  "snapshotViewer_viewArchive": {
    "message": "完整存档"
  },
  "snapshotViewer_viewFile": {
    "message": "文件"
  },
  "snapshotViewer_unavailable": {
    "message": "网页快照不可用。请登录支持网页快照的服务器。"
  },
  "snapshotViewer_bookmarkMissing": {
    "message": "此书签已不存在。"
  },
  "snapshotViewer_noneTitle": {
    "message": "此页面还没有快照"
  },
  "snapshotViewer_noneDesc": {
    "message": "快照会保留一份可阅读的页面副本，以防页面变化或消失。"
  },
  "snapshotViewer_saving": {
    "message": "正在保存此页面的快照…"
  },
  "snapshotViewer_updating": {
    "message": "正在更新快照…"
  },
  "snapshotViewer_failedTitle": {
    "message": "快照保存失败"
  },
  "snapshotViewer_retry": {
    "message": "重试"
  },
  "snapshotViewer_unsupportedTitle": {
    "message": "此链接无法保存为快照"
  },
  "snapshotViewer_unsupportedDesc": {
    "message": "它不是网页、图片或 PDF，例如视频、音频文件或下载文件。"
  },
  "snapshotViewer_storageFullDesc": {
    "message": "快照存储空间已满。删除部分快照或升级套餐以腾出空间。"
  },
  "snapshotViewer_keptSnapshot": {
    "message": "原页面可能已失效，已保留 $1 的快照。",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_keptStorageFull": {
    "message": "快照存储空间已满，已保留 $1 的快照。",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_archiveSaving": {
    "message": "正在保存完整存档…"
  },
  "snapshotViewer_archiveFailed": {
    "message": "完整存档保存失败。"
  },
  "snapshotViewer_archiveTooLarge": {
    "message": "完整存档超过 20 MB，未保留。"
  },
  "snapshotViewer_reasonTimeout": {
    "message": "页面加载超时。"
  },
  "snapshotViewer_reasonBlocked": {
    "message": "此页面的地址位于私有网络，同步服务器不会访问。"
  },
  "snapshotViewer_reasonDns": {
    "message": "网站域名已无法解析。"
  },
  "snapshotViewer_reasonConnect": {
    "message": "网站拒绝了连接。"
  },
  "snapshotViewer_reasonTls": {
    "message": "网站的安全证书无效。"
  },
  "snapshotViewer_reasonHttp": {
    "message": "页面返回了 HTTP $1。",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_reasonTooLarge": {
    "message": "页面过大，无法保存。"
  },
  "snapshotViewer_reasonRender": {
    "message": "页面无法渲染。"
  },
  "snapshotViewer_reasonFetch": {
    "message": "页面无法下载。"
  },
  "snapshotViewer_reasonOther": {
    "message": "保存页面时出错。"
  },
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
bun test test/snapshot-viewer.test.tsx test/snapshot-views.test.tsx test/context-menu-save-ack.test.tsx
bun run compile
```

Expected: all pass. No type errors.

- [ ] **Step 7: Commit**

```bash
git add components/dashboard/snapshot/snapshot-viewer.tsx entrypoints/newtab/App.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/snapshot-viewer.test.tsx
git commit -m "feat(snapshots): add the snapshot viewer page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/snapshot/snapshot-viewer.tsx \
  entrypoints/newtab/App.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json \
  test/snapshot-viewer.test.tsx
```

---

### Task 8: Viewer menu

**Files:**
- Create: `components/dashboard/snapshot/snapshot-viewer-menu.tsx`
- Modify: `components/dashboard/snapshot/snapshot-viewer.tsx`, both `messages.json`
- Test: `test/snapshot-viewer-menu.test.tsx` (new)

**Interfaces:**
- Consumes:
  - `saveSnapshot`, `saveArchive`, `deleteSnapshot`, `deleteArchive` (Task 3);
  - `formatSnapshotSize`, `snapshotDownloadUrl`, `snapshotFileUrl`, `hasSnapshot` (Task 1);
  - `openBookmarkDialog`.
- Produces:
  - `SnapshotViewerMenu({ bookmarkId, snapshot, serverUrl })`, mounted at the end of the viewer's header.
  - Message keys: `snapshotViewer_more`, `snapshotViewer_downloadArchive`, `snapshotViewer_deleteArchive`, `snapshotViewer_editBookmark`, `snapshotViewer_deleteSnapshot`, `snapshotViewer_deleteTitle`, `snapshotViewer_deleteDesc`, `snapshotViewer_cancel`, `snapshotViewer_deleteConfirm`.

- [ ] **Step 1: Write the failing test**

Create `test/snapshot-viewer-menu.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { Snapshot } from "@/lib/snapshots";
import { OPEN_BOOKMARK_DIALOG_EVENT, readOpenBookmarkDialogRequest, type OpenBookmarkDialogRequest } from "@/lib/bookmark-dialog-events";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  openDropdown,
  queryByText,
  render,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { makeSnapshot } from "./helpers/snapshot-fixtures";

const replacer = createModuleReplacer();
const saveSnapshot = mock(async (_bookmarkId: string) => {});
const saveArchive = mock(async (_bookmarkId: string) => {});
const deleteSnapshot = mock(async (_bookmarkId: string) => true);
const deleteArchive = mock(async (_bookmarkId: string) => true);
let app: AppModules;
let SnapshotViewerMenu: typeof import("@/components/dashboard/snapshot/snapshot-viewer-menu").SnapshotViewerMenu;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  ({ SnapshotViewerMenu } = await importFresh<typeof import("@/components/dashboard/snapshot/snapshot-viewer-menu")>(
    "components/dashboard/snapshot/snapshot-viewer-menu.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  useSnapshotsStore.getState().reset();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  for (const action of [saveSnapshot, saveArchive, deleteSnapshot, deleteArchive]) {
    action.mockClear();
  }
  useSnapshotsStore.setState({ saveSnapshot, saveArchive, deleteSnapshot, deleteArchive });
});

function showMenu(snapshot: Snapshot | undefined) {
  view = render(app, createElement(SnapshotViewerMenu, { bookmarkId: "b1", snapshot, serverUrl: "https://sync.test" }));
}

async function openMenu() {
  await act(async () => {
    openDropdown(getBySelector('[aria-label="snapshotViewer_more"]'));
  });
}

const items = () => Array.from(document.querySelectorAll('[data-slot="dropdown-menu-item"]')).map((item) => item.textContent?.trim());

describe("viewer menu", () => {
  test("a page snapshot can be updated, archived, edited, and deleted", async () => {
    showMenu(makeSnapshot("b1"));
    await openMenu();
    expect(items()).toEqual(["snapshot_update", "snapshot_saveArchive", "snapshotViewer_editBookmark", "snapshotViewer_deleteSnapshot"]);
    click(getByText("snapshot_update"));
    expect(saveSnapshot).toHaveBeenCalledWith("b1");
    await openMenu();
    click(getByText("snapshot_saveArchive"));
    expect(saveArchive).toHaveBeenCalledWith("b1");
  });

  test("an archive can be updated, downloaded, and deleted", async () => {
    showMenu(makeSnapshot("b1", { archiveUrl: "/snapshot-assets/a?sig=1", archiveStatus: "ready" }));
    await openMenu();
    expect(queryByText("snapshot_updateArchive")).not.toBeNull();
    const download = getByText("snapshotViewer_downloadArchive").closest("a");
    expect(download?.getAttribute("href")).toBe("https://sync.test/snapshot-assets/a?sig=1&download=1");
    click(getByText("snapshotViewer_deleteArchive"));
    expect(deleteArchive).toHaveBeenCalledWith("b1");
  });

  test("a failed snapshot offers to save one and to delete the record", async () => {
    showMenu(makeSnapshot("b1", { status: "failed", kind: "", failureReason: "timeout", readerUrl: "", screenshotUrl: "", coverUrl: "" }));
    await openMenu();
    expect(items()).toEqual(["snapshot_save", "snapshotViewer_editBookmark", "snapshotViewer_deleteSnapshot"]);
  });

  test("Edit bookmark opens the bookmark form", async () => {
    const requests: OpenBookmarkDialogRequest[] = [];
    const handleOpen = (event: Event) => {
      requests.push(readOpenBookmarkDialogRequest(event));
    };
    window.addEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpen);
    try {
      showMenu(makeSnapshot("b1"));
      await openMenu();
      click(getByText("snapshotViewer_editBookmark"));
    } finally {
      window.removeEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpen);
    }
    expect(requests).toEqual([{ bookmarkId: "b1" }]);
  });

  test("deleting the snapshot asks first and says how much space it frees", async () => {
    showMenu(makeSnapshot("b1", { size: 300 * 1024 }));
    await openMenu();
    click(getByText("snapshotViewer_deleteSnapshot"));
    await wait(0);
    expect(document.body.textContent).toContain("snapshotViewer_deleteDesc[300 KB]");
    expect(deleteSnapshot).not.toHaveBeenCalled();
    await act(async () => {
      getByText("snapshotViewer_deleteConfirm").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(deleteSnapshot).toHaveBeenCalledWith("b1");
    await wait(0);
    expect(queryByText("snapshotViewer_deleteTitle")).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
bun test test/snapshot-viewer-menu.test.tsx
```

Expected: the file fails to load with `Cannot find module '../../components/dashboard/snapshot/snapshot-viewer-menu.tsx?fresh=…'`.

- [ ] **Step 3: Create the menu**

Notes:
- "Download" is a link to the archive's URL with `download=1`, which the server answers as an attachment.
- Deleting the snapshot asks first and shows the space it frees. Deleting only the archive does not ask (Note 13).
- The dialog opens from the item's `onSelect`, as `tags-section.tsx` already does.

Create `components/dashboard/snapshot/snapshot-viewer-menu.tsx`:

```tsx
import * as React from "react";
import { Download, FileArchive, MoreHorizontal, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/hooks/use-translation";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { formatSnapshotSize, hasSnapshot, snapshotDownloadUrl, snapshotFileUrl, type Snapshot } from "@/lib/snapshots";
import { useSnapshotsStore } from "@/store/snapshots-store";

interface SnapshotViewerMenuProps {
  bookmarkId: string;
  snapshot: Snapshot | undefined;
  serverUrl: string;
}

/** The viewer's ⋯ menu: update the snapshot, manage the full-page archive, edit the bookmark, or delete the snapshot. */
export function SnapshotViewerMenu({ bookmarkId, snapshot, serverUrl }: SnapshotViewerMenuProps) {
  const { t } = useTranslation();
  const saveSnapshot = useSnapshotsStore((s) => s.saveSnapshot);
  const saveArchive = useSnapshotsStore((s) => s.saveArchive);
  const deleteSnapshot = useSnapshotsStore((s) => s.deleteSnapshot);
  const deleteArchive = useSnapshotsStore((s) => s.deleteArchive);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const ready = hasSnapshot(snapshot);
  const archiveUrl = ready ? snapshotFileUrl(serverUrl, snapshot.archiveUrl) : "";

  const handleConfirmDelete = async () => {
    setDeleting(true);
    const deleted = await deleteSnapshot(bookmarkId);
    setDeleting(false);
    if (deleted) {
      setConfirmOpen(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("snapshotViewer_more")}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => void saveSnapshot(bookmarkId)}>
            <RefreshCw className="size-4" />
            {t(ready ? "snapshot_update" : "snapshot_save")}
          </DropdownMenuItem>
          {ready && snapshot.kind === "page" && (
            <DropdownMenuItem onSelect={() => void saveArchive(bookmarkId)}>
              <FileArchive className="size-4" />
              {t(archiveUrl ? "snapshot_updateArchive" : "snapshot_saveArchive")}
            </DropdownMenuItem>
          )}
          {archiveUrl && (
            <DropdownMenuItem asChild>
              <a href={snapshotDownloadUrl(archiveUrl)} target="_blank" rel="noopener noreferrer">
                <Download className="size-4" />
                {t("snapshotViewer_downloadArchive")}
              </a>
            </DropdownMenuItem>
          )}
          {archiveUrl && (
            <DropdownMenuItem onSelect={() => void deleteArchive(bookmarkId)}>
              <Trash2 className="size-4" />
              {t("snapshotViewer_deleteArchive")}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => openBookmarkDialog({ bookmarkId })}>
            <Pencil className="size-4" />
            {t("snapshotViewer_editBookmark")}
          </DropdownMenuItem>
          {snapshot && (
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirmOpen(true)}>
              <Trash2 className="size-4" />
              {t("snapshotViewer_deleteSnapshot")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("snapshotViewer_deleteTitle")}</DialogTitle>
            <DialogDescription>{t("snapshotViewer_deleteDesc", [formatSnapshotSize(snapshot?.size ?? 0)])}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={deleting} onClick={() => setConfirmOpen(false)}>
              {t("snapshotViewer_cancel")}
            </Button>
            <Button type="button" variant="destructive" disabled={deleting} onClick={() => void handleConfirmDelete()}>
              {t("snapshotViewer_deleteConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
```

- [ ] **Step 4: Mount it in the viewer**

In `components/dashboard/snapshot/snapshot-viewer.tsx`:

Replace:

```tsx
import { SnapshotFileView } from "./snapshot-views";
```

with:

```tsx
import { SnapshotFileView } from "./snapshot-views";
import { SnapshotViewerMenu } from "./snapshot-viewer-menu";
```

Replace:

```tsx
          </DropdownMenu>
        )}
      </header>
```

with:

```tsx
          </DropdownMenu>
        )}
        {enabled && bookmark && <SnapshotViewerMenu bookmarkId={bookmarkId} snapshot={snapshot} serverUrl={serverUrl} />}
      </header>
```

- [ ] **Step 5: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
  "snapshotViewer_reasonOther": {
    "message": "Something went wrong while saving the page."
  },
```

with:

```json
  "snapshotViewer_reasonOther": {
    "message": "Something went wrong while saving the page."
  },
  "snapshotViewer_more": {
    "message": "Snapshot actions"
  },
  "snapshotViewer_downloadArchive": {
    "message": "Download full-page archive"
  },
  "snapshotViewer_deleteArchive": {
    "message": "Delete full-page archive"
  },
  "snapshotViewer_editBookmark": {
    "message": "Edit bookmark"
  },
  "snapshotViewer_deleteSnapshot": {
    "message": "Delete snapshot"
  },
  "snapshotViewer_deleteTitle": {
    "message": "Delete this snapshot?"
  },
  "snapshotViewer_deleteDesc": {
    "message": "The reader version, the screenshot, and any full-page archive are deleted. This frees $1.",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_cancel": {
    "message": "Cancel"
  },
  "snapshotViewer_deleteConfirm": {
    "message": "Delete"
  },
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
  "snapshotViewer_reasonOther": {
    "message": "保存页面时出错。"
  },
```

with:

```json
  "snapshotViewer_reasonOther": {
    "message": "保存页面时出错。"
  },
  "snapshotViewer_more": {
    "message": "快照操作"
  },
  "snapshotViewer_downloadArchive": {
    "message": "下载完整存档"
  },
  "snapshotViewer_deleteArchive": {
    "message": "删除完整存档"
  },
  "snapshotViewer_editBookmark": {
    "message": "编辑书签"
  },
  "snapshotViewer_deleteSnapshot": {
    "message": "删除快照"
  },
  "snapshotViewer_deleteTitle": {
    "message": "删除此快照？"
  },
  "snapshotViewer_deleteDesc": {
    "message": "阅读版、截图和完整存档都会被删除，可释放 $1。",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotViewer_cancel": {
    "message": "取消"
  },
  "snapshotViewer_deleteConfirm": {
    "message": "删除"
  },
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
bun test test/snapshot-viewer-menu.test.tsx test/snapshot-viewer.test.tsx
bun run compile
```

Expected: all pass. No type errors.

- [ ] **Step 7: Commit**

```bash
git add components/dashboard/snapshot/snapshot-viewer-menu.tsx components/dashboard/snapshot/snapshot-viewer.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/snapshot-viewer-menu.test.tsx
git commit -m "feat(snapshots): add the snapshot viewer's menu

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/snapshot/snapshot-viewer-menu.tsx \
  components/dashboard/snapshot/snapshot-viewer.tsx public/_locales/en/messages.json \
  public/_locales/zh_CN/messages.json test/snapshot-viewer-menu.test.tsx
```

---

### Task 9: Settings section

**Files:**
- Create: `components/dashboard/snapshot/snapshot-settings.tsx`
- Modify: `components/dashboard/settings-dialog.tsx`, both `messages.json`
- Test: `test/snapshot-settings.test.tsx` (new)

**Interfaces:**
- Consumes:
  - `readAuto`, `writeAuto`, `showNotice` (Task 3), `useSnapshotsEnabled` (Task 4);
  - `formatSnapshotSize`, `snapshotProgress` (Task 1);
  - `usePlanStore` `limits.max_snapshot_storage_mb` and `snapshotStorageBytes` (Tasks 1 and 3).
- Produces:
  - `SnapshotSettings`, rendered in Settings → General.
  - Message keys: `snapshotSettings_title`, `snapshotSettings_signIn`, `snapshotSettings_auto`, `snapshotSettings_autoDesc`, `snapshotSettings_storage`, `snapshotSettings_used`, `snapshotSettings_usedUnlimited`, `snapshotSettings_notIncluded`, `snapshotSettings_progress`.

- [ ] **Step 1: Write the failing test**

The plan store's `fetchedAt` is set to now, so the section's `ensureFresh()` sends nothing.

Create `test/snapshot-settings.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { PlanLimits } from "@/lib/api";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { makeSnapshot, snapshotMap } from "./helpers/snapshot-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let autoAnswer: boolean | null = true;
let writeAnswer = true;
const readAuto = mock(async () => autoAnswer);
const writeAuto = mock(async (_auto: boolean) => writeAnswer);
const showNotice = mock((_notice: { messageKey: string; tone: "success" | "error" }) => {});
let app: AppModules;
let SnapshotSettings: typeof import("@/components/dashboard/snapshot/snapshot-settings").SnapshotSettings;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;
let view: RenderResult | null = null;

const limits = (storageMb: number): PlanLimits => ({
  max_workspaces: 1,
  max_bookmarks: 100,
  max_collections: 10,
  max_tags: 10,
  max_saved_groups: 5,
  trash_grace_days: 30,
  max_snapshot_storage_mb: storageMb,
});

beforeAll(async () => {
  setupDom();
  const storageArea = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  Reflect.set(globalThis, "chrome", { storage: { local: storageArea, session: storageArea }, runtime: { sendMessage: async () => {} } });
  app = await installAppModules(replacer);
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ useAuthStore } = await import("@/store/auth-store"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  ({ usePlanStore } = await import("@/store/plan-store"));
  ({ SnapshotSettings } = await importFresh<typeof import("@/components/dashboard/snapshot/snapshot-settings")>(
    "components/dashboard/snapshot/snapshot-settings.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  useSnapshotsStore.getState().reset();
  usePlanStore.getState().clear();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  autoAnswer = true;
  writeAnswer = true;
  for (const action of [readAuto, writeAuto, showNotice]) {
    action.mockClear();
  }
  const bookmarks = [makeBookmark("saved", { collectionId: "reading" }), makeBookmark("waiting", { collectionId: "reading" })];
  app.useWorkspaceStore.setState({ workspaces: [makeWorkspace("home")], collections: [makeCollection("reading", "home")] });
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks) });
  useAuthStore.setState({
    serverUrl: "https://sync.test",
    accessToken: "token",
    refreshToken: "refresh",
    user: { id: "u", name: "U", email: "u@example.com", is_verified: true, created_at: 1, updated_at: 1 },
  });
  useSnapshotsStore.setState({ supported: true, snapshots: snapshotMap([makeSnapshot("saved")]), readAuto, writeAuto, showNotice });
  usePlanStore.setState({ limits: limits(1), snapshotStorageBytes: 512 * 1024, fetchedAt: Date.now() });
});

async function showSettings() {
  view = render(app, createElement(SnapshotSettings));
  await wait(0);
}

describe("web snapshots settings", () => {
  test("guests read that snapshots need an account", async () => {
    useAuthStore.setState({ accessToken: null, refreshToken: null, user: null });
    await showSettings();
    expect(view?.container.textContent).toContain("snapshotSettings_signIn");
    expect(view?.container.querySelector('[role="switch"]')).toBeNull();
  });

  test("is hidden on servers without snapshots", async () => {
    useSnapshotsStore.setState({ supported: false });
    await showSettings();
    expect(view?.container.textContent).toBe("");
  });

  test("the switch shows and changes the automatic setting", async () => {
    await showSettings();
    const toggle = getBySelector('[role="switch"]');
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      toggle.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(writeAuto).toHaveBeenCalledWith(false);
    expect(getBySelector('[role="switch"]').getAttribute("aria-checked")).toBe("false");
  });

  test("a change the server refuses switches back and says so", async () => {
    writeAnswer = false;
    await showSettings();
    await act(async () => {
      getBySelector('[role="switch"]').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(getBySelector('[role="switch"]').getAttribute("aria-checked")).toBe("true");
    expect(showNotice).toHaveBeenCalledWith({ messageKey: "snapshot_failed", tone: "error" });
  });

  test("storage shows the usage against the plan's limit", async () => {
    await showSettings();
    const bar = getBySelector('[role="progressbar"]');
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(view?.container.textContent).toContain("snapshotSettings_used[512 KB,1 MB]");
    view?.unmount();

    usePlanStore.setState({ limits: limits(0) });
    await showSettings();
    expect(view?.container.textContent).toContain("snapshotSettings_notIncluded");
    expect(view?.container.querySelector('[role="progressbar"]')).toBeNull();
    view?.unmount();

    usePlanStore.setState({ limits: limits(-1) });
    await showSettings();
    expect(view?.container.textContent).toContain("snapshotSettings_usedUnlimited[512 KB]");
  });

  test("progress counts the bookmarks with a ready snapshot", async () => {
    await showSettings();
    expect(view?.container.textContent).toContain("snapshotSettings_progress[1,2]");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
bun test test/snapshot-settings.test.tsx
```

Expected: the file fails to load with `Cannot find module '../../components/dashboard/snapshot/snapshot-settings.tsx?fresh=…'`.

- [ ] **Step 3: Create the section**

How the section behaves:
- Guests see one line saying snapshots need an account.
- On servers without snapshots, the section is hidden.
- The switch reads the setting from the server and stays disabled until it answers. A change the server refuses switches back and shows a notice.
- The storage bar is a `progressbar` with its text as `aria-valuetext`.

Create `components/dashboard/snapshot/snapshot-settings.tsx`:

```tsx
import * as React from "react";
import { Switch } from "@/components/ui/switch";
import { useSnapshotsEnabled } from "@/hooks/use-snapshots-enabled";
import { useTranslation } from "@/hooks/use-translation";
import { formatSnapshotSize, snapshotProgress } from "@/lib/snapshots";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { usePlanStore } from "@/store/plan-store";
import { useSnapshotsStore } from "@/store/snapshots-store";
import { useWorkspaceStore } from "@/store/workspace-store";

const BYTES_PER_MB = 1024 * 1024;

interface StorageUsageProps {
  /** The plan's limit in MiB; undefined until a plan with snapshots is known. */
  limitMb: number | undefined;
  usedBytes: number;
}

function StorageUsage({ limitMb, usedBytes }: StorageUsageProps) {
  const { t } = useTranslation();
  if (limitMb === 0) {
    return <p className="text-xs text-muted-foreground">{t("snapshotSettings_notIncluded")}</p>;
  }
  const used = formatSnapshotSize(usedBytes);
  if (limitMb === undefined || limitMb < 0) {
    return <p className="text-xs text-muted-foreground">{t("snapshotSettings_usedUnlimited", [used])}</p>;
  }
  const limitBytes = limitMb * BYTES_PER_MB;
  const percent = Math.min(100, Math.round((usedBytes / limitBytes) * 100));
  const label = t("snapshotSettings_used", [used, formatSnapshotSize(limitBytes)]);
  let barColor = "bg-emerald-500 dark:bg-emerald-600";
  if (percent >= 90) {
    barColor = "bg-rose-500 dark:bg-rose-600";
  } else if (percent >= 70) {
    barColor = "bg-amber-500 dark:bg-amber-600";
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{t("snapshotSettings_storage")}</span>
        <span className="font-medium">{label}</span>
      </div>
      <div
        role="progressbar"
        aria-label={t("snapshotSettings_storage")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={label}
        className="h-2 w-full overflow-hidden rounded-full bg-muted/60"
      >
        <div className={cn("h-full rounded-full transition-all", barColor)} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function SnapshotSettingsPanel() {
  const { t } = useTranslation();
  const readAuto = useSnapshotsStore((s) => s.readAuto);
  const writeAuto = useSnapshotsStore((s) => s.writeAuto);
  const showNotice = useSnapshotsStore((s) => s.showNotice);
  const snapshots = useSnapshotsStore((s) => s.snapshots);
  const limitMb = usePlanStore((s) => s.limits?.max_snapshot_storage_mb);
  const usedBytes = usePlanStore((s) => s.snapshotStorageBytes);
  const bookmarks = useBookmarksStore((s) => s.bookmarks);
  const collections = useWorkspaceStore((s) => s.collections);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const [auto, setAuto] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    let current = true;
    void readAuto().then((value) => {
      if (current) {
        setAuto(value);
      }
    });
    usePlanStore.getState().ensureFresh();
    return () => {
      current = false;
    };
  }, [readAuto]);

  const progress = React.useMemo(
    () => snapshotProgress(bookmarks.values(), collections, workspaces, snapshots),
    [bookmarks, collections, workspaces, snapshots],
  );

  const handleAutoChange = async (checked: boolean) => {
    setAuto(checked);
    if (!(await writeAuto(checked))) {
      setAuto(!checked);
      showNotice({ messageKey: "snapshot_failed", tone: "error" });
    }
  };

  return (
    <section aria-labelledby="snapshot-settings-title" className="space-y-3 rounded-lg border bg-card/20 p-3 shadow-sm">
      <h3 id="snapshot-settings-title" className="text-sm font-semibold">{t("snapshotSettings_title")}</h3>
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-sm">{t("snapshotSettings_auto")}</p>
          <p className="text-xs text-muted-foreground">{t("snapshotSettings_autoDesc")}</p>
        </div>
        <Switch
          checked={auto === true}
          disabled={auto === null}
          onCheckedChange={(checked) => void handleAutoChange(checked)}
          aria-label={t("snapshotSettings_auto")}
        />
      </div>
      <StorageUsage limitMb={limitMb} usedBytes={usedBytes ?? 0} />
      <p className="text-xs text-muted-foreground">
        {t("snapshotSettings_progress", [String(progress.saved), String(progress.total)])}
      </p>
    </section>
  );
}

/** Settings → General → Web snapshots. Guests read that snapshots need an account; servers without snapshots show nothing. */
export function SnapshotSettings() {
  const { t } = useTranslation();
  const signedOut = useAuthStore((s) => !s.accessToken && !s.refreshToken);
  const enabled = useSnapshotsEnabled();
  if (signedOut) {
    return (
      <section className="space-y-0.5 rounded-lg border bg-card/20 p-3 shadow-sm">
        <h3 className="text-sm font-semibold">{t("snapshotSettings_title")}</h3>
        <p className="text-xs text-muted-foreground">{t("snapshotSettings_signIn")}</p>
      </section>
    );
  }
  if (!enabled) {
    return null;
  }
  return <SnapshotSettingsPanel />;
}
```

- [ ] **Step 4: Render it in Settings → General**

In `components/dashboard/settings-dialog.tsx`:

Replace:

```tsx
import { usePreferenceSyncConsent } from "@/hooks/use-preference-sync-consent";
```

with:

```tsx
import { usePreferenceSyncConsent } from "@/hooks/use-preference-sync-consent";
import { SnapshotSettings } from "@/components/dashboard/snapshot/snapshot-settings";
```

Replace:

```tsx
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold">{t("settings_generalImportTitle")}</h3>
```

with:

```tsx
              <SnapshotSettings />

              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold">{t("settings_generalImportTitle")}</h3>
```

- [ ] **Step 5: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
  "settings_generalPreferenceSyncDesc": {
    "message": "Firefox asks first, then TabSlate sends your bookmark view and sort order to your sync server."
  },
```

with:

```json
  "settings_generalPreferenceSyncDesc": {
    "message": "Firefox asks first, then TabSlate sends your bookmark view and sort order to your sync server."
  },
  "snapshotSettings_title": {
    "message": "Web snapshots"
  },
  "snapshotSettings_signIn": {
    "message": "Sign in to keep readable copies of the pages you bookmark."
  },
  "snapshotSettings_auto": {
    "message": "Save snapshots automatically"
  },
  "snapshotSettings_autoDesc": {
    "message": "Saves new bookmarks, and gradually the ones you already have. Your sync server visits each page from its own address."
  },
  "snapshotSettings_storage": {
    "message": "Snapshot storage"
  },
  "snapshotSettings_used": {
    "message": "$1 of $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "snapshotSettings_usedUnlimited": {
    "message": "$1 used",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotSettings_notIncluded": {
    "message": "Your plan doesn't include web snapshots. Upgrade your plan to save them."
  },
  "snapshotSettings_progress": {
    "message": "Snapshots: $1 of $2 bookmarks",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
  "settings_generalPreferenceSyncDesc": {
    "message": "开启时 Firefox 会先征得你的同意，之后书签视图和排序方式会同步到你的服务器。"
  },
```

with:

```json
  "settings_generalPreferenceSyncDesc": {
    "message": "开启时 Firefox 会先征得你的同意，之后书签视图和排序方式会同步到你的服务器。"
  },
  "snapshotSettings_title": {
    "message": "网页快照"
  },
  "snapshotSettings_signIn": {
    "message": "登录后即可为收藏的页面保存可阅读的副本。"
  },
  "snapshotSettings_auto": {
    "message": "自动保存快照"
  },
  "snapshotSettings_autoDesc": {
    "message": "为新书签保存快照，并逐步补全已有书签。同步服务器会从自己的地址访问这些页面。"
  },
  "snapshotSettings_storage": {
    "message": "快照存储"
  },
  "snapshotSettings_used": {
    "message": "已用 $1，共 $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "snapshotSettings_usedUnlimited": {
    "message": "已用 $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotSettings_notIncluded": {
    "message": "当前套餐不包含网页快照，升级套餐后即可保存。"
  },
  "snapshotSettings_progress": {
    "message": "快照：$1 / $2 个书签",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
bun test test/snapshot-settings.test.tsx test/preference-sync-consent.test.tsx
bun run compile
```

Expected: all pass. No type errors.

- [ ] **Step 7: Commit**

```bash
git add components/dashboard/snapshot/snapshot-settings.tsx components/dashboard/settings-dialog.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/snapshot-settings.test.tsx
git commit -m "feat(snapshots): add the web snapshots settings section

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/snapshot/snapshot-settings.tsx \
  components/dashboard/settings-dialog.tsx public/_locales/en/messages.json \
  public/_locales/zh_CN/messages.json test/snapshot-settings.test.tsx
```

---

### Task 10: Snippets in search results

**Files:**
- Modify: `components/dashboard/search-box.tsx`, `components/search/search-overlay.tsx`
- Test: `test/search-box-navigation.test.tsx`, `test/search-overlay-snippets.test.tsx` (new)

**Interfaces:**
- Consumes: `SearchBookmark.snippet` (Task 1), `openSnapshotViewer` (Task 1).
- Produces: the new tab's `SearchBox` shows the snippet and opens the snapshot viewer for results that matched only in snapshot text. The search overlay shows the snippet and keeps opening the page.

- [ ] **Step 1: Write the failing tests**

Append to the end of `test/search-box-navigation.test.tsx`:

```tsx
test("a result that matched only in snapshot text shows its snippet and opens the snapshot", async () => {
  hits = [{ ...bookmark("saved", "c"), snippet: "…words around the match in the saved page…" }];
  const page = render(app, createElement(SearchBox));
  try {
    const input = page.container.querySelector<HTMLInputElement>("input");
    if (!input) { throw new Error("search missing"); }
    typeInto(input, "Match");
    await wait(350);
    expect(document.body.textContent).toContain("…words around the match in the saved page…");
    const result = Array.from(document.body.querySelectorAll("button")).find(button => button.textContent?.includes("Match saved"));
    if (!result) { throw new Error("bookmark missing"); }
    click(result);
    expect(window.location.hash).toBe("#/snapshot/saved");
  } finally { page.unmount(); }
});
```

The overlay talks to the background with messages, so the test answers `SEARCH_BOOKMARKS` and records the rest.

Create `test/search-overlay-snippets.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createElement } from "react";
import type { SearchBookmark } from "@/lib/api";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, installAppModules, render, setupDom, teardownDom, typeInto, wait, type AppModules } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const sent: Array<{ type: string; url?: string }> = [];
const hits: SearchBookmark[] = [{
  id: "saved",
  title: "Saved page",
  url: "https://example.com/saved",
  description: "",
  collectionId: "c",
  isArchived: false,
  snippet: "…words in the saved page…",
}];
let app: AppModules;
let SearchOverlay: typeof import("@/components/search/search-overlay").SearchOverlay;

beforeAll(async () => {
  setupDom();
  Reflect.set(globalThis, "chrome", {
    runtime: {
      sendMessage: (message: { type: string; url?: string }, respond?: (response: unknown) => void) => {
        sent.push(message);
        if (message.type === "GET_OPEN_TABS") {
          respond?.([]);
        }
        if (message.type === "SEARCH_BOOKMARKS") {
          respond?.({ ok: true, bookmarks: hits });
        }
      },
    },
  });
  app = await installAppModules(replacer);
  ({ SearchOverlay } = await importFresh<typeof import("@/components/search/search-overlay")>("components/search/search-overlay.tsx"));
});

afterAll(async () => {
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

test("the overlay shows a snapshot match's snippet and still opens the page", async () => {
  const page = render(app, createElement(SearchOverlay, { onClose: () => {}, session: "s" }));
  try {
    const input = page.container.querySelector<HTMLInputElement>("input");
    if (!input) { throw new Error("search missing"); }
    typeInto(input, "words");
    await wait(350);
    expect(page.container.textContent).toContain("…words in the saved page…");
    const result = Array.from(page.container.querySelectorAll("button")).find(button => button.textContent?.includes("Saved page"));
    if (!result) { throw new Error("bookmark missing"); }
    click(result);
    expect(sent).toContainEqual({ type: "OPEN_TAB", session: "s", url: "https://example.com/saved" });
  } finally { page.unmount(); }
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test test/search-box-navigation.test.tsx test/search-overlay-snippets.test.tsx
```

Expected: both new tests fail at `toContain`, because neither list shows snippets yet. The existing search box tests still pass.

- [ ] **Step 3: Show snippets in the new tab's search**

In `components/dashboard/search-box.tsx`:

Replace:

```tsx
import { runWebSearch } from "@/lib/browser/search";
```

with:

```tsx
import { runWebSearch } from "@/lib/browser/search";
import { openSnapshotViewer } from "@/lib/snapshots";
```

Replace:

```tsx
      const url = bookmarkResults[index - filteredTabs.length].url;
      const existingTab = openTabs.find(t => t.url === url);
      if (existingTab) {
        chrome.tabs.update(existingTab.id, { active: true });
        chrome.windows.update(existingTab.windowId, { focused: true });
      } else {
        window.location.href = url;
      }
```

with:

```tsx
      const result = bookmarkResults[index - filteredTabs.length];
      const existingTab = openTabs.find(t => t.url === result.url);
      if (result.snippet) {
        // The match is only in the snapshot text, which the snapshot viewer shows.
        openSnapshotViewer(result.id);
      } else if (existingTab) {
        chrome.tabs.update(existingTab.id, { active: true });
        chrome.windows.update(existingTab.windowId, { focused: true });
      } else {
        window.location.href = result.url;
      }
```

Replace:

```tsx
                          <div className={cn("text-muted-foreground/60 truncate mt-0.5", isLg ? "text-xs" : "text-[10px]")}>{bm.url}</div>
```

with:

```tsx
                          {bm.snippet && (
                            <div className={cn("mt-0.5 line-clamp-2 text-muted-foreground", isLg ? "text-xs" : "text-[10px]")}>{bm.snippet}</div>
                          )}
                          <div className={cn("text-muted-foreground/60 truncate mt-0.5", isLg ? "text-xs" : "text-[10px]")}>{bm.url}</div>
```

- [ ] **Step 4: Show snippets in the search overlay**

The overlay runs in an iframe on web pages, so it keeps opening the page itself (section 7). In `components/search/search-overlay.tsx`:

Replace:

```tsx
                          <div className="text-xs text-muted-foreground truncate">{bm.url}</div>
```

with:

```tsx
                          {bm.snippet && <div className="text-xs text-muted-foreground line-clamp-2">{bm.snippet}</div>}
                          <div className="text-xs text-muted-foreground truncate">{bm.url}</div>
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
bun test test/search-box-navigation.test.tsx test/search-overlay-snippets.test.tsx test/search-overlay-page.test.js
bun run compile
```

Expected: all pass. No type errors.

- [ ] **Step 6: Commit**

```bash
git add components/dashboard/search-box.tsx components/search/search-overlay.tsx \
  test/search-box-navigation.test.tsx test/search-overlay-snippets.test.tsx
git commit -m "feat(snapshots): show snapshot snippets in search results

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/search-box.tsx \
  components/search/search-overlay.tsx test/search-box-navigation.test.tsx test/search-overlay-snippets.test.tsx
```

---

### Task 11: Documentation and full verification

**Files:**
- Modify: `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:** none.

- [ ] **Step 1: Update CLAUDE.md**

In `CLAUDE.md`:

Replace:

```markdown
- **QuotaAlert** (`components/ui/quota-alert.tsx`) — 配额上限通知，fixed 定位，订阅 `usePlanStore.quotaAlert`，3 秒自动消失；已挂载于 `App.tsx` 根部，无需在各调用方处理
```

with:

```markdown
- **QuotaAlert** (`components/ui/quota-alert.tsx`) — 配额上限通知，fixed 定位，订阅 `usePlanStore.quotaAlert`，3 秒自动消失；已挂载于 `App.tsx` 根部，无需在各调用方处理；`resource: "snapshot_storage"` 时显示快照存储已满，套餐上限为 0 时显示套餐不含网页快照
- **SnapshotBadges / SnapshotMenuItems** (`components/dashboard/snapshot/`) — 卡片的快照图标（ready 快照显示相机；可能失效显示警告，有快照时可点击；均打开查看器，Cmd/Ctrl+点击在新标签页打开）与书签菜单的快照项（查看快照、保存或更新快照、保存或更新完整存档；Archive 页传 `viewOnly`，只有“查看快照”）；`useSnapshotsEnabled()` 为 false 时都不渲染
- **SnapshotNotice** (`components/dashboard/snapshot/snapshot-notice.tsx`) — 快照操作结果的浮动通知，订阅 `useSnapshotsStore.notice`，3 秒消失；已挂载于 `App.tsx`，与 `QuotaAlert` 并列
```

Replace:

```markdown
#### IndexedDB — `tabslate-db` v3（`lib/idb.ts`）
```

with:

```markdown
#### IndexedDB — `tabslate-db` v4（`lib/idb.ts`）
```

Replace:

```markdown
v3 迁移（`oldVersion < 3`）：为 `groups` 添加 `workspaceId` 索引，供 workspace aggregate 发现（`lib/workspace-aggregate.ts`）按工作区批量定位 saved group。
```

with:

```markdown
v3 迁移（`oldVersion < 3`）：为 `groups` 添加 `workspaceId` 索引，供 workspace aggregate 发现（`lib/workspace-aggregate.ts`）按工作区批量定位 saved group。

v4 迁移（`oldVersion < 4`）：新增 `bookmark-snapshots` 与 `pending-snapshot-uploads` 两个 store（keyPath 均为 `bookmarkId`），见注意事项「网页快照」。
```

Replace:

```markdown
| `tab-group-titles` | `groupId` | — | Chrome tab group 完整标题（compact 模式下 Chrome 侧只存首字母）；keyed by ephemeral Chrome group ID，重启后由 `loadTabs` 通过两层恢复逻辑重新关联 |
```

with:

```markdown
| `tab-group-titles` | `groupId` | — | Chrome tab group 完整标题（compact 模式下 Chrome 侧只存首字母）；keyed by ephemeral Chrome group ID，重启后由 `loadTabs` 通过两层恢复逻辑重新关联 |
| `bookmark-snapshots` | `bookmarkId` | — | 网页快照行（`Snapshot`，只读，由 pull 合并，从不推送）；文件 URL 相对服务器地址 |
| `pending-snapshot-uploads` | `bookmarkId` | — | 浏览器抓取结果，等待书签到达服务器后上传（C2-5 使用） |
```

Replace:

```markdown
`guest-workspace-orphan-recovery-v1`（legacy guest 孤儿聚合恢复标记）；
```

with:

```markdown
`guest-workspace-orphan-recovery-v1`（legacy guest 孤儿聚合恢复标记）、`snapshots-supported`（服务端是否支持网页快照，随 pull 更新）；
```

Replace:

```markdown
- **定位书签与深链**：`revealBookmark(id)`（`lib/reveal-bookmark.ts`）切到书签所在工作区与集合、清空标签/筛选/搜索并高亮；新标签页支持 `#/?highlight=<id>`（`useHighlightDeepLink`），处理后移除参数（空值也会消耗）。
```

with:

```markdown
- **定位书签与深链**：`revealBookmark(id)`（`lib/reveal-bookmark.ts`）切到书签所在工作区与集合、清空标签/筛选/搜索并高亮；新标签页支持 `#/?highlight=<id>`（`useHighlightDeepLink`），处理后移除参数（空值也会消耗）。
- **网页快照**（`lib/snapshots.ts`、`store/snapshots-store.ts`、`components/dashboard/snapshot/`）：
    - **数据**：快照由服务端抓取。pull 的 `entities.snapshots` 由 `orchestrateWorkspacePull` 的 `mergeSnapshots` 步骤（书签之后、写 `localSeq` 之前）合并：`deleted` 行与永久删除书签（`is_trashed === 2` 或 `deleted_at`）的行被删除，full pull 整体替换。`capabilities.snapshots` 存入 `supported` 与 kv `snapshots-supported`。
    - **入口**：只有 `useSnapshotsEnabled()`（`supported` 且用户已验证）为 true 时才显示快照入口；Firefox 未获账户数据同意时 `App.tsx` 把 `supported` 置为 false，因为快照文件从同步服务器加载。snapshots store 只在 newtab 使用，popup 与 background 不导入。
    - **操作**：store 的 `request`（每次最多 100 个书签）/ `saveSnapshot` / `saveArchive` / `deleteSnapshot` / `deleteArchive` / `readAuto` / `writeAuto` 带当前凭据调用服务端，401 时刷新一次 token。`403 quota_exceeded` 显示 `QuotaAlert`（`showSnapshotQuotaAlert`），其余结果写入 `notice`；成功后 `refresh()` 触发一次 pull。
    - **查看器**：`#/snapshot/:bookmarkId`（`SnapshotViewer`），`?view=` 记住视图。阅读版经 `buildReaderDocument` 放进 `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc>`（无脚本、无 `allow-same-origin`）；完整存档用 `<iframe sandbox="">`，PDF 用普通 iframe，截图与图片用 `<img>`。显示前先请求文件，404 时 pull 一次并用新 URL 重试一次。
    - **可能失效与搜索**：`isPossiblyBroken` 只认 `dns_error`、`connect_error` 与 HTTP 404/410，书签库筛选 `"possibly-broken"` 由 `BookmarksContent` 传入 ID 集合。`GET /search` 结果带 `snippet` 时，`SearchBox` 显示片段并打开查看器，搜索浮层显示片段但仍打开原页面。
```

Replace:

```markdown
大卡片从书签站点（或其图片服务器）加载封面，同属 `browsingActivity`；
```

with:

```markdown
大卡片从书签站点（或其图片服务器）加载封面，同属 `browsingActivity`；网页快照的请求与文件只往返于用户自己的同步服务器，属于已声明的账户数据，未获同意时快照入口全部隐藏，声明的类别不变；
```

- [ ] **Step 2: Update ARCHITECTURE.md**

In `ARCHITECTURE.md`:

Replace:

```markdown
│       ├── bulk-actions/       # 批量操作栏（移动、标签、收藏、归档、删除、打开、复制）与提示
```

with:

```markdown
│       ├── bulk-actions/       # 批量操作栏（移动、标签、收藏、归档、删除、打开、复制、保存快照）与提示
│       ├── snapshot/           # 网页快照：卡片图标与菜单项、查看器（#/snapshot/:bookmarkId）与文件视图、查看器菜单、设置分区、操作通知
```

Replace:

```markdown
│   ├── settings-store.ts   # 书签视图偏好（viewMode/sortBy）：本机 kv["bookmark-view-prefs"] + 经 /preferences 跨设备同步
```

with:

```markdown
│   ├── settings-store.ts   # 书签视图偏好（viewMode/sortBy）：本机 kv["bookmark-view-prefs"] + 经 /preferences 跨设备同步
│   ├── snapshots-store.ts  # 网页快照行（只读，随 pull 合并）、supported 能力开关、快照操作与通知
```

Replace:

```markdown
│   ├── reveal-bookmark.ts  # revealBookmark(id)：切换到书签所在工作区/集合、清空筛选并高亮
```

with:

```markdown
│   ├── reveal-bookmark.ts  # revealBookmark(id)：切换到书签所在工作区/集合、清空筛选并高亮
│   ├── snapshots.ts        # Snapshot 类型、可能失效判定、视图与文件 URL、查看器路由、存储大小与进度
│   ├── snapshot-reader.ts  # buildReaderDocument：阅读版 iframe 的 srcdoc（约 720px 阅读宽度、明暗主题、新标签页打开链接）
```

Replace:

```markdown
│   ├── use-highlight-deep-link.ts       # 处理 #/?highlight=<id> 深链
```

with:

```markdown
│   ├── use-highlight-deep-link.ts       # 处理 #/?highlight=<id> 深链
│   ├── use-snapshots-enabled.ts         # 快照入口是否显示（服务端支持且用户已验证）
```

Replace:

```markdown
| `useSelectionStore` | 不持久化 | 当前视图的多选：`selectedIds`（每次变更替换新 Set）、`anchorId`；`toggle` / `selectRange` / `setMany` / `retain` / `clear`；由 `useSelectionScope` 绑定到视图 |
```

with:

```markdown
| `useSelectionStore` | 不持久化 | 当前视图的多选：`selectedIds`（每次变更替换新 Set）、`anchorId`；`toggle` / `selectRange` / `setMany` / `retain` / `clear`；由 `useSelectionScope` 绑定到视图 |
| `useSnapshotsStore` | IndexedDB（`bookmark-snapshots` + kv `snapshots-supported`） | 网页快照行（只读）与 `supported`；`mergeFromServer(response, fullPull)` 在 pull 的书签合并之后执行；快照操作（请求、完整存档、删除、自动快照开关）与 `notice`；`refresh()` 触发一次 pull |
```

Replace:

```markdown
| `/groups/:groupId` | `GroupDetail` | 保存组详情（标签列表、内联编辑、删除、从 TabsRail 拖入） |
```

with:

```markdown
| `/groups/:groupId` | `GroupDetail` | 保存组详情（标签列表、内联编辑、删除、从 TabsRail 拖入） |
| `/snapshot/:bookmarkId` | `SnapshotViewer` | 网页快照查看器：阅读版 / 截图 / 完整存档 / 文件，`?view=` 记住所选视图 |
```

- [ ] **Step 3: Run every check**

```bash
bun test
bun run compile
bun run build
bun run build:firefox
```

Expected:
- `bun test` reports 0 fail, and about 1,000 tests (900 at `bd5422a`, plus this plan's).
- `compile` prints no errors.
- Both builds finish.

If something fails, fix it in the task that owns the code, add a test for it, and run the checks again.

- [ ] **Step 4: Check the extension in a browser**

Load `.output/chrome-mv3` (see CLAUDE.md), sign in to a server with snapshots turned on, and check:
1. **A new bookmark of an article.**
   - Its card gets the camera icon once the snapshot is ready.
   - The large card shows the snapshot's cover copy.
   - Settings → General shows the switch, the storage bar, and "Snapshots: N of M bookmarks".
2. **The viewer.**
   - Check the reader version in light and dark themes. Links open in new tabs, the page runs no scripts, and an image that fails to load leaves no gap.
   - Check the screenshot.
   - Save a full-page archive, then update, download, and delete it.
   - Delete the snapshot.
3. **Kinds of links.** Save a PDF link, an image link, a video or archive download link (it shows the unsupported state), and a single-page app.
4. **Possibly broken.** A link to a deleted page shows the warning and appears under the "Possibly broken" filter. A later successful update clears both.
5. **Bulk.** Select more than 100 bookmarks and choose "Save snapshots". The notice reads "Queued N, skipped M".
6. **Quota.**
   - On a plan with snapshot storage 0, "Save snapshot" shows "Your plan doesn't include web snapshots".
   - With storage full, it shows "Snapshot storage is full".
7. **Search.** A word that appears only in a page's text finds the bookmark with a snippet. In the new tab it opens the viewer; in the search overlay on a web page it opens the page.
8. **Another device.** Update a snapshot on a second device, then open the first device's viewer on that bookmark: the old file's 404 leads to one pull, and the view shows the new snapshot.
9. **Access.**
   - Signed out, no snapshot icons or menu items appear, and the settings section says snapshots need an account.
   - On Firefox, revoking the account data consent in about:addons hides every snapshot entry point.
10. **Old servers.** On a server without snapshots, nothing about snapshots appears.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md ARCHITECTURE.md
git commit -m "docs: document web snapshots in the extension

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- CLAUDE.md ARCHITECTURE.md
```

Report to the user:
- the commits;
- the `bun test` totals;
- the browser checks done and any not done;
- that the privacy policy outside this repository still needs to say that the server visits bookmarked pages (spec section 9).
