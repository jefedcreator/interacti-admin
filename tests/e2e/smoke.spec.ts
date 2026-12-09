import { test, expect } from '@playwright/test';
import { only, signIn } from './helpers';

test('the app loads on black, in Switzer, unindexed', async ({ page }) => {
  await page.goto('/signin');
  await expect(page).toHaveTitle('interacti admin');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
  for (const weight of [400, 500]) {
    expect(await page.evaluate(async w => (await document.fonts.load(`${w} 16px Switzer`)).length, weight)).toBe(1);
  }
  await expect(page.getByRole('img', { name: 'interacti' })).toBeVisible();
});

test('Search Console fits at 1280×800', async ({ page }, info) => {
  only(info, 'desktop');
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  await page.goto('/strive?view=search-console');

  await expect(page.getByRole('img', { name: /^Clicks per day/ })).toBeInViewport();
  await expect(page.getByRole('table', { name: 'Top searches' })).toBeInViewport();
  await expect(page.getByRole('table', { name: 'Top pages' })).toBeInViewport();
  await expect(page.getByText(/^Search Console counts up to/)).toBeInViewport({ ratio: 1 });
  const { scrollHeight, innerHeight } = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(scrollHeight).toBeLessThanOrEqual(innerHeight);
});
