import type { AccountEntity } from '#types/models';

import * as monthUtils from './months';
import { q } from './query';

/**
 * On-budget transactions by category, payee and `yyyy-MM` month from
 * `firstMonth` to `lastMonth`, summed, for telling income, giving and
 * spending apart. Left out: starting balances, which aren't income;
 * uncategorized transfers between on-budget accounts, which move money
 * around the budget without spending it; uncategorized money coming in, like
 * a paycheck not yet given a category, which isn't a refund of any spending;
 * every transfer to or from an off-budget account, which is saving whatever
 * its category; and `taxPayees`, whose transactions `taxSumsQuery` counts.
 */
export function flowSumsQuery(
  firstMonth: string,
  lastMonth: string,
  taxPayees: readonly string[] = [],
) {
  return q('transactions')
    .filter({
      ...spendingFilter(firstMonth, lastMonth),
      $and: [
        { 'payee.transfer_acct.offbudget': { $ne: true } },
        ...taxPayees.map(id => ({ payee: { $ne: id } })),
      ],
    })
    .groupBy(['category', 'payee', { $month: '$date' }])
    .select([
      'category',
      'payee',
      { month: { $month: '$date' } },
      { amount: { $sum: '$amount' } },
    ]);
}

/**
 * What went to `taxPayees` in any account, by `yyyy-MM` month, net of
 * refunds; null without any tax payees.
 */
export function taxSumsQuery(
  firstMonth: string,
  lastMonth: string,
  taxPayees: readonly string[],
) {
  if (taxPayees.length === 0) {
    return null;
  }
  return q('transactions')
    .filter({
      date: monthRange(firstMonth, lastMonth),
      payee: { $oneof: [...taxPayees] },
    })
    .groupBy([{ $month: '$date' }])
    .select([{ month: { $month: '$date' } }, { amount: { $sum: '$amount' } }]);
}

/**
 * Money going one way through the paycheck `accounts`, by payee and
 * `yyyy-MM` month, leaving out `taxPayees`, transfers and opening balances;
 * null without any accounts. Each direction is summed apart: a premium split
 * off a paycheck often keeps the employer as its payee, and mustn't net out
 * against the gross pay.
 */
export function paycheckSumsQuery(
  firstMonth: string,
  lastMonth: string,
  accounts: readonly string[],
  taxPayees: readonly string[],
  direction: 'in' | 'out',
) {
  if (accounts.length === 0) {
    return null;
  }
  return q('transactions')
    .filter({
      account: { $oneof: [...accounts] },
      date: monthRange(firstMonth, lastMonth),
      amount: direction === 'in' ? { $gt: 0 } : { $lt: 0 },
      starting_balance_flag: false,
      'payee.transfer_acct': null,
      ...(taxPayees.length > 0 && {
        $and: taxPayees.map(id => ({ payee: { $ne: id } })),
      }),
    })
    .groupBy(['payee', { $month: '$date' }])
    .select([
      'payee',
      { month: { $month: '$date' } },
      { amount: { $sum: '$amount' } },
    ]);
}

/**
 * Payments from on-budget accounts to the off-budget `debtAccounts`, like a
 * mortgage or a credit card kept off budget, by category, payee and `yyyy-MM`
 * month, net of money coming back; null without any. Spending leaves every
 * transfer with an off-budget account out as saving, but Runway counts what
 * goes to debts in its categories, as cash it would keep paying out.
 */
export function debtPaymentSumsQuery(
  firstMonth: string,
  lastMonth: string,
  debtAccounts: readonly string[],
) {
  if (debtAccounts.length === 0) {
    return null;
  }
  return q('transactions')
    .filter({
      'account.offbudget': false,
      starting_balance_flag: false,
      date: monthRange(firstMonth, lastMonth),
      'payee.transfer_acct': { $oneof: [...debtAccounts] },
    })
    .groupBy(['category', 'payee', { $month: '$date' }])
    .select([
      'category',
      'payee',
      { month: { $month: '$date' } },
      { amount: { $sum: '$amount' } },
    ]);
}

function monthRange(firstMonth: string, lastMonth: string) {
  return {
    $gte: monthUtils.firstDayOfMonth(firstMonth),
    $lte: monthUtils.lastDayOfMonth(lastMonth),
  };
}

function spendingFilter(firstMonth: string, lastMonth: string) {
  return {
    'account.offbudget': false,
    starting_balance_flag: false,
    date: monthRange(firstMonth, lastMonth),
    $or: [
      { category: { $ne: null } },
      { $and: [{ amount: { $lt: 0 } }, { 'payee.transfer_acct': null }] },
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
