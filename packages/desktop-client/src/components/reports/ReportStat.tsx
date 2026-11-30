import type { ReactNode } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

type ReportStatProps = {
  label: string;
  children: ReactNode;
  /** A line under the value */
  note?: ReactNode;
  /** Keep the note's line even when there's no note, so stats line up */
  reserveNote?: boolean;
};

/** A labeled figure in a report's row of key numbers. */
export function ReportStat({
  label,
  children,
  note,
  reserveNote = false,
}: ReportStatProps) {
  return (
    <View style={{ gap: 2, minWidth: 120 }}>
      <Text style={{ fontSize: 12, color: theme.pageTextLight }}>{label}</Text>
      <View style={{ fontSize: 17, fontWeight: 600 }}>{children}</View>
      {(note || reserveNote) && (
        <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
          {note || '\u00a0'}
        </Text>
      )}
    </View>
  );
}
