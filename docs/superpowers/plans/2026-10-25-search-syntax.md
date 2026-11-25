# Search Syntax Implementation Plan (Sub-project G-1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Karakeep-style search syntax and use it in each page's search box:
- qualifiers: `#tag`, `in:`, `site:`, `url:`, `title:`, `is:`, `has:`, dates, and ages;
- combinators: negation, `or`, parentheses, and quotes.

The search box gains local bookmark results that work for guests and offline. It also gains a "Show N matches in this list" row that filters the current list (the bookmark list, Favorites, Archive, Trash) and shows a removable chip.

**Architecture:**
- `lib/search-query.ts` parses input into a small syntax tree that never fails. It compiles that tree against a context (tag tree, collections, optional snapshot lookup) into one predicate per query, so each bookmark is tested once.
- The bookmarks store keeps the applied list filter as the raw string `searchQuery` and stops matching it. The views parse it, through `useListSearch()`, and filter their lists themselves.
- The search box parses its own input and builds its dropdown in this order:
  1. completions (Task 5);
  2. the filter row;
  3. open tabs, matched on plain text;
  4. local results with the full syntax;
  5. server results not already listed, which are searched with plain text and then checked locally against the qualifiers;
  6. the web search fallback.

**Tech Stack:** TypeScript (strict), React 19, Zustand 5, Radix popover (`components/ui/popover.tsx`), Bun test with happy-dom. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-21-search-syntax-and-smart-collections-design.md`.
- This plan covers:
  - sections 1–6 (where the syntax applies, grammar, qualifiers, tolerance, evaluation, input help);
  - section 9's conversion rules, as a pure helper that F's Karakeep import will call;
  - the matching Error Handling, Testing, and Accessibility items.
- G-2 (`docs/superpowers/plans/2026-10-25-smart-collections.md`) covers sections 7–8, smart collections, on the server and in the extension.

**Design decision from the user (2026-10-25).** The dashboard redesign gave every page exactly one search box, a navigation search whose dropdown never filters the cards. The user chose to keep that one box and add a row to its dropdown, "Show N matches in this list". Choosing the row applies the query as a list filter, shows a removable "Search: «query»" chip, and clears the box. G's spec instead had a second "header search" input; this replaces it.

## Global Constraints

- **Repository, branch, and base.**
  - All tasks are in `/Users/lieutenant/Documents/github/TabSlate`, on a new branch `feat/search-syntax`.
  - The plan quotes the code at commit `547d509`, the end of the dashboard redesign on `codex/dashboard-content-and-interaction`. If `git merge-base --is-ancestor 547d509 main` succeeds, create the branch from `main`. Otherwise create it from `codex/dashboard-content-and-interaction`.
  - Other sessions use this checkout. Before Task 1, run `git branch --show-current` and `git status --short`. If the tree has changes you did not make, stop and ask the user.
  - Do not push, open pull requests, merge, or use git worktrees.
  - The Replace blocks quote the code at `547d509`. If an old block differs slightly from the file, make the same change to the code as it is now, and keep the tests as written. This can happen when E, C2-4, or C2-5 landed first; they also edit `content/index.tsx`, `search-box.tsx`, the locale files, `CLAUDE.md`, and `ARCHITECTURE.md`.
- **Commits.**
  - Other sessions use this checkout, so stage files by path: `git add <paths>`, then `git commit -m "…" -- <paths>`. Never `git add -A` or `git add .`.
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Secrets.** The checkout has a `.env` file with real values. Never print, copy, or stage it.
- **Code rules (CLAUDE.md).**
  - Strict TypeScript without `any`. Avoid `as` and `!`. Use braces on every `if`, and `interface` for object shapes.
  - Use named exports for components, and name event handlers `handle…`.
  - Use fine-grained Zustand selectors that return raw data or primitives. Derive lists in `useMemo`.
  - Every new string goes through `useTranslation`, into both locale files, with `[component]_[description]` keys. Qualifier names stay in English in both languages.
- **Tests.** The test files type-check with `bun run compile`. Each task runs its own tests with `bun test <files>` and `bun run compile`. Task 6 runs `bun test`, `bun run compile`, `bun run build`, and `bun run build:firefox`.
- **Spec values, copied exactly:**
  - Grammar: "Space-separated terms: All must match (AND)." "`or`, `OR`: Either side matches. AND binds tighter than OR." "`( … )`: Grouping." "`-` or `!` before a term or group: Negation." "`"…"`: A value or phrase containing spaces." "Plain words: Each word must appear in the title, URL, description, or notes, case-insensitively. A quoted phrase must appear as written."
  - Qualifiers:
    - "`#tag`, `tag:"…"` … carry the tag or any of its descendants (D). A path such as `#编程/后端` matches tags whose path ends with those segments. An unknown tag matches nothing."
    - "`in:"collection"` … are in a collection of the active workspace with that name, case-insensitively."
    - "`site:example.com` … have that host or a subdomain of it, ignoring a leading `www.`. The value is a host only."
    - "`url:…`" and "`title:…`" match text in the URL and in the title.
    - `is:fav`, `is:tagged` ("carry at least one existing tag"), `has:notes`, `has:cover` (C1), `has:snapshot` (C2), `is:broken` (C2).
    - "`after:YYYY-MM-DD`, `before:YYYY-MM-DD` … were created on or after, or on or before, that local date."
    - "`age:<N` / `age:>N` … Units: `d`, `w`, `m` (30 days), `y` (365 days)." "`updated:<N` / `updated:>N` … using B's edit time or the creation time."
    - "`has:snapshot` and `is:broken` match nothing when the server does not support snapshots."
  - Tolerance: "Unknown qualifiers are plain text, so a pasted `https://…` URL still searches." "Unbalanced quotes or parentheses are closed at the end of the input; nothing is ever reported as an error." "Text that starts with `#` is searched literally when quoted, such as `"#1"`."
  - New tab search box: "Open tabs, matched on the query's plain text only." "Local bookmark results, matched with the full syntax against the active workspace's visible bookmarks (and the `collectionId` prop when set)." "Server results … for bookmarks not already listed. … A query that contains qualifiers sends only its plain text to the server, and server results are then filtered locally with the full query." "The web search fallback, with the raw input, as today."
  - Input help: "Typing `#` or `tag:` suggests tag paths, `in:` suggests the active workspace's collections, and `is:` and `has:` suggest their values. Tab or Enter completes the highlighted suggestion." "A '?' button next to each search box opens a popover with every qualifier and examples."
  - Section 9 (for F): "`list:` becomes `in:`." "`#`, `tag:`, `is:fav`, `is:tagged`, `has:notes`, `url:`, `title:`, `after:`, `before:`, and `age:` carry over unchanged." "A list with any other qualifier (such as `is:archived`, `has:highlights`, `feed:`, or `source:`) is skipped and named in the import summary."
  - Accessibility: "Suggestions use a `listbox` tied to the input with `aria-activedescendant`." "The help popover is reachable by keyboard and labeled."
  - Error handling: "Queries never fail: malformed input degrades to plain text." "Server search errors leave the local results in place." "A smart collection whose query names a deleted tag or collection simply matches nothing for that part."

## Notes on the Spec

1. **One search box.** See the design decision above. The spec's "header search" is now the filter row in each page's search box, and the applied filter lives in the bookmarks store's existing `searchQuery`. Pages without a list (Open tabs, a saved group) show no filter row.
2. **The store's getters stop searching.** `getFilteredBookmarks`, `getFavoriteBookmarks`, `getArchivedBookmarks`, and `getTrashedBookmarks` no longer read `searchQuery`, and `applySearch` goes away. The views filter with the parsed query instead, because the filter row also counts matches for a query that is not applied yet, and that needs the unfiltered list. The store still depends on no other store.
3. **`in:` uses every collection of the active workspace,** including archived and trashed ones, so the Archive and Trash lists can filter by collection too. The main list only shows active collections anyway.
4. **Server results.** The server receives the positive plain-text words (`searchQueryText`). Each result is then checked against the full query with `assumeTextMatches`: the server already matched the words, typo-tolerantly, so only the qualifiers and the negated words are tested locally. The check uses the local copy of the bookmark when there is one. Otherwise it builds one from the search hit, which has no tags, favorite flag, notes, or cover, so qualifiers that need those leave the hit out.
5. **Local results** come from the active bookmarks of the active workspace, in the list's current sort order, up to 20. Archived bookmarks still appear only through server results, with their badge, as today.
6. **Archive and Trash while filtering.** The filter applies to individual bookmarks and to bookmarks inside archived or trashed collections. Collections without a match are hidden. Trashed groups are hidden too, since the filter matches bookmarks.
7. **"Clear all"** in the filter chips also clears the list filter. That already matches what the main list's "Clear filters" does.
8. **Completions** look at the last token of the input, the one being typed at the end, and keep a `-` or `!` in front of it. A tag path or collection name with spaces is completed in quotes (`tag:"…"`, `in:"…"`).
9. **Dates.** `before:` includes the whole local day, so it compares with the start of the next day. Tests check day boundaries with an injected `dayStart` that stands in for another time zone, instead of changing the process time zone.
10. **Snapshots (C2).** `SearchContext.snapshots` is optional. Until C2-4 lands, the views pass none, so `has:snapshot` and `is:broken` match nothing, as the spec says. Task 3 shows the version of `useSearchContext` to use when `store/snapshots-store.ts` exists.

## How This Plan Was Checked

Nothing in this plan has been run, compiled, or applied. The code was written against the files at `547d509`. A read-only script confirmed that the old text of every Replace block appears in the current file, or in text that an earlier task of this plan adds. Expect small fixes during execution.

## File Structure

New:
- `lib/search-query.ts`: the syntax tree types, `parseSearchQuery`, `searchQueryText`, `hasQualifiers`, `convertKarakeepQuery`, `compileSearchQuery`, `matchesSearchQuery`, `suggestCompletions`, and `applyCompletion`.
- `hooks/use-search-context.ts`: the active workspace's tag tree, collections, and, with C2, the snapshot lookup.
- `hooks/use-list-search.ts`: the applied list filter as a matcher, and `useSearchListFilter(bookmarks)` for the filter row.
- `components/dashboard/search/search-filter-chip.tsx`: the "Search: «query»" chip.
- `components/dashboard/search/query-suggestions.tsx`: the completion listbox.
- `components/dashboard/search/search-help.tsx`: the "?" popover.
- Tests: `test/search-query-parse.test.ts`, `test/search-query-match.test.ts`, `test/list-search.test.tsx`, `test/search-box-syntax.test.tsx`, `test/search-suggestions.test.tsx`, `test/search-i18n.test.ts`.

Modified:
- `store/bookmarks-store.ts`, `test/bookmark-sync-fields.test.ts`.
- `components/dashboard/search-box.tsx`, `components/dashboard/content/index.tsx`, `components/dashboard/favorites-content.tsx`, `components/dashboard/archive-content.tsx`, `components/dashboard/trash-content.tsx`, `components/dashboard/shared/active-filter-chips.tsx`.
- Both `messages.json`, `CLAUDE.md`, `ARCHITECTURE.md`.

## Prerequisites

```bash
cd /Users/lieutenant/Documents/github/TabSlate
git branch --show-current
git status --short
if git merge-base --is-ancestor 547d509 main; then git switch -c feat/search-syntax main; else git switch -c feat/search-syntax codex/dashboard-content-and-interaction; fi
bun install
bun test
```

Expected: `bun test` passes before any change. If it does not, stop and report the failures to the user.

---

### Task 1: Parsing the syntax

**Files:**
- Create: `lib/search-query.ts`
- Test: `test/search-query-parse.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - the types `CalendarDate`, `SearchQualifier`, `SearchNode`, and `SearchQuery` (`{ root: SearchNode | null }`; `null` is an empty input, which matches everything);
  - `parseSearchQuery(input: string): SearchQuery`, which never throws;
  - `searchQueryText(query): string`: the positive plain-text words and phrases joined by spaces, sent to the server and matched against open tabs;
  - `hasQualifiers(query): boolean`;
  - `convertKarakeepQuery(input: string): KarakeepConversion`, where `KarakeepConversion` is `{ ok: true; query: string } | { ok: false; unsupported: string[] }`.

- [ ] **Step 1: Write the failing test**

Create `test/search-query-parse.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";

const { convertKarakeepQuery, hasQualifiers, parseSearchQuery, searchQueryText } =
  await importFresh<typeof import("@/lib/search-query")>("lib/search-query.ts");

const DAY = 86_400_000;

describe("parseSearchQuery", () => {
  test("an empty input matches everything", () => {
    expect(parseSearchQuery("   ").root).toBeNull();
  });

  test("space-separated terms all have to match", () => {
    expect(parseSearchQuery("react hooks").root).toEqual({
      kind: "and",
      children: [{ kind: "text", value: "react" }, { kind: "text", value: "hooks" }],
    });
  });

  test("or binds looser than and, in either case", () => {
    expect(parseSearchQuery("a b OR c").root).toEqual({
      kind: "or",
      children: [
        { kind: "and", children: [{ kind: "text", value: "a" }, { kind: "text", value: "b" }] },
        { kind: "text", value: "c" },
      ],
    });
    expect(parseSearchQuery("a or c")).toEqual(parseSearchQuery("a OR c"));
  });

  test("parentheses group, and - or ! negates terms and groups", () => {
    expect(parseSearchQuery("-(a or b) !c").root).toEqual({
      kind: "and",
      children: [
        { kind: "not", child: { kind: "or", children: [{ kind: "text", value: "a" }, { kind: "text", value: "b" }] } },
        { kind: "not", child: { kind: "text", value: "c" } },
      ],
    });
  });

  test("quotes keep a phrase together and a quoted #1 stays text", () => {
    expect(parseSearchQuery('"react hooks" "#1"').root).toEqual({
      kind: "and",
      children: [{ kind: "text", value: "react hooks" }, { kind: "text", value: "#1" }],
    });
  });

  test("qualifiers parse their values", () => {
    expect(parseSearchQuery("#编程/后端").root).toEqual({ kind: "qualifier", qualifier: { type: "tag", path: ["编程", "后端"] } });
    expect(parseSearchQuery('tag:"Read later"').root).toEqual({ kind: "qualifier", qualifier: { type: "tag", path: ["Read later"] } });
    expect(parseSearchQuery('in:"My stuff"').root).toEqual({ kind: "qualifier", qualifier: { type: "in", name: "My stuff" } });
    expect(parseSearchQuery("site:WWW.GitHub.com").root).toEqual({ kind: "qualifier", qualifier: { type: "site", host: "github.com" } });
    expect(parseSearchQuery("url:docs title:Guide").root).toEqual({
      kind: "and",
      children: [
        { kind: "qualifier", qualifier: { type: "url", text: "docs" } },
        { kind: "qualifier", qualifier: { type: "title", text: "Guide" } },
      ],
    });
    expect(parseSearchQuery("is:fav has:notes").root).toEqual({
      kind: "and",
      children: [
        { kind: "qualifier", qualifier: { type: "is", value: "fav" } },
        { kind: "qualifier", qualifier: { type: "has", value: "notes" } },
      ],
    });
    expect(parseSearchQuery("after:2026-10-01").root).toEqual({
      kind: "qualifier", qualifier: { type: "after", date: { year: 2026, month: 10, day: 1 } },
    });
    expect(parseSearchQuery("age:<2w updated:>1y").root).toEqual({
      kind: "and",
      children: [
        { kind: "qualifier", qualifier: { type: "age", comparison: "<", ms: 14 * DAY } },
        { kind: "qualifier", qualifier: { type: "updated", comparison: ">", ms: 365 * DAY } },
      ],
    });
    expect(parseSearchQuery("age:<3m").root).toEqual({ kind: "qualifier", qualifier: { type: "age", comparison: "<", ms: 90 * DAY } });
  });

  test("unknown qualifiers and invalid values are plain text, so pasted URLs still search", () => {
    expect(parseSearchQuery("https://en.wikipedia.org/wiki/Foo_(bar)").root).toEqual({
      kind: "text", value: "https://en.wikipedia.org/wiki/Foo_(bar)",
    });
    expect(parseSearchQuery("is:archived").root).toEqual({ kind: "text", value: "is:archived" });
    expect(parseSearchQuery("after:2026-13-01").root).toEqual({ kind: "text", value: "after:2026-13-01" });
    expect(parseSearchQuery("age:soon").root).toEqual({ kind: "text", value: "age:soon" });
  });

  test("unbalanced quotes and parentheses close at the end, and stray ones are ignored", () => {
    expect(parseSearchQuery('(a or "b c').root).toEqual({
      kind: "or",
      children: [{ kind: "text", value: "a" }, { kind: "text", value: "b c" }],
    });
    expect(parseSearchQuery("a ) or").root).toEqual({ kind: "text", value: "a" });
    expect(parseSearchQuery("()").root).toBeNull();
  });
});

describe("the text sent to the server", () => {
  test("keeps positive words and phrases and drops qualifiers and negated words", () => {
    expect(searchQueryText(parseSearchQuery('react "custom hooks" #dev -vue site:github.com'))).toBe("react custom hooks");
  });

  test("tells whether a query has qualifiers", () => {
    expect(hasQualifiers(parseSearchQuery("react hooks"))).toBe(false);
    expect(hasQualifiers(parseSearchQuery("react -(is:fav)"))).toBe(true);
  });
});

describe("convertKarakeepQuery", () => {
  test("turns list: into in: and keeps the shared qualifiers", () => {
    expect(convertKarakeepQuery('list:"Read later" #dev -is:fav url:docs age:<1w')).toEqual({
      ok: true,
      query: 'in:"Read later" #dev -is:fav url:docs age:<1w',
    });
  });

  test("names the qualifiers TabSlate does not have", () => {
    expect(convertKarakeepQuery("is:archived has:highlights feed:news title:x")).toEqual({
      ok: false,
      unsupported: ["is:archived", "has:highlights", "feed:news"],
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/search-query-parse.test.ts`
Expected: FAIL. Bun cannot find `lib/search-query.ts`.

- [ ] **Step 3: Write the parser**

Create `lib/search-query.ts`:

```ts
export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export type SearchQualifier =
  | { type: "tag"; path: string[] }
  | { type: "in"; name: string }
  | { type: "site"; host: string }
  | { type: "url"; text: string }
  | { type: "title"; text: string }
  | { type: "is"; value: "fav" | "tagged" | "broken" }
  | { type: "has"; value: "notes" | "cover" | "snapshot" }
  | { type: "after"; date: CalendarDate }
  | { type: "before"; date: CalendarDate }
  | { type: "age"; comparison: "<" | ">"; ms: number }
  | { type: "updated"; comparison: "<" | ">"; ms: number };

export type SearchNode =
  | { kind: "and"; children: SearchNode[] }
  | { kind: "or"; children: SearchNode[] }
  | { kind: "not"; child: SearchNode }
  | { kind: "text"; value: string }
  | { kind: "qualifier"; qualifier: SearchQualifier };

export interface SearchQuery {
  /** null for an empty input, which matches everything. */
  root: SearchNode | null;
}

interface TermToken {
  kind: "term";
  text: string;
  /** A quoted phrase: never a qualifier or `or`. */
  quoted: boolean;
  negated: boolean;
}

type Token = { kind: "open" } | { kind: "close" } | { kind: "not" } | TermToken;

const DAY_MS = 86_400_000;
const DURATION_UNITS: Record<string, number> = { d: DAY_MS, w: 7 * DAY_MS, m: 30 * DAY_MS, y: 365 * DAY_MS };

function isSpace(char: string | undefined): boolean {
  return char !== undefined && /\s/.test(char);
}

function readQuoted(input: string, start: number): { text: string; end: number } {
  const close = input.indexOf('"', start);
  const stop = close === -1 ? input.length : close;
  return { text: input.slice(start, stop), end: stop + 1 };
}

/**
 * Splits the input into terms and parentheses. A ")" ends a word only while a
 * group is open, and "(" only opens one at the start of a token, so a pasted
 * URL keeps its parentheses. A missing closing quote ends at the input's end.
 */
function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let depth = 0;
  let index = 0;
  while (index < input.length) {
    const char = input[index];
    if (isSpace(char)) {
      index += 1;
      continue;
    }
    if (char === "(") {
      tokens.push({ kind: "open" });
      depth += 1;
      index += 1;
      continue;
    }
    if (char === ")") {
      if (depth > 0) {
        tokens.push({ kind: "close" });
        depth -= 1;
      }
      index += 1;
      continue;
    }
    let negated = false;
    if ((char === "-" || char === "!") && index + 1 < input.length && !isSpace(input[index + 1])) {
      if (input[index + 1] === "(") {
        tokens.push({ kind: "not" });
        index += 1;
        continue;
      }
      negated = true;
      index += 1;
    }
    if (input[index] === '"') {
      const quoted = readQuoted(input, index + 1);
      tokens.push({ kind: "term", text: quoted.text, quoted: true, negated });
      index = quoted.end;
      continue;
    }
    let word = "";
    while (index < input.length) {
      const current = input[index];
      if (isSpace(current) || (current === ")" && depth > 0)) {
        break;
      }
      if (current === '"' && (word === "#" || (word.length > 1 && word.endsWith(":")))) {
        // A quoted qualifier value: tag:"Read later", in:"My stuff", #"Read later".
        const quoted = readQuoted(input, index + 1);
        word += quoted.text;
        index = quoted.end;
        break;
      }
      word += current;
      index += 1;
    }
    tokens.push({ kind: "term", text: word, quoted: false, negated });
  }
  return tokens;
}

function parseCalendarDate(value: string): CalendarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

function parseDuration(value: string): { comparison: "<" | ">"; ms: number } | null {
  const match = /^([<>])(\d+)([dwmy])$/i.exec(value);
  if (!match) {
    return null;
  }
  const unit = DURATION_UNITS[match[3].toLowerCase()];
  if (unit === undefined) {
    return null;
  }
  return { comparison: match[1] === "<" ? "<" : ">", ms: Number(match[2]) * unit };
}

function tagQualifier(value: string): SearchQualifier | null {
  const path = value.split("/").map((segment) => segment.trim()).filter(Boolean);
  return path.length > 0 ? { type: "tag", path } : null;
}

function parseQualifier(name: string, rawValue: string): SearchQualifier | null {
  const value = rawValue.trim();
  if (!value) {
    return null;
  }
  switch (name) {
    case "tag":
      return tagQualifier(value);
    case "in":
      return { type: "in", name: value };
    case "site": {
      const host = value.toLowerCase().replace(/^www\./, "");
      return host && !/[\s/]/.test(host) ? { type: "site", host } : null;
    }
    case "url":
      return { type: "url", text: value };
    case "title":
      return { type: "title", text: value };
    case "is": {
      const flag = value.toLowerCase();
      return flag === "fav" || flag === "tagged" || flag === "broken" ? { type: "is", value: flag } : null;
    }
    case "has": {
      const field = value.toLowerCase();
      return field === "notes" || field === "cover" || field === "snapshot" ? { type: "has", value: field } : null;
    }
    case "after":
    case "before": {
      const date = parseCalendarDate(value);
      return date ? { type: name, date } : null;
    }
    case "age":
    case "updated": {
      const duration = parseDuration(value);
      return duration ? { type: name, ...duration } : null;
    }
    default:
      return null;
  }
}

function qualifierOf(text: string): SearchQualifier | null {
  if (text.startsWith("#") && text.length > 1) {
    return tagQualifier(text.slice(1));
  }
  const colon = text.indexOf(":");
  if (colon <= 0) {
    return null;
  }
  return parseQualifier(text.slice(0, colon).toLowerCase(), text.slice(colon + 1));
}

function termNode(token: TermToken): SearchNode | null {
  const qualifier = token.quoted ? null : qualifierOf(token.text);
  let node: SearchNode | null = null;
  if (qualifier) {
    node = { kind: "qualifier", qualifier };
  } else if (token.text.trim()) {
    node = { kind: "text", value: token.text.trim() };
  }
  if (!node) {
    return null;
  }
  return token.negated ? { kind: "not", child: node } : node;
}

function combine(kind: "and" | "or", nodes: SearchNode[]): SearchNode {
  const [first] = nodes;
  return nodes.length === 1 && first ? first : { kind, children: nodes };
}

function isOrToken(token: Token): boolean {
  return token.kind === "term" && !token.quoted && !token.negated && token.text.toLowerCase() === "or";
}

class Parser {
  private index = 0;

  constructor(private readonly tokens: Token[]) {}

  parseOr(): SearchNode | null {
    const branches: SearchNode[] = [];
    let terms: SearchNode[] = [];
    while (this.index < this.tokens.length) {
      const token = this.tokens[this.index];
      if (token.kind === "close") {
        break;
      }
      if (isOrToken(token)) {
        // A leading, trailing, or doubled `or` has nothing to join and is skipped.
        this.index += 1;
        if (terms.length > 0) {
          branches.push(combine("and", terms));
          terms = [];
        }
        continue;
      }
      const node = this.parseUnary();
      if (node) {
        terms.push(node);
      }
    }
    if (terms.length > 0) {
      branches.push(combine("and", terms));
    }
    return branches.length > 0 ? combine("or", branches) : null;
  }

  private parseUnary(): SearchNode | null {
    const token = this.tokens[this.index];
    this.index += 1;
    if (token.kind === "not") {
      // The tokenizer only emits `not` right before "(".
      const group = this.parseUnary();
      return group ? { kind: "not", child: group } : null;
    }
    if (token.kind === "open") {
      const inner = this.parseOr();
      if (this.tokens[this.index]?.kind === "close") {
        this.index += 1;
      }
      return inner;
    }
    if (token.kind === "term") {
      return termNode(token);
    }
    return null;
  }
}

/** Parses a search; malformed input degrades to plain text and never throws. */
export function parseSearchQuery(input: string): SearchQuery {
  return { root: new Parser(tokenize(input)).parseOr() };
}

function visitNodes(node: SearchNode | null, negated: boolean, visit: (node: SearchNode, negated: boolean) => void): void {
  if (!node) {
    return;
  }
  visit(node, negated);
  if (node.kind === "not") {
    visitNodes(node.child, !negated, visit);
  } else if (node.kind === "and" || node.kind === "or") {
    for (const child of node.children) {
      visitNodes(child, negated, visit);
    }
  }
}

/** The positive plain words and phrases: what the server and open tabs are searched for. */
export function searchQueryText(query: SearchQuery): string {
  const words: string[] = [];
  visitNodes(query.root, false, (node, negated) => {
    if (node.kind === "text" && !negated) {
      words.push(node.value);
    }
  });
  return words.join(" ");
}

export function hasQualifiers(query: SearchQuery): boolean {
  let found = false;
  visitNodes(query.root, false, (node) => {
    if (node.kind === "qualifier") {
      found = true;
    }
  });
  return found;
}

export type KarakeepConversion = { ok: true; query: string } | { ok: false; unsupported: string[] };

const KARAKEEP_QUALIFIERS = new Set(["is", "has", "url", "title", "tag", "list", "after", "before", "age", "feed", "source"]);
const KARAKEEP_SHARED = new Set(["is:fav", "is:tagged", "has:notes"]);
const KARAKEEP_SHARED_NAMES = new Set(["url", "title", "tag", "after", "before", "age"]);

/**
 * Converts a Karakeep smart list query (F's import). `list:` becomes `in:`; a
 * query with a qualifier TabSlate does not have cannot be converted, and the
 * result names those qualifiers for the import summary.
 */
export function convertKarakeepQuery(input: string): KarakeepConversion {
  const unsupported: string[] = [];
  const parts: string[] = [];
  for (const piece of input.trim().split(/\s+/).filter(Boolean)) {
    const prefix = piece.startsWith("-") || piece.startsWith("!") ? piece[0] : "";
    const body = piece.slice(prefix.length);
    const colon = body.indexOf(":");
    const name = colon > 0 ? body.slice(0, colon).toLowerCase() : "";
    if (!KARAKEEP_QUALIFIERS.has(name)) {
      parts.push(piece);
      continue;
    }
    if (name === "list") {
      parts.push(`${prefix}in:${body.slice(colon + 1)}`);
      continue;
    }
    if (KARAKEEP_SHARED_NAMES.has(name) || KARAKEEP_SHARED.has(body.toLowerCase())) {
      parts.push(piece);
      continue;
    }
    unsupported.push(body);
  }
  return unsupported.length > 0 ? { ok: false, unsupported } : { ok: true, query: parts.join(" ") };
}
```

`convertKarakeepQuery` splits on whitespace, so a quoted value with spaces such as `list:"Read later"` arrives as two pieces, `list:"Read` and `later"`. They are rejoined unchanged, which keeps the quotes balanced.

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test test/search-query-parse.test.ts`
Expected: PASS, 12 tests.

- [ ] **Step 5: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add lib/search-query.ts test/search-query-parse.test.ts
git commit -m "feat(search): parse the search syntax into a syntax tree

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/search-query.ts test/search-query-parse.test.ts
```

---

### Task 2: Matching bookmarks

**Files:**
- Modify: `lib/search-query.ts`
- Test: `test/search-query-match.test.ts`

**Interfaces:**
- Consumes: Task 1's `SearchQuery`, `SearchNode`, `SearchQualifier`; `TagTree`, `tagPath`, and `tagDescendants` from `lib/tag-tree.ts`; `normalizeTagName` from `lib/tag-name.ts`; `bookmarkCreatedAtTime` from `lib/bookmark-utils.ts`.
- Produces:
  - `interface SnapshotLookup { hasSnapshot(bookmarkId): boolean; isPossiblyBroken(bookmarkId): boolean }`;
  - `interface SearchContext { tree: TagTree; collections: readonly Collection[]; snapshots?: SnapshotLookup; dayStart?: (year, month, day) => number }`;
  - `interface MatchOptions { assumeTextMatches?: boolean }`;
  - `type BookmarkMatcher = (bookmark: Bookmark, options?: MatchOptions) => boolean`;
  - `compileSearchQuery(query, context, now = Date.now()): BookmarkMatcher`, which resolves tag paths and collection names once per query;
  - `matchesSearchQuery(bookmark, query, context, now = Date.now()): boolean`.

- [ ] **Step 1: Write the failing test**

Create `test/search-query-match.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";
import { makeBookmark, makeCollection, makeTag } from "./helpers/library-fixtures";
import type { SearchContext } from "@/lib/search-query";
import type { Bookmark } from "@/lib/types";

const { buildTagTree } = await importFresh<typeof import("@/lib/tag-tree")>("lib/tag-tree.ts");
const search = await importFresh<typeof import("@/lib/search-query")>("lib/search-query.ts");

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 9, 25, 12);
const tree = buildTagTree([
  makeTag("prog", "编程"),
  makeTag("backend", "后端", { parentId: "prog" }),
  makeTag("go", "Go", { parentId: "backend" }),
  makeTag("loose", "后端"),
], "en");
const context: SearchContext = {
  tree,
  collections: [makeCollection("reading", "home", { name: "Reading List" }), makeCollection("work", "home", { name: "Work" })],
  dayStart: (year, month, day) => Date.UTC(year, month - 1, day),
};

function matches(input: string, bookmark: Bookmark, extra: Partial<SearchContext> = {}): boolean {
  return search.matchesSearchQuery(bookmark, search.parseSearchQuery(input), { ...context, ...extra }, NOW);
}

describe("text", () => {
  const guide = makeBookmark("guide", { title: "React Hooks guide", notes: "Kubernetes notes" });

  test("every word has to appear in the title, URL, description, or notes", () => {
    expect(matches("react guide", guide)).toBe(true);
    expect(matches("REACT", guide)).toBe(true);
    expect(matches("react vue", guide)).toBe(false);
    expect(matches("kubernetes", guide)).toBe(true);
    expect(matches("example.com", guide)).toBe(true);
  });

  test("a quoted phrase has to appear as written", () => {
    expect(matches('"hooks guide"', guide)).toBe(true);
    expect(matches('"guide hooks"', guide)).toBe(false);
  });

  test("or, negation, and groups combine terms", () => {
    expect(matches("vue or react", guide)).toBe(true);
    expect(matches("-react", guide)).toBe(false);
    expect(matches("-(vue or angular) react", guide)).toBe(true);
  });

  test("an empty query matches everything", () => {
    expect(matches("", guide)).toBe(true);
  });
});

describe("qualifiers", () => {
  test("#tag matches the tag and its descendants by the end of its path", () => {
    const go = makeBookmark("go-bookmark", { tags: ["go"] });
    const loose = makeBookmark("loose-bookmark", { tags: ["loose"] });
    expect(matches("#编程", go)).toBe(true);
    expect(matches("#后端", go)).toBe(true);
    expect(matches("#编程/后端", go)).toBe(true);
    expect(matches("#后端/go", go)).toBe(true);
    expect(matches("#GO", go)).toBe(true);
    expect(matches('tag:"编程"', go)).toBe(true);
    expect(matches("#编程/后端", loose)).toBe(false);
    expect(matches("#后端", loose)).toBe(true);
  });

  test("unknown tags and collections match nothing for that part", () => {
    const react = makeBookmark("react", { title: "React" });
    expect(matches("#gone", react)).toBe(false);
    expect(matches("#gone or react", react)).toBe(true);
    expect(matches("in:missing", react)).toBe(false);
  });

  test("in: matches the active workspace's collection names, ignoring case", () => {
    const saved = makeBookmark("saved", { collectionId: "reading" });
    expect(matches('in:"reading list"', saved)).toBe(true);
    expect(matches("in:Work", saved)).toBe(false);
  });

  test("site: matches the host and its subdomains, ignoring www.", () => {
    const docs = makeBookmark("docs", { url: "https://www.docs.github.com/actions" });
    expect(matches("site:github.com", docs)).toBe(true);
    expect(matches("site:docs.github.com", docs)).toBe(true);
    expect(matches("site:www.github.com", makeBookmark("home", { url: "https://github.com/" }))).toBe(true);
    expect(matches("site:hub.com", docs)).toBe(false);
    expect(matches("site:github.com", makeBookmark("broken-url", { url: "not a url" }))).toBe(false);
  });

  test("url: and title: look at one field each", () => {
    const docs = makeBookmark("docs", { title: "Actions guide", url: "https://github.com/docs" });
    expect(matches("url:docs", docs)).toBe(true);
    expect(matches("url:guide", docs)).toBe(false);
    expect(matches("title:guide", docs)).toBe(true);
    expect(matches("title:docs", docs)).toBe(false);
  });

  test("is:fav, is:tagged, has:notes, and has:cover", () => {
    expect(matches("is:fav", makeBookmark("fav", { isFavorite: true }))).toBe(true);
    expect(matches("is:fav", makeBookmark("plain"))).toBe(false);
    expect(matches("is:tagged", makeBookmark("tagged", { tags: ["go"] }))).toBe(true);
    expect(matches("is:tagged", makeBookmark("stale-tag", { tags: ["deleted-tag"] }))).toBe(false);
    expect(matches("has:notes", makeBookmark("noted", { notes: "why" }))).toBe(true);
    expect(matches("has:notes", makeBookmark("blank-notes", { notes: "   " }))).toBe(false);
    expect(matches("has:cover", makeBookmark("covered", { imageUrl: "https://example.com/c.png" }))).toBe(true);
    expect(matches("has:cover", makeBookmark("cleared", { imageUrl: "" }))).toBe(false);
  });

  test("has:snapshot and is:broken match nothing without snapshots, and ask the lookup with them", () => {
    const page = makeBookmark("page");
    expect(matches("has:snapshot", page)).toBe(false);
    expect(matches("is:broken", page)).toBe(false);
    const snapshots = { hasSnapshot: (id: string) => id === "page", isPossiblyBroken: (id: string) => id === "page" };
    expect(matches("has:snapshot", page, { snapshots })).toBe(true);
    expect(matches("is:broken", page, { snapshots })).toBe(true);
  });
});

describe("dates", () => {
  // 2026-10-01 16:30 UTC is already 2026-10-02 in UTC+8.
  const lateUtc = makeBookmark("late", { createdAt: "2026-10-01T16:30:00.000Z" });
  const utc8 = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day) - 8 * 3_600_000;

  test("after: and before: compare with local day boundaries", () => {
    expect(matches("after:2026-10-02", lateUtc)).toBe(false);
    expect(matches("before:2026-10-01", lateUtc)).toBe(true);
    expect(matches("after:2026-10-02", lateUtc, { dayStart: utc8 })).toBe(true);
    expect(matches("before:2026-10-01", lateUtc, { dayStart: utc8 })).toBe(false);
    expect(matches("after:2026-10-01 before:2026-10-01", lateUtc)).toBe(true);
  });

  test("age: compares the creation time with now in days, weeks, months, and years", () => {
    const recent = makeBookmark("recent", { createdAt: new Date(NOW - 5 * DAY).toISOString() });
    expect(matches("age:<1w", recent)).toBe(true);
    expect(matches("age:>3d", recent)).toBe(true);
    expect(matches("age:>1w", recent)).toBe(false);
    expect(matches("age:<1m", recent)).toBe(true);
    expect(matches("age:>1y", recent)).toBe(false);
  });

  test("updated: uses the edit time, or the creation time without one", () => {
    const edited = makeBookmark("edited", { createdAt: new Date(NOW - 400 * DAY).toISOString(), updatedAt: NOW - 40 * DAY });
    expect(matches("updated:>1m", edited)).toBe(true);
    expect(matches("updated:<1m", edited)).toBe(false);
    const fresh = makeBookmark("fresh", { createdAt: new Date(NOW - 2 * DAY).toISOString() });
    expect(matches("updated:<1w", fresh)).toBe(true);
  });
});

describe("server results", () => {
  test("assumeTextMatches trusts the server for words but still checks qualifiers and negated words", () => {
    const matcher = search.compileSearchQuery(search.parseSearchQuery("reakt #go -vue"), context, NOW);
    const tagged = makeBookmark("tagged", { title: "React", tags: ["go"] });
    expect(matcher(tagged)).toBe(false);
    expect(matcher(tagged, { assumeTextMatches: true })).toBe(true);
    expect(matcher(makeBookmark("vue", { title: "Vue", tags: ["go"] }), { assumeTextMatches: true })).toBe(false);
    expect(matcher(makeBookmark("untagged", { title: "React" }), { assumeTextMatches: true })).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test test/search-query-match.test.ts`
Expected: FAIL with `search.matchesSearchQuery is not a function`.

- [ ] **Step 3: Write the matcher**

In `lib/search-query.ts`, replace:

```ts
export interface CalendarDate {
```

with:

```ts
import { bookmarkCreatedAtTime } from "@/lib/bookmark-utils";
import { normalizeTagName } from "@/lib/tag-name";
import { tagDescendants, tagPath, type TagTree } from "@/lib/tag-tree";
import type { Bookmark, Collection } from "@/lib/types";

export interface CalendarDate {
```

Then append to the end of `lib/search-query.ts`:

```ts

/** Web snapshots (C2): which bookmarks have a ready snapshot, and which look broken. */
export interface SnapshotLookup {
  hasSnapshot: (bookmarkId: string) => boolean;
  isPossiblyBroken: (bookmarkId: string) => boolean;
}

export interface SearchContext {
  tree: TagTree;
  /** The active workspace's collections, in any state; `in:` matches their names. */
  collections: readonly Collection[];
  /** Missing until the server supports snapshots; has:snapshot and is:broken then match nothing. */
  snapshots?: SnapshotLookup;
  /** The start of a local calendar day in Unix ms; the browser's time zone unless given. */
  dayStart?: (year: number, month: number, day: number) => number;
}

export interface MatchOptions {
  /** Server search already matched the words, typo-tolerantly; only qualifiers and negated words are checked. */
  assumeTextMatches?: boolean;
}

export type BookmarkMatcher = (bookmark: Bookmark, options?: MatchOptions) => boolean;

function localDayStart(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day).getTime();
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Tags whose path ends with the given names, with their descendants. */
function tagIdsForPath(tree: TagTree, path: readonly string[]): Set<string> {
  const wanted = path.map(normalizeTagName);
  const ids = new Set<string>();
  for (const id of tree.tagsById.keys()) {
    const names = tagPath(tree, id).map((tag) => normalizeTagName(tag.name));
    if (names.length < wanted.length) {
      continue;
    }
    const tail = names.slice(names.length - wanted.length);
    if (tail.every((name, index) => name === wanted[index])) {
      for (const descendant of tagDescendants(tree, id)) {
        ids.add(descendant);
      }
    }
  }
  return ids;
}

function compileQualifier(qualifier: SearchQualifier, context: SearchContext, now: number): BookmarkMatcher {
  const dayStart = context.dayStart ?? localDayStart;
  const createdAt = (bookmark: Bookmark) => bookmarkCreatedAtTime(bookmark.createdAt);
  switch (qualifier.type) {
    case "tag": {
      const ids = tagIdsForPath(context.tree, qualifier.path);
      return (bookmark) => bookmark.tags.some((id) => ids.has(id));
    }
    case "in": {
      const name = qualifier.name.toLowerCase();
      const ids = new Set(
        context.collections.filter((collection) => collection.name.toLowerCase() === name).map((collection) => collection.id),
      );
      return (bookmark) => ids.has(bookmark.collectionId);
    }
    case "site":
      return (bookmark) => {
        const host = hostOf(bookmark.url);
        return host !== "" && (host === qualifier.host || host.endsWith(`.${qualifier.host}`));
      };
    case "url": {
      const text = qualifier.text.toLowerCase();
      return (bookmark) => bookmark.url.toLowerCase().includes(text);
    }
    case "title": {
      const text = qualifier.text.toLowerCase();
      return (bookmark) => bookmark.title.toLowerCase().includes(text);
    }
    case "is":
      if (qualifier.value === "fav") {
        return (bookmark) => bookmark.isFavorite;
      }
      if (qualifier.value === "tagged") {
        return (bookmark) => bookmark.tags.some((id) => context.tree.tagsById.has(id));
      }
      return (bookmark) => context.snapshots?.isPossiblyBroken(bookmark.id) === true;
    case "has":
      if (qualifier.value === "notes") {
        return (bookmark) => (bookmark.notes ?? "").trim() !== "";
      }
      if (qualifier.value === "cover") {
        return (bookmark) => (bookmark.imageUrl ?? "") !== "";
      }
      return (bookmark) => context.snapshots?.hasSnapshot(bookmark.id) === true;
    case "after": {
      const start = dayStart(qualifier.date.year, qualifier.date.month, qualifier.date.day);
      return (bookmark) => createdAt(bookmark) >= start;
    }
    case "before": {
      // "On or before" includes the whole day, so compare with the start of the next one.
      const end = dayStart(qualifier.date.year, qualifier.date.month, qualifier.date.day + 1);
      return (bookmark) => createdAt(bookmark) < end;
    }
    case "age":
    case "updated": {
      const timeOf = qualifier.type === "age"
        ? createdAt
        : (bookmark: Bookmark) => bookmark.updatedAt ?? createdAt(bookmark);
      const { comparison, ms } = qualifier;
      return (bookmark) => (comparison === "<" ? now - timeOf(bookmark) < ms : now - timeOf(bookmark) > ms);
    }
  }
}

/**
 * Compiles a query against one context into a predicate. Tag paths and
 * collection names are resolved once here, so testing a bookmark is cheap.
 */
export function compileSearchQuery(query: SearchQuery, context: SearchContext, now: number = Date.now()): BookmarkMatcher {
  const root = query.root;
  if (!root) {
    return () => true;
  }
  const texts = new WeakMap<Bookmark, string>();
  const textOf = (bookmark: Bookmark): string => {
    let text = texts.get(bookmark);
    if (text === undefined) {
      text = [bookmark.title, bookmark.url, bookmark.description, bookmark.notes ?? ""].join("\n").toLowerCase();
      texts.set(bookmark, text);
    }
    return text;
  };
  const compile = (node: SearchNode, negated: boolean): BookmarkMatcher => {
    switch (node.kind) {
      case "and": {
        const parts = node.children.map((child) => compile(child, negated));
        return (bookmark, options) => parts.every((part) => part(bookmark, options));
      }
      case "or": {
        const parts = node.children.map((child) => compile(child, negated));
        return (bookmark, options) => parts.some((part) => part(bookmark, options));
      }
      case "not": {
        const inner = compile(node.child, !negated);
        return (bookmark, options) => !inner(bookmark, options);
      }
      case "text": {
        const needle = node.value.toLowerCase();
        if (negated) {
          return (bookmark) => textOf(bookmark).includes(needle);
        }
        return (bookmark, options) => options?.assumeTextMatches === true || textOf(bookmark).includes(needle);
      }
      case "qualifier":
        return compileQualifier(node.qualifier, context, now);
    }
  };
  return compile(root, false);
}

export function matchesSearchQuery(bookmark: Bookmark, query: SearchQuery, context: SearchContext, now: number = Date.now()): boolean {
  return compileSearchQuery(query, context, now)(bookmark);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test test/search-query-match.test.ts test/search-query-parse.test.ts`
Expected: PASS, 15 and 12 tests.

- [ ] **Step 5: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add lib/search-query.ts test/search-query-match.test.ts
git commit -m "feat(search): match bookmarks against search queries

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/search-query.ts test/search-query-match.test.ts
```

---

### Task 3: Lists filter with the parsed query

**Files:**
- Create: `hooks/use-search-context.ts`, `hooks/use-list-search.ts`, `components/dashboard/search/search-filter-chip.tsx`
- Modify: `store/bookmarks-store.ts`, `components/dashboard/content/index.tsx`, `components/dashboard/favorites-content.tsx`, `components/dashboard/archive-content.tsx`, `components/dashboard/trash-content.tsx`, `components/dashboard/shared/active-filter-chips.tsx`, both `messages.json`, `test/bookmark-sync-fields.test.ts`
- Test: `test/list-search.test.tsx`, `test/search-i18n.test.ts`

**Interfaces:**
- Consumes: Task 2's `compileSearchQuery`, `parseSearchQuery`, `SearchContext`, `BookmarkMatcher`; `useTagTree()`; `getCollectionsUnderActiveWorkspace` from `lib/workspace-visibility.ts`.
- Produces:
  - `useSearchContext(): SearchContext`;
  - `useListSearch(): BookmarkMatcher | undefined`, the applied list filter (`useBookmarksStore.searchQuery`) as a predicate;
  - `SearchFilterChip`, which shows nothing without a list filter;
  - the store's four list getters, which no longer read `searchQuery`.
- Archive and Trash while a filter is applied:
  - individual bookmarks are filtered;
  - a collection is shown, whole, when any of its bookmarks matches;
  - trashed groups are hidden, and so is "Empty trash";
  - select all, the counts, and the empty state follow what is shown;
  - restoring or deleting a collection still acts on all of it.

- [ ] **Step 1: Write the failing tests**

Create `test/list-search.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { DashboardUiStateProvider } from "@/components/dashboard/layout/dashboard-ui-state";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, countsByCollection, makeBookmark, makeCollection, makeTag, makeWorkspace } from "./helpers/library-fixtures";
import { installMeasuredVirtualizer, installQuietTabsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let view: RenderResult | null = null;
let BookmarksContent: typeof import("@/components/dashboard/content").BookmarksContent;
let FavoritesContent: typeof import("@/components/dashboard/favorites-content").FavoritesContent;
let ArchiveContent: typeof import("@/components/dashboard/archive-content").ArchiveContent;
let TrashContent: typeof import("@/components/dashboard/trash-content").TrashContent;

const shown = (id: string) => document.querySelector(`[data-bookmark-id="${id}"]`) !== null || document.body.textContent?.includes(`title-${id}`) === true;

beforeAll(async () => {
  setupDom();
  Reflect.set(globalThis, "chrome", { commands: { getAll: async () => [] } });
  app = await installAppModules(replacer);
  await replacer.replace("@/lib/auth-storage-adapter", {
    authStorageAdapter: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  const ads = await importFresh<typeof import("@/store/ads-store")>("store/ads-store.ts");
  ads.useAdsStore.setState({ fetchedAt: Date.now() });
  await replacer.replace("@/store/ads-store", ads);
  await installMeasuredVirtualizer(replacer);
  await installQuietTabsStore(replacer);
  ({ BookmarksContent } = await importFresh<typeof import("@/components/dashboard/content")>("components/dashboard/content/index.tsx"));
  ({ FavoritesContent } = await import("@/components/dashboard/favorites-content"));
  ({ ArchiveContent } = await import("@/components/dashboard/archive-content"));
  ({ TrashContent } = await import("@/components/dashboard/trash-content"));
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
  const bookmarks = [
    makeBookmark("react", { title: "title-react", collectionId: "reading", tags: ["dev"], isFavorite: true }),
    makeBookmark("cake", { title: "title-cake", collectionId: "reading", isFavorite: true }),
  ];
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home", workspaces: [makeWorkspace("home")],
    collections: [
      makeCollection("reading", "home", { isDefault: true, name: "Reading" }),
      makeCollection("kept", "home", { name: "Kept", archivedAt: 1 }),
      makeCollection("dropped", "home", { name: "Dropped", archivedAt: 1 }),
      makeCollection("binned", "home", { name: "Binned", deletedAt: 1 }),
    ],
    tags: [makeTag("dev", "dev")],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(bookmarks), countsByCollection: countsByCollection(bookmarks),
    selectedCollection: "all", selectedTags: [], filterType: "all", searchQuery: "", sortBy: "alpha-az", viewMode: "grid", highlightedBookmarkId: null,
    _archivedLoaded: true, _trashedLoaded: true,
    archivedBookmarks: [
      makeBookmark("archived-react", { title: "title-archived-react", tags: ["dev"] }),
      makeBookmark("archived-cake", { title: "title-archived-cake" }),
      makeBookmark("in-kept-react", { title: "title-in-kept-react", collectionId: "kept", tags: ["dev"] }),
      makeBookmark("in-kept-cake", { title: "title-in-kept-cake", collectionId: "kept" }),
      makeBookmark("in-dropped-cake", { title: "title-in-dropped-cake", collectionId: "dropped" }),
    ],
    trashedBookmarks: [
      makeBookmark("trashed-react", { title: "title-trashed-react", tags: ["dev"] }),
      makeBookmark("trashed-cake", { title: "title-trashed-cake" }),
      makeBookmark("in-binned-cake", { title: "title-in-binned-cake", collectionId: "binned" }),
    ],
  });
});

function page(element: Parameters<typeof createElement>[0]) {
  return createElement(DashboardUiStateProvider, null, createElement(MemoryRouter, null, createElement(element)));
}

describe("the applied list filter", () => {
  test("filters the bookmark list with the syntax and shows a removable chip", async () => {
    view = render(app, page(BookmarksContent));
    act(() => { app.useBookmarksStore.setState({ searchQuery: "#dev" }); });
    await wait(0);
    expect(shown("react")).toBe(true);
    expect(shown("cake")).toBe(false);
    click(getBySelector('[aria-label="searchFilter_remove[#dev]"]'));
    await wait(0);
    expect(app.useBookmarksStore.getState().searchQuery).toBe("");
    expect(shown("cake")).toBe(true);
  });

  test("filters Favorites, and clear all clears it", async () => {
    app.useBookmarksStore.setState({ searchQuery: "-#dev" });
    view = render(app, page(FavoritesContent));
    await wait(0);
    expect(shown("cake")).toBe(true);
    expect(shown("react")).toBe(false);
    click(getByText("activeFilterChips_clearAll"));
    await wait(0);
    expect(app.useBookmarksStore.getState().searchQuery).toBe("");
  });

  test("Archive shows matching bookmarks and the collections with a match", async () => {
    app.useBookmarksStore.setState({ searchQuery: "#dev" });
    view = render(app, page(ArchiveContent));
    await wait(0);
    expect(shown("archived-react")).toBe(true);
    expect(shown("archived-cake")).toBe(false);
    expect(document.body.textContent).toContain("Kept");
    expect(document.body.textContent?.includes("Dropped")).toBe(false);
    act(() => { app.useBookmarksStore.setState({ searchQuery: "nothing-matches" }); });
    await wait(0);
    expect(document.body.textContent).toContain("dashboard_noMatchesTitle");
  });

  test("Trash hides Empty trash, groups, and collections without a match while filtering", async () => {
    app.useBookmarksStore.setState({ searchQuery: "#dev" });
    view = render(app, page(TrashContent));
    await wait(0);
    expect(shown("trashed-react")).toBe(true);
    expect(shown("trashed-cake")).toBe(false);
    expect(document.body.textContent?.includes("Binned")).toBe(false);
    expect(document.body.textContent?.includes("trashContent_emptyTrash")).toBe(false);
    act(() => { app.useBookmarksStore.setState({ searchQuery: "" }); });
    await wait(0);
    expect(document.body.textContent).toContain("trashContent_emptyTrash");
    expect(document.body.textContent).toContain("Binned");
  });
});
```

Create `test/search-i18n.test.ts`:

```ts
// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";

const SEARCH_KEYS = [
  "searchFilter_chip",
  "searchFilter_remove",
];

describe("search syntax locale messages", () => {
  test("every search string exists in English and Simplified Chinese", () => {
    const english: Record<string, { message: string } | undefined> = en;
    const chinese: Record<string, { message: string } | undefined> = zhCN;
    expect(SEARCH_KEYS.filter((key) => !english[key]?.message || !chinese[key]?.message)).toEqual([]);
  });
});
```

In `test/bookmark-sync-fields.test.ts`, replace:

```ts
test("search also matches notes", () => {
  seed([
    makeBookmark("noted", { collectionId: "reading", notes: "Kubernetes deep dive" }),
    makeBookmark("plain", { collectionId: "reading" }),
  ]);
  harness.useBookmarksStore.setState({ searchQuery: "kubernetes" });
  expect(store().getFilteredBookmarks(new Set(["reading"])).map((bookmark) => bookmark.id)).toEqual(["noted"]);
});
```

with:

```ts
test("the list getter leaves searching to the views", () => {
  seed([
    makeBookmark("noted", { collectionId: "reading", notes: "Kubernetes deep dive" }),
    makeBookmark("plain", { collectionId: "reading" }),
  ]);
  harness.useBookmarksStore.setState({ searchQuery: "kubernetes" });
  expect(store().getFilteredBookmarks(new Set(["reading"])).map((bookmark) => bookmark.id).sort()).toEqual(["noted", "plain"]);
});
```

(The notes match itself is covered by `test/search-query-match.test.ts`.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/list-search.test.tsx test/search-i18n.test.ts test/bookmark-sync-fields.test.ts`
Expected: FAIL.
- In `list-search`: the `#dev` filter is a plain substring today, which matches neither title, and nothing renders a `searchFilter_remove` chip.
- `search-i18n` reports both keys missing.
- The getter test fails, because the getter still filters.

- [ ] **Step 3: Stop searching in the store**

In `store/bookmarks-store.ts`, replace:

```ts
function applySearch(bookmarks: Bookmark[], query: string): Bookmark[] {
  if (!query) { return bookmarks; }
  const lower = query.toLowerCase();
  return bookmarks.filter(
    (b) =>
      b.title.toLowerCase().includes(lower) ||
      b.description.toLowerCase().includes(lower) ||
      b.url.toLowerCase().includes(lower) ||
      (b.notes ?? "").toLowerCase().includes(lower)
  );
}

```

with nothing (delete it).

Also in `store/bookmarks-store.ts`, replace:

```ts
            filtered = filtered.filter((b) => b.tags.length === 0);
            break;
        }

        return sortBookmarks(applySearch(filtered, state.searchQuery), state.sortBy);
      },

      getFavoriteBookmarks: () => {
        const state = get();
        const filtered = Array.from(state.bookmarks.values()).filter((b) => b.isFavorite);
        return sortBookmarks(applySearch(filtered, state.searchQuery), state.sortBy);
      },

      getArchivedBookmarks: () => {
        const state = get();
        return applySearch([...state.archivedBookmarks], state.searchQuery)
          .sort(compareBookmarksNewestFirst);
      },

      getTrashedBookmarks: () => {
        const state = get();
        return applySearch([...state.trashedBookmarks], state.searchQuery)
          .sort(compareBookmarksTrashedFirst);
      },
```

with:

```ts
            filtered = filtered.filter((b) => b.tags.length === 0);
            break;
        }

        // The views filter with the parsed searchQuery (hooks/use-list-search.ts).
        return sortBookmarks(filtered, state.sortBy);
      },

      getFavoriteBookmarks: () => {
        const state = get();
        const filtered = Array.from(state.bookmarks.values()).filter((b) => b.isFavorite);
        return sortBookmarks(filtered, state.sortBy);
      },

      getArchivedBookmarks: () => {
        const state = get();
        return [...state.archivedBookmarks].sort(compareBookmarksNewestFirst);
      },

      getTrashedBookmarks: () => {
        const state = get();
        return [...state.trashedBookmarks].sort(compareBookmarksTrashedFirst);
      },
```

- [ ] **Step 4: Write the hooks and the chip**

Create `hooks/use-search-context.ts`:

```ts
import * as React from "react";
import { useTagTree } from "@/hooks/use-tag-tree";
import type { SearchContext } from "@/lib/search-query";
import { getCollectionsUnderActiveWorkspace } from "@/lib/workspace-visibility";
import { useWorkspaceStore } from "@/store/workspace-store";

/** What the search syntax needs to know: the tag tree and the active workspace's collections. */
export function useSearchContext(): SearchContext {
  const tree = useTagTree();
  const collections = useWorkspaceStore((s) => s.collections);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const workspaceCollections = React.useMemo(
    () => getCollectionsUnderActiveWorkspace(activeWorkspaceId, workspaces, collections),
    [activeWorkspaceId, workspaces, collections],
  );
  return React.useMemo(() => ({ tree, collections: workspaceCollections }), [tree, workspaceCollections]);
}
```

If `store/snapshots-store.ts` exists (C2-4 has landed), write this version instead, so `has:snapshot` and `is:broken` work:

```ts
import * as React from "react";
import { useTagTree } from "@/hooks/use-tag-tree";
import type { SearchContext, SnapshotLookup } from "@/lib/search-query";
import { hasSnapshot, isPossiblyBroken } from "@/lib/snapshots";
import { getCollectionsUnderActiveWorkspace } from "@/lib/workspace-visibility";
import { useSnapshotsStore } from "@/store/snapshots-store";
import { useWorkspaceStore } from "@/store/workspace-store";

/** What the search syntax needs to know: the tag tree, the active workspace's collections, and snapshots. */
export function useSearchContext(): SearchContext {
  const tree = useTagTree();
  const collections = useWorkspaceStore((s) => s.collections);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const snapshots = useSnapshotsStore((s) => s.snapshots);
  const supported = useSnapshotsStore((s) => s.supported);
  const workspaceCollections = React.useMemo(
    () => getCollectionsUnderActiveWorkspace(activeWorkspaceId, workspaces, collections),
    [activeWorkspaceId, workspaces, collections],
  );
  const lookup = React.useMemo<SnapshotLookup | undefined>(() => (supported
    ? {
      hasSnapshot: (bookmarkId) => hasSnapshot(snapshots.get(bookmarkId)),
      isPossiblyBroken: (bookmarkId) => isPossiblyBroken(snapshots.get(bookmarkId)),
    }
    : undefined), [snapshots, supported]);
  return React.useMemo(
    () => ({ tree, collections: workspaceCollections, snapshots: lookup }),
    [tree, workspaceCollections, lookup],
  );
}
```

Create `hooks/use-list-search.ts`:

```ts
import * as React from "react";
import { useSearchContext } from "@/hooks/use-search-context";
import { compileSearchQuery, parseSearchQuery, type BookmarkMatcher } from "@/lib/search-query";
import { useBookmarksStore } from "@/store/bookmarks-store";

/** The applied list filter (`searchQuery`) as a predicate; undefined without one. */
export function useListSearch(): BookmarkMatcher | undefined {
  const searchQuery = useBookmarksStore((s) => s.searchQuery);
  const context = useSearchContext();
  return React.useMemo(() => {
    const query = parseSearchQuery(searchQuery);
    return query.root ? compileSearchQuery(query, context) : undefined;
  }, [searchQuery, context]);
}
```

Create `components/dashboard/search/search-filter-chip.tsx`:

```tsx
import { X } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { useBookmarksStore } from "@/store/bookmarks-store";

/** The applied list filter as a removable chip; nothing without one. */
export function SearchFilterChip() {
  const { t } = useTranslation();
  const searchQuery = useBookmarksStore((s) => s.searchQuery);
  const setSearchQuery = useBookmarksStore((s) => s.setSearchQuery);
  if (!searchQuery) {
    return null;
  }
  const handleRemove = () => {
    setSearchQuery("");
  };
  return (
    <span className="inline-flex max-w-xs items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
      <span className="truncate">{t("searchFilter_chip", [searchQuery])}</span>
      <button
        type="button"
        aria-label={t("searchFilter_remove", [searchQuery])}
        onClick={handleRemove}
        className="shrink-0 rounded-full p-0.5 hover:bg-primary/20"
      >
        <X className="size-3" />
      </button>
    </span>
  );
}
```

- [ ] **Step 5: Show the chip with the other filters**

In `components/dashboard/shared/active-filter-chips.tsx`, replace:

```tsx
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
```

with:

```tsx
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SearchFilterChip } from "@/components/dashboard/search/search-filter-chip";
```

Also in `components/dashboard/shared/active-filter-chips.tsx`, replace:

```tsx
  const setFilterType = useBookmarksStore((s) => s.setFilterType);
  const tags = useWorkspaceStore((s) => s.tags);
```

with:

```tsx
  const setFilterType = useBookmarksStore((s) => s.setFilterType);
  const searchQuery = useBookmarksStore((s) => s.searchQuery);
  const setSearchQuery = useBookmarksStore((s) => s.setSearchQuery);
  const tags = useWorkspaceStore((s) => s.tags);
```

Also in `components/dashboard/shared/active-filter-chips.tsx`, replace:

```tsx
  if (activeTags.length === 0 && filterType === "all") {
    return null;
  }

  const handleClearAll = () => {
    clearTags();
    if (includeTypeFilter) {
      setFilterType("all");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
```

with:

```tsx
  if (activeTags.length === 0 && filterType === "all" && !searchQuery) {
    return null;
  }

  const handleClearAll = () => {
    clearTags();
    setSearchQuery("");
    if (includeTypeFilter) {
      setFilterType("all");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchFilterChip />
```

- [ ] **Step 6: Filter the bookmark list and Favorites**

In `components/dashboard/content/index.tsx`, replace:

```tsx
import { useTagTree } from "@/hooks/use-tag-tree";
```

with:

```tsx
import { useTagTree } from "@/hooks/use-tag-tree";
import { useListSearch } from "@/hooks/use-list-search";
```

Also in `components/dashboard/content/index.tsx`, replace:

```tsx
  const filteredBookmarks = React.useMemo(
    () => getFilteredBookmarks(workspaceCollectionIds, expandedTagIds),
    [bookmarks, selectedCollection, selectedTags, filterType, searchQuery, sortBy, workspaceCollectionIds, expandedTagIds]
  );
```

with:

```tsx
  const unsearchedBookmarks = React.useMemo(
    () => getFilteredBookmarks(workspaceCollectionIds, expandedTagIds),
    [bookmarks, selectedCollection, selectedTags, filterType, sortBy, workspaceCollectionIds, expandedTagIds]
  );
  const listMatches = useListSearch();
  const filteredBookmarks = React.useMemo(
    () => (listMatches ? unsearchedBookmarks.filter((bookmark) => listMatches(bookmark)) : unsearchedBookmarks),
    [unsearchedBookmarks, listMatches],
  );
```

In `components/dashboard/favorites-content.tsx`, replace:

```tsx
import { expandTagSelection } from "@/lib/tag-tree";
```

with:

```tsx
import { expandTagSelection } from "@/lib/tag-tree";
import { useListSearch } from "@/hooks/use-list-search";
```

Also in `components/dashboard/favorites-content.tsx`, replace:

```tsx
  const selectedTags = useBookmarksStore(s => s.selectedTags);
  const clearTags = useBookmarksStore(s => s.clearTags);
```

with:

```tsx
  const selectedTags = useBookmarksStore(s => s.selectedTags);
  const clearTags = useBookmarksStore(s => s.clearTags);
  const searchQuery = useBookmarksStore(s => s.searchQuery);
  const setSearchQuery = useBookmarksStore(s => s.setSearchQuery);
```

Also in `components/dashboard/favorites-content.tsx`, replace:

```tsx
  const favoriteBookmarks = React.useMemo(
    () => sortBookmarks(
      selectedTags.length === 0
        ? allFavorites
        : allFavorites.filter(b => b.tags.some(tag => expandedTagIds.has(tag))),
      sortBy,
    ),
    [allFavorites, selectedTags, expandedTagIds, sortBy]
  );
```

with:

```tsx
  const tagFilteredFavorites = React.useMemo(
    () => sortBookmarks(
      selectedTags.length === 0
        ? allFavorites
        : allFavorites.filter(b => b.tags.some(tag => expandedTagIds.has(tag))),
      sortBy,
    ),
    [allFavorites, selectedTags, expandedTagIds, sortBy]
  );
  const listMatches = useListSearch();
  const favoriteBookmarks = React.useMemo(
    () => (listMatches ? tagFilteredFavorites.filter((bookmark) => listMatches(bookmark)) : tagFilteredFavorites),
    [tagFilteredFavorites, listMatches],
  );
  const isFiltered = selectedTags.length > 0 || searchQuery.length > 0;
  const handleClearFilters = React.useCallback(() => {
    clearTags();
    setSearchQuery("");
  }, [clearTags, setSearchQuery]);
```

Also in `components/dashboard/favorites-content.tsx`, replace:

```tsx
{t("favoritesContent_markedAsFavorite")}{selectedTags.length > 0 && t("favoritesContent_filtered")}</>}
```

with:

```tsx
{t("favoritesContent_markedAsFavorite")}{isFiltered && t("favoritesContent_filtered")}</>}
```

Also in `components/dashboard/favorites-content.tsx`, replace:

```tsx
                <Button variant="outline" size="sm" onClick={() => clearTags()}>
```

with:

```tsx
                <Button variant="outline" size="sm" onClick={handleClearFilters}>
```

- [ ] **Step 7: Filter Archive**

In `components/dashboard/archive-content.tsx`, replace:

```tsx
import { SearchBox } from "./search-box";
```

with:

```tsx
import { SearchBox } from "./search-box";
import { SearchFilterChip } from "./search/search-filter-chip";
import { useListSearch } from "@/hooks/use-list-search";
```

Also in `components/dashboard/archive-content.tsx`, replace:

```tsx
  const totalCount = archivedCollections.length + individualArchivedBookmarks.length;
```

with:

```tsx
  // While a list filter is applied, collections with a match show whole, so their restore stays whole.
  const listMatches = useListSearch();
  const setSearchQuery = useBookmarksStore(s => s.setSearchQuery);
  const visibleArchivedCollections = React.useMemo(
    () => (listMatches
      ? archivedCollections.filter((collection) => (collectionBookmarks[collection.id] ?? []).some((bookmark) => listMatches(bookmark)))
      : archivedCollections),
    [archivedCollections, collectionBookmarks, listMatches],
  );
  const visibleArchivedBookmarks = React.useMemo(
    () => (listMatches ? individualArchivedBookmarks.filter((bookmark) => listMatches(bookmark)) : individualArchivedBookmarks),
    [individualArchivedBookmarks, listMatches],
  );
  const totalCount = visibleArchivedCollections.length + visibleArchivedBookmarks.length;
```

Also in `components/dashboard/archive-content.tsx`, replace:

```tsx
      setSelectedColIds(new Set(archivedCollections.map(c => c.id)));
      setSelectedBmIds(new Set(individualArchivedBookmarks.map(b => b.id)));
```

with:

```tsx
      setSelectedColIds(new Set(visibleArchivedCollections.map(c => c.id)));
      setSelectedBmIds(new Set(visibleArchivedBookmarks.map(b => b.id)));
```

Also in `components/dashboard/archive-content.tsx`, replace:

```tsx
        count={<>{archivedCollections.length > 0 && `${t(archivedCollections.length === 1 ? "archiveContent_collectionCount_one" : "archiveContent_collectionCount_other", [archivedCollections.length.toString()])}, `}
                {t(individualArchivedBookmarks.length === 1 ? "archiveContent_bookmarkCount_one" : "archiveContent_bookmarkCount_other", [individualArchivedBookmarks.length.toString()])}</>}
        search={<SearchBox size="sm" />}
```

with:

```tsx
        count={<>{visibleArchivedCollections.length > 0 && `${t(visibleArchivedCollections.length === 1 ? "archiveContent_collectionCount_one" : "archiveContent_collectionCount_other", [visibleArchivedCollections.length.toString()])}, `}
                {t(visibleArchivedBookmarks.length === 1 ? "archiveContent_bookmarkCount_one" : "archiveContent_bookmarkCount_other", [visibleArchivedBookmarks.length.toString()])}</>}
        search={<SearchBox size="sm" />}
        filters={<SearchFilterChip />}
```

Also in `components/dashboard/archive-content.tsx`, replace:

```tsx
        {archivedCollections.length > 0 && (
          <div className="flex flex-col gap-2">
            {archivedCollections.map(col => (
```

with:

```tsx
        {visibleArchivedCollections.length > 0 && (
          <div className="flex flex-col gap-2">
            {visibleArchivedCollections.map(col => (
```

Also in `components/dashboard/archive-content.tsx`, replace:

```tsx
          {individualArchivedBookmarks.map((bookmark) => (
            <ArchivedBookmarkCard
```

with:

```tsx
          {visibleArchivedBookmarks.map((bookmark) => (
            <ArchivedBookmarkCard
```

Also in `components/dashboard/archive-content.tsx`, replace:

```tsx
        {totalCount === 0 && (
          <EmptyState
            icon={Archive}
            title={t("archiveContent_emptyTitle")}
            description={t("archiveContent_emptyDesc")}
          />
        )}
```

with:

```tsx
        {totalCount === 0 && listMatches && (
          <EmptyState
            icon={Archive}
            title={t("dashboard_noMatchesTitle")}
            description={t("dashboard_noMatchesDescription")}
            action={<Button variant="outline" size="sm" onClick={() => setSearchQuery("")}>{t("bookmarksContent_clearFilters")}</Button>}
          />
        )}
        {totalCount === 0 && !listMatches && (
          <EmptyState
            icon={Archive}
            title={t("archiveContent_emptyTitle")}
            description={t("archiveContent_emptyDesc")}
          />
        )}
```

- [ ] **Step 8: Filter Trash**

In `components/dashboard/trash-content.tsx`, replace:

```tsx
import { SearchBox } from "./search-box";
```

with:

```tsx
import { SearchBox } from "./search-box";
import { SearchFilterChip } from "./search/search-filter-chip";
import { useListSearch } from "@/hooks/use-list-search";
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
  const totalCount = trashedCollections.length + trashedGroups.length + individualTrashedBookmarks.length;
```

with:

```tsx
  // While a list filter is applied: matching bookmarks, whole collections with a match, and no groups.
  // "Empty trash" and per-collection deletes keep acting on everything (see the unfiltered lists above).
  const listMatches = useListSearch();
  const setSearchQuery = useBookmarksStore(s => s.setSearchQuery);
  const visibleTrashedCollections = React.useMemo(
    () => (listMatches
      ? trashedCollections.filter((collection) => (collectionBookmarks[collection.id] ?? []).some((bookmark) => listMatches(bookmark)))
      : trashedCollections),
    [trashedCollections, collectionBookmarks, listMatches],
  );
  const visibleTrashedGroups = React.useMemo(() => (listMatches ? [] : trashedGroups), [trashedGroups, listMatches]);
  const visibleTrashedBookmarks = React.useMemo(
    () => (listMatches ? individualTrashedBookmarks.filter((bookmark) => listMatches(bookmark)) : individualTrashedBookmarks),
    [individualTrashedBookmarks, listMatches],
  );
  const totalCount = visibleTrashedCollections.length + visibleTrashedGroups.length + visibleTrashedBookmarks.length;
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
      setSelectedColIds(new Set(trashedCollections.map(c => c.id)));
      setSelectedGroupIds(new Set(trashedGroups.map(g => g.id)));
      setSelectedTabIds(new Set(
        allGroupTabs.filter(t => trashedGroups.some(g => g.id === t.groupId)).map(t => t.id)
      ));
      setSelectedBmIds(new Set(individualTrashedBookmarks.map(b => b.id)));
```

with:

```tsx
      setSelectedColIds(new Set(visibleTrashedCollections.map(c => c.id)));
      setSelectedGroupIds(new Set(visibleTrashedGroups.map(g => g.id)));
      setSelectedTabIds(new Set(
        allGroupTabs.filter(t => visibleTrashedGroups.some(g => g.id === t.groupId)).map(t => t.id)
      ));
      setSelectedBmIds(new Set(visibleTrashedBookmarks.map(b => b.id)));
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
        count={<>{trashedCollections.length > 0 && `${t(trashedCollections.length === 1 ? "trashContent_collectionCount_one" : "trashContent_collectionCount_other", [trashedCollections.length.toString()])}, `}
                {trashedGroups.length > 0 && `${t(trashedGroups.length === 1 ? "trashContent_groupCount_one" : "trashContent_groupCount_other", [trashedGroups.length.toString()])}, `}
                {t(individualTrashedBookmarks.length === 1 ? "trashContent_bookmarkCount_one" : "trashContent_bookmarkCount_other", [individualTrashedBookmarks.length.toString()])}</>}
        search={<SearchBox size="sm" />}
        primaryAction={<div className="flex flex-wrap items-center gap-2">
          {totalCount > 0 && selectedCount === 0 && (
            <div className="flex items-center gap-4">
              <p className="text-xs text-muted-foreground hidden md:block mr-2">
                {t("trashContent_gracePeriod", [trashGraceDays.toString()])}
              </p>
              <Button
```

with:

```tsx
        count={<>{visibleTrashedCollections.length > 0 && `${t(visibleTrashedCollections.length === 1 ? "trashContent_collectionCount_one" : "trashContent_collectionCount_other", [visibleTrashedCollections.length.toString()])}, `}
                {visibleTrashedGroups.length > 0 && `${t(visibleTrashedGroups.length === 1 ? "trashContent_groupCount_one" : "trashContent_groupCount_other", [visibleTrashedGroups.length.toString()])}, `}
                {t(visibleTrashedBookmarks.length === 1 ? "trashContent_bookmarkCount_one" : "trashContent_bookmarkCount_other", [visibleTrashedBookmarks.length.toString()])}</>}
        search={<SearchBox size="sm" />}
        filters={<SearchFilterChip />}
        primaryAction={<div className="flex flex-wrap items-center gap-2">
          {totalCount > 0 && selectedCount === 0 && (
            <div className="flex items-center gap-4">
              <p className="text-xs text-muted-foreground hidden md:block mr-2">
                {t("trashContent_gracePeriod", [trashGraceDays.toString()])}
              </p>
              {!listMatches && <Button
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
                {t("trashContent_emptyTrash")}
              </Button>
```

with:

```tsx
                {t("trashContent_emptyTrash")}
              </Button>}
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
        {trashedCollections.length > 0 && (
          <div className="flex flex-col gap-2">
            {trashedCollections.map(col => (
```

with:

```tsx
        {visibleTrashedCollections.length > 0 && (
          <div className="flex flex-col gap-2">
            {visibleTrashedCollections.map(col => (
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
        {trashedGroups.length > 0 && (
          <div className="flex flex-col gap-2">
            {trashedGroups.map(group => (
```

with:

```tsx
        {visibleTrashedGroups.length > 0 && (
          <div className="flex flex-col gap-2">
            {visibleTrashedGroups.map(group => (
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
          {individualTrashedBookmarks.map((bookmark) => (
            <TrashedBookmarkCard
```

with:

```tsx
          {visibleTrashedBookmarks.map((bookmark) => (
            <TrashedBookmarkCard
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
        {totalCount === 0 && (
          <EmptyState
            icon={Trash2}
            title="Trash is empty"
            description="Deleted bookmarks, collections, and groups will appear here."
          />
        )}
```

with:

```tsx
        {totalCount === 0 && listMatches && (
          <EmptyState
            icon={Trash2}
            title={t("dashboard_noMatchesTitle")}
            description={t("dashboard_noMatchesDescription")}
            action={<Button variant="outline" size="sm" onClick={() => setSearchQuery("")}>{t("bookmarksContent_clearFilters")}</Button>}
          />
        )}
        {totalCount === 0 && !listMatches && (
          <EmptyState
            icon={Trash2}
            title="Trash is empty"
            description="Deleted bookmarks, collections, and groups will appear here."
          />
        )}
```

- [ ] **Step 9: Add the strings**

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
  "searchFilter_chip": {
    "message": "Search: $1",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "searchFilter_remove": {
    "message": "Remove the search filter “$1”",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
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
  "searchFilter_chip": {
    "message": "搜索：$1",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "searchFilter_remove": {
    "message": "移除搜索筛选“$1”",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  }
}
```

If E's plan ran first, the files end with E's keys instead of `dashboard_railSaveGroupHint`. Add the same entries after the last entry either way.

- [ ] **Step 10: Run the tests to verify they pass**

Run: `bun test test/list-search.test.tsx test/search-i18n.test.ts test/bookmark-sync-fields.test.ts test/dashboard-content-expansion.test.tsx test/library-selection.test.tsx test/library-visible-filters.test.tsx test/bookmarks-store-sort.test.js test/dashboard-layout.test.tsx test/trash-content-group-purge.test.tsx`
Expected: PASS. The new files pass 4 and 1 tests. The existing files are unchanged; their search filters use plain words, which match as before.

- [ ] **Step 11: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 12: Commit**

```bash
git add store/bookmarks-store.ts hooks/use-search-context.ts hooks/use-list-search.ts components/dashboard/search/search-filter-chip.tsx components/dashboard/shared/active-filter-chips.tsx components/dashboard/content/index.tsx components/dashboard/favorites-content.tsx components/dashboard/archive-content.tsx components/dashboard/trash-content.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/list-search.test.tsx test/search-i18n.test.ts test/bookmark-sync-fields.test.ts
git commit -m "feat(search): filter lists with the parsed search syntax

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- store/bookmarks-store.ts hooks/use-search-context.ts hooks/use-list-search.ts components/dashboard/search/search-filter-chip.tsx components/dashboard/shared/active-filter-chips.tsx components/dashboard/content/index.tsx components/dashboard/favorites-content.tsx components/dashboard/archive-content.tsx components/dashboard/trash-content.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/list-search.test.tsx test/search-i18n.test.ts test/bookmark-sync-fields.test.ts
```

---

### Task 4: The search box: local results, filtered server results, and the filter row

**Files:**
- Modify: `components/dashboard/search-box.tsx` (replace the whole file), `hooks/use-list-search.ts`, `components/dashboard/content/index.tsx`, `components/dashboard/favorites-content.tsx`, `components/dashboard/archive-content.tsx`, `components/dashboard/trash-content.tsx`, both `messages.json`, `test/search-i18n.test.ts`
- Test: `test/search-box-syntax.test.tsx`

**Interfaces:**
- Consumes: Task 2's `compileSearchQuery`, `parseSearchQuery`, `searchQueryText`, `SearchQuery`; Task 3's `useSearchContext`; `bookmarksAsArray` from `store/bookmarks-store.ts`; `sortBookmarks` from `lib/bookmark-utils.ts`.
- Produces:
  - `interface SearchListFilter { countMatches(query: SearchQuery): number }` and `useSearchListFilter(bookmarks: readonly Bookmark[]): SearchListFilter`;
  - `SearchBox`'s new optional prop `listFilter?: SearchListFilter`.
- The dropdown's `DropdownItem` union (`filter | tab | bookmark | web`) is built into `items` by `const next: DropdownItem[] = []`. Task 5 adds a `suggestion` kind in front of the others.
- The dropdown shows when `hasQuery` (two or more characters). Task 5 widens this.

- [ ] **Step 1: Write the failing test**

Create `test/search-box-syntax.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import type { SearchBookmark } from "@/lib/api";
import type { SearchListFilter } from "@/hooks/use-list-search";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, installAppModules, render, setupDom, teardownDom, typeInto, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { bookmarkMap, makeBookmark, makeCollection, makeTag, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
const serverQueries: string[] = [];
const web: Array<{ text: string; disposition: string }> = [];
let hits: SearchBookmark[] = [];
let serverFails = false;
let app: AppModules;
let view: RenderResult | null = null;
let SearchBox: typeof import("@/components/dashboard/search-box").SearchBox;
let useAuthStore: typeof import("@/store/auth-store").useAuthStore;
let useTabsStore: typeof import("@/store/tabs-store").useTabsStore;

function hit(id: string, title: string): SearchBookmark {
  return { id, title, url: `https://example.com/${id}`, description: "", collectionId: "", isArchived: false };
}

function dropdownText(): string {
  return Array.from(document.body.querySelectorAll("button")).map((button) => button.textContent ?? "").join("|");
}

async function search(text: string, props: { listFilter?: SearchListFilter } = {}): Promise<HTMLInputElement> {
  view = render(app, createElement(SearchBox, props));
  const input = view.container.querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("search missing");
  }
  typeInto(input, text);
  await wait(350);
  return input;
}

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  for (const [specifier, path] of [["@/store/auth-store", "store/auth-store.ts"], ["@/store/tabs-store", "store/tabs-store.ts"]]) {
    await replacer.replace(specifier, await importFresh(path));
  }
  const api = await importFresh<typeof import("@/lib/api")>("lib/api.ts");
  await replacer.replace("@/lib/api", {
    ...api,
    searchBookmarks: async (_serverUrl: string, _token: string, query: string) => {
      serverQueries.push(query);
      if (serverFails) {
        throw new Error("Server unavailable");
      }
      return { bookmarks: hits };
    },
  });
  Reflect.set(globalThis, "chrome", {
    storage: {
      local: { get: (_keys: object, cb: (items: object) => void) => cb({}), set: (_items: object, cb: () => void) => cb(), remove: (_key: string, cb: () => void) => cb() },
      session: { get: (_keys: object, cb: (items: object) => void) => cb({}), set: (_items: object, cb: () => void) => cb(), remove: (_key: string, cb: () => void) => cb() },
    },
    commands: { getAll: async () => [] },
    tabs: { update: () => {} },
    windows: { update: () => {} },
    search: { query: async (options: { text: string; disposition: string }) => { web.push(options); } },
  });
  ({ useAuthStore } = await import("@/store/auth-store"));
  ({ useTabsStore } = await import("@/store/tabs-store"));
  ({ SearchBox } = await import("@/components/dashboard/search-box"));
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
  serverQueries.length = 0;
  web.length = 0;
  hits = [];
  serverFails = false;
  useAuthStore.setState({ accessToken: null, serverUrl: "https://server.test" });
  useTabsStore.setState({ allTabs: [{ id: 7, title: "Design tab", url: "https://tabs.test/", windowId: 1, groupId: -1, active: false, index: 0, favIconUrl: "" }] });
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home", workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { isDefault: true })], tags: [makeTag("dev", "dev")],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap([
      makeBookmark("system", { title: "Design system", isFavorite: true, tags: ["dev"] }),
      makeBookmark("blog", { title: "Design blog" }),
      makeBookmark("typo", { title: "Reakt patterns", tags: ["dev"] }),
    ]),
    sortBy: "alpha-az",
    searchQuery: "",
  });
});

describe("local results", () => {
  test("guests get bookmark results matched with the full syntax", async () => {
    await search("design is:fav");
    expect(dropdownText()).toContain("Design system");
    expect(dropdownText().includes("Design blog")).toBe(false);
    expect(serverQueries).toEqual([]);
  });

  test("open tabs match the plain text only", async () => {
    await search("design is:fav");
    expect(dropdownText()).toContain("Design tab");
  });
});

describe("server results", () => {
  test("only the plain text is sent, and results are deduplicated and checked against the qualifiers", async () => {
    useAuthStore.setState({ accessToken: "token" });
    hits = [hit("system", "Design system"), hit("typo", "Reakt patterns"), hit("server-only", "Design elsewhere")];
    await search("design #dev");
    expect(serverQueries).toEqual(["design"]);
    const text = dropdownText();
    expect(text.split("Design system").length - 1).toBe(1);
    expect(text).toContain("Reakt patterns");
    expect(text.includes("Design elsewhere")).toBe(false);
  });

  test("a plain query keeps results the extension has no copy of", async () => {
    useAuthStore.setState({ accessToken: "token" });
    hits = [hit("server-only", "Design elsewhere")];
    await search("design");
    expect(dropdownText()).toContain("Design elsewhere");
  });

  test("a server error leaves the local results in place", async () => {
    useAuthStore.setState({ accessToken: "token" });
    serverFails = true;
    await search("design");
    expect(dropdownText()).toContain("Design blog");
  });
});

describe("the filter row", () => {
  test("counts the list's matches and applies the query as the list filter", async () => {
    const input = await search("#dev", { listFilter: { countMatches: () => 3 } });
    const [first] = Array.from(document.body.querySelectorAll("button")).filter((button) => button.textContent?.includes("search_filterList"));
    expect(first?.textContent).toContain("search_filterList_other[3]");
    if (!first) {
      throw new Error("filter row missing");
    }
    click(first);
    expect(app.useBookmarksStore.getState().searchQuery).toBe("#dev");
    expect(input.value).toBe("");
  });

  test("pages without a list show no filter row", async () => {
    await search("#dev");
    expect(dropdownText().includes("search_filterList")).toBe(false);
  });

  test("the web fallback still searches the raw input", async () => {
    await search("design is:fav");
    const last = Array.from(document.body.querySelectorAll("button")).at(-1);
    if (!last) {
      throw new Error("web result missing");
    }
    click(last);
    await wait(0);
    expect(web).toEqual([{ text: "design is:fav", disposition: "CURRENT_TAB" }]);
  });
});
```

Then, in `test/search-i18n.test.ts`, replace:

```ts
  "searchFilter_chip",
  "searchFilter_remove",
];
```

with:

```ts
  "searchFilter_chip",
  "searchFilter_remove",
  "search_filterList_one",
  "search_filterList_other",
];
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/search-box-syntax.test.tsx test/search-i18n.test.ts`
Expected: FAIL. Today's box has no local results, matches tabs on the whole input, sends the raw input to the server, and has no filter row. 5 of the 8 new tests fail; the plain-query, no-filter-row, and web fallback tests already pass. The locale test reports the two new keys.

- [ ] **Step 3: Add the filter row's hook**

Replace the contents of `hooks/use-list-search.ts` with:

```ts
import * as React from "react";
import { useSearchContext } from "@/hooks/use-search-context";
import { compileSearchQuery, parseSearchQuery, type BookmarkMatcher, type SearchQuery } from "@/lib/search-query";
import type { Bookmark } from "@/lib/types";
import { useBookmarksStore } from "@/store/bookmarks-store";

/** The applied list filter (`searchQuery`) as a predicate; undefined without one. */
export function useListSearch(): BookmarkMatcher | undefined {
  const searchQuery = useBookmarksStore((s) => s.searchQuery);
  const context = useSearchContext();
  return React.useMemo(() => {
    const query = parseSearchQuery(searchQuery);
    return query.root ? compileSearchQuery(query, context) : undefined;
  }, [searchQuery, context]);
}

/** What a list page tells its search box: how many of its bookmarks a typed query matches. */
export interface SearchListFilter {
  countMatches: (query: SearchQuery) => number;
}

/** The filter row's counts, over the page's list before any list filter. */
export function useSearchListFilter(bookmarks: readonly Bookmark[]): SearchListFilter {
  const context = useSearchContext();
  return React.useMemo(() => ({
    countMatches: (query: SearchQuery) => {
      const matches = compileSearchQuery(query, context);
      let count = 0;
      for (const bookmark of bookmarks) {
        if (matches(bookmark)) {
          count += 1;
        }
      }
      return count;
    },
  }), [bookmarks, context]);
}
```

- [ ] **Step 4: Rewrite the search box**

Replace the contents of `components/dashboard/search-box.tsx` with:

```tsx
import * as React from "react";
import { createPortal } from "react-dom";
import { Search, Archive, BookmarkIcon, Globe, ListFilter } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTabsStore } from "@/store/tabs-store";
import { useAuthStore } from "@/store/auth-store";
import { bookmarksAsArray, useBookmarksStore } from "@/store/bookmarks-store";
import { searchBookmarks } from "@/lib/api";
import type { SearchBookmark } from "@/lib/api";
import { analytics } from "@/lib/analytics";
import { runWebSearch } from "@/lib/browser/search";
import { sortBookmarks } from "@/lib/bookmark-utils";
import type { BrowserTab } from "@/lib/chrome/tabs";
import { compileSearchQuery, parseSearchQuery, searchQueryText } from "@/lib/search-query";
import type { Bookmark } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { useSearchContext } from "@/hooks/use-search-context";
import type { SearchListFilter } from "@/hooks/use-list-search";
import { useWorkspaceStore } from "@/store/workspace-store";
import { getCollectionsUnderActiveWorkspace } from "@/lib/workspace-visibility";

import { useDashboardHeaderPlacementRevision } from "./layout/page-frame";

/** The most local bookmark results the dropdown lists. */
const MAX_LOCAL_RESULTS = 20;

interface SearchBoxProps {
  /** When provided, bookmark results are filtered to this collection. */
  collectionId?: string;
  size?: "sm" | "lg";
  className?: string;
  /** On a list page: offers "Show N matches in this list", which applies the query as the list filter. */
  listFilter?: SearchListFilter;
}

interface BookmarkResult {
  id: string;
  title: string;
  url: string;
  isArchived: boolean;
}

type DropdownItem =
  | { kind: "filter"; count: number }
  | { kind: "tab"; tab: BrowserTab }
  | { kind: "bookmark"; bookmark: BookmarkResult }
  | { kind: "web" };

/** A server hit with no local copy, from what the hit carries (no tags, favorite flag, notes, cover, or dates). */
function bookmarkFromHit(hit: SearchBookmark): Bookmark {
  return {
    id: hit.id, title: hit.title, url: hit.url, description: hit.description, favicon: "",
    collectionId: hit.collectionId, tags: [], createdAt: "", isFavorite: false, seq: 0,
  };
}

function faviconFor(url: string): string {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=16`;
  } catch {
    return "";
  }
}

export function SearchBox({ collectionId, size = "sm", className, listFilter }: SearchBoxProps) {
  const { t } = useTranslation();
  const headerPlacementRevision = useDashboardHeaderPlacementRevision();
  const [query, setQuery] = React.useState("");
  const [serverHits, setServerHits] = React.useState<SearchBookmark[]>([]);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [shortcut, setShortcut] = React.useState("");
  const [dropdownPosition, setDropdownPosition] = React.useState({ top: 0, left: 0, width: 0 });
  const dropdownRef = React.useRef<HTMLDivElement>(null);
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    let active = true;
    const readShortcut = async () => {
      try {
        const commands = await chrome.commands.getAll();
        if (active) { setShortcut(commands.find(command => command.name === "open-search")?.shortcut ?? ""); }
      } catch { /* An unavailable binding has no shortcut hint. */ }
    };
    void readShortcut();
    return () => { active = false; };
  }, []);

  // All windows, not just the current one — a tab open elsewhere should still
  // surface here and be switchable.
  const openTabs = useTabsStore(s => s.allTabs);
  const accessToken = useAuthStore(s => s.accessToken);
  const serverUrl = useAuthStore(s => s.serverUrl);
  const workspaces = useWorkspaceStore(s => s.workspaces);
  const collections = useWorkspaceStore(s => s.collections);
  const activeWorkspaceId = useWorkspaceStore(s => s.activeWorkspaceId);
  const bookmarkMap = useBookmarksStore(s => s.bookmarks);
  const sortBy = useBookmarksStore(s => s.sortBy);
  const setSearchQuery = useBookmarksStore(s => s.setSearchQuery);
  const searchContext = useSearchContext();

  // Scope search hits to the active workspace only. Archived collections stay
  // in scope because the server deliberately returns archived bookmarks (and
  // the dropdown badges them); it already excludes trashed/deleted parents.
  const activeCollectionIds = React.useMemo(
    () => new Set(getCollectionsUnderActiveWorkspace(
      activeWorkspaceId,
      workspaces,
      collections,
    ).map((collection) => collection.id)),
    [activeWorkspaceId, workspaces, collections],
  );

  React.useEffect(() => {
    const handler = () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("tabslate-focus-search", handler);
    return () => window.removeEventListener("tabslate-focus-search", handler);
  }, []);

  const parsed = React.useMemo(() => parseSearchQuery(query), [query]);
  const plainText = React.useMemo(() => searchQueryText(parsed), [parsed]);
  const matcher = React.useMemo(() => compileSearchQuery(parsed, searchContext), [parsed, searchContext]);
  const hasQuery = query.trim().length >= 2;
  const showDropdown = hasQuery;

  const filteredTabs = React.useMemo(() => {
    if (!hasQuery || !plainText) { return []; }
    const words = plainText.toLowerCase().split(/\s+/).filter(Boolean);
    return openTabs.filter((tab) => {
      const text = `${tab.title}\n${tab.url}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [openTabs, plainText, hasQuery]);

  // Works for guests and offline: the active workspace's visible bookmarks, with the full syntax.
  const localResults = React.useMemo<Bookmark[]>(() => {
    if (!hasQuery || !parsed.root) { return []; }
    const visible = bookmarksAsArray(bookmarkMap).filter((bookmark) =>
      (bookmark.collectionId === "" || activeCollectionIds.has(bookmark.collectionId)) &&
      (collectionId === undefined || bookmark.collectionId === collectionId) &&
      matcher(bookmark));
    return sortBookmarks(visible, sortBy).slice(0, MAX_LOCAL_RESULTS);
  }, [bookmarkMap, activeCollectionIds, collectionId, matcher, hasQuery, parsed, sortBy]);

  React.useEffect(() => {
    if (plainText.length < 2 || !accessToken) {
      setServerHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        // Only the plain words go to the server; the qualifiers are checked here.
        const res = await searchBookmarks(serverUrl, accessToken, plainText);
        const visibleResults = res.bookmarks.filter(
          (bookmark) => bookmark.collectionId === "" || activeCollectionIds.has(bookmark.collectionId),
        );
        setServerHits(collectionId !== undefined
          ? visibleResults.filter(bm => bm.collectionId === collectionId)
          : visibleResults);
      } catch {
        setServerHits([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [plainText, accessToken, serverUrl, collectionId, activeCollectionIds]);

  // Server hits not already listed, checked against the qualifiers and negated words.
  const serverResults = React.useMemo<BookmarkResult[]>(() => {
    if (!hasQuery) { return []; }
    const listed = new Set(localResults.map((bookmark) => bookmark.id));
    return serverHits
      .filter((hit) => !listed.has(hit.id) &&
        matcher(bookmarkMap.get(hit.id) ?? bookmarkFromHit(hit), { assumeTextMatches: true }))
      .map((hit) => ({ id: hit.id, title: hit.title, url: hit.url, isArchived: hit.isArchived }));
  }, [serverHits, localResults, matcher, bookmarkMap, hasQuery]);

  const filterCount = React.useMemo(
    () => (listFilter && hasQuery && parsed.root ? listFilter.countMatches(parsed) : null),
    [listFilter, hasQuery, parsed],
  );

  const bookmarkResults = React.useMemo<BookmarkResult[]>(
    () => [
      ...localResults.map((bookmark) => ({ id: bookmark.id, title: bookmark.title, url: bookmark.url, isArchived: false })),
      ...serverResults,
    ],
    [localResults, serverResults],
  );

  const items = React.useMemo<DropdownItem[]>(() => {
    if (!showDropdown) { return []; }
    const next: DropdownItem[] = [];
    if (hasQuery && filterCount !== null) {
      next.push({ kind: "filter", count: filterCount });
    }
    for (const tab of filteredTabs) {
      next.push({ kind: "tab", tab });
    }
    for (const bookmark of bookmarkResults) {
      next.push({ kind: "bookmark", bookmark });
    }
    if (hasQuery) {
      next.push({ kind: "web" });
    }
    return next;
  }, [showDropdown, hasQuery, filterCount, filteredTabs, bookmarkResults]);

  React.useLayoutEffect(() => {
    if (!showDropdown) { return; }
    const updatePosition = () => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (rect) { setDropdownPosition({ top: rect.bottom + 4, left: rect.left, width: rect.width }); }
    };
    let resizeFrame = 0;
    const handleResize = () => {
      cancelAnimationFrame(resizeFrame);
      // The page frame moves its stable header host in a layout effect.
      // Read the resulting coordinates after that move, before the next paint.
      resizeFrame = requestAnimationFrame(updatePosition);
    };
    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    if (wrapperRef.current) { observer.observe(wrapperRef.current); }
    window.addEventListener("resize", handleResize);
    document.addEventListener("scroll", updatePosition, true);
    return () => {
      cancelAnimationFrame(resizeFrame);
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("scroll", updatePosition, true);
    };
  }, [showDropdown, headerPlacementRevision]);

  React.useEffect(() => { setActiveIndex(0); }, [items.length]);

  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (e.target instanceof Node && wrapperRef.current && !wrapperRef.current.contains(e.target) && !dropdownRef.current?.contains(e.target)) {
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const searchWeb = React.useCallback(() => {
    if (!query.trim()) { return; }
    analytics.track("search_used", { type: "web" });
    void runWebSearch({ text: query.trim(), disposition: "CURRENT_TAB" });
    setQuery("");
  }, [query]);

  const focusOpenTab = React.useCallback((tab: BrowserTab) => {
    chrome.tabs.update(tab.id, { active: true });
    chrome.windows.update(tab.windowId, { focused: true });
  }, []);

  const handleSelect = React.useCallback((index: number) => {
    const item = items[index];
    if (!item) { return; }
    switch (item.kind) {
      case "filter":
        analytics.track("search_used", { type: "list_filter" });
        setSearchQuery(query.trim());
        setQuery("");
        return;
      case "tab":
        analytics.track("search_used", { type: "tabs" });
        focusOpenTab(item.tab);
        setQuery("");
        return;
      case "bookmark": {
        analytics.track("search_used", { type: "bookmarks" });
        const existingTab = openTabs.find(tab => tab.url === item.bookmark.url);
        if (existingTab) {
          focusOpenTab(existingTab);
        } else {
          window.location.href = item.bookmark.url;
        }
        setQuery("");
        return;
      }
      case "web":
        searchWeb();
        return;
    }
  }, [items, openTabs, query, searchWeb, setSearchQuery, focusOpenTab]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) { return; }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      if (e.nativeEvent.isComposing) { return; }
      e.preventDefault();
      handleSelect(activeIndex);
    } else if (e.key === "Escape") {
      setQuery("");
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    searchWeb();
  };

  const isActive = (idx: number) => idx === activeIndex;
  const isLg = size === "lg";
  const indexOf = (predicate: (item: DropdownItem) => boolean) => items.findIndex(predicate);
  const filterIndex = indexOf((item) => item.kind === "filter");
  const firstTabIndex = indexOf((item) => item.kind === "tab");
  const firstBookmarkIndex = indexOf((item) => item.kind === "bookmark");
  const webIndex = indexOf((item) => item.kind === "web");

  const placeholder = collectionId !== undefined
    ? t("search_placeholderCollection")
    : t("search_placeholderGlobal");

  const rowClass = (idx: number, extra: string) => cn(
    "w-full flex text-left transition-all duration-200 border border-transparent cursor-pointer rounded-xl",
    extra,
    isActive(idx)
      ? "bg-primary/5 border-primary/10 dark:bg-primary/10 font-medium"
      : "hover:bg-muted/40 hover:border-muted/30",
  );

  return (
    <div data-dashboard-drop-blocker ref={wrapperRef} className={cn("relative", className)}>
      <form onSubmit={handleSearch} className="relative flex items-center w-full group">
        <Input
          ref={inputRef}
          type="text"
          name="q"
          autoComplete="off"
          placeholder={placeholder}
          aria-label={collectionId !== undefined ? t("search_placeholderCollection") : t("dashboard_searchScope")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          className={cn(
            "w-full h-10 rounded-md bg-background pl-3 pr-10 text-sm focus-visible:ring-1",
          )}
        />

        <Button
          type="submit"
          variant="ghost"
          size="icon"
          aria-label={t("dashboard_webSearch")}
          className={cn(
            "absolute right-1 z-10 rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-0",
            "size-8",
          )}
        >
          <Search className={isLg ? "size-5" : "size-4"} />
        </Button>
      </form>

      <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <span>{collectionId !== undefined ? t("dashboard_collectionSearchScope") : t("dashboard_searchScope")}</span>
        {shortcut && <kbd>{shortcut}</kbd>}
      </div>
      {showDropdown && createPortal(
        <div
          ref={dropdownRef}
          data-dashboard-drop-blocker
          style={{ position: "fixed", ...dropdownPosition, maxHeight: `calc(100dvh - ${dropdownPosition.top + 8}px)` }}
          className="z-50 flex flex-col overflow-hidden rounded-md border bg-popover p-1.5 text-popover-foreground shadow-md"
          onWheel={(e) => e.stopPropagation()}
        >
          <div className={cn(
            "overflow-y-auto w-full flex flex-col gap-1 pr-1.5 transition-all",
            isLg ? "max-h-96" : "max-h-80",
          )}>
            {filterIndex >= 0 && filterCount !== null && (
              <button
                type="button"
                className={rowClass(filterIndex, cn("items-center", isLg ? "gap-3 px-3 py-2.5" : "gap-2.5 px-2.5 py-2"))}
                onMouseEnter={() => setActiveIndex(filterIndex)}
                onClick={() => handleSelect(filterIndex)}
              >
                <ListFilter className={cn("shrink-0 text-primary", isLg ? "size-4" : "size-3.5")} />
                <span className={cn("text-foreground", isLg ? "text-sm" : "text-xs")}>
                  {t(filterCount === 1 ? "search_filterList_one" : "search_filterList_other", [String(filterCount)])}
                </span>
              </button>
            )}

            {filteredTabs.length > 0 && (
              <section className="flex flex-col gap-1">
                <div className="px-3 py-2 text-[10px] font-bold text-muted-foreground/75 uppercase tracking-widest flex items-center gap-1.5 border-b border-muted/20 bg-muted/5 rounded-t-xl">
                  <Globe className="size-3 text-primary/80" />
                  {t("search_openTabs")} ({filteredTabs.length})
                </div>
                <div className={cn("py-1 flex flex-col gap-1", isLg ? "px-1.5" : "px-1")}>
                  {filteredTabs.map((tab, i) => {
                    const flatIdx = firstTabIndex + i;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        className={rowClass(flatIdx, cn("items-center", isLg ? "gap-3 px-3 py-2" : "gap-2.5 px-2.5 py-1.5"))}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => handleSelect(flatIdx)}
                      >
                        <div className={cn(
                          "rounded-md bg-background/85 shadow-xs border border-muted/40 flex items-center justify-center shrink-0",
                          isLg ? "size-6" : "size-5",
                        )}>
                          <FaviconImage src={tab.favIconUrl} className={isLg ? "size-3.5" : "size-3"} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className={cn("font-medium truncate text-foreground", isLg ? "text-sm" : "text-xs")}>{tab.title}</div>
                          <div className={cn("text-muted-foreground/60 truncate mt-0.5", isLg ? "text-xs" : "text-[10px]")}>{tab.url}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {bookmarkResults.length > 0 && (
              <section className="flex flex-col gap-1">
                <div className="px-3 py-2 text-[10px] font-bold text-muted-foreground/75 uppercase tracking-widest flex items-center gap-1.5 border-b border-muted/20 bg-muted/5 rounded-t-xl">
                  <BookmarkIcon className="size-3 text-primary/80" />
                  {t("search_bookmarks")} ({bookmarkResults.length})
                </div>
                <div className={cn("py-1 flex flex-col gap-1", isLg ? "px-1.5" : "px-1")}>
                  {bookmarkResults.map((bm, i) => {
                    const flatIdx = firstBookmarkIndex + i;
                    return (
                      <button
                        key={bm.id}
                        type="button"
                        className={rowClass(flatIdx, cn("items-start", isLg ? "gap-3 px-3 py-2" : "gap-2.5 px-2.5 py-1.5"))}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => handleSelect(flatIdx)}
                      >
                        <div className={cn(
                          "rounded-md bg-background/85 shadow-xs border border-muted/40 flex items-center justify-center shrink-0 mt-0.5",
                          isLg ? "size-6" : "size-5",
                        )}>
                          <FaviconImage src={faviconFor(bm.url)} className={isLg ? "size-3.5" : "size-3"} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className={cn("font-medium truncate text-foreground", isLg ? "text-sm" : "text-xs")}>{bm.title}</span>
                            {bm.isArchived && (
                              <span className={cn("shrink-0 flex items-center gap-0.5 px-1 py-px rounded border border-muted/50 bg-muted/30 text-muted-foreground font-semibold", isLg ? "text-[9px]" : "text-[8px]")}>
                                <Archive className={isLg ? "size-2.5" : "size-2"} />
                                {t("search_archived")}
                              </span>
                            )}
                          </div>
                          <div className={cn("text-muted-foreground/60 truncate mt-0.5", isLg ? "text-xs" : "text-[10px]")}>{bm.url}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {webIndex >= 0 && (
              <div className="border-t border-muted/20 px-1.5 py-1.5 mt-1 bg-muted/5">
                <button
                  type="button"
                  className={rowClass(webIndex, cn("items-center", isLg ? "gap-3 px-3 py-2.5" : "gap-2.5 px-2.5 py-2"))}
                  onMouseEnter={() => setActiveIndex(webIndex)}
                  onClick={() => handleSelect(webIndex)}
                >
                  <div className={cn(
                    "rounded-md bg-background/85 shadow-xs border border-muted/40 flex items-center justify-center shrink-0",
                    isLg ? "size-6" : "size-5",
                  )}>
                    <Search className={cn("text-muted-foreground", isLg ? "size-3.5" : "size-3")} />
                  </div>
                  <span className={cn("text-foreground", isLg ? "text-sm" : "text-xs")}>
                    {t("search_searchWeb", query)}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      , document.body)}
    </div>
  );
}
```

- [ ] **Step 5: Give each list page a filter row**

In `components/dashboard/content/index.tsx`, replace:

```tsx
import { useListSearch } from "@/hooks/use-list-search";
```

with:

```tsx
import { useListSearch, useSearchListFilter } from "@/hooks/use-list-search";
```

Also in `components/dashboard/content/index.tsx`, replace:

```tsx
  const listMatches = useListSearch();
  const filteredBookmarks = React.useMemo(
```

with:

```tsx
  const listMatches = useListSearch();
  const listFilter = useSearchListFilter(unsearchedBookmarks);
  const filteredBookmarks = React.useMemo(
```

Also in `components/dashboard/content/index.tsx`, replace:

```tsx
          search={<SearchBox size="sm" collectionId={selectedCollection === "all" ? undefined : selectedCollection} />}
```

with:

```tsx
          search={<SearchBox size="sm" collectionId={selectedCollection === "all" ? undefined : selectedCollection} listFilter={listFilter} />}
```

In `components/dashboard/favorites-content.tsx`, replace:

```tsx
import { useListSearch } from "@/hooks/use-list-search";
```

with:

```tsx
import { useListSearch, useSearchListFilter } from "@/hooks/use-list-search";
```

Also in `components/dashboard/favorites-content.tsx`, replace:

```tsx
  const listMatches = useListSearch();
  const favoriteBookmarks = React.useMemo(
```

with:

```tsx
  const listMatches = useListSearch();
  const listFilter = useSearchListFilter(tagFilteredFavorites);
  const favoriteBookmarks = React.useMemo(
```

Also in `components/dashboard/favorites-content.tsx`, replace:

```tsx
          search={<SearchBox size="sm" />} primaryAction={<AddBookmarkAction />}
```

with:

```tsx
          search={<SearchBox size="sm" listFilter={listFilter} />} primaryAction={<AddBookmarkAction />}
```

In `components/dashboard/archive-content.tsx`, replace:

```tsx
import { useListSearch } from "@/hooks/use-list-search";
```

with:

```tsx
import { useListSearch, useSearchListFilter } from "@/hooks/use-list-search";
```

Also in `components/dashboard/archive-content.tsx`, replace:

```tsx
  const totalCount = visibleArchivedCollections.length + visibleArchivedBookmarks.length;
```

with:

```tsx
  const totalCount = visibleArchivedCollections.length + visibleArchivedBookmarks.length;
  const archiveSearchBase = React.useMemo(
    () => [...individualArchivedBookmarks, ...Object.values(collectionBookmarks).flat()],
    [individualArchivedBookmarks, collectionBookmarks],
  );
  const listFilter = useSearchListFilter(archiveSearchBase);
```

Also in `components/dashboard/archive-content.tsx`, replace:

```tsx
        search={<SearchBox size="sm" />}
        filters={<SearchFilterChip />}
```

with:

```tsx
        search={<SearchBox size="sm" listFilter={listFilter} />}
        filters={<SearchFilterChip />}
```

In `components/dashboard/trash-content.tsx`, replace:

```tsx
import { useListSearch } from "@/hooks/use-list-search";
```

with:

```tsx
import { useListSearch, useSearchListFilter } from "@/hooks/use-list-search";
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
  const totalCount = visibleTrashedCollections.length + visibleTrashedGroups.length + visibleTrashedBookmarks.length;
```

with:

```tsx
  const totalCount = visibleTrashedCollections.length + visibleTrashedGroups.length + visibleTrashedBookmarks.length;
  const trashSearchBase = React.useMemo(
    () => [...individualTrashedBookmarks, ...Object.values(collectionBookmarks).flat()],
    [individualTrashedBookmarks, collectionBookmarks],
  );
  const listFilter = useSearchListFilter(trashSearchBase);
```

Also in `components/dashboard/trash-content.tsx`, replace:

```tsx
        search={<SearchBox size="sm" />}
        filters={<SearchFilterChip />}
```

with:

```tsx
        search={<SearchBox size="sm" listFilter={listFilter} />}
        filters={<SearchFilterChip />}
```

- [ ] **Step 6: Add the strings and the syntax hint**

In `public/_locales/en/messages.json`, replace:

```json
  "search_placeholderCollection": {
    "message": "Search bookmarks in this collection..."
  },
  "search_placeholderGlobal": {
    "message": "Search your bookmarks, tabs, or the web..."
  },
```

with:

```json
  "search_placeholderCollection": {
    "message": "Search this collection, or try #tag, site:…"
  },
  "search_placeholderGlobal": {
    "message": "Search, or try #tag, site:…"
  },
```

Also in `public/_locales/en/messages.json`, replace:

```json
  "searchFilter_remove": {
    "message": "Remove the search filter “$1”",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  }
}
```

with:

```json
  "searchFilter_remove": {
    "message": "Remove the search filter “$1”",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "search_filterList_one": {
    "message": "Show 1 match in this list"
  },
  "search_filterList_other": {
    "message": "Show $1 matches in this list",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  }
}
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "search_placeholderCollection": {
    "message": "搜索此收藏集中的书签…"
  },
  "search_placeholderGlobal": {
    "message": "搜索书签、标签页或网页…"
  },
```

with:

```json
  "search_placeholderCollection": {
    "message": "搜索此收藏集，或试试 #标签、site:…"
  },
  "search_placeholderGlobal": {
    "message": "搜索，或试试 #标签、site:…"
  },
```

Also in `public/_locales/zh_CN/messages.json`, replace:

```json
  "searchFilter_remove": {
    "message": "移除搜索筛选“$1”",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  }
}
```

with:

```json
  "searchFilter_remove": {
    "message": "移除搜索筛选“$1”",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "search_filterList_one": {
    "message": "在此列表中显示 1 个匹配项"
  },
  "search_filterList_other": {
    "message": "在此列表中显示 $1 个匹配项",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  }
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `bun test test/search-box-syntax.test.tsx test/search-i18n.test.ts test/search-box-navigation.test.tsx test/list-search.test.tsx test/dashboard-layout.test.tsx test/dashboard-content-expansion.test.tsx`
Expected: PASS. The new file passes 8 tests. `search-box-navigation` is unchanged: its store has no local bookmarks, so the order stays tabs → server bookmarks → web, and choosing a result leaves the list filter alone.

- [ ] **Step 8: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add hooks/use-list-search.ts components/dashboard/search-box.tsx components/dashboard/content/index.tsx components/dashboard/favorites-content.tsx components/dashboard/archive-content.tsx components/dashboard/trash-content.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/search-box-syntax.test.tsx test/search-i18n.test.ts
git commit -m "feat(search): local results, filtered server results, and a list filter row in the search box

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- hooks/use-list-search.ts components/dashboard/search-box.tsx components/dashboard/content/index.tsx components/dashboard/favorites-content.tsx components/dashboard/archive-content.tsx components/dashboard/trash-content.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/search-box-syntax.test.tsx test/search-i18n.test.ts
```

---

### Task 5: Completions and the syntax help

**Files:**
- Create: `components/dashboard/search/query-suggestions.tsx`, `components/dashboard/search/search-help.tsx`
- Modify: `lib/search-query.ts`, `components/dashboard/search-box.tsx`, both `messages.json`, `test/search-i18n.test.ts`
- Test: `test/search-suggestions.test.tsx`

**Interfaces:**
- Consumes: Task 4's `SearchBox` internals (`DropdownItem`, `items`, `showDropdown`, `handleSelect`, `handleKeyDown`); `tagPath` from `lib/tag-tree.ts`.
- Produces:
  - in `lib/search-query.ts`: `interface QuerySuggestion { label: string; completion: string }`, `interface CompletionSources { tagPaths: readonly string[]; collectionNames: readonly string[] }`, `suggestCompletions(input, sources): QuerySuggestion[]` (at most 8), and `applyCompletion(input, suggestion): string`;
  - `QuerySuggestionList` (a `listbox`) and `SearchHelp` (the "?" popover).
- Suggestions come first in the dropdown, at indexes 0 to n − 1. The input is a `combobox`, and `aria-activedescendant` names the highlighted option.

- [ ] **Step 1: Write the failing test**

Create `test/search-suggestions.test.tsx`:

```tsx
// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, pressKey, render, setupDom, teardownDom, typeInto, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeCollection, makeTag, makeWorkspace } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let view: RenderResult | null = null;
let SearchBox: typeof import("@/components/dashboard/search-box").SearchBox;
const search = await importFresh<typeof import("@/lib/search-query")>("lib/search-query.ts");

const sources = { tagPaths: ["dev", "dev/go", "Read later"], collectionNames: ["Reading list", "Work"] };

beforeAll(async () => {
  setupDom();
  Reflect.set(globalThis, "chrome", { commands: { getAll: async () => [] } });
  app = await installAppModules(replacer);
  await replacer.replace("@/lib/auth-storage-adapter", {
    authStorageAdapter: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  });
  await replacer.replace("@/store/auth-store", await importFresh<typeof import("@/store/auth-store")>("store/auth-store.ts"));
  await replacer.replace("@/store/tabs-store", await importFresh<typeof import("@/store/tabs-store")>("store/tabs-store.ts"));
  ({ SearchBox } = await import("@/components/dashboard/search-box"));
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
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home", workspaces: [makeWorkspace("home")],
    collections: [makeCollection("reading", "home", { name: "Reading list" })],
    tags: [makeTag("dev", "dev"), makeTag("go", "go", { parentId: "dev" })],
  });
});

function input(): HTMLInputElement {
  return getBySelector<HTMLInputElement>('input[name="q"]');
}

describe("suggestCompletions", () => {
  test("# suggests tag paths, and a path with spaces completes in quotes", () => {
    expect(search.suggestCompletions("#de", sources).map((suggestion) => suggestion.label)).toEqual(["#dev", "#dev/go"]);
    expect(search.suggestCompletions("#rea", sources)).toEqual([{ label: "#Read later", completion: 'tag:"Read later"' }]);
    expect(search.suggestCompletions("#", sources)).toHaveLength(3);
  });

  test("in:, is:, and has: suggest their values", () => {
    expect(search.suggestCompletions("in:rea", sources)).toEqual([{ label: "in:Reading list", completion: 'in:"Reading list"' }]);
    expect(search.suggestCompletions("is:f", sources).map((suggestion) => suggestion.completion)).toEqual(["is:fav"]);
    expect(search.suggestCompletions("has:", sources).map((suggestion) => suggestion.completion)).toEqual(["has:notes", "has:cover", "has:snapshot"]);
  });

  test("only the token at the end gets suggestions", () => {
    expect(search.suggestCompletions("#dev ", sources)).toEqual([]);
    expect(search.suggestCompletions("react", sources)).toEqual([]);
    expect(search.suggestCompletions('in:"Rea', sources).map((suggestion) => suggestion.completion)).toEqual(['in:"Reading list"']);
  });

  test("a completion replaces the last token and keeps its negation", () => {
    expect(search.applyCompletion("react -#de", { label: "#dev", completion: "#dev" })).toBe("react -#dev ");
    expect(search.applyCompletion('in:"Rea', { label: "in:Reading list", completion: 'in:"Reading list"' })).toBe('in:"Reading list" ');
  });
});

describe("in the search box", () => {
  test("typing # lists tag paths in a listbox tied to the input", async () => {
    view = render(app, createElement(SearchBox));
    typeInto(input(), "#");
    await wait(0);
    const listbox = getBySelector('[role="listbox"]');
    expect(Array.from(listbox.querySelectorAll('[role="option"]')).map((option) => option.textContent)).toEqual(["#dev", "#dev/go"]);
    expect(input().getAttribute("role")).toBe("combobox");
    expect(input().getAttribute("aria-controls")).toBe(listbox.id);
    expect(input().getAttribute("aria-activedescendant")).toBe(`${listbox.id}-0`);
    pressKey(input(), "ArrowDown");
    expect(input().getAttribute("aria-activedescendant")).toBe(`${listbox.id}-1`);
  });

  test("Tab or Enter completes the highlighted suggestion", async () => {
    view = render(app, createElement(SearchBox));
    typeInto(input(), "react #d");
    await wait(0);
    pressKey(input(), "Tab");
    expect(input().value).toBe("react #dev ");
    typeInto(input(), "is:f");
    await wait(0);
    pressKey(input(), "Enter");
    expect(input().value).toBe("is:fav ");
  });

  test("the ? button opens the syntax help", async () => {
    view = render(app, createElement(SearchBox));
    click(getBySelector('[aria-label="searchHelp_open"]'));
    await wait(0);
    expect(document.body.textContent).toContain("searchHelp_title");
    expect(document.body.textContent).toContain("site:example.com");
    expect(document.body.textContent).toContain("searchHelp_age");
  });
});
```

Then, in `test/search-i18n.test.ts`, replace:

```ts
  "search_filterList_one",
  "search_filterList_other",
];
```

with:

```ts
  "search_filterList_one",
  "search_filterList_other",
  "searchSuggestions_label",
  "searchHelp_open",
  "searchHelp_title",
  "searchHelp_tag",
  "searchHelp_in",
  "searchHelp_site",
  "searchHelp_urlTitle",
  "searchHelp_is",
  "searchHelp_has",
  "searchHelp_snapshot",
  "searchHelp_dates",
  "searchHelp_age",
  "searchHelp_combine",
  "searchHelp_examples",
];
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test test/search-suggestions.test.tsx test/search-i18n.test.ts`
Expected: FAIL with `search.suggestCompletions is not a function`. The locale test lists the 14 new keys.

- [ ] **Step 3: Write the completion helpers**

Append to the end of `lib/search-query.ts`:

```ts

export interface QuerySuggestion {
  /** What the list shows, such as "#dev/go". */
  label: string;
  /** What replaces the token being typed. */
  completion: string;
}

export interface CompletionSources {
  tagPaths: readonly string[];
  collectionNames: readonly string[];
}

const MAX_SUGGESTIONS = 8;
const IS_VALUES = ["fav", "tagged", "broken"];
const HAS_VALUES = ["notes", "cover", "snapshot"];
const TOKEN_PREFIX = /^[-!(]*/;

/** Where the token at the end of the input starts, or null when the input ends with a space. */
function lastTokenStart(input: string): number | null {
  let start = 0;
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && /\s/.test(char)) {
      start = index + 1;
    }
  }
  return start < input.length ? start : null;
}

function quoteIfNeeded(prefix: string, value: string): string {
  return /\s/.test(value) ? `${prefix}"${value}"` : `${prefix}${value}`;
}

/** Values that start with the text first, then values that contain it. */
function rankValues(values: readonly string[], partial: string): string[] {
  const starts: string[] = [];
  const contains: string[] = [];
  for (const value of values) {
    const lower = value.toLowerCase();
    if (lower.startsWith(partial)) {
      starts.push(value);
    } else if (lower.includes(partial)) {
      contains.push(value);
    }
  }
  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS);
}

/** Completions for the qualifier being typed at the end of the input. */
export function suggestCompletions(input: string, sources: CompletionSources): QuerySuggestion[] {
  const start = lastTokenStart(input);
  if (start === null) {
    return [];
  }
  const token = input.slice(start);
  const body = token.slice((TOKEN_PREFIX.exec(token)?.[0] ?? "").length);
  const lower = body.toLowerCase();
  const partialAfter = (length: number) => body.slice(length).replace(/^"/, "").replace(/"$/, "").toLowerCase();
  if (body.startsWith("#")) {
    return rankValues(sources.tagPaths, partialAfter(1)).map((path) => ({
      label: `#${path}`,
      completion: /\s/.test(path) ? `tag:"${path}"` : `#${path}`,
    }));
  }
  if (lower.startsWith("tag:")) {
    return rankValues(sources.tagPaths, partialAfter(4)).map((path) => ({ label: `#${path}`, completion: quoteIfNeeded("tag:", path) }));
  }
  if (lower.startsWith("in:")) {
    return rankValues(sources.collectionNames, partialAfter(3)).map((name) => ({ label: `in:${name}`, completion: quoteIfNeeded("in:", name) }));
  }
  if (lower.startsWith("is:")) {
    const partial = partialAfter(3);
    return IS_VALUES.filter((value) => value.startsWith(partial)).map((value) => ({ label: `is:${value}`, completion: `is:${value}` }));
  }
  if (lower.startsWith("has:")) {
    const partial = partialAfter(4);
    return HAS_VALUES.filter((value) => value.startsWith(partial)).map((value) => ({ label: `has:${value}`, completion: `has:${value}` }));
  }
  return [];
}

/** Replaces the token at the end of the input, keeping a leading -, !, or (. */
export function applyCompletion(input: string, suggestion: QuerySuggestion): string {
  const start = lastTokenStart(input);
  if (start === null) {
    return input;
  }
  const prefix = TOKEN_PREFIX.exec(input.slice(start))?.[0] ?? "";
  return `${input.slice(0, start)}${prefix}${suggestion.completion} `;
}
```

- [ ] **Step 4: Write the listbox and the help popover**

Create `components/dashboard/search/query-suggestions.tsx`:

```tsx
import { useTranslation } from "@/hooks/use-translation";
import type { QuerySuggestion } from "@/lib/search-query";
import { cn } from "@/lib/utils";

interface QuerySuggestionListProps {
  id: string;
  suggestions: readonly QuerySuggestion[];
  /** The dropdown's active index; suggestions come first, at 0 to suggestions.length - 1. */
  activeIndex: number;
  onPick: (index: number) => void;
  onHover: (index: number) => void;
}

/** Completions for the qualifier being typed, tied to the input by aria-activedescendant. */
export function QuerySuggestionList({ id, suggestions, activeIndex, onPick, onHover }: QuerySuggestionListProps) {
  const { t } = useTranslation();
  return (
    <ul role="listbox" id={id} aria-label={t("searchSuggestions_label")} className="flex flex-col gap-0.5 border-b border-muted/20 pb-1">
      {suggestions.map((suggestion, index) => (
        <li
          key={`${index}-${suggestion.completion}`}
          id={`${id}-${index}`}
          role="option"
          aria-selected={index === activeIndex}
          onMouseEnter={() => onHover(index)}
          onMouseDown={(event) => {
            // Keep the focus in the input.
            event.preventDefault();
            onPick(index);
          }}
          className={cn(
            "cursor-pointer rounded-lg px-2.5 py-1.5 font-mono text-xs",
            index === activeIndex ? "bg-primary/5 text-foreground" : "text-muted-foreground hover:bg-muted/40",
          )}
        >
          {suggestion.label}
        </li>
      ))}
    </ul>
  );
}
```

Create `components/dashboard/search/search-help.tsx`:

```tsx
import { CircleHelp } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTranslation } from "@/hooks/use-translation";

interface HelpRow {
  /** Qualifier names stay in English in every language. */
  syntax: string;
  description: string;
}

const HELP_ROWS: readonly HelpRow[] = [
  { syntax: '#tag  tag:"…"', description: "searchHelp_tag" },
  { syntax: 'in:"…"', description: "searchHelp_in" },
  { syntax: "site:example.com", description: "searchHelp_site" },
  { syntax: "url:…  title:…", description: "searchHelp_urlTitle" },
  { syntax: "is:fav  is:tagged", description: "searchHelp_is" },
  { syntax: "has:notes  has:cover", description: "searchHelp_has" },
  { syntax: "has:snapshot  is:broken", description: "searchHelp_snapshot" },
  { syntax: "after:2026-01-31  before:…", description: "searchHelp_dates" },
  { syntax: "age:<2w  updated:>1y", description: "searchHelp_age" },
  { syntax: '-word  !word  a or b  ( … )  "…"', description: "searchHelp_combine" },
];

const EXAMPLES = [
  "is:fav #design site:github.com age:<1m",
  'react -vue (#frontend or in:"Reading list")',
];

/** The "?" next to a search box: every qualifier, with examples. */
export function SearchHelp() {
  const { t } = useTranslation();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("searchHelp_open")}
          className="rounded-full p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <CircleHelp className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={t("searchHelp_title")} className="w-80 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">{t("searchHelp_title")}</h2>
        <dl className="space-y-1.5">
          {HELP_ROWS.map((row) => (
            <div key={row.syntax} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2">
              <dt><code className="font-mono">{row.syntax}</code></dt>
              <dd className="text-muted-foreground">{t(row.description)}</dd>
            </div>
          ))}
        </dl>
        <div className="space-y-1">
          <h3 className="font-medium">{t("searchHelp_examples")}</h3>
          {EXAMPLES.map((example) => (
            <code key={example} className="block rounded bg-muted px-1.5 py-1 font-mono">{example}</code>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
```

- [ ] **Step 5: Wire them into the search box**

In `components/dashboard/search-box.tsx`, replace:

```tsx
import { compileSearchQuery, parseSearchQuery, searchQueryText } from "@/lib/search-query";
```

with:

```tsx
import {
  applyCompletion,
  compileSearchQuery,
  parseSearchQuery,
  searchQueryText,
  suggestCompletions,
  type QuerySuggestion,
} from "@/lib/search-query";
import { tagPath } from "@/lib/tag-tree";
import { QuerySuggestionList } from "./search/query-suggestions";
import { SearchHelp } from "./search/search-help";
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
type DropdownItem =
  | { kind: "filter"; count: number }
```

with:

```tsx
type DropdownItem =
  | { kind: "suggestion"; suggestion: QuerySuggestion }
  | { kind: "filter"; count: number }
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
  const hasQuery = query.trim().length >= 2;
  const showDropdown = hasQuery;
```

with:

```tsx
  const hasQuery = query.trim().length >= 2;
  const completionSources = React.useMemo(() => ({
    tagPaths: Array.from(searchContext.tree.tagsById.keys())
      .map((id) => tagPath(searchContext.tree, id).map((tag) => tag.name).join("/"))
      .sort((left, right) => left.localeCompare(right)),
    collectionNames: searchContext.collections
      .filter((collection) => !collection.archivedAt && !collection.deletedAt)
      .map((collection) => collection.name),
  }), [searchContext]);
  const suggestions = React.useMemo(() => suggestCompletions(query, completionSources), [query, completionSources]);
  const showDropdown = hasQuery || suggestions.length > 0;
  const listboxId = React.useId();
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
    const next: DropdownItem[] = [];
    if (hasQuery && filterCount !== null) {
```

with:

```tsx
    const next: DropdownItem[] = [];
    for (const suggestion of suggestions) {
      next.push({ kind: "suggestion", suggestion });
    }
    if (hasQuery && filterCount !== null) {
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
  }, [showDropdown, hasQuery, filterCount, filteredTabs, bookmarkResults]);
```

with:

```tsx
  }, [showDropdown, suggestions, hasQuery, filterCount, filteredTabs, bookmarkResults]);
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
    switch (item.kind) {
      case "filter":
```

with:

```tsx
    switch (item.kind) {
      case "suggestion":
        setQuery(applyCompletion(query, item.suggestion));
        inputRef.current?.focus();
        return;
      case "filter":
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) { return; }
    if (e.key === "ArrowDown") {
```

with:

```tsx
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) { return; }
    if (e.key === "Tab" && !e.shiftKey && suggestions.length > 0) {
      e.preventDefault();
      const active = items[activeIndex];
      const suggestion = active?.kind === "suggestion" ? active.suggestion : suggestions[0];
      if (suggestion) {
        setQuery(applyCompletion(query, suggestion));
      }
      return;
    }
    if (e.key === "ArrowDown") {
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
  const isActive = (idx: number) => idx === activeIndex;
```

with:

```tsx
  const isActive = (idx: number) => idx === activeIndex;
  const activeSuggestionId = items[activeIndex]?.kind === "suggestion" ? `${listboxId}-${activeIndex}` : undefined;
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
```

with:

```tsx
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={suggestions.length > 0 ? listboxId : undefined}
          aria-activedescendant={activeSuggestionId}
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
        {shortcut && <kbd>{shortcut}</kbd>}
      </div>
```

with:

```tsx
        <span className="flex items-center gap-2">
          {shortcut && <kbd>{shortcut}</kbd>}
          <SearchHelp />
        </span>
      </div>
```

Also in `components/dashboard/search-box.tsx`, replace:

```tsx
            {filterIndex >= 0 && filterCount !== null && (
```

with:

```tsx
            {suggestions.length > 0 && (
              <QuerySuggestionList
                id={listboxId}
                suggestions={suggestions}
                activeIndex={activeIndex}
                onPick={handleSelect}
                onHover={setActiveIndex}
              />
            )}

            {filterIndex >= 0 && filterCount !== null && (
```

- [ ] **Step 6: Add the strings**

In `public/_locales/en/messages.json`, replace:

```json
  "search_filterList_other": {
    "message": "Show $1 matches in this list",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  }
}
```

with:

```json
  "search_filterList_other": {
    "message": "Show $1 matches in this list",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "searchSuggestions_label": {
    "message": "Suggestions"
  },
  "searchHelp_open": {
    "message": "Search syntax help"
  },
  "searchHelp_title": {
    "message": "Search syntax"
  },
  "searchHelp_tag": {
    "message": "Has the tag or one of its subtags; #dev/go matches tags whose path ends with dev/go."
  },
  "searchHelp_in": {
    "message": "In the collection with this name."
  },
  "searchHelp_site": {
    "message": "From this site or one of its subdomains."
  },
  "searchHelp_urlTitle": {
    "message": "The text appears in the URL, or in the title."
  },
  "searchHelp_is": {
    "message": "Favorites; bookmarks with at least one tag."
  },
  "searchHelp_has": {
    "message": "Has notes; has a cover image."
  },
  "searchHelp_snapshot": {
    "message": "Has a web snapshot; the page may be gone. Needs web snapshots."
  },
  "searchHelp_dates": {
    "message": "Saved on or after, or on or before, a date."
  },
  "searchHelp_age": {
    "message": "Saved, or last edited, less (<) or more (>) than d days, w weeks, m months, or y years ago."
  },
  "searchHelp_combine": {
    "message": "Leave a word out, match either side, group terms, or search for an exact phrase."
  },
  "searchHelp_examples": {
    "message": "Examples"
  }
}
```

In `public/_locales/zh_CN/messages.json`, replace:

```json
  "search_filterList_other": {
    "message": "在此列表中显示 $1 个匹配项",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  }
}
```

with:

```json
  "search_filterList_other": {
    "message": "在此列表中显示 $1 个匹配项",
    "placeholders": {
      "value1": {
        "content": "$1"
      }
    }
  },
  "searchSuggestions_label": {
    "message": "建议"
  },
  "searchHelp_open": {
    "message": "搜索语法帮助"
  },
  "searchHelp_title": {
    "message": "搜索语法"
  },
  "searchHelp_tag": {
    "message": "带有该标签或其子标签；#dev/go 匹配路径以 dev/go 结尾的标签。"
  },
  "searchHelp_in": {
    "message": "位于该名称的收藏集中。"
  },
  "searchHelp_site": {
    "message": "来自该网站或其子域名。"
  },
  "searchHelp_urlTitle": {
    "message": "网址或标题中包含该文字。"
  },
  "searchHelp_is": {
    "message": "已收藏；至少有一个标签。"
  },
  "searchHelp_has": {
    "message": "有备注；有封面图。"
  },
  "searchHelp_snapshot": {
    "message": "有网页快照；页面可能已失效。需要网页快照功能。"
  },
  "searchHelp_dates": {
    "message": "在某日期当天或之后、当天或之前保存。"
  },
  "searchHelp_age": {
    "message": "保存或最后编辑距今少于（<）或多于（>）若干天 d、周 w、月 m 或年 y。"
  },
  "searchHelp_combine": {
    "message": "排除某个词、匹配任一侧、分组，或搜索完整短语。"
  },
  "searchHelp_examples": {
    "message": "示例"
  }
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `bun test test/search-suggestions.test.tsx test/search-i18n.test.ts test/search-box-syntax.test.tsx test/search-box-navigation.test.tsx test/search-query-parse.test.ts test/search-query-match.test.ts`
Expected: PASS: 7 tests in `search-suggestions` and 1 in `search-i18n`, and the other four files are unchanged. The navigation test's last button is still the web search, because the help trigger sits inside the box and the dropdown is portaled after it.

- [ ] **Step 8: Type-check**

Run: `bun run compile`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add lib/search-query.ts components/dashboard/search/query-suggestions.tsx components/dashboard/search/search-help.tsx components/dashboard/search-box.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/search-suggestions.test.tsx test/search-i18n.test.ts
git commit -m "feat(search): complete qualifiers and explain the syntax in the search box

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- lib/search-query.ts components/dashboard/search/query-suggestions.tsx components/dashboard/search/search-help.tsx components/dashboard/search-box.tsx public/_locales/en/messages.json public/_locales/zh_CN/messages.json test/search-suggestions.test.tsx test/search-i18n.test.ts
```

---

### Task 6: Documentation and full verification

**Files:**
- Modify: `CLAUDE.md`, `ARCHITECTURE.md`

**Interfaces:**
- Consumes: everything above.
- Produces: the documented syntax, list filter, and search box; a green full run; a manual check list.

- [ ] **Step 1: Update `CLAUDE.md`**

In `CLAUDE.md`, replace:

```markdown
；下拉结果顺序：open tabs → bookmarks → 网页搜索回退（`runWebSearch`，`CURRENT_TAB`，详见注意事项「网页搜索回退」）
```

with:

```markdown
、`listFilter?: SearchListFilter`（列表页传入，见注意事项「搜索语法」）；输入按搜索语法解析，下拉结果顺序：补全建议 → 列表筛选行「在此列表中显示 N 个匹配项」（仅列表页）→ open tabs（只按纯文本）→ 本地书签（完整语法，当前工作区可见书签，guest/离线可用，最多 20 条）→ 服务端结果（只发送纯文本，去掉已列出的，再按完整语法本地复核）→ 网页搜索回退（原始输入，`runWebSearch`，`CURRENT_TAB`，详见注意事项「网页搜索回退」）；Tab/Enter 补全，`?` 按钮打开语法帮助
```

Also in `CLAUDE.md`, replace:

```markdown
- **详细架构**：见 [ARCHITECTURE.md](ARCHITECTURE.md)。
```

with:

```markdown
- **搜索语法**（`lib/search-query.ts`）：`parseSearchQuery` 把输入解析为语法树（空格 AND、`or`、括号、`-`/`!` 取反、引号），永不报错：未知限定符与无效值按纯文本处理，不配对的引号和括号在末尾闭合。限定符：`#标签`/`tag:"…"`（路径后缀匹配，含子标签）、`in:"收藏集"`（当前工作区任意状态的收藏集，忽略大小写）、`site:`（含子域名，忽略 `www.`）、`url:`、`title:`、`is:fav`、`is:tagged`、`has:notes`、`has:cover`、`has:snapshot`、`is:broken`（后两者需 C2 快照，未接入时不匹配）、`after:`/`before:`（本地日期，含当天）、`age:<N`/`age:>N`、`updated:<N`/`updated:>N`（`d`/`w`/`m`=30 天/`y`=365 天）。`compileSearchQuery(query, context)` 每个查询只解析一次标签路径与收藏集名，再逐个测试书签；`assumeTextMatches` 用于服务端结果：服务端已匹配文字，本地只复核限定符和取反词。上下文由 `useSearchContext()` 组装，书签 store 不依赖其他 store。
    - **列表筛选**：`useBookmarksStore.searchQuery` 保存已应用的列表筛选原文；store 的列表 getter 不再按它过滤，由视图经 `useListSearch()` 解析后过滤（书签列表、收藏、归档、回收站）。搜索框下拉中的「在此列表中显示 N 个匹配项」行（`useSearchListFilter`）把当前输入设为 `searchQuery`，并在筛选栏显示可移除的「搜索：«query»」chip（`SearchFilterChip`）；「清除全部」一并清除。归档和回收站筛选时：只列出匹配的书签与含匹配项的整个收藏集，回收站隐藏标签组和「清空回收站」；恢复或删除收藏集仍作用于整个收藏集。
    - F 的 Karakeep 导入用 `convertKarakeepQuery` 转换智能列表（`list:` → `in:`，其他不支持的限定符时跳过并列出）。
- **详细架构**：见 [ARCHITECTURE.md](ARCHITECTURE.md)。
```

- [ ] **Step 2: Update `ARCHITECTURE.md`**

In `ARCHITECTURE.md`, replace:

```markdown
│       ├── search-box.tsx      # 统一搜索栏（新标签页英雄区 + 集合内联）；open tabs / 书签 / 网页搜索三段下拉（网页搜索经 runWebSearch 在当前标签页交给浏览器默认搜索引擎）；size="sm|lg"；collectionId 过滤
```

with:

```markdown
│       ├── search-box.tsx      # 每个页面唯一的搜索框：解析搜索语法；下拉为补全建议 / 列表筛选行（列表页）/ open tabs / 本地书签 / 服务端书签 / 网页搜索（经 runWebSearch 在当前标签页交给浏览器默认搜索引擎）；size="sm|lg"；collectionId 过滤
│       ├── search/             # search-filter-chip.tsx（已应用的列表筛选 chip）、query-suggestions.tsx（补全 listbox）、search-help.tsx（语法帮助 popover）
```

Also in `ARCHITECTURE.md`, replace:

```markdown
│   ├── reveal-bookmark.ts  # revealBookmark(id)：切换到书签所在工作区/集合、清空筛选并高亮
```

with:

```markdown
│   ├── reveal-bookmark.ts  # revealBookmark(id)：切换到书签所在工作区/集合、清空筛选并高亮
│   ├── search-query.ts     # 搜索语法：parseSearchQuery、compileSearchQuery/matchesSearchQuery、searchQueryText、补全（suggestCompletions/applyCompletion）、convertKarakeepQuery
```

Also in `ARCHITECTURE.md`, replace:

```markdown
│   ├── use-workspace-collection-reset.ts # 所选集合不在当前工作区时回退到 "all"
```

with:

```markdown
│   ├── use-workspace-collection-reset.ts # 所选集合不在当前工作区时回退到 "all"
│   ├── use-search-context.ts  # 搜索语法上下文：标签树、当前工作区收藏集（C2 后含快照查询）
│   ├── use-list-search.ts     # useListSearch（已应用的列表筛选）与 useSearchListFilter（筛选行计数）
```

- [ ] **Step 3: Run the full checks**

Run each command and read its whole output:

```bash
bun test
bun run compile
bun run build
bun run build:firefox
```

Expected: every test passes; there are no type errors; both builds succeed. This plan adds 47 tests in 6 new files and changes one existing test.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md ARCHITECTURE.md
git commit -m "docs(search): document the search syntax and the list filter

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- CLAUDE.md ARCHITECTURE.md
```

- [ ] **Step 5: Report to the user, with the manual checks**

Report the commits and the test counts. Ask the user to run these checks in a real browser (`.output/chrome-mv3`):

1. **Guest search.** As a guest, type `#` in the search box and pick a tag. Add `is:fav` and check the local results. Then try `site:github.com -#archive`.
2. **Filter rows.** On the bookmark list, Favorites, Archive, and Trash, choose "Show N matches in this list".
   - Check the chip, the counts, and select all.
   - In Trash, "Empty trash" is hidden while filtering.
   - Restoring an archived collection while filtering still restores all of it.
3. **Signed in.** Type a misspelled word together with a qualifier, and check that server results appear and respect the qualifier.
4. **Pasted URL.** Paste a URL with parentheses, such as a Wikipedia link, and check that it searches.
5. **Help and keyboard.**
   - Open "?" with the keyboard.
   - Complete `in:` with Tab.
   - With a screen reader, check that the highlighted suggestion is announced.
6. **Chinese.** Switch the language to Chinese and check the placeholder and the help.
