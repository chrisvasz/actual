import { chromium } from '@playwright/test';
import type { FullConfig } from '@playwright/test';

import { BudgetPage } from './page-models/budget-page';
import { testBudgetStatePath } from './test-budget-state';

/**
 * Builds the demo budget once per run and saves the browser storage,
 * IndexedDB included, so each test starts from its own copy of it (see
 * `openTestBudget` in ./fixtures) instead of generating the demo data again.
 * That generation is most of a test's start-up on a busy CI runner. The demo
 * data is deterministic under Playwright, so a copy matches a freshly built
 * budget exactly.
 */
// oxlint-disable-next-line import/no-default-export -- Playwright loads globalSetup's default export
export default async function globalSetup(config: FullConfig) {
  const { baseURL, userAgent, ignoreHTTPSErrors, channel } =
    config.projects[0].use;
  if (!baseURL) {
    throw new Error('e2e global setup needs a baseURL');
  }

  const browser = await chromium.launch({ channel });
  try {
    const context = await browser.newContext({
      baseURL,
      userAgent,
      ignoreHTTPSErrors,
    });
    const page = await context.newPage();
    await page.goto('/');
    await page
      .getByRole('button', { name: 'Try the demo', exact: true })
      .click();
    const budgetPage = new BudgetPage(page);
    await budgetPage.waitFor();

    // Reopen the budget from storage, so the saved state is known to load
    // and every write from creating it has landed in IndexedDB
    await page.reload();
    await budgetPage.waitFor();

    await context.storageState({
      path: testBudgetStatePath(baseURL),
      indexedDB: true,
    });
  } finally {
    await browser.close();
  }
}
