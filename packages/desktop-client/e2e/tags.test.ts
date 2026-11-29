import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';

test.describe('Tags', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();
    await page.getByRole('link', { name: 'Tags' }).click();
    await expect(
      page.getByRole('button', { name: '#groceries', exact: true }),
    ).toBeVisible();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('filters the tag list', async () => {
    await page.getByRole('textbox', { name: 'Filter tags...' }).fill('groc');

    await expect(
      page.getByRole('button', { name: '#groceries', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: '#income', exact: true }),
    ).toHaveCount(0);
  });

  test("views a tag's transactions", async () => {
    await page
      .getByTestId('row')
      .filter({ hasText: '#groceries' })
      .getByText('View Transactions')
      .click();

    const accountPage = new AccountPage(page);
    await accountPage.waitFor();
    const rows = accountPage.transactionTableRow;
    await expect(rows.first()).toBeVisible();
    for (const text of await rows.allInnerTexts()) {
      expect(text).toContain('#groceries');
    }
  });
});
