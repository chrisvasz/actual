import { pageTitle } from './useDocumentTitle';

const accounts = [{ id: 'acct-1', name: 'Checking' }];
const groups = [{ id: 'group-1', name: 'Retirement' }];

describe('pageTitle', () => {
  it('names the app pages', () => {
    expect(pageTitle('/budget', accounts, groups)).toBe('Budget');
    expect(pageTitle('/reports/spending', accounts, groups)).toBe('Reports');
    expect(pageTitle('/payees', accounts, groups)).toBe('Payees');
  });

  it('names registers after their account, view or group', () => {
    expect(pageTitle('/accounts', accounts, groups)).toBe('All accounts');
    expect(pageTitle('/accounts/acct-1', accounts, groups)).toBe('Checking');
    expect(pageTitle('/accounts/onbudget', accounts, groups)).toBe(
      'On budget accounts',
    );
    expect(pageTitle('/accounts/group/group-1/on', accounts, groups)).toBe(
      'Retirement',
    );
  });

  it('leaves unknown pages unnamed', () => {
    expect(pageTitle('/accounts/missing', accounts, groups)).toBeNull();
    expect(pageTitle('/categories/x', accounts, groups)).toBeNull();
  });
});
