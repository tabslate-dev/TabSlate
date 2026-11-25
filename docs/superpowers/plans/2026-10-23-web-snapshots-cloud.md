# Web Snapshots on TabSlate Cloud Implementation Plan (Sub-project C2-3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run web snapshots on TabSlate Cloud. The plan adds:
- a Hatchet implementation of TabSlate-server's snapshot job queue;
- the optional Flexprice feature that sets each plan's snapshot storage;
- Cloud's `cmd/fetcher` and its image;
- the wiring in Cloud's `cmd/server`.

**Architecture:**
- **Queue.** `internal/hatchetqueue` implements C2-2's `jobqueue.Queue` and `jobqueue.Worker` with one Hatchet task, `tabslate-snapshot`:
  - each user has at most 2 running jobs, and waiting jobs are taken round-robin across users;
  - a status-based idempotency key, `job.Key()`, drops a job that is already queued or running;
  - a failed job is retried 3 times.
- **Server.** When snapshot storage is configured, `cmd/server` passes the queue to `app.New` through `app.WithSnapshotQueue`. It also limits each user to 1,000 capture attempts per day unless configured otherwise.
- **Worker.** `cmd/fetcher` runs the open-source worker (`app.RunFetcher`) with jobs from Hatchet. Its image is the Dockerfile's new `fetcher` stage.
- **Billing.** `internal/flexprice` reads the optional `feat-max-snapshot-storage-mb` feature into `billing.Limits.MaxSnapshotStorageMB`. Plans without it have no snapshots.

**Tech Stack:** Go 1.26 (raised from 1.25 for the Hatchet SDK), the Hatchet Go SDK (`github.com/hatchet-dev/hatchet/sdks/go`, v0.110.8), Gin, Docker, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-10-21-web-snapshots-design.md` (in the TabSlate repository).

This plan covers the Cloud parts of the spec:
- section 1: Cloud's implementation of the queue interface;
- section 3: Hatchet's 2-job limit per user, the queue's retries, and Cloud's 1,000 attempts per day;
- section 4: the Cloud quota (the optional Flexprice feature);
- section 8: Cloud's deployment;
- the TabSlate-cloud files in Components and Files, and the Cloud item in Testing.

It is plan 3 of 5 for C2:
1. C2-1 capture core.
2. C2-2 server snapshot service.
3. C2-3 Cloud (this plan).
4. C2-4 extension.
5. C2-5 browser capture.

## Global Constraints

- **Repositories and branches.**
  - All changes are in `/Users/lieutenant/Documents/github/TabSlate-Cloud`, on a new branch `feat/web-snapshots` that Task 1 creates from `main`.
  - Cloud compiles against the sibling checkout `../TabSlate-server` through the `replace` directive in `go.mod`. That checkout must be on `feat/web-snapshots` with C2-1 and C2-2 complete. Do not change it.
  - Other sessions may use these checkouts. Before Task 1, check both as Prerequisites shows. If a check fails, stop and ask the user.
  - Do not push, open pull requests, or use git worktrees.
- **Commits.**
  - Stage files by path, then commit only those paths: `git add <paths>` followed by `git commit -m "…" -- <paths>`.
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Secrets.**
  - Both checkouts contain a `.env` file with real secrets. Never print, copy, or stage them, and never use `git add -A` or `git add .`.
  - Docker builds use the clean copy that Task 4 assembles, never the parent directory of the checkouts.
- **Go version.**
  - Run every Go command with `GOTOOLCHAIN=local`.
  - Task 2 raises `go.mod`'s `go` line to `go 1.26.7`, the version the Hatchet SDK requires. Nothing else may change it.
  - `go.mod` gets no `toolchain` line. If one appears, remove it with `GOTOOLCHAIN=local go mod edit -toolchain=none`.
- **Dependencies.**
  - Add exactly one module: `github.com/hatchet-dev/hatchet v0.110.8`.
  - `go mod tidy` also records:
    - TabSlate-server's new dependencies from C2-1 and C2-2;
    - Hatchet's dependencies;
    - newer versions of modules that the server shares with Hatchet, such as `github.com/jackc/pgx/v5` and `golang.org/x/*`.
  - Add no other direct dependencies.
- **Hatchet in tests.**
  - The tests build a Hatchet client from environment variables and need no Hatchet engine.
  - Run them in a shell without `HATCHET_CLIENT_*` variables: `env | grep -c '^HATCHET_CLIENT_'` must print `0`. Otherwise unset those variables for the session, without printing their values.
- **Conventions.**
  - Use the standard `testing` package.
  - CI runs `go build ./...`, `go vet ./...`, and `go test ./...` without any services; all must pass.
  - Run `gofmt -l` on the Go files you change. `cmd/server/main.go` (import order) and `internal/flexprice/webhook.go` were not gofmt-clean before this plan; leave them as they are.
  - Go comments are in English. `CLAUDE.md` is in Chinese.
- **Spec values, copied exactly:**
  - "Cloud: an optional Flexprice feature, `feat-max-snapshot-storage-mb`. A plan without it counts as `0`, so the server can be deployed before the plans are configured, and `parseEntitlements` keeps accepting existing plans."
  - "`billing.Limits` gains `MaxSnapshotStorageMB`: `-1` is unlimited, `0` means the plan has no snapshots."
  - "Each user runs at most 2 jobs at a time. Hatchet enforces this"
  - "Timeouts, 5xx and 429 responses, and a busy browser are retried by the queue, at most 3 times."
  - "at most `SNAPSHOT_MAX_ATTEMPTS_PER_DAY` attempts per user per day (unlimited by default; Cloud sets 1,000)."
  - "A `queued` snapshot without a result after 15 minutes is enqueued again; after 24 hours it fails and uses no space."
  - "Cloud's `cmd/server` and new `cmd/fetcher` inject the Hatchet queue. Plans get `feat-max-snapshot-storage-mb`; plans without it have no snapshots. `fetcher` and `obscura` scale independently, and Hatchet provides per-user fair scheduling and the 2-job limit per user."
  - "The worker contains no billing logic, so Cloud runs the open-source worker unchanged except for the injected queue."
  - "TabSlate-server, then TabSlate-cloud, then the extension." (deployment order)
- **C2-2 interfaces used** (public packages of TabSlate-server):
  - `jobqueue.Job{Kind, UserID, BookmarkID, Generation, StorageLimit}`, with the JSON names `kind`, `user_id`, `bookmark_id`, `generation`, and `storage_limit`.
  - `Job.Key()`, which returns `"<kind>:<bookmarkID>:<generation>"`.
  - `jobqueue.KindCapture`, `jobqueue.KindArchive`, and `jobqueue.MaxRetries` (3).
  - `jobqueue.Queue` (`Enqueue(ctx, Job) error`), `jobqueue.Handler` (`func(ctx, Job, lastAttempt bool) error`), and `jobqueue.Worker` (`Run(ctx, Handler) error`).
  - `app.Config.Snapshots`, an `app.SnapshotConfig`:
    - `Storage.Kind` is empty when `SNAPSHOT_STORAGE` is unset;
    - it also has `MaxAttemptsPerDay` and `WorkerConcurrency`.
  - `app.Option`, `app.WithSnapshotQueue(jobqueue.Queue) Option`, and `app.New(cfg, database, bp, ctx, opts ...Option)`.
  - `app.LoadFetcherConfig() *FetcherConfig` (with `RedisURL` and `Snapshots`) and `app.RunFetcher(ctx, cfg, database, worker jobqueue.Worker) error`.
  - `billing.Limits.MaxSnapshotStorageMB int`.

## Notes on the Spec

1. **Go 1.26 for Cloud.**
   - Every Hatchet Go SDK release since June 2026 requires Go 1.26. Idempotency keys (Note 3) arrived in v0.98.9.
   - This plan pins v0.110.8, the newest Hatchet release published on GitHub (October 13, 2026). It requires `go 1.26.7`:
     - Cloud's `go.mod` moves to `go 1.26.7`;
     - the Dockerfile builds with `golang:1.26-alpine`;
     - CI reads the version from `go.mod`.
   - TabSlate-server stays on Go 1.25, and Cloud builds it with Go 1.26.
2. **Shared dependencies move up.**
   - Hatchet raises modules that the server also uses: for example, pgx goes from v5.9.2 to v5.11.0, and the `golang.org/x` modules move up too. Cloud therefore runs the server's code with newer versions than the server's own build.
   - While this plan was written, the server's full test suite passed with Cloud's versions, including the database tests.
3. **No duplicate jobs.**
   - C2-2's `jobqueue.Job.Key` says that a queue should not add a second copy of a job while one with the same key is still waiting. The Redis queue uses the key as Asynq's task ID.
   - The Hatchet task uses a status-based idempotency key, `input.key`. The key stays claimed until the run reaches a terminal status, for 24 hours at most. `Enqueue` treats a collision as success.
   - Hatchet marks idempotency keys as beta. If they misbehave, a duplicate costs one extra run, which the worker discards because the job's generation is no longer pending.
4. **Fair scheduling.**
   - The task's concurrency key is `input.job.user_id`, with at most 2 runs and the `GROUP_ROUND_ROBIN` strategy.
   - A user's third job waits, and waiting jobs are taken round-robin across users.
5. **Timeouts and retries.**
   - A failed job is retried 3 times (`jobqueue.MaxRetries`), after 5 s, 25 s, and 2 minutes.
   - Each attempt may run for 3 minutes, like the Redis queue's task timeout. Hatchet's default of 60 s is shorter than a full-page archive can take.
   - A job may wait 24 hours for a worker. Hatchet's default of 5 minutes would cancel a user's backlog behind the 2-job limit, and the API already fails jobs after 24 hours.
   - The handler learns that no retry follows when `ctx.RetryCount() >= jobqueue.MaxRetries`.
6. **The API declares the task too.**
   - Only a declared task's `RunNoWait` reports a duplicate as `hatchet.IdempotencyCollisionError`. `Client.RunNoWait`, which triggers a task by name, returns the SDK's internal error type instead.
   - The API's declaration has a handler that returns an error. Only `cmd/fetcher` registers a worker, so that handler never runs.
7. **Hatchet is required when snapshots are on.**
   - Without `SNAPSHOT_STORAGE`, snapshots stay off and the server needs no Hatchet, so the server can be deployed before Hatchet is set up.
   - With it, the server needs `HATCHET_CLIENT_TOKEN` and stops at startup without it. It does not fall back to C2-2's Redis queue, which Cloud's fetcher does not read.
   - `hatchet.NewClient` panics on a missing or malformed token. `hatchetqueue.NewClient` returns an error instead, and the SDK's messages do not contain the token.
8. **1,000 attempts per day.** `cmd/server` sets `MaxAttemptsPerDay` to 1,000 when `SNAPSHOT_MAX_ATTEMPTS_PER_DAY` is unset or empty. An explicit value wins, and `0` stays unlimited.
9. **The fetcher needs Redis.** Snapshot results reach the API's SSE clients through Redis pub/sub. Without Redis, clients would see results only at their next pull, so `cmd/fetcher` stops at startup without `REDIS_URL`.
10. **The optional feature.**
    - `feat-max-snapshot-storage-mb` missing or disabled: `0`, which means no snapshots.
    - `-1`: unlimited. Any other value: the limit in MB.
    - Duplicated, or below `-1`: an error, as for the required features.
    - `CLAUDE.md`'s table of lookup keys still lists the keys from before the `feat-` prefix. Task 5 replaces them with the keys the code reads.
11. **Deployment.**
    - The Cloud repository has no Compose or Kubernetes files, so `CLAUDE.md` documents what a deployment needs:
      - S3 storage shared by the API and the fetchers;
      - the obscura settings from TabSlate-server's `docker-compose.yml`;
      - a network that lets obscura reach the internet but not the API, Redis, or the database.
    - CI publishes the fetcher as `tabslate-cloud-fetcher`, next to `tabslate-cloud`.
12. **CI's server pin.**
    - Both workflows check out TabSlate-server at a pinned commit. Task 4 sets it to the commit with C2-2 (`git -C ../TabSlate-server rev-parse HEAD`).
    - Cloud's CI can check that commit out only after it is pushed. When the server branch is merged, update the pin to the merged commit.
13. **Outside this plan.**
    - Adding `feat-max-snapshot-storage-mb` to the plans in Flexprice.
    - Creating the Hatchet tenant and its API token.
    - The privacy policy update from spec section 9, which lives outside these repositories.

## File Structure

`internal/hatchetqueue/` (new)
- `hatchetqueue.go`: `NewClient`, the task declaration, `Queue` (the API side), and `Worker` (the fetcher side).
- `hatchetqueue_test.go`: the declaration, enqueueing with a fake trigger, and the task function with a fake context.

`cmd/`
- `server/snapshots.go` (new): `snapshotOptions`, which builds the Hatchet queue when snapshot storage is configured. Its test is `server/snapshots_test.go`.
- `server/main.go`: calls `snapshotOptions` and passes the options to `tabapp.New`.
- `fetcher/main.go` (new): Cloud's snapshot worker.

Other changes:
- `internal/flexprice/provider.go` and `provider_test.go`: the optional storage feature.
- `go.mod` and `go.sum`: the Hatchet SDK, Go 1.26.7, and the server's new dependencies.
- `Dockerfile`: Go 1.26 and the `fetcher` stage.
- `.github/workflows/ci.yml` and `docker-publish.yml`: the server pin and the fetcher image.
- `.env.example` and `CLAUDE.md`.

## Prerequisites

- C2-1 and C2-2 are complete in TabSlate-server, and `/Users/lieutenant/Documents/github/TabSlate-server` has `feat/web-snapshots` checked out.
- Network access for `go get` and for Docker images.
- Docker for Task 4's image builds (OrbStack on this machine). If `docker info` fails, ask the user to start it.

Check both checkouts before Task 1:

```bash
cd /Users/lieutenant/Documents/github/TabSlate-Cloud
git branch --show-current
git status --short
git -C ../TabSlate-server branch --show-current
git -C ../TabSlate-server status --short
ls ../TabSlate-server/jobqueue/jobqueue.go ../TabSlate-server/app/snapshots.go ../TabSlate-server/cmd/fetcher/main.go
env | grep -c '^HATCHET_CLIENT_'
```

Expected:
- Cloud is on `main` with no changes. Its `.env` is ignored, so it does not show.
- The server is on `feat/web-snapshots` with no changes, and the three server files exist.
- The last command prints `0`.

---

### Task 1: Snapshot storage in Flexprice plans

**Files:**
- Modify: `go.mod` and `go.sum` (TabSlate-server's new dependencies), `internal/flexprice/provider.go`
- Test: `internal/flexprice/provider_test.go`

**Interfaces:**
- Consumes: `billing.Limits.MaxSnapshotStorageMB` (C2-2).
- Produces: `parseEntitlements`, and with it `GetLimits`, reads the optional feature `feat-max-snapshot-storage-mb` (the constant `snapshotStorageFeature`) into `MaxSnapshotStorageMB`:
  - missing or disabled: `0`;
  - `-1`: unlimited;
  - a duplicate or a value below `-1`: an error.

- [ ] **Step 1: Create the branch and record the server's new dependencies**

TabSlate-server's C2-1 and C2-2 added modules that Cloud's `go.sum` does not list yet. Until `go mod tidy` adds them, `go build ./...` fails with "missing go.sum entry" errors.

```bash
cd /Users/lieutenant/Documents/github/TabSlate-Cloud
git switch -c feat/web-snapshots
GOTOOLCHAIN=local go mod tidy
GOTOOLCHAIN=local go build ./...
head -3 go.mod
```

Expected:
- The build passes.
- `go.mod` gains indirect requirements from C2-1 and C2-2, such as `github.com/hibiken/asynq`, `github.com/coder/websocket`, `code.dny.dev/ssrf`, `github.com/elazarl/goproxy`, `codeberg.org/readeck/go-readability/v2`, and `github.com/microcosm-cc/bluemonday`.
- The `go` line is still `go 1.25.0`.

- [ ] **Step 2: Write the failing tests**

The tests cover:
- the feature read through `GetLimits` from a fake Flexprice response;
- a missing, disabled, sized, and unlimited feature;
- a duplicated feature and a limit below `-1`.

In `internal/flexprice/provider_test.go`:

Replace:

```go
	}
	if limits.MaxBookmarks != 5000 {
		t.Errorf("MaxBookmarks = %d, want 5000", limits.MaxBookmarks)
	}
}
```

with:

```go
	}
	if limits.MaxBookmarks != 5000 {
		t.Errorf("MaxBookmarks = %d, want 5000", limits.MaxBookmarks)
	}
}

func TestGetLimits_ReadsSnapshotStorage(t *testing.T) {
	p, srv := newTestProvider(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/subscriptions/search":
			fmt.Fprint(w, subsResp(subJSON("sub-4", proPlanID, false, time.Time{})))
		case "/subscriptions/sub-4/entitlements":
			features := append(allEntFeatures(100), entFeature("feat-max-snapshot-storage-mb", 5120, true))
			fmt.Fprint(w, entResp(features...))
		default:
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
	}))
	defer srv.Close()

	limits, err := p.GetLimits(context.Background(), "u6")
	if err != nil {
		t.Fatalf("GetLimits: %v", err)
	}
	if limits.MaxSnapshotStorageMB != 5120 {
		t.Errorf("MaxSnapshotStorageMB = %d, want 5120", limits.MaxSnapshotStorageMB)
	}
}
```

Replace:

```go
	}
}

func allEntitlementItems(limit int64) []entitlementItem {
	return []entitlementItem{
		{FeatureLookupKey: "feat-max-bookmarks", UsageLimit: limit, IsEnabled: true},
```

with:

```go
	}
}

func TestParseEntitlements_SnapshotStorage(t *testing.T) {
	cases := []struct {
		name  string
		extra []entitlementItem
		want  int
	}{
		{"missing feature means no snapshots", nil, 0},
		{"disabled feature means no snapshots", []entitlementItem{snapshotStorageItem(2048, false)}, 0},
		{"limit in MB", []entitlementItem{snapshotStorageItem(2048, true)}, 2048},
		{"-1 means unlimited", []entitlementItem{snapshotStorageItem(-1, true)}, -1},
	}
	for _, tc := range cases {
		l, err := parseEntitlements(append(allEntitlementItems(100), tc.extra...))
		if err != nil {
			t.Fatalf("%s: parseEntitlements: %v", tc.name, err)
		}
		if l.MaxSnapshotStorageMB != tc.want {
			t.Errorf("%s: MaxSnapshotStorageMB = %d, want %d", tc.name, l.MaxSnapshotStorageMB, tc.want)
		}
	}
}

func TestParseEntitlements_InvalidSnapshotStorageErrors(t *testing.T) {
	cases := map[string][]entitlementItem{
		"duplicated":    {snapshotStorageItem(1024, true), snapshotStorageItem(2048, true)},
		"invalid limit": {snapshotStorageItem(-2, true)},
	}
	for name, extra := range cases {
		if _, err := parseEntitlements(append(allEntitlementItems(100), extra...)); err == nil {
			t.Errorf("%s: parseEntitlements: expected an error", name)
		}
	}
}

func snapshotStorageItem(limit int64, enabled bool) entitlementItem {
	return entitlementItem{FeatureLookupKey: "feat-max-snapshot-storage-mb", UsageLimit: limit, IsEnabled: enabled}
}

func allEntitlementItems(limit int64) []entitlementItem {
	return []entitlementItem{
		{FeatureLookupKey: "feat-max-bookmarks", UsageLimit: limit, IsEnabled: true},
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
GOTOOLCHAIN=local go test -count=1 ./internal/flexprice/
```

Expected: FAIL.
- `TestGetLimits_ReadsSnapshotStorage` reports `MaxSnapshotStorageMB = 0, want 5120`.
- `TestParseEntitlements_SnapshotStorage` fails its "limit in MB" and "-1 means unlimited" cases.
- `TestParseEntitlements_InvalidSnapshotStorageErrors` reports that both cases expected an error.

- [ ] **Step 4: Read the feature**

In `internal/flexprice/provider.go`:

Replace:

```go
	return limits, nil
}

// parseEntitlements maps Flexprice feature lookup_keys to billing.Limits fields.
// Every supported resource feature must be configured exactly once. A present
// enabled -1 is an explicit unlimited setting; omitted values are errors.
func parseEntitlements(items []entitlementItem) (*billing.Limits, error) {
	l := &billing.Limits{}
	seen := map[string]bool{}
```

with:

```go
	return limits, nil
}

// snapshotStorageFeature caps a plan's web snapshot storage in MB. Unlike the
// resource features it is optional: a plan without it, or with it disabled,
// has no snapshots, so the server can be deployed before plans configure it.
const snapshotStorageFeature = "feat-max-snapshot-storage-mb"

// parseEntitlements maps Flexprice feature lookup_keys to billing.Limits fields.
// Every supported resource feature must be configured exactly once. A present
// enabled -1 is an explicit unlimited setting; omitted values are errors.
// The optional snapshot storage feature may appear at most once.
func parseEntitlements(items []entitlementItem) (*billing.Limits, error) {
	l := &billing.Limits{}
	seen := map[string]bool{}
```

Replace:

```go
	for _, item := range items {
		switch item.FeatureLookupKey {
		case "feat-max-bookmarks", "feat-max-collections", "feat-max-tags", "feat-max-workspaces", "feat-max-saved-groups", "feat-trash-grace-days":
		default:
			continue
		}
```

with:

```go
	for _, item := range items {
		switch item.FeatureLookupKey {
		case "feat-max-bookmarks", "feat-max-collections", "feat-max-tags", "feat-max-workspaces", "feat-max-saved-groups", "feat-trash-grace-days":
		case snapshotStorageFeature:
			if seen[item.FeatureLookupKey] {
				return nil, fmt.Errorf("flexprice parse entitlements: feature %q is duplicated", item.FeatureLookupKey)
			}
			if item.UsageLimit < -1 {
				return nil, fmt.Errorf("flexprice parse entitlements: feature %q has invalid limit %d", item.FeatureLookupKey, item.UsageLimit)
			}
			seen[item.FeatureLookupKey] = true
			if item.IsEnabled {
				l.MaxSnapshotStorageMB = int(item.UsageLimit) // -1 unlimited, 0 no snapshots
			}
			continue
		default:
			continue
		}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
GOTOOLCHAIN=local go test -count=1 ./internal/flexprice/ && GOTOOLCHAIN=local go vet ./...
gofmt -l internal/flexprice/provider.go internal/flexprice/provider_test.go
```

Expected: PASS, and `gofmt` prints nothing.

- [ ] **Step 6: Commit**

```bash
git add go.mod go.sum internal/flexprice/provider.go internal/flexprice/provider_test.go
git commit -m "feat(flexprice): read the optional snapshot storage feature

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- go.mod go.sum \
  internal/flexprice/provider.go internal/flexprice/provider_test.go
```

---

### Task 2: The Hatchet queue

**Files:**
- Create: `internal/hatchetqueue/hatchetqueue.go`
- Modify: `go.mod`, `go.sum`
- Test: `internal/hatchetqueue/hatchetqueue_test.go`

**Interfaces:**
- Consumes: `jobqueue.Job`, `Job.Key()`, `jobqueue.Queue`, `jobqueue.Worker`, `jobqueue.Handler`, and `jobqueue.MaxRetries` (C2-2).
- Produces:
  - `hatchetqueue.NewClient() (*hatchet.Client, error)`. It reads the `HATCHET_CLIENT_*` variables and returns an error when `HATCHET_CLIENT_TOKEN` is unset or malformed.
  - `hatchetqueue.NewQueue(client *hatchet.Client) *Queue`, a `jobqueue.Queue`.
  - `hatchetqueue.NewWorker(client *hatchet.Client, slots int) *Worker`, a `jobqueue.Worker`. `Run` blocks until its context is cancelled.
  - The Hatchet task `tabslate-snapshot`, whose input is `{"job": <jobqueue.Job>, "key": "<job.Key()>"}`, and the worker name `tabslate-fetcher`.

How the package works:
- `declare` builds the task:
  - concurrency per `input.job.user_id`: 2 runs, `GROUP_ROUND_ROBIN`;
  - a status-based idempotency key, `input.key`, held for 24 hours at most;
  - 3 retries, after 5 s, 25 s, and 2 minutes;
  - 3 minutes per attempt, and up to 24 hours of waiting for a worker.
- `run` turns a `jobqueue.Handler` into a Hatchet task function and passes `lastAttempt = RetryCount() >= MaxRetries`.
- `Queue.Enqueue` calls the declared task's `RunNoWait` through the small `trigger` interface, which the tests fake. A collision means the job is already queued or running, so `Enqueue` returns nil.
- The tests use an unsigned token for an address nothing listens on, because creating a client and declaring a task need no engine.

- [ ] **Step 1: Add the Hatchet SDK**

```bash
GOTOOLCHAIN=local go get github.com/hatchet-dev/hatchet/sdks/go@v0.110.8
head -3 go.mod
grep -c '^toolchain' go.mod
```

Expected:
- `go get` prints `go: upgraded go 1.25.0 => 1.26.7` and `go: added github.com/hatchet-dev/hatchet v0.110.8`. It also raises several shared modules, for example `go: upgraded github.com/jackc/pgx/v5 v5.9.2 => v5.11.0`.
- `go.mod` now says `go 1.26.7`.
- The last command prints `0`. If it prints `1`, run `GOTOOLCHAIN=local go mod edit -toolchain=none`.

- [ ] **Step 2: Write the failing tests**

The tests cover:
- `NewClient` without a token and with a malformed one;
- the task declaration, read back with `Dump()`, and the input's JSON names that its expressions use;
- `Enqueue` with a fake trigger: the input it sends, a duplicate, and other errors;
- the task function with a fake context: `lastAttempt` and the handler's error.

Create `internal/hatchetqueue/hatchetqueue_test.go`:

```go
package hatchetqueue

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/TabSlate-dev/TabSlate-server/jobqueue"
	hatchet "github.com/hatchet-dev/hatchet/sdks/go"
)

var testJob = jobqueue.Job{
	Kind:         jobqueue.KindCapture,
	UserID:       "user-1",
	BookmarkID:   "bookmark-1",
	Generation:   7,
	StorageLimit: 1 << 30,
}

// useTestHatchet sets an unsigned Hatchet token for an address nothing
// listens on. Creating a client and declaring a task need no engine.
func useTestHatchet(t *testing.T) {
	claims := `{"sub":"00000000-0000-0000-0000-000000000001","server_url":"http://127.0.0.1:1","grpc_broadcast_address":"127.0.0.1:1","exp":4102444800}`
	t.Setenv("HATCHET_CLIENT_TOKEN", "e30."+base64.RawURLEncoding.EncodeToString([]byte(claims))+".unsigned")
	t.Setenv("HATCHET_CLIENT_TLS_STRATEGY", "none")
}

func TestNewClientNeedsAToken(t *testing.T) {
	t.Setenv("HATCHET_CLIENT_TOKEN", "")
	if _, err := NewClient(); err == nil || !strings.Contains(err.Error(), "HATCHET_CLIENT_TOKEN") {
		t.Fatalf("NewClient without a token = %v", err)
	}
	t.Setenv("HATCHET_CLIENT_TOKEN", "not-a-token")
	if _, err := NewClient(); err == nil {
		t.Fatal("NewClient with a malformed token: expected an error")
	}
}

func TestTaskDeclaration(t *testing.T) {
	useTestHatchet(t)
	client, err := NewClient()
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	req, _, _, _ := declare(client, func(context.Context, jobqueue.Job, bool) error { return nil }).Dump()

	if req.GetName() != taskName || len(req.GetTasks()) != 1 {
		t.Fatalf("workflow = %v", req)
	}
	task := req.GetTasks()[0]
	if task.GetRetries() != jobqueue.MaxRetries || task.GetBackoffFactor() != 5 || task.GetBackoffMaxSeconds() != 120 {
		t.Errorf("retries = %d, backoff = %v/%ds", task.GetRetries(), task.GetBackoffFactor(), task.GetBackoffMaxSeconds())
	}
	if task.GetTimeout() != "180s" || task.GetScheduleTimeout() != "86400s" {
		t.Errorf("timeouts = %q, schedule %q", task.GetTimeout(), task.GetScheduleTimeout())
	}
	if len(task.GetConcurrency()) != 1 {
		t.Fatalf("concurrency = %v", task.GetConcurrency())
	}
	limit := task.GetConcurrency()[0]
	if limit.GetExpression() != "input.job.user_id" || limit.GetMaxRuns() != 2 || limit.GetLimitStrategy().String() != "GROUP_ROUND_ROBIN" {
		t.Errorf("concurrency = %v", limit)
	}
	key := req.GetIdempotency()
	if key.GetExpression() != "input.key" || key.GetMethod().String() != "STATUS" || key.GetTtlMs() != 24*60*60*1000 {
		t.Errorf("idempotency = %v", key)
	}

	// The expressions read the task input as JSON.
	var decoded map[string]any
	data, _ := json.Marshal(input{Job: testJob, Key: testJob.Key()})
	if err := json.Unmarshal(data, &decoded); err != nil {
		t.Fatal(err)
	}
	job, _ := decoded["job"].(map[string]any)
	if job["user_id"] != "user-1" || decoded["key"] != "capture:bookmark-1:7" {
		t.Errorf("input JSON = %s", data)
	}
}

// fakeTrigger records the runs Enqueue starts.
type fakeTrigger struct {
	inputs []any
	err    error
}

func (f *fakeTrigger) RunNoWait(_ context.Context, in any, _ ...hatchet.RunOptFunc) (*hatchet.WorkflowRunRef, error) {
	f.inputs = append(f.inputs, in)
	if f.err != nil {
		return nil, f.err
	}
	return &hatchet.WorkflowRunRef{RunId: "run-1"}, nil
}

func TestEnqueueStartsARunWithTheJobAndItsKey(t *testing.T) {
	task := &fakeTrigger{}
	if err := (&Queue{task: task}).Enqueue(t.Context(), testJob); err != nil {
		t.Fatalf("Enqueue: %v", err)
	}
	want := input{Job: testJob, Key: "capture:bookmark-1:7"}
	if len(task.inputs) != 1 || task.inputs[0] != want {
		t.Fatalf("inputs = %+v, want [%+v]", task.inputs, want)
	}
}

func TestEnqueueTreatsADuplicateAsQueued(t *testing.T) {
	task := &fakeTrigger{err: &hatchet.IdempotencyCollisionError{ExistingRunExternalId: "run-0"}}
	if err := (&Queue{task: task}).Enqueue(t.Context(), testJob); err != nil {
		t.Fatalf("Enqueue of a duplicate = %v, want nil", err)
	}
}

func TestEnqueueReturnsOtherErrors(t *testing.T) {
	unavailable := errors.New("hatchet is unavailable")
	err := (&Queue{task: &fakeTrigger{err: unavailable}}).Enqueue(t.Context(), testJob)
	if !errors.Is(err, unavailable) {
		t.Fatalf("Enqueue = %v, want it to wrap %v", err, unavailable)
	}
}

// fakeContext provides the part of hatchet.Context that the task function
// uses; the embedded nil interface panics on anything else.
type fakeContext struct {
	hatchet.Context
	ctx     context.Context
	retries int
}

func (f fakeContext) Deadline() (time.Time, bool) { return f.ctx.Deadline() }
func (f fakeContext) Done() <-chan struct{}       { return f.ctx.Done() }
func (f fakeContext) Err() error                  { return f.ctx.Err() }
func (f fakeContext) Value(key any) any           { return f.ctx.Value(key) }
func (f fakeContext) RetryCount() int             { return f.retries }

func TestRunTellsTheHandlerAboutTheLastAttempt(t *testing.T) {
	for retries, want := range map[int]bool{0: false, jobqueue.MaxRetries - 1: false, jobqueue.MaxRetries: true} {
		var gotJob jobqueue.Job
		var gotLast bool
		fn := run(func(_ context.Context, job jobqueue.Job, lastAttempt bool) error {
			gotJob, gotLast = job, lastAttempt
			return nil
		})
		if _, err := fn(fakeContext{ctx: t.Context(), retries: retries}, input{Job: testJob, Key: testJob.Key()}); err != nil {
			t.Fatalf("retries %d: %v", retries, err)
		}
		if gotJob != testJob || gotLast != want {
			t.Errorf("retries %d: handler got %+v, lastAttempt %v; want lastAttempt %v", retries, gotJob, gotLast, want)
		}
	}
}

func TestRunReturnsTheHandlerError(t *testing.T) {
	busy := errors.New("browser busy")
	fn := run(func(context.Context, jobqueue.Job, bool) error { return busy })
	if _, err := fn(fakeContext{ctx: t.Context()}, input{Job: testJob}); !errors.Is(err, busy) {
		t.Fatalf("run = %v, want %v so that Hatchet retries", err, busy)
	}
}
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
GOTOOLCHAIN=local go test -count=1 ./internal/hatchetqueue/
```

Expected: the build fails with `undefined: NewClient`, `undefined: declare`, `undefined: Queue`, and similar errors.

- [ ] **Step 4: Write the queue**

Create `internal/hatchetqueue/hatchetqueue.go`:

```go
// Package hatchetqueue runs TabSlate-server's web snapshot jobs on Hatchet,
// the queue TabSlate Cloud uses instead of Redis. The API enqueues jobs with
// Queue, and cmd/fetcher runs them with Worker.
package hatchetqueue

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/TabSlate-dev/TabSlate-server/jobqueue"
	hatchet "github.com/hatchet-dev/hatchet/sdks/go"
)

const (
	taskName   = "tabslate-snapshot"
	workerName = "tabslate-fetcher"

	// maxRunsPerUser is how many of one user's jobs run at a time. Hatchet
	// takes the next job round-robin across users, so one user's backlog
	// does not hold up everyone else.
	maxRunsPerUser = 2

	// executionTimeout bounds one attempt, as in the Redis queue: a capture
	// takes at most 30 s and a full-page archive 60 s, plus saving the files.
	executionTimeout = 3 * time.Minute

	// jobLifetime is how long a job may wait for a worker and how long its
	// key blocks duplicates at most. The API gives up on a job after 24 hours.
	jobLifetime = 24 * time.Hour

	// Retries wait backoffFactor^n seconds, at most backoffMaxSeconds:
	// 5 s, 25 s, then 2 minutes.
	backoffFactor     = 5
	backoffMaxSeconds = 120
)

var (
	_ jobqueue.Queue  = (*Queue)(nil)
	_ jobqueue.Worker = (*Worker)(nil)
)

// input is the task input. Hatchet reads input.job.user_id for the per-user
// limit and input.key to drop a job whose key is already queued or running.
type input struct {
	Job jobqueue.Job `json:"job"`
	Key string       `json:"key"`
}

type output struct{}

// NewClient connects to Hatchet with the HATCHET_CLIENT_* environment
// variables. The SDK panics on a missing or malformed token; NewClient
// returns an error instead.
func NewClient() (client *hatchet.Client, err error) {
	if os.Getenv("HATCHET_CLIENT_TOKEN") == "" {
		return nil, errors.New("HATCHET_CLIENT_TOKEN is not set")
	}
	defer func() {
		if r := recover(); r != nil {
			client, err = nil, fmt.Errorf("hatchet client: %v", r)
		}
	}()
	return hatchet.NewClient()
}

// declare declares the snapshot task with handle as its function.
func declare(client *hatchet.Client, handle jobqueue.Handler) *hatchet.StandaloneTask {
	maxRuns := int32(maxRunsPerUser)
	strategy := hatchet.GroupRoundRobin
	return client.NewStandaloneTask(taskName, run(handle),
		hatchet.WithConcurrency(&hatchet.Concurrency{
			Expression:    "input.job.user_id",
			MaxRuns:       &maxRuns,
			LimitStrategy: &strategy,
		}),
		hatchet.WithWorkflowIdempotency(hatchet.IdempotencyConfig{
			Expression: "input.key",
			Method:     hatchet.IdempotencyMethodStatus,
			TTL:        jobLifetime,
		}),
		hatchet.WithRetries(jobqueue.MaxRetries),
		hatchet.WithRetryBackoff(backoffFactor, backoffMaxSeconds),
		hatchet.WithExecutionTimeout(executionTimeout),
		hatchet.WithScheduleTimeout(jobLifetime),
	)
}

// run returns the task function. It tells the handler whether Hatchet will
// retry the job after this attempt.
func run(handle jobqueue.Handler) func(hatchet.Context, input) (*output, error) {
	return func(ctx hatchet.Context, in input) (*output, error) {
		if err := handle(ctx, in.Job, ctx.RetryCount() >= jobqueue.MaxRetries); err != nil {
			return nil, err
		}
		return &output{}, nil
	}
}

// trigger starts a task run. *hatchet.StandaloneTask implements it.
type trigger interface {
	RunNoWait(ctx context.Context, input any, opts ...hatchet.RunOptFunc) (*hatchet.WorkflowRunRef, error)
}

// Queue enqueues snapshot jobs.
type Queue struct {
	task trigger
}

// NewQueue returns the queue the API enqueues jobs on. The API declares the
// task only to start runs; cmd/fetcher runs them.
func NewQueue(client *hatchet.Client) *Queue {
	return &Queue{task: declare(client, func(context.Context, jobqueue.Job, bool) error {
		return errors.New("hatchetqueue: snapshot jobs run in cmd/fetcher")
	})}
}

// Enqueue starts a run for job. A job whose key is still queued or running
// is not added twice.
func (q *Queue) Enqueue(ctx context.Context, job jobqueue.Job) error {
	_, err := q.task.RunNoWait(ctx, input{Job: job, Key: job.Key()})
	if _, duplicate := hatchet.IsIdempotencyCollisionError(err); duplicate {
		return nil
	}
	if err != nil {
		return fmt.Errorf("hatchetqueue: enqueue: %w", err)
	}
	return nil
}

// Worker runs snapshot jobs from Hatchet.
type Worker struct {
	client *hatchet.Client
	slots  int
}

// NewWorker returns a Worker that runs up to slots jobs at once.
func NewWorker(client *hatchet.Client, slots int) *Worker {
	if slots < 1 {
		slots = 1
	}
	return &Worker{client: client, slots: slots}
}

// Run registers the task with Hatchet and runs jobs until ctx is cancelled.
func (w *Worker) Run(ctx context.Context, handle jobqueue.Handler) error {
	worker, err := w.client.NewWorker(workerName,
		hatchet.WithWorkflows(declare(w.client, handle)),
		hatchet.WithSlots(w.slots),
	)
	if err != nil {
		return fmt.Errorf("hatchetqueue: create worker: %w", err)
	}
	return worker.StartBlocking(ctx)
}
```

- [ ] **Step 5: Tidy the module**

```bash
GOTOOLCHAIN=local go mod tidy
grep -n 'github.com/hatchet-dev/hatchet ' go.mod
head -3 go.mod
```

Expected: `github.com/hatchet-dev/hatchet v0.110.8` is a direct requirement now, without `// indirect`, and the `go` line is still `go 1.26.7`.

- [ ] **Step 6: Run the tests to verify they pass**

```bash
GOTOOLCHAIN=local go test -race -count=1 ./internal/hatchetqueue/ && GOTOOLCHAIN=local go vet ./...
gofmt -l internal/hatchetqueue
```

Expected: PASS, and `gofmt` prints nothing. The SDK prints a few JSON log lines while it creates clients.

- [ ] **Step 7: Commit**

```bash
git add go.mod go.sum internal/hatchetqueue/hatchetqueue.go internal/hatchetqueue/hatchetqueue_test.go
git commit -m "feat(snapshots): run snapshot jobs on Hatchet

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- go.mod go.sum \
  internal/hatchetqueue/hatchetqueue.go internal/hatchetqueue/hatchetqueue_test.go
```

---

### Task 3: Server wiring and the worker binary

**Files:**
- Create: `cmd/server/snapshots.go`, `cmd/fetcher/main.go`
- Modify: `cmd/server/main.go`
- Test: `cmd/server/snapshots_test.go`

**Interfaces:**
- Consumes:
  - `hatchetqueue.NewClient`, `NewQueue`, and `NewWorker` (Task 2);
  - `app.Config.Snapshots`, `app.WithSnapshotQueue`, `app.New(..., opts...)`, `app.LoadFetcherConfig`, and `app.RunFetcher` (C2-2).
- Produces:
  - `snapshotOptions(cfg *tabapp.Config) ([]tabapp.Option, error)` in `cmd/server`:
    - without `SNAPSHOT_STORAGE`, it returns no options and needs no Hatchet;
    - with it, it sets `cfg.Snapshots.MaxAttemptsPerDay` to `cloudMaxAttemptsPerDay` (1000) when `SNAPSHOT_MAX_ATTEMPTS_PER_DAY` is unset or empty. Then it returns `WithSnapshotQueue` with the Hatchet queue, or an error without `HATCHET_CLIENT_TOKEN`.
  - `cmd/fetcher`, which needs `DATABASE_URL`, `REDIS_URL`, `HATCHET_CLIENT_TOKEN`, `SNAPSHOT_STORAGE` with its settings, `SNAPSHOT_BROWSER_URL`, and `SNAPSHOT_BROWSER_TOKEN`.

- [ ] **Step 1: Write the failing tests**

The tests cover:
- snapshots off without storage, needing no Hatchet;
- the error without a Hatchet token;
- the Hatchet queue with Cloud's attempt limit;
- an explicit attempt limit, which wins.

Create `cmd/server/snapshots_test.go`:

```go
package main

import (
	"encoding/base64"
	"strings"
	"testing"

	tabapp "github.com/TabSlate-dev/TabSlate-server/app"
)

// useTestHatchet sets an unsigned Hatchet token for an address nothing
// listens on. Creating the client needs no engine.
func useTestHatchet(t *testing.T) {
	claims := `{"sub":"00000000-0000-0000-0000-000000000001","server_url":"http://127.0.0.1:1","grpc_broadcast_address":"127.0.0.1:1","exp":4102444800}`
	t.Setenv("HATCHET_CLIENT_TOKEN", "e30."+base64.RawURLEncoding.EncodeToString([]byte(claims))+".unsigned")
	t.Setenv("HATCHET_CLIENT_TLS_STRATEGY", "none")
}

func storageConfig() *tabapp.Config {
	cfg := &tabapp.Config{}
	cfg.Snapshots.Storage.Kind = "s3"
	return cfg
}

func TestSnapshotOptionsOffWithoutStorage(t *testing.T) {
	t.Setenv("HATCHET_CLIENT_TOKEN", "")
	opts, err := snapshotOptions(&tabapp.Config{})
	if opts != nil || err != nil {
		t.Fatalf("snapshotOptions = %v, %v; want snapshots off without Hatchet", opts, err)
	}
}

func TestSnapshotOptionsNeedHatchet(t *testing.T) {
	t.Setenv("HATCHET_CLIENT_TOKEN", "")
	if _, err := snapshotOptions(storageConfig()); err == nil || !strings.Contains(err.Error(), "HATCHET_CLIENT_TOKEN") {
		t.Fatalf("snapshotOptions without a Hatchet token = %v", err)
	}
}

func TestSnapshotOptionsUseHatchet(t *testing.T) {
	useTestHatchet(t)
	t.Setenv("SNAPSHOT_MAX_ATTEMPTS_PER_DAY", "")
	cfg := storageConfig()
	opts, err := snapshotOptions(cfg)
	if err != nil || len(opts) != 1 {
		t.Fatalf("snapshotOptions = %v, %v; want the Hatchet queue", opts, err)
	}
	if cfg.Snapshots.MaxAttemptsPerDay != cloudMaxAttemptsPerDay {
		t.Errorf("MaxAttemptsPerDay = %d, want %d", cfg.Snapshots.MaxAttemptsPerDay, cloudMaxAttemptsPerDay)
	}
}

func TestSnapshotOptionsKeepAnExplicitAttemptLimit(t *testing.T) {
	useTestHatchet(t)
	t.Setenv("SNAPSHOT_MAX_ATTEMPTS_PER_DAY", "0")
	cfg := storageConfig() // LoadConfig read "0": unlimited
	if _, err := snapshotOptions(cfg); err != nil {
		t.Fatalf("snapshotOptions: %v", err)
	}
	if cfg.Snapshots.MaxAttemptsPerDay != 0 {
		t.Errorf("MaxAttemptsPerDay = %d, want the configured 0", cfg.Snapshots.MaxAttemptsPerDay)
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
GOTOOLCHAIN=local go test -count=1 ./cmd/server/
```

Expected: the build fails with `undefined: snapshotOptions` and `undefined: cloudMaxAttemptsPerDay`.

- [ ] **Step 3: Write the server options**

Create `cmd/server/snapshots.go`:

```go
package main

import (
	"os"

	"github.com/TabSlate-dev/TabSlate-Cloud/internal/hatchetqueue"
	tabapp "github.com/TabSlate-dev/TabSlate-server/app"
)

// cloudMaxAttemptsPerDay limits snapshot attempts per user per day when
// SNAPSHOT_MAX_ATTEMPTS_PER_DAY is not set. Failed attempts cost no storage,
// so they need a limit of their own.
const cloudMaxAttemptsPerDay = 1000

// snapshotOptions configures web snapshots for Cloud. Cloud runs snapshot
// jobs on Hatchet, so when snapshot storage is configured the Hatchet client
// must be too. Without storage, snapshots stay off and Hatchet is not needed.
func snapshotOptions(cfg *tabapp.Config) ([]tabapp.Option, error) {
	if cfg.Snapshots.Storage.Kind == "" {
		return nil, nil
	}
	if os.Getenv("SNAPSHOT_MAX_ATTEMPTS_PER_DAY") == "" {
		cfg.Snapshots.MaxAttemptsPerDay = cloudMaxAttemptsPerDay
	}
	client, err := hatchetqueue.NewClient()
	if err != nil {
		return nil, err
	}
	return []tabapp.Option{tabapp.WithSnapshotQueue(hatchetqueue.NewQueue(client))}, nil
}
```

`main` builds the options right after loading the configuration, so a missing Hatchet token stops the server before it connects to anything. In `cmd/server/main.go`:

Replace:

```go
	_ = godotenv.Load()

	cfg := tabapp.LoadConfig()

	database, err := db.Open(cfg.DatabaseURL)
	if err != nil {
```

with:

```go
	_ = godotenv.Load()

	cfg := tabapp.LoadConfig()

	snapshotOpts, err := snapshotOptions(cfg)
	if err != nil {
		log.Fatalf("web snapshots: %v", err)
	}

	database, err := db.Open(cfg.DatabaseURL)
	if err != nil {
```

Replace:

```go
		log.Fatalf("flexprice resolve plans: %v", err)
	}

	srv = tabapp.New(cfg, database, bp, ctx)

	if bp.HasWebhookSecret() {
		srv.RegisterWebhook("/billing/webhook", bp.GinHandler())
```

with:

```go
		log.Fatalf("flexprice resolve plans: %v", err)
	}

	srv = tabapp.New(cfg, database, bp, ctx, snapshotOpts...)

	if bp.HasWebhookSecret() {
		srv.RegisterWebhook("/billing/webhook", bp.GinHandler())
```

- [ ] **Step 4: Add the worker binary**

Cloud's fetcher follows TabSlate-server's `cmd/fetcher` but takes its jobs from Hatchet instead of Redis. Like the server's, it does not migrate the database; the API does that at startup.

Create `cmd/fetcher/main.go`:

```go
// Command fetcher runs TabSlate Cloud's web snapshot worker. It takes jobs
// from Hatchet and runs them with the open-source worker (app.RunFetcher),
// which renders pages in obscura and saves the files to snapshot storage.
//
// Required env vars: DATABASE_URL, REDIS_URL, HATCHET_CLIENT_TOKEN,
// SNAPSHOT_STORAGE (with its settings), SNAPSHOT_BROWSER_URL, and
// SNAPSHOT_BROWSER_TOKEN.
package main

import (
	"context"
	"log"
	"os/signal"
	"syscall"

	"github.com/TabSlate-dev/TabSlate-Cloud/internal/hatchetqueue"
	tabapp "github.com/TabSlate-dev/TabSlate-server/app"
	"github.com/TabSlate-dev/TabSlate-server/db"
	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	cfg := tabapp.LoadFetcherConfig()
	if cfg.RedisURL == "" {
		log.Fatal("REDIS_URL is not set: the worker tells the API's clients about results through Redis")
	}
	client, err := hatchetqueue.NewClient()
	if err != nil {
		log.Fatalf("hatchet: %v", err)
	}

	database, err := db.Open(cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("connect db: %v", err)
	}
	defer database.Close()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	worker := hatchetqueue.NewWorker(client, cfg.Snapshots.WorkerConcurrency)
	if err := tabapp.RunFetcher(ctx, cfg, database, worker); err != nil {
		log.Fatalf("fetcher: %v", err)
	}
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./... && GOTOOLCHAIN=local go test -count=1 ./cmd/server/
gofmt -l cmd/server/snapshots.go cmd/server/snapshots_test.go cmd/fetcher/main.go
```

Expected: PASS, and `gofmt` prints nothing.

- [ ] **Step 6: Commit**

```bash
git add cmd/server/snapshots.go cmd/server/snapshots_test.go cmd/server/main.go cmd/fetcher/main.go
git commit -m "feat(snapshots): inject the Hatchet queue and add cmd/fetcher

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- cmd/server/snapshots.go \
  cmd/server/snapshots_test.go cmd/server/main.go cmd/fetcher/main.go
```

---

### Task 4: Fetcher image and CI

**Files:**
- Modify: `Dockerfile`, `.github/workflows/docker-publish.yml`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `cmd/fetcher` (Task 3).
- Produces:
  - The Dockerfile's `fetcher` target: Debian bookworm-slim with monolith v2.11.6 and Cloud's fetcher, running as uid 10001. The default target is still the API server.
  - CI publishes `tabslate-cloud-fetcher` and builds against the TabSlate-server commit with C2-2.

- [ ] **Step 1: Add the fetcher stage**

The new stage copies TabSlate-server's fetcher stage, with Cloud's binary. It goes before the runtime stage, because the last stage is the default build target. The builder moves to Go 1.26 (Note 1).

In `Dockerfile`:

Replace:

```dockerfile
# Build context must be the parent directory (containing both repos as siblings).
# Usage:  docker build -f TabSlate-Cloud/Dockerfile -t tabslate-cloud .
#
# TODO: once the replace directive is removed from go.mod, the build context
# can shrink to TabSlate-Cloud/ alone — drop the TabSlate-server COPY line and
# collapse WORKDIR back to /build.

# ── Build ──────────────────────────────────────────────────────────────────────
FROM golang:1.25-alpine AS builder

WORKDIR /workspace/TabSlate-Cloud
```

with:

```dockerfile
# Build context must be the parent directory (containing both repos as siblings).
# Usage:  docker build -f TabSlate-Cloud/Dockerfile -t tabslate-cloud .
#         docker build -f TabSlate-Cloud/Dockerfile --target fetcher -t tabslate-cloud-fetcher .
#
# TODO: once the replace directive is removed from go.mod, the build context
# can shrink to TabSlate-Cloud/ alone — drop the TabSlate-server COPY line and
# collapse WORKDIR back to /build.

# ── Build ──────────────────────────────────────────────────────────────────────
FROM golang:1.26-alpine AS builder

WORKDIR /workspace/TabSlate-Cloud
```

Replace:

```dockerfile
        -trimpath \
        -ldflags="-s -w" \
        -o /server \
        ./cmd/server

# ── Runtime ────────────────────────────────────────────────────────────────────
# distroless/static: no shell, includes CA certs (needed for Flexprice HTTPS),
```

with:

```dockerfile
        -trimpath \
        -ldflags="-s -w" \
        -o /server \
        ./cmd/server \
 && CGO_ENABLED=0 GOOS=linux go build \
        -trimpath \
        -ldflags="-s -w" \
        -o /fetcher \
        ./cmd/fetcher

# ── Snapshot worker: --target fetcher ─────────────────────────────────────────
# The same image as TabSlate-server's fetcher, with Cloud's binary: monolith's
# release binaries link against glibc, so this image is Debian. It runs as
# uid 10001, which owns /data for local snapshot storage.
FROM debian:bookworm-slim AS fetcher

ARG TARGETARCH
ARG MONOLITH_VERSION=v2.11.6
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl tzdata \
 && case "$TARGETARCH" in \
      amd64) monolith_arch=x86_64 ;; \
      arm64) monolith_arch=aarch64 ;; \
      *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac \
 && curl -fsSL -o /usr/local/bin/monolith \
      "https://github.com/Y2Z/monolith/releases/download/${MONOLITH_VERSION}/monolith-cli-linux-${monolith_arch}" \
 && chmod +x /usr/local/bin/monolith \
 && /usr/local/bin/monolith -V \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --no-create-home fetcher \
 && mkdir -p /data && chown fetcher /data

COPY --from=builder /fetcher /fetcher
USER fetcher
ENTRYPOINT ["/fetcher"]

# ── Runtime ────────────────────────────────────────────────────────────────────
# distroless/static: no shell, includes CA certs (needed for Flexprice HTTPS),
```

- [ ] **Step 2: Publish the fetcher image**

The fetcher image is built and pushed after the server image, with the same tags.

Append to the end of `.github/workflows/docker-publish.yml`:

```yaml
      # The web snapshot worker: the Dockerfile's fetcher stage.
      - name: Extract fetcher metadata (tags, labels)
        id: fetcher-meta
        uses: docker/metadata-action@v5
        with:
          images: |
            ${{ vars.TENCENT_CCR_REGISTRY }}/${{ vars.TENCENT_CCR_NAMESPACE }}/tabslate-cloud-fetcher
          tags: |
            type=raw,value=latest,enable={{is_default_branch}}
            type=ref,event=tag
            type=semver,pattern=v{{version}}
            type=semver,pattern={{version}}

      - name: Build and push fetcher image
        uses: docker/build-push-action@v6
        with:
          context: .
          file: ./TabSlate-Cloud/Dockerfile
          target: fetcher
          platforms: linux/amd64,linux/arm64
          push: ${{ github.event_name != 'pull_request' }}
          tags: ${{ steps.fetcher-meta.outputs.tags }}
          labels: ${{ steps.fetcher-meta.outputs.labels }}
```

- [ ] **Step 3: Pin CI to the server commit with C2-2**

```bash
SERVER_COMMIT=$(git -C ../TabSlate-server rev-parse HEAD)
sed -i '' "s/9dd971a1564bf5835ceb560aff97034412c21bf2/${SERVER_COMMIT}/" .github/workflows/ci.yml .github/workflows/docker-publish.yml
grep -n "ref: ${SERVER_COMMIT}" .github/workflows/ci.yml .github/workflows/docker-publish.yml
```

Expected: one `ref:` line in each workflow. Cloud's CI can check this commit out only after it is pushed to GitHub (Note 12).

- [ ] **Step 4: Build both images from a clean copy**

The build context is a directory that holds both repositories. On this machine their parent directory holds many other repositories, and both checkouts have `.env` files. So the build uses a copy of the files that git tracks or would track, which leaves out `.env` and `.git`.

```bash
rm -rf /tmp/c23-docker && mkdir /tmp/c23-docker
for repo in TabSlate-Cloud TabSlate-server; do
  git -C /Users/lieutenant/Documents/github/$repo ls-files -z --cached --others --exclude-standard \
    | rsync -a --from0 --files-from=- /Users/lieutenant/Documents/github/$repo/ /tmp/c23-docker/$repo/
done
ls -a /tmp/c23-docker/TabSlate-Cloud /tmp/c23-docker/TabSlate-server | grep -c '^\.env$'
```

Expected: `0`. If it prints anything else, delete `/tmp/c23-docker` and stop.

```bash
cd /tmp/c23-docker
docker build -f TabSlate-Cloud/Dockerfile --target fetcher -t tabslate-cloud-fetcher:c23 .
docker build -f TabSlate-Cloud/Dockerfile -t tabslate-cloud:c23 .
cd /Users/lieutenant/Documents/github/TabSlate-Cloud
```

Expected: both builds succeed. The fetcher build prints `monolith 2.11.6`.

- [ ] **Step 5: Check the fetcher image**

```bash
docker run --rm --entrypoint monolith tabslate-cloud-fetcher:c23 -V
docker run --rm --entrypoint id tabslate-cloud-fetcher:c23
docker run --rm tabslate-cloud-fetcher:c23
docker run --rm -e DATABASE_URL=postgres://x@127.0.0.1:1/x -e REDIS_URL=redis://127.0.0.1:1 tabslate-cloud-fetcher:c23
```

Expected:
- `monolith 2.11.6`;
- `uid=10001(fetcher)`;
- the fetcher stops with `required env var DATABASE_URL is not set`;
- with a database URL and a Redis URL, it stops with `hatchet: HATCHET_CLIENT_TOKEN is not set` before it connects to anything.

Then remove the images and the copy:

```bash
docker image rm tabslate-cloud-fetcher:c23 tabslate-cloud:c23
rm -rf /tmp/c23-docker
```

- [ ] **Step 6: Commit**

```bash
git add Dockerfile .github/workflows/docker-publish.yml .github/workflows/ci.yml
git commit -m "build: add the snapshot worker image and pin CI to the snapshot server

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- Dockerfile \
  .github/workflows/docker-publish.yml .github/workflows/ci.yml
```

---

### Task 5: Documentation and full verification

**Files:**
- Modify: `.env.example`, `CLAUDE.md`

**Interfaces:**
- Consumes: everything above.
- Produces: the documented Cloud settings and deployment.

- [ ] **Step 1: Document the settings**

Append to the end of `.env.example`:

```bash
# ── Web snapshots ─────────────────────────────────────────────────────────────
# Server-side copies of saved pages, run on Hatchet. Off unless
# SNAPSHOT_STORAGE is set; with it set, the server also needs
# HATCHET_CLIENT_TOKEN and SNAPSHOT_URL_SECRET and fails at startup without
# them. Plans get snapshot storage from the Flexprice feature
# feat-max-snapshot-storage-mb (MB, -1 = unlimited); plans without it have
# no snapshots. The worker is cmd/fetcher (image tabslate-cloud-fetcher): it
# uses these variables too, plus the fetcher-only ones at the end.

# [required for snapshots] Hatchet API token (Hatchet dashboard → Settings →
# API Tokens). The SDK reads every HATCHET_CLIENT_* variable, for example
# HATCHET_CLIENT_TLS_STRATEGY=none for a Hatchet engine without TLS, or
# HATCHET_CLIENT_LOG_LEVEL=warn (the SDK logs at debug level by default).
# HATCHET_CLIENT_TOKEN=
# Prefix for task names when several environments share a Hatchet tenant.
# HATCHET_CLIENT_NAMESPACE=staging

# Storage that the API and every fetcher share: S3 or S3-compatible.
# SNAPSHOT_STORAGE=s3
# SNAPSHOT_S3_ENDPOINT=https://s3.us-east-1.amazonaws.com
# SNAPSHOT_S3_REGION=us-east-1
# SNAPSHOT_S3_BUCKET=
# SNAPSHOT_S3_ACCESS_KEY_ID=
# SNAPSHOT_S3_SECRET_ACCESS_KEY=
# Set to true for stores that need path-style URLs.
# SNAPSHOT_S3_PATH_STYLE=false

# [required for snapshots] Signs snapshot file URLs; separate from JWT_SECRET.
# Generate with: openssl rand -hex 32
# SNAPSHOT_URL_SECRET=
# During a key rotation, the old key. Remove it once clients have synced.
# SNAPSHOT_URL_SECRET_PREVIOUS=

# Capture attempts per user per UTC day. Cloud uses 1000 when this is unset;
# 0 = unlimited.
# SNAPSHOT_MAX_ATTEMPTS_PER_DAY=1000

# cmd/fetcher only:
# [required] Redis, through which snapshot results reach the API's clients.
# REDIS_URL=redis://localhost:6379
# [required] obscura's CDP endpoint and the token obscura requires.
# SNAPSHOT_BROWSER_URL=ws://obscura:9222/devtools/browser
# SNAPSHOT_BROWSER_TOKEN=
# Jobs one fetcher runs at a time.
# SNAPSHOT_WORKER_CONCURRENCY=4
# MeiliSearch, the same as the API's, for searchable snapshot text.
# MEILISEARCH_HOST=
# MEILISEARCH_API_KEY=
```

- [ ] **Step 2: Update CLAUDE.md**

The changes:
- the repository's three jobs, the package table, the dependency diagram, and the startup flow;
- the lookup-key table, with the keys the code reads (Note 10);
- a new "网页快照（Hatchet 队列）" section;
- the Hatchet token in the environment table and the security rules;
- a note on the CI pin.

In `CLAUDE.md`:

Replace:

```markdown
|---|---|---|
| **`TabSlate`** | 公开，AGPL | Chrome 扩展前端，TypeScript + React + WXT |
| **`TabSlate-server`** | 公开，AGPL（`github.com/TabSlate-dev/TabSlate-server`） | Go 后端，提供免费版，可自托管 |
| **`TabSlate-Cloud`**（本仓库） | 私有（`github.com/TabSlate-dev/TabSlate-Cloud`） | Go 后端 Cloud 版，以 `TabSlate-server` 为 Go module 依赖，注入 Flexprice 计费 |

本仓库**不包含**任何 HTTP handler、路由、认证逻辑、captcha、邮件发送或数据库 schema 操作 —— 这些全部来自 `TabSlate-server`（captcha 和 mailer 由 `app.New()` 根据 Config 自动创建，Cloud 无需导入 `internal/` 包）。本仓库只做两件事：
1. 实现 `billing.Provider` 接口（`flexprice.Provider`），对接 Flexprice 计费 API
2. 组装并启动 Cloud 版 server（`cmd/server/main.go`）

---
```

with:

```markdown
|---|---|---|
| **`TabSlate`** | 公开，AGPL | Chrome 扩展前端，TypeScript + React + WXT |
| **`TabSlate-server`** | 公开，AGPL（`github.com/TabSlate-dev/TabSlate-server`） | Go 后端，提供免费版，可自托管 |
| **`TabSlate-Cloud`**（本仓库） | 私有（`github.com/TabSlate-dev/TabSlate-Cloud`） | Go 后端 Cloud 版，以 `TabSlate-server` 为 Go module 依赖，注入 Flexprice 计费和 Hatchet 快照队列 |

本仓库**不包含**任何 HTTP handler、路由、认证逻辑、captcha、邮件发送或数据库 schema 操作 —— 这些全部来自 `TabSlate-server`（captcha 和 mailer 由 `app.New()` 根据 Config 自动创建，Cloud 无需导入 `internal/` 包）。本仓库只做三件事：
1. 实现 `billing.Provider` 接口（`flexprice.Provider`），对接 Flexprice 计费 API
2. 用 Hatchet 实现网页快照的任务队列（`jobqueue.Queue` / `jobqueue.Worker`），代替开源版的 Redis 队列（`internal/hatchetqueue`）
3. 组装并启动 Cloud 版 server（`cmd/server`）和快照 worker（`cmd/fetcher`）

---
```

Replace:

````markdown
go vet ./...            # 静态分析
go test ./...           # 运行所有测试
go run ./cmd/server     # 本地启动（需要 .env 文件，见下方说明）
go mod tidy             # 更新 go.sum（修改依赖后必须运行）
```
````

with:

````markdown
go vet ./...            # 静态分析
go test ./...           # 运行所有测试
go run ./cmd/server     # 本地启动（需要 .env 文件，见下方说明）
go run ./cmd/fetcher    # 本地启动快照 worker（需要 Hatchet、S3 和 obscura，见「网页快照」）
go mod tidy             # 更新 go.sum（修改依赖后必须运行）
```
````

Replace:

````markdown
TabSlate-server (OSS)               TabSlate-cloud (本仓库)
─────────────────────────           ────────────────────────
billing.Provider (接口)    ◄──实现── flexprice.Provider
db.Open / db.Migrate       ◄──调用── cmd/server/main.go
app.New / app.Server       ◄──调用── cmd/server/main.go
```

### 包结构

| 包 | 职责 |
|---|---|
| `internal/flexprice` | Flexprice `billing.Provider` 实现，是本仓库的唯一业务包 |
| `internal/flexprice/client.go` | 纯 `net/http` + JSON 薄封装；所有 API 调用、错误归一化、本地投影类型；无第三方 SDK；`x-api-key` 认证 |
| `internal/flexprice/provider.go` | 实现 `billing.Provider` + `UserSyncer`；持有 `*client`、`*entitlementCache`；编译期断言 Provider/UserSyncer |
| `internal/flexprice/cache.go` | 线程安全的 TTL 内存缓存（per-user `*billing.Limits`）；含 `InvalidateAll()` 用于 entitlement 事件 |
| `internal/flexprice/webhook.go` | Svix Standard Webhooks 签名验证 + 事件路由（缓存失效 / SyncSubscription）；编译期断言 WebhookHandler |
| `cmd/server/main.go` | Cloud 入口：初始化 DB、创建 Flexprice provider、注册 webhook、启动 server |

### 启动流程

```
main()
  ├── db.Open(DATABASE_URL)           # 与 OSS 版完全相同的 DB 初始化
  ├── db.Migrate(database)            # 含 subscription_capacity 表的全量 schema（幂等）
  ├── flexprice.New(Config{...})      # 创建 Flexprice provider（无后台 goroutine）
  ├── tabapp.New(cfg, db, bp, ctx)    # 注入 provider（captcha + mailer 由 Config 自动创建）
  └── srv.RegisterWebhook(...)        # 仅当 FLEXPRICE_WEBHOOK_SECRET 已配置时注册
```
````

with:

````markdown
TabSlate-server (OSS)               TabSlate-cloud (本仓库)
─────────────────────────           ────────────────────────
billing.Provider (接口)    ◄──实现── flexprice.Provider
jobqueue.Queue / Worker    ◄──实现── hatchetqueue.Queue / Worker
db.Open / db.Migrate       ◄──调用── cmd/server/main.go
app.New / app.Server       ◄──调用── cmd/server/main.go
app.WithSnapshotQueue      ◄──调用── cmd/server/snapshots.go
app.RunFetcher             ◄──调用── cmd/fetcher/main.go
```

### 包结构

| 包 | 职责 |
|---|---|
| `internal/flexprice` | Flexprice `billing.Provider` 实现 |
| `internal/flexprice/client.go` | 纯 `net/http` + JSON 薄封装；所有 API 调用、错误归一化、本地投影类型；无第三方 SDK；`x-api-key` 认证 |
| `internal/flexprice/provider.go` | 实现 `billing.Provider` + `UserSyncer`；持有 `*client`、`*entitlementCache`；编译期断言 Provider/UserSyncer |
| `internal/flexprice/cache.go` | 线程安全的 TTL 内存缓存（per-user `*billing.Limits`）；含 `InvalidateAll()` 用于 entitlement 事件 |
| `internal/flexprice/webhook.go` | Svix Standard Webhooks 签名验证 + 事件路由（缓存失效 / SyncSubscription）；编译期断言 WebhookHandler |
| `internal/hatchetqueue` | Hatchet 实现的快照任务队列：`Queue`（API 入队）、`Worker`（cmd/fetcher 执行）、`NewClient`（读取 `HATCHET_CLIENT_*`） |
| `cmd/server/main.go` | Cloud 入口：初始化 DB、创建 Flexprice provider、注册 webhook、启动 server |
| `cmd/server/snapshots.go` | `snapshotOptions`：配置了快照存储时注入 Hatchet 队列，并把每日抓取次数默认设为 1000 |
| `cmd/fetcher/main.go` | 快照 worker 入口：Hatchet worker + `app.RunFetcher` |

### 启动流程

```
main()
  ├── snapshotOptions(cfg)            # 设置了 SNAPSHOT_STORAGE 时创建 Hatchet 队列；缺少 HATCHET_CLIENT_TOKEN 则启动失败
  ├── db.Open(DATABASE_URL)           # 与 OSS 版完全相同的 DB 初始化
  ├── db.Migrate(database)            # 含 subscription_capacity 表的全量 schema（幂等）
  ├── flexprice.New(Config{...})      # 创建 Flexprice provider（无后台 goroutine）
  ├── tabapp.New(cfg, db, bp, ctx, snapshotOpts...)  # 注入 provider 和快照队列（captcha + mailer 由 Config 自动创建）
  └── srv.RegisterWebhook(...)        # 仅当 FLEXPRICE_WEBHOOK_SECRET 已配置时注册
```
````

Replace:

```markdown
Flexprice 套餐通过 Feature + Entitlement 系统管理配额，`feature.lookup_key` 按精确名称映射到 `billing.Limits` 字段：

| Flexprice feature lookup_key | `billing.Limits` 字段 |
|---|---|
| `max_bookmarks` | `MaxBookmarks` |
| `max_tags` | `MaxTags` |
| `max_workspaces` | `MaxWorkspaces` |
| `max_saved_groups` | `MaxSavedGroups` |
| `trash_grace_days` | `TrashGraceDays` |

`usage_limit == 0` 映射为 -1（Flexprice 可能用 0 表示无限制）。未知 lookup_key 静默忽略。`MaxCollections` 仅 OSS 使用，Cloud 始终为 -1。

需在 Flexprice 后台为每个套餐配置对应 Feature 和 Entitlement。

---
```

with:

```markdown
Flexprice 套餐通过 Feature + Entitlement 系统管理配额，`feature.lookup_key` 按精确名称映射到 `billing.Limits` 字段：

| Flexprice feature lookup_key | `billing.Limits` 字段 | 必需 |
|---|---|---|
| `feat-max-bookmarks` | `MaxBookmarks` | ✅ |
| `feat-max-collections` | `MaxCollections` | ✅ |
| `feat-max-tags` | `MaxTags` | ✅ |
| `feat-max-workspaces` | `MaxWorkspaces` | ✅ |
| `feat-max-saved-groups` | `MaxSavedGroups` | ✅ |
| `feat-trash-grace-days` | `TrashGraceDays` | ✅ |
| `feat-max-snapshot-storage-mb` | `MaxSnapshotStorageMB`（网页快照存储，MB） | |

必需的 feature 必须恰好出现一次且已启用，缺失、重复或停用都会让 `GetLimits` 返回错误；`-1` 表示无限制，`0` 就是 0。`feat-max-snapshot-storage-mb` 是可选的：缺失或停用时为 `0`（该套餐没有网页快照），`-1` 表示无限制，重复时报错，所以服务端可以先于套餐配置上线。未知 lookup_key 静默忽略。

需在 Flexprice 后台为每个套餐配置对应 Feature 和 Entitlement。

---

## 网页快照（Hatchet 队列）

开源版的快照任务走 Redis（Asynq）。Cloud 通过 `app.WithSnapshotQueue` 和 `app.RunFetcher` 注入 Hatchet 实现（`internal/hatchetqueue`）；抓取逻辑全部来自 `TabSlate-server`，不含计费逻辑。

- **任务**：Hatchet 任务名 `tabslate-snapshot`，输入为 `{"job": jobqueue.Job, "key": job.Key()}`。
  - 每个用户同时最多运行 2 个任务（`input.job.user_id`，`GROUP_ROUND_ROBIN`）；排队的任务按用户轮转，一个用户的积压不会阻塞其他用户。
  - 幂等键 `input.key`（`STATUS` 方式）：同一个任务还在排队或运行时，再次入队会触发 idempotency collision，`Queue.Enqueue` 视为成功，与开源版 Asynq 的 `TaskID` 去重一致。键最长保留 24 小时。
  - 失败后重试 3 次（`jobqueue.MaxRetries`），间隔约 5 秒、25 秒、2 分钟；每次执行最长 3 分钟；最长排队 24 小时（API 24 小时后放弃该任务）。
  - `ctx.RetryCount() >= 3` 时是最后一次尝试，worker 自己记录失败。
- **入队**：API 侧也声明该任务（`NewQueue`），只用来触发运行。必须用任务的 `RunNoWait`：按名称触发的 `Client.RunNoWait` 不会把重复入队转换为 `IdempotencyCollisionError`。
- **客户端**：`hatchetqueue.NewClient()` 读取 `HATCHET_CLIENT_*` 环境变量。SDK 在 token 缺失或格式错误时会 panic，`NewClient` 把它转为 error。
- **开关**：未设置 `SNAPSHOT_STORAGE` 时快照关闭，server 不需要 Hatchet。设置后 server 还需要 `HATCHET_CLIENT_TOKEN` 和 `SNAPSHOT_URL_SECRET`，缺少即启动失败；Cloud 不会退回开源版的 Redis 队列。
- **抓取次数**：未设置 `SNAPSHOT_MAX_ATTEMPTS_PER_DAY` 时，Cloud 默认每个用户每天 1000 次（失败的抓取不占存储，需要单独限制）；显式设置的值优先，`0` 表示不限制。
- **配额**：Flexprice feature `feat-max-snapshot-storage-mb`，见上表。没有该 feature 的套餐没有快照。
- **部署**：
  - `cmd/fetcher` 的镜像是 `tabslate-cloud-fetcher`（Dockerfile 的 `fetcher` stage，Debian + monolith）。它与 API 使用同一个数据库、MeiliSearch、`HATCHET_CLIENT_TOKEN` 和 `SNAPSHOT_*` 变量，另需 `REDIS_URL`（结果经 Redis pub/sub 推送给 API 的 SSE 客户端，缺少时启动失败）、`SNAPSHOT_BROWSER_URL` 和 `SNAPSHOT_BROWSER_TOKEN`。
  - 存储使用 S3 或兼容 S3 的服务，由 API 和所有 fetcher 共享。
  - obscura 使用 TabSlate-server `docker-compose.yml` 中固定的镜像版本和参数，只放在能访问互联网、但访问不到 API、Redis 和数据库的网络中，并设置 CDP token。
  - fetcher 和 obscura 可以分别扩容；每个 fetcher 同时运行 `SNAPSHOT_WORKER_CONCURRENCY`（默认 4）个任务。
- **Go 版本**：Hatchet SDK `v0.110.8` 要求 Go 1.26.7，所以本仓库 `go.mod` 是 `go 1.26.7`，Dockerfile 使用 `golang:1.26-alpine`；TabSlate-server 仍是 Go 1.25。

---
```

Replace:

```markdown
| `FLEXPRICE_PLAN_PERIOD_PREMIUM` | | Premium 套餐计费周期 |
| `FLEXPRICE_DEFAULT_CURRENCY` | | 创建订阅时的货币，默认 `USD` |
| `FLEXPRICE_WEBHOOK_SECRET` | | Svix Webhook 签名密钥（Dashboard → Webhooks → Signing Secret）；为空则跳过签名验证 |

继承自 `TabSlate-server`：`DATABASE_URL`、`JWT_SECRET`、`PORT`、`GIN_MODE`，以及 Prosopo（`PROSOPO_SECRET`）和邮件（`MAIL_PROVIDER`、`SMTP_*`、`RESEND_*`）等环境变量。完整列表见 `TabSlate-server` 的 CLAUDE.md。
```

with:

```markdown
| `FLEXPRICE_PLAN_PERIOD_PREMIUM` | | Premium 套餐计费周期 |
| `FLEXPRICE_DEFAULT_CURRENCY` | | 创建订阅时的货币，默认 `USD` |
| `FLEXPRICE_WEBHOOK_SECRET` | | Svix Webhook 签名密钥（Dashboard → Webhooks → Signing Secret）；为空则跳过签名验证 |
| `HATCHET_CLIENT_TOKEN` | 快照 | Hatchet API token（Hatchet 控制台 → Settings → API Tokens）；设置了 `SNAPSHOT_STORAGE` 时必填，见「网页快照」 |

继承自 `TabSlate-server`：`DATABASE_URL`、`JWT_SECRET`、`PORT`、`GIN_MODE`，以及 Prosopo（`PROSOPO_SECRET`）和邮件（`MAIL_PROVIDER`、`SMTP_*`、`RESEND_*`）等环境变量。完整列表见 `TabSlate-server` 的 CLAUDE.md。
```

Replace:

```markdown
- `FLEXPRICE_API_KEY` 禁止出现在日志、错误消息、panic 信息中
- HTTP client 错误日志只记录状态码和路径，不记录请求头（`x-api-key` 头含密钥）
- `FLEXPRICE_WEBHOOK_SECRET` 同样不得出现在日志中；签名验证失败时只 log "signature mismatch"，不透出密钥值

### 权限边界

- Cloud 仓库的代码只能通过 `billing.Provider` 接口影响业务逻辑
- Cloud 的 `main.go` 可直接操作数据库（传入 `*db.DB`），但仅用于 `db.Migrate` 和 `flexprice.New`；不得绕过 handler 层直接修改业务数据

---
```

with:

```markdown
- `FLEXPRICE_API_KEY` 禁止出现在日志、错误消息、panic 信息中
- HTTP client 错误日志只记录状态码和路径，不记录请求头（`x-api-key` 头含密钥）
- `FLEXPRICE_WEBHOOK_SECRET` 同样不得出现在日志中；签名验证失败时只 log "signature mismatch"，不透出密钥值
- `HATCHET_CLIENT_TOKEN` 同样不得出现在日志中；`hatchetqueue.NewClient` 的错误信息不含 token

### 权限边界

- Cloud 仓库的代码只能通过 `billing.Provider` 和 `jobqueue.Queue` / `jobqueue.Worker` 接口影响业务逻辑
- Cloud 的 `main.go` 可直接操作数据库（传入 `*db.DB`），但仅用于 `db.Migrate`、`flexprice.New` 和 `app.RunFetcher`；不得绕过 handler 层直接修改业务数据

---
```

Replace:

```markdown
- **Webhook 签名格式**：Svix Standard Webhooks，头部为 `svix-id`、`svix-timestamp`、`svix-signature`；时间戳为 Unix 整数秒（区别于旧 Unibee 的 RFC3339）；多个签名空格分隔（key rotation 期间）
- **`CancelAtPeriodEnd` 类型**：Flexprice 中为 `bool`（区别于旧 Unibee 的 `int` 0/1）；`true` 映射为 `Status="canceled"` + `ExpiresAt=CurrentPeriodEnd.Unix()`
- **entitlement.* webhook**：payload 只含 `plan_id`，无 customer 信息；处理方式为 `cache.InvalidateAll()`（全清），下次请求重新拉取

---
```

with:

```markdown
- **Webhook 签名格式**：Svix Standard Webhooks，头部为 `svix-id`、`svix-timestamp`、`svix-signature`；时间戳为 Unix 整数秒（区别于旧 Unibee 的 RFC3339）；多个签名空格分隔（key rotation 期间）
- **`CancelAtPeriodEnd` 类型**：Flexprice 中为 `bool`（区别于旧 Unibee 的 `int` 0/1）；`true` 映射为 `Status="canceled"` + `ExpiresAt=CurrentPeriodEnd.Unix()`
- **entitlement.* webhook**：payload 只含 `plan_id`，无 customer 信息；处理方式为 `cache.InvalidateAll()`（全清），下次请求重新拉取
- **TabSlate-server 版本固定**：`ci.yml` 和 `docker-publish.yml` 用 `ref` 固定 TabSlate-server 的 commit，与 `go.mod` 的 replace 指令一起升级；该 commit 必须已推送到 GitHub，CI 才能检出

---
```

- [ ] **Step 3: Run the full verification**

```bash
GOTOOLCHAIN=local go build ./... && GOTOOLCHAIN=local go vet ./... \
  && GOTOOLCHAIN=local go test -count=1 ./... && GOTOOLCHAIN=local go test -race -count=1 ./...
gofmt -l $(git diff --name-only main -- '*.go')
head -3 go.mod
grep -c '^toolchain' go.mod
git status --short
```

Expected:
- Build, vet, and both test runs pass.
- `gofmt` lists only `cmd/server/main.go`, whose imports were out of order before this plan.
- `go.mod` says `go 1.26.7`, and the `toolchain` count is `0`.
- `git status` shows only `.env.example` and `CLAUDE.md`.

- [ ] **Step 4: Commit**

```bash
git add .env.example CLAUDE.md
git commit -m "docs: document web snapshots on TabSlate Cloud

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- .env.example CLAUDE.md
```

- [ ] **Step 5: Report**

Report to the user:
- the commits on `feat/web-snapshots` (`git log --oneline main..`);
- that nothing was pushed, and that pushes go in the spec's order: TabSlate-server first, then this branch. Cloud's CI pins the server commit from Task 4, which must be on GitHub first (Note 12);
- the decisions in Notes 1 to 9, especially the move to Go 1.26 and the newer shared dependencies;
- what a Cloud deployment still needs (Note 13 and `CLAUDE.md`):
  - `feat-max-snapshot-storage-mb` on the plans that should include snapshots;
  - a Hatchet tenant and `HATCHET_CLIENT_TOKEN`;
  - an S3 bucket and `SNAPSHOT_URL_SECRET`;
  - the `tabslate-cloud-fetcher` and obscura deployments.
