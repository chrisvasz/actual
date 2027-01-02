import { v4 as uuidv4 } from 'uuid';

import { createApp } from '#server/app';
import * as db from '#server/db';
import { APIError, TransactionError } from '#server/errors';
import { liveRead, registerLiveReads } from '#server/live-reads';
import { app as mainApp } from '#server/main-app';
import { mutator } from '#server/mutators';
import { batchMessages } from '#server/sync';
import { undoable, withUndo } from '#server/undo';
import { dayFromDate } from '#shared/months';
import * as monthUtils from '#shared/months';
import { amountToInteger } from '#shared/util';
import type { ImportTransactionsOpts } from '#types/api-handlers';
import type {
  AccountEntity,
  AccountGroupEntity,
  AccountKind,
  CategoryEntity,
  ImportTransactionEntity,
} from '#types/models';

import { getStartingBalancePayee } from './payees';
import {
  addTransactions,
  PAYEE_NAME_NORMALIZATIONS,
  reconcileTransactions,
} from './sync';
import type { ReconcileTransactionsResult } from './sync';

export type AccountHandlers = {
  'account-update': typeof updateAccount;
  'accounts-get': typeof getAccounts;
  'account-balance': typeof getAccountBalance;
  'account-properties': typeof getAccountProperties;
  'account-create': typeof createAccount;
  'account-close': typeof closeAccount;
  'account-reopen': typeof reopenAccount;
  'account-move': typeof moveAccount;
  'transactions-import': typeof importTransactions;
  'transactions-add-imported': typeof addImportedTransactions;
};

async function updateAccount({
  id,
  name,
  last_reconciled,
  account_group_id,
  kind,
  interest_rate,
  minimum_payment,
  loan_principal,
  loan_principal_month,
  contribution_limit,
  contribution_payee,
  expected_return,
  target_year,
  planned_contribution,
  withdrawal_rate,
  roth_share,
  withdrawal_tax_rate,
  employer_match,
  match_payee,
  fee_payee,
  fee_rate,
}: Pick<AccountEntity, 'id'> &
  Partial<
    Pick<
      AccountEntity,
      | 'name'
      | 'last_reconciled'
      | 'account_group_id'
      | 'kind'
      | 'interest_rate'
      | 'minimum_payment'
      | 'loan_principal'
      | 'loan_principal_month'
      | 'contribution_limit'
      | 'contribution_payee'
      | 'expected_return'
      | 'target_year'
      | 'planned_contribution'
      | 'withdrawal_rate'
      | 'roth_share'
      | 'withdrawal_tax_rate'
      | 'employer_match'
      | 'match_payee'
      | 'fee_payee'
      | 'fee_rate'
    >
  >) {
  db.update('accounts', {
    id,
    ...(name !== undefined && { name }),
    ...(last_reconciled && { last_reconciled }),
    ...(account_group_id !== undefined && { account_group_id }),
    ...(kind !== undefined && { kind }),
    ...(interest_rate !== undefined && { interest_rate }),
    ...(minimum_payment !== undefined && { minimum_payment }),
    ...(loan_principal !== undefined && { loan_principal }),
    ...(loan_principal_month !== undefined && { loan_principal_month }),
    ...(contribution_limit !== undefined && { contribution_limit }),
    ...(contribution_payee !== undefined && { contribution_payee }),
    ...(expected_return !== undefined && { expected_return }),
    ...(target_year !== undefined && { target_year }),
    ...(planned_contribution !== undefined && { planned_contribution }),
    ...(withdrawal_rate !== undefined && { withdrawal_rate }),
    ...(roth_share !== undefined && { roth_share }),
    ...(withdrawal_tax_rate !== undefined && { withdrawal_tax_rate }),
    ...(employer_match !== undefined && { employer_match }),
    ...(match_payee !== undefined && { match_payee }),
    ...(fee_payee !== undefined && { fee_payee }),
    ...(fee_rate !== undefined && { fee_rate }),
  });
  return {};
}

export const accountLiveReads = registerLiveReads({
  'accounts-get': liveRead({
    tables: ['accounts'],
    empty: () => [],
    read: readAccounts,
  }),
});

function readAccounts(): AccountEntity[] {
  const dbAccounts = db.getAccounts();
  return dbAccounts.map(
    dbAccount =>
      ({
        id: dbAccount.id,
        name: dbAccount.name,
        offbudget: dbAccount.offbudget,
        closed: dbAccount.closed,
        sort_order: dbAccount.sort_order,
        last_reconciled: dbAccount.last_reconciled ?? null,
        tombstone: dbAccount.tombstone,
        account_group_id: dbAccount.account_group_id ?? null,
        kind: toAccountKind(dbAccount.kind),
        interest_rate: dbAccount.interest_rate ?? null,
        minimum_payment: dbAccount.minimum_payment ?? null,
        loan_principal: dbAccount.loan_principal ?? null,
        loan_principal_month: dbAccount.loan_principal_month ?? null,
        contribution_limit: dbAccount.contribution_limit ?? null,
        contribution_payee: dbAccount.contribution_payee ?? null,
        expected_return: dbAccount.expected_return ?? null,
        target_year: dbAccount.target_year ?? null,
        planned_contribution: dbAccount.planned_contribution ?? null,
        withdrawal_rate: dbAccount.withdrawal_rate ?? null,
        roth_share: dbAccount.roth_share ?? null,
        withdrawal_tax_rate: dbAccount.withdrawal_tax_rate ?? null,
        employer_match: dbAccount.employer_match ?? null,
        match_payee: dbAccount.match_payee ?? null,
        fee_payee: dbAccount.fee_payee ?? null,
        fee_rate: dbAccount.fee_rate ?? null,
      }) satisfies AccountEntity,
  );
}

async function getAccounts(): Promise<AccountEntity[]> {
  return readAccounts();
}

async function getAccountBalance({
  id,
  cutoff,
}: {
  id: string;
  cutoff: string | Date;
}) {
  const result = db.first<{ balance: number }>(
    'SELECT sum(amount) as balance FROM transactions WHERE acct = ? AND isParent = 0 AND IFNULL(tombstone, 0) = 0 AND date <= ?',
    [id, db.toDateRepr(dayFromDate(cutoff))],
  );
  return result?.balance ? result.balance : 0;
}

async function getAccountProperties({ id }: { id: AccountEntity['id'] }) {
  const balanceResult = db.first<{ balance: number }>(
    'SELECT sum(amount) as balance FROM transactions WHERE acct = ? AND isParent = 0 AND IFNULL(tombstone, 0) = 0',
    [id],
  );
  const countResult = db.first<{ count: number }>(
    'SELECT count(id) as count FROM transactions WHERE acct = ? AND IFNULL(tombstone, 0) = 0',
    [id],
  );

  return {
    balance: balanceResult?.balance || 0,
    numTransactions: countResult?.count || 0,
  };
}

type AccountCreateDetails = Partial<
  Pick<
    AccountEntity,
    | 'kind'
    | 'interest_rate'
    | 'minimum_payment'
    | 'contribution_payee'
    | 'match_payee'
  >
>;

async function createAccount({
  name,
  balance = 0,
  offBudget = false,
  closed = false,
  accountGroupId,
  newAccountGroupName,
  details,
}: {
  name: string;
  balance?: number | undefined;
  offBudget?: boolean | undefined;
  closed?: boolean | undefined;
  accountGroupId?: AccountGroupEntity['id'] | null | undefined;
  newAccountGroupName?: AccountGroupEntity['name'] | undefined;
  /** The account's kind and the details that go with it, set as it's created */
  details?: AccountCreateDetails | undefined;
}) {
  let id: AccountEntity['id'] | undefined;

  // One batch, so a failed write (a taken group name, say) leaves neither
  // the new group nor the account behind
  batchMessages(() => {
    const groupName = newAccountGroupName?.trim();
    const groupId =
      groupName != null && groupName !== ''
        ? db.insertAccountGroup({ name: groupName })
        : accountGroupId;

    const accountId: AccountEntity['id'] = db.insertAccount({
      name,
      offbudget: offBudget ? 1 : 0,
      closed: closed ? 1 : 0,
      ...(groupId != null && { account_group_id: groupId }),
      ...details,
    });
    id = accountId;

    db.insertPayee({
      name: '',
      transfer_acct: accountId,
    });

    if (balance != null && balance !== 0) {
      const payee = getStartingBalancePayee();

      db.insertTransaction({
        account: accountId,
        amount: amountToInteger(balance),
        category: offBudget ? null : payee.category,
        payee: payee.id,
        date: monthUtils.currentDay(),
        cleared: true,
        starting_balance_flag: true,
      });
    }
  });

  if (id == null) {
    throw new Error('The account was not created');
  }

  return id;
}

async function closeAccount({
  id,
  transferAccountId,
  categoryId,
  forced = false,
}: {
  id: AccountEntity['id'];
  transferAccountId?: AccountEntity['id'] | undefined;
  categoryId?: CategoryEntity['id'] | undefined;
  forced?: boolean | undefined;
}) {
  return withUndo(async () => {
    const account = db.first<db.DbAccount>(
      'SELECT * FROM accounts WHERE id = ? AND tombstone = 0',
      [id],
    );

    // Do nothing if the account doesn't exist or it's already been
    // closed
    if (!account || account.closed === 1) {
      return;
    }

    const { balance, numTransactions } = await getAccountProperties({ id });

    // If there are no transactions, we can simply delete the account
    if (numTransactions === 0) {
      db.deleteAccount({ id });
    } else if (forced) {
      const rows = db.runQuery<
        Pick<db.DbViewTransaction, 'id' | 'transfer_id'>
      >(
        'SELECT id, transfer_id FROM v_transactions WHERE account = ?',
        [id],
        true,
      );

      const transferPayee = db.first<Pick<db.DbPayee, 'id'>>(
        'SELECT id FROM payees WHERE transfer_acct = ?',
        [id],
      );

      if (!transferPayee) {
        throw new Error(`Transfer payee with account ID ${id} not found.`);
      }

      batchMessages(() => {
        // TODO: what this should really do is send a special message that
        // automatically marks the tombstone value for all transactions
        // within an account... or something? This is problematic
        // because another client could easily add new data that
        // should be marked as deleted.

        rows.forEach(row => {
          if (row.transfer_id) {
            db.updateTransaction({
              id: row.transfer_id,
              payee: null,
              transfer_id: null,
            });
          }

          db.deleteTransaction({ id: row.id });
        });

        db.deleteAccount({ id });
        db.deleteTransferPayee({ id: transferPayee.id });
      });
    } else {
      if (balance !== 0 && transferAccountId == null) {
        throw APIError('balance is non-zero: transferAccountId is required');
      }

      if (id === transferAccountId) {
        throw APIError('transfer account can not be the account being closed');
      }

      db.update('accounts', { id, closed: 1 });

      // If there is a balance we need to transfer it to the specified
      // account (and possibly categorize it)
      if (balance !== 0 && transferAccountId) {
        const transferPayee = db.first<Pick<db.DbPayee, 'id'>>(
          'SELECT id FROM payees WHERE transfer_acct = ?',
          [transferAccountId],
        );

        if (!transferPayee) {
          throw new Error(
            `Transfer payee with account ID ${transferAccountId} not found.`,
          );
        }

        await mainApp.handlers['transaction-add']({
          id: uuidv4(),
          payee: transferPayee.id,
          amount: -balance,
          account: id,
          date: monthUtils.currentDay(),
          notes: 'Closing account',
          category: categoryId,
        });
      }
    }
  });
}

async function reopenAccount({ id }: { id: AccountEntity['id'] }) {
  db.update('accounts', { id, closed: 0 });
}

async function moveAccount({
  id,
  targetId,
  accountGroupId,
}: {
  id: AccountEntity['id'];
  targetId: AccountEntity['id'] | null;
  accountGroupId?: AccountGroupEntity['id'] | null;
}) {
  db.moveAccount(id, targetId, accountGroupId);
}

export type ImportTransactionsResult = ReconcileTransactionsResult & {
  errors: Array<{
    message: string;
  }>;
};

async function importTransactions({
  accountId,
  transactions,
  isPreview,
  opts,
}: {
  accountId: AccountEntity['id'];
  transactions: ImportTransactionEntity[];
  isPreview: boolean;
  opts?: ImportTransactionsOpts;
}): Promise<ImportTransactionsResult> {
  if (typeof accountId !== 'string') {
    throw APIError('transactions-import: accountId must be an id');
  }

  const payeeNameNormalization = opts?.payeeNameNormalization ?? 'title-case';
  if (!PAYEE_NAME_NORMALIZATIONS.includes(payeeNameNormalization)) {
    throw APIError(
      `transactions-import: payeeNameNormalization must be one of ${PAYEE_NAME_NORMALIZATIONS.join(
        ', ',
      )}, got '${String(payeeNameNormalization)}'`,
    );
  }

  try {
    const reconciled = await reconcileTransactions(accountId, transactions, {
      isPreview,
      defaultCleared: opts?.defaultCleared,
      reimportDeleted: opts?.reimportDeleted,
      payeeNameNormalization,
    });
    return {
      errors: [],
      added: reconciled.added,
      updated: reconciled.updated,
      updatedPreview: reconciled.updatedPreview,
    };
  } catch (err) {
    if (err instanceof TransactionError) {
      return {
        errors: [{ message: err.message }],
        added: [],
        updated: [],
        updatedPreview: [],
      };
    }

    throw err;
  }
}

// An import that skips matching adds every row as it is. Unlike
// `api/transactions-add` it says which transactions it made, so the screen
// can show them, and it can be undone like a matched import.
async function addImportedTransactions({
  accountId,
  transactions,
}: {
  accountId: AccountEntity['id'];
  transactions: ImportTransactionEntity[];
}): Promise<{ added: string[] }> {
  if (typeof accountId !== 'string') {
    throw APIError('transactions-add-imported: accountId must be an id');
  }
  const added = await addTransactions(accountId, transactions, {
    runTransfers: false,
  });
  return { added: added ?? [] };
}

export const app = createApp<AccountHandlers>();

app.method('account-update', mutator(undoable(updateAccount)));
app.method('accounts-get', getAccounts);
app.method('account-balance', getAccountBalance);
app.method('account-properties', getAccountProperties);
app.method('account-create', mutator(undoable(createAccount)));
app.method('account-close', mutator(closeAccount));
app.method('account-reopen', mutator(undoable(reopenAccount)));
app.method('account-move', mutator(undoable(moveAccount)));
app.method('transactions-import', mutator(undoable(importTransactions)));
app.method(
  'transactions-add-imported',
  mutator(undoable(addImportedTransactions)),
);

/** A stored kind this version knows, or none for anything else */
function toAccountKind(kind: string | null | undefined): AccountKind | null {
  return kind === 'loan' ||
    kind === 'mortgage' ||
    kind === '401k' ||
    kind === 'hsa' ||
    kind === 'investment'
    ? kind
    : null;
}
