# Onboarding Checklist Implementation Plan (Sub-project E)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show new installs a six-step "Getting started" checklist at the top of the bookmark list. Each step starts a TabSlate feature or shows where it is, and checks itself off when the user does it. Progress is stored per device in IndexedDB, and the checklist writes no sample data.

**Architecture:**
- `lib/onboarding.ts` owns the IndexedDB record `kv["onboarding-v1"]`. Every write is one `idbUpdateKV` read-modify-write transaction, so the background and open new tab pages never overwrite each other's steps. It imports no stores, so the background can use it.
- **Background.** On a new install it creates the record and opens a new tab. It marks the search overlay step when it accepts a `REGISTER_SEARCH_OVERLAY_SESSION`.
- **New tab page, step marking.** The page marks the other steps where they happen: tab drops, Save window, a tab group's Save as collection, and imports. It derives "first bookmark" and "signed in" from its own stores.
- **New tab page, display.** `useOnboarding()` loads the record. It re-reads it when the page becomes visible and after this page's own writes, and drives the `OnboardingChecklist` card. The card sits in the page-frame prefix of `BookmarksContent`.
- **Step buttons** reuse existing entry points:
  - the `tabslate-open-import` event;
  - a new `tabslate-open-auth` event, handled by the sidebar;
  - router state that opens the tabs page with its "Save window" dialog;
  - the all-sites permission helpers, shared with Settings;
  - a 5-second highlight of the tabs rail and the sidebar's collections.

**Tech Stack:** TypeScript (strict), React 19, Zustand 5, react-router 7 (`HashRouter`), WXT 0.20, Bun test with happy-dom. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-21-onboarding-checklist-design.md`. This plan covers all of it.

## Global Constraints

- **Repository, branch, and base.**
  - All tasks are in `/Users/lieutenant/Documents/github/TabSlate`, on a new branch `feat/onboarding-checklist`.
  - The plan quotes the code at commit `547d509`, the end of the dashboard redesign on `codex/dashboard-content-and-interaction`. If `git merge-base --is-ancestor 547d509 main` succeeds, create the branch from `main`. Otherwise create it from `codex/dashboard-content-and-interaction`.
  - Other sessions use this checkout. Before Task 1, run `git branch --show-current` and `git status --short`. If the tree has changes you did not make, stop and ask the user.
  - Do not push, open pull requests, merge, or use git worktrees.
  - The Replace blocks quote the code at `547d509`. If an old block differs slightly from the file, make the same change to the code as it is now, and keep the tests as written. This can happen when C2-4 or C2-5 landed first; they also change `settings-dialog.tsx`, `background.ts`, the locale files, `CLAUDE.md`, and `ARCHITECTURE.md`.
- **Commits.**
  - Other sessions use this checkout, so stage files by path: `git add <paths>`, then `git commit -m "…" -- <paths>`. Never `git add -A` or `git add .`.
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Secrets.** The checkout has a `.env` file with real values. Never print, copy, or stage it.
- **Code rules (CLAUDE.md).**
  - Strict TypeScript without `any`. Avoid `as` and `!`. Use braces on every `if`, and `interface` for object shapes.
  - Use named exports for components, and name event handlers `handle…`.
  - Use fine-grained Zustand selectors. A selector returns raw data or a primitive, never a new array or object.
  - `lib/onboarding.ts`, `lib/browser/site-access.ts`, and `lib/auth-dialog-events.ts` import no stores.
  - Every new string goes through `useTranslation`, into both `public/_locales/en/messages.json` and `public/_locales/zh_CN/messages.json`, with `[component]_[description]` keys.
- **Tests.** The test files type-check with `bun run compile`, as every file in the repository does. Each task runs its own tests with `bun test <files>` and the type check with `bun run compile`. Task 9 runs `bun test`, `bun run compile`, `bun run build`, and `bun run build:firefox`.
- **Spec values, copied exactly:**
  - "On `chrome.runtime.onInstalled` with `reason === "install"`, the background creates the onboarding record (section 4) and opens a new tab, which shows the TabSlate new tab page. … Failures to open the tab are ignored."
  - "Updates never create the record, so existing users do not see the checklist."
  - "Anyone can show the checklist again from Settings → General → 'Show the getting started guide'. This creates the record if it is missing … and makes the checklist visible; completed steps stay checked."
  - "**Placement.** At the top of the main bookmark list (`/`, `BookmarksContent`), above the collections, scrolling with the list. Other routes do not show it."
  - "**Header.** 'Get started with TabSlate', the progress ('2/6'), a collapse control, and a close button (✕)."
  - "**Collapsing.** Clicking the header collapses the card to one line, 'Get started 2/6'. The collapsed state is remembered."
  - "**Closing.** ✕ hides the checklist without asking."
  - "**All done.** When all six steps are checked, the card shows 'You're all set' with a close button. On the next new tab the checklist no longer appears."
  - "Each step is a row with a check state, a title, a one-line explanation, and an action button where the step has one. Completed steps keep their row with the check and without the button."
  - The steps, in order, with their IDs: Save your first bookmark (`save_bookmark`); Drag a tab into a collection (`drag_tab`); Save a whole window (`save_window`); Turn on the search overlay (`search_overlay`); Import your bookmarks (`import`); Sign up to sync (`sign_in`).
  - "Steps stay checked once complete, even if the condition stops holding (for example after deleting every bookmark)."
  - The state type: `interface OnboardingState { version: 1; visible: boolean; collapsed: boolean; completed: Partial<Record<OnboardingStepId, number>>; // Unix ms }`.
  - "Each write is a read-modify-write in one IndexedDB transaction, so the background and an open new tab cannot overwrite each other's steps." "A missing record means no checklist." "The record is per device and is not synced. Logout clears IndexedDB, and with it the checklist."
  - "The request must run inside the click handler before any `await`, as Firefox requires."
  - Analytics: "`onboarding_step_completed` (with the step ID), `onboarding_dismissed` (with the number of completed steps), and `onboarding_completed`. Firefox builds send nothing, as today. No bookmark data is included."
  - Error handling: "IndexedDB errors hide the checklist and never block the page or the actions that mark steps." "A denied permission request leaves the search overlay step unchecked, and the 'Allow' button stays." "Marking a step never throws into the action that triggered it."
  - Accessibility: "The card is a `section` with a heading; the steps are a list. Completed steps expose 'Completed' to screen readers, and every button has a specific label." "The collapse control uses `aria-expanded`." "The highlight in 'Show me' is visual only; the tip text is also announced through `role="status"`."

## Notes on the Spec

1. **The import step.** Since D, `importFromPlan` resolves to `{ ok: true, … }` or `{ ok: false, error }` instead of `true`. The import step completes when `commitResult.ok` is true.
2. **"Show me" and the redesigned tabs rail.** The dashboard redesign changed the rail. It is hidden below 768 px, a collapsed strip from 768 px, and can only expand at 1200 px and wider (`useRightPanelLayout`). The spec's "lg and up" described the old layout. So "Show me" highlights at 1200 px and wider, and the rail expands if it was collapsed. Below that width, "Show me" opens `/tabs`.
3. **The list file moved.** `components/dashboard/content.tsx` is now `components/dashboard/content/index.tsx`. The checklist goes into the page frame's `prefix`, above the homepage ad. The prefix scrolls with the list, and the virtualizer already measures it.
4. **Which drops count.** The drag step completes when a tab or a tab group is dropped on a collection and at least one bookmark is saved. That is a drop whose intent is `save-tabs` and whose result has `appliedCount > 0`. Drops that only find duplicates do not count.
5. **"Successful" window and group saves.** The step completes when the Save dialog's save goes through, meaning the result is not `targetUnavailable`. It completes even when every tab was a duplicate, because the user did save the window.
6. **Reopening from Settings** expands the card (`collapsed: false`), closes Settings, and goes to the bookmark list, where the checklist is.
7. **"On the next new tab the checklist no longer appears."** The first read in a page session that finds every step complete hides the record. A card that finishes while the page is open shows "You're all set" until the user closes it or opens another new tab.
8. **`tabslate-open-auth`** gets a small helper module, `lib/auth-dialog-events.ts`, modeled on `lib/bookmark-dialog-events.ts`.
9. **The search overlay switch in Settings** gains an `aria-label`; it had none. The tests use it.
10. **The highlight** is a ring that pulses; with reduced motion it is a steady ring. It lasts `ONBOARDING_HIGHLIGHT_MS = 5000`.
11. **Analytics properties** are named `step` and `completedSteps`.
12. **Unbound search shortcut.** Chromium builds open `chrome://extensions/shortcuts`. Firefox builds point to about:addons → the gear icon → "Manage Extension Shortcuts". The manual check in Task 9 covers Chrome and Firefox.

## How This Plan Was Checked

Nothing in this plan has been run, compiled, or applied. The code was written against the files at `547d509`. A read-only script confirmed that the old text of every Replace block appears in the current file, or in text that an earlier task of this plan adds. Expect small fixes during execution.

## File Structure

New:
- `lib/onboarding.ts`: the record type, the step IDs, the read and write helpers, `hasAnyBookmark()`, and the change event.
- `lib/browser/site-access.ts`: `hasAllSitesAccess()`, `requestAllSitesAccess()`, `removeAllSitesAccess()`, and `subscribeToSiteAccessChanges()`.
- `lib/auth-dialog-events.ts`: `openAuthDialog({ mode })` and the `tabslate-open-auth` event.
- `lib/tabs-route-state.ts`: router state that asks the tabs page to open "Save window".
- `hooks/use-onboarding.ts`: the new tab page's view of the record, and the derived steps.
- `hooks/use-onboarding-highlight.ts`: the "Show me" event, its five-second hook, and the highlight class.
- `components/dashboard/onboarding/onboarding-checklist.tsx`: the card and its step rows.
- `components/dashboard/onboarding/step-actions.tsx`: each step's button or instructions.
- Tests:
  - `test/onboarding-state.test.ts`, `test/site-access.test.ts`, `test/settings-general.test.tsx`, `test/onboarding-background.test.ts`, `test/onboarding-step-triggers.test.tsx`;
  - `test/onboarding-checklist.test.tsx`, `test/onboarding-actions.test.tsx`, `test/onboarding-targets.test.tsx`, `test/settings-onboarding.test.tsx`, `test/onboarding-i18n.test.ts`.

Modified:
- `lib/browser/commands.ts` (`findSearchShortcut`), `test/browser-commands.test.ts`.
- `entrypoints/background.ts`.
- `components/dashboard/settings-dialog.tsx`, `components/dashboard/import-dialog.tsx`, `components/dashboard/tabs-dnd-provider.tsx`, `components/dashboard/tabs-panel/index.tsx`, `components/dashboard/tabs-panel/group-card.tsx`, `components/dashboard/content/index.tsx`, `components/dashboard/tabs-rail.tsx`, `components/dashboard/layout/responsive-tabs-rail.tsx`, `components/dashboard/sidebar/index.tsx`.
- Both `messages.json`, `CLAUDE.md`, `ARCHITECTURE.md`.

## Prerequisites

```bash
cd /Users/lieutenant/Documents/github/TabSlate
git branch --show-current
git status --short
if git merge-base --is-ancestor 547d509 main; then git switch -c feat/onboarding-checklist main; else git switch -c feat/onboarding-checklist codex/dashboard-content-and-interaction; fi
bun install
bun test
```

Expected: `bun test` passes before any change. If it does not, stop and report the failures to the user.

---

### Task 1: The onboarding record

**Files:**
- Create: `lib/onboarding.ts`
- Test: `test/onboarding-state.test.ts`

**Interfaces:**
- Consumes: `idbGet`, `idbUpdateKV`, `idbCount` from `lib/idb.ts` (`idbUpdateKV(key, decode, update)` runs one read-modify-write transaction on `kv`; an update that returns `undefined` deletes the key); `analytics.track(name, properties?)` from `lib/analytics.ts`.
- Produces:
  - `ONBOARDING_KV_KEY = "onboarding-v1"`, `ONBOARDING_CHANGED_EVENT = "tabslate-onboarding-changed"`;
  - `ONBOARDING_STEP_IDS` (the six IDs in order), `type OnboardingStepId`, `interface OnboardingState`;
  - `decodeOnboardingState(value: unknown): OnboardingState | undefined`, `countCompletedSteps(state): number`, `isOnboardingComplete(state): boolean`;
  - `readOnboardingState(): Promise<OnboardingState | null>`, which never throws;
  - `showOnboarding(): Promise<void>`, `hideOnboarding(): Promise<void>`, `setOnboardingCollapsed(collapsed: boolean): Promise<void>`;
  - `markOnboardingStep(step, now?): Promise<boolean>`, which never throws and resolves true when the call completed the step;
  - `hasAnyBookmark(): Promise<boolean>`.
  - Page writes dispatch `ONBOARDING_CHANGED_EVENT` on `window`; the background has no `window` and skips it.

- [ ] **Step 1: Write the failing test**

Create `test/onboarding-state.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import type { OnboardingState } from "@/lib/onboarding";

const replacer = createModuleReplacer();
const KEY = "onboarding-v1";
const kv = new Map<string, unknown>();
const counts = new Map<string, number>();
const events: Array<{ name: string; properties?: object }> = [];
let failReads = false;
let failWrites = false;
let onboarding: typeof import("@/lib/onboarding");

function record(completed: OnboardingState["completed"] = {}, overrides: Partial<OnboardingState> = {}): OnboardingState {
  return { version: 1, visible: true, collapsed: false, completed, ...overrides };
}

beforeAll(async () => {
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbGet: async (_store: string, key: string) => {
      if (failReads) {
        throw new Error("IndexedDB unavailable");
      }
      return kv.has(key) ? { key, value: structuredClone(kv.get(key)) } : undefined;
    },
    idbUpdateKV: async (
      key: string,
      decode: (value: unknown) => object | undefined,
      update: (current: object | undefined) => object | undefined,
    ) => {
      if (failWrites) {
        throw new Error("IndexedDB unavailable");
      }
      const next = update(kv.has(key) ? decode(kv.get(key)) : undefined);
      if (next) {
        kv.set(key, structuredClone(next));
      } else {
        kv.delete(key);
      }
    },
    idbCount: async (store: string) => counts.get(store) ?? 0,
  });
  const realAnalytics = await importFresh<typeof import("@/lib/analytics")>("lib/analytics.ts");
  await replacer.replace("@/lib/analytics", {
    ...realAnalytics,
    analytics: {
      init: async () => {},
      track: (name: string, properties?: object) => {
        events.push({ name, properties });
      },
    },
  });
  onboarding = await importFresh<typeof import("@/lib/onboarding")>("lib/onboarding.ts");
});

afterAll(() => {
  replacer.restore();
});

beforeEach(() => {
  kv.clear();
  counts.clear();
  events.length = 0;
  failReads = false;
  failWrites = false;
});

describe("the onboarding record", () => {
  test("a missing record means no checklist", async () => {
    expect(await onboarding.readOnboardingState()).toBeNull();
  });

  test("an unreadable record means no checklist", async () => {
    kv.set(KEY, record());
    failReads = true;
    expect(await onboarding.readOnboardingState()).toBeNull();
  });

  test("showing creates a visible, expanded record without steps", async () => {
    await onboarding.showOnboarding();
    expect(await onboarding.readOnboardingState()).toEqual(record());
  });

  test("showing again keeps completed steps and expands the card", async () => {
    kv.set(KEY, record({ import: 5 }, { visible: false, collapsed: true }));
    await onboarding.showOnboarding();
    expect(await onboarding.readOnboardingState()).toEqual(record({ import: 5 }));
  });

  test("hiding and collapsing change only their own field", async () => {
    kv.set(KEY, record({ drag_tab: 7 }));
    await onboarding.setOnboardingCollapsed(true);
    expect(await onboarding.readOnboardingState()).toEqual(record({ drag_tab: 7 }, { collapsed: true }));
    await onboarding.hideOnboarding();
    expect(await onboarding.readOnboardingState()).toEqual(record({ drag_tab: 7 }, { collapsed: true, visible: false }));
  });

  test("hiding and collapsing leave a missing record missing", async () => {
    await onboarding.hideOnboarding();
    await onboarding.setOnboardingCollapsed(true);
    expect(kv.has(KEY)).toBe(false);
  });

  test("unknown steps, invalid times, and other versions are ignored", () => {
    expect(onboarding.decodeOnboardingState({
      version: 1,
      visible: true,
      collapsed: "yes",
      completed: { import: 3, drag_tab: "soon", tour: 4 },
    })).toEqual(record({ import: 3 }));
    expect(onboarding.decodeOnboardingState({ version: 2, visible: true })).toBeUndefined();
    expect(onboarding.decodeOnboardingState(null)).toBeUndefined();
  });

  test("writes from a page tell the checklist to re-read the record", async () => {
    const original: unknown = Reflect.get(globalThis, "window");
    const target = new EventTarget();
    let changes = 0;
    target.addEventListener(onboarding.ONBOARDING_CHANGED_EVENT, () => {
      changes += 1;
    });
    Reflect.set(globalThis, "window", target);
    try {
      await onboarding.showOnboarding();
      await onboarding.markOnboardingStep("import");
      await onboarding.markOnboardingStep("import");
      expect(changes).toBe(2);
    } finally {
      if (original === undefined) {
        Reflect.deleteProperty(globalThis, "window");
      } else {
        Reflect.set(globalThis, "window", original);
      }
    }
  });
});

describe("marking steps", () => {
  test("records the first completion time and keeps it", async () => {
    await onboarding.showOnboarding();
    expect(await onboarding.markOnboardingStep("drag_tab", 100)).toBe(true);
    expect(await onboarding.markOnboardingStep("drag_tab", 200)).toBe(false);
    expect((await onboarding.readOnboardingState())?.completed).toEqual({ drag_tab: 100 });
  });

  test("is a no-op without a record", async () => {
    expect(await onboarding.markOnboardingStep("import")).toBe(false);
    expect(kv.has(KEY)).toBe(false);
    expect(events).toEqual([]);
  });

  test("steps stay checked while the checklist is hidden and after it is shown again", async () => {
    await onboarding.showOnboarding();
    await onboarding.hideOnboarding();
    await onboarding.markOnboardingStep("save_window", 9);
    await onboarding.showOnboarding();
    expect((await onboarding.readOnboardingState())?.completed).toEqual({ save_window: 9 });
  });

  test("reports each new step, and the last step completes the checklist", async () => {
    kv.set(KEY, record({ save_bookmark: 1, drag_tab: 1, save_window: 1, search_overlay: 1, import: 1 }));
    await onboarding.markOnboardingStep("sign_in");
    await onboarding.markOnboardingStep("sign_in");
    expect(events).toEqual([
      { name: "onboarding_step_completed", properties: { step: "sign_in" } },
      { name: "onboarding_completed", properties: undefined },
    ]);
    const state = await onboarding.readOnboardingState();
    expect(state && onboarding.countCompletedSteps(state)).toBe(6);
    expect(state && onboarding.isOnboardingComplete(state)).toBe(true);
  });

  test("never throws into the action that triggered it", async () => {
    await onboarding.showOnboarding();
    failWrites = true;
    expect(await onboarding.markOnboardingStep("import")).toBe(false);
    expect(events).toEqual([]);
  });
});

describe("library contents", () => {
  test("archived and trashed bookmarks count as bookmarks", async () => {
    expect(await onboarding.hasAnyBookmark()).toBe(false);
    counts.set("trashed-bookmarks", 1);
    expect(await onboarding.hasAnyBookmark()).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/onboarding-state.test.ts`
Expected: FAIL. Bun cannot find the module `lib/onboarding.ts`.

- [ ] **Step 3: Write the module**

Create `lib/onboarding.ts`:

```ts
import { analytics } from "@/lib/analytics";
import { idbCount, idbGet, idbUpdateKV } from "@/lib/idb";

/** The per-device checklist record in IndexedDB `kv`. Never synced; logout clears it with the database. */
export const ONBOARDING_KV_KEY = "onboarding-v1";

/** Fired on `window` after this page writes the record, so the checklist re-reads it. */
export const ONBOARDING_CHANGED_EVENT = "tabslate-onboarding-changed";

export const ONBOARDING_STEP_IDS = [
  "save_bookmark",
  "drag_tab",
  "save_window",
  "search_overlay",
  "import",
  "sign_in",
] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEP_IDS)[number];

export interface OnboardingState {
  version: 1;
  visible: boolean;
  collapsed: boolean;
  /** When each step was first completed, in Unix ms. Completed steps stay completed. */
  completed: Partial<Record<OnboardingStepId, number>>;
}

interface KvRecord {
  key: string;
  value: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads a stored record; fields this version does not recognize are dropped. */
export function decodeOnboardingState(value: unknown): OnboardingState | undefined {
  if (!isRecord(value) || value.version !== 1) {
    return undefined;
  }
  const stored = isRecord(value.completed) ? value.completed : {};
  const completed: Partial<Record<OnboardingStepId, number>> = {};
  for (const step of ONBOARDING_STEP_IDS) {
    const completedAt = stored[step];
    if (typeof completedAt === "number" && Number.isFinite(completedAt)) {
      completed[step] = completedAt;
    }
  }
  return { version: 1, visible: value.visible === true, collapsed: value.collapsed === true, completed };
}

export function countCompletedSteps(state: OnboardingState): number {
  return ONBOARDING_STEP_IDS.filter((step) => state.completed[step] !== undefined).length;
}

export function isOnboardingComplete(state: OnboardingState): boolean {
  return countCompletedSteps(state) === ONBOARDING_STEP_IDS.length;
}

function notifyOnboardingChanged(): void {
  // The background service worker has no window and no checklist to refresh.
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new Event(ONBOARDING_CHANGED_EVENT));
}

/** The record, or null when there is none or IndexedDB fails: either way, no checklist. */
export async function readOnboardingState(): Promise<OnboardingState | null> {
  try {
    const record = await idbGet<KvRecord>("kv", ONBOARDING_KV_KEY);
    return decodeOnboardingState(record?.value) ?? null;
  } catch {
    return null;
  }
}

function updateOnboardingState(
  update: (current: OnboardingState | undefined) => OnboardingState | undefined,
): Promise<void> {
  return idbUpdateKV<OnboardingState>(ONBOARDING_KV_KEY, decodeOnboardingState, update);
}

/**
 * Creates the record when it is missing and shows the checklist expanded.
 * Completed steps stay checked. Used on install and from Settings.
 */
export async function showOnboarding(): Promise<void> {
  await updateOnboardingState((current) => ({
    version: 1,
    visible: true,
    collapsed: false,
    completed: current?.completed ?? {},
  }));
  notifyOnboardingChanged();
}

/** Hides the checklist; a missing record stays missing. */
export async function hideOnboarding(): Promise<void> {
  await updateOnboardingState((current) => current && { ...current, visible: false });
  notifyOnboardingChanged();
}

export async function setOnboardingCollapsed(collapsed: boolean): Promise<void> {
  await updateOnboardingState((current) => current && { ...current, collapsed });
  notifyOnboardingChanged();
}

/**
 * Marks a step complete the first time it happens. A no-op without a record
 * and for a step that is already complete. Never throws: steps are marked from
 * user actions that must not fail because of onboarding. Resolves true when
 * this call completed the step.
 */
export async function markOnboardingStep(step: OnboardingStepId, now: number = Date.now()): Promise<boolean> {
  const outcome = { completed: false, finished: false };
  try {
    await updateOnboardingState((current) => {
      if (!current || current.completed[step] !== undefined) {
        return current;
      }
      const next: OnboardingState = { ...current, completed: { ...current.completed, [step]: now } };
      outcome.completed = true;
      outcome.finished = isOnboardingComplete(next);
      return next;
    });
  } catch {
    return false;
  }
  if (!outcome.completed) {
    return false;
  }
  analytics.track("onboarding_step_completed", { step });
  if (outcome.finished) {
    analytics.track("onboarding_completed");
  }
  notifyOnboardingChanged();
  return true;
}

/** Whether the library holds any bookmark: active, archived, or trashed. */
export async function hasAnyBookmark(): Promise<boolean> {
  const counts = await Promise.all([
    idbCount("bookmarks"),
    idbCount("archived-bookmarks"),
    idbCount("trashed-bookmarks"),
  ]);
  return counts.some((count) => count > 0);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test test/onboarding-state.test.ts`
Expected: PASS, 14 tests.

- [ ] **Step 5: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add lib/onboarding.ts test/onboarding-state.test.ts
git commit -m "feat(onboarding): add the per-device checklist record

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/onboarding.ts test/onboarding-state.test.ts
```

---

### Task 2: Shared site-access and shortcut helpers

**Files:**
- Create: `lib/browser/site-access.ts`
- Modify: `lib/browser/commands.ts`, `components/dashboard/settings-dialog.tsx`
- Test: `test/site-access.test.ts`, `test/browser-commands.test.ts`, `test/settings-general.test.tsx` (new)

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:
  - `hasAllSitesAccess(): Promise<boolean>`: false when the browser cannot answer;
  - `requestAllSitesAccess(): Promise<boolean>`: issues `chrome.permissions.request({ origins: ["<all_urls>"] })` synchronously, so call it inside a click handler before any `await`; resolves false when refused or rejected;
  - `removeAllSitesAccess(): Promise<boolean>`;
  - `subscribeToSiteAccessChanges(listener: () => void): () => void`;
  - `findSearchShortcut(commands: readonly chrome.commands.Command[]): string`: the keys bound to `open-search`, or `""`.
  - The Settings switch for the search overlay has `aria-label={t("settings_generalOverlayTitle")}`.

- [ ] **Step 1: Write the failing tests**

Create `test/site-access.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";

const originalChrome = Reflect.get(globalThis, "chrome");
const requests: chrome.permissions.Permissions[] = [];
const removals: chrome.permissions.Permissions[] = [];
const added = new Set<() => void>();
const removed = new Set<() => void>();
let granted = false;
let containsFails = false;
let requestRejects = false;
let siteAccess: typeof import("@/lib/browser/site-access");

const chromeStub = {
  permissions: {
    contains: async (permissions: chrome.permissions.Permissions) => {
      if (containsFails) {
        throw new Error("The browser cannot answer");
      }
      return granted && permissions.origins?.includes("<all_urls>") === true;
    },
    request: (permissions: chrome.permissions.Permissions) => {
      requests.push(permissions);
      if (requestRejects) {
        return Promise.reject(new Error("permissions.request may only be called from a user input handler"));
      }
      granted = true;
      return Promise.resolve(true);
    },
    remove: async (permissions: chrome.permissions.Permissions) => {
      removals.push(permissions);
      granted = false;
      return true;
    },
    onAdded: { addListener: (listener: () => void) => added.add(listener), removeListener: (listener: () => void) => added.delete(listener) },
    onRemoved: { addListener: (listener: () => void) => removed.add(listener), removeListener: (listener: () => void) => removed.delete(listener) },
  },
};

beforeAll(async () => {
  Reflect.set(globalThis, "chrome", chromeStub);
  siteAccess = await importFresh<typeof import("@/lib/browser/site-access")>("lib/browser/site-access.ts");
});

afterAll(() => {
  Reflect.set(globalThis, "chrome", originalChrome);
});

beforeEach(() => {
  Reflect.set(globalThis, "chrome", chromeStub);
  requests.length = 0;
  removals.length = 0;
  granted = false;
  containsFails = false;
  requestRejects = false;
});

describe("all-sites access", () => {
  test("asks for every site, issuing the request before the caller awaits", async () => {
    const answer = siteAccess.requestAllSitesAccess();
    expect(requests).toEqual([{ origins: ["<all_urls>"] }]);
    expect(await answer).toBe(true);
    expect(await siteAccess.hasAllSitesAccess()).toBe(true);
  });

  test("a request the browser rejects, as Firefox does outside a click, resolves false", async () => {
    requestRejects = true;
    expect(await siteAccess.requestAllSitesAccess()).toBe(false);
    expect(await siteAccess.hasAllSitesAccess()).toBe(false);
  });

  test("reports no access when the browser cannot answer", async () => {
    containsFails = true;
    expect(await siteAccess.hasAllSitesAccess()).toBe(false);
  });

  test("gives the permission back", async () => {
    granted = true;
    expect(await siteAccess.removeAllSitesAccess()).toBe(true);
    expect(removals).toEqual([{ origins: ["<all_urls>"] }]);
    expect(await siteAccess.hasAllSitesAccess()).toBe(false);
  });

  test("follows permission changes until unsubscribed", () => {
    let calls = 0;
    const unsubscribe = siteAccess.subscribeToSiteAccessChanges(() => {
      calls += 1;
    });
    for (const listener of [...added, ...removed]) {
      listener();
    }
    expect(calls).toBe(2);
    unsubscribe();
    expect(added.size + removed.size).toBe(0);
  });

  test("without the permissions API there is no access and nothing to ask", async () => {
    Reflect.set(globalThis, "chrome", {});
    expect(await siteAccess.hasAllSitesAccess()).toBe(false);
    expect(await siteAccess.requestAllSitesAccess()).toBe(false);
    expect(await siteAccess.removeAllSitesAccess()).toBe(false);
    expect(typeof siteAccess.subscribeToSiteAccessChanges(() => {})).toBe("function");
  });
});
```

In `test/browser-commands.test.ts`, replace:

```ts
const { findSaveShortcut } = await importFresh<typeof import("@/lib/browser/commands")>("lib/browser/commands.ts");
```

with:

```ts
const { findSaveShortcut, findSearchShortcut } = await importFresh<typeof import("@/lib/browser/commands")>("lib/browser/commands.ts");
```

Then append to the end of `test/browser-commands.test.ts`:

```ts

describe("findSearchShortcut", () => {
  test("returns the keys bound to the search overlay", () => {
    expect(findSearchShortcut([
      { name: "_execute_action", shortcut: "Ctrl+Shift+S" },
      { name: "open-search", shortcut: "Ctrl+Shift+K" },
    ])).toBe("Ctrl+Shift+K");
  });
  test("returns an empty string when the binding was removed or the command is missing", () => {
    expect(findSearchShortcut([{ name: "open-search", shortcut: "" }])).toBe("");
    expect(findSearchShortcut([])).toBe("");
  });
});
```

Create `test/settings-general.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const requests: chrome.permissions.Permissions[] = [];
const removals: chrome.permissions.Permissions[] = [];
const event = { addListener: () => {}, removeListener: () => {} };
let granted = false;
let app: AppModules;
let view: RenderResult | null = null;
let SettingsDialog: typeof import("@/components/dashboard/settings-dialog").SettingsDialog;

beforeAll(async () => {
  setupDom();
  Reflect.set(globalThis, "chrome", {
    permissions: {
      contains: async () => granted,
      request: (permissions: chrome.permissions.Permissions) => {
        requests.push(permissions);
        granted = true;
        return Promise.resolve(true);
      },
      remove: async (permissions: chrome.permissions.Permissions) => {
        removals.push(permissions);
        granted = false;
        return true;
      },
      onAdded: event,
      onRemoved: event,
    },
  });
  app = await installAppModules(replacer);
  await replacer.replace("@/lib/auth-storage-adapter", {
    authStorageAdapter: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  ({ SettingsDialog } = await import("@/components/dashboard/settings-dialog"));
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
  requests.length = 0;
  removals.length = 0;
  granted = false;
});

async function openSettings(): Promise<void> {
  view = render(app, createElement(MemoryRouter, null, createElement(SettingsDialog, { open: true, onOpenChange: () => {} })));
  await wait(0);
}

describe("the search overlay switch", () => {
  test("asks for all sites inside the click, then gives the permission back", async () => {
    await openSettings();
    const overlaySwitch = getBySelector('[aria-label="settings_generalOverlayTitle"]');
    expect(overlaySwitch.getAttribute("data-state")).toBe("unchecked");
    click(overlaySwitch);
    expect(requests).toEqual([{ origins: ["<all_urls>"] }]);
    await wait(0);
    expect(overlaySwitch.getAttribute("data-state")).toBe("checked");
    click(overlaySwitch);
    await wait(0);
    expect(removals).toEqual([{ origins: ["<all_urls>"] }]);
    expect(overlaySwitch.getAttribute("data-state")).toBe("unchecked");
  });

  test("starts on when the permission is already granted", async () => {
    granted = true;
    await openSettings();
    expect(getBySelector('[aria-label="settings_generalOverlayTitle"]').getAttribute("data-state")).toBe("checked");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/site-access.test.ts test/browser-commands.test.ts test/settings-general.test.tsx`
Expected: FAIL. Bun cannot find `lib/browser/site-access.ts`. `findSearchShortcut` is not a function. `getBySelector` reports `No element matches [aria-label="settings_generalOverlayTitle"]`.

- [ ] **Step 3: Write the helpers**

Create `lib/browser/site-access.ts`:

```ts
/**
 * The optional all-sites permission. It lets the search overlay's content
 * script run on web pages. Settings and the onboarding checklist share these
 * helpers.
 */
function allSites(): chrome.permissions.Permissions {
  return { origins: ["<all_urls>"] };
}

function permissionsApi(): typeof chrome.permissions | undefined {
  return typeof chrome === "undefined" ? undefined : chrome.permissions;
}

/** Whether the permission is granted; false when the browser cannot answer. */
export async function hasAllSitesAccess(): Promise<boolean> {
  const permissions = permissionsApi();
  if (!permissions) {
    return false;
  }
  try {
    return await permissions.contains(allSites());
  } catch {
    return false;
  }
}

/**
 * Shows the browser's permission prompt. Firefox only accepts it while
 * handling user input, so call it synchronously from the event handler,
 * before any await. Resolves false when the user or the browser refuses.
 */
export function requestAllSitesAccess(): Promise<boolean> {
  const permissions = permissionsApi();
  if (!permissions) {
    return Promise.resolve(false);
  }
  return permissions.request(allSites()).catch(() => false);
}

export async function removeAllSitesAccess(): Promise<boolean> {
  const permissions = permissionsApi();
  if (!permissions) {
    return false;
  }
  try {
    return await permissions.remove(allSites());
  } catch {
    return false;
  }
}

/** Calls `listener` whenever permissions change, including in the browser's own settings. */
export function subscribeToSiteAccessChanges(listener: () => void): () => void {
  const permissions = permissionsApi();
  if (!permissions?.onAdded || !permissions.onRemoved) {
    return () => {};
  }
  permissions.onAdded.addListener(listener);
  permissions.onRemoved.addListener(listener);
  return () => {
    permissions.onAdded.removeListener(listener);
    permissions.onRemoved.removeListener(listener);
  };
}
```

Append to `lib/browser/commands.ts`:

```ts

/** The keys bound to the search overlay, or "" when none are set. */
export function findSearchShortcut(commands: readonly chrome.commands.Command[]): string {
  return commands.find((command) => command.name === "open-search")?.shortcut ?? "";
}
```

- [ ] **Step 4: Move the Settings switch onto the helpers**

In `components/dashboard/settings-dialog.tsx`, replace:

```tsx
import { usePreferenceSyncConsent } from "@/hooks/use-preference-sync-consent";
```

with:

```tsx
import { usePreferenceSyncConsent } from "@/hooks/use-preference-sync-consent";
import { hasAllSitesAccess, removeAllSitesAccess, requestAllSitesAccess } from "@/lib/browser/site-access";
```

Also in `components/dashboard/settings-dialog.tsx`, replace:

```tsx
  React.useEffect(() => {
    if (open && typeof chrome !== "undefined" && chrome.permissions) {
      chrome.permissions.contains({ origins: ["<all_urls>"] }).then(setSearchOverlayEnabled);
    }
  }, [open]);

  const handleToggleSearchOverlay = async (checked: boolean) => {
    if (typeof chrome === "undefined" || !chrome.permissions) return;

    if (checked) {
      const granted = await chrome.permissions.request({ origins: ["<all_urls>"] });
      setSearchOverlayEnabled(granted);
    } else {
      const removed = await chrome.permissions.remove({ origins: ["<all_urls>"] });
      if (removed) {
        setSearchOverlayEnabled(false);
      }
    }
  };
```

with:

```tsx
  React.useEffect(() => {
    if (open) {
      void hasAllSitesAccess().then(setSearchOverlayEnabled);
    }
  }, [open]);

  const handleToggleSearchOverlay = async (checked: boolean) => {
    if (checked) {
      // Firefox only accepts the request while handling the click, before any await.
      setSearchOverlayEnabled(await requestAllSitesAccess());
      return;
    }
    if (await removeAllSitesAccess()) {
      setSearchOverlayEnabled(false);
    }
  };
```

Also in `components/dashboard/settings-dialog.tsx`, replace:

```tsx
                  <Switch
                    checked={searchOverlayEnabled}
                    onCheckedChange={handleToggleSearchOverlay}
                  />
```

with:

```tsx
                  <Switch
                    checked={searchOverlayEnabled}
                    onCheckedChange={handleToggleSearchOverlay}
                    aria-label={t("settings_generalOverlayTitle")}
                  />
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `bun test test/site-access.test.ts test/browser-commands.test.ts test/settings-general.test.tsx`
Expected: PASS: 6 in `site-access`, 5 in `browser-commands`, 2 in `settings-general`.

- [ ] **Step 6: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add lib/browser/site-access.ts lib/browser/commands.ts components/dashboard/settings-dialog.tsx test/site-access.test.ts test/browser-commands.test.ts test/settings-general.test.tsx
git commit -m "refactor(settings): share the all-sites permission helpers and read the search shortcut

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/browser/site-access.ts lib/browser/commands.ts components/dashboard/settings-dialog.tsx test/site-access.test.ts test/browser-commands.test.ts test/settings-general.test.tsx
```

---

### Task 3: Install handling and the search overlay step in the background

**Files:**
- Modify: `entrypoints/background.ts`
- Test: `test/onboarding-background.test.ts`

**Interfaces:**
- Consumes: `showOnboarding()` and `markOnboardingStep("search_overlay")` from Task 1.
- Produces: on `reason === "install"`, the background runs `showOnboarding()` and then `chrome.tabs.create({})`. A failure in either is ignored, and the tab opens even when the record cannot be written. When `searchOverlaySessions.register(...)` accepts a session, the background calls `markOnboardingStep("search_overlay")`.

- [ ] **Step 1: Write the failing test**

Create `test/onboarding-background.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import type { ExtensionMessage } from "@/lib/messages";

type MessageListener = (
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
  respond: (response: object) => void,
) => boolean | void;

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const originalDefineBackground = Reflect.get(globalThis, "defineBackground");
const installedListeners: Array<(details: chrome.runtime.InstalledDetails) => void> = [];
const messageListeners: MessageListener[] = [];
const calls: string[] = [];
const createdTabs: chrome.tabs.CreateProperties[] = [];
const event = { addListener: () => {}, removeListener: () => {} };
let showFails = false;
let createFails = false;

beforeAll(async () => {
  const realOnboarding = await importFresh<typeof import("@/lib/onboarding")>("lib/onboarding.ts");
  await replacer.replace("@/lib/onboarding", {
    ...realOnboarding,
    showOnboarding: async () => {
      calls.push("show");
      if (showFails) {
        throw new Error("IndexedDB unavailable");
      }
    },
    markOnboardingStep: async (step: string) => {
      calls.push(`mark:${step}`);
      return true;
    },
  });
  const realAnalytics = await importFresh<typeof import("@/lib/analytics")>("lib/analytics.ts");
  await replacer.replace("@/lib/analytics", { ...realAnalytics, analytics: { init: async () => {}, track: () => {} } });
  const realSession = await importFresh<typeof import("@/lib/browser/storage-session")>("lib/browser/storage-session.ts");
  await replacer.replace("@/lib/browser/storage-session", { ...realSession, restrictSessionStorageToTrustedContexts: async () => {} });
  Reflect.set(globalThis, "chrome", {
    runtime: {
      getURL: (path: string) => `chrome-extension://test/${path}`,
      getManifest: () => ({ version: "1.0.0" }),
      onInstalled: { addListener: (listener: (details: chrome.runtime.InstalledDetails) => void) => { installedListeners.push(listener); } },
      onStartup: event,
      onMessage: { addListener: (listener: MessageListener) => { messageListeners.push(listener); }, removeListener: () => {} },
      sendMessage: async () => {},
    },
    permissions: { onAdded: event, onRemoved: event, contains: async () => false },
    scripting: {
      getRegisteredContentScripts: async () => [],
      registerContentScripts: async () => {},
      unregisterContentScripts: async () => {},
    },
    contextMenus: { removeAll: (callback: () => void) => callback(), create: () => {}, onClicked: event },
    commands: { onCommand: event },
    tabs: {
      create: async (properties: chrome.tabs.CreateProperties) => {
        calls.push("open-tab");
        createdTabs.push(properties);
        if (createFails) {
          throw new Error("No window to open the tab in");
        }
        return {};
      },
      query: async () => [],
      onCreated: event, onRemoved: event, onUpdated: event, onActivated: event, onMoved: event,
    },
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
  calls.length = 0;
  createdTabs.length = 0;
  showFails = false;
  createFails = false;
});

async function install(details: chrome.runtime.InstalledDetails): Promise<void> {
  for (const listener of installedListeners) {
    listener(details);
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function register(sender: chrome.runtime.MessageSender): object | undefined {
  let response: object | undefined;
  for (const listener of messageListeners) {
    listener({ type: "REGISTER_SEARCH_OVERLAY_SESSION", session: crypto.randomUUID() }, sender, (answer) => {
      response = answer;
    });
  }
  return response;
}

describe("installing", () => {
  test("a new install creates the record, then opens a new tab", async () => {
    await install({ reason: "install" });
    expect(calls).toEqual(["show", "open-tab"]);
    expect(createdTabs).toEqual([{}]);
  });

  test("an update does neither", async () => {
    await install({ reason: "update", previousVersion: "0.2.1" });
    expect(calls).toEqual([]);
  });

  test("the tab still opens when the record cannot be written", async () => {
    showFails = true;
    await install({ reason: "install" });
    expect(calls).toEqual(["show", "open-tab"]);
  });

  test("a tab that cannot open is ignored", async () => {
    createFails = true;
    await install({ reason: "install" });
    expect(calls).toEqual(["show", "open-tab"]);
  });
});

describe("the search overlay step", () => {
  test("is marked when a web page registers an overlay session", async () => {
    expect(register({ tab: { id: 5, index: 0, pinned: false, highlighted: true, windowId: 1, active: true, incognito: false, selected: true, discarded: false, autoDiscardable: true, groupId: -1, frozen: false }, url: "https://example.test/" })).toEqual({ ok: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toEqual(["mark:search_overlay"]);
  });

  test("is not marked for a session the background refuses", async () => {
    expect(register({ url: "https://example.test/" })).toEqual({ ok: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/onboarding-background.test.ts`
Expected: FAIL. The background does not call `showOnboarding`, `chrome.tabs.create`, or `markOnboardingStep`, so 4 of 6 tests fail. The update test and the refused-session test already pass.

- [ ] **Step 3: Handle installs and overlay registrations**

In `entrypoints/background.ts`, replace:

```ts
import { flashSaveBadge } from "@/lib/browser/action-badge";
```

with:

```ts
import { flashSaveBadge } from "@/lib/browser/action-badge";
import { markOnboardingStep, showOnboarding } from "@/lib/onboarding";
```

Also in `entrypoints/background.ts`, replace:

```ts
    if (details.reason === "update") {
      analytics.track("extension_updated", {
        version,
        previousVersion: details.previousVersion ?? "",
      });
    }
  });
  chrome.runtime.onStartup.addListener(syncContentScriptRegistration);
```

with:

```ts
    if (details.reason === "update") {
      analytics.track("extension_updated", {
        version,
        previousVersion: details.previousVersion ?? "",
      });
    }
  });
  // New installs get the getting started checklist; updates never do.
  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason !== "install") {
      return;
    }
    void (async () => {
      // The record comes first, so the new tab page opened next shows the checklist.
      try {
        await showOnboarding();
      } catch {
        // Without a record the page simply shows no checklist.
      }
      try {
        await chrome.tabs.create({});
      } catch {
        // The user opens a new tab themselves.
      }
    })();
  });
  chrome.runtime.onStartup.addListener(syncContentScriptRegistration);
```

Also in `entrypoints/background.ts`, replace:

```ts
    if (message.type === "REGISTER_SEARCH_OVERLAY_SESSION") {
      const registered = senderTabID !== null && isContentScriptSender(sender)
        ? searchOverlaySessions.register(message.session, senderTabID)
        : false;
      sendResponse({ ok: registered });
      return false;
    }
```

with:

```ts
    if (message.type === "REGISTER_SEARCH_OVERLAY_SESSION") {
      const registered = senderTabID !== null && isContentScriptSender(sender)
        ? searchOverlaySessions.register(message.session, senderTabID)
        : false;
      if (registered) {
        // The overlay is opening on a web page, which completes the checklist step.
        void markOnboardingStep("search_overlay");
      }
      sendResponse({ ok: registered });
      return false;
    }
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test test/onboarding-background.test.ts test/context-menu-save-ack.test.tsx test/search-overlay-session.test.ts`
Expected: PASS. The new file passes 6 tests, and the two existing background-related files still pass.

- [ ] **Step 5: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add entrypoints/background.ts test/onboarding-background.test.ts
git commit -m "feat(onboarding): start the checklist on install and mark the search overlay step

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- entrypoints/background.ts test/onboarding-background.test.ts
```

---

### Task 4: Mark steps where they happen in the new tab page

**Files:**
- Modify: `components/dashboard/tabs-dnd-provider.tsx`, `components/dashboard/tabs-panel/index.tsx`, `components/dashboard/tabs-panel/group-card.tsx`, `components/dashboard/import-dialog.tsx`
- Test: `test/onboarding-step-triggers.test.tsx`

**Interfaces:**
- Consumes: `markOnboardingStep(step)` from Task 1, which never throws.
- Produces: the marks below. Each call is `void markOnboardingStep(…)`, so the action never waits for onboarding.
  - `drag_tab`, after `executeDrop` returns for an allowed decision with intent `save-tabs` and `appliedCount > 0`;
  - `save_window`, after a successful `saveWindowAsCollection` (Tabs page) or `saveGroupAsCollection` (a tab group's menu), meaning the result has no `targetUnavailable`;
  - `import`, after `importFromPlan` resolves with `ok: true`.

- [ ] **Step 1: Write the failing test**

Create `test/onboarding-step-triggers.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, type ComponentProps } from "react";
import * as core from "@dnd-kit/core";
import { MemoryRouter } from "react-router-dom";
import type { BrowserTab } from "@/lib/chrome/tabs";
import type { BrowserTabGroup } from "@/lib/chrome/tab-groups";
import type { DragData, DropResult, DropSnapshot, DropTarget } from "@/lib/drag-and-drop/types";
import type { Bookmark } from "@/lib/types";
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
import { makeCollection, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const marked: string[] = [];
let app: AppModules;
let view: RenderResult | null = null;
let props: ComponentProps<typeof core.DndContext>;
let snapshot: DropSnapshot;
let execute: () => Promise<DropResult>;
let TabsDndProvider: typeof import("@/components/dashboard/tabs-dnd-provider").TabsDndProvider;
let TabsPanel: typeof import("@/components/dashboard/tabs-panel").TabsPanel;
let GroupCard: typeof import("@/components/dashboard/tabs-panel/group-card").GroupCard;
let ImportDialog: typeof import("@/components/dashboard/import-dialog").ImportDialog;
let useTabsStore: typeof import("@/store/tabs-store").useTabsStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;

const tab: BrowserTab = { id: 11, title: "Tab", url: "https://example.test", favIconUrl: "", windowId: 1, active: false, index: 0, groupId: 7 };
const group: BrowserTabGroup = { id: 7, title: "Group", color: "blue", collapsed: false, windowId: 1 };
const source: DragData = { type: "tab", tabId: 11, fromGroupId: 7, title: "Tab", url: "https://example.test", favIconUrl: "" };
const active: core.DragStartEvent["active"] = { id: "tab-11", data: { current: source }, rect: { current: { initial: null, translated: null } } };
const rect = { top: 0, left: 0, right: 100, bottom: 100, width: 100, height: 100 };
const CHROME_HTML = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
  <DT><H3>Bar</H3>
  <DL><p>
    <DT><A HREF="https://example.com/test">Test Bookmark</A>
  </DL><p>
</DL><p>`;

function over(id: string, target: DropTarget) {
  return { id, rect, disabled: false, data: { current: { target, surfaceKey: id, priority: "other" } } };
}

beforeAll(async () => {
  setupDom();
  Reflect.set(globalThis, "chrome", { commands: { getAll: async () => [] } });
  app = await installAppModules(replacer);
  const realOnboarding = await importFresh<typeof import("@/lib/onboarding")>("lib/onboarding.ts");
  await replacer.replace("@/lib/onboarding", {
    ...realOnboarding,
    markOnboardingStep: async (step: string) => {
      marked.push(step);
      return true;
    },
  });
  const tabs = await importFresh<typeof import("@/store/tabs-store")>("store/tabs-store.ts");
  tabs.useTabsStore.setState({ loadTabs: async () => {} });
  await replacer.replace("@/store/tabs-store", tabs);
  useTabsStore = tabs.useTabsStore;
  ({ usePlanStore } = await import("@/store/plan-store"));
  const originalContext = core.DndContext;
  await replacer.replace("@dnd-kit/core", {
    ...core,
    DndContext: (next: ComponentProps<typeof core.DndContext>) => {
      props = next;
      return createElement(originalContext, next);
    },
  });
  const executor = await import("@/lib/drag-and-drop/execute-drop");
  await replacer.replace("@/lib/drag-and-drop/execute-drop", {
    ...executor,
    readDropSnapshot: () => snapshot,
    executeDrop: () => execute(),
  });
  ({ TabsDndProvider } = await import("@/components/dashboard/tabs-dnd-provider"));
  ({ TabsPanel } = await import("@/components/dashboard/tabs-panel"));
  ({ GroupCard } = await import("@/components/dashboard/tabs-panel/group-card"));
  ({ ImportDialog } = await import("@/components/dashboard/import-dialog"));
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
  marked.length = 0;
  execute = async () => ({ status: "applied", appliedCount: 1, skippedCount: 0, bookmarkIds: [] });
  const workspaces = [makeWorkspace("home")];
  const collections = [makeCollection("reading", "home", { isDefault: true })];
  snapshot = {
    activeWorkspaceId: "home", workspaces, collections, bookmarks: new Map(), savedGroups: [], groupTabs: [],
    browserTabs: [tab], browserGroups: [group], selectedBookmarkIds: new Set(),
  };
  app.useWorkspaceStore.setState({ activeWorkspaceId: "home", workspaces, collections, tags: [] });
  app.useBookmarksStore.setState({
    bookmarks: new Map<string, Bookmark>(), selectedCollection: "all", selectedTags: [], searchQuery: "", filterType: "all",
    _archivedLoaded: true, _trashedLoaded: true, archivedBookmarks: [], trashedBookmarks: [],
  });
  usePlanStore.setState({
    limits: { max_bookmarks: -1, max_collections: -1, max_tags: -1, max_workspaces: -1, max_saved_groups: -1, trash_grace_days: 30 },
  });
  useTabsStore.setState({ openTabs: [], tabGroups: [], isLoading: false });
});

async function drop(target: ReturnType<typeof over>): Promise<void> {
  view = render(app, createElement(MemoryRouter, null, createElement(TabsDndProvider, null, createElement("div"))));
  act(() => {
    props.onDragStart?.({ active, activatorEvent: new PointerEvent("pointerdown") });
  });
  await act(async () => {
    props.onDragEnd?.({ active, over: target, activatorEvent: new PointerEvent("pointerup"), collisions: [], delta: { x: 0, y: 0 } });
  });
  await wait(0);
}

describe("dropping tabs", () => {
  test("saving dropped tabs into a collection completes the drag step", async () => {
    await drop(over("collection-reading", { kind: "collection", collectionId: "reading" }));
    expect(marked).toEqual(["drag_tab"]);
  });

  test("a drop that saves nothing leaves the step open", async () => {
    execute = async () => ({ status: "noop", appliedCount: 0, skippedCount: 1, bookmarkIds: [], reason: "duplicate" });
    await drop(over("collection-reading", { kind: "collection", collectionId: "reading" }));
    expect(marked).toEqual([]);
  });

  test("other drops, such as ungrouping a tab, do not count", async () => {
    await drop(over("tabs-ungroup", { kind: "ungroup" }));
    expect(marked).toEqual([]);
  });
});

describe("saving a window or a tab group", () => {
  async function saveWindow(): Promise<void> {
    useTabsStore.setState({ openTabs: [{ ...tab, groupId: -1 }] });
    view = render(app, createElement(MemoryRouter, null, createElement(TabsDndProvider, null, createElement(TabsPanel))));
    await wait(0);
    click(getByText("tabsPanel_saveWindow"));
    click(getByText("tabsPanel_save"));
    await wait(0);
  }

  test("saving the window as a collection completes the window step", async () => {
    useTabsStore.setState({ saveWindowAsCollection: async () => ({ saved: 1, skipped: 0 }) });
    await saveWindow();
    expect(marked).toEqual(["save_window"]);
  });

  test("a save that finds no active workspace leaves the step open", async () => {
    useTabsStore.setState({ saveWindowAsCollection: async () => ({ saved: 0, skipped: 0, targetUnavailable: true }) });
    await saveWindow();
    expect(marked).toEqual([]);
  });

  test("saving a tab group as a collection completes the window step", async () => {
    useTabsStore.setState({ saveGroupAsCollection: async () => ({ saved: 1, skipped: 0 }) });
    view = render(app, createElement(MemoryRouter, null, createElement(TabsDndProvider, null,
      createElement(GroupCard, { group, tabs: [tab], onJoinRequest: () => {} }))));
    openDropdown(getBySelector('[aria-label="dashboardDnd_groupActions"]'));
    click(getByText("tabsPanel_saveAsCollection"));
    click(getByText("tabsPanel_save"));
    await wait(0);
    expect(marked).toEqual(["save_window"]);
  });
});

describe("importing", () => {
  async function importChromeFile(): Promise<void> {
    view = render(app, createElement(MemoryRouter, null, createElement(ImportDialog, { open: true, onOpenChange: () => {} })));
    click(getByText("Chrome Bookmarks"));
    const fileInput = getBySelector<HTMLInputElement>('input[type="file"]');
    const file = new File([CHROME_HTML], "bookmarks.html", { type: "text/html" });
    Object.defineProperty(fileInput, "files", { value: [file], configurable: true });
    await act(async () => {
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wait(50);
    click(getByText("import_next"));
    click(getByText("import_btnImport"));
    await wait(50);
  }

  test("a successful import completes the import step", async () => {
    await importChromeFile();
    expect(getByText("import_showImported")).toBeDefined();
    expect(marked).toEqual(["import"]);
  });

  test("a failed import leaves the step open", async () => {
    const importFromPlan = app.useWorkspaceStore.getState().importFromPlan;
    app.useWorkspaceStore.setState({ importFromPlan: async () => ({ ok: false, error: "stale_plan" }) });
    try {
      await importChromeFile();
      expect(marked).toEqual([]);
    } finally {
      app.useWorkspaceStore.setState({ importFromPlan });
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/onboarding-step-triggers.test.tsx`
Expected: FAIL. The four tests that expect a mark get `[]`. The other four already pass.

- [ ] **Step 3: Mark the drag step**

In `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
import { useReducedMotion } from "@/hooks/use-reduced-motion";
```

with:

```tsx
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { markOnboardingStep } from "@/lib/onboarding";
```

Also in `components/dashboard/tabs-dnd-provider.tsx`, replace:

```tsx
    try {
      const result = await executeDrop(current, surface.target);
      if (canNotify()) {
```

with:

```tsx
    try {
      const result = await executeDrop(current, surface.target);
      if (decision.intent.kind === "save-tabs" && result.appliedCount > 0) {
        // Open tabs dragged into a collection and saved: the checklist's drag step.
        void markOnboardingStep("drag_tab");
      }
      if (canNotify()) {
```

- [ ] **Step 4: Mark the window step**

In `components/dashboard/tabs-panel/index.tsx`, replace:

```tsx
import { Alert, AlertDescription } from "@/components/ui/alert";
```

with:

```tsx
import { Alert, AlertDescription } from "@/components/ui/alert";
import { markOnboardingStep } from "@/lib/onboarding";
```

Also in `components/dashboard/tabs-panel/index.tsx`, replace:

```tsx
    setSaveWindowOpen(false);
    setSaveResult(result);
    setTargetUnavailable(false);
    setTimeout(() => setSaveResult(null), 3000);
  }, [saveWindowAsCollection]);
```

with:

```tsx
    void markOnboardingStep("save_window");
    setSaveWindowOpen(false);
    setSaveResult(result);
    setTargetUnavailable(false);
    setTimeout(() => setSaveResult(null), 3000);
  }, [saveWindowAsCollection]);
```

In `components/dashboard/tabs-panel/group-card.tsx`, replace:

```tsx
import { isActiveWorkspace } from "@/lib/workspace-visibility";
```

with:

```tsx
import { isActiveWorkspace } from "@/lib/workspace-visibility";
import { markOnboardingStep } from "@/lib/onboarding";
```

Also in `components/dashboard/tabs-panel/group-card.tsx`, replace:

```tsx
    setSaveDialogOpen(false);
    setSaveResult(result);
    setTargetUnavailable(false);
    setTimeout(() => setSaveResult(null), 3000);
  }, [saveGroupAsCollection, group.id]);
```

with:

```tsx
    // Saving a tab group as a collection counts as saving a window.
    void markOnboardingStep("save_window");
    setSaveDialogOpen(false);
    setSaveResult(result);
    setTargetUnavailable(false);
    setTimeout(() => setSaveResult(null), 3000);
  }, [saveGroupAsCollection, group.id]);
```

- [ ] **Step 5: Mark the import step**

In `components/dashboard/import-dialog.tsx`, replace:

```tsx
import { isActiveWorkspace } from "@/lib/workspace-visibility";
```

with:

```tsx
import { isActiveWorkspace } from "@/lib/workspace-visibility";
import { markOnboardingStep } from "@/lib/onboarding";
```

Also in `components/dashboard/import-dialog.tsx`, replace:

```tsx
      setResult({
        status: "success",
        collectionsCreated: commitResult.collectionsCreated,
```

with:

```tsx
      void markOnboardingStep("import");
      setResult({
        status: "success",
        collectionsCreated: commitResult.collectionsCreated,
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `bun test test/onboarding-step-triggers.test.tsx test/dashboard-dnd-provider.test.tsx test/import-dialog.test.tsx test/dashboard-layout.test.tsx`
Expected: PASS. The new file passes 8 tests, and the three existing files are unchanged.

- [ ] **Step 7: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add components/dashboard/tabs-dnd-provider.tsx components/dashboard/tabs-panel/index.tsx components/dashboard/tabs-panel/group-card.tsx components/dashboard/import-dialog.tsx test/onboarding-step-triggers.test.tsx
git commit -m "feat(onboarding): mark the drag, window, and import steps where they happen

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/tabs-dnd-provider.tsx components/dashboard/tabs-panel/index.tsx components/dashboard/tabs-panel/group-card.tsx components/dashboard/import-dialog.tsx test/onboarding-step-triggers.test.tsx
```

---

### Task 5: The checklist card on the bookmark list

**Files:**
- Create: `hooks/use-onboarding.ts`, `components/dashboard/onboarding/onboarding-checklist.tsx`
- Modify: `components/dashboard/content/index.tsx`, `public/_locales/en/messages.json`, `public/_locales/zh_CN/messages.json`
- Test: `test/onboarding-checklist.test.tsx`, `test/onboarding-i18n.test.ts`

**Interfaces:**
- Consumes: Task 1's `readOnboardingState`, `hideOnboarding`, `setOnboardingCollapsed`, `markOnboardingStep`, `hasAnyBookmark`, `countCompletedSteps`, `isOnboardingComplete`, `ONBOARDING_CHANGED_EVENT`, and `ONBOARDING_STEP_IDS`. Task 2's `findSaveShortcut` and `findSearchShortcut`.
- Produces:
  - `useOnboarding(): OnboardingView`, where `OnboardingView` is `{ state: OnboardingState | null; completedCount: number; setCollapsed(collapsed: boolean): void; dismiss(): void }`;
  - `OnboardingChecklist` (no props). It renders nothing unless the record exists and is visible.
  - Inside the card, each step row is `<li data-onboarding-step={step}>`, its `StepRow` receives `shortcuts: { save: string; search: string }`, and the description is the row's last `<p className="text-xs text-muted-foreground">`. Task 6 adds the step actions after that paragraph.

- [ ] **Step 1: Write the failing tests**

Create `test/onboarding-checklist.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { DashboardUiStateProvider } from "@/components/dashboard/layout/dashboard-ui-state";
import type { ApiUser } from "@/lib/api";
import type { OnboardingState } from "@/lib/onboarding";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installMeasuredVirtualizer, installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const KEY = "onboarding-v1";
const kv = new Map<string, unknown>();
const counts = new Map<string, number>();
const events: Array<{ name: string; properties?: object }> = [];
const user: ApiUser = { id: "user-1", name: "Sam", email: "sam@example.test", is_verified: false, created_at: 1, updated_at: 2 };
let commands: chrome.commands.Command[] = [];
let failReads = false;
let app: AppModules;
let view: RenderResult | null = null;
let onboarding: typeof import("@/lib/onboarding");
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let OnboardingChecklist: typeof import("@/components/dashboard/onboarding/onboarding-checklist").OnboardingChecklist;
let BookmarksContent: typeof import("@/components/dashboard/content").BookmarksContent;

function record(completed: OnboardingState["completed"] = {}, overrides: Partial<OnboardingState> = {}): OnboardingState {
  return { version: 1, visible: true, collapsed: false, completed, ...overrides };
}

function stored(): OnboardingState | undefined {
  return onboarding.decodeOnboardingState(kv.get(KEY));
}

function card(): Element | null {
  return document.querySelector("[data-onboarding-checklist]");
}

function row(step: string): HTMLElement {
  return getBySelector(`[data-onboarding-step="${step}"]`);
}

beforeAll(async () => {
  setupDom();
  Reflect.set(globalThis, "chrome", { commands: { getAll: async () => commands } });
  app = await installAppModules(replacer);
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbBulkWrite: async () => {},
    idbGet: async (_store: string, key: string) => {
      if (failReads) {
        throw new Error("IndexedDB unavailable");
      }
      return kv.has(key) ? { key, value: structuredClone(kv.get(key)) } : undefined;
    },
    idbUpdateKV: async (
      key: string,
      decode: (value: unknown) => object | undefined,
      update: (current: object | undefined) => object | undefined,
    ) => {
      const next = update(kv.has(key) ? decode(kv.get(key)) : undefined);
      if (next) {
        kv.set(key, structuredClone(next));
      } else {
        kv.delete(key);
      }
    },
    idbCount: async (store: string) => counts.get(store) ?? 0,
  });
  const realAnalytics = await importFresh<typeof import("@/lib/analytics")>("lib/analytics.ts");
  await replacer.replace("@/lib/analytics", {
    ...realAnalytics,
    analytics: {
      init: async () => {},
      track: (name: string, properties?: object) => {
        events.push({ name, properties });
      },
    },
  });
  onboarding = await importFresh<typeof import("@/lib/onboarding")>("lib/onboarding.ts");
  await replacer.replace("@/lib/onboarding", onboarding);
  await replacer.replace("@/lib/auth-storage-adapter", {
    authStorageAdapter: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  });
  const authModule = await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts");
  await replacer.replace("@/store/auth-store", authModule);
  useAuthStore = authModule.useAuthStore;
  const ads = await importFresh<typeof import("@/store/ads-store")>("store/ads-store.ts");
  ads.useAdsStore.setState({ fetchedAt: Date.now() });
  await replacer.replace("@/store/ads-store", ads);
  await installMeasuredVirtualizer(replacer);
  await installQuietTabsStore(replacer);
  ({ OnboardingChecklist } = await import("@/components/dashboard/onboarding/onboarding-checklist"));
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content/index.tsx"));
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
  kv.clear();
  counts.clear();
  events.length = 0;
  failReads = false;
  commands = [{ name: "_execute_action", shortcut: "Ctrl+Shift+S" }, { name: "open-search", shortcut: "Ctrl+Shift+K" }];
  app.useBookmarksStore.setState({ bookmarks: new Map() });
  useAuthStore.setState({ user: null });
});

async function mount(): Promise<void> {
  view = render(app, createElement(MemoryRouter, null, createElement(OnboardingChecklist)));
  await wait(0);
}

describe("the checklist card", () => {
  test("without a record there is no checklist", async () => {
    await mount();
    expect(card()).toBeNull();
  });

  test("an unreadable record shows no checklist", async () => {
    kv.set(KEY, record());
    failReads = true;
    await mount();
    expect(card()).toBeNull();
  });

  test("a hidden record shows no checklist", async () => {
    kv.set(KEY, record({}, { visible: false }));
    await mount();
    expect(card()).toBeNull();
  });

  test("a section with a heading lists the six steps and the progress", async () => {
    kv.set(KEY, record({ import: 1 }));
    await mount();
    const section = getBySelector("section[data-onboarding-checklist]");
    expect(section.getAttribute("aria-labelledby")).toBe(section.querySelector("h2")?.id ?? "missing heading");
    expect(section.textContent).toContain("onboarding_title");
    expect(section.textContent).toContain("onboarding_progress[1,6]");
    expect(Array.from(section.querySelectorAll("ol > li")).map((item) => item.getAttribute("data-onboarding-step"))).toEqual([
      "save_bookmark", "drag_tab", "save_window", "search_overlay", "import", "sign_in",
    ]);
    expect(row("import").textContent).toContain("onboarding_stepCompleted");
    expect(row("import").textContent).toContain("onboarding_importDesc");
    expect(row("drag_tab").textContent).not.toContain("onboarding_stepCompleted");
  });

  test("the first step names the bound save shortcut, or the other ways without one", async () => {
    kv.set(KEY, record());
    await mount();
    expect(getBySelector("kbd", row("save_bookmark")).textContent).toBe("Ctrl+Shift+S");
    view?.unmount();
    view = null;
    commands = [];
    await mount();
    expect(row("save_bookmark").textContent).toContain("onboarding_saveBookmarkDescNoShortcut");
  });

  test("the header collapses the card to one line, and the record remembers it", async () => {
    kv.set(KEY, record({ import: 1 }));
    await mount();
    const toggle = getBySelector<HTMLButtonElement>("section[data-onboarding-checklist] h2 button");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    click(toggle);
    await wait(0);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toContain("onboarding_titleCollapsed");
    expect(toggle.textContent).toContain("onboarding_progress[1,6]");
    expect(document.querySelector("[data-onboarding-step]")).toBeNull();
    expect(stored()?.collapsed).toBe(true);
    click(toggle);
    await wait(0);
    expect(row("import")).toBeDefined();
    expect(stored()?.collapsed).toBe(false);
  });

  test("a remembered collapsed state opens collapsed", async () => {
    kv.set(KEY, record({}, { collapsed: true }));
    await mount();
    expect(getBySelector("section[data-onboarding-checklist] h2 button").getAttribute("aria-expanded")).toBe("false");
  });

  test("closing hides the checklist without asking and reports the progress", async () => {
    kv.set(KEY, record({ import: 1, drag_tab: 2 }));
    await mount();
    click(getBySelector('[aria-label="onboarding_close"]'));
    await wait(0);
    expect(card()).toBeNull();
    expect(stored()?.visible).toBe(false);
    expect(events).toContainEqual({ name: "onboarding_dismissed", properties: { completedSteps: 2 } });
  });

  test("finishing the last step shows the all-set card, and the next page shows nothing", async () => {
    kv.set(KEY, record({ save_bookmark: 1, drag_tab: 1, save_window: 1, search_overlay: 1, import: 1 }));
    await mount();
    await act(async () => {
      await onboarding.markOnboardingStep("sign_in");
    });
    await wait(0);
    expect(card()?.textContent).toContain("onboarding_allSet");
    expect(document.querySelector("[data-onboarding-step]")).toBeNull();
    expect(document.querySelector('[aria-label="onboarding_close"]')).not.toBeNull();
    view?.unmount();
    view = null;
    await mount();
    expect(card()).toBeNull();
    expect(stored()?.visible).toBe(false);
  });
});

describe("steps the page derives", () => {
  test("a bookmark in the library completes the first step, which stays checked", async () => {
    kv.set(KEY, record());
    await mount();
    act(() => {
      app.useBookmarksStore.setState({ bookmarks: bookmarkMap([makeBookmark("first")]) });
    });
    await wait(0);
    expect(typeof stored()?.completed.save_bookmark).toBe("number");
    act(() => {
      app.useBookmarksStore.setState({ bookmarks: new Map() });
    });
    await wait(0);
    expect(row("save_bookmark").textContent).toContain("onboarding_stepCompleted");
  });

  test("archived or trashed bookmarks count too", async () => {
    counts.set("archived-bookmarks", 3);
    kv.set(KEY, record());
    await mount();
    await wait(0);
    expect(typeof stored()?.completed.save_bookmark).toBe("number");
  });

  test("a verified session completes the sign-in step, an unverified one does not", async () => {
    kv.set(KEY, record());
    await mount();
    act(() => {
      useAuthStore.setState({ user });
    });
    await wait(0);
    expect(stored()?.completed.sign_in).toBeUndefined();
    act(() => {
      useAuthStore.setState({ user: { ...user, is_verified: true } });
    });
    await wait(0);
    expect(typeof stored()?.completed.sign_in).toBe("number");
  });

  test("the record is read again when the page becomes visible", async () => {
    kv.set(KEY, record());
    await mount();
    // The background marked the step while the user was on a web page.
    kv.set(KEY, record({ search_overlay: 9 }));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await wait(0);
    expect(row("search_overlay").textContent).toContain("onboarding_stepCompleted");
  });
});

describe("on the bookmark list", () => {
  test("the checklist sits above the collections", async () => {
    kv.set(KEY, record());
    app.useWorkspaceStore.setState({
      activeWorkspaceId: "home", workspaces: [makeWorkspace("home")],
      collections: [makeCollection("reading", "home", { isDefault: true })], tags: [],
    });
    app.useBookmarksStore.setState({
      bookmarks: bookmarkMap([makeBookmark("first", { collectionId: "reading" })]), countsByCollection: { reading: 1 },
      selectedCollection: "all", selectedTags: [], filterType: "all", searchQuery: "", sortBy: "alpha-az", viewMode: "grid", highlightedBookmarkId: null,
    });
    view = render(app, createElement(DashboardUiStateProvider, null, createElement(MemoryRouter, null, createElement(BookmarksContent))));
    await wait(0);
    const checklist = getBySelector("[data-onboarding-checklist]");
    const firstCard = getBySelector('[data-bookmark-id="first"]');
    expect(checklist.compareDocumentPosition(firstCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
```

Create `test/onboarding-i18n.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";

const ONBOARDING_KEYS = [
  "onboarding_title",
  "onboarding_titleCollapsed",
  "onboarding_progress",
  "onboarding_close",
  "onboarding_allSet",
  "onboarding_allSetDesc",
  "onboarding_stepCompleted",
  "onboarding_saveBookmarkTitle",
  "onboarding_saveBookmarkDesc",
  "onboarding_saveBookmarkDescNoShortcut",
  "onboarding_dragTabTitle",
  "onboarding_dragTabDesc",
  "onboarding_saveWindowTitle",
  "onboarding_saveWindowDesc",
  "onboarding_searchOverlayTitle",
  "onboarding_searchOverlayDesc",
  "onboarding_importTitle",
  "onboarding_importDesc",
  "onboarding_signInTitle",
  "onboarding_signInDesc",
];

describe("onboarding locale messages", () => {
  test("every onboarding string exists in English and Simplified Chinese", () => {
    const english: Record<string, { message: string } | undefined> = en;
    const chinese: Record<string, { message: string } | undefined> = zhCN;
    const missing = ONBOARDING_KEYS.filter((key) => !english[key]?.message || !chinese[key]?.message);
    expect(missing).toEqual([]);
  });

  test("the progress keeps both numbers in both languages", () => {
    const english: Record<string, { message: string } | undefined> = en;
    const chinese: Record<string, { message: string } | undefined> = zhCN;
    expect(english.onboarding_progress?.message).toBe("$1/$2");
    expect(chinese.onboarding_progress?.message).toBe("$1/$2");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/onboarding-checklist.test.tsx test/onboarding-i18n.test.ts`
Expected: FAIL. Bun cannot find `components/dashboard/onboarding/onboarding-checklist.tsx`, and both locale tests report the missing keys.

- [ ] **Step 3: Write the hook**

Create `hooks/use-onboarding.ts`:

```ts
import * as React from "react";
import { analytics } from "@/lib/analytics";
import {
  ONBOARDING_CHANGED_EVENT,
  countCompletedSteps,
  hasAnyBookmark,
  hideOnboarding,
  isOnboardingComplete,
  markOnboardingStep,
  readOnboardingState,
  setOnboardingCollapsed,
  type OnboardingState,
} from "@/lib/onboarding";
import { useAuthStore } from "@/store/auth-store";
import { useBookmarksStore } from "@/store/bookmarks-store";

export interface OnboardingView {
  /** The record; null while loading, without a record, or after an IndexedDB error. */
  state: OnboardingState | null;
  completedCount: number;
  setCollapsed: (collapsed: boolean) => void;
  dismiss: () => void;
}

/**
 * The new tab page's view of the checklist record. It reads the record again
 * when the page becomes visible (the background marks the search overlay step
 * while the user is on a web page) and after this page's own writes. It also
 * records the steps that follow from page data: a first bookmark and a
 * verified session.
 */
export function useOnboarding(): OnboardingView {
  const [state, setState] = React.useState<OnboardingState | null>(null);
  const hasActiveBookmarks = useBookmarksStore((s) => s.bookmarks.size > 0);
  const isVerified = useAuthStore((s) => s.user?.is_verified === true);
  const readRevision = React.useRef(0);
  const firstRead = React.useRef(true);

  const refresh = React.useCallback(async () => {
    const revision = ++readRevision.current;
    const next = await readOnboardingState();
    if (revision !== readRevision.current) {
      return;
    }
    const isFirstRead = firstRead.current;
    firstRead.current = false;
    if (next && isFirstRead && next.visible && isOnboardingComplete(next)) {
      // Finished on an earlier page, which showed "You're all set": this page shows nothing.
      setState({ ...next, visible: false });
      void hideOnboarding().catch(() => {});
      return;
    }
    setState(next);
  }, []);

  React.useEffect(() => {
    void refresh();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };
    const handleChanged = () => {
      void refresh();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener(ONBOARDING_CHANGED_EVENT, handleChanged);
    return () => {
      readRevision.current += 1;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener(ONBOARDING_CHANGED_EVENT, handleChanged);
    };
  }, [refresh]);

  React.useEffect(() => {
    if (!state || state.completed.save_bookmark !== undefined) {
      return;
    }
    if (hasActiveBookmarks) {
      void markOnboardingStep("save_bookmark");
      return;
    }
    let active = true;
    // Archived and trashed bookmarks load lazily, so count them in IndexedDB.
    hasAnyBookmark().then((found) => {
      if (found && active) {
        void markOnboardingStep("save_bookmark");
      }
    }, () => {});
    return () => {
      active = false;
    };
  }, [state, hasActiveBookmarks]);

  React.useEffect(() => {
    if (state && isVerified && state.completed.sign_in === undefined) {
      void markOnboardingStep("sign_in");
    }
  }, [state, isVerified]);

  const completedCount = state ? countCompletedSteps(state) : 0;

  const setCollapsed = React.useCallback((collapsed: boolean) => {
    // Reads already in flight must not undo the change on screen.
    readRevision.current += 1;
    setState((previous) => previous && { ...previous, collapsed });
    void setOnboardingCollapsed(collapsed).catch(() => {});
  }, []);

  const dismiss = React.useCallback(() => {
    analytics.track("onboarding_dismissed", { completedSteps: completedCount });
    readRevision.current += 1;
    setState((previous) => previous && { ...previous, visible: false });
    void hideOnboarding().catch(() => {});
  }, [completedCount]);

  return { state, completedCount, setCollapsed, dismiss };
}
```

- [ ] **Step 4: Write the card**

Create `components/dashboard/onboarding/onboarding-checklist.tsx`:

```tsx
import * as React from "react";
import { CheckCircle2, ChevronDown, Circle, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOnboarding } from "@/hooks/use-onboarding";
import { useTranslation } from "@/hooks/use-translation";
import { findSaveShortcut, findSearchShortcut } from "@/lib/browser/commands";
import { ONBOARDING_STEP_IDS, type OnboardingState, type OnboardingStepId } from "@/lib/onboarding";
import { cn } from "@/lib/utils";

const CARD_CLASS = "mx-4 mb-3 rounded-lg border bg-card text-card-foreground shadow-xs md:mx-6";

interface StepText {
  title: string;
  description: string;
}

const STEP_TEXT: Record<OnboardingStepId, StepText> = {
  save_bookmark: { title: "onboarding_saveBookmarkTitle", description: "onboarding_saveBookmarkDesc" },
  drag_tab: { title: "onboarding_dragTabTitle", description: "onboarding_dragTabDesc" },
  save_window: { title: "onboarding_saveWindowTitle", description: "onboarding_saveWindowDesc" },
  search_overlay: { title: "onboarding_searchOverlayTitle", description: "onboarding_searchOverlayDesc" },
  import: { title: "onboarding_importTitle", description: "onboarding_importDesc" },
  sign_in: { title: "onboarding_signInTitle", description: "onboarding_signInDesc" },
};

interface CommandShortcuts {
  save: string;
  search: string;
}

/** The keys bound to saving and to the search overlay. Read again when the page returns, because users bind them in the browser's settings. */
function useCommandShortcuts(): CommandShortcuts {
  const [shortcuts, setShortcuts] = React.useState<CommandShortcuts>({ save: "", search: "" });
  React.useEffect(() => {
    let active = true;
    const read = async () => {
      try {
        const commands = await chrome.commands.getAll();
        if (active) {
          setShortcuts({ save: findSaveShortcut(commands), search: findSearchShortcut(commands) });
        }
      } catch {
        // Without the bindings, the explanations describe the other ways in.
      }
    };
    void read();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void read();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);
  return shortcuts;
}

interface StepRowProps {
  step: OnboardingStepId;
  completed: boolean;
  shortcuts: CommandShortcuts;
}

function StepRow({ step, completed, shortcuts }: StepRowProps) {
  const { t, tNode } = useTranslation();
  const text = STEP_TEXT[step];
  const description = step !== "save_bookmark"
    ? t(text.description)
    : shortcuts.save
      ? tNode(text.description, <kbd className="rounded border bg-muted px-1 font-sans text-[10px]">{shortcuts.save}</kbd>)
      : t("onboarding_saveBookmarkDescNoShortcut");
  return (
    <li data-onboarding-step={step} className="flex gap-3 px-4 py-3">
      {completed
        ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        : <Circle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className={cn("text-sm font-medium", completed && "text-muted-foreground")}>
          {t(text.title)}
          {completed && <span className="sr-only">{` ${t("onboarding_stepCompleted")}`}</span>}
        </p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </li>
  );
}

interface ChecklistCardProps {
  state: OnboardingState;
  completedCount: number;
  onCollapsedChange: (collapsed: boolean) => void;
  onDismiss: () => void;
}

function ChecklistCard({ state, completedCount, onCollapsedChange, onDismiss }: ChecklistCardProps) {
  const { t } = useTranslation();
  const shortcuts = useCommandShortcuts();
  const headingId = React.useId();
  const listId = React.useId();
  const total = ONBOARDING_STEP_IDS.length;

  const handleToggle = () => {
    onCollapsedChange(!state.collapsed);
  };

  if (completedCount === total) {
    return (
      <section aria-labelledby={headingId} data-onboarding-checklist data-dashboard-drop-blocker className={CARD_CLASS}>
        <div className="flex items-center gap-3 px-4 py-3">
          <Sparkles aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <h2 id={headingId} className="text-sm font-semibold">{t("onboarding_allSet")}</h2>
            <p className="text-xs text-muted-foreground">{t("onboarding_allSetDesc")}</p>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("onboarding_close")} onClick={onDismiss}>
            <X className="size-4" />
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby={headingId} data-onboarding-checklist data-dashboard-drop-blocker className={CARD_CLASS}>
      <div className="flex items-center gap-1 px-2">
        <h2 id={headingId} className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={!state.collapsed}
            aria-controls={state.collapsed ? undefined : listId}
            onClick={handleToggle}
            className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ChevronDown
              aria-hidden="true"
              className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", state.collapsed && "-rotate-90")}
            />
            <span className="truncate">{t(state.collapsed ? "onboarding_titleCollapsed" : "onboarding_title")}</span>
            <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
              {t("onboarding_progress", [String(completedCount), String(total)])}
            </span>
          </button>
        </h2>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("onboarding_close")} onClick={onDismiss}>
          <X className="size-4" />
        </Button>
      </div>
      {!state.collapsed && (
        <ol id={listId} className="divide-y border-t">
          {ONBOARDING_STEP_IDS.map((step) => (
            <StepRow key={step} step={step} completed={state.completed[step] !== undefined} shortcuts={shortcuts} />
          ))}
        </ol>
      )}
    </section>
  );
}

/** The "Getting started" checklist at the top of the bookmark list; nothing without a visible record. */
export function OnboardingChecklist() {
  const { state, completedCount, setCollapsed, dismiss } = useOnboarding();
  if (!state?.visible) {
    return null;
  }
  return (
    <ChecklistCard state={state} completedCount={completedCount} onCollapsedChange={setCollapsed} onDismiss={dismiss} />
  );
}
```

- [ ] **Step 5: Render the checklist at the top of the bookmark list**

In `components/dashboard/content/index.tsx`, replace:

```tsx
import { AdBanner } from "../ad-banner";
```

with:

```tsx
import { AdBanner } from "../ad-banner";
import { OnboardingChecklist } from "../onboarding/onboarding-checklist";
```

Also in `components/dashboard/content/index.tsx`, replace:

```tsx
        prefix={selectedCollection === "all" && !hasActiveFilters ? <AdBanner freeze={phase === "dragging"} /> : undefined}
```

with:

```tsx
        prefix={<>
          <OnboardingChecklist />
          {selectedCollection === "all" && !hasActiveFilters && <AdBanner freeze={phase === "dragging"} />}
        </>}
```

- [ ] **Step 6: Add the strings**

In `public/_locales/en/messages.json`, replace:

```json
  "dashboard_railSaveGroupHint": {
    "message": "Save to a group; keep the browser tabs open"
  }
}
```

with:

```json
  "dashboard_railSaveGroupHint": {
    "message": "Save to a group; keep the browser tabs open"
  },
  "onboarding_title": {
    "message": "Get started with TabSlate"
  },
  "onboarding_titleCollapsed": {
    "message": "Get started"
  },
  "onboarding_progress": {
    "message": "$1/$2",
    "placeholders": {
      "value1": {
        "content": "$1"
      },
      "value2": {
        "content": "$2"
      }
    }
  },
  "onboarding_close": {
    "message": "Close the getting started guide"
  },
  "onboarding_allSet": {
    "message": "You're all set"
  },
  "onboarding_allSetDesc": {
    "message": "You've tried everything on the list. You can open this guide again in Settings."
  },
  "onboarding_stepCompleted": {
    "message": "Completed"
  },
  "onboarding_saveBookmarkTitle": {
    "message": "Save your first bookmark"
  },
  "onboarding_saveBookmarkDesc": {
    "message": "Press $1 on any page, right-click it and choose “Save to TabSlate”, or drag open tabs into a collection.",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "onboarding_saveBookmarkDescNoShortcut": {
    "message": "Right-click any page and choose “Save to TabSlate”, or drag open tabs into a collection."
  },
  "onboarding_dragTabTitle": {
    "message": "Drag a tab into a collection"
  },
  "onboarding_dragTabDesc": {
    "message": "Drop an open tab on a collection to save it there."
  },
  "onboarding_saveWindowTitle": {
    "message": "Save a whole window"
  },
  "onboarding_saveWindowDesc": {
    "message": "Save every tab in a window as a new collection."
  },
  "onboarding_searchOverlayTitle": {
    "message": "Turn on the search overlay"
  },
  "onboarding_searchOverlayDesc": {
    "message": "Search your tabs and bookmarks from any web page."
  },
  "onboarding_importTitle": {
    "message": "Import your bookmarks"
  },
  "onboarding_importDesc": {
    "message": "Bring in the bookmarks you already have."
  },
  "onboarding_signInTitle": {
    "message": "Sign up to sync"
  },
  "onboarding_signInDesc": {
    "message": "Create an account to keep your library in sync across your devices."
  }
}
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "dashboard_railSaveGroupHint": {
    "message": "保存至标签组，保留浏览器标签页"
  }
}
```

with:

```json
  "dashboard_railSaveGroupHint": {
    "message": "保存至标签组，保留浏览器标签页"
  },
  "onboarding_title": {
    "message": "开始使用 TabSlate"
  },
  "onboarding_titleCollapsed": {
    "message": "入门"
  },
  "onboarding_progress": {
    "message": "$1/$2",
    "placeholders": {
      "value1": {
        "content": "$1"
      },
      "value2": {
        "content": "$2"
      }
    }
  },
  "onboarding_close": {
    "message": "关闭入门指南"
  },
  "onboarding_allSet": {
    "message": "一切就绪"
  },
  "onboarding_allSetDesc": {
    "message": "清单上的功能你都试过了。可以随时在设置中重新打开本指南。"
  },
  "onboarding_stepCompleted": {
    "message": "已完成"
  },
  "onboarding_saveBookmarkTitle": {
    "message": "保存第一个书签"
  },
  "onboarding_saveBookmarkDesc": {
    "message": "在任意网页按 $1，或右键选择“Save to TabSlate”，或把打开的标签页拖进收藏集。",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "onboarding_saveBookmarkDescNoShortcut": {
    "message": "在任意网页右键选择“Save to TabSlate”，或把打开的标签页拖进收藏集。"
  },
  "onboarding_dragTabTitle": {
    "message": "把标签页拖进收藏集"
  },
  "onboarding_dragTabDesc": {
    "message": "把打开的标签页拖到收藏集上，即可保存到其中。"
  },
  "onboarding_saveWindowTitle": {
    "message": "保存整个窗口"
  },
  "onboarding_saveWindowDesc": {
    "message": "把一个窗口中的所有标签页保存为新收藏集。"
  },
  "onboarding_searchOverlayTitle": {
    "message": "开启搜索浮层"
  },
  "onboarding_searchOverlayDesc": {
    "message": "在任意网页上搜索你的标签页和书签。"
  },
  "onboarding_importTitle": {
    "message": "导入书签"
  },
  "onboarding_importDesc": {
    "message": "把已有的书签导入 TabSlate。"
  },
  "onboarding_signInTitle": {
    "message": "注册以同步"
  },
  "onboarding_signInDesc": {
    "message": "创建账号，在多台设备间同步你的书签库。"
  }
}
```

(The context-menu item "Save to TabSlate" is not translated in `background.ts`, so both languages quote it in English.)

- [ ] **Step 7: Run the tests to verify they pass**

Run: `bun test test/onboarding-checklist.test.tsx test/onboarding-i18n.test.ts test/dashboard-content-expansion.test.tsx test/dashboard-drop-surfaces.test.tsx test/dashboard-layout.test.tsx`
Expected: PASS: 14 in `onboarding-checklist` and 2 in `onboarding-i18n`. The three existing dashboard files are unchanged: their IndexedDB never answers, so there is no record and no card.

- [ ] **Step 8: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add hooks/use-onboarding.ts components/dashboard/onboarding/onboarding-checklist.tsx components/dashboard/content/index.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/onboarding-checklist.test.tsx test/onboarding-i18n.test.ts
git commit -m "feat(onboarding): show the getting started checklist on the bookmark list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- hooks/use-onboarding.ts components/dashboard/onboarding/onboarding-checklist.tsx components/dashboard/content/index.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/onboarding-checklist.test.tsx test/onboarding-i18n.test.ts
```

---

### Task 6: Step buttons

**Files:**
- Create: `hooks/use-onboarding-highlight.ts`, `lib/auth-dialog-events.ts`, `lib/tabs-route-state.ts`, `components/dashboard/onboarding/step-actions.tsx`
- Modify: `components/dashboard/onboarding/onboarding-checklist.tsx`, both `messages.json`, `test/onboarding-i18n.test.ts`
- Test: `test/onboarding-actions.test.tsx`

**Interfaces:**
- Consumes: Task 2's `hasAllSitesAccess`, `requestAllSitesAccess`, and `subscribeToSiteAccessChanges`; Task 5's `StepRow` (it receives `shortcuts.search`); `isFirefoxBuild()` from `lib/browser/env.ts`; `AuthEntryMode` (`"login" | "register"`) from `lib/auth-session.ts`.
- Produces (Task 7 builds the listeners on these):
  - `ONBOARDING_HIGHLIGHT_EVENT = "tabslate-onboarding-highlight"`, `ONBOARDING_HIGHLIGHT_MS = 5000`, `ONBOARDING_HIGHLIGHT_CLASS`, `highlightTabDropTargets(): void`, `useOnboardingHighlight(durationMs?: number): boolean`;
  - `OPEN_AUTH_DIALOG_EVENT = "tabslate-open-auth"`, `interface OpenAuthDialogRequest { mode: AuthEntryMode }`, `openAuthDialog(request): void`, `readOpenAuthDialogRequest(event: Event): OpenAuthDialogRequest` (anything malformed reads as `login`);
  - `interface TabsRouteState { openSaveWindow: true }`, `OPEN_SAVE_WINDOW_STATE`, `opensSaveWindow(state: unknown): boolean`;
  - `OnboardingStepAction({ step, searchShortcut })`.
- Button behavior:
  - "Show me" calls `highlightTabDropTargets()` at 1200 px and wider, and navigates to `/tabs` below that.
  - "Do it" navigates to `/tabs` with `OPEN_SAVE_WINDOW_STATE`.
  - The search overlay step shows one of four things: "Allow", the bound keys, a button that opens `chrome://extensions/shortcuts`, or, on Firefox, text about the add-ons manager.
  - "Import" dispatches `tabslate-open-import`.
  - "Sign up / Log in" calls `openAuthDialog({ mode: "register" })`.

- [ ] **Step 1: Write the failing test**

Create `test/onboarding-actions.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter, useLocation, type Location } from "react-router-dom";
import type { OnboardingState } from "@/lib/onboarding";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const KEY = "onboarding-v1";
const kv = new Map<string, unknown>();
const requests: chrome.permissions.Permissions[] = [];
const createdTabs: chrome.tabs.CreateProperties[] = [];
const event = { addListener: () => {}, removeListener: () => {} };
let granted = false;
let grantAnswer = true;
let firefox = false;
let commands: chrome.commands.Command[] = [];
let location: Location | null = null;
let originalWidth = 0;
let app: AppModules;
let view: RenderResult | null = null;
let OnboardingChecklist: typeof import("@/components/dashboard/onboarding/onboarding-checklist").OnboardingChecklist;
let highlight: typeof import("@/hooks/use-onboarding-highlight");
let authEvents: typeof import("@/lib/auth-dialog-events");
let routeState: typeof import("@/lib/tabs-route-state");

function LocationProbe() {
  location = useLocation();
  return null;
}

function record(completed: OnboardingState["completed"] = {}): OnboardingState {
  return { version: 1, visible: true, collapsed: false, completed };
}

function setWidth(width: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
}

function row(step: string): HTMLElement {
  return getBySelector(`[data-onboarding-step="${step}"]`);
}

function action(label: string): HTMLElement {
  return getBySelector(`[aria-label="${label}"]`);
}

async function mount(completed: OnboardingState["completed"] = {}): Promise<void> {
  kv.set(KEY, record(completed));
  view = render(app, createElement(MemoryRouter, null, createElement(OnboardingChecklist), createElement(LocationProbe)));
  await wait(0);
}

beforeAll(async () => {
  setupDom();
  originalWidth = window.innerWidth;
  Reflect.set(globalThis, "chrome", {
    commands: { getAll: async () => commands },
    permissions: {
      contains: async () => granted,
      request: (permissions: chrome.permissions.Permissions) => {
        requests.push(permissions);
        granted = grantAnswer;
        return Promise.resolve(grantAnswer);
      },
      onAdded: event,
      onRemoved: event,
    },
    tabs: {
      create: async (properties: chrome.tabs.CreateProperties) => {
        createdTabs.push(properties);
        return {};
      },
    },
  });
  app = await installAppModules(replacer);
  const realIdb = await importFresh<typeof import("@/lib/idb")>("lib/idb.ts");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbBulkWrite: async () => {},
    idbGet: async (_store: string, key: string) => (kv.has(key) ? { key, value: structuredClone(kv.get(key)) } : undefined),
    idbUpdateKV: async (
      key: string,
      decode: (value: unknown) => object | undefined,
      update: (current: object | undefined) => object | undefined,
    ) => {
      const next = update(kv.has(key) ? decode(kv.get(key)) : undefined);
      if (next) {
        kv.set(key, structuredClone(next));
      } else {
        kv.delete(key);
      }
    },
    idbCount: async () => 0,
  });
  await replacer.replace("@/lib/onboarding", await importFresh<typeof import("@/lib/onboarding")>("lib/onboarding.ts"));
  await replacer.replace("@/lib/auth-storage-adapter", {
    authStorageAdapter: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  const realEnv = await importFresh<typeof import("@/lib/browser/env")>("lib/browser/env.ts");
  await replacer.replace("@/lib/browser/env", { ...realEnv, isFirefoxBuild: () => firefox });
  highlight = await import("@/hooks/use-onboarding-highlight");
  authEvents = await import("@/lib/auth-dialog-events");
  routeState = await import("@/lib/tabs-route-state");
  ({ OnboardingChecklist } = await import("@/components/dashboard/onboarding/onboarding-checklist"));
});

afterAll(async () => {
  view?.unmount();
  setWidth(originalWidth);
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  kv.clear();
  requests.length = 0;
  createdTabs.length = 0;
  granted = false;
  grantAnswer = true;
  firefox = false;
  commands = [{ name: "_execute_action", shortcut: "Ctrl+Shift+S" }, { name: "open-search", shortcut: "Ctrl+Shift+K" }];
  setWidth(1400);
});

describe("step buttons", () => {
  test("Show me on a wide window highlights the drop targets and says where to drag", async () => {
    let highlights = 0;
    const handleHighlight = () => {
      highlights += 1;
    };
    window.addEventListener(highlight.ONBOARDING_HIGHLIGHT_EVENT, handleHighlight);
    try {
      await mount();
      click(action("onboarding_dragTabActionLabel"));
      expect(highlights).toBe(1);
      expect(getBySelector('[role="status"]', row("drag_tab")).textContent).toBe("onboarding_dragTabTip");
      expect(location?.pathname).toBe("/");
    } finally {
      window.removeEventListener(highlight.ONBOARDING_HIGHLIGHT_EVENT, handleHighlight);
    }
  });

  test("Show me on a narrower window opens the tabs page", async () => {
    setWidth(1000);
    await mount();
    click(action("onboarding_dragTabActionLabel"));
    expect(location?.pathname).toBe("/tabs");
  });

  test("Do it opens the tabs page and asks it for the Save window dialog", async () => {
    await mount();
    click(action("onboarding_saveWindowActionLabel"));
    expect(location?.pathname).toBe("/tabs");
    expect(location?.state).toEqual({ openSaveWindow: true });
  });

  test("Allow asks for all sites inside the click, then shows the overlay shortcut", async () => {
    await mount();
    expect(row("search_overlay").textContent).toContain("onboarding_searchOverlayNeedsAccess");
    click(action("onboarding_searchOverlayAllowLabel"));
    expect(requests).toEqual([{ origins: ["<all_urls>"] }]);
    await wait(0);
    expect(getBySelector("kbd", row("search_overlay")).textContent).toBe("Ctrl+Shift+K");
    expect(document.querySelector('[aria-label="onboarding_searchOverlayAllowLabel"]')).toBeNull();
  });

  test("a refused request keeps the Allow button and the step open", async () => {
    grantAnswer = false;
    await mount();
    click(action("onboarding_searchOverlayAllowLabel"));
    await wait(0);
    expect(action("onboarding_searchOverlayAllowLabel")).toBeDefined();
    expect(row("search_overlay").textContent).not.toContain("onboarding_stepCompleted");
  });

  test("with access and no shortcut, Chromium builds open the shortcut settings", async () => {
    granted = true;
    commands = [];
    await mount();
    expect(row("search_overlay").textContent).toContain("onboarding_searchOverlayNoShortcut");
    click(action("onboarding_searchOverlaySetShortcutLabel"));
    expect(createdTabs).toEqual([{ url: "chrome://extensions/shortcuts" }]);
  });

  test("with access and no shortcut, Firefox builds say where to set one", async () => {
    granted = true;
    commands = [];
    firefox = true;
    await mount();
    expect(row("search_overlay").textContent).toContain("onboarding_searchOverlayFirefoxShortcut");
    expect(document.querySelector('[aria-label="onboarding_searchOverlaySetShortcutLabel"]')).toBeNull();
  });

  test("Import opens the import dialog", async () => {
    let opened = 0;
    const handleOpen = () => {
      opened += 1;
    };
    window.addEventListener("tabslate-open-import", handleOpen);
    try {
      await mount();
      click(action("onboarding_importActionLabel"));
      expect(opened).toBe(1);
    } finally {
      window.removeEventListener("tabslate-open-import", handleOpen);
    }
  });

  test("Sign up asks for the account dialog in register mode", async () => {
    const modes: string[] = [];
    const handleOpen = (opened: Event) => {
      modes.push(authEvents.readOpenAuthDialogRequest(opened).mode);
    };
    window.addEventListener(authEvents.OPEN_AUTH_DIALOG_EVENT, handleOpen);
    try {
      await mount();
      click(action("onboarding_signInActionLabel"));
      expect(modes).toEqual(["register"]);
    } finally {
      window.removeEventListener(authEvents.OPEN_AUTH_DIALOG_EVENT, handleOpen);
    }
  });

  test("completed steps, and the first step, have no button", async () => {
    await mount({ drag_tab: 1, save_window: 1, search_overlay: 1, import: 1, sign_in: 1 });
    expect(document.querySelectorAll("[data-onboarding-step] button").length).toBe(0);
  });
});

describe("event and route helpers", () => {
  test("a malformed account request opens the login form", () => {
    expect(authEvents.readOpenAuthDialogRequest(new CustomEvent("tabslate-open-auth", { detail: { mode: "signup" } }))).toEqual({ mode: "login" });
    expect(authEvents.readOpenAuthDialogRequest(new Event("tabslate-open-auth"))).toEqual({ mode: "login" });
  });

  test("only the checklist's state opens Save window", () => {
    expect(routeState.opensSaveWindow(routeState.OPEN_SAVE_WINDOW_STATE)).toBe(true);
    expect(routeState.opensSaveWindow(null)).toBe(false);
    expect(routeState.opensSaveWindow({ openSaveWindow: "yes" })).toBe(false);
  });
});
```

Then, in `test/onboarding-i18n.test.ts`, replace:

```ts
  "onboarding_signInTitle",
  "onboarding_signInDesc",
];
```

with:

```ts
  "onboarding_signInTitle",
  "onboarding_signInDesc",
  "onboarding_dragTabAction",
  "onboarding_dragTabActionLabel",
  "onboarding_dragTabTip",
  "onboarding_saveWindowAction",
  "onboarding_saveWindowActionLabel",
  "onboarding_searchOverlayNeedsAccess",
  "onboarding_searchOverlayAllow",
  "onboarding_searchOverlayAllowLabel",
  "onboarding_searchOverlayPress",
  "onboarding_searchOverlayNoShortcut",
  "onboarding_searchOverlaySetShortcut",
  "onboarding_searchOverlaySetShortcutLabel",
  "onboarding_searchOverlayFirefoxShortcut",
  "onboarding_importAction",
  "onboarding_importActionLabel",
  "onboarding_signInAction",
  "onboarding_signInActionLabel",
];
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/onboarding-actions.test.tsx test/onboarding-i18n.test.ts`
Expected: FAIL. Bun cannot find `hooks/use-onboarding-highlight.ts`, and the locale test lists the 17 new keys as missing.

- [ ] **Step 3: Write the event and route helpers**

Create `hooks/use-onboarding-highlight.ts`:

```ts
import * as React from "react";

/** Fired by the checklist's "Show me": the tabs rail and the sidebar's collections light up. */
export const ONBOARDING_HIGHLIGHT_EVENT = "tabslate-onboarding-highlight";
export const ONBOARDING_HIGHLIGHT_MS = 5000;
/** A ring that pulses; it stays steady when the user prefers reduced motion. */
export const ONBOARDING_HIGHLIGHT_CLASS = "ring-2 ring-inset ring-primary animate-pulse motion-reduce:animate-none";

export function highlightTabDropTargets(): void {
  window.dispatchEvent(new Event(ONBOARDING_HIGHLIGHT_EVENT));
}

/** True for `durationMs` after each highlightTabDropTargets(); another request restarts the time. */
export function useOnboardingHighlight(durationMs: number = ONBOARDING_HIGHLIGHT_MS): boolean {
  const [highlighted, setHighlighted] = React.useState(false);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleHighlight = () => {
      if (timer) {
        clearTimeout(timer);
      }
      setHighlighted(true);
      timer = setTimeout(() => {
        timer = null;
        setHighlighted(false);
      }, durationMs);
    };
    window.addEventListener(ONBOARDING_HIGHLIGHT_EVENT, handleHighlight);
    return () => {
      window.removeEventListener(ONBOARDING_HIGHLIGHT_EVENT, handleHighlight);
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [durationMs]);
  return highlighted;
}
```

Create `lib/auth-dialog-events.ts`:

```ts
import type { AuthEntryMode } from "@/lib/auth-session";

/** The window event that opens the account dialog owned by BookmarksSidebar. */
export const OPEN_AUTH_DIALOG_EVENT = "tabslate-open-auth";

export interface OpenAuthDialogRequest {
  mode: AuthEntryMode;
}

export function openAuthDialog(request: OpenAuthDialogRequest): void {
  window.dispatchEvent(new CustomEvent<OpenAuthDialogRequest>(OPEN_AUTH_DIALOG_EVENT, { detail: request }));
}

/** Reads the requested mode; anything malformed opens the login form. */
export function readOpenAuthDialogRequest(event: Event): OpenAuthDialogRequest {
  if (!(event instanceof CustomEvent)) {
    return { mode: "login" };
  }
  const detail: unknown = event.detail;
  const mode: unknown = typeof detail === "object" && detail !== null ? Reflect.get(detail, "mode") : undefined;
  return { mode: mode === "register" ? "register" : "login" };
}
```

Create `lib/tabs-route-state.ts`:

```ts
/** Router state for /tabs that opens the "Save window" dialog once (the checklist's "Do it"). */
export interface TabsRouteState {
  openSaveWindow: true;
}

export const OPEN_SAVE_WINDOW_STATE: TabsRouteState = { openSaveWindow: true };

export function opensSaveWindow(state: unknown): boolean {
  return typeof state === "object" && state !== null && Reflect.get(state, "openSaveWindow") === true;
}
```

- [ ] **Step 4: Write the step actions**

Create `components/dashboard/onboarding/step-actions.tsx`:

```tsx
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { highlightTabDropTargets, useOnboardingHighlight } from "@/hooks/use-onboarding-highlight";
import { useTranslation } from "@/hooks/use-translation";
import { openAuthDialog } from "@/lib/auth-dialog-events";
import { isFirefoxBuild } from "@/lib/browser/env";
import { hasAllSitesAccess, requestAllSitesAccess, subscribeToSiteAccessChanges } from "@/lib/browser/site-access";
import type { OnboardingStepId } from "@/lib/onboarding";
import { OPEN_SAVE_WINDOW_STATE } from "@/lib/tabs-route-state";

/** The width from which the tabs rail can expand (useRightPanelLayout); narrower windows get the tabs page. */
const TABS_RAIL_EXPANDED_MIN_WIDTH = 1200;
const CHROMIUM_SHORTCUTS_URL = "chrome://extensions/shortcuts";
const KBD_CLASS = "rounded border bg-muted px-1 font-sans text-[10px]";

interface OnboardingStepActionProps {
  step: OnboardingStepId;
  /** The keys bound to the search overlay, or "". */
  searchShortcut: string;
}

/** A step's button, or, for the search overlay, what fits the current permission and binding. */
export function OnboardingStepAction({ step, searchShortcut }: OnboardingStepActionProps) {
  switch (step) {
    case "save_bookmark":
      // The explanation lists the ways to save; there is nothing to start.
      return null;
    case "drag_tab":
      return <ShowDropTargetsAction />;
    case "save_window":
      return <SaveWindowAction />;
    case "search_overlay":
      return <SearchOverlayAction shortcut={searchShortcut} />;
    case "import":
      return <ImportAction />;
    case "sign_in":
      return <SignInAction />;
  }
}

function ShowDropTargetsAction() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const highlighted = useOnboardingHighlight();

  const handleShowMe = () => {
    if (window.innerWidth < TABS_RAIL_EXPANDED_MIN_WIDTH) {
      navigate("/tabs");
      return;
    }
    highlightTabDropTargets();
  };

  return (
    <div className="space-y-1">
      <Button type="button" variant="outline" size="sm" aria-label={t("onboarding_dragTabActionLabel")} onClick={handleShowMe}>
        {t("onboarding_dragTabAction")}
      </Button>
      <p role="status" className="text-xs text-primary">
        {highlighted ? t("onboarding_dragTabTip") : ""}
      </p>
    </div>
  );
}

function SaveWindowAction() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handleDoIt = () => {
    navigate("/tabs", { state: OPEN_SAVE_WINDOW_STATE });
  };

  return (
    <Button type="button" variant="outline" size="sm" aria-label={t("onboarding_saveWindowActionLabel")} onClick={handleDoIt}>
      {t("onboarding_saveWindowAction")}
    </Button>
  );
}

interface SiteAccessState {
  /** null until the browser answers. */
  granted: boolean | null;
  setGranted: (granted: boolean) => void;
}

/** The all-sites permission, kept current when the user changes it in Settings or in the browser. */
function useAllSitesAccess(): SiteAccessState {
  const [granted, setGranted] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let active = true;
    const refresh = () => {
      void hasAllSitesAccess().then((value) => {
        if (active) {
          setGranted(value);
        }
      });
    };
    refresh();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    const unsubscribe = subscribeToSiteAccessChanges(refresh);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      unsubscribe();
    };
  }, []);
  return { granted, setGranted };
}

function SearchOverlayAction({ shortcut }: { shortcut: string }) {
  const { t, tNode } = useTranslation();
  const { granted, setGranted } = useAllSitesAccess();

  if (granted === null) {
    return null;
  }

  if (!granted) {
    const handleAllow = () => {
      // Firefox only accepts the request while handling the click, before any await.
      void requestAllSitesAccess().then(setGranted);
    };
    return (
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">{t("onboarding_searchOverlayNeedsAccess")}</p>
        <Button type="button" variant="outline" size="sm" aria-label={t("onboarding_searchOverlayAllowLabel")} onClick={handleAllow}>
          {t("onboarding_searchOverlayAllow")}
        </Button>
      </div>
    );
  }

  if (shortcut) {
    return <p className="text-xs">{tNode("onboarding_searchOverlayPress", <kbd className={KBD_CLASS}>{shortcut}</kbd>)}</p>;
  }

  if (isFirefoxBuild()) {
    return <p className="text-xs text-muted-foreground">{t("onboarding_searchOverlayFirefoxShortcut")}</p>;
  }

  const handleOpenShortcuts = () => {
    void chrome.tabs.create({ url: CHROMIUM_SHORTCUTS_URL }).catch(() => {});
  };
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">{t("onboarding_searchOverlayNoShortcut")}</p>
      <Button type="button" variant="outline" size="sm" aria-label={t("onboarding_searchOverlaySetShortcutLabel")} onClick={handleOpenShortcuts}>
        {t("onboarding_searchOverlaySetShortcut")}
      </Button>
    </div>
  );
}

function ImportAction() {
  const { t } = useTranslation();

  const handleImport = () => {
    window.dispatchEvent(new Event("tabslate-open-import"));
  };

  return (
    <Button type="button" variant="outline" size="sm" aria-label={t("onboarding_importActionLabel")} onClick={handleImport}>
      {t("onboarding_importAction")}
    </Button>
  );
}

function SignInAction() {
  const { t } = useTranslation();

  const handleSignIn = () => {
    openAuthDialog({ mode: "register" });
  };

  return (
    <Button type="button" variant="outline" size="sm" aria-label={t("onboarding_signInActionLabel")} onClick={handleSignIn}>
      {t("onboarding_signInAction")}
    </Button>
  );
}
```

- [ ] **Step 5: Show the actions in the step rows**

In `components/dashboard/onboarding/onboarding-checklist.tsx`, replace:

```tsx
import { cn } from "@/lib/utils";
```

with:

```tsx
import { cn } from "@/lib/utils";
import { OnboardingStepAction } from "./step-actions";
```

Also in `components/dashboard/onboarding/onboarding-checklist.tsx`, replace:

```tsx
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
```

with:

```tsx
        <p className="text-xs text-muted-foreground">{description}</p>
        {!completed && <OnboardingStepAction step={step} searchShortcut={shortcuts.search} />}
      </div>
```

- [ ] **Step 6: Add the strings**

In `public/_locales/en/messages.json`, replace:

```json
  "onboarding_signInDesc": {
    "message": "Create an account to keep your library in sync across your devices."
  }
}
```

with:

```json
  "onboarding_signInDesc": {
    "message": "Create an account to keep your library in sync across your devices."
  },
  "onboarding_dragTabAction": {
    "message": "Show me"
  },
  "onboarding_dragTabActionLabel": {
    "message": "Show where to drag tabs"
  },
  "onboarding_dragTabTip": {
    "message": "Drag a tab from the open tabs on the right onto a collection on the left."
  },
  "onboarding_saveWindowAction": {
    "message": "Do it"
  },
  "onboarding_saveWindowActionLabel": {
    "message": "Open the Save window dialog"
  },
  "onboarding_searchOverlayNeedsAccess": {
    "message": "TabSlate needs access to all sites to show the search on web pages."
  },
  "onboarding_searchOverlayAllow": {
    "message": "Allow"
  },
  "onboarding_searchOverlayAllowLabel": {
    "message": "Allow the search overlay on all sites"
  },
  "onboarding_searchOverlayPress": {
    "message": "Press $1 on any web page.",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "onboarding_searchOverlayNoShortcut": {
    "message": "No shortcut is set for “Open TabSlate search”."
  },
  "onboarding_searchOverlaySetShortcut": {
    "message": "Set a shortcut"
  },
  "onboarding_searchOverlaySetShortcutLabel": {
    "message": "Open the browser's extension shortcut settings"
  },
  "onboarding_searchOverlayFirefoxShortcut": {
    "message": "No shortcut is set for “Open TabSlate search”. Open about:addons, click the gear icon, and choose “Manage Extension Shortcuts”."
  },
  "onboarding_importAction": {
    "message": "Import"
  },
  "onboarding_importActionLabel": {
    "message": "Import your bookmarks"
  },
  "onboarding_signInAction": {
    "message": "Sign up / Log in"
  },
  "onboarding_signInActionLabel": {
    "message": "Sign up or log in to sync"
  }
}
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "onboarding_signInDesc": {
    "message": "创建账号，在多台设备间同步你的书签库。"
  }
}
```

with:

```json
  "onboarding_signInDesc": {
    "message": "创建账号，在多台设备间同步你的书签库。"
  },
  "onboarding_dragTabAction": {
    "message": "带我看看"
  },
  "onboarding_dragTabActionLabel": {
    "message": "显示标签页要拖到哪里"
  },
  "onboarding_dragTabTip": {
    "message": "把右侧打开的标签页拖到左侧的收藏集上。"
  },
  "onboarding_saveWindowAction": {
    "message": "去保存"
  },
  "onboarding_saveWindowActionLabel": {
    "message": "打开“保存窗口”对话框"
  },
  "onboarding_searchOverlayNeedsAccess": {
    "message": "TabSlate 需要访问所有网站的权限，才能在网页上显示搜索。"
  },
  "onboarding_searchOverlayAllow": {
    "message": "允许"
  },
  "onboarding_searchOverlayAllowLabel": {
    "message": "允许搜索浮层在所有网站上运行"
  },
  "onboarding_searchOverlayPress": {
    "message": "在任意网页上按 $1。",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "onboarding_searchOverlayNoShortcut": {
    "message": "“打开 TabSlate 搜索”还没有设置快捷键。"
  },
  "onboarding_searchOverlaySetShortcut": {
    "message": "设置快捷键"
  },
  "onboarding_searchOverlaySetShortcutLabel": {
    "message": "打开浏览器的扩展快捷键设置"
  },
  "onboarding_searchOverlayFirefoxShortcut": {
    "message": "“打开 TabSlate 搜索”还没有设置快捷键。请打开 about:addons，点击齿轮图标，选择“管理扩展快捷键”。"
  },
  "onboarding_importAction": {
    "message": "导入"
  },
  "onboarding_importActionLabel": {
    "message": "导入书签"
  },
  "onboarding_signInAction": {
    "message": "注册 / 登录"
  },
  "onboarding_signInActionLabel": {
    "message": "注册或登录以同步"
  }
}
```

("Open TabSlate search" and "打开 TabSlate 搜索" are the `commandOpenSearch` names the browsers show in their shortcut settings.)

- [ ] **Step 7: Run the tests to verify they pass**

Run: `bun test test/onboarding-actions.test.tsx test/onboarding-i18n.test.ts test/onboarding-checklist.test.tsx`
Expected: PASS: 12 in `onboarding-actions`, 2 in `onboarding-i18n`, 14 in `onboarding-checklist`.

- [ ] **Step 8: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add hooks/use-onboarding-highlight.ts lib/auth-dialog-events.ts lib/tabs-route-state.ts components/dashboard/onboarding/step-actions.tsx components/dashboard/onboarding/onboarding-checklist.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/onboarding-actions.test.tsx test/onboarding-i18n.test.ts
git commit -m "feat(onboarding): add the checklist's step buttons

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- hooks/use-onboarding-highlight.ts lib/auth-dialog-events.ts lib/tabs-route-state.ts components/dashboard/onboarding/step-actions.tsx components/dashboard/onboarding/onboarding-checklist.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/onboarding-actions.test.tsx test/onboarding-i18n.test.ts
```

---

### Task 7: The rail, the sidebar, and the tabs page answer the buttons

**Files:**
- Modify: `components/dashboard/tabs-rail.tsx`, `components/dashboard/layout/responsive-tabs-rail.tsx`, `components/dashboard/sidebar/index.tsx`, `components/dashboard/tabs-panel/index.tsx`
- Test: `test/onboarding-targets.test.tsx`

**Interfaces:**
- Consumes: Task 6's `ONBOARDING_HIGHLIGHT_EVENT`, `ONBOARDING_HIGHLIGHT_CLASS`, `useOnboardingHighlight`, `OPEN_AUTH_DIALOG_EVENT`, `readOpenAuthDialogRequest`, and `opensSaveWindow`.
- Produces:
  - while highlighted, the tabs rail's `<aside>` and the sidebar's collection list carry `data-onboarding-highlight` and `ONBOARDING_HIGHLIGHT_CLASS`;
  - at 1200 px and wider, `ResponsiveTabsRail` expands a collapsed rail on `ONBOARDING_HIGHLIGHT_EVENT`;
  - `BookmarksSidebar` opens `AuthDialog` in the mode an `OPEN_AUTH_DIALOG_EVENT` asks for;
  - `TabsPanel` opens "Save window" once when its router state says so, then replaces the history entry without that state.

- [ ] **Step 1: Write the failing test**

Create `test/onboarding-targets.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement, Fragment } from "react";
import { MemoryRouter, useLocation, type Location } from "react-router-dom";
import { DashboardUiStateProvider } from "@/components/dashboard/layout/dashboard-ui-state";
import type { ExtensionMessage } from "@/lib/messages";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeCollection, makeWorkspace } from "./helpers/library-fixtures";
import { installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const messageListeners = new Set<(message: ExtensionMessage) => void>();
let originalWidth = 0;
let location: Location | null = null;
let app: AppModules;
let view: RenderResult | null = null;
let BookmarksSidebar: typeof import("@/components/dashboard/sidebar").BookmarksSidebar;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let TabsDndProvider: typeof import("@/components/dashboard/tabs-dnd-provider").TabsDndProvider;
let ResponsiveTabsRail: typeof import("@/components/dashboard/layout/responsive-tabs-rail").ResponsiveTabsRail;
let TabsPanel: typeof import("@/components/dashboard/tabs-panel").TabsPanel;
let highlight: typeof import("@/hooks/use-onboarding-highlight");
let authEvents: typeof import("@/lib/auth-dialog-events");

interface AuthDialogProbeProps {
  open: boolean;
  initialMode: string;
}

function AuthDialogProbe({ open, initialMode }: AuthDialogProbeProps) {
  return createElement("output", { "data-auth-dialog": "", "data-open": String(open), "data-mode": initialMode });
}

function LocationProbe() {
  location = useLocation();
  return null;
}

function setWidth(width: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
}

function dashboard() {
  return createElement(MemoryRouter, null, createElement(DashboardUiStateProvider, null,
    createElement(TabsDndProvider, null,
      createElement(SidebarProvider, null, createElement(Fragment, null,
        createElement(BookmarksSidebar, { syncStatus: "idle", onForceSync: () => {} }),
        createElement(ResponsiveTabsRail))))));
}

beforeAll(async () => {
  setupDom();
  originalWidth = window.innerWidth;
  Reflect.set(globalThis, "chrome", {
    runtime: {
      lastError: undefined,
      onMessage: {
        addListener: (listener: (message: ExtensionMessage) => void) => messageListeners.add(listener),
        removeListener: (listener: (message: ExtensionMessage) => void) => messageListeners.delete(listener),
      },
    },
    windows: { getAll: (_options: object, callback: (result: chrome.windows.Window[]) => void) => { callback([]); } },
    tabs: { update: (_id: number, _options: object, callback: () => void) => { callback(); } },
    commands: { getAll: async () => [] },
  });
  app = await installAppModules(replacer);
  await installQuietTabsStore(replacer);
  // The rail's ad strip would otherwise fetch ads.
  const ads = await importFresh<typeof import("@/store/ads-store")>("store/ads-store.ts");
  ads.useAdsStore.setState({ fetchedAt: Date.now() });
  await replacer.replace("@/store/ads-store", ads);
  await replacer.replace("@/components/auth/auth-dialog", { AuthDialog: AuthDialogProbe });
  ({ TabsDndProvider } = await import("@/components/dashboard/tabs-dnd-provider"));
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ BookmarksSidebar } = await import("@/components/dashboard/sidebar"));
  ({ ResponsiveTabsRail } = await import("@/components/dashboard/layout/responsive-tabs-rail"));
  ({ TabsPanel } = await import("@/components/dashboard/tabs-panel"));
  highlight = await import("@/hooks/use-onboarding-highlight");
  authEvents = await import("@/lib/auth-dialog-events");
});

afterAll(async () => {
  view?.unmount();
  setWidth(originalWidth);
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  location = null;
  setWidth(1400);
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home", workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { isDefault: true })], tags: [],
  });
});

describe("Show me", () => {
  test("lights up the tabs rail and the sidebar's collections", async () => {
    view = render(app, dashboard());
    await wait(0);
    const rail = getBySelector('aside[aria-label="dashboard_openedTabs"]');
    expect(rail.hasAttribute("data-onboarding-highlight")).toBe(false);
    act(() => {
      highlight.highlightTabDropTargets();
    });
    expect(rail.hasAttribute("data-onboarding-highlight")).toBe(true);
    expect(rail.className).toContain("animate-pulse");
    expect(document.querySelectorAll("[data-onboarding-highlight]").length).toBe(2);
  });

  test("expands a collapsed rail on a wide window", async () => {
    view = render(app, dashboard());
    await wait(0);
    click(getBySelector('[aria-label="dashboard_collapseTabs"]'));
    expect(document.querySelector('[aria-label="dashboard_expandTabs"]')).not.toBeNull();
    act(() => {
      highlight.highlightTabDropTargets();
    });
    expect(document.querySelector('[aria-label="dashboard_collapseTabs"]')).not.toBeNull();
  });

  test("leaves the rail collapsed where it cannot expand", async () => {
    setWidth(1000);
    view = render(app, dashboard());
    await wait(0);
    act(() => {
      highlight.highlightTabDropTargets();
    });
    expect(document.querySelector('[aria-label="dashboard_expandTabs"]')).not.toBeNull();
  });

  test("the highlight ends after its time", async () => {
    function Probe() {
      return createElement("output", null, String(highlight.useOnboardingHighlight(20)));
    }
    view = render(app, createElement(Probe));
    act(() => {
      highlight.highlightTabDropTargets();
    });
    expect(view.container.textContent).toBe("true");
    await wait(60);
    expect(view.container.textContent).toBe("false");
  });
});

describe("the sidebar's account dialog", () => {
  test("opens in the mode the event asks for", async () => {
    view = render(app, dashboard());
    await wait(0);
    const dialog = getBySelector("[data-auth-dialog]");
    expect(dialog.getAttribute("data-open")).toBe("false");
    act(() => {
      authEvents.openAuthDialog({ mode: "register" });
    });
    expect(dialog.getAttribute("data-open")).toBe("true");
    expect(dialog.getAttribute("data-mode")).toBe("register");
    act(() => {
      authEvents.openAuthDialog({ mode: "login" });
    });
    expect(dialog.getAttribute("data-mode")).toBe("login");
  });
});

describe("the tabs page", () => {
  test("opens Save window once when the checklist asks through router state", async () => {
    view = render(app, createElement(MemoryRouter, { initialEntries: [{ pathname: "/tabs", state: { openSaveWindow: true } }] },
      createElement(TabsPanel), createElement(LocationProbe)));
    await wait(0);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("tabsPanel_saveAsCollection");
    expect(location?.pathname).toBe("/tabs");
    expect(location?.state).toBeNull();
  });

  test("opens without the dialog otherwise", async () => {
    view = render(app, createElement(MemoryRouter, { initialEntries: ["/tabs"] }, createElement(TabsPanel), createElement(LocationProbe)));
    await wait(0);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/onboarding-targets.test.tsx`
Expected: FAIL in 4 tests: the highlight, expanding the rail, the account dialog, and the router state. Three already pass: the narrow window, the highlight's end (the hook is from Task 6), and the tabs page without state.

- [ ] **Step 3: Light up the rail and open it**

In `components/dashboard/tabs-rail.tsx`, replace:

```tsx
import type { TabDragData } from "./tabs-dnd-provider";
```

with:

```tsx
import type { TabDragData } from "./tabs-dnd-provider";
import { ONBOARDING_HIGHLIGHT_CLASS, useOnboardingHighlight } from "@/hooks/use-onboarding-highlight";
```

Also in `components/dashboard/tabs-rail.tsx`, replace:

```tsx
  const ads = useAdsStore(s => s.sidebarAds);
```

with:

```tsx
  const ads = useAdsStore(s => s.sidebarAds);
  const dropTargetsHighlighted = useOnboardingHighlight();
```

Also in `components/dashboard/tabs-rail.tsx`, replace:

```tsx
    <aside aria-label={t("dashboard_openedTabs")} className={cn("shrink-0 flex flex-col border-l bg-background overflow-hidden", collapsed ? "w-11" : "w-[248px]")}>
```

with:

```tsx
    <aside
      aria-label={t("dashboard_openedTabs")}
      data-onboarding-highlight={dropTargetsHighlighted ? "" : undefined}
      className={cn("shrink-0 flex flex-col border-l bg-background overflow-hidden", collapsed ? "w-11" : "w-[248px]", dropTargetsHighlighted && ONBOARDING_HIGHLIGHT_CLASS)}
    >
```

In `components/dashboard/layout/responsive-tabs-rail.tsx`, replace:

```tsx
import { useRightPanelLayout } from "./dashboard-ui-state";
```

with:

```tsx
import { useRightPanelLayout } from "./dashboard-ui-state";
import { ONBOARDING_HIGHLIGHT_EVENT } from "@/hooks/use-onboarding-highlight";
```

Also in `components/dashboard/layout/responsive-tabs-rail.tsx`, replace:

```tsx
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
```

with:

```tsx
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  useEffect(() => {
    // The checklist's "Show me" points at the rail, so open it where it can open (see useRightPanelLayout).
    const handleHighlight = () => { if (window.innerWidth >= 1200) { setPreference("expanded"); } };
    window.addEventListener(ONBOARDING_HIGHLIGHT_EVENT, handleHighlight);
    return () => window.removeEventListener(ONBOARDING_HIGHLIGHT_EVENT, handleHighlight);
  }, [setPreference]);
```

- [ ] **Step 4: Light up the sidebar's collections and handle `tabslate-open-auth`**

In `components/dashboard/sidebar/index.tsx`, replace:

```tsx
import { AuthDialog } from "@/components/auth/auth-dialog";
```

with:

```tsx
import { AuthDialog } from "@/components/auth/auth-dialog";
import { OPEN_AUTH_DIALOG_EVENT, readOpenAuthDialogRequest } from "@/lib/auth-dialog-events";
import { ONBOARDING_HIGHLIGHT_CLASS, useOnboardingHighlight } from "@/hooks/use-onboarding-highlight";
```

Also in `components/dashboard/sidebar/index.tsx`, replace:

```tsx
  const highlightedCollectionIds = useWorkspaceStore(s => s.highlightedCollectionIds);
```

with:

```tsx
  const highlightedCollectionIds = useWorkspaceStore(s => s.highlightedCollectionIds);
  const dropTargetsHighlighted = useOnboardingHighlight();
```

Also in `components/dashboard/sidebar/index.tsx`, replace:

```tsx
  const handleOpenRegistration = React.useCallback(() => {
    setAuthEntryMode("register");
    setAuthDialogOpen(true);
  }, []);
```

with:

```tsx
  const handleOpenRegistration = React.useCallback(() => {
    setAuthEntryMode("register");
    setAuthDialogOpen(true);
  }, []);

  // Other parts of the page (the onboarding checklist) open the account dialog through an event.
  React.useEffect(() => {
    const handleOpenAuth = (event: Event) => {
      setAuthEntryMode(readOpenAuthDialogRequest(event).mode);
      setAuthDialogOpen(true);
    };
    window.addEventListener(OPEN_AUTH_DIALOG_EVENT, handleOpenAuth);
    return () => window.removeEventListener(OPEN_AUTH_DIALOG_EVENT, handleOpenAuth);
  }, []);
```

Also in `components/dashboard/sidebar/index.tsx`, replace:

```tsx
                <SidebarMenu className="mt-1">
                  <DroppableZone id="sidebar-collection-all">
```

with:

```tsx
                <SidebarMenu
                  className={cn("mt-1", dropTargetsHighlighted && cn("rounded-md", ONBOARDING_HIGHLIGHT_CLASS))}
                  data-onboarding-highlight={dropTargetsHighlighted ? "" : undefined}
                >
                  <DroppableZone id="sidebar-collection-all">
```

- [ ] **Step 5: Open "Save window" from router state**

In `components/dashboard/tabs-panel/index.tsx`, replace:

```tsx
import { useState, useCallback, useMemo, useEffect } from "react";
```

with:

```tsx
import { useState, useCallback, useMemo, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
```

Also in `components/dashboard/tabs-panel/index.tsx`, replace:

```tsx
import { cn } from "@/lib/utils";
```

with:

```tsx
import { cn } from "@/lib/utils";
import { opensSaveWindow } from "@/lib/tabs-route-state";
```

Also in `components/dashboard/tabs-panel/index.tsx`, replace:

```tsx
  const [saveWindowOpen, setSaveWindowOpen] = useState(false);
```

with:

```tsx
  const location = useLocation();
  const navigate = useNavigate();
  // The checklist's "Do it" opens the dialog through router state, read once on mount.
  const [saveWindowOpen, setSaveWindowOpen] = useState(() => opensSaveWindow(location.state));
```

Also in `components/dashboard/tabs-panel/index.tsx`, replace:

```tsx
  useEffect(() => {
    loadTabs();
  }, [loadTabs]);
```

with:

```tsx
  useEffect(() => {
    loadTabs();
  }, [loadTabs]);

  useEffect(() => {
    if (opensSaveWindow(location.state)) {
      // Drop the request so Back and reloads do not open the dialog again.
      navigate(location.pathname, { replace: true, state: null });
    }
    // Read once on mount, like the dialog's initial state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `bun test test/onboarding-targets.test.tsx test/dashboard-tabs-rail.test.tsx test/dashboard-drop-surfaces.test.tsx test/dashboard-layout.test.tsx test/onboarding-step-triggers.test.tsx`
Expected: PASS. The new file passes 7 tests; the existing rail, drop-surface, layout, and trigger files are unchanged.

- [ ] **Step 7: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add components/dashboard/tabs-rail.tsx components/dashboard/layout/responsive-tabs-rail.tsx components/dashboard/sidebar/index.tsx components/dashboard/tabs-panel/index.tsx test/onboarding-targets.test.tsx
git commit -m "feat(onboarding): highlight drop targets, open the account dialog, and open Save window on request

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/tabs-rail.tsx components/dashboard/layout/responsive-tabs-rail.tsx components/dashboard/sidebar/index.tsx components/dashboard/tabs-panel/index.tsx test/onboarding-targets.test.tsx
```

---

### Task 8: "Show the getting started guide" in Settings

**Files:**
- Modify: `components/dashboard/settings-dialog.tsx`, both `messages.json`, `test/onboarding-i18n.test.ts`
- Test: `test/settings-onboarding.test.tsx`

**Interfaces:**
- Consumes: Task 1's `showOnboarding()`; Task 2's import of the site-access helpers in `settings-dialog.tsx` (the anchor below).
- Produces: Settings → General gains "Show the getting started guide". It runs `showOnboarding()`; on success it closes Settings and navigates to `/`. If the write fails, Settings stays open.

- [ ] **Step 1: Write the failing test**

Create `test/settings-onboarding.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter, useLocation, type Location } from "react-router-dom";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getByText, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const event = { addListener: () => {}, removeListener: () => {} };
const openChanges: boolean[] = [];
let shows = 0;
let showFails = false;
let location: Location | null = null;
let app: AppModules;
let view: RenderResult | null = null;
let SettingsDialog: typeof import("@/components/dashboard/settings-dialog").SettingsDialog;

function LocationProbe() {
  location = useLocation();
  return null;
}

beforeAll(async () => {
  setupDom();
  Reflect.set(globalThis, "chrome", { permissions: { contains: async () => false, onAdded: event, onRemoved: event } });
  app = await installAppModules(replacer);
  await replacer.replace("@/lib/auth-storage-adapter", {
    authStorageAdapter: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  const realOnboarding = await importFresh<typeof import("@/lib/onboarding")>("lib/onboarding.ts");
  await replacer.replace("@/lib/onboarding", {
    ...realOnboarding,
    showOnboarding: async () => {
      shows += 1;
      if (showFails) {
        throw new Error("IndexedDB unavailable");
      }
    },
  });
  ({ SettingsDialog } = await import("@/components/dashboard/settings-dialog"));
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
  openChanges.length = 0;
  shows = 0;
  showFails = false;
});

async function openSettings(): Promise<void> {
  view = render(app, createElement(MemoryRouter, { initialEntries: ["/tabs"] },
    createElement(SettingsDialog, { open: true, onOpenChange: (open: boolean) => { openChanges.push(open); } }),
    createElement(LocationProbe)));
  await wait(0);
}

describe("Show the getting started guide", () => {
  test("shows the checklist, closes Settings, and goes to the bookmark list", async () => {
    await openSettings();
    click(getByText("settings_generalOnboardingBtn"));
    await wait(0);
    expect(shows).toBe(1);
    expect(openChanges).toEqual([false]);
    expect(location?.pathname).toBe("/");
  });

  test("keeps Settings open when the record cannot be written", async () => {
    showFails = true;
    await openSettings();
    click(getByText("settings_generalOnboardingBtn"));
    await wait(0);
    expect(shows).toBe(1);
    expect(openChanges).toEqual([]);
    expect(location?.pathname).toBe("/tabs");
  });
});
```

In `test/onboarding-i18n.test.ts`, replace:

```ts
  "onboarding_signInAction",
  "onboarding_signInActionLabel",
];
```

with:

```ts
  "onboarding_signInAction",
  "onboarding_signInActionLabel",
  "settings_generalOnboardingTitle",
  "settings_generalOnboardingDesc",
  "settings_generalOnboardingBtn",
];
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/settings-onboarding.test.tsx test/onboarding-i18n.test.ts`
Expected: FAIL. `getByText` reports `No element with text "settings_generalOnboardingBtn"`, and the locale test lists the three new keys.

- [ ] **Step 3: Add the entry to Settings**

In `components/dashboard/settings-dialog.tsx`, replace:

```tsx
import { hasAllSitesAccess, removeAllSitesAccess, requestAllSitesAccess } from "@/lib/browser/site-access";
```

with:

```tsx
import { hasAllSitesAccess, removeAllSitesAccess, requestAllSitesAccess } from "@/lib/browser/site-access";
import { showOnboarding } from "@/lib/onboarding";
import { useNavigate } from "react-router-dom";
```

Also in `components/dashboard/settings-dialog.tsx`, replace:

```tsx
    if (await removeAllSitesAccess()) {
      setSearchOverlayEnabled(false);
    }
  };
```

with:

```tsx
    if (await removeAllSitesAccess()) {
      setSearchOverlayEnabled(false);
    }
  };

  // Settings lives in WorkspaceRail, inside the new tab page's router.
  const navigate = useNavigate();
  const handleShowOnboarding = React.useCallback(() => {
    void showOnboarding().then(() => {
      onOpenChange(false);
      navigate("/");
    }, () => {
      // Without IndexedDB there is no checklist to show, so Settings stays open.
    });
  }, [navigate, onOpenChange]);
```

Also in `components/dashboard/settings-dialog.tsx`, replace:

```tsx
                  {t("settings_generalImportBtn")}
                </Button>
              </div>
```

with:

```tsx
                  {t("settings_generalImportBtn")}
                </Button>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold">{t("settings_generalOnboardingTitle")}</h3>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  {t("settings_generalOnboardingDesc")}
                </p>
                <Button variant="outline" size="sm" onClick={handleShowOnboarding} className="cursor-pointer">
                  {t("settings_generalOnboardingBtn")}
                </Button>
              </div>
```

- [ ] **Step 4: Add the strings**

In `public/_locales/en/messages.json`, replace:

```json
  "onboarding_signInActionLabel": {
    "message": "Sign up or log in to sync"
  }
}
```

with:

```json
  "onboarding_signInActionLabel": {
    "message": "Sign up or log in to sync"
  },
  "settings_generalOnboardingTitle": {
    "message": "Getting Started Guide"
  },
  "settings_generalOnboardingDesc": {
    "message": "Show the checklist of TabSlate's main features at the top of your bookmarks again."
  },
  "settings_generalOnboardingBtn": {
    "message": "Show the getting started guide"
  }
}
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "onboarding_signInActionLabel": {
    "message": "注册或登录以同步"
  }
}
```

with:

```json
  "onboarding_signInActionLabel": {
    "message": "注册或登录以同步"
  },
  "settings_generalOnboardingTitle": {
    "message": "入门指南"
  },
  "settings_generalOnboardingDesc": {
    "message": "在书签列表顶部重新显示 TabSlate 主要功能的清单。"
  },
  "settings_generalOnboardingBtn": {
    "message": "显示入门指南"
  }
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `bun test test/settings-onboarding.test.tsx test/settings-general.test.tsx test/onboarding-i18n.test.ts`
Expected: PASS: 2, 2, and 2 tests.

- [ ] **Step 6: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add components/dashboard/settings-dialog.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/settings-onboarding.test.tsx test/onboarding-i18n.test.ts
git commit -m "feat(onboarding): reopen the getting started guide from Settings

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- components/dashboard/settings-dialog.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/settings-onboarding.test.tsx test/onboarding-i18n.test.ts
```

---

### Task 9: Documentation and full verification

**Files:**
- Modify: `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:**
- Consumes: everything above.
- Produces: the documented record, event, and install behavior; a green full run; a manual check list for the user.

- [ ] **Step 1: Update `CLAUDE.md`**

In `CLAUDE.md`, replace:

```markdown
；以及 compact group 稳定标题条目
```

with:

```markdown
；入门清单 `onboarding-v1`（`{ version: 1, visible, collapsed, completed }`，仅本机、不同步，见注意事项「入门清单」）；以及 compact group 稳定标题条目
```

Also in `CLAUDE.md`, replace:

```markdown
`BookmarkDialog` 自行监听，调用方统一用 `openBookmarkDialog()`。
```

with:

```markdown
`BookmarkDialog` 自行监听，调用方统一用 `openBookmarkDialog()`。`AuthDialog` 由 `BookmarksSidebar` 持有：它监听 `tabslate-open-auth`（`openAuthDialog({ mode })`，`lib/auth-dialog-events.ts`），以请求的 `register` 或 `login` 模式打开。
- **入门清单**（`lib/onboarding.ts`、`hooks/use-onboarding.ts`、`components/dashboard/onboarding/`）：
    - **出现时机**：`onInstalled` 且 `reason === "install"` 时，background 先 `showOnboarding()` 创建 `kv["onboarding-v1"]`，再 `chrome.tabs.create({})` 打开新标签页；两步失败都忽略。更新从不创建记录，老用户看不到清单。设置 → General「显示入门指南」创建或重新显示记录（已完成步骤保留），关闭设置并回到 `/`。记录不存在即不显示；logout 清空 IndexedDB 时一并清除。
    - **写入**：每次写入都是一次 `idbUpdateKV` 事务，background 与新标签页不会互相覆盖步骤。`markOnboardingStep` 永不抛错：没有记录或步骤已完成时什么都不做，首次完成时上报 `onboarding_step_completed`（`step`），完成最后一步时另报 `onboarding_completed`。页面内写入后在 `window` 上派发 `tabslate-onboarding-changed`，`useOnboarding` 收到后重读；页面重新可见（`visibilitychange`）时也重读。
    - **步骤标记位置**：`save_bookmark`（任意活跃、归档或回收站书签）与 `sign_in`（`user.is_verified`）由 `useOnboarding` 从页面数据推导；`drag_tab` 在 `tabs-dnd-provider` 的 `save-tabs` 意图且 `appliedCount > 0` 时标记；`save_window` 在 Save window 或标签组「另存为收藏集」成功时标记；`import` 在 `importFromPlan` 返回 `ok` 时标记；`search_overlay` 由 background 在接受 `REGISTER_SEARCH_OVERLAY_SESSION` 时标记。步骤一经完成即保持完成。
    - **卡片**：渲染在 `BookmarksContent` 的 page-frame `prefix`（主页广告之上），可折叠（记住状态）、可关闭（上报 `onboarding_dismissed`，`completedSteps`）。全部完成时显示 “You're all set”；之后的新页面首次读到全部完成即隐藏记录。
    - **按钮**：“Show me”在宽度 ≥1200px 时派发 `tabslate-onboarding-highlight`（标签页栏与侧栏收藏集高亮 5 秒，右栏折叠时展开），更窄时打开 `/tabs`；“Do it”经路由 state（`lib/tabs-route-state.ts`）让 `TabsPanel` 挂载时打开一次 Save window 对话框；“Allow”经 `lib/browser/site-access.ts` 在点击处理函数中、任何 `await` 之前请求全站权限（与设置中的浮层开关共用）；未绑定 `open-search` 快捷键时，Chromium 构建打开 `chrome://extensions/shortcuts`，Firefox 构建提示到附加组件管理器设置。
    - 清单不写入任何示例数据，guest workspace 逻辑不变。
```

- [ ] **Step 2: Update `ARCHITECTURE.md`**

In `ARCHITECTURE.md`, replace:

```markdown
+ 搜索浮层会话校验与消息代理（SearchOverlaySessionStore）
```

with:

```markdown
+ 搜索浮层会话校验与消息代理（SearchOverlaySessionStore）+ 新安装时创建入门清单记录并打开新标签页、接受浮层会话时标记 search_overlay 步骤
```

Also in `ARCHITECTURE.md`, replace:

```markdown
│       ├── tabs-dnd-provider.tsx # 全局 DnD context（tab → collection/saved-group）
```

with:

```markdown
│       ├── onboarding/         # 入门清单：onboarding-checklist.tsx（卡片与步骤行）、step-actions.tsx（各步骤按钮）
│       ├── tabs-dnd-provider.tsx # 全局 DnD context（tab → collection/saved-group）
```

Also in `ARCHITECTURE.md`, replace:

```markdown
│   ├── reveal-bookmark.ts  # revealBookmark(id)：切换到书签所在工作区/集合、清空筛选并高亮
```

with:

```markdown
│   ├── reveal-bookmark.ts  # revealBookmark(id)：切换到书签所在工作区/集合、清空筛选并高亮
│   ├── onboarding.ts       # 入门清单记录 kv["onboarding-v1"]：读写（单事务 idbUpdateKV）、markOnboardingStep、hasAnyBookmark；不依赖任何 store，background 也使用
│   ├── auth-dialog-events.ts # openAuthDialog({ mode }) → tabslate-open-auth，由 BookmarksSidebar 打开 AuthDialog
│   ├── tabs-route-state.ts # /tabs 路由 state：请求打开 Save window 对话框
```

Also in `ARCHITECTURE.md`, replace:

```markdown
commands（保存快捷键）等
```

with:

```markdown
commands（保存与搜索快捷键）、site-access（全站可选权限）等
```

Also in `ARCHITECTURE.md`, replace:

```markdown
│   ├── use-highlight-deep-link.ts       # 处理 #/?highlight=<id> 深链
```

with:

```markdown
│   ├── use-highlight-deep-link.ts       # 处理 #/?highlight=<id> 深链
│   ├── use-onboarding.ts      # 入门清单：载入与重读记录、推导 save_bookmark / sign_in 步骤、折叠与关闭
│   ├── use-onboarding-highlight.ts # “Show me” 高亮事件与 5 秒状态
```

- [ ] **Step 3: Run the full checks**

Run each command and read its whole output:

```bash
bun test
bun run compile
bun run build
bun run build:firefox
```

Expected: every test passes; there are no type errors; both builds succeed. This plan adds 75 tests: 73 in 10 new files and 2 in `test/browser-commands.test.ts`.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md ARCHITECTURE.md
git commit -m "docs(onboarding): document the getting started checklist

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- CLAUDE.md ARCHITECTURE.md
```

- [ ] **Step 5: Report to the user, with the manual checks**

Report the commits and the test counts. Ask the user to run these checks; they need a real browser:

1. **Chrome, fresh install.** Load `.output/chrome-mv3` as an unpacked extension into a new Chrome profile.
   - A new tab opens by itself, and Chrome asks whether to keep the new tab page.
   - The checklist shows "Get started with TabSlate 0/6".
2. **The six steps.** Do each step and watch it check itself off:
   - Save the current page with the save shortcut.
   - At 1200 px or wider, click "Show me" and see the rail and the collections light up for about 5 seconds. Then drag a tab onto a collection.
   - Click "Do it" and save the window.
   - Click "Allow" and grant the permission. Open a web page, press the shortcut, then come back to the new tab: the step is checked.
   - Click "Import" and import a bookmarks file.
   - Click "Sign up / Log in", register, and verify the email.
3. **The rest of the card.**
   - Collapse the card and open a new tab: it is still collapsed.
   - After the last step, the card says "You're all set". A new tab shows no checklist.
   - Settings → General → "Show the getting started guide" brings it back with every step checked.
4. **Narrow window.** Below 1200 px, "Show me" opens the Open tabs page.
5. **Updates.** Reload the unpacked extension to simulate an update. No new tab opens, and the checklist does not appear for a profile without the record.
6. **Firefox.** Repeat steps 1 and 2 with `.output/firefox-mv3`. Remove the search shortcut in about:addons → gear → "Manage Extension Shortcuts". The checklist then explains where to set it.
7. **Edge (optional).** With no search shortcut bound, check that "Set a shortcut" opens Edge's extension shortcut settings.
