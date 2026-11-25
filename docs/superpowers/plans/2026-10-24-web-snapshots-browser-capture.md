# Browser Capture for Web Snapshots Implementation Plan (Sub-project C2-5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users snapshot a page from their own browser when they save it, for pages the server cannot fetch (sign-in pages, paywalls, sites that block automated browsers):
- the extension captures the tab with SingleFile and a screenshot when the user checks "Snapshot this page as I see it" in the popup, or turns on "Always snapshot from the page when saving with the popup or the context menu" in Settings;
- it keeps the capture in IndexedDB and uploads it from the new tab page once the bookmark has reached the server;
- the server turns the upload into the bookmark's snapshot, marked `source: browser`, which automatic captures never replace.

**Architecture:**
- **Server (TabSlate-server).**
  - `POST /snapshots/:bookmarkId/upload` writes the uploaded page and screenshot to snapshot storage, records them in a new `snapshot_uploads` row tied to a new snapshot generation, and queues a `jobqueue.KindUpload` job.
  - The worker reads the page, derives the reader version and the cover copy with C2-1's code (through a new `Capturer.FromPage`), normalizes the screenshot, and swaps the snapshot's files. The uploaded page becomes the full-page archive where it is stored, without a copy.
  - The new generation makes any capture already queued for the bookmark stale. That is how "automatic captures never replace a browser capture, whatever order they finish in" holds.
- **Extension (TabSlate).**
  - `lib/browser-capture.ts` injects the bundled unlisted script `snapshot-capture.js` (SingleFile's core library) with `chrome.scripting.executeScript` and takes the screenshot with `tabs.captureVisibleTab`.
  - `lib/snapshot-uploads.ts` keeps captures in `pending-snapshot-uploads` and uploads them. The snapshots store runs it in the new tab page after every sync and when the popup or the background says a capture is waiting.
  - The popup and the background (context menu) start the capture with the save and queue it under the saved bookmark's ID.

**Tech Stack:**
- Server: Go 1.25, pgx v5, Gin, and the C2-1 capture package. No new modules.
- Extension: TypeScript (strict), React 19, Zustand 5, WXT (an unlisted script), `single-file-core` 1.6.28 (AGPL-3.0-or-later), Bun test with happy-dom.

**Spec:** `docs/superpowers/specs/2026-10-21-web-snapshots-design.md`. This plan covers:
- section 10 (browser capture);
- section 5's `POST /snapshots/:bookmarkId/upload`;
- section 9's browser-capture items;
- the browser-capture item of Error Handling;
- the browser-capture items of Testing;
- the Components and Files entries `lib/browser-capture.ts`, `lib/snapshot-uploads.ts`, and the `single-file-core` dependency.

It is plan 5 of 5 for C2:
1. C2-1 capture core (server).
2. C2-2 server snapshot service.
3. C2-3 Cloud.
4. C2-4 extension.
5. C2-5 browser capture (this plan).

## Global Constraints

- **Repositories, branches, and order.**
  - Tasks 1–6 are in `/Users/lieutenant/Documents/github/TabSlate-server`, on `feat/web-snapshots`. Start them after C2-2 is complete there (its Task 14 passes). They do not need C2-3.
  - Tasks 7–13 are in `/Users/lieutenant/Documents/github/TabSlate`, on `feat/web-snapshots`. Start them after C2-4 is complete there (its Task 11 passes).
  - Other sessions use these checkouts. Before the first task in each repository, run `git branch --show-current` and `git status --short`. If the branch is not `feat/web-snapshots`, or the tree has changes you did not make, stop and ask the user.
  - Do not push, open pull requests, or use git worktrees.
  - The Replace blocks quote code as C2-2 (server) and C2-4 (extension) write it, and the current code where those plans leave a file alone. If an old block differs slightly from the file, make the same change to the code as it is now and keep the tests as written.
- **Commits.**
  - Other sessions use these checkouts, so stage files by path: `git add <paths>`, then `git commit -m "…" -- <paths>`. Never `git add -A` or `git add .`.
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Secrets.** The TabSlate-server and TabSlate checkouts have `.env` files with real secrets. Never print, copy, or stage them.
- **Server conventions.**
  - Run every Go command with `GOTOOLCHAIN=local`. This plan adds no modules: `git diff go.mod go.sum` stays empty, and `go.mod` keeps `go 1.25.0`.
  - Use the standard `testing` package (`t.Context()`, `t.Fatalf`, `t.Errorf`).
  - The `internal/snapshots` and `internal/handler` tests need `TEST_DATABASE_URL` and skip without it. Run them only against the throwaway container from C2-2's Prerequisites, and with `-p 1`, because the packages share tables. Every database test command below starts with `export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'`.
  - CI runs `go build ./...`, `go vet ./...`, and `go test ./...` without a database; all three must pass.
  - Run `gofmt -l` on the Go files you change. Comments in Go are English; `CLAUDE.md` and `ARCHITECTURE.md` are Chinese.
- **Extension conventions.**
  - Use Bun only. Add exactly one dependency, `single-file-core` at exactly `1.6.28` (published 2026-10-10; AGPL-3.0-or-later, compatible with TabSlate's AGPL-3.0). Add no other dependency.
  - Code rules (CLAUDE.md): strict TypeScript without `any`, avoid `as` and `!`, braces on every `if`, `interface` for object shapes, named exports for components, event handlers named `handle…`, fine-grained Zustand selectors, derived lists in `useMemo`.
  - The popup and the background never import stores. Everything they use for captures is in `lib/`.
  - Every new string goes through `useTranslation` (popup, new tab) or `chrome.i18n.getMessage` (background), into both `public/_locales/en/messages.json` and `public/_locales/zh_CN/messages.json`, with `[component]_[description]` keys.
  - Each task runs its own tests with `bun test <files>` and the type check with `bun run compile`. Task 13 runs `bun test`, `bun run compile`, `bun run build`, and `bun run build:firefox`.
- **Spec values, copied exactly (section 10 and Error Handling):**
  - "The popup shows 'Snapshot this page as I see it', unchecked by default, when the user is signed in and the server supports snapshots. Checking it captures the page when the bookmark is saved."
  - "Settings → Web snapshots gains 'Always snapshot from the page when saving with the popup or the context menu', off by default."
  - "Captures run only on these user actions, because only they grant `activeTab` (C1) on the tab being saved, and because a capture can contain anything the user sees, including signed-in content."
  - "The page as one HTML file, produced by SingleFile's core library injected into the tab with `chrome.scripting.executeScript`. Resources are inlined from the browser, including ones that need the user's session, and scripts are removed. At most 20 MB."
  - "A screenshot of the visible part of the tab from `tabs.captureVisibleTab`, as a JPEG."
  - "The popup or the background stores the capture in a new IndexedDB store, `pending-snapshot-uploads`, keyed by bookmark ID (added in the v4 upgrade), and saves the bookmark as usual."
  - "The new tab page uploads pending captures once their bookmark has reached the server, through `POST /snapshots/:bookmarkId/upload` (multipart: `archive`, `screenshot`, the page URL, and the capture time). It deletes each entry after the server accepts it. Without an open new tab page, uploads wait for the next one."
  - "Entries older than 7 days, or for bookmarks that no longer exist, are discarded."
  - "The endpoint checks the bookmark's owner, the sizes (20 MB archive, 2 MB screenshot), the content types, the daily attempt limit, and the storage quota. It stores the files and enqueues a processing job."
  - "The worker derives the reader version from the uploaded HTML with the same Readability and bluemonday steps, downloads the cover copy from its `og:image`, and replaces the snapshot. The uploaded HTML also becomes the full-page archive."
  - "A browser capture always replaces the current snapshot, because the user saw the page; the HTTP-status rule does not apply. The snapshot records `source: browser`, and the viewer shows 'Saved from your browser'."
  - "Automatic captures never replace a browser capture, whatever order they finish in. A manual 'Update snapshot' does."
  - "A capture that fails in the tab (an injection error, a page that forbids scripts, more than 20 MB) saves the bookmark without it and says why. Uploads that fail are retried on later new tab loads for up to 7 days; `403 quota_exceeded` shows the quota alert and drops the entry."
  - Section 9: "Browser captures upload page content to the user's own sync server only, under the existing account-data consent; on Firefox they fall under the declared `websiteContent` category. The privacy policy and the README describe them."
  - MB means MiB, as in C2-1 and C2-2: the page limit is `20 << 20` bytes and the screenshot limit `2 << 20`.
- **Interfaces from earlier plans.**
  - C2-1 (`internal/snapshots/capture`): `ExtractReader(page []byte, pageURL *url.URL) *Reader`, `CoverURL(page []byte, pageURL *url.URL) string`, `FetchCover(ctx, client, coverURL) []byte`, `NormalizeScreenshot(data []byte) ([]byte, error)`, `Result`, `File`, `KindPage`, `Failure`, `ReasonUnsupported`, `ReasonFetchError`, and the `Capturer` fields `cfg.JobTimeout` and `client`. Test helpers: `testSite`, `articleHTML`, `loopbackGuard`, `fakeRenderer`, `decodeJPEG`, `failureOf`. `netguard.ValidateURL`.
  - C2-2 (`internal/snapshots` and friends):
    - `lockUser`, `removeGone`, `storageUsage`, `storageLimit`, `hasRoom`, `deleteSnapshots`, `change` and `bumpSeq`, `effects.finish`, `reserveAttempts`, `millis`, `AssetKey`, `querier`;
    - the errors `ErrQuotaExceeded`, `ErrDailyLimit`, and `ErrNotFound`;
    - the worker: `Capturer`, `WorkerConfig`, `Worker.Handle`, `pendingURL`, `pendingCaptureSQL`, `asFailure`, `newAsset`, `putFiles`, `removeFiles`, `replaceAssets`, `errStorageFull`, `applyCapture`, `recordFailure`, `recordArchiveFailure`, `finishJob`, `truncateRunes`, `maxTitleRunes`, `maxExcerptRunes`, `ReaderText`;
    - the scheduler: `Tick`, `expireUser`, `requeueStuck`, `CollectGarbage`, `RemoveGone`, `AfterBookmarkWrites`;
    - `jobqueue.Job`, `jobqueue.KindCapture`, `jobqueue.KindArchive`, and `model.Snapshot`;
    - the handler: `SnapshotHandler`, `NewSnapshotHandler`, `configured`, `respondSnapshotError`;
    - test helpers: `newEnv`, `env.addBookmark`, `env.addReadySnapshot`, `env.snapshot`, `env.count`, `env.fileExists`, `env.subscribe`, `env.exec`, `env.worker`, `env.queueOne`, `env.assetTypes`, `expectBroadcast`, `fakeQueue.take`, `fakeCapturer`, `deletingCapturer`, `pageResult`, `countFiles`, and in the handler package `newSnapshotTest`, `snapshotTest.addBookmark`, `snapshotTest.call`, `bookmarkParam`, `recordingQueue`.
  - C2-4 (extension):
    - `ServerSnapshot`, `SnapshotSettings`, `ApiError.code`, and the snapshot endpoints in `lib/api.ts`;
    - `Snapshot` and `fromServerSnapshot` in `lib/snapshots.ts`;
    - `store/snapshots-store.ts`: `useSnapshotsStore` (`supported`, `refresh`, `showNotice`) and the module functions `callServer` and `reportQuotaExceeded`;
    - `usePlanStore.showSnapshotQuotaAlert`, which sets `quotaAlert` to `{ resource: "snapshot_storage", limit }`;
    - `StoreName` with `"pending-snapshot-uploads"`;
    - `SnapshotSettings` (the settings section) and `SnapshotViewer`;
    - test helpers `makeServerSnapshot`, `makeSnapshot`, and `snapshotMap`.

## Notes on the Spec

1. **Waiting uploads have their own table.** An upload's files are stored before the worker runs, and the worker's swap needs them to be ordinary snapshot files afterwards. A `snapshot_uploads` row (one per bookmark) records the files, the page URL, the capture time, and the generation. Its files are not `snapshot_assets` yet, so a waiting upload does not count as usage. The garbage collection treats them as referenced. When the worker saves the capture, the uploaded page's file becomes the `archive` asset under the same ID.
2. **The quota check at the endpoint.** The endpoint answers `403 quota_exceeded` the way manual requests do: when usage is at or over the limit, or the plan has no snapshots. The worker checks the actual size before saving, as it does for every capture, and records `storage_full` when the capture does not fit.
3. **"Automatic captures never replace a browser capture."**
   - An upload gives the snapshot a new generation. A capture job queued earlier carries the old generation, so the worker drops it before capturing, or under the user's lock before saving if it was already running. This holds whichever finishes first.
   - Automatic triggers only queue bookmarks without a snapshot row, so they never touch a browser capture afterwards. A URL change deletes the snapshot, which belonged to the old page anyway.
   - A manual "Update snapshot" gives a new generation and a capture job, and its result replaces the browser capture, as the spec says. The server capture then records `source = 'server'`.
   - A manual request while an upload waits counts as queued and adds no job (C2-2's rule for pending snapshots), so it does not cancel the upload.
4. **The screenshot is optional.** A capture still has value without one, so the endpoint accepts an upload without `screenshot`. The extension scales screenshots to 1280 px wide before storing them, which keeps them far under 2 MB and matches the server's own captures. The worker normalizes the uploaded screenshot with C2-1's `NormalizeScreenshot`, like every server screenshot (a JPEG of at most 1280×800). A screenshot that does not decode is left out.
5. **Upload size and time.**
   - The server caps every request body at 1 MiB (`middleware.MaxBodySize` in `app/server.go`), and a route can only lower that cap. `MaxBodySizeByRoute` replaces it and gives the upload route `20 MiB + 2 MiB + 64 KiB`.
   - The server's `ReadTimeout` is 30 seconds. The upload handler extends its own read deadline to 5 minutes with `http.ResponseController`, so a 20 MB page over a slow connection can arrive.
6. **Title and excerpt** come from the reader version, as for server captures. A page without a reader version has neither; the viewer shows the bookmark's title.
7. **Archives.** The uploaded page replaces the full-page archive, and a server archive queued for the bookmark is cancelled. That archive would be of the page the server sees, not the one the user saved.
8. **Who sees the popup option.** "Signed in and the server supports snapshots" means a verified account, Firefox's account-data consent, and the server's `capabilities.snapshots`, which the new tab page keeps in `kv["snapshots-supported"]`. The popup cannot load stores, so `snapshotCaptureAvailable()` reads the stored session and that kv entry directly. It checks the account first, because that needs no IndexedDB read.
9. **The checkbox follows the setting.** The option is unchecked by default because the setting is off by default. With "Always snapshot from the page" on, the popup opens with it checked, and the user can uncheck it for one save.
10. **The setting is per device.** It lives in `kv["snapshot-browser-capture"]`, which the popup and the background can read. Logout clears it with the rest of IndexedDB, like the other per-account local state.
11. **Context menu.**
    - Only "Save to TabSlate" on the page itself captures. A link's target is another page, which the tab does not show (C1 skips its cover for the same reason).
    - The badge says why a capture failed: an amber check, with a tooltip that reads "Saved without a snapshot: …".
12. **One capture per bookmark.** Captures happen only when a new bookmark is saved, and every save creates a new bookmark ID. A queued entry is therefore never replaced while it uploads.
13. **SingleFile settings.**
    - Scripts, frames, and videos are removed (videos keep a poster or a link).
    - Lazy content is not loaded, so the page does not scroll under the user.
    - A resource over 10 MB, or one that does not answer within 10 seconds, is left out.
    - Resources load through the content script's own `fetch`, with the page's cookies for its own origin. Cross-origin resources whose servers do not allow CORS are left out of the file; the page's stylesheets fall back to the rules the browser already parsed.
    - A capture gets 60 seconds.
14. **Three reasons in the tab.**
    - `blocked`: the browser keeps extensions out of the page (its own pages, the extension store, PDFs, sites blocked by policy). Injection throws.
    - `too_large`: the page is over 20 MB. The tab answers this without sending the page.
    - `failed`: anything else, including the 60-second limit.
15. **Upload failures.**
    - `403 quota_exceeded` drops the capture, shows the quota alert, and stops the run.
    - `400`, `404`, and `413` drop the capture: the server will never take it.
    - Anything else (the network, `401` after a refresh, `429`, `5xx`, `503`) keeps it and stops the run, so pages are not sent to a server that cannot take them now.
16. **Cloud needs no change.** C2-3's Hatchet queue passes jobs through unchanged, so `KindUpload` jobs run on Cloud once its server and fetcher are rebuilt with this plan's server code.
17. **The privacy policy is not in these repositories.** It lives in TabSlate-Landing, which another session is redesigning. Task 13 gives the wording for the user to apply there.

## How This Plan Was Checked

- Nothing in this plan was run, compiled, or applied to a copy of the code.
- The server code was written against C2-1's and C2-2's plans (their code does not exist yet). The extension code was written against C2-4's plan and the current code at `fbb10b5`.
- A script checked the old text of all 86 Replace blocks: each occurs exactly once in the current file or in the code of the plan that creates it (C2-2 or C2-4). One block quotes text that this plan's Task 7 creates.
- SingleFile's interface comes from reading the `single-file-core` 1.6.28 package. `getPageData(options, initOptions, doc, win)` returns `{ content, title, … }`, and the option names were checked against its `core/index.js`.
- If a test fails for a reason other than the missing feature, fix the test and keep the behavior it checks. If code does not compile, fix it in the task that owns it.

## File Structure

TabSlate-server:
- New:
  - `internal/snapshots/capture/frompage.go`: `(*Capturer).FromPage`.
  - `internal/snapshots/uploads.go`: `Upload`, the limits, `ErrInvalidUpload`, `(*Service).Upload`, `dropUploads`, `dropStaleUploads`.
  - `internal/snapshots/upload_worker.go`: the worker's upload job.
  - `internal/handler/snapshot_upload.go`: the endpoint, `SnapshotUploadPath`, `MaxSnapshotUploadBody`.
  - Tests: `internal/snapshots/capture/frompage_test.go`, `internal/snapshots/uploads_test.go`, `internal/snapshots/upload_cleanup_test.go`, `internal/snapshots/upload_worker_test.go`, `internal/handler/snapshot_upload_test.go`, `internal/middleware/bodysize_test.go`.
- Modified:
  - `db/schema.pg.sql`, `jobqueue/jobqueue.go`, `internal/model/model.go`;
  - `internal/snapshots/snapshots.go`, `rows.go`, `scheduler.go`, `worker.go`, `worker_test.go`;
  - `internal/middleware/bodysize.go`, `app/server.go`;
  - `README.md`, `CLAUDE.md`, `ARCHITECTURE.md`.

TabSlate:
- New:
  - `lib/snapshot-uploads.ts`: the `pending-snapshot-uploads` queue and its uploader.
  - `lib/page-capture.ts`: `capturePage`, which runs in the tab.
  - `lib/browser-capture.ts`: availability, the setting, `captureTab`, `finishBrowserCapture`.
  - `entrypoints/snapshot-capture.ts`: the unlisted script that bundles SingleFile.
  - `types/single-file-core.d.ts`.
  - Tests: `test/snapshot-upload-api.test.ts`, `test/snapshot-uploads.test.ts`, `test/snapshot-upload-runs.test.ts`, `test/snapshot-upload-message.test.tsx`, `test/page-capture.test.ts`, `test/browser-capture.test.ts`, `test/popup-snapshot-capture.test.tsx`, `test/action-badge-snapshot.test.ts`, `test/context-menu-snapshot-capture.test.ts`, `test/snapshot-capture-setting.test.tsx`.
- Modified:
  - `lib/api.ts`, `lib/snapshots.ts`, `lib/idb.ts`, `lib/messages.ts`, `lib/browser/action-badge.ts`, `lib/browser/data-collection-permissions.ts` (a comment);
  - `store/snapshots-store.ts`;
  - `entrypoints/newtab/App.tsx`, `entrypoints/popup/App.tsx`, `entrypoints/background.ts`;
  - `components/dashboard/snapshot/snapshot-settings.tsx`, `components/dashboard/snapshot/snapshot-viewer.tsx`;
  - `test/helpers/snapshot-fixtures.ts`, `test/snapshot-viewer.test.tsx`;
  - `package.json`, `bun.lock`, both `messages.json`, `README.md`, `CLAUDE.md`, `ARCHITECTURE.md`.

## Prerequisites

- C2-2 complete on TabSlate-server's `feat/web-snapshots`, and C2-4 complete on TabSlate's `feat/web-snapshots`.
- The throwaway Postgres container from C2-2's Prerequisites, for the server's database tests:

```bash
docker run -d --rm --name tabslate-c22-test-pg -p 127.0.0.1:55433:5432 \
  -e POSTGRES_PASSWORD=c22test -e POSTGRES_DB=tabslate_test postgres:17-alpine
until docker exec tabslate-c22-test-pg pg_isready -U postgres -d tabslate_test; do sleep 1; done
```

  If port 55433 is taken, pick another free port and use it in `TEST_DATABASE_URL` throughout. Stop the container with `docker stop tabslate-c22-test-pg` after Task 6.
- Network access for `bun add`.
- For Task 13's browser check: Chrome and Firefox, a server with snapshots turned on (C2-2's docker-compose setup), and an account that can sign in to a site with private pages (for example a GitHub account with a private repository).

---

### Task 1: Snapshots from pages captured elsewhere

This task and Tasks 2–6 are in `/Users/lieutenant/Documents/github/TabSlate-server`.

**Files:**
- Create: `internal/snapshots/capture/frompage.go`
- Test: `internal/snapshots/capture/frompage_test.go` (new)

**Interfaces:**
- Consumes: C2-1's `ExtractReader`, `CoverURL`, `FetchCover`, `netguard.ValidateURL`, `Failure`, `ReasonUnsupported`, and the `Capturer` fields `cfg.JobTimeout` and `client`. Test helpers `testSite`, `articleHTML`, `loopbackGuard`, `fakeRenderer`, `decodeJPEG`, `failureOf`.
- Produces: `(*capture.Capturer).FromPage(ctx context.Context, page []byte, pageURL string) (*capture.Result, error)`:
  - a `KindPage` result with `FinalURL` = the page URL and `HTTPStatus` 0;
  - `Reader` and `Cover` when the page has them (either may be nil), and `Title` and `Excerpt` from the reader version;
  - never a `Screenshot` or a `File`;
  - a `*Failure` with `ReasonUnsupported` for a page URL that is not `http(s)` or carries credentials.

- [ ] **Step 1: Check the branch**

```bash
cd /Users/lieutenant/Documents/github/TabSlate-server
git branch --show-current
git status --short
```

Expected: `feat/web-snapshots` and no output from `git status --short`. Otherwise stop and ask the user.

- [ ] **Step 2: Write the failing tests**

Create `internal/snapshots/capture/frompage_test.go`:

```go
package capture

import (
	"image"
	"strings"
	"testing"
)

func TestFromPageKeepsTheReaderAndTheCover(t *testing.T) {
	site := testSite(t)
	capturer := New(Config{Guard: loopbackGuard(), Renderer: &fakeRenderer{}})

	result, err := capturer.FromPage(t.Context(), []byte(articleHTML("/cover.png")), site.URL+"/article")

	if err != nil {
		t.Fatalf("FromPage: %v", err)
	}
	if result.Kind != KindPage || result.FinalURL != site.URL+"/article" || result.HTTPStatus != 0 {
		t.Fatalf("result = %s %s %d, want a page at the uploaded address without a status", result.Kind, result.FinalURL, result.HTTPStatus)
	}
	if result.Reader == nil || !strings.Contains(string(result.Reader.Data), "stone bridge") ||
		strings.Contains(string(result.Reader.Data), "<script") || result.Reader.ContentType != "text/html; charset=utf-8" {
		t.Fatalf("reader = %+v, want the sanitized article", result.Reader)
	}
	if result.Title != "Bridge story" || result.Excerpt == "" {
		t.Fatalf("title %q excerpt %q, want the reader's", result.Title, result.Excerpt)
	}
	if result.Cover == nil || decodeJPEG(t, result.Cover.Data).Bounds().Size() != image.Pt(640, 320) {
		t.Fatal("cover missing or not a 640x320 JPEG")
	}
	if result.Screenshot != nil || result.File != nil {
		t.Fatal("a page from the browser has no server screenshot or file")
	}
}

func TestFromPageWithoutReadableContentOrCover(t *testing.T) {
	capturer := New(Config{Guard: loopbackGuard(), Renderer: &fakeRenderer{}})
	shell := `<!doctype html><html><head><title>App</title></head><body><div id="root">Dashboard</div></body></html>`

	result, err := capturer.FromPage(t.Context(), []byte(shell), "https://app.example.com/home")

	if err != nil {
		t.Fatalf("FromPage: %v", err)
	}
	if result.Reader != nil || result.Cover != nil || result.Title != "" {
		t.Fatalf("result = %+v, want no reader version, cover, or title", result)
	}
}

func TestFromPageRejectsAddressesItCannotUse(t *testing.T) {
	capturer := New(Config{Guard: loopbackGuard(), Renderer: &fakeRenderer{}})
	for _, pageURL := range []string{"file:///home/user/page.html", "https://user:secret@example.com/", "not a url"} {
		_, err := capturer.FromPage(t.Context(), []byte(articleHTML("")), pageURL)
		if failure := failureOf(t, err); failure.Reason != ReasonUnsupported {
			t.Errorf("%s: reason = %s, want unsupported", pageURL, failure.Reason)
		}
	}
}
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `GOTOOLCHAIN=local go test ./internal/snapshots/capture/ -run FromPage`
Expected: FAIL to compile with `capturer.FromPage undefined (type *Capturer has no field or method FromPage)`.

- [ ] **Step 4: Implement FromPage**

The cover download uses the Capturer's guarded client and the job's time limit. The per-site limiter is not used: there is no page load, only one cover request.

Create `internal/snapshots/capture/frompage.go`:

```go
package capture

import (
	"context"

	"github.com/TabSlate-dev/TabSlate-server/internal/netguard"
)

// FromPage builds a page snapshot from HTML captured elsewhere: a page the
// user's browser saved and the extension uploaded. It keeps the reader
// version and a copy of the page's cover. The browser sends its own
// screenshot, and the page itself becomes the full-page archive, so neither
// is part of the result. pageURL is where the page was captured; relative
// links and images resolve against it. Errors are *Failure values.
func (c *Capturer) FromPage(ctx context.Context, page []byte, pageURL string) (*Result, error) {
	base, err := netguard.ValidateURL(pageURL)
	if err != nil {
		return nil, &Failure{Reason: ReasonUnsupported, Detail: "link type", Err: err}
	}
	ctx, cancel := context.WithTimeout(ctx, c.cfg.JobTimeout)
	defer cancel()

	result := &Result{Kind: KindPage, FinalURL: base.String()}
	if reader := ExtractReader(page, base); reader != nil {
		result.Reader = &File{Data: reader.HTML, ContentType: "text/html; charset=utf-8"}
		result.Title, result.Excerpt = reader.Title, reader.Excerpt
	}
	if coverURL := CoverURL(page, base); coverURL != "" {
		if cover := FetchCover(ctx, c.client, coverURL); cover != nil {
			result.Cover = &File{Data: cover, ContentType: "image/jpeg"}
		}
	}
	return result, nil
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
GOTOOLCHAIN=local go test ./internal/snapshots/capture/ -run FromPage -v
GOTOOLCHAIN=local go test ./internal/snapshots/capture/
gofmt -l internal/snapshots/capture/
```

Expected: the three `FromPage` tests pass, the whole package passes, and `gofmt` prints nothing.

- [ ] **Step 6: Commit**

```bash
git add internal/snapshots/capture/frompage.go internal/snapshots/capture/frompage_test.go
git commit -m "feat(snapshots): build snapshots from pages captured in the browser

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- internal/snapshots/capture/frompage.go \
  internal/snapshots/capture/frompage_test.go
```

---

### Task 2: Upload storage, snapshot sources, and the upload request

**Files:**
- Modify: `db/schema.pg.sql` (append), `jobqueue/jobqueue.go`, `internal/model/model.go`, `internal/snapshots/snapshots.go`, `internal/snapshots/rows.go`
- Create: `internal/snapshots/uploads.go`
- Test: `internal/snapshots/uploads_test.go` (new)

**Interfaces:**
- Consumes: C2-2's `lockUser`, `removeGone`, `storageUsage`, `storageLimit`, `hasRoom`, `change`, `bumpSeq`, `effects.finish`, `reserveAttempts`, `millis`, `AssetKey`, `ErrQuotaExceeded`, `ErrDailyLimit`, `ErrNotFound`, `Service.Rows`. Test helpers `newEnv`, `env.addBookmark`, `addReadySnapshot`, `snapshot`, `count`, `fileExists`, `subscribe`, `exec`, `expectBroadcast`, `fakeQueue.take`, `countFiles`.
- Produces:
  - the table `snapshot_uploads` and the column `bookmark_snapshots.source` (`'server'` or `'browser'`, default `'server'`);
  - `jobqueue.KindUpload` (`"upload"`);
  - `snapshots.SourceServer` and `snapshots.SourceBrowser`;
  - `model.Snapshot.Source` (`json:"source"`), filled by `Rows`;
  - `snapshots.Upload{PageURL string; CapturedAt int64; Archive, Screenshot []byte}`, `MaxUploadArchiveBytes` (`20 << 20`), `MaxUploadScreenshotBytes` (`2 << 20`), and `ErrInvalidUpload`;
  - `(*Service).Upload(ctx, userID, bookmarkID string, upload Upload) error`;
  - package-internal, for Tasks 3 and 4: `storedUpload`, `dropUploads(ctx, tx, userID, bookmarkIDs) ([]string, error)`, and `uploadKeys(rows, userID)`;
  - test helpers for Tasks 3 and 4: `jpegImage(t, width, height)`, `browserUpload(t)`, `env.uploadRow(bookmarkID)`, and `env.uploadOne(bookmarkID, upload)`.

- [ ] **Step 1: Write the failing tests**

The tests cover:
- a queued job, the waiting row, and the stored files, which are not snapshot assets yet;
- an upload over a ready snapshot, which stays ready, and a second upload, which replaces the first;
- `403` storage, a missing or trashed bookmark, the daily attempt limit, and invalid uploads, none of which leave files behind;
- the source in sync rows.

Create `internal/snapshots/uploads_test.go`:

```go
package snapshots

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"testing"
	"time"

	"github.com/TabSlate-dev/TabSlate-server/jobqueue"
	"github.com/jackc/pgx/v5"
)

// jpegImage is a plain JPEG of the given size, like a screenshot the extension uploads.
func jpegImage(t *testing.T, width, height int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.Draw(img, img.Bounds(), &image.Uniform{C: color.RGBA{R: 30, G: 90, B: 160, A: 255}}, image.Point{}, draw.Src)
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 80}); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	return buf.Bytes()
}

// browserUpload is a capture of a signed-in page, with a screenshot larger than the viewport.
func browserUpload(t *testing.T) Upload {
	t.Helper()
	return Upload{
		PageURL:    "https://one.example.com/private",
		CapturedAt: time.Now().Add(-time.Minute).UnixMilli(),
		Archive:    []byte("<!doctype html><html><head><title>Private</title></head><body><p>Only for you</p></body></html>"),
		Screenshot: jpegImage(t, 1600, 1000),
	}
}

type uploadState struct {
	generation              int64
	pageURL                 string
	capturedAt              int64
	archiveID, screenshotID string
}

// uploadRow reads the bookmark's waiting browser capture; ok is false when there is none.
func (e *env) uploadRow(bookmarkID string) (uploadState, bool) {
	e.t.Helper()
	var row uploadState
	err := e.db.QueryRow(e.t.Context(), `
		SELECT generation, page_url, captured_at, archive_id, screenshot_id FROM snapshot_uploads WHERE bookmark_id = $1`,
		bookmarkID).Scan(&row.generation, &row.pageURL, &row.capturedAt, &row.archiveID, &row.screenshotID)
	if errors.Is(err, pgx.ErrNoRows) {
		return row, false
	}
	if err != nil {
		e.t.Fatalf("read upload of %s: %v", bookmarkID, err)
	}
	return row, true
}

// uploadOne stores a browser capture of bookmarkID and returns its job.
func (e *env) uploadOne(bookmarkID string, upload Upload) jobqueue.Job {
	e.t.Helper()
	if err := e.service.Upload(e.t.Context(), e.userID, bookmarkID, upload); err != nil {
		e.t.Fatalf("Upload: %v", err)
	}
	jobs := e.queue.take()
	if len(jobs) != 1 {
		e.t.Fatalf("queued %+v, want one job", jobs)
	}
	return jobs[0]
}

func TestUploadQueuesAJobAndKeepsTheFiles(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	updates := e.subscribe()
	upload := browserUpload(t)

	job := e.uploadOne("bm-1", upload)

	if job.Kind != jobqueue.KindUpload || job.BookmarkID != "bm-1" || job.UserID != e.userID || job.StorageLimit != -1 {
		t.Fatalf("job = %+v, want an upload job for bm-1", job)
	}
	state := e.snapshot("bm-1")
	if state.status != StatusQueued || !state.pending || state.generation != job.Generation || state.seq != expectBroadcast(t, updates) {
		t.Fatalf("snapshot = %+v", state)
	}
	row, ok := e.uploadRow("bm-1")
	if !ok || row.generation != job.Generation || row.pageURL != upload.PageURL || row.capturedAt != upload.CapturedAt {
		t.Fatalf("upload row = %+v (found %v)", row, ok)
	}
	if !e.fileExists(row.archiveID) || !e.fileExists(row.screenshotID) {
		t.Fatal("the uploaded page and screenshot must be stored")
	}
	if n := e.count(`SELECT COUNT(*) FROM snapshot_assets`); n != 0 {
		t.Fatalf("%d snapshot assets, want none until the worker saves the capture", n)
	}
}

func TestUploadKeepsAReadySnapshotAndReplacesAWaitingUpload(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	e.addReadySnapshot("bm-1", "https://one.example.com", map[string]int{AssetReader: 10})
	first := e.uploadOne("bm-1", browserUpload(t))
	replaced, _ := e.uploadRow("bm-1")

	second := e.uploadOne("bm-1", browserUpload(t))

	if second.Generation <= first.Generation {
		t.Fatalf("generations %d then %d, want a newer one", first.Generation, second.Generation)
	}
	if state := e.snapshot("bm-1"); state.status != StatusReady || !state.pending {
		t.Fatalf("snapshot = %+v, want the ready snapshot kept while the capture waits", state)
	}
	row, _ := e.uploadRow("bm-1")
	if row.generation != second.Generation || e.fileExists(replaced.archiveID) || e.fileExists(replaced.screenshotID) {
		t.Fatal("a newer upload must replace the waiting one and delete its files")
	}
}

func TestUploadNeedsStorage(t *testing.T) {
	e := newEnv(t, 0)
	e.addBookmark("bm-1", "https://one.example.com")

	if err := e.service.Upload(t.Context(), e.userID, "bm-1", browserUpload(t)); !errors.Is(err, ErrQuotaExceeded) {
		t.Fatalf("Upload = %v, want ErrQuotaExceeded on a plan without snapshots", err)
	}
	if n := countFiles(t, e); n != 0 {
		t.Fatalf("%d files left from a refused upload", n)
	}
}

func TestUploadOfABookmarkThatIsNotThere(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-trashed", "https://trashed.example.com")
	e.exec(`UPDATE bookmarks SET is_trashed = 1 WHERE id = 'bm-trashed'`)

	for _, id := range []string{"bm-missing", "bm-trashed"} {
		if err := e.service.Upload(t.Context(), e.userID, id, browserUpload(t)); !errors.Is(err, ErrNotFound) {
			t.Errorf("Upload of %s = %v, want ErrNotFound", id, err)
		}
	}
	if n := countFiles(t, e); n != 0 {
		t.Fatalf("%d files left from refused uploads", n)
	}
}

func TestUploadCountsAsAnAttempt(t *testing.T) {
	e := newEnv(t, -1)
	e.service.maxAttempts = 1
	e.addBookmark("bm-1", "https://one.example.com")
	e.addBookmark("bm-2", "https://two.example.com")
	e.uploadOne("bm-1", browserUpload(t))

	if err := e.service.Upload(t.Context(), e.userID, "bm-2", browserUpload(t)); !errors.Is(err, ErrDailyLimit) {
		t.Fatalf("second Upload = %v, want ErrDailyLimit", err)
	}
}

func TestUploadRejectsWhatItCannotKeep(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	noPage := browserUpload(t)
	noPage.Archive = nil
	notHTTP := browserUpload(t)
	notHTTP.PageURL = "chrome://settings"
	bigShot := browserUpload(t)
	bigShot.Screenshot = make([]byte, MaxUploadScreenshotBytes+1)

	for name, upload := range map[string]Upload{"no page": noPage, "not http": notHTTP, "screenshot over 2 MB": bigShot} {
		if err := e.service.Upload(t.Context(), e.userID, "bm-1", upload); !errors.Is(err, ErrInvalidUpload) {
			t.Errorf("%s: Upload = %v, want ErrInvalidUpload", name, err)
		}
	}
	if n := e.count(`SELECT COUNT(*) FROM snapshot_uploads`); n != 0 {
		t.Fatalf("%d waiting uploads, want none", n)
	}
}

func TestRowsCarryTheSource(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-server", "https://server.example.com")
	e.addBookmark("bm-browser", "https://browser.example.com")
	e.addReadySnapshot("bm-server", "https://server.example.com", nil)
	e.addReadySnapshot("bm-browser", "https://browser.example.com", nil)
	e.exec(`UPDATE bookmark_snapshots SET source = 'browser' WHERE bookmark_id = 'bm-browser'`)

	rows, err := e.service.Rows(t.Context(), e.userID, 0)
	if err != nil {
		t.Fatalf("Rows: %v", err)
	}
	sources := map[string]string{}
	for _, row := range rows {
		sources[row.BookmarkID] = row.Source
	}
	if sources["bm-server"] != SourceServer || sources["bm-browser"] != SourceBrowser {
		t.Fatalf("sources = %v", sources)
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/snapshots/ -run 'Upload|Source'
```

Expected: the build fails with `undefined: Upload`, `undefined: jobqueue.KindUpload`, `undefined: MaxUploadScreenshotBytes`, `undefined: ErrInvalidUpload`, and `row.Source undefined`.

- [ ] **Step 3: Add the schema**

Append to the end of `db/schema.pg.sql`:

```sql
-- Browser captures (C2-5). source records who captured a snapshot: the
-- server, or the user's browser through POST /snapshots/:bookmarkId/upload.
ALTER TABLE bookmark_snapshots ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'server'
    CHECK (source IN ('server', 'browser'));

-- A browser capture waiting for the worker, one per bookmark. Its page and
-- screenshot are already stored at snapshots/<user_id>/<id>; they become the
-- snapshot's files when the job of this generation saves the capture. A
-- newer upload replaces the row. Times are Unix milliseconds.
CREATE TABLE IF NOT EXISTS snapshot_uploads (
    bookmark_id     TEXT PRIMARY KEY REFERENCES bookmarks(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    generation      BIGINT NOT NULL,
    page_url        TEXT NOT NULL,
    captured_at     BIGINT NOT NULL,
    archive_id      TEXT NOT NULL,
    archive_size    BIGINT NOT NULL,
    screenshot_id   TEXT NOT NULL DEFAULT '',
    screenshot_size BIGINT NOT NULL DEFAULT 0,
    created_at      BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snapshot_uploads_user ON snapshot_uploads (user_id);
```

- [ ] **Step 4: Add the job kind, the sources, and the row field**

In `jobqueue/jobqueue.go`:

Replace:

```go
	// KindArchive saves a full-page archive of a bookmark.
	KindArchive Kind = "archive"
)
```

with:

```go
	// KindArchive saves a full-page archive of a bookmark.
	KindArchive Kind = "archive"
	// KindUpload turns a page the user's browser captured into the
	// bookmark's snapshot.
	KindUpload Kind = "upload"
)
```

In `internal/snapshots/snapshots.go`:

Replace:

```go
// ReasonStorageFull marks a capture that did not fit in the user's storage.
// The capture package's reasons cover every other failure.
const ReasonStorageFull = "storage_full"
```

with:

```go
// ReasonStorageFull marks a capture that did not fit in the user's storage.
// The capture package's reasons cover every other failure.
const ReasonStorageFull = "storage_full"

// Snapshot sources (bookmark_snapshots.source): who captured the snapshot.
const (
	SourceServer  = "server"
	SourceBrowser = "browser"
)
```

In `internal/model/model.go`, add the source to the sync row (`"server"`, or `"browser"` for a page the user's browser captured):

Replace:

```go
	Status         string `json:"status"`
	Kind           string `json:"kind"`
	CapturedAt     *int64 `json:"captured_at"`
```

with:

```go
	Status         string `json:"status"`
	Kind           string `json:"kind"`
	Source         string `json:"source"`
	CapturedAt     *int64 `json:"captured_at"`
```

In `internal/snapshots/rows.go`:

Replace:

```go
		SELECT bookmark_id, status, kind, captured_at, title, excerpt, archive_status, archive_at, archive_error,
		       failure_reason, failure_status, failed_at, queued_at IS NOT NULL, archive_queued_at IS NOT NULL, seq
```

with:

```go
		SELECT bookmark_id, status, kind, source, captured_at, title, excerpt, archive_status, archive_at, archive_error,
		       failure_reason, failure_status, failed_at, queued_at IS NOT NULL, archive_queued_at IS NOT NULL, seq
```

Replace:

```go
		err := row.Scan(&snap.BookmarkID, &snap.Status, &snap.Kind, &snap.CapturedAt, &snap.Title, &snap.Excerpt,
```

with:

```go
		err := row.Scan(&snap.BookmarkID, &snap.Status, &snap.Kind, &snap.Source, &snap.CapturedAt, &snap.Title, &snap.Excerpt,
```

- [ ] **Step 5: Write the upload request**

How an upload is recorded:
- The files are written first, under new asset IDs, the way the worker writes its files.
- One transaction then takes the user's lock and runs C2-2's checks in the order of a manual request: gone snapshots, storage, the bookmark (active or archived, not trashed), and one daily attempt.
- It replaces a waiting upload of the bookmark, gives the snapshot a new generation (a ready snapshot stays `ready`), records the `snapshot_uploads` row, and queues a `KindUpload` job.
- If any check fails, the new files are deleted.

Create `internal/snapshots/uploads.go`:

```go
package snapshots

import (
	"context"
	"errors"
	"fmt"
	"log"

	"github.com/TabSlate-dev/TabSlate-server/internal/netguard"
	"github.com/TabSlate-dev/TabSlate-server/jobqueue"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Limits of a browser capture (POST /snapshots/:bookmarkId/upload).
const (
	MaxUploadArchiveBytes    = 20 << 20
	MaxUploadScreenshotBytes = 2 << 20
)

// ErrInvalidUpload means a browser capture the server cannot keep: no page,
// a page or screenshot over its limit, or a page address that is not http(s).
var ErrInvalidUpload = errors.New("invalid browser capture")

// Upload is a page the user's browser captured and the extension uploaded.
type Upload struct {
	// PageURL is the page's address when it was captured.
	PageURL string
	// CapturedAt is when the browser captured the page, in Unix
	// milliseconds. A time in the future, or none, counts as now.
	CapturedAt int64
	// Archive is the page as one HTML file.
	Archive []byte
	// Screenshot is a JPEG of the visible part of the tab; nil when there is none.
	Screenshot []byte
}

// storedUpload is a browser capture whose files are in storage.
type storedUpload struct {
	pageURL        string
	capturedAt     int64
	archiveID      string
	archiveSize    int64
	screenshotID   string
	screenshotSize int64
}

// Upload stores a browser capture of a bookmark and queues the job that
// turns it into the bookmark's snapshot. Archived bookmarks qualify; trashed
// ones do not. The capture gets a new generation, so a capture job queued
// earlier for the bookmark is dropped when it runs, and a newer upload of the
// same bookmark replaces one that still waits.
func (s *Service) Upload(ctx context.Context, userID, bookmarkID string, upload Upload) error {
	if len(upload.Archive) == 0 || len(upload.Archive) > MaxUploadArchiveBytes ||
		len(upload.Screenshot) > MaxUploadScreenshotBytes {
		return ErrInvalidUpload
	}
	if _, err := netguard.ValidateURL(upload.PageURL); err != nil {
		return ErrInvalidUpload
	}
	limits, err := s.limits.GetLimits(ctx, userID)
	if err != nil {
		return fmt.Errorf("snapshot limits: %w", err)
	}
	now := millis(s.now())
	stored := storedUpload{
		pageURL:     upload.PageURL,
		capturedAt:  upload.CapturedAt,
		archiveID:   uuid.NewString(),
		archiveSize: int64(len(upload.Archive)),
	}
	if stored.capturedAt <= 0 || stored.capturedAt > now {
		stored.capturedAt = now
	}
	keys := []string{AssetKey(userID, stored.archiveID)}
	if err := s.effects.store.Put(ctx, keys[0], upload.Archive); err != nil {
		return fmt.Errorf("store uploaded page: %w", err)
	}
	if len(upload.Screenshot) > 0 {
		stored.screenshotID = uuid.NewString()
		stored.screenshotSize = int64(len(upload.Screenshot))
		keys = append(keys, AssetKey(userID, stored.screenshotID))
		if err := s.effects.store.Put(ctx, keys[1], upload.Screenshot); err != nil {
			s.removeStored(ctx, keys[:1])
			return fmt.Errorf("store uploaded screenshot: %w", err)
		}
	}
	ch, err := s.recordUpload(ctx, userID, bookmarkID, stored, storageLimit(limits))
	if err != nil {
		s.removeStored(ctx, keys)
		return err
	}
	s.effects.finish(ctx, ch)
	return nil
}

// recordUpload checks an upload whose files are stored and records it.
func (s *Service) recordUpload(ctx context.Context, userID, bookmarkID string, stored storedUpload, limit int64) (*change, error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin upload: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := lockUser(ctx, tx, userID); err != nil {
		return nil, err
	}
	ch := &change{userID: userID}
	now := s.now()
	if err := removeGone(ctx, tx, ch, now); err != nil {
		return nil, err
	}
	usage, err := storageUsage(ctx, tx, userID)
	if err != nil {
		return nil, err
	}
	if !hasRoom(limit, usage, 0) {
		return nil, ErrQuotaExceeded
	}
	var url string
	err = tx.QueryRow(ctx, `
		SELECT b.url
		FROM bookmarks b
		JOIN collections c ON c.id = b.collection_id AND c.user_id = b.user_id
		JOIN workspaces w ON w.id = c.workspace_id AND w.user_id = c.user_id
		WHERE b.user_id = $1 AND b.id = $2
		  AND b.deleted_at IS NULL AND b.is_trashed = 0
		  AND c.deleted_at IS NULL AND c.is_deleted = 0 AND w.is_deleted = 0`,
		userID, bookmarkID).Scan(&url)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("load uploaded bookmark: %w", err)
	}
	granted, err := s.reserveAttempts(ctx, tx, userID, 1)
	if err != nil {
		return nil, err
	}
	if granted == 0 {
		return nil, ErrDailyLimit
	}
	replaced, err := dropUploads(ctx, tx, userID, []string{bookmarkID})
	if err != nil {
		return nil, err
	}
	ch.keys = append(ch.keys, replaced...)
	seq, err := ch.bumpSeq(ctx, tx)
	if err != nil {
		return nil, err
	}
	var generation int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO bookmark_snapshots (bookmark_id, user_id, url, status, generation, queued_at, enqueued_at, seq, updated_at)
		VALUES ($1, $2, $3, 'queued', nextval('snapshot_generation_seq'), $4, $4, $5, $4)
		ON CONFLICT (bookmark_id) DO UPDATE
		SET url = EXCLUDED.url,
		    status = CASE WHEN bookmark_snapshots.status = 'ready' THEN 'ready' ELSE 'queued' END,
		    generation = EXCLUDED.generation,
		    queued_at = EXCLUDED.queued_at,
		    enqueued_at = EXCLUDED.enqueued_at,
		    seq = EXCLUDED.seq,
		    updated_at = EXCLUDED.updated_at
		RETURNING generation`,
		bookmarkID, userID, url, millis(now), seq).Scan(&generation); err != nil {
		return nil, fmt.Errorf("queue browser capture of %s: %w", bookmarkID, err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO snapshot_uploads (bookmark_id, user_id, generation, page_url, captured_at,
		                              archive_id, archive_size, screenshot_id, screenshot_size, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		bookmarkID, userID, generation, stored.pageURL, stored.capturedAt,
		stored.archiveID, stored.archiveSize, stored.screenshotID, stored.screenshotSize, millis(now)); err != nil {
		return nil, fmt.Errorf("record browser capture of %s: %w", bookmarkID, err)
	}
	ch.jobs = append(ch.jobs, jobqueue.Job{
		Kind: jobqueue.KindUpload, UserID: userID, BookmarkID: bookmarkID, Generation: generation, StorageLimit: limit,
	})
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit upload: %w", err)
	}
	return ch, nil
}

// removeStored deletes the files of an upload that was not recorded. The
// daily garbage collection removes any that this misses.
func (s *Service) removeStored(ctx context.Context, keys []string) {
	ctx = context.WithoutCancel(ctx)
	for _, key := range keys {
		if err := s.effects.store.Delete(ctx, key); err != nil {
			log.Printf("snapshots: remove unrecorded upload file %s: %v", key, err)
		}
	}
}

// dropUploads deletes the waiting browser captures of bookmarkIDs and returns
// the storage keys of their files, which the caller deletes after committing.
func dropUploads(ctx context.Context, tx pgx.Tx, userID string, bookmarkIDs []string) ([]string, error) {
	rows, err := tx.Query(ctx, `
		DELETE FROM snapshot_uploads WHERE user_id = $1 AND bookmark_id = ANY($2)
		RETURNING archive_id, screenshot_id`, userID, bookmarkIDs)
	if err != nil {
		return nil, fmt.Errorf("delete waiting uploads: %w", err)
	}
	return uploadKeys(rows, userID)
}

// uploadKeys collects the storage keys of deleted snapshot_uploads rows
// (archive_id, screenshot_id); a capture without a screenshot has none.
func uploadKeys(rows pgx.Rows, userID string) ([]string, error) {
	defer rows.Close()
	var keys []string
	for rows.Next() {
		var archiveID, screenshotID string
		if err := rows.Scan(&archiveID, &screenshotID); err != nil {
			return nil, fmt.Errorf("read waiting upload: %w", err)
		}
		keys = append(keys, AssetKey(userID, archiveID))
		if screenshotID != "" {
			keys = append(keys, AssetKey(userID, screenshotID))
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read waiting uploads: %w", err)
	}
	return keys, nil
}
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/snapshots/ -run 'Upload|Source' -v
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/snapshots/ ./internal/handler/ ./jobqueue/...
gofmt -l db jobqueue internal/model internal/snapshots
```

Expected:
- The new tests pass: `TestUploadQueuesAJobAndKeepsTheFiles`, `TestUploadKeepsAReadySnapshotAndReplacesAWaitingUpload`, `TestUploadNeedsStorage`, `TestUploadOfABookmarkThatIsNotThere`, `TestUploadCountsAsAnAttempt`, `TestUploadRejectsWhatItCannotKeep`, and `TestRowsCarryTheSource`.
- C2-2's tests in those packages still pass, including `TestSnapshotSchemaMigrationRunsTwice`.
- `gofmt` prints nothing.

- [ ] **Step 7: Commit**

```bash
git add db/schema.pg.sql jobqueue/jobqueue.go internal/model/model.go internal/snapshots/snapshots.go \
  internal/snapshots/rows.go internal/snapshots/uploads.go internal/snapshots/uploads_test.go
git commit -m "feat(snapshots): store browser captures and queue them for the worker

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- db/schema.pg.sql jobqueue/jobqueue.go \
  internal/model/model.go internal/snapshots/snapshots.go internal/snapshots/rows.go \
  internal/snapshots/uploads.go internal/snapshots/uploads_test.go
```

---

### Task 3: Cleaning up waiting uploads

**Files:**
- Modify: `internal/snapshots/snapshots.go` (`deleteSnapshots`), `internal/snapshots/scheduler.go` (`expireUser`, `requeueStuck`, `CollectGarbage`), `internal/snapshots/uploads.go` (append)
- Test: `internal/snapshots/upload_cleanup_test.go` (new)

**Interfaces:**
- Consumes: Task 2's `dropUploads`, `uploadKeys`, `env.uploadOne`, `env.uploadRow`, `browserUpload`; C2-2's `Service.Delete`, `RemoveGone`, `Tick`, `CollectGarbage`, and `Service.now`.
- Produces:
  - `deleteSnapshots` also drops the bookmarks' waiting uploads and their files, and resets `source` to `'server'`. That covers deleting a snapshot, a URL change, and permanent deletion.
  - `dropStaleUploads(ctx, tx, userID) ([]string, error)`, which `expireUser` calls after a 24-hour expiry.
  - `requeueStuck` enqueues a waiting upload again as a `KindUpload` job.
  - `CollectGarbage` keeps the files of waiting uploads.

- [ ] **Step 1: Write the failing tests**

Create `internal/snapshots/upload_cleanup_test.go`:

```go
package snapshots

import (
	"testing"
	"time"
)

func TestDeletingASnapshotDropsItsWaitingUpload(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	e.uploadOne("bm-1", browserUpload(t))
	row, _ := e.uploadRow("bm-1")

	if err := e.service.Delete(t.Context(), e.userID, "bm-1"); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, ok := e.uploadRow("bm-1"); ok || e.fileExists(row.archiveID) || e.fileExists(row.screenshotID) {
		t.Fatal("deleting the snapshot must drop the waiting upload and its files")
	}
}

func TestAURLChangeDropsAWaitingUpload(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	e.uploadOne("bm-1", browserUpload(t))
	row, _ := e.uploadRow("bm-1")
	e.exec(`UPDATE bookmarks SET url = 'https://moved.example.com' WHERE id = 'bm-1'`)

	if err := e.service.RemoveGone(t.Context(), e.userID); err != nil {
		t.Fatalf("RemoveGone: %v", err)
	}
	if state := e.snapshot("bm-1"); state.status != StatusDeleted {
		t.Fatalf("snapshot = %+v", state)
	}
	if _, ok := e.uploadRow("bm-1"); ok || e.fileExists(row.archiveID) {
		t.Fatal("a URL change must drop the capture of the old page")
	}
}

func TestAnUploadThatWaitedADayExpires(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	e.uploadOne("bm-1", browserUpload(t))
	row, _ := e.uploadRow("bm-1")
	e.service.now = func() time.Time { return time.Now().Add(25 * time.Hour) }

	if err := e.service.Tick(t.Context()); err != nil {
		t.Fatalf("Tick: %v", err)
	}
	if state := e.snapshot("bm-1"); state.status != StatusFailed || state.failureReason != "timeout" || state.pending {
		t.Fatalf("snapshot = %+v", state)
	}
	if _, ok := e.uploadRow("bm-1"); ok || e.fileExists(row.archiveID) || e.fileExists(row.screenshotID) {
		t.Fatal("an expired upload must be dropped with its files")
	}
}

func TestAWaitingUploadIsEnqueuedAgainAsAnUpload(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	job := e.uploadOne("bm-1", browserUpload(t))
	e.service.now = func() time.Time { return time.Now().Add(16 * time.Minute) }

	if err := e.service.Tick(t.Context()); err != nil {
		t.Fatalf("Tick: %v", err)
	}
	if again := e.queue.take(); len(again) != 1 || again[0] != job {
		t.Fatalf("enqueued %+v, want the same upload job %+v", again, job)
	}
}

func TestGarbageCollectionKeepsTheFilesOfWaitingUploads(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	e.uploadOne("bm-1", browserUpload(t))
	row, _ := e.uploadRow("bm-1")
	e.service.now = func() time.Time { return time.Now().Add(2 * time.Hour) }

	if err := e.service.CollectGarbage(t.Context()); err != nil {
		t.Fatalf("CollectGarbage: %v", err)
	}
	if !e.fileExists(row.archiveID) || !e.fileExists(row.screenshotID) {
		t.Fatal("garbage collection deleted the files of a waiting upload")
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/snapshots/ -run 'WaitingUpload|URLChangeDrops|WaitedADay|EnqueuedAgainAsAnUpload|KeepsTheFilesOfWaitingUploads'
```

Expected: all five tests fail:
- after `Delete`, `RemoveGone`, and the expiry, the upload row is still there;
- the re-enqueued job has `Kind` `capture`;
- the garbage collection deletes the uploaded files.

- [ ] **Step 3: Drop waiting uploads with their snapshot**

In `internal/snapshots/snapshots.go`:

Replace:

```go
		SET status = 'deleted', kind = '', captured_at = NULL, http_status = 0, final_url = '',
```

with:

```go
		SET status = 'deleted', kind = '', source = 'server', captured_at = NULL, http_status = 0, final_url = '',
```

Replace:

```go
	keys := make([]string, len(assetIDs))
	for i, id := range assetIDs {
		keys[i] = AssetKey(userID, id)
	}
	return keys, nil
}
```

with:

```go
	keys := make([]string, len(assetIDs))
	for i, id := range assetIDs {
		keys[i] = AssetKey(userID, id)
	}
	uploads, err := dropUploads(ctx, tx, userID, bookmarkIDs)
	if err != nil {
		return nil, err
	}
	return append(keys, uploads...), nil
}
```

Also update the function's comment. Replace:

```go
// deleteSnapshots marks the user's snapshots of bookmarkIDs as deleted and
// removes their asset rows. It returns the storage keys of the removed files,
// which the caller deletes after committing.
```

with:

```go
// deleteSnapshots marks the user's snapshots of bookmarkIDs as deleted and
// removes their asset rows and waiting browser captures. It returns the
// storage keys of the removed files, which the caller deletes after
// committing.
```

- [ ] **Step 4: Drop uploads whose job expired**

Append to the end of `internal/snapshots/uploads.go`:

```go
// dropStaleUploads deletes the user's waiting browser captures that no
// snapshot waits for any more, such as after their job expired, and returns
// the storage keys of their files.
func dropStaleUploads(ctx context.Context, tx pgx.Tx, userID string) ([]string, error) {
	rows, err := tx.Query(ctx, `
		DELETE FROM snapshot_uploads u
		WHERE u.user_id = $1 AND NOT EXISTS (
			SELECT 1 FROM bookmark_snapshots s
			WHERE s.bookmark_id = u.bookmark_id AND s.generation = u.generation AND s.queued_at IS NOT NULL)
		RETURNING u.archive_id, u.screenshot_id`, userID)
	if err != nil {
		return nil, fmt.Errorf("delete stale uploads: %w", err)
	}
	return uploadKeys(rows, userID)
}
```

In `internal/snapshots/scheduler.go`:

Replace:

```go
		    archive_error = 'timeout', archive_queued_at = NULL, archive_enqueued_at = NULL, seq = $4, updated_at = $3
		WHERE user_id = $1 AND archive_queued_at < $2`, userID, cutoff, now, seq); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
```

with:

```go
		    archive_error = 'timeout', archive_queued_at = NULL, archive_enqueued_at = NULL, seq = $4, updated_at = $3
		WHERE user_id = $1 AND archive_queued_at < $2`, userID, cutoff, now, seq); err != nil {
		return err
	}
	stale, err := dropStaleUploads(ctx, tx, userID)
	if err != nil {
		return err
	}
	ch.keys = append(ch.keys, stale...)
	if err := tx.Commit(ctx); err != nil {
		return err
	}
```

- [ ] **Step 5: Enqueue waiting uploads again as uploads**

In `internal/snapshots/scheduler.go`:

Replace:

```go
	rows, err := s.db.Query(ctx, `
		SELECT user_id, bookmark_id, 'capture', generation FROM bookmark_snapshots
		WHERE queued_at IS NOT NULL AND enqueued_at < $1
```

with:

```go
	// A snapshot waiting for a browser capture of its generation gets the
	// upload job back; any other waiting snapshot a capture job.
	rows, err := s.db.Query(ctx, `
		SELECT s.user_id, s.bookmark_id,
		       CASE WHEN EXISTS (SELECT 1 FROM snapshot_uploads u
		                         WHERE u.bookmark_id = s.bookmark_id AND u.generation = s.generation)
		            THEN 'upload' ELSE 'capture' END,
		       s.generation
		FROM bookmark_snapshots s
		WHERE s.queued_at IS NOT NULL AND s.enqueued_at < $1
```

The rest of the query (`UNION ALL` with the archives, and `LIMIT $2`) and the `enqueued_at` update stay as they are: an upload job updates `enqueued_at` by `generation`, like a capture job.

- [ ] **Step 6: Keep the files of waiting uploads**

In `internal/snapshots/scheduler.go`:

Replace:

```go
		known, err := queryStrings(ctx, s.db, `SELECT id FROM snapshot_assets WHERE id = ANY($1)`, ids)
```

with:

```go
		// The files of browser captures that wait for the worker are referenced too.
		known, err := queryStrings(ctx, s.db, `
			SELECT id FROM snapshot_assets WHERE id = ANY($1)
			UNION SELECT archive_id FROM snapshot_uploads WHERE archive_id = ANY($1)
			UNION SELECT screenshot_id FROM snapshot_uploads WHERE screenshot_id = ANY($1)`, ids)
```

- [ ] **Step 7: Run the tests to verify they pass**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/snapshots/ -v -run 'WaitingUpload|URLChangeDrops|WaitedADay|EnqueuedAgainAsAnUpload|KeepsTheFilesOfWaitingUploads'
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/snapshots/
gofmt -l internal/snapshots
```

Expected:
- The five new tests pass: `TestDeletingASnapshotDropsItsWaitingUpload`, `TestAURLChangeDropsAWaitingUpload`, `TestAnUploadThatWaitedADayExpires`, `TestAWaitingUploadIsEnqueuedAgainAsAnUpload`, and `TestGarbageCollectionKeepsTheFilesOfWaitingUploads`.
- The whole package passes, including C2-2's `TestTickExpiresJobsAfterADay`, `TestTickEnqueuesJobsWithoutResultAgain`, and `TestCollectGarbageRemovesOldUnreferencedFiles`.
- `gofmt` prints nothing.

- [ ] **Step 8: Commit**

```bash
git add internal/snapshots/snapshots.go internal/snapshots/scheduler.go internal/snapshots/uploads.go \
  internal/snapshots/upload_cleanup_test.go
git commit -m "feat(snapshots): clean up browser captures that no snapshot waits for

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- internal/snapshots/snapshots.go \
  internal/snapshots/scheduler.go internal/snapshots/uploads.go internal/snapshots/upload_cleanup_test.go
```

---

### Task 4: The worker saves browser captures

**Files:**
- Modify: `internal/snapshots/worker.go`, `internal/snapshots/worker_test.go`
- Create: `internal/snapshots/upload_worker.go`
- Test: `internal/snapshots/upload_worker_test.go` (new)

**Interfaces:**
- Consumes: Task 1's `FromPage`; Task 2's `storedUpload`, `dropUploads`, and test helpers; C2-1's `NormalizeScreenshot` and `ReasonFetchError`; C2-2's worker internals listed in the Global Constraints.
- Produces:
  - `snapshots.Capturer` gains `FromPage(ctx, page []byte, pageURL string) (*capture.Result, error)`, which `*capture.Capturer` implements.
  - `Worker.Handle` runs `KindUpload` jobs.
  - `applyCapture` records `source = 'server'`.
  - `finishJob`'s update function also receives the transaction's `*change`, so it can delete files after the commit.

- [ ] **Step 1: Write the failing tests**

The tests cover:
- a browser capture saved with its reader version, cover, normalized screenshot, and the uploaded page as the archive;
- replacement of an existing snapshot and its archive;
- automatic captures, in every order, never replacing a browser capture, and no automatic trigger afterwards;
- a manual update replacing a browser capture;
- `storage_full`, a missing page file, and a stale upload job.

Create `internal/snapshots/upload_worker_test.go`:

```go
package snapshots

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/jpeg"
	"testing"

	"github.com/TabSlate-dev/TabSlate-server/internal/snapshots/capture"
	"github.com/TabSlate-dev/TabSlate-server/jobqueue"
)

// uploadResult is what the capture package derives from an uploaded page.
func uploadResult() *capture.Result {
	return &capture.Result{
		Kind: capture.KindPage, FinalURL: "https://one.example.com/private",
		Title: "Private page", Excerpt: "Only for you",
		Reader: &capture.File{Data: []byte("<p>Only for you</p>"), ContentType: "text/html; charset=utf-8"},
		Cover:  &capture.File{Data: []byte("cover"), ContentType: "image/jpeg"},
	}
}

// storedImageSize decodes the size of a stored JPEG.
func (e *env) storedImageSize(assetID string) image.Point {
	e.t.Helper()
	file, err := e.store.Open(e.t.Context(), AssetKey(e.userID, assetID), 0)
	if err != nil {
		e.t.Fatalf("open %s: %v", assetID, err)
	}
	defer file.Close()
	config, err := jpeg.DecodeConfig(file)
	if err != nil {
		e.t.Fatalf("decode %s: %v", assetID, err)
	}
	return image.Pt(config.Width, config.Height)
}

func TestWorkerSavesABrowserCapture(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	upload := browserUpload(t)
	job := e.uploadOne("bm-1", upload)
	row, _ := e.uploadRow("bm-1")
	updates := e.subscribe()

	if err := e.worker(&fakeCapturer{result: uploadResult()}).Handle(t.Context(), job, false); err != nil {
		t.Fatalf("Handle: %v", err)
	}
	state := e.snapshot("bm-1")
	if state.status != StatusReady || state.pending || state.archiveStatus != "ready" || state.seq != expectBroadcast(t, updates) {
		t.Fatalf("snapshot = %+v", state)
	}
	assets := e.assetTypes("bm-1")
	if len(assets) != 4 || assets[AssetArchive] != row.archiveID || assets[AssetScreenshot] == row.screenshotID {
		t.Fatalf("assets = %v, want the uploaded page as the archive and a new screenshot", assets)
	}
	if size := e.storedImageSize(assets[AssetScreenshot]); size != image.Pt(1280, 800) {
		t.Fatalf("screenshot = %v, want the server's 1280x800 viewport", size)
	}
	if e.fileExists(row.screenshotID) {
		t.Fatal("the uploaded screenshot must give way to its normalized copy")
	}
	if _, ok := e.uploadRow("bm-1"); ok {
		t.Fatal("the waiting upload must be gone")
	}
	rows, err := e.service.Rows(t.Context(), e.userID, 0)
	if err != nil || len(rows) != 1 {
		t.Fatalf("rows = %+v, %v", rows, err)
	}
	if got := rows[0]; got.Source != SourceBrowser || got.Kind != "page" || got.Title != "Private page" ||
		got.CapturedAt == nil || *got.CapturedAt != upload.CapturedAt || got.ArchiveAt == nil || got.ArchiveURL == "" {
		t.Fatalf("row = %+v", got)
	}
	if e.text.texts["bm-1"] != "Only for you" {
		t.Fatalf("indexed text = %q", e.text.texts["bm-1"])
	}
}

func TestABrowserCaptureReplacesTheSnapshotAndItsArchive(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	old := e.addReadySnapshot("bm-1", "https://one.example.com", map[string]int{AssetReader: 10, AssetScreenshot: 10, AssetArchive: 10})
	job := e.uploadOne("bm-1", browserUpload(t))

	if err := e.worker(&fakeCapturer{result: uploadResult()}).Handle(t.Context(), job, false); err != nil {
		t.Fatalf("Handle: %v", err)
	}
	for assetType, id := range old {
		if e.fileExists(id) {
			t.Errorf("the old %s file was kept", assetType)
		}
	}
	rows, err := e.service.Rows(t.Context(), e.userID, 0)
	if err != nil || len(rows) != 1 || rows[0].Source != SourceBrowser {
		t.Fatalf("rows = %+v, %v", rows, err)
	}
}

// uploadingCapturer uploads a browser capture while the server's capture runs.
type uploadingCapturer struct {
	env    *env
	upload Upload
	calls  int
}

func (u *uploadingCapturer) Capture(ctx context.Context, _ string) (*capture.Result, error) {
	u.calls++
	if err := u.env.service.Upload(ctx, u.env.userID, "bm-1", u.upload); err != nil {
		u.env.t.Errorf("Upload: %v", err)
	}
	return pageResult(10), nil
}

func (u *uploadingCapturer) Archive(context.Context, string) (*capture.ArchiveResult, error) {
	return nil, errors.New("unused")
}

func (u *uploadingCapturer) FromPage(context.Context, []byte, string) (*capture.Result, error) {
	return nil, errors.New("unused")
}

func TestAutomaticCapturesNeverReplaceABrowserCapture(t *testing.T) {
	for _, order := range []string{"upload first", "automatic first", "upload during the automatic capture"} {
		t.Run(order, func(t *testing.T) {
			e := newEnv(t, -1)
			e.addBookmark("bm-1", "https://one.example.com")
			e.service.AfterBookmarkWrites(t.Context(), e.userID, []string{"bm-1"})
			automatic := e.queue.take()
			if len(automatic) != 1 || automatic[0].Kind != jobqueue.KindCapture {
				t.Fatalf("automatic jobs = %+v, want one capture", automatic)
			}
			browser := &fakeCapturer{result: uploadResult()}
			server := &fakeCapturer{result: pageResult(10)}

			switch order {
			case "upload first", "automatic first":
				upload := e.uploadOne("bm-1", browserUpload(t))
				runs := []func() error{
					func() error { return e.worker(browser).Handle(t.Context(), upload, false) },
					func() error { return e.worker(server).Handle(t.Context(), automatic[0], false) },
				}
				if order == "automatic first" {
					runs[0], runs[1] = runs[1], runs[0]
				}
				for _, run := range runs {
					if err := run(); err != nil {
						t.Fatalf("Handle: %v", err)
					}
				}
				if server.calls != 0 {
					t.Fatalf("the automatic capture ran %d times, want it dropped", server.calls)
				}
			case "upload during the automatic capture":
				uploading := &uploadingCapturer{env: e, upload: browserUpload(t)}
				if err := e.worker(uploading).Handle(t.Context(), automatic[0], false); err != nil {
					t.Fatalf("Handle of the automatic capture: %v", err)
				}
				if uploading.calls != 1 || len(e.assetTypes("bm-1")) != 0 {
					t.Fatal("the automatic capture must run and then be dropped before saving")
				}
				uploads := e.queue.take()
				if len(uploads) != 1 {
					t.Fatalf("queued %+v, want the upload job", uploads)
				}
				if err := e.worker(browser).Handle(t.Context(), uploads[0], false); err != nil {
					t.Fatalf("Handle of the upload: %v", err)
				}
			}

			rows, err := e.service.Rows(t.Context(), e.userID, 0)
			if err != nil || len(rows) != 1 || rows[0].Source != SourceBrowser || rows[0].Status != StatusReady {
				t.Fatalf("rows = %+v, %v; want the browser capture", rows, err)
			}
			e.service.AfterBookmarkWrites(t.Context(), e.userID, []string{"bm-1"})
			if jobs := e.queue.take(); len(jobs) != 0 {
				t.Fatalf("an automatic trigger queued %+v for a bookmark with a browser capture", jobs)
			}
		})
	}
}

func TestAManualUpdateReplacesABrowserCapture(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	job := e.uploadOne("bm-1", browserUpload(t))
	if err := e.worker(&fakeCapturer{result: uploadResult()}).Handle(t.Context(), job, false); err != nil {
		t.Fatalf("Handle of the upload: %v", err)
	}

	update := e.queueOne("bm-1")
	if err := e.worker(&fakeCapturer{result: pageResult(10)}).Handle(t.Context(), update, false); err != nil {
		t.Fatalf("Handle of the update: %v", err)
	}
	rows, err := e.service.Rows(t.Context(), e.userID, 0)
	if err != nil || len(rows) != 1 || rows[0].Source != SourceServer || rows[0].Title != "Final title" {
		t.Fatalf("rows = %+v, %v; want the server's capture", rows, err)
	}
}

func TestABrowserCaptureThatDoesNotFitFails(t *testing.T) {
	e := newEnv(t, 1)
	e.addBookmark("bm-1", "https://one.example.com")
	upload := browserUpload(t)
	upload.Archive = bytes.Repeat([]byte("a"), 3<<19) // 1.5 MiB on a 1 MiB plan
	job := e.uploadOne("bm-1", upload)

	if err := e.worker(&fakeCapturer{result: uploadResult()}).Handle(t.Context(), job, false); err != nil {
		t.Fatalf("Handle: %v", err)
	}
	if state := e.snapshot("bm-1"); state.status != StatusFailed || state.failureReason != ReasonStorageFull || state.pending {
		t.Fatalf("snapshot = %+v", state)
	}
	if _, ok := e.uploadRow("bm-1"); ok {
		t.Fatal("the waiting upload must be gone")
	}
	if n := countFiles(t, e); n != 0 {
		t.Fatalf("%d files left behind", n)
	}
}

func TestABrowserCaptureWhosePageIsMissingFails(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	job := e.uploadOne("bm-1", browserUpload(t))
	row, _ := e.uploadRow("bm-1")
	if err := e.store.Delete(t.Context(), AssetKey(e.userID, row.archiveID)); err != nil {
		t.Fatalf("Delete: %v", err)
	}

	if err := e.worker(&fakeCapturer{result: uploadResult()}).Handle(t.Context(), job, false); err != nil {
		t.Fatalf("Handle: %v", err)
	}
	if state := e.snapshot("bm-1"); state.status != StatusFailed || state.failureReason != "fetch_error" {
		t.Fatalf("snapshot = %+v", state)
	}
	if _, ok := e.uploadRow("bm-1"); ok || e.fileExists(row.screenshotID) {
		t.Fatal("the failed upload must be dropped with its files")
	}
}

func TestAStaleUploadJobIsDropped(t *testing.T) {
	e := newEnv(t, -1)
	e.addBookmark("bm-1", "https://one.example.com")
	first := e.uploadOne("bm-1", browserUpload(t))
	second := e.uploadOne("bm-1", browserUpload(t))
	capturer := &fakeCapturer{result: uploadResult()}

	if err := e.worker(capturer).Handle(t.Context(), first, false); err != nil {
		t.Fatalf("Handle of the superseded job: %v", err)
	}
	if capturer.calls != 0 || len(e.assetTypes("bm-1")) != 0 {
		t.Fatal("a superseded upload job must not run")
	}
	if err := e.worker(capturer).Handle(t.Context(), second, false); err != nil {
		t.Fatalf("Handle: %v", err)
	}
	if capturer.calls != 1 || len(e.assetTypes("bm-1")) != 4 {
		t.Fatalf("calls = %d, assets = %v; want the current upload saved", capturer.calls, e.assetTypes("bm-1"))
	}
}
```

The fakes in C2-2's tests must implement the new interface method.

In `internal/snapshots/worker_test.go`:

Replace:

```go
func (f *fakeCapturer) Archive(context.Context, string) (*capture.ArchiveResult, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	return f.archive, f.err
}
```

with:

```go
func (f *fakeCapturer) Archive(context.Context, string) (*capture.ArchiveResult, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	return f.archive, f.err
}

func (f *fakeCapturer) FromPage(context.Context, []byte, string) (*capture.Result, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	return f.result, f.err
}
```

Replace:

```go
func (d *deletingCapturer) Archive(context.Context, string) (*capture.ArchiveResult, error) {
	return nil, errors.New("unused")
}
```

with:

```go
func (d *deletingCapturer) Archive(context.Context, string) (*capture.ArchiveResult, error) {
	return nil, errors.New("unused")
}

func (d *deletingCapturer) FromPage(context.Context, []byte, string) (*capture.Result, error) {
	return nil, errors.New("unused")
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/snapshots/ -run 'BrowserCapture|ManualUpdate|StaleUploadJob'
```

Expected: the tests compile and fail, because `Handle` drops `KindUpload` jobs as an unknown kind. For example, `TestWorkerSavesABrowserCapture` fails with `snapshot = {status:queued …}`.

- [ ] **Step 3: Teach the worker about uploads**

In `internal/snapshots/worker.go`:

Replace:

```go
// Capturer takes snapshots; *capture.Capturer implements it.
type Capturer interface {
	Capture(ctx context.Context, rawURL string) (*capture.Result, error)
	Archive(ctx context.Context, rawURL string) (*capture.ArchiveResult, error)
}
```

with:

```go
// Capturer takes snapshots; *capture.Capturer implements it.
type Capturer interface {
	Capture(ctx context.Context, rawURL string) (*capture.Result, error)
	Archive(ctx context.Context, rawURL string) (*capture.ArchiveResult, error)
	// FromPage builds a snapshot from a page the user's browser captured.
	FromPage(ctx context.Context, page []byte, pageURL string) (*capture.Result, error)
}
```

Replace:

```go
	case jobqueue.KindArchive:
		return w.archive(ctx, job, lastAttempt)
	default:
```

with:

```go
	case jobqueue.KindArchive:
		return w.archive(ctx, job, lastAttempt)
	case jobqueue.KindUpload:
		return w.upload(ctx, job, lastAttempt)
	default:
```

A server capture that replaces a browser capture (a manual update) records its own source. Replace:

```go
		SET status = 'ready', kind = $2, captured_at = $3, http_status = $4, final_url = $5, title = $6,
```

with:

```go
		SET status = 'ready', kind = $2, source = 'server', captured_at = $3, http_status = $4, final_url = $5, title = $6,
```

`finishJob`'s update function also gets the transaction's change, so a failed upload can delete its files after the commit. Replace:

```go
// finishJob runs update in a transaction if the job is still current.
func (w *Worker) finishJob(ctx context.Context, job jobqueue.Job, pendingSQL string, update func(tx pgx.Tx, seq, now int64) error) error {
```

with:

```go
// finishJob runs update in a transaction if the job is still current. update
// may add files to ch, which are deleted after the commit.
func (w *Worker) finishJob(ctx context.Context, job jobqueue.Job, pendingSQL string, update func(tx pgx.Tx, ch *change, seq, now int64) error) error {
```

Replace:

```go
	if err := update(tx, seq, millis(w.now())); err != nil {
```

with:

```go
	if err := update(tx, ch, seq, millis(w.now())); err != nil {
```

Replace:

```go
	return w.finishJob(ctx, job, pendingCaptureSQL, func(tx pgx.Tx, seq, now int64) error {
```

with:

```go
	return w.finishJob(ctx, job, pendingCaptureSQL, func(tx pgx.Tx, _ *change, seq, now int64) error {
```

Replace:

```go
	return w.finishJob(ctx, job, pendingArchiveSQL, func(tx pgx.Tx, seq, now int64) error {
```

with:

```go
	return w.finishJob(ctx, job, pendingArchiveSQL, func(tx pgx.Tx, _ *change, seq, now int64) error {
```

- [ ] **Step 4: Write the upload job**

How an upload job runs:
- **Checking.** It runs only while it is current: the snapshot waits for its generation, the upload belongs to that generation, and the bookmark still exists with the same URL. It checks again under the user's lock before saving.
- **Building.** It reads the uploaded page and lets `FromPage` derive the reader version and cover. It normalizes the uploaded screenshot like a server screenshot; one that does not decode is left out.
- **Saving.**
  - It writes the reader version, cover, and screenshot first.
  - In one transaction it replaces all five asset types. The uploaded page becomes the `archive` asset under its upload ID, so it is not copied.
  - It then deletes the upload row and updates the snapshot: `ready`, `kind = 'page'`, `source = 'browser'`, the capture time, and a ready archive, with no failure and no queued archive.
  - After the commit it deletes the replaced files and the raw screenshot.
- **Failing.** When the files do not fit, or the page file is missing, the job records the failure (a ready snapshot stays ready), drops the upload, and deletes its files. A storage error while reading the page is retried until the last attempt.

Create `internal/snapshots/upload_worker.go`:

```go
package snapshots

import (
	"context"
	"errors"
	"fmt"
	"io"

	"github.com/TabSlate-dev/TabSlate-server/internal/blobstore"
	"github.com/TabSlate-dev/TabSlate-server/internal/snapshots/capture"
	"github.com/TabSlate-dev/TabSlate-server/jobqueue"
	"github.com/jackc/pgx/v5"
)

// uploadedPageType is the content type of an uploaded page, which becomes
// the full-page archive.
const uploadedPageType = "text/html; charset=utf-8"

// uploadJobFrom matches an upload job that is still current: the snapshot
// waits for its generation, the upload belongs to that generation, and the
// bookmark still exists with the same URL.
const uploadJobFrom = `
	FROM bookmark_snapshots s
	JOIN snapshot_uploads u ON u.bookmark_id = s.bookmark_id AND u.generation = s.generation
	JOIN bookmarks b ON b.id = s.bookmark_id
	WHERE s.bookmark_id = $1 AND s.user_id = $2 AND s.generation = $3 AND s.queued_at IS NOT NULL
	  AND b.is_trashed < 2 AND b.url = s.url`

// pendingUploadSQL reads the URL of a current upload job, like
// pendingCaptureSQL, so pendingURL and finishJob can use it.
const pendingUploadSQL = `SELECT s.url ` + uploadJobFrom

// loadUploadSQL reads the waiting capture of a current upload job.
const loadUploadSQL = `
	SELECT u.page_url, u.captured_at, u.archive_id, u.archive_size, u.screenshot_id, u.screenshot_size ` + uploadJobFrom

// loadUpload returns the waiting capture of a current upload job, or nil
// when the job is stale.
func loadUpload(ctx context.Context, q querier, job jobqueue.Job) (*storedUpload, error) {
	var stored storedUpload
	err := q.QueryRow(ctx, loadUploadSQL, job.BookmarkID, job.UserID, job.Generation).Scan(
		&stored.pageURL, &stored.capturedAt, &stored.archiveID, &stored.archiveSize, &stored.screenshotID, &stored.screenshotSize)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load upload %s: %w", job.Key(), err)
	}
	return &stored, nil
}

// upload turns a browser capture into the bookmark's snapshot.
func (w *Worker) upload(ctx context.Context, job jobqueue.Job, lastAttempt bool) error {
	stored, err := loadUpload(ctx, w.db, job)
	if err != nil || stored == nil {
		return err
	}
	page, err := w.readStored(ctx, job.UserID, stored.archiveID, stored.archiveSize)
	if err != nil {
		if errors.Is(err, blobstore.ErrNotFound) || lastAttempt {
			return w.recordUploadFailure(ctx, job, string(capture.ReasonFetchError))
		}
		return err
	}
	result, err := w.capturer.FromPage(ctx, page, stored.pageURL)
	if err != nil {
		return w.recordUploadFailure(ctx, job, string(asFailure(err).Reason))
	}
	result.Screenshot = nil
	if stored.screenshotID != "" {
		// A screenshot that cannot be read or decoded leaves the snapshot without one.
		if shot, err := w.readStored(ctx, job.UserID, stored.screenshotID, stored.screenshotSize); err == nil {
			if normalized, err := capture.NormalizeScreenshot(shot); err == nil {
				result.Screenshot = &capture.File{Data: normalized, ContentType: "image/jpeg"}
			}
		}
	}
	return w.saveUpload(ctx, job, stored, page, result)
}

func (w *Worker) readStored(ctx context.Context, userID, assetID string, size int64) ([]byte, error) {
	file, err := w.store.Open(ctx, AssetKey(userID, assetID), size)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	return io.ReadAll(file)
}

func (w *Worker) saveUpload(ctx context.Context, job jobqueue.Job, stored *storedUpload, page []byte, result *capture.Result) error {
	var written []newAsset
	for _, item := range []newAsset{
		{assetType: AssetReader, file: result.Reader},
		{assetType: AssetScreenshot, file: result.Screenshot},
		{assetType: AssetCover, file: result.Cover},
	} {
		if item.file != nil {
			written = append(written, item)
		}
	}
	if err := w.putFiles(ctx, job.UserID, written); err != nil {
		return err
	}
	// The uploaded page becomes the full-page archive where it is stored.
	archive := newAsset{id: stored.archiveID, assetType: AssetArchive, file: &capture.File{Data: page, ContentType: uploadedPageType}}
	assets := append(append([]newAsset{}, written...), archive)

	tx, err := w.db.Begin(ctx)
	if err != nil {
		w.removeFiles(ctx, job.UserID, written)
		return fmt.Errorf("begin save: %w", err)
	}
	defer tx.Rollback(ctx)
	saved, err := w.applyUpload(ctx, tx, job, stored, result, assets)
	if err == nil && saved != nil {
		err = tx.Commit(ctx)
	}
	if err != nil || saved == nil {
		_ = tx.Rollback(ctx)
		w.removeFiles(ctx, job.UserID, written)
		if errors.Is(err, errStorageFull) {
			return w.recordUploadFailure(ctx, job, ReasonStorageFull)
		}
		return err
	}
	w.effects.finish(ctx, saved)
	if w.text != nil {
		if result.Reader != nil {
			w.text.UpsertSnapshotText(job.BookmarkID, job.UserID, ReaderText(result.Reader.Data))
		} else {
			w.text.DeleteSnapshotTexts([]string{job.BookmarkID})
		}
	}
	return nil
}

// applyUpload records a browser capture in tx. It returns nil, nil for a job
// that is no longer current.
func (w *Worker) applyUpload(ctx context.Context, tx pgx.Tx, job jobqueue.Job, stored *storedUpload, result *capture.Result, assets []newAsset) (*change, error) {
	if err := lockUser(ctx, tx, job.UserID); err != nil {
		return nil, err
	}
	if _, ok, err := pendingURL(ctx, tx, pendingUploadSQL, job); err != nil || !ok {
		return nil, err
	}
	ch := &change{userID: job.UserID}
	now := millis(w.now())
	types := []string{AssetReader, AssetScreenshot, AssetCover, AssetFile, AssetArchive}
	fits, err := replaceAssets(ctx, tx, ch, job, types, assets, now)
	if err != nil {
		return nil, err
	}
	if !fits {
		return nil, errStorageFull
	}
	keys, err := dropUploads(ctx, tx, job.UserID, []string{job.BookmarkID})
	if err != nil {
		return nil, err
	}
	// The uploaded page is the archive asset now; only the raw screenshot goes.
	archiveKey := AssetKey(job.UserID, stored.archiveID)
	for _, key := range keys {
		if key != archiveKey {
			ch.keys = append(ch.keys, key)
		}
	}
	seq, err := ch.bumpSeq(ctx, tx)
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE bookmark_snapshots
		SET status = 'ready', kind = 'page', source = 'browser', captured_at = $2, http_status = 0, final_url = $3,
		    title = $4, excerpt = $5, failure_reason = '', failure_status = 0, failed_at = NULL,
		    archive_status = 'ready', archive_at = $2, archive_error = '', archive_queued_at = NULL,
		    archive_enqueued_at = NULL, queued_at = NULL, enqueued_at = NULL, seq = $6, updated_at = $7
		WHERE bookmark_id = $1`,
		job.BookmarkID, stored.capturedAt, result.FinalURL,
		truncateRunes(result.Title, maxTitleRunes), truncateRunes(result.Excerpt, maxExcerptRunes), seq, now); err != nil {
		return nil, fmt.Errorf("save browser capture: %w", err)
	}
	return ch, nil
}

// recordUploadFailure ends an upload job without a new snapshot: a ready
// snapshot stays ready and records the failure. The upload and its files go.
func (w *Worker) recordUploadFailure(ctx context.Context, job jobqueue.Job, reason string) error {
	return w.finishJob(ctx, job, pendingUploadSQL, func(tx pgx.Tx, ch *change, seq, now int64) error {
		if _, err := tx.Exec(ctx, `
			UPDATE bookmark_snapshots
			SET status = CASE WHEN status = 'ready' THEN 'ready' ELSE 'failed' END,
			    failure_reason = $2, failure_status = 0, failed_at = $3, queued_at = NULL, enqueued_at = NULL,
			    seq = $4, updated_at = $3
			WHERE bookmark_id = $1`, job.BookmarkID, reason, now, seq); err != nil {
			return err
		}
		keys, err := dropUploads(ctx, tx, job.UserID, []string{job.BookmarkID})
		ch.keys = append(ch.keys, keys...)
		return err
	})
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/snapshots/ -v -run 'BrowserCapture|ManualUpdate|StaleUploadJob'
GOTOOLCHAIN=local go test -p 1 -count=1 -race ./internal/snapshots/...
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./internal/snapshots/...
gofmt -l internal/snapshots
```

Expected:
- The new tests pass: `TestWorkerSavesABrowserCapture`, `TestABrowserCaptureReplacesTheSnapshotAndItsArchive`, `TestAutomaticCapturesNeverReplaceABrowserCapture` (with its three subtests), `TestAManualUpdateReplacesABrowserCapture`, `TestABrowserCaptureThatDoesNotFitFails`, `TestABrowserCaptureWhosePageIsMissingFails`, and `TestAStaleUploadJobIsDropped`.
- The whole package passes with `-race`, including C2-2's worker tests.
- The build passes: `app.RunFetcher` passes a `*capture.Capturer`, which now has `FromPage`.
- `vet` passes and `gofmt` prints nothing.

- [ ] **Step 6: Commit**

```bash
git add internal/snapshots/worker.go internal/snapshots/worker_test.go internal/snapshots/upload_worker.go \
  internal/snapshots/upload_worker_test.go
git commit -m "feat(snapshots): turn browser captures into snapshots in the worker

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- internal/snapshots/worker.go \
  internal/snapshots/worker_test.go internal/snapshots/upload_worker.go internal/snapshots/upload_worker_test.go
```

---

### Task 5: The upload endpoint

**Files:**
- Create: `internal/handler/snapshot_upload.go`
- Modify: `internal/middleware/bodysize.go`, `app/server.go`
- Test: `internal/handler/snapshot_upload_test.go`, `internal/middleware/bodysize_test.go` (both new)

**Interfaces:**
- Consumes: Task 2's `Service.Upload`, `Upload`, the limits, and `ErrInvalidUpload`; C2-2's `SnapshotHandler`, `configured`, `respondSnapshotError`, and the handler test helpers.
- Produces:
  - `POST /snapshots/:bookmarkId/upload` (verified users, the snapshot rate limit). Multipart parts:
    - `archive`: `text/html`, at most 20 MiB, required;
    - `screenshot`: `image/jpeg`, at most 2 MiB, optional;
    - `url`: the page's address;
    - `captured_at`: Unix milliseconds.
  - Answers:
    - `202 {"queued": true}`;
    - `400` with `code: invalid_upload`;
    - `413` with `code: too_large`;
    - `404`, `403 quota_exceeded`, `429 daily_limit`;
    - `503` while snapshots are off.
  - `handler.SnapshotUploadPath` and `handler.MaxSnapshotUploadBody`.
  - `middleware.MaxBodySizeByRoute(n int64, routes map[string]int64)`, which replaces `MaxBodySize`.

- [ ] **Step 1: Write the failing tests**

Create `internal/middleware/bodysize_test.go`:

```go
package middleware

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestMaxBodySizeByRoute(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(MaxBodySizeByRoute(8, map[string]int64{"/big/:id": 32}))
	read := func(c *gin.Context) {
		if _, err := io.ReadAll(c.Request.Body); err != nil {
			c.Status(http.StatusRequestEntityTooLarge)
			return
		}
		c.Status(http.StatusOK)
	}
	router.POST("/small", read)
	router.POST("/big/:id", read)

	for _, tc := range []struct {
		path string
		size int
		want int
	}{
		{"/small", 8, http.StatusOK},
		{"/small", 9, http.StatusRequestEntityTooLarge},
		{"/big/1", 32, http.StatusOK},
		{"/big/1", 33, http.StatusRequestEntityTooLarge},
	} {
		recorder := httptest.NewRecorder()
		router.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(strings.Repeat("x", tc.size))))
		if recorder.Code != tc.want {
			t.Errorf("%d bytes to %s answered %d, want %d", tc.size, tc.path, recorder.Code, tc.want)
		}
	}
}
```

Create `internal/handler/snapshot_upload_test.go`:

```go
package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"strings"
	"testing"

	"github.com/TabSlate-dev/TabSlate-server/internal/middleware"
	"github.com/TabSlate-dev/TabSlate-server/internal/snapshots"
	"github.com/TabSlate-dev/TabSlate-server/jobqueue"
	"github.com/gin-gonic/gin"
)

// uploadForm is the multipart body of a browser capture; nil and empty parts are left out.
type uploadForm struct {
	archive        []byte
	archiveType    string
	screenshot     []byte
	screenshotType string
	url            string
	capturedAt     string
}

func validUploadForm() uploadForm {
	return uploadForm{
		archive:        []byte("<!doctype html><html><body><p>Signed-in page</p></body></html>"),
		archiveType:    "text/html; charset=utf-8",
		screenshot:     []byte{0xff, 0xd8, 0xff, 0xd9},
		screenshotType: "image/jpeg",
		url:            "https://upload.example.com/private",
		capturedAt:     "1790000000000",
	}
}

func (form uploadForm) body(t *testing.T) (*bytes.Buffer, string) {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	addFile := func(field, filename, contentType string, data []byte) {
		header := textproto.MIMEHeader{}
		header.Set("Content-Disposition", fmt.Sprintf(`form-data; name=%q; filename=%q`, field, filename))
		header.Set("Content-Type", contentType)
		part, err := writer.CreatePart(header)
		if err != nil {
			t.Fatalf("create %s part: %v", field, err)
		}
		if _, err := part.Write(data); err != nil {
			t.Fatalf("write %s part: %v", field, err)
		}
	}
	if form.archive != nil {
		addFile("archive", "page.html", form.archiveType, form.archive)
	}
	if form.screenshot != nil {
		addFile("screenshot", "screenshot.jpg", form.screenshotType, form.screenshot)
	}
	for _, field := range [][2]string{{"url", form.url}, {"captured_at", form.capturedAt}} {
		if field[1] == "" {
			continue
		}
		if err := writer.WriteField(field[0], field[1]); err != nil {
			t.Fatalf("write %s: %v", field[0], err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close form: %v", err)
	}
	return &body, writer.FormDataContentType()
}

// upload sends a browser capture of bookmarkID as the test user. A limit
// above zero caps the body the way the server's body size middleware does.
func (st *snapshotTest) upload(bookmarkID string, form uploadForm, limit int64) *httptest.ResponseRecorder {
	st.t.Helper()
	body, contentType := form.body(st.t)
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ginContext, _ := gin.CreateTestContext(recorder)
	ginContext.Request = httptest.NewRequest(http.MethodPost, "/snapshots/"+bookmarkID+"/upload", body)
	ginContext.Request.Header.Set("Content-Type", contentType)
	if limit > 0 {
		ginContext.Request.Body = http.MaxBytesReader(recorder, ginContext.Request.Body, limit)
	}
	ginContext.Set(middleware.UserIDKey, st.userID)
	ginContext.Params = gin.Params{bookmarkParam(bookmarkID)}
	st.handler.Upload(ginContext)
	ginContext.Writer.WriteHeaderNow()
	return recorder
}

func errorCode(t *testing.T, recorder *httptest.ResponseRecorder) string {
	t.Helper()
	var body struct {
		Code string `json:"code"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode error body %q: %v", recorder.Body.String(), err)
	}
	return body.Code
}

func TestSnapshotUploadQueuesTheCapture(t *testing.T) {
	st := newSnapshotTest(t, -1)
	st.addBookmark("upload-bookmark", "https://upload.example.com")

	recorder := st.upload("upload-bookmark", validUploadForm(), 0)

	if recorder.Code != http.StatusAccepted || !strings.Contains(recorder.Body.String(), `"queued":true`) {
		t.Fatalf("status = %d body=%s, want 202", recorder.Code, recorder.Body.String())
	}
	if len(st.queue.jobs) != 1 || st.queue.jobs[0].Kind != jobqueue.KindUpload || st.queue.jobs[0].BookmarkID != "upload-bookmark" {
		t.Fatalf("jobs = %+v, want one upload job", st.queue.jobs)
	}
	var pageURL string
	var capturedAt, archiveSize int64
	if err := st.db.QueryRow(t.Context(),
		`SELECT page_url, captured_at, archive_size FROM snapshot_uploads WHERE bookmark_id = 'upload-bookmark'`,
	).Scan(&pageURL, &capturedAt, &archiveSize); err != nil {
		t.Fatalf("read upload: %v", err)
	}
	if pageURL != "https://upload.example.com/private" || capturedAt != 1_790_000_000_000 ||
		archiveSize != int64(len(validUploadForm().archive)) {
		t.Fatalf("upload = %s %d %d", pageURL, capturedAt, archiveSize)
	}
}

func TestSnapshotUploadRefusesBadForms(t *testing.T) {
	st := newSnapshotTest(t, -1)
	st.addBookmark("upload-bookmark", "https://upload.example.com")
	noArchive := validUploadForm()
	noArchive.archive = nil
	notHTML := validUploadForm()
	notHTML.archiveType = "application/octet-stream"
	notJPEG := validUploadForm()
	notJPEG.screenshotType = "image/png"
	notHTTP := validUploadForm()
	notHTTP.url = "javascript:alert(1)"
	badTime := validUploadForm()
	badTime.capturedAt = "yesterday"

	for name, form := range map[string]uploadForm{
		"no archive": noArchive, "archive not HTML": notHTML, "screenshot not JPEG": notJPEG,
		"page URL not http": notHTTP, "capture time not a number": badTime,
	} {
		recorder := st.upload("upload-bookmark", form, 0)
		if recorder.Code != http.StatusBadRequest || errorCode(t, recorder) != "invalid_upload" {
			t.Errorf("%s: status = %d body=%s, want 400 invalid_upload", name, recorder.Code, recorder.Body.String())
		}
	}
	recorder := st.call(st.handler.Upload, http.MethodPost, "/snapshots/upload-bookmark/upload",
		`{"archive": "<html></html>"}`, bookmarkParam("upload-bookmark"))
	if recorder.Code != http.StatusBadRequest {
		t.Errorf("a JSON body answered %d, want 400", recorder.Code)
	}
	if len(st.queue.jobs) != 0 {
		t.Fatalf("jobs = %+v, want none", st.queue.jobs)
	}
}

func TestSnapshotUploadTooLarge(t *testing.T) {
	st := newSnapshotTest(t, -1)
	st.addBookmark("upload-bookmark", "https://upload.example.com")
	big := validUploadForm()
	big.archive = bytes.Repeat([]byte("a"), snapshots.MaxUploadArchiveBytes+1)

	if recorder := st.upload("upload-bookmark", big, 0); recorder.Code != http.StatusRequestEntityTooLarge || errorCode(t, recorder) != "too_large" {
		t.Errorf("an archive over 20 MB answered %d %s, want 413 too_large", recorder.Code, recorder.Body.String())
	}
	if recorder := st.upload("upload-bookmark", validUploadForm(), 64); recorder.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("a body cut off by the size limit answered %d, want 413", recorder.Code)
	}
}

func TestSnapshotUploadWhenStorageIsFull(t *testing.T) {
	st := newSnapshotTest(t, 0)
	st.addBookmark("upload-bookmark", "https://upload.example.com")

	recorder := st.upload("upload-bookmark", validUploadForm(), 0)

	if recorder.Code != http.StatusForbidden || errorCode(t, recorder) != "quota_exceeded" {
		t.Fatalf("status = %d body=%s, want 403 quota_exceeded", recorder.Code, recorder.Body.String())
	}
}

func TestSnapshotUploadOfAMissingBookmark(t *testing.T) {
	st := newSnapshotTest(t, -1)

	if recorder := st.upload("missing-bookmark", validUploadForm(), 0); recorder.Code != http.StatusNotFound {
		t.Fatalf("status = %d body=%s, want 404", recorder.Code, recorder.Body.String())
	}
}

func TestSnapshotUploadWithoutSnapshots(t *testing.T) {
	recorder := httptest.NewRecorder()
	ginContext, _ := gin.CreateTestContext(recorder)
	ginContext.Request = httptest.NewRequest(http.MethodPost, "/snapshots/x/upload", nil)
	NewSnapshotHandler(nil).Upload(ginContext)
	ginContext.Writer.WriteHeaderNow()
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", recorder.Code)
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -count=1 ./internal/middleware/ -run MaxBodySizeByRoute
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/handler/ -run SnapshotUpload
```

Expected: both builds fail, with `undefined: MaxBodySizeByRoute` and `st.handler.Upload undefined (type *SnapshotHandler has no field or method Upload)`.

- [ ] **Step 3: Give the upload route its own body limit**

`MaxBodySize` was only used for the global cap in `app/server.go`, so it is replaced.

Replace the whole of `internal/middleware/bodysize.go` with:

```go
package middleware

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// MaxBodySizeByRoute caps the request body at n bytes, or, for a route
// pattern listed in routes (such as "/snapshots/:bookmarkId/upload"), at
// the size given there. Handlers that read past the limit get an error from
// the body reader instead of allocating unbounded memory. A route further
// down the chain may wrap the body again with a smaller limit, but never a
// larger one.
func MaxBodySizeByRoute(n int64, routes map[string]int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		limit := n
		if routeLimit, ok := routes[c.FullPath()]; ok {
			limit = routeLimit
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, limit)
		c.Next()
	}
}
```

Gin finds the route before it runs the global middleware, so `c.FullPath()` already holds the route pattern there; unknown paths get the default.

- [ ] **Step 4: Write the handler**

How the handler reads an upload:
- It extends its read deadline to 5 minutes first, because the server's `ReadTimeout` is 30 seconds. A test recorder does not support this, and the error is ignored.
- It streams the multipart parts, reads each with its own limit, and checks the content types.
- A body that runs past the route's cap, or a part over its limit, answers `413 too_large`. Any other form error answers `400 invalid_upload`.
- The service's errors keep C2-2's answers.

Create `internal/handler/snapshot_upload.go`:

```go
package handler

import (
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/TabSlate-dev/TabSlate-server/internal/middleware"
	"github.com/TabSlate-dev/TabSlate-server/internal/snapshots"
	"github.com/gin-gonic/gin"
)

// SnapshotUploadPath is the route of browser capture uploads. app gives it a
// larger body limit than the other routes.
const SnapshotUploadPath = "/snapshots/:bookmarkId/upload"

// MaxSnapshotUploadBody bounds an upload's body: the page, the screenshot,
// and room for the form's other fields and boundaries.
const MaxSnapshotUploadBody = snapshots.MaxUploadArchiveBytes + snapshots.MaxUploadScreenshotBytes + 64<<10

const (
	// snapshotUploadReadTimeout replaces the server's 30-second read timeout
	// for uploads, so a 20 MB page can arrive over a slow connection.
	snapshotUploadReadTimeout = 5 * time.Minute
	// maxUploadFieldBytes bounds the url and captured_at fields.
	maxUploadFieldBytes = 8 << 10
)

var errUploadTooLarge = errors.New("the browser capture is too large")

// POST /snapshots/:bookmarkId/upload  multipart: archive (text/html),
// screenshot (image/jpeg, optional), url, captured_at (Unix milliseconds).
func (h *SnapshotHandler) Upload(c *gin.Context) {
	if !h.configured(c) {
		return
	}
	// Recorders in tests do not support read deadlines; real connections do.
	_ = http.NewResponseController(c.Writer).SetReadDeadline(time.Now().Add(snapshotUploadReadTimeout))
	upload, err := readSnapshotUpload(c.Request)
	if errors.Is(err, errUploadTooLarge) {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": err.Error(), "code": "too_large"})
		return
	}
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error(), "code": "invalid_upload"})
		return
	}
	if err := h.snapshots.Upload(c.Request.Context(), middleware.UserID(c), c.Param("bookmarkId"), *upload); err != nil {
		if errors.Is(err, snapshots.ErrInvalidUpload) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "the browser capture cannot be kept", "code": "invalid_upload"})
			return
		}
		respondSnapshotError(c, "upload", err)
		return
	}
	c.JSON(http.StatusAccepted, gin.H{"queued": true})
}

// readSnapshotUpload reads the multipart form of a browser capture.
func readSnapshotUpload(r *http.Request) (*snapshots.Upload, error) {
	reader, err := r.MultipartReader()
	if err != nil {
		return nil, errors.New("the body must be multipart/form-data")
	}
	upload := &snapshots.Upload{}
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, uploadReadError(err)
		}
		err = readUploadPart(part, upload)
		part.Close()
		if err != nil {
			return nil, uploadReadError(err)
		}
	}
	if len(upload.Archive) == 0 {
		return nil, errors.New("archive is required")
	}
	return upload, nil
}

// readUploadPart reads one part into upload; parts it does not know are skipped.
func readUploadPart(part *multipart.Part, upload *snapshots.Upload) error {
	var err error
	switch part.FormName() {
	case "archive":
		if partMediaType(part) != "text/html" {
			return errors.New("archive must be text/html")
		}
		upload.Archive, err = readLimitedPart(part, snapshots.MaxUploadArchiveBytes)
	case "screenshot":
		if partMediaType(part) != "image/jpeg" {
			return errors.New("screenshot must be image/jpeg")
		}
		upload.Screenshot, err = readLimitedPart(part, snapshots.MaxUploadScreenshotBytes)
	case "url":
		var value []byte
		value, err = readLimitedPart(part, maxUploadFieldBytes)
		upload.PageURL = strings.TrimSpace(string(value))
	case "captured_at":
		var value []byte
		if value, err = readLimitedPart(part, maxUploadFieldBytes); err == nil {
			if upload.CapturedAt, err = strconv.ParseInt(strings.TrimSpace(string(value)), 10, 64); err != nil {
				return errors.New("captured_at must be Unix milliseconds")
			}
		}
	default:
		_, err = io.Copy(io.Discard, part)
	}
	return err
}

func partMediaType(part *multipart.Part) string {
	mediaType, _, err := mime.ParseMediaType(part.Header.Get("Content-Type"))
	if err != nil {
		return ""
	}
	return mediaType
}

// readLimitedPart reads at most limit bytes, failing with errUploadTooLarge when there are more.
func readLimitedPart(part *multipart.Part, limit int64) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(part, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errUploadTooLarge
	}
	return data, nil
}

// uploadReadError reports a body cut off by the size limit as too large.
func uploadReadError(err error) error {
	var maxBytes *http.MaxBytesError
	if errors.As(err, &maxBytes) || errors.Is(err, errUploadTooLarge) {
		return errUploadTooLarge
	}
	return err
}
```

- [ ] **Step 5: Wire the route and the body limit**

In `app/server.go`:

Replace:

```go
	// Default cap for every request body; routes that need something
	// tighter (sync push, preferences) wrap the body reader again with a
	// smaller limit further down the chain.
	r.Use(middleware.MaxBodySize(1 << 20))
```

with:

```go
	// Default cap for every request body; routes that need something
	// tighter (sync push, preferences) wrap the body reader again with a
	// smaller limit further down the chain. Browser capture uploads carry
	// whole pages, so their route gets its own, larger cap.
	r.Use(middleware.MaxBodySizeByRoute(1<<20, map[string]int64{
		handler.SnapshotUploadPath: handler.MaxSnapshotUploadBody,
	}))
```

Replace:

```go
			verified.POST("/snapshots/:bookmarkId/archive", snapshotLimit, snapH.RequestArchive)
```

with:

```go
			verified.POST("/snapshots/:bookmarkId/archive", snapshotLimit, snapH.RequestArchive)
			verified.POST(handler.SnapshotUploadPath, snapshotLimit, snapH.Upload)
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -count=1 ./internal/middleware/ -v -run MaxBodySizeByRoute
GOTOOLCHAIN=local go test -p 1 -count=1 ./internal/handler/ -v -run SnapshotUpload
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./app/ ./internal/handler/ ./internal/middleware/
gofmt -l app internal/handler internal/middleware
```

Expected:
- `TestMaxBodySizeByRoute` passes.
- These pass: `TestSnapshotUploadQueuesTheCapture`, `TestSnapshotUploadRefusesBadForms`, `TestSnapshotUploadTooLarge`, `TestSnapshotUploadWhenStorageIsFull`, `TestSnapshotUploadOfAMissingBookmark`, and `TestSnapshotUploadWithoutSnapshots`.
- The build and `vet` pass.
- `gofmt -l` lists none of the lines this task changed. Some files predate gofmt (C2-2 noted this); if one is listed, run `gofmt -d` on it, check that the reported lines are not yours, and leave them.

- [ ] **Step 7: Commit**

```bash
git add internal/middleware/bodysize.go internal/middleware/bodysize_test.go internal/handler/snapshot_upload.go \
  internal/handler/snapshot_upload_test.go app/server.go
git commit -m "feat(snapshots): accept browser captures at POST /snapshots/:bookmarkId/upload

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- internal/middleware/bodysize.go \
  internal/middleware/bodysize_test.go internal/handler/snapshot_upload.go internal/handler/snapshot_upload_test.go \
  app/server.go
```

---

### Task 6: Server documentation and full verification

**Files:**
- Modify: `README.md`, `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:** none.

- [ ] **Step 1: Update README.md**

In the "Web snapshots" section that C2-2 added:

Replace:

```markdown
**Privacy.** The server fetches bookmarked pages from its own IP address, for new bookmarks and gradually for existing ones. Each user can turn automatic snapshots off in the extension's settings; snapshots they request themselves keep working. obscura runs on its own Docker network, which reaches the internet but not the API, Redis, or the database.
```

with:

```markdown
**Privacy.** The server fetches bookmarked pages from its own IP address, for new bookmarks and gradually for existing ones. Each user can turn automatic snapshots off in the extension's settings; snapshots they request themselves keep working. obscura runs on its own Docker network, which reaches the internet but not the API, Redis, or the database.

**Browser captures.** Pages the server cannot fetch, such as sign-in pages and paywalls, can be captured in the user's own browser instead: when the user checks "Snapshot this page as I see it" in the extension's popup, or turns on "Always snapshot from the page" in its settings. The extension uploads the page (at most 20 MB) and a screenshot to this server only, through `POST /snapshots/:bookmarkId/upload`. A capture can contain anything the user saw, including signed-in content. It is stored like the user's other snapshots and counts against their snapshot storage. Automatic captures never replace it; the user's own "Update snapshot" does.
```

- [ ] **Step 2: Update CLAUDE.md**

Replace:

```markdown
| POST/DELETE | `/snapshots/:bookmarkId/archive` 🔒 | 保存 / 删除完整存档 |
```

with:

```markdown
| POST/DELETE | `/snapshots/:bookmarkId/archive` 🔒 | 保存 / 删除完整存档 |
| POST | `/snapshots/:bookmarkId/upload` 🔒 | 上传浏览器抓取（multipart：`archive` text/html ≤ 20 MiB、`screenshot` image/jpeg ≤ 2 MiB 可选、`url`、`captured_at`）；202 后由 Worker 生成快照 |
```

Replace:

```markdown
| `internal/middleware` | 内部 | Bearer JWT 验证中间件；`RateLimitByIP(limiter, limit, window)` 接受 `ratelimit.Limiter` 接口 |
```

with:

```markdown
| `internal/middleware` | 内部 | Bearer JWT 验证中间件；`RateLimitByIP(limiter, limit, window)` 接受 `ratelimit.Limiter` 接口；`MaxBodySizeByRoute`：全局请求体上限 1 MiB，按路由模式放宽（快照上传路由约 22 MiB） |
```

In the `internal/snapshots` row that C2-2 added, replace:

```markdown
网页快照服务：`Service`（API 侧：手动请求、新书签与回填触发、删除、设置、同步行与签名 URL、URL 密钥轮换检查、5 分钟调度、每日垃圾回收）与 `Worker`（cmd/fetcher 侧：执行抓取、在锁内复核配额、替换文件、记录失败）；不含计费逻辑 |
```

with:

```markdown
网页快照服务：`Service`（API 侧：手动请求、新书签与回填触发、浏览器抓取上传（`Upload`）、删除、设置、同步行与签名 URL、URL 密钥轮换检查、5 分钟调度、每日垃圾回收）与 `Worker`（cmd/fetcher 侧：执行抓取、处理浏览器抓取（`KindUpload`）、在锁内复核配额、替换文件、记录失败）；不含计费逻辑 |
```

- [ ] **Step 3: Update ARCHITECTURE.md**

In the "网页快照（C2）" section that C2-2 added:

Replace:

```markdown
- **文件 URL**：`Signer` 以 `SNAPSHOT_URL_SECRET` 做 HMAC，
```

with:

```markdown
- **浏览器抓取**：
    - `POST /snapshots/:bookmarkId/upload`（multipart，网页 ≤ 20 MiB、截图 ≤ 2 MiB 可选）先把文件写入存储，再在事务内按手动请求的顺序检查（失效快照、存储空间、书签、每日次数），在 `snapshot_uploads` 记一行、给快照分配新 generation，并入队 `KindUpload`。
    - 全局 1 MiB 请求体上限对该路由放宽（`middleware.MaxBodySizeByRoute`），handler 把读超时延长到 5 分钟。
    - 新 generation 让已排队的抓取任务失效，所以自动抓取无论先后完成都不会覆盖浏览器抓取；自动触发只处理没有快照行的书签；手动「更新快照」照常替换它并记 `source = 'server'`。
    - Worker 用 `capture.FromPage` 从上传的网页生成阅读版与封面，截图经 `NormalizeScreenshot` 处理，上传的网页原地成为完整存档（不复制）；快照行记 `source = 'browser'` 并取消排队中的服务端存档。
    - 删除快照、URL 变化、永久删除（`deleteSnapshots`）与 24 小时过期（`dropStaleUploads`）都会删掉等待中的上传及其文件；调度器把等待中的上传以 `KindUpload` 重新入队；垃圾回收把 `snapshot_uploads` 引用的文件视为在用。
- **文件 URL**：`Signer` 以 `SNAPSHOT_URL_SECRET` 做 HMAC，
```

Replace:

```markdown
        ├── internal/middleware  Auth JWT + IP 速率限制
```

with:

```markdown
        ├── internal/middleware  Auth JWT + IP 速率限制 + 按路由的请求体上限
```

- [ ] **Step 4: Run the full verification**

```bash
export TEST_DATABASE_URL='postgres://postgres:c22test@127.0.0.1:55433/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go build ./...
GOTOOLCHAIN=local go vet ./...
env -u TEST_DATABASE_URL GOTOOLCHAIN=local go test -count=1 ./...
GOTOOLCHAIN=local go test -p 1 -count=1 ./...
GOTOOLCHAIN=local go test -p 1 -count=1 -race ./internal/snapshots/... ./internal/handler/ ./internal/middleware/
git diff --stat go.mod go.sum
grep -n "^go \|^toolchain" go.mod
```

Expected:
- Build and vet pass.
- The run without a database passes, with the database tests skipping, as in CI.
- The run with the database passes, and so does the race run.
- `git diff --stat go.mod go.sum` prints nothing; `go.mod` shows `go 1.25.0` and no `toolchain` line.

- [ ] **Step 5: Check TabSlate Cloud, if C2-3 is done**

Cloud compiles this checkout through its `replace` directive, and its Hatchet queue passes `KindUpload` jobs through unchanged. If `/Users/lieutenant/Documents/github/TabSlate-Cloud` is on `feat/web-snapshots` with C2-3 complete, check that it still builds:

```bash
cd /Users/lieutenant/Documents/github/TabSlate-Cloud
git branch --show-current
env | grep -c '^HATCHET_CLIENT_'
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./... && GOTOOLCHAIN=local go test ./...
cd /Users/lieutenant/Documents/github/TabSlate-server
```

Expected: the branch is `feat/web-snapshots`, the count is `0` (otherwise unset those variables without printing them), and all three commands pass. Change nothing in Cloud. If C2-3 is not done, skip this step and say so in the report.

- [ ] **Step 6: Commit**

```bash
git add README.md CLAUDE.md ARCHITECTURE.md
git commit -m "docs: document browser captures for web snapshots

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- README.md CLAUDE.md ARCHITECTURE.md
```

- [ ] **Step 7: Stop the test database**

```bash
docker stop tabslate-c22-test-pg
```

---

### Task 7: The upload endpoint, snapshot sources, and the pending-upload queue

This task and Tasks 8–13 are in `/Users/lieutenant/Documents/github/TabSlate`.

**Files:**
- Modify: `lib/api.ts`, `lib/snapshots.ts`, `lib/idb.ts`, `lib/messages.ts`, `store/snapshots-store.ts`, `test/helpers/snapshot-fixtures.ts`
- Create: `lib/snapshot-uploads.ts`
- Test: `test/snapshot-upload-api.test.ts`, `test/snapshot-uploads.test.ts` (both new)

**Interfaces:**
- Consumes: C2-4's `ServerSnapshot`, `SnapshotSettings`, `ApiError` with `code`, the `request()` helper, `Snapshot`, `fromServerSnapshot`, the fixtures, and `StoreName` with `"pending-snapshot-uploads"`.
- Produces:
  - In `lib/api.ts`:
    - `ServerSnapshot.source?: string`;
    - `SnapshotUpload {archive: Blob; screenshot: Blob | null; url: string; capturedAt: number}`;
    - `api.uploadSnapshot(baseUrl, accessToken, bookmarkId, upload): Promise<void>`, a multipart `POST /snapshots/:bookmarkId/upload`;
    - `request()` leaves the content type to a `FormData` body.
  - In `lib/snapshots.ts`: `SnapshotSource` (`"server" | "browser"`), `Snapshot.source`, and `SNAPSHOTS_SUPPORTED_KEY` (`"snapshots-supported"`), which the snapshots store now uses too.
  - `idbGetAllKeys(store): Promise<IDBValidKey[]>`.
  - `ExtensionMessage` gains `{ type: "SNAPSHOT_UPLOAD_QUEUED" }`.
  - In `lib/snapshot-uploads.ts`:
    - `PENDING_SNAPSHOT_MAX_AGE_MS` (7 days);
    - the types `PendingSnapshotUpload {bookmarkId; url; capturedAt; html: string; screenshot: ArrayBuffer | null}`, `PendingBookmarkState` (`"synced" | "local" | "gone"`), `PendingUploadDependencies {bookmarkState; upload; now}`, and `PendingUploadRun {uploaded: string[]; quotaExceeded: boolean}`;
    - `queueSnapshotUpload(pending)`, `notifySnapshotUploadQueued()`, `snapshotUploadOf(pending): SnapshotUpload`, and `uploadPendingSnapshots(dependencies): Promise<PendingUploadRun>`.
  - Fixtures: `makeServerSnapshot` and `makeSnapshot` carry `source: "server"`.

- [ ] **Step 1: Check the branch**

```bash
cd /Users/lieutenant/Documents/github/TabSlate
git branch --show-current
git status --short
```

Expected: `feat/web-snapshots` and no output from `git status --short`. Otherwise stop and ask the user.

- [ ] **Step 2: Write the failing tests**

Create `test/snapshot-upload-api.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test";
import { fromServerSnapshot } from "@/lib/snapshots";
import { makeServerSnapshot } from "./helpers/snapshot-fixtures";
import { importFresh } from "./helpers/module-replacer";

const { api } = await importFresh<typeof import("@/lib/api")>("lib/api.ts");

interface FetchCall {
  url: string;
  init?: RequestInit;
}

const calls: FetchCall[] = [];
const SERVER = "https://sync.example.test/";

beforeEach(() => {
  calls.length = 0;
  globalThis.fetch = mock(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ queued: true }), { status: 202, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
});

function sentForm(): FormData {
  const body = calls[0]?.init?.body;
  if (!(body instanceof FormData)) {
    throw new Error("the body is not form data");
  }
  return body;
}

describe("uploadSnapshot", () => {
  test("sends the capture as multipart form data, without the JSON content type", async () => {
    const archive = new Blob(["<html><body>Page</body></html>"], { type: "text/html;charset=utf-8" });
    const screenshot = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });

    await api.uploadSnapshot(SERVER, "token", "b 1", { archive, screenshot, url: "https://example.com/page", capturedAt: 1_790_000_000_000 });

    expect(calls[0]?.url).toBe("https://sync.example.test/snapshots/b%201/upload");
    expect(calls[0]?.init?.method).toBe("POST");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer token");
    expect(headers.has("Content-Type")).toBe(false);
    const form = sentForm();
    expect(form.get("url")).toBe("https://example.com/page");
    expect(form.get("captured_at")).toBe("1790000000000");
    const sentArchive = form.get("archive");
    const sentScreenshot = form.get("screenshot");
    if (!(sentArchive instanceof Blob) || !(sentScreenshot instanceof Blob)) {
      throw new Error("the files are missing");
    }
    expect(sentArchive.type).toBe("text/html;charset=utf-8");
    expect(await sentArchive.text()).toBe("<html><body>Page</body></html>");
    expect(sentScreenshot.type).toBe("image/jpeg");
  });

  test("leaves the screenshot out when there is none", async () => {
    const archive = new Blob(["<html></html>"], { type: "text/html;charset=utf-8" });
    await api.uploadSnapshot(SERVER, "token", "b1", { archive, screenshot: null, url: "https://example.com/", capturedAt: 1 });
    expect(sentForm().has("screenshot")).toBe(false);
  });

  test("other requests still send JSON", async () => {
    await api.updateSnapshotSettings(SERVER, "token", true);
    expect(new Headers(calls[0]?.init?.headers).get("Content-Type")).toBe("application/json");
  });
});

describe("snapshot sources", () => {
  test("a pulled row saved from the browser keeps its source; any other comes from the server", () => {
    expect(fromServerSnapshot(makeServerSnapshot("b1", { source: "browser" }))?.source).toBe("browser");
    expect(fromServerSnapshot(makeServerSnapshot("b2"))?.source).toBe("server");
    expect(fromServerSnapshot(makeServerSnapshot("b3", { source: undefined }))?.source).toBe("server");
  });
});
```

Create `test/snapshot-uploads.test.ts`. It replaces IndexedDB with a map and records the runtime messages:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { PendingBookmarkState, PendingSnapshotUpload } from "@/lib/snapshot-uploads";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

type UploadsModule = typeof import("@/lib/snapshot-uploads");

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const STORE = "pending-snapshot-uploads";
const NOW = Date.UTC(2026, 9, 24);
const DAY = 24 * 60 * 60 * 1000;
const tables = new Map<string, Map<IDBValidKey, unknown>>();
const sentMessages: unknown[] = [];
let uploads: UploadsModule;
let ApiError: typeof import("@/lib/api").ApiError;

function table(name: string): Map<IDBValidKey, unknown> {
  let records = tables.get(name);
  if (!records) {
    records = new Map();
    tables.set(name, records);
  }
  return records;
}

function pending(bookmarkId: string, overrides: Partial<PendingSnapshotUpload> = {}): PendingSnapshotUpload {
  return {
    bookmarkId,
    url: `https://example.com/${bookmarkId}`,
    capturedAt: NOW - 60_000,
    html: `<html><body>${bookmarkId}</body></html>`,
    screenshot: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer,
    ...overrides,
  };
}

/** The bookmarks whose captures still wait. */
function waiting(): string[] {
  return [...table(STORE).keys()].map(String).sort();
}

beforeAll(async () => {
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGet: async (store: string, key: IDBValidKey) => structuredClone(table(store).get(key)),
    idbPut: async (store: string, value: PendingSnapshotUpload) => {
      table(store).set(value.bookmarkId, structuredClone(value));
    },
    idbDelete: async (store: string, key: IDBValidKey) => {
      table(store).delete(key);
    },
    idbGetAllKeys: async (store: string) => [...table(store).keys()].map(String).sort(),
  });
  Reflect.set(globalThis, "chrome", {
    runtime: {
      sendMessage: async (message: unknown) => {
        sentMessages.push(message);
      },
    },
  });
  ({ ApiError } = await import("@/lib/api"));
  uploads = await importFresh<UploadsModule>("lib/snapshot-uploads.ts");
});

afterAll(() => {
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
});

beforeEach(() => {
  tables.clear();
  sentMessages.length = 0;
});

/** Runs the uploader with bookmarks in the given states; each upload answers with `answer`. */
async function run(
  states: Record<string, PendingBookmarkState>,
  answer: (upload: PendingSnapshotUpload) => Promise<void> = async () => {},
) {
  const upload = mock(answer);
  const result = await uploads.uploadPendingSnapshots({
    bookmarkState: async (bookmarkId) => states[bookmarkId] ?? "gone",
    upload,
    now: () => NOW,
  });
  return { result, upload };
}

describe("pending snapshot uploads", () => {
  test("a queued capture waits in IndexedDB, and open new tab pages hear about it", async () => {
    await uploads.queueSnapshotUpload(pending("b1"));
    uploads.notifySnapshotUploadQueued();
    expect(waiting()).toEqual(["b1"]);
    expect(sentMessages).toEqual([{ type: "SNAPSHOT_UPLOAD_QUEUED" }]);
  });

  test("waits while the bookmark has not reached the server", async () => {
    await uploads.queueSnapshotUpload(pending("b1"));
    const { result, upload } = await run({ b1: "local" });
    expect(upload).not.toHaveBeenCalled();
    expect(result.uploaded).toEqual([]);
    expect(waiting()).toEqual(["b1"]);
  });

  test("uploads the captures of synced bookmarks and deletes each one the server accepts", async () => {
    await uploads.queueSnapshotUpload(pending("b1"));
    await uploads.queueSnapshotUpload(pending("b2"));
    const { result, upload } = await run({ b1: "synced", b2: "synced" });
    expect(upload.mock.calls.map(([entry]: [PendingSnapshotUpload]) => entry.bookmarkId)).toEqual(["b1", "b2"]);
    expect(result.uploaded).toEqual(["b1", "b2"]);
    expect(waiting()).toEqual([]);
  });

  test("drops captures older than a week and captures of bookmarks that no longer exist", async () => {
    await uploads.queueSnapshotUpload(pending("old", { capturedAt: NOW - 8 * DAY }));
    await uploads.queueSnapshotUpload(pending("gone"));
    const { upload } = await run({ old: "synced" });
    expect(upload).not.toHaveBeenCalled();
    expect(waiting()).toEqual([]);
  });

  test("drops a capture the server refuses for good, and stops while the server cannot take one", async () => {
    for (const id of ["b1", "b2", "b3"]) {
      await uploads.queueSnapshotUpload(pending(id));
    }
    const { result, upload } = await run({ b1: "synced", b2: "synced", b3: "synced" }, async (entry) => {
      if (entry.bookmarkId === "b1") {
        throw new ApiError("the browser capture cannot be kept", 400, undefined, undefined, "invalid_upload");
      }
      throw new ApiError("snapshots are not configured", 503);
    });
    expect(upload).toHaveBeenCalledTimes(2);
    expect(result.uploaded).toEqual([]);
    expect(waiting()).toEqual(["b2", "b3"]);
  });

  test("full storage drops the capture, stops the run, and is reported", async () => {
    await uploads.queueSnapshotUpload(pending("b1"));
    await uploads.queueSnapshotUpload(pending("b2"));
    const { result, upload } = await run({ b1: "synced", b2: "synced" }, async () => {
      throw new ApiError("snapshot storage is full", 403, undefined, undefined, "quota_exceeded");
    });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(result.quotaExceeded).toBe(true);
    expect(waiting()).toEqual(["b2"]);
  });

  test("a network failure keeps the capture", async () => {
    await uploads.queueSnapshotUpload(pending("b1"));
    const { result } = await run({ b1: "synced" }, async () => {
      throw new ApiError("Network request failed", 0);
    });
    expect(result.uploaded).toEqual([]);
    expect(waiting()).toEqual(["b1"]);
  });

  test("turns a waiting capture into the files the endpoint takes", async () => {
    const upload = uploads.snapshotUploadOf(pending("b1"));
    expect(upload.url).toBe("https://example.com/b1");
    expect(upload.capturedAt).toBe(NOW - 60_000);
    expect(upload.archive.type).toBe("text/html;charset=utf-8");
    expect(await upload.archive.text()).toBe("<html><body>b1</body></html>");
    expect(upload.screenshot?.type).toBe("image/jpeg");
    expect(upload.screenshot?.size).toBe(4);
    expect(uploads.snapshotUploadOf(pending("b2", { screenshot: null })).screenshot).toBeNull();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
bun test test/snapshot-upload-api.test.ts test/snapshot-uploads.test.ts
```

Expected: both files fail. The first with `api.uploadSnapshot is not a function` and `expected "server" … received undefined`; the second fails to load with `Cannot find module '../../lib/snapshot-uploads.ts?fresh=…'`.

- [ ] **Step 4: Add the upload endpoint and the source**

In `lib/api.ts`:

Replace:

```ts
  pending: boolean;
  archive_pending: boolean;
  seq: number;
}

export interface SyncEntities {
```

with:

```ts
  pending: boolean;
  archive_pending: boolean;
  /** "server", or "browser" for a page the user's browser captured. Absent from servers before browser captures. */
  source?: string;
  seq: number;
}

export interface SyncEntities {
```

Replace:

```ts
export interface SnapshotSettings {
  auto: boolean;
}
```

with:

```ts
export interface SnapshotSettings {
  auto: boolean;
}

/** A page captured in the browser, as POST /snapshots/:bookmarkId/upload takes it. */
export interface SnapshotUpload {
  /** The page as one HTML file. */
  archive: Blob;
  /** A JPEG of the visible part of the tab. */
  screenshot: Blob | null;
  /** The page's address when it was captured. */
  url: string;
  /** Unix milliseconds. */
  capturedAt: number;
}
```

Replace:

```ts
    res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers as Record<string, string>),
      },
    });
```

with:

```ts
    res = await fetch(url, {
      ...options,
      headers: {
        // A FormData body brings its own multipart content type and boundary.
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(options.headers as Record<string, string>),
      },
    });
```

Replace:

```ts
  updateSnapshotSettings(baseUrl: string, accessToken: string, auto: boolean): Promise<SnapshotSettings> {
    return request<SnapshotSettings>(baseUrl, "/snapshots/settings", {
      method: "PUT",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ auto }),
    });
  },
```

with:

```ts
  updateSnapshotSettings(baseUrl: string, accessToken: string, auto: boolean): Promise<SnapshotSettings> {
    return request<SnapshotSettings>(baseUrl, "/snapshots/settings", {
      method: "PUT",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ auto }),
    });
  },

  /** Uploads a page captured in the browser; the server turns it into the bookmark's snapshot. */
  uploadSnapshot(baseUrl: string, accessToken: string, bookmarkId: string, upload: SnapshotUpload): Promise<void> {
    const form = new FormData();
    form.append("archive", upload.archive, "page.html");
    if (upload.screenshot) {
      form.append("screenshot", upload.screenshot, "screenshot.jpg");
    }
    form.append("url", upload.url);
    form.append("captured_at", String(upload.capturedAt));
    return request<void>(baseUrl, `/snapshots/${encodeURIComponent(bookmarkId)}/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
  },
```

In `lib/snapshots.ts`:

Replace:

```ts
export type SnapshotArchiveStatus = "" | "queued" | "ready" | "failed";
export type SnapshotView = "reader" | "screenshot" | "archive" | "file";
```

with:

```ts
export type SnapshotArchiveStatus = "" | "queued" | "ready" | "failed";
export type SnapshotView = "reader" | "screenshot" | "archive" | "file";
/** Who captured a snapshot: the server, or the user's browser (a page uploaded from the popup or the context menu). */
export type SnapshotSource = "server" | "browser";

/**
 * The kv entry where the new tab page remembers whether the server supports
 * snapshots. The popup and the background read it too, since they cannot
 * load the snapshots store.
 */
export const SNAPSHOTS_SUPPORTED_KEY = "snapshots-supported";
```

Replace:

```ts
  /** "" until a capture succeeds. */
  kind: SnapshotKind | "";
  capturedAt: number | null;
```

with:

```ts
  /** "" until a capture succeeds. */
  kind: SnapshotKind | "";
  source: SnapshotSource;
  capturedAt: number | null;
```

Replace:

```ts
    kind: isSnapshotKind(row.kind) ? row.kind : "",
    capturedAt: row.captured_at ?? null,
```

with:

```ts
    kind: isSnapshotKind(row.kind) ? row.kind : "",
    source: row.source === "browser" ? "browser" : "server",
    capturedAt: row.captured_at ?? null,
```

In `store/snapshots-store.ts`, use the shared key:

Replace:

```ts
import { fromServerSnapshot, type Snapshot } from "@/lib/snapshots";
```

with:

```ts
import { fromServerSnapshot, SNAPSHOTS_SUPPORTED_KEY, type Snapshot } from "@/lib/snapshots";
```

Replace:

```ts
/** The kv entry that remembers `capabilities.snapshots`, so entry points show before the first pull. */
const SUPPORTED_KEY = "snapshots-supported";
```

with:

```ts
/** The kv entry that remembers `capabilities.snapshots`, so entry points show before the first pull. */
const SUPPORTED_KEY = SNAPSHOTS_SUPPORTED_KEY;
```

In `test/helpers/snapshot-fixtures.ts`:

Replace:

```ts
    status: "ready",
    kind: "page",
    captured_at: Date.UTC(2026, 9, 1),
```

with:

```ts
    status: "ready",
    kind: "page",
    source: "server",
    captured_at: Date.UTC(2026, 9, 1),
```

Replace:

```ts
    status: "ready",
    kind: "page",
    capturedAt: Date.UTC(2026, 9, 1),
```

with:

```ts
    status: "ready",
    kind: "page",
    source: "server",
    capturedAt: Date.UTC(2026, 9, 1),
```

- [ ] **Step 5: Add the key listing and the message**

In `lib/idb.ts`:

Replace:

```ts
export async function idbCount(store: StoreName): Promise<number> {
```

with:

```ts
/** The keys of a store, without reading its records. */
export async function idbGetAllKeys(store: StoreName): Promise<IDBValidKey[]> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, "readonly").objectStore(store).getAllKeys();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbCount(store: StoreName): Promise<number> {
```

In `lib/messages.ts`:

Replace:

```ts
  | { type: "AUTH_LOGOUT" }
```

with:

```ts
  | { type: "AUTH_LOGOUT" }
  | { type: "SNAPSHOT_UPLOAD_QUEUED" }
```

- [ ] **Step 6: Write the queue and its uploader**

How the uploader works:
- It reads the queue's keys, then one capture at a time, since each can be 20 MB.
- It drops captures older than 7 days and captures of bookmarks that no longer exist, and skips those whose bookmark has not reached the server yet.
- It deletes a capture once the server accepts it, and also when the server refuses it for good (`400`, `404`, `413`).
- `403 quota_exceeded` drops the capture and stops the run; the caller shows the quota alert. Any other failure keeps the capture and stops the run.

Create `lib/snapshot-uploads.ts`:

```ts
import { ApiError, type SnapshotUpload } from "@/lib/api";
import { idbDelete, idbGet, idbGetAllKeys, idbPut } from "@/lib/idb";
import type { ExtensionMessage } from "@/lib/messages";

/** A capture that could not be uploaded within a week is dropped. */
export const PENDING_SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const STORE = "pending-snapshot-uploads";

/**
 * A page captured in the browser, kept in IndexedDB until its bookmark has
 * reached the server and the new tab page uploads it. It holds plain values,
 * which every browser can store.
 */
export interface PendingSnapshotUpload {
  bookmarkId: string;
  /** The page's address when it was captured. */
  url: string;
  /** Unix milliseconds. */
  capturedAt: number;
  /** The page as one HTML file, from SingleFile. */
  html: string;
  /** A JPEG of the visible part of the tab, or null when none could be taken. */
  screenshot: ArrayBuffer | null;
}

/** "synced" once the server has the bookmark, "local" while it waits for a push, "gone" when it no longer exists. */
export type PendingBookmarkState = "synced" | "local" | "gone";

export interface PendingUploadDependencies {
  bookmarkState: (bookmarkId: string) => Promise<PendingBookmarkState>;
  /** Uploads one capture; rejects with an ApiError when the server does not take it. */
  upload: (pending: PendingSnapshotUpload) => Promise<void>;
  now: () => number;
}

export interface PendingUploadRun {
  /** Bookmarks whose capture the server accepted. */
  uploaded: string[];
  /** The server refused a capture because the user's snapshot storage is full. */
  quotaExceeded: boolean;
}

type UploadFailure = "drop" | "quota" | "retry";

/** Keeps a capture until the new tab page uploads it. */
export async function queueSnapshotUpload(pending: PendingSnapshotUpload): Promise<void> {
  await idbPut(STORE, pending);
}

/** Tells open new tab pages that a capture is waiting, so they upload it now. */
export function notifySnapshotUploadQueued(): void {
  const message: ExtensionMessage = { type: "SNAPSHOT_UPLOAD_QUEUED" };
  chrome.runtime.sendMessage(message).catch(() => {});
}

/** The files of a waiting capture, as the upload endpoint takes them. */
export function snapshotUploadOf(pending: PendingSnapshotUpload): SnapshotUpload {
  return {
    archive: new Blob([pending.html], { type: "text/html;charset=utf-8" }),
    screenshot: pending.screenshot ? new Blob([pending.screenshot], { type: "image/jpeg" }) : null,
    url: pending.url,
    capturedAt: pending.capturedAt,
  };
}

/** What a refused upload means for its capture. */
function uploadFailure(error: unknown): UploadFailure {
  if (!(error instanceof ApiError)) {
    return "retry";
  }
  if (error.status === 403 && error.code === "quota_exceeded") {
    return "quota";
  }
  // The server will never take this capture: its files are invalid or too large, or the bookmark is gone.
  if (error.status === 400 || error.status === 404 || error.status === 413) {
    return "drop";
  }
  return "retry";
}

/**
 * Uploads the captures whose bookmark has reached the server, one at a time,
 * and deletes each one the server accepts or refuses for good. Captures older
 * than a week, and captures of bookmarks that no longer exist, are dropped.
 * The run stops at full storage and at a failure that may pass (the network,
 * a server error, a rate or daily limit), so pages are not sent to a server
 * that cannot take them now; a later run tries again.
 */
export async function uploadPendingSnapshots(dependencies: PendingUploadDependencies): Promise<PendingUploadRun> {
  const run: PendingUploadRun = { uploaded: [], quotaExceeded: false };
  // One capture in memory at a time: each can be 20 MB.
  for (const key of await idbGetAllKeys(STORE)) {
    const pending = await idbGet<PendingSnapshotUpload>(STORE, key);
    if (!pending) {
      continue;
    }
    if (dependencies.now() - pending.capturedAt > PENDING_SNAPSHOT_MAX_AGE_MS) {
      await idbDelete(STORE, key);
      continue;
    }
    const state = await dependencies.bookmarkState(pending.bookmarkId);
    if (state === "gone") {
      await idbDelete(STORE, key);
      continue;
    }
    if (state === "local") {
      continue;
    }
    try {
      await dependencies.upload(pending);
    } catch (error) {
      const failure = uploadFailure(error);
      if (failure === "retry") {
        break;
      }
      await idbDelete(STORE, key);
      if (failure === "quota") {
        run.quotaExceeded = true;
        break;
      }
      continue;
    }
    await idbDelete(STORE, key);
    run.uploaded.push(pending.bookmarkId);
  }
  return run;
}
```

- [ ] **Step 7: Run the tests to verify they pass**

```bash
bun test test/snapshot-upload-api.test.ts test/snapshot-uploads.test.ts
bun test test/snapshot-api.test.ts test/snapshots.test.ts test/snapshots-store.test.ts test/snapshot-viewer.test.tsx
bun run compile
```

Expected:
- The new files pass: 4 and 8 tests.
- C2-4's snapshot tests still pass. Their fixtures now carry `source: "server"`, and `fromServerSnapshot` adds the same source to rows without one, so comparisons between the two shapes still match.
- `compile` prints no errors.

- [ ] **Step 8: Commit**

```bash
git add lib/api.ts lib/snapshots.ts lib/idb.ts lib/messages.ts lib/snapshot-uploads.ts store/snapshots-store.ts \
  test/helpers/snapshot-fixtures.ts test/snapshot-upload-api.test.ts test/snapshot-uploads.test.ts
git commit -m "feat(snapshots): add the upload endpoint and the pending-upload queue

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/api.ts lib/snapshots.ts lib/idb.ts \
  lib/messages.ts lib/snapshot-uploads.ts store/snapshots-store.ts test/helpers/snapshot-fixtures.ts \
  test/snapshot-upload-api.test.ts test/snapshot-uploads.test.ts
```

---

### Task 8: Uploading from the new tab page

**Files:**
- Modify: `store/snapshots-store.ts`, `entrypoints/newtab/App.tsx`
- Test: `test/snapshot-upload-runs.test.ts`, `test/snapshot-upload-message.test.tsx` (both new)

**Interfaces:**
- Consumes: Task 7's `uploadPendingSnapshots`, `snapshotUploadOf`, `PendingBookmarkState`, `api.uploadSnapshot`, and the `SNAPSHOT_UPLOAD_QUEUED` message; C2-4's `callServer`, `reportQuotaExceeded`, `refresh`, and `supported`.
- Produces:
  - `useSnapshotsStore.uploadPending(): Promise<void>`.
    - It runs only while the server supports snapshots and the account is verified and signed in.
    - One run at a time: a request during a run runs it once more afterwards.
    - Full storage shows the snapshot quota alert, and accepted uploads trigger a pull.
  - `App.tsx` calls it after every successful push and pull, and when `SNAPSHOT_UPLOAD_QUEUED` arrives.

- [ ] **Step 1: Write the failing tests**

The store test replaces the uploader with a recorder and IndexedDB reads with a map, so it can call the dependencies the store passes.

Create `test/snapshot-upload-runs.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { SnapshotUpload } from "@/lib/api";
import type { PendingSnapshotUpload, PendingUploadDependencies, PendingUploadRun } from "@/lib/snapshot-uploads";
import type { Bookmark } from "@/lib/types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, setupDom, teardownDom, type AppModules } from "./helpers/dom-environment";
import { bookmarkMap, makeBookmark } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const runs: PendingUploadDependencies[] = [];
const storedBookmarks = new Map<string, Bookmark>();
const uploadSnapshot = mock(async (_serverUrl: string, _token: string, _bookmarkId: string, _upload: SnapshotUpload) => {});
const NOTHING: PendingUploadRun = { uploaded: [], quotaExceeded: false };
let answer: () => Promise<PendingUploadRun> = async () => NOTHING;
let app: AppModules;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;
let realRefresh: () => Promise<void>;

const verifiedUser = { id: "u", name: "U", email: "u@example.com", is_verified: true, created_at: 1, updated_at: 1 };

beforeAll(async () => {
  setupDom();
  const storageArea = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  Reflect.set(globalThis, "chrome", { storage: { local: storageArea, session: storageArea }, runtime: { sendMessage: async () => {} } });
  app = await installAppModules(replacer);
  const idb = await import("@/lib/idb");
  await replacer.replace("@/lib/idb", {
    ...idb,
    idbGet: async (store: string, key: IDBValidKey) => storedBookmarks.get(`${store}:${String(key)}`),
  });
  const realUploads = await importFresh<typeof import("@/lib/snapshot-uploads")>("lib/snapshot-uploads.ts");
  await replacer.replace("@/lib/snapshot-uploads", {
    ...realUploads,
    uploadPendingSnapshots: async (dependencies: PendingUploadDependencies) => {
      runs.push(dependencies);
      return answer();
    },
  });
  const realApi = await importFresh<typeof import("@/lib/api")>("lib/api.ts");
  await replacer.replace("@/lib/api", {
    ...realApi,
    api: { ...realApi.api, uploadSnapshot, getPlan: () => new Promise(() => {}) },
  });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  ({ useAuthStore } = await import("@/store/auth-store"));
  ({ usePlanStore } = await import("@/store/plan-store"));
  ({ useSnapshotsStore } = await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  realRefresh = useSnapshotsStore.getState().refresh;
});

afterAll(async () => {
  useSnapshotsStore.getState().reset();
  usePlanStore.getState().clear();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  runs.length = 0;
  storedBookmarks.clear();
  uploadSnapshot.mockClear();
  answer = async () => NOTHING;
  useSnapshotsStore.getState().reset();
  useSnapshotsStore.setState({ supported: true, refresh: realRefresh });
  usePlanStore.getState().clear();
  useAuthStore.setState({ serverUrl: "https://sync.test", accessToken: "token", refreshToken: "refresh", user: verifiedUser });
  app.useBookmarksStore.setState({ bookmarks: bookmarkMap([makeBookmark("synced", { seq: 4 }), makeBookmark("local")]) });
});

describe("uploading browser captures from the new tab", () => {
  test("runs only for a verified account on a server with snapshots", async () => {
    useSnapshotsStore.setState({ supported: false });
    await useSnapshotsStore.getState().uploadPending();
    useSnapshotsStore.setState({ supported: true });
    useAuthStore.setState({ user: { ...verifiedUser, is_verified: false } });
    await useSnapshotsStore.getState().uploadPending();
    useAuthStore.setState({ user: verifiedUser, accessToken: null });
    await useSnapshotsStore.getState().uploadPending();
    expect(runs).toHaveLength(0);
  });

  test("tells the uploader which bookmarks have reached the server", async () => {
    storedBookmarks.set("archived-bookmarks:archived", makeBookmark("archived", { seq: 9 }));
    storedBookmarks.set("bookmarks:written-by-popup", makeBookmark("written-by-popup"));
    await useSnapshotsStore.getState().uploadPending();
    const [run] = runs;
    if (!run) {
      throw new Error("no upload run");
    }
    expect(await run.bookmarkState("synced")).toBe("synced");
    expect(await run.bookmarkState("local")).toBe("local");
    expect(await run.bookmarkState("archived")).toBe("synced");
    expect(await run.bookmarkState("written-by-popup")).toBe("local");
    expect(await run.bookmarkState("deleted")).toBe("gone");
  });

  test("uploads through the snapshot endpoint with the current credentials", async () => {
    await useSnapshotsStore.getState().uploadPending();
    const pending: PendingSnapshotUpload = {
      bookmarkId: "synced",
      url: "https://example.com/synced",
      capturedAt: 1,
      html: "<html></html>",
      screenshot: null,
    };
    await runs[0]?.upload(pending);
    const [serverUrl, token, bookmarkId, upload] = uploadSnapshot.mock.calls[0] ?? [];
    expect([serverUrl, token, bookmarkId]).toEqual(["https://sync.test", "token", "synced"]);
    expect(upload?.url).toBe("https://example.com/synced");
    expect(upload?.screenshot).toBeNull();
  });

  test("full storage shows the snapshot storage alert", async () => {
    answer = async () => ({ uploaded: [], quotaExceeded: true });
    await useSnapshotsStore.getState().uploadPending();
    expect(usePlanStore.getState().quotaAlert?.resource).toBe("snapshot_storage");
  });

  test("an accepted upload pulls, so the snapshot shows its progress", async () => {
    const refresh = mock(async () => {});
    useSnapshotsStore.setState({ refresh });
    answer = async () => ({ uploaded: ["synced"], quotaExceeded: false });
    await useSnapshotsStore.getState().uploadPending();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test("a request during a run runs it once more afterwards", async () => {
    let release = () => {};
    answer = () => (runs.length === 1
      ? new Promise<PendingUploadRun>((resolve) => {
        release = () => resolve(NOTHING);
      })
      : Promise.resolve(NOTHING));
    const first = useSnapshotsStore.getState().uploadPending();
    const second = useSnapshotsStore.getState().uploadPending();
    const third = useSnapshotsStore.getState().uploadPending();
    release();
    await Promise.all([first, second, third]);
    expect(runs).toHaveLength(2);
  });
});
```

The message test renders the new tab app, as `test/context-menu-save-ack.test.tsx` does, and sends the message to its listeners.

Create `test/snapshot-upload-message.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { createElement } from "react";
import type { ExtensionMessage } from "@/lib/messages";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";

type Listener = (message: ExtensionMessage, sender: chrome.runtime.MessageSender, respond: (response: object) => void) => boolean | void;

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const listeners: Listener[] = [];
const event = { addListener: () => {}, removeListener: () => {} };
let app: AppModules;
let view: RenderResult | null = null;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  Reflect.set(globalThis, "chrome", {
    runtime: {
      getURL: (path: string) => `chrome-extension://test/${path}`,
      onInstalled: event,
      onStartup: event,
      onMessage: { addListener: (listener: Listener) => { listeners.push(listener); }, removeListener: () => {} },
      sendMessage: async () => {},
    },
    permissions: { onAdded: event, onRemoved: event, contains: async () => false },
    tabs: { query: async () => [], onCreated: event, onRemoved: event, onUpdated: event, onActivated: event, onMoved: event },
    tabGroups: { onCreated: event, onRemoved: event, onUpdated: event, onMoved: event },
    storage: { local: { get: async () => ({}) }, session: { get: async () => ({}) }, onChanged: event },
  });
  await replacer.replace("@/store/snapshots-store", await importFresh<typeof import("@/store/snapshots-store")>("store/snapshots-store.ts"));
  ({ useSnapshotsStore } = await import("@/store/snapshots-store"));
  const { default: App } = await importFresh<typeof import("@/entrypoints/newtab/App")>("entrypoints/newtab/App.tsx");
  view = render(app, createElement(App));
});

afterAll(async () => {
  view?.unmount();
  useSnapshotsStore.getState().reset();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

test("a capture queued by the popup or the background starts an upload run", () => {
  const uploadPending = mock(async () => {});
  useSnapshotsStore.setState({ uploadPending });
  for (const listener of listeners) {
    listener({ type: "SNAPSHOT_UPLOAD_QUEUED" }, {}, () => {});
  }
  expect(uploadPending).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test test/snapshot-upload-runs.test.ts test/snapshot-upload-message.test.tsx
```

Expected: the store tests fail with `useSnapshotsStore.getState().uploadPending is not a function`, and the message test with `expected 1 … received 0`.

- [ ] **Step 3: Add the upload runs to the store**

In `store/snapshots-store.ts`:

Replace:

```ts
import { fromServerSnapshot, SNAPSHOTS_SUPPORTED_KEY, type Snapshot } from "@/lib/snapshots";
import { syncEngine } from "@/lib/sync-engine";
import { useAuthStore } from "@/store/auth-store";
import { usePlanStore } from "@/store/plan-store";
```

with:

```ts
import { fromServerSnapshot, SNAPSHOTS_SUPPORTED_KEY, type Snapshot } from "@/lib/snapshots";
import { snapshotUploadOf, uploadPendingSnapshots, type PendingBookmarkState } from "@/lib/snapshot-uploads";
import { syncEngine } from "@/lib/sync-engine";
import type { Bookmark } from "@/lib/types";
import { useAuthStore } from "@/store/auth-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { usePlanStore } from "@/store/plan-store";
```

Replace:

```ts
let _noticeTimer: ReturnType<typeof setTimeout> | null = null;
```

with:

```ts
let _noticeTimer: ReturnType<typeof setTimeout> | null = null;
/** The upload run in progress, and whether another was asked for meanwhile. */
let _uploadRun: Promise<void> | null = null;
let _uploadAgain = false;
```

Replace:

```ts
function reportQuotaExceeded(): void {
  usePlanStore.getState().showSnapshotQuotaAlert();
  void usePlanStore.getState().fetchPlan();
}
```

with:

```ts
function reportQuotaExceeded(): void {
  usePlanStore.getState().showSnapshotQuotaAlert();
  void usePlanStore.getState().fetchPlan();
}

/**
 * Where a waiting capture's bookmark stands. The store holds the active
 * bookmarks. One it does not have may be archived, or just written by the
 * popup or the background and not loaded yet, so IndexedDB is asked too.
 */
async function pendingBookmarkState(bookmarkId: string): Promise<PendingBookmarkState> {
  const bookmark = useBookmarksStore.getState().bookmarks.get(bookmarkId)
    ?? await idbGet<Bookmark>("bookmarks", bookmarkId)
    ?? await idbGet<Bookmark>("archived-bookmarks", bookmarkId);
  if (!bookmark) {
    return "gone";
  }
  return bookmark.seq > 0 ? "synced" : "local";
}
```

Replace:

```ts
  /** Pulls now, so the rows show a change the server just made. */
  refresh: () => Promise<void>;
  showNotice: (notice: SnapshotNotice) => void;
}
```

with:

```ts
  /** Pulls now, so the rows show a change the server just made. */
  refresh: () => Promise<void>;
  showNotice: (notice: SnapshotNotice) => void;
  /**
   * Uploads the browser captures whose bookmark has reached the server. Runs
   * after every sync and when the popup or the background queues a capture.
   */
  uploadPending: () => Promise<void>;
}
```

Replace:

```ts
      set({ notice });
      _noticeTimer = setTimeout(() => {
        set({ notice: null });
        _noticeTimer = null;
      }, NOTICE_MS);
    },
  };
});
```

with:

```ts
      set({ notice });
      _noticeTimer = setTimeout(() => {
        set({ notice: null });
        _noticeTimer = null;
      }, NOTICE_MS);
    },

    uploadPending: () => {
      if (_uploadRun) {
        _uploadAgain = true;
        return _uploadRun;
      }
      const run = async () => {
        do {
          _uploadAgain = false;
          const { serverUrl, accessToken, user } = useAuthStore.getState();
          if (!get().supported || !serverUrl || !accessToken || user?.is_verified !== true) {
            return;
          }
          const result = await uploadPendingSnapshots({
            bookmarkState: pendingBookmarkState,
            upload: (pending) => callServer((url, token) =>
              api.uploadSnapshot(url, token, pending.bookmarkId, snapshotUploadOf(pending))),
            now: Date.now,
          });
          if (result.quotaExceeded) {
            reportQuotaExceeded();
          }
          if (result.uploaded.length > 0) {
            void get().refresh();
          }
        } while (_uploadAgain);
      };
      _uploadRun = run()
        .catch(() => {
          // The captures keep waiting; the next sync tries again.
        })
        .finally(() => {
          _uploadRun = null;
        });
      return _uploadRun;
    },
  };
});
```

- [ ] **Step 4: Run uploads from the new tab page**

In `entrypoints/newtab/App.tsx`, after a pull:

Replace:

```tsx
        localSeqRef.current = authoritativeResponse.server_seq;
```

with:

```tsx
        localSeqRef.current = authoritativeResponse.server_seq;
        void useSnapshotsStore.getState().uploadPending();
```

After a push, when bookmarks have just reached the server:

Replace:

```tsx
      async (pushResp, confirmedPayload) => {
        await confirmSyncPayload(confirmedPayload, pushResp.server_seq);
```

with:

```tsx
      async (pushResp, confirmedPayload) => {
        await confirmSyncPayload(confirmedPayload, pushResp.server_seq);
        // Bookmarks that just reached the server can take their browser captures.
        void useSnapshotsStore.getState().uploadPending();
```

When the popup or the background has queued a capture:

Replace:

```tsx
      if (message.type === "AUTH_LOGOUT") {
        useAuthStore.getState().applyRemoteLogout();
      }
```

with:

```tsx
      if (message.type === "AUTH_LOGOUT") {
        useAuthStore.getState().applyRemoteLogout();
      }
      if (message.type === "SNAPSHOT_UPLOAD_QUEUED") {
        void useSnapshotsStore.getState().uploadPending();
      }
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
bun test test/snapshot-upload-runs.test.ts test/snapshot-upload-message.test.tsx
bun test test/snapshot-actions.test.ts test/snapshots-store.test.ts test/context-menu-save-ack.test.tsx
bun run compile
```

Expected:
- The new tests pass: 6 and 1.
- C2-4's store tests and the existing context-menu test still pass.
- `compile` prints no errors.

- [ ] **Step 6: Commit**

```bash
git add store/snapshots-store.ts entrypoints/newtab/App.tsx test/snapshot-upload-runs.test.ts \
  test/snapshot-upload-message.test.tsx
git commit -m "feat(snapshots): upload browser captures from the new tab page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- store/snapshots-store.ts entrypoints/newtab/App.tsx \
  test/snapshot-upload-runs.test.ts test/snapshot-upload-message.test.tsx
```

---

### Task 9: Capturing the tab

**Files:**
- Modify: `package.json`, `bun.lock` (through `bun add`)
- Create: `types/single-file-core.d.ts`, `lib/page-capture.ts`, `entrypoints/snapshot-capture.ts`, `lib/browser-capture.ts`
- Test: `test/page-capture.test.ts`, `test/browser-capture.test.ts` (both new)

**Interfaces:**
- Consumes:
  - Task 7's `queueSnapshotUpload`, `notifySnapshotUploadQueued`, and `SNAPSHOTS_SUPPORTED_KEY`;
  - `authStorageAdapter` and `hasAccountDataConsent`;
  - SingleFile's `getPageData(options)`, which resolves to `{ content: string, … }`.
- Produces:
  - In `lib/page-capture.ts`:
    - `MAX_SNAPSHOT_ARCHIVE_BYTES` (20 MiB) and `SINGLE_FILE_OPTIONS`;
    - `PageCaptureAnswer` (`{ ok: true; html; url }` or `{ ok: false; reason: "too_large" | "failed" }`) and `GetPageData`;
    - `capturePage(getPageData, pageUrl = location.href): Promise<PageCaptureAnswer>`.
  - The unlisted script `snapshot-capture.js` (`entrypoints/snapshot-capture.ts`).
  - In `lib/browser-capture.ts`:
    - `MAX_SNAPSHOT_SCREENSHOT_BYTES` (2 MiB);
    - the types `BrowserCaptureFailure` (`"blocked" | "too_large" | "failed"`), `BrowserCapture {html; url; capturedAt; screenshot: ArrayBuffer | null}`, `BrowserCaptureResult` (`{ ok: true; capture }` or `{ ok: false; reason }`), and `BrowserCaptureOutcome` (`"queued"` or a failure);
    - `CAPTURE_FAILURE_MESSAGES: Record<BrowserCaptureFailure, string>` (message keys);
    - `snapshotCaptureAvailable()`, `readAlwaysCapture()`, `writeAlwaysCapture(always)`, and `shouldAlwaysCapture()`;
    - `screenshotSize(width, height)`;
    - `captureTab(tab: { id: number; windowId: number }, timeoutMs?): Promise<BrowserCaptureResult>`;
    - `finishBrowserCapture(capture, bookmarkId: string | null): Promise<BrowserCaptureOutcome | null>`.

- [ ] **Step 1: Add SingleFile's core library**

```bash
bun add single-file-core@1.6.28 --exact
git diff package.json
```

Expected: one new line under `dependencies`, `"single-file-core": "1.6.28"`, and an updated `bun.lock`. Check the license: `grep '"license"' node_modules/single-file-core/package.json` prints `"AGPL-3.0-or-later"`.

- [ ] **Step 2: Write the failing tests**

Create `test/page-capture.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, mock, test } from "bun:test";
import { capturePage, MAX_SNAPSHOT_ARCHIVE_BYTES } from "@/lib/page-capture";

describe("capturePage", () => {
  test("answers with the page as one HTML file and its address", async () => {
    const getPageData = async () => ({ content: "<html><body>Saved</body></html>" });
    expect(await capturePage(getPageData, "https://example.com/private")).toEqual({
      ok: true,
      html: "<html><body>Saved</body></html>",
      url: "https://example.com/private",
    });
  });

  test("asks SingleFile for a page without scripts, frames, videos, or lazy loading", async () => {
    const getPageData = mock(async (_options: Record<string, boolean | number | string>) => ({ content: "<html></html>" }));
    await capturePage(getPageData, "https://example.com/");
    const [options] = getPageData.mock.calls[0] ?? [];
    expect(options).toMatchObject({ blockScripts: true, removeFrames: true, blockVideos: true, loadDeferredContent: false });
  });

  test("a page over 20 MB is too large and is not sent back", async () => {
    const content = "a".repeat(MAX_SNAPSHOT_ARCHIVE_BYTES + 1);
    expect(await capturePage(async () => ({ content }), "https://example.com/")).toEqual({ ok: false, reason: "too_large" });
  });

  test("a SingleFile error is a failed capture", async () => {
    const getPageData = async () => {
      throw new Error("frame timeout");
    };
    expect(await capturePage(getPageData, "https://example.com/")).toEqual({ ok: false, reason: "failed" });
  });
});
```

Create `test/browser-capture.test.ts`. It replaces IndexedDB with a map and the upload queue with a recorder, and fakes the chrome APIs a capture uses:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { BrowserCaptureResult } from "@/lib/browser-capture";
import type { PendingSnapshotUpload } from "@/lib/snapshot-uploads";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

type CaptureModule = typeof import("@/lib/browser-capture");

/** The bytes FF D8 FF D9: an empty JPEG. */
const JPEG_DATA_URL = "data:image/jpeg;base64,/9j/2Q==";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const kv = new Map<string, unknown>();
const queued: PendingSnapshotUpload[] = [];
const injected: unknown[] = [];
const notified = mock(() => {});
let authBlob: object | null = null;
let injection: () => Promise<unknown[]> = async () => [];
let screenshot: () => Promise<string> = async () => JPEG_DATA_URL;
let capture: CaptureModule;

const tab = { id: 3, windowId: 7 };
const page = { html: "<html><body>Saved</body></html>", url: "https://example.com/private", capturedAt: 5, screenshot: null };

beforeAll(async () => {
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGet: async (_store: string, key: string) => (kv.has(key) ? { key, value: kv.get(key) } : undefined),
    idbPut: async (_store: string, record: { key: string; value: unknown }) => {
      kv.set(record.key, record.value);
    },
  });
  const realUploads = await importFresh<typeof import("@/lib/snapshot-uploads")>("lib/snapshot-uploads.ts");
  await replacer.replace("@/lib/snapshot-uploads", {
    ...realUploads,
    queueSnapshotUpload: async (pending: PendingSnapshotUpload) => {
      queued.push(pending);
    },
    notifySnapshotUploadQueued: notified,
  });
  Reflect.set(globalThis, "chrome", {
    storage: {
      local: { get: async () => (authBlob ? { "tabslate-auth": JSON.stringify(authBlob) } : {}) },
      session: { get: async () => ({}) },
    },
    tabs: { captureVisibleTab: async (_windowId: number, _options: object) => screenshot() },
    scripting: {
      executeScript: async (details: unknown) => {
        injected.push(details);
        return injection();
      },
    },
  });
  capture = await importFresh<CaptureModule>("lib/browser-capture.ts");
});

afterAll(() => {
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  Reflect.deleteProperty(globalThis, "createImageBitmap");
  Reflect.deleteProperty(globalThis, "OffscreenCanvas");
});

beforeEach(() => {
  kv.clear();
  queued.length = 0;
  injected.length = 0;
  notified.mockClear();
  authBlob = { state: { refreshToken: "refresh", user: { id: "u", is_verified: true } } };
  injection = async () => [{ result: { ok: true, html: page.html, url: page.url } }];
  screenshot = async () => JPEG_DATA_URL;
  // Without a canvas the screenshot stays as the browser took it.
  Reflect.set(globalThis, "createImageBitmap", async () => {
    throw new Error("no canvas in tests");
  });
});

describe("availability and the setting", () => {
  test("captures need a verified account and a server with snapshots", async () => {
    kv.set("snapshots-supported", true);
    expect(await capture.snapshotCaptureAvailable()).toBe(true);
    kv.set("snapshots-supported", false);
    expect(await capture.snapshotCaptureAvailable()).toBe(false);
    kv.set("snapshots-supported", true);
    authBlob = { state: { refreshToken: "refresh", user: { id: "u", is_verified: false } } };
    expect(await capture.snapshotCaptureAvailable()).toBe(false);
    authBlob = null;
    expect(await capture.snapshotCaptureAvailable()).toBe(false);
  });

  test("Always snapshot is off until it is turned on", async () => {
    kv.set("snapshots-supported", true);
    expect(await capture.readAlwaysCapture()).toBe(false);
    expect(await capture.shouldAlwaysCapture()).toBe(false);
    await capture.writeAlwaysCapture(true);
    expect(await capture.readAlwaysCapture()).toBe(true);
    expect(await capture.shouldAlwaysCapture()).toBe(true);
  });
});

describe("captureTab", () => {
  test("captures the page in the tab and a screenshot of its visible part", async () => {
    const result = await capture.captureTab(tab);
    if (!result.ok) {
      throw new Error(`capture failed: ${result.reason}`);
    }
    expect(injected).toEqual([{ target: { tabId: 3 }, files: ["/snapshot-capture.js"] }]);
    expect(result.capture.html).toBe(page.html);
    expect(result.capture.url).toBe(page.url);
    expect(result.capture.screenshot?.byteLength).toBe(4);
  });

  test("scales a wide screenshot to 1280 pixels", async () => {
    const drawn: number[][] = [];
    Reflect.set(globalThis, "createImageBitmap", async () => ({ width: 2560, height: 1600, close: () => {} }));
    Reflect.set(globalThis, "OffscreenCanvas", class {
      constructor(public width: number, public height: number) {}
      getContext() {
        return {
          drawImage: (_image: unknown, x: number, y: number, width: number, height: number) => {
            drawn.push([x, y, width, height]);
          },
        };
      }
      async convertToBlob() {
        return new Blob([new Uint8Array(10)], { type: "image/jpeg" });
      }
    });
    const result = await capture.captureTab(tab);
    expect(drawn).toEqual([[0, 0, 1280, 800]]);
    expect(result.ok && result.capture.screenshot?.byteLength).toBe(10);
  });

  test("keeps the page when the browser gives no screenshot", async () => {
    screenshot = async () => {
      throw new Error("no permission");
    };
    const result = await capture.captureTab(tab);
    expect(result.ok && result.capture.screenshot).toBeNull();
  });

  test("a page the browser keeps extensions out of is blocked", async () => {
    injection = async () => {
      throw new Error("Cannot access contents of the page.");
    };
    expect(await capture.captureTab(tab)).toEqual({ ok: false, reason: "blocked" });
  });

  test("passes on the tab's own failures and treats anything else as failed", async () => {
    injection = async () => [{ result: { ok: false, reason: "too_large" } }];
    expect(await capture.captureTab(tab)).toEqual({ ok: false, reason: "too_large" });
    injection = async () => [{ result: "nonsense" }];
    expect(await capture.captureTab(tab)).toEqual({ ok: false, reason: "failed" });
    injection = () => new Promise(() => {});
    expect(await capture.captureTab(tab, 10)).toEqual({ ok: false, reason: "failed" });
  });

  test("scales screenshot sizes to the server's width", () => {
    expect(capture.screenshotSize(2560, 1600)).toEqual({ width: 1280, height: 800 });
    expect(capture.screenshotSize(1280, 2000)).toEqual({ width: 1280, height: 2000 });
    expect(capture.screenshotSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("finishBrowserCapture", () => {
  const captured: BrowserCaptureResult = { ok: true, capture: page };
  const blocked: BrowserCaptureResult = { ok: false, reason: "blocked" };

  test("queues the capture under the saved bookmark and tells the new tab", async () => {
    expect(await capture.finishBrowserCapture(Promise.resolve(captured), "bm-1")).toBe("queued");
    expect(queued).toEqual([{ bookmarkId: "bm-1", ...page }]);
    expect(notified).toHaveBeenCalledTimes(1);
  });

  test("reports a failed capture, and drops one whose save was refused", async () => {
    expect(await capture.finishBrowserCapture(Promise.resolve(blocked), "bm-1")).toBe("blocked");
    expect(await capture.finishBrowserCapture(Promise.resolve(captured), null)).toBeNull();
    expect(queued).toEqual([]);
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
bun test test/page-capture.test.ts test/browser-capture.test.ts
```

Expected: both files fail to load, with `Cannot find module '@/lib/page-capture'` and `Cannot find module '../../lib/browser-capture.ts?fresh=…'`.

- [ ] **Step 4: Write the code that runs in the tab**

`lib/page-capture.ts` imports nothing. The capture script bundles it with SingleFile, and the tests run it with a fake SingleFile.

Create `types/single-file-core.d.ts`:

```ts
// single-file-core ships JavaScript without type declarations. This
// describes the one entry point the snapshot capture script uses.
declare module "single-file-core/single-file.js" {
  export interface SingleFilePageData {
    /** The page as one HTML file. */
    content: string;
    title: string;
  }

  export function getPageData(options?: Record<string, boolean | number | string>): Promise<SingleFilePageData>;
}
```

Create `lib/page-capture.ts`:

```ts
/** The largest page a browser capture keeps: the server's upload limit (20 MiB). */
export const MAX_SNAPSHOT_ARCHIVE_BYTES = 20 * 1024 * 1024;

/** What the capture script answers from the tab. */
export type PageCaptureAnswer =
  | { ok: true; html: string; url: string }
  | { ok: false; reason: "too_large" | "failed" };

/** SingleFile's getPageData, which the capture script passes in. */
export type GetPageData = (options: Record<string, boolean | number | string>) => Promise<{ content: string }>;

/**
 * SingleFile settings for a snapshot. The page becomes one HTML file without
 * scripts or frames; videos keep a poster or a link. Hidden elements and
 * unused styles and fonts are removed. Lazy content is not loaded, so the
 * page does not scroll under the user. A resource over 10 MB, or one that does
 * not answer in 10 seconds, is left out.
 */
export const SINGLE_FILE_OPTIONS = {
  blockScripts: true,
  blockVideos: true,
  removeFrames: true,
  removeHiddenElements: true,
  removeUnusedStyles: true,
  removeUnusedFonts: true,
  removeAlternativeFonts: true,
  removeAlternativeMedias: true,
  removeAlternativeImages: true,
  compressHTML: true,
  saveFavicon: true,
  insertMetaCSP: true,
  insertSingleFileComment: true,
  loadDeferredContent: false,
  maxResourceSizeEnabled: true,
  maxResourceSize: 10,
  networkTimeout: 10_000,
} satisfies Record<string, boolean | number>;

/**
 * Captures the page this runs in as one HTML file. A page over 20 MB is
 * reported as too large without its content, which the upload would refuse.
 */
export async function capturePage(getPageData: GetPageData, pageUrl: string = location.href): Promise<PageCaptureAnswer> {
  try {
    // SingleFile writes into its options, so it gets a copy.
    const { content } = await getPageData({ ...SINGLE_FILE_OPTIONS });
    if (new TextEncoder().encode(content).byteLength > MAX_SNAPSHOT_ARCHIVE_BYTES) {
      return { ok: false, reason: "too_large" };
    }
    return { ok: true, html: content, url: pageUrl };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
```

Create `entrypoints/snapshot-capture.ts`:

```ts
import { getPageData } from "single-file-core/single-file.js";
import { capturePage } from "@/lib/page-capture";

/**
 * Injected into a tab by lib/browser-capture.ts, with
 * chrome.scripting.executeScript, when a bookmark is saved with a snapshot.
 * It runs SingleFile on the page in the extension's isolated world. WXT makes
 * main's result the injection's result, and executeScript waits for the
 * promise.
 */
export default defineUnlistedScript(() => capturePage(getPageData));
```

- [ ] **Step 5: Write the capture**

How a capture works:
- **Availability.** It checks the stored session first (a verified account; this needs no IndexedDB read), then Firefox's account-data consent, then `kv["snapshots-supported"]`.
- **Screenshot.** It takes the screenshot first, as a JPEG of the visible tab. It scales it to 1280 px wide with `createImageBitmap` and `OffscreenCanvas`, which both the popup and the background service worker have. If scaling fails, it keeps the original; over 2 MB it keeps none.
- **Page.** It injects `snapshot-capture.js` and waits up to 60 seconds. An injection that throws means the browser keeps extensions out of the page (`blocked`). The tab's own `too_large` or `failed` is passed on, and anything else counts as `failed`.
- **Never rejects**, so a capture can start before the save and be awaited after it.

Create `lib/browser-capture.ts`:

```ts
import { authStorageAdapter } from "@/lib/auth-storage-adapter";
import { hasAccountDataConsent } from "@/lib/browser/data-collection";
import { idbGet, idbPut } from "@/lib/idb";
import type { PageCaptureAnswer } from "@/lib/page-capture";
import { notifySnapshotUploadQueued, queueSnapshotUpload } from "@/lib/snapshot-uploads";
import { SNAPSHOTS_SUPPORTED_KEY } from "@/lib/snapshots";

/** The largest screenshot a browser capture uploads: the server's limit (2 MiB). */
export const MAX_SNAPSHOT_SCREENSHOT_BYTES = 2 * 1024 * 1024;

/** The kv entry of Settings → Web snapshots → "Always snapshot from the page when saving…". */
const ALWAYS_CAPTURE_KEY = "snapshot-browser-capture";
/** The bundled capture script (entrypoints/snapshot-capture.ts). */
const CAPTURE_SCRIPT = "/snapshot-capture.js";
const CAPTURE_TIMEOUT_MS = 60_000;
/** Screenshots are scaled to the width of the server's own captures. */
const SCREENSHOT_WIDTH = 1280;
const SCREENSHOT_QUALITY = 0.8;

/** Why a page could not be captured: the page keeps extensions out, it is over 20 MB, or anything else. */
export type BrowserCaptureFailure = "blocked" | "too_large" | "failed";

/** A page captured in the browser, before it has a bookmark. */
export interface BrowserCapture {
  html: string;
  url: string;
  capturedAt: number;
  screenshot: ArrayBuffer | null;
}

export type BrowserCaptureResult =
  | { ok: true; capture: BrowserCapture }
  | { ok: false; reason: BrowserCaptureFailure };

/** What a capture that started with a save came to: queued for upload, or why not. */
export type BrowserCaptureOutcome = "queued" | BrowserCaptureFailure;

/** Why a capture failed, as the popup and the toolbar badge say it. */
export const CAPTURE_FAILURE_MESSAGES: Record<BrowserCaptureFailure, string> = {
  blocked: "snapshotCapture_blocked",
  too_large: "snapshotCapture_tooLarge",
  failed: "snapshotCapture_failed",
};

function readField(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

/** Whether the stored session belongs to a verified account. */
async function hasVerifiedAccount(): Promise<boolean> {
  try {
    const raw = await authStorageAdapter.getItem("tabslate-auth");
    if (typeof raw !== "string") {
      return false;
    }
    const state = readField(JSON.parse(raw), "state");
    const refreshToken = readField(state, "refreshToken");
    return typeof refreshToken === "string" && refreshToken !== "" &&
      readField(readField(state, "user"), "is_verified") === true;
  } catch {
    return false;
  }
}

/**
 * Whether browser captures are available: a verified account, Firefox's
 * account data consent, and a server with snapshots (as the new tab page
 * last heard). The account comes first because it needs no IndexedDB read,
 * so guests' saves never wait on the database.
 */
export async function snapshotCaptureAvailable(): Promise<boolean> {
  if (!(await hasVerifiedAccount()) || !(await hasAccountDataConsent())) {
    return false;
  }
  try {
    const supported = await idbGet<{ key: string; value: unknown }>("kv", SNAPSHOTS_SUPPORTED_KEY);
    return supported?.value === true;
  } catch {
    return false;
  }
}

/** Settings → Web snapshots → "Always snapshot from the page when saving with the popup or the context menu". */
export async function readAlwaysCapture(): Promise<boolean> {
  try {
    const record = await idbGet<{ key: string; value: unknown }>("kv", ALWAYS_CAPTURE_KEY);
    return record?.value === true;
  } catch {
    return false;
  }
}

export async function writeAlwaysCapture(always: boolean): Promise<void> {
  await idbPut("kv", { key: ALWAYS_CAPTURE_KEY, value: always });
}

/** Whether a save without the popup (the context menu) captures the page. */
export async function shouldAlwaysCapture(): Promise<boolean> {
  return (await snapshotCaptureAvailable()) && (await readAlwaysCapture());
}

/** A screenshot's size scaled down to the server's capture width, keeping its aspect ratio. */
export function screenshotSize(width: number, height: number): { width: number; height: number } {
  if (width <= SCREENSHOT_WIDTH) {
    return { width, height };
  }
  return { width: SCREENSHOT_WIDTH, height: Math.max(1, Math.round((height * SCREENSHOT_WIDTH) / width)) };
}

async function scaleScreenshot(shot: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(shot);
  try {
    const size = screenshotSize(bitmap.width, bitmap.height);
    if (size.width === bitmap.width) {
      return shot;
    }
    const canvas = new OffscreenCanvas(size.width, size.height);
    const context = canvas.getContext("2d");
    if (!context) {
      return shot;
    }
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    return await canvas.convertToBlob({ type: "image/jpeg", quality: SCREENSHOT_QUALITY });
  } finally {
    bitmap.close();
  }
}

/**
 * A JPEG of the visible part of the window's active tab, scaled to 1280 px
 * wide, or the original when it cannot be scaled. Null when the browser gives
 * none or it is over 2 MB.
 */
async function captureScreenshot(windowId: number): Promise<ArrayBuffer | null> {
  let shot: Blob;
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: SCREENSHOT_QUALITY * 100 });
    shot = await (await fetch(dataUrl)).blob();
  } catch {
    return null;
  }
  const scaled = await scaleScreenshot(shot).catch(() => shot);
  const bytes = await scaled.arrayBuffer();
  return bytes.byteLength <= MAX_SNAPSHOT_SCREENSHOT_BYTES ? bytes : null;
}

/** The capture script's answer, or null when the tab sent something else. */
function toPageCaptureAnswer(value: unknown): PageCaptureAnswer | null {
  const html = readField(value, "html");
  const url = readField(value, "url");
  if (readField(value, "ok") === true && typeof html === "string" && typeof url === "string") {
    return { ok: true, html, url };
  }
  const reason = readField(value, "reason");
  if (readField(value, "ok") === false && (reason === "too_large" || reason === "failed")) {
    return { ok: false, reason };
  }
  return null;
}

/**
 * Captures a tab as the user sees it: a screenshot of its visible part, then
 * the page as one HTML file from SingleFile, run in the tab. Needs activeTab
 * for the tab, which opening the popup or clicking the context menu grants.
 * Never rejects.
 */
export async function captureTab(
  tab: { id: number; windowId: number },
  timeoutMs = CAPTURE_TIMEOUT_MS,
): Promise<BrowserCaptureResult> {
  const capturedAt = Date.now();
  const screenshot = await captureScreenshot(tab.windowId);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  let answer: unknown;
  try {
    answer = await Promise.race([
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [CAPTURE_SCRIPT] })
        .then(([injection]) => injection?.result),
      timeout,
    ]);
  } catch {
    // The browser keeps extensions out of this page: its own pages, the
    // extension store, PDFs, and sites a policy blocks.
    return { ok: false, reason: "blocked" };
  } finally {
    clearTimeout(timer);
  }
  if (answer === "timeout") {
    return { ok: false, reason: "failed" };
  }
  const page = toPageCaptureAnswer(answer);
  if (!page) {
    return { ok: false, reason: "failed" };
  }
  if (!page.ok) {
    return { ok: false, reason: page.reason };
  }
  return { ok: true, capture: { html: page.html, url: page.url, capturedAt, screenshot } };
}

/**
 * Finishes a capture that started with a save. Once the save has given the
 * bookmark an ID, the capture waits in IndexedDB for the new tab page to
 * upload it, and open new tab pages hear about it. Without an ID (the save
 * was refused or failed), the capture is dropped and the result is null.
 */
export async function finishBrowserCapture(
  capture: Promise<BrowserCaptureResult>,
  bookmarkId: string | null,
): Promise<BrowserCaptureOutcome | null> {
  if (!bookmarkId) {
    return null;
  }
  const result = await capture;
  if (!result.ok) {
    return result.reason;
  }
  try {
    await queueSnapshotUpload({ bookmarkId, ...result.capture });
  } catch {
    return "failed";
  }
  notifySnapshotUploadQueued();
  return "queued";
}
```

- [ ] **Step 6: Run the tests and the build**

```bash
bun test test/page-capture.test.ts test/browser-capture.test.ts
bun run compile
bun run build
ls -l .output/chrome-mv3/snapshot-capture.js
grep -c '"snapshot-capture' .output/chrome-mv3/manifest.json
```

Expected:
- The tests pass: 4 and 10.
- `compile` prints no errors.
- The build writes `.output/chrome-mv3/snapshot-capture.js`, a few hundred KB with SingleFile inside.
- The manifest does not mention it (`grep -c` prints `0`): it is injected on demand and is not a content script.

- [ ] **Step 7: Commit**

```bash
git add package.json bun.lock types/single-file-core.d.ts lib/page-capture.ts entrypoints/snapshot-capture.ts \
  lib/browser-capture.ts test/page-capture.test.ts test/browser-capture.test.ts
git commit -m "feat(snapshots): capture tabs with SingleFile and a screenshot

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- package.json bun.lock types/single-file-core.d.ts \
  lib/page-capture.ts entrypoints/snapshot-capture.ts lib/browser-capture.ts test/page-capture.test.ts \
  test/browser-capture.test.ts
```

---

### Task 10: The popup option

**Files:**
- Modify: `entrypoints/popup/App.tsx`, both `messages.json`
- Test: `test/popup-snapshot-capture.test.tsx` (new)

**Interfaces:**
- Consumes: Task 9's `snapshotCaptureAvailable`, `readAlwaysCapture`, `captureTab`, `finishBrowserCapture`, `CAPTURE_FAILURE_MESSAGES`, and `BrowserCaptureOutcome`; the `Checkbox` component.
- Produces:
  - The popup's "Snapshot this page as I see it" checkbox (`#popup-snapshot`), shown when `snapshotCaptureAvailable()` is true and checked when "Always snapshot from the page" is on.
  - A checked save starts `captureTab` with the save and queues the capture under the saved bookmark's ID, from the newtab's answer or from the storage fallback. The saved screen then says what happened.
  - Message keys, used by Task 11 too:
    - `popup_snapshotOption`, `popup_snapshotOptionHint`, `popup_snapshotCapturing`, `popup_snapshotQueued`;
    - `snapshotCapture_savedWithout` (`$1` is the reason), `snapshotCapture_blocked`, `snapshotCapture_tooLarge`, `snapshotCapture_failed`.

- [ ] **Step 1: Write the failing test**

The test follows `test/popup-save-ack.test.tsx`. It replaces the capture functions and the queue with recorders and keeps the real `finishBrowserCapture`.

Create `test/popup-snapshot-capture.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { createElement } from "react";
import type { BrowserCapture, BrowserCaptureResult } from "@/lib/browser-capture";
import type { AddBookmarkResponse, ExtensionMessage } from "@/lib/messages";
import type { PendingSnapshotUpload } from "@/lib/snapshot-uploads";
import type { BookmarkInput } from "@/lib/storage";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  queryByText,
  render,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const activeTab = { id: 1, windowId: 7, title: "Private page", url: "https://page.example.com/private", favIconUrl: "" };
const capturedPage: BrowserCapture = {
  html: "<html><body>Private</body></html>",
  url: activeTab.url,
  capturedAt: 1_790_000_000_000,
  screenshot: null,
};
const captured: BrowserCaptureResult = { ok: true, capture: capturedPage };
const captureTab = mock(async (_tab: { id: number; windowId: number }): Promise<BrowserCaptureResult> => captured);
const fallbackWrite = mock(async (input: BookmarkInput) => makeBookmark("fallback-1", { url: input.url }));
const queued: PendingSnapshotUpload[] = [];
const notified = mock(() => {});
let available = true;
let always = false;
let answerSave: () => Promise<AddBookmarkResponse | undefined> = async () => ({ status: "saved", bookmarkId: "saved-1" });
let app: AppModules;
let PopupApp: typeof import("@/entrypoints/popup/App").default;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  const realStorage = await importFresh<typeof import("@/lib/storage")>("lib/storage.ts");
  await replacer.replace("@/lib/storage", {
    ...realStorage,
    getWorkspaceState: async () => ({
      activeWorkspaceId: "home",
      workspaces: [makeWorkspace("home")],
      collections: [makeCollection("reading", "home", { isDefault: true })],
      tags: [],
    }),
    findSavedDuplicates: async () => [],
    storageService: { ...realStorage.storageService, addBookmark: fallbackWrite },
  });
  const realUploads = await importFresh<typeof import("@/lib/snapshot-uploads")>("lib/snapshot-uploads.ts");
  await replacer.replace("@/lib/snapshot-uploads", {
    ...realUploads,
    queueSnapshotUpload: async (pending: PendingSnapshotUpload) => {
      queued.push(pending);
    },
    notifySnapshotUploadQueued: notified,
  });
  const realCapture = await importFresh<typeof import("@/lib/browser-capture")>("lib/browser-capture.ts");
  await replacer.replace("@/lib/browser-capture", {
    ...realCapture,
    snapshotCaptureAvailable: async () => available,
    readAlwaysCapture: async () => always,
    captureTab,
  });
  Reflect.set(globalThis, "chrome", {
    runtime: { getURL: (path: string) => `chrome-extension://test/${path}` },
    commands: { getAll: (callback: (commands: chrome.commands.Command[]) => void) => callback([]) },
    storage: {
      local: { get: async () => ({ "tabslate-auth": JSON.stringify({ state: { refreshToken: "refresh" } }) }) },
      session: { get: async () => ({}) },
    },
    tabs: {
      query: (queryInfo: chrome.tabs.QueryInfo, callback?: (tabs: object[]) => void) => {
        const tabs = queryInfo.url ? [{ id: 99 }] : [activeTab];
        if (callback) {
          callback(tabs);
          return undefined;
        }
        return Promise.resolve(tabs);
      },
      sendMessage: async (_tabId: number, message: ExtensionMessage | { type: "GET_PAGE_INFO" }) => {
        if (message.type === "GET_PAGE_INFO") {
          return {};
        }
        return answerSave();
      },
      create: () => {},
    },
    scripting: { executeScript: async () => [] },
  });
  ({ default: PopupApp } = await importFresh<typeof import("@/entrypoints/popup/App")>("entrypoints/popup/App.tsx"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

async function openPopup(): Promise<void> {
  view?.unmount();
  view = render(app, createElement(PopupApp));
  await wait(0);
}

beforeEach(async () => {
  queued.length = 0;
  notified.mockClear();
  fallbackWrite.mockClear();
  captureTab.mockClear();
  captureTab.mockImplementation(async () => captured);
  available = true;
  always = false;
  answerSave = async () => ({ status: "saved", bookmarkId: "saved-1" });
  await openPopup();
});

const snapshotOption = () => document.querySelector<HTMLElement>("#popup-snapshot");

async function saveWithSnapshot(): Promise<void> {
  click(getBySelector("#popup-snapshot"));
  click(getByText("popup_saveBookmark"));
  await wait(0);
  await wait(0);
}

describe("popup snapshot option", () => {
  test("is offered unchecked when browser captures are available", () => {
    expect(snapshotOption()?.getAttribute("aria-checked")).toBe("false");
    expect(queryByText("popup_snapshotOption")).not.toBeNull();
  });

  test("starts checked when Always snapshot is on", async () => {
    always = true;
    await openPopup();
    expect(snapshotOption()?.getAttribute("aria-checked")).toBe("true");
  });

  test("is not offered when browser captures are unavailable", async () => {
    available = false;
    await openPopup();
    expect(snapshotOption()).toBeNull();
  });

  test("an unchecked option saves without capturing", async () => {
    click(getByText("popup_saveBookmark"));
    await wait(0);
    expect(queryByText("popup_saved")).not.toBeNull();
    expect(captureTab).not.toHaveBeenCalled();
  });

  test("a checked option captures the tab and queues it under the saved bookmark", async () => {
    await saveWithSnapshot();
    expect(captureTab).toHaveBeenCalledWith({ id: 1, windowId: 7 });
    expect(queued).toEqual([{ bookmarkId: "saved-1", ...capturedPage }]);
    expect(notified).toHaveBeenCalledTimes(1);
    expect(queryByText("popup_saved")).not.toBeNull();
    expect(queryByText("popup_snapshotQueued")).not.toBeNull();
  });

  test("a capture that fails still saves the bookmark and says why", async () => {
    captureTab.mockImplementation(async () => ({ ok: false, reason: "blocked" }));
    await saveWithSnapshot();
    expect(queryByText("popup_saved")).not.toBeNull();
    expect(queryByText("snapshotCapture_savedWithout[snapshotCapture_blocked]")).not.toBeNull();
    expect(queued).toEqual([]);
  });

  test("a refused save drops the capture", async () => {
    answerSave = async () => ({ status: "rejected" });
    await saveWithSnapshot();
    expect(queryByText("popup_saveRejected")).not.toBeNull();
    expect(queued).toEqual([]);
  });

  test("the storage fallback queues the capture under the stored bookmark", async () => {
    answerSave = async () => {
      throw new Error("Receiving end does not exist.");
    };
    await saveWithSnapshot();
    expect(fallbackWrite).toHaveBeenCalledTimes(1);
    expect(queued.map((pending) => pending.bookmarkId)).toEqual(["fallback-1"]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/popup-snapshot-capture.test.tsx`
Expected: 2 of the 8 tests pass (the option is not offered, and an unchecked save does not capture). The other 6 fail, because the popup has no `#popup-snapshot` (for example `No element matches #popup-snapshot`).

- [ ] **Step 3: Add the option to the popup**

In `entrypoints/popup/App.tsx`:

Replace:

```tsx
import { FaviconImage } from "@/components/ui/favicon-image";
```

with:

```tsx
import { FaviconImage } from "@/components/ui/favicon-image";
import { Checkbox } from "@/components/ui/checkbox";
import {
  CAPTURE_FAILURE_MESSAGES,
  captureTab,
  finishBrowserCapture,
  readAlwaysCapture,
  snapshotCaptureAvailable,
  type BrowserCaptureOutcome,
} from "@/lib/browser-capture";
```

Replace:

```tsx
interface TabInfo {
  title: string;
  url: string;
  favIconUrl: string;
}
```

with:

```tsx
interface TabInfo {
  title: string;
  url: string;
  favIconUrl: string;
  id?: number;
  windowId?: number;
}
```

Replace:

```tsx
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [saveShortcut, setSaveShortcut] = useState("");
```

with:

```tsx
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [saveShortcut, setSaveShortcut] = useState("");
  const [captureAvailable, setCaptureAvailable] = useState(false);
  const [captureChecked, setCaptureChecked] = useState(false);
  const [captureOutcome, setCaptureOutcome] = useState<BrowserCaptureOutcome | "capturing" | null>(null);
```

Replace:

```tsx
  useEffect(() => {
    chrome.commands.getAll((commands) => setSaveShortcut(findSaveShortcut(commands)));
  }, []);
```

with:

```tsx
  useEffect(() => {
    chrome.commands.getAll((commands) => setSaveShortcut(findSaveShortcut(commands)));
  }, []);

  // "Snapshot this page as I see it" shows for verified accounts on servers
  // with snapshots, checked when Settings says to always snapshot.
  useEffect(() => {
    let current = true;
    void snapshotCaptureAvailable().then(async (available) => {
      if (!available) {
        return;
      }
      const always = await readAlwaysCapture();
      if (current) {
        setCaptureChecked(always);
        setCaptureAvailable(true);
      }
    });
    return () => {
      current = false;
    };
  }, []);
```

Replace:

```tsx
            setTab({
              title: activeTab.title ?? activeTab.url ?? "Untitled",
              url: activeTab.url ?? "",
              favIconUrl: activeTab.favIconUrl ?? "",
            });
```

with:

```tsx
            setTab({
              title: activeTab.title ?? activeTab.url ?? "Untitled",
              url: activeTab.url ?? "",
              favIconUrl: activeTab.favIconUrl ?? "",
              id: activeTab.id,
              windowId: activeTab.windowId,
            });
```

The save itself moves into `saveBookmark`, which returns the saved bookmark's ID, so `handleSave` can queue the capture under it.

Replace:

```tsx
  const handleSave = async () => {
    if (!tab?.url || saveState === "saving" || saveState === "saved") { return; }

    setSaveState("saving");
    try {
      const resolveCurrentTarget = async (): Promise<string | null> => {
        const state = await getWorkspaceState();
        const target = resolveActiveWorkspaceCollectionTarget(
          selectedCollectionId,
          state.activeWorkspaceId,
          state.workspaces,
          state.collections,
        );
        if (target) {
          return target.id;
        }
        const refreshed = getActiveWorkspaceCollections(
          state.activeWorkspaceId,
          state.workspaces,
          state.collections,
        );
        setSaveableCollections(refreshed);
        setSelectedCollectionId(
          refreshed.find((collection) => collection.isDefault)?.id ?? refreshed[0]?.id ?? "",
        );
        setTargetUnavailable(true);
        setSaveState("idle");
        return null;
      };

      const currentTargetId = await resolveCurrentTarget();
      if (!currentTargetId) {
        return;
      }
      const bookmarkData: Omit<BookmarkType, "id" | "createdAt" | "isFavorite"> = {
        title: pageInfo?.ogTitle || tab.title,
        url: tab.url,
        favicon: tab.favIconUrl,
        description: pageInfo?.metaDescription || "",
        imageUrl: pageInfo?.imageUrl ?? "",
        notes: note.trim(),
        collectionId: currentTargetId,
        tags: selectedTags.map((t) => t.id),
        seq: 0,
      };

      // Primary path: send to newtab so syncEngine picks it up immediately
      const [newtabTab] = await chrome.tabs.query({ url: chrome.runtime.getURL("newtab.html") });
      if (newtabTab?.id) {
        try {
          const confirmedTargetId = await resolveCurrentTarget();
          if (!confirmedTargetId) {
            return;
          }
          bookmarkData.collectionId = confirmedTargetId;
          const response = await chrome.tabs.sendMessage<ExtensionMessage, AddBookmarkResponse | undefined>(
            newtabTab.id, { type: "ADD_BOOKMARK", data: bookmarkData },
          );
          if (response) {
            setTargetUnavailable(false);
            // A delivered answer is final: a rejection must never bypass the newtab's quota guard.
            setSaveState(response.status === "saved" && response.bookmarkId ? "saved" : "rejected");
            return;
          }
          // No answer: fall through to storage.
        } catch { /* newtab not ready, fall through to storage */ }
      }

      // Fallback: write directly to storage (seq=0 sweep will sync on next newtab open)
      await storageService.addBookmark(bookmarkData);
      setTargetUnavailable(false);
      setSaveState("saved");
    } catch {
      setSaveState("error");
      setTimeout(() => setSaveState("idle"), 2000);
    }
  };
```

with:

```tsx
  /** Saves the bookmark and returns its ID, or null when it was not saved. */
  const saveBookmark = async (current: TabInfo): Promise<string | null> => {
    try {
      const resolveCurrentTarget = async (): Promise<string | null> => {
        const state = await getWorkspaceState();
        const target = resolveActiveWorkspaceCollectionTarget(
          selectedCollectionId,
          state.activeWorkspaceId,
          state.workspaces,
          state.collections,
        );
        if (target) {
          return target.id;
        }
        const refreshed = getActiveWorkspaceCollections(
          state.activeWorkspaceId,
          state.workspaces,
          state.collections,
        );
        setSaveableCollections(refreshed);
        setSelectedCollectionId(
          refreshed.find((collection) => collection.isDefault)?.id ?? refreshed[0]?.id ?? "",
        );
        setTargetUnavailable(true);
        setSaveState("idle");
        return null;
      };

      const currentTargetId = await resolveCurrentTarget();
      if (!currentTargetId) {
        return null;
      }
      const bookmarkData: Omit<BookmarkType, "id" | "createdAt" | "isFavorite"> = {
        title: pageInfo?.ogTitle || current.title,
        url: current.url,
        favicon: current.favIconUrl,
        description: pageInfo?.metaDescription || "",
        imageUrl: pageInfo?.imageUrl ?? "",
        notes: note.trim(),
        collectionId: currentTargetId,
        tags: selectedTags.map((t) => t.id),
        seq: 0,
      };

      // Primary path: send to newtab so syncEngine picks it up immediately
      const [newtabTab] = await chrome.tabs.query({ url: chrome.runtime.getURL("newtab.html") });
      if (newtabTab?.id) {
        try {
          const confirmedTargetId = await resolveCurrentTarget();
          if (!confirmedTargetId) {
            return null;
          }
          bookmarkData.collectionId = confirmedTargetId;
          const response = await chrome.tabs.sendMessage<ExtensionMessage, AddBookmarkResponse | undefined>(
            newtabTab.id, { type: "ADD_BOOKMARK", data: bookmarkData },
          );
          if (response) {
            setTargetUnavailable(false);
            // A delivered answer is final: a rejection must never bypass the newtab's quota guard.
            const savedId = response.status === "saved" && response.bookmarkId ? response.bookmarkId : null;
            setSaveState(savedId ? "saved" : "rejected");
            return savedId;
          }
          // No answer: fall through to storage.
        } catch { /* newtab not ready, fall through to storage */ }
      }

      // Fallback: write directly to storage (seq=0 sweep will sync on next newtab open)
      const bookmark = await storageService.addBookmark(bookmarkData);
      setTargetUnavailable(false);
      setSaveState("saved");
      return bookmark.id;
    } catch {
      setSaveState("error");
      setTimeout(() => setSaveState("idle"), 2000);
      return null;
    }
  };

  const handleSave = async () => {
    if (!tab?.url || saveState === "saving" || saveState === "saved") { return; }

    setSaveState("saving");
    // The capture starts with the save, while the activeTab grant from opening the popup covers the tab.
    const capture = captureAvailable && captureChecked && tab.id !== undefined && tab.windowId !== undefined
      ? captureTab({ id: tab.id, windowId: tab.windowId })
      : null;
    if (capture) {
      setCaptureOutcome("capturing");
    }
    const bookmarkId = await saveBookmark(tab);
    if (!capture) {
      return;
    }
    // A save that was refused or failed drops the capture.
    setCaptureOutcome(bookmarkId ? await finishBrowserCapture(capture, bookmarkId) : null);
  };
```

Replace:

```tsx
  const isNewTabPage =
    !tab?.url ||
    tab.url.startsWith("chrome://") ||
    tab.url.startsWith("chrome-extension://") ||
    tab.url === "";
```

with:

```tsx
  const isNewTabPage =
    !tab?.url ||
    tab.url.startsWith("chrome://") ||
    tab.url.startsWith("chrome-extension://") ||
    tab.url === "";

  let captureMessage: string | null = null;
  if (captureOutcome === "capturing") {
    captureMessage = t("popup_snapshotCapturing");
  } else if (captureOutcome === "queued") {
    captureMessage = t("popup_snapshotQueued");
  } else if (captureOutcome) {
    captureMessage = t("snapshotCapture_savedWithout", [t(CAPTURE_FAILURE_MESSAGES[captureOutcome])]);
  }
```

Replace:

```tsx
            <p className="font-medium text-sm">{t("popup_saved")}</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-[200px] truncate">
              {tab?.title}
            </p>
          </div>
```

with:

```tsx
            <p className="font-medium text-sm">{t("popup_saved")}</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-[200px] truncate">
              {tab?.title}
            </p>
          </div>
          {captureMessage && (
            <p role="status" className="text-xs text-muted-foreground max-w-[280px]">
              {captureMessage}
            </p>
          )}
```

Replace:

```tsx
          {/* Save button */}
          <Button
            onClick={handleSave}
```

with:

```tsx
          {captureAvailable && (
            <div className="flex items-start gap-2">
              <Checkbox
                id="popup-snapshot"
                checked={captureChecked}
                onCheckedChange={(checked) => setCaptureChecked(checked === true)}
                className="mt-0.5"
              />
              <div className="grid gap-0.5">
                <label htmlFor="popup-snapshot" className="text-sm leading-none">
                  {t("popup_snapshotOption")}
                </label>
                <p className="text-xs text-muted-foreground">{t("popup_snapshotOptionHint")}</p>
              </div>
            </div>
          )}

          {/* Save button */}
          <Button
            onClick={handleSave}
```

- [ ] **Step 4: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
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

with:

```json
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
  "popup_snapshotOption": {
    "message": "Snapshot this page as I see it"
  },
  "popup_snapshotOptionHint": {
    "message": "Includes what you see while signed in. Uploaded to your sync server only."
  },
  "popup_snapshotCapturing": {
    "message": "Saving a snapshot of this page…"
  },
  "popup_snapshotQueued": {
    "message": "Snapshot captured. It uploads when a TabSlate tab is open."
  },
  "snapshotCapture_savedWithout": {
    "message": "Saved without a snapshot: $1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotCapture_blocked": {
    "message": "this page doesn't let extensions read it."
  },
  "snapshotCapture_tooLarge": {
    "message": "the page is larger than 20 MB."
  },
  "snapshotCapture_failed": {
    "message": "the page couldn't be captured."
  },
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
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

with:

```json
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
  "popup_snapshotOption": {
    "message": "按我看到的样子为此页面保存快照"
  },
  "popup_snapshotOptionHint": {
    "message": "包括你登录后才能看到的内容，只上传到你的同步服务器。"
  },
  "popup_snapshotCapturing": {
    "message": "正在为此页面保存快照…"
  },
  "popup_snapshotQueued": {
    "message": "快照已抓取，会在打开 TabSlate 标签页时上传。"
  },
  "snapshotCapture_savedWithout": {
    "message": "已保存，但没有快照：$1",
    "placeholders": {
      "1": {
        "content": "$1"
      }
    }
  },
  "snapshotCapture_blocked": {
    "message": "此页面不允许扩展读取。"
  },
  "snapshotCapture_tooLarge": {
    "message": "页面超过 20 MB。"
  },
  "snapshotCapture_failed": {
    "message": "无法抓取此页面。"
  },
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
bun test test/popup-snapshot-capture.test.tsx test/popup-save-ack.test.tsx test/popup-tags.test.tsx
bun run compile
```

Expected:
- The new file passes: 8 tests.
- The existing popup tests still pass. Their stored session has no verified user, so the option never shows and the save works as before.
- `compile` prints no errors.

- [ ] **Step 6: Commit**

```bash
git add entrypoints/popup/App.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json \
  test/popup-snapshot-capture.test.tsx
git commit -m "feat(snapshots): snapshot pages from the popup as the user sees them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- entrypoints/popup/App.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/popup-snapshot-capture.test.tsx
```

---

### Task 11: Context menu captures

**Files:**
- Modify: `lib/browser/action-badge.ts`, `entrypoints/background.ts`
- Test: `test/action-badge-snapshot.test.ts`, `test/context-menu-snapshot-capture.test.ts` (both new)

**Interfaces:**
- Consumes: Task 9's `shouldAlwaysCapture`, `captureTab`, `finishBrowserCapture`, `BrowserCaptureFailure`, and `BrowserCaptureResult`; Task 10's `snapshotCapture_*` message keys.
- Produces:
  - `SaveBadgeKind` gains `"snapshot_blocked"`, `"snapshot_too_large"`, and `"snapshot_failed"`: an amber "✓" whose tooltip says why the page was saved without a snapshot.
  - With "Always snapshot from the page" on, "Save to TabSlate" on a page (not on a link) captures the page with the save and queues it under the saved bookmark, through the newtab or the storage fallback.

- [ ] **Step 1: Write the failing tests**

Create `test/action-badge-snapshot.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterEach, describe, expect, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";

const originalChrome = Reflect.get(globalThis, "chrome");
const messages: Record<string, string> = {
  snapshotCapture_savedWithout: "Saved without a snapshot: $1",
  snapshotCapture_tooLarge: "the page is larger than 20 MB.",
};

afterEach(() => {
  Reflect.set(globalThis, "chrome", originalChrome);
});

describe("flashSaveBadge for a save without its snapshot", () => {
  test("shows an amber check, says why in the tooltip, and then restores the action", async () => {
    const calls: Array<[string, object]> = [];
    Reflect.set(globalThis, "chrome", {
      i18n: {
        getMessage: (key: string, substitutions?: string[]) => (messages[key] ?? "").replace("$1", substitutions?.[0] ?? ""),
      },
      action: {
        getTitle: async () => "TabSlate",
        setTitle: async (details: object) => {
          calls.push(["setTitle", details]);
        },
        setBadgeText: async (details: object) => {
          calls.push(["setBadgeText", details]);
        },
        setBadgeBackgroundColor: async (details: object) => {
          calls.push(["setBadgeBackgroundColor", details]);
        },
      },
    });
    const { flashSaveBadge } = await importFresh<typeof import("@/lib/browser/action-badge")>("lib/browser/action-badge.ts");

    await flashSaveBadge(7, "snapshot_too_large", 5);

    expect(calls).toEqual([
      ["setBadgeBackgroundColor", { tabId: 7, color: "#d97706" }],
      ["setBadgeText", { tabId: 7, text: "✓" }],
      ["setTitle", { tabId: 7, title: "Saved without a snapshot: the page is larger than 20 MB." }],
    ]);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls.slice(3)).toEqual([
      ["setBadgeText", { tabId: 7, text: "" }],
      ["setTitle", { tabId: 7, title: "TabSlate" }],
    ]);
  });
});
```

Create `test/context-menu-snapshot-capture.test.ts`. It loads the background script the way `test/context-menu-save-ack.test.tsx` does, but answers `ADD_BOOKMARK` directly instead of rendering the new tab app:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { BrowserCapture, BrowserCaptureResult } from "@/lib/browser-capture";
import type { AddBookmarkResponse, ExtensionMessage } from "@/lib/messages";
import type { PendingSnapshotUpload } from "@/lib/snapshot-uploads";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";

type SaveHandler = (info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab) => Promise<void>;

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const originalDefineBackground = Reflect.get(globalThis, "defineBackground");
const event = { addListener: () => {}, removeListener: () => {} };
const badges: string[] = [];
const queued: PendingSnapshotUpload[] = [];
const fallbackWrites: Array<{ id: string }> = [];
const capturedPage: BrowserCapture = {
  html: "<html><body>Private</body></html>",
  url: "https://page.example.com/private",
  capturedAt: 1_790_000_000_000,
  screenshot: null,
};
const captured: BrowserCaptureResult = { ok: true, capture: capturedPage };
const captureTab = mock(async (_tab: { id: number; windowId: number }): Promise<BrowserCaptureResult> => captured);
let always = true;
let answerSave: () => Promise<AddBookmarkResponse | undefined> = async () => ({ status: "saved", bookmarkId: "bm-1" });
let handleSave: SaveHandler = async () => {};

const page: chrome.tabs.Tab = {
  id: 1, index: 0, pinned: false, highlighted: true, windowId: 7, active: true, incognito: false,
  selected: true, discarded: false, autoDiscardable: true, groupId: -1, frozen: false,
};
const pageClick: chrome.contextMenus.OnClickData = { menuItemId: "save-to-tabslate", editable: false };

beforeAll(async () => {
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbPut: async (_store: string, value: { id: string }) => {
      fallbackWrites.push(value);
    },
    idbGetAll: async () => [],
  });
  const realStorage = await importFresh<typeof import("@/lib/storage")>("lib/storage.ts");
  await replacer.replace("@/lib/storage", {
    ...realStorage,
    getWorkspaceState: async () => ({ activeWorkspaceId: "", workspaces: [], collections: [], tags: [] }),
  });
  const realBadge = await importFresh<typeof import("@/lib/browser/action-badge")>("lib/browser/action-badge.ts");
  await replacer.replace("@/lib/browser/action-badge", {
    ...realBadge,
    flashSaveBadge: async (_tabId: number, kind: string) => {
      badges.push(kind);
    },
  });
  const realAnalytics = await importFresh<typeof import("@/lib/analytics")>("lib/analytics.ts");
  await replacer.replace("@/lib/analytics", { ...realAnalytics, analytics: { init: async () => {}, track: () => {} } });
  const realSession = await importFresh<typeof import("@/lib/browser/storage-session")>("lib/browser/storage-session.ts");
  await replacer.replace("@/lib/browser/storage-session", {
    ...realSession,
    restrictSessionStorageToTrustedContexts: async () => {},
  });
  const realUploads = await importFresh<typeof import("@/lib/snapshot-uploads")>("lib/snapshot-uploads.ts");
  await replacer.replace("@/lib/snapshot-uploads", {
    ...realUploads,
    queueSnapshotUpload: async (pending: PendingSnapshotUpload) => {
      queued.push(pending);
    },
    notifySnapshotUploadQueued: () => {},
  });
  const realCapture = await importFresh<typeof import("@/lib/browser-capture")>("lib/browser-capture.ts");
  await replacer.replace("@/lib/browser-capture", {
    ...realCapture,
    shouldAlwaysCapture: async () => always,
    captureTab,
  });
  Reflect.set(globalThis, "chrome", {
    runtime: {
      getURL: (path: string) => `chrome-extension://test/${path}`,
      onInstalled: event,
      onStartup: event,
      onMessage: event,
      sendMessage: async () => {},
    },
    permissions: { onAdded: event, onRemoved: event, contains: async () => false },
    contextMenus: { onClicked: { addListener: (listener: SaveHandler) => { handleSave = listener; } } },
    commands: { onCommand: event },
    tabs: {
      query: async () => [{ id: 99 }],
      sendMessage: async (_tabId: number, message: ExtensionMessage | { type: "GET_PAGE_INFO" }) => {
        if (message.type === "GET_PAGE_INFO") {
          return { title: "Private page", url: "https://page.example.com/private" };
        }
        return answerSave();
      },
      onCreated: event,
      onRemoved: event,
      onUpdated: event,
      onActivated: event,
      onMoved: event,
    },
    scripting: { executeScript: async () => [] },
    tabGroups: { onCreated: event, onRemoved: event, onUpdated: event, onMoved: event },
    storage: { local: { get: async () => ({}) }, session: { get: async () => ({}) }, onChanged: event },
  });
  Reflect.set(globalThis, "defineBackground", (callback: () => void) => callback());
  await importFresh("entrypoints/background.ts");
});

afterAll(() => {
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  Reflect.set(globalThis, "defineBackground", originalDefineBackground);
});

beforeEach(() => {
  badges.length = 0;
  queued.length = 0;
  fallbackWrites.length = 0;
  captureTab.mockClear();
  captureTab.mockImplementation(async () => captured);
  always = true;
  answerSave = async () => ({ status: "saved", bookmarkId: "bm-1" });
});

describe("context menu snapshot captures", () => {
  test("with Always snapshot on, saving the page captures it and queues it under the new bookmark", async () => {
    await handleSave(pageClick, page);
    expect(captureTab).toHaveBeenCalledWith({ id: 1, windowId: 7 });
    expect(queued).toEqual([{ bookmarkId: "bm-1", ...capturedPage }]);
    expect(badges).toEqual(["saved"]);
  });

  test("saving a link on the page captures nothing", async () => {
    await handleSave({ ...pageClick, linkUrl: "https://other.example.com/" }, page);
    expect(captureTab).not.toHaveBeenCalled();
    expect(badges).toEqual(["saved"]);
  });

  test("with Always snapshot off, nothing is captured", async () => {
    always = false;
    await handleSave(pageClick, page);
    expect(captureTab).not.toHaveBeenCalled();
    expect(queued).toEqual([]);
  });

  test("a capture that fails still saves, and the badge says why", async () => {
    captureTab.mockImplementation(async () => ({ ok: false, reason: "too_large" }));
    await handleSave(pageClick, page);
    expect(badges).toEqual(["snapshot_too_large"]);
    expect(queued).toEqual([]);
  });

  test("a refused save drops the capture", async () => {
    answerSave = async () => ({ status: "rejected" });
    await handleSave(pageClick, page);
    expect(badges).toEqual([]);
    expect(queued).toEqual([]);
  });

  test("the storage fallback queues the capture under the stored bookmark", async () => {
    answerSave = async () => {
      throw new Error("newtab unavailable");
    };
    await handleSave(pageClick, page);
    expect(fallbackWrites).toHaveLength(1);
    expect(queued.map((pending) => pending.bookmarkId)).toEqual([fallbackWrites[0]?.id]);
    expect(badges).toEqual(["saved"]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test test/action-badge-snapshot.test.ts test/context-menu-snapshot-capture.test.ts
```

Expected:
- The badge test fails: today every kind but `saved` shows the duplicate's short word (empty in this test) instead of "✓", and only `duplicate` sets a tooltip.
- 3 of the 6 context-menu tests fail, because nothing is captured. The "link", "Always snapshot off", and "refused" tests already pass.

- [ ] **Step 3: Give the badge its new kinds**

Replace the whole of `lib/browser/action-badge.ts` with:

```ts
export type SaveBadgeKind = "saved" | "duplicate" | "snapshot_blocked" | "snapshot_too_large" | "snapshot_failed";

const BADGE_DURATION_MS = 3000;
const SAVED_COLOR = "#16a34a";
const WARNING_COLOR = "#d97706";

interface BadgeLook {
  color: string;
  text: () => string;
  /** The tooltip while the badge shows; without one, the action keeps its own title. */
  title?: () => string;
}

/** A save whose page could not be captured: an amber check, with why in the tooltip. */
function savedWithoutSnapshot(reasonKey: string): BadgeLook {
  return {
    color: WARNING_COLOR,
    text: () => "✓",
    title: () => chrome.i18n.getMessage("snapshotCapture_savedWithout", [chrome.i18n.getMessage(reasonKey)]),
  };
}

const LOOKS: Record<SaveBadgeKind, BadgeLook> = {
  saved: { color: SAVED_COLOR, text: () => "✓" },
  duplicate: {
    color: WARNING_COLOR,
    text: () => chrome.i18n.getMessage("badge_alreadySavedShort"),
    title: () => chrome.i18n.getMessage("badge_alreadySavedTitle"),
  },
  snapshot_blocked: savedWithoutSnapshot("snapshotCapture_blocked"),
  snapshot_too_large: savedWithoutSnapshot("snapshotCapture_tooLarge"),
  snapshot_failed: savedWithoutSnapshot("snapshotCapture_failed"),
};

interface BadgeFlash {
  timer?: ReturnType<typeof setTimeout>;
  defaultTitle?: string;
}

const activeFlashes = new Map<number, BadgeFlash>();

/**
 * Briefly marks the toolbar icon of one tab after a context-menu save. Badges
 * fit about four characters, so a duplicate shows a short word, and a save
 * without the page's snapshot an amber check, each with a full tooltip. Best
 * effort: failures are ignored.
 */
export async function flashSaveBadge(
  tabId: number,
  kind: SaveBadgeKind,
  durationMs = BADGE_DURATION_MS,
): Promise<void> {
  const look = LOOKS[kind];
  const previous = activeFlashes.get(tabId);
  if (previous?.timer !== undefined) {
    clearTimeout(previous.timer);
  }
  const flash: BadgeFlash = { defaultTitle: previous?.defaultTitle };
  activeFlashes.set(tabId, flash);
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: look.color });
    if (activeFlashes.get(tabId) !== flash) {
      return;
    }
    await chrome.action.setBadgeText({ tabId, text: look.text() });
    if (activeFlashes.get(tabId) !== flash) {
      return;
    }
    if (look.title) {
      flash.defaultTitle = await chrome.action.getTitle({});
      if (activeFlashes.get(tabId) !== flash) {
        return;
      }
      await chrome.action.setTitle({ tabId, title: look.title() });
    } else if (flash.defaultTitle !== undefined) {
      await chrome.action.setTitle({ tabId, title: flash.defaultTitle });
      flash.defaultTitle = undefined;
    }
  } catch {
    if (activeFlashes.get(tabId) === flash) {
      activeFlashes.delete(tabId);
    }
    return;
  }

  if (activeFlashes.get(tabId) !== flash) {
    return;
  }

  flash.timer = setTimeout(() => {
    if (activeFlashes.get(tabId) !== flash) {
      return;
    }
    activeFlashes.delete(tabId);
    void chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
    if (flash.defaultTitle !== undefined) {
      void chrome.action.setTitle({ tabId, title: flash.defaultTitle }).catch(() => {});
    }
  }, durationMs);
}
```

The `saved` and `duplicate` badges behave exactly as before, which `test/action-badge.test.ts` checks.

- [ ] **Step 4: Capture from the context menu**

In `entrypoints/background.ts`:

Replace:

```ts
import { flashSaveBadge } from "@/lib/browser/action-badge";
```

with:

```ts
import { flashSaveBadge, type SaveBadgeKind } from "@/lib/browser/action-badge";
import {
  captureTab,
  finishBrowserCapture,
  shouldAlwaysCapture,
  type BrowserCaptureFailure,
  type BrowserCaptureResult,
} from "@/lib/browser-capture";
```

Replace:

```ts
export default defineBackground(() => {
```

with:

```ts
/** The badge of a save whose page could not be captured, by why. */
const SNAPSHOT_FAILURE_BADGES: Record<BrowserCaptureFailure, SaveBadgeKind> = {
  blocked: "snapshot_blocked",
  too_large: "snapshot_too_large",
  failed: "snapshot_failed",
};

/**
 * Marks a context-menu save on the toolbar: a plain check, or, when the
 * page's capture failed, an amber one that says why. A capture is first
 * queued under the saved bookmark.
 */
async function flashSaved(tabId: number, bookmarkId: string, capture: Promise<BrowserCaptureResult> | null): Promise<void> {
  const outcome = capture ? await finishBrowserCapture(capture, bookmarkId) : null;
  await flashSaveBadge(tabId, outcome && outcome !== "queued" ? SNAPSHOT_FAILURE_BADGES[outcome] : "saved");
}

export default defineBackground(() => {
```

Replace:

```ts
    if (await resolveContextMenuSave(bookmarkData.url, loadContextMenuLibrary) === "duplicate") {
      await flashSaveBadge(tab.id, "duplicate");
      return;
    }

    // Primary path: send to newtab so syncEngine picks it up immediately
    const [newtabTab] = await chrome.tabs.query({ url: chrome.runtime.getURL("newtab.html") });
    if (newtabTab?.id) {
      try {
        const response = await chrome.tabs.sendMessage<ExtensionMessage, AddBookmarkResponse | undefined>(
          newtabTab.id, { type: "ADD_BOOKMARK", data: bookmarkData },
        );
        if (response?.status === "saved" && response.bookmarkId) {
          await flashSaveBadge(tab.id, "saved");
        }
```

with:

```ts
    if (await resolveContextMenuSave(bookmarkData.url, loadContextMenuLibrary) === "duplicate") {
      await flashSaveBadge(tab.id, "duplicate");
      return;
    }

    // With "Always snapshot from the page" on, saving the page itself (not a
    // link on it) captures it as the user sees it, while the click's
    // activeTab grant covers the tab.
    const capture = !info.linkUrl && await shouldAlwaysCapture()
      ? captureTab({ id: tab.id, windowId: tab.windowId })
      : null;

    // Primary path: send to newtab so syncEngine picks it up immediately
    const [newtabTab] = await chrome.tabs.query({ url: chrome.runtime.getURL("newtab.html") });
    if (newtabTab?.id) {
      try {
        const response = await chrome.tabs.sendMessage<ExtensionMessage, AddBookmarkResponse | undefined>(
          newtabTab.id, { type: "ADD_BOOKMARK", data: bookmarkData },
        );
        if (response?.status === "saved" && response.bookmarkId) {
          await flashSaved(tab.id, response.bookmarkId, capture);
        }
```

Replace:

```ts
    chrome.runtime.sendMessage({ type: "BOOKMARKS_CHANGED" } as ExtensionMessage).catch(() => {});
    await flashSaveBadge(tab.id, "saved");
  });
```

with:

```ts
    chrome.runtime.sendMessage({ type: "BOOKMARKS_CHANGED" } as ExtensionMessage).catch(() => {});
    await flashSaved(tab.id, fullBookmark.id, capture);
  });
```

`shouldAlwaysCapture()` reads the stored session before IndexedDB, so a guest's context-menu save, like the ones in `test/context-menu-save-ack.test.tsx`, never waits on the database.

- [ ] **Step 5: Run the tests to verify they pass**

```bash
bun test test/action-badge-snapshot.test.ts test/context-menu-snapshot-capture.test.ts
bun test test/action-badge.test.ts test/context-menu-save-ack.test.tsx test/context-menu-save.test.ts
bun run compile
```

Expected:
- The new files pass: 1 and 6 tests.
- The existing badge and context-menu tests still pass.
- `compile` prints no errors.

- [ ] **Step 6: Commit**

```bash
git add lib/browser/action-badge.ts entrypoints/background.ts test/action-badge-snapshot.test.ts \
  test/context-menu-snapshot-capture.test.ts
git commit -m "feat(snapshots): snapshot pages saved from the context menu

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/browser/action-badge.ts entrypoints/background.ts \
  test/action-badge-snapshot.test.ts test/context-menu-snapshot-capture.test.ts
```

---

### Task 12: The settings switch and the viewer's label

**Files:**
- Modify: `components/dashboard/snapshot/snapshot-settings.tsx`, `components/dashboard/snapshot/snapshot-viewer.tsx`, both `messages.json`, `test/snapshot-viewer.test.tsx` (append)
- Test: `test/snapshot-capture-setting.test.tsx` (new)

**Interfaces:**
- Consumes:
  - Task 9's `readAlwaysCapture` and `writeAlwaysCapture`;
  - C2-4's `SnapshotSettings`, `SnapshotViewer`, `useSnapshotsStore.showNotice`, the `snapshot_failed` message, and the viewer test helpers `showRow`, `showViewer`, and `makeSnapshot`;
  - Task 7's `Snapshot.source`.
- Produces:
  - Settings → General → Web snapshots: a switch labeled "Always snapshot from the page when saving with the popup or the context menu", off by default and stored on this device.
  - The viewer's toolbar says "Saved from your browser" for a ready snapshot with `source: "browser"`.
  - Message keys: `snapshotSettings_browserCapture`, `snapshotSettings_browserCaptureDesc`, `snapshotViewer_savedFromBrowser`.

- [ ] **Step 1: Write the failing tests**

Create `test/snapshot-capture-setting.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { PlanLimits } from "@/lib/api";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let alwaysAnswer = false;
let writeFails = false;
const writeAlwaysCapture = mock(async (_always: boolean) => {
  if (writeFails) {
    throw new Error("disk full");
  }
});
const showNotice = mock((_notice: { messageKey: string; tone: "success" | "error" }) => {});
let app: AppModules;
let SnapshotSettings: typeof import("@/components/dashboard/snapshot/snapshot-settings").SnapshotSettings;
let useSnapshotsStore: typeof import("@/store/snapshots-store").useSnapshotsStore;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;
let view: RenderResult | null = null;

const limits: PlanLimits = {
  max_workspaces: 1,
  max_bookmarks: 100,
  max_collections: 10,
  max_tags: 10,
  max_saved_groups: 5,
  trash_grace_days: 30,
  max_snapshot_storage_mb: 100,
};

beforeAll(async () => {
  setupDom();
  const storageArea = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  Reflect.set(globalThis, "chrome", { storage: { local: storageArea, session: storageArea }, runtime: { sendMessage: async () => {} } });
  app = await installAppModules(replacer);
  const realCapture = await importFresh<typeof import("@/lib/browser-capture")>("lib/browser-capture.ts");
  await replacer.replace("@/lib/browser-capture", {
    ...realCapture,
    readAlwaysCapture: async () => alwaysAnswer,
    writeAlwaysCapture,
  });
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
  alwaysAnswer = false;
  writeFails = false;
  writeAlwaysCapture.mockClear();
  showNotice.mockClear();
  useAuthStore.setState({
    serverUrl: "https://sync.test",
    accessToken: "token",
    refreshToken: "refresh",
    user: { id: "u", name: "U", email: "u@example.com", is_verified: true, created_at: 1, updated_at: 1 },
  });
  useSnapshotsStore.setState({ supported: true, readAuto: async () => true, writeAuto: async () => true, showNotice });
  usePlanStore.setState({ limits, snapshotStorageBytes: 0, fetchedAt: Date.now() });
});

const alwaysSwitch = () => getBySelector('[aria-label="snapshotSettings_browserCapture"]');

async function showSettings() {
  view = render(app, createElement(SnapshotSettings));
  await wait(0);
}

async function toggleAlways() {
  await act(async () => {
    alwaysSwitch().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
}

describe("Always snapshot from the page", () => {
  test("is off by default", async () => {
    await showSettings();
    expect(alwaysSwitch().getAttribute("aria-checked")).toBe("false");
  });

  test("shows the setting stored on this device", async () => {
    alwaysAnswer = true;
    await showSettings();
    expect(alwaysSwitch().getAttribute("aria-checked")).toBe("true");
  });

  test("turning it on stores it", async () => {
    await showSettings();
    await toggleAlways();
    expect(writeAlwaysCapture).toHaveBeenCalledWith(true);
    expect(alwaysSwitch().getAttribute("aria-checked")).toBe("true");
  });

  test("a change that cannot be stored switches back and says so", async () => {
    writeFails = true;
    await showSettings();
    await toggleAlways();
    expect(alwaysSwitch().getAttribute("aria-checked")).toBe("false");
    expect(showNotice).toHaveBeenCalledWith({ messageKey: "snapshot_failed", tone: "error" });
  });
});
```

Append to the end of `test/snapshot-viewer.test.tsx`:

```tsx
describe("browser captures in the viewer", () => {
  test("a snapshot saved from the browser says so next to its time", async () => {
    showRow(makeSnapshot("b1", { source: "browser" }));
    await showViewer();
    expect(document.body.textContent).toContain("snapshotViewer_savedFromBrowser");
  });

  test("a snapshot the server took does not", async () => {
    await showViewer();
    expect(document.body.textContent).not.toContain("snapshotViewer_savedFromBrowser");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test test/snapshot-capture-setting.test.tsx test/snapshot-viewer.test.tsx
```

Expected: the setting tests fail with `No element matches [aria-label="snapshotSettings_browserCapture"]`, and the first new viewer test fails at `toContain`. C2-4's viewer tests and the second new one pass.

- [ ] **Step 3: Add the switch**

The switch reads the setting when the section opens and stays disabled until it is known. It writes at once; a write that fails switches back and shows C2-4's "snapshot_failed" notice.

In `components/dashboard/snapshot/snapshot-settings.tsx`:

Replace:

```tsx
import { useTranslation } from "@/hooks/use-translation";
import { formatSnapshotSize, snapshotProgress } from "@/lib/snapshots";
```

with:

```tsx
import { useTranslation } from "@/hooks/use-translation";
import { readAlwaysCapture, writeAlwaysCapture } from "@/lib/browser-capture";
import { formatSnapshotSize, snapshotProgress } from "@/lib/snapshots";
```

Replace:

```tsx
  const [auto, setAuto] = React.useState<boolean | null>(null);
```

with:

```tsx
  const [auto, setAuto] = React.useState<boolean | null>(null);
  const [alwaysCapture, setAlwaysCapture] = React.useState<boolean | null>(null);
```

Replace:

```tsx
  const progress = React.useMemo(
```

with:

```tsx
  React.useEffect(() => {
    let current = true;
    void readAlwaysCapture().then((value) => {
      if (current) {
        setAlwaysCapture(value);
      }
    });
    return () => {
      current = false;
    };
  }, []);

  const progress = React.useMemo(
```

Replace:

```tsx
  const handleAutoChange = async (checked: boolean) => {
    setAuto(checked);
    if (!(await writeAuto(checked))) {
      setAuto(!checked);
      showNotice({ messageKey: "snapshot_failed", tone: "error" });
    }
  };
```

with:

```tsx
  const handleAutoChange = async (checked: boolean) => {
    setAuto(checked);
    if (!(await writeAuto(checked))) {
      setAuto(!checked);
      showNotice({ messageKey: "snapshot_failed", tone: "error" });
    }
  };

  const handleAlwaysCaptureChange = async (checked: boolean) => {
    setAlwaysCapture(checked);
    try {
      await writeAlwaysCapture(checked);
    } catch {
      setAlwaysCapture(!checked);
      showNotice({ messageKey: "snapshot_failed", tone: "error" });
    }
  };
```

Replace:

```tsx
          onCheckedChange={(checked) => void handleAutoChange(checked)}
          aria-label={t("snapshotSettings_auto")}
        />
      </div>
```

with:

```tsx
          onCheckedChange={(checked) => void handleAutoChange(checked)}
          aria-label={t("snapshotSettings_auto")}
        />
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-sm">{t("snapshotSettings_browserCapture")}</p>
          <p className="text-xs text-muted-foreground">{t("snapshotSettings_browserCaptureDesc")}</p>
        </div>
        <Switch
          checked={alwaysCapture === true}
          disabled={alwaysCapture === null}
          onCheckedChange={(checked) => void handleAlwaysCaptureChange(checked)}
          aria-label={t("snapshotSettings_browserCapture")}
        />
      </div>
```

- [ ] **Step 4: Label browser captures in the viewer**

In `components/dashboard/snapshot/snapshot-viewer.tsx`:

Replace:

```tsx
            {ready && snapshot.capturedAt !== null && (
              <span>{t("snapshotViewer_capturedAt", [formatSnapshotDate(snapshot.capturedAt)])}</span>
            )}
```

with:

```tsx
            {ready && snapshot.capturedAt !== null && (
              <span>{t("snapshotViewer_capturedAt", [formatSnapshotDate(snapshot.capturedAt)])}</span>
            )}
            {ready && snapshot.source === "browser" && <span>{t("snapshotViewer_savedFromBrowser")}</span>}
```

- [ ] **Step 5: Add the strings**

In `public/_locales/en/messages.json`:

Replace:

```json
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

with:

```json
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
  "snapshotSettings_browserCapture": {
    "message": "Always snapshot from the page when saving with the popup or the context menu"
  },
  "snapshotSettings_browserCaptureDesc": {
    "message": "Captures the page as you see it, including content behind your sign-in, and uploads it to your sync server. Applies to this device."
  },
  "snapshotViewer_savedFromBrowser": {
    "message": "Saved from your browser"
  },
```

In `public/_locales/zh_CN/messages.json`:

Replace:

```json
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

with:

```json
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
  "snapshotSettings_browserCapture": {
    "message": "使用弹出窗口或右键菜单保存时，总是从页面保存快照"
  },
  "snapshotSettings_browserCaptureDesc": {
    "message": "按你看到的样子抓取页面（包括登录后才能看到的内容），并上传到你的同步服务器。只对这台设备生效。"
  },
  "snapshotViewer_savedFromBrowser": {
    "message": "从你的浏览器保存"
  },
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
bun test test/snapshot-capture-setting.test.tsx test/snapshot-viewer.test.tsx test/snapshot-settings.test.tsx
bun run compile
```

Expected:
- The new tests pass: 4 setting tests and the 2 viewer tests.
- C2-4's settings and viewer tests still pass. In `test/snapshot-settings.test.tsx` the new switch comes after the automatic one, which its tests find first, and it stays disabled because the test's IndexedDB never answers.
- `compile` prints no errors.

- [ ] **Step 7: Commit**

```bash
git add components/dashboard/snapshot/snapshot-settings.tsx components/dashboard/snapshot/snapshot-viewer.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/snapshot-capture-setting.test.tsx \
  test/snapshot-viewer.test.tsx
git commit -m "feat(snapshots): add the Always snapshot setting and label browser captures

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/snapshot/snapshot-settings.tsx \
  components/dashboard/snapshot/snapshot-viewer.tsx public/_locales/en/messages.json \
  public/_locales/zh_CN/messages.json test/snapshot-capture-setting.test.tsx test/snapshot-viewer.test.tsx
```

---

### Task 13: Documentation and full verification

**Files:**
- Modify: `CLAUDE.md`, `ARCHITECTURE.md`, `README.md`, `lib/browser/data-collection-permissions.ts` (a comment)

**Interfaces:** none.

- [ ] **Step 1: Update CLAUDE.md**

In `CLAUDE.md`:

Replace:

```markdown
| `pending-snapshot-uploads` | `bookmarkId` | — | 浏览器抓取结果，等待书签到达服务器后上传（C2-5 使用） |
```

with:

```markdown
| `pending-snapshot-uploads` | `bookmarkId` | — | 浏览器抓取的页面（`PendingSnapshotUpload`：HTML、截图 ArrayBuffer、页面 URL、抓取时间），书签到达服务器后由 newtab 上传，超过 7 天丢弃 |
```

Replace:

```markdown
、`snapshots-supported`（服务端是否支持网页快照，随 pull 更新）；
```

with:

```markdown
、`snapshots-supported`（服务端是否支持网页快照，随 pull 更新；popup 与 background 也读取）、`snapshot-browser-capture`（设置里「总是从页面保存快照」，仅本机）；
```

Replace:

```markdown
| `AUTH_LOGOUT` | newtab → 其他扩展页面（其余 newtab、search popup） | `useAuthStore.logout()` 完成本地清理后广播，接收方调 `applyRemoteLogout()` 清除各自内存中的登录态 |
```

with:

```markdown
| `AUTH_LOGOUT` | newtab → 其他扩展页面（其余 newtab、search popup） | `useAuthStore.logout()` 完成本地清理后广播，接收方调 `applyRemoteLogout()` 清除各自内存中的登录态 |
| `SNAPSHOT_UPLOAD_QUEUED` | popup / background → newtab | 浏览器抓取写入 `pending-snapshot-uploads` 后广播（`notifySnapshotUploadQueued`），newtab 立即运行 `uploadPending()` |
```

In the "网页快照" bullet that C2-4 added, after its "可能失效与搜索" item:

Replace:

```markdown
    - **可能失效与搜索**：
```

with:

```markdown
    - **浏览器抓取**（`lib/browser-capture.ts`、`lib/page-capture.ts`、`lib/snapshot-uploads.ts`、`entrypoints/snapshot-capture.ts`）：
        - popup 的「按我看到的样子为此页面保存快照」只在 `snapshotCaptureAvailable()` 为 true 时显示（已验证账号、Firefox 账户数据同意、kv `snapshots-supported`；先读登录态，不必等 IndexedDB），默认勾选状态取设置里的「总是从页面保存快照」（kv `snapshot-browser-capture`，仅本机）；该设置开启时，右键「保存到 TabSlate」保存页面本身（不是链接）也会抓取。
        - 抓取与保存同时开始（`captureTab`）：先用 `tabs.captureVisibleTab` 截图并缩到 1280px 宽，再经 `chrome.scripting.executeScript` 注入 `snapshot-capture.js`（SingleFile core 1.6.28，AGPL），去掉脚本、iframe 与视频，最长 60 秒，超过 20 MiB 报 too_large；依赖 popup 打开或右键点击授予的 activeTab。
        - 保存拿到书签 ID 后由 `finishBrowserCapture` 写入 `pending-snapshot-uploads` 并广播 `SNAPSHOT_UPLOAD_QUEUED`；保存被拒绝时丢弃抓取。抓取失败照常保存书签，popup 写明原因，右键用琥珀色 ✓ 角标与提示说明。
        - newtab 的 `uploadPending()` 在每次 push/pull 成功后与收到消息时运行，一次只跑一个：书签 `seq > 0` 后经 `POST /snapshots/:bookmarkId/upload`（multipart）上传，接受即删除；超过 7 天或书签已不存在时丢弃；400/404/413 丢弃；`403 quota_exceeded` 丢弃并显示 `QuotaAlert`；其他失败保留并停止本轮。
        - 服务端把浏览器抓取记为 `source: "browser"`，查看器显示「从你的浏览器保存」；自动抓取不会覆盖它，手动「更新快照」会。
    - **可能失效与搜索**：
```

Replace:

```markdown
网页快照的请求与文件只往返于用户自己的同步服务器，属于已声明的账户数据，未获同意时快照入口全部隐藏，声明的类别不变；
```

with:

```markdown
网页快照的请求与文件只往返于用户自己的同步服务器，属于已声明的账户数据，未获同意时快照入口全部隐藏，声明的类别不变；用户选择的浏览器抓取会把页面内容（可能包括登录后才能看到的内容）上传到同一同步服务器，属于已声明的 `websiteContent`，同样只在同意后发送；
```

- [ ] **Step 2: Update ARCHITECTURE.md**

In `ARCHITECTURE.md`:

Replace:

```markdown
TabSlate 是一个 Chrome MV3 扩展，共有六个入口点（`entrypoints/`）。
```

with:

```markdown
TabSlate 是一个 Chrome MV3 扩展，共有七个入口点（`entrypoints/`）。
```

Replace:

```markdown
│   │   └── App.tsx      # 独立 React 树，不加载应用 store（仅经 useTranslation 用到 i18n-store）；打开时经 requestPageInfo（可借 activeTab 注入）预取 ogTitle/metaDescription/封面，保存时使用
```

with:

```markdown
│   │   └── App.tsx      # 独立 React 树，不加载应用 store（仅经 useTranslation 用到 i18n-store）；打开时经 requestPageInfo（可借 activeTab 注入）预取 ogTitle/metaDescription/封面，保存时使用；勾选「按我看到的样子为此页面保存快照」时随保存抓取页面，并以保存得到的书签 ID 放进 pending-snapshot-uploads
```

Replace:

```markdown
│   ├── background.ts    # Service Worker：tab 事件广播 + 右键菜单 + open-search 快捷键监听
```

with:

```markdown
│   ├── background.ts    # Service Worker：tab 事件广播 + 右键菜单（设置开启时保存页面并抓取）+ open-search 快捷键监听
```

Replace:

```markdown
│   └── content.ts       # 注入网页：
```

with:

```markdown
│   ├── snapshot-capture.ts  # unlisted script：保存书签时由 lib/browser-capture.ts 经 chrome.scripting.executeScript 注入标签页，用 SingleFile 把页面存成单个 HTML（去掉脚本、iframe 与视频）并返回给扩展
│   └── content.ts       # 注入网页：
```

Replace:

```markdown
│   ├── page-info.ts        # PageInfo、自包含的 readPageInfo()、requestPageInfo()（content script，必要时借 activeTab 注入）
```

with:

```markdown
│   ├── page-info.ts        # PageInfo、自包含的 readPageInfo()、requestPageInfo()（content script，必要时借 activeTab 注入）
│   ├── page-capture.ts     # capturePage()：在标签页内运行 SingleFile（snapshot-capture.js 的主体），超过 20 MiB 报 too_large
│   ├── browser-capture.ts  # 浏览器抓取：可用性（已验证账号、同意、服务端支持）、「总是从页面保存快照」设置、captureTab（截图 + 注入 SingleFile）、finishBrowserCapture（按书签 ID 入队）
```

Replace:

```markdown
│   ├── snapshot-reader.ts  # buildReaderDocument：
```

with:

```markdown
│   ├── snapshot-uploads.ts # pending-snapshot-uploads 队列与上传：书签到达服务器后上传，7 天过期，被拒绝或配额满时丢弃
│   ├── snapshot-reader.ts  # buildReaderDocument：
```

Replace:

```markdown
├── types/
│   └── prosopo.d.ts        # window.procaptcha 全局类型声明（captcha widget 页面使用）
```

with:

```markdown
├── types/
│   ├── prosopo.d.ts        # window.procaptcha 全局类型声明（captcha widget 页面使用）
│   └── single-file-core.d.ts  # single-file-core 入口 getPageData 的类型声明（snapshot-capture.js 使用）
```

Replace:

```markdown
| `AUTH_LOGOUT` | newtab | 其他扩展页面（其余 newtab、search popup） | `useAuthStore.logout()` 完成本地清理后广播，接收方调 `applyRemoteLogout()` 清除各自内存中的登录态 |
```

with:

```markdown
| `AUTH_LOGOUT` | newtab | 其他扩展页面（其余 newtab、search popup） | `useAuthStore.logout()` 完成本地清理后广播，接收方调 `applyRemoteLogout()` 清除各自内存中的登录态 |
| `SNAPSHOT_UPLOAD_QUEUED` | popup / background | newtab | 浏览器抓取已写入 `pending-snapshot-uploads`，newtab 立即运行 `useSnapshotsStore.uploadPending()` |
```

In the `useSnapshotsStore` row that C2-4 added:

Replace:

```markdown
`refresh()` 触发一次 pull |
```

with:

```markdown
`refresh()` 触发一次 pull；`uploadPending()` 在每次 push/pull 成功后与收到 `SNAPSHOT_UPLOAD_QUEUED` 时上传浏览器抓取 |
```

- [ ] **Step 3: Update README.md**

Replace:

```markdown
- Sync through a self-hosted TabSlate server or the official cloud service when you want your workspace on more than one device.
```

with:

```markdown
- Sync through a self-hosted TabSlate server or the official cloud service when you want your workspace on more than one device.
- Keep readable snapshots of saved pages on your sync server, and capture pages that need your sign-in straight from your browser when you choose to.
```

Replace:

```markdown
## Install TabSlate
```

with:

```markdown
## Privacy

Signed-in users' bookmarks sync to the server they choose: a self-hosted TabSlate server or the official cloud service. With web snapshots, that server visits bookmarked pages to save a copy, unless you turn automatic snapshots off in Settings. When you check "Snapshot this page as I see it" in the popup, or turn on "Always snapshot from the page" in Settings, the extension captures the page in your browser, including content you see only while signed in, and uploads it to that same server and nowhere else.

## Install TabSlate
```

Replace:

```markdown
TabSlate is licensed under the [GNU Affero General Public License v3.0](./LICENSE).
```

with:

```markdown
TabSlate is licensed under the [GNU Affero General Public License v3.0](./LICENSE). Browser captures use [SingleFile](https://github.com/gildas-lormeau/single-file-core) by Gildas Lormeau, also licensed under the AGPL (version 3 or later).
```

- [ ] **Step 4: Update the Firefox declaration comment**

The categories do not change: browser captures are page content sent under the existing account-data consent. The comment that lists what each category covers gains them.

In `lib/browser/data-collection-permissions.ts`:

Replace:

```ts
 * authenticationInfo), bookmark titles, descriptions, notes and cover URLs
 * (websiteContent), and server-side bookmark search queries (searchTerms).
```

with:

```ts
 * authenticationInfo), bookmark titles, descriptions, notes and cover URLs,
 * and the pages users choose to capture in the browser for web snapshots
 * (websiteContent), and server-side bookmark search queries (searchTerms).
```

- [ ] **Step 5: Run every check**

```bash
bun test
bun run compile
bun run build
bun run build:firefox
ls -l .output/chrome-mv3/snapshot-capture.js .output/firefox-mv3/snapshot-capture.js
```

Expected:
- `bun test` reports 0 fail, with about 55 more tests than after C2-4.
- `compile` prints no errors.
- Both builds finish, and each output has `snapshot-capture.js`.

If something fails, fix it in the task that owns the code, add a test for it, and run the checks again.

- [ ] **Step 6: Check browser captures in a browser**

Load `.output/chrome-mv3` (see CLAUDE.md). Sign in with a verified account to a server with snapshots on (C2-2's docker-compose setup), and keep a TabSlate tab open unless a step says otherwise.
1. **A signed-in page from the popup.**
   - Open a page that needs your sign-in, such as a private GitHub repository. The popup shows "Snapshot this page as I see it", unchecked.
   - Check it and save. The saved screen says "Saving a snapshot of this page…", then "Snapshot captured…".
   - The bookmark's viewer soon shows the page as you saw it: the reader version (if the page has an article), the screenshot, and the full-page archive, labeled "Saved from your browser".
   - The server's automatic capture of the same bookmark (it sees a sign-in page) does not replace it.
2. **Without a TabSlate tab.** Close every TabSlate tab, save a page with the option checked, then open a new tab. The capture uploads after the first sync.
3. **Always snapshot.**
   - Turn on Settings → General → Web snapshots → "Always snapshot from the page…". The popup opens with the option checked.
   - Right-click a page and choose "Save to TabSlate": the page is captured.
   - Right-click a link: nothing is captured.
4. **Failures.**
   - On the Chrome Web Store, the popup's save succeeds and says the page doesn't let extensions read it. With the setting on, a right-click save there shows an amber check whose tooltip says the same.
   - A very large page (over 20 MB) says it is larger than 20 MB.
5. **Updates.** "Update snapshot" from the bookmark menu replaces the browser capture with the server's (the label disappears).
6. **Full storage.** On a plan whose snapshot storage is full, a capture upload shows "Snapshot storage is full" and is dropped.
7. **Access.**
   - Signed out, or on a server without snapshots, the popup shows no option.
   - On Firefox (`.output/firefox-mv3`, loaded as a temporary add-on), the capture works after granting account-data consent, and the option disappears when it is revoked in about:addons.

- [ ] **Step 7: Commit**

```bash
git add CLAUDE.md ARCHITECTURE.md README.md lib/browser/data-collection-permissions.ts
git commit -m "docs: document browser captures for web snapshots

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- CLAUDE.md ARCHITECTURE.md README.md \
  lib/browser/data-collection-permissions.ts
```

- [ ] **Step 8: Report**

Report to the user:
- the commits in both repositories (`feat/web-snapshots`, not pushed);
- the `bun test` totals and the server's test runs, including whether the Cloud build check in Task 6 ran;
- the browser checks done and any not done;
- that the privacy policy in TabSlate-Landing (`src/app/[locale]/privacy-policy/page.tsx` and its messages) still needs to describe snapshots. Suggested wording, for the user to place there:
  - "Web snapshots. If your server has web snapshots turned on, it visits the pages you bookmark to keep a readable copy, unless you turn automatic snapshots off in TabSlate's settings."
  - "Browser captures. When you choose 'Snapshot this page as I see it', or turn on 'Always snapshot from the page', TabSlate saves the page in your browser, including content you see only while signed in, and uploads it to your own sync server. It is not sent anywhere else."
- that TabSlate Cloud needs no code change: its server and fetcher pick up the upload jobs once they are rebuilt with TabSlate-server's `feat/web-snapshots`.
