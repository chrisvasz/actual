import type { Locator, Page } from '@playwright/test';

import { expect, openTestBudget, test } from './fixtures';
import type { BudgetPage } from './page-models/budget-page';

test.describe('Categories', () => {
  let page: Page;
  let budgetPage: BudgetPage;
  let categoryNames: Locator;

  test.beforeEach(async ({ browser }) => {
    ({ page, budgetPage } = await openTestBudget(browser));

    categoryNames = budgetPage.budgetTable.getByTestId('category-name');
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('adds, renames and deletes a category', async () => {
    await groupRow(budgetPage, 'Usual Expenses')
      .getByTestId('category-group-name')
      .hover();
    await groupRow(budgetPage, 'Usual Expenses')
      .getByRole('button', { name: 'Add category' })
      .click();
    const nameInput = page.getByPlaceholder('New category name');
    await nameInput.fill('Pets');
    await nameInput.press('Enter');
    await expect(
      categoryNames.getByText('Pets', { exact: true }),
    ).toBeVisible();

    await categoryNames
      .getByText('Pets', { exact: true })
      .click({ button: 'right' });
    await page
      .getByRole('menu')
      .getByRole('button', { name: 'Rename' })
      .click();
    // Rename edits the name in place, with the input focused
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Pet Care');
    await page.keyboard.press('Enter');
    await expect(
      categoryNames.getByText('Pet Care', { exact: true }),
    ).toBeVisible();
    await expect(categoryNames.getByText('Pets', { exact: true })).toHaveCount(
      0,
    );

    // An unused category is deleted without asking
    await categoryNames
      .getByText('Pet Care', { exact: true })
      .click({ button: 'right' });
    await page
      .getByRole('menu')
      .getByRole('button', { name: 'Delete' })
      .click();
    await expect(
      categoryNames.getByText('Pet Care', { exact: true }),
    ).toHaveCount(0);
  });

  test('deleting a used category moves its transactions to another', async () => {
    // Summed over every mounted month, so it doesn't matter which is in view
    const spent = async (name: string) =>
      (
        await categoryRow(budgetPage, name)
          .getByTestId('category-month-spent')
          .allInnerTexts()
      ).reduce((sum, text) => sum + toCents(text), 0);
    const foodSpent = await spent('Food');
    const generalSpent = await spent('General');
    expect(foodSpent).not.toBe(0);

    await categoryNames
      .getByText('Food', { exact: true })
      .click({ button: 'right' });
    await page
      .getByRole('menu')
      .getByRole('button', { name: 'Delete' })
      .click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('is used by existing transactions');
    await dialog
      .getByRole('textbox', { name: 'Select category...' })
      .fill('General');
    await page.keyboard.press('Enter');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();

    await expect(dialog).toHaveCount(0);
    await expect(categoryNames.getByText('Food', { exact: true })).toHaveCount(
      0,
    );
    await expect.poll(() => spent('General')).toBe(generalSpent + foodSpent);
  });

  test('undoes and redoes a category rename', async () => {
    await categoryNames
      .getByText('Food', { exact: true })
      .click({ button: 'right' });
    await page
      .getByRole('menu')
      .getByRole('button', { name: 'Rename' })
      .click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Groceries');
    await page.keyboard.press('Enter');
    await expect(
      categoryNames.getByText('Groceries', { exact: true }),
    ).toBeVisible();

    // Undo ignores the shortcut while an input has focus
    await expect(page.locator('input:focus')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(
      categoryNames.getByText('Food', { exact: true }),
    ).toBeVisible();
    await expect(
      categoryNames.getByText('Groceries', { exact: true }),
    ).toHaveCount(0);

    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(
      categoryNames.getByText('Groceries', { exact: true }),
    ).toBeVisible();
  });

  test('renaming a category keeps the month in view', async () => {
    const month = await budgetPage.getSelectedMonth();
    const scroller = budgetPage.budgetTableScrollContainer;
    const scrollLeft = await scroller.evaluate(el => el.scrollLeft);
    // The browser scrolls the sticky name column's field into view where the
    // column would sit unstuck, a month back, as it's focused, typed in or
    // left. The table puts it back before the next frame.
    const expectNotScrolled = async () => {
      await page.evaluate(
        () => new Promise(resolve => requestAnimationFrame(resolve)),
      );
      expect(await scroller.evaluate(el => el.scrollLeft)).toBe(scrollLeft);
    };

    // Clicked where it shows: a locator click would first scroll it into view
    // the same way, before the rename starts
    const box = await categoryNames
      .getByText('Food', { exact: true })
      .boundingBox();
    if (!box) {
      throw new Error('The Food category name is not shown.');
    }
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, {
      button: 'right',
    });
    await expectNotScrolled();
    await page
      .getByRole('menu')
      .getByRole('button', { name: 'Rename' })
      .click();
    await expectNotScrolled();

    // Long enough to scroll the field's text. The name opens selected, and
    // ArrowRight moves to its end on every platform; End doesn't on macOS
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type(' and everything else bought to eat');
    await expectNotScrolled();

    await page.keyboard.press('Enter');
    await expect(
      categoryNames.getByText('Food and everything else bought to eat', {
        exact: true,
      }),
    ).toBeVisible();
    await expectNotScrolled();
    expect(await budgetPage.getSelectedMonth()).toBe(month);
  });

  test('adds a category group with a category in it', async () => {
    await page.getByRole('button', { name: 'Add group' }).click();
    const groupInput = page.getByPlaceholder('New group name');
    await groupInput.fill('Travel');
    await groupInput.press('Enter');

    const travel = groupRow(budgetPage, 'Travel');
    await expect(travel).toBeVisible();

    await travel.getByTestId('category-group-name').hover();
    await travel.getByRole('button', { name: 'Add category' }).click();
    const nameInput = page.getByPlaceholder('New category name');
    await nameInput.fill('Flights');
    await nameInput.press('Enter');

    await expect(
      categoryNames.getByText('Flights', { exact: true }),
    ).toBeVisible();
    // The new category sits right under its group
    const rowNames = await budgetPage.budgetTable
      .getByTestId('row')
      .evaluateAll(rows =>
        rows.map(
          row =>
            row.querySelector(
              '[data-testid="category-group-name"], [data-testid="category-name"]',
            )?.textContent,
        ),
      );
    expect(rowNames[rowNames.indexOf('Travel') + 1]).toBe('Flights');
  });

  test("shows a group's hidden categories and lists them on hover", async () => {
    await categoryNames
      .getByText('Clothing', { exact: true })
      .click({ button: 'right' });
    await page.getByRole('menu').getByRole('button', { name: 'Hide' }).click();

    const hidden = groupRow(budgetPage, 'Usual Expenses').getByRole('button', {
      name: '1 hidden category. Show hidden categories',
    });
    await expect(hidden).toBeVisible();
    await expect(
      categoryNames.getByText('Clothing', { exact: true }),
    ).toHaveCount(0);

    await hidden.hover();
    await expect(page.getByRole('tooltip')).toContainText('Clothing');

    await hidden.click();
    await expect(
      categoryNames.getByText('Clothing', { exact: true }),
    ).toBeVisible();
  });

  test('sets a goal on a category, with a note', async () => {
    const row = categoryRow(budgetPage, 'Food');
    // The chip shows while the category's name is hovered
    await row.getByTestId('category-name').hover();
    await row.getByRole('button', { name: 'Set goal' }).click();

    await page.getByRole('textbox', { name: 'Goal amount' }).fill('400');
    await page.getByRole('textbox', { name: 'Goal note' }).fill('Groceries');
    // Closing the popover saves it
    await page.mouse.click(5, 5);

    const chip = row.getByRole('button', { name: 'Edit goal' });
    await expect(chip).toBeVisible();
    await expect(chip).toContainText('400');
  });
});

function categoryRow(budgetPage: BudgetPage, name: string) {
  return budgetPage.budgetTable
    .getByTestId('row')
    .filter({
      has: budgetPage.page
        .getByTestId('category-name')
        .getByText(name, { exact: true }),
    })
    .first();
}

function groupRow(budgetPage: BudgetPage, name: string) {
  return budgetPage.budgetTable
    .getByTestId('row')
    .filter({
      has: budgetPage.page
        .getByTestId('category-group-name')
        .getByText(name, { exact: true }),
    })
    .first();
}

function toCents(text: string) {
  return Math.round(parseFloat(text.replace(/,/g, '')) * 100);
}
