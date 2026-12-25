import { useEffect } from 'react';
import { useLocation } from 'react-router';

import type {
  AccountEntity,
  AccountGroupEntity,
} from '@actual-app/core/types/models';

import { useAccountGroups } from './useAccountGroups';
import { useAccounts } from './useAccounts';
import { useMetadataPref } from './useMetadataPref';

const APP_NAME = 'Actual';

const PAGE_TITLES: Record<string, string> = {
  budget: 'Budget',
  reports: 'Reports',
  schedules: 'Schedules',
  payees: 'Payees',
  rules: 'Rules',
  tags: 'Tags',
  insurance: 'Insurance',
  notifications: 'Notifications',
  settings: 'Settings',
};

const REGISTER_TITLES: Record<string, string> = {
  onbudget: 'On budget accounts',
  offbudget: 'Off budget accounts',
  uncategorized: 'Uncategorized',
  closed: 'Closed Accounts',
};

/** The name of the page at `pathname`, or null for one without a name */
export function pageTitle(
  pathname: string,
  accounts: readonly Pick<AccountEntity, 'id' | 'name'>[],
  accountGroups: readonly Pick<AccountGroupEntity, 'id' | 'name'>[],
): string | null {
  const [section, id, groupId] = pathname.split('/').filter(Boolean);
  if (section === 'accounts') {
    if (id == null) {
      return 'All accounts';
    }
    if (id === 'group') {
      return accountGroups.find(group => group.id === groupId)?.name ?? null;
    }
    return (
      REGISTER_TITLES[id] ??
      accounts.find(account => account.id === id)?.name ??
      null
    );
  }
  return (section && PAGE_TITLES[section]) ?? null;
}

/**
 * Names the browser tab after the page and the open budget, e.g.
 * "Bank of America · Home", so tabs on different pages or budgets can be
 * told apart.
 */
export function useDocumentTitle() {
  const { pathname } = useLocation();
  const accounts = useAccounts();
  const accountGroups = useAccountGroups();
  const [budgetName] = useMetadataPref('budgetName');

  const page = pageTitle(pathname, accounts, accountGroups);
  const title = [page, budgetName || APP_NAME].filter(Boolean).join(' · ');

  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(
    () => () => {
      document.title = APP_NAME;
    },
    [],
  );
}
