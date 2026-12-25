import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { AccountPage } from './account-page';
import { BudgetPage } from './budget-page';
import { PayeesPage } from './payees-page';
import { RulesPage } from './rules-page';
import { SchedulesPage } from './schedules-page';
import { SettingsPage } from './settings-page';

type AccountEntry = {
  name: string;
  balance: number;
  offBudget: boolean;
};

/**
 * Click a React Aria <Button> via a programmatic browser-side click.
 *
 * React Aria components re-render on focus state changes (`data-focused`,
 * `data-focus-visible`). Under parallel CI load, Playwright's `.click()`
 * stability check often sees the DOM node get detached and re-mounted
 * mid-action, leading to "element was detached from the DOM, retrying"
 * loops that exhaust the test timeout.
 *
 * `dispatchEvent('click')` is documented to skip stability checks but
 * dispatches a generic `Event` that React Aria's pointer-based onPress
 * does not respond to, so it doesn't actually activate the button.
 *
 * Calling `.click()` inside `page.evaluate` runs synchronously in the
 * browser: querySelector + click happen in one JS task with no CDP
 * roundtrip in between, so React has no chance to re-render between
 * resolution and click. HTMLElement.click() dispatches a real MouseEvent
 * that React Aria handles correctly.
 */
async function clickReactAriaButton(locator: Locator): Promise<void> {
  await locator.evaluate((el: HTMLElement) => el.click());
}

/**
 * Fill a React-controlled input via the native value setter + input event.
 *
 * React's controlled inputs respond to `input` events to update state.
 * Playwright's `.fill()` clears + types, dispatching multiple events that
 * each cause React Aria's input wrappers to re-render. Under load this
 * loops indefinitely as `.fill()`'s editability check keeps seeing
 * detached nodes.
 *
 * The native value setter pattern (https://stackoverflow.com/q/23892547)
 * sets the value once and dispatches a single input event. React
 * processes one state update and one re-render, then the input is stable.
 */
async function fillReactInput(locator: Locator, value: string): Promise<void> {
  await locator.evaluate((el, val) => {
    const input = el as HTMLInputElement;
    // oxlint-disable-next-line typescript/unbound-method -- documented React-controlled-input pattern
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(input, val);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

export class Navigation {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  // Accounts are tree rows in the sidebar; "On budget"/"Off budget" are links.
  sidebarAccount(accountName: string) {
    const name = new RegExp(`^${accountName}`);
    return this.page
      .getByRole('row', { name })
      .or(this.page.getByRole('link', { name }))
      .first();
  }

  async goToAccountPage(accountName: string) {
    await this.sidebarAccount(accountName).click();

    // Opening an account runs in a transition that keeps the previous screen
    // up until the new one is ready. Wait for the new header, or the next
    // step can act on the old screen just before it unmounts.
    const accountPage = new AccountPage(this.page);
    await expect(accountPage.accountName).toHaveText(
      new RegExp(accountName, 'i'),
    );
    return accountPage;
  }

  async goToBudgetPage() {
    await this.page.getByRole('link', { name: 'Budget', exact: true }).click();

    const budgetPage = new BudgetPage(this.page);
    await budgetPage.waitFor({ state: 'visible' });
    return budgetPage;
  }

  // Schedules has no link in the sidebar or the command bar, so route to it
  // in the page: a reload would lose the in-memory budget
  async goToSchedulesPage() {
    await this.page.evaluate(() => {
      const current = window.history.state ?? {};
      const state = {
        ...current,
        idx: (current.idx ?? 0) + 1,
        key: 'e2e-schedules',
      };
      window.history.pushState(state, '', '/schedules');
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
    });
    await expect(
      this.page.getByRole('button', { name: 'Add new schedule' }),
    ).toBeVisible();

    return new SchedulesPage(this.page);
  }

  async goToRulesPage() {
    await this.page.getByRole('link', { name: 'Rules' }).click();

    return new RulesPage(this.page);
  }

  async goToPayeesPage() {
    await this.page.getByRole('link', { name: 'Payees' }).click();

    return new PayeesPage(this.page);
  }

  async goToSettingsPage() {
    await this.page.getByRole('link', { name: 'Settings' }).click();

    return new SettingsPage(this.page);
  }

  /** Opens the Add account dialog, once its form is mounted */
  async openAddAccount() {
    await this.page
      .getByRole('button', { name: 'Add account', exact: true })
      .click();

    // Wait for the form heading to confirm it is fully mounted before
    // touching any fields.
    await this.page
      .getByRole('heading', { name: 'Add account' })
      .waitFor({ state: 'visible' });

    return this.page.getByRole('dialog');
  }

  async createAccount(data: AccountEntry) {
    // Scope to the dialog: sidebar controls could otherwise match its labels
    const dialog = await this.openAddAccount();

    await fillReactInput(dialog.getByLabel('Name'), data.name);
    await fillReactInput(
      dialog.getByLabel('Current balance'),
      String(data.balance),
    );

    // A standard account starts on budget
    if (data.offBudget) {
      await dialog
        .locator('label')
        .filter({ has: this.page.getByRole('radio', { name: 'Off budget' }) })
        .click();
    }

    await clickReactAriaButton(
      dialog.getByRole('button', { name: 'Create', exact: true }),
    );

    const accountPage = new AccountPage(this.page);
    await accountPage.waitFor();
    if (data.balance !== 0) {
      await accountPage.transactionTableRow.first().waitFor();
    }
    return accountPage;
  }

  async goToAllAccountsPage() {
    await this.page
      .getByRole('link', { name: 'Accounts', exact: true })
      .click();

    const accountPage = new AccountPage(this.page);
    await expect(accountPage.accountName).toHaveText('All accounts');
    return accountPage;
  }

  async rightClickAccount(accountName: string) {
    await this.sidebarAccount(accountName).click({ button: 'right' });
  }

  async rightClickBudgetName() {
    await this.page.getByTestId('budget-name').click({ button: 'right' });
  }
}
