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

  test('splits income into giving, spending and saving', async () => {
    const report = page.getByTestId('income-split-report');
    await expect(report).toBeVisible();
    for (const part of ['giving', 'spending', 'saving']) {
      await expect(report.getByTestId(`split-${part}`)).toBeVisible();
    }
  });

  test("leaves Income split's saving groups out of Runway's expenses", async () => {
    const runway = page.getByTestId('expenses-report');
    const groups = runway.locator('#expense-groups');
    await expect(groups).toHaveText(/All groups/);

    await page.locator('#split-saving').click();
    await page.getByRole('dialog').getByRole('checkbox').first().click();
    await page.keyboard.press('Escape');

    // The group picked as saving is never spending on Runway
    await expect(groups).not.toHaveText(/All groups/);
    await groups.click();
    const savingItem = page
      .getByRole('dialog')
      .locator('label', { hasText: 'Saving' });
    await expect(savingItem).toHaveCount(1);
    await expect(savingItem.getByRole('checkbox')).toBeDisabled();
    await expect(savingItem.getByRole('checkbox')).not.toBeChecked();
  });

  test('shows when invested accounts could cover spending', async () => {
    const report = page.getByTestId('fi-report');
    await expect(report).toBeVisible();
    await expect(report.getByTestId('fi-number')).toBeVisible();
  });
});
