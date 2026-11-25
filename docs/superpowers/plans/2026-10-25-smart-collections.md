# Smart Collections Implementation Plan (Sub-project G-2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users save search queries as smart collections. They are listed in the sidebar, global like tags, and synced through `/sync/push` and `/sync/pull` as a new entity with last-write-wins, tombstones, a 100-per-user limit, and a `smart_collections` capability.

**Architecture:**
- **Server (TabSlate-server).**
  - A `smart_collections` table and `model.SmartCollection`.
  - Push applies them in `internal/handler/smart_collections.go` the way tags are applied: last write wins on the server's clock, the server stamps tombstones, invalid fields are rejected, and at most 100 stay live.
  - Pull returns the changed rows, and `capabilities.smart_collections: true`.
  - The cleanup job removes tombstones after the same 7-day window as tags. Account deletion cascades through the foreign key.
- **Extension (TabSlate).**
  - `store/smart-collections-store.ts` keeps the rows in a new IndexedDB store, `smart-collections`.
  - The new tab page's pull merges them before it writes `localSeq`, and records whether the server supports them.
  - The store pushes its unsynced rows itself, through `api.syncPush`, with only `smart_collections` in the payload. It does that after each pull and, debounced, after each change. It then confirms its own rows.
  - A rejected row goes back to the server's copy that the store kept, or is removed when the server never had it.
  - Opening a smart collection sets the bookmark list's filter from G-1, and leaving it is detected from the list's state.

**Tech Stack:**
- Server: Go 1.25, pgx v5, Gin. No new modules.
- Extension: TypeScript (strict), React 19, Zustand 5, Radix context menu and dialog, Bun test with happy-dom. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-21-search-syntax-and-smart-collections-design.md`, sections 7 and 8, and the smart collection items of Error Handling, Testing, and Accessibility. The search syntax is G-1, `docs/superpowers/plans/2026-10-25-search-syntax.md`.

## Global Constraints

- **Repositories, branches, and order.**
  - Tasks 1–2 are in `/Users/lieutenant/Documents/github/TabSlate-server`, on a new branch `feat/smart-collections` created from `main`.
  - Tasks 3–6 are in `/Users/lieutenant/Documents/github/TabSlate`, on a new branch `feat/smart-collections` created from `feat/search-syntax` once G-1 is complete there (its Task 6 passes). G-2's extension tasks use G-1's list filter, `SearchFilterChip`, and search syntax.
  - Other sessions use these checkouts. Before the first task in each repository, run `git branch --show-current` and `git status --short`. If the tree has changes you did not make, stop and ask the user.
  - Do not push, open pull requests, merge, or use git worktrees.
  - The Replace blocks quote TabSlate-server's `main` at `1368d67`, TabSlate at `547d509`, and G-1's new files. If an old block differs slightly from the file, make the same change to the code as it is now, and keep the tests as written.
    - C2-2 also edits `model.SyncCapabilities` and the pull in `sync.go`.
    - C2-4 also edits `lib/idb.ts`, `lib/workspace-lifecycle-coordinator.ts`, and `App.tsx`.
- **Commits.**
  - Other sessions use these checkouts, so stage files by path: `git add <paths>`, then `git commit -m "…" -- <paths>`. Never `git add -A` or `git add .`.
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Secrets.** Both checkouts have `.env` files with real secrets. Never print, copy, or stage them.
- **Server conventions.**
  - Run every Go command with `GOTOOLCHAIN=local`. `git diff go.mod go.sum` stays empty.
  - Use the standard `testing` package. The `internal/handler` tests need `TEST_DATABASE_URL` and skip without it. Run them only against the throwaway container from the Prerequisites, with `-p 1`.
  - CI runs `go build ./...`, `go vet ./...`, and `go test ./...` without a database; all three must pass.
  - Run `gofmt -l` on the Go files you change. Comments in Go are English; `CLAUDE.md` and `ARCHITECTURE.md` are Chinese.
- **Extension conventions (CLAUDE.md).**
  - Strict TypeScript without `any`. Avoid `as` and `!`. Use braces on every `if`, and `interface` for object shapes.
  - Use named exports for components, `handle…` for event handlers, and fine-grained Zustand selectors. Derive lists in `useMemo`.
  - Never call `syncEngine?.enqueue` inside a `set()` updater. This plan does not enqueue at all; see note 1.
  - Every new string goes into both locale files, with `[component]_[description]` keys.
  - Each task runs its own tests with `bun test <files>` and `bun run compile`. Task 6 runs `bun test`, `bun run compile`, `bun run build`, and `bun run build:firefox`.
- **Spec values, copied exactly:**
  - "`SmartCollection { id, name, query, position, seq, deletedAt?, updatedAt }` in `lib/types.ts`. Smart collections are global, like tags."
  - "A new `smart_collections` table: `id`, `user_id`, `name`, `query`, `position`, `seq`, `deleted_at`, `updated_at`."
  - "Sync push and pull carry a new `smart_collections` entity list with last-write-wins on `updated_at` and tombstones, the same way tags work. Tombstone retention and account deletion follow tags."
  - "Validation: a trimmed name of 1 to 100 characters and a query of at most 1,000 characters, or the entity is rejected with `invalid_field`."
  - "At most 100 live smart collections per user; further ones are rejected with `quota_exceeded` and type `smart_collection`."
  - "Pull's `capabilities` gains `smart_collections: true`."
  - "Without the `smart_collections` capability, smart collections stay on the device and are never pushed, so older servers do not cause endless re-pushes."
  - "Smart collections created as a guest are pushed after signing in, like tags."
  - "The extension blocks creating a 101st smart collection with a quota alert: 'You can have up to 100 smart collections'."
  - "IndexedDB gains a `smart-collections` store in the next database version after the ones already shipped. Logout clears it with the rest of the database."
  - Sidebar: "A 'Smart collections' section between Collections and Tags lists them newest first, each with an icon and its name. The sidebar shows no counts."
  - Opening: "Clicking a smart collection switches to 'All bookmarks' in the active workspace, clears the selected collection, tags, and type filter, and puts its query in the header search." "The header shows a chip, 'Smart collection: «name»', and results stay grouped by collection." "Changing the workspace, collection, tags, or type filter, clearing the search, or removing the chip leaves the smart collection."
  - "Editing the query while a smart collection is open shows 'Save changes' and 'Save as new'."
  - Creating: "A 'Save as smart collection' button appears beside the header search whenever it has a query." "The section's '+' opens the same dialog with an empty query." "The name defaults to the query."
  - "Right-click menu: Rename…, Edit query…, and Delete. Deleting asks for confirmation and says that no bookmarks are affected."
  - Error handling: "Rejected smart collections (`invalid_field`, `quota_exceeded`) keep the server's state and show the quota alert for the limit." "A smart collection whose query names a deleted tag or collection simply matches nothing for that part."
  - Firefox: "queries are search terms the user typed, under the already declared `searchTerms` category of the account-data consent. The comment on `FIREFOX_ACCOUNT_DATA_COLLECTION` and the Firefox bullet in `CLAUDE.md` mention them."
  - Accessibility: "The smart collection chip's remove button is labeled with the collection's name."

## Notes on the Spec

1. **The extension pushes smart collections on their own channel.**
   - The pushes go to the same `/sync/push`, with only `smart_collections` in the payload; they do not go through `SyncQueue`.
   - The queue, its chunking, its 401 recovery buffer, its conflict registry, and `lib/sync-confirmation.ts` are built around the five existing entity types and workspace lifecycle ordering. Global smart collections need none of that, and threading a sixth type through them would touch about ten modules for at most 100 small rows.
   - The store pushes after each pull, from the sweep, and one second after each change. Failures leave rows unsynced for the next sweep.
   - The server sees the same entity either way, so this is invisible to it.
2. **"Keep the server's state" on a rejection.** Each row keeps a local-only `serverCopy`: the values the server last confirmed or sent.
   - A row rejected with `invalid_field`, `quota_exceeded`, or `invalid_state` goes back to that copy. A row the server never had is removed.
   - `quota_exceeded` also shows the limit alert.
   - `stale` leaves the row unsynced: the pull that follows brings the newer server row, and the next push decides by arrival, as with tags.
3. **Merging pulled rows.**
   - A server row replaces the local one unless the local one has unpushed changes (`seq === 0`); then only its `serverCopy` updates.
   - A server tombstone removes a synced local row and leaves an unsynced one, whose later push then wins, last write wins.
   - The extension keeps no tombstones of its own. A delete of a row the server never had removes it at once. A synced row becomes a tombstone that is removed once the server confirms it.
4. **Order of the server's checks.** Tombstones are applied before live rows within one push, so a push that deletes one smart collection and creates another while at the limit succeeds. Tombstones are not validated, so a delete always goes through.
5. **Character counts.** The server counts runes. The extension counts code points (`[...text].length`), which agrees for every character. The dialog also requires a non-empty query, because an empty one would close itself at once: clearing the search leaves a smart collection.
6. **The limit alert** is the smart collection section's own message, "You can have up to 100 smart collections". The plan's quota alert (`QuotaAlert`) is built around plan quotas with usage counts, which this fixed limit does not have.
7. **The chip.** G-1's `SearchFilterChip` becomes one of three things:
   - "Smart collection: «name»" while one is open, with "Save changes" and "Save as new" once the list filter differs from its query;
   - "Search: «query»" with "Save as smart collection";
   - nothing.
   The remove button clears the list filter, which leaves the smart collection.
8. **Section placement.** The sidebar's order is Collections, Groups, Tags. The new section goes right before Tags.
9. **Opening from another page.** The rows are links to `/`. Opening one also applies its filter on any list page. Leaving it is watched in the store, so it works on every route.
10. **IndexedDB version.** This plan uses version 4. If C2-4 has already moved `lib/idb.ts` to version 4, use 5, as Task 3 explains.

## How This Plan Was Checked

Nothing in this plan has been run, compiled, or applied. The server code was written against TabSlate-server `main` (`1368d67`). The extension code was written against TabSlate `547d509` plus G-1. A read-only script confirmed that the old text of every Replace block appears in the current file, or in text that G-1 or an earlier task of this plan adds. Expect small fixes during execution.

## File Structure

TabSlate-server:
- Create: `internal/handler/smart_collections.go`, `internal/handler/smart_collections_test.go`.
- Modify: `db/schema.pg.sql` (append), `internal/model/model.go`, `internal/handler/sync.go`, `internal/handler/cleanup.go`, `internal/handler/cleanup_test.go`, `CLAUDE.md`, `ARCHITECTURE.md`.

TabSlate:
- Create:
  - `lib/smart-collections.ts`: limits, validation, wire conversion, and the pure merge and push-result rules;
  - `store/smart-collections-store.ts`;
  - `components/dashboard/sidebar/smart-collections-section.tsx`, `components/dashboard/sidebar/smart-collection-dialog.tsx`.
- Modify:
  - `lib/types.ts`, `lib/api.ts`, `lib/idb.ts`;
  - `lib/workspace-lifecycle-coordinator.ts`, `entrypoints/newtab/App.tsx`;
  - `components/dashboard/sidebar/index.tsx`, G-1's `components/dashboard/search/search-filter-chip.tsx`;
  - `lib/browser/data-collection-permissions.ts` (comment), both `messages.json`, `CLAUDE.md`, `ARCHITECTURE.md`.
- Tests: `test/smart-collections.test.ts`, `test/smart-collections-store.test.ts`, `test/smart-collections-pull.test.ts`, `test/smart-collections-ui.test.tsx`, `test/smart-collections-i18n.test.ts`.

## Prerequisites

- Docker (OrbStack on this machine; if `docker info` fails, ask the user to start it). Start a throwaway Postgres for the server's database tests:

```bash
docker run -d --rm --name tabslate-g2-test-pg -p 127.0.0.1:55434:5432 \
  -e POSTGRES_PASSWORD=g2test -e POSTGRES_DB=tabslate_test postgres:17-alpine
until docker exec tabslate-g2-test-pg pg_isready -U postgres -d tabslate_test; do sleep 1; done
```

If port 55434 is taken, pick another free port and use it in `TEST_DATABASE_URL` throughout. Every database test command below starts with `export TEST_DATABASE_URL='postgres://postgres:g2test@127.0.0.1:55434/tabslate_test?sslmode=disable'`. Stop the container with `docker stop tabslate-g2-test-pg` after Task 2.

```bash
cd /Users/lieutenant/Documents/github/TabSlate-server
git branch --show-current
git status --short
git switch -c feat/smart-collections main
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./...
```

Expected: the build and vet pass before any change.

---

### Task 1: Smart collections in the server's sync

**Files:**
- Create: `internal/handler/smart_collections.go`
- Modify: `db/schema.pg.sql` (append), `internal/model/model.go`, `internal/handler/sync.go`
- Test: `internal/handler/smart_collections_test.go`

**Interfaces:**
- Consumes: the handler package's `pushSync`, `pullSync`, `openSyncTestDB`, `syncTestLimits`, `insertAuthTestUser`, `authTestUserSeed`, `decodeSyncPushResponse`, `assertSyncStatusOK`, `assertRejected`, `assertEntityCount`, `staleRejection`, and `respondSyncDatabaseError`.
- Produces:
  - `model.SmartCollection` (`id`, `user_id`, `name`, `query`, `position int64`, `seq`, `deleted_at`, `updated_at`);
  - `model.MaxSmartCollections = 100`, `model.MaxSmartCollectionNameLength = 100`, `model.MaxSmartCollectionQueryLength = 1000`;
  - `SyncEntities.SmartCollections` and `SyncPushEntities.SmartCollections` (`json:"smart_collections"`), and `SyncCapabilities.SmartCollections` (`json:"smart_collections"`);
  - `upsertSmartCollections(ctx, tx, userID, seq, now, pushed) ([]model.Rejected, error)` and `loadSmartCollections(ctx, database, userID, afterSeq) ([]model.SmartCollection, error)`;
  - rejections typed `smart_collection`: `invalid_field` (with `field` `name` or `query`), `quota_exceeded`, `invalid_state`, and `stale`.

- [ ] **Step 1: Write the failing tests**

Create `internal/handler/smart_collections_test.go`:

```go
package handler

import (
	"strings"
	"testing"
	"time"

	"github.com/TabSlate-dev/TabSlate-server/db"
	"github.com/TabSlate-dev/TabSlate-server/internal/model"
)

func pushSmartCollections(t *testing.T, testDB *db.DB, userID string, collections ...model.SmartCollection) model.SyncPushResponse {
	t.Helper()
	recorder := pushSync(t, testDB, userID, syncTestLimits(), model.SyncPushEntities{SmartCollections: collections})
	assertSyncStatusOK(t, recorder)
	return decodeSyncPushResponse(t, recorder)
}

func smartCollectionUser(t *testing.T, testDB *db.DB, email string) string {
	t.Helper()
	return insertAuthTestUser(t, testDB, authTestUserSeed{email: email, password: "password123"})
}

func TestSyncSmartCollectionsRoundTrip(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := smartCollectionUser(t, testDB, "smart-round-trip@example.com")

	response := pushSmartCollections(t, testDB, userID, model.SmartCollection{ID: "smart-1", Name: "  Reading  ", Query: "#read is:fav", Position: 3})
	if len(response.Rejected) != 0 {
		t.Fatalf("rejected = %#v", response.Rejected)
	}

	pulled := pullSync(t, testDB, userID, 0)
	if !pulled.Capabilities.SmartCollections {
		t.Fatal("smart_collections capability = false, want true")
	}
	if len(pulled.Entities.SmartCollections) != 1 {
		t.Fatalf("smart collections = %#v", pulled.Entities.SmartCollections)
	}
	got := pulled.Entities.SmartCollections[0]
	if got.Name != "Reading" || got.Query != "#read is:fav" || got.Position != 3 || got.Seq != response.ServerSeq || got.DeletedAt != nil {
		t.Fatalf("pulled = %#v, server seq %d", got, response.ServerSeq)
	}
	if later := pullSync(t, testDB, userID, response.ServerSeq); len(later.Entities.SmartCollections) != 0 {
		t.Fatalf("delta pull = %#v, want none", later.Entities.SmartCollections)
	}
}

func TestSyncSmartCollectionsLastWriteWins(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := smartCollectionUser(t, testDB, "smart-lww@example.com")
	pushSmartCollections(t, testDB, userID, model.SmartCollection{ID: "smart-1", Name: "First", Query: "a"})

	// Force a distinct later LWW timestamp without making the test sleep.
	if _, err := testDB.Exec(t.Context(), `UPDATE smart_collections SET updated_at = 1 WHERE id = 'smart-1'`); err != nil {
		t.Fatal(err)
	}
	response := pushSmartCollections(t, testDB, userID, model.SmartCollection{ID: "smart-1", Name: "Second", Query: "b"})
	if len(response.Rejected) != 0 {
		t.Fatalf("rejected = %#v", response.Rejected)
	}
	assertEntityCount(t, testDB, `SELECT COUNT(*) FROM smart_collections WHERE id = 'smart-1' AND name = 'Second' AND query = 'b'`, 1)

	future := time.Now().Add(time.Hour).UnixMilli()
	if _, err := testDB.Exec(t.Context(), `UPDATE smart_collections SET updated_at = $1 WHERE id = 'smart-1'`, future); err != nil {
		t.Fatal(err)
	}
	response = pushSmartCollections(t, testDB, userID, model.SmartCollection{ID: "smart-1", Name: "Third", Query: "c"})
	assertRejected(t, response, model.Rejected{ID: "smart-1", Reason: "stale", Type: "smart_collection"})
	assertEntityCount(t, testDB, `SELECT COUNT(*) FROM smart_collections WHERE id = 'smart-1' AND name = 'Second'`, 1)
}

func TestSyncSmartCollectionsValidation(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := smartCollectionUser(t, testDB, "smart-validation@example.com")

	response := pushSmartCollections(t, testDB, userID,
		model.SmartCollection{ID: "blank-name", Name: "   ", Query: "a"},
		model.SmartCollection{ID: "long-name", Name: strings.Repeat("名", 101), Query: "a"},
		model.SmartCollection{ID: "long-query", Name: "Query", Query: strings.Repeat("q", 1001)},
		model.SmartCollection{ID: "longest", Name: strings.Repeat("名", 100), Query: strings.Repeat("q", 1000)},
	)
	assertRejected(t, response, model.Rejected{ID: "blank-name", Reason: "invalid_field", Type: "smart_collection", Field: "name"})
	assertRejected(t, response, model.Rejected{ID: "long-name", Reason: "invalid_field", Type: "smart_collection", Field: "name"})
	assertRejected(t, response, model.Rejected{ID: "long-query", Reason: "invalid_field", Type: "smart_collection", Field: "query"})
	if len(response.Rejected) != 3 {
		t.Fatalf("rejected = %#v, want 3", response.Rejected)
	}
	assertEntityCount(t, testDB, `SELECT COUNT(*) FROM smart_collections WHERE user_id = '`+userID+`'`, 1)
}

func TestSyncSmartCollectionsLimit(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := smartCollectionUser(t, testDB, "smart-limit@example.com")
	for index := 0; index < model.MaxSmartCollections; index++ {
		if _, err := testDB.Exec(t.Context(),
			`INSERT INTO smart_collections (id, user_id, name, query, position, seq, updated_at) VALUES ($1, $2, 'Saved', 'a', $3, 1, 1)`,
			"live-"+strings.Repeat("x", index), userID, index); err != nil {
			t.Fatal(err)
		}
	}

	response := pushSmartCollections(t, testDB, userID, model.SmartCollection{ID: "one-too-many", Name: "New", Query: "b"})
	assertRejected(t, response, model.Rejected{ID: "one-too-many", Reason: "quota_exceeded", Type: "smart_collection"})

	// Deleting one frees a place for another in the same push, whatever their order.
	deletedAt := time.Now().UnixMilli()
	response = pushSmartCollections(t, testDB, userID,
		model.SmartCollection{ID: "replacement", Name: "New", Query: "b"},
		model.SmartCollection{ID: "live-", Name: "Saved", Query: "a", DeletedAt: &deletedAt},
	)
	if len(response.Rejected) != 0 {
		t.Fatalf("rejected = %#v", response.Rejected)
	}
	assertEntityCount(t, testDB, `SELECT COUNT(*) FROM smart_collections WHERE user_id = '`+userID+`' AND deleted_at IS NULL`, model.MaxSmartCollections)
}

func TestSyncSmartCollectionsTombstones(t *testing.T) {
	testDB := openSyncTestDB(t)
	userID := smartCollectionUser(t, testDB, "smart-tombstones@example.com")
	pushSmartCollections(t, testDB, userID, model.SmartCollection{ID: "smart-1", Name: "Gone soon", Query: "a"})
	if _, err := testDB.Exec(t.Context(), `UPDATE smart_collections SET updated_at = 1 WHERE id = 'smart-1'`); err != nil {
		t.Fatal(err)
	}

	clientTime := time.Now().Add(365 * 24 * time.Hour).UnixMilli()
	before := time.Now().UnixMilli()
	response := pushSmartCollections(t, testDB, userID, model.SmartCollection{ID: "smart-1", Name: "Gone soon", Query: "a", DeletedAt: &clientTime})
	if len(response.Rejected) != 0 {
		t.Fatalf("rejected = %#v", response.Rejected)
	}
	var stored int64
	if err := testDB.QueryRow(t.Context(), `SELECT deleted_at FROM smart_collections WHERE id = 'smart-1'`).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if stored < before || stored > time.Now().UnixMilli() {
		t.Fatalf("deleted_at = %d, want the server's time", stored)
	}

	pulled := pullSync(t, testDB, userID, 0)
	if len(pulled.Entities.SmartCollections) != 1 || pulled.Entities.SmartCollections[0].DeletedAt == nil {
		t.Fatalf("tombstone = %#v", pulled.Entities.SmartCollections)
	}

	response = pushSmartCollections(t, testDB, userID, model.SmartCollection{ID: "never-existed", Name: "x", Query: "a", DeletedAt: &clientTime})
	assertRejected(t, response, model.Rejected{ID: "never-existed", Reason: "invalid_state", Type: "smart_collection"})
}

func TestSyncSmartCollectionsBelongToTheirUser(t *testing.T) {
	testDB := openSyncTestDB(t)
	owner := smartCollectionUser(t, testDB, "smart-owner@example.com")
	other := smartCollectionUser(t, testDB, "smart-other@example.com")
	pushSmartCollections(t, testDB, owner, model.SmartCollection{ID: "shared-id", Name: "Mine", Query: "a"})

	response := pushSmartCollections(t, testDB, other, model.SmartCollection{ID: "shared-id", Name: "Theirs", Query: "b"})
	assertRejected(t, response, model.Rejected{ID: "shared-id", Reason: "stale", Type: "smart_collection"})
	if pulled := pullSync(t, testDB, other, 0); len(pulled.Entities.SmartCollections) != 0 {
		t.Fatalf("other user pulled %#v", pulled.Entities.SmartCollections)
	}

	if _, err := testDB.Exec(t.Context(), `DELETE FROM users WHERE id = $1`, owner); err != nil {
		t.Fatal(err)
	}
	assertEntityCount(t, testDB, `SELECT COUNT(*) FROM smart_collections`, 0)
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /Users/lieutenant/Documents/github/TabSlate-server && GOTOOLCHAIN=local go vet ./internal/handler/`
Expected: FAIL to compile with `unknown field SmartCollections in struct literal of type model.SyncPushEntities` and `undefined: model.SmartCollection`.

- [ ] **Step 3: Add the table and the model**

Append to `db/schema.pg.sql`:

```sql

-- Smart collections: saved searches, global like tags. Tombstones keep
-- deleted_at until the cleanup job's tombstone window passes.
CREATE TABLE IF NOT EXISTS smart_collections (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    query      TEXT NOT NULL DEFAULT '',
    position   BIGINT NOT NULL DEFAULT 0,
    seq        BIGINT NOT NULL DEFAULT 0,
    deleted_at BIGINT,
    updated_at BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_smart_collections_user_seq ON smart_collections (user_id, seq);
```

In `internal/model/model.go`, replace:

```go
// Group is a saved tab group. Tabs sync as a snapshot — no individual tab seq.
```

with:

```go
// MaxSmartCollections is how many live smart collections a user may have.
const MaxSmartCollections = 100

// MaxSmartCollectionNameLength and MaxSmartCollectionQueryLength count characters.
const (
	MaxSmartCollectionNameLength  = 100
	MaxSmartCollectionQueryLength = 1000
)

// SmartCollection is a saved search query, global like tags.
type SmartCollection struct {
	ID        string `json:"id"`
	UserID    string `json:"user_id"`
	Name      string `json:"name"`
	Query     string `json:"query"`
	Position  int64  `json:"position"`
	Seq       int64  `json:"seq"`
	DeletedAt *int64 `json:"deleted_at,omitempty"`
	UpdatedAt int64  `json:"updated_at"`
}

// Group is a saved tab group. Tabs sync as a snapshot — no individual tab seq.
```

Also in `internal/model/model.go`, replace:

```go
type SyncEntities struct {
	Workspaces  []SyncWorkspace `json:"workspaces"`
	Collections []Collection    `json:"collections"`
	Bookmarks   []Bookmark      `json:"bookmarks"`
	Tags        []Tag           `json:"tags"`
	Groups      []Group         `json:"groups"`
}
```

with:

```go
type SyncEntities struct {
	Workspaces       []SyncWorkspace   `json:"workspaces"`
	Collections      []Collection      `json:"collections"`
	Bookmarks        []Bookmark        `json:"bookmarks"`
	Tags             []Tag             `json:"tags"`
	Groups           []Group           `json:"groups"`
	SmartCollections []SmartCollection `json:"smart_collections"`
}
```

Also in `internal/model/model.go`, replace:

```go
type SyncPushEntities struct {
	Workspaces  []SyncWorkspaceMutation `json:"workspaces"`
	Collections []Collection            `json:"collections"`
	Bookmarks   []Bookmark              `json:"bookmarks"`
	Tags        []Tag                   `json:"tags"`
	Groups      []Group                 `json:"groups"`
}
```

with:

```go
type SyncPushEntities struct {
	Workspaces       []SyncWorkspaceMutation `json:"workspaces"`
	Collections      []Collection            `json:"collections"`
	Bookmarks        []Bookmark              `json:"bookmarks"`
	Tags             []Tag                   `json:"tags"`
	Groups           []Group                 `json:"groups"`
	SmartCollections []SmartCollection       `json:"smart_collections"`
}
```

Also in `internal/model/model.go`, replace:

```go
type SyncCapabilities struct {
	WorkspaceParentTombstone bool `json:"workspace_parent_tombstone"`
}
```

with:

```go
type SyncCapabilities struct {
	WorkspaceParentTombstone bool `json:"workspace_parent_tombstone"`
	SmartCollections         bool `json:"smart_collections"`
}
```

- [ ] **Step 4: Write the push and pull code**

Create `internal/handler/smart_collections.go`:

```go
package handler

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/TabSlate-dev/TabSlate-server/db"
	"github.com/TabSlate-dev/TabSlate-server/internal/model"
	"github.com/jackc/pgx/v5"
)

const smartCollectionEntityType = "smart_collection"

type storedSmartCollection struct {
	deletedAt *int64
	updatedAt int64
}

func invalidSmartCollectionField(collection model.SmartCollection) string {
	nameLength := utf8.RuneCountInString(collection.Name)
	if nameLength < 1 || nameLength > model.MaxSmartCollectionNameLength {
		return "name"
	}
	if utf8.RuneCountInString(collection.Query) > model.MaxSmartCollectionQueryLength {
		return "query"
	}
	return ""
}

// upsertSmartCollections applies pushed smart collections the way tags are
// applied: the last write wins on the server's clock, the server stamps
// tombstones, and at most model.MaxSmartCollections stay live per user.
// Tombstones go first, so a push that deletes one and adds another at the
// limit succeeds.
func upsertSmartCollections(
	ctx context.Context,
	tx pgx.Tx,
	userID string,
	seq int64,
	now int64,
	pushed []model.SmartCollection,
) ([]model.Rejected, error) {
	ids := make([]string, 0, len(pushed))
	for _, collection := range pushed {
		ids = append(ids, collection.ID)
	}
	stored := map[string]storedSmartCollection{}
	foreign := map[string]bool{}
	rows, err := tx.Query(ctx, `SELECT id, user_id, deleted_at, updated_at FROM smart_collections WHERE id = ANY($1)`, ids)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var (
			id    string
			owner string
			row   storedSmartCollection
		)
		if err := rows.Scan(&id, &owner, &row.deletedAt, &row.updatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		if owner != userID {
			foreign[id] = true
			continue
		}
		stored[id] = row
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	var live int
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(*) FROM smart_collections WHERE user_id = $1 AND deleted_at IS NULL`, userID,
	).Scan(&live); err != nil {
		return nil, err
	}

	ordered := make([]model.SmartCollection, 0, len(pushed))
	for _, collection := range pushed {
		if collection.DeletedAt != nil {
			ordered = append(ordered, collection)
		}
	}
	for _, collection := range pushed {
		if collection.DeletedAt == nil {
			ordered = append(ordered, collection)
		}
	}

	var rejected []model.Rejected
	for _, collection := range ordered {
		existing, exists := stored[collection.ID]
		if foreign[collection.ID] || (exists && existing.updatedAt >= now) {
			rejected = append(rejected, staleRejection(collection.ID, smartCollectionEntityType))
			continue
		}
		wasLive := exists && existing.deletedAt == nil
		if collection.DeletedAt != nil {
			if !exists {
				rejected = append(rejected, model.Rejected{ID: collection.ID, Reason: "invalid_state", Type: smartCollectionEntityType})
				continue
			}
			if existing.deletedAt == nil {
				deletedAt := now
				collection.DeletedAt = &deletedAt
			} else {
				// Replays must not extend the server's tombstone retention.
				collection.DeletedAt = existing.deletedAt
			}
		} else {
			collection.Name = strings.TrimSpace(collection.Name)
			if field := invalidSmartCollectionField(collection); field != "" {
				rejected = append(rejected, model.Rejected{
					ID: collection.ID, Reason: model.RejectionReasonInvalidField, Type: smartCollectionEntityType, Field: field,
				})
				continue
			}
			if !wasLive && live >= model.MaxSmartCollections {
				rejected = append(rejected, model.Rejected{ID: collection.ID, Reason: "quota_exceeded", Type: smartCollectionEntityType})
				continue
			}
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO smart_collections (id, user_id, name, query, position, seq, deleted_at, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (id) DO UPDATE
			  SET name = $3, query = $4, position = $5, seq = $6, deleted_at = $7, updated_at = $8
			WHERE smart_collections.user_id = $2 AND smart_collections.updated_at < $8`,
			collection.ID, userID, collection.Name, collection.Query, collection.Position, seq, collection.DeletedAt, now)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			rejected = append(rejected, staleRejection(collection.ID, smartCollectionEntityType))
			continue
		}
		isLive := collection.DeletedAt == nil
		if wasLive && !isLive {
			live--
		} else if !wasLive && isLive {
			live++
		}
		stored[collection.ID] = storedSmartCollection{deletedAt: collection.DeletedAt, updatedAt: now}
	}
	return rejected, nil
}

// loadSmartCollections returns the user's smart collections changed after afterSeq, tombstones included.
func loadSmartCollections(ctx context.Context, database *db.DB, userID string, afterSeq int64) ([]model.SmartCollection, error) {
	rows, err := database.Query(ctx, `
		SELECT id, user_id, name, query, position, seq, deleted_at, updated_at
		FROM smart_collections WHERE user_id = $1 AND seq > $2 ORDER BY seq ASC`, userID, afterSeq)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	collections := []model.SmartCollection{}
	for rows.Next() {
		var collection model.SmartCollection
		if err := rows.Scan(&collection.ID, &collection.UserID, &collection.Name, &collection.Query,
			&collection.Position, &collection.Seq, &collection.DeletedAt, &collection.UpdatedAt); err != nil {
			return nil, err
		}
		collections = append(collections, collection)
	}
	return collections, rows.Err()
}
```

- [ ] **Step 5: Call them from push and pull**

In `internal/handler/sync.go`, replace:

```go
	total := len(req.Entities.Workspaces) + len(req.Entities.Collections) +
		len(req.Entities.Bookmarks) + len(req.Entities.Tags) + len(req.Entities.Groups)
```

with:

```go
	total := len(req.Entities.Workspaces) + len(req.Entities.Collections) +
		len(req.Entities.Bookmarks) + len(req.Entities.Tags) + len(req.Entities.Groups) +
		len(req.Entities.SmartCollections)
```

Also in `internal/handler/sync.go`, replace:

```go
	// ── Groups ────────────────────────────────────────────────────────────────
	var groupUpserts []model.Group
```

with:

```go
	// ── Smart collections ─────────────────────────────────────────────────────
	if len(req.Entities.SmartCollections) > 0 {
		smartCollectionIDs := make([]string, 0, len(req.Entities.SmartCollections))
		for _, collection := range req.Entities.SmartCollections {
			smartCollectionIDs = append(smartCollectionIDs, collection.ID)
		}
		smartRejected, err := upsertSmartCollections(ctx, tx, userID, seq, now, req.Entities.SmartCollections)
		if err != nil {
			respondSyncDatabaseError(c, "smart collection upsert", userID, smartCollectionIDs, err)
			return
		}
		rejected = append(rejected, smartRejected...)
	}

	// ── Groups ────────────────────────────────────────────────────────────────
	var groupUpserts []model.Group
```

Also in `internal/handler/sync.go`, replace:

```go
		Capabilities: model.SyncCapabilities{WorkspaceParentTombstone: true},
```

with:

```go
		Capabilities: model.SyncCapabilities{WorkspaceParentTombstone: true, SmartCollections: true},
```

Also in `internal/handler/sync.go`, replace:

```go
	if resp.Entities.Groups == nil {
		resp.Entities.Groups = []model.Group{}
	}
```

with:

```go
	if resp.Entities.Groups == nil {
		resp.Entities.Groups = []model.Group{}
	}

	smartCollections, err := loadSmartCollections(ctx, h.db, userID, afterSeq)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "smart collections query failed"})
		return
	}
	resp.Entities.SmartCollections = smartCollections
```

- [ ] **Step 6: Run the tests to verify they pass**

Run:

```bash
cd /Users/lieutenant/Documents/github/TabSlate-server
export TEST_DATABASE_URL='postgres://postgres:g2test@127.0.0.1:55434/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./internal/handler/ -run 'SmartCollections|TestSyncPullCapabilities|TestSyncPushTagQuotaEnforced' -count=1
```

Expected: PASS: the 6 new tests and the two existing ones.

- [ ] **Step 7: Build, vet, format**

Run: `GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./... && gofmt -l internal/ db/`
Expected: no output from `gofmt -l`.

- [ ] **Step 8: Commit**

```bash
git add db/schema.pg.sql internal/model/model.go internal/handler/sync.go internal/handler/smart_collections.go internal/handler/smart_collections_test.go
git commit -m "feat(sync): sync smart collections with last-write-wins and a 100 limit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- db/schema.pg.sql internal/model/model.go internal/handler/sync.go internal/handler/smart_collections.go internal/handler/smart_collections_test.go
```

---

### Task 2: Tombstone cleanup, server docs, and full server checks

**Files:**
- Modify: `internal/handler/cleanup.go`, `internal/handler/cleanup_test.go`, `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:**
- Consumes: Task 1's table; `openCleanupTestDB`, `newCleanupTestHandler`, `insertAuthTestUser` from the handler tests.
- Produces: `phase2` deletes smart collection tombstones older than the 7-day tombstone window, as it does for tags.

- [ ] **Step 1: Write the failing test**

Append to `internal/handler/cleanup_test.go`:

```go

func TestCleanupRemovesExpiredSmartCollectionTombstones(t *testing.T) {
	testDB := openCleanupTestDB(t)
	userID := insertAuthTestUser(t, testDB, authTestUserSeed{email: "smart-cleanup@example.com", password: "Password123"})
	old := time.Now().Add(-8 * 24 * time.Hour).UnixMilli()
	recent := time.Now().Add(-24 * time.Hour).UnixMilli()
	if _, err := testDB.Exec(t.Context(), `
		INSERT INTO smart_collections (id, user_id, name, query, seq, deleted_at, updated_at) VALUES
		('expired', $1, 'Old', 'a', 1, $2, $2),
		('recent', $1, 'New', 'a', 1, $3, $3),
		('live', $1, 'Live', 'a', 1, NULL, 1)`, userID, old, recent); err != nil {
		t.Fatal(err)
	}

	newCleanupTestHandler(testDB).runOnce(t.Context())

	var ids []string
	rows, err := testDB.Query(t.Context(), `SELECT id FROM smart_collections ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	if len(ids) != 2 || ids[0] != "live" || ids[1] != "recent" {
		t.Fatalf("remaining = %v, want [live recent]", ids)
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `GOTOOLCHAIN=local go test -p 1 ./internal/handler/ -run TestCleanupRemovesExpiredSmartCollectionTombstones -count=1` (with `TEST_DATABASE_URL` exported)
Expected: FAIL with `remaining = [expired live recent], want [live recent]`.

- [ ] **Step 3: Delete expired tombstones**

In `internal/handler/cleanup.go`, replace:

```go
	if _, err := h.db.Exec(ctx,
		`DELETE FROM tags WHERE deleted_at IS NOT NULL AND deleted_at < $1`, nowMs-tombstoneMs); err != nil {
		log.Printf("cleanup phase2 tags: %v", err)
	}
}
```

with:

```go
	if _, err := h.db.Exec(ctx,
		`DELETE FROM tags WHERE deleted_at IS NOT NULL AND deleted_at < $1`, nowMs-tombstoneMs); err != nil {
		log.Printf("cleanup phase2 tags: %v", err)
	}
	if _, err := h.db.Exec(ctx,
		`DELETE FROM smart_collections WHERE deleted_at IS NOT NULL AND deleted_at < $1`, nowMs-tombstoneMs); err != nil {
		log.Printf("cleanup phase2 smart collections: %v", err)
	}
}
```

- [ ] **Step 4: Update the server docs**

In `CLAUDE.md`, replace:

```markdown
Groups/saved_groups 无独立 CRUD 端点，通过 `/sync/push` 和 `/sync/pull` 同步。
```

with:

```markdown
Groups/saved_groups 无独立 CRUD 端点，通过 `/sync/push` 和 `/sync/pull` 同步；smart_collections（智能收藏集）同样只经这两个端点同步。
```

In `ARCHITECTURE.md`, replace:

```markdown
  2. 五张表各自 SELECT WHERE user_id=$1 AND seq>$2 ORDER BY seq ASC
```

with:

```markdown
  2. 六张表（含 smart_collections）各自 SELECT WHERE user_id=$1 AND seq>$2 ORDER BY seq ASC
```

Also in `ARCHITECTURE.md`, replace:

```markdown
  5. 返回 { server_seq, entities: {...}, capabilities: { workspace_parent_tombstone: true } }
```

with:

```markdown
  5. 返回 { server_seq, entities: {...}, capabilities: { workspace_parent_tombstone: true, smart_collections: true } }
```

Also in `ARCHITECTURE.md`, replace:

```markdown
- **永久删除三态**：
```

with:

```markdown
- **智能收藏集（smart_collections）**：保存的搜索语法查询，像标签一样全局（不属于工作区）。Push 由 `upsertSmartCollections`（`internal/handler/smart_collections.go`）处理：与标签相同，以服务端时钟 LWW（`updated_at < now` 才覆盖，否则 `stale`），墓碑的 `deleted_at` 由服务端写入且重放不延长；名称去首尾空格后 1–100 个字符、查询最多 1,000 个字符，否则 `invalid_field`（`field` 为 `name`/`query`）；每用户最多 100 个未删除的（`model.MaxSmartCollections`），超出为 `quota_exceeded`（type `smart_collection`），同一次推送中先处理墓碑。Pull 返回 `seq > after_seq` 的行（含墓碑），capabilities 带 `smart_collections: true`；旧扩展忽略该字段。墓碑保留期与标签相同（cleanup phase2，7 天），删除账号时随 `users` 外键级联删除。
- **永久删除三态**：
```

- [ ] **Step 5: Run the full server checks**

Run:

```bash
cd /Users/lieutenant/Documents/github/TabSlate-server
GOTOOLCHAIN=local go build ./...
GOTOOLCHAIN=local go vet ./...
GOTOOLCHAIN=local go test ./...
export TEST_DATABASE_URL='postgres://postgres:g2test@127.0.0.1:55434/tabslate_test?sslmode=disable'
GOTOOLCHAIN=local go test -p 1 ./... -count=1
git diff --stat main -- go.mod go.sum
```

Expected: everything passes, with and without the database, and the last command prints nothing.

- [ ] **Step 6: Commit and stop the test database**

```bash
git add internal/handler/cleanup.go internal/handler/cleanup_test.go CLAUDE.md ARCHITECTURE.md
git commit -m "feat(cleanup): expire smart collection tombstones like tags

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- internal/handler/cleanup.go internal/handler/cleanup_test.go CLAUDE.md ARCHITECTURE.md
docker stop tabslate-g2-test-pg
```

TabSlate-Cloud needs no code change: it uses TabSlate-server's sync handler. After this branch merges, rebuild Cloud and run its tests as usual.

---

### Task 3: Types, the push API, the IndexedDB store, and the sync rules

Start the extension work:

```bash
cd /Users/lieutenant/Documents/github/TabSlate
git branch --show-current
git status --short
git switch -c feat/smart-collections feat/search-syntax
bun install
bun test
```

Expected: `bun test` passes on G-1's branch before any change.

**Files:**
- Create: `lib/smart-collections.ts`
- Modify: `lib/types.ts`, `lib/api.ts`, `lib/idb.ts`
- Test: `test/smart-collections.test.ts`

**Interfaces:**
- Consumes: `SyncEntity`, `SyncPushResponse`, `request()` in `lib/api.ts`.
- Produces:
  - `interface SmartCollection { id; name; query; position; seq; deletedAt?; updatedAt; serverCopy? }` and `interface SmartCollectionServerCopy { name; query; position; seq; updatedAt }` in `lib/types.ts`;
  - in `lib/api.ts`: `interface ServerSmartCollection`, the optional `SyncEntities.smart_collections`, `SyncCapabilities.smart_collections`, and `api.syncPushSmartCollections(baseUrl, accessToken, smartCollections: SyncEntity[]): Promise<SyncPushResponse>`;
  - the IndexedDB store `smart-collections` (keyPath `id`) and `StoreName` `"smart-collections"`;
  - in `lib/smart-collections.ts`:
    - `MAX_SMART_COLLECTIONS = 100`, `MAX_SMART_COLLECTION_NAME_LENGTH = 100`, `MAX_SMART_COLLECTION_QUERY_LENGTH = 1000`, `SMART_COLLECTION_ENTITY_TYPE = "smart_collection"`;
    - `SmartCollectionInputError = "invalid_name" | "invalid_query"` and `smartCollectionInputError(name, query)`;
    - `liveSmartCollections(rows)`, `toServerSmartCollection(row): SyncEntity`, `fromServerSmartCollection(row): SmartCollection`;
    - `SmartCollectionChanges { next; puts; deletes }` and `mergeServerSmartCollections(local, server): SmartCollectionChanges`;
    - `SmartCollectionPushResult extends SmartCollectionChanges { limitReached }` and `applySmartCollectionPush(local, sent, response)`.

- [ ] **Step 1: Write the failing test**

Create `test/smart-collections.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";
import type { ServerSmartCollection, SyncPushResponse } from "@/lib/api";
import type { SmartCollection } from "@/lib/types";

const smart = await importFresh<typeof import("@/lib/smart-collections")>("lib/smart-collections.ts");

function row(id: string, overrides: Partial<SmartCollection> = {}): SmartCollection {
  return { id, name: id, query: `#${id}`, position: 1, seq: 0, updatedAt: 10, ...overrides };
}

function server(id: string, overrides: Partial<ServerSmartCollection> = {}): ServerSmartCollection {
  return { id, user_id: "u", name: id, query: `#${id}`, position: 1, seq: 7, updated_at: 20, ...overrides };
}

function pushed(rejected: SyncPushResponse["rejected"] = []): SyncPushResponse {
  return { server_seq: 9, rejected };
}

describe("validation", () => {
  test("names are 1 to 100 characters after trimming, counted like the server", () => {
    expect(smart.smartCollectionInputError("   ", "a")).toBe("invalid_name");
    expect(smart.smartCollectionInputError("😀".repeat(100), "a")).toBeNull();
    expect(smart.smartCollectionInputError("😀".repeat(101), "a")).toBe("invalid_name");
  });

  test("queries are 1 to 1,000 characters", () => {
    expect(smart.smartCollectionInputError("Name", "  ")).toBe("invalid_query");
    expect(smart.smartCollectionInputError("Name", "q".repeat(1000))).toBeNull();
    expect(smart.smartCollectionInputError("Name", "q".repeat(1001))).toBe("invalid_query");
  });
});

describe("wire conversion", () => {
  test("sends the fields the server stores, with a tombstone's deleted_at", () => {
    expect(smart.toServerSmartCollection(row("a", { deletedAt: 5 }))).toEqual({
      id: "a", name: "a", query: "#a", position: 1, seq: 0, updated_at: 10, deleted_at: 5,
    });
    expect("deleted_at" in smart.toServerSmartCollection(row("b"))).toBe(false);
  });

  test("a server row becomes a synced row that remembers the server's copy", () => {
    expect(smart.fromServerSmartCollection(server("a"))).toEqual({
      id: "a", name: "a", query: "#a", position: 1, seq: 7, updatedAt: 20,
      serverCopy: { name: "a", query: "#a", position: 1, seq: 7, updatedAt: 20 },
    });
  });
});

describe("merging pulled rows", () => {
  test("adds new rows and replaces synced ones", () => {
    const changes = smart.mergeServerSmartCollections([row("a", { seq: 3, name: "old" })], [server("a", { name: "new" }), server("b")]);
    expect(changes.next.map((candidate) => [candidate.id, candidate.name])).toEqual([["a", "new"], ["b", "b"]]);
    expect(changes.puts).toHaveLength(2);
  });

  test("keeps unpushed changes and only updates their server copy", () => {
    const changes = smart.mergeServerSmartCollections([row("a", { name: "local edit" })], [server("a", { name: "remote" })]);
    expect(changes.next[0]?.name).toBe("local edit");
    expect(changes.next[0]?.seq).toBe(0);
    expect(changes.next[0]?.serverCopy?.name).toBe("remote");
  });

  test("a server tombstone removes a synced row and leaves an unpushed one", () => {
    const changes = smart.mergeServerSmartCollections(
      [row("synced", { seq: 3 }), row("pending", { serverCopy: { name: "p", query: "q", position: 1, seq: 2, updatedAt: 1 } })],
      [server("synced", { deleted_at: 30 }), server("pending", { deleted_at: 30 })],
    );
    expect(changes.deletes).toEqual(["synced"]);
    expect(changes.next.map((candidate) => candidate.id)).toEqual(["pending"]);
    expect(changes.next[0]?.serverCopy).toBeUndefined();
  });
});

describe("applying a push", () => {
  test("confirms what was sent, but not rows edited since", () => {
    const sent = [row("a"), row("b")];
    const local = [row("a"), row("b", { name: "edited since" })];
    const result = smart.applySmartCollectionPush(local, sent, pushed());
    expect(result.next.find((candidate) => candidate.id === "a")).toEqual({
      ...row("a"), seq: 9, serverCopy: { name: "a", query: "#a", position: 1, seq: 9, updatedAt: 10 },
    });
    expect(result.next.find((candidate) => candidate.id === "b")?.seq).toBe(0);
    expect(result.puts.map((candidate) => candidate.id)).toEqual(["a"]);
  });

  test("a confirmed tombstone leaves the device", () => {
    const tombstone = row("a", { deletedAt: 5 });
    expect(smart.applySmartCollectionPush([tombstone], [tombstone], pushed()).deletes).toEqual(["a"]);
  });

  test("a rejection keeps the server's state: the copy comes back, or a row the server never had goes", () => {
    const copy = { name: "server name", query: "#s", position: 1, seq: 4, updatedAt: 3 };
    const edited = row("edited", { name: "x".repeat(5), serverCopy: copy });
    const fresh = row("fresh");
    const result = smart.applySmartCollectionPush([edited, fresh], [edited, fresh], pushed([
      { id: "edited", reason: "invalid_field", type: "smart_collection", field: "name" },
      { id: "fresh", reason: "quota_exceeded", type: "smart_collection" },
    ]));
    expect(result.next).toEqual([{ id: "edited", name: "server name", query: "#s", position: 1, seq: 4, updatedAt: 3, serverCopy: copy }]);
    expect(result.deletes).toEqual(["fresh"]);
    expect(result.limitReached).toBe(true);
  });

  test("a stale rejection leaves the row for the next push", () => {
    const result = smart.applySmartCollectionPush([row("a")], [row("a")], pushed([{ id: "a", reason: "stale", type: "smart_collection" }]));
    expect(result.next[0]?.seq).toBe(0);
    expect(result.puts).toEqual([]);
  });

  test("other entity types' rejections are not ours", () => {
    const result = smart.applySmartCollectionPush([row("a")], [row("a")], pushed([{ id: "a", reason: "quota_exceeded", type: "tag" }]));
    expect(result.next[0]?.seq).toBe(9);
    expect(result.limitReached).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/smart-collections.test.ts`
Expected: FAIL. Bun cannot find `lib/smart-collections.ts`.

- [ ] **Step 3: Add the types and the push API**

In `lib/types.ts`, replace:

```ts
export interface Bookmark {
```

with:

```ts
/** What the server last confirmed or sent for a smart collection; kept on the device only. */
export interface SmartCollectionServerCopy {
  name: string;
  query: string;
  position: number;
  seq: number;
  updatedAt: number;
}

/** A saved search query, global like tags. */
export interface SmartCollection {
  id: string;
  name: string;
  query: string;
  /** Newer smart collections have larger positions; the sidebar lists them newest first. */
  position: number;
  /** 0 while the device has a change the server has not confirmed. */
  seq: number;
  deletedAt?: number;
  updatedAt: number;
  /** Local only: what a rejected change goes back to. Missing when the server never had the row. */
  serverCopy?: SmartCollectionServerCopy;
}

export interface Bookmark {
```

In `lib/api.ts`, replace:

```ts
export interface SyncEntities {
  workspaces: ServerWorkspace[];
  collections: ServerCollection[];
  bookmarks: ServerBookmark[];
  tags: ServerTag[];
  groups: ServerGroup[];
}
```

with:

```ts
export interface ServerSmartCollection {
  id: string;
  user_id: string;
  name: string;
  query: string;
  position: number;
  seq: number;
  deleted_at?: number | null;
  updated_at: number;
}

export interface SyncEntities {
  workspaces: ServerWorkspace[];
  collections: ServerCollection[];
  bookmarks: ServerBookmark[];
  tags: ServerTag[];
  groups: ServerGroup[];
  /** Missing from servers without smart collections. */
  smart_collections?: ServerSmartCollection[];
}
```

Also in `lib/api.ts`, replace:

```ts
export interface SyncCapabilities {
  workspace_parent_tombstone?: boolean;
}
```

with:

```ts
export interface SyncCapabilities {
  workspace_parent_tombstone?: boolean;
  /** The server syncs smart collections; without it they stay on the device. */
  smart_collections?: boolean;
}
```

Also in `lib/api.ts`, replace:

```ts
interface SyncPullEntitiesWire {
  workspaces: SyncPullWorkspaceWire[];
  collections: ServerCollection[];
  bookmarks: ServerBookmark[];
  tags: ServerTag[];
  groups: ServerGroup[];
}
```

with:

```ts
interface SyncPullEntitiesWire {
  workspaces: SyncPullWorkspaceWire[];
  collections: ServerCollection[];
  bookmarks: ServerBookmark[];
  tags: ServerTag[];
  groups: ServerGroup[];
  smart_collections?: ServerSmartCollection[];
}
```

Also in `lib/api.ts`, replace:

```ts
  syncPush(
    baseUrl: string,
    accessToken: string,
    payload: SyncPushPayload,
  ): Promise<SyncPushResponse> {
    return request<SyncPushResponse>(baseUrl, "/sync/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ ...payload, protocol_version: 2 }),
    });
  },
```

with:

```ts
  syncPush(
    baseUrl: string,
    accessToken: string,
    payload: SyncPushPayload,
  ): Promise<SyncPushResponse> {
    return request<SyncPushResponse>(baseUrl, "/sync/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ ...payload, protocol_version: 2 }),
    });
  },

  /** Pushes smart collections on their own; they do not go through the sync queue. */
  syncPushSmartCollections(
    baseUrl: string,
    accessToken: string,
    smartCollections: SyncEntity[],
  ): Promise<SyncPushResponse> {
    return request<SyncPushResponse>(baseUrl, "/sync/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({
        protocol_version: 2,
        entities: { workspaces: [], collections: [], bookmarks: [], tags: [], groups: [], smart_collections: smartCollections },
      }),
    });
  },
```

- [ ] **Step 4: Add the IndexedDB store**

In `lib/idb.ts`, replace:

```ts
const DB_VERSION = 3;
```

with:

```ts
const DB_VERSION = 4;
```

Also in `lib/idb.ts`, replace:

```ts
  | "tab-group-titles"
  | "kv";
```

with:

```ts
  | "tab-group-titles"
  | "kv"
  | "smart-collections";
```

Also in `lib/idb.ts`, replace:

```ts
          if (!groupsStore.indexNames.contains("workspaceId")) {
            groupsStore.createIndex("workspaceId", "workspaceId", { unique: false });
          }
        }
      };
```

with:

```ts
          if (!groupsStore.indexNames.contains("workspaceId")) {
            groupsStore.createIndex("workspaceId", "workspaceId", { unique: false });
          }
        }
        if (event.oldVersion < 4 && !db.objectStoreNames.contains("smart-collections")) {
          // Smart collections (saved searches), global like tags.
          db.createObjectStore("smart-collections", { keyPath: "id" });
        }
      };
```

If C2-4 has already moved `DB_VERSION` to 4 (its `bookmark-snapshots` and `pending-snapshot-uploads` stores), this is the next version after that one. Set `DB_VERSION = 5`, write `event.oldVersion < 5`, and add the block after C2-4's `oldVersion < 4` block.

- [ ] **Step 5: Write the sync rules**

Create `lib/smart-collections.ts`:

```ts
import type { ServerSmartCollection, SyncEntity, SyncPushResponse } from "@/lib/api";
import type { SmartCollection, SmartCollectionServerCopy } from "@/lib/types";

export const MAX_SMART_COLLECTIONS = 100;
export const MAX_SMART_COLLECTION_NAME_LENGTH = 100;
export const MAX_SMART_COLLECTION_QUERY_LENGTH = 1000;
export const SMART_COLLECTION_ENTITY_TYPE = "smart_collection";

export type SmartCollectionInputError = "invalid_name" | "invalid_query";

/** Characters as the server counts them: code points, not UTF-16 units. */
function characterCount(text: string): number {
  return [...text].length;
}

/** The server's limits, and a non-empty query, which an open smart collection needs. */
export function smartCollectionInputError(name: string, query: string): SmartCollectionInputError | null {
  const nameLength = characterCount(name.trim());
  if (nameLength < 1 || nameLength > MAX_SMART_COLLECTION_NAME_LENGTH) {
    return "invalid_name";
  }
  if (!query.trim() || characterCount(query) > MAX_SMART_COLLECTION_QUERY_LENGTH) {
    return "invalid_query";
  }
  return null;
}

export function liveSmartCollections(rows: readonly SmartCollection[]): SmartCollection[] {
  return rows.filter((row) => row.deletedAt === undefined);
}

function copyOf(row: SmartCollection, seq: number): SmartCollectionServerCopy {
  return { name: row.name, query: row.query, position: row.position, seq, updatedAt: row.updatedAt };
}

function withoutServerCopy(row: SmartCollection): SmartCollection {
  const copy: SmartCollection = { id: row.id, name: row.name, query: row.query, position: row.position, seq: row.seq, updatedAt: row.updatedAt };
  if (row.deletedAt !== undefined) {
    copy.deletedAt = row.deletedAt;
  }
  return copy;
}

export function toServerSmartCollection(row: SmartCollection): SyncEntity {
  const entity: SyncEntity = {
    id: row.id, name: row.name, query: row.query, position: row.position, seq: row.seq, updated_at: row.updatedAt,
  };
  if (row.deletedAt !== undefined) {
    entity.deleted_at = row.deletedAt;
  }
  return entity;
}

export function fromServerSmartCollection(row: ServerSmartCollection): SmartCollection {
  const collection: SmartCollection = {
    id: row.id, name: row.name, query: row.query, position: row.position, seq: row.seq, updatedAt: row.updated_at,
  };
  return { ...collection, serverCopy: copyOf(collection, row.seq) };
}

export interface SmartCollectionChanges {
  next: SmartCollection[];
  /** Rows to write to IndexedDB. */
  puts: SmartCollection[];
  /** Row IDs to remove from IndexedDB. */
  deletes: string[];
}

/**
 * Merges pulled rows. A server row replaces a synced local one; a local row
 * with unpushed changes stays, and only learns the server's copy. A server
 * tombstone removes a synced row; an unpushed one stays and its push wins
 * later, last write wins.
 */
export function mergeServerSmartCollections(
  local: readonly SmartCollection[],
  server: readonly ServerSmartCollection[],
): SmartCollectionChanges {
  const byId = new Map(local.map((row) => [row.id, row]));
  const puts: SmartCollection[] = [];
  const deletes: string[] = [];
  for (const row of server) {
    const current = byId.get(row.id);
    const pending = current !== undefined && current.seq === 0;
    if (row.deleted_at !== undefined && row.deleted_at !== null) {
      if (current && !pending) {
        byId.delete(row.id);
        deletes.push(row.id);
      } else if (current) {
        const kept = withoutServerCopy(current);
        byId.set(row.id, kept);
        puts.push(kept);
      }
      continue;
    }
    const incoming = fromServerSmartCollection(row);
    if (current && pending) {
      const kept: SmartCollection = { ...current, serverCopy: incoming.serverCopy };
      byId.set(row.id, kept);
      puts.push(kept);
      continue;
    }
    byId.set(row.id, incoming);
    puts.push(incoming);
  }
  return { next: [...byId.values()], puts, deletes };
}

export interface SmartCollectionPushResult extends SmartCollectionChanges {
  /** A row was rejected for the 100 limit. */
  limitReached: boolean;
}

function sameContent(left: SmartCollection, right: SmartCollection): boolean {
  return left.name === right.name && left.query === right.query &&
    left.position === right.position && left.deletedAt === right.deletedAt;
}

/**
 * Applies a push response to the rows that still equal what was sent. A row
 * edited since keeps its change for the next push. A rejected row keeps the
 * server's state: its server copy comes back, or it goes when the server never
 * had it. A stale rejection waits for the pull that brings the newer row.
 */
export function applySmartCollectionPush(
  local: readonly SmartCollection[],
  sent: readonly SmartCollection[],
  response: SyncPushResponse,
): SmartCollectionPushResult {
  const reasons = new Map<string, string>();
  for (const rejection of response.rejected) {
    if (rejection.type === SMART_COLLECTION_ENTITY_TYPE) {
      reasons.set(rejection.id, rejection.reason);
    }
  }
  const byId = new Map(local.map((row) => [row.id, row]));
  const puts: SmartCollection[] = [];
  const deletes: string[] = [];
  let limitReached = false;
  for (const pushed of sent) {
    const current = byId.get(pushed.id);
    if (!current || current.seq !== 0 || !sameContent(current, pushed)) {
      continue;
    }
    const reason = reasons.get(pushed.id);
    if (reason === undefined) {
      if (current.deletedAt !== undefined) {
        byId.delete(current.id);
        deletes.push(current.id);
        continue;
      }
      const confirmed: SmartCollection = { ...current, seq: response.server_seq, serverCopy: copyOf(current, response.server_seq) };
      byId.set(current.id, confirmed);
      puts.push(confirmed);
      continue;
    }
    if (reason === "stale") {
      continue;
    }
    if (reason === "quota_exceeded") {
      limitReached = true;
    }
    const copy = current.serverCopy;
    if (!copy) {
      byId.delete(current.id);
      deletes.push(current.id);
      continue;
    }
    const restored: SmartCollection = {
      id: current.id, name: copy.name, query: copy.query, position: copy.position, seq: copy.seq, updatedAt: copy.updatedAt, serverCopy: copy,
    };
    byId.set(current.id, restored);
    puts.push(restored);
  }
  return { next: [...byId.values()], puts, deletes, limitReached };
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `bun test test/smart-collections.test.ts`
Expected: PASS, 12 tests.

- [ ] **Step 7: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add lib/types.ts lib/api.ts lib/idb.ts lib/smart-collections.ts test/smart-collections.test.ts
git commit -m "feat(smart-collections): add the type, the push API, the IndexedDB store, and the sync rules

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/types.ts lib/api.ts lib/idb.ts lib/smart-collections.ts test/smart-collections.test.ts
```

---

### Task 4: The smart collections store, wired into hydration and the pull

**Files:**
- Create: `store/smart-collections-store.ts`
- Modify: `lib/workspace-lifecycle-coordinator.ts`, `entrypoints/newtab/App.tsx`
- Test: `test/smart-collections-store.test.ts`, `test/smart-collections-pull.test.ts`

**Interfaces:**
- Consumes: Task 3's helpers; `api.syncPushSmartCollections`; `idbGetAll` and `idbBulkWrite` (`BulkWriteOp`); `useAuthStore` (`accessToken`, `serverUrl`, `user.is_verified`); `useBookmarksStore` (`setSelectedCollection`, `clearTags`, `setFilterType`, `setSearchQuery`); `useWorkspaceStore.activeWorkspaceId`; `generateId`.
- Produces `useSmartCollectionsStore`:
  - state: `smartCollections`, `openId`, `serverSupported`, `limitAlertVisible`, and `_hydrated`;
  - `hydrate()`, `create({ name, query })` and `update(id, patch)`, which resolve to `SmartCollectionResult` (`{ ok: true; id } | { ok: false; error: "invalid_name" | "invalid_query" | "limit" | "missing" }`), `remove(id)`, `open(id)`, `close()`, `mergeFromServer(response)`, `sweepUnsynced()`, and `reset()`.
- `WorkspacePullOrchestrationDependencies.mergeSmartCollections?()` runs right after `mergeBookmarks`. The App wires it, hydrates and resets the store with the others, and adds its sweep to the pull's sweep.

- [ ] **Step 1: Write the failing tests**

Create `test/smart-collections-store.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { makeWorkspace } from "./helpers/library-fixtures";
import type { ApiUser, SyncEntity, SyncPullResponse, SyncPushResponse } from "@/lib/api";
import type { SmartCollection } from "@/lib/types";

const replacer = createModuleReplacer();
const rows = new Map<string, SmartCollection>();
const pushes: SyncEntity[][] = [];
const user: ApiUser = { id: "user-1", name: "Sam", email: "sam@example.test", is_verified: true, created_at: 1, updated_at: 2 };
let respond: (sent: SyncEntity[]) => SyncPushResponse = () => ({ server_seq: 9, rejected: [] });
let store: typeof import("@/store/smart-collections-store").useSmartCollectionsStore;
let bookmarks: typeof import("@/store/bookmarks-store").useBookmarksStore;
let workspace: typeof import("@/store/workspace-store").useWorkspaceStore;
let auth: typeof import("@/store/auth-store").useAuthStore;

function pull(smartCollections: NonNullable<SyncPullResponse["entities"]["smart_collections"]> = [], supported = true): SyncPullResponse {
  return {
    entities: { workspaces: [], collections: [], bookmarks: [], tags: [], groups: [], smart_collections: smartCollections },
    server_seq: 5,
    capabilities: supported ? { workspace_parent_tombstone: true, smart_collections: true } : { workspace_parent_tombstone: true },
  };
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(async () => {
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGetAll: async () => [...rows.values()].map((candidate) => structuredClone(candidate)),
    idbBulkWrite: async (ops: Array<{ type: "put"; value: SmartCollection } | { type: "delete"; key: string }>) => {
      for (const op of ops) {
        if (op.type === "put") {
          rows.set(op.value.id, structuredClone(op.value));
        } else {
          rows.delete(op.key);
        }
      }
    },
  });
  const realApi = await importFresh<typeof import("@/lib/api")>("lib/api.ts");
  await replacer.replace("@/lib/api", {
    ...realApi,
    syncPushSmartCollections: async (_baseUrl: string, _token: string, sent: SyncEntity[]) => {
      pushes.push(sent);
      return respond(sent);
    },
  });
  await replacer.replace("@/lib/auth-storage-adapter", {
    authStorageAdapter: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  });
  const authModule = await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts");
  await replacer.replace("@/store/auth-store", authModule);
  auth = authModule.useAuthStore;
  const bookmarksModule = await importFresh<typeof import("@/store/bookmarks-store")>("store/bookmarks-store.ts");
  await replacer.replace("@/store/bookmarks-store", bookmarksModule);
  bookmarks = bookmarksModule.useBookmarksStore;
  const workspaceModule = await importFresh<typeof import("@/store/workspace-store")>("store/workspace-store.ts");
  await replacer.replace("@/store/workspace-store", workspaceModule);
  workspace = workspaceModule.useWorkspaceStore;
  store = (await importFresh<typeof import("@/store/smart-collections-store")>("store/smart-collections-store.ts")).useSmartCollectionsStore;
});

afterAll(() => {
  replacer.restore();
});

beforeEach(() => {
  store.getState().reset();
  rows.clear();
  pushes.length = 0;
  respond = () => ({ server_seq: 9, rejected: [] });
  auth.setState({ user, accessToken: "token", serverUrl: "https://sync.example.test" });
  workspace.setState({ activeWorkspaceId: "home", workspaces: [makeWorkspace("home"), makeWorkspace("work")] });
  bookmarks.setState({ selectedCollection: "all", selectedTags: [], filterType: "all", searchQuery: "" });
});

describe("local changes", () => {
  test("hydrate loads the stored rows", async () => {
    rows.set("a", { id: "a", name: "A", query: "#a", position: 1, seq: 4, updatedAt: 1 });
    await store.getState().hydrate();
    expect(store.getState().smartCollections.map((row) => row.id)).toEqual(["a"]);
    expect(store.getState()._hydrated).toBe(true);
  });

  test("create validates, stores an unsynced row, and puts new ones on top", async () => {
    expect(await store.getState().create({ name: " ", query: "#a" })).toEqual({ ok: false, error: "invalid_name" });
    expect(await store.getState().create({ name: "A", query: " " })).toEqual({ ok: false, error: "invalid_query" });
    const first = await store.getState().create({ name: " Design ", query: " #design " });
    const second = await store.getState().create({ name: "Docs", query: "site:docs.example.com" });
    expect(first.ok && second.ok).toBe(true);
    const [one, two] = store.getState().smartCollections;
    expect([one?.name, one?.query, one?.seq]).toEqual(["Design", "#design", 0]);
    expect((two?.position ?? 0) > (one?.position ?? 0)).toBe(true);
    expect(rows.size).toBe(2);
  });

  test("the 101st is blocked with the limit alert", async () => {
    for (let index = 0; index < 100; index += 1) {
      rows.set(`r${index}`, { id: `r${index}`, name: "n", query: "q", position: index, seq: 1, updatedAt: 1 });
    }
    await store.getState().hydrate();
    expect(await store.getState().create({ name: "One more", query: "q" })).toEqual({ ok: false, error: "limit" });
    expect(store.getState().limitAlertVisible).toBe(true);
  });

  test("deleting a row the server never had removes it at once", async () => {
    const created = await store.getState().create({ name: "Temp", query: "#t" });
    if (!created.ok) {
      throw new Error("create failed");
    }
    await store.getState().remove(created.id);
    expect(store.getState().smartCollections).toEqual([]);
    expect(rows.size).toBe(0);
  });
});

describe("syncing", () => {
  test("nothing is pushed until a pull says the server supports smart collections", async () => {
    await store.getState().create({ name: "A", query: "#a" });
    await store.getState().mergeFromServer(pull([], false));
    store.getState().sweepUnsynced();
    await flush();
    expect(pushes).toEqual([]);
    await store.getState().mergeFromServer(pull());
    store.getState().sweepUnsynced();
    await flush();
    expect(pushes).toHaveLength(1);
    expect(pushes[0]?.[0]).toMatchObject({ name: "A", query: "#a", seq: 0 });
    expect(store.getState().smartCollections[0]?.seq).toBe(9);
    expect(rows.get(store.getState().smartCollections[0]?.id ?? "")?.seq).toBe(9);
  });

  test("rows created as a guest are pushed after signing in", async () => {
    auth.setState({ user: null, accessToken: null });
    await store.getState().create({ name: "Guest", query: "#g" });
    await store.getState().mergeFromServer(pull());
    store.getState().sweepUnsynced();
    await flush();
    expect(pushes).toEqual([]);
    auth.setState({ user, accessToken: "token" });
    store.getState().sweepUnsynced();
    await flush();
    expect(pushes).toHaveLength(1);
  });

  test("a synced delete becomes a tombstone that leaves once the server confirms it", async () => {
    await store.getState().mergeFromServer(pull([{ id: "a", user_id: "u", name: "A", query: "#a", position: 1, seq: 3, updated_at: 1 }]));
    await store.getState().remove("a");
    expect(typeof store.getState().smartCollections[0]?.deletedAt).toBe("number");
    store.getState().sweepUnsynced();
    await flush();
    expect(typeof pushes[0]?.[0]?.deleted_at).toBe("number");
    expect(store.getState().smartCollections).toEqual([]);
  });

  test("a limit rejection removes the new row and shows the alert", async () => {
    respond = (sent) => ({ server_seq: 9, rejected: sent.map((entity) => ({ id: entity.id, reason: "quota_exceeded", type: "smart_collection" })) });
    await store.getState().create({ name: "Too many", query: "#x" });
    await store.getState().mergeFromServer(pull());
    store.getState().sweepUnsynced();
    await flush();
    expect(store.getState().smartCollections).toEqual([]);
    expect(store.getState().limitAlertVisible).toBe(true);
  });

  test("pulled rows merge, and a pending local change survives", async () => {
    await store.getState().mergeFromServer(pull([{ id: "a", user_id: "u", name: "A", query: "#a", position: 1, seq: 3, updated_at: 1 }], false));
    await store.getState().update("a", { name: "Local" });
    await store.getState().mergeFromServer(pull([{ id: "a", user_id: "u", name: "Remote", query: "#a", position: 1, seq: 4, updated_at: 2 }], false));
    expect(store.getState().smartCollections[0]?.name).toBe("Local");
    expect(store.getState().smartCollections[0]?.serverCopy?.name).toBe("Remote");
  });
});

describe("opening", () => {
  async function openOne(): Promise<string> {
    const created = await store.getState().create({ name: "Design", query: "#design" });
    if (!created.ok) {
      throw new Error("create failed");
    }
    bookmarks.setState({ selectedCollection: "reading", selectedTags: ["t"], filterType: "favorites" });
    store.getState().open(created.id);
    return created.id;
  }

  test("switches to all bookmarks, clears the filters, and applies the query", async () => {
    const id = await openOne();
    const state = bookmarks.getState();
    expect([state.selectedCollection, state.selectedTags, state.filterType, state.searchQuery]).toEqual(["all", [], "all", "#design"]);
    expect(store.getState().openId).toBe(id);
  });

  test("editing the query keeps it open; clearing the search leaves it", async () => {
    await openOne();
    bookmarks.getState().setSearchQuery("#design is:fav");
    expect(store.getState().openId).not.toBeNull();
    bookmarks.getState().setSearchQuery("");
    expect(store.getState().openId).toBeNull();
  });

  test("changing the collection, tags, type filter, or workspace leaves it", async () => {
    for (const leave of [
      () => bookmarks.getState().setSelectedCollection("reading"),
      () => bookmarks.setState({ selectedTags: ["t"] }),
      () => bookmarks.getState().setFilterType("favorites"),
      () => workspace.setState({ activeWorkspaceId: "work" }),
    ]) {
      workspace.setState({ activeWorkspaceId: "home" });
      await openOne();
      leave();
      expect(store.getState().openId).toBeNull();
    }
  });
});
```

Create `test/smart-collections-pull.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { expect, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";

const { orchestrateWorkspacePull } = await importFresh<typeof import("@/lib/workspace-lifecycle-coordinator")>(
  "lib/workspace-lifecycle-coordinator.ts",
);

test("smart collections merge after bookmarks and before the sequence is committed", async () => {
  const steps: string[] = [];
  const step = (name: string) => async () => {
    steps.push(name);
  };
  const committed = await orchestrateWorkspacePull({
    isCurrent: () => true,
    prepareGuest: step("prepareGuest"),
    mergeWorkspaces: async () => {
      steps.push("mergeWorkspaces");
      return { terminalWorkspaceIds: [], restoredWorkspaceIds: [] };
    },
    mergeGroups: step("mergeGroups"),
    mergeBookmarks: step("mergeBookmarks"),
    mergeSmartCollections: step("mergeSmartCollections"),
    cleanTerminalAggregates: step("cleanTerminalAggregates"),
    clearRestoredConflictTrees: step("clearRestoredConflictTrees"),
    confirmGuest: step("confirmGuest"),
    reconcileLifecycle: step("reconcileLifecycle"),
    sweepUnsynced: step("sweepUnsynced"),
    commitCheckpoint: async () => {
      steps.push("commitCheckpoint");
      return true;
    },
  });
  expect(committed).toBe(true);
  expect(steps.indexOf("mergeSmartCollections")).toBe(steps.indexOf("mergeBookmarks") + 1);
  expect(steps.indexOf("mergeSmartCollections") < steps.indexOf("commitCheckpoint")).toBe(true);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/smart-collections-store.test.ts test/smart-collections-pull.test.ts`
Expected: FAIL. Bun cannot find `store/smart-collections-store.ts`, and the pull test reports `mergeSmartCollections` missing from the steps (index -1).

- [ ] **Step 3: Write the store**

Create `store/smart-collections-store.ts`:

```ts
import { create } from "zustand";
import { api, type SyncPullResponse } from "@/lib/api";
import { generateId } from "@/lib/id";
import { idbBulkWrite, idbGetAll, type BulkWriteOp } from "@/lib/idb";
import {
  MAX_SMART_COLLECTIONS,
  applySmartCollectionPush,
  liveSmartCollections,
  mergeServerSmartCollections,
  smartCollectionInputError,
  toServerSmartCollection,
  type SmartCollectionChanges,
  type SmartCollectionInputError,
} from "@/lib/smart-collections";
import type { SmartCollection } from "@/lib/types";
import { useAuthStore } from "@/store/auth-store";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useWorkspaceStore } from "@/store/workspace-store";

const PUSH_DELAY_MS = 1000;
const LIMIT_ALERT_MS = 3000;

export type SmartCollectionResult =
  | { ok: true; id: string }
  | { ok: false; error: SmartCollectionInputError | "limit" | "missing" };

export interface SmartCollectionPatch {
  name?: string;
  query?: string;
}

interface SmartCollectionsState {
  smartCollections: SmartCollection[];
  /** The smart collection whose query is the list filter, or null. */
  openId: string | null;
  /** The last pull said the server syncs smart collections. */
  serverSupported: boolean;
  /** "You can have up to 100 smart collections", for a few seconds. */
  limitAlertVisible: boolean;
  _hydrated: boolean;
  hydrate: () => Promise<void>;
  create: (input: { name: string; query: string }) => Promise<SmartCollectionResult>;
  update: (id: string, patch: SmartCollectionPatch) => Promise<SmartCollectionResult>;
  remove: (id: string) => Promise<void>;
  open: (id: string) => void;
  close: () => void;
  mergeFromServer: (response: SyncPullResponse) => Promise<void>;
  /** Pushes unsynced rows; the pull calls it after merging. */
  sweepUnsynced: () => void;
  reset: () => void;
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pushRunning = false;
let pushAgain = false;
let limitAlertTimer: ReturnType<typeof setTimeout> | null = null;
let stopWatchingOpen: (() => void) | null = null;

function toOps(changes: Pick<SmartCollectionChanges, "puts" | "deletes">): BulkWriteOp[] {
  return [
    ...changes.puts.map((row): BulkWriteOp => ({ type: "put", store: "smart-collections", value: row })),
    ...changes.deletes.map((id): BulkWriteOp => ({ type: "delete", store: "smart-collections", key: id })),
  ];
}

/** A verified session; the server's capability is checked separately. */
function pushCredentials(): { baseUrl: string; accessToken: string } | null {
  const auth = useAuthStore.getState();
  if (!auth.accessToken || !auth.serverUrl || auth.user?.is_verified !== true) {
    return null;
  }
  return { baseUrl: auth.serverUrl, accessToken: auth.accessToken };
}

function showLimitAlert(): void {
  if (limitAlertTimer) {
    clearTimeout(limitAlertTimer);
  }
  useSmartCollectionsStore.setState({ limitAlertVisible: true });
  limitAlertTimer = setTimeout(() => {
    limitAlertTimer = null;
    useSmartCollectionsStore.setState({ limitAlertVisible: false });
  }, LIMIT_ALERT_MS);
}

function closeIfOpenGone(): void {
  const { openId, smartCollections } = useSmartCollectionsStore.getState();
  if (openId && !smartCollections.some((row) => row.id === openId && row.deletedAt === undefined)) {
    useSmartCollectionsStore.getState().close();
  }
}

/**
 * Pushes the unsynced rows on their own channel (see the plan's notes). An
 * older server would drop the field, so nothing is pushed without its
 * capability. Failures leave the rows unsynced for the next sweep.
 */
async function pushUnsynced(): Promise<void> {
  if (pushRunning) {
    pushAgain = true;
    return;
  }
  const credentials = pushCredentials();
  const state = useSmartCollectionsStore.getState();
  if (!credentials || !state.serverSupported) {
    return;
  }
  const sent = state.smartCollections.filter((row) => row.seq === 0);
  if (sent.length === 0) {
    return;
  }
  pushRunning = true;
  try {
    const response = await api.syncPushSmartCollections(credentials.baseUrl, credentials.accessToken, sent.map(toServerSmartCollection));
    const result = applySmartCollectionPush(useSmartCollectionsStore.getState().smartCollections, sent, response);
    await idbBulkWrite(toOps(result));
    useSmartCollectionsStore.setState({ smartCollections: result.next });
    if (result.limitReached) {
      showLimitAlert();
    }
    closeIfOpenGone();
  } catch {
    // The rows stay unsynced; the sweep after the next pull pushes them again.
  } finally {
    pushRunning = false;
    if (pushAgain) {
      pushAgain = false;
      void pushUnsynced();
    }
  }
}

function schedulePush(): void {
  if (pushTimer) {
    clearTimeout(pushTimer);
  }
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void pushUnsynced();
  }, PUSH_DELAY_MS);
}

/** Leaves the open smart collection when the list leaves its state. */
function watchOpen(workspaceId: string): void {
  stopWatchingOpen?.();
  const unsubscribeBookmarks = useBookmarksStore.subscribe((state) => {
    if (state.selectedCollection !== "all" || state.selectedTags.length > 0 || state.filterType !== "all" || state.searchQuery === "") {
      useSmartCollectionsStore.getState().close();
    }
  });
  const unsubscribeWorkspace = useWorkspaceStore.subscribe((state) => {
    if (state.activeWorkspaceId !== workspaceId) {
      useSmartCollectionsStore.getState().close();
    }
  });
  stopWatchingOpen = () => {
    unsubscribeBookmarks();
    unsubscribeWorkspace();
  };
}

export const useSmartCollectionsStore = create<SmartCollectionsState>()((set, get) => ({
  smartCollections: [],
  openId: null,
  serverSupported: false,
  limitAlertVisible: false,
  _hydrated: false,

  hydrate: async () => {
    try {
      const rows = await idbGetAll<SmartCollection>("smart-collections");
      set({ smartCollections: rows, _hydrated: true });
    } catch {
      set({ _hydrated: true });
    }
  },

  create: async ({ name, query }) => {
    const error = smartCollectionInputError(name, query);
    if (error) {
      return { ok: false, error };
    }
    const live = liveSmartCollections(get().smartCollections);
    if (live.length >= MAX_SMART_COLLECTIONS) {
      showLimitAlert();
      return { ok: false, error: "limit" };
    }
    const row: SmartCollection = {
      id: generateId(),
      name: name.trim(),
      query: query.trim(),
      position: live.reduce((highest, current) => Math.max(highest, current.position), 0) + 1,
      seq: 0,
      updatedAt: Date.now(),
    };
    await idbBulkWrite(toOps({ puts: [row], deletes: [] }));
    set((state) => ({ smartCollections: [...state.smartCollections, row] }));
    schedulePush();
    return { ok: true, id: row.id };
  },

  update: async (id, patch) => {
    const current = get().smartCollections.find((row) => row.id === id && row.deletedAt === undefined);
    if (!current) {
      return { ok: false, error: "missing" };
    }
    const name = patch.name ?? current.name;
    const query = patch.query ?? current.query;
    const error = smartCollectionInputError(name, query);
    if (error) {
      return { ok: false, error };
    }
    const row: SmartCollection = { ...current, name: name.trim(), query: query.trim(), seq: 0, updatedAt: Date.now() };
    await idbBulkWrite(toOps({ puts: [row], deletes: [] }));
    set((state) => ({ smartCollections: state.smartCollections.map((candidate) => (candidate.id === id ? row : candidate)) }));
    if (get().openId === id && patch.query !== undefined) {
      useBookmarksStore.getState().setSearchQuery(row.query);
    }
    schedulePush();
    return { ok: true, id };
  },

  remove: async (id) => {
    const current = get().smartCollections.find((row) => row.id === id && row.deletedAt === undefined);
    if (!current) {
      return;
    }
    if (get().openId === id) {
      get().close();
    }
    if (!current.serverCopy) {
      // The server never had it: nothing to tell it.
      await idbBulkWrite(toOps({ puts: [], deletes: [id] }));
      set((state) => ({ smartCollections: state.smartCollections.filter((row) => row.id !== id) }));
      return;
    }
    const now = Date.now();
    const tombstone: SmartCollection = { ...current, deletedAt: now, seq: 0, updatedAt: now };
    await idbBulkWrite(toOps({ puts: [tombstone], deletes: [] }));
    set((state) => ({ smartCollections: state.smartCollections.map((row) => (row.id === id ? tombstone : row)) }));
    schedulePush();
  },

  open: (id) => {
    const row = get().smartCollections.find((candidate) => candidate.id === id && candidate.deletedAt === undefined);
    if (!row) {
      return;
    }
    stopWatchingOpen?.();
    stopWatchingOpen = null;
    const bookmarks = useBookmarksStore.getState();
    bookmarks.setSelectedCollection("all");
    bookmarks.clearTags();
    bookmarks.setFilterType("all");
    bookmarks.setSearchQuery(row.query);
    set({ openId: id });
    watchOpen(useWorkspaceStore.getState().activeWorkspaceId);
  },

  close: () => {
    stopWatchingOpen?.();
    stopWatchingOpen = null;
    if (get().openId !== null) {
      set({ openId: null });
    }
  },

  mergeFromServer: async (response) => {
    const changes = mergeServerSmartCollections(get().smartCollections, response.entities.smart_collections ?? []);
    if (changes.puts.length > 0 || changes.deletes.length > 0) {
      await idbBulkWrite(toOps(changes));
    }
    set({ smartCollections: changes.next, serverSupported: response.capabilities?.smart_collections === true });
    closeIfOpenGone();
  },

  sweepUnsynced: () => {
    void pushUnsynced();
  },

  reset: () => {
    stopWatchingOpen?.();
    stopWatchingOpen = null;
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    if (limitAlertTimer) {
      clearTimeout(limitAlertTimer);
      limitAlertTimer = null;
    }
    set({ smartCollections: [], openId: null, serverSupported: false, limitAlertVisible: false, _hydrated: true });
  },
}));
```

- [ ] **Step 4: Merge smart collections in the pull**

In `lib/workspace-lifecycle-coordinator.ts`, replace:

```ts
  mergeBookmarks(): Promise<void>;
  cleanTerminalAggregates(summary: MergeSummary): Promise<void>;
```

with:

```ts
  mergeBookmarks(): Promise<void>;
  /** Smart collections are global; they merge before the sequence is committed. */
  mergeSmartCollections?(): Promise<void>;
  cleanTerminalAggregates(summary: MergeSummary): Promise<void>;
```

Also in `lib/workspace-lifecycle-coordinator.ts`, replace:

```ts
  await dependencies.mergeBookmarks();
  if (!current()) {
    return false;
  }
  await dependencies.cleanTerminalAggregates(summary);
```

with:

```ts
  await dependencies.mergeBookmarks();
  if (!current()) {
    return false;
  }
  await dependencies.mergeSmartCollections?.();
  if (!current()) {
    return false;
  }
  await dependencies.cleanTerminalAggregates(summary);
```

If C2-4 added `mergeSnapshots?` at the same place, keep both, snapshots first.

In `entrypoints/newtab/App.tsx`, replace:

```tsx
import { useSettingsStore } from "@/store/settings-store";
```

with:

```tsx
import { useSettingsStore } from "@/store/settings-store";
import { useSmartCollectionsStore } from "@/store/smart-collections-store";
```

Also in `entrypoints/newtab/App.tsx`, replace:

```tsx
  const settingsHydrated = useSettingsStore((s) => s._hydrated);
```

with:

```tsx
  const settingsHydrated = useSettingsStore((s) => s._hydrated);
  const smartCollectionsHydrated = useSmartCollectionsStore((s) => s._hydrated);
```

Also in `entrypoints/newtab/App.tsx`, replace:

```tsx
    groupsHydrated &&
    settingsHydrated;
```

with:

```tsx
    groupsHydrated &&
    settingsHydrated &&
    smartCollectionsHydrated;
```

Also in `entrypoints/newtab/App.tsx`, replace:

```tsx
      useSettingsStore.getState().hydrate(),
    ]);
```

with:

```tsx
      useSettingsStore.getState().hydrate(),
      useSmartCollectionsStore.getState().hydrate(),
    ]);
```

Also in `entrypoints/newtab/App.tsx`, replace:

```tsx
      useSettingsStore.getState().reset();
      usePlanStore.getState().clear();
```

with:

```tsx
      useSettingsStore.getState().reset();
      useSmartCollectionsStore.getState().reset();
      usePlanStore.getState().clear();
```

Also in `entrypoints/newtab/App.tsx`, replace:

```tsx
          mergeBookmarks: () => mergeBookmarksRef.current(authoritativeResponse),
```

with:

```tsx
          mergeBookmarks: () => mergeBookmarksRef.current(authoritativeResponse),
          mergeSmartCollections: () => useSmartCollectionsStore.getState().mergeFromServer(authoritativeResponse),
```

Also in `entrypoints/newtab/App.tsx`, replace:

```tsx
          sweepUnsynced: sweepAllUnsynced,
```

with:

```tsx
          sweepUnsynced: async () => {
            await sweepAllUnsynced();
            useSmartCollectionsStore.getState().sweepUnsynced();
          },
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `bun test test/smart-collections-store.test.ts test/smart-collections-pull.test.ts test/smart-collections.test.ts test/sync-pull-persistence.test.js test/workspace-lifecycle-coordinator.test.ts test/context-menu-save-ack.test.tsx`
Expected: PASS: 12 tests in `smart-collections-store`, 1 in `smart-collections-pull`, and the existing files unchanged.

- [ ] **Step 6: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add store/smart-collections-store.ts lib/workspace-lifecycle-coordinator.ts entrypoints/newtab/App.tsx test/smart-collections-store.test.ts test/smart-collections-pull.test.ts
git commit -m "feat(smart-collections): add the store, its own push, and the pull merge

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- store/smart-collections-store.ts lib/workspace-lifecycle-coordinator.ts entrypoints/newtab/App.tsx test/smart-collections-store.test.ts test/smart-collections-pull.test.ts
```

---

### Task 5: The sidebar section, the dialogs, and the chip

**Files:**
- Create: `components/dashboard/sidebar/smart-collection-dialog.tsx`, `components/dashboard/sidebar/smart-collections-section.tsx`
- Modify: `components/dashboard/sidebar/index.tsx`, `components/dashboard/search/search-filter-chip.tsx` (G-1's; replace the whole file), both `messages.json`
- Test: `test/smart-collections-ui.test.tsx`, `test/smart-collections-i18n.test.ts`

**Interfaces:**
- Consumes: Task 4's `useSmartCollectionsStore` (`smartCollections`, `openId`, `limitAlertVisible`, `create`, `update`, `remove`, `open`); G-1's `searchQuery` list filter; `SectionHeader`, `SidebarGroup`, `SidebarGroupContent`, `SidebarMenu`, `SidebarMenuItem`, `SidebarMenuButton`; the `ContextMenu` primitives; `Dialog`, `Input`, `Textarea`, `Label`, `Button`.
- Produces:
  - `SmartCollectionDialogRequest = { mode: "create"; query: string } | { mode: "rename" | "editQuery"; collection: SmartCollection }`;
  - `SmartCollectionDialog({ request, onClose })` and `SmartCollectionDeleteDialog({ collection, onClose })`;
  - `SidebarSmartCollectionsSection`, whose rows are `Link`s to `/` with `data-smart-collection-id`;
  - `SearchFilterChip`: "Smart collection: «name»", with "Save changes" and "Save as new" when edited; or "Search: «query»" with "Save as smart collection".

- [ ] **Step 1: Write the failing tests**

Create `test/smart-collections-ui.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, Fragment } from "react";
import { MemoryRouter } from "react-router-dom";
import { DashboardUiStateProvider } from "@/components/dashboard/layout/dashboard-ui-state";
import type { SmartCollection } from "@/lib/types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click, getBySelector, getByText, installAppModules, render, rightClick, setupDom, submitForm, teardownDom, typeInto, wait,
  type AppModules, type RenderResult,
} from "./helpers/dom-environment";
import { makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let view: RenderResult | null = null;
let BookmarksSidebar: typeof import("@/components/dashboard/sidebar").BookmarksSidebar;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let TabsDndProvider: typeof import("@/components/dashboard/tabs-dnd-provider").TabsDndProvider;
let SearchFilterChip: typeof import("@/components/dashboard/search/search-filter-chip").SearchFilterChip;
let smartStore: typeof import("@/store/smart-collections-store").useSmartCollectionsStore;

function smart(id: string, overrides: Partial<SmartCollection> = {}): SmartCollection {
  return { id, name: id, query: `#${id}`, position: 1, seq: 3, updatedAt: 1, ...overrides };
}

function AuthDialogProbe() {
  return null;
}

function page() {
  return createElement(MemoryRouter, null, createElement(DashboardUiStateProvider, null,
    createElement(TabsDndProvider, null,
      createElement(SidebarProvider, null, createElement(Fragment, null,
        createElement(BookmarksSidebar, { syncStatus: "idle", onForceSync: () => {} }),
        createElement("div", { "data-chip-host": "" }, createElement(SearchFilterChip)))))));
}

function rowIds(): string[] {
  return Array.from(document.querySelectorAll("[data-smart-collection-id]")).map((row) => row.getAttribute("data-smart-collection-id") ?? "");
}

function chip(): HTMLElement {
  return getBySelector("[data-chip-host]");
}

beforeAll(async () => {
  setupDom();
  Reflect.set(globalThis, "chrome", { commands: { getAll: async () => [] } });
  app = await installAppModules(replacer);
  await replacer.replace("@/lib/auth-storage-adapter", {
    authStorageAdapter: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  await installQuietTabsStore(replacer);
  await replacer.replace("@/components/auth/auth-dialog", { AuthDialog: AuthDialogProbe });
  ({ useSmartCollectionsStore: smartStore } = await import("@/store/smart-collections-store"));
  ({ TabsDndProvider } = await import("@/components/dashboard/tabs-dnd-provider"));
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ BookmarksSidebar } = await import("@/components/dashboard/sidebar"));
  ({ SearchFilterChip } = await import("@/components/dashboard/search/search-filter-chip"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  smartStore.getState().reset();
  app.useWorkspaceStore.setState({ activeWorkspaceId: "home", workspaces: [makeWorkspace("home")], collections: [], tags: [] });
  app.useBookmarksStore.setState({ selectedCollection: "all", selectedTags: [], filterType: "all", searchQuery: "" });
});

describe("the sidebar section", () => {
  test("lists smart collections newest first, without counts", async () => {
    smartStore.setState({ smartCollections: [smart("older", { position: 1 }), smart("newer", { position: 2 }), smart("gone", { position: 3, deletedAt: 5 })] });
    view = render(app, page());
    await wait(0);
    expect(rowIds()).toEqual(["newer", "older"]);
    expect(getBySelector('[data-smart-collection-id="newer"]').textContent).toBe("newer");
  });

  test("clicking one opens it, and the chip names it", async () => {
    smartStore.setState({ smartCollections: [smart("design", { name: "Design", query: "#design" })] });
    app.useBookmarksStore.setState({ selectedCollection: "reading", filterType: "favorites" });
    view = render(app, page());
    await wait(0);
    click(getBySelector('[data-smart-collection-id="design"]'));
    await wait(0);
    const state = app.useBookmarksStore.getState();
    expect([state.selectedCollection, state.filterType, state.searchQuery]).toEqual(["all", "all", "#design"]);
    expect(chip().textContent).toContain("smartCollections_chip[Design]");
    expect(getBySelector('[aria-label="smartCollections_chipRemove[Design]"]')).toBeDefined();
  });

  test("the right-click menu renames, edits the query, and deletes after confirming", async () => {
    smartStore.setState({ smartCollections: [smart("design", { name: "Design" })] });
    view = render(app, page());
    await wait(0);
    rightClick(getBySelector('[data-smart-collection-id="design"]'));
    click(getByText("smartCollections_rename"));
    await wait(0);
    const nameInput = getBySelector<HTMLInputElement>("#smart-collection-name");
    typeInto(nameInput, "UI design");
    await submitForm(getBySelector<HTMLFormElement>('[role="dialog"] form'));
    await wait(0);
    expect(smartStore.getState().smartCollections[0]?.name).toBe("UI design");

    rightClick(getBySelector('[data-smart-collection-id="design"]'));
    click(getByText("smartCollections_delete"));
    await wait(0);
    expect(document.body.textContent).toContain("smartCollections_deleteDesc");
    const confirm = Array.from(document.body.querySelectorAll('[role="dialog"] button')).find((button) => button.textContent === "smartCollections_delete");
    if (!confirm) {
      throw new Error("confirm button missing");
    }
    click(confirm);
    await wait(0);
    expect(rowIds()).toEqual([]);
  });

  test("the limit alert is announced", async () => {
    view = render(app, page());
    act(() => { smartStore.setState({ limitAlertVisible: true }); });
    expect(getBySelector('[role="status"]', getBySelector("[data-smart-collections-section]")).textContent).toContain("smartCollections_limitReached");
  });
});

describe("the chip", () => {
  test("a list filter offers Save as smart collection, with the name defaulting to the query", async () => {
    app.useBookmarksStore.setState({ searchQuery: "#dev is:fav" });
    view = render(app, page());
    await wait(0);
    expect(chip().textContent).toContain("searchFilter_chip[#dev is:fav]");
    click(getByText("smartCollections_saveAsSmart"));
    await wait(0);
    expect(getBySelector<HTMLInputElement>("#smart-collection-name").value).toBe("#dev is:fav");
    expect(getBySelector<HTMLTextAreaElement>("#smart-collection-query").value).toBe("#dev is:fav");
    await submitForm(getBySelector<HTMLFormElement>('[role="dialog"] form'));
    await wait(0);
    expect(smartStore.getState().smartCollections.map((row) => [row.name, row.query])).toEqual([["#dev is:fav", "#dev is:fav"]]);
  });

  test("editing an open smart collection's query offers Save changes and Save as new", async () => {
    smartStore.setState({ smartCollections: [smart("design", { name: "Design", query: "#design" })] });
    view = render(app, page());
    await wait(0);
    act(() => { smartStore.getState().open("design"); });
    act(() => { app.useBookmarksStore.getState().setSearchQuery("#design is:fav"); });
    expect(chip().textContent).toContain("smartCollections_chipEdited[Design]");
    expect(chip().textContent).toContain("smartCollections_saveAsNew");
    click(getByText("smartCollections_saveChanges"));
    await wait(0);
    expect(smartStore.getState().smartCollections[0]?.query).toBe("#design is:fav");
    expect(chip().textContent).toContain("smartCollections_chip[Design]");
  });

  test("removing the chip leaves the smart collection", async () => {
    smartStore.setState({ smartCollections: [smart("design", { name: "Design" })] });
    view = render(app, page());
    await wait(0);
    act(() => { smartStore.getState().open("design"); });
    click(getBySelector('[aria-label="smartCollections_chipRemove[Design]"]'));
    expect(smartStore.getState().openId).toBeNull();
    expect(app.useBookmarksStore.getState().searchQuery).toBe("");
  });
});
```

Create `test/smart-collections-i18n.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";

const KEYS = [
  "smartCollections_title", "smartCollections_add", "smartCollections_empty", "smartCollections_rename",
  "smartCollections_editQuery", "smartCollections_delete", "smartCollections_deleteTitle", "smartCollections_deleteDesc",
  "smartCollections_createTitle", "smartCollections_renameTitle", "smartCollections_editQueryTitle", "smartCollections_dialogDesc",
  "smartCollections_nameLabel", "smartCollections_queryLabel", "smartCollections_cancel", "smartCollections_save",
  "smartCollections_errorName", "smartCollections_errorQuery", "smartCollections_errorMissing", "smartCollections_limitReached",
  "smartCollections_chip", "smartCollections_chipEdited", "smartCollections_chipRemove", "smartCollections_saveChanges",
  "smartCollections_saveAsNew", "smartCollections_saveAsSmart",
];

describe("smart collection locale messages", () => {
  test("every string exists in English and Simplified Chinese", () => {
    const english: Record<string, { message: string } | undefined> = en;
    const chinese: Record<string, { message: string } | undefined> = zhCN;
    expect(KEYS.filter((key) => !english[key]?.message || !chinese[key]?.message)).toEqual([]);
  });

  test("the limit message is the spec's", () => {
    const english: Record<string, { message: string } | undefined> = en;
    expect(english.smartCollections_limitReached?.message).toBe("You can have up to 100 smart collections");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/smart-collections-ui.test.tsx test/smart-collections-i18n.test.ts`
Expected: FAIL. No sidebar rows have `data-smart-collection-id`, the chip has no smart collection text, and the locale tests list the missing keys.

- [ ] **Step 3: Write the dialogs**

Create `components/dashboard/sidebar/smart-collection-dialog.tsx`:

```tsx
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useTranslation } from "@/hooks/use-translation";
import type { SmartCollection } from "@/lib/types";
import { useSmartCollectionsStore, type SmartCollectionResult } from "@/store/smart-collections-store";

export type SmartCollectionDialogRequest =
  | { mode: "create"; query: string }
  | { mode: "rename" | "editQuery"; collection: SmartCollection };

type SmartCollectionError = Extract<SmartCollectionResult, { ok: false }>["error"];

const ERROR_KEYS: Record<SmartCollectionError, string> = {
  invalid_name: "smartCollections_errorName",
  invalid_query: "smartCollections_errorQuery",
  limit: "smartCollections_limitReached",
  missing: "smartCollections_errorMissing",
};

interface SmartCollectionDialogProps {
  request: SmartCollectionDialogRequest | null;
  onClose: () => void;
}

/** Creates a smart collection, or renames one or edits its query. The name defaults to the query. */
export function SmartCollectionDialog({ request, onClose }: SmartCollectionDialogProps) {
  const { t } = useTranslation();
  const create = useSmartCollectionsStore((s) => s.create);
  const update = useSmartCollectionsStore((s) => s.update);
  const [name, setName] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);
  const queryRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (!request) {
      return;
    }
    if (request.mode === "create") {
      setName(request.query);
      setQuery(request.query);
    } else {
      setName(request.collection.name);
      setQuery(request.collection.query);
    }
    setError(null);
  }, [request]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!request || saving) {
      return;
    }
    setSaving(true);
    const result = request.mode === "create"
      ? await create({ name, query })
      : await update(request.collection.id, { name, query });
    setSaving(false);
    if (!result.ok) {
      setError(t(ERROR_KEYS[result.error]));
      return;
    }
    onClose();
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      onClose();
    }
  };

  const handleOpenAutoFocus = (event: Event) => {
    event.preventDefault();
    (request?.mode === "editQuery" ? queryRef.current : nameRef.current)?.focus();
  };

  let title = t("smartCollections_createTitle");
  if (request?.mode === "rename") {
    title = t("smartCollections_renameTitle");
  } else if (request?.mode === "editQuery") {
    title = t("smartCollections_editQueryTitle");
  }

  return (
    <Dialog open={request !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" onOpenAutoFocus={handleOpenAutoFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("smartCollections_dialogDesc")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="smart-collection-name">{t("smartCollections_nameLabel")}</Label>
            <Input id="smart-collection-name" ref={nameRef} value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="smart-collection-query">{t("smartCollections_queryLabel")}</Label>
            <Textarea
              id="smart-collection-query"
              ref={queryRef}
              value={query}
              rows={3}
              onChange={(event) => setQuery(event.target.value)}
              className="font-mono text-xs"
            />
          </div>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("smartCollections_cancel")}</Button>
            <Button type="submit" disabled={saving}>{t("smartCollections_save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface SmartCollectionDeleteDialogProps {
  collection: SmartCollection | null;
  onClose: () => void;
}

/** Asks before deleting, and says that no bookmarks are affected. */
export function SmartCollectionDeleteDialog({ collection, onClose }: SmartCollectionDeleteDialogProps) {
  const { t } = useTranslation();
  const remove = useSmartCollectionsStore((s) => s.remove);

  const handleDelete = async () => {
    if (collection) {
      await remove(collection.id);
    }
    onClose();
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      onClose();
    }
  };

  return (
    <Dialog open={collection !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("smartCollections_deleteTitle", [collection?.name ?? ""])}</DialogTitle>
          <DialogDescription>{t("smartCollections_deleteDesc")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t("smartCollections_cancel")}</Button>
          <Button type="button" variant="destructive" onClick={handleDelete}>{t("smartCollections_delete")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 4: Write the section and add it to the sidebar**

Create `components/dashboard/sidebar/smart-collections-section.tsx`:

```tsx
import * as React from "react";
import { Link } from "react-router-dom";
import { ListFilter, Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useTranslation } from "@/hooks/use-translation";
import type { SmartCollection } from "@/lib/types";
import { useSmartCollectionsStore } from "@/store/smart-collections-store";
import { SectionHeader } from "./section-header";
import { SmartCollectionDeleteDialog, SmartCollectionDialog, type SmartCollectionDialogRequest } from "./smart-collection-dialog";

/** The sidebar's saved searches, newest first. No counts: evaluating every query on each change costs too much. */
export function SidebarSmartCollectionsSection() {
  const { t } = useTranslation();
  const rows = useSmartCollectionsStore((s) => s.smartCollections);
  const openId = useSmartCollectionsStore((s) => s.openId);
  const openSmartCollection = useSmartCollectionsStore((s) => s.open);
  const limitAlertVisible = useSmartCollectionsStore((s) => s.limitAlertVisible);
  const [expanded, setExpanded] = React.useState(true);
  const [dialog, setDialog] = React.useState<SmartCollectionDialogRequest | null>(null);
  const [deleting, setDeleting] = React.useState<SmartCollection | null>(null);

  const visible = React.useMemo(
    () => rows.filter((row) => row.deletedAt === undefined).sort((left, right) => right.position - left.position),
    [rows],
  );

  const handleToggle = React.useCallback(() => setExpanded((value) => !value), []);
  const handleAdd = () => setDialog({ mode: "create", query: "" });
  const handleCloseDialog = () => setDialog(null);
  const handleCloseDelete = () => setDeleting(null);

  return (
    <SidebarGroup className="p-0" data-smart-collections-section="">
      <SectionHeader
        label={t("smartCollections_title")}
        open={expanded}
        onToggle={handleToggle}
        actions={
          <button
            type="button"
            aria-label={t("smartCollections_add")}
            onClick={handleAdd}
            className="ml-auto text-muted-foreground transition-colors hover:text-foreground"
          >
            <Plus className="size-3.5" />
          </button>
        }
      />
      {expanded && (
        <SidebarGroupContent>
          <SidebarMenu className="mt-1">
            {visible.length === 0 && <p className="px-1 py-1 text-xs text-muted-foreground">{t("smartCollections_empty")}</p>}
            {visible.map((row) => (
              <ContextMenu key={row.id}>
                <ContextMenuTrigger asChild>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={openId === row.id} className="h-9">
                      <Link to="/" data-smart-collection-id={row.id} onClick={() => openSmartCollection(row.id)}>
                        <ListFilter aria-hidden="true" className="size-4" />
                        <span className="flex-1 truncate text-sm">{row.name}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onSelect={() => setDialog({ mode: "rename", collection: row })}>
                    {t("smartCollections_rename")}
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => setDialog({ mode: "editQuery", collection: row })}>
                    {t("smartCollections_editQuery")}
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => setDeleting(row)} className="text-destructive">
                    {t("smartCollections_delete")}
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      )}
      <div role="status" aria-live="polite">
        {limitAlertVisible && (
          <Alert className="mt-1 py-2">
            <AlertDescription className="text-xs">{t("smartCollections_limitReached")}</AlertDescription>
          </Alert>
        )}
      </div>
      <SmartCollectionDialog request={dialog} onClose={handleCloseDialog} />
      <SmartCollectionDeleteDialog collection={deleting} onClose={handleCloseDelete} />
    </SidebarGroup>
  );
}
```

In `components/dashboard/sidebar/index.tsx`, replace:

```tsx
import { SidebarTagsSection } from "./tags-section";
```

with:

```tsx
import { SidebarTagsSection } from "./tags-section";
import { SidebarSmartCollectionsSection } from "./smart-collections-section";
```

Also in `components/dashboard/sidebar/index.tsx`, replace:

```tsx
          {/* Tags */}
          <SidebarTagsSection />
```

with:

```tsx
          {/* Smart collections */}
          <SidebarSmartCollectionsSection />

          {/* Tags */}
          <SidebarTagsSection />
```

- [ ] **Step 5: Turn G-1's chip into the smart collection chip**

Replace the contents of `components/dashboard/search/search-filter-chip.tsx` with:

```tsx
import * as React from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SmartCollectionDialog, type SmartCollectionDialogRequest } from "@/components/dashboard/sidebar/smart-collection-dialog";
import { useTranslation } from "@/hooks/use-translation";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSmartCollectionsStore } from "@/store/smart-collections-store";

/**
 * The applied list filter as a removable chip: "Smart collection: «name»"
 * while one is open, or "Search: «query»" with "Save as smart collection".
 * Removing it clears the filter, which also leaves the smart collection.
 */
export function SearchFilterChip() {
  const { t } = useTranslation();
  const searchQuery = useBookmarksStore((s) => s.searchQuery);
  const setSearchQuery = useBookmarksStore((s) => s.setSearchQuery);
  const openId = useSmartCollectionsStore((s) => s.openId);
  const smartCollections = useSmartCollectionsStore((s) => s.smartCollections);
  const update = useSmartCollectionsStore((s) => s.update);
  const [dialog, setDialog] = React.useState<SmartCollectionDialogRequest | null>(null);
  const openCollection = React.useMemo(
    () => smartCollections.find((row) => row.id === openId && row.deletedAt === undefined),
    [smartCollections, openId],
  );

  if (!searchQuery) {
    return null;
  }

  const edited = openCollection !== undefined && openCollection.query !== searchQuery;

  const handleRemove = () => {
    setSearchQuery("");
  };

  const handleSaveChanges = () => {
    if (openCollection) {
      void update(openCollection.id, { query: searchQuery });
    }
  };

  const handleSaveAsNew = () => {
    setDialog({ mode: "create", query: searchQuery });
  };

  const handleCloseDialog = () => {
    setDialog(null);
  };

  let label = t("searchFilter_chip", [searchQuery]);
  let removeLabel = t("searchFilter_remove", [searchQuery]);
  if (openCollection) {
    label = t(edited ? "smartCollections_chipEdited" : "smartCollections_chip", [openCollection.name]);
    removeLabel = t("smartCollections_chipRemove", [openCollection.name]);
  }

  return (
    <>
      <span className="inline-flex max-w-xs items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
        <span className="truncate">{label}</span>
        <button
          type="button"
          aria-label={removeLabel}
          onClick={handleRemove}
          className="shrink-0 rounded-full p-0.5 hover:bg-primary/20"
        >
          <X className="size-3" />
        </button>
      </span>
      {openCollection && edited && (
        <>
          <Button type="button" variant="outline" size="xs" onClick={handleSaveChanges}>{t("smartCollections_saveChanges")}</Button>
          <Button type="button" variant="ghost" size="xs" onClick={handleSaveAsNew}>{t("smartCollections_saveAsNew")}</Button>
        </>
      )}
      {!openCollection && (
        <Button type="button" variant="ghost" size="xs" onClick={handleSaveAsNew}>{t("smartCollections_saveAsSmart")}</Button>
      )}
      <SmartCollectionDialog request={dialog} onClose={handleCloseDialog} />
    </>
  );
}
```

- [ ] **Step 6: Add the strings**

In `public/_locales/en/messages.json`, replace:

```json
  "searchHelp_examples": {
    "message": "Examples"
  }
}
```

with:

```json
  "searchHelp_examples": {
    "message": "Examples"
  },
  "smartCollections_title": {
    "message": "Smart collections"
  },
  "smartCollections_add": {
    "message": "New smart collection"
  },
  "smartCollections_empty": {
    "message": "Save a search to see it here."
  },
  "smartCollections_rename": {
    "message": "Rename…"
  },
  "smartCollections_editQuery": {
    "message": "Edit query…"
  },
  "smartCollections_delete": {
    "message": "Delete"
  },
  "smartCollections_deleteTitle": {
    "message": "Delete “$1”?",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "smartCollections_deleteDesc": {
    "message": "Only the saved search is deleted. No bookmarks are affected."
  },
  "smartCollections_createTitle": {
    "message": "Save as smart collection"
  },
  "smartCollections_renameTitle": {
    "message": "Rename smart collection"
  },
  "smartCollections_editQueryTitle": {
    "message": "Edit smart collection"
  },
  "smartCollections_dialogDesc": {
    "message": "A smart collection lists the active workspace's bookmarks that match its query."
  },
  "smartCollections_nameLabel": {
    "message": "Name"
  },
  "smartCollections_queryLabel": {
    "message": "Query"
  },
  "smartCollections_cancel": {
    "message": "Cancel"
  },
  "smartCollections_save": {
    "message": "Save"
  },
  "smartCollections_errorName": {
    "message": "Give it a name of up to 100 characters."
  },
  "smartCollections_errorQuery": {
    "message": "Enter a query of up to 1,000 characters."
  },
  "smartCollections_errorMissing": {
    "message": "This smart collection no longer exists."
  },
  "smartCollections_limitReached": {
    "message": "You can have up to 100 smart collections"
  },
  "smartCollections_chip": {
    "message": "Smart collection: $1",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "smartCollections_chipEdited": {
    "message": "Smart collection: $1 (edited)",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "smartCollections_chipRemove": {
    "message": "Close the smart collection “$1”",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "smartCollections_saveChanges": {
    "message": "Save changes"
  },
  "smartCollections_saveAsNew": {
    "message": "Save as new"
  },
  "smartCollections_saveAsSmart": {
    "message": "Save as smart collection"
  }
}
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "searchHelp_examples": {
    "message": "示例"
  }
}
```

with:

```json
  "searchHelp_examples": {
    "message": "示例"
  },
  "smartCollections_title": {
    "message": "智能收藏集"
  },
  "smartCollections_add": {
    "message": "新建智能收藏集"
  },
  "smartCollections_empty": {
    "message": "保存一个搜索，即可显示在这里。"
  },
  "smartCollections_rename": {
    "message": "重命名…"
  },
  "smartCollections_editQuery": {
    "message": "编辑查询…"
  },
  "smartCollections_delete": {
    "message": "删除"
  },
  "smartCollections_deleteTitle": {
    "message": "删除“$1”？",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "smartCollections_deleteDesc": {
    "message": "只删除保存的搜索，不影响任何书签。"
  },
  "smartCollections_createTitle": {
    "message": "保存为智能收藏集"
  },
  "smartCollections_renameTitle": {
    "message": "重命名智能收藏集"
  },
  "smartCollections_editQueryTitle": {
    "message": "编辑智能收藏集"
  },
  "smartCollections_dialogDesc": {
    "message": "智能收藏集列出当前工作区中与其查询匹配的书签。"
  },
  "smartCollections_nameLabel": {
    "message": "名称"
  },
  "smartCollections_queryLabel": {
    "message": "查询"
  },
  "smartCollections_cancel": {
    "message": "取消"
  },
  "smartCollections_save": {
    "message": "保存"
  },
  "smartCollections_errorName": {
    "message": "请填写不超过 100 个字符的名称。"
  },
  "smartCollections_errorQuery": {
    "message": "请填写不超过 1,000 个字符的查询。"
  },
  "smartCollections_errorMissing": {
    "message": "该智能收藏集已不存在。"
  },
  "smartCollections_limitReached": {
    "message": "最多可以有 100 个智能收藏集"
  },
  "smartCollections_chip": {
    "message": "智能收藏集：$1",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "smartCollections_chipEdited": {
    "message": "智能收藏集：$1（已修改）",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "smartCollections_chipRemove": {
    "message": "关闭智能收藏集“$1”",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "smartCollections_saveChanges": {
    "message": "保存修改"
  },
  "smartCollections_saveAsNew": {
    "message": "另存为新的"
  },
  "smartCollections_saveAsSmart": {
    "message": "保存为智能收藏集"
  }
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `bun test test/smart-collections-ui.test.tsx test/smart-collections-i18n.test.ts test/list-search.test.tsx test/dashboard-drop-surfaces.test.tsx test/sidebar-tags-section.test.tsx`
Expected: PASS: 7 tests in `smart-collections-ui` and 2 in `smart-collections-i18n`. The existing files are unchanged: G-1's chip tests find the same "Search" label and remove button.

- [ ] **Step 8: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add components/dashboard/sidebar/smart-collection-dialog.tsx components/dashboard/sidebar/smart-collections-section.tsx components/dashboard/sidebar/index.tsx components/dashboard/search/search-filter-chip.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/smart-collections-ui.test.tsx test/smart-collections-i18n.test.ts
git commit -m "feat(smart-collections): list, open, save, and edit smart collections

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/sidebar/smart-collection-dialog.tsx components/dashboard/sidebar/smart-collections-section.tsx components/dashboard/sidebar/index.tsx components/dashboard/search/search-filter-chip.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/smart-collections-ui.test.tsx test/smart-collections-i18n.test.ts
```

---

### Task 6: The Firefox note, documentation, and full verification

**Files:**
- Modify: `lib/browser/data-collection-permissions.ts` (comment only), `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:**
- Consumes: everything above.
- Produces: the documented store, sync channel, and Firefox category; a green full run; a manual check list.

- [ ] **Step 1: Name smart collection queries in the Firefox comment**

In `lib/browser/data-collection-permissions.ts`, replace:

```ts
 * (websiteContent), and server-side bookmark search queries (searchTerms).
 */
```

with:

```ts
 * (websiteContent), and server-side bookmark search queries and smart
 * collection queries (searchTerms).
 */
```

- [ ] **Step 2: Update `CLAUDE.md`**

In `CLAUDE.md`, replace:

```markdown
大部分数据已迁移到 **IndexedDB**（`tabslate-db` v3）
```

with:

```markdown
大部分数据已迁移到 **IndexedDB**（`tabslate-db` v4）
```

Also in `CLAUDE.md`, replace:

```markdown
#### IndexedDB — `tabslate-db` v3（`lib/idb.ts`）
```

with:

```markdown
#### IndexedDB — `tabslate-db` v4（`lib/idb.ts`）
```

Also in `CLAUDE.md`, replace:

```markdown
供 workspace aggregate 发现（`lib/workspace-aggregate.ts`）按工作区批量定位 saved group。
```

with:

```markdown
供 workspace aggregate 发现（`lib/workspace-aggregate.ts`）按工作区批量定位 saved group。

v4 迁移（`oldVersion < 4`）：新增 `smart-collections` store（keyPath `id`），见注意事项「智能收藏集」。
```

Also in `CLAUDE.md`, replace:

```markdown
| `kv` | `key` | — | 键值对：
```

with:

```markdown
| `smart-collections` | `id` | — | 智能收藏集（保存的搜索，全局，不属于工作区）；`seq = 0` 表示有未推送的修改，`serverCopy` 只保存在本机 |
| `kv` | `key` | — | 键值对：
```

Also in `CLAUDE.md`, replace:

```markdown
书签标题、描述、备注与封面地址都属于 `websiteContent`）
```

with:

```markdown
书签标题、描述、备注与封面地址都属于 `websiteContent`，智能收藏集的查询属于 `searchTerms`）
```

Also in `CLAUDE.md`, replace:

```markdown
- **详细架构**：见 [ARCHITECTURE.md](ARCHITECTURE.md)。
```

with:

```markdown
- **智能收藏集**（`store/smart-collections-store.ts`、`lib/smart-collections.ts`、`components/dashboard/sidebar/smart-collections-section.tsx`）：保存的搜索语法查询，像标签一样全局，结果总来自当前工作区的活跃书签。
    - **数据**：存于 IndexedDB `smart-collections`；名称去首尾空格后 1–100 个字符，查询非空且最多 1,000 个字符（按码点计，与服务端的 rune 一致）；每用户最多 100 个未删除的，创建第 101 个时在侧栏分区显示「最多可以有 100 个智能收藏集」。
    - **同步**：经 `/sync/push` 的 `smart_collections` 实体与 pull 同步，但**不走 SyncQueue**：store 在每次 pull 的 sweep 与每次修改后 1 秒，用 `api.syncPushSmartCollections` 推送 `seq === 0` 的行，并自行确认。只有最近一次 pull 的 `capabilities.smart_collections === true` 且会话已验证时才推送，旧服务端不会导致反复重推；guest 创建的会在登录后推送。被拒绝（`invalid_field`/`quota_exceeded`/`invalid_state`）的行恢复为本机保存的 `serverCopy`，服务端从未有过的行则删除；`stale` 留待下次推送。pull 在 `orchestrateWorkspacePull` 的 `mergeSmartCollections` 步骤中合并（书签之后、写 `localSeq` 之前）：服务端行覆盖已同步的本地行，有未推送修改的本地行保留，只更新 `serverCopy`；服务端墓碑删除已同步的行。本机不保留墓碑：服务端从未有过的行删除时直接移除，已同步的行先成为墓碑，确认后移除。logout 随 `clearDB()` 清除，`StoreGate` 重置。
    - **打开**：侧栏分区（标签组与标签之间）按 `position` 由新到旧列出，不显示计数。点击切换到「全部书签」，清除所选收藏集、标签与类型筛选，并把查询设为列表筛选 `searchQuery`；筛选栏 chip 显示「智能收藏集：«name»」。更改工作区、收藏集、标签或类型筛选，清空搜索或移除 chip，都会离开（store 订阅书签与工作区 store）。列表筛选与其查询不同时，chip 提供「保存修改」「另存为新的」；未打开时，列表筛选旁提供「保存为智能收藏集」（名称默认取查询）。右键菜单：重命名…、编辑查询…、删除（确认时说明不影响书签）。
- **详细架构**：见 [ARCHITECTURE.md](ARCHITECTURE.md)。
```

If Task 3 used version 5 (after C2-4), write v5 and `oldVersion < 5` in the first three replacements.

- [ ] **Step 3: Update `ARCHITECTURE.md`**

In `ARCHITECTURE.md`, replace:

```markdown
│   ├── settings-store.ts   # 书签视图偏好（viewMode/sortBy）：本机 kv["bookmark-view-prefs"] + 经 /preferences 跨设备同步
```

with:

```markdown
│   ├── settings-store.ts   # 书签视图偏好（viewMode/sortBy）：本机 kv["bookmark-view-prefs"] + 经 /preferences 跨设备同步
│   ├── smart-collections-store.ts # 智能收藏集：IDB smart-collections、自行推送（api.syncPushSmartCollections）与确认、pull 合并、打开/离开
```

Also in `ARCHITECTURE.md`, replace:

```markdown
│   ├── reveal-bookmark.ts  # revealBookmark(id)：切换到书签所在工作区/集合、清空筛选并高亮
```

with:

```markdown
│   ├── reveal-bookmark.ts  # revealBookmark(id)：切换到书签所在工作区/集合、清空筛选并高亮
│   ├── smart-collections.ts # 智能收藏集：限制与校验、wire 转换、pull 合并与推送结果规则（纯函数）
```

Also in `ARCHITECTURE.md`, replace:

```markdown
│       │   ├── tags-section.tsx      # 标签分区：计数、搜索、右键菜单（重命名/改色/删除）
```

with:

```markdown
│       │   ├── tags-section.tsx      # 标签分区：计数、搜索、右键菜单（重命名/改色/删除）
│       │   ├── smart-collections-section.tsx # 智能收藏集分区：由新到旧、右键菜单（重命名/编辑查询/删除）、数量上限提示
│       │   ├── smart-collection-dialog.tsx   # 新建/重命名/编辑查询对话框与删除确认
```

- [ ] **Step 4: Run the full checks**

Run each command and read its whole output:

```bash
bun test
bun run compile
bun run build
bun run build:firefox
```

Expected: every test passes; there are no type errors; both builds succeed. The extension tasks add 34 tests in 5 new files.

- [ ] **Step 5: Commit**

```bash
git add lib/browser/data-collection-permissions.ts CLAUDE.md ARCHITECTURE.md
git commit -m "docs(smart-collections): document the store, the sync channel, and the Firefox category

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/browser/data-collection-permissions.ts CLAUDE.md ARCHITECTURE.md
```

- [ ] **Step 6: Report to the user, with the manual checks**

Report the commits in both repositories and the test counts. Ask the user to run these checks with a local server built from TabSlate-server's `feat/smart-collections` and `.output/chrome-mv3`:

1. **As a guest.** Apply a filter such as `#dev is:fav` from the search box, then choose "Save as smart collection".
   - The section lists the new smart collection.
   - Opening it switches to All bookmarks with the chip.
2. **Signing in.** Sign in, and check that the smart collection reaches the server: it appears on a second device or profile.
3. **Editing.** Change the filter while it is open, and use "Save changes" and "Save as new". Rename it and delete it from the right-click menu, and check that both devices follow.
4. **Leaving.** Change the workspace, a tag, the type filter, or the collection, and check that each one leaves the smart collection.
5. **Old servers.** Point the extension at a server without this branch. Smart collections stay on the device, and no pushes repeat in the network panel.
6. **The limit.** Create 100 smart collections, using a seeding script against the local server if needed, and check the message for the 101st.
