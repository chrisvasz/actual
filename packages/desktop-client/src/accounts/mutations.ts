import { send } from '@actual-app/core/platform/client/connection';
import type {
  AccountEntity,
  AccountGroupEntity,
  CategoryEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import { useReportErrors } from '#hooks/useReportErrors';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';
import { setNewTransactions } from '#transactions/transactionsSlice';

import { markUpdatedAccounts } from './accountsSlice';

// Live reads pick up each change once it's applied, so these only send it

type CreateAccountPayload = {
  name: string;
  balance: number;
  offBudget: boolean;
  accountGroupId?: AccountGroupEntity['id'] | null;
  newAccountGroupName?: AccountGroupEntity['name'];
  details?: Partial<
    Pick<
      AccountEntity,
      | 'kind'
      | 'interest_rate'
      | 'minimum_payment'
      | 'contribution_payee'
      | 'match_payee'
    >
  >;
};

export function useCreateAccount() {
  return useReportErrors(
    'There was an error creating the account. Please try again.',
    (payload: CreateAccountPayload) => send('account-create', payload),
  );
}

type CloseAccountPayload = {
  id: AccountEntity['id'];
  transferAccountId?: AccountEntity['id'];
  categoryId?: CategoryEntity['id'];
  forced?: boolean;
};

export function useCloseAccount() {
  return useReportErrors(
    'There was an error closing the account. Please try again.',
    async ({
      id,
      transferAccountId,
      categoryId,
      forced,
    }: CloseAccountPayload) => {
      await send('account-close', {
        id,
        transferAccountId: transferAccountId || undefined,
        categoryId: categoryId || undefined,
        forced,
      });
    },
  );
}

export function useReopenAccount() {
  return useReportErrors(
    'There was an error re-opening the account. Please try again.',
    async ({ id }: Pick<AccountEntity, 'id'>) => {
      await send('account-reopen', { id });
    },
  );
}

type UpdateAccountPayload = {
  account: Pick<AccountEntity, 'id'> & Partial<AccountEntity>;
};

export function useUpdateAccount() {
  return useReportErrors(
    'There was an error updating the account. Please try again.',
    async ({ account }: UpdateAccountPayload) => {
      await send('account-update', account);
    },
  );
}

type MoveAccountPayload = {
  id: AccountEntity['id'];
  targetId: AccountEntity['id'] | null;
  accountGroupId?: AccountGroupEntity['id'] | null;
};

export function useMoveAccount() {
  return useReportErrors(
    'There was an error moving the account. Please try again.',
    async ({ id, targetId, accountGroupId }: MoveAccountPayload) => {
      await send('account-move', { id, targetId, accountGroupId });
    },
  );
}

type ImportPreviewTransactionsPayload = {
  accountId: string;
  transactions: TransactionEntity[];
  reimportDeleted?: boolean;
};

export function useImportPreviewTransactions() {
  const dispatch = useDispatch();

  return useReportErrors(
    'There was an error importing preview transactions to the account. Please try again.',
    async ({
      accountId,
      transactions,
      reimportDeleted,
    }: ImportPreviewTransactionsPayload) => {
      const { errors = [], updatedPreview } = await send(
        'transactions-import',
        {
          accountId,
          transactions,
          isPreview: true,
          opts: reimportDeleted !== undefined ? { reimportDeleted } : undefined,
        },
      );

      errors.forEach(error => {
        dispatch(
          addNotification({
            notification: {
              type: 'error',
              message: error.message,
            },
          }),
        );
      });

      return updatedPreview;
    },
  );
}

type ImportTransactionsPayload = {
  accountId: string;
  transactions: TransactionEntity[];
  reconcile: boolean;
  reimportDeleted?: boolean;
};

/** The transactions an import added, and the existing ones it matched */
export type ImportResult = {
  added: Array<TransactionEntity['id']>;
  matched: Array<TransactionEntity['id']>;
};

export function useImportTransactions() {
  const dispatch = useDispatch();

  return useReportErrors(
    'There was an error importing transactions to the account. Please try again.',
    async ({
      accountId,
      transactions,
      reconcile,
      reimportDeleted,
    }: ImportTransactionsPayload): Promise<ImportResult> => {
      if (!reconcile) {
        const { added } = await send('transactions-add-imported', {
          accountId,
          transactions,
        });

        dispatch(
          setNewTransactions({
            newTransactions: added,
            matchedTransactions: [],
          }),
        );
        dispatch(
          markUpdatedAccounts({ ids: added.length > 0 ? [accountId] : [] }),
        );
        return { added, matched: [] };
      }

      const {
        errors = [],
        added,
        updated,
      } = await send('transactions-import', {
        accountId,
        transactions,
        isPreview: false,
        opts: reimportDeleted !== undefined ? { reimportDeleted } : undefined,
      });

      errors.forEach(error => {
        dispatch(
          addNotification({
            notification: {
              type: 'error',
              message: error.message,
            },
          }),
        );
      });

      dispatch(
        setNewTransactions({
          newTransactions: added,
          matchedTransactions: updated,
        }),
      );

      dispatch(
        markUpdatedAccounts({
          ids: added.length > 0 ? [accountId] : [],
        }),
      );

      return { added, matched: updated };
    },
  );
}
