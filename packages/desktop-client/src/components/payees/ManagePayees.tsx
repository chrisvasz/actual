import { useCallback, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';

import { Button } from '@actual-app/components/button';
import { SvgExpandArrow, SvgSubtract } from '@actual-app/components/icons/v0';
import { SvgArrowDown, SvgArrowUp } from '@actual-app/components/icons/v1';
import { Popover } from '@actual-app/components/popover';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import { groupById } from '@actual-app/core/shared/util';
import type { Diff } from '@actual-app/core/shared/util';
import type { PayeeEntity } from '@actual-app/core/types/models';

import { EmptyMessage } from '#components/common/EmptyMessage';
import { Search } from '#components/common/Search';
import { Cell, SelectCell, TableHeader } from '#components/table';
import {
  SelectedProvider,
  useSelected,
  useSelectedDispatch,
  useSelectedItems,
} from '#hooks/useSelected';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { PayeeMenu } from './PayeeMenu';
import { PayeeTable } from './PayeeTable';
import {
  LAST_USED_WIDTH,
  RULES_WIDTH,
  TRANSACTIONS_WIDTH,
} from './PayeeTableRow';
import { DEFAULT_PAYEE_SORT, nextPayeeSort, sortPayees } from './sortPayees';
import type { PayeeSort } from './sortPayees';

type PayeeTableHeaderProps = {
  sort: PayeeSort;
  onSort: (field: PayeeSort['field']) => void;
};

function PayeeTableHeader({ sort, onSort }: PayeeTableHeaderProps) {
  const dispatchSelected = useSelectedDispatch();
  const selectedItems = useSelectedItems();

  return (
    <View>
      <TableHeader collapsed>
        <SelectCell
          exposed
          focused={false}
          selected={selectedItems.size > 0}
          icon={<SvgSubtract width={6} height={6} />}
          onSelect={e =>
            dispatchSelected({ type: 'select-all', isRangeSelect: e.shiftKey })
          }
        />
        <SortHeaderCell
          label="Name"
          width="flex"
          direction={sort.field === 'name' ? sort.direction : null}
          onPress={() => onSort('name')}
        />
        <Cell width={RULES_WIDTH + TRANSACTIONS_WIDTH} plain />
        <SortHeaderCell
          label="Last used"
          width={LAST_USED_WIDTH}
          direction={sort.field === 'last-used' ? sort.direction : null}
          onPress={() => onSort('last-used')}
        />
      </TableHeader>
    </View>
  );
}

type SortHeaderCellProps = {
  label: string;
  width: ComponentProps<typeof Cell>['width'];
  direction: PayeeSort['direction'] | null;
  onPress: () => void;
};

function SortHeaderCell({
  label,
  width,
  direction,
  onPress,
}: SortHeaderCellProps) {
  return (
    <Cell width={width} plain style={{ flexDirection: 'row' }}>
      <Button
        variant="bare"
        aria-label={`Sort by ${label.toLowerCase()}`}
        style={{
          flex: 1,
          alignSelf: 'stretch',
          borderRadius: 0,
          color: theme.tableHeaderText,
          fontWeight: 300,
          padding: '0 5px',
          justifyContent: 'flex-start',
        }}
        onPress={onPress}
      >
        {label}
        {direction === 'asc' && (
          <SvgArrowDown width={10} height={10} style={{ marginLeft: 5 }} />
        )}
        {direction === 'desc' && (
          <SvgArrowUp width={10} height={10} style={{ marginLeft: 5 }} />
        )}
      </Button>
    </Cell>
  );
}

type ManagePayeesProps = {
  payees: PayeeEntity[];
  ruleCounts: ComponentProps<typeof PayeeTable>['ruleCounts'];
  lastUsed: ComponentProps<typeof PayeeTable>['lastUsed'];
  orphanedPayees: Array<Pick<PayeeEntity, 'id'>>;
  initialSelectedIds: string[];
  onBatchChange: (diff: Diff<PayeeEntity>) => void;
  onViewRules: ComponentProps<typeof PayeeTable>['onViewRules'];
  onCreateRule: ComponentProps<typeof PayeeTable>['onCreateRule'];
  onViewTransactions: ComponentProps<typeof PayeeTable>['onViewTransactions'];
  onMerge: (ids: string[]) => Promise<void>;
};

export const ManagePayees = ({
  payees,
  ruleCounts,
  lastUsed,
  orphanedPayees,
  initialSelectedIds,
  onBatchChange,
  onViewRules,
  onCreateRule,
  onViewTransactions,
  ...props
}: ManagePayeesProps) => {
  const [filter, setFilter] = useState('');
  const table = useRef(null);
  const triggerRef = useRef(null);
  const [orphanedOnly, setOrphanedOnly] = useState(false);
  const [sort, setSort] = useState(DEFAULT_PAYEE_SORT);
  const dispatch = useDispatch();

  const filteredPayees = useMemo(() => {
    let filtered = payees;
    if (filter) {
      filtered = filtered.filter(p =>
        getNormalisedString(
          (p.transfer_acct ? 'Transfer: ' : '') + p.name,
        ).includes(getNormalisedString(filter)),
      );
    }
    if (orphanedOnly) {
      filtered = filtered.filter(p =>
        orphanedPayees.map(o => o.id).includes(p.id),
      );
    }
    return sortPayees(filtered, sort, lastUsed);
  }, [payees, filter, orphanedOnly, orphanedPayees, sort, lastUsed]);

  const selected = useSelected('payees', filteredPayees, initialSelectedIds);

  function applyFilter(f: string) {
    if (filter !== f) {
      setFilter(f);
    }
  }

  const onUpdate = useCallback(
    <T extends 'name' | 'favorite' | 'url'>(
      id: PayeeEntity['id'],
      name: T,
      value: PayeeEntity[T],
    ) => {
      const payee = payees.find(p => p.id === id);
      if (payee && payee[name] !== value) {
        onBatchChange({
          updated: [{ id, [name]: value }],
          added: [],
          deleted: [],
        });
      }
    },
    [payees, onBatchChange],
  );

  const getSelectableIds = useCallback(() => {
    return Promise.resolve(
      filteredPayees.filter(p => p.transfer_acct == null).map(p => p.id),
    );
  }, [filteredPayees]);

  function onDelete(ids?: { id: string }[]) {
    onBatchChange({
      deleted: ids ?? [...selected.items].map(id => ({ id })),
      updated: [],
      added: [],
    });
    if (!ids) selected.dispatch({ type: 'select-none' });
  }

  function onFavorite() {
    const allFavorited = [...selected.items]
      .map(id => payeesById[id].favorite)
      .every(f => f);
    if (allFavorited) {
      onBatchChange({
        updated: [...selected.items].map(id => ({ id, favorite: false })),
        added: [],
        deleted: [],
      });
    } else {
      onBatchChange({
        updated: [...selected.items].map(id => ({ id, favorite: true })),
        added: [],
        deleted: [],
      });
    }
    selected.dispatch({ type: 'select-none' });
  }

  function onEditLink(id: PayeeEntity['id']) {
    const payee = payeesById[id];
    if (!payee) {
      return;
    }
    dispatch(
      pushModal({
        modal: {
          name: 'edit-payee-link',
          options: { payee, onSave: url => onUpdate(id, 'url', url) },
        },
      }),
    );
  }

  async function onMerge() {
    const ids = [...selected.items];
    if (ids.length < 2) return;

    const targetPayeeId = ids[0];

    dispatch(
      pushModal({
        modal: {
          name: 'confirm-payees-merge',
          options: {
            payeeIds: ids.filter(id => id !== targetPayeeId),
            targetPayeeId,
            onConfirm: async () => {
              await props.onMerge(ids);
              selected.dispatch({ type: 'select-none' });
            },
          },
        },
      }),
    );
  }

  const buttonsDisabled = selected.items.size === 0;

  const payeesById = groupById(payees);

  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <View style={{ height: '100%' }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          padding: '0 0 15px',
        }}
      >
        <View style={{ flexShrink: 0 }}>
          <Button
            ref={triggerRef}
            variant="bare"
            style={{ marginRight: 10 }}
            isDisabled={buttonsDisabled}
            onPress={() => setMenuOpen(true)}
          >
            {buttonsDisabled
              ? 'No payees selected'
              : `${selected.items.size} ${selected.items.size === 1 ? 'payee' : 'payees'}`}
            <SvgExpandArrow width={8} height={8} style={{ marginLeft: 5 }} />
          </Button>

          <Popover
            triggerRef={triggerRef}
            isOpen={menuOpen}
            placement="bottom start"
            style={{ width: 250 }}
            onOpenChange={() => setMenuOpen(false)}
          >
            <PayeeMenu
              payeesById={payeesById}
              selectedPayees={selected.items}
              onClose={() => setMenuOpen(false)}
              onDelete={onDelete}
              onMerge={onMerge}
              onFavorite={onFavorite}
              onEditLink={onEditLink}
              onViewTransactions={() => onViewTransactions([...selected.items])}
            />
          </Popover>
        </View>
        <View
          style={{
            flexShrink: 0,
          }}
        >
          {(orphanedOnly || (orphanedPayees && orphanedPayees.length > 0)) && (
            <Button
              variant="bare"
              style={{ marginRight: 10 }}
              onPress={() => setOrphanedOnly(prev => !prev)}
            >
              {orphanedOnly
                ? 'Show all payees'
                : `Show ${orphanedPayees.length} unused payees`}
            </Button>
          )}
        </View>
        <View style={{ flex: 1 }} />
        <Search
          placeholder="Filter payees…"
          value={filter}
          onChange={applyFilter}
        />
      </View>

      <SelectedProvider instance={selected} fetchAllIds={getSelectableIds}>
        <View style={styles.tableContainer}>
          <PayeeTableHeader
            sort={sort}
            onSort={field => setSort(current => nextPayeeSort(current, field))}
          />
          {filteredPayees.length === 0 ? (
            <EmptyMessage>No payees</EmptyMessage>
          ) : (
            <PayeeTable
              ref={table}
              payees={filteredPayees}
              ruleCounts={ruleCounts}
              lastUsed={lastUsed}
              onUpdate={onUpdate}
              onViewRules={onViewRules}
              onCreateRule={onCreateRule}
              onViewTransactions={onViewTransactions}
              onEditLink={onEditLink}
              onDelete={ids => onDelete(ids.map(id => ({ id })))}
            />
          )}
        </View>
      </SelectedProvider>
    </View>
  );
};
