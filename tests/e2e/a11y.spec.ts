import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  expectBlackOutlines,
  openClubs,
  openCreate,
  openDelete,
  openEdit,
  openEditWithError,
  openView,
  settled,
  signIn,
} from './helpers';

/** Axe over the page as it stands. Colour and boxes are read once the animations have ended. */
async function expectNoViolations(page: Page): Promise<void> {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations,
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`).join('\n'),
  ).toEqual([]);
}

test.describe('axe: no violations', () => {
  test('/signin', async ({ page }) => {
    await page.goto('/signin');
    await expect(page.getByLabel('Admin token')).toBeVisible();
    await expectNoViolations(page);
  });

  test('/', async ({ page }) => {
    await signIn(page);
    const strive = page.getByRole('article', { name: 'Strive', exact: true });
    await expect(strive.getByText('3 resources · 50 records')).toBeVisible();
    await expect(
      page.getByRole('article', { name: 'Sara', exact: true }).getByText('Token rejected'),
    ).toBeVisible();
    await expectNoViolations(page);
  });

  test('/strive', async ({ page }) => {
    await signIn(page);
    await page.goto('/strive');
    await expect(page.getByRole('tabpanel', { name: 'Analytics' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Visitors' })).toBeVisible();
    await expect(page.getByRole('img', { name: /per day, last 30 days/ })).toBeVisible();
    await expectNoViolations(page);
  });

  test('/strive?view=search-console', async ({ page }) => {
    await signIn(page);
    await page.goto('/strive?view=search-console');
    await expect(page.getByRole('table', { name: 'Top pages' })).toBeVisible();
    await expectNoViolations(page);
  });

  test('/strive/clubs', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await expectNoViolations(page);
  });

  test('an open view', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await openView(page);
    await expectNoViolations(page);
  });

  test('the open create modal', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await openCreate(page);
    await expectNoViolations(page);
  });

  test('the open edit modal with a server error showing', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await openEditWithError(page);
    await expectNoViolations(page);
  });

  test('the open delete modal', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await openDelete(page);
    await expectNoViolations(page);
  });
});

test.describe('focus outlines in modals: black, on white', () => {
  test('the view', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await openView(page);
    await expectBlackOutlines(page);
  });

  test('the create modal', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await openCreate(page);
    await expectBlackOutlines(page);
  });

  test('the edit modal', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await openEdit(page);
    await expectBlackOutlines(page);
  });

  test('the delete modal', async ({ page }) => {
    await signIn(page);
    await openClubs(page);
    await openDelete(page);
    await expectBlackOutlines(page);
  });
});

test.describe('the period switch under the pointer', () => {
  test('the checked period stays readable while it is hovered', async ({ page }, info) => {
    test.skip(!['desktop', 'reduced'].includes(info.project.name), 'needs a pointer that hovers');

    await signIn(page);
    await page.goto('/strive');
    const checked = page.getByText('30 days', { exact: true });
    await expect(checked).toBeVisible();
    await settled(page);

    await checked.hover();
    await settled(page);

    const { color, background } = await checked.evaluate((el) => ({
      color: getComputedStyle(el).color,
      background: getComputedStyle(el).backgroundColor,
    }));
    expect(color, 'the label took the colour of its own pill').not.toBe(background);
    expect(color).toBe('rgb(0, 0, 0)');
    expect(background).toBe('rgb(255, 255, 255)');
  });
});

