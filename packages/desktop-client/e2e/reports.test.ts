import type { Page } from '@playwright/test';

import { expect, openTestBudget, test } from './fixtures';

test.describe('Reports', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    ({ page } = await openTestBudget(browser));

    await page.getByRole('link', { name: 'Reports' }).click();
    await page.getByTestId('net-worth-report').waitFor();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('shows net worth matching the total of all accounts', async () => {
    const allAccounts = await page
      .getByTestId('sidebar-all-accounts-balance')
      .innerText();

    await expect(page.getByTestId('net-worth-total')).toContainText(
      allAccounts,
    );
    await expect(page.getByTestId('net-worth-chart')).toBeVisible();
  });

  test('changes the time range of the net worth chart', async () => {
    const rangeButton = page.getByRole('button', { name: /^Time range:/ });
    await expect(rangeButton).toHaveText('1Y');

    await rangeButton.click();
    await page
      .getByRole('dialog', { name: 'Time range' })
      .getByRole('button', { name: '3M', exact: true })
      .click();

    await expect(rangeButton).toHaveText('3M');
    await expect(
      page.getByTestId('net-worth-chart').getByRole('img'),
    ).toHaveAttribute('aria-label', /^Monthly change in net worth/);
  });

  test("shows each account group's share of assets", async () => {
    await expect(
      page.getByTestId('net-worth-share').getByRole('img'),
    ).toHaveAttribute('aria-label', /^Share of assets by account group/);
  });

  test('shows how long the cash lasts at average spending', async () => {
    await expect(page.getByTestId('runway-months')).toHaveText(/months?$/);
    await expect(page.getByTestId('expenses-chart')).toBeVisible();
  });
});
