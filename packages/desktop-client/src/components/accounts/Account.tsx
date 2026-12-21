import React, {
  createRef,
  PureComponent,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactElement, RefObject } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { Navigate, useLocation, useParams } from 'react-router';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { listen, send } from '@actual-app/core/platform/client/connection';
import {
  readSync,
  runQuerySync,
} from '@actual-app/core/platform/client/live-reads';
import * as undo from '@actual-app/core/platform/client/undo';
import type { UndoState } from '@actual-app/core/server/undo';
import { q } from '@actual-app/core/shared/query';
import type { Query } from '@actual-app/core/shared/query';
import {
  makeAsNonChildTransactions,
  makeChild,
  ungroupTransaction,
  ungroupTransactions,
} from '@actual-app/core/shared/transactions';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  CategoryGroupEntity,
  NewRuleEntity,
  PayeeEntity,
  RuleActionEntity,
  RuleConditionEntity,
  TransactionEntity,
  TransactionFilterEntity,
} from '@actual-app/core/types/models';
import { parseISO } from 'date-fns';
import { debounce, isEqual } from 'es-toolkit/compat';
import { v4 as uuidv4 } from 'uuid';

import { useReopenAccount, useUpdateAccount } from '#accounts';
import type { ImportResult } from '#accounts';
import { markAccountRead } from '#accounts/accountsSlice';
import * as reconciliation from '#accounts/reconciliation';
import { Link } from '#components/common/Link';
import { FeatureErrorFallback } from '#components/FeatureErrorFallback';
import type { SavedFilter } from '#components/filters/SavedFilterMenuButton';
import type {
  TransactionTableColumn,
  TransactionTableColumnId,
} from '#components/transactions/table/columns';
import { TransactionList } from '#components/transactions/TransactionList';
import { useAccountGroups } from '#hooks/useAccountGroups';
import { useAccountPreviewTransactions } from '#hooks/useAccountPreviewTransactions';
import { useAccounts } from '#hooks/useAccounts';
import { SchedulesProvider } from '#hooks/useCachedSchedules';
import { useCategories } from '#hooks/useCategories';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useLocalPref } from '#hooks/useLocalPref';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useNavigate } from '#hooks/useNavigate';
import { usePayees } from '#hooks/usePayees';
import { getSchedulesQuery } from '#hooks/useSchedules';
import { SelectedProviderWithItems } from '#hooks/useSelected';
import type { Actions } from '#hooks/useSelected';
import {
  SplitsExpandedProvider,
  useSplitsExpanded,
} from '#hooks/useSplitsExpanded';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useTransactionBatchActions } from '#hooks/useTransactionBatchActions';
import { useTransactionFilters } from '#hooks/useTransactionFilters';
import { calculateRunningBalancesBottomUp } from '#hooks/useTransactions';
import {
  SPECIAL_VIEW_IDS,
  useTransactionTableColumns,
} from '#hooks/useTransactionTableColumns';
import {
  openAccountCloseModal,
  pushModal,
  replaceModal,
} from '#modals/modalsSlice';
import type { ConfirmTransactionEditReason } from '#modals/modalsSlice';
import { addNotification } from '#notifications/notificationsSlice';
import { useCreatePayee } from '#payees';
import * as queries from '#queries';
import { aqlQuery } from '#queries/aqlQuery';
import { getLiveCell, getLiveQuery } from '#queries/liveStore';
import { useDispatch, useSelector } from '#redux';
import type { AppDispatch } from '#redux/store';
import * as bindings from '#spreadsheet/bindings';
import {
  removeNewTransactions,
  updateNewTransactions,
} from '#transactions/transactionsSlice';
import { clearPendingUndo } from '#undo';

import { AccountEmptyMessage } from './AccountEmptyMessage';
import {
  accountGroupConditions,
  hasAccountGroupConditions,
  parseAccountGroupSide,
} from './accountGroupView';
import type { AccountGroupSide } from './accountGroupView';
import { AccountHeader } from './Header';
import { importSummary } from './importSummary';
import {
  forgetReconcileDraft,
  recallRegisterView,
  rememberRegisterView,
} from './registerMemory';
import type { RegisterView } from './registerMemory';
import { RegisterScroll } from './RegisterScroll';

type ConditionEntity = Partial<RuleConditionEntity> | TransactionFilterEntity;

const TRANSACTIONS_PAGE_COUNT = 150;

// The rows query for a transactions query. Hidden reconciled transactions
// are only filtered out when running balances aren't shown, since those are
// derived from every row. Shared by the screen's rows query and the preload
// of its first page, which have to fetch the same rows.
function selectTransactionRows(
  query: Query,
  {
    showReconciled,
    showBalances,
    canCalculateBalance,
  }: {
    showReconciled: boolean;
    showBalances: boolean | undefined;
    canCalculateBalance: boolean;
  },
) {
  if (!showReconciled && (!showBalances || !canCalculateBalance)) {
    query = query.filter({ reconciled: { $eq: false } });
  }
  return query.select('*');
}

// The query filters for the given filter conditions, to be combined with
// the screen's and/or operator. Shared by the screen's filters and the
// preload of a screen that opens filtered, which have to fetch the same rows.
function makeTransactionFilters(conditions: ConditionEntity[]) {
  const customQueryFilters = conditions
    .filter(
      (cond): cond is Partial<RuleConditionEntity> =>
        !isTransactionFilterEntity(cond),
    )
    .map(f => f.queryFilter);
  const { filters: queryFilters } = readSync('make-filters-from-conditions', {
    conditions: conditions.filter(
      cond => isTransactionFilterEntity(cond) || !cond.customName,
    ),
  }).data;
  return [...queryFilters, ...customQueryFilters];
}

/**
 * The first page of transactions and their running balances (or, when the
 * screen opens filtered, the filtered total), loaded before the account
 * screen mounts so it can render complete on its first paint.
 */
type AccountPreload = {
  rows: readonly TransactionEntity[] | undefined;
  transactions: TransactionEntity[];
  balances: Record<TransactionEntity['id'], IntegerAmount> | null;
  filteredAmount: number | null;
} | null;

function isTransactionFilterEntity(
  filter: ConditionEntity,
): filter is TransactionFilterEntity {
  return 'id' in filter;
}

type AllTransactionsProps = {
  account?: AccountEntity | undefined;
  transactions: TransactionEntity[];
  balances: Record<TransactionEntity['id'], IntegerAmount> | null;
  showBalances?: boolean | undefined;
  filtered?: boolean | undefined;
  children: (
    transactions: TransactionEntity[],
    balances: Record<TransactionEntity['id'], IntegerAmount> | null,
  ) => ReactElement;
};

function AllTransactions({
  account,
  transactions,
  balances,
  showBalances,
  filtered,
  children,
}: AllTransactionsProps) {
  const accountId = account?.id;
  const { dispatch: splitsExpandedDispatch } = useSplitsExpanded();
  const { previewTransactions, isLoading: isPreviewTransactionsLoading } =
    useAccountPreviewTransactions({ accountId });

  useEffect(() => {
    if (!isPreviewTransactionsLoading) {
      splitsExpandedDispatch({
        type: 'close-splits',
        ids: previewTransactions.filter(t => t.is_parent).map(t => t.id),
      });
    }
  }, [
    isPreviewTransactionsLoading,
    previewTransactions,
    splitsExpandedDispatch,
  ]);

  transactions ??= [];

  const runningBalance = useMemo(() => {
    if (!showBalances) {
      return 0;
    }

    return balances && transactions?.length > 0
      ? (balances[transactions[0].id] ?? 0)
      : 0;
  }, [showBalances, balances, transactions]);

  const prependBalances = useMemo(() => {
    if (!showBalances) {
      return null;
    }

    return Object.fromEntries(
      calculateRunningBalancesBottomUp(
        previewTransactions,
        'all',
        runningBalance,
      ),
    );
  }, [showBalances, previewTransactions, runningBalance]);

  const allTransactions = useMemo(() => {
    // Don't prepend scheduled transactions if we are filtering
    if (!filtered && previewTransactions.length > 0) {
      return previewTransactions.concat(transactions);
    }
    return transactions;
  }, [filtered, previewTransactions, transactions]);

  const allBalances = useMemo(() => {
    // Don't prepend scheduled transactions if we are filtering
    if (!filtered && prependBalances && balances) {
      return { ...prependBalances, ...balances };
    }
    return balances;
  }, [filtered, prependBalances, balances]);

  if (!previewTransactions?.length || filtered) {
    return children(transactions, balances);
  }
  return children(allTransactions, allBalances);
}

// A row's running balance is the total less every row above it. Pages load
// from the top, so the rows above a loaded row are always loaded too. Child
// rows are skipped because their parent's amount already includes theirs.
function calculateRunningBalancesFromTotal(
  transactions: TransactionEntity[],
  total: IntegerAmount,
) {
  const balances: Record<TransactionEntity['id'], IntegerAmount> = {};
  let balance = total;
  for (const transaction of transactions) {
    if (transaction.is_child) {
      continue;
    }
    balances[transaction.id] = balance;
    balance -= transaction.amount;
  }
  return balances;
}

function getField(field?: string) {
  if (!field) {
    return 'date';
  }

  switch (field) {
    case 'account':
      return 'account.name';
    case 'payee':
      return 'payee.name';
    case 'category':
      return 'category.name';
    case 'payment':
      return 'amount';
    case 'deposit':
      return 'amount';
    default:
      return field;
  }
}

type AccountInternalProps = {
  accountId?:
    | AccountEntity['id']
    | 'onbudget'
    | 'offbudget'
    | 'uncategorized'
    | undefined;
  filterConditions: ConditionEntity[];
  /** How this register was left earlier in the session, to put back */
  rememberedView?: RegisterView;
  /** Keeps how the register is left, for the next time it's opened */
  onRememberView: (view: RegisterView) => void;
  /** Set on `/accounts/group/:groupId/:side`, a group's register */
  accountGroupView?: { id: string; side: AccountGroupSide; name?: string };
  /** Leaves a group's register once its filters are removed */
  onLeaveAccountGroup: (filterConditions: ConditionEntity[]) => void;
  showBalances?: boolean;
  showCleared?: boolean;
  showReconciled: boolean;
  setShowReconciled: (newValue: boolean) => void;
  showGroup: boolean;
  transactionColumns: TransactionTableColumn[];
  columnOrder: TransactionTableColumnId[];
  saveColumns: (columns: TransactionTableColumn[], applyToAll: boolean) => void;
  modalShowing?: boolean;
  accounts: AccountEntity[];
  newTransactions: Array<TransactionEntity['id']>;
  matchedTransactions: Array<TransactionEntity['id']>;
  splitsExpandedDispatch: ReturnType<typeof useSplitsExpanded>['dispatch'];
  expandSplits?: boolean | undefined;
  savedFilters: TransactionFilterEntity[];
  onBatchEdit: ReturnType<typeof useTransactionBatchActions>['onBatchEdit'];
  onBatchDuplicate: ReturnType<
    typeof useTransactionBatchActions
  >['onBatchDuplicate'];
  onBatchDelete: ReturnType<typeof useTransactionBatchActions>['onBatchDelete'];
  categoryId?: string;
  location: ReturnType<typeof useLocation>;
  dateFormat: ReturnType<typeof useDateFormat>;
  currencySymbol: string;
  payees: PayeeEntity[];
  categoryGroups: CategoryGroupEntity[];
  hideFraction: boolean;
  dispatch: AppDispatch;
  onSetTransfer: ReturnType<typeof useTransactionBatchActions>['onSetTransfer'];
  onReopenAccount: (id: AccountEntity['id']) => void;
  onUpdateAccount: (account: AccountEntity) => Promise<unknown>;
  onCreatePayee: (
    name: PayeeEntity['name'],
  ) => Promise<PayeeEntity['id'] | null>;
  preload: AccountPreload | null;
};

type AccountInternalState = {
  search: string;
  filterConditions: ConditionEntity[];
  filterId?: SavedFilter | undefined;
  filterConditionsOp: 'and' | 'or';
  loading: boolean;
  workingHard: boolean;
  isReconciling: boolean;
  transactions: TransactionEntity[];
  transactionsFiltered?: boolean;
  showBalances?: boolean | undefined;
  balances: Record<TransactionEntity['id'], IntegerAmount> | null;
  showCleared?: boolean | undefined;
  prevShowCleared?: boolean | undefined;
  showReconciled: boolean;
  isAdding: boolean;
  modalShowing?: boolean;
  sort: {
    ascDesc: 'asc' | 'desc';
    field: string;
    prevField?: string | undefined;
    prevAscDesc?: 'asc' | 'desc' | undefined;
  } | null;
  filteredAmount: null | number;
  // The transaction to bring into view and point out, until it's shown
  focusedTransactionId: TransactionEntity['id'] | null;
};

export type TableRef = RefObject<{
  edit: (updatedId: string | null, op?: string, someBool?: boolean) => void;
  setRowAnimation: (animation: boolean) => void;
  scrollTo: (focusId: string) => void;
  scrollToTop: () => void;
  getScrolledItem: () => string;
  getScrollContainer: () => HTMLDivElement | null;
} | null>;

class AccountInternal extends PureComponent<
  AccountInternalProps,
  AccountInternalState
> {
  // The rows on screen: the first `rowsLimit` rows of `rowsQuery`, read
  // live as one snapshot. Loading more raises the limit.
  rowsQuery: Query | null = null;
  rowsLimit = TRANSACTIONS_PAGE_COUNT;
  stopRows?: () => void;
  // Reads the rows now, if they've changed since last read
  readRows: (() => void) | null = null;
  _isRowsQueryFiltered = false;
  _hasReadRows = false;
  // The rows on screen, as last read
  _shownRows: readonly TransactionEntity[] | null = null;
  // Whether the rows on screen filled the limit
  _hasMoreRows = false;
  rootQuery!: Query;
  currentQuery!: Query;
  table: TableRef;
  unlisten?: () => void;
  dispatchSelected?: (action: Actions) => void;
  _pendingBalanceTotal: Promise<number | null> | null = null;

  constructor(props: AccountInternalProps) {
    super(props);
    this.table = createRef();

    const remembered = props.rememberedView;
    this.state = {
      search: remembered?.search ?? '',
      filterConditions: props.filterConditions || [],
      filterId: remembered?.filterId,
      filterConditionsOp: remembered?.filterConditionsOp ?? 'and',
      // With a preload the screen mounts with its first page already in
      // hand; the rows query below still runs to take over live updates.
      loading: props.preload == null,
      workingHard: false,
      isReconciling: remembered?.isReconciling ?? false,
      transactions: props.preload?.transactions ?? [],
      // Set up front so scheduled transactions aren't prepended to a
      // preloaded filtered list until the rows query catches up.
      transactionsFiltered:
        props.preload != null && (props.filterConditions?.length ?? 0) > 0,
      showBalances: props.showBalances,
      balances: props.preload?.balances ?? null,
      // Reconciling shows the cleared column, and puts it back after
      showCleared: remembered?.isReconciling ? true : props.showCleared,
      prevShowCleared: props.showCleared,
      showReconciled: props.showReconciled,
      isAdding: false,
      sort: remembered?.sort ?? null,
      filteredAmount: props.preload?.filteredAmount ?? null,
      focusedTransactionId: null,
    };
  }

  async componentDidMount() {
    const maybeRefetch = (tables: string[]) => {
      if (
        tables.includes('transactions') ||
        tables.includes('category_mapping') ||
        tables.includes('payee_mapping')
      ) {
        return this.refetchTransactions();
      }
    };

    const onUndo = async ({ tables, messages }: UndoState) => {
      await maybeRefetch(tables);

      // If all the messages are dealing with transactions, find the
      // first message referencing a non-deleted row so that we can
      // highlight the row
      //
      let focusId: null | string = null;
      if (
        messages.every(msg => msg.dataset === 'transactions') &&
        !messages.find(msg => msg.column === 'tombstone')
      ) {
        const focusableMsgs = messages.filter(
          msg =>
            msg.dataset === 'transactions' && !(msg.column === 'tombstone'),
        );

        focusId = focusableMsgs.length === 1 ? focusableMsgs[0].row : null;

        // Highlight the transactions
        // this.table && this.table.highlight(focusableMsgs.map(msg => msg.row));
      }

      if (this.table.current) {
        this.table.current.edit(null);

        // Focus a transaction if applicable. There is a chance if the
        // user navigated away that focusId is a transaction that has
        // been "paged off" and we won't focus it. That's ok, we just
        // do our best.
        if (focusId) {
          this.table.current.scrollTo(focusId);
        }
      }
    };

    const unlistens = [listen('undo-event', onUndo)];

    this.unlisten = () => {
      unlistens.forEach(unlisten => unlisten());
    };

    // Important that any async work happens last so that the
    // listeners are set up synchronously
    //
    // Passing conditions routes through `applyFilters`, which costs a full
    // render before the query is issued. On mount that render has nothing to
    // do - there are no transactions to clear and no sort to reapply - so go
    // straight to the query when the screen opens unfiltered.
    const { filterConditions, sort, search } = this.state;
    this.fetchTransactions(
      filterConditions.length > 0 ? filterConditions : undefined,
    );
    // A remembered sort and search go on top. Filtering sorts as it goes;
    // the search waits for the filtered query, which is set in a callback
    if (sort !== null && filterConditions.length === 0) {
      this.applySort();
    }
    if (search !== '') {
      this.setState(null, () => this.applySearch());
    }
    // A link to the account can ask to bring a transaction into view, e.g.
    // the other side of a transfer
    const focusTransactionId: unknown =
      this.props.location.state?.focusTransactionId;
    if (typeof focusTransactionId === 'string') {
      this.focusTransaction(focusTransactionId);
    }

    // If there is a pending undo, apply it immediately (this happens
    // when an undo changes the location to this page), then clear it so a
    // later mount doesn't apply it again
    const lastUndoEvent = undo.getUndoState('undoEvent');
    if (lastUndoEvent) {
      void onUndo(lastUndoEvent).finally(() => clearPendingUndo(lastUndoEvent));
    }
  }

  componentDidUpdate(
    prevProps: AccountInternalProps,
    prevState: AccountInternalState,
  ) {
    // A group's register is its two filters; without them the URL would
    // name a group the list no longer shows, so move to all accounts and
    // keep whatever filters remain.
    const { accountGroupView } = this.props;
    if (
      accountGroupView &&
      prevState.filterConditions !== this.state.filterConditions &&
      !hasAccountGroupConditions(
        this.state.filterConditions.filter(
          (c): c is Partial<RuleConditionEntity> => !('conditions' in c),
        ),
        accountGroupView.id,
        accountGroupView.side,
      )
    ) {
      this.props.onLeaveAccountGroup(this.state.filterConditions);
    }

    // If the user was on a different screen and is now coming back to
    // the transactions, automatically refresh the transaction to make
    // sure we have updated state
    if (prevProps.modalShowing && !this.props.modalShowing) {
      // This is clearly a hack. Need a better way to track which
      // things are listening to transactions and refetch
      // automatically (use ActualQL?)
      setTimeout(() => {
        void this.refetchTransactions();
      }, 100);
    }
  }

  componentWillUnmount() {
    if (this.unlisten) {
      this.unlisten();
    }
    this.stopRows?.();
    this.onSearchDone.cancel();

    const { search, filterConditions, filterConditionsOp, filterId, sort } =
      this.state;
    this.props.onRememberView({
      search,
      filterConditions,
      filterConditionsOp,
      filterId,
      sort,
      isReconciling: this.state.isReconciling,
    });
  }

  fetchAllIds = async () => {
    if (!this.rowsQuery) {
      return [];
    }

    const { data } = await aqlQuery(
      this.rowsQuery.select(['id', 'reconciled']),
    );
    // Hidden reconciled transactions and split children that don't match
    // the filters aren't selectable, and neither is a parent with any.
    const showReconciled = this.state.showReconciled;
    const isSelectable = (t: TransactionEntity) =>
      !t._unmatched && (showReconciled || !t.reconciled);

    // Remember, this is the `grouped` split type so we need to deal
    // with the `subtransactions` property
    return data.flatMap((t: TransactionEntity) => {
      if (!showReconciled && t.reconciled) {
        return [];
      }
      const subtransactions = t.subtransactions ?? [];
      const childIds = subtransactions.filter(isSelectable).map(sub => sub.id);
      return childIds.length === subtransactions.length
        ? [t.id, ...childIds]
        : childIds;
    });
  };

  // The rows are read live, so they're current already: a change shows
  // them in a microtask. This shows them now instead.
  refetchTransactions = async () => {
    this.readRows?.();
  };

  fetchTransactions = (filterConditions?: ConditionEntity[]) => {
    const query = this.makeRootTransactionsQuery();
    this.rootQuery = this.currentQuery = query;
    if (filterConditions) this.applyFilters(filterConditions);
    else this.updateQuery(query);

    if (this.props.accountId) {
      this.props.dispatch(markAccountRead({ id: this.props.accountId }));
    }
  };

  makeRootTransactionsQuery = () => {
    const accountId = this.props.accountId;

    return queries.transactions(accountId);
  };

  updateQuery(query: Query, isFiltered: boolean = false) {
    this.stopRows?.();

    const rowsQuery = selectTransactionRows(query, {
      showReconciled: this.state.showReconciled,
      showBalances: this.state.showBalances,
      canCalculateBalance: this.canCalculateBalance(),
    });
    this.rowsQuery = rowsQuery;
    this.rowsLimit = TRANSACTIONS_PAGE_COUNT;
    this._isRowsQueryFiltered = isFiltered;
    this._shownRows = null;

    // The balance total depends on the query, not on the rows that come
    // back, so start it before the rows are read, which shows them.
    const pendingBalanceTotal = this.state.showBalances
      ? this.getBalanceTotal()
      : null;
    // Keep an unconsumed result (the column can be switched off before the
    // rows land) from surfacing as an unhandled rejection. `onRows` still
    // sees the rejection if it does await this promise.
    pendingBalanceTotal?.catch(() => null);
    this._pendingBalanceTotal = pendingBalanceTotal;

    this.watchRows();
  }

  // Reads the first `rowsLimit` rows of `rowsQuery` and shows them, then
  // again whenever they change. The backend answers synchronously, so the
  // rows are shown before this returns.
  watchRows() {
    this.stopRows?.();
    const rowsQuery = this.rowsQuery;
    if (rowsQuery == null) {
      return;
    }
    const limit = this.rowsLimit;
    const rows = getLiveQuery<TransactionEntity[]>(rowsQuery.limit(limit));
    this._hasMoreRows = false;

    const readRows = () => {
      // A failed read keeps the rows on screen
      const { data } = rows.getSnapshot();
      if (data == null || data === this._shownRows) {
        return;
      }
      this._hasMoreRows = data.length >= limit;
      // The screen mounted with these rows: nothing to show
      const isPreloaded =
        !this._hasReadRows && data === this.props.preload?.rows;
      this._hasReadRows = true;
      if (isPreloaded) {
        this._shownRows = data;
        this._pendingBalanceTotal = null;
        return;
      }
      this.showRows(data);
    };
    const unsubscribe = rows.subscribe(readRows);
    this.readRows = readRows;
    readRows();

    this.stopRows = () => {
      unsubscribe();
      this.readRows = null;
      this.stopRows = undefined;
    };
  }

  showRows(rows: readonly TransactionEntity[]) {
    const prevRows = this._shownRows;
    this._shownRows = rows;
    void this.onRows(rows, prevRows, this._isRowsQueryFiltered);
  }

  // Shows a new snapshot of the rows. `prevRows` is null on a query's first
  // load.
  onRows = async (
    rows: readonly TransactionEntity[],
    prevRows: readonly TransactionEntity[] | null,
    isFiltered: boolean,
  ) => {
    const data = ungroupTransactions([...rows]);
    const firstLoad = prevRows == null;

    if (firstLoad) {
      this.table.current?.setRowAnimation(false);

      if (isFiltered) {
        this.props.splitsExpandedDispatch({
          type: 'set-mode',
          mode: 'collapse',
        });
      } else {
        this.props.splitsExpandedDispatch({
          type: 'set-mode',
          mode: this.props.expandSplits ? 'expand' : 'collapse',
        });
      }
    }

    // Both aggregates are independent of each other and of `data`, so
    // run them together rather than serially. `filteredAmount` is only
    // rendered behind `isFiltered`, so skip that round trip entirely
    // when nothing will read it.
    const pendingBalanceTotal = this._pendingBalanceTotal;
    this._pendingBalanceTotal = null;
    const [balances, filteredAmount] = await Promise.all([
      this.state.showBalances
        ? this.calculateBalances(data, pendingBalanceTotal ?? undefined)
        : null,
      isFiltered ? this.getFilteredAmount() : null,
    ]);
    // Newer rows were shown while this waited: they win
    if (this._shownRows !== rows) {
      return;
    }
    this.setState(
      {
        transactions: data,
        transactionsFiltered: isFiltered,
        loading: false,
        workingHard: false,
        balances,
        filteredAmount,
      },
      () => {
        if (firstLoad) {
          this.table.current?.scrollToTop();
        }

        setTimeout(() => {
          this.table.current?.setRowAnimation(true);
        }, 0);
      },
    );
  };

  // Reads every row shown so far plus one more page, as one snapshot
  loadMoreRows = () => {
    if (this.rowsQuery == null || !this._hasMoreRows) {
      return;
    }
    this.rowsLimit += TRANSACTIONS_PAGE_COUNT;
    this.watchRows();
  };

  // Brings a transaction into view and points it out, reading the account
  // up to it if it's past the rows read so far. Leaves the account at the
  // top when the rows query doesn't have it, e.g. when filtered out, or when
  // it's hidden, like a reconciled transaction while those are hidden.
  focusTransaction(id: TransactionEntity['id']) {
    const rowsQuery = this.rowsQuery;
    if (rowsQuery == null) {
      return;
    }
    // The rows come grouped, so a split's children are under its parent
    const { data } = runQuerySync<TransactionEntity[]>(
      rowsQuery.select(['id', 'reconciled']),
    );
    const index = (data ?? []).findIndex(
      row => row.id === id || row.subtransactions?.some(sub => sub.id === id),
    );
    if (index === -1) {
      return;
    }
    const row = data[index];
    const transaction =
      row.id === id ? row : row.subtransactions?.find(sub => sub.id === id);
    if (transaction?.reconciled && !this.state.showReconciled) {
      return;
    }

    if (index >= this.rowsLimit) {
      this.rowsLimit =
        Math.ceil((index + 1) / TRANSACTIONS_PAGE_COUNT) *
        TRANSACTIONS_PAGE_COUNT;
      this.watchRows();
    }
    if (row.id !== id) {
      this.props.splitsExpandedDispatch({ type: 'open-split', id: row.id });
    }
    // The table scrolls to it once its row is listed
    this.setState({ focusedTransactionId: id });
  }

  onFocusedTransactionShown = () => {
    this.setState({ focusedTransactionId: null });
  };

  onSearch = (value: string) => {
    this.stopRows?.();
    this.setState(
      { search: value, focusedTransactionId: null },
      this.onSearchDone,
    );
  };

  // Searching a large budget blocks the main thread (the backend runs on
  // it), so wait for a pause in typing rather than searching per keystroke
  onSearchDone = debounce(() => this.applySearch(), 300);

  applySearch = () => {
    if (this.state.search === '') {
      this.updateQuery(
        this.currentQuery,
        this.state.filterConditions.length > 0,
      );
    } else {
      this.updateQuery(
        queries.transactionsSearch(
          this.currentQuery,
          this.state.search,
          this.props.dateFormat,
          {
            payees: this.props.payees,
            categories: this.props.categoryGroups.flatMap(
              group => group.categories ?? [],
            ),
            accounts: this.props.accounts,
            currencySymbol: this.props.currencySymbol,
          },
        ),
        true,
      );
    }
  };

  onImport = async () => {
    const accountId = this.props.accountId;
    const account = this.props.accounts.find(acct => acct.id === accountId);

    if (account) {
      const res = await window.Actual.openFileDialog({
        filters: [
          {
            name: 'Financial files',
            extensions: ['qif', 'ofx', 'qfx', 'csv', 'tsv', 'xml'],
          },
        ],
      });

      if (res) {
        if (accountId && res?.length > 0) {
          this.props.dispatch(
            pushModal({
              modal: {
                name: 'import-transactions',
                options: {
                  accountId,
                  filename: res[0],
                  onImported: (result: ImportResult) => {
                    if (result.added.length > 0 || result.matched.length > 0) {
                      this.fetchTransactions();
                    }
                    this.notifyImported(result);
                  },
                },
              },
            }),
          );
        }
      }
    }
  };

  onExport = async (accountName: string) => {
    const exportedTransactions = await send('transactions-export-query', {
      query: this.currentQuery.serialize(),
    });
    const normalizedName =
      accountName && accountName.replace(/[()]/g, '').replace(/\s+/g, '-');
    const filename = `${normalizedName || 'transactions'}.csv`;

    void window.Actual.saveFile(
      exportedTransactions,
      filename,
      'Export transactions',
    );
  };

  // The edit itself reaches the rows when it's saved: saving runs on this
  // thread, and the rows are read again in the microtask after it, before
  // the screen draws.
  onTransactionsChange = (updatedTransaction: TransactionEntity) => {
    this.props.dispatch(updateNewTransactions({ id: updatedTransaction.id }));
  };

  canCalculateBalance = () => {
    const accountId = this.props.accountId;
    const account = this.props.accounts.find(
      account => account.id === accountId,
    );

    if (!account) return false;
    if (this.state.search !== '') return false;
    if (this.state.filterConditions.length > 0) return false;
    if (this.state.sort === null) {
      return true;
    } else {
      return (
        this.state.sort.field === 'date' && this.state.sort.ascDesc === 'desc'
      );
    }
  };

  getBalanceTotal = async (): Promise<number | null> => {
    const { accountId } = this.props;
    if (accountId == null || !this.canCalculateBalance() || !this.rowsQuery) {
      return null;
    }

    return readAccountBalance(accountId);
  };

  // Running balances for the loaded rows only. Computing them for every row
  // in the account cost a window query over all of them, plus formatting
  // each one to size the balance column.
  async calculateBalances(
    transactions: TransactionEntity[],
    pendingTotal: Promise<number | null> = this.getBalanceTotal(),
  ) {
    const total = await pendingTotal;
    return total == null
      ? null
      : calculateRunningBalancesFromTotal(transactions, total);
  }

  onRunRules = async (ids: string[]) => {
    try {
      this.setState({ workingHard: true });
      // Bulk fetch transactions
      const transactions = this.state.transactions.filter(trans =>
        ids.includes(trans.id),
      );
      const changedTransactions: TransactionEntity[] = [];

      for (const transaction of transactions) {
        const res: TransactionEntity | null = await send('rules-run', {
          transaction,
        });
        if (res) {
          changedTransactions.push(...ungroupTransaction(res));
        }
      }

      // If we have changed transactions, update them in the database
      if (changedTransactions.length > 0) {
        await send('transactions-batch-update', {
          updated: changedTransactions,
        });
      }

      // Fetch updated transactions once at the end
      this.fetchTransactions();
    } catch (error) {
      console.error('Error applying rules:', error);
      this.props.dispatch(
        addNotification({
          notification: {
            type: 'error',
            message: 'Failed to apply rules to transactions',
          },
        }),
      );
    } finally {
      this.setState({ workingHard: false });
    }
  };

  onCloseAddTransaction = () => {
    this.setState({ isAdding: false });
  };

  onAddTransaction = () => {
    this.setState({ isAdding: true });
  };

  onMenuSelect = async (
    item:
      | 'close'
      | 'reopen'
      | 'export'
      | 'remove-sorting'
      | 'toggle-reconciled'
      | 'manage-columns'
      | 'account-details',
  ) => {
    const accountId = this.props.accountId!;
    const account = this.props.accounts.find(
      account => account.id === accountId,
    )!;

    switch (item) {
      case 'close':
        void this.props.dispatch(openAccountCloseModal({ accountId }));
        break;
      case 'account-details':
        this.props.dispatch(
          pushModal({
            modal: { name: 'account-details', options: { accountId } },
          }),
        );
        break;
      case 'reopen':
        this.props.onReopenAccount(accountId);
        break;
      case 'export':
        const accountName = this.getAccountTitle(account, accountId);
        void this.onExport(accountName);
        break;
      case 'remove-sorting': {
        this.setState({ sort: null }, () => {
          const filterConditions = this.state.filterConditions;
          if (filterConditions.length > 0) {
            this.applyFilters([...filterConditions]);
          } else {
            this.fetchTransactions();
          }
          if (this.state.search !== '') {
            this.onSearch(this.state.search);
          }
        });
        break;
      }
      case 'toggle-reconciled': {
        // Re-run the current query, search included, with the new setting
        const showReconciled = !this.state.showReconciled;
        this.props.setShowReconciled(showReconciled);
        this.setState({ showReconciled }, this.applySearch);
        break;
      }
      case 'manage-columns':
        this.onManageColumns();
        break;
      default:
    }
  };

  showAccountColumn = () => {
    const accountId = this.props.accountId;
    return !accountId || SPECIAL_VIEW_IDS.includes(accountId);
  };

  onManageColumns = () => {
    const columns = this.props.transactionColumns
      .filter(
        column =>
          (column.id !== 'account' || this.showAccountColumn()) &&
          (column.id !== 'balance' || this.canCalculateBalance()),
      )
      .map(column => {
        // Balance and cleared visibility can be temporarily overridden in
        // component state (e.g. while reconciling) and may still come from
        // the old per-account prefs, so state is the source of truth here.
        if (column.id === 'balance') {
          return { ...column, hidden: !this.state.showBalances };
        }
        if (column.id === 'cleared') {
          // During reconciliation the cleared column is temporarily forced
          // visible, so show the user's underlying preference instead
          const showCleared = this.state.isReconciling
            ? this.state.prevShowCleared
            : this.state.showCleared;
          return { ...column, hidden: !showCleared };
        }
        // Group visibility may come from the legacy pref fallback rather
        // than the saved config, so the resolved prop is the source of truth
        if (column.id === 'group') {
          return { ...column, hidden: !this.props.showGroup };
        }
        return column;
      });

    this.props.dispatch(
      pushModal({
        modal: {
          name: 'transaction-table-columns',
          options: {
            columns,
            onSave: this.onSaveColumns,
          },
        },
      }),
    );
  };

  onSaveColumns = (columns: TransactionTableColumn[], applyToAll: boolean) => {
    // Columns that aren't managed in the current view (e.g. the account
    // column on a single-account page) keep their previous position and
    // visibility so a save here doesn't clobber them.
    const merged = [...columns];
    this.props.transactionColumns.forEach((column, index) => {
      if (!merged.some(c => c.id === column.id)) {
        merged.splice(Math.min(index, merged.length), 0, column);
      }
    });

    this.props.saveColumns(merged, applyToAll);

    // Toggling the balance column changes which queries run, so mirror the
    // change into component state and refetch when needed.
    const balance = columns.find(column => column.id === 'balance');
    const isBalanceVisible = balance && !balance.hidden;
    if (balance && isBalanceVisible !== !!this.state.showBalances) {
      if (!isBalanceVisible) {
        this.setState({ showBalances: false, balances: null });
      } else {
        this.setState(
          {
            transactions: [],
            filterConditions: [],
            search: '',
            sort: null,
            showBalances: true,
          },
          () => {
            this.fetchTransactions();
          },
        );
      }
    }

    const cleared = columns.find(column => column.id === 'cleared');
    const isClearedVisible = cleared && !cleared.hidden;
    if (cleared && isClearedVisible !== !!this.state.showCleared) {
      // Also update prevShowCleared so finishing a reconciliation restores
      // the visibility chosen here, not the stale pre-reconcile value
      this.setState({
        showCleared: isClearedVisible,
        prevShowCleared: isClearedVisible,
      });
    }
  };

  getAccountTitle(account?: AccountEntity, id?: string) {
    const { filterName } = this.props.location.state || {};

    if (filterName) {
      return filterName;
    }

    if (!account) {
      if (this.props.accountGroupView) {
        return this.props.accountGroupView.name ?? 'Account group';
      }
      if (id === 'onbudget') {
        return 'On Budget Accounts';
      } else if (id === 'offbudget') {
        return 'Off Budget Accounts';
      } else if (id === 'uncategorized') {
        return 'Uncategorized';
      } else if (!id) {
        return 'All Accounts';
      }
      return null;
    }

    return account.name;
  }

  getBalanceQuery(id?: string) {
    return {
      name: `balance-query-${id}`,
      // Sum split parents rather than their children, like the sidebar
      // balance, so an unfinished split doesn't make the two disagree.
      query: this.makeRootTransactionsQuery()
        .options({ splits: 'none' })
        .calculate({ $sum: '$amount' }),
    } as const;
  }

  getFilteredAmount = async () => {
    if (!this.rowsQuery) {
      return 0;
    }

    const { data: amount } = await aqlQuery(
      this.rowsQuery.calculate({ $sum: '$amount' }),
    );
    return amount;
  };

  isNew = (id: TransactionEntity['id']) => {
    return this.props.newTransactions.includes(id);
  };

  isMatched = (id: TransactionEntity['id']) => {
    return this.props.matchedTransactions.includes(id);
  };

  onCreatePayee = async (name: string) => {
    const trimmed = name.trim();
    if (trimmed !== '') {
      return await this.props.onCreatePayee(name);
    }
    return null;
  };

  lockTransactions = async (date: string) => {
    const { accountId } = this.props;
    if (!accountId) {
      return;
    }

    // No `workingHard` here: the reconciliation banner's own button shows the
    // loading state for this action.
    const lockedIds = await reconciliation.lockTransactions(accountId, date);
    this.props.dispatch(removeNewTransactions({ ids: lockedIds }));
    await this.refetchTransactions();
  };

  onReconcile = () => {
    this.setState(({ isReconciling, showCleared }) =>
      // A second press must not overwrite the saved column visibility with
      // the one reconciling forced on
      isReconciling
        ? null
        : {
            isReconciling: true,
            showCleared: true,
            prevShowCleared: showCleared,
          },
    );
  };

  onDoneReconciling = async (reconcileAmount: number, date: string) => {
    const { accountId } = this.props;
    const account = this.props.accounts.find(
      account => account.id === accountId,
    );
    if (!account) {
      throw new Error(`Account with ID ${accountId} not found.`);
    }

    const isLocked = await reconciliation.finishReconciliation(
      account.id,
      reconcileAmount,
      date,
      () => this.lockTransactions(date),
    );
    // The balance moved since the panel showed a match (e.g. a sync landed);
    // stay open so the panel's live difference shows what's off
    if (!isLocked) {
      return;
    }

    const lastReconciled = parseISO(date).getTime().toString();
    void this.props.onUpdateAccount({
      ...account,
      last_reconciled: lastReconciled,
    });

    forgetReconcileDraft(account.id);
    this.setState(state => ({
      isReconciling: false,
      showCleared: state.prevShowCleared,
    }));
  };

  onCancelReconciling = () => {
    if (this.props.accountId) {
      forgetReconcileDraft(this.props.accountId);
    }
    this.setState(state => ({
      isReconciling: false,
      showCleared: state.prevShowCleared,
    }));
  };

  onCreateReconciliationTransaction = async (diff: number, date: string) => {
    const { accountId } = this.props;
    if (!accountId) {
      return;
    }

    await reconciliation.createReconciliationTransaction(
      accountId,
      diff,
      date,
      // Optimistic UI: update the transaction list before sending the data to the database
      reconciliationTransactions =>
        this.setState(state => ({
          transactions: [...reconciliationTransactions, ...state.transactions],
        })),
    );
    await this.refetchTransactions();
  };

  // Says what an import did, with a way to see just those transactions
  notifyImported = ({ added, matched }: ImportResult) => {
    const imported = [...added, ...matched];
    this.props.dispatch(
      addNotification({
        notification: {
          type: 'message',
          message: importSummary(added.length, matched.length),
          button:
            imported.length > 0
              ? {
                  title: 'Show transactions',
                  action: () =>
                    void this.onApplyFilter({
                      customName: 'Imported transactions',
                      queryFilter: { id: { $oneof: imported } },
                    }),
                }
              : undefined,
        },
      }),
    );
  };

  onShowTransactions = async (ids: string[]) => {
    void this.onApplyFilter({
      customName: 'Selected transactions',
      queryFilter: { id: { $oneof: ids } },
    });
  };

  onBatchEdit = (name: keyof TransactionEntity, ids: string[]) => {
    void this.props.onBatchEdit({
      name,
      ids,
      onSuccess: updatedIds => {
        void this.refetchTransactions();

        if (this.table.current) {
          this.table.current.edit(updatedIds[0], 'select', false);
        }
      },
    });
  };

  onBatchDuplicate = (ids: string[]) => {
    void this.props.onBatchDuplicate({
      ids,
      onSuccess: this.refetchTransactions,
    });
  };

  onBatchDelete = (ids: string[]) => {
    void this.props.onBatchDelete({ ids, onSuccess: this.refetchTransactions });
  };

  onMakeAsSplitTransaction = async (ids: string[]) => {
    this.setState({ workingHard: true });

    const { data } = await aqlQuery(
      q('transactions')
        .filter({ id: { $oneof: ids } })
        .select('*')
        .options({ splits: 'none' }),
    );

    const transactions: TransactionEntity[] = data;

    if (!transactions || transactions.length === 0) {
      return;
    }

    const [firstTransaction] = transactions;
    const parentTransaction = {
      id: uuidv4(),
      is_parent: true,
      cleared: transactions.every(t => !!t.cleared),
      date: firstTransaction.date,
      account: firstTransaction.account,
      amount: transactions
        .map(t => t.amount)
        .reduce((total, amount) => total + amount, 0),
    };
    const childTransactions = transactions.map(t =>
      makeChild(parentTransaction, t),
    );

    await send('transactions-batch-update', {
      added: [parentTransaction],
      updated: childTransactions,
    });

    void this.refetchTransactions();
  };

  onMakeAsNonSplitTransactions = async (ids: string[]) => {
    this.setState({ workingHard: true });

    const { data } = await aqlQuery(
      q('transactions')
        .filter({ id: { $oneof: ids } })
        .select('*')
        .options({ splits: 'grouped' }),
    );

    const groupedTransactions: TransactionEntity[] = data;

    let changes: {
      updated: TransactionEntity[];
      deleted: TransactionEntity[];
    } = {
      updated: [],
      deleted: [],
    };

    const groupedTransactionsToUpdate = groupedTransactions.filter(
      t => t.is_parent,
    );

    for (const groupedTransaction of groupedTransactionsToUpdate) {
      const transactions = ungroupTransaction(groupedTransaction);
      const [parentTransaction, ...childTransactions] = transactions;

      if (ids.includes(parentTransaction.id)) {
        // Unsplit all child transactions.
        const diff = makeAsNonChildTransactions(
          childTransactions,
          transactions,
        );

        changes = {
          updated: [...changes.updated, ...diff.updated],
          deleted: [...changes.deleted, ...diff.deleted],
        };

        // Already processed the child transactions above, no need to process them below.
        continue;
      }

      // Unsplit selected child transactions.

      const selectedChildTransactions = childTransactions.filter(t =>
        ids.includes(t.id),
      );

      if (selectedChildTransactions.length === 0) {
        continue;
      }

      const diff = makeAsNonChildTransactions(
        selectedChildTransactions,
        transactions,
      );

      changes = {
        updated: [...changes.updated, ...diff.updated],
        deleted: [...changes.deleted, ...diff.deleted],
      };
    }

    await send('transactions-batch-update', changes);

    void this.refetchTransactions();

    const transactionsToSelect = changes.updated.map(t => t.id);
    this.dispatchSelected?.({
      type: 'select-all',
      ids: transactionsToSelect,
    });
  };

  onMergeTransactions = async (ids: string[]) => {
    const keptId = await send(
      'transactions-merge',
      ids.map(id => ({ id })),
    );
    await this.refetchTransactions();
    this.dispatchSelected?.({
      type: 'select-all',
      ids: [keptId],
    });
  };

  checkForReconciledTransactions = async (
    ids: string[],
    confirmReason: ConfirmTransactionEditReason,
    onConfirm: (ids: string[]) => void,
  ) => {
    const { data } = await aqlQuery(
      q('transactions')
        .filter({ id: { $oneof: ids }, reconciled: true })
        .select('*')
        .options({ splits: 'grouped' }),
    );
    const transactions = ungroupTransactions(data);
    if (transactions.length > 0) {
      this.props.dispatch(
        pushModal({
          modal: {
            name: 'confirm-transaction-edit',
            options: {
              onConfirm: () => {
                onConfirm(ids);
              },
              confirmReason,
            },
          },
        }),
      );
    } else {
      onConfirm(ids);
    }
  };

  onCreateRule = async (ids: string[]) => {
    const { data } = await aqlQuery(
      q('transactions')
        .filter({ id: { $oneof: ids } })
        .select('*')
        .options({ splits: 'grouped' }),
    );

    const transactions = ungroupTransactions(data);
    const ruleTransaction = transactions[0];
    const childTransactions = transactions.filter(
      t => t.parent_id === ruleTransaction.id,
    );

    const payeeCondition = ruleTransaction.imported_payee
      ? ({
          field: 'imported_payee',
          op: 'is',
          value: ruleTransaction.imported_payee,
          type: 'string',
        } satisfies RuleConditionEntity)
      : ({
          field: 'payee',
          op: 'is',
          value: ruleTransaction.payee!,
          type: 'id',
        } satisfies RuleConditionEntity);
    const amountCondition = {
      field: 'amount',
      op: 'isapprox',
      value: ruleTransaction.amount,
      type: 'number',
    } satisfies RuleConditionEntity;

    const rule = {
      stage: null,
      conditionsOp: 'and',
      conditions: [payeeCondition, amountCondition],
      actions: [
        ...(childTransactions.length === 0
          ? [
              {
                op: 'set',
                field: 'category',
                value: ruleTransaction.category,
                type: 'id',
                options: {
                  splitIndex: 0,
                },
              } satisfies RuleActionEntity,
            ]
          : []),
        ...childTransactions.flatMap((sub, index) => [
          {
            op: 'set-split-amount',
            value: sub.amount,
            options: {
              splitIndex: index + 1,
              method: 'fixed-amount',
            },
          } satisfies RuleActionEntity,
          {
            op: 'set',
            field: 'category',
            value: sub.category,
            type: 'id',
            options: {
              splitIndex: index + 1,
            },
          } satisfies RuleActionEntity,
        ]),
      ],
    } satisfies NewRuleEntity;

    this.props.dispatch(
      pushModal({ modal: { name: 'edit-rule', options: { rule } } }),
    );
  };

  onSetTransfer = async (ids: string[]) => {
    this.setState({ workingHard: true });
    await this.props.onSetTransfer(
      ids,
      this.props.payees,
      this.refetchTransactions,
    );
  };

  onConditionsOpChange = (value: 'and' | 'or') => {
    this.setState(state => ({
      filterConditionsOp: value,
      filterId: { ...state.filterId, status: 'changed' } as SavedFilter,
    }));
    this.applyFilters([...this.state.filterConditions], value);
    if (this.state.search !== '') {
      this.onSearch(this.state.search);
    }
  };

  onReloadSavedFilter = (savedFilter: SavedFilter, item?: string) => {
    if (item === 'reload') {
      const [savedFilter] = this.props.savedFilters.filter(
        f => f.id === this.state.filterId?.id,
      );
      this.setState({ filterConditionsOp: savedFilter.conditionsOp ?? 'and' });
      this.applyFilters(
        [...savedFilter.conditions],
        savedFilter.conditionsOp ?? 'and',
      );
    } else {
      if (savedFilter.status) {
        this.setState({
          filterConditionsOp: savedFilter.conditionsOp ?? 'and',
        });
        this.applyFilters(
          [...(savedFilter.conditions ?? [])],
          savedFilter.conditionsOp ?? 'and',
        );
      }
    }
    this.setState(state => ({
      filterId: { ...state.filterId, ...savedFilter },
    }));
  };

  onClearFilters = () => {
    this.setState({ filterConditionsOp: 'and' });
    this.setState({ filterId: undefined });
    this.applyFilters([]);
    if (this.state.search !== '') {
      this.onSearch(this.state.search);
    }
  };

  // The filters the user added: a group's register keeps its own two
  userFilterConditions() {
    const { accountGroupView } = this.props;
    if (!accountGroupView) {
      return this.state.filterConditions;
    }
    const groupConditions = accountGroupConditions(
      accountGroupView.id,
      accountGroupView.side,
    );
    return this.state.filterConditions.filter(
      condition => !groupConditions.some(group => isEqual(group, condition)),
    );
  }

  onClearSearchAndFilters = () => {
    const { accountGroupView } = this.props;
    if (this.state.search !== '') {
      this.onSearch('');
    }
    if (this.userFilterConditions().length > 0) {
      this.setState({ filterConditionsOp: 'and', filterId: undefined });
      this.applyFilters(
        accountGroupView
          ? accountGroupConditions(accountGroupView.id, accountGroupView.side)
          : [],
        'and',
      );
    }
  };

  onUpdateFilter = (
    oldCondition: RuleConditionEntity,
    updatedCondition: RuleConditionEntity,
  ) => {
    this.applyFilters(
      this.state.filterConditions.map(c =>
        c === oldCondition ? updatedCondition : c,
      ),
    );
    this.setState(state => ({
      filterId: {
        ...state.filterId,
        status: state.filterId && 'changed',
      } as SavedFilter,
    }));
    if (this.state.search !== '') {
      this.onSearch(this.state.search);
    }
  };

  onDeleteFilter = (condition: RuleConditionEntity) => {
    this.applyFilters(this.state.filterConditions.filter(c => c !== condition));
    if (this.state.filterConditions.length === 1) {
      this.setState({ filterId: undefined, filterConditionsOp: 'and' });
    } else {
      this.setState(state => ({
        filterId: {
          ...state.filterId,
          status: state.filterId && 'changed',
        } as SavedFilter,
      }));
    }
    if (this.state.search !== '') {
      this.onSearch(this.state.search);
    }
  };

  // Narrows the register to the uncleared transactions that should have
  // cleared by the last reconciliation, as ordinary editable filters
  onShowUnclearedBeforeReconciliation = (throughDate: string) => {
    const conditions: RuleConditionEntity[] = [
      { field: 'cleared', op: 'is', value: false, type: 'boolean' },
      { field: 'date', op: 'lte', value: throughDate, type: 'date' },
    ];
    const existing = this.state.filterConditions;
    const added = conditions.filter(c => !existing.some(e => isEqual(e, c)));
    if (added.length > 0) {
      this.setState(state => ({
        filterId: {
          ...state.filterId,
          status: state.filterId && 'changed',
        } as SavedFilter,
      }));
      this.applyFilters([...existing, ...added]);
    }
  };

  onApplyFilter = async (conditionOrSavedFilter: ConditionEntity) => {
    let filterConditions = this.state.filterConditions;

    if (
      'customName' in conditionOrSavedFilter &&
      conditionOrSavedFilter.customName
    ) {
      filterConditions = filterConditions.filter(
        c =>
          !isTransactionFilterEntity(c) &&
          c.customName !== conditionOrSavedFilter.customName,
      );
    }

    if (isTransactionFilterEntity(conditionOrSavedFilter)) {
      // A saved filter was passed in.
      const savedFilter = conditionOrSavedFilter;
      this.setState({
        filterId: { ...savedFilter, status: 'saved' },
      });
      this.setState({ filterConditionsOp: savedFilter.conditionsOp });
      this.applyFilters(
        [...savedFilter.conditions],
        savedFilter.conditionsOp ?? 'and',
      );
    } else {
      // A condition was passed in.
      const condition = conditionOrSavedFilter;
      const isDuplicate = filterConditions.some(c => isEqual(c, condition));

      if (isDuplicate) {
        return;
      }

      this.setState(state => ({
        filterId: {
          ...state.filterId,
          status: state.filterId && 'changed',
        } as SavedFilter,
      }));
      this.applyFilters([...filterConditions, condition]);
    }

    if (this.state.search !== '') {
      this.onSearch(this.state.search);
    }
  };

  onScheduleAction = async (
    name: 'skip' | 'post-transaction' | 'post-transaction-today' | 'complete',
    ids: TransactionEntity['id'][],
  ) => {
    const scheduleIds = ids.map(id => id.split('/')[1]);

    switch (name) {
      case 'post-transaction':
        for (const id of scheduleIds) {
          await send('schedule/post-transaction', { id });
        }
        void this.refetchTransactions();
        break;
      case 'post-transaction-today':
        for (const id of scheduleIds) {
          await send('schedule/post-transaction', { id, today: true });
        }
        void this.refetchTransactions();
        break;
      case 'skip':
        for (const id of scheduleIds) {
          await send('schedule/skip-next-date', { id });
        }
        break;
      case 'complete':
        for (const id of scheduleIds) {
          await send('schedule/update', { schedule: { id, completed: true } });
        }
        break;
      default:
    }
  };

  // `conditionsOp` defaults to the screen's; a caller that changes it in
  // the same update passes the new one, since the state hasn't committed
  applyFilters = (
    conditions: ConditionEntity[],
    conditionsOp = this.state.filterConditionsOp,
  ) => {
    if (conditions.length > 0) {
      this.currentQuery = this.makeFilteredQuery(conditions, conditionsOp);

      this.setState(
        {
          filterConditions: conditions,
        },
        () => {
          this.updateQuery(this.currentQuery, true);
        },
      );
    } else {
      this.setState(
        {
          transactions: [],
          filterConditions: conditions,
        },
        () => {
          this.fetchTransactions();
        },
      );
    }

    if (this.state.sort !== null) {
      this.applySort();
    }
  };

  // The root query narrowed to `conditions`, combined by `conditionsOp`
  makeFilteredQuery(
    conditions: ConditionEntity[],
    conditionsOp: 'and' | 'or',
  ): Query {
    return this.rootQuery.filter({
      [conditionsOp === 'or' ? '$or' : '$and']:
        makeTransactionFilters(conditions),
    });
  }

  applySort = (
    field?: string,
    ascDesc?: 'asc' | 'desc',
    prevField?: string,
    prevAscDesc?: 'asc' | 'desc',
  ) => {
    const filterConditions = this.state.filterConditions;
    const isFiltered = filterConditions.length > 0;
    const sortField = getField(!field ? this.state.sort?.field : field);
    const sortAscDesc = !ascDesc ? this.state.sort?.ascDesc : ascDesc;
    const sortPrevField = getField(
      !prevField ? this.state.sort?.prevField : prevField,
    );
    const sortPrevAscDesc = !prevField
      ? this.state.sort?.prevAscDesc
      : prevAscDesc;

    const sortCurrentQuery = function (
      that: AccountInternal,
      sortField: string,
      sortAscDesc?: 'asc' | 'desc',
    ) {
      if (sortField === 'cleared') {
        that.currentQuery = that.currentQuery.orderBy({
          reconciled: sortAscDesc,
        });
      }

      that.currentQuery = that.currentQuery.orderBy({
        [sortField]: sortAscDesc,
      });
    };

    const sortRootQuery = function (
      that: AccountInternal,
      sortField: string,
      sortAscDesc?: 'asc' | 'desc',
    ) {
      if (sortField === 'cleared') {
        that.currentQuery = that.rootQuery.orderBy({
          reconciled: sortAscDesc,
        });
        that.currentQuery = that.currentQuery.orderBy({
          cleared: sortAscDesc,
        });
      } else {
        that.currentQuery = that.rootQuery.orderBy({
          [sortField]: sortAscDesc,
        });
      }
    };

    // sort by previously used sort field, if any
    const maybeSortByPreviousField = function (
      that: AccountInternal,
      sortPrevField: string,
      sortPrevAscDesc?: 'asc' | 'desc',
    ) {
      if (!sortPrevField) {
        return;
      }

      if (sortPrevField === 'cleared') {
        that.currentQuery = that.currentQuery.orderBy({
          reconciled: sortPrevAscDesc,
        });
      }

      that.currentQuery = that.currentQuery.orderBy({
        [sortPrevField]: sortPrevAscDesc,
      });
    };

    switch (true) {
      // called by applyFilters to sort an already filtered result
      case !field:
        sortCurrentQuery(this, sortField, sortAscDesc);
        break;

      // called directly from UI by sorting a column.
      // active filters need to be applied before sorting
      case isFiltered:
        this.currentQuery = this.makeFilteredQuery(
          filterConditions,
          this.state.filterConditionsOp,
        );
        sortCurrentQuery(this, sortField, sortAscDesc);
        break;

      // called directly from UI by sorting a column.
      // no active filters, start a new root query.
      case !isFiltered:
        sortRootQuery(this, sortField, sortAscDesc);
        break;

      default:
    }

    maybeSortByPreviousField(this, sortPrevField, sortPrevAscDesc);

    // Always add sort_order as a final tiebreaker to maintain stable ordering
    // when transactions have the same values in the sorted column(s)
    this.currentQuery = this.currentQuery.orderBy({ sort_order: sortAscDesc });

    this.updateQuery(this.currentQuery, isFiltered);
  };

  onSort = (headerClicked: string, ascDesc: 'asc' | 'desc') => {
    let prevField: string | undefined;
    let prevAscDesc: 'asc' | 'desc' | undefined;
    // Query once the new sort is in state: whether running balances can be
    // shown, and so whether hidden reconciled transactions are loaded,
    // depends on it.
    const sortAndSearch = () => {
      this.applySort(headerClicked, ascDesc, prevField, prevAscDesc);
      // Search the sorted query now: waiting out the typing debounce would
      // show the unsearched rows in the meantime
      if (this.state.search !== '') {
        this.onSearchDone.cancel();
        this.applySearch();
      }
    };
    //if staying on same column but switching asc/desc
    //then keep prev the same
    if (headerClicked === this.state.sort?.field) {
      prevField = this.state.sort.prevField;
      prevAscDesc = this.state.sort.prevAscDesc;
      this.setState(
        state => ({
          sort: {
            ...state.sort,
            field: headerClicked,
            ascDesc,
          },
        }),
        sortAndSearch,
      );
    } else {
      //if switching to new column then capture state
      //of current sort column as prev
      prevField = this.state.sort?.field;
      prevAscDesc = this.state.sort?.ascDesc;
      this.setState(
        state => ({
          sort: {
            field: headerClicked,
            ascDesc,
            prevField: state.sort?.field,
            prevAscDesc: state.sort?.ascDesc,
          },
        }),
        sortAndSearch,
      );
    }
  };

  render() {
    const {
      accounts,
      categoryGroups,
      payees,
      dateFormat,
      hideFraction,
      accountId,
      categoryId,
    } = this.props;
    const {
      transactions,
      loading,
      workingHard,
      filterId,
      isReconciling,
      transactionsFiltered,
      showBalances,
      balances,
      showCleared,
      showReconciled,
      filteredAmount,
    } = this.state;

    const account = accounts.find(account => account.id === accountId);
    const accountName = this.getAccountTitle(account, accountId);

    if (!accountName && !loading) {
      // This is probably an account that was deleted, so redirect to
      // all accounts
      return <Navigate to="/accounts" replace />;
    }

    const category = categoryGroups
      .flatMap(g => g.categories)
      .find(category => category?.id === categoryId);

    const showEmptyMessage = !loading && !accountId && accounts.length === 0;

    const isNameEditable = accountId
      ? accountId !== 'onbudget' &&
        accountId !== 'offbudget' &&
        accountId !== 'uncategorized'
      : false;

    const balanceQuery = this.getBalanceQuery(accountId);

    return (
      <AllTransactions
        account={account}
        transactions={transactions}
        balances={balances}
        showBalances={showBalances}
        filtered={transactionsFiltered}
      >
        {(allTransactions, allBalances) => (
          <SelectedProviderWithItems
            name="transactions"
            // When reconciled transactions are hidden they are still
            // loaded (e.g. to calculate running balances), but they must
            // not be selectable. Mirror the filtering the transaction
            // table applies when rendering so that range selection
            // (shift+click) only covers visible transactions.
            items={
              showReconciled
                ? allTransactions
                : allTransactions.filter(t => !t.reconciled)
            }
            fetchAllIds={this.fetchAllIds}
            registerDispatch={dispatch => (this.dispatchSelected = dispatch)}
          >
            <RegisterScroll tableRef={this.table} style={styles.page}>
              <AccountHeader
                tableRef={this.table}
                isNameEditable={isNameEditable ?? false}
                workingHard={workingHard ?? false}
                account={account}
                filterId={filterId}
                savedFilters={this.props.savedFilters}
                accountName={accountName}
                transactions={transactions}
                showReconciled={showReconciled ?? false}
                showEmptyMessage={showEmptyMessage ?? false}
                balanceQuery={balanceQuery}
                filteredAmount={filteredAmount}
                isFiltered={transactionsFiltered ?? false}
                rowsQuery={this.rowsQuery ?? null}
                isSorted={this.state.sort !== null}
                isReconciling={isReconciling}
                search={this.state.search}
                // @ts-expect-error fix me
                filterConditions={this.state.filterConditions}
                filterConditionsOp={this.state.filterConditionsOp}
                onSearch={this.onSearch}
                onShowTransactions={this.onShowTransactions}
                onMenuSelect={this.onMenuSelect}
                onAddTransaction={this.onAddTransaction}
                onReconcile={this.onReconcile}
                onShowUnclearedBeforeReconciliation={
                  this.onShowUnclearedBeforeReconciliation
                }
                onDoneReconciling={this.onDoneReconciling}
                onCancelReconciling={this.onCancelReconciling}
                onCreateReconciliationTransaction={
                  this.onCreateReconciliationTransaction
                }
                onImport={this.onImport}
                onBatchDelete={this.onBatchDelete}
                onBatchDuplicate={this.onBatchDuplicate}
                onRunRules={this.onRunRules}
                onBatchEdit={this.onBatchEdit}
                onCreateRule={this.onCreateRule}
                onUpdateFilter={this.onUpdateFilter}
                onClearFilters={this.onClearFilters}
                onReloadSavedFilter={this.onReloadSavedFilter}
                onConditionsOpChange={this.onConditionsOpChange}
                onDeleteFilter={this.onDeleteFilter}
                onApplyFilter={this.onApplyFilter}
                onScheduleAction={this.onScheduleAction}
                onSetTransfer={this.onSetTransfer}
                onMakeAsSplitTransaction={this.onMakeAsSplitTransaction}
                onMakeAsNonSplitTransactions={this.onMakeAsNonSplitTransactions}
                onMergeTransactions={this.onMergeTransactions}
              />

              <View style={{ flex: 1 }}>
                <TransactionList
                  headerContent={undefined}
                  // @ts-expect-error - fix me
                  tableRef={this.table}
                  account={account}
                  transactions={transactions}
                  allTransactions={allTransactions}
                  loadMoreTransactions={this.loadMoreRows}
                  accounts={accounts}
                  category={category}
                  categoryGroups={categoryGroups}
                  payees={payees}
                  balances={allBalances}
                  // Follow the setting rather than whether balances have
                  // loaded, so the column doesn't pop in after the rows.
                  showBalances={!!showBalances && this.canCalculateBalance()}
                  showReconciled={showReconciled}
                  showCleared={!!showCleared}
                  showGroup={this.props.showGroup}
                  showAccount={this.showAccountColumn()}
                  columnOrder={this.props.columnOrder}
                  allowReorder={
                    !!accountId &&
                    accountId !== 'offbudget' &&
                    accountId !== 'onbudget' &&
                    accountId !== 'uncategorized'
                  }
                  isAdding={this.state.isAdding}
                  isNew={this.isNew}
                  isMatched={this.isMatched}
                  isFiltered={transactionsFiltered}
                  dateFormat={dateFormat}
                  hideFraction={hideFraction}
                  renderEmpty={() =>
                    showEmptyMessage ? (
                      <AccountEmptyMessage
                        onAdd={() =>
                          this.props.dispatch(
                            replaceModal({
                              modal: { name: 'add-local-account' },
                            }),
                          )
                        }
                      />
                    ) : !loading ? (
                      <NoMatchingTransactions
                        hasSearch={this.state.search !== ''}
                        hasFilters={this.userFilterConditions().length > 0}
                        onClear={this.onClearSearchAndFilters}
                      />
                    ) : null
                  }
                  onSort={this.onSort}
                  sortField={this.state.sort?.field ?? ''}
                  ascDesc={this.state.sort?.ascDesc ?? 'asc'}
                  onChange={this.onTransactionsChange}
                  onBatchDelete={this.onBatchDelete}
                  onBatchDuplicate={this.onBatchDuplicate}
                  onCreateRule={this.onCreateRule}
                  onScheduleAction={this.onScheduleAction}
                  onMakeAsNonSplitTransactions={
                    this.onMakeAsNonSplitTransactions
                  }
                  onRefetch={this.refetchTransactions}
                  focusedTransactionId={this.state.focusedTransactionId}
                  onFocusedTransactionShown={this.onFocusedTransactionShown}
                  onCloseAddTransaction={this.onCloseAddTransaction}
                  onCreatePayee={this.onCreatePayee}
                  onApplyFilter={this.onApplyFilter}
                />
              </View>
            </RegisterScroll>
          </SelectedProviderWithItems>
        )}
      </AllTransactions>
    );
  }
}

type AccountHackProps = Omit<
  AccountInternalProps,
  | 'dispatch'
  | 'splitsExpandedDispatch'
  | 'onBatchEdit'
  | 'onBatchDuplicate'
  | 'onBatchDelete'
  | 'onSetTransfer'
>;

// Reads the screen's first page synchronously from the backend on this
// thread, so the screen mounts with it and draws complete on its first
// paint.
function loadAccountPreload({
  accounts,
  accountId,
  filterConditions,
  showBalances,
  showReconciled,
}: {
  accounts: AccountEntity[];
  accountId: AccountInternalProps['accountId'];
  filterConditions: ConditionEntity[];
  showBalances: boolean | undefined;
  showReconciled: boolean;
}): AccountPreload {
  const isFiltered = filterConditions.length > 0;
  const filters = isFiltered ? makeTransactionFilters(filterConditions) : null;
  // A screen always opens with its conditions combined by `and`.
  const rootQuery = filters
    ? queries.transactions(accountId).filter({ $and: filters })
    : queries.transactions(accountId);

  // The query `AccountInternal` issues on mount. With no search or sort
  // applied yet, `canCalculateBalance` comes down to the account existing
  // and the screen opening unfiltered.
  const canCalculateBalance =
    !isFiltered && accounts.some(account => account.id === accountId);
  const query = selectTransactionRows(rootQuery, {
    showReconciled,
    showBalances,
    canCalculateBalance,
  });

  // Mirror `getBalanceTotal` and `getFilteredAmount`, so the balance column
  // and the filtered total draw filled in too.
  // Read live, so the screen's own read of these rows finds them
  const rows = getLiveQuery<TransactionEntity[]>(
    query.limit(TRANSACTIONS_PAGE_COUNT),
  ).getSnapshot().data;
  const data = rows ?? [];
  const total =
    accountId != null && showBalances && canCalculateBalance
      ? readAccountBalance(accountId)
      : null;
  const filteredAmount = isFiltered
    ? runQuerySync<number>(query.calculate({ $sum: '$amount' })).data
    : null;
  const transactions = ungroupTransactions(data);

  return {
    rows,
    transactions,
    balances:
      total == null
        ? null
        : calculateRunningBalancesFromTotal(transactions, total),
    filteredAmount,
  };
}

// The balance of an account shown unfiltered, unsearched and in date order,
// so including every row: the cell the sidebar shows, which the server keeps
// current, rather than a sum over the account's rows on every open and edit
function readAccountBalance(accountId: string) {
  const { name, query } = bindings.accountBalance(accountId);
  return (
    getLiveCell<number | null>('account', name, query).getSnapshot().data ?? 0
  );
}

function AccountHack(props: AccountHackProps) {
  const { dispatch: splitsExpandedDispatch } = useSplitsExpanded();
  const dispatch = useDispatch();
  const { onBatchEdit, onBatchDuplicate, onBatchDelete, onSetTransfer } =
    useTransactionBatchActions();

  return (
    <AccountInternal
      dispatch={dispatch}
      splitsExpandedDispatch={splitsExpandedDispatch}
      onBatchEdit={onBatchEdit}
      onBatchDuplicate={onBatchDuplicate}
      onBatchDelete={onBatchDelete}
      onSetTransfer={onSetTransfer}
      {...props}
    />
  );
}

export function Account() {
  const params = useParams();
  const location = useLocation();

  // Accounts, payees, categories and notes are read synchronously, so the
  // screen draws them complete on its first render.
  const accounts = useAccounts();
  const payees = usePayees();
  const { grouped: categoryGroups } = useCategories();
  const newTransactions = useSelector(
    state => state.transactions.newTransactions,
  );
  const matchedTransactions = useSelector(
    state => state.transactions.matchedTransactions,
  );
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const currencySymbol = useFormat().currency.symbol;
  const [hideFraction] = useSyncedPref('hideFraction');
  const [expandSplits] = useLocalPref('expand-splits');
  const [hideReconciled, setHideReconciled] = useSyncedPref(
    `hide-reconciled-${params.id}`,
  );
  const {
    transactionColumns,
    columnOrder,
    showBalances,
    showCleared,
    showGroup,
    saveColumns,
  } = useTransactionTableColumns(params.id);

  const modalShowing = useSelector(state => state.modals.modalStack.length > 0);
  // `/accounts/group/:groupId/:side` opens all accounts filtered to one
  // group's accounts on one side of the budget.
  const navigate = useNavigate();
  const accountGroups = useAccountGroups();
  const groupSide = parseAccountGroupSide(params.side);
  const accountGroupView =
    params.groupId != null && groupSide != null
      ? {
          id: params.groupId,
          side: groupSide,
          name: accountGroups.find(group => group.id === params.groupId)?.name,
        }
      : undefined;
  // A register opened plainly (from the sidebar, say) comes back as it was
  // left this session. A link that asks for filters or a transaction gets
  // a fresh register instead.
  const [budgetId] = useMetadataPref('id');
  const viewKey = `${budgetId}:${location.pathname}`;
  // Every in-app navigation records `previousLocation`, so only the other
  // keys say what the link asked for
  const isPlainVisit = Object.keys(location.state ?? {}).every(
    key => key === 'previousLocation',
  );
  const [rememberedView] = useState(() =>
    isPlainVisit ? recallRegisterView(viewKey) : undefined,
  );
  const filterConditions: ConditionEntity[] =
    location?.state?.filterConditions ||
    rememberedView?.filterConditions ||
    (accountGroupView
      ? accountGroupConditions(accountGroupView.id, accountGroupView.side)
      : []);

  const savedFiters = useTransactionFilters();

  const schedulesQuery = useMemo(
    () => getSchedulesQuery(params.id),
    [params.id],
  );

  const reopenAccount = useReopenAccount();
  const onReopenAccount = (id: AccountEntity['id']) =>
    void reopenAccount({ id });

  // Settles once the change is applied, so the header can show the new name
  // until then. Failures are reported as a notification.
  const updateAccount = useUpdateAccount();
  const onUpdateAccount = (account: AccountEntity) =>
    updateAccount({ account });

  const createPayee = useCreatePayee();
  const onCreatePayee = async (name: PayeeEntity['name']) =>
    (await createPayee({ name })) ?? null;

  const showReconciled = String(hideReconciled) !== 'true';
  // Only the screen's first render reads it: `AccountInternal` takes it
  // when it mounts and runs its own live queries from then on.
  // A remembered search, sort or "or" filter changes the first query, so
  // the screen loads it rather than preload rows it would replace
  const [preload] = useState(() =>
    rememberedView &&
    (rememberedView.search !== '' ||
      rememberedView.sort !== null ||
      rememberedView.filterConditionsOp === 'or')
      ? null
      : loadAccountPreload({
          accounts,
          accountId: params.id,
          filterConditions,
          showBalances,
          showReconciled,
        }),
  );

  return (
    <ErrorBoundary FallbackComponent={FeatureErrorFallback}>
      <SchedulesProvider query={schedulesQuery}>
        <SplitsExpandedProvider
          // A filtered screen collapses splits on its first load; start it
          // that way so preloaded rows don't draw expanded first.
          initialMode={
            expandSplits && filterConditions.length === 0
              ? 'expand'
              : 'collapse'
          }
        >
          <AccountHack
            newTransactions={newTransactions}
            matchedTransactions={matchedTransactions}
            accounts={accounts}
            dateFormat={dateFormat}
            currencySymbol={currencySymbol}
            hideFraction={String(hideFraction) === 'true'}
            expandSplits={expandSplits}
            showBalances={showBalances}
            showCleared={showCleared}
            showReconciled={showReconciled}
            setShowReconciled={val => setHideReconciled(String(!val))}
            showGroup={showGroup}
            transactionColumns={transactionColumns}
            columnOrder={columnOrder}
            saveColumns={saveColumns}
            payees={payees}
            modalShowing={modalShowing}
            filterConditions={filterConditions}
            rememberedView={rememberedView}
            onRememberView={view => rememberRegisterView(viewKey, view)}
            accountGroupView={accountGroupView}
            onLeaveAccountGroup={conditions =>
              void navigate('/accounts', {
                replace: true,
                state: { filterConditions: conditions },
              })
            }
            categoryGroups={categoryGroups}
            accountId={params.id}
            categoryId={location?.state?.categoryId}
            location={location}
            savedFilters={savedFiters}
            onReopenAccount={onReopenAccount}
            onUpdateAccount={onUpdateAccount}
            onCreatePayee={onCreatePayee}
            preload={preload}
          />
        </SplitsExpandedProvider>
      </SchedulesProvider>
    </ErrorBoundary>
  );
}

type NoMatchingTransactionsProps = {
  hasSearch: boolean;
  hasFilters: boolean;
  onClear: () => void;
};

function NoMatchingTransactions({
  hasSearch,
  hasFilters,
  onClear,
}: NoMatchingTransactionsProps) {
  const clearText =
    hasSearch && hasFilters
      ? 'Clear search and filters'
      : hasSearch
        ? 'Clear search'
        : 'Clear filters';
  return (
    <View
      style={{
        color: theme.tableText,
        marginTop: 20,
        textAlign: 'center',
        alignItems: 'center',
        gap: 6,
      }}
    >
      <Text style={{ fontStyle: 'italic' }}>
        {hasSearch || hasFilters ? 'No transactions match' : 'No transactions'}
      </Text>
      {(hasSearch || hasFilters) && (
        <Link
          variant="text"
          onClick={onClear}
          style={{ color: theme.pageTextLink }}
        >
          {clearText}
        </Link>
      )}
    </View>
  );
}
