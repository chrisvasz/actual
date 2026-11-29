import type { CSSProperties } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';

import { CellValue, CellValueText } from '#components/spreadsheet/CellValue';
import type { Binding, SheetFields } from '#spreadsheet';

type SidebarBalanceProps<FieldName extends SheetFields<'account'>> = {
  binding: Binding<'account', FieldName>;
  style?: CSSProperties;
  testId?: string;
  /** Shows a balance below zero in the negative-number color */
  colorNegative?: boolean;
};

export function SidebarBalance<FieldName extends SheetFields<'account'>>({
  binding,
  style,
  testId,
  colorNegative = false,
}: SidebarBalanceProps<FieldName>) {
  return (
    <CellValue<'account', FieldName> binding={binding} type="financial">
      {props => (
        <CellValueText<'account', FieldName>
          {...props}
          data-testid={testId ?? props.name}
          style={{
            textAlign: 'right',
            ...style,
            ...(colorNegative &&
              typeof props.value === 'number' &&
              props.value < 0 && { color: theme.numberNegative }),
          }}
        />
      )}
    </CellValue>
  );
}
