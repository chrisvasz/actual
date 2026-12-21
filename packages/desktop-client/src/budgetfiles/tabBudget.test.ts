import { pickStartupBudget } from './tabBudget';

const budgets = [{ id: 'home' }, { id: 'work' }];

describe('pickStartupBudget', () => {
  it("reopens the tab's own budget over the last one opened", () => {
    expect(pickStartupBudget('work', 'home', budgets)).toBe('work');
  });

  it('falls back to the last budget for a new tab', () => {
    expect(pickStartupBudget(null, 'home', budgets)).toBe('home');
  });

  it("falls back when the tab's budget is gone", () => {
    expect(pickStartupBudget('deleted', 'home', budgets)).toBe('home');
    expect(pickStartupBudget('deleted', null, budgets)).toBeNull();
  });
});
