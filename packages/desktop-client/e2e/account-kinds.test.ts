import type { Page } from '@playwright/test';

import { expect, openTestBudget, test } from './fixtures';
import { Navigation } from './page-models/navigation';

test.describe('Account types', () => {
  let page: Page;
  let navigation: Navigation;

  test.beforeEach(async ({ browser }) => {
    ({ page } = await openTestBudget(browser));
    navigation = new Navigation(page);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  async function openDetails(accountName: string) {
    await navigation.rightClickAccount(accountName);
    await page
      .getByRole('menu')
      .getByRole('button', { name: 'Account details' })
      .click();
    return page.getByRole('dialog');
  }

  async function pickKind(dialog: ReturnType<Page['getByRole']>, kind: string) {
    await dialog
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: kind, exact: true }) })
      .click();
  }

  async function fillAndCommit(selector: string, value: string) {
    const input = page.locator(selector);
    await input.click();
    await input.fill(value);
    // Tab commits it; Enter would also submit the details form
    await input.press('Tab');
  }

  test('projects a loan payoff once it has terms, at a 0% rate too', async () => {
    await navigation.createAccount({
      name: 'Car Loan',
      offBudget: true,
      balance: -12000,
    });

    const dialog = await openDetails('Car Loan');
    await pickKind(dialog, 'Loan');
    await fillAndCommit('#account-rate', '0');
    await fillAndCommit('#account-payment', '500');
    await dialog.getByRole('button', { name: 'Save' }).click();

    // An interest-free loan is still a loan with terms: $12,000 at $500 a
    // month takes two years
    const payoff = page.getByTestId('account-payoff');
    await expect(payoff).not.toContainText('Add terms');
    await expect(payoff).not.toContainText('Never');

    await payoff.click();
    const panel = page.getByTestId('account-loan-payoff');
    await expect(panel).toBeVisible();
    await expect(panel).not.toContainText('Set the interest rate and payment');
  });

  test('creates a loan with its terms from Add account', async () => {
    const dialog = await navigation.openAddAccount();
    await dialog.getByLabel('Name').fill('Car Loan');
    await pickKind(dialog, 'Loan');
    // A loan starts off budget, and its balance is typed as what's owed
    await expect(
      dialog.getByRole('radio', { name: 'Off budget' }),
    ).toBeChecked();
    await fillAndCommit('#account-rate', '0');
    await fillAndCommit('#account-payment', '500');
    await dialog.getByLabel('Amount owed').fill('12000');
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();

    const payoff = page.getByTestId('account-payoff');
    await expect(payoff).not.toContainText('Add terms');
    await expect(payoff).not.toContainText('Never');
  });

  test("says a loan won't be paid off when its payment doesn't cover interest", async () => {
    await navigation.createAccount({
      name: 'Big Loan',
      offBudget: true,
      balance: -100000,
    });

    const dialog = await openDetails('Big Loan');
    await pickKind(dialog, 'Loan');
    await fillAndCommit('#account-rate', '12');
    await fillAndCommit('#account-payment', '500');
    await dialog.getByRole('button', { name: 'Save' }).click();

    const payoff = page.getByTestId('account-payoff');
    await expect(payoff).toContainText('Never');
    await payoff.click();
    await expect(page.getByTestId('account-loan-payoff')).toContainText(
      "Your payment doesn't cover the interest.",
    );
  });

  test('shows a 401(k) its contributions and projection, at a 0% return and no contribution', async () => {
    await navigation.goToAccountPage('Vanguard 401k');
    const dialog = await openDetails('Vanguard 401k');
    await pickKind(dialog, '401(k)');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByTestId('account-contributions')).toBeVisible();

    const projected = page.getByTestId('account-projection');
    await expect(projected).toContainText('Add a return');
    await projected.click();
    await expect(page.getByTestId('account-projection-panel')).toBeVisible();

    await fillAndCommit('#projection-return', '0');
    await fillAndCommit('#projection-year', '2030');
    await fillAndCommit('#projection-yearly', '0');

    // A 0% return is a return, and 0 a contribution, not "unset"
    await expect(projected).not.toContainText('Add a return');
    await expect(page.locator('#projection-return')).toHaveValue(/^0/);
    await expect(page.locator('#projection-yearly')).toHaveValue(/^0(\.00)?$/);
  });

  test('remembers the open panel for each account', async () => {
    await navigation.goToAccountPage('Vanguard 401k');
    const dialog = await openDetails('Vanguard 401k');
    await pickKind(dialog, '401(k)');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await page.getByTestId('account-projection').click();
    await expect(page.getByTestId('account-projection-panel')).toBeVisible();

    await navigation.goToAccountPage('Ally Savings');
    await navigation.goToAccountPage('Vanguard 401k');
    await expect(page.getByTestId('account-projection-panel')).toBeVisible();
  });
});
