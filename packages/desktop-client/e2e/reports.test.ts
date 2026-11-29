import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';

test.describe('Reports', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();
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
    const rangeButton = page.getByTestId('date-range-picker-trigger');
    const yearRange = await rangeButton.innerText();

    await page
      .getByRole('group', { name: 'Time range' })
      .getByRole('button', { name: '3M', exact: true })
      .click();

    await expect(rangeButton).not.toHaveText(yearRange);
    await expect(page.getByRole('main').getByRole('img')).toHaveAttribute(
      'aria-label',
      /^Monthly change in net worth/,
    );
  });
});
