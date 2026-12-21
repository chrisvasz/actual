import { useMemo } from 'react';
import type { RefObject } from 'react';
import { useParams } from 'react-router';

import { Menu } from '@actual-app/components/menu';
import { q } from '@actual-app/core/shared/query';
import {
  extractScheduleConds,
  scheduleIsRecurring,
} from '@actual-app/core/shared/schedules';
import {
  isPreviewId,
  isTemporaryId,
} from '@actual-app/core/shared/transactions';
import type { TransactionEntity } from '@actual-app/core/types/models';

import type { ContextMenuItem } from '#contextmenu/types';
import { useContextMenu } from '#hooks/useContextMenu';
import { useSchedules } from '#hooks/useSchedules';
import { useSelectedItems } from '#hooks/useSelected';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

type TransactionRowContextMenuProps = {
  rowRef: RefObject<HTMLElement | null>;
  transaction: TransactionEntity;
  getTransaction: (id: string) => TransactionEntity | undefined;
  onDuplicate: (ids: string[]) => void;
  onDelete: (ids: string[]) => void;
  onCreateRule: (ids: string[]) => void;
  onFilterBy: (field: 'payee' | 'category', id: string) => void;
  onOpenInAccount: (
    accountId: TransactionEntity['account'],
    transactionId: TransactionEntity['id'],
  ) => void;
  onScheduleAction: (
    name: 'skip' | 'post-transaction' | 'post-transaction-today' | 'complete',
    ids: TransactionEntity['id'][],
  ) => void;
  onMakeAsNonSplitTransactions: (ids: string[]) => void;
};

export function useTransactionRowContextActions({
  rowRef,
  transaction,
  getTransaction,
  onDuplicate,
  onDelete,
  onCreateRule,
  onFilterBy,
  onOpenInAccount,
  onScheduleAction,
  onMakeAsNonSplitTransactions,
}: TransactionRowContextMenuProps) {
  const dispatch = useDispatch();
  const selectedItems = useSelectedItems();
  // The register's own account, or a view such as "onbudget"
  const { id: registerAccountId } = useParams();

  // Right-clicking a selected row acts on the whole selection; any other row
  // acts on itself alone, as in Finder or a mail client
  const selectedIds = useMemo(() => {
    const ids = selectedItems.has(transaction.id)
      ? selectedItems
      : [transaction.id];
    return Array.from(new Set(ids));
  }, [transaction, selectedItems]);

  const scheduleIds = useMemo(() => {
    return selectedIds
      .filter(id => isPreviewId(id))
      .map(id => id.split('/')[1]);
  }, [selectedIds]);

  const scheduleQuery = useMemo(() => {
    if (scheduleIds.length === 0) {
      return undefined;
    }
    return q('schedules')
      .filter({ id: { $oneof: scheduleIds } })
      .select('*');
  }, [scheduleIds]);

  const { schedules: selectedSchedules } = useSchedules({
    query: scheduleQuery,
  });

  const types = useMemo(() => {
    const items = selectedIds;
    return {
      preview: !!items.find(id => isPreviewId(id)),
      trans: !!items.find(id => !isPreviewId(id)),
    };
  }, [selectedIds]);

  const canBeSkipped = useMemo(() => {
    const recurringSchedules = selectedSchedules.filter(s => {
      const { date: dateCond } = extractScheduleConds(s._conditions);
      return scheduleIsRecurring(dateCond);
    });

    return recurringSchedules.length === selectedSchedules.length;
  }, [selectedSchedules]);

  const canBeCompleted = useMemo(() => {
    const singleSchedules = selectedSchedules.filter(s => {
      const { date: dateCond } = extractScheduleConds(s._conditions);
      return !scheduleIsRecurring(dateCond);
    });

    return singleSchedules.length === selectedSchedules.length;
  }, [selectedSchedules]);

  function onViewSchedule() {
    const firstId = selectedIds[0];
    let scheduleId;
    if (isPreviewId(firstId)) {
      const parts = firstId.split('/');
      scheduleId = parts[1];
    } else {
      const trans = getTransaction(firstId);
      scheduleId = trans && trans.schedule;
    }

    if (scheduleId) {
      dispatch(
        pushModal({
          modal: { name: 'schedule-edit', options: { id: scheduleId } },
        }),
      );
    }
  }

  const scheduleActions: ContextMenuItem[] = [
    {
      name: 'view-schedule',
      text: 'View Schedule',
      onClick: onViewSchedule,
      hidden: selectedIds.length !== 1,
    },
    {
      name: 'post-transaction',
      text: 'Post transaction',
      onClick: () => onScheduleAction('post-transaction', selectedIds),
    },
    {
      name: 'post-transaction-today',
      text: 'Post transaction today',
      onClick: () => onScheduleAction('post-transaction-today', selectedIds),
    },
    {
      name: 'skip',
      text: 'Skip next scheduled date',
      onClick: () => onScheduleAction('skip', selectedIds),
      hidden: !canBeSkipped,
    },
    {
      name: 'complete',
      text: 'Mark as completed',
      onClick: () => onScheduleAction('complete', selectedIds),
      hidden: !canBeCompleted,
    },
  ];

  // Built when the menu opens: these flags read other selected transactions
  // through `getTransaction`, which the row doesn't re-render for.
  function getTransactionActions(): ContextMenuItem[] {
    const selectedTransactions = selectedIds.map(id => getTransaction(id));
    const ambiguousDuplication = selectedTransactions.some(
      tx => tx && tx.is_child,
    );
    const canUnsplitTransactions =
      selectedIds.length > 0 &&
      !types.preview &&
      selectedTransactions.every(tx => tx && !tx.reconciled) &&
      selectedTransactions.every(tx => tx && (tx.is_parent || tx.is_child));

    // These act on the row that was clicked, whatever else is selected
    const { payee, category, account, id } = transaction;
    const canOpenInAccount =
      !isTemporaryId(id) && account !== registerAccountId;
    const hasRowActions = !!payee || !!category || canOpenInAccount;

    return [
      {
        name: 'duplicate',
        text: 'Duplicate',
        onClick: () => onDuplicate(selectedIds),
        hidden: ambiguousDuplication,
      },
      {
        name: 'delete',
        text: 'Delete',
        onClick: () => onDelete(selectedIds),
      },
      {
        name: 'create-rule',
        text: 'Create rule',
        onClick: () => onCreateRule(selectedIds),
      },
      {
        name: 'unsplit-transactions',
        text: `Unsplit ${selectedIds.length} ${selectedIds.length === 1 ? 'transaction' : 'transactions'}`,
        onClick: () => onMakeAsNonSplitTransactions(selectedIds),
        hidden: !canUnsplitTransactions,
      },
      ...(hasRowActions ? ([Menu.line] as const) : []),
      {
        name: 'filter-by-payee',
        text: 'Filter by payee',
        onClick: () => payee && onFilterBy('payee', payee),
        hidden: !payee,
      },
      {
        name: 'filter-by-category',
        text: 'Filter by category',
        onClick: () => category && onFilterBy('category', category),
        hidden: !category,
      },
      {
        name: 'open-in-account',
        text: 'Open in account',
        onClick: () => onOpenInAccount(account, id),
        hidden: !canOpenInAccount,
      },
    ];
  }

  useContextMenu({
    triggerRef: rowRef,
    items: () => (types.trans ? getTransactionActions() : scheduleActions),
  });
}
