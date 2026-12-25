import type { ComponentProps, CSSProperties } from 'react';

import { SvgArrowThinRight } from '@actual-app/components/icons/v1';
import { theme } from '@actual-app/components/theme';

import { CellButton } from '#components/table';

type TransactionsCellButtonProps = Pick<
  ComponentProps<typeof CellButton>,
  'onEdit' | 'onSelect'
> & {
  style?: CSSProperties;
};

/** The button in a table row that opens the row's transactions. */
export function TransactionsCellButton({
  style,
  onEdit,
  onSelect,
}: TransactionsCellButtonProps) {
  return (
    <CellButton
      style={{
        justifyContent: 'center',
        borderRadius: 4,
        padding: '3px 6px',
        fontSize: 12,
        cursor: 'pointer',
        backgroundColor: 'transparent',
        border: '1px solid ' + theme.tableBorder,
        color: theme.pageTextLight,
        ':hover': {
          backgroundColor: theme.tableRowBackgroundHover,
          color: theme.pageText,
        },
        ...style,
      }}
      onEdit={onEdit}
      onSelect={onSelect}
    >
      <span style={{ paddingRight: 5 }}>Transactions</span>
      <SvgArrowThinRight style={{ width: 8, height: 8 }} />
    </CellButton>
  );
}
