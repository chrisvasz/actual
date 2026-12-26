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

  test('breaks a month of the runway chart down to its transactions', async () => {
    const report = page.getByTestId('expenses-report');
    const month = report
      .getByRole('group', { name: 'Months' })
      .getByRole('button')
      .first();
    await month.click();

    const breakdown = report.getByTestId('month-breakdown');
    await expect(breakdown).toBeVisible();
    await breakdown.locator('button[aria-expanded="false"]').first().click();
    await expect(breakdown.locator('button[aria-expanded="true"]')).toHaveCount(
      1,
    );

    await month.click();
    await expect(breakdown).toHaveCount(0);

    await month.click();
    await breakdown
      .getByRole('button', { name: /^Show .* transactions for / })
      .first()
      .click();
    await expect(page).toHaveURL(/\/accounts$/);
  });

  test('splits income into giving, spending and saving', async () => {
    const report = page.getByTestId('income-split-report');
    await expect(report).toBeVisible();
    for (const part of ['giving', 'spending', 'saving']) {
      await expect(report.getByTestId(`split-${part}`)).toBeVisible();
    }
  });

  test("shows the same spending total as the income split's", async () => {
    const split = page.getByTestId('income-split-report');
    const spent = await split.getByTestId('split-spending-amount').innerText();

    const report = page.getByTestId('spending-report');
    await expect(report.getByTestId('spending-total')).toContainText(spent);
    await expect(
      report.getByRole('columnheader', { name: 'A month' }),
    ).toHaveCount(0);
  });

  test('counts giving as budget spending', async () => {
    const split = page.getByTestId('income-split-report');
    const splitSpending = split.getByTestId('split-spending-amount');
    const spentBefore = await splitSpending.innerText();
    const total = page
      .getByTestId('spending-report')
      .getByTestId('spending-total');
    await expect(total).toContainText(spentBefore);

    await page.locator('#split-giving').click();
    await page.getByRole('dialog').getByRole('checkbox').first().click();
    await page.keyboard.press('Escape');

    await expect(splitSpending).not.toHaveText(spentBefore);
    await expect(total).toContainText(spentBefore);
  });

  test('shows picked tax payees with a way to remove each', async () => {
    await page.locator('#split-taxes').click();
    const dialog = page.getByRole('dialog');
    const firstPayee = dialog.getByRole('checkbox').first();
    await firstPayee.click();

    const picked = dialog.getByRole('group', { name: 'Picked' });
    const remove = picked.getByRole('button', { name: /^Remove / });
    await expect(remove).toHaveCount(1);

    await remove.click();
    await expect(picked).toHaveCount(0);
    await expect(firstPayee).not.toBeChecked();
  });
});
