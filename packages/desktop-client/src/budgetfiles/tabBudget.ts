import type { Budget } from '@actual-app/core/types/budget';

// The budget open in this tab. Session storage belongs to one tab and
// survives reloading it, while the backend's "last budget" is shared by
// every tab and names whichever budget was opened last in any of them.
const KEY = 'actual-tab-budget';

export function rememberTabBudget(id: string) {
  try {
    sessionStorage.setItem(KEY, id);
  } catch {
    // Storage can be unavailable (private modes); the tab then reopens the
    // last budget opened, as before
  }
}

export function forgetTabBudget() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // See rememberTabBudget
  }
}

export function recallTabBudget(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * The budget a tab opens on startup: the one it had open, if that still
 * exists, else the last budget opened anywhere.
 */
export function pickStartupBudget(
  tabBudgetId: string | null,
  lastBudgetId: string | null,
  budgets: readonly Pick<Budget, 'id'>[],
): string | null {
  if (tabBudgetId && budgets.some(budget => budget.id === tabBudgetId)) {
    return tabBudgetId;
  }
  return lastBudgetId;
}
