# Search Console in the Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each product answers `GET /api/admin/search-console?days=7|30|90` with its Google Search Console clicks, impressions, click-through rate, average position, daily clicks and top 10 searches and pages, and each product's home in the admin shows them on a Search Console tab beside Analytics.

**Architecture:** One self-contained kit module, `src/backend/admin/kit/search-console.ts`, is written and tested once in Strive, then copied byte-identical into 0nbox, Parcours, Sara and Fluid, exactly as `kit/analytics.ts` was. It calls the Search Console API with a service account (`google-auth-library` JWT for the token, `fetch` for the calls, both injectable), caches in process, and maps every failure to a fixed 502 message. Each repo adds only thin wiring: env, handler, route, docs, deploy variables. The dashboard gets a tab strip on the product home, a Search Console body that reuses `StatTile` and `AnalyticsChart`, and two top-10 tables.

**Tech Stack:** Next.js route handlers, TypeScript, Zod, Vitest, `google-auth-library` (already installed in every product) · Vite, React, TanStack Query, Tailwind, Vitest + MSW, Playwright (admin). yarn 1.22 everywhere.

**Spec:** `admin/docs/superpowers/specs/2026-12-08-search-console-design.md`. Also: admin design §5 and §6.7 (`2026-10-22-interacti-admin-design.md`), and the GA4 backends plan (`2026-10-26-product-analytics-backends.md`), whose file layout this copies.

## Global Constraints

- **Contract:** `GET /api/admin/search-console?days=7|30|90`, bearer-protected like every admin route; 200 `ApiResponse<AdminSearchConsole>` in the repo's own envelope (Parcours adds `success: true`); `OPTIONS` answers 204; admin off → 404, bad token → 401, then bad `days`, a repeated `days` or any other parameter → 422 `Invalid query parameter: <name>`; Google failing → 502 `{ message }`. The key `search-console` is reserved: no resource may use it.
- **Shape:** `{ days, configured, note, through, metrics, series, top: { queries, pages } }` exactly as spec §4.2. Metrics in order `clicks` "Clicks" (`number`), `impressions` "Impressions" (`number`), `ctr` "Click-through rate" (`percent`, percent points, 1 decimal), `position` "Average position" (`decimal`, 1 decimal, `better: 'lower'`). One series, `clicks` "Clicks". Top rows at most 10 each, `{ key, clicks, impressions, ctr, position }`.
- **Window:** ends on `through`, the latest date the settled-day probe returns (`dataState: 'final'`, last 10 days in Pacific Time, `America/Los_Angeles`); today − 3 in Pacific Time when the probe has no rows. `previous` is the `days` days before. `points.length === days`, 0 for a missing day.
- **Google:** `POST https://searchconsole.googleapis.com/webmasters/v3/sites/{encodeURIComponent(GSC_SITE_URL)}/searchAnalytics/query`, scope `https://www.googleapis.com/auth/webmasters.readonly`, body `type: 'web'`, `dataState: 'final'`, 10 s timeout per call.
- **Env:** `GSC_SITE_URL` (optional; `sc-domain:<domain>` or an `https://` URL ending in `/`), `GSC_SERVICE_ACCOUNT_B64` (optional; falls back to `GA_SERVICE_ACCOUNT_B64`). Neither fails boot.
- **Fixed 502 messages, nothing else ever:** "Search Console rejected the service account" · "The service account can't see this Search Console site" · "Search Console doesn't know that site" · "Search Console quota exceeded" · "Search Console didn't answer" · "Search Console answered with an error".
- **Credentials:** the key is never returned, logged, placed in a message or a cache key. The dashboard never sees it.
- **Cache:** per `siteUrl|days`; success 15 minutes, failure 60 seconds; concurrent calls share one request.
- **Same kit everywhere:** `kit/search-console.ts` and `kit/__tests__/search-console.test.ts` have equal `md5 -q` in all five repos.
- **Repos:** every product repo, and `admin`, has uncommitted work on `main`. Never stash, reset or commit it. Work in a fresh `git worktree` per repo on branch `feat/admin-search-console` (admin: `feat/search-console`), with its own `yarn install --frozen-lockfile`.
- **No schema, Prisma or dependency change** in any repo.
- **Admin rules (admin CLAUDE.md):** black and white with opacity steps only, except the existing trend green/red in `StatTile`; Switzer 400/500; no product rules in the dashboard; the token never in a URL, log or error.
- **Commits (AGENTS.md):** one subject line, no body, no trailers, no tool or model names. Author and committer `jefedcreator <jefedcreator@users.noreply.github.com>`, set with `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL`. Check with `git log -1 --format=fuller`. Every `git commit` below means this form.
- **Gates:** products: `yarn check` and `yarn test` green before each commit. Admin: `yarn typecheck`, `yarn test`, and `yarn e2e` for Task 7. Node per each repo's `engines` (Sara `>=24.15.0 <25`).

## Review Focus

1. **Evening in UTC is still the day before in Pacific Time.** The fallback `through` and the probe's range must come from Pacific dates, not UTC ones. Pinned in Task 1 ("falls back to three days before today in Pacific Time").
2. **Anonymised searches.** Google leaves them out of row results, so the clicks tile is larger than the sum of the top searches. Totals must come from the report with no dimensions, never from summed rows. Pinned in Task 1.
3. **A product deployed before its property exists, or set up with `GSC_SITE_URL=https://www.usestrive.run` (no trailing slash).** Expect 200 `configured: false` with a note naming the variable: not a 500, not a 502, and no Google call. Pinned in Task 1.
4. **A new site whose previous period is 0.** Average position reads "New" in neutral ink; "lower is better" reverses the colour only for a real move. Pinned in Task 4.
5. **A long search or a 60-character page path on a 375px phone.** The page must not scroll sideways, and the text truncates with its full value in `title`. Pinned in Task 7.

---

### Task 1: The kit module, in Strive

**Files (worktree `../strive-search-console`, branch `feat/admin-search-console` from Strive's `main`):**
- Create: `src/backend/admin/kit/search-console.ts`
- Create: `src/backend/admin/kit/__tests__/search-console.test.ts`
- Modify: `src/env.js` (add `GSC_SITE_URL` and `GSC_SERVICE_ACCOUNT_B64` as `z.string().optional()` in `server`, and in `runtimeEnv`, next to the GA variables)

**Interfaces:**
- Consumes from `./analytics`: `type AnalyticsDays`.
- Produces, exported from `kit/search-console.ts`:
  ```ts
  export type SearchConsoleUnit = 'number' | 'percent' | 'decimal';
  export type SearchConsoleMetric = {
    key: 'clicks' | 'impressions' | 'ctr' | 'position';
    label: string; count: number; previous: number;
    unit?: SearchConsoleUnit; better?: 'higher' | 'lower';
  };
  export type SearchRow = { key: string; clicks: number; impressions: number; ctr: number; position: number };
  export type AdminSearchConsole = {
    days: AnalyticsDays; configured: boolean; note: string | null; through: string | null;
    metrics: SearchConsoleMetric[];
    series: { key: string; label: string; points: { date: string; count: number }[] }[];
    top: { queries: SearchRow[]; pages: SearchRow[] };
  };
  export type SearchConsoleEnv = { GSC_SITE_URL?: string; GSC_SERVICE_ACCOUNT_B64?: string; GA_SERVICE_ACCOUNT_B64?: string };
  export type SearchConsoleDeps = {
    fetch: typeof fetch;
    accessToken: (account: { client_email: string; private_key: string }) => Promise<string>;
    now: () => Date;
  };
  export function createSearchConsole(env: SearchConsoleEnv, deps?: Partial<SearchConsoleDeps>): { read(days: AnalyticsDays): Promise<AdminSearchConsole> };
  export function readSearchConsole(days: AnalyticsDays): Promise<AdminSearchConsole>; // singleton over '@/env'
  ```

Test fixtures (use throughout): `SITE = 'sc-domain:usestrive.run'`; `ENDPOINT = 'https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Ausestrive.run/searchAnalytics/query'`; a service account `{ client_email: 'gsc@example.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nMIIE…\n-----END PRIVATE KEY-----\n' }` as base64; `now = new Date('2026-12-06T20:00:00Z')` (12:00 on 6 Dec in Pacific Time). A fake `fetch` that answers by request body: the probe (`dimensions: ['date']`, `endDate` = today) returns date rows through `2026-12-04`; the rest answer from per-test tables. For `days: 7` that gives the window `2026-11-28`–`2026-12-04` and previous `2026-11-21`–`2026-11-27`. Mock `@/env` with `vi.hoisted` as `kit/__tests__/analytics.test.ts` does.

- [ ] **Step 1: Write the failing tests** in `kit/__tests__/search-console.test.ts`, under `describe('search console kit')`:

```ts
it('asks for the settled day, then totals for both windows, the daily line and the top searches and pages', async () => {
  // read(7). Six POSTs to ENDPOINT, each with `Authorization: Bearer tok` and an AbortSignal.
  // Bodies (as a set, not in order):
  //  { startDate:'2026-11-26', endDate:'2026-12-06', dimensions:['date'], type:'web', dataState:'final', rowLimit:25 }
  //  { startDate:'2026-11-28', endDate:'2026-12-04', type:'web', dataState:'final' }
  //  { startDate:'2026-11-21', endDate:'2026-11-27', type:'web', dataState:'final' }
  //  { startDate:'2026-11-28', endDate:'2026-12-04', dimensions:['date'], type:'web', dataState:'final', rowLimit:7 }
  //  { startDate:'2026-11-28', endDate:'2026-12-04', dimensions:['query'], type:'web', dataState:'final', rowLimit:10 }
  //  { startDate:'2026-11-28', endDate:'2026-12-04', dimensions:['page'], type:'web', dataState:'final', rowLimit:10 }
  // and result.through === '2026-12-04'
});

it('maps totals to four tiles: CTR as percent points, position as a decimal where lower is better', async () => {
  // current { clicks:1240, impressions:48210, ctr:0.025721, position:14.2783 }
  // previous { clicks:1107, impressions:44620, ctr:0.02481, position:15.512 }
  expect(result.metrics).toEqual([
    { key: 'clicks', label: 'Clicks', count: 1240, previous: 1107, unit: 'number' },
    { key: 'impressions', label: 'Impressions', count: 48210, previous: 44620, unit: 'number' },
    { key: 'ctr', label: 'Click-through rate', count: 2.6, previous: 2.5, unit: 'percent' },
    { key: 'position', label: 'Average position', count: 14.3, previous: 15.5, unit: 'decimal', better: 'lower' },
  ]);
});

it('takes the clicks tile from the report with no dimensions, never the sum of rows', async () => {
  // totals clicks 1240; daily rows sum to 900; top queries sum to 450 → clicks tile count 1240
});

it('fills days Google omitted with 0 at the start, the middle and the end', async () => {
  // daily rows only for 2026-11-29 (5) and 2026-12-02 (9) → points has 7 entries,
  // [{date:'2026-11-28',count:0},{date:'2026-11-29',count:5},0,0,{date:'2026-12-02',count:9},0,0]
  // and series === [{ key:'clicks', label:'Clicks', points }]
});

it('falls back to three days before today in Pacific Time when the probe has no rows', async () => {
  // now = 2026-12-06T05:00:00Z (21:00 on 5 Dec in Pacific Time), probe returns no rows
  // probe body has startDate '2026-11-25', endDate '2026-12-05'; result.through === '2026-12-02'
});

it('sends pages as their path and query, and searches as Google wrote them', async () => {
  // page keys 'https://www.usestrive.run/', 'https://www.usestrive.run/blog/x?y=1', 'not a url'
  // → top.pages keys '/', '/blog/x?y=1', 'not a url'
  // query row { keys:['strive app'], clicks:310, impressions:7560, ctr:0.041005, position:3.2361 }
  // → { key:'strive app', clicks:310, impressions:7560, ctr:4.1, position:3.2 }
});

it('names the last counted day in the note', async () => {
  expect(result.note).toBe('Search Console counts up to 4 Dec. Its figures settle two to three days after the day itself.');
});

it('answers zeros, not an error, when Google has no rows for the window', async () => {
  // totals and lists return {} → every metric count/previous 0, top lists [], configured true
});

describe('configuration', () => {
  it.each([
    [{}, 'Set GSC_SITE_URL on the server and restart it.'],
    [{ GSC_SITE_URL: 'usestrive.run', GA_SERVICE_ACCOUNT_B64: VALID }, 'GSC_SITE_URL must be sc-domain:<domain> or an https:// address ending in /.'],
    [{ GSC_SITE_URL: 'http://usestrive.run/', GA_SERVICE_ACCOUNT_B64: VALID }, 'GSC_SITE_URL must be sc-domain:<domain> or an https:// address ending in /.'],
    [{ GSC_SITE_URL: 'https://www.usestrive.run', GA_SERVICE_ACCOUNT_B64: VALID }, 'GSC_SITE_URL must be sc-domain:<domain> or an https:// address ending in /.'],
    [{ GSC_SITE_URL: SITE }, 'Set GSC_SERVICE_ACCOUNT_B64 or GA_SERVICE_ACCOUNT_B64 on the server and restart it.'],
    [{ GSC_SITE_URL: SITE, GSC_SERVICE_ACCOUNT_B64: '%%%' }, "GSC_SERVICE_ACCOUNT_B64 isn't valid base64."],
    [{ GSC_SITE_URL: SITE, GA_SERVICE_ACCOUNT_B64: b64('not json') }, "GA_SERVICE_ACCOUNT_B64 doesn't decode to JSON."],
    [{ GSC_SITE_URL: SITE, GSC_SERVICE_ACCOUNT_B64: b64('{"client_email":"a@b"}') }, 'GSC_SERVICE_ACCOUNT_B64 needs client_email and private_key.'],
  ])('%o answers configured: false with its note and calls nothing', async (env, note) => {
    // → { days:30, configured:false, note, through:null, metrics:[], series:[], top:{ queries:[], pages:[] } }
    // fetch and accessToken not called
  });

  it('prefers GSC_SERVICE_ACCOUNT_B64 over GA_SERVICE_ACCOUNT_B64', async () => {
    // accessToken called with the GSC account's client_email
  });

  it('accepts an https URL-prefix property and encodes it in the path', async () => {
    // GSC_SITE_URL 'https://www.usestrive.run/' → URL '.../sites/https%3A%2F%2Fwww.usestrive.run%2F/searchAnalytics/query'
  });
});

describe('errors', () => {
  it.each([
    ['the token exchange throws', 'Search Console rejected the service account'],
    ['Google answers 401', 'Search Console rejected the service account'],
    ['Google answers 403', "The service account can't see this Search Console site"],
    ['Google answers 404', "Search Console doesn't know that site"],
    ['Google answers 429', 'Search Console quota exceeded'],
    ['Google answers 500', 'Search Console answered with an error'],
    ['fetch throws', "Search Console didn't answer"],
    ['Google answers 200 with invalid JSON', 'Search Console answered with an error'],
  ])('%s → 502 %s', async (_case, message) => {
    // rejects with HttpException, status 502, message exactly `message`
  });

  it('no output ever contains the private key', async () => {
    // accessToken throws new Error(private_key); then fetch answers 403 with the key in its body:
    // neither error's message nor JSON.stringify(error) contains 'BEGIN PRIVATE KEY'
  });
});

describe('caching', () => {
  it('one answer per site and period within 15 minutes, then asks again', async () => {});
  it('a failure is remembered for 60 seconds', async () => {});
  it('concurrent calls share one request', async () => {}); // two read(30) at once → six fetches, not twelve
});

it('readSearchConsole reads GSC_SITE_URL and the keys from @/env', async () => {
  // env.GSC_SITE_URL unset → resolves configured:false, 'Set GSC_SITE_URL on the server and restart it.'
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `yarn vitest run src/backend/admin/kit/__tests__/search-console.test.ts`
Expected: FAIL, `Cannot find module '../search-console'`.

- [ ] **Step 3: Implement `kit/search-console.ts`**

Follow `kit/analytics.ts`'s structure: the same base64 and JSON key validation, the same cache and in-flight maps, the same `HttpException` mapping. Differences:
- The module has its own `Map<string, JWT>` keyed by `client_email`, with the `webmasters.readonly` scope.
- `GSC_SITE_URL` is valid when it matches `/^sc-domain:[a-z0-9.-]+$/i`, or when `new URL(v).protocol === 'https:'` and `v.endsWith('/')`.
- The key comes from `GSC_SERVICE_ACCOUNT_B64 || GA_SERVICE_ACCOUNT_B64`. The note names whichever variable was used.
- Pacific dates use `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' })`. Day arithmetic is done on `Date.UTC` calendar dates, as `computeWindowDates` does.
- Run the probe first, then the other five calls with `Promise.all`.
- Round with `Math.round(x * 10) / 10`, CTR after multiplying by 100.
- A page is `u.pathname + u.search` from `new URL(key)`, or the key as it came when that throws.
- The note's date: `Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })` on `${through}T00:00:00Z`.
- `readSearchConsole` builds its singleton from `{ GSC_SITE_URL: env.GSC_SITE_URL, GSC_SERVICE_ACCOUNT_B64: env.GSC_SERVICE_ACCOUNT_B64, GA_SERVICE_ACCOUNT_B64: env.GA_SERVICE_ACCOUNT_B64 }`, with no cast.

- [ ] **Step 4: Run them to see them pass**

Run: `yarn vitest run src/backend/admin/kit/__tests__/search-console.test.ts && yarn check && yarn test`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add src/backend/admin/kit/search-console.ts src/backend/admin/kit/__tests__/search-console.test.ts src/env.js
git commit -m "feat(admin): read Google Search Console in the admin kit"
```

---

### Task 2: Strive's route

**Files (same worktree):**
- Modify: `src/backend/admin/handlers.ts` (add `searchConsoleHandler`)
- Modify: `src/backend/admin/docs.ts` (add `adminSearchConsoleQueryDoc`)
- Create: `src/app/api/admin/search-console/route.ts`
- Create: `src/backend/admin/__tests__/search-console.test.ts`
- Modify: `src/backend/admin/__tests__/registry.test.ts`
- Modify: `.env.example`, `deploy/README.md`, `.github/workflows/deploy.yml`, `public/openapi.json` (regenerated)

**Interfaces:**
- Consumes: `readSearchConsole`, `AdminSearchConsole` (Task 1); the existing `adminAuthMiddleware`, `adminAnalyticsQueryMiddleware`, `AdminAnalyticsQuery`, `adminRoute`, `adminPreflight`, `withMiddleware`.
- Produces: `searchConsoleHandler(request: AuthRequest<null, null, AdminAnalyticsQuery>): Promise<Response>`, answering `{ status: 200, message: 'Search Console retrieved', data }`; `adminSearchConsoleQueryDoc`; the route.

- [ ] **Step 1: Write the failing tests** in `src/backend/admin/__tests__/search-console.test.ts`. Mock `@/env` and `readSearchConsole` the way `__tests__/analytics.test.ts` mocks `readAnalytics`, and call the route's exported `GET`/`OPTIONS` with `NextRequest`:

```ts
it("handler wraps the answer in Strive's envelope", async () => {
  // GET ?days=30 with the right bearer → 200, body { status:200, message:'Search Console retrieved', data: mock }
  // readSearchConsole called once with 30
});
it('admin off is 404 and a bad token is 401 before days is looked at', async () => {
  // ADMIN_API_TOKEN undefined + days=5 → 404; wrong bearer + days=5 → 401; readSearchConsole not called
});
it.each(['days=5', 'days=7&days=30', 'days=7&x=1'])('answers 422 for %s', async (query) => {
  // 422; message 'Invalid query parameter: days' (or ': x' for the last)
});
it('answers the preflight with 204 and no token', async () => {});
```

In `registry.test.ts`: `it('no resource is keyed search-console', () => expect(resolved.byKey.has('search-console')).toBe(false));`

- [ ] **Step 2: Run them to see them fail**

Run: `yarn vitest run src/backend/admin/__tests__/search-console.test.ts`
Expected: FAIL, the route module doesn't exist.

- [ ] **Step 3: Implement the handler, the doc and the route**

- `route.ts` is `analytics/route.ts` with the handler swapped. The `GET` is `adminRoute(withMiddleware<null, null, AdminAnalyticsQuery>(searchConsoleHandler, [adminAuthMiddleware, adminAnalyticsQueryMiddleware]))`, with JSDoc `@queryParams adminSearchConsoleQueryDoc`, `@auth bearer`, and `@description Admin Search Console: clicks, impressions, click-through rate, average position, daily clicks and the top searches and pages for the requested window. Answers 404 unless the admin API is switched on with ADMIN_API_TOKEN.`
- `adminSearchConsoleQueryDoc` is `z.object({ days: z.enum(['7', '30', '90']).describe("Window length in days ending on Search Console's last settled day (7, 30 or 90)") })`.

- [ ] **Step 4: Document and carry the variables**

Wherever `grep -rn GA_SERVICE_ACCOUNT_B64 .env.example deploy .github` finds the GA variables, add `GSC_SITE_URL` and `GSC_SERVICE_ACCOUNT_B64` beside them:
- in `.env.example`, empty, with a comment: "the property exactly as Search Console names it: sc-domain:example.com, or https://www.example.com/ for a URL-prefix property", and "optional; defaults to GA_SERVICE_ACCOUNT_B64"
- in the deploy README, the paragraph and the secrets list
- in the workflow, `GSC_SITE_URL="${{ secrets.GSC_SITE_URL }}"` and the same for the key

Then run `yarn docs:generate`.

- [ ] **Step 5: Verify**

Run: `yarn check && yarn test && grep -c '/api/admin/search-console' public/openapi.json`
Expected: green; the count is at least 1.

- [ ] **Step 6: Commit**

```bash
git add -A src/backend/admin src/app/api/admin/search-console .env.example deploy/README.md .github/workflows/deploy.yml public/openapi.json
git commit -m "feat(admin): serve Search Console figures to the admin dashboard"
```

---

### Task 3: 0nbox, Parcours, Sara and Fluid

Repeat for each repo, each in its own worktree `../<repo>-search-console` on `feat/admin-search-console` from that repo's `main`, with its own commit.

**Files per repo:** the Task 1 and Task 2 files. Both kit files are copied byte-for-byte from Strive's worktree. Everything else is written in that repo's style, copying its own `analytics` wiring.

**Per-repo differences (copy what that repo's analytics route already does):**

| Repo | Query type in the route | Envelope | Extra JSDoc | Gate | Deploy |
|---|---|---|---|---|---|
| 0nbox | `{ days: AnalyticsDays }` (its middleware is generic `<B, P>`) | `{ status, message, data }` | `@responseSet resource` | `yarn check` (eslint + tsc), `yarn test` | workflow |
| Parcours | `AdminAnalyticsQuery` | adds `success: true`; tests assert it | `@responseSet public` on `OPTIONS` | `yarn check` includes vitest | workflow |
| Sara | `AdminAnalyticsQuery` | `{ status, message, data }` | as its analytics route | `yarn check`, `yarn test`; Node `>=24.15.0 <25` | workflow |
| Fluid | `AdminAnalyticsQuery` | `{ status, message, data }` | as its analytics route | `yarn check`, `yarn test` | **no workflow**: `.env.example` and `deploy/README.md` only |

- [ ] **Step 1: Copy the kit and confirm it is identical**

Run: `cp ../strive-search-console/src/backend/admin/kit/search-console.ts src/backend/admin/kit/ && cp ../strive-search-console/src/backend/admin/kit/__tests__/search-console.test.ts src/backend/admin/kit/__tests__/ && md5 -q src/backend/admin/kit/search-console.ts ../strive-search-console/src/backend/admin/kit/search-console.ts`
Expected: two equal hashes. Also add the two `env.js` entries.

- [ ] **Step 2: Write the repo's route tests and registry line** (Task 2 Step 1, in the repo's envelope). Run them and see them fail.
- [ ] **Step 3: Add the handler, doc and route; document and carry the variables; run `yarn docs:generate`** (Task 2 Steps 3–4).
- [ ] **Step 4: Verify**

Run: `yarn check && yarn test && grep -c '/api/admin/search-console' public/openapi.json`
Expected: green; the count is at least 1.

- [ ] **Step 5: Commit** with the Task 2 message.

---

### Task 4: Trend tone and the decimal unit (admin)

**Files (worktree `../admin-search-console`, branch `feat/search-console` from admin's `main`):**
- First, move `docs/superpowers/specs/2026-12-08-search-console-design.md` and `docs/superpowers/plans/2026-12-08-search-console.md` from the main checkout into the worktree and commit them: `docs: design and plan Search Console in the admin`.
- Modify: `src/types/admin.ts`, `src/utils/analytics.ts`, `src/components/stat-tile.tsx`
- Test: `tests/unit/analytics.test.ts`, `tests/unit/analytics-parts.test.tsx`

**Interfaces:**
- Produces:
  - `MetricUnit = 'number' | 'percent' | 'duration' | 'decimal'`
  - `AdminAnalyticsMetric.better?: 'higher' | 'lower'`
  - `TrendChange.tone: 'good' | 'bad' | 'neutral'`
  - `describeChangeTrend(count: number, previous: number, better?: 'higher' | 'lower'): TrendChange`
  - `formatMetricValue(value, 'decimal')` gives `value.toFixed(1)`
  - `StatTile` gains the prop `better?: 'higher' | 'lower'`

- [ ] **Step 1: Write the failing tests**

```ts
// analytics.test.ts
it.each([
  [12, 10, undefined, 'up', 'good'],
  [8, 10, undefined, 'down', 'bad'],
  [14.3, 15.5, 'lower', 'down', 'good'],
  [16, 15.5, 'lower', 'up', 'bad'],
  [10, 10, 'lower', 'neutral', 'neutral'],
  [14.3, 0, 'lower', 'neutral', 'neutral'],
])('describeChangeTrend(%d, %d, %s) moves %s and reads %s', (count, previous, better, direction, tone) => {
  expect(describeChangeTrend(count, previous, better)).toMatchObject({ direction, tone });
});
it('describeChangeTrend(14.3, 15.5, "lower") is ↓ 8%', () =>
  expect(describeChangeTrend(14.3, 15.5, 'lower')).toMatchObject({ arrow: '↓', valueText: '8%' }));
it('formats decimals to one place', () => {
  expect(formatMetricValue(14.28, 'decimal')).toBe('14.3');
  expect(formatMetricValue(3, 'decimal')).toBe('3.0');
});

// analytics-parts.test.tsx, describe('StatTile')
it('colours a fall green and says better when lower is better', () => {
  // <StatTile label="Average position" count={14.3} previous={15.5} days={30} unit="decimal" better="lower" />
  // value '14.3'; getByTestId('stat-tile-trend') has class text-emerald-600 and text '↓ 8%, better'
});
it('colours a rise red and says worse when lower is better', () => {
  // count 16, previous 15.5 → text-rose-600, text '↑ 3%, worse'
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `yarn vitest run tests/unit/analytics.test.ts tests/unit/analytics-parts.test.tsx`
Expected: FAIL on `tone`, `'decimal'` and the `better` text.

- [ ] **Step 3: Implement**

- `tone` is `good` when the move matches `better` (default `'higher'`), `bad` when it is against it, and `neutral` when `direction` is `neutral`.
- `StatTile` colours by `tone` instead of `direction`.
- Only when `better === 'lower'`, the trend gets `<span className="sr-only">, better</span>` or `, worse`. GA tiles stay as they are.

- [ ] **Step 4: Run them to see them pass**

Run: `yarn typecheck && yarn test`
Expected: green, including the existing GA tile tests.

- [ ] **Step 5: Commit** `feat(ui): let a metric say lower is better and show one-decimal values`

---

### Task 5: The client, the query and the fake product (admin)

**Files:**
- Modify: `src/types/admin.ts`, `src/utils/api.ts`, `src/hooks/queries/keys.ts`, `src/hooks/queries/use-analytics.ts`
- Create: `src/hooks/queries/use-search-console.ts`
- Modify: `tests/fake-api/fake-admin-api.ts`
- Test: `tests/unit/api.test.ts`, `tests/unit/fake-api.test.ts`

**Interfaces:**
- Produces:
  - `type SearchRow` and `type AdminSearchConsole` in `src/types/admin.ts`, matching Task 1's shapes. `metrics` is `AdminAnalyticsMetric[]`; `series` is `AnalyticsSeries[]`.
  - `adminApi(client).searchConsole(days: AnalyticsDays): Promise<AdminSearchConsole>`, which sends `GET /search-console?days=<n>`.
  - `adminKeys.searchConsole(product, days)`, giving `['admin', product, 'search-console', String(days)]`.
  - `useSearchConsoleQuery(slug: ProductSlug, days: AnalyticsDays, enabled: boolean): UseQueryResult<AdminSearchConsole, AdminApiError>`.
  - `useAnalyticsQuery(slug, days, enabled = true)`, with `enabled: api !== null && enabled` in both hooks.
  - Fake option `searchConsole?: 'configured' | 'not-configured' | 'absent'`, defaulting to `'configured'`.

- [ ] **Step 1: Write the failing tests**

```ts
// api.test.ts
it('asks a product for its Search Console figures', async () => {
  // searchConsole(7) → GET <base>/api/admin/search-console?days=7 with the bearer, returns data
});

// fake-api.test.ts
it('serves Search Console figures ending three days before now', () => {
  // now 2026-10-22T12:00Z, ?days=7 → through '2026-10-19', clicks points length 7,
  // metrics position { count:14.3, previous:15.5, unit:'decimal', better:'lower' }, top.queries[0].key 'strive app'
});
it('answers 422 for a bad period and 404 when absent', () => {});
```

Fake data: clicks 1240/1107, impressions 48210/44620, ctr 2.6/2.5 `percent`, position 14.3/15.5 `decimal` `better: 'lower'`. Queries: `strive app` 310/7560/4.1/3.2 and `run tracker` 142/6450/2.2/8.7. Pages: `/` 520/13330/3.9/5.1 and `/blog/how-to-train-for-a-10k-without-getting-hurt-or-bored` 210/11660/1.8/9.4. Note: `Search Console counts up to <through>.` `'not-configured'` gives `note: 'Set GSC_SITE_URL on the server and restart it.'` with empty lists. `'absent'` gives 404 `Not found`.

- [ ] **Step 2: Run them to see them fail.** Run: `yarn vitest run tests/unit/api.test.ts tests/unit/fake-api.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the items listed under Interfaces.
- [ ] **Step 4: Verify.** Run: `yarn typecheck && yarn test`. Expected: green.
- [ ] **Step 5: Commit** `feat(api): fetch a product's Search Console figures`

---

### Task 6: The view tabs (admin)

**Files:**
- Create: `src/hooks/use-view.ts`, `src/components/view-tabs.tsx`
- Modify: `src/utils/analytics.ts` (add `readView`)
- Test: `tests/unit/analytics.test.ts`, `tests/unit/analytics-parts.test.tsx`

**Interfaces:**
- Produces:
  - `type ProductView = 'analytics' | 'search-console'`
  - `VIEW_LABELS: Record<ProductView, string>`, which is `{ analytics: 'Analytics', 'search-console': 'Search Console' }`
  - `readView(search: URLSearchParams): ProductView`
  - `useView(): [ProductView, (view: ProductView) => void]`. Writing `'analytics'` removes `view` from the URL; writing the other sets it. Both use `withParam`, `replace: true` and `preventScrollReset: true`, as `useDays` does.
  - `ViewTabs({ value, onChange }: { value: ProductView; onChange(view: ProductView): void })`
  - `viewTabId(view)` gives `view-tab-<view>`, and `VIEW_PANEL_ID = 'view-panel'`

- [ ] **Step 1: Write the failing tests**

```ts
it.each([['view=search-console', 'search-console'], ['', 'analytics'], ['view=x', 'analytics'], ['view=search-console&view=search-console', 'analytics']])
  ('readView(%s) is %s', (q, view) => expect(readView(new URLSearchParams(q))).toBe(view));

// ViewTabs
it('is a tab list with the current view selected and the other out of the tab order', () => {
  // tablist; tab 'Analytics' aria-selected=true tabIndex 0 aria-controls 'view-panel'; 'Search Console' aria-selected=false tabIndex -1
});
it('selects with the arrow keys and wraps', async () => {
  // focus Analytics, ArrowRight → onChange('search-console'); from Analytics, ArrowLeft → onChange('search-console')
});
it('calls onChange when a tab is clicked', async () => {});

// useView
it('reads the view from the URL and writes it back in place, keeping the rest', async () => {
  // '/strive?x=1&days=7' → set 'search-console' → '?x=1&days=7&view=search-console'; set 'analytics' → '?x=1&days=7'
});
```

- [ ] **Step 2: Run them to see them fail.** Run: `yarn vitest run tests/unit/analytics.test.ts tests/unit/analytics-parts.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Style the tabs like `PeriodSwitch`: a pill row with the selected one `bg-ink font-medium text-ground` and the rest `text-ink/50 hover:text-ink`, using `<button role="tab">` inside `role="tablist" aria-label="View"`.
- [ ] **Step 4: Verify.** Run: `yarn typecheck && yarn test`. Expected: green.
- [ ] **Step 5: Commit** `feat(ui): add Analytics and Search Console view tabs`

---

### Task 7: The Search Console tab on the product home (admin)

**Files:**
- Create: `src/components/product-home.tsx`, `src/components/search-console-section.tsx`, `src/components/top-list.tsx`, `src/components/report-states.tsx`
- Modify: `src/components/analytics-section.tsx` (becomes `AnalyticsBody`), `src/app/routes/product.tsx`
- Test: `tests/unit/overview.test.tsx`, `tests/e2e/a11y.spec.ts`, `tests/e2e/phone.spec.ts`, `tests/e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: Tasks 4–6.
- Produces:
  - `report-states.tsx`: `Problem`, `ReportSkeletons` and `periodShown(query: { data?: { configured: boolean }; error: AdminApiError | null }): boolean`. `periodShown` is false for `configured: false` and for the error kinds `not-found`, `off` and `unauthorized`.
  - `AnalyticsBody({ product, days, query })`: today's `AnalyticsSection` body without its heading or switch.
  - `SearchConsoleBody({ product, days, query })`
  - `TopList({ title, firstColumn, rows, empty }: { title: string; firstColumn: string; rows: SearchRow[]; empty: string })`
  - `ProductHome({ product })`: the tab row (`ViewTabs`, then `PeriodSwitch` when `periodShown(active)`), then `<section role="tabpanel" id={VIEW_PANEL_ID} aria-labelledby={viewTabId(view)} aria-busy={active.isLoading}>` holding the active body. Each tab's query is enabled only while that tab shows.
  - `ProductScreen` renders `ProductHome` where it rendered `AnalyticsSection`.

**Copy:**
- Lists: "Top searches" with column "Search", "Top pages" with column "Page", then "Clicks", "Impressions", "CTR", "Position".
- Empty lists: "No searches in this period." and "No pages in this period."
- States:
  - not set up: the product's `note`, or "Search Console isn't set up for {name}." when there is none
  - no route: "Search Console isn't available from {name} yet."
  - token rejected: "{name} didn't accept this token."
  - anything else: "Couldn't load Search Console.", the product's message, and a "Try again" button
- The chart heading is "Clicks".

**Layout:** tiles `grid-cols-2 lg:grid-cols-4`, then the clicks chart at a fixed `h-32`, then the two lists in `grid lg:grid-cols-2 gap-3 min-h-0 flex-1`, each list box `min-h-0 overflow-y-auto`, then the note. First-column cells use `max-w-0 truncate` with `title={row.key}`. Numbers are right-aligned: `formatCount` for clicks and impressions, `formatMetricValue(…, 'percent')` and `formatMetricValue(…, 'decimal')` for the rest.

- [ ] **Step 1: Write the failing tests** in `tests/unit/overview.test.tsx`, under `describe('product page: search console')`:

```ts
it('offers Analytics and Search Console tabs with Analytics chosen', async () => {});
it('opens Search Console from the URL and asks Google Analytics for nothing', async () => {
  // '/strive?view=search-console': group 'Clicks' has '1,240' and '↑ 12%';
  // group 'Average position' has '14.3' and trend '↓ 8%, better' in text-emerald-600;
  // no request to /api/admin/analytics
});
it('lists the top searches and pages as the product sent them', async () => {
  // table 'Top searches': row 'strive app' has '310', '7,560', '4.1%', '3.2'; table 'Top pages' has row '/'
});
it('keeps the period when the tab changes and writes the view to the URL', async () => {
  // '/strive?days=7' → click tab 'Search Console' → search '?days=7&view=search-console';
  // one request to /api/admin/search-console?days=7
});
it("shows the product's note and no period switch when Search Console isn't set up", async () => {});
it("says Search Console isn't available yet when the product has no route", async () => {}); // searchConsole: 'absent'
it('is a tab panel named by its tab, busy while it loads', async () => {});
```

Update the existing `'is busy while it loads and not afterwards'` test to find `tabpanel` named `Analytics` instead of `region`.

E2E:
- `a11y.spec.ts`: axe on `/strive?view=search-console`.
- `phone.spec.ts`: no sideways scroll on `/strive?view=search-console` at 375px.
- `smoke.spec.ts`: at 1280×800, `/strive?view=search-console` has the note `toBeInViewport()` and `document.documentElement.scrollHeight <= innerHeight`.

- [ ] **Step 2: Run them to see them fail.** Run: `yarn vitest run tests/unit/overview.test.tsx`. Expected: FAIL, there are no tabs yet.
- [ ] **Step 3: Implement** the items listed under Interfaces.
- [ ] **Step 4: Verify.** Run: `yarn typecheck && yarn test && yarn e2e`. Expected: all green.
- [ ] **Step 5: Commit** `feat(ui): show Search Console on a product's home`

---

### Task 8: Live check (needs the owner's Google setup)

The owner does spec §6's four steps first. Then, in Strive's worktree:

- [ ] **Step 1:** The owner puts `GSC_SITE_URL` (and the key variables) in the worktree's `.env.local`, plus `ADMIN_API_TOKEN` and `ADMIN_ORIGIN=http://localhost:5173`. The agent never reads or prints these values.
- [ ] **Step 2:** Run `yarn dev`. Run the admin with `VITE_API_STRIVE=http://localhost:3000`. Sign in, open Strive, then the Search Console tab.
- [ ] **Step 3:** Check that, for the same dates (the note names the last one), the Clicks and Impressions tiles match Search Console's own Performance report, filtered to Search type: Web. At 1280×800 the page doesn't scroll.
- [ ] **Step 4:** Report the result. Leave pushing and merging to superpowers:finishing-a-development-branch.
