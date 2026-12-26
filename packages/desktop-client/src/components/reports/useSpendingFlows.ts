import {
  flowSumsQuery,
  paycheckSumsQuery,
  taxSumsQuery,
} from '@actual-app/core/shared/reportQueries';

import { useCategories } from '#hooks/useCategories';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { useLocalPref } from '#hooks/useLocalPref';
import { usePayees } from '#hooks/usePayees';
import { useSidebarOrderedAccounts } from '#hooks/useSidebarOrderedAccounts';

import { classifyFlows } from './spendingFlows';
import type {
  Flows,
  FlowSum,
  MonthlyAmount,
  PayeeMonthlyAmount,
} from './spendingFlows';

type PickerItem = { id: string; name: string };

/**
 * What Income split tells apart from spending, set there: the payees taxes
 * are paid to, the groups giving goes through, and the off-budget accounts
 * that record whole paychecks. The other reports read them too, but count
 * giving as spending.
 */
export function useSpendingSettings() {
  const accounts = useSidebarOrderedAccounts();
  const payees = usePayees();
  const [storedGiving, setGiving] = useLocalPref('reports.split.givingGroups');
  const [storedTaxPayees, setTaxPayees] = useLocalPref(
    'reports.split.taxPayees',
  );
  const [storedPaychecks, setPaychecks] = useLocalPref(
    'reports.split.paycheckAccounts',
  );

  // Payees merged away or deleted no longer match anything, so they're
  // dropped rather than left picked out of sight
  const payeeItems: PickerItem[] = payees
    .filter(payee => !payee.transfer_acct)
    .map(({ id, name }) => ({ id, name }));
  const taxPayees = new Set(
    listOf(storedTaxPayees).filter(id =>
      payeeItems.some(payee => payee.id === id),
    ),
  );
  const paycheckAccountItems: PickerItem[] = accounts
    .filter(account => account.offbudget)
    .filter(
      account =>
        !account.closed || listOf(storedPaychecks).includes(account.id),
    )
    .map(({ id, name, closed }) => ({
      id,
      name: closed ? `${name} (closed)` : name,
    }));
  const paycheckAccounts = new Set(
    listOf(storedPaychecks).filter(id =>
      paycheckAccountItems.some(account => account.id === id),
    ),
  );

  return {
    givingGroups: new Set(listOf(storedGiving)),
    taxPayees,
    paycheckAccounts,
    payeeItems,
    paycheckAccountItems,
    setGiving,
    setTaxPayees,
    setPaychecks,
  };
}

/**
 * Every dollar from `firstMonth` to `lastMonth`, both `yyyy-MM`, sorted into
 * income, taxes, giving, spending and saving by `classifyFlows`, as the
 * spending settings say.
 */
export function useSpendingFlows(firstMonth: string, lastMonth: string): Flows {
  const { grouped: categoryGroups } = useCategories();
  const { givingGroups, taxPayees, paycheckAccounts } = useSpendingSettings();
  const taxPayeeIds = [...taxPayees].sort();
  const paycheckIds = [...paycheckAccounts].sort();
  const deps = [firstMonth, lastMonth, taxPayeeIds.join()];

  const { data: sums } = useLiveQuery<FlowSum>(
    () => flowSumsQuery(firstMonth, lastMonth, taxPayeeIds),
    deps,
  );
  const { data: taxes } = useLiveQuery<MonthlyAmount>(
    () => taxSumsQuery(firstMonth, lastMonth, taxPayeeIds),
    deps,
  );
  const { data: paycheckIn } = useLiveQuery<PayeeMonthlyAmount>(
    () =>
      paycheckSumsQuery(firstMonth, lastMonth, paycheckIds, taxPayeeIds, 'in'),
    [...deps, paycheckIds.join()],
  );
  const { data: paycheckOut } = useLiveQuery<PayeeMonthlyAmount>(
    () =>
      paycheckSumsQuery(firstMonth, lastMonth, paycheckIds, taxPayeeIds, 'out'),
    [...deps, paycheckIds.join()],
  );

  return classifyFlows({
    sums: sums ?? [],
    taxes: taxes ?? [],
    paycheckIn: paycheckIn ?? [],
    paycheckOut: paycheckOut ?? [],
    categoryGroups,
    givingGroups,
  });
}

/** A stored list of ids, or none when what's stored isn't one. */
function listOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];
}
