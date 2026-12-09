import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { TOKEN_STORAGE_KEY } from '@/provider';
import type { AdminAnalytics } from '@/types/admin';
import { createFakeAdminApi, type FakeAdminApi } from '../fake-api/fake-admin-api';
import { FAKE_TOKEN } from '../fake-api/fixture';
import { adminHandlers, server } from '../fake-api/msw';
import { renderApp } from './render';

const STRIVE = 'https://strive.test';
const SARA = 'https://sara.test';
const SARA_TOKEN = 'f'.repeat(40);

beforeEach(() => {
  server.use(
    ...adminHandlers(STRIVE, createFakeAdminApi({ token: FAKE_TOKEN, product: 'strive' })),
    ...adminHandlers(SARA, createFakeAdminApi({ token: SARA_TOKEN, product: 'sara' })),
  );
});

/** The card is an article named by its product. */
const card = (name: string): HTMLElement => screen.getByRole('article', { name });

describe('overview', () => {
  it('shows a card per product, with its status and connection', async () => {
    renderApp('/', { token: FAKE_TOKEN });

    expect(await screen.findByRole('heading', { level: 1, name: 'Products' })).toBeInTheDocument();

    const strive = card('Strive');
    expect(within(strive).getByText('Strive')).toBeInTheDocument();
    expect(within(strive).getByText('Live · SaaS')).toBeInTheDocument();
    expect(await within(strive).findByText('3 resources · 50 records')).toBeInTheDocument();
    expect(within(strive).getByRole('link', { name: 'Strive' })).toHaveAttribute('href', '/strive');

    const sara = card('Sara');
    expect(within(sara).getByText('Coming soon · AI')).toBeInTheDocument();
    expect(await within(sara).findByText('Token rejected')).toBeInTheDocument();

    expect(within(card('0nbox')).getByText('Not connected')).toBeInTheDocument();
  });

  it('shows Harv3st as coming soon with no backend and no link', async () => {
    renderApp('/', { token: FAKE_TOKEN });
    await screen.findByRole('heading', { level: 1, name: 'Products' });

    const harv3st = card('Harv3st');
    expect(within(harv3st).getByText('Coming soon · Crypto')).toBeInTheDocument();
    expect(within(harv3st).getByText('No backend yet')).toBeInTheDocument();
    expect(within(harv3st).queryByRole('link')).toBeNull();
  });

  it("keeps Strive's card when Sara answers with an HTML 502", async () => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, accept',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    };
    server.use(
      http.all(`${SARA}/api/admin`, ({ request }) =>
        request.method === 'OPTIONS'
          ? new HttpResponse(null, { status: 204, headers: cors })
          : new HttpResponse('<html><body>Bad Gateway</body></html>', {
              status: 502,
              headers: { ...cors, 'content-type': 'text/html' },
            }),
      ),
    );
    renderApp('/', { token: FAKE_TOKEN });

    expect(await within(card('Strive')).findByText('3 resources · 50 records')).toBeInTheDocument();
    expect(await within(card('Sara')).findByText("Couldn't reach it")).toBeInTheDocument();
  });
});

describe('product page', () => {
  it('shows the product name, field, and live status in the compact header', async () => {
    renderApp('/strive');

    const main = within(await screen.findByRole('main'));
    expect(main.getByRole('heading', { level: 1, name: 'Strive' })).toBeInTheDocument();
    expect(main.getByText('SaaS')).toBeInTheDocument();
    expect(main.getByText('Live')).toBeInTheDocument();
  });

  it('locks the product home to the viewport height so the page never scrolls', async () => {
    renderApp('/strive');

    const main = await screen.findByRole('main');
    const home = main.querySelector('section');

    expect(home).toHaveClass('h-[100dvh]', 'max-h-[100dvh]', 'overflow-hidden', 'flex-col');
  });

  it('says what a product that is not connected needs', async () => {
    renderApp('/fluid');

    const main = within(await screen.findByRole('main'));
    expect(main.getByRole('heading', { level: 1, name: 'Fluid' })).toBeInTheDocument();
    expect(main.getByText('Crypto')).toBeInTheDocument();
    expect(main.getByText('Coming soon')).toBeInTheDocument();
    expect(main.getByText('Not connected')).toBeInTheDocument();
    expect(main.getByText('Set VITE_API_FLUID and rebuild.')).toBeInTheDocument();
  });

  it('names a rejected token on the page of the product that refused it', async () => {
    renderApp('/sara');

    const main = within(await screen.findByRole('main'));
    expect(await main.findByText("Sara didn't accept this token.")).toBeInTheDocument();
  });
});

describe('not found', () => {
  it('shows the not-found page for a path that is no product', async () => {
    renderApp('/nope');

    expect(
      await screen.findByRole('heading', { name: "This page doesn't exist." }),
    ).toBeInTheDocument();
  });
});

describe('app shell', () => {
  it('lists every product in the rail, with Harv3st as plain text', async () => {
    renderApp('/strive');

    const rail = within(await screen.findByRole('navigation', { name: 'Products' }));
    expect(rail.getByRole('link', { name: 'Strive' })).toHaveAttribute('href', '/strive');
    expect(rail.getByRole('link', { name: /^Sara/ })).toHaveAttribute('href', '/sara');
    expect(rail.getByText('Harv3st')).toBeInTheDocument();
    expect(rail.queryByRole('link', { name: /Harv3st/ })).toBeNull();
    expect(await rail.findByRole('link', { name: 'Users 3' })).toHaveAttribute(
      'href',
      '/strive/users',
    );
  });

  it('opens a menu with the same links and a way out', async () => {
    const user = userEvent.setup();
    renderApp('/strive');

    await user.click(await screen.findByRole('button', { name: 'Menu' }));

    const menu = within(await screen.findByRole('dialog', { name: 'Menu' }));
    expect(menu.getByRole('link', { name: 'Strive' })).toBeInTheDocument();
    expect(await menu.findByRole('link', { name: 'Clubs 45' })).toBeInTheDocument();
    expect(menu.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('signs out to plain sign-in, without a next', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/strive');

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull());
    await waitFor(() => expect(router.state.location.pathname).toBe('/signin'));
    expect(router.state.location.search).toBe('');
  });
});

describe('product page: analytics', () => {
  let fake: FakeAdminApi;
  const ANALYTICS = `${STRIVE}/api/admin/analytics`;
  const analyticsRequests = (search: string) =>
    fake.requests.filter(
      (r) => r.method === 'GET' && r.path === '/api/admin/analytics' && r.search === search,
    );

  beforeEach(() => {
    fake = createFakeAdminApi({
      token: FAKE_TOKEN,
      product: 'strive',
      now: new Date('2026-10-22T12:00:00Z'),
    });
    server.use(...adminHandlers(STRIVE, fake));
  });

  const reply = (data: Partial<AdminAnalytics>) =>
    http.get(ANALYTICS, () =>
      HttpResponse.json({
        status: 200,
        message: 'OK',
        data: { days: 30, configured: true, note: null, metrics: [], series: [], ...data },
      }),
    );

  it("shows the product's own tiles, each with its change, and a legend for the chart", async () => {
    renderApp('/strive');
    const main = within(await screen.findByRole('main'));

    const visitors = within(await main.findByRole('group', { name: 'Visitors' }));
    expect(visitors.getByText('5,265')).toBeInTheDocument();
    expect(visitors.getByText('↑ 28%')).toBeInTheDocument();
    expect(visitors.getByText('vs previous 30 days')).toBeInTheDocument();

    const views = within(main.getByRole('group', { name: 'Page views' }));
    expect(views.getByText('7,596')).toBeInTheDocument();
    expect(views.getByText('No change')).toBeInTheDocument();

    const enquiries = within(main.getByRole('group', { name: 'Enquiries' }));
    expect(enquiries.getByText('8')).toBeInTheDocument();
    expect(enquiries.getByText('New')).toBeInTheDocument();

    expect(main.getByRole('heading', { name: 'Visitors & Page views' })).toBeInTheDocument();
    // The daily rows can't be summed into the tile's figure (a returning visitor counts once a
    // day), so the chart's name describes the shape of each line and claims no total.
    expect(
      main.getByRole('img', {
        name: 'Visitors and Page views per day, last 30 days: Visitors from 100 to 157, highest on 13 Oct; Page views from 150 to 236, highest on 14 Oct',
      }),
    ).toBeInTheDocument();
    expect(main.getByText('Google Analytics can lag by up to a day.')).toBeInTheDocument();
  });

  it('names tiles from what the product sends, and shows no tile it did not send', async () => {
    server.use(
      reply({ metrics: [{ key: 'signups', label: 'Sign-ups', count: 3, previous: 3 }] }),
    );
    renderApp('/strive');
    const main = within(await screen.findByRole('main'));

    expect(await main.findByRole('group', { name: 'Sign-ups' })).toBeInTheDocument();
    expect(main.queryByRole('group', { name: 'Enquiries' })).toBeNull();
    expect(main.queryByRole('group', { name: 'Visitors' })).toBeNull();
    expect(main.queryByRole('img')).toBeNull();
  });

  it('shows analytics tiles alongside the sidebar which has the resource links', async () => {
    renderApp('/strive');
    const main = within(await screen.findByRole('main'));

    expect(await main.findByRole('group', { name: 'Visitors' })).toBeInTheDocument();

    // Resource links are in the sidebar nav, not the page body
    const rail = within(await screen.findByRole('navigation', { name: 'Products' }));
    expect(await rail.findByRole('link', { name: 'Clubs 45' })).toHaveAttribute('href', '/strive/clubs');
  });

  it('is busy while it loads and not afterwards', async () => {
    renderApp('/strive');
    const panel = await screen.findByRole('tabpanel', { name: 'Analytics' });
    expect(panel).toHaveAttribute('aria-busy', 'true');
    await within(panel).findByRole('group', { name: 'Visitors' });
    expect(panel).toHaveAttribute('aria-busy', 'false');
  });

  it('asks for the period that is chosen, and writes it to the URL', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/strive?x=1');
    const main = within(await screen.findByRole('main'));
    await main.findByRole('group', { name: 'Visitors' });
    expect(analyticsRequests('?days=30')).toHaveLength(1);

    await user.click(main.getByText('7 days'));

    await waitFor(() => expect(analyticsRequests('?days=7')).toHaveLength(1));
    expect(router.state.location.search).toBe('?x=1&days=7');
    expect(await main.findByRole('group', { name: 'Visitors' })).toBeInTheDocument();
  });

  it('asks for 30 days when the URL names a period that does not exist', async () => {
    renderApp('/strive?days=bogus');
    await within(await screen.findByRole('main')).findByRole('group', { name: 'Visitors' });
    expect(analyticsRequests('?days=30')).toHaveLength(1);
    expect(fake.requests.some((r) => r.search.includes('bogus'))).toBe(false);
  });

  it("shows the product's own note without any resource list when Google Analytics is not set up", async () => {
    const unset = createFakeAdminApi({
      token: FAKE_TOKEN,
      product: 'strive',
      analytics: 'not-configured',
    });
    server.use(...adminHandlers(STRIVE, unset));
    renderApp('/strive');
    const main = within(await screen.findByRole('main'));

    expect(
      await main.findByText('Set GA_PROPERTY_ID and GA_SERVICE_ACCOUNT_JSON on the server and restart it.'),
    ).toBeInTheDocument();
    expect(main.queryByRole('group', { name: 'Visitors' })).toBeNull();
    expect(main.queryByRole('img')).toBeNull();
  });

  it('keeps analytics controls when analytics is unavailable from a product without the route', async () => {
    server.use(http.get(ANALYTICS, () => HttpResponse.json({ message: 'Not found' }, { status: 404 })));
    renderApp('/strive');
    const main = within(await screen.findByRole('main'));

    expect(await main.findByText("Analytics isn't available from Strive yet.")).toBeInTheDocument();
  });

  it('keeps controls when the token was rejected', async () => {
    server.use(http.get(ANALYTICS, () => HttpResponse.json({ message: 'Unauthorized' }, { status: 401 })));
    renderApp('/strive');
    const main = within(await screen.findByRole('main'));

    expect(await main.findByText("Strive didn't accept this token.")).toBeInTheDocument();
  });

  it("carries the product's message when Google fails, and tries again on request", async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(ANALYTICS, () => {
        calls += 1;
        return HttpResponse.json({ message: 'Quota exceeded' }, { status: 502 });
      }),
    );
    renderApp('/strive');
    const main = within(await screen.findByRole('main'));

    expect(await main.findByText("Couldn't load analytics.")).toBeInTheDocument();
    expect(main.getByText('Quota exceeded')).toBeInTheDocument();
    const before = calls;

    await user.click(main.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(calls).toBeGreaterThan(before));
  });

  it("shows the product's message whatever the failure, not only a server one", async () => {
    server.use(
      http.get(ANALYTICS, () => HttpResponse.json({ message: 'days: Invalid option' }, { status: 422 })),
    );
    renderApp('/strive');
    const main = within(await screen.findByRole('main'));

    expect(await main.findByText("Couldn't load analytics.")).toBeInTheDocument();
    expect(main.getByText('days: Invalid option')).toBeInTheDocument();
  });

  it('shows no analytics for a product that is not connected', async () => {
    renderApp('/fluid');
    const main = within(await screen.findByRole('main'));

    expect(await main.findByText('Not connected')).toBeInTheDocument();
    expect(main.queryByRole('tablist', { name: 'View' })).toBeNull();
  });
});

describe('product page: search console', () => {
  const SEARCH_CONSOLE = `${STRIVE}/api/admin/search-console`;
  const searchView = '/strive?view=search-console';
  let fake: FakeAdminApi;

  beforeEach(() => {
    fake = createFakeAdminApi({
      token: FAKE_TOKEN,
      product: 'strive',
      now: new Date('2026-10-22T12:00:00Z'),
    });
    server.use(...adminHandlers(STRIVE, fake));
  });

  it('offers both tabs with Analytics selected and does not fetch Search Console', async () => {
    renderApp('/strive');

    const tabs = within(await screen.findByRole('tablist', { name: 'View' }));
    expect(tabs.getByRole('tab', { name: 'Analytics', selected: true })).toBeInTheDocument();
    expect(tabs.getByRole('tab', { name: 'Search Console', selected: false })).toBeInTheDocument();
    await screen.findByRole('group', { name: 'Visitors' });
    expect(fake.requests.some((r) => r.path === '/api/admin/search-console')).toBe(false);
  });

  it('opens Search Console from the URL without fetching Analytics', async () => {
    renderApp(searchView);

    const clicks = within(await screen.findByRole('group', { name: 'Clicks' }));
    expect(clicks.getByText('1,240')).toBeInTheDocument();
    expect(clicks.getByText('↑ 12%')).toBeInTheDocument();
    const position = within(screen.getByRole('group', { name: 'Average position' }));
    expect(position.getByText('14.3')).toBeInTheDocument();
    const trend = position.getByTestId('stat-tile-trend');
    expect(trend).toHaveClass('text-emerald-600');
    expect(trend).toHaveTextContent('↓ 8%, better');
    expect(screen.getByRole('img', { name: /^Clicks per day, last 30 days/ })).toBeInTheDocument();
    expect(fake.requests.some((r) => r.path === '/api/admin/analytics')).toBe(false);
  });

  it('lists the top searches and pages as the product sent them', async () => {
    renderApp(searchView);

    const searches = within(await screen.findByRole('table', { name: 'Top searches' }));
    const search = within(searches.getByRole('row', { name: /^strive app/ }));
    for (const name of ['310', '7,560', '4.1%', '3.2']) {
      expect(search.getByRole('cell', { name })).toBeInTheDocument();
    }
    const pages = within(screen.getByRole('table', { name: 'Top pages' }));
    expect(pages.getByRole('cell', { name: '/' })).toBeInTheDocument();
    const path = '/blog/how-to-train-for-a-10k-without-getting-hurt-or-bored';
    expect(pages.getByRole('cell', { name: path })).toHaveAttribute('title', path);
    expect(pages.queryByRole('link')).toBeNull();
  });

  it('keeps the period and other URL parameters when switching by click or keyboard', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/strive?days=7&x=1');

    await user.click(await screen.findByRole('tab', { name: 'Search Console' }));
    await screen.findByRole('table', { name: 'Top searches' });
    expect(router.state.location.search).toBe('?days=7&x=1&view=search-console');
    expect(fake.requests.filter((r) =>
      r.method === 'GET' && r.path === '/api/admin/search-console' && r.search === '?days=7',
    )).toHaveLength(1);

    await user.keyboard('{ArrowLeft}');
    expect(await screen.findByRole('tabpanel', { name: 'Analytics' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?days=7&x=1');
  });

  it.each([
    ['not-configured', 'Set GSC_SITE_URL on the server and restart it.'],
    ['absent', "Search Console isn't available from Strive yet."],
  ] as const)('shows the %s message without the period switch', async (searchConsole, message) => {
    server.use(...adminHandlers(STRIVE, createFakeAdminApi({
      token: FAKE_TOKEN,
      product: 'strive',
      searchConsole,
    })));
    renderApp(searchView);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText('30 days', { exact: true })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Analytics' })).toBeInTheDocument();
  });

  it('names the product when it rejects the token and hides the period switch', async () => {
    server.use(http.get(SEARCH_CONSOLE, () =>
      HttpResponse.json({ message: 'Unauthorized' }, { status: 401 }),
    ));
    renderApp(searchView);

    expect(await screen.findByText("Strive didn't accept this token.")).toBeInTheDocument();
    expect(screen.queryByText('30 days', { exact: true })).toBeNull();
  });

  it("shows the product's error message and lets the owner retry", async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(http.get(SEARCH_CONSOLE, () => {
      calls += 1;
      return HttpResponse.json({ message: 'Invalid query parameter: days' }, { status: 422 });
    }));
    renderApp(searchView);

    expect(await screen.findByText("Couldn't load Search Console.")).toBeInTheDocument();
    expect(screen.getByText('Invalid query parameter: days')).toBeInTheDocument();
    expect(screen.getByText('30 days', { exact: true })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(calls).toBe(2));
  });

  it('names the panel by its tab and marks it busy until the report loads', async () => {
    server.use(http.get(SEARCH_CONSOLE, async () => {
      await delay(100);
      return HttpResponse.json({
        status: 200,
        message: 'OK',
        data: {
          days: 30,
          configured: true,
          note: null,
          through: '2026-10-19',
          metrics: [],
          series: [],
          top: { queries: [], pages: [] },
        },
      });
    }));
    renderApp(searchView);

    const panel = await screen.findByRole('tabpanel', { name: 'Search Console' });
    expect(panel).toHaveAttribute('aria-busy', 'true');
    expect(await within(panel).findByText('No searches in this period.')).toBeInTheDocument();
    expect(within(panel).getByText('No pages in this period.')).toBeInTheDocument();
    expect(panel).toHaveAttribute('aria-busy', 'false');
  });
});
