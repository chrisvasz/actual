// @ts-strict-ignore
import { memo, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';

import {
  SvgArrowThinRight,
  SvgBookmark,
} from '@actual-app/components/icons/v1';
import { SvgExternalLink } from '@actual-app/components/icons/v2';
import { theme } from '@actual-app/components/theme';
import * as monthUtils from '@actual-app/core/shared/months';
import { toWebUrl, webUrlHost } from '@actual-app/core/shared/web-url';
import type { PayeeEntity } from '@actual-app/core/types/models';

import { Link } from '#components/common/Link';
import { TransactionsCellButton } from '#components/common/TransactionsCellButton';
import {
  Cell,
  CellButton,
  InputCell,
  Row,
  SelectCell,
  UnexposedCellContent,
} from '#components/table';
import { useContextMenu } from '#hooks/useContextMenu';
import { useDateFormat } from '#hooks/useDateFormat';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';

import { PayeeRuleCountLabel } from './PayeeRuleCountLabel';

type RuleButtonProps = {
  ruleCount: number;
  focused: boolean;
  onEdit: () => void;
  onClick: () => void;
};

function RuleButton({ ruleCount, focused, onEdit, onClick }: RuleButtonProps) {
  return (
    <Cell
      name="rule-count"
      width={RULES_WIDTH}
      focused={focused}
      style={{ padding: '0 5px', flexDirection: 'row', alignItems: 'center' }}
      plain
    >
      <CellButton
        style={{
          flex: 1,
          justifyContent: 'center',
          borderRadius: 4,
          padding: '3px 6px',
          fontSize: 12,
          cursor: 'pointer',
          backgroundColor: theme.noticeBackground,
          border: '1px solid ' + theme.noticeBackground,
          color: theme.noticeTextDark,
          ':hover': { backgroundColor: theme.noticeBackgroundLight },
        }}
        onEdit={onEdit}
        onSelect={onClick}
      >
        <PayeeRuleCountLabel count={ruleCount} style={{ paddingRight: 5 }} />
        <SvgArrowThinRight style={{ width: 8, height: 8 }} />
      </CellButton>
    </Cell>
  );
}

type TransactionsButtonProps = {
  hasTransactions: boolean;
  focused: boolean;
  onEdit: () => void;
  onClick: () => void;
};

function TransactionsButton({
  hasTransactions,
  focused,
  onEdit,
  onClick,
}: TransactionsButtonProps) {
  return (
    <Cell
      name="transactions"
      width={TRANSACTIONS_WIDTH}
      focused={focused}
      style={{ padding: '0 5px', flexDirection: 'row', alignItems: 'center' }}
      plain
    >
      {hasTransactions && (
        <TransactionsCellButton
          style={{ flex: 1 }}
          onEdit={onEdit}
          onSelect={onClick}
        />
      )}
    </Cell>
  );
}

export const RULES_WIDTH = 140;
export const TRANSACTIONS_WIDTH = 115;
export const LAST_USED_WIDTH = 110;

type EditablePayeeFields = keyof Pick<PayeeEntity, 'name' | 'favorite' | 'url'>;

type PayeeTableRowProps = {
  payee: PayeeEntity;
  ruleCount: number;
  // The date of the payee's latest transaction, if it has any
  lastUsed: string | undefined;
  selected: boolean;
  hovered: boolean;
  editing: boolean;
  focusedField: string;
  onHover?: (id: PayeeEntity['id']) => void;
  onEdit: (id: PayeeEntity['id'], field: string) => void;
  onUpdate: <T extends EditablePayeeFields>(
    id: PayeeEntity['id'],
    field: T,
    value: PayeeEntity[T],
  ) => void;
  onDelete: (ids: PayeeEntity['id'][]) => void;
  onEditLink: (id: PayeeEntity['id']) => void;
  onViewRules: (id: PayeeEntity['id']) => void;
  onCreateRule: (id: PayeeEntity['id']) => void;
  onViewTransactions: (ids: PayeeEntity['id'][]) => void;
  style?: CSSProperties;
};

export const PayeeTableRow = memo(
  ({
    payee,
    ruleCount,
    lastUsed,
    selected,
    hovered,
    editing,
    focusedField,
    onViewRules,
    onCreateRule,
    onViewTransactions,
    onHover,
    onDelete,
    onEditLink,
    onEdit,
    onUpdate,
    style,
  }: PayeeTableRowProps) => {
    const { id } = payee;
    const url = toWebUrl(payee.url);
    const dispatchSelected = useSelectedDispatch();
    const selectedItems = useSelectedItems();
    const dateFormat = useDateFormat() || 'MM/dd/yyyy';
    // Right-clicking a selected row acts on the whole selection; any other
    // row acts on itself alone
    const selectedIds = useMemo(() => {
      const ids = selectedItems.has(payee.id) ? selectedItems : [payee.id];
      return Array.from(new Set(ids));
    }, [payee, selectedItems]);

    const borderColor = selected
      ? theme.tableBorderSelected
      : theme.tableBorder;
    const backgroundFocus = hovered || focusedField === 'select';

    const triggerRef = useRef(null);
    useContextMenu({
      triggerRef,
      items: [
        {
          name: 'delete',
          text: 'Delete',
          onClick: () => onDelete(selectedIds),
          hidden: payee.transfer_acct != null,
        },
        {
          name: 'favorite',
          text: payee.favorite ? 'Unfavorite' : 'Favorite',
          onClick: () =>
            selectedIds.forEach(id =>
              onUpdate(id, 'favorite', !payee.favorite),
            ),
          hidden: payee.transfer_acct != null,
        },
        {
          name: 'edit-link',
          text: payee.url ? 'Edit link' : 'Add link',
          onClick: () => onEditLink(id),
          hidden: payee.transfer_acct != null || selectedIds.length !== 1,
        },
        {
          name: 'view-transactions',
          text: 'View transactions',
          onClick: () => onViewTransactions(selectedIds),
        },
        {
          name: 'view-rules',
          text: 'View rules',
          onClick: () => onViewRules(id),
          hidden: !ruleCount,
        },
        {
          name: 'create-rule',
          text: 'Create rule',
          onClick: () => onCreateRule(id),
          hidden: selectedIds.length !== 1,
        },
      ],
    });

    return (
      <Row
        ref={triggerRef}
        style={{
          alignItems: 'stretch',
          ...style,
          borderColor,
          backgroundColor: hovered
            ? theme.tableRowBackgroundHover
            : selected
              ? theme.tableRowBackgroundHighlight
              : backgroundFocus
                ? theme.tableRowBackgroundHover
                : theme.tableBackground,
          ...(selected && {
            backgroundColor: theme.tableRowBackgroundHighlight,
            zIndex: 100,
          }),
        }}
        data-focus-key={payee.id}
        onMouseEnter={() => onHover && onHover(payee.id)}
      >
        <SelectCell
          exposed={
            payee.transfer_acct == null && (hovered || selected || editing)
          }
          focused={focusedField === 'select'}
          selected={selected}
          onSelect={e => {
            if (payee.transfer_acct != null) {
              return;
            }
            dispatchSelected({
              type: 'select',
              id: payee.id,
              isRangeSelect: e.shiftKey,
            });
          }}
        />
        <InputCell
          value={(payee.transfer_acct ? 'Transfer: ' : '') + payee.name}
          valueStyle={
            (!selected &&
              payee.transfer_acct && { color: theme.pageTextDisabled }) ||
            (!selected && !payee.transfer_acct && { color: theme.tableText }) ||
            (selected && { color: theme.tableTextSelected })
          }
          exposed={focusedField === 'name'}
          width="flex"
          onUpdate={value =>
            !payee.transfer_acct && onUpdate(id, 'name', value)
          }
          onExpose={() => onEdit(id, 'name')}
          inputProps={{ readOnly: !!payee.transfer_acct }}
          unexposedContent={props => (
            <>
              <UnexposedCellContent {...props} style={{ flexGrow: 0 }} />
              {payee.favorite && (
                <SvgBookmark
                  aria-label="Favorite"
                  style={{ width: 10, flexShrink: 0, marginLeft: 6 }}
                />
              )}
              {url && (
                // The cell opens its name for editing when clicked
                // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
                <span
                  style={{ display: 'flex', flexShrink: 0, marginLeft: 6 }}
                  onClick={e => e.stopPropagation()}
                >
                  <Link variant="external" to={url} linkColor="muted">
                    <SvgExternalLink
                      aria-label={`Open ${webUrlHost(url)}`}
                      style={{ width: 11, height: 11, display: 'block' }}
                    />
                  </Link>
                </span>
              )}
            </>
          )}
        />
        <RuleButton
          ruleCount={ruleCount}
          focused={focusedField === 'rule-count'}
          onEdit={() => onEdit(id, 'rule-count')}
          onClick={() =>
            ruleCount > 0 ? onViewRules(payee.id) : onCreateRule(payee.id)
          }
        />
        <TransactionsButton
          hasTransactions={lastUsed != null}
          focused={focusedField === 'transactions'}
          onEdit={() => onEdit(id, 'transactions')}
          onClick={() => onViewTransactions([payee.id])}
        />
        <Cell
          name="last-used"
          width={LAST_USED_WIDTH}
          value={lastUsed ? monthUtils.format(lastUsed, dateFormat) : ''}
          valueStyle={{
            color: selected ? theme.tableTextSelected : theme.pageTextLight,
          }}
        />
      </Row>
    );
  },
);

PayeeTableRow.displayName = 'PayeeTableRow';
