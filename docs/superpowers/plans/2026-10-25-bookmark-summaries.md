# Bookmark Summaries Implementation Plan (Sub-project H-1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give bookmarks a synced `summary` field, handled like B's notes, that users can write, edit, and clear by hand. H-2 fills it with the user's own AI service.

**Architecture:**
- **Server (TabSlate-server).**
  - A `bookmarks.summary` column and `model.Bookmark.Summary *string`. A push or REST update without the field keeps the stored summary, `""` clears it, and over-long summaries are rejected.
  - Pull and REST return the field.
  - Every search document (sync push, REST, workspace restore, `cmd/reindex`) carries the stored summary, and MeiliSearch searches it after notes.
- **Extension (TabSlate).**
  - `Bookmark.summary?: string` syncs through the bookmarks store and the workspace lifecycle aggregates, with the same push, merge, and confirmation rules as notes.
  - The bookmark form gains a Summary field.
  - The card's notes popover shows the summary, and local search matches it.

**Tech Stack:**
- Server: Go 1.25, pgx v5, Gin, meilisearch-go v0.36.2. No new modules.
- Extension: TypeScript (strict), React 19, Zustand 5, Radix popover and dialog, Bun test with happy-dom. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-21-local-ai-tagging-and-summaries-design.md`, section 7 ("Summaries"), the summary items of Testing, and "G's plain-text search covers summaries" under Roadmap Context. The AI features are H-2, `docs/superpowers/plans/2026-10-25-local-ai-features.md`.

## Global Constraints

- **Repositories, branches, and order.**
  - Tasks 1–3 are in `/Users/lieutenant/Documents/github/TabSlate-server`, on a new branch `feat/bookmark-summary` created from `main`.
  - Tasks 4–7 are in `/Users/lieutenant/Documents/github/TabSlate`, on a new branch `feat/bookmark-summary`. If `git merge-base --is-ancestor 547d509 main` succeeds, create it from `main`. Otherwise create it from `codex/dashboard-content-and-interaction`.
  - The server tasks come first, but the extension works against an older server too (see the compatibility table below).
  - Other sessions use these checkouts. Before the first task in each repository, run `git branch --show-current` and `git status --short`. If the tree has changes you did not make, stop and ask the user.
  - Do not push, open pull requests, merge, or use git worktrees.
  - The Replace blocks quote TabSlate-server's `main` at `1368d67` and TabSlate at `547d509`. If an old block differs slightly from the file, make the same change to the code as it is now, and keep the tests as written. This can happen when another plan landed first:
    - C2-2 also edits `internal/search/client.go`, `sync.go`, `bookmarks.go`, `model.go`, and `cmd/reindex/main.go`.
    - C2-4 also edits `components/dashboard/bookmark-card.tsx`. C2-5 and G-2 also edit the comment in `lib/browser/data-collection-permissions.ts`, and G-2 the Firefox bullet in `CLAUDE.md`.
    - G-1 replaces the store's search; Task 7 covers both cases.
- **Commits.**
  - Other sessions use these checkouts, so stage files by path: `git add <paths>`, then `git commit -m "…" -- <paths>`. Never `git add -A` or `git add .`.
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Secrets.** Both checkouts have `.env` files with real secrets, and so does TabSlate-cloud. Never print, copy, or stage them.
- **Server conventions.**
  - Run every Go command with `GOTOOLCHAIN=local`. `git diff go.mod go.sum` stays empty.
  - Use the standard `testing` package. The `internal/handler` tests need `TEST_DATABASE_URL` and skip without it. Run them only against the throwaway container from the Prerequisites, with `-p 1`.
  - CI runs `go build ./...`, `go vet ./...`, and `go test ./...` without a database; all three must pass.
  - Run `gofmt -l` on the Go files you change. Comments in Go are English; `CLAUDE.md` and `ARCHITECTURE.md` are Chinese.
- **Extension conventions (CLAUDE.md).**
  - Strict TypeScript without `any`. Avoid `as` and `!`. Use braces on every `if`, and `interface` for object shapes.
  - Use named exports for components, `handle…` for event handlers, and fine-grained Zustand selectors.
  - Never call `syncEngine?.enqueue` inside a `set()` updater. This plan adds no new enqueue calls.
  - Every new string goes into both `public/_locales/en/messages.json` and `public/_locales/zh_CN/messages.json`, with `[component]_[description]` keys.
  - The test files type-check with `bun run compile`, as every file in the repository does. Each task runs its own tests with `bun test <files>` and `bun run compile`. Task 7 runs `bun test`, `bun run compile`, `bun run build`, and `bun run build:firefox`.
- **Spec values, copied exactly:**
  - "`Bookmark` gains `summary?: string`, at most `MAX_BOOKMARK_SUMMARY_LENGTH = 2000` characters. A missing value means `""`, so no IndexedDB migration is needed."
  - "`mergeFromServer` uses `serverBookmark.summary ?? existing?.summary ?? ""`, so an older server never clears a summary."
  - "Both sync confirmation comparisons include it."
  - "On Firefox, summaries are synced under the account-data consent's `websiteContent` category."
  - "`ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS summary TEXT NOT NULL DEFAULT '';`"
  - "`model.Bookmark.Summary *string json:"summary,omitempty"`, and `BookmarkRequest.Summary` with `max=2000`."
  - "Over-long summaries are rejected per bookmark with `invalid_field`. A push without the field keeps the stored summary."
  - "Pull and REST return it, and MeiliSearch indexes it after notes."
  - "B's bookmark form gains a **Summary** field (a textarea) that users can edit or clear by hand."
  - "The card's notes popover gains a 'Summary' section. A bookmark with a summary but no notes still shows the button."
  - "G's plain-text search matches summaries, and F's exports include them."
  - "The summary travels in the `ADD_BOOKMARK` message and the IndexedDB fallback (`BookmarkInput.summary`)." This plan adds `BookmarkInput.summary`; H-2's popup sends it.
  - Compatibility: "New extension, old server: The server ignores `summary`. Summaries stay on the device that wrote them, and pulls never clear them." "Old extension, new server: Its pushes omit `summary`, so stored summaries are kept. It does not show them." "New extension, new server: Summaries sync."

## Notes on the Spec

1. **H is two plans.** This plan (H-1) adds the summary field: the server column, sync and REST, search, the form field, the card popover, and local search. Users can write summaries by hand once it lands. H-2 adds the AI settings, the requests, and the entry points that fill the field.
2. **Pushes omit a missing summary.** The spec says `toServerBookmark` "always sends `summary`". That line predates B's fix for notes. A bookmark that an older extension pulled is stored without the field; sending `""` for it after an upgrade would clear a summary that another device wrote. So summaries follow notes:
   - a record with the field sends it, including `""` to clear;
   - a record without it omits it, and the server keeps the stored summary.
   Both bookmark serializers do this: `toServerBookmark` in the bookmarks store, and `toBookmarkEntity` in `lib/workspace-lifecycle-coordinator.ts`, which pushes workspace aggregates.
3. **Lengths.** The form's `maxLength` counts UTF-16 code units and the server counts runes, as for notes. A summary of 2,000 code units never has more than 2,000 runes, so the server accepts whatever the form allows. The form shows a counter above 1,800 characters, as the notes field does above 9,000. H-2 cuts generated summaries to the same limit.
4. **The popover.**
   - One button per card. Notes come first, then the summary.
   - The summary is plain text, without the notes' links: it is written from the page, often by the AI, so it is not the user's own text.
   - A card with only a summary labels the button "Show summary". Its "Edit summary" button opens the form with the cursor in the summary, which needs a third `BookmarkFormFocus`, `"summary"`.
5. **Search.** Task 7 changes whichever local search exists: G-1's `textOf` in `lib/search-query.ts` once G-1 has landed, otherwise the store's `applySearch`.
   - In the second case, whoever runs G-1 later must add `bookmark.summary ?? ""` to `textOf`, and delete this plan's store test "search also matches summaries" together with the notes one. G-1's Task 4 replaces the notes test and deletes `applySearch`.
   - Running G-1 first avoids this. The spec lists G's search as covering summaries.
   - The server's search (MeiliSearch, which the search overlay uses) searches summaries after notes. Its results do not return them, as they do not return notes.
6. **No backfill.** The column starts empty on every row, so nothing needs reindexing when this ships. Documents gain summaries as bookmarks are pushed or edited, and `cmd/reindex` includes them in later rebuilds.
7. **A known limit, the same as for notes.** An older extension stores pulled bookmarks without their summaries. After that device upgrades, it shows those summaries only once the bookmark changes again on the server, because a pull returns only changes after the device's cursor. The spec's compatibility table asks for nothing more.
8. **F's exports.** F is not planned yet. Its plan must export `summary` with the other bookmark fields.

## How This Plan Was Checked

Nothing in this plan has been run, compiled, or applied. The server code was written against TabSlate-server `main` (`1368d67`). The extension code was written against TabSlate `547d509`, and Task 7's first variant against G-1's plan (`docs/superpowers/plans/2026-10-25-search-syntax.md`). A read-only script confirmed that the old text of every Replace block appears in the current file, or in text that an earlier task of this plan or G-1 adds. Expect small fixes during execution.

## File Structure

TabSlate-server:
- Create: `internal/handler/bookmark_summary_test.go`, `internal/search/settings_test.go`.
- Modify:
  - `db/schema.pg.sql` (append), `internal/model/model.go`;
  - `internal/handler/sync.go`, `internal/handler/bookmarks.go`, `internal/handler/workspace_lifecycle.go`;
  - `internal/search/types.go`, `internal/search/client.go`, `cmd/reindex/main.go`;
  - `internal/handler/bookmark_notes_test.go` (the test of the push's search document builder);
  - `CLAUDE.md`, `ARCHITECTURE.md`.

TabSlate-cloud: no changes. Task 3 builds and vets it, because it uses TabSlate-server through a `replace` directive.

TabSlate:
- Create: `test/bookmark-summary-i18n.test.ts`.
- Modify:
  - data and sync: `lib/types.ts`, `lib/api.ts`, `lib/storage.ts`, `lib/bookmark-utils.ts`, `store/bookmarks-store.ts`, `lib/sync-confirmation.ts`, `lib/workspace-lifecycle-coordinator.ts`, `lib/browser/data-collection-permissions.ts` (comment);
  - the form: `lib/bookmark-dialog-events.ts`, `components/dashboard/shared/bookmark-dialog.tsx`, `components/dashboard/shared/bookmark-form.tsx`;
  - the card: `components/dashboard/shared/bookmark-notes-popover.tsx`, `components/dashboard/bookmark-card.tsx`;
  - search: `lib/search-query.ts` once G-1 has landed, otherwise `store/bookmarks-store.ts`;
  - both `messages.json`, `CLAUDE.md`, `ARCHITECTURE.md`.
- Tests: `test/bookmark-sync-fields.test.ts`, `test/sync-confirmation.test.ts`, `test/workspace-lifecycle-coordinator.test.ts`, `test/storage-duplicates.test.ts`, `test/bookmark-form.test.tsx`, `test/bookmark-notes-popover.test.tsx`, `test/bookmark-summary-i18n.test.ts`, and `test/search-query-match.test.ts` once G-1 has landed.

## Prerequisites

- Docker (OrbStack on this machine; if `docker info` fails, ask the user to start it). Start a throwaway Postgres for the server's database tests:

```bash
docker run -d --rm --name tabslate-h1-test-pg -p 127.0.0.1:55435:5432 \
  -e POSTGRES_PASSWORD=h1test -e POSTGRES_DB=tabslate_test postgres:17-alpine
until docker exec tabslate-h1-test-pg pg_isready -U postgres -d tabslate_test; do sleep 1; done
```

If port 55435 is taken, pick another free port and use it in `TEST_DATABASE_URL` throughout. Every database test command below starts with `export TEST_DATABASE_URL='postgres://postgres:h1test@127.0.0.1:55435/tabslate_test?sslmode=disable'`. Stop the container with `docker stop tabslate-h1-test-pg` after Task 3.

```bash
cd /Users/lieutenant/Documents/github/TabSlate-server
git branch --show-current
git status --short
git switch -c feat/bookmark-summary main
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./...
```

Expected: the build and vet pass before any change.

---

### Task 1: Summaries through sync push and pull

**Files:**
- Create: `internal/handler/bookmark_summary_test.go`, `internal/search/settings_test.go`
- Modify: `db/schema.pg.sql` (append), `internal/model/model.go`, `internal/handler/sync.go`, `internal/search/types.go`, `internal/search/client.go`, `internal/handler/bookmark_notes_test.go`

**Interfaces:**
- Consumes: the notes test helpers in `internal/handler/bookmark_notes_test.go` (`pushNotesBookmarks`, `allowNextBookmarkPush`, `newFakeSearchIndex`, `pushIndexedBookmarks`) and the shared ones (`openSyncTestDB`, `insertAuthTestUser`, `pullSync`, `assertRejected`, `assertEntityCount`, `stringPtr`).
- Produces:
  - the column `bookmarks.summary TEXT NOT NULL DEFAULT ''`;
  - `model.MaxBookmarkSummaryLength = 2000` and `model.Bookmark.Summary *string` (`json:"summary,omitempty"`), nil when a client did not send it;
  - `search.BookmarkDoc.Summary string` (`json:"summary,omitempty"`), and `"summary"` after `"notes"` in the index's searchable attributes;
  - `syncBookmarkSearchDoc(userID string, bookmark model.Bookmark, storedNotes, storedSummary string) search.BookmarkDoc`;
  - the test helper `readStoredBookmarkSummary(t *testing.T, testDB *db.DB, bookmarkID string) string`.

- [ ] **Step 1: Write the failing tests**

Create `internal/handler/bookmark_summary_test.go`:

```go
package handler

import (
	"strings"
	"testing"

	"github.com/TabSlate-dev/TabSlate-server/db"
	"github.com/TabSlate-dev/TabSlate-server/internal/model"
)

func readStoredBookmarkSummary(t *testing.T, testDB *db.DB, bookmarkID string) string {
	t.Helper()
	var summary string
	if err := testDB.QueryRow(t.Context(), `SELECT summary FROM bookmarks WHERE id = $1`, bookmarkID).Scan(&summary); err != nil {
		t.Fatalf("read bookmark %s summary: %v", bookmarkID, err)
	}
	return summary
}

func TestSyncPushStoresKeepsAndClearsBookmarkSummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "sync-summary-store@example.com", password: "password123"})
	bookmark := model.Bookmark{ID: "summary-bookmark", Title: "Summary", URL: "https://summary.example.com"}

	withSummary := bookmark
	withSummary.Summary = stringPtr("A page about summaries.")
	if rejected := pushNotesBookmarks(t, testDB, userID, withSummary).Rejected; len(rejected) != 0 {
		t.Fatalf("rejected = %#v, want none", rejected)
	}
	if stored := readStoredBookmarkSummary(t, testDB, bookmark.ID); stored != "A page about summaries." {
		t.Fatalf("summary = %q, want the pushed summary", stored)
	}

	allowNextBookmarkPush(t, testDB, bookmark.ID)
	if rejected := pushNotesBookmarks(t, testDB, userID, bookmark).Rejected; len(rejected) != 0 {
		t.Fatalf("rejected = %#v, want none", rejected)
	}
	if stored := readStoredBookmarkSummary(t, testDB, bookmark.ID); stored != "A page about summaries." {
		t.Fatalf("summary = %q, want a push without a summary to keep it", stored)
	}

	allowNextBookmarkPush(t, testDB, bookmark.ID)
	cleared := bookmark
	cleared.Summary = stringPtr("")
	if rejected := pushNotesBookmarks(t, testDB, userID, cleared).Rejected; len(rejected) != 0 {
		t.Fatalf("rejected = %#v, want none", rejected)
	}
	if stored := readStoredBookmarkSummary(t, testDB, bookmark.ID); stored != "" {
		t.Fatalf("summary = %q, want it cleared", stored)
	}
}

func TestSyncPushNewBookmarkWithoutSummaryStoresEmptySummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "sync-summary-default@example.com", password: "password123"})

	pushNotesBookmarks(t, testDB, userID, model.Bookmark{ID: "no-summary", Title: "Plain", URL: "https://plain.example.com"})

	if stored := readStoredBookmarkSummary(t, testDB, "no-summary"); stored != "" {
		t.Fatalf("summary = %q, want empty", stored)
	}
}

func TestSyncPushRejectsOverlongBookmarkSummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "sync-summary-limit@example.com", password: "password123"})
	longest := strings.Repeat("摘", model.MaxBookmarkSummaryLength)
	tooLong := longest + "!"

	response := pushNotesBookmarks(t, testDB, userID,
		model.Bookmark{ID: "longest-summary", Title: "Longest", URL: "https://longest.example.com", Summary: &longest},
		model.Bookmark{ID: "too-long-summary", Title: "Too long", URL: "https://too-long.example.com", Summary: &tooLong},
	)

	assertRejected(t, response, model.Rejected{ID: "too-long-summary", Reason: model.RejectionReasonInvalidField, Type: "bookmark"})
	if len(response.Rejected) != 1 {
		t.Fatalf("rejected = %#v, want only the over-long bookmark", response.Rejected)
	}
	assertEntityCount(t, testDB, `SELECT COUNT(*) FROM bookmarks WHERE id = 'too-long-summary'`, 0)
	if stored := readStoredBookmarkSummary(t, testDB, "longest-summary"); stored != longest {
		t.Fatalf("summary length = %d runes, want %d", len([]rune(stored)), model.MaxBookmarkSummaryLength)
	}
}

func TestSyncPullReturnsBookmarkSummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "sync-summary-pull@example.com", password: "password123"})
	if _, err := testDB.Exec(t.Context(), `INSERT INTO user_sync_seq (user_id, seq) VALUES ($1, 2)`, userID); err != nil {
		t.Fatalf("insert user sync sequence: %v", err)
	}
	if _, err := testDB.Exec(t.Context(), `
		INSERT INTO bookmarks (id, user_id, collection_id, title, url, favicon_url, description,
		                       position, seq, is_trashed, created_at, updated_at, summary)
		VALUES ('pull-summary', $1, NULL, 'With summary', 'https://summary.example.com', '', '', 0, 1, 0, 1, 1, 'Pulled summary'),
		       ('pull-no-summary', $1, NULL, 'Without', 'https://plain.example.com', '', '', 0, 2, 0, 1, 1, DEFAULT)`,
		userID); err != nil {
		t.Fatalf("insert pull bookmarks: %v", err)
	}

	response := pullSync(t, testDB, userID, 0)

	byID := map[string]model.Bookmark{}
	for _, bookmark := range response.Entities.Bookmarks {
		byID[bookmark.ID] = bookmark
	}
	if got := byID["pull-summary"].Summary; got == nil || *got != "Pulled summary" {
		t.Fatalf("pull-summary summary = %v, want Pulled summary", got)
	}
	if got := byID["pull-no-summary"].Summary; got == nil || *got != "" {
		t.Fatalf("pull-no-summary summary = %v, want an empty string so clients can clear summaries", got)
	}
}

func TestBookmarkSummaryMigrationRunsTwice(t *testing.T) {
	testDB := openSyncTestDB(t)
	if err := db.Migrate(testDB); err != nil {
		t.Fatalf("second migrate: %v", err)
	}
	var summaryDefault, summaryNullable string
	if err := testDB.QueryRow(t.Context(), `
		SELECT column_default, is_nullable
		FROM information_schema.columns
		WHERE table_schema = current_schema() AND table_name = 'bookmarks' AND column_name = 'summary'`,
	).Scan(&summaryDefault, &summaryNullable); err != nil {
		t.Fatalf("read summary column: %v", err)
	}
	if summaryNullable != "NO" || !strings.HasPrefix(summaryDefault, "''") {
		t.Fatalf("summary default/nullable = %q/%q", summaryDefault, summaryNullable)
	}
}

// An older extension pushes no summary; the index must keep the stored one.
func TestSyncPushIndexesStoredSummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "sync-summary-index@example.com", password: "password123"})
	searchClient, index := newFakeSearchIndex(t)
	bookmark := model.Bookmark{ID: "indexed-summary", Title: "Indexed", URL: "https://indexed.example.com"}

	withSummary := bookmark
	withSummary.Summary = stringPtr("Stored summary")
	pushIndexedBookmarks(t, testDB, userID, searchClient, withSummary)
	if docs := index.next(t); len(docs) != 1 || docs[0].Summary != "Stored summary" {
		t.Fatalf("indexed = %#v, want the pushed summary", docs)
	}

	allowNextBookmarkPush(t, testDB, bookmark.ID)
	pushIndexedBookmarks(t, testDB, userID, searchClient, bookmark)
	if docs := index.next(t); len(docs) != 1 || docs[0].Summary != "Stored summary" {
		t.Fatalf("indexed = %#v, want the stored summary for a push without one", docs)
	}
}
```

In `internal/handler/bookmark_notes_test.go`, replace:

```go
func TestSyncBookmarkSearchDocUsesStoredNotes(t *testing.T) {
	collectionID := "collection"
	doc := syncBookmarkSearchDoc("user", model.Bookmark{
		ID: "bookmark", Title: "Title", URL: "https://doc.example.com", Description: "Description",
		CollectionID: &collectionID, IsArchived: true,
	}, "Stored notes")

	want := search.BookmarkDoc{
		ID: "bookmark", UserID: "user", Title: "Title", URL: "https://doc.example.com", Description: "Description",
		Notes: "Stored notes", CollectionID: "collection", IsArchived: true,
	}
```

with:

```go
func TestSyncBookmarkSearchDocUsesStoredNotesAndSummary(t *testing.T) {
	collectionID := "collection"
	doc := syncBookmarkSearchDoc("user", model.Bookmark{
		ID: "bookmark", Title: "Title", URL: "https://doc.example.com", Description: "Description",
		CollectionID: &collectionID, IsArchived: true,
	}, "Stored notes", "Stored summary")

	want := search.BookmarkDoc{
		ID: "bookmark", UserID: "user", Title: "Title", URL: "https://doc.example.com", Description: "Description",
		Notes: "Stored notes", Summary: "Stored summary", CollectionID: "collection", IsArchived: true,
	}
```

Create `internal/search/settings_test.go`. It needs no database: a fake MeiliSearch records the settings that `New` applies.

```go
package search

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestNewMakesNotesAndSummariesSearchable(t *testing.T) {
	searchable := make(chan []string, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/tasks/") {
			_, _ = io.WriteString(w, `{"uid":1,"indexUid":"bookmarks","status":"succeeded","type":"indexCreation","enqueuedAt":"2026-01-01T00:00:00Z"}`)
			return
		}
		if r.Method == http.MethodPatch && r.URL.Path == "/indexes/bookmarks/settings" {
			var settings struct {
				SearchableAttributes []string `json:"searchableAttributes"`
			}
			_ = json.NewDecoder(r.Body).Decode(&settings)
			searchable <- settings.SearchableAttributes
		}
		w.WriteHeader(http.StatusAccepted)
		_, _ = io.WriteString(w, `{"taskUid":1,"indexUid":"bookmarks","status":"enqueued","type":"settingsUpdate","enqueuedAt":"2026-01-01T00:00:00Z"}`)
	}))
	defer server.Close()

	New(server.URL, "")

	select {
	case attributes := <-searchable:
		want := []string{"title", "url", "description", "notes", "summary"}
		if strings.Join(attributes, ",") != strings.Join(want, ",") {
			t.Fatalf("searchable attributes = %v, want %v", attributes, want)
		}
	default:
		t.Fatal("New did not update the bookmarks index settings")
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export TEST_DATABASE_URL='postgres://postgres:h1test@127.0.0.1:55435/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./internal/handler/ -run 'Summary' -count=1
GOTOOLCHAIN=local go test ./internal/search/ -run TestNewMakesNotesAndSummariesSearchable -count=1
```

Expected:
- The handler package does not build: `model.Bookmark` has no field `Summary`, `model.MaxBookmarkSummaryLength` is undefined, `search.BookmarkDoc` has no field `Summary`, and `syncBookmarkSearchDoc` gets too many arguments.
- The search test FAILS with `searchable attributes = [title url description notes], want [title url description notes summary]`.

- [ ] **Step 3: Add the column and the model field**

Append to the end of `db/schema.pg.sql`:

```sql

-- Bookmark summary: a short plain-text summary of the page, written in the
-- extension by hand or with the user's own AI service. '' means no summary.
ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS summary TEXT NOT NULL DEFAULT '';
```

In `internal/model/model.go`, replace:

```go
// MaxBookmarkNotesLength is the longest note a bookmark may carry, in characters.
const MaxBookmarkNotesLength = 10000
```

with:

```go
// MaxBookmarkNotesLength is the longest note a bookmark may carry, in characters.
const MaxBookmarkNotesLength = 10000

// MaxBookmarkSummaryLength is the longest summary a bookmark may carry, in characters.
const MaxBookmarkSummaryLength = 2000
```

Also in `internal/model/model.go`, replace:

```go
	// ImageURL is the page's og:image URL; nil when a client did not send it,
	// and such writes keep the stored cover.
	ImageURL *string `json:"image_url,omitempty"`
}
```

with:

```go
	// ImageURL is the page's og:image URL; nil when a client did not send it,
	// and such writes keep the stored cover.
	ImageURL *string `json:"image_url,omitempty"`
	// Summary is nil when a client did not send it; such writes keep the stored summary.
	Summary *string `json:"summary,omitempty"`
}
```

- [ ] **Step 4: Validate, store, and return summaries in sync**

In `internal/handler/sync.go`, replace:

```go
		if bookmark.Notes != nil && utf8.RuneCountInString(*bookmark.Notes) > model.MaxBookmarkNotesLength {
			rejected = append(rejected, model.Rejected{
				ID: bookmark.ID, Reason: model.RejectionReasonInvalidField, Type: "bookmark",
			})
			continue
		}
```

with:

```go
		if bookmark.Notes != nil && utf8.RuneCountInString(*bookmark.Notes) > model.MaxBookmarkNotesLength {
			rejected = append(rejected, model.Rejected{
				ID: bookmark.ID, Reason: model.RejectionReasonInvalidField, Type: "bookmark",
			})
			continue
		}
		if bookmark.Summary != nil && utf8.RuneCountInString(*bookmark.Summary) > model.MaxBookmarkSummaryLength {
			rejected = append(rejected, model.Rejected{
				ID: bookmark.ID, Reason: model.RejectionReasonInvalidField, Type: "bookmark",
			})
			continue
		}
```

Also in `internal/handler/sync.go`, replace:

```go
			// A push without notes or image_url (an extension that predates them)
			// keeps the stored values; a push without edited_at records the server time.
			batch.Queue(`
				INSERT INTO bookmarks (id, user_id, collection_id, title, url, favicon_url, description,
				                       is_favorite, is_archived, is_trashed, position, seq, deleted_at, created_at, updated_at, tag_ids,
				                       notes, edited_at, image_url)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14,$15,COALESCE($16::text, ''),COALESCE($17::bigint, $14),COALESCE($18::text, ''))
				ON CONFLICT (id) DO UPDATE
				  SET collection_id=$3, title=$4, url=$5, favicon_url=$6, description=$7,
				      is_favorite=$8, is_archived=$9, is_trashed=$10, position=$11, seq=$12, deleted_at=$13, updated_at=$14, tag_ids=$15,
				      notes=COALESCE($16::text, bookmarks.notes), edited_at=COALESCE($17::bigint, $14),
				      image_url=COALESCE($18::text, bookmarks.image_url)
				WHERE bookmarks.user_id = $2 AND bookmarks.updated_at < $14
				RETURNING notes`,
				bm.ID, userID, bm.CollectionID, bm.Title, bm.URL, bm.FaviconURL, bm.Description,
				bm.IsFavorite, bm.IsArchived, bm.IsTrashed, bm.Position, seq, bm.DeletedAt, now, tagIDs,
				bm.Notes, bm.EditedAt, bm.ImageURL)
```

with:

```go
			// A push without notes, image_url, or summary (an extension that predates
			// them) keeps the stored values; a push without edited_at records the server time.
			batch.Queue(`
				INSERT INTO bookmarks (id, user_id, collection_id, title, url, favicon_url, description,
				                       is_favorite, is_archived, is_trashed, position, seq, deleted_at, created_at, updated_at, tag_ids,
				                       notes, edited_at, image_url, summary)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14,$15,COALESCE($16::text, ''),COALESCE($17::bigint, $14),COALESCE($18::text, ''),COALESCE($19::text, ''))
				ON CONFLICT (id) DO UPDATE
				  SET collection_id=$3, title=$4, url=$5, favicon_url=$6, description=$7,
				      is_favorite=$8, is_archived=$9, is_trashed=$10, position=$11, seq=$12, deleted_at=$13, updated_at=$14, tag_ids=$15,
				      notes=COALESCE($16::text, bookmarks.notes), edited_at=COALESCE($17::bigint, $14),
				      image_url=COALESCE($18::text, bookmarks.image_url), summary=COALESCE($19::text, bookmarks.summary)
				WHERE bookmarks.user_id = $2 AND bookmarks.updated_at < $14
				RETURNING notes, summary`,
				bm.ID, userID, bm.CollectionID, bm.Title, bm.URL, bm.FaviconURL, bm.Description,
				bm.IsFavorite, bm.IsArchived, bm.IsTrashed, bm.Position, seq, bm.DeletedAt, now, tagIDs,
				bm.Notes, bm.EditedAt, bm.ImageURL, bm.Summary)
```

Also in `internal/handler/sync.go`, replace:

```go
			var storedNotes string
			err := br.QueryRow().Scan(&storedNotes)
```

with:

```go
			var storedNotes, storedSummary string
			err := br.QueryRow().Scan(&storedNotes, &storedSummary)
```

Also in `internal/handler/sync.go`, replace:

```go
			searchUpserts = append(searchUpserts, syncBookmarkSearchDoc(userID, bm, storedNotes))
```

with:

```go
			searchUpserts = append(searchUpserts, syncBookmarkSearchDoc(userID, bm, storedNotes, storedSummary))
```

Also in `internal/handler/sync.go`, replace:

```go
                notes, edited_at, image_url
         FROM bookmarks WHERE user_id=$1 AND seq>$2 ORDER BY seq ASC`,
```

with:

```go
                notes, edited_at, image_url, summary
         FROM bookmarks WHERE user_id=$1 AND seq>$2 ORDER BY seq ASC`,
```

Also in `internal/handler/sync.go`, replace:

```go
			&bm.Seq, &bm.DeletedAt, &bm.CreatedAt, &bm.UpdatedAt, &bm.Notes, &bm.EditedAt, &bm.ImageURL); err != nil {
```

with:

```go
			&bm.Seq, &bm.DeletedAt, &bm.CreatedAt, &bm.UpdatedAt, &bm.Notes, &bm.EditedAt, &bm.ImageURL, &bm.Summary); err != nil {
```

Also in `internal/handler/sync.go`, replace:

```go
// syncBookmarkSearchDoc builds a pushed bookmark's search document from the
// notes stored by the upsert: a push from an extension that predates notes
// sends none, and the index must keep the stored ones.
func syncBookmarkSearchDoc(userID string, bookmark model.Bookmark, storedNotes string) search.BookmarkDoc {
	return search.BookmarkDoc{
		ID:           bookmark.ID,
		UserID:       userID,
		Title:        bookmark.Title,
		URL:          bookmark.URL,
		Description:  bookmark.Description,
		Notes:        storedNotes,
		CollectionID: derefStr(bookmark.CollectionID),
		IsArchived:   bookmark.IsArchived,
	}
}
```

with:

```go
// syncBookmarkSearchDoc builds a pushed bookmark's search document from the
// notes and summary stored by the upsert: a push from an extension that
// predates them sends none, and the index must keep the stored ones.
func syncBookmarkSearchDoc(userID string, bookmark model.Bookmark, storedNotes, storedSummary string) search.BookmarkDoc {
	return search.BookmarkDoc{
		ID:           bookmark.ID,
		UserID:       userID,
		Title:        bookmark.Title,
		URL:          bookmark.URL,
		Description:  bookmark.Description,
		Notes:        storedNotes,
		Summary:      storedSummary,
		CollectionID: derefStr(bookmark.CollectionID),
		IsArchived:   bookmark.IsArchived,
	}
}
```

- [ ] **Step 5: Add the summary to search documents and make it searchable**

In `internal/search/types.go`, replace:

```go
	Notes        string `json:"notes,omitempty"`
```

with:

```go
	Notes        string `json:"notes,omitempty"`
	Summary      string `json:"summary,omitempty"`
```

In `internal/search/client.go`, replace:

```go
		SearchableAttributes: []string{"title", "url", "description", "notes"},
```

with:

```go
		SearchableAttributes: []string{"title", "url", "description", "notes", "summary"},
```

`SearchBookmarks` keeps its `AttributesToRetrieve` list: results carry no summary, as they carry no notes.

- [ ] **Step 6: Run the tests to verify they pass**

```bash
export TEST_DATABASE_URL='postgres://postgres:h1test@127.0.0.1:55435/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./internal/handler/ -run 'Summary|Notes' -count=1
GOTOOLCHAIN=local go test ./internal/search/ -count=1
gofmt -l internal/model internal/handler internal/search
```

Expected: PASS, including the existing notes tests. `gofmt -l` prints nothing.

- [ ] **Step 7: Commit**

```bash
git add db/schema.pg.sql internal/model/model.go internal/handler/sync.go internal/search/types.go internal/search/client.go \
  internal/handler/bookmark_summary_test.go internal/handler/bookmark_notes_test.go internal/search/settings_test.go
git commit -m "feat(sync): store, sync, and index a bookmark summary

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- db/schema.pg.sql internal/model/model.go internal/handler/sync.go \
  internal/search/types.go internal/search/client.go internal/handler/bookmark_summary_test.go \
  internal/handler/bookmark_notes_test.go internal/search/settings_test.go
```

---

### Task 2: Summaries through the REST bookmark endpoints

**Files:**
- Modify: `internal/model/model.go`, `internal/handler/bookmarks.go`, `internal/handler/bookmark_summary_test.go`

**Interfaces:**
- Consumes: Task 1's `model.Bookmark.Summary`, `search.BookmarkDoc.Summary`, and `readStoredBookmarkSummary`; the notes test helpers `insertNotesCollection` and `marshalBookmarkRequest`; the shared `performHandlerRequest`, `performHandlerRequestWithParam`, `decodeHandlerResponse`, `fixedLimitsProvider`, `syncTestLimits`.
- Produces: `model.BookmarkRequest.Summary *string` (`json:"summary"`, `binding:"omitempty,max=2000"`). `GET /bookmarks` returns `summary`. `POST /bookmarks` stores it (`""` when absent) and returns it. `PUT /bookmarks/:id` keeps the stored summary when the field is absent and clears it on `""`. Both writes index the stored summary.

- [ ] **Step 1: Write the failing tests**

In `internal/handler/bookmark_summary_test.go`, replace:

```go
import (
	"strings"
	"testing"

	"github.com/TabSlate-dev/TabSlate-server/db"
	"github.com/TabSlate-dev/TabSlate-server/internal/model"
)
```

with:

```go
import (
	"net/http"
	"strings"
	"testing"

	"github.com/TabSlate-dev/TabSlate-server/db"
	"github.com/TabSlate-dev/TabSlate-server/internal/model"
	"github.com/TabSlate-dev/TabSlate-server/internal/pubsub"
)
```

Append to the end of `internal/handler/bookmark_summary_test.go`:

```go

func TestBookmarkRESTCarriesSummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "bookmark-rest-summary@example.com", password: "password123"})
	collectionID := "rest-summary-collection"
	insertNotesCollection(t, testDB, userID, "rest-summary-workspace", collectionID)
	handler := NewBookmarkHandler(testDB, nil, pubsub.NewInMemoryHub(), fixedLimitsProvider{limits: syncTestLimits()})

	var created model.Bookmark
	decodeHandlerResponse(t, performHandlerRequest(t, userID, http.MethodPost, "/bookmarks", marshalBookmarkRequest(t, model.BookmarkRequest{
		CollectionID: &collectionID, Title: "Doc", URL: "https://doc.example.com", Summary: stringPtr("First summary"),
	}), handler.Create), http.StatusCreated, &created)
	if created.Summary == nil || *created.Summary != "First summary" {
		t.Fatalf("created summary = %v, want First summary", created.Summary)
	}

	var plain model.Bookmark
	decodeHandlerResponse(t, performHandlerRequest(t, userID, http.MethodPost, "/bookmarks", marshalBookmarkRequest(t, model.BookmarkRequest{
		CollectionID: &collectionID, Title: "Plain", URL: "https://plain.example.com",
	}), handler.Create), http.StatusCreated, &plain)
	if stored := readStoredBookmarkSummary(t, testDB, plain.ID); stored != "" {
		t.Fatalf("summary = %q, want empty for a create without a summary", stored)
	}

	var listed []model.Bookmark
	decodeHandlerResponse(t, performHandlerRequest(t, userID, http.MethodGet, "/bookmarks", nil, handler.List), http.StatusOK, &listed)
	summaries := map[string]string{}
	for _, bookmark := range listed {
		if bookmark.Summary == nil {
			t.Fatalf("listed %s has no summary field", bookmark.ID)
		}
		summaries[bookmark.ID] = *bookmark.Summary
	}
	if summaries[created.ID] != "First summary" || summaries[plain.ID] != "" {
		t.Fatalf("listed summaries = %#v", summaries)
	}

	update := func(request model.BookmarkRequest) int {
		return performHandlerRequestWithParam(t, userID, http.MethodPut, "/bookmarks/"+created.ID,
			marshalBookmarkRequest(t, request), "id", created.ID, handler.Update).Code
	}
	if code := update(model.BookmarkRequest{CollectionID: &collectionID, Title: "Doc renamed", URL: "https://doc.example.com"}); code != http.StatusOK {
		t.Fatalf("update without a summary status = %d", code)
	}
	if stored := readStoredBookmarkSummary(t, testDB, created.ID); stored != "First summary" {
		t.Fatalf("summary = %q, want an update without a summary to keep it", stored)
	}
	if code := update(model.BookmarkRequest{CollectionID: &collectionID, Title: "Doc renamed", URL: "https://doc.example.com", Summary: stringPtr("")}); code != http.StatusOK {
		t.Fatalf("clearing update status = %d", code)
	}
	if stored := readStoredBookmarkSummary(t, testDB, created.ID); stored != "" {
		t.Fatalf("summary = %q, want it cleared", stored)
	}

	longest := strings.Repeat("摘", model.MaxBookmarkSummaryLength)
	if code := update(model.BookmarkRequest{CollectionID: &collectionID, Title: "Doc renamed", URL: "https://doc.example.com", Summary: &longest}); code != http.StatusOK {
		t.Fatalf("longest summary status = %d, want 200", code)
	}
	tooLong := longest + "!"
	if code := update(model.BookmarkRequest{CollectionID: &collectionID, Title: "Doc renamed", URL: "https://doc.example.com", Summary: &tooLong}); code != http.StatusBadRequest {
		t.Fatalf("over-long summary status = %d, want 400", code)
	}
	if stored := readStoredBookmarkSummary(t, testDB, created.ID); stored != longest {
		t.Fatalf("summary length = %d runes, want a rejected update to change nothing", len([]rune(stored)))
	}
}

// A REST update without a summary keeps it, in the index as in the table.
func TestBookmarkRESTUpdateIndexesStoredSummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "bookmark-rest-summary-index@example.com", password: "password123"})
	collectionID := "rest-summary-index-collection"
	insertNotesCollection(t, testDB, userID, "rest-summary-index-workspace", collectionID)
	searchClient, index := newFakeSearchIndex(t)
	handler := NewBookmarkHandler(testDB, searchClient, pubsub.NewInMemoryHub(), fixedLimitsProvider{limits: syncTestLimits()})

	var created model.Bookmark
	decodeHandlerResponse(t, performHandlerRequest(t, userID, http.MethodPost, "/bookmarks", marshalBookmarkRequest(t, model.BookmarkRequest{
		CollectionID: &collectionID, Title: "Doc", URL: "https://doc.example.com", Summary: stringPtr("First summary"),
	}), handler.Create), http.StatusCreated, &created)
	if docs := index.next(t); len(docs) != 1 || docs[0].Summary != "First summary" {
		t.Fatalf("indexed = %#v, want the created summary", docs)
	}

	recorder := performHandlerRequestWithParam(t, userID, http.MethodPut, "/bookmarks/"+created.ID,
		marshalBookmarkRequest(t, model.BookmarkRequest{CollectionID: &collectionID, Title: "Doc renamed", URL: "https://doc.example.com"}),
		"id", created.ID, handler.Update)
	if recorder.Code != http.StatusOK {
		t.Fatalf("update status = %d body=%s", recorder.Code, recorder.Body.String())
	}
	if docs := index.next(t); len(docs) != 1 || docs[0].Title != "Doc renamed" || docs[0].Summary != "First summary" {
		t.Fatalf("indexed = %#v, want the new title with the stored summary", docs)
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export TEST_DATABASE_URL='postgres://postgres:h1test@127.0.0.1:55435/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./internal/handler/ -run 'TestBookmarkREST.*Summary' -count=1
```

Expected: the package does not build: `model.BookmarkRequest` has no field `Summary`.

- [ ] **Step 3: Accept the field in requests**

In `internal/model/model.go`, replace:

```go
	ImageURL     *string `json:"image_url"   binding:"omitempty,max=2048"`
```

with:

```go
	ImageURL     *string `json:"image_url"   binding:"omitempty,max=2048"`
	Summary      *string `json:"summary"     binding:"omitempty,max=2000"`
```

`max` counts runes for strings, as `TestBookmarkRESTCreateNotesLimitCountsRunes` shows for notes.

- [ ] **Step 4: List, create, and update summaries**

In `internal/handler/bookmarks.go`, replace:

```go
	                 b.notes, b.edited_at, b.image_url
```

with:

```go
	                 b.notes, b.edited_at, b.image_url, b.summary
```

Also in `internal/handler/bookmarks.go`, replace:

```go
			&b.IsTrashed, &b.Position, &b.Seq, &b.CreatedAt, &b.UpdatedAt, &b.Notes, &b.EditedAt, &b.ImageURL); err != nil {
```

with:

```go
			&b.IsTrashed, &b.Position, &b.Seq, &b.CreatedAt, &b.UpdatedAt, &b.Notes, &b.EditedAt, &b.ImageURL, &b.Summary); err != nil {
```

Also in `internal/handler/bookmarks.go`, replace:

```go
	notes := derefStr(req.Notes)
```

with:

```go
	notes := derefStr(req.Notes)
	summary := derefStr(req.Summary)
```

Also in `internal/handler/bookmarks.go`, replace:

```go
			  description, is_favorite, is_archived, is_trashed, position, seq, created_at, updated_at, notes, edited_at, image_url)
			 VALUES ($1,$2,NULL,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$13,$12,$14)`,
			id, userID, req.Title, req.URL, req.FaviconURL,
			req.Description, req.IsFavorite, req.IsArchived, boolToInt(req.IsTrashed), req.Position, seq, now, notes, imageURL,
```

with:

```go
			  description, is_favorite, is_archived, is_trashed, position, seq, created_at, updated_at, notes, edited_at, image_url, summary)
			 VALUES ($1,$2,NULL,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$13,$12,$14,$15)`,
			id, userID, req.Title, req.URL, req.FaviconURL,
			req.Description, req.IsFavorite, req.IsArchived, boolToInt(req.IsTrashed), req.Position, seq, now, notes, imageURL, summary,
```

Also in `internal/handler/bookmarks.go`, replace:

```go
			  description, is_favorite, is_archived, is_trashed, position, seq, created_at, updated_at, notes, edited_at, image_url)
			 SELECT $1,$2,c.id,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14,$13,$15
```

with:

```go
			  description, is_favorite, is_archived, is_trashed, position, seq, created_at, updated_at, notes, edited_at, image_url, summary)
			 SELECT $1,$2,c.id,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14,$13,$15,$16
```

Also in `internal/handler/bookmarks.go`, replace:

```go
			id, userID, req.CollectionID, req.Title, req.URL, req.FaviconURL,
			req.Description, req.IsFavorite, req.IsArchived, boolToInt(req.IsTrashed), req.Position, seq, now, notes, imageURL,
```

with:

```go
			id, userID, req.CollectionID, req.Title, req.URL, req.FaviconURL,
			req.Description, req.IsFavorite, req.IsArchived, boolToInt(req.IsTrashed), req.Position, seq, now, notes, imageURL, summary,
```

Also in `internal/handler/bookmarks.go`, replace:

```go
			Notes:        notes,
			CollectionID: derefStr(req.CollectionID),
```

with:

```go
			Notes:        notes,
			Summary:      summary,
			CollectionID: derefStr(req.CollectionID),
```

Also in `internal/handler/bookmarks.go`, replace:

```go
		Notes: &notes, EditedAt: &now, ImageURL: &imageURL,
```

with:

```go
		Notes: &notes, EditedAt: &now, ImageURL: &imageURL, Summary: &summary,
```

Also in `internal/handler/bookmarks.go`, replace:

```go
	// Absent notes and image_url keep the stored values; the search document uses the stored notes.
	var storedNotes string
```

with:

```go
	// Absent notes, image_url, and summary keep the stored values; the search
	// document uses the stored notes and summary.
	var storedNotes, storedSummary string
```

Also in `internal/handler/bookmarks.go`, replace:

```go
		     notes=COALESCE($14::text, b.notes), edited_at=$11, image_url=COALESCE($15::text, b.image_url)
```

with:

```go
		     notes=COALESCE($14::text, b.notes), edited_at=$11, image_url=COALESCE($15::text, b.image_url),
		     summary=COALESCE($16::text, b.summary)
```

Also in `internal/handler/bookmarks.go`, replace:

```go
		 RETURNING b.notes`,
		req.CollectionID, req.Title, req.URL, req.FaviconURL, req.Description,
		req.IsFavorite, req.IsArchived, boolToInt(req.IsTrashed), req.Position, seq, now, id, userID, req.Notes, req.ImageURL,
	).Scan(&storedNotes)
```

with:

```go
		 RETURNING b.notes, b.summary`,
		req.CollectionID, req.Title, req.URL, req.FaviconURL, req.Description,
		req.IsFavorite, req.IsArchived, boolToInt(req.IsTrashed), req.Position, seq, now, id, userID, req.Notes, req.ImageURL, req.Summary,
	).Scan(&storedNotes, &storedSummary)
```

Also in `internal/handler/bookmarks.go`, replace:

```go
			Notes:        storedNotes,
			CollectionID: derefStr(req.CollectionID),
```

with:

```go
			Notes:        storedNotes,
			Summary:      storedSummary,
			CollectionID: derefStr(req.CollectionID),
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
export TEST_DATABASE_URL='postgres://postgres:h1test@127.0.0.1:55435/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./internal/handler/ -run 'Summary|Notes|TestBookmarkREST' -count=1
gofmt -l internal/model internal/handler
```

Expected: PASS, including the existing REST notes tests. `gofmt -l` prints nothing.

- [ ] **Step 6: Commit**

```bash
git add internal/model/model.go internal/handler/bookmarks.go internal/handler/bookmark_summary_test.go
git commit -m "feat(bookmarks): carry the summary through the REST endpoints

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- internal/model/model.go internal/handler/bookmarks.go \
  internal/handler/bookmark_summary_test.go
```

---

### Task 3: Restored and rebuilt search documents, server docs, and full checks

**Files:**
- Modify: `internal/handler/workspace_lifecycle.go`, `cmd/reindex/main.go`, `internal/handler/bookmark_summary_test.go`, `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:**
- Consumes: Task 1's `search.BookmarkDoc.Summary`; the notes helper `insertNotesCollection`; `workspaceSearchDocuments(ctx, tx, workspaceID)` and `restoreLegacyWorkspaceBookmarks(ctx, tx, userID, collectionIDs, minimumSeq, seq, now)` in `internal/handler/workspace_lifecycle.go`.
- Produces: workspace restores and `cmd/reindex` index the stored summary. The server documents the field.

- [ ] **Step 1: Write the failing tests**

In `internal/handler/bookmark_summary_test.go`, replace:

```go
import (
	"net/http"
	"strings"
	"testing"
```

with:

```go
import (
	"net/http"
	"strings"
	"testing"
	"time"
```

Append to the end of `internal/handler/bookmark_summary_test.go`:

```go

func TestWorkspaceSearchDocumentsIncludeSummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "workspace-search-summary@example.com", password: "password123"})
	insertNotesCollection(t, testDB, userID, "search-summary-workspace", "search-summary-collection")
	if _, err := testDB.Exec(t.Context(), `
		INSERT INTO bookmarks (id, user_id, collection_id, title, url, favicon_url, description,
		                       position, seq, is_trashed, created_at, updated_at, summary)
		VALUES ('search-summary-bookmark', $1, 'search-summary-collection', 'Indexed', 'https://indexed.example.com', '', '', 0, 1, 0, 1, 1, 'Indexed summary')`,
		userID); err != nil {
		t.Fatalf("insert bookmark: %v", err)
	}
	tx, err := testDB.Begin(t.Context())
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer tx.Rollback(t.Context())

	documents, err := workspaceSearchDocuments(t.Context(), tx, "search-summary-workspace")
	if err != nil {
		t.Fatalf("workspace search documents: %v", err)
	}
	if len(documents) != 1 || documents[0].Summary != "Indexed summary" {
		t.Fatalf("documents = %#v, want the bookmark with its summary", documents)
	}
}

func TestWorkspaceLegacyRestoreSearchDocumentsIncludeSummary(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "legacy-restore-summary@example.com", password: "password123"})
	insertNotesCollection(t, testDB, userID, "legacy-summary-workspace", "legacy-summary-collection")
	if _, err := testDB.Exec(t.Context(), `INSERT INTO bookmarks (id, user_id, collection_id, title, url, description, seq, is_trashed, summary)
		VALUES ('legacy-summary-bookmark', $1, 'legacy-summary-collection', 'Legacy summary', 'https://example.com', '', 1, 1, 'Restored summary')`, userID); err != nil {
		t.Fatalf("insert bookmark: %v", err)
	}
	tx, err := testDB.Begin(t.Context())
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer tx.Rollback(t.Context())

	documents, err := restoreLegacyWorkspaceBookmarks(t.Context(), tx, userID, []string{"legacy-summary-collection"}, 1, 2, time.Now().UnixMilli())
	if err != nil {
		t.Fatalf("restore legacy search documents: %v", err)
	}
	if len(documents) != 1 || documents[0].Summary != "Restored summary" {
		t.Fatalf("documents = %#v, want the restored summary", documents)
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
export TEST_DATABASE_URL='postgres://postgres:h1test@127.0.0.1:55435/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./internal/handler/ -run 'TestWorkspace.*SearchDocumentsIncludeSummary' -count=1
```

Expected: both FAIL: the documents have an empty `Summary`.

- [ ] **Step 3: Read summaries into restored and rebuilt documents**

In `internal/handler/workspace_lifecycle.go`, replace:

```go
		RETURNING id, user_id, title, url, COALESCE(description, ''), notes, collection_id, is_archived`,
```

with:

```go
		RETURNING id, user_id, title, url, COALESCE(description, ''), notes, summary, collection_id, is_archived`,
```

Also in `internal/handler/workspace_lifecycle.go`, replace:

```go
		SELECT b.id, b.user_id, b.title, b.url, COALESCE(b.description, ''), b.notes, b.collection_id, b.is_archived
```

with:

```go
		SELECT b.id, b.user_id, b.title, b.url, COALESCE(b.description, ''), b.notes, b.summary, b.collection_id, b.is_archived
```

Both queries scan into the same field list. Also in `internal/handler/workspace_lifecycle.go`, replace:

```go
			&document.Notes,
			&document.CollectionID,
			&document.IsArchived,
		); err != nil {
			return nil, fmt.Errorf("scan restored legacy workspace bookmark: %w", err)
```

with:

```go
			&document.Notes,
			&document.Summary,
			&document.CollectionID,
			&document.IsArchived,
		); err != nil {
			return nil, fmt.Errorf("scan restored legacy workspace bookmark: %w", err)
```

Also in `internal/handler/workspace_lifecycle.go`, replace:

```go
			&document.Notes,
			&document.CollectionID,
			&document.IsArchived,
		); err != nil {
			return nil, fmt.Errorf("scan workspace search document: %w", err)
```

with:

```go
			&document.Notes,
			&document.Summary,
			&document.CollectionID,
			&document.IsArchived,
		); err != nil {
			return nil, fmt.Errorf("scan workspace search document: %w", err)
```

In `cmd/reindex/main.go`, replace:

```go
		`SELECT id, user_id, title, url, COALESCE(description, ''), notes,
```

with:

```go
		`SELECT id, user_id, title, url, COALESCE(description, ''), notes, summary,
```

Also in `cmd/reindex/main.go`, replace:

```go
			&doc.Description, &doc.Notes, &doc.CollectionID, &doc.IsArchived); err != nil {
```

with:

```go
			&doc.Description, &doc.Notes, &doc.Summary, &doc.CollectionID, &doc.IsArchived); err != nil {
```

`cmd/reindex` has no tests; Step 6 builds and vets it.

- [ ] **Step 4: Run the tests to verify they pass**

```bash
export TEST_DATABASE_URL='postgres://postgres:h1test@127.0.0.1:55435/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./internal/handler/ -run 'Summary|Notes|Workspace' -count=1
```

Expected: PASS.

- [ ] **Step 5: Document the field**

In `CLAUDE.md`, replace:

```markdown
- **Bookmark notes / edited_at**：`bookmarks.notes TEXT NOT NULL DEFAULT ''`、`bookmarks.edited_at BIGINT`（可空）。`model.Bookmark.Notes *string` / `EditedAt *int64`，nil 表示客户端未发送：Push 与 REST 更新未发送 `notes` 时保留库中值（`COALESCE`），未发送 `edited_at` 时写服务端时间；超过 `model.MaxBookmarkNotesLength`（10,000 rune）的 Push 以 `invalid_field` 拒绝，REST 由 `binding:"max=10000"` 返回 400。搜索文档（sync push、REST、workspace 恢复、`cmd/reindex`）都使用库中备注。
```

with:

```markdown
- **Bookmark notes / edited_at**：`bookmarks.notes TEXT NOT NULL DEFAULT ''`、`bookmarks.edited_at BIGINT`（可空）。`model.Bookmark.Notes *string` / `EditedAt *int64`，nil 表示客户端未发送：Push 与 REST 更新未发送 `notes` 时保留库中值（`COALESCE`），未发送 `edited_at` 时写服务端时间；超过 `model.MaxBookmarkNotesLength`（10,000 rune）的 Push 以 `invalid_field` 拒绝，REST 由 `binding:"max=10000"` 返回 400。搜索文档（sync push、REST、workspace 恢复、`cmd/reindex`）都使用库中备注。
- **Bookmark summary**：`bookmarks.summary TEXT NOT NULL DEFAULT ''`，网页的简短纯文本摘要，由用户在扩展中手写或用自己配置的 AI 服务生成（服务端从不调用 AI，也看不到 AI 设置）。`model.Bookmark.Summary *string`，nil 表示客户端未发送：Push 与 REST 更新未发送时保留库中值，空字符串清除；超过 `model.MaxBookmarkSummaryLength`（2,000 rune）的 Push 以 `invalid_field` 拒绝该书签，REST 由 `binding:"max=2000"` 返回 400。Pull 与 REST 读取总是返回该字段。搜索文档（sync push、REST、workspace 恢复、`cmd/reindex`）都使用库中摘要；MeiliSearch 在 `notes` 之后搜索 `summary`，搜索结果不返回它。
```

In `ARCHITECTURE.md`, replace:

```markdown
- **书签备注与编辑时间**：`notes` 与 `edited_at` 是可选字段。Push 未携带 `notes`（旧扩展）时保留库中备注，未携带 `edited_at` 时写入服务端时间；`notes` 超过 10,000 字符（rune）时该书签以 `invalid_field` 拒绝。upsert `RETURNING notes`，搜索文档始终使用库中备注。`updated_at` 仍只用于 LWW，不受 `edited_at` 影响。Pull 与 REST 读取都返回两个字段；REST 更新未携带 `notes` 时保留原值
```

with:

```markdown
- **书签备注与编辑时间**：`notes` 与 `edited_at` 是可选字段。Push 未携带 `notes`（旧扩展）时保留库中备注，未携带 `edited_at` 时写入服务端时间；`notes` 超过 10,000 字符（rune）时该书签以 `invalid_field` 拒绝。upsert `RETURNING notes`，搜索文档始终使用库中备注。`updated_at` 仍只用于 LWW，不受 `edited_at` 影响。Pull 与 REST 读取都返回两个字段；REST 更新未携带 `notes` 时保留原值
- **书签摘要**：`summary` 是可选字段，规则与 `notes` 相同：Push 或 REST 更新未携带时保留库中值，空字符串清除；超过 2,000 字符（rune）时该书签以 `invalid_field` 拒绝（REST 为 400）。upsert `RETURNING notes, summary`，搜索文档始终使用库中摘要。Pull 与 REST 读取都返回该字段
```

Also in `ARCHITECTURE.md`, replace:

```markdown
书签字段超限：notes 超过 10,000 rune，或 image_url 不是合法的 http(s) 地址
```

with:

```markdown
书签字段超限：notes 超过 10,000 rune、summary 超过 2,000 rune，或 image_url 不是合法的 http(s) 地址
```

Also in `ARCHITECTURE.md`, replace:

```markdown
notes TEXT, edited_at BIGINT, image_url TEXT |
```

with:

```markdown
notes TEXT, edited_at BIGINT, image_url TEXT, summary TEXT |
```

Also in `ARCHITECTURE.md`, replace:

```markdown
`image_url` 封面地址（`NOT NULL DEFAULT ''`，最多 2,048 字符） |
```

with:

```markdown
`image_url` 封面地址（`NOT NULL DEFAULT ''`，最多 2,048 字符）；`summary` 网页摘要（`NOT NULL DEFAULT ''`，最多 2,000 字符） |
```

Also in `ARCHITECTURE.md`, replace:

```markdown
`SearchableAttributes: ["title", "url", "description", "notes"]`（搜索结果不返回 `notes`）
```

with:

```markdown
`SearchableAttributes: ["title", "url", "description", "notes", "summary"]`（搜索结果不返回 `notes` 与 `summary`）
```

- [ ] **Step 6: Run every server check, and build TabSlate-cloud**

```bash
cd /Users/lieutenant/Documents/github/TabSlate-server
gofmt -l internal cmd db
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./...
env -u TEST_DATABASE_URL GOTOOLCHAIN=local go test ./... -count=1
export TEST_DATABASE_URL='postgres://postgres:h1test@127.0.0.1:55435/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./... -count=1
git diff --exit-code go.mod go.sum
cd /Users/lieutenant/Documents/github/TabSlate-cloud
git status --short
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./...
env -u TEST_DATABASE_URL GOTOOLCHAIN=local go test ./... -count=1
git status --short
```

Expected:
- `gofmt -l` prints nothing, and every build, vet, and test passes, with and without the database.
- `git diff --exit-code go.mod go.sum` exits 0 in TabSlate-server.
- TabSlate-cloud builds against the changed server through its `replace` directive, and both of its `git status --short` runs print the same thing: the checks change no files there.

Then stop the database: `docker stop tabslate-h1-test-pg`.

- [ ] **Step 7: Commit**

```bash
cd /Users/lieutenant/Documents/github/TabSlate-server
git add internal/handler/workspace_lifecycle.go cmd/reindex/main.go internal/handler/bookmark_summary_test.go CLAUDE.md ARCHITECTURE.md
git commit -m "feat(search): index summaries in workspace restores and rebuilds

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- internal/handler/workspace_lifecycle.go cmd/reindex/main.go \
  internal/handler/bookmark_summary_test.go CLAUDE.md ARCHITECTURE.md
```

---

### Task 4: The summary in the bookmark model and sync

Set up the extension branch first:

```bash
cd /Users/lieutenant/Documents/github/TabSlate
git branch --show-current
git status --short
if git merge-base --is-ancestor 547d509 main; then git switch -c feat/bookmark-summary main; else git switch -c feat/bookmark-summary codex/dashboard-content-and-interaction; fi
bun install
bun run compile
```

Expected: the type check passes before any change.

**Files:**
- Modify: `lib/types.ts`, `lib/api.ts`, `lib/storage.ts`, `lib/bookmark-utils.ts`, `store/bookmarks-store.ts`, `lib/sync-confirmation.ts`, `lib/workspace-lifecycle-coordinator.ts`, `lib/browser/data-collection-permissions.ts`
- Test: `test/bookmark-sync-fields.test.ts`, `test/sync-confirmation.test.ts`, `test/workspace-lifecycle-coordinator.test.ts`, `test/storage-duplicates.test.ts`

**Interfaces:**
- Consumes: Task 1's wire field `summary` (absent on older servers).
- Produces:
  - `Bookmark.summary?: string` (a missing value means `""`), `"summary"` in `BookmarkBatchPatch`, `ServerBookmark.summary?: string`, `BookmarkInput.summary?: string`;
  - `MAX_BOOKMARK_SUMMARY_LENGTH = 2_000` in `lib/bookmark-utils.ts`;
  - both serializers (`toServerBookmark`, the coordinator's `toBookmarkEntity`) send `summary` when the record has the field and omit it otherwise;
  - `mergeFromServer` keeps the local summary when the server sends none; both confirmation checks compare summaries, a missing one counting as `""`;
  - `storageService.addBookmark` writes `summary: input.summary ?? ""`;
  - the `ADD_BOOKMARK` message's `data` (typed from `Bookmark`) can carry `summary`, which the new tab page's `addBookmark` keeps as given.

- [ ] **Step 1: Write the failing tests**

Append to the end of `test/bookmark-sync-fields.test.ts`:

```ts

describe("summaries", () => {
  test("adding a bookmark pushes its summary", () => {
    store().addBookmark({
      title: "Docs", url: "https://docs.example.com", description: "", summary: "A guide to the docs.",
      favicon: "", collectionId: "reading", tags: [], seq: 0,
    });
    expect(wireJson(pushedBookmarks()[0])).toHaveProperty("summary", "A guide to the docs.");
  });

  // An older extension stores pulled bookmarks without their summary. Pushing ""
  // for them after an upgrade would clear a summary another device wrote.
  test("bookmarks stored without a summary push none, so the server keeps the stored one", () => {
    seed([
      makeBookmark("pulled-by-older", { collectionId: "reading" }),
      makeBookmark("summarized", { collectionId: "reading", summary: "Keep" }),
    ]);

    store().updateBookmarks([
      { id: "pulled-by-older", patch: { collectionId: "inbox" } },
      { id: "summarized", patch: { collectionId: "inbox" } },
    ]);

    const pushed = new Map(pushedBookmarks().map((entity) => [entity.id, wireJson(entity)]));
    expect(pushed.get("pulled-by-older")).not.toHaveProperty("summary");
    expect(pushed.get("summarized")).toHaveProperty("summary", "Keep");
  });

  test("a cleared summary pushes an empty summary", () => {
    seed([makeBookmark("cleared", { collectionId: "reading", summary: "Old summary" })]);

    store().updateBookmark("cleared", { summary: "" });

    expect(store().bookmarks.get("cleared")?.summary).toBe("");
    expect(wireJson(pushedBookmarks()[0])).toHaveProperty("summary", "");
  });

  test("a batch patch changes the summary only when it differs", () => {
    seed([
      makeBookmark("same", { collectionId: "reading", summary: "Same" }),
      makeBookmark("missing", { collectionId: "reading" }),
    ]);

    store().updateBookmarks([
      { id: "same", patch: { summary: "Same" } },
      { id: "missing", patch: { summary: "" } },
    ]);
    expect(pushedBookmarks()).toEqual([]);

    store().updateBookmarks([{ id: "same", patch: { summary: "New" } }]);
    expect(store().bookmarks.get("same")?.summary).toBe("New");
    expect(pushedBookmarks().map((entity) => entity.summary)).toEqual(["New"]);
  });

  test("merging takes the server's summary, and an empty one clears the local summary", async () => {
    seed([
      makeBookmark("remote", { collectionId: "reading", summary: "local" }),
      makeBookmark("cleared", { collectionId: "reading", summary: "local" }),
    ]);
    await merge([serverBookmark("remote", { summary: "remote" }), serverBookmark("cleared", { summary: "" })]);
    expect(store().bookmarks.get("remote")?.summary).toBe("remote");
    expect(store().bookmarks.get("cleared")?.summary).toBe("");
  });

  test("merging keeps the local summary when the server predates summaries", async () => {
    seed([makeBookmark("b1", { collectionId: "reading", summary: "local" })]);
    await merge([serverBookmark("b1"), serverBookmark("new")]);
    expect(store().bookmarks.get("b1")?.summary).toBe("local");
    expect(store().bookmarks.get("new")?.summary).toBe("");
  });
});
```

Also in `test/bookmark-sync-fields.test.ts`, the confirmation tests build pushed entities with `entityFor`. Replace:

```ts
      notes: bookmark.notes ?? "",
      image_url: bookmark.imageUrl,
```

with:

```ts
      notes: bookmark.notes ?? "",
      summary: bookmark.summary,
      image_url: bookmark.imageUrl,
```

Also in `test/bookmark-sync-fields.test.ts`, replace:

```ts
    store().confirmBookmarkEntitySeqs([entityFor({ ...current, imageUrl: "https://cdn.example.com/old.png" })], 42);
    expect(store().bookmarks.get("b1")?.seq).toBe(0);
    store().confirmBookmarkEntitySeqs([entityFor(current)], 42);
    expect(store().bookmarks.get("b1")?.seq).toBe(42);
  });
});
```

with:

```ts
    store().confirmBookmarkEntitySeqs([entityFor({ ...current, imageUrl: "https://cdn.example.com/old.png" })], 42);
    expect(store().bookmarks.get("b1")?.seq).toBe(0);
    store().confirmBookmarkEntitySeqs([entityFor(current)], 42);
    expect(store().bookmarks.get("b1")?.seq).toBe(42);
  });

  test("a push of an older summary does not confirm the newer local bookmark", () => {
    const current = makeBookmark("b1", { collectionId: "reading", summary: "new", updatedAt: 200 });
    seed([current]);

    store().confirmBookmarkEntitySeqs([entityFor({ ...current, summary: "old" })], 42);
    expect(store().bookmarks.get("b1")?.seq).toBe(0);
    store().confirmBookmarkEntitySeqs([entityFor(current)], 42);
    expect(store().bookmarks.get("b1")?.seq).toBe(42);
  });
});
```

In `test/sync-confirmation.test.ts`, replace:

```ts
  test("bookmark covers must match without conflating unknown and explicitly empty", () => {
```

with:

```ts
  test("bookmark summaries must match the stored bookmark", () => {
    const bookmark = cases.find((confirmationCase) => confirmationCase.store === "bookmarks");
    if (!bookmark) {
      throw new Error("bookmark fixture is missing");
    }
    const { store, persisted, pushed } = bookmark;
    expect(matchesPersistedSyncEntity(store, { ...persisted, summary: "local" }, pushed, [], [])).toBe(false);
    expect(matchesPersistedSyncEntity(store, { ...persisted, summary: "local" }, { ...pushed, summary: "local" }, [], [])).toBe(true);
    expect(matchesPersistedSyncEntity(store, { ...persisted, summary: "" }, pushed, [], [])).toBe(true);
  });

  test("bookmark covers must match without conflating unknown and explicitly empty", () => {
```

In `test/workspace-lifecycle-coordinator.test.ts`, replace:

```ts
  test("keeps every deferred tag and refreshes referenced unsynced tags in the child phase", () => {
```

with:

```ts
  test("aggregate bookmarks carry the summary, so their push confirms the stored records", () => {
    const base: Bookmark = {
      id: "",
      title: "Summarized",
      url: "https://example.com",
      description: "",
      favicon: "",
      collectionId: "collection-summary",
      tags: [],
      createdAt: "2026-08-25T00:00:00.000Z",
      isFavorite: false,
      seq: 0,
    };
    const summarized: Bookmark = { ...base, id: "bookmark-summarized", summary: "A short summary." };
    const cleared: Bookmark = { ...base, id: "bookmark-cleared", summary: "" };
    const legacy: Bookmark = { ...base, id: "bookmark-legacy" };
    const aggregate = buildWorkspaceLifecycleAggregatePayload("workspace-summary", {
      workspace: { id: "workspace-summary", name: "Summary", color: "blue", position: 0, seq: 0, deletedAt: 10 },
      collections: [{
        id: "collection-summary",
        workspaceId: "workspace-summary",
        name: "Summary",
        icon: "folder",
        position: 0,
        seq: 0,
      }],
      activeBookmarks: [summarized, legacy],
      archivedBookmarks: [cleared],
      trashedBookmarks: [],
      tags: [],
      groups: [],
      groupTabs: [],
      deferred: emptyPayload(),
    });
    const pushed = new Map(aggregate.bookmarksPayload.entities.bookmarks.map((entity) => [entity.id, entity]));
    const wire = (id: string): Record<string, unknown> => JSON.parse(JSON.stringify(pushed.get(id) ?? {}));

    expect(wire("bookmark-summarized")).toHaveProperty("summary", "A short summary.");
    expect(wire("bookmark-cleared")).toHaveProperty("summary", "");
    expect(wire("bookmark-legacy")).not.toHaveProperty("summary");
    const summarizedEntity = pushed.get("bookmark-summarized");
    if (!summarizedEntity) {
      throw new Error("bookmark-summarized was not pushed");
    }
    expect(matchesPersistedSyncEntity("bookmarks", summarized, summarizedEntity, [], [])).toBe(true);
  });

  test("keeps every deferred tag and refreshes referenced unsynced tags in the child phase", () => {
```

In `test/storage-duplicates.test.ts`, replace:

```ts
  test("writes the note and stamps the edit time", async () => {
```

with:

```ts
  test("writes the summary, and an empty summary when there is none", async () => {
    const summarized = await storageService.addBookmark({
      title: "Page", url: "https://example.com/summarized", favicon: "", collectionId: "reading",
      summary: "A short summary.",
    });
    const plain = await storageService.addBookmark({
      title: "Page", url: "https://example.com/unsummarized", favicon: "", collectionId: "reading",
    });
    expect(summarized.summary).toBe("A short summary.");
    expect(plain.summary).toBe("");
    expect(puts.at(-1)).toEqual(plain);
  });

  test("writes the note and stamps the edit time", async () => {
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/bookmark-sync-fields.test.ts test/sync-confirmation.test.ts test/workspace-lifecycle-coordinator.test.ts test/storage-duplicates.test.ts`

Expected: the 10 new tests FAIL and the existing ones pass.
- The pushes carry no `summary`, because neither serializer maps it.
- `updateBookmarks` ignores the field, so "New" is never stored.
- Merged bookmarks lose the field.
- Both confirmation checks ignore it, so the older summary confirms.
- The IndexedDB fallback writes no summary.

- [ ] **Step 3: Add the field to the types and the fallback write**

In `lib/types.ts`, replace:

```ts
  /** Plain-text notes; a missing value means "". */
  notes?: string;
```

with:

```ts
  /** Plain-text notes; a missing value means "". */
  notes?: string;
  /** A short plain-text summary of the page; a missing value means "". */
  summary?: string;
```

Also in `lib/types.ts`, replace:

```ts
  Pick<Bookmark, "title" | "url" | "description" | "notes" | "imageUrl" | "collectionId" | "tags" | "isFavorite">
```

with:

```ts
  Pick<Bookmark, "title" | "url" | "description" | "notes" | "summary" | "imageUrl" | "collectionId" | "tags" | "isFavorite">
```

In `lib/api.ts`, replace:

```ts
  /** Absent when the server predates notes. */
  notes?: string;
```

with:

```ts
  /** Absent when the server predates notes. */
  notes?: string;
  /** Absent when the server predates summaries. */
  summary?: string;
```

In `lib/storage.ts`, replace:

```ts
  notes?: string;
  imageUrl?: string;
  collectionId: string;
```

with:

```ts
  notes?: string;
  summary?: string;
  imageUrl?: string;
  collectionId: string;
```

Also in `lib/storage.ts`, replace:

```ts
      notes: input.notes ?? "",
```

with:

```ts
      notes: input.notes ?? "",
      summary: input.summary ?? "",
```

In `lib/bookmark-utils.ts`, replace:

```ts
/** The longest note a bookmark may carry, in UTF-16 code units (what `maxLength` counts). */
export const MAX_BOOKMARK_NOTES_LENGTH = 10_000;
```

with:

```ts
/** The longest note a bookmark may carry, in UTF-16 code units (what `maxLength` counts). */
export const MAX_BOOKMARK_NOTES_LENGTH = 10_000;

/** The longest summary a bookmark may carry, in UTF-16 code units; the server allows 2,000 characters. */
export const MAX_BOOKMARK_SUMMARY_LENGTH = 2_000;
```

- [ ] **Step 4: Push, patch, confirm, and merge summaries in the store**

In `store/bookmarks-store.ts`, replace:

```ts
    // A record without notes (one an older extension pulled) omits them, so the
    // server keeps the stored notes instead of clearing them; "" still clears.
    notes: b.notes,
```

with:

```ts
    // A record without notes or a summary (one an older extension pulled)
    // omits them, so the server keeps the stored values instead of clearing
    // them; "" still clears.
    notes: b.notes,
    summary: b.summary,
```

Also in `store/bookmarks-store.ts`, replace:

```ts
    (patch.notes !== undefined && patch.notes !== (bookmark.notes ?? "")) ||
```

with:

```ts
    (patch.notes !== undefined && patch.notes !== (bookmark.notes ?? "")) ||
    (patch.summary !== undefined && patch.summary !== (bookmark.summary ?? "")) ||
```

Also in `store/bookmarks-store.ts`, replace:

```ts
    notes: patch.notes ?? bookmark.notes,
```

with:

```ts
    notes: patch.notes ?? bookmark.notes,
    summary: patch.summary ?? bookmark.summary,
```

Also in `store/bookmarks-store.ts`, replace:

```ts
    (entity.notes ?? "") === (bookmark.notes ?? "") &&
```

with:

```ts
    (entity.notes ?? "") === (bookmark.notes ?? "") &&
    (entity.summary ?? "") === (bookmark.summary ?? "") &&
```

Also in `store/bookmarks-store.ts`, replace:

```ts
            // A server that predates notes sends none; never clear local notes for that.
            notes: serverBookmark.notes ?? existing?.notes ?? "",
```

with:

```ts
            // A server that predates notes sends none; never clear local notes for that.
            notes: serverBookmark.notes ?? existing?.notes ?? "",
            // The same holds for summaries.
            summary: serverBookmark.summary ?? existing?.summary ?? "",
```

`addBookmark`, `addBookmarks`, and `updateBookmark` spread their input, so they keep a `summary` they are given without changes.

- [ ] **Step 5: Confirm and push summaries outside the store**

In `lib/sync-confirmation.ts`, replace:

```ts
    (readString(record, "notes") ?? "") === (entity.notes ?? "") &&
```

with:

```ts
    (readString(record, "notes") ?? "") === (entity.notes ?? "") &&
    (readString(record, "summary") ?? "") === (entity.summary ?? "") &&
```

In `lib/workspace-lifecycle-coordinator.ts`, replace:

```ts
    // Same rule as the bookmarks store's push: a record without notes omits them.
    notes: bookmark.notes,
```

with:

```ts
    // Same rule as the bookmarks store's push: a record without notes or a
    // summary omits them.
    notes: bookmark.notes,
    summary: bookmark.summary,
```

- [ ] **Step 6: Name summaries in the Firefox declaration comment**

Summaries are website content sent under the existing account-data consent, so the categories do not change. In `lib/browser/data-collection-permissions.ts`, replace:

```ts
descriptions, notes and cover URLs
```

with:

```ts
descriptions, notes, summaries and cover URLs
```

- [ ] **Step 7: Run the tests and the type check**

Run: `bun test test/bookmark-sync-fields.test.ts test/sync-confirmation.test.ts test/workspace-lifecycle-coordinator.test.ts test/storage-duplicates.test.ts test/popup-save-ack.test.tsx test/context-menu-save-ack.test.tsx`
Expected: PASS.

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add lib/types.ts lib/api.ts lib/storage.ts lib/bookmark-utils.ts store/bookmarks-store.ts lib/sync-confirmation.ts \
  lib/workspace-lifecycle-coordinator.ts lib/browser/data-collection-permissions.ts test/bookmark-sync-fields.test.ts \
  test/sync-confirmation.test.ts test/workspace-lifecycle-coordinator.test.ts test/storage-duplicates.test.ts
git commit -m "feat(bookmarks): sync a summary field the way notes sync

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/types.ts lib/api.ts lib/storage.ts lib/bookmark-utils.ts \
  store/bookmarks-store.ts lib/sync-confirmation.ts lib/workspace-lifecycle-coordinator.ts \
  lib/browser/data-collection-permissions.ts test/bookmark-sync-fields.test.ts test/sync-confirmation.test.ts \
  test/workspace-lifecycle-coordinator.test.ts test/storage-duplicates.test.ts
```

---

### Task 5: The Summary field in the bookmark form

**Files:**
- Create: `test/bookmark-summary-i18n.test.ts`
- Modify: `lib/bookmark-dialog-events.ts`, `components/dashboard/shared/bookmark-dialog.tsx`, `components/dashboard/shared/bookmark-form.tsx`, `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json`
- Test: `test/bookmark-form.test.tsx`

**Interfaces:**
- Consumes: Task 4's `Bookmark.summary`, `BookmarkBatchPatch.summary`, `MAX_BOOKMARK_SUMMARY_LENGTH`.
- Produces:
  - `BookmarkFormFocus = "tags" | "notes" | "summary"`; `openBookmarkDialog({ bookmarkId, focus: "summary" })` opens the form with the caret at the end of the summary;
  - a textarea `name="summary"` (`maxLength` 2,000, counter above 1,800) between Description and Notes. Adding saves `summary.trim()`; editing writes the summary only when the user changed it;
  - strings `bookmarkForm_summaryLabel`, `bookmarkForm_summaryPlaceholder`, `bookmarkForm_summaryCounter`;
  - `test/bookmark-summary-i18n.test.ts` with a `SUMMARY_KEYS` list that Task 6 extends.

- [ ] **Step 1: Write the failing tests**

Append to the end of `test/bookmark-form.test.tsx`:

```tsx

describe("summary", () => {
  test("adding saves the trimmed summary", async () => {
    open();
    fillRequired("Docs", "example.com/docs");
    typeInto(field<HTMLTextAreaElement>("summary"), "  A guide to the docs.  ");
    await save();
    expect(added()?.summary).toBe("A guide to the docs.");
  });

  test("the summary takes up to 2,000 characters and shows a counter above 1,800", () => {
    open();
    const summary = field<HTMLTextAreaElement>("summary");
    expect(summary.getAttribute("maxlength")).toBe("2000");
    typeInto(summary, "x".repeat(1_800));
    expect(queryByText("bookmarkForm_summaryCounter[1800,2000]")).toBeNull();
    typeInto(summary, "x".repeat(1_801));
    expect(getByText("bookmarkForm_summaryCounter[1801,2000]")).toBeTruthy();
  });

  test("an edit of another field leaves the summary alone", async () => {
    seed([{ ...saved, summary: "Old summary" }]);
    open({ bookmarkId: "saved" });
    expect(field<HTMLTextAreaElement>("summary").value).toBe("Old summary");
    typeInto(field("title"), "Renamed");
    await save();
    expect(app.useBookmarksStore.getState().bookmarks.get("saved")?.summary).toBe("Old summary");
  });

  test("clearing the summary saves an empty one", async () => {
    seed([{ ...saved, summary: "Old summary" }]);
    open({ bookmarkId: "saved" });
    typeInto(field<HTMLTextAreaElement>("summary"), "  ");
    await save();
    expect(app.useBookmarksStore.getState().bookmarks.get("saved")?.summary).toBe("");
  });

  test("a summary edited back to its saved value is a no-op", async () => {
    seed([{ ...saved, summary: "Old summary" }]);
    open({ bookmarkId: "saved" });
    typeInto(field<HTMLTextAreaElement>("summary"), " Old summary ");
    const before = app.useBookmarksStore.getState().bookmarks.get("saved");
    await save();
    expect(app.useBookmarksStore.getState().bookmarks.get("saved")).toBe(before);
  });

  test("a focus request puts the cursor at the end of the summary", () => {
    seed([{ ...saved, summary: "Old summary" }]);
    open({ bookmarkId: "saved", focus: "summary" });
    const summary = field<HTMLTextAreaElement>("summary");
    expect(document.activeElement === summary).toBe(true);
    expect(summary.selectionStart).toBe(summary.value.length);
  });
});
```

Create `test/bookmark-summary-i18n.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";

const SUMMARY_KEYS = [
  "bookmarkForm_summaryLabel",
  "bookmarkForm_summaryPlaceholder",
  "bookmarkForm_summaryCounter",
];

describe("bookmark summary locale messages", () => {
  test("every summary string exists in English and Simplified Chinese", () => {
    const english: Record<string, { message: string } | undefined> = en;
    const chinese: Record<string, { message: string } | undefined> = zhCN;
    expect(SUMMARY_KEYS.filter((key) => !english[key]?.message || !chinese[key]?.message)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/bookmark-form.test.tsx test/bookmark-summary-i18n.test.ts`

Expected: the 7 new tests FAIL and the existing ones pass.
- The six form tests fail with `No element matches [role="dialog"] [name="summary"]`.
- The locale test lists the three keys.

- [ ] **Step 3: Accept a summary focus request**

In `lib/bookmark-dialog-events.ts`, replace:

```ts
export type BookmarkFormFocus = "tags" | "notes";
```

with:

```ts
export type BookmarkFormFocus = "tags" | "notes" | "summary";
```

Also in `lib/bookmark-dialog-events.ts`, replace:

```ts
  return value === "tags" || value === "notes";
```

with:

```ts
  return value === "tags" || value === "notes" || value === "summary";
```

In `components/dashboard/shared/bookmark-dialog.tsx`, replace:

```tsx
    const selector = request.focus === "tags" ? '[role="combobox"]' : 'textarea[name="notes"]';
```

with:

```tsx
    const selector = request.focus === "tags" ? '[role="combobox"]' : `textarea[name="${request.focus}"]`;
```

Also in `components/dashboard/shared/bookmark-dialog.tsx`, replace:

```tsx
    if (request.focus === "notes") {
      field.setSelectionRange(field.value.length, field.value.length);
    }
```

with:

```tsx
    if (request.focus !== "tags") {
      field.setSelectionRange(field.value.length, field.value.length);
    }
```

- [ ] **Step 4: Add the field to the form**

In `components/dashboard/shared/bookmark-form.tsx`, replace:

```tsx
import { bookmarkCreatedAtTime, MAX_BOOKMARK_NOTES_LENGTH } from "@/lib/bookmark-utils";
```

with:

```tsx
import { bookmarkCreatedAtTime, MAX_BOOKMARK_NOTES_LENGTH, MAX_BOOKMARK_SUMMARY_LENGTH } from "@/lib/bookmark-utils";
```

Also in `components/dashboard/shared/bookmark-form.tsx`, replace:

```tsx
/** The notes field shows a counter above this length. */
const NOTES_COUNTER_FROM = 9_000;
```

with:

```tsx
/** The notes field shows a counter above this length. */
const NOTES_COUNTER_FROM = 9_000;

/** The summary field shows a counter above this length. */
const SUMMARY_COUNTER_FROM = 1_800;
```

Also in `components/dashboard/shared/bookmark-form.tsx`, replace:

```tsx
  const [notes, setNotes] = React.useState(bookmark?.notes ?? "");
```

with:

```tsx
  const [notes, setNotes] = React.useState(bookmark?.notes ?? "");
  const [summary, setSummary] = React.useState(bookmark?.summary ?? "");
```

Also in `components/dashboard/shared/bookmark-form.tsx`, replace:

```tsx
  const notesRef = React.useRef<HTMLTextAreaElement>(null);
```

with:

```tsx
  const notesRef = React.useRef<HTMLTextAreaElement>(null);
  const summaryRef = React.useRef<HTMLTextAreaElement>(null);
```

Also in `components/dashboard/shared/bookmark-form.tsx`, replace:

```tsx
  React.useEffect(() => {
    if (focus !== "notes") {
      return;
    }
    const field = notesRef.current;
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  }, [focus]);
```

with:

```tsx
  React.useEffect(() => {
    if (focus !== "notes" && focus !== "summary") {
      return;
    }
    const field = focus === "notes" ? notesRef.current : summaryRef.current;
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  }, [focus]);
```

Also in `components/dashboard/shared/bookmark-form.tsx`, replace:

```tsx
      notes: notes.trim(),
      imageUrl: coverForSave(savedUrl),
```

with:

```tsx
      notes: notes.trim(),
      summary: summary.trim(),
      imageUrl: coverForSave(savedUrl),
```

Also in `components/dashboard/shared/bookmark-form.tsx`, replace:

```tsx
    const changedNotes = changedText(notes, notes.trim(), original.notes ?? "");
    if (changedNotes !== undefined) { patch.notes = changedNotes; }
```

with:

```tsx
    const changedNotes = changedText(notes, notes.trim(), original.notes ?? "");
    if (changedNotes !== undefined) { patch.notes = changedNotes; }
    const changedSummary = changedText(summary, summary.trim(), original.summary ?? "");
    if (changedSummary !== undefined) { patch.summary = changedSummary; }
```

Also in `components/dashboard/shared/bookmark-form.tsx`, replace:

```tsx
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-notes`}>{t("bookmarkForm_notesLabel")}</FieldLabel>
```

with:

```tsx
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-summary`}>{t("bookmarkForm_summaryLabel")}</FieldLabel>
        <Textarea
          ref={summaryRef}
          id={`${idPrefix}-summary`}
          name="summary"
          value={summary}
          maxLength={MAX_BOOKMARK_SUMMARY_LENGTH}
          placeholder={t("bookmarkForm_summaryPlaceholder")}
          className="max-h-40"
          onChange={(event) => setSummary(event.target.value)}
        />
        {summary.length > SUMMARY_COUNTER_FROM && (
          <p className="text-right text-xs text-muted-foreground">
            {t("bookmarkForm_summaryCounter", [String(summary.length), String(MAX_BOOKMARK_SUMMARY_LENGTH)])}
          </p>
        )}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-notes`}>{t("bookmarkForm_notesLabel")}</FieldLabel>
```

- [ ] **Step 5: Add the strings**

In `public/_locales/en/messages.json`, replace:

```json
  "bookmarkForm_notesCounter": {
    "message": "$1 / $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "bookmarkForm_collectionLabel": {
    "message": "Collection"
```

with:

```json
  "bookmarkForm_notesCounter": {
    "message": "$1 / $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "bookmarkForm_summaryLabel": {
    "message": "Summary"
  },
  "bookmarkForm_summaryPlaceholder": {
    "message": "A few sentences about the page"
  },
  "bookmarkForm_summaryCounter": {
    "message": "$1 / $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "bookmarkForm_collectionLabel": {
    "message": "Collection"
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "bookmarkForm_notesCounter": {
    "message": "$1 / $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "bookmarkForm_collectionLabel": {
    "message": "收藏集"
```

with:

```json
  "bookmarkForm_notesCounter": {
    "message": "$1 / $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "bookmarkForm_summaryLabel": {
    "message": "摘要"
  },
  "bookmarkForm_summaryPlaceholder": {
    "message": "用几句话介绍这个网页"
  },
  "bookmarkForm_summaryCounter": {
    "message": "$1 / $2",
    "placeholders": {
      "1": {
        "content": "$1"
      },
      "2": {
        "content": "$2"
      }
    }
  },
  "bookmarkForm_collectionLabel": {
    "message": "收藏集"
```

- [ ] **Step 6: Run the tests and the type check**

Run: `bun test test/bookmark-form.test.tsx test/bookmark-summary-i18n.test.ts test/bookmark-form-duplicates.test.tsx test/favorites-bookmark-form.test.tsx test/bookmark-notes-popover.test.tsx`
Expected: PASS.

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add lib/bookmark-dialog-events.ts components/dashboard/shared/bookmark-dialog.tsx components/dashboard/shared/bookmark-form.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/bookmark-form.test.tsx test/bookmark-summary-i18n.test.ts
git commit -m "feat(bookmarks): edit the summary in the bookmark form

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/bookmark-dialog-events.ts \
  components/dashboard/shared/bookmark-dialog.tsx components/dashboard/shared/bookmark-form.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/bookmark-form.test.tsx \
  test/bookmark-summary-i18n.test.ts
```

---

### Task 6: The summary in the card's notes popover

**Files:**
- Modify: `components/dashboard/shared/bookmark-notes-popover.tsx` (rewritten), `components/dashboard/bookmark-card.tsx`, `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json`
- Test: `test/bookmark-notes-popover.test.tsx`, `test/bookmark-summary-i18n.test.ts`

**Interfaces:**
- Consumes: Task 4's `Bookmark.summary`; Task 5's `"summary"` focus.
- Produces:
  - `BookmarkNotesPopover({ bookmarkId, notes, summary }: { bookmarkId: string; notes: string; summary: string })`;
  - cards show the button when the notes or the summary have non-blank text;
  - strings `bookmarkNotes_showSummary`, `bookmarkNotes_summaryHeading`, `bookmarkNotes_editSummary`.

- [ ] **Step 1: Write the failing tests**

In `test/bookmark-notes-popover.test.tsx`, replace:

```tsx
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
```

with:

```tsx
import { click, getBySelector, getByText, installAppModules, queryByText, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
```

Append to the end of `test/bookmark-notes-popover.test.tsx`:

```tsx

describe("summaries on cards", () => {
  const summarized = makeBookmark("summarized", {
    title: "Summarized",
    collectionId: "reading",
    summary: "A page about https://example.com/docs.\nSecond line.",
  });
  const summaryButton = () => getBySelector('[data-bookmark-id="summarized"] [aria-label="bookmarkNotes_showSummary"]');

  function renderCard(bookmark: typeof summarized): void {
    view?.unmount();
    view = render(app, createElement(BookmarkCard, { bookmark, variant: "grid" }));
  }

  test("a card with a summary but no notes shows the button, labeled for the summary", () => {
    renderCard(summarized);
    expect(summaryButton()).toBeTruthy();

    renderCard({ ...summarized, summary: " \n " });
    expect(document.querySelector('[data-bookmark-id="summarized"] [aria-label^="bookmarkNotes_show"]')).toBeNull();
  });

  test("the popover shows the summary as plain text, without links", async () => {
    renderCard(summarized);
    await act(async () => { click(summaryButton()); });
    expect(getByText("bookmarkNotes_summaryHeading")).toBeTruthy();
    expect(queryByText("bookmarkNotes_heading")).toBeNull();
    const text = getByText(summarized.summary ?? "");
    expect(text.classList.contains("whitespace-pre-wrap")).toBe(true);
    expect(popover().querySelector("a")).toBeNull();
  });

  test("a bookmark with notes and a summary shows both behind the notes button", async () => {
    renderCard({ ...noted, summary: "The summary." });
    await act(async () => { click(notesButton()); });
    expect(getByText("bookmarkNotes_heading")).toBeTruthy();
    expect(getByText("bookmarkNotes_summaryHeading")).toBeTruthy();
    expect(getByText("The summary.")).toBeTruthy();
    expect(getByText("bookmarkNotes_edit")).toBeTruthy();
  });

  test("Edit summary opens the form with the cursor in the summary", async () => {
    const requests: OpenBookmarkDialogRequest[] = [];
    const handleOpenRequest = (event: Event) => {
      requests.push(readOpenBookmarkDialogRequest(event));
    };
    renderCard(summarized);
    window.addEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpenRequest);
    try {
      await act(async () => { click(summaryButton()); });
      await act(async () => { click(getByText("bookmarkNotes_editSummary")); });
    } finally {
      window.removeEventListener(OPEN_BOOKMARK_DIALOG_EVENT, handleOpenRequest);
    }
    expect(requests).toEqual([{ bookmarkId: "summarized", focus: "summary" }]);
  });
});
```

In `test/bookmark-summary-i18n.test.ts`, replace:

```ts
const SUMMARY_KEYS = [
  "bookmarkForm_summaryLabel",
  "bookmarkForm_summaryPlaceholder",
  "bookmarkForm_summaryCounter",
];
```

with:

```ts
const SUMMARY_KEYS = [
  "bookmarkForm_summaryLabel",
  "bookmarkForm_summaryPlaceholder",
  "bookmarkForm_summaryCounter",
  "bookmarkNotes_showSummary",
  "bookmarkNotes_summaryHeading",
  "bookmarkNotes_editSummary",
];
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/bookmark-notes-popover.test.tsx test/bookmark-summary-i18n.test.ts`

Expected: the 4 new card tests and the locale test FAIL; the existing notes tests pass.
- A card whose only text is the summary shows no button, and the popover has no summary section.
- The locale test lists the three popover keys.

- [ ] **Step 3: Show the summary in the popover**

Replace the contents of `components/dashboard/shared/bookmark-notes-popover.tsx` with:

```tsx
import * as React from "react";
import { StickyNote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTranslation } from "@/hooks/use-translation";
import { openBookmarkDialog } from "@/lib/bookmark-dialog-events";
import { linkifySegments } from "@/lib/linkify";
import { cn } from "@/lib/utils";

interface BookmarkNotesPopoverProps {
  bookmarkId: string;
  notes: string;
  summary: string;
}

/**
 * A card's notes button and the popover with the whole note and the page's
 * summary. Clicks inside stop at the popover, so they neither open the
 * bookmark nor change the selection; right-clicks keep the browser's menu
 * for links.
 */
export function BookmarkNotesPopover({ bookmarkId, notes, summary }: BookmarkNotesPopoverProps) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const editingRef = React.useRef(false);
  const segments = React.useMemo(() => linkifySegments(notes), [notes]);
  const hasNotes = notes.trim() !== "";
  const hasSummary = summary.trim() !== "";

  const handleStopPropagation = (event: React.SyntheticEvent) => {
    event.stopPropagation();
  };

  // A bookmark with notes edits them; one with only a summary edits the summary.
  const handleEdit = () => {
    editingRef.current = true;
    setOpen(false);
    openBookmarkDialog({ bookmarkId, focus: hasNotes ? "notes" : "summary" });
  };

  // Focus returns to the button when the popover closes, except when the form takes it.
  const handleCloseAutoFocus = (event: Event) => {
    if (editingRef.current) {
      editingRef.current = false;
      event.preventDefault();
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button data-dashboard-action
          type="button"
          variant="ghost"
          size="icon-xs"
          className="shrink-0"
          aria-label={t(hasNotes ? "bookmarkNotes_show" : "bookmarkNotes_showSummary")}
          onPointerDown={handleStopPropagation}
          onClick={handleStopPropagation}
        >
          <StickyNote className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 p-3"
        onClick={handleStopPropagation}
        onContextMenu={handleStopPropagation}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        {hasNotes && (
          <>
            <p className="mb-2 text-xs font-medium text-muted-foreground">{t("bookmarkNotes_heading")}</p>
            <div className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words text-sm">
              {segments.map((segment, index) => segment.kind === "link" ? (
                <a
                  key={index}
                  href={segment.text}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-primary underline underline-offset-2"
                >
                  {segment.text}
                </a>
              ) : (
                <React.Fragment key={index}>{segment.text}</React.Fragment>
              ))}
            </div>
          </>
        )}
        {hasSummary && (
          <>
            <p className={cn("mb-2 text-xs font-medium text-muted-foreground", hasNotes && "mt-3")}>
              {t("bookmarkNotes_summaryHeading")}
            </p>
            {/* Summaries are written from the page, often by the AI, so their links stay plain text. */}
            <div className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-sm">{summary}</div>
          </>
        )}
        <div className="mt-3 flex justify-end">
          <Button type="button" variant="outline" size="xs" onClick={handleEdit}>
            {t(hasNotes ? "bookmarkNotes_edit" : "bookmarkNotes_editSummary")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
```

- [ ] **Step 4: Show the button for summaries**

In `components/dashboard/bookmark-card.tsx`, replace:

```tsx
  const notes = bookmark.notes ?? "";
  const hasNotes = notes.trim() !== "";
```

with:

```tsx
  const notes = bookmark.notes ?? "";
  const summary = bookmark.summary ?? "";
  const hasNotesOrSummary = notes.trim() !== "" || summary.trim() !== "";
```

Also in `components/dashboard/bookmark-card.tsx`, replace:

```tsx
              {hasNotes && <div className="bookmark-card-notes flex shrink-0"><BookmarkNotesPopover bookmarkId={bookmark.id} notes={notes} /></div>}
```

with:

```tsx
              {hasNotesOrSummary && <div className="bookmark-card-notes flex shrink-0"><BookmarkNotesPopover bookmarkId={bookmark.id} notes={notes} summary={summary} /></div>}
```

C2-4 (`2026-10-23-web-snapshots-extension.md`) quotes the old line in its card Replace block. If C2-4 runs after this plan, its executor makes the same change to the new line, under that plan's rule for blocks that differ slightly.

- [ ] **Step 5: Add the strings**

In `public/_locales/en/messages.json`, replace:

```json
  "bookmarkNotes_edit": {
    "message": "Edit note"
  },
```

with:

```json
  "bookmarkNotes_edit": {
    "message": "Edit note"
  },
  "bookmarkNotes_showSummary": {
    "message": "Show summary"
  },
  "bookmarkNotes_summaryHeading": {
    "message": "Summary"
  },
  "bookmarkNotes_editSummary": {
    "message": "Edit summary"
  },
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "bookmarkNotes_edit": {
    "message": "编辑备注"
  },
```

with:

```json
  "bookmarkNotes_edit": {
    "message": "编辑备注"
  },
  "bookmarkNotes_showSummary": {
    "message": "显示摘要"
  },
  "bookmarkNotes_summaryHeading": {
    "message": "摘要"
  },
  "bookmarkNotes_editSummary": {
    "message": "编辑摘要"
  },
```

- [ ] **Step 6: Run the tests and the type check**

Run: `bun test test/bookmark-notes-popover.test.tsx test/bookmark-summary-i18n.test.ts test/bookmark-card-gallery.test.tsx test/bookmark-card-menu.test.tsx`
Expected: PASS.

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add components/dashboard/shared/bookmark-notes-popover.tsx components/dashboard/bookmark-card.tsx \
  public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/bookmark-notes-popover.test.tsx \
  test/bookmark-summary-i18n.test.ts
git commit -m "feat(bookmarks): show summaries in the card's notes popover

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/shared/bookmark-notes-popover.tsx \
  components/dashboard/bookmark-card.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json \
  test/bookmark-notes-popover.test.tsx test/bookmark-summary-i18n.test.ts
```

---

### Task 7: Local search, docs, and full checks

**Files:**
- Modify (G-1 has landed): `lib/search-query.ts`, `test/search-query-match.test.ts`
- Modify (G-1 has not landed): `store/bookmarks-store.ts`, `test/bookmark-sync-fields.test.ts`
- Modify: `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:**
- Consumes: Task 4's `Bookmark.summary`.
- Produces: plain-text search matches summaries in every list view; the docs describe the field.

- [ ] **Step 1: Find out which search exists**

Run: `test -f lib/search-query.ts && echo "G-1 has landed" || echo "G-1 has not landed"`

Follow the matching variant in Steps 2 and 4.

- [ ] **Step 2: Write the failing test**

**If G-1 has landed:** in `test/search-query-match.test.ts`, replace:

```ts
  test("a quoted phrase has to appear as written", () => {
```

with:

```ts
  test("plain words also match the summary", () => {
    const summarized = makeBookmark("summarized", { title: "Untitled", summary: "An introduction to Kubernetes." });
    expect(matches("kubernetes", summarized)).toBe(true);
    expect(matches("kubernetes", makeBookmark("plain", { title: "Untitled" }))).toBe(false);
  });

  test("a quoted phrase has to appear as written", () => {
```

**If G-1 has not landed:** in `test/bookmark-sync-fields.test.ts`, replace:

```ts
  harness.useBookmarksStore.setState({ searchQuery: "kubernetes" });
  expect(store().getFilteredBookmarks(new Set(["reading"])).map((bookmark) => bookmark.id)).toEqual(["noted"]);
});
```

with:

```ts
  harness.useBookmarksStore.setState({ searchQuery: "kubernetes" });
  expect(store().getFilteredBookmarks(new Set(["reading"])).map((bookmark) => bookmark.id)).toEqual(["noted"]);
});

test("search also matches summaries", () => {
  seed([
    makeBookmark("summarized", { collectionId: "reading", summary: "An introduction to Kubernetes" }),
    makeBookmark("plain", { collectionId: "reading" }),
  ]);
  harness.useBookmarksStore.setState({ searchQuery: "kubernetes" });
  expect(store().getFilteredBookmarks(new Set(["reading"])).map((bookmark) => bookmark.id)).toEqual(["summarized"]);
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `bun test test/search-query-match.test.ts` (G-1 has landed) or `bun test test/bookmark-sync-fields.test.ts` (it has not).
Expected: the new test FAILS: "kubernetes" matches nothing, because the search text leaves out the summary.

- [ ] **Step 4: Search the summary**

**If G-1 has landed:** in `lib/search-query.ts`, replace:

```ts
      text = [bookmark.title, bookmark.url, bookmark.description, bookmark.notes ?? ""].join("\n").toLowerCase();
```

with:

```ts
      text = [bookmark.title, bookmark.url, bookmark.description, bookmark.notes ?? "", bookmark.summary ?? ""]
        .join("\n")
        .toLowerCase();
```

**If G-1 has not landed:** in `store/bookmarks-store.ts`, replace:

```ts
      b.url.toLowerCase().includes(lower) ||
      (b.notes ?? "").toLowerCase().includes(lower)
  );
```

with:

```ts
      b.url.toLowerCase().includes(lower) ||
      (b.notes ?? "").toLowerCase().includes(lower) ||
      (b.summary ?? "").toLowerCase().includes(lower)
  );
```

Then tell the user, in the final report, that G-1 must later add `bookmark.summary ?? ""` to `textOf` and delete "search also matches summaries" along with the notes search test it replaces (Note 5).

- [ ] **Step 5: Run the test to verify it passes**

Run the same command as in Step 3.
Expected: PASS.

- [ ] **Step 6: Document the field**

In `CLAUDE.md`, replace:

```markdown
统一的书签新增/编辑表单（标题、网址、描述、备注、收藏集、标签）
```

with:

```markdown
统一的书签新增/编辑表单（标题、网址、描述、摘要、备注、收藏集、标签）
```

Also in `CLAUDE.md`, replace:

```markdown
focus?: "tags" | "notes" })
```

with:

```markdown
focus?: "tags" | "notes" | "summary" })
```

Also in `CLAUDE.md`, replace:

```markdown
聚焦指定的标签或备注字段，备注光标置于末尾
```

with:

```markdown
聚焦指定的标签、备注或摘要字段，备注与摘要的光标置于末尾
```

Also in `CLAUDE.md`, replace:

```markdown
卡片备注预览，保留换行；
```

with:

```markdown
卡片备注与摘要预览，备注或摘要有内容即显示按钮，保留换行；摘要按纯文本显示，不转换链接；
```

Also in `CLAUDE.md`, replace:

```markdown
编辑入口以 `focus: "notes"` 打开统一对话框
```

with:

```markdown
编辑入口以 `focus: "notes"`（只有摘要时为 `"summary"`）打开统一对话框
```

Also in `CLAUDE.md`, replace:

```markdown
收藏页同样遵循当前排序。
```

with:

```markdown
收藏页同样遵循当前排序。
- **书签摘要**：`Bookmark.summary`（网页的简短纯文本摘要，缺省视为 `""`，扩展上限 `MAX_BOOKMARK_SUMMARY_LENGTH = 2_000` 个 UTF-16 code unit；服务端上限 2,000 个 rune）。同步规则与 `notes` 相同：本地记录有 `summary` 字段时推送（清空为 `""` 也照样发送），没有该字段时省略，服务端保留已存摘要；`mergeFromServer` 取 `summary ?? 本地 summary ?? ""`；两处同步确认比较都包含它（缺省视为 `""`）；`toServerBookmark` 与 workspace 生命周期聚合的 `toBookmarkEntity` 都这样序列化。书签表单在描述与备注之间有“摘要”文本框（超过 1,800 字符显示计数），卡片备注 popover 显示摘要；本地纯文本搜索与服务端 MeiliSearch 都搜索摘要。摘要由用户手写，或由 H-2 的本地 AI 功能生成。
```

Also in `CLAUDE.md`, replace:

```markdown
书签标题、描述、备注与封面地址
```

with:

```markdown
书签标题、描述、备注、摘要与封面地址
```

In `ARCHITECTURE.md`, replace:

```markdown
description, notes?, collectionId
```

with:

```markdown
description, notes?, summary?, collectionId
```

Also in `ARCHITECTURE.md`, replace:

```markdown
备注 popover
```

with:

```markdown
备注与摘要 popover
```

- [ ] **Step 7: Run every check**

```bash
bun test
bun run compile
bun run build
bun run build:firefox
```

Expected: `bun test` reports 0 fail, with 22 more tests than before Task 4. The type check and both builds pass.

- [ ] **Step 8: Commit**

If G-1 has landed:

```bash
git add lib/search-query.ts test/search-query-match.test.ts CLAUDE.md ARCHITECTURE.md
git commit -m "feat(search): match bookmark summaries as plain text

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/search-query.ts test/search-query-match.test.ts CLAUDE.md ARCHITECTURE.md
```

If it has not:

```bash
git add store/bookmarks-store.ts test/bookmark-sync-fields.test.ts CLAUDE.md ARCHITECTURE.md
git commit -m "feat(search): match bookmark summaries as plain text

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- store/bookmarks-store.ts test/bookmark-sync-fields.test.ts CLAUDE.md ARCHITECTURE.md
```

- [ ] **Step 9: Manual check (for the user)**

1. Load `.output/chrome-mv3` in Chrome and sign in to a server that runs Tasks 1–3.
2. Edit a bookmark, write a summary, and save. The card shows the notes button; its popover shows the summary.
3. Search the new tab page for a word from the summary; the bookmark appears.
4. On a second profile signed in to the same account, the summary arrives after a sync.
5. Clear the summary on one profile; it clears on the other.
6. With an older server (`main` before Task 1), write a summary: it stays on the device and survives a sync.
