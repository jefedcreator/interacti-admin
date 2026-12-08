# Search Console in the admin: design

**Status:** draft for the owner's review, 2026-12-08 · **Repos:** `admin` plus the `/api/admin` surface of `0nbox`, `strive`, `parcours`, `sara`, `fluid`.
**Builds on:** the admin design (`2026-10-22-interacti-admin-design.md`, §5 access, §6.7 analytics), the GA4 backends plan (`2026-10-26-product-analytics-backends.md`) and the analytics redesign (`2026-10-27-product-analytics-dashboard-redesign.md`).

Each decision is marked:

- **Decided:** said by the owner on 2026-12-08. Don't change it without asking.
- **Call:** chosen while designing, with the reason. The owner can override it.
- **Builder:** left open. Use your judgement.

---

## 1. What this is and why

The owner reads Google Search Console today by asking Claude, through the `gscServer` MCP server (`mcp-search-console` 0.4.3, run read-only by `~/Library/Application Support/mcp-gsc/run-interacti-search-console` with an interacti service account). This puts the part they look at most, how each product does in Google search, on that product's page in the admin, so it takes a glance instead of a conversation. (Decided: a read-only view of clicks, searches and top pages.)

**What "convert" means here (Call):** the Python server is not wrapped or deployed. The admin is static files with no server and no secret (admin design §4, §5), so it can neither run the MCP server nor hold its key. Instead, the few Search Console reads the view needs are rebuilt in TypeScript as a new kit module in each product, exactly as GA4 was. The MCP server stays as it is for use from Claude.

## 2. Goals, non-goals, anti-goals

**Goals**
1. Each product answers `GET /api/admin/search-console?days=7|30|90` with its Search Console totals, a daily line and its top searches and pages, read from Google by the product's own server.
2. Each product's home page has two tabs, **Analytics** and **Search Console**. Each tab still fits one screen with no page scroll on desktop. (Decided: tabs on home.)
3. A product without Search Console set up says so in one line, and the rest of the page keeps working.

**Non-goals (v1):** URL inspection and indexing checks; sitemaps (listing, submitting or deleting); adding or removing sites; country, device or search-appearance breakdowns; drilling from a search into its pages or back; per-row change against the previous period; Discover, News, image or video search (web search only); any write to Google.

**Anti-goals: failure even if it works**
- The service-account key reaches the browser, a log, an error message or a cache key.
- A Search Console failure takes down the product, the Analytics tab or the admin sign-in.
- A partial last day of data reads as a fall in clicks.
- A rise in average position (which means ranking *worse*) is shown in green.
- The dashboard learns anything product-specific: which site belongs to which product lives in that product's environment, not in the admin.

## 3. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **A kit module and route in each product** (`/api/admin/search-console`), as GA4 | Five repos to change and five sets of secrets, but it matches the one-API-per-product architecture, keeps the key on product servers, and reuses the GA4 kit's proven error, cache and credential handling | **Chosen** (Call; one sensible way) |
| B | One central service (wrap or port the MCP server) that the admin calls for every product | One key in one place, but it gives the admin a backend, a second auth surface and a second deploy, all ruled out by admin design §4 | Rejected |
| C | Call Google from the browser | Needs the key or an OAuth flow in the admin page; the admin holds no secret | Rejected |

Placement on screen, chosen by the owner from three sketches: **tabs on the product home** (chosen); its own sidebar page at `/:product/search` (rejected: adds a nav item and a reserved resource key); below the analytics (rejected: brings back the page scroll the October redesign removed).

## 4. The product API

### 4.1 Route

| Method and path | Does | Success |
|---|---|---|
| `GET /api/admin/search-console?days=7\|30\|90` | Search Console figures for the window | 200 `ApiResponse<AdminSearchConsole>` in the repo's envelope |
| `OPTIONS /api/admin/search-console` | CORS preflight | 204 |

Everything in admin design §5 applies unchanged: admin off answers 404 before anything else; bearer token checked in constant time (401); CORS from `ADMIN_ORIGIN` only; `Cache-Control: no-store`. `days` outside 7, 30 and 90, a repeated `days`, or any other parameter answers 422 (`.strict()`). Order of refusal is 404, then 401, then 422, as for analytics. The key `search-console` is reserved: no registry resource may use it, and each repo's registry test says so.

The handler follows the AGENTS.md middleware standard: `withMiddleware<null, null, AdminAnalyticsQuery>(searchConsoleHandler, [adminAuthMiddleware, adminAnalyticsQueryMiddleware])`, with the handler reading `request.query!` and no casts. The query contract is the analytics one exactly (`days` only, 7, 30 or 90), so the route reuses that validator rather than adding a copy (Call). All five repos' `withMiddleware` already takes `<Body, Path, Query>` (checked 2026-12-08), and each analytics route is the model to copy.

### 4.2 Shape

```ts
type AdminSearchConsole = {
  days: 7 | 30 | 90;
  configured: boolean;            // false: GSC_SITE_URL unset or the key is unusable
  note: string | null;            // what's missing, or "Search Console counts up to 5 Dec. …"
  through: string | null;         // YYYY-MM-DD, the window's last day (Pacific Time); null when not configured
  metrics: {
    key: 'clicks' | 'impressions' | 'ctr' | 'position';
    label: string;                // "Clicks", "Impressions", "Click-through rate", "Average position"
    count: number;
    previous: number;
    unit?: 'number' | 'percent' | 'decimal';
    better?: 'higher' | 'lower';  // absent means higher; position sends 'lower'
  }[];
  series: { key: string; label: string; points: { date: string; count: number }[] }[];
  top: {
    queries: SearchRow[];         // at most 10, by clicks descending
    pages: SearchRow[];           // at most 10, by clicks descending
  };
};

type SearchRow = {
  key: string;                    // the search text, or the page's path ("/blog/x"; "/" for the root)
  clicks: number;
  impressions: number;
  ctr: number;                    // percent points, 1 decimal: 2.6 means 2.6%
  position: number;               // 1 decimal
};
```

- `metrics` and `series` have the same shape as `AdminAnalytics`, so the dashboard's `StatTile` and `AnalyticsChart` draw them. `unit` and `better` are generic display hints, not product rules.
- **Metrics (Call):** clicks (`number`), impressions (`number`), click-through rate (`percent`, as percent points with one decimal, like GA's engagement rate), average position (`decimal`, one decimal, `better: 'lower'`). Totals come from a request with no dimensions, so they are Google's own totals, not sums of rows: Google drops anonymised searches from row-level results, so the top-searches rows will not add up to the clicks tile, and that is correct.
- **Series (Call):** one line, `clicks`, one point per window day, `0` for a day Google has no row for, so `points.length === days`. Impressions are left off the chart because they run tens of times higher than clicks and the chart shares one scale across its lines, which would flatten clicks to the floor. The impressions tile still carries their trend.
- **Top rows (Call):** dimension `query` and dimension `page`, each `rowLimit: 10`, ordered by clicks descending (Google's default), current window only. A page is sent as its path and query string with the origin removed (`https://www.usestrive.run/blog/x` → `/blog/x`); a URL that doesn't parse is sent as it came.

### 4.3 The window

- Search Console reports in **Pacific Time** and keeps finalising for about two to three days. The kit first asks for the dimension `date` over the last 10 days (`dataState: 'final'`, the API default) and takes the latest date returned as `through`. The window is `days` whole days ending on `through`; `previous` is the same number of days immediately before. This keeps a half-counted day from reading as a fall, the same rule GA4 uses with "yesterday". (Call)
- A site with no final data in the last 10 days (new, or just verified) uses today minus 3 days in Pacific Time as `through`. (Call)
- `note` names the last day: "Search Console counts up to 5 Dec. Its figures settle two to three days after the day itself." (Builder: tune the wording to the dashboard's voice, admin design §8.6.)

### 4.4 Google requests

- API: Search Console API v1, `POST https://searchconsole.googleapis.com/webmasters/v3/sites/{siteUrl}/searchAnalytics/query` (site URL path-encoded), scope `https://www.googleapis.com/auth/webmasters.readonly`, body field `type: 'web'` (`searchType` is the deprecated name).
- Per uncached load: the settled-date probe, then in parallel: totals current, totals previous, daily current, top queries, top pages. Six calls. Each has the GA kit's 10 s timeout.
- **Cache (Call, as GA4):** one in-process entry per `siteUrl|days`, fifteen minutes for a success, sixty seconds for a failure, with in-flight requests shared, so the dashboard's own retries and four tabs open at once make one set of Google calls.

### 4.5 Configuration and credentials

| Variable | Meaning |
|---|---|
| `GSC_SITE_URL` | The Search Console property, exactly as Search Console names it: `sc-domain:usestrive.run` for a domain property, or `https://www.usestrive.run/` for a URL-prefix one. Unset means not configured. |
| `GSC_SERVICE_ACCOUNT_B64` | Optional. Base64 of the service-account JSON key. When unset, the kit uses `GA_SERVICE_ACCOUNT_B64`. |

- **Why the fallback (Call):** one service account can read both GA4 and Search Console, so in the common case the owner adds that one account to each Search Console property and sets only `GSC_SITE_URL`. A separate key stays possible, for example the one `gscServer` already uses.
- Both are optional strings in each repo's `src/env.js`, as the GA variables are; none fails boot.
- **Not configured (200, `configured: false`, empty `metrics`, `series` and `top`, `through: null`):** `GSC_SITE_URL` unset; `GSC_SITE_URL` that is neither `sc-domain:<host>` nor an `https://` URL ending in `/`; no key in either variable; a key that isn't base64, isn't JSON, or lacks `client_email` or `private_key`. Each `note` names the variable to fix and never echoes its value.
- **Google failing (502, `{ message }`), fixed strings only:**
  - "Search Console rejected the service account" (token exchange fails, 401)
  - "The service account can't see this Search Console site" (403)
  - "Search Console doesn't know that site" (404)
  - "Search Console quota exceeded" (429)
  - "Search Console didn't answer" (network error, timeout)
  - "Search Console answered with an error" (anything else)
- The key is never returned, logged, placed in an error or in a cache key. Tests pin this as the GA kit's do: a thrown error carrying the key text still produces a fixed message.

### 4.6 Files per product

As the GA4 backends plan's file map, with `search-console` in place of `analytics`:

- `src/backend/admin/kit/search-console.ts` and `kit/__tests__/search-console.test.ts`: **byte-identical in all five repos** (`md5 -q` equal). Query parsing, window maths, Google calls, mapping, cache, fixed errors. Dependencies (`fetch`, `accessToken`, `now`) injectable for tests. Reuse `google-auth-library`'s `JWT`, already installed for GA4, with the kit's own client map (keyed by `client_email`), separate from the GA kit's, so the two scopes' tokens never share a client.
- Per repo: `src/env.js`, `src/backend/admin/middleware.ts` (query validator), `handlers.ts` (handler in the repo's envelope), `docs.ts`, `src/app/api/admin/search-console/route.ts`, `__tests__/search-console.test.ts` (middleware, handler and order of refusal), registry test (reserved key), `.env.example`, `deploy/README.md`, `.github/workflows/deploy.yml` (Fluid has none), regenerated `public/openapi.json`.
- No schema or Prisma change. No new dependency.

## 5. The dashboard

### 5.1 Tabs on the product home

```
┌ Strive · SaaS ──────────────────────────────── Live ┐
│ [Analytics]  Search Console               7 30 90   │
├─────────────────────────────────────────────────────┤
│ Clicks     Impressions   Click-through   Avg pos.   │
│ 1,240      48,210        2.6%            14.3       │
│ ↑ 12%      ↑ 8%          ↑ 4%            ↓ 8% (good)│
│ ───── clicks chart ─────────────────────────────────│
│ Top searches              │ Top pages               │
│ strive app     310  4.1%  │ /             520  3.9% │
│ run tracker    142  2.2%  │ /blog/…       210  1.8% │
│ …   (scrolls inside)      │ …   (scrolls inside)    │
│ Search Console counts up to 5 Dec. …                │
└─────────────────────────────────────────────────────┘
```

- **State in the URL (Call):** `?view=search-console` selects the tab; absent or anything else is Analytics. `?days=` stays shared, so the period carries across tabs. Switching replaces the URL, keeps every other parameter and doesn't scroll, as `useDays` does.
- **Tabs:** a `role="tablist"` with two `role="tab"` buttons and arrow-key movement, styled with the existing pill or period-switch look (Builder: reuse `PeriodSwitch`'s segmented control if it reads right). The period switch sits on the tab row, at the right, for both tabs.
- **Not-ready products** (`connection.state !== 'ready'`) show the existing connection message and no tabs.
- **Fits one screen (Decided, from the October redesign):** tiles at the top, the clicks chart, then the two top lists side by side (stacked below `lg`), filling the remaining height. The lists scroll inside their own box; the page doesn't scroll on desktop.

### 5.2 Tiles and trend colour

- Tiles reuse `StatTile`. It gains `better?: 'higher' | 'lower'`; with `'lower'`, a fall is green and a rise red, and the arrow still shows the direction the number moved. For a `'lower'` metric the trend also carries screen-reader text ", better" or ", worse" after the arrow, so the colour is never the only signal (Call).
- `formatMetricValue` gains `unit: 'decimal'`: one decimal place (`14.3`).
- The types in `src/types/admin.ts` gain `'decimal'` in `MetricUnit`, the optional `better`, and `AdminSearchConsole` / `SearchRow`.

### 5.3 Top lists

- Two plain tables built from `primitives/table.tsx`, headed "Top searches" and "Top pages", columns: the search or page, Clicks, Impressions, CTR, Position. Numbers right-aligned and tabular. Long text truncates with the full value in a `title`.
- A page is text, not a link (Call): the admin never sends the owner off to a product page from here; the path is enough to recognise it.
- No sorting, paging or search. Ten rows is the whole list.

### 5.4 Data and states

- `api.searchConsole(days)` in `src/utils/api.ts`, `useSearchConsoleQuery(slug, days)` in `src/hooks/queries/`, key `adminKeys.searchConsole(slug, days)` → `['admin', slug, 'search-console', days]`. The query is only enabled while the Search Console tab is showing, so opening a product doesn't call Google twice.
- States mirror `AnalyticsSection`, in its words: loading skeletons; `configured: false` shows the product's `note`; 404 or admin off shows "Search Console isn't available from {product} yet."; 401 shows "{product} didn't accept this token."; anything else shows "Couldn't load Search Console." with the product's message and Try again.
- `AnalyticsSection` is split so that its header (heading, tabs, period switch) is shared and each tab renders only its body (Builder: the exact split).

## 6. Rollout

1. **Kit, in Strive first** (the reference, as for GA4), fully tested, then copied byte-identical to 0nbox, Parcours, Sara and Fluid.
2. **Per-repo wiring** in each repo, in a fresh `git worktree` on a new branch from `main`. All five product repos have uncommitted work on `main` today: never stash, reset or commit it.
3. **Dashboard** in `admin`, on its own branch, against Strive locally.
4. **Gates:** each repo's `yarn check` and `yarn test` green before every commit; admin `yarn check`, vitest and its Playwright tests.
5. **Commits** follow the Interacti Git commit rules in AGENTS.md: one subject line, no body or trailers, author and committer `jefedcreator <jefedcreator@users.noreply.github.com>`.

**What the owner does outside the code** (blocks only the live check, not the build):

1. Enable the **Google Search Console API** in the Google Cloud project that holds the GA service account.
2. In each product's Search Console property: **Settings → Users and permissions → Add user**, the service account's email, permission **Restricted** (read-only is enough).
3. Note each property's exact name (`sc-domain:onbox.live`, or the full `https://…/` prefix).
4. Set `GSC_SITE_URL` (and `GSC_SERVICE_ACCOUNT_B64` only if using a different account) as a deploy secret in each product that has a property. Sara and Fluid answer `configured: false` until they have one.

## 7. Verification

- Kit tests pin: totals never summed from daily rows; days Google omits are 0 at the start, middle and end; `through` from the probe, and the today−3 fallback; position's `better: 'lower'`; CTR as percent points; page paths stripped of origin; every misconfiguration → `configured: false` with a note naming the variable and not its value; every Google failure → its fixed string with the key absent from body and message; one Google round for four concurrent requests; failures remembered 60 s.
- Per-repo tests pin the order of refusal (404 → 401 → 422) and the reserved key.
- Dashboard tests: tabs switch by click and keyboard and keep `?days`; the Search Console query doesn't fire on the Analytics tab; `better: 'lower'` colours a fall green; `decimal` formats one place; each error state's line.
- Live: Strive's home, Search Console tab, at 1280×800 shows tiles, chart and both lists with no page scroll, and the clicks tile matches Search Console's own Performance report for the same dates.

## 8. Left to the builder

- Wording of the note (§4.3).
- How `AnalyticsSection` is split (§5.4) and whether `PeriodSwitch`'s control is reused for the tabs (§5.1).
- Mobile layout of the Search Console tab, within the existing full-height product section (§5.1).
