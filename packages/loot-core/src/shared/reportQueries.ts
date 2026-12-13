import type { AccountEntity } from '#types/models';

import * as monthUtils from './months';
import { q } from './query';

/**
 * On-budget transactions by category and `yyyy-MM` month from `firstMonth` to
 * `lastMonth`, summed, for telling income from spending. Left out: starting
 * balances, which aren't income; uncategorized transfers between on-budget
 * accounts, which move money around the budget without spending it; and
 * uncategorized money coming in, like a paycheck not yet given a category,
 * which isn't a refund of any spending. Also left out: transactions with
 * `excludedPayees`, and with `excludeOffBudgetTransfers`, every transfer to
 * or from an off-budget account.
 */
export function monthlyExpenseSumsQuery(
  firstMonth: string,
  lastMonth: string,
  {
    excludedPayees = [],
    excludeOffBudgetTransfers = false,
  }: {
    excludedPayees?: readonly string[];
    excludeOffBudgetTransfers?: boolean;
  } = {},
) {
  const exclusions = [
    ...excludedPayees.map(id => ({ payee: { $ne: id } })),
    ...(excludeOffBudgetTransfers
      ? [{ 'payee.transfer_acct.offbudget': { $ne: true } }]
      : []),
  ];
  return q('transactions')
    .filter({
      ...spendingFilter(firstMonth, lastMonth),
      ...(exclusions.length > 0 && { $and: exclusions }),
    })
    .groupBy(['category', { $month: '$date' }])
    .select([
      'category',
      { month: { $month: '$date' } },
      { amount: { $sum: '$amount' } },
    ]);
}

/**
 * Spending from `firstMonth` to `lastMonth`, both `yyyy-MM`, by category and
 * payee, summed: the transactions `monthlyExpenseSumsQuery` picks, from the
 * on-budget accounts not in `excludedAccounts`. Transfers to and from
 * off-budget accounts are left out, as Income split counts them as saving.
 */
export function categoryPayeeSumsQuery(
  firstMonth: string,
  lastMonth: string,
  excludedAccounts: readonly string[] = [],
) {
  return q('transactions')
    .filter({
      ...spendingFilter(firstMonth, lastMonth),
      $and: [
        { 'payee.transfer_acct.offbudget': { $ne: true } },
        ...excludedAccounts.map(id => ({ account: { $ne: id } })),
      ],
    })
    .groupBy(['category', 'payee'])
    .select(['category', 'payee', { amount: { $sum: '$amount' } }]);
}

function spendingFilter(firstMonth: string, lastMonth: string) {
  return {
    'account.offbudget': false,
    starting_balance_flag: false,
    date: {
      $gte: monthUtils.firstDayOfMonth(firstMonth),
      $lte: monthUtils.lastDayOfMonth(lastMonth),
    },
    $or: [
      { category: { $ne: null } },
      {
        $and: [
          { amount: { $lt: 0 } },
          {
            $or: [
              { 'payee.transfer_acct': null },
              { 'payee.transfer_acct.offbudget': true },
            ],
          },
        ],
      },
    ],
  };
}

/**
 * The payee conditions picking an account's contributions from its
 * deposits: a 401(k)'s contribution payer alone when set; otherwise any
 * payee, or none, like a reconciliation adjustment, except those that are
 * never contributions: a 401(k)'s employer match and `marketPayee`, the Net
 * Worth report's market changes.
 */
export function contributionsFilter(
  account: Pick<AccountEntity, 'kind' | 'contribution_payee' | 'match_payee'>,
  marketPayee: string | null,
): Record<string, unknown> {
  const is401k = account.kind === '401k';
  if (is401k && account.contribution_payee) {
    return { payee: account.contribution_payee };
  }
  const excluded = [is401k ? account.match_payee : null, marketPayee].filter(
    (id): id is string => !!id,
  );
  return excluded.length > 0
    ? { $and: excluded.map(id => ({ payee: { $ne: id } })) }
    : {};
}

/**
 * The total of an account's contributions dated from `start` to `end`, both
 * `yyyy-MM-dd` and included: its deposits as `contributionsFilter` picks
 * them, leaving out the starting balance.
 */
export function contributionsQuery(
  account: Pick<
    AccountEntity,
    'id' | 'kind' | 'contribution_payee' | 'match_payee'
  >,
  start: string,
  end: string,
  marketPayee: string | null,
) {
  return q('transactions')
    .filter({
      account: account.id,
      date: { $gte: start, $lte: end },
      amount: { $gt: 0 },
      starting_balance_flag: false,
      ...contributionsFilter(account, marketPayee),
    })
    .select([{ amount: { $sum: '$amount' } }]);
}
