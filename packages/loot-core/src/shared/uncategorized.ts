import { q } from './query';

/**
 * Transactions that need a category: in an on-budget account, without a
 * category, and not a transfer between two on-budget accounts (those don't
 * take one).
 */
export function uncategorizedTransactions() {
  return q('transactions').filter({
    'account.offbudget': false,
    category: null,
    $or: [
      {
        'payee.transfer_acct.offbudget': true,
        'payee.transfer_acct': null,
      },
    ],
  });
}

/**
 * How many transactions need a category. The backend counts this query
 * faster than running it (see `cells/uncategorized-count`), so a cell bound
 * to it should be bound to exactly this query.
 */
export function uncategorizedCountQuery() {
  return uncategorizedTransactions().calculate({ $count: '$id' });
}
