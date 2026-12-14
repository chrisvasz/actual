import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import type { PayeeEntity } from '@actual-app/core/types/models';

import { PayeeAutocomplete } from '#components/autocomplete/PayeeAutocomplete';
import { ReportField } from '#components/reports/ReportField';

type AccountPayeeFieldProps = {
  id: string;
  label: string;
  placeholder: string;
  hint?: string;
  value: PayeeEntity['id'] | null;
  onSelect: (id: PayeeEntity['id'] | null) => void;
};

/** A labelled payee picker for one of an account's details */
export function AccountPayeeField({
  id,
  label,
  placeholder,
  hint,
  value,
  onSelect,
}: AccountPayeeFieldProps) {
  return (
    <ReportField label={label} htmlFor={id}>
      <PayeeAutocomplete
        value={value}
        showMakeTransfer={false}
        openOnFocus
        onSelect={selected => onSelect(selected || null)}
        inputProps={{ id, placeholder }}
      />
      {hint && (
        <Text
          style={{ fontSize: 12, lineHeight: 1.45, color: theme.pageTextLight }}
        >
          {hint}
        </Text>
      )}
    </ReportField>
  );
}
